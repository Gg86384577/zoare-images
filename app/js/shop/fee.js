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

/** 訂單頁上「補運費」那一塊：代購、貨已經到台灣才有 */
export function FeeSection(order) {
  if (orderKind(order).kind !== "daigou" || order.status !== "已到貨") return null;
  const fee = feeOf(order.id), box = (title, ...rest) => html`<section class="section part"><div class="soft-box pg-lemon sb-fee"><h2 class="t-heading">${title}</h2>${rest}</div></section>`;
  if (fee?.status === "待付款") return box("運費還沒付", Yen(fee.total, { size: 38 }), html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => see(fee)}>去付運費</button>`);
  if (fee) return box(fee.status === "已回報匯款" ? "正在核對運費" : "運費收到了", html`<p class="t-body">${fee.status === "已回報匯款" ? "對到帳就幫你寄。" : "包好就用 7-11 賣貨便寄給你。"}</p>`,
    html`<button class="btn btn-ghost" type="button" @click=${() => see(fee)}>看運費單　${nt(fee.total)}</button>`);
  if (!shopInfo().fee) return box("補運費", html`<p class="t-body is-lines">${order.feeNote || "秤好重量，我們會用 LINE 告訴你運費多少、怎麼付。"}</p>`, isLive() ? LineLink("用 LINE 問運費", `訂單 ${order.id}，想問運費：`, "btn-block", "daigou") : null);
  return order.feeNote ? box("補運費", html`<p class="t-body is-lines">${order.feeNote}</p>`, html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => openFee(order)}>付運費</button>`)
    : box("補運費", html`<p class="t-body">秤好重量，我們會用 LINE 告訴你運費多少。收到通知再付就好。</p>`, html`<button class="btn btn-ghost" type="button" @click=${() => openFee(order)}>我收到通知了</button>`);
}

/** 付運費的面板：照通知的金額填 → 選怎麼付 → 看過說明打勾 → 開一張運費單 */
export function openFee(order) {
  let amount, hint, agree, btn, list, pay = "bank", busy = false;
  const say = "照 LINE 通知的金額填，整數就好。";
  const wrong = (text) => { hint.replaceChildren(text ? html`${icon("alert", "ic-xs")}${text}` : say); hint.parentElement.classList.toggle("is-error", !!text); amount.setAttribute("aria-invalid", String(!!text)); };
  const Rules = () => (shopInfo().fee?.rules || []).map((t) => html`<li>${t}</li>`);
  const pick = html`<div class="choices choices-2" role="radiogroup" aria-label="付款方式">${[["bank", "銀行轉帳"], ["linepay", "LINE Pay"]].map(([id, name]) => html`
    <button class="choice" type="button" role="radio" data-v=${id} @click=${() => choose(id)}><span class="t-title">${name}</span></button>`)}</div>`;
  const choose = (id) => { pay = id; for (const b of pick.children) { const on = b.dataset.v === id; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); } };
  const miss = (on) => sheet.el.querySelector(".sb-rules").classList.toggle("is-miss", on);

  const send = async () => {
    if (busy) return;
    const n = Number(amount.value);
    if (!Number.isInteger(n) || n < 1) { wrong("請填我們通知你的運費金額。"); shake(amount); amount.focus(); return; }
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
      btn.replaceChildren("開運費單，去付款");
    }
  };

  const sheet = openSheet({
    title: "付運費",
    body: html`
      ${order.feeNote ? html`<p class="t-body is-lines">${order.feeNote}</p>` : null}
      <div class="field"><label for="fee-amt">運費金額</label>
        <div class="input-affix"><input class="input num" id="fee-amt" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" aria-describedby="fee-hint" ref=${(n) => { amount = n; }}
          @input=${() => { const v = amount.value.replace(/\D/g, "").slice(0, 5); if (v !== amount.value) amount.value = v; wrong(""); }}><span class="affix">元</span></div>
        <p class="field-hint" id="fee-hint" ref=${(n) => { hint = n; }}>${say}</p></div>
      ${pick}
      <div class="sb-rules"><ul class="pd-rules" ref=${(n) => { list = n; }}>${Rules()}</ul>
        <label class="sb-agree"><input type="checkbox" ref=${(n) => { agree = n; }} @change=${() => miss(false)}><i aria-hidden="true">${icon("check")}</i><span class="t-title">我看過了，同意以上說明</span></label></div>`,
    foot: html`<button class="btn btn-primary btn-lg btn-block" type="button" ref=${(n) => { btn = n; }} @click=${send}>開運費單，去付款</button>`,
  });
  choose("bank");
  const n = feeAmount(order.feeNote);
  if (n) amount.value = String(n);                         // 通知裡看得出總共多少的，先幫他填好（可以改）
  return sheet;
}
