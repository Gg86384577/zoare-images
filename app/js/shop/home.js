// 客人版 — 首頁：一本打開的型錄
// 最上面三個分頁標籤「批發｜代購｜女裝批發」，每一個是自己的顏色，下面整本跟著換：
//   批發：封面（最快結單，翻頁鐘在倒數）＋右邊的角色書籤 → 腰帶（湊單進度、你的訂單）→ 快結單 → 新品 → 熱賣排行 → 怎麼買 → VIP → 分類 → 跳樓大拍賣
//   代購：封面 → 兩種買法對照表 → 開放中／即將開放／已結束 → 費用怎麼算
//   女裝批發：封面 → 有標價／私訊報價 → 兩欄穿搭照
// 這個檔的最下面還放了「逛的這幾個畫面」共用的小零件（頁點、購物車鈕、複製 LINE ID…），商品頁、湊單頁、怎麼買都從這裡拿。

import { html, clamp } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav, LOGO_DARK } from "../core/app.js";
import { reduced, bump, countUp, flyTo, flip } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { copyText as copy } from "../core/copy.js";
import { Shot, shotRatio } from "../core/shot.js";
import { Yen, No, Lead, Stamp, FlipClock } from "../core/print.js";
import { session, setLine, poolNow, poolsNow, listOrders, mainOrders, cartAdd, cartCount, cartQty, dgLeft as dgLeftNow, isLive, shopInfo } from "../data/session.js";
import { listItems, catsOf, hotItems, freshItems, closingSoon, clearance, catalogReady, loadCatalog, reloadCatalog, lineMissing } from "../data/catalog.js";
import { priceOf, unitOf, vipSave, dgState, shipFee, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { LINE_ID, LineLink } from "./lineapp.js";
import { tierNow, openItem, onTick, lineOf, TierTag, Countdown, PriceText, ProductCard, MiniCard, PoolBar, LineSwitch, SectionHead } from "./parts.js";

const DAY = 86400000;

export default function Home() {
  let host;                    // 跟著「批發｜代購｜女裝」換的那一本
  let head;                    // 最上面放字標和搜尋的那一條
  let patchers = [];           // 訂單、湊單進度有變時，要原地更新的小塊
  let boundary = 0;            // 下一個「開放／結單」的時間點，到了就重畫
  let turning = 0;             // 換一本的動畫還沒跑完

  const el = Screen({
    root: true,
    navbar: false,
    className: "sb sb-home",
    body: html`
      <header class="hm-hd" ref=${(x) => { head = x; }}>
        <h1 class="hm-logo"><img class="logo" src=${LOGO_DARK} alt="ZOARÉ"></h1>
        <button class="hm-find" type="button" @click=${() => nav.tab("browse", { focus: true })}><span>找商品、角色</span>${icon("search")}</button>
      </header>
      ${News()}
      ${LineSwitch({ onChange: (id, side) => swap(id, side) })}
      <div class="hm-body" ref=${(x) => { host = x; }}></div>`,
  });

  /** 排好某一條線的那一本 */
  function build(line) {
    patchers = [];
    clearTimeout(boundary);
    const ctx = { onPatch: (fn) => patchers.push(fn) };
    const book = html`<div class="hm-book">${line === "daigou" ? Daigou(ctx) : line === "women" ? Women(ctx) : Wholesale(ctx)}</div>`;
    // 代購照時間分組、批發的封面是最快結單的那一個：到了下一個時間點就重畫一次
    const now = Date.now();
    const next = (line === "daigou" ? listItems({ line }).flatMap((it) => [it.dg?.openAt, it.dg?.closeAt]) : line === "jp" ? closingSoon(1).map((it) => it.deadline) : [])
      .filter((t) => t && t > now).sort((a, b) => a - b)[0];
    if (next) boundary = setTimeout(() => { if (el.isConnected && session.get().line === line) nav.refresh(); }, Math.min(next - now + 500, 2 ** 31 - 1));
    return book;
  }

  /** 換一本：新的從旁邊推進來，蓋在舊的上面 */
  function swap(line, side) {
    el.classList.remove("no-fx");
    const sc = el.scrollEl, was = sc.scrollTop, keep = Math.min(was, head.offsetHeight), old = host.lastElementChild;
    clearTimeout(turning);
    while (host.children.length > 1) host.firstElementChild.remove();
    const next = build(line);
    if (reduced() || !old) { host.replaceChildren(next); sc.scrollTop = keep; afterPaint(next); return; }
    old.style.cssText = `position:absolute;left:0;right:0;top:${keep - was}px`;
    host.style.cssText = `height:${sc.clientHeight}px;overflow:hidden`;
    for (const x of [old, next]) x.style.setProperty("--side", String(side));
    old.classList.add("is-out");
    next.classList.add("is-in");
    host.append(next);
    sc.scrollTop = keep;
    afterPaint(next);
    turning = setTimeout(() => { old.remove(); next.classList.remove("is-in"); host.style.cssText = ""; }, 340);
  }

  /** 放上畫面後：進度條從 0 長出來、數字跳動 */
  function afterPaint(root = host) {
    if (!el.isConnected) return;
    const quiet = el.classList.contains("no-fx");
    if (!quiet) growBars(root);
    for (const n of root.querySelectorAll("[data-count]")) countUp(n, Number(n.dataset.count), { from: quiet ? Number(n.dataset.count) : 0, fmt: n.dataset.money ? nt : undefined });
  }

  if (!catalogReady()) { host.replaceChildren(EmptyCatalog()); return el; }
  host.replaceChildren(build(session.get().line));
  el.onShow = () => afterPaint();

  // 會員等級變了就整頁重畫；訂單、湊單進度變了只更新那幾小塊
  let last = session.get();
  const off = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (!el.isConnected) return;
    if (s.user.tier !== prev.user.tier || s.user.name !== prev.user.name) { nav.refresh(); return; }
    if (s.orders !== prev.orders || s.pools !== prev.pools || s.cart !== prev.cart) for (const fn of patchers) fn();
  });
  el.onDestroy = () => { off(); clearTimeout(boundary); clearTimeout(turning); };
  return el;
}

/** 店裡的公告（老闆在後台發的）：一條，點開看全部；沒有就不出現 */
function News() {
  const list = shopInfo().news;
  if (!list.length) return null;
  const open = () => openSheet({ title: "公告", body: html`<ul class="list">${list.map((n) => html`<li class="list-row"><span class="col g1 grow"><span class="t-caption t-2 num">${n.d}</span><span class="t-body is-lines">${n.t}</span></span></li>`)}</ul>` });
  return html`<button class="hm-news pg-lemon" type="button" @click=${open}><b class="t-caption">公告</b><span class="t-name clamp-1 grow">${list[0].t.split("\n")[0]}</span>${icon("chev-r", "ic-sm")}</button>`;
}

/** 型錄的一頁：一整塊顏色，右下角有頁碼。Page("lemon", "批發", 2, 內容) */
const Page = (pg, book, n, body, cls = "") => html`<section class=${`section hm-page pg-${pg} grain ${cls}`}>${body}${n ? html`<span class="hm-folio" aria-hidden="true">${book}<b class="fat">${n}</b></span>` : null}</section>`;

/* ================================================================== 批發 */

/** 腰帶那句「現在的狀況」：有訂單就講訂單，沒有就請他去逛 */
function statusOf() {
  const orders = mainOrders();
  const pooling = orders.filter((o) => o.status === "已付款" && o.groups?.some((g) => g.state === "pool")).length;
  const unpaid = orders.filter((o) => o.status === "待付款").length;
  const arrived = orders.filter((o) => o.status === "已到貨").length;
  const ordered = orders.filter((o) => o.status === "已叫貨").length;
  const parts = [];
  if (pooling) parts.push(`${pooling} 張單在湊單中`);
  if (unpaid) parts.push(`${unpaid} 張等你付款`);
  if (arrived) parts.push(`${arrived} 張到台灣了`);
  if (ordered) parts.push(`${ordered} 張已經叫貨`);
  if (!parts.length) return { text: "還沒有進行中的訂單，先逛逛新品", dot: "dot-wait", go: () => nav.tab("browse", { sort: "new" }) };
  return { text: `你有 ${parts.slice(0, 2).join("、")}`, dot: unpaid ? "dot-need" : pooling ? "dot-run is-live" : "dot-ok", go: () => nav.push("orders") };
}

/** 書籤上放不下的分類名字，換成短的 */
const SHORT = { sanx: "拉拉熊", blind: "盲盒", plush: "娃娃", mofusand: "" };
/** 品名裡最值得指出來的特色，拿來做封面的引線說明（都是品名裡本來就有的字） */
const FEATURES = ["登山扣", "雙吊飾", "可擺姿勢", "牛仔布", "矽膠", "橡膠", "針織", "軟絨", "蓬鬆", "閃耀", "亮面", "毛絨", "絨毛", "盲盒"];
export const featureOf = (item) => FEATURES.find((w) => item.name.includes(w));
/** 品名去掉前後重複的角色名（旁邊已經寫了） */
const plainName = (item) => item.name.split(" ").filter((w) => w && w !== item.series).join(" ") || item.name;

/** 剩下的時間 → 翻頁鐘的三排；超過一天就改成天、時、分 */
export function clockParts(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, "0");
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return d ? [[p(d), "天"], [p(h % 24), "時"], [p(m), "分"]] : [[p(h), "時"], [p(m), "分"], [p(s % 60), "秒"]];
}

/** 批發的封面：最快結單的那一個（沒有的話放最新的）。加入購物車的按鈕就在封面上 */
function Cover(item, { tier, cats, onPatch }) {
  const closing = !!item.deadline, unit = unitOf(item), feature = featureOf(item);
  let img, btn, clock = null, seen = false;
  if (closing) {
    clock = FlipClock(clockParts(item.deadline - Date.now()), { col: true });
    const stop = onTick((now) => { if (clock.el.isConnected) { seen = true; clock.set(clockParts(item.deadline - now)); } else if (seen) stop(); });
  }
  const label = () => { const have = cartQty(item.id); btn.textContent = have ? `再加 ${unit} 個` : `加入 ${unit} 個`; };
  const add = () => {
    if (closing && item.deadline <= Date.now()) return;
    flyTo(img, nav.tabEl("cart")).then(() => bump(nav.tabEl("cart")?.querySelector(".ic")));
    const total = cartAdd(item.id, unit);
    toast(total > unit ? `購物車裡這款共 ${total} 個` : `已加入 ${unit} 個`, { icon: "cart", action: "去看看", onAction: () => nav.tab("cart") });
  };
  const el = html`<section class="hm-cover pg-cover grain">
    <button class="hm-cover-item" type="button" aria-label=${`${item.name}，${nt(priceOf(item, tier))}，看商品`} @click=${() => openItem(item, img)}>${Shot(item, { eager: true, cls: "fx-place", ref: (x) => { img = x; } })}</button>
    ${feature ? html`<span class="hm-note" aria-hidden="true">${feature}${Lead(64, 34, [[2, 9], [22, 9], [58, 30]])}</span>` : null}
    <div class="hm-side">
      <h2 class="hm-cover-t fx-print">${closing ? "最快結單" : "最新上架"}</h2>
      ${closing ? html`${clock.el}${Countdown(item.deadline, { prefix: "結單倒數 ", cls: "sr-only" })}` : null}
    </div>
    <div class="hm-cover-foot">
      ${Yen(priceOf(item, tier), { size: 122, cls: "hm-cover-price" })}
      <p class="hm-cap">${No(1)}<b>${item.series}</b>　${item.boxed ? unitShort(item) : `${unit} 個起`}<br>${plainName(item)}</p>
      <button class="btn btn-primary" type="button" ref=${(x) => { btn = x; }} @click=${add}></button>
    </div>
    <nav class="hm-index" aria-label="角色和分類">${cats.filter((c) => SHORT[c.id] !== "").slice(0, 6).map((c) => html`<button type="button" aria-label=${c.name} @click=${() => nav.tab("browse", { cat: c.id })}>${SHORT[c.id] || c.name}</button>`)}</nav>
  </section>`;
  label();
  onPatch(label);
  return el;
}

/** 腰帶：左邊一句話、右邊三條湊單進度（先放你付款的單在的那幾組，不夠再補最快湊滿的），下面是你的訂單現在怎樣 */
function Belt({ onPatch }) {
  const rows = html`<span class="hm-pools"></span>`, status = html`<div></div>`;
  const pick = () => {
    const mine = myPools();
    const open = poolsNow().filter((p) => p.kind !== "small" && p.pct < 100).sort((a, b) => b.pct - a.pct);
    const ids = [...new Set([...[...mine.keys()].filter((id) => mine.get(id) === "paid"), ...open.map((p) => p.id)])].slice(0, 3);
    return { list: ids.map((id) => poolNow(id)).filter(Boolean), mine: ids.some((id) => mine.get(id) === "paid") };
  };
  let shown = "", hint;
  const paint = () => {
    const { list, mine } = pick(), key = list.map((p) => p.id).join() + mine;
    if (key === shown) { for (const p of list) syncPoolBar(rows.querySelector(`[data-pool="${p.id}"]`), p); return; }
    shown = key;
    rows.replaceChildren(...list.map((p) => PoolBar(p, { compact: true })));
    hint.replaceChildren(...(mine ? ["第一組有你", html`<br>`, "付款的單"] : ["湊滿約 NT$30,000", html`<br>`, "就向廠商叫貨"]));
  };
  const paintStatus = () => {
    const st = statusOf();
    status.replaceChildren(html`<button class="hm-status" type="button" @click=${st.go}><i class=${`dot ${st.dot}`}></i><span class="grow clamp-1">${st.text}</span>${TierTag()}${icon("chev-r", "ic-sm")}</button>`);
  };
  const el = html`<section class="hm-belt">
    <button class="hm-belt-b" type="button" @click=${() => nav.push("pools")}>
      <span class="hm-belt-t"><b class="ming">湊單進度</b><span ref=${(x) => { hint = x; }}></span></span>${rows}
    </button>
    ${status}
  </section>`;
  paint(); paintStatus();
  onPatch(paint); onPatch(paintStatus);
  return el;
}

/** 兩個一排，左右輪流一大一小，像型錄的跨頁。from＝第一個的編號 */
function Spread(list, { from = 2, tier } = {}) {
  const rows = [];
  for (let i = 0; i < list.length; i += 2) {
    const pair = list.slice(i, i + 2), left = (i / 2) % 2 === 0;
    rows.push(html`<div class=${`hm-pair ${left ? "" : "is-r"}`}>${pair.map((it, j) => { const c = ProductCard(it, { tier, no: from + i + j }); c.classList.toggle("is-big", (j === 0) === left); return c; })}</div>`);
  }
  return rows;
}

function Wholesale({ onPatch }) {
  const tier = tierNow();
  const all = listItems({ line: "jp", fold: true });
  const closing = closingSoon(9);
  const fresh = freshItems("jp", 10);
  const hot = hotItems("jp", 6);
  const clr = clearance();
  const cats = catsOf("jp").filter((c) => c.id !== "clr");
  const front = closing[0] || fresh[0];
  const next = closing.slice(1, 7);
  let n = 0;
  const page = (pg, body, cls) => Page(pg, "批發", ++n, body, cls);

  const week = all.filter((it) => Date.now() - it.added <= 7 * DAY);
  const isWeek = week.length >= 3;
  const recent = isWeek ? week : all.filter((it) => Date.now() - it.added <= 30 * DAY);
  const saves = all.map((it) => vipSave(it)).filter((x) => x > 0);
  const best = saves.reduce((a, b) => Math.max(a, b), 0);
  const eg = best && (hot.slice(1).find((it) => vipSave(it) === best) || all.find((it) => vipSave(it) === best && it !== front));
  const top = hot[0];
  let topImg;

  return html`
    ${front ? Cover(front, { tier, cats, onPatch }) : null}
    ${Belt({ onPatch })}

    ${next.length ? page("lemon", html`
      ${SectionHead("快結單", { big: true, sub: "時間到就收單，這一批就買不到了", more: "看全部", onMore: () => nav.tab("browse", { sort: "closing" }) })}
      ${Spread(next, { tier })}`) : null}

    ${fresh.length ? page("sky", html`
      <div class="hm-new">
        <b class=${`fat hm-new-n ${recent.length > 999 ? "is-many" : ""}`} data-count=${recent.length}>${recent.length}</b>
        <h2 class="t-h1">款${isWeek ? "這週" : "最近"}<br>新上架</h2>
        <button class="btn btn-plain" type="button" aria-label="新品：看全部" @click=${() => nav.tab("browse", { sort: "new" })}>看全部</button>
      </div>
      <div class="hscroll">${fresh.map((it) => MiniCard(it, { tier }))}</div>`) : null}

    ${top ? page("pink", html`
      ${SectionHead("熱賣排行", { big: true, sub: "大家最近買最多", more: "看全部", onMore: () => nav.tab("browse", { sort: "hot" }) })}
      <button class="hm-top" type="button" data-id=${top.id} @click=${() => openItem(top, topImg)}>
        <b class="fat hm-top-n" aria-label="第 1 名">1</b>
        <span class="hm-top-shot">${Shot(top, { ref: (x) => { topImg = x; } })}</span>
        <span class="hm-top-b">${PriceText(top, { tier, size: 76 })}<span class="t-name">${top.name}</span></span>
      </button>
      <div class="pgrid hm-ranks">${hot.slice(1, 5).map((it, i) => { const c = ProductCard(it, { tier }); c.querySelector(".pcard-img").append(html`<b class="rank" aria-label=${`第 ${i + 2} 名`}>${i + 2}</b>`); return c; })}</div>`) : null}

    ${page("paper", html`
      ${SectionHead("第一次來？", { big: true, sub: "三個步驟就買好", more: "看圖解", onMore: () => nav.push("help") })}
      <ol class="hm-how">
        <li>${No(1, "no-lg")}<span><b class="t-title">選商品</b><span class="t-caption t-2">每款會寫一次要買幾個</span></span></li>
        <li>${No(2, "no-lg")}<span><b class="t-title">付款，開始湊單</b><span class="t-caption t-2">先付款的排前面</span></span></li>
        <li>${No(3, "no-lg")}<span><b class="t-title">湊滿就向日本叫貨</b><span class="t-caption t-2">廠商湊滿後約 2–3 週到台灣，7-11 取貨</span></span></li>
      </ol>`)}

    ${eg ? page("alt", html`
      <button class="hm-vip" type="button" @click=${() => nav.push("member")}>
        <span class="hm-vip-t"><h2 class="t-h1">${tier === "vip" ? "你用的是 VIP 價" : "VIP 沒有門檻"}</h2><span class="t-name">${tier === "vip" ? "每一個都有便宜，不用湊件數。" : "1 件也能下單，每一個都再便宜。"}</span></span>
        <span class="hm-vip-shot">${Shot(eg)}</span>
        <span class="hm-vip-p"><span class="t-name clamp-1">${eg.name}</span><s class="num">${nt(priceOf(eg, "none"))}</s>${Yen(priceOf(eg, "vip"), { size: 76 })}</span>
        <span class="sticker hm-vip-s" style="--tilt:9deg">每個最多省<b>${nt(best)}</b></span>
        <span class="t-name t-strong hm-more">${tier === "vip" ? "看我的會員" : "看會員方案"}</span>
      </button>`) : null}

    ${page("paper", html`
      ${SectionHead("分類", { big: true, more: `全部 ${all.length} 款`, onMore: () => nav.tab("browse", { cat: "" }) })}
      <div class="hm-cats">${cats.slice(0, 9).map((c, i) => html`<button class=${`hm-cat pg-${["lemon", "sky", "pink", "alt", "cover"][i % 5]}`} type="button" @click=${() => nav.tab("browse", { cat: c.id })}>
        <span class="hm-cat-img">${Shot({ id: c.img.replace(/^.*\/|\.\w+$/g, ""), img: c.img }, { shadow: false })}</span><b>${c.name}</b><span class="num">${c.count}</span>
      </button>`)}</div>`)}

    ${clr.length ? Page("ink", "批發", ++n, html`
      <button class="hm-clr" type="button" @click=${() => nav.tab("browse", { clr: true })}>
        <span class="hm-clr-shots" aria-hidden="true">${clr.slice(0, 3).map((it) => Shot(it, { shadow: false }))}</span>
        <h2 class="hm-clr-t">跳樓<br>大拍賣</h2>
        <span class="t-name">專區混搭滿 ${CLR_MIN} 件就能買，不用湊單、不用會員。賣完就沒有了。</span>
        <span class="t-name t-strong hm-more">進去挑</span>
      </button>`) : null}`;
}

/* ================================================================== 代購 */

/** 這個款式（或整個商品）你還能買幾個；沒限量回傳 null。算法在 data/session.js，購物車和下單檢查用的是同一個數字 */
export const dgLeft = (item, variantId) => dgLeftNow(item, variantId);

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
  const front = by.open.find((it) => it.dg.mode !== "self" && shotRatio(it) < 0.9) || by.open[0] || by.soon[0] || items[0];      // 封面放單獨一個的，壓得住版面
  let n = 0, frontImg;
  const page = (pg, body, cls) => Page(pg, "代購", ++n, body, cls);

  const row = (it, state) => {
    let img;
    const self = it.dg?.mode === "self";
    const limit = dgLimitText(it);
    const inCart = (it.dg?.variants || []).reduce((sum, v) => sum + cartQty(it.id, { variant: v.id }), 0);
    return html`<button class=${`hm-dg ${state === "closed" ? "is-closed" : ""}`} type="button" @click=${() => openItem(it, img)}>
      <span class="hm-dg-img">${Shot(it, { ref: (x) => { img = x; } })}${state === "closed" ? Stamp("已結單", { size: "sm", ink: true }) : null}</span>
      <span class="hm-dg-b">
        ${PriceText(it, { vipHint: false })}
        <span class="t-name clamp-2">${it.name}</span>
        <span class="t-micro">${self ? "只收代購費，商品你自己在官網買" : "商品款，已含代買"}</span>
        <span class="row g2 wrap">
          ${state === "open" && it.dg.closeAt ? html`<span class="badge badge-pre">${Countdown(it.dg.closeAt, { prefix: "結單 " })}</span>` : null}
          ${state === "open" && !it.dg.closeAt ? html`<span class="badge badge-pre">開放中</span>` : null}
          ${state === "soon" ? html`<span class="badge badge-pre">${it.quote ? "價格公布後開放" : html`${Countdown(it.dg.openAt, { prefix: "再 ", done: "開放了" })} 開放`}</span>` : null}
          ${limit && state !== "closed" ? html`<span class="badge">${limit}</span>` : null}
          ${inCart ? html`<span class="badge">已選 ${inCart} 個</span>` : null}
        </span>
      </span>
    </button>`;
  };
  const block = (pg, title, sub, list, state) => (list.length ? page(pg, html`${SectionHead(title, { big: true, sub })}<div class="hm-dgs">${list.map((it) => row(it, state))}</div>`) : null);

  return html`
    <section class="hm-lead pg-sky grain">
      <h2 class="hm-lead-t fx-print">限定款<br>搶購款<br>幫你買</h2>
      ${front ? html`<button class="hm-lead-shot" type="button" aria-label=${front.name} @click=${() => openItem(front, frontImg)}>${Shot(front, { eager: true, cls: "fx-place", ref: (x) => { frontImg = x; } })}</button>` : null}
      <p class="hm-lead-p">日本、韓國都可以。挑好款式先付第一筆，買到後寄回台灣；到貨秤重再補運費，7-11 取貨。</p>
    </section>

    ${block("lemon", "開放中", "現在就能下單，結單前都可以改", by.open, "open")}
    ${block("pink", "即將開放", "時間到才能下單，可以先看", by.soon, "soon")}
    ${lineMissing("daigou") ? page("lemon", EmptyCatalog("daigou")) : !items.length ? page("lemon", html`<div class="empty"><p class="t-title">現在沒有開放的代購</p><p class="t-caption">新的代購會先放在這裡，也可以先逛批發。</p><button class="btn btn-ghost" type="button" @click=${() => { setLine("jp"); nav.tab("browse", { cat: "" }); }}>去逛批發</button></div>`) : null}

    ${page("paper", html`
      ${SectionHead("兩種買法", { big: true, sub: "每個商品會寫清楚是哪一種" })}
      <table class="spec hm-ways">
        <thead><tr><th scope="col"><span class="sr-only">比較</span></th><th scope="col">幫我買</th><th scope="col">我自己買</th></tr></thead>
        <tbody>
          <tr><th scope="row">誰下單</th><td>我們替你下單、搶購</td><td>你在官網下單，我們給教學和收件地址</td></tr>
          <tr><th scope="row">現在付</th><td><b>商品款</b>（已含代買）</td><td><b>只付代購費</b></td></tr>
          <tr><th scope="row">你自己付</th><td>沒有</td><td><b>官網的商品款</b>（刷卡）</td></tr>
          <tr><th scope="row">到貨後</th><td>秤重補運費</td><td>秤重補運費</td></tr>
          <tr><th scope="row">沒買到</th><td>全額退</td><td>照官網規定</td></tr>
        </tbody>
      </table>`)}

    ${page("paper", html`${SectionHead("費用怎麼算", { big: true, sub: "三筆加起來，就是你全部會付的錢" })}${FeeDiagram()}`)}

    ${block("paper", "已結束", "這一批收單了", by.closed, "closed")}`;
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
      i ? html`<span class="fee-plus" aria-hidden="true">＋</span>` : null,
      html`<span class="fee-tile ${cls} fx-pop" style=${`--i:${i}`}><b class="t-title">${name}</b><span class="t-micro">${note}</span></span>`,
    ]).filter(Boolean));
  }
  pick(mode);
  return html`<div class="fee col g4">
    ${seg}
    ${tiles}
    <p class="t-caption t-2">運費到貨秤重後才知道：國際每公斤 ${nt(perKg)}（總重不到 5 公斤，每公斤多 ${nt(small)}），加上國內 7-11 賣貨便 ${nt(shipFee({ kind: "dom" }))}。</p>
  </div>`;
}

/* ================================================================== 女裝批發 */

let womenFilter = "all";   // 記住上次選的：全部｜有標價｜私訊報價

function Women() {
  const items = listItems({ line: "women", sort: "new" });
  const priced = items.filter((it) => !it.quote);
  const looks = listItems({ line: "women", sort: "hot" });
  const front = looks.find((it) => it.id === "w03") || looks.find((it) => !it.quote) || looks[0];
  const cards = new Map(items.map((it) => [it.id, ProductCard(it)]));
  const grid = html`<div class="pgrid hm-women"></div>`;
  const chips = html`<div class="chips" role="group" aria-label="只看哪一種"></div>`;
  const FILTERS = [["all", "全部", items], ["priced", "有標價", priced], ["quote", "私訊報價", items.filter((it) => it.quote)]];
  let frontImg;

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
    <section class="hm-look pg-pink grain">
      ${front ? html`<button class="hm-look-shot" type="button" aria-label=${front.name} @click=${() => openItem(front, frontImg)}>${Shot(front, { eager: true, cls: "fx-place", ref: (x) => { frontImg = x; } })}</button>` : null}
      <h2 class="hm-look-t fx-print">每款 ${WOMEN_MIN} 件起<br>可以混色</h2>
      ${front && !front.quote ? html`<div class="hm-look-p">${PriceText(front, { size: 68, vipHint: false })}<span class="t-name">${front.name}</span></div>` : null}
      <p class="hm-look-n">韓國、中國現貨，付款後約 1–2 週到台灣。有標價的直接下單，沒標價的私訊問報價。</p>
    </section>
    ${Page("paper", "女裝", 1, html`
      ${lineMissing("women") ? EmptyCatalog("women") : html`<div class="section-head"><h2 class="t-h1"><b class="fat" data-count=${items.length}>${items.length}</b> 款新款</h2></div>`}
      ${lineMissing("women") ? null : chips}
      ${grid}`)}`;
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

/** 商品資料沒載到（多半是網路不穩）時放這個：說明＋「再試一次」。line：只有這條線（女裝、代購）沒載到 */
export function EmptyCatalog(line) {
  let btn;
  const retry = async () => {
    btn.disabled = true;
    const ok = await (line ? reloadCatalog().then(() => !lineMissing(line)) : loadCatalog()).catch(() => false);
    if (ok) { nav.refresh(); return; }
    btn.disabled = false;
    toast("還是載不到，等一下再試", { icon: "alert" });
  };
  return html`<div class="section"><div class="empty">${icon("alert")}<p class="t-title">${line ? `${lineOf(line).name}的商品沒有載入成功` : "商品載入不了"}</p><p class="t-caption">可能是網路不穩，商品還在，等一下再試一次。</p>
    <button class="btn btn-soft" type="button" ref=${(x) => { btn = x; }} @click=${retry}>${icon("refresh")}再試一次</button></div></div>`;
}

/** 一排步驟：方格＋底下兩行字。Steps([{ icon, label, note }], { now: 正在第幾步（從 0 算，-1＝都還沒）, flow: 只是說明順序 }) */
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
  if (!num || num.textContent === String(pct)) return;
  if (pct >= 100) { barEl.replaceWith(PoolBar(pool, { compact: !barEl.querySelector(".progress-lg") })); return; }
  num.textContent = String(pct);
  bump(num.parentElement);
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
export const copyText = (text, el, done = "已複製") => copy(text, done, el);

/**
 * 用 LINE 找我們的面板。正式版：按一下就打開 LINE，話先幫他打好；預覽版：複製官方 LINE ID，再複製一段寫好的話貼過去。
 * openLineSheet({ title, lead: 最上面那句說明, message: 幫客人寫好的話（可以不給） })
 */
export function openLineSheet({ title = "用 LINE 找我們", lead = "在 LINE 加我們好友，直接跟我們說。", message = "" } = {}) {
  let idEl, msgEl;
  if (isLive()) return openSheet({
    title,
    body: html`
      <p class="t-body">${lead}</p>
      ${message ? html`<div class="field"><label for="line-msg">幫你寫好的話（可以改）</label>
        <textarea class="textarea" id="line-msg" rows="4" ref=${(x) => { msgEl = x; x.value = message; }}></textarea></div>` : null}
      ${LineLink("打開 LINE", () => msgEl?.value || "")}`,
  });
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
