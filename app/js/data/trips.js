// ZOARÉ app — 我的貨什麼時候寄出
// 一張訂單會分好幾批寄（每個湊單組、現貨、預購各是一批）。這裡把訂單拆成一批一批，算出每一批走到哪、什麼時候寄。
//
// 日期只照店裡真的規則推，推不出來就說「要等什麼」，不亂寫日期：
//   日本批發       湊滿、向日本叫貨之後約 2–3 週到台灣，到了就寄 → 有叫貨日期才推得出日期
//   韓國、中國現貨   付款後約 1–2 週到台灣，到了就寄
//   代購           買到之後約 1–2 週到台灣，補完運費就寄
//   預購           照廠商給的出貨時間寫，不推日期
import { md } from "../core/format.js";
import { ORIGIN, CANCELLED, daigouText, needsShipChoice, originOfGroup } from "./rules.js";
import { getItem } from "./catalog.js";

const DAY = 86400000;
export const LEAD = { pool: [14, 21], direct: [7, 14] };      // 幾天到台灣：湊單的從叫貨那天算、不用湊單的從付款那天算
const WEEKS = { pool: "約 2–3 週", direct: "約 1–2 週" };
const COMING = ["wait", "pool", "po"];                          // 這一組還沒到台灣

/**
 * 一批貨走到哪。step：
 *   pay 還沒付款｜check 核對付款中｜pool 湊單中｜full 湊滿了、正要叫貨｜way 在路上｜late 過了預計的日子還沒到
 *   ask 到了、等你選寄法｜keep 到了、等其他的一起寄｜here 到了、準備寄｜sent 寄出了
 * tag 小標（預計寄出、已寄出…）｜when 什麼時候寄（最大的字）｜why 為什麼是這個時間（小字）
 * from、to 推得出日期才有｜pct 要湊單的才有
 */
function trip(o, g, lines, now) {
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
    return pct >= 100 ? is("full", "湊滿了", "約 2–3 週後", "準備向日本叫貨，到台灣就寄", { pct: 100 })
      : is("pool", "湊單中", "湊滿後約 2–3 週", `還差 ${100 - pct}% 就向日本叫貨`, { pct });
  }
  if (g?.state === "po") { const at = g.at || t.已叫貨 || paidAt; return dated(at, "pool", `已向日本叫貨（${md(at)}）`); }

  // 到台灣了
  if (o.status === "已到貨" || g?.state === "arr") {
    const at = g?.at || t.已到貨, day = at ? `${md(at)} 到的` : "";
    if (o.line === "daigou") return is("here", "到台灣了", "補完運費就寄", "秤重後會通知你運費多少");
    if (needsShipChoice(o)) return is("ask", "到台灣了", "等你選寄法", "先寄，還是等其他的到齊一起寄");
    if (o.ship === "together" && (o.groups || []).some((x) => COMING.includes(x.state))) return is("keep", "到台灣了", "到齊一起寄", `${day ? `${day}，` : ""}先幫你留著`);
    return is("here", "到台灣了", "準備寄出", `${day ? `${day}，` : ""}包好就用 7-11 賣貨便寄`);
  }

  // 代購：預購的照商品寫的時間；其他的從買到那天算
  if (o.line === "daigou") {
    if (t.已叫貨) return dated(t.已叫貨, "direct", daigouText(lines).all === "self" ? `日本收到了（${md(t.已叫貨)}）` : `已經買到（${md(t.已叫貨)}）`);
    const pre = lines.map((l) => getItem(l.id)?.shipText).find(Boolean);
    if (daigouText(lines).all === "self") return is("way", "預計寄出", "日本收到後約 1–2 週", "你在官網買好寄到日本地址，我們再轉寄回來");
    return pre ? is("way", "預計寄出", `${pre}以後`, "預購，日本出貨後約 1–2 週到台灣") : is("way", "預計寄出", "買到後約 1–2 週", "正在幫你買，買到會更新日期");
  }
  // 不用湊單的：預購照廠商的時間；限量現貨沒有固定天數；其他從付款那天算
  const from = ORIGIN[originOfGroup(g || {}) || getItem(lines[0]?.id)?.origin] || "";
  if (g?.ship) return /確認/.test(g.ship) ? is("way", "預計寄出", "等廠商給時間", "預購，廠商確認出貨時間後會更新")
    : is("way", "預計寄出", `${g.ship}以後`, `預購，${from}廠商 ${g.ship}出貨，再約 1–2 週到台灣`);
  if (g?.pool === "clr") return is("way", "預計寄出", "備好貨就寄", "限量現貨，不用湊單");
  return dated(paidAt, "direct", from ? `從${from}寄來` : "備貨中");
}

/** 一張訂單拆成幾批。會員方案、素材包不用寄；取消的沒有東西要寄 */
export function tripsOf(o, now = Date.now()) {
  if (!o || o.status === CANCELLED) return [];
  const lines = (o.lines || []).filter((l) => !l.plan), groups = o.groups || [];
  if (!lines.length) return [];
  if (groups.length < 2) return [trip(o, groups[0], lines, now)];
  // 每一列記著自己的組（grp）；舊訂單沒記，要湊單的看 pool，其他的都算不用湊單那一組
  const mine = (g) => lines.filter((l) => (l.grp || l.pool ? (l.grp || l.pool) === g.pool : g.state === "direct"));
  return groups.map((g) => trip(o, g, mine(g), now)).filter((x) => x.lines.length);
}

/** 一張訂單什麼時候寄出，一句話。推得出日期才有（好幾批就寫最早到最晚）；推不出來是空的 */
export function etaOf(o, now = Date.now()) {
  const all = tripsOf(o, now), way = all.filter((t) => t.step === "way" && t.from);
  if (!way.length || way.length < all.length) return "";
  return `預計 ${md(Math.min(...way.map((t) => t.from)))}–${md(Math.max(...way.map((t) => t.to)))} 寄出`;
}

const ORDER = ["ask", "here", "keep", "late", "way", "sent"];
const KEEP_SENT = 7 * DAY;                                      // 寄出超過一週的不用再放在最上面

/**
 * 我的貨：{ pools 還在湊單的（同一組合成一條，快滿的排前面）, ships 知道什麼時候寄的（要你處理的、最快寄的排前面）, unpaid 還沒付款的訂單 }
 */
export function myGoods(orders, now = Date.now()) {
  const all = orders.flatMap((o) => tripsOf(o, now)), pools = new Map();
  for (const t of all) if (t.step === "pool" || t.step === "full") {
    const p = pools.get(t.pool);
    if (p) { p.lines.push(...t.lines); if (!p.orders.includes(t.order)) p.orders.push(t.order); p.pct = Math.max(p.pct, t.pct); }
    else pools.set(t.pool, { ...t, lines: [...t.lines], orders: [t.order] });
  }
  const ships = all.filter((t) => ORDER.includes(t.step) && !(t.step === "sent" && now - (t.to || 0) > KEEP_SENT))
    .sort((a, b) => ORDER.indexOf(a.step) - ORDER.indexOf(b.step) || (a.to || Infinity) - (b.to || Infinity));
  return { pools: [...pools.values()].sort((a, b) => b.pct - a.pct), ships, unpaid: orders.filter((o) => o.status === "待付款" && tripsOf(o, now).length) };
}
