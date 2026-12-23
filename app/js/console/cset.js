// 調度台 — 設定：幫調度員取名字、什麼時候可以對外發送（其他時間是安靜時段）、哪些事一定先問我、
// 調度台的顏色、示範時間走多快、重設示範資料。一段一頁滿版的顏色；時段是一把印好的 24 小時尺。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { FlipClock } from "../core/print.js";
import { desk, clockNow, plan, setSettings, setPlaying, resetDesk, seedDesk, openDesk, syncClock } from "../data/console.js";
import { isDemo, resetOffice } from "../data/office.js";
import { MODULES, getModule, askStateOf, SOFT_ASKS } from "../data/dispatch.js";
import { crew, chiefName, chiefNamed } from "../data/crew.js";
import { clockText, follow } from "./view.js";
import { sure, paint, clockAt, setText } from "./inbox.js";
import { ScopeMonos } from "./modules.js";
import { ChiefFace } from "./botface.js";
import { ChiefSheet } from "./botsheets.js";
import { syncBadges } from "./boot.js";
import { ColorPicker } from "../core/colorpick.js";
import { choicesOf, colorOf, setColor } from "../data/prefs.js";

const pad = (h) => `${String(h).padStart(2, "0")}:00`;
const FROM = [5, 12];      // 「幾點開始可以發」能調的範圍
const TO = [17, 24];       // 「幾點以後不發」能調的範圍

/** 示範時間的速度：1 秒走幾秒（正式版照真的時間走，這一段不會出現） */
const SPEEDS = [
  { v: 10, name: "慢", text: "1 秒走 10 秒" },
  { v: 30, name: "正常", text: "1 秒走 30 秒" },
  { v: 120, name: "快", text: "1 秒走 2 分鐘" },
];

/** 不能反悔的事：一定先問，關不掉 */
const ALWAYS = [
  { text: "付款／退款", note: "錢付出去就收不回來" },
  { text: "向廠商下單", note: "單下了就收不回來" },
  { text: "群發給客人", note: "訊息發出去就收不回來" },
  { text: "刪除檔案", note: "刪掉就救不回來" },
  { text: "把廠商原檔傳出去", note: "檔案傳出去就收不回來" },
];
/** 預設先問、但可以用一句話改掉的事。按鈕幫你填的那句話放在 data/dispatch.js（SOFT_ASKS），測試會檢查每一句調度員都聽得懂 */
const SOFT = SOFT_ASKS;

/** 這個功能現在是「先問你」還是「直接做」，是哪一條技能決定的（跟調度員套用技能用同一套規則） */
const askState = (moduleId) => askStateOf(desk.get().skills, moduleId);

export default function ConsoleSettingsScreen() {
  let chiefHost, stateEl, dayOn, dayNow, nowText, dayEl, noteEl, fromOut, toOut, fromBtns, toBtns, softHost, clockState, clock, clockSay, playBtn, segEl, speedNote;
  let lastSpan = null;

  const win = () => desk.get().settings.window;
  const flipParts = (now) => { const [h, m] = clockText(now).split(":"); return [[h, "時"], [m, "分"]]; };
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
      stateEl.textContent = ok ? "現在可以發" : "現在是安靜時段";
    }
    const at = (d.getHours() + d.getMinutes() / 60) / 24;
    dayNow.style.left = `${at * 100}%`;
    dayNow.classList.toggle("is-late", at > 0.7);
    setText(nowText, `現在 ${clockText(now)}`);
    if (!isDemo) return;                                    // 正式版沒有示範時間
    clock.set(flipParts(now));
    setText(clockSay, clockText(now));
    const { playing } = desk.get();
    setText(clockState, playing ? "時間在走" : "時間暫停中");
    if (playBtn.dataset.on !== String(playing)) {
      playBtn.dataset.on = String(playing);
      playBtn.replaceChildren(icon(playing ? "pause" : "play"), document.createTextNode(playing ? "暫停" : "繼續"));
    }
  }

  /** 幫你派工的那一位：點了可以取名字（名字、長相有變才重畫） */
  function drawChief() {
    paint(chiefHost, JSON.stringify(crew.get().chief), () => html`<button class="cs-chief" type="button" @click=${() => ChiefSheet()}>
      <span class="cs-face">${ChiefFace({ size: "xl" })}</span>
      <span class="cs-plate pg-paper">
        <span class="col grow"><span class="t-name">${chiefNamed() ? "幫你派工的是" : "還沒取名字，先叫它"}</span><b class="${[...chiefName()].length > 5 ? "t-heading" : "t-h1"}">${chiefName()}</b></span>
        <span class="cs-chief-go">${chiefNamed() ? "改名字" : "取名字"}${icon("chev-r", "ic-xs")}</span>
      </span>
    </button>`);
  }

  function draw() {
    drawChief();
    const now = clockNow();
    const [from, to] = win();
    const span = `${pad(from)}–${pad(to)}`;
    if (span !== lastSpan) {
      if (lastSpan) bump(lastSpan.slice(0, 5) !== pad(from) ? fromOut : toOut);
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

    paint(softHost, JSON.stringify(SOFT.map((g) => { const st = askState(g.module); return [st.auto, st.skill?.id, st.skill?.name, st.except.map((x) => [x.label, x.auto])]; })), () => html`<ul class="list">${SOFT.map((g) => {
      const st = askState(g.module);
      return html`<li class="list-row cs-rule">
        <span class="col grow">
          <b class="t-title">${g.text}</b>
          <span class="t-caption">現在：<b>${st.auto ? "直接做" : "先問你"}</b>${st.skill ? `（照技能「${st.skill.name}」）` : "（預設）"}${st.except.length ? `；${st.except.map((x) => `${x.label}${x.auto ? "直接做" : "還是先問你"}`).join("，")}` : ""}</span>
        </span>
        <button class="btn btn-ghost cs-change" type="button" @click=${() => nav.tab("give", { prefill: st.auto ? g.ask : g.auto })}>${st.auto ? "改成先問" : "改成直接做"}</button>
      </li>`;
    })}</ul>`);

    if (!isDemo) { tick(); return; }
    const speed = desk.get().settings.speed || 30;
    const i = Math.max(0, SPEEDS.findIndex((s) => s.v === speed));
    segEl.querySelector(".seg-thumb").style.setProperty("--i", String(i));
    [...segEl.querySelectorAll("button")].forEach((b, k) => { b.classList.toggle("is-on", k === i); b.setAttribute("aria-pressed", String(k === i)); });
    setText(speedNote, `現在是 ${SPEEDS[i].text}：一件 10 分鐘的事，大約等 ${Math.round(600 / SPEEDS[i].v)} 秒。`);
    tick();
  }

  /** 正式版：把交代過的事清空，客人的訂單在後台，不會動到 */
  async function empty() {
    const ok = await sure({ title: "清空 bot 的事？", text: "你交代過的事、學到的技能、排程、改過的設定都會清掉；取的名字和選的顏色會留著。客人的訂單不會動到。", yes: "清空" });
    if (!ok) return;
    resetDesk();
    openDesk();
    syncBadges();
    toast("清空了", { icon: "refresh" });
    nav.pop();
  }

  async function reset() {
    const ok = await sure({ title: "重設示範資料？", text: `會回到一開始的 9 件事和 6 條技能。你交代過的事、學到的技能、改過的設定都會清掉；取的名字和選的顏色會留著。後台的示範訂單也會重來。`, yes: "重設" });
    if (!ok) return;
    resetDesk();
    resetOffice();
    seedDesk();
    syncClock();
    syncBadges();
    toast("示範資料重設好了", { icon: "refresh" });
    nav.pop();
  }

  const Stepper = (label, which, keep) => html`<div class="cs-time">
    <span>${label}</span>
    <output aria-live="polite" ref=${(x) => { keep.out = x; }}></output>
    <div class="stepper" role="group" aria-label=${label}>
      <button type="button" aria-label="早一小時" ref=${(x) => { keep.btns[0] = x; }} @click=${() => step(which, -1)}>${icon("minus")}</button>
      <button type="button" class="is-plus" aria-label="晚一小時" ref=${(x) => { keep.btns[1] = x; }} @click=${() => step(which, 1)}>${icon("plus")}</button>
    </div>
  </div>`;
  const fromKeep = { btns: [] }, toKeep = { btns: [] };
  clock = FlipClock(flipParts(clockNow()), { size: 52 });

  const el = Screen({
    title: "設定",
    back: true,
    pg: "cover",
    mast: "own",
    className: "cs",
    body: html`
      <header class="cs-cover pg-cover grain">
        <h1 class="cs-name fx-print" data-title>設定</h1>
        <p class="cs-sub fx-rise" style="--i:1">什麼時候可以對外發、哪些事一定先問你，都在這裡。</p>
        <div ref=${(x) => { chiefHost = x; }}></div>
      </header>

      <section class="section pg-sky grain" aria-label="對外發送的時段">
        <h2 class="cs-big">對外發送的時段</h2>
        <div class="cs-times">
          ${Stepper("幾點開始可以發", "from", fromKeep)}
          ${Stepper("幾點以後不發", "to", toKeep)}
        </div>
        <div class="cs-ruler">
          <div class="cs-day" role="img" ref=${(x) => { dayEl = x; }}>
            <i class="cs-day-on" ref=${(x) => { dayOn = x; }}><b>可以發</b></i>
            <span class="cs-ticks">${Array.from({ length: 25 }, (_, i) => html`<i class=${i % 6 ? "" : "is-6"} style=${`left:${(i / 24) * 100}%`}></i>`)}</span>
            <i class="cs-day-now" ref=${(x) => { dayNow = x; }}><b ref=${(x) => { nowText = x; }}></b></i>
          </div>
          <div class="cs-scale" aria-hidden="true">${[0, 6, 12, 18, 24].map((h) => html`<span style=${`left:${(h / 24) * 100}%`}>${h}</span>`)}</div>
        </div>
        <p class="cs-lead"><b class="t-over" ref=${(x) => { stateEl = x; }}></b> 其他時間是<b>安靜時段</b>：寄件、發文、群發、到貨通知都不會送出去，會排到下一個可以發的時間。半夜收到訊息會吵到客人，也容易被當成廣告。</p>
        <div class="cs-who">
          <b>照這個時段的功能（到貨通知也照這個時段）</b>
          ${ScopeMonos(MODULES.filter((m) => m.out).map((m) => m.id))}
        </div>
        <p class="cs-lead" ref=${(x) => { noteEl = x; }}></p>
      </section>

      <section class="section pg-ink" aria-label="這些事一定先問我">
        <h2 class="cs-big">這些事<br>一定先問我</h2>
        <p class="cs-lead">做了就收不回來的事，不管交代得多清楚、有什麼技能，都會停下來等你點頭。這幾項關不掉。</p>
        <ul class="list">
          ${ALWAYS.map((g) => html`<li class="list-row cs-rule">
            <span class="col grow"><b class="t-title">${g.text}</b><span class="t-caption t-2">${g.note}</span></span>
            <span class="cs-locked">${icon("lock")}一定先問</span>
          </li>`)}
        </ul>
      </section>

      <section class="section pg-lemon grain" aria-label="預設先問，可以改">
        <h2 class="t-h1">預設先問，可以改</h2>
        <p class="cs-lead">這些事收得回來。嫌一直問很煩，說一句「以後都直接做」就會記成技能。</p>
        <div ref=${(x) => { softHost = x; }}></div>
      </section>

      <section class="section pg-pink grain" aria-label="用講的交代">
        <b class="t-over">用講的交代</b>
        <button class="cs-siri" type="button" @click=${() => nav.push("siri")}><span class="grow"><b class="cs-big">嘿 Siri</b><span class="cs-lead">怎麼用講的交代事情、要不要唸出來</span></span>${icon("arrow-r")}</button>
      </section>

      <section class="section pg-paper" aria-label="顏色">
        <h2 class="t-h1">調度台的顏色</h2>
        <p class="cs-lead">點了馬上換。每個 bot 的顏色在「bot」那一頁，點一個 bot 就能改。</p>
        ${ColorPicker({ choices: choicesOf("console"), value: colorOf("console"), label: "調度台的顏色", onPick: (id) => setColor("console", id) })}
      </section>

      ${isDemo ? html`<section class="section" aria-label="示範">
        <div class="cs-foot">
          <h2 class="t-h1">示範</h2>
          <div class="cs-demo">
            <span class="col g3"><span class="t-name" ref=${(x) => { clockState = x; }}></span>${clock.el}<span class="sr-only" ref=${(x) => { clockSay = x; }}></span></span>
            <button class="btn btn-ghost" type="button" ref=${(x) => { playBtn = x; }} @click=${() => setPlaying(!desk.get().playing)}></button>
          </div>
          <div class="seg" role="group" aria-label="示範時間的速度" style="--n:3" ref=${(x) => { segEl = x; }}>
            <i class="seg-thumb" style="--n:3;--i:1"></i>
            ${SPEEDS.map((s) => html`<button type="button" @click=${() => setSettings({ speed: s.v })}>${s.name}</button>`)}
          </div>
          <p class="cs-lead" ref=${(x) => { speedNote = x; }}></p>
          <p class="cs-lead t-2">這裡的任務、技能、排程都是示範用的，時間走得比真的快，方便你看事情怎麼一站一站往下走。</p>
        </div>
        <button class="btn btn-ghost btn-block" type="button" @click=${reset}>${icon("refresh")}重設示範資料</button>
      </section>` : html`<section class="section" aria-label="bot">
        <div class="cs-foot">
          <h2 class="t-h1">bot 還沒接上</h2>
          <p class="cs-lead">你交代的事會照流程走給你看，不會真的發文、下單、傳訊息。客人的訂單在「後台」，那邊是真的。</p>
        </div>
        <button class="btn btn-ghost btn-block" type="button" @click=${empty}>${icon("refresh")}清空 bot 的事</button>
      </section>`}`,
  });
  fromOut = fromKeep.out; toOut = toKeep.out; fromBtns = fromKeep.btns; toBtns = toKeep.btns;

  draw();
  el.onDestroy = crew.subscribe(() => draw());      // 取好名字，畫面上的稱呼馬上換
  return follow(el, { onClock: tick }, draw);
}
