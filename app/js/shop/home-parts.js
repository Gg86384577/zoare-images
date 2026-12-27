// 首頁的零件：鏤空的字、一段的標題、一個商品、湊單的進度、女裝的一件。
// 封面是主角，往下捲就安靜下來（ChatGPT 12/27：每一屏只能有一個最先被看到的東西）：鏤空的大字只有封面有，下面的字都是平的；
// 商品圖都放在同一種格子裡，去背的、有背景的照片排在一起才整齊。樣式在 css/home.css；要放哪些商品、寫什麼字在 data/front.js。
import { html } from "../core/dom.js";
import { nt } from "../core/format.js";
import { nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { Shot, hasCut } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { priceOf, vipSave, dgLimitText } from "../data/rules.js";
import { listName, dgWhat } from "../data/front.js";
import { clothDots } from "../data/cloth.js";
import { sizesText } from "../data/size.js";
import { openItem } from "./parts.js";

/**
 * 紙上鏤空的字：洞的形狀（media/paper/<名字>-in.webp）塗上這一區的顏色，上面再蓋一層洞口的影子（-up.webp）。
 * 所以客人換了顏色，字也跟著換。say＝旁白要唸的字；不寫就不唸（旁邊已經有了）
 */
export const Cut = (name, cls = "", say = "") => html`<span class=${`hm-cut ${cls}`} role=${say ? "img" : null} aria-label=${say || null} aria-hidden=${say ? null : "true"}><i style=${`-webkit-mask-image:url(media/paper/${name}-in.webp);mask-image:url(media/paper/${name}-in.webp)`}></i><img src=${`media/paper/${name}-up.webp`} alt="" draggable="false" decoding="async"></span>`;

/** 品名換行換得漂亮：款式前面的「·」不用寫，「Hello Kitty」「Type-C」不拆成兩行 */
export const neat = (name) => name.replace(/ [·・] /g, " ").replace(/Hello Kitty/g, "Hello\u00a0Kitty").replace(/([A-Za-z])-(?=[A-Za-z])/g, "$1-\u2060").replace(/第 (\d+) (?=[彈期季集])/g, "第\u00a0$1\u00a0");

/** 長長的衣服名字：在詞跟詞中間換行，不會把「雪尼爾」拆成兩半（塞看不見的換行點） */
const WORDS = /冬季|夏季|春夏|秋冬|加絨|磨毛|雪尼爾|羽絨|高腰|低腰|毛領|大毛領|立領|翻領|圓領|高領|半高領|V領|綁帶|抽繩|連帽|麵包|鋪棉|雙排扣|西裝|寬鬆|寬版|寬袖|落肩|針織|毛呢|輕量|長版|中長|短版|弧形|背心＋|披肩|碎花|灰毛/g;
export const soft = (name) => name.replace(WORDS, "$&\u200b").replace(/\u200b+$/, "");

/** 商品的名字，照這一頁的寫法 */
export const nameOf = (item) => neat(listName(item));

/** 數字跟單位不拆成兩行：「每人最多 30 個」 */
export const tight = (s) => String(s).replace(/([\u4e00-\u9fff]) (?=\d)/g, "$1\u00a0").replace(/(\d) (?=[\u4e00-\u9fff])/g, "$1\u00a0");

/** 一段的標題：大標、一句說明、右邊「看全部」 */
export const Head = (title, { sub, more, go } = {}) => html`<div class="hm-strip"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : null}</div>${more ? html`<button class="hm-mo" type="button" aria-label=${`${title}，${more}`} @click=${go}><span>${more}</span></button>` : null}</div>`;

/** 不是主要動作的按鈕 */
export const Ghost = (label, go, cls = "") => html`<button class=${`hm-ghost ${cls}`} type="button" @click=${go}>${label}</button>`;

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

/** 商品圖的格子：去背的放在淡淡的底上，有背景的照片整張放進去、不裁。每一格一樣大，排在一起才整齊 */
export const Tile = (item, { cls = "", ref, eager = false } = {}) => html`<span class=${`hm-tile ${hasCut(item) ? "is-cut" : "is-photo"} ${cls}`}>${Shot(item, { shadow: false, ref, eager })}</span>`;

/** 一個商品：圖在上、字在下，什麼都不蓋在商品上。top＝品名上面那一行（倒數），cost＝價格那一塊 */
export function Good(item, { tier, top, cost, cls = "" } = {}) {
  let img;
  return html`<button class=${`hm-it ${cls}`} type="button" data-id=${item.id} @click=${() => openItem(item, img)}>
    ${Tile(item, { ref: (x) => { img = x; } })}
    <span class="hm-tx">${top ? html`<span class="hm-clk">${top}</span>` : null}<b class="hm-n clamp-2">${nameOf(item)}</b>${cost || Cost(item, { tier })}</span>
  </button>`;
}

/** 女裝的一件：照片、品名、價格、顏色和尺寸。同一排的價格要對齊，才好比（css 的 .hm-dress） */
export function Dress(item, { tier } = {}) {
  let img;
  const { dots, more } = clothDots(item.colors), vip = tier !== "vip" && !item.quote && vipSave(item) > 0;
  return html`<button class="hm-dr" type="button" data-id=${item.id} aria-label=${`${item.name}，${item.quote ? "私訊報價" : nt(priceOf(item, tier))}`} @click=${() => openItem(item, img)}>
    <img src=${item.img} alt="" loading="lazy" decoding="async" draggable="false" ref=${(x) => { img = x; }}>
    <b class="clamp-2">${soft(listName(item))}</b>
    <span class="hm-dp">${item.quote ? html`<strong class="is-ask">私訊報價</strong>` : html`<strong><small>NT$</small>${nt(priceOf(item, tier)).slice(3)}</strong>${vip ? html`<em>VIP ${nt(priceOf(item, "vip"))}</em>` : null}`}</span>
    <span class="hm-dc">${dots.length ? html`<i>${dots.map((c) => html`<u style=${`background:${c}`}></u>`)}</i>` : null}${more ? html`<span>${dots.length ? `＋${more} 色` : `${more} 色`}</span>` : null}<span>${sizesText(item.sizes)}</span></span>
  </button>`;
}

/** 一組的湊單進度：名字、細細的一條、幾成。el.sync(p) 原地換數字、把條填到新的位置 */
export function Pool(p) {
  let num, fill;
  const wide = (n) => `width:${Math.max(3, n)}%`, say = (q) => `${q.label} ${q.pct}%，看湊單進度`;
  const el = html`<button class="hm-pool" type="button" data-pool=${p.id} aria-label=${say(p)} @click=${() => nav.push("pools")}>
    <span><b>${p.label}</b>${p.note}</span><strong><span ref=${(x) => { num = x; }}>${p.pct}</span><small>%</small></strong>
    <i role="progressbar" aria-valuenow=${p.pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${p.label} 湊單進度`}><u style=${wide(p.pct)} ref=${(x) => { fill = x; }}></u></i></button>`;
  el.sync = (q) => {
    if (num.textContent === String(q.pct)) return;
    num.textContent = String(q.pct); bump(num.parentElement);
    fill.style.cssText = wide(q.pct); fill.parentElement.setAttribute("aria-valuenow", String(q.pct));
    el.setAttribute("aria-label", say(q));
  };
  return el;
}
