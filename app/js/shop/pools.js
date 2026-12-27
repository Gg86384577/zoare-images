// 客人版 — 湊單進度
// 最上面一塊淡色：一句話講「湊單是什麼」，1、2、3 講怎麼湊，下面三個總數。
// 往下是白底，一個湊單組一列：這一組的商品站在進度條上，右邊是百分比；點了看裡面有哪些商品。
// 你的單在的那幾組排最前面；湊滿的蓋「湊滿了」的章。
// 少量叫貨每一款就是一組，正式版有一萬多組：只放已經有人在湊的。整箱叫貨還沒有人付款的（0%）收成矮的一列，排最後。
// 進度會自己動（示範資料每幾秒往前走一點）：進度條和數字原地更新，順序變了那一列會滑到新位置。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { neat } from "./cards.js";
import { Screen, nav } from "../core/app.js";
import { flip, bump, countUp } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { Shot, Pic, hasCut, shotRatio } from "../core/shot.js";
import { Stamp } from "../core/print.js";
import { session, poolsNow, poolNow } from "../data/session.js";
import { itemsOfPool, catalogReady } from "../data/catalog.js";
import { poolView, priceOf } from "../data/rules.js";
import { tierNow, PoolBar } from "./parts.js";
import { myPools, EmptyCatalog, growBars, unitShort, Steps } from "./home.js";

const MANY = 40;          // 面板裡最多先列幾款，其他的到「逛逛」看

/** 現在的狀態，一句話（百分比已經寫在右邊，這裡不重複） */
export function stateText(v) {
  if (v.state === "ordered") return "已經向日本叫貨，約 2–3 週到台灣";
  if (v.pct >= 100) return "湊滿了，準備叫貨";
  return v.pct >= 80 ? "快滿了，再一點點" : "湊單中，湊滿就叫貨";
}

export const POOLS_SAY = {
  why: "日本廠商要整批訂。同一組的商品，大家付款的訂單加起來湊滿，我們就向日本叫貨。先付款的排前面。",
  steps: [{ label: "付款", note: "才算進進度" }, { label: "大家一起湊", note: "約 NT$30,000" }, { label: "湊滿就叫貨", note: "約 2–3 週到" }],
  mine: ["你的單在這幾組", "付款後才算進進度；還沒付款的先幫你標出來"], open: ["其他湊單組", "快滿的排前面；點進去看裡面有哪些商品"], zero: ["還沒有人付款", "你第一個付款，就從你開始湊"],
  small: ["少量叫貨", "只湊單一款，湊滿約 NT$10,000 就叫貨，每個貴一點"], done: ["已經湊滿", "湊滿就向日本叫貨，叫貨後約 2–3 週到台灣"],
  none: ["你還沒有單在湊單", "選好商品、付款之後，你的單在哪一組、湊到幾 %，都會出現在這裡。"],
};
/** 點開一組：這一組怎麼湊 */
export const poolSay = (v) => `${v.kind === "small" ? "這一組只湊這一款的少量叫貨。" : "這一組的商品一起湊；"}大家付款的訂單加起來湊滿${v.target}，就向日本叫貨，約 2–3 週到台灣。`;
/** 現在每一組該放在哪一頁、怎麼排（mine 你的單｜open 正在湊｜zero 還沒有人付款｜small 少量｜done 湊滿）；kpis＝上面那三個數字 */
export function poolGroups() {
  const mine = myPools();
  const all = poolsNow().filter((p) => p.kind !== "small" || p.pct > 0 || mine.has(p.id)).map((p) => ({ p, v: poolView(p), mine: mine.get(p.id) }));
  const by = (a, b) => b.v.pct - a.v.pct, isDone = (x) => x.v.pct >= 100 || x.v.state === "ordered", open = all.filter((x) => !isDone(x));
  const out = {
    mine: all.filter((x) => x.mine).sort((a, b) => (a.mine === b.mine ? by(a, b) : a.mine === "paid" ? -1 : 1)),
    open: open.filter((x) => !x.mine && x.v.kind !== "small" && x.v.pct > 0).sort(by),
    zero: all.filter((x) => !x.mine && x.v.kind !== "small" && !x.v.pct && x.v.state !== "ordered"),
    small: open.filter((x) => !x.mine && x.v.kind === "small").sort(by),
    done: all.filter((x) => !x.mine && isDone(x)).sort(by),
  };
  return { ...out, kpis: [[open.length, "組正在湊", ""], [open.reduce((m, x) => Math.max(m, x.v.pct), 0), "最快的一組", "%"], [out.mine.length, "組有你的單", ""]] };
}

/** 站在進度條上的商品：一樣高、底部對齊、中間留空；排到放不下為止 */
export function Standing(items, { room, height }) {
  const out = [];
  let used = 0;
  for (const it of items) {
    const k = hasCut(it) ? shotRatio(it) : 0.8, h = Math.round(Math.min(height, (height * 0.84) / k)), w = Math.round(h * k);
    if (used + w > room && out.length) continue;
    used += w + 8;
    out.push(html`<span style=${`width:${w}px;height:${h}px`}>${Shot(it)}</span>`);
  }
  return html`<span class="pl-stand" aria-hidden="true">${out}</span>`;
}

export default function Pools() {
  if (!catalogReady()) return Screen({ title: "湊單進度", back: true, pg: "cover", className: "sb sb-pools", body: EmptyCatalog() });

  const rows = new Map();                 // 湊單組 id → 那一列和它現在顯示的數字
  let mineHost, openHost, zeroHost, smallHost, doneHost, kpiHost;
  let shownKey = "";                      // 現在畫面上的分組和順序

  /** 一個湊單組（第一次才建，之後只更新裡面的字）。少量叫貨只有一款，排成半寬的 */
  function rowOf(pool, mine) {
    const v = poolView(pool);
    let r = rows.get(v.id);
    if (!r) {
      const items = itemsOfPool(v.id), small = v.kind === "small";
      let pctEl, bar, stateEl, tagHost, stampHost;
      const el = html`<button class=${`pl-row ${small ? "is-small" : ""}`} type="button" data-pool=${v.id} @click=${() => openPool(v.id)}>
        <span class="pl-shelf">
          ${Standing(items.slice(0, 24), small ? { room: 74, height: 64 } : { room: Math.min(250, document.getElementById("device").clientWidth - 142), height: 58 })}
          <b class="fat pl-pct"><span ref=${(x) => { pctEl = x; }}>0</span><small>%</small></b>
          <span class="pl-full" ref=${(x) => { stampHost = x; }}></span>
        </span>
        <span class="progress pl-bar" role="img" ref=${(x) => { bar = x; }}><i></i></span>
        <span class="pl-cap">
          <b class="t-title pl-name">${v.label.replace(/^少量・/, "")}</b>
          ${small ? null : html`<span class="t-caption nowrap pl-n">${items.length} 款${icon("chev-r", "ic-xs")}</span>`}
        </span>
        ${small ? null : html`<span class="t-caption pl-state" ref=${(x) => { stateEl = x; }}></span>`}
        <span class="pl-tag" ref=${(x) => { tagHost = x; }}></span>
      </button>`;
      r = { el, pctEl, bar, stateEl, tagHost, stampHost, pct: null, mine: null, state: null };
      rows.set(v.id, r);
    }
    if (r.pct !== v.pct || r.state !== v.state) {
      const from = r.pct ?? 0, full = v.pct >= 100;
      r.bar.setAttribute("aria-label", `${v.label} 湊到 ${v.pct}%`);
      r.bar.classList.toggle("is-live", !full);
      r.el.classList.toggle("is-full", full);
      r.bar.firstElementChild.style.width = `${Math.max(2, v.pct)}%`;
      if (r.el.isConnected) countUp(r.pctEl, v.pct, { from }); else r.pctEl.textContent = String(v.pct);
      if (r.stateEl) r.stateEl.textContent = stateText(v);
      if (full && !r.stampHost.firstChild) r.stampHost.append(Stamp("湊滿了", { slam: r.el.isConnected, tilt: -6 }));
      r.pct = v.pct; r.state = v.state;
    }
    if (r.mine !== (mine || "")) {
      r.mine = mine || "";
      r.tagHost.replaceChildren(...(mine === "wait" ? [html`<b class="badge badge-need">還沒付款</b>`, html`<span class="t-caption">付款後才算進來</span>`] : []));
    }
    return r.el;
  }

  /** 還沒有人付款的組：矮的一列，看得到有哪些商品、幾款 */
  function zeroRow(pool) {
    const v = poolView(pool), items = itemsOfPool(v.id);
    return html`<button class="pl-zero" type="button" data-pool=${v.id} @click=${() => openPool(v.id)}>
      <span class="row g2" aria-hidden="true">${items.slice(0, 3).map((it) => Pic(it))}</span>
      <b class="t-name grow">${v.label}</b><span class="t-caption t-2 nowrap">${items.length} 款${icon("chev-r", "ic-xs")}</span>
    </button>`;
  }

  /** 把每一列放到該在的那一頁；順序有變就滑過去 */
  function layout(animate) {
    const now = poolGroups(), kpis = now.kpis;
    const groups = [[mineHost, now.mine], [openHost, now.open], [zeroHost, now.zero], [smallHost, now.small], [doneHost, now.done]];
    const place = () => {
      for (const [host, list] of groups) {
        host.replaceChildren(...list.map((x) => (host === zeroHost ? zeroRow(x.p) : rowOf(x.p, x.mine))));
        host.closest(".section").hidden = !list.length && host !== mineHost;
      }
      if (!groups[0][1].length) mineHost.replaceChildren(html`<div class="soft-box col g4 top">
        <b class="t-title">${POOLS_SAY.none[0]}</b>
        <span class="t-body t-2">${POOLS_SAY.none[1]}</span>
        <button class="btn btn-ghost" type="button" @click=${() => nav.tab("browse", { cat: "" })}>去逛逛</button>
      </div>`);
    };
    const key = groups.map(([, list]) => list.map((x) => x.v.id).join()).join("|");
    if (key === shownKey) { for (const [host, list] of groups) if (host !== zeroHost) for (const x of list) rowOf(x.p, x.mine); }
    else if (animate) flip([...rows.values()].map((r) => r.el), place);
    else place();
    shownKey = key;

    [...kpiHost.children].forEach((box, i) => {
      const num = box.querySelector(".fat");
      const [to, , unit] = kpis[i];
      if (num.dataset.v === String(to)) return;
      const from = Number(num.dataset.v || 0);
      num.dataset.v = String(to);
      if (kpiHost.isConnected) { countUp(num, to, { from, fmt: (n) => `${Math.round(n)}${unit}` }); if (animate) bump(num); } else num.textContent = `${to}${unit}`;
    });
  }

  /** 點一列：看這一組裡有哪些商品 */
  function openPool(id) {
    const pool = poolNow(id);
    const v = poolView(pool);
    const items = itemsOfPool(id);
    const tier = tierNow();
    const small = v.kind === "small";
    const sheet = openSheet({
      title: v.label,
      className: "pl-sheet",
      body: html`
        ${PoolBar(pool)}
        <p class="t-caption t-2">${poolSay(v)}</p>
        <div class="list">
          ${items.slice(0, MANY).map((it) => html`<button class="list-row pl-item" type="button" @click=${() => { sheet.close(); nav.push("product", { id: it.id }); }}>
            ${Pic(it)}
            <span class="col g1 grow"><span class="pl-item-n clamp-2">${neat(it.name)}</span><span class="t-micro t-2">${unitShort(it, { small })}</span></span>
            <b class="fat pl-price">${nt(priceOf(it, tier, { small }))}</b>
          </button>`)}
        </div>
        ${items.length > MANY ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => nav.tab("browse", { pool: id })}>看這一組的全部 ${items.length} 款</button>` : null}`,
    });
    growBars(sheet.body);
  }

  const page = ([title, sub], ref, cls = "") => html`<section class="section part">
    <div class="col"><h2 class="t-h1">${title}</h2><span class="t-caption t-2">${sub}</span></div>
    <div class=${`pl-rows ${cls}`} ref=${ref}></div>
  </section>`;
  const el = Screen({
    title: "湊單進度",
    back: true,
    pg: "cover",
    mast: "own",
    className: "sb sb-pools",
    body: html`
      <section class="section sb-top pg-cover">
        <h1 class="t-display fx-print" data-title>湊單進度</h1>
        <p class="t-body pl-why">${POOLS_SAY.why}</p>
        ${Steps(POOLS_SAY.steps, { flow: true })}
        <p class="pl-now" ref=${(x) => { kpiHost = x; }}>
          <span><b class="fat">0</b>組正在湊</span><span><b class="fat">0</b>最快的一組</span><span><b class="fat">0</b>組有你的單</span>
        </p>
      </section>
      ${page(POOLS_SAY.mine, (x) => { mineHost = x; })}
      ${page(POOLS_SAY.open, (x) => { openHost = x; })}
      ${page(POOLS_SAY.zero, (x) => { zeroHost = x; }, "is-zero")}
      ${page(POOLS_SAY.small, (x) => { smallHost = x; }, "is-half")}
      ${page(POOLS_SAY.done, (x) => { doneHost = x; })}`,
  });

  layout(false);

  // 放上畫面後：層板從左邊長出來，數字從 0 跑上來
  el.onShow = () => {
    const quiet = el.classList.contains("no-fx");
    if (!quiet) { growBars(el); for (const r of rows.values()) countUp(r.pctEl, r.pct); }
    for (const num of kpiHost.querySelectorAll(".fat")) {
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
