// ZOARÉ app — 入口頁：選「客人版」或「老闆調度台」，順便選兩邊的顏色。
import { html, svg, mount } from "./core/dom.js";
import { icon } from "./core/icons.js";
import { Screen, nav, openApp, LOGO_DARK } from "./core/app.js";
import { confirmSheet, toast } from "./core/sheet.js";
import { clearAll } from "./core/store.js";
import { ColorPicker } from "./core/colorpick.js";
import { choicesOf, colorOf, modeOf, setColor, paintPlace } from "./data/prefs.js";
import { chiefName } from "./data/crew.js";

/** 調度台卡片上的小樹狀圖（裝飾）：線會流動，表示事情正在一站一站往前走 */
function miniTree() {
  return svg`<svg class="lc-tree" viewBox="0 0 300 96" aria-hidden="true">
    <path class="lc-link" d="M44 48 C 78 48, 74 20, 110 20" />
    <path class="lc-link" d="M44 48 C 78 48, 74 76, 110 76" />
    <path class="lc-link is-flow" d="M134 20 C 160 20, 160 20, 186 20" />
    <path class="lc-link" d="M134 76 C 160 76, 160 76, 186 76" />
    <path class="lc-link is-flow" d="M210 20 C 236 20, 236 20, 262 20" />
    <circle class="lc-node is-you" cx="32" cy="48" r="12" />
    <circle class="lc-node is-done" cx="122" cy="20" r="12" />
    <circle class="lc-node" cx="122" cy="76" r="12" />
    <circle class="lc-node is-now" cx="198" cy="20" r="12" />
    <circle class="lc-node" cx="198" cy="76" r="12" />
    <circle class="lc-node is-need" cx="274" cy="20" r="12" />
    <text class="lc-t" x="32" y="52">你</text>
    <text class="lc-t" x="122" y="24">文</text>
    <text class="lc-t" x="122" y="80">巡</text>
    <text class="lc-t" x="198" y="24">圖</text>
    <text class="lc-t" x="198" y="80">表</text>
    <text class="lc-t" x="274" y="24">發</text>
  </svg>`;
}

export default function Launcher() {
  // 顏色：先選哪一個 app，再點顏色。調度台的顏色直接反映在上面那張深色卡片上
  let place = "shop", pickHost, seg;
  function Colors() {
    return ColorPicker({ choices: choicesOf(place), value: colorOf(place), mode: modeOf(place), label: place === "shop" ? "客人版的顏色" : "調度台的顏色",
      onPick: (id) => { setColor(place, id); paintPlace(deskCard, "console"); } });
  }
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

  let deskCard;
  const el = Screen({
    navbar: false,
    className: "launcher",
    body: html`
      <header class="section lc-head fx-stagger">
        <img class="logo-lg" src=${LOGO_DARK} alt="ZOARÉ">
        <h1 class="t-display">今天要<span class="t-grad">做什麼</span>？</h1>
        <p class="t-body t-2">一個入口，兩個 app。現在是示範資料，放心點、放心試。</p>
      </header>

      <div class="section fx-stagger">
        <button class="card-glass glass glass-float lc-card" type="button" @click=${() => openApp("shop")}>
          <span class="lc-orb" aria-hidden="true"><i></i><i></i></span>
          <span class="row g4">
            <span class="lc-ico">${icon("bag")}</span>
            <span class="col grow">
              <span class="t-over">給客人</span>
              <span class="t-heading">客人版</span>
            </span>
            <span class="lc-go">${icon("arrow-r", "ic-sm")}</span>
          </span>
          <span class="t-body lc-desc">批發、代購、女裝批發一次逛；還能開自己的商城，點一下就上架。</span>
          <span class="row g2 wrap">
            <span class="badge badge-action">湊單進度看得到</span>
            <span class="badge badge-action">一鍵上架</span>
            <span class="badge badge-action">套自己的公式</span>
          </span>
        </button>

        <button class="card-glass theme-dark lc-card lc-dark" type="button" ref=${(x) => { deskCard = x; }} @click=${() => openApp("console")}>
          <span class="row g4">
            <span class="lc-ico">${icon("tree")}</span>
            <span class="col grow">
              <span class="t-over">給老闆</span>
              <span class="t-heading">調度台</span>
            </span>
            <span class="lc-go">${icon("arrow-r", "ic-sm")}</span>
          </span>
          <span class="t-body lc-desc">交代一句話，${chiefName()}就派 bot 去做；說「以後都…」就記成技能。</span>
          ${miniTree()}
          <span class="row g2 wrap">
            <span class="badge badge-action">樹狀圖看進度</span>
            <span class="badge badge-action">自動存技能</span>
            <span class="badge badge-action">輕重緩急排程</span>
          </span>
        </button>
      </div>

      <div class="section fx-rise" style="--i:5">
        <div class="section-head"><h2 class="t-title">顏色自己選</h2><span class="t-caption t-2">點了馬上換</span></div>
        <div class="card card-pad col g4">
          <div class="seg" role="group" aria-label="要換哪一個 app 的顏色" style="--n:2" ref=${(x) => { seg = x; }}>
            <i class="seg-thumb"></i>
            <button type="button" data-p="shop" @click=${() => choose("shop")}>客人版</button>
            <button type="button" data-p="console" @click=${() => choose("console")}>調度台</button>
          </div>
          <div ref=${(x) => { pickHost = x; }}></div>
        </div>
      </div>

      <div class="section fx-rise" style="--i:6">
        <div class="notice">${icon("info")}<span>這是設計預覽：商品是真的，訂單、湊單進度、調度台的任務是示範資料，只存在這台裝置。</span></div>
        <button class="btn btn-plain" type="button" @click=${resetDemo}>${icon("refresh")}重設示範資料</button>
      </div>`,
  });
  choose("shop");
  paintPlace(deskCard, "console");
  return el;
}
