// 客人版 — 會員方案
// 讓第一次來的人十秒看懂：三種身分差在「每月多少錢、最少要買多少、價格、運費券、購物金」。
// 下面有一個小計算機：每月大概買幾件 → VIP 可以省多少、要買多少才回本（照實說）。
// 方案是「放進購物車的品項」：選好按加入，跟商品一起結帳。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { bump, shake, glint, flyTo, countUp } from "../core/motion.js";
import { session, cartLines, cartCount, joinPlan, canJoinPlan, planInCart, liveTier } from "../data/session.js";
import { TIERS, NON_MIN, GEN_MIN_QTY, VIP_CREDIT, getPlan, vipSave } from "../data/rules.js";
import { listItems } from "../data/catalog.js";
import { reveal } from "./order.js";

/** VIP 每件實際省多少：用現在架上的批發商品算（跳樓大拍賣大家同價，不算） */
function saveRange() {
  const xs = listItems({ line: "jp" }).filter((it) => !it.clr).map((it) => vipSave(it)).filter((n) => n > 0);
  if (!xs.length) return { min: 10, max: 30, avg: 20 };
  return { min: Math.min(...xs), max: Math.max(...xs), avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) };
}

export default function Member() {
  const own = liveTier();                                          // 你現在的身分（會員過期就是非會員）
  const range = saveRange();
  const even = Math.ceil(TIERS.vip.fee / range.avg);              // 每月買幾件，VIP 的價差剛好等於月費
  const cart = cartLines().filter((l) => l.item && l.item.line !== "daigou");
  const cartQty = cart.reduce((n, l) => n + l.qty, 0);
  const cartSave = cart.reduce((n, l) => n + vipSave(l.item, { small: l.small }) * l.qty, 0);

  let tier = own === "vip" ? "vip" : planInCart("gen") ? "gen" : "vip";            // 選了哪個等級（可以不選）
  let pack = planInCart("pack-week") ? "pack-week" : planInCart("pack-month") ? "pack-month" : null;
  let table, tierBox, tierNote, packBox, packNote, sumLabel, sumEl, btn, bagBtn, shown = 0;

  /* ---------- 三種身分的比較表 ---------- */
  const COLS = ["none", "gen", "vip"];
  const no = () => html`<span class="t-2">沒有</span>`;
  const ROWS = [
    ["每月", () => "免費", () => nt(TIERS.gen.fee), () => nt(TIERS.vip.fee)],
    ["最少買", () => html`${nt(NON_MIN)}<small>整張單要滿</small>`, () => html`${GEN_MIN_QTY} 件<small>可以混搭</small>`, () => html`1 件<small>沒有門檻</small>`],
    ["價格", () => "一般價", () => "一般價", () => html`VIP 價<small>每件省 ${nt(range.min)}–${range.max}</small>`],
    ["運費券", no, () => html`國內 ${TIERS.gen.coupons.dom} 張<small>每月</small>`, () => html`國內 ${TIERS.vip.coupons.dom} 張<small>＋國際 ${TIERS.vip.coupons.intl} 張</small>`],
    ["購物金", no, no, () => html`${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}<small>${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}</small>`],
    ["素材包", () => "另外買", () => "另外買", () => "免費"],
  ];
  const cmp = html`<div class="card sb-cmp-wrap"><table class="sb-cmp" ref=${(n) => { table = n; }}>
    <caption class="sr-only">非會員、一般會員、VIP 的比較</caption>
    <thead><tr><td></td>${COLS.map((id) => html`<th scope="col" data-c=${id}><span class="col g1"><span class="t-name">${TIERS[id].name}</span>
      ${id === own ? html`<span class="badge badge-action">你現在</span>` : id === "vip" ? html`<span class="badge badge-vip">${icon("crown")}全部都有</span>` : html`<span class="badge badge-mute">${id === "none" ? "不用錢" : "入門"}</span>`}</span></th>`)}</tr></thead>
    <tbody>${ROWS.map(([label, ...cells]) => html`<tr><th scope="row" class="t-micro t-2">${label}</th>${cells.map((c, i) => html`<td data-c=${COLS[i]}>${c()}</td>`)}</tr>`)}</tbody>
  </table></div>`;

  /* ---------- 小計算機 ---------- */
  let nEl, saveEl, barEl, sayEl;
  function calc(n, animate) {
    const save = n * range.avg, fee = TIERS.vip.fee;
    nEl.textContent = `${n} 件`;
    if (animate) countUp(saveEl, save, { from: Number(saveEl.dataset.n || 0), fmt: nt, ms: 300 }); else saveEl.textContent = nt(save);
    saveEl.dataset.n = String(save);
    barEl.dataset.v = String(Math.min(100, (save / fee) * 100));
    if (animate) barEl.style.setProperty("--v", barEl.dataset.v);
    barEl.classList.toggle("is-ok", save >= fee);
    sayEl.replaceChildren(save >= fee
      ? html`光是價差就比月費多 <b class="num t-ok">${nt(save - fee)}</b>，VIP 划算。`
      : html`價差還比月費少 <b class="num">${nt(fee - save)}</b>。每月買滿約 <b class="num">${even} 件</b>，價差才會打平月費。`);
  }
  const calcBox = html`<section class="card card-pad col g4 fs3-price">
    <div class="row between g3"><h2 class="t-title row g2">${icon("calc")}幫你算</h2><span class="t-micro t-2">每件平均省 ${nt(range.avg)}</span></div>
    <div class="field">
      <label for="mb-n">你每個月大概買幾件？</label>
      <div class="row g4"><input class="sb-range grow" id="mb-n" type="range" min="0" max="200" step="5" value="60" @input=${(e) => calc(Number(e.currentTarget.value), true)} />
        <output class="t-heading num sb-range-out" for="mb-n" ref=${(n) => { nEl = n; }}></output></div>
    </div>
    <div class="col g2">
      <div class="row between g3"><span class="t-caption">VIP 一個月省下的價差</span><span class="t-price" ref=${(n) => { saveEl = n; }}></span></div>
      <span class="progress progress-lg" role="img" aria-label="省下的價差跟月費比" data-v="0" ref=${(n) => { barEl = n; }}><i></i></span>
      <div class="row between g3 t-micro t-2"><span>NT$0</span><span>月費 ${nt(TIERS.vip.fee)}</span></div>
    </div>
    <p class="t-caption" aria-live="polite" ref=${(n) => { sayEl = n; }}></p>
    ${cartSave ? html`<div class="notice notice-action">${icon("bag")}<span>用你現在的購物車算：這 ${cartQty} 件用 VIP 價少付 <b class="num">${nt(cartSave)}</b>。</span></div>` : null}
    <p class="t-micro t-2">老實說：買得不多的話，VIP 值不值得要看另外三樣：沒有門檻、每月運費券、購物金 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}。只想降低門檻，一般會員每月 ${nt(TIERS.gen.fee)} 就夠。</p>
  </section>`;

  /* ---------- 選方案 ---------- */
  const choice = (id, kind, title, text, tag) => { const p = getPlan(id); return html`<button class="choice" type="button" role="checkbox" data-p=${id} @click=${() => pick(kind, id)}>
    <span class="row between g2"><span class="t-name">${title}</span>${tag}</span>
    <span class="t-title num">${nt(p.price)}<span class="t-micro t-2">${p.per ? `／${p.per}` : `・${p.days} 天`}</span></span>
    <span class="t-micro t-2">${text}</span></button>`; };
  const inCart = (id) => (planInCart(id) ? html`<span class="badge badge-now">${icon("check")}已在購物車</span>` : null);
  const tierChoices = html`<div class="choices" role="group" aria-label="會員等級" ref=${(n) => { tierBox = n; }}>
    ${choice("vip", "tier", own === "vip" ? "VIP・續約一個月" : "VIP", "VIP 價、沒有門檻、運費券國內＋國際各 10 張、購物金、素材包免費。", inCart("vip"))}
    ${choice("gen", "tier", own === "gen" ? "一般會員・續約一個月" : "一般會員", `混搭滿 ${GEN_MIN_QTY} 件就能下單（不看金額），每月 5 張國內運費券。`, inCart("gen"))}
  </div>`;
  const packChoices = html`<div class="choices choices-2" role="group" aria-label="開團素材包" ref=${(n) => { packBox = n; }}>
    ${choice("pack-week", "pack", "單週", "這週新品的宣傳圖，加上三個平台的開團文案。", inCart("pack-week"))}
    ${choice("pack-month", "pack", "包月", "連續四週都有，比一週一週買便宜。", inCart("pack-month"))}
  </div>`;

  function pick(kind, id) {
    if (kind === "tier") tier = tier === id ? null : id; else pack = pack === id ? null : id;
    paint(true);
  }
  const packFree = () => tier === "vip" || own === "vip" || planInCart("vip");     // VIP 已經包含素材包（選了、已經是、或車裡有 VIP 方案）
  const chosen = () => [tier, packFree() ? null : pack].filter(Boolean);

  const TIER_NOTE = "方案會放進批發的購物車，跟商品一起結帳。送出訂單就先升級，那張單直接用新的身分算；3 天內沒付款會恢復原本的身分。";
  function paint(animate) {
    // 比現在還有效的等級低的方案不能選（VIP 還沒到期不能換成一般會員），原因寫在下面那行小字
    const blocked = [...tierBox.children].map((b) => ({ b, can: canJoinPlan(b.dataset.p) })).filter((x) => !x.can.ok);
    for (const b of tierBox.children) { const off = blocked.some((x) => x.b === b), on = !off && b.dataset.p === tier; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-disabled", off); b.disabled = off; }
    tierNote.textContent = blocked.length ? `${blocked[0].can.why}。${TIER_NOTE}` : TIER_NOTE;
    const free = packFree();
    for (const b of packBox.children) { const on = !free && b.dataset.p === pack; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-disabled", free); b.disabled = free; }
    packNote.textContent = free ? "VIP 已經包含素材包，不用另外買。" : "給要在 FB、IG、Threads 開團的人：圖和文案都幫你準備好。付款確認後開通。";
    for (const c of table.querySelectorAll("[data-c]")) c.classList.toggle("is-on", c.dataset.c === (tier || own));
    const ids = chosen(), total = ids.reduce((n, id) => n + getPlan(id).price, 0);
    const todo = ids.filter((id) => !planInCart(id));
    sumLabel.textContent = !ids.length ? "還沒選方案" : ids.map((id) => (getPlan(id).kind === "pack" ? "素材包" : getPlan(id).name)).join("＋");
    if (animate) { countUp(sumEl, total, { from: shown, fmt: nt, ms: 300 }); if (total !== shown) bump(sumEl); } else sumEl.textContent = nt(total);
    shown = total;
    btn.replaceChildren(...(ids.length && !todo.length ? ["去購物車結帳", icon("arrow-r")] : [icon("bag"), "加入購物車"]));
    const inBag = cartCount();
    bagBtn.querySelector(".count").textContent = String(inBag);
    bagBtn.querySelector(".count").hidden = !inBag;
    bagBtn.setAttribute("aria-label", inBag ? `購物車，裡面有 ${inBag} 樣` : "購物車");
  }

  async function add(e) {
    const ids = chosen(), todo = ids.filter((id) => !planInCart(id));
    if (!ids.length) { shake(btn); toast("先選一個方案", { icon: "alert" }); tierBox.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (!todo.length) { nav.tab("cart", { line: "jp" }); return; }
    const from = (todo.includes(tier) ? tierBox : packBox).querySelector(".choice.is-on") || e.currentTarget;
    const hadPack = planInCart("pack-week") || planInCart("pack-month");
    const no = todo.map((id) => joinPlan(id)).find((r) => !r.ok);          // 不能買的方案不會放進購物車，把原因說出來
    if (no) { shake(btn); toast(no.why, { icon: "alert", ms: 3200 }); paint(true); mountTags(); return; }
    flyTo(from, bagBtn);
    glint(btn);
    const dropped = todo.includes("vip") && hadPack;                       // VIP 已經包含素材包：車裡的素材包自動拿掉
    if (dropped) pack = null;
    toast(dropped ? "「VIP」已加入購物車；VIP 已經包含素材包，車裡的素材包拿掉了" : todo.length > 1 ? "兩個方案都加進購物車了" : `「${getPlan(todo[0]).name}」已加入購物車`, { icon: "check", ms: dropped ? 3600 : undefined });
    paint(true);
    mountTags();
    bump(bagBtn.querySelector(".count"));
  }
  /** 「已在購物車」的小標籤跟著購物車更新 */
  function mountTags() {
    for (const b of [...tierBox.children, ...packBox.children]) {
      const slot = b.firstElementChild;
      while (slot.children.length > 1) slot.lastElementChild.remove();
      const tag = inCart(b.dataset.p);
      if (tag) slot.append(tag);
    }
  }

  const el = Screen({
    title: "會員方案", back: true, className: "sb sb-member",
    right: html`<button class="icon-btn" type="button" aria-label="購物車" ref=${(n) => { bagBtn = n; }} @click=${() => nav.tab("cart", { line: "jp" })}>${icon("bag")}<b class="count" hidden></b></button>`,
    cta: html`<div class="cta-sum grow"><span class="t-micro t-2 clamp-1" ref=${(n) => { sumLabel = n; }}></span><span class="t-price" ref=${(n) => { sumEl = n; }}></span></div>
      <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { btn = n; }} @click=${add}></button>`,
    body: html`
      <header class="section sb-title fx-rise">
        <p class="t-over">你現在是${TIERS[own].name}</p>
        <h1 class="t-display">差在<span class="t-grad">最少要買多少</span></h1>
        <p class="t-body t-2">三種身分買的是同樣的商品。會員每月付一點錢，換來比較低的門檻、運費券；VIP 連價格都比較便宜。</p>
      </header>
      <div class="section fx-rise" style="--i:1">${cmp}</div>
      <div class="section fx-rise" style="--i:2">${calcBox}</div>
      <div class="section fx-rise" style="--i:3">
        <div class="section-head"><h2 class="t-heading">選一個方案</h2><span class="t-caption t-2">一次一個月，不會自動扣款</span></div>
        ${tierChoices}
        <p class="t-micro t-2" ref=${(n) => { tierNote = n; }}></p>
      </div>
      <div class="section fx-rise" style="--i:4">
        <div class="section-head"><h2 class="t-heading">開團素材包</h2><span class="badge badge-vip">${icon("crown")}VIP 免費</span></div>
        <p class="t-caption t-2" ref=${(n) => { packNote = n; }}></p>
        ${packChoices}
      </div>`,
  });
  calc(60, false);
  paint(false);
  el.onShow = () => reveal(el);
  return el;
}
