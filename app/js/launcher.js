// ZOARÉ app — 入口頁：選「客人版」或「老闆調度台」，順便可以換主色。
import { html, svg } from "./core/dom.js";
import { icon } from "./core/icons.js";
import { Screen, nav, openApp, LOGO_DARK } from "./core/app.js";
import { confirmSheet, toast } from "./core/sheet.js";
import { clearAll } from "./core/store.js";
import { ACCENTS, prefs, setAccent } from "./data/prefs.js";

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
  const swatches = () => ACCENTS.map((a) => html`
    <button class="lc-swatch ${prefs.get().accent === a.id ? "is-on" : ""}" type="button" aria-label=${`主色：${a.name}`} aria-pressed=${String(prefs.get().accent === a.id)}
      @click=${(e) => {
        setAccent(a.id);
        for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-pressed", String(b === e.currentTarget)); }
      }}>
      <i style=${`background:${a.swatch}`}></i><span>${a.name}</span>
    </button>`);

  async function resetDemo() {
    const ok = await confirmSheet({ title: "重設示範資料？", text: "購物車、訂單、我的商城、調度台的任務都會回到一開始的樣子。", yes: "重設", no: "先不要" });
    if (!ok) return;
    clearAll({ keep: ["prefs"] });        // 主色是你的偏好，不跟著重設
    toast("已重設，全部回到一開始的樣子");
  }

  return Screen({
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

        <button class="card-glass theme-dark lc-card lc-dark" type="button" @click=${() => openApp("console")}>
          <span class="row g4">
            <span class="lc-ico">${icon("tree")}</span>
            <span class="col grow">
              <span class="t-over">給老闆</span>
              <span class="t-heading">調度台</span>
            </span>
            <span class="lc-go">${icon("arrow-r", "ic-sm")}</span>
          </span>
          <span class="t-body lc-desc">交代一句話，調度員自動分配模組；說「以後都…」就存成技能。</span>
          ${miniTree()}
          <span class="row g2 wrap">
            <span class="badge badge-action">樹狀圖看進度</span>
            <span class="badge badge-action">自動存技能</span>
            <span class="badge badge-action">輕重緩急排程</span>
          </span>
        </button>
      </div>

      <div class="section fx-rise" style="--i:5">
        <div class="section-head"><h2 class="t-title">客人版的主色</h2><span class="t-caption t-2">點了馬上換</span></div>
        <div class="lc-swatches">${swatches()}</div>
      </div>

      <div class="section fx-rise" style="--i:6">
        <div class="notice">${icon("info")}<span>這是設計預覽：商品是真的，訂單、湊單進度、調度台的任務是示範資料，只存在這台裝置。</span></div>
        <button class="btn btn-plain" type="button" @click=${resetDemo}>${icon("refresh")}重設示範資料</button>
      </div>`,
  });
}
