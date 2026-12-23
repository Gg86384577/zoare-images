// 客人版 — 官方 LINE：ID、打開對話的按鈕
// 正式版直接跳到 LINE 的對話，話先幫他打好（他自己按送出才會傳）；預覽版跳不出去，只能複製 ID。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";

export const LINE_ID = "@475fizio";
const id = encodeURIComponent(LINE_ID);
export const lineUrl = (text = "") => (text ? `https://line.me/R/oaMessage/${id}/?${encodeURIComponent(text)}` : `https://line.me/R/ti/p/${id}`);

/** 打開 LINE 的按鈕。getText 可以是字，也可以是函式（按下去的時候才拿，客人改過的字才會帶過去） */
export function LineLink(label = "打開 LINE", getText = "", cls = "btn-block") {
  const text = () => (typeof getText === "function" ? getText() : getText);
  return html`<a class=${`btn btn-line ${cls}`} href=${lineUrl(text())} target="_blank" rel="noopener" @click=${(e) => { e.currentTarget.href = lineUrl(text()); }}>${icon("chat")}${label}</a>`;
}
