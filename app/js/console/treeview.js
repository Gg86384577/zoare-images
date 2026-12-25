// ZOARÉ 調度台 — 樹狀圖的畫法（只管畫，不管資料從哪來）：
//   TreeMap   最上面的地圖：你 → 調度員 → 交代的事／排程的事，每件事一個圓點，一眼看出哪裡在做、哪裡在等你
//   JobLine   一件事的一行：誰在做、什麼事、幾個 bot、走到第幾站（總覽也用這一行）
//   Job       一件事：平常是一行，點一下往下攤開整棵樹
//   StepTree  攤開後的樹：調度員往下長出一站一站，同一段的並排（同時在做）。任務頁、交代的方案也用這個
import { html, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { chiefName, getAi, whoDoes, teamOf, teamText } from "../data/crew.js";
import { ChiefFace, BotFace } from "./botface.js";
import { FaceOf, FACE, stagesIn } from "./team.js";

/** 一件事的狀態 → 畫面上的說法與樣式（pg＝那一塊的顏色） */
export const TASK_STATE = {
  running: { label: "進行中", cls: "is-run", pg: "sky" },
  waiting: { label: "等你", cls: "is-need", pg: "lemon" },
  stuck: { label: "卡住了", cls: "is-stuck", pg: "alt" },
  done: { label: "完成", cls: "is-done", pg: "paper" },
  queued: { label: "排隊中", cls: "is-wait", pg: "paper" },
  paused: { label: "暫停中", cls: "is-wait", pg: "paper" },
};
/** 一站的狀態 → 小標的樣式和說法 */
export const STEP_CLS = { done: "is-done", run: "is-run", wait: "is-need", stuck: "is-stuck", todo: "is-wait" };
export const STEP_WORD = { done: "完成", run: "正在做", wait: "等你", stuck: "卡住了", todo: "還沒輪到" };
/** 輕重緩急 → 白話 */
export const LEVEL = {
  P1: { label: "急・重要", hint: "馬上做" },
  P2: { label: "重要", hint: "排時間做" },
  P3: { label: "急", hint: "派出去快做" },
  P4: { label: "不急", hint: "有空再做" },
};

const stateOf = (t) => TASK_STATE[t.state] || TASK_STATE.queued;

/** 狀態的小標：一個圓點＋兩三個字。顏色只出現在這裡，不鋪滿整塊 */
export const StateTag = (cls, label) => html`<span class=${`cx-tag ${cls}`}>${cls === "is-done" ? icon("check", "ic-xs") : null}${label}</span>`;

/* ------------------------------------------------------------------ 最上面的地圖 */

/** 地圖上的一枝：名字、幾件、每件一個點、旁白多唸的 */
export function mapRow(b, most = 8) {
  const n = (st) => b.tasks.filter((t) => t.state === st).length, wait = n("waiting"), stuck = n("stuck"), all = b.tasks.length;
  return { name: b.short || b.label, n: all, dots: b.tasks.slice(0, most).map((t) => stateOf(t).cls), more: Math.max(0, all - most), say: `件${wait ? `，${wait} 件等你` : ""}${stuck ? `，${stuck} 件卡住` : ""}。點一下看這一枝` };
}
/** 有沒有事正在跑（線會動）、調度員旁邊那顆按鈕的字 */
export const mapRuns = (branches) => branches.some((b) => b.tasks.some((t) => t.state === "running"));
export const busyText = (n) => (n ? `${n} 個 bot 在做` : "看 bot");

/** branches＝[{ id, label, short, tasks }]；一件事一個圓點。點一整列會呼叫 onBranch(branch)；busy＝正在做事的 bot */
export function TreeMap({ branches, dispatcher, busy = [], onBranch, onChief }) {
  const run = mapRuns(branches);
  const Row = (b) => {
    const x = mapRow(b);
    return html`<button class="tm-row" type="button" @click=${() => onBranch?.(b)}>
      <b class="tm-name">${x.name}<span class="num"> ${x.n}</span><span class="sr-only"> ${x.say}</span></b>
      <span class="tm-cells" aria-hidden="true">${x.dots.map((cls) => html`<i class=${`tm-c ${cls}`}></i>`)}${x.more ? html`<span class="t-micro">+${x.more}</span>` : null}${x.n ? null : html`<span class="t-micro t-2">目前沒有</span>`}</span>
    </button>`;
  };
  return html`<section class="tm" aria-label="任務地圖">
    <div class="tm-in">
      <span class="tm-you" aria-hidden="true">你</span>
      <i class=${`tm-l is-a ${run ? "is-live" : ""}`} aria-hidden="true"></i>
      <button class="tm-chief" type="button" aria-label=${`${chiefName()}，${dispatcher}。${busy.length} 個 bot 正在做，點一下去看`} @click=${() => onChief?.()}>${ChiefFace({ state: run ? "work" : "idle", cls: "tm-face" })}<b class="clamp-1">${chiefName()}</b></button>
      ${svg`<svg class=${`tm-l is-b ${run ? "is-live" : ""}`} viewBox="0 0 26 88" aria-hidden="true"><path d="M0 44H4Q13 44 13 35V31Q13 22 22 22H26M4 44Q13 44 13 53V57Q13 66 22 66H26" /></svg>`}
      <div class="tm-rows">${branches.slice(0, 2).map(Row)}</div>
    </div>
    <button class="tm-say" type="button" @click=${() => onChief?.()}><span class="grow">${dispatcher}</span><b class="nowrap">${busyText(busy.length)}</b>${icon("chev-r", "ic-xs")}</button>
  </section>`;
}

/* ------------------------------------------------------------------ 樹 */

/** 一站的小標 [樣式, 字]。遇到問題、有別的 bot 來幫的時候寫「一起解決」 */
export function nodeTag(s, ready) {
  if (ready) return s.gate ? ["is-need", "先問你"] : s.freed ? ["", "不用問你"] : null;
  if (s.fix) return ["is-run", s.fix.who === s.module ? "正在改" : "一起解決"];
  return s.soon ? ["is-wait", "等人來幫"] : [STEP_CLS[s.state] || "is-wait", STEP_WORD[s.state] || STEP_WORD.todo];
}
/** 一站要寫的字：誰做的、小標、一行說明、去哪個專案、誰來幫、怎麼解決的 */
export function nodeOf(s, { ready = false, look } = {}) {
  const bot = whoDoes(s), ai = getAi(bot?.ai), fix = ready ? null : s.fix, solved = ready || fix ? null : s.fixed[s.fixed.length - 1];
  return {
    who: [bot && bot.name !== s.name ? bot.name : "", ai?.name && ai.name !== bot?.name ? ai.name : ""].filter(Boolean).join("・"),
    tag: nodeTag(s, ready),
    note: fix ? `遇到問題：${fix.why}` : s.soon ? `遇到問題：${s.out}` : ready || s.state === "run" || s.state === "todo" ? s.when || "" : s.state === "wait" ? s.gateText || "" : s.state === "done" ? s.out || s.when || "" : s.out || "",
    at: ready || fix || s.soon ? "" : look?.(s) || "",
    fix, solved: solved ? (solved.ai ? `遇到問題，換人做：${solved.done}` : `遇到問題，自己解決了：${solved.done}`) : "",
  };
}

/** 一站：哪個 bot、做什麼、做到哪；遇到問題的，下面多一行誰來幫、怎麼解決 */
function Node(s, { ready, half, onStep, look }) {
  const st = ready ? "ready" : s.state, { who, tag, note, at, fix, solved } = nodeOf(s, { ready, look });
  const inner = html`<span class="st-face">${FaceOf(s, { state: ready ? "idle" : s.state, size: "" })}</span>
    <span class="st-t"><b class="st-fn">${s.name}</b>${who ? html`<span class="st-ai">${who}</span>` : null}</span>
    ${tag ? StateTag(...tag) : null}
    ${note ? html`<span class="st-note ${half ? "clamp-2" : "clamp-3"}">${note}</span>` : null}
    ${at ? html`<span class="st-note st-at">${icon("folder", "ic-xs")}<span>${at}</span></span>` : null}
    ${fix ? html`<span class="st-fix">${FaceOf(fix.who, { state: "run", size: "" })}<span>${fix.text}</span></span>` : null}
    ${solved ? html`<span class="st-note st-solved">${icon("check", "ic-xs")}<span>${solved}</span></span>` : null}
    ${st === "run" ? html`<span class=${`st-bar ${s.pct === null ? "is-open" : ""}`} aria-hidden="true"><i></i></span>` : null}`;
  const cls = `st-node is-${st}`, style = `--p:${s.pct || 0}`;
  return onStep
    ? html`<button class=${cls} type="button" data-step=${s.id} style=${style} @click=${() => onStep(s)}>${inner}</button>`
    : html`<div class=${cls} data-step=${s.id} style=${style}>${inner}</div>`;
}

/** 一段的狀態：線走到這裡了沒 */
export const stageState = (stage) => ["stuck", "wait", "run"].find((k) => stage.some((s) => s.state === k)) || (stage.every((s) => s.state === "done") ? "done" : "todo");

/** 分給幾個 bot、同一段的上面那行小字 */
export const teamSize = (task) => new Set(task.steps.map((s) => whoDoes(s)?.id).filter(Boolean)).size;
export const withText = (stage) => (stage.filter((s) => s.state === "run").length > 1 ? "同時在做" : "同時做");

/**
 * 一件事的樹。task＝viewOf() 的結果。
 *   ready   還沒開始的方案（交代的那一頁）：大家都醒著等出動
 *   chief   最上面要不要畫調度員（預設要）
 *   fresh   剛剛做完的站的代號（Set）：小標會彈一下
 *   onStep  點一站
 *   look    這一站去哪個專案找、東西放哪（一句小字，沒有就不寫）
 */
export function StepTree(task, { ready = false, chief = true, fresh = null, onStep, look } = {}) {
  const stages = stagesIn(task.steps), team = teamSize(task);
  return html`<div class="st" role="group" aria-label=${`${chiefName()}分給 ${team} 個 bot，${task.steps.length} 站`}>
    ${chief ? html`<div class="st-top"><span class="st-chief">${ChiefFace({ state: !ready && task.state === "running" ? "work" : "idle", size: "" })}</span><b class="st-cap">${chiefName()}</b><span class="t-caption t-2">分給 ${team} 個 bot</span></div>` : null}
    <ol class="st-list">${stages.map((stage) => {
      const many = stage.length > 1;
      return html`<li class=${`st-stage is-${ready ? "todo" : stageState(stage)} ${many ? "is-many" : ""} ${stage.some((s) => fresh?.has(s.id)) ? "is-fresh" : ""}`}>
        ${many ? html`<span class="st-with">${withText(stage)}</span>` : null}
        ${stage.map((s) => Node(s, { ready, half: many, onStep, look }))}
      </li>`;
    })}</ol>
  </div>`;
}

/** 正在做的站往前走一點（只改 --p，不重畫）。views＝這一刻的每件事 */
export function tickSteps(root, views) {
  for (const v of views) for (const s of v.steps) if (s.state === "run" && s.pct !== null) root.querySelector(`[data-task="${v.id}"] .st-node[data-step="${s.id}"]`)?.style.setProperty("--p", s.pct.toFixed(3));
}

/* ------------------------------------------------------------------ 一件事 */

/** 這一行露出來的臉：正在做的、等你的、卡住的先；都還沒開始就是下一個上場的 */
export function faceOfTask(t) {
  const team = teamOf(t), rank = { run: 0, wait: 1, stuck: 2, todo: 3, done: 4 };
  return [...team].sort((a, b) => rank[a.state] - rank[b.state])[0];
}

/** 走到第幾站：一站一小段 */
export const Segs = (t) => html`<span class="tv-segs" aria-hidden="true">${t.steps.map((s) => html`<i class=${`is-${s.state}`} data-seg=${s.id}></i>`)}</span>`;

/** 一件事的一行要寫的字：多急（或哪個固定排程）、什麼時候好、小標、幾個 bot、露出來的臉 */
export function jobOf(t) {
  const st = stateOf(t), x = faceOfTask(t), fix = t.steps.find((s) => s.fix)?.fix;
  return { lead: t.recur || (LEVEL[t.level] || LEVEL.P4).label, eta: t.etaText || st.label, tag: [st.cls, st.label], sub: fix ? fix.text : teamText(t) || st.label, bot: x?.bot || null, face: x ? FACE[x.state] || "idle" : "" };
}
/** 一件事的一行（放在按鈕裡） */
export function JobLine(t, { chev = "chev-r" } = {}) {
  const x = jobOf(t);
  return html`<span class="tv-face" aria-hidden="true">${x.bot ? BotFace(x.bot, { state: x.face, size: "" }) : null}</span>
    <span class="tv-txt">
      <span class="tv-meta"><span class="clamp-1">${x.lead}・<span data-eta=${t.id}>${x.eta}</span></span>${StateTag(...x.tag)}</span>
      <b class="tv-title clamp-2">${t.title}</b>
      <span class="tv-sub">${x.sub}</span>
      ${Segs(t)}
    </span>${icon(chev, "ic-sm tv-go")}`;
}

/** 攤開之後那顆「看這件事」的按鈕寫什麼 */
export const openText = (t) => (t.state === "waiting" ? "看過再同意" : t.state === "stuck" ? "看哪裡卡住" : "看細節");

/** o＝{ expanded:Set, fresh, first（第一件等你的事）, raw(t), look(站), onToggle, onOpen, onAlways } */
export function Job(t, o) {
  const open = o.expanded.has(t.id), ask = t.state === "waiting", raw = o.raw?.(t) || t.title;
  return html`<li class=${`tv-task ${stateOf(t).cls} ${open ? "is-open" : ""}`} data-task=${t.id}>
    <button class="tv-main" type="button" aria-expanded=${String(open)} @click=${() => o.onToggle?.(t.id)}>${JobLine(t, { chev: "chev-d" })}</button>
    ${open ? html`<div class="tv-paper soft-box">
      <p class="tv-said"><span class="t-caption t-2">${t.recur ? "固定排程" : "你說"}</span><q>${raw}</q></p>
      ${StepTree(t, { fresh: o.fresh, look: o.look && ((s) => o.look(s, t)) })}
      <div class="tv-acts">${ask ? html`<button class="btn btn-soft" type="button" @click=${() => o.onAlways?.(t)}>以後都同意</button>` : null}
        <button class="btn ${ask && o.first === t.id ? "btn-primary" : "btn-soft"}" type="button" @click=${() => o.onOpen?.(t)}>${openText(t)}</button></div>
    </div>` : null}
  </li>`;
}

/** 下半部：一枝一枝（交代的事／排程的事），每件事一行 */
export function TreeList({ branches }, o) {
  const first = branches.flatMap((b) => b.tasks).find((t) => t.state === "waiting")?.id;
  return branches.map((b) => {
    const closed = o.collapsed.has(b.id);
    return html`<section class="section part tv-branch ${closed ? "is-closed" : ""}" data-branch=${b.id}>
      <button class="tv-bhead" type="button" aria-expanded=${String(!closed)} @click=${() => o.onBranch?.(b.id)}>
        <b class="t-h1">${b.label}<span class="num">${b.tasks.length}</span></b><span class="grow"></span><span class="t-caption t-2">${b.hint}</span>${icon("chev-d", "ic-sm tv-chev")}
      </button>
      ${closed ? null : b.tasks.length ? html`<ol class="tv-tasks">${b.tasks.map((t) => Job(t, { ...o, first }))}</ol>` : html`<p class="t-body t-2 tv-none">這裡目前沒有事情。</p>`}
    </section>`;
  });
}
