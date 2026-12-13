// 商家後台的「代購」平台：把 /daigou 訂單（o:ZD…，索引 dg:orders）整理成後台訂單格式
// 純函式為主、不 import 任何東西，方便單獨測試；後台只讀取，不會改到批發／女裝的 key
export const DG_STATUSES = ["待付款", "已回報匯款", "待確認", "已付款", "已採購", "沒搶到-待退款", "已退款", "已到貨-待收運費", "已出貨", "已取消"];
export const DG_PAID = ["已付款", "已採購", "已到貨-待收運費", "已出貨"]; // 算銷售額的狀態
export const DG_OPEN = ["待付款", "已回報匯款", "待確認", "已付款", "已採購", "沒搶到-待退款", "已到貨-待收運費"]; // 進行中

export async function loadDgOrders(env, n = 200) {
  let ids = [];
  try { ids = JSON.parse((await env.SESSIONS.get("dg:orders")) || "[]").slice(0, n); } catch (e) { ids = []; }
  const raw = await Promise.all(ids.map((id) => env.SESSIONS.get("o:" + id)));
  const out = [];
  for (const r of raw) { let o = null; try { o = JSON.parse(r || "null"); } catch (e) {} if (o && o.plat === "daigou" && Array.isArray(o.lines)) out.push(o); }
  return out;
}

export function dgSituation(o) {
  const self = o.mode === "self";
  const s = { 待付款: "等客人付款", 已回報匯款: `客人回報後五碼 ${o.paid5 || ""}，等截圖`, 待確認: "付款截圖對不上，要人工確認",
    已付款: o.mode === "ship" ? "運費已收款，不需代搶購" : self ? (o.packSent ? "已付款，資源包已傳給客人" : "已付款，還沒傳資源包（到代購後台補）") : "已付款，等開賣代搶購",
    已採購: "搶購成功，等商品到貨", "沒搶到-待退款": "沒搶到，要全額退款給客人", 已退款: "已全額退款",
    "已到貨-待收運費": "已到貨，等客人付運費", 已出貨: `已出貨${o.track ? "（" + o.track + "）" : ""}`, 已取消: "已取消" }[o.status] || o.status;
  return s + (o.ref ? `\n　原訂單 ${o.ref}` : "") + (o.memo ? `\n　📝 ${o.memo}` : "");
}

// 轉成後台訂單列表用的格式（欄位與批發訂單一致，另加 dg 區塊給代購專用介面）
export function dgView(o, pf = null) {
  const f = o.form || {};
  return { id: o.id, plat: "daigou", uid: o.uid, name: o.lineName || "", at: o.at, status: o.status, situation: dgSituation(o), memo: o.memo || "",
    total: o.total || 0, qty: o.qty || 0, pay: f.pay || "轉帳", paid5: o.paid5 || "", track: o.track || "", tier: "", diff: "", memOnly: false, mst: [], shipDue: 0, intlPend: false, mergeWith: [],
    lines: (o.lines || []).map((l) => ({ n: l.n, q: l.q, price: l.price, sub: l.sub, jan: "", img: l.img || "", sh: false })), form: f, notes: o.notes || [],
    profit: pf ? pf.profit : undefined, profitMissing: pf ? !!pf.missing : undefined,
    dg: { mode: o.mode === "ship" ? "ship" : o.mode === "self" ? "self" : "buy", feeName: o.feeName || "代購費", pname: o.pname || "", fee: o.fee || "", packSent: !!o.packSent, closeAt: o.closeAt || "" } };
}

// ---------- 代購淨利（只給老闆內部後台 /admin 用，不會出現在對外頁面） ----------
// 讀代購商品庫（dg:idx → dg:p:<id>），用來取得商品原幣原價
export async function loadDgProducts(env) {
  let ids = [];
  try { ids = JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]"); } catch (e) { ids = []; }
  const raw = await Promise.all(ids.map((id) => env.SESSIONS.get("dg:p:" + id)));
  const map = {};
  for (const r of raw) { let p = null; try { p = JSON.parse(r || "null"); } catch (e) {} if (p && p.id) map[p.id] = p; }
  return map;
}

// 代購訂單淨利：
// - 運費補款（mode "ship"／pid SHIPPING）：代收代付，淨利 0
// - 限購款（mode "self"，只收代購費，商品由客人自己在官網下單）：收到的代購費全額算淨利
// - 代買款（mode "buy"，收商品全額）：淨利＝實收 − 原幣原價 × 下單當時匯率 × 件數
//   原價優先用訂單上存的 origPrice，沒有就用商品庫該商品目前的原價；都沒有或沒匯率 → missing（缺原價），不計入淨利
export function dgProfit(o, products = {}) {
  const mode = o.mode === "ship" || o.pid === "SHIPPING" ? "ship" : o.mode === "self" || (!o.mode && o.feeName === "代購費") ? "self" : "buy";
  const total = Number(o.total) || 0;
  if (mode === "ship") return { profit: 0, missing: false, mode };
  if (mode === "self") return { profit: Math.round(total), missing: false, mode };
  const p = products[o.pid] || null;
  const orig = Number(o.origPrice) > 0 ? Number(o.origPrice) : p && Number(p.price) > 0 ? Number(p.price) : 0;
  const rate = Number(o.rate) > 0 ? Number(o.rate) : 0;
  const qty = Number(o.qty) || (o.lines || []).reduce((a, l) => a + (Number(l.q) || 0), 0);
  if (!orig || !rate || !qty) return { profit: null, missing: true, mode };
  const cost = orig * rate * qty;
  return { profit: Math.round(total - cost), missing: false, mode, origCost: Math.round(cost) };
}
