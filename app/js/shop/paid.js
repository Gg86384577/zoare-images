// 客人版 — 下單完成
// 訂單送出後來到這裡：一整頁封面色，「收到了」撐滿一行，商品站在訂單存根上，蓋章。
// 接著是一張匯款單：怎麼付款、填後五碼回報。
// 回報之後這一頁會自己往前走：核對中 → 付款確認 → 開始湊單（示範大約 5 秒就會自動對帳成功，湊單進度也會慢慢往前）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, num, mdTw } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, retrigger } from "../core/motion.js";
import { Yen, Stamp } from "../core/print.js";
import { session, getOrder, liveTier } from "../data/session.js";
import { TIERS, orderKind } from "../data/rules.js";
import { offerApp } from "../core/getapp.js";
import { ShopInstall } from "./install.js";
import { lineOf } from "./parts.js";
import { paintZone } from "./topbar.js";
import { FlowSteps, PayBlock, GroupCard, Missing, copyText, reveal, pageWidth, stackOf, statusView } from "./order.js";

/** 這一頁的三個階段：pay 等付款｜wait 核對中｜paid 已確認（之後都算）｜off 取消了 */
export const stageOf = (o) => (o.status === "待付款" ? "pay" : o.status === "已回報匯款" ? "wait" : o.status === "已取消" ? "off" : "paid");

/** 存根上蓋的章 */
export const SEAL = { pay: "已下單", wait: "核對中", paid: "已付款", off: "已取消" };
export const AMOUNT = { pay: "要付的金額", wait: "要付的金額", paid: "已付金額", off: "訂單金額" };

/** 大標和下面那句話，照訂單實際的內容說：有要湊單的才講湊單 */
export function wordsOf(o) {
  const k = orderKind(o), plan = k.kind === "plan", stage = stageOf(o);
  if (stage === "pay") return ["收到了", plan ? `訂單送出了。還差一步：付款後回報後五碼，確認後${k.what}就生效。` : `訂單送出了。還差一步：付款後回報後五碼，我們確認就${k.kind === "pool" ? "開始湊單" : "開始處理"}。`];
  if (stage === "wait") return ["核對中", "收到你的回報了。正在核對這筆款項，對到帳這一頁會自己往下走。"];
  if (stage === "off") return ["已取消", `這張訂單已取消。${statusView(o).next}`];
  return ["付好了", `付款確認了。${plan ? "不用寄送。" : statusView(o).next}`];       // 方案的細節在下面那一格說
}
/** 確認收款之後：只有一句話的（方案、代購）給 say；有分組的給 title、sub、note */
export function afterOf(o) {
  const k = orderKind(o);
  if (k.kind === "plan") {
    const u = session.get().user;
    return { say: k.tier ? `${TIERS[liveTier()].name}已經生效${u.until ? `，有效到 ${mdTw(u.until)}` : ""}。到「我的」可以看運費券和購物金。` : "開團素材包已經開通，不用寄送。" };      // 只買素材包：不講會員等級
  }
  if (!o.groups.length) return { say: `${statusView(o).next}有新進度會出現在訂單裡。` };
  const n = o.groups.filter((g) => g.state !== "direct").length;
  return n ? { title: "開始湊單", sub: `這張單加入了 ${n} 組`, note: "先付款的排前面。每一組湊滿就向日本叫貨，之後約 2–3 週到台灣。" } : { title: "準備出貨", sub: "", note: "" };
}
/** 訂單存根上的小字：哪一區、幾樣、幾件、折了多少 */
export const stubSay = (o) => `${lineOf(o.line).name}・${o.lines.length} 樣${orderKind(o).kind === "plan" ? "" : `・${o.lines.reduce((n, l) => n + (l.plan ? 0 : l.qty), 0)} 件`}${o.discount ? `・已折購物金 ${nt(o.discount)}` : ""}`;

export default function Paid({ params }) {
  const first = getOrder(params.id);
  if (!first) return Screen({ title: "下單完成", back: true, mast: "own", pg: "cover", className: "sb", body: Missing() });

  const id = first.id;
  const cards = new Map();
  let stage = "", status = "";
  let titleEl, subEl, flowHost, sealHost, amtLabel, amtEl, idEl, stageHost;

  /** 已確認收款之後要看的東西：批發是每一組的湊單進度，其他是一句接下來會怎樣 */
  function After(o) {
    const v = afterOf(o);
    if (v.say) return html`<div class="notice notice-ok"><span>${v.say}</span></div>`;
    cards.clear();
    for (const g of o.groups) cards.set(g.pool, GroupCard(o, g));
    return html`<div class="col g4">
      <div class="col"><h2 class="t-h1">${v.title}</h2>${v.sub ? html`<p class="t-caption t-2">${v.sub}</p>` : null}</div>
      <div class="sb-ogroups">${[...cards.values()]}</div>
      ${v.note ? html`<p class="t-caption t-2">${v.note}</p>` : null}
    </div>`;
  }

  /** 照訂單現在的狀態把整頁寫好；animate＝是從上一個階段走過來的（要有動態） */
  function paint(o, animate) {
    const was = stage;
    stage = stageOf(o);
    status = o.status;
    const [title, sub] = wordsOf(o);
    if (stage !== was) mount(sealHost, Stamp(SEAL[stage], { slam: true, tilt: -8 }));
    if (titleEl.textContent !== title) { titleEl.textContent = title; if (animate) retrigger(titleEl, "fx-print"); }
    subEl.textContent = sub;
    mount(flowHost, FlowSteps(stage === "paid" ? 3 : 2));
    amtLabel.textContent = AMOUNT[stage];
    if (stage !== was) {
      const block = stage === "paid" ? After(o) : PayBlock(o);
      stageHost.hidden = !block;
      mount(stageHost, block ? html`<div class=${animate ? "fx-rise" : ""}>${block}</div>` : null);
      if (animate) reveal(stageHost);
    }
  }

  const leave = (to) => { nav.pop(); nav.tab(to); };          // 先把這一頁收掉，再去別的分頁
  const el = Screen({
    title: "下單完成", mast: "own", pg: "zone", className: "sb sb-paid",
    left: html`<button class="icon-btn" type="button" aria-label="關閉，回購物車" @click=${() => nav.pop()}>${icon("x")}</button>`,
    body: html`
      <section class="section pg-zone sb-top sb-got">
        <h1 class="sb-huge fx-print" data-title aria-live="polite" ref=${(n) => { titleEl = n; }}></h1>
        <p class="t-body" ref=${(n) => { subEl = n; }}></p>
        ${params.notice ? html`<p class="notice notice-need" role="status">${icon("alert")}<span>${params.notice}</span></p>` : null}
        <span ref=${(n) => { flowHost = n; }}></span>
          <div class="ticket pg-paper sb-receipt">
            <div class="col g2">${stackOf(first, { max: 3, h: 46, room: pageWidth() - 150 })}<span class="t-caption t-2">${stubSay(first)}</span>
              <span class="t-caption sb-got-l" ref=${(n) => { amtLabel = n; }}></span><span class="pr-host" ref=${(n) => { amtEl = n; }}>${Yen(first.total, { size: 38 })}</span>
              <button class="btn btn-plain sb-oid" type="button" aria-label=${`複製訂單編號 ${id}`} @click=${() => copyText(id, { done: "已複製訂單編號", from: idEl })}><span class="num sb-select" ref=${(n) => { idEl = n; }}>${id}</span>${icon("copy", "ic-sm")}</button></div>
            <div class="stub" ref=${(n) => { sealHost = n; }}></div>
          </div>
      </section>
      <section class="section part" ref=${(n) => { stageHost = n; }}></section>
      <section class="section part">
        <div class="row g3">
          <button class="btn btn-ghost grow" type="button" @click=${() => nav.replace("order", { id })}>看訂單</button>
          <button class="btn btn-ghost grow" type="button" @click=${() => leave("browse")}>繼續逛</button>
        </div>
        ${offerApp() ? ShopInstall() : null}
      </section>`,
  });

  paint(first, false);
  paintZone(el, first.line);
  el.onShow = () => { countUp(amtEl.querySelector("b"), first.total, { fmt: num }); reveal(el); };
  el.onDestroy = session.subscribe(() => {
    const now = getOrder(id);
    if (!now || !el.isConnected) return;
    if (stageOf(now) !== stage || now.status !== status) paint(now, true);
    for (const g of now.groups) cards.get(g.pool)?.paint(now, g);       // 湊單進度在動：進度條原地滑過去
  });
  return el;
}
