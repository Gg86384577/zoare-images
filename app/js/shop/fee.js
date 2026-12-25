// 客人版 — 補運費（代購的第二筆）
// 代購的貨到台灣、秤好重量，老闆會通知運費多少。這裡是訂單頁上的那一塊，加上填金額的面板。
// 送出後多一張「運費單」，付款、回報後五碼跟一般訂單一樣；確認收款就把貨寄出去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { nav } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { shake } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { sendFee, feeOf, isLive, shopInfo } from "../data/session.js";
import { orderKind, feeAmount } from "../data/rules.js";
import { LineLink } from "./lineapp.js";

const see = (o) => nav.push("order", { id: o.id });

/** 「補運費」那一塊現在要說什麼（代購、貨已經到台灣才有，不然是 null）。act：pay 去付那張運費單｜see 看運費單｜line 用 LINE 問｜open 填金額；main＝這一塊的主要按鈕 */
export function feeView(order) {
  if (orderKind(order).kind !== "daigou" || order.status !== "已到貨") return null;
  const fee = feeOf(order.id), wait = "秤好重量，我們會用 LINE 告訴你運費多少";
  if (fee?.status === "待付款") return { title: "運費還沒付", total: fee.total, act: "pay", go: "去付運費", main: true, fee };
  if (fee) return { title: fee.status === "已回報匯款" ? "正在核對運費" : "運費收到了", text: fee.status === "已回報匯款" ? "對到帳就幫你寄。" : "包好就用 7-11 賣貨便寄給你。", act: "see", go: `看運費單　${nt(fee.total)}`, fee };
  if (!shopInfo().fee) return { title: "補運費", text: order.feeNote || `${wait}、怎麼付。`, ...(isLive() ? { act: "line", go: "用 LINE 問運費", ask: `訂單 ${order.id}，想問運費：` } : {}) };
  return order.feeNote ? { title: "補運費", text: order.feeNote, act: "open", go: "付運費", main: true } : { title: "補運費", text: `${wait}。收到通知再付就好。`, act: "open", go: "我收到通知了" };
}
export const FEE_SAY = { hint: "照 LINE 通知的金額填，整數就好。", bad: "請填我們通知你的運費金額。", agree: "我看過了，同意以上說明", go: "開運費單，去付款" };
/** 打進來的字 → 只留數字，最多五位 */
export const feeTidy = (v) => String(v || "").replace(/\D/g, "").slice(0, 5);

/** 訂單頁上「補運費」那一塊 */
export function FeeSection(order) {
  const v = feeView(order);
  if (!v) return null;
  const press = { pay: () => see(v.fee), see: () => see(v.fee), open: () => openFee(order) }[v.act];
  return html`<section class="section part"><div class="soft-box pg-lemon sb-fee"><h2 class="t-heading">${v.title}</h2>
    ${v.total ? Yen(v.total, { size: 38 }) : null}${v.text ? html`<p class="t-body is-lines">${v.text}</p>` : null}
    ${v.act === "line" ? LineLink(v.go, v.ask, "btn-block", "daigou") : press ? html`<button class="btn ${v.main ? "btn-primary btn-lg btn-block" : "btn-ghost"}" type="button" @click=${press}>${v.go}</button>` : null}
  </div></section>`;
}

/** 付運費的面板：照通知的金額填 → 選怎麼付 → 看過說明打勾 → 開一張運費單 */
export function openFee(order) {
  let amount, hint, agree, btn, list, pay = "bank", busy = false;
  const say = FEE_SAY.hint;
  const wrong = (text) => { hint.replaceChildren(text ? html`${icon("alert", "ic-xs")}${text}` : say); hint.parentElement.classList.toggle("is-error", !!text); amount.setAttribute("aria-invalid", String(!!text)); };
  const Rules = () => (shopInfo().fee?.rules || []).map((t) => html`<li>${t}</li>`);
  const pick = html`<div class="choices choices-2" role="radiogroup" aria-label="付款方式">${[["bank", "銀行轉帳"], ["linepay", "LINE Pay"]].map(([id, name]) => html`
    <button class="choice" type="button" role="radio" data-v=${id} @click=${() => choose(id)}><span class="t-title">${name}</span></button>`)}</div>`;
  const choose = (id) => { pay = id; for (const b of pick.children) { const on = b.dataset.v === id; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); } };
  const miss = (on) => sheet.el.querySelector(".sb-rules").classList.toggle("is-miss", on);

  const send = async () => {
    if (busy) return;
    const n = Number(amount.value);
    if (!Number.isInteger(n) || n < 1) { wrong(FEE_SAY.bad); shake(amount); amount.focus(); return; }
    if (!agree.checked) { miss(true); shake(btn); agree.parentElement.scrollIntoView({ block: "center" }); return; }
    busy = true;
    btn.classList.add("is-disabled");
    btn.replaceChildren(icon("refresh", "is-spinning"), "送出中…");
    try {
      const fee = await sendFee({ id: order.id, amount: n, pay });
      sheet.close();
      see(fee);
    } catch (err) {
      if (err?.data?.reload) { list.replaceChildren(...Rules()); agree.checked = false; miss(true); }      // 說明剛改過：換成新的，再看一次
      wrong(String(err?.message || "沒有送出去，請再按一次。"));
      shake(btn);
      busy = false;
      btn.classList.remove("is-disabled");
      btn.replaceChildren(FEE_SAY.go);
    }
  };

  const sheet = openSheet({
    title: "付運費",
    body: html`
      ${order.feeNote ? html`<p class="t-body is-lines">${order.feeNote}</p>` : null}
      <div class="field"><label for="fee-amt">運費金額</label>
        <div class="input-affix"><input class="input num" id="fee-amt" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-describedby="fee-hint" ref=${(n) => { amount = n; }}
          @input=${() => { const v = feeTidy(amount.value); if (v !== amount.value) amount.value = v; wrong(""); }}><span class="affix">元</span></div>
        <p class="field-hint" id="fee-hint" ref=${(n) => { hint = n; }}>${say}</p></div>
      ${pick}
      <div class="sb-rules"><ul class="pd-rules" ref=${(n) => { list = n; }}>${Rules()}</ul>
        <label class="sb-agree"><input type="checkbox" ref=${(n) => { agree = n; }} @change=${() => miss(false)}><i aria-hidden="true">${icon("check")}</i><span class="t-title">${FEE_SAY.agree}</span></label></div>`,
    foot: html`<button class="btn btn-primary btn-lg btn-block" type="button" ref=${(n) => { btn = n; }} @click=${send}>${FEE_SAY.go}</button>`,
  });
  choose("bank");
  const n = feeAmount(order.feeNote);
  if (n) amount.value = String(n);                         // 通知裡看得出總共多少的，先幫他填好（可以改）
  return sheet;
}
