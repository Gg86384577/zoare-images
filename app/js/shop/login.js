// 客人版 — 還沒登入的封面。沒登入只看得到這一頁：不放品名、不放價錢，登入之後才看得到商品。
// 連不上伺服器的時候也停在這裡，按鈕換成「再試一次」。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav, restart, logoSrc } from "../core/app.js";
import { Shot, shotRatio } from "../core/shot.js";
import { isLive } from "../data/session.js";

/** 封面上的三樣（代號、位置在 css .lg-1 ~ .lg-3） */
const STARS = ["p016", "p035", "p082"];

export default function Login({ params }) {
  const off = params.offline;
  const go = async () => {
    if (!isLive()) return nav.pop();                     // 示範：從「我的」進來看一眼，看完回去
    if (off) return restart();
    (await import("../live/shop.js")).login();
  };
  return Screen({
    title: "登入", navbar: false, className: "lg",
    body: html`
      <section class="pg-cover grain lg-cover">
        <img class="logo lg-logo" src=${logoSrc("cover")} alt="ZOARÉ">
        <h1 class="lg-t ming fx-print" data-title>日本角色<br>商品批發</h1>
        <div class="lg-stars" aria-hidden="true">${STARS.map((id, i) => html`<span class=${`lg-star lg-${i + 1}`} style=${`aspect-ratio:${shotRatio({ id }).toFixed(3)}`}>${Shot({ id }, { eager: true, cls: "fx-place" })}</span>`)}</div>
      </section>
      <section class="lg-foot pg-paper">
        ${off ? html`<p class="t-title">連不上 ZOARÉ</p><p class="t-caption t-2">${off}</p>`
          : html`<p class="t-title">${params.why || "登入後就看得到全部商品和價格"}</p><p class="t-caption t-2">用你平常的 LINE 就可以，不用另外註冊。</p>`}
        ${off ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${go}>${icon("refresh")}再試一次</button>`
          : html`<button class="btn btn-line btn-lg btn-block" type="button" @click=${go}>${icon("chat")}用 LINE 登入</button>`}
      </section>`,
  });
}
