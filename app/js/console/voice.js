// 調度台 — 用講的交代：一整張的面板。對著印刷的聲音記號說話，字一行一行印在報表紙上 → 調度員把聽懂的事說回來 → 你按「照這樣做」才開始。
// 跟打字交代是同一套規則：先用 data/say.js 看懂、不動手；按了才真的叫 data/console.js 的 give 和 confirmPlan。
// 所以中途關掉、再說一次都不會留下東西；從外面的連結帶進來的話，也一樣要你按了才算數。
//
//   openVoice()                          要在「點一下」的當下直接呼叫（手機只有這樣才給麥克風）
//   openVoice({ text, from: "link" })    話已經在手上（iPhone 捷徑、外面的連結）：直接看懂，不用再說一次
//   openVoice({ text, from: "demo" })    示範：像真的在說一樣，把這句話跑一遍
//   left＝後面還有幾句在等（安裝版幫他收著的）；onClose＝面板關掉的時候通知

import { html, svg, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { createStore } from "../core/store.js";
import { nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { reduced, shake } from "../core/motion.js";
import { listen, joinHeard, canSpeak, speak, stopSpeaking, wakeVoice } from "../core/speech.js";
import { desk, clockNow, give, confirmPlan, reassign } from "../data/console.js";
import { effectHint, effectName } from "../data/dispatch.js";
import { chiefName } from "../data/crew.js";
import { SAY_MAX, cleanSay, seemsCut, understand, readBack } from "../data/say.js";
import { viewOf, LevelBadge } from "./view.js";
import { TeamLine } from "./team.js";
import { StepTree } from "./treeview.js";
import { EffectBadge, ScopeMonos, dayTime, pickModule } from "./modules.js";

/** 要不要把調度員的話唸出來（記在這台裝置上；「嘿 Siri」那一頁也用這個開關） */
export const voice = createStore("voice", { aloud: true }, { version: 1 });

/** 示範句：麥克風不能用的時候，點一句就會像真的在說一樣，一個字一個字跑出來 */
export const EXAMPLES = [
  { text: "客人在催了，馬上查訂單到哪了，然後回覆客人", note: "急的事，幾步一次說完", icon: "bolt", tone: "hot" },
  { text: "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", note: "兩個 bot 一起做，發文前先問你", icon: "layers", tone: "action" },
  { text: "每天早上九點給我昨天的報表", note: "固定的事，時間到自動做", icon: "refresh", tone: "pre" },
  { text: "以後新品都先給我看過再發", note: "說一次規矩，它就記住", icon: "book", tone: "ok" },
  { text: "跟廠商叫貨，湊單滿了的那一組", note: "花錢的事，一定先問你", icon: "shield", tone: "need" },
];

/** 是不是被放在別的頁面裡看（預覽框）：這時候麥克風和網址都不能真的用 */
export const inFrame = () => { try { return window.self !== window.top; } catch { return true; } };

/** 喇叭（圖示集裡沒有）：開著有聲波，關著打叉 */
export const Speaker = (on, cls = "ic-sm") => html`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500l4.500 4v-13l-4.500 4H4z"/><path d=${on ? "M15.500 9a4.200 4.200 0 0 1 0 6M18.200 6.500a7.800 7.800 0 0 1 0 11" : "M16 9.500l5 5M21 9.500l-5 5"}/></svg>`;

/** 斷行斷在逗號後面，不會把「都好了」切成兩半 */
export const phrases = (text) => (String(text).match(/[^，；：]*[，；：]|[^，；：]+$/g) || []).map((x) => html`<span class="vo-ph">${x}</span>`);
const Btn = (label, cls, fn, ic) => html`<button class="btn ${cls}" type="button" @click=${fn}>${ic ? icon(ic) : null}${label}</button>`;
const Fact = (ic, tone, main, sub, attr = "") => html`<li class="vo-fact is-${tone}" data-fact=${attr || null}>${icon(ic)}<span class="col grow"><b class="t-name">${main}</b><span class="t-micro">${sub}</span></span></li>`;
/** 一句示範：點了就像真的在說一樣跑一遍（「嘿 Siri」那一頁也用） */
export const Sample = (x, onTap) => html`<button class="list-row vo-ex" type="button" @click=${onTap}><span class="col grow g1"><b class="t-title">「${phrases(x.text)}」</b><span class="t-caption">${x.note}</span></span>${icon("play")}</button>`;

const TICKS = 48;
/** 印刷的網點：越靠外圈的點越大。一條路徑畫完，聲音大的時候整片往中間擠 */
const DOTS = (() => {
  let d = "";
  for (let y = -48; y <= 48; y += 3.6) for (let x = -48 + (Math.round((y + 48) / 3.6) % 2) * 3.6; x <= 48; x += 7.2) {
    const far = Math.hypot(x, y), r = 0.3 + 2.5 * (far / 48) ** 2;
    if (far > 15 && far < 49) d += `M${(50 + x - r).toFixed(1)} ${(50 + y).toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(r * 2).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-r * 2).toFixed(2)} 0`;
  }
  return d;
})();
/**
 * 印刷的聲音記號：一塊封面色的圓，裡面是網點和五條聲音，外圈一圈墨線跟著聲音跳。
 * 記號就是現在的狀態：在聽＝網點跟著聲音跳｜在想＝整塊印黑、五個點輪流亮｜做好了＝打勾｜聽不到＝空心，一條平的線
 */
export function Orb(onTap, cls = "") {
  return html`<button class="vo-orb ${cls}" type="button" @click=${onTap}>
    <span class="vo-ring">${Array.from({ length: TICKS }, (_, i) => html`<i style=${`--a:${(i * 360) / TICKS}deg;--m:${Math.abs(1 - (i * 2) / TICKS).toFixed(2)}`}></i>`)}</span>
    <span class="vo-arc"></span>
    <span class="vo-lens"><svg class="vo-dots" viewBox="0 0 100 100" aria-hidden="true">${svg`<path d=${DOTS} />`}</svg>
      <span class="vo-mark">${[0, 1, 2, 3, 4].map((i) => html`<i style=${`--i:${i}`}></i>`)}</span>
      <svg class="vo-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.500 12.500l4.500 4.500L18.500 7.500"/></svg></span>
    <span class="vo-burst">${Array.from({ length: 12 }, (_, i) => html`<i style=${`--a:${i * 30}deg`}></i>`)}</span>
  </button>`;
}

let opened = null;                        // 開著的那一張。同時只有一張：又交代一件，就換成新的

export function openVoice({ text = "", from = "", left = 0, onClose } = {}) {
  opened?.close();
  let phase = "";                         // 現在是哪一種畫面（data-phase，聲音記號的樣子也看這個）
  let said = cleanSay(text);              // 他說的那句話
  let demo = false, outside = from === "link";      // 這句是示範的｜從外面帶進來的
  let cut = false;                        // 說太久了，只聽到前面
  const full = () => [...said].length >= SAY_MAX;
  let u = null, r = null, opt = {};       // 看懂的結果、要說回去的話、他補充的（asJob、pick）
  let ear = null, deaf = "";              // 正在聽的那一個；deaf＝這裡不能用麥克風
  let skip = null;                        // 示範中：直接跳到結果
  let picker = null;                      // 「指定 bot」的那一張：這張關掉，它也一起關
  let live, status, aloudBtn;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const calm = () => { for (const t of timers) clearTimeout(t); timers.clear(); skip = null; };

  const orb = Orb(tap), ticks = [...orb.querySelectorAll(".vo-ring > i")], mark = [...orb.querySelectorAll(".vo-mark > i")];
  const top = html`<div class="vo-top"></div>`, say = html`<div class="vo-say"></div>`, more = html`<div class="vo-more"></div>`, foot = html`<div class="vo-foot"></div>`;
  const s = openSheet({
    className: "vo-sheet",
    body: html`${top}<div class="vo-stage">${orb}${say}</div>${more}`,
    foot,
    onClose() {
      calm(); ear?.cancel(); stopSpeaking(); off(); clearInterval(beat); picker?.close();
      if (opened === s) opened = null;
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
  /** 有聲音就跳高、網點變密，沒聲音就輕輕起伏（開了「減少動態」就不跳） */
  function dance() {
    if (talking) power = Math.max(power, .25 + Math.random() * .5);
    const t = performance.now() / 420, wave = (i) => Math.sin(t + i);
    ticks.forEach((x, i) => x.style.setProperty("--h", (.15 + .07 * wave(i * .52) + power * (.2 + Math.random() * .8)).toFixed(2)));
    mark.forEach((x, i) => x.style.setProperty("--h", (.26 + .1 * wave(i * .9) + power * (.25 + Math.random() * .5)).toFixed(2)));
    orb.style.setProperty("--e", power.toFixed(2));
    power *= .7;
  }
  function rhythm() {
    el.classList.toggle("is-talk", talking);
    clearInterval(beat);
    beat = lively() && !reduced() ? setInterval(dance, 110) : 0;
    if (beat) return;
    for (const x of [orb, ...ticks, ...mark]) { x.style.removeProperty("--h"); x.style.removeProperty("--e"); }      // 停下來就回到原本的樣子
  }
  function tap() {
    if (phase === "listen") { if (skip) skip(); else ear?.stop(); return; }
    if (phase === "think" || phase === "done") return;
    if (phase === "deaf") shake(orb);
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

  /** 即時的字：前面一樣的留著，只有新的字從一塊黑裡印出來 */
  let shown = "";
  function write(words) {
    if (!words.startsWith(shown) || !shown) { live.replaceChildren(); shown = ""; }
    const fresh = words.slice(shown.length);
    if (fresh) live.append(html`<span class="vo-new">${fresh}</span>`);
    shown = words;
    live.classList.toggle("is-long", [...words].length > 40);
    live.classList.toggle("is-empty", !words);
    el.classList.toggle("is-hearing", !!words);
    if (!words) live.append(demo ? "…" : "說吧，我在聽");
    else if (phase === "listen" && !foot.querySelector(".btn-primary") && !demo) foot.append(Btn("說完了", "btn-primary fx-pop", () => ear?.stop(), "check"));
    body.scrollTop = body.scrollHeight;
  }
  /** 一張會一行一行印字的報表紙。live＝字要寫進去的那一段 */
  const Print = (live) => html`<div class="vo-print form on-desk pg-paper"><span class="form-p"></span>${live}</div>`;
  function Ear(words) {
    show("listen", {
      now: demo ? "示範：假裝你正在說" : "準備聽你說…",
      words: Print(html`<p class="vo-live" ref=${(x) => { live = x; }}></p>`),
      list: demo ? null : html`<p class="vo-tip">${words ? "接著剛剛的說。說完點一下上面的圓也可以" : "例如「查一下今天的訂單，然後回覆客人」"}</p>`,
      acts: demo ? Btn("直接看結果", "btn-ghost", () => skip?.()) : Btn("改用打字", "btn-ghost", () => Type(), "edit"),
      hint: demo ? "直接看結果" : "說完了",
    });
    shown = "";
    write(words);
  }

  /** 開始聽。keep＝接著剛剛那句說（不是重說） */
  function hear(keep = false) {
    calm();
    const before = keep ? said : "";
    ear?.cancel();
    if (!keep) { outside = false; opt = {}; }
    demo = cut = false;
    Ear(before);
    later(() => { status.textContent = "手機如果問能不能用麥克風，按同意就好"; }, 4000);
    ear = listen({
      onStart: () => { calm(); deaf = ""; status.textContent = "在聽，說完停一下就好"; },
      onPartial: (t) => { el.classList.remove("is-pause"); power = 1; write(cleanSay(joinHeard([before, t]))); },
      onPause: () => { el.classList.add("is-pause"); },
      onLevel: (n) => { power = Math.max(power, n); },
      onFinal: (t, { why }) => { ear = null; said = cleanSay(joinHeard([before, t])); cut = why === "long"; heard(why); },
      onError: (kind) => { ear = null; if (before) { said = before; if (kind !== "silent") deaf = kind; think(); } else fail(kind); },
    });
  }
  /** 聽完了：聽起來只說一半（或說到一半離開了）就先問一下，不然就去看懂 */
  function heard(why) {
    if (!full() && (why === "away" || seemsCut(said))) Half(why); else think();
  }
  const again = () => (deaf === "unavailable" ? fail(deaf) : hear());

  /** 示範：一句話一個字一個字跑出來，後面跟真的一樣 */
  function play(sentence) {
    calm();
    stopSpeaking(); talking = false;
    demo = true; outside = cut = false; opt = {}; said = sentence;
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
    show("think", { now: "想一下…", words: Print(html`<p class="vo-live ${[...said].length > 40 ? "is-long" : ""}">${phrases(said)}</p>`), hint: "正在想" });
    later(answer, reduced() && !outside ? 250 : 850);      // 外面帶進來的一定停這一下：畫面突然換掉的時候，才不會剛好按到「照這樣做」
  }
  function read(now = clockNow()) { u = understand(said, desk.get(), now, opt); r = readBack(u, desk.get(), now); }
  const VIEW = { job: Plan, rule: Rule, unsure: Unsure, ask: Answer, huh: Huh };
  function answer() {
    read();
    VIEW[u.kind]();
    talk();
  }

  /** 唸出來。有的手機要先點一下才肯出聲：唸不出來就放一顆「唸給我聽」；點了還是不行，就說清楚、不再問 */
  let dumb = false;
  function talk(asked = false) {
    if (!voice.get().aloud || !r?.say || dumb) return;
    const btn = say.querySelector("[data-aloud]");
    if (btn) btn.hidden = true;
    speak((cut || full() ? "有點長，我先聽到這裡。" : "") + r.say, {
      onStart: () => { talking = true; rhythm(); },
      onEnd: (ok) => {
        talking = false; rhythm();
        if (ok) return;
        if (asked) { dumb = true; toast("這裡唸不出聲音，看字就好", { icon: "info" }); } else if (btn) btn.hidden = false;
      },
    });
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
    if (!voice.get().aloud) hush();
    else if (r && ["plan", "ask", "huh"].includes(phase)) talk();
    else wakeVoice();
  }

  /** 最上面：你剛剛說的那句。很長的話先露三行，方案才看得到（要看全部就按「改用打字」） */
  const Said = (redo = false) => html`<div class="vo-said fx-fade">
    ${outside ? html`<p class="notice">${icon("link")}<span>這句是外面帶進來的，你按了才會開始${left > 0 ? `。後面還有 ${left} 句` : ""}</span></p>` : null}
    ${cut || full() ? html`<p class="notice notice-need">${icon("info")}<span>${full() ? "有點長，先收到這裡。後面的等一下再說一次" : "先聽到這裡，後面的按「接著說」"}</span></p>` : null}
    <div class="vo-quote"><b class="t-over" aria-hidden="true">${demo ? "示範" : "你說"}</b><span class="sr-only">你說：</span><q class=${[...said].length > 90 ? "clamp-3" : ""}>${said}</q></div>
    <div class="vo-fix">
      ${redo ? Btn("再說一次", "btn-plain", again, "mic") : null}
      ${!demo && !deaf && !full() ? Btn("接著說", "btn-plain", () => { hush(); hear(true); }, "plus") : null}
      ${Btn("改用打字", "btn-plain", () => Type(), "edit")}
    </div>
  </div>`;
  const Words = (kicker, { extra = null, note = r.note } = {}) => html`<span class="vo-kick"><b class="t-over">${kicker}</b>${extra}</span><h2 class="vo-title">${phrases(r.title)}</h2>
    ${note ? html`<p class="t-name">${note}</p>` : null}
    <button class="btn btn-ghost vo-replay" type="button" data-aloud hidden @click=${() => talk(true)}>${Speaker(true)}唸給我聽</button>`;
  const Again = () => Btn("再說一次", "btn-ghost", again, "mic");
  const Go = () => Btn("照這樣做", "btn-primary", go, "check");
  const Rules = () => r.rules.map((k) => Fact("book", "ok", k.text, k.again ? "本來就記著了" : k.hint));
  /** 一條規矩攤開來看：什麼時候、怎麼做、管到誰（跟打字那邊存好的技能長一樣） */
  const OneRule = (k) => html`<table class="spec"><tbody>
    <tr><th scope="row">什麼時候</th><td>${k.when || "每次"}</td></tr>
    <tr><th scope="row">怎麼做</th><td class="t-title">${k.then}</td></tr>
    <tr><th scope="row">管到誰</th><td>${ScopeMonos(k.scope, 5, k.effect)}</td></tr>
    <tr><th scope="row">會改變</th><td>${EffectBadge(k.effect, effectName(k))}<br>${effectHint(k)}</td></tr>
  </tbody></table>`;
  /** 說回來的那一張：跟打字交代的方案同一種報表紙 */
  const Paper = (label, inside) => html`<section class="vo-card form on-desk pg-paper fx-rise" aria-label=${label}><span class="form-p"></span><div class="vo-card-in">${inside}</div></section>`;

  /** 幾點好：大字＋一句補充 */
  function whenText() {
    const w = r.when, at = dayTime(w.at);
    if (u.task.recur) return [`下一次 ${at}`, w.stop || "時間到自動開始，不用再說一次"];
    if (w.stop) return ["做到一半會停下來", w.stop];
    return [`大約 ${at} 做完`, w.lateBy ? `照現在排的，${w.lateBy}` : r.asks.length ? "你馬上同意的話" : "照現在排隊的情況算"];
  }
  function When() {
    const { tone } = r.when, [main, sub] = whenText();
    return Fact(tone === "need" ? "pause" : "clock", tone === "need" ? "need" : tone === "late" ? "hot" : "action", main, sub, "when");
  }
  function Plan() {
    show("plan", {
      now: "你看這樣對不對", side: true, head: Said(),
      words: Words("聽懂了", { extra: LevelBadge(u.task.priority.level) }),
      list: Paper("分配方案", html`${StepTree(viewOf(u.task), { ready: true })}
        ${TeamLine(u.task)}
        <ul class="vo-facts">
          ${r.asks.length ? r.asks.map((x) => (/一定/.test(x) ? Fact("shield", "hot", x, "這種事不能反悔，誰都不能跳過") : Fact("eye", "need", x, "你點頭了才會送出去"))) : Fact("bolt", "ok", "中間不會停下來問你", "做完再告訴你")}
          ${When()}
          ${Rules()}
        </ul>`),
      acts: [Again(), Go()],
    });
  }
  function Rule() {
    const one = u.skills.length === 1, old = r.rules.every((k) => k.again);
    show("plan", {
      now: "要這樣記住嗎？", side: true, head: Said(), words: Words(old ? "這個記過了" : one ? "聽到一條規矩" : "聽到幾條規矩", { note: old ? r.note : "" }),
      list: Paper("要記住的規矩", one ? OneRule(u.skills[0]) : html`<ul class="vo-facts">${Rules()}</ul>`),
      acts: [Again(), Go()],
    });
  }
  function Unsure() {
    show("ask", {
      now: "要問你一下", side: true, head: Said(true), words: Words("差一點"),
      list: r.rules.length ? Paper("順便記住的規矩", html`<ul class="vo-facts">${Rules()}</ul>`) : null,
      acts: [Btn("先記下來", "btn-ghost", go), Btn("指定 bot", "btn-primary", () => { hush(); picker = pickModule({ onPick: (id) => { opt = { ...opt, pick: id }; answer(); } }); })],
    });
  }
  /** 他在問我，不是要交代事情 */
  function Answer() {
    const to = r.taskId ? () => nav.push("task", { id: r.taskId }) : r.go === "inbox" ? () => nav.push("inbox") : r.go ? () => nav.tab(r.go) : null;
    show("ask", {
      now: "回你一句", side: true, head: Said(), words: Words(u.ask === "desk" ? "現在的狀況" : "先問你一下"),
      list: Btn("這是要交代的事", "btn-plain vo-alone", () => { opt = { asJob: true }; answer(); }, "arrow-r"),
      acts: to ? [Again(), Btn("去看看", "btn-primary", to)] : Btn("再說一次", "btn-primary", again, "mic"),
    });
  }
  function Huh() {
    show("huh", { now: "沒聽懂", side: true, head: Said(), words: Words("再說一次好嗎"), list: Tries("可以這樣說", EXAMPLES.slice(0, 3)), acts: [Btn("改用打字", "btn-ghost", () => Type(), "edit"), Btn("再說一次", "btn-primary", again, "mic")] });
  }
  function Half(why) {
    calm();
    r = null;
    show("half", {
      now: why === "away" ? "你剛剛離開了" : "好像還沒說完", side: false,
      words: Print(html`<p class="vo-live ${[...said].length > 40 ? "is-long" : ""}">${said}…</p>`),
      list: html`<p class="vo-tip">${why === "away" ? "先記到這裡，要接著說嗎？" : "後面還有嗎？接著說，前面的不用重講"}</p>`,
      acts: [Btn("就這些", "btn-ghost", () => think()), Btn("接著說", "btn-primary", () => hear(true), "mic")],
      hint: "接著說",
    });
  }

  /* ---------------------------------------------------------------- 聽不到、改用打字 */

  const Tries = (title, list) => html`<section class="vo-tries fx-rise"><h3 class="row g3 t-name">${title}<span class="badge">示範</span></h3>
    <div class="list">${list.map((x) => Sample(x, () => play(x.text)))}</div></section>`;
  const FAIL = {
    empty: () => ["捷徑傳來的是空的", "可能還沒開口就結束了，再說一次就好"],
    silent: () => ["沒聽到聲音", "靠近手機一點，再說一次"],
    denied: () => ["還沒讓我用麥克風", "到手機的設定裡，讓這個網站可以用麥克風，再按「再試一次」"],
    network: () => ["網路斷了一下", "聽懂說話要連網路。換個收訊好的地方再試一次"],
    unavailable: () => (inFrame() ? ["預覽畫面裡不能用麥克風", "點一句，看看用講的是什麼樣子；或用打字的，結果一樣"] : ["這裡用不了麥克風", "iPhone 用 Safari 打開通常就可以。先點一句看示範，或用打字的，結果一樣"]),
  };
  /** 一個字都沒聽到：用一句話說清楚為什麼，後面一定有路走（再試、打字、看示範） */
  function fail(kind) {
    calm();
    const quiet = kind === "silent" || kind === "empty";
    if (!quiet) deaf = kind;
    r = null; u = null;
    const [title, note] = (FAIL[kind] || FAIL.unavailable)(), type = (cls) => Btn("改用打字", cls, () => Type(), "edit");
    show("deaf", {
      now: quiet ? "沒聽到" : "改看示範，或用打字的", side: true,
      words: html`<h2 class="vo-title">${title}</h2><p class="t-name">${note}</p>`,
      list: Tries(quiet ? "不知道怎麼說？點一句看看" : "點一句，當作是你說的", quiet ? EXAMPLES.slice(0, 3) : EXAMPLES),
      acts: kind === "unavailable" ? type("btn-primary") : [type("btn-ghost"), Btn(quiet ? "再說一次" : "再試一次", "btn-primary", () => hear(), "mic")],
      hint: "再試一次",
    });
  }

  /** 改用打字。按鈕放在輸入框正下方：手機的鍵盤會蓋住畫面下半部，放最底下就按不到 */
  function Type() {
    calm(); hush();
    ear?.cancel(); ear = null;
    let box;
    const done = () => {
      const t = cleanSay(box.value);
      if (!t) { shake(box); box.focus(); return; }
      if (t !== said) { said = t; opt = {}; outside = demo = cut = false; }
      think();
    };
    show("type", {
      now: "用打的也一樣", side: true,
      words: html`<h2 class="vo-title">要做什麼事？</h2><p class="t-name">${deaf ? "點手機鍵盤上的麥克風，一樣可以用講的" : "幾件事一起說也可以"}</p>`,
      list: html`<label class="col g3"><span class="sr-only">要交代的事</span>
        <textarea class="textarea vo-type" maxlength=${SAY_MAX} rows="4" enterkeyhint="done" placeholder="例如：查一下今天的訂單，然後回覆客人" ref=${(x) => { box = x; x.value = said; }}
          @keydown=${(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); done(); } }}></textarea></label>
        <div class="vo-foot">${deaf === "unavailable" ? Btn("看示範", "btn-ghost", again, "play") : Btn("用講的", "btn-ghost", again, "mic")}${Btn("打好了", "btn-primary", done, "check")}</div>`,
    });
    box.focus({ preventScroll: true });
    box.setSelectionRange(said.length, said.length);
  }

  /* ---------------------------------------------------------------- 照這樣做 */

  /** 到這裡才真的交代：規矩存起來、方案排好、開始做 */
  function go() {
    if (phase !== "plan" && phase !== "ask") return;
    calm(); hush();
    phase = "busy";                       // 存的當下資料一直在變，下面的訂閱不要跟著重畫；連點兩下也只算一次
    const out = give(said);
    if (out.task && opt.pick) reassign(out.task.id, out.task.steps[0].id, opt.pick);
    const c = out.task ? confirmPlan(out.task.id) : null, fresh = out.skills.filter((k) => !k.again).length;
    if (!c) { Kept(fresh); return; }
    show("done", { now: "收到", words: html`<h2 class="vo-title">${c.recurring ? (c.again ? "本來就有排了" : "排好了") : "收到，這就去做"}</h2>${fresh ? html`<p class="t-name">你的規矩也記住了</p>` : null}`, hint: "收到了" });
    later(() => {
      if (c.recurring) nav.tab("schedule", { view: "recur" }); else nav.tab("bots", { launch: c.task.id });
      if (fresh) toast("順便記住了你的規矩", { icon: "book", action: "去看", onAction: () => nav.push("modules", { tab: "skills" }) });
    }, reduced() ? 350 : 1000);
  }
  function Kept(fresh) {
    show("kept", {
      now: fresh ? "已存成技能" : "這條之前就存過了",
      words: html`<h2 class="vo-title">${fresh ? "記住了" : "這條本來就記著"}</h2><p class="t-name">${r.rules.map((k) => k.text).join("；")}</p>`,
      list: Btn("看全部技能", "btn-plain vo-alone", () => nav.push("modules", { tab: "skills" }), "book"),
      acts: [Btn("再說一件", "btn-ghost", again, "mic"), Btn("好了", "btn-primary", () => s.close())],
      hint: "再說一件",
    });
  }

  /* ---------------------------------------------------------------- 開始 */

  // 示範時間一直在走：大約幾點做完也要跟著走；有別的事情變了，整份重看一次
  const off = desk.subscribe(() => {
    if (phase !== "plan" || !u?.task) return;
    const old = JSON.stringify([u.kind, r.title, r.asks, r.when.tone]);
    read();
    if (JSON.stringify([u.kind, r.title, r.asks, r.when?.tone]) !== old) { VIEW[u.kind](); return; }
    const [main, sub] = whenText(), row = more.querySelector("[data-fact=when] .col");
    if (row && row.firstElementChild.textContent !== main) { row.firstElementChild.textContent = main; row.lastElementChild.textContent = sub; }
  });
  drawAloud();
  if (voice.get().aloud) wakeVoice();     // 趁現在還在「點一下」的當下，等一下才能自己唸
  if (from === "demo" && said) play(said); else if (said) think(); else if (from === "link") fail("empty"); else hear();
  return s;
}
