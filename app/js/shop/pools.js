// 客人版 — 湊單進度
// 最上面一段話講清楚「湊單是什麼」；下面每個湊單組一張卡：圓環百分比、目標（約 NT$30,000）、現在的狀態、
// 裡面有哪些商品的小圖、你有沒有付款的單在裡面。你的單在的那幾組排最前面。
// 進度會自己動（示範資料每幾秒往前走一點）：圓環和數字原地更新，順序變了卡片會滑到新位置。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { reduced, flip, bump, countUp } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { session, poolsNow } from "../data/session.js";
import { listItems, catalogReady } from "../data/catalog.js";
import { poolView, priceOf } from "../data/rules.js";
import { tierNow, PoolBar } from "./parts.js";
import { myPools, Steps, EmptyCatalog, growBars, unitShort } from "./home.js";

/** 這個湊單組裡有哪些商品（整箱叫貨的組，或某一款的少量叫貨） */
const itemsIn = (id) => listItems({ line: "jp" }).filter((it) => it.pool === id || it.small?.pool === id);

/** 現在的狀態，一句話（百分比已經在圓環上，這裡不重複） */
function stateText(v) {
  if (v.state === "ordered") return "已經向日本叫貨，約 2–3 週到台灣";
  if (v.pct >= 100) return "湊滿了，準備向日本叫貨";
  if (v.pct >= 80) return "快滿了，再一點點就叫貨";
  return "湊單中，湊滿就向日本叫貨";
}

/** 圓環從 from 轉到 to，中間的數字一起跳 */
function ringTo(ring, to, from = 0) {
  const num = ring.querySelector(".num");
  const set = (v) => { ring.style.setProperty("--v", v.toFixed(1)); num.textContent = `${Math.round(v)}%`; };
  if (reduced() || from === to) { set(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 900);
    set(from + (to - from) * (1 - Math.pow(1 - k, 4)));
    if (k < 1 && ring.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export default function Pools() {
  if (!catalogReady()) return Screen({ title: "湊單進度", back: true, className: "sb sb-pools", body: EmptyCatalog() });

  const rows = new Map();                 // 湊單組 id → 那張卡和它現在顯示的數字
  let mineHost, openHost, smallHost, doneHost, kpiHost;
  let shownKey = "";                      // 現在畫面上的分組和順序

  /** 一張湊單組的卡（第一次才建，之後只更新裡面的字） */
  function rowOf(pool, mine) {
    const v = poolView(pool);
    let r = rows.get(v.id);
    if (!r) {
      const items = itemsIn(v.id);
      let ring, stateEl, tagHost;
      const el = html`<button class="card pl-row press" type="button" data-pool=${v.id} @click=${() => openPool(v.id)}>
        <span class="ring ring-lg" ref=${(x) => { ring = x; }}><b class="num">0%</b></span>
        <span class="col g1 grow">
          <span class="t-title clamp-1 pl-name">${v.label}</span>
          <span class="t-caption pl-state" ref=${(x) => { stateEl = x; }}></span>
          <span class="t-caption t-2 pl-target">湊滿${v.target}・${items.length} 款商品</span>
          <span class="row g2 pl-foot">
            <span class="pl-stack" aria-hidden="true">${items.slice(0, 4).map((it) => html`<img class="thumb thumb-sm ${it.photo ? "is-photo" : ""}" src=${it.img} alt="" loading="lazy" />`)}</span>
            ${items.length > 4 ? html`<span class="t-micro t-2 nowrap">＋${items.length - 4} 款</span>` : null}
          </span>
          <span ref=${(x) => { tagHost = x; }}></span>
        </span>
        ${icon("chev-r", "ic-sm")}
      </button>`;
      r = { el, ring, stateEl, tagHost, pct: null, mine: null, state: null };
      rows.set(v.id, r);
    }
    if (r.pct !== v.pct || r.state !== v.state) {
      const from = r.pct ?? 0;
      r.ring.classList.toggle("is-ok", v.pct >= 100);
      r.ring.setAttribute("aria-label", `${v.label} 湊到 ${v.pct}%`);
      if (r.el.isConnected) ringTo(r.ring, v.pct, from);
      r.stateEl.textContent = stateText(v);
      r.stateEl.className = `t-caption pl-state ${v.pct >= 100 ? "t-ok t-strong" : "t-2"}`;
      r.pct = v.pct; r.state = v.state;
    }
    if (r.mine !== (mine || "")) {
      r.mine = mine || "";
      r.el.classList.toggle("grad-border", mine === "paid");
      r.tagHost.replaceChildren(mine === "paid" ? html`<span class="badge badge-now">${icon("check")}你付款的單在這組</span>`
        : mine === "wait" ? html`<span class="badge badge-need">${icon("clock")}你有一張單，付款後才算進來</span>` : "");
    }
    return r.el;
  }

  /** 把每張卡放到該在的區塊；順序有變就滑過去 */
  function layout(animate) {
    const mine = myPools();
    const all = poolsNow().map((p) => ({ p, v: poolView(p), mine: mine.get(p.id) }));
    const by = (a, b) => b.v.pct - a.v.pct;
    const isDone = (x) => x.v.pct >= 100 || x.v.state === "ordered";
    const groups = [
      [mineHost, all.filter((x) => x.mine).sort((a, b) => (a.mine === b.mine ? by(a, b) : a.mine === "paid" ? -1 : 1))],
      [openHost, all.filter((x) => !x.mine && !isDone(x) && x.v.kind !== "small").sort(by)],
      [smallHost, all.filter((x) => !x.mine && !isDone(x) && x.v.kind === "small").sort(by)],
      [doneHost, all.filter((x) => !x.mine && isDone(x)).sort(by)],
    ];
    const place = () => {
      for (const [host, list] of groups) {
        host.replaceChildren(...list.map((x) => rowOf(x.p, x.mine)));
        host.closest(".section").hidden = !list.length && host !== mineHost;
      }
      if (!groups[0][1].length) mineHost.replaceChildren(html`<div class="card card-pad col g3 pl-none">
        <span class="t-name t-strong">你還沒有單在湊單</span>
        <span class="t-caption t-2">選好商品、付款之後，你的單在哪一組、湊到幾 %，都會出現在這裡。</span>
        <button class="btn btn-soft" type="button" @click=${() => nav.tab("browse", { cat: "" })}>去逛逛</button>
      </div>`);
    };
    const key = groups.map(([, list]) => list.map((x) => x.v.id).join()).join("|");
    if (key === shownKey) for (const [, list] of groups) for (const x of list) rowOf(x.p, x.mine);
    else if (animate) flip([...rows.values()].map((r) => r.el), place);
    else place();
    shownKey = key;

    const open = all.filter((x) => !isDone(x));
    const best = open.reduce((m, x) => Math.max(m, x.v.pct), 0);
    const kpis = [[open.length, "組正在湊", ""], [best, "最快的一組", "%"], [groups[0][1].length, "組有你的單", ""]];
    [...kpiHost.children].forEach((box, i) => {
      const num = box.querySelector(".kpi-num");
      const [to, , unit] = kpis[i];
      if (num.dataset.v === String(to)) return;
      const from = Number(num.dataset.v || 0);
      num.dataset.v = String(to);
      if (kpiHost.isConnected) { countUp(num, to, { from, fmt: (n) => `${Math.round(n)}${unit}` }); if (animate) bump(num); } else num.textContent = `${to}${unit}`;
    });
  }

  /** 點一張卡：看這一組裡有哪些商品 */
  function openPool(id) {
    const pool = poolsNow().find((p) => p.id === id);
    const v = poolView(pool);
    const items = itemsIn(id);
    const tier = tierNow();
    const small = v.kind === "small";
    const sheet = openSheet({
      title: v.label,
      body: html`
        ${PoolBar(pool)}
        <p class="t-caption t-2">${small ? "這一組只湊這一款的少量叫貨。" : "這一組的商品一起湊；"}大家付款的訂單加起來湊滿${v.target}，就向日本叫貨，約 2–3 週到台灣。</p>
        <div class="col pl-items">
          ${items.map((it) => html`<button class="pl-item" type="button" @click=${() => { sheet.close(); nav.push("product", { id: it.id }); }}>
            <img class="thumb ${it.photo ? "is-photo" : ""}" src=${it.img} alt="" loading="lazy" />
            <span class="col g1 grow"><span class="t-name clamp-2">${it.name}</span><span class="t-micro t-2"><b class="num t-strong pl-price">${nt(priceOf(it, tier, { small }))}</b>・${unitShort(it, { small })}</span></span>
            ${icon("chev-r", "ic-sm")}
          </button>`)}
        </div>`,
    });
    growBars(sheet.body);
  }

  const el = Screen({
    title: "湊單進度",
    back: true,
    className: "sb sb-pools",
    body: html`
      <div class="section fx-rise">
        <div class="pl-hero glass glass-float">
          <span class="hm-orb" aria-hidden="true"></span>
          <div class="col g3">
            <h2 class="t-h1">大家一起湊，<span class="t-grad">湊滿才叫貨</span></h2>
            <p class="t-body">日本廠商要整批訂。同一組的商品，大家付款的訂單加起來湊滿約 NT$30,000，我們就向日本叫貨，約 2–3 週到台灣。付款後才算進進度，先付款的排前面。</p>
            ${Steps([{ icon: "coin", label: "付款", note: "才算進進度" }, { icon: "users", label: "大家一起湊", note: "約 NT$30,000" }, { icon: "plane", label: "湊滿就叫貨", note: "約 2–3 週到" }], { flow: true })}
          </div>
        </div>
        <div class="grid-3 pl-kpis" ref=${(x) => { kpiHost = x; }}>
          ${["組正在湊", "最快的一組", "組有你的單"].map((label) => html`<div class="card kpi"><span class="kpi-num">0</span><span class="kpi-label">${label}</span></div>`)}
        </div>
      </div>

      <div class="section fx-rise" style="--i:1">
        <div class="col g1"><h2 class="t-heading">你的單在這幾組</h2><span class="t-caption t-2">付款後才算進進度；還沒付款的先幫你標出來</span></div>
        <div class="col g4" ref=${(x) => { mineHost = x; }}></div>
      </div>
      <div class="section fx-rise" style="--i:2">
        <div class="col g1"><h2 class="t-heading">其他湊單組</h2><span class="t-caption t-2">快滿的排前面；點進去看裡面有哪些商品</span></div>
        <div class="col g4" ref=${(x) => { openHost = x; }}></div>
      </div>
      <div class="section fx-rise" style="--i:3">
        <div class="col g1"><h2 class="t-heading">少量叫貨</h2><span class="t-caption t-2">只湊單一款，湊滿約 NT$10,000 就叫貨，每個貴一點</span></div>
        <div class="card pl-list" ref=${(x) => { smallHost = x; }}></div>
      </div>
      <div class="section fx-rise" style="--i:4">
        <div class="col g1"><h2 class="t-heading">已經湊滿</h2><span class="t-caption t-2">湊滿就向日本叫貨，叫貨後約 2–3 週到台灣</span></div>
        <div class="card pl-list is-done" ref=${(x) => { doneHost = x; }}></div>
      </div>`,
  });

  layout(false);

  // 放上畫面後：圓環和數字從 0 跑上來
  el.onShow = () => {
    const quiet = el.classList.contains("no-fx");
    for (const r of rows.values()) ringTo(r.ring, r.pct, quiet ? r.pct : 0);
    for (const num of kpiHost.querySelectorAll(".kpi-num")) {
      const unit = num.textContent.endsWith("%") ? "%" : "";
      countUp(num, Number(num.dataset.v), { from: quiet ? Number(num.dataset.v) : 0, fmt: (n) => `${Math.round(n)}${unit}` });
    }
  };

  let last = session.get();
  const off = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (el.isConnected && (s.pools !== prev.pools || s.orders !== prev.orders)) layout(true);
  });
  el.onDestroy = off;
  return el;
}
