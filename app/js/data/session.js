// ZOARÉ app — 客人的狀態：會員、購物車、訂單、取貨門市
//   示範：會員、訂單都是這台裝置上的假資料，湊單進度自己往前走。
//   正式：connect(…) 接上伺服器（js/live/shop.js）。購物車在這台裝置，會員、訂單、湊單進度是伺服器給的；
//         送單、回報付款、選寄法、取消都送到伺服器，跟現在的後台是同一套訂單。
// 畫面兩種都一樣用：會改到訂單的動作一律用 sendOrder／sendPay／sendShip／sendCancel（等結果，不行就丟出要給客人看的那句話）。

import { createStore } from "../core/store.js";
import { wait } from "../core/dom.js";
import { mdTw } from "../core/format.js";
import { lastFive } from "../core/number.js";
import { getItem, getPool, listItems, listPools } from "./catalog.js";
import { sizeOf } from "./size.js";
import { sells } from "./sells.js";
import { priceOf, unitOf, snapQty, cartCheck, effectiveTier, getPlan, TIERS, VIP_CREDIT, NON_MIN, GEN_MIN_QTY, dgCost, shipAhead, shipFee, FEE_MAX, FEE_RULES, DG_MAX, ORIGIN, STATUS, CANCELLED, NO_DATE } from "./rules.js";

const DAY = 86400000;
const HOUR = 3600000;
const UNPAID = ["待付款", "已回報匯款"];          // 還沒確認收款的兩個狀態

const INITIAL = {
  user: { name: "小美", tier: "gen", until: 0, coupons: { dom: 5, intl: 0 }, credit: [], pack: 0 },
  line: "jp",                       // 現在逛哪一條線：jp 批發｜daigou 代購｜women 女裝批發
  cart: [],                         // [{ id, qty, small?, variant?, mode? }]；會員方案的 id 是 "plan:vip"
  cartAt: {},                       // 購物車裡每一樣最後一次動是什麼時候 { nameOf(那一列): 伺服器的時間 }：之後在別的地方下的單，這裡才知道要扣掉（live/shop.js）
  orders: [],
  pickup: { name: "", phone: "", store: "" },
  pools: {},                        // 湊單進度的變化（示範：付款後會往前走）
  sending: {},                      // 送出去了、還不知道伺服器成立了沒的單：{ 哪一筆: 這次送單的編號 }（正式版，live/shop.js）
  seeded: false,
  live: false,                      // 這份資料是伺服器給的（不是示範）
};
/** 正式版還沒拿到資料之前：什麼都沒有，絕對不會把示範的會員、訂單當成真的 */
const NOBODY = { user: { name: "", tier: "none", until: 0, coupons: { dom: 0, intl: 0 }, credit: [], pack: 0 }, cart: [], cartAt: {}, orders: [], pickup: { name: "", phone: "", store: "" }, pools: {}, sending: {}, seeded: true, live: true };

/**
 * 存下來的資料裡壞掉的列先拿掉，畫面才開得起來：
 * 購物車的列要有商品代號和數量；訂單要有編號、狀態、明細；購物金要有金額。
 */
function clean(s) {
  const rows = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === "object") : []);
  return { ...s,
    cart: rows(s.cart).filter((l) => typeof l.id === "string" && l.id && l.qty > 0), cartAt: Object.fromEntries(Object.entries(s.cartAt).filter(([, t]) => Number.isFinite(t) && t > 0)),
    orders: rows(s.orders).filter((o) => typeof o.id === "string" && typeof o.status === "string" && Array.isArray(o.lines))
      .map((o) => ({ ...o, lines: rows(o.lines).filter((l) => typeof l.id === "string"), groups: rows(o.groups), times: o.times && typeof o.times === "object" ? o.times : {} })),
    sending: Object.fromEntries(Object.entries(s.sending).filter(([, rid]) => typeof rid === "string" && rid)),
    user: { ...s.user, credit: rows(s.user.credit).filter((c) => c.amt > 0) } };
}

export const session = createStore("session", INITIAL, { version: 3, mine: true, clean });

const S = () => session.get();

let skew = 0;
/** 伺服器說現在幾點（手機的時鐘可能不準，訂單的時間是伺服器記的，兩邊要用同一個鐘才比得出先後） */
export const clockIs = (now) => { if (now > 0) skew = now - Date.now(); };
/** 購物車換成這樣，順便記下哪一樣是什麼時候動的（數量沒變的照舊） */
function withCart(s, cart) {
  const was = new Map(s.cart.map((l) => [nameOf(l), l.qty])), now = Date.now() + skew;
  return { ...s, cart, cartAt: Object.fromEntries(cart.map((l) => { const k = nameOf(l); return [k, was.get(k) === l.qty ? s.cartAt[k] || 0 : now]; })) };
}

/* ---------- 接上伺服器（正式版） ---------- */

let remote = null;
const nobody = () => session.set((s) => ({ ...s, ...JSON.parse(JSON.stringify(NOBODY)) }));
/**
 * r：{ order(草稿), pay(單號, 後五碼), ship(單號, 寄法), cancel(單號), fee({ order, amount, pay }) } 都回傳 Promise；
 *    info() 店裡的付款資料、公告、補運費的說明；logout() 登出
 */
export function connect(r) {
  remote = r;
  if (!S().live) nobody();
}
export const isLive = () => !!remote;
/** 換上伺服器給的會員、訂單 */
export const syncAccount = (data) => session.set((s) => ({ ...s, ...data, pools: {}, live: true }));
/** 店裡的付款資料、公告、補運費的規定：{ pay: { bank, linepay }, news: [{ d, t }], fee: { max, rules } }（fee 是 null＝現在不能在這裡補運費） */
export const shopInfo = () => remote?.info?.() || { pay: { bank: "", linepay: "" }, news: [], fee: { max: FEE_MAX, rules: FEE_RULES }, pack: "" };
export const logout = () => remote?.logout?.();
const uid = (n = 4) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/* ---------- 線與會員 ---------- */

export const setLine = (line) => { if (["jp", "daigou", "women"].includes(line) && S().line !== line) session.set({ line }); };

/** 示範用：直接換會員等級（正式版是買方案、付款後生效） */
export function setTier(tier, now = Date.now()) {
  if (!TIERS[tier]) return;
  const credit = tier === "vip" ? Array.from({ length: VIP_CREDIT.n }, (_, i) => ({ id: "c" + uid(5) + i, amt: VIP_CREDIT.amt, min: VIP_CREDIT.min, exp: now + VIP_CREDIT.days * DAY, used: false })) : [];
  session.set((s) => ({ ...s, user: { ...s.user, tier, until: tier === "none" ? 0 : now + 30 * DAY, coupons: { ...TIERS[tier].coupons }, credit, pack: tier === "vip" ? now + 30 * DAY : s.user.pack } }));
}

const RANK = { none: 0, gen: 1, vip: 2 };
/** 這份會員資料在 now 這個時間算哪個等級：過了到期日就是非會員（until 是 0 表示沒記到期日，照等級算） */
const tierAt = (u, now) => (u.until > 0 && u.until <= now ? "none" : TIERS[u.tier] ? u.tier : "none");

/** 客人自己現在的等級（會員過期就回到非會員）。價格、門檻都用這個，不要直接讀 user.tier */
export const liveTier = (now = Date.now()) => tierAt(S().user, now);

/** 現在手上的運費券（會員過期就沒有了） */
export const couponsNow = (now = Date.now()) => { const u = S().user; return liveTier(now) === u.tier ? { dom: u.coupons?.dom || 0, intl: u.coupons?.intl || 0 } : { dom: 0, intl: 0 }; };

/** 批發這張單用哪個等級算（購物車裡有會員方案就先升級）。會員方案只跟批發的單一起結，女裝、代購用 liveTier() */
export const tierNow = (now = Date.now()) => effectiveTier(cartLines("jp", now), liveTier(now));

/** 可以開自己的商城嗎：只有 VIP（老闆 12/24）。會員過期就不行；伺服器那邊發商城、收客人的單也會再看一次 */
export const canMall = (now = Date.now()) => liveTier(now) === "vip";

/** 可以拿開團素材（宣傳圖）嗎：VIP 或買了素材包 */
export const hasPack = (now = Date.now()) => liveTier(now) === "vip" || (S().user.pack || 0) > now;

/* ---------- 湊單進度（商品資料的進度＋這台裝置上的變化） ---------- */

export function poolNow(id) {
  const base = getPool(id);
  if (!base) return undefined;
  return { ...base, ...(S().pools[id] || {}) };
}
export const poolsNow = () => listPools().map((p) => poolNow(p.id));

/* ---------- 購物車 ---------- */

const keyOf = (id, o = {}) => id + (o.small ? "|S" : "") + (o.variant ? "|" + o.variant : "");
const sameLine = (l, id, o = {}) => l.id === id && !!l.small === !!o.small && (l.variant || "") === (o.variant || "");
const lineOfCart = (l) => (l.id.startsWith("plan:") ? "jp" : getItem(l.id)?.line);

/** 把購物車的一列補上商品、價格、小計 */
function resolve(l, tier) {
  if (l.id.startsWith("plan:")) {
    const plan = getPlan(l.id.slice(5));
    return plan ? { key: l.id, id: l.id, plan, qty: 1, price: plan.price, sub: plan.price, line: "jp" } : null;
  }
  const item = getItem(l.id);
  if (!item) return null;
  const price = item.line === "daigou" ? dgCost(item, l.variant, l.mode, 1).total : priceOf(item, tier, { small: l.small });
  return { key: keyOf(l.id, l), id: l.id, item, qty: l.qty, small: !!l.small, variant: l.variant, mode: l.mode, price, sub: price * l.qty, line: item.line };
}

/**
 * 購物車內容。可以只看一條線。
 * 會員方案放在批發的購物車、跟批發的單一起結，所以「車裡有方案就先用新等級」只算批發；
 * 女裝、代購用客人自己現在的等級（商品頁、購物車、送出的訂單才會是同一個價）。
 * 不賣方案的 app（data/sells.js）：從網頁搬過來的購物車裡有方案，就當作沒有。
 */
export function cartLines(line, now = Date.now()) {
  const raw = sells() ? S().cart : S().cart.filter((l) => !l.id.startsWith("plan:"));
  const own = liveTier(now);
  const jpTier = effectiveTier(raw.filter((l) => l.id.startsWith("plan:")).map((l) => ({ plan: getPlan(l.id.slice(5)), qty: 1 })).filter((l) => l.plan), own);
  return raw.map((l) => resolve(l, lineOfCart(l) === "jp" ? jpTier : own)).filter((r) => r && (!line || r.line === line));
}

/** 購物車有幾樣（分頁列的小數字） */
export const cartCount = (line) => cartLines(line).length;
/** 車裡有幾樣現在看不到：那條線的商品這次沒有載入成功（下架的會直接拿掉，不會留在這裡） */
export const cartUnseen = () => S().cart.filter((l) => !l.id.startsWith("plan:") && !getItem(l.id)).length;

/** 這個商品（這個款式）現在車裡有幾個 */
export const cartQty = (id, opts = {}) => S().cart.find((l) => sameLine(l, id, opts))?.qty || 0;

/** 這一款女裝全部顏色加起來幾件（每款 2 件起） */
export const cartStyleQty = (id) => S().cart.filter((l) => l.id === id).reduce((n, l) => n + l.qty, 0);

/* ---------- 以前買過的也要算：代購的每人限購、跳樓大拍賣的剩餘數量 ---------- */

const liveOrders = () => S().orders.filter((o) => o.status !== CANCELLED);

/** 代購：這個客人在沒取消的訂單裡買過幾個。給了款式就只算那一款 */
export function dgBought(item, variantId) {
  const v = variantId ? item?.dg?.variants?.find((x) => x.id === variantId) : null;
  if (!item || (variantId && !v)) return 0;
  return liveOrders().flatMap((o) => o.lines).filter((l) => l.id === item.id && (!v || (l.vid ? l.vid === v.id : l.variant === v.name))).reduce((n, l) => n + l.qty, 0);
}

/** 代購：這個款式（沒給款式就是整個商品）你還能買幾個＝限購 − 買過的；沒限量回傳 null */
export function dgLeft(item, variantId) {
  if (variantId) { const v = item?.dg?.variants?.find((x) => x.id === variantId); return v?.limit ? Math.max(0, v.limit - dgBought(item, variantId)) : null; }
  return item?.dg?.totalLimit ? Math.max(0, item.dg.totalLimit - dgBought(item)) : null;
}

/** 代購：購物車裡這一款最多可以放幾個（款式限購、整個商品限購都算，扣掉買過的和車裡的其他款）；沒限購的一次最多 DG_MAX 個 */
export function dgRoom(item, variantId) {
  const mine = dgLeft(item, variantId), all = dgLeft(item);
  const others = S().cart.filter((l) => l.id === item.id && (l.variant || "") !== (variantId || "")).reduce((n, l) => n + l.qty, 0);
  return Math.min(DG_MAX, mine ?? Infinity, all == null ? Infinity : Math.max(0, all - others));
}

/** 跳樓大拍賣：現在還剩幾個＝商品資料上的數量 − 這台裝置上沒取消的訂單買走的；不是限量商品回傳 null */
export function leftNow(item) {
  if (!item || item.left == null) return null;
  if (remote) return item.left;                                  // 伺服器給的數量已經扣掉大家下的單了
  const sold = liveOrders().flatMap((o) => o.lines).filter((l) => l.id === item.id).reduce((n, l) => n + l.qty, 0);
  return Math.max(0, item.left - sold);
}

/** 這一列最多、最少可以是幾個；回 0 表示現在不能放進購物車（賣完了、買到上限了、沒選款式） */
function fixQty(id, qty, opts) {
  const item = getItem(id);
  if (!item) return 0;
  if (item.line === "jp") {
    const left = leftNow(item);
    if (left != null && left < unitOf(item, opts)) return 0;
    return snapQty(item, qty, { ...opts, left: left ?? undefined });
  }
  let n = Math.max(1, Math.round(qty));
  if (item.line === "daigou") {
    const vs = item.dg?.variants || [];
    if (vs.length && !vs.some((x) => x.id === opts.variant)) return 0;
    n = Math.min(n, dgRoom(item, opts.variant));
  }
  return n;
}

/** 加進購物車（批發會自動湊成訂購單位的倍數）。回傳這一列現在的數量（0＝沒加進去：賣完了、買到上限了） */
export function cartAdd(id, qty = 1, opts = {}) {
  const item = getItem(id);
  if (!item || item.quote) return 0;
  const have = cartQty(id, opts);
  return cartSet(id, have + (item.line === "jp" ? snapQty(item, qty, opts) : Math.max(1, qty)), opts);
}

/** 把數量改成 qty；0 就是拿掉 */
export function cartSet(id, qty, opts = {}) {
  if (qty <= 0) { cartRemove(id, opts); return 0; }
  const item = getItem(id);
  if (!item) return 0;
  const n = fixQty(id, qty, opts);
  if (n <= 0) { cartRemove(id, opts); return 0; }
  const o = { id, qty: n };
  if (opts.small) o.small = true;
  if (opts.variant) o.variant = opts.variant;
  if (item.line === "daigou") o.mode = opts.mode || item.dg?.mode || "buy";
  session.set((s) => {
    const i = s.cart.findIndex((l) => sameLine(l, id, opts));
    return withCart(s, i >= 0 ? s.cart.map((l, j) => (j === i ? o : l)) : [...s.cart, o]);
  });
  return n;
}

export const cartRemove = (id, opts = {}) => session.set((s) => withCart(s, s.cart.filter((l) => !sameLine(l, id, opts))));

/** 清空購物車（可以只清一條線） */
export const cartClear = (line) => session.set((s) => withCart(s, line ? s.cart.filter((l) => lineOfCart(l) !== line) : []));

export const planInCart = (planId) => S().cart.some((l) => l.id === "plan:" + planId);

/**
 * 這個方案現在能不能買。回 { ok, why }，why 是要給客人看的那句話。
 * 兩種不行：比現在還有效的等級低（VIP 還沒到期不能換成一般會員）；已經是 VIP 或車裡有 VIP 方案還買素材包（VIP 已經包含）。
 */
export function canJoinPlan(planId, now = Date.now()) {
  const plan = getPlan(planId);
  if (!plan) return { ok: false, why: "沒有這個方案" };
  const u = S().user, own = liveTier(now);
  if (plan.kind === "tier" && RANK[plan.id] < RANK[own]) {
    const days = u.until > now ? Math.ceil((u.until - now) / DAY) : 0;
    return { ok: false, why: `你的 ${TIERS[own].name} ${days ? `還有 ${days} 天` : "還有效"}，到期後再換成${plan.name}` };
  }
  if (plan.kind === "pack" && (own === "vip" || planInCart("vip"))) return { ok: false, why: "VIP 已經包含素材包，不用另外買" };
  return { ok: true, why: "" };
}

/**
 * 會員方案是放進購物車的品項。同一類（等級／素材包）只留一個；放進 VIP 會把車裡的素材包拿掉（VIP 已經包含）。
 * 回 { ok, why }：不能買的時候不會放進去，why 是原因。
 */
export function joinPlan(planId, now = Date.now()) {
  const can = canJoinPlan(planId, now);
  if (!can.ok) return can;
  const plan = getPlan(planId);
  const out = (l) => { const k = l.id.startsWith("plan:") ? getPlan(l.id.slice(5))?.kind : ""; return k === plan.kind || (planId === "vip" && k === "pack"); };
  session.set((s) => withCart(s, [...s.cart.filter((l) => !out(l)), { id: "plan:" + planId, qty: 1 }]));
  return can;
}
export const leavePlan = (planId) => session.set((s) => withCart(s, s.cart.filter((l) => l.id !== "plan:" + planId)));

/** 檢查這條線的購物車能不能下單（門檻、單位、限購、剩餘數量、結單時間、湊單分組、VIP 可以省多少） */
export function checkCart(line = S().line, now = Date.now()) {
  const r = cartCheck(cartLines(line, now), liveTier(now), { getPool: poolNow, now, bought: dgBought, leftOf: leftNow });
  // 車裡的會員方案現在還能不能買（放進去之後身分可能變了）
  for (const l of r.groups.filter((g) => g.kind === "plan").flatMap((g) => g.lines)) {
    const can = canJoinPlan(l.plan.id, now);
    if (!can.ok) r.issues.push({ code: "plan", plan: l.plan.id, text: can.why });
  }
  if (r.issues.length) r.ok = false;
  return r;
}

/** 這張購物金現在能不能用：會員方案送的，要等那張方案訂單確認收款（已付款）才生效。伺服器給的直接寫在 wait */
const creditLive = (c) => { if (c.wait) return false; const st = c.from ? getOrder(c.from)?.status : ""; return !UNPAID.includes(st) && st !== CANCELLED; };

/** 這張單可以用的購物金（沒用過、沒過期、金額有到、送它的方案訂單已經確認收款） */
export function creditsUsable(amount, now = Date.now()) {
  return (S().user.credit || []).filter((c) => !c.used && c.exp > now && amount >= c.min && creditLive(c));
}

/** 還不能用的購物金：送它的那張方案訂單還沒確認收款 */
export const creditsWaiting = (now = Date.now()) => (S().user.credit || []).filter((c) => !c.used && c.exp > now && !creditLive(c));

/* ---------- 訂單 ---------- */

const PREFIX = { jp: "ZO", women: "ZW", daigou: "ZD" };
function orderId(line, now) {
  const d = new Date(now);
  const ymd = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  return PREFIX[line] + ymd + uid(4);
}

/** 訂單裡每個湊單組的一句話 */
export function groupText(g) {
  const on = g.at > 0 ? `（${mdTw(g.at)}）` : "";                    // 很舊的訂單沒記是哪一天
  switch (g.state) {
    case "wait": return `付款後開始湊單（這組目前 ${g.pct}%）`;
    case "pool": return g.defer ? "這一批先讓給別人了，排在下一批" : g.pct >= 100 ? "已湊滿，準備向日本叫貨" : `湊單中 ${g.pct}%・${g.nth ? `你排第 ${g.nth} 位（先付款先寄）・` : ""}湊滿後約 2–3 週`;
    case "po": return `已向日本叫貨${on}，約 2–3 週到台灣`;
    case "arr": return `已到台灣${on}`;
    case "sh": return `已寄出${on}`;
    case "direct": {
      // 不用湊單的：寫從哪一國寄；預購寫什麼時候出貨（舊訂單沒記國家就照代號 direct-kr 看）
      const where = ORIGIN[g.origin || (String(g.pool).startsWith("direct-") ? String(g.pool).split("-")[1] : "")] || "";
      if (shipAhead(g)) return `預購，${g.ship}${where ? `從${where}` : ""}出貨`;
      return where ? `不用湊單，付款後從${where}寄出` : "不用湊單，付款後安排出貨";
    }
    default: return "";
  }
}

/**
 * 照購物車寫好一張訂單，還沒送、也還沒記下來。line：哪一條線；pay："linepay" LINE Pay（現在只收這個）｜"bank" 以前的銀行轉帳；pickup：{ name, phone, store }
 * 不能下單時會丟出錯誤（訊息就是要給客人看的那句話）。回傳 { order, rows 購物車的列, credit 用掉的購物金 }
 */
function draftOrder({ line = S().line, pay = "linepay", pickup, creditId, note = "" } = {}, now = Date.now()) {
  const check = checkCart(line, now);
  if (!check.ok) throw new Error(check.issues[0]?.text || "購物車是空的");
  const p = pickup || S().pickup;
  if (!p?.name?.trim() || !p?.phone?.trim() || !p?.store?.trim()) throw new Error("請填寫收件人、電話與 7-11 取貨門市");
  const credit = creditId && line !== "daigou" ? creditsUsable(check.goods, now).find((c) => c.id === creditId) : null;      // 代購不能用購物金
  const discount = credit ? credit.amt : 0;
  // 每一列記著它在哪一組：湊單的記 pool；不用湊單的記 grp（訂單頁才知道這組有哪些商品）；代購多記款式代號 vid（算限購用）
  const lines = linesFor(check);
  // 不用湊單的組：記下從哪一國出貨（origin）；預購再記什麼時候出貨（ship），訂單上才不會寫成「現貨、付款後安排出貨」
  const groups = check.groups.filter((g) => g.kind === "pool" || g.kind === "direct" || g.kind === "clr").map((g) => (g.kind === "pool"
    ? { pool: g.id, label: g.label, pct: g.pool?.pct ?? 0, state: "wait" }
    : { pool: g.id, label: g.label, pct: 100, state: "direct", origin: g.origin || undefined, ...(g.pre ? { ship: g.shipText || NO_DATE, shipAt: g.shipAt || undefined } : {}) }));
  const order = { id: orderId(line, now), line, at: now, status: "待付款", times: { 待付款: now }, lines, total: Math.max(0, check.total - discount), goods: check.goods,
    discount, pay, pickup: { ...p }, note, groups, tier: check.tier };
  if (credit) order.creditId = credit.id;
  // 這張單有買會員方案或素材包：記下原本的樣子，沒付款就取消的話要還原
  if (plansOf(order).length) order.before = memberOf(S().user);
  return { order, rows: check.groups.flatMap((g) => g.lines), credit };
}

/** 購物車的列 → 訂單的列 */
const linesFor = (check) => check.groups.flatMap((g) => g.lines.map((l) => (l.plan
  ? { id: "plan:" + l.plan.id, name: l.plan.name + "（" + (l.plan.per ? "1 個月" : l.plan.days + " 天") + "）", qty: 1, price: l.price, sub: l.sub, plan: l.plan.id }
  : { id: l.item.id, name: l.item.name, img: l.item.img, variant: variantName(l.item, l.variant), vid: l.item.line === "daigou" ? l.variant : undefined, small: l.small || undefined, mode: l.mode,
      qty: l.qty, price: l.price, sub: l.sub, pool: g.kind === "pool" ? g.id : undefined, grp: g.kind === "direct" || g.kind === "clr" ? g.id : undefined })));

/* ---------- 買走的從購物車扣掉 ---------- */

/** 尺寸照伺服器收的樣子比（符號會被拿掉、太長會被截短） */
const plain = (v) => { const s = String(v || ""), i = s.lastIndexOf("・"); return i < 0 ? s : `${s.slice(0, i)}・${s.slice(i + 1).replace(/[^\w\u4e00-\u9fff ./-]/g, "").trim().slice(0, 12)}`; };
/** 購物車的一列、訂單的一列，用同一個名字才對得起來（代購看款式代號，不看款式名稱） */
const nameOf = (l) => { const v = l.vid ?? l.variant; return l.plan ? `plan:${l.plan.id || l.plan}` : l.id + (l.small ? "|S" : "") + (v ? `|${plain(v)}` : ""); };
/** 照數量扣：送出之後才又加的、改多的，都還留在車裡 */
function without(cart, bought, may = () => true) {
  const n = new Map();
  for (const l of bought) if (!l.fee) n.set(nameOf(l), (n.get(nameOf(l)) || 0) + l.qty);
  return cart.flatMap((l) => {
    const k = nameOf(l), used = may(k) ? Math.min(l.qty, n.get(k) || 0) : 0;
    if (!used) return [l];
    n.set(k, n.get(k) - used);
    return l.qty > used ? [{ ...l, qty: l.qty - used }] : [];
  });
}
/** 這張訂單買走的，從購物車扣掉（伺服器說這張早就成立了的時候用）。before 有給：只扣這個時間之前放的，之後又放進來的是還要再買的；不知道什麼時候放的不扣 */
export const cartTake = (lines, before = 0) => session.set((s) => ({ ...s, cart: without(s.cart, lines, before ? (k) => s.cartAt[k] > 0 && s.cartAt[k] < before : undefined) }));

/* ---------- 上次用的收件資料 ---------- */

/** 真的門市才算：只買會員方案、補運費的單，那一格寫的是「不用寄送」之類的說明 */
const storeOf = (t) => { const s = String(t || "").trim(); return /^(?:-*|不用寄送.*|（運費補款.*)$/.test(s) ? "" : s; };
const hasGoods = (o) => o.lines.some((l) => !l.plan && !l.fee);
/** 上次的收件人、手機、門市：先看存下來的，缺的從最近一張有寄東西的訂單補 */
export function lastPickup() {
  const { pickup: p, orders } = S(), o = orders.find((x) => hasGoods(x) && x.pickup?.name && storeOf(x.pickup.store))?.pickup;
  return { name: p?.name || o?.name || "", phone: p?.phone || o?.phone || "", store: storeOf(p?.store) || storeOf(o?.store) };
}

/** 把訂單記下來：買走的從購物車扣掉、用掉的購物金劃掉、買的會員方案先生效 */
export function commitOrder({ order, rows, credit }, now = Date.now()) {
  const plans = plansOf(order);
  session.set((s) => {
    let user = s.user;
    // 買會員方案：送出訂單就先升級（3 天沒付款會恢復，跟現有商城一樣）。購物金先發下來，但要等這張單確認收款才能用（creditsUsable）
    if (plans.length) {
      user = { ...user, ...grant(user, plans, now) };
      if (plans.includes("vip")) user = { ...user, credit: [...(user.credit || []), ...Array.from({ length: VIP_CREDIT.n }, (_, i) => ({ id: "c" + uid(5) + i, amt: VIP_CREDIT.amt, min: VIP_CREDIT.min, exp: now + VIP_CREDIT.days * DAY, used: false, from: order.id }))] };
    }
    if (credit) user = { ...user, credit: user.credit.map((c) => (c.id === credit.id ? { ...c, used: true } : c)) };
    const { name, phone, store } = order.pickup, pickup = hasGoods(order) ? { name, phone, store } : { ...s.pickup, name, phone };      // 只買會員方案的不用寄：上次的門市留著
    return { ...withCart(s, without(s.cart, rows)), user, pickup, orders: [order, ...s.orders.filter((o) => o.id !== order.id)] };
  });
  return order;
}

/** 示範：送出訂單，記在這台裝置 */
export const placeOrder = (args, now = Date.now()) => commitOrder(draftOrder(args, now), now);

/** 送出訂單。回傳 { orders 送出去的訂單, error 有一部分沒送出去的原因 }；代購一個商品是一張單，所以可能不只一張 */
export async function sendOrder(args) {
  if (remote) return remote.order(draftOrder(args));
  await wait(520);
  return { orders: [placeOrder(args)], error: "" };
}
/** 補這張訂單的運費：另外開一張只有運費的單（ref＝原本那張）。amount 是 LINE 通知的金額。回傳那張運費單 */
export async function sendFee({ id, amount, pay = "linepay" }) {
  const o = getOrder(id), n = Number(amount), max = shopInfo().fee?.max || FEE_MAX;
  if (!o) throw new Error("找不到這張訂單");
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`請填運費金額（1～${max.toLocaleString("en-US")} 的整數）`);
  if (remote) return remote.fee({ order: o, amount: n, pay });
  await wait(520);
  if (feeOf(id)) return feeOf(id);                           // 已經開過一張了：就是那一張，不再開第二張
  return putOrder(feeOrder(o, { id: orderId("daigou", Date.now()), amount: n, pay }));
}
/** 運費單長什麼樣子（只有一行、不用寄東西） */
export const feeOrder = (o, { id, amount, pay }, now = Date.now()) => ({ id, line: "daigou", at: now, status: "待付款", times: { 待付款: now }, lines: [{ id: "SHIPPING", name: "補運費", img: "", fee: true, qty: 1, price: amount, sub: amount }], groups: [],
  total: amount, goods: amount, discount: 0, pay, pickup: { ...o.pickup }, note: "", tier: o.tier, ref: o.id });
/** 這張訂單的運費單（還沒付、付了都算；取消的不算） */
export const feeOf = (id, orders = S().orders) => orders.find((x) => x.ref === id && x.status !== CANCELLED);
/** 回報付款。LINE Pay 可以不填號碼 */
export const sendPay = async (id, last5) => (remote ? remote.pay(id, last5) : reportPayment(id, last5));
/** 先到的先寄（first）或等到齊一起寄（together） */
export const sendShip = async (id, how) => (remote ? remote.ship(id, how) : chooseShip(id, how));
/** 取消還沒付款的訂單 */
export async function sendCancel(id) {
  if (remote) return remote.cancel(id);
  if (cancelOrder(id)?.status !== CANCELLED) throw new Error(cancelBlock(id) || "這張訂單現在不能取消");
}
/** 換上一張訂單的新樣子（伺服器回的）；原本沒有就加進去 */
export const putOrder = (order) => { session.set((s) => ({ ...s, orders: s.orders.some((o) => o.id === order.id) ? s.orders.map((o) => (o.id === order.id ? order : o)) : [order, ...s.orders] })); return order; };

/* ---------- 會員方案怎麼算進會員資料 ---------- */

/** 會員資料裡跟方案有關的四樣：等級、到期日、運費券、素材包到期日 */
const memberOf = (u) => ({ tier: u.tier, until: u.until || 0, coupons: { dom: u.coupons?.dom || 0, intl: u.coupons?.intl || 0 }, pack: u.pack || 0 });
/** 這張訂單買了哪些方案（方案代號） */
const plansOf = (o) => o.lines.filter((l) => l.plan).map((l) => l.plan);

/**
 * 在 now 這個時間買了這些方案之後，會員資料變成什麼樣。
 * 先算等級、再算素材包，結果才不會看購物車裡誰先放誰後放。
 *   續約（買的就是現在還有效的等級）：從原本的到期日再加 30 天，運費券是剩下的＋這個月的。
 *   升級或重新加入：從今天起算 30 天，運費券是那個等級一個月的張數。
 *   VIP 已經包含素材包：素材包跟著 VIP 一起到期。
 */
function grant(member, plans, now) {
  let m = memberOf(member);
  for (const id of plans.filter((x) => getPlan(x)?.kind === "tier")) {
    const t = TIERS[id], own = tierAt(m, now);
    if (RANK[id] < RANK[own]) continue;                 // 比現在低的方案不會把人降級（正常在購物車就擋掉了）
    const renew = id === own;
    const until = (renew ? Math.max(m.until, now) : now) + 30 * DAY;
    m = { tier: id, until, coupons: renew ? { dom: m.coupons.dom + t.coupons.dom, intl: m.coupons.intl + t.coupons.intl } : { ...t.coupons },
      pack: id === "vip" ? Math.max(m.pack, until) : m.pack };
  }
  for (const id of plans.filter((x) => getPlan(x)?.kind === "pack")) m = { ...m, pack: Math.max(m.pack, now) + getPlan(id).days * DAY };
  return m;
}

/**
 * x 這張訂單的價格或門檻，是不是「要有比 low 高的等級」才成立：換成 low 這個等級重算一次，
 * 有商品變貴、或會員門檻變成過不了，才算有靠。
 * 不算的：代購（不分會員價、沒有會員門檻）、女裝的一般會員（跟非會員同價、沒有會員門檻）、
 * 跳樓大拍賣（大家同價，只看自己的 20 件）。這些單跟會員方案無關，不該擋住人家取消方案單。
 */
function leansOn(x, low) {
  if (x.line === "daigou") return false;
  let regQty = 0, regAmount = 0;
  for (const l of x.lines) {
    if (l.plan) continue;
    const it = getItem(l.id);
    if (!it) continue;                                           // 商品已經不在商品庫了，算不出來就不擋
    const p = priceOf(it, low, { small: !!l.small });
    if (p > l.price) return true;                                // 降回去會變貴：這張單是照會員價算的
    if (it.line === "jp" && !it.clr) { regQty += l.qty; regAmount += p * l.qty; }
  }
  if (!regQty) return false;
  return low === "none" ? regAmount < NON_MIN : low === "gen" ? regQty < GEN_MIN_QTY : false;
}

/**
 * 如果把 o 這張方案訂單拿掉：從它送出前的樣子（o.before）開始，把比它晚、沒取消的方案訂單照順序重算一次。
 * 回 { member 重算後的會員資料, befores 那些訂單新的「送出前的樣子」, blocker 擋住不能取消的那張單 }
 * blocker：比它晚的訂單，價格或門檻是靠「這張單給的等級」才成立的（leansOn）；拿掉這張，那張單的錢就不對了。
 *   那張單還沒付款 → 請客人先取消那張；那張單已經付款 → 這張不能自己取消（不然等於沒付會員費卻拿到會員價），請他找客服。
 *   兩種都有的時候回已經付款的那張：先取消別張也沒用，直接請他找客服。
 */
function withoutOrder(o) {
  const all = S().orders;
  const later = all.slice(0, all.findIndex((x) => x.id === o.id)).filter((x) => x.status !== CANCELLED).reverse();      // 從早到晚
  const gave = RANK[tierAt(grant(o.before, plansOf(o), o.at), o.at)];
  let m = memberOf(o.before), blocker = null;
  const befores = {};
  for (const x of later) {
    if (x.before) { befores[x.id] = m; m = grant(m, plansOf(x), x.at); }
    const need = RANK[x.tier] || 0, low = tierAt(m, x.at);
    if (!x.lines.some((l) => !l.plan) || need > gave || RANK[low] >= need || !leansOn(x, low)) continue;
    const paid = !UNPAID.includes(x.status);
    if (!blocker || (paid && UNPAID.includes(blocker.status))) blocker = x;
  }
  return { member: m, befores, blocker };
}

function variantName(item, variant) {
  if (!variant) return undefined;
  if (item.line === "daigou") return item.dg?.variants?.find((v) => v.id === variant)?.name || variant;
  return variant;
}

const patchOrder = (id, fn) => session.set((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? fn(o) : o)) }));
const setStatus = (o, status, now) => ({ ...o, status, times: { ...o.times, [status]: now } });

export const listOrders = ({ line, status } = {}) => S().orders.filter((o) => (!line || o.line === line) && (!status || o.status === status));
/** 只買會員方案、素材包，沒有商品的單 */
export const planOnly = (o) => o.lines.length > 0 && o.lines.every((l) => l.plan);
/** 給客人看的訂單：補運費的單不自己佔一張，它跟著原本那張代購單走（付運費、看運費單都在原單裡）。不賣方案的 app 不列只買方案的單（在網頁買的，付款也在那邊） */
export const mainOrders = () => S().orders.filter((o) => !(o.ref && getOrder(o.ref)) && (sells() || !planOnly(o)));
export const getOrder = (id) => S().orders.find((o) => o.id === id);

/** 後五碼沒填好的時候說的話：現在是 LINE Pay 的交易號碼；以前選轉帳的單是匯款帳號 */
export const fiveAsk = (pay) => `請輸入 5 個數字（${pay === "bank" ? "你匯款帳號" : "LINE Pay 交易號碼"}的後五碼）`;

/** 回報付款（後五碼）。示範：幾秒後自動對帳成功 */
export function reportPayment(id, last5, now = Date.now()) {
  const five = lastFive(last5);
  if (five.length !== 5) throw new Error(fiveAsk(getOrder(id)?.pay));
  patchOrder(id, (o) => (o.status === "待付款" ? { ...setStatus(o, "已回報匯款", now), paid5: five } : o));
  return getOrder(id);
}

/** 對帳成功 → 已付款，開始湊單 */
export function confirmPaid(id, now = Date.now()) {
  patchOrder(id, (o) => (o.status === "已回報匯款" || o.status === "待付款"
    ? { ...setStatus(o, "已付款", now), groups: o.groups.map((g) => (g.state === "wait" ? { ...g, state: "pool", pct: poolNow(g.pool)?.pct ?? g.pct } : g)) } : o));
  return getOrder(id);
}

/** 部分到貨時：先寄已到的（first）或等全部到齊一起寄（together） */
export const chooseShip = (id, how) => patchOrder(id, (o) => ({ ...o, ship: how === "first" ? "first" : "together" }));

/**
 * 這張單現在為什麼不能取消（要給客人看的那句話）；可以取消就回空字串。
 * 只有這張單買了會員等級、而且後面有訂單是靠這個等級算的才會擋：
 *   那張還沒付款 → 先取消那張；那張已經付款 → 這張不能自己取消，請他用 LINE 找我們。
 */
export function cancelBlock(id) {
  if (remote) return "";                                        // 正式版由伺服器決定，不行的話 sendCancel 會說為什麼
  const o = getOrder(id);
  const b = o && o.status === "待付款" && o.before ? withoutOrder(o).blocker : null;
  if (!b) return "";
  const what = b.tier === "vip" ? "會員價" : "會員身分";
  return UNPAID.includes(b.status) ? `另一張訂單 ${b.id} 是用這個${what}算的。先取消那張，才能取消這張。`
    : `訂單 ${b.id} 已經用這個${what}付款了，這張要取消請用 LINE 找我們。`;
}

/**
 * 取消訂單（只有還沒付款的可以自己取消）。回傳這張訂單；沒取消成（已經付款、或 cancelBlock 說不行）就是原樣。
 * 這張單用掉的購物金會還回來；這張單送的購物金收回。
 * 這張單買的會員方案、素材包只收回「它自己給的」：後面如果還有別張方案訂單（例如先下一般會員沒付、又下 VIP 付了），
 * 那些照樣算數，等級不會被打回原形；那張單改記這張單送出前的樣子，之後取消它才回得到最原本的身分。
 */
export function cancelOrder(id, now = Date.now()) {
  const o = getOrder(id);
  if (!o || o.status !== "待付款") return o;
  const undo = o.before ? withoutOrder(o) : null;
  if (undo?.blocker) return o;
  session.set((s) => {
    let user = s.user;
    if (o.creditId) user = { ...user, credit: user.credit.map((c) => (c.id === o.creditId ? { ...c, used: false } : c)) };
    if (undo) user = { ...user, ...undo.member, credit: (user.credit || []).filter((c) => c.from !== o.id) };
    return { ...s, user, orders: s.orders.map((x) => (x.id === id ? setStatus(x, CANCELLED, now) : undo?.befores[x.id] ? { ...x, before: undo.befores[x.id] } : x)) };
  });
  return getOrder(id);
}

/* ---------- 示範：時間往前走 ---------- */

/** 走一步：回報超過幾秒的自動對帳成功；已付款的湊單進度往前；全部叫貨了就變「已叫貨」 */
export function demoTick(now = Date.now()) {
  const s = S();
  let changed = false;
  const pools = { ...s.pools };
  const orders = s.orders.map((o) => {
    if (o.status === "已回報匯款" && now - (o.times?.已回報匯款 || 0) >= 5000) {
      changed = true;
      return { ...setStatus(o, "已付款", now), groups: o.groups.map((g) => (g.state === "wait" ? { ...g, state: "pool", pct: (pools[g.pool]?.pct ?? getPool(g.pool)?.pct) ?? g.pct } : g)) };
    }
    if (o.status === "已付款" && o.groups.some((g) => g.state === "pool")) {
      let moved = false;
      const groups = o.groups.map((g) => {
        if (g.state !== "pool") return g;
        const poolPct = (pools[g.pool]?.pct ?? getPool(g.pool)?.pct) ?? 0;
        if (o.seed) {
          // 一開始就有的示範訂單：跟著這組的進度走，不自己往前推（不然打開幾秒就全部跑完了）
          if (poolPct >= 100) { moved = true; return { ...g, pct: 100, state: "po", at: now }; }
          if (poolPct > g.pct) { moved = true; return { ...g, pct: poolPct }; }
          return g;
        }
        // 你自己剛下的單：付款後這組的進度慢慢往前，湊滿就叫貨
        moved = true;
        const pct = Math.min(100, Math.max(g.pct, poolPct) + 2 + ((now / 1000 + g.pool.length) % 3 | 0));
        pools[g.pool] = pct >= 100 ? { pct: 100, state: "ordered" } : { pct, state: "open" };
        return pct >= 100 ? { ...g, pct: 100, state: "po", at: now } : { ...g, pct };
      });
      if (!moved) return o;
      changed = true;
      const next = { ...o, groups };
      return groups.every((g) => g.state !== "pool" && g.state !== "wait") ? setStatus(next, "已叫貨", now) : next;
    }
    return o;
  });
  if (changed) session.set({ orders, pools });
  return changed;
}

let timer = null;
/** 開始示範的時間（只在瀏覽器裡用；畫面離開客人版時要 stopDemo） */
export function startDemo(every = 3500) {
  if (timer || typeof setInterval === "undefined") return;
  timer = setInterval(() => { if (typeof document === "undefined" || !document.hidden) demoTick(); }, every);
}
export function stopDemo() { if (timer) { clearInterval(timer); timer = null; } }

/* ---------- 示範資料：從載入的商品動態挑，不寫死商品代號 ---------- */

export function seedSession(now = Date.now()) {
  if (S().seeded) return false;
  const jp = listItems({ line: "jp" }).filter((it) => it.pool && !it.clr);
  if (!jp.length) return false;
  const byPool = new Map();
  for (const it of jp) byPool.set(it.pool, [...(byPool.get(it.pool) || []), it]);
  const open = [...byPool.keys()].map((id) => getPool(id)).filter((p) => p && p.pct < 100).sort((a, b) => b.pct - a.pct);
  const hi = open[0], mid = open[Math.floor(open.length / 2)] || hi, lo = open[open.length - 1] || hi;
  const pick = (pool, n) => (byPool.get(pool.id) || []).slice(0, n);
  const line = (it, k, extra = {}) => { const qty = it.unit * k, price = priceOf(it, "gen"); return { id: it.id, name: it.name, img: it.img, qty, price, sub: price * qty, pool: it.pool, ...extra }; };
  const mk = (o) => { const total = o.lines.reduce((n, l) => n + l.sub, 0); return { goods: total, total, discount: 0, pay: "linepay", note: "", tier: "gen", pickup: { name: "小美", phone: "0900-000-000", store: "7-11 示範門市" }, ...o }; };
  const T = (ago) => now - ago;

  const a = pick(hi, 2).map((it) => line(it, 2));
  const b = [...pick(hi, 3).slice(2), ...pick(mid, 2), ...pick(lo, 1)].map((it) => line(it, 1));
  const c = [...pick(mid, 3).slice(1), ...pick(lo, 2).slice(1)].map((it) => line(it, 2));
  // 最早那張（已出貨）多放兩款廠商有給尺寸的：我的商城示範上架時，看得到尺寸怎麼跟著帶過去
  const tail = jp.slice(-3), d = [...tail, ...jp.filter((it) => sizeOf(it) && !tail.includes(it)).slice(0, 2)].map((it) => line(it, 1));
  const orders = [];
  if (a.length) orders.push(mk({ id: orderId("jp", T(3 * HOUR)), line: "jp", at: T(3 * HOUR), status: "待付款", times: { 待付款: T(3 * HOUR) }, lines: a,
    groups: [{ pool: hi.id, label: hi.label, pct: hi.pct, state: "wait" }] }));
  if (b.length) {
    const gs = [...new Set(b.map((l) => l.pool))].map((id) => { const p = getPool(id); return { pool: id, label: p.label, pct: p.pct, state: "pool" }; });
    orders.push(mk({ id: orderId("jp", T(2 * DAY)), line: "jp", at: T(2 * DAY), status: "已付款", paid5: "00000",
      times: { 待付款: T(2 * DAY), 已回報匯款: T(2 * DAY - HOUR), 已付款: T(2 * DAY - 2 * HOUR) }, lines: b, groups: gs }));
  }
  if (c.length) {
    const ids = [...new Set(c.map((l) => l.pool))];
    const gs = ids.map((id, i) => { const p = getPool(id); return i === 0 ? { pool: id, label: p.label, pct: 100, state: "arr", at: T(1 * DAY) } : { pool: id, label: p.label, pct: 100, state: "po", at: T(6 * DAY) }; });
    orders.push(mk({ id: orderId("jp", T(19 * DAY)), line: "jp", at: T(19 * DAY), status: "已到貨", paid5: "00000",
      times: { 待付款: T(19 * DAY), 已回報匯款: T(19 * DAY - HOUR), 已付款: T(19 * DAY - 3 * HOUR), 已叫貨: T(17 * DAY), 已到貨: T(1 * DAY) }, lines: c, groups: gs }));
  }
  if (d.length) {
    const ids = [...new Set(d.map((l) => l.pool))];
    orders.push(mk({ id: orderId("jp", T(34 * DAY)), line: "jp", at: T(34 * DAY), status: "已出貨", paid5: "00000", track: "示範單號 0000-0000", ship: "together",
      times: { 待付款: T(34 * DAY), 已回報匯款: T(34 * DAY - HOUR), 已付款: T(34 * DAY - 2 * HOUR), 已叫貨: T(30 * DAY), 已到貨: T(11 * DAY), 已出貨: T(9 * DAY) },
      lines: d, groups: ids.map((id) => ({ pool: id, label: getPool(id).label, pct: 100, state: "sh", at: T(9 * DAY) })) }));
  }
  const w = listItems({ line: "women" }).filter((it) => !it.quote).slice(0, 2);
  if (w.length) {
    const lines = w.map((it) => { const price = priceOf(it, "gen"); return { id: it.id, name: it.name, img: it.img, variant: `${it.colors?.[0] || ""}・${it.sizes?.[0] || "F"}`, qty: 2, price, sub: price * 2 }; });
    orders.push(mk({ id: orderId("women", T(5 * DAY)), line: "women", at: T(5 * DAY), status: "已叫貨", paid5: "00000",
      times: { 待付款: T(5 * DAY), 已回報匯款: T(5 * DAY - HOUR), 已付款: T(5 * DAY - 2 * HOUR), 已叫貨: T(4 * DAY) }, lines, groups: [{ pool: "women", label: "女裝", pct: 100, state: "direct" }] }));
  }
  const proxies = listItems({ line: "daigou" }).filter((it) => it.dg?.mode === "buy" && !it.dg.openIn), dg = proxies[0];
  if (dg) {
    const v = dg.dg.variants[0], cost = dgCost(dg, v.id, "buy", 1);
    orders.push(mk({ id: orderId("daigou", T(1 * DAY)), line: "daigou", at: T(1 * DAY), status: "已付款", paid5: "00000",
      times: { 待付款: T(1 * DAY), 已回報匯款: T(1 * DAY - HOUR), 已付款: T(1 * DAY - 2 * HOUR) },
      lines: [{ id: dg.id, name: dg.name, img: dg.img, variant: v.name, mode: "buy", qty: 1, price: cost.total, sub: cost.total }], groups: [] }));
  }
  // 另一張代購：買到、到台灣、秤好重量了，等客人補運費
  const came = proxies.find((it) => it !== dg);
  if (came) {
    const v = came.dg.variants[0], cost = dgCost(came, v.id, "buy", 1), far = shipFee({ kind: "intl", kg: 1 });
    orders.push(mk({ id: orderId("daigou", T(16 * DAY)), line: "daigou", at: T(16 * DAY), status: "已到貨", paid5: "00000",
      times: { 待付款: T(16 * DAY), 已回報匯款: T(16 * DAY - HOUR), 已付款: T(16 * DAY - 2 * HOUR), 已叫貨: T(12 * DAY), 已到貨: T(5 * HOUR) },
      feeNote: `國際運費 1 公斤 NT$${far}＋賣貨便 NT$${shipFee()}＝NT$${far + shipFee()}`,
      lines: [{ id: came.id, name: came.name, img: came.img, variant: v.name, mode: "buy", qty: 1, price: cost.total, sub: cost.total }], groups: [] }));
  }
  orders.sort((x, y) => y.at - x.at);
  for (const o of orders) o.seed = true;
  session.set((s) => ({ ...s, orders: [...s.orders, ...orders], seeded: true, user: { ...s.user, until: s.user.until || now + 18 * DAY } }));
  return true;
}

/** 刪除帳號／重設：這台裝置上的客人資料全部清掉 */
export function resetSession() { if (remote) nobody(); else session.reset(); }
/** 登出：會員、訂單、收件資料清掉；購物車留著，下次同一個人登入還在 */
export const signOut = () => session.set((s) => ({ ...s, ...JSON.parse(JSON.stringify(NOBODY)), cart: s.cart, cartAt: s.cartAt, sending: s.sending }));

export { STATUS };
