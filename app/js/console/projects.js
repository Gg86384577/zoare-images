// 調度台 — 專案與記憶：所有 AI 共用的一份。文案、製圖、社群…第一次有那種工作就自動開專案，做好的東西、規矩、學到的都收在裡面，
// AI 開工前先來看。由上到下：三個數字 → 大家都要知道的＋一格一個專案 → 每個 AI 記得什麼 → 從別的 AI 搬進來、整份帶過去 → 最近放進來的。
// 一個專案打開來在 project.js，一個 AI 記得的在 mind.js。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp } from "../core/motion.js";
import { SectionHead } from "../core/section.js";
import { clockNow } from "../data/console.js";
import { crew } from "../data/crew.js";
import { memory, memoryCount, listProjects, aiMemory, rulesOf, notesOf } from "../data/memory.js";
import { AiMark } from "./botface.js";
import { follow, SimNote } from "./view.js";
import { paint } from "./inbox.js";
import { ProjectRow, Folder, folderSig, MadeRow, madeSig, NewProject, BringSheet, CarrySheet } from "./memo.js";

/** 這一頁固定的字（iPhone 版也用這一份） */
export const MEM = {
  title: "專案與記憶", sub: "所有 AI 共用這一份：開工前先來看，做完放回來。", nums: [["projects", "個專案"], ["rules", "條規矩"], ["notes", "件記住的事"]],
  list: ["專案", "第一次有那種工作就自動開好，東西都收在裡面"], all: "大家都要知道", add: "開一個專案", ais: "每個 AI 記得什麼",
  move: ["把它們記得的搬進來", "ChatGPT、Claude、Grok 各記各的，這個 app 讀不到。貼一句話問它，再把回答貼回來，就會自動分到各個專案。"], bring: "搬進來", carry: "整份帶過去", made: "最近放進來的", safe: "存在這支手機裡。電話、email、長號碼會先遮掉。",
};
export const memCounts = () => { const c = memoryCount(); return { projects: c.projects, rules: c.rules, notes: c.notes }; };
/** 「大家都要知道」那一列下面的小字 */
export function allSay() {
  const rules = rulesOf("all").length, notes = notesOf("all").length;
  return [rules && `${rules} 條規矩`, notes && `${notes} 件記住的事`].filter(Boolean).join("・") || "品牌、語氣、不能做的事，寫在這裡每個 AI 都看得到";
}
export const addSay = (n) => (n ? "例如：聖誕節活動" : "交代第一件事，也會自動開好");
/** 一個 AI 那一列下面的小字。x＝aiMemory() 的一筆 */
export const aiSay = (x) => `${x.projects.length ? `看得到 ${x.projects.length} 個專案，連共用的共 ${x.sees} 條；` : ""}${x.wrote ? `放進來 ${x.wrote} 件` : "還沒放東西進來"}`;
/** 最近放進來的五份 */
export const madeNow = () => notesOf("", { kind: "made" }).slice(0, 5);

export default function ProjectsScreen() {
  let allHost, grid, aiHost, madeHost;
  const nums = {};
  let shown = null;

  function draw() {
    const now = clockNow(), ps = listProjects(), next = memCounts();
    if (shown) for (const k of Object.keys(next)) if (shown[k] !== next[k]) { nums[k].textContent = String(next[k]); bump(nums[k]); }
    if (shown) shown = next;
    paint(allHost, allSay(), () => ProjectRow({ id: "all", name: MEM.all, icon: "star" }, allSay()));
    paint(grid, folderSig(ps, now), () => html`${ps.map((p) => Folder(p, now))}<button class="pj-dir is-add" type="button" @click=${() => NewProject()}>${icon("plus")}<b class="t-title">${MEM.add}</b><span class="t-caption t-2">${addSay(ps.length)}</span></button>`);
    const ais = aiMemory();
    paint(aiHost, JSON.stringify(ais.map((x) => [x.ai, x.projects.length, x.sees, x.wrote])), () => html`<div class="list">${ais.map((x) => html`<button class="list-row pj-row" type="button" @click=${() => nav.push("mind", { ai: x.ai.id })}>
      <span class="pj-ic">${AiMark(x.ai)}</span><span class="col grow"><b class="t-title">${x.ai.name}</b><span class="t-caption t-2">${aiSay(x)}</span></span>${icon("chev-r", "ic-sm chev")}</button>`)}</div>`);
    const made = madeNow();
    madeHost.closest("section").hidden = !made.length;
    paint(madeHost, madeSig(made), () => html`<div class="list">${made.map((n) => MadeRow(n, true))}</div>`);
  }

  const Num = (key, label) => html`<div><b class="fat" ref=${(x) => { nums[key] = x; }}>0</b><span>${label}</span></div>`;
  const el = Screen({
    title: MEM.title,
    back: true,
    pg: "cover",
    mast: "own",
    className: "pj",
    body: html`
      <header class="mast pg-cover grain pj-top">
        <h1 class="mast-t" data-title>${MEM.title}</h1>
        <p class="mast-sub">${MEM.sub}</p>
        <div class="cx-nums">${MEM.nums.map(([k, t]) => Num(k, t))}</div>
      </header>
      ${SimNote()}
      <section class="section part" aria-label=${MEM.list[0]}>
        ${SectionHead(MEM.list[0], { sub: MEM.list[1] })}
        <div class="list is-plain pj-all" ref=${(x) => { allHost = x; }}></div>
        <div class="pj-grid fx-stagger" ref=${(x) => { grid = x; }}></div>
      </section>
      <section class="section part" aria-label=${MEM.ais}>
        ${SectionHead(MEM.ais)}
        <div ref=${(x) => { aiHost = x; }}></div>
      </section>
      <section class="section part" aria-label="跟別的 AI 來回搬">
        <div class="soft-box pj-move"><h2 class="t-heading">${MEM.move[0]}</h2>
          <p class="t-name t-2">${MEM.move[1]}</p>
          <div class="gv-acts"><button class="btn btn-primary" type="button" @click=${() => BringSheet()}>${MEM.bring}</button><button class="btn btn-soft" type="button" @click=${() => CarrySheet()}>${MEM.carry}</button></div></div>
      </section>
      <section class="section part" aria-label=${MEM.made}>
        ${SectionHead(MEM.made)}
        <div ref=${(x) => { madeHost = x; }}></div>
      </section>
      <p class="section t-caption t-2 pj-foot-note">${MEM.safe}</p>`,
  });
  draw();
  el.onShow = () => {
    const c = memCounts();
    for (const k of Object.keys(c)) countUp(nums[k], c[k]);
    shown = c;
  };
  const offs = [memory.subscribe(draw), crew.subscribe(draw)];
  el.onDestroy = () => offs.forEach((f) => f());
  return follow(el, {}, draw);
}
