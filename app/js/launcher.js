// ZOARÉ app — 入口頁：兩本封面，「客人版」和「調度台」，點哪本就翻開哪本；下面可以幫兩本各選一個封面色。
import { html, mount } from "./core/dom.js";
import { icon } from "./core/icons.js";
import { Screen, openApp, LOGO_DARK } from "./core/app.js";
import { confirmSheet, toast } from "./core/sheet.js";
import { clearAll } from "./core/store.js";
import { ColorPicker } from "./core/colorpick.js";
import { Shot } from "./core/shot.js";
import { Stamp, Binder } from "./core/print.js";
import { choicesOf, colorOf, setColor, paintPlace } from "./data/prefs.js";
import { chiefName, seatOrder } from "./data/crew.js";
import { BotFace, ChiefFace } from "./console/botface.js";

export default function Launcher() {
  // 顏色：先選哪一本，再點顏色，那一本的封面馬上換
  let place = "shop", pickHost, seg;
  const books = {};
  const Colors = () => ColorPicker({ choices: choicesOf(), value: colorOf(place), label: place === "shop" ? "客人版的封面色" : "調度台的封面色",
    onPick: (id) => { setColor(place, id); paintPlace(books[place], place); } });
  function choose(p) {
    place = p;
    seg.style.setProperty("--i", p === "shop" ? "0" : "1");
    for (const b of seg.querySelectorAll("button")) { const on = b.dataset.p === p; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    mount(pickHost, Colors());
  }

  async function resetDemo() {
    const ok = await confirmSheet({ title: "重設示範資料？", text: "購物車、訂單、我的商城、調度台的任務都會回到一開始的樣子；你選的顏色和取的名字會留著。", yes: "重設", no: "先不要" });
    if (!ok) return;
    clearAll({ keep: ["prefs", "crew"] });        // 顏色、調度員和 bot 的名字是你的偏好，不跟著重設
    toast("已重設，全部回到一開始的樣子");
  }

  const crew = seatOrder().slice(0, 3);
  const el = Screen({
    navbar: false,
    className: "launcher",
    body: html`
      <header class="lc-hd">
        <img class="logo-lg" src=${LOGO_DARK} alt="ZOARÉ">
        <h1 class="t-display">今天要做什麼？</h1>
      </header>

      <button class="lc-book pg-cover grain" type="button" ref=${(x) => { books.shop = x; }} @click=${() => openApp("shop")}>
        <span class="lc-shots" aria-hidden="true">${["p030", "p031", "p046"].map((id) => Shot({ id }, { eager: true }))}</span>
        <b class="lc-t">客人版</b>
        <span class="lc-p">批發、代購、女裝批發。還能開自己的商城，叫過的貨點一下就上架。</span>
        <span class="lc-go" aria-hidden="true">${icon("arrow-r")}</span>
      </button>

      <button class="lc-book lc-desk pg-cover mat" type="button" ref=${(x) => { books.console = x; }} @click=${() => openApp("console")}>
        <b class="lc-t">調度台</b>
        <span class="lc-chief" aria-hidden="true">${ChiefFace({ size: "lg" })}</span>
        <span class="lc-form form" aria-hidden="true"><span class="form-p"></span>
          <span class="lc-say">「把新品寫文案、做圖，發到 IG」</span>
          <span class="lc-crew">${crew.map((b, i) => html`${i ? html`<i class="lc-link"></i>` : null}${BotFace(b, { state: i ? "work" : "done", size: "sm" })}`)}</span>
          ${Stamp("完成", { size: "sm" })}
        </span>
        <span aria-hidden="true">${Binder("left:26px;top:88px")}</span>
        <span class="lc-p">交代一句話，${chiefName()}就派 bot 去做；說「以後都…」就記成技能。</span>
        <span class="lc-go" aria-hidden="true">${icon("arrow-r")}</span>
      </button>

      <section class="section pd-page pg-paper">
        <div class="col g1"><h2 class="t-h1">封面顏色自己選</h2><p class="t-caption">點了，那一本馬上換</p></div>
        <div class="seg" role="group" aria-label="要換哪一本的顏色" style="--n:2" ref=${(x) => { seg = x; }}>
          <i class="seg-thumb"></i>
          <button type="button" data-p="shop" @click=${() => choose("shop")}>客人版</button>
          <button type="button" data-p="console" @click=${() => choose("console")}>調度台</button>
        </div>
        <div ref=${(x) => { pickHost = x; }}></div>
      </section>

      <section class="section">
        <p class="notice">${icon("info")}<span>這是設計預覽：商品是真的，訂單、湊單進度、調度台的任務是示範資料，只存在這台裝置。</span></p>
        <button class="btn btn-plain" type="button" @click=${resetDemo}>${icon("refresh")}重設示範資料</button>
      </section>`,
  });
  choose("shop");
  for (const p of ["shop", "console"]) paintPlace(books[p], p);
  return el;
}
