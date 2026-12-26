// 客人版 — 通知（只用 Google、Apple 登入的客人才有；LINE 的客人都傳到他的 LINE）
//   NoteBoard()   「我的」最上面：還沒看的那幾則，一則一行，最多三行；沒有就整塊不見
//   openNotes()   全部的清單（我的 → 設定 → 通知）
// 字、點下去看哪裡在 data/notes.js。
import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { listNotes, unreadNotes, readNotes, noteTo, noteDay, noteParts, NOTE_SAY } from "../data/notes.js";

const TOP = 3;
/** 這次打開 app 看到的：看過就算已讀，但是點進去看完再回來，其他幾則還在；下次打開才收起來 */
const held = new Set();

const go = (to) => (to.tab ? nav.tab(to.tab) : nav.push(to.route, to.params));
/** 一則：有內容的打開來看，只有一句的直接去那張訂單、那個商品 */
function open(n) {
  held.delete(n.id);
  const to = noteTo(n);
  if (!n.x) { if (to) go(to); return; }
  const s = openSheet({ title: n.t, body: html`<p class="t-caption t-2">${noteDay(n)}</p><p class="t-body is-lines">${noteParts(n.x).map((p) => (p.u ? html`<a class="nt-link" href=${p.u} target="_blank" rel="noopener noreferrer">${p.u}</a>` : p.t))}</p>`,
    foot: to ? html`<button class="btn btn-primary" type="button" @click=${() => { s.close(); go(to); }}>${to.say}</button>` : null });
}
function Row(n, after) {
  const body = html`<b class="t-body t-strong grow">${n.t}</b><span class="t-caption t-2 nowrap">${noteDay(n)}</span>`;
  return n.x || noteTo(n) ? html`<button class="nt-row" type="button" data-note=${n.id} @click=${() => { open(n); after?.(); }}>${body}${icon("chev-r", "chev")}</button>` : html`<div class="nt-row">${body}</div>`;
}

/** 回傳 { el, paint, seen }：seen＝這一頁出現了，看到的都算已讀 */
export function NoteBoard() {
  const el = html`<div class="nt-board pg-paper" role="group" aria-label=${NOTE_SAY.fresh}></div>`;
  function paint() {
    for (const n of unreadNotes()) held.add(n.id);
    const rows = listNotes().filter((n) => held.has(n.id)), more = rows.length - TOP;
    el.hidden = !rows.length;
    mount(el, html`${rows.slice(0, TOP).map((n) => Row(n, paint))}${more > 0 ? html`<button class="nt-row nt-more" type="button" @click=${openNotes}><span class="t-caption t-2 grow">${NOTE_SAY.more(more)}</span>${icon("chev-r", "chev")}</button>` : null}`);
  }
  paint();
  return { el, paint, seen() { setTimeout(() => { if (el.isConnected && !document.hidden) readNotes(); }, 1200); } };
}

export function openNotes() {
  const list = listNotes();
  openSheet({ title: NOTE_SAY.title, body: list.length ? html`<div class="nt-all">${list.map((n) => Row(n))}</div>` : html`<p class="t-body t-2">${NOTE_SAY.none}</p>` });
  readNotes();
}
