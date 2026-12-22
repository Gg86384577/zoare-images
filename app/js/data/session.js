// ZOARÉ app — 客人的狀態：會員、購物車、訂單、取貨門市
// 這是示範版：資料存在這台裝置。接上正式系統時，這個檔的函式改成呼叫伺服器，畫面不用動。

import { createStore } from "../core/store.js";
import { getItem, getPool, listItems, listPools } from "./catalog.js";
import { priceOf, snapQty, cartCheck, effectiveTier, getPlan, TIERS, VIP_CREDIT, dgCost, STATUS, CANCELLED } from "./rules.js";

const DAY = 86400000;
const HOUR = 3600000;

const INITIAL = {
  user: { name: "小美", tier: "gen", until: 0, coupons: { dom: 5, intl: 0 }, credit: [], pack: 0 },
  line: "jp",                       // 現在逛哪一條線：jp 批發｜daigou 代購｜women 女裝批發
  cart: [],                         // [{ id, qty, small?, variant?, mode? }]；會員方案的 id 是 "plan:vip"
  orders: [],
  pickup: { name: "", phone: "", store: "" },
  pools: {},                        // 湊單進度的變化（示範：付款後會往前走）
  seeded: false,
};

export const session = createStore("session", INITIAL, { version: 3 });

const S = () => session.get();
const uid = (n = 4) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

/* ---------- 線與會員 ---------- */

export const setLine = (line) => { if (["jp", "daigou", "women"].includes(line) && S().line !== line) session.set({ line }); };

/** 示範用：直接換會員等級（正式版是買方案、付款後生效） */
export function setTier(tier, now = Date.now()) {
  if (!TIERS[tier]) return;
  const credit = tier === "vip" ? Array.from({ length: VIP_CREDIT.n }, (_, i) => ({ id: "c" + uid(5) + i, amt: VIP_CREDIT.amt, min: VIP_CREDIT.min, exp: now + VIP_CREDIT.days * DAY, used: false })) : [];
  session.set((s) => ({ ...s, user: { ...s.user, tier, until: tier === "none" ? 0 : now + 30 * DAY, coupons: { ...TIERS[tier].coupons }, credit, pack: tier === "vip" ? now + 30 * DAY : s.user.pack } }));
}

/** 現在這張單用哪個等級算（購物車裡有會員方案就先升級） */
export const tierNow = () => effectiveTier(cartLines("jp"), S().user.tier);

/** 可以拿開團素材（宣傳圖）嗎：VIP 或買了素材包 */
export const hasPack = (now = Date.now()) => S().user.tier === "vip" || (S().user.pack || 0) > now;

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

/** 購物車內容。可以只看一條線 */
export function cartLines(line) {
  const raw = S().cart;
  const tier = effectiveTier(raw.filter((l) => l.id.startsWith("plan:")).map((l) => ({ plan: getPlan(l.id.slice(5)), qty: 1 })).filter((l) => l.plan), S().user.tier);
  return raw.map((l) => resolve(l, tier)).filter((r) => r && (!line || r.line === line));
}

/** 購物車有幾樣（分頁列的小數字） */
export const cartCount = (line) => cartLines(line).length;

/** 這個商品（這個款式）現在車裡有幾個 */
export const cartQty = (id, opts = {}) => S().cart.find((l) => sameLine(l, id, opts))?.qty || 0;

/** 這一款女裝全部顏色加起來幾件（每款 2 件起） */
export const cartStyleQty = (id) => S().cart.filter((l) => l.id === id).reduce((n, l) => n + l.qty, 0);

function fixQty(id, qty, opts) {
  const item = getItem(id);
  if (!item) return 0;
  if (item.line === "jp") return snapQty(item, qty, opts);
  let n = Math.max(1, Math.round(qty));
  if (item.line === "daigou") {
    const v = item.dg?.variants?.find((x) => x.id === opts.variant);
    if (v?.limit) n = Math.min(n, v.limit);
  }
  return n;
}

/** 加進購物車（批發會自動湊成訂購單位的倍數）。回傳這一列現在的數量 */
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
  const o = { id, qty: n };
  if (opts.small) o.small = true;
  if (opts.variant) o.variant = opts.variant;
  if (item.line === "daigou") o.mode = opts.mode || item.dg?.mode || "buy";
  session.set((s) => {
    const i = s.cart.findIndex((l) => sameLine(l, id, opts));
    const cart = i >= 0 ? s.cart.map((l, j) => (j === i ? o : l)) : [...s.cart, o];
    return { ...s, cart };
  });
  return n;
}

export const cartRemove = (id, opts = {}) => session.set((s) => ({ ...s, cart: s.cart.filter((l) => !sameLine(l, id, opts)) }));

/** 清空購物車（可以只清一條線） */
export const cartClear = (line) => session.set((s) => ({ ...s, cart: line ? s.cart.filter((l) => lineOfCart(l) !== line) : [] }));

/** 會員方案是放進購物車的品項。同一類（等級／素材包）只留一個 */
export function joinPlan(planId) {
  const plan = getPlan(planId);
  if (!plan) return;
  session.set((s) => ({ ...s, cart: [...s.cart.filter((l) => !(l.id.startsWith("plan:") && getPlan(l.id.slice(5))?.kind === plan.kind)), { id: "plan:" + planId, qty: 1 }] }));
}
export const leavePlan = (planId) => session.set((s) => ({ ...s, cart: s.cart.filter((l) => l.id !== "plan:" + planId) }));
export const planInCart = (planId) => S().cart.some((l) => l.id === "plan:" + planId);

/** 檢查這條線的購物車能不能下單（門檻、單位、湊單分組、VIP 可以省多少） */
export const checkCart = (line = S().line, now = Date.now()) => cartCheck(cartLines(line), S().user.tier, { getPool: poolNow, now });

/** 這張單可以用的購物金（沒用過、沒過期、金額有到） */
export function creditsUsable(amount, now = Date.now()) {
  return (S().user.credit || []).filter((c) => !c.used && c.exp > now && amount >= c.min);
}

/* ---------- 訂單 ---------- */

const PREFIX = { jp: "ZO", women: "ZW", daigou: "ZD" };
function orderId(line, now) {
  const d = new Date(now);
  const ymd = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  return PREFIX[line] + ymd + uid(4);
}

/** 訂單裡每個湊單組的一句話 */
export function groupText(g) {
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  switch (g.state) {
    case "wait": return `付款後開始湊單（這組目前 ${g.pct}%）`;
    case "pool": return g.pct >= 100 ? "已湊滿，準備向日本叫貨" : `湊單中 ${g.pct}%・湊滿後約 2–3 週`;
    case "po": return `已向日本叫貨（${md(g.at)}），約 2–3 週到台灣`;
    case "arr": return `已到台灣（${md(g.at)}）`;
    case "sh": return `已寄出（${md(g.at)}）`;
    case "direct": return "不用湊單，付款後安排出貨";
    default: return "";
  }
}

/**
 * 送出訂單。line：哪一條線；pay："bank" 銀行轉帳｜"linepay" LINE Pay；pickup：{ name, phone, store }
 * 不能下單時會丟出錯誤（訊息就是要給客人看的那句話）。
 */
export function placeOrder({ line = S().line, pay = "bank", pickup, creditId, note = "" } = {}, now = Date.now()) {
  const check = checkCart(line, now);
  if (!check.ok) throw new Error(check.issues[0]?.text || "購物車是空的");
  const p = pickup || S().pickup;
  if (!p?.name?.trim() || !p?.phone?.trim() || !p?.store?.trim()) throw new Error("請填寫收件人、電話與 7-11 取貨門市");
  const credit = creditId ? creditsUsable(check.goods, now).find((c) => c.id === creditId) : null;
  const discount = credit ? credit.amt : 0;
  const lines = check.groups.flatMap((g) => g.lines.map((l) => (l.plan
    ? { id: "plan:" + l.plan.id, name: l.plan.name + "（" + (l.plan.per ? "1 個月" : l.plan.days + " 天") + "）", qty: 1, price: l.price, sub: l.sub, plan: l.plan.id }
    : { id: l.item.id, name: l.item.name, img: l.item.img, variant: variantName(l.item, l.variant), small: l.small || undefined, mode: l.mode,
        qty: l.qty, price: l.price, sub: l.sub, pool: g.kind === "pool" ? g.id : undefined })));
  const groups = check.groups.filter((g) => g.kind === "pool" || g.kind === "direct" || g.kind === "clr").map((g) => (g.kind === "pool"
    ? { pool: g.id, label: g.label, pct: g.pool?.pct ?? 0, state: "wait" }
    : { pool: g.id, label: g.label, pct: 100, state: "direct" }));
  const order = { id: orderId(line, now), line, at: now, status: "待付款", times: { 待付款: now }, lines, total: Math.max(0, check.total - discount), goods: check.goods,
    discount, pay, pickup: { ...p }, note, groups, tier: check.tier };
  if (credit) order.creditId = credit.id;
  // 這張單有買會員方案或素材包：記下原本的樣子，沒付款就取消的話要還原
  if (lines.some((l) => l.plan)) { const u = S().user; order.before = { tier: u.tier, until: u.until, coupons: { ...u.coupons }, pack: u.pack }; }
  const ids = new Set(check.groups.flatMap((g) => g.lines.map((l) => l.key)));
  session.set((s) => {
    let user = s.user;
    // 買會員方案：送出訂單就先升級（3 天沒付款會恢復，跟現有商城一樣）
    for (const l of lines) {
      if (l.plan === "gen" || l.plan === "vip") {
        const t = TIERS[l.plan];
        user = { ...user, tier: l.plan, until: now + 30 * DAY, coupons: { ...t.coupons },
          credit: l.plan === "vip" ? [...user.credit, ...Array.from({ length: VIP_CREDIT.n }, (_, i) => ({ id: "c" + uid(5) + i, amt: VIP_CREDIT.amt, min: VIP_CREDIT.min, exp: now + VIP_CREDIT.days * DAY, used: false, from: order.id }))] : user.credit,
          pack: l.plan === "vip" ? now + 30 * DAY : user.pack };
      }
      if (l.plan === "pack-week") user = { ...user, pack: Math.max(user.pack || 0, now) + 7 * DAY };
      if (l.plan === "pack-month") user = { ...user, pack: Math.max(user.pack || 0, now) + 28 * DAY };
    }
    if (credit) user = { ...user, credit: user.credit.map((c) => (c.id === credit.id ? { ...c, used: true } : c)) };
    return { ...s, user, pickup: { ...p }, orders: [order, ...s.orders], cart: s.cart.filter((l) => !ids.has(l.id.startsWith("plan:") ? l.id : keyOf(l.id, l))) };
  });
  return order;
}

function variantName(item, variant) {
  if (!variant) return undefined;
  if (item.line === "daigou") return item.dg?.variants?.find((v) => v.id === variant)?.name || variant;
  return variant;
}

const patchOrder = (id, fn) => session.set((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? fn(o) : o)) }));
const setStatus = (o, status, now) => ({ ...o, status, times: { ...o.times, [status]: now } });

export const listOrders = ({ line, status } = {}) => S().orders.filter((o) => (!line || o.line === line) && (!status || o.status === status));
export const getOrder = (id) => S().orders.find((o) => o.id === id);

/** 回報付款（後五碼）。示範：幾秒後自動對帳成功 */
export function reportPayment(id, last5, now = Date.now()) {
  const five = String(last5 || "").replace(/\D/g, "").slice(-5);
  if (five.length !== 5) throw new Error("請輸入 5 個數字（你匯款帳號的後五碼）");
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
 * 取消訂單（只有還沒付款的可以自己取消）。
 * 這張單用掉的購物金會還回來；這張單買的會員方案、素材包也一起取消（等級回到原本的，送的購物金收回）。
 */
export function cancelOrder(id, now = Date.now()) {
  const o = getOrder(id);
  if (!o || o.status !== "待付款") return o;
  session.set((s) => {
    let user = s.user;
    if (o.creditId) user = { ...user, credit: user.credit.map((c) => (c.id === o.creditId ? { ...c, used: false } : c)) };
    if (o.before) user = { ...user, ...o.before, coupons: { ...o.before.coupons }, credit: user.credit.filter((c) => c.from !== o.id || c.used) };
    return { ...s, user, orders: s.orders.map((x) => (x.id === id ? setStatus(x, CANCELLED, now) : x)) };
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
  const mk = (o) => { const total = o.lines.reduce((n, l) => n + l.sub, 0); return { goods: total, total, discount: 0, pay: "bank", note: "", tier: "gen", pickup: { name: "小美", phone: "0900-000-000", store: "7-11 示範門市" }, ...o }; };
  const T = (ago) => now - ago;

  const a = pick(hi, 2).map((it) => line(it, 2));
  const b = [...pick(hi, 3).slice(2), ...pick(mid, 2), ...pick(lo, 1)].map((it) => line(it, 1));
  const c = [...pick(mid, 3).slice(1), ...pick(lo, 2).slice(1)].map((it) => line(it, 2));
  const d = jp.slice(-3).map((it) => line(it, 1));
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
  const dg = listItems({ line: "daigou" }).find((it) => it.dg?.mode === "buy" && !it.dg.openIn);
  if (dg) {
    const v = dg.dg.variants[0], cost = dgCost(dg, v.id, "buy", 1);
    orders.push(mk({ id: orderId("daigou", T(1 * DAY)), line: "daigou", at: T(1 * DAY), status: "已付款", paid5: "00000",
      times: { 待付款: T(1 * DAY), 已回報匯款: T(1 * DAY - HOUR), 已付款: T(1 * DAY - 2 * HOUR) },
      lines: [{ id: dg.id, name: dg.name, img: dg.img, variant: v.name, mode: "buy", qty: 1, price: cost.total, sub: cost.total }], groups: [] }));
  }
  orders.sort((x, y) => y.at - x.at);
  for (const o of orders) o.seed = true;
  session.set((s) => ({ ...s, orders: [...s.orders, ...orders], seeded: true, user: { ...s.user, until: s.user.until || now + 18 * DAY } }));
  return true;
}

/** 刪除帳號／重設：這台裝置上的客人資料全部清掉 */
export function resetSession() { session.reset(); }

export { STATUS };
