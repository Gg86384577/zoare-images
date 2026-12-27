// 調度台 — 一個 AI 記得什麼（ChatGPT、Claude、Grok…）：它放進來的、它開工前會看哪些專案、它做過的。
// 它自己 app 裡的記憶這裡讀不到，要搬進來（memo.js 的 BringSheet）；反過來也可以把整份帶給它。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { crew, getAi, listBots } from "../data/crew.js";
import { memory, aiMemory, notesOf, listProjects } from "../data/memory.js";
import { AiMark } from "./botface.js";
import { follow, SimNote } from "./view.js";
import { paint, setText } from "./inbox.js";
import { drawNotes, MadeRow, madeSig, ProjectRow, BringSheet, CarrySheet, holdText } from "./memo.js";

const FEW = 6;
/** 這一頁固定的字（iPhone 版也用這一份） */
export const MIND = {
  gone: ["找不到這個 AI", "它可能改名或拿掉了。"], bring: "把它記得的搬進來", carry: "整份帶給它", put: ["它放進來的", "做事時學到的、你從它那裡搬來的"], none: "還沒有。按上面的「把它記得的搬進來」，或等它做事時自己學到。",
  see: ["它開工前看哪裡", "照它負責的工作，自己去對的專案找"], made: "它最近做好的",
};
/** 名字下面那句。me＝aiMemory() 的一筆 */
export const mindSay = (id, me) => (me.projects.length ? `開工前看 ${me.projects.length} 個專案，加上「大家都要知道」的，共 ${me.sees} 條` : listBots(id).length ? "還沒做過事。交代第一件，就知道要看哪個專案" : "還沒有 bot，加一個就會開始用這份記憶");
/** 它放進來的、最近做好的、開工前看的專案 */
export function mindOf(id, me) {
  const mine = notesOf("", { ai: id }), own = new Set(me.projects.map((p) => p.id));
  return { notes: mine.filter((n) => n.kind !== "made"), made: mine.filter((n) => n.kind === "made").slice(0, FEW), places: listProjects().filter((p) => own.has(p.id)) };
}

export default function MindScreen({ params }) {
  const id = params.ai;
  if (!getAi(id)) {
    return Screen({ title: "AI 的記憶", back: true, className: "pj",
      body: html`<div class="section"><div class="empty">${icon("search")}<p class="t-title">${MIND.gone[0]}</p><p class="t-caption">${MIND.gone[1]}</p><button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button></div></div>` });
  }
  let nameEl, subEl, markHost, noteHost, noteNone, more, placeHost, madeHost, all = false;

  function draw() {
    const ai = getAi(id), me = aiMemory().find((x) => x.ai.id === id);
    if (!ai || !me) return;
    setText(nameEl, ai.name);
    setText(subEl, mindSay(id, me));
    paint(markHost, JSON.stringify(ai), () => AiMark(ai, "ai-mark-xl"));
    const { notes, made, places: ps } = mindOf(id, me);
    drawNotes(noteHost, all ? notes : notes.slice(0, FEW), { place: true });
    noteNone.hidden = notes.length > 0;
    more.hidden = all || notes.length <= FEW;
    setText(more, `看全部 ${notes.length} 件`);
    placeHost.closest("section").hidden = !ps.length;
    paint(placeHost, JSON.stringify(ps.map((p) => [p.id, p.name, holdText(p)])), () => html`<div class="list">${ps.map((p) => ProjectRow(p, holdText(p)))}</div>`);
    madeHost.closest("section").hidden = !made.length;
    paint(madeHost, madeSig(made), () => html`<div class="list">${made.map((n) => MadeRow(n, true))}</div>`);
  }

  const el = Screen({
    title: getAi(id).name,
    back: true,
    pg: "cover",
    mast: "own",
    className: "pj",
    body: html`
      <header class="mast pg-cover grain pj-top is-mind">
        <h1 class="mast-t" data-title ref=${(x) => { nameEl = x; }}></h1>
        <p class="mast-sub" ref=${(x) => { subEl = x; }}></p>
        <span class="pj-mark" ref=${(x) => { markHost = x; }}></span>
        <div class="gv-acts"><button class="btn btn-primary" type="button" @click=${() => BringSheet(id)}>${MIND.bring}</button><button class="btn btn-soft" type="button" @click=${() => CarrySheet()}>${MIND.carry}</button></div>
      </header>
      ${SimNote()}
      <section class="section part" aria-label=${MIND.put[0]}>
        ${SectionHead(MIND.put[0], { sub: MIND.put[1] })}
        <div class="pj-notes" ref=${(x) => { noteHost = x; }}></div>
        <p class="t-body t-2" hidden ref=${(x) => { noteNone = x; }}>${MIND.none}</p>
        <button class="btn btn-soft btn-block" type="button" hidden ref=${(x) => { more = x; }} @click=${() => { all = true; draw(); }}></button>
      </section>
      <section class="section part" aria-label=${MIND.see[0]}>
        ${SectionHead(MIND.see[0], { sub: MIND.see[1] })}
        <div ref=${(x) => { placeHost = x; }}></div>
      </section>
      <section class="section part" aria-label=${MIND.made}>
        ${SectionHead(MIND.made)}
        <div ref=${(x) => { madeHost = x; }}></div>
      </section>`,
  });
  draw();
  const offs = [memory.subscribe(draw), crew.subscribe(draw)];
  el.onDestroy = () => offs.forEach((f) => f());
  return follow(el, {}, draw);
}
