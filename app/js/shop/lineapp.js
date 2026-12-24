// 客人版 — 官方 LINE：ID、打開對話的按鈕
// 正式版直接跳到 LINE 的對話，話先幫他打好（他自己按送出才會傳）；預覽版跳不出去，只能複製 ID。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { LINE_ZONES, zoneMark, zoneSay, zoneOfLine } from "../data/linezone.js";

export const LINE_ID = "@475fizio";
const id = encodeURIComponent(LINE_ID);
export const lineUrl = (text = "") => (text ? `https://line.me/R/oaMessage/${id}/?${encodeURIComponent(text)}` : `https://line.me/R/ti/p/${id}`);

/**
 * 打開 LINE 的按鈕。getText 可以是字，也可以是函式（按下去的時候才拿，客人改過的字才會帶過去）。
 * zone＝從哪一區問的（jp｜women｜daigou，字或函式）：有給的話，話的最前面會帶【女裝批發】這種記號，機器人就不用再問「批發還是代購」。
 */
export function LineLink(label = "打開 LINE", getText = "", cls = "btn-block", zone = "") {
  const now = (v) => (typeof v === "function" ? v() : v);
  const url = () => lineUrl(zoneSay(now(zone), now(getText)));
  return html`<a class=${`btn btn-line ${cls}`} href=${url()} target="_blank" rel="noopener" @click=${(e) => { e.currentTarget.href = url(); }}>${icon("chat")}${label}</a>`;
}

/**
 * 「想問哪一區？」三選一：IP批發｜女裝批發｜各國代購（跟 LINE 選單、app 最上面的三個分頁同名同順序）。
 * 一般的客服入口用；從商品、訂單、許願問的已經知道是哪一區，不用選。
 * 回傳 { el: 畫面, zone(): 現在選的那一區 }
 */
let picks = 0;
export function ZonePick(start = "jp") {
  let zone = zoneOfLine(start);
  const id = `lz-l-${++picks}`;
  let hint;
  const seg = html`<div class="seg" role="group" aria-labelledby=${id} style=${`--n:${LINE_ZONES.length}`}><i class="seg-thumb"></i>
    ${LINE_ZONES.map(([z, name]) => html`<button type="button" data-z=${z} @click=${() => { zone = z; paint(); }}>${name}</button>`)}</div>`;
  function paint() {
    seg.style.setProperty("--i", String(LINE_ZONES.findIndex((z) => z[0] === zone)));
    for (const b of seg.querySelectorAll("button")) { const on = b.dataset.z === zone; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    if (hint) hint.textContent = `打開 LINE 的時候會先幫你打好「${zoneMark(zone)}」，我們就知道你問的是哪一區。`;
  }
  const el = html`<div class="field lz-pick"><span class="field-label" id=${id}>想問哪一區？</span>${seg}<span class="field-hint" aria-live="polite" ref=${(x) => { hint = x; }}></span></div>`;
  paint();
  return { el, zone: () => zone };
}
