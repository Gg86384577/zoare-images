// 商品卡：整個商城（首頁、逛逛、商品頁下面的「其他款式」、我的收藏）都用這幾張，樣子才會一樣。
//   一律先圖、再品名、再價格、最後一行小字；什麼都不蓋在商品上（老闆：商品要全部出來）。
//   Good＝一般的商品｜Dress＝女裝的一件（直的照片、細字）｜Ware(item) 自己看是哪一區，畫對的那一種｜Mini＝橫著滑的小張
// 樣式在 css/home.css；寫什麼字在 data/front.js、data/cardline.js。
import { html } from "../core/dom.js";
import { nt, mdTw } from "../core/format.js";
import { Shot, hasCut } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { priceOf, vipSave, dgLimitText, dgState, badgeOf } from "../data/rules.js";
import { listName, dgWhat } from "../data/front.js";
import { cardLine } from "../data/cardline.js";
import { clothDots } from "../data/cloth.js";
import { sizesText, sizeShort } from "../data/size.js";
import { openItem, tierNow, Countdown } from "./parts.js";

/* ---------------------------------------------------------------- 字怎麼換行 */

/** 品名換行換得漂亮：款式前面的「·」不用寫，「Hello Kitty」「Type-C」「S 號」不拆成兩行 */
export const neat = (name) => name.replace(/ [·・] /g, " ").replace(/Hello Kitty/g, "Hello\u00a0Kitty").replace(/([A-Za-z])-(?=[A-Za-z])/g, "$1-\u2060").replace(/第 (\d+) (?=[彈期季集])/g, "第\u00a0$1\u00a0").replace(/([A-Za-z\d]) (?=號)/g, "$1\u00a0");

/** 長長的衣服名字：在詞跟詞中間換行，不會把「雪尼爾」拆成兩半（塞看不見的換行點） */
const WORDS = /冬季|夏季|春夏|秋冬|加絨|磨毛|雪尼爾|羽絨|高腰|低腰|毛領|大毛領|立領|翻領|圓領|高領|半高領|V領|綁帶|抽繩|連帽|麵包|鋪棉|雙排扣|西裝|寬鬆|寬版|寬袖|落肩|針織|毛呢|輕量|長版|中長|短版|弧形|背心＋|披肩|碎花|灰毛/g;
export const soft = (name) => name.replace(WORDS, "$&\u200b").replace(/\u200b+$/, "");

/** 商品的名字，照這一頁的寫法 */
export const nameOf = (item) => neat(listName(item));

/** 數字跟單位不拆成兩行：「每人最多 30 個」 */
export const tight = (s) => String(s).replace(/([\u4e00-\u9fff]) (?=\d)/g, "$1\u00a0").replace(/(\d) (?=[\u4e00-\u9fffa-z])/g, "$1\u00a0");
/** 用「・」隔開的幾段：換行只換在兩段中間 */
const parts = (list) => list.filter(Boolean).map((s) => tight(s).replace(/ /g, "\u00a0")).join("・\u200b");

/* ---------------------------------------------------------------- 價格 */

/** 價格；還不是 VIP 的，旁邊寫 VIP 價。沒標價的寫「私訊報價」 */
export function Cost(item, { tier, size = 22 } = {}) {
  if (item.quote) return html`<span class="hm-pr"><span class="hm-ask">私訊報價</span></span>`;
  const vip = tier !== "vip" && item.line !== "daigou" && vipSave(item) > 0;
  return html`<span class="hm-pr">${Yen(priceOf(item, tier), { size })}${vip ? html`<em>VIP ${nt(priceOf(item, "vip"))}</em>` : null}</span>`;
}

/** 代購的價格：是什麼錢跟數字寫在一起，「代購費」用藍的，不會看成商品的價格 */
export function DgCost(item) {
  if (item.quote) return html`<span class="hm-pr"><span class="hm-ask">價格還沒公布</span></span>`;
  const [what, note] = dgWhat(item);
  return html`<span class=${`hm-dg ${item.dg.mode === "self" ? "is-fee" : ""}`}><span><em>${what}</em>${Yen(priceOf(item), { size: 22 })}</span><small>${tight([note, dgLimitText(item)].filter(Boolean).join("・"))}</small></span>`;
}

/** 收單時間：三天內倒數，更久的寫日期（台灣時間） */
export const until = (t, now = Date.now()) => (t - now > 3 * 86400000 ? `${mdTw(t)} 收單` : Countdown(t, { prefix: "剩 " }));
/** 代購現在能不能買，寫在品名上面那一行 */
export function dgWhen(item, now = Date.now()) {
  const s = dgState(item, now), { openAt, closeAt } = item.dg || {};
  if (s === "closed") return "已結單";
  if (s === "soon") return item.quote || !openAt ? "價格公布後開放" : openAt - now > 3 * 86400000 ? `${mdTw(openAt)} 開放` : Countdown(openAt, { prefix: "再 ", done: "開放了" });
  return closeAt ? until(closeAt, now) : "隨時可以買";
}

/* ---------------------------------------------------------------- 卡片 */

/** 商品圖的格子：去背的放在淡淡的底上，有背景的照片整張放進去、不裁。每一格一樣大，排在一起才整齊 */
export const Tile = (item, { cls = "", ref, eager = false } = {}) => html`<span class=${`hm-tile ${hasCut(item) ? "is-cut" : "is-photo"} ${cls}`}>${Shot(item, { shadow: false, ref, eager })}</span>`;

/** 一個商品：圖在上、字在下。top＝品名上面那一行（倒數），cost＝價格那一塊，meta＝價格下面那一行 */
export function Good(item, { tier, top, cost, meta, onOpen, eager, cls = "" } = {}) {
  let img;
  return html`<button class=${`hm-it ${cls}`} type="button" data-id=${item.id} @click=${() => (onOpen || openItem)(item, img)}>
    ${Tile(item, { ref: (x) => { img = x; }, eager })}
    <span class="hm-tx">${top ? html`<span class="hm-clk">${top}</span>` : null}<b class="hm-n clamp-2">${nameOf(item)}</b>${cost || Cost(item, { tier })}${meta ? html`<span class="hm-s hm-mt">${meta}</span>` : null}</span>
  </button>`;
}

/** 女裝的一件：照片、品名、價格、顏色和尺寸。同一排的價格要對齊，才好比（css 的 .hm-dress） */
export function Dress(item, { tier = tierNow(), eager = false } = {}) {
  let img;
  const { dots, more } = clothDots(item.colors), vip = tier !== "vip" && !item.quote && vipSave(item) > 0;
  return html`<button class="hm-dr" type="button" data-id=${item.id} aria-label=${`${item.name}，${item.quote ? "私訊報價" : nt(priceOf(item, tier))}`} @click=${() => openItem(item, img)}>
    <img src=${item.img} alt="" loading=${eager ? "eager" : "lazy"} decoding="async" draggable="false" ref=${(x) => { img = x; }}>
    <b class="clamp-2">${soft(listName(item))}</b>
    <span class="hm-dp">${item.quote ? html`<strong class="is-ask">私訊報價</strong>` : html`<strong><small>NT$</small>${nt(priceOf(item, tier)).slice(3)}</strong>${vip ? html`<em>VIP ${nt(priceOf(item, "vip"))}</em>` : null}`}</span>
    <span class="hm-dc">${dots.length ? html`<i>${dots.map((c) => html`<u style=${`background:${c}`}></u>`)}</i>` : null}${more ? html`<span>${dots.length ? `＋${more} 色` : `${more} 色`}</span>` : null}<span>${sizesText(item.sizes)}</span></span>
  </button>`;
}

/** 從哪裡出貨、一次買幾個（快結單的寫倒數）；知道多大的，下面再一行 */
function sayOf(item) {
  const x = cardLine(item), from = item.clr ? "跳樓大拍賣" : badgeOf(item).text, big = sizeShort(item);
  return html`${x.end ? html`${from}・<span class="hm-late">${Countdown(x.end, { prefix: "剩 " })}</span>` : parts([from, x.text])}${big ? html`<br>${big}` : null}`;
}
/** 哪一區的商品就畫哪一種卡 */
export function Ware(item, { tier = tierNow(), onOpen, eager } = {}) {
  if (item.line === "women") return Dress(item, { tier, eager });
  if (item.line === "daigou") return Good(item, { top: dgWhen(item), cost: DgCost(item), onOpen, eager, cls: dgState(item) === "closed" ? "is-gone" : "" });
  return Good(item, { tier, meta: sayOf(item), onOpen, eager });
}

/** 這一區的商品怎麼排：女裝直的照片、代購寬的照片、批發方的 */
export const gridOf = (line) => (line === "women" ? "hm-dress" : line === "daigou" ? "hm-two is-wide" : "hm-two");
/** 兩個一排，放在已經留好邊的一段裡面 */
export const Grid = (items, opts) => html`<div class=${`${gridOf(items[0].line)} is-flush`}>${items.map((it) => Ware(it, opts))}</div>`;

/** 橫著滑的小張（放在 .hscroll 裡）：圖、品名、價格 */
export function Mini(item, { tier = tierNow() } = {}) {
  if (item.line === "women") return html`<div class="hm-mini is-dress">${Dress(item, { tier })}</div>`;
  return Good(item, { tier, cost: item.line === "daigou" ? DgCost(item) : html`<span class="hm-pr">${item.quote ? html`<span class="hm-ask">私訊報價</span>` : Yen(priceOf(item, tier), { size: 21 })}</span>`, meta: item.line === "daigou" ? null : badgeOf(item).text, cls: `hm-mini ${item.line === "daigou" ? "is-wide" : ""}` });
}
