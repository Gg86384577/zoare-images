// 調度台 — 記憶的共用零件：記住的一件事、做好的一份東西、改一件、加一件、從別的 AI 搬進來、整份帶過去、開專案、改專案
// 專案與記憶（projects.js）、一個專案（project.js）、一個 AI 記得的（mind.js）都用這些。內容在 data/memory.js。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { md } from "../core/format.js";
import { nav } from "../core/app.js";
import { shake } from "../core/motion.js";
import { copyText } from "../core/copy.js";
import { openSheet, toast } from "../core/sheet.js";
import { clockNow } from "../data/console.js";
import { getAi, listAis, getBot } from "../data/crew.js";
import {
  COMMON, ASK_AI, getProject, listProjects, getNote, addNote, editNote, removeNote, restoreNote, stillThere,
  notesOf, usersOf, openProject, projectsFull, editProject, closeProject, restoreProject, linesOf, skippedOf, bringIn, undoBring, carryText, onlyGone, mask,
} from "../data/memory.js";
import { keyed } from "./modules.js";
import { BotFace, AiMark } from "./botface.js";
import { when } from "./view.js";

const DAY0 = (t) => new Date(t).setHours(0, 0, 0, 0);
/** 哪一天的事：「剛剛」「2 小時前」「昨天」「3 天前」「12/9」 */
export function dayOf(at, now = clockNow()) {
  const d = Math.round((DAY0(now) - DAY0(at)) / 86400000);
  return d < 1 ? when(at, now) : d === 1 ? "昨天" : d < 7 ? `${d} 天前` : md(at);
}
/** 專案裡有多少：「2 條規矩・3 件記住的事」 */
export const holdText = (p) => [p.rules && `${p.rules} 條規矩`, p.learn + p.refs && `${p.learn + p.refs} 件記住的事`].filter(Boolean).join("・") || (p.made ? `放了 ${p.made} 份東西` : "還沒有東西");
/** 資料夾最下面那行：最近放了什麼 */
export const lastText = (p, now = clockNow()) => { const last = notesOf(p.id)[0]; return last ? `${dayOf(last.at, now)}：${last.text}` : `放${p.holds}`; };
/** 一格一個專案：像一個資料夾。圖示、會來看的 bot、名字、裡面有多少、最近放了什麼 */
export function Folder(p, now = clockNow()) {
  return html`<button class="pj-dir" type="button" @click=${() => nav.push("project", { id: p.id })}>
    <span class="pj-dir-top">${icon(p.icon)}<span class="cx-faces" aria-hidden="true">${usersOf(p.id).slice(0, 3).map((b) => BotFace(b, { size: "xs" }))}</span></span>
    <b class="t-title clamp-1">${p.name}</b><span class="t-caption t-2">${holdText(p)}</span>
    <span class="t-caption clamp-2 pj-dir-last">${lastText(p, now)}</span></button>`;
}
/** 哪幾格變了才重畫 */
export const folderSig = (ps, now = clockNow()) => JSON.stringify(ps.map((p) => [p.id, p.name, holdText(p), notesOf(p.id)[0]?.text, dayOf(p.last, now), usersOf(p.id).slice(0, 3)]));

/** 可以按「復原」的提示。back 回傳 true＝它自己說了結果 */
const undoable = (text, ic, back) => toast(text, { icon: ic, action: "復原", onAction: () => { if (back() !== true) toast("復原了", { icon: "undo" }); } });

const short = (x) => { const a = [...x]; return a.length > 14 ? `${a.slice(0, 13).join("")}…` : x; };
/** 這件事是怎麼記住的 */
function sourceOf(n) {
  const ai = getAi(n.ai)?.name || "AI", bot = getBot(n.bot)?.name, name = bot && bot !== ai ? `${ai} 的「${bot}」` : ai, who = /[a-z\d]$/i.test(name) ? `${name} ` : name;
  if (n.kind === "learn") return n.by === "you" ? `你退回${n.from ? `「${short(n.from)}」` : ""}時說的` : `${who}做${n.from ? `「${short(n.from)}」` : "事"}時學到的`;
  return n.by === "you" ? "你寫的" : `從 ${ai} 搬來的`;
}

/* ------------------------------------------------------------------ 一列一列 */

/** 記住的一件事下面那行小字：放在哪個專案（place）、怎麼來的、哪一天 */
export const noteLine = (n, place = false) => [place && getProject(n.project)?.name, sourceOf(n), dayOf(n.at), n.n > 1 && `碰到 ${n.n} 次`].filter(Boolean).join("・");
/** 做好的一份東西下面那行小字 */
export const madeLine = (n, place = false) => [place && getProject(n.project)?.name, n.from, getBot(n.bot)?.name || getAi(n.ai)?.name, dayOf(n.at), n.n > 1 && `做過 ${n.n} 次`].filter(Boolean).join("・");
/** 要不要拿給 AI 看 */
export function flipNote(id, on) {
  editNote(id, { on });
  toast(on ? "打開了，AI 會照這條做" : "先關掉，不拿給 AI 看", { icon: on ? "check" : "pause" });
}
/** 記住的一件事：內容、怎麼來的；右邊是開關（關掉就不拿給 AI 看），點字的地方可以改 */
const NoteRow = (n, place) => html`<article class="cc-sk pj-note">
  <button class="cc-sk-main" type="button" @click=${() => openNote(n.id)}><b class="t-body">${n.text}</b>
    <span>${noteLine(n, place)}</span></button>
  <label class="switch cc-sk-switch"><input type="checkbox" checked=${n.on} aria-label=${`拿給 AI 看：${n.text}`} @change=${(e) => flipNote(n.id, e.currentTarget.checked)}><i></i></label></article>`;

/** 把 host 裡的那一排對齊 notes。place＝要不要寫在哪個專案；開關只改開關、不重畫，動畫才不會斷 */
export function drawNotes(host, notes, { place = false } = {}) {
  const now = clockNow();
  keyed(host, notes, { key: (n) => n.id, sig: (n) => JSON.stringify([n.text, n.project, n.n, sourceOf(n), dayOf(n.at, now)]), render: (n) => NoteRow(n, place), animate: host.isConnected });
  notes.forEach((n, i) => { const row = host.children[i], sw = row.querySelector("input"); row.classList.toggle("is-off", !n.on); if (sw.checked !== n.on) sw.checked = n.on; });
}

/** 做好的一份東西：哪件事、做了什麼、誰做的；那件事還在的話，點了去看 */
export function MadeRow(n, place = false) {
  const there = stillThere(n);
  const inner = html`<span class="col grow"><b class="t-body t-strong clamp-2">${n.text}</b><span class="t-caption t-2">${madeLine(n, place)}</span></span>${there ? icon("chev-r", "ic-sm chev") : null}`;
  return there ? html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: n.task })}>${inner}</button>` : html`<div class="list-row">${inner}</div>`;
}
export const madeSig = (list) => JSON.stringify(list.map((n) => [n.id, n.at, n.n, stillThere(n), dayOf(n.at)]));

/** 一個專案一列：圖示、名字、裡面有多少 */
export const ProjectRow = (p, note, go = () => nav.push("project", { id: p.id })) => html`<button class="list-row pj-row" type="button" @click=${go}>
  <span class="pj-ic">${icon(p.icon)}</span><span class="col grow"><b class="t-title">${p.name}</b><span class="t-caption t-2">${note}</span></span>${icon("chev-r", "ic-sm chev")}</button>`;

/* ------------------------------------------------------------------ 加一件、改一件 */

const HINTS = { all: "例如：語氣親切，不要太業配", copy: "例如：標題控制在 14 個字以內", poster: "例如：logo 放右下角", guest: "例如：先回答，再問要不要加購" };
export const addHint = (project) => HINTS[project] || "寫一句要記住的事";
/** 記下一句。回傳有沒有記進去（沒有的話，提示上會說為什麼） */
export function jotDown(project, said) {
  const text = said.trim(), ok = !!addNote(project, text);
  toast(ok ? "記住了" : !getProject(project) ? "這個專案收掉了，沒有記進去" : text.length < 2 ? "先寫一句要記住的事" : onlyGone(mask(text)) ? "電話、帳號、密碼不放進 AI 的記憶" : "這一條本來就有了", ok ? {} : { icon: "info" });
  return ok;
}
/** 最下面那一格：寫一句，按「記下來」 */
export function AddNote(project) {
  let input;
  const add = () => { if (jotDown(project, input.value)) input.value = ""; else shake(input); };
  return html`<form class="pj-add" @submit=${(e) => { e.preventDefault(); add(); }}>
    <input class="input" type="text" maxlength="120" autocomplete="off" aria-label="要記住的事" placeholder=${addHint(project)} ref=${(x) => { input = x; }}>
    <button class="btn btn-soft" type="submit">記下來</button></form>`;
}

/** 可以放在哪裡：大家都要知道＋每一個專案 */
export const notePlaces = () => [COMMON, ...listProjects().sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))].map((p) => ({ id: p.id, name: p.name }));      // 照開的先後排：挑到一半順序不能自己換（不是照最近用過的）
/** 這件事是怎麼來的、哪一天 */
export const noteFrom = (n) => `${sourceOf(n)}・${dayOf(n.at)}`;
/** 存好改過的。內容太短回傳 false（不存） */
export function keepNote(id, said, to) {
  const text = said.trim(), was = getNote(id)?.project;
  if (text.length < 2) return false;
  const got = editNote(id, { text, project: to });
  toast(!got ? "這一條已經不在了，沒有改到" : got.project === was ? "改好了" : `改好了，搬到「${getProject(got.project).name}」`, { icon: got ? "check" : "info" });
  return true;
}
export function dropNote(id) { const gone = removeNote(id); undoable("刪掉了", "trash", () => restoreNote(gone)); }

/** 改一件：內容、放在哪個專案；也可以刪掉 */
export function openNote(id) {
  const n = getNote(id);
  if (!n) return null;
  let textEl, field, places, to = n.project, s;
  const drawPlaces = () => mount(places, notePlaces().map((p) => html`<button class="chip ${p.id === to ? "is-on" : ""}" type="button" aria-pressed=${String(p.id === to)} @click=${() => { to = p.id; drawPlaces(); }}>${p.name}</button>`));
  function save() {
    if (!keepNote(id, textEl.value, to)) { field.classList.add("is-error"); shake(textEl); textEl.focus(); return; }
    s.close();
  }
  s = openSheet({
    title: "記住的事",
    body: html`
      <div class="field" ref=${(x) => { field = x; }}><label for="pj-text">內容</label>
        <textarea id="pj-text" class="textarea" maxlength="120" ref=${(x) => { textEl = x; x.value = n.text; }} @input=${() => field.classList.remove("is-error")}></textarea>
        <p class="field-hint">${noteFrom(n)}</p></div>
      <div class="field"><p class="field-label">放在哪個專案</p><div class="chips" ref=${(x) => { places = x; }}></div></div>
      <button class="btn btn-plain cc-danger" type="button" @click=${() => { s.close(); dropNote(id); }}>${icon("trash")}刪掉這一條</button>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>存好</button>`,
  });
  drawPlaces();
  return s;
}

/* ------------------------------------------------------------------ 開專案、改專案 */

/** 開專案、改專案那兩張面板上固定的字 */
export const PROJ = {
  open: "開一個專案", eg: "例如：聖誕節活動", hint: "之後交代的事、你說的規矩，提到這個名字的都會收在一起。", auto: "文案、製圖、社群這些不用自己開，第一次有那種工作就會自動開好。也可以直接交代「開一個聖誕節活動的專案」。",
  edit: "改這個專案", words: "提到哪些字就算這個專案", wordsHint: "用「、」分開，每個最少 2 個字。", close: "收掉這個專案", back: "自動開的專案收掉之後，下次有這種工作還是會再開。",
};
// 復原「開專案」：這幾秒裡已經寫了東西進去的，連東西一起收掉，再給他一次復原，寫的才不會不見
const unopen = ({ id, name }) => {
  const back = closeProject(id), n = back?.notes.length;
  if (n) undoable(`「${name}」專案收掉了，寫好的 ${n} 件也一起`, "trash", () => restoreProject(back));
  return !!n;
};
/** 開一個專案 → { id } 開好了（本來就有的也算）｜{ why } 為什麼開不了 */
export function startProject(name) {
  const r = openProject(name);
  if (!r) return { why: !name.trim() ? "先幫它取個名字" : projectsFull() ? "自己開的專案最多 20 個，先收掉一個" : "名字不能只有電話、帳號，換一個" };
  if (r.isNew) undoable(`「${r.project.name}」專案開好了`, "folder", () => unopen(r.project)); else toast(`「${r.project.name}」專案本來就有`, { icon: "folder" });
  return { id: r.project.id };
}
/** 存好改過的專案。words＝「提到哪些字就算」整串（自己開的才有） */
export function keepProject(id, name, words) {
  // 「Hello Kitty」中間的空格是名字的一部分；中文字中間的空格是分開兩個
  const list = words?.split(/[、,，；;]+/).flatMap((w) => (/[a-z\d]/i.test(w) ? [w] : w.split(/\s+/))), got = editProject(id, { name: name.trim() || getProject(id)?.name, words: list });
  toast(got ? "改好了" : "這個專案收掉了，沒有改到", { icon: got ? "check" : "info" });
}
export function dropProject(id) {
  const name = getProject(id)?.name, back = closeProject(id);
  if (back) undoable(`「${name}」專案收掉了`, "trash", () => restoreProject(back));
}

export function NewProject() {
  let input, field, s;
  const save = () => {
    const r = startProject(input.value);
    if (r.why) { field.classList.add("is-error"); field.querySelector(".field-hint").textContent = r.why; shake(input); input.focus(); return; }
    s.close();
    nav.push("project", { id: r.id });
  };
  s = openSheet({
    title: PROJ.open,
    body: html`<div class="field" ref=${(x) => { field = x; }}><label for="pj-name">名字</label>
      <input id="pj-name" class="input" maxlength="20" autocomplete="off" placeholder=${PROJ.eg} ref=${(x) => { input = x; }} @input=${() => field.classList.remove("is-error")} @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) save(); }}>
      <p class="field-hint">${PROJ.hint}</p></div>
      <p class="t-caption t-2">${PROJ.auto}</p>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>開好</button>`,
  });
  return s;
}

/** 改專案：名字；自己開的還可以改「提到哪些字就算」；也可以收掉 */
export function EditProject(id) {
  const p = getProject(id);
  if (!p || id === "all") return null;
  let nameEl, wordsEl, s;
  const save = () => { s.close(); keepProject(id, nameEl.value, wordsEl?.value); };
  const close = () => { s.close(); nav.pop(); dropProject(id); };
  s = openSheet({
    title: PROJ.edit,
    body: html`
      <div class="field"><label for="pj-name">名字</label><input id="pj-name" class="input" maxlength="20" autocomplete="off" value=${p.name} ref=${(x) => { nameEl = x; }}></div>
      ${p.own ? html`<div class="field"><label for="pj-words">${PROJ.words}</label><input id="pj-words" class="input" autocomplete="off" value=${p.words.join("、")} ref=${(x) => { wordsEl = x; }}><p class="field-hint">${PROJ.wordsHint}</p></div>` : null}
      <button class="btn btn-plain cc-danger" type="button" @click=${close}>${icon("trash")}${PROJ.close}</button>
      ${p.own ? null : html`<p class="t-caption t-2">${PROJ.back}</p>`}`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" @click=${save}>存好</button>`,
  });
  return s;
}

/* ------------------------------------------------------------------ 跟別的 AI 來回搬 */

/** 「從別的 AI 搬進來」那張面板上固定的字 */
export const BRING = {
  title: "從別的 AI 搬進來", which: "1. 從哪一個 AI 搬", ask: "2. 把這句話貼去問它", copy: "複製這句話", copied: "複製好了，貼去問它", paste: "3. 把它的回答貼回來", eg: "整段貼上就好", safe: "搬進來的只當參考，不會變成規矩。電話、email、長的號碼會先遮掉。",
  got: "件搬進來了", wrong: "分錯的點進去可以改放別的專案。", go: "搬進來", ok: "好了",
};
/** 貼上來的看到幾件、略過哪幾行 */
export function bringLook(text) {
  const n = linesOf(text).length;
  return { n, say: n ? `看到 ${n} 件，會自動分到各個專案` : "一行一件，標題和客套話會自動略過", skip: skippedOf(text) };
}
export const skipSay = (lines) => `略過 ${lines.length} 行，看是哪幾行`;
/** 真的搬進來。什麼都沒搬到回傳 null（提示上會說為什麼） */
export function bringNow(ai, text) {
  const r = bringIn(ai, text);
  if (r.added.length) return r;
  toast(r.off && !r.same ? "這些是你之前關掉的，照樣關著" : "這些本來就記著了", { icon: "info" });
  return null;
}
/** 搬完之後下面那幾句：本來就記著的、之前關掉的 */
export const bringNotes = (r) => [r.same && `有 ${r.same} 件本來就記著，沒有重複放。`, r.off && `有 ${r.off} 件是你之前關掉的，照樣關著。`].filter(Boolean);
export function bringBack(r) { undoBring(r.back); toast("復原了，剛剛搬進來的都拿掉了", { icon: "undo" }); }
/** 帶去給別的 AI 的那一份：標題、說明、內容 */
export function carryOf(id = "") {
  const text = carryText(id), p = id ? getProject(id) : null;
  return {
    title: p ? `帶「${p.name}」給別的 AI` : "整份帶給別的 AI", text, copied: "複製好了，貼給它就行",
    say: `複製起來，貼到 ChatGPT 的專案說明、Claude 的專案、Grok 的 bot 設定，它就跟這裡記得一樣的事。這裡改了，再帶一次就好。${text.includes("不帶出去）") ? "客人的地址、IG、微信帳號已經拿掉。" : ""}`,
  };
}

/** 略過了哪幾行：平常收著。少搬了一條的話，要看得出來是哪一條 */
const Skipped = (lines) => (lines.length ? html`<details class="acc"><summary>${skipSay(lines)}</summary><div>${lines.map((x) => html`<p>${x}</p>`)}</div></details>` : null);

/** 從別的 AI 搬進來：選哪一個 → 把一句話貼去問它 → 把它的回答貼回來 → 自動分到各個專案 */
export function BringSheet(ai = "") {
  let who = getAi(ai)?.id || listAis()[0]?.id || "", host, foot, textEl, s;
  const done = (r) => {
    const back = () => { s.close(); bringBack(r); };
    mount(host, html`<div class="pj-got"><b class="fat">${r.added.length}</b><span class="t-heading">${BRING.got}</span></div>
      ${bringNotes(r).map((t) => html`<p class="t-caption t-2">${t}</p>`)}
      <div class="list">${r.places.map(({ project, n }) => ProjectRow(project, `放進 ${n} 件`, () => { s.close(); nav.push("project", { id: project.id }); }))}</div>
      <p class="t-caption t-2">${BRING.wrong}</p>
      ${Skipped(r.skipped)}`);
    mount(foot, html`<button class="btn btn-soft" type="button" @click=${back}>${icon("undo")}復原</button><button class="btn btn-primary" type="button" @click=${() => s.close()}>好了</button>`);
    s.el?.querySelector(".sheet-body")?.scrollTo?.(0, 0);
  };
  function form() {
    let go, count, ask, more, left = "";
    const look = () => {
      const { n, say, skip } = bringLook(textEl.value), sig = skip.join("\n");
      go.disabled = !n;
      count.textContent = say;
      if (sig !== left) { left = sig; mount(more, Skipped(skip)); }      // 沒變就不重畫，打開來看的才不會自己收起來
    };
    const chips = html`<div class="chips"></div>`;
    const pick = () => mount(chips, listAis().map((a) => html`<button class="chip ${a.id === who ? "is-on" : ""}" type="button" aria-pressed=${String(a.id === who)} @click=${() => { who = a.id; pick(); }}>${AiMark(a)}${a.name}</button>`));
    pick();
    mount(host, html`
      <div class="field"><p class="field-label">${BRING.which}</p>${chips}</div>
      <div class="field"><p class="field-label">${BRING.ask}</p><div class="soft-box pj-ask"><p class="t-name" ref=${(x) => { ask = x; }}>${ASK_AI}</p>
        <button class="btn btn-soft" type="button" @click=${() => copyText(ASK_AI, BRING.copied, ask)}>${icon("copy")}${BRING.copy}</button></div></div>
      <div class="field"><label for="pj-paste">${BRING.paste}</label><textarea id="pj-paste" class="textarea pj-paste" placeholder=${BRING.eg} ref=${(x) => { textEl = x; }} @input=${() => look()}></textarea>
        <p class="field-hint" aria-live="polite" ref=${(x) => { count = x; }}></p><div ref=${(x) => { more = x; }}></div></div>
      <p class="t-caption t-2">${BRING.safe}</p>`);
    mount(foot, html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-primary" type="button" ref=${(x) => { go = x; }} @click=${() => {
      const r = bringNow(who, textEl.value);
      if (r) done(r);
    }}>${BRING.go}</button>`);
    look();
  }
  s = openSheet({ title: BRING.title, body: html`<div class="col g5" ref=${(x) => { host = x; }}></div>`, foot: html`<div class="pj-foot" ref=${(x) => { foot = x; }}></div>` });
  form();
  return s;
}

/** 整份帶去給別的 AI：先看會帶什麼，再複製。id 有給就只帶那個專案 */
export function CarrySheet(id = "") {
  const { title, say, text, copied } = carryOf(id);
  let box;
  const s = openSheet({
    title,
    body: html`<p class="t-body t-2">${say}</p>
      <div class="soft-box pj-carry" tabindex="0" ref=${(x) => { box = x; }}>${text}</div>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>關閉</button><button class="btn btn-primary" type="button" @click=${() => copyText(text, copied, box)}>${icon("copy")}複製</button>`,
  });
  return s;
}
