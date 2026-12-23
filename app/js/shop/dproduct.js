// 客人版 — 代購商品頁
// 第一頁：滿版的商品大圖 → 結單（或開放）的翻頁鐘 → 品名 → 超大的價格 → 規格表（交期、結單、每人限幾個、取貨）
// 往下：這款怎麼買（幫我買｜我自己買）→ 選款式和數量（每人限幾個、還能買幾個）→ 要付多少（照付錢的先後一張一張排）→ 接下來會怎樣（四站）→ 其他代購
// 最下面貼著：現在先付多少、唯一的主要按鈕「加入代購（N 件）」。還沒開放或已結單時按鈕不能按，並寫原因。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdhm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, glint, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { getItem, listItems } from "../data/catalog.js";
import { session, cartAdd, cartQty } from "../data/session.js";
import { ORIGIN, DG_MAX, badgeOf, dgCost, dgState, dgRules, shipFee, leadText, stockNote } from "../data/rules.js";
import { hasCut, pageOf } from "../core/shot.js";
import { Yen, No, Stamp } from "../core/print.js";
import { MiniCard, QtyStepper, SectionHead, FoldCorner, titleParts } from "./parts.js";
import { Gallery, MissingScreen, ClockRow, SpecTable, AskSize, titleSize } from "./product.js";
import { SizeBlock } from "../core/sizes.js";
import { sizeOf, sizeText, specRows } from "../data/size.js";
import { CartButton, addWithFx, Steps, dgLeft, dgLimitText } from "./home.js";

/** 這款能不能用這種買法。商品設定的那一種一定可以；另一種要看條件 */
function modeOpen(item, mode) {
  const dg = item.dg;
  if (mode === dg.mode) return true;
  if (dg.only) return false;                                              // 老闆在後台指定了買法
  if (mode === "self") return dg.variants.every((v) => v.official);     // 有官網價，才有辦法自己下單
  return !dg.variants.some((v) => v.limit);                               // 官方每人限購的，我們沒辦法替每個人買
}

export default function DProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "daigou" || !item.dg?.variants?.length) return MissingScreen("這個代購可能已經結束了。");

  const dg = item.dg;
  const where = ORIGIN[item.origin] || "日本";
  const state = dgState(item);                       // soon 還沒開放｜open 可以下單｜closed 已結單
  const open = state === "open";
  const variants = dg.variants;
  const multi = variants.length > 1;
  let mode = dg.mode;                                // buy 幫我買｜self 我自己買
  const picks = new Map(variants.map((v) => [v.id, 0]));   // 每個款式選了幾個

  const inCart = (v) => cartQty(item.id, { variant: v.id });
  /** 這個款式還能再加幾個（每人限量 − 買過的 − 購物車裡的）；沒限購的，一次最多 DG_MAX 個 */
  const roomOf = (v) => Math.max(0, Math.min(DG_MAX, dgLeft(item, v.id) ?? DG_MAX) - inCart(v));
  /** 整個商品還能再加幾個（有「每人最多幾個」時） */
  const totalRoom = () => { const left = dgLeft(item); return left == null ? Infinity : Math.max(0, left - variants.reduce((n, v) => n + inCart(v), 0)); };
  const total = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const resetPicks = () => { for (const v of variants) picks.set(v.id, !multi && open && Math.min(roomOf(v), totalRoom()) > 0 ? 1 : 0); };
  resetPicks();

  const gallery = Gallery(item);
  const cartBtn = CartButton();
  const srcs = [...new Set([item.img, ...(item.imgs || [])])];
  const size = sizeOf(item), specs = specRows(item).filter(([k]) => k !== "尺寸");

  /* ---- 這款怎麼買 ---- */
  const MODES = [
    { id: "buy", name: "幫我買", text: "我們替你下單、搶購。現在付商品款（已含代買），沒買到全額退。" },
    { id: "self", name: "我自己買", text: `你自己在官網下單，這裡只付代購費；我們給購買教學和${where}收件地址。` },
  ];
  const modeHost = html`<section class="section pd-page pg-paper"></section>`;
  function paintMode() {
    if (MODES.some((m) => !modeOpen(item, m.id))) {
      const m = MODES.find((x) => x.id === dg.mode);
      modeHost.replaceChildren(html`${SectionHead(m.name, { big: true })}<p class="t-body">${m.text}</p>${dg.note ? html`<p class="t-name">${dg.note}</p>` : null}`);
      return;
    }
    modeHost.replaceChildren(html`
      ${SectionHead("這款怎麼買", { big: true })}
      <div class="choices choices-2" role="group" aria-label="這款怎麼買">
        ${MODES.map((m) => html`<button class="choice ${mode === m.id ? "is-on" : ""}" type="button" aria-pressed=${String(mode === m.id)} @click=${() => pickMode(m.id)}>
          <span class="t-title">${m.name}</span>
          <span class="t-caption">${m.text}</span>
        </button>`)}
      </div>
      ${dg.note ? html`<p class="t-name">${dg.note}</p>` : null}`);
  }
  function pickMode(id) {
    if (mode === id) return;
    mode = id;
    paintMode(); paintPrice(); paintCost(); paintSteps(); syncCta();
  }

  /* ---- 選款式和數量 ---- */
  const variantHost = html`<div class="dp-vars"></div>`;
  function paintVariants() {
    const limitAll = dgLimitText(item);
    variantHost.replaceChildren(...variants.map((v) => {
      const room = Math.min(roomOf(v), totalRoom() + picks.get(v.id));
      const have = inCart(v);
      const left = roomOf(v);
      const note = v.limit
        ? (left <= 0 ? (have ? `每人限 ${v.limit} 個・已經選滿` : `每人限 ${v.limit} 個・你買過了`) : left < v.limit ? `每人限 ${v.limit} 個・還能買 ${left} 個` : `每人限 ${v.limit} 個`)
        : have ? (left <= 0 ? `一次最多 ${DG_MAX} 個・購物車裡放滿了` : `購物車裡已經有 ${have} 個`) : limitAll || `不限購・一次最多 ${DG_MAX} 個`;
      let stepper = null;
      if (multi && open && room > 0) stepper = QtyStepper({ item, value: picks.get(v.id), min: 0, max: roomOf(v), onChange: (n) => setPick(v, n, stepper) });
      const at = v.img ? srcs.indexOf(v.img) : -1;
      return html`<div class="dp-var">
        ${v.img
          ? html`<button class="dp-var-pic press" type="button" aria-label=${`看「${v.name}」的照片`} @click=${() => { gallery.show(at); el.scrollEl.scrollTo({ top: 0, behavior: "smooth" }); }}><img src=${v.img} alt="" loading="lazy" /></button>`
          : html`<span class="dp-var-n" aria-hidden="true">${v.name.slice(0, 1)}</span>`}
        <span class="col g1 grow"><b class="t-name clamp-2">${v.name}</b><span class="t-micro ${v.limit && roomOf(v) <= 0 ? "t-strong" : ""}">${note}</span></span>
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
  const costHost = html`<section class="section pd-page pg-paper"></section>`;
  const sums = () => variants.reduce((acc, v) => {
    const c = dgCost(item, v.id, mode, picks.get(v.id));
    return { now: acc.now + c.total, official: acc.official + c.official };
  }, { now: 0, official: 0 });
  function paintCost() {
    const n = total();
    const one = dgCost(item, variants[0].id, mode, 1);
    const sum = sums();
    const perKg = shipFee({ kind: "intl", kg: 5 }) / 5;
    const money = (n, about) => html`<b class="fat">${about ? "約 " : ""}${nt(n)}</b>`;
    costHost.replaceChildren(html`
      ${SectionHead("要付多少", { big: true, sub: mode === "self" ? "分三筆，這裡只收第一筆" : "分兩筆，這裡先收第一筆" })}
      <div class="dp-parts">
        <div class="dp-part pg-lemon">${No(1)}<h3>現在付</h3>${n || !open ? money(n ? sum.now : mode === "self" ? one.fee : one.goods) : html`<b class="t-strong">先選款式</b>`}
          <p class="is-wide">${mode === "self" ? "代購費" : "商品款，已含代買"}，${n ? `${n} 個 × ${nt(mode === "self" ? one.fee : one.goods)}` : `每個 ${nt(mode === "self" ? one.fee : one.goods)}`}</p></div>
        ${mode === "self" ? html`<div class="dp-part pg-pink">${No(2)}<h3>你自己在官網付</h3>${one.official ? money(n ? sum.official : one.official, true) : html`<b class="t-strong">看官網</b>`}
          <p class="is-wide">商品款，在官網用信用卡付，金額以官網為準</p></div>` : null}
        <div class="dp-part pg-sky">${No(mode === "self" ? 3 : 2)}<h3>到貨秤重後付</h3><b class="t-strong">秤重後通知</b>
          <p class="is-wide">${where}寄回台灣，約每公斤 ${nt(perKg)}；加上台灣 7-11 賣貨便 ${nt(shipFee({ kind: "dom" }))}</p></div>
      </div>
      <p class="t-caption">未滿 1 公斤算 1 公斤。整批不到 5 公斤，每公斤多 ${nt(shipFee({ kind: "intl", kg: 1 }) - perKg)}，例如 1 公斤是 ${nt(shipFee({ kind: "intl", kg: 1 }))}。</p>`);
  }

  /* ---- 接下來會怎樣 ---- */
  const stepsHost = html`<div></div>`;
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
    <div class="pd-sum">
      <span class="clamp-1" ref=${(x) => { noteEl = x; }}></span>
      <span class="nowrap">${open ? "現在先付" : "每個"}<b class="fat" ref=${(x) => { sumEl = x; }}></b></span>
    </div>
    <div class="pd-act">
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
      if (item.quote) sumEl.textContent = "還沒公布";
      noteEl.textContent = item.quote ? "價格公布後開放下單" : state === "soon" ? `${mdhm(dg.openAt)} 開放下單` : "這一批已經結單";
      addBtn.textContent = state === "soon" ? "還沒開放" : "已結單";
      return;
    }
    const sum = sums().now;
    countUp(sumEl, sum, { from: shownSum, ms: 320, fmt: nt });
    shownSum = sum;
    const full = variants.every((v) => Math.min(roomOf(v), totalRoom()) <= 0);
    const have = multi ? 0 : inCart(variants[0]);
    noteEl.textContent = n ? (have ? `購物車裡已經有 ${have} 個` : "運費到貨秤重後另外補") : full ? (variants.some((v) => inCart(v) >= DG_MAX) ? "購物車裡放滿了" : "你已經買到上限了") : "先選款式和數量";
    addBtn.textContent = n ? `加入代購（${n} 件）` : "加入代購";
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

  const badge = badgeOf(item), pg = pageOf(item), { t, rest } = titleParts(item);
  /* ---- 價格：這裡要先付的那一筆，一個多少 ---- */
  const priceHost = html`<div class="pd-pricebox"></div>`;
  function paintPrice() {
    if (item.quote) { priceHost.replaceChildren(html`<p class="pd-ask">價格還沒公布</p>`); return; }
    const one = dgCost(item, variants[0].id, mode, 1);
    priceHost.replaceChildren(html`${Yen(one.total, { size: one.total > 999 ? 88 : 128, tag: "每個" })}<span class="sticker pd-vip">${mode === "self" ? html`只收<b>代購費</b>商品你在官網買` : html`商品款<b>含代買</b>沒買到全退`}</span>`);
  }

  const el = Screen({
    title: item.name,
    mast: "own",
    pg,
    back: true,
    className: "sb sb-dproduct",
    right: html`${cartBtn}${FoldCorner(item)}`,
    cta,
    body: html`
      <section class=${`pd-first pg-${pg} grain has-gutter`}>
        <div class="pd-stage">${gallery}${state === "closed" ? html`<span class="pd-over">${Stamp("已結單", { size: "lg", tilt: -9 })}</span>` : null}</div>
        <div class="pd-head">
          ${open && dg.closeAt ? ClockRow(dg.closeAt) : state === "soon" && dg.openAt ? ClockRow(dg.openAt, "開放") : null}
          <h1 class="pd-t" data-title style=${`--t:${titleSize(t)}px`}>${t}</h1>
          <p class="pd-by"><button type="button" @click=${() => nav.tab("browse", { q: item.series })}>${item.series}</button>${rest.map((x) => html`<span>${x}</span>`)}<span>${state === "soon" ? "還沒開放" : state === "closed" ? "已結單" : "開放中"}</span></p>
          ${priceHost}
          ${SpecTable([
            [badge.text, html`<b>${leadText(item)}</b><br>${stockNote(item)}`],
            ["開放", item.quote ? "價格公布後開放下單，現在可以先看款式" : state === "soon" ? html`<b>${mdhm(dg.openAt)}</b>，現在可以先看款式和費用` : ""],
            ["結單", state === "closed" ? "這一批已經結單了" : dg.closeAt ? html`<b>${mdhm(dg.closeAt)}</b>，結單前都可以下單` : "買完為止，沒有寫結單時間"],
            ["出貨時間", item.shipText ? html`<b>${item.shipText}以後</b>從${where}出貨，再約 1–2 週到台灣` : ""],
            ["限購", limitText],
            ["尺寸", size ? sizeText(size) : specs.some(([k]) => k === "容量") ? "" : AskSize(item, { who: "官方", lead: "這款官方還沒公布尺寸，以實際商品為準。想知道大概多大，用 LINE 問我們，話已經幫你寫好，我們問到再回你。" })],
            ...(size ? [] : specs),
            ["取貨", "7-11 賣貨便，到店取貨"],
          ])}
          ${state === "closed" ? html`<button class="btn btn-ghost dp-back" type="button" @click=${() => nav.pop()}>看其他開放中的代購</button>` : null}
        </div>
      </section>

      ${size ? html`<section class="section pd-page pd-size pg-lemon grain">
        ${SectionHead("尺寸規格", { big: true, sub: "放在方格紙上比給你看" })}
        ${SizeBlock(item, { bleed: true })}
      </section>` : null}

      ${modeHost}

      ${multi ? html`<section class="section pd-page pg-pink grain">
        ${SectionHead("選款式和數量", { big: true, sub: variants[0].img ? "點小圖可以看那一款的照片" : "" })}
        ${variantHost}
      </section>` : null}

      ${item.quote ? null : costHost}

      <section class="section pd-page pg-lemon grain">
        ${SectionHead("接下來會怎樣", { big: true })}
        ${stepsHost}
      </section>

      ${dg.rules?.length ? html`<section class="section pd-page pg-paper">
        ${SectionHead("注意事項", { big: true })}
        <ul class="pd-rules">${dgRules(item).map((t) => html`<li>${t}</li>`)}</ul>
      </section>` : null}

      ${others.length ? html`<section class="section pd-page pg-sky grain">
        ${SectionHead("其他代購", { big: true })}
        <div class="hscroll">${others.map((x) => MiniCard(x))}</div>
      </section>` : null}`,
  });

  paintMode(); paintPrice(); paintVariants(); paintCost(); paintSteps(); paintStepper(); syncCta();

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
