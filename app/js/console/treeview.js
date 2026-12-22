// ZOARÉ 調度台 — 樹狀圖的畫法（只管畫，不管資料從哪來）
// 上半部「地圖」：你 → 調度員 → 交代的任務／排程任務，每件事一顆燈，一眼看出哪裡在跑、哪裡在等你。
// 下半部「樹」：一條主幹往下長，每件事是一根分枝，分枝上的圓點＝這件事要經過的每一站，亮到哪就是走到哪。
import { html, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";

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
  P3: { label: "急", hint: "交給模組快做", badge: "badge-need" },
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
  return html`<figure class="tm glass fx-rise" aria-label="任務地圖">
    ${svg`<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="你交代的事和排程的事，各走到哪">
      ${parts}
      <g class="tm-you"><circle cx="30" cy="86" r="20" /><text x="30" y="91">你</text></g>
      <g class="tm-disp"><circle class="tm-halo" cx="114" cy="86" r="22" /><circle cx="114" cy="86" r="22" /><text x="114" y="91">調度</text></g>
    </svg>`}
    <figcaption class="tm-sum">
      <span><b class="num">${summary.running}</b>進行中</span>
      <span class="is-need"><b class="num">${summary.waiting}</b>等你</span>
      <span class="is-stuck"><b class="num">${summary.stuck}</b>卡住</span>
      <span class="is-done"><b class="num">${summary.doneToday}</b>今天完成</span>
    </figcaption>
  </figure>`;
}

/* ------------------------------------------------------------------ 樹 */

/** 一件事的每一站，畫成一串圓點 */
export function Stations(task) {
  const out = [];
  task.steps.forEach((s, i) => {
    const c = STEP_CLS[s.state] || "is-wait";
    if (i) {
      const prev = task.steps[i - 1].state;
      out.push(html`<i class="station-link ${prev === "done" ? (s.state === "done" ? "is-done" : s.state === "run" ? "is-now" : "is-done") : ""}"></i>`);
    }
    const inner = s.state === "done" ? icon("check", "ic-xs") : s.state === "wait" ? "你" : s.mono;
    out.push(html`<span class="station ${c}" title=${`${s.name}：${s.text}`} data-step=${s.id}>${inner}</span>`);
  });
  return html`<span class="stations tv-stations" role="img" aria-label=${`共 ${task.steps.length} 站，完成 ${task.done} 站`}>${out}</span>`;
}

function stepRows(task) {
  return html`<ol class="tv-steps fx-stagger">
    ${task.steps.map((s) => html`<li class="tv-step ${STEP_CLS[s.state] || "is-wait"}">
      <span class="station ${STEP_CLS[s.state] || "is-wait"}">${s.state === "done" ? icon("check", "ic-xs") : s.mono}</span>
      <span class="col grow">
        <span class="t-caption t-strong">${s.name}${s.gate ? html`<span class="tv-gate">要你同意</span>` : null}</span>
        <span class="t-caption t-2">${s.text}</span>
        ${s.out ? html`<span class="t-caption tv-out">${s.out}</span>` : null}
      </span>
      <span class="t-caption t-2 num nowrap">${s.when || ""}</span>
    </li>`)}
  </ol>`;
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
        ${Stations(t)}
        <span class="t-caption t-2 clamp-1 tv-now">${t.nowText || ""}</span>
      </button>
      <button class="tv-more" type="button" aria-expanded=${String(open)} aria-label=${open ? "收起每一站" : "看每一站"} @click=${() => o.onToggle?.(t.id)}>
        <span>${open ? "收起" : `看 ${t.steps.length} 站`}</span>${icon("chev-d", "ic-xs")}
      </button>
      ${open ? stepRows(t) : null}
    </div>
  </li>`;
}

/** 下半部的樹。branches＝[{ id, label, hint, tasks }]；o＝{ expanded:Set, collapsed:Set, onToggle, onOpen, onBranch, dispatcher } */
export function TreeList({ branches, dispatcher }, o) {
  return html`<div class="tv">
    <div class="tv-root tv-you fx-rise">
      <span class="tv-orb is-you">你</span>
      <span class="col"><span class="t-name">你</span><span class="t-caption t-2">說一句話，剩下的交給調度員</span></span>
    </div>
    <div class="tv-root tv-disp fx-rise" style="--i:1">
      <span class="tv-orb is-disp">${icon("sparkle", "ic-sm")}</span>
      <span class="col grow"><span class="t-name">調度員</span><span class="t-caption t-2">${dispatcher}</span></span>
    </div>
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
