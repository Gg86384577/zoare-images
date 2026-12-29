// 客人看到的店面：印哪些字、放哪些商品、用什麼顏色。五種樣子怎麼排，在 ios/Zoare/Mall/StoreFace.swift。
// 規則跟網頁版同一份（app/js/seller/face.js、looks.js）；這裡印出來的字客人都看得到：不能有進貨價、廠商、代號、批發條件。
import { hasCut, noPhoto } from "../../../app/js/core/shot.js";
import { CUTS } from "../../../app/js/data/cuts.js";
import { EDGES } from "../../../app/js/data/edges.js";
import { inksOf } from "../../../app/js/data/palette.js";
import { badgeFor } from "../../../app/js/data/copy.js";
import { seller } from "../../../app/js/data/seller.js";
import { titleParts } from "../../../app/js/shop/parts.js";
import { ntNum } from "../../../app/js/seller/kit.js";
import { linkShop } from "../../../app/js/seller/buyflow.js";
import { SAMPLE_STORE } from "../../../app/js/seller/gate.js";
import { artOf } from "../../../app/js/seller/paint.js";
import { DEFAULT_LOOK, monoText, sectionOf, signOfLook, styleOfLook, withPreset, wordOf } from "../../../app/js/seller/looks.js";
import { SEARCH_FROM, barsOf, catOf, catsOfShop, cellsOf, fewSay, footSay, hiddenWhy, howSteps, inOrder, infoOf, picksOf, saidSay, shopNow, signFit, spareOf, starSize, whenText } from "../../../app/js/seller/face.js";
import { artSrc, flat, strokesOf } from "../svg.js";
import { later, light, shot } from "./card.js";

/* ---------- 顏色、圖案、招牌的外框 ---------- */

const INK = { c: "--c", cInk: "--c-ink", c2: "--c2", c2Ink: "--c2-ink", cW: "--c-w", c2W: "--c2-w", cT: "--c-t", pale: "--c-pale", board: "--c-board", pop: "--pop", chalk: "--c-chalk" };
export const inkOf = (color) => { const v = inksOf(color); return Object.fromEntries(Object.entries(INK).map(([k, n]) => [k, v[n]])); };

/** 封面圖案的四支筆，每種樣子不一樣（跟 app/css/store.css 的 --p1…--p4 一樣） */
const CREAM = "#f7f3e9";
const pensOf = (style, i) => (style === "mini" ? { a: i.cT, b: i.c2, c: i.pop, w: "#ffffff" } : style === "menu" ? { a: i.chalk, b: CREAM, c: i.chalk, w: CREAM } : { a: i.cT, b: i.cT, c: i.cT, w: i.cT });
const drawn = new Map();
/** 封面圖案（畫布 400×240）一筆一筆 */
export function artFor(pattern, style, color) {
  const key = `${pattern}/${style}/${color}`;
  if (!drawn.has(key)) { if (drawn.size > 60) drawn.clear(); drawn.set(key, strokesOf(artOf(pattern), pensOf(style, inkOf(color)))); }
  return drawn.get(key);
}

/** 花朵、星芒、票券的外框：d 路徑、box 畫布 [x, y, 寬, 高]、round 邊要磨圓多少。圓形、圓角、拱門 Swift 自己畫 */
const RIM = {
  flower: ["M31.4 17.8A18.6 18.6 0 0 1 68.6 17.8A18.6 18.6 0 0 1 87.1 50A18.6 18.6 0 0 1 68.6 82.2A18.6 18.6 0 0 1 31.4 82.2A18.6 18.6 0 0 1 12.9 50A18.6 18.6 0 0 1 31.4 17.8z", [0, 0, 100, 100], 0],
  burst: ["M50 3.5L58.3 13.4L70.2 8.1L73.4 20.7L86.4 21L83.8 33.7L95.3 39.7L87.5 50L95.3 60.3L83.8 66.3L86.4 79L73.4 79.3L70.2 91.9L58.3 86.6L50 96.5L41.7 86.6L29.8 91.9L26.6 79.3L13.6 79L16.2 66.3L4.7 60.3L12.5 50L4.7 39.7L16.2 33.7L13.6 21L26.6 20.7L29.8 8.1L41.7 13.4z", [1, 1, 98, 98], 5],
  ticket: ["M12 6h76a12 12 0 0 1 12 12v21a11 11 0 0 0 0 22v21a12 12 0 0 1-12 12h-76a12 12 0 0 1-12-12v-21a11 11 0 0 0 0-22v-21a12 12 0 0 1 12-12z", [0, 6, 100, 88], 0],
};
const rims = Object.fromEntries(Object.entries(RIM).map(([id, [d, box, round]]) => [id, { d: flat(d), box, round }]));

/** 招牌：自己的圖，或用店名的字畫一個。底色、字的顏色每種樣子不一樣 */
export function markOf(shop) {
  const { look, logo, store } = shop, i = inkOf(look.color), style = styleOfLook(look.style).id;
  const [fill, ink] = style === "mini" ? [i.c, i.cInk] : style === "menu" ? [i.chalk, i.board] : [i.c2, i.c2Ink];
  return { photo: look.logo.mode === "photo" && logo ? light(logo) : null, text: monoText(look, store.name), shape: look.logo.shape, rim: rims[look.logo.shape] || null, sign: signOfLook(look).id, fill, ink };
}

/* ---------- 商品 ---------- */

const edges = new Map();
/** 手剪的白邊：路徑＋它的畫布多大（長邊 200，跟照片同一個比例） */
function edgeOf(item) {
  if (!EDGES[item.id] || !CUTS[item.id]) return null;
  if (!edges.has(item.id)) { const [w, h] = CUTS[item.id], k = 200 / Math.max(w, h); edges.set(item.id, { d: flat(EDGES[item.id]), w: Math.round(w * k * 10) / 10, h: Math.round(h * k * 10) / 10 }); }
  return edges.get(item.id);
}
/** 店裡的商品照。沒有照片、讀不到的換成畫的小卡（spare）：這是 VIP 自己的店，不能出現我們的標誌 */
export function shotIn(item) {
  const s = shot(item), spare = later(`tile|${item.id}|${item.name}`, () => artSrc(spareOf(item)));
  return noPhoto(item) ? { ...s, src: spare } : { ...s, spare };
}
/** 店裡的一張商品卡。id 是上架的代號（按了要開哪一款），item 是商品代號 */
export function goods(v, { look, opened = true, edge = true } = {}) {
  const { item, room } = v, b = badgeFor(item), out = room.left === 0;
  return {
    id: v.listing.id, item: item.id, name: item.name, shot: shotIn(item), edge: edge && hasCut(item) ? edgeOf(item) : null, wear: item.line === "women", from: b.text, few: fewSay(room), out,
    price: v.price, long: ntNum(v.price).length > 3, when: whenText(item), said: saidSay(room, wordOf(look.word)), marks: room.promised, act: out ? "ask" : opened ? "buy" : "shut",
  };
}

/* ---------- 一整家店 ---------- */

/** 要畫哪一家：now 現在這家｜new 還沒開（開店時邊選邊看）｜gate 還不能開的人看的樣子 */
function shopFor({ from, preset, keep, color, name, samples }) {
  if (from === "gate") return shopNow({ look: DEFAULT_LOOK, store: SAMPLE_STORE, samples: true });
  const s = seller.get();
  let look = from === "new" ? DEFAULT_LOOK : s.look;
  if (preset) look = { ...withPreset(look, preset), ...(keep ? { color: look.color } : {}) };
  if (color) look = { ...look, color };
  return shopNow({ look, store: from === "new" ? { ...SAMPLE_STORE, name: name || SAMPLE_STORE.name } : undefined, samples });
}

/**
 * w 店面多寬（縮圖一律 390 排好再縮小）｜live 真的能按：照開店、休息印字，不放樣品｜peek 只畫門面和前幾款（一鍵換風格的小圖）｜most 商品最多放幾款（縮圖看不到那麼下面）
 * cat、q 客人點了哪一類、正在找什麼｜link 客人點連結進來的（都是直接下單）｜from、preset、keep、color、name：換一套裝潢看看，還沒存
 */
export function face({ w = 390, live = false, samples = !live, peek = false, most = 0, cat = "", q = "", from = "now", preset = "", keep = false, color = "", name: said = "", link = false } = {}) {
  const now = shopFor({ from, preset, keep, color, name: said, samples }), shop = link ? linkShop(now) : now, { store, look } = shop;
  const style = styleOfLook(look.style), word = wordOf(look.word), name = store.name || "我的商城", W = Math.max(320, Math.min(480, w)), opened = store.open || !live;
  const views = inOrder(shop.views), cats = catsOfShop(shop), info = infoOf(shop).map(([k, v]) => ({ k, v })), big = signFit(name, look, W), photo = look.cover.mode === "photo" && shop.cover ? light(shop.cover) : null;
  const card = (v) => goods(v, { look, opened, edge: style.cut === "edge" });

  // 小誌、雜誌：主打的第一款當封面，其他的放在封面下面
  const picks = look.sections.find((s) => s.id === "pick")?.on ? picksOf(shop) : [], first = style.star ? picks[0] : null, rest = first ? picks.slice(1) : picks;
  let star = null;
  if (first) {
    const b = style.head === "zine" ? starSize(first.item, W - 20, big.fs * 0.62) : starSize(first.item, W, big.fs * 0.42);
    star = { goods: card(first), cells: cellsOf(titleParts(first.item).t), w: b.sw, h: b.sh, lap: b.lap, fs: b.fs, rows: b.rows, tall: b.h, top: b.top };
  }

  const find = q.trim().toLowerCase(), shown = cat && cats.includes(cat) ? cat : "";
  const hits = views.filter((v) => (!shown || catOf(v.item) === shown) && (!find || `${v.item.name}${v.item.series || ""}${v.item.type || ""}`.toLowerCase().includes(find)));
  const few = (list) => (most ? list.slice(0, most) : list).map(card);
  const groups = () => (style.group && !shown && !find && cats.length > 1 ? cats.map((c) => ({ name: c, cards: few(hits.filter((v) => catOf(v.item) === c)) })).filter((g) => g.cards.length) : hits.length ? [{ name: null, cards: few(hits) }] : []);
  const PART = {
    notice: () => ({ text: look.notice.trim() }),
    pick: () => ({ groups: [{ name: null, cards: rest.map(card) }] }),
    cats: () => ({ cats, cat: shown }),
    all: () => ({ note: `${hits.length} 款`, search: views.length >= SEARCH_FROM, groups: groups(), none: !views.length ? "商品準備中，過幾天再來看看" : hits.length ? null : find ? `找不到「${q.trim()}」，換個字試試` : "這一類現在沒有商品" }),
    how: () => ({ steps: howSteps(shop) }),
    about: () => ({ text: look.about.trim() }),
    line: () => ({ text: store.lineId }),
  };
  const part = (id) => ({ id, title: sectionOf(id).name, note: null, text: null, cats: null, cat: null, steps: null, groups: null, search: false, none: null, ...PART[id]() });
  const parts = peek ? [{ ...part("all"), search: false, note: null, groups: [{ name: null, cards: views.slice(first ? 1 : 0, look.layout === "one" ? 2 : 5).map(card) }] }]
    : look.sections.filter((s) => s.on && !hiddenWhy(s.id, shop) && !(s.id === "pick" && !rest.length)).map((s) => part(s.id));

  return {
    id: style.id, sign: signOfLook(look).id, layout: look.layout, ink: inkOf(look.color), name, rows: big.rows, fs: Math.round(big.fs * 10) / 10, mark: markOf(shop),
    cover: { photo, id: look.cover.pattern, art: photo ? [] : artFor(look.cover.pattern, style.id, look.color) },
    intro: store.intro || null, shut: !opened, info, month: `${new Date().getMonth() + 1} 月號`, count: views.length, code: style.head === "cover" ? { text: store.lineId || name, bars: barsOf(store.lineId || name) } : null,
    star, word: { id: word.id, name: word.name, short: word.short }, parts, foot: peek ? [] : footSay(views, name), peek,
  };
}
