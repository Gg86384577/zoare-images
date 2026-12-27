// 逛逛：搜尋、分類、篩選、排序。條件由手機拿著（關鍵字 q 三區共用，其他的每一區各記各的：by＝{ 哪一區: { 條件 } }），這裡照條件找商品；商品可能有兩萬款，一次給一段（n）。
// 條件怎麼算跟網頁版同一份（app/js/data/sift.js），字也照網頁版（app/js/shop/browse.js）。
import { session, liveTier } from "../../../app/js/data/session.js";
import { listItems, catsOf, seriesOf, getPool, catalogReady, lineMissing } from "../../../app/js/data/catalog.js";
import { TIERS, CLR_MIN, WOMEN_MIN } from "../../../app/js/data/rules.js";
import { shelves, womenLooks, WISH_SAY } from "../../../app/js/data/front.js";
import { sortsOf, blank, picked, sift, groupsOf, chosen } from "../../../app/js/data/sift.js";
import { sells } from "../../../app/js/data/sells.js";
import { num } from "../../../app/js/core/format.js";
import { FIND } from "../../../app/js/shop/topbar.js";
import { card, phrase, shot } from "./card.js";
import { LINES, lineOf } from "./home.js";

const ALL = { jp: "全部商品", women: "全部女裝", daigou: "全部代購" };
const KITTEN = { jp: "ip", women: "women", daigou: "dg" };
const wish = (line) => ({ title: WISH_SAY.title.join("\n"), text: WISH_SAY.text.join("\n"), go: WISH_SAY.go, src: `media/cats/wish-${KITTEN[line]}.webp` });

/** 手機給的條件 → 這一區用得到的；沒選過怎麼排，就照這一區預設的 */
function wantOf(line, x) {
  const c = blank(line);
  for (const k of Object.keys(c)) if (k !== "sort" && typeof x[k] === "string") c[k] = x[k];
  if (sortsOf(line).some((s) => s.id === x.sort)) c.sort = x.sort;
  if (line !== "women") c.look = "";
  return c;
}

export function browse({ line, q = "", n = 24, by, ...one } = {}) {
  const at = lineOf(line || session.get().line).id, none = { line: at, lines: LINES, find: FIND[at], wish: wish(at) };
  if (!catalogReady()) return { ...none, ready: false, missing: false, title: "", within: null, count: 0, items: [], shelf: { key: "cat", on: "", pics: false, list: [] }, sorts: [], sort: "", chosen: [], note: null, empty: null };
  const women = at === "women", tier = liveTier(), c = wantOf(at, by?.[at] || one), text = q.trim(), key = women ? "look" : "cat";
  const list = sift(at, c, text, { tier });
  const shelf = women ? womenLooks().map((t) => ({ id: t.q, name: t.name, n: t.list.length, item: null })) : [{ id: "", name: "全部", n: listItems({ line: at, fold: true }).length, item: null }, ...shelves(at)];
  const now = shelf.find((x) => x.id && x.id === c[key])?.name || c[key], poolName = getPool(c.pool)?.label.replace(/^少量・/, "") || "", sorts = sortsOf(at);
  return {
    ...none, ready: true, missing: lineMissing(at),
    title: text ? `「${text}」` : now || (c.pool ? poolName : ALL[at]), within: text && now ? `在「${now}」裡找` : null, count: list.length,
    items: list.slice(0, n).map((it) => card(it, { tier })),
    shelf: { key, on: c[key], pics: shelf.filter((x) => x.item).length >= 6, list: shelf.map((x) => ({ id: x.id, name: x.name, n: x.n, shot: x.item ? shot(x.item) : null })) },
    sorts: sorts.length > 1 ? sorts.map(({ id, name, note }) => ({ id, name, note })) : [], sort: c.sort,
    chosen: chosen(at, c),
    note: noteOf(at, c, tier),
    empty: list.length ? null : emptyOf(at, c, text, tier),
  };
}
/** 這一區怎麼買，一句話 */
function noteOf(at, c, tier) {
  if (c.cat === "clr") return { lead: `專區混搭滿 ${CLR_MIN} 件`, text: phrase("就能下單，不用會員、不用湊單。限量，賣完就沒有了。"), go: null, tier: null };
  if (at === "women") return { lead: `每款 ${WOMEN_MIN} 件起`, text: phrase("，可以混顏色、混尺寸。付款後約 1–2 週到台灣。"), go: null, tier: null };
  if (at === "daigou") return { lead: "代購分兩次付", text: phrase("：現在付商品款或代購費，到貨秤重後再補運費。"), go: "help", tier: null };
  return { lead: "", text: phrase(TIERS[tier].rule), go: sells() || tier !== "none" ? "member" : null, tier: { id: tier, name: TIERS[tier].name } };
}
/** 找不到：說為什麼，給出路（拿掉條件、別區有、大家常找的） */
function emptyOf(at, c, q, tier) {
  const loose = picked(c) ? sift(at, { ...blank(at), sort: c.sort }, q, { tier }).length : 0;
  return {
    title: q ? `找不到\n「${q}」` : "這個條件下\n沒有商品", loose, go: loose ? `拿掉條件（${num(loose)} 款）` : "看全部商品",
    text: phrase(loose ? `拿掉條件的話有 ${num(loose)} 款。` : q ? (at === "women" ? "換個說法試試，例如「大衣」「針織」。" : "換個說法試試，例如 IP 的名字，或「吊飾」「盲盒」。") : "換一個分類，或拿掉條件看看。"),
    others: q ? LINES.filter((l) => l.id !== at).map((l) => ({ id: l.id, n: listItems({ line: l.id, q, fold: true }).length, name: l.name })).filter((x) => x.n).map((x) => ({ id: x.id, text: `看${x.name}的 ${num(x.n)} 款` })) : [],
    ideas: q && at !== "daigou" ? seriesOf(at).filter((s) => !/雜貨$/.test(s.name)).slice(0, 5).map((s) => s.name) : [],
  };
}

/** 篩選面板：每一組條件、選了會剩幾款。要把每個商品都看過一次，所以面板開著的時候才問 */
export function sifting({ line, q = "", by, ...one } = {}) {
  const at = lineOf(line || session.get().line).id, c = wantOf(at, by?.[at] || one), tier = liveTier(), text = q.trim();
  const groups = catalogReady() ? groupsOf(at, c, text, { tier }).map((g) => ({ key: g.key, title: g.title, note: g.note || null, on: c[g.key], opts: g.opts.map((o) => ({ id: o.id, name: o.name, n: o.n, dot: o.dot || null })) })) : [];
  return { groups, count: catalogReady() ? sift(at, c, text, { tier }).length : 0, any: picked(c) };
}

/** 帶著條件來的（從首頁、商品頁）：要換到哪一區才找得到，那一區換成哪些條件 */
export function browseStart({ cat: want = "", clr = false, look = "", q = "", pool = "", line = "", sort = "" } = {}) {
  const cat = clr ? "clr" : want, now = line || session.get().line, home = pool ? "jp" : catsOf().find((c) => c.id === cat)?.line || now, text = q.trim();
  const at = text && !listItems({ line: home, q: text }).length ? LINES.find((l) => listItems({ line: l.id, q: text }).length)?.id || home : home;
  return { line: at, q: text, want: { cat, look: at === "women" ? look : "", pool, sort: sortsOf(at).some((s) => s.id === sort) ? sort : "" } };
}
