// 客人版 — 訂單查詢
// 大標下面先說「有幾張單等你處理」；下面用四顆籌碼分類（全部／待付款／處理中／已完成）。
// 一張單一張白卡，狀態是一小塊顏色：等你處理＝黃（排最上面）、進行中＝藍、寄出了＝綠。
// 上面有狀態、商品、金額、走到第幾步，還有這個狀態下最該做的那一件事。

import { html } from "../core/dom.js";
import { mdTw } from "../core/format.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { flip, retrigger } from "../core/motion.js";
import { session, mainOrders } from "../data/session.js";
import { nextAction } from "../data/rules.js";
import { etaOf } from "../data/trips.js";
import { lineOf } from "./parts.js";
import { Yen } from "../core/print.js";
import { statusView, pageOfOrder, pageWidth, stackOf, MiniSteps, copyText } from "./order.js";

export const FILTERS = [
  { id: "all", name: "全部", empty: "還沒有訂單", tip: "逛逛看有什麼想帶的，下單後會出現在這裡。" },
  { id: "pay", name: "待付款", empty: "沒有等你付款的訂單", tip: "下單後還沒付款的會出現在這裡。" },
  { id: "doing", name: "處理中", empty: "沒有處理中的訂單", tip: "付款之後到寄出之前的訂單會出現在這裡。" },
  { id: "done", name: "已完成", empty: "還沒有已完成的訂單", tip: "寄到 7-11 的訂單會出現在這裡。" },
];

const isNeed = (o) => statusView(o).tone === "need";
export const inFilter = (o, f) => f === "all" || statusView(o).bucket === f;
/** 全部的單：等你處理的（要付款、要選寄法）排最上面；todo＝等你處理的那幾張；title／sub 是頁首那兩句 */
export function ordersNow() {
  const all = mainOrders(), todo = all.filter(isNeed), orders = [...todo, ...all.filter((o) => !isNeed(o))], moving = orders.filter((o) => inFilter(o, "doing")).length;
  return { orders, todo, title: todo.length ? `有 ${todo.length} 張單等你處理` : orders.length ? "沒有要你處理的事" : "還沒有訂單",
    sub: todo.length ? "處理完，我們才能繼續往下走。" : moving ? `有 ${moving} 張單正在路上，有新進度這裡會更新。` : orders.length ? "之前的訂單都在下面。" : "下單之後，進度都會在這裡。" };
}
/** 卡片右上角：哪一天、哪一區、幾樣幾件 */
export function orderSay(o) {
  const qty = o.lines.reduce((n, l) => n + (l.plan ? 0 : l.qty), 0);
  return `${mdTw(o.at)}・${lineOf(o.line).name}・${o.lines.length} 樣${qty ? ` ${qty} 件` : ""}`;
}
/** 卡片下面那句：寄出了就是寄件單號（track）；不然是什麼時候到（eta）＋接下來會怎樣 */
export const footSay = (o) => (o.status === "已出貨" && o.track ? { track: o.track, eta: "", text: "" }
  : { track: "", eta: etaOf(o) || "", text: `${o.line === "daigou" && o.status === "已到貨" ? statusView(o).next.replace(/。$/, "") : nextAction(o)}。` });

export default function Orders({ params }) {
  const { orders, todo, title, sub } = ordersNow();
  const open = (o) => nav.push("order", { id: o.id });
  const count = (f) => orders.filter((o) => inFilter(o, f)).length;
  let filter = FILTERS.some((f) => f.id === params.status) ? params.status : "all";
  let chipsEl, listEl;

  /* ---------- 一張單 ---------- */
  function Card(o) {
    const v = statusView(o), pg = pageOfOrder(o), foot = footSay(o);
    let codeEl;
    const act = foot.track
      ? html`<button class="btn btn-ghost" type="button" @click=${() => copyText(o.track, { done: "已複製寄件單號", from: codeEl })}>複製寄件單號</button>`
      : html`<button class="btn ${o === todo[0] ? "btn-primary" : "btn-ghost"}" type="button" @click=${() => open(o)}>${v.act}</button>`;
    return html`<article class="sb-ocard" data-id=${o.id}>
      <button class="sb-ocard-main" type="button" @click=${() => open(o)}>
        <span class="row between g3">
          <span class=${`sb-state pg-${pg}`}>${v.label}</span>
          <span class="t-caption t-2 t-right">${orderSay(o)}</span>
        </span>
        <span class="sb-ocard-goods">${stackOf(o, { max: 3, h: 56, room: pageWidth() - 152 })}${Yen(o.total, { size: 28 })}</span>
        ${MiniSteps(o)}<span class="sr-only">，看這張訂單</span>
      </button>
      <div class="sb-ocard-foot">
        <span class="t-caption t-2 grow">${foot.track ? html`寄件單號<br><span class="num sb-select" ref=${(n) => { codeEl = n; }}>${foot.track}</span>` : html`${foot.eta ? html`<b class="sb-geta">${foot.eta}</b>` : null}${foot.text}`}</span>
        ${act}
      </div>
    </article>`;
  }
  const cards = new Map(orders.map((o) => [o.id, Card(o)]));

  function Empty(f) {
    return html`<div class="section sb-none is-in"><p class="t-h1">${f.empty}</p><p class="t-body t-2">${f.tip}</p>
      ${f.id === "all" ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.tab("browse")}>去逛逛</button>`
      : html`<button class="btn btn-ghost" type="button" @click=${() => pick("all")}>看全部訂單</button>`}</div>`;
  }

  /** 換分類：留著的滑到新位置，新出現的浮上來 */
  function show(animate) {
    const f = FILTERS.find((x) => x.id === filter);
    const list = orders.filter((o) => inFilter(o, filter)).map((o) => cards.get(o.id));
    for (const b of chipsEl.querySelectorAll(".chip")) { const on = b.dataset.f === filter; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    const place = () => listEl.replaceChildren(...(list.length ? list : [Empty(f)]));
    if (!animate) { place(); return; }
    const stay = list.filter((c) => c.isConnected);
    flip(stay, place);
    for (const c of listEl.children) if (!stay.includes(c)) retrigger(c, "fx-rise");
  }
  function pick(id) {
    if (id === filter) return;
    filter = id;
    params.status = id;          // 記在這一頁的參數裡，回來或重畫時還是同一個分類
    show(true);
  }

  const el = Screen({
    title: "訂單查詢", back: true, pg: "alt", className: "sb sb-orders",
    mast: html`<div class="sb-omast fx-rise">
      <p class="t-title">${title}</p>
      <p class="t-caption t-2">${sub}</p></div>`,
    body: html`
      <div class="section sb-chips-bar sticky-bar">
        <div class="chips sb-chips" role="group" aria-label="訂單分類" ref=${(n) => { chipsEl = n; }}>
          ${FILTERS.map((f) => html`<button class="chip" type="button" data-f=${f.id} @click=${() => pick(f.id)}>${f.name}<b class="num">${count(f.id)}</b></button>`)}
        </div>
      </div>
      ${params.notice ? html`<div class="section"><div class="notice notice-need" role="status">${icon("alert")}<span class="col g2 grow"><span class="is-lines">${params.notice}</span>
        ${params.left ? html`<button class="btn btn-ghost" type="button" @click=${() => nav.tab("cart")}>回購物車再送一次</button>` : null}</span></div></div>` : null}
      <div class="sb-pile" ref=${(n) => { listEl = n; }}></div>`,
  });
  show(false);

  // 訂單狀態有變（例如付款對到了）就重畫一次；只是湊單百分比在動不用管
  const shape = () => mainOrders().map((o) => `${o.id}:${o.status}:${o.ship || ""}`).join();
  let seen = shape();
  el.onDestroy = session.subscribe(() => {
    if (shape() === seen || !el.isConnected) return;
    seen = shape();
    if (nav.route === "orders") nav.refresh();
  });
  return el;
}
