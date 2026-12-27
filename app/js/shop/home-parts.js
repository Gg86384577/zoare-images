// 首頁的零件：鏤空的字、一段的標題、一個商品、湊單的槽。
// 首頁是一疊剪紙（老闆 12/26）：光從左上方來，影子都落在右下。商品直接放在紙上；有背景的照片放在紙上挖出來的方框裡。
// 樣式在 css/home.css；要放哪些商品、寫什麼字在 data/front.js。
import { html } from "../core/dom.js";
import { nt } from "../core/format.js";
import { nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { Shot, hasCut } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { priceOf, vipSave } from "../data/rules.js";
import { plainName } from "../data/front.js";
import { onceName } from "../data/names.js";
import { openItem } from "./parts.js";

/**
 * 紙上鏤空的字：洞的形狀（media/paper/<名字>-in.webp）塗上這一區的顏色，上面再蓋一層洞口的影子（-up.webp）。
 * 所以客人換了顏色，字也跟著換。say＝旁白要唸的字；不寫就不唸（旁邊已經有了）
 */
export const Cut = (name, cls = "", say = "") => html`<span class=${`hm-cut ${cls}`} role=${say ? "img" : null} aria-label=${say || null} aria-hidden=${say ? null : "true"}><i style=${`-webkit-mask-image:url(media/paper/${name}-in.webp);mask-image:url(media/paper/${name}-in.webp)`}></i><img src=${`media/paper/${name}-up.webp`} alt="" draggable="false" decoding="async"></span>`;

/** 品名換行換得漂亮：款式前面的「·」不用寫，「Hello Kitty」「Type-C」不拆成兩行 */
export const neat = (name) => name.replace(/ [·・] /g, " ").replace(/Hello Kitty/g, "Hello\u00a0Kitty").replace(/([A-Za-z])-(?=[A-Za-z])/g, "$1-\u2060").replace(/第 (\d+) (?=[彈期季集])/g, "第\u00a0$1\u00a0");

/** 商品的名字，照這一頁的寫法 */
export const nameOf = (item) => neat(onceName(plainName(item)));

/** 數字跟單位不拆成兩行：「每人最多 30 個」 */
export const tight = (s) => String(s).replace(/([\u4e00-\u9fff]) (?=\d)/g, "$1\u00a0").replace(/(\d) (?=[\u4e00-\u9fff])/g, "$1\u00a0");

/** 一段的標題：大標、一句說明、右邊「看全部」 */
export const Head = (title, { sub, more, go } = {}) => html`<div class="hm-strip"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : null}</div>${more ? html`<button class="hm-mo" type="button" aria-label=${`${title}，${more}`} @click=${go}><span>${more}</span></button>` : null}</div>`;

/** 紙做的白色按鈕（不是主要動作的） */
export const Ghost = (label, go, cls = "") => html`<button class=${`hm-ghost ${cls}`} type="button" @click=${go}>${label}</button>`;

/** 價格；還不是 VIP 的，旁邊寫 VIP 價。沒標價的寫「私訊報價」 */
export function Cost(item, { tier, size = 23 } = {}) {
  if (item.quote) return html`<span class="hm-pr"><span class="hm-ask">${item.line === "daigou" ? "價格還沒公布" : "私訊報價"}</span></span>`;
  const vip = tier !== "vip" && item.line !== "daigou" && vipSave(item) > 0;
  return html`<span class="hm-pr">${Yen(priceOf(item, tier), { size })}${vip ? html`<em>VIP ${nt(priceOf(item, "vip"))}</em>` : null}</span>`;
}

/**
 * 商品的圖。有去背照：直接放在紙上，影子落在右下；沒有：照片放在紙上挖出來的方框裡，整張看得到、不裁。
 * box＝方框的樣子："" 方的｜"is-tall" 穿搭照 3:4｜"is-wide" 代購那種寬的照片
 */
export const Thing = (item, { box = "", ref, eager = false } = {}) => html`<span class=${`hm-pim ${hasCut(item) && box !== "is-tall" ? "is-cut" : "is-photo"} ${box}`}>${Shot(item, { shadow: false, ref, eager })}</span>`;

/** 一個商品：圖在上、字在下，什麼都不蓋在商品上。top＝品名上面那一行（倒數），sub＝品名下面那一行 */
export function Good(item, { tier, box, top, sub, cls = "" } = {}) {
  let img;
  return html`<button class=${`hm-it ${cls}`} type="button" data-id=${item.id} @click=${() => openItem(item, img)}>
    ${Thing(item, { box, ref: (x) => { img = x; } })}
    <span class="hm-tx">${top ? html`<span class="hm-clk">${top}</span>` : null}<b class="hm-n clamp-2">${nameOf(item)}</b>${sub ? html`<span class="hm-s">${tight(sub)}</span>` : null}${Cost(item, { tier })}</span>
  </button>`;
}

/** 紙上挖的一條槽，湊了多少就填多少 */
export const Slot = (pct, label) => html`<span class="hm-slot" role="progressbar" aria-valuenow=${pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${label} 湊單進度`}><i style=${`width:${Math.max(3, pct)}%`}></i></span>`;

/** 一組的進度：big 是最上面那一條。el.sync(p) 原地換數字、把槽填到新的位置 */
export function Pool(p, big) {
  let num, fill;
  const slot = Slot(p.pct, p.label), pct = html`<strong class="hm-pct"><span ref=${(x) => { num = x; }}>${p.pct}</span><small>%</small></strong>`;
  fill = slot.firstElementChild;
  const el = big
    ? html`<div class="hm-mine" data-pool=${p.id}><h2>湊單進度</h2><p><b>${p.label}</b>${p.note}</p>${pct}${slot}<button class="hm-over" type="button" aria-label=${`${p.label} ${p.pct}%，看湊單進度`} @click=${() => nav.push("pools")}></button></div>`
    : html`<div class="hm-other" data-pool=${p.id}><b>${p.label}</b>${pct}${slot}<button class="hm-over" type="button" aria-label=${`${p.label} ${p.pct}%，看湊單進度`} @click=${() => nav.push("pools")}></button></div>`;
  el.sync = (q) => {
    if (num.textContent === String(q.pct)) return;
    num.textContent = String(q.pct); bump(num.parentElement);
    fill.style.width = `${Math.max(3, q.pct)}%`; slot.setAttribute("aria-valuenow", String(q.pct));
    el.querySelector(".hm-over").setAttribute("aria-label", `${q.label} ${q.pct}%，看湊單進度`);
  };
  return el;
}
