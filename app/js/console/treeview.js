// ZOARÉ 調度台 — 樹狀圖的畫法（只管畫，不管資料從哪來）。整張桌面是一塊切割墊，每件事是一張報表紙：
//   TreeMap   夾在最上面那張：你 → 調度員 → 交代的事／排程的事，每件事一格，一眼看出哪裡在做、哪裡在等你
//   Job       一件事：平常折成一條（底色＝狀態：藍＝在做、黃＝等你、紅＝卡住、白＝排隊或做完），點一下整張攤開
//   StepTree  攤開後的樹：調度員 → 一段一段的站，同一段的並排（同時在做），做完的蓋「完成」章。任務頁、交代的方案也用這個
import { html, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Stamp, Binder } from "../core/print.js";
import { hasCut, shotSrc } from "../core/shot.js";
import { chiefName, getAi, botOf, teamOf, teamText } from "../data/crew.js";
import { ChiefFace, BotFace } from "./botface.js";
import { FaceOf, FACE } from "./team.js";

/** 一件事的狀態 → 畫面上的說法與樣式（pg＝那張紙的顏色） */
export const TASK_STATE = {
  running: { label: "進行中", cls: "is-run", pg: "sky" },
  waiting: { label: "等你", cls: "is-need", pg: "lemon" },
  stuck: { label: "卡住了", cls: "is-stuck", pg: "alt" },
  done: { label: "完成", cls: "is-done", pg: "paper" },
  queued: { label: "排隊中", cls: "is-wait", pg: "paper" },
  paused: { label: "暫停中", cls: "is-wait", pg: "paper" },
};
/** 一站的狀態 → 站點的樣式（對應 components.css 的 .station） */
export const STEP_CLS = { done: "is-done", run: "is-now", wait: "is-need", stuck: "is-stuck", todo: "is-wait" };
/** 輕重緩急 → 白話與徽章顏色 */
export const LEVEL = {
  P1: { label: "急・重要", hint: "馬上做", badge: "badge-hot" },
  P2: { label: "重要", hint: "排時間做", badge: "badge-action" },
  P3: { label: "急", hint: "派出去快做", badge: "badge-need" },
  P4: { label: "不急", hint: "有空再做", badge: "badge-mute" },
};

const stateOf = (t) => TASK_STATE[t.state] || TASK_STATE.queued;

/* ------------------------------------------------------------------ 最上面那張：地圖 */

/** branches＝[{ id, label, short, tasks }]；一件事一格。點一整列會呼叫 onBranch(branch)；busy＝正在做事的 bot */
export function TreeMap({ branches, dispatcher, busy = [], onBranch, onChief }) {
  const MAX = 9, run = branches.some((b) => b.tasks.some((t) => t.state === "running"));
  const Row = (b) => {
    const n = (st) => b.tasks.filter((t) => t.state === st).length, wait = n("waiting"), stuck = n("stuck");
    return html`<button class="tm-row" type="button" @click=${() => onBranch?.(b)}>
      <b class="tm-name">${b.short || b.label}<span class="fat">${b.tasks.length}</span><span class="sr-only"> 件${wait ? `，${wait} 件等你` : ""}${stuck ? `，${stuck} 件卡住` : ""}。點一下看這一枝</span></b>
      <span class="tm-cells" aria-hidden="true">${b.tasks.slice(0, MAX).map((t) => html`<i class=${`tm-c ${stateOf(t).cls}`}>${t.state === "done" ? icon("check", "ic-xs") : null}</i>`)}${b.tasks.length > MAX ? html`<span class="t-micro">+${b.tasks.length - MAX}</span>` : null}${b.tasks.length ? null : html`<span class="t-micro">目前沒有</span>`}</span>
    </button>`;
  };
  return html`<section class="tm form on-desk pg-paper" aria-label="任務地圖"><span class="form-p"></span>
    <div class="tm-in">
      <span class="tm-you" aria-hidden="true">你</span>
      <i class="tm-l is-a ${run ? "is-live" : ""}" aria-hidden="true"></i>
      <button class="tm-chief" type="button" aria-label=${`${chiefName()}，${dispatcher}。${busy.length} 個 bot 正在做，點一下去看`} @click=${() => onChief?.()}>${ChiefFace({ state: run ? "work" : "idle", cls: "tm-face" })}<b class="clamp-1">${chiefName()}</b></button>
      ${svg`<svg class=${`tm-l is-b ${run ? "is-live" : ""}`} viewBox="0 0 26 88" preserveAspectRatio="none" aria-hidden="true"><path d="M0 44H13M13 22V66M13 22H26M13 66H26" /></svg>`}
      <div class="tm-rows">${branches.slice(0, 2).map(Row)}</div>
    </div>
    <button class="tm-say" type="button" @click=${() => onChief?.()}><span class="grow">${dispatcher}</span>${busy.length ? html`<b class="nowrap">${busy.length} 個 bot 在做</b>` : html`<b class="nowrap">看 bot</b>`}${icon("chev-r", "ic-xs")}</button>
  </section>`;
}

/* ------------------------------------------------------------------ 樹 */

// 正在做的那一站，做到哪看得到：寫字的一行一行印出來、做圖的從左印到右、其他的一格一格填滿。--p＝做到幾成
const TEXT = new Set(["cs", "copy", "post", "blast", "quote", "report"]), IMAGE = new Set(["poster", "catalog"]);
const LINES = [[74, 9], [100, 3.5], [88, 3.5], [96, 3.5], [58, 3.5]];
function Work(s) {
  if (IMAGE.has(s.module)) return html`<span class="st-proof" aria-hidden="true"><img src=${shotSrc({ id: hasCut({ id: "p046" }) ? "p046" : "" })} alt=""><i></i></span>`;
  if (TEXT.has(s.module)) return html`<span class="st-greek" aria-hidden="true">${LINES.map(([w, h], i) => html`<i style=${`--l:${i};width:${w}%;height:${h}px`}></i>`)}</span>`;
  return html`<span class="st-boxes" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => html`<i style=${`--l:${i}`}></i>`)}</span>`;
}
const WORD = { wait: "等你同意", stuck: "卡住了", todo: "還沒輪到", run: "正在做", done: "做完了" };

/** 一站：做什麼（大字）＋哪個 bot、哪一家的 AI；做完的蓋章，正在做的看得到做到哪 */
function Node(s, { ready, half, fresh, onStep }) {
  const bot = botOf(s.module), ai = getAi(bot?.ai), st = ready ? "ready" : s.state;
  const who = [bot && bot.name !== s.name ? bot.name : "", ai?.name && ai.name !== bot?.name ? ai.name : ""].filter(Boolean).join("・");
  const note = ready ? (s.gate ? "做之前先問你" : s.when || "") : s.state === "run" ? s.when || WORD.run : s.state === "wait" ? (s.gateText ? `${WORD.wait}：${s.gateText}` : WORD.wait) : s.state === "done" ? s.out || s.when : s.state === "stuck" ? s.out || WORD.stuck : s.when ? s.when : WORD.todo;
  const inner = html`<span class="st-face">${FaceOf(s.module, { state: ready ? "idle" : s.state, size: "" })}</span>
    <span class="st-t"><b class="st-fn">${s.name}</b>${who ? html`<span class="st-ai">${who}</span>` : null}</span>
    ${st === "run" ? Work(s) : null}
    ${note ? html`<span class="st-note ${half ? "clamp-2" : "clamp-3"}">${note}</span>` : null}
    ${st === "done" ? Stamp("完成", { size: half ? "sm" : "", slam: fresh, tilt: half ? -7 : -8 }) : null}`;
  const cls = `st-node is-${st} ${s.gate && ready ? "is-ask" : ""}`;
  // 畫面上看得到的字（做什麼、誰做、備註）照著唸；看顏色才知道的狀態另外補一句
  const say = ready || note.includes(WORD[s.state] || "－") || st === "done" ? "" : `，${WORD[s.state] || ""}`;
  return onStep
    ? html`<button class=${cls} type="button" data-step=${s.id} style=${`--p:${s.pct || 0}`} @click=${() => onStep(s)}>${inner}${say ? html`<span class="sr-only">${say}</span>` : null}</button>`
    : html`<div class=${cls} data-step=${s.id} style=${`--p:${s.pct || 0}`}>${inner}</div>`;
}

/**
 * 一件事的樹。task＝viewOf() 的結果。
 *   ready   還沒開始的方案（交代的那一頁）：大家都醒著等出動
 *   chief   最上面要不要畫調度員（預設要）
 *   fresh   剛剛做完的站的代號（Set）：印章會蓋下去
 *   onStep  點一站
 */
export function StepTree(task, { ready = false, chief = true, fresh = null, onStep } = {}) {
  const stages = [];
  task.steps.forEach((s, i) => { (stages[s.stage ?? i] ||= []).push(s); });
  const team = new Set(task.steps.map((s) => botOf(s.module)?.id).filter(Boolean)).size;
  return html`<div class="st" role="group" aria-label=${`${chiefName()}分給 ${team} 個 bot，${task.steps.length} 站`}>
    ${chief ? html`<div class="st-top"><span class="st-cap"><b>${chiefName()}</b>　分給 ${team} 個 bot</span><span class="st-chief">${ChiefFace({ state: !ready && task.state === "running" ? "work" : "idle" })}</span></div>` : null}
    <ol class="st-list">${stages.filter(Boolean).map((stage) => {
      const many = stage.length > 1, going = stage.filter((s) => s.state === "run").length;
      return html`<li class="st-stage ${many ? "is-many" : ""}">
        ${many ? html`<span class="st-with">${going > 1 ? "同時在做" : "同時做"}</span>` : null}
        ${stage.map((s) => Node(s, { ready, half: many, fresh: fresh?.has(s.id), onStep }))}
      </li>`;
    })}</ol>
  </div>`;
}

/** 正在做的站往前走一點（只改 --p，不重畫）。views＝這一刻的每件事 */
export function tickSteps(root, views) {
  for (const v of views) for (const s of v.steps) if (s.state === "run") root.querySelector(`[data-task="${v.id}"] .st-node[data-step="${s.id}"]`)?.style.setProperty("--p", s.pct.toFixed(3));
}

/* ------------------------------------------------------------------ 一件事 */

/** 折起來時露出來的臉：正在做的、等你的、卡住的先；都還沒開始就是下一個上場的 */
function facesOf(t) {
  const team = teamOf(t), rank = { run: 0, wait: 1, stuck: 2, todo: 3, done: 4 };
  const on = team.filter((x) => ["run", "wait", "stuck"].includes(x.state));
  return (on.length ? on : [...team].sort((a, b) => rank[a.state] - rank[b.state])).slice(0, 2);
}

/** o＝{ expanded:Set, fresh, first（第一件等你的事）, raw(t), onToggle, onOpen } */
export function Job(t, o) {
  const st = stateOf(t), open = o.expanded.has(t.id), lv = LEVEL[t.level] || LEVEL.P4, faces = facesOf(t);
  const ask = t.state === "waiting", raw = o.raw?.(t) || t.title;
  return html`<li class="tv-task ${st.cls} ${open ? "is-open" : ""}" data-task=${t.id}>
    <div class="tv-strip form on-desk pg-${st.pg}"><span class="form-p"></span>
      <button class="tv-main" type="button" aria-expanded=${String(open)} @click=${() => o.onToggle?.(t.id)}>
        <span class="tv-faces n-${faces.length}" aria-hidden="true">${faces.map((x) => BotFace(x.bot, { state: FACE[x.state] || "idle", size: "" }))}</span>
        <span class="tv-txt">
          <span class="tv-meta">${t.recur ? html`<b>${t.recur}</b>` : html`<b>${lv.label}</b>`}<span>${t.etaText || st.label}</span></span>
          <b class="tv-title clamp-2">${t.title}</b>
          <span class="tv-sub">${teamText(t).replace("・", "　") || st.label}</span>
        </span>
        <span class="tv-segs" aria-hidden="true">${t.steps.map((s) => html`<i class=${`is-${s.state}`}></i>`)}<b>${t.steps.length} 站</b>${icon("chev-d", "ic-xs")}</span>
      </button>
      ${t.state === "done" ? Stamp("完成", { size: "sm", slam: !!o.fresh?.size && t.steps.some((s) => o.fresh.has(s.id)) }) : null}
      ${ask ? Binder("left:20px;top:-23px") : null}
    </div>
    ${open ? html`<div class="tv-paper form on-desk pg-paper"><span class="form-p"></span>
      <div class="tv-in">
        <p class="tv-said"><b class="t-over">${t.recur ? "排程" : "你說"}</b><q>${raw}</q></p>
        ${StepTree(t, { fresh: o.fresh })}
        <button class="btn ${ask && o.first === t.id ? "btn-primary" : "btn-ghost"} btn-block" type="button" @click=${() => o.onOpen?.(t)}>${ask ? "看過再同意" : t.state === "stuck" ? "看哪裡卡住" : "看細節"}</button>
      </div>
    </div>` : null}
  </li>`;
}

/** 下半部：一枝一枝（交代的事／排程的事），每件事一張紙 */
export function TreeList({ branches }, o) {
  const first = branches.flatMap((b) => b.tasks).find((t) => t.state === "waiting")?.id;
  return branches.map((b) => {
    const closed = o.collapsed.has(b.id);
    return html`<section class="tv-branch ${closed ? "is-closed" : ""}" data-branch=${b.id}>
      <button class="tv-bhead" type="button" aria-expanded=${String(!closed)} @click=${() => o.onBranch?.(b.id)}>
        <b class="t-h1">${b.label}</b><span class="fat">${b.tasks.length}</span><span class="grow"></span><span class="t-name">${b.hint}</span>${icon("chev-d", "ic-sm tv-chev")}
      </button>
      ${closed ? null : b.tasks.length ? html`<ol class="tv-tasks">${b.tasks.map((t) => Job(t, { ...o, first }))}</ol>` : html`<p class="t-name tv-none">這裡目前沒有事情。</p>`}
    </section>`;
  });
}
