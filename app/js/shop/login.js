// 客人版 — 還沒登入的封面。沒登入只看得到這一頁：不放品名、不放價錢，登入之後才看得到商品。
// 三種登入一樣大：LINE、Apple、Google（伺服器開了哪幾種就放哪幾種；要說的話在 data/who.js 的 loginView）。
// 連不上伺服器的時候也停在這裡，按鈕換成「再試一次」。
// 主畫面的 app 去登入，LINE 登入完有時候會停在別的瀏覽器（shop/signed.js 教他複製登入碼）：這裡可以貼上；別的地方登入好了，回到這裡會自己進去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { place, webOf, APP_NAME } from "../core/place.js";
import { openSheet } from "../core/sheet.js";
import { reduced } from "../core/motion.js";
import { Screen, restart } from "../core/app.js";
import { isLive } from "../data/session.js";
import { carryOf, startSay } from "../data/startlink.js";
import { loginView, lastWay, LAW, PASTE } from "../data/who.js";
import { at } from "../live/api.js";
import { WayButtons, haveNow, demoIn } from "./who.js";
import { Cats } from "./cats.js";

export default function Login({ params }) {
  const live = isLive(), p = place(), home = live && p.home;
  const v = loginView({ have: haveNow(), inside: live && p.inside, where: APP_NAME[p.app], web: webOf(p), last: lastWay(), why: params.why, say: startSay(params.start), offline: params.offline, live, home });
  /** 從連結來的：登入完直接到那個商品、那一區。示範版：從「我的」進來看一眼，按哪一個都回去看示範資料 */
  const cats = Cats();
  const go = async (way) => {
    cats.all();
    try {
      if (live) return await (await import("../live/shop.js")).signIn(way, home && way === "line" ? "go-app" : carryOf(params.start));
      await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 420));      // 先看到整櫃貓抬頭，再進去
      return demoIn(way);
    } catch (e) { cats.rest(); throw e; }
  };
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
  let panel;
  const el = Screen({
    title: "登入", navbar: false, className: "lg",
    body: html`<section class="lg-p vellum" ref=${(x) => { panel = x; }}>
      <h1 class="sr-only" data-title>ZOARÉ 日本 IP 商品批發</h1>
      <p class="lg-say">${v.title}</p>${v.note ? html`<p class="lg-note">${v.note}</p>` : null}
      ${v.retry ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => restart()}>${icon("refresh")}${v.retry}</button>` : WayButtons(v.ways, go)}
      ${v.paste ? html`<button class="btn btn-plain" type="button" @click=${paste}>${v.paste}</button>` : null}
      ${v.hint || v.demo ? html`<p class="lg-hint">${(v.hint || v.demo).match(/[^，]+，?/g).map((t) => html`<span>${t}</span>`)}</p>` : null}
      ${live ? html`<a class="lg-law" href=${at(LAW.path)} target="_blank" rel="noopener">${LAW.agree}<u>${LAW.name}</u></a>` : html`<p class="lg-law">${LAW.agree}${LAW.name}</p>`}
    </section>`,
  });
  el.prepend(cats.el);
  const lay = () => cats.lay(panel), size = typeof ResizeObserver === "function" ? new ResizeObserver(lay) : null;
  size?.observe(el); size?.observe(panel);
  /** 從登入頁按上一頁回來的：整櫃還抬著頭，再睡 */
  const again = () => cats.rest();
  window.addEventListener("pageshow", again);
  el.onLeave = (next) => cats.leave(panel, next.querySelector(".hm-logo img"));
  el.onShow = () => { lay(); cats.open(panel, !!(params.why || params.offline || params.start)); };
  const ends = [() => { cats.stop(); size?.disconnect(); window.removeEventListener("pageshow", again); }];
  el.onDestroy = () => { for (const f of ends) f(); };
  if (home) {
    // 登入跳出去做的：回到這裡的時候看一下，登入好了就直接進去
    const look = async () => { if (!document.hidden && el.isConnected) (await import("../live/shop.js")).cameBack(); };
    for (const [on, ev] of [[document, "visibilitychange"], [window, "pageshow"], [window, "storage"]]) on.addEventListener(ev, look);
    ends.push(() => { for (const [on, ev] of [[document, "visibilitychange"], [window, "pageshow"], [window, "storage"]]) on.removeEventListener(ev, look); });
  }
  return el;
}
