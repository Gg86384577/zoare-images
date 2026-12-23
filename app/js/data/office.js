// 調度台 — 後台：客人的訂單、收款、叫貨、寄貨、客人名單、營業額、收款資料
// 跟原本的商家後台（/admin）是同一份訂單、同一套指令：在這裡按一個按鈕，跟在舊的後台按、在 LINE 傳指令做的事一模一樣。
// 這個檔案管三件事：一張單輪到誰、按鈕要送出哪個指令、送出去和拿回來。畫面在 js/console/office*.js。
// 資料的樣子就是 /admin/api/data 給的那樣；正式從 js/live/office.js 拿，示範從 office-demo.js 拿。

import { LIVE } from "../config.js";
import { createStore } from "../core/store.js";
import { poolLabels } from "./rules.js";

const HOUR = 3600000, DAY = 24 * HOUR;
export const UNPAID = ["待付款", "已回報匯款", "待確認"];
export const PLATS = [["all", "全部"], ["jp", "批發"], ["women", "女裝"], ["daigou", "代購"]];
export const platName = (id) => (PLATS.find((p) => p[0] === id) || PLATS[1])[1];
/** 會員等級：後台的代號 → 名字 */
export const TIERS = [["none", "非會員"], ["member", "一般會員"], ["vip", "VIP"]];

/** 後台給的時間「2026-12-23 14:05」是台灣時間 → 毫秒；看不懂回 0 */
export function ms(t) {
  const m = /^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d))?/.exec(String(t || ""));
  return (m && Date.parse(`${m[1]}T${m[2] || "00:00"}:00+08:00`)) || 0;
}

/* ------------------------------------------------------------------ 一張單輪到誰 */

/** 代購的補運費單（沒有東西要寄） */
export const isFee = (o) => o.plat === "daigou" && o.dg?.mode === "ship";
/** 不用湊單的：女裝、跳樓大拍賣，付款後直接調貨 */
export const isDirect = (g) => /^韓系女裝/.test(g.m) || /^跳樓大拍賣/.test(g.m);
/** 一組的名字。少量叫貨是單一款自己湊一組，伺服器寫成「少量・品名」，畫面上「少量」另外用小標 */
export const poolName = (m) => String(m || "").replace(/^少量・/, "");
/** 客人在 app 上看到的代號（「MO1」）：客人問哪一組什麼時候滿，才對得起來。示範的本來就是代號，不用再寫 */
export const codesOf = (list) => { const names = poolLabels(list.map((p) => p.code).filter(Boolean)); return new Map(list.filter((p) => p.code).map((p) => [p.m, names.get(p.code).replace(/^湊單組\s*/, "")])); };
/** 補運費單對的是哪一張 */
export const refOf = (o) => o.dg?.ref || /原訂單 (Z[OWD]\w{6,14})/.exec(o.situation || "")?.[1] || "";

/**
 * 一張單現在在哪一步。who：me 等你做｜them 在等客人或廠商｜done 寄出了｜off 取消、退款
 * 排的順序就是畫面上的順序：先收錢、退錢，再寄貨、買貨。
 */
export const STAGES = {
  check: { label: "要對帳", who: "me", pg: "lemon" },
  refund: { label: "要退款", who: "me", pg: "alt" },
  ship: { label: "可以寄了", who: "me", pg: "sky" },
  direct: { label: "要調貨", who: "me", pg: "sky" },
  buy: { label: "要去買", who: "me", pg: "pink" },
  pack: { label: "要傳資源包", who: "me", pg: "pink" },
  mem: { label: "會員費", who: "me", pg: "paper" },
  unpaid: { label: "等付款", who: "them", pg: "paper" },
  pool: { label: "湊單中", who: "them", pg: "paper" },
  coming: { label: "等到貨", who: "them", pg: "paper" },
  hold: { label: "等客人回覆", who: "them", pg: "paper" },
  away: { label: "等包裹到", who: "them", pg: "paper" },
  fee: { label: "等運費", who: "them", pg: "paper" },
  done: { label: "完成", who: "done", pg: "paper" },
  off: { label: "取消", who: "off", pg: "paper" },
};

/** 判斷「輪到誰」要先知道的事：哪些貨到齊可以寄、哪些在等客人說要不要先寄、哪些代購單的運費已經收到 */
export function lookup(d) {
  const P = d?.pools || {};
  return {
    ready: new Set((P.ready || []).map((x) => x.id)),
    hold: new Map((P.hold || []).map((x) => [x.id, x.choice || ""])),
    paid: new Set((d?.orders || []).filter((o) => isFee(o) && ["已付款", "已出貨"].includes(o.status)).map(refOf).filter(Boolean)),
  };
}

/** 還沒寄的那幾家 */
export const leftOf = (o) => (o.mst || []).filter((g) => g.k !== "sh" && g.k !== "x");

export function stageOf(o, look) {
  const s = o.status, x = look || lookup();
  if (s === "待付款") return "unpaid";
  if (s === "已回報匯款" || s === "待確認") return "check";
  if (s === "已取消" || s === "已退款") return "off";
  if (s === "已出貨") return "done";
  if (o.plat === "daigou") {
    if (isFee(o)) return "done";
    if (s === "沒搶到-待退款") return "refund";
    if (s === "已到貨-待收運費") return x.paid.has(o.id) ? "ship" : "fee";
    if (s === "已採購") return "coming";
    return o.dg?.mode === "self" ? (o.dg.packSent ? "away" : "pack") : "buy";
  }
  if (o.memOnly) return "mem";
  const left = leftOf(o), arr = left.filter((g) => g.k === "arr");
  if (x.ready.has(o.id)) return "ship";
  if (x.hold.has(o.id)) return "hold";
  if (arr.length) return arr.length === left.length ? "ship" : "hold";
  if (left.some((g) => isDirect(g) && g.k !== "po")) return "direct";
  if (left.length && left.every((g) => g.k === "po")) return "coming";
  return "pool";
}

/** 整份資料裡的訂單，每張都標好在哪一步 */
export function rowsOf(d) {
  const look = lookup(d);
  return (d?.orders || []).map((o) => ({ o, stage: stageOf(o, look) }));
}

/** 訂單列表：平台、哪一步、搜尋（客人、收件人、電話、訂單編號、商品）。only：intl 運費沒填｜diff 有差額 */
export function findOrders(d, { plat = "all", stage = "all", q = "", only = "" } = {}) {
  const k = q.trim().toLowerCase();
  return rowsOf(d).filter(({ o, stage: s }) => (plat === "all" || o.plat === plat)
    && (stage === "all" || s === stage) && (!only || (only === "intl" ? !!o.intlPend : !!o.diff))
    && (!k || [o.id, o.name, o.form?.name, o.form?.phone, o.dg?.pname, ...(o.lines || []).map((l) => l.n)].join("\n").toLowerCase().includes(k)));
}

/** 每一步各有幾張（只算這個平台的） */
export function countStages(d, plat = "all") {
  const n = {};
  for (const { o, stage } of rowsOf(d)) if (plat === "all" || o.plat === plat) n[stage] = (n[stage] || 0) + 1;
  return n;
}

export const orderOf = (d, id) => (d?.orders || []).find((o) => o.id === id);
export const sumOf = (rows) => rows.reduce((n, r) => n + (Number(r.o.total) || 0), 0);

/* ------------------------------------------------------------------ 今天要做什麼 */

const names = (list, n = 3) => (list.length > n ? `${list.slice(0, n).join("、")}…` : list.join("、"));

/**
 * 等你做的事，一種一列：n 幾件、unit＋word 念起來就是「3 筆要對帳」、go＝點了去哪一頁
 * 收錢退錢的在最前面，因為客人在等。
 */
export function todoOf(d) {
  if (!d) return [];
  const by = {}, P = d.pools || {};
  for (const r of rowsOf(d)) (by[r.stage] = by[r.stage] || []).push(r);
  const n = (s) => (by[s] || []).length, to = (stage) => ["orders", { stage }];
  const po = (P.list || []).filter((p) => p.ready && !isDirect(p)), fees =      // 不用湊的算在「要調貨」，不要講兩次
    d.orders.filter((o) => o.intlPend), diff = d.orders.filter((o) => o.diff);
  const cost = (P.batches || []).filter((b) => b.status === "已到貨" && !b.cost);
  return [
    { id: "check", n: n("check"), unit: "筆", word: "要對帳", text: "客人說付了，看錢進來了沒", sum: sumOf(by.check || []), pg: "lemon", go: to("check") },
    { id: "refund", n: n("refund"), unit: "筆", word: "要退款", text: "代購沒買到，把錢退給客人", sum: sumOf(by.refund || []), pg: "alt", go: to("refund") },
    { id: "ship", n: n("ship"), unit: "筆", word: "可以寄了", text: "貨到齊了，寄給客人", pg: "sky", go: ["ship"] },
    { id: "po", n: po.length, unit: unitOf(po), word: "湊滿了", text: `可以叫貨：${names(po.map((p) => poolName(p.m)))}`, pg: "pink", go: ["pools"] },
    { id: "direct", n: n("direct"), unit: "筆", word: "要調貨", text: "女裝、跳樓大拍賣，付款就調", pg: "sky", go: to("direct") },
    { id: "buy", n: n("buy"), unit: "筆", word: "代購要去買", text: names([...new Set((by.buy || []).map((r) => r.o.dg?.pname).filter(Boolean))], 2), pg: "pink", go: to("buy") },
    { id: "pack", n: n("pack"), unit: "筆", word: "要傳資源包", text: "限購的代購，客人等著自己下單", pg: "pink", go: to("pack") },
    { id: "intl", n: fees.length, unit: "筆", word: "運費沒填", text: "寄出了，國際運費還沒跟客人說", pg: "paper", go: ["orders", { only: "intl" }] },
    { id: "diff", n: diff.length, unit: "筆", word: "有差額", text: "付款後改過單，要補收或退錢", pg: "paper", go: ["orders", { only: "diff" }] },
    { id: "mem", n: n("mem"), unit: "筆", word: "會員費收到了", text: "沒有東西要寄，標記完成就好", pg: "paper", go: to("mem") },
    { id: "cost", n: cost.length, unit: "批", word: "還沒填進價", text: "填了，淨利才會準", pg: "paper", go: ["pools", { at: "batches" }] },
  ].filter((x) => x.n);
}
export const todoCount = (d) => todoOf(d).reduce((n, x) => n + x.n, 0);

/** 幾「家」廠商；裡面有少量叫貨的（單一款自己一組）就說「組」 */
const unitOf = (list) => (list.some((p) => p.sg) ? "組" : "家");

/** 在等別人的：等客人付款、等廠商到貨… */
export function waitOf(d, now = Date.now()) {
  if (!d) return [];
  const by = {}, P = d.pools || {};
  for (const r of rowsOf(d)) (by[r.stage] = by[r.stage] || []).push(r.o);
  const n = (s) => (by[s] || []).length, old = (by.unpaid || []).filter((o) => now - ms(o.at) > DAY).length;
  const away = (P.batches || []).filter((b) => b.status !== "已到貨"), open = (P.list || []).filter((p) => !p.ready);
  return [
    { id: "unpaid", n: n("unpaid"), word: "等客人付款", text: old ? `${old} 筆超過一天了` : "都是這一天內下的單", go: ["orders", { stage: "unpaid" }] },
    { id: "pool", n: open.length, unit: unitOf(open), word: "還在湊單", text: open.length ? `最快的是${poolName(open.slice().sort((a, b) => b.pct - a.pct)[0].m)}` : "", go: ["pools"] },
    { id: "batch", n: away.length, unit: "批", word: "等廠商到貨", text: names(away.map((b) => poolName(b.m))), go: ["pools", { at: "batches" }] },
    { id: "hold", n: n("hold"), word: "等客人說要不要先寄", text: "有一部分到了，其他還沒", go: ["ship", { at: "hold" }] },
    { id: "coming", n: (by.coming || []).filter((o) => o.plat === "daigou").length + n("away"), word: "代購等到貨", text: "到了秤重，跟客人說運費", go: ["orders", { stage: "coming", plat: "daigou" }] },
    { id: "fee", n: n("fee"), word: "等客人付運費", text: "代購到貨了，運費收到就寄", go: ["orders", { stage: "fee" }] },
    { id: "cart", n: (d.carts || []).length, unit: "位", word: "購物車沒結帳", text: "可以提醒一下", go: ["people", { tab: "carts" }] },
  ].filter((x) => x.n);
}

/* ------------------------------------------------------------------ 按鈕 → 指令 */

/** 寄件代碼只留英文數字和 -，不會被當成別的指令 */
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
/** 一行的字（備註、公告…）：換行會變成另一個指令，先接成一行 */
const oneLine = (s) => String(s || "").replace(/\s*\n+\s*/g, "，").trim();
const int = (n) => Math.max(0, Math.round(Number(n) || 0));

/** 舊的後台按鈕送的就是這些字（shop.js 的 shopOwnerCommand 認得） */
export const CMD = {
  paid: (id) => `${id} 已付款`,
  cancel: (id) => `${id} 取消`,
  remove: (id) => `刪除 ${id}`,
  /** who：「全部」「已到貨」或廠商名；intl：國際運費，null＝還不知道（之後再填） */
  ship: (id, who, { code = "", intl = null } = {}) => `${id} 分批出貨 ${who}${cleanCode(code) ? ` ${cleanCode(code)}` : ""}${intl == null || intl === "" ? "" : ` 國際${int(intl)}`}`,
  intl: (id, n) => `${id} 國際運費 ${int(n)}`,
  memo: (id, text) => `${id} 備註 ${oneLine(text)}`,
  qty: (id, i, q) => `${id} #${i + 1} 改 ${int(q)}`,
  add: (id, what, q) => `${id} 加 ${oneLine(what)} ${Math.max(1, int(q))}`,
  merge: (ids) => `合併 ${ids.join(" ")}`,
  diff: (id) => `${id} 差額已處理`,
  ordered: (m) => `叫貨 ${m} 完成`,
  invite: (m) => `湊單提醒 ${m}`,
  arrived: (batch) => `到貨 ${batch}`,
  cost: (batch, { jpy, rate, ship }) => `進價 ${batch} ¥${int(jpy)}${Number(rate) > 0 ? ` 匯率${Number(rate)}` : ""}${int(ship) ? ` 運費${int(ship)}` : ""}`,
  /** rows：[{ id, code, intl }] */
  shipMany: (rows) => `批次出貨\n${rows.map((r) => `${r.id} ${cleanCode(r.code)}${r.intl == null || r.intl === "" ? "" : ` 國際${int(r.intl)}`}`).join("\n")}`,
  cart: (uid) => `購物車提醒 ${uid || "全部"}`,
  bank: (text) => `轉帳資料\n${String(text || "").trim()}`,
  linepay: (text) => `LINE Pay資料\n${String(text || "").trim()}`,
  /** 句尾是「訂單」會被當成「查某某的訂單」，補一個句號 */
  news: (text) => `公告 ${oneLine(text).replace(/(訂單|刪除)$/, "$1。")}`,
  newsOff: (i) => `刪除公告 ${i + 1}`,
};

/** 貼上來的一整串「訂單編號 寄件代碼 國際220」→ 一行一張；看不懂的另外列出來 */
export function parseCodes(text) {
  const rows = [], bad = [];
  for (const line of String(text || "").split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(Z[OW]\w{10})[\s,，、:：]+([A-Za-z0-9-]{5,40})(?:[\s,，、]+(?:國際(?:運費)?)?\s*\$?(\d{1,5}))?$/i.exec(line);
    if (m) rows.push({ id: m[1].toUpperCase(), code: cleanCode(m[2]), intl: m[3] == null ? null : Number(m[3]) }); else bad.push(line);
  }
  return { rows, bad };
}

/** 伺服器一次最多收 2000 個字：很多張的分幾次送，免得最後一行的代碼被切斷 */
export function shipParts(rows, max = 1800) {
  const parts = [];
  for (const r of rows) {
    const last = parts.at(-1);
    if (last && CMD.shipMany([...last, r]).length <= max) last.push(r); else parts.push([r]);
  }
  return parts;
}
/** 批次出貨的回覆 → 哪幾張寄成了、哪幾張 LINE 沒傳到、哪幾張沒寄成（連同原因） */
export function readShipped(text) {
  const [ok, no = ""] = String(text || "").split(/\n+沒處理：\n/), rows = (s) => s.split("\n").filter((x) => x.startsWith("・")).map((x) => x.slice(1));
  return { ok: rows(ok).map((x) => x.split(" ")[0]), quiet: rows(ok).filter((x) => /沒收到通知/.test(x)).map((x) => x.split(" ")[0]), bad: rows(no) };
}

/** 要寄的單 → 到賣貨便建單要填的資料，一行一張（貼到試算表會自動分欄） */
export const shipSheet = (d) => (d?.pools?.ready || []).map((r) => {
  const f = orderOf(d, r.id)?.form || {};
  return [r.id, f.name || r.name || "", f.phone || "", f.addr || "", `${(r.items || []).reduce((n, i) => n + (i.q || 0), 0)}件`].join("\t");
}).join("\n");

/** 一家要叫的貨 → 傳給廠商的清單 */
export const poolSheet = (p) => (p?.items || []).map((i) => [i.jan, i.n.replace(/（少量）$/, ""), `×${i.q}`].filter(Boolean).join("　")).join("\n");

/** 狀況那一句裡的百分比（「湊單中 62%・還差 38%…」→ 62；「已湊滿」→ 100） */
export const pctOf = (g) => { if (/已湊滿/.test(g?.s || "")) return 100; const m = /(\d{1,3})%/.exec(g?.s || ""); return m ? Math.min(100, Number(m[1])) : 0; };
/** 狀況那一句裡的日期、物流單號 */
export const dateIn = (s) => /（(\d{1,2}\/\d{1,2})）/.exec(s || "")?.[1] || "";
export const codeIn = (s) => /物流單號 (\S+)/.exec(s || "")?.[1] || "";

/** 伺服器回的字：第一句拿掉開頭的表情符號；ok＝有照做（「找不到訂單」「看不懂」這些不算） */
export function readReply(text) {
  const t = String(text || "").trim(), ok = /^(?:好👌|📝|🗑️|🚚 批次出貨完成)/u.test(t) && !/^🚚 批次出貨完成：0 筆/u.test(t);
  return { ok, text: t.replace(/^(?:好👌|📝|🗑️|🚚|⚠️)\s*/u, ""), told: /已通知客人|✅已通知/.test(t) };
}

/* ------------------------------------------------------------------ 營業額 */

export const PERIODS = [["today", "今天"], ["week", "本週"], ["month", "本月"], ["all", "累計"]];
/** 這段時間賣了多少、賺多少。補運費是代收代付，算毛利率要扣掉；缺原價的代購沒算進淨利 */
export function salesOf(d, period = "month") {
  const s = d?.stats?.[period] || {}, rev = s.rev || 0, real = rev - (s.shipRev || 0);
  return { rev, profit: s.profit || 0, n: s.n || 0, pcs: s.pcs || 0, rate: real > 0 ? Math.round(((s.profit || 0) / real) * 100) : 0, dg: { n: s.dgN || 0, rev: s.dgRev || 0, profit: s.dgProfit || 0, missing: s.dgMissing || 0 } };
}
/** 最近 14 天：[{ day: "12/23", v }]，最後一天是今天 */
export const daysOf = (d) => Object.entries(d?.daily || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => ({ key: k, day: `${+k.slice(5, 7)}/${+k.slice(8, 10)}`, v: v || 0 }));

/* ------------------------------------------------------------------ 拿資料、送指令 */

/** key：false＝還沒有鑰匙（沒從 LINE 的「後台」連結進來過） */
const EMPTY = { data: null, at: 0, busy: false, err: "", key: true };
export const office = createStore("office", EMPTY, { persist: false, clean: () => ({ ...EMPTY }) });      // 不存在裝置裡，每次打開都拿新的
const S = () => office.get();
let src = null, loading = null;
const open = async () => (src = src || (LIVE ? await import("../live/office.js") : await import("./office-demo.js")));
export const isDemo = !LIVE;
/** 舊的後台、代購後台的網址（只有正式版有） */
export const oldLinks = () => src?.links?.() || null;
/** 還沒連上的時候：去 LINE 拿連結的網址、把連結貼進來（貼對了回傳 true，接著就去拿資料） */
export const lineUrl = () => src?.lineUrl || "";
export function connect(text) {
  if (!src?.link?.(text)) return false;
  office.set({ key: true });
  refresh();
  return true;
}

/* 改完狀態馬上重讀，伺服器有時候給的還是舊的（最多一分鐘）。先記住剛剛改成什麼，免得同一張按兩次、客人收到兩次通知 */
const seen = new Map();
const FRESH = 90 * 1000;
function settle(d, now = Date.now()) {
  for (const [id, x] of seen) if (now - x.at > FRESH) seen.delete(id);
  if (!seen.size) return d;
  return { ...d, orders: d.orders.map((o) => { const x = seen.get(o.id); return x && o.status === x.was ? { ...o, status: x.now } : o; }) };
}

/** 重新拿一次。同時叫好幾次只會去拿一次；force＝剛改完，一定要拿新的 */
export async function refresh({ force = false } = {}) {
  if (loading && !force) return loading;
  const mine = (async () => {
    office.set({ busy: true });
    try {
      const api = await open();
      if (!(await api.ready())) { office.set({ busy: false, key: false, data: null, err: "" }); return; }
      const d = await api.load();
      if (loading !== mine) return;                       // 後面又拿了一次，用後面那次的
      const data = settle(d);
      office.set({ data, at: Date.now(), busy: false, err: "", key: true });
      // 舊訂單沒存照片的，先讓他看到訂單，照片拿到再補上
      api.pics?.(data).then((more) => { if (more && S().data === data) office.set({ data: { ...data } }); });
    } catch (e) {
      if (loading !== mine) return;
      if (e?.login) { src?.drop?.(); office.set({ busy: false, key: false, data: null, err: "" }); return; }
      if (!e?.known) console.error(e);
      office.set({ busy: false, err: e?.known ? e.message : "後台暫時打不開，請再試一次。" });
    }
  })();
  loading = mine;
  try { await mine; } finally { if (loading === mine) loading = null; }
}
/** 畫面打開時：沒有資料就拿，放超過一分鐘的重新拿 */
export const wake = () => { if (!S().busy && (!S().data || Date.now() - S().at > 60e3)) refresh(); };

/** 送出一個動作，做完把資料換成新的。fn 收到資料來源，回傳伺服器說的話；失敗會丟出看得懂的錯誤 */
async function send(fn, mark) {
  const api = await open(), was = mark && orderOf(S().data, mark.id)?.status;
  let r;
  try { r = await fn(api); } catch (e) { if (e?.lost) await refresh({ force: true }); throw e; }      // 不確定有沒有改到：先把畫面換成最新的給他看
  if (mark && r.ok && was && was !== mark.now) {
    seen.set(mark.id, { was, now: mark.now, at: Date.now() });
    office.set({ data: settle(S().data) });                 // 先改畫面：等一下就算拿不到新資料，也不會看起來像還沒按
  }
  await refresh({ force: true });
  return r;
}
/** 送一個指令（CMD 裡的）。mark＝{ id, now }：這張單會變成哪個狀態 */
export const act = (text, mark) => send(async (api) => readReply(await api.cmd(text)), mark);
/** 整批寄出 */
export const shipAll = (rows) => send(async (api) => {
  const sum = { ok: [], quiet: [], bad: [] };
  for (const part of shipParts(rows)) { const r = readShipped(await api.cmd(CMD.shipMany(part))); for (const k of Object.keys(sum)) sum[k].push(...r[k]); }
  const no = sum.bad.length ? `沒寄成的 ${sum.bad.length} 張：\n${sum.bad.join("\n")}` : "";
  if (!sum.ok.length) return { ok: false, text: no || "沒有寄成，請再試一次。" };
  return { ok: true, told: !sum.quiet.length, text: [`${sum.ok.length} 張寄出了${sum.quiet.length ? "" : "，也通知客人了"}`, sum.quiet.length ? `LINE 沒有傳到客人，要自己跟他說：\n${sum.quiet.join("\n")}` : "", no].filter(Boolean).join("\n\n") };
});
/** 可以提醒的購物車：還沒提醒過、放超過一小時（剛放的可能還在逛） */
export const dueCarts = (d, now = Date.now()) => (d?.carts || []).filter((c) => !c.reminded && now - c.at > HOUR);
/** 一次提醒好幾位。「購物車提醒 全部」連提醒過的都會再傳一次，所以除非剛好就是全部，不然一位一位傳 */
export const remindCarts = (list) => send(async (api) => {
  if (list.length === (S().data?.carts || []).length) return readReply(await api.cmd(CMD.cart()));
  let n = 0;
  for (const c of list) if (readReply(await api.cmd(CMD.cart(c.uid))).ok) n++;
  return { ok: n > 0, text: n ? `提醒了 ${n} 位客人` : "沒有傳成，請再試一次。" };
});
/** 代購的單不走指令：直接改狀態、物流單號、運費通知、備註。notify＝照狀態傳 LINE 給客人 */
export const actDg = (id, patch, notify = true) => send(async (api) => {
  const r = await api.dg({ id, notify, ...patch });
  return { ok: true, told: !!r.sent, text: r.sent ? "已更新，也通知客人了" : "已更新", order: r.order };
}, patch.status ? { id, now: patch.status } : null);
/** 改會員等級（設成會員從今天算一個月） */
export const setTier = (uid, tier) => send(async (api) => ({ ok: true, text: await api.tier(uid, tier) }));
/** 示範資料回到一開始的樣子（正式的訂單不會動到） */
export async function resetOffice() {
  if (LIVE) return;
  (await open()).reset();
  seen.clear();
  await refresh({ force: true });
}
/** 示範：假裝有客人剛下了一張單 */
export const demoOrder = async () => { const api = await open(); const id = api.arrive?.(); await refresh({ force: true }); return id; };
