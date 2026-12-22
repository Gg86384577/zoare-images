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
  vip: { id: "vip", name: "VIP", fee: 1000, rule: "沒有門檻，1 件也能下單", coupons: { dom: 10, intl: 10 },
    perks: ["VIP 價（每件最多再便宜 NT$30）", "沒有門檻", "每月 10 張國內＋10 張國際運費券", "購物金 NT$1,000（5 張 NT$200）", "開團素材包免費"] },
};

export const PLANS = [
  { id: "gen", kind: "tier", name: "一般會員", price: 100, per: "月", text: "混搭滿 21 件就能下單，每月 5 張國內運費券" },
  { id: "vip", kind: "tier", name: "VIP", price: 1000, per: "月", text: "VIP 價、沒有門檻、運費券 10＋10 張、購物金 NT$1,000、開團素材包免費" },
  { id: "pack-week", kind: "pack", name: "開團素材包（單週）", price: 149, days: 7, text: "這週新品的宣傳圖和三個平台的開團文案" },
  { id: "pack-month", kind: "pack", name: "開團素材包（包月）", price: 399, days: 28, text: "四週的宣傳圖和開團文案，比單週划算" },
];
export const getPlan = (id) => PLANS.find((p) => p.id === id);

/* ---------- 價格與數量 ---------- */

export const ORIGIN = { jp: "日本", kr: "韓國", cn: "中國" };

/** 這個客人買一個多少錢。VIP 用 VIP 價，其他人用一般價；少量叫貨貴 5%；跳樓大拍賣大家同價 */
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

/** 把數量調成合法的：至少一個單位、而且是單位的倍數（往上湊）；有剩餘數量就不超過 */
export function snapQty(item, qty, opts = {}) {
  const u = unitOf(item, opts);
  let n = Math.max(u, Math.ceil((Number(qty) || 0) / u) * u);
  if (item && item.left != null) n = Math.min(n, Math.max(u, Math.floor(item.left / u) * u));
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

/** 交期，一句白話 */
export function leadText(item) {
  if (!item) return "";
  const where = ORIGIN[item.origin] || "日本";
  if (item.line === "daigou") return "買到後從" + where + "寄回，到貨秤重後補運費";
  if (item.clr) return `數量有限，不用湊單；付款後從${where}寄出`;
  if (item.stock === "pre") return `${item.shipText || "出貨時間確認後"}從${where}出貨`;
  if (item.origin === "jp") return "廠商湊滿後約 2–3 週";
  return "付款後約 1–2 週到台灣";
}

/** 徽章旁邊的說明：現貨不是台灣現貨，要講清楚 */
export function stockNote(item) {
  if (!item) return "";
  const where = ORIGIN[item.origin] || "日本";
  if (item.line === "daigou") return `幫你在${where}買，不是台灣現貨`;
  if (item.clr) return `隨意搭配滿 ${CLR_MIN} 件就能下單，不用會員、不用湊單；賣完就沒有了`;
  if (item.stock === "pre") return `現在可以先下單，${item.shipText || "到標示的時間"}才從${where}出貨`;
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
  if (pool.state === "ordered") text = "已向日本叫貨，約 2–3 週到貨";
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
 * 回傳 { ok, tier, total, goods, qty, issues, groups, vipSaves }
 */
export function cartCheck(lines, tier = "none", { getPool, now = Date.now() } = {}) {
  lines = (lines || []).filter((l) => l && (l.item || l.plan) && l.qty > 0);
  const t = effectiveTier(lines, tier);
  const issues = [];
  let total = 0, goods = 0, qty = 0, vipSaves = 0, clrQty = 0, regQty = 0, regAmount = 0;
  const groups = new Map();
  const group = (id, label, kind, pool) => {
    if (!groups.has(id)) groups.set(id, { id, label, kind, pool: pool || null, lines: [], sub: 0, qty: 0 });
    return groups.get(id);
  };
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
      const v = (it.dg?.variants || []).find((x) => x.id === l.variant);
      if (dgState(it, now) !== "open") issues.push({ code: "closed", item: it, text: `「${it.name}」現在不能下單（還沒開放或已經結單）` });
      if (v?.limit && l.qty > v.limit) issues.push({ code: "limit", item: it, text: `「${it.name}・${v.name}」每款最多 ${v.limit} 個` });
      dgQty.set(it.id, (dgQty.get(it.id) || 0) + l.qty);
      if (it.dg?.totalLimit && dgQty.get(it.id) > it.dg.totalLimit) issues.push({ code: "limit", item: it, text: `「${it.name}」這次最多 ${it.dg.totalLimit} 個` });
      continue;
    }
    if (it.line === "women") {
      const g = group("women", "女裝", "women"); g.lines.push(row); g.sub += sub; g.qty += l.qty;
      styleQty.set(it.id, { item: it, n: (styleQty.get(it.id)?.n || 0) + l.qty });
      if (it.quote) issues.push({ code: "quote", item: it, text: `「${it.name}」要私訊報價，不能直接下單` });
      continue;
    }
    // 批發
    const u = unitOf(it, { small: l.small });
    if (l.qty < u || l.qty % u !== 0) issues.push({ code: "unit", item: it, text: `「${it.name}」一次要買 ${u} 個（或 ${u} 的倍數），現在是 ${l.qty} 個` });
    if (it.clr) {
      clrQty += l.qty;
      if (it.left != null && l.qty > it.left) issues.push({ code: "stock", item: it, text: `「${it.name}」只剩 ${it.left} 個` });
      const g = group("clr", "跳樓大拍賣", "clr"); g.lines.push(row); g.sub += sub; g.qty += l.qty;
      continue;
    }
    regQty += l.qty; regAmount += sub;
    vipSaves += vipSave(it, { small: l.small }) * l.qty;
    const poolId = l.small && it.small ? it.small.pool : it.pool;
    if (poolId) {
      const pool = getPool ? getPool(poolId) : null;
      const g = group(poolId, pool?.label || "湊單組", "pool", pool); g.lines.push(row); g.sub += sub; g.qty += l.qty;
    } else {
      const g = group("direct-" + it.origin, `${ORIGIN[it.origin] || ""}現貨・不用湊單`, "direct"); g.lines.push(row); g.sub += sub; g.qty += l.qty;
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
    if (n < min) issues.push({ code: "wmin", item, need: min - n, have: n, text: `「${item.name}」每款 ${min} 件起（可以混色），還差 ${min - n} 件` });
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

/** 代購商品現在的狀態：還沒開放／可以下單／已結單 */
export function dgState(item, now = Date.now()) {
  const dg = item?.dg;
  if (!dg) return "open";
  if (dg.openAt && dg.openAt > now) return "soon";
  if (dg.closeAt && dg.closeAt <= now) return "closed";
  return "open";
}

/* ---------- 訂單進度 ---------- */

export const STATUS = ["待付款", "已回報匯款", "已付款", "已叫貨", "已到貨", "已出貨"];
export const CANCELLED = "已取消";

/** 每一步的名字和一句說明（照訂單是哪一條線換說法） */
export function orderSteps(line = "jp") {
  if (line === "daigou") return [
    { key: "待付款", label: "下單", note: "先付第一筆（商品款或代購費）" },
    { key: "已回報匯款", label: "回報付款", note: "我們核對後五碼" },
    { key: "已付款", label: "確認收款", note: "開賣後代買，或把購買教學傳給你" },
    { key: "已叫貨", label: "買到了", note: "從當地寄回台灣" },
    { key: "已到貨", label: "到台灣", note: "秤重後通知補運費" },
    { key: "已出貨", label: "寄出", note: "7-11 賣貨便，到店取貨" },
  ];
  if (line === "women") return [
    { key: "待付款", label: "下單", note: "銀行轉帳或 LINE Pay" },
    { key: "已回報匯款", label: "回報付款", note: "我們核對後五碼" },
    { key: "已付款", label: "確認收款", note: "安排出貨" },
    { key: "已叫貨", label: "備貨中", note: "約 1–2 週到台灣" },
    { key: "已到貨", label: "到台灣", note: "檢查後包裝" },
    { key: "已出貨", label: "寄出", note: "7-11 賣貨便，到店取貨" },
  ];
  return [
    { key: "待付款", label: "下單", note: "銀行轉帳或 LINE Pay" },
    { key: "已回報匯款", label: "回報付款", note: "我們核對後五碼" },
    { key: "已付款", label: "確認收款", note: "開始湊單，先付款的排前面" },
    { key: "已叫貨", label: "向日本叫貨", note: "湊滿就叫貨，約 2–3 週到台灣" },
    { key: "已到貨", label: "到台灣", note: "可以先寄，或等全部到齊一起寄" },
    { key: "已出貨", label: "寄出", note: "7-11 賣貨便，到店取貨" },
  ];
}
export const ORDER_STEPS = orderSteps("jp");

/** 訂單走到哪一步：done 做完了／now 現在這步／todo 還沒 */
export function orderProgress(order) {
  if (!order) return [];
  const steps = orderSteps(order.line);
  if (order.status === CANCELLED) return steps.map((s, i) => ({ ...s, state: i === 0 ? "done" : "todo", at: i === 0 ? order.at : undefined }));
  const idx = Math.max(0, STATUS.indexOf(order.status));
  return steps.map((s, i) => ({ ...s, state: i < idx || (i === idx && idx === STATUS.length - 1) ? "done" : i === idx ? "now" : "todo", at: order.times?.[s.key] }));
}

/** 下一步客人要做什麼（一句話） */
export function nextAction(order) {
  if (!order) return "";
  switch (order.status) {
    case "待付款": return "付款後回報後五碼，我們確認了就開始處理";
    case "已回報匯款": return "已收到你的回報，我們正在核對";
    case "已付款": return order.line === "jp" ? "已確認收款，正在湊單" : "已確認收款，正在安排";
    case "已叫貨": return order.line === "jp" ? "已向日本叫貨，約 2–3 週到台灣" : "已在路上，約 1–2 週到台灣";
    case "已到貨": return order.ship ? "已到台灣，正在包裝" : "已到台灣，請選要先寄還是等到齊一起寄";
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
  if (modes.size > 1) return { all: "mixed", title: "代購", text: "幫你買的，買到後寄回台灣；你自己買的，寄到我們的日本收件地址後再轉寄。到貨秤重後再補運費。" };
  if (modes.has("self")) return { all: "self", title: "代購・你自己在官網買", text: "你買好寄到我們的日本收件地址，我們再寄回台灣；到貨秤重後再補運費。" };
  return { all: "buy", title: "代購・我們幫你買", text: "買到後寄回台灣，到貨秤重後再補運費。" };
}
