// ZOARÉ app — 骨架：畫面（Screen）、換頁（nav）、分頁列、切換 app
//
// 一個「app」＝一組分頁＋一組路由，例如客人版（shop）與調度台（console）。
// 每個畫面是一個模組，default export 一個函式，回傳 Screen({...})：
//
//   import { html } from "../core/dom.js";
//   import { Screen, nav } from "../core/app.js";
//   export default function ({ params }) {
//     return Screen({ title: "購物車", back: true, body: html`<div class="section">…</div>` });      // title 會排成一整塊顏色上的大字
//   }
//
// 換頁：nav.push("shop/product", { code })｜nav.pop()｜nav.tab("cart")｜nav.replace(route, params)｜nav.refresh()
// 畫面每次出現都會重新產生（資料永遠是新的）；捲動位置由這裡記住並還原。

import { html } from "./dom.js";
import { icon } from "./icons.js";
import { closeAllSheets } from "./sheet.js";
import { heroTransition, reduced } from "./motion.js";
import { markFocus, backTo, standAt } from "./keepfocus.js";
import { near } from "./near.js";

let active = null; // { def, stacks: {tabId: entry[]}, tabId, shown, token, locked, gate }
const watchers = new Set();
/** 換到新的一頁（或原地重畫）之後叫一次，給 fn(畫面)。主畫面的 app 用它換狀態列的顏色（core/homescreen.js） */
export const onPage = (fn) => { watchers.add(fn); return () => watchers.delete(fn); };
const movers = new Set();
/** 疊了幾層、在哪個分頁有變的那一刻叫（畫面還在準備）。手機的返回鍵用（core/back.js） */
export const onMove = (fn) => { movers.add(fn); return () => movers.delete(fn); };
const paged = (el) => { for (const fn of watchers) { try { fn(el); } catch (err) { console.error(err); } } };

const device = () => document.getElementById("device");
const stackEl = () => device().querySelector(":scope > .stack");
const tabbarEl = () => device().querySelector(":scope > .tabbar");

/** 字標：每一頁的底不是白的就是淡色（選哪個顏色都一樣），所以只用黑字這一張 */
export const LOGO = "media/logo-cat.png";

/* ------------------------------------------------------------------ 畫面 */

/** 大標要多大：字少就大，字多就縮，真的放不下才排成兩行（中日文一個字算 1、英文數字算 .55） */
function mastSize(title, room) {
  const w = [...title].reduce((n, c) => n + (/[\u2e80-\uffef]/.test(c) ? 1 : 0.55), 0) * 0.965, one = room / w;
  return Math.round(one >= 28 ? Math.min(34, one) : Math.max(24, Math.min(30, (room / w) * 1.86)));
}
/** 每個分頁的大標底色：首頁＝封面色、逛逛＝檸檬黃、商城＝粉紅、購物車＝天空藍、我的＝第五頁；調度台都是封面色 */
const TAB_PG = { mall: "pink", me: "alt" };

/**
 * Screen({ title, sub, pg, mast, back, brand, left, right, body, cta, root, navbar, className, onBack })
 *  - title：這一頁的名字。會變成最上面一整塊顏色上的明體大字；捲下去之後，小的那個出現在上面的描圖紙裡
 *  - sub：大標下面的一兩句話（字串或節點）；pg：那一塊的顏色 cover｜lemon｜sky｜pink｜alt｜paper，商城還有 zone＝在講哪一區就用那一區的紙（不寫就照分頁）
 *  - mast: false：不要大標；"own"：內容裡自己有大標（商品頁、店面）；給一個節點＝大標下面再放東西（跟大標同一塊顏色）
 *  - root: 分頁的第一層（看得到分頁列）
 *  - back: 左上角放「← 上一頁的名字」；brand: 左上角放 ZOARÉ 字標（圖檔）。app 自己有名字的（openApp 的 def.brand，例如 QBI bot）就放那個字
 *  - right: 右上角的節點（通常是 .icon-btn）
 *  - cta: 貼底的購買單裡的內容（這個畫面唯一的主要按鈕放這裡）
 */
export function Screen({ title = "", sub = null, pg, mast = true, back = false, onBack, brand = false, left = null, right = null, body = null, cta = null, root = false, navbar = true, className = "" } = {}) {
  const page = pg || (active?.def.id === "shop" && TAB_PG[active.tabId]) || "cover";
  const big = navbar && !!title && mast !== false && mast !== "own";
  const room = Math.min(device()?.clientWidth || 390, 480) - 40;
  const head = big ? html`<header class=${`mast pg-${page} grain`}><h1 class="mast-t" style=${`--mast:${mastSize(title, room)}px`}>${title}</h1>${sub ? html`<div class="mast-sub">${sub}</div>` : null}${mast instanceof Node ? mast : null}</header>` : null;
  const scroll = html`<div class="screen-scroll">${head}${body}</div>`;
  near(scroll);
  let bar = null, sync = null;
  if (navbar) {
    const s = active ? stack() : [], prev = s[s.length - 2];
    const from = prev?.title || (prev && s.length === 2 && active.def.tabs?.find((t) => t.id === active.tabId)?.label) || "返回";
    const leftNode = back
      ? html`<button class="nav-back" type="button" aria-label=${from === "返回" ? "返回" : `返回${from}`} @click=${() => (onBack ? onBack() : nav.pop())}>${icon("arrow-l")}<span>${from}</span></button>`
      : brand
        ? html`<span class="nav-brand">${active?.def.brand ? html`<b class="wordmark">${active.def.brand}</b>` : html`<img class="logo" src=${LOGO} alt="ZOARÉ">`}</span>`
        : wayBack() ? html`<button class="icon-btn is-plain nav-home" type="button" aria-label=${`返回${tabOf(wayBack()).label}`} @click=${() => nav.back()}>${icon("arrow-l")}</button>${left}` : left;
    const name = big || mast === "own" ? html`<div class="nav-title" aria-hidden="true">${title}</div>` : title ? html`<h1 class="nav-title">${title}</h1>` : html`<div class="nav-title"></div>`;
    bar = html`<header class=${`navbar ${big || pg ? `pg-${page}` : ""}`}>
      <div class="nav-left">${leftNode}</div>
      ${name}
      <div class="nav-right">${right}</div>
    </header>`;
    const mark = scroll.querySelector(".mast-t, [data-title]");
    sync = () => {
      const y = scroll.scrollTop;
      bar.classList.toggle("is-scrolled", y > 6);
      for (const b of scroll.querySelectorAll(".sticky-bar")) b.classList.toggle("is-stuck", y > 6 && b.getBoundingClientRect().top - bar.getBoundingClientRect().top <= bar.offsetHeight + 1);
      bar.classList.toggle("is-titled", y > (mark ? mark.getBoundingClientRect().bottom - scroll.getBoundingClientRect().top + y - bar.offsetHeight + 6 : 90));
    };
    scroll.addEventListener("scroll", sync, { passive: true });
  }
  const foot = cta ? html`<footer class="cta-bar vellum">${cta}</footer>` : null;
  const el = html`<section class="screen ${root ? "is-root" : ""} ${navbar ? "has-navbar" : "no-navbar"} ${big || mast === "own" ? "has-mast" : ""} ${cta ? "has-cta" : ""} ${className}">
    ${scroll}
    ${bar}
    ${foot}
  </section>`;
  // 購買單多高，內容最下面就留多少，最後一行才不會被蓋住
  if (foot && typeof ResizeObserver === "function") new ResizeObserver(() => { if (foot.offsetHeight) el.style.setProperty("--cta-h", `${foot.offsetHeight}px`); }).observe(foot);
  el.scrollEl = scroll;
  el.syncBar = sync;
  if (root && active?.def.id === "shop") el.lens = `var(--${page}-pg)`;      // 分頁列選取的那一格，跟這一頁的紙同一個顏色（照區換紙的那幾頁自己會改）
  el.screenTitle = title;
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
  swap: ["enter-swap", "exit-swap"],
  app: ["enter-rise", "exit-fall"],
  door: ["is-door-in", "is-door-out"],      // 登入好了進去：怎麼退場由那一頁自己演（畫面的 onLeave）
};
const LASTS = { push: 460, pop: 460, tab: 280, swap: 200, app: 460, door: 660 };   // 動畫多久（和 css/motion.css 一樣）
const ALL_FX = Object.values(KIND).flat();

/** 分頁。id 是分頁自己，或它的另一面（tabs 的 also）：例如「進度」這個分頁有「樹狀圖」和「排程」兩面 */
const tabOf = (id) => active?.def.tabs.find((t) => t.id === id || t.also?.includes(id));
/** 這個分頁上次看的是哪一面：點分頁列的時候留在那一面 */
const faceOf = (t) => { const r = active.stacks[t.id]?.[0].route; return t.also?.includes(r) ? r : t.id; };

/** 分頁的第一層按返回去哪一個分頁：剛剛從哪裡過來就回哪裡，沒有就回第一個分頁。打開 app 的時候寫了 back: true 的才有（老闆 1/2：QBI bot 要能返回） */
function wayBack() {
  if (!active?.def.back || active.gate || active.tabId === active.def.tabs[0].id || stack().length > 1) return "";
  return active.trail[active.trail.length - 1] || active.def.tabs[0].id;
}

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
  d.classList.add("has-tabbar");
  d.classList.toggle("tabbar-hidden", depth > 1 || !!active.gate);
  const bar = tabbarEl(), i = def.tabs.findIndex((t) => t.id === active.tabId);
  bar.querySelector(".tab-lens")?.style.setProperty("--i", String(Math.max(0, i)));
  bar.style.setProperty("--lens", active.shown?.lens || "");      // 這一頁自己有顏色的（首頁的紙），選取的那一格跟著走
  for (const b of bar.querySelectorAll(".tab")) {
    const on = b.dataset.tab === active.tabId;
    b.classList.toggle("is-on", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
}

/** 一開始的載入畫面（寫在入口頁裡）：第一個畫面好了就拿掉。商城的是一層紙套，往下抽開 */
function unwrap(b) {
  if (!b) return;
  if (!b.classList.contains("boot-box") || reduced() || !b.animate) { b.remove(); return; }
  b.classList.add("is-open");
  b.setAttribute("aria-hidden", "true");
  const d = device(), off = () => { b.remove(); d.classList.remove("is-unwrapping"); };
  d.classList.add("is-unwrapping");                        // 分頁列等紙套走了再上來
  setTimeout(() => d.classList.remove("is-unwrapping"), 780);
  b.animate([{ transform: "none" }, { transform: "translateY(calc(100% + 40px))" }], { duration: 980, easing: "cubic-bezier(.62,.02,.2,1)", fill: "forwards" }).finished.then(off, off);
}

async function show(entry, kind, { hero, side = 1 } = {}) {
  for (const fn of movers) fn();
  const token = ++active.token;
  const mine = active;
  const el = await render(entry);
  if (active !== mine || token !== active.token) return;
  const st = stackEl();
  const old = active.shown, held = !!old?.contains(document.activeElement);
  unwrap(st.querySelector(":scope > .boot"));
  el.__entry = entry;
  entry.title = el.screenTitle || "";
  if ((kind === "pop" || kind === "door") && old) st.insertBefore(el, old); else st.append(el);
  if (el.scrollEl && entry.scrollTop) { el.scrollEl.scrollTop = entry.scrollTop; el.syncBar?.(); }
  active.shown = el;
  chrome();
  const animated = kind && old && !reduced();
  if (animated) {
    const [inCls, outCls] = KIND[kind];
    for (const x of [el, old]) x.style.setProperty("--side", String(side));
    el.classList.add(inCls);
    old.classList.add(outCls);
    old.style.pointerEvents = "none";
    setTimeout(() => { old.remove(); old.onDestroy?.(); el.classList.remove(...ALL_FX); }, LASTS[kind]);
  } else if (old) {
    old.remove();
    old.onDestroy?.();
  }
  if (kind === "door" && animated) {
    old.onLeave?.(el);
    device().classList.add("is-unwrapping");                 // 分頁列等那一頁退完了再上來
    setTimeout(() => device().classList.remove("is-unwrapping"), LASTS.door);
  }
  if (hero && animated) {
    const to = el.querySelector("[data-hero]");
    if (to) heroTransition(hero.img, to);
  }
  // 游標（旁白、鍵盤）本來停在舊的畫面裡：往回走停回剛剛點的那一顆，往前走停到新畫面的大標，旁白會唸出現在是哪一頁
  if (held && !((kind === "pop" || kind === "door") && backTo(entry.mark, el))) standAt(el);
  el.onShow?.();
  paged(el);
}

function lock(ms = 320) {
  if (active.locked) return false;
  active.locked = true;
  setTimeout(() => { if (active) active.locked = false; }, ms);
  return true;
}

export const nav = {
  /** 往下一層（翻一頁）。opts.hero＝被點的那張商品圖（<img>），翻頁的時候會從紙上飛起來，長成下一頁標了 data-hero 的大圖 */
  push(route, params = {}, opts = {}) {
    if (!active || !lock()) return;
    closeAllSheets();
    saveScroll();
    const entry = { route, params, scrollTop: 0 };
    top().mark = markFocus();
    stack().push(entry);
    const hero = opts.hero instanceof HTMLImageElement && opts.hero.currentSrc ? { img: opts.hero } : null;
    return show(entry, "push", { hero });
  },
  /** 回上一層；已經在第一層就不動。opts.door＝登入好了進去，不是往回翻 */
  pop(opts = {}) {
    if (!active || stack().length <= 1 || !lock()) return;
    closeAllSheets();
    stack().pop();
    return show(top(), opts.door ? "door" : "pop");
  },
  /** 換掉目前這一層（例如結帳完成 → 訂單頁） */
  replace(route, params = {}) {
    if (!active) return;
    closeAllSheets();
    const s = stack();
    s[s.length - 1] = { route, params, scrollTop: 0 };
    return show(top(), "swap");
  },
  /** 切分頁；點目前的分頁＝回到那個分頁的第一層。一個分頁有兩面的，寫哪一面的名字就開哪一面 */
  tab(id, params) {
    const t = active && tabOf(id);
    if (!t) return;
    closeAllSheets();
    saveScroll();
    const route = t.also?.includes(id) ? id : t.route, first = { route, params: params || {}, scrollTop: 0 };
    const s = active.stacks[t.id], turn = !!s && s[0].route !== route;      // turn：翻到這個分頁的另一面
    if (active.tabId === t.id) {
      const deep = s.length > 1;
      if (turn || params) s[0] = first;
      s.length = 1;
      if (deep) return show(s[0], "pop");
      if (turn) return show(s[0], "tab", { side: route === t.route ? -1 : 1 });
      if (params) return show(s[0], null);
      active.shown?.scrollEl?.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
      return;
    }
    const at = (x) => active.def.tabs.findIndex((y) => y.id === x), side = at(t.id) > at(active.tabId) ? 1 : -1;
    active.trail = t.id === active.def.tabs[0].id ? [] : [...active.trail.filter((x) => x !== t.id && x !== active.tabId), active.tabId];
    active.tabId = t.id;
    if (!s || turn || params) active.stacks[t.id] = [first];
    return show(top(), "tab", { side });
  },
  /** 從分頁的第一層回到剛剛那個分頁，原本看到哪一頁、捲到哪裡都還在 */
  back() {
    const to = wayBack();
    if (!to || !lock()) return;
    closeAllSheets();
    saveScroll();
    active.trail.pop();
    active.tabId = to;
    if (!stack()) active.stacks[to] = [{ route: tabOf(to).route, params: {}, scrollTop: 0 }];
    return show(top(), "tab", { side: -1 });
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
    entry.title = el.screenTitle || "";
    const old = active.shown, mark = old?.contains(document.activeElement) ? markFocus() : null;
    if (old) { old.replaceWith(el); old.onDestroy?.(); } else stackEl().append(el);
    if (el.scrollEl) {
      el.scrollEl.scrollTop = entry.scrollTop || 0;
      el.syncBar?.();
    }
    active.shown = el;
    chrome();
    backTo(mark, el);
    el.onShow?.();
    paged(el);
  },
  /** 分頁上的數字（購物車幾件、等你幾件）；0 或空＝不顯示 */
  badge(tabId, n) {
    const b = active && tabbarEl().querySelector(`.tab[data-tab="${tabId}"] .count`);
    if (!b) return;
    const show = Number(n) > 0;
    if (show && b.textContent !== String(n) && !b.hidden) { b.classList.remove("is-bump"); void b.offsetWidth; b.classList.add("is-bump"); }
    b.textContent = show ? String(n) : "";
    b.hidden = !show;
  },
  /** 分頁按鈕的元素（讓東西「飛」過去用） */
  tabEl(tabId) { return tabbarEl()?.querySelector(`.tab[data-tab="${tabOf(tabId)?.id || tabId}"]`) || null; },
  get route() { return active ? top().route : null; },
  get params() { return active ? top().params : null; },
  get tabId() { return active?.tabId || null; },
  /** 現在看到的那個畫面（翻頁的時候，正在離開的那一頁就不是了） */
  get shown() { return active?.shown || null; },
  get canBack() { return !!wayBack(); },
  get depth() { return active ? stack().length : 0; },
};

/* ------------------------------------------------------------------ 打開 app */

function buildTabbar(def) {
  const bar = tabbarEl();
  bar.hidden = false;
  bar.style.setProperty("--n", String(def.tabs.length));
  bar.setAttribute("aria-label", "主要分頁");
  bar.replaceChildren(
    html`<i class="tab-lens" style="--n:${def.tabs.length}"></i>`,
    ...def.tabs.map((t) => html`<button class="tab ${t.main ? "tab-main" : ""}" type="button" data-tab=${t.id} aria-label=${t.main ? t.label : null}>${icon(t.icon)}<span>${t.label}</span><b class="count" hidden></b></button>`),
  );
  for (const b of bar.querySelectorAll(".tab")) b.addEventListener("click", () => nav.tab(faceOf(tabOf(b.dataset.tab))));
}

/** 外框要釘住：iOS 15 看不懂 overflow: clip，打字時還是會把整個 app 往上推；推了就放回來，鍵盤收起來之後也放回來 */
let pinned = false;
function pinFrame() {
  if (pinned) return;
  pinned = true;
  const d = device(), back = (t) => { if (t.scrollTop || t.scrollLeft) t.scrollTo(0, 0); };
  d.addEventListener("scroll", (e) => { if (e.target === d || e.target.matches?.(".sheet-host")) back(e.target); }, true);
  d.addEventListener("focusout", () => setTimeout(() => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "")) return;      // 換到下一格，鍵盤還開著
    back(d);
    if (window.scrollY) window.scrollTo(0, 0);
  }, 120));
}

/**
 * 打開 app：openApp({ id, tabs: [{ id, label, icon, route, main?, also? }], routes: { 名字: () => import(...) }, onOpen? }, { tab })
 * also：這個分頁的另一面叫什麼（要跟路由同名），nav.tab("schedule") 會直接開到那一面。
 * def.back：每個分頁的第一層左上角也放返回，回到剛剛那個分頁。
 * onOpen 回傳 { route, params } 就是「還不能進去」（沒登入、連不上）：只開那一頁，沒有分頁列。
 * 客人的商城和老闆的調度台是兩個 app，各有自己的入口頁（js/main-shop.js、js/main-desk.js），一頁只開一個。
 */
export async function openApp(def, { tab } = {}) {
  closeAllSheets();
  const old = active?.shown, first = def.tabs.find((t) => t.id === tab) || def.tabs[0];
  active = { def, stacks: { [first.id]: [{ route: first.route, params: {}, scrollTop: 0 }] }, tabId: first.id, trail: [], shown: old || null, token: 0, locked: false };
  buildTabbar(def);
  pinFrame();
  const mine = active, gate = await def.onOpen?.();
  if (active !== mine) return;                                       // 等的時候又重開了一次，讓後面那次來
  if (gate?.route) { mine.gate = true; mine.stacks[first.id] = [{ route: gate.route, params: gate.params || {}, scrollTop: 0 }]; }
  // 從連結進來、要直接看某一頁（某個商品、許願）：疊在第一個分頁上面，按返回就回到首頁
  else if (gate?.push && def.routes[gate.push.route]) mine.stacks[first.id].push({ route: gate.push.route, params: gate.push.params || {}, scrollTop: 0 });
  await show(top(), old ? "app" : null);
  // 背景預先載入其他畫面，之後換頁才順
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
  idle(() => { for (const load of Object.values(def.routes)) { try { load().catch(() => {}); } catch { /* 忽略 */ } } });
}
/** 從頭來過（重設示範資料、刪除帳號之後）：每個分頁都回到第一層，停在第一個分頁 */
export const restart = () => openApp(active.def);
