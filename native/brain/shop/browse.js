// 逛逛：搜尋、分類、篩選、排序。條件由 Swift 拿著，這裡照條件找商品；商品可能有兩萬款，一次給一段（from、n）。
import { session, liveTier } from "../../../app/js/data/session.js";
import { listItems, catsOf, seriesOf, getPool, catalogReady, lineMissing } from "../../../app/js/data/catalog.js";
import { ORIGIN, TIERS, CLR_MIN, WOMEN_MIN } from "../../../app/js/data/rules.js";
import { BANDS, bandOf } from "../../../app/js/data/size.js";
import { sells } from "../../../app/js/data/sells.js";
import { card, shot } from "./card.js";
import { LINES, lineOf } from "./home.js";

const SORTS = [["hot", "熱賣", "大家最近買最多的排前面"], ["new", "最新", "最新上架的排前面"], ["price-asc", "價格低到高", "便宜的排前面"], ["price-desc", "價格高到低", "貴的排前面"], ["closing", "快結單", "最快收單的排前面"]];
const WEAR = ["XS", "S", "M", "L", "XL", "XXL", "F"], wearName = (s) => (s === "F" ? "單一尺寸" : s);

let last = { key: "", list: [] };                    // 同一組條件往下滑的時候不用重找
const find = (line, c, over = {}) => { const x = { ...c, ...over }; return listItems({ line, cat: x.cat || undefined, stock: x.stock || undefined, origin: x.origin || undefined, band: x.band || undefined, size: x.size || undefined, pool: x.pool || undefined, q: x.q || undefined, sort: x.sort || "hot", fold: true }); };

export function browse({ line, cat = "", q = "", sort = "hot", stock = "", origin = "", band = "", size = "", pool = "", n = 40 } = {}) {
  const at = lineOf(line || session.get().line).id;
  if (!catalogReady()) return { line: at, lines: LINES, ready: false, missing: false, title: "", count: 0, all: 0, items: [], cats: [], sorts: [], picks: [], sizes: null, note: null, pool: null, empty: null };
  const all = listItems({ line: at }), women = at === "women", tier = liveTier();
  const c = { cat, q: q.trim(), sort, stock, origin, band: women ? "" : band, size: women ? size : "", pool };
  const list = find(at, c);
  last = { key: JSON.stringify([at, c]), list };
  const catName = catsOf(at).find((x) => x.id === cat)?.name, poolName = getPool(pool)?.label.replace(/^少量・/, "") || "";
  const stocks = [["now", "現貨"], ["pre", "預購"]].filter(([id]) => all.some((it) => it.stock === id)), origins = Object.keys(ORIGIN).filter((o) => all.some((it) => it.origin === o));
  const filtered = !!(cat || stock || origin || c.band || c.size || pool);
  const sized = women ? all.some((it) => it.sizes?.length) : all.some((it) => bandOf(it));
  const base = sized ? find(at, c, { band: "", size: "" }) : [];
  const loose = !list.length && filtered ? find(at, c, { cat: "", stock: "", origin: "", band: "", size: "", pool: "" }).length : 0;
  return {
    line: at, lines: LINES, ready: true, missing: lineMissing(at),
    title: c.q ? `「${c.q}」` : catName || (pool ? poolName : `全部${lineOf(at).short}`), within: c.q && catName ? `在「${catName}」裡找` : null,
    count: list.length, all: listItems({ line: at, fold: true }).length, filtered: filtered || !!c.q,
    items: list.slice(0, n).map((it) => card(it, { tier })),
    cats: catsOf(at).map((x) => ({ id: x.id, name: x.name, shot: shot({ id: x.img.replace(/^.*\/|\.\w+$/g, ""), img: x.img }) })),
    sorts: SORTS.filter(([id]) => id !== "closing" || all.some((it) => it.deadline || it.dg?.closeAt)).map(([id, name, note]) => ({ id, name, note })),
    picks: [...(at !== "daigou" && stocks.length > 1 ? stocks.map(([id, name]) => ({ key: "stock", id, name })) : []), ...(origins.length > 1 ? origins.map((o) => ({ key: "origin", id: o, name: `${ORIGIN[o]}出貨` })) : [])],
    sizes: sized ? { key: women ? "size" : "band", title: women ? "要哪個尺寸" : "東西多大", word: women ? "尺寸" : "大小", all: base.length,
      opts: (women ? WEAR.filter((s) => all.some((it) => it.sizes?.includes(s))).map((s) => [s, wearName(s), base.filter((it) => it.sizes?.includes(s)).length]) : BANDS.map(([id, name]) => [id, name, base.filter((it) => bandOf(it) === id).length])).map(([id, name, k]) => ({ id, name, n: k, note: !women && id === "s" ? `${k} 款・吊飾、徽章這種` : `${k} 款` })),
      note: women ? "選了尺寸，只會看到有那個尺寸的款式。" : `照最長的那一邊分。${(() => { const k = base.filter((it) => !bandOf(it)).length; return k ? `另外有 ${k} 款廠商還沒給尺寸，選了大小就看不到它們。` : ""; })()}` } : null,
    pool: pool ? { id: pool, name: poolName } : null,
    note: cat === "clr" ? { lead: `專區混搭滿 ${CLR_MIN} 件`, text: "就能下單，不用會員、不用湊單。限量，賣完就沒有了。", go: null, tier: null }
      : women ? { lead: `每款 ${WOMEN_MIN} 件起`, text: "，可以混顏色、混尺寸。付款後約 1–2 週到台灣。", go: null, tier: null }
        : at === "daigou" ? { lead: "代購分兩次付", text: "：現在付商品款或代購費，到貨秤重後再補運費。", go: "help", tier: null }
          : { lead: "", text: TIERS[tier].rule, go: sells() || tier !== "none" ? "member" : null, tier: { id: tier, name: TIERS[tier].name } },
    empty: list.length ? null : { title: c.q ? `找不到「${c.q}」` : "這個條件下沒有商品", text: loose ? `拿掉篩選的話有 ${loose} 款。` : c.q ? "換個說法試試，例如 IP 的名字或「吊飾」「盲盒」。" : "換一個分類或拿掉篩選看看。", loose,
      others: c.q ? LINES.filter((l) => l.id !== at).map((l) => ({ id: l.id, name: l.name, n: listItems({ line: l.id, q: c.q, fold: true }).length })).filter((x) => x.n) : [], ideas: c.q ? seriesOf(at).slice(0, 4).map((s) => s.name) : [] },
  };
}
/** 帶著條件來的（從首頁、商品頁）：要換到哪一條線才找得到 */
export function browseStart({ cat = "", q = "", pool = "", line = "" } = {}) {
  const now = line || session.get().line, home = pool ? "jp" : catsOf().find((c) => c.id === cat)?.line || now;
  if (q && !listItems({ line: home, q }).length) return { line: LINES.find((l) => listItems({ line: l.id, q }).length)?.id || home };
  return { line: home };
}
