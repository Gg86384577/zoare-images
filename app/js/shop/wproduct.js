// 客人版 — 女裝商品頁
// 由上到下：直式大照片 → 徽章與交期 → 品名 → 價格（VIP 比價；沒標價的寫「私訊報價」）
//          → 選顏色和尺寸（可以加好幾種組合）→ 每款 2 件起的進度 → 商品資料 → 其他款式
// 最下面貼著：小計和唯一的主要按鈕「加入（N 件）」；還沒滿 2 件時不能按，並寫還差幾件。
// 私訊報價的款式：按鈕換成「用 LINE 問報價」，打開面板複製官方 LINE ID 和寫好的詢問內容。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, glint } from "../core/motion.js";
import { getItem, listItems } from "../data/catalog.js";
import { session, liveTier, cartAdd, cartStyleQty } from "../data/session.js";
import { priceOf, vipSave, badgeOf, leadText, stockNote, WOMEN_MIN } from "../data/rules.js";
import { Badge, MiniCard, QtyStepper, SectionHead } from "./parts.js";
import { Gallery, MissingScreen } from "./product.js";
import { CartButton, addWithFx, openLineSheet } from "./home.js";

const sizeName = (s) => (s === "F" ? "F（單一尺寸）" : s);

export default function WProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "women") return MissingScreen("這個款式可能已經下架了。");

  const tier = liveTier();                           // 女裝用你自己現在的等級算（會員方案是跟批發的單一起結，送出後這裡才會變）
  const price = item.quote ? 0 : priceOf(item, tier);
  const save = item.quote ? 0 : vipSave(item);
  const colors = item.colors?.length ? item.colors : ["單一顏色"];
  const sizes = item.sizes?.length ? item.sizes : ["F"];
  let color = colors.length === 1 ? colors[0] : "";
  let size = sizes.length === 1 ? sizes[0] : "";
  const picks = new Map();                           // 「顏色・尺寸」→ 件數
  const count = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const need = () => Math.max(0, WOMEN_MIN - count() - (item.quote ? 0 : cartStyleQty(item.id)));

  const gallery = Gallery(item, { tall: true });
  const cartBtn = CartButton();

  /* ---- 選顏色和尺寸 ---- */
  let colorHost, sizeHost, addOne;
  const pickedHost = html`<div class="card wp-picks" hidden></div>`;
  const ruleHost = html`<div></div>`;
  const chipRow = (list, now, onPick, label) => list.map((x) => html`<button class="chip ${now === x ? "is-on" : ""}" type="button" aria-pressed=${String(now === x)} @click=${() => onPick(x)}>${label(x)}</button>`);
  function paintChoices() {
    colorHost.replaceChildren(...chipRow(colors, color, (x) => { color = x; paintChoices(); sync(); }, (x) => x));
    sizeHost.replaceChildren(...chipRow(sizes, size, (x) => { size = x; paintChoices(); sync(); }, sizeName));
    const ready = color && size;
    addOne.disabled = !ready;
    addOne.replaceChildren(icon("plus"), ready ? `加 1 件：${color}・${size}` : !color && !size ? "先選顏色和尺寸" : !color ? "還要選顏色" : "還要選尺寸");
  }
  function addCombo() {
    if (!color || !size) return;
    const key = `${color}・${size}`;
    picks.set(key, (picks.get(key) || 0) + 1);
    paintPicked(key);
    sync();
  }
  function paintPicked(bumpKey) {
    pickedHost.hidden = !picks.size;
    pickedHost.replaceChildren(...[...picks].map(([key, qty]) => {
      return html`<div class="wp-pick ${key === bumpKey ? "fx-pop" : ""}">
        <span class="t-name t-strong grow clamp-1">${key}</span>
        ${QtyStepper({ item, value: qty, min: 0, onChange: (n) => { if (n) picks.set(key, n); else { picks.delete(key); paintPicked(); } sync(); } })}
      </div>`;
    }));
  }
  function paintRule() {
    const have = item.quote ? 0 : cartStyleQty(item.id);
    const n = count();
    const left = need();
    const ok = left <= 0 && (n > 0 || have > 0);
    const text = have >= WOMEN_MIN && !n ? `購物車裡這款已經有 ${have} 件，這次加幾件都可以。`
      : ok ? `這款共 ${n + have} 件，${item.quote ? "可以問報價了" : "可以加入了"}。`
      : `這款已選 ${n + have} 件，還差 ${left} 件。`;
    ruleHost.replaceChildren(html`<div class="notice ${ok ? "notice-ok" : "notice-need"}">
      ${icon(ok ? "check" : "info")}
      <div class="col g2 grow">
        <span><b>每款 ${WOMEN_MIN} 件起</b>，同一款可以混顏色、混尺寸。${text}</span>
        <span class="progress ${ok ? "is-ok" : "is-need"} wp-bar" role="progressbar" aria-valuemin="0" aria-valuemax=${WOMEN_MIN} aria-valuenow=${Math.min(WOMEN_MIN, n + have)} aria-label="離每款 2 件還差多少"><i style=${`width:${Math.min(100, Math.max(4, ((n + have) / WOMEN_MIN) * 100))}%`}></i></span>
      </div>
    </div>`);
  }

  /* ---- 貼底 ---- */
  let subEl, noteEl, addBtn;
  let shownSub = 0;
  const cta = item.quote
    ? html`<div class="pd-cta">
        <span class="t-micro t-2 t-center" ref=${(x) => { noteEl = x; }}></span>
        <div class="row"><button class="btn btn-line btn-lg" type="button" @click=${ask}>${icon("chat")}用 LINE 問報價</button></div>
      </div>`
    : html`<div class="pd-cta">
        <div class="row between g3">
          <span class="row g2"><span class="t-micro t-2">小計</span><span class="t-price" ref=${(x) => { subEl = x; }}></span></span>
          <span class="t-micro clamp-1" ref=${(x) => { noteEl = x; }}></span>
        </div>
        <div class="row"><button class="btn btn-primary btn-lg" type="button" ref=${(x) => { addBtn = x; }} @click=${add}></button></div>
      </div>`;
  function sync() {
    const n = count();
    const left = need();
    paintRule();
    const hint = color && size ? "按上面的「加 1 件」，把這個組合加進來" : "先選顏色和尺寸";
    if (item.quote) { noteEl.textContent = n ? `會幫你把選的 ${n} 件寫進詢問內容` : `${hint}，報價會比較快`; return; }
    countUp(subEl, n * price, { from: shownSub, ms: 320, fmt: nt });
    shownSub = n * price;
    addBtn.disabled = !n || left > 0;
    noteEl.textContent = !n ? hint : left > 0 ? `還差 ${left} 件（每款 ${WOMEN_MIN} 件起）` : `${n} 件 × ${nt(price)}`;
    noteEl.className = `t-micro clamp-1 ${n && left > 0 ? "t-need t-strong" : "t-2"}`;
    addBtn.replaceChildren(icon("bag"), n ? `加入（${n} 件）` : "加入");
  }
  function add() {
    const n = count();
    if (!n || need() > 0) return;
    addWithFx(gallery.img, cartBtn, () => {
      for (const [variant, qty] of picks) cartAdd(item.id, qty, { variant });
      return `已加入 ${n} 件`;
    });
    glint(addBtn);
    picks.clear();
    paintPicked();
    sync();
  }
  function ask() {
    const lines = [...picks].map(([key, qty]) => `${key} × ${qty} 件`);
    openLineSheet({
      title: "用 LINE 問報價",
      lead: "這款還沒標價。加我們 LINE、把下面這段話貼過去，我們會回你價格，確認後再下單。",
      message: [`想問女裝報價：${item.name}`, ...(lines.length ? lines : ["顏色／尺寸／件數："]), `（每款 ${WOMEN_MIN} 件起）`].join("\n"),
    });
  }

  const badge = badgeOf(item);
  const more = listItems({ line: "women", sort: "new" }).filter((x) => x.id !== item.id).slice(0, 10);

  const el = Screen({
    back: true,
    className: "sb sb-wproduct sb-cta2",
    right: cartBtn,
    cta,
    body: html`
      <div class="pd-top wp-top">${gallery}</div>

      <div class="section section-tight pd-head fx-rise" style="--i:1">
        <div class="row g2 wrap">${Badge(item)}<span class="badge badge-mute">每款 ${WOMEN_MIN} 件起</span></div>
        <h2 class="t-heading">${item.name}</h2>
        <p class="row g2 top t-caption t-2">${icon("truck", "ic-sm")}<span><b class="t-strong pd-lead">${leadText(item)}</b>。${stockNote(item)}。</span></p>
      </div>

      <div class="section section-tight fx-rise" style="--i:2">
        ${item.quote ? html`
          <div class="row g2 wrap pd-price"><span class="t-price-xl t-action">私訊報價</span></div>
          <p class="t-caption t-2">這款還沒標價。選好想要的顏色、尺寸，用 LINE 問我們，報價後再下單。</p>` : html`
          <div class="row g2 wrap pd-price">
            <span class="t-price-xl">${nt(price)}</span><span class="t-caption t-2">／件</span>
            ${tier === "vip" && save ? html`<s class="t-caption t-2 num">${nt(priceOf(item, "none"))}</s>` : null}
            <span class="tag ${tier === "vip" && save ? "tag-vip" : ""}">${tier === "vip" && save ? "VIP 價" : "一般價"}</span>
          </div>
          ${tier !== "vip" && save ? html`<button class="pd-vip press" type="button" @click=${() => nav.push("member")}>
            <span class="tag tag-vip">VIP</span>
            <span class="t-caption grow"><b class="num">${nt(priceOf(item, "vip"))}</b>・每件再省 <b class="num">${nt(save)}</b></span>
            <span class="row g1 t-caption t-strong t-action nowrap">看 VIP${icon("chev-r", "ic-xs")}</span>
          </button>` : null}
          ${tier === "vip" && save ? html`<span class="row g1 t-caption t-strong t-ok">${icon("check", "ic-xs")}已經用 VIP 價，每件省 ${nt(save)}</span>` : null}
          ${item.retail ? html`<span class="row g2 t-caption t-2 pd-retail">${icon("coin", "ic-sm")}<span>建議售價 <b class="num">${nt(item.retail)}</b>，照這個價賣，一件賺 <b class="num">${nt(item.retail - price)}</b></span></span>` : null}`}
      </div>

      <div class="section fx-rise" style="--i:3">
        ${SectionHead("選顏色和尺寸", { sub: "一次加一種，可以加好幾種" })}
        <div class="card card-pad col g4">
          <div class="col g2"><span class="t-caption t-2" id="wp-color">顏色</span><div class="chips" role="group" aria-labelledby="wp-color" ref=${(x) => { colorHost = x; }}></div></div>
          <div class="col g2"><span class="t-caption t-2" id="wp-size">尺寸</span><div class="chips" role="group" aria-labelledby="wp-size" ref=${(x) => { sizeHost = x; }}></div></div>
          <button class="btn btn-soft btn-block" type="button" ref=${(x) => { addOne = x; }} @click=${addCombo}></button>
        </div>
        ${pickedHost}
        ${ruleHost}
      </div>

      <div class="section fx-rise" style="--i:4">
        ${SectionHead("商品資料")}
        <div class="card card-pad col g3 pd-spec">
          <div class="kv"><span class="t-caption t-2">從哪裡出貨</span><span class="t-caption t-strong">${badge.text}（不是台灣現貨）</span></div>
          <div class="kv"><span class="t-caption t-2">多久會到</span><span class="t-caption t-strong">${leadText(item)}</span></div>
          <div class="kv top"><span class="t-caption t-2 nowrap">顏色</span><span class="t-caption t-strong">${colors.join("、")}</span></div>
          <div class="kv top"><span class="t-caption t-2 nowrap">尺寸</span><span class="t-caption t-strong">${sizes.map(sizeName).join("、")}</span></div>
          <div class="kv"><span class="t-caption t-2">取貨</span><span class="t-caption t-strong">7-11 賣貨便，到店取貨</span></div>
          ${item.spec ? html`<div class="kv pd-kv-long"><span class="t-caption t-2">規格</span><span class="t-caption t-strong">${item.spec}</span></div>` : null}
        </div>
      </div>

      ${more.length ? html`<div class="section fx-rise" style="--i:5">
        ${SectionHead("其他款式", { more: "看全部", onMore: () => nav.tab("browse", { cat: "" }) })}
        <div class="hscroll hs-room">${more.map((x) => MiniCard(x, { tier }))}</div>
      </div>` : null}`,
  });

  paintChoices(); paintPicked(); sync();

  // 會員等級變了價格要重畫；購物車變了「還差幾件」要跟著變
  let last = session.get();
  const off = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (!el.isConnected) return;
    if (s.user.tier !== prev.user.tier) { nav.refresh(); return; }
    if (s.cart !== prev.cart) { cartBtn.sync(); sync(); }
  });
  el.onDestroy = off;
  return el;
}
