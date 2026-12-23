// 客人版 — 下單完成
// 訂單送出後來到這裡：先慶祝一下，再說怎麼付款、填後五碼回報。
// 回報之後這一頁會自己往前走：核對中 → 付款確認 → 開始湊單（示範大約 5 秒就會自動對帳成功，湊單進度也會慢慢往前）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { glint, countUp } from "../core/motion.js";
import { session, getOrder, liveTier } from "../data/session.js";
import { TIERS, orderKind } from "../data/rules.js";
import { lineOf } from "./parts.js";
import { FlowSteps, PayBlock, GroupCard, StatusChip, Missing, copyText, reveal, stackOf, statusView } from "./order.js";

/** 這一頁的三個階段：pay 等付款｜wait 核對中｜paid 已確認（之後都算）｜off 取消了 */
const stageOf = (o) => (o.status === "待付款" ? "pay" : o.status === "已回報匯款" ? "wait" : o.status === "已取消" ? "off" : "paid");

/** 會畫出來的打勾（一筆畫出來）；核對中換成沙漏 */
function Orb(stage) {
  const mark = stage === "wait" ? icon("hourglass") : stage === "off" ? icon("x")
    : html`<svg class="ic check-mark is-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
  return html`<span class="sb-done is-${stage}" aria-hidden="true">${mark}</span>`;
}

export default function Paid({ params }) {
  const first = getOrder(params.id);
  if (!first) return Screen({ title: "下單完成", back: true, className: "sb", body: Missing() });

  const id = first.id;
  const plansOnly = first.lines.every((l) => l.plan);
  const cards = new Map();
  let stage = "", status = "";
  let orbHost, titleEl, subEl, flowHost, chipHost, amtLabel, amtEl, idEl, stageHost, receipt;

  const words = (o) => {
    const k = orderKind(o);                       // 照訂單實際的內容說：有要湊單的才講湊單
    if (stage === "pay") return ["訂單送出了", plansOnly ? `還差一步：付款後回報後五碼，確認後${k.what}就生效。` : `還差一步：付款後回報後五碼，我們確認就${k.kind === "pool" ? "開始湊單" : "開始處理"}。`];
    if (stage === "wait") return ["收到你的回報了", "正在核對這筆款項，對到帳這一頁會自己往下走。"];
    if (stage === "off") return ["這張訂單已取消", statusView(o).next];
    return ["付款確認了", plansOnly ? "已確認收款，不用寄送。" : statusView(o).next];       // 方案的細節在下面那一格說
  };

  /** 已確認收款之後要看的東西：批發是每一組的湊單進度，其他是一句接下來會怎樣 */
  function After(o) {
    if (plansOnly) {
      const u = session.get().user;
      if (!orderKind(o).tier) return html`<div class="notice notice-ok">${icon("crown")}<span>開團素材包已經開通，不用寄送。</span></div>`;      // 只買素材包：不講會員等級
      return html`<div class="notice notice-ok">${icon("crown")}<span>${TIERS[liveTier()].name}已經生效${u.until ? `，有效到 ${md(u.until)}` : ""}。到「我的」可以看運費券和購物金。</span></div>`;
    }
    if (!o.groups.length) return html`<div class="notice notice-ok">${icon("sparkle")}<span>${statusView(o).next}有新進度會出現在訂單裡。</span></div>`;
    cards.clear();
    for (const g of o.groups) cards.set(g.pool, GroupCard(o, g));
    const pooled = o.groups.some((g) => g.state !== "direct");
    return html`<div class="col g3">
      <div class="section-head"><h2 class="t-heading">${pooled ? "開始湊單" : "準備出貨"}</h2>${pooled ? html`<span class="t-caption t-2">這張單加入了 ${o.groups.filter((g) => g.state !== "direct").length} 組</span>` : null}</div>
      ${[...cards.values()]}
      ${pooled ? html`<p class="t-caption t-2">先付款的排前面。每一組湊滿就向日本叫貨，之後約 2–3 週到台灣。</p>` : null}
    </div>`;
  }

  /** 照訂單現在的狀態把整頁寫好；animate＝是從上一個階段走過來的（要有動態） */
  function paint(o, animate) {
    const was = stage;
    stage = stageOf(o);
    status = o.status;
    const [title, sub] = words(o);
    if (stage !== was) mount(orbHost, Orb(stage));
    titleEl.textContent = title;
    subEl.textContent = sub;
    mount(flowHost, FlowSteps(stage === "paid" ? 3 : 2));
    mount(chipHost, StatusChip(o));
    amtLabel.textContent = stage === "paid" ? "已付金額" : stage === "off" ? "訂單金額" : "要付的金額";
    if (stage !== was) {
      const block = stage === "paid" ? After(o) : PayBlock(o);
      mount(stageHost, block ? html`<div class=${animate ? "fx-rise" : ""}>${block}</div>` : null);
      if (animate) reveal(stageHost);
    }
    if (animate && stage === "paid" && was !== "paid") glint(receipt);
  }

  const leave = (to) => { nav.pop(); nav.tab(to); };          // 先把這一頁收掉，再去別的分頁
  const el = Screen({
    title: "", className: "sb sb-paid",
    left: html`<button class="icon-btn" type="button" aria-label="關閉，回購物車" @click=${() => nav.pop()}>${icon("x")}</button>`,
    body: html`
      <header class="section sb-paid-hero fx-stagger">
        <span ref=${(n) => { orbHost = n; }}></span>
        <h1 class="t-display" aria-live="polite" ref=${(n) => { titleEl = n; }}></h1>
        <p class="t-body t-2" ref=${(n) => { subEl = n; }}></p>
        <span ref=${(n) => { flowHost = n; }}></span>
      </header>
      <div class="section fx-rise" style="--i:4">
        <section class="card-glass glass glass-float sb-receipt is-tint" ref=${(n) => { receipt = n; }}>
          <div class="row between g3"><span ref=${(n) => { chipHost = n; }}></span><span class="t-micro t-2">${lineOf(first.line).full}</span></div>
          <div class="row between g3">
            <div class="col g1"><span class="t-micro t-2">訂單編號</span>
              <button class="btn btn-plain sb-oid" type="button" aria-label=${`複製訂單編號 ${id}`} @click=${() => copyText(id, { done: "已複製訂單編號", from: idEl })}><span class="num sb-select" ref=${(n) => { idEl = n; }}>${id}</span>${icon("copy", "ic-sm")}</button></div>
            <div class="col g1 t-right"><span class="t-micro t-2" ref=${(n) => { amtLabel = n; }}></span><span class="t-price-xl" ref=${(n) => { amtEl = n; }}>${nt(0)}</span></div>
          </div>
          <div class="row g3 sb-receipt-foot">${stackOf(first, { max: 5 })}<span class="t-micro t-2">${first.lines.length} 樣${plansOnly ? "" : `・${first.lines.reduce((n, l) => n + (l.plan ? 0 : l.qty), 0)} 件`}${first.discount ? `・已折購物金 ${nt(first.discount)}` : ""}</span></div>
        </section>
      </div>
      <div class="section" ref=${(n) => { stageHost = n; }}></div>
      <div class="section fx-rise" style="--i:6">
        <div class="row g3">
          <button class="btn btn-soft grow" type="button" @click=${() => nav.replace("order", { id })}>${icon("receipt")}看訂單</button>
          <button class="btn btn-ghost grow" type="button" @click=${() => leave("browse")}>${icon("grid")}繼續逛</button>
        </div>
      </div>`,
  });

  paint(first, false);
  el.onShow = () => { countUp(amtEl, first.total, { fmt: nt }); reveal(el); if (stage === "pay" && !el.classList.contains("no-fx")) glint(receipt); };
  el.onDestroy = session.subscribe(() => {
    const now = getOrder(id);
    if (!now || !el.isConnected) return;
    if (stageOf(now) !== stage || now.status !== status) paint(now, true);
    for (const g of now.groups) cards.get(g.pool)?.paint(now, g);       // 湊單進度在動：進度條原地滑過去
  });
  return el;
}
