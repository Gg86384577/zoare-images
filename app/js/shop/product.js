// 客人版 — 批發商品頁
// 最上面一塊淡色（照商品挑的）放商品，往下都是白底：快結單的翻頁鐘 → 品名 → 價格＋VIP 價 → 規格表（交期、建議售價、尺寸…）
// 往下：尺寸 → 一次買幾個（整箱／少量、下單門檻）→ 湊單進度 → 同款其他款 → 同系列 → 上架到我的商城
// 最下面貼著：小計、數量（照訂購單位跳）、唯一的主要按鈕「加入（N 件）」。右上角可以收藏。
// 這個檔也放了三種商品頁共用的兩個零件：大圖（Gallery）、找不到商品的畫面（MissingScreen）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { glint, countUp, bump } from "../core/motion.js";
import { Shot } from "../core/shot.js";
import { Yen, fitYen, No, FlipClock } from "../core/print.js";
import { openSheet } from "../core/sheet.js";
import { SizeBlock, SpecTable } from "../core/sizes.js";
import { sizeOf, sizeText, specRows } from "../data/size.js";
import { zoneOfLine } from "../data/linezone.js";
import { getItem, listItems, familyOf } from "../data/catalog.js";
import { session, liveTier, leftNow, poolNow, cartAdd, cartQty, cartLines, checkCart, canMall } from "../data/session.js";
import { priceOf, unitOf, snapQty, vipSave, badgeOf, leadText, stockNote, poolView, vipRule, NON_MIN, GEN_MIN_QTY, CLR_MIN } from "../data/rules.js";
import { seller, listOne, listingOf, isListed, canList, stockOf, priceOfListing, preview } from "../data/seller.js";
import { onTick, Countdown, PoolBar, QtyStepper, SectionHead, SaveButton, titleParts } from "./parts.js";
import { Mini } from "./cards.js";
import { paintZone } from "./topbar.js";
import { ShareButton } from "./share.js";
import { Pager, growBars, syncPoolBar, myPools, CartButton, addWithFx, actionToast, unitShort, clockParts, openLineSheet } from "./home.js";

/* ================================================================== 批發、代購的商品頁共用（女裝的照片在 wproduct.js） */

/**
 * 商品大圖：去背的商品放在這一頁的顏色上。有很多張可以左右滑，下面有頁點（第二張以後是原本的照片）。
 * 第一張標了 data-hero：從商品卡點進來時，商品會從上一頁飛過來，長成這張。
 * gallery.img 是第一張圖（加入購物車時拿它飛過去）；gallery.show(i) 滑到第 i 張。
 */
export function Gallery(item) {
  const more = [...new Set((item.imgs || []).filter((x) => x && x !== item.img))];
  let first;
  const main = html`<span class="pd-shot is-main">${Shot(item, { eager: true, alt: item.name, ref: (x) => { first = x; x.setAttribute("data-hero", "true"); } })}</span>`;
  const extra = more.map((src) => {
    const img = html`<img class="shot-i" src=${src} alt="" loading="lazy" decoding="async">`;
    img.addEventListener("error", () => img.replaceWith(html`<span class="pd-noimg">${icon("image")}<span class="t-caption">圖片準備中</span></span>`));
    return html`<span class="pd-shot is-print"><span class="shot is-photo">${img}</span></span>`;
  });
  first.addEventListener("error", () => main.replaceChildren(html`<span class="pd-noimg">${icon("image")}<span class="t-caption">圖片準備中</span></span>`));
  const rail = html`<div class=${`pd-rail ${more.length ? "" : "is-one"}`} role="group" aria-label=${more.length ? "商品圖，可以左右滑" : "商品圖"}>${main}${extra}</div>`;
  const dots = Pager(rail, { label: "商品圖" });
  const el = html`<div class="pd-gallery">${rail}${dots ? html`<div class="pd-dots">${dots}</div>` : null}</div>`;
  el.img = first;
  el.show = (i) => dots?.go(i);
  return el;
}

/** 大標的字級：只在空格的地方斷行，最多三行，放得下多大就多大 */
export function titleSize(name, width = 350) {
  const em = (w) => [...w].reduce((k, c) => k + (/[\u2e80-\uffef]/.test(c) ? 0.955 : /[WM]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.72 : 0.56), 0), words = name.split(/\s+/).map(em);
  for (const size of [30, 27, 24]) {
    let lines = 1, x = 0, fits = true;
    for (const w of words) { const px = w * size; if (px > width) { fits = false; break; } if (x && x + size * 0.25 + px > width) { lines += 1; x = px; } else x += (x ? size * 0.25 : 0) + px; }
    if (fits && lines <= 2) return size;
  }
  return 22;
}

export { SpecTable };

/** 沒有尺寸的商品：規格表裡老實寫「還沒提供」，旁邊可以用 LINE 問。what＝「廠商」「官方」 */
export function AskSize(item, { who = "廠商", lead } = {}) {
  const ask = () => openLineSheet({
    title: "用 LINE 問尺寸",
    lead: lead || `這款${who}還沒提供尺寸。用 LINE 問我們，話已經幫你寫好，我們問到再回你。`,
    message: `想問尺寸：${item.name}`,
    zone: zoneOfLine(item.line),
  });
  return html`<span class="pd-nosize">${who}還沒提供<button class="btn btn-plain" type="button" @click=${ask}>用 LINE 問</button></span>`;
}

/** 倒數的翻頁鐘，橫的一排：「04 時 59 分 57 秒 結單」 */
export function ClockRow(until, word = "結單") {
  const parts = () => clockParts(until - Date.now()), clock = FlipClock(parts(), { size: 19 });
  let seen = false;
  const stop = onTick(() => { if (clock.el.isConnected) { seen = true; clock.set(parts()); } else if (seen) stop(); });
  return html`<p class="pd-clock">${clock.el}<b aria-hidden="true">${word}</b>${Countdown(until, { prefix: `${word}倒數 `, cls: "sr-only" })}</p>`;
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

const FAM = 12;                                       // 同款超過這麼多，其他的收進面板
const pageW = () => Math.min(document.getElementById("device")?.clientWidth || 390, 480);

/** 「一次要買幾個」的白話：標題一句、說明一句 */
function unitWords(item, small) {
  const u = unitOf(item, { small });
  if (item.boxed && item.type === "盒玩・盲盒") return [`整盒 ${u} 個（盲盒）`, `盲盒要整盒買：一盒 ${u} 個、款式隨機，不能單挑。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (item.boxed) return [`整箱 ${u} 個`, `這款只能整箱訂，一箱 ${u} 個。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (u === 1) return ["1 個就能買", "數量隨你加，一次加 1 個。"];
  return [`${u} 個起，每次加 ${u} 個`, `這款以 ${u} 個為一組，數量只能是 ${u}、${u * 2}、${u * 3}…`];
}

/** 一組一組排給你看：選了幾組就排幾組（最多畫 3 組），後面寫再加一次會變幾個 */
function UnitDots(item, small, qty) {
  const u = unitOf(item, { small });
  const groups = Math.max(1, Math.round(qty / u));
  const shown = Math.min(groups, u > 6 ? 2 : 3);
  // 12 個以內直接把商品排出來，看得到一組是多少；更多就畫箱子加數字
  const group = (cls) => (u <= 12
    ? html`<span class="pd-group ${cls}" style=${`--cols:${u > 6 ? Math.ceil(u / 2) : u}`}>${Array.from({ length: u }, () => html`<i>${Shot(item, { shadow: false })}</i>`)}</span>`
    : html`<span class="pd-group is-box ${cls}">${icon("box")}<b class="fat">${u}</b></span>`);
  return html`<div class="pd-dotsrow" role="img" aria-label=${`現在選了 ${qty} 個，一組 ${u} 個`}>
    ${Array.from({ length: shown }, (_, i) => group(i === shown - 1 ? "fx-pop" : ""))}
    ${groups > shown ? html`<span class="t-name t-strong nowrap">…共 ${groups} 組</span>` : null}
    <span class="pd-next t-caption nowrap">再加就是 ${qty + u} 個</span>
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
  // 同款很多的（最多一百多款）：這裡只放這一款前後的幾個，其他的打開面板看
  const at = family.findIndex((f) => f.id === item.id), from = Math.max(0, Math.min(at - 2, family.length - FAM)), near = family.slice(from, from + FAM);
  const FamCard = (f, close) => html`<button class=${`pd-famcard ${f.id === item.id ? "is-on" : ""}`} type="button" aria-current=${f.id === item.id ? "true" : null} @click=${() => { close?.(); if (f.id !== item.id) nav.replace("product", { id: f.id }); }}>
    <span class="pcard-img pd-famimg">${Shot(f, { shadow: false })}</span>
    <b class="clamp-2">${f.variant || f.name}</b><span class="num">${nt(priceOf(f, tier))}</span>
  </button>`;
  const allFamily = () => { const s = openSheet({ title: `${item.fam}，共 ${family.length} 款`, body: html`<div class="pd-famall"></div>` }); s.body.firstElementChild.append(...family.map((f) => FamCard(f, s.close))); };
  const opts = () => ({ small });
  const price = () => priceOf(item, tier, opts());
  const poolId = () => (small && item.small ? item.small.pool : item.pool);

  const gallery = Gallery(item);
  const cartBtn = CartButton();
  const size = sizeOf(item), specs = specRows(item).filter(([k]) => k !== "尺寸");      // 有尺寸的：下面有一整頁方格紙；沒有的：表格裡老實寫

  /* ---- 價格：大大的數字，旁邊一小塊講 VIP ---- */
  const priceHost = html`<div class="pd-pricebox"></div>`;
  let shownPrice = null;
  function paintPrice() {
    const p = price();
    const save = vipSave(item, opts());
    const vip = item.clr ? html`<span class="pd-vip"><b>不分會員同價</b><span>跳樓大拍賣</span></span>`
      : tier === "vip" ? (save ? html`<span class="pd-vip"><b>你的 VIP 價</b><span>比原價 ${nt(priceOf(item, "none", opts()))} 省 ${nt(save).slice(3)}</span></span>` : null)
      : save ? html`<button class="pd-vip" type="button" @click=${() => nav.push("member")}><b>VIP <span class="num">${nt(priceOf(item, "vip", opts()))}</span></b><span>每個省 ${nt(save)}</span>${icon("chev-r", "ic-xs")}<span class="sr-only">，看會員方案</span></button>` : null;
    const big = Yen(p, { size: fitYen(p, pageW() - 40 - 60 - (vip ? 140 : 0), 60), tag: "／個" });      // 扣掉左右留白、NT$ 和「／個」、右邊的 VIP
    priceHost.replaceChildren(html`${big}${vip}
      ${planned ? html`<p class="t-caption t-strong pd-planned">購物車裡有會員方案，這裡先用新等級的價格</p>` : null}`);
    if (shownPrice != null && shownPrice !== p) bump(big);
    shownPrice = p;
  }

  /* ---- 一次要買幾個 ---- */
  const unitHost = html`<section class="section pd-page"></section>`;
  let dotsHost, ruleHost;
  function paintUnit() {
    const [title, text] = unitWords(item, small);
    unitHost.replaceChildren(html`
      ${SectionHead(title, { sub: text })}
      <div ref=${(x) => { dotsHost = x; }}></div>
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
        <span class="t-title">${isSmall ? "少量叫貨" : "整箱叫貨"}</span>
        ${Yen(priceOf(item, tier, o), { size: 30 })}
        <span class="t-micro pd-lot"><span>${unitShort(item, o)}</span>${pool ? html`<span>湊滿${pool.target}</span><span>現在 ${pool.pct}%</span>` : html`<span>不用湊單</span>`}</span>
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
      text = vipRule(unitOf(item, opts()));
    } else if (tier === "gen") {
      goal = GEN_MIN_QTY; have = others.filter((l) => !l.item.clr).reduce((n, l) => n + l.qty, 0) + after; need = goal - have;
      text = `一般會員整張訂單要混搭滿 ${GEN_MIN_QTY} 件才能下單（不看金額，可以跟別款湊）。`;
    } else {
      goal = NON_MIN; unit = "元"; have = others.filter((l) => !l.item.clr).reduce((n, l) => n + l.sub, 0) + after * price(); need = goal - have;
      text = `非會員整張訂單要滿 ${nt(NON_MIN)} 才能下單（可以跟別款湊）。`;
    }
    const fmt = (n) => (unit === "元" ? nt(n) : `${n} 件`);
    const ok = need <= 0;
    ruleHost.replaceChildren(html`<div class=${`pd-rule ${ok ? "is-ok" : ""}`}>
      <p class="t-name">${text}</p>
      ${goal ? html`<span class="progress progress-lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.min(100, Math.round((have / goal) * 100))} aria-label="離下單門檻多遠"><i style=${`width:${Math.min(100, Math.max(4, (have / goal) * 100))}%`}></i></span>
        <p class="pd-rule-n">${ok ? html`加入後共 ${fmt(have)}，<b>可以下單</b>` : html`加入後共 ${fmt(have)}，<b>還差 ${fmt(need)}</b>`}</p>` : null}
      ${goal && !ok && !item.clr ? html`<button class="btn btn-plain" type="button" @click=${() => nav.push("member")}>VIP 不用湊總件數，看會員方案</button>` : null}
    </div>`);
  }

  /* ---- 湊單進度 ---- */
  const poolHost = html`<section class="section pd-page"></section>`;
  let poolShown = "";
  function paintPool() {
    const pool = poolId() ? poolNow(poolId()) : null;
    if (!pool) {
      poolShown = "";
      poolHost.replaceChildren(html`${SectionHead("不用湊單")}
        <p class="t-body"><b>${item.stock === "pre" ? `${leadText(item)}。` : item.clr ? "付款後直接寄出。" : "付款後就安排出貨。"}</b>${item.clr ? "限量現貨，不用等別人一起湊；賣完就沒有了。" : `${stockNote(item)}。`}</p>`);
      return;
    }
    const mine = myPools().get(pool.id);
    const key = pool.id + (mine || "");
    if (key === poolShown) { syncPoolBar(poolHost.querySelector(".pool-bar"), pool); return; }
    poolShown = key;
    const v = poolView(pool);
    poolHost.replaceChildren(html`
      ${SectionHead("湊單進度", { more: "看全部", onMore: () => nav.push("pools") })}
      <div class="soft-box">${PoolBar(pool)}</div>
      <ol class="pd-notes">
        <li>${No(1)}<span>${v.pct >= 100 ? "這一組湊滿了，正在向日本叫貨。" : small ? "少量叫貨只看這一款，大家一起湊；湊滿那天就向日本叫貨。" : "跟同一組的其他商品、其他客人一起湊；湊滿那天就向日本叫貨。"}</span></li>
        <li>${No(2)}<span>付款後才算進進度，先付款的排前面。</span></li>
        ${mine ? html`<li>${No(3)}<b>${mine === "paid" ? "你有付款的單在這組。" : "你有一張單，付款後就算進這組。"}</b></li>` : null}
      </ol>`);
  }

  /* ---- 上架到我的商城：叫過貨、付款確認了才能上架；還不行的就說清楚下一步 ---- */
  const sellHost = html`<div></div>`;
  function paintSell(justListed) {
    const can = canList(item), had = listingOf(item.id), soft = "btn btn-ghost shrink0";
    let right = null, text;
    if (!canMall()) {
      // 只有 VIP 可以開自己的商城：先說清楚，一顆按鈕去看會員方案
      text = seller.get().store.name ? "VIP 到期了，你的商城先休息。續 VIP 就能繼續上架。" : "VIP 可以開自己的商城：叫過的貨點一下就上架，每個商品都有連結可以丟給客人。";
      right = html`<button class=${soft} type="button" @click=${() => nav.push("member")}>看 VIP</button>`;
    } else if (!seller.get().store.name) {
      text = "開一家自己的商城，叫過的貨點一下就能上架，售價照你的公式算。";
      right = html`<button class=${soft} type="button" @click=${() => nav.tab("mall")}>去開店</button>`;
    } else if (isListed(item.id)) {
      const { left } = stockOf(item);
      text = `在你的商城賣 ${nt(priceOfListing(had).price)}，${left ? `還能賣 ${left} 件` : "你手上的賣完了，再叫貨就能繼續賣"}。`;
      right = html`<button class="${soft} pd-listed" type="button" @click=${() => nav.push("listing", { id: had.id })}>${icon("check")}已上架</button>`;
    } else if (can.ok) {
      // 上過架、現在「先不賣」的：點上架是把那一筆重新打開，所以先給那一筆的售價（它自己的公式或改過的價），點之前和點之後才會一樣
      const est = had ? priceOfListing(had) : preview(item);
      text = `你叫了 ${can.qty} 件。${had?.priceOverride ? "照你之前訂的售價賣" : "照你的公式賣"} ${nt(est.price)}，一件約賺 ${nt(est.profit)}（還沒扣運費）。`;
      right = html`<button class=${soft} type="button" @click=${listIt}>${icon("store")}上架</button>`;
    } else if (can.code === "unpaid") {
      text = `你叫了 ${can.qty} 件，${can.why}。`;
      right = html`<button class=${soft} type="button" @click=${() => nav.push("order", { id: can.orderId })}>看訂單</button>`;
    } else text = can.code === "order" ? `先叫貨，付款確認後就能上架。照你的公式可以賣 ${nt(preview(item).price)}。` : `${can.why}。`;
    sellHost.replaceChildren(html`<div class="soft-box pd-sell">
      <div class="col g1 grow"><h2 class="t-title">上架到我的商城</h2><p class="t-caption t-2">${text}</p></div>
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
    <div class="pd-sum">
      <span class="clamp-1" ref=${(x) => { noteEl = x; }}></span>
      <span class="nowrap">小計<b class="fat" ref=${(x) => { subEl = x; }}></b></span>
    </div>
    <div class="pd-act">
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
    noteEl.textContent = have ? `購物車裡已經有 ${have} 個` : unitWords(item, small)[0];
    addBtn.textContent = `加入（${qty} 件）`;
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
  const { t, rest } = titleParts(item);
  const el = Screen({
    title: item.name,
    mast: "own",
    pg: "zone",
    back: true,
    className: "sb sb-product",
    right: html`${cartBtn}${ShareButton(item)}${SaveButton(item)}`,
    cta,
    body: html`
      <section class="pd-first pg-zone"><div class="pd-stage">${gallery}</div></section>
      <section class="section pd-head">
          ${item.deadline && !closed ? ClockRow(item.deadline) : null}
          <h1 class="pd-t" data-title style=${`--t:${titleSize(t)}px`}>${t}</h1>
          <p class="pd-by"><button type="button" @click=${() => nav.tab("browse", { q: item.series })}>${item.series}</button>${rest.map((x) => html`<span>${x}</span>`)}${stockLeft != null ? html`<span>${stockLeft > 0 ? `剩 ${stockLeft} 個` : "賣完了"}</span>` : null}</p>
          ${priceHost}
          ${SpecTable([
            [badge.text, html`<b>${leadText(item)}</b>${item.clr ? null : html`<br>${stockNote(item)}`}`],
            ["出貨時間", item.stock === "pre" && item.shipText ? item.shipText : ""],
            ["建議售價", item.retail ? html`<b>${nt(item.retail)}</b>，照這個價賣，一個約賺 ${nt(item.retail - price())}（還沒扣運費）` : ""],
            ["尺寸", size ? sizeText(size) : AskSize(item)],
            ...(size ? [] : specs),
            ["種類", item.type],
            ["取貨", "7-11 賣貨便，到店取貨"],
          ])}
      </section>

      ${size ? html`<section class="section pd-page">
        ${SectionHead("尺寸規格", { sub: "放在方格紙上比給你看" })}
        ${SizeBlock(item)}
      </section>` : null}

      ${unitHost}
      ${poolHost}

      ${family.length > 1 ? html`<section class="section pd-page">
        ${SectionHead("同款其他款", { sub: `${item.fam}，共 ${family.length} 款`, ...(family.length > FAM ? { more: "看全部", onMore: allFamily } : {}) })}
        <div class="hscroll pd-fam">${near.map((f) => FamCard(f))}</div>
      </section>` : null}

      ${more.length ? html`<section class="section pd-page">
        ${SectionHead(`更多${item.series}`, { more: "看全部", onMore: () => nav.tab("browse", { q: item.series }) })}
        <div class="hscroll">${more.map((x) => Mini(x, { tier }))}</div>
      </section>` : null}

      <section class="section pd-page">${sellHost}</section>`,
  });

  el.onShow = () => {
    const on = el.querySelector(".pd-fam .is-on");
    if (on) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 20;      // 同款那一排先捲到現在看的這一款
    if (!el.classList.contains("no-fx")) growBars(el);
  };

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
  paintZone(el, "jp");
  // 結單時間一到，整頁重畫成「已結單」
  const closeTimer = item.deadline && !closed ? setTimeout(() => { if (el.isConnected) nav.refresh(); }, Math.min(item.deadline - Date.now() + 500, 2 ** 31 - 1)) : 0;
  el.onDestroy = () => { offSession(); offSeller(); clearTimeout(closeTimer); };
  return el;
}
