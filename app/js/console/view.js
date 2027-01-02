// 調度台 — 畫面共用的小工具：把資料層的任務變成畫面要的樣子、狀態與輕重緩急的說法、時間文字
// 樹狀圖的畫法在 treeview.js；這裡管「資料 → 畫面要的資料」和幾個到處都會用到的小零件。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, rel } from "../core/format.js";
import { nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { LIVE } from "../config.js";
import { desk, clockNow, getTask, getSkill, plan, undoRules, toggleSkill, viewCtx } from "../data/console.js";
import { takeBack } from "../data/handover.js";
import { link, linkNote, restNote } from "../data/work.js";
import { getModule, taskView, taskState, periodText, EFFECTS, QUADRANTS, LANES, everyText } from "../data/dispatch.js";
import { TASK_STATE, LEVEL, StateTag } from "./treeview.js";

export { TASK_STATE, LEVEL, StateTag, EFFECTS, QUADRANTS, LANES };

/** 一件事 → 畫面用的資料（狀態、走到第幾站、預計幾點好、現在在做什麼） */
export function viewOf(taskOrId, now = clockNow()) {
  const t = typeof taskOrId === "string" ? getTask(taskOrId) : taskOrId;
  return t ? taskView(t, viewCtx(now)) : null;
}

/** 全部的事（不含草稿、取消的），可以只看某種狀態 */
export function viewsOf({ state, kind } = {}, now = clockNow()) {
  return desk.get().tasks.filter((t) => t.state !== "draft" && t.state !== "cancelled").map((t) => taskView(t, viewCtx(now)))
    .filter((v) => (!state || v.state === state) && (!kind || v.kind === kind));
}

/** 可以照著說的一句：點了就帶到「交代」。tag、note 是上面那行小字（示範什麼） */
export const SayRow = (text, onTap, { tag = "", note = "" } = {}) => html`<button class="cx-say" type="button" @click=${onTap}>
  <span class="col grow g1">${tag ? html`<span class="cx-say-k"><b class="tag">${tag}</b>${note}</span>` : null}<b class="t-title">${text}</b></span>
  <span class="cx-go">${tag ? null : "去說"}${icon(tag ? "arrow-ur" : "arrow-r", "ic-sm")}</span>
</button>`;

/** 狀態的小標：進行中／等你／卡住了／完成／排隊中／暫停中 */
export function StateChip(state) {
  const st = TASK_STATE[state] || TASK_STATE.queued;
  return StateTag(st.cls, st.label);
}

/** 輕重緩急的小標：急・重要／重要／急／不急 */
export function LevelBadge(level) {
  return StateTag(level === "P1" ? "is-stuck" : "", (LEVEL[level] || LEVEL.P4).label);
}

/**
 * 正式版才出現的那一條：還沒有 AI 接上、很久沒人來領、別支手機在分配（什麼時候出現、寫什麼在 data/work.js 的 linkNote）。
 * 接上了就自己不見（rest：還有哪幾家沒接也寫出來）；預覽版整個都是示範，不用另外講。
 */
export function SimNote({ rest = false } = {}) {
  if (!LIVE) return null;
  const box = html`<div class="sim-box"></div>`;
  let was = "", seen = false;
  const draw = () => {
    if (box.isConnected) seen = true; else if (seen) { off(); clearInterval(timer); return; }      // 那一頁收掉了
    const x = linkNote() || (rest ? restNote() : null), now = JSON.stringify(x);
    if (now === was) return;
    was = now;
    mount(box, x && html`<div class="sim-note">${icon(x.go === "mine" ? "phone" : "info")}<span class="grow"><b>${x.b}</b>${x.t}</span>
      <button class="btn btn-soft btn-sm" type="button" @click=${x.go === "link" ? () => nav.push("link") : (e) => { e.currentTarget.disabled = true; import("./link.js").then((m) => m.linkMine()).finally(() => { was = ""; draw(); }); }}>${x.label}</button></div>`);
  };
  const off = link.subscribe(draw), timer = setInterval(draw, 60e3);      // 「三小時沒來」是時間到了才變的，不會有人通知
  draw();
  return box;
}
/** 示範時間的按鈕（暫停、繼續）：正式版的時間就是真的時間，不用 */
export const isLive = !!LIVE;

/**
 * 按了馬上算數，不再問一次「確定嗎」；想反悔就按提示上的「復原」（6 秒）。
 * back＝引擎回傳的復原資料：規則變回原本的樣子，因此開始做的停下來再等你；已經做完的收不回來。
 */
export function undoable(text, back, ic = "check") {
  toast(text, back ? { icon: ic, action: "復原", onAction: () => {
    const n = undoRules(back);
    toast(n ? `改回來了，${n} 件停下來再等你` : back.steps.length ? "改回來了，已經做完的收不回來" : "改回來了", { icon: "undo" });
  } } : { icon: ic });
}
/** 技能的開關：按了馬上算數（因此不用問的馬上開始），提示上可以復原 */
export function flipSkill(k, on) {
  const back = toggleSkill(k.id), n = on ? back.steps.length : 0, later = on && getSkill(k.id)?.from ? periodText(getSkill(k.id)) : "";
  undoable(on ? `「${k.name}」${later ? `${later}，` : ""}照著做${n ? `，等你的 ${n} 件也開始了` : ""}` : `「${k.name}」先不照做`, back, "book");
}
/** 沒按就開始的：說一聲「開始做了」；說錯了，提示上可以馬上收回。got＝handOver 的結果（started 填好了）；then＝收回之後畫面要做的事 */
export function tellStarted(got, then) {
  const r = got.started, fresh = got.skills?.some((k) => !k.again), noted = got.notes?.some((n) => !n.again);
  toast(r.recurring ? (r.was ? `改好了，${everyText(r.recurring.rule.every)}做一次` : r.again ? "這個固定排程本來就有" : "排好了，時間到自己做") : fresh ? "規矩記住了，事也開始做了" : noted ? "記住了，事也開始做了" : "開始做了",
    { icon: r.recurring ? "calendar" : "bolt", action: "復原", onAction: () => { toast(takeBack(got), { icon: "undo" }); then?.(); } });
}

/** 示範時間的文字：「14:32」 */
export const clockText = (now = clockNow()) => hm(now);
/** 相對現在的說法（用調度台的示範時間算） */
export const when = (t, now = clockNow()) => rel(t, now);

/** 會來不及、卡住的提醒（照任務找） */
export function warningsOf(taskId) {
  return plan().warnings.filter((w) => !taskId || w.taskId === taskId);
}

/** 手還在滑的時候不重畫（整頁重畫會頓一下），停下來 150 毫秒馬上補；沒在滑就立刻做。等的時候又來幾次，只做最後一次 */
export function calmly(box, { rest = 150, now = () => performance.now() } = {}) {
  let last = -1e9, todo = null, timer = 0;
  const roll = () => { last = now(); };
  box?.addEventListener("scroll", roll, { passive: true });
  const go = () => {
    const left = rest - (now() - last);
    if (left > 0) { timer = setTimeout(go, left); return; }
    const f = todo;
    todo = null; timer = 0;
    f?.();
  };
  return {
    run(fn) { todo = fn; if (!timer) go(); },
    waiting: () => !!todo,
    stop() { clearTimeout(timer); todo = null; timer = 0; box?.removeEventListener("scroll", roll); },
  };
}

/** 畫面要跟著調度台的資料變：內容有變才整頁重畫；只有時間在走就呼叫 onClock（改一下時鐘文字就好） */
export function follow(el, { onClock } = {}, refresh) {
  let rev = desk.get().rev;
  const calm = calmly(el.scrollEl);
  const off = desk.subscribe((s) => {
    if (s.rev !== rev) { rev = s.rev; calm.run(() => refresh?.()); } else if (!calm.waiting()) onClock?.(s.clock);
  });
  const prev = el.onDestroy;
  el.onDestroy = () => { off(); calm.stop(); prev?.(); };
  return el;
}

/** 「進度」這個分頁有兩面，放在導覽列左邊讓他換：樹狀圖（做到哪）｜排程（接下來做什麼） */
export const Faces = (on) => html`<div class="faces" role="group" aria-label="進度">${[["tree", "樹狀圖"], ["schedule", "排程"]].map(([id, label]) =>
  html`<button class="chip ${id === on ? "is-on" : ""}" type="button" aria-pressed=${String(id === on)} @click=${() => nav.tab(id)}>${label}</button>`)}</div>`;

export { taskState, getModule, icon };
