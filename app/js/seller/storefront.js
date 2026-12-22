// 預覽商城：你的客人看到的樣子。
// 店名、介紹、LINE ID、商品、售價、出貨國、到貨時間都是真的；
// 「+1」會用一位示範客人（虛構的名字）記一筆喊單，方便你把整個流程試一遍。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, glint } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { badgeOf } from "../data/rules.js";
import { arriveText, groupNotice } from "../data/copy.js";
import { seller, listingsView, updateStore, addPlusOnes, removePlusOne } from "../data/seller.js";
import { toneOf } from "../shop/parts.js";
import { ready, Loading, copyText, undoToast } from "./kit.js";

const DEMO = ["小晴", "阿凱", "Momo", "雯雯", "大雄"];        // 示範客人（虛構）
let demoAt = 0;

/** 「檢舉這家店」的說明（預覽時不會真的送出） */
function openReport(name) {
  const s = openSheet({
    title: "檢舉這家店",
    body: html`
      <p class="t-body">客人在「${name}」看到假貨、不實的說明或被騷擾，可以從這裡檢舉。</p>
      <ul class="card-flat sl-setrows">
        <li class="row g3">${icon("flag", "ic-sm")}<span class="t-caption">檢舉會送到 ZOARÉ，24 小時內處理。</span></li>
        <li class="row g3">${icon("trash", "ic-sm")}<span class="t-caption">確認違規的商品會下架，嚴重的會停用商城。</span></li>
        <li class="row g3">${icon("shield", "ic-sm")}<span class="t-caption">客人也可以封鎖這家店，之後就不會再看到。</span></li>
      </ul>
      <div class="notice">${icon("info")}<span>這裡是預覽，不會真的送出檢舉。</span></div>`,
    foot: html`<button class="btn btn-soft" type="button" @click=${() => s.close()}>知道了</button>`,
  });
}

export default function Storefront() {
  if (!ready()) return Loading("預覽商城");
  const S = seller.get();
  const store = S.store;
  if (!store.name) {
    return Screen({ title: "預覽商城", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，這裡才有東西可以預覽。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }
  const views = listingsView({ onlyOn: true });
  const pickups = S.pickups.filter((p) => p.on);

  /* ---------- 一個商品（客人看到的卡片） ---------- */
  const Card = (v) => {
    const b = badgeOf(v.item);
    let n = v.plus, countEl, card;
    const paintCount = () => { countEl.hidden = !n; countEl.textContent = `已喊 ${n} 個`; };
    const plus = (btn) => {
      const who = DEMO[demoAt++ % DEMO.length];
      addPlusOnes([{ who, listingId: v.listing.id, qty: 1 }]);
      const id = seller.get().plusOnes.at(-1)?.id;
      n += 1; paintCount(); bump(countEl); bump(btn); glint(card);
      card.append(html`<span class="sl-plus1 num" aria-hidden="true" @animationend=${(e) => e.currentTarget.remove()}>+1</span>`);
      undoToast(`示範客人「${who}」喊了 +1`, () => { removePlusOne(id); n -= 1; paintCount(); }, { icon: "plus" });
    };
    card = html`<article class="pcard sl-sfc">
      <span class="pcard-img tone-${toneOf(v.item)} ${v.item.photo ? "is-photo" : ""} ${v.item.line === "women" ? "is-tall" : ""}">
        <img src=${v.item.img} alt="" loading="lazy" decoding="async">
        <span class="badge badge-${b.kind}">${b.text}</span>
        <span class="badge badge-action sl-sfc-n num" hidden ref=${(x) => { countEl = x; }}></span>
      </span>
      <div class="pcard-body">
        <h3 class="pcard-name clamp-2">${v.item.name}</h3>
        <b class="pcard-price">${nt(v.price)}</b>
        <span class="pcard-meta sl-sfc-meta">${arriveText(v.item)}</span>
        <button class="btn btn-soft btn-block sl-sfc-btn" type="button" disabled=${!store.open} aria-label=${`${v.item.name} +1 喊單`} @click=${(e) => plus(e.currentTarget)}>${store.open ? html`${icon("plus")}<span class="num">+1 喊單</span>` : "休息中"}</button>
      </div>
    </article>`;
    paintCount();
    return card;
  };

  /* ---------- 上面那條：這是預覽 ---------- */
  const bar = store.open
    ? html`<div class="glass glass-strong glass-float sl-pvbar">
        <span class="mono mono-sm is-on">${icon("eye", "ic-sm")}</span>
        <span class="col grow"><span class="t-name t-strong">這是預覽</span><span class="t-micro t-2">下面是你的客人看到的樣子。按 +1 會用示範客人記一筆。</span></span>
      </div>`
    : html`<div class="glass glass-strong glass-float sl-pvbar">
        <span class="mono mono-sm tone-4">${icon("pause", "ic-sm")}</span>
        <span class="col grow"><span class="t-name t-strong">你現在關店中</span><span class="t-micro t-2">客人看到的是「休息中」，不能喊單。</span></span>
        <button class="btn btn-soft" type="button" @click=${() => { updateStore({ open: true }); nav.refresh(); }}>開店</button>
      </div>`;

  /* ---------- 店面 ---------- */
  const shop = html`<div class="card sl-sf fs3-kpi fs3-flat">
    <span class="sl-awning" aria-hidden="true"></span>
    <header class="sl-sf-head">
      <div class="row g4">
        <span class="mono mono-lg is-on" aria-hidden="true">${[...store.name][0]}</span>
        <div class="col grow g1"><h2 class="t-h1 clamp-2">${store.name}</h2>
          <span class="row g2 wrap">${store.open ? html`<span class="badge badge-now"><i class="dot dot-ok"></i>營業中</span>` : html`<span class="badge badge-mute">${icon("pause")}休息中</span>`}<span class="t-micro t-2 num">${views.length} 款商品</span></span></div>
      </div>
      ${store.intro ? html`<p class="t-body">${store.intro}</p>` : html`<button class="sl-sf-add" type="button" @click=${() => nav.push("mallset")}>${icon("plus")}加一句商城介紹（客人現在看不到介紹）</button>`}
      ${store.lineId
        ? html`<div class="card-flat sl-sf-line"><span class="col grow"><span class="t-micro t-2">LINE ID</span><b class="t-title sl-sf-id">${store.lineId}</b></span>
            <button class="btn btn-soft" type="button" @click=${() => copyText(store.lineId, { done: "LINE ID 複製好了" })}>${icon("copy")}複製</button></div>`
        : html`<button class="sl-sf-add" type="button" @click=${() => nav.push("mallset")}>${icon("plus")}填上 LINE ID（客人才找得到你）</button>`}
      <dl class="sl-sf-info">
        <div class="kv t-caption"><dt class="t-2">結單</dt><dd>${S.deadlineText || "還沒訂結單日"}</dd></div>
        <div class="kv t-caption"><dt class="t-2">取貨</dt><dd>${pickups.length ? pickups.map((p) => `${p.name} ${p.fee ? nt(p.fee) : "免運費"}`).join("、") : "還沒設定取貨方式"}</dd></div>
      </dl>
    </header>
    ${views.length ? html`<div class="pgrid sl-sf-grid fx-stagger">${views.map(Card)}</div>` : html`<div class="empty">${icon("box")}<p class="t-title">${S.listings.length ? "現在沒有在賣的商品" : "還沒有上架商品"}</p><p class="t-caption">${S.listings.length ? "你上架的商品都先關掉了，客人現在看到的是空的。" : "客人現在看到的是空的。到商品庫點一下就上架。"}</p>
      <button class="btn btn-soft" type="button" @click=${() => (S.listings.length ? nav.tab("mall") : nav.push("library"))}>${icon(S.listings.length ? "store" : "plus")}${S.listings.length ? "回商城打開商品" : "去商品庫上架"}</button></div>`}
    <footer class="sl-sf-foot">
      <p class="t-micro t-2">商品都不是台灣現貨，到貨時間看各商品的說明。</p>
      <button class="btn btn-plain" type="button" @click=${() => openReport(store.name)}>${icon("flag")}檢舉這家店</button>
    </footer>
  </div>`;

  const body = html`
    <div class="sticky-bar sl-strip-wrap fx-drop">${bar}</div>
    <div class="section fx-rise" style="--i:1">${shop}</div>`;

  const notice = () => groupNotice(views.map((v) => ({ item: v.item, price: v.price, deadlineText: S.deadlineText })), store);
  const cta = views.length ? html`
    <div class="cta-sum"><span class="t-micro t-2">貼到群組就能開團</span><span class="t-caption t-strong num">${views.length} 款・${S.deadlineText ? `結單 ${S.deadlineText}` : "還沒訂結單日"}</span></div>
    <button class="btn btn-primary btn-lg" type="button" @click=${(e) => { copyText(notice(), { done: "開團公告複製好了，貼到群組就能開團" }); glint(e.currentTarget); }}>${icon("copy")}複製開團公告</button>` : null;

  return Screen({
    title: "預覽商城", back: true, className: "sl sl-store", body, cta,
    right: html`<button class="icon-btn" type="button" aria-label="商城設定" @click=${() => nav.push("mallset")}>${icon("sliders")}</button>`,
  });
}
