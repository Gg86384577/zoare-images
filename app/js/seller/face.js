// 我的商城 — 店面長什麼樣子。
// 客人看到的店、裝潢頁的即時預覽、「一鍵換風格」的小圖，都從這裡畫，才不會預覽一個樣、客人看到另一個樣。
//   live 有給＝真的可以點（客人看到的店）；沒給＝只給看的縮圖：裡面沒有按鈕，鍵盤和旁白都不會停在上面。
//
// 這裡只排「有哪些東西、什麼順序」，不寫任何顏色和尺寸。looks.js 的版型設定會變成最外層的 class：
//   <div class="store store-mag head-title photo-tall price-big type-serif card-open grid-stagger">
// 樣子全部在 css/seller-mall.css。要換皮只改那個檔案。
// 裡面的 class 照意思取名：store-cover 封面、store-logo 招牌、store-name 店名、store-card 商品卡、store-photo 商品照、
//   store-item 品名、store-price 標價、store-when 到貨時間、store-buy 下單鈕……
// 這裡印出來的字客人都看得到：不能有進貨價、廠商、代號、批發條件。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { bump, flip } from "../core/motion.js";
import { applyVars } from "../data/palette.js";
import { badgeFor, arriveText } from "../data/copy.js";
import { hotItems } from "../data/catalog.js";
import { seller, listingsView, picOf, preview, stockOf } from "../data/seller.js";
import { toneOf } from "../shop/parts.js";
import { ntHead, ntNum } from "./kit.js";
import { styleOfLook, wordOf, sectionOf, monoText } from "./looks.js";
import { coverArt } from "./paint.js";

/** 商品多到這個數字，才放搜尋框 */
const SEARCH_FROM = 8;
const MONTHS = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"];
/** 直排的字：一個字一格自己往下排（有些裝置的字型直排會擠在一起） */
const upright = (text) => [...text].map((c) => html`<i>${c}</i>`);

/* ------------------------------------------------------------------ 要畫的資料 */

/** 店裡沒有半件商品時，預覽先拿幾款熱賣的當樣品，才看得出這個樣子長怎樣（只用在預覽） */
function sampleViews() {
  return hotItems("jp", 6).map((item) => ({ listing: { id: `sample-${item.id}` }, item, price: preview(item).price, room: { left: null, promised: 0 }, sample: true }));
}

/** 現在這家店：shopNow()＝存好的樣子；shopNow({ look })＝換一套裝潢看看；store＝還沒開店時先給店名；samples＝沒商品時用樣品撐場面 */
export function shopNow({ look, store, samples = false } = {}) {
  const s = seller.get(), views = listingsView({ onlyOn: true });
  return { store: store || s.store, look: look || s.look, views: views.length || !samples ? views : sampleViews(), pickups: s.pickups.filter((p) => p.on), deadlineText: s.deadlineText, logo: picOf("logo"), cover: picOf("cover") };
}

/** 客人看到的分類：女裝和自己賣的衣服放一起，代購自己一類，其他照商品種類 */
export const catOf = (item) => (item.line === "women" ? "衣服" : item.line === "daigou" ? "代購" : item.type || "其他");
const catsOfShop = (shop) => [...new Set(shop.views.map((v) => catOf(v.item)))];
const soldOut = (v) => v.room.left === 0;
/** 還有貨的排前面，賣完的排最後 */
const inOrder = (views) => [...views.filter((v) => !soldOut(v)), ...views.filter(soldOut)];
/** 主打：他自己挑的優先；沒挑就放最新的三款（商品太少就不重複放） */
function picksOf(shop) {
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

/** 「怎麼買」三步：照按鈕的字、結單日、取貨方式寫，改了設定這裡就跟著變 */
export function howSteps({ look, pickups, deadlineText }) {
  const first = { plus: "選好商品，按「喊 +1」，要幾件就選幾件", dm: "選好商品，按「私訊下單」，把訊息傳給我們", want: "選好商品，按「我要買」，選好要幾件" }[wordOf(look.word).id];
  const ways = pickups.map((p) => `${p.name}（${p.fee ? `運費 ${nt(p.fee)}` : "免運費"}）`).join("、");
  return [first, `${deadlineText ? `${deadlineText} 結單。` : ""}結單後會告訴你金額和付款方式`, ways ? `商品到了就通知你：${ways}` : "商品到了就通知你怎麼拿"];
}

/* ------------------------------------------------------------------ 小零件 */

/** 能點的地方：客人看到的店是按鈕，縮圖裡只是一塊字。label 是給旁白念的（要包含按鈕上看得到的字）；沒給就念裡面的字 */
const tap = (live, cls, label, fn, inner) => (live
  ? html`<button class=${cls} type="button" aria-label=${label} @click=${(e) => fn(e.currentTarget)}>${inner}</button>`
  : html`<span class=${cls}>${inner}</span>`);

/** 這套裝潢的 class：店面、從店裡打開的面板都用這一串 */
export function lookClass(look) {
  const s = styleOfLook(look.style);
  return `store-${s.id} theme-${s.mode} head-${s.head} photo-${s.photo} price-${s.price} type-${s.type} card-${s.card} grid-${s.grid}`;
}
/** 把他選的顏色套到元素上（跟 app 的主色分開） */
export const paintLook = (el, look) => applyVars(el, look.color, styleOfLook(look.style).mode);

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
/** 封面：自己的照片，或用主色畫的圖案 */
export const Cover = (shop) => html`<div class="store-cover" aria-hidden="true">${coverIsPhoto(shop) ? html`<img src=${shop.cover} alt="">` : coverArt(shop.look.cover.pattern)}</div>`;

export const Price = (n) => html`<b class="pcard-price store-price"><small>${ntHead}</small>${ntNum(n)}</b>`;
/** 商品照：左上角寫從哪裡來，右下角寫剩幾件 */
export const Photo = (item, { few = "", eager = false } = {}) => html`<span class="pcard-img store-photo tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-wear" : ""}">
  <img src=${item.img} alt="" loading=${eager ? "eager" : "lazy"} decoding="async"><span class="store-badge is-${badgeFor(item).kind}">${badgeFor(item).text}</span><span class="store-few" hidden=${!few}>${few}</span></span>`;

/** 店名有多寬（中文算 1、英文數字算半個多），字才能自動縮到剛好 */
const nameWidth = (s) => Math.max(3, [...s].reduce((n, c) => n + (c.codePointAt(0) < 0x2e80 ? 0.62 : 1), 0));

/* ------------------------------------------------------------------ 店面 */

/**
 * Face(shop, { live, peek }) → 店面（一個元素）
 *   live：{ open(v), buy(v, 按鈕, 卡片), ask(v), copyLine(按鈕), report() }；沒給就是縮圖
 *   peek：只畫門面和前幾款商品（「一鍵換風格」的小圖用）
 * 回傳的元素上有 .sync()（喊單後把「剩幾件」換成新的數字）和 .at(段落代號)（拿到某一段，預覽要捲過去用）
 */
export function Face(shop, { live = null, peek = false } = {}) {
  const { store, look } = shop, style = styleOfLook(look.style), word = wordOf(look.word);
  const name = store.name || "我的商城", views = inOrder(shop.views), cats = catsOfShop(shop), opened = store.open || !live;
  const cards = [];

  /* ---------- 商品卡：照片、品名、（點點）、標價、到貨時間、下單鈕。怎麼排看版型設定 ---------- */
  const Card = (v, kind) => {
    const { item } = v, photo = Photo(item, { eager: peek }), few = photo.querySelector(".store-few");
    let buy, said, root;
    const main = tap(live, "store-open", null, () => live.open(v), html`${photo}<span class="store-text"><span class="pcard-name store-item">${item.name}</span><i class="store-lead" aria-hidden="true"></i>${Price(v.price)}<span class="store-when"><span class="store-from">${badgeFor(item).text}・</span>${arriveText(item)}</span><span class="store-said" ref=${(x) => { said = x; }}></span></span>`);
    root = html`<article class="pcard store-card is-${kind}">${main}<div class="store-act" ref=${(x) => { buy = x; }}></div></article>`;
    const sync = (first) => {
      const room = live ? stockOf(item) : v.room, out = room.left === 0, low = room.left > 0 && room.left <= 5;
      root.classList.toggle("is-out", out);
      few.textContent = out ? "已完售" : low ? `剩 ${room.left} 件` : "";
      few.hidden = !out && !low;
      said.textContent = room.promised > 0 ? `已${word.id === "plus" ? "喊" : "訂"} ${room.promised} 件` : "";
      if (!first) bump(few);
      mount(buy, out ? tap(live, "store-buy is-ask", `問補貨：${item.name}`, () => live.ask(v), "問補貨")
        : opened ? tap(live, "store-buy", `${word.name}：${item.name}`, (b) => live.buy(v, b, root), html`<span>${word.name}</span>${icon("arrow-r")}`)
          : html`<button class="store-buy" type="button" disabled>休息中</button>`);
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
    const rows = style.grid === "group" && !cat && !q && cats.length > 1
      ? cats.flatMap((c) => { const xs = hits.filter((x) => x.cat === c); return xs.length ? [html`<h4 class="store-group">${c}</h4>`, ...xs.map((x) => x.card)] : []; })
      : hits.map((x) => x.card);
    const put = () => mount(grid, rows.length ? rows : html`<p class="store-none">${q ? `找不到「${q}」，換個字試試` : "這一類現在沒有商品"}</p>`);
    if (move) flip(hits.map((x) => x.card).filter((c) => c.isConnected), put); else put();
    if (countEl) countEl.textContent = `${hits.length} 款`;
  };
  const pickCat = (c, move) => { cat = c; for (const [k, b] of catBtns) { const on = k === c; b.classList.toggle("is-on", on); if (live) b.setAttribute("aria-pressed", String(on)); } paintGrid(move); };

  const PART = {
    notice: () => html`<p class="store-notice">${icon("megaphone")}<span>${look.notice.trim()}</span></p>`,
    pick: () => { const xs = picksOf(shop); return html`${Title("pick")}<div class="store-rail ${xs.length === 1 ? "is-single" : ""}">${xs.map((v) => Card(v, "big"))}</div>`; },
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

  const head = html`<header class="store-head">
    <span class="store-awning" aria-hidden="true"></span>
    ${Cover(shop)}
    <span class="store-issue" aria-hidden="true">${upright(`${MONTHS[new Date().getMonth()]}月號`)}</span>
    <div class="store-sign">
      ${Logo(shop)}
      <div class="store-who"><h2 class="store-name" style=${`--wide:${nameWidth(name)}`}>${name}</h2>${store.intro ? html`<p class="store-intro">${store.intro}</p>` : null}</div>
      <p class="store-meta"><span class="store-tag ${opened ? "is-open" : "is-shut"}"><i></i>${opened ? "營業中" : "休息中"}</span>${views.length ? html`<span class="store-tag">${views.length} 款商品</span>` : null}${shop.deadlineText ? html`<span class="store-tag">結單 ${shop.deadlineText}</span>` : null}</p>
    </div>
  </header>`;

  const foreign = views.filter((v) => !(v.item.own && v.item.origin === "tw")).length;
  const el = html`<div class="store ${lookClass(look)} cover-${coverIsPhoto(shop) ? "photo" : look.cover.pattern} ${live ? "is-live" : "is-still"} ${peek ? "is-peek" : ""}" aria-hidden=${live ? null : "true"}>
    ${head}
    ${peek ? html`<section class="store-sec"><div class="store-grid is-${look.layout}">${views.slice(0, look.layout === "one" ? 1 : 4).map((v) => Card(v, look.layout))}</div></section>`
      : look.sections.filter((s) => s.on && !hiddenWhy(s.id, shop)).map((s) => section(s.id))}
    ${peek ? null : html`<footer class="store-foot">
      ${views.length && foreign ? html`<p>${foreign === views.length ? "商品都從國外寄來，不是台灣現貨" : "除了寫「台灣現貨」的，其他商品都從國外寄來"}。到貨時間寫在每個商品裡。</p>` : null}
      <p>商品、價格和寄送都由「${name}」負責。</p>
      ${tap(live, "store-report", `檢舉這家店：${name}`, () => live.report(), html`${icon("flag")}<span>檢舉這家店</span>`)}
    </footer>`}
  </div>`;
  paintLook(el, look);
  el.sync = () => { for (const s of cards) s(); };
  el.at = (id) => parts.get(id) || head;
  return el;
}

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
