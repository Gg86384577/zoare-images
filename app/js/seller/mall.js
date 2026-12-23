// 我的商城（分頁第一層）
// 還沒開店：三步驟開店（取店名 → 選樣子 → 怎麼賣）→ 開張。最上面是正在印的那本：打字、換樣子，馬上跟著變。
// 開店之後：第一頁是自己店的封面＋三個數字＋上架；接著是要處理的事（檸檬黃）、四塊工具、上架的商品（一列一款的表）。
// 還沒叫過貨的人先看到「怎麼開始賣」：向 ZOARÉ 叫過、付款確認的貨才能上架，自己的商品隨時可以放。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { ColorPicker } from "../core/colorpick.js";
import { countUp, bump, flyTo, retrigger, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { choicesOf as colorsOf } from "../data/prefs.js";
import { cartQty, isLive } from "../data/session.js";
import { applyFormula, formulaText } from "../data/formula.js";
import { seller, LIMIT, setupStore, updateStore, seedSeller, canList, costOf, stats, rollup, rollupToCart, listingsView, listMany, listingOf, toggleListing, readyItems, waitingItems, ownItems } from "../data/seller.js";
import { openItem } from "../shop/parts.js";
import { Stamp, Yen } from "../core/print.js";
import { Shot } from "../core/shot.js";
import { follow, ready, Loading, PlatDot, PlatDots, ProfitChip, StartGuide, Thumb, YenNum, feeText, needText, opOf, roomText, sampleItems } from "./kit.js";
import { MiniFace, shopNow } from "./face.js";
import { PresetRow } from "./lookpick.js";
import { DEFAULT_LOOK, withPreset } from "./looks.js";

/** 一塊寬 room、最多高 tall 的地方，店名最大可以印多大（中文一個字可以換行，英文整個字不拆開） */
function nameSize(name, room, tall) {
  const words = name.match(/[\u2e80-\uffef]|[^\s\u2e80-\uffef]+/g) || [""], em = (w) => (/[\u2e80-\uffef]/.test(w) ? 1 : [...w].length * 0.6);
  return [66, 58, 50, 44, 38, 33, 29, 25].find((px) => {
    let lines = 1, x = 0;
    for (const w of words.map((v) => em(v) * px)) { if (w > room) return false; if (x + w > room) { lines += 1; x = 0; } x += w; }
    return lines * px * 1.08 <= tall;
  }) || 22;
}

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
  let card, rail, head, bigNo, stepWord, proof, demoBtn, frame = 0;
  const foot = html`<div class="row g3 grow sl-ob-foot"></div>`;           // 上一步、下一步：一直在畫面最下面，內容再長也找得到
  /** 開店填到現在的樣子：最上面那本照這個印 */
  const draft = () => ({ name: ob.name.trim() || "你的店名", lineId: ob.lineId.trim(), intro: "", open: true });
  const print = () => { const mini = MiniFace(shopNow({ look: ob.look, store: draft(), samples: true }), 0.52); mount(proof, mini); };
  /** 打字、換顏色一秒會改很多次：同一格畫面只印一次 */
  const reprint = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; print(); }); };

  const paintRail = () => {
    [...rail.children].forEach((li, i) => { li.classList.toggle("is-done", i < ob.step); li.classList.toggle("is-on", i === ob.step); if (i === ob.step) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    if (STEPS[ob.step]) { bigNo.textContent = String(ob.step + 1); stepWord.textContent = STEPS[ob.step]; }
  };
  const go = (step) => {
    const moved = step !== ob.step;
    ob.step = step; paintRail();
    head.classList.toggle("is-compact", step > 0);     // 第 2 步之後把上面的說明收起來，多留一點位置給選項
    if (moved) retrigger(bigNo, "fx-place");
    mount(card, [paneName, paneLook, paneSell][step]());
    card.closest(".screen-scroll")?.scrollTo({ top: 0 });
  };

  /* 第 1 步：取店名 */
  function paneName() {
    let field, hint;
    const next = () => {
      if (!ob.name.trim()) { field.classList.add("is-error"); hint.textContent = "先幫你的商城取個名字"; shake(field); field.querySelector("input").focus(); return; }
      go(1);
    };
    mount(foot, html`<button class="btn btn-primary btn-lg" type="button" @click=${next}>下一步：選樣子${icon("arrow-r")}</button>`);
    return html`<div class="sl-ob-pane fx-slide">
      <div class="field" ref=${(x) => { field = x; }}>
        <label for="ob-name">店名</label>
        <input id="ob-name" class="input" maxlength=${LIMIT.name} autocomplete="off" enterkeyhint="next" placeholder="例：小美選物" value=${ob.name}
          @input=${(e) => { ob.name = e.currentTarget.value; field.classList.remove("is-error"); hint.textContent = `最多 ${LIMIT.name} 個字，之後可以改。`; reprint(); }}
          @keydown=${(e) => { if (e.key === "Enter" && !e.isComposing) next(); }}>
        <p class="field-hint" ref=${(x) => { hint = x; }}>最多 ${LIMIT.name} 個字，之後可以改。</p>
      </div>
      <div class="field">
        <label for="ob-line">LINE ID（可以先不填）</label>
        <input id="ob-line" class="input" maxlength=${LIMIT.lineId} autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例：@mei123" value=${ob.lineId}
          @input=${(e) => { ob.lineId = e.currentTarget.value; reprint(); }}>
        <p class="field-hint">客人私訊、喊單用，會自動放進開團文案。</p>
      </div>
    </div>`;
  }

  /* 第 2 步：選一個樣子，再挑顏色。每一格都是真的店面縮小 */
  function paneLook() {
    let picker;
    const row = PresetRow({ look: ob.look, store: draft(), onPick: (id) => { ob.look = withPreset(ob.look, id); row.sync(ob.look); picker.setValue(ob.look.color); reprint(); } });
    picker = ColorPicker({ choices: colorsOf("shop"), value: ob.look.color, label: "商城的顏色", onPick: (id) => { ob.look = { ...ob.look, color: id }; row.sync(ob.look); reprint(); } });
    mount(foot, html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => go(0)}>上一步</button>
      <button class="btn btn-primary btn-lg" type="button" @click=${() => go(2)}>下一步：怎麼賣${icon("arrow-r")}</button>`);
    return html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-h1">你的店要長什麼樣子？</h3><p class="t-caption t-2">左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。</p></div>
      ${row}
      <div class="col g3 ruled sl-ob-part"><h3 class="t-heading">換成自己的顏色</h3>${picker}</div>
    </div>`;
  }

  /* 第 3 步：定價公式（用真的商品試算）＋在哪些平台賣 */
  function paneSell() {
    const xs = sampleItems(), sample = xs[1] || xs[0];
    const priceEl = YenNum(0, { size: 58 });
    let profitEl, hint, chips;
    const calc = () => applyFormula(seller.get().formulas.find((f) => f.id === ob.presetId), { cost: costOf(sample) });
    const paint = (animate) => {
      if (!sample) return;
      const r = calc();
      priceEl.set(r.price, { jump: animate });
      if (animate) bump(profitEl);
      mount(profitEl, ProfitChip(r, { withPct: false }));
    };
    const open = () => {
      if (!ob.platformIds.length) { hint.textContent = "至少選一個平台"; hint.classList.add("t-warn"); shake(chips); return; }
      try { setupStore({ name: ob.name, lineId: ob.lineId, presetId: ob.presetId, platformIds: ob.platformIds, look: ob.look }); } catch (err) { toast(err.message, { icon: "alert" }); go(0); return; }
      celebrate();
    };
    const pane = html`<div class="sl-ob-pane fx-slide">
      <div class="col g1"><h3 class="t-h1">售價怎麼算？</h3><p class="t-caption t-2">先選一個公式。之後每種貨源、每個商品都能再改。</p></div>
      <div class="choices" role="radiogroup" aria-label="定價公式">
        ${seller.get().formulas.map((f) => html`<button class="choice sl-fchoice ${f.id === ob.presetId ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(f.id === ob.presetId)}
          @click=${(e) => {
            ob.presetId = f.id;
            for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-checked", String(b === e.currentTarget)); }
            paint(true);
          }}>
          <span class="sl-fop fat" aria-hidden="true">${opOf(f)}</span>
          <span class="col grow"><span class="t-title">${f.name}</span><span class="t-micro">${formulaText(f)}</span><span class="t-micro">${MODE_HINT[f.mode]}</span></span>
        </button>`)}
      </div>
      ${sample ? html`<div class="bleed pg-lemon grain sl-ob-ex"><span class="sl-ob-shot">${Shot(sample)}</span><div class="col g3 grow"><span class="t-over">試算</span><span class="t-micro sl-words clamp-2">${sample.name}</span><span class="t-micro num">進貨價 ${nt(costOf(sample))}，賣</span>${priceEl}<span ref=${(x) => { profitEl = x; }}></span></div></div>` : null}
      <div class="col g3"><div class="col g1"><h3 class="t-heading">在哪些平台賣？</h3><p class="t-caption t-2" ref=${(x) => { hint = x; }}>可以多選。有手續費的，售價會自動補回去。</p></div>
        <div class="sl-ob-plats" role="group" aria-label="平台" ref=${(x) => { chips = x; }}>${seller.get().platforms.map((p) => {
          const on = ob.platformIds.includes(p.id);
          return html`<button class="sl-ob-plat ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} @click=${(e) => {
            const b = e.currentTarget, now = !b.classList.contains("is-on");
            b.classList.toggle("is-on", now); b.setAttribute("aria-pressed", String(now));
            ob.platformIds = now ? [...ob.platformIds, p.id] : ob.platformIds.filter((x) => x !== p.id);
            hint.textContent = "可以多選。有手續費的，售價會自動補回去。"; hint.classList.remove("t-warn");
          }}>${PlatDot(p)}<span class="col grow"><span class="t-name t-strong clamp-1">${p.name}</span><span class="t-micro num">${feeText(p)}</span></span><i class="sl-pick-box">${icon("check", "ic-xs")}</i></button>`;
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
    if (demoBtn) demoBtn.hidden = true;
    head.classList.add("is-open");
    print();
    head.append(Stamp("開張", { size: "lg", slam: true, tilt: -11 }));
    mount(card, html`<div class="sl-ob-pane fx-pop">
      <div class="col g2"><h3 class="t-display sl-keep">「${name}」開張了</h3><p class="t-body">${goods.length ? `你向 ZOARÉ 叫過、付款確認的貨有 ${goods.length} 款，現在就能放上去賣。` : "再來把想賣的商品放上去。"}</p></div>
      ${goods.length ? html`<div class="bleed pg-lemon grain sl-ob-shelf" aria-hidden="true">${goods.slice(0, 5).map((it) => html`<span>${Shot(it)}</span>`)}<b class="fat">${goods.length}</b></div>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("library")}>我要一款一款挑${icon("chev-r")}</button>` : null}
    </div>`);
    card.closest(".screen-scroll")?.scrollTo({ top: 0 });
    mount(foot, goods.length ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => { const n = listMany(goods.map((it) => it.id)); toast(`${n} 款都上架了，售價照你的公式算`, { icon: "check" }); nav.refresh(); }}>全部上架（${goods.length} 款）</button>`
      : html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.refresh()}>看我的商城</button>`);
    Object.assign(ob, EMPTY);
  }

  const body = html`
    <header class="section pg-pink grain sl-ob-head" ref=${(x) => { head = x; }}>
      <div class="sl-ob-say">
        <h1 class="sl-ob-t fx-print" data-title><span>開一家</span><span>自己的</span><span>商城</span></h1>
        <p class="t-caption">叫過的貨點一下就上架，售價照你的公式算。你的客人只看得到你的店。</p>
        <p class="sl-ob-no"><b class="fat" ref=${(x) => { bigNo = x; }}></b><span class="t-heading" ref=${(x) => { stepWord = x; }}></span></p>
      </div>
      <div class="sl-ob-proof fx-place" aria-hidden="true"><span class="sl-proof" ref=${(x) => { proof = x; }}></span><i class="sl-inks"><b></b><b></b><b></b><b></b><b></b></i></div>
    </header>
    <div class="section pg-paper sl-ob-body">
      <ol class="sl-ob-steps" ref=${(x) => { rail = x; }}>${STEPS.map((t, i) => html`<li>${i + 1}　${t}</li>`)}</ol>
      <div class="sl-ob-card" ref=${(x) => { card = x; }}></div>
      ${isLive() ? null : html`<div class="ruled sl-ob-demo" ref=${(x) => { demoBtn = x; }}>
        <button class="btn btn-plain" type="button" @click=${() => { seedSeller(); nav.refresh(); }}>${icon("eye")}先看示範商城（虛構的店）</button>
      </div>`}
    </div>`;
  print();
  go(ob.step);
  return Screen({ title: "我的商城", mast: "own", pg: "pink", brand: true, root: true, className: "sl sl-onboard", body, cta: foot });
}

/* ================================================================ 開店之後 */

// 上一次畫面上的數字（重畫時從舊的數字跳到新的，不會每次都從 0 開始）
const shown = { on: 0, pieces: 0, profit: 0 };

function Dashboard() {
  const s = seller.get(), st = stats(), roll = rollup(), views = listingsView();
  const own = ownItems().length, goods = readyItems(), todo = goods.filter((it) => !listingOf(it.id)), waiting = waitingItems();
  const fresh = !goods.length && !views.length && !waiting.length;      // 還沒叫過貨，也沒放自己的商品
  const kProfit = YenNum(shown.profit, { size: 82 });
  let kOn, kPieces, statusEl, quiet;

  /* 第一頁：左邊是店名和開關，右邊是自己店的封面（跟客人看到的一樣，點了就去看），下面三個大數字 */
  const setOpen = (open) => {
    quiet(() => updateStore({ open }));
    statusEl.textContent = open ? "營業中" : "休息中";
    toast(open ? "開門了，客人可以下單" : "先休息，客人看得到商品但不能下單", { icon: open ? "check" : "pause" });
  };
  const wide = document.getElementById("device")?.clientWidth || 390, room = Math.min(wide, 480) - 14 - 12 - 190;
  const mini = MiniFace(shopNow({ samples: true }), 0.51);
  const cover = html`<section class=${`section pg-pink grain sl-cover ${fresh ? "is-fresh" : ""}`}>
    <div class="sl-cover-top">
      <div class="sl-cover-say">
        <h1 class="sl-cover-t fx-print" data-title style=${`--t:${nameSize(s.store.name, room, 146)}px`}>${s.store.name}</h1>
        <span class="t-caption num clamp-1">${s.store.lineId ? `LINE ${s.store.lineId}` : "還沒填 LINE ID"}</span>
        <div class="row g3 sl-open"><label class="switch"><input type="checkbox" checked=${s.store.open} aria-label="商城營業中" @change=${(e) => setOpen(e.currentTarget.checked)}><i></i></label>
          <b class="t-name" ref=${(x) => { statusEl = x; }}>${s.store.open ? "營業中" : "休息中"}</b></div>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("decorate")}>${icon("edit")}裝潢</button>
      </div>
      <button class="sl-cover-mini fx-place" type="button" @click=${() => nav.push("storefront")}><span class="sl-proof" aria-hidden="true">${mini}</span><span class="sl-cover-see">${icon("eye", "ic-sm")}看客人的畫面</span></button>
    </div>
    ${fresh ? null : html`<div class="sl-facts">
      <div class="is-main"><span class="t-over">預估利潤</span>${kProfit}</div>
      <div><b class="fat" ref=${(x) => { kOn = x; }}>${shown.on}</b><span>款<br>在賣</span></div>
      <div><b class="fat" ref=${(x) => { kPieces = x; }}>${shown.pieces}</b><span>件<br>這團喊單</span></div>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("library")}>${icon("plus")}${todo.length ? `上架叫過的貨（還有 ${todo.length} 款）` : "上架商品"}</button>`}
  </section>`;

  /* 等付款確認的：確認後就能上架 */
  const waitRow = waiting.length ? html`<button class="sl-waitrow" type="button" @click=${() => nav.push("order", { id: canList(waiting[0]).orderId })}>
    <b class="fat">${waiting.length}</b>
    <span class="col grow"><span class="t-title">款在等付款確認</span><span class="t-caption">確認後就能上架</span></span>
    <span class="sl-waitpics" aria-hidden="true">${waiting.slice(0, 2).map((it) => html`<i>${Shot(it)}</i>`)}</span>
    <span class="row t-caption t-strong nowrap">看訂單${icon("chev-r", "ic-xs")}</span></button>` : null;

  /* 工具：四塊顏色貼在一起，右下角一個大數字 */
  const tool = (pg, title, sub, n, route, params) => html`<button class=${`sl-tool pg-${pg}`} type="button" @click=${() => nav.push(route, params)}><span class="t-heading">${title}</span><span class="t-micro">${sub}</span><b class="fat" aria-hidden="true">${n}</b></button>`;
  const tools = html`<div class="sl-tools">
    ${tool("sky", "整理喊單", st.pieces ? `已記 ${st.pieces} 件` : "貼上客人的留言", st.pieces ? `+${st.pieces}` : "+1", "plusone")}
    ${tool("cover", "我的公式", `${s.formulas.length} 個公式`, opOf(s.formulas[0]), "formulas")}
    ${tool("alt", "我自己的商品", own ? `${own} 款` : "放上自己的貨", own || "+", "library", { zone: "own" })}
    ${tool("pink", "商城設定", "取貨、運費、平台", html`${s.platforms.filter((p) => p.on).length}<small>個平台</small>`, "mallset")}
  </div>`;

  /* 還要再叫的貨：客人喊的比手上多才需要 */
  const lacking = roll.byItem.filter((r) => r.more > 0), jp = lacking.filter((r) => r.item.line === "jp" && r.box > 0);
  const inCart = () => jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let orderBtn, orderCard;
  const paintOrderBtn = () => mount(orderBtn, !jp.length ? null : inCart()
    ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => nav.tab("cart")}>${icon("check")}已經在購物車了，去結帳${icon("chev-r")}</button>`
    : html`<button class="btn btn-ghost btn-block" type="button" @click=${addToCart}>${icon("bag")}把不夠的 ${jp.length} 款加進購物車</button>`);
  function addToCart() {
    const { added, lack } = rollupToCart();
    flyTo(orderCard.querySelector(".thumb"), nav.tabEl("cart"));
    toast(`已加進購物車：${added} 款${lack ? `；ZOARÉ 不夠，有 ${lack} 件叫不到` : ""}`, { icon: lack ? "alert" : "bag" });
    paintOrderBtn();
  }
  const need = lacking.length ? html`<div class="col g4 sl-need" ref=${(x) => { orderCard = x; }}>
    <div class="sl-need-h"><b class="fat">${roll.more}</b><small>件</small><div class="col grow"><h2 class="t-h1">還要再叫的貨</h2><span class="t-caption">客人喊的比你手上多，只補不夠的</span></div></div>
    <ul class="list">${lacking.map((r) => { const n = needText(r); return html`<li class="list-row">${Thumb(r.item)}
      <span class="col grow"><span class="t-name clamp-2">${r.item.name}</span><span class="t-micro">喊了 ${r.qty} 件，你有 ${r.room.have - r.room.sold} 件</span>${n.more ? html`<span class="t-micro">${n.more}</span>` : null}</span>
      ${r.item.line === "jp" ? html`<b class="fat sl-more"><span class="sr-only">還要 </span>+${r.more}<span class="sr-only"> 件</span></b>` : html`<button class="btn btn-ghost shrink0" type="button" aria-label=${`再叫 ${r.item.name}`} @click=${() => openItem(r.item)}>去選款式</button>`}</li>`; })}</ul>
    <div ref=${(x) => { orderBtn = x; }}></div>
  </div>` : null;
  if (orderBtn) paintOrderBtn();

  /* 上架的商品 */
  const Row = (v) => {
    const { item, listing, paused, room } = v;
    let img, tag;
    const row = html`<li class="list-row sl-lrow ${listing.on && !paused ? "" : "is-off"}">
      <button class="sl-lmain" type="button" aria-label=${`${item.name}，售價 ${nt(v.price)}`} @click=${() => nav.push("listing", { id: listing.id }, { hero: img })}>
        ${(img = Thumb(item))}
        <span class="sl-lbody">
          <span class="t-name clamp-1">${item.name}</span>
          <span class="sl-lprice">${Yen(v.price, { size: 32 })}${ProfitChip(v, { withPct: false })}</span>
          <span class="sl-lmeta t-micro">${paused ? html`<span class="badge badge-need">暫停中</span><span>${paused.why}</span>`
            : html`<span class="badge" ref=${(x) => { tag = x; }} hidden=${listing.on}>先不賣</span>${PlatDots(listing.platforms)}<span class="num ${room.over ? "t-warn" : ""}">${roomText(room)}${v.plus && !room.over ? `・喊了 ${v.plus} 件` : ""}</span>`}</span>
        </span>
      </button>
      ${paused ? (paused.code === "unpaid" ? html`<button class="btn btn-ghost shrink0" type="button" @click=${() => nav.push("order", { id: paused.orderId })}>看訂單</button>`
        : paused.code === "missing" ? null : html`<button class="btn btn-ghost shrink0" type="button" @click=${() => openItem(item)}>去叫貨</button>`)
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
  const listBlock = views.length ? html`<ul class="list">${views.map(Row)}</ul>` : html`<div class="ruled sl-empty">
    <p class="t-heading">還沒有上架的商品</p>
    <p class="t-caption t-2">${goods.length ? `你叫過的貨有 ${goods.length} 款可以上，點一下就進你的商城。` : "付款確認後的貨會出現在商品庫；也可以先放自己的商品。"}</p>
  </div>`;

  const body = html`
    ${cover}
    ${fresh ? StartGuide() : null}
    ${need || waitRow ? html`<section class="section pg-lemon grain sl-todo">${need}${waitRow}</section>` : null}
    ${tools}
    ${fresh ? null : html`<section class="section pg-paper sl-goodslist">
      <div class="section-head"><h2 class="t-h1">我上架的商品</h2><span class="t-caption t-2 num">${views.length ? listNote : ""}</span></div>
      ${listBlock}
    </section>`}`;

  const el = Screen({ title: "我的商城", mast: "own", pg: "pink", brand: true, root: true, className: "sl sl-mall", body });
  quiet = follow(el).quiet;
  el.onShow = () => {
    if (fresh) return;
    countUp(kOn, st.on, { from: shown.on });
    countUp(kPieces, st.pieces, { from: shown.pieces });
    kProfit.set(st.profit, { jump: true });
    Object.assign(shown, { on: st.on, pieces: st.pieces, profit: st.profit });
  };
  return el;
}

export default function Mall() {
  if (!ready()) return Loading("我的商城");
  // 取了店名才算開過店；開關只是「營業中／休息中」
  return seller.get().store.name ? Dashboard() : Onboarding();
}
