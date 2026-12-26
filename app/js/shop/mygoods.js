// 客人版 — 我的貨（「我的」最上面那一塊）
// 上半「湊單狀況」：一張白卡，有你的單的每個湊單組一列，你買的商品站在進度條上，右邊是百分比。
// 下半「什麼時候寄出」：一批貨一列，日期最大；要你處理的排第一個，前面標一小塊黃。
// 湊單進度會自己動：數字和進度條原地更新；多一批、少一批或走到下一步才重排。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { nav } from "../core/app.js";
import { countUp } from "../core/motion.js";
import { listOrders, poolNow } from "../data/session.js";
import { getItem } from "../data/catalog.js";
import { myGoods } from "../data/trips.js";
import { Standing } from "./pools.js";
import { growBars } from "./home.js";
import { PhotoStack } from "./order.js";

export const goodsOf = (lines) => { const seen = new Set(); return lines.filter((l) => !seen.has(l.id) && seen.add(l.id)).map((l) => ({ ...getItem(l.id), id: l.id, img: l.img })); };
export const qtyOf = (lines) => `${new Set(lines.map((l) => l.id)).size} 樣 ${lines.reduce((n, l) => n + l.qty, 0)} 件`;
const openOrder = (o) => nav.push("order", { id: o.id });

/** 現在的貨：pools 正在湊的（最多先列四組，more＝還有幾組）、unpaid 還沒付款的、ships 什麼時候寄出；why＝都沒有的時候說的話 */
export function goodsNow() {
  const orders = listOrders(), g = myGoods(orders);
  for (const p of g.pools) p.pct = Math.max(p.pct, Math.round(poolNow(p.pool)?.pct ?? 0));
  const top = g.pools.slice(0, 4), more = g.pools.length - top.length;
  return { ...g, top, more, any: orders.length > 0, why: orders.length ? "現在沒有在湊單的貨。" : "你還沒有訂單。下單付款之後，湊到幾成、什麼時候寄出，都會寫在這裡。" };
}
/** 一組還差多少；nth＝你排第幾位（先付款的排前面，先寄） */
export const leftSay = (pct, nth = Infinity) => (pct >= 100 ? "湊滿了，準備叫貨" : `還差 ${100 - pct}%${nth < Infinity ? `・排第 ${nth} 位` : " 就叫貨"}`);
export const unpaidSay = (o) => `付款後才${o.groups.some((g) => g.state === "wait") ? "開始湊單" : "開始處理"}・${qtyOf(o.lines.filter((l) => !l.plan))}`;
export const GOODS_NOTE = "湊滿就向日本叫貨，約 2–3 週到台灣，到了就寄給你。";

/** 回傳 { board 湊單狀況（放在大標下面）, times 什麼時候寄出（下一頁）, paint(會不會動) } */
export function MyGoods() {
  const board = html`<div class="me-board"></div>`, times = html`<section class="section part me-times"></section>`;
  const live = new Map();                     // 湊單組 → 那一列會動的地方
  let shown = "";

  /** 一個湊單組：你買的商品站在進度條上 */
  function PoolRow(p) {
    let pctEl, bar, leftEl;
    const go = () => (p.orders.length > 1 ? nav.push("orders", { status: "doing" }) : openOrder(p.orders[0]));
    const el = html`<button class="pl-row me-pool" type="button" data-pool=${p.pool} @click=${go}>
      <span class="pl-shelf">${Standing(goodsOf(p.lines), { room: 210, height: 54 })}<b class="fat pl-pct"><span ref=${(n) => { pctEl = n; }}>${p.pct}</span><small>%</small></b></span>
      <span class="progress pl-bar is-live" aria-hidden="true" ref=${(n) => { bar = n; }}><i style=${`width:${Math.max(2, p.pct)}%`}></i></span>
      <span class="pl-cap"><b class="t-title pl-name">${p.label}</b><span class="t-caption nowrap pl-n">${qtyOf(p.lines)}${icon("chev-r", "ic-xs")}</span></span>
      <span class="t-caption pl-state" ref=${(n) => { leftEl = n; }}></span>
    </button>`;
    const say = (pct) => { leftEl.textContent = leftSay(pct, p.nth); bar.classList.toggle("is-live", pct < 100); };
    say(p.pct);
    live.set(p.pool, { pct: p.pct, set(pct, moving) {
      if (pct === this.pct) return;
      bar.firstElementChild.style.width = `${Math.max(2, pct)}%`;
      if (moving) countUp(pctEl, pct, { from: this.pct }); else pctEl.textContent = String(pct);
      say(pct);
      this.pct = pct;
    }, rise() { countUp(pctEl, this.pct); } });
    return el;
  }

  /** 還沒付款的單：淡黃一條，寫清楚付了才會開始湊 */
  const Unpaid = (o) => html`<button class="me-unpaid pg-lemon" type="button" @click=${() => openOrder(o)}>
    <span class="col grow"><b class="t-title">${nt(o.total)} 還沒付款</b><span class="t-caption t-2">${unpaidSay(o)}</span></span>${icon("chev-r", "chev")}</button>`;

  /** 一批貨一列：日期用大數字，寫不出日期的用一句話 */
  function TimeRow(t) {
    const isDate = /^[\d/–]+$/.test(t.when);
    return html`<button class="me-time" type="button" data-step=${t.step} @click=${() => openOrder(t.order)}>
      <span class="me-time-when"><span class=${t.step === "ask" ? "badge badge-need" : "t-caption t-2"}>${t.tag}</span><b class=${isDate ? "fat" : "ming"}>${t.when}</b></span>
      ${PhotoStack(goodsOf(t.lines), { max: 2, h: 52, room: 120 })}
      <span class="t-caption t-2 me-time-why">${t.why}</span>
      <span class="t-micro t-2 me-time-no">${t.label ? `${t.label}・` : ""}${qtyOf(t.lines)}・${t.order.id}${icon("chev-r", "ic-xs")}</span>
    </button>`;
  }

  function paint(moving) {
    const g = goodsNow(), { top, more } = g;
    const key = JSON.stringify([g.pools.map((p) => [p.pool, p.pct >= 100, p.lines.length, p.nth]), g.unpaid.map((o) => o.id), g.ships.map((t) => [t.id, t.step, t.when]), g.any]);
    if (key === shown) { for (const p of g.pools) live.get(p.pool)?.set(p.pct, moving); return; }
    shown = key;
    live.clear();
    board.replaceChildren(html`
      <div class="me-board-t"><h2 class="t-h1">湊單狀況</h2><button class="me-all" type="button" @click=${() => nav.push("pools")}>${more ? `還有 ${more} 組` : "看每一組"}</button></div>
      ${top.length ? null : html`<p class="t-body">${g.why}</p>`}
      ${top.length || g.unpaid.length ? html`<div class="me-goods pg-paper">${top.length ? html`<div class="pl-rows">${top.map(PoolRow)}</div>` : null}${g.unpaid.slice(0, 2).map(Unpaid)}</div>` : null}
      ${top.length ? html`<p class="t-caption t-2">${GOODS_NOTE}</p>` : null}
      ${g.any ? null : html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.tab("browse")}>去逛逛</button>`}`);
    times.hidden = !g.ships.length;
    times.replaceChildren(html`<h2 class="t-h1">什麼時候寄出</h2><div class="me-timelist">${g.ships.slice(0, 6).map(TimeRow)}</div>`);
  }
  paint(false);
  return { board, times, paint, show() { growBars(board); for (const r of live.values()) r.rise(); } };
}
