// ZOARÉ app — 「裝到手機」那一頁：主畫面多一個圖示，點開就是整個螢幕的 app，不用從 App Store 下載。
// 商城和調度台長一樣，不同的只有名字、圖示、會一起帶過去的東西（js/shop/install.js、js/console/install.js 給）。
//
// 在哪裡打開就教哪幾步（core/place.js 的 guideOf）：
//   LINE 裡面        沒辦法裝：按一下換到 Safari／Chrome，登入和購物車一起帶過去
//   IG、FB 裡面      教他用瀏覽器打開，或複製連結
//   iPhone          三步，每一步畫出手機上看到的那一排；iPhone 沒有「按一下就裝」這種按鈕
//   安卓的 Chrome    按一下就裝；瀏覽器沒給那個機會的，教三步
//   電腦             請他用手機的 LINE 傳「裝到手機」，步驟先給他看；電腦的 Chrome 也能裝一個在電腦上
import { html, mount } from "./dom.js";
import { icon } from "./icons.js";
import { Screen } from "./app.js";
import { SectionHead } from "./section.js";
import { copyText } from "./copy.js";
import { place, guideOf, asPhone, webOf, APP_NAME } from "./place.js";
import { canAsk, askInstall, onInstall, justInstalled, installing } from "./homescreen.js";

/** 要不要放「裝到手機」的入口：已經是從主畫面打開的、App Store 那種安裝版，就不用 */
export const offerApp = () => !place().home;

/* ---------- 畫面 ---------- */

/** 手機的主畫面，多了這個 app 的圖示 */
const Phone = ({ name, img }) => html`<div class="ga-phone" aria-hidden="true">
  <div class="ga-status"><b>9:41</b><span></span></div>
  <div class="ga-grid">${[0, 1, 2, 3, 4, 5].map((i) => html`<i style=${`--i:${i}`}></i>`)}<span class="ga-app"><img src=${img} alt=""><b>${name}</b></span><i style="--i:6"></i></div>
</div>`;

/** 手機上看到的那一排（只是畫給他對照的，不能按）。要按的那一顆有一圈光 */
function Art([kind, label = ""], name) {
  const hit = (ic) => html`<b class="ga-hit">${icon(ic)}</b>`, url = html`<span class="ga-url">${name}</span>`, row = (cls, ...x) => html`<div class=${`ga-art ${cls}`}>${x}</div>`;
  const body = {
    dots: () => [row("is-web", url, hit("dots")), row("is-pop", icon("share"), label)],
    share: () => row("is-bar", icon("chev-l"), icon("chev-r"), hit("share"), icon("book"), icon("layers")),
    top: () => row("is-web", url, hit("share")),
    corner: () => row("is-web", icon("x"), url, hit(label || "dots")),
    kebab: () => row("is-web", url, hit("kebab")),
    paste: () => row("is-web", html`<b class="ga-hit is-text grow">${label}</b>`),
    row: () => row("is-row", label, icon("addbox")),
    add: () => row("is-head", html`<span>取消</span>`, html`<b>${label}</b>`, html`<b class="ga-hit is-text">加入</b>`),
    ok: () => row("is-head", html`<span>取消</span>`, html`<b class="ga-hit is-text">${label}</b>`),
  }[kind];
  return html`<div class="ga-arts" aria-hidden="true">${body ? body() : null}</div>`;
}
const Steps = (steps, name) => html`<ol class=${`ga-steps ${steps.length > 1 ? "" : "is-one"}`}>${steps.map((s, i) => html`<li><b class="ga-n">${i + 1}</b><div><h3>${s.t}</h3>${s.art ? Art(s.art, name) : null}${s.n ? html`<p class="t-caption t-2">${s.n}</p>` : null}</div></li>`)}</ol>`;
const Line = (ic, title, note) => html`<li class="list-row">${icon(ic)}<span class="col grow"><b class="t-body t-strong">${title}</b>${note ? html`<span class="t-caption t-2">${note}</span>` : null}</span></li>`;

/**
 * InstallScreen({ params, name, img, brings, link, pack, live, again, droid })
 *   name、img：主畫面上的名字和圖示｜brings：會一起帶過去的東西（「購物車、收藏、我的商城」）
 *   link({ moved, direct })：換到手機的瀏覽器用的連結（帶著登入）；direct＝要複製給他貼的，一定是能直接打開的網址
 *   pack()：把東西打包放上去，回傳有沒有放（live/bag.js）｜live：是不是正式版｜again：換到別的瀏覽器要再登入一次（用 Google、Apple 登入的，登入不放在網址上）
 *   droid()：安卓版放出來了沒（放在 /app/android 下載，伺服器的 app-droid.js）；有才在最上面多一列。沒給就是這個 app 沒有安卓版
 *   params.tried：剛剛已經請 LINE 跳出去過、還是在 LINE 裡面｜params.moved：剛從 LINE 換過來，東西已經打包好了
 */
export function InstallScreen({ params = {}, name, img, brings, link, pack, live, again = false, droid = null }) {
  const here = place(), pc = live && here.os === "pc" && !here.framed, pick = !live || here.framed || pc;      // 預覽、電腦：自己選看哪一種手機的
  let os = here.os === "android" ? "android" : "ios", tried = !!params.tried, busy = false, warned = false, err = "";
  let native = false;      // 有安卓版可以下載
  let packed = params.moved ? "yes" : "";      // 東西打包了沒："yes" 放好了｜"none" 這裡沒有東西要搬｜"" 還沒
  let stepsHost, bringHost, segEl, offAsk = null;
  const foot = html`<div class="ga-foot grow"></div>`;
  const real = () => (pick ? asPhone(here, os) : here);
  const guide = () => {
    if (!pick && (justInstalled() || installing())) return { how: justInstalled() ? "done" : "wait", steps: [], next: [] };
    const g = guideOf(real(), { canAsk: !pick && canAsk() });
    return g.how === "open" && tried ? { how: "leave", next: g.next, steps: [{ t: "點畫面角落的「⋮」，選用瀏覽器開啟", n: `找不到的話，複製連結，貼到 ${webOf(here)}。`, art: ["corner", "kebab"] }] } : g;
  };

  const wrap = async () => { if (await pack()) packed = "yes"; else if (packed !== "yes") packed = "none"; };
  /** 換到手機的瀏覽器：先把購物車那些打包好，再跳 */
  async function out() {
    if (busy) return;
    busy = true; err = ""; paint();
    try { await wrap(); } catch { if (!warned) { warned = true; busy = false; err = `${brings}現在帶不過去，先留在這裡。再按一次就換過去。`; paint(); return; } }      // 第二次還是不行：先換過去
    location.href = link({ moved: packed === "yes" });
    setTimeout(() => { busy = false; tried = true; paint(); }, 2600);      // 還看得到這一頁＝沒有跳出去：教他自己開
  }
  const TOP = { open: `先換到 ${webOf(here)}`, leave: `先用 ${webOf(here)} 打開`, ask: "按一下就好", wait: "正在安裝", done: "裝好了", pc: "在手機上裝", steps: "照著做" };
  const LOGIN = { yes: ["登入一起帶過去", "打開就是登入好的。"], no: ["第一次打開，要再登入一次", "這支 iPhone 的系統比較舊，登入帶不過去。"], maybe: ["第一次打開，可能要再登入一次", "有的瀏覽器不會把登入帶過去。"], again: ["第一次打開，要再登入一次", "用同一個帳號登入就好。"] };
  function paint() {
    const g = guide(), p = real(), app = APP_NAME[here.app] || "這裡", how = pc ? "pc" : g.how;
    mount(stepsHost, html`
      ${native && p.os === "android" ? html`<div class="ga-row"><a class="ga-go" href="/app/android"><img src=${img} alt=""><span class="col grow"><b class="t-body t-strong">下載安卓版 app</b><span class="t-caption t-2">手機原生的，不用透過瀏覽器</span></span>${icon("chev-r", "chev")}</a></div>` : null}
      ${SectionHead(native && p.os === "android" ? "不想下載檔案的話" : TOP[how], { sub: { open: `${app} 裡面沒辦法裝。按下面的按鈕換過去，再三步就好。`, leave: `${app} 裡面沒辦法裝，要換到 ${webOf(here)}。`, ask: `手機會問你要不要安裝 ${name}，按「安裝」。`,
        wait: `等一下，手機的主畫面就會出現 ${name} 的圖示。`, done: `到手機的主畫面，找 ${name} 的圖示。`, pc: "用手機的 LINE 傳「裝到手機」給 ZOARÉ，會回你連結。點開以後照著做：" }[how] })}
      ${g.steps.length ? Steps(g.steps, name) : null}
      ${g.next.length ? html`<div class="col g3 ga-then"><h3 class="t-title">換過去之後</h3><ol class="ga-next">${g.next.map((t, i) => html`<li><b class="ga-n">${i + 1}</b><span>${t}</span></li>`)}</ol></div>` : null}
      ${err ? html`<p class="notice notice-hot" role="alert">${icon("alert")}<span>${err}</span></p>` : null}`);
    const same = p.os !== "ios" && !p.inside;      // 安卓：主畫面的 app 跟瀏覽器共用同一份
    const bag = pc ? Line("bag", `${brings}一起搬過去`, "手機的 LINE 裡放過的會跟著過去，電腦上放的不會。") : packed === "none" ? (p.inside ? null : Line("bag", "在 LINE 裡放過的，也要搬？", `從 LINE 裡打開這一頁，${brings}才會一起搬過去。`))      // 這裡是空的
      : same ? null : Line("bag", `${brings}一起搬過去`, packed === "yes" ? "打包好了，裝好打開就看得到。" : "先放在雲端，搬好就刪掉，最多放三天。");
    mount(bringHost, html`
      ${same ? Line("check", `登入、${brings.split("、")[0]}都在`, "跟瀏覽器裡的是同一份，不用重新登入。")
        : Line("user", ...LOGIN[again && p.inside ? "again" : p.carries])}
      ${bag}
      ${Line("refresh", "不用更新", "每次打開都是最新的。")}`);
    const btn = { open: () => html`<button class="btn btn-primary btn-lg grow" type="button" disabled=${busy} @click=${out}>${busy ? "打包中…" : [icon("arrow-ur"), `用 ${webOf(here)} 打開`]}</button>`,
      leave: () => html`<button class="btn btn-primary btn-lg grow" type="button" @click=${copy}>${icon("copy")}複製連結</button>`,
      ask: () => html`<button class="btn btn-primary btn-lg grow" type="button" @click=${askInstall}>${icon("phone")}安裝</button>`,
      pc: canAsk() || installing() || justInstalled() ? () => html`<button class="btn btn-soft btn-lg grow" type="button" disabled=${!canAsk()} @click=${askInstall}>${justInstalled() ? [icon("check"), "這台電腦裝好了"] : installing() ? "正在安裝…" : [icon("download"), "也裝在這台電腦"]}</button>` : null }[how];
    mount(foot, btn ? btn() : null);
    foot.closest(".cta-bar")?.toggleAttribute("hidden", !btn);
    el?.classList.toggle("has-cta", !!btn);
  }
  /** 連結帶著他的登入：貼到瀏覽器就是登入好的 */
  const copy = () => copyText(link({ moved: packed === "yes", direct: true }), `複製好了，貼到 ${webOf(here)} 打開。這是你專用的，不要傳給別人`);

  let el = null;
  el = Screen({
    title: "裝到手機", back: true, className: "ga is-phone", pg: "cover", mast: Phone({ name, img }), sub: "主畫面多一個圖示，點一下就打開。",
    body: html`
      <section class="section part">
        ${pick ? html`<div class="seg" role="group" aria-label="看哪一種手機的步驟" style="--n:2" ref=${(n) => { segEl = n; }}><i class="seg-thumb"></i>${[["ios", "iPhone"], ["android", "安卓"]].map(([id, t]) => html`<button type="button" data-os=${id} @click=${() => { os = id; seg(); paint(); }}>${t}</button>`)}</div>` : null}
        <div class="col g5" aria-live="polite" ref=${(n) => { stepsHost = n; }}></div>
        ${live ? null : html`<p class="notice notice-need">${icon("info")}<span>這是預覽，現在按了還裝不了；正式上線後照這樣做就可以。從 LINE 打開的時候，會先多一步：按一下換到 Safari 或 Chrome。</span></p>`}
      </section>
      <section class="section part">
        ${SectionHead("裝好以後")}
        <ul class="list" ref=${(n) => { bringHost = n; }}></ul>
      </section>`,
    cta: foot,
  });
  const seg = () => segEl?.querySelectorAll("button").forEach((b, i) => { const on = b.dataset.os === os; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); if (on) segEl.style.setProperty("--i", i); });
  seg(); paint();
  el.onShow = () => {
    offAsk ||= onInstall(() => { if (el.isConnected) paint(); });
    if (live && droid && !native && real().os === "android") droid().then((ok) => { native = ok; if (ok && el.isConnected) paint(); }, () => { /* 問不到：照原本的教 */ });
    // 看到這一頁就先打包好：iPhone 的瀏覽器，等一下從主畫面打開就有；LINE 裡面，複製連結的人也帶得到
    if (live && !packed) wrap().then(() => { if (el.isConnected && !busy) paint(); }, () => { /* 沒打包成功：按按鈕的時候會再試 */ });
  };
  el.onDestroy = () => offAsk?.();
  return el;
}

/** 別的頁面上的入口：一列，按了打開「裝到手機」。onClose 有給就多一顆 ✕（不想看到就收起來） */
export function InstallRow({ name, img, go, onClose = null }) {
  return html`<div class="ga-row"><button class="ga-go" type="button" @click=${go}><img src=${img} alt=""><span class="col grow"><b class="t-body t-strong">裝到手機</b><span class="t-caption t-2">主畫面多一個 ${name} 的圖示</span></span>${onClose ? null : icon("chev-r", "chev")}</button>
    ${onClose ? html`<button class="icon-btn" type="button" aria-label="不用了，收起來" @click=${onClose}>${icon("x")}</button>` : null}</div>`;
}
