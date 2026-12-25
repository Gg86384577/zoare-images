// 調度台 — 排程：同一批事情的三種看法。最上面永遠寫現在最要緊的那個數字
//   輕重緩急：四格，右邊比較急、上面比較重要（「馬上做」跟最上面同一個顏色）。點一件事可以看細節或移到另一格
//   時間軸　：接下來哪一站幾點做、哪裡在等你、晚上幾點之後不對外發送；會來不及的排最上面，旁邊就是解法
//   固定排程：上面是每天自動做的（everyday.js），下面是每天、每週幾點固定做的，可以開關；新的到「交代」說一句就會排進來
// 資料變了只改有變的地方；位置變了的會「滑」過去，看得出是誰被往前排。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, md, mdw, sp, dur } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { bump, glint, flip, reduced } from "../core/motion.js";
import { FlipClock } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { desk, clockNow, plan, reschedule, getTask, bump as setLevel, retry, toggleModule, toggleRecurring, removeRecurring, restoreRecurring, isReal, viewCtx } from "../data/console.js";
import { matrix, nextWork, periodText, MIN, DAY } from "../data/dispatch.js";
import { stagesOf } from "../data/stages.js";
import { chiefName, botOf } from "../data/crew.js";
import { Faces, SimNote, viewOf, StateChip, StateTag, LevelBadge, follow, when, TASK_STATE, QUADRANTS, LEVEL, getModule, SayRow } from "./view.js";
import { ChiefFace } from "./botface.js";
import { TeamStrip, TeamLine, FaceOf, whoText } from "./team.js";
import { Seg, kick, keyed, dayTime, place, settled } from "./modules.js";
import { howLong } from "./inbox.js";
import { EverySection, everyRows } from "./everyday.js";

let view = 0;               // 0 輕重緩急｜1 時間軸｜2 固定排程（換分頁回來還在）
let usedParams = null;      // 別的畫面指定要看哪一種，只照做一次
let showOlder = false;      // 時間軸：更早做完的站有沒有展開
const VIEW_OF = { matrix: 0, timeline: 1, recur: 2 };

// 畫面上的字和規則，網頁和手機 app（native/brain/desk/schedule.js）用同一份：下面 export 的都是

export const VIEWS = [["matrix", "輕重緩急"], ["timeline", "時間軸"], ["recur", "固定排程"]];
/** 教你怎麼加固定排程的兩句範例（點了會帶到「交代」） */
export const RECUR_EXAMPLES = ["每天晚上 9 點對一下今天的匯款", "每週一早上 10 點整理上週的報表"];
/** 三種看法什麼都沒有的時候：{ title, text, go } */
export const EMPTY = {
  matrix: () => ({ title: "現在沒有事情在排", text: `到「交代」說一句，${chiefName()}就會分好輕重緩急排進來。`, go: "去交代一件事" }),
  timeline: () => ({ title: "現在沒有排任何事", text: `到「交代」說一句，${chiefName()}就會排進來。`, go: "去交代一件事" }),
  recur: () => ({ title: "還沒有固定排程", text: "到「交代」說一句「每天…」「每週二…」，就會排進來。", go: "去說一句試試" }),
};
const Empty = (e, go) => html`<div class="empty sc-empty">${ChiefFace()}<p class="t-title">${e.title}</p><p class="t-body">${e.text}</p>
        <button class="btn btn-soft" type="button" @click=${go}>${e.go}</button></div>`;

export default function ScheduleScreen({ params }) {
  if (params?.view in VIEW_OF && params !== usedParams) { usedParams = params; view = VIEW_OF[params.view]; }
  let host, cur;
  const timers = new Set();
  const ctx = {
    later(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); },
    go(i) { seg.querySelectorAll("button")[i].click(); },
    /** 大標裡的那個大數字和旁邊的說明；數字變了跳一下 */
    fact(n, word, text) {
      if (factN.textContent !== String(n)) { factN.textContent = String(n); if (factN.isConnected) bump(factN); }
      factW.textContent = word;
      factT.textContent = text;
    },
  };
  let factN, factW, factT;
  const fact = html`<div class="cx-fact"><h2><b class="fat" ref=${(x) => { factN = x; }}></b><span class="t-heading" ref=${(x) => { factW = x; }}></span></h2><p class="t-name" ref=${(x) => { factT = x; }}></p></div>`;
  const show = () => {
    cur = [MatrixView, TimelineView, RecurView][view](ctx);
    mount(host, cur.node);
    if (host.isConnected) kick(host);
  };
  const seg = Seg(VIEWS.map((x) => x[1]), view, (i) => { view = i; el.scrollEl.scrollTop = 0; show(); }, "排程的三種看法");
  const el = Screen({
    title: "排程",
    root: true,
    mast: fact,
    className: "sc-screen",
    left: Faces("schedule"),
    body: html`${SimNote()}<div class="section sticky-bar cc-segbar">${seg}</div><div class="cc-view" ref=${(x) => { host = x; }}></div>`,
  });
  show();
  el.onShow = () => kick(host);
  el.onDestroy = () => { for (const t of timers) clearTimeout(t); };
  return follow(el, { onClock: () => cur.tick?.() }, () => cur.sync());
}

const goTask = (id) => nav.push("task", { id });
export const dayWord = (t, now) => dayTime(t, now).split(" ")[0];

/* ------------------------------------------------------------------ 輕重緩急 */

export const Q = ["P1", "P2", "P3", "P4"];
const QID = { P1: "q1", P2: "q2", P3: "q3", P4: "q4" };
export const Q_NONE = { P1: "沒有要馬上做的事", P2: "沒有要排時間的事", P3: "沒有要快做的小事", P4: "沒有可以慢慢來的事" };
export const Q_MAX = 3;            // 一格最多先放 3 件，其他收進「+N」
/** 一格叫什麼：{ hint 馬上做, name 急・重要 } */
export const quadName = (lv) => ({ hint: LEVEL[lv].hint, name: QUADRANTS[QID[lv]].name });
const RANK = { waiting: 0, stuck: 1, running: 2, queued: 3 };

/** 四格各有哪些事（要你處理的排前面，再來看期限） */
export function quads() {
  const m = matrix(desk.get().tasks);
  return Object.fromEntries(Q.map((lv) => [lv, m[QID[lv]].map((t) => viewOf(t))
    .sort((a, b) => (RANK[a.state] ?? 9) - (RANK[b.state] ?? 9) || (a.due || Infinity) - (b.due || Infinity))]));
}

export const matrixSay = (total) => (total ? `手上一共 ${total} 件事，${chiefName()}照急不急、重不重要分成四格，先做右上角。` : "手上沒有事情在排。");
export const matrixFoot = () => `右邊比較急，上面比較重要。點一件事可以看細節，或移到另一格，${chiefName()}會照新的順序重排。`;
/** 會來不及、卡住的有幾件（一句話） */
export function warnSay(ws) {
  const late = ws.filter((w) => w.kind === "late").length, stuck = ws.length - late;
  return [late ? `${late} 件會來不及` : "", stuck ? `${stuck} 件卡住了` : ""].filter(Boolean).join("、");
}
/** 移到另一格：調度員照新的順序重排 */
export function putIn(id, lv) { setLevel(id, lv); toast(`移到「${LEVEL[lv].hint}」，${chiefName()}重新排好了`, { icon: "swap" }); }
export const MOVE_HINT = "位置跟外面四格一樣：右邊比較急，上面比較重要。";

/** 一件事＝一張小白卡，現在的狀態寫在小標上 */
function paintChip(n, v) {
  const st = TASK_STATE[v.state] || TASK_STATE.queued;
  const tag = n.querySelector("[data-state]");
  tag.className = `cx-tag ${st.cls}`;
  tag.textContent = st.label;
  n.querySelector("[data-title]").textContent = v.title;
}

function MatrixView(ctx) {
  let grid, jumpEl, wrapEl, noneEl;

  const QChip = (v) => {
    const n = html`<button class="cc-qchip" type="button" data-key=${v.id} @click=${() => openTask(v.id)}>
      <span class="cx-tag" data-state></span><b class="clamp-2" data-title></b></button>`;
    paintChip(n, v);
    return n;
  };
  const Quad = (lv) => {
    const { hint, name } = quadName(lv);
    return html`<section class="cc-quad is-${lv.toLowerCase()} ${lv === "P1" ? "pg-cover" : ""}" data-q=${lv} aria-label=${`${hint}：${name}`}>
      <header class="cc-quad-head">
        <span class="col"><h3>${hint}</h3><span class="t-micro">${name}</span></span>
        <b class="cc-quad-n fat" data-n>0</b>
      </header>
      <div class="cc-quad-list" data-list></div>
      <p class="t-micro cc-quad-none" data-none>${Q_NONE[lv]}</p>
      <button class="cc-quad-more" type="button" data-more hidden @click=${() => openQuad(lv)}></button>
    </section>`;
  };

  const node = html`
    <button class="sc-jump soft-box pg-alt" type="button" hidden ref=${(x) => { jumpEl = x; }} @click=${() => ctx.go(1)}><b class="t-title" data-text></b><span class="cx-go">看怎麼處理${icon("arrow-r", "ic-sm")}</span></button>
    <section class="section sc-mx" ref=${(x) => { wrapEl = x; }}>
      <div class="sc-quads" ref=${(x) => { grid = x; }}>${Q.map(Quad)}</div>
      <p class="t-caption sc-foot">${matrixFoot()}</p>
    </section>
    <section class="section" hidden ref=${(x) => { noneEl = x; }}>
      ${Empty(EMPTY.matrix(), () => nav.tab("give"))}
    </section>`;

  /** 把四格畫成現在的樣子。animate＝資料變了：換格的滑過去、數字跳一下 */
  function paint(animate) {
    const data = quads();
    const total = Q.reduce((n, lv) => n + data[lv].length, 0);
    const old = new Map([...grid.querySelectorAll(".cc-qchip")].map((n) => [n.dataset.key, n]));
    const landed = new Set();
    const run = () => {
      for (const lv of Q) {
        const quad = grid.querySelector(`[data-q="${lv}"]`);
        const listEl = quad.querySelector("[data-list]");
        const all = data[lv];
        const nodes = all.slice(0, Q_MAX).map((v) => {
          let n = old.get(v.id);
          if (n) { paintChip(settled(n), v); if (n.parentElement !== listEl) landed.add(quad); }
          else { n = QChip(v); if (animate) n.classList.add("fx-pop"); }
          return n;
        });
        place(listEl, nodes);
        const nEl = quad.querySelector("[data-n]");
        if (nEl.textContent !== String(all.length)) { nEl.textContent = String(all.length); if (animate) bump(nEl); }
        quad.querySelector("[data-none]").hidden = all.length > 0;
        const more = quad.querySelector("[data-more]");
        more.hidden = all.length <= Q_MAX;
        more.textContent = `+${all.length - Q_MAX} 件`;
        more.setAttribute("aria-label", `「${LEVEL[lv].hint}」還有 ${all.length - Q_MAX} 件，看全部`);
      }
    };
    if (animate) flip([...old.values()], run); else run();
    for (const quad of landed) { quad.classList.add("is-landing"); ctx.later(() => quad.classList.remove("is-landing"), 460); }

    ctx.fact(data.P1.length, "件要馬上做", matrixSay(total));
    const ws = plan().warnings;
    jumpEl.hidden = !ws.length;
    jumpEl.querySelector("[data-text]").textContent = warnSay(ws);
    wrapEl.hidden = !total;
    noneEl.hidden = total > 0;
  }

  /** 點一件事：看細節，或移到另一格 */
  function openTask(id) {
    const v = viewOf(id);
    if (!v) return;
    const move = (lv) => {
      s.close();
      if (lv === v.level) return;
      // 等面板收下去再搬，才看得到它滑到另一格
      ctx.later(() => putIn(id, lv), reduced() ? 0 : 280);
    };
    const s = openSheet({
      title: "這件事",
      body: html`
        <div class="col g4">
          <div class="row g4 wrap">${StateChip(v.state)}${LevelBadge(v.level)}<span class="t-caption">${v.etaText}</span></div>
          <p class="t-title">${v.title}</p>
          ${TeamStrip(v, { size: v.total > 5 ? "xs" : "sm" })}${TeamLine(v)}
          <p class="t-caption">${v.nowText}</p>
        </div>
        <button class="btn btn-dark btn-block" type="button" @click=${() => { s.close(); goTask(id); }}>看細節</button>
        <div class="field"><p class="field-label">移到另一格</p>
          <div class="cc-move">${Q.map((lv) => html`<button class="choice is-${lv.toLowerCase()} ${v.level === lv ? "is-on" : ""}" type="button" aria-pressed=${String(v.level === lv)} @click=${() => move(lv)}>
            <span class="t-name t-strong">${LEVEL[lv].hint}</span><span class="t-micro t-2">${v.level === lv ? "現在在這格" : QUADRANTS[QID[lv]].name}</span></button>`)}</div>
          <p class="field-hint">${MOVE_HINT}</p></div>`,
    });
  }

  /** 一格裡全部的事（「+N」點開） */
  function openQuad(lv) {
    const list = quads()[lv];
    const s = openSheet({
      title: `${LEVEL[lv].hint}・${list.length} 件`,
      body: html`<div class="list">${list.map((v) => html`<button class="list-row" type="button" @click=${() => { s.close(); ctx.later(() => openTask(v.id), reduced() ? 0 : 220); }}>
        <span class="col grow"><b class="t-name t-strong clamp-2">${v.title}</b>${v.etaText ? html`<span class="t-caption t-2">${v.etaText}</span>` : null}</span>
        ${StateChip(v.state)}${icon("chev-r", "chev")}</button>`)}</div>`,
    });
  }

  paint(false);
  return { node, sync: () => paint(true) };
}

/* ------------------------------------------------------------------ 時間軸 */

const DONE_SHOWN = 2;       // 做完的站先只放最近 2 站，其他收起來
export const TIMELINE = { fact: "站還要做", title: "接下來的安排", redo: "重新排程", now: "現在", ask: "要你同意", ok: "都來得及，也沒有卡住的事", clear: "沒有過期的，也沒有卡住的事" };
const atHour = (t, h) => new Date(t).setHours(h, 0, 0, 0);
const day0Of = (t) => atHour(t, 0);
export const pctOf = (x, now) => Math.round(Math.min(1, Math.max(0, (now - x.start) / Math.max(1, x.end - x.start))) * 100);
export const leftText = (end, now) => `還要 ${Math.max(1, Math.ceil((end - now) / MIN))} 分鐘`;
/** 真的有 AI 在做的：幾點好不知道，寫已經做了多久 */
export const spentText = (start, now) => (now - start < MIN ? "剛開始做" : sp(`已經做了${dur((now - start) / MIN)}`));
/** 左邊那一格寫什麼：[大字, 小字]。真的有 AI 在做的只寫知道的（幾點開始的、最早幾點），不然寫輪到了沒 */
export const timesOf = (r) => { const { start, end, turn } = r.sl; return !isReal() ? [hm(start), `到 ${hm(end)}`] : r.x.state === "run" ? [hm(start), "開始"] : start ? [hm(start), "以後"] : ["", turn ? "輪到了" : "接著做"]; };
/** 輪到了、還沒有人領的：等誰（示範的時候沒有這一句） */
export const waitsFor = (r, now) => (isReal() && r.sl.turn && !r.sl.start ? viewCtx(now).ready(r.t, r.x, now) : "");
export const HOLD = {
  wait: { tag: "等你", cls: "is-need" },
  stuck: { tag: "卡住", cls: "is-stuck" },
  off: { tag: "關著", cls: "" },
  soon: { tag: "解決中", cls: "" },      // 卡住了，別的 bot 正要來解決：不用等你
};

/** 把排程結果整理成時間軸要畫的東西：做完的、正在做的、停住的（等你／卡住／功能關著）、排好時間的 */
export function railModel() {
  const s = desk.get();
  const now = clockNow();
  const p = plan();
  const [from, to] = s.settings.window;
  const h = new Date(now).getHours();
  // 最近的一段安靜時段（不對外發送）：晚上 to 點到隔天早上 from 點
  const qStart = h < from ? atHour(now - DAY, to) : atHour(now, to);
  const qEnd = h < from ? atHour(now, from) : atHour(now + DAY, from);
  const tasks = new Map(s.tasks.map((t) => [t.id, t]));
  const done = [];
  for (const t of s.tasks) {
    if (t.state === "draft" || t.state === "cancelled") continue;
    for (const x of t.steps) if (x.state === "done" && x.end >= day0Of(now) && x.end <= now) done.push({ t, x });
  }
  done.sort((a, b) => a.x.end - b.x.end);
  const run = [], hold = [], todo = [];
  const stopped = new Set();      // 前面有一站停住的事：後面的站先不畫（寫成「後面還有 N 站」）
  for (const sl of p.slots) {
    const t = tasks.get(sl.taskId);
    const x = t?.steps.find((y) => y.id === sl.stepId);
    if (!x || stopped.has(t.id)) continue;
    const why = x.state === "wait" ? "wait" : x.state === "stuck" ? (x.soon ? "soon" : "stuck") : s.modulesOn[x.module] === false ? "off" : "";
    if (x.state === "run") run.push({ t, x, sl });
    else if (why) { stopped.add(t.id); hold.push({ t, x, sl, why, rest: t.steps.length - t.steps.indexOf(x) - 1 }); }
    else todo.push({ t, x, sl });
  }
  run.sort((a, b) => a.sl.end - b.sl.end || a.sl.start - b.sl.start);
  hold.sort((a, b) => Object.keys(HOLD).indexOf(a.why) - Object.keys(HOLD).indexOf(b.why));
  todo.sort((a, b) => a.sl.start - b.sl.start || Number(!!b.sl.turn) - Number(!!a.sl.turn));      // 沒有時間的（真的有 AI 在做）：輪到的在前面
  const last = Math.max(0, ...run.map((r) => r.sl.end), ...todo.map((r) => r.sl.end));
  return { now, from, to, qStart, qEnd, quietNow: now >= qStart, done, run, hold, todo, last, left: p.slots.length, warnings: p.warnings };
}

/** 停住的那一站：為什麼停、後面還有幾站在等 */
export const holdSay = (r) => ({
  why: r.why === "wait" ? `等你同意：${r.x.gate?.text || r.x.text}` : r.why === "stuck" ? r.x.why || "需要你看一下" : r.why === "soon" ? `${r.x.why ? `${r.x.why}。` : ""}${isReal() ? "等別的 AI 來接手" : "等有空的 bot 來一起解決"}` : `「${getModule(r.x.module)?.name}」關著，打開才會做`,
  rest: r.rest ? `後面還有 ${r.rest} 站在等` : "",
});
/** 晚上不對外發送的那一段 */
export const quietSay = (m) => ({
  title: m.quietNow ? "現在對外發送暫停" : `${hm(m.qStart)} 之後對外發送暫停`,
  text: `發文、群發、寄件通知等到${dayWord(m.qEnd, m.now)} ${hm(m.qEnd)} 才送，不會半夜吵到客人；不對外的事照常做。`,
});
export const olderSay = (n, open) => (open ? "收起更早的" : `今天更早還做完 ${n} 站`);

/** 時間軸從上到下有哪些列（每一列有自己的 key；sig 沒變就不用重畫）。kind＝older｜done｜now｜quiet｜run｜hold｜todo｜mark｜none */
export function railRows(m, open = false) {
  const out = [], add = (kind, key, sig, more = {}) => out.push({ kind, key, sig: String(sig), ...more });
  const older = Math.max(0, m.done.length - DONE_SHOWN);
  if (older) add("older", "older", `${older}${open}`, { n: older });
  for (const d of open ? m.done : m.done.slice(-DONE_SHOWN)) add("done", `d:${d.t.id}:${d.x.id}`, d.x.end, { r: d });
  add("now", "now", "now");
  let band = m.quietNow, resumed = false, lastDay = day0Of(m.now);
  if (band) add("quiet", "quiet", `now${m.qEnd}`);
  for (const r of m.run) add("run", `s:${r.t.id}:${r.x.id}`, `run${r.sl.start}${r.sl.end}`, { r });
  for (const r of m.hold) add("hold", `s:${r.t.id}:${r.x.id}`, `${r.why}${r.rest}${r.x.why || ""}`, { r });
  for (const r of m.todo) {
    const st = r.sl.start;
    if (!st) { add("todo", `s:${r.t.id}:${r.x.id}`, `todo${!!r.sl.turn}${!!r.sl.needsYou}${waitsFor(r, m.now)}`, { r }); continue; }      // 不知道幾點的：排在知道的前面
    if (!band && st >= m.qStart) { band = true; add("quiet", "quiet", `later${m.qEnd}`); }
    if (band && !resumed && st >= m.qEnd) { resumed = true; add("mark", "resume", m.qEnd, { text: `${dayWord(m.qEnd, m.now)} ${hm(m.qEnd)}・恢復對外發送` }); }
    else if (day0Of(st) !== lastDay) add("mark", `day:${day0Of(st)}`, dayWord(st, m.now), { text: `${dayWord(st, m.now)} ${mdw(st)}` });
    lastDay = day0Of(st);
    add("todo", `s:${r.t.id}:${r.x.id}`, `todo${st}${r.sl.end}${!!r.sl.needsYou}`, { r });
  }
  if (!band) add("quiet", "quiet", `later${m.qEnd}`);
  if (!m.run.length && !m.hold.length && !m.todo.length) add("none", "none", "none");
  return out;
}

/** 卡在哪：有一站出問題，還是要用的功能關著 */
function jamOf(t) {
  const on = desk.get().modulesOn;
  return { stuck: t.steps.find((x) => x.state === "stuck"), off: t.steps.find((x) => x.state !== "done" && on[x.module] === false) };
}
/** 會來不及、卡住的提醒：{ task, tag, why 出了什麼事, at 哪一站, state 那個 bot 現在的樣子, fix 可以怎麼解 } */
export function warnOf(w) {
  const t = getTask(w.taskId), { stuck, off } = jamOf(t), late = w.kind === "late", at = stuck || off || t.steps.find((x) => x.state !== "done");
  let fix = null;
  if (!late && stuck) fix = { label: "再試一次", icon: "refresh", run: () => retry(t.id, stuck.id), said: "再試一次了" };
  else if (!late && off) { const mod = getModule(off.module); fix = { label: `打開「${mod.name}」`, icon: "play", run: () => toggleModule(mod.id), said: `「${mod.name}」打開了` }; }
  else if (late && t.steps.some((x) => x.state === "wait")) fix = { label: "去同意", icon: "check", go: true };
  else if (late && t.priority?.level !== "P1") fix = { label: "排到最前面", icon: "bolt", run: () => setLevel(t.id, "P1"), said: "排到最前面了" };
  return { task: t, tag: late ? (isReal() ? "過期了" : "來不及") : "卡住了", why: !late && !stuck && off ? `「${getModule(off.module).name}」關著，這件事走不下去` : w.text, at, state: off && !stuck ? "off" : at?.state, fix };
}
/** 按下解法（「去同意」是帶他過去，不在這裡） */
export function applyFix(id, fix) {
  fix.run();
  const v = viewOf(id);
  toast(`${fix.said}，${v?.etaText && !isReal() ? `這件事${v.etaText}做完` : "重新排好了"}`, { icon: fix.icon });
}

/** 今天的時間條：每一段的位置都是「一整天的百分之幾」。k＝done｜run｜""（排好了） */
export function dayBar(m) {
  const d0 = day0Of(m.now), at = (t) => Math.min(100, Math.max(0, ((t - d0) / DAY) * 100)), part = (a, b, k) => ({ l: at(a), w: Math.max(1.6, at(b) - at(a)), k });
  const today = (list) => list.filter((r) => r.sl.start < d0 + DAY), from = at(atHour(m.now, m.from)), to = at(atHour(m.now, m.to));
  return {
    title: `今天 ${mdw(m.now)}`, sub: `${hm(atHour(m.now, m.from))}–${hm(atHour(m.now, m.to))} 可以對外發送`,
    say: `今天的時間條：現在 ${hm(m.now)}，${m.to} 點到隔天 ${m.from} 點不對外發送`, now: at(m.now), quiet: [{ l: 0, w: from }, { l: to, w: 100 - to }],
    parts: [...m.done.map((d) => part(d.x.start || d.x.end, d.x.end, "done")), ...today(m.run).map((r) => part(r.sl.start, r.sl.end || m.now, "run")), ...(isReal() ? [] : today(m.todo).map((r) => part(r.sl.start, r.sl.end, "")))],
  };
}
/** 時間條的顏色說明。真的有 AI 在做的沒有「排好了」那一段：幾點做要看它們什麼時候來 */
export const dayKeys = () => [["done", "做完了"], ["run", "正在做"], ...(isReal() ? [] : [["", "排好了"]]), ["quiet", "不對外發送"]];
/** 大標下面那一句：什麼時候全部做完、有幾件在等他 */
export function lastSay(m) {
  const n = m.hold.filter((r) => r.why !== "soon").length, waits = n ? `有 ${n} 件停著等你，處理了才會動。` : "";
  if (isReal() && m.run.length + m.todo.length + (m.hold.length - n)) return `AI 來領就開始做，急的先給。${waits}`;      // 幾點好要看它們：不猜
  return m.last ? `照現在的排法，最後一站 ${dayTime(m.last, m.now)} 做完。同一個功能一次只做一件，急的先排。${waits}` : waits || "現在沒有排任何事。";
}
/** 重新排程：重算一次，說全部幾點前做完 */
export function redo() {
  const p = reschedule(), last = Math.max(0, ...Object.values(p.eta));
  if (isReal()) { toast(p.slots.length ? "重新排好了，急的先給 AI 領" : "重新排好了，現在沒有事情在排", { icon: "refresh" }); return; }
  toast(last ? `重新排好了，全部 ${dayTime(last)} 前做完` : "重新排好了，現在沒有事情在排", { icon: "refresh" });
}

function TimelineView(ctx) {
  let railEl, warnEl, dayEl, btn;
  let busy = false, lastClock = "", fresh = true;

  const parts = (t) => { const [h, mi] = hm(t).split(":"); return [[h, "時"], [mi, "分"]]; };
  const clock = FlipClock(parts(clockNow()), { size: 22 });      // 「現在」那一列的翻頁鐘

  /* ---------- 時刻表上的每一種列 ---------- */

  /** 一列：左邊時間、中間誰在做、右邊做什麼＋是哪一件事 */
  const Line = (r, left, extra, cls = "") => html`<li class="sc-row ${cls}"><button class="sc-line" type="button" @click=${() => goTask(r.t.id)}>
    <span class="sc-time">${left}</span>
    ${FaceOf(r.x, { state: r.why === "off" ? "off" : r.x.state, size: "sm" })}
    <span class="sc-what"><b>${r.x.text}</b><span class="clamp-1">${whoText(r.x)}・${r.t.title}</span>${extra}</span>
  </button></li>`;
  const Times = (r) => { const [at, small] = timesOf(r); return at ? html`<b class="num">${at}</b><span>${small}</span>` : html`<b>${small}</b>`; };

  const TodoRow = (r, now) => { const wait = waitsFor(r, now); return Line(r, Times(r), html`${wait ? html`<span class="sc-why">${wait}</span>` : null}${r.sl.needsYou ? html`<span class="cc-gate">${TIMELINE.ask}</span>` : null}`); };

  const RunRow = (r, now) => Line(r, Times(r), isReal() ? html`<span class="sc-run"><b data-spent=${r.sl.start}>${spentText(r.sl.start, now)}</b></span>` : html`<span class="sc-run"><span class="progress is-live cc-row-bar" style=${`--v:${pctOf(r.sl, now)}`} data-start=${r.sl.start} data-end=${r.sl.end}><i></i></span><b data-left>${leftText(r.sl.end, now)}</b></span>`, "is-run");

  const HoldRow = (r) => {
    const hd = HOLD[r.why], { why, rest } = holdSay(r);
    return Line(r, StateTag(hd.cls, hd.tag), html`<span class="sc-why">${why}</span>${rest ? html`<span>${rest}</span>` : null}`, `is-hold is-${r.why}`);
  };

  const DoneRow = (d) => html`<li class="sc-row is-done"><button class="sc-line" type="button" @click=${() => goTask(d.t.id)}>
    <span class="sc-time"><b class="num">${hm(d.x.end)}</b></span>
    <span class="sc-what"><b class="clamp-1">${whoText(d.x)}做完了</b><span class="clamp-1">${d.t.title}</span></span>
    ${StateTag("is-done", "完成")}</button></li>`;

  const OlderRow = (n) => html`<li class="sc-older">
    <button class="btn btn-plain" type="button" aria-expanded=${String(showOlder)} @click=${() => { showOlder = !showOlder; paint(false); }}>
      ${olderSay(n, showOlder)}${icon(showOlder ? "chev-u" : "chev-d", "ic-xs")}</button>
  </li>`;

  const NowRow = (m) => html`<li class="sc-now"><b class="t-title">${TIMELINE.now}</b><span class="sr-only" data-clock>${hm(m.now)}</span>${clock.el}<i aria-hidden="true"></i></li>`;

  const QuietRow = (m) => {
    const { title, text } = quietSay(m);
    return html`<li class="sc-quiet"><div class="soft-box">
      <span class="sc-time"><b class="num">${hm(m.qStart)}</b><span>到 ${hm(m.qEnd)}</span></span>
      <span class="col g1">
        <b class="t-name t-strong">${title}</b>
        <span class="t-caption">${text}</span>
      </span></div></li>`;
  };
  const MarkRow = (text) => html`<li class="sc-mark"><b class="t-title">${text}</b></li>`;
  const NoneRow = () => html`<li>${Empty(EMPTY.timeline(), () => nav.tab("give"))}</li>`;

  /** 一列資料 → 畫面 */
  const RowOf = (it, m) => ({ older: () => OlderRow(it.n), done: () => DoneRow(it.r), now: () => NowRow(m), quiet: () => QuietRow(m), run: () => RunRow(it.r, m.now), hold: () => HoldRow(it.r), todo: () => TodoRow(it.r, m.now), mark: () => MarkRow(it.text), none: NoneRow })[it.kind]();

  /* ---------- 最上面：會來不及、卡住的，旁邊放解法 ---------- */

  function WarnCard(w, first) {
    const { task: t, tag, why, at, state, fix } = warnOf(w);
    const apply = () => { if (fix.go) { goTask(t.id); return; } applyFix(t.id, fix); glint(dayEl.querySelector(".cc-glint")); };
    return html`<article class="sc-warn soft-box pg-alt">
      <div class="sc-warn-top">${at ? FaceOf(at, { state, size: "" }) : null}
        <div class="col grow g1">${StateTag("is-stuck", tag)}
          <h3 class="t-title">${t.title}</h3><p class="t-name">${why}</p></div></div>
      <div class="sc-warn-acts">
        ${fix ? html`<button class="btn ${first ? "btn-dark" : "btn-soft"}" type="button" @click=${apply}>${fix.label}</button>` : null}
        <button class="btn btn-soft" type="button" @click=${() => goTask(t.id)}>看細節</button>
      </div>
    </article>`;
  }

  /* ---------- 今天的時間條：做完的、排好的、現在在哪、哪一段不對外發送 ---------- */

  function DayBar(m) {
    const d = dayBar(m), pos = (x) => `--l:${x.l ? x.l.toFixed(2) : 0};--w:${x.w.toFixed(2)}`;
    return html`
      <span class="cc-glint" aria-hidden="true"></span>
      ${SectionHead(d.title, { sub: d.sub })}
      <div class="cc-daybar" role="img" aria-label=${d.say}>
        ${d.quiet.map((x) => html`<i class="cc-dq" style=${pos(x)}></i>`)}
        ${d.parts.map((x) => html`<i class=${`cc-ds${x.k ? ` is-${x.k}` : ""}`} style=${pos(x)}></i>`)}
        <i class="cc-dnow" style=${`--l:${d.now.toFixed(2)}`} data-cursor></i>
      </div>
      <div class="cc-dayticks" aria-hidden="true">${[0, 6, 12, 18, 24].map((h) => html`<span style=${`--l:${(h / 24) * 100}`}>${h}</span>`)}</div>
      <p class="cc-legend">${dayKeys().map(([k, label]) => html`<span><i class=${`cc-key${k ? ` is-${k}` : ""}`}></i>${label}</span>`)}</p>`;
  }

  const node = html`
    <div class="sc-warns" ref=${(x) => { warnEl = x; }}></div>
    <section class="section part cc-day" ref=${(x) => { dayEl = x; }}></section>
    <section class="section part sc-table">
      <div class="section-head"><h2 class="t-h1">${TIMELINE.title}</h2>
        <button class="btn btn-soft" type="button" ref=${(x) => { btn = x; }} @click=${resched}>${icon("refresh")}${TIMELINE.redo}</button></div>
      <ol class="sc-rail" ref=${(x) => { railEl = x; }}></ol>
    </section>`;

  /** 畫成現在的樣子。animate＝資料變了：順序變的滑過去、數字跳一下 */
  function paint(animate) {
    const m = railModel();
    lastClock = hm(m.now);
    ctx.fact(m.left, TIMELINE.fact, lastSay(m));
    clock.set(parts(m.now));
    const said = railEl.querySelector("[data-clock]");
    if (said) said.textContent = lastClock;
    mount(dayEl, DayBar(m));
    keyed(warnEl, m.warnings.length ? m.warnings : [null], {
      key: (w) => (w ? `${w.taskId}:${w.kind}` : "ok"),
      sig: (w) => (w ? `${w.text}${warnOf(w).fix?.label}` : "ok"),
      render: (w) => (w ? WarnCard(w, w === m.warnings[0]) : html`<p class="sc-ok soft-box">${icon("check", "ic-sm")}${isReal() ? TIMELINE.clear : TIMELINE.ok}</p>`),
      animate,
    });
    if (busy) return;
    let i = 0;
    keyed(railEl, railRows(m, showOlder), {
      key: (it) => it.key,
      sig: (it) => it.sig,
      render: (it) => { const n = RowOf(it, m); if (fresh) { n.classList.add("fx-rise"); n.style.setProperty("--i", String(Math.min(i++, 10))); } return n; },
      animate,
    });
    fresh = false;
  }

  /** 重新排程：先放骨架（正在重算），算好再一列一列排回來 */
  function resched() {
    if (busy) return;
    busy = true;
    btn.disabled = true;
    btn.querySelector(".ic").classList.add("is-spinning");
    mount(railEl, [0, 1, 2, 3].map(() => html`<li class="sc-row is-skel" aria-hidden="true"><span class="skeleton"></span><span class="skeleton"></span></li>`));
    ctx.later(() => {
      busy = false;
      fresh = true;
      btn.disabled = false;
      btn.querySelector(".ic").classList.remove("is-spinning");
      mount(railEl, null);
      redo();                 // 資料層重算一次 → 畫面會跟著重畫
      glint(dayEl.querySelector(".cc-glint"));
    }, reduced() ? 120 : 700);
  }

  /** 時間在走：時鐘、進度條、時間條上的游標跟著動；換了一分鐘就把整條時間軸對一次 */
  function tick() {
    const now = clockNow();
    if (hm(now) !== lastClock) paint(false);
    for (const bar of railEl.querySelectorAll(".cc-row-bar")) {
      const end = Number(bar.dataset.end);
      bar.style.setProperty("--v", String(pctOf({ start: Number(bar.dataset.start), end }, now)));
      bar.parentElement.querySelector("[data-left]").textContent = leftText(end, now);
    }
    for (const b of railEl.querySelectorAll("[data-spent]")) b.textContent = spentText(Number(b.dataset.spent), now);
  }

  paint(false);
  return { node, sync: () => paint(true), tick };
}

/* ------------------------------------------------------------------ 固定排程 */

export const RECUR = {
  fact: "件事會自己做", next: "下一個自動開工", title: "每週的固定班表", sub: "時間到自己開工，不用每天交代", more: "要加新的", moreSub: "到「交代」說「每天…」「每週…」就會排進來",
  none: "現在沒有打開的班表。打開下面任何一個，時間到就會自動做。", edit: "想改時間或內容：到「交代」重新說一次，再回來把舊的刪掉。", again: "去「交代」重說一次", drop: "刪除這個固定排程",
};
export const recurSay = () => `時間到，${chiefName()}就派 bot 開工。`;
/** 真的會開工的下一次。skip＝說了「這禮拜不要發文」這種，中間那幾次先跳過 */
const nextOf = (r) => nextWork(r, desk.get().skills);
const many = (r) => r.rule?.kind === "often";       // 一天好幾次的，排在「每天自動做」那一區
/** 打開的在前面，馬上要做的最前面 */
export const sortedRecur = () => desk.get().recurring.filter((r) => !many(r)).map((r) => [r, nextOf(r).at]).sort(([a, x], [b, y]) => Number(!a.on) - Number(!b.on) || x - y).map(([r]) => r);
const dayPart = (r) => r.cron.replace(r.rule?.at || "", "").trim() || "固定";
/** 一週七格：會做的那幾天是黑的；每個月一次的沒有星期，直接寫哪一天（wide） */
export function weekOf(r) {
  const on = (d) => r.rule?.kind === "daily" || (r.rule?.kind === "weekly" && (r.rule.days || [1]).includes(d));
  return r.rule?.kind === "monthly" ? { wide: dayPart(r), days: [] } : { wide: "", days: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ d: "日一二三四五六"[d], on: on(d) })) };
}
/** 時間到會出動的 bot：跟案子一樣一段一段的（同一段的同時做） */
export function crewSteps(r) {
  const steps = r.modules.map((module) => ({ module }));
  return stagesOf(steps).flatMap((stage, k) => stage.map((i) => ({ id: `${r.id}-${i}`, module: r.modules[i], state: "todo", stage: k })));
}
const crewLine = (r) => { const n = new Set(r.modules.map((id) => botOf(id)?.id)).size; return n > 1 ? `時間到，這 ${n} 個 bot 自己開工` : "時間到，這個 bot 自己開工"; };
/** 下一次是什麼時候。幾個小時內就到的，多寫一句「幾分鐘後」；再久的只寫哪一天幾點 */
export function nextLine(r) {
  if (!r.on) return r.over ? "說好的日子到了，已經做完。要再做就打開" : r.halted ? "先停著，說「可以繼續了」就恢復" : "關掉了，時間到也不會做";
  const { at, skip, off } = nextOf(r), left = when(at);
  return `${skip ? `${skip.then}，先跳過・` : ""}${sp(`下一次${dayTime(at)}`)}${off ? `・${off.how === "hold" ? "到時先留著" : off.ban.then}` : /後$/.test(left) ? `・${left}` : ""}${r.rule?.until ? `・到 ${md(r.rule.until - 1)} 為止` : ""}`;
}
/** 最上面那一張：下一個自動開工的是誰、哪一天幾點、還有多久。都關著就是 null */
export function nextUp() {
  const r = sortedRecur().find((x) => x.on);
  if (!r) return null;
  const soon = nextOf(r).at, [day, at] = dayTime(soon).split(" ");
  return { r, day, at, left: `還有 ${howLong(soon - clockNow())}`, who: `${[...new Set(r.modules)].map(whoText).join("、")}。${crewLine(r)}。` };
}
/** 一條固定排程的細節：[是什麼, 內容]；「誰來做」畫成一排 bot，不寫字 */
export function recurFacts(r) {
  const { at, skip, off } = nextOf(r);
  return [["你說的", `「${r.text}」`], ["什麼時候", r.cron], ["誰來做", ""], ["下一次", r.on ? dayTime(at) : "關掉了"],
    ...(r.on && skip ? [["先跳過", `你說${periodText(skip)}${skip.then}`]] : []),
    ...(r.on && off ? [[off.how === "hold" ? "先留著" : "少做一樣", `你說${periodText(off.ban)}${off.ban.then}${off.how === "hold" ? "，過了再做" : "，其他照做"}`]] : []),
    ["上一次", r.last ? dayTime(r.last) : "還沒做過"]];
}
/** 會自己做的一共幾件（每天自動做的＋班表上打開的） */
export const recurCount = () => everyRows().filter((x) => x.on).length + desk.get().recurring.filter((r) => !many(r) && r.on).length;
/** 開關：回傳現在是不是開著 */
export function flipRecur(id) {
  toggleRecurring(id);
  const r = desk.get().recurring.find((x) => x.id === id);
  if (r) toast(r.on ? `打開了，${r.cron}自動做` : "先關掉，時間到也不會做", { icon: r.on ? "play" : "pause" });
  return !!r?.on;
}
/** 刪掉（可以復原） */
export function dropRecur(id) {
  const gone = removeRecurring(id);
  if (gone) toast("刪掉了，之後不會自動做", { icon: "trash", action: "復原", onAction: () => { restoreRecurring(gone); toast("復原了，時間到照樣自動做", { icon: "undo" }); } });
}

function RecurView(ctx) {
  let listEl, nextEl, noneEl, hintEl, planEl;
  const every = EverySection();
  const say = (text) => nav.tab("give", { prefill: text });
  const sigOf = (r) => JSON.stringify([r.title, r.cron, r.modules, r.next]);
  /** 時間到會出動的 bot：排成跟案子一樣的一排（框在一起的同時做） */
  const Crew = (r, max = 6) => TeamStrip({ steps: crewSteps(r) }, { ready: true, name: "bot", max });
  const Week = (r) => {
    const w = weekOf(r);
    return html`<span class="sc-week" role="img" aria-label=${r.cron}>${w.wide ? html`<i class="is-on is-wide">${w.wide}</i>` : w.days.map((d) => html`<i class=${d.on ? "is-on" : ""}>${d.d}</i>`)}</span>`;
  };
  const Faces = (r, max = 3) => { const ids = [...new Set(r.modules)]; return html`<span class="cx-faces" aria-hidden="true">${ids.slice(0, max).map((id) => FaceOf(id, { state: "idle", size: "sm" }))}${ids.length > max ? html`<b class="t-micro">+${ids.length - max}</b>` : null}</span>`; };

  const Row = (r) => html`<article class="sc-rc">
    <button class="sc-rc-main cc-rc-main" type="button" @click=${() => openRecur(r.id)}>
      <span class="sc-rc-top"><b class="num">${r.rule?.at || ""}</b><span class="col"><b class="t-title clamp-2 sc-rc-name">${r.title}</b><span class="t-caption" data-next>${nextLine(r)}</span></span></span>
      <span class="sc-rc-days">${Week(r)}${Faces(r)}</span>
    </button>
    <label class="switch"><input type="checkbox" checked=${!!r.on} aria-label=${`「${r.title}」要自動做`} @change=${() => flipRecur(r.id)}><i></i></label>
  </article>`;

  /** 最上面那一頁：下一個自動開工的是誰、還有多久 */
  function NextCard() {
    const n = nextUp();
    if (!n) return html`<p class="t-name">${RECUR.none}</p>`;
    return html`
      <span class="t-caption t-2">${RECUR.next}</span>
      <p class="sc-next-at">${n.day}<b class="fat">${n.at}</b>${n.left}</p>
      <h3 class="t-title clamp-2">${n.r.title}</h3>
      <p class="sc-next-who">${Faces(n.r)}<span>${n.who}</span></p>`;
  }

  const node = html`
    ${every.node}
    <section class="soft-box sc-next" ref=${(x) => { nextEl = x; }}></section>
    <section class="section part" ref=${(x) => { planEl = x; }}>
      ${SectionHead(RECUR.title, { sub: RECUR.sub })}
      <div class="sc-rcs" ref=${(x) => { listEl = x; }}></div>
    </section>
    <section class="section" hidden ref=${(x) => { noneEl = x; }}>
      ${Empty(EMPTY.recur(), () => say(RECUR_EXAMPLES[0]))}
    </section>
    <section class="section part" ref=${(x) => { hintEl = x; }}>
      ${SectionHead(RECUR.more, { sub: RECUR.moreSub })}
      <div class="cx-says">${RECUR_EXAMPLES.map((t) => SayRow(t, () => say(t)))}</div>
    </section>`;

  function paint(animate) {
    const list = sortedRecur();
    keyed(listEl, list, { key: (r) => r.id, sig: sigOf, render: Row, animate });
    for (const r of list) {
      const card = listEl.querySelector(`[data-key="${r.id}"]`);
      card.classList.toggle("is-off", !r.on);
      card.querySelector("[data-next]").textContent = nextLine(r);
      const sw = card.querySelector("input");
      if (sw.checked !== !!r.on) sw.checked = !!r.on;
    }
    every.sync(animate);
    mount(nextEl, NextCard());
    ctx.fact(recurCount(), RECUR.fact, recurSay());
    noneEl.hidden = list.length > 0;
    nextEl.hidden = planEl.hidden = !list.length;
    hintEl.hidden = !list.length;
  }

  /** 點一條：當時怎麼說的、上一次／下一次、刪除 */
  function openRecur(id) {
    const r = desk.get().recurring.find((x) => x.id === id);
    if (!r) return;
    const s = openSheet({
      title: r.title,
      body: html`
        <dl class="cc-kv">${recurFacts(r).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v || Crew(r)}</dd></div>`)}</dl>
        <p class="t-caption">${RECUR.edit}</p>
        <button class="btn btn-dark btn-block" type="button" @click=${() => { s.close(); say(r.text); }}>${RECUR.again}</button>
        <button class="btn btn-plain cc-danger" type="button" @click=${() => { s.close(); dropRecur(id); }}>${icon("trash")}${RECUR.drop}</button>`,
    });
  }

  paint(false);
  return { node, sync: () => paint(true), tick: () => { if (hm(clockNow()) !== tickAt) { tickAt = hm(clockNow()); paint(false); } } };
}
let tickAt = "";
