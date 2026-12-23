// 我的商城（分頁第一層）
// 還沒開店：三步驟開店（取店名 → 選定價公式 → 選平台）→ 開張。
// 開店之後：店卡、三個數字、從商品庫上架、要向 ZOARÉ 下的單、上架中的商品。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, glint, flyTo, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { hotItems, listItems } from "../data/catalog.js";
import { cartQty } from "../data/session.js";
import { applyFormula, formulaText } from "../data/formula.js";
import { seller, setupStore, updateStore, seedSeller, costOf, canList, stats, rollup, rollupToCart, listingsView, toggleListing } from "../data/seller.js";
import { follow, ready, Loading, PlatDot, PlatDots, ProfitChip, feeText, shortText, ntHead, ntNum } from "./kit.js";

/* ================================================================ 開店精靈 */

// 開店填到哪一步（切到別的分頁再回來還在）
const ob = { step: 0, name: "", lineId: "", presetId: "", platformIds: null };
const STEPS = ["取店名", "選公式", "選平台"];
const MODE_HINT = { times: "最多人用：進貨價乘上倍率", plus: "每個固定加一筆，薄利多銷", margin: "售價裡固定留幾成當利潤" };

/** 店招牌：打字的時候會跟著變 */
function Sign(name, lineId) {
  return html`<div class="sl-sign">
    <i class="sl-awning" aria-hidden="true"></i>
    <div class="row g4 sl-sign-body">
      <span class="mono mono-lg is-on" data-sign="mark">${(name || "店").trim()[0] || "店"}</span>
      <span class="col grow">
        <span class="t-heading clamp-1" data-sign="name">${name || "你的店名"}</span>
        <span class="t-caption t-2 clamp-1" data-sign="line">${lineId ? `LINE ${lineId}` : "LINE ID 可以之後再填"}</span>
      </span>
    </div>
  </div>`;
}

function Onboarding() {
  const s = seller.get();
  if (!ob.presetId) ob.presetId = s.formulas[0].id;
  if (!ob.platformIds) ob.platformIds = s.platforms.filter((p) => p.on).map((p) => p.id);
  // 試算用的商品：熱賣裡挑一個價格適中的
  const sample = hotItems("jp", 30).find((it) => canList(it).ok && costOf(it) >= 250 && costOf(it) <= 700) || listItems({ line: "jp" })[0];
  let card, rail, head;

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
    head.classList.toggle("is-compact", step > 0);     // 第 2 步之後把上面的說明收起來，按鈕才不會被擠到畫面外
    mount(card, [paneName, paneFormula, panePlatforms][step]());
  };

  /* 第 1 步：取店名 */
  function paneName() {
    let sign, field, hint;
    const sync = () => {
      sign.querySelector('[data-sign="mark"]').textContent = ob.name.trim()[0] || "店";
      sign.querySelector('[data-sign="name"]').textContent = ob.name.trim() || "你的店名";
      sign.querySelector('[data-sign="line"]').textContent = ob.lineId.trim() ? `LINE ${ob.lineId.trim()}` : "LINE ID 可以之後再填";
    };
    const next = () => {
      if (!ob.name.trim()) { field.classList.add("is-error"); hint.textContent = "先幫你的商城取個名字"; shake(field); field.querySelector("input").focus(); return; }
      go(1);
    };
    return html`<div class="sl-ob-pane fx-slide">
      ${(sign = Sign(ob.name, ob.lineId))}
      <div class="field" ref=${(x) => { field = x; }}>
        <label for="ob-name">店名</label>
        <input id="ob-name" class="input" maxlength="20" autocomplete="off" enterkeyhint="next" placeholder="例：小美選物" value=${ob.name}
          @input=${(e) => { ob.name = e.currentTarget.value; field.classList.remove("is-error"); hint.textContent = "最多 20 個字，之後可以改。"; sync(); }}
          @keydown=${(e) => { if (e.key === "Enter") next(); }}>
        <p class="field-hint" ref=${(x) => { hint = x; }}>最多 20 個字，之後可以改。</p>
      </div>
      <div class="field">
        <label for="ob-line">LINE ID（可以先不填）</label>
        <input id="ob-line" class="input" maxlength="30" autocomplete="off" autocapitalize="off" placeholder="例：@mei123" value=${ob.lineId}
          @input=${(e) => { ob.lineId = e.currentTarget.value; sync(); }}>
        <p class="field-hint">客人私訊、喊單用，會自動放進開團文案。</p>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="button" @click=${next}>下一步：選定價公式${icon("arrow-r")}</button>
    </div>`;
  }

  /* 第 2 步：選一個定價公式（旁邊用真的商品試算） */
  function paneFormula() {
    let priceEl, profitEl, stepEl, last = 0;
    const calc = () => applyFormula(seller.get().formulas.find((f) => f.id === ob.presetId), { cost: costOf(sample) });
    const paint = (animate) => {
      const r = calc();
      if (animate) { countUp(priceEl, r.price, { from: last, ms: 420, fmt: nt }); bump(profitEl); } else priceEl.textContent = nt(r.price);
      last = r.price;
      mount(profitEl, ProfitChip(r, { withPct: false }));
      stepEl.textContent = r.steps.join("，");
    };
    const pane = html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-title">你想怎麼訂售價？</h3><p class="t-caption t-2">先選一個就好。之後每一種貨源都能各自換公式。</p></div>
      <div class="choices" role="radiogroup" aria-label="定價公式">
        ${seller.get().formulas.map((f) => html`<button class="choice ${f.id === ob.presetId ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(f.id === ob.presetId)} data-f=${f.id}
          @click=${(e) => {
            ob.presetId = f.id;
            for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-checked", String(b === e.currentTarget)); }
            paint(true);
          }}>
          <span class="row g2 wrap"><span class="t-name t-strong">${f.name}</span><span class="badge badge-action num">${formulaText(f)}</span></span>
          <span class="t-caption t-2">${MODE_HINT[f.mode]}</span>
        </button>`)}
      </div>
      <div class="card-flat sl-ob-ex">
        <div class="row g4">
          <img class="thumb thumb-sm ${sample.photo ? "is-photo" : ""}" src=${sample.img} alt="">
          <div class="col grow g1">
            <span class="row between g2"><span class="t-micro t-2 clamp-1">試算：${sample.name}</span><span class="shrink0" ref=${(x) => { profitEl = x; }}></span></span>
            <span class="row g2"><span class="t-caption t-2 num nowrap">進貨價 ${nt(costOf(sample))}</span>${icon("arrow-r", "ic-xs")}<b class="t-price nowrap" ref=${(x) => { priceEl = x; }}></b></span>
          </div>
        </div>
        <p class="t-micro t-2 num" ref=${(x) => { stepEl = x; }}></p>
      </div>
      <div class="row g3">
        <button class="btn btn-ghost" type="button" @click=${() => go(0)}>上一步</button>
        <button class="btn btn-primary btn-lg grow" type="button" @click=${() => go(2)}>下一步：選平台${icon("arrow-r")}</button>
      </div>
    </div>`;
    paint(false);
    return pane;
  }

  /* 第 3 步：在哪些平台賣 */
  function panePlatforms() {
    let hint, grid;
    const open = () => {
      if (!ob.platformIds.length) { hint.textContent = "至少選一個平台"; hint.classList.add("t-warn"); shake(grid); return; }
      try {
        setupStore({ name: ob.name, lineId: ob.lineId, presetId: ob.presetId, platformIds: ob.platformIds });
      } catch (err) { toast(err.message, { icon: "alert" }); go(0); return; }
      celebrate();
    };
    return html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-title">你在哪些平台賣？</h3><p class="t-caption t-2" ref=${(x) => { hint = x; }}>可以多選。有手續費的平台，售價會自動把它補回去。</p></div>
      <div class="choices choices-2" role="group" aria-label="平台" ref=${(x) => { grid = x; }}>
        ${seller.get().platforms.map((p) => {
          const on = ob.platformIds.includes(p.id);
          return html`<button class="choice sl-ob-plat ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)}
            @click=${(e) => {
              const b = e.currentTarget, now = !b.classList.contains("is-on");
              b.classList.toggle("is-on", now); b.setAttribute("aria-pressed", String(now));
              ob.platformIds = now ? [...ob.platformIds, p.id] : ob.platformIds.filter((x) => x !== p.id);
              hint.textContent = "可以多選。有手續費的平台，售價會自動把它補回去。"; hint.classList.remove("t-warn");
            }}>
            <span class="row g2">${PlatDot(p)}<span class="t-name t-strong clamp-1">${p.name}</span></span>
            <span class="t-micro t-2">${feeText(p) === "免手續費" ? "免手續費" : `手續費 ${feeText(p)}・可以改`}</span>
          </button>`;
        })}
      </div>
      <div class="row g3">
        <button class="btn btn-ghost" type="button" @click=${() => go(1)}>上一步</button>
        <button class="btn btn-primary btn-lg grow" type="button" @click=${open}>${icon("store")}開店</button>
      </div>
    </div>`;
  }

  /* 開張了 */
  function celebrate() {
    const name = seller.get().store.name;
    ob.step = 3; paintRail();
    let sign;
    mount(card, html`<div class="sl-ob-pane sl-ob-done fx-pop">
      <span class="sl-done-mark" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i>${icon("check", "check-mark is-on")}</span>
      <div class="col g1 t-center"><h3 class="t-h1">「${name}」開張了</h3><p class="t-body t-2">接下來從商品庫挑商品，點一下就上架。</p></div>
      ${(sign = Sign(name, seller.get().store.lineId))}
      <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("library")}>${icon("plus")}從商品庫上架</button>
      <button class="btn btn-plain" type="button" @click=${() => nav.refresh()}>先看我的商城</button>
    </div>`);
    setTimeout(() => glint(sign), 380);
    demoBtn.hidden = true;
    Object.assign(ob, { step: 0, name: "", lineId: "", presetId: "", platformIds: null });
  }

  let demoBtn;
  const body = html`
    <header class="section sl-ob-head fx-stagger" ref=${(x) => { head = x; }}>
      <span class="t-over">我的商城</span>
      <h2 class="t-display">開一家<span class="t-grad">自己的商城</span></h2>
      <p class="t-body t-2">商品庫幫你備好了，點一下就上架；售價照你自己的公式算。</p>
    </header>
    <div class="section fx-rise" style="--i:3">
      <div class="sl-ob-rail" ref=${(x) => { rail = x; }}>
        <div class="stations" aria-hidden="true">${STEPS.map((_, i) => [i ? html`<i class="station-link"></i>` : null, html`<span class="station"></span>`])}</div>
        <ol class="sl-ob-labels">${STEPS.map((t, i) => html`<li class="sl-ob-label">${t}</li>`)}</ol>
      </div>
      <div class="card-glass glass glass-float sl-ob-card" ref=${(x) => { card = x; }}></div>
    </div>
    <div class="section t-center fx-rise" style="--i:5" ref=${(x) => { demoBtn = x; }}>
      <button class="btn btn-plain" type="button" @click=${() => { seedSeller(); nav.refresh(); }}>${icon("eye")}先看示範商城</button>
    </div>`;
  go(ob.step);
  return Screen({ brand: true, root: true, className: "sl sl-onboard", body });
}

/* ================================================================ 開店之後 */

// 上一次畫面上的數字（重畫時從舊的數字跳到新的，不會每次都從 0 開始）
const shown = { on: 0, pieces: 0, profit: 0 };

function Dashboard() {
  const s = seller.get();
  const st = stats();
  const roll = rollup();
  const views = listingsView();
  const libCount = listItems({}).filter((it) => canList(it).ok).length;
  let kOn, kPieces, kProfit, statusEl, quiet;

  /* 店卡 */
  const setOpen = (open) => {
    quiet(() => updateStore({ open }));
    statusEl.replaceChildren(html`<i class="dot ${open ? "dot-ok is-live" : ""}"></i>`, open ? "營業中" : "休息中");
    toast(open ? "商城開門了，客人看得到商品" : "商城先休息，客人暫時看不到商品", { icon: open ? "check" : "pause" });
  };
  const idCard = html`<div class="card-glass glass glass-float sl-idcard fx-rise fs3-kpi">
    <span class="sl-orb" aria-hidden="true"><i></i><i></i></span>
    <i class="sl-awning" aria-hidden="true"></i>
    <div class="row g4 top">
      <span class="mono mono-lg is-on">${s.store.name[0]}</span>
      <div class="col grow g1">
        <h2 class="t-h1 clamp-1">${s.store.name}</h2>
        <span class="t-caption t-2 clamp-1">${s.store.lineId ? `LINE ${s.store.lineId}` : "還沒填 LINE ID"}</span>
      </div>
      <div class="col sl-open">
        <label class="switch"><input type="checkbox" checked=${s.store.open} aria-label="商城營業中" @change=${(e) => setOpen(e.currentTarget.checked)}><i></i></label>
        <span class="t-micro t-strong row g1" ref=${(x) => { statusEl = x; }}><i class="dot ${s.store.open ? "dot-ok is-live" : ""}"></i>${s.store.open ? "營業中" : "休息中"}</span>
      </div>
    </div>
    ${s.store.intro ? html`<p class="t-caption clamp-2">${s.store.intro}</p>` : null}
    <button class="btn btn-ghost btn-block" type="button" @click=${() => nav.push("storefront")}>${icon("eye")}預覽我的商城${icon("chev-r")}</button>
  </div>`;

  /* 三個數字 */
  const kpis = html`<div class="sl-kpis fx-stagger">
    <div class="kpi glass"><span class="kpi-num"><span ref=${(x) => { kOn = x; }}>${shown.on}</span><small>款</small></span><span class="kpi-label">上架中</span></div>
    <div class="kpi glass"><span class="kpi-num"><span ref=${(x) => { kPieces = x; }}>${shown.pieces}</span><small>件</small></span><span class="kpi-label">本週喊單</span></div>
    <div class="kpi glass"><span class="kpi-num t-ok"><small>${ntHead}</small><span ref=${(x) => { kProfit = x; }}>${ntNum(shown.profit)}</span></span><span class="kpi-label">預估利潤</span></div>
  </div>`;

  /* 快捷 */
  const quick = (ic, title, sub, route, tone) => html`<button class="card sl-quick" type="button" @click=${() => nav.push(route)}>
    <span class="mono tone-${tone}">${icon(ic)}</span><span class="t-name t-strong">${title}</span><span class="t-micro t-2 clamp-1">${sub}</span>
  </button>`;
  const onCount = s.platforms.filter((p) => p.on).length;

  /* 要向 ZOARÉ 下的單 */
  const jp = roll.byItem.filter((r) => r.item.line === "jp");
  const inCart = () => jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let orderBtn;
  const paintOrderBtn = () => mount(orderBtn, inCart()
    ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => nav.tab("cart")}>${icon("check")}已經在購物車了，去結帳${icon("chev-r")}</button>`
    : html`<button class="btn btn-soft btn-block" type="button" @click=${(e) => addToCart(e.currentTarget)}>${icon("bag")}把這 ${jp.length} 款加進購物車</button>`);
  const addToCart = (btn) => {
    const from = orderCard.querySelector(".thumb");
    const { added, skipped, lack } = rollupToCart();
    flyTo(from, nav.tabEl("cart"));
    glint(orderCard);
    toast(`已加進購物車：${added} 款${skipped ? `（${skipped} 款要自己選款式）` : ""}${lack ? `；ZOARÉ 數量不夠，有 ${lack} 個訂不到` : ""}`, { icon: lack ? "alert" : "bag" });
    paintOrderBtn();
  };
  const orderCard = roll.byItem.length ? html`<div class="card card-pad col g4 sl-order fs3-flat">
    <div class="row between g3">
      <div class="col"><h3 class="t-title">要向 ZOARÉ 下的單</h3><span class="t-caption t-2">客人喊了 <b class="num">${roll.pieces}</b> 個，照訂購單位湊整</span></div>
      <div class="col sl-order-sum"><span class="t-h1 num">${roll.toOrder}</span><span class="t-micro t-2">要訂（個）</span></div>
    </div>
    <ul class="col g4">
      ${roll.byItem.map((r) => html`<li class="row g4">
        <img class="thumb thumb-sm ${r.item.photo ? "is-photo" : ""}" src=${r.item.img} alt="" loading="lazy">
        <div class="col grow g1">
          <div class="row between g3"><span class="t-caption t-strong clamp-1">${r.item.name}</span><span class="t-caption num nowrap">${r.qty}／${r.box}</span></div>
          <span class="progress ${r.short || r.lack ? "is-need" : "is-ok"}" role="progressbar" aria-valuemin="0" aria-valuemax=${r.box} aria-valuenow=${Math.min(r.qty, r.box)} aria-label=${`${r.item.name} 喊單數量`} data-v=${r.box ? Math.min(100, Math.round((r.qty / r.box) * 100)) : 100}><i></i></span>
          <span class="t-micro ${r.short || r.lack ? "t-need" : r.item.line !== "jp" ? "t-2" : "t-ok"}">${r.item.line !== "jp" ? `${r.short ? `${shortText(r)}；` : ""}顏色款式要自己到商品頁選，這裡不會自動加` : shortText(r)}</span>
        </div>
      </li>`)}
    </ul>
    <div ref=${(x) => { orderBtn = x; }}></div>
  </div>` : html`<div class="card card-pad col g3 sl-order">
    <div class="row g4"><span class="mono tone-4">${icon("receipt")}</span><div class="col grow"><h3 class="t-title">要向 ZOARÉ 下的單</h3><span class="t-caption t-2">還沒有喊單</span></div></div>
    <p class="t-caption t-2">客人喊 +1 之後，把留言貼到「整理喊單」，這裡會自動算好每款要訂幾個、還差幾個湊滿。</p>
    <button class="btn btn-soft btn-block" type="button" @click=${() => nav.push("plusone")}>${icon("list")}去整理喊單</button>
  </div>`;
  if (orderBtn) paintOrderBtn();

  /* 上架中的商品 */
  const Row = (v) => {
    let img, tag;
    const row = html`<li class="list-row sl-lrow ${v.listing.on ? "" : "is-off"}">
      <button class="sl-lmain" type="button" aria-label=${`${v.item.name}，售價 ${nt(v.price)}`} @click=${() => nav.push("listing", { id: v.listing.id }, { hero: img })}>
        <img class="thumb ${v.item.photo ? "is-photo" : ""}" src=${v.item.img} alt="" loading="lazy" ref=${(x) => { img = x; }}>
        <span class="col grow g1">
          <span class="t-name clamp-1">${v.item.name}</span>
          <span class="row g2 wrap"><b class="t-title num">${nt(v.price)}</b>${ProfitChip(v, { withPct: false })}</span>
          <span class="row g3">${PlatDots(v.listing.platforms)}${v.plus ? html`<span class="t-micro t-action t-strong num nowrap">+1 喊單 ${v.plus} 個</span>` : null}<span class="badge badge-mute" ref=${(x) => { tag = x; }} hidden=${v.listing.on}>先不賣</span></span>
        </span>
      </button>
      <label class="switch"><input type="checkbox" checked=${v.listing.on} aria-label=${`${v.item.name} 上架中`}
        @change=${(e) => {
          const on = e.currentTarget.checked;
          quiet(() => toggleListing(v.listing.id));
          row.classList.toggle("is-off", !on); tag.hidden = on;
          const n = stats().on;
          countUp(kOn, n, { from: shown.on, ms: 300 }); bump(kOn); shown.on = n;
        }}><i></i></label>
    </li>`;
    return row;
  };
  const listBlock = views.length ? html`<ul class="card list">${views.map(Row)}</ul>` : html`<div class="card sl-none">
    <div class="sl-fan" aria-hidden="true">${hotItems("jp", 3).map((it) => html`<img class="thumb thumb-lg" src=${it.img} alt="" loading="lazy">`)}</div>
    <p class="t-title">店開好了，還沒有商品</p>
    <p class="t-caption t-2">商品庫有 ${libCount} 款可以上，點一下就進你的商城。</p>
    <button class="btn btn-soft" type="button" @click=${() => nav.push("library")}>${icon("plus")}去商品庫挑</button>
  </div>`;

  const body = html`
    <div class="section sl-top">
      <span class="t-over fx-rise">我的商城</span>
      ${idCard}
      ${kpis}
    </div>
    <div class="section fx-rise" style="--i:4">
      <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("library")}>${icon("plus")}從商品庫上架</button>
      <p class="t-caption t-2 t-center">點一下就上架，售價照你的公式自動算好。</p>
    </div>
    <div class="section fx-rise" style="--i:5">
      <div class="grid-3">
        ${quick("calc", "我的公式", `${s.formulas.length} 個公式`, "formulas", 1)}
        ${quick("list", "整理喊單", st.pieces ? `已記 ${st.pieces} 個` : "貼上留言", "plusone", 2)}
        ${quick("sliders", "商城設定", `${onCount} 個平台`, "mallset", 3)}
      </div>
    </div>
    <div class="section fx-rise" style="--i:6">${orderCard}</div>
    <div class="section fx-rise" style="--i:7">
      <div class="section-head"><h2 class="t-heading">我上架的商品</h2><span class="t-caption t-2 num">${views.length ? `${st.on} 款在賣${st.listed > st.on ? `・${st.listed - st.on} 款先不賣` : ""}` : ""}</span></div>
      ${listBlock}
    </div>`;

  const el = Screen({
    brand: true, root: true, className: "sl sl-mall",
    right: html`<button class="icon-btn" type="button" aria-label="預覽我的商城" @click=${() => nav.push("storefront")}>${icon("eye")}</button>`,
    body,
  });
  quiet = follow(el).quiet;
  el.onShow = () => {
    countUp(kOn, st.on, { from: shown.on });
    countUp(kPieces, st.pieces, { from: shown.pieces });
    countUp(kProfit, st.profit, { from: shown.profit, fmt: ntNum });
    Object.assign(shown, { on: st.on, pieces: st.pieces, profit: st.profit });
    // 進度條從 0 長出來
    requestAnimationFrame(() => requestAnimationFrame(() => { for (const p of el.querySelectorAll(".sl-order .progress")) p.style.setProperty("--v", p.dataset.v); }));
  };
  return el;
}

export default function Mall() {
  if (!ready()) return Loading("我的商城");
  // 取了店名才算開過店；開關只是「營業中／休息中」
  return seller.get().store.name ? Dashboard() : Onboarding();
}
