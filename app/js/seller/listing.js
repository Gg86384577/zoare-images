// 上架的商品，跟客人那邊的商品頁同一種排法：淡色一塊放商品 → 白底往下：品名、售價、賺多少、還能賣幾件和開關。
// 再往下：售價怎麼來（照公式／自己訂）、在哪些平台賣、各平台的售價與實拿利潤、尺寸、
// 各平台的開團文案（一鍵複製）、開團圖可不可以用、這款的喊單、下架。
// 自己的商品沒有公式，售價、照片、庫存都回「商品資料」改；找不到叫貨訂單的會暫停，並說清楚下一步。
// 這一頁改什麼都是直接改畫面上那一塊，不整頁重畫（輸入框才不會失焦）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, shake } from "../core/motion.js";
import { tidy } from "../core/number.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { getPlan } from "../data/rules.js";
import { hasPack, isLive, shopInfo } from "../data/session.js";
import { formulaText } from "../data/formula.js";
import { postCopy, copyIsClean } from "../data/copy.js";
import { LinkBox } from "./linkbox.js";
import { keepLost, dropLost } from "../data/mallsync.js";
import { LIMIT, seller, costOf, getFormula, getPlatform, platformsOf, getListing, itemOf, choicesOf, stockOf, pausedOf, toggleListing, setPrice, setListingFormula, setListingPlatforms, priceOfListing, unlist, restoreListing, addPlusOnes, setDeadline, sized } from "../data/seller.js";
import { sizeOf, chartOf } from "../data/size.js";
import { SizeBlock, SizeChart } from "../core/sizes.js";
import { openMeasure } from "./sizeform.js";
import { Tally } from "../core/print.js";
import { Shot, pageOf } from "../core/shot.js";
import { titleSize } from "../shop/product.js";
import { SectionHead, openItem, titleParts } from "../shop/parts.js";
import { ready, Loading, ItemBadge, PlatDot, ProfitChip, StepsList, YenNum, opOf, pickFormula, feeText, roomText, shortWarn, sourceNameOf, copyText, undoToast } from "./kit.js";

// 每筆上架上次看的是哪個平台的文案
const copyTab = new Map();

/* ---------- 這一頁寫的字：網頁和手機 app 共用 ---------- */
/** 還有幾件，拆開來講：你叫了幾件、賣掉幾件、喊了幾件（自己的商品不限量就沒有） */
export const stockRows = (room, mine) => (room.have === null ? [] : [[room.have, mine ? "庫存" : "你叫了"], room.sold ? [room.sold, "賣掉"] : null, room.promised ? [room.promised, "喊單"] : null].filter(Boolean));
export const stockSay = (room, mine) => stockRows(room, mine).map(([n, word]) => `${word} ${n} 件`).join("・");
/** 售價下面那一行：進貨價多少、照哪個公式 */
export const priceSay = (l, { cost, mine }) => [cost ? `進貨價 ${nt(cost)}` : "", mine || l.priceOverride ? "自己訂的售價" : `套「${getFormula(l.formulaId).name}」`].filter(Boolean).join("・");
export const pausedSay = (paused) => `${paused.why}。這段時間客人看不到這款，喊單還留著。`;
/** 開關切了之後說的話 */
export const switchSay = (on) => (on ? "開始賣了，客人看得到" : "先不賣，喊單紀錄還留著");
export const ownPriceSay = (cost) => `這是你自己的商品，售價、照片、庫存、介紹都在商品資料裡改。${cost ? "" : "填了進貨價，就能看到賺多少。"}`;
/** 自己訂價那一格下面 */
export const ownSay = (r) => r.warn || `每賣一個約賺 ${nt(r.profit)}（還沒扣運費）。`;
export const DAIGOU_SAY = "寄回台灣的運費要到貨秤重後才知道，還沒算在進貨價裡，售價記得留一點。";
/** 各平台賣多少、收多少、拿多少。noCost＝沒填進貨價：算不出賺多少，改寫扣掉手續費拿到多少 */
export const platRows = (l, noCost) => platformsOf(l).map((p) => {
  const r = priceOfListing(l, p.id), keep = noCost ? r.price - r.fee : r.profit;
  return { p, fee: feeText(p), price: r.price, cut: r.fee, keep: Math.abs(keep), minus: !noCost && r.profit < 0, low: !noCost && !!r.warn };
});
/** 這個平台的開團文案；ok＝裡面沒有不該給客人看的字 */
export function copyFor(l, item, p, link = "") {
  const s = seller.get(), text = postCopy({ item: sized(item), price: priceOfListing(l, p.id).price, deadlineText: s.deadlineText, choices: choicesOf(item), link }, p, s.store);
  return { text, ok: copyIsClean(text, { skip: [s.store.name, s.store.lineId, item.name, s.deadlineText, link] }) };
}
/** 尺寸那一段：衣服排成尺寸表（ZOARÉ 的女裝還沒有表也算衣服），其他放方格紙 */
export function sizeState(item) {
  const it = sized(item), mine = !!item.own, wearing = !!chartOf(it) || (!mine && !!it.sizes?.length), has = wearing ? !!chartOf(it) : !!sizeOf(it), own = it.sizeBy === "shop";
  return { it, wearing, has, own, none: mine ? "這款還沒填尺寸。" : "這款廠商還沒提供尺寸。",
    say: has ? `${own ? "這是你自己量的。" : mine ? "" : "廠商給的尺寸。"}各平台的文案會自動帶上。` : "有尺寸的商品，客人比較敢下單、也比較少來問。",
    edit: mine ? (has ? "改尺寸" : "到商品資料填尺寸") : has && !own ? "" : has ? "改我量的尺寸" : "自己量了，補上去" };
}
/** 開團圖：誰可以用、怎麼用 */
export const promoSay = (can, live) => (can
  ? (live ? "每週新品的宣傳圖和 FB、IG、Threads 文案都在素材包裡，圖上會自動印你的團名。" : "開團圖下面會自動印上你的店名和 LINE ID。")
  : `印好店名的開團圖，是 VIP 和買了「開團素材包」的人才能用（單週 ${nt(getPlan("pack-week").price)}、包月 ${nt(getPlan("pack-month").price)}，VIP 免費）。`);
/** 這一款現在有誰喊（取消的不算） */
export const plusOf = (id) => seller.get().plusOnes.filter((p) => p.listingId === id && p.state !== "cancelled");
export const saidLine = (rows) => (rows.length ? `${rows.length} 筆，一共 ${rows.reduce((a, p) => a + p.qty, 0)} 件` : "還沒有人喊單，貼上留言就能整理");
/** 下架之前問的那一段 */
export function dropListingSay(item, rows, paused) {
  const linked = rows.filter((p) => p.link).length, n = rows.filter((p) => !p.link).reduce((a, p) => a + p.qty, 0);
  return `「${item.name}」會從你的商城拿掉${n ? `，你記下的 ${n} 件喊單也會一起清掉` : ""}${item.own ? "，商品資料還會留著" : ""}。${linked ? `客人從連結下的 ${linked} 張單不會不見，會移到喊單頁的「商品已經下架」那一區，聯絡方式還在。` : ""}${paused ? "" : "只是想暫停，把上面的開關關掉就好。"}`;
}
/** 下架。連結下的單不跟著消失：客人以為訂到了，店家要聯絡得到他。回傳「復原」要做的事 */
export function dropListing(id) {
  const keep = getListing(id), at = seller.get().listings.indexOf(keep), linked = plusOf(id).filter((p) => p.link);
  // 復原要放得回原本的樣子：客人從連結下的單帶著單號、聯絡方式、取貨方式（link）和下單時間
  const rows = plusOf(id).map(({ who, qty, price, pick, link, at: when }) => ({ who, qty, price, pick, ...(link ? { link, at: when } : {}) }));
  const name = itemOf(keep.itemId).name;
  unlist(id);
  const moved = keepLost(linked, name);
  // 這段時間如果又從商品庫上架了同一款，喊單就接到現在那一筆上（同一個商品只會有一筆上架）
  return () => {
    const back = restoreListing(keep, at);
    if (!back) return;
    moved.forEach(dropLost);
    if (rows.length) addPlusOnes(rows.map((r) => ({ ...r, listingId: back.id })));
  };
}

export default function Listing({ params }) {
  if (!ready()) return Loading("上架的商品");
  const id = params.id;
  const first = getListing(id);
  const item = first && itemOf(first.itemId);
  if (!first || !item) {
    return Screen({ title: "上架的商品", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("box")}<p class="t-title">這款已經不在你的商城了</p><p class="t-caption">可能剛剛下架或刪掉了。想再賣，到商品庫上架就好。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.replace("library")}>${icon("plus")}去商品庫</button></div></div>` });
  }
  const L = () => getListing(id), mine = !!item.own;
  const cost = costOf(item);
  const store = () => seller.get().store;
  const plusRows = () => plusOf(id);
  const priceEl = YenNum(0, { size: 46 });
  let profitEl, subEl, warnEl, modeHost, tableHost, copyHost, platHost, sizeHost;

  /* ---------- 最上面：商品＋現在的售價 ---------- */

  function paintHead(animate = true) {
    const r = priceOfListing(L());
    priceEl.set(r.price, { jump: animate });
    // 旁邊那一條：賺多少、幾成；利潤太低換成黃的、賠錢換成紅的，下面再把原因寫出來
    mount(profitEl, ProfitChip(r));
    if (animate) bump(profitEl);
    warnEl.textContent = r.noCost ? "" : shortWarn(r.warn);
    subEl.textContent = priceSay(L(), { cost, mine });
  }

  /* ---------- 還有幾件、在不在賣 ---------- */

  function Stock() {
    const room = stockOf(item), more = stockSay(room, mine);
    return html`<div class="col g1 grow"><b class=${`t-title ${room.over ? "t-warn" : ""}`}>${roomText(room)}</b>${more ? html`<span class="t-caption t-2 num">${more}</span>` : null}</div>`;
  }
  /** 開關：現在不能賣的（沒有付款確認的訂單）打不開，開關彈回去並說原因 */
  function Switch() {
    let word;
    const el = html`<div class="row g3 sl-open">
      <label class="switch"><input type="checkbox" checked=${first.on} aria-label="這款在賣" @change=${(e) => {
        const r = toggleListing(id);
        e.currentTarget.checked = r.on;
        word.textContent = r.on ? "在賣" : "先不賣";
        if (linkBox) linkBox.refresh();
        if (!r.ok) { shake(el); toast(r.why, { icon: "alert", ms: 3200 }); return; }
        toast(switchSay(r.on), { icon: r.on ? "check" : "pause" });
      }}><i></i></label>
      <b class="t-name" ref=${(x) => { word = x; }}>${first.on ? "在賣" : "先不賣"}</b>
    </div>`;
    return el;
  }
  const paused = pausedOf(first);
  const Paused = () => html`<div class="col g3 sl-paused"><div class="notice notice-need">${icon("clock")}<span class="grow">${pausedSay(paused)}</span></div>
    ${paused.orderId ? html`<button class="btn btn-soft" type="button" @click=${() => nav.push("order", { id: paused.orderId })}>看訂單</button>` : html`<button class="btn btn-soft" type="button" @click=${() => openItem(item)}>去叫貨</button>`}</div>`;

  /* ---------- 售價怎麼來 ---------- */

  // 自己的商品：售價就是他填的數字，回商品資料改
  const OwnPrice = () => html`<div class="col g4 sl-ownprice">
    <p class="t-body t-2">${ownPriceSay(cost)}</p>
    <button class="btn btn-ghost" type="button" @click=${() => nav.push("ownitem", { id: item.id })}>${icon("edit")}改商品資料</button></div>`;

  // 兩種方式的切換鈕只建立一次（滑塊才會滑過去），下面的內容跟著換
  const pickMode = (own) => {
    if (!!L().priceOverride === own) return;
    setPrice(id, own ? priceOfListing(L()).price : null);
    repaint();
  };
  const seg = html`<div class="seg" role="group" aria-label="售價怎麼來" style="--n:2">
    <i class="seg-thumb"></i>
    <button type="button" @click=${() => pickMode(false)}>照公式算</button>
    <button type="button" @click=${() => pickMode(true)}>自己訂價</button>
  </div>`;

  function paintMode() {
    const l = L();
    const own = !!l.priceOverride;
    const f = getFormula(l.formulaId);
    seg.style.setProperty("--i", own ? 1 : 0);
    seg.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("is-on", (i === 1) === own); b.setAttribute("aria-pressed", String((i === 1) === own)); });
    if (!own) {
      mount(modeHost, html`
        <button class="sl-fpick fx-fade" type="button" @click=${() => pickFormula({
          title: "這款用哪個公式", note: "只改這一款，不會動到其他商品。", currentId: l.formulaId, cost,
          onPick: (fid) => { if (fid !== L().formulaId) { setListingFormula(id, fid); repaint(); toast(`改套「${getFormula(fid).name}」`, { icon: "calc" }); } },
        })}>
          <span class="sl-fop fat" aria-hidden="true">${opOf(f)}</span>
          <span class="col grow"><span class="t-name t-strong">${f.name}</span><span class="t-caption t-2">${formulaText(f)}</span></span>
          <span class="row t-caption t-strong nowrap">換公式${icon("chev-r", "ic-xs")}</span>
        </button>
        ${StepsList(priceOfListing(l).steps)}`);
      return;
    }
    let input, hint, field;
    const formulaPrice = priceOfListing({ ...l, priceOverride: undefined }).price;
    const say = (r) => { hint.textContent = ownSay(r); hint.classList.toggle("t-warn", !!r.warn); };
    const apply = (n) => {
      if (!(n > 0)) { field.classList.add("is-error"); hint.textContent = "輸入大於 0 的金額"; return; }
      field.classList.remove("is-error");
      setPrice(id, n);
      say(priceOfListing(L()));
      paintHead(); paintTable(); paintCopy(false);
    };
    const nudge = (d) => { const n = Math.min(LIMIT.price, Math.max(10, (L().priceOverride || 0) + d)); input.value = String(n); bump(input); apply(n); };
    mount(modeHost, html`
      <div class="field fx-fade" ref=${(x) => { field = x; }}>
        <label for="own-price">你要賣多少（新台幣）</label>
        <div class="row g2">
          <span class="stepper"><button type="button" aria-label="減 10 元" @click=${() => nudge(-10)}>${icon("minus")}</button></span>
          <div class="input-affix grow"><input id="own-price" class="input sl-own" inputmode="numeric" autocomplete="off" value=${String(l.priceOverride)} ref=${(x) => { input = x; }}
            @input=${(e) => apply(Number(tidy(e.currentTarget, { max: String(LIMIT.price).length, last: String(L().priceOverride || "") })))}><span class="affix">元</span></div>
          <span class="stepper"><button type="button" class="is-plus" aria-label="加 10 元" @click=${() => nudge(10)}>${icon("plus")}</button></span>
        </div>
        <p class="field-hint" ref=${(x) => { hint = x; }}></p>
      </div>
      <button class="btn btn-soft btn-block" type="button" @click=${() => pickMode(false)}>${icon("undo")}回到公式價 ${nt(formulaPrice)}</button>`);
    say(priceOfListing(l));
  }

  /* ---------- 各平台：在哪裡賣、賣多少、實拿多少 ---------- */

  function paintPlats() {
    const on = new Set(L().platforms);
    const all = seller.get().platforms.filter((p) => p.on);      // 整個關掉的平台不出現；這款原本有勾的，平台再打開就回來
    mount(platHost, all.map((p) => html`<button class="chip ${on.has(p.id) ? "is-on" : ""}" type="button" aria-pressed=${String(on.has(p.id))}
      @click=${() => {
        const cur = new Set(L().platforms);
        if (cur.has(p.id)) cur.delete(p.id); else cur.add(p.id);
        setListingPlatforms(id, seller.get().platforms.filter((x) => cur.has(x.id)).map((x) => x.id));
        paintPlats(); paintTable(); paintCopy();
      }}>${on.has(p.id) ? icon("check") : icon("plus")}${p.name}</button>`));
  }

  function paintTable() {
    const noCost = mine && !cost, ps = platRows(L(), noCost);    // 整個關掉的平台不算售價
    if (!ps.length) { mount(tableHost, html`<div class="notice">${icon("info")}<span>上面點一個平台，就會算出那個平台的售價和你實拿多少。</span></div>`); return; }
    mount(tableHost, html`<div class="sl-ptable" role="table" aria-label="各平台的售價">
      <div class="sl-prow sl-phead" role="row"><span role="columnheader">平台</span><span role="columnheader">售價</span><span role="columnheader">手續費</span><span role="columnheader">${noCost ? "你拿到" : "實拿利潤"}</span></div>
      ${ps.map(({ p, fee, price, cut, keep, minus, low }) => html`<div class="sl-prow" role="row">
          <span class="row g3" role="cell">${PlatDot(p)}<span class="col"><b class="clamp-1">${p.name}</b><span class="num t-2">${fee}</span></span></span>
          <b class="num" role="cell">${nt(price)}</b>
          <span class="num" role="cell">${cut ? `− ${nt(cut)}` : "沒有"}</span>
          <b class="sl-keep-n ${low ? "is-low" : ""}" role="cell">${low ? icon("alert", "ic-xs") : null}${minus ? "−" : null}<span class="sr-only">NT$</span><span class="fat ${keep > 9999 ? "is-long" : ""}">${nt(keep).slice(3)}</span></b>
        </div>`)}
    </div>`);
  }

  /* ---------- 開團文案 ---------- */

  function paintCopy(fade = true) {
    const ps = platformsOf(L());                                 // 整個關掉的平台也不出文案
    if (!ps.length) { mount(copyHost, html`<div class="notice">${icon("info")}<span>先選至少一個平台，才有那個平台的文案。</span></div>`); return; }
    if (!ps.some((p) => p.id === copyTab.get(id))) copyTab.set(id, ps[0].id);
    const p = getPlatform(copyTab.get(id));
    const { text, ok } = copyFor(L(), item, p, linkUrl);
    let pre;
    mount(copyHost, html`
      <div class="chips hscroll" role="group" aria-label="看哪個平台的文案">
        ${ps.map((x) => html`<button class="chip ${x.id === p.id ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === p.id)} @click=${() => { copyTab.set(id, x.id); paintCopy(); }}>${x.name}</button>`)}
      </div>
      <div class="soft-box col g4 sl-copycard">
        <pre class="sl-copy is-bare ${fade ? "fx-fade" : ""}" ref=${(x) => { pre = x; }}>${text}</pre>
        ${ok ? null : html`<div class="notice notice-need">${icon("alert")}<span>文案裡出現了不該給客人看的字，複製前請先檢查。</span></div>`}
        <button class="btn btn-primary btn-block" type="button" @click=${() => copyText(text, { box: pre, done: `${p.name}的文案複製好了` })}>${icon("copy")}複製文案</button>
      </div>`);
  }

  /* ---------- 尺寸規格：客人在店面、文案看到的就是這一塊。廠商沒給的可以自己量了補；自己的商品回商品資料改 ---------- */
  function paintSize(fade = false) {
    const { it, wearing, has, none, say, edit: word } = sizeState(item);
    const fill = () => openMeasure(item, { onDone: () => { paintSize(true); paintCopy(false); } });
    const edit = word ? html`<button class="btn btn-soft" type="button" @click=${mine ? () => nav.push("ownitem", { id: item.id }) : fill}>${icon(mine || has ? "edit" : "plus")}${word}</button>` : null;
    mount(sizeHost, html`<div class=${`col g4 ${fade ? "fx-fade" : ""}`}>
      ${wearing ? SizeChart(it) : SizeBlock(it, { none })}
      <p class="t-caption t-2">${say}</p>
      ${edit}
    </div>`);
  }

  /* ---------- 整頁一起更新（換公式、切換自己訂價時） ---------- */
  function repaint() { paintHead(); paintMode(); paintTable(); paintCopy(); }

  /* ---------- 開團圖：ZOARÉ 的商品才有。誰可以用照會員資料；正式版直接打開素材包那一頁，預覽版只給看樣子 ---------- */
  const can = hasPack(), live = isLive();
  const Promo = () => html`<div class="sl-promo">
    <div class="sl-stamp" role="img" aria-label="開團圖示意：商品圖下面印著你的店名">
      <span class="sl-stamp-pic">${Shot(item, { shadow: false })}</span>
      <span class="sl-stamp-bar"><span class="clamp-1">${store().name}</span></span>
    </div>
    <div class="col g3 grow">
      <span class="t-over">${can ? "你可以用" : "還沒開通"}</span>
      <p class="t-caption t-2">${promoSay(can, live)}</p>
      ${live ? html`<a class="btn ${can ? "btn-dark" : "btn-ghost"} sl-left" href=${shopInfo().pack} target="_blank" rel="noopener">${can ? "打開素材包" : "先看免費試用"}</a>` : html`<span class="t-caption t-strong">這是預覽，正式上線後打開素材包就能存圖</span>`}
      ${can ? null : html`<button class="btn btn-plain sl-left" type="button" @click=${() => nav.push("member")}>看會員方案${icon("chev-r")}</button>`}
    </div>
  </div>`;

  /* ---------- 下架（可以復原，連喊單紀錄一起放回去） ---------- */
  async function remove() {
    if (!(await confirmSheet({ title: "下架這款？", text: dropListingSay(item, plusRows(), paused), yes: "下架", no: "先不要" }))) return;
    const back = dropListing(id);                    // 問的這段時間可能又進來一張：這裡面會重新拿一次
    nav.pop();
    undoToast("已下架", back, { icon: "trash" });
  }

  const plus = plusRows();
  const plusQty = plus.reduce((a, p) => a + p.qty, 0);
  const Head = (title, sub) => SectionHead(title, { sub });
  let linkUrl = "", linkBox = null;               // 這個商品的連結（正式版發布好才有）：有了就寫進貼文
  const pg = pageOf(item), { t, rest } = titleParts(item), tall = item.line === "women";
  const body = html`
    <section class=${`pd-first pg-${pg} has-gutter`}><div class=${`sl-lstage ${tall ? "is-tall" : ""}`}>${Shot(item, { eager: true, alt: item.name, ref: (x) => x.setAttribute("data-hero", "true") })}</div></section>
    <section class="section pd-head">
      <h1 class="pd-t" data-title style=${`--t:${titleSize(t)}px`}>${t}</h1>
      <p class="sl-lby">${ItemBadge(item)}<span>${mine ? "自己的商品" : `貨源：${sourceNameOf(item)}`}</span>${rest.map((x) => html`<span>${x}</span>`)}</p>
      <div class="sl-lprice-xl"><span class="col g2"><span class="t-caption t-2">你的售價</span>${priceEl}</span><span ref=${(x) => { profitEl = x; }}></span></div>
      <p class="t-caption t-2" ref=${(x) => { subEl = x; }}></p>
      <p class="t-caption t-warn sl-lwarn" ref=${(x) => { warnEl = x; }}></p>
      ${paused ? Paused() : html`<div class="soft-box row g4 sl-lstate">${Stock()}${Switch()}</div>`}
    </section>

    ${paused ? null : html`<section class="section part">
      ${Head("這個商品的連結", "丟給客人，點開就能直接下單")}
      ${(linkBox = LinkBox({ listingId: id, onUrl: (u) => { linkUrl = u; paintCopy(false); } }))}
    </section>`}

    <section class="section part">
      ${Head("售價怎麼來")}
      ${mine ? OwnPrice() : html`${seg}<div class="col g4" ref=${(x) => { modeHost = x; }}></div>
        ${item.line === "daigou" ? html`<div class="notice">${icon("scale")}<span>${DAIGOU_SAY}</span></div>` : null}`}
    </section>

    <section class="section part">
      ${Head("在哪些平台賣", mine ? "售價不變，手續費從裡面扣" : "手續費會自動補進售價")}
      <div class="chips" role="group" aria-label="在哪些平台賣" ref=${(x) => { platHost = x; }}></div>
      <div ref=${(x) => { tableHost = x; }}></div>
    </section>

    <section class="section part sl-lsize">
      ${Head("尺寸規格", "客人在店面和文案都看得到")}
      <div ref=${(x) => { sizeHost = x; }}></div>
    </section>

    <section class="section part">
      ${Head("開團文案", "每個平台排版不一樣")}
      <div class="field">
        <label for="dl">結單日（會寫進文案）</label>
        <input id="dl" class="input" maxlength=${LIMIT.deadline} autocomplete="off" placeholder="例：週日 23:59" value=${seller.get().deadlineText} @input=${(e) => { setDeadline(e.currentTarget.value); paintCopy(false); }}>
      </div>
      <div class="col g4" ref=${(x) => { copyHost = x; }}></div>
    </section>

    ${mine ? null : html`<section class="section part">${Head("開團圖", "印上店名的宣傳圖")}${Promo()}</section>`}

    <section class="section part">
      <button class="soft-box row g4 sl-said" type="button" @click=${() => nav.push("plusone")}>
        <span class="col g1 grow"><span class="t-title">這款的喊單</span><span class="t-caption t-2">${saidLine(plus)}</span></span>
        ${plusQty ? Tally(plusQty) : null}${icon("chev-r", "ic-sm")}
      </button>
      <div class="sl-lend">
        ${mine ? null : html`<button class="btn btn-plain" type="button" @click=${() => openItem(item)}>${icon("bag")}再叫一次貨</button>`}
        <button class="btn btn-plain sl-danger" type="button" @click=${remove}>${icon("trash")}下架這款</button>
      </div>
    </section>`;

  const el = Screen({ title: "上架的商品", mast: "own", pg, back: true, className: "sl sl-listing", body });
  paintHead(false); if (!mine) paintMode(); paintPlats(); paintTable(); paintSize(); paintCopy();
  return el;
}
