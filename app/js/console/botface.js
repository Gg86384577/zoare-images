// 調度台 — bot 的樣子。每個 bot 是一個角色（造型＋材質＋顏色，自己挑），畫在 core/figure.js；
// 這裡加上眼睛和動作，眼睛說它現在在幹嘛：
//   idle 待命（慢慢眨眼、偶爾看旁邊）｜work 在做事（眼睛來回看、身體一上一下）｜wait 等你同意（睜大眼看你、跳一下）
//   stuck 卡住（眼睛打叉、抖一下）｜next 等著上場（往旁邊看）｜off 關著（閉眼、沒顏色）｜spare 還沒分工作｜done 做完（笑）
// 角色只是裝飾，旁邊一定有名字，所以旁白不唸。

import { html } from "../core/dom.js";
import { figure, figureNow } from "../core/figure.js";
import { softShadow } from "../core/shot.js";
import { chiefLook } from "../data/crew.js";
import { getLook } from "../data/figures.js";
import { botColor, paletteOf, figOf } from "../data/palette.js";
import { prefs } from "../data/prefs.js";

/** 每個 bot 眨眼的時間錯開（看代號決定，每次畫都一樣） */
export const phase = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 9;

/* 影子：角色的外形往右下移一點、過一層網屏，跟商品的影子一樣。同一個角色同一個大小只算一次 */
const DOT = { sm: 40, "": 52, lg: 92, xl: 148 };
const shades = new WeakMap();
function shade(pic, size) {
  const d = DOT[size];
  if (!d) return null;                                        // 最小的那種不畫影子
  let m = shades.get(pic);
  if (!m) shades.set(pic, (m = new Map()));
  if (!m.has(d)) m.set(d, softShadow(pic, d, d, { dy: 1 + d * 0.05, blur: 2 + d * 0.05, k: 0.22 }));
  const src = m.get(d), c = document.createElement("canvas"), pct = (v) => `${((parseFloat(v) / d) * 100).toFixed(2)}%`;
  c.width = src.width; c.height = src.height; c.className = "bf-sh";
  c.style.cssText = `left:${pct(src.style.left)};top:${pct(src.style.top)};width:${pct(src.style.width)};height:${pct(src.style.height)};opacity:${src.style.opacity}`;
  c.getContext("2d").drawImage(src, 0, 0);
  return c;
}

/* 捲到看不見的角色先停著，看得到再動：一頁二十幾個同時動，手機會跟不上 */
const eye = typeof IntersectionObserver === "function" ? new IntersectionObserver((list) => { for (const e of list) e.target.classList.toggle("is-away", !e.isIntersecting); }, { rootMargin: "60px" }) : null;

/** Figure({ look, mat, fig, pic, id, state, size, cls, lazy })：一個角色。pic＝自己放的圖（有就用它，沒有眼睛）。fig＝身上的三個顏色；大的才用整張圖，其他用一半大小的就夠清楚 */
export function Figure({ look, mat = "matte", fig, pic: own = "", id = "x", state = "idle", size = "", cls = "", lazy = false }) {
  const step = size === "lg" || size === "xl" ? 1 : 2;
  const l = getLook(look), pic = own ? html`<img class="bf-pic" src=${own} alt="" draggable="false">` : html`<canvas class="bf-pic" width="1" height="1"></canvas>`, eyes = html`<i class="bf-eyes"><i></i><i></i></i>`;
  const el = html`<span class="bf is-${state} ${size ? `bf-${size}` : ""} ${cls}" data-look=${l.id} aria-hidden="true"
    style=${`--c1:${fig[0]};--c2:${fig[1]};--c3:${fig[2]};--k:${phase(id)};--ex:${((l.ex[0] + l.ex[1]) * 50).toFixed(2)}%;--gap:${((l.ex[1] - l.ex[0]) * 100).toFixed(2)};--ey:${(l.ey * 100).toFixed(2)}%;--es:${l.size}`}>
    <i class="bf-b">${pic}${eyes}</i></span>`;
  eye?.observe(el);
  if (own) { el.classList.add("is-on", "is-own"); return el; }
  const show = (r) => { if (!r) return; pic.width = pic.height = r.pic.width; pic.getContext("2d").drawImage(r.pic, 0, 0); eyes.dataset.eye = r.eye; el.classList.add("is-on"); const s = shade(r.pic, size); if (s) el.prepend(s); };
  const now = figureNow(l, mat, fig, step);
  if (now) show(now); else { eyes.dataset.eye = l.eye === "dark" ? "ink" : l.eye; figure(l, mat, fig, step, { el, lazy }).then(show, () => el.classList.add("is-flat")); }
  return el;
}

/** BotFace(bot, { state, size })：bot＝crew.js 的一個 bot；size："xs"｜"sm"｜""｜"lg"｜"xl" */
export function BotFace(bot, { state = "idle", size = "", cls = "" } = {}) {
  const el = Figure({ look: bot.look, mat: bot.mat, pic: bot.pic, fig: botColor(bot.color).fig, id: bot.id, state, size, cls });
  el.dataset.face = bot.id;
  return el;
}

/** 調度員身上的顏色：自己選的，沒選就跟著調度台的主色 */
export const chiefFig = (color = chiefLook().color) => (color ? botColor(color).fig : figOf(paletteOf(prefs.get().console, "dark")["--action"]));
export function ChiefFace({ state = "idle", size = "", cls = "", as } = {}) {
  const me = as || chiefLook(), el = Figure({ look: me.look, mat: me.mat, pic: me.pic, fig: chiefFig(me.color), id: "chief", state: state === "calling" ? "work" : state, size, cls: `bf-chief ${cls}` });
  el.dataset.chief = "";
  return el;
}

/** AI 的小標誌：一家一種形狀＋顏色（bot 的角色各自不同，這個是整家的） */
export function AiMark(ai, cls = "") {
  const c = botColor(ai.color);
  return html`<span class="ai-mark am-${ai.shape} ${cls}" style=${`--a:${c.a};--b:${c.b}`} aria-hidden="true"><i></i><i></i></span>`;
}
