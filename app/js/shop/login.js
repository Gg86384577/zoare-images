// 客人版 — 還沒登入的封面。沒登入只看得到這一頁：不放品名、不放價錢，登入之後才看得到商品。
// 三種登入一樣大：LINE、Apple、Google（伺服器開了哪幾種就放哪幾種；要說的話在 data/who.js 的 loginView）。
// 連不上伺服器的時候也停在這裡，按鈕換成「再試一次」。
// 主畫面的 app 去登入，LINE 登入完有時候會停在別的瀏覽器（shop/signed.js 教他複製登入碼）：這裡可以貼上；別的地方登入好了，回到這裡會自己進去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { place, webOf, APP_NAME } from "../core/place.js";
import { openSheet } from "../core/sheet.js";
import { Screen, restart, LOGO } from "../core/app.js";
import { Shot, shotRatio } from "../core/shot.js";
import { isLive } from "../data/session.js";
import { carryOf, startSay } from "../data/startlink.js";
import { loginView, lastWay, LAW, PASTE } from "../data/who.js";
import { at } from "../live/api.js";
import { WayButtons, haveNow, demoIn } from "./who.js";

/** 封面上的三樣：中間那個大一點，左右各一個，互不壓到 */
const STARS = ["p035", "p016", "p082"];

export default function Login({ params }) {
  const live = isLive(), p = place(), home = live && p.home;
  const v = loginView({ have: haveNow(), inside: live && p.inside, where: APP_NAME[p.app], web: webOf(p), last: lastWay(), why: params.why, say: startSay(params.start), offline: params.offline, live, home });
  /** 從連結來的：登入完直接到那個商品、那一區。示範版：從「我的」進來看一眼，按哪一個都回去看示範資料 */
  const go = async (way) => (live ? (await import("../live/shop.js")).signIn(way, home && way === "line" ? "go-app" : carryOf(params.start)) : demoIn(way));
  /** 貼上登入碼：先看剪貼簿，拿不到（手機會先問他要不要給）就開輸入框 */
  async function paste() {
    const { enter } = await import("../live/shop.js");
    let text = "";
    try { text = await navigator.clipboard.readText(); } catch { /* 他按了不要、或這支手機不給：自己貼 */ }
    if (text && enter(text)) return;
    let input, hint;
    const go = () => { if (enter(input.value)) s.close(); else { hint.textContent = PASTE.bad(input.value); hint.parentNode.classList.add("is-error"); } };
    const s = openSheet({ title: PASTE.title, body: html`<div class="field"><label for="lg-code">${PASTE.label}</label>
        <input class="input" id="lg-code" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(n) => { input = n; }}><p class="field-hint" ref=${(n) => { hint = n; }}>${PASTE.note}</p></div>`,
      foot: html`<button class="btn btn-dark btn-block" type="button" @click=${go}>${PASTE.yes}</button>` });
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
        <p class="t-title">${v.title}</p><p class="t-caption t-2">${v.note}</p>
        ${v.retry ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => restart()}>${icon("refresh")}${v.retry}</button>` : WayButtons(v.ways, go)}
        ${v.paste ? html`<button class="btn btn-plain" type="button" @click=${paste}>${v.paste}</button>` : null}
        ${v.hint || v.demo ? html`<p class="t-caption t-2 lg-hint">${(v.hint || v.demo).match(/[^，]+，?/g).map((t) => html`<span>${t}</span>`)}</p>` : null}
        ${live ? html`<a class="lg-law t-caption" href=${at(LAW.path)} target="_blank" rel="noopener">${LAW.agree}<u>${LAW.name}</u></a>` : null}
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
