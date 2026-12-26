// 我的商城（分頁第一層）
// 還沒開店：三步驟開店（取店名 → 選樣子 → 怎麼賣）→ 開張。右上角的小店面跟著變：打字、換樣子，馬上看得到。
// 開店之後：最上面一塊粉紅是自己的店（店名、開關、縮小的店面、三個數字），往下都是白底：
// 上架 → 六個常用的入口 → 要處理的事（還要再叫的貨、等付款確認）→ 上架的商品，一款一列。
// 還沒叫過貨的人先看到「怎麼開始賣」：向 ZOARÉ 叫過、付款確認的貨才能上架，自己的商品隨時可以放。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { ColorPicker } from "../core/colorpick.js";
import { countUp, bump, flyTo, shake } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { choicesOf as colorsOf } from "../data/prefs.js";
import { cartQty, isLive } from "../data/session.js";
import { applyFormula, formulaText } from "../data/formula.js";
import { seller, LIMIT, setupStore, updateStore, seedSeller, canList, costOf, stats, rollup, rollupToCart, listingsView, listMany, listingOf, toggleListing, readyItems, waitingItems, ownItems } from "../data/seller.js";
import { SectionHead, openItem } from "../shop/parts.js";
import { PhotoStack } from "../shop/order.js";
import { titleSize } from "../shop/product.js";
import { Stamp, Yen } from "../core/print.js";
import { Shot } from "../core/shot.js";
import { follow, ready, Loading, PlatDot, PlatDots, ProfitChip, StartGuide, Thumb, YenNum, feeText, needText, opOf, roomText, sampleItems, tellNow } from "./kit.js";
import { MiniFace, shopNow } from "./face.js";
import { PresetRow } from "./lookpick.js";
import { DEFAULT_LOOK, withPreset } from "./looks.js";
import { mallsync, mallview, lostOrders, everOut } from "../data/mallsync.js";
import { openOrders } from "./gate.js";
import { askTakeOver } from "./linkbox.js";
import { moveIn } from "./movein.js";

/** 正式版：打開我的商城就接上伺服器——商城有改會自己發布，客人從連結下的單會收進來 */
const goLive = () => { if (isLive()) import("../live/mall.js").then((m) => { m.start(); return m.sync(); }).catch(() => {}); };

/** 右上角那張縮小的店面有多寬（店裡是照 390 寬排的） */
const MINI = 0.31, MINI_W = Math.round(390 * MINI);
/** 上架清單上面那一句：幾款在賣、幾款先不賣、幾款暫停 */
export const listSay = (st) => [`${st.on} 款在賣`, st.listed - st.on - st.paused > 0 ? `${st.listed - st.on - st.paused} 款先不賣` : "", st.paused ? `${st.paused} 款暫停` : ""].filter(Boolean).join("・");
/** 上架的一款：還能賣幾件、喊了幾件 */
export const rowSay = (v) => `${roomText(v.room)}${v.plus && !v.room.over ? `・喊了 ${v.plus} 件` : ""}`;
/** 連結上的款數有上限，超過的客人看不到 */
export const cutSay = (n, max) => [`有 ${n} 款客人在連結上看不到`, `${max ? `連結上最多放 ${max} 款，` : ""}先下架幾款，其他的才放得上去`];
/** 把不夠的加進購物車之後說的話 */
export const cartSay = ({ added, lack }) => `已加進購物車：${added} 款${lack ? `；ZOARÉ 不夠，有 ${lack} 件叫不到` : ""}`;
/** 開門、休息切換之後說的話 */
export const openSay = (open) => (open ? "開門了，客人可以下單" : "先休息，客人看得到商品但不能下單");
/** 開張了：下一步做什麼。n＝叫過、付款確認、還沒上架的有幾款 */
export const bornSay = (name, n) => ({ title: `「${name}」開張了`, text: n ? `你向 ZOARÉ 叫過、付款確認的貨有 ${n} 款，現在就能放上去賣。` : "再來把想賣的商品放上去。", go: n ? `全部上架（${n} 款）` : "看我的商城" });
/** 還沒重新開店，之前客人下的單 */
export const keptSay = (n) => ({ title: `之前客人下的單（${n} 件）`, text: "商品和聯絡方式都還在，點開來看", foot: "這裡只能看。開好店之後，在「整理喊單」頁可以一張一張收起來。" });
/** 他的店在另一支手機（或 LINE、瀏覽器）裡 */
export const awaySay = (name) => ({ title: `「${name}」不在這裡`, text: "它在你另一支手機，或 LINE、瀏覽器裡。到那邊打開「商城設定」，按「搬到別支手機」，再回來按這顆。", go: "搬過來" });
/** 網路上放的是別支手機的那一份 */
export const OTHER_SAY = { title: "客人現在看到的是另一份商城", text: "你在另一支手機（或另一個瀏覽器）上放的。這支手機上改的東西，客人還看不到。" };
/** 還沒有上架的商品。n＝叫過的貨有幾款可以上 */
export const emptySay = (n) => ({ title: "還沒有上架的商品", text: n ? `你叫過的貨有 ${n} 款可以上，點一下就進你的商城。` : "付款確認後的貨會出現在商品庫；也可以先放自己的商品。" });
/** 店名旁邊還剩多寬 */
const nameRoom = () => Math.min(document.getElementById("device")?.clientWidth || 390, 480) - 40 - MINI_W - 16;

/* ================================================================ 開店 */

// 開店填到哪一步（切到別的分頁再回來還在）
const EMPTY = { step: 0, name: "", lineId: "", look: DEFAULT_LOOK, presetId: "", platformIds: null };
const ob = { ...EMPTY };
export const STEPS = ["取店名", "選樣子", "怎麼賣"];
export const MODE_HINT = { times: "進貨價乘上倍率，最多人用", plus: "每個固定加一筆，薄利多銷", margin: "售價裡固定留幾成當利潤" };

function Onboarding() {
  const s = seller.get();
  if (!ob.presetId) ob.presetId = s.formulas[0].id;
  if (!ob.platformIds) ob.platformIds = s.platforms.filter((p) => p.on).map((p) => p.id);
  let card, rail, say, titleEl, proof, demoBtn, keptEl, elseEl, frame = 0;
  const foot = html`<div class="row g3 grow sl-ob-foot"></div>`;           // 上一步、下一步：一直在畫面最下面，內容再長也找得到
  /** 開店填到現在的樣子：右上角的小店面照這個畫 */
  const draft = () => ({ name: ob.name.trim() || "你的店名", lineId: ob.lineId.trim(), intro: "", open: true });
  const print = () => mount(proof, MiniFace(shopNow({ look: ob.look, store: draft(), samples: true }), MINI));
  /** 打字、換顏色一秒會改很多次：同一格畫面只畫一次 */
  const reprint = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; print(); }); };

  const paintRail = () => [...rail.children].forEach((li, i) => { li.classList.toggle("is-done", i < ob.step); li.classList.toggle("is-on", i === ob.step); if (i === ob.step) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
  const go = (step) => {
    ob.step = step; paintRail();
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
      <div class="col g1"><h2 class="t-h1">你的店要長什麼樣子？</h2><p class="t-caption t-2">左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。</p></div>
      ${row}
      <div class="col g4 sl-ob-part"><h3 class="t-title">換成自己的顏色</h3>${picker}</div>
    </div>`;
  }

  /* 第 3 步：定價公式（用真的商品試算）＋在哪些平台賣 */
  function paneSell() {
    const xs = sampleItems(), sample = xs[1] || xs[0];
    const priceEl = YenNum(0, { size: 36 });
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
      <div class="col g1"><h2 class="t-h1">售價怎麼算？</h2><p class="t-caption t-2">先選一個公式。之後每種貨源、每個商品都能再改。</p></div>
      <div class="choices" role="radiogroup" aria-label="定價公式">
        ${seller.get().formulas.map((f) => html`<button class="choice sl-fchoice ${f.id === ob.presetId ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(f.id === ob.presetId)}
          @click=${(e) => {
            ob.presetId = f.id;
            for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-checked", String(b === e.currentTarget)); }
            paint(true);
          }}>
          <span class="sl-fop fat" aria-hidden="true">${opOf(f)}</span>
          <span class="col grow"><span class="t-name t-strong">${f.name}</span><span class="t-micro t-2">${formulaText(f)}・${MODE_HINT[f.mode]}</span></span>
        </button>`)}
      </div>
      ${sample ? html`<div class="soft-box sl-ob-ex"><span class="sl-ob-shot">${Shot(sample)}</span><div class="col g3 grow"><span class="t-caption clamp-1">試算：${sample.name}</span>${priceEl}<span class="row g3 wrap t-micro t-2 num"><span ref=${(x) => { profitEl = x; }}></span>進貨價 ${nt(costOf(sample))}</span></div></div>` : null}
      <div class="col g4 sl-ob-part"><div class="col g1"><h3 class="t-title">在哪些平台賣？</h3><p class="t-caption t-2" ref=${(x) => { hint = x; }}>可以多選。有手續費的，售價會自動補回去。</p></div>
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
    const goods = readyItems(), name = seller.get().store.name, born = bornSay(name, goods.length);
    ob.step = 3; paintRail();
    if (demoBtn) demoBtn.hidden = true;
    rail.hidden = true;
    print();
    // 大標換成自己的店名（同一個大標，導覽列靠它決定要不要顯示小標題），旁邊蓋一個「開張」
    titleEl.style.setProperty("--t", `${titleSize(name, nameRoom())}px`);
    titleEl.textContent = name;
    mount(say, Stamp("開張", { slam: true, ink: true, tilt: -5 }));
    mount(card, html`<div class="sl-ob-pane fx-pop">
      <div class="col g1"><h2 class="t-h1 sl-keep">${born.title}</h2><p class="t-body t-2">${born.text}</p></div>
      ${goods.length ? html`${PhotoStack(goods, { max: 4, h: 58 })}
        <button class="btn btn-plain sl-left" type="button" @click=${() => nav.push("library")}>我要一款一款挑${icon("chev-r")}</button>` : null}
    </div>`);
    card.closest(".screen-scroll")?.scrollTo({ top: 0 });
    mount(foot, goods.length ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => { const n = listMany(goods.map((it) => it.id)); toast(`${n} 款都上架了，售價照你的公式算`, { icon: "check" }); nav.refresh(); }}>${born.go}</button>`
      : html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.refresh()}>${born.go}</button>`);
    Object.assign(ob, EMPTY);
  }

  const body = html`
    <header class="section sb-top pg-pink sl-head">
      <div class="sl-head-say">
        <h1 class="sl-head-t" data-title ref=${(x) => { titleEl = x; }}>開一家<br>自己的商城</h1>
        <div class="t-caption t-2 sl-keep" ref=${(x) => { say = x; }}>叫過的貨點一下就上架，售價照你的公式算。</div>
      </div>
      <span class="sl-proof" aria-hidden="true" ref=${(x) => { proof = x; }}></span>
    </header>
    <div class="section sl-ob-body">
      <div class="sl-ob-else" ref=${(x) => { elseEl = x; }}></div>
      <ol class="sl-ob-steps" ref=${(x) => { rail = x; }}>${STEPS.map((t, i) => html`<li>${i + 1}　${t}</li>`)}</ol>
      <div class="sl-ob-card" ref=${(x) => { card = x; }}></div>
      <div ref=${(x) => { keptEl = x; }}></div>
      ${isLive() ? null : html`<div class="sl-ob-demo" ref=${(x) => { demoBtn = x; }}>
        <button class="btn btn-plain sl-left" type="button" @click=${() => { seedSeller(); nav.refresh(); }}>${icon("eye")}先看示範商城（虛構的店）</button>
      </div>`}
    </div>`;
  // 清掉重來之前客人下的單：聯絡方式都還在，還沒重新開店也看得到
  const paintKept = () => {
    const lost = lostOrders(), n = lost.reduce((a, o) => a + o.qty, 0), kept = keptSay(n);
    mount(keptEl, n ? html`<button class="soft-box sl-waitrow sl-newsrow" type="button" @click=${() => openOrders(null, lost, kept.foot)}>
      <i class="pg-lemon">${icon("bag")}</i>
      <span class="col grow"><span class="t-name t-strong">${kept.title}</span><span class="t-caption t-2">${kept.text}</span></span>${icon("chev-r", "ic-sm")}</button>` : null);
  };
  paintKept();
  /* 他的店在另一支手機（或 LINE、瀏覽器）裡：這裡是空的，不是不見了。講清楚在哪裡、怎麼搬過來；不要了也可以直接往下開新的 */
  const paintElse = (name) => mount(elseEl, name ? html`<div class="soft-box col g4 sl-other" role="note">
    <div class="row g4 sl-newsrow"><i class="pg-lemon">${icon("store")}</i>
      <span class="col grow g1"><span class="t-name t-strong">${awaySay(name).title}</span><span class="t-caption t-2">${awaySay(name).text}</span></span></div>
    <button class="btn btn-soft btn-block" type="button" @click=${bringHere}>${awaySay(name).go}</button></div>` : null);
  if (isLive()) import("../live/mall.js").then((m) => m.elsewhere()).then((name) => { if (name && el.isConnected && !seller.get().store.name) paintElse(name); }).catch(() => {});
  print();
  go(ob.step);
  const el = Screen({ title: "我的商城", mast: "own", pg: "pink", brand: true, root: true, className: "sl sl-onboard", body, cta: foot });
  el.onDestroy = mallview.subscribe(paintKept);
  if (isLive() && everOut()) import("../live/mall.js").then((m) => m.sync()).catch(() => {});             // 關店前後一分鐘內可能還有人下單：再收一次
  return el;
}

/* ================================================================ 開店之後 */

// 上一次畫面上的數字（重畫時從舊的數字跳到新的，不會每次都從 0 開始）
const shown = { on: 0, pieces: 0, profit: 0 };
/** 「搬過來」那一顆：拿的時候按鈕上說正在做什麼，搬好了整頁換新 */
async function bringHere(e) {
  const b = e.currentTarget, text = b.textContent;
  b.disabled = true; b.textContent = "正在拿…";
  if (await moveIn()) { nav.refresh(); return; }
  b.disabled = false; b.textContent = text;
}

function Dashboard() {
  const s = seller.get(), st = stats(), roll = rollup(), views = listingsView();
  const own = ownItems().length, goods = readyItems(), todo = goods.filter((it) => !listingOf(it.id)), waiting = waitingItems();
  const fresh = !goods.length && !views.length && !waiting.length;      // 還沒叫過貨，也沒放自己的商品
  const kProfit = YenNum(shown.profit, { size: 25 });
  let kOn, kPieces, statusEl, quiet;

  /* 最上面：左邊是店名和開關，右邊是縮小的店面（跟客人看到的一樣，點了就去看），下面三個數字 */
  const setOpen = (open) => {
    quiet(() => updateStore({ open }));
    statusEl.textContent = open ? "營業中" : "休息中";
    toast(openSay(open), { icon: open ? "check" : "pause" });
    tellNow(open);
  };
  const cover = html`<section class="section sb-top pg-pink sl-head is-shop">
    <div class="sl-head-row">
      <div class="sl-head-say">
        <h1 class="sl-head-t" data-title style=${`--t:${titleSize(s.store.name, nameRoom())}px`}>${s.store.name}</h1>
        <span class="t-caption t-2 num clamp-1">${s.store.lineId ? `LINE ${s.store.lineId}` : "還沒填 LINE ID"}</span>
        <div class="row g3 sl-open"><label class="switch"><input type="checkbox" checked=${s.store.open} aria-label="商城營業中" @change=${(e) => setOpen(e.currentTarget.checked)}><i></i></label>
          <b class="t-name" ref=${(x) => { statusEl = x; }}>${s.store.open ? "營業中" : "休息中"}</b></div>
      </div>
      <button class="sl-head-mini" type="button" @click=${() => nav.push("storefront")}><span class="sl-proof" aria-hidden="true">${MiniFace(shopNow({ samples: true }), MINI)}</span><span class="t-micro t-strong">看客人的畫面${icon("chev-r", "ic-xs")}</span></button>
    </div>
    ${fresh ? null : html`<div class="pl-now">
      <span><b class="fat" ref=${(x) => { kOn = x; }}>${shown.on}</b>款在賣</span>
      <span><b class="fat" ref=${(x) => { kPieces = x; }}>${shown.pieces}</b>件喊單</span>
      <span>${kProfit}預估利潤</span>
    </div>`}
  </section>`;
  const listCta = fresh ? null : html`<div class="section sl-cta"><button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("library")}>${icon("plus")}${todo.length ? `上架叫過的貨（還有 ${todo.length} 款）` : "上架商品"}</button></div>`;

  /* 等付款確認的：確認後就能上架 */
  const waitRow = waiting.length ? html`<button class="soft-box sl-waitrow" type="button" @click=${() => nav.push("order", { id: canList(waiting[0]).orderId })}>
    ${PhotoStack(waiting, { max: 2, h: 44 })}
    <span class="col grow"><span class="t-name t-strong">${waiting.length} 款等付款確認</span><span class="t-caption t-2">確認後就能上架</span></span>${icon("chev-r", "ic-sm")}</button>` : null;

  /* 客人從連結下的新單：有留聯絡方式，點了去看 */
  const news = mallsync.get().news;
  const newsRow = news ? html`<button class="soft-box sl-waitrow sl-newsrow" type="button" @click=${() => nav.push("plusone", { by: "buyer" })}>
    <i class="pg-lemon">${icon("bag")}</i>
    <span class="col grow"><span class="t-name t-strong">${news} 張新訂單</span><span class="t-caption t-2">客人從連結下的，有留聯絡方式</span></span>${icon("chev-r", "ic-sm")}</button>` : null;

  /* 連結上放不下的：連結上的款數有上限，超過的客人看不到，要讓店家知道 */
  const cutN = mallsync.get().pubCut, cutMax = mallsync.get().pubMax;
  const cutRow = cutN ? html`<div class="soft-box sl-waitrow sl-newsrow sl-cutrow" role="note">
    <i class="pg-pink">${icon("alert")}</i>
    <span class="col grow"><span class="t-name t-strong">${cutSay(cutN, cutMax)[0]}</span><span class="t-caption t-2">${cutSay(cutN, cutMax)[1]}</span></span></div>` : null;

  /* 網路上放的是別支手機（別的瀏覽器）的那一份：要他自己決定換不換，不會自己蓋掉 */
  const otherRow = mallsync.get().other ? html`<div class="soft-box col g4 sl-other" role="note">
    <div class="row g4 sl-newsrow"><i class="pg-pink">${icon("alert")}</i>
      <span class="col grow g1"><span class="t-name t-strong">${OTHER_SAY.title}</span><span class="t-caption t-2">${OTHER_SAY.text}</span></span></div>
    <button class="btn btn-soft btn-block" type="button" @click=${askTakeOver}>換成這支手機上的</button>
    <button class="btn btn-plain" type="button" @click=${bringHere}>把那一份搬過來這裡</button></div>` : null;

  /* 常用的入口：一格一個圖示，兩排三個 */
  const tool = (pg, ic, title, sub, route, params) => html`<button class="sl-tool" type="button" @click=${() => nav.push(route, params)}><i class=${`pg-${pg}`}>${icon(ic)}</i><b>${title}</b><small>${sub}</small></button>`;
  const tools = html`<div class="section sl-tools">
    ${tool("lemon", "chat", "整理喊單", st.pieces ? `已記 ${st.pieces} 件` : "貼上留言", "plusone")}
    ${tool("sky", "calc", "我的公式", `${s.formulas.length} 個公式`, "formulas")}
    ${tool("alt", "box", "自己的商品", own ? `${own} 款` : "放上自己的貨", "library", { zone: "own" })}
    ${tool("pink", "store", "裝潢店面", "招牌、顏色", "decorate")}
    ${tool("cover", "sliders", "商城設定", "取貨、運費", "mallset")}
    ${tool("lemon", "share", "分享店面", "連結丟給客人", "storefront")}
  </div>`;

  /* 還要再叫的貨：客人喊的比手上多才需要 */
  const lacking = roll.byItem.filter((r) => r.more > 0), jp = lacking.filter((r) => r.item.line === "jp" && r.box > 0);
  const inCart = () => jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let orderBtn, orderCard;
  const paintOrderBtn = () => mount(orderBtn, !jp.length ? null : inCart()
    ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => nav.tab("cart")}>${icon("check")}已經在購物車了，去結帳${icon("chev-r")}</button>`
    : html`<button class="btn btn-soft btn-block" type="button" @click=${addToCart}>${icon("bag")}把不夠的 ${jp.length} 款加進購物車</button>`);
  function addToCart() {
    const { added, lack } = rollupToCart();
    flyTo(orderCard.querySelector(".thumb"), nav.tabEl("cart"));
    toast(cartSay({ added, lack }), { icon: lack ? "alert" : "bag" });
    paintOrderBtn();
  }
  const need = lacking.length ? html`<div class="col g4" ref=${(x) => { orderCard = x; }}>
    ${SectionHead(`還要再叫 ${roll.more} 件`, { sub: "客人喊的比你手上多，只補不夠的" })}
    <ul class="list is-plain sl-need">${lacking.map((r) => { const n = needText(r); return html`<li class="list-row">${Thumb(r.item)}
      <span class="col grow g1"><span class="t-name clamp-1">${r.item.name}</span><span class="t-micro t-2">喊了 ${r.qty} 件，你有 ${r.room.have - r.room.sold} 件</span>${n.more ? html`<span class="t-micro t-2">${n.more}</span>` : null}</span>
      ${r.item.line === "jp" ? html`<b class="fat sl-more"><span class="sr-only">還要 </span>+${r.more}<span class="sr-only"> 件</span></b>` : html`<button class="btn btn-soft shrink0" type="button" aria-label=${`再叫 ${r.item.name}`} @click=${() => openItem(r.item)}>去選款式</button>`}</li>`; })}</ul>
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
          <span class="sl-lprice">${Yen(v.price, { size: 24 })}${ProfitChip(v, { withPct: false })}</span>
          <span class="sl-lmeta t-micro">${paused ? html`<span class="badge badge-need">暫停中</span><span>${paused.why}</span>`
            : html`<span class="badge" ref=${(x) => { tag = x; }} hidden=${listing.on}>先不賣</span>${PlatDots(listing.platforms)}<span class="num ${room.over ? "t-warn" : ""}">${rowSay(v)}</span>`}</span>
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
  const listBlock = views.length ? html`<ul class="list is-plain">${views.map(Row)}</ul>` : html`<div class="soft-box col g1">
    <p class="t-title">${emptySay(goods.length).title}</p>
    <p class="t-caption t-2">${emptySay(goods.length).text}</p>
  </div>`;

  const body = html`
    ${cover}
    ${otherRow ? html`<section class="section sl-othersec">${otherRow}</section>` : null}
    ${fresh ? StartGuide() : listCta}
    ${tools}
    ${newsRow || cutRow || need || waitRow ? html`<section class="section part">${newsRow}${cutRow}${need}${waitRow}</section>` : null}
    ${fresh ? null : html`<section class="section part sl-goodslist">
      ${SectionHead("我上架的商品", { sub: views.length ? listSay(st) : "" })}
      ${listBlock}
    </section>`}`;

  const el = Screen({ title: "我的商城", mast: "own", pg: "pink", brand: true, root: true, className: "sl sl-mall", body });
  quiet = follow(el, [mallview]).quiet;
  goLive();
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
