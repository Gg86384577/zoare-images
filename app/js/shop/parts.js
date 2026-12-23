// 客人版 — 共用的小零件（商品卡、徽章、湊單進度、倒數、切換批發／代購／女裝、數量）
// 每個畫面都從這裡拿，樣子才會一致。只管畫，資料從 js/data/ 來。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, countdown } from "../core/format.js";
import { nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { Shot } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { SizeMark } from "../core/sizes.js";
import { session, setLine, liveTier, leftNow } from "../data/session.js";
import { famCount } from "../data/catalog.js";
import { isFav, toggleFav } from "../data/favs.js";
import { toast } from "../core/sheet.js";
import { TIERS, priceOf, unitOf, snapQty, badgeOf, vipSave, poolView, dgState } from "../data/rules.js";

/** 三條線：批發｜代購｜女裝批發 */
export const LINES = [
  { id: "jp", name: "批發", full: "日韓雜貨批發", hint: "跟大家一起湊單，湊滿就向日本叫貨", icon: "box", pg: "cover" },
  { id: "daigou", name: "代購", full: "日韓代購", hint: "限定、搶購的商品，我們幫你買", icon: "plane", pg: "sky" },
  { id: "women", name: "女裝批發", full: "韓系女裝批發", hint: "每款 2 件起，可以混色", icon: "hanger", pg: "pink" },
];
export const lineOf = (id) => LINES.find((l) => l.id === id) || LINES[0];

/** 現在的會員等級（會員過期就是非會員） */
export const tierNow = () => liveTier();

/** 商品要開哪一種商品頁 */
export const routeOf = (item) => (item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product");
/** 打開商品頁；傳被點的那張圖進來，圖會「長」成下一頁的大圖 */
export const openItem = (item, imgEl) => nav.push(routeOf(item), { id: item.id }, { hero: imgEl });

/** 徽章：日本現貨／日本預購／韓國現貨／中國現貨／代購；跳樓大拍賣另外標 */
export function Badge(item) {
  if (item.clr) return html`<span class="badge badge-hot">跳樓大拍賣</span>`;
  const b = badgeOf(item);
  return html`<span class="badge badge-${b.kind}">${b.text}</span>`;
}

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

/* ---------- 價格與商品卡 ---------- */

/** 價格：雜誌大數字。size＝"card" 照卡片的大小、"big" 商品頁那種超大的，或直接給 px；會員不是 VIP 時在旁邊提示 VIP 價 */
export function PriceText(item, { tier = tierNow(), small = false, size = "card", vipHint = true } = {}) {
  if (item.quote) return html`<span class="is-words ${size === "big" ? "is-big" : ""}">${item.line === "daigou" ? "價格還沒公布" : "私訊報價"}</span>`;
  const save = tier === "vip" ? 0 : vipSave(item, { small });
  const main = Yen(priceOf(item, tier, { small }), { size: size === "big" ? 132 : Number(size) || undefined });
  if (!vipHint || !save || item.line === "daigou") return main;
  return html`<span class="price-row">${main}<span class="vip">VIP<br>${nt(priceOf(item, "vip", { small }))}</span></span>`;
}

/** 一次要買幾個，或現在該注意的事：倒數、剩幾個、代購怎麼收費 */
export function lineTwo(item) {
  if (item.deadline) return Countdown(item.deadline, { prefix: "結單 " });
  if (item.line === "daigou") {
    const s = dgState(item), end = item.dg?.closeAt;
    if (s !== "open") return s === "closed" ? "已結單" : item.quote ? "價格公布後開放" : "還沒開放";
    if (end && end - Date.now() < 3 * 86400000) return Countdown(end, { prefix: "結單 " });
    return item.dg?.mode === "self" ? "代購費／個" : "含代買";
  }
  const left = item.clr ? leftNow(item) : null;                    // 跳樓大拍賣：扣掉已經下單的，才是現在剩的
  if (left != null) return left > 0 ? `剩 ${left} 個` : "賣完了";
  if (item.line === "women") return `每款 ${item.min || 2} 件起`;
  const pack = item.packText.replace(/，.*$/, "").replace(/・隨機出貨$/, ""), n = famCount(item);
  return n > 1 ? `${pack}・共 ${n} 款` : pack;
}

/**
 * 商品卡（兩欄用）：去背的商品直接壓在這一頁的顏色上，下面是大大的價格。點了開商品頁。
 * meta 預設顯示「一次要買幾個」；快結單的顯示倒數。no＝左上角的編號（①②③）
 */
export function ProductCard(item, { tier = tierNow(), onOpen, meta, no } = {}) {
  let img;
  const open = () => (onOpen ? onOpen(item, img) : openItem(item, img));
  return html`<button class="pcard" type="button" data-id=${item.id} @click=${open}>
    <span class="pcard-img ${item.line === "women" ? "is-tall" : ""}">${Shot(item, { ref: (x) => { img = x; } })}${no ? html`<span class="no pcard-no">${no}</span>` : null}${SizeMark(item)}</span>
    <span class="pcard-body">
      ${PriceText(item, { tier })}
      <span class="pcard-name clamp-2">${item.name}</span>
      <span class="pcard-meta">${Badge(item)}<span class="clamp-1">${meta ?? lineTwo(item)}</span></span>
    </span>
  </button>`;
}

/** 小張的商品卡（橫向清單用，放在 .hscroll 裡） */
export function MiniCard(item, { tier = tierNow(), rank, meta } = {}) {
  let img;
  return html`<button class="pcard mini-card" type="button" data-id=${item.id} @click=${() => openItem(item, img)}>
    <span class="pcard-img ${item.line === "women" ? "is-tall" : ""}">${Shot(item, { ref: (x) => { img = x; } })}${rank ? html`<span class="rank">${rank}</span>` : null}</span>
    <span class="pcard-body">
      ${PriceText(item, { tier, vipHint: false })}
      <span class="pcard-name clamp-2">${item.name}</span>
      ${rank ? null : html`<span class="pcard-meta">${meta ?? Badge(item)}</span>`}
    </span>
  </button>`;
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

/* ---------- 切換批發／代購／女裝 ---------- */

/**
 * 型錄的三個分頁標籤：批發＝封面色、代購＝天空藍、女裝＝粉紅。現在這一個最寬、字最大。
 * 換線會記在 session，回呼 onChange(line, 從哪一邊來：1 右邊／-1 左邊)
 */
export function LineSwitch({ value = session.get().line, onChange } = {}) {
  const at = (id) => Math.max(0, LINES.findIndex((l) => l.id === id));
  const pick = (id) => {
    const was = session.get().line;
    if (id === was) return;
    setLine(id);
    paint(id);
    onChange?.(id, at(id) > at(was) ? 1 : -1);
  };
  const paint = (id) => host.querySelectorAll("button").forEach((b, j) => { b.classList.toggle("is-on", j === at(id)); b.setAttribute("aria-pressed", String(j === at(id))); });
  const host = html`<div class="line-switch" role="group" aria-label="選擇要逛哪一種">
    ${LINES.map((l) => html`<button class=${`pg-${l.pg}`} type="button" @click=${() => pick(l.id)}><span>${l.name}</span></button>`)}
  </div>`;
  paint(value);
  return host;
}
/** 三個分頁黏在最上面，而且下面那一塊顏色已經捲過去了：換成玻璃。scroller＝捲動的那一層，block() 回傳那一塊顏色 */
export function stickSwitch(scroller, block) {
  const bar = scroller.querySelector(".line-switch");
  if (!bar) return;
  const sync = () => { const b = block(); bar.classList.toggle("is-stuck", scroller.scrollTop > 0 && !!b && b.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom + 4); };
  scroller.addEventListener("scroll", sync, { passive: true });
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

/* ---------- 區塊標題 ---------- */

/** SectionHead("熱賣", { sub: "大家最近買最多", more: "看全部", onMore })；big: false＝一段裡面再分的小標 */
export function SectionHead(title, { sub, more, onMore, big = true } = {}) {
  return html`<div class="section-head">
    <div class="col grow"><h2 class=${big ? "t-h1" : "t-heading"}>${title}</h2>${sub ? html`<span class="t-caption t-2">${sub}</span>` : null}</div>
    ${more ? html`<button class="sec-more" type="button" aria-label=${`${title}：${more}`} @click=${onMore}>${more}${icon("chev-r", "ic-xs")}</button>` : null}
  </div>`;
}

/* ---------- 收藏 ---------- */

/** 商品頁右上角的愛心。按了＝收藏，在「我的」找得到 */
export function SaveButton(item) {
  const paint = (on) => { el.classList.toggle("is-on", on); el.setAttribute("aria-pressed", String(on)); el.setAttribute("aria-label", `${on ? "已收藏" : "收藏"}：${item.name}`); };
  const el = html`<button class="icon-btn save-btn" type="button" @click=${() => { const on = toggleFav(item.id); paint(on); if (on) { bump(el.firstElementChild); toast("收藏好了，在「我的」找得到", { icon: "heart" }); } }}>${icon("heart")}</button>`;
  paint(isFav(item.id));
  return el;
}

/** 品名「系列 A · B · C」：大標只放 A；系列、款式、顏色都放到下一行小字，不重複寫 */
export function titleParts(item) {
  const [first, ...rest] = item.name.split(" · ");
  let words = first.split(/\s+/);
  if (words.length > 1 && words[0] === item.series) words = words.slice(1);
  if (words.length > 1 && words[words.length - 1] === item.series) words = words.slice(0, -1);
  return { t: words.join(" "), rest: rest.filter((x) => x && x !== item.series) };
}
