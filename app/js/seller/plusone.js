// 整理喊單：把客人的留言貼上來 → 自動整理成一列一列（誰、哪一款、幾個）→ 記下來。
// 記下來之後就算好：每款總共幾個、還差幾個湊滿一個訂購單位；每個客人要收多少（含運費）。
// 最後一鍵把要訂的數量加進 ZOARÉ 購物車。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, shake, glint, reduced } from "../core/motion.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { getItem } from "../data/catalog.js";
import { cartQty } from "../data/session.js";
import { seller, getListing, listingsView, parsePlusOnes, addPlusOnes, removePlusOne, clearPlusOnes, samplePlusOnes, rollup, rollupToCart } from "../data/seller.js";
import { openItem } from "../shop/parts.js";
import { follow, ready, Loading, shortText, copyText, undoToast, ntHead, ntNum, reveal } from "./kit.js";

const draft = { text: "", rows: null };                    // 貼到一半的留言、整理好但還沒記下的列
const view = { by: "item", jump: false };                  // 彙總看商品還是看客人；記下後要不要捲到彙總
const pickOf = new Map();                                  // 每個客人選的取貨方式
const openWho = new Set();                                 // 「照客人」裡展開了哪幾位
const shown = { pieces: 0, total: 0, profit: 0 };          // 三個數字上次顯示到多少
const STEPS = ["貼留言", "記下來", "向 ZOARÉ 訂"];
const HINT = "一行一則。看得懂「名字 +2 品名」「名字：品名 +1」「名字 取消 品名」。";
const first = (who) => ([...String(who)][0] === "（" ? "?" : [...String(who)][0] || "?");

export default function PlusOne() {
  if (!ready()) return Loading("整理喊單");
  const S = seller.get();
  const views = listingsView({ onlyOn: true });
  const roll = rollup();
  const pickups = S.pickups.filter((p) => p.on);
  const jp = roll.byItem.filter((r) => r.item.line === "jp");
  const inCart = jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let railHost, textEl, textField, textHint, draftHost, rollEl, segEl, listHost, kPieces, kTotal, kProfit;

  /* ---------- 走到第幾步 ---------- */
  function paintRail() {
    const step = roll.byItem.length ? 2 : draft.rows ? 1 : 0;
    mount(railHost, html`
      <div class="stations" aria-hidden="true">${STEPS.map((_, i) => [
        i ? html`<i class="station-link ${i < step ? "is-done" : i === step ? "is-now" : ""}"></i>` : null,
        html`<span class="station ${i < step ? "is-done" : i === step ? "is-now" : ""}">${i < step ? icon("check") : null}</span>`,
      ])}</div>
      <ol class="sl-ob-labels">${STEPS.map((t, i) => html`<li class="sl-ob-label ${i === step ? "is-on" : ""}">${t}</li>`)}</ol>`);
  }

  /* ---------- 1 貼留言 ---------- */

  function fillSample() {
    draft.text = samplePlusOnes();
    textEl.value = draft.text;
    textField.classList.remove("is-error"); textHint.textContent = HINT;
    glint(textField);
    toast("示範留言貼好了，按「自動整單」", { icon: "sparkle" });
  }
  function parse() {
    if (!draft.text.trim()) {
      textField.classList.add("is-error"); textHint.textContent = "先貼上留言，或按「貼上示範留言」試試。";
      shake(textEl);
      return;
    }
    // 先放骨架，再把整理好的列一列一列放進來
    mount(draftHost, html`<div class="section" aria-busy="true" aria-label="整理中"><div class="card card-pad col g4">${[0, 1, 2].map(() => html`<div class="skeleton sl-skel-row"></div>`)}</div></div>`);
    reveal(draftHost, { center: true });
    setTimeout(() => {
      if (!el.isConnected) return;
      draft.rows = parsePlusOnes(draft.text);
      paintDraft(true); paintRail();
      reveal(draftHost);
    }, reduced() ? 0 : 480);
  }

  /* ---------- 2 整理結果：確認、修正、記下來 ---------- */

  function fixRow(r) {
    const s = openSheet({
      title: `${r.who}要的是哪一款`,
      body: html`
        ${r.key ? html`<p class="t-caption t-2">他寫的是「${r.key}」。</p>` : null}
        <ul class="card-flat list">${views.map((v) => html`<li><button class="list-row" type="button" @click=${() => {
          Object.assign(r, { listingId: v.listing.id, itemName: v.item.name, qty: Math.max(1, r.qty) });
          delete r.unknown; delete r.why;
          s.close(); paintDraft();
        }}>
          <img class="thumb thumb-sm ${v.item.photo ? "is-photo" : ""}" src=${v.item.img} alt="" loading="lazy">
          <span class="col grow"><span class="t-name clamp-1">${v.item.name}</span><span class="t-caption t-2 num">${nt(v.price)}</span></span>${icon("chev-r", "chev")}
        </button></li>`)}</ul>`,
    });
  }
  // 記下來：看懂的記進去；留言框清空（同一批留言再整一次會重複算）
  function record() {
    const n = addPlusOnes(draft.rows.filter((r) => !r.unknown));
    const left = draft.rows.filter((r) => r.unknown);
    draft.rows = left.length ? left : null;
    draft.text = "";
    view.jump = true;
    toast(`記下 ${n} 筆了`, { icon: "check" });
  }
  function dropRow(r) {
    draft.rows = draft.rows.filter((x) => x !== r);
    if (!draft.rows.length) draft.rows = null;
    paintDraft(); paintRail();
  }
  const DraftRow = (r, i) => {
    const state = r.unknown ? "unknown" : r.cancel ? "cancel" : "ok";
    return html`<li class="list-row sl-po-row is-${state}">
      <span class="mono mono-sm tone-${(i % 5) + 1}" aria-hidden="true">${first(r.who)}</span>
      <span class="col grow g1">
        <span class="row g2 wrap"><span class="t-name t-strong">${r.who}</span>
          ${state === "cancel" ? html`<span class="badge badge-hot">${icon("x")}取消</span>` : state === "unknown" ? html`<span class="badge badge-need">${icon("alert")}${r.why}</span>` : null}</span>
        <span class="t-caption t-2 clamp-1">${state === "unknown" ? (r.key ? `他寫：「${r.key}」` : "只寫了數量，沒寫品名") : r.itemName}</span>
        ${state === "cancel" ? html`<span class="t-micro t-2">${r.less ? `會把他這款的喊單少算 ${r.less} 個` : "會把他這款之前的喊單劃掉"}</span>` : null}
        ${state === "unknown" && !r.noPick ? html`<button class="btn btn-soft sl-po-fix" type="button" @click=${() => fixRow(r)}>${icon("search")}選商品</button>` : null}
      </span>
      ${state === "ok" ? html`<b class="t-title num t-action nowrap">+${r.qty}</b>` : null}
      <button class="icon-btn is-plain" type="button" aria-label=${`不算 ${r.who} 這一筆`} @click=${() => dropRow(r)}>${icon("x")}</button>
    </li>`;
  };
  function paintDraft(animate = false) {
    const rows = draft.rows;
    if (!rows) { mount(draftHost, null); return; }
    const ok = rows.filter((r) => !r.unknown && !r.cancel).length, cancel = rows.filter((r) => !r.unknown && r.cancel).length, bad = rows.filter((r) => r.unknown).length;
    const can = ok + cancel;
    mount(draftHost, html`<div class="section ${animate ? "fx-rise" : ""}">
      <div class="section-head"><h2 class="t-heading">${can ? "整理好了，看一下" : `還有 ${bad} 筆看不懂`}</h2><span class="t-caption t-2 num">${rows.length} 則留言</span></div>
      <div class="row g2 wrap">
        ${can ? html`<span class="badge badge-now">${icon("check")}看懂 ${ok} 筆</span>` : null}
        ${cancel ? html`<span class="badge badge-hot">${icon("x")}取消 ${cancel} 筆</span>` : null}
        ${bad ? html`<span class="badge badge-need">${icon("alert")}要你看一下 ${bad} 筆</span>` : null}
      </div>
      <ul class="card list ${animate ? "fx-stagger" : ""}">${rows.map(DraftRow)}</ul>
      ${bad ? html`<p class="t-caption t-2">${rows.some((r) => r.unknown && r.noPick)
        ? "看不懂的不會記。有「選商品」的，選好就能記；沒有的，把那一行改寫再整一次。不要的按 ×。"
        : "看不懂的不會記。幫它選好商品就能記，不要的按 ×。"}</p>` : null}
      ${can ? html`<button class="btn btn-dark btn-block" type="button" @click=${record}>${icon("check")}記下這 ${can} 筆</button>
        <p class="t-caption t-2 t-center">同一批留言記一次就好，重複貼會重複算。</p>` : null}
    </div>`);
  }

  /* ---------- 3 彙總 ---------- */

  const itemOf = (p) => getItem(getListing(p.listingId)?.itemId);
  const feeOf = (who) => pickups.find((p) => p.id === pickOf.get(who)) || pickups[0];
  const growBars = () => requestAnimationFrame(() => el.querySelectorAll(".progress[data-v]").forEach((p) => p.style.setProperty("--v", p.dataset.v)));

  // 照商品：每款幾個、還差幾個湊滿、要向 ZOARÉ 訂幾個
  const ByItem = () => html`<ul class="card card-pad col g5">
    ${roll.byItem.map((r) => html`<li class="row g4 top">
      <img class="thumb ${r.item.photo ? "is-photo" : ""}" src=${r.item.img} alt="" loading="lazy">
      <div class="col grow g1">
        <div class="row between g3"><span class="t-name clamp-1">${r.item.name}</span><b class="t-title num nowrap">${r.qty}<small class="t-caption t-2">／${r.box}</small></b></div>
        <span class="progress is-live ${r.short || r.lack ? "is-need" : "is-ok"}" role="progressbar" aria-valuemin="0" aria-valuemax=${r.box} aria-valuenow=${Math.min(r.qty, r.box)} aria-label=${`${r.item.name} 喊單數量`} data-v=${r.box ? Math.min(100, Math.round((r.qty / r.box) * 100)) : 100}><i></i></span>
        ${r.item.line === "jp"
          ? html`<div class="row between g3 t-micro"><span class="${r.short || r.lack ? "t-need" : "t-ok"} t-strong">${shortText(r)}</span><span class="t-2 num nowrap">向 ZOARÉ 訂 ${r.box} 個</span></div>`
          : html`${r.min > 1 ? html`<span class="t-micro ${r.short ? "t-need" : "t-ok"} t-strong">${shortText(r)}</span>` : null}<button class="btn btn-plain sl-po-go" type="button" @click=${() => openItem(r.item)}>顏色款式要自己選，去商品頁下單${icon("chev-r")}</button>`}
      </div>
    </li>`)}
  </ul>`;

  // 給一位客人的訊息（品名、金額、取貨方式；LINE ID 自己一行）
  const buyerText = (b, fee) => [
    `${b.who} 你好，這次的喊單整理好了：`,
    "",
    ...b.lines.map((l, i) => `${i + 1}. ${l.name} × ${l.qty}｜${nt(l.sub)}`),
    "",
    `商品 ${nt(b.total)}`,
    ...(fee ? [`${fee.name}${fee.fee ? ` ${nt(fee.fee)}` : "（免運費）"}`, `一共 ${nt(b.total + fee.fee)}`] : []),
    ...(S.store.lineId ? ["", "LINE ID", S.store.lineId] : []),
  ].join("\n");

  // 照客人：一位一列，點開看明細、選取貨方式、複製給他的訊息
  const Buyer = (b, i) => {
    const mine = S.plusOnes.filter((p) => p.who === b.who && p.state !== "cancelled" && itemOf(p));
    let sumEl, noteEl;
    const paintSum = (animate) => {
      const fee = feeOf(b.who), to = b.total + (fee?.fee || 0);
      if (animate) countUp(sumEl, to, { from: Number(sumEl.dataset.n) || 0, ms: 320, fmt: nt }); else sumEl.textContent = nt(to);
      sumEl.dataset.n = String(to);
      noteEl.textContent = !fee ? "還沒算運費" : fee.fee ? `含運費 ${nt(fee.fee)}` : "免運費";
    };
    const card = html`<details class="acc sl-po-buyer" open=${openWho.has(b.who)} @toggle=${(e) => { if (e.currentTarget.open) openWho.add(b.who); else openWho.delete(b.who); }}>
      <summary>
        <span class="mono tone-${(i % 5) + 1}" aria-hidden="true">${first(b.who)}</span>
        <span class="col grow"><span class="t-name t-strong clamp-1">${b.who}</span><span class="t-micro t-2 num">${b.qty} 個・商品 ${nt(b.total)}</span></span>
        <span class="col sl-po-sum"><b class="t-title num" ref=${(x) => { sumEl = x; }}></b><span class="t-micro t-2 num" ref=${(x) => { noteEl = x; }}></span></span>
      </summary>
      <div class="col g3">
        <ul class="sl-po-lines">${mine.map((p) => {
          const it = itemOf(p);
          return html`<li class="row g2"><span class="t-caption grow clamp-1">${it.name}</span><b class="t-caption num nowrap">× ${p.qty}</b>
            <button class="icon-btn is-plain" type="button" aria-label=${`拿掉 ${b.who} 的 ${it.name}`} @click=${() => {
              removePlusOne(p.id);
              undoToast("拿掉了", () => addPlusOnes([{ who: p.who, listingId: p.listingId, qty: p.qty, price: p.price }]), { icon: "trash" });
            }}>${icon("x", "ic-sm")}</button></li>`;
        })}</ul>
        ${pickups.length > 1 ? html`<div class="chips" role="group" aria-label=${`${b.who} 的取貨方式`}>
          ${pickups.map((p) => html`<button class="chip ${feeOf(b.who).id === p.id ? "is-on" : ""}" type="button" aria-pressed=${String(feeOf(b.who).id === p.id)} @click=${(e) => {
            pickOf.set(b.who, p.id);
            [...e.currentTarget.parentElement.children].forEach((c) => { const on = c === e.currentTarget; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
            paintSum(true);
          }}>${p.name}${p.fee ? html`<span class="num">${nt(p.fee)}</span>` : null}</button>`)}
        </div>` : null}
        <button class="btn btn-soft btn-block" type="button" @click=${() => copyText(buyerText(b, feeOf(b.who)), { done: `給 ${b.who} 的訊息複製好了` })}>${icon("copy")}複製給他的訊息</button>
      </div>
    </details>`;
    paintSum(false);
    return card;
  };

  function paintList(animate = false) {
    if (!listHost) return;
    const byItem = view.by === "item";
    segEl.style.setProperty("--i", byItem ? 0 : 1);
    [...segEl.querySelectorAll("button")].forEach((b, i) => { const on = (i === 0) === byItem; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
    mount(listHost, html`<div class="col g3 ${animate ? "fx-fade" : ""}">
      ${byItem ? ByItem() : roll.byBuyer.map(Buyer)}
      ${!byItem && !pickups.length ? html`<div class="notice">${icon("info")}<span>還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。</span></div>` : null}
    </div>`);
    growBars();
  }

  async function clearAll() {
    const ok = await confirmSheet({ title: "清空這次的喊單？", text: `會把記下的 ${roll.pieces} 個喊單全部清掉，通常是這一團結束、要開下一團的時候用。`, yes: "清空", no: "先不要" });
    if (!ok) return;
    const keep = S.plusOnes.filter((p) => p.state !== "cancelled").map((p) => ({ who: p.who, listingId: p.listingId, qty: p.qty, price: p.price }));   // 帶著當初的售價，復原後客人要付的不變
    clearPlusOnes();
    undoToast("清空了", () => addPlusOnes(keep), { icon: "trash" });
  }

  const rollBlock = roll.byItem.length ? html`
    <div class="sl-po-kpis">
      <div class="kpi glass"><span class="kpi-num"><span ref=${(x) => { kPieces = x; }}>${shown.pieces}</span><small>個</small></span><span class="kpi-label">喊單</span></div>
      <div class="kpi glass"><span class="kpi-num"><small>${ntHead}</small><span ref=${(x) => { kTotal = x; }}>${ntNum(shown.total)}</span></span><span class="kpi-label">營業額</span></div>
      <div class="kpi glass"><span class="kpi-num t-ok"><small>${ntHead}</small><span ref=${(x) => { kProfit = x; }}>${ntNum(shown.profit)}</span></span><span class="kpi-label">預估利潤</span></div>
    </div>
    <div class="seg" role="group" aria-label="彙總怎麼看" style="--n:2" ref=${(x) => { segEl = x; }}>
      <i class="seg-thumb"></i>
      ${[["item", `照商品（${roll.byItem.length} 款）`], ["buyer", `照客人（${roll.byBuyer.length} 位）`]].map(([id, label]) => html`<button type="button" @click=${() => { if (view.by !== id) { view.by = id; paintList(true); } }}>${label}</button>`)}
    </div>
    <div ref=${(x) => { listHost = x; }}></div>
    <button class="btn btn-plain sl-danger" type="button" @click=${clearAll}>${icon("trash")}清空這次的喊單</button>`
    : html`<div class="card sl-none">
      <span class="mono mono-lg tone-4">${icon("inbox")}</span>
      <p class="t-title">還沒有記下的喊單</p>
      <p class="t-caption t-2">貼上留言、按「自動整單」，這裡就會算好每款要訂幾個、每個客人要收多少。</p>
      ${views.length ? html`<button class="btn btn-soft" type="button" @click=${() => { reveal(textField, { center: true }); textEl.focus({ preventScroll: true }); }}>${icon("edit")}去貼留言</button>` : null}
    </div>`;

  /* ---------- 整頁 ---------- */

  const body = html`
    <header class="section sl-po-head fx-stagger">
      <h2 class="t-h1">留言貼上來，<span class="t-grad nowrap">我幫你整單</span></h2>
      <div class="sl-ob-rail" ref=${(x) => { railHost = x; }}></div>
    </header>

    ${views.length ? html`<div class="section fx-rise" style="--i:2">
      <div class="card-glass glass glass-float sl-po-paste">
        <div class="field" ref=${(x) => { textField = x; }}>
          <label for="po-text">客人的留言</label>
          <textarea id="po-text" class="textarea" rows="5" autocomplete="off" placeholder="例：小安 +2 美樂蒂吊飾" ref=${(x) => { textEl = x; x.value = draft.text; }}
            @input=${(e) => { draft.text = e.currentTarget.value; textField.classList.remove("is-error"); textHint.textContent = HINT; }}></textarea>
          <p class="field-hint" ref=${(x) => { textHint = x; }}>${HINT}</p>
        </div>
        <div class="row g3">
          <button class="btn btn-ghost grow" type="button" @click=${fillSample}>${icon("sparkle")}貼上示範留言</button>
          <button class="btn btn-dark grow" type="button" @click=${parse}>${icon("wand")}自動整單</button>
        </div>
      </div>
    </div>` : html`<div class="section fx-rise" style="--i:2"><div class="card sl-none">
      <span class="mono mono-lg tone-1">${icon("store")}</span>
      <p class="t-title">先上架商品，才能整單</p>
      <p class="t-caption t-2">整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.push("library")}>${icon("plus")}去商品庫上架</button>
    </div></div>`}

    <div ref=${(x) => { draftHost = x; }}></div>

    <div class="section fx-rise" style="--i:3" ref=${(x) => { rollEl = x; }}>
      <div class="section-head"><h2 class="t-heading">這次的喊單</h2>${roll.byItem.length ? html`<span class="t-caption t-2 num">要向 ZOARÉ 訂 ${roll.toOrder} 個</span>` : null}</div>
      ${rollBlock}
    </div>`;

  const cta = jp.length ? html`
    <div class="cta-sum"><span class="t-micro t-2">要向 ZOARÉ 訂</span><span class="t-caption t-strong num">${jp.length} 款・共 ${jp.reduce((n, r) => n + r.box, 0)} 個</span></div>
    ${inCart
      ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.tab("cart")}>去購物車結帳${icon("chev-r")}</button>`
      : html`<button class="btn btn-primary btn-lg" type="button" @click=${() => {
        const { added, skipped, lack } = rollupToCart();
        toast(`加進購物車了：${added} 款${skipped ? `，另外 ${skipped} 款要自己選款式` : ""}${lack ? `；ZOARÉ 數量不夠，有 ${lack} 個訂不到` : ""}`, { icon: lack ? "alert" : "bag" });
        nav.tab("cart");
      }}>${icon("bag")}加進 ZOARÉ 購物車</button>`}` : null;

  const el = Screen({ title: "整理喊單", back: true, className: "sl sl-plus", body, cta });
  follow(el);
  if (!openWho.size && roll.byBuyer.length) openWho.add(roll.byBuyer[0].who);
  paintRail(); paintDraft(); paintList();
  el.onShow = () => {
    // 進度條從 0 長出來；三個數字從上次的值跳到新的值
    growBars();
    if (kPieces) {
      countUp(kPieces, roll.pieces, { from: shown.pieces });
      countUp(kTotal, roll.total, { from: shown.total, fmt: ntNum });
      countUp(kProfit, roll.profit, { from: shown.profit, fmt: ntNum });
    }
    Object.assign(shown, { pieces: roll.pieces, total: roll.total, profit: roll.profit });
    if (view.jump) { view.jump = false; reveal(rollEl); glint(rollEl.querySelector(".kpi")); }
  };
  return el;
}
