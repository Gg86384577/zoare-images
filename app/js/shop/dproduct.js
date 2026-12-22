// 客人版 — 代購商品頁
// 由上到下：照片（多張可以滑）→ 現在能不能買（開放中有結單倒數；還沒開放寫幾點開；已結單）→ 品名
//          → 這款怎麼買（幫我買｜我自己買，各一句話）→ 選款式和數量（寫清楚每人限幾個、還能買幾個）
//          → 一張「要付多少」：現在付什麼、自己在官網付什麼、到貨秤重後付什麼 → 接下來會怎樣（四站）
// 最下面貼著：現在先付多少、唯一的主要按鈕「加入代購（N 件）」。還沒開放或已結單時按鈕不能按，並寫原因。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdhm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, glint, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { getItem, listItems } from "../data/catalog.js";
import { session, cartAdd, cartQty } from "../data/session.js";
import { ORIGIN, dgCost, dgState, shipFee, leadText, stockNote } from "../data/rules.js";
import { toneOf, Badge, Countdown, MiniCard, QtyStepper, SectionHead } from "./parts.js";
import { Gallery, MissingScreen } from "./product.js";
import { CartButton, addWithFx, Steps, dgLeft, dgLimitText } from "./home.js";

/** 這款能不能用這種買法。商品設定的那一種一定可以；另一種要看條件 */
function modeOpen(item, mode) {
  const dg = item.dg;
  if (mode === dg.mode) return true;
  if (mode === "self") return dg.variants.every((v) => v.official);     // 有官網價，才有辦法自己下單
  return !dg.variants.some((v) => v.limit);                               // 官方每人限購的，我們沒辦法替每個人買
}

export default function DProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "daigou" || !item.dg) return MissingScreen("這個代購可能已經結束了。");

  const dg = item.dg;
  const where = ORIGIN[item.origin] || "日本";
  const state = dgState(item);                       // soon 還沒開放｜open 可以下單｜closed 已結單
  const open = state === "open";
  const variants = dg.variants;
  const multi = variants.length > 1;
  let mode = dg.mode;                                // buy 幫我買｜self 我自己買
  const picks = new Map(variants.map((v) => [v.id, 0]));   // 每個款式選了幾個

  const inCart = (v) => cartQty(item.id, { variant: v.id });
  /** 這個款式還能再加幾個（每人限量 − 買過的 − 購物車裡的）；不限量回傳 Infinity */
  const roomOf = (v) => { const left = dgLeft(item, v.id); return left == null ? Infinity : Math.max(0, left - inCart(v)); };
  /** 整個商品還能再加幾個（有「每人最多幾個」時） */
  const totalRoom = () => { const left = dgLeft(item); return left == null ? Infinity : Math.max(0, left - variants.reduce((n, v) => n + inCart(v), 0)); };
  const total = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const resetPicks = () => { for (const v of variants) picks.set(v.id, !multi && open && Math.min(roomOf(v), totalRoom()) > 0 ? 1 : 0); };
  resetPicks();

  const gallery = Gallery(item);
  const cartBtn = CartButton();
  const srcs = [...new Set([item.img, ...(item.imgs || [])])];

  /* ---- 這款怎麼買 ---- */
  const MODES = [
    { id: "buy", name: "幫我買", text: "我們替你下單、搶購。現在付商品款（已含代買），沒買到全額退。" },
    { id: "self", name: "我自己買", text: `你自己在官網下單，這裡只付代購費；我們給購買教學和${where}收件地址。` },
  ];
  const modeHost = html`<div class="col g3"></div>`;
  function paintMode() {
    const locked = MODES.find((m) => !modeOpen(item, m.id));
    modeHost.replaceChildren(html`
      <div class="choices choices-2" role="group" aria-label="這款怎麼買">
        ${MODES.map((m) => html`<button class="choice ${mode === m.id ? "is-on" : ""}" type="button" disabled=${!modeOpen(item, m.id)} aria-pressed=${String(mode === m.id)} @click=${() => pickMode(m.id)}>
          <span class="t-body t-strong">${m.name}</span>
          <span class="t-caption t-2">${m.text}</span>
        </button>`)}
      </div>
      ${dg.note ? html`<p class="row g2 top t-caption dp-note">${icon("info", "ic-sm")}<span>${locked ? html`<b>這款只能「${MODES.find((m) => m.id === dg.mode).name}」：</b>` : null}${dg.note}</span></p>` : null}`);
  }
  function pickMode(id) {
    if (mode === id) return;
    mode = id;
    paintMode(); paintCost(); paintSteps(); syncCta();
  }

  /* ---- 選款式和數量 ---- */
  const variantHost = html`<div class="card dp-vars"></div>`;
  function paintVariants() {
    const limitAll = dgLimitText(item);
    variantHost.replaceChildren(...variants.map((v) => {
      const room = Math.min(roomOf(v), totalRoom() + picks.get(v.id));
      const have = inCart(v);
      const left = roomOf(v);
      const note = v.limit
        ? (left <= 0 ? (have ? `每人限 ${v.limit} 個・已經選滿` : `每人限 ${v.limit} 個・你買過了`) : left < v.limit ? `每人限 ${v.limit} 個・還能買 ${left} 個` : `每人限 ${v.limit} 個`)
        : have ? `購物車裡已經有 ${have} 個` : limitAll || "不限數量";
      let stepper = null;
      if (multi && open && room > 0) stepper = QtyStepper({ item, value: picks.get(v.id), min: 0, max: roomOf(v), onChange: (n) => setPick(v, n, stepper) });
      const at = v.img ? srcs.indexOf(v.img) : -1;
      return html`<div class="dp-var">
        ${v.img
          ? html`<button class="dp-var-pic press" type="button" aria-label=${`看「${v.name}」的照片`} @click=${() => { gallery.show(at); el.scrollEl.scrollTo({ top: 0, behavior: "smooth" }); }}><img class="thumb" src=${v.img} alt="" loading="lazy" /></button>`
          : html`<span class="mono tone-${toneOf({ id: item.id + v.id })}" aria-hidden="true">${v.name.slice(0, 1)}</span>`}
        <span class="col g1 grow"><span class="t-name t-strong clamp-2">${v.name}</span><span class="t-micro ${v.limit && roomOf(v) <= 0 ? "t-need t-strong" : "t-2"}">${note}</span></span>
        ${stepper || (multi ? html`<span class="badge ${open && have ? "badge-action" : "badge-mute"}">${state === "soon" ? "還沒開放" : state === "closed" ? "已結單" : have ? "已在購物車" : "買滿了"}</span>` : null)}
      </div>`;
    }));
  }
  function setPick(v, n, stepper) {
    const cap = totalRoom() - (total() - picks.get(v.id));
    if (n > cap) {
      n = Math.max(0, cap);
      stepper.setValue(n);
      shake(stepper);
      toast(`這個商品每人最多 ${dg.totalLimit} 個`, { icon: "info" });
    }
    picks.set(v.id, n);
    paintCost(); syncCta();
  }

  /* ---- 要付多少：一張卡講完 ---- */
  const costHost = html`<div class="card card-pad col g4"></div>`;
  const sums = () => variants.reduce((acc, v) => {
    const c = dgCost(item, v.id, mode, picks.get(v.id));
    return { now: acc.now + c.total, official: acc.official + c.official };
  }, { now: 0, official: 0 });
  function paintCost() {
    const n = total();
    const one = dgCost(item, variants[0].id, mode, 1);
    const sum = sums();
    const perKg = shipFee({ kind: "intl", kg: 5 }) / 5;
    const row = (name, note, amount) => html`<div class="dp-line"><span class="col grow"><span class="t-caption t-strong">${name}</span>${note ? html`<span class="t-micro t-2">${note}</span>` : null}</span><span class="t-caption t-strong num nowrap">${amount}</span></div>`;
    costHost.replaceChildren(html`
      <div class="col g1"><span class="t-caption t-2 t-strong">要付多少</span><span class="t-title">${mode === "self" ? "分三筆，這裡只收第一筆" : "分兩筆，這裡先收第一筆"}</span></div>
      <div class="dp-part is-now">
        <span class="t-caption t-strong">${icon("coin", "ic-xs")}現在付</span>
        ${mode === "self"
          ? row("代購費", n ? `${n} 個 × ${nt(one.fee)}` : `每個 ${nt(one.fee)}`, n ? nt(sum.now) : open ? "先選款式" : nt(one.fee))
          : row("商品款（已含代買）", n ? `${n} 個 × ${nt(one.goods)}` : `每個 ${nt(one.goods)}`, n ? nt(sum.now) : open ? "先選款式" : nt(one.goods))}
      </div>
      ${mode === "self" ? html`<div class="dp-part">
        <span class="t-caption t-strong">${icon("card", "ic-xs")}你自己在官網付</span>
        ${row("官網的商品款", "在官網用信用卡付，金額以官網為準", one.official ? `約 ${nt(n ? sum.official : one.official)}` : "看官網")}
      </div>` : null}
      <div class="dp-part is-later">
        <span class="t-caption t-strong">${icon("scale", "ic-xs")}到貨秤重後付</span>
        ${row(`${where}寄回台灣的運費`, `到貨秤重後才知道（約每公斤 ${nt(perKg)}）`, "秤重後通知")}
        ${row("台灣 7-11 賣貨便", "到店取貨", nt(shipFee({ kind: "dom" })))}
      </div>
      <p class="t-micro t-2">運費怎麼算：未滿 1 公斤算 1 公斤；整批不到 5 公斤，每公斤多 ${nt(shipFee({ kind: "intl", kg: 1 }) - perKg)}（例如 1 公斤 ${nt(shipFee({ kind: "intl", kg: 1 }))}）。</p>`);
  }

  /* ---- 接下來會怎樣 ---- */
  const stepsHost = html`<div class="card card-pad"></div>`;
  function paintSteps() {
    stepsHost.replaceChildren(Steps(mode === "self"
      ? [{ icon: "coin", label: "付代購費", note: "現在付" }, { icon: "globe", label: "你在官網買", note: "照教學下單" }, { icon: "scale", label: "到台灣秤重", note: "再補運費" }, { icon: "box", label: "7-11 取貨", note: "賣貨便" }]
      : [{ icon: "coin", label: "付商品款", note: "現在付" }, { icon: "bag", label: "我們去買", note: "沒買到全退" }, { icon: "scale", label: "到台灣秤重", note: "再補運費" }, { icon: "box", label: "7-11 取貨", note: "賣貨便" }],
    { flow: true }));
  }

  /* ---- 貼底：現在先付、數量、加入代購 ---- */
  let sumEl, noteEl, addBtn, stepHost;
  let shownSum = 0;
  const cta = html`<div class="pd-cta">
    <div class="row between g3">
      <span class="row g2"><span class="t-micro t-2">${open ? "現在先付" : "每個"}</span><span class="t-price" ref=${(x) => { sumEl = x; }}></span></span>
      <span class="t-micro t-2 clamp-1" ref=${(x) => { noteEl = x; }}></span>
    </div>
    <div class="row g3">
      <span ref=${(x) => { stepHost = x; }}></span>
      <button class="btn btn-primary btn-lg" type="button" ref=${(x) => { addBtn = x; }} @click=${add}></button>
    </div>
  </div>`;
  function paintStepper() {
    const v = variants[0];
    const room = Math.min(roomOf(v), totalRoom());
    stepHost.replaceChildren(!multi && open && room > 0 ? QtyStepper({ item, value: picks.get(v.id), min: 1, max: room, onChange: (n) => { picks.set(v.id, n); paintCost(); syncCta(); } }) : "");
  }
  function syncCta() {
    const n = total();
    addBtn.disabled = !open || !n;
    if (!open) {
      sumEl.textContent = nt(dgCost(item, variants[0].id, mode, 1).total);
      noteEl.textContent = state === "soon" ? `${mdhm(dg.openAt)} 開放下單` : "這一批已經結單";
      addBtn.textContent = state === "soon" ? "還沒開放" : "已結單";
      return;
    }
    const sum = sums().now;
    countUp(sumEl, sum, { from: shownSum, ms: 320, fmt: nt });
    shownSum = sum;
    const full = variants.every((v) => Math.min(roomOf(v), totalRoom()) <= 0);
    noteEl.textContent = n ? "運費到貨秤重後另外補" : full ? "你已經買到上限了" : "先選款式和數量";
    addBtn.replaceChildren(icon("bag"), n ? `加入代購（${n} 件）` : "加入代購");
  }
  let adding = false;                                // 自己正在加入購物車時，先不要被「購物車變了」打斷
  function add() {
    const n = total();
    if (!open || !n) return;
    adding = true;
    addWithFx(gallery.img, cartBtn, () => {
      for (const v of variants) if (picks.get(v.id) > 0) cartAdd(item.id, picks.get(v.id), { variant: v.id, mode });
      return `已加入代購 ${n} 個`;
    });
    adding = false;
    glint(addBtn);
    resetPicks();
    paintVariants(); paintStepper(); paintCost(); syncCta();
  }

  const others = listItems({ line: "daigou" }).filter((x) => x.id !== item.id && dgState(x) !== "closed");
  const limitText = dgLimitText(item);

  const el = Screen({
    back: true,
    className: "sb sb-dproduct sb-cta2",
    right: cartBtn,
    cta,
    body: html`
      <div class="pd-top">${gallery}</div>

      <div class="section section-tight pd-head fx-rise" style="--i:1">
        <div class="row g2 wrap">
          ${Badge(item)}
          ${open && dg.closeAt ? html`<span class="badge badge-hot">${icon("clock")}${Countdown(dg.closeAt, { prefix: "結單倒數 " })}</span>` : null}
          ${open && !dg.closeAt ? html`<span class="badge badge-now">開放中</span>` : null}
          ${state === "soon" ? html`<span class="badge badge-pre">${icon("clock")}${Countdown(dg.openAt, { prefix: "再 ", done: "開放了" })} 開放</span>` : null}
          ${state === "closed" ? html`<span class="badge badge-mute">已結單</span>` : null}
          ${limitText ? html`<span class="badge badge-mute">${limitText}</span>` : null}
        </div>
        <h2 class="t-heading">${item.name}</h2>
        <p class="row g2 top t-caption t-2">${icon("plane", "ic-sm")}<span><b class="t-strong pd-lead">${leadText(item)}</b>。${stockNote(item)}。</span></p>
        ${state === "soon" ? html`<div class="notice notice-action">${icon("clock")}<span><b>${mdhm(dg.openAt)} 開放下單。</b>現在可以先看款式和費用，時間到再回來加入。</span></div>` : null}
        ${state === "closed" ? html`<div class="notice">${icon("lock")}<div class="col g2 grow"><span><b>這一批已經結單了。</b>可以看看其他開放中的代購。</span>
          <button class="btn btn-soft dp-back" type="button" @click=${() => nav.pop()}>回上一頁</button></div></div>` : null}
        ${open && dg.closeAt ? html`<p class="row g2 top t-caption t-2">${icon("clock", "ic-sm")}<span>${mdhm(dg.closeAt)} 結單，結單前都可以下單。</span></p>` : null}
      </div>

      <div class="section fx-rise" style="--i:2">
        ${SectionHead("這款怎麼買")}
        ${modeHost}
      </div>

      <div class="section fx-rise" style="--i:3">
        ${SectionHead(multi ? "選款式和數量" : "款式", { sub: multi && variants[0].img ? "點小圖可以看那一款的照片" : "" })}
        ${variantHost}
      </div>

      <div class="section fx-rise" style="--i:4">${costHost}</div>

      <div class="section fx-rise" style="--i:5">
        ${SectionHead("接下來會怎樣")}
        ${stepsHost}
      </div>

      ${others.length ? html`<div class="section fx-rise" style="--i:6">
        ${SectionHead("其他代購")}
        <div class="hscroll hs-room">${others.map((x) => MiniCard(x))}</div>
      </div>` : null}`,
  });

  paintMode(); paintVariants(); paintCost(); paintSteps(); paintStepper(); syncCta();

  // 開放／結單的時間一到，整頁重畫成新的狀態
  const flipAt = state === "soon" ? dg.openAt : open ? dg.closeAt : 0;
  const flipTimer = flipAt ? setTimeout(() => { if (el.isConnected) nav.refresh(); }, Math.min(flipAt - Date.now() + 500, 2 ** 31 - 1)) : 0;

  // 購物車、訂單有變：還能買幾個要跟著變
  let last = session.get();
  const off = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (adding || !el.isConnected || (s.cart === prev.cart && s.orders === prev.orders)) return;
    cartBtn.sync();
    for (const v of variants) picks.set(v.id, Math.min(picks.get(v.id), Math.min(roomOf(v), totalRoom())));
    paintVariants(); paintStepper(); paintCost(); syncCta();
  });
  el.onDestroy = () => { off(); clearTimeout(flipTimer); };
  return el;
}
