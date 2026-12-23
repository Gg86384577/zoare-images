// 每一段最上面那一行：標題、一句說明、右邊的「看全部 ›」。兩個 app 都用這個，長得才會一樣
import { html } from "./dom.js";
import { icon } from "./icons.js";

export function SectionHead(title, { sub, more, onMore, big = true } = {}) {
  return html`<div class="section-head">
    <div class="col grow"><h2 class=${big ? "t-h1" : "t-heading"}>${title}</h2>${sub ? html`<span class="t-caption t-2">${sub}</span>` : null}</div>
    ${more ? html`<button class="sec-more" type="button" aria-label=${`${title}：${more}`} @click=${onMore}>${more}${icon("chev-r", "ic-xs")}</button>` : null}
  </div>`;
}
