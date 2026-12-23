// 調度台 — 設定：幫調度員取名字、什麼時候可以對外發送（其他時間是安靜時段）、哪些事一定先問我、
// 調度台的顏色、示範時間走多快、重設示範資料、回到入口。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav, openApp } from "../core/app.js";
import { bump } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { desk, clockNow, plan, setSettings, setPlaying, resetDesk, seedDesk, syncClock } from "../data/console.js";
import { MODULES, getModule, askStateOf, SOFT_ASKS } from "../data/dispatch.js";
import { crew, chiefName, chiefNamed } from "../data/crew.js";
import { clockText, follow } from "./view.js";
import { sure, paint, largeTitle, clockAt, setText } from "./inbox.js";
import { ScopeMonos } from "./modules.js";
import { ChiefFace } from "./botface.js";
import { ChiefSheet } from "./botsheets.js";
import { syncBadges } from "./boot.js";
import { ColorPicker } from "../core/colorpick.js";
import { choicesOf, colorOf, setColor } from "../data/prefs.js";

const pad = (h) => `${String(h).padStart(2, "0")}:00`;
const FROM = [5, 12];      // 「幾點開始可以發」能調的範圍
const TO = [17, 24];       // 「幾點以後不發」能調的範圍

/** 示範時間的速度：1 秒走幾秒 */
const SPEEDS = [
  { v: 10, name: "慢", text: "1 秒走 10 秒" },
  { v: 30, name: "正常", text: "1 秒走 30 秒" },
  { v: 120, name: "快", text: "1 秒走 2 分鐘" },
];

/** 不能反悔的事：一定先問，關不掉 */
const ALWAYS = [
  { ico: "coin", text: "付款／退款", note: "錢付出去就收不回來" },
  { ico: "box", text: "向廠商下單", note: "單下了就收不回來" },
  { ico: "megaphone", text: "群發給客人", note: "訊息發出去就收不回來" },
  { ico: "trash", text: "刪除檔案", note: "刪掉就救不回來" },
  { ico: "folder", text: "把廠商原檔傳出去", note: "檔案傳出去就收不回來" },
];
/** 預設先問、但可以用一句話改掉的事。按鈕幫你填的那句話放在 data/dispatch.js（SOFT_ASKS），測試會檢查每一句調度員都聽得懂 */
const SOFT_ICO = { post: "send", quote: "tag" };
const SOFT = SOFT_ASKS.map((g) => ({ ...g, ico: SOFT_ICO[g.module] || "check" }));

/** 這個功能現在是「先問你」還是「直接做」，是哪一條技能決定的（跟調度員套用技能用同一套規則） */
const askState = (moduleId) => askStateOf(desk.get().skills, moduleId);

export default function ConsoleSettingsScreen() {
  let chiefHost, spanEl, stateEl, dayOn, dayNow, dayEl, noteEl, fromOut, toOut, fromBtns, toBtns, softHost, clockState, playBtn, segEl, speedNote;
  let lastSpan = null;

  const win = () => desk.get().settings.window;
  const inWin = (now) => { const [a, b] = win(); const h = new Date(now).getHours(); return h >= a && h < b; };

  function setWindow(from, to) {
    setSettings({ window: [from, to], quiet: [to % 24, from] });
  }
  const step = (which, d) => {
    const [from, to] = win();
    if (which === "from") setWindow(Math.min(FROM[1], Math.max(FROM[0], from + d)), to);
    else setWindow(from, Math.min(TO[1], Math.max(TO[0], to + d)));
  };

  /** 只跟時間有關的小地方：現在能不能發、現在的位置 */
  function tick() {
    const now = clockNow();
    const d = new Date(now);
    const ok = inWin(now);
    if (stateEl.dataset.ok !== String(ok)) {
      stateEl.dataset.ok = String(ok);
      stateEl.className = `badge ${ok ? "badge-now" : "badge-need"}`;
      stateEl.textContent = ok ? "現在可以發" : "現在是安靜時段";
    }
    dayNow.style.left = `${((d.getHours() + d.getMinutes() / 60) / 24) * 100}%`;
    for (const n of el.querySelectorAll("[data-clock]")) setText(n, clockText(now));
    const { playing } = desk.get();
    setText(clockState, playing ? "時間在走" : "時間暫停中");
    if (playBtn.dataset.on !== String(playing)) {
      playBtn.dataset.on = String(playing);
      playBtn.replaceChildren(icon(playing ? "pause" : "play"), document.createTextNode(playing ? "暫停" : "繼續"));
    }
  }

  /** 幫你派工的那一位：點了可以取名字（名字、長相有變才重畫） */
  function drawChief() {
    paint(chiefHost, JSON.stringify(crew.get().chief), () => html`<button class="card cs-chief" type="button" @click=${() => ChiefSheet()}>
      ${ChiefFace({ size: "sm" })}
      <span class="col grow"><span class="t-caption t-2">${chiefNamed() ? "幫你派工的是" : "還沒取名字，先叫它"}</span><span class="t-title">${chiefName()}</span></span>
      <span class="cs-chief-go">${chiefNamed() ? "改名字" : "取名字"}${icon("chev-r", "ic-xs")}</span>
    </button>`);
  }

  function draw() {
    drawChief();
    const now = clockNow();
    const [from, to] = win();
    const span = `${pad(from)}–${pad(to)}`;
    if (span !== lastSpan) {
      spanEl.textContent = span;
      if (lastSpan) bump(spanEl);
      lastSpan = span;
      dayOn.style.left = `${(from / 24) * 100}%`;
      dayOn.style.width = `${((to - from) / 24) * 100}%`;
      dayEl.setAttribute("aria-label", `一天 24 小時裡，${pad(from)} 到 ${pad(to)} 可以對外發送`);
      fromOut.textContent = pad(from);
      toOut.textContent = pad(to);
      fromBtns[0].disabled = from <= FROM[0];
      fromBtns[1].disabled = from >= FROM[1];
      toBtns[0].disabled = to <= TO[0];
      toBtns[1].disabled = to >= TO[1];
    }
    // 現在有幾件對外的事在排、最早幾點送
    const outs = plan().slots.filter((x) => getModule(x.module)?.out).sort((a, b) => a.start - b.start);
    setText(noteEl, outs.length
      ? `現在排著 ${outs.length} 件要對外送的事，最早 ${clockAt(outs[0].start, now)} 送出。改了時段，${chiefName()}會馬上重排。`
      : "現在沒有要對外送的事在排。之後有的話，都會照這個時段。");

    paint(softHost, JSON.stringify(SOFT.map((g) => { const st = askState(g.module); return [st.auto, st.skill?.id, st.skill?.name, st.except.map((x) => [x.label, x.auto])]; })), () => html`<ul class="card list">${SOFT.map((g) => {
      const st = askState(g.module);
      return html`<li class="list-row cs-rule">
        <span class="cs-rule-ico">${icon(g.ico, "ic-sm")}</span>
        <span class="col grow">
          <span class="t-name">${g.text}</span>
          <span class="t-caption t-2">現在：<b class="${st.auto ? "t-ok" : "t-need"}">${st.auto ? "直接做" : "先問你"}</b>${st.skill ? `（照技能「${st.skill.name}」）` : "（預設）"}${st.except.length ? `；${st.except.map((x) => `${x.label}${x.auto ? "直接做" : "還是先問你"}`).join("，")}` : ""}</span>
        </span>
        <button class="btn btn-soft cs-change" type="button" @click=${() => nav.tab("give", { prefill: st.auto ? g.ask : g.auto })}>${st.auto ? "改成先問" : "改成直接做"}</button>
      </li>`;
    })}</ul>`);

    const speed = desk.get().settings.speed || 30;
    const i = Math.max(0, SPEEDS.findIndex((s) => s.v === speed));
    segEl.querySelector(".seg-thumb").style.setProperty("--i", String(i));
    [...segEl.querySelectorAll("button")].forEach((b, k) => { b.classList.toggle("is-on", k === i); b.setAttribute("aria-pressed", String(k === i)); });
    setText(speedNote, `現在是 ${SPEEDS[i].text}：一件 10 分鐘的事，大約等 ${Math.round(600 / SPEEDS[i].v)} 秒。`);
    tick();
  }

  async function reset() {
    const ok = await sure({ title: "重設示範資料？", text: "會回到一開始的 9 件事和 6 條技能。你交代過的事、學到的技能、改過的設定都會清掉；取的名字和選的顏色會留著。", yes: "重設" });
    if (!ok) return;
    resetDesk();
    seedDesk();
    syncClock();
    syncBadges();
    toast("示範資料重設好了", { icon: "refresh" });
    nav.pop();
  }

  const Stepper = (label, which, keep) => html`<div class="cs-adjust-row">
    <span class="t-body grow">${label}</span>
    <div class="stepper" role="group" aria-label=${label}>
      <button type="button" aria-label="早一小時" ref=${(x) => { keep.btns[0] = x; }} @click=${() => step(which, -1)}>${icon("minus")}</button>
      <output class="num" aria-live="polite" ref=${(x) => { keep.out = x; }}></output>
      <button type="button" class="is-plus" aria-label="晚一小時" ref=${(x) => { keep.btns[1] = x; }} @click=${() => step(which, 1)}>${icon("plus")}</button>
    </div>
  </div>`;
  const fromKeep = { btns: [] }, toKeep = { btns: [] };

  const el = largeTitle(Screen({
    title: "設定",
    back: true,
    className: "cs",
    body: html`
      <header class="section cx-hero fx-rise">
        <h1 class="t-h1">調度台設定</h1>
        <p class="t-body t-2">什麼時候可以對外發、哪些事一定先問你，都在這裡。</p>
      </header>

      <div class="section fx-rise" style="--i:1" ref=${(x) => { chiefHost = x; }}></div>

      <section class="section fx-rise" style="--i:2" aria-label="對外發送的時段">
        <div class="card-glass glass glass-float cs-quiet">
          <div class="row g3">
            <span class="cs-ico">${icon("bell", "ic-sm")}</span>
            <h2 class="t-title grow">對外發送的時段</h2>
            <span class="badge" ref=${(x) => { stateEl = x; }}></span>
          </div>
          <p class="t-display num cs-span"><span class="t-grad" ref=${(x) => { spanEl = x; }}></span></p>
          <div class="cs-day" role="img" ref=${(x) => { dayEl = x; }}>
            <i class="cs-day-on" ref=${(x) => { dayOn = x; }}></i>
            <i class="cs-day-now" ref=${(x) => { dayNow = x; }}></i>
          </div>
          <div class="cs-scale t-caption t-2 num" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
          <p class="t-caption t-2">其他時間是<b class="t-strong">安靜時段</b>：寄件、發文、群發、到貨通知都不會送出去，會排到下一個可以發的時間。半夜收到訊息會吵到客人，也容易被當成廣告。</p>
          <div class="col g2">
            <span class="t-caption t-2">照這個時段的功能（到貨通知也照這個時段）</span>
            ${ScopeMonos(MODULES.filter((m) => m.out).map((m) => m.id))}
          </div>
        </div>
        <div class="card card-pad cs-adjust">
          ${Stepper("幾點開始可以發", "from", fromKeep)}
          ${Stepper("幾點以後不發", "to", toKeep)}
          <p class="t-caption t-2" ref=${(x) => { noteEl = x; }}></p>
        </div>
      </section>

      <section class="section fx-rise" style="--i:3" aria-label="這些事一定先問我">
        <h2 class="t-heading">這些事一定先問我</h2>
        <p class="t-caption t-2">做了就收不回來的事，不管交代得多清楚、有什麼技能，都會停下來等你點頭。這幾項關不掉。</p>
        <ul class="card list">
          ${ALWAYS.map((g) => html`<li class="list-row cs-rule">
            <span class="cs-rule-ico is-hard">${icon(g.ico, "ic-sm")}</span>
            <span class="col grow"><span class="t-name">${g.text}</span><span class="t-caption t-2">${g.note}</span></span>
            <span class="cs-locked">${icon("lock", "ic-xs")}一定先問</span>
          </li>`)}
        </ul>
      </section>

      <section class="section fx-rise" style="--i:4" aria-label="預設先問，可以改">
        <h2 class="t-heading">預設先問，可以改</h2>
        <p class="t-caption t-2">這些事收得回來。嫌一直問很煩，說一句「以後都直接做」就會記成技能。</p>
        <div ref=${(x) => { softHost = x; }}></div>
      </section>

      <section class="section fx-rise" style="--i:5" aria-label="用講的交代">
        <h2 class="t-heading">用講的交代</h2>
        <div class="card list"><button class="list-row" type="button" @click=${() => nav.push("siri")}>${icon("mic")}<span class="col grow"><span class="t-name">嘿 Siri</span><span class="t-caption t-2">怎麼用講的交代事情、要不要唸出來</span></span>${icon("chev-r", "ic-sm chev")}</button></div>
      </section>

      <section class="section fx-rise" style="--i:5" aria-label="顏色">
        <h2 class="t-heading">調度台的顏色</h2>
        <p class="t-caption t-2">點了馬上換。每個 bot 的顏色在「bot」那一頁，點一個 bot 就能改。</p>
        <div class="card card-pad">${ColorPicker({ choices: choicesOf("console"), value: colorOf("console"), mode: "dark", label: "調度台的顏色", onPick: (id) => setColor("console", id) })}</div>
      </section>

      <section class="section fx-rise" style="--i:6" aria-label="示範">
        <h2 class="t-heading">示範</h2>
        <div class="card card-pad cs-demo">
          <div class="row g4">
            <span class="col grow"><span class="t-caption t-2" ref=${(x) => { clockState = x; }}></span><b class="t-heading num" data-clock>${clockText()}</b></span>
            <button class="btn btn-soft" type="button" ref=${(x) => { playBtn = x; }} @click=${() => setPlaying(!desk.get().playing)}></button>
          </div>
          <div class="seg" role="group" aria-label="示範時間的速度" style="--n:3" ref=${(x) => { segEl = x; }}>
            <i class="seg-thumb" style="--n:3;--i:1"></i>
            ${SPEEDS.map((s) => html`<button type="button" @click=${() => setSettings({ speed: s.v })}>${s.name}</button>`)}
          </div>
          <p class="t-caption t-2" ref=${(x) => { speedNote = x; }}></p>
          <hr class="hr">
          <p class="t-caption t-2">這裡的任務、技能、排程都是示範用的，時間走得比真的快，方便你看事情怎麼一站一站往下走。</p>
          <button class="btn btn-ghost btn-block" type="button" @click=${reset}>${icon("refresh")}重設示範資料</button>
        </div>
      </section>

      <section class="section fx-rise" style="--i:7">
        <button class="btn btn-ghost btn-block" type="button" @click=${() => openApp("launcher")}>${icon("logout")}回到入口</button>
      </section>`,
  }));
  fromOut = fromKeep.out; toOut = toKeep.out; fromBtns = fromKeep.btns; toBtns = toKeep.btns;

  draw();
  el.onDestroy = crew.subscribe(() => draw());      // 取好名字，畫面上的稱呼馬上換
  return follow(el, { onClock: tick }, draw);
}
