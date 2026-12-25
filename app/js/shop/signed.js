// 客人版 — 從主畫面的 app 按「使用 LINE 登入」，LINE 登入完停在別的地方（LINE 裡面、手機的瀏覽器）：
// 這裡已經登入好了，主畫面的 app 還不知道。教他把登入帶回去。
//   安卓    按一下就回去：連結會打開主畫面的 app（或跟它共用登入的瀏覽器）
//   iPhone  各存各的：複製登入碼，回到 app 貼上
import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { place } from "../core/place.js";
import { isLive } from "../data/session.js";

export default async function Signed() {
  const live = isLive() ? await import("../live/shop.js") : null, p = place(), back = p.os !== "ios";
  const code = () => copyText(live ? live.token() : "", "登入碼複製好了");
  const steps = back ? ["按「回到 app」", "沒有跳回去的話：複製登入碼，回到主畫面的 ZOARÉ，按「貼上登入碼」"] : ["按「複製登入碼」", "回到主畫面，打開 ZOARÉ", "按「貼上登入碼」，就進去了"];
  const btn = (main, ic, text, go) => html`<button class=${`btn ${main ? "btn-primary btn-lg" : "btn-ghost btn-lg"} grow`} type="button" @click=${go}>${main ? icon(ic) : null}${text}</button>`;
  return Screen({
    title: "登入好了", back: true, className: "ga", pg: "cover", sub: "最後一步，把登入帶回主畫面的 ZOARÉ。",
    body: html`<section class="section part">
        <ol class="ga-next">${steps.map((t, i) => html`<li><b class="ga-n">${i + 1}</b><span>${t}</span></li>`)}</ol>
        <p class="notice">${icon("shield")}<span>登入碼等於你的帳號，只能自己貼，不要傳給別人。</span></p>
        <button class="btn btn-plain" type="button" @click=${() => nav.pop()}>不用了，在這裡逛就好</button>
      </section>`,
    cta: back ? html`<div class="row g3 grow">${btn(false, "", "複製登入碼", code)}${btn(true, "arrow-ur", "回到 app", () => { location.href = live ? live.homeLink({ go: "" }) : "#"; })}</div>` : btn(true, "copy", "複製登入碼", code),
  });
}
