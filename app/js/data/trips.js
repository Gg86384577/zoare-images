// ZOARÉ app — 我的貨什麼時候寄出
// 一張訂單會分好幾批寄（每個湊單組、現貨、預購各是一批）。這裡把訂單拆成一批一批，算出每一批走到哪、什麼時候寄。
//
// 日期只照店裡真的規則推，推不出來就說「要等什麼」，不亂寫日期：
//   日本批發       湊滿、向日本叫貨之後約 2–3 週到台灣，到了就寄 → 有叫貨日期才推得出日期
//   韓國、中國現貨   付款後約 1–2 週到台灣，到了就寄
//   代購           買到之後約 1–2 週到台灣，補完運費就寄
//   預購           還沒到廠商的出貨日：照那個時間寫，不推日期；過了出貨日：從那天開始算
import { mdTw as md, nt } from "../core/format.js";      // 日子一律照台灣的日期
import { ORIGIN, CANCELLED, daigouText, isComing, needsShipChoice, originOfGroup, shipAhead } from "./rules.js";
import { getItem } from "./catalog.js";

const DAY = 86400000;
export const LEAD = { pool: [14, 21], direct: [7, 14] };      // 幾天到台灣：湊單的從叫貨那天算、不用湊單的從付款那天算
const WEEKS = { pool: "約 2–3 週", direct: "約 1–2 週" };

/** 這一組有哪些商品。每一列記著自己的組（grp、pool）；舊訂單沒記的，算在不用湊單的那一組 */
export const linesOf = (o, g) => (o.lines || []).filter((l) => !l.plan && !l.fee && (l.grp || l.pool ? (l.grp || l.pool) === g.pool : g.state === "direct"));
/** 批發的預購：廠商什麼時候出貨 { ship 字, shipAt 日期 }（下單時記在這一列；沒記的看商品現在寫的）；不是預購回 null */
const preOf = (l) => { if (l.ship) return l; const it = getItem(l.id); return it?.line === "jp" && it.stock === "pre" && it.shipText ? { ship: it.shipText, shipAt: it.shipAt } : null; };

/**
 * 一批貨走到哪。step：
 *   pay 還沒付款｜check 核對付款中｜pool 湊單中｜full 湊滿了、正要叫貨｜way 在路上｜late 過了預計的日子還沒到
 *   ask 到了、等你選寄法或付運費｜keep 到了、等其他的一起寄｜here 到了、準備寄｜sent 寄出了
 * tag 小標（預計寄出、已寄出…）｜when 什麼時候寄（最大的字）｜why 為什麼是這個時間（小字）
 * from、to 推得出日期才有｜pct 要湊單的才有。fee：代購的運費單（有開才有）
 */
function trip(o, g, lines, now, fee) {
  const pooled = !!g && g.state !== "direct";
  const base = { id: `${o.id}/${g?.pool || o.line}`, order: o, group: g, lines, pool: pooled ? g.pool : "", label: g?.label || "" };
  const is = (step, tag, when, why, more) => ({ ...base, step, tag, when, why, ...more });
  // 從某一天起算推出一段日期；過了最後一天還沒到就老實說晚了
  const dated = (at, kind, why) => {
    const from = at + LEAD[kind][0] * DAY, to = at + LEAD[kind][1] * DAY;
    return now > to + DAY ? is("late", "預計寄出", "比預計晚", `${why}，過了預計的日子還沒到，一到就更新`, { from, to })
      : is("way", "預計寄出", `${md(from)}–${md(to)}`, `${why}，${WEEKS[kind]}到台灣，到了就寄`, { from, to });
  };
  const t = o.times || {}, paidAt = t.已付款 || o.at;
  // 湊單組裡有預購的：湊滿、叫貨了也要等廠商出貨。出貨日過了的不用等，從那天開始算
  const pre = pooled ? lines.map(preOf).filter(Boolean) : [], ahead = pre.filter((p) => shipAhead(p, now)), wait = ahead[0]?.ship || "";
  const allPre = ahead.length > 0 && ahead.length === lines.length, preNote = wait && !allPre ? `；預購的 ${wait}才出貨` : "", outAt = Math.max(0, ...pre.filter((p) => !ahead.includes(p)).map((p) => p.shipAt));
  const later = /確認/.test(wait) ? "等廠商給時間" : `${wait}以後`;

  if (o.status === "已出貨" || g?.state === "sh") {
    const at = (g?.state === "sh" && g.at) || t.已出貨;
    return is("sent", "已寄出", at ? md(at) : "已寄出", "寄到你選的 7-11，到店會收到簡訊", { from: at, to: at });
  }
  // 還沒付款、正在核對
  if (g?.state === "wait" || o.status === "待付款" || o.status === "已回報匯款") {
    const next = pooled ? "開始湊單" : o.line === "daigou" ? "幫你處理" : "安排出貨", pct = pooled ? { pct: g.pct } : {};
    return o.status === "已回報匯款" ? is("check", "核對付款中", `對到帳就${next}`, "不用再做什麼，對到帳會自己更新", pct) : is("pay", "還沒付款", `付款後才${next}`, "付完款記得回報後五碼", pct);
  }
  // 要湊單的，還沒到台灣
  if (g?.state === "pool") {
    const pct = Math.round(g.pct);
    if (g.defer) return is("pool", "下一批", "下一批湊滿後約 2–3 週", "這一批先讓給別人了，下一批湊滿就叫貨", { pct });
    return pct >= 100 ? is("full", "湊滿了", allPre ? later : "約 2–3 週後", `準備向日本叫貨，到台灣就寄${preNote}`, { pct: 100 })
      : is("pool", "湊單中", allPre ? later : "湊滿後約 2–3 週", `還差 ${100 - pct}% 就向日本叫貨${preNote}`, { pct });
  }
  if (g?.state === "po") {
    const at = g.at || t.已叫貨 || paidAt, said = `已向日本叫貨（${md(at)}）`;
    return allPre ? is("way", "預計寄出", later, /確認/.test(wait) ? `${said}，廠商確認出貨時間後會更新` : `${said}，廠商 ${wait}出貨，再約 2–3 週到台灣`) : dated(Math.max(at, outAt), "pool", said + (outAt > at ? `，廠商 ${md(outAt)} 出貨` : "") + preNote);
  }

  // 到台灣了
  if (g?.state === "arr" || (o.status === "已到貨" && !(g && isComing(o, g)))) {
    const at = g?.at || t.已到貨, day = at ? `${md(at)} 到的` : "";
    if (o.line === "daigou") {
      if (fee) return fee.status === "待付款" ? is("ask", "到台灣了", "等你付運費", `運費 ${nt(fee.total)} 還沒付款`) : fee.status === "已回報匯款" ? is("here", "到台灣了", "對到帳就寄", "正在核對你付的運費") : is("here", "到台灣了", "準備寄出", "運費收到了，包好就用 7-11 賣貨便寄");
      return o.feeNote ? is("ask", "到台灣了", "等你補運費", "秤好了，付完運費就寄") : is("here", "到台灣了", "補完運費就寄", "秤重後會通知你運費多少");
    }
    if (needsShipChoice(o)) return is("ask", "到台灣了", "等你選寄法", "先寄，還是等其他的到齊一起寄");
    if (o.ship === "together" && (o.groups || []).some((x) => isComing(o, x))) return is("keep", "到台灣了", "到齊一起寄", `${day ? `${day}，` : ""}先幫你留著`);
    return is("here", "到台灣了", "準備寄出", `${day ? `${day}，` : ""}包好就用 7-11 賣貨便寄`);
  }

  // 代購：預購的照商品寫的時間；其他的從買到那天算
  if (o.line === "daigou") {
    const own = daigouText(lines).all === "self", items = lines.map((l) => getItem(l.id)).filter((x) => x?.shipText), where = ORIGIN[getItem(lines[0]?.id)?.origin] || "日本";
    const pre = items.find((x) => shipAhead({ ship: x.shipText, shipAt: x.shipAt }, now)), out = Math.max(0, ...items.filter((x) => x !== pre).map((x) => x.shipAt || 0));
    if (t.已叫貨 && own) return dated(t.已叫貨, "direct", `${where}收到了（${md(t.已叫貨)}）`);
    // 預購的：買到了也要等官方出貨。出貨那天過了，就從那天開始算
    if (pre) return is("way", "預計寄出", `${pre.shipText}以後`, `${t.已叫貨 ? `已經買到（${md(t.已叫貨)}）` : "預購"}，官方 ${pre.shipText}出貨，再約 1–2 週到台灣`);
    if (t.已叫貨) return dated(Math.max(t.已叫貨, out), "direct", out > t.已叫貨 ? `官方 ${md(out)} 出貨` : `已經買到（${md(t.已叫貨)}）`);
    return own ? is("way", "預計寄出", `${where}收到後約 1–2 週`, `你在官網買好寄到${where}地址，我們再轉寄回來`) : is("way", "預計寄出", "買到後約 1–2 週", "正在幫你買，買到會更新日期");
  }
  // 不用湊單的：預購照廠商的時間；限量現貨沒有固定天數；其他從付款那天算
  const from = ORIGIN[originOfGroup(g || {}) || getItem(lines[0]?.id)?.origin] || "";
  const ordered = g?.po ? `已${from ? `向${from}` : ""}叫貨（${md(g.po)}）` : "";
  if (shipAhead(g, now)) return /確認/.test(g.ship) ? is("way", "預計寄出", "等廠商給時間", `${ordered || "預購"}，廠商確認出貨時間後會更新`)
    : is("way", "預計寄出", `${g.ship}以後`, `${ordered || "預購"}，${from}廠商 ${g.ship}出貨，再約 1–2 週到台灣`);
  if (g?.pool === "clr") return is("way", "預計寄出", "備好貨就寄", `限量現貨，${g.po ? `已經調貨（${md(g.po)}）` : "不用湊單"}`);
  const start = g?.po || paidAt, out = g?.ship ? g.shipAt : 0;
  return out > start ? dated(out, "direct", `${from}廠商 ${md(out)} 出貨`) : dated(start, "direct", ordered || (from ? `從${from}寄來` : "備貨中"));
}

/** 一張訂單拆成幾批。會員方案、素材包、補運費不用寄；取消的沒有東西要寄。fee：這張單的運費單（代購才有） */
export function tripsOf(o, now = Date.now(), fee) {
  if (!o || o.status === CANCELLED) return [];
  const lines = (o.lines || []).filter((l) => !l.plan && !l.fee), groups = o.groups || [];
  if (!lines.length) return [];
  if (groups.length < 2) return [trip(o, groups[0], lines, now, fee)];
  return groups.map((g) => trip(o, g, linesOf(o, g), now)).filter((x) => x.lines.length);
}

/** 一張訂單什麼時候寄出，一句話。推得出日期才有（好幾批就寫最早到最晚）；推不出來是空的 */
export function etaOf(o, now = Date.now()) {
  const all = tripsOf(o, now), way = all.filter((t) => t.step === "way" && t.from);
  if (!way.length || way.length < all.length) return "";
  return `預計 ${md(Math.min(...way.map((t) => t.from)))}–${md(Math.max(...way.map((t) => t.to)))} 寄出`;
}

const ORDER = ["ask", "here", "keep", "late", "way", "sent"];
const KEEP_SENT = 7 * DAY;                                      // 寄出超過一週的不用再放在最上面

/** 同一張單、同一句話的（兩組同一天叫貨、兩組都到了等你選寄法）合成一列，不要重複寫 */
function sameTrip(list) {
  const rows = new Map();
  for (const t of list) {
    const key = [t.order.id, t.step, t.when, t.why].join("|"), r = rows.get(key);
    if (!r) { rows.set(key, { ...t, lines: [...t.lines], labels: t.label ? [t.label] : [] }); continue; }
    r.id += "+" + t.id;
    r.lines.push(...t.lines);
    if (t.label) r.labels.push(t.label);
  }
  for (const r of rows.values()) {
    const [a, ...rest] = r.labels, names = rest.map((x) => x.replace(/^湊單組\s*/, ""));
    r.label = !a ? "" : rest.length > 1 ? `${a} 等 ${r.labels.length} 組` : [a, ...names].join("、");
  }
  return [...rows.values()];
}

/**
 * 我的貨：{ pools 還在湊單的（同一組合成一條，快滿的排前面；nth＝排第幾位，不知道是 Infinity）, ships 知道什麼時候寄的（要你處理的、最快寄的排前面）, unpaid 還沒付款的訂單 }
 */
export function myGoods(orders, now = Date.now()) {
  const fees = new Map(orders.filter((o) => o.ref && o.status !== CANCELLED).map((o) => [o.ref, o]));
  const all = orders.flatMap((o) => tripsOf(o, now, fees.get(o.id))), pools = new Map(), place = (t) => t.group.nth || Infinity;
  for (const t of all) if (t.step === "pool" || t.step === "full") {
    const p = pools.get(t.pool);
    if (p) { p.lines.push(...t.lines); if (!p.orders.includes(t.order)) p.orders.push(t.order); p.pct = Math.max(p.pct, t.pct); p.nth = Math.min(p.nth, place(t)); }
    else pools.set(t.pool, { ...t, lines: [...t.lines], orders: [t.order], nth: place(t) });
  }
  const ships = sameTrip(all.filter((t) => ORDER.includes(t.step) && !(t.step === "sent" && now - (t.to || 0) > KEEP_SENT)))
    .sort((a, b) => ORDER.indexOf(a.step) - ORDER.indexOf(b.step) || (a.to || Infinity) - (b.to || Infinity));
  return { pools: [...pools.values()].sort((a, b) => b.pct - a.pct), ships, unpaid: orders.filter((o) => o.status === "待付款" && tripsOf(o, now).length) };
}
