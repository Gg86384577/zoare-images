// 首頁、逛逛共用的最上面：三區的字、這一區的紙是什麼顏色、往下滑收起來往上滑一點就回來。樣式在 css/home.css 的「上面那一排」。
import { html } from "../core/dom.js";
import { nav } from "../core/app.js";
import { LINES } from "./parts.js";

/** 搜尋框裡的提示，每一區找的東西不一樣（老闆 12/27：不要寫角色，寫 IP） */
export const FIND = { jp: "找商品、IP", women: "找衣服、款式", daigou: "找商品、品牌" };

/** node 裡面用這一區的紙：--k-paper 紙、--k-ink 挖空的字、--k-tint 小卡、--k-text 紙上的字。顏色本人在整台裝置上（data/prefs.js 放的），客人一換就跟著變。回傳紙的顏色 */
export function paintZone(node, id) {
  for (const k of ["paper", "ink", "tint", "text"]) node.style.setProperty(`--k-${k}`, `var(--z-${id}-${k})`);
  node.dataset.zone = id;      // 字的粗細也跟著區（tokens.css：女裝整區都是細字）
  return `var(--z-${id}-paper)`;
}
/** 分頁列上的那幾頁：紙換了，下面選取的那一格也跟著換 */
export function wearZone(el, id, tab) {
  el.lens = paintZone(el, id);
  if (el.isConnected) nav.tabEl(tab)?.closest(".tabbar")?.style.setProperty("--lens", el.lens);
}

/** IP批發｜女裝批發｜各國代購。el.mark(id) 換底線在哪一區 */
export function Zones(onPick) {
  const el = html`<div class="hm-zones" role="group" aria-label="選擇要逛哪一種">${LINES.map((l) => html`<button type="button" data-line=${l.id} @click=${() => onPick(l.id)}>${l.name}</button>`)}</div>`;
  el.mark = (id) => { for (const b of el.children) b.setAttribute("aria-pressed", String(b.dataset.line === id)); };
  return el;
}
/** 從哪一邊推進來：右邊 1、左邊 -1 */
export const sideOf = (to, from) => (LINES.findIndex((l) => l.id === to) > LINES.findIndex((l) => l.id === from) ? 1 : -1);

/**
 * 往下滑一點點（24）：上面那一排收起來，畫面都給商品；往上滑一點點（12）就回來。
 * is-sc 離開最上面了｜is-hz 收起來了。onMove(y) 每次滑動都叫；keep() 回答 true 的時候先不要收（正在打字）
 */
export function shyTop(el, sc, { onMove, keep } = {}) {
  let edge = 0;                // 收著的時候是最深滑到哪裡，開著的時候是最上面到哪裡
  const sync = () => {
    const y = Math.max(0, sc.scrollTop), hid = el.classList.contains("is-hz");
    el.classList.toggle("is-sc", y > 30);
    onMove?.(y);
    edge = hid ? Math.max(edge, y) : Math.min(edge, y);
    if (hid ? y < 30 || y < edge - 12 : y > 54 && y > edge + 24 && !keep?.()) { el.classList.toggle("is-hz", !hid); edge = y; }
  };
  sc.addEventListener("scroll", sync, { passive: true });
  return { sync, show() { el.classList.remove("is-hz"); edge = sc.scrollTop; sync(); } };
}
