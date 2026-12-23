// 調度台 — 排程：同一批事情的三種看法。最上面的大標永遠寫現在最要緊的那個數字
//   輕重緩急：一張印好的四格表（馬上做是黑的那格），點一件事可以看細節或移到另一格
//   時間軸　：一張時刻表——哪一站幾點做、哪裡在等你、晚上幾點之後不對外發送；會來不及的排最上面，旁邊就是解法
//   固定排程：週計畫，每天、每週固定會做的事，可以開關；新的到「交代」說一句就會排進來
// 資料變了只改有變的地方；位置變了的會「滑」過去，看得出是誰被往前排。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, mdw } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { bump, glint, flip, reduced } from "../core/motion.js";
import { Stamp, FlipClock } from "../core/print.js";
import { desk, clockNow, plan, reschedule, getTask, bump as setLevel, retry, toggleModule, toggleRecurring, removeRecurring } from "../data/console.js";
import { matrix, MIN, DAY } from "../data/dispatch.js";
import { stagesOf } from "../data/stages.js";
import { chiefName, botOf } from "../data/crew.js";
import { Faces, SimNote, viewOf, StateChip, LevelBadge, follow, when, TASK_STATE, QUADRANTS, LEVEL, getModule } from "./view.js";
import { ChiefFace } from "./botface.js";
import { TeamStrip, TeamLine, FaceOf, whoText } from "./team.js";
import { Seg, kick, keyed, dayTime, place, settled } from "./modules.js";
import { howLong } from "./inbox.js";

let view = 0;               // 0 輕重緩急｜1 時間軸｜2 固定排程（換分頁回來還在）
let usedParams = null;      // 別的畫面指定要看哪一種，只照做一次
let showOlder = false;      // 時間軸：更早做完的站有沒有展開
const VIEW_OF = { matrix: 0, timeline: 1, recur: 2 };

/** 教你怎麼加固定排程的兩句範例（點了會帶到「交代」） */
const RECUR_EXAMPLES = ["每天晚上 9 點對一下今天的匯款", "每週一早上 10 點整理上週的報表"];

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
  const fact = html`<div class="sc-fact"><h2><b class="fat" ref=${(x) => { factN = x; }}></b><span class="t-h1" ref=${(x) => { factW = x; }}></span></h2><p class="t-name" ref=${(x) => { factT = x; }}></p></div>`;
  const show = () => {
    cur = [MatrixView, TimelineView, RecurView][view](ctx);
    mount(host, cur.node);
    if (host.isConnected) kick(host);
  };
  const seg = Seg(["輕重緩急", "時間軸", "固定排程"], view, (i) => { view = i; el.scrollEl.scrollTop = 0; show(); }, "排程的三種看法");
  const el = Screen({
    title: "排程",
    root: true,
    desk: true,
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
const dayWord = (t, now) => dayTime(t, now).split(" ")[0];
const stateLabel = (state) => (TASK_STATE[state] || TASK_STATE.queued).label;

/* ------------------------------------------------------------------ 輕重緩急 */

const Q = ["P1", "P2", "P3", "P4"];
const QID = { P1: "q1", P2: "q2", P3: "q3", P4: "q4" };
const Q_NONE = { P1: "沒有要馬上做的事", P2: "沒有要排時間的事", P3: "沒有要快做的小事", P4: "沒有可以慢慢來的事" };
const Q_MAX = 3;            // 一格最多先放 3 件，其他收進「+N」
const RANK = { waiting: 0, stuck: 1, running: 2, queued: 3 };

/** 四格各有哪些事（要你處理的排前面，再來看期限） */
function quads() {
  const m = matrix(desk.get().tasks);
  return Object.fromEntries(Q.map((lv) => [lv, m[QID[lv]].map((t) => viewOf(t))
    .sort((a, b) => (RANK[a.state] ?? 9) - (RANK[b.state] ?? 9) || (a.due || Infinity) - (b.due || Infinity))]));
}

/** 一件事＝一條小紙，顏色是現在的狀態，上面那行小字把狀態寫出來 */
function paintChip(n, v) {
  const st = TASK_STATE[v.state] || TASK_STATE.queued;
  for (const x of [...n.classList]) if (x.startsWith("pg-")) n.classList.remove(x);
  n.classList.add(`pg-${st.pg}`);
  n.querySelector("[data-state]").textContent = st.label;
  n.querySelector("[data-title]").textContent = v.title;
}

function MatrixView(ctx) {
  let grid, jumpEl, wrapEl, noneEl;

  const QChip = (v) => {
    const n = html`<button class="cc-qchip" type="button" data-key=${v.id} @click=${() => openTask(v.id)}>
      <span data-state></span><b class="clamp-2" data-title></b></button>`;
    paintChip(n, v);
    return n;
  };
  const Quad = (lv) => {
    const q = QUADRANTS[QID[lv]], hint = LEVEL[lv].hint;
    return html`<section class="cc-quad is-${lv.toLowerCase()} ${lv === "P1" ? "pg-ink" : "pg-paper"}" data-q=${lv} aria-label=${`${hint}：${q.name}`}>
      <header class="cc-quad-head">
        <span class="col"><h3 class="t-heading">${hint}</h3><span class="t-micro">${q.name}</span></span>
        <b class="cc-quad-n fat" data-n>0</b>
      </header>
      <div class="cc-quad-list" data-list></div>
      <p class="t-micro cc-quad-none" data-none>${Q_NONE[lv]}</p>
      <button class="cc-quad-more" type="button" data-more hidden @click=${() => openQuad(lv)}></button>
    </section>`;
  };

  const sumText = (total) => (total ? `手上一共 ${total} 件事，${chiefName()}照急不急、重不重要分成四格，先做右上角。` : "手上沒有事情在排。");
  const warnText = (ws) => {
    const late = ws.filter((w) => w.kind === "late").length, stuck = ws.length - late;
    return [late ? `${late} 件會來不及` : "", stuck ? `${stuck} 件卡住了` : ""].filter(Boolean).join("、");
  };

  const node = html`
    <button class="sc-jump pg-alt grain" type="button" hidden ref=${(x) => { jumpEl = x; }} @click=${() => ctx.go(1)}><b class="t-title" data-text></b><span class="sc-go">看怎麼處理${icon("arrow-r", "ic-sm")}</span></button>
    <section class="sc-mx pg-paper" ref=${(x) => { wrapEl = x; }}>
      <div class="sc-plot">
        <span class="sc-ax is-y" aria-hidden="true"><b>重要</b></span>
        <div class="sc-quads" ref=${(x) => { grid = x; }}>${Q.map(Quad)}</div>
        <span class="sc-ax is-x" aria-hidden="true"><b>急</b></span>
      </div>
      <p class="t-name sc-foot">點一件事：看細節，或移到另一格。移過去之後，${chiefName()}會照新的順序重排。</p>
    </section>
    <section class="section pg-paper" hidden ref=${(x) => { noneEl = x; }}>
      <div class="empty sc-empty">${ChiefFace({ size: "lg" })}<p class="t-title">現在沒有事情在排</p><p class="t-body">到「交代」說一句，${chiefName()}就會分好輕重緩急排進來。</p>
        <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>去交代一件事</button></div>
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

    ctx.fact(data.P1.length, "件要馬上做", sumText(total));
    const ws = plan().warnings;
    jumpEl.hidden = !ws.length;
    jumpEl.querySelector("[data-text]").textContent = warnText(ws);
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
      ctx.later(() => { setLevel(id, lv); toast(`移到「${LEVEL[lv].hint}」，${chiefName()}重新排好了`, { icon: "swap" }); }, reduced() ? 0 : 280);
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
          <p class="field-hint">位置跟外面四格一樣：右邊比較急，上面比較重要。</p></div>`,
    });
  }

  /** 一格裡全部的事（「+N」點開） */
  function openQuad(lv) {
    const list = quads()[lv];
    const s = openSheet({
      title: `${LEVEL[lv].hint}・${list.length} 件`,
      body: html`<div class="list">${list.map((v) => html`<button class="list-row" type="button" @click=${() => { s.close(); ctx.later(() => openTask(v.id), reduced() ? 0 : 220); }}>
        <i class="sc-swatch pg-${(TASK_STATE[v.state] || TASK_STATE.queued).pg}"></i>
        <span class="col grow"><b class="t-name t-strong clamp-2">${v.title}</b><span class="t-caption">${stateLabel(v.state)}${v.etaText ? `・${v.etaText}` : ""}</span></span>
        ${icon("chev-r", "chev")}</button>`)}</div>`,
    });
  }

  paint(false);
  return { node, sync: () => paint(true) };
}

/* ------------------------------------------------------------------ 時間軸 */

const DONE_SHOWN = 2;       // 做完的站先只放最近 2 站，其他收起來
const atHour = (t, h) => new Date(t).setHours(h, 0, 0, 0);
const day0Of = (t) => atHour(t, 0);
const pctOf = (x, now) => Math.round(Math.min(1, Math.max(0, (now - x.start) / Math.max(1, x.end - x.start))) * 100);
const leftText = (end, now) => `還要 ${Math.max(1, Math.ceil((end - now) / MIN))} 分鐘`;
const HOLD = {
  wait: { tag: "等你", pg: "lemon" },
  stuck: { tag: "卡住", pg: "alt" },
  off: { tag: "關著", pg: "paper" },
};

/** 把排程結果整理成時間軸要畫的東西：做完的、正在做的、停住的（等你／卡住／功能關著）、排好時間的 */
function railModel() {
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
    const why = x.state === "wait" ? "wait" : x.state === "stuck" ? "stuck" : s.modulesOn[x.module] === false ? "off" : "";
    if (x.state === "run") run.push({ t, x, sl });
    else if (why) { stopped.add(t.id); hold.push({ t, x, sl, why, rest: t.steps.length - t.steps.indexOf(x) - 1 }); }
    else todo.push({ t, x, sl });
  }
  run.sort((a, b) => a.sl.end - b.sl.end);
  hold.sort((a, b) => Object.keys(HOLD).indexOf(a.why) - Object.keys(HOLD).indexOf(b.why));
  todo.sort((a, b) => a.sl.start - b.sl.start);
  const last = Math.max(0, ...run.map((r) => r.sl.end), ...todo.map((r) => r.sl.end));
  return { now, from, to, qStart, qEnd, quietNow: now >= qStart, done, run, hold, todo, last, left: p.slots.length, warnings: p.warnings };
}

function TimelineView(ctx) {
  let railEl, warnEl, dayEl, btn;
  let busy = false, lastClock = "", fresh = true;

  const parts = (t) => { const [h, mi] = hm(t).split(":"); return [[h, "時"], [mi, "分"]]; };
  const clock = FlipClock(parts(clockNow()), { size: 34 });      // 「現在」那條黑的上面的翻頁鐘

  /* ---------- 時刻表上的每一種列 ---------- */

  /** 一列：左邊時間、中間誰在做、右邊做什麼＋是哪一件事 */
  const Line = (r, left, extra, cls = "") => html`<li class="sc-row ${cls}"><button class="sc-line" type="button" @click=${() => goTask(r.t.id)}>
    <span class="sc-time">${left}</span>
    ${FaceOf(r.x.module, { state: r.why === "off" ? "off" : r.x.state })}
    <span class="sc-what"><b>${r.x.text}</b><span class="clamp-1">${whoText(r.x.module)}・${r.t.title}</span>${extra}</span>
  </button></li>`;
  const Times = (a, b) => html`<b class="fat">${hm(a)}</b><span>到 ${hm(b)}</span>`;

  const TodoRow = (r, quiet) => Line(r, Times(r.sl.start, r.sl.end), r.sl.needsYou ? html`<span class="cc-gate">要你同意</span>` : null, quiet ? "in-quiet" : "");

  const RunRow = (r, now) => Line(r, Times(r.sl.start, r.sl.end), html`<span class="sc-run"><span class="progress is-live cc-row-bar" style=${`--v:${pctOf(r.sl, now)}`} data-start=${r.sl.start} data-end=${r.sl.end}><i></i></span><b data-left>${leftText(r.sl.end, now)}</b></span>`, "is-run pg-sky");

  const HoldRow = (r) => {
    const hd = HOLD[r.why];
    const mod = getModule(r.x.module);
    const text = r.why === "wait" ? `等你同意：${r.x.gate?.text || r.x.text}` : r.why === "stuck" ? r.x.why || "需要你看一下" : `「${mod?.name}」關著，打開才會做`;
    return Line(r, html`<b class="sc-tag">${hd.tag}</b>`, html`<b class="sc-why">${text}</b>${r.rest ? html`<span>後面還有 ${r.rest} 站在等</span>` : null}`, `is-hold is-${r.why} pg-${hd.pg}`);
  };

  const DoneRow = (d) => html`<li class="sc-row is-done"><button class="sc-line" type="button" @click=${() => goTask(d.t.id)}>
    <span class="sc-time"><b class="fat">${hm(d.x.end)}</b></span>
    <span class="sc-what"><b class="clamp-1">${whoText(d.x.module)}做完了</b><span class="clamp-1">${d.t.title}</span></span>
    ${Stamp("完成", { size: "sm" })}</button></li>`;

  const OlderRow = (n) => html`<li class="sc-older">
    <button class="btn btn-plain" type="button" aria-expanded=${String(showOlder)} @click=${() => { showOlder = !showOlder; paint(false); }}>
      ${showOlder ? "收起更早的" : `今天更早還做完 ${n} 站`}${icon(showOlder ? "chev-u" : "chev-d", "ic-xs")}</button>
  </li>`;

  const NowRow = (m) => html`<li class="sc-now pg-ink"><b class="t-h1">現在</b><span class="sr-only" data-clock>${hm(m.now)}</span>${clock.el}</li>`;

  const QuietRow = (m) => {
    const until = `${dayWord(m.qEnd, m.now)} ${hm(m.qEnd)}`;
    return html`<li class="sc-quiet"><div class="pg-paper">
      <span class="sc-time"><b class="fat">${hm(m.qStart)}</b><span>到 ${hm(m.qEnd)}</span></span>
      <span class="col g1">
        <b class="t-name t-strong">${m.quietNow ? "現在對外發送暫停" : `${hm(m.qStart)} 之後對外發送暫停`}</b>
        <span class="t-caption">發文、群發、寄件通知等到${until}才送，不會半夜吵到客人；不對外的事照常做。</span>
      </span></div></li>`;
  };
  const MarkRow = (text) => html`<li class="sc-mark"><b class="t-title">${text}</b></li>`;
  const NoneRow = () => html`<li class="sc-none"><div class="empty sc-empty">${ChiefFace({ size: "lg" })}<p class="t-title">現在沒有排任何事</p><p class="t-body">到「交代」說一句，${chiefName()}就會排進來。</p>
    <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>去交代一件事</button></div></li>`;

  /** 時間軸從上到下有哪些列（每一列有自己的 key，內容沒變就不重畫） */
  function itemsOf(m) {
    const out = [];
    const add = (key, sig, render) => out.push({ key, sig: String(sig), render });
    const older = Math.max(0, m.done.length - DONE_SHOWN);
    if (older) add("older", `${older}${showOlder}`, () => OlderRow(older));
    for (const d of showOlder ? m.done : m.done.slice(-DONE_SHOWN)) add(`d:${d.t.id}:${d.x.id}`, d.x.end, () => DoneRow(d));
    add("now", "now", () => NowRow(m));
    let band = m.quietNow, resumed = false, lastDay = day0Of(m.now);
    if (band) add("quiet", `now${m.qEnd}`, () => QuietRow(m));
    for (const r of m.run) add(`s:${r.t.id}:${r.x.id}`, `run${r.sl.start}${r.sl.end}`, () => RunRow(r, m.now));
    for (const r of m.hold) add(`s:${r.t.id}:${r.x.id}`, `${r.why}${r.rest}${r.x.why || ""}`, () => HoldRow(r));
    for (const r of m.todo) {
      const st = r.sl.start;
      if (!band && st >= m.qStart) { band = true; add("quiet", `later${m.qEnd}`, () => QuietRow(m)); }
      if (band && !resumed && st >= m.qEnd) { resumed = true; add("resume", m.qEnd, () => MarkRow(`${dayWord(m.qEnd, m.now)} ${hm(m.qEnd)}・恢復對外發送`)); }
      else if (day0Of(st) !== lastDay) add(`day:${day0Of(st)}`, dayWord(st, m.now), () => MarkRow(`${dayWord(st, m.now)} ${mdw(st)}`));
      lastDay = day0Of(st);
      const quiet = st >= m.qStart && st < m.qEnd;
      add(`s:${r.t.id}:${r.x.id}`, `todo${st}${r.sl.end}${quiet}${!!r.sl.needsYou}`, () => TodoRow(r, quiet));
    }
    if (!band) add("quiet", `later${m.qEnd}`, () => QuietRow(m));
    if (!m.run.length && !m.hold.length && !m.todo.length) add("none", "none", NoneRow);
    return out;
  }

  /* ---------- 最上面：會來不及、卡住的，旁邊放解法 ---------- */

  /** 卡在哪：有一站出問題，還是要用的功能關著 */
  function jamOf(t) {
    const on = desk.get().modulesOn;
    return { stuck: t.steps.find((x) => x.state === "stuck"), off: t.steps.find((x) => x.state !== "done" && on[x.module] === false) };
  }
  /** 出了什麼事（一句話） */
  function whyOf(w, t) {
    const { stuck, off } = jamOf(t);
    return w.kind === "stuck" && !stuck && off ? `「${getModule(off.module).name}」關著，這件事走不下去` : w.text;
  }
  /** 這個提醒可以怎麼解 */
  function fixOf(w, t) {
    const { stuck, off } = jamOf(t);
    if (w.kind === "stuck" && stuck) return { label: "再試一次", icon: "refresh", run: () => retry(t.id, stuck.id), said: "再試一次了" };
    if (w.kind === "stuck" && off) { const mod = getModule(off.module); return { label: `打開「${mod.name}」`, icon: "play", run: () => toggleModule(mod.id), said: `「${mod.name}」打開了` }; }
    if (w.kind === "late" && t.steps.some((x) => x.state === "wait")) return { label: "去同意", icon: "check", go: true };
    if (w.kind === "late" && t.priority?.level !== "P1") return { label: "排到最前面", icon: "bolt", run: () => setLevel(t.id, "P1"), said: "排到最前面了" };
    return null;
  }

  function WarnCard(w, first) {
    const t = getTask(w.taskId);
    const fix = fixOf(w, t);
    const late = w.kind === "late", { stuck, off } = jamOf(t), at = stuck || off || t.steps.find((x) => x.state !== "done");
    const apply = () => {
      if (fix.go) { goTask(t.id); return; }
      fix.run();
      const v = viewOf(t.id);
      toast(`${fix.said}，${v?.etaText ? `這件事${v.etaText}做完` : "重新排好了"}`, { icon: fix.icon });
      glint(dayEl.querySelector(".cc-glint"));
    };
    return html`<article class="sc-warn pg-alt grain">
      ${at ? FaceOf(at.module, { state: off && !stuck ? "off" : at.state, cls: "sc-warn-face" }) : null}
      <b class="t-over">${late ? "來不及" : "卡住了"}</b>
      <h3 class="t-heading">${t.title}</h3>
      <p class="t-body">${whyOf(w, t)}</p>
      <div class="row g4 wrap">
        ${fix ? html`<button class="btn ${first ? "btn-dark" : "btn-ghost"}" type="button" @click=${apply}>${fix.label}</button>` : null}
        <button class="btn btn-plain" type="button" @click=${() => goTask(t.id)}>看細節</button>
      </div>
    </article>`;
  }

  /* ---------- 今天的時間條：做完的、排好的、現在在哪、哪一段不對外發送 ---------- */

  function DayBar(m) {
    const d0 = day0Of(m.now);
    const at = (t) => Math.min(100, Math.max(0, ((t - d0) / DAY) * 100));
    const part = (a, b, cls) => html`<i class=${cls} style=${`--l:${at(a).toFixed(2)};--w:${Math.max(1.6, at(b) - at(a)).toFixed(2)}`}></i>`;
    const today = (list) => list.filter((r) => r.sl.start < d0 + DAY);
    return html`
      <span class="cc-glint" aria-hidden="true"></span>
      <div class="section-head"><h3 class="t-heading">今天 ${mdw(m.now)}</h3><span class="t-micro">${hm(atHour(m.now, m.from))}–${hm(atHour(m.now, m.to))} 可以對外發送</span></div>
      <div class="cc-daybar" role="img" aria-label=${`今天的時間條：現在 ${hm(m.now)}，${m.to} 點到隔天 ${m.from} 點不對外發送`}>
        <i class="cc-dq" style=${`--l:0;--w:${at(atHour(m.now, m.from)).toFixed(2)}`}></i>
        <i class="cc-dq" style=${`--l:${at(atHour(m.now, m.to)).toFixed(2)};--w:${(100 - at(atHour(m.now, m.to))).toFixed(2)}`}></i>
        ${m.done.map((d) => part(d.x.start || d.x.end, d.x.end, "cc-ds is-done"))}
        ${today(m.run).map((r) => part(r.sl.start, r.sl.end, "cc-ds is-run"))}
        ${today(m.todo).map((r) => part(r.sl.start, r.sl.end, "cc-ds"))}
        <i class="cc-dnow" style=${`--l:${at(m.now).toFixed(2)}`} data-cursor></i>
      </div>
      <div class="cc-dayticks" aria-hidden="true">${[0, 6, 12, 18, 24].map((h) => html`<span style=${`--l:${(h / 24) * 100}`}>${h}</span>`)}</div>
      <p class="cc-legend"><span><i class="cc-key is-done"></i>做完了</span><span><i class="cc-key is-run"></i>正在做</span><span><i class="cc-key"></i>排好了</span><span><i class="cc-key is-quiet"></i>不對外發送</span></p>`;
  }

  const lastText = (m) => {
    const waits = m.hold.length ? `有 ${m.hold.length} 件停著等你，處理了才會動。` : "";
    return m.last ? `照現在的排法，最後一站 ${dayTime(m.last, m.now)} 做完。同一個功能一次只做一件，急的先排。${waits}` : waits || "現在沒有排任何事。";
  };

  const node = html`
    <div class="sc-warns" ref=${(x) => { warnEl = x; }}></div>
    <section class="section pg-paper cc-day" ref=${(x) => { dayEl = x; }}></section>
    <section class="sc-table pg-paper">
      <div class="section-head"><h3 class="t-heading">接下來的安排</h3>
        <button class="btn btn-ghost" type="button" ref=${(x) => { btn = x; }} @click=${resched}>${icon("refresh")}重新排程</button></div>
      <ol class="sc-rail" ref=${(x) => { railEl = x; }}></ol>
    </section>`;

  /** 畫成現在的樣子。animate＝資料變了：順序變的滑過去、數字跳一下 */
  function paint(animate) {
    const m = railModel();
    lastClock = hm(m.now);
    ctx.fact(m.left, "站還要做", lastText(m));
    clock.set(parts(m.now));
    const said = railEl.querySelector("[data-clock]");
    if (said) said.textContent = lastClock;
    mount(dayEl, DayBar(m));
    keyed(warnEl, m.warnings.length ? m.warnings : [null], {
      key: (w) => (w ? `${w.taskId}:${w.kind}` : "ok"),
      sig: (w) => (w ? `${w.text}${fixOf(w, getTask(w.taskId))?.label}` : "ok"),
      render: (w) => (w ? WarnCard(w, w === m.warnings[0]) : html`<p class="sc-ok pg-paper"><b class="t-title">都來得及，也沒有卡住的事。</b></p>`),
      animate,
    });
    if (busy) return;
    const items = itemsOf(m);
    let i = 0;
    keyed(railEl, items, {
      key: (it) => it.key,
      sig: (it) => it.sig,
      render: (it) => { const n = it.render(); if (fresh) { n.classList.add("fx-rise"); n.style.setProperty("--i", String(Math.min(i++, 10))); } return n; },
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
      const p = reschedule();                 // 資料層重算一次 → 畫面會跟著重畫
      const last = Math.max(0, ...Object.values(p.eta));
      glint(dayEl.querySelector(".cc-glint"));
      toast(last ? `重新排好了，全部 ${dayTime(last)} 前做完` : "重新排好了，現在沒有事情在排", { icon: "refresh" });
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
  }

  paint(false);
  return { node, sync: () => paint(true), tick };
}

/* ------------------------------------------------------------------ 固定排程 */

function RecurView(ctx) {
  let listEl, nextEl, noneEl, hintEl, planEl;
  const say = (text) => nav.tab("give", { prefill: text });
  const sorted = () => [...desk.get().recurring].sort((a, b) => Number(!a.on) - Number(!b.on) || a.next - b.next);
  const dayPart = (r) => r.cron.replace(r.rule?.at || "", "").trim() || "固定";
  const sigOf = (r) => JSON.stringify([r.title, r.cron, r.modules, r.next]);
  /** 時間到會出動的 bot：排成跟案子一樣的一排（框在一起的同時做） */
  const Crew = (r, max = 6) => {
    const steps = r.modules.map((module) => ({ module }));
    return TeamStrip({ steps: stagesOf(steps).flatMap((stage, k) => stage.map((i) => ({ id: `${r.id}-${i}`, module: r.modules[i], state: "todo", stage: k }))) }, { ready: true, name: "bot", max });
  };
  const crewLine = (r) => { const n = new Set(r.modules.map((id) => botOf(id)?.id)).size; return n > 1 ? `時間到，這 ${n} 個 bot 自己開工` : "時間到，這個 bot 自己開工"; };

  /** 一週七格：會做的那幾天是黑的；每個月一次的沒有星期，直接寫哪一天 */
  const Week = (r) => {
    const on = (d) => r.rule?.kind === "daily" || (r.rule?.kind === "weekly" && (r.rule.days || [1]).includes(d));
    return html`<span class="sc-week" role="img" aria-label=${r.cron}>${r.rule?.kind === "monthly" ? html`<i class="is-on is-wide">${dayPart(r)}</i>` : [1, 2, 3, 4, 5, 6, 0].map((d) => html`<i class=${on(d) ? "is-on" : ""}>${"日一二三四五六"[d]}</i>`)}</span>`;
  };
  const Faces = (r, max = 3) => { const ids = [...new Set(r.modules)]; return html`<span class="cx-faces">${ids.slice(0, max).map((id) => FaceOf(id, { state: "idle", size: "sm" }))}${ids.length > max ? html`<b class="t-micro">+${ids.length - max}</b>` : null}</span>`; };

  const Row = (r) => html`<article class="sc-rc">
    <button class="sc-rc-main cc-rc-main" type="button" @click=${() => openRecur(r.id)}>
      <span class="sc-rc-top"><b class="fat">${r.rule?.at || ""}</b><span class="col"><b class="t-title clamp-2 sc-rc-name">${r.title}</b><span class="t-caption" data-next>${nextLine(r)}</span></span></span>
      <span class="sc-rc-days">${Week(r)}${Faces(r)}</span>
    </button>
    <label class="switch"><input type="checkbox" checked=${!!r.on} aria-label=${`「${r.title}」要自動做`} @change=${(e) => {
      toggleRecurring(r.id);
      toast(e.currentTarget.checked ? `打開了，${r.cron}自動做` : "先關掉，時間到也不會做", { icon: e.currentTarget.checked ? "play" : "pause" });
    }}><i></i></label>
  </article>`;
  // 幾個小時內就到的，多寫一句「幾分鐘後」；再久的只寫哪一天幾點
  const nextLine = (r) => {
    if (!r.on) return "關掉了，時間到也不會做";
    const left = when(r.next);
    return `下一次 ${dayTime(r.next)}${/後$/.test(left) ? `・${left}` : ""}`;
  };

  /** 最上面那一頁：下一個自動開工的是誰、還有多久 */
  function NextCard() {
    const r = sorted().find((x) => x.on);
    if (!r) return html`<p class="t-title">現在沒有打開的固定排程。打開下面任何一個，時間到就會自動做。</p>`;
    const [day, at] = dayTime(r.next).split(" ");
    return html`
      <b class="t-over">下一個自動開工</b>
      <p class="sc-next-at"><b class="fat">${at}</b><b class="t-heading">${day}</b></p>
      <h3 class="t-h1 clamp-2">${r.title}</h3>
      <p class="t-title">還有 ${howLong(r.next - clockNow())}</p>
      <p class="t-name">${[...new Set(r.modules)].map(whoText).join("、")}。${crewLine(r)}。</p>
      <span class="sc-next-faces" aria-hidden="true">${[...new Set(r.modules)].slice(0, 3).map((id) => FaceOf(id, { state: "idle", size: "" }))}</span>`;
  }

  const node = html`
    <section class="section pg-pink grain sc-next" ref=${(x) => { nextEl = x; }}></section>
    <section class="sc-plan pg-paper" ref=${(x) => { planEl = x; }}>
      <h3 class="t-heading">每週的固定班表</h3>
      <div class="sc-rcs" ref=${(x) => { listEl = x; }}></div>
    </section>
    <section class="section pg-paper" hidden ref=${(x) => { noneEl = x; }}>
      <div class="empty sc-empty">${ChiefFace({ size: "lg" })}<p class="t-title">還沒有固定排程</p><p class="t-body">到「交代」說一句「每天…」「每週二…」，就會排進來。</p>
        <button class="btn btn-ghost" type="button" @click=${() => say(RECUR_EXAMPLES[0])}>去說一句試試</button></div>
    </section>
    <section class="sc-hint" ref=${(x) => { hintEl = x; }}>
      <p class="t-title">要加新的：到「交代」說「每天…」「每週…」就會排進來。</p>
      ${RECUR_EXAMPLES.map((t) => html`<button class="gv-ex gv-strip pg-paper" type="button" @click=${() => say(t)}><b class="t-over gv-lab">你說</b><b class="t-title grow">「${t}」</b><span class="sc-go">去說${icon("arrow-r", "ic-sm")}</span></button>`)}
    </section>`;

  function paint(animate) {
    const list = sorted();
    keyed(listEl, list, { key: (r) => r.id, sig: sigOf, render: Row, animate });
    for (const r of list) {
      const card = listEl.querySelector(`[data-key="${r.id}"]`);
      card.classList.toggle("is-off", !r.on);
      card.querySelector("[data-next]").textContent = nextLine(r);
      const sw = card.querySelector("input");
      if (sw.checked !== !!r.on) sw.checked = !!r.on;
    }
    mount(nextEl, NextCard());
    const on = list.filter((r) => r.on).length;
    ctx.fact(on, "件事會自己做", `時間到，${chiefName()}就派 bot 開工，不用每天交代。`);
    noneEl.hidden = list.length > 0;
    nextEl.hidden = planEl.hidden = !list.length;
    hintEl.hidden = !list.length;
  }

  /** 點一條：當時怎麼說的、上一次／下一次、刪除 */
  function openRecur(id) {
    const r = desk.get().recurring.find((x) => x.id === id);
    if (!r) return;
    async function del() {
      const ok = await confirmSheet({ title: "刪除這個固定排程？", text: `刪掉之後，「${r.title}」不會再自動做。已經在做的那一次不受影響。`, yes: "刪除", no: "先留著" });
      if (!ok) return;
      s.close();
      removeRecurring(id);
      toast("刪掉了，之後不會自動做", { icon: "trash" });
    }
    const s = openSheet({
      title: r.title,
      body: html`
        <dl class="cc-kv">
          <div><dt>你說的</dt><dd>「${r.text}」</dd></div>
          <div><dt>什麼時候</dt><dd>${r.cron}</dd></div>
          <div><dt>誰來做</dt><dd>${Crew(r)}</dd></div>
          <div><dt>下一次</dt><dd>${r.on ? dayTime(r.next) : "關掉了"}</dd></div>
          <div><dt>上一次</dt><dd>${r.last ? dayTime(r.last) : "還沒做過"}</dd></div>
        </dl>
        <p class="t-caption">想改時間或內容：到「交代」重新說一次，再回來把舊的刪掉。</p>
        <button class="btn btn-dark btn-block" type="button" @click=${() => { s.close(); say(r.text); }}>去「交代」重說一次</button>
        <button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}刪除這個固定排程</button>`,
    });
  }

  paint(false);
  return { node, sync: () => paint(true), tick: () => { if (hm(clockNow()) !== tickAt) { tickAt = hm(clockNow()); paint(false); } } };
}
let tickAt = "";
