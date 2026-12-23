// 調度台 — 樹狀圖：你 → 調度員 → 交代的任務／排程任務 → 每件事走到哪一站。
// 桌面是一塊切割墊：最上面夾一張地圖（一件事一格），下面一件事一張報表紙，平常折成一條，點一下攤開看每一站。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump, reduced } from "../core/motion.js";
import { Binder } from "../core/print.js";
import { tree, inbox, clockNow, desk, getTask, setPlaying } from "../data/console.js";
import { floorOf } from "../data/floor.js";
import { TreeMap, TreeList, Job, tickSteps } from "./treeview.js";
import { Faces, follow, clockText, viewsOf, viewOf, SimNote, isLive } from "./view.js";

// 記住展開了哪些（換頁回來還在）
const expanded = new Set();
const collapsed = new Set();
let filter = "all";
let firstOpen = true;
let lastStates = new Map();     // 上一次每一站的狀態，用來找出「剛剛往前走的那一站」
let pendingJump = null;         // 重畫之後要捲到哪一枝

const FILTERS = [
  ["all", "全部", () => true],
  ["running", "進行中", (t) => t.state === "running"],
  ["waiting", "等你", (t) => t.state === "waiting"],
  ["stuck", "卡住", (t) => t.state === "stuck"],
  ["queued", "排隊中", (t) => t.state === "queued" || t.state === "paused"],
  ["done", "完成", (t) => t.state === "done"],
];
/** 右上角三格：顏色跟下面的紙一樣，點了只看那一種 */
const COUNTS = [["running", "sky", "件在做"], ["waiting", "lemon", "件等你"], ["stuck", "alt", "件卡住"]];

export default function TreeScreen() {
  const data = tree(), all = data.branches.flatMap((b) => b.tasks);
  // 第一次打開：把最需要你看的那件事攤開
  if (firstOpen) {
    firstOpen = false;
    const first = all.find((t) => t.state === "waiting") || all.find((t) => t.state === "running");
    if (first) expanded.add(first.id);
  }
  // 剛剛做完、剛剛輪到的那幾站：做完的蓋章
  const now = new Map(all.flatMap((t) => t.steps.map((s) => [`${t.id}/${s.id}`, s.state])));
  const moved = lastStates.size ? [...now].filter(([k, st]) => lastStates.has(k) && lastStates.get(k) !== st).map(([k]) => k) : [];
  const fresh = new Set(moved.filter((k) => now.get(k) === "done").map((k) => k.split("/")[1]));
  lastStates = now;

  const test = (FILTERS.find((f) => f[0] === filter) || FILTERS[0])[2];
  const shown = data.branches.map((b) => ({ ...b, tasks: b.tasks.filter(test) }));
  const need = inbox().length, playing = desk.get().playing;
  const busy = floorOf(desk.get(), { now: clockNow() }).zones.work;
  const pick = (id) => { filter = filter === id ? "all" : id; nav.refresh(); };
  let clockEl;

  const o = {
    expanded, collapsed, fresh,
    first: all.find((t) => t.state === "waiting")?.id,
    raw: (t) => getTask(t.id)?.raw,
    onToggle: toggle,
    onBranch: (id) => { collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id); nav.refresh(); },
    onOpen: (t) => nav.push("task", { id: t.id }),
  };

  const el = Screen({
    title: "樹狀圖",
    root: true,
    desk: true,
    className: "tv-screen",
    left: Faces("tree"),
    right: html`<button class="tv-clock" type="button" hidden=${isLive} @click=${() => { setPlaying(!desk.get().playing); nav.refresh(); }}>${icon(playing ? "pause" : "play", "ic-xs")}<span>示範時間</span> <b class="num" ref=${(x) => { clockEl = x; }}>${clockText()}</b><span class="sr-only">${playing ? "，快轉中，點一下暫停" : "，暫停中，點一下繼續"}</span></button><button class="icon-btn" type="button" aria-label=${`等你處理 ${need} 件`} @click=${() => nav.push("inbox")}>${icon("inbox")}${need ? html`<b class="count">${need}</b>` : null}</button>`,
    mast: html`<div class="tv-counts" role="group" aria-label="現在的狀況，點了只看那一種">${COUNTS.map(([id, pg, word]) => html`<button class=${`tv-count pg-${pg} ${filter === id ? "is-on" : ""}`} type="button" aria-pressed=${String(filter === id)} @click=${() => pick(id)}><b class="fat">${data.summary[id]}</b><span>${word}</span></button>`)}</div>`,
    body: html`${SimNote()}
      <div class="tv-desk">
        <div class="tv-map">${TreeMap({ branches: data.branches, dispatcher: data.dispatcher, busy, onBranch: (b) => jumpTo(b.id), onChief: () => nav.tab("bots", { view: "work" }) })}${Binder("left:22px;top:-20px")}</div>
        <div class="chips hscroll" role="group" aria-label="只看某種狀態">
          ${FILTERS.map(([id, label, fn]) => html`<button class="chip ${filter === id ? "is-on" : ""}" type="button" aria-pressed=${String(filter === id)} @click=${() => { filter = id; nav.refresh(); }}>${label} <span class="num">${all.filter(fn).length}</span></button>`)}
        </div>
        ${TreeList({ branches: shown }, o)}
      </div>`,
  });

  /** 攤開／折起來：只換那一張紙，像真的把紙打開 */
  function toggle(id) {
    const open = !expanded.has(id), old = el.querySelector(`[data-task="${id}"]`), v = viewOf(id);
    open ? expanded.add(id) : expanded.delete(id);
    if (!old || !v) { nav.refresh(); return; }
    const paper = old.querySelector(".tv-paper");
    const swap = () => { const node = Job(v, { ...o, fresh: null }); old.replaceWith(node); return node; };
    if (reduced()) { swap(); return; }
    if (open) {
      const node = swap(), p = node.querySelector(".tv-paper"), h = p.offsetHeight;
      p.style.overflow = "hidden";
      const a = p.animate([{ height: "0px", transform: "perspective(900px) rotateX(-50deg)" }, { height: `${h}px`, transform: "none" }], { duration: 420, easing: "cubic-bezier(.62, .02, .2, 1)" });
      a.onfinish = () => { p.style.overflow = ""; };
      node.querySelector(".tv-main").focus({ preventScroll: true });
    } else {
      paper.style.overflow = "hidden";
      paper.animate([{ height: `${paper.offsetHeight}px`, transform: "none" }, { height: "0px", transform: "perspective(900px) rotateX(-50deg)" }], { duration: 280, easing: "cubic-bezier(.62, .02, .2, 1)" }).onfinish = () => swap().querySelector(".tv-main").focus({ preventScroll: true });
    }
  }

  // 點地圖上的一列：把那一枝打開、捲到它
  function jumpTo(id) {
    const go = () => el.querySelector(`[data-branch="${id}"]`)?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
    if (collapsed.has(id) || filter !== "all") { collapsed.delete(id); filter = "all"; pendingJump = id; nav.refresh(); } else go();
  }

  el.onShow = () => {
    if (pendingJump) { const id = pendingJump; pendingJump = null; el.querySelector(`[data-branch="${id}"]`)?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }); }
    // 剛剛往前走的那一站，彈一下讓你注意到
    for (const k of moved) { const [tid, sid] = k.split("/"), dot = el.querySelector(`[data-task="${tid}"] [data-step="${sid}"]`); if (dot && !fresh.has(sid)) bump(dot); }
  };

  return follow(el, { onClock: (c) => { if (clockEl) clockEl.textContent = clockText(c); tickSteps(el, viewsOf({ state: "running" }, c)); } }, () => nav.refresh());
}
