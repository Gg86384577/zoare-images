import { brandLogo, brandLogoDark, brandMotion } from "./brand-visuals.js";
import { ridOf, sign, SHOP_BASE, verOf, staleText } from "./shop.js";
import { readMany } from "./kv-read.js";
import { CATALOG, CATALOG_VER } from "./daigou-catalog.js";
// ZOARÉ 日韓代購官網（/daigou）：客人先下單登記，只先收「代購費」；運費到貨秤重後另收。
// 與批發商城共用：LINE 登入（LIFF）、轉帳／LINE Pay 付款資料、後五碼與截圖自動對帳。
// 資料另開 KV 鍵（dg:*），訂單用 o:ZD… 與 dgu:<uid>，不寫進批發商城的 orders 索引，批發商城的資料與功能不受影響。

const LINE_OA = "@475fizio";
const MARKUP = 1.03 * 1.15; // 台銀現金賣出 × 1.03 × 1.15
const FALLBACK_IMG = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/logo_dark.png";
const STATUSES = ["待付款", "已回報匯款", "待確認", "已付款", "已採購", "沒搶到-待退款", "已退款", "已到貨-待收運費", "已出貨", "已取消"];
const DEAD = ["已取消", "已退款", "沒搶到-待退款"]; // 這些狀態不佔限購名額
// 代購運費試算（只給顯示／核對用，不影響下單金額；二補金額仍由後台通知、客人在 /daigou/p/SHIPPING 自行輸入）
// 重量無條件進位到整數公斤（未滿 1 公斤以 1 公斤計）；「未滿 5 公斤」以進位後的重量判斷：進位後 < 5 公斤時每公斤加 NT$100，5 公斤以上不加。另加賣貨便 NT$38。
export function daigouShippingFee(kg) {
  const w = Number(kg); if (!(w > 0)) return null;
  const k = Math.max(1, Math.ceil(w - 1e-9));
  const intl = 300 * k, under5 = k < 5 ? 100 * k : 0, cvs = 38;
  return { kg: k, intl, under5, cvs, total: intl + under5 + cvs };
}
const SHIP_RULE = "國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。";
const SHIP_LINES = [
  SHIP_RULE,
  "賣貨便運費 NT$38。",
  "運費到貨秤重後另外通知（二補），再請您補款。",
  "例：總重 0.3 公斤（以 1 公斤計）→ 國際運費 NT$300 ＋ 未滿 5 公斤加收 NT$100 ＋ 賣貨便 NT$38 ＝ NT$438；總重 2.5 公斤（以 3 公斤計）→ NT$900 ＋ NT$300 ＋ NT$38 ＝ NT$1,238。",
];
const FEE_LINES = ["每個商品頁會寫明這裡收的是「代購費」還是「商品款」。", ...SHIP_LINES];
// 下單方式：self＝客人自己下單（只收代購費，付款後傳資源包）；buy＝我們代買（收全款）
const SELF_RATE = 0.15 * 1.03;
// 運費補款（二補運費／其他運費收費）：kind:"ship" 的系統商品，客人自己輸入金額，收多少運費就是多少台幣（不加代購費、不換匯）
// 封面圖：後台「商品」編輯可換圖；只要後台沒放圖，就用下面這一行（換圖只要改這個網址或換掉 img/dg_shipping_cover.jpg）
export const SHIP_COVER = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_shipping_cover.jpg?v=2";
const SHIP_MAX = 20000;
const isShip = (p) => !!p && p.kind === "ship";
const imgsOf = (p) => ((p.imgs || []).filter(Boolean).length ? (p.imgs || []).filter(Boolean) : isShip(p) ? [SHIP_COVER] : []);
const SHIP_FEE_LINES = [
  "這裡收的是運費，金額以官方 LINE " + LINE_OA + " 通知的實際金額為準，不另加代購費、不做匯率換算。",
  SHIP_RULE,
  "賣貨便運費 NT$38。",
  "例：總重 0.3 公斤（以 1 公斤計）→ 國際運費 NT$300 ＋ 未滿 5 公斤加收 NT$100 ＋ 賣貨便 NT$38 ＝ NT$438；總重 2.5 公斤（以 3 公斤計）→ NT$900 ＋ NT$300 ＋ NT$38 ＝ NT$1,238。",
  "付款時請在「原訂單編號」或備註寫上原訂單編號，方便我們快速對帳。",
];
const hasLimit = (p) => (p.totalLimit > 0) || (p.variants || []).some((v) => v.limit > 0);
const modeOf = (p) => (isShip(p) ? "ship" : p && (p.mode === "self" || p.mode === "buy") ? p.mode : p && hasLimit(p) ? "self" : "buy");
const countryOf = (p) => String(p.country || "").trim() || (p.cur === "KRW" ? "韓國" : "日本");
const catsOf = (p) => { const a = (Array.isArray(p.cats) ? p.cats : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 4); return a.length ? a : ["其他"]; };
const REFUND = "開賣時沒搶到：已付的代購費全額退款，我們會在 LINE 通知並退回。";
const feeNameOf = (m) => (m === "ship" ? "運費" : m === "self" ? "代購費" : "商品款");
const feeLines = (m) => m === "ship" ? SHIP_FEE_LINES : [m === "self" ? "這裡只收「代購費」，不含商品款：商品請您自己在官方網站下單，付款後會收到資源包。" : "這裡先收「商品款」（我們幫您代買），不含運費。", ...(m === "self" ? [REFUND] : []), ...SHIP_LINES];
const modeNote = (m) => (m === "ship" ? "本項目專用於代購二補運費（國際運費、國內／賣貨便運費）及其他運費收費。請依官方 LINE " + LINE_OA + " 通知之實際金額輸入並完成付款，建議於備註填寫原訂單編號以利快速對帳。" : m === "self" ? "這裡只收代購費，商品請自己在官網下單，付款後會收到資源包。運費到貨秤重後另外通知（二補）。" + REFUND : "我們幫您代買，這裡收商品款。運費到貨秤重後另外通知（二補）。");
const afterNote = (m) => (m === "ship" ? "這是運費收款，金額為官方 LINE 通知的實際金額，不另加代購費。付款確認後，我們將儘快為您安排後續出貨通知。" : m === "self" ? "這裡只收代購費，商品請自己在官網下單，付款後會收到資源包。運費（國際運費＋賣貨便 NT$38）到貨秤重後另外通知（二補）。" + REFUND : "運費（國際運費＋賣貨便 NT$38）到貨秤重後另外通知（二補）。");

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nowTW = () => new Date(Date.now() + 8 * 3600e3);
const stamp = () => nowTW().toISOString().slice(0, 16).replace("T", " ");
const parseT = (s) => { const t = Date.parse(String(s || "").slice(0, 16) + ":00+08:00"); return isNaN(t) ? 0 : t; };
const fmtMD = (s) => {
  const t = parseT(s); if (!t) return "";
  const d = new Date(t + 8 * 3600e3), w = "日一二三四五六"[d.getUTCDay()];
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}（${w}）${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const J = (o, status = 200, extra = {}) => Response.json(o, { status, headers: { "cache-control": "no-store", ...extra } });
const H = (s, status = 200) => new Response(s, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

// ---------- 身分 ----------
async function verifyToken(env, t) {
  const [uid, sig] = String(t || "").split(".");
  if (!uid || !sig || !/^U[0-9a-f]{32}$/.test(uid)) return null;
  return (await sign(env, uid)) === sig ? uid : null;
}
async function isOwner(env, t) {
  const [uid, sig] = String(t || "").split(".");
  if (!uid || !sig) return false;
  const owner = await env.SESSIONS.get("owner");
  return uid === owner && sig === (await sign(env, "admin:" + uid));
}
export async function daigouAdminLink(env, uid) {
  return `${SHOP_BASE}/daigou/admin?t=${uid}.${await sign(env, "admin:" + uid)}`;
}

// ---------- 匯率：台銀現金賣出（日圓、韓元）----------
// 後台可手動覆蓋；沒覆蓋就用自動抓的（每天抓一次），日圓抓不到時沿用批發商城已抓到的台銀日圓。
async function botRates() {
  const r = await fetch("https://rate.bot.com.tw/xrt/flcsv/0/day", { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(4000) }); // 銀行的網頁有時候很慢：等不到就先用上一次的匯率，不讓客人在那邊等
  if (!r.ok) throw new Error("台銀匯率 " + r.status);
  const txt = await r.text(), out = {};
  for (const cur of ["JPY", "KRW"]) {
    const row = txt.split(/\r?\n/).find((l) => l.startsWith(cur));
    if (!row) continue;
    const c = row.split(",").map((x) => x.trim()), i = c.indexOf("本行賣出"), cash = i > 0 ? Number(c[i + 1]) : 0;
    if (cash > 0) out[cur] = cash;
  }
  return out;
}
async function loadRateCfg(env) { try { return JSON.parse((await env.SESSIONS.get("dg:rates")) || "{}"); } catch (e) { return {}; } }
async function rates(env, force = false) {
  const cfg = await loadRateCfg(env), day = stamp().slice(0, 10);
  if (force || !cfg.day || cfg.day !== day) {
    try {
      const n = await botRates();
      cfg.auto = { ...(cfg.auto || {}), ...n }; cfg.day = day; cfg.at = stamp(); cfg.err = "";
    } catch (e) { cfg.day = day; cfg.err = String(e.message || e).slice(0, 80); }
    await env.SESSIONS.put("dg:rates", JSON.stringify(cfg));
  }
  let wholesale = null; try { wholesale = JSON.parse((await env.SESSIONS.get("rates")) || "null"); } catch (e) {}
  const pick = (c) => {
    const m = cfg.manual && Number(cfg.manual[c]) > 0 ? Number(cfg.manual[c]) : 0;
    if (m) return { v: m, src: "手動" };
    if (cfg.auto && cfg.auto[c] > 0) return { v: cfg.auto[c], src: "台銀自動" };
    if (c === "JPY" && wholesale && wholesale.JPY > 0) return { v: wholesale.JPY, src: "批發商城台銀日圓" };
    return { v: 0, src: "" };
  };
  return { JPY: pick("JPY"), KRW: pick("KRW"), at: cfg.at || "", err: cfg.err || "", manual: cfg.manual || {} };
}
const unitPrice = (price, rate, mode, cur) => (cur === "TWD" && mode !== "ship" ? (price > 0 ? Math.round(price) : 0) : mode === "ship" ? 1 : rate > 0 && price > 0 ? (mode === "self" ? Math.round(price * rate * SELF_RATE + 1e-9) : Math.ceil(price * rate * MARKUP - 1e-9)) : 0);

// ---------- 商品 ----------
const pk = (id) => "dg:p:" + id;
const newId = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let s = ""; for (const x of crypto.getRandomValues(new Uint8Array(6))) s += A[x % A.length]; return s; };
function rulesTemplate(p) {
  if (isShip(p)) return [
    "本項目專用於代購二補運費（國際運費、國內／賣貨便運費）及其他運費收費。",
    "請依官方 LINE " + LINE_OA + " 通知之實際金額，輸入應付運費（新台幣整數，例如 185）並完成付款；收多少運費就是多少台幣，不另加代購費、不做匯率換算。",
    "建議於「原訂單編號」或備註填寫原訂單編號，以利快速對帳。",
    "金額請與 LINE 通知相符；付款後請回 LINE 傳後五碼與轉帳截圖（LINE Pay 傳付款截圖），系統會自動對帳。",
    "運費收款確認後，我們將儘快為您安排後續出貨通知。",
  ].join("\n");
  const L = [];
  if (p.saleAt) L.push(`開賣日：${fmtMD(p.saleAt)}。`);
  const self = modeOf(p) === "self";
  if (self) { L.push("這裡只收「代購費」，不含商品款：商品請您在開賣時自己到官方網站下單。"); L.push("付款、對帳完成後，官方 LINE 會自動傳「資源包」給您（含下單網址、開賣時間、限購與轉運地址說明）。"); }
  else L.push("這是代購登記：結單前先登記並付商品款，開賣時由我們代為搶購。");
  if (p.closeAt) L.push(`結單日：${fmtMD(p.closeAt)}，時間到會自動關閉登記。`);
  const lim = (p.variants || []).filter((v) => v.limit > 0);
  if (p.totalLimit > 0) L.push(`限購：${lim.length && lim.length === (p.variants || []).length && new Set(lim.map((v) => v.limit)).size === 1 ? "每款每人 " + lim[0].limit + " 件，" : ""}整個商品每人最多 ${p.totalLimit} 件。`);
  else if (lim.length && lim.length === (p.variants || []).length && new Set(lim.map((v) => v.limit)).size === 1) L.push(`限購：每款每人限購 ${lim[0].limit} 件。`);
  else if (lim.length) L.push("限購：" + lim.map((v) => `${v.name}每人限 ${v.limit} 件`).join("、") + "。");
  if (self) { L.push("運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）。"); L.push("沒搶到：開賣時沒搶到，已付的代購費全額退款，我們會在 LINE 通知並退回。"); }
  else { L.push("沒搶到：已付款項全額退款。"); L.push("買到後：不退不換，請確認款式與數量再送出。"); }
  L.push(`出貨時間：${p.ship || "商品到貨、秤重並收齊運費後，以 7-11 賣貨便寄出，會在 LINE 通知。"}`);
  L.push("請於結單前完成付款，並回 LINE 傳後五碼與轉帳截圖。");
  return L.join("\n");
}
const SEED = [
  { id: "CHIK01", country: "日本", cats: ["吉伊卡哇"], name: "ちいかわぽけっと 白雪姫なマスコット", ip: "吉伊卡哇", cur: "JPY", price: 2200, imgs: ["https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_8.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_1.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_2.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_3.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_4.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_5.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_6.jpg","https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/dg_chik01_7.jpg"],
    variants: ["ちいかわ／吉伊卡哇","ハチワレ／小八貓","うさぎ／烏薩奇","モモンガ／小桃","くりまんじゅう／栗子饅頭","ラッコ／海獺","シーサー／獅薩"].map((n) => ({ name: n, limit: 1 })), totalLimit: 0, mode: "self", pack: "【ちいかわぽけっと 白雪姫なマスコット｜資源包】\n📌 商品：ちいかわぽけっと 白雪姫なマスコット（全 7 種，各 ¥2,200 含稅）\n📌 款式：ちいかわ／ハチワレ／うさぎ／モモンガ／くりまんじゅう／ラッコ／シーサー\n📌 開賣時間：12/19（六）11:00（請以官方公告為準）\n📌 下單網址（官方商品網上商店「ちいかわぽけっとグッズストア」）：https://chiikawa-pocket-goods-store.com/\n📌 官方公告頁：https://chiikawa-info.jp/p26/chiikawa_pocket052612/\n📌 限購：每次結帳每款限 1 個（官方規定）\n📌 轉運地址（收件資料）：付款後由客服提供\n📌 運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）",
    saleAt: "2026-12-19T11:00", publishAt: "2026-12-12T00:00", closeAt: "2026-12-18T23:59", ship: "", src: "" },
  { id: "CHIK02", country: "日本", cats: ["吉伊卡哇"], name: "ちいかわマーケット 福の神なくりまんじゅう・おかめ", ip: "吉伊卡哇", cur: "JPY", price: 3080, imgs: ["https://cdn.shopify.com/s/files/1/0626/7142/1681/files/4571609413806_1.jpg?v=1796087867","https://cdn.shopify.com/s/files/1/0626/7142/1681/files/4571609413806_2.jpg?v=1796087867","https://cdn.shopify.com/s/files/1/0626/7142/1681/files/4571609413806_3.jpg?v=1796087867","https://cdn.shopify.com/s/files/1/0626/7142/1681/files/4571609413806_4.jpg?v=1796087867"],
    variants: [{ name: "福の神なくりまんじゅう・おかめ", limit: 1 }], totalLimit: 0, mode: "self", pack: "【ちいかわマーケット マスコットセット（福の神なくりまんじゅう・おかめ）｜資源包】\n📌 商品：マスコットセット（福の神なくりまんじゅう・おかめ）¥3,080 含稅\n📌 開賣時間：12/18（五）11:00（請以官方公告為準）\n📌 下單網址（ちいかわマーケット官方商品頁）：https://chiikawamarket.jp/products/4571609413806\n📌 限購：每次結帳限購 1 個（官方規定）\n📌 轉運地址（收件資料）：付款後由客服提供\n📌 運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）",
    saleAt: "2026-12-18T11:00", publishAt: "2026-12-12T00:00", closeAt: "2026-12-17T23:59", ship: "", src: "" },
];
// 批次上架的商品（daigou-catalog.js）：每個商品只會寫入一次，之後在後台改或刪都不會被蓋回去
async function addCatalog(env) {
  if ((await env.SESSIONS.get("dg:catver")) === CATALOG_VER) return;
  let idx = null;
  for (const c of CATALOG) {
    if (await env.SESSIONS.get("dg:added:" + c.id)) continue;
    if (idx === null) idx = JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]");
    const p = { ...c, off: false, created: stamp() }; delete p.extra;
    p.rules = rulesTemplate(p) + (c.extra && c.extra.length ? "\n" + c.extra.join("\n") : "");
    await env.SESSIONS.put(pk(p.id), JSON.stringify(p));
    if (!idx.includes(p.id)) idx.push(p.id);
    await env.SESSIONS.put("dg:added:" + c.id, "1");
  }
  if (idx !== null) await env.SESSIONS.put("dg:idx", JSON.stringify(idx));
  await env.SESSIONS.put("dg:catver", CATALOG_VER);
}
async function ensureSeed(env) {
  if (await env.SESSIONS.get("dg:seeded")) {
    if (!(await env.SESSIONS.get("dg:fix4"))) {
      for (const id of ["CHIK01", "CHIK02"]) { const r = await env.SESSIONS.get(pk(id)); if (!r) continue; const p = JSON.parse(r); p.country = "日本"; p.cats = ["吉伊卡哇"]; await env.SESSIONS.put(pk(id), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix4", "1");
    }
    await addCatalog(env);
    // dg:fix7（老闆 2026-12-18 22:24）：7-11 賣貨便國內運費改為 NT$38；已寫入 KV 的商品說明（如 CKUO01）只改賣貨便金額字樣
    if (!(await env.SESSIONS.get("dg:fix7"))) {
      for (const id of (JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]"))) { const r = await env.SESSIONS.get(pk(id)); if (!r) continue; const p = JSON.parse(r); let ch = false;
        for (const k of ["rules", "ship", "pack", "note"]) { if (typeof p[k] !== "string") continue; const v = p[k].replace(/(賣貨便\s*(?:運費)?\s*(?:NT)?\$?\s*)60(?!\d)/g, "$138"); if (v !== p[k]) { p[k] = v; ch = true; } }
        if (ch) await env.SESSIONS.put(pk(id), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix7", "1");
    }
    if (!(await env.SESSIONS.get("dg:fix6"))) {
      for (const id of (JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]"))) { const r = await env.SESSIONS.get(pk(id)); if (!r) continue; const p = JSON.parse(r); if (modeOf(p) !== "self" || !p.rules) continue;
        let L = String(p.rules).split("\n").filter((x) => !/不退不換/.test(x)); if (!L.some((x) => /沒搶到/.test(x))) { const i = L.findIndex((x) => /^出貨時間/.test(x)); const t = "沒搶到：開賣時沒搶到，已付的代購費全額退款，我們會在 LINE 通知並退回。"; if (i >= 0) L.splice(i, 0, t); else L.push(t); }
        p.rules = L.join("\n"); await env.SESSIONS.put(pk(id), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix6", "1");
    }
    if (!(await env.SESSIONS.get("dg:fix5"))) {
      for (const id of (JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]"))) { if (!/^YZ90/.test(id)) continue; const r = await env.SESSIONS.get(pk(id)); if (!r) continue; const p = JSON.parse(r); if (p.saleAt === "2027-01-08T11:00") p.saleAt = "2027-01-08T10:00"; p.rules = String(p.rules || "").replace("1/8（五）11:00", "1/8（五）10:00（日本時間 11:00）"); await env.SESSIONS.put(pk(id), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix5", "1");
    }
    if (!(await env.SESSIONS.get("dg:fix3"))) {
      for (const id of ["CHIK01", "CHIK02"]) {
        const r = await env.SESSIONS.get(pk(id)), sd = SEED.find((x) => x.id === id);
        if (!r || !sd) continue;
        const p = JSON.parse(r);
        p.mode = "self"; p.pack = sd.pack;
        if (id === "CHIK02") p.variants = sd.variants;
        p.rules = rulesTemplate(p);
        await env.SESSIONS.put(pk(id), JSON.stringify(p));
      }
      await env.SESSIONS.put("dg:fix3", "1");
    }
    if (!(await env.SESSIONS.get("dg:fix2"))) {
      const r1 = await env.SESSIONS.get(pk("CHIK01")), s1 = SEED.find((x) => x.id === "CHIK01");
      if (r1 && s1) { const p = JSON.parse(r1); if (!(p.imgs || []).length) p.imgs = s1.imgs; if (p.name === "ちいかわぽけっと 白雪姫マスコット") p.name = s1.name; if ((p.variants || []).length === 7 && p.variants.every((v) => /^第 \d 款$/.test(v.name))) p.variants.forEach((v, i) => { v.name = s1.variants[i].name; }); await env.SESSIONS.put(pk("CHIK01"), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix2", "1");
    }
    if (!(await env.SESSIONS.get("dg:fix1"))) {
      const raw = await env.SESSIONS.get(pk("CHIK02")), s2 = SEED.find((x) => x.id === "CHIK02");
      if (raw && s2) { const p = JSON.parse(raw); if (!(p.imgs || []).length) p.imgs = s2.imgs; if (p.variants && p.variants.length === 1 && p.variants[0].name === "おかめ") p.variants[0].name = s2.variants[0].name; await env.SESSIONS.put(pk("CHIK02"), JSON.stringify(p)); }
      await env.SESSIONS.put("dg:fix1", "1");
    }
    return;
  }
  const idx = [];
  for (const s of SEED) { const p = { ...s, rules: rulesTemplate(s), off: false, created: stamp() }; await env.SESSIONS.put(pk(p.id), JSON.stringify(p)); idx.push(p.id); }
  await env.SESSIONS.put("dg:idx", JSON.stringify(idx)); await env.SESSIONS.put("dg:seeded", "1"); await addCatalog(env);
}
async function allProducts(env) {
  await ensureSeed(env);
  const idx = JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]");
  return readMany(env, idx.map(pk));
}
const rulesVer = (p) => hash(modeOf(p) + "|" + p.rules + "|" + p.closeAt + "|" + p.price + "|" + (p.variants || []).map((v) => v.name + v.limit).join(","));
function stateOf(p, now) {
  if (p.off) return "off";
  if (p.tba) return "tba";
  if (p.publishAt && now < parseT(p.publishAt)) return "soon";
  if (p.closeAt && now >= parseT(p.closeAt)) return "closed";
  return "open";
}
const okImg = (u) => /^(https?:\/\/|\/daigou\/img\/)/.test(String(u || "").trim());
const imgUrl = (u) => (/^https?:/.test(u) ? u : SHOP_BASE + u);
function pub(p, R, now) {
  const r = (R[p.cur] || {}).v || 0, mode = modeOf(p), unit = unitPrice(p.price, r, mode, p.cur);
  return { ...(isShip(p) ? { kind: "ship", max: SHIP_MAX } : {}), country: countryOf(p), cats: catsOf(p), tba: !!p.tba, mode, feeName: feeNameOf(mode), fees: feeLines(mode), modeNote: modeNote(mode), id: p.id, name: p.name, ip: p.ip || "", unit, imgs: imgsOf(p), saleAt: p.saleAt || "", publishAt: p.publishAt || "", closeAt: p.closeAt || "",
    closeMs: parseT(p.closeAt), publishMs: parseT(p.publishAt), state: stateOf(p, now), totalLimit: p.totalLimit || 0, ship: p.ship || "",
    variants: (p.variants || []).map((v, i) => ({ i, n: v.name, limit: v.limit || 0, ...(okImg(v.img) ? { img: String(v.img).trim() } : {}) })), rules: String(p.rules || "").split("\n").map((x) => x.trim()).filter(Boolean), rv: rulesVer(p) };
}

// ---------- 訂單 ----------
async function myOrders(env, uid, n = 30) {
  const ids = JSON.parse((await env.SESSIONS.get("dgu:" + uid)) || "[]").slice(0, n);
  const raw = await Promise.all(ids.map((id) => env.SESSIONS.get("o:" + id)));
  return raw.map((r) => JSON.parse(r || "null")).filter(Boolean);
}
function countsFor(orders, pid) {
  const c = {}; let tot = 0;
  for (const o of orders) if (o.pid === pid && !DEAD.includes(o.status)) for (const l of o.lines) { c[l.vi] = (c[l.vi] || 0) + l.q; tot += l.q; }
  return { c, tot };
}
async function payText(env, pay) { return (await env.SESSIONS.get(pay === "LINE Pay" ? "linepay" : "bank")) || ""; }
const payHow = (pay) => pay === "LINE Pay" ? "付款後請回到 LINE 傳「付款截圖」給我們" : "轉帳後請回到 LINE 傳「後五碼」和「轉帳截圖」給我們";
const orderBody = (o) => `訂單編號：${o.id}\n商品：${o.pname}\n` + o.lines.map((l) => `・${l.vn} ×${l.q}　NT$${l.sub.toLocaleString()}`).join("\n") + `\n\n${o.feeName || "代購費"}合計 NT$${o.total.toLocaleString()}（${o.qty} 件）\n付款方式：${o.form.pay}`;

async function createOrder(request, env, ctx, deps) {
  let b; try { b = await request.json(); } catch (e) { return J({ ok: false, error: "資料格式錯誤" }, 400); }
  const uid = await verifyToken(env, b.t);
  if (!uid) return J({ ok: false, error: "請先用 LINE 登入再下單", login: true }, 401);
  const rid = ridOf(b.rid), mine = await myOrders(env, uid, 50), was = rid && mine.find((o) => o.rid === rid && o.status !== "已取消"); // 同一次送單又送來：回原本那一張
  if (was) return J({ ok: true, again: true, id: was.id, total: was.total, qty: was.qty, pay: was.form.pay, bank: await payText(env, was.form.pay), how: payHow(was.form.pay), feeName: was.feeName, after: afterNote(was.mode) });
  const raw = await env.SESSIONS.get(pk(String(b.pid || "")));
  const p = raw && JSON.parse(raw);
  if (!p) return J({ ok: false, error: "找不到這個商品" }, 404);
  const now = Date.now(), st = stateOf(p, now);
  if (st === "closed") return J({ ok: false, error: "這個商品已經結單了" }, 400);
  if (st !== "open") return J({ ok: false, error: "這個商品目前不開放登記" }, 400);
  if (b.agree !== true || b.rv !== rulesVer(p)) return J({ ok: false, error: "注意事項剛更新或尚未同意，請重新閱讀並勾選「我已閱讀並同意」", reload: true }, 400);
  const R = await rates(env), rate = isShip(p) ? 1 : (R[p.cur] || {}).v || 0, mode = modeOf(p), unit = unitPrice(p.price, rate, mode, p.cur);
  if (!unit) return J({ ok: false, error: "價格更新中，暫時無法下單，請稍後再試或在 LINE 告訴我們" }, 503);
  const ship = isShip(p), cnt = countsFor(mine, p.id), lines = [];
  let add = 0;
  if (ship) {
    const amt = Number(b.amount);
    if (!Number.isInteger(amt) || amt < 1 || amt > SHIP_MAX) return J({ ok: false, error: "請輸入應付運費金額（新台幣 1～" + SHIP_MAX.toLocaleString() + " 的整數，例如 185）" }, 400);
    lines.push({ vi: 0, vn: "運費補款", q: 1, price: amt, sub: amt, k: p.id + "-0", n: "運費補款（二補運費／其他運費收費）", b: "運費", img: imgUrl(imgsOf(p)[0]) });
    add = 1;
  }
  for (const it of ship ? [] : (b.items || []).slice(0, 60)) {
    const vi = Math.floor(Number(it.v)), q = Math.floor(Number(it.q)), v = p.variants[vi];
    if (!(q > 0)) continue;
    if (!v) return J({ ok: false, error: "這個商品的款式剛更新，請重新選一次", reload: true }, 400);
    if (q > 99) return J({ ok: false, error: `「${v.name}」一次最多 99 個，要更多請在 LINE 告訴我們` }, 400); // 不能默默少記，客人會以為都訂到了
    if (v.limit > 0 && (cnt.c[vi] || 0) + q > v.limit) return J({ ok: false, error: `「${v.name}」每人限購 ${v.limit} 件${cnt.c[vi] ? `（您已登記 ${cnt.c[vi]} 件）` : ""}` }, 400);
    add += q; lines.push({ vi, vn: v.name, q, price: unit, sub: unit * q, k: p.id + "-" + vi, n: `${p.name} ${v.name}`, b: p.ip || "代購", img: okImg(v.img) ? imgUrl(String(v.img).trim()) : p.imgs && p.imgs[0] ? imgUrl(p.imgs[0]) : "" });
  }
  if (!lines.length) return J({ ok: false, error: "請先選擇款式與數量" }, 400);
  if (!ship && p.totalLimit > 0 && cnt.tot + add > p.totalLimit) return J({ ok: false, error: `這個商品每人限購 ${p.totalLimit} 件${cnt.tot ? `（您已登記 ${cnt.tot} 件）` : ""}` }, 400);
  const f = b.form || {}, clean = (s, n = 100) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
  const ref = ship ? cleanRef(f.ref) : "";
  const form = { name: clean(f.name, 40), phone: clean(f.phone, 20), ship: "7-11 賣貨便", addr: clean(f.addr, 150) || (ship ? "（運費補款，不需取貨門市）" : ""), note: (ref ? "原訂單 " + ref + (clean(f.note, 300) ? "｜" : "") : "") + clean(f.note, 300), pay: f.pay === "LINE Pay" ? "LINE Pay" : "轉帳" };
  if (!form.name || !form.phone || !form.addr) return J({ ok: false, error: ship ? "請填寫姓名與電話" : "請填寫收件人、電話與 7-11 取貨門市" }, 400);
  const d = nowTW(), id = "ZD" + d.toISOString().slice(2, 10).replace(/-/g, "") + Math.random().toString(36).slice(2, 6).toUpperCase();
  const total = lines.reduce((a, l) => a + l.sub, 0), qty = lines.reduce((a, l) => a + l.q, 0);
  const lineName = (deps.displayName && (await deps.displayName(env, uid))) || "";
  const order = { id, uid, lineName, tier: "none", plat: "daigou", mode, feeName: feeNameOf(mode), pid: p.id, pname: p.name, cur: p.cur, rate, lines, total, qty, form, ...(ref ? { ref } : {}), ...(rid ? { rid } : {}), notes: [], status: "待付款", at: stamp(), agreedAt: stamp(), rv: rulesVer(p), saleAt: p.saleAt || "", closeAt: p.closeAt || "" };
  await env.SESSIONS.put("o:" + id, JSON.stringify(order), { expirationTtl: 400 * 86400 });
  const ids = JSON.parse((await env.SESSIONS.get("dgu:" + uid)) || "[]"); ids.unshift(id); await env.SESSIONS.put("dgu:" + uid, JSON.stringify(ids.slice(0, 60)));
  const all = JSON.parse((await env.SESSIONS.get("dg:orders")) || "[]"); all.unshift(id); await env.SESSIONS.put("dg:orders", JSON.stringify(all.slice(0, 3000)));
  const bank = await payText(env, form.pay);
  ctx.waitUntil((async () => {
    try {
      await deps.lineApi(env, "/v2/bot/message/push", { to: uid, messages: [{ type: "text", text: ship ?
        `謝謝您🙏 我們已收到運費補款單\n\n${orderBody(order)}${ref ? "\n原訂單編號：" + ref : ""}\n\n✅ 這是運費收款（二補運費／其他運費），金額為官方 LINE 通知的實際金額，不另加代購費。\n\n` +
        (bank ? `💳 ${form.pay === "LINE Pay" ? "LINE Pay 付款資料" : "轉帳資料"}：\n${bank}\n\n${payHow(form.pay)}，系統會自動幫您對帳喔～` : "我們確認後會再傳付款資料給您～") :
        `謝謝您的登記🙏 我們已收到代購訂單囉\n\n${orderBody(order)}\n\n✅ ${mode === "self" ? "這裡只收「代購費」，不含商品款：商品請您自己在官方網站下單，付款後會收到資源包。" : "這裡先收「商品款」（我們幫您代買），不含運費。"}\n運費（${SHIP_RULE}賣貨便運費 NT$38）到貨秤重後另外通知（二補）。${mode === "self" ? "\n" + REFUND : ""}\n\n` +
        (bank ? `💳 ${form.pay === "LINE Pay" ? "LINE Pay 付款資料" : "轉帳資料"}：\n${bank}\n\n${payHow(form.pay)}，系統會自動幫您對帳喔～` : "我們確認後會再傳付款資料給您～") }] });
      const owner = await env.SESSIONS.get("owner");
      if (owner) await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text:
        `🛍 代購新訂單（${mode === "ship" ? "運費補款" : mode === "self" ? "客人自己下單｜付款後傳資源包" : "我們代買"}）\n客人：${lineName}\n${orderBody(order)}\n\n收件人：${form.name}　${form.phone}\n取貨門市：${form.addr}${form.note ? "\n備註：" + form.note : ""}` }] });
    } catch (e) { console.log("daigou notify failed", e); }
  })());
  return J({ ok: true, id, total, qty, pay: form.pay, bank, how: payHow(form.pay) + (mode === "self" ? "，對帳完成後會自動傳資源包給您" : ""), feeName: order.feeName, after: afterNote(mode) });
}

/** 客人自己填的原訂單編號：全形、小寫、前後空白都收 */
const cleanRef = (s) => String(s || "").normalize("NFKC").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
// ---------- 資源包 ----------
async function sendPack(env, deps, o) {
  const p = JSON.parse((await env.SESSIONS.get(pk(o.pid))) || "null"), pack = p && String(p.pack || "").trim();
  if (!pack) {
    const owner = await env.SESSIONS.get("owner");
    if (owner) await deps.lineApi(env, "/v2/bot/message/push", { to: owner, messages: [{ type: "text", text: `⚠️ 代購訂單 ${o.id} 已付款，但「${o.pname}」還沒填資源包內容，請到代購後台補上後，在訂單按「儲存並通知客人」補傳。` }] });
    return false;
  }
  const r = await deps.lineApi(env, "/v2/bot/message/push", { to: o.uid, messages: [{ type: "text", text: `📦 您的資源包\n訂單 ${o.id}\n\n${pack}`.slice(0, 4900) }] }).catch(() => null);
  if (!r || !r.ok) return false; // LINE 沒傳到就不能記成傳過了：訂單會留在「要傳資源包」，可以再按一次
  o.packSent = stamp(); await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 400 * 86400 });
  return true;
}
// 自動對帳成功後由 shop.js 呼叫：回傳要回給客人的文字
export async function dgAfterPaid(env, deps, o) {
  if (!o || o.plat !== "daigou") return "";
  const fn = o.feeName || "代購費", amt = `NT$${o.total.toLocaleString()}`, SH = "運費到貨秤重後另外通知（二補）。";
  if (o.mode === "ship") return `✅ 運費付款確認成功！謝謝您🙏\n訂單 ${o.id}　運費 ${amt}${o.ref ? "（原訂單 " + o.ref + "）" : ""}\n我們將儘快為您安排後續出貨通知。`;
  if (o.mode !== "self") return `✅ 付款確認成功！謝謝您🙏\n訂單 ${o.id}　${fn} ${amt}\n開賣後我們會代為搶購，結果會在 LINE 通知您。\n${SH}`;
  let ok = false; try { ok = o.packSent ? true : await sendPack(env, deps, o); } catch (e) { console.log("sendPack failed", e); }
  return `✅ 付款確認成功！謝謝您🙏\n訂單 ${o.id}　代購費 ${amt}\n${ok ? "資源包已傳給您（下一則訊息），商品請自己在官網下單。" : "資源包我們會盡快傳給您。"}\n${SH}`;
}

// ---------- 路由 ----------
export async function handleDaigou(request, env, ctx, deps) {
  const url = new URL(request.url), p = url.pathname.replace(/\/+$/, "") || "/daigou";
  if (!env.SESSIONS) return J({ ok: false, error: "尚未設定儲存空間" }, 500);
  // 商品圖
  if (p.startsWith("/daigou/img/")) {
    const b = await env.SESSIONS.get("dg:img:" + p.slice(12).replace(/[^\w-]/g, ""));
    if (!b) return new Response("Not found", { status: 404 });
    return new Response(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=2592000" } });
  }
  if (p === "/daigou") return customerPage(env, null);
  const pm = p.match(/^\/daigou\/p\/([A-Za-z0-9]{4,10})$/);
  if (pm) return customerPage(env, pm[1].toUpperCase());
  // 客人 API
  if (p === "/daigou/api/products") {
    const now = Date.now(), R = await rates(env), pid = String(url.searchParams.get("pid") || "").toUpperCase();
    const list = await allProducts(env), vis = list.filter((x) => stateOf(x, now) !== "off" && stateOf(x, now) !== "soon");
    vis.sort((a, b) => (a.closeAt || "9").localeCompare(b.closeAt || "9"));
    const one = pid ? list.find((x) => x.id === pid) : null;
    const uid = await verifyToken(env, url.searchParams.get("t"));
    const mine = uid ? await myOrders(env, uid, 50) : [];
    const counts = {}; for (const x of [...vis, ...(one ? [one] : [])]) counts[x.id] = countsFor(mine, x.id);
    return J({ ok: true, now, products: vis.map((x) => pub(x, R, now)), one: one ? pub(one, R, now) : null, counts, name: uid ? (await env.SESSIONS.get("wn:" + uid)) || "" : "", login: !!uid });
  }
  if (p === "/daigou/api/orders") {
    const uid = await verifyToken(env, url.searchParams.get("t"));
    if (!uid) return J({ ok: false, error: "請先用 LINE 登入" }, 401);
    const list = await myOrders(env, uid, 30);
    return J({ ok: true, orders: list.map((o) => ({ id: o.id, at: o.at, status: o.status, pname: o.pname, mode: o.mode || "buy", feeName: o.feeName || "代購費", total: o.total, qty: o.qty, pay: o.form.pay, paid5: o.paid5 || "", track: o.track || "", lines: o.lines.map((l) => ({ n: l.vn, q: l.q, sub: l.sub })) })) });
  }
  if (p === "/daigou/api/order" && request.method === "POST") return createOrder(request, env, ctx, deps);
  // 後台
  if (p === "/daigou/admin") return H(adminPage());
  if (p.startsWith("/daigou/admin/api/")) return adminApi(request, env, ctx, deps, url, p.slice(18));
  return new Response("Not found", { status: 404 });
}

// ---------- 後台 API ----------
async function adminApi(request, env, ctx, deps, url, op) {
  const t = request.headers.get("x-admin") || url.searchParams.get("t");
  if (!(await isOwner(env, t))) return J({ ok: false, error: "沒有權限：請在 LINE 傳「代購後台」取得連結" }, 401);
  const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
  if (op === "data") {
    const R = await rates(env), products = await allProducts(env), ids = JSON.parse((await env.SESSIONS.get("dg:orders")) || "[]").slice(0, 600);
    const orders = await readMany(env, ids.map((id) => "o:" + id));
    return J({ ok: true, now: Date.now(), products: products.map((x) => ({ ...x, country: countryOf(x), cats: catsOf(x), mode: modeOf(x), unit: unitPrice(x.price, (R[x.cur] || {}).v || 0, modeOf(x), x.cur), state: stateOf(x, Date.now()) })), orders, rates: R, statuses: STATUSES, base: SHOP_BASE });
  }
  if (op === "product") {
    const x = body, id = /^([A-Z0-9]{6}|SHIPPING)$/.test(String(x.id || "").toUpperCase()) ? String(x.id).toUpperCase() : newId();
    const old = JSON.parse((await env.SESSIONS.get(pk(id))) || "null");
    const num = (v) => Math.max(0, Math.floor(Number(v) || 0)), tm = (v) => (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(String(v || "")) ? String(v).slice(0, 16) : "");
    const prod = { id, name: String(x.name || "").trim().slice(0, 120), ip: String(x.ip || "").trim().slice(0, 30), cur: x.cur === "KRW" ? "KRW" : "JPY", price: Number(x.price) || 0,
      imgs: (x.imgs || []).map((u) => String(u).trim()).filter((u) => /^(https?:\/\/|\/daigou\/img\/)/.test(u)).slice(0, 8),
      variants: (x.variants || []).map((v) => ({ name: String(v.name || "").trim().slice(0, 40), limit: num(v.limit), ...(okImg(v.img) ? { img: String(v.img).trim().slice(0, 300) } : {}) })).filter((v) => v.name).slice(0, 60),
      totalLimit: num(x.totalLimit), saleAt: tm(x.saleAt), publishAt: tm(x.publishAt), closeAt: tm(x.closeAt), ship: String(x.ship || "").trim().slice(0, 200),
      country: String(x.country || "").trim().slice(0, 10), cats: (Array.isArray(x.cats) ? x.cats : String(x.cats || "").split(/[,，、]/)).map((c) => String(c).trim().slice(0, 20)).filter(Boolean).slice(0, 4), tba: !!x.tba,
      mode: x.mode === "self" || x.mode === "buy" ? x.mode : "", pack: String(x.pack || "").trim().slice(0, 4000), src: String(x.src || "").trim().slice(0, 300), rules: String(x.rules || "").trim().slice(0, 3000), off: !!x.off, created: (old && old.created) || stamp() };
    if (old && old.cur === "TWD" && old.kind !== "ship") { prod.cur = "TWD"; }
    if (old && old.kind === "ship") { prod.kind = "ship"; prod.cur = "TWD"; prod.price = 1; prod.mode = "buy"; prod.country = prod.country || "通用"; }
    if (!prod.name || (!(prod.price > 0) && !prod.tba) || !prod.variants.length) return J({ ok: false, error: "請填商品名稱、原幣價格，至少一個規格" }, 400);
    if (!prod.mode) prod.mode = hasLimit(prod) ? "self" : "buy";
    if (!prod.rules) prod.rules = rulesTemplate(prod);
    await env.SESSIONS.put(pk(id), JSON.stringify(prod));
    const idx = JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]");
    if (!idx.includes(id)) { idx.unshift(id); await env.SESSIONS.put("dg:idx", JSON.stringify(idx)); }
    return J({ ok: true, id });
  }
  if (op === "delete") {
    const id = String(body.id || ""), ids = JSON.parse((await env.SESSIONS.get("dg:orders")) || "[]");
    const used = (await readMany(env, ids.map((i) => "o:" + i))).some((o) => o.pid === id);
    const raw = await env.SESSIONS.get(pk(id)); if (!raw) return J({ ok: false, error: "找不到" }, 404);
    if (used) { const pr = JSON.parse(raw); pr.off = true; await env.SESSIONS.put(pk(id), JSON.stringify(pr)); return J({ ok: true, msg: "已有訂單，改為下架（資料保留）" }); }
    await env.SESSIONS.delete(pk(id));
    await env.SESSIONS.put("dg:idx", JSON.stringify(JSON.parse((await env.SESSIONS.get("dg:idx")) || "[]").filter((i) => i !== id)));
    return J({ ok: true, msg: "已刪除" });
  }
  if (op === "img") {
    const m = String(body.data || "").match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m || m[1].length > 2_400_000) return J({ ok: false, error: "圖片格式不對或太大" }, 400);
    const id = newId() + Date.now().toString(36);
    await env.SESSIONS.put("dg:img:" + id, m[1]);
    return J({ ok: true, url: "/daigou/img/" + id });
  }
  if (op === "rates") {
    const cfg = await loadRateCfg(env);
    if (body.manual) { cfg.manual = { JPY: Number(body.manual.JPY) || 0, KRW: Number(body.manual.KRW) || 0 }; await env.SESSIONS.put("dg:rates", JSON.stringify(cfg)); }
    return J({ ok: true, rates: await rates(env, !!body.refresh) });
  }
  if (op === "order") {
    const raw = await env.SESSIONS.get("o:" + String(body.id || "")), o = raw && JSON.parse(raw);
    if (!o || o.plat !== "daigou") return J({ ok: false, error: "找不到訂單" }, 404);
    if (body.v && body.v !== verOf(o)) return J({ ok: false, stale: true, error: staleText(o) }, 409); // 新的後台：畫面上的跟現在的不一樣，先不做
    const before = o.status;
    if (body.status && STATUSES.includes(body.status)) { o.status = body.status; if (o.status === "已付款" && !o.paidAt) o.paidAt = stamp(); if (o.status !== before) o.stAt = { ...(o.stAt || {}), [o.status]: stamp() }; } // stAt：每一步是什麼時候，app 要跟客人說什麼時候寄
    if (typeof body.track === "string") o.track = body.track.trim().slice(0, 60);
    if (typeof body.memo === "string") o.memo = body.memo.trim().slice(0, 300);
    if (typeof body.fee === "string") o.fee = body.fee.trim().slice(0, 300);
    if (typeof body.ref === "string" && o.mode === "ship") o.ref = cleanRef(body.ref); // 補運費單：客人沒填、填錯原訂單編號的，老闆幫他對上
    await env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: 400 * 86400 });
    let sent = false;
    if (body.notify) {
      const self = o.mode === "self", fn = o.feeName || "代購費", SH = "運費到貨秤重後另外通知（二補）。";
      const msg = { "已付款": o.mode === "ship" ? `✅ 已確認收到運費\n訂單 ${o.id}　NT$${o.total.toLocaleString()}${o.ref ? "（原訂單 " + o.ref + "）" : ""}\n我們將儘快為您安排後續出貨通知。` : self ? `✅ 已確認收到代購費\n訂單 ${o.id}　NT$${o.total.toLocaleString()}\n資源包會一併傳給您，商品請自己在官網下單。\n${SH}` : `✅ 已確認收到${fn}\n訂單 ${o.id}　NT$${o.total.toLocaleString()}\n開賣後我們會代為搶購，結果會在 LINE 通知您🙏\n${SH}`,
        "已採購": `🎉 搶購成功！\n訂單 ${o.id}\n${o.pname}\n商品到貨並秤重後，會再通知您國際運費與賣貨便運費。`,
        "沒搶到-待退款": `很抱歉，這次沒有搶到😢\n訂單 ${o.id}　代購費 NT$${o.total.toLocaleString()} 會全額退款，我們會盡快處理並通知您。`,
        "已退款": `💸 訂單 ${o.id} 的代購費 NT$${o.total.toLocaleString()} 已全額退款，請查收🙏`,
        "已到貨-待收運費": `📦 商品已到貨並秤重\n訂單 ${o.id}\n${o.fee || "運費金額我們會在這裡通知您"}\n（${SHIP_RULE}賣貨便運費 NT$38）`,
        "已出貨": `🚚 已出貨（7-11 賣貨便）\n訂單 ${o.id}${o.track ? "\n物流單號：" + o.track : ""}` }[o.status];
      if (msg && o.status !== before) { const r = await deps.lineApi(env, "/v2/bot/message/push", { to: o.uid, messages: [{ type: "text", text: msg }] }).catch(() => null); sent = !!(r && r.ok); } // 單已經改好了：LINE 沒傳到要說，不能整個變成「沒有成功」
      if (o.status === "已付款" && o.mode === "self" && !o.packSent) { if (await sendPack(env, deps, o)) sent = true; }
    }
    return J({ ok: true, sent, order: o });
  }
  if (op === "export") {
    const pid = url.searchParams.get("pid") || "", ids = JSON.parse((await env.SESSIONS.get("dg:orders")) || "[]");
    const orders = (await readMany(env, ids.map((id) => "o:" + id))).filter((o) => !pid || o.pid === pid);
    const q = (s) => '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"';
    const rows = [["訂單編號", "下單時間", "LINE名稱", "商品", "規格", "數量", "金額小計", "訂單合計", "收件人", "電話", "取貨門市", "付款方式", "狀態", "後五碼", "物流單號", "備註"]];
    for (const o of orders) for (const l of o.lines) rows.push([o.id, o.at, o.lineName, o.pname, l.vn, l.q, l.sub, o.total, o.form.name, o.form.phone, o.form.addr, o.form.pay, o.status, o.paid5 || "", o.track || "", [o.form.note, o.memo].filter(Boolean).join(" / ")]);
    return new Response("\ufeff" + rows.map((r) => r.map(q).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="daigou-${pid || "all"}-${stamp().slice(0, 10)}.csv"` } });
  }
  return J({ ok: false, error: "不支援的操作" }, 404);
}

// ---------- 客人頁 ----------
async function customerPage(env, pid) {
  let title = "ZOARÉ 日韓代購", desc = "日本・韓國商品代購登記，先下單登記，運費到貨秤重後另外通知（二補）.", img = FALLBACK_IMG, canon = SHOP_BASE + "/daigou";
  if (pid) {
    await ensureSeed(env);
    const p = JSON.parse((await env.SESSIONS.get(pk(pid))) || "null");
    if (p && !p.off) {
      const R = await rates(env), pm = modeOf(p), u = unitPrice(p.price, (R[p.cur] || {}).v || 0, pm, p.cur);
      title = p.name + "｜ZOARÉ 日韓代購";
      desc = isShip(p) ? "代購二補運費（國際運費、國內／賣貨便運費）及其他運費收費，請依官方 LINE " + LINE_OA + " 通知的實際金額輸入付款，不另加代購費" : p.tba ? "價格公布後開放" : `${u ? feeNameOf(pm) + " NT$" + u.toLocaleString() + "｜" : ""}${p.closeAt ? "結單 " + fmtMD(p.closeAt) + "｜" : ""}${pm === "self" ? "只收代購費，商品自己在官網下單，付款後傳資源包" : "先登記，運費到貨後另外通知"}`;
      if (imgsOf(p)[0]) img = imgUrl(imgsOf(p)[0]);
      canon = SHOP_BASE + "/daigou/p/" + p.id;
    }
  }
  const head = `<title>${esc(title)}</title><meta property="og:type" content="website"><meta property="og:site_name" content="ZOARÉ"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${esc(img)}"><meta property="og:url" content="${esc(canon)}"><meta name="twitter:card" content="summary_large_image"><meta name="description" content="${esc(desc)}">`;
  return H(CUSTOMER.replace("__HEAD__", head).replace("__LOGO__", brandLogoDark).replace("__PID__", JSON.stringify(pid || "")).replace("__FEES__", JSON.stringify(FEE_LINES)).replace("__OA__", LINE_OA).replace("__MOTION__", brandMotion));
}

const CUSTOMER = String.raw`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">__HEAD__
<style>
:root{--bg:#eceef0;--card:#fff;--ink:#161616;--sub:#5d6167;--line:#dcdfe3;--red:#9e1b1b;--pre:#7b5cd6}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}[hidden]{display:none!important}
body{font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;background:var(--bg);color:var(--ink);padding-bottom:96px;line-height:1.6}
header{position:sticky;top:0;z-index:5;background:#161616;color:#fff;padding:10px 16px;display:flex;align-items:center;justify-content:space-between;gap:8px}
header .zoare-cat-logo{width:auto!important;height:34px!important}
.who{font-size:12px;color:#c9ccd0;text-align:right;line-height:1.4}.who b{color:#fff}
.hb{border:0;background:#2a2c30;color:#fff;border-radius:10px;min-width:44px;height:44px;font-size:13px;padding:0 12px}
.hero{background:#161616;color:#fff;padding:6px 16px 18px}.hero .k{font-family:Georgia,serif;letter-spacing:3px;font-size:12px;color:#c9ccd0}.hero h1{font-size:21px;margin:4px 0 4px}.hero p{font-size:13.5px;color:#d5d8dc}
.fee{background:#fff;border-radius:14px;margin:12px;padding:12px 14px;font-size:13.5px}.fee b{display:block;margin-bottom:4px}.fee li{margin-left:18px;margin-top:2px}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:0 12px}@media(min-width:640px){.grid{grid-template-columns:repeat(3,1fr)}}
.card{background:#fff;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;cursor:pointer;text-align:left;border:0;color:inherit;font:inherit}
.ph{aspect-ratio:1;background:#f6f6f7;display:flex;align-items:center;justify-content:center;position:relative;color:#9a9da3;font-size:13px}.ph img{width:100%;height:100%;object-fit:contain}
.pz{position:absolute;left:8px;top:8px;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;color:#fff;background:var(--pre)}.pz.cl{background:#6b6f75}
.bd{padding:8px 10px 12px;display:flex;flex-direction:column;gap:3px;flex:1}.bn{font-size:11px;color:var(--sub)}.nm{font-size:13px;font-weight:600;line-height:1.35}
.cd{font-size:12px;color:var(--red);font-weight:700}.pr{margin-top:auto;padding-top:4px;font-size:18px;font-weight:800}.pr .pl{font-size:11px;font-weight:400;color:#5d6167;margin-left:6px}.chips{display:flex;gap:8px;padding:0 12px 8px;overflow-x:auto;-webkit-overflow-scrolling:touch}.chip{flex:none;min-height:44px;border:1px solid var(--line);background:#fff;border-radius:22px;padding:0 16px;font-size:14px;color:var(--ink);font-family:inherit}.chip.on{background:var(--ink);color:#fff;border-color:var(--ink)}.modebox{background:#f3f1ec;border-radius:10px;padding:9px 12px;margin-top:10px;font-size:13.5px;line-height:1.55}
.empty{padding:40px 16px;text-align:center;color:var(--sub);font-size:14px}
.back{border:0;background:none;font-size:15px;padding:12px 16px;min-height:44px;color:var(--ink)}
.dh{background:#fff}.dh .hero2{aspect-ratio:1;max-height:52vh;background:#f6f6f7;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}.dh .hero2::-webkit-scrollbar{display:none}
.hero2 .s{flex:none;width:100%;height:100%;scroll-snap-align:center;display:flex;align-items:center;justify-content:center;color:#9a9da3}.hero2 img{width:100%;height:100%;object-fit:contain}
.info{padding:14px 16px 12px}.info .bn{font-size:12px}.info h2{font-size:18px;line-height:1.35;margin:2px 0 6px}.big{font-size:26px;font-weight:800}.big small{font-size:12px;font-weight:400;color:var(--sub);margin-left:6px}
.meta{margin-top:8px;font-size:13.5px;display:grid;gap:2px}.meta b{display:inline-block;min-width:4.5em;color:var(--sub);font-weight:600}
.cdb{margin-top:10px;background:#fff4f4;border:1px solid #f0cfcf;border-radius:12px;padding:8px 12px;font-size:14px;color:var(--red);font-weight:700;text-align:center}.cdb.cl{background:#eee;border-color:#ddd;color:#555}
.sec{background:#fff;margin-top:10px;padding:14px 16px}.sec h3{font-size:15px;margin-bottom:8px}
.vr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);min-height:52px}.vr:first-of-type{border-top:0}
.vr .n{font-size:14px;font-weight:600}.vr .l{font-size:12px;color:var(--sub)}
.vr .vm{display:flex;align-items:center;gap:10px;min-width:0;flex:1;cursor:pointer}.vr .vt{flex:none;width:56px;height:56px;border-radius:10px;background:#f6f6f7;border:2px solid transparent;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#b5b8bd;font-size:11px}.vr .vt img{width:100%;height:100%;object-fit:cover}.vr.on .vt{border-color:var(--ink)}.vr.on .n{color:var(--ink)}.vr .vm>div:last-child{min-width:0}
@media(max-width:380px){.vr .vt{width:48px;height:48px}}
.qty{display:flex;align-items:center;border:1px solid var(--line);border-radius:10px;overflow:hidden;flex:none}.qty button{width:44px;height:44px;border:0;background:#f2f3f4;font-size:20px;color:var(--ink)}.qty button:disabled{color:#b5b8bd}.qty span{width:40px;text-align:center;font-size:16px;font-weight:700}
.sec li{margin-left:18px;margin-top:3px;font-size:13.5px}
.bar{position:fixed;left:0;right:0;bottom:0;z-index:6;background:#161616;color:#fff;display:flex;align-items:center;gap:12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom))}
.bar .sum{flex:1;font-size:13px;color:#d5d8dc}.bar .sum b{font-size:19px;color:#fff}
.go{border:0;border-radius:12px;background:#fff;color:var(--ink);font-weight:800;padding:0 20px;height:46px;font-size:15px}.go:disabled{background:#4a4c50;color:#a9acb1}
.sheet{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.5);display:none}.sheet.on{display:block}
.panel{position:absolute;left:0;right:0;bottom:0;max-height:92vh;overflow:auto;background:var(--bg);border-radius:18px 18px 0 0;padding:16px 16px calc(24px + env(safe-area-inset-bottom))}
@media(min-width:700px){.panel{left:50%;right:auto;width:560px;transform:translateX(-50%)}}
.panel h2{font-size:18px;display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}.x{border:0;background:none;font-size:28px;color:var(--sub);width:44px;height:44px}
label.f{display:block;font-size:13px;color:var(--sub);margin-top:10px}label.f input,label.f textarea{display:block;width:100%;margin-top:4px;border:1px solid var(--line);border-radius:10px;padding:11px 12px;font-size:16px;background:#fff;color:var(--ink);font-family:inherit}
.pay{display:flex;gap:8px;margin-top:6px}.pay label{flex:1;border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:12px;text-align:center;font-size:14px;cursor:pointer;min-height:44px}.pay input{display:none}.pay label.on{border-color:var(--ink);font-weight:700;box-shadow:0 0 0 1.5px var(--ink) inset}
.rules{background:#fff;border-radius:12px;padding:12px 14px;margin-top:8px;max-height:56vh;overflow:auto}.rules h4{font-size:14px;margin:8px 0 4px}.rules h4:first-child{margin-top:0}.rules li{margin-left:18px;font-size:14px;margin-top:4px}
.agree{display:flex;gap:10px;align-items:flex-start;background:#fff;border-radius:12px;padding:12px 14px;margin-top:10px;font-size:15px;font-weight:700;min-height:48px}.agree input{width:24px;height:24px;flex:none;margin-top:1px}
.btn{display:block;width:100%;border:0;border-radius:999px;background:#161616;color:#fff;font-weight:800;height:48px;font-size:15px;margin-top:12px}.btn:disabled{background:#b5b8bd;color:#fff}
.btn.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}
.ok{background:#fff;border-radius:14px;padding:14px;margin-top:8px;font-size:14px}.ok pre{white-space:pre-wrap;font-family:inherit;background:#f7f3ea;border:1px solid #e6dcc4;border-radius:10px;padding:10px;margin-top:8px}
.ord{background:#fff;border-radius:12px;padding:12px;margin-top:10px;font-size:13.5px}.ord .hd{display:flex;justify-content:space-between;gap:8px;font-weight:700}.st{border-radius:10px;padding:1px 9px;font-size:12px;background:#eceef0;font-weight:600;white-space:nowrap}
.st.a{background:#fff1d6;color:#8a5a00}.st.b{background:#e2f4e6;color:#1f6b33}.st.c{background:#eee;color:#666}
.toast{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);background:rgba(22,22,22,.92);color:#fff;font-size:14px;border-radius:12px;padding:10px 16px;z-index:60;opacity:0;pointer-events:none;transition:opacity .2s;max-width:86vw;text-align:center}.toast.on{opacity:1}
</style></head><body>
<header><img class="zoare-cat-logo" src="__LOGO__" alt="ZOARÉ"><div style="display:flex;align-items:center;gap:8px"><div class="who" id="who"></div><button class="hb" id="hord" aria-label="訂單查詢">訂單查詢</button></div></header>
<main id="main"></main>
<div class="bar" id="bar" hidden><div class="sum" id="sum"></div><button class="go" id="go">登記下單</button></div>
<div class="sheet" id="sh"><div class="panel" id="pn"></div></div><div class="toast" id="toast"></div>
<script>
(function(){
var PID0=__PID__, FEES=__FEES__, OA="__OA__";
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var money=function(n){return "NT$"+Number(n).toLocaleString("en-US")};
var T="";try{var u=new URLSearchParams(location.search).get("t")||"";if(u){localStorage.setItem("zo_t",u);var q=new URLSearchParams(location.search);q.delete("t");history.replaceState(null,"",location.pathname+(q.toString()?"?"+q:""))}T=localStorage.getItem("zo_t")||""}catch(e){}
var S={list:[],counts:{},off:0,name:"",login:false,cur:null,qty:{},country:"",cat:""};
var tmr=null;
function toast(m){var t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.h);toast.h=setTimeout(function(){t.classList.remove("on")},2600)}
function now(){return Date.now()+S.off}
function cdText(ms){var s=Math.max(0,Math.floor(ms/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),x=s%60,p=function(n){return String(n).padStart(2,"0")};return (d?d+" 天 ":"")+p(h)+":"+p(m)+":"+p(x)}
function fmt(ms){var d=new Date(ms+8*3600e3),w="日一二三四五六"[d.getUTCDay()],p=function(n){return String(n).padStart(2,"0")};return (d.getUTCMonth()+1)+"/"+d.getUTCDate()+"（"+w+"）"+p(d.getUTCHours())+":"+p(d.getUTCMinutes())}
function tms(s){var t=Date.parse(String(s||"").slice(0,16)+":00+08:00");return isNaN(t)?0:t}
function closed(p){return p.closeMs&&now()>=p.closeMs}
function api(path,opt){return fetch(path,opt).then(function(r){return r.json()})}
function load(){return api("/daigou/api/products?t="+encodeURIComponent(T)+(PID0?"&pid="+PID0:"")).then(function(r){
  S.off=r.now-Date.now();S.list=r.products||[];S.counts=r.counts||{};S.name=r.name||"";S.login=!!r.login;S.one=r.one;
  $("#who").innerHTML=S.login?"<b>"+esc(S.name||"已登入")+"</b>":"<a href=\"#\" id=\"lg\" style=\"color:#fff\">LINE 登入</a>";
  var lg=$("#lg");if(lg)lg.onclick=function(e){e.preventDefault();login()};
})}
function login(){try{if(S.cur)localStorage.setItem("dg_cart",JSON.stringify({pid:S.cur.id,qty:S.qty,amt:S.amt||0}))}catch(e){}location.href="/shop/login?g=DG"+(S.cur?S.cur.id:"")}
function findP(id){for(var i=0;i<S.list.length;i++)if(S.list[i].id===id)return S.list[i];return S.one&&S.one.id===id?S.one:null}
function feeBox(p){return '<div class="fee"><b>費用說明</b><ul>'+((p&&p.fees)||FEES).map(function(x){return "<li>"+esc(x)+"</li>"}).join("")+"</ul></div>"}
function filt(){
  var L=S.list.filter(function(p){return p.kind!=="ship"});if(L.length<2)return "";
  var cs=[];["日本","韓國"].forEach(function(c){if(L.some(function(p){return p.country===c}))cs.push(c)});L.forEach(function(p){if(cs.indexOf(p.country)<0)cs.push(p.country)});
  var inC=L.filter(function(p){return !S.country||p.country===S.country}),ct=[];inC.forEach(function(p){p.cats.forEach(function(c){if(ct.indexOf(c)<0)ct.push(c)})});
  var chip=function(k,v,t,n){return '<button class="chip'+((k==="c"?S.country:S.cat)===v?" on":"")+'" data-k="'+k+'" data-v="'+esc(v)+'">'+esc(t)+(n!=null?" "+n:"")+'</button>'};
  var h='<div class="chips" role="group" aria-label="國家">'+chip("c","","全部",L.length)+cs.map(function(c){return chip("c",c,c,L.filter(function(p){return p.country===c}).length)}).join("")+'</div>';
  if(ct.length>1)h+='<div class="chips" role="group" aria-label="分類">'+chip("t","","全部分類")+ct.map(function(c){return chip("t",c,c,inC.filter(function(p){return p.cats.indexOf(c)>=0}).length)}).join("")+'</div>';
  return h}
function shown(){var sh=S.list.filter(function(p){return p.kind==="ship"}),o=S.list.filter(function(p){return p.kind!=="ship"&&(!S.country||p.country===S.country)&&(!S.cat||p.cats.indexOf(S.cat)>=0)});return sh.concat(o)}
function shipSec(p,off){return '<div class="sec"><h3>輸入應付運費金額</h3><label class="f" style="display:block;font-size:13px;color:#5d6167;margin-top:4px">應付運費（NT$，正整數，例如 185）<input id="amt" type="number" inputmode="numeric" pattern="[0-9]*" min="1" max="'+p.max+'" step="1" placeholder="例：185" value="'+(S.amt||"")+'"'+(off?" disabled":"")+' style="display:block;width:100%;margin-top:6px;border:1px solid #dcdfe3;border-radius:10px;padding:10px 12px;font-size:20px;font-weight:700;min-height:48px;font-family:inherit"></label><div style="font-size:12.5px;color:#5d6167;margin-top:6px">請依官方 LINE '+OA+' 通知的實際金額輸入：收多少運費就是多少台幣，不另加代購費、不做匯率換算。</div></div>'}
function home(){
  S.cur=null;$("#bar").hidden=true;document.title="ZOARÉ 日韓代購";
  var h='<div class="hero"><div class="k">JAPAN · KOREA BUYING SERVICE</div><h1>日韓代購・先登記下單</h1><p>選好商品先登記。每個商品會寫明收的是代購費或商品款；運費到貨秤重後另外通知（二補）。</p></div>'+feeBox()+filt();
  var SH=shown();
  if(!S.list.length)h+='<div class="empty">目前沒有開放登記的商品<br>新品會在 LINE 公告，請稍後再來看看</div>';
  else if(!SH.length)h+='<div class="empty">這個分類目前沒有商品</div>';
  else h+='<div class="grid">'+SH.map(function(p){var cl=closed(p);return '<button class="card" data-id="'+p.id+'"><div class="ph">'+(p.imgs[0]?'<img src="'+esc(p.imgs[0])+'" alt="">':"商品圖準備中")+'<span class="pz'+(cl?" cl":"")+'">'+(p.kind==="ship"?"運費補款":p.state==="tba"?"即將開放":cl?"已結單":"預購")+'</span></div><div class="bd"><div class="bn">'+esc(p.ip)+'</div><div class="nm">'+esc(p.name)+'</div><div class="cd" data-cd="'+p.closeMs+'"></div><div class="pr">'+(p.kind==="ship"?"依通知金額":p.state==="tba"?"價格公布後開放":p.unit?money(p.unit):"價格更新中")+(p.state==="tba"?"":'<small class="pl">'+esc(p.feeName)+'</small>')+'</div></div></button>'}).join("")+"</div>";
  $("#main").innerHTML=h;
  [].forEach.call(document.querySelectorAll(".chip"),function(b){b.onclick=function(){if(b.dataset.k==="c"){S.country=b.dataset.v;S.cat=""}else S.cat=b.dataset.v;home()}});
  [].forEach.call(document.querySelectorAll(".card"),function(c){c.onclick=function(){open(c.dataset.id,true)}});
  tick();
}
function open(id,push){
  var p=findP(id);if(!p){home();return}
  if(S.cur&&S.cur.id!==id){S.qty={};S.amt=0}S.cur=p;if(push)history.pushState({p:id},"","/daigou/p/"+id);window.scrollTo(0,0);document.title=p.name+"｜ZOARÉ 日韓代購";
  var isS=p.kind==="ship",cl=closed(p),tba=p.state==="tba",soon=tba||p.state==="soon"||(p.publishMs&&now()<p.publishMs),cnt=(S.counts[id]||{c:{},tot:0});
  var sl=p.imgs.slice();p.variants.forEach(function(v){if(v.img&&sl.indexOf(v.img)<0)sl.push(v.img)});
  var h=(PID0&&!S.list.length?"":'<button class="back" id="bk">‹ 全部商品</button>')+'<div class="dh"><div class="hero2" id="hero2">'+(sl.length?sl.map(function(x){return '<div class="s"><img src="'+esc(x)+'" alt=""></div>'}).join(""):'<div class="s">商品圖準備中</div>')+'</div><div class="info"><div class="bn">'+esc(p.ip)+'</div><h2>'+esc(p.name)+'</h2><div class="big">'+(isS?'依通知金額<small>運費・不加代購費</small>':(tba?"價格公布後開放":p.unit?money(p.unit):"價格更新中")+(tba?"":'<small>'+esc(p.feeName)+'／件</small>'))+'</div>'
   +'<div class="meta">'+(p.saleAt?'<div><b>開賣日</b>'+fmt(tms(p.saleAt))+'</div>':"")+(p.closeAt?'<div><b>結單日</b>'+fmt(p.closeMs)+'</div>':"")+'</div>'
   +(tba?'<div class="cdb">即將開放：價格公布後開放登記</div>':soon?'<div class="cdb">尚未開放登記，上架時間 '+fmt(p.publishMs)+'</div>':isS?"":'<div class="cdb'+(cl?" cl":"")+'" data-cd="'+p.closeMs+'" data-lead="距離結單 "></div>')+'<div class="modebox">'+esc(p.modeNote)+'</div></div></div>';
  h+=isS?shipSec(p,cl||soon):'<div class="sec"><h3>選擇款式與數量</h3>'+p.variants.map(function(v){var have=(cnt.c[v.i]||0),max=v.limit?Math.max(0,v.limit-have):99;
   return '<div class="vr" data-vr="'+v.i+'"><div class="vm" data-vi="'+v.i+'">'+(v.img?'<div class="vt"><img src="'+esc(v.img)+'" alt="'+esc(v.n)+'" loading="lazy"></div>':"")+'<div><div class="n">'+esc(v.n)+'</div><div class="l">'+(v.limit?"每人限購 "+v.limit+" 件":"")+(have?"　已登記 "+have+" 件":"")+'</div></div></div>'+((cl||soon)?"":(max<=0?'<span class="l">已達限購</span>':'<div class="qty"><button data-v="'+v.i+'" data-d="-1" aria-label="減少">−</button><span id="q'+v.i+'">'+(S.qty[v.i]||0)+'</span><button data-v="'+v.i+'" data-d="1" data-max="'+max+'" aria-label="增加">＋</button></div>'))+'</div>'}).join("")+(p.totalLimit?'<div class="l" style="margin-top:6px;font-size:12px;color:#5d6167">這個商品每人最多 '+p.totalLimit+' 件</div>':"")+"</div>";
  h+='<div class="sec"><h3>注意事項</h3><ul>'+p.rules.map(function(x){return "<li>"+esc(x)+"</li>"}).join("")+"</ul></div>"+feeBox(p);
  $("#main").innerHTML=h;
  var bk=$("#bk");if(bk)bk.onclick=function(){history.back()};
  function showVar(i){var v=p.variants[i];if(!v||!v.img)return;var ix=sl.indexOf(v.img),hr=$("#hero2");if(ix<0||!hr)return;if(hr.scrollTo)hr.scrollTo({left:ix*hr.clientWidth,behavior:"smooth"});else hr.scrollLeft=ix*hr.clientWidth;[].forEach.call(document.querySelectorAll(".vr"),function(r){r.classList.toggle("on",+r.dataset.vr===i)})}
  [].forEach.call(document.querySelectorAll(".vm[data-vi]"),function(e){e.onclick=function(){showVar(+e.dataset.vi)}});
  [].forEach.call(document.querySelectorAll(".qty button"),function(b){b.addEventListener("click",function(){showVar(+b.dataset.v)})});
  [].forEach.call(document.querySelectorAll(".qty button"),function(b){b.onclick=function(){var i=+b.dataset.v,d=+b.dataset.d,m=+(document.querySelector('.qty button[data-d="1"][data-v="'+i+'"]').dataset.max),q=Math.min(m,Math.max(0,(S.qty[i]||0)+d));
    if(d>0&&(S.qty[i]||0)>=m){toast("已達限購數量");return}
    if(p.totalLimit){var tot=0;for(var k in S.qty)tot+=S.qty[k]||0;if(d>0&&tot+(cnt.tot||0)>=p.totalLimit){toast("這個商品每人最多 "+p.totalLimit+" 件");return}}
    S.qty[i]=q;$("#q"+i).textContent=q;bar()}});
  var am=$("#amt");if(am)am.oninput=function(){S.amt=Math.floor(Number(am.value))||0;bar()};
  $("#bar").hidden=!!(cl||soon);bar();tick();
}
function totals(){var p=S.cur,q=0;if(p.kind==="ship"){var a=S.amt||0;return a>=1&&a<=p.max?{q:1,t:a}:{q:0,t:0}}for(var k in S.qty)q+=S.qty[k]||0;return {q:q,t:q*(p.unit||0)}}
function bar(){var t=totals(),sp=S.cur.kind==="ship";$("#sum").innerHTML=t.q?(sp?"":"共 "+t.q+" 件　")+S.cur.feeName+" <b>"+money(t.t)+"</b>":(sp?"請先輸入應付運費金額":"請先選擇款式與數量");$("#go").disabled=!t.q;$("#go").textContent=sp?"前往付款":"登記下單"}
function tick(){clearInterval(tmr);var f=function(){[].forEach.call(document.querySelectorAll("[data-cd]"),function(e){var ms=+e.dataset.cd;if(!ms){e.textContent="";return}var left=ms-now(),lead=e.dataset.lead||"結單倒數 ";
  if(left<=0){e.textContent="已結單";if(e.classList.contains("cdb")&&S.cur&&!document.body.dataset.cl){document.body.dataset.cl=1;open(S.cur.id,false);document.body.dataset.cl=""}}else{e.textContent=lead+cdText(left);if(left<3600e3)e.style.color="#c62828"}})};f();tmr=setInterval(f,1000)}
function sheet(h){$("#pn").innerHTML=h;$("#sh").classList.add("on")}
function shut(){$("#sh").classList.remove("on")}
$("#sh").onclick=function(e){if(e.target.id==="sh")shut()};
// 結帳表單
$("#go").onclick=function(){
  if(!T){if(confirm("要先用 LINE 登入才能登記下單，現在前往登入？"))login();return}
  var f={};try{f=JSON.parse(localStorage.getItem("dg_form")||"{}")}catch(e){}
  var t=totals();
  sheet('<h2>填寫收件資料<button class="x" id="sx" aria-label="關閉">×</button></h2><div class="ok" style="margin-top:0">'+esc(S.cur.name)+"<br>"+(S.cur.kind==="ship"?"運費補款":S.cur.variants.filter(function(v){return S.qty[v.i]}).map(function(v){return esc(v.n)+" ×"+S.qty[v.i]}).join("、"))+'<br><b>'+esc(S.cur.feeName)+' '+money(t.t)+'</b>'+(S.cur.kind==="ship"?"（依官方 LINE 通知金額，不另加代購費）":"（運費到貨秤重後另外通知）")+(S.cur.mode==="self"?'<br><span style="color:#5d6167">只收代購費，商品請自己在官網下單，付款後會收到資源包。</span>':"")+'</div>'
  +'<label class="f">收件人<input id="fn" value="'+esc(f.name||S.name||"")+'" autocomplete="name"></label><label class="f">電話<input id="fp" type="tel" value="'+esc(f.phone||"")+'" autocomplete="tel"></label>'
  +'<label class="f">7-11 取貨門市（店名或店號'+(S.cur.kind==="ship"?"；運費補款可不填":"")+'）<input id="fa" value="'+esc(f.addr||"")+'" placeholder="例：7-11 台北信義門市"></label>'+(S.cur.kind==="ship"?'<label class="f">原訂單編號（建議填寫，方便快速對帳）<input id="fr" value="" placeholder="例：ZD261213L942" maxlength="24" autocapitalize="characters"></label>':"")
  +'<div style="font-size:13px;color:#5d6167;margin-top:10px">付款方式</div><div class="pay"><label class="'+(f.pay==="LINE Pay"?"":"on")+'"><input type="radio" name="pay" value="轉帳" '+(f.pay==="LINE Pay"?"":"checked")+'>銀行轉帳</label><label class="'+(f.pay==="LINE Pay"?"on":"")+'"><input type="radio" name="pay" value="LINE Pay" '+(f.pay==="LINE Pay"?"checked":"")+'>LINE Pay</label></div>'
  +'<label class="f">備註（選填）<textarea id="fm" rows="2"></textarea></label><button class="btn" id="nx">下一步：閱讀注意事項</button>');
  $("#sx").onclick=shut;
  [].forEach.call(document.querySelectorAll(".pay label"),function(l){l.onclick=function(){[].forEach.call(document.querySelectorAll(".pay label"),function(x){x.classList.remove("on")});l.classList.add("on")}});
  $("#nx").onclick=function(){
    var fm={name:$("#fn").value.trim(),phone:$("#fp").value.trim(),addr:$("#fa").value.trim(),note:$("#fm").value.trim(),pay:document.querySelector('input[name=pay]:checked').value,ref:$("#fr")?$("#fr").value.trim():""};
    if(!fm.name||!fm.phone||(!fm.addr&&S.cur.kind!=="ship")){toast(S.cur.kind==="ship"?"請填寫姓名與電話":"請填寫收件人、電話與取貨門市");return}
    try{var sv={};for(var kk in fm)if(kk!=="ref")sv[kk]=fm[kk];localStorage.setItem("dg_form",JSON.stringify(sv))}catch(e){}
    rulesModal(fm)};
};
// 下單前注意事項視窗：勾選同意才能送出
function rulesModal(fm){
  var p=S.cur;
  sheet('<h2>下單前請先閱讀<button class="x" id="sx" aria-label="關閉">×</button></h2><div class="rules"><h4>商品注意事項</h4><ul>'+p.rules.map(function(x){return "<li>"+esc(x)+"</li>"}).join("")+'</ul><h4>費用說明</h4><ul>'+(p.fees||FEES).map(function(x){return "<li>"+esc(x)+"</li>"}).join("")+'</ul></div>'
  +'<label class="agree"><input type="checkbox" id="ag"><span>我已閱讀並同意以上注意事項</span></label><button class="btn" id="sub" disabled>同意並送出訂單</button><button class="btn ghost" id="rb">返回修改</button>');
  $("#sx").onclick=shut;$("#rb").onclick=function(){$("#go").onclick()};
  $("#ag").onchange=function(){$("#sub").disabled=!this.checked};
  $("#sub").onclick=function(){
    var b=this;b.disabled=true;b.textContent="送出中…";
    var items=[];for(var k in S.qty)if(S.qty[k]>0)items.push({v:+k,q:S.qty[k]});
    api("/daigou/api/order",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({t:T,pid:p.id,items:items,amount:S.amt||0,form:fm,agree:$("#ag").checked,rv:p.rv})}).then(function(r){
      if(!r.ok){b.disabled=false;b.textContent="同意並送出訂單";if(r.login){login();return}toast(r.error||"送出失敗");if(r.reload)load().then(function(){open(p.id,false);shut()});return}
      S.qty={};S.amt=0;try{localStorage.removeItem("dg_cart")}catch(e){}
      sheet('<h2>登記完成 ✅<button class="x" id="sx" aria-label="關閉">×</button></h2><div class="ok">訂單編號 <b>'+esc(r.id)+'</b><br>'+(r.feeName==="運費"?"":r.qty+' 件　')+esc(r.feeName)+' <b>'+money(r.total)+'</b><br><span style="color:#5d6167">'+esc(r.after)+'</span>'+(r.bank?'<pre>'+(r.pay==="LINE Pay"?"💚 LINE Pay 付款資料":"🏦 轉帳資料")+"\n"+esc(r.bank)+"</pre>":"")+'<p style="margin-top:8px"><b>'+esc(r.how)+'</b>，系統會自動幫您對帳。</p></div><a class="btn" style="text-align:center;line-height:48px;text-decoration:none" href="https://line.me/R/oaMessage/'+OA+'/">回 LINE 傳後五碼和截圖</a><button class="btn ghost" id="sd">看我的訂單</button>');
      $("#sx").onclick=function(){shut();load().then(function(){open(p.id,false)})};$("#sd").onclick=orders;
    }).catch(function(){b.disabled=false;b.textContent="同意並送出訂單";toast("網路不穩，請再試一次")})};
}
function orders(){
  if(!T){login();return}
  api("/daigou/api/orders?t="+encodeURIComponent(T)).then(function(r){
    if(!r.ok){toast(r.error||"請先登入");return}
    var cls=function(s){return /已付款|已採購|已出貨/.test(s)?"b":/取消|退款/.test(s)?"c":"a"};
    sheet('<h2>我的代購訂單<button class="x" id="sx" aria-label="關閉">×</button></h2>'+(r.orders.length?r.orders.map(function(o){return '<div class="ord"><div class="hd"><span>'+esc(o.id)+'</span><span class="st '+cls(o.status)+'">'+esc(o.status)+'</span></div><div>'+esc(o.pname)+'</div><div style="color:#5d6167;font-size:12.5px">'+esc(o.at)+'｜'+esc(o.pay)+'</div><div style="margin-top:4px">'+o.lines.map(function(l){return esc(l.n)+" ×"+l.q}).join("、")+'</div><div style="margin-top:4px"><b>'+esc(o.feeName||"代購費")+' '+money(o.total)+'</b>'+(o.paid5?"　後五碼 "+esc(o.paid5):"")+(o.track?"　物流單號 "+esc(o.track):"")+'</div></div>'}).join(""):'<div class="empty">還沒有代購訂單</div>'));
    $("#sx").onclick=shut})}
$("#hord").onclick=orders;
window.onpopstate=function(e){shut();var m=location.pathname.match(/\/daigou\/p\/(\w+)/);if(m&&findP(m[1].toUpperCase()))open(m[1].toUpperCase(),false);else{PID0="";home()}};
load().then(function(){
  if(PID0&&findP(PID0)){open(PID0,false);
    try{var c=JSON.parse(localStorage.getItem("dg_cart")||"null");if(c&&c.pid===PID0&&T){S.qty=c.qty||{};S.amt=c.amt||0;localStorage.removeItem("dg_cart");open(PID0,false)}}catch(e){}}
  else if(PID0){$("#main").innerHTML='<div class="empty">找不到這個商品，或已下架<br><br><a href="/daigou">看全部商品</a></div>'}
  else home();
}).catch(function(){$("#main").innerHTML='<div class="empty">載入失敗，請重新整理</div>'});
})();
</script>__MOTION__</body></html>`;

// ---------- 後台頁 ----------
function adminPage() { return ADMIN.replace("__LOGO__", brandLogoDark).replace("__MOTION__", brandMotion); }
const ADMIN = String.raw`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>ZOARÉ 代購後台</title><meta name="robots" content="noindex">
<style>
:root{--bg:#eceef0;--ink:#161616;--sub:#5d6167;--line:#dcdfe3;--red:#9e1b1b;--green:#1f6b33}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}[hidden]{display:none!important}
body{font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;background:var(--bg);color:var(--ink);line-height:1.5;padding-bottom:40px}
header{position:sticky;top:0;z-index:5;background:#161616;color:#fff;padding:10px 16px;display:flex;align-items:center;gap:10px}header .zoare-cat-logo{width:auto!important;height:32px!important}header small{color:#c9ccd0;font-size:13px}
.tabs{display:flex;gap:6px;padding:10px 12px;background:#fff;border-bottom:1px solid var(--line);overflow-x:auto}.tab{flex:none;border:1px solid var(--line);background:#fff;border-radius:18px;padding:0 16px;height:44px;font-size:14px;color:#222}.tab.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.wrap{max-width:900px;margin:0 auto;padding:12px}
.card{background:#fff;border-radius:12px;padding:12px;margin-top:10px;font-size:14px}.card .hd{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}.card h3{font-size:15px}
.badge{font-size:11px;border-radius:10px;padding:1px 9px;background:#eceef0;font-weight:700;white-space:nowrap}.badge.open{background:#e2f4e6;color:var(--green)}.badge.soon{background:#e3effc;color:#1d4f8f}.badge.closed,.badge.off{background:#eee;color:#666}
.sub{font-size:12.5px;color:var(--sub)}
button.b,a.b{display:inline-block;border:0;border-radius:10px;background:var(--ink);color:#fff;height:44px;padding:0 16px;font-size:14px;font-weight:700;text-decoration:none;line-height:44px;cursor:pointer}button.b.g,a.b.g{background:#fff;color:var(--ink);border:1px solid var(--line)}button.b.d{background:var(--red)}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.sheet{position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.5);display:none}.sheet.on{display:block}.panel{position:absolute;left:50%;transform:translateX(-50%);top:0;bottom:0;width:min(640px,100%);overflow:auto;background:var(--bg);padding:14px 14px 60px}
.panel h2{font-size:18px;display:flex;justify-content:space-between;align-items:center}.x{border:0;background:none;font-size:28px;width:44px;height:44px}
label.f{display:block;font-size:13px;color:var(--sub);margin-top:10px}label.f input,label.f textarea,label.f select,.inp{display:block;width:100%;margin-top:4px;border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:16px;background:#fff;color:var(--ink);font-family:inherit;min-height:44px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.vrow{display:grid;grid-template-columns:1fr 90px 44px;gap:6px;margin-top:6px}.vimg{display:flex;gap:8px;align-items:center;margin-top:4px;padding:6px;background:#fff;border-radius:10px;flex-wrap:wrap}.vimg .vp{width:56px;height:56px;border-radius:8px;background:#f2f3f4;object-fit:cover;flex:none;display:flex;align-items:center;justify-content:center;font-size:11px;color:#9a9da3;text-align:center}.vimg .vu{flex:1;min-width:140px;margin-top:0}.vimg .vf{max-width:130px;font-size:12px;margin-top:0;padding:6px}.vimg .b{padding:0 10px}.thumbs{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.thumbs div{position:relative}.thumbs img{width:76px;height:76px;object-fit:cover;border-radius:8px;background:#fff}.thumbs button{position:absolute;right:-6px;top:-6px;width:28px;height:28px;border-radius:50%;border:0;background:#161616;color:#fff}
.stat{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.stat span{background:#f4f5f6;border-radius:8px;padding:2px 10px;font-size:12.5px}
.toast{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);background:rgba(22,22,22,.92);color:#fff;border-radius:12px;padding:10px 16px;z-index:60;opacity:0;pointer-events:none;transition:opacity .2s}.toast.on{opacity:1}
pre{white-space:pre-wrap;font-family:inherit}
</style></head><body>
<header><img class="zoare-cat-logo" src="__LOGO__" alt="ZOARÉ"><small>代購後台</small></header>
<div class="tabs"><button class="tab on" data-t="p">商品</button><button class="tab" data-t="o">訂單</button><button class="tab" data-t="r">匯率</button></div>
<div class="wrap" id="v"></div><div class="sheet" id="sh"><div class="panel" id="pn"></div></div><div class="toast" id="toast"></div>
<script>
(function(){
var $=function(s){return document.querySelector(s)};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
var T=new URLSearchParams(location.search).get("t")||"";if(T){try{localStorage.setItem("dg_admin_t",T)}catch(e){}history.replaceState(null,"",location.pathname)}else{try{T=localStorage.getItem("dg_admin_t")||""}catch(e){}}
var D=null,tab="p",fo="";
function toast(m){var t=$("#toast");t.textContent=m;t.classList.add("on");clearTimeout(toast.h);toast.h=setTimeout(function(){t.classList.remove("on")},2400)}
function api(op,body){return fetch("/daigou/admin/api/"+op,{method:body?"POST":"GET",headers:{"x-admin":T,"content-type":"application/json"},body:body?JSON.stringify(body):undefined}).then(function(r){return r.json()})}
function money(n){return "NT$"+Number(n).toLocaleString("en-US")}
function fmt(s){return s?String(s).replace("T"," ").slice(5,16):"—"}
var SN={open:"登記中",soon:"待上架",closed:"已結單",off:"已下架",tba:"即將開放"};
function load(){return api("data").then(function(r){if(!r.ok){$("#v").innerHTML='<div class="card">'+esc(r.error||"載入失敗")+"<br>請在 LINE 傳「代購後台」取得連結。</div>";return}D=r;render()}).catch(function(){$("#v").innerHTML='<div class="card">代購後台暫時打不開，請等一下再試。<div class="row"><button class="b" onclick="load()">再試一次</button></div></div>'})}
function render(){[].forEach.call(document.querySelectorAll(".tab"),function(b){b.classList.toggle("on",b.dataset.t===tab)});
  if(tab==="p")prods();else if(tab==="o")ords();else rts()}
[].forEach.call(document.querySelectorAll(".tab"),function(b){b.onclick=function(){tab=b.dataset.t;render()}});
function stats(pid){var m={};D.orders.forEach(function(o){if(o.pid!==pid||/取消|退款/.test(o.status))return;o.lines.forEach(function(l){m[l.vn]=(m[l.vn]||0)+l.q})});return m}
function prods(){
  var h='<div class="row" style="margin-top:0"><button class="b" id="np">＋ 新增商品</button></div>';
  h+=D.products.map(function(p){var st=stats(p.id),n=D.orders.filter(function(o){return o.pid===p.id}).length,link=D.base+"/daigou/p/"+p.id;
   return '<div class="card"><div class="hd"><h3>'+esc(p.name)+'</h3><span class="badge '+p.state+'">'+SN[p.state]+'</span></div><div class="sub">'+esc(p.ip)+'｜'+(p.cur==="KRW"?"₩":"¥")+Number(p.price).toLocaleString()+' → '+(p.unit?money(p.unit):"（沒有匯率）")+'｜'+p.variants.length+' 款｜'+(p.mode==="self"?"客人自己下單":"我們代買")+'｜'+esc(p.country)+'・'+esc((p.cats||[]).join("、"))+'</div><div class="sub">上架 '+fmt(p.publishAt)+'｜結單 '+fmt(p.closeAt)+'｜開賣 '+fmt(p.saleAt)+'｜'+n+' 張訂單</div>'
   +'<div class="stat">'+Object.keys(st).map(function(k){return "<span>"+esc(k)+" ×"+st[k]+"</span>"}).join("")+'</div><div class="sub" style="margin-top:6px;word-break:break-all">單品連結：'+esc(link)+'</div>'
   +'<div class="row"><button class="b g" data-c="'+p.id+'">複製連結</button><button class="b" data-e="'+p.id+'">編輯</button><a class="b g" href="/daigou/admin/api/export?t='+encodeURIComponent(T)+'&pid='+p.id+'">匯出名單</a><a class="b g" target="_blank" href="/daigou/p/'+p.id+'">預覽</a></div></div>'}).join("");
  $("#v").innerHTML=h;$("#np").onclick=function(){edit(null)};
  [].forEach.call(document.querySelectorAll("[data-e]"),function(b){b.onclick=function(){edit(D.products.filter(function(p){return p.id===b.dataset.e})[0])}});
  [].forEach.call(document.querySelectorAll("[data-c]"),function(b){b.onclick=function(){var l=D.base+"/daigou/p/"+b.dataset.c;(navigator.clipboard?navigator.clipboard.writeText(l):Promise.reject()).then(function(){toast("已複製連結")},function(){prompt("複製這個連結",l)})}})}
function hasLim(f){return f.totalLimit>0||f.variants.some(function(v){return v.limit>0})}
function curMode(f){return f.mode==="self"||f.mode==="buy"?f.mode:(hasLim(f)?"self":"buy")}
function rulesTpl(f){
  function md(s){if(!s)return "";var d=new Date(s.slice(0,16)+":00+08:00"),x=new Date(d.getTime()+8*3600e3),w="日一二三四五六"[x.getUTCDay()],p=function(n){return String(n).padStart(2,"0")};return (x.getUTCMonth()+1)+"/"+x.getUTCDate()+"（"+w+"）"+p(x.getUTCHours())+":"+p(x.getUTCMinutes())}
  var L=[],vs=f.variants.filter(function(v){return v.name}),self=curMode(f)==="self";
  if(f.saleAt)L.push("開賣日："+md(f.saleAt)+"。");if(self){L.push("這裡只收「代購費」，不含商品款：商品請您在開賣時自己到官方網站下單。");L.push("付款、對帳完成後，官方 LINE 會自動傳「資源包」給您（含下單網址、開賣時間、限購與轉運地址說明）。")}else L.push("這是代購登記：結單前先登記並付商品款，開賣時由我們代為搶購。");if(f.closeAt)L.push("結單日："+md(f.closeAt)+"，時間到會自動關閉登記。");
  var lim=vs.filter(function(v){return v.limit>0});
  if(f.totalLimit>0)L.push("限購："+(lim.length&&lim.length===vs.length&&lim.every(function(v){return v.limit===lim[0].limit})?"每款每人 "+lim[0].limit+" 件，":"")+"整個商品每人最多 "+f.totalLimit+" 件。");else if(lim.length&&lim.length===vs.length&&lim.every(function(v){return v.limit===lim[0].limit}))L.push("限購：每款每人限購 "+lim[0].limit+" 件。");else if(lim.length)L.push("限購："+lim.map(function(v){return v.name+"每人限 "+v.limit+" 件"}).join("、")+"。");
  if(self){L.push("運費：國際運費、賣貨便運費到貨秤重後另外通知（二補）。");L.push("沒搶到：開賣時沒搶到，已付的代購費全額退款，我們會在 LINE 通知並退回。")}else{L.push("沒搶到：已付款項全額退款。");L.push("買到後：不退不換，請確認款式與數量再送出。")}L.push("出貨時間："+(f.ship||"商品到貨、秤重並收齊運費後，以 7-11 賣貨便寄出，會在 LINE 通知。"));L.push("請於結單前完成付款，並回 LINE 傳後五碼與轉帳截圖。");return L.join("\n")}
function edit(p){
  var f=p?JSON.parse(JSON.stringify(p)):{id:"",name:"",ip:"",cur:"JPY",price:"",imgs:[],variants:[{name:"",limit:0}],totalLimit:0,saleAt:"",publishAt:"",closeAt:"",ship:"",src:"",rules:"",pack:"",mode:"",country:"",cats:[],tba:false,off:false};
  if(p)f._manual=true;f.cats=(f.cats||[]).join("、");
  function paint(){
   $("#pn").innerHTML='<h2>'+(p?"編輯商品":"新增商品")+'<button class="x" id="sx">×</button></h2>'
   +'<label class="f">商品名稱<input id="e_name" value="'+esc(f.name)+'"></label><div class="two"><label class="f">IP／分類<input id="e_ip" value="'+esc(f.ip)+'" placeholder="例：吉伊卡哇"></label><label class="f">幣別<select id="e_cur"><option value="JPY"'+(f.cur==="JPY"?" selected":"")+'>日圓 JPY</option><option value="KRW"'+(f.cur==="KRW"?" selected":"")+'>韓元 KRW</option></select></label></div>'
   +'<label class="f">原幣單價（每件）<input id="e_price" type="number" inputmode="decimal" value="'+esc(f.price)+'"></label><div class="sub" id="e_calc"></div>'
   +'<label class="f">下單方式<select id="e_mode"><option value="self"'+(curMode(f)==="self"?" selected":"")+'>客人自己下單（只收代購費，付款後傳資源包）</option><option value="buy"'+(curMode(f)==="buy"?" selected":"")+'>我們代買（收商品全款，不傳資源包）</option></select></label><div class="sub">有填限購時預設「客人自己下單」，可手動改。</div>'
   +'<div class="two"><label class="f">國家<select id="e_country"><option value="日本"'+((f.country||(f.cur==="KRW"?"韓國":"日本"))==="日本"?" selected":"")+'>日本</option><option value="韓國"'+((f.country||(f.cur==="KRW"?"韓國":"日本"))==="韓國"?" selected":"")+'>韓國</option></select></label><label class="f">分類（IP／類型，可填多個，用「、」分開）<input id="e_cats" list="e_catl" value="'+esc(f.cats)+'" placeholder="例：吉伊卡哇、9090"><datalist id="e_catl">'+(function(){var a=[];D.products.forEach(function(x){(x.cats||[]).forEach(function(c){if(a.indexOf(c)<0)a.push(c)})});["吉伊卡哇","9090","三麗鷗","史努比","寶可夢","韓服","其他"].forEach(function(c){if(a.indexOf(c)<0)a.push(c)});return a.map(function(c){return '<option value="'+esc(c)+'">'}).join("")})()+'</datalist></label></div>'
   +'<label class="f">圖片（第一張是封面，也是 LINE 分享預覽圖）<input id="e_file" type="file" accept="image/*" multiple></label><div class="thumbs">'+f.imgs.map(function(u,i){return '<div><img src="'+esc(u)+'"><button data-x="'+i+'">×</button></div>'}).join("")+'</div>'
   +'<label class="f">或貼圖片網址<input id="e_url" placeholder="https://… 貼上後按 Enter"></label>'
   +'<label class="f" style="margin-top:14px">規格（款式）、限購（0＝不限）與規格圖（選填，客人選規格時會顯示）</label>'+f.variants.map(function(v,i){return '<div class="vrow"><input class="inp" data-vn="'+i+'" value="'+esc(v.name)+'" placeholder="款式名稱"><input class="inp" data-vl="'+i+'" type="number" min="0" value="'+v.limit+'" aria-label="限購"><button class="b g" data-vd="'+i+'" style="padding:0">✕</button></div><div class="vimg">'+(v.img?'<img class="vp" src="'+esc(v.img)+'" alt="規格圖預覽">':'<div class="vp">沒有規格圖</div>')+'<input class="inp vf" type="file" accept="image/*" data-vf="'+i+'" aria-label="上傳規格圖"><input class="inp vu" data-vu="'+i+'" value="'+esc(v.img||"")+'" placeholder="規格圖網址（可留空），貼上後按 Enter">'+(v.img?'<button class="b g" data-vc="'+i+'">清除圖</button>':'')+'</div>'}).join("")
   +'<div class="row"><button class="b g" id="va">＋ 新增規格</button><button class="b g" id="v7">快速建立 N 款…</button></div>'
   +'<label class="f">每人整個商品總限購（0＝不限）<input id="e_tl" type="number" min="0" value="'+f.totalLimit+'"></label>'
   +'<div class="two"><label class="f">開賣日（官方開賣）<input id="e_sale" type="datetime-local" value="'+esc(f.saleAt)+'"></label><label class="f">上架時間（到了才開放登記）<input id="e_pub" type="datetime-local" value="'+esc(f.publishAt)+'"></label></div>'
   +'<label class="f">結單日（時間到自動關閉，留空＝不自動結單）<input id="e_close" type="datetime-local" value="'+esc(f.closeAt)+'"></label>'
   +'<label class="f">出貨時間說明（留空用預設）<input id="e_ship" value="'+esc(f.ship)+'"></label>'
   +'<label class="f">注意事項（客人下單前會跳視窗，每行一條）<textarea id="e_rules" rows="9">'+esc(f.rules)+'</textarea></label><div class="row"><button class="b g" id="tpl">用目前欄位重新產生範本</button></div>'
   +'<label class="f">資源包內容（「客人自己下單」才會用：付款對帳完成後，官方 LINE 自動傳給客人；可放文字和連結）<textarea id="e_pack" rows="9">'+esc(f.pack||"")+'</textarea></label>'
   +'<label class="f">來源網址（只有你看得到）<input id="e_src" value="'+esc(f.src)+'"></label>'
   +'<label class="f" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="e_tba" style="width:24px;height:24px;margin:0"'+(f.tba?" checked":"")+'> 即將開放（價格公布後開放；客人看得到但不能下單，價格可先留空）</label>'
   +'<label class="f" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="e_off" style="width:24px;height:24px;margin:0"'+(f.off?" checked":"")+'> 下架（客人看不到）</label>'
   +'<div class="row"><button class="b" id="save">儲存</button>'+(p?'<button class="b d" id="del">刪除</button>':"")+'</div>';
   $("#sx").onclick=function(){$("#sh").classList.remove("on")};
   function calc(){var r=D.rates[f.cur]||{v:0},pr=Number($("#e_price").value)||0;var sf=curMode(f)==="self",u=sf?Math.round(pr*r.v*0.15*1.03+1e-9):Math.ceil(pr*r.v*1.03*1.15-1e-9);$("#e_calc").textContent=r.v?("目前匯率 "+r.v+"（"+r.src+"）→ 客人看到"+(sf?"代購費 ":"商品款 ")+money(u)+" ／件"):"這個幣別還沒有匯率，請到「匯率」頁設定"}
   $("#e_price").oninput=calc;$("#e_cur").onchange=function(){f.cur=this.value;calc()};
   function autoMode(){if(!f._manual){f.mode=hasLim(f)?"self":"buy";$("#e_mode").value=f.mode}calc()}
   $("#e_mode").onchange=function(){f._manual=true;f.mode=this.value;calc()};
   $("#e_tl").oninput=function(){f.totalLimit=Math.max(0,Math.floor(+this.value||0));autoMode()};
   calc();
   [].forEach.call(document.querySelectorAll("[data-vn]"),function(e){e.oninput=function(){f.variants[+e.dataset.vn].name=e.value}});
   [].forEach.call(document.querySelectorAll("[data-vl]"),function(e){e.oninput=function(){f.variants[+e.dataset.vl].limit=Math.max(0,Math.floor(+e.value||0));autoMode()}});
   [].forEach.call(document.querySelectorAll("[data-vd]"),function(e){e.onclick=function(){sync();f.variants.splice(+e.dataset.vd,1);if(!f.variants.length)f.variants.push({name:"",limit:0});paint()}});
   [].forEach.call(document.querySelectorAll("[data-x]"),function(e){e.onclick=function(){sync();f.imgs.splice(+e.dataset.x,1);paint()}});
   [].forEach.call(document.querySelectorAll("[data-vf]"),function(e){e.onchange=function(){var i=+e.dataset.vf,file=e.files&&e.files[0];if(!file)return;sync();shrink(file).then(function(d){return api("img",{data:d})}).then(function(r){if(r.ok){f.variants[i].img=r.url;paint()}else toast(r.error||"上傳失敗")}).catch(function(){toast("圖片讀取失敗")})}});
   [].forEach.call(document.querySelectorAll("[data-vu]"),function(e){e.onkeydown=function(ev){if(ev.key!=="Enter")return;var u=e.value.trim(),i=+e.dataset.vu;if(!u){sync();delete f.variants[i].img;paint();return}if(!/^(https?:\/\/|\/daigou\/img\/)/.test(u)){toast("圖片網址要以 https:// 開頭");return}sync();f.variants[i].img=u;paint()}});
   [].forEach.call(document.querySelectorAll("[data-vc]"),function(e){e.onclick=function(){sync();delete f.variants[+e.dataset.vc].img;paint()}});
   $("#va").onclick=function(){sync();f.variants.push({name:"",limit:0});paint()};
   $("#v7").onclick=function(){var n=+prompt("要建立幾款？（會產生「第 1 款…第 N 款」，建立後可改名）","7");if(!n)return;sync();var lm=+prompt("每款每人限購幾件？（0＝不限）","1")||0;var ov=f.variants;f.variants=[];for(var i=1;i<=n&&i<=60;i++){var nv={name:"第 "+i+" 款",limit:lm};if(ov[i-1]&&ov[i-1].img)nv.img=ov[i-1].img;f.variants.push(nv)}paint()};
   $("#e_url").onkeydown=function(e){if(e.key==="Enter"&&this.value.trim()){sync();f.imgs.push(this.value.trim());paint()}};
   $("#e_sale").onchange=function(){var v=this.value,c=$("#e_close");if(!v||!c)return;var d=new Date(v.slice(0,10)+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-1);var auto=d.toISOString().slice(0,10)+"T23:59";if(!c.value||c.value===f._autoClose){c.value=auto;f.closeAt=auto}f._autoClose=auto;toast("已帶入結單日："+auto.replace("T"," ")+"（可再修改）")};
   $("#e_file").onchange=function(){sync();var fs=[].slice.call(this.files),n=0;fs.forEach(function(file){shrink(file).then(function(d){return api("img",{data:d})}).then(function(r){if(r.ok)f.imgs.push(r.url);else toast(r.error||"上傳失敗");if(++n===fs.length)paint()})})};
   $("#tpl").onclick=function(){sync();f.rules=rulesTpl(f);paint()};
   $("#save").onclick=function(){sync();if(!f.rules)f.rules=rulesTpl(f);api("product",f).then(function(r){if(!r.ok){toast(r.error||"儲存失敗");return}toast("已儲存");$("#sh").classList.remove("on");load()})};
   var dl=$("#del");if(dl)dl.onclick=function(){if(confirm("確定刪除「"+f.name+"」？（已有訂單的商品只會改成下架）"))api("delete",{id:f.id}).then(function(r){toast(r.msg||r.error);$("#sh").classList.remove("on");load()})};
  }
  function sync(){f.name=$("#e_name").value;f.ip=$("#e_ip").value;f.cur=$("#e_cur").value;f.price=$("#e_price").value;f.totalLimit=Math.max(0,Math.floor(+$("#e_tl").value||0));f.saleAt=$("#e_sale").value;f.publishAt=$("#e_pub").value;f.closeAt=$("#e_close").value;f.ship=$("#e_ship").value;f.rules=$("#e_rules").value;f.pack=$("#e_pack").value;f.mode=$("#e_mode").value;f.country=$("#e_country").value;f.cats=$("#e_cats").value;f.tba=$("#e_tba").checked;f.src=$("#e_src").value;f.off=$("#e_off").checked}
  paint();$("#sh").classList.add("on");$("#pn").scrollTop=0}
function shrink(file){return new Promise(function(res,rej){var im=new Image(),u=URL.createObjectURL(file);im.onload=function(){var m=1100,s=Math.min(1,m/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL("image/jpeg",.85))};im.onerror=rej;im.src=u})}
function ords(){
  var pl=D.products,list=D.orders.filter(function(o){return !fo||o.pid===fo});
  var h='<div class="card"><label class="f" style="margin-top:0">商品<select class="inp" id="fo"><option value="">全部商品</option>'+pl.map(function(p){return '<option value="'+p.id+'"'+(fo===p.id?" selected":"")+'>'+esc(p.name)+'</option>'}).join("")+'</select></label><div class="row"><a class="b g" href="/daigou/admin/api/export?t='+encodeURIComponent(T)+'&pid='+fo+'">匯出名單（CSV）</a></div></div>';
  h+=list.length?list.map(function(o){return '<div class="card" data-o="'+o.id+'" data-m="'+(o.mode||"buy")+'"><div class="hd"><h3>'+esc(o.id)+'</h3><span class="badge">'+esc(o.status)+'</span></div><div class="sub">'+esc(o.at)+'｜'+esc(o.lineName)+'｜'+esc(o.form.pay)+(o.paid5?'｜後五碼 '+esc(o.paid5):"")+'</div><div style="margin-top:4px">'+esc(o.pname)+'<br>'+o.lines.map(function(l){return esc(l.vn)+" ×"+l.q}).join("、")+'</div><div style="margin-top:4px"><b>'+esc(o.feeName||"代購費")+' '+money(o.total)+'</b>'+(o.mode==="self"?(o.packSent?'　<span class="sub">資源包已傳 '+esc(o.packSent)+'</span>':'　<span class="sub">資源包尚未傳</span>'):"")+'　<span class="sub">'+esc(o.form.name)+' '+esc(o.form.phone)+'｜'+esc(o.form.addr)+(o.form.note?'｜備註：'+esc(o.form.note):"")+'</span></div>'
   +'<div class="two" style="margin-top:8px"><select class="inp" data-s>'+D.statuses.map(function(s){return '<option'+(s===o.status?" selected":"")+'>'+s+'</option>'}).join("")+'</select><input class="inp" data-tr placeholder="物流單號" value="'+esc(o.track||"")+'"></div><input class="inp" data-fee placeholder="運費說明（選「已到貨-待收運費」並通知時，會傳給客人）" value="'+esc(o.fee||"")+'"><input class="inp" data-memo placeholder="內部備註" value="'+esc(o.memo||"")+'">'
   +'<div class="row"><button class="b" data-sv="'+o.id+'">儲存</button><button class="b g" data-sn="'+o.id+'">儲存並通知客人</button></div></div>'}).join(""):'<div class="card">還沒有訂單</div>';
  $("#v").innerHTML=h;$("#fo").onchange=function(){fo=this.value;ords()};
  function save(id,notify){var c=document.querySelector('[data-o="'+id+'"]');if(notify&&!confirm("會用 LINE 傳訊息給這位客人"+(c.dataset.m==="self"&&c.querySelector("[data-s]").value==="已付款"?"（已付款會一併傳資源包）":"")+"，確定？"))return;api("order",{id:id,status:c.querySelector("[data-s]").value,track:c.querySelector("[data-tr]").value,fee:c.querySelector("[data-fee]").value,memo:c.querySelector("[data-memo]").value,notify:notify}).then(function(r){toast(r.ok?(r.sent?"已儲存並通知":"已儲存"):r.error);if(r.ok)load()})}
  [].forEach.call(document.querySelectorAll("[data-sv]"),function(b){b.onclick=function(){save(b.dataset.sv,false)}});[].forEach.call(document.querySelectorAll("[data-sn]"),function(b){b.onclick=function(){save(b.dataset.sn,true)}})}
function rts(){var R=D.rates;
  $("#v").innerHTML='<div class="card"><h3>台銀現金賣出匯率</h3><div class="sub">「我們代買」商品款＝原幣 × 匯率 × 1.03 × 1.15，無條件進位；「客人自己下單」代購費＝原幣 × 匯率 × 0.15 × 1.03，四捨五入到元。每天自動抓一次台銀牌告；也可以手動覆蓋（填 0 或留空＝用自動）。</div>'
  +'<div class="two"><label class="f">日圓 JPY（目前 '+R.JPY.v+'，'+esc(R.JPY.src||"無")+'）<input class="inp" id="r_j" type="number" step="0.0001" value="'+(R.manual.JPY||"")+'" placeholder="自動"></label><label class="f">韓元 KRW（目前 '+R.KRW.v+'，'+esc(R.KRW.src||"無")+'）<input class="inp" id="r_k" type="number" step="0.00001" value="'+(R.manual.KRW||"")+'" placeholder="自動"></label></div>'
  +'<div class="sub" style="margin-top:8px">最近自動更新：'+esc(R.at||"尚未成功")+(R.err?"（失敗："+esc(R.err)+"）":"")+'</div><div class="row"><button class="b" id="rs">儲存手動匯率</button><button class="b g" id="rr">立即向台銀更新</button></div></div>';
  $("#rs").onclick=function(){api("rates",{manual:{JPY:$("#r_j").value,KRW:$("#r_k").value}}).then(function(){toast("已儲存");load()})};
  $("#rr").onclick=function(){api("rates",{refresh:true}).then(function(r){toast(r.rates&&r.rates.err?"台銀沒抓到："+r.rates.err:"已更新");load()})}}
load();
})();
</script>__MOTION__</body></html>`;
