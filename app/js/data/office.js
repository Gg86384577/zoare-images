// 調度台 — 後台：客人的訂單、收款、叫貨、寄貨、客人名單、營業額、收款資料
// 跟原本的商家後台（/admin）是同一份訂單、同一套指令：在這裡按一個按鈕，跟在舊的後台按、在 LINE 傳指令做的事一模一樣。
// 這個檔案管三件事：一張單輪到誰、按鈕要送出哪個指令、送出去和拿回來。畫面在 js/console/office*.js。
// 資料的樣子就是 /admin/api/data 給的那樣；正式從 js/live/office.js 拿，示範從 office-demo.js 拿。

import { LIVE } from "../config.js";
import { createStore } from "../core/store.js";
import { toHant } from "../core/hant.js";
import { poolLabels, feeAmount } from "./rules.js";

const HOUR = 3600000, DAY = 24 * HOUR;
export const UNPAID = ["待付款", "已回報匯款", "待確認"];
export const PLATS = [["all", "全部"], ["jp", "批發"], ["women", "女裝"], ["daigou", "代購"]];
export const platName = (id) => (PLATS.find((p) => p[0] === id) || PLATS[1])[1];
/** 會員等級：後台的代號 → 名字 */
export const TIERS = [["none", "非會員"], ["member", "一般會員"], ["vip", "VIP"]];

/** 全形的英文、數字、符號 → 半形（手機的中文鍵盤常常打出全形） */
export const half = (s) => String(s ?? "").normalize("NFKC");
/** 使用者打的數字：「１，２００」「1200 」都看得懂；看不懂是 0 */
export const numIn = (s) => Number(half(s).replace(/[,，\s]/g, "")) || 0;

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
/** 還沒寄的那幾家 */
export const leftOf = (o) => (o.mst || []).filter((g) => g.k !== "sh" && g.k !== "x");
/** 不用湊的那一部分，寄的時候要寫哪一家。整張都是就「全部」；跟要湊單的混在一張的只寄那一家，其他的還沒到，不能一起標成寄出 */
export function directOf(o) {
  const left = leftOf(o), mine = left.filter((g) => isDirect(g) && g.k !== "po");
  return !mine.length || mine.length === left.length ? "全部" : mine[0].m;
}
/** 這次寄的是哪幾樣。who：「全部」「已到貨」或廠商名 */
export function partOf(o, who) {
  const left = leftOf(o), now = new Set((who === "全部" ? left : who === "已到貨" ? left.filter((g) => g.k === "arr") : [{ m: who }]).map((g) => g.m)), lines = (o.lines || []).filter((l) => !l.sh);
  return lines.some((l) => l.m) ? lines.filter((l) => now.has(l.m)) : lines;
}
/** 伺服器說哪幾項這次沒讀到（「代購訂單（原因）」）：同一個原因的寫在一起 */
export function warnText(list, most = 4) {
  const by = new Map();
  for (const w of list.slice(0, most)) { const [, name, why] = /^(.+?)（(.+)）$/.exec(w) || [null, w, ""]; by.set(why, [...(by.get(why) || []), name]); }
  const said = [...by].map(([why, names]) => `${names.join("、")}這次沒讀到${why ? `：${why}` : ""}`).join("；");
  return `${said}${list.length > most ? `，還有 ${list.length - most} 項` : ""}。數字會少算。${list.every((x) => /早上 8 點/.test(x)) ? "" : "按右上角的更新再試一次。"}`;
}

/** 一列商品：款式和尺寸分開。女裝的尺寸寫在品名最後面，品名長的時候剛好被切掉，跟廠商調貨就不知道是哪個尺寸 */
export function lineOf(l) {
  const s = String(l?.n || "").replace(/^韓系女裝\s+/, ""), m = /^(.+)・尺寸\s*(\S{1,12})$/.exec(s);
  return m ? { name: m[1], size: m[2] } : { name: s, size: "" };
}

/** 一組的名字。少量叫貨是單一款自己湊一組，伺服器寫成「少量・品名的前 24 個字」：「少量」畫面上另外用小標，被切短的品名後面補「…」 */
export const poolName = (m) => { const s = String(m || ""), n = s.replace(/^少量・/, ""); return n !== s && n.length >= 24 ? `${n.trim()}…` : n; };
/** 客人在 app 上看到的代號（「MO1」）：客人問哪一組什麼時候滿，才對得起來。示範的本來就是代號，不用再寫 */
export const codesOf = (list) => { const names = poolLabels(list.map((p) => p.code).filter(Boolean)); return new Map(list.filter((p) => p.code).map((p) => [p.m, names.get(p.code).replace(/^湊單組\s*/, "")])); };
/** 補運費單對的是哪一張（客人自己打的：小寫、全形、前後空白都算對） */
export const refOf = (o) => half(o.dg?.ref).toUpperCase().replace(/[^A-Z0-9-]/g, "") || /原訂單 (Z[OWD]\w{6,14})/.exec(o.situation || "")?.[1] || "";

/**
 * 一張單現在在哪一步。who：me 等你做｜them 在等客人或廠商｜done 寄出了｜off 取消、退款
 * 排的順序就是畫面上的順序：先收錢、退錢，再寄貨、買貨。
 */
export const STAGES = {
  check: { label: "要對帳", who: "me", cls: "is-need" },
  refund: { label: "要退款", who: "me", cls: "is-stuck" },
  match: { label: "要對單", who: "me", cls: "is-need" },
  ship: { label: "可以寄了", who: "me", cls: "is-need" },
  direct: { label: "要調貨", who: "me", cls: "is-need" },
  buy: { label: "要去買", who: "me", cls: "is-need" },
  pack: { label: "要傳資源包", who: "me", cls: "is-need" },
  mem: { label: "會員費", who: "me", cls: "is-need" },
  unpaid: { label: "等付款", who: "them", cls: "" },
  pool: { label: "湊單中", who: "them", cls: "" },
  coming: { label: "等到貨", who: "them", cls: "" },
  hold: { label: "等客人回覆", who: "them", cls: "" },
  away: { label: "等包裹到", who: "them", cls: "" },
  fee: { label: "等運費", who: "them", cls: "" },
  done: { label: "完成", who: "done", cls: "is-done" },
  off: { label: "取消", who: "off", cls: "" },
};

const DUE = "已到貨-待收運費", isGoods = (o) => o.plat === "daigou" && !isFee(o);
/**
 * 判斷「輪到誰」要先知道的事：哪些貨到齊可以寄、哪些在等客人說要不要先寄、哪些代購單的運費已經收到。
 * 補運費單是客人自己寫「補哪一張」的，舊的代購頁可以不填，也可能打錯：對不到、而且他還有在等運費的單，就放進 lost，
 * 請老闆選是哪一張。不自己照金額猜，猜錯會把沒付運費的寄出去。
 */
export function lookup(d) {
  const P = d?.pools || {}, all = d?.orders || [], goods = all.filter(isGoods), ids = new Set(goods.map((o) => o.id));
  const fees = all.filter((o) => isFee(o) && ["已付款", "已出貨"].includes(o.status)), paid = new Set(fees.map(refOf).filter(Boolean));
  const waits = goods.filter((g) => g.status === DUE && !paid.has(g.id));
  return {
    ready: new Set((P.ready || []).map((x) => x.id)),
    hold: new Map((P.hold || []).map((x) => [x.id, x.choice || ""])),
    paid,
    lost: new Set(fees.filter((o) => !ids.has(refOf(o)) && waits.some((g) => g.uid === o.uid && String(o.at) >= String(g.dg?.arrAt || ""))).map((o) => o.id)),      // 通知他付運費之前就付的，不是這張的
  };
}
/** 這張代購單要收多少運費（「…＝438」）；看不出來是 0 */
export const dueOf = (o) => feeAmount(o.dg?.fee) || 0;
/** 這筆運費可能是補哪一張：同一位客人的代購單，在等運費的在前面，金額一樣的更前面；已經寄出的也列，舊單的運費才有地方記 */
export function feeChoices(d, fee) {
  const { paid } = lookup(d), rank = (g) => (g.status !== DUE || paid.has(g.id) ? 2 : dueOf(g) === fee.total ? 0 : 1);
  return (d?.orders || []).filter((g) => isGoods(g) && g.uid === fee.uid && [DUE, "已出貨"].includes(g.status)).sort((a, b) => rank(a) - rank(b) || String(b.at).localeCompare(String(a.at))).slice(0, 6);
}

export function stageOf(o, look) {
  const s = o.status, x = look || lookup();
  if (s === "待付款") return "unpaid";
  if (s === "已回報匯款" || s === "待確認") return "check";
  if (s === "已取消" || s === "已退款") return "off";
  if (s === "已出貨") return "done";
  if (o.plat === "daigou") {
    if (isFee(o)) return x.lost.has(o.id) ? "match" : "done";
    if (s === "沒搶到-待退款") return "refund";
    if (s === DUE) return x.paid.has(o.id) ? "ship" : "fee";
    if (s === "已採購") return "coming";
    return o.dg?.mode === "self" ? (o.dg.packSent ? "away" : "pack") : "buy";
  }
  if (o.memOnly) return "mem";
  const left = leftOf(o), arr = left.filter((g) => g.k === "arr");
  if (o.mst?.length && !left.length) return "done";          // 每一家都寄了
  if (x.ready.has(o.id)) return "ship";
  if (x.hold.has(o.id)) return "hold";
  if (arr.length) return arr.length === left.length ? "ship" : "hold";
  if (left.some((g) => isDirect(g) && g.k !== "po")) return "direct";
  if (left.length && left.every((g) => g.k === "po")) return "coming";
  return "pool";
}

/**
 * 一張單的路：從付款到寄出有哪幾站（steps）、現在在第幾站（at，從 0 算；走完了＝站數）。
 * 補運費、會員費沒有東西要寄，退款、取消的不會再往下走，這些沒有路（null）。
 */
export function roadOf(o, stage) {
  if (o.memOnly || isFee(o) || ["refund", "off", "match", "mem"].includes(stage)) return null;
  const direct = (o.mst || []).length > 0 && o.mst.every(isDirect);
  const steps = o.plat === "daigou" ? ["付款", o.dg?.mode === "self" ? "資源包" : "買到", o.dg?.mode === "self" ? "包裹到" : "到貨", "運費", "寄出"] : direct ? ["付款", "調貨", "寄出"] : ["付款", "湊單", "到貨", "寄出"];
  const last = steps.length - 1;
  const at = { unpaid: 0, check: 0, ship: last, done: last + 1 }[stage] ?? Math.min(last - 1, { pool: 1, direct: 1, buy: 1, pack: 1, coming: 2, hold: 2, away: 2, fee: 3 }[stage] ?? 1);
  return { steps, at };
}

/** 整份資料裡的訂單，每張都標好在哪一步 */
export function rowsOf(d) {
  const look = lookup(d);
  return (d?.orders || []).map((o) => ({ o, stage: stageOf(o, look) }));
}

/** 訂單列表：平台、哪一步、搜尋（客人、收件人、電話、訂單編號、商品）。only：intl 運費沒填｜diff 有差額 */
export function findOrders(d, { plat = "all", stage = "all", q = "", only = "" } = {}) {
  const ks = searchWords(q);
  return rowsOf(d).filter(({ o, stage: s }) => (plat === "all" || o.plat === plat)
    && (stage === "all" || s === stage) && (!only || (only === "intl" ? !!o.intlPend : !!o.diff))
    && has([o.id, o.name, o.form?.name, o.form?.phone, o.dg?.pname, ...(o.lines || []).map((l) => l.n)].join("\n"), ks));
}
/** 找東西：照你打的找，也用換成繁體的找一次 */
export const searchWords = (q) => [...new Set([q, toHant(q)].map((x) => x.trim().toLowerCase()).filter(Boolean))];
export const has = (text, words) => !words.length || words.some((w) => String(text).toLowerCase().includes(w));

/** 每一步各有幾張（只算這個平台的） */
export function countStages(d, plat = "all") {
  const n = {};
  for (const { o, stage } of rowsOf(d)) if (plat === "all" || o.plat === plat) n[stage] = (n[stage] || 0) + 1;
  return n;
}

export const orderOf = (d, id) => (d?.orders || []).find((o) => o.id === id);
export const sumOf = (rows) => rows.reduce((n, r) => n + (Number(r.o.total) || 0), 0);

/* ------------------------------------------------------------------ 今天要做什麼 */

/** 客人打的一整段 → 前面說想要什麼的那一句（「你好」「請問」這種太短的跳過） */
const wantOf = (s) => { const parts = String(s || "").split(/[，。；！？、,;!?\n]+/).map((x) => x.trim()).filter(Boolean); return clip(parts.find((x) => [...x].length >= 4) || parts[0] || s, 14); };
const names = (list, n = 3) => (list.length > n ? `${list.slice(0, n).join("、")}…` : list.join("、"));
const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/** 客人的許願分三堆：fresh＝還沒看過的｜open＝還沒有結果的（新的＋在找了）｜done＝回過結果的 */
export function wishesOf(d) {
  const all = d?.wishes || [], open = all.filter((w) => w.st === "new" || w.st === "look");
  return { all, fresh: all.filter((w) => w.st === "new"), open, done: all.filter((w) => !open.includes(w)) };
}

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
  const cost = (P.batches || []).filter((b) => b.status === "已到貨" && !b.cost), wish = wishesOf(d).fresh;
  return [
    { id: "check", n: n("check"), unit: "筆", word: "要對帳", text: "客人說付了，看錢進來了沒", sum: sumOf(by.check || []), cls: "is-need", go: to("check") },
    { id: "refund", n: n("refund"), unit: "筆", word: "要退款", text: "代購沒買到，把錢退給客人", sum: sumOf(by.refund || []), cls: "is-stuck", go: to("refund") },
    { id: "match", n: n("match"), unit: "筆", word: "運費要對單", text: "客人付了運費，沒寫是哪一張的", cls: "is-need", go: n("match") === 1 ? ["order", { id: by.match[0].o.id }] : to("match") },
    { id: "ship", n: n("ship"), unit: "筆", word: "可以寄了", text: "貨到齊了，寄給客人", cls: "is-need", go: ["ship"] },
    { id: "po", n: po.length, unit: unitOf(po), word: "湊滿了", text: `可以叫貨：${names(po.map((p) => poolName(p.m)))}`, cls: "is-need", go: ["pools"] },
    { id: "direct", n: n("direct"), unit: "筆", word: "要調貨", text: "女裝、跳樓大拍賣，付款就調", cls: "is-need", go: to("direct") },
    { id: "buy", n: n("buy"), unit: "筆", word: "代購要去買", text: names([...new Set((by.buy || []).map((r) => r.o.dg?.pname).filter(Boolean))], 2), cls: "is-need", go: to("buy") },
    { id: "pack", n: n("pack"), unit: "筆", word: "要傳資源包", text: "限購的代購，客人等著自己下單", cls: "is-need", go: to("pack") },
    { id: "wish", n: wish.length, unit: "個", word: "新許願", text: `客人想要：${names(wish.map((w) => wantOf(w.text)), 2)}`, cls: "is-need", go: ["wishes"] },
    { id: "intl", n: fees.length, unit: "筆", word: "運費沒填", text: "寄出了，國際運費還沒跟客人說", cls: "", go: ["orders", { only: "intl" }] },
    { id: "diff", n: diff.length, unit: "筆", word: "有差額", text: "付款後改過單，要補收或退錢", cls: "", go: ["orders", { only: "diff" }] },
    { id: "mem", n: n("mem"), unit: "筆", word: "會員費收到了", text: "沒有東西要寄，標記完成就好", cls: "", go: to("mem") },
    { id: "cost", n: cost.length, unit: "批", word: "還沒填進價", text: "到貨的這批填了，淨利才會準", cls: "", go: ["pools", { at: "batches" }] },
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
    { id: "coming", n: (by.coming || []).filter((o) => o.plat === "daigou").length, word: "代購等到貨", text: "到了秤重，跟客人說運費", go: ["orders", { stage: "coming", plat: "daigou" }] },
    { id: "away", n: n("away"), word: "等客人的包裹到", text: "他自己買的，會寄到我們這裡", go: ["orders", { stage: "away" }] },
    { id: "fee", n: n("fee"), word: "等客人付運費", text: "代購到貨了，運費收到就寄", go: ["orders", { stage: "fee" }] },
    { id: "cart", n: (d.carts || []).length, unit: "位", word: "購物車沒結帳", text: "可以提醒一下", go: ["people", { tab: "carts" }] },
  ].filter((x) => x.n);
}

/* ------------------------------------------------------------------ 按鈕 → 指令 */

/** 寄件代碼只留英文數字和 -，不會被當成別的指令 */
export const cleanCode = (s) => half(s).toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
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
  /** 整張都寄了、那時候沒填代碼的，補上去 */
  track: (id, code) => `${id} 已出貨 ${cleanCode(code)}`,
  memo: (id, text) => `${id} 備註 ${oneLine(text)}`,
  qty: (id, i, q) => `${id} #${i + 1} 改 ${int(q)}`,
  add: (id, what, q, size = "") => `${id} 加 ${oneLine(what)}${size.trim() ? ` 尺寸 ${half(size).replace(/\s+/g, "").slice(0, 12)}` : ""} ${Math.max(1, int(q))}`,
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
  for (const line of half(text).split(/\n+/).map((x) => x.trim()).filter(Boolean)) {
    const m = /^(Z[OW]\w{10})[\s,，、:：]+([A-Za-z0-9-]{5,40})(?:[\s,，、]+(?:國際(?:運費)?)?\s*\$?(\d{1,5}))?$/i.exec(line);
    if (m) rows.push({ id: m[1].toUpperCase(), code: cleanCode(m[2]), intl: m[3] == null ? null : Number(m[3]) }); else bad.push(line);
  }
  return { rows, bad };
}

/** 伺服器一次最多收 2000 個字，一次處理太多張也會超過它的上限：很多張的分幾次送，免得最後幾行沒做到 */
export function shipParts(rows, max = 1800, most = 40) {
  const parts = [];
  for (const r of rows) {
    const last = parts.at(-1);
    if (last && last.length < most && CMD.shipMany([...last, r]).length <= max) last.push(r); else parts.push([r]);
  }
  return parts;
}
/** 批次出貨的回覆 → 哪幾張寄成了、哪幾張 LINE 沒傳到、哪幾張之前就寄過（同一個代碼登記過了）、哪幾張沒寄成（連同原因） */
export function readShipped(text) {
  const [ok, no = ""] = String(text || "").split(/\n+沒處理：\n/), rows = (s) => s.split("\n").filter((x) => x.startsWith("・")).map((x) => x.slice(1)), left = rows(no), had = (x) => /已經登記過了/.test(x);
  return { ok: rows(ok).map((x) => x.split(" ")[0]), quiet: rows(ok).filter((x) => /沒收到通知/.test(x)).map((x) => x.split(" ")[0]), had: left.filter(had).map((x) => x.split("：")[0]), bad: left.filter((x) => !had(x)) };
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
const seen = new Map(), told = new Map();        // 訂單改成什麼了；許願剛剛怎麼回的（客人|編號 → { w, at }）
const FRESH = 90 * 1000;
export function settle(d, now = Date.now()) {
  for (const m of [seen, told]) for (const [id, x] of m) if (now - x.at > FRESH) m.delete(id);
  if (!seen.size && !told.size) return d;
  return { ...d, orders: d.orders.map((o) => { const x = seen.get(o.id); return x && o.status === x.was ? { ...o, status: x.now } : o; }),
    ...(d.wishes ? { wishes: d.wishes.map((w) => { const x = told.get(`${w.uid}|${w.id}`)?.w; return x && x.rat > (w.rat || 0) ? { ...w, st: x.st, reply: x.reply, rat: x.rat, pid: x.pid } : w; }) } : {}) };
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

/* 按鈕是照畫面上看到的做的；同一時間客人可能剛付款、剛取消，自動對帳也會改單。所以送指令時一起送「我看到的是哪一版」（v），
   伺服器現在的不一樣就不做，回一句現在是什麼樣子。我自己剛改過的先不比：伺服器給的可能還是改之前的，會誤會 */
const didAt = new Map(), justMe = (id) => Date.now() - (didAt.get(id) || 0) < FRESH;
const listOf = (on) => [on || []].flat().filter(Boolean);
/** on＝畫面上那張單（或好幾張）｜pool＝叫貨清單上的單號｜news＝要拿掉的那則公告｜cart＝提醒哪一位 */
export function expectOf({ on, pool, news, cart } = {}) {
  const orders = listOf(on).filter((o) => o.v && !justMe(o.id)).map((o) => ({ id: o.id, v: o.v }));
  const e = { ...(orders.length ? { orders } : {}), ...(pool ? { pool } : {}), ...(news != null ? { news } : {}), ...(cart ? { cart } : {}) };
  return Object.keys(e).length ? e : undefined;
}

/** 送出一個動作，做完把資料換成新的。fn 收到資料來源，回傳伺服器說的話；失敗會丟出看得懂的錯誤。touch＝會動到哪幾張單 */
async function send(fn, { mark = null, touch = [] } = {}) {
  const api = await open(), was = mark && orderOf(S().data, mark.id)?.status;
  let r;
  try { r = await fn(api); }
  catch (e) {
    if (e?.data?.stale) { e.stale = true; for (const id of touch) seen.delete(id); }
    if (e?.lost || e?.stale || e?.redo) await refresh({ force: true });      // 不確定有沒有改到、或別的地方改過了：先把畫面換成最新的給他看
    throw e;
  }
  if (r.ok) for (const id of touch) didAt.set(id, Date.now());
  if (mark && r.ok && was && was !== mark.now) {
    seen.set(mark.id, { was, now: mark.now, at: Date.now() });
    office.set({ data: settle(S().data) });                 // 先改畫面：等一下就算拿不到新資料，也不會看起來像還沒按
  }
  await refresh({ force: true });
  return r;
}
/**
 * 送一個指令（CMD 裡的）。how：
 *   on＝動到的那張單（或好幾張），就是畫面上那一份；now＝它會變成哪個狀態
 *   pool、news、cart＝見 expectOf；touch＝還會動到哪些單號（叫貨、到貨）
 */
export const act = (text, how = {}) => {
  const ids = [...listOf(how.on).map((o) => o.id), ...(how.id ? [how.id] : []), ...(how.pool || []), ...(how.touch || [])];
  return send(async (api) => readReply(await api.cmd(text, expectOf(how))), { mark: how.now ? { id: ids[0], now: how.now } : null, touch: ids });
};
/**
 * 整批寄出，很多張的分幾次送。送到一半斷線（redo）：先說前面寄成幾張，照原來的再按一次就好。
 * 伺服器認得登記過的代碼，寄過的不會再寄；過一分鐘是等伺服器每個地方都改好
 */
export const shipAll = (rows) => send(async (api) => {
  const sum = { ok: [], quiet: [], had: [], bad: [] }, parts = shipParts(rows);
  const done = () => [sum.ok.length ? `${sum.ok.length} 張寄出了${sum.quiet.length ? "" : "，也通知客人了"}` : "", sum.quiet.length ? `LINE 沒有傳到客人，要自己跟他說：\n${sum.quiet.join("\n")}` : ""];
  for (const [i, part] of parts.entries()) {
    try {
      const r = readShipped(await api.cmd(CMD.shipMany(part)));
      for (const k of Object.keys(sum)) sum[k].push(...r[k]);
      for (const id of r.ok) didAt.set(id, Date.now());
    } catch (e) {
      if (!e?.lost && !sum.ok.length) throw e;
      const n = parts.slice(i).flat().length, why = e?.lost ? "沒有收到結果" : "沒有送出去";
      throw Object.assign(new Error([...done(), `${i ? "還有 " : ""}${n} 張${why}。過一分鐘再按一次就好，寄過的不會再寄一次`].filter(Boolean).join("\n")), { known: true, redo: true });
    }
  }
  const text = [...done(), sum.had.length ? `${sum.had.length} 張之前就寄過了，沒有再寄一次` : "", sum.bad.length ? `沒寄成的 ${sum.bad.length} 張：\n${sum.bad.join("\n")}` : ""].filter(Boolean).join("\n");
  return { ok: !!(sum.ok.length || sum.had.length), told: !sum.quiet.length, text: text || "沒有寄成，請再試一次。" };
});
/** 可以提醒的購物車：還沒提醒過、放超過一小時（剛放的可能還在逛） */
export const dueCarts = (d, now = Date.now()) => (d?.carts || []).filter((c) => !c.reminded && now - c.at > HOUR);
/** 一次提醒好幾位：一位一位傳，只傳給說好的那幾位（「購物車提醒 全部」會連剛放的、提醒過的都傳）。剛結帳、別的地方提醒過的跳過 */
export const remindCarts = (list) => send(async (api) => {
  let n = 0;
  const miss = [], skip = [];
  for (const c of list) {
    try { if (readReply(await api.cmd(CMD.cart(c.uid), expectOf({ cart: c.uid }))).ok) n++; else miss.push(c.name); }
    catch (e) { if (!e?.data?.stale) throw e; skip.push(c.name); }
  }
  const text = [n ? `提醒了 ${n} 位客人` : "", skip.length ? `${skip.join("、")}剛剛結帳了、或已經提醒過，沒有再傳` : "", miss.length ? `LINE 沒有傳到${miss.join("、")}，要自己跟他說` : ""].filter(Boolean).join("\n");
  return { ok: n > 0 || !miss.length, text };
});
/** 代購的單不走指令：直接改狀態、物流單號、運費通知、備註、補哪一張。o＝畫面上那張單；notify＝照狀態傳 LINE 給客人 */
export const actDg = (o, patch, notify = true) => {
  const { id, v } = typeof o === "string" ? { id: o } : o, sure = Object.keys(patch).join() !== "memo";      // 備註只有自己看，不用比對
  return send(async (api) => {
    const r = await api.dg({ id, notify, ...(v && sure && !justMe(id) ? { v } : {}), ...patch });
    return { ok: true, told: !!r.sent, text: r.sent ? "已更新，也通知客人了" : "已更新", order: r.order };
  }, { mark: patch.status ? { id, now: patch.status } : null, touch: [id] });
};
/** 回客人的許願。w＝畫面上那一筆；reply＝{ st, reply, pid }（js/data/wishrules.js 的 checkReply 整理過的）。別的地方剛改過就不做 */
export const replyWish = (w, reply) => send(async (api) => {
  const r = await api.wish({ uid: w.uid, id: w.id, was: `${w.st}|${w.rat || 0}`, ...reply });
  if (r.wish) {
    told.set(`${w.uid}|${w.id}`, { w: r.wish, at: Date.now() });
    if (S().data) office.set({ data: settle(S().data) });          // 接下來要是拿不到新資料（網路斷了），畫面上這一個也已經是回好的樣子
  }
  return { ok: true, told: !!r.sent, wish: r.wish };
});
/** 客人附的照片（沒有就空的） */
export const wishPic = (w) => (w?.pic ? w.img || src?.wishPic?.(w.uid, w.id) || "" : "");
/** 改會員等級（設成會員從今天算一個月） */
export const setTier = (uid, tier) => send(async (api) => ({ ok: true, text: await api.tier(uid, tier) }));
/** 示範資料回到一開始的樣子（正式的訂單不會動到） */
/** 示範的訂單重來。回傳：拿回重設之前的 */
export async function resetOffice() {
  if (LIVE) return () => {};
  const back = (await open()).reset(), again = () => { seen.clear(); told.clear(); didAt.clear(); return refresh({ force: true }); };
  await again();
  return () => { back(); return again(); };
}
/** 示範：假裝有客人剛下了一張單 */
export const demoOrder = async () => { const api = await open(); const id = api.arrive?.(); await refresh({ force: true }); return id; };
