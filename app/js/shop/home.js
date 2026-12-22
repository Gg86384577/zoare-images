// 客人版 — 首頁
// 最上面選「批發｜代購｜女裝批發」，下面的內容跟著換：
//   批發：問候＋一句現在的狀況 → 三張主打卡 → 怎麼買三步驟 → 湊單進度 → 分類 → 快結單 → 新品 → 熱賣排行 → 跳樓大拍賣
//   代購：代購是什麼 → 兩種買法 → 開放中／即將開放／已結束 → 費用怎麼算
//   女裝批發：主視覺 → 有標價／私訊報價 → 兩欄穿搭照
// 這個檔的最下面還放了「逛的這幾個畫面」共用的小零件（頁點、購物車鈕、複製 LINE ID…），商品頁、湊單頁、怎麼買都從這裡拿。

import { html, clamp } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { reduced, bump, countUp, flyTo, flip } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { session, setLine, poolNow, poolsNow, listOrders, cartCount, cartQty } from "../data/session.js";
import { listItems, catsOf, hotItems, freshItems, closingSoon, clearance, catalogReady, loadCatalog } from "../data/catalog.js";
import { priceOf, unitOf, vipSave, dgState, shipFee, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { lineOf, tierNow, openItem, toneOf, TierTag, Countdown, PriceText, ProductCard, MiniCard, PoolBar, LineSwitch, SectionHead } from "./parts.js";

const DAY = 86400000;

export default function Home() {
  let host;                    // 跟著「批發｜代購｜女裝」換的那一塊
  let patchers = [];           // 訂單、湊單進度有變時，要原地更新的小塊
  let boundary = 0;            // 代購：下一個「開放／結單」的時間點，到了就重畫清單

  const el = Screen({
    brand: true,
    root: true,
    className: "sb sb-home",
    right: html`<button class="icon-btn" type="button" aria-label="搜尋商品" @click=${() => nav.tab("browse", { focus: true })}>${icon("search")}</button>`,
    body: html`
      <div class="section hm-switch fx-rise">${LineSwitch({ onChange: (id) => swap(id) })}</div>
      <div class="hm-body" ref=${(x) => { host = x; }}></div>`,
  });

  /** 畫出某一條線的內容 */
  function paint(line) {
    patchers = [];
    clearTimeout(boundary);
    const ctx = { onPatch: (fn) => patchers.push(fn), refresh: () => paint(session.get().line) };
    const content = line === "daigou" ? Daigou(ctx) : line === "women" ? Women(ctx) : Wholesale(ctx);
    host.replaceChildren(content);
    if (line === "daigou") {
      // 代購的清單照時間分組；到了下一個開放／結單的時間就重畫一次
      const now = Date.now();
      const next = listItems({ line: "daigou" }).flatMap((it) => [it.dg?.openAt, it.dg?.closeAt]).filter((t) => t && t > now).sort((a, b) => a - b)[0];
      if (next) boundary = setTimeout(() => { if (el.isConnected) paint("daigou"); }, Math.min(next - now + 500, 2 ** 31 - 1));
    }
    afterPaint();
  }

  /** 換線：舊的淡出、新的依序進場 */
  function swap(line) {
    el.classList.remove("no-fx");
    if (reduced()) { paint(line); return; }
    host.classList.add("is-leaving");
    setTimeout(() => { host.classList.remove("is-leaving"); el.scrollEl.scrollTop = 0; paint(line); }, 160);
  }

  /** 放上畫面後：進度條從 0 長出來、數字跳動 */
  function afterPaint() {
    if (!el.isConnected) return;
    const quiet = el.classList.contains("no-fx");
    if (!quiet) growBars(host);
    for (const n of host.querySelectorAll("[data-count]")) countUp(n, Number(n.dataset.count), { from: quiet ? Number(n.dataset.count) : 0, fmt: n.dataset.money ? nt : undefined });
  }

  if (!catalogReady()) { host.replaceChildren(EmptyCatalog()); return el; }
  paint(session.get().line);
  el.onShow = afterPaint;

  // 會員等級變了就整頁重畫；訂單、湊單進度變了只更新那幾小塊
  let last = session.get();
  const off = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (!el.isConnected) return;
    if (s.user.tier !== prev.user.tier || s.user.name !== prev.user.name) { nav.refresh(); return; }
    if (s.orders !== prev.orders || s.pools !== prev.pools || s.cart !== prev.cart) for (const fn of patchers) fn();
  });
  el.onDestroy = () => { off(); clearTimeout(boundary); };
  return el;
}

/* ================================================================== 批發 */

/** 首頁那句「現在的狀況」：有訂單就講訂單，沒有就請他去逛 */
function statusOf() {
  const orders = listOrders();
  const pooling = orders.filter((o) => o.status === "已付款" && o.groups?.some((g) => g.state === "pool")).length;
  const unpaid = orders.filter((o) => o.status === "待付款").length;
  const arrived = orders.filter((o) => o.status === "已到貨").length;
  const ordered = orders.filter((o) => o.status === "已叫貨").length;
  const parts = [];
  if (pooling) parts.push(`${pooling} 張單在湊單中`);
  if (unpaid) parts.push(`${unpaid} 張等你付款`);
  if (arrived) parts.push(`${arrived} 張到台灣了`);
  if (ordered) parts.push(`${ordered} 張已經叫貨`);
  if (!parts.length) return { text: "目前沒有進行中的訂單，先逛逛新品吧", dot: "dot-wait", go: () => nav.tab("browse", { sort: "new" }) };
  return { text: `你有 ${parts.slice(0, 2).join("、")}`, dot: pooling ? "dot-run is-live" : unpaid ? "dot-need" : "dot-ok", go: () => nav.push("orders") };
}

function Wholesale({ onPatch }) {
  const tier = tierNow();
  const user = session.get().user;
  const all = listItems({ line: "jp" });
  const closing = closingSoon(8);
  const fresh = freshItems("jp", 10);
  const hot = hotItems("jp", 6);
  const clr = clearance();
  const cats = catsOf("jp").filter((c) => c.id !== "clr");

  /* ---- 問候＋現在的狀況 ---- */
  const statusHost = html`<div></div>`;
  const paintStatus = () => {
    const st = statusOf();
    statusHost.replaceChildren(html`<button class="hm-status glass press" type="button" @click=${st.go}>
      <i class="dot ${st.dot}"></i><span class="grow t-name clamp-1">${st.text}</span>${icon("chev-r", "ic-sm")}
    </button>`);
  };
  paintStatus();
  onPatch(paintStatus);

  /* ---- 三張主打卡 ---- */
  const heroes = [];
  const soon = closing[0];
  if (soon) {
    let img;
    heroes.push(html`<button class="hm-hero glass glass-float press" type="button" @click=${() => openItem(soon, img)}>
      <span class="hm-orb" aria-hidden="true"></span>
      <span class="col g2 hm-hero-copy">
        <span class="row g1 t-caption t-strong t-warn">${icon("clock", "ic-xs")}最快結單</span>
        ${Countdown(soon.deadline, { cls: "hm-big" })}
        <span class="t-caption t-strong clamp-2">${soon.name}</span>
        <span class="row g2 hm-hero-foot">${PriceText(soon, { tier, vipHint: false })}<span class="t-caption t-2 nowrap">${unitShort(soon)}</span></span>
      </span>
      <span class="pcard-img tone-${toneOf(soon)} ${soon.photo ? "is-photo" : ""} hm-art"><img src=${soon.img} alt="" ref=${(x) => { img = x; }} /></span>
    </button>`);
  }
  const week = all.filter((it) => Date.now() - it.added <= 7 * DAY);
  const recent = week.length >= 3 ? week : all.filter((it) => Date.now() - it.added <= 30 * DAY);
  if (recent.length) {
    const pics = [...recent].sort((a, b) => b.added - a.added).slice(0, 4);
    heroes.push(html`<button class="hm-hero glass glass-float press" type="button" @click=${() => nav.tab("browse", { sort: "new" })}>
      <span class="hm-orb is-b" aria-hidden="true"></span>
      <span class="col g2 hm-hero-copy">
        <span class="row g1 t-caption t-strong t-action">${icon("sparkle", "ic-xs")}${week.length >= 3 ? "這週新上架" : "最近新上架"}</span>
        <span class="hm-big"><span class="num t-grad" data-count=${recent.length}>${recent.length}</span> 款</span>
        <span class="t-caption t-2 clamp-2">${[...new Set(pics.map((p) => p.series))].slice(0, 3).join("、")}都有新款</span>
        <span class="row g1 t-caption t-strong t-action hm-hero-foot">看新品${icon("arrow-r", "ic-xs")}</span>
      </span>
      <span class="hm-collage" aria-hidden="true">${pics.map((p, i) => html`<span class="pcard-img tone-${toneOf(p)} ${p.photo ? "is-photo" : ""}" style=${`--i:${i}`}><img src=${p.img} alt="" /></span>`)}</span>
    </button>`);
  }
  const saves = all.map((it) => vipSave(it)).filter((n) => n > 0);
  if (saves.length) {
    const best = Math.max(...saves);
    const eg = hot.find((it) => vipSave(it) > 0) || all.find((it) => vipSave(it) > 0);
    heroes.push(html`<button class="hm-hero hm-vip press" type="button" @click=${() => nav.push("member")}>
      <span class="hm-orb is-c" aria-hidden="true"></span>
      <span class="col g2 hm-hero-copy">
        <span class="row g1 t-caption t-strong">${icon("crown", "ic-xs")}${tier === "vip" ? "你用的是 VIP 價，每個最多省" : "VIP 每個最多再省"}</span>
        <span class="hm-big num" data-count=${best} data-money="1">${nt(best)}</span>
        <span class="col"><span class="t-caption clamp-1">${eg.name}</span><span class="t-caption t-strong num">${nt(priceOf(eg, "none"))} → VIP ${nt(priceOf(eg, "vip"))}</span></span>
        <span class="row g1 t-caption t-strong hm-hero-foot">${tier === "vip" ? "看我的會員" : "沒有門檻，1 件也能下單"}${icon("arrow-r", "ic-xs")}</span>
      </span>
      <span class="pcard-img tone-${toneOf(eg)} ${eg.photo ? "is-photo" : ""} hm-art"><img src=${eg.img} alt="" /></span>
    </button>`);
  }
  const rail = html`<div class="hscroll hs-room hm-heroes" aria-label="主打，可以左右滑">${heroes}</div>`;

  /* ---- 湊單進度：先放你付款的單在的那幾組，不夠再補最快湊滿的 ---- */
  const poolHost = html`<div class="card hm-pools"></div>`;
  const pickPools = () => {
    const mine = myPools();
    const open = poolsNow().filter((p) => p.kind !== "small" && p.pct < 100).sort((a, b) => b.pct - a.pct);
    const ids = [...new Set([...[...mine.keys()].filter((id) => mine.get(id) === "paid"), ...[...mine.keys()].filter((id) => mine.get(id) === "wait"), ...open.map((p) => p.id)])].slice(0, 3);
    return ids.map((id) => ({ pool: poolNow(id), mine: mine.get(id) })).filter((x) => x.pool);
  };
  let shown = "";
  const paintPools = () => {
    const rows = pickPools();
    const key = rows.map((r) => r.pool.id + (r.mine || "")).join();
    if (key === shown) { for (const r of rows) syncPoolBar(poolHost.querySelector(`[data-pool="${r.pool.id}"]`), r.pool); return; }
    shown = key;
    poolHost.replaceChildren(...rows.map((r) => html`<button class="hm-pool" type="button" @click=${() => nav.push("pools")}>
      ${PoolBar(r.pool, { compact: true })}
      <span class="row g1 t-micro ${r.mine === "paid" ? "t-ok" : r.mine === "wait" ? "t-need" : "t-2"}">${r.mine === "paid" ? html`${icon("check", "ic-xs")}你付款的單在這組` : r.mine === "wait" ? html`${icon("clock", "ic-xs")}你有一張單，付款後就算進這組` : "湊滿就向日本叫貨，約 2–3 週到"}</span>
    </button>`));
  };
  paintPools();
  onPatch(paintPools);
  const hasMine = myPools().size > 0;

  /* ---- 快結單：小卡下面多一顆倒數 ---- */
  const closingCard = (it) => {
    const card = MiniCard(it, { tier });
    card.querySelector(".pcard-body").append(html`<span class="badge badge-hot hm-count">${icon("clock")}${Countdown(it.deadline)}</span>`);
    return card;
  };

  /* ---- 熱賣排行：商品卡左下角加名次 ---- */
  const rankCard = (it, i) => {
    const card = ProductCard(it, { tier });
    card.querySelector(".pcard-img").append(html`<span class="rank" aria-label=${`第 ${i + 1} 名`}>${i + 1}</span>`);
    return card;
  };

  return html`
    <div class="section hm-hello fx-stagger">
      <div class="row g3"><h2 class="t-display clamp-1">嗨，${user.name}</h2>${TierTag(tier)}</div>
      ${statusHost}
    </div>

    <div class="section section-tight fx-rise" style="--i:2">
      ${rail}
      ${Pager(rail, { label: "主打" })}
    </div>

    <div class="section fx-rise" style="--i:3">
      <button class="card hm-how press" type="button" @click=${() => nav.push("help")}>
        <span class="row between g3"><span class="t-name t-strong">第一次來？三步驟就買好</span><span class="row g1 t-caption t-strong t-action nowrap">看圖解${icon("chev-r", "ic-xs")}</span></span>
        ${Steps([
          { icon: "bag", label: "選商品", note: "看好一次要買幾個" },
          { icon: "coin", label: "付款後開始湊單", note: "先付款的排前面" },
          { icon: "plane", label: "湊滿向日本叫貨", note: "約 2–3 週到台灣" },
        ], { flow: true })}
      </button>
    </div>

    <div class="section fx-rise" style="--i:4">
      ${SectionHead("湊單進度", { sub: hasMine ? "你的單在這幾組，付款後才算進進度" : "現在最快湊滿的幾組", more: "看全部", onMore: () => nav.push("pools") })}
      ${poolHost}
    </div>

    <div class="section fx-rise" style="--i:5">
      ${SectionHead("分類")}
      <div class="grid-4 hm-cats">
        ${cats.slice(0, 7).map((c) => html`<button class="hm-cat press" type="button" @click=${() => nav.tab("browse", { cat: c.id })}>
          <span class="pcard-img tone-${toneOf(c)} hm-cat-img"><img src=${c.img} alt="" loading="lazy" /></span>
          <span class="t-micro t-strong clamp-2">${c.name}</span>
        </button>`)}
        <button class="hm-cat press" type="button" @click=${() => nav.tab("browse", { cat: "" })}>
          <span class="hm-cat-img hm-cat-all">${icon("grid")}</span>
          <span class="t-micro t-strong clamp-1">全部 ${all.length} 款</span>
        </button>
      </div>
    </div>

    ${closing.length ? html`<div class="section fx-rise" style="--i:6">
      ${SectionHead("快結單", { sub: "時間到就收單，這一批就買不到了", more: "看全部", onMore: () => nav.tab("browse", { sort: "closing" }) })}
      <div class="hscroll hs-room">${closing.map(closingCard)}</div>
    </div>` : null}

    <div class="section fx-rise" style="--i:7">
      ${SectionHead("新品", { sub: "最新上架的排前面", more: "看全部", onMore: () => nav.tab("browse", { sort: "new" }) })}
      <div class="hscroll hs-room">${fresh.map((it) => MiniCard(it, { tier }))}</div>
    </div>

    <div class="section fx-rise" style="--i:8">
      ${SectionHead("熱賣排行", { sub: "大家最近買最多", more: "看全部", onMore: () => nav.tab("browse", { sort: "hot" }) })}
      <div class="pgrid">${hot.map(rankCard)}</div>
    </div>

    ${clr.length ? html`<div class="section fx-rise" style="--i:9">
      <button class="hm-clr press" type="button" @click=${() => nav.tab("browse", { clr: true })}>
        <span class="col g1 grow">
          <span class="row g1 t-caption t-strong">${icon("bolt", "ic-xs")}限量・賣完就沒有</span>
          <span class="t-heading">跳樓大拍賣</span>
          <span class="t-caption">專區混搭滿 ${CLR_MIN} 件就能買，不用湊單、不用會員</span>
        </span>
        <span class="hm-stack" aria-hidden="true">${clr.slice(0, 3).map((it) => html`<img class="thumb" src=${it.img} alt="" loading="lazy" />`)}</span>
        ${icon("chev-r", "ic-sm")}
      </button>
    </div>` : null}`;
}

/* ================================================================== 代購 */

/** 這個款式（或整個商品）你還能買幾個；沒限量回傳 null */
export function dgLeft(item, variantId) {
  const v = item.dg?.variants?.find((x) => x.id === variantId);
  const bought = (test) => listOrders({ line: "daigou" }).filter((o) => o.status !== "已取消").flatMap((o) => o.lines).filter((l) => l.id === item.id && test(l)).reduce((n, l) => n + l.qty, 0);
  if (variantId) return v?.limit ? Math.max(0, v.limit - bought((l) => l.variant === v.name)) : null;
  return item.dg?.totalLimit ? Math.max(0, item.dg.totalLimit - bought(() => true)) : null;
}

/** 限量的一句話：「每人每款限 1 個」「這次每人最多 30 個」；沒限量就空字串 */
export function dgLimitText(item) {
  const per = Math.min(...(item.dg?.variants || []).map((v) => v.limit || Infinity));
  if (item.dg?.totalLimit) return `每人最多 ${item.dg.totalLimit} 個`;
  if (Number.isFinite(per)) return item.dg.variants.length > 1 ? `每人每款限 ${per} 個` : `每人限 ${per} 個`;
  return "";
}

function Daigou() {
  const items = listItems({ line: "daigou" });
  const by = { open: [], soon: [], closed: [] };
  for (const it of items) by[dgState(it)].push(it);
  by.open.sort((a, b) => (a.dg.closeAt || Infinity) - (b.dg.closeAt || Infinity));
  const pics = items.slice(0, 3);

  const row = (it, state) => {
    let img;
    const self = it.dg?.mode === "self";
    const limit = dgLimitText(it);
    const inCart = (it.dg?.variants || []).reduce((n, v) => n + cartQty(it.id, { variant: v.id }), 0);
    return html`<button class="hm-dg ${state === "closed" ? "is-closed" : ""} press" type="button" @click=${() => openItem(it, img)}>
      <span class="pcard-img tone-${toneOf(it)} ${it.photo ? "is-photo" : ""} hm-dg-img"><img src=${it.img} alt="" loading="lazy" ref=${(x) => { img = x; }} /></span>
      <span class="col g1 grow">
        <span class="t-name clamp-2">${it.name}</span>
        ${PriceText(it, { vipHint: false })}
        <span class="row g2 wrap">
          <span class="badge badge-action">${self ? "只收代購費・商品自己買" : "商品款，已含代買"}</span>
          ${state === "open" && it.dg.closeAt ? html`<span class="badge badge-hot">${icon("clock")}${Countdown(it.dg.closeAt, { prefix: "結單 " })}</span>` : null}
          ${state === "open" && !it.dg.closeAt ? html`<span class="badge badge-now">開放中</span>` : null}
          ${state === "soon" ? html`<span class="badge badge-pre">${icon("clock")}${Countdown(it.dg.openAt, { prefix: "再 ", done: "開放了" })} 開放</span>` : null}
          ${state === "closed" ? html`<span class="badge badge-mute">已結單</span>` : null}
          ${limit && state !== "closed" ? html`<span class="badge badge-mute">${limit}</span>` : null}
          ${inCart ? html`<span class="badge badge-action">已選 ${inCart} 個</span>` : null}
        </span>
      </span>
      ${icon("chev-r", "ic-sm")}
    </button>`;
  };
  const block = (title, sub, list, state) => (list.length ? html`<div class="section fx-rise">
    ${SectionHead(title, { sub })}
    <div class="card hm-dg-list">${list.map((it) => row(it, state))}</div>
  </div>` : null);

  return html`
    <div class="section hm-lead fx-stagger">
      <span class="t-over">日本・韓國代購</span>
      <h2 class="t-display">限定款、搶購款，<span class="t-grad">我們幫你買回來</span></h2>
      <p class="t-body t-2">挑好款式、先付第一筆，買到後寄回台灣；到貨秤重再補運費，7-11 取貨。</p>
      <div class="hm-fan" aria-hidden="true">${pics.map((p, i) => html`<span class="pcard-img tone-${toneOf(p)} ${p.photo ? "is-photo" : ""}" style=${`--i:${i}`}><img src=${p.img} alt="" /></span>`)}</div>
    </div>

    <div class="section fx-rise" style="--i:3">
      ${SectionHead("兩種買法", { sub: "每個商品會寫清楚是哪一種" })}
      <div class="card hm-way">
        <span class="mono is-on">幫</span>
        <div class="col g1 grow">
          <span class="t-title">幫我買</span>
          <span class="t-caption t-2">我們替你下單、搶購；沒買到全額退。</span>
          <div class="hm-pay"><span class="badge badge-action">現在付</span><span class="t-caption t-strong">商品款（已含代買）</span></div>
          <div class="hm-pay"><span class="badge badge-need">到貨後</span><span class="t-caption t-strong">秤重補運費</span></div>
        </div>
      </div>
      <div class="card hm-way">
        <span class="mono tone-3">自</span>
        <div class="col g1 grow">
          <span class="t-title">我自己買</span>
          <span class="t-caption t-2">官方限購的款式：你在官網下單，我們給購買教學和日本收件地址。</span>
          <div class="hm-pay"><span class="badge badge-action">現在付</span><span class="t-caption t-strong">只付我們代購費</span></div>
          <div class="hm-pay"><span class="badge badge-mute">你自己付</span><span class="t-caption t-strong">官網的商品款（刷卡）</span></div>
          <div class="hm-pay"><span class="badge badge-need">到貨後</span><span class="t-caption t-strong">秤重補運費</span></div>
        </div>
      </div>
    </div>

    ${block("開放中", "現在就能下單，結單前都可以改", by.open, "open")}
    ${block("即將開放", "時間到才能下單，可以先看", by.soon, "soon")}
    ${block("已結束", "這一批收單了", by.closed, "closed")}
    ${!items.length ? html`<div class="section"><div class="empty">${icon("sparkle")}<p class="t-title">現在沒有開放的代購</p><p class="t-caption">新的代購會先放在這裡，也可以先逛批發。</p><button class="btn btn-soft" type="button" @click=${() => { setLine("jp"); nav.tab("browse", { cat: "" }); }}>去逛批發</button></div></div>` : null}

    <div class="section fx-rise">
      ${SectionHead("費用怎麼算", { sub: "三筆加起來，就是你全部會付的錢" })}
      ${FeeDiagram()}
    </div>`;
}

/** 代購費用的小圖：商品款 ＋ 代購費 ＋ 到貨秤重後補運費。可以切「幫我買｜我自己買」看差在哪 */
export function FeeDiagram(mode = "buy") {
  const perKg = shipFee({ kind: "intl", kg: 5 }) / 5;
  const small = shipFee({ kind: "intl", kg: 1 }) - perKg;
  const TEXT = {
    buy: [["商品款", "現在付我們", "is-now"], ["代購費", "已含在商品款", "is-in"], ["運費", "到貨秤重後付", "is-later"]],
    self: [["商品款", "你在官網刷卡", "is-self"], ["代購費", "現在付我們", "is-now"], ["運費", "到貨秤重後付", "is-later"]],
  };
  const tiles = html`<div class="fee-row"></div>`;
  const seg = html`<div class="seg" role="group" aria-label="選一種買法看費用" style="--n:2"><i class="seg-thumb"></i>
    ${[["buy", "幫我買"], ["self", "我自己買"]].map(([id, name]) => html`<button type="button" data-mode=${id} @click=${() => pick(id)}>${name}</button>`)}
  </div>`;
  function pick(id) {
    seg.style.setProperty("--i", id === "buy" ? 0 : 1);
    for (const b of seg.querySelectorAll("button")) { b.classList.toggle("is-on", b.dataset.mode === id); b.setAttribute("aria-pressed", String(b.dataset.mode === id)); }
    tiles.replaceChildren(...TEXT[id].flatMap(([name, note, cls], i) => [
      i ? html`<span class="fee-plus" aria-hidden="true">${icon("plus", "ic-xs")}</span>` : null,
      html`<span class="fee-tile ${cls} fx-pop" style=${`--i:${i}`}><b class="t-name">${name}</b><span class="t-micro">${note}</span></span>`,
    ]).filter(Boolean));
  }
  pick(mode);
  return html`<div class="card card-pad col g4">
    ${seg}
    ${tiles}
    <p class="t-micro t-2">運費到貨秤重後才知道：國際每公斤 ${nt(perKg)}（總重不到 5 公斤，每公斤多 ${nt(small)}），加上國內 7-11 賣貨便 ${nt(shipFee({ kind: "dom" }))}。</p>
  </div>`;
}

/* ================================================================== 女裝批發 */

let womenFilter = "all";   // 記住上次選的：全部｜有標價｜私訊報價

function Women() {
  const items = listItems({ line: "women", sort: "new" });
  const priced = items.filter((it) => !it.quote);
  const pics = listItems({ line: "women", sort: "hot", limit: 3 });
  const cards = new Map(items.map((it) => [it.id, ProductCard(it)]));
  const grid = html`<div class="pgrid"></div>`;
  const chips = html`<div class="chips" role="group" aria-label="只看哪一種"></div>`;
  const FILTERS = [["all", "全部", items], ["priced", "有標價", priced], ["quote", "私訊報價", items.filter((it) => it.quote)]];

  function show(id, animate) {
    womenFilter = id;
    const list = (FILTERS.find((f) => f[0] === id) || FILTERS[0])[2];
    for (const b of chips.children) { b.classList.toggle("is-on", b.dataset.f === id); b.setAttribute("aria-pressed", String(b.dataset.f === id)); }
    const next = list.map((it) => cards.get(it.id));
    if (animate) flip([...grid.children], () => grid.replaceChildren(...next)); else grid.replaceChildren(...next);
  }
  chips.replaceChildren(...FILTERS.map(([id, name, list]) => html`<button class="chip" type="button" data-f=${id} @click=${() => show(id, true)}>${name} <span class="num">${list.length}</span></button>`));
  show(womenFilter, false);

  return html`
    <div class="section hm-lead fx-stagger">
      <span class="t-over">韓系女裝批發</span>
      <h2 class="t-display">每款 <span class="t-grad">${WOMEN_MIN} 件起</span>，可以混色</h2>
      <p class="t-body t-2">韓國、中國現貨，付款後約 1–2 週到台灣。有標價的直接下單，沒標價的私訊問報價。</p>
    </div>
    <div class="section fx-rise" style="--i:3">
      <div class="hm-look">
        ${pics.map((p, i) => {
          let img;
          return html`<button class="pcard-img is-photo is-tall press hm-look-${i}" type="button" aria-label=${p.name} @click=${() => openItem(p, img)}><img src=${p.img} alt="" ref=${(x) => { img = x; }} /></button>`;
        })}
        <div class="hm-look-note glass glass-strong glass-float">
          <span class="t-over">這一季</span>
          <span class="t-title"><span class="num" data-count=${items.length}>${items.length}</span> 款新款</span>
          <span class="t-caption t-2"><span class="num">${priced.length}</span> 款有標價，VIP 另有 VIP 價</span>
        </div>
      </div>
    </div>
    <div class="section fx-rise" style="--i:4">
      ${SectionHead("全部款式", { sub: "照片點進去選顏色、尺寸" })}
      ${chips}
      ${grid}
    </div>`;
}

/* ================================================================== 逛的這幾個畫面共用的小零件 */

/**
 * 橫向滑動的頁點。Pager(那個橫向捲動的容器) → 一排可以點的小點；左右鍵也能換頁。
 * 只有一頁就不顯示（回傳 null）。
 */
export function Pager(scroller, { label = "內容" } = {}) {
  const pages = [...scroller.children];
  if (pages.length < 2) return null;
  let at = 0;
  const go = (i) => scroller.scrollTo({ left: pages[clamp(i, 0, pages.length - 1)].offsetLeft - pages[0].offsetLeft, behavior: reduced() ? "auto" : "smooth" });
  // 頁點只是告訴你現在在第幾張；換頁用滑的（鍵盤用左右鍵）
  const dots = html`<div class="pager" role="img" aria-label=${`${label}：第 1 張，共 ${pages.length} 張`}>
    ${pages.map(() => html`<span><i></i></span>`)}
  </div>`;
  const paintDots = () => {
    const x = scroller.scrollLeft + pages[0].offsetLeft;
    at = pages.reduce((best, p, i) => (Math.abs(p.offsetLeft - x) < Math.abs(pages[best].offsetLeft - x) ? i : best), 0);
    [...dots.children].forEach((b, i) => b.classList.toggle("is-on", i === at));
    dots.setAttribute("aria-label", `${label}：第 ${at + 1} 張，共 ${pages.length} 張`);
  };
  let raf = 0;
  scroller.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintDots(); }); }, { passive: true });
  scroller.tabIndex = 0;
  scroller.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    go(at + (e.key === "ArrowRight" ? 1 : -1));
  });
  paintDots();
  dots.go = go;
  return dots;
}

/** 商品資料沒載到（多半是網路不穩）時放這個：說明＋「再試一次」 */
export function EmptyCatalog() {
  let btn;
  const retry = () => {
    btn.disabled = true;
    loadCatalog().then(() => nav.refresh(), () => { btn.disabled = false; toast("還是載不到，等一下再試", { icon: "alert" }); });
  };
  return html`<div class="section"><div class="empty">${icon("alert")}<p class="t-title">商品載入不了</p><p class="t-caption">可能是網路不穩，商品還在，等一下再試一次。</p>
    <button class="btn btn-soft" type="button" ref=${(x) => { btn = x; }} @click=${retry}>${icon("refresh")}再試一次</button></div></div>`;
}

/** 一排步驟：圓點＋底下兩行字。Steps([{ icon, label, note }], { now: 正在第幾步（從 0 算，-1＝都還沒）, flow: 只是說明順序（每一段線都會流動） }) */
export function Steps(list, { now = -1, flow = false } = {}) {
  return html`<span class="steps ${flow ? "is-flow" : ""}" style=${`--n:${list.length}`}>
    ${list.map((s, i) => html`<span class="step ${i < now ? "is-done" : i === now ? "is-now" : ""}">
      <span class="station ${i < now ? "is-done" : i === now ? "is-now" : ""}">${s.icon ? icon(s.icon) : i + 1}</span>
      <span class="t-micro t-strong">${s.label}</span>
      ${s.note ? html`<span class="t-micro t-2">${s.note}</span>` : null}
    </span>`)}
  </span>`;
}

/** 一次要買幾個，短的說法：「3 個起」「整箱 48 個」「整盒 10 個」 */
export function unitShort(item, opts) {
  const u = unitOf(item, opts);
  if (item.boxed) return `${item.type === "盒玩・盲盒" ? "整盒" : "整箱"} ${u} 個`;
  return `${u} 個起`;
}

/** 讓這一塊裡的進度條從 0 長到該有的長度（放上畫面後呼叫） */
export function growBars(root) {
  if (!root || reduced()) return;
  const bars = [...root.querySelectorAll(".progress > i")];
  for (const b of bars) { b.dataset.w = b.style.width; b.style.transition = "none"; b.style.width = "0%"; }
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const b of bars) { b.style.transition = ""; b.style.width = b.dataset.w; } }));
}

/** 我的訂單在哪幾個湊單組：Map(湊單組 id → "paid" 已付款、算進進度了｜"wait" 還沒付款) */
export function myPools() {
  const m = new Map();
  for (const o of listOrders({ line: "jp" })) {
    if (o.status === "已取消") continue;
    for (const g of o.groups || []) {
      if (g.state === "pool") m.set(g.pool, "paid");
      else if (g.state === "wait" && !m.has(g.pool)) m.set(g.pool, "wait");
    }
  }
  return m;
}

/** 湊單進度變了：原地把 PoolBar 的長度和數字換掉（湊滿了就整條換新的） */
export function syncPoolBar(barEl, pool) {
  if (!barEl || !pool) return;
  const pct = Math.round(pool.pct);
  const num = barEl.querySelector(".num");
  if (!num || num.textContent === `${pct}%`) return;
  if (pct >= 100) { barEl.replaceWith(PoolBar(pool, { compact: !barEl.querySelector(".progress-lg") })); return; }
  num.textContent = `${pct}%`;
  bump(num);
  const bar = barEl.querySelector(".progress > i");
  if (bar) bar.style.width = `${Math.max(4, pct)}%`;
  barEl.querySelector(".progress")?.setAttribute("aria-valuenow", String(pct));
}

/**
 * 導覽列右上角的購物車鈕（有數字）。
 * btn.sync() 重新讀數字；btn.hold(true) 先不要換數字（商品圖還在飛），btn.hold(false) 飛到了，換數字並跳一下。
 */
export function CartButton() {
  let count;
  let held = false;
  const btn = html`<button class="icon-btn" type="button" @click=${() => nav.tab("cart")}>${icon("bag")}<b class="count" hidden ref=${(x) => { count = x; }}></b></button>`;
  const paint = (animate) => {
    const n = cartCount();
    count.textContent = String(n);
    count.hidden = !n;
    btn.setAttribute("aria-label", n ? `購物車，裡面有 ${n} 樣` : "購物車");
    if (animate && n) bump(count);
  };
  btn.sync = () => { if (!held) paint(false); };
  btn.hold = (on) => { held = on; if (!on) paint(true); };
  paint(false);
  return btn;
}

/**
 * 加入購物車，連同回饋一起做：商品圖飛到購物車鈕 → 飛到了數字才跳 → 上面跳出一句話。
 * add() 是真的把東西加進購物車的那一步，回傳要跳出來的那句話。
 */
export function addWithFx(imgEl, cartBtn, add) {
  cartBtn.hold(true);
  toast(add(), { icon: "bag" });
  flyTo(imgEl, cartBtn).then(() => cartBtn.hold(false));
}

/** 有按鈕的提示訊息：actionToast("已上架", "去看看", () => …) */
export function actionToast(text, label, onTap, { icon: ic = "check" } = {}) {
  const t = toast(text, { icon: ic, ms: 4200 });
  t.classList.add("sb-toast");
  t.append(html`<button class="btn btn-plain" type="button" @click=${() => { t.remove(); onTap(); }}>${label}</button>`);
  return t;
}

/** 複製文字。複製不了（有些瀏覽器不給）就把字選起來，讓客人自己長按複製 */
export function copyText(text, el, done = "已複製") {
  try {
    navigator.clipboard.writeText(text).then(() => toast(done, { icon: "copy" }), () => selectFor(el));
  } catch {
    selectFor(el);
  }
}
function selectFor(el) {
  if (el) {
    if (typeof el.select === "function") el.select();
    else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  toast("幫你選起來了，長按就能複製", { icon: "info" });
}

/** ZOARÉ 官方 LINE */
export const LINE_ID = "@475fizio";

/**
 * 用 LINE 找我們的面板：複製官方 LINE ID，再複製一段寫好的話貼過去。
 * openLineSheet({ title, lead: 最上面那句說明, message: 幫客人寫好的話（可以不給） })
 */
export function openLineSheet({ title = "用 LINE 找我們", lead = "在 LINE 加我們好友，直接跟我們說。", message = "" } = {}) {
  let idEl, msgEl;
  return openSheet({
    title,
    body: html`
      <p class="t-body">${lead}</p>
      <div class="line-box">
        <span class="col g1 grow"><span class="t-micro t-2">ZOARÉ 官方 LINE ID</span><b class="t-heading num line-id" ref=${(x) => { idEl = x; }}>${LINE_ID}</b></span>
        <button class="btn btn-line" type="button" @click=${() => copyText(LINE_ID, idEl, "已複製 LINE ID")}>${icon("copy")}複製 ID</button>
      </div>
      ${Steps([{ label: "複製 ID" }, { label: "打開 LINE", note: "加好友 → 搜尋 ID" }, { label: "傳訊息給我們" }])}
      ${message ? html`<div class="field">
        <label for="line-msg">幫你寫好的話（可以改）</label>
        <textarea class="textarea" id="line-msg" rows="4" ref=${(x) => { msgEl = x; x.value = message; }}></textarea>
        <button class="btn btn-soft" type="button" @click=${() => copyText(msgEl.value, msgEl, "已複製，貼到 LINE 就好")}>${icon("copy")}複製這段話</button>
      </div>` : null}
      <p class="t-caption t-2">預覽版不能直接打開 LINE；安裝版才有「一鍵開啟 LINE」。</p>`,
  });
}
