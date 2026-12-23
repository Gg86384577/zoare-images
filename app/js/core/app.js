// ZOARÉ app — 骨架：畫面（Screen）、換頁（nav）、分頁列、切換 app
//
// 一個「app」＝一組分頁＋一組路由，例如客人版（shop）與調度台（console）。
// 每個畫面是一個模組，default export 一個函式，回傳 Screen({...})：
//
//   import { html } from "../core/dom.js";
//   import { Screen, nav } from "../core/app.js";
//   export default function ({ params }) {
//     return Screen({ title: "購物車", back: true, body: html`<div class="section">…</div>` });
//   }
//
// 換頁：nav.push("shop/product", { code })｜nav.pop()｜nav.tab("cart")｜nav.replace(route, params)｜nav.refresh()
// 畫面每次出現都會重新產生（資料永遠是新的）；捲動位置由這裡記住並還原。

import { html } from "./dom.js";
import { icon } from "./icons.js";
import { closeAllSheets } from "./sheet.js";
import { heroTransition, reduced } from "./motion.js";

const apps = new Map();
let active = null; // { def, stacks: {tabId: entry[]}, tabId, shown, token, locked }

const device = () => document.getElementById("device");
const stackEl = () => device().querySelector(":scope > .stack");
const tabbarEl = () => device().querySelector(":scope > .tabbar");

export const LOGO_DARK = "media/logo-dark.png";
export const LOGO_WHITE = "media/logo-white.png";
export const logoSrc = () => (active?.def.theme === "dark" ? LOGO_WHITE : LOGO_DARK);

/* ------------------------------------------------------------------ 畫面 */

/**
 * Screen({ title, back, brand, left, right, body, cta, root, navbar, className, onBack })
 *  - root: 分頁的第一層（看得到分頁列）
 *  - back: 左上角放返回鍵；brand: 左上角放 ZOARÉ 字標（圖檔）
 *  - right: 右上角的節點（通常是 .icon-btn）
 *  - cta: 貼底玻璃列裡的內容（這個畫面唯一的主要按鈕放這裡）
 */
export function Screen({ title = "", back = false, onBack, brand = false, left = null, right = null, body = null, cta = null, root = false, navbar = true, className = "" } = {}) {
  const scroll = html`<div class="screen-scroll">${body}</div>`;
  let bar = null;
  if (navbar) {
    const leftNode = back
      ? html`<button class="icon-btn" type="button" aria-label="返回" @click=${() => (onBack ? onBack() : nav.pop())}>${icon("chev-l")}</button>`
      : brand
        ? html`<span class="nav-brand"><img class="logo" src=${logoSrc()} alt="ZOARÉ"></span>`
        : left;
    bar = html`<header class="navbar">
      <div class="nav-left">${leftNode}</div>
      <h1 class="nav-title" aria-hidden=${title ? null : "true"}>${title}</h1>
      <div class="nav-right">${right}</div>
    </header>`;
    scroll.addEventListener("scroll", () => bar.classList.toggle("is-scrolled", scroll.scrollTop > 6), { passive: true });
  }
  // 背景的光跟著內容慢慢往上移（視差）；變數只設在 .aurora 上，不會牽動整個畫面重算
  scroll.addEventListener("scroll", () => {
    const a = document.querySelector("#device > .aurora");
    if (a) a.style.setProperty("--scroll", String(Math.min(scroll.scrollTop, 480)));
  }, { passive: true });
  const el = html`<section class="screen ${root ? "is-root" : ""} ${navbar ? "has-navbar" : "no-navbar"} ${cta ? "has-cta" : ""} ${className}">
    ${scroll}
    ${bar}
    ${cta ? html`<footer class="cta-bar glass glass-strong">${cta}</footer>` : null}
  </section>`;
  el.scrollEl = scroll;
  return el;
}

function ErrorScreen(route, err) {
  return Screen({
    title: "這一頁打不開",
    back: (active?.stacks[active.tabId]?.length || 0) > 1,
    root: (active?.stacks[active.tabId]?.length || 0) <= 1,
    body: html`<div class="section"><div class="empty">${icon("alert")}<p class="t-title">這一頁載入失敗</p><p class="t-caption">${route}：${String(err?.message || err)}</p></div></div>`,
  });
}

/* ------------------------------------------------------------------ 換頁 */

const KIND = {
  push: ["enter-push", "exit-push"],
  pop: ["enter-pop", "exit-pop"],
  tab: ["enter-tab", "exit-tab"],
  app: ["enter-rise", "exit-fall"],
};
const ALL_FX = Object.values(KIND).flat();

function stack() { return active.stacks[active.tabId]; }
function top() { const s = stack(); return s[s.length - 1]; }

async function render(entry) {
  const def = active.def;
  try {
    const load = def.routes[entry.route];
    if (!load) throw new Error("沒有這個畫面");
    const mod = await load();
    const el = await mod.default({ params: entry.params || {}, nav });
    if (!(el instanceof HTMLElement)) throw new Error("畫面沒有回傳內容");
    return el;
  } catch (err) {
    console.error(`[nav] ${entry.route}`, err);
    return ErrorScreen(entry.route, err);
  }
}

function saveScroll() {
  const el = active?.shown;
  if (el?.__entry && el.scrollEl) el.__entry.scrollTop = el.scrollEl.scrollTop;
}

function chrome() {
  const d = device();
  const def = active.def;
  const depth = stack().length;
  const hasTabs = !!def.tabs?.length;
  d.classList.toggle("has-tabbar", hasTabs);
  d.classList.toggle("tabbar-hidden", !hasTabs || depth > 1);
  const bar = tabbarEl();
  if (hasTabs) {
    const i = def.tabs.findIndex((t) => t.id === active.tabId);
    bar.querySelector(".tab-lens")?.style.setProperty("--i", String(Math.max(0, i)));
    for (const b of bar.querySelectorAll(".tab")) {
      const on = b.dataset.tab === active.tabId;
      b.classList.toggle("is-on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    }
  }
}

async function show(entry, kind, { hero } = {}) {
  const token = ++active.token;
  const mine = active;
  const el = await render(entry);
  if (active !== mine || token !== active.token) return;
  const st = stackEl();
  const old = active.shown;
  el.__entry = entry;
  if (kind === "pop" && old) st.insertBefore(el, old); else st.append(el);
  if (el.scrollEl && entry.scrollTop) el.scrollEl.scrollTop = entry.scrollTop;
  active.shown = el;
  chrome();
  const animated = kind && old && !reduced();
  if (animated) {
    const [inCls, outCls] = KIND[kind];
    el.classList.add(inCls);
    old.classList.add(outCls);
    old.style.pointerEvents = "none";
    setTimeout(() => { old.remove(); old.onDestroy?.(); el.classList.remove(...ALL_FX); }, kind === "tab" ? 280 : 460);
  } else if (old) {
    old.remove();
    old.onDestroy?.();
  }
  if (hero && animated) {
    const to = el.querySelector("[data-hero]");
    if (to) heroTransition(hero.rect, to, hero.src);
  }
  el.onShow?.();
}

function lock(ms = 320) {
  if (active.locked) return false;
  active.locked = true;
  setTimeout(() => { if (active) active.locked = false; }, ms);
  return true;
}

export const nav = {
  /** 往下一層。opts.hero＝被點的那張商品圖（<img>），會長成下一頁標了 data-hero 的大圖 */
  push(route, params = {}, opts = {}) {
    if (!active || !lock()) return;
    closeAllSheets();
    saveScroll();
    const entry = { route, params, scrollTop: 0 };
    stack().push(entry);
    let hero = null;
    if (opts.hero instanceof HTMLImageElement && opts.hero.currentSrc) hero = { rect: opts.hero.getBoundingClientRect(), src: opts.hero.currentSrc };
    return show(entry, hero ? "tab" : "push", { hero });
  },
  /** 回上一層；已經在第一層就不動 */
  pop() {
    if (!active || stack().length <= 1 || !lock()) return;
    closeAllSheets();
    stack().pop();
    return show(top(), "pop");
  },
  /** 換掉目前這一層（例如結帳完成 → 訂單頁） */
  replace(route, params = {}) {
    if (!active) return;
    closeAllSheets();
    const s = stack();
    s[s.length - 1] = { route, params, scrollTop: 0 };
    return show(top(), "tab");
  },
  /** 切分頁；點目前的分頁＝回到那個分頁的第一層 */
  tab(id, params) {
    if (!active) return;
    const t = active.def.tabs.find((x) => x.id === id);
    if (!t) return;
    closeAllSheets();
    saveScroll();
    if (active.tabId === id) {
      const s = stack();
      if (s.length > 1) { s.length = 1; if (params) s[0].params = params; return show(s[0], "pop"); }
      if (params) { s[0].params = params; s[0].scrollTop = 0; return show(s[0], null); }
      active.shown?.scrollEl?.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
      return;
    }
    active.tabId = id;
    if (!active.stacks[id]) active.stacks[id] = [{ route: t.route, params: params || {}, scrollTop: 0 }];
    else if (params) { active.stacks[id].length = 1; active.stacks[id][0].params = params; active.stacks[id][0].scrollTop = 0; }
    return show(top(), "tab");
  },
  /** 原地重畫目前這個畫面（資料變了、但不想換頁時用），捲動位置不變、不重播進場動畫 */
  async refresh() {
    if (!active) return;
    saveScroll();
    const entry = top();
    const token = ++active.token;
    const mine = active;
    const el = await render(entry);
    if (active !== mine || token !== active.token) return;
    el.classList.add("no-fx");
    el.__entry = entry;
    const old = active.shown;
    if (old) { old.replaceWith(el); old.onDestroy?.(); } else stackEl().append(el);
    if (el.scrollEl) {
      el.scrollEl.scrollTop = entry.scrollTop || 0;
      el.querySelector(".navbar")?.classList.toggle("is-scrolled", el.scrollEl.scrollTop > 6);
    }
    active.shown = el;
    chrome();
    el.onShow?.();
  },
  /** 分頁上的數字（購物車幾件、等你幾件）；0 或空＝不顯示 */
  badge(tabId, n) {
    const b = tabbarEl()?.querySelector(`.tab[data-tab="${tabId}"] .count`);
    if (!b) return;
    const show = Number(n) > 0;
    if (show && b.textContent !== String(n) && !b.hidden) { b.classList.remove("is-bump"); void b.offsetWidth; b.classList.add("is-bump"); }
    b.textContent = show ? String(n) : "";
    b.hidden = !show;
  },
  /** 分頁按鈕的元素（讓東西「飛」過去用） */
  tabEl(tabId) { return tabbarEl()?.querySelector(`.tab[data-tab="${tabId}"]`) || null; },
  get route() { return active ? top().route : null; },
  get params() { return active ? top().params : null; },
  get tabId() { return active?.tabId || null; },
  get depth() { return active ? stack().length : 0; },
  get appId() { return active?.def.id || null; },
};

/* ------------------------------------------------------------------ app */

/** registerApp({ id, theme: "light"|"dark", tabs: [{id,label,icon,route,main?}], routes: {name: () => import(...)}, home?: route, onOpen?, onClose? }) */
export function registerApp(def) { apps.set(def.id, def); }

function buildTabbar(def) {
  const bar = tabbarEl();
  if (!def.tabs?.length) { bar.hidden = true; bar.replaceChildren(); return; }
  bar.hidden = false;
  bar.style.setProperty("--n", String(def.tabs.length));
  bar.setAttribute("aria-label", "主要分頁");
  bar.replaceChildren(
    html`<i class="tab-lens" style="--n:${def.tabs.length}"></i>`,
    ...def.tabs.map((t) => html`<button class="tab ${t.main ? "tab-main" : ""}" type="button" data-tab=${t.id} aria-label=${t.main ? t.label : null}>${icon(t.icon)}<span>${t.label}</span><b class="count" hidden></b></button>`),
  );
  for (const b of bar.querySelectorAll(".tab")) b.addEventListener("click", () => nav.tab(b.dataset.tab));
}

/** 打開某個 app（客人版／調度台／入口） */
export async function openApp(id, { tab, params } = {}) {
  const def = apps.get(id);
  if (!def) throw new Error(`沒有這個 app：${id}`);
  closeAllSheets();
  const d = device();
  const prev = active;
  const old = prev?.shown;
  // 離開上一個 app：讓它把自己的計時器停掉
  if (prev && prev.def.id !== def.id) { try { await prev.def.onClose?.(); } catch (e) { console.error(e); } }
  d.classList.remove("theme-light", "theme-dark");
  d.classList.add(`theme-${def.theme || "light"}`);
  d.dataset.app = def.id;
  document.getElementById("stage")?.classList.toggle("is-dark", def.theme === "dark");
  try { window.dispatchEvent(new CustomEvent("zoare:theme", { detail: def.theme || "light" })); } catch { /* 忽略 */ }
  const tabId = tab || def.tabs?.[0]?.id || "main";
  const route = def.tabs?.length ? def.tabs.find((t) => t.id === tabId).route : def.home;
  active = { def, stacks: { [tabId]: [{ route, params: params || {}, scrollTop: 0 }] }, tabId, shown: old || null, token: 0, locked: false };
  buildTabbar(def);
  await def.onOpen?.();
  await show(top(), old ? "app" : null);
  // 讓外面知道現在開的是哪個 app（main.js 用它更新網址後面的 #shop／#console）
  try { window.dispatchEvent(new CustomEvent("zoare:app", { detail: def.id })); } catch { /* 忽略 */ }
  // 背景預先載入其他畫面，之後換頁才順
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  idle(() => { for (const load of Object.values(def.routes)) { try { load().catch(() => {}); } catch { /* 忽略 */ } } });
}

export const currentApp = () => active?.def || null;
