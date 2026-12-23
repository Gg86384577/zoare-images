// 客人版 — 共用的小零件（商品卡、徽章、湊單進度、倒數、切換批發／代購／女裝、數量）
// 每個畫面都從這裡拿，樣子才會一致。只管畫，資料從 js/data/ 來。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, countdown } from "../core/format.js";
import { nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { session, setLine, cartCount, liveTier, leftNow } from "../data/session.js";
import { TIERS, priceOf, unitOf, snapQty, badgeOf, vipSave, poolView } from "../data/rules.js";

/** 三條線：批發｜代購｜女裝批發 */
export const LINES = [
  { id: "jp", name: "批發", full: "日韓雜貨批發", hint: "跟大家一起湊單，湊滿就向日本叫貨", icon: "box" },
  { id: "daigou", name: "代購", full: "日韓代購", hint: "限定、搶購的商品，我們幫你買", icon: "sparkle" },
  { id: "women", name: "女裝批發", full: "韓系女裝批發", hint: "每款 2 件起，可以混色", icon: "tag" },
];
export const lineOf = (id) => LINES.find((l) => l.id === id) || LINES[0];

/** 現在的會員等級（會員過期就是非會員） */
export const tierNow = () => liveTier();

/** 商品要開哪一種商品頁 */
export const routeOf = (item) => (item.line === "daigou" ? "dproduct" : item.line === "women" ? "wproduct" : "product");
/** 打開商品頁；傳被點的那張圖進來，圖會「長」成下一頁的大圖 */
export const openItem = (item, imgEl) => nav.push(routeOf(item), { id: item.id }, { hero: imgEl });

/** 商品圖的底色（1～5 輪流，同一個商品永遠同一色） */
export function toneOf(item) {
  let n = 0;
  for (const ch of String(item?.id || "")) n = (n * 31 + ch.charCodeAt(0)) % 997;
  return (n % 5) + 1;
}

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
function onTick(fn) {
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

/** 價格文字。{ size: "card" | "big" }；會員不是 VIP 時在旁邊提示 VIP 價 */
export function PriceText(item, { tier = tierNow(), small = false, size = "card", vipHint = true } = {}) {
  if (item.quote) return html`<span class="${size === "big" ? "t-h1" : "pcard-price"} t-action">私訊報價</span>`;
  const price = priceOf(item, tier, { small });
  const save = tier === "vip" ? 0 : vipSave(item, { small });
  const main = size === "big" ? html`<span class="t-price-xl">${nt(price)}</span>` : html`<span class="pcard-price">${nt(price)}</span>`;
  if (!vipHint || !save || item.line === "daigou") return main;
  return html`<span class="price-row">${main}<span class="t-micro t-2 nowrap">VIP ${nt(priceOf(item, "vip", { small }))}</span></span>`;
}

/**
 * 商品卡（兩欄用）。點了開商品頁。
 * meta 預設顯示「一次要買幾個」；快結單的顯示倒數。
 */
export function ProductCard(item, { tier = tierNow(), onOpen, meta } = {}) {
  let img;
  const open = () => (onOpen ? onOpen(item, img) : openItem(item, img));
  const left = item.clr ? leftNow(item) : null;                    // 跳樓大拍賣：扣掉已經下單的，才是現在剩的
  const line2 = meta ?? (item.deadline ? Countdown(item.deadline, { prefix: "結單 " })
    : item.line === "daigou" ? (item.dg?.mode === "self" ? "代購費／個" : "含代買")
    : left != null ? (left > 0 ? `剩 ${left} 個` : "賣完了") : item.packText);
  return html`<button class="pcard" type="button" data-id=${item.id} @click=${open}>
    <span class="pcard-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-tall" : ""}">
      <img src=${item.img} alt="" loading="lazy" decoding="async" ref=${(el) => { img = el; }} />
      ${Badge(item)}
    </span>
    <span class="pcard-body">
      <span class="pcard-name clamp-2">${item.name}</span>
      ${PriceText(item, { tier })}
      <span class="pcard-meta clamp-1">${line2}</span>
    </span>
  </button>`;
}

/** 小張的商品卡（橫向清單用，放在 .hscroll 裡） */
export function MiniCard(item, { tier = tierNow(), rank } = {}) {
  let img;
  return html`<button class="pcard mini-card" type="button" data-id=${item.id} @click=${() => openItem(item, img)}>
    <span class="pcard-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-tall" : ""}">
      <img src=${item.img} alt="" loading="lazy" decoding="async" ref=${(el) => { img = el; }} />
      ${rank ? html`<span class="rank">${rank}</span>` : Badge(item)}
    </span>
    <span class="pcard-body">
      <span class="pcard-name clamp-1" style="min-height:0">${item.name}</span>
      ${PriceText(item, { tier, vipHint: false })}
    </span>
  </button>`;
}

/* ---------- 湊單進度 ---------- */

/**
 * 一條湊單進度。pool 用 session.js 的 poolNow(id) 拿（進度會動）。
 * { compact: true } 只有一行；預設會寫「湊單組 A7・72%」和一句說明。
 */
export function PoolBar(pool, { compact = false } = {}) {
  const v = poolView(pool);
  if (!v) return null;
  const full = v.pct >= 100;
  const bar = html`<span class="progress ${full ? "is-ok" : "is-live"} ${compact ? "" : "progress-lg"}" role="progressbar" aria-valuenow=${v.pct} aria-valuemin="0" aria-valuemax="100" aria-label=${`${v.label} 湊單進度`}><i style=${`width:${Math.max(4, v.pct)}%`}></i></span>`;
  if (compact) return html`<span class="col g1 pool-bar" data-pool=${v.id}><span class="row between g2"><span class="t-caption t-strong clamp-1">${v.label}</span><span class="t-caption num ${full ? "t-ok" : "t-action"}">${v.pct}%</span></span>${bar}</span>`;
  return html`<div class="col g2 pool-bar" data-pool=${v.id}>
    <div class="row between g2"><span class="t-name t-strong clamp-1">${v.label}</span><span class="t-title num ${full ? "t-ok" : "t-action"}">${v.pct}%</span></div>
    ${bar}
    <div class="row between g2 t-caption t-2"><span>${v.text}</span><span class="nowrap">湊滿${v.target}</span></div>
  </div>`;
}

/* ---------- 切換批發／代購／女裝 ---------- */

/** 分段切換。換線會記在 session，回呼 onChange(line) */
export function LineSwitch({ value = session.get().line, onChange } = {}) {
  let host;
  const pick = (id) => {
    if (id === session.get().line) return;
    setLine(id);
    paint(id);
    onChange?.(id);
  };
  const paint = (id) => {
    const i = Math.max(0, LINES.findIndex((l) => l.id === id));
    host.style.setProperty("--i", i);
    host.querySelectorAll("button").forEach((b, j) => { b.classList.toggle("is-on", j === i); b.setAttribute("aria-pressed", String(j === i)); });
  };
  host = html`<div class="seg glass line-switch" role="group" aria-label="選擇要逛哪一種" style=${`--n:${LINES.length}`}>
    <i class="seg-thumb"></i>
    ${LINES.map((l) => html`<button type="button" @click=${() => pick(l.id)}>${l.name}</button>`)}
  </div>`;
  paint(value);
  return host;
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

/** SectionHead("熱賣", { sub: "大家最近買最多", more: "看全部", onMore }) */
export function SectionHead(title, { sub, more, onMore } = {}) {
  return html`<div class="section-head">
    <div class="col g1"><h2 class="t-heading">${title}</h2>${sub ? html`<span class="t-caption t-2">${sub}</span>` : null}</div>
    ${more ? html`<button class="btn btn-plain" type="button" @click=${onMore}>${more}${icon("chev-r", "ic-sm")}</button>` : null}
  </div>`;
}

/** 更新分頁列上購物車的數字 */
export const syncCartBadge = () => nav.badge("cart", cartCount());
