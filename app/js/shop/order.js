// 客人版 — 訂單進度（一張訂單走到哪、接下來會怎樣）
// 這個檔的前半是「訂單共用零件」：狀態標籤、進度條、匯款單、湊單組、複製、客服 LINE。
// 結帳、下單完成、訂單查詢、我的 這幾個畫面也從這裡拿，樣子才會一致。後半才是「訂單進度」這個畫面：
// 最上面整頁照狀態換顏色（等你＝檸檬黃、進行中＝天空藍、做完＝白紙蓋章），現在的狀態就是大標。

import { html, nextFrame } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdhm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { bump, shake, reduced } from "../core/motion.js";
import { lastFive } from "../core/number.js";
import { Shot, hasCut, shotRatio } from "../core/shot.js";
import { Yen, Stamp } from "../core/print.js";
import { session, getOrder, poolNow, groupText, sendPay, sendShip, sendCancel, cancelBlock, feeOf, isLive, shopInfo } from "../data/session.js";
import { ORIGIN, orderProgress, orderKind, isComing, needsShipChoice, shipAhead, shipFee, daigouText } from "../data/rules.js";
import { getItem } from "../data/catalog.js";
import { tripsOf, etaOf, linesOf } from "../data/trips.js";
import { payRows } from "../data/paytext.js";
import { lineOf } from "./parts.js";
import { LINE_ID, LineLink } from "./lineapp.js";
import { FeeSection } from "./fee.js";

/* ================================================================== 訂單共用零件 */

/** 付款資料：示範用的假資料。正式版是老闆在後台設定的那一段（shopInfo），這裡絕對不放真的帳號 */
const DEMO_PAY = { bank: "帳號：0000-0000-0000-00\n銀行：示範銀行（代碼 000）\n戶名：示範戶名", linepay: "收款方：ZOARÉ（示範收款方）" };

export const smooth = () => (reduced() ? "auto" : "smooth");

/** 畫面扣掉左右留白之後有多寬 */
export const pageWidth = () => Math.min(document.getElementById("device")?.clientWidth || 390, 480) - 28;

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

/** 客服 LINE：正式版直接打開對話；預覽版不能跳去 LINE，給 ID 複製 */
export function openLine(orderId) {
  let idEl;
  const live = isLive();
  openSheet({
    title: "客服 LINE",
    body: html`<p class="t-body">${live ? `有問題直接問。${orderId ? "訂單編號會先幫你打好，加上你的問題就可以傳。" : ""}` : `在 LINE 用 ID 搜尋、加我們好友，有問題直接問。${orderId ? "把訂單編號一起貼給客服，會查得比較快。" : ""}`}</p>
      ${live ? LineLink("打開 LINE", orderId ? `訂單 ${orderId}，想問：` : "") : null}
      <div class="sb-idbox"><span class="col grow"><span class="t-caption t-strong">LINE ID</span><span class="sb-code-no sb-select" ref=${(n) => { idEl = n; }}>${LINE_ID}</span></span>
        <button class=${`btn ${live ? "btn-ghost" : "btn-line"}`} type="button" @click=${() => copyText(LINE_ID, { done: "已複製 LINE ID", from: idEl })}>${icon("copy")}複製 ID</button></div>
      ${orderId ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => copyText(orderId, { done: "已複製訂單編號" })}>${icon("copy")}複製訂單編號 ${orderId}</button>` : null}
      ${live ? null : html`<p class="t-caption t-2">直接幫你打開 LINE 的按鈕，安裝版才有。</p>`}`,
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
  // 代購沒買到：訂單取消、錢退回去
  if (o.refund) return o.refund === "wait" ? { label: "退款中", tone: "pre", icon: "coin", bucket: "doing", head: "這次沒有買到", act: "看明細", next: `${nt(o.total)} 會全額退給你，退好了這裡會更新。` }
    : { label: "已退款", tone: "mute", icon: "coin", bucket: "off", head: "這次沒有買到", act: "看明細", next: `${nt(o.total)} 已經全額退給你了。` };
  if (k.kind === "fee" && o.status !== "已取消" && o.status !== "已回報匯款") return o.status === "待付款" ? { label: "待付運費", tone: "need", icon: "coin", bucket: "pay", head: "等你付運費", act: "去付運費", next: "付款後回報後五碼，確認收款就幫你寄出。" }
    : { label: "運費收到了", tone: "now", icon: "truck", bucket: "done", head: "運費收到了", act: "看明細", next: `${k.ref ? `訂單 ${k.ref} ` : "你的貨"}會接著寄出。` };
  switch (o.status) {
    case "待付款": return { label: "待付款", tone: "need", icon: "coin", bucket: "pay", head: "等你付款", act: "去付款",
      next: plan ? `付款後回報後五碼，確認收款後${k.what}就生效。` : `付款後回報後五碼，確認收款就${pool ? "開始湊單" : "開始處理"}。` };
    case "已回報匯款": return { label: "核對付款中", tone: "pre", icon: "hourglass", bucket: "doing", head: "正在核對你的付款", act: "看進度",
      next: "對到帳就會變成「已付款」，你不用再做什麼。" };
    case "已付款": if (plan) return opened;
      return { label: pool ? "湊單中" : self ? "等你下單" : dg ? "準備代買" : "安排出貨", tone: "action", icon: pool ? "users" : dg ? "globe" : "box", bucket: "doing",
      head: pool ? "正在湊單" : self ? "換你到官網下單" : dg ? "準備幫你買" : "正在安排出貨", act: pool ? "看湊單進度" : "看進度",
      next: pool ? "每一組湊滿就向日本叫貨，之後約 2–3 週到台灣。" : dg ? daigouText(o.lines).text
        : k.ship && k.allPre ? `預購：${k.ship}${from}出貨，之後約 1–2 週到台灣。`
        : k.clrOnly ? `限量現貨，不用湊單，備好貨就${from}寄來台灣。`
        : `備好貨就${from}寄來台灣，大約 1–2 週。${k.ship ? `預購的 ${k.ship}出貨。` : ""}` };
    case "已叫貨": return { label: pool ? "已向日本叫貨" : self ? "日本已收到" : dg ? "已買到" : "備貨中", tone: "action", icon: "plane", bucket: "doing",
      head: pool ? "已經向日本叫貨" : self ? "收到了，正在寄回台灣" : dg ? "買到了，正在寄回台灣" : "備貨中，準備寄來台灣", act: "看進度",
      next: pool || dg ? `貨在路上，大約 ${pool ? "2–3" : "1–2"} 週到台灣，到了這裡會更新。`
        : k.clrOnly ? `備好貨就${from}寄來台灣，到了這裡會更新。` : `備好貨就${from}寄來台灣，大約 1–2 週，到了這裡會更新。` };
    case "已到貨": { const fee = dg ? feeOf(o.id) : null;
      if (fee?.status === "待付款") return { label: "待付運費", tone: "need", icon: "coin", bucket: "pay", head: "到台灣了，等你付運費", act: "去付運費", next: `運費 ${nt(fee.total)}，付完回報後五碼就幫你寄。` };
      if (fee) return { label: "準備寄出", tone: "now", icon: "box", bucket: "doing", head: "到台灣了，準備寄出", act: "看進度", next: fee.status === "已回報匯款" ? "正在核對你付的運費，對到帳就幫你寄。" : "運費收到了，包好就用 7-11 賣貨便寄給你。" };
      if (dg && o.feeNote) return { label: "等你補運費", tone: "need", icon: "coin", bucket: "pay", head: "到台灣了，等你補運費", act: "付運費", next: "秤好重量了，付完運費就用 7-11 賣貨便寄給你。" };
      const ask = needsShipChoice(o); const waiting = o.ship === "together" && o.groups.some((g) => isComing(o, g));
      return { label: ask ? "等你選寄法" : "已到台灣", tone: ask ? "need" : "now", icon: "box", bucket: "doing",
      head: ask ? "有一部分到台灣了" : "到台灣了", act: ask ? "選寄送方式" : "看進度",
      next: ask ? "選一下：已到的先寄，還是等全部到齊再一起寄。" : waiting ? "先幫你留著，等其他的到齊再一起寄。"
        : dg ? "秤重後會通知你補運費，補完就用 7-11 賣貨便寄給你。" : "正在包裝，接著用 7-11 賣貨便寄給你。" }; }
    case "已出貨": return { label: "已寄出", tone: "now", icon: "truck", bucket: "done", head: "已經寄到 7-11", act: "看取貨資訊", next: "到店會收到簡訊，記得帶證件去取貨。" };
    default: return { label: "已取消", tone: "mute", icon: "x", bucket: "off", head: "這張訂單已取消", act: "看明細", next: o.times?.已付款 || o.times?.已回報匯款 ? "付過的款項，我們會用 LINE 跟你確認怎麼退。" : "沒有扣任何款項。想買的話可以重新下單。" };
  }
}

/** 狀態 → 那一頁的顏色：等你處理＝檸檬黃、進行中＝天空藍、做完或取消＝白紙 */
export const pageOfOrder = (o) => { const v = statusView(o); return v.tone === "need" ? "lemon" : v.bucket === "done" || v.bucket === "off" ? "paper" : "sky"; };

/** 站成一排的商品：去背照腳對齊站在同一條線上。items：[商品或訂單裡的一行 { id, img } 或 { plan: true }]；超過 max 個顯示「+N」；h＝最高幾 px，room＝最寬幾 px（放不下就整排一起縮） */
export function PhotoStack(items, { max = 4, h = 60, room = Infinity } = {}) {
  const show = items.slice(0, max), more = items.length - show.length;
  const ratio = (x) => (hasCut(x) ? shotRatio(x) : 0.78), wide = (x) => (x.img ? Math.min(h * 1.12, h * ratio(x)) : h * 0.72);
  h *= Math.min(1, room / (show.reduce((n, x) => n + wide(x) - 7, 7) + (more > 0 ? 40 : 0)));
  const one = (x) => {
    if (!x.img) return html`<span class="mono sb-stand-w" style=${`width:${h * .72}px;height:${h * .72}px`}>${x.fee ? "運" : "會"}</span>`;
    const r = ratio(x), w = wide(x);
    return html`<span class="sb-stand" style=${`width:${w.toFixed(1)}px;height:${(w / r).toFixed(1)}px`}>${Shot(x)}</span>`;
  };
  return html`<span class="sb-stack" aria-hidden="true">${show.map(one)}${more > 0 ? html`<span class="sb-stack-n">+${more}</span>` : null}</span>`;
}
/** 訂單的一列 → 畫圖要的樣子。沒有圖的：會員方案、運費各用一個字，商品先放店裡的標誌 */
const shownAs = (l) => (l.plan || (l.fee && !l.img) ? { plan: !!l.plan, fee: !!l.fee } : { ...getItem(l.id), id: l.id, img: l.img || getItem(l.id)?.img || "media/logo-cat.png" });
/** 一張訂單的商品 */
export const stackOf = (o, opts) => PhotoStack(o.lines.map(shownAs), opts);

/** 買東西的三步：購物車 → 結帳 → 付款（now＝現在在第幾步，從 0 算） */
export function FlowSteps(now) {
  return html`<ol class="sb-flow" aria-label="下單步驟">${["購物車", "結帳", "付款"].map((t, i) => html`
    <li class=${i < now ? "is-done" : i === now ? "is-now" : ""} aria-current=${i === now ? "step" : null}><b class="fat">${i + 1}</b><span>${t}</span></li>`)}</ol>`;
}

const SHORT = { jp: ["下單", "回報", "收款", "叫貨", "到台灣", "寄出"], women: ["下單", "回報", "收款", "備貨", "到台灣", "寄出"], daigou: ["下單", "回報", "收款", "買到", "到台灣", "寄出"] };
/** 六站下面的短字：不用湊單的批發單用「備貨」那一組（不是向日本叫貨）；只買會員方案的單只有前三站 */
const shortOf = (o) => { const k = orderKind(o).kind; return k === "direct" ? SHORT.women : k === "plan" ? ["下單", "回報", "開通"] : SHORT[o.line] || SHORT.jp; };
/** 站數不是六站時（只買會員方案是三站），格子照實際站數平分 */
const colsOf = (steps) => (steps.length === 6 ? null : `grid-template-columns:repeat(${steps.length},minmax(0,1fr))`);

/** 訂單的六站（有字）：做完的是黑格打勾、現在這站是白格、還沒到的是空格 */
export function StepStrip(o) {
  const steps = orderProgress(o), names = shortOf(o);
  return html`<ol class="sb-strip" style=${colsOf(steps)} aria-label="訂單進度">${steps.map((s, i) => html`
    <li class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""} aria-current=${s.state === "now" ? "step" : null}>
      <span class="station ${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}">${s.state === "done" ? icon("check", "ic-xs") : i + 1}</span>
      <span>${names[i]}</span></li>`)}</ol>`;
}

/** 存根上的進度：六段粗線，走過的是黑的、現在這段在跑，旁邊寫現在這一步。取消的單沒有下一步，不畫 */
export function MiniSteps(o) {
  if (o.status === "已取消") return null;
  const steps = orderProgress(o);
  const at = steps.findIndex((s) => s.state === "now");
  const n = at < 0 ? steps.length : at + 1;
  const name = steps[Math.min(steps.length, n) - 1]?.label || "";
  return html`<span class="sb-mini" role="img" aria-label=${`進度第 ${n} 步，共 ${steps.length} 步：${name}`}>
    <span class="sb-mini-bar" style=${colsOf(steps)}>${steps.map((s) => html`<i class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}></i>`)}</span>
    <span class="t-caption t-strong nowrap">${n}／${steps.length}　${name}</span>
  </span>`;
}

/** 分組的名字：湊單組用代號；不用湊單的寫從哪裡出貨（代號是 direct-kr、預購是 direct-kr-pre） */
export const groupTitle = (g) => (String(g.pool).startsWith("direct-") ? `從${ORIGIN[g.origin || g.pool.split("-")[1]] || "當地"}出貨` : g.pool === "clr" ? "跳樓大拍賣" : g.label);

/** 湊單組的代號要放大：「湊單組 T6」→ 小字＋雜誌數字；其他的（從韓國出貨、少量叫貨）直接當標題 */
function GroupName(group) {
  const t = groupTitle(group), code = /^湊單組\s*(.+)$/.exec(t)?.[1];
  return html`<h3 class=${`sb-code ${code?.length > 4 ? "is-long" : ""}`}>${code ? html`<span class="t-caption">湊單組</span> <b class="fat">${code}</b>` : html`<span class="t-heading clamp-2">${t}</span>`}</h3>`;
}

/**
 * 訂單裡的一個湊單組：代號、百分比、粗的進度條、一句現在的狀態、這組有哪些商品。
 * 回傳的元素有 .paint(order, group)，資料變了呼叫它就會原地更新（進度條會滑過去）。
 */
export function GroupCard(order, group) {
  let tagEl, barEl, textEl, etaEl, trkEl;
  const mine = linesOf(order, group);
  const el = html`<article class="sb-ogroup">
    <div class="sb-gh-t">${GroupName(group)}<span ref=${(n) => { tagEl = n; }}></span></div>
    <span class="progress progress-lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label=${`${groupTitle(group)} 的進度`} data-v="0" ref=${(n) => { barEl = n; }}><i></i></span>
    <div class="row between g3 end"><p class="t-caption grow"><b class="t-title sb-geta" ref=${(n) => { etaEl = n; }}></b><span ref=${(n) => { textEl = n; }}></span>${mine.length ? html`<br>${mine.length} 樣・${mine.reduce((n, l) => n + l.qty, 0)} 件` : null}
      <button class="sb-trk" type="button" ref=${(n) => { trkEl = n; }} hidden></button></p>
      ${mine.length ? PhotoStack(mine.map((l) => ({ ...getItem(l.id), id: l.id, img: l.img })), { max: 3, h: 56, room: 128 }) : null}</div>
  </article>`;
  let last = "", trk = "";
  trkEl.addEventListener("click", () => copyText(trk, { done: "已複製寄件單號", from: trkEl }));
  el.paint = (o, g) => {
    trk = g.state === "sh" && g.track && g.track !== o.track ? g.track : "";      // 分批寄的，每一批有自己的單號；整張一起寄的寫在上面那張取貨單
    trkEl.hidden = !trk;
    trkEl.replaceChildren(trk ? html`寄件單號 <b class="num">${trk}</b>${icon("copy", "ic-xs")}` : "");
    const pooling = g.state === "wait" || g.state === "pool";
    const pct = g.state === "wait" ? poolNow(g.pool)?.pct ?? g.pct : g.state === "pool" ? g.pct : 100;
    const tag = pooling ? `${pct}%` : { po: "已叫貨", arr: "已到台灣", sh: "已寄出", direct: shipAhead(g) ? "預購" : "不用湊單" }[g.state] || "";
    if (tag !== last) {
      tagEl.className = pooling ? "fat" : "badge";
      tagEl.textContent = tag;
      if (last && el.isConnected) bump(tagEl);
      last = tag;
    }
    barEl.hidden = g.state === "direct";
    barEl.className = `progress progress-lg ${g.state === "pool" && pct < 100 ? "is-live" : ""}`;
    barEl.setAttribute("aria-valuenow", String(pct));
    barEl.dataset.v = String(Math.max(4, pct));
    if (el.isConnected) barEl.style.setProperty("--v", barEl.dataset.v);
    const tail = g.state !== "arr" ? "" : o.ship === "first" ? "，會先寄出" : o.ship === "together" ? "，先幫你留著，等其他到齊一起寄" : needsShipChoice(o) ? "，等你選要不要先寄" : "，準備寄出";
    const t = tripsOf(o).find((x) => x.group === g), going = !!t && (t.step === "way" || t.step === "late");
    textEl.textContent = `${going && g.state === "direct" ? t.why : `${groupText(g)}${tail}`}。`;
    etaEl.hidden = !going;                                     // 推得出日期的寫出來：預計 12/31–1/7 寄出；推不出來的：等廠商給時間
    etaEl.textContent = !going ? "" : t.step === "late" ? "比預計的日子晚" : t.from ? `預計 ${t.when} 寄出` : t.when;
  };
  el.paint(order, group);
  return el;
}

/** 後五碼輸入：一格一個數字（其實是一個輸入框蓋在五個格子上）。整個帳號貼進來也可以，會拿最後五個 */
function FiveInput({ id, label, hint }) {
  let input, box, hintEl, v = "";
  const el = html`<div class="field">
    <label for=${id}>${label}</label>
    <div class="sb-five" ref=${(n) => { box = n; }}>
      <input id=${id} class="sb-five-input" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-describedby=${`${id}-hint`} ref=${(n) => { input = n; }} @input=${() => paint()} />
      <div class="sb-five-cells" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    </div>
    <p class="field-hint" id=${`${id}-hint`} ref=${(n) => { hintEl = n; }}>${hint}</p>
  </div>`;
  function paint(error) {
    v = lastFive(input.value, v);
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
 * 付款區塊：一張匯款單（白紙，下緣撕開的），照訂單狀態換樣子。要放在有顏色的那一頁上。
 *   待付款 → 金額、帳號＋後五碼＋「回報匯款」（正式版的帳號是老闆在後台設定的那一段，一行一行排好）
 *   已回報 → 核對中（對到帳會自己變成已付款）
 *   之後   → 一行「已確認收款」
 */
export function PayBlock(order) {
  if (order.status === "已取消") return null;
  if (order.status === "已回報匯款") return html`<section class="slip pg-paper sb-pay" aria-live="polite">
      <h2 class="t-h1">正在核對<br>你的付款</h2>
      <span class="progress progress-lg sb-wait" role="progressbar" aria-label="核對中"><i></i></span>
      <div class="sb-paid5">${order.paid5 ? html`<div><span class="t-caption t-strong">後五碼</span><b class="fat">${order.paid5}</b></div>` : null}<div><span class="t-caption t-strong">金額</span><b class="fat">${nt(order.total)}</b></div></div>
      ${isLive() ? (order.shot ? html`<p class="t-caption t-2">付款截圖也收到了。對到帳，這裡就會變成「已付款」。</p>`
        : html`<p class="t-caption t-2">對到帳，這裡就會變成「已付款」。把${order.pay === "linepay" ? "付款" : "轉帳"}截圖傳到我們的 LINE，會自動核對，比較快。</p>${LineLink("打開 LINE 傳截圖")}`)
        : html`<p class="t-caption t-2">對到帳就會自動變成「已付款」，你不用再做什麼。（示範大約 5 秒）</p>`}
    </section>`;
  if (order.status !== "待付款") return html`<div class="notice notice-ok">${icon("check")}<span>已確認收款 <b class="num">${nt(order.total)}</b>${order.paid5 ? `（後五碼 ${order.paid5}）` : ""}。</span></div>`;

  const live = isLive(), bank = order.pay !== "linepay", rows = payRows((live ? shopInfo().pay : DEMO_PAY)[bank ? "bank" : "linepay"]);
  const demo = live ? "" : "示範：隨便填 5 個數字就可以。";
  let amtEl, btn, busy = false;
  const five = FiveInput({ id: `five-${order.id}`, label: bank ? "你匯款帳號的後五碼" : "LINE Pay 交易號碼的後五碼",
    hint: bank ? `轉帳後，填「你轉出的那個帳號」最後 5 個數字，我們用它對帳。${demo}` : `付款完成後，填 LINE Pay 交易號碼最後 5 個數字${live ? "；找不到可以不填" : ""}。${demo}` });
  const report = async () => {
    if (busy) return;
    busy = true;
    btn.classList.toggle("is-disabled", live);
    try {
      await sendPay(order.id, five.value);
      toast("已回報，正在核對", { icon: "send" });
    } catch (err) {
      five.fail(String(err?.message || "請輸入 5 個數字"));
      five.focus();
    }
    busy = false;
    btn.classList.remove("is-disabled");
  };
  const copyBtn = (label, text, from, done) => html`<button class="btn btn-ghost sb-copy" type="button" aria-label=${label} @click=${() => copyText(text, { done, from: from() })}>複製</button>`;
  /** 付款資料的一行：帳號最大、可以複製；付款連結變成按鈕 */
  const payRow = (r) => {
    let el;
    if (r.href) return html`<div class="is-wide"><dt>${r.k}</dt><dd><a class="btn btn-ghost btn-block" href=${r.href} target="_blank" rel="noopener">打開付款頁</a></dd></div>`;
    if (r.copy) return html`<div class="is-acct"><dt>${r.k || "帳號"}</dt><dd><span class="sb-code-no sb-select" ref=${(n) => { el = n; }}>${r.v}</span>${copyBtn(`複製${r.k || "帳號"}`, r.copy, () => el, `已複製${r.k || "帳號"}`)}</dd></div>`;
    return r.k ? html`<div><dt>${r.k}</dt><dd>${r.v}</dd></div>` : html`<div class="is-wide"><dd>${r.v}</dd></div>`;
  };
  return html`<section class="slip pg-paper sb-pay">
    <div class="row between g3"><h2 class="t-heading">${bank ? "銀行轉帳" : "LINE Pay"}</h2>${live ? null : html`<span class="badge badge-need">示範資料</span>`}</div>
    <div class="sb-pay-amt"><span class="t-caption t-strong">要付的金額</span>
      <div class="row between g3 end"><span class="sb-select" ref=${(n) => { amtEl = n; }}>${Yen(order.total, { size: 76 })}</span>${copyBtn("複製金額", String(order.total), () => amtEl.querySelector("b"), "已複製金額")}</div></div>
    ${rows.length ? html`<dl class="sb-bank">${rows.map(payRow)}</dl>` : null}
    ${live ? html`<p class="notice"><span>${rows.length ? "付款資料也會傳到你的 LINE。" : "付款資料會傳到你的 LINE，照上面的金額付款就可以。"}</span></p>`
      : html`<p class="notice"><span>${bank ? "上面是示範用的假帳號，請不要真的匯款。正式上線後，這裡會是 ZOARÉ 的收款帳號。" : "預覽版不會真的扣款。直接開 LINE Pay 付款的按鈕，安裝版才有。"}</span></p>`}
    <hr class="sb-tear">
    ${five.el}
    <button class="btn btn-primary btn-lg btn-block" type="button" ref=${(n) => { btn = n; }} @click=${report}>${bank ? "回報匯款" : "回報付款"}</button>
  </section>`;
}

/** 找不到訂單（連結舊了或資料被重設）。自己帶大標，畫面要用 mast: "own" */
export function Missing() {
  return html`<section class="section pg-sky grain sb-top sb-none">
    <b class="fat sb-none-0" aria-hidden="true">?</b>
    <h1 class="sb-huge" data-title>找不到<br>這張訂單</h1>
    <p class="t-body">${isLive() ? "可能是比較早以前的訂單" : "可能是示範資料重設過了"}。到訂單查詢看看目前有哪些訂單。</p>
    <button class="btn btn-primary btn-lg" type="button" @click=${() => nav.replace("orders")}>看全部訂單</button>
  </section>`;
}

/* ================================================================== 訂單進度（畫面） */

/** 狀態大標：一句話排成一行或兩行（在意思斷開的地方換行），字撐滿寬度 */
function HeadLine(text) {
  const m = /^(.+，)(.+)$/.exec(text) || /^(有一部分|這張訂單|正在核對|已經向|換你)(.{3,})$/.exec(text), rows = m ? [m[1], m[2]] : [text];
  const wide = Math.max(...rows.map((r) => [...r].reduce((n, c) => n + (/[\u2e80-\uffef]/.test(c) ? 1 : 0.56), 0)));      // 中文字算 1、英文數字算 0.56
  const room = pageWidth();
  return html`<h1 class="sb-huge fx-print" data-title style=${`--huge:${Math.min(92, Math.floor(room / wide / 0.965))}px`}>${rows[0]}${rows[1] ? html`<br>${rows[1]}` : null}</h1>`;
}

/** 會影響整頁長相的部分（狀態、寄法、每一組走到哪）；這些變了才整頁重畫，百分比變動只改進度條 */
const shapeOf = (o) => (o ? [o.status, o.ship || "", o.feeNote || "", o.shipDue || 0, !!o.shot, feeOf(o.id)?.status || "", ...o.groups.map((g) => g.state)].join("|") : "");

export default function Order({ params }) {
  const order = getOrder(params.id);
  if (!order) return Screen({ title: "訂單進度", back: true, mast: "own", pg: "sky", className: "sb", body: Missing() });

  const v = statusView(order);
  const steps = orderProgress(order);
  const arrived = order.groups.filter((g) => g.state === "arr");
  const coming = order.groups.filter((g) => isComing(order, g));
  const cards = new Map(order.groups.map((g) => [g.pool, GroupCard(order, g)]));
  const kind = orderKind(order), pooled = kind.kind === "pool";           // 有要湊單的組，才講「湊滿」
  const nothing = kind.kind === "plan" || kind.kind === "fee";           // 會員方案、補運費：不用寄東西
  const soon = order.groups.length ? null : tripsOf(order).find((t) => t.step === "way" || t.step === "late");      // 代購沒有分組：直接寫什麼時候寄
  let idEl, trackEl;

  /* ---------- 先寄／等齊再寄 ---------- */
  let picking = false;
  const pickShip = async (how) => {
    if (order.ship === how || picking) return;
    picking = true;
    try { await sendShip(order.id, how); toast(how === "first" ? "好，已到的會先寄出" : "好，等全部到齊再一起寄"); }
    catch (err) { toast(String(err?.message || "沒有選成功，請再按一次"), { icon: "alert", ms: 4200 }); }
    picking = false;
  };
  const shipBox = order.status === "已到貨" && arrived.length && coming.length ? html`<section class="section pg-lemon grain">
      <h2 class="t-h1">先到的要先寄嗎？</h2>
      <p class="t-body">${arrived.map(groupTitle).join("、")} 已經到台灣，還有 ${coming.length} 組在路上。${order.ship ? "寄出前都可以改。" : "選一個，我們照做。"}</p>
      <div class="choices choices-2 sb-big-choices" role="radiogroup" aria-label="寄送方式">
        <button class="choice ${order.ship === "first" ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(order.ship === "first")} @click=${() => pickShip("first")}>
          <span class="t-heading">先寄</span>${Yen(shipFee({ kind: "dom" }), { size: 46 })}
          <span class="t-caption t-2">已到的先寄出，多一次國內運費（有運費券會自動折抵）。</span></button>
        <button class="choice ${order.ship === "together" ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(order.ship === "together")} @click=${() => pickShip("together")}>
          <span class="t-heading">等齊再寄</span>${Yen(0, { size: 46 })}
          <span class="t-caption t-2">先幫你留著，全部到了一起寄，運費只算一次。</span></button>
      </div>
    </section>` : null;

  /* ---------- 已寄出：取貨單（撕下來那一截是複製） ---------- */
  const trackBox = order.track ? html`<section class="ticket pg-lemon sb-track">
      <div class="col g2"><h2 class="t-title">到 7-11 取貨</h2>
        <span class="t-caption">7-11 賣貨便寄件單號</span><span class="sb-code-no sb-select" ref=${(n) => { trackEl = n; }}>${order.track}</span>
        <p class="t-caption">寄到「${order.pickup?.store || "你選的門市"}」${order.pickup?.name ? `，收件人 ${order.pickup.name}` : ""}。</p></div>
      <button class="stub" type="button" aria-label="複製寄件單號" @click=${() => copyText(order.track, { done: "已複製寄件單號", from: trackEl })}>${icon("copy")}<b class="t-title">複製</b></button>
    </section>` : null;

  const cancel = async () => {
    // 這張單買的會員等級，後面還有沒付款的單在用：先說清楚為什麼不能取消
    const why = cancelBlock(order.id);
    if (why) { toast(why, { icon: "alert", ms: 5200 }); return; }
    const ok = await confirmSheet({ title: "取消這張訂單？", text: "還沒付款的訂單可以自己取消，取消後不能復原。", yes: "取消訂單", no: "先留著" });
    if (!ok) return;
    try { await sendCancel(order.id); toast("訂單已取消", { icon: "x" }); }
    catch (err) { toast(String(err?.message || "這張訂單現在不能取消"), { icon: "alert", ms: 5200 }); }
  };

  const plansFee = order.lines.filter((l) => l.plan).reduce((n, l) => n + l.sub, 0);
  const pg = pageOfOrder(order), sealed = v.bucket === "done" || v.bucket === "off";
  const paying = order.status === "待付款" || order.status === "已回報匯款", eta = etaOf(order);
  const el = Screen({
    title: "訂單進度", back: true, mast: "own", pg, className: "sb sb-order",
    body: html`
      <section class=${`section pg-${pg} grain sb-top sb-ohead`}>
        <div class="row between g3 sb-oid-row"><span class="t-caption t-strong">${lineOf(order.line).full}</span>
          <button class="btn btn-plain sb-oid" type="button" aria-label=${`複製訂單編號 ${order.id}`} @click=${() => copyText(order.id, { done: "已複製訂單編號", from: idEl })}><span class="num sb-select" ref=${(n) => { idEl = n; }}>${order.id}</span>${icon("copy", "ic-sm")}</button></div>
        ${HeadLine(v.head)}
        ${eta ? html`<p class="t-heading sb-eta">${eta}</p>` : null}
        <p class="t-body">${v.next}</p>
        ${sealed ? html`<div class="sb-seal">${stackOf(order, { max: 4, h: 84, room: pageWidth() - 118 })}${Stamp(v.label, { size: "lg", slam: true, ink: v.bucket === "off" })}</div>` : null}
        ${order.status === "已取消" ? null : StepStrip(order)}
        ${paying ? PayBlock(order) : null}
        ${trackBox}
      </section>
      ${shipBox}
      ${FeeSection(order)}
      ${v.bucket === "off" ? null : order.groups.length ? html`<section class=${`section ${pg === "sky" ? "pg-paper" : "pg-sky grain"}`}>
        <div class="col g1"><h2 class="t-h1">${pooled ? "每一組的進度" : "出貨進度"}</h2>${order.groups.length > 1 ? html`<p class="t-caption">${pooled ? "各自湊滿、各自到貨" : "各自出貨、各自到貨"}</p>` : null}</div>
        <div class="sb-ogroups">${[...cards.values()]}</div></section>` : soon ? html`<section class="section pg-ink sb-soon">
        <span class="t-caption t-strong">${soon.tag}</span><b class=${/^[\d/–]+$/.test(soon.when) ? "fat" : "ming"}>${soon.when}</b><p class="t-caption">${soon.why}。</p></section>` : null}
      <section class="section pg-pink grain">
        <div class="section-head"><h2 class="t-h1">買了什麼</h2><span class="t-caption t-strong">${order.lines.length} 樣</span></div>
        <ul class="list sb-items">${order.lines.map((l) => html`<li>
          ${shownAs(l).img ? html`<span class="sb-item-pic">${Shot(shownAs(l))}</span>` : html`<span class="mono mono-lg">${l.fee ? "運" : "會"}</span>`}
          <span class="col g1"><span class="t-name clamp-2">${l.name}</span>
            <span class="t-caption">${[l.variant, l.small ? "少量叫貨" : "", l.plan ? "" : `${nt(l.price)}\u00a0×\u00a0${l.qty}`].filter(Boolean).join("・")}</span></span>
          <b class="fat">${nt(l.sub)}</b></li>`)}</ul>
        <div class="sb-kvs">
          ${order.goods ? html`<div class="kv"><span>${kind.kind === "fee" ? "運費" : "商品"}</span><span>${nt(order.goods)}</span></div>` : null}
          ${plansFee ? html`<div class="kv"><span>會員方案</span><span>${nt(plansFee)}</span></div>` : null}
          ${order.discount ? html`<div class="kv"><span>購物金折抵</span><span>−${nt(order.discount)}</span></div>` : null}
          <div class="kv"><span>付款方式</span><span>${order.pay === "linepay" ? "LINE Pay" : "銀行轉帳"}${order.paid5 ? `・後五碼 ${order.paid5}` : ""}</span></div>
        </div>
        <div class="sb-total"><span class="t-title">合計<small>${kind.kind === "fee" ? "" : "不含運費"}</small></span>${Yen(order.total, { size: 78 })}</div>
        ${order.shipDue || order.shipPend ? html`<p class="notice">${icon("truck")}<span>已寄出的運費 <b class="num">${nt(order.shipDue || 0)}</b>${order.shipPend ? "，國際運費確定後另外通知" : ""}。我們會用 LINE 跟你確認付款。</span></p>` : null}
      </section>
      <section class="section pg-paper">
        <h2 class="t-h1">進度紀錄</h2>
        <ol class="timeline ruled sb-log">${steps.map((s) => html`<li class=${s.state === "done" ? "is-done" : s.state === "now" ? "is-now" : ""}>
          <div class="row between g3 top"><p class="t-name t-strong">${s.label}</p>${s.at && s.state !== "todo" ? html`<span class="t-caption num nowrap">${mdhm(s.at)}</span>` : null}</div>
          <p class="t-caption">${s.note}</p></li>`)}</ol>
        <div class="list">
          ${nothing ? null : html`<div class="list-row"><span class="mono mono-lg sb-pickup">取貨</span>
            <span class="col grow"><span class="t-title">${order.pickup?.store || "還沒填取貨門市"}</span><span class="t-caption t-2">${order.pickup?.name || ""}・${order.pickup?.phone || ""}・7-11 賣貨便</span></span></div>`}
          <button class="list-row" type="button" @click=${() => openLine(order.id)}><span class="mono mono-lg sb-line-mono">${icon("chat")}</span>
            <span class="grow col"><span class="t-title">有問題？用 LINE 問我們</span><span class="t-caption t-2">${lineOf(order.line).full}・下單時間 ${mdhm(order.at)}</span></span>${icon("chev-r", "ic-sm chev")}</button>
        </div>
        ${order.status === "待付款" ? html`<button class="btn btn-plain sb-danger" type="button" @click=${cancel}>取消這張訂單</button>` : null}
      </section>`,
  });

  let shape = shapeOf(order);
  el.onShow = () => { reveal(el); };
  el.onDestroy = session.subscribe(() => {
    const now = getOrder(order.id);
    if (!now || !el.isConnected) return;
    if (shapeOf(now) !== shape) { shape = shapeOf(now); if (nav.route === "order" && nav.params?.id === order.id) nav.refresh(); return; }
    for (const g of now.groups) cards.get(g.pool)?.paint(now, g);      // 只有百分比在動：進度條原地滑過去
  });
  return el;
}
