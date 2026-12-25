// 調度台 — 樹狀圖：你 → 調度員 → 交代的任務／排程任務 → 每件事走到哪一站。
// 最上面那塊淡色放地圖（一件事一個圓點），下面一件事一行，點一下往下攤開看每一站。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump, reduced } from "../core/motion.js";
import { tree, inbox, clockNow, desk, getTask, setPlaying } from "../data/console.js";
import { floorOf } from "../data/floor.js";
import { placeText } from "../data/memory.js";
import { TreeMap, TreeList, Job, tickSteps } from "./treeview.js";
import { Faces, follow, clockText, viewsOf, viewOf, SimNote, isLive } from "./view.js";
import { agreeFromNow } from "./inbox.js";

// 記住展開了哪些（換頁回來還在）
const expanded = new Set();
const collapsed = new Set();
let filter = "all";
let firstOpen = true;
let lastStates = new Map();     // 上一次每一站的狀態，用來找出「剛剛往前走的那一站」
let pendingJump = null;         // 重畫之後要捲到哪一枝

/** 只看某種狀態：[代號, 名字, 算不算] */
export const FILTERS = [
  ["all", "全部", () => true],
  ["running", "進行中", (t) => t.state === "running"],
  ["waiting", "等你", (t) => t.state === "waiting"],
  ["stuck", "卡住", (t) => t.state === "stuck"],
  ["queued", "排隊中", (t) => t.state === "queued" || t.state === "paused"],
  ["done", "完成", (t) => t.state === "done"],
];

export default function TreeScreen() {
  const data = tree(), all = data.branches.flatMap((b) => b.tasks);
  // 第一次打開：把最需要你看的那件事攤開
  if (firstOpen) {
    firstOpen = false;
    const first = all.find((t) => t.state === "waiting") || all.find((t) => t.state === "running");
    if (first) expanded.add(first.id);
  }
  // 剛剛做完、剛剛輪到的那幾站：小標彈一下
  const now = new Map(all.flatMap((t) => t.steps.map((s) => [`${t.id}/${s.id}`, s.state])));
  const moved = lastStates.size ? [...now].filter(([k, st]) => lastStates.has(k) && lastStates.get(k) !== st).map(([k]) => k) : [];
  const fresh = new Set(moved.filter((k) => now.get(k) === "done").map((k) => k.split("/")[1]));
  lastStates = now;

  const test = (FILTERS.find((f) => f[0] === filter) || FILTERS[0])[2];
  const shown = data.branches.map((b) => ({ ...b, tasks: b.tasks.filter(test) }));
  const need = inbox().length, playing = desk.get().playing;
  const busy = floorOf(desk.get(), { now: clockNow() }).zones.work;
  let clockEl;

  const o = {
    expanded, collapsed, fresh,
    first: all.find((t) => t.state === "waiting")?.id,
    raw: (t) => getTask(t.id)?.raw,
    look: (s, t) => placeText(s, getTask(t.id) || t),
    onToggle: toggle,
    onBranch: (id) => { collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id); nav.refresh(); },
    onOpen: (t) => nav.push("task", { id: t.id }),
    onAlways: (t) => agreeFromNow({ task: t }),
  };

  const el = Screen({
    title: "樹狀圖",
    root: true,
    className: "tv-screen",
    left: Faces("tree"),
    right: html`<button class="tv-clock" type="button" hidden=${isLive} @click=${() => { setPlaying(!desk.get().playing); nav.refresh(); }}>${icon(playing ? "pause" : "play", "ic-xs")}<span>示範時間</span> <b class="num" ref=${(x) => { clockEl = x; }}>${clockText()}</b><span class="sr-only">${playing ? "，快轉中，點一下暫停" : "，暫停中，點一下繼續"}</span></button><button class="icon-btn" type="button" aria-label=${`等你處理 ${need} 件`} @click=${() => nav.push("inbox")}>${icon("inbox")}${need ? html`<b class="count">${need}</b>` : null}</button>`,
    mast: TreeMap({ branches: data.branches, dispatcher: data.dispatcher, busy, onBranch: (b) => jumpTo(b.id), onChief: () => nav.tab("bots", { view: "work" }) }),
    body: html`${SimNote()}
      <div class="tv-filter"><div class="chips hscroll" role="group" aria-label="只看某種狀態">
        ${FILTERS.map(([id, label, fn]) => html`<button class="chip ${filter === id ? "is-on" : ""}" type="button" aria-pressed=${String(filter === id)} @click=${() => { filter = id; nav.refresh(); }}>${label} <span class="num">${all.filter(fn).length}</span></button>`)}
      </div></div>
      ${TreeList({ branches: shown }, o)}`,
  });

  /** 攤開／折起來：只換那一件，往下長出來 */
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
      const a = p.animate([{ height: "0px", opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 420, easing: "cubic-bezier(.62, .02, .2, 1)" });
      a.onfinish = () => { p.style.overflow = ""; };
      node.querySelector(".tv-main").focus({ preventScroll: true });
    } else {
      paper.style.overflow = "hidden";
      paper.animate([{ height: `${paper.offsetHeight}px`, opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 280, easing: "cubic-bezier(.62, .02, .2, 1)" }).onfinish = () => swap().querySelector(".tv-main").focus({ preventScroll: true });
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
