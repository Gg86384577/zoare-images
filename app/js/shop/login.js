// 客人版 — 還沒登入的封面。沒登入只看得到這一頁：不放品名、不放價錢，登入之後才看得到商品。
// 連不上伺服器的時候也停在這裡，按鈕換成「再試一次」。
// 主畫面的 app 去登入，LINE 登入完有時候會停在別的瀏覽器（shop/signed.js 教他複製登入碼）：這裡可以貼上；別的地方登入好了，回到這裡會自己進去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { place } from "../core/place.js";
import { openSheet } from "../core/sheet.js";
import { Screen, nav, restart, LOGO } from "../core/app.js";
import { Shot, shotRatio } from "../core/shot.js";
import { isLive } from "../data/session.js";
import { carryOf, startSay } from "../data/startlink.js";

/** 封面上的三樣：中間那個大一點，左右各一個，互不壓到 */
const STARS = ["p035", "p016", "p082"];

export default function Login({ params }) {
  const off = params.offline, home = isLive() && place().home;
  const go = async () => {
    if (!isLive()) return nav.pop();                     // 示範：從「我的」進來看一眼，看完回去
    if (off) return restart();
    (await import("../live/shop.js")).login(home ? "go-app" : carryOf(params.start));      // 從連結來的：登入完直接到那個商品、那一區
  };
  /** 貼上登入碼：先看剪貼簿，拿不到（手機會先問他要不要給）就開輸入框 */
  async function paste() {
    const { enter } = await import("../live/shop.js");
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch { /* 他按了不要、或這支手機不給：自己貼 */ }
    if (text && enter(text)) return;
    let input, hint;
    const go = () => { if (enter(input.value)) s.close(); else { hint.textContent = input.value.trim() ? "這不是登入碼。回到「登入好了」那一頁，再按一次「複製登入碼」" : "先把登入碼貼上來"; hint.parentNode.classList.add("is-error"); } };
    const s = openSheet({ title: "貼上登入碼", body: html`<div class="field"><label for="lg-code">長按輸入框，選「貼上」</label>
        <input class="input" id="lg-code" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(n) => { input = n; }}><p class="field-hint" ref=${(n) => { hint = n; }}>用 LINE 登入好之後，會有一顆「複製登入碼」。</p></div>`,
      foot: html`<button class="btn btn-dark btn-block" type="button" @click=${go}>進去</button>` });
  }
  const el = Screen({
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
        ${home && !off ? html`<button class="btn btn-plain" type="button" @click=${paste}>在別的地方登入好了？貼上登入碼</button>` : null}
      </section>`,
  });
  if (home) {
    // 登入跳出去做的：回到這裡的時候看一下，登入好了就直接進去
    const look = async () => { if (!document.hidden && el.isConnected) (await import("../live/shop.js")).cameBack(); };
    for (const [on, ev] of [[document, "visibilitychange"], [window, "pageshow"], [window, "storage"]]) on.addEventListener(ev, look);
    el.onDestroy = () => { for (const [on, ev] of [[document, "visibilitychange"], [window, "pageshow"], [window, "storage"]]) on.removeEventListener(ev, look); };
  }
  return el;
}
