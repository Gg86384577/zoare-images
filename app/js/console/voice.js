// 調度台 — 用講的交代：一整張的面板。對著中間那顆圓說話，字一個一個浮出來 → 調度員把聽懂的事說回來。
// 聽懂了就直接去做、直接記住，不用再按（說錯了可以復原）。設定裡關掉「交代完直接開始」的，先給你看方案，按「照這樣做」開始。
// 跟打字交代是同一套規則：先用 data/say.js 看懂、不動手；要做了才叫 data/handover.js。所以說到一半關掉、再說一次都不會留下東西。
//
//   openVoice()                          要在「點一下」的當下直接呼叫（手機只有這樣才給麥克風）
//   openVoice({ text, from: "siri" })    話已經在手上，確定是他自己說的（他的捷徑、安裝版的 Siri）：跟對著麥克風說一樣；只有會花錢、群發、收不回來的，他沒在看畫面，要按了才算
//   openVoice({ text, from: "link" })    不確定是誰說的（別人傳來的連結）：一定要他按「照這樣做」才算數
//   openVoice({ text, from: "demo" })    示範：像真的在說一樣跑一遍，給他看會怎麼做；按「照這樣做」才真的去做
//   left＝後面還有幾句在等（安裝版幫他收著的）；onClose＝面板關掉的時候通知

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { reduced, shake } from "../core/motion.js";
import { listen, canListen, joinHeard, canSpeak, speak, stopSpeaking, wakeVoice } from "../core/speech.js";
import { desk, clockNow, confirmPlan } from "../data/console.js";
import { handOver, takeBack } from "../data/handover.js";
import { chiefName } from "../data/crew.js";
import { SAY_MAX, cleanSay, seemsCut } from "../data/say.js";
import { viewOf, LevelBadge, tellStarted } from "./view.js";
import { TeamLine } from "./team.js";
import { StepTree } from "./treeview.js";
import { SkillFacts, pickModule } from "./modules.js";
import { place } from "../core/place.js";
import { voice, examples, readSaid, heardScreen, halfScreen, failScreen, typeScreen, doneScreen, keptScreen, whenSay, seeWork, worthTelling, stillDemo, HEARING, CAUTION, SHORT, LOOK, TYPE_EG } from "./heard.js";
export { voice, examples };

/**
 * 這台手機的密碼：放在他自己捷徑的網址裡。帶話進來的時候對得上，就知道是他說的，不用再按一次；別人傳的連結沒有這一組。
 * 第一次用到才產生，只存在這台手機。renew＝換一組（舊的捷徑要重新貼網址）
 */
export function myKey(renew = false) {
  if (renew || !voice.get().key) voice.set({ key: [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(36).padStart(2, "0")).join("") });
  return voice.get().key;
}

/** 是不是被放在別的頁面裡看（預覽框）：這時候麥克風和網址都不能真的用 */
/** 從 iPhone 主畫面的圖示打開的網頁 app：麥克風常常按了沒反應，連「允許」都不跳（Apple 的老問題） */
const homeIos = () => { const p = place(); return p.os === "ios" && p.home && !p.packed; };
export const inFrame = () => { try { return window.self !== window.top; } catch { return true; } };

/** 喇叭（圖示集裡沒有）：開著有聲波，關著打叉 */
export const Speaker = (on, cls = "ic-sm") => html`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500l4.500 4v-13l-4.500 4H4z"/><path d=${on ? "M15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.500a7.800 7.800 0 0 1 0 11" : "M16 9.500l5 5M21 9.500l-5 5"}/></svg>`;

/** 斷行斷在逗號後面，不會把「都好了」切成兩半 */
export const phrases = (text) => (String(text).match(/[^，；：]*[，；：]|[^，；：]+$/g) || []).map((x) => html`<span class="vo-ph">${x}</span>`);
const Btn = (label, cls, fn, ic) => html`<button class="btn ${cls}" type="button" @click=${fn}>${ic ? icon(ic) : null}${label}</button>`;
const Fact = (x) => html`<li class="vo-fact is-${x.tone}" data-fact=${x.key || null}>${icon(x.icon)}<span class="col grow"><b class="t-name">${x.text}</b><span class="t-caption">${x.hint}</span></span></li>`;
const KIND = { ink: "btn-primary", soft: "btn-soft", plain: "btn-plain vo-alone" };
/** 一句示範：點了就像真的在說一樣跑一遍（「嘿 Siri」那一頁也用） */
export const Sample = (x, onTap) => html`<button class="cx-say" type="button" @click=${onTap}><span class="col grow g1"><span class="cx-say-k">${x.note}</span><b class="t-title">${x.text}</b></span>${icon("play", "ic-sm")}</button>`;

/**
 * 聲音記號：一顆封面色的圓，中間五條聲音，外面兩圈淡淡的暈跟著聲音放大縮小。
 * 記號就是現在的狀態：在聽＝五條聲音在跳｜在想＝五個點輪流亮，一段線繞著轉｜做好了＝打勾｜聽不到＝淡灰，一排點
 */
export function Orb(onTap, cls = "") {
  return html`<button class="vo-orb ${cls}" type="button" @click=${onTap}>
    <span class="vo-halo is-far"></span><span class="vo-halo"></span><span class="vo-arc"></span>
    <span class="vo-lens">
      <span class="vo-mark">${[0, 1, 2, 3, 4].map((i) => html`<i style=${`--i:${i}`}></i>`)}</span>
      <svg class="vo-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 12.500l4.500 4.500L18.500 7.500"/></svg></span>
  </button>`;
}

let opened = null;                        // 開著的那一張。同時只有一張：又交代一件，就換成新的

export function openVoice({ text = "", from = "", left = 0, onClose } = {}) {
  opened?.close();
  let phase = "";                         // 現在是哪一種畫面（data-phase，聲音記號的樣子也看這個）
  let said = cleanSay(text);              // 他說的那句話
  let demo = false, outside = from === "link", far = from === "siri";      // 這句是示範的｜從外面帶進來的｜對 Siri 說的
  let cut = "";                           // 沒聽完整：long 聽太久了，先收到這裡｜lost 說到一半斷了｜slow 最後幾個字等不到
  const full = () => [...said].length >= SAY_MAX, short = () => (full() ? "full" : cut);      // short＝為什麼沒聽完整（空的＝聽完了），字見 heard.js 的 SHORT
  let u = null, r = null, look = [], opt = {};       // 看懂的結果、要說回去的話、裡面有哪幾種「看過再按」的事、他補充的（asJob、pick）
  let ear = null, deaf = "";              // 正在聽的那一個；deaf＝這裡不能用麥克風
  let skip = null;                        // 示範中：直接跳到結果
  let picker = null;                      // 「指定 bot」的那一張：這張關掉，它也一起關
  let went = null;                        // 沒按就開始的那一件，還沒帶他去看
  let halfWhy = "";                       // 現在這一張「好像還沒說完」是哪一種（"away"＝說到一半離開了）
  let last = null;                        // 剛剛做的那一句（復原用）
  let live, status, aloudBtn;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const calm = () => { for (const t of timers) clearTimeout(t); timers.clear(); skip = null; };

  const orb = Orb(tap), mark = [...orb.querySelectorAll(".vo-mark > i")];
  const top = html`<div class="vo-top"></div>`, say = html`<div class="vo-say"></div>`, more = html`<div class="vo-more"></div>`, foot = html`<div class="vo-foot"></div>`;
  const s = openSheet({
    className: "vo-sheet",
    body: html`${top}<div class="vo-stage">${orb}${say}</div>${more}`,
    foot,
    onClose() {
      calm(); ear?.cancel(); stopSpeaking(); off(); clearInterval(beat); picker?.close();
      if (opened === s) opened = null;
      if (went) tellStarted(went);        // 沒等到帶他去看就關掉了：還是說一聲，讓他可以收回
      onClose?.();
    },
  });
  opened = s;
  const { el, body } = s;
  el.setAttribute("aria-label", "用講的交代");
  el.querySelector(".sheet-grab").after(html`<header class="vo-head">
    <span class="col grow"><b class="t-heading clamp-1">${chiefName()}</b><span class="t-name" role="status" ref=${(x) => { status = x; }}></span></span>
    ${canSpeak() ? html`<button class="chip vo-aloud" type="button" ref=${(x) => { aloudBtn = x; }} @click=${toggleAloud}></button>` : null}
    <button class="icon-btn is-plain" type="button" aria-label="關閉" @click=${() => s.close()}>${icon("x")}</button>
  </header>`);

  /* ---------------------------------------------------------------- 聲音記號 */

  let power = 0, talking = false, beat = 0;
  const lively = () => talking || phase === "listen";
  /** 有聲音就跳高、外面的暈變大，沒聲音就輕輕起伏（開了「減少動態」就不跳） */
  function dance() {
    if (talking) power = Math.max(power, .25 + Math.random() * .5);
    const t = performance.now() / 420, wave = (i) => Math.sin(t + i);
    mark.forEach((x, i) => x.style.setProperty("--h", (.26 + .1 * wave(i * .9) + power * (.25 + Math.random() * .5)).toFixed(2)));
    orb.style.setProperty("--e", power.toFixed(2));
    power *= .7;
  }
  function rhythm() {
    el.classList.toggle("is-talk", talking);
    clearInterval(beat);
    beat = lively() && !reduced() ? setInterval(dance, 110) : 0;
    if (beat) return;
    for (const x of [orb, ...mark]) { x.style.removeProperty("--h"); x.style.removeProperty("--e"); }      // 停下來就回到原本的樣子
  }
  function tap() {
    if (phase === "listen") { if (skip) skip(); else enough(); return; }
    if (phase === "think" || phase === "done") return;
    if (phase === "half") { hush(); hear(true); return; }      // 這一張的圓寫的是「接著說」：前半句留著
    if (phase === "deaf") {                                      // 這一張的圓寫的是「再試一次」：真的再試（聽寫打開了、電話講完了，現在可能可以了）。真的沒有辦法聽的地方，搖一下就好
      shake(orb);
      if (deaf !== "unavailable" || canListen()) hear();
      return;
    }
    again();
  }

  /**
   * 換一個樣子：聲音記號滑到新的位置，字和按鈕換掉。
   * now＝上面那行小字；side＝記號縮小、坐在字的左邊；head 最上面；words 記號旁邊的字；list 下面的內容；acts 按鈕；hint＝點記號會怎樣
   */
  function show(next, { now, side = false, head = null, words = null, list = null, acts = null, hint = "再說一次" }) {
    const a = orb.getBoundingClientRect(), at = document.activeElement;
    const moved = el.contains(at) && at !== el && at !== orb;
    phase = next;
    el.dataset.phase = next;
    el.classList.remove("is-pause");
    el.classList.toggle("is-side", side);
    mount(top, head); mount(say, words); mount(more, list); mount(foot, acts);
    foot.parentElement.hidden = !acts;
    body.scrollTop = 0;
    if (status.textContent !== now) status.textContent = now;
    orb.setAttribute("aria-label", hint);
    if (moved && !el.contains(document.activeElement)) el.focus({ preventScroll: true });     // 按鈕換掉了，焦點留在面板裡，旁白才接得下去
    const b = orb.getBoundingClientRect(), k = a.width / b.width;
    const dx = a.left + a.width / 2 - b.left - b.width / 2, dy = a.top + a.height / 2 - b.top - b.height / 2;
    if (!reduced() && a.width && Math.abs(dx) + Math.abs(dy) + Math.abs(k - 1) * 99 > 2) orb.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(.22, 1, .36, 1)" });
    rhythm();
  }

  /* ---------------------------------------------------------------- 聽 */

  /** 即時的字：前面一樣的留著，只有新的字浮出來 */
  let shown = "";
  function write(words) {
    if (!words.startsWith(shown) || !shown) { live.replaceChildren(); shown = ""; }
    const fresh = words.slice(shown.length);
    if (fresh) live.append(html`<span class="vo-new">${fresh}</span>`);
    shown = words;
    live.classList.toggle("is-long", [...words].length > 40);
    live.classList.toggle("is-empty", !words);
    el.classList.toggle("is-hearing", !!words);
    if (!words) live.append(demo ? "…" : HEARING.empty);
    else if (phase === "listen" && !foot.querySelector(".btn-primary") && !demo) foot.append(Btn("說完了", "btn-primary fx-pop", enough, "check"));
    body.scrollTop = body.scrollHeight;
  }
  function Ear(words) {
    show("listen", {
      now: demo ? HEARING.demo : HEARING.ready,
      words: html`<p class="vo-live" ref=${(x) => { live = x; }}></p>`,
      list: demo ? null : html`<p class="vo-tip">${words ? HEARING.more : HEARING.tip}</p>`,
      acts: demo ? Btn("直接看結果", "btn-soft", () => skip?.()) : Btn("改用打字", "btn-soft", () => Type(), "edit"),
      hint: demo ? "直接看結果" : "說完了",
    });
    shown = "";
    write(words);
  }

  /** 他說「說完了」：最後幾個字還在路上，先讓他看到有按到 */
  let over = false;
  function enough() {
    if (!ear) return;
    if (status.textContent === HEARING.on) { over = true; status.textContent = HEARING.think; el.classList.add("is-pause"); }      // 還在問能不能聽的時候，那句話不能蓋掉
    ear.stop();
  }
  /** 開始聽。keep＝接著剛剛那句說（不是重說） */
  function hear(keep = false) {
    calm();
    const before = keep ? said : "", half = keep && phase === "half" ? halfWhy : null;      // half＝從「好像還沒說完」那一張按的
    const clipped = keep ? cut : "";                            // 接著說的那一句本來就沒聽完整
    ear?.cancel();
    if (!keep) { outside = far = false; opt = {}; }
    demo = over = false; cut = "";
    Ear(before);
    later(() => { status.textContent = HEARING.ask; if (!shown) live.textContent = HEARING.allow; }, 4000);          // 還沒開始聽，不能寫「我在聽」
    ear = listen({ open: homeIos() ? 6000 : 20000,
      onStart: () => { calm(); deaf = ""; if (voice.get().deaf) voice.set({ deaf: 0 }); status.textContent = HEARING.on; if (live.textContent === HEARING.allow) write(""); },
      onPartial: (t) => { el.classList.toggle("is-pause", over); power = 1; write(cleanSay(joinHeard([before, t]))); },
      onPause: () => { el.classList.add("is-pause"); },
      onLevel: (n) => { power = Math.max(power, n); },
      onFinal: (t, { why, short: miss }) => { ear = null; said = cleanSay(joinHeard([before, t])); cut = miss; heard(why); },
      onError: (kind, { why } = {}) => {
        ear = null;
        if (!before) { fail(kind); return; }
        said = before; cut = clipped;                            // 沒有再講：沒聽完整的還是沒聽完整，一樣要他看過再按
        if (kind !== "silent") deaf = kind;
        // 按了「接著說」之後一個字都沒有再講（安靜、離開、麥克風開不起來）。他說過後面還有：前半句不能就這樣拿去做，回到剛剛那一張再問一次
        if (half !== null || why === "away") Half(why === "away" ? "away" : half); else think();
      },
    });
  }
  /** 聽完了：聽起來只說一半（或說到一半離開了）就先問一下，不然就去看懂 */
  function heard(why) {
    if (!full() && (why === "away" || seemsCut(said))) Half(why); else think();
  }
  const again = () => (deaf === "unavailable" ? fail(deaf) : hear());

  /** 示範：一句話一個字一個字跑出來，後面跟真的一樣，只差停在「照這樣做」：看示範不會動到真的東西 */
  function play(sentence) {
    calm();
    stopSpeaking(); talking = false;
    demo = true; outside = far = false; cut = ""; opt = {}; said = sentence;
    const bits = sentence.match(/[，、。]|[^，、。]{1,2}/g);
    let i = 0;
    Ear("");
    skip = () => { calm(); think(); };
    const next = () => {
      if (i === bits.length) { el.classList.add("is-pause"); later(() => skip?.(), 700); return; }
      i += 1;
      power = 1;
      write(bits.slice(0, i).join(""));
      later(next, /[，、。]/.test(bits[i - 1]) ? 300 : 120);
    };
    later(next, 700);
  }

  /* ---------------------------------------------------------------- 想 → 說回來 */

  function think() {
    calm();
    show("think", { now: HEARING.think, words: html`<p class="vo-live ${[...said].length > 40 ? "is-long" : ""}">${phrases(said)}</p>`, hint: "正在想" });
    later(answer, reduced() && !outside ? 250 : 850);      // 外面帶進來的一定停這一下：畫面突然換掉的時候，才不會剛好按到「照這樣做」
  }
  // short＝說太久、說到滿了、說到一半斷了，後面的沒聽到：這一句一定要他看過再按，不能自己去做
  function read(now = clockNow()) { ({ u, r, look } = readSaid(said, { ...opt, ask: outside || demo || !!short(), far: far || outside }, now)); }
  function answer() {
    read();
    if (u.alone) { go(); return; }        // 聽懂了：不用按，直接做
    draw(heardScreen(u, r));
    talk();
  }

  /** 唸出來。有的手機要先點一下才肯出聲：唸不出來就放一顆「唸給我聽」；點了還是不行，就說清楚、不再問 */
  let dumb = false;
  function talk(asked = false, then = null) {               // then＝唸完（或不用唸，停一下）之後要做的事
    if (!voice.get().aloud || !r?.say || dumb) { if (then) later(then, LOOK); return; }
    const btn = say.querySelector("[data-aloud]");
    if (btn) btn.hidden = true;
    const spoken = speak((SHORT[short()]?.say || "") + r.say, {
      onStart: () => { talking = true; rhythm(); },
      onEnd: (ok) => {
        talking = false; rhythm();
        if (then) { later(then, ok ? 500 : LOOK); return; }
        if (ok) return;
        if (asked) { dumb = true; toast("這裡唸不出聲音，看字就好", { icon: "info" }); } else if (btn) btn.hidden = false;
      },
    });
    if (!spoken && then) later(then, LOOK);
  }
  function hush() { stopSpeaking(); talking = false; rhythm(); }
  function drawAloud() {
    if (!aloudBtn) return;
    const on = voice.get().aloud;
    aloudBtn.setAttribute("aria-pressed", String(on));
    mount(aloudBtn, [Speaker(on), on ? "會唸出來" : "不出聲"]);
  }
  function toggleAloud() {
    voice.set({ aloud: !voice.get().aloud });
    drawAloud();
    if (!voice.get().aloud) { hush(); if (went) later(goSee, 900); }
    else if (r && ["plan", "ask", "huh"].includes(phase)) talk();
    else wakeVoice();
  }

  /** 最上面：你剛剛說的那句。很長的話先露三行，方案才看得到（要看全部就按「改用打字」） */
  const Said = (redo = false) => html`<div class="vo-said fx-fade">
    ${demo && stillDemo(u) ? html`<p class="notice">${icon("eye")}<span>${CAUTION.demo}</span></p>` : null}
    ${outside ? html`<p class="notice">${icon("link")}<span>${CAUTION.link(left)}</span></p>` : null}
    ${look.length && !demo ? html`<p class="notice notice-need">${icon("shield")}<span>${CAUTION.look(look)}</span></p>` : null}
    ${short() ? html`<p class="notice notice-need">${icon("info")}<span>${SHORT[short()].see}</span></p>` : null}
    <div class="gv-said pg-cover"><span class="sr-only">${demo ? "示範：" : "你說："}</span><q class=${[...said].length > 90 ? "clamp-3" : ""}>${said}</q></div>
    <div class="vo-fix">
      ${redo ? Btn("再說一次", "btn-plain", again, "mic") : null}
      ${!demo && (!deaf || cut) && !full() ? Btn("接著說", "btn-plain", () => { hush(); hear(true); }, "plus") : null}
      ${Btn("改用打字", "btn-plain", () => Type(), "edit")}
    </div>
  </div>`;
  /** 記號旁邊的字：小標、大字、一句補充。唸不出來的時候多一顆「唸給我聽」 */
  const Words = (x) => (x.kick ? html`<span class="vo-kick">${x.kick}${x.level ? LevelBadge(x.level) : null}</span><h2 class="vo-title">${phrases(x.title)}</h2>
    ${x.note ? html`<p class="t-name">${x.note}</p>` : null}
    <button class="btn btn-soft vo-replay" type="button" data-aloud hidden @click=${() => talk(true)}>${Speaker(true)}唸給我聽</button>`
    : html`<h2 class="vo-title">${x.title}</h2>${x.note ? html`<p class="t-name">${x.phase === "done" ? phrases(x.note) : x.note}</p>` : null}`);
  /** 說回來的那一塊：跟打字交代的方案一樣，淡灰的一塊 */
  const Paper = (label, inside) => html`<section class="vo-card soft-box fx-rise" aria-label=${label}>${inside}</section>`;
  const Tries = ({ title, list }) => html`<section class="vo-tries fx-rise"><h3>${title}<span class="tag">示範</span></h3>
    <div class="cx-says">${list.map((x) => Sample(x, () => play(x.text)))}</div></section>`;
  const Lines = (list) => html`<ul class="vo-lines">${list.map((x) => html`<li>${x}</li>`)}</ul>`;
  /** 每一顆按鈕做什麼（名字見 heard.js） */
  const swap = (text) => { hush(); said = text; opt = {}; outside = far = demo = false; cut = ""; };
  const RUN = {
    again: () => again(), think: () => think(), more: () => { hush(); hear(true); }, type: () => Type(), go: () => go(),
    tip(text) { swap(text); answer(); }, say(text) { swap(text); think(); },
    job() { opt = { asJob: true }; answer(); },
    pick() { hush(); picker = pickModule({ onPick: (id) => { opt = { ...opt, pick: id }; answer(); } }); },
    way: (to) => (to.tab ? nav.tab(to.tab, to.params) : nav.push(to.route, to.params)),
    see: () => goSee(), undo: () => undo(last), close: () => s.close(),
  };
  const Do = (x) => Btn(x.text, KIND[x.kind], () => RUN[x.run](x.arg), x.icon);
  /** 照 heard.js 寫的那一份畫出來 */
  function draw(x) {
    const p = x.paper;
    show(x.phase, {
      now: x.now, hint: x.hint, side: !["half", "done", "kept"].includes(x.phase), head: x.said === null ? null : Said(x.said === "redo"),
      words: x.phase === "half" ? html`<p class="vo-live ${[...said].length > 40 ? "is-long" : ""}">${said}…</p>` : Words(x),
      list: [
        x.tip ? html`<p class="vo-tip">${x.tip}</p>` : null,
        p ? Paper(p.label, html`${p.task ? html`${StepTree(viewOf(p.task), { ready: true })}${TeamLine(p.task)}` : null}${p.skill ? SkillFacts(p.skill) : p.facts.length ? html`<ul class="vo-facts">${p.facts.map(Fact)}</ul>` : null}`) : null,
        x.tries ? Tries(x.tries) : null,
        x.lines.length || x.phase === "kept" ? Lines(x.lines) : null,
        x.also ? Paper("你問的", html`<span class="vo-kick">${x.also.kick}</span><h3 class="t-title">${x.also.title}</h3>${x.also.note ? html`<p class="t-name">${x.also.note}</p>` : null}`) : null,
        ...x.asides.map(Do),
      ],
      acts: x.acts.length ? x.acts.map(Do) : null,
    });
  }
  function Half(why) {
    calm();
    r = null;
    halfWhy = why === "away" ? "away" : "";
    draw(halfScreen(why === "away"));
  }

  /* ---------------------------------------------------------------- 聽不到、改用打字 */

  /** 一個字都沒聽到。能不能用麥克風，每一種地方的說法不一樣：這裡是網頁的 */
  const WEB = {
    denied: () => ["還沒讓我用麥克風", "到手機的設定裡，讓這個網站可以用麥克風，再按「再試一次」"],
    unavailable: () => (inFrame() ? ["預覽畫面裡不能用麥克風", "點一句，看看用講的是什麼樣子；或用打字的，結果一樣"] : homeIos() ? ["這裡的麥克風打不開", "按「改用打字」，再點鍵盤上的麥克風，一樣用講的。也可以不打開 QBI bot，直接對 Siri 說：設定裡的「嘿 Siri」有教"] : ["這裡用不了麥克風", "iPhone 用 Safari 打開通常就可以。先點一句看示範，或用打字的，結果一樣"]),
  };
  function fail(kind) {
    calm();
    if (kind !== "silent" && kind !== "empty") deaf = kind;
    if (kind === "unavailable" && homeIos()) voice.set({ deaf: Date.now() });      // 這支手機打不開：下次直接打字，不用再等一次
    r = null; u = null;
    draw(failScreen(kind, WEB[kind]?.()));
  }

  /** 改用打字。按鈕放在輸入框正下方：手機的鍵盤會蓋住畫面下半部，放最底下就按不到 */
  function Type() {
    calm(); hush();
    ear?.cancel(); ear = null;
    let box;
    const done = () => {
      const t = cleanSay(box.value);
      if (!t) { shake(box); box.focus(); return; }
      if (t !== said) swap(t);
      think();
    };
    const x = typeScreen(deaf);
    RUN.done = done;
    show("type", {
      now: x.now, side: true, words: Words(x),
      list: html`<label class="col g3"><span class="sr-only">要交代的事</span>
        <textarea class="textarea vo-type" maxlength=${SAY_MAX} rows="4" enterkeyhint="done" placeholder=${TYPE_EG} ref=${(x) => { box = x; x.value = said; }}
          @keydown=${(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); done(); } }}></textarea></label>
        <div class="vo-foot">${x.acts.map(Do)}</div>`,
    });
    box.focus({ preventScroll: true });
    box.setSelectionRange(said.length, said.length);
  }

  /* ---------------------------------------------------------------- 照這樣做 */

  /** 到這裡才真的交代：規矩存起來、專案開好、方案排好、開始做 */
  function go() {
    if (!["plan", "ask", "think"].includes(phase)) return;
    calm(); hush();
    if (u.kind === "open") { nav.push("project", { id: u.open }); return; }
    phase = "busy";                       // 存的當下資料一直在變，下面的訂閱不要跟著重畫；連點兩下也只算一次
    const got = handOver(said, opt.pick, { asJob: !!opt.asJob });
    got.started = got.task ? confirmPlan(got.task.id) : null;
    last = got;
    if (!got.started) {
      draw(keptScreen(got, u, r));
      talk(false, left > 0 ? () => s.close() : null);       // 後面還有幾句在等：唸完就換下一句
      return;
    }
    went = got;
    draw(doneScreen(got, u, r));
    if (u.alone) talk(false, goSee); else later(goSee, reduced() ? 350 : 1000);        // 沒按就開始的：唸完就帶他去看 bot 開工
  }
  /** 帶他去看 bot 開工（固定排程去看排程）。沒按就開始的、順便記了規矩的，那一頁上可以復原 */
  function goSee() {
    const got = went;
    if (!got) return;
    went = null;
    RUN.way(seeWork(got.started));
    if (worthTelling(got, u)) tellStarted(got);
  }
  function undo(got) {
    went = null;
    s.close();
    toast(takeBack(got), { icon: "undo" });
  }
  /* ---------------------------------------------------------------- 開始 */

  // 示範時間一直在走：大約幾點做完也要跟著走；有別的事情變了，整份重看一次
  const off = desk.subscribe(() => {
    if (phase !== "plan" || !u?.task) return;
    const old = JSON.stringify([u.kind, r.title, r.asks, r.when.tone]);
    read();
    if (JSON.stringify([u.kind, r.title, r.asks, r.when?.tone]) !== old) { draw(heardScreen(u, r)); return; }
    const [main, sub] = whenSay(u, r), row = more.querySelector("[data-fact=when] .col");
    if (row && row.firstElementChild.textContent !== main) { row.firstElementChild.textContent = main; row.lastElementChild.textContent = sub; }
  });
  drawAloud();
  if (voice.get().aloud) wakeVoice();     // 趁現在還在「點一下」的當下，等一下才能自己唸
  if (from === "demo" && said) play(said); else if (said) think(); else if (from === "link") fail("empty"); else if (homeIos() && Date.now() - (voice.get().deaf || 0) < 7 * 86400e3) { deaf = "unavailable"; Type(); } else hear();
  return s;
}
