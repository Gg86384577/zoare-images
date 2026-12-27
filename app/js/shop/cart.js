// 客人版 — 購物車
// 這一頁最重要的事：讓客人一眼看懂「還差多少才能下單」。
// 最上面一塊淡色：現在幾件，下面一件一格的進度（一般會員 21 格、跳樓大拍賣 20 格），滿了就蓋章。
// 非會員看金額（一條進度條），VIP 不用湊件數，只有一句話。
// 往下是白底的訂購單：批發、代購、女裝是三張分開的單；商品照「湊單組」分組，因為每一組各自湊滿、各自到貨。

import { html, mount, nextFrame } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, num, stick } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { bump, shake, glint, countUp, flip, reduced } from "../core/motion.js";
import { Shot } from "../core/shot.js";
import { Yen, Stamp, No } from "../core/print.js";
import { session, cartLines, cartSet, cartRemove, joinPlan, leavePlan, checkCart, creditsUsable, creditsWaiting, liveTier, couponsNow, dgRoom, cartUnseen } from "../data/session.js";
import { TIERS, NON_MIN, GEN_MIN_QTY, CLR_MIN, WOMEN_MIN, VIP_CREDIT, ORIGIN, poolView, vipSave, unitOf, shipFee, daigouText, NO_DATE } from "../data/rules.js";
import { hotItems } from "../data/catalog.js";
import { sells } from "../data/sells.js";
import { LINES, lineOf, QtyStepper, TierTag, Countdown, SectionHead, openItem } from "./parts.js";
import { Grid, neat } from "./cards.js";
import { wearZone } from "./topbar.js";

/** 分組的順序：先湊單組，再不用湊單的、跳樓大拍賣，會員方案放最後 */
export const KIND = { pool: 0, direct: 1, clr: 2, women: 3, daigou: 4, plan: 5 };

/** 進度條先停在 0，畫面放上去之後才長到該有的長度（data-v 記著目標值） */
const setV = (node, v, live) => { node.dataset.v = String(v); if (live) node.style.setProperty("--v", String(v)); };
const reveal = (root) => nextFrame().then(() => { for (const b of root.querySelectorAll("[data-v]")) b.style.setProperty("--v", b.dataset.v); });

/* ------------------------------------------------------------------ 門檻怎麼算 */

/**
 * 這張單最主要的一條門檻：現在有多少、要多少、還差多少。
 * 回傳 { mode: "count" 算件數｜"amount" 算金額｜"free" 沒有門檻, cells 一件一格（沒有＝畫一條進度條）, have, need, unit, met, ok, head, sub, why, todos }
 */
export function ruleOf(line, check) {
  const of = (kinds, k) => check.groups.filter((g) => kinds.includes(g.kind)).reduce((n, g) => n + g[k], 0);
  const todos = [];          // 門檻以外還要調整的地方（點了會捲到那裡）
  let r;
  if (line === "women") {
    const styles = new Set(check.groups.flatMap((g) => g.lines.map((l) => l.id))).size;
    const few = check.issues.filter((i) => i.code === "wmin"), short = few.length;
    r = { mode: "count", have: styles - short, need: styles, unit: "款", gap: `還有 ${short} 款沒滿 ${WOMEN_MIN} 件`, fix: few[0]?.item?.id || null,
      rule: `女裝每款 ${WOMEN_MIN} 件起，可以混顏色、混尺寸（同一款加起來算）。` };
  } else if (line === "daigou") {
    r = { mode: "free", flat: true, title: "代購沒有門檻", rule: "價格大家一樣，不分會員。照每款的限購數量就好，運費等到貨秤重後再補。" };      // 只有批發分 VIP／非 VIP（老闆 12/24）
  } else {
    const qty = of(["pool", "direct"], "qty"), amount = of(["pool", "direct"], "sub"), clr = of(["clr"], "qty");
    const also = clr ? "跳樓大拍賣另外算。" : "";
    if (!qty && clr) r = { mode: "count", cells: true, kinds: ["clr"], have: clr, need: CLR_MIN, unit: "件", gap: `還差 ${CLR_MIN - clr} 件`, rule: `跳樓大拍賣專區隨意搭配滿 ${CLR_MIN} 件就能下單，不用會員、不用湊單。` };
    else if (!qty) r = { mode: "free", title: "只有會員方案", rule: "不用湊件數，選好付款方式就能送出。" };
    else if (check.tier === "vip") r = { mode: "free", title: "VIP 不用湊件數", rule: `每款買到最少數量就能下單。${also}` };
    else if (check.tier === "gen") r = { mode: "count", cells: true, kinds: ["pool", "direct"], have: qty, need: GEN_MIN_QTY, unit: "件", gap: `還差 ${GEN_MIN_QTY - qty} 件`, rule: `一般會員混搭滿 ${GEN_MIN_QTY} 件就能下單，不看金額。${also}` };
    else r = { mode: "amount", have: amount, need: NON_MIN, unit: "", gap: `還差 ${nt(NON_MIN - amount)}`, rule: `非會員整張訂單滿 ${nt(NON_MIN)} 就能下單。${also}` };
    if (qty && clr && clr < CLR_MIN) todos.push({ text: `跳樓大拍賣還差 ${CLR_MIN - clr} 件（滿 ${CLR_MIN} 件）`, group: "clr" });
  }
  // 個別商品的問題（數量不是單位的倍數、超過限購…）；女裝「每款 2 件」已經算在上面
  const bad = [...new Set(check.issues.filter((i) => i.item && !(line === "women" && i.code === "wmin")).map((i) => i.item.id))];
  if (bad.length) todos.push({ text: `有 ${bad.length} 樣商品要調整`, item: bad[0] });
  // 車裡的會員方案現在不能買（例如 VIP 還沒到期又放了一般會員）：要先拿掉
  for (const i of check.issues.filter((x) => x.code === "plan")) todos.push({ text: `${i.text}，先把它拿掉`, group: "plan" });

  const met = r.mode === "free" || r.have >= r.need;
  const pct = r.mode === "free" ? 100 : Math.min(100, Math.round((r.have / Math.max(1, r.need)) * 100));
  const head = !met ? r.gap : todos.length ? "差一點點" : r.mode === "free" ? r.title : "可以下單了";
  const sub = met && todos.length ? todos.map((t) => t.text).join("、") + "。" : r.rule;
  const why = !met ? (line === "women" ? r.gap : `${r.gap}${r.mode === "amount" ? " " : ""}才能下單`) : todos[0]?.text || "";
  const lines = r.kinds ? check.groups.filter((g) => r.kinds.includes(g.kind)).flatMap((g) => g.lines) : [];
  return { ...r, lines, tier: check.tier, met, ok: check.ok, pct, head, sub, why, todos };
}

/** 還沒到門檻的時候，最下面那顆按鈕：label 寫什麼；id＝女裝還差件數的那一款（去它那一頁加）；clr＝去跳樓大拍賣那一區挑；其他的去逛逛。到了就是 null */
export function moreOf(line, vm) {
  if (vm.met) return null;
  if (line === "women") return { label: `補到 ${WOMEN_MIN} 件`, id: vm.fix, clr: false };
  return { label: vm.mode === "amount" ? `再挑 ${nt(vm.need - vm.have)}` : `再挑 ${vm.need - vm.have} 件`, id: null, clr: vm.kinds?.join() === "clr" };
}

/** 湊單組的名字 */
const PoolName = (label) => html`<h3 class="t-title clamp-2">${label}</h3>`;

/** 一列商品下面那行小字：單價＋一次買幾個（或款式） */
export function metaOf(l) {
  const it = l.item;
  if (it.line === "daigou") {
    const v = it.dg?.variants?.find((x) => x.id === l.variant);
    return [v && v.name !== it.name ? v.name : "", l.mode === "self" ? `代購費 ${nt(l.price)}／個` : `${nt(l.price)}／個・含代買`].filter(Boolean).join("・");
  }
  if (it.line === "women") return [l.variant, `${nt(l.price)}／件`].filter(Boolean).join("・");
  return `${nt(l.price)}／個・${l.small ? `少量叫貨，每次 ${unitOf(it, { small: true })} 個` : it.packText}`;
}

/** 這一列有什麼問題（白話一句）；沒有就回空字串 */
export function problemOf(l, issues) {
  const i = issues.find((x) => x.item?.id === l.id);
  if (!i) return "";
  const u = unitOf(l.item, { small: l.small });
  if (i.code === "unit") return `這款一次要買 ${u} 個（或 ${u} 的倍數），按 ＋ 或 － 就會調好。`;
  if (i.code === "stock") return i.left > 0 ? `只剩 ${i.left} 個，請減少數量。` : "已經賣完了，先拿掉才能結帳。";
  if (i.code === "wmin") return `這款還差 ${i.need} 件（每款 ${l.item.min || WOMEN_MIN} 件起，可以混顏色、混尺寸）。`;
  if (i.code === "closed") return l.item.line === "jp" ? "已經結單，不能下單，先拿掉才能結帳。" : "現在不能下單（還沒開放或已經結單），先拿掉才能結帳。";
  if (i.code === "quote") return "這款要私訊報價，不能直接下單，先拿掉才能結帳。";
  return i.text.replace(/^「[^」]*」/, "") + "。";
}

/** 拿掉之後跳的那句話 */
export const dropSay = (name) => `已拿掉「${name.length > 10 ? name.slice(0, 10) + "…" : name}」`;

/** 一組的標題和說明；要湊滿的（湊單組、跳樓大拍賣）多給 num 右邊的大字、pct 進度、full 滿了沒 */
export function groupOf(g) {
  if (g.kind === "pool") {
    const v = poolView(g.pool), pct = v?.pct ?? 0, full = pct >= 100;
    return { title: g.label, num: `${pct}%`, pct, full, text: !v ? "" : full ? `${v.text}。` : `湊滿${v.target} 就叫貨，之後約 2–3 週到台灣。` };
  }
  if (g.kind === "clr") {
    const full = g.qty >= CLR_MIN;
    return { title: "跳樓大拍賣", num: `${g.qty}／${CLR_MIN} 件`, pct: Math.min(100, (g.qty / CLR_MIN) * 100), full,
      text: full ? `已經滿 ${CLR_MIN} 件。限量現貨，不用湊單，付款後安排出貨。` : `專區隨意搭配，再 ${CLR_MIN - g.qty} 件就滿 ${CLR_MIN} 件。限量現貨，不用湊單。` };
  }
  // 現貨和預購各自一組，標題要分得出來（兩組都寫「從韓國出貨」會像重複了）
  if (g.kind === "direct") return { title: `${ORIGIN[g.lines[0]?.item?.origin] || "當地"}${g.pre ? "預購" : "現貨"}・不用湊單`, text: g.pre ? `預購：${g.shipText || NO_DATE}出貨，之後約 1–2 週到台灣。` : "付款後約 1–2 週到台灣。" };
  if (g.kind === "women") return { title: "女裝・每款\u00a02\u00a0件起", text: "可以混顏色、混尺寸。付款後約\u00a01–2\u00a0週到台灣。" };
  if (g.kind === "daigou") { const { title, text } = daigouText(g.lines); return { title, text }; }
  return { title: "會員方案", text: "跟這張單一起結帳，送出訂單就先升級。" };
}

/** 升級 VIP 這一車可以少付多少（用這一車實際算）；沒有省到、這個 app 不賣方案就是 null */
export function upsellOf(line, check) {
  if (!sells() || check.tier === "vip" || line === "daigou") return null;
  const save = check.groups.flatMap((g) => g.lines).reduce((n, l) => n + (l.item ? vipSave(l.item, { small: l.small }) * l.qty : 0), 0);
  if (!save) return null;
  const gate = line === "jp" ? (check.tier === "gen" ? `，也沒有 ${GEN_MIN_QTY} 件的門檻` : `，也沒有 ${nt(NON_MIN)} 的門檻`) : "";
  return { save, text: `每件都用 VIP 價${gate}。月費 ${nt(TIERS.vip.fee)}，再送購物金 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}。` };
}

/** 金額下面的三句話：運費怎麼算、有沒有運費券、購物金能不能用 */
export function perksOf(line, check, now = Date.now()) {
  const tickets = couponsNow(now), mine = creditsUsable(Infinity, now), waiting = creditsWaiting(now), usable = creditsUsable(check.goods, now);      // mine 現在可以用的購物金（不看這張單金額到了沒）；waiting 會員方案送的，要等那張方案訂單確認收款
  return {
    ship: line === "daigou" ? "代購的運費要等到貨秤重才知道，到時候通知你再補。" : `7-11 賣貨便每次出貨 ${nt(shipFee({ kind: "dom" }))}；從國外來的再加國際運費，到貨秤重後通知。`,
    coupon: line === "daigou" ? "" : tickets.dom + tickets.intl > 0 ? `運費券：國內 ${tickets.dom} 張・國際 ${tickets.intl} 張，出貨時自動折抵。` : sells() ? "運費券：加入會員每月送（一般會員 5 張國內運費券）。" : "",
    credit: line === "daigou" ? "" : usable.length ? `購物金：這張單可以折 ${nt(usable[0].amt)}，結帳時選（你有 ${mine.length} 張）。`
      : mine.length ? `購物金：再買 ${nt(mine[0].min - check.goods)} 就能用一張 ${nt(mine[0].amt)}（單筆滿 ${nt(mine[0].min)}）。`
      : waiting.length ? `購物金：你有 ${waiting.length} 張 ${nt(waiting[0].amt)}，${sells() ? "會員方案" : ""}確認收款後就能用。`
      : liveTier(now) === "vip" ? "購物金：這個月的已經用完。" : !sells() ? "" : `購物金：VIP 每月送 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}（${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}，單筆滿 ${nt(VIP_CREDIT.min)} 用一張）。`,
  };
}

/* ------------------------------------------------------------------ 說明面板 */

/** 三種身分各要買多少：n 門檻的數字，unit 是「件」或 "NT$"。不賣方案的 app 只看得到自己的那一種 */
export const rulesOf = (tier) => [["none", NON_MIN, "NT$"], ["gen", GEN_MIN_QTY, "件"], ["vip", 1, "款"]].map(([id, n, unit]) => ({ id, name: TIERS[id].name, rule: TIERS[id].rule, n, unit, fee: !sells() ? "" : TIERS[id].fee ? `${nt(TIERS[id].fee)}／月` : "免費", on: id === tier })).filter((t) => sells() || t.on);
export const RULE_NOTES = ["每款商品有自己的「一次買幾個」，按 ＋ － 會自動照單位加減。", `跳樓大拍賣是另一區：專區自己湊滿 ${CLR_MIN} 件就能下單，不算進上面的門檻。`, "上面是批發的門檻。代購沒有門檻，價格大家一樣，不分會員。"];
/** 運費怎麼算：國內一次多少、國際舉例（公斤 → 多少錢） */
export const shipHelp = () => ({ dom: shipFee({ kind: "dom" }), domText: `每次出貨 ${nt(shipFee({ kind: "dom" }))}，到店取貨。`, intlText: "每公斤 NT$300，不到 1 公斤算 1 公斤；整批不到 5 公斤，每公斤多 NT$100。",
  eg: [1, 3, 5].map((kg) => ({ kg, n: shipFee({ kind: "intl", kg }) })), foot: sells() ? "會員每月有運費券，出貨時會自動折抵，不用自己選。" : "有運費券的話，出貨時會自動折抵，不用自己選。" });

function openRules() {
  const row = (t) => html`<li class="sb-rule ${t.on ? "is-on" : ""}">
    <span class="sb-rule-n">${t.unit === "件" ? html`<span class="fat">${t.n}<small>件</small></span>` : Yen(t.n, { size: 28 })}</span>
    <span class="col g1 grow"><span class="t-title">${t.name}</span>
      <span class="t-caption t-2">${t.rule}</span></span>
    <span class="sb-rule-r t-caption t-strong">${t.on ? html`<span class="badge badge-pre">你現在</span>` : null}${t.fee}</span></li>`;
  const s = openSheet({
    title: "要買多少才能下單？",
    body: html`<ul class="list">${rulesOf(liveTier()).map(row)}</ul>
      <ol class="sb-notes">${RULE_NOTES.map((t, i) => html`<li>${No(i + 1)}<span>${t}</span></li>`)}</ol>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => { s.close(); nav.push("member"); }}>看會員方案</button>`,
  });
}

function openShip() {
  const h = shipHelp();
  openSheet({
    title: "運費怎麼算？",
    body: html`<p class="t-body">運費不在這張單的金額裡，<b>出貨時才算</b>，因為要等到貨秤重才知道重量。</p>
      <ul class="list">
        <li class="sb-rule"><span class="col g1 grow"><span class="t-title">國內：7-11 賣貨便</span><span class="t-caption t-2">${h.domText}</span></span>${Yen(h.dom, { size: 28 })}</li>
        <li class="sb-rule"><span class="col g1 grow"><span class="t-title">國際：從國外寄到台灣</span><span class="t-caption t-2">${h.intlText}</span></span></li>
      </ul>
      <p class="t-name">國際運費舉例</p>
      <div class="soft-box sb-kg">${h.eg.map((x) => html`<div><span class="t-caption t-strong">${x.kg} 公斤</span>${Yen(x.n, { size: 26 })}</div>`)}</div>
      <p class="t-caption t-2">${h.foot}</p>`,
  });
}

/** 上方提示＋一顆「復原」（內建的提示只有字，這裡多放一顆可以點的按鈕） */
function undoToast(text, undo) {
  const t = toast(text, { icon: "trash", ms: 5200 });
  t.classList.add("sb-toast-act");
  t.append(html`<button class="btn btn-plain" type="button" @click=${() => { undo(); t.remove(); }}>${icon("undo")}復原</button>`);
}

/* ------------------------------------------------------------------ 畫面 */

export default function Cart({ params }) {
  let line = null;        // 現在看哪一張單（批發／代購／女裝）
  let ui = null;          // 畫面上的零件（門檻、分組、每一列…），資料變了只改這些，不整頁重畫
  let shown = false;      // 畫面已經放上去了（之後的變化才用動畫）
  let total = 0;          // 上一次的合計（數字從這裡跳到新的）
  let seen = "";          // 上一次看到的購物車內容（一樣就不用動）

  const host = html`<div></div>`;
  let sumEl, gapEl, goBtn;
  const foot = html`<div class="cta-sum grow"><span class="t-micro sb-gap" ref=${(n) => { gapEl = n; }}></span><span class="fat sb-sum" ref=${(n) => { sumEl = n; }}>${nt(0)}</span></div>
    <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { goBtn = n; }} @click=${go}></button>`;
  const el = Screen({
    root: true, brand: true, title: "購物車", mast: "own", pg: "zone", className: "sb sb-cart", body: host, cta: foot,
    right: html`<button class="icon-btn" type="button" aria-label="要買多少才能下單" @click=${openRules}>${icon("help")}</button>`,
  });
  const bar = el.querySelector(".cta-bar");

  // 訂單狀態也要看：方案訂單確認收款後購物金才能用；下單、取消會改變限購和剩餘數量
  const snapshot = () => { const s = session.get(); return JSON.stringify([s.cart, s.user.tier, s.user.until, s.user.coupons, s.user.credit, s.pools, s.orders.map((o) => o.status)]); };
  const linesNow = () => LINES.filter((l) => cartLines(l.id).length);

  /* ---------- 外框：大標題＋切換三張單；空的時候是空狀態 ---------- */
  function frame() {
    const have = linesNow();
    const want = line || params.line || session.get().line;
    line = (have.find((l) => l.id === want) || have[0])?.id || null;
    // 空的時候把貼底的合計列整個拿掉（畫面上就只剩「去逛逛」一顆主要按鈕）
    if (line && !bar.isConnected) el.append(bar);
    if (!line) bar.remove();
    el.classList.toggle("has-cta", !!line);
    wearZone(el, line || session.get().line, "cart");
    if (!line) { ui = { have: "" }; total = 0; mount(host, Empty()); return; }
    const content = html`<div></div>`, heroHost = html`<div></div>`;
    const sw = have.length > 1 ? html`<div class="seg sb-switch cart-lines" role="group" aria-label="選擇要看哪一張單" style=${`--n:${have.length}`}>
      <i class="seg-thumb"></i>
      ${have.map((l) => html`<button type="button" data-line=${l.id} @click=${() => { if (l.id !== line) { line = l.id; open(); } }}>${l.name}<b class="sb-seg-n num"></b></button>`)}
    </div>` : null;
    ui = { have: have.map((l) => l.id).join(), content, heroHost, sw, ids: have.map((l) => l.id) };
    mount(host, html`<section class="section pg-zone sb-top">
        <div class="col g1"><h1 class="t-display fx-print" data-title>購物車</h1>
          <p class="t-name t-2 sb-sub">${have.length > 1 ? "批發、代購、女裝分開結帳，一次結一張單。" : `${lineOf(line).name}・這些會一起結帳。`}</p></div>
        ${Unseen()}
        ${sw}
        ${heroHost}
      </section>
      ${content}`);
    open();
  }

  /* ---------- 打開其中一張單 ---------- */
  function open() {
    wearZone(el, line, "cart");      // 哪一區的單就用哪一區的紙
    Object.assign(ui, { hero: Hero(), list: html`<div class="sb-groups"></div>`, side: html`<div></div>`, more: html`<div class="section sb-more"></div>`, groups: new Map(), rows: new Map(), key: "" });
    mount(ui.heroHost, ui.hero.el);
    mount(ui.content, html`<section class="section part fx-rise" style="--i:2" aria-label="訂購單">
        <header class="section-head"><h2 class="t-h1">訂購單</h2><span class="t-caption t-2" ref=${(n) => { ui.count = n; }}></span></header>
        ${ui.list}${ui.side}
      </section>
      ${ui.more}`);
    patch(true);
    if (shown) { reveal(ui.heroHost); reveal(ui.content); }
  }

  /* ---------- 把最新的資料寫到畫面上（first＝剛畫出來，不用動畫） ---------- */
  function patch(first = false) {
    const check = checkCart(line), vm = ruleOf(line, check);
    if (ui.sw) {
      ui.sw.style.setProperty("--i", String(ui.ids.indexOf(line)));
      for (const b of ui.sw.querySelectorAll("button")) {
        const on = b.dataset.line === line;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", String(on));
        b.lastElementChild.textContent = String(cartLines(b.dataset.line).length);
      }
    }
    ui.hero.set(vm, first);
    layout(check, first);
    ui.count.textContent = `${check.groups.reduce((n, g) => n + g.lines.length, 0)} 樣${check.qty ? `・${check.qty} 件` : ""}`;
    mount(ui.side, Summary(check));
    mount(ui.more, Upsell(check));
    gapEl.replaceChildren(check.ok ? "合計・不含運費" : html`${icon("alert", "ic-xs")}${vm.why || check.issues[0]?.text || ""}`);
    gapEl.classList.toggle("t-need", !check.ok);
    gapEl.classList.toggle("t-2", check.ok);
    if (shown) { countUp(sumEl, check.total, { from: total, fmt: nt, ms: 420 }); if (check.total !== total) bump(sumEl); } else sumEl.textContent = nt(check.total);
    total = check.total;
    const more = moreOf(line, vm);
    goBtn.replaceChildren(more ? more.label : "去結帳", icon("arrow-r"));
    if (!first && check.ok && !ui.ok) glint(goBtn);
    ui.ok = check.ok;
  }

  /* ---------- 分組與每一列：有增減才重排，其他只改數字 ---------- */
  function layout(check, first) {
    const order = [...check.groups].sort((a, b) => KIND[a.kind] - KIND[b.kind]);
    const key = order.map((g) => `${g.id}:${g.lines.map((l) => l.key).join("+")}`).join("|");
    const place = () => {
      for (const g of order) {
        if (!ui.groups.has(g.id)) { const G = Group(g); ui.groups.set(g.id, G); if (!first) { G.el.classList.add("fx-rise"); reveal(G.el); } }
        for (const l of g.lines) if (!ui.rows.has(l.key)) ui.rows.set(l.key, l.plan ? PlanRow(l) : Row(l));
        ui.groups.get(g.id).body.replaceChildren(...g.lines.map((l) => ui.rows.get(l.key).el));
      }
      const groups = new Set(order.map((g) => g.id)), rows = new Set(order.flatMap((g) => g.lines.map((l) => l.key)));
      for (const id of [...ui.groups.keys()]) if (!groups.has(id)) ui.groups.delete(id);
      for (const k of [...ui.rows.keys()]) if (!rows.has(k)) ui.rows.delete(k);
      ui.list.replaceChildren(...order.map((g) => ui.groups.get(g.id).el));
    };
    if (key !== ui.key) { ui.key = key; if (first) place(); else flip([...ui.list.children, ui.side, ui.more], place); }
    for (const g of order) {
      ui.groups.get(g.id).set(g, first);
      for (const l of g.lines) ui.rows.get(l.key).set(l, check.issues);
    }
  }

  /* ---------- 門檻：現在幾件＋一件一格的進度（或一條進度條） ---------- */
  function Hero() {
    let was = null, big, unit, head, sub, tag, gauge, stampAt, lit = 0;
    const el = html`<section class="sb-hero fx-rise" style="--i:1">
      <div class="sb-hero-h"><span class="row wrap g2" ref=${(n) => { tag = n; }}></span>
        <button class="btn btn-plain sb-hero-help" type="button" @click=${openRules}>怎麼算</button></div>
      <div class="sb-hero-main">
        <p class="sb-have"><b class="fat" ref=${(n) => { big = n; }}></b><span class="sb-need" ref=${(n) => { unit = n; }}></span></p>
        <div class="sb-hero-r"><h2 class="t-h1 sb-hero-t" aria-live="polite" ref=${(n) => { head = n; }}></h2><span ref=${(n) => { stampAt = n; }}></span></div>
      </div>
      <div class="sb-gauge" ref=${(n) => { gauge = n; }}></div>
      <div class="sb-hero-f"><p class="t-caption grow" ref=${(n) => { sub = n; }}></p></div>
    </section>`;

    /** 一件一格：到第幾格就是第幾件；剛加進來的那幾格會依序彈一下 */
    function cells(vm, first) {
      let card = gauge.querySelector(".cells");
      if (!card || card.children.length !== vm.need) {
        lit = 0;
        card = html`<div class="cells sb-cells" role="progressbar" aria-valuemin="0" aria-valuemax=${vm.need} aria-label="離下單門檻多遠">${Array.from({ length: vm.need }, () => html`<i></i>`)}</div>`;
        mount(gauge, card);
      }
      const on = Math.min(vm.need, vm.have);
      card.setAttribute("aria-valuenow", String(on));
      [...card.children].forEach((c, i) => {
        const fresh = !first && i >= lit && i < on;
        c.classList.toggle("is-on", i < on);
        if (fresh) c.style.setProperty("--i", String(i - lit));
        c.classList.toggle("fx-pop", fresh);
      });
      lit = on;
    }

    function set(vm, first) {
      if (vm.flat) tag.replaceChildren(html`<span class="tag">不分會員</span>`);          // 代購：會員等級不影響價格和門檻，不掛等級
      else tag.replaceChildren(TierTag(vm.tier), vm.tier !== liveTier() ? html`<span class="t-micro">車裡有這個方案，這張單先用它算</span>` : "");
      el.className = `sb-hero is-${vm.mode} ${vm.met && vm.ok ? "is-ok" : ""} ${el.classList.contains("fx-rise") ? "fx-rise" : ""}`;
      if (vm.mode === "free") { mount(gauge, null); stampAt.replaceChildren(); big.textContent = ""; unit.textContent = ""; }
      else {
        const fmt = vm.mode === "amount" ? num : (n) => String(Math.round(n));
        const from = !first && was && was.mode === vm.mode ? was.have : 0;
        if (shown) { countUp(big, vm.have, { from, fmt, ms: first ? 700 : 420 }); if (!first && from !== vm.have) bump(big); } else big.textContent = fmt(vm.have);
        unit.replaceChildren(vm.mode === "amount" ? `／${nt(vm.need)}` : `／${vm.need} ${vm.unit}`);
        if (vm.cells) cells(vm, first);
        else {
          if (!gauge.querySelector(".progress")) mount(gauge, html`<span class="progress progress-lg" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="離下單門檻多遠" data-v="0"><i></i></span>`);
          const barEl = gauge.firstElementChild;
          barEl.setAttribute("aria-valuenow", String(vm.pct));
          setV(barEl, vm.pct, shown && !first);
        }
        // 剛達標：把「可以下單」的章蓋下去；掉到門檻以下就拿掉
        if (vm.met && vm.ok && !stampAt.firstChild) mount(stampAt, Stamp("可以下單", { slam: true, ink: true, tilt: -5 }));
        if (!(vm.met && vm.ok)) stampAt.replaceChildren();
      }
      if (head.textContent !== vm.head) { head.textContent = vm.head; if (was) bump(head); }
      sub.textContent = stick(vm.sub);
      was = vm;
    }
    /** 畫面放上去之後：數字從 0 跳上來 */
    const start = () => { if (was && was.mode !== "free") countUp(big, was.have, { fmt: was.mode === "amount" ? num : (n) => String(Math.round(n)) }); };
    return { el, set, start };
  }

  /* ---------- 一個分組（湊單組／不用湊單／跳樓大拍賣／女裝／代購／會員方案） ---------- */
  function Group(g) {
    let pctEl, barEl, textEl, body;
    const v0 = groupOf(g), clr = g.kind === "clr";
    const head = v0.num == null ? html`<div class="sb-gh"><h3 class="t-title">${v0.title}</h3><p class="t-caption t-2">${stick(v0.text)}</p></div>` : html`<div class="sb-gh">
        <div class="sb-gh-t">${PoolName(v0.title)}<b class="fat" ref=${(n) => { pctEl = n; }}></b></div>
        <span class="progress" role="progressbar" aria-valuemin="0" aria-valuemax=${clr ? CLR_MIN : 100} aria-label=${clr ? `跳樓大拍賣滿 ${CLR_MIN} 件的進度` : `${g.label} 湊單進度`} data-v="0" ref=${(n) => { barEl = n; }}><i></i></span>
        <p class="t-caption t-2" ref=${(n) => { textEl = n; }}></p>
      </div>`;
    const card = html`<article class="sb-group" data-group=${g.id}>${head}<ul class="sb-lines" ref=${(n) => { body = n; }}></ul></article>`;
    function set(now, first) {
      const live = shown && !first, v = groupOf(now);
      if (v.num == null) return;
      if (pctEl.textContent !== v.num) { pctEl.textContent = v.num; if (live) bump(pctEl); }
      if (!clr) barEl.className = `progress ${v.full ? "is-ok" : "is-live"}`;
      barEl.setAttribute("aria-valuenow", String(clr ? Math.min(CLR_MIN, now.qty) : v.pct));
      setV(barEl, clr ? v.pct : Math.max(4, v.pct), live);
      textEl.textContent = stick(v.text);
    }
    return { el: card, get body() { return body; }, set };
  }

  /** 拿掉一列：先收起來，再真的從購物車拿掉；上面跳出「復原」 */
  function drop(l, rowEl) {
    const name = l.plan ? l.plan.name : l.item.name;
    const undo = () => (l.plan ? joinPlan(l.plan.id) : cartSet(l.id, l.qty, { small: l.small, variant: l.variant, mode: l.mode }));
    const done = () => { if (l.plan) leavePlan(l.plan.id); else cartRemove(l.id, { small: l.small, variant: l.variant }); undoToast(dropSay(name), undo); };
    const box = rowEl.parentElement.children.length === 1 ? rowEl.closest(".sb-group") : rowEl;   // 這組只剩它，就整組一起收
    if (reduced()) return done();
    box.style.height = `${box.offsetHeight}px`;
    void box.offsetHeight;
    box.classList.add("is-leaving");
    let once = false;
    const end = () => { if (!once) { once = true; done(); } };
    box.addEventListener("transitionend", (e) => { if (e.propertyName === "height") end(); });
    setTimeout(end, 500);
  }

  /* ---------- 一列商品 ---------- */
  function Row(l0) {
    let cur = l0, img, sub = null, subEl, metaEl, issueEl, step;
    const it = l0.item, opts = { small: l0.small, variant: l0.variant, mode: l0.mode };
    // 代購最多可以放幾個：每人限購扣掉以前買過的、車裡的其他款（跟下單檢查用同一個數字）；其他商品不限
    const capNow = () => (it.line === "daigou" ? dgRoom(it, l0.variant) : Infinity);
    const openIt = () => openItem(it, img);
    const dead = it.deadline || it.dg?.closeAt;
    const row = html`<li class="sb-line" data-key=${l0.key}>
      <button class="pcard-img sb-pic" type="button" @click=${openIt}>${Shot(it, { ref: (n) => { img = n; } })}<span class="sr-only">看 ${it.name}</span></button>
      <div class="sb-line-main">
        <p class="sb-line-n clamp-2">${neat(it.name)}</p>
        <p class="t-caption t-2 clamp-2" ref=${(n) => { metaEl = n; }}></p>
        ${dead ? html`<p class="t-caption t-strong">${Countdown(dead, { prefix: "結單倒數 " })}</p>` : null}
      </div>
      <button class="icon-btn is-plain sb-line-x" type="button" aria-label=${`拿掉 ${it.name}`} @click=${() => drop(cur, row)}>${icon("trash", "ic-sm")}</button>
      <div class="sb-line-buy">
        ${(step = QtyStepper({ item: it, small: l0.small, value: l0.qty, min: it.line === "jp" ? unitOf(it, { small: l0.small }) : 1, max: capNow(), onChange: (n) => cartSet(l0.id, n, opts) }))}
        <span class="sb-line-sub" ref=${(n) => { subEl = n; }}></span>
      </div>
      <p class="notice notice-need sb-line-issue" role="alert" hidden ref=${(n) => { issueEl = n; }}></p>
    </li>`;
    function set(l, issues) {
      cur = l;
      step.setMax(capNow());
      step.setValue(l.qty);
      metaEl.textContent = stick(metaOf(l));
      if (sub !== l.sub) { subEl.replaceChildren(Yen(l.sub)); if (sub != null) bump(subEl); sub = l.sub; }
      const p = problemOf(l, issues);
      issueEl.hidden = !p;
      if (p) issueEl.replaceChildren(icon("alert"), html`<span>${stick(p)}</span>`);
      row.classList.toggle("has-issue", !!p);
    }
    return { el: row, set };
  }

  /* ---------- 會員方案：自己一種樣子（不是商品，沒有數量） ---------- */
  function PlanRow(l) {
    const p = l.plan, vip = p.id === "vip";
    const row = html`<li class="sb-plan ${vip ? "is-vip" : ""}" data-key=${l.key}>
      <span class="mono sb-plan-ico">${p.kind === "tier" ? "會" : "素"}</span>
      <div class="col g1 grow">
        <span class="t-name">${p.name}</span>
        <span class="t-caption t-2 clamp-3">${p.text}</span>
        <span class="row base g1">${html`<b class="fat">${nt(p.price)}</b>`}<span class="t-caption">${p.per ? `／${p.per}` : `・${p.days} 天`}</span></span>
      </div>
      <button class="icon-btn is-plain sb-line-x" type="button" aria-label=${`拿掉 ${p.name}`} @click=${() => drop(l, row)}>${icon("trash", "ic-sm")}</button>
    </li>`;
    return { el: row, set() {} };
  }

  /* ---------- 升級 VIP 可以省多少（用這一車實際算） ---------- */
  function Upsell(check) {
    const up = upsellOf(line, check);
    if (!up) return null;
    return html`<button class="ticket pg-lemon sb-upsell fx-rise" type="button" @click=${() => nav.push("member")}>
      <span class="col g3">
        <span class="t-title">升級 VIP，這一車少付</span>
        ${Yen(up.save, { size: 36 })}
        <span class="t-caption t-2">${up.text}</span>
      </span>
      <span class="stub"><b class="t-name">看方案</b>${icon("arrow-r", "ic-sm")}</span>
    </button>`;
  }

  /* ---------- 小計、運費怎麼算、可以用的券 ---------- */
  function Summary(check) {
    const plans = check.total - check.goods, say = perksOf(line, check);
    return html`<section class="sb-foot" aria-label="這張單的金額">
      <div class="sb-kvs">
        ${check.qty ? html`<div class="kv"><span>商品 ${check.qty} 件</span><span>${nt(check.goods)}</span></div>` : null}
        ${plans ? html`<div class="kv"><span>會員方案</span><span>${nt(plans)}</span></div>` : null}
        <button class="kv sb-kv-btn" type="button" @click=${openShip}><span class="row g1">運費${icon("help", "ic-xs")}</span><span>出貨時才算</span></button>
      </div>
      <p class="t-caption t-2">${say.ship}</p>
      <div class="sb-total"><span class="t-title">合計<small>不含運費</small></span>${Yen(check.total, { size: 38 })}</div>
      ${say.coupon ? html`<ul class="sb-perks t-caption t-2"><li>${say.coupon}</li><li>${say.credit}</li></ul>` : null}
    </section>`;
  }

  /** 女裝或代購的商品這次沒有載入成功：車裡的先看不到，說清楚東西還在 */
  const Unseen = () => (cartUnseen() ? html`<p class="notice notice-need" role="status">${icon("info")}<span>有 ${cartUnseen()} 樣商品沒有載入成功，先看不到。東西都還在，等一下會自己再試。</span></p>` : null);

  /* ---------- 空的購物車 ---------- */
  function Empty() {
    const hot = hotItems(session.get().line, 4).slice(0, 4);
    return html`<section class="section pg-zone sb-top sb-none">
        <h1 class="sb-huge fx-print" data-title>購物車還是空的</h1>
        <p class="t-body">看到喜歡的按「加入」，就會出現在這裡。批發、代購、女裝會分成各自的一張單。</p>
        ${Unseen()}
        <div class="row g4"><button class="btn btn-primary btn-lg" type="button" @click=${() => nav.tab("browse")}>去逛逛</button>
          <button class="btn btn-plain" type="button" @click=${() => nav.push("orders")}>看我的訂單</button></div>
      </section>
      ${hot.length ? html`<section class="section part">${SectionHead("大家最近在買", { sub: "點進去看一次要買幾個" })}${Grid(hot)}</section>` : null}`;
  }

  /* ---------- 最下面那顆：到門檻是「去結帳」，還沒到是「再挑幾件」；別的地方要改的，說清楚為什麼、帶過去看 ---------- */
  function go() {
    const check = checkCart(line), vm = ruleOf(line, check), more = moreOf(line, vm);
    if (check.ok) { nav.push("checkout", { line }); return; }
    if (more) { if (more.id) nav.push("wproduct", { id: more.id }); else nav.tab("browse", more.clr ? { clr: true } : {}); return; }
    shake(goBtn);
    toast(vm.why || check.issues[0]?.text || "這張單還不能送出", { icon: "alert", ms: 3200 });
    const todo = vm.todos[0];
    const target = todo?.group ? ui.groups.get(todo.group)?.el : [...ui.rows.values()].find((r) => r.el.classList.contains("has-issue"))?.el;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
    shake(target);
  }

  seen = snapshot();
  frame();
  el.onShow = () => { shown = true; if (!line) wearZone(el, session.get().line, "cart"); reveal(el); ui.hero?.start(); countUp(sumEl, total, { fmt: nt }); };
  el.onDestroy = session.subscribe(() => {
    const now = snapshot();
    if (now === seen) return;
    seen = now;
    if (linesNow().map((l) => l.id).join() !== ui.have) frame(); else if (line) patch();          // 空的時候沒有東西要改
  });
  return el;
}
