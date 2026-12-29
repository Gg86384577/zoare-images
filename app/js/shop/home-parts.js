// 首頁的零件：鏤空的字、一段的標題、湊單的進度。商品卡在 cards.js（逛逛、商品頁也用）。
// 封面是主角，往下捲就安靜下來（ChatGPT 12/27：每一屏只能有一個最先被看到的東西）：鏤空的大字只有封面有，下面的字都是平的；
// 樣式在 css/home.css；要放哪些商品、寫什麼字在 data/front.js。
import { html } from "../core/dom.js";
import { nav } from "../core/app.js";
import { bump } from "../core/motion.js";

/**
 * 紙上鏤空的字：洞的形狀（media/paper/<名字>-in.webp）塗上這一區的顏色，上面再蓋一層洞口的影子（-up.webp）。
 * 所以客人換了顏色，字也跟著換。say＝旁白要唸的字；不寫就不唸（旁邊已經有了）
 */
export const Cut = (name, cls = "", say = "") => html`<span class=${`hm-cut ${cls}`} role=${say ? "img" : null} aria-label=${say || null} aria-hidden=${say ? null : "true"}><i style=${`-webkit-mask-image:url(media/paper/${name}-in.webp);mask-image:url(media/paper/${name}-in.webp)`}></i><img src=${`media/paper/${name}-up.webp`} alt="" draggable="false" decoding="async"></span>`;

/** 一段的標題：大標、一句說明、右邊「看全部」 */
export const Head = (title, { sub, more, go } = {}) => html`<div class="hm-strip"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : null}</div>${more ? html`<button class="hm-mo" type="button" aria-label=${`${title}，${more}`} @click=${go}><span>${more}</span></button>` : null}</div>`;

/** 不是主要動作的按鈕 */
export const Ghost = (label, go, cls = "") => html`<button class=${`hm-ghost ${cls}`} type="button" @click=${go}>${label}</button>`;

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
