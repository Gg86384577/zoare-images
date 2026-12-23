// 調度台 — 樹狀圖：你 → 調度員 → 交代的任務／排程任務 → 每件事走到哪一站
// 上面是地圖（一件事一顆燈），下面是樹（每件事的每一站）。點一件事看細節。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { tree, inbox, clockNow, desk, setPlaying } from "../data/console.js";
import { floorOf } from "../data/floor.js";
import { TreeMap, TreeList } from "./treeview.js";
import { follow, clockText } from "./view.js";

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

export default function TreeScreen() {
  const data = tree();
  const all = data.branches.flatMap((b) => b.tasks);
  // 第一次打開：把最需要你看的那件事展開
  if (firstOpen) {
    firstOpen = false;
    const first = all.find((t) => t.state === "waiting") || all.find((t) => t.state === "running");
    if (first) expanded.add(first.id);
  }
  const test = (FILTERS.find((f) => f[0] === filter) || FILTERS[0])[2];
  const shown = data.branches.map((b) => ({ ...b, tasks: b.tasks.filter(test) }));
  const need = inbox().length;
  let clockEl;
  const playing = desk.get().playing;

  const el = Screen({
    title: "樹狀圖",
    root: true,
    right: html`<button class="icon-btn" type="button" aria-label=${`等你處理 ${need} 件`} @click=${() => nav.push("inbox")}>${icon("inbox")}${need ? html`<b class="count">${need}</b>` : null}</button>`,
    body: html`
      <div class="section fx-rise">${TreeMap({ branches: data.branches, summary: data.summary, onBranch: (b) => jumpTo(b.id) })}</div>
      <div class="section section-tight fx-rise" style="--i:1">
        <div class="row between g3">
          <span class="t-caption t-2 row g2 nowrap"><i class="dot ${playing ? "dot-run is-live" : "dot-wait"}"></i>示範時間 <b class="num t-strong" ref=${(x) => { clockEl = x; }}>${clockText()}</b>${playing ? "・快轉中" : "・暫停中"}</span>
          <button class="btn btn-plain shrink0" type="button" @click=${() => { setPlaying(!desk.get().playing); nav.refresh(); }}>${icon(playing ? "pause" : "play", "ic-sm")}${playing ? "暫停" : "繼續"}</button>
        </div>
        <div class="chips hscroll" role="group" aria-label="只看某種狀態">
          ${FILTERS.map(([id, label, fn]) => {
            const n = all.filter(fn).length;
            return html`<button class="chip ${filter === id ? "is-on" : ""}" type="button" aria-pressed=${String(filter === id)} @click=${() => { filter = id; nav.refresh(); }}>${label} <span class="num">${n}</span></button>`;
          })}
        </div>
      </div>
      <div class="section">
        ${TreeList({ branches: shown, dispatcher: data.dispatcher, busy: floorOf(desk.get(), { now: clockNow() }).zones.work }, {
          expanded, collapsed,
          onToggle: (id) => { expanded.has(id) ? expanded.delete(id) : expanded.add(id); nav.refresh(); },
          onBranch: (id) => { collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id); nav.refresh(); },
          onOpen: (t) => nav.push("task", { id: t.id }),
          onChief: () => nav.tab("bots", { view: "work" }),
        })}
      </div>`,
  });

  // 點地圖上的一列：把那一枝打開、捲到它
  function jumpTo(id) {
    const go = () => el.querySelector(`[data-branch="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (collapsed.has(id) || filter !== "all") { collapsed.delete(id); filter = "all"; pendingJump = id; nav.refresh(); } else go();
  }

  // 剛剛往前走的那一站，彈一下讓你注意到
  el.onShow = () => {
    if (pendingJump) { const id = pendingJump; pendingJump = null; el.querySelector(`[data-branch="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }
    const now = new Map();
    for (const t of all) for (const s of t.steps) now.set(t.id + "/" + s.id, s.state);
    if (lastStates.size) {
      for (const [key, st] of now) {
        if (lastStates.get(key) && lastStates.get(key) !== st) {
          const [tid, sid] = key.split("/");
          const dot = el.querySelector(`[data-task="${tid}"] [data-step="${sid}"]`);
          if (dot) bump(dot);
        }
      }
    }
    lastStates = now;
  };

  return follow(el, { onClock: (c) => { if (clockEl) clockEl.textContent = clockText(c); } }, () => nav.refresh());
}
