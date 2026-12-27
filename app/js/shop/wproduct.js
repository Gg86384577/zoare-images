// 客人版 — 女裝商品頁（老闆 12/27：「女裝內頁不要這樣的風格」→ 安靜的，像服裝型錄）
//   最上面：一張照片，整張看得到、什麼都不蓋在上面 → 細字品名、價格＋VIP 價、從哪裡出貨多久到
//   往下：選顏色和尺寸（怎麼選在 data/combo.js：一張表，按一下加 1 件；下面列出選了哪幾種，可以調）→ 尺寸表 → 細線的規格 → 其他款式
//   最下面浮著一條玻璃：多少錢和唯一的主要按鈕。還沒選、還不夠 2 件的時候也能按，會帶到要選的地方。
// 私訊報價的款式：按鈕換成「用 LINE 問報價」，打開面板複製官方 LINE ID 和寫好的詢問內容。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp, glint } from "../core/motion.js";
import { getItem, listItems } from "../data/catalog.js";
import { session, liveTier, cartAdd, cartStyleQty } from "../data/session.js";
import { priceOf, vipSave, badgeOf, leadText, stockNote, WOMEN_MIN } from "../data/rules.js";
import { SizeChart } from "../core/sizes.js";
import { chartOf, specRows } from "../data/size.js";
import { pickPlan } from "../data/combo.js";
import { QtyStepper, SaveButton, titleParts, leadTo } from "./parts.js";
import { Dress, soft } from "./cards.js";
import { paintZone } from "./topbar.js";
import { ShareButton } from "./share.js";
import { MissingScreen, SpecTable, AskSize } from "./product.js";
import { CartButton, Pager, addWithFx, openLineSheet } from "./home.js";

/** 「每款 2 件起」：n＝這次選了幾件。left 還差幾件、ok 夠了沒、text 那句話 */
export function womenRule(item, n) {
  const have = item.quote ? 0 : cartStyleQty(item.id), left = Math.max(0, WOMEN_MIN - n - have), ok = left <= 0 && (n > 0 || have > 0);
  return { all: n + have, left, ok, text: have >= WOMEN_MIN && !n ? `購物車裡這款已經有 ${have} 件，這次加幾件都可以。` : ok ? `這款共 ${n + have} 件，${item.quote ? "可以問報價了" : "可以加入了"}。` : `這款已選 ${n + have} 件，還差 ${left} 件。` };
}
/** 標題下面那一句：每款幾件起、可以怎麼混；購物車裡已經有了就說有幾件 */
export function womenSay(item, n, plan = pickPlan(item)) {
  const { all, text } = womenRule(item, n);
  return all > n && !n ? text : `每款 ${WOMEN_MIN} 件起${plan.mix}`;
}
/** 最下面那一條：note 小字、sum 大字的錢（沒有就寫 word）、label 按鈕上的字、ok＝可以加入了；還不行的按了會帶到要選的地方 */
export function womenBar(item, n, price, plan = pickPlan(item)) {
  const { left, all } = womenRule(item, n);
  if (item.quote) return { ok: true, note: "這款還沒標價", word: n ? `已選 ${n} 件` : `每款 ${WOMEN_MIN} 件起`, label: "用 LINE 問報價" };
  if (!n) return { ok: false, note: "一件", sum: price, label: plan.first };
  return left > 0 ? { ok: false, note: `已選 ${all} 件`, sum: n * price, label: `還差 ${left} 件` } : { ok: true, note: `已選 ${n} 件`, sum: n * price, label: `加入（${n} 件）` };
}
/** 問報價的面板；picks＝[["顏色・尺寸", 件數], …] */
export function quoteAsk(item, picks) {
  const lines = picks.map(([key, qty]) => `${key} × ${qty} 件`);
  return { title: "用 LINE 問報價", lead: "這款還沒標價。用 LINE 問我們，話已經幫你寫好。我們回你價格，確認後再下單。",
    message: [`想問女裝報價：${item.name}`, ...(lines.length ? lines : ["顏色／尺寸／件數："]), `（每款 ${WOMEN_MIN} 件起）`].join("\n"), zone: "women" };
}
/** 規格表前面幾列：[這一列叫什麼, 粗體的開頭, 後面的字]。顏色、尺寸、量起來多少，上面就看得到，不再寫一次 */
export const womenRows = (item, price) => [
  [badgeOf(item).text, "", stockNote(item)],
  item.retail && !item.quote ? ["建議售價", nt(item.retail), `，照這個價賣，一件約賺 ${nt(item.retail - price)}（還沒扣運費）`] : null,
].filter(Boolean);
export const WOMEN_SAY = { quote: "這款還沒標價。選好想要的顏色、尺寸，用 LINE 問我們，報價後再下單。",
  size: "這款廠商還沒提供量起來的數字。用 LINE 問我們，話已經幫你寫好，我們問到再回你。" };

const num = (n) => nt(n).slice(3);
const Dot = (c) => (c ? html`<u style=${`background:${c}`}></u>` : null);

/** 照片：一張滿版，整張看得到。有好幾張可以左右滑，第幾張寫在照片外面 */
function Photos(item) {
  const list = [...new Set([item.img, ...(item.imgs || [])].filter(Boolean))];
  let first;
  const Photo = (src, i) => {
    const img = html`<img class="wp-photo" src=${src} alt=${i ? "" : item.name} loading=${i ? "lazy" : "eager"} decoding="async" draggable="false" data-hero=${i ? null : "true"}>`;
    if (!i) first = img;
    img.addEventListener("error", () => img.replaceWith(html`<span class="pd-noimg wp-photo">${icon("image")}<span class="t-caption">圖片準備中</span></span>`));
    return img;
  };
  const rail = html`<div class="wp-rail" role="group" aria-label=${list.length > 1 ? "商品照片，可以左右滑" : "商品照片"}>${list.map(Photo)}</div>`, dots = Pager(rail, { label: "商品照片" });
  const el = html`<div class="wp-photos">${rail}${dots ? html`<div class="wp-dots">${dots}</div>` : null}</div>`;
  el.img = first;
  return el;
}

export default function WProduct({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "women") return MissingScreen("這個款式可能已經下架了。");

  const tier = liveTier();                           // 女裝用你自己現在的等級算（會員方案是跟批發的單一起結，送出後這裡才會變）
  const price = item.quote ? 0 : priceOf(item, tier), save = item.quote ? 0 : vipSave(item);
  const plan = pickPlan(item), table = plan.kind === "table";
  const picks = new Map();                           // 「顏色・尺寸」→ 件數
  const count = () => [...picks.values()].reduce((a, b) => a + b, 0);
  const photos = Photos(item), cartBtn = CartButton();

  /* ---- 選顏色和尺寸 ---- */
  let ruleEl, pickHead;
  const cells = new Map(), steps = new Map(), pickedHost = html`<div class="wp-picks" hidden></div>`;
  const setN = (key, n) => { if (n > 0) picks.set(key, n); else picks.delete(key); sync(); };
  /** 表裡的一格：按一下加 1 件。要減，下面那幾列調 */
  function Cell(row, { size, key }) {
    let n;
    const b = html`<button class="wp-cell" type="button" @click=${() => { setN(key, (picks.get(key) || 0) + 1); paintCell(key); bump(n); paintPicked(key); }}><span class="sr-only"></span><i aria-hidden="true" ref=${(x) => { n = x; }}></i></button>`;
    cells.set(key, { b, n, say: `${row.name}・${size}` });
    return html`<td>${b}</td>`;
  }
  function paintCell(key) {
    const { b, n, say } = cells.get(key), k = picks.get(key) || 0;
    b.classList.toggle("is-on", k > 0);
    b.firstElementChild.textContent = k ? `${say}，已選 ${k} 件，再加 1 件` : `${say}，加 1 件`;
    n.replaceChildren(k ? String(k) : icon("plus"));
  }
  const Step = (key, value) => {
    const s = QtyStepper({ item, value, min: 0, onChange: (n) => { setN(key, n); if (table) { paintCell(key); if (!n) paintPicked(); } } });
    s.setAttribute("aria-label", `${key}，幾件`);
    steps.set(key, s);
    return s;
  };
  /** 表下面：選了哪幾種。多一種就多一列 */
  function paintPicked(key) {
    const s = key && steps.get(key);
    if (s?.isConnected) { s.setValue(picks.get(key)); return; }
    steps.clear();
    pickedHost.hidden = !picks.size;
    pickedHost.replaceChildren(...plan.rows.flatMap((r) => r.cells.filter((c) => picks.has(c.key)).map((c) => html`<div class=${`wp-pick ${c.key === key ? "fx-rise" : ""}`}>${Dot(r.dot)}<b>${r.name}<span>${c.size}</span></b>${Step(c.key, picks.get(c.key))}</div>`)));
  }
  const Choose = () => (table
    ? html`<table class="wp-table" style=${`--cols:${plan.cols.length}`}><thead><tr><th scope="col"><span class="sr-only">顏色</span></th>${plan.cols.map((s) => html`<th scope="col">${s}</th>`)}</tr></thead>
        <tbody>${plan.rows.map((r) => html`<tr><th scope="row">${Dot(r.dot)}<span>${r.name}</span></th>${r.cells.map((c) => Cell(r, c))}</tr>`)}</tbody></table>${pickedHost}`
    : html`<div class="wp-rows">${plan.rows.map((r) => html`<div class="wp-pick">${Dot(r.dot)}<b>${r.name}${r.note ? html`<span>${r.note}</span>` : null}</b>${Step(r.key, 0)}</div>`)}</div>`);

  /* ---- 貼底 ---- */
  let noteEl, sumEl, btn, shown = item.quote ? 0 : price;
  const cta = html`<div class="wp-bar">
    <p><span ref=${(x) => { noteEl = x; }}></span><b class=${item.quote ? "is-word" : ""} ref=${(x) => { sumEl = x; }}></b></p>
    <button class=${`btn btn-lg ${item.quote ? "btn-line" : "btn-primary"}`} type="button" ref=${(x) => { btn = x; }} @click=${press}></button>
  </div>`;
  function sync() {
    const n = count(), c = womenBar(item, n, price, plan);
    ruleEl.textContent = womenSay(item, n, plan);
    noteEl.textContent = c.note;
    if (c.word) sumEl.textContent = c.word;
    else { countUp(sumEl.lastElementChild || sumEl.appendChild(html`<i></i>`), c.sum, { from: shown, ms: 320, fmt: num }); shown = c.sum; }
    if (btn.dataset.say !== c.label) { btn.dataset.say = c.label; btn.replaceChildren(...(item.quote ? [icon("chat")] : []), c.label); }
    btn.classList.toggle("is-go", c.ok);
  }
  function press() {
    if (item.quote) { openLineSheet(quoteAsk(item, [...picks])); return; }
    const n = count();
    if (!womenBar(item, n, price, plan).ok) { leadTo(el, pickHead); return; }
    const list = [...picks];
    addWithFx(photos.img, cartBtn, () => {
      for (const [variant, qty] of list) cartAdd(item.id, qty, { variant });
      return `已加入 ${n} 件`;
    });
    glint(btn);
    picks.clear();
    if (table) { for (const key of cells.keys()) paintCell(key); paintPicked(); } else for (const s of steps.values()) s.setValue(0);
    sync();
  }

  const chart = chartOf(item), specs = specRows(item).filter(([k]) => k !== "尺寸");     // 有量好的數字：有一整段尺寸表；沒有的：表格裡老實寫
  const all = listItems({ line: "women", sort: "new" }), more = all.filter((x) => x.id !== item.id).sort((a, b) => (b.cat === item.cat) - (a.cat === item.cat) || !!a.quote - !!b.quote).slice(0, 6);
  const { t, rest } = titleParts(item), badge = badgeOf(item);
  const vip = !save ? null : tier === "vip"
    ? html`<p class="wp-vip">你的 VIP 價<span>比原價 ${nt(priceOf(item, "none"))} 省 ${num(save)}</span></p>`
    : html`<button class="wp-vip" type="button" @click=${() => nav.push("member")}>VIP ${nt(priceOf(item, "vip"))}${icon("chev-r")}<span class="sr-only">，看會員方案</span></button>`;

  const el = Screen({
    title: item.name,
    mast: "own",
    pg: "zone",
    back: true,
    className: "sb sb-wproduct",
    right: html`${cartBtn}${ShareButton(item)}${SaveButton(item)}`,
    cta,
    body: html`
      <section class="wp-first pg-zone">${photos}</section>
      <section class="wp-head">
        <h1 data-title>${soft(t)}</h1>
        ${rest.length ? html`<p class="wp-by">${rest.join("・")}</p>` : null}
        <div class="wp-price">${item.quote ? html`<b class="is-ask">私訊報價</b>` : html`<b><small>NT$</small>${num(price)}</b>`}${vip}</div>
        <p class="wp-by">${badge.text}・${leadText(item)}</p>
        ${item.quote ? html`<p class="wp-by">${WOMEN_SAY.quote}</p>` : null}
      </section>
      <section class="wp-part">
        <div class="wp-h" ref=${(x) => { pickHead = x; }}><h2>${plan.title}</h2><p aria-live="polite" ref=${(x) => { ruleEl = x; }}></p></div>
        <div class="wp-choose">${Choose()}</div>
      </section>
      ${chart ? html`<section class="wp-part"><div class="wp-h"><h2>尺寸表</h2><p>衣服平放量的，單位公分</p></div>${SizeChart(item, { specs: false })}</section>` : null}
      <section class="wp-part is-spec">
        ${SpecTable([
          ...womenRows(item, price).map(([k, b, v]) => [k, b ? html`<b>${b}</b>${v}` : v]),
          ["量起來", chart ? "" : AskSize(item, { lead: WOMEN_SAY.size })],
          ...specs,
          ["取貨", "7-11 賣貨便，到店取貨"],
        ])}
      </section>
      ${more.length ? html`<section class="wp-more">
        <div class="wp-h"><h2>其他款式</h2></div>
        <div class="hm-dress">${more.map((x) => Dress(x, { tier }))}</div>
        <button class="hm-every" type="button" @click=${() => nav.tab("browse", { cat: "" })}><span>瀏覽全部 ${all.length} 款</span><i aria-hidden="true"></i></button>
      </section>` : null}`,
  });

  paintZone(el, "women");
  for (const key of cells.keys()) paintCell(key);
  if (!item.quote) sumEl.replaceChildren(html`<small>NT$</small>`, html`<i>${num(price)}</i>`);
  sync();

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
