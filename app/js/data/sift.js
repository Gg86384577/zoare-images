// 逛逛的條件：怎麼排、可以篩什麼、篩完剩哪幾個。只算資料、不碰畫面，網頁（js/shop/browse.js）和手機原生版可以用同一份。
import { listItems, catsOf, getPool } from "./catalog.js";
import { ORIGIN, priceOf } from "./rules.js";
import { BANDS, bandOf } from "./size.js";
import { TONES, tonesOf } from "./cloth.js";

export const SORTS = [
  { id: "hot", name: "熱賣", note: "大家最近買最多的排前面" },
  { id: "new", name: "最新", note: "最新上架的排前面" },
  { id: "price-asc", name: "價格低到高", note: "便宜的排前面" },
  { id: "price-desc", name: "價格高到低", note: "貴的排前面" },
  { id: "closing", name: "快結單", note: "最快收單的排前面" },
];
/** 這一區有哪幾種排法：沒有熱賣排名的就不說「熱賣」，沒有結單時間的就不放「快結單」。第一個是預設的 */
export function sortsOf(line) {
  const all = listItems({ line });
  return SORTS.filter((s) => (s.id === "hot" ? all.some((it) => it.hot) : s.id === "closing" ? all.some((it) => it.deadline || it.dg?.closeAt) : true));
}

const WEAR = ["XS", "S", "M", "L", "XL", "XXL", "F"];                    // 衣服的尺寸照這個順序排；F＝單一尺寸
export const wearName = (s) => (s === "F" ? "單一尺寸" : s);

/** 價格分幾段（看到的是哪一種價格，就照哪一種分） */
const CUTS = { jp: [100, 300, 500], women: [1000, 2000] };
const money = (n) => `NT$${n.toLocaleString("en-US")}`;
const pricesOf = (line) => { const c = CUTS[line] || []; return c.length ? [{ id: `0-${c[0]}`, name: `${money(c[0])} 以下` }, ...c.slice(1).map((b, i) => ({ id: `${c[i]}-${b}`, name: `${money(c[i])}–${b.toLocaleString("en-US")}` })), { id: `${c[c.length - 1]}-`, name: `${money(c[c.length - 1])} 以上` }] : []; };
const inPrice = (id, p) => { const [a, b] = id.split("-").map(Number); return p > a && (!b || p <= b); };

/** 哪一種東西（只有批發分）：照這個順序排 */
const THINGS = ["絨毛娃娃", "吊飾・鑰匙圈", "盒玩・盲盒", "包袋・收納", "文具", "生活雜貨", "襪子", "雨傘雨具"];

/** 什麼條件都沒有 */
export const blank = (line) => ({ cat: "", look: "", kind: "", stock: "", origin: "", band: "", size: "", tone: "", price: "", pool: "", sort: catsOf(line).length ? sortsOf(line)[0]?.id || "new" : "new" });
const KEYS = ["cat", "look", "kind", "stock", "origin", "band", "size", "tone", "price"];
/** 有沒有加條件（排序不算） */
export const picked = (c) => !!c.pool || KEYS.some((k) => c[k]);

/** 每一種條件：這個商品算不算 */
const testsOf = (tier) => ({
  kind: (it, id) => it.type === id,
  stock: (it, id) => it.stock === id,
  origin: (it, id) => it.origin === id,
  band: (it, id) => bandOf(it) === id,
  size: (it, id) => !!it.sizes?.includes(id),
  tone: (it, id) => tonesOf(it.colors).includes(id),
  price: (it, id) => (id === "ask" ? !!it.quote : !it.quote && inPrice(id, priceOf(it, tier))),
  cat: (it, id) => (it.cats || [it.cat]).includes(id),
});

/** 照條件找。q＝搜尋的字，tier＝現在看到的是哪一種價格 */
export function sift(line, c, q = "", { tier = "none" } = {}) {
  const t = testsOf(tier), keep = !c.tone && !c.price ? undefined : (it) => (!c.tone || t.tone(it, c.tone)) && (!c.price || t.price(it, c.price));
  return listItems({ line, cat: c.cat || undefined, type: c.kind || undefined, stock: c.stock || undefined, origin: c.origin || undefined, band: c.band || undefined, size: c.size || undefined, pool: c.pool || undefined, q: [q, c.look].filter(Boolean).join(" ") || undefined, keep, sort: c.sort, fold: true });
}

/**
 * 篩選面板裡有哪幾組：[{ key, title, note, opts: [{ id, name, n 選了會有幾款, dot 色點 }] }]。
 * 這一區只有一種的（全部都是現貨）那一組就不放；沒有那一種的選項也不放。
 * 商品可能有兩萬個：只走一遍，每個商品看它差哪幾個條件，剛好只差這一組的才算進這一組的數字
 */
export function groupsOf(line, c, q = "", { tier = "none" } = {}) {
  const all = listItems({ line }), women = line === "women", t = testsOf(tier), some = (key, id) => all.some((it) => t[key](it, id));
  const make = (key, title, opts, note) => ({ key, title, note, opts: opts.filter((o) => some(key, o.id)).map((o) => ({ ...o, hits: new Set() })) });
  const out = [
    ...(women ? [make("tone", "顏色", TONES), make("size", "尺寸", WEAR.map((s) => ({ id: s, name: wearName(s) })))] : []),
    ...(line === "jp" ? [make("kind", "哪一種東西", THINGS.map((name) => ({ id: name, name }))), make("stock", "現貨、預購", [{ id: "now", name: "現貨" }, { id: "pre", name: "預購" }]), make("band", "東西多大", BANDS.map(([id, name]) => ({ id, name })), "照最長的那一邊分。")] : []),
    make("price", "價格", [...pricesOf(line), ...(women ? [{ id: "ask", name: "私訊報價" }] : [])]),
    make("origin", "從哪裡出貨", Object.entries(ORIGIN).map(([id, name]) => ({ id, name }))),
    ...(women ? [make("cat", "系列", catsOf(line).map((x) => ({ id: x.id, name: x.name.replace(/（.*）$/, "") })))] : []),
  ].filter((g) => g.opts.length > 1);
  const keys = Object.keys(t).filter((k) => c[k] && (k !== "cat" || women)), bare = new Set();
  for (const it of listItems({ line, cat: women ? undefined : c.cat || undefined, pool: c.pool || undefined, q: [q, c.look].filter(Boolean).join(" ") || undefined })) {
    const off = keys.filter((k) => !t[k](it, c[k])), id = it.famKey ? `同款 ${it.famKey}` : it.id;
    if (off.length > 1) continue;
    for (const g of out) if (!off.length || off[0] === g.key) for (const o of g.opts) if (t[g.key](it, o.id)) o.hits.add(id);
    if (line === "jp" && (!off.length || off[0] === "band") && !bandOf(it)) bare.add(id);
  }
  for (const g of out) { g.opts = g.opts.map(({ hits, ...o }) => ({ ...o, n: hits.size })); if (g.key === "band" && bare.size) g.note += `另外有 ${bare.size.toLocaleString("en-US")} 款廠商還沒給尺寸，選了大小就看不到。`; }
  return out;
}

/** 現在加了哪些條件：[{ key, name }]。cat 在批發、代購是上面那排分類，不算在這裡 */
export function chosen(line, c) {
  const name = { kind: c.kind, stock: { now: "現貨", pre: "預購" }[c.stock], origin: c.origin && `${ORIGIN[c.origin]}出貨`, band: BANDS.find(([id]) => id === c.band)?.[1], size: c.size && (c.size === "F" ? "單一尺寸" : `尺寸 ${c.size}`),
    tone: TONES.find((t) => t.id === c.tone)?.name, price: c.price === "ask" ? "私訊報價" : pricesOf(line).find((p) => p.id === c.price)?.name, cat: line === "women" && catsOf(line).find((x) => x.id === c.cat)?.name.replace(/（.*）$/, ""), pool: c.pool && getPool(c.pool)?.label.replace(/^少量・/, "") };
  return ["pool", "cat", "kind", "stock", "tone", "size", "band", "price", "origin"].filter((k) => c[k] && name[k]).map((key) => ({ key, name: name[key] }));
}
