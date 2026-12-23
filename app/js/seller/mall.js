// 我的商城（分頁第一層）
// 還沒開店：三步驟開店（取店名 → 選樣子 → 怎麼賣）→ 開張。
// 開店之後：店卡、三個數字、上架商品、裝潢和工具、還要再叫的貨、我上架的商品。
// 還沒叫過貨的人先看到「怎麼開始賣」：向 ZOARÉ 叫過、付款確認的貨才能上架，自己的商品隨時可以放。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { ColorPicker } from "../core/colorpick.js";
import { countUp, bump, flyTo, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { choicesOf as colorsOf } from "../data/prefs.js";
import { cartQty } from "../data/session.js";
import { applyFormula, formulaText } from "../data/formula.js";
import { seller, LIMIT, setupStore, updateStore, seedSeller, canList, costOf, stats, rollup, rollupToCart, listingsView, listMany, listingOf, toggleListing, readyItems, waitingItems, ownItems } from "../data/seller.js";
import { openItem } from "../shop/parts.js";
import { follow, ready, Loading, PlatDot, PlatDots, ProfitChip, StartGuide, Thumb, feeText, needText, roomText, sampleItems, ntHead, ntNum } from "./kit.js";
import { Mark, shopNow } from "./face.js";
import { PresetRow } from "./lookpick.js";
import { DEFAULT_LOOK, withPreset } from "./looks.js";

/* ================================================================ 開店 */

// 開店填到哪一步（切到別的分頁再回來還在）
const EMPTY = { step: 0, name: "", lineId: "", look: DEFAULT_LOOK, presetId: "", platformIds: null };
const ob = { ...EMPTY };
const STEPS = ["取店名", "選樣子", "怎麼賣"];
const MODE_HINT = { times: "進貨價乘上倍率，最多人用", plus: "每個固定加一筆，薄利多銷", margin: "售價裡固定留幾成當利潤" };

function Onboarding() {
  const s = seller.get();
  if (!ob.presetId) ob.presetId = s.formulas[0].id;
  if (!ob.platformIds) ob.platformIds = s.platforms.filter((p) => p.on).map((p) => p.id);
  let card, rail, head, demoBtn;
  const foot = html`<div class="row g3 grow sl-ob-foot"></div>`;           // 上一步、下一步：一直在畫面最下面，內容再長也找得到
  /** 開店填到現在的樣子：招牌和小店面都照這個畫 */
  const draft = () => ({ name: ob.name.trim() || "你的店名", lineId: ob.lineId.trim(), intro: "", open: true });

  const paintRail = () => {
    rail.querySelectorAll(".station").forEach((st, i) => {
      st.classList.toggle("is-done", i < ob.step);
      st.classList.toggle("is-now", i === ob.step);
      mount(st, i < ob.step ? icon("check", "ic-xs") : String(i + 1));
    });
    rail.querySelectorAll(".station-link").forEach((ln, i) => ln.classList.toggle("is-done", i < ob.step));
    rail.querySelectorAll(".sl-ob-label").forEach((lb, i) => { lb.classList.toggle("is-on", i === ob.step); if (i === ob.step) lb.setAttribute("aria-current", "step"); else lb.removeAttribute("aria-current"); });
  };
  const go = (step) => {
    ob.step = step; paintRail();
    head.classList.toggle("is-compact", step > 0);     // 第 2 步之後把上面的說明收起來，多留一點位置給選項
    mount(card, [paneName, paneLook, paneSell][step]());
    card.closest(".screen-scroll")?.scrollTo({ top: 0 });
  };
  /** 招牌＋店名＋LINE：打字、換樣子的時候跟著變 */
  function Sign() {
    const el = html`<div class="sl-sign"></div>`;
    el.sync = () => { const d = draft(); mount(el, html`${Mark(shopNow({ look: ob.look, store: d }))}<span class="col grow"><b class="t-heading">${d.name}</b><span class="t-caption t-2">${d.lineId ? `LINE ${d.lineId}` : "LINE ID 可以之後再填"}</span></span>`); };
    el.sync();
    return el;
  }

  /* 第 1 步：取店名 */
  function paneName() {
    const sign = Sign();
    let field, hint;
    const next = () => {
      if (!ob.name.trim()) { field.classList.add("is-error"); hint.textContent = "先幫你的商城取個名字"; shake(field); field.querySelector("input").focus(); return; }
      go(1);
    };
    mount(foot, html`<button class="btn btn-primary btn-lg" type="button" @click=${next}>下一步：選樣子${icon("arrow-r")}</button>`);
    return html`<div class="sl-ob-pane fx-slide">
      ${sign}
      <div class="field" ref=${(x) => { field = x; }}>
        <label for="ob-name">店名</label>
        <input id="ob-name" class="input" maxlength=${LIMIT.name} autocomplete="off" enterkeyhint="next" placeholder="例：小美選物" value=${ob.name}
          @input=${(e) => { ob.name = e.currentTarget.value; field.classList.remove("is-error"); hint.textContent = `最多 ${LIMIT.name} 個字，之後可以改。`; sign.sync(); }}
          @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) next(); }}>
        <p class="field-hint" ref=${(x) => { hint = x; }}>最多 ${LIMIT.name} 個字，之後可以改。</p>
      </div>
      <div class="field">
        <label for="ob-line">LINE ID（可以先不填）</label>
        <input id="ob-line" class="input" maxlength=${LIMIT.lineId} autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例：@mei123" value=${ob.lineId}
          @input=${(e) => { ob.lineId = e.currentTarget.value; sign.sync(); }}>
        <p class="field-hint">客人私訊、喊單用，會自動放進開團文案。</p>
      </div>
    </div>`;
  }

  /* 第 2 步：選一個樣子，再挑顏色。每一格都是真的店面縮小 */
  function paneLook() {
    let picker;
    const row = PresetRow({ look: ob.look, store: draft(), onPick: (id) => { ob.look = withPreset(ob.look, id); row.sync(ob.look); picker.setValue(ob.look.color); } });
    picker = ColorPicker({ choices: colorsOf("shop"), value: ob.look.color, label: "商城的顏色", onPick: (id) => { ob.look = { ...ob.look, color: id }; row.sync(ob.look); } });
    mount(foot, html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => go(0)}>上一步</button>
      <button class="btn btn-primary btn-lg" type="button" @click=${() => go(2)}>下一步：怎麼賣${icon("arrow-r")}</button>`);
    return html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-title">你的店要長什麼樣子？</h3><p class="t-caption t-2">左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。</p></div>
      ${row}
      <div class="col g3"><h3 class="t-title">換成自己的顏色</h3>${picker}</div>
    </div>`;
  }

  /* 第 3 步：定價公式（用真的商品試算）＋在哪些平台賣 */
  function paneSell() {
    const xs = sampleItems(), sample = xs[1] || xs[0];
    let priceEl, profitEl, hint, chips, last = 0;
    const calc = () => applyFormula(seller.get().formulas.find((f) => f.id === ob.presetId), { cost: costOf(sample) });
    const paint = (animate) => {
      if (!sample) return;
      const r = calc();
      if (animate) { countUp(priceEl, r.price, { from: last, ms: 420, fmt: nt }); bump(profitEl); } else priceEl.textContent = nt(r.price);
      last = r.price;
      mount(profitEl, ProfitChip(r, { withPct: false }));
    };
    const open = () => {
      if (!ob.platformIds.length) { hint.textContent = "至少選一個平台"; hint.classList.add("t-warn"); shake(chips); return; }
      try { setupStore({ name: ob.name, lineId: ob.lineId, presetId: ob.presetId, platformIds: ob.platformIds, look: ob.look }); } catch (err) { toast(err.message, { icon: "alert" }); go(0); return; }
      celebrate();
    };
    const pane = html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-title">售價怎麼算？</h3><p class="t-caption t-2">先選一個公式。之後每種貨源、每個商品都能再改。</p></div>
      <div class="choices" role="radiogroup" aria-label="定價公式">
        ${seller.get().formulas.map((f) => html`<button class="choice ${f.id === ob.presetId ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(f.id === ob.presetId)}
          @click=${(e) => {
            ob.presetId = f.id;
            for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-checked", String(b === e.currentTarget)); }
            paint(true);
          }}>
          <span class="row g2 wrap"><span class="t-name t-strong">${f.name}</span><span class="t-caption num">${formulaText(f)}</span></span>
          <span class="t-caption t-2">${MODE_HINT[f.mode]}</span>
        </button>`)}
      </div>
      ${sample ? html`<div class="row g4 sl-ob-ex">${Thumb(sample, "thumb-sm")}<span class="col grow"><span class="t-micro t-2 clamp-1">試算：${sample.name}</span><span class="row g2 wrap"><span class="t-caption t-2 num nowrap">進貨價 ${nt(costOf(sample))}，賣</span><b class="t-title num nowrap" ref=${(x) => { priceEl = x; }}></b><span ref=${(x) => { profitEl = x; }}></span></span></span></div>` : null}
      <div class="col g2"><h3 class="t-title">在哪些平台賣？</h3><p class="t-caption t-2" ref=${(x) => { hint = x; }}>可以多選。有手續費的，售價會自動補回去。</p>
        <div class="sl-ob-plats" role="group" aria-label="平台" ref=${(x) => { chips = x; }}>${seller.get().platforms.map((p) => {
          const on = ob.platformIds.includes(p.id);
          return html`<button class="sl-ob-plat ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} @click=${(e) => {
            const b = e.currentTarget, now = !b.classList.contains("is-on");
            b.classList.toggle("is-on", now); b.setAttribute("aria-pressed", String(now));
            ob.platformIds = now ? [...ob.platformIds, p.id] : ob.platformIds.filter((x) => x !== p.id);
            hint.textContent = "可以多選。有手續費的，售價會自動補回去。"; hint.classList.remove("t-warn");
          }}>${PlatDot(p)}<span class="col grow"><span class="t-name t-strong clamp-1">${p.name}</span><span class="t-micro t-2 num">${feeText(p)}</span></span>${icon("check", "ic-sm")}</button>`;
        })}</div></div>
    </div>`;
    mount(foot, html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => go(1)}>上一步</button>
      <button class="btn btn-primary btn-lg" type="button" @click=${open}>${icon("store")}開店</button>`);
    paint(false);
    return pane;
  }

  /* 開張了：叫過的貨可以一次全部放上去 */
  function celebrate() {
    const goods = readyItems(), name = seller.get().store.name;
    ob.step = 3; paintRail();
    demoBtn.hidden = true;
    mount(card, html`<div class="sl-ob-pane fx-pop">
      <div class="col g1"><h3 class="t-h1">「${name}」開張了</h3><p class="t-body t-2">${goods.length ? `你向 ZOARÉ 叫過、付款確認的貨有 ${goods.length} 款，現在就能放上去賣。` : "再來把想賣的商品放上去。"}</p></div>
      ${Sign()}
      ${goods.length ? html`<div class="sl-shelf" aria-hidden="true">${goods.slice(0, 5).map((it) => Thumb(it))}${goods.length > 5 ? html`<span class="sl-shelf-more num">+${goods.length - 5}</span>` : null}</div>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("library")}>我要一款一款挑${icon("chev-r")}</button>` : null}
    </div>`);
    mount(foot, goods.length ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => { const n = listMany(goods.map((it) => it.id)); toast(`${n} 款都上架了，售價照你的公式算`, { icon: "check" }); nav.refresh(); }}>全部上架（${goods.length} 款）</button>`
      : html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.refresh()}>看我的商城</button>`);
    Object.assign(ob, EMPTY);
  }

  const body = html`
    <header class="section sl-ob-head" ref=${(x) => { head = x; }}>
      <h2 class="t-display">開一家自己的商城</h2>
      <p class="t-body t-2">叫過的貨點一下就上架，售價照你的公式算。你的客人只看得到你的店。</p>
    </header>
    <div class="section">
      <div class="sl-ob-rail" ref=${(x) => { rail = x; }}>
        <div class="stations" aria-hidden="true">${STEPS.map((_, i) => [i ? html`<i class="station-link"></i>` : null, html`<span class="station"></span>`])}</div>
        <ol class="sl-ob-labels">${STEPS.map((t) => html`<li class="sl-ob-label">${t}</li>`)}</ol>
      </div>
      <div class="sl-ob-card" ref=${(x) => { card = x; }}></div>
    </div>
    <div class="section t-center" ref=${(x) => { demoBtn = x; }}>
      <button class="btn btn-plain" type="button" @click=${() => { seedSeller(); nav.refresh(); }}>${icon("eye")}先看示範商城（虛構的店）</button>
    </div>`;
  go(ob.step);
  return Screen({ brand: true, root: true, className: "sl sl-onboard", body, cta: foot });
}

/* ================================================================ 開店之後 */

// 上一次畫面上的數字（重畫時從舊的數字跳到新的，不會每次都從 0 開始）
const shown = { on: 0, pieces: 0, profit: 0 };

function Dashboard() {
  const s = seller.get(), st = stats(), roll = rollup(), views = listingsView();
  const own = ownItems().length, goods = readyItems(), todo = goods.filter((it) => !listingOf(it.id)), waiting = waitingItems();
  const fresh = !goods.length && !views.length && !waiting.length;      // 還沒叫過貨，也沒放自己的商品
  let kOn, kPieces, kProfit, statusEl, quiet;

  /* 店卡 */
  const setOpen = (open) => {
    quiet(() => updateStore({ open }));
    statusEl.textContent = open ? "營業中" : "休息中";
    toast(open ? "開門了，客人可以下單" : "先休息，客人看得到商品但不能下單", { icon: open ? "check" : "pause" });
  };
  const idCard = html`<section class="card sl-idcard fx-rise fs3-kpi">
    <div class="row g4">
      ${Mark(shopNow())}
      <div class="col grow g1"><h2 class="t-h1 clamp-2">${s.store.name}</h2><span class="t-caption t-2 clamp-1">${s.store.lineId ? `LINE ${s.store.lineId}` : "還沒填 LINE ID"}</span></div>
      <div class="col sl-open">
        <label class="switch"><input type="checkbox" checked=${s.store.open} aria-label="商城營業中" @change=${(e) => setOpen(e.currentTarget.checked)}><i></i></label>
        <span class="t-micro t-strong" ref=${(x) => { statusEl = x; }}>${s.store.open ? "營業中" : "休息中"}</span>
      </div>
    </div>
    <div class="sl-idcard-act">
      <button class="btn btn-ghost" type="button" @click=${() => nav.push("decorate")}>${icon("edit")}裝潢</button>
      <button class="btn btn-ghost" type="button" @click=${() => nav.push("storefront")}>${icon("eye")}看客人的畫面</button>
    </div>
  </section>`;

  /* 三個數字 */
  const kpis = html`<div class="card sl-kpis fx-rise" style="--i:1">
    <div class="kpi"><span class="kpi-num"><span ref=${(x) => { kOn = x; }}>${shown.on}</span><small>款</small></span><span class="kpi-label">在賣</span></div>
    <div class="kpi"><span class="kpi-num"><span ref=${(x) => { kPieces = x; }}>${shown.pieces}</span><small>件</small></span><span class="kpi-label">這團喊單</span></div>
    <div class="kpi"><span class="kpi-num"><small>${ntHead}</small><span ref=${(x) => { kProfit = x; }}>${ntNum(shown.profit)}</span></span><span class="kpi-label">預估利潤</span></div>
  </div>`;

  /* 等付款確認的：確認後就能上架 */
  const waitRow = waiting.length ? html`<button class="card sl-wait" type="button" @click=${() => nav.push("order", { id: canList(waiting[0]).orderId })}>
    <span class="sl-shelf" aria-hidden="true">${waiting.slice(0, 3).map((it) => Thumb(it, "thumb-sm"))}</span>
    <span class="col grow"><span class="t-name t-strong">${waiting.length} 款在等付款確認</span><span class="t-caption t-2">確認後就能上架</span></span>
    <span class="row t-caption t-action t-strong nowrap">看訂單${icon("chev-r", "ic-xs")}</span></button>` : null;

  /* 工具 */
  const tool = (ic, title, sub, route, params) => html`<button class="card sl-quick" type="button" @click=${() => nav.push(route, params)}>${icon(ic)}<span class="col grow"><span class="t-name t-strong">${title}</span><span class="t-micro t-2 clamp-1">${sub}</span></span></button>`;
  const tools = html`<div class="grid-2">
    ${tool("list", "整理喊單", st.pieces ? `已記 ${st.pieces} 件` : "貼上客人的留言", "plusone")}
    ${tool("calc", "我的公式", `${s.formulas.length} 個公式`, "formulas")}
    ${tool("box", "我自己的商品", own ? `${own} 款` : "放上自己的貨", "library", { zone: "own" })}
    ${tool("sliders", "商城設定", "取貨、運費、平台", "mallset")}
  </div>`;

  /* 還要再叫的貨：客人喊的比手上多才需要 */
  const lacking = roll.byItem.filter((r) => r.more > 0), jp = lacking.filter((r) => r.item.line === "jp" && r.box > 0);
  const inCart = () => jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let orderBtn, orderCard;
  const paintOrderBtn = () => mount(orderBtn, !jp.length ? null : inCart()
    ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => nav.tab("cart")}>${icon("check")}已經在購物車了，去結帳${icon("chev-r")}</button>`
    : html`<button class="btn btn-soft btn-block" type="button" @click=${addToCart}>${icon("bag")}把不夠的 ${jp.length} 款加進購物車</button>`);
  function addToCart() {
    const { added, lack } = rollupToCart();
    flyTo(orderCard.querySelector(".thumb"), nav.tabEl("cart"));
    toast(`已加進購物車：${added} 款${lack ? `；ZOARÉ 不夠，有 ${lack} 件叫不到` : ""}`, { icon: lack ? "alert" : "bag" });
    paintOrderBtn();
  }
  const need = lacking.length ? html`<section class="card card-pad col g4 sl-need fs3-flat" ref=${(x) => { orderCard = x; }}>
    <div class="row between g3"><div class="col"><h2 class="t-title">還要再叫的貨</h2><span class="t-caption t-2">客人喊的比你手上多，只補不夠的</span></div><b class="t-h1 num nowrap">${roll.more}<small class="t-caption t-2"> 件</small></b></div>
    <ul>${lacking.map((r) => { const n = needText(r); return html`<li class="row g4">${Thumb(r.item, "thumb-sm")}
      <span class="col grow"><span class="t-caption t-strong clamp-1">${r.item.name}</span><span class="t-micro t-2">喊了 ${r.qty} 件，你有 ${r.room.have - r.room.sold} 件</span>${n.more ? html`<span class="t-micro t-2">${n.more}</span>` : null}</span>
      ${r.item.line === "jp" ? html`<b class="t-caption t-warn num nowrap">+${r.more} 件</b>` : html`<button class="btn btn-soft shrink0" type="button" aria-label=${`再叫 ${r.item.name}`} @click=${() => openItem(r.item)}>去選款式</button>`}</li>`; })}</ul>
    <div ref=${(x) => { orderBtn = x; }}></div>
  </section>` : null;
  if (orderBtn) paintOrderBtn();

  /* 上架的商品 */
  const Row = (v) => {
    const { item, listing, paused, room } = v;
    let img, tag;
    const row = html`<li class="list-row sl-lrow ${listing.on && !paused ? "" : "is-off"}">
      <button class="sl-lmain" type="button" aria-label=${`${item.name}，售價 ${nt(v.price)}`} @click=${() => nav.push("listing", { id: listing.id }, { hero: img })}>
        ${(img = Thumb(item))}
        <span class="col grow g1">
          <span class="t-name clamp-1">${item.name}</span>
          <span class="row g2 wrap"><b class="t-title num">${nt(v.price)}</b>${ProfitChip(v, { withPct: false })}</span>
          <span class="row g2 wrap t-micro t-2">${paused ? html`<span class="badge badge-need">暫停中</span><span>${paused.why}</span>`
            : html`<span class="badge badge-mute" ref=${(x) => { tag = x; }} hidden=${listing.on}>先不賣</span>${PlatDots(listing.platforms)}<span class="num ${room.over ? "t-warn t-strong" : ""}">${roomText(room)}${v.plus && !room.over ? `・喊了 ${v.plus} 件` : ""}</span>`}</span>
        </span>
      </button>
      ${paused ? (paused.code === "unpaid" ? html`<button class="btn btn-soft shrink0" type="button" @click=${() => nav.push("order", { id: paused.orderId })}>看訂單</button>`
        : paused.code === "missing" ? null : html`<button class="btn btn-soft shrink0" type="button" @click=${() => openItem(item)}>去叫貨</button>`)
        : html`<label class="switch"><input type="checkbox" checked=${listing.on} aria-label=${`${item.name} 在賣`} @change=${(e) => {
          const r = quiet(() => toggleListing(listing.id));
          e.currentTarget.checked = r.on;
          if (r.why) { toast(r.why, { icon: "alert" }); nav.refresh(); return; }
          row.classList.toggle("is-off", !r.on); tag.hidden = r.on;
          const n = stats().on;
          countUp(kOn, n, { from: shown.on, ms: 300 }); bump(kOn); shown.on = n;
        }}><i></i></label>`}
    </li>`;
    return row;
  };
  const listNote = [`${st.on} 款在賣`, st.listed - st.on - st.paused > 0 ? `${st.listed - st.on - st.paused} 款先不賣` : "", st.paused ? `${st.paused} 款暫停` : ""].filter(Boolean).join("・");
  const listBlock = views.length ? html`<ul class="card list">${views.map(Row)}</ul>` : html`<div class="card sl-none">
    <p class="t-title">還沒有上架的商品</p>
    <p class="t-caption t-2">${goods.length ? `你叫過的貨有 ${goods.length} 款可以上，點一下就進你的商城。` : "付款確認後的貨會出現在商品庫；也可以先放自己的商品。"}</p>
  </div>`;

  const body = html`
    <div class="section sl-top">${idCard}${fresh ? null : kpis}</div>
    ${fresh ? html`<div class="section fx-rise" style="--i:1">${StartGuide()}</div>` : html`<div class="section fx-rise" style="--i:2">
      <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("library")}>${icon("plus")}${todo.length ? `上架叫過的貨（還有 ${todo.length} 款）` : "上架商品"}</button>${waitRow}</div>`}
    ${need ? html`<div class="section fx-rise" style="--i:3">${need}</div>` : null}
    <div class="section fx-rise" style="--i:4">${tools}</div>
    ${fresh ? null : html`<div class="section fx-rise" style="--i:5">
      <div class="section-head"><h2 class="t-heading">我上架的商品</h2><span class="t-caption t-2 num">${views.length ? listNote : ""}</span></div>
      ${listBlock}
    </div>`}`;

  const el = Screen({ brand: true, root: true, className: "sl sl-mall", body });
  quiet = follow(el).quiet;
  el.onShow = () => {
    if (fresh) return;
    countUp(kOn, st.on, { from: shown.on });
    countUp(kPieces, st.pieces, { from: shown.pieces });
    countUp(kProfit, st.profit, { from: shown.profit, fmt: ntNum });
    Object.assign(shown, { on: st.on, pieces: st.pieces, profit: st.profit });
  };
  return el;
}

export default function Mall() {
  if (!ready()) return Loading("我的商城");
  // 取了店名才算開過店；開關只是「營業中／休息中」
  return seller.get().store.name ? Dashboard() : Onboarding();
}
