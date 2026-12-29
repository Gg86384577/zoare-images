// ZOARÉ app — 底部面板（玻璃、可以往下拖掉）、提示訊息、確認框
// 內建的 alert／confirm 在預覽頁不能用，所以都用這裡的。

import { html } from "./dom.js";
import { icon } from "./icons.js";
import { drag, reduced } from "./motion.js";
import { markFocus, backTo } from "./keepfocus.js";
import { near } from "./near.js";

const device = () => document.getElementById("device");
function host(cls) {
  const d = device();
  let h = d.querySelector(`:scope > .${cls}`);
  if (!h) { h = document.createElement("div"); h.className = cls; d.append(h); }
  return h;
}

const open = [];
const subs = new Set(), changed = () => { for (const fn of subs) fn(); };
/** 開了、關了一個面板的時候叫 fn（core/back.js：手機的返回鍵先關面板） */
export const onSheet = (fn) => { subs.add(fn); return () => subs.delete(fn); };
export const sheetCount = () => open.length;
export const closeTopSheet = () => open[open.length - 1]?.close();

/**
 * const s = openSheet({ title: "選款式", body: node, foot: node, onClose });
 * s.close()；s.body 是內容容器（要換內容可以直接改）
 */
export function openSheet({ title, body, foot, onClose, dismissible = true, className = "" } = {}) {
  const h = host("sheet-host");
  const scrim = html`<div class="sheet-scrim"></div>`;
  const el = html`<section class="sheet vellum ${className}" role="dialog" aria-modal="true" aria-label=${title || "面板"} tabindex="-1">
    <div class="sheet-grab"></div>
    ${title ? html`<header class="sheet-head"><h2 class="t-title clamp-1">${title}</h2><button class="icon-btn is-plain" type="button" aria-label="關閉" data-close>${icon("x")}</button></header>` : null}
    <div class="sheet-body">${body}</div>
    ${foot ? html`<footer class="sheet-foot">${foot}</footer>` : null}
  </section>`;
  const prevFocus = document.activeElement, opener = markFocus(prevFocus);       // 關掉以後游標回到打開它的那一顆（面板開著的時候重畫過，就找新的那一顆）
  let closed = false;

  function close(result) {
    if (closed) return;
    closed = true;
    const i = open.indexOf(api);
    if (i >= 0) open.splice(i, 1);
    el.style.transition = "transform 260ms cubic-bezier(.22, 1, .36, 1)";
    el.classList.remove("is-open");
    el.style.transform = "";
    scrim.classList.remove("is-open");
    const done = () => { el.remove(); scrim.remove(); };
    if (reduced()) done(); else setTimeout(done, 280);
    document.removeEventListener("keydown", onKey);
    try { if (prevFocus?.isConnected) prevFocus.focus?.({ preventScroll: true }); else if (!backTo(opener)) backTo(opener, device().querySelector(".stack > .screen:last-child")); } catch { /* 忽略 */ }
    onClose?.(result);
    changed();
  }
  const onKey = (e) => { if (e.key === "Escape" && dismissible && open[open.length - 1] === api) close(); };

  scrim.addEventListener("click", () => dismissible && close());
  el.querySelector("[data-close]")?.addEventListener("click", () => close());
  if (dismissible) {
    const handle = (target) => drag(target, {
      start: () => el.classList.add("is-dragging"),
      move: (_dx, dy) => { el.style.transform = `translateY(${Math.max(0, dy)}px)`; },
      end: (_dx, dy, vy) => {
        el.classList.remove("is-dragging");
        if (dy > 110 || vy > 0.6) close();
        else el.style.transform = "";
      },
    });
    handle(el.querySelector(".sheet-grab"));
  }

  h.append(scrim, el);
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    scrim.classList.add("is-open");
    el.classList.add("is-open");
    try { el.focus({ preventScroll: true }); } catch { /* 忽略 */ }
  }));

  const api = { el, body: el.querySelector(".sheet-body"), close };
  near(api.body);
  open.push(api);
  changed();
  return api;
}

export function closeAllSheets() { for (const s of [...open]) s.close(); }

/** 確認框：const ok = await confirmSheet({ title, text, yes: "送出訂單", no: "再看看" }) */
export function confirmSheet({ title, text, yes = "確定", no = "取消" } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({
      title,
      body: html`<p class="t-body">${text}</p>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => { answered = true; s.close(); resolve(false); }}>${no}</button>
        <button class="btn btn-primary" type="button" @click=${() => { answered = true; s.close(); resolve(true); }}>${yes}</button>`,
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}

/** 手指還在原地的第二下，吃掉：提示不見了，才不會按到底下的東西 */
function swallow(ms = 360) {
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  document.addEventListener("click", stop, true);
  setTimeout(() => document.removeEventListener("click", stop, true), ms);
}
/** 上方滑下來的玻璃提示：toast("已加入購物車", { icon: "check" })；要讓人反悔的加一顆按鈕：toast("刪掉了", { action: "復原", onAction: fn })。kind 一樣的（像連按兩次「加入」）原地換掉，不疊兩條 */
export function toast(text, { icon: ic = "check", action, onAction, kind = "", ms = action ? 6000 : 2200 } = {}) {
  const h = host("toast-host");
  const out = () => { el.classList.add("is-out"); setTimeout(() => el.remove(), 280); };
  const el = html`<div class="toast vellum ${action ? "has-act" : ""}" role="status">${ic ? icon(ic) : null}<span>${text}</span>${action
    ? html`<button class="toast-act" type="button" @click=${() => { out(); swallow(); onAction?.(); }}>${action}</button>` : null}</div>`;
  const old = kind && [...h.children].find((x) => x.dataset.kind === kind && !x.classList.contains("is-out"));
  if (kind) el.dataset.kind = kind;
  if (old) { el.classList.add("is-same"); old.replaceWith(el); } else h.append(el);
  while (h.children.length > 2) h.firstElementChild.remove();
  setTimeout(out, ms);
  return el;
}
