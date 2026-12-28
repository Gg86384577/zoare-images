// 我的商城 — 店面長什麼樣子。
// 客人看到的店、裝潢頁的即時預覽、「一鍵換風格」的小圖，都從這裡畫，才不會預覽一個樣、客人看到另一個樣。
//   live 有給＝真的可以點（客人看到的店）；沒給＝只給看的縮圖：裡面沒有按鈕，鍵盤和旁白都不會停在上面。
//
// 五種樣子是五種印刷品（looks.js 的 STYLES）：小誌、雜誌、特賣傳單、選物店、黑板菜單。
// 門面（最上面那一段）五種各自排；下面的公告、主打、分類、商品、怎麼買……是同一套零件，樣子在 css/store.css。
// 這裡印出來的字客人都看得到：不能有進貨價、廠商、代號、批發條件。

import { html, svg, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { bump, flip } from "../core/motion.js";
import { Stamp, Tally } from "../core/print.js";
import { Shot, hasCut, shotRatio } from "../core/shot.js";
import { tileOf } from "./tile.js";
import { applyInks } from "../data/palette.js";
import { badgeFor, arriveText } from "../data/copy.js";
import { hotItems } from "../data/catalog.js";
import { seller, listingsView, picOf, preview, stockOf } from "../data/seller.js";
import { titleParts } from "../shop/parts.js";
import { ntHead, ntNum } from "./kit.js";
import { styleOfLook, wordOf, sectionOf, signOfLook, monoText } from "./looks.js";
import { coverArt } from "./paint.js";

/** 商品多到這個數字，才放搜尋框 */
export const SEARCH_FROM = 8;
/** 直排的字：一個字一格自己往下排（有些裝置的字型直排會擠在一起）；英文數字連在一起放一格 */
export const cellsOf = (text) => (String(text).match(/[\x21-\x7e]+|\s+|./gu) || []).filter((c) => c.trim());
const upright = (text) => cellsOf(text).map((c) => html`<i class=${c.length > 1 ? "is-run" : ""}>${c}</i>`);

/* ------------------------------------------------------------------ 要畫的資料 */

/** 店裡沒有半件商品時，預覽先拿幾款熱賣的當樣品，才看得出這個樣子長怎樣（只用在預覽） */
function sampleViews() {
  return hotItems("jp", 6).map((item) => ({ listing: { id: `sample-${item.id}` }, item, price: preview(item).price, room: { left: null, promised: 0 }, sample: true }));
}

/** 現在這家店：shopNow()＝存好的樣子；shopNow({ look })＝換一套裝潢看看；store＝還沒開店時先給店名；samples＝沒商品時用樣品撐場面 */
export function shopNow({ look, store, samples = false } = {}) {
  // 每週自動去背的照片只有首頁、逛街用：客人的手機點連結進店裡看到的是原本的照片，這裡也要一樣
  const s = seller.get(), views = listingsView({ onlyOn: true }).map((v) => (v.item.cut ? { ...v, item: { ...v.item, cut: null } } : v));
  return { store: store || s.store, look: look || s.look, views: views.length || !samples ? views : sampleViews(), pickups: s.pickups.filter((p) => p.on), deadlineText: s.deadlineText, logo: picOf("logo"), cover: picOf("cover") };
}

/** 客人看到的分類：女裝和自己賣的衣服放一起，代購自己一類，其他照商品種類 */
export const catOf = (item) => (item.line === "women" ? "衣服" : item.line === "daigou" ? "代購" : item.type || "其他");
export const catsOfShop = (shop) => [...new Set(shop.views.map((v) => catOf(v.item)))];
const soldOut = (v) => v.room.left === 0;
/** 還有貨的排前面，賣完的排最後 */
export const inOrder = (views) => [...views.filter((v) => !soldOut(v)), ...views.filter(soldOut)];
/** 主打：他自己挑的優先；沒挑就放最新的三款（商品太少就不重複放） */
export function picksOf(shop) {
  const chosen = shop.look.featured.map((id) => shop.views.find((v) => v.item.id === id)).filter(Boolean);
  return chosen.length ? inOrder(chosen) : shop.views.length >= 4 ? inOrder(shop.views).slice(0, 3) : [];
}

/** 這一段客人現在看不看得到；看不到就回一句為什麼（裝潢頁提醒用） */
export function hiddenWhy(id, shop) {
  if (id === "notice" && !shop.look.notice.trim()) return "還沒寫，客人看不到這段";
  if (id === "pick" && !picksOf(shop).length) return "商品夠 4 款會自動放，也可以自己挑";
  if (id === "cats" && catsOfShop(shop).length < 2) return "商品有兩類以上才會出現";
  if (id === "about" && !shop.look.about.trim()) return "還沒寫，客人看不到這段";
  if (id === "line" && !shop.store.lineId) return "還沒填 LINE ID，客人看不到這段";
  return "";
}

const waysOf = (pickups) => pickups.map((p) => `${p.name}${p.fee ? ` ${nt(p.fee)}` : ""}`).join("、");
/** 門面上那一小張表：結單、取貨、LINE（沒有的不寫） */
export const infoOf = (shop) => [["結單", shop.deadlineText], ["取貨", waysOf(shop.pickups)], ["LINE", shop.store.lineId]].filter(([, v]) => v);
/** 圖上那一小條：完售、剩幾件（剩 5 件以內才寫） */
export const fewSay = (room) => (room.left === 0 ? "已完售" : room.left > 0 && room.left <= 5 ? `剩 ${room.left} 件` : "");
/** 已經喊了幾件；按鈕寫「喊 +1」的叫喊，其他的叫訂 */
export const saidSay = (room, word) => (room.promised > 0 ? `已${word.id === "plus" ? "喊" : "訂"} ${room.promised} 件` : "");
/** 最下面那兩句：從哪裡寄、誰負責 */
export function footSay(views, name) {
  const foreign = views.filter((v) => !(v.item.own && v.item.origin === "tw")).length;
  return [...(views.length && foreign ? [`${foreign === views.length ? "商品都從國外寄來，不是台灣現貨" : "除了寫「台灣現貨」的，其他商品都從國外寄來"}。到貨時間寫在每個商品裡。`] : []), `商品、價格和寄送都由「${name}」負責。`];
}
/** 「怎麼買」三步：照按鈕的字、結單日、取貨方式寫，改了設定這裡就跟著變 */
export function howSteps({ look, pickups, deadlineText }) {
  const first = `選好商品，按「${wordOf(look.word).name}」，選要幾件`;
  const ways = pickups.map((p) => `${p.name}（${p.fee ? `運費 ${nt(p.fee)}` : "免運費"}）`).join("、");
  return [first, "填名字和聯絡方式，送出訂單", `${deadlineText ? `${deadlineText} 結單。` : ""}店家會聯絡你，告訴你金額和付款方式`, ways ? `商品到了就通知你：${ways}` : "商品到了就通知你怎麼拿"];
}

/* ------------------------------------------------------------------ 招牌字、招牌、封面 */

/** 這套裝潢的 class：店面、從店裡打開的面板都用這一串 */
export const lookClass = (look) => `store-${styleOfLook(look.style).id} sign-${signOfLook(look).id}`;
/** 把他選的顏色套到元素上（跟 app 的顏色分開） */
export const paintLook = (el, look) => applyInks(el, look.color);

/** 一行字有多寬（單位：一個中文字的字級）。復古那套的字比較瘦 */
const widthOf = (text, sign) => [...text].reduce((n, c) => n + (c.codePointAt(0) < 0x2e80 ? (/[ilj1I.,!' ]/.test(c) ? 0.32 : /[mwMW@&]/.test(c) ? 0.9 : 0.63) : 1) * sign.w, 0);
/** 太長的店名分成兩行：從空白或中間切，英文字不切開 */
function halve(name, sign) {
  const bits = name.match(/[\x21-\x7e]+|\s+|./gu) || [name];
  let best = null;
  for (let i = 1; i < bits.length; i++) {
    const a = bits.slice(0, i).join("").trim(), b = bits.slice(i).join("").trim();
    if (!a || !b) continue;
    const w = Math.max(widthOf(a, sign), widthOf(b, sign)) + (/\s|[・｜|]/.test(bits[i]) ? -0.6 : 0);
    if (!best || w < best.w) best = { w, rows: [a, b] };
  }
  return best ? best.rows : [name];
}
/** 五種門面的店名各留多寬：[左右共留多少, 最大的字, 小於這個就分兩行] */
export const SIGN_FIT = { zine: [14, 150, 74], cover: [24, 190, 82], flyer: [116, 92, 56], plain: [60, 36, 26], board: [96, 76, 46] };
/** 店名：字大到剛好貼滿（最大 max）；一行排下來太小（小於 split）就分兩行。回傳 { rows, fs } */
export function signFit(name, look, W, head = styleOfLook(look.style).head) {
  const [side, max, split] = SIGN_FIT[head], room = W - side, sign = signOfLook(look), size = (rows) => Math.min(max, ...rows.map((r) => room / Math.max(1, widthOf(r, sign))));
  let rows = [name];
  if (split && size(rows) < split) { const two = halve(name, sign); if (size(two) > size(rows) * 1.15) rows = two; }
  return { rows, fs: size(rows) };
}
function Sign(name, look, W) {
  const { rows, fs } = signFit(name, look, W), el = html`<h2 class="store-name" style=${`--fs:${fs.toFixed(1)}px`}>${rows.map((r, i) => html`<span style=${`--i:${i}`}>${r}</span>`)}</h2>`;
  el.fs = fs;
  return el;
}

/** 招牌：自己的圖，或用店名的字畫一個（字是圖的一部分，跟著招牌一起放大縮小）；外框形狀可以選 */
export function Logo(shop, cls = "") {
  const { look, logo, store } = shop, photo = look.logo.mode === "photo" && logo, text = monoText(look, store.name);
  return html`<span class="store-logo shape-${look.logo.shape} ${cls}" aria-hidden="true"><span class="store-logo-rim">${photo
    ? html`<img class="store-logo-face" src=${logo} alt="">` : html`<svg class="store-logo-face ${[...text].length > 1 ? "is-two" : ""}" viewBox="0 0 100 100"><text x="50" y="50">${text}</text></svg>`}</span></span>`;
}
/** 招牌單獨拿出來用（賣家自己的店卡、開店的時候）：自己帶著這家店的顏色和形狀，放在哪裡都對 */
export function Mark(shop, cls = "") {
  const el = html`<span class="store-mark ${lookClass(shop.look)} ${cls}">${Logo(shop)}</span>`;
  paintLook(el, shop.look);
  return el;
}
const coverIsPhoto = (shop) => shop.look.cover.mode === "photo" && !!shop.cover;
/** 封面：自己的照片，或用他選的顏色印的圖案 */
export const Cover = (shop) => html`<div class="store-cover" aria-hidden="true">${coverIsPhoto(shop) ? html`<img src=${shop.cover} alt="">` : coverArt(shop.look.cover.pattern)}</div>`;

/* ------------------------------------------------------------------ 商品的小零件 */

export const Price = (n) => html`<b class="store-price"><small>${ntHead}</small>${ntNum(n)}</b>`;
/** 沒有照片、讀不到照片的商品：照分類畫一張小卡。這是 VIP 自己的店，不能出現我們的標誌 */
export const spareOf = (item) => tileOf({ id: item.id, name: item.name, cat: item.line === "women" ? "衣服" : item.type });
/** 商品照：去背的沿著邊剪下來貼上去（edge）或壓一層網點影子（dots）；沒去背的像一張相片。上面寫從哪裡來、剩幾件 */
export const Photo = (item, { few = "", eager = false, cut = "" } = {}) => html`<span class="store-photo ${hasCut(item) ? "is-cut" : "is-pic"} ${item.line === "women" ? "is-wear" : ""}" style=${`--ar:${shotRatio(item).toFixed(3)}`}>
  ${Shot(item, { edge: cut === "edge", shadow: cut === "dots", eager, spare: spareOf(item) })}<span class="store-badge is-${badgeFor(item).kind}">${badgeFor(item).text}</span><span class="store-few" hidden=${!few}>${few}</span></span>`;

/** 手寫的 +1 */
const PlusOne = () => svg`<svg class="store-plus" viewBox="0 0 56 46" aria-hidden="true"><path d="M4 24.500 23 23M13.500 13.500 14 34M35 14.500C39 13 42 9.500 43.500 6L43 40" /></svg>`;

/** 交期：來源寫了「日本預購」就不再說一次「預購，」；「3–4 週」這種數字不從中間斷行 */
export const whenText = (item) => {
  const from = badgeFor(item).text, t = arriveText(item);
  return /預購/.test(from) ? t.replace(/^預購，/, "") : /代購/.test(from) ? t.replace(/^代購商品，/, "") : t;
};
const When = (item) => html`<span class="store-when"><span class="store-from">${badgeFor(item).text}・</span>${whenText(item).split(/(\S*\d–\d\s?週)/).map((x, i) => (i % 2 ? html`<span class="nb">${x}</span>` : x))}</span>`;

/** 能點的地方：客人看到的店是按鈕，縮圖裡只是一塊字。label 是給旁白念的（要包含按鈕上看得到的字）；沒給就念裡面的字 */
const tap = (live, cls, label, fn, inner) => (live
  ? html`<button class=${cls} type="button" aria-label=${label} @click=${(e) => fn(e.currentTarget)}>${inner}</button>`
  : html`<span class=${cls}>${inner}</span>`);

/* ------------------------------------------------------------------ 店面 */

/**
 * Face(shop, { live, peek }) → 店面（一個元素）
 *   live：{ open(v), buy(v, 按鈕, 卡片), ask(v), copyLine(按鈕), report(), room(v) }；沒給就是縮圖。room 沒給就看這台手機上的庫存
 *   peek：只畫門面和前幾款商品（「一鍵換風格」的小圖用）
 * 回傳的元素上有 .sync()（喊單後把「剩幾件」換成新的數字）和 .at(段落代號)（拿到某一段，預覽要捲過去用）
 */
export function Face(shop, { live = null, peek = false } = {}) {
  const { store, look } = shop, style = styleOfLook(look.style), word = wordOf(look.word);
  const name = store.name || "我的商城", views = inOrder(shop.views), cats = catsOfShop(shop), opened = store.open || !live;
  const W = live ? Math.min(document.getElementById("device")?.clientWidth || 390, 480) : 390;                 // 縮圖一律照 390 寬排好再縮小
  const cards = [];

  /* ---------- 商品卡：kind＝star 封面那一款｜big 主打｜side 封面旁邊的小款｜two、one、list 照他選的排法 ---------- */
  const Card = (v, kind, box = "") => {
    const { item } = v, up = kind === "star" && style.head === "zine", photo = Photo(item, { eager: peek || kind === "star", cut: peek && style.cut === "dots" ? "" : style.cut }), few = photo.querySelector(".store-few");
    let buy, said, root;
    const main = tap(live, "store-open", null, () => live.open(v), html`${photo}<span class="store-text">
      ${up ? html`<span class="store-item is-up"><span class="sr-only">${item.name}</span><span class="store-up" aria-hidden="true">${upright(titleParts(item).t)}</span></span>` : html`<span class="store-item">${item.name}</span>`}
      <i class="store-lead" aria-hidden="true"></i>${Price(v.price)}${When(item)}<span class="store-said" ref=${(x) => { said = x; }}></span></span>`);
    root = html`<article class="store-card is-${kind} ${ntNum(v.price).length > 3 ? "is-long" : ""}" style=${box}>${main}<div class="store-act" ref=${(x) => { buy = x; }}></div></article>`;
    const sync = (first) => {
      const room = !live ? v.room : live.room ? live.room(v) : stockOf(item), out = room.left === 0;
      root.classList.toggle("is-out", out);
      few.textContent = fewSay(room);
      few.hidden = !fewSay(room);
      mount(said, saidSay(room, word) ? html`${Tally(room.promised, { max: 3, cls: "store-tally" })}<span>${saidSay(room, word)}</span>` : null);
      if (!first) { bump(few); said.querySelector(".is-last")?.classList.add("is-new"); }
      mount(buy, out ? tap(live, "store-buy is-ask", `問補貨：${item.name}`, () => live.ask(v), html`<span class="store-hand">補貨？</span><span class="store-word">問補貨</span>`)
        : opened ? tap(live, "store-buy", `${word.name}：${item.name}`, (b) => live.buy(v, b, root), html`<span class="store-hand">${word.id === "plus" ? PlusOne() : word.short}</span><span class="store-word">${word.name}</span>${icon("arrow-r")}`)
          : html`<button class="store-buy is-shut" type="button" disabled>休息中</button>`);
    };
    sync(true);
    cards.push(sync);
    return root;
  };

  /* ---------- 每一段 ---------- */
  const Title = (id, note) => html`<h3 class="store-title"><span>${sectionOf(id).name}</span>${note ? html`<small>${note}</small>` : null}</h3>`;
  const grid = html`<div class="store-grid is-${look.layout}"></div>`;
  const all = views.map((v) => ({ cat: catOf(v.item), card: Card(v, look.layout), words: `${v.item.name}${v.item.series || ""}${v.item.type || ""}`.toLowerCase() }));
  let cat = "", q = "", catBtns = [], countEl;
  const paintGrid = (move) => {
    const hits = all.filter((x) => (!cat || x.cat === cat) && (!q || x.words.includes(q)));
    // 照分類一段一段：每一類先放標題。正在找東西或只看一類的時候就不用分
    const rows = style.group && !cat && !q && cats.length > 1
      ? cats.flatMap((c) => { const xs = hits.filter((x) => x.cat === c); return xs.length ? [html`<h4 class="store-group">${c}</h4>`, ...xs.map((x) => x.card)] : []; })
      : hits.map((x) => x.card);
    const put = () => mount(grid, rows.length ? rows : html`<p class="store-none">${q ? `找不到「${q}」，換個字試試` : "這一類現在沒有商品"}</p>`);
    if (move) flip(hits.map((x) => x.card).filter((c) => c.isConnected), put); else put();
    if (countEl) countEl.textContent = `${hits.length} 款`;
  };
  const pickCat = (c, move) => { cat = c; for (const [k, b] of catBtns) { const on = k === c; b.classList.toggle("is-on", on); if (live) b.setAttribute("aria-pressed", String(on)); } paintGrid(move); };

  // 小誌、雜誌：主打的第一款當封面，其他的放在封面下面
  const picks = look.sections.find((s) => s.id === "pick")?.on ? picksOf(shop) : [], star = style.star ? picks[0] : null, rest = star ? picks.slice(1) : picks;
  const PART = {
    notice: () => html`<p class="store-notice">${icon("megaphone")}<span>${look.notice.trim()}</span></p>`,
    pick: () => html`${Title("pick")}<div class="store-rail" style=${`--n:${rest.length}`}>${rest.map((v) => Card(v, star ? "side" : "big"))}</div>`,
    cats: () => {
      catBtns = ["", ...cats].map((c) => [c, tap(live, "store-cat", c || "全部商品", () => pickCat(c, true), c || "全部")]);
      pickCat("");
      return html`<div class="store-cats" role=${live ? "group" : null} aria-label=${live ? "分類" : null}>${catBtns.map(([, b]) => b)}</div>`;
    },
    all: () => {
      const search = views.length >= SEARCH_FROM ? (live
        ? html`<label class="store-search">${icon("search")}<input type="search" placeholder="找商品" aria-label="在這家店找商品" enterkeyhint="search" @input=${(e) => { q = e.target.value.trim().toLowerCase(); paintGrid(true); }}></label>`
        : html`<span class="store-search">${icon("search")}<span>找商品</span></span>`) : null;
      const head = Title("all", " ");
      countEl = head.querySelector("small");
      paintGrid();
      return html`${head}${search}${views.length ? grid : html`<p class="store-none">商品準備中，過幾天再來看看</p>`}`;
    },
    how: () => html`${Title("how")}<ol class="store-how">${howSteps(shop).map((s, i) => html`<li><b>${i + 1}</b><span>${s}</span></li>`)}</ol>`,
    about: () => html`${Title("about")}<div class="store-about">${Logo(shop, "is-sm")}<p>${look.about.trim()}</p></div>`,
    line: () => html`${Title("line")}<div class="store-line"><span class="store-line-id"><small>LINE ID</small><b>${store.lineId}</b></span>${tap(live, "store-line-copy", `複製 LINE ID：${store.lineId}`, (b) => live.copyLine(b), html`${icon("copy")}<span>複製</span>`)}</div>`,
  };
  const parts = new Map();
  const section = (id) => { const s = html`<section class="store-sec sec-${id}">${PART[id]()}</section>`; parts.set(id, s); return s; };

  /* ---------- 門面：五種各自排 ---------- */
  const info = infoOf(shop);
  const Info = () => (info.length ? html`<dl class="store-info">${info.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : null);
  const Intro = () => (store.intro ? html`<p class="store-intro">${store.intro}</p>` : null);
  const Shut = () => (opened ? null : Stamp("休息中", { size: "lg", tilt: -12 }));
  const HEAD = {
    // 小誌：滿版的字、剪下來的商品壓在字上面、直排的品名、大大的價格、+1 貼紙
    zine: (big = Sign(name, look, W)) => html`${Cover(shop)}${Intro()}${big}
      ${star ? Card(star, "star", starBox(star.item, W - 20, big.fs * 0.62)) : html`<div class="store-solo">${Logo(shop)}</div>`}
      <div class="store-slip">${Info()}${star ? Logo(shop) : null}</div>`,
    // 雜誌：店名當刊頭，商品是封面人物（頭蓋住刊頭一點點），右下角一塊條碼
    cover: (big = Sign(name, look, W)) => html`${Cover(shop)}<div class="store-top"><span class="store-issue">${new Date().getMonth() + 1} 月號</span>${views.length ? html`<span>本期 ${views.length} 款</span>` : null}</div>
      ${big}
      ${star ? Card(star, "star", starBox(star.item, W, big.fs * 0.42)) : html`<div class="store-solo">${Logo(shop)}</div>`}
      <div class="store-foot-line">${Intro()}${Barcode(store.lineId || name)}</div>`,
    // 特賣傳單：放射線的底、粗黑的大字、一張框起來的資訊表
    flyer: () => html`${Cover(shop)}${Intro()}<div class="store-sign">${Logo(shop)}${Sign(name, look, W)}</div>${Shut()}${Info()}`,
    // 選物店：一塊淡淡的顏色，小小的招牌和店名，下面全部留白
    plain: () => html`${Logo(shop)}${Sign(name, look, W)}${Shut()}${Intro()}${Cover(shop)}${Info()}`,
    // 黑板：粉筆畫的框
    board: () => html`${Cover(shop)}<div class="store-frame">${Logo(shop)}${Sign(name, look, W)}${Shut()}${Intro()}${Info()}</div>`,
  };
  const head = html`<header class="store-head">${HEAD[style.head]()}${["zine", "cover"].includes(style.head) ? Shut() : null}</header>`;

  const el = html`<div class="store ${lookClass(look)} cover-${coverIsPhoto(shop) ? "photo" : look.cover.pattern} ${star ? "has-star" : "no-star"} ${live ? "is-live" : "is-still"} ${peek ? "is-peek" : ""}" aria-hidden=${live ? null : "true"}>
    ${head}
    ${peek ? html`<section class="store-sec sec-all"><div class="store-grid is-${look.layout}">${views.slice(star ? 1 : 0, look.layout === "one" ? 2 : 5).map((v) => Card(v, look.layout))}</div></section>`
      : look.sections.filter((s) => s.on && !hiddenWhy(s.id, shop) && !(s.id === "pick" && !rest.length)).map((s) => section(s.id))}
    ${peek ? null : html`<footer class="store-foot">
      ${footSay(views, name).map((x) => html`<p>${x}</p>`)}
      ${tap(live, "store-report", `檢舉這家店：${name}`, () => live.report(), html`${icon("flag")}<span>檢舉這家店</span>`)}
    </footer>`}
  </div>`;
  paintLook(el, look);
  el.sync = () => { for (const s of cards) s(); };
  el.at = (id) => parts.get(id) || head;
  return el;
}

/**
 * 封面那一款要多大：瘦高的看高度、寬的看寬度；沒去背的當一張相片。
 *   --sw、--sh 商品多寬多高｜--lap 蓋住店名多少（寬的蓋少一點，店名才看得出來）
 *   --fs、--rows、--cols 直排品名的字多大、一欄幾個字、幾欄｜--h 整塊多高（商品矮、品名長的時候要留夠）｜--top 商品往下放多少
 */
export function starSize(item, room, lap) {
  const cut = hasCut(item), r = cut ? shotRatio(item) : item.line === "women" ? 0.75 : 1;
  const w = Math.min(room * (cut ? 0.87 : r < 1 ? 0.66 : 0.72), 440 * r), h = w / r;
  const over = Math.round(lap * (!cut ? 0.4 : r < 0.8 ? 1 : r < 1.05 ? 0.6 : 0.35)), cells = cellsOf(titleParts(item).t).length;
  const cols = cells > 9 ? 2 : 1, rows = Math.ceil(cells / cols), BELOW = 190;                    // 品名底下要留給價格和到貨時間
  const size = Math.min(38, Math.max(26, Math.floor((h + 44 - over - 14 - BELOW) / rows / 1.04))), H = Math.max(h + 44, over + 14 + rows * size * 1.04 + BELOW);
  return { sw: Math.round(w), sh: Math.round(h), lap: over, fs: size, rows, cols, h: Math.round(H), top: Math.round((H - 44 - h) / 2) };
}
const starBox = (...a) => { const b = starSize(...a); return `--sw:${b.sw}px;--sh:${b.sh}px;--lap:${b.lap}px;--fs:${b.fs}px;--rows:${b.rows};--cols:${b.cols};--h:${b.h}px;--top:${b.top}px`; };
/** 雜誌封面的條碼：照字算出來的，每家店不一樣（只是裝飾，掃不出東西）。一條一條：[從哪裡開始, 多寬] */
export function barsOf(text) {
  let h = [...String(text)].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 11), x = 0;
  const bars = [];
  while (x < 92) { h = (h * 16807) % 2147483647; const w = 1 + (h % 3), gap = 1 + ((h >> 3) % 3); bars.push([x, w]); x += w + gap; }
  return bars;
}
const Barcode = (text) => html`<span class="store-code" aria-hidden="true">${svg`<svg viewBox="0 0 94 30"><path d=${barsOf(text).map(([x, w]) => `M${x} 0h${w}v30h-${w}z`).join("")} /></svg>`}<small>${text}</small></span>`;

/**
 * 縮小的店面：照手機 390 寬排好再整個縮小，看到的比例跟客人一模一樣。
 * 回傳的元素上有 .face（裡面那家店）和 .show(段落代號)：捲到那一段；"top" 是最上面
 */
export function MiniFace(shop, scale, opt = {}) {
  const face = Face(shop, opt), inner = html`<span class="store-thumb-in">${face}</span>`;
  const el = html`<span class="store-thumb" style=${`--k:${scale}`}>${inner}</span>`;
  el.face = face;
  el.show = (id) => {
    const most = Math.max(0, face.offsetHeight - el.clientHeight / scale), y = id === "top" ? 0 : Math.min(most, Math.max(0, face.at(id).offsetTop - 16));
    inner.style.transform = `translateY(${Math.round(-y * scale)}px) scale(${scale})`;
  };
  return el;
}
