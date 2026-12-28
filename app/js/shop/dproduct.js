// 客人版 — 代購商品頁
// 第一頁：滿版的商品大圖 → 結單（或開放）的翻頁鐘 → 品名 → 超大的價格 → 規格表（交期、結單、每人限幾個、取貨）
// 往下：這款怎麼買（幫我買｜我自己買）→ 選款式和數量（每人限幾個、還能買幾個）→ 要付多少（照付錢的先後一張一張排）→ 接下來會怎樣（四站）→ 其他代購
// 最下面貼著：現在先付多少、唯一的主要按鈕「加入代購（N 件）」。還沒開放或已結單時按鈕不能按，並寫原因。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdhmTw } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, glint, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { getItem, listItems } from "../data/catalog.js";
import { session, cartAdd, cartQty } from "../data/session.js";
import { ORIGIN, DG_MAX, badgeOf, dgCost, dgState, dgRules, dgLimitText, dgLimitRow, shipFee, leadText, stockNote } from "../data/rules.js";
import { Yen, No, Stamp } from "../core/print.js";
import { QtyStepper, SectionHead, SaveButton, titleParts, leadTo } from "./parts.js";
import { Mini } from "./cards.js";
import { paintZone } from "./topbar.js";
import { ShareButton } from "./share.js";
import { Gallery, MissingScreen, ClockRow, SpecTable, AskSize, titleSize } from "./product.js";
import { SizeBlock } from "../core/sizes.js";
import { noBroken } from "../core/shot.js";
import { sizeOf, sizeText, specRows } from "../data/size.js";
import { CartButton, addWithFx, Steps, dgLeft } from "./home.js";

/** 這款能不能用這種買法。商品設定的那一種一定可以；另一種要看條件 */
export function modeOpen(item, mode) {
  const dg = item.dg;
  if (mode === dg.mode) return true;
  if (dg.only) return false;                                              // 老闆在後台指定了買法
  if (mode === "self") return dg.variants.every((v) => v.official);     // 有官網價，才有辦法自己下單
  return !dg.variants.some((v) => v.limit);                               // 官方每人限購的，我們沒辦法替每個人買
}

/** 從哪裡寄：日本、韓國… */
export const whereOf = (item) => ORIGIN[item.origin] || "日本";
export const modesOf = (item) => [
  { id: "buy", name: "幫我買", text: "我們替你下單、搶購。現在付商品款（已含代買），沒買到全額退。" },
  { id: "self", name: "我自己買", text: `你自己在官網下單，這裡只付代購費；我們給購買教學和${whereOf(item)}收件地址。` },
];
const inCartOf = (item, v) => cartQty(item.id, { variant: v.id });
/** 這個款式還能再加幾個（每人限量 − 買過的 − 購物車裡的）；沒限購的，一次最多 DG_MAX 個 */
export const roomOf = (item, v) => Math.max(0, Math.min(DG_MAX, dgLeft(item, v.id) ?? DG_MAX) - inCartOf(item, v));
/** 整個商品還能再加幾個（有「每人最多幾個」時） */
export const totalRoomOf = (item) => { const left = dgLeft(item); return left == null ? Infinity : Math.max(0, left - item.dg.variants.reduce((n, v) => n + inCartOf(item, v), 0)); };
/** 一個款式下面那句：每人限幾個、還能買幾個、購物車裡有幾個；tag＝不能選數量的時候寫什麼 */
export function variantSay(item, v) {
  const have = inCartOf(item, v), left = roomOf(item, v), state = dgState(item);
  const note = v.limit
    ? (left <= 0 ? (have ? `每人限 ${v.limit} 個・已經選滿` : `每人限 ${v.limit} 個・你買過了`) : left < v.limit ? `每人限 ${v.limit} 個・還能買 ${left} 個` : `每人限 ${v.limit} 個`)
    : have ? (left <= 0 ? `一次最多 ${DG_MAX} 個・購物車裡放滿了` : `購物車裡已經有 ${have} 個`) : (item.dg.totalLimit && dgLimitText(item)) || `不限購・一次最多 ${DG_MAX} 個`;
  return { note, have, full: !!v.limit && left <= 0, tag: state === "soon" ? "還沒開放" : state === "closed" ? "已結單" : have ? "已在購物車" : "買滿了" };
}
/** 要付多少，照付錢的先後一筆一筆排。picked＝每個款式選了幾個（Map）。n 選了幾個、now 現在要付多少；parts 的 n 是金額，沒有金額就看 word */
export function costOf(item, mode, picked) {
  const vs = item.dg.variants, self = mode === "self", open = dgState(item) === "open", n = [...picked.values()].reduce((a, b) => a + b, 0), one = dgCost(item, vs[0].id, mode, 1), each = self ? one.fee : one.goods;
  const sum = vs.reduce((acc, v) => { const c = dgCost(item, v.id, mode, picked.get(v.id) || 0); return { now: acc.now + c.total, official: acc.official + c.official }; }, { now: 0, official: 0 });
  const kg1 = shipFee({ kind: "intl", kg: 1 }), perKg = shipFee({ kind: "intl", kg: 5 }) / 5;
  return {
    n, now: sum.now, sub: self ? "分三筆，這裡只收第一筆" : "分兩筆，這裡先收第一筆",
    parts: [
      { title: "現在付", n: n ? sum.now : open ? null : each, word: "先選款式", text: `${self ? "代購費" : "商品款，已含代買"}，${n ? `${n} 個 × ${nt(each)}` : `每個 ${nt(each)}`}`, main: true },
      self ? { title: "你自己在官網付", n: one.official ? (n ? sum.official : one.official) : null, about: true, word: "看官網", text: "商品款，在官網用信用卡付，金額以官網為準" } : null,
      { title: "到貨秤重後付", n: null, word: "秤重後通知", text: `${whereOf(item)}寄回台灣，約每公斤 ${nt(perKg)}；加上台灣 7-11 賣貨便 ${nt(shipFee({ kind: "dom" }))}` },
    ].filter(Boolean),
    note: `未滿 1 公斤算 1 公斤。整批不到 5 公斤，每公斤多 ${nt(kg1 - perKg)}，例如 1 公斤是 ${nt(kg1)}。`,
  };
}
/** 接下來四站 */
export const dgSteps = (mode) => (mode === "self"
  ? [{ icon: "coin", label: "付代購費", note: "現在付" }, { icon: "globe", label: "你在官網買", note: "照教學下單" }, { icon: "scale", label: "到台灣秤重", note: "再補運費" }, { icon: "box", label: "7-11 取貨", note: "賣貨便" }]
  : [{ icon: "coin", label: "付商品款", note: "現在付" }, { icon: "bag", label: "我們去買", note: "沒買到全退" }, { icon: "scale", label: "到台灣秤重", note: "再補運費" }, { icon: "box", label: "7-11 取貨", note: "賣貨便" }]);
/** 最下面那一條：sum 金額（null＝價格還沒公布）、note 左邊的小字、label 按鈕上的字、ok 可以加入了、go 還沒選（按了帶他去選） */
export function dgCta(item, mode, picked) {
  const vs = item.dg.variants, state = dgState(item), { n, now } = costOf(item, mode, picked);
  if (state !== "open") return { ok: false, n, sum: item.quote ? null : dgCost(item, vs[0].id, mode, 1).total, note: item.quote ? "價格公布後開放下單" : state === "soon" ? `${mdhmTw(item.dg.openAt)} 開放下單` : "這一批已經結單", label: state === "soon" ? "還沒開放" : "已結單" };
  const all = totalRoomOf(item), full = vs.every((v) => Math.min(roomOf(item, v), all) <= 0), have = vs.length > 1 ? 0 : inCartOf(item, vs[0]);
  const note = n && have ? `購物車裡已經有 ${have} 個` : n || !full ? "運費到貨後再補" : vs.some((v) => inCartOf(item, v) >= DG_MAX) ? "購物車裡放滿了" : "你已經買到上限了";
  return { ok: n > 0, go: !n && !full, n, sum: now, note, label: n ? `加入代購（${n} 件）` : full ? "不能再加了" : "先選款式和數量" };
}
/** 價格下面兩行小字 */
export const dgPriceSay = (mode) => (mode === "self" ? ["這是代購費", "商品款在官網付"] : ["商品款，含代買", "沒買到全退"]);
export const stateName = (state) => (state === "soon" ? "還沒開放" : state === "closed" ? "已結單" : "開放中");
/** 規格表前面幾列：[這一列叫什麼, 粗體的開頭, 後面的字, 要不要換行] */
export function dgRows(item) {
  const dg = item.dg, state = dgState(item);
  return [
    [badgeOf(item).text, leadText(item), stockNote(item), true],
    item.quote ? ["開放", "", "價格公布後開放下單，現在可以先看款式"] : state === "soon" ? ["開放", mdhmTw(dg.openAt), "，現在可以先看款式和費用"] : null,
    state === "closed" ? ["結單", "", "這一批已經結單了"] : dg.closeAt ? ["結單", mdhmTw(dg.closeAt), "，結單前都可以下單"] : ["結單", "", "買完為止，沒有寫結單時間"],
    item.shipText ? ["出貨時間", `${item.shipText}以後`, `從${whereOf(item)}出貨，再約 1–2 週到台灣`] : null,
    ["限購", "", dgLimitRow(item)],
  ].filter((x) => x && (x[1] || x[2]));
}
export const DG_ASK = "這款官方還沒公布尺寸，以實際商品為準。想知道大概多大，用 LINE 問我們，話已經幫你寫好，我們問到再回你。";

export default function DProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "daigou" || !item.dg?.variants?.length) return MissingScreen("這個代購可能已經結束了。");

  const dg = item.dg;
  const state = dgState(item);                       // soon 還沒開放｜open 可以下單｜closed 已結單
  const open = state === "open";
  const variants = dg.variants;
  const multi = variants.length > 1;
  let mode = dg.mode;                                // buy 幫我買｜self 我自己買
  const picks = new Map(variants.map((v) => [v.id, 0]));   // 每個款式選了幾個

  const room = (v) => roomOf(item, v), totalRoom = () => totalRoomOf(item);
  const total = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const resetPicks = () => { for (const v of variants) picks.set(v.id, !multi && open && Math.min(room(v), totalRoom()) > 0 ? 1 : 0); };
  resetPicks();

  const gallery = Gallery(item);
  const cartBtn = CartButton();
  const srcs = [...new Set([item.img, ...(item.imgs || [])])];
  const size = sizeOf(item), specs = specRows(item).filter(([k]) => k !== "尺寸");

  /* ---- 這款怎麼買 ---- */
  const MODES = modesOf(item);
  const modeHost = html`<section class="section pd-page"></section>`;
  function paintMode() {
    if (MODES.some((m) => !modeOpen(item, m.id))) {
      const m = MODES.find((x) => x.id === dg.mode);
      modeHost.replaceChildren(html`${SectionHead(m.name)}<p class="t-body">${m.text}</p>${dg.note ? html`<p class="t-name">${dg.note}</p>` : null}`);
      return;
    }
    modeHost.replaceChildren(html`
      ${SectionHead("這款怎麼買")}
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
  const variantHost = html`<div class="dp-vars"></div>`, pickHead = SectionHead("選款式和數量", { sub: variants[0].img ? "點小圖可以看那一款的照片" : "" });
  function paintVariants() {
    variantHost.replaceChildren(...variants.map((v) => {
      const top = Math.min(room(v), totalRoom() + picks.get(v.id)), say = variantSay(item, v);
      let stepper = null;
      if (multi && open && top > 0) stepper = QtyStepper({ item, value: picks.get(v.id), min: 0, max: room(v), onChange: (n) => setPick(v, n, stepper) });
      const at = v.img ? srcs.indexOf(v.img) : -1;
      return html`<div class="dp-var">
        ${v.img
          ? html`<button class="dp-var-pic press" type="button" aria-label=${`看「${v.name}」的照片`} @click=${() => { gallery.show(at); el.scrollEl.scrollTo({ top: 0, behavior: "smooth" }); }}><img src=${v.img} alt="" loading="lazy" @error=${noBroken({ img: v.img })}></button>`
          : html`<span class="dp-var-n" aria-hidden="true">${v.name.slice(0, 1)}</span>`}
        <span class="col g1 grow"><b class="t-name clamp-2">${v.name}</b><span class="t-micro ${say.full ? "t-strong" : ""}">${say.note}</span></span>
        ${stepper || (multi ? html`<span class="badge ${open && say.have ? "badge-action" : "badge-mute"}">${say.tag}</span>` : null)}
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
  const costHost = html`<section class="section pd-page"></section>`;
  function paintCost() {
    const c = costOf(item, mode, picks);
    costHost.replaceChildren(html`
      ${SectionHead("要付多少", { sub: c.sub })}
      <div class="dp-parts">
        ${c.parts.map((p, i) => html`<div class=${p.main ? "dp-part is-now" : "dp-part"}>${No(i + 1)}<h3>${p.title}</h3>${p.n != null ? html`<b class="fat">${p.about ? "約 " : ""}${nt(p.n)}</b>` : html`<b class="t-strong">${p.word}</b>`}
          <p class="is-wide">${p.text}</p></div>`)}
      </div>
      <p class="t-caption">${c.note}</p>`);
  }

  /* ---- 接下來會怎樣 ---- */
  const stepsHost = html`<div></div>`;
  function paintSteps() {
    stepsHost.replaceChildren(Steps(dgSteps(mode), { flow: true }));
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
    const v = variants[0], top = Math.min(room(v), totalRoom());
    stepHost.replaceChildren(!multi && open && top > 0 ? QtyStepper({ item, value: picks.get(v.id), min: 1, max: top, onChange: (n) => { picks.set(v.id, n); paintCost(); syncCta(); } }) : "");
  }
  function syncCta() {
    const c = dgCta(item, mode, picks);
    addBtn.disabled = !c.ok && !c.go;
    cta.classList.toggle("is-empty", open && !c.n);
    noteEl.textContent = c.note;
    addBtn.textContent = c.label;
    if (!open) { sumEl.textContent = c.sum == null ? "還沒公布" : nt(c.sum); return; }
    countUp(sumEl, c.sum, { from: shownSum, ms: 320, fmt: nt });
    shownSum = c.sum;
  }
  let adding = false;                                // 自己正在加入購物車時，先不要被「購物車變了」打斷
  function add() {
    const n = total();
    if (!open) return;
    if (!n) { leadTo(el, pickHead); return; }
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

  const { t, rest } = titleParts(item);
  /* ---- 價格：這裡要先付的那一筆，一個多少 ---- */
  const priceHost = html`<div class="pd-pricebox"></div>`;
  function paintPrice() {
    if (item.quote) { priceHost.replaceChildren(html`<p class="pd-ask">價格還沒公布</p>`); return; }
    const one = dgCost(item, variants[0].id, mode, 1);
    priceHost.replaceChildren(html`${Yen(one.total, { size: 60, tag: mode === "self" ? "代購費／個" : "／個" })}<span class="pd-vip"><b>${dgPriceSay(mode)[0]}</b><span>${dgPriceSay(mode)[1]}</span></span>`);
  }

  const el = Screen({
    title: item.name,
    mast: "own",
    pg: "zone",
    back: true,
    className: "sb sb-dproduct",
    right: html`${cartBtn}${ShareButton(item)}${SaveButton(item)}`,
    cta,
    body: html`
      <section class="pd-first pg-zone"><div class="pd-stage">${gallery}${state === "closed" ? html`<span class="pd-over">${Stamp("已結單", { size: "lg", tilt: -9 })}</span>` : null}</div></section>
      <section class="section pd-head">
          ${open && dg.closeAt ? ClockRow(dg.closeAt) : state === "soon" && dg.openAt ? ClockRow(dg.openAt, "開放") : null}
          <h1 class="pd-t" data-title style=${`--t:${titleSize(t)}px`}>${t}</h1>
          <p class="pd-by"><button type="button" @click=${() => nav.tab("browse", { q: item.series })}>${item.series}</button>${rest.map((x) => html`<span>${x}</span>`)}<span>${stateName(state)}</span></p>
          ${priceHost}
          ${SpecTable([
            ...dgRows(item).map(([k, b, v, br]) => [k, b ? html`<b>${b}</b>${br ? html`<br>` : null}${v}` : v]),
            ["尺寸", size ? sizeText(size) : specs.some(([k]) => k === "容量") ? "" : AskSize(item, { who: "官方", lead: DG_ASK })],
            ...(size ? [] : specs),
            ["取貨", "7-11 賣貨便，到店取貨"],
          ])}
          ${state === "closed" ? html`<button class="btn btn-ghost dp-back" type="button" @click=${() => nav.pop()}>看其他開放中的代購</button>` : null}
      </section>

      ${size ? html`<section class="section pd-page">
        ${SectionHead("尺寸規格", { sub: "放在方格紙上比給你看" })}
        ${SizeBlock(item)}
      </section>` : null}

      ${modeHost}

      ${multi ? html`<section class="section pd-page">
        ${pickHead}
        ${variantHost}
      </section>` : null}

      ${item.quote ? null : costHost}

      <section class="section pd-page">
        ${SectionHead("接下來會怎樣")}
        ${stepsHost}
      </section>

      ${dg.rules?.length ? html`<section class="section pd-page">
        ${SectionHead("注意事項")}
        <ul class="pd-rules">${dgRules(item).map((t) => html`<li>${t}</li>`)}</ul>
      </section>` : null}

      ${others.length ? html`<section class="section pd-page">
        ${SectionHead("其他代購")}
        <div class="hscroll">${others.map((x) => Mini(x))}</div>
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
    for (const v of variants) picks.set(v.id, Math.min(picks.get(v.id), Math.min(room(v), totalRoom())));
    paintVariants(); paintStepper(); paintCost(); syncCta();
  });
  paintZone(el, "daigou");
  el.onDestroy = () => { off(); clearTimeout(flipTimer); };
  return el;
}
