// 客人版 — 還沒登入的封面。沒登入只看得到這一頁：不放品名、不放價錢，登入之後才看得到商品。
// 連不上伺服器的時候也停在這裡，按鈕換成「再試一次」。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav, restart, LOGO } from "../core/app.js";
import { Shot, shotRatio } from "../core/shot.js";
import { isLive } from "../data/session.js";
import { carryOf, startSay } from "../data/startlink.js";

/** 封面上的三樣：中間那個大一點，左右各一個，互不壓到 */
const STARS = ["p035", "p016", "p082"];

export default function Login({ params }) {
  const off = params.offline;
  const go = async () => {
    if (!isLive()) return nav.pop();                     // 示範：從「我的」進來看一眼，看完回去
    if (off) return restart();
    (await import("../live/shop.js")).login(carryOf(params.start));      // 從連結來的：登入完直接到那個商品、那一區
  };
  return Screen({
    title: "登入", navbar: false, className: "lg",
    body: html`
      <section class="pg-cover lg-cover">
        <img class="logo lg-logo" src=${LOGO} alt="ZOARÉ">
        <h1 class="lg-t ming fx-print" data-title>日本角色商品批發</h1>
        <div class="lg-stars" aria-hidden="true">${STARS.map((id, i) => html`<span class="lg-star" style=${`aspect-ratio:${shotRatio({ id }).toFixed(3)};--i:${i}`}>${Shot({ id }, { eager: true, cls: "fx-place" })}</span>`)}</div>
      </section>
      <section class="lg-foot pg-paper">
        ${off ? html`<p class="t-title">連不上 ZOARÉ</p><p class="t-caption t-2">${off}</p>`
          : html`<p class="t-title">${params.why || startSay(params.start) || "登入後就看得到全部商品和價格"}</p><p class="t-caption t-2">用你平常的 LINE 就可以，不用另外註冊。</p>`}
        ${off ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${go}>${icon("refresh")}再試一次</button>`
          : html`<button class="btn btn-line btn-lg btn-block" type="button" @click=${go}>${icon("chat")}用 LINE 登入</button>`}
      </section>`,
  });
}
