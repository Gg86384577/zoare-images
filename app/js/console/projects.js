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

export default function ProjectsScreen() {
  let allHost, grid, aiHost, madeHost;
  const nums = {};
  let shown = null;
  const counts = () => { const c = memoryCount(); return { projects: c.projects, rules: c.rules, notes: c.notes }; };

  function draw() {
    const now = clockNow(), ps = listProjects(), next = counts();
    if (shown) for (const k of Object.keys(next)) if (shown[k] !== next[k]) { nums[k].textContent = String(next[k]); bump(nums[k]); }
    if (shown) shown = next;
    const all = { rules: rulesOf("all").length, notes: notesOf("all").length };
    paint(allHost, JSON.stringify(all), () => ProjectRow({ id: "all", name: "大家都要知道", icon: "star" }, [all.rules && `${all.rules} 條規矩`, all.notes && `${all.notes} 件記住的事`].filter(Boolean).join("・") || "品牌、語氣、不能做的事，寫在這裡每個 AI 都看得到"));
    paint(grid, folderSig(ps, now), () => html`${ps.map((p) => Folder(p, now))}<button class="pj-dir is-add" type="button" @click=${() => NewProject()}>${icon("plus")}<b class="t-title">開一個專案</b><span class="t-caption t-2">${ps.length ? "例如：聖誕節活動" : "交代第一件事，也會自動開好"}</span></button>`);
    const ais = aiMemory();
    paint(aiHost, JSON.stringify(ais.map((x) => [x.ai, x.projects.length, x.sees, x.wrote])), () => html`<div class="list">${ais.map((x) => html`<button class="list-row pj-row" type="button" @click=${() => nav.push("mind", { ai: x.ai.id })}>
      <span class="pj-ic">${AiMark(x.ai)}</span><span class="col grow"><b class="t-title">${x.ai.name}</b><span class="t-caption t-2">${x.projects.length ? `看得到 ${x.projects.length} 個專案、${x.sees} 條；` : ""}${x.wrote ? `放進來 ${x.wrote} 件` : "還沒放東西進來"}</span></span>${icon("chev-r", "ic-sm chev")}</button>`)}</div>`);
    const made = notesOf("", { kind: "made" }).slice(0, 5);
    madeHost.closest("section").hidden = !made.length;
    paint(madeHost, madeSig(made), () => html`<div class="list">${made.map((n) => MadeRow(n, true))}</div>`);
  }

  const Num = (key, label) => html`<div><b class="fat" ref=${(x) => { nums[key] = x; }}>0</b><span>${label}</span></div>`;
  const el = Screen({
    title: "專案與記憶",
    back: true,
    pg: "cover",
    mast: "own",
    className: "pj",
    body: html`
      <header class="mast pg-cover grain pj-top">
        <h1 class="mast-t" data-title>專案與記憶</h1>
        <p class="mast-sub">所有 AI 共用這一份：開工前先來看，做完放回來。</p>
        <div class="cx-nums">${Num("projects", "個專案")}${Num("rules", "條規矩")}${Num("notes", "件記住的事")}</div>
      </header>
      ${SimNote()}
      <section class="section part" aria-label="專案">
        ${SectionHead("專案", { sub: "第一次有那種工作就自動開好，東西都收在裡面" })}
        <div class="list is-plain pj-all" ref=${(x) => { allHost = x; }}></div>
        <div class="pj-grid fx-stagger" ref=${(x) => { grid = x; }}></div>
      </section>
      <section class="section part" aria-label="每個 AI 記得什麼">
        ${SectionHead("每個 AI 記得什麼")}
        <div ref=${(x) => { aiHost = x; }}></div>
      </section>
      <section class="section part" aria-label="跟別的 AI 來回搬">
        <div class="soft-box pj-move"><h2 class="t-heading">把它們記得的搬進來</h2>
          <p class="t-name t-2">ChatGPT、Claude、Grok 各記各的，這個 app 讀不到。貼一句話問它，再把回答貼回來，就會自動分到各個專案。</p>
          <div class="gv-acts"><button class="btn btn-primary" type="button" @click=${() => BringSheet()}>搬進來</button><button class="btn btn-soft" type="button" @click=${() => CarrySheet()}>整份帶過去</button></div></div>
      </section>
      <section class="section part" aria-label="最近放進來的">
        ${SectionHead("最近放進來的")}
        <div ref=${(x) => { madeHost = x; }}></div>
      </section>
      <p class="section t-caption t-2 pj-foot-note">存在這支手機裡。電話、email、長號碼會先遮掉。</p>`,
  });
  draw();
  el.onShow = () => {
    const c = counts();
    for (const k of Object.keys(c)) countUp(nums[k], c[k]);
    shown = c;
  };
  const offs = [memory.subscribe(draw), crew.subscribe(draw)];
  el.onDestroy = () => offs.forEach((f) => f());
  return follow(el, {}, draw);
}
