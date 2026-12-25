// 後台：客人的訂單卡在哪、輪到你做什麼。寫什麼字、哪一張單放哪裡、每一張確認面板，都跟網頁同一份（console/officesay.js、officeask.js）；
// 這裡只把它排成 Swift 好讀的樣子。訂單、湊單組不整份給 Swift：按鈕上只帶編號，按了再回來這裡找。
import { hm, nt, num, sp } from "../../../app/js/core/format.js";
import {
  PERIODS, cleanCode, connect, daysOf, demoOrder, dueCarts, isDemo, isFee, lineUrl, lookup, office, oldLinks, orderOf, poolSheet, refOf, refresh, shipSheet, stageOf, todoOf, waitOf, wake, wishPic, wishesOf,
} from "../../../app/js/data/office.js";
import { fixLink, hostOf } from "../../../app/js/data/wishrules.js";
import { ASK, FAIL, failSay, feeOf, isLong, lineSay, liveOf, startOf, tidy } from "../../../app/js/console/officeask.js";
import {
  GONE, HOME, NODATA, OLD, ORDER, ORDERS, PAY, PAYSET, PEOPLE, PLATS, POOL, POOLS, SALES, SHIP, STAGES, TRY, WISHES,
  barsOf, bookOf, bulkSay, cartRow, cartsIn, chipsOf, diffSay, feeFor, freshSay, heroOf, linesOf, mainOf, missSay, moneyOf, moreOf, moreSay, orderSub, ordersNone, ordersOf, peekOf, peopleIn, peopleNone, periodAt, personOf, personRow,
  poolIn, poolOf, poolsOf, remindSay, restOf, shipNow, shipOf, stageIn, stampOf, stepsOf, thumbsOf, tilesOf, todoRow, topOf, trySay, whereCopy, whereOf, wishRow,
} from "../../../app/js/console/officesay.js";
import { nav, restart } from "../shim/app.js";
import { toast } from "../shim/sheet.js";
import { hide, shot } from "../shop/card.js";
import { tag } from "./kit.js";

/* ------------------------------------------------------------------ 每一頁都有的 */

/** 有沒有資料（key＝還沒連上、wait＝正在拿、err＝打不開）、幾點更新的、是不是示範、這次少讀到什麼 */
const state = () => { const s = office.get(); return { state: s.data ? "ok" : !s.key ? "key" : s.err ? "err" : "wait", fresh: freshSay(s), busy: !!s.busy, demo: isDemo, miss: missSay(s.data), err: s.err || "" }; };
/** 一頁：on＝上面那些，d＝內容（還沒有資料＝null） */
const page = (draw) => (p = {}) => { const d = office.get().data; return { on: state(), d: d ? draw(d, p) : null }; };
const kv = (rows) => rows.map(([k, v]) => ({ k, v })), words = ([title, text]) => ({ title, text });
const tagOf = (stage) => tag([STAGES[stage].cls, STAGES[stage].label]);
/** 有照片（或認得是哪個商品）的才給 */
const photo = (l) => (l && (l.img || l.id) ? shot(l) : null);
const pics = (lines, max) => { const { list, more } = thumbsOf(lines, max); return { pics: list.map(shot), more }; };

/* ------------------------------------------------------------------ 按鈕 */

const wishId = (w) => `${w.uid}|${w.id}`;
/** 每一種面板用哪個編號找東西（沒寫的都是訂單）；more＝再細一點：哪一家廠商、第幾樣、打好的字 */
const KEY = { ordered: (p) => p.m, invite: (p) => p.m, tier: (c) => c.uid, cart: (c) => c.uid, wish: wishId, pay: (id) => id, newsOff: (i) => String(i), carts: () => "", many: () => "", news: () => "" }, MORE = { newsOff: (i, x) => x.t };
/** officesay.js 的 { ask: [哪一張面板, …] } 或 { go: [哪一頁, 參數] } → Swift 的一顆按鈕 */
function press(x) {
  if (x?.go) return { ask: "", at: "", more: "", go: x.go[0], params: x.go[1] || {} };
  if (!x?.ask) return null;
  const [kind, ...a] = x.ask;
  return { ask: kind, at: KEY[kind] ? KEY[kind](...a) : a[0].id, more: String((MORE[kind] ? MORE[kind](...a) : a[1]) ?? ""), go: "", params: {} };
}
const tap = (...ask) => press({ ask });
/** 編號 → 那張面板要的東西；已經不在了＝null */
function things(kind, at, more) {
  const d = office.get().data, one = (x, ...rest) => (x ? [x, ...rest] : null);
  if (!d || !Object.hasOwn(ASK, kind)) return null;
  switch (kind) {
    case "many": case "news": return [];
    case "carts": { const list = dueCarts(d); return list.length ? [list] : null; }
    case "pay": return PAY[at] ? [at, more] : null;
    case "newsOff": { const i = (d.settings?.news || []).findIndex((x) => x.t === more); return i < 0 ? null : [i, { t: more }]; }
    case "ordered": case "invite": return one(poolIn(d, at));
    case "here": case "cost": return one((d.pools?.batches || []).find((b) => b.id === at));
    case "tier": return one((d.customers || []).find((c) => c.uid === at));
    case "cart": return one((d.carts || []).find((c) => c.uid === at));
    case "wish": return one(wishesOf(d).all.find((w) => wishId(w) === at));
    case "qty": { const o = orderOf(d, at); return o?.lines[Number(more)] ? [o, Number(more)] : null; }
    case "ship": return one(orderOf(d, at), more || "全部");
    default: return one(orderOf(d, at));
  }
}

/* ------------------------------------------------------------------ 動手前的確認 */

/* 打開的面板：Swift 給一個號碼，這裡記住那時候的那張單。他看到什麼就照什麼做（伺服器會比對版本），中間資料換新了，面板也不會自己變 */
const held = new Map();
let working = false;
function hold({ no, kind, at = "", more = "" }) {
  if (held.has(no)) return held.get(no);
  const a = things(kind, at, more);
  if (!a) return null;
  const h = { p: ASK[kind](...a), at, more };
  held.set(no, h);
  if (held.size > 8) held.delete(held.keys().next().value);
  return h;
}
/** 他填的（全部是字）→ officeask.js 要的樣子：幾件是數字 */
const read = (p, form) => { const v = { ...startOf(p), ...form }; for (const f of p.fields || []) v[f.id] = f.kind === "step" ? Number(v[f.id]) || 0 : String(v[f.id] ?? ""); return v; };
/** 邊填邊變的：每一格下面那句、要不要出現、會不會傳 LINE */
function now(p, v) {
  const line = typeof p.line === "function" ? p.line(v) : p.line;
  return {
    rows: Object.fromEntries((p.fields || []).map((f) => { const x = liveOf(f, v); return [f.id, { hint: x.hint || "", bad: !!x.bad, show: !f.when || !!f.when(v), clean: f.kind === "code" ? cleanCode(v[f.id]) : "" }]; })),
    line: line === undefined ? null : lineSay(line, isDemo),
  };
}
const field = (f) => ({ id: f.id, kind: f.kind, label: f.label || "", eg: f.eg || "", unit: f.unit || "", keys: f.keys || "", caps: !!f.caps, quiet: !!f.quiet, code: !!f.code, two: !!f.two, rows: f.rows || 1, max: f.max || 0, list: (f.list || []).map(({ id, name, text }) => ({ id, name, text })) });

export function officeAsk({ no, kind, at, more }) {
  const h = hold({ no, kind, at, more });
  if (!h) return null;
  const { p } = h, v = startOf(p);
  return {
    title: sp(p.title), kv: kv((p.kv || []).filter((x) => x[1])), text: p.raw ? p.text || "" : sp(p.text || ""), pre: p.pre || "", note: p.note || "", box: p.box || null, fields: (p.fields || []).map(field), small: p.small || "",
    yes: p.yes, no: p.no || FAIL.no, doing: FAIL.doing, look: FAIL.look, start: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, String(x)])), now: now(p, v),
  };
}
export const officeNow = ({ no, form = {} }) => { const h = held.get(no); return h ? now(h.p, read(h.p, form)) : null; };
/** 打幾公斤 → 要收多少 */
export const officeFee = ({ kg = "" }) => ({ n: feeOf(kg) });

/**
 * 按下去。how：done 做好了（say 說的話、long 很長要開一張面板、leave 要離開哪一頁）｜fail 沒成功（look＝先看過再說，不能照舊再按）
 *   ｜bad 有一格要改（at 哪一格）｜say 提醒一句｜next 改開另一張面板｜gone 面板太久沒動
 */
async function officeGo({ no, form = {} }) {
  const out = (how, more = {}) => ({ how, say: "", icon: "", at: "", leave: "", long: false, look: false, next: null, ...more }), h = held.get(no);
  if (!h) return out("gone", { say: FAIL.say });
  if (working) return out("say", { say: FAIL.busy, icon: "hourglass" });
  const { p } = h, v = read(p, form), stop = p.stop?.(v);
  if (stop?.next) return out("next", { next: { ask: stop.next[0], at: h.at, more: "", go: "", params: {} } });
  if (stop?.say) return out("say", { say: stop.say, icon: "info" });
  if (stop) return out("bad", { at: stop.at, say: stop.why || "" });
  working = true;
  try {
    const r = await p.go(v);
    if (!r.ok) throw Object.assign(new Error(r.text || FAIL.say), { known: true });
    const leave = p.leave?.(r) || "", text = tidy(p.done(r, v)), long = isLong(text);
    held.delete(no);
    return out("done", { say: long ? text : text.replace(/\n+/g, "，"), long, leave });
  } catch (e) {
    if (!e?.known) console.error(e);
    return out("fail", { say: failSay(e), look: !!(e?.lost || e?.stale) });
  } finally { working = false; }
}

/* ------------------------------------------------------------------ 首頁 */

const chart = (days) => { const { ticks, bars, at } = barsOf(days); return { ticks: ticks.map(([y, t]) => ({ y, t })), at, bars }; };
const todo = (x) => { const { id, n, cls, say, word, text, go } = todoRow(x); return { id, n, k: cls.replace("is-", ""), say, word, text, press: press({ go }) }; };
export const officeHome = page((d) => {
  const h = heroOf(d), m = peekOf(d), old = oldLinks();
  return {
    title: HOME.title, hero: { n: h.n, word: h.word, text: h.text, sum: h.sum, btn: h.btn, stamp: h.stamp || "", miss: !!h.miss, press: press(h) },
    tiles: tilesOf(d), todo: { title: HOME.todo, rows: todoOf(d).slice(1).map(todo) }, wait: { title: HOME.wait, rows: waitOf(d).map(todo) },
    sold: { title: HOME.sold, rev: m.rev, facts: kv(m.facts), chart: chart(m.days) },
    rest: { title: HOME.rest, rows: restOf(d).map(([route, icon, title, text]) => ({ route, icon, title, text })), old: old ? OLD.map(([route, icon, title, text]) => ({ route, icon, title, text })) : [], demo: isDemo ? { title: TRY.title, text: TRY.text } : null, note: isDemo ? TRY.note : "" },
  };
});
/** 還沒連上：去 LINE 拿連結，貼上來 */
export const officeKey = () => ({ ...NODATA.key, steps: NODATA.steps, line: NODATA.line, url: lineUrl(), paste: NODATA.paste, label: NODATA.label, only: NODATA.only, oops: NODATA.err, again: NODATA.again, wait: NODATA.wait });

/* ------------------------------------------------------------------ 訂單 */

const orderRow = ({ o, stage }) => ({ id: o.id, name: o.name || "客人", tag: tagOf(stage), total: o.total, sub: orderSub(o), ...pics(o.lines, stage === "check" ? 4 : 6), quick: stage === "check" ? tap("paid", o) : null });
export const orders = page((d, { plat = "all", stage = "all", q = "", only = "", shown = 0 }) => {
  const p = { plat, stage, q, only }, { rows, note } = ordersOf(d, p), most = Math.max(ORDERS.page, shown);
  return {
    title: ORDERS.title, find: ORDERS.find, plats: PLATS.map(([id, name]) => ({ id, name, stage: stageIn(d, { ...p, plat: id }) })), chips: chipsOf(d, p), note, rows: rows.slice(0, most).map(orderRow),
    more: moreSay(rows.length, most, ORDERS.page, "筆"), none: rows.length ? null : words(ordersNone(q, isDemo)),
  };
});

/** was＝打開這一頁的時候在哪一步：在這一頁按到寄出，才蓋一個章 */
export const order = page((d, { id, was = "" }) => {
  const o = orderOf(d, id);
  if (!o) return { gone: words(GONE.order), one: null };
  const stage = stageOf(o, lookup(d)), main = mainOf(o, stage), t = topOf(o, stage, d), off = stage === "off", fee = isFee(o) ? feeFor(o, d) : null;
  return { gone: null, one: {
    id, stage, stamp: stampOf(was, stage, o), tag: tagOf(stage), kind: t.kind, name: o.name || "客人", total: o.total, say: t.say, road: t.road, main: main ? { label: main.label, press: press(main) } : null,
    diff: o.diff ? { text: diffSay(o), btn: ORDER.diff, press: tap("diff", o) } : null,
    steps: o.mst?.length && !o.memOnly && !off ? { title: ORDER.steps, first: ORDER.first, rows: stepsOf(o).map((g) => ({ name: g.m, text: g.text, pct: g.pct, done: g.done, press: press(g) })) } : null,
    fee: o.dg?.fee && !off ? { title: ORDER.fee, text: o.dg.fee } : null,
    ref: fee ? { title: ORDER.feeFor, id: fee.id, text: fee.text } : null,
    lines: fee ? null : { title: o.memOnly ? ORDER.mem : ORDER.lines, n: o.memOnly ? "" : `${num(o.qty)} 件`, icon: o.memOnly ? "crown" : "box", rows: linesOf(o).map((x) => ({ name: x.name, size: x.size || "", price: x.price, sub: x.sub, shot: photo(x.l), press: press(x) })) },
    place: o.memOnly || fee ? null : { title: ORDER.where, rows: kv(whereOf(o)), copy: whereCopy(o), said: ORDER.copied },
    book: { title: ORDER.book, rows: kv(bookOf(o)) }, memo: { title: o.memo ? ORDER.memo[0] : ORDER.memo[1], text: o.memo || ORDER.memo[2], own: !!o.memo, press: tap("memo", o) },
    more: { title: ORDER.more, rows: moreOf(o, stage, d).map((x) => ({ icon: x.icon, name: x.name, text: x.text, press: press(x) })) }, to: refOf(o),
  } };
});

/* ------------------------------------------------------------------ 叫貨 */

const poolRow = (p) => ({ m: p.m, name: p.name, shot: photo(p.first), full: p.full, direct: p.direct, pct: p.pct, n: p.n, unit: p.unit, text: p.text, code: p.code, tip: p.tip });
export const pools = page((d) => {
  const p = poolsOf(d), part = (id, title, list, count = true) => ({ id, title, n: count ? list.length : 0, rows: list.map(poolRow) });
  return {
    title: POOLS.title, say: p.say, parts: [part("full", POOLS.full, p.full), part("rest", POOLS.rest, p.rest), part("direct", POOLS.direct, p.direct, false)].filter((x) => x.rows.length), none: p.none ? words(POOLS.none) : null,
    batches: { title: POOLS.batches[0], sub: POOLS.batches[1], never: p.batches.length ? "" : POOLS.never, rows: p.batches.map((b) => ({ id: b.id, name: b.name, text: b.text, cost: b.cost, btn: b.btn, say: b.say, press: press(b) })) },
  };
});
export const pool = page((d, { m }) => {
  const p = poolIn(d, m);
  if (!p) return { gone: words(GONE.pool), one: null };
  const x = poolOf(d, p);
  return { gone: null, one: {
    m, name: x.name, tag: tag([x.cls, x.tag]), wait: x.wait, direct: x.direct, ready: !!p.ready, pct: x.pct, n: x.n, unit: x.unit, facts: kv(x.facts), from: x.from, code: x.code,
    items: { title: POOL.items, copy: poolSheet(p), said: POOL.copied, all: x.all, rows: x.items.map((i) => ({ name: i.name, jan: i.jan, n: i.n, shot: photo(i.i) })) },
    orders: { title: POOL.orders[0], sub: POOL.orders[1], rows: x.orders }, btns: x.btns.map((b) => ({ label: b.label, main: b.main, press: tap(b.kind, p) })),
  } };
});

/* ------------------------------------------------------------------ 寄貨 */

const shipRow = (x) => ({ id: x.o.id, name: x.o.name || "客人", text: x.text, ...pics(x.items, 4), word: x.word, press: x.word ? press(shipNow(x.o, x.direct)) : null });
export const ship = page((d) => {
  const p = shipOf(d), part = (id, title, list) => ({ id, title, n: list.length, rows: list.map(shipRow) }), [head, text, copy, paste] = SHIP.bulk;
  return {
    title: SHIP.title, say: p.say, none: p.ready.length ? null : words(SHIP.none), parts: [part("ready", SHIP.ready, p.ready), part("direct", SHIP.direct, p.direct), part("hold", SHIP.hold, p.hold)].filter((x) => x.rows.length),
    bulk: p.ready.length && p.bulk > 1 ? { head, text, copy, paste, sheet: shipSheet(d), said: bulkSay(p.bulk), press: tap("many") } : null,
  };
});

/* ------------------------------------------------------------------ 客人 */

export const people = page((d, { tab = "", q = "", shown = 0 }) => {
  const carts = tab === "carts", list = carts ? cartsIn(d) : peopleIn(d, q), most = Math.max(PEOPLE.page, shown), due = dueCarts(d);
  return {
    title: PEOPLE.title, tabs: PEOPLE.tabs, find: PEOPLE.find, rows: carts ? [] : list.slice(0, most).map(personRow), more: carts ? "" : moreSay(list.length, most, PEOPLE.page, "位"),
    carts: carts ? list.map((c) => ({ ...cartRow(c), press: tap("cart", c) })) : [], due: carts && due.length > 1 ? { label: remindSay(due.length), press: tap("carts", due) } : null, none: list.length ? "" : peopleNone(carts, q),
  };
});
export function person({ uid }) {
  const d = office.get().data, c = (d?.customers || []).find((x) => x.uid === uid);
  if (!c) return null;
  const x = personOf(d, c);
  return { name: c.name, kv: kv(x.kv), rows: x.rows, none: x.rows.length ? "" : PEOPLE.none, btn: PEOPLE.tier, press: tap("tier", c) };
}

/* ------------------------------------------------------------------ 許願 */

/** 客人附的照片。正式版的網址裡有老闆的鑰匙：只給代號，要畫的時候才拿，也不留在手機裡 */
const wishShot = (w) => { const src = wishPic(w); return !src ? null : src.startsWith("http") ? { src: hide(`wish-${wishId(w)}`, src), cut: false, r: 1, pg: "lemon" } : shot({ img: src }); };
export const wishes = page((d, { tab = "", shown = 0 }) => {
  const all = wishesOf(d), done = tab === "done", list = done ? all.done : all.open, most = Math.max(WISHES.page, shown);
  return {
    title: WISHES.title, sub: WISHES.sub, tabs: WISHES.tabs, note: list.length ? WISHES.note(done) : "", none: list.length ? null : words(WISHES.none(done)), more: moreSay(list.length, most, WISHES.page, "個"), lost: WISHES.lost, gone: WISHES.gone,
    rows: list.slice(0, most).map((w) => { const url = fixLink(w.link) || ""; return { id: wishId(w), ...wishRow(w), shot: wishShot(w), url, host: url ? hostOf(url) : "", press: tap("wish", w) }; }),
  };
});

/* ------------------------------------------------------------------ 營業額 */

export const sales = page((d, { period = "" }) => {
  const id = PERIODS[periodAt(period)][0], m = moneyOf(d, id), days = daysOf(d);
  return {
    title: SALES.title, periods: PERIODS.map(([k, name]) => ({ id: k, name })), at: id, sold: m.sold, rev: m.rev, profit: m.profit, nums: m.nums.map(([n, t]) => ({ n, t })),
    days: { title: SALES.days, chart: chart(days), table: SALES.table, rows: [...days].reverse().map((x) => ({ k: x.day, v: nt(x.v) })) },
    best: { title: SALES.best, rows: m.best.map((x, i) => ({ no: i + 1, name: x.n, n: `${num(x.q)} 件`, shot: photo(x) })) }, mem: { title: SALES.mem, rows: kv(m.mem) }, miss: m.miss, note: SALES.note,
  };
});

/* ------------------------------------------------------------------ 收款資料、公告 */

export const payset = page((d) => {
  const s = d.settings, news = s?.news || [];
  return {
    title: PAYSET.title, sub: PAYSET.sub, first: PAYSET.first, miss: s ? null : words(PAYSET.miss), again: NODATA.again,
    pays: s ? ["bank", "linepay"].map((id) => ({ id, label: PAY[id].label, hint: PAY[id].hint, save: PAY[id].save, text: String(s[id] || "") })) : [],
    news: s ? { title: PAYSET.news, none: news.length ? "" : PAYSET.none, add: PAYSET.add, press: tap("news"), rows: news.map((x, i) => ({ t: x.t, d: x.d, press: tap("newsOff", i, x) })) } : null,
  };
});

/* ------------------------------------------------------------------ 做事 */

export const officeActs = {
  officeGo,
  /** 打開後台的哪一頁：沒有資料就拿，放超過一分鐘的重新拿 */
  officeWake: () => wake(),
  /** 右上角的重新整理 */
  async officeFresh() {
    await refresh();
    const s = office.get();
    if (s.err) toast(s.err, { icon: "alert", ms: 3200 }); else if (s.data) toast(`更新好了，${hm(s.at)}`);
  },
  /** 把 LINE 的那則回覆貼上來。連上了重新打開一次：原本那邊交代過的事也會搬過來（console/boot.js） */
  officeLink({ text = "" }) {
    if (!connect(text)) return { ok: false, why: String(text).trim() ? NODATA.bad : NODATA.none };
    restart();
    return { ok: true, why: "" };
  },
  /** 原本的後台、代購後台：網址裡有鑰匙，按了才給 */
  officeOld: ({ id }) => oldLinks()?.[id] || "",
  /** 示範：假裝有客人下單 */
  async officeTry() {
    const id = await demoOrder(), o = orderOf(office.get().data, id);
    if (o) toast(trySay(o), { icon: "cart", action: TRY.go, onAction: () => nav.push("order", { id }) });
  },
};

/* 從別的 app 切回來：正在看後台的話，放超過一分鐘的重新拿 */
const PAGES = new Set(["office", "orders", "order", "pools", "pool", "ship", "people", "wishes", "sales", "payset"]);
document.addEventListener("visibilitychange", () => { if (!document.hidden && PAGES.has(nav.route)) wake(); });
