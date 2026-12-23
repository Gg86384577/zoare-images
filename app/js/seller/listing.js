// 上架的商品：還能賣幾件、售價怎麼來（照公式／自己訂）、在哪些平台賣、各平台的售價與實拿利潤、
// 各平台的開團文案（一鍵複製）、開團圖可不可以用、這款的喊單、下架。
// 自己的商品沒有公式，售價、照片、庫存都回「商品資料」改；找不到叫貨訂單的會暫停，並說清楚下一步。
// 這一頁改什麼都是直接改畫面上那一塊，不整頁重畫（輸入框才不會失焦）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, shake } from "../core/motion.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { getPlan } from "../data/rules.js";
import { hasPack } from "../data/session.js";
import { formulaText } from "../data/formula.js";
import { postCopy, copyIsClean } from "../data/copy.js";
import { LIMIT, seller, costOf, getFormula, getPlatform, platformsOf, getListing, itemOf, choicesOf, stockOf, pausedOf, toggleListing, setPrice, setListingFormula, setListingPlatforms, priceOfListing, unlist, restoreListing, addPlusOnes, setDeadline } from "../data/seller.js";
import { toneOf, openItem } from "../shop/parts.js";
import { ready, Loading, ItemBadge, PlatDot, ProfitChip, StepsList, pickFormula, feeText, roomText, sourceNameOf, copyText, undoToast } from "./kit.js";

// 每筆上架上次看的是哪個平台的文案
const copyTab = new Map();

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
  const plusRows = () => seller.get().plusOnes.filter((p) => p.listingId === id && p.state !== "cancelled");
  let priceEl, profitEl, subEl, modeHost, tableHost, copyHost, platHost, lastPrice = 0;

  /* ---------- 最上面：商品＋現在的售價 ---------- */

  function paintHead(animate = true) {
    const r = priceOfListing(L());
    if (animate && lastPrice !== r.price) countUp(priceEl, r.price, { from: lastPrice, ms: 420, fmt: nt }); else priceEl.textContent = nt(r.price);
    lastPrice = r.price;
    mount(profitEl, ProfitChip(r));
    subEl.textContent = [cost ? `進貨價 ${nt(cost)}` : "", mine || L().priceOverride ? "自己訂的售價" : `套「${getFormula(L().formulaId).name}」`].filter(Boolean).join("・");
  }

  /* ---------- 還有幾件、在不在賣 ---------- */

  function Stock() {
    const room = stockOf(item);
    const have = room.have === null ? "" : [mine ? `庫存 ${room.have} 件` : `你叫了 ${room.have} 件`, room.sold ? `賣掉 ${room.sold} 件` : "", room.promised ? `喊單 ${room.promised} 件` : ""].filter(Boolean).join("・");
    return html`<p class="sl-stock">${have ? html`<b>${have}</b>` : null}<span class=${room.over ? "t-need" : ""}>${roomText(room)}</span></p>`;
  }
  /** 開關：現在不能賣的（沒有付款確認的訂單）打不開，開關彈回去並說原因 */
  function Switch() {
    let word;
    const el = html`<div class="col sl-open">
      <label class="switch"><input type="checkbox" checked=${first.on} aria-label="這款在賣" @change=${(e) => {
        const r = toggleListing(id);
        e.currentTarget.checked = r.on;
        word.textContent = r.on ? "在賣" : "先不賣";
        if (!r.ok) { shake(el); toast(r.why, { icon: "alert", ms: 3200 }); return; }
        toast(r.on ? "開始賣了，客人看得到" : "先不賣，喊單紀錄還留著", { icon: r.on ? "check" : "pause" });
      }}><i></i></label>
      <span class="t-micro t-strong" ref=${(x) => { word = x; }}>${first.on ? "在賣" : "先不賣"}</span>
    </div>`;
    return el;
  }
  const paused = pausedOf(first);
  const Paused = () => html`<div class="col g3"><div class="notice notice-need">${icon("clock")}<span class="grow">${paused.why}。這段時間客人看不到這款，喊單還留著。</span></div>
    ${paused.orderId ? html`<button class="btn btn-soft" type="button" @click=${() => nav.push("order", { id: paused.orderId })}>看訂單</button>` : html`<button class="btn btn-soft" type="button" @click=${() => openItem(item)}>去叫貨</button>`}</div>`;

  /* ---------- 售價怎麼來 ---------- */

  // 自己的商品：售價就是他填的數字，回商品資料改
  const OwnPrice = () => html`<div class="card card-pad col g4">
    <p class="t-caption">這是你自己的商品，售價、照片、庫存、介紹都在商品資料裡改。${cost ? "" : "填了進貨價，就能看到賺多少。"}</p>
    <button class="btn btn-soft" type="button" @click=${() => nav.push("ownitem", { id: item.id })}>${icon("edit")}改商品資料</button></div>`;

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
        <button class="card-flat sl-fpick fx-fade" type="button" @click=${() => pickFormula({
          title: "這款用哪個公式", note: "只改這一款，不會動到其他商品。", currentId: l.formulaId, cost,
          onPick: (fid) => { if (fid !== L().formulaId) { setListingFormula(id, fid); repaint(); toast(`改套「${getFormula(fid).name}」`, { icon: "calc" }); } },
        })}>
          <span class="mono mono-sm is-on">${icon("calc", "ic-sm")}</span>
          <span class="col grow"><span class="t-name t-strong">${f.name}</span><span class="t-caption t-2">${formulaText(f)}</span></span>
          <span class="row t-caption t-action t-strong nowrap">換公式${icon("chev-r", "ic-xs")}</span>
        </button>
        ${StepsList(priceOfListing(l).steps)}`);
      return;
    }
    let input, hint, field;
    const formulaPrice = priceOfListing({ ...l, priceOverride: undefined }).price;
    const say = (r) => { hint.textContent = r.warn || `每賣一個賺 ${nt(r.profit)}。`; hint.classList.toggle("t-warn", !!r.warn); };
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
          <div class="input-affix grow"><input id="own-price" class="input num sl-own" inputmode="numeric" autocomplete="off" maxlength=${String(LIMIT.price).length} value=${String(l.priceOverride)} ref=${(x) => { input = x; }}
            @input=${(e) => { const v = e.currentTarget.value.replace(/[^\d]/g, ""); if (v !== e.currentTarget.value) e.currentTarget.value = v; apply(Number(v)); }}><span class="affix">元</span></div>
          <span class="stepper"><button type="button" class="is-plus" aria-label="加 10 元" @click=${() => nudge(10)}>${icon("plus")}</button></span>
        </div>
        <p class="field-hint" ref=${(x) => { hint = x; }}></p>
      </div>
      <button class="btn btn-ghost btn-block" type="button" @click=${() => pickMode(false)}>${icon("undo")}回到公式價 ${nt(formulaPrice)}</button>`);
    say(priceOfListing(l));
  }

  /* ---------- 各平台：在哪裡賣、賣多少、實拿多少 ---------- */

  function paintPlats() {
    const on = new Set(L().platforms);
    const all = seller.get().platforms.filter((p) => p.on);      // 整個關掉的平台不出現；這款原本有勾的，平台再打開就回來
    mount(platHost, all.map((p) => html`<button class="chip ${on.has(p.id) ? "is-soft" : ""}" type="button" aria-pressed=${String(on.has(p.id))}
      @click=${() => {
        const cur = new Set(L().platforms);
        if (cur.has(p.id)) cur.delete(p.id); else cur.add(p.id);
        setListingPlatforms(id, seller.get().platforms.filter((x) => cur.has(x.id)).map((x) => x.id));
        paintPlats(); paintTable(); paintCopy();
      }}>${on.has(p.id) ? icon("check") : icon("plus")}${p.name}</button>`));
  }

  function paintTable() {
    const ps = platformsOf(L()), noCost = mine && !cost;         // 整個關掉的平台不算售價；沒填進貨價的算不出賺多少，改寫扣掉手續費拿到多少
    if (!ps.length) { mount(tableHost, html`<div class="notice">${icon("info")}<span>上面點一個平台，就會算出那個平台的售價和你實拿多少。</span></div>`); return; }
    mount(tableHost, html`<div class="card sl-ptable" role="table" aria-label="各平台的售價">
      <div class="sl-prow sl-phead" role="row"><span role="columnheader">平台</span><span role="columnheader">售價</span><span role="columnheader">平台手續費</span><span role="columnheader">${noCost ? "你拿到" : "實拿利潤"}</span></div>
      ${ps.map((p) => {
        const r = priceOfListing(L(), p.id);
        return html`<div class="sl-prow" role="row">
          <span class="row g2" role="cell">${PlatDot(p)}<span class="col"><span class="t-caption t-strong clamp-1">${p.name}</span><span class="t-micro t-2 num">${feeText(p)}</span></span></span>
          <b class="t-caption t-strong num" role="cell">${nt(r.price)}</b>
          <span class="t-caption num ${r.fee ? "" : "t-2"}" role="cell">${r.fee ? `− ${nt(r.fee)}` : "沒有"}</span>
          ${noCost ? html`<b class="t-caption t-strong num" role="cell">${nt(r.price - r.fee)}</b>`
            : html`<b class="t-caption t-strong num row g1 ${r.profit <= 0 ? "t-warn" : r.warn ? "t-need" : "t-ok"}" role="cell">${r.warn ? icon("alert", "ic-xs") : null}${nt(r.profit)}</b>`}
        </div>`;
      })}
    </div>`);
  }

  /* ---------- 開團文案 ---------- */

  function paintCopy(fade = true) {
    const ps = platformsOf(L());                                 // 整個關掉的平台也不出文案
    if (!ps.length) { mount(copyHost, html`<div class="notice">${icon("info")}<span>先選至少一個平台，才有那個平台的文案。</span></div>`); return; }
    if (!ps.some((p) => p.id === copyTab.get(id))) copyTab.set(id, ps[0].id);
    const p = getPlatform(copyTab.get(id));
    const text = postCopy({ item, price: priceOfListing(L(), p.id).price, deadlineText: seller.get().deadlineText, choices: choicesOf(item) }, p, store());
    let pre;
    mount(copyHost, html`
      <div class="chips hscroll" role="group" aria-label="看哪個平台的文案">
        ${ps.map((x) => html`<button class="chip ${x.id === p.id ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === p.id)} @click=${() => { copyTab.set(id, x.id); paintCopy(); }}>${x.name}</button>`)}
      </div>
      <div class="card sl-copycard">
        <pre class="sl-copy ${fade ? "fx-fade" : ""}" ref=${(x) => { pre = x; }}>${text}</pre>
        ${copyIsClean(text, { skip: [store().name, store().lineId, item.name, seller.get().deadlineText] }) ? null : html`<div class="notice notice-need">${icon("alert")}<span>文案裡出現了不該給客人看的字，複製前請先檢查。</span></div>`}
        <button class="btn btn-primary btn-block" type="button" @click=${() => copyText(text, { box: pre, done: `${p.name}的文案複製好了` })}>${icon("copy")}複製文案</button>
      </div>`);
  }

  /* ---------- 整頁一起更新（換公式、切換自己訂價時） ---------- */
  function repaint() { paintHead(); paintMode(); paintTable(); paintCopy(); }

  /* ---------- 開團圖：ZOARÉ 的商品才有。誰可以用照會員資料，存圖只有安裝版有 ---------- */
  const can = hasPack();
  const Promo = () => html`<div class="card card-pad row g5 top">
    <div class="sl-stamp tone-${toneOf(item)} ${item.photo ? "is-photo" : ""}" role="img" aria-label="開團圖示意：商品圖下面印著你的店名">
      <img src=${item.img} alt="" loading="lazy">
      <span class="sl-stamp-bar"><span class="sl-stamp-pill clamp-1">${store().name}</span></span>
    </div>
    <div class="col g2 grow">
      <span class="row g2 wrap"><span class="badge ${can ? "badge-now" : "badge-mute"}">${icon(can ? "check" : "lock")}${can ? "你可以用" : "還沒開通"}</span><span class="tag">存圖：安裝版才有</span></span>
      <p class="t-caption">${can
        ? "開團圖下面會自動印上你的店名和 LINE ID。這裡是預覽，存到相簿要用安裝版的 app。"
        : `印好店名的開團圖，是 VIP 和買了「開團素材包」的人才能用（單週 ${nt(getPlan("pack-week").price)}、包月 ${nt(getPlan("pack-month").price)}，VIP 免費）。`}</p>
      ${can ? null : html`<button class="btn btn-soft" type="button" @click=${() => nav.push("member")}>看會員方案${icon("chev-r")}</button>`}
    </div>
  </div>`;

  /* ---------- 下架（可以復原，連喊單紀錄一起放回去） ---------- */
  async function remove() {
    const n = plusRows().reduce((a, p) => a + p.qty, 0);
    const ok = await confirmSheet({ title: "下架這款？", text: `「${item.name}」會從你的商城拿掉${n ? `，這款的 ${n} 件喊單也會一起清掉` : ""}${mine ? "，商品資料還會留著" : ""}。${paused ? "" : "只是想暫停，把上面的開關關掉就好。"}`, yes: "下架", no: "先不要" });
    if (!ok) return;
    const keep = L(), at = seller.get().listings.indexOf(keep);
    const rows = plusRows().map(({ who, qty, price, pick }) => ({ who, qty, price, pick }));
    unlist(id);
    nav.pop();
    // 復原：這段時間如果又從商品庫上架了同一款，喊單就接到現在那一筆上（同一個商品只會有一筆上架）
    undoToast("已下架", () => { const back = restoreListing(keep, at); if (back && rows.length) addPlusOnes(rows.map((r) => ({ ...r, listingId: back.id }))); }, { icon: "trash" });
  }

  const plus = plusRows();
  const plusQty = plus.reduce((a, p) => a + p.qty, 0);
  const Head = (title, note) => html`<div class="section-head"><h2 class="t-heading">${title}</h2>${note ? html`<span class="t-caption t-2">${note}</span>` : null}</div>`;
  const body = html`
    <div class="section">
      ${paused ? Paused() : null}
      <div class="card sl-lhero">
        <div class="row g4 top">
          <span class="pcard-img sl-lhero-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""}"><img src=${item.img} alt="" data-hero></span>
          <div class="col grow g2">
            <span class="row g2 wrap">${ItemBadge(item)}<span class="tag">${mine ? "自己的商品" : `貨源：${sourceNameOf(item)}`}</span></span>
            <h2 class="t-title clamp-3">${item.name}</h2>
            ${paused ? null : Stock()}
          </div>
        </div>
        <div class="row between g3 sl-lhero-price">
          <div class="col">
            <span class="t-micro t-2">你的售價</span>
            <span class="row g3 wrap"><b class="t-price-xl" ref=${(x) => { priceEl = x; }}></b><span ref=${(x) => { profitEl = x; }}></span></span>
            <span class="t-caption t-2 num" ref=${(x) => { subEl = x; }}></span>
          </div>
          ${paused ? html`<span class="badge badge-need">暫停中</span>` : Switch()}
        </div>
      </div>
    </div>

    <div class="section">
      ${Head("售價怎麼來")}
      ${mine ? OwnPrice() : html`<div class="card card-pad col g4">${seg}<div class="col g4" ref=${(x) => { modeHost = x; }}></div>
        ${item.line === "daigou" ? html`<div class="notice">${icon("scale")}<span>寄回台灣的運費要到貨秤重後才知道，還沒算在進貨價裡，售價記得留一點。</span></div>` : null}</div>`}
    </div>

    <div class="section">
      ${Head("在哪些平台賣", mine ? "售價不變，手續費從裡面扣" : "手續費會自動補進售價")}
      <div class="chips" role="group" aria-label="在哪些平台賣" ref=${(x) => { platHost = x; }}></div>
      <div ref=${(x) => { tableHost = x; }}></div>
    </div>

    <div class="section">
      ${Head("開團文案", "每個平台排版不一樣")}
      <div class="field">
        <label for="dl">結單日（會寫進文案）</label>
        <input id="dl" class="input" maxlength=${LIMIT.deadline} autocomplete="off" placeholder="例：週日 23:59" value=${seller.get().deadlineText} @input=${(e) => { setDeadline(e.currentTarget.value); paintCopy(false); }}>
      </div>
      <div class="col g4" ref=${(x) => { copyHost = x; }}></div>
    </div>

    ${mine ? null : html`<div class="section">${Head("開團圖", "印上店名的宣傳圖")}${Promo()}</div>`}

    <div class="section">
      <div class="card list">
        <button class="list-row" type="button" @click=${() => nav.push("plusone")}>
          <span class="mono tone-2">${icon("list")}</span>
          <span class="col grow"><span class="t-name t-strong">這款的喊單</span><span class="t-caption t-2">${plusQty ? `${plus.length} 筆，一共 ${plusQty} 件` : "還沒有人喊單，貼上留言就能整理"}</span></span>
          ${plusQty ? html`<b class="t-title num t-action">+${plusQty}</b>` : null}${icon("chev-r", "chev")}
        </button>
        ${mine ? null : html`<button class="list-row" type="button" @click=${() => openItem(item)}>
          <span class="mono tone-1">${icon("bag")}</span>
          <span class="col grow"><span class="t-name t-strong">再叫一次貨</span><span class="t-caption t-2">${item.packText || "到商品頁下單"}</span></span>${icon("chev-r", "chev")}
        </button>`}
      </div>
      <button class="btn btn-plain sl-danger" type="button" @click=${remove}>${icon("trash")}下架這款</button>
    </div>`;

  const el = Screen({ title: "上架的商品", back: true, className: "sl sl-listing", body });
  paintHead(false); if (!mine) paintMode(); paintPlats(); paintTable(); paintCopy();
  return el;
}
