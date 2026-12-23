// 客人版 — 訂單進度（一張訂單走到哪、接下來會怎樣）
// 這個檔的前半是「訂單共用零件」：狀態標籤、進度條、付款區塊、湊單組卡片、複製、客服 LINE。
// 結帳、下單完成、訂單查詢、我的 這幾個畫面也從這裡拿，樣子才會一致。後半才是「訂單進度」這個畫面。

import { html, nextFrame } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdhm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { bump, shake, glint, reduced } from "../core/motion.js";
import { session, getOrder, poolNow, groupText, reportPayment, chooseShip, cancelOrder, cancelBlock } from "../data/session.js";
import { ORIGIN, orderProgress, orderKind, needsShipChoice, shipFee, daigouText } from "../data/rules.js";
import { getItem } from "../data/catalog.js";
import { lineOf } from "./parts.js";

/* ================================================================== 訂單共用零件 */

/** 客服的官方 LINE 帳號 */
export const LINE_ID = "@475fizio";

/** 付款資料：示範用的假資料。正式版由後台設定，這裡絕對不放真的帳號 */
const DEMO_PAY = { bank: "示範銀行（代碼 000）", account: "0000-0000-0000-00", holder: "示範戶名", linepay: "ZOARÉ（示範收款方）" };

export const smooth = () => (reduced() ? "auto" : "smooth");

/** 進度條先停在 0，畫面放上去之後才長到該有的長度（data-v 記著目標值） */
export const reveal = (root) => nextFrame().then(() => { for (const b of root.querySelectorAll("[data-v]")) b.style.setProperty("--v", b.dataset.v); });

/**
 * 複製文字。要在「點按鈕的當下」直接呼叫。
 * 這台裝置不給自動複製時，把 from 那段字選起來，讓客人自己長按複製。
 */
export async function copyText(text, { done = "已複製", from } = {}) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done, { icon: "copy" });
    return true;
  } catch {
    if (from) {
      const range = document.createRange();
      range.selectNodeContents(from);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    toast(from ? "已經幫你選起來，長按就能複製" : "這台裝置不能自動複製，請手動抄一下", { icon: "info", ms: 3200 });
    return false;
  }
}

/** 客服 LINE：面板裡放 ID，可以複製（預覽版不能直接跳去 LINE） */
export function openLine(orderId) {
  let idEl;
  openSheet({
    title: "客服 LINE",
    body: html`<p class="t-body">在 LINE 用 ID 搜尋、加我們好友，有問題直接問。${orderId ? "把訂單編號一起貼給客服，會查得比較快。" : ""}</p>
      <div class="sb-idbox"><span class="col g1 grow"><span class="t-micro t-2">LINE ID</span><span class="t-heading sb-select" ref=${(n) => { idEl = n; }}>${LINE_ID}</span></span>
        <button class="btn btn-line" type="button" @click=${() => copyText(LINE_ID, { done: "已複製 LINE ID", from: idEl })}>${icon("copy")}複製 ID</button></div>
      ${orderId ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => copyText(orderId, { done: "已複製訂單編號" })}>${icon("receipt")}複製訂單編號 ${orderId}</button>` : null}
      <p class="t-caption t-2">直接幫你打開 LINE 的按鈕，安裝版才有。</p>`,
  });
}

/** 有的到了、有的還在路上，而且客人還沒選：要問「先寄」還是「等齊再寄」（規則在 data/rules.js） */
export { needsShipChoice };

/**
 * 訂單狀態 → 給客人看的說法。
 * label 標籤上的字｜tone 顏色｜icon 圖示｜bucket 訂單查詢的分類（pay 待付款／doing 處理中／done 已完成／off 取消）
 * head 現在在哪（一句大字）｜next 接下來會怎樣（一句話）｜act 這個狀態客人最可能要做的事
 */
export function statusView(o) {
  const k = orderKind(o);                                                          // 這張單實際上是哪一種（照內容，不是只看哪條線）
  const dg = k.kind === "daigou";
  const self = dg && k.buy === "self";                                             // 整張都是客人自己在官網買的
  const pool = k.kind === "pool";                                                  // 這張單有要湊單的組
  const plan = k.kind === "plan";                                                  // 只買會員方案／素材包：不用寄東西
  const from = k.from ? `從${k.from}` : "";                                        // 不用湊單的：從哪一國出貨
  // 只買方案的單，確認收款就結束了：後面不管資料上寫到哪一站，都是「已開通」（不會出現備貨、寄送）
  const opened = { label: "已開通", tone: "now", icon: "crown", bucket: "done", head: `${k.what}已開通`, act: "看明細",
    next: `已確認收款，不用寄送。${k.tier ? "到「我的」可以看運費券和購物金。" : ""}` };
  if (plan && ["已叫貨", "已到貨", "已出貨"].includes(o.status)) return opened;
  switch (o.status) {
    case "待付款": return { label: "待付款", tone: "need", icon: "coin", bucket: "pay", head: "等你付款", act: "去付款",
      next: plan ? `付款後回報後五碼，確認收款後${k.what}就生效。` : `付款後回報後五碼，確認收款就${pool ? "開始湊單" : "開始處理"}。` };
    case "已回報匯款": return { label: "核對付款中", tone: "pre", icon: "hourglass", bucket: "doing", head: "正在核對你的付款", act: "看進度",
      next: "對到帳就會變成「已付款」，你不用再做什麼。" };
    case "已付款": if (plan) return opened;
      return { label: pool ? "湊單中" : self ? "等你下單" : dg ? "準備代買" : "安排出貨", tone: "action", icon: pool ? "users" : dg ? "sparkle" : "box", bucket: "doing",
      head: pool ? "正在湊單" : self ? "換你到官網下單" : dg ? "準備幫你買" : "正在安排出貨", act: pool ? "看湊單進度" : "看進度",
      next: pool ? "每一組湊滿就向日本叫貨，之後約 2–3 週到台灣。" : dg ? daigouText(o.lines).text
        : k.ship && k.allPre ? `預購：${k.ship}${from}出貨，之後約 1–2 週到台灣。`
        : k.clrOnly ? `限量現貨，不用湊單，備好貨就${from}寄來台灣。`
        : `備好貨就${from}寄來台灣，大約 1–2 週。${k.ship ? `預購的 ${k.ship}出貨。` : ""}` };
    case "已叫貨": return { label: pool ? "已向日本叫貨" : self ? "日本已收到" : dg ? "已買到" : "備貨中", tone: "action", icon: "plane", bucket: "doing",
      head: pool ? "已經向日本叫貨" : self ? "日本收到了，正在寄回台灣" : dg ? "買到了，正在寄回台灣" : "備貨中，準備寄來台灣", act: "看進度",
      next: pool || dg ? `貨在路上，大約 ${pool ? "2–3" : "1–2"} 週到台灣，到了這裡會更新。`
        : k.clrOnly ? `備好貨就${from}寄來台灣，到了這裡會更新。` : `備好貨就${from}寄來台灣，大約 1–2 週，到了這裡會更新。` };
    case "已到貨": { const ask = needsShipChoice(o); const waiting = o.ship === "together" && o.groups.some((g) => ["wait", "pool", "po"].includes(g.state));
      return { label: ask ? "等你選寄法" : "已到台灣", tone: ask ? "need" : "now", icon: "box", bucket: "doing",
      head: ask ? "有一部分到台灣了" : "到台灣了", act: ask ? "選寄送方式" : "看進度",
      next: ask ? "選一下：已到的先寄，還是等全部到齊再一起寄。" : waiting ? "先幫你留著，等其他的到齊再一起寄。"
        : dg ? "秤重後會通知你補運費，補完就用 7-11 賣貨便寄給你。" : "正在包裝，接著用 7-11 賣貨便寄給你。" }; }
    case "已出貨": return { label: "已寄出", tone: "now", icon: "truck", bucket: "done", head: "已經寄到 7-11", act: "看取貨資訊", next: "到店會收到簡訊，記得帶證件去取貨。" };
    default: return { label: "已取消", tone: "mute", icon: "x", bucket: "off", head: "這張訂單已取消", act: "看明細", next: "沒有扣任何款項。想買的話可以重新下單。" };
  }
}

/** 狀態小標籤（有圖示也有字，不只靠顏色） */
export function StatusChip(o) {
  const v = statusView(o);
  return html`<span class="badge badge-${v.tone}">${icon(v.icon)}${v.label}</span>`;
}

/** 疊在一起的小圖。items：[{ img, photo? } 或 { plan: true }]；超過 max 張顯示「+N」 */
export function PhotoStack(items, { max = 4 } = {}) {
  const show = items.slice(0, max), more = items.length - show.length;
  return html`<span class="sb-stack" aria-hidden="true">
    ${show.map((x) => (x.img ? html`<img class="thumb thumb-sm ${x.photo ? "is-photo" : ""}" src=${x.img} alt="" loading="lazy" decoding="async">` : html`<span class="thumb thumb-sm sb-stack-ico">${icon("crown", "ic-sm")}</span>`))}
    ${more > 0 ? html`<span class="thumb thumb-sm sb-stack-ico num">+${more}</span>` : null}
  </span>`;
}
/** 一張訂單的小圖 */
export const stackOf = (o, opts) => PhotoStack(o.lines.map((l) => (l.img ? { img: l.img, photo: getItem(l.id)?.photo } : { plan: true })), opts);

/** 買東西的三步：購物車 → 結帳 → 付款（now＝現在在第幾步，從 0 算） */
export function FlowSteps(now) {
  return html`<ol class="sb-flow" aria-label="下單步驟">${["購物車", "結帳", "付款"].map((t, i) => html`
    <li class=${i < now ? "is-done" : i === now ? "is-now" : ""} aria-current=${i === now ? "step" : null}>
      <span class="station ${i < now ? "is-done" : i === now ? "is-now" : ""}">${i < now ? icon("check", "ic-xs") : i + 1}</span><span class="t-micro">${t}</span></li>`)}</ol>`;
}

const SHORT = { jp: ["下單", "回報", "收款", "叫貨", "到台灣", "寄出"], women: ["下單", "回報", "收款", "備貨", "到台灣", "寄出"], daigou: ["下單", "回報", "收款", "買到", "到台灣", "寄出"] };
const STEP_ICON = ["receipt", "send", "coin", "plane", "box", "truck"];
/** 六站下面的短字：不用湊單的批發單用「備貨」那一組（不是向日本叫貨）；只買會員方案的單只有前三站 */
const shortOf = (o) => { const k = orderKind(o).kind; return k === "direct" ? SHORT.women : k === "plan" ? ["下單", "回報", "開通"] : SHORT[o.line] || SHORT.jp; };
/** 站數不是六站時（只買會員方案是三站），格子照實際站數平分 */
const colsOf = (steps) => (steps.length === 6 ? null : `grid-template-columns:repeat(${steps.length},minmax(0,1fr))`);

/** 訂單的六站（有字）：做完的打勾、現在這站會發亮 */
export function StepStrip(o) {
  const steps = orderProgress(o), names = shortOf(o);
  return html`<ol class="sb-strip" style=${colsOf(steps)} aria-label="訂單進度">${steps.map((s, i) => html`
    <li class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""} aria-current=${s.state === "now" ? "step" : null}>
      <span class="station ${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}">${s.state === "done" ? icon("check", "ic-xs") : icon(STEP_ICON[i], "ic-xs")}</span>
      <span class="t-badge">${names[i]}</span></li>`)}</ol>`;
}

/** 訂單卡上的迷你進度：六小段，走到哪亮到哪，旁邊寫現在這一步 */
export function MiniSteps(o) {
  const steps = orderProgress(o);
  const at = steps.findIndex((s) => s.state === "now");
  const n = o.status === "已取消" ? 0 : at < 0 ? steps.length : at + 1;
  const name = o.status === "已取消" ? "已取消" : steps[Math.min(steps.length, n) - 1]?.label || "";
  return html`<span class="sb-mini" role="img" aria-label=${`進度第 ${n} 步，共 ${steps.length} 步：${name}`}>
    <span class="sb-mini-bar" style=${colsOf(steps)}>${steps.map((s) => html`<i class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}></i>`)}</span>
    <span class="t-micro t-2 num nowrap">${n}／${steps.length}・${name}</span>
  </span>`;
}

/** 分組的名字：湊單組用代號；不用湊單的寫從哪裡出貨（代號是 direct-kr、預購是 direct-kr-pre） */
export const groupTitle = (g) => (String(g.pool).startsWith("direct-") ? `從${ORIGIN[g.origin || g.pool.split("-")[1]] || "當地"}出貨` : g.pool === "clr" ? "跳樓大拍賣" : g.label);

/**
 * 訂單裡的一個湊單組：名字、進度條、一句現在的狀態、這組有哪些商品。
 * 回傳的元素有 .paint(order, group)，資料變了呼叫它就會原地更新（進度條會滑過去）。
 */
export function GroupCard(order, group) {
  let tagEl, barEl, textEl;
  // 這一組有哪些商品：新訂單每一列記著自己的組（grp）；舊訂單沒記，不用湊單的就全部算同一組
  const mine = order.lines.filter((l) => !l.plan && (group.state === "direct" ? (l.grp ? l.grp === group.pool : !l.pool) : l.pool === group.pool));
  const el = html`<article class="card card-pad col g3 sb-ogroup">
    <div class="row between g3"><span class="t-name t-strong clamp-1">${groupTitle(group)}</span><span ref=${(n) => { tagEl = n; }}></span></div>
    <span class="progress progress-lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label=${`${groupTitle(group)} 的進度`} data-v="0" ref=${(n) => { barEl = n; }}><i></i></span>
    <p class="t-caption t-2" ref=${(n) => { textEl = n; }}></p>
    ${mine.length ? html`<div class="row g3">${PhotoStack(mine.map((l) => ({ img: l.img, photo: getItem(l.id)?.photo })), { max: 5 })}<span class="t-micro t-2">${mine.length} 樣・${mine.reduce((n, l) => n + l.qty, 0)} 件</span></div>` : null}
  </article>`;
  let last = "";
  el.paint = (o, g) => {
    const pooling = g.state === "wait" || g.state === "pool";
    const pct = g.state === "wait" ? poolNow(g.pool)?.pct ?? g.pct : g.state === "pool" ? g.pct : 100;
    const tag = pooling ? `${pct}%` : { po: "已叫貨", arr: "已到台灣", sh: "已寄出", direct: g.ship ? "預購" : "不用湊單" }[g.state] || "";
    if (tag !== last) {
      tagEl.className = pooling ? `t-title num ${pct >= 100 ? "t-ok" : "t-action"}` : `badge ${g.state === "direct" ? "badge-mute" : g.state === "po" ? "badge-action" : "badge-now"}`;
      tagEl.textContent = tag;
      if (last && el.isConnected) bump(tagEl);
      last = tag;
    }
    barEl.hidden = g.state === "direct";
    barEl.className = `progress progress-lg ${g.state === "pool" && pct < 100 ? "is-live" : pooling ? "" : "is-ok"}`;
    barEl.setAttribute("aria-valuenow", String(pct));
    barEl.dataset.v = String(Math.max(4, pct));
    if (el.isConnected) barEl.style.setProperty("--v", barEl.dataset.v);
    const tail = g.state !== "arr" ? "" : o.ship === "first" ? "，會先寄出" : o.ship === "together" ? "，先幫你留著，等其他到齊一起寄" : needsShipChoice(o) ? "，等你選要不要先寄" : "，準備寄出";
    textEl.textContent = `${groupText(g)}${tail}。`;
  };
  el.paint(order, group);
  return el;
}

/** 後五碼輸入：一格一個數字（其實是一個輸入框蓋在五個格子上） */
function FiveInput({ id, label, hint }) {
  let input, box, hintEl;
  const el = html`<div class="field">
    <label for=${id}>${label}</label>
    <div class="sb-five" ref=${(n) => { box = n; }}>
      <input id=${id} class="sb-five-input" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" aria-describedby=${`${id}-hint`} ref=${(n) => { input = n; }} @input=${() => paint()} />
      <div class="sb-five-cells num" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    </div>
    <p class="field-hint" id=${`${id}-hint`} ref=${(n) => { hintEl = n; }}>${hint}</p>
  </div>`;
  function paint(error) {
    const v = input.value.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 5);     // 全形數字也收
    if (input.value !== v) input.value = v;
    [...box.querySelectorAll("i")].forEach((c, i) => { c.textContent = v[i] || ""; c.classList.toggle("is-on", i === Math.min(4, v.length)); });
    el.classList.toggle("is-error", !!error);
    hintEl.replaceChildren(error ? html`${icon("alert", "ic-xs")}${error}` : hint);
    if (error) shake(box);
  }
  paint();
  return { el, get value() { return input.value; }, fail: (text) => paint(text), focus: () => input.focus({ preventScroll: true }) };
}

/**
 * 付款區塊：照訂單狀態換樣子。
 *   待付款 → 怎麼付（示範資料）＋後五碼＋「回報匯款」
 *   已回報 → 核對中（會自己變成已付款）
 *   之後   → 一行「已確認收款」
 */
export function PayBlock(order) {
  if (order.status === "已取消") return null;
  if (order.status === "已回報匯款") return html`<section class="card-glass glass sb-pay" aria-live="polite">
      <div class="row g4"><span class="sb-pay-ico is-floating">${icon("hourglass")}</span>
        <div class="col grow"><h2 class="t-title">正在核對你的付款</h2><p class="t-caption t-2">後五碼 <b class="num">${order.paid5}</b>・<span class="num">${nt(order.total)}</span></p></div></div>
      <span class="progress sb-wait" role="progressbar" aria-label="核對中"><i></i></span>
      <p class="t-caption t-2">對到帳就會自動變成「已付款」，你不用再做什麼。（示範大約 5 秒）</p>
    </section>`;
  if (order.status !== "待付款") return html`<div class="notice notice-ok">${icon("check")}<span>已確認收款 <b class="num">${nt(order.total)}</b>${order.paid5 ? `（後五碼 ${order.paid5}）` : ""}。</span></div>`;

  const bank = order.pay !== "linepay";
  let acctEl, amtEl;
  const five = FiveInput({ id: `five-${order.id}`, label: bank ? "你匯款帳號的後五碼" : "LINE Pay 交易號碼的後五碼",
    hint: bank ? "轉帳後，填「你轉出的那個帳號」最後 5 個數字，我們用它對帳。示範：隨便填 5 個數字就可以。" : "付款完成後，填 LINE Pay 交易號碼最後 5 個數字。示範：隨便填 5 個數字就可以。" });
  const report = () => {
    try {
      reportPayment(order.id, five.value);
      toast("已回報，正在核對", { icon: "send" });
    } catch (err) {
      five.fail(String(err?.message || "請輸入 5 個數字"));
      five.focus();
    }
  };
  const copyBtn = (label, text, from, done) => html`<button class="icon-btn is-plain" type="button" aria-label=${label} @click=${() => copyText(text, { done, from: from() })}>${icon("copy", "ic-sm")}</button>`;
  return html`<section class="card-glass glass sb-pay">
    <div class="row between g3"><h2 class="t-title row g2">${icon(bank ? "card" : "chat")}${bank ? "銀行轉帳" : "LINE Pay"}</h2><span class="badge badge-need">${icon("info")}示範資料</span></div>
    <dl class="sb-bank">
      ${bank ? html`<div><dt class="t-caption t-2">銀行</dt><dd class="t-name">${DEMO_PAY.bank}</dd></div>
        <div><dt class="t-caption t-2">帳號</dt><dd class="row g1"><span class="t-name num sb-select" ref=${(n) => { acctEl = n; }}>${DEMO_PAY.account}</span>${copyBtn("複製帳號", DEMO_PAY.account.replace(/-/g, ""), () => acctEl, "已複製帳號")}</dd></div>
        <div><dt class="t-caption t-2">戶名</dt><dd class="t-name">${DEMO_PAY.holder}</dd></div>`
      : html`<div><dt class="t-caption t-2">收款方</dt><dd class="t-name">${DEMO_PAY.linepay}</dd></div>`}
      <div><dt class="t-caption t-2">要付的金額</dt><dd class="row g1"><span class="t-price sb-select" ref=${(n) => { amtEl = n; }}>${nt(order.total)}</span>${copyBtn("複製金額", String(order.total), () => amtEl, "已複製金額")}</dd></div>
    </dl>
    <p class="notice">${icon("shield")}<span>${bank ? "上面是示範用的假帳號，請不要真的匯款。正式上線後，這裡會是 ZOARÉ 的收款帳號。" : "預覽版不會真的扣款。直接開 LINE Pay 付款的按鈕，安裝版才有。"}</span></p>
    ${five.el}
    <button class="btn btn-primary btn-lg btn-block" type="button" @click=${report}>${icon("send")}${bank ? "回報匯款" : "回報付款"}</button>
  </section>`;
}

/** 找不到訂單（連結舊了或資料被重設） */
export function Missing() {
  return html`<div class="section sb-empty fx-stagger">
    <span class="sb-orb" aria-hidden="true">${icon("receipt")}</span>
    <h1 class="t-h1">找不到這張訂單</h1>
    <p class="t-body t-2">可能是示範資料重設過了。到訂單查詢看看目前有哪些訂單。</p>
    <button class="btn btn-primary btn-lg" type="button" @click=${() => nav.replace("orders")}>看全部訂單</button>
  </div>`;
}

/* ================================================================== 訂單進度（畫面） */

/** 會影響整頁長相的部分（狀態、寄法、每一組走到哪）；這些變了才整頁重畫，百分比變動只改進度條 */
const shapeOf = (o) => (o ? [o.status, o.ship || "", ...o.groups.map((g) => g.state)].join("|") : "");

export default function Order({ params }) {
  const order = getOrder(params.id);
  if (!order) return Screen({ title: "訂單進度", back: true, className: "sb", body: Missing() });

  const v = statusView(order);
  const steps = orderProgress(order);
  const arrived = order.groups.filter((g) => g.state === "arr");
  const coming = order.groups.filter((g) => ["wait", "pool", "po"].includes(g.state));
  const cards = new Map(order.groups.map((g) => [g.pool, GroupCard(order, g)]));
  const plansOnly = order.lines.every((l) => l.plan);
  const pooled = orderKind(order).kind === "pool";           // 有要湊單的組，才講「湊滿」
  let idEl, trackEl;

  /* ---------- 先寄／等齊再寄 ---------- */
  const pickShip = (how) => {
    if (order.ship === how) return;
    chooseShip(order.id, how);
    toast(how === "first" ? "好，已到的會先寄出" : "好，等全部到齊再一起寄");
  };
  const shipBox = order.status === "已到貨" && arrived.length && coming.length ? html`<section class="card card-pad col g4 ${order.ship ? "" : "grad-border"}">
      <div class="col g1"><h2 class="t-title">先到的要先寄嗎？</h2>
        <p class="t-caption t-2">${arrived.map(groupTitle).join("、")} 已經到台灣，還有 ${coming.length} 組在路上。${order.ship ? "寄出前都可以改。" : "選一個，我們照做。"}</p></div>
      <div class="choices choices-2" role="radiogroup" aria-label="寄送方式">
        <button class="choice ${order.ship === "first" ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(order.ship === "first")} @click=${() => pickShip("first")}>
          <span class="row g2 t-name">${icon("truck", "ic-sm")}先寄</span><span class="t-title num">${nt(shipFee({ kind: "dom" }))}</span>
          <span class="t-micro t-2">已到的先寄出，多一次國內運費（有運費券會自動折抵）。</span></button>
        <button class="choice ${order.ship === "together" ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(order.ship === "together")} @click=${() => pickShip("together")}>
          <span class="row g2 t-name">${icon("hourglass", "ic-sm")}等齊再寄</span><span class="t-title num">${nt(0)}</span>
          <span class="t-micro t-2">先幫你留著，全部到了一起寄，運費只算一次。</span></button>
      </div>
    </section>` : null;

  /* ---------- 已寄出：寄件單號 ---------- */
  const trackBox = order.track ? html`<section class="card-glass glass card-pad col g3">
      <h2 class="t-title row g2">${icon("truck")}到 7-11 取貨</h2>
      <div class="sb-idbox"><span class="col g1 grow"><span class="t-micro t-2">7-11 賣貨便寄件單號</span><span class="t-title num sb-select" ref=${(n) => { trackEl = n; }}>${order.track}</span></span>
        <button class="btn btn-soft" type="button" @click=${() => copyText(order.track, { done: "已複製寄件單號", from: trackEl })}>${icon("copy")}複製</button></div>
      <p class="t-caption t-2">寄到「${order.pickup?.store || "你選的門市"}」${order.pickup?.name ? `，收件人 ${order.pickup.name}` : ""}。</p>
    </section>` : null;

  const cancel = async () => {
    // 這張單買的會員等級，後面還有沒付款的單在用：先說清楚為什麼不能取消
    const why = cancelBlock(order.id);
    if (why) { toast(why, { icon: "alert", ms: 5200 }); return; }
    const ok = await confirmSheet({ title: "取消這張訂單？", text: "還沒付款的訂單可以自己取消，取消後不能復原。", yes: "取消訂單", no: "先留著" });
    if (!ok) return;
    if (cancelOrder(order.id)?.status !== "已取消") { toast(cancelBlock(order.id) || "這張訂單現在不能取消", { icon: "alert", ms: 5200 }); return; }
    toast("訂單已取消", { icon: "x" });
  };

  const plansFee = order.lines.filter((l) => l.plan).reduce((n, l) => n + l.sub, 0);
  const el = Screen({
    title: "訂單進度", back: true, className: "sb sb-order",
    body: html`
      <div class="section fx-rise">
        <header class="card-glass glass glass-float sb-ohead is-tint">
          <div class="row between g3">${StatusChip(order)}
            <button class="btn btn-plain sb-oid" type="button" aria-label=${`複製訂單編號 ${order.id}`} @click=${() => copyText(order.id, { done: "已複製訂單編號", from: idEl })}><span class="num sb-select" ref=${(n) => { idEl = n; }}>${order.id}</span>${icon("copy", "ic-sm")}</button></div>
          <div class="col g2"><h1 class="t-h1">${v.head}</h1><p class="t-body t-2">${v.next}</p></div>
          ${order.status === "已取消" ? null : StepStrip(order)}
        </header>
      </div>
      <div class="section fx-stagger">
        ${order.status === "待付款" || order.status === "已回報匯款" ? PayBlock(order) : null}
        ${shipBox}
        ${trackBox}
        ${order.groups.length ? html`<div class="col g3"><div class="section-head"><h2 class="t-heading">${pooled ? "每一組的進度" : "出貨進度"}</h2>${order.groups.length > 1 ? html`<span class="t-caption t-2">${pooled ? "各自湊滿、各自到貨" : "各自出貨、各自到貨"}</span>` : null}</div>
          ${[...cards.values()]}</div>` : null}
        <div class="col g3"><h2 class="t-heading">進度紀錄</h2>
          <ol class="timeline card card-pad">${steps.map((s) => html`<li class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}>
            <div class="row between g3 top"><p class="t-name">${s.label}</p>${s.at && s.state !== "todo" ? html`<span class="t-micro t-2 num nowrap">${mdhm(s.at)}</span>` : null}</div>
            <p class="t-caption t-2">${s.note}</p></li>`)}</ol></div>
        <div class="col g3"><h2 class="t-heading">買了什麼</h2>
          <section class="card card-pad col g4">
            <ul class="col g4">${order.lines.map((l) => html`<li class="row g3">
              ${l.img ? html`<img class="thumb ${getItem(l.id)?.photo ? "is-photo" : ""}" src=${l.img} alt="" loading="lazy" decoding="async">` : html`<span class="thumb sb-stack-ico">${icon("crown")}</span>`}
              <span class="col g1 grow"><span class="t-name clamp-2">${l.name}</span>
                <span class="t-micro t-2 num">${[l.variant, l.small ? "少量叫貨" : "", l.plan ? "" : `${nt(l.price)} × ${l.qty}`].filter(Boolean).join("・")}</span></span>
              <span class="t-name num">${nt(l.sub)}</span></li>`)}</ul>
            <hr class="hr">
            ${order.goods ? html`<div class="kv"><span class="t-body">商品</span><span class="t-body num">${nt(order.goods)}</span></div>` : null}
            ${plansFee ? html`<div class="kv"><span class="t-body">會員方案</span><span class="t-body num">${nt(plansFee)}</span></div>` : null}
            ${order.discount ? html`<div class="kv"><span class="t-body">購物金折抵</span><span class="t-body num t-ok">−${nt(order.discount)}</span></div>` : null}
            <div class="kv"><span class="t-body">付款方式</span><span class="t-body">${order.pay === "linepay" ? "LINE Pay" : "銀行轉帳"}${order.paid5 ? `・後五碼 ${order.paid5}` : ""}</span></div>
            <div class="kv"><span class="t-body t-strong">合計<span class="t-micro t-2">（不含運費）</span></span><span class="t-price">${nt(order.total)}</span></div>
          </section></div>
        ${plansOnly ? null : html`<section class="card card-pad row g4">
          <span class="mono tone-3">${icon("pin")}</span>
          <div class="col grow"><span class="t-name">${order.pickup?.store || "還沒填取貨門市"}</span><span class="t-caption t-2">${order.pickup?.name || ""}・${order.pickup?.phone || ""}・7-11 賣貨便</span></div>
        </section>`}
        <div class="card list">
          <button class="list-row" type="button" @click=${() => openLine(order.id)}><span class="mono sb-line-mono">${icon("chat")}</span>
            <span class="grow col"><span class="t-name">有問題？用 LINE 問我們</span><span class="t-caption t-2">${lineOf(order.line).full}・下單時間 ${mdhm(order.at)}</span></span>${icon("chev-r", "ic-sm chev")}</button>
        </div>
        ${order.status === "待付款" ? html`<button class="btn btn-plain sb-danger" type="button" @click=${cancel}>取消這張訂單</button>` : null}
      </div>`,
  });

  let shape = shapeOf(order);
  el.onShow = () => { reveal(el); if (!el.classList.contains("no-fx") && order.status === "已出貨") glint(el.querySelector(".sb-ohead")); };
  el.onDestroy = session.subscribe(() => {
    const now = getOrder(order.id);
    if (!now || !el.isConnected) return;
    if (shapeOf(now) !== shape) { shape = shapeOf(now); if (nav.route === "order" && nav.params?.id === order.id) nav.refresh(); return; }
    for (const g of now.groups) cards.get(g.pool)?.paint(now, g);      // 只有百分比在動：進度條原地滑過去
  });
  return el;
}
