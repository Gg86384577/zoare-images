// 客人版 — 共用的小零件（三區的名字、會員標籤、倒數、湊單進度、數量、收藏）。商品卡在 cards.js
// 每個畫面都從這裡拿，樣子才會一致。只管畫，資料從 js/data/ 來。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { countdown } from "../core/format.js";
import { nav } from "../core/app.js";
import { bump, reduced } from "../core/motion.js";
export { SectionHead } from "../core/section.js";
import { liveTier, leftNow } from "../data/session.js";
import { isFav, toggleFav } from "../data/favs.js";
import { toast } from "../core/sheet.js";
import { TIERS, unitOf, snapQty, poolView } from "../data/rules.js";

/**
 * 三區，名字和順序跟 LINE 官方帳號選單上面那一排一樣（老闆 12/24）：IP批發｜女裝批發｜各國代購。
 * name 是分頁、標籤上的字；short 是放在句子裡的（「全部批發」「代購的商品沒有載入成功」）。id 是程式用的，沒有改
 */
export const LINES = [
  { id: "jp", name: "IP批發", short: "批發", full: "日韓雜貨批發", hint: "跟大家一起湊單，湊滿就向日本叫貨", icon: "box", pg: "cover" },
  { id: "women", name: "女裝批發", short: "女裝批發", full: "韓系女裝批發", hint: "每款 2 件起，可以混色", icon: "hanger", pg: "pink" },
  { id: "daigou", name: "各國代購", short: "代購", full: "日韓代購", hint: "限定、搶購的商品，我們幫你買", icon: "plane", pg: "sky" },
];
export const lineOf = (id) => LINES.find((l) => l.id === id) || LINES[0];

/** 現在的會員等級（會員過期就是非會員） */
export const tierNow = () => liveTier();

/** 商品要開哪一種商品頁 */
export const routeOf = (item) => (item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product");
/** 打開商品頁；傳被點的那張圖進來，圖會「長」成下一頁的大圖 */
export const openItem = (item, imgEl) => nav.push(routeOf(item), { id: item.id }, { hero: imgEl });

/** 會員等級的小標籤 */
export function TierTag(tier = tierNow()) {
  const t = TIERS[tier] || TIERS.none;
  return html`<span class="tag ${tier === "vip" ? "tag-vip" : ""}">${t.name}</span>`;
}

/* ---------- 倒數：全部共用一個計時器 ---------- */

const ticking = new Set();
let timer = null;
/** 每秒叫一次 fn(現在)；回傳的函式用來停掉 */
export function onTick(fn) {
  ticking.add(fn);
  if (!timer) timer = setInterval(() => { for (const f of [...ticking]) f(Date.now()); if (!ticking.size) { clearInterval(timer); timer = null; } }, 1000);
  return () => ticking.delete(fn);
}

/**
 * 會自己跳的倒數。Countdown(item.deadline, { prefix: "結單倒數 " })
 * 元素從畫面上拿掉後會自己停。剩不到 1 天變成提醒色。
 */
export function Countdown(deadline, { prefix = "", done = "已結單", cls = "" } = {}) {
  const el = html`<span class="num nowrap ${cls}" role="timer"></span>`;
  let seen = false;
  const paint = (now) => {
    if (el.isConnected) seen = true; else if (seen) { stop(); return; }
    const left = deadline - now;
    el.textContent = left > 0 ? prefix + countdown(left) : done;
    el.classList.toggle("t-need", left > 0 && left < 86400000);
  };
  const stop = onTick(paint);
  paint(Date.now());
  return el;
}

/* ---------- 湊單進度 ---------- */

/**
 * 一條湊單進度。pool 用 session.js 的 poolNow(id) 拿（進度會動）。
 * { compact: true } 只有一行：「H8 ▇▇▇▇ 72%」；預設會寫「湊單組 H8　72%」和一句說明。
 */
export function PoolBar(pool, { compact = false } = {}) {
  const v = poolView(pool);
  if (!v) return null;
  const full = v.pct >= 100;
  const bar = html`<span class="progress ${full ? "is-ok" : "is-live"} ${compact ? "" : "progress-lg"}" role="progressbar" aria-valuenow=${v.pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${v.label} 湊單進度`}><i style=${`width:${Math.max(4, v.pct)}%`}></i></span>`;
  const pct = html`<b class="fat num-pct"><span class="num">${v.pct}</span>%</b>`;
  const code = v.label.replace(/^湊單組\s*/, "");
  if (compact) return html`<span class=${`pool-bar is-row ${code.length > 3 ? "is-long" : ""}`} data-pool=${v.id}><b class="pool-code">${code}</b>${bar}${pct}</span>`;
  return html`<div class="pool-bar col g2" data-pool=${v.id}>
    <div class="row between g2 end"><span class="t-name t-strong clamp-1">${v.label}</span>${pct}</div>
    ${bar}
    <div class="row between g2 t-caption t-2"><span>${v.text}</span><span class="nowrap">湊滿${v.target}</span></div>
  </div>`;
}

/* ---------- 數量 ---------- */

/**
 * 數量加減。批發會照訂購單位跳（一次加一個單位）。
 * QtyStepper({ item, small, value, min: 0, max, onChange(n) })；min 0 表示可以減到 0（＝拿掉）
 * 上限變了（例如代購的限購被別的款式用掉）呼叫 el.setMax(n)。
 */
export function QtyStepper({ item, small = false, value = 0, min = 0, max = Infinity, onChange } = {}) {
  const u = item.line === "jp" ? unitOf(item, { small }) : 1;
  const stock = leftNow(item);                                    // 限量商品現在剩幾個（扣掉已經下單的）
  const topOf = (m) => Math.min(m, stock != null ? Math.floor(stock / u) * u : Infinity);
  let top = topOf(max);
  let n = value;
  let out, minus, plus;
  const paint = () => { out.textContent = String(n); minus.disabled = n <= min; plus.disabled = n + u > top; };
  const set = (next) => {
    let v = next <= 0 ? 0 : item.line === "jp" ? snapQty(item, next, { small, left: stock ?? undefined }) : Math.round(next);
    v = Math.max(min, Math.min(top, v));
    if (v === n) return;
    n = v; paint(); bump(out); onChange?.(n);
  };
  const el = html`<span class="stepper" role="group" aria-label="數量">
    <button type="button" aria-label=${`減少 ${u} 個`} ref=${(b) => { minus = b; }} @click=${() => set(n - u)}>${icon("minus")}</button>
    <output aria-live="polite" ref=${(o) => { out = o; }}></output>
    <button type="button" class="is-plus" aria-label=${`增加 ${u} 個`} ref=${(b) => { plus = b; }} @click=${() => set(n + u)}>${icon("plus")}</button>
  </span>`;
  paint();
  el.setValue = (v) => { n = v; paint(); };
  el.setMax = (m) => { top = topOf(m); paint(); };
  return el;
}

/* ---------- 收藏 ---------- */

/** 商品頁右上角的愛心。按了＝收藏，在「我的」找得到 */
export function SaveButton(item) {
  const paint = (on) => { el.classList.toggle("is-on", on); el.setAttribute("aria-pressed", String(on)); el.setAttribute("aria-label", `${on ? "已收藏" : "收藏"}：${item.name}`); };
  const el = html`<button class="icon-btn save-btn" type="button" @click=${() => { const on = toggleFav(item.id); paint(on); if (on) { bump(el.firstElementChild); toast("收藏好了，在「我的」找得到", { icon: "heart" }); } }}>${icon("heart")}</button>`;
  paint(isFav(item.id));
  return el;
}

/** 還沒選好就按了按鈕：捲到要選的地方（head＝那一段的標題），下面那一塊亮一下 */
export function leadTo(page, head) {
  const sc = page.scrollEl, y = sc.scrollTop + head.getBoundingClientRect().top - sc.getBoundingClientRect().top - page.querySelector(".navbar").offsetHeight - 6;
  sc.scrollTo({ top: Math.max(0, Math.min(y, sc.scrollHeight - sc.clientHeight)), behavior: reduced() ? "auto" : "smooth" });
  const box = head.nextElementSibling;
  box.classList.remove("fx-look"); void box.offsetWidth; box.classList.add("fx-look");
}

/** 品名「系列 A · B · C」：大標只放 A；系列、款式、顏色都放到下一行小字，不重複寫 */
export function titleParts(item) {
  const [first, ...rest] = item.name.split(" · ");
  let words = first.split(/\s+/);
  if (words.length > 1 && words[0] === item.series) words = words.slice(1);
  if (words.length > 1 && words[words.length - 1] === item.series) words = words.slice(0, -1);
  return { t: words.join(" "), rest: rest.filter((x) => x && x !== item.series) };
}
