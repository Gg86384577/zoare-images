// 調度台 — 一個專案（文案、製圖…或你自己開的）：放什麼、誰開工前會來看 → 規矩 → 記住的事（可以加、改、關掉）→ 做好的東西。
// 「大家都要知道」也是這一頁（id＝all）：每個 AI 都要先看的。內容在 data/memory.js，規矩就是技能（data/console.js），兩邊永遠一樣。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { crew } from "../data/crew.js";
import { memory, getProject, rulesOf, notesOf, usersOf } from "../data/memory.js";
import { BotFace } from "./botface.js";
import { BotSheet } from "./botsheets.js";
import { follow, SimNote } from "./view.js";
import { paint, setText } from "./inbox.js";
import { drawSkills } from "./modules.js";
import { AddNote, drawNotes, MadeRow, madeSig, ProjectRow, EditProject, CarrySheet } from "./memo.js";

const FEW = 6;

export default function ProjectScreen({ params }) {
  const id = params.id;
  if (!getProject(id)) {
    const gone = Screen({ title: "專案", back: true, className: "pj",
      body: html`<div class="section"><div class="empty">${icon("folder")}<p class="t-title">這個專案收掉了</p><p class="t-caption">可以再開一個，或回上一頁。</p><button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button></div></div>` });
    const off = memory.subscribe(() => { if (!gone.isConnected) off(); else if (getProject(id)) nav.refresh(); });      // 復原了：回到這個專案
    gone.onDestroy = off;
    return gone;
  }
  let nameEl, holdsEl, whoHost, ruleHost, ruleNone, alsoHost, noteHost, noteNone, moreNotes, madeHost, moreMade, allNotes = false, allMade = false, left = false;

  function draw() {
    const p = getProject(id);
    if (!p) { if (!left) { left = true; nav.refresh(); } return; }      // 復原了、在別的地方收掉了：換成「這個專案收掉了」（自己按收掉的，會接著回上一頁）
    setText(nameEl, p.name);
    setText(holdsEl, id === "all" ? "每個 AI 開工前都要先看的：品牌、語氣、不能做的事。" : p.own ? `提到${p.words.map((w) => `「${w}」`).join("")}的事，都收在這裡。` : `放${p.holds}。`);
    const bots = usersOf(id);
    paint(whoHost, JSON.stringify(bots), () => (bots.length ? html`<p class="t-caption t-2">${id === "all" ? `${bots.length} 個 bot 都會先看` : "這些 bot 開工前會先來看"}</p>
      <span class="pj-who ${id === "all" ? "is-all" : ""}">${bots.slice(0, id === "all" ? 7 : 5).map((b) => (id === "all" ? BotFace(b, { size: "sm" }) : html`<button type="button" @click=${() => BotSheet(b.id)}>${BotFace(b, { size: "sm" })}<span class="clamp-1">${b.name}</span></button>`))}</span>` : html`<p class="t-caption t-2">還沒有 bot 用到這裡。交代事情時提到它，就會放進來。</p>`));
    // 規矩：專門管這裡的列出來（關掉的也留著、淡淡的，才開得回來）；「每件事都要照做」的收在「大家都要知道」，這裡只放一列連過去
    const rules = rulesOf(id, { off: true }), mine = id === "all" || p.own ? rules : rules.filter((k) => k.scope?.length), common = id === "all" ? 0 : rulesOf("all").length;
    drawSkills(ruleHost, mine);
    ruleNone.hidden = mine.length > 0;
    paint(alsoHost, String(common), () => (common ? html`<div class="list is-plain">${ProjectRow({ id: "all", icon: "star", name: "大家都要知道" }, `還有 ${common} 條規矩，每個專案都照做`)}</div>` : null));
    const notes = notesOf(id).filter((n) => n.kind !== "made"), made = notesOf(id, { kind: "made" });
    drawNotes(noteHost, allNotes ? notes : notes.slice(0, FEW));
    noteNone.hidden = notes.length > 0;
    moreNotes.hidden = allNotes || notes.length <= FEW;
    setText(moreNotes, `看全部 ${notes.length} 件`);
    const list = allMade ? made : made.slice(0, FEW);
    madeHost.closest("section").hidden = !made.length;
    paint(madeHost, madeSig(list), () => html`<div class="list">${list.map((n) => MadeRow(n))}</div>`);
    moreMade.hidden = allMade || made.length <= FEW;
    setText(moreMade, `看全部 ${made.length} 份`);
  }

  const el = Screen({
    title: getProject(id).name,
    back: true,
    pg: "cover",
    mast: "own",
    className: "pj",
    right: html`<button class="icon-btn" type="button" aria-label="帶給別的 AI" @click=${() => CarrySheet(id)}>${icon("copy")}</button>
      ${id === "all" ? null : html`<button class="icon-btn" type="button" aria-label="改這個專案" @click=${() => EditProject(id)}>${icon("edit")}</button>`}`,
    body: html`
      <header class="mast pg-cover grain pj-top">
        <h1 class="mast-t" data-title ref=${(x) => { nameEl = x; }}></h1>
        <p class="mast-sub" ref=${(x) => { holdsEl = x; }}></p>
        <div class="pj-users" ref=${(x) => { whoHost = x; }}></div>
      </header>
      ${SimNote()}
      <section class="section part" aria-label="規矩">
        ${SectionHead("規矩", { sub: "你說過的「以後都…」，會自動放進來" })}
        <div class="cc-skills" ref=${(x) => { ruleHost = x; }}></div>
        <p class="t-body t-2" hidden ref=${(x) => { ruleNone = x; }}>還沒有專門管這裡的規矩。</p>
        <div ref=${(x) => { alsoHost = x; }}></div>
      </section>
      <section class="section part" aria-label="記住的事">
        ${SectionHead("記住的事", { sub: "你寫的、AI 學到的。關掉就不拿給 AI 看" })}
        <div class="pj-notes" ref=${(x) => { noteHost = x; }}></div>
        <p class="t-body t-2" hidden ref=${(x) => { noteNone = x; }}>還沒有。寫一句，或從別的 AI 搬進來。</p>
        <button class="btn btn-soft btn-block" type="button" hidden ref=${(x) => { moreNotes = x; }} @click=${() => { allNotes = true; draw(); }}></button>
        ${AddNote(id)}
      </section>
      <section class="section part" aria-label="做好的東西">
        ${SectionHead("做好的東西", { sub: "哪件事、誰做的" })}
        <div ref=${(x) => { madeHost = x; }}></div>
        <button class="btn btn-soft btn-block" type="button" hidden ref=${(x) => { moreMade = x; }} @click=${() => { allMade = true; draw(); }}></button>
      </section>`,
  });
  draw();
  const offs = [memory.subscribe(draw), crew.subscribe(draw)];
  el.onDestroy = () => offs.forEach((f) => f());
  return follow(el, {}, draw);
}
