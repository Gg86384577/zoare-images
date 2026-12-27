// ZOARÉ app — 規則（純函式，不碰畫面、不存資料）
// 價格、訂購單位、徽章、交期、湊單、下單門檻、運費、代購費、訂單進度。
// 全部照現有商城的規則；給客人看的字只有新台幣，不會出現日幣、人民幣、進價、廠商名。

const HOUR = 3600000;

/* ---------- 會員等級與方案 ---------- */

export const NON_MIN = 3000;      // 非會員：整張訂單滿 NT$3,000
export const GEN_MIN_QTY = 21;    // 一般會員：混搭滿 21 件
export const CLR_MIN = 20;        // 跳樓大拍賣：專區混搭滿 20 件
export const WOMEN_MIN = 2;       // 女裝：每款 2 件起（可以混色）
export const VIP_CREDIT = { n: 5, amt: 200, min: 3000, days: 30 };   // VIP 購物金：5 張 NT$200，單筆滿 NT$3,000 用一張，30 天

export const TIERS = {
  none: { id: "none", name: "非會員", fee: 0, rule: "整張訂單滿 NT$3,000 就能下單", coupons: { dom: 0, intl: 0 },
    perks: ["一般價", "整張訂單滿 NT$3,000"] },
  gen: { id: "gen", name: "一般會員", fee: 100, rule: "混搭滿 21 件就能下單，不看金額", coupons: { dom: 5, intl: 0 },
    perks: ["一般價", "混搭滿 21 件就能下單", "每月 5 張國內運費券"] },
  vip: { id: "vip", name: "VIP", fee: 1000, rule: "不用湊總件數，每款買到最少數量就能下單", coupons: { dom: 10, intl: 10 },
    perks: ["批發用 VIP 價（代購、跳樓大拍賣大家同價）", "不用湊總件數", "每月 10 張國內＋10 張國際運費券", "購物金 NT$1,000（5 張 NT$200，單筆滿 NT$3,000 用一張）", "開團素材包免費", "可以開自己的商城"] },
};

export const PLANS = [
  { id: "gen", kind: "tier", name: "一般會員", price: 100, per: "月", text: "混搭滿 21 件就能下單，每月 5 張國內運費券" },
  { id: "vip", kind: "tier", name: "VIP", price: 1000, per: "月", text: "批發用 VIP 價、不用湊總件數、運費券 10＋10 張、購物金 NT$1,000、開團素材包免費、可以開自己的商城" },
  { id: "pack-week", kind: "pack", name: "開團素材包（單週）", price: 149, days: 7, text: "這週新品的宣傳圖和三個平台的開團文案" },
  { id: "pack-month", kind: "pack", name: "開團素材包（包月）", price: 399, days: 28, text: "四週的宣傳圖和開團文案，比單週划算" },
];
export const getPlan = (id) => PLANS.find((p) => p.id === id);
/** 這個代購標的是代購費（商品自己在官網買），不是商品的價錢 */
export const feeOnly = (item) => item?.line === "daigou" && !item.quote && item.dg?.mode === "self";
/** VIP 在一款商品上看到的那一句：不用湊總件數，但那一款自己一次要買幾個還是照算（跟 LINE 說的一樣） */
export const vipRule = (u) => (u > 1 ? `VIP 不用湊總件數，這款 ${u} 個起就能下單。` : "VIP 不用湊總件數，買 1 個也能下單。");

/* ---------- 價格與數量 ---------- */

export const ORIGIN = { jp: "日本", kr: "韓國", cn: "中國" };

/**
 * 湊單組給客人看的名字。伺服器給的代號是一串 6、7 個字（「湊單組 1TVCMO1」），只寫最後三碼就好認（「湊單組 MO1」）；
 * 剛好跟別組一樣的才多寫一碼。其他名字（少量・…、跳樓大拍賣）照原樣。回傳 Map：原本的名字 → 給人看的名字
 */
export function poolLabels(ids) {
  const code = (id) => /^湊單組\s*([0-9A-Z]{4,})$/.exec(id || "")?.[1] || "";
  const all = [...new Set(ids.map(code).filter(Boolean))];
  return new Map(ids.map((id) => {
    const c = code(id);
    if (!c) return [id, id];
    let n = 3;
    while (n < c.length && all.some((x) => x !== c && x.endsWith(c.slice(-n)))) n++;
    return [id, `湊單組 ${c.slice(-n)}`];
  }));
}

/**
 * 這個客人買一個多少錢。VIP 用 VIP 價，其他人用一般價；少量叫貨貴 5%；跳樓大拍賣大家同價。
 * 只有批發（IP、女裝）分 VIP／非 VIP；代購價格大家一樣（老闆 12/24），代購商品的 g、v 是同一個數字，金額用 dgCost 算，不看會員等級。
 */
export function priceOf(item, tier = "none", { small = false } = {}) {
  if (!item) return 0;
  const src = small && item.small ? item.small : item;
  return tier === "vip" && !item.clr ? src.v || src.g : src.g;
}

/** 一次要買幾個（訂購單位） */
export function unitOf(item, { small = false } = {}) {
  if (!item) return 1;
  return Math.max(1, (small && item.small ? item.small.unit : item.unit) || 1);
}

/**
 * 把數量調成合法的：至少一個單位、而且是單位的倍數（往上湊）；有剩餘數量就不超過。
 * opts.left：現在真正剩幾個（扣掉已經下單的）；沒給就用商品資料上的數字。
 */
export function snapQty(item, qty, opts = {}) {
  const u = unitOf(item, opts);
  let n = Math.max(u, Math.ceil((Number(qty) || 0) / u) * u);
  const left = opts.left ?? item?.left;
  if (left != null) n = Math.min(n, Math.max(u, Math.floor(left / u) * u));
  return n;
}

/** VIP 一個可以省多少 */
export const vipSave = (item, opts) => (item && !item.clr ? Math.max(0, priceOf(item, "none", opts) - priceOf(item, "vip", opts)) : 0);

/* ---------- 徽章與交期 ---------- */

/** 徽章：現貨一定帶出貨國、預購帶出貨國；代購另外標 */
export function badgeOf(item) {
  if (!item) return { kind: "now", text: "" };
  const where = ORIGIN[item.origin] || "日本";
  if (item.line === "daigou") return { kind: "pre", text: `${where}代購` };
  return item.stock === "pre" ? { kind: "pre", text: `${where}預購` } : { kind: "now", text: `${where}現貨` };
}

/** 只能自己在官網買的代購 */
const selfOnly = (item) => !!item.dg?.only && item.dg.mode === "self";

/** 預購還沒有出貨時間時的說法（後面接「出貨」「從韓國出貨」） */
export const NO_DATE = "廠商確認時間後";

/** 交期，一句白話 */
export function leadText(item) {
  if (!item) return "";
  const where = ORIGIN[item.origin] || "日本";
  if (item.line === "daigou") return (selfOnly(item) ? `${where}收到後寄回台灣` : `買到後從${where}寄回`) + "，到貨秤重後補運費";
  if (item.clr) return `數量有限，不用湊單；付款後從${where}寄出`;
  if (item.stock === "pre") return `${item.shipText || NO_DATE}從${where}出貨`;
  if (item.origin === "jp") return "廠商湊滿後約 2–3 週";
  return "付款後約 1–2 週到台灣";
}

/** 徽章旁邊的說明：現貨不是台灣現貨，要講清楚 */
export function stockNote(item) {
  if (!item) return "";
  const where = ORIGIN[item.origin] || "日本";
  if (item.line === "daigou") return selfOnly(item) ? `你自己在官網買，寄到我們${where}的地址；不是台灣現貨` : `幫你在${where}買，不是台灣現貨`;
  if (item.clr) return `隨意搭配滿 ${CLR_MIN} 件就能下單，不用會員、不用湊單；賣完就沒有了`;
  if (item.stock === "pre") return `現在可以先下單，${item.shipText ? `${item.shipText}才` : "等廠商確認出貨時間，再"}從${where}出貨`;
  if (item.origin === "jp") return "日本廠商有庫存，湊滿就向日本叫貨（不是台灣現貨）";
  return `${where}有庫存，付款後從${where}寄出（不是台灣現貨）`;
}

/* ---------- 湊單 ---------- */

/** 湊單進度：只給百分比和「約 NT$30,000」，不給金額明細 */
export function poolView(pool) {
  if (!pool) return null;
  const pct = Math.max(0, Math.min(100, Math.round(pool.pct || 0)));
  const target = pool.target || (pool.kind === "small" ? "約 NT$10,000" : "約 NT$30,000");
  const goal = pool.kind === "small" ? 10000 : 30000;
  const left = Math.max(0, Math.round((goal * (100 - pct)) / 100 / 100) * 100);
  let text;
  if (pool.state === "ordered") text = "已向日本叫貨，約 2–3 週到台灣";
  else if (pct >= 100 || pool.state === "full") text = "已湊滿，準備向日本叫貨";
  else text = `湊單中 ${pct}%・湊滿後約 2–3 週`;
  return { id: pool.id, label: pool.label, kind: pool.kind || "normal", pct, target, left, state: pool.state || "open", text,
    leftText: pct >= 100 ? "已湊滿" : `還差約 NT$${left.toLocaleString("en-US")}（不是價格，是這組還差多少就叫貨）` };
}

/* ---------- 購物車檢查 ---------- */

/** 購物車裡有會員方案時，這張單就先用新的等級算（跟現有商城一樣） */
export function effectiveTier(lines, tier = "none") {
  const rank = { none: 0, gen: 1, vip: 2 };
  let t = tier;
  for (const l of lines || []) if (l.plan && l.plan.kind === "tier" && rank[l.plan.id] > rank[t]) t = l.plan.id;
  return t;
}

/**
 * 檢查一條線（批發／女裝／代購）的購物車能不能下單。
 * lines: [{ item, qty, small?, variant?, mode? } | { plan, qty }]
 * 第三個參數（都可以不給）：
 *   getPool(id) 湊單組現在的進度｜now 現在的時間（看結單、開放時間）
 *   bought(item, variantId?) 這個客人以前買過幾個（代購的每人限購要一起算）
 *   leftOf(item) 跳樓大拍賣現在真正剩幾個（扣掉已經下單的）
 * 回傳 { ok, tier, total, goods, qty, issues, groups, vipSaves }
 */
export function cartCheck(lines, tier = "none", { getPool, now = Date.now(), bought, leftOf } = {}) {
  lines = (lines || []).filter((l) => l && (l.item || l.plan) && l.qty > 0);
  const t = effectiveTier(lines, tier);
  const issues = [];
  let total = 0, goods = 0, qty = 0, vipSaves = 0, clrQty = 0, regQty = 0, regAmount = 0;
  const groups = new Map();
  const group = (id, label, kind, pool) => {
    if (!groups.has(id)) groups.set(id, { id, label, kind, pool: pool || null, lines: [], sub: 0, qty: 0 });
    return groups.get(id);
  };
  /** 這一組從哪一國出貨（同一組有兩國的就不寫） */
  const from = (g, it) => { g.origin = g.origin === undefined || g.origin === it.origin ? it.origin : ""; };
  const styleQty = new Map();     // 女裝：每款合計件數
  const dgQty = new Map();        // 代購：每個商品合計

  for (const l of lines) {
    if (l.plan) {
      const sub = l.plan.price * l.qty;
      total += sub;
      const g = group("plan", "會員方案", "plan");
      g.lines.push({ ...l, price: l.plan.price, sub }); g.sub += sub;
      continue;
    }
    const it = l.item;
    const price = it.line === "daigou" ? dgCost(it, l.variant, l.mode, 1).total : priceOf(it, t, { small: l.small });
    const sub = price * l.qty;
    total += sub; goods += sub; qty += l.qty;
    const row = { ...l, price, sub };

    if (it.line === "daigou") {
      const g = group("dg", "代購", "daigou"); g.lines.push(row); g.sub += sub; g.qty += l.qty;
      const vs = it.dg?.variants || [];
      const v = vs.find((x) => x.id === l.variant);
      if (dgState(it, now) !== "open") issues.push({ code: "closed", item: it, text: `「${it.name}」現在不能下單（還沒開放或已經結單）` });
      // 沒選款式就不知道是哪一款，限購也算不了：不能下單
      if (vs.length && !v) issues.push({ code: "variant", item: it, text: `「${it.name}」要先選款式` });
      // 每人限購：這次要買的＋以前買過的（沒取消的訂單）一起算
      const had = v && bought ? bought(it, v.id) : 0;
      if (v?.limit && l.qty + had > v.limit) issues.push({ code: "limit", item: it, text: had ? `「${it.name}・${v.name}」每人限 ${v.limit} 個，你已經買過 ${had} 個` : `「${it.name}・${v.name}」每款最多 ${v.limit} 個` });
      dgQty.set(it.id, (dgQty.get(it.id) || 0) + l.qty);
      const hadAll = bought ? bought(it) : 0;
      if (it.dg?.totalLimit && dgQty.get(it.id) + hadAll > it.dg.totalLimit) issues.push({ code: "limit", item: it, text: hadAll ? `「${it.name}」每人最多 ${it.dg.totalLimit} 個，你已經買過 ${hadAll} 個` : `「${it.name}」這次最多 ${it.dg.totalLimit} 個` });
      continue;
    }
    if (it.line === "women") {
      const g = group("women", "女裝", "women"); g.lines.push(row); g.sub += sub; g.qty += l.qty; from(g, it);
      styleQty.set(it.id, { item: it, n: (styleQty.get(it.id)?.n || 0) + l.qty });
      if (it.quote) issues.push({ code: "quote", item: it, text: `「${it.name}」要私訊報價，不能直接下單` });
      continue;
    }
    // 批發
    const u = unitOf(it, { small: l.small });
    if (l.qty < u || l.qty % u !== 0) issues.push({ code: "unit", item: it, text: `「${it.name}」一次要買 ${u} 個（或 ${u} 的倍數），現在是 ${l.qty} 個` });
    // 有結單時間的商品，時間過了就不能再下單（畫面上也已經寫「已結單」）
    if (it.deadline && it.deadline <= now) issues.push({ code: "closed", item: it, text: `「${it.name}」已經結單，不能下單` });
    if (it.clr) {
      clrQty += l.qty;
      const left = leftOf ? leftOf(it) : it.left;
      if (left != null && l.qty > left) issues.push({ code: "stock", item: it, left, text: left > 0 ? `「${it.name}」只剩 ${left} 個` : `「${it.name}」已經賣完了` });
      const g = group("clr", "跳樓大拍賣", "clr"); g.lines.push(row); g.sub += sub; g.qty += l.qty; from(g, it);
      continue;
    }
    regQty += l.qty; regAmount += sub;
    vipSaves += vipSave(it, { small: l.small }) * l.qty;
    const poolId = l.small && it.small ? it.small.pool : it.pool;
    if (poolId) {
      const pool = getPool ? getPool(poolId) : null;
      const g = group(poolId, pool?.label || "湊單組", "pool", pool); g.lines.push(row); g.sub += sub; g.qty += l.qty;
    } else {
      // 不用湊單的：現貨一組、預購自己一組（預購不是現貨，要寫什麼時候出貨）
      const where = ORIGIN[it.origin] || "";
      const pre = it.stock === "pre";
      const g = pre ? group(`direct-${it.origin}-pre`, "", "direct") : group("direct-" + it.origin, `${where}現貨・不用湊單`, "direct");
      g.lines.push(row); g.sub += sub; g.qty += l.qty; from(g, it);
      if (pre && (!g.pre || (it.shipAt || 0) > g.shipAt)) {       // 同一組有好幾款預購：照最晚出貨的那一款寫
        Object.assign(g, { pre: true, shipAt: it.shipAt || 0, shipText: it.shipText || "", label: `${where}預購・${it.shipText || NO_DATE}從${where}出貨` });
      }
    }
  }

  // 門檻（會員方案、跳樓大拍賣都不算進門檻）
  if (regQty > 0) {
    if (t === "none" && regAmount < NON_MIN) {
      issues.push({ code: "amount", need: NON_MIN - regAmount, have: regAmount, text: `非會員整張訂單要滿 NT$${NON_MIN.toLocaleString("en-US")}，還差 NT$${(NON_MIN - regAmount).toLocaleString("en-US")}` });
    } else if (t === "gen" && regQty < GEN_MIN_QTY) {
      issues.push({ code: "qty", need: GEN_MIN_QTY - regQty, have: regQty, text: `一般會員混搭要滿 ${GEN_MIN_QTY} 件，還差 ${GEN_MIN_QTY - regQty} 件` });
    }
  }
  if (clrQty > 0 && clrQty < CLR_MIN) {
    issues.push({ code: "clr", need: CLR_MIN - clrQty, have: clrQty, text: `跳樓大拍賣要隨意搭配滿 ${CLR_MIN} 件，還差 ${CLR_MIN - clrQty} 件` });
  }
  for (const { item, n } of styleQty.values()) {
    const min = item.min || WOMEN_MIN;
    if (n < min) issues.push({ code: "wmin", item, need: min - n, have: n, text: `「${item.name}」每款 ${min} 件起（可以混顏色、混尺寸），還差 ${min - n} 件` });
  }
  if (t === "vip") vipSaves = 0;

  return { ok: lines.length > 0 && issues.length === 0, tier: t, total, goods, qty, issues, groups: [...groups.values()], vipSaves };
}

/* ---------- 運費 ---------- */

/** 國內（7-11 賣貨便）一次 NT$38；國際 NT$300／公斤，最少算 1 公斤，總重未滿 5 公斤每公斤多 NT$100 */
export function shipFee({ kind = "dom", kg = 1 } = {}) {
  if (kind === "dom") return 38;
  const w = Math.max(1, Math.ceil(Number(kg) || 0));
  return w * 300 + (w < 5 ? w * 100 : 0);
}

/** 補運費（代購的第二筆）：一次最多收多少、付之前要看的說明。正式版的說明是老闆後台寫的那幾條 */
export const FEE_MAX = 20000;
/** 代購：沒寫限購的，一款一次最多幾個（跟伺服器一樣，再多要另外說） */
export const DG_MAX = 99;
export const FEE_RULES = ["照我們通知你的金額付，不另外加代購費。", "國際運費每公斤 NT$300，未滿 1 公斤算 1 公斤；總重未滿 5 公斤，每公斤多 NT$100。", "7-11 賣貨便 NT$38。", "確認收款後就幫你寄出。"];
/**
 * 老闆寫的運費通知裡，總共要付多少：「國際運費 400＋賣貨便 38＝438」→ 438。
 * 看不出總數（好幾個數字、沒寫總共）回 0，讓客人自己填。
 */
export function feeAmount(note) {
  const t = String(note || "").replace(/Z[OWD][0-9A-Z]{6,}|\d{1,4}\/\d{1,2}(?:\/\d{1,2})?/gi, " ").replace(/(\d)[,，](?=\d{3}(?!\d))/g, "$1"), found = [];
  // 一個一個數字看：前面有沒有寫「共、合計、＝」，後面接的是不是別的單位（公斤、件、日期）
  t.replace(/(共|計|總額|[=＝])?\s*[:：]?\s*(?:NT\$?|\$|新台幣|台幣)?\s*(\d+(?:\.\d+)?)\s*(公斤|公克|克|kg|g|件|個|款|樣|箱|包|天|週|日|號|月|\/|%)?/gi, (_, sum, n, unit) => {
    if (!unit && Number.isInteger(+n) && +n > 0 && +n <= FEE_MAX) found.push({ n: +n, sum: !!sum });
  });
  const sums = found.filter((x) => x.sum);
  return sums.length ? sums[sums.length - 1].n : found.length === 1 ? found[0].n : 0;
}

/* ---------- 代購 ---------- */

/**
 * 代購要付多少。mode："buy"＝請我們買（付商品款）；"self"＝你自己在官網買（只付代購費）。
 * official＝官網定價換算成新台幣的大約金額（自己買時參考用，實際以官網刷卡為準）。
 */
export function dgCost(item, variantId, mode, qty = 1) {
  const dg = item?.dg;
  const v = dg?.variants?.find((x) => x.id === variantId) || dg?.variants?.[0];
  const m = mode || dg?.mode || "buy";
  if (!v) return { mode: m, goods: 0, fee: 0, total: 0, official: 0, later: "到貨秤重後補運費" };
  if (m === "self") return { mode: m, goods: 0, fee: v.fee * qty, total: v.fee * qty, official: (v.official || 0) * qty, later: "到貨秤重後補運費" };
  return { mode: m, goods: v.buy * qty, fee: 0, total: v.buy * qty, official: 0, later: "到貨秤重後補運費" };
}

/** 代購下單前要看的注意事項：老闆在後台寫的那幾條；沒寫就用店裡固定的 */
export function dgRules(item) {
  const dg = item?.dg;
  if (dg?.rules?.length) return dg.rules;
  return [dg?.note, dg?.mode === "self" ? "這裡只收代購費，商品你自己在官網下單。沒搶到，代購費全額退。" : "沒買到，已付的全額退。買到之後不能退換，款式和數量請再看一次。",
    "運費等商品到台灣秤重後，另外通知你補。", "到貨後用 7-11 賣貨便寄出。"].filter(Boolean);
}

/**
 * 代購限購的一句話，貼在商品旁邊用；沒限購就空字串。
 * 每一款都一樣才寫得出「每款限幾個」；有的不限、或每款不一樣，只說有限購，幾個寫在那一款下面。
 */
export function dgLimitText(item) {
  const vs = item?.dg?.variants || [], some = vs.filter((v) => v.limit), n = some[0]?.limit;
  if (item?.dg?.totalLimit) return `每人最多 ${item.dg.totalLimit} 個`;
  if (!some.length) return "";
  if (some.length < vs.length) return "部分款式限購";
  return some.some((v) => v.limit !== n) ? "每款限購不同" : vs.length > 1 ? `每人每款限 ${n} 個` : `每人限 ${n} 個`;
}
/** 規格表「限購」那一列：寫清楚哪一款限幾個；款式太多就請他看每一款下面 */
export function dgLimitRow(item) {
  const vs = item?.dg?.variants || [], some = vs.filter((v) => v.limit), total = item?.dg?.totalLimit, same = some.length === vs.length && some.every((v) => v.limit === some[0].limit);
  if (!some.length || (same && !total)) return dgLimitText(item);
  const each = same ? `每款限 ${some[0].limit} 個` : some.length < 3 ? `${some.map((v) => `「${v.name}」每人限 ${v.limit} 個`).join("、")}${some.length < vs.length && !total ? "，其他款式不限" : ""}` : "每款不一樣，寫在款式下面";
  return total ? `每人最多 ${total} 個；${each}` : each;
}

/** 代購商品現在的狀態：還沒開放／可以下單／已結單 */
export function dgState(item, now = Date.now()) {
  const dg = item?.dg;
  if (!dg) return "open";
  if (item.quote || (dg.openAt && dg.openAt > now)) return "soon";      // 價格還沒公布的也算還沒開放
  if (dg.closeAt && dg.closeAt <= now) return "closed";
  return "open";
}

/* ---------- 訂單進度 ---------- */

export const STATUS = ["待付款", "已回報匯款", "已付款", "已叫貨", "已到貨", "已出貨"];
export const CANCELLED = "已取消";

const UNPAID = ["待付款", "已回報匯款"];
const ON_THE_WAY = ["wait", "pool", "po"];       // 這一組還沒到台灣
/**
 * 訂單裡的這一組還沒到台灣嗎。不用湊單的（direct）自己沒有記，要看整張單：
 * 別組都標「到了」、它沒有標，就是還在路上；整張單寫到貨、沒有哪一組特別標的，就是全部都到了。
 */
export const isComing = (o, g) => ON_THE_WAY.includes(g.state) || (g.state === "direct" && o.status !== "已出貨" && (o.status !== "已到貨" || (o.groups || []).some((x) => x.state === "arr")));

/** 預購的出貨日還沒到。x：訂單的一組或一列 { ship 給人看的字, shipAt 那天的日期 }；日子過了，貨已經出來，就照一般的算 */
export const shipAhead = (x, now = Date.now()) => !!x?.ship && !(x.shipAt && x.shipAt + 24 * HOUR < now);

/** 不用湊單的那一組從哪一國出貨（新訂單記在 origin；舊訂單從代號 direct-kr 看） */
export const originOfGroup = (g) => g.origin || (String(g.pool || "").startsWith("direct-") ? String(g.pool).split("-")[1] : "");

/**
 * 這張訂單「實際上」是哪一種。訂單的說法照這個換，不是只看它在哪一條線：
 *   plan   只買會員方案或素材包（不用寄東西）；what＝「會員」「素材包」「會員和素材包」
 *   pool   批發、有要湊單的組
 *   direct 批發、都不用湊單（現貨、預購、跳樓大拍賣）；from＝從哪裡出貨、ship＝預購的出貨時間
 *   women  女裝｜daigou 代購（buy＝"buy" 幫買｜"self" 自己買｜"mixed" 都有）
 *   fee    代購補運費（ref＝原本那張單；不用寄東西）
 * 只給 { line } 而沒有明細時，批發當成要湊單的（最常見的那一種）。
 */
export function orderKind(order) {
  const o = order || {}, lines = o.lines || [], groups = o.groups || [];
  if (o.line === "daigou") return lines.length && lines.every((l) => l.fee) ? { kind: "fee", what: "運費", ref: o.ref || "" } : { kind: "daigou", buy: daigouText(lines).all };
  if (o.line === "women") return { kind: "women" };
  if (lines.length && lines.every((l) => l.plan)) {
    const kinds = new Set(lines.map((l) => getPlan(l.plan)?.kind || "tier"));
    return { kind: "plan", tier: kinds.has("tier"), what: kinds.size > 1 ? "會員和素材包" : kinds.has("pack") ? "素材包" : "會員" };
  }
  if (!groups.length || groups.some((g) => g.state !== "direct")) return { kind: "pool", many: groups.length > 1 };
  const pre = groups.filter((g) => shipAhead(g));
  return { kind: "direct", many: groups.length > 1, from: [...new Set(groups.map((g) => ORIGIN[originOfGroup(g)]).filter(Boolean))].join("、"),
    ship: pre[0]?.ship || "", allPre: pre.length === groups.length, clrOnly: groups.every((g) => g.pool === "clr") };
}

/** 有的到了、有的還在路上，而且客人還沒選：要問「先寄」還是「等齊再寄」 */
export const needsShipChoice = (o) => !!o && o.status === "已到貨" && !o.ship
  && (o.groups || []).some((g) => g.state === "arr") && (o.groups || []).some((g) => isComing(o, g));

/**
 * 每一步的名字和一句說明。可以給一條線（"jp"｜"women"｜"daigou"），也可以直接給訂單：
 * 給訂單時會照它實際的內容換說法（韓國現貨不會寫「向日本叫貨」、只買會員方案只有三步）。
 */
export function orderSteps(order = "jp") {
  const o = typeof order === "string" ? { line: order } : order || {};
  const k = orderKind(o);
  const pay = [
    { key: "待付款", label: "下單", note: k.kind === "daigou" ? "先付第一筆（商品款或代購費）" : "銀行轉帳或 LINE Pay" },
    { key: "已回報匯款", label: "回報付款", note: "我們核對後五碼" },
  ];
  const sent = { key: "已出貨", label: "寄出", note: "7-11 賣貨便，到店取貨" };
  if (k.kind === "plan") return [...pay, { key: "已付款", label: k.what === "會員和素材包" ? "方案開通" : `${k.what}開通`, note: `確認收款後${k.what}就生效，不用寄送` }];
  if (k.kind === "fee") return [{ ...pay[0], note: "代購的第二筆：到貨秤重後的運費" }, pay[1], { key: "已付款", label: "收到運費", note: "確認收款後就安排寄出" }];
  if (k.kind === "daigou") return [...pay,
    { key: "已付款", label: "確認收款", note: "開賣後代買，或把購買教學傳給你" },
    { key: "已叫貨", label: "買到了", note: "從當地寄回台灣" },
    { key: "已到貨", label: "到台灣", note: "秤重後通知補運費" },
    sent];
  if (k.kind === "women") return [...pay,
    { key: "已付款", label: "確認收款", note: "安排出貨" },
    { key: "已叫貨", label: "備貨中", note: "約 1–2 週到台灣" },
    { key: "已到貨", label: "到台灣", note: "檢查後包裝" },
    sent];
  if (k.kind === "direct") {
    const where = k.from ? `從${k.from}` : "";
    return [...pay,
      { key: "已付款", label: "確認收款", note: k.ship && k.allPre ? `預購，${k.ship}${where}出貨` : `不用湊單，安排${where}出貨${k.ship ? `（預購的 ${k.ship}出貨）` : ""}` },
      { key: "已叫貨", label: "備貨中", note: k.clrOnly ? `${where || "從當地"}寄來台灣` : "約 1–2 週到台灣" },
      { key: "已到貨", label: "到台灣", note: k.many ? "可以先寄，或等全部到齊一起寄" : "檢查後包裝" },
      sent];
  }
  return [...pay,
    { key: "已付款", label: "確認收款", note: "開始湊單，先付款的排前面" },
    { key: "已叫貨", label: "向日本叫貨", note: "湊滿就叫貨，約 2–3 週到台灣" },
    { key: "已到貨", label: "到台灣", note: (o.groups || []).length === 1 ? "檢查後包裝" : "可以先寄，或等全部到齊一起寄" },
    sent];
}

/** 訂單走到哪一步：done 做完了／now 現在這步／todo 還沒 */
export function orderProgress(order) {
  if (!order) return [];
  const steps = orderSteps(order);
  if (order.status === CANCELLED) {                                 // 取消的：只寫走過的那幾步，最後寫結果（沒有買到的要寫退款）
    const been = steps.filter((s, i) => i === 0 || order.times?.[s.key]).map((s, i) => ({ ...s, state: "done", at: i ? order.times[s.key] : order.at }));
    if (!order.refund) return [...been, { key: CANCELLED, label: "已取消", note: "這張訂單取消了", state: "done", at: order.times?.[CANCELLED] }];
    const back = order.refund === "done";
    return [...been, { key: "沒有買到", label: "沒有買到", note: "這次沒有搶到", state: "done" }, { key: "退款", label: back ? "已退款" : "退款", note: back ? "已經全額退給你" : "會全額退給你，退好了這裡會更新", state: back ? "done" : "now" }];
  }
  const last = steps.length - 1;                                    // 只買會員方案的單只有三步，走到「已付款」就是做完了
  const idx = Math.min(last, Math.max(0, STATUS.indexOf(order.status)));
  return steps.map((s, i) => ({ ...s, state: i < idx || (i === idx && idx === last) ? "done" : i === idx ? "now" : "todo", at: order.times?.[s.key] }));
}

/** 下一步客人要做什麼（一句話）。照訂單實際的內容說：不用湊單的不講湊單、只買會員方案的不講商品 */
export function nextAction(order) {
  if (!order) return "";
  if (order.status === CANCELLED) return { wait: "這次沒有買到，款項會全額退給你", done: "這次沒有買到，已經全額退款" }[order.refund] || "這張訂單已取消";
  const k = orderKind(order);
  const where = k.from ? `從${k.from}` : "";
  if (k.kind === "plan") return UNPAID.includes(order.status) ? (order.status === "待付款" ? `付款後回報後五碼，確認收款後${k.what}就生效` : "已收到你的回報，我們正在核對") : `已確認收款，${k.what}已開通`;
  if (k.kind === "fee") return order.status === "待付款" ? "付完運費，我們就幫你寄出" : order.status === "已回報匯款" ? "已收到你的回報，我們正在核對" : "運費收到了，正在安排寄出";
  switch (order.status) {
    case "待付款": return "付款後回報後五碼，我們確認了就開始處理";
    case "已回報匯款": return "已收到你的回報，我們正在核對";
    case "已付款":
      if (k.kind === "pool") return "已確認收款，正在湊單";
      if (k.kind === "direct") return k.ship && k.allPre ? `已確認收款，${k.ship}${where}出貨` : `已確認收款，正在安排${where}出貨${k.ship ? `（預購的 ${k.ship}出貨）` : ""}`;
      if (k.kind === "daigou") return k.buy === "self" ? "已確認收款，換你到官網下單" : k.buy === "mixed" ? "已確認收款，幫你買的準備代買，自己買的換你到官網下單" : "已確認收款，準備幫你買";
      return "已確認收款，正在安排";
    case "已叫貨":
      if (k.kind === "pool") return "已向日本叫貨，約 2–3 週到台灣";
      if (k.kind === "direct") return k.clrOnly ? `備貨中，備好就${where}寄來台灣` : `備貨中，${where}寄來台灣約 1–2 週`;      // 跟訂單頁的「備貨中」講同一件事
      if (k.kind === "daigou") return k.buy === "self" ? "收到你買的了，正在寄回台灣" : k.buy === "mixed" ? "正在寄回台灣" : "買到了，正在寄回台灣";
      return "已在路上，約 1–2 週到台灣";
    case "已到貨":
      if (needsShipChoice(order)) return "已到台灣，請選要先寄還是等到齊一起寄";       // 只有「到了一部分」才有得選
      if (k.kind === "daigou") return "已到台灣，秤重後通知你補運費";
      if (order.ship === "together" && (order.groups || []).some((g) => isComing(order, g))) return "已到的先幫你留著，等其他到齊一起寄";
      return "已到台灣，正在包裝";
    case "已出貨": return "已寄到 7-11，記得去取貨";
    default: return "這張訂單已取消";
  }
}

export { HOUR };

/* ---------- 代購：照買法說清楚（幫我買／我自己買） ---------- */

/**
 * 一批代購商品該怎麼說。lines：[{ mode }]（mode 是 "self" 就是客人自己在官網買，其他都算我們幫買）
 * 回 { all: "buy"|"self"|"mixed", title, text }
 */
export function daigouText(lines) {
  const modes = new Set((lines || []).map((l) => (l?.mode === "self" ? "self" : "buy")));
  if (modes.size > 1) return { all: "mixed", title: "代購", text: "幫你買的，買到後寄回台灣；你自己買的，寄到我們當地的收件地址後再轉寄。到貨秤重後再補運費。" };
  if (modes.has("self")) return { all: "self", title: "代購・你自己在官網買", text: "你買好寄到我們當地的收件地址，我們再寄回台灣；到貨秤重後再補運費。" };
  return { all: "buy", title: "代購・我們幫你買", text: "買到後寄回台灣，到貨秤重後再補運費。" };
}
