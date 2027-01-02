// 調度台 — 設定。最上面一塊淡色放幫你派工的那一位；下面第一段就是「自動執行」：打開之後全部直接做，不再來問。
// 再來是哪幾種事直接做、bot 自己做完了什麼、對外發送的時段、顏色、示範時間。一段一個標題，全部按了馬上算數（提示上可以復原）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { FlipClock } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { desk, clockNow, plan, setSettings, setPlaying, setAuto, isAuto, startsNow, fixesItself, isReal } from "../data/console.js";
import { isDemo } from "../data/office.js";
import { MODULES, ASKS, getModule, stillAsks } from "../data/dispatch.js";
import { crew, chiefName, chiefNamed } from "../data/crew.js";
import { memoryCount } from "../data/memory.js";
import { clockText, follow, undoable } from "./view.js";
import { paint, clockAt, setText, FeedRow, feedSig } from "./inbox.js";
import { Toggle, AskRow } from "./askrow.js";
import { ScopeMonos } from "./modules.js";
import { ChiefFace } from "./botface.js";
import { ChiefSheet } from "./botsheets.js";
import { emptyDesk, startOver, madeByYou } from "./boot.js";
import { ColorPicker } from "../core/colorpick.js";
import { choicesOf, colorOf, setColor } from "../data/prefs.js";
import { offerApp } from "../core/getapp.js";
import { pushSay, tapPush, onPush } from "../core/push.js";
import { dailyOn } from "../data/daily.js";
import { EVERY, everyNote, flipDaily } from "./everyday.js";
import { LINK, linkShort } from "./link.js";
import { linkedAis } from "../data/work.js";
import { at } from "../live/api.js";

let before = null;         // 剛剛重設／清空掉的：拿回來用
let after = [];            // 重設完那一刻有的東西：再按一次的時候，比得出你後來有沒有再加新的
/** 還有沒有東西可以拿回來 */
export const canBring = () => !!before;
/** 清空、重設：按了就做，提示留久一點；關掉 app 之前，這裡都可以拿回來。連按兩次的，拿回來的是第一次之前的樣子（第二次之前已經是空的）。then＝做完、拿回來之後畫面要做的事 */
export function wipe(then = () => {}) {
  const mine = before && madeByYou().some((x) => !after.includes(x)), back = isDemo ? startOver() : emptyDesk();
  if (!before || mine) before = back;
  after = madeByYou();
  toast(isDemo ? "示範資料重設好了" : "清空了", { icon: "refresh", action: "復原", ms: 10000, onAction: () => bring(then) });
  then();
}
export function bring(then = () => {}) {
  if (!before) return;
  before();
  before = null;
  then();
  toast("全部拿回來了", { icon: "undo" });
}

const pad = (h) => `${String(h).padStart(2, "0")}:00`;
const FROM = [5, 12];      // 「幾點開始可以發」能調的範圍
const TO = [17, 24];       // 「幾點以後不發」能調的範圍

/** 示範時間的速度：1 秒走幾秒（正式版照真的時間走，這一段不會出現） */
export const SPEEDS = [
  { v: 10, name: "慢", text: "1 秒走 10 秒" },
  { v: 30, name: "正常", text: "1 秒走 30 秒" },
  { v: 120, name: "快", text: "1 秒走 2 分鐘" },
];

/** 每一段的標題和說明（iPhone 版也用這一份） */
export const SET = {
  title: "設定", sub: "要不要問你、什麼時候可以對外發，都在這裡。",
  asks: ["哪些事直接做", "打開是直接做，關掉是先問你。按了馬上算數"], did: "沒問你就做好的事", didNone: "還沒有。之後沒問你就做的、自己解決的，都會列在這裡。", brain: "讓 AI 更懂你",
  hours: ["對外發送的時段", "寄件、發文、群發、到貨通知，只在這段時間送出去"], from: "幾點開始可以發", to: "幾點以後不發", can: "可以發", quiet: "其他時間是安靜時段，會先排著，等到可以發的時間才送，不會半夜吵到客人。", who: "照這個時段的功能",
  color: ["QBI bot 的顏色", "點了馬上換。每個 bot 的顏色在「bot」那一頁改"],
  demo: ["示範時間", "這裡的任務、技能、排程都是示範用的，時間走得比真的快，方便你看事情怎麼一站一站往下走"], reset: ["重設示範資料", "回到一開始的樣子。取的名字和選的顏色會留著。"],
  empty: ["清空 bot 的事", "交代過的事、學到的技能、排程會清掉。專案和記憶、名字、顏色會留著，客人的訂單不會動到。"], bring: "把剛剛的拿回來",
  law: ["隱私權政策", "/desk/privacy"],      // 整頁在伺服器（app-legal.js），示範版沒有
};
/** 幫你派工的那一位：上面那行小字、右邊那顆 */
export const chiefSay = () => (chiefNamed() ? ["幫你派工的是", "改名字"] : ["還沒取名字，先叫它", "取名字"]);

/** 最上面四個開關。lock＝自動執行開著，那一個一定是開的 */
export function autoRows() {
  const on = isAuto(), helps = fixesItself(), goes = startsNow(), left = stillAsks(desk.get().skills);
  const but = left.length ? `除了你說過的${left.slice(0, 4).map((k) => `「${k.name}」`).join("")}${left.length > 4 ? `等 ${left.length} 條` : ""}，其他都直接做` : "";
  return [
    { id: "auto", title: "自動執行", say: "自動執行：全部直接做，不問我", on, lock: false, text: !on ? "打開後全部直接做，不會再問你。" : `開著。${but || "發文、報價、群發、下單、付款、退款都直接做"}。` },
    { id: "go", title: "交代完直接開始", say: "交代完直接開始，不用再按一次", on: goes, lock: on, text: on ? "自動執行開著，聽懂就開始。" : goes ? "聽懂就開始，不用再按一次。要先問你的，做到那一步才問。" : "先給你看怎麼分，按「照這樣做」才開始。" },
    { id: "fix", title: "卡住時自己想辦法", say: "卡住時自己想辦法", on: helps, lock: on, text: on ? "自動執行開著，一定會自己想辦法。試了 3 次還不行才找你。" : helps ? "別的 AI 會來一起解決，試了 3 次還不行才找你。" : "關著。卡住了就停下來等你。" },
    { id: "daily", title: "沒交代時自己做每天的事", say: EVERY.label, on: dailyOn(), lock: false, text: everyNote() },
  ];
}
/** 按下那一個開關 */
export const flipAuto = {
  auto(on) {
    const back = setAuto(on), n = back.steps.length;
    undoable(on ? `自動執行打開了${n ? `，等你的 ${n} 件也開始做了` : ""}` : `自動執行關掉了，${back.stopped ? `${back.stopped} 件停下來再等你` : "該問的會先問你"}`, back, on ? "bolt" : "pause");
  },
  go(on) { setSettings({ go: on }); toast(on ? "以後交代完就直接開始" : "以後先給你看怎麼分，按了才開始", { icon: on ? "bolt" : "eye", action: "復原", onAction: () => { setSettings({ go: !on }); toast("改回來了", { icon: "undo" }); } }); },
  fix(on) { setSettings({ fix: on }); toast(on ? "以後卡住了，bot 會先互相幫忙" : "以後卡住了，會先停下來等你", { icon: on ? "users" : "pause" }); },
  daily: (on) => flipDaily(on),
};
/** 沒問你就做好的事：最近五件 */
export const didRows = () => desk.get().feed.filter((f) => f.kind === "auto" || f.kind === "fix").slice(0, 5);
/** 「讓 AI 更懂你」那幾列：[去哪裡, 圖示, 標題, 說明] */
export function brainRows() {
  const c = memoryCount();
  return [
    ["link", "link", LINK.title, linkShort()],
    ["every", "refresh", EVERY.title, "多久做一次、幾點到幾點、今天做了幾次"],
    ["projects", "layers", "專案與記憶", `${c.projects} 個專案、${c.notes} 件記住的事，所有 AI 共用`],
    ["modules", "sliders", "功能與技能", `你說過的「以後都…」有 ${desk.get().skills.length} 條`],
    ["siri", "mic", "嘿 Siri", "怎麼用講的交代事情、要不要唸出來"],
  ];
}

const win = () => desk.get().settings.window;
/** 對外發送的時段：幾點到幾點、還能不能再早再晚、現在在哪裡、現在能不能發 */
export function hourFacts(now = clockNow()) {
  const [from, to] = win(), d = new Date(now), h = d.getHours(), ok = h >= from && h < to;
  return {
    from, to, fromText: pad(from), toText: pad(to), can: { from: [from > FROM[0], from < FROM[1]], to: [to > TO[0], to < TO[1]] }, ok, state: ok ? "現在可以發" : "現在是安靜時段",
    at: (h + d.getMinutes() / 60) / 24, now: `現在 ${clockText(now)}`, say: `一天 24 小時裡，${pad(from)} 到 ${pad(to)} 可以對外發送`,
  };
}
/** 早一小時、晚一小時。which＝from｜to */
export function stepHour(which, d) {
  const [a, b] = win(), from = which === "from" ? Math.min(FROM[1], Math.max(FROM[0], a + d)) : a, to = which === "from" ? b : Math.min(TO[1], Math.max(TO[0], b + d));
  setSettings({ window: [from, to], quiet: [to % 24, from] });
}
/** 會對外送東西的功能：只在這個時段做 */
export const outMods = () => MODULES.filter((m) => m.out).map((m) => m.id);
/** 示範時間現在的速度：第幾個、下面那一句 */
export function speedNow() {
  const v = desk.get().settings.speed || 30, i = Math.max(0, SPEEDS.findIndex((s) => s.v === v));
  return { i, note: `現在是 ${SPEEDS[i].text}：一件 10 分鐘的事，大約等 ${Math.round(600 / SPEEDS[i].v)} 秒。` };
}
export const pickSpeed = (v) => setSettings({ speed: v });
export const playText = (playing) => ({ state: playing ? "時間在走" : "時間暫停中", btn: playing ? "暫停" : "繼續" });

/** 自動執行下面那一句：接上 AI 之後、還沒有人接上 */
export const AUTO_LEAD = "安靜時段照樣不吵客人，你關掉的功能也不會動。「後台」裡客人的訂單（確認收款、出貨、取消），還是你自己按。";
export const NONE_LEAD = "還沒有 AI 接上。現在打開也不會動，接上了才照這裡的設定做。";
/** 最下面「清空」那一區：[標題, 說明] */
export const WIPE = {
  on: ["重新開始", "AI 正在做的也會停下來。客人的訂單在「後台」，不會動到"],
  off: ["還沒有 AI 接上", "你交代的事先排好等著，接上就開始做。客人的訂單在「後台」，那邊是真的"],
};
/** 對外發送的時段下面那一句：現在有幾件要送、最早幾點 */
export function outNote(now = clockNow()) {
  const outs = plan().slots.filter((x) => getModule(x.module)?.out).sort((a, b) => a.start - b.start), n = outs.length;
  if (!n) return "現在沒有要對外送的事在排。之後有的話，都會照這個時段。";
  return `現在排著 ${n} 件要對外送的事${isReal() ? "" : `，最早 ${clockAt(outs[0].start, now)} 送出`}。改了時段，${chiefName()}會馬上重排。`;      // 真的有 AI 在做：幾點送要看它什麼時候來，不猜
}

/** 自動執行下面那一句現在要寫哪一句；正式版最下面那一區的標題和說明 */
export const leadNow = () => (isDemo || linkedAis().length ? AUTO_LEAD : NONE_LEAD);
export const wipeNow = () => (linkedAis().length ? WIPE.on : WIPE.off);

/** 設定裡可以點進去的一列 */
const Go = (ic, title, note, go) => html`<button class="list-row cs-go" type="button" @click=${go}>${icon(ic)}<span class="col grow"><b class="t-title">${title}</b><span class="t-caption t-2">${note}</span></span>${icon("chev-r", "ic-sm chev")}</button>`;

export default function ConsoleSettingsScreen() {
  let bringBtn, chiefHost, autoBox, didHost, brainHost, stateEl, dayOn, dayNow, nowText, dayEl, noteEl, fromOut, toOut, fromBtns, toBtns, leadEl, wipeT, wipeS, clockState, clock, clockSay, playBtn, segEl, speedNote;
  let lastSpan = null;

  /* ---------------------------------------------------------------- 自動執行 */

  const autos = autoRows().map((x, i) => Toggle(x.title, x.say, (on) => flipAuto[x.id](on), i ? "" : "cs-master"));
  const kinds = ASKS.map((a) => AskRow(a));
  const GOES = { link: () => nav.push("link"), every: () => nav.tab("schedule", { view: "recur" }), projects: () => nav.push("projects"), modules: () => nav.push("modules", { tab: "skills" }), siri: () => nav.push("siri") };

  function drawAuto() {
    const { skills } = desk.get(), rows = autoRows();
    for (const k of kinds) k.sync(skills);
    autoBox.classList.toggle("pg-sky", rows[0].on);
    rows.forEach((x, i) => autos[i].set(x.on, x.text, x.lock));
    const did = didRows();
    paint(didHost, JSON.stringify(did.map((f) => [f.id, feedSig(f)])), () => (did.length ? html`<ol class="ov-feed">${did.map((f) => html`<li>${FeedRow(f)}</li>`)}</ol>` : html`<p class="t-body t-2">${SET.didNone}</p>`));
    const brain = brainRows();
    paint(brainHost, JSON.stringify([brain, pushSay()]), () => html`<div class="list">
      ${brain.map(([id, ic, title, text]) => Go(ic, title, text, GOES[id]))}
      ${pushSay() ? Go("bell", "手機通知", pushSay(), () => tapPush(() => nav.push("install"))) : null}
      ${offerApp() ? Go("phone", "裝到手機", "主畫面多一個 QBI bot 的圖示，點一下就打開", () => nav.push("install")) : null}
    </div>`);
  }

  const flipParts = (now) => { const [h, m] = clockText(now).split(":"); return [[h, "時"], [m, "分"]]; };

  /** 只跟時間有關的小地方：現在能不能發、現在的位置 */
  function tick() {
    const now = clockNow(), h = hourFacts(now);
    if (stateEl.dataset.ok !== String(h.ok)) {
      stateEl.dataset.ok = String(h.ok);
      stateEl.classList.toggle("is-run", h.ok);
      stateEl.textContent = h.state;
    }
    dayNow.style.left = `${h.at * 100}%`;
    dayNow.classList.toggle("is-late", h.at > 0.7);
    setText(nowText, h.now);
    if (!isDemo) return;                                    // 正式版沒有示範時間
    clock.set(flipParts(now));
    setText(clockSay, clockText(now));
    const { playing } = desk.get(), t = playText(playing);
    setText(clockState, t.state);
    if (playBtn.dataset.on !== String(playing)) {
      playBtn.dataset.on = String(playing);
      playBtn.replaceChildren(icon(playing ? "pause" : "play"), document.createTextNode(t.btn));
    }
  }

  /** 幫你派工的那一位：點了可以取名字（名字、長相有變才重畫） */
  function drawChief() {
    const [kick, go] = chiefSay();
    paint(chiefHost, JSON.stringify(crew.get().chief), () => html`<button class="cs-chief" type="button" @click=${() => ChiefSheet()}>
      ${ChiefFace({ size: "" })}
      <span class="col grow"><span class="t-caption">${kick}</span><b class="t-title">${chiefName()}</b></span>
      <span class="cs-chief-go">${go}${icon("chev-r", "ic-xs")}</span>
    </button>`);
  }

  function draw() {
    drawChief();
    drawAuto();
    const now = clockNow(), h = hourFacts(now), span = `${h.fromText}–${h.toText}`;
    if (span !== lastSpan) {
      if (lastSpan) bump(lastSpan.slice(0, 5) !== h.fromText ? fromOut : toOut);
      lastSpan = span;
      dayOn.style.left = `${(h.from / 24) * 100}%`;
      dayOn.style.width = `${((h.to - h.from) / 24) * 100}%`;
      dayEl.setAttribute("aria-label", h.say);
      fromOut.textContent = h.fromText;
      toOut.textContent = h.toText;
      fromBtns.forEach((b, i) => { b.disabled = !h.can.from[i]; });
      toBtns.forEach((b, i) => { b.disabled = !h.can.to[i]; });
    }
    setText(noteEl, outNote(now));

    if (!isDemo) {      // 接上 AI 之前、之後，寫的不一樣
      const [title, sub] = wipeNow();
      setText(leadEl, leadNow());
      setText(wipeT, title); setText(wipeS, sub);
      tick();
      return;
    }
    const { i, note } = speedNow();
    segEl.querySelector(".seg-thumb").style.setProperty("--i", String(i));
    [...segEl.querySelectorAll("button")].forEach((b, k) => { b.classList.toggle("is-on", k === i); b.setAttribute("aria-pressed", String(k === i)); });
    setText(speedNote, note);
    tick();
  }

  const drawBring = () => { bringBtn.hidden = !canBring(); };
  const Bring = () => html`<button class="btn btn-ghost btn-block" type="button" hidden=${!canBring()} ref=${(x) => { bringBtn = x; }} @click=${() => bring(drawBring)}>${icon("undo")}${SET.bring}</button>`;
  const Stepper = (label, which, keep) => html`<div class="cs-time">
    <span>${label}</span>
    <output aria-live="polite" ref=${(x) => { keep.out = x; }}></output>
    <div class="stepper" role="group" aria-label=${label}>
      <button type="button" aria-label="早一小時" ref=${(x) => { keep.btns[0] = x; }} @click=${() => stepHour(which, -1)}>${icon("minus")}</button>
      <button type="button" class="is-plus" aria-label="晚一小時" ref=${(x) => { keep.btns[1] = x; }} @click=${() => stepHour(which, 1)}>${icon("plus")}</button>
    </div>
  </div>`;
  const fromKeep = { btns: [] }, toKeep = { btns: [] };
  clock = FlipClock(flipParts(clockNow()), { size: 40 });

  const el = Screen({
    title: SET.title,
    back: true,
    pg: "cover",
    mast: "own",
    className: "cs",
    body: html`
      <header class="mast pg-cover grain cs-top">
        <h1 class="mast-t" data-title>${SET.title}</h1>
        <p class="mast-sub">${SET.sub}</p>
        <div ref=${(x) => { chiefHost = x; }}></div>
      </header>

      <section class="section part cs-autos" aria-label="自動執行">
        <div class="soft-box cs-auto" ref=${(x) => { autoBox = x; }}>${autos.map((x) => x.el)}</div>
        <p class="cs-lead" ref=${(x) => { leadEl = x; }}>${AUTO_LEAD}</p>
      </section>

      <section class="section part" aria-label=${SET.asks[0]}>
        ${SectionHead(SET.asks[0], { sub: SET.asks[1] })}
        <div class="list">${kinds.map((k) => k.el)}</div>
      </section>

      <section class="section part" aria-label=${SET.did}>
        ${SectionHead(SET.did)}
        <div ref=${(x) => { didHost = x; }}></div>
      </section>

      <section class="section part" aria-label=${SET.brain}>
        ${SectionHead(SET.brain)}
        <div ref=${(x) => { brainHost = x; }}></div>
      </section>

      <section class="section part" aria-label=${SET.hours[0]}>
        ${SectionHead(SET.hours[0], { sub: SET.hours[1] })}
        <div class="soft-box cs-hours">
          <div class="cs-times">
            ${Stepper(SET.from, "from", fromKeep)}
            ${Stepper(SET.to, "to", toKeep)}
          </div>
          <div class="cs-ruler">
            <div class="cs-day" role="img" ref=${(x) => { dayEl = x; }}>
              <i class="cs-day-on" ref=${(x) => { dayOn = x; }}><b>${SET.can}</b></i>
              <i class="cs-day-now" ref=${(x) => { dayNow = x; }}><b ref=${(x) => { nowText = x; }}></b></i>
            </div>
            <div class="cs-scale" aria-hidden="true">${[0, 6, 12, 18, 24].map((h) => html`<span style=${`left:${(h / 24) * 100}%`}>${h}</span>`)}</div>
          </div>
        </div>
        <p class="cs-lead"><b class="cx-tag" ref=${(x) => { stateEl = x; }}></b> ${SET.quiet}</p>
        <p class="cs-lead" ref=${(x) => { noteEl = x; }}></p>
        <div class="cs-who"><b>${SET.who}</b>${ScopeMonos(outMods())}</div>
      </section>

      <section class="section part" aria-label="顏色">
        ${SectionHead(SET.color[0], { sub: SET.color[1] })}
        ${ColorPicker({ choices: choicesOf("console"), value: colorOf("console"), label: SET.color[0], onPick: (id) => setColor("console", id) })}
      </section>

      ${isDemo ? html`<section class="section part" aria-label="示範">
        ${SectionHead(SET.demo[0], { sub: SET.demo[1] })}
        <div class="soft-box cs-demo-box">
          <div class="cs-demo">
            <span class="col g3"><span class="t-caption t-2" ref=${(x) => { clockState = x; }}></span>${clock.el}<span class="sr-only" ref=${(x) => { clockSay = x; }}></span></span>
            <button class="btn btn-soft" type="button" ref=${(x) => { playBtn = x; }} @click=${() => setPlaying(!desk.get().playing)}></button>
          </div>
          <div class="seg" role="group" aria-label="示範時間的速度" style="--n:3" ref=${(x) => { segEl = x; }}>
            <i class="seg-thumb" style="--n:3;--i:1"></i>
            ${SPEEDS.map((s) => html`<button type="button" @click=${() => pickSpeed(s.v)}>${s.name}</button>`)}
          </div>
          <p class="t-caption t-2" ref=${(x) => { speedNote = x; }}></p>
        </div>
        <button class="btn btn-soft btn-block" type="button" @click=${() => wipe(drawBring)}>${icon("refresh")}${SET.reset[0]}</button>
        <p class="t-caption t-2">${SET.reset[1]}</p>
        ${Bring()}
      </section>` : html`<section class="section part" aria-label="重新開始">
        <div class="section-head"><div class="col grow"><h2 class="t-h1" ref=${(x) => { wipeT = x; }}></h2><span class="t-caption t-2" ref=${(x) => { wipeS = x; }}></span></div></div>
        <button class="btn btn-soft btn-block" type="button" @click=${() => wipe(drawBring)}>${icon("refresh")}${SET.empty[0]}</button>
        <p class="t-caption t-2">${SET.empty[1]}</p>
        ${Bring()}
        <a class="btn btn-plain" href=${at(SET.law[1])} target="_blank" rel="noopener">${SET.law[0]}</a>
      </section>`}`,
  });
  fromOut = fromKeep.out; toOut = toKeep.out; fromBtns = fromKeep.btns; toBtns = toKeep.btns;

  draw();
  const offs = [crew.subscribe(() => draw()), onPush(() => draw())];      // 取好名字，畫面上的稱呼馬上換；手機通知開了、關了也是
  el.onDestroy = () => offs.forEach((x) => x());
  return follow(el, { onClock: tick }, draw);
}
