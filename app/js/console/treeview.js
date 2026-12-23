// ZOARÉ 調度台 — 樹狀圖的畫法（只管畫，不管資料從哪來）
// 上半部「地圖」：你 → 調度員 → 交代的任務／排程任務，每件事一顆燈，一眼看出哪裡在跑、哪裡在等你。
// 下半部「樹」：一條主幹往下長，每件事是一根分枝，分枝上坐著做這件事的 bot：一張臉是一站，做到哪、誰在做都看得到。
import { html, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { chiefName, getAi, botOf } from "../data/crew.js";
import { ChiefFace, BotFace } from "./botface.js";
import { TeamStrip, TeamLine, AiTag, FaceOf } from "./team.js";

/** 一件事的狀態 → 畫面上的說法與樣式 */
export const TASK_STATE = {
  running: { label: "進行中", cls: "is-run" },
  waiting: { label: "等你", cls: "is-need" },
  stuck: { label: "卡住了", cls: "is-stuck" },
  done: { label: "完成", cls: "is-done" },
  queued: { label: "排隊中", cls: "is-wait" },
  paused: { label: "暫停中", cls: "is-wait" },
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

/* ------------------------------------------------------------------ 地圖 */

/** 上半部的地圖。branches＝[{ id, label, tasks }]；一件事一顆燈。點一整列（交代／排程）會呼叫 onBranch(branch) */
export function TreeMap({ branches, summary, onBranch }) {
  const W = 350, H = 172;
  const rows = [46, 126];
  const MAX = 7;
  const anyRun = branches.some((b) => b.tasks.some((t) => t.state === "running"));
  const parts = [];
  // 你 → 調度員
  parts.push(svg`<path class="tm-link ${anyRun ? "is-flow" : ""}" d="M50 86 H 92" />`);
  branches.slice(0, 2).forEach((b, i) => {
    const y = rows[i];
    const run = b.tasks.some((t) => t.state === "running");
    const need = b.tasks.some((t) => t.state === "waiting");
    parts.push(svg`<path class="tm-link ${run ? "is-flow" : need ? "is-need" : ""}" d="M136 86 C 164 86, 150 ${y}, 178 ${y}" />`);
    parts.push(svg`<path class="tm-link" d="M232 ${y} H 246" />`);
    const shown = b.tasks.slice(0, MAX);
    const nNeed = b.tasks.filter((t) => t.state === "waiting").length, nStuck = b.tasks.filter((t) => t.state === "stuck").length;
    const say = `${b.label}：${b.tasks.length} 件${nNeed ? `，${nNeed} 件等你` : ""}${nStuck ? `，${nStuck} 件卡住` : ""}。點一下看這一枝`;
    const go = () => onBranch?.(b);
    // 整列是一顆按鈕（夠大、好按）；燈只是顯示每件事的狀態
    parts.push(svg`<g class="tm-row" role="button" tabindex="0" aria-label=${say} @click=${go} @keydown=${(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }}>
      <rect class="tm-hit" x="172" y=${y - 26} width="174" height="52" rx="18" />
      <g class="tm-branch"><rect x="178" y=${y - 15} width="54" height="30" rx="15" /><text x="205" y=${y + 4.5}>${b.short || b.label}</text></g>
      ${shown.map((t, k) => {
        const x = 254 + k * 14;
        return svg`<g class="tm-dot ${stateOf(t).cls}"><circle class="tm-ring" cx=${x} cy=${y} r="5" /><circle class="tm-core" cx=${x} cy=${y} r="5" /></g>`;
      })}
      ${b.tasks.length > MAX ? svg`<text class="tm-more" x=${254 + MAX * 14 - 4} y=${y + 4}>+${b.tasks.length - MAX}</text>` : null}
      ${!b.tasks.length ? svg`<text class="tm-more" x="254" y=${y + 4}>目前沒有</text>` : null}
    </g>`);
  });
  const chief = [...chiefName()];
  return html`<figure class="tm glass fx-rise" aria-label="任務地圖">
    <div class="tm-map">
      ${svg`<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="你交代的事和排程的事，各走到哪">
        ${parts}
        <g class="tm-you"><circle cx="30" cy="86" r="20" /><text x="30" y="91">你</text></g>
        <g class="tm-disp"><circle class="tm-halo" cx="114" cy="86" r="22" /><circle class="tm-seat" cx="114" cy="86" r="22" /><text x="114" y="124">${chief.length > 5 ? `${chief.slice(0, 5).join("")}…` : chief.join("")}</text></g>
      </svg>`}
      <span class="tm-chief">${ChiefFace({ size: "xs", state: anyRun ? "work" : "idle" })}</span>
    </div>
    <figcaption class="tm-sum">
      <span><b class="num">${summary.running}</b>進行中</span>
      <span class="is-need"><b class="num">${summary.waiting}</b>等你</span>
      <span class="is-stuck"><b class="num">${summary.stuck}</b>卡住</span>
      <span class="is-done"><b class="num">${summary.doneToday}</b>今天完成</span>
    </figcaption>
  </figure>`;
}

/* ------------------------------------------------------------------ 樹 */

/** 展開後：每一站一列，寫清楚是誰做、做什麼、做出什麼。可以同時做的幾站圍在一起 */
function stepRows(task) {
  const rows = task.steps.map((s, i) => {
    const bot = botOf(s.module), cls = STEP_CLS[s.state] || "is-wait";
    const mates = task.steps.filter((x) => x.stage === s.stage).length;
    const first = task.steps[i - 1]?.stage !== s.stage;
    return html`<li class="tv-step ${cls} ${mates > 1 ? `is-with ${first ? "is-first" : ""} ${task.steps[i + 1]?.stage !== s.stage ? "is-last" : ""}` : ""}">
      ${mates > 1 && first ? html`<span class="tv-with">${icon("layers", "ic-xs")}這 ${mates} 站同時做</span>` : null}
      <span class="tv-step-face">${FaceOf(s.module, { state: s.state })}</span>
      <span class="col grow">
        <span class="row g2 wrap"><b class="t-caption">${bot?.name || s.name}</b>${AiTag(getAi(bot?.ai))}${s.gate ? html`<span class="tv-gate">要你同意</span>` : null}</span>
        <span class="t-caption t-2">${s.text}</span>
        ${s.out ? html`<span class="t-caption tv-out">${s.out}</span>` : null}
      </span>
      <span class="t-caption t-2 num nowrap">${s.when || ""}</span>
    </li>`;
  });
  return html`<ol class="tv-steps fx-stagger">${rows}</ol>`;
}

function taskNode(t, o) {
  const st = stateOf(t);
  const lv = LEVEL[t.level] || LEVEL.P4;
  const open = o.expanded.has(t.id);
  return html`<li class="tv-task ${st.cls} ${open ? "is-open" : ""}" data-task=${t.id}>
    <div class="tv-card glass">
      <button class="tv-main" type="button" @click=${() => o.onOpen?.(t)}>
        <span class="row g2">
          ${t.recur ? html`<span class="badge badge-mute">${icon("clock")}${t.recur}</span>` : html`<span class="badge ${lv.badge}">${lv.label}</span>`}
          <span class="tv-state">${st.label}</span>
          <span class="grow"></span>
          <span class="t-caption t-2 num nowrap">${t.etaText || ""}</span>
        </span>
        <span class="t-name tv-title clamp-2">${t.title}</span>
        ${TeamStrip(t)}
        ${TeamLine(t)}
        <span class="t-caption t-2 clamp-1 tv-now">${t.nowText || ""}</span>
      </button>
      <button class="tv-more" type="button" aria-expanded=${String(open)} aria-label=${open ? "收起每一站" : "看每一站"} @click=${() => o.onToggle?.(t.id)}>
        <span>${open ? "收起" : `看 ${t.steps.length} 站`}</span>${icon("chev-d", "ic-xs")}
      </button>
      ${open ? stepRows(t) : null}
    </div>
  </li>`;
}

/** 下半部的樹。branches＝[{ id, label, hint, tasks }]；busy＝正在做事的 bot；o＝{ expanded:Set, collapsed:Set, onToggle, onOpen, onBranch, onChief } */
export function TreeList({ branches, dispatcher, busy = [] }, o) {
  const chief = chiefName();
  return html`<div class="tv">
    <div class="tv-root tv-you fx-rise">
      <span class="tv-orb is-you">你</span>
      <span class="col"><span class="t-name">你</span><span class="t-caption t-2">說一句話，剩下的交給${chief}</span></span>
    </div>
    <button class="tv-root tv-disp fx-rise" style="--i:1" type="button" aria-label=${`${chief}，${dispatcher}。${busy.length} 個 bot 正在做，點一下去看`} @click=${() => o.onChief?.()}>
      <span class="tv-orb is-disp">${ChiefFace({ size: "sm", state: busy.length ? "work" : "idle" })}</span>
      <span class="col grow"><span class="t-name">${chief}</span><span class="t-caption t-2">${dispatcher}</span></span>
      ${busy.length ? html`<span class="tv-busy" aria-hidden="true">${busy.slice(0, 3).map((b) => BotFace(b, { state: "work", size: "xs" }))}</span>` : null}
      <span class="tv-go">${busy.length ? html`<b class="num">${busy.length}</b> 個在做` : "看 bot"}${icon("chev-r", "ic-xs")}</span>
    </button>
    ${branches.map((b, bi) => {
      const closed = o.collapsed.has(b.id);
      return html`<section class="tv-branch ${closed ? "is-closed" : ""} fx-rise" style=${`--i:${bi + 2}`} data-branch=${b.id}>
        <button class="tv-bhead" type="button" aria-expanded=${String(!closed)} @click=${() => o.onBranch?.(b.id)}>
          <span class="tv-knot">${icon(b.icon, "ic-xs")}</span>
          <span class="t-title">${b.label}</span>
          <span class="badge badge-mute num">${b.tasks.length}</span>
          <span class="grow"></span>
          <span class="t-caption t-2">${b.hint}</span>
          ${icon("chev-d", "ic-sm tv-chev")}
        </button>
        ${closed ? null : b.tasks.length
          ? html`<ol class="tv-tasks">${b.tasks.map((t) => taskNode(t, o))}</ol>`
          : html`<p class="tv-none t-caption t-2">這裡目前沒有事情。</p>`}
      </section>`;
    })}
  </div>`;
}
