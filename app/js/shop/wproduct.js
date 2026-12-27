// 客人版 — 女裝商品頁
// 第一頁：直式大照片滿版 → 品名 → 超大的價格＋VIP 圓貼紙（沒標價的寫「私訊報價」）→ 規格表（從哪裡出貨、多久到、顏色、尺寸、取貨）
// 往下：選顏色和尺寸（可以加好幾種組合，每款 2 件起的進度）→ 其他款式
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
import { Yen } from "../core/print.js";
import { SizeChart } from "../core/sizes.js";
import { chartOf, specRows, sizesText } from "../data/size.js";
import { MiniCard, QtyStepper, SectionHead, SaveButton, titleParts } from "./parts.js";
import { ShareButton } from "./share.js";
import { Gallery, MissingScreen, SpecTable, AskSize, titleSize } from "./product.js";
import { CartButton, addWithFx, openLineSheet } from "./home.js";

export const sizeName = (s) => (s === "F" ? "F（單一尺寸）" : s);
export const colorsOf = (item) => (item.colors?.length ? item.colors : ["單一顏色"]);
export const sizesOf = (item) => (item.sizes?.length ? item.sizes : ["F"]);
/** 「每款 2 件起」：n＝這次選了幾件。left 還差幾件、ok 夠了沒、text 那句話 */
export function womenRule(item, n) {
  const have = item.quote ? 0 : cartStyleQty(item.id), left = Math.max(0, WOMEN_MIN - n - have), ok = left <= 0 && (n > 0 || have > 0);
  return { all: n + have, left, ok, text: have >= WOMEN_MIN && !n ? `購物車裡這款已經有 ${have} 件，這次加幾件都可以。` : ok ? `這款共 ${n + have} 件，${item.quote ? "可以問報價了" : "可以加入了"}。` : `這款已選 ${n + have} 件，還差 ${left} 件。` };
}
/** 「加 1 件」那顆按鈕上的字 */
export const comboSay = (color, size) => (color && size ? `加 1 件：${color}・${size}` : !color && !size ? "先選顏色和尺寸" : !color ? "還要選顏色" : "還要選尺寸");
/** 最下面那一條：note 左邊的小字、label 按鈕上的字、ok 能不能按。ready＝顏色和尺寸都選好了 */
export function womenCta(item, n, price, ready) {
  const { left } = womenRule(item, n), hint = ready ? "按上面的「加 1 件」，把這個組合加進來" : "先選顏色和尺寸";
  if (item.quote) return { ok: true, sum: null, note: n ? `會幫你把選的 ${n} 件寫進詢問內容` : `${hint}，報價會比較快`, label: "用 LINE 問報價" };
  return { ok: n > 0 && left <= 0, sum: n * price, note: !n ? (ready ? hint : `每款 ${WOMEN_MIN} 件起，可以混顏色、混尺寸`) : left > 0 ? `還差 ${left} 件（每款 ${WOMEN_MIN} 件起）` : `${n} 件 × ${nt(price)}`, label: n ? `加入（${n} 件）` : ready ? "先加 1 件" : hint };
}
/** 問報價的面板；picks＝[["顏色・尺寸", 件數], …] */
export function quoteAsk(item, picks) {
  const lines = picks.map(([key, qty]) => `${key} × ${qty} 件`);
  return { title: "用 LINE 問報價", lead: "這款還沒標價。用 LINE 問我們，話已經幫你寫好。我們回你價格，確認後再下單。",
    message: [`想問女裝報價：${item.name}`, ...(lines.length ? lines : ["顏色／尺寸／件數："]), `（每款 ${WOMEN_MIN} 件起）`].join("\n"), zone: "women" };
}
/** 規格表前面幾列：[這一列叫什麼, 粗體的開頭, 後面的字, 要不要換行]；量起來的數字沒有就不在這裡（頁面自己放「問尺寸」） */
export function womenRows(item, price) {
  const colors = colorsOf(item), sizes = sizesOf(item), chart = chartOf(item);
  return [
    [badgeOf(item).text, leadText(item), stockNote(item), true],
    item.retail && !item.quote ? ["建議售價", nt(item.retail), `，照這個價賣，一件約賺 ${nt(item.retail - price)}（還沒扣運費）`] : null,
    ["顏色", "", colors.join("、")],
    ["尺寸", "", sizes.length > 1 ? `${sizesText(sizes)}（${sizes.join("、")}）` : sizeName(sizes[0])],
    chart ? ["量起來", "", `${chart.cols.map((c, i) => `${c} ${chart.rows[0].v[i]}`).join("、")} 公分${chart.rows.length > 1 ? "起" : ""}`] : null,
  ].filter(Boolean);
}
export const WOMEN_SAY = { by: `每款 ${WOMEN_MIN} 件起，可以混色`, rule: [`每款 ${WOMEN_MIN} 件起`, "，同一款可以混顏色、混尺寸。"], quote: "這款還沒標價。選好想要的顏色、尺寸，用 LINE 問我們，報價後再下單。",
  size: "這款廠商還沒提供量起來的數字。用 LINE 問我們，話已經幫你寫好，我們問到再回你。" };

export default function WProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "women") return MissingScreen("這個款式可能已經下架了。");

  const tier = liveTier();                           // 女裝用你自己現在的等級算（會員方案是跟批發的單一起結，送出後這裡才會變）
  const price = item.quote ? 0 : priceOf(item, tier);
  const save = item.quote ? 0 : vipSave(item);
  const colors = colorsOf(item), sizes = sizesOf(item);
  let color = colors.length === 1 ? colors[0] : "";
  let size = sizes.length === 1 ? sizes[0] : "";
  const picks = new Map();                           // 「顏色・尺寸」→ 件數
  const count = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const need = () => womenRule(item, count()).left;

  const gallery = Gallery(item, { tall: true });
  const cartBtn = CartButton();
  const chart = chartOf(item), specs = specRows(item).filter(([k]) => k !== "尺寸");     // 有量好的數字：下面有一整頁尺寸表；沒有的：表格裡老實寫

  /* ---- 選顏色和尺寸 ---- */
  let colorHost, sizeHost, addOne;
  const pickedHost = html`<div class="wp-picks" hidden></div>`;
  const ruleHost = html`<div></div>`;
  const chipRow = (list, now, onPick, label) => list.map((x) => html`<button class="chip ${now === x ? "is-on" : ""}" type="button" aria-pressed=${String(now === x)} @click=${() => onPick(x)}>${label(x)}</button>`);
  function paintChoices() {
    colorHost.replaceChildren(...chipRow(colors, color, (x) => { color = x; paintChoices(); sync(); }, (x) => x));
    sizeHost.replaceChildren(...chipRow(sizes, size, (x) => { size = x; paintChoices(); sync(); }, sizeName));
    addOne.disabled = !color || !size;
    addOne.replaceChildren(icon("plus"), comboSay(color, size));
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
        <b class="t-body grow clamp-1">${key}</b>
        ${QtyStepper({ item, value: qty, min: 0, onChange: (n) => { if (n) picks.set(key, n); else { picks.delete(key); paintPicked(); } sync(); } })}
      </div>`;
    }));
  }
  function paintRule() {
    const { all, ok, text } = womenRule(item, count());
    ruleHost.replaceChildren(html`<div class="pd-rule">
      <p class="t-name"><b>${WOMEN_SAY.rule[0]}</b>${WOMEN_SAY.rule[1]}</p>
      <span class="progress progress-lg" role="progressbar" aria-valuemin="0" aria-valuemax=${WOMEN_MIN} aria-valuenow=${Math.min(WOMEN_MIN, all)} aria-label="離每款 2 件還差多少"><i style=${`width:${Math.min(100, Math.max(4, (all / WOMEN_MIN) * 100))}%`}></i></span>
      <p class=${`pd-rule-n ${ok ? "t-strong" : ""}`}>${text}</p>
    </div>`);
  }

  /* ---- 貼底 ---- */
  let subEl, noteEl, addBtn;
  let shownSub = 0;
  const cta = item.quote
    ? html`<div class="pd-cta">
        <div class="pd-sum"><span class="clamp-1" ref=${(x) => { noteEl = x; }}></span></div>
        <div class="pd-act"><button class="btn btn-line btn-lg" type="button" @click=${ask}>${icon("chat")}用 LINE 問報價</button></div>
      </div>`
    : html`<div class="pd-cta">
        <div class="pd-sum">
          <span class="clamp-1" ref=${(x) => { noteEl = x; }}></span>
          <span class="nowrap">小計<b class="fat" ref=${(x) => { subEl = x; }}></b></span>
        </div>
        <div class="pd-act"><button class="btn btn-primary btn-lg" type="button" ref=${(x) => { addBtn = x; }} @click=${add}></button></div>
      </div>`;
  function sync() {
    const n = count(), c = womenCta(item, n, price, !!(color && size));
    paintRule();
    cta.classList.toggle("is-empty", !n);
    noteEl.textContent = c.note;
    if (item.quote) return;
    countUp(subEl, c.sum, { from: shownSub, ms: 320, fmt: nt });
    shownSub = c.sum;
    addBtn.disabled = !c.ok;
    addBtn.textContent = c.label;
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
  function ask() { openLineSheet(quoteAsk(item, [...picks])); }

  const more = listItems({ line: "women", sort: "new" }).filter((x) => x.id !== item.id).slice(0, 10);

  const { t, rest } = titleParts(item);
  const vip = save ? (tier === "vip"
    ? html`<span class="pd-vip"><b>你的 VIP 價</b><span>比原價 ${nt(priceOf(item, "none"))} 省 ${nt(save).slice(3)}</span></span>`
    : html`<button class="pd-vip" type="button" @click=${() => nav.push("member")}><b>VIP <span class="num">${nt(priceOf(item, "vip"))}</span></b><span>每件省 ${nt(save)}</span>${icon("chev-r", "ic-xs")}<span class="sr-only">，看會員方案</span></button>`) : null;

  const el = Screen({
    title: item.name,
    mast: "own",
    pg: "pink",
    back: true,
    className: "sb sb-wproduct",
    right: html`${cartBtn}${ShareButton(item)}${SaveButton(item)}`,
    cta,
    body: html`
      <section class="pd-first is-tall pg-pink">${gallery}</section>
      <section class="section pd-head">
          <h1 class="pd-t" data-title style=${`--t:${titleSize(t)}px`}>${t}</h1>
          <p class="pd-by">${rest.map((x) => html`<span>${x}</span>`)}<span>${WOMEN_SAY.by}</span></p>
          <div class="pd-pricebox">${item.quote ? html`<p class="pd-ask">私訊報價</p>` : Yen(price, { size: 60, tag: "／件" })}${vip}</div>
          ${item.quote ? html`<p class="t-name">${WOMEN_SAY.quote}</p>` : null}
          ${SpecTable([
            ...womenRows(item, price).map(([k, b, v, br]) => [k, b ? html`<b>${b}</b>${br ? html`<br>` : null}${v}` : v]),
            ["量起來", chart ? "" : AskSize(item, { lead: WOMEN_SAY.size })],
            ...(chart ? [] : specs),
            ["取貨", "7-11 賣貨便，到店取貨"],
          ])}
      </section>

      ${chart ? html`<section class="section pd-page">
        ${SectionHead("尺寸表", { sub: "衣服平放量的，單位公分" })}
        ${SizeChart(item)}
      </section>` : null}

      <section class="section pd-page">
        ${SectionHead("選顏色和尺寸", { sub: "一次加一種，可以加好幾種" })}
        <div class="wp-set"><b class="t-name" id="wp-color">顏色</b><div class="chips" role="group" aria-labelledby="wp-color" ref=${(x) => { colorHost = x; }}></div></div>
        <div class="wp-set"><b class="t-name" id="wp-size">尺寸</b><div class="chips" role="group" aria-labelledby="wp-size" ref=${(x) => { sizeHost = x; }}></div></div>
        <button class="btn btn-ghost btn-block" type="button" ref=${(x) => { addOne = x; }} @click=${addCombo}></button>
        ${pickedHost}
        ${ruleHost}
      </section>

      ${more.length ? html`<section class="section pd-page">
        ${SectionHead("其他款式", { more: "看全部", onMore: () => nav.tab("browse", { cat: "" }) })}
        <div class="hscroll">${more.map((x) => MiniCard(x, { tier }))}</div>
      </section>` : null}`,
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
