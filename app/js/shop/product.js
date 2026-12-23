// 客人版 — 批發商品頁
// 由上到下：大圖 → 徽章與交期（快結單有倒數）→ 品名 → 價格（VIP 比價）→ 建議售價
//          → 一次要買幾個（整箱／少量、下單門檻）→ 湊單進度 → 同款其他款 → 規格 → 同系列 → 上架到我的商城
// 最下面貼著：小計、數量（照訂購單位跳）、唯一的主要按鈕「加入（N 件）」。
// 這個檔也放了三種商品頁共用的兩個零件：大圖（Gallery）、找不到商品的畫面（MissingScreen）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { glint, countUp, bump } from "../core/motion.js";
import { getItem, listItems, familyOf } from "../data/catalog.js";
import { session, liveTier, leftNow, poolNow, cartAdd, cartQty, cartLines, checkCart } from "../data/session.js";
import { priceOf, unitOf, snapQty, vipSave, badgeOf, leadText, stockNote, poolView, NON_MIN, GEN_MIN_QTY, CLR_MIN } from "../data/rules.js";
import { seller, listOne, listingOf, isListed, canList, stockOf, priceOfListing, preview } from "../data/seller.js";
import { toneOf, Badge, Countdown, MiniCard, PoolBar, QtyStepper, SectionHead } from "./parts.js";
import { Pager, growBars, syncPoolBar, myPools, CartButton, addWithFx, actionToast, unitShort } from "./home.js";

/* ================================================================== 三種商品頁共用 */

/**
 * 商品大圖。只有一張就是一張；有很多張可以左右滑，下面有頁點。
 * 第一張標了 data-hero：從商品卡點進來時，小圖會「長」成這張。
 * gallery.img 是第一張圖（加入購物車時拿它飛過去）；gallery.show(i) 滑到第 i 張。
 */
export function Gallery(item, { tall = false } = {}) {
  const srcs = [...new Set([item.img, ...(item.imgs || [])].filter(Boolean))];
  let first;
  const shot = (src, i) => {
    const photo = tall || (i === 0 && item.photo);
    const box = html`<span class="pcard-img tone-${toneOf(item)} ${photo ? "is-photo" : ""} pd-shot is-loading">
      <img src=${src} alt=${i ? "" : item.name} data-hero=${i === 0} decoding="async" />
    </span>`;
    const img = box.querySelector("img");
    if (i === 0) first = img;
    const ready = () => box.classList.remove("is-loading");
    img.addEventListener("load", ready);
    img.addEventListener("error", () => { ready(); box.classList.add("is-broken"); img.replaceWith(html`<span class="pd-noimg">${icon("image")}<span class="t-caption">圖片準備中</span></span>`); });
    if (img.complete && img.naturalWidth) ready();
    return box;
  };
  const rail = html`<div class="pd-rail ${tall ? "is-tall" : ""}" aria-label=${srcs.length > 1 ? "商品圖，可以左右滑" : "商品圖"}>${srcs.map(shot)}</div>`;
  const dots = Pager(rail, { label: "商品圖" });
  const el = html`<div class="pd-gallery fx-fade">${rail}${dots ? html`<div class="pd-dots glass">${dots}</div>` : null}</div>`;
  el.img = first;
  el.show = (i) => dots?.go(i);
  return el;
}

/** 找不到商品（已下架、連結錯了）：說明＋一條出路 */
export function MissingScreen(text = "可能已經下架或結單了。") {
  return Screen({
    title: "找不到這個商品",
    back: true,
    className: "sb",
    body: html`<div class="section"><div class="empty">${icon("search")}<p class="t-title">找不到這個商品</p><p class="t-caption">${text}</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("browse", { cat: "" })}>去逛逛其他商品</button></div></div>`,
  });
}

/* ================================================================== 批發商品頁 */

/** 「一次要買幾個」的白話：標題一句、說明一句 */
function unitWords(item, small) {
  const u = unitOf(item, { small });
  if (item.boxed && item.type === "盒玩・盲盒") return [`整盒 ${u} 個（盲盒）`, `盲盒要整盒買：一盒 ${u} 個、款式隨機，不能單挑。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (item.boxed) return [`整箱 ${u} 個`, `這款只能整箱訂，一箱 ${u} 個。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (u === 1) return ["1 個就能買", "數量隨你加，一次加 1 個。"];
  return [`${u} 個起，每次加 ${u} 個`, `這款以 ${u} 個為一組，數量只能是 ${u}、${u * 2}、${u * 3}…`];
}

/** 一組一組的小圓點：選了幾組就亮幾組（最多畫 3 組），後面寫再加一次會變幾個 */
function UnitDots(item, small, qty) {
  const u = unitOf(item, { small });
  const groups = Math.max(1, Math.round(qty / u));
  const shown = Math.min(groups, 3);
  // 6 個以內排一排；7～12 個排成兩排（像一盒）；更多就畫箱子加數字
  const group = (cls) => (u <= 12
    ? html`<span class="pd-group ${u > 6 ? "is-grid" : ""} ${cls}" style=${`--cols:${u > 6 ? Math.ceil(u / 2) : u}`}>${Array.from({ length: u }, () => html`<i></i>`)}</span>`
    : html`<span class="pd-group is-box ${cls}">${icon("box", "ic-sm")}<b class="num">${u}</b></span>`);
  return html`<div class="pd-dotsrow" role="img" aria-label=${`現在選了 ${qty} 個，一組 ${u} 個`}>
    ${Array.from({ length: shown }, (_, i) => group(i === shown - 1 ? "is-on fx-pop" : "is-on"))}
    ${groups > shown ? html`<span class="t-caption t-strong t-action nowrap">…共 ${groups} 組</span>` : null}
    <span class="pd-next t-caption t-2 nowrap">${icon("plus", "ic-xs")}再加就是 ${qty + u} 個</span>
  </div>`;
}

export default function Product({ params }) {
  const item = getItem(params?.id);
  if (!item || item.line !== "jp") return MissingScreen();

  const tier = checkCart("jp").tier;                  // 購物車裡有會員方案時，照結帳會用的等級顯示
  const planned = tier !== liveTier();                // 車裡的方案讓這張單的等級跟你現在的不一樣
  let small = false;                                  // false＝整箱叫貨（一般）｜true＝少量叫貨
  let qty = snapQty(item, 1);                         // 預設一組
  const stockLeft = leftNow(item);                    // 限量商品現在剩幾個（扣掉已經下單的）；不限量是 null
  const soldOut = stockLeft != null && stockLeft < unitOf(item);
  const closed = !!item.deadline && item.deadline <= Date.now();     // 結單時間過了：不能再加入（下單檢查也會擋）
  const family = familyOf(item);
  const more = listItems({ line: "jp", series: item.series }).filter((x) => x.id !== item.id && !family.includes(x)).slice(0, 10);
  const opts = () => ({ small });
  const price = () => priceOf(item, tier, opts());
  const poolId = () => (small && item.small ? item.small.pool : item.pool);

  const gallery = Gallery(item);
  const cartBtn = CartButton();

  /* ---- 價格 ---- */
  const priceHost = html`<div class="col g2"></div>`;
  let shownPrice = price();
  function paintPrice() {
    const p = price();
    const save = vipSave(item, opts());
    let big;
    priceHost.replaceChildren(html`
      <div class="row g2 wrap pd-price">
        <span class="t-price-xl" ref=${(x) => { big = x; }}>${nt(p)}</span>
        <span class="t-caption t-2">／個</span>
        ${tier === "vip" && save ? html`<s class="t-caption t-2 num">${nt(priceOf(item, "none", opts()))}</s>` : null}
        <span class="tag ${tier === "vip" && save ? "tag-vip" : ""}">${item.clr ? "大家同價" : tier === "vip" ? "VIP 價" : "一般價"}</span>
      </div>
      ${planned ? html`<span class="row g1 t-caption t-strong t-action">${icon("info", "ic-xs")}購物車裡有會員方案，這裡先用新等級的價格</span>` : null}
      ${tier !== "vip" && save ? html`<button class="pd-vip press" type="button" @click=${() => nav.push("member")}>
        <span class="tag tag-vip">VIP</span>
        <span class="t-caption grow"><b class="num">${nt(priceOf(item, "vip", opts()))}</b>・每個再省 <b class="num">${nt(save)}</b></span>
        <span class="row g1 t-caption t-strong t-action nowrap">看 VIP${icon("chev-r", "ic-xs")}</span>
      </button>` : null}
      ${tier === "vip" && save ? html`<span class="row g1 t-caption t-strong t-ok">${icon("check", "ic-xs")}已經用 VIP 價，每個省 ${nt(save)}</span>` : null}
      ${item.retail ? html`<span class="row g2 t-caption t-2 pd-retail">${icon("coin", "ic-sm")}<span>建議售價 <b class="num">${nt(item.retail)}</b>，照這個價賣，一個賺 <b class="num">${nt(item.retail - p)}</b></span></span>` : null}`);
    if (shownPrice !== p) countUp(big, p, { from: shownPrice, ms: 420, fmt: nt });
    shownPrice = p;
  }

  /* ---- 一次要買幾個 ---- */
  const unitHost = html`<div class="card card-pad col g4"></div>`;
  let dotsHost, ruleHost;
  function paintUnit() {
    const [title, text] = unitWords(item, small);
    unitHost.replaceChildren(html`
      <div class="col g1"><span class="t-caption t-2 t-strong">一次要買幾個</span><span class="t-title">${title}</span></div>
      <div ref=${(x) => { dotsHost = x; }}></div>
      <p class="t-caption t-2">${text}</p>
      ${item.small ? LotSwitch() : null}
      <div ref=${(x) => { ruleHost = x; }}></div>`);
    paintDots();
    paintRule();
  }
  const paintDots = () => dotsHost?.replaceChildren(UnitDots(item, small, qty));

  /** 整箱／少量：兩張選項卡，直接比「一次買幾個、每個多少、湊單目標」 */
  function LotSwitch() {
    const card = (isSmall) => {
      const o = { small: isSmall };
      const pool = poolView(poolNow(isSmall ? item.small.pool : item.pool));
      return html`<button class="choice ${small === isSmall ? "is-on" : ""}" type="button" aria-pressed=${String(small === isSmall)} @click=${() => pickLot(isSmall)}>
        <span class="t-caption t-strong">${isSmall ? "少量叫貨" : "整箱叫貨"}</span>
        <span class="t-title num">${nt(priceOf(item, tier, o))}</span>
        <span class="t-micro t-2">${unitShort(item, o)}</span>
        <span class="t-micro t-2">${pool ? `湊滿${pool.target}` : "不用湊單"}</span>
        ${pool ? html`<span class="t-micro t-strong t-action">現在 ${pool.pct}%</span>` : null}
      </button>`;
    };
    const diff = priceOf(item, tier, { small: true }) - priceOf(item, tier, {});
    return html`<div class="col g3">
      <div class="choices choices-2" role="group" aria-label="叫貨方式">${card(false)}${card(true)}</div>
      <p class="t-caption t-2">${small
        ? `少量：每個貴 ${nt(diff)}，但只看這一款，湊滿約 NT$10,000 就叫貨。`
        : "整箱：跟同一組的商品一起湊，湊滿約 NT$30,000 就叫貨，價格比較便宜。"}</p>
    </div>`;
  }
  function pickLot(isSmall) {
    if (small === isSmall) return;
    small = isSmall;
    qty = snapQty(item, 1, opts());
    paintPrice(); paintUnit(); paintPool(); paintStepper(); syncQty();
  }

  /** 下單門檻（照會員等級），連同「加入後還差多少」一起講 */
  function paintRule() {
    if (!ruleHost) return;
    if (soldOut || closed) { ruleHost.replaceChildren(); return; }      // 賣完、結單了就不用再講「加入後還差多少」
    const lines = cartLines("jp").filter((l) => l.item);
    const mine = lines.find((l) => l.id === item.id && !!l.small === small);
    const others = lines.filter((l) => l !== mine);
    const after = (mine?.qty || 0) + qty;               // 加入之後這款有幾個
    let text, need = 0, have = 0, goal = 0, unit = "件";
    if (item.clr) {
      goal = CLR_MIN; have = others.filter((l) => l.item.clr).reduce((n, l) => n + l.qty, 0) + after; need = goal - have;
      text = `跳樓大拍賣要在專區混搭滿 ${CLR_MIN} 件才能下單（不用會員、不用湊單）。`;
    } else if (tier === "vip") {
      text = "VIP 沒有門檻，1 件也能下單。";
    } else if (tier === "gen") {
      goal = GEN_MIN_QTY; have = others.filter((l) => !l.item.clr).reduce((n, l) => n + l.qty, 0) + after; need = goal - have;
      text = `一般會員整張訂單要混搭滿 ${GEN_MIN_QTY} 件才能下單（不看金額，可以跟別款湊）。`;
    } else {
      goal = NON_MIN; unit = "元"; have = others.filter((l) => !l.item.clr).reduce((n, l) => n + l.sub, 0) + after * price(); need = goal - have;
      text = `非會員整張訂單要滿 ${nt(NON_MIN)} 才能下單（可以跟別款湊）。`;
    }
    const fmt = (n) => (unit === "元" ? nt(n) : `${n} 件`);
    const ok = need <= 0;
    ruleHost.replaceChildren(html`<div class="notice ${goal ? (ok ? "notice-ok" : "notice-need") : "notice-ok"} pd-rule">
      ${icon(goal && !ok ? "info" : "check")}
      <div class="col g2 grow">
        <span>${text}</span>
        ${goal ? html`<span class="t-strong">${ok ? `加入後共 ${fmt(have)}，已經可以下單。` : `加入後共 ${fmt(have)}，還差 ${fmt(need)}。`}</span>
          <span class="progress ${ok ? "is-ok" : "is-need"}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.min(100, Math.round((have / goal) * 100))} aria-label="離下單門檻多遠"><i style=${`width:${Math.min(100, Math.max(4, (have / goal) * 100))}%`}></i></span>` : null}
        ${goal && !ok && !item.clr ? html`<button class="btn btn-plain pd-rule-go" type="button" @click=${() => nav.push("member")}>VIP 沒有門檻，看會員方案${icon("chev-r", "ic-sm")}</button>` : null}
      </div>
    </div>`);
  }

  /* ---- 湊單進度 ---- */
  const poolHost = html`<div class="col g3"></div>`;
  let poolShown = "";
  function paintPool() {
    const pool = poolId() ? poolNow(poolId()) : null;
    if (!pool) {
      poolShown = "";
      poolHost.replaceChildren(html`<div class="card card-pad row g4 top">
        <span class="mono tone-3">${icon("truck")}</span>
        <div class="col g1 grow"><span class="t-caption t-2 t-strong">不用湊單</span>
          <span class="t-title">${item.stock === "pre" ? leadText(item) : item.clr ? "付款後直接寄出" : "付款後就安排出貨"}</span>
          <span class="t-caption t-2">${item.clr ? "限量現貨，不用等別人一起湊；賣完就沒有了。" : `${stockNote(item)}。`}</span></div>
      </div>`);
      return;
    }
    const mine = myPools().get(pool.id);
    const key = pool.id + (mine || "");
    if (key === poolShown) { syncPoolBar(poolHost.querySelector(".pool-bar"), pool); return; }
    poolShown = key;
    const v = poolView(pool);
    poolHost.replaceChildren(html`<button class="card card-pad col g4 pd-pool press" type="button" @click=${() => nav.push("pools")}>
      <span class="row between g3"><span class="t-caption t-2 t-strong">湊單進度</span><span class="row g1 t-caption t-strong t-action nowrap">看全部湊單${icon("chev-r", "ic-xs")}</span></span>
      ${PoolBar(pool)}
      <span class="col g2 t-caption">
        <span class="row g2 top">${icon("users", "ic-sm")}<span>${v.pct >= 100 ? "這一組湊滿了，正在向日本叫貨。" : small ? "少量叫貨只看這一款，大家一起湊；湊滿那天就向日本叫貨。" : "跟同一組的其他商品、其他客人一起湊；湊滿那天就向日本叫貨。"}</span></span>
        <span class="row g2 top">${icon("coin", "ic-sm")}<span>付款後才算進進度，先付款的排前面。</span></span>
        ${mine ? html`<span class="row g2 top ${mine === "paid" ? "t-ok" : "t-need"} t-strong">${icon(mine === "paid" ? "check" : "clock", "ic-sm")}<span>${mine === "paid" ? "你有付款的單在這組" : "你有一張單，付款後就算進這組"}</span></span>` : null}
      </span>
    </button>`);
  }

  /* ---- 上架到我的商城：叫過貨、付款確認了才能上架；還不行的就說清楚下一步 ---- */
  const sellHost = html`<div></div>`;
  function paintSell(justListed) {
    const can = canList(item), had = listingOf(item.id), soft = "btn btn-soft shrink0";
    let right = null, text;
    if (!seller.get().store.name) {
      text = "開一家自己的商城，叫過的貨點一下就能上架，售價照你的公式算。";
      right = html`<button class=${soft} type="button" @click=${() => nav.tab("mall")}>去開店</button>`;
    } else if (isListed(item.id)) {
      const { left } = stockOf(item);
      text = `在你的商城賣 ${nt(priceOfListing(had).price)}，${left ? `還能賣 ${left} 件` : "你手上的賣完了，再叫貨就能繼續賣"}。`;
      right = html`<button class="${soft} pd-listed" type="button" @click=${() => nav.push("listing", { id: had.id })}>${icon("check")}已上架</button>`;
    } else if (can.ok) {
      // 上過架、現在「先不賣」的：點上架是把那一筆重新打開，所以先給那一筆的售價（它自己的公式或改過的價），點之前和點之後才會一樣
      const est = had ? priceOfListing(had) : preview(item);
      text = `你叫了 ${can.qty} 件。${had?.priceOverride ? "照你之前訂的售價賣" : "照你的公式賣"} ${nt(est.price)}，一件賺 ${nt(est.profit)}。`;
      right = html`<button class=${soft} type="button" @click=${listIt}>${icon("store")}上架</button>`;
    } else if (can.code === "unpaid") {
      text = `你叫了 ${can.qty} 件，${can.why}。`;
      right = html`<button class=${soft} type="button" @click=${() => nav.push("order", { id: can.orderId })}>看訂單</button>`;
    } else text = can.code === "order" ? `先叫貨，付款確認後就能上架。照你的公式可以賣 ${nt(preview(item).price)}。` : `${can.why}。`;
    sellHost.replaceChildren(html`<div class="card card-pad row g4">
      <div class="col g1 grow"><span class="t-name t-strong">上架到我的商城</span><span class="t-caption t-2">${text}</span></div>
      ${right}
    </div>`);
    if (justListed) bump(sellHost.querySelector(".pd-listed"));
  }
  function listIt() {
    try {
      const listing = listOne(item.id);
      paintSell(true);
      actionToast(`已上架，售價 ${nt(priceOfListing(listing).price)}`, "去看看", () => nav.tab("mall"), { icon: "store" });
    } catch (err) {
      actionToast(err.message || "現在不能上架", "知道了", () => {}, { icon: "alert" });
    }
  }

  /* ---- 貼底：小計、數量、加入 ---- */
  let subEl, noteEl, addBtn, stepHost;
  let shownSub = 0;
  const cta = html`<div class="pd-cta">
    <div class="row between g3">
      <span class="row g2"><span class="t-micro t-2">小計</span><span class="t-price" ref=${(x) => { subEl = x; }}></span></span>
      <span class="t-micro t-2 clamp-1" ref=${(x) => { noteEl = x; }}></span>
    </div>
    <div class="row g3">
      <span ref=${(x) => { stepHost = x; }}></span>
      <button class="btn btn-primary btn-lg" type="button" disabled=${soldOut || closed} ref=${(x) => { addBtn = x; }} @click=${add}></button>
    </div>
  </div>`;
  function paintStepper() {
    stepHost.replaceChildren(soldOut || closed ? "" : QtyStepper({ item, small, value: qty, min: unitOf(item, opts()), onChange: (n) => { qty = n; syncQty(); paintDots(); paintRule(); } }));
  }
  function syncQty() {
    const sub = qty * price();
    const have = cartQty(item.id, opts());
    if (soldOut) { subEl.textContent = nt(0); noteEl.textContent = "這款賣完了"; addBtn.textContent = "賣完了"; return; }
    if (closed) { subEl.textContent = nt(0); noteEl.textContent = "這款已經結單，不能下單"; addBtn.textContent = "已結單"; return; }
    countUp(subEl, sub, { from: shownSub, ms: 320, fmt: nt });
    shownSub = sub;
    noteEl.textContent = have ? `購物車裡已經有 ${have} 個` : `${qty} 個 × ${nt(price())}`;
    addBtn.replaceChildren(icon("bag"), `加入（${qty} 件）`);
  }
  function add() {
    if (soldOut || closed || (item.deadline && item.deadline <= Date.now())) return;
    addWithFx(gallery.img, cartBtn, () => {
      const total = cartAdd(item.id, qty, opts());
      return total > qty ? `已加入 ${qty} 個，購物車裡這款共 ${total} 個` : `已加入 ${qty} 個`;
    });
    glint(addBtn);
    bump(subEl);
    syncQty();
    paintRule();
  }

  paintPrice(); paintUnit(); paintPool(); paintSell(); paintStepper(); syncQty();

  const badge = badgeOf(item);
  const el = Screen({
    back: true,
    className: "sb sb-product sb-cta2",
    right: cartBtn,
    cta,
    body: html`
      <div class="pd-top">${gallery}</div>

      <div class="section section-tight pd-head fx-rise" style="--i:1">
        <div class="row g2 wrap">
          ${Badge(item)}
          ${item.clr ? html`<span class="badge badge-${badge.kind}">${badge.text}</span>` : null}
          ${item.clr && stockLeft != null ? html`<span class="badge badge-mute">${stockLeft > 0 ? `剩 ${stockLeft} 個` : "賣完了"}</span>` : null}
          ${item.deadline ? html`<span class="badge badge-hot">${icon("clock")}${Countdown(item.deadline, { prefix: "結單倒數 " })}</span>` : null}
        </div>
        <h2 class="t-heading">${item.name}</h2>
        <p class="row g2 top t-caption t-2">${icon(item.pool ? "plane" : "truck", "ic-sm")}<span><b class="t-strong pd-lead">${leadText(item)}</b>${item.clr ? "" : `。${stockNote(item)}`}</span></p>
      </div>

      <div class="section section-tight fx-rise" style="--i:2">${priceHost}</div>
      <div class="section fx-rise" style="--i:3">${unitHost}</div>
      <div class="section fx-rise" style="--i:4">${poolHost}</div>

      ${family.length > 1 ? html`<div class="section fx-rise" style="--i:5">
        ${SectionHead("同款其他款", { sub: `${item.fam}・共 ${family.length} 款` })}
        <div class="hscroll hs-room pd-fam">
          ${family.map((f) => html`<button class="pd-famcard ${f.id === item.id ? "is-on" : ""} press" type="button" aria-current=${f.id === item.id ? "true" : null} @click=${() => { if (f.id !== item.id) nav.replace("product", { id: f.id }); }}>
            <span class="pcard-img tone-${toneOf(f)} ${f.photo ? "is-photo" : ""}"><img src=${f.img} alt="" loading="lazy" /></span>
            <span class="t-micro t-strong clamp-1">${f.variant || f.name}</span>
            <span class="t-micro num t-2">${nt(priceOf(f, tier))}</span>
          </button>`)}
        </div>
      </div>` : null}

      <div class="section fx-rise" style="--i:6">
        ${SectionHead("商品資料")}
        <div class="card card-pad col g3 pd-spec">
          <div class="kv"><span class="t-caption t-2">類型</span><span class="t-caption t-strong">${item.type}</span></div>
          <div class="kv"><span class="t-caption t-2">角色・系列</span><button class="btn btn-plain pd-series" type="button" @click=${() => nav.tab("browse", { q: item.series })}>${item.series}${icon("chev-r", "ic-sm")}</button></div>
          <div class="kv"><span class="t-caption t-2">從哪裡出貨</span><span class="t-caption t-strong">${badge.text}（不是台灣現貨）</span></div>
          ${item.stock === "pre" && item.shipText ? html`<div class="kv"><span class="t-caption t-2">預購出貨時間</span><span class="t-caption t-strong">${item.shipText}</span></div>` : null}
          <div class="kv"><span class="t-caption t-2">取貨</span><span class="t-caption t-strong">7-11 賣貨便，到店取貨</span></div>
          ${item.spec ? html`<div class="kv pd-kv-long"><span class="t-caption t-2">規格</span><span class="t-caption t-strong">${item.spec}</span></div>` : null}
        </div>
      </div>

      ${more.length ? html`<div class="section fx-rise" style="--i:7">
        ${SectionHead(`更多${item.series}`, { more: "看全部", onMore: () => nav.tab("browse", { q: item.series }) })}
        <div class="hscroll hs-room">${more.map((x) => MiniCard(x, { tier }))}</div>
      </div>` : null}

      <div class="section fx-rise" style="--i:8">${sellHost}</div>`,
  });

  el.onShow = () => { if (!el.classList.contains("no-fx")) growBars(el); };

  // 湊單進度、購物車、會員等級、我的商城有變，就更新對應的那一小塊
  let last = session.get();
  const offSession = session.subscribe((s) => {
    const prev = last;
    last = s;
    if (!el.isConnected) return;
    if (s.user.tier !== prev.user.tier || (s.cart !== prev.cart && checkCart("jp").tier !== tier)) { nav.refresh(); return; }
    if (s.orders !== prev.orders && leftNow(item) !== stockLeft) { nav.refresh(); return; }       // 下單或取消後，剩餘數量變了
    if (s.pools !== prev.pools || s.orders !== prev.orders) paintPool();
    if (s.cart !== prev.cart) { cartBtn.sync(); syncQty(); paintRule(); }
  });
  const offSeller = seller.subscribe(() => { if (el.isConnected) paintSell(); });
  // 結單時間一到，整頁重畫成「已結單」
  const closeTimer = item.deadline && !closed ? setTimeout(() => { if (el.isConnected) nav.refresh(); }, Math.min(item.deadline - Date.now() + 500, 2 ** 31 - 1)) : 0;
  el.onDestroy = () => { offSession(); offSeller(); clearTimeout(closeTimer); };
  return el;
}
