// 客人版 — 會員方案
// 最上面說你現在是什麼身分；下面是三種身分的對照表，現在選的那一欄鋪淡黃。
// 再來是小計算機：每個月買幾件、VIP 省多少，要買多少才回本照實說。
// 然後是兩張票券（VIP、一般會員），撕下來那截打勾就是選了；最後是開團素材包。
// 方案是「放進購物車的品項」：選好按加入，跟商品一起結帳。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { bump, shake, glint, flyTo, countUp } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { cartLines, cartCount, joinPlan, canJoinPlan, planInCart, liveTier } from "../data/session.js";
import { TIERS, NON_MIN, GEN_MIN_QTY, VIP_CREDIT, getPlan, vipSave } from "../data/rules.js";
import { listItems } from "../data/catalog.js";
import { reveal } from "./order.js";

/** VIP 每件實際省多少：用現在架上的商品算（跳樓大拍賣大家同價、還沒標價的不算）。IP 批發和女裝差很多，分開算；女裝還沒有標價的就是 null */
export function saveRange(line = "jp") {
  const xs = listItems({ line }).filter((it) => !it.clr && !it.quote).map((it) => vipSave(it)).filter((n) => n > 0).sort((a, b) => a - b);
  if (!xs.length) return line === "jp" ? { min: 10, max: 30, avg: 20 } : null;
  const at = (p) => xs[Math.round((xs.length - 1) * p)], many = xs.length > 1000;      // 商品很多的時候，頭尾各 5% 不算（少數很貴的會把範圍拉歪）
  return { min: at(many ? 0.05 : 0), max: at(many ? 0.95 : 1), avg: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) };
}

/** 每個月買 n 件的話：VIP 省多少（save）、夠不夠付月費（pct、say）；avg＝平均一件省多少 */
export function calcOf(n, avg) {
  const save = n * avg, fee = TIERS.vip.fee, even = Math.ceil(fee / avg);              // even：每月買幾件，VIP 的價差剛好等於月費
  return { save, pct: Math.min(100, (save / fee) * 100), say: save >= fee ? ["光是價差就比月費多 ", nt(save - fee), "，VIP 划算。"] : ["價差還比月費少 ", nt(fee - save), "。每月買滿約 ", `${even} 件`, "，價差才會打平月費。"] };
}
export const avgSay = (range) => `IP 批發平均每件省 ${nt(range.avg)}`;
/** 三種身分的對照表：[這一列叫什麼, 非會員, 一般會員, VIP]；每一格 { n 金額｜big 大數字＋unit｜text 一句話, sub 下面那行小字, no 沒有 } */
export function compareRows(range = saveRange(), women = saveRange("women")) {
  const no = { text: "沒有", no: true }, { gen, vip } = TIERS;
  const cost = (name, r) => [name, { text: "一般價" }, { text: "一般價" }, { text: "VIP 價", sub: "每件省", range: r.min === r.max ? nt(r.min) : `${nt(r.min)}–${r.max}` }];
  return [
    ["每月", { text: "免費", strong: true }, { n: gen.fee }, { n: vip.fee }],
    ["最少買", { n: NON_MIN, sub: "整張單" }, { big: GEN_MIN_QTY, unit: "件", sub: "可以混搭" }, { text: "不用湊", strong: true, sub: "每款照最少數量" }],
    cost("IP 批發", range), ...(women ? [cost("女裝", women)] : []),
    ["運費券", no, { text: `國內 ${gen.coupons.dom} 張`, sub: "每月" }, { text: `國內 ${vip.coupons.dom} 張`, sub: `＋國際 ${vip.coupons.intl} 張` }],
    ["購物金", no, no, { text: nt(VIP_CREDIT.n * VIP_CREDIT.amt), sub: `${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}` }],
    ["素材包", { text: "另外買" }, { text: "另外買" }, { text: "免費" }],
    ["開商城", no, no, { text: "可以開", sub: "商品有連結" }],
  ];
}
export const compareSub = (id, own) => (id === own ? "你現在" : id === "vip" ? "全部都有" : id === "none" ? "不用錢" : "入門");
export const MEMBER_SAY = {
  lead: "三種身分買的是同樣的商品，差在最少要買多少、有沒有運費券；VIP 的批發價還比較便宜。",
  only: "會員價只有批發（IP、女裝）有。代購價格大家一樣，不分會員。",
  honest: `老實說：買得不多的話，VIP 值不值得要看另外三樣：不用湊總件數、每月運費券、購物金 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}（${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}，單筆滿 ${nt(VIP_CREDIT.min)} 用一張，${VIP_CREDIT.days} 天內用完）。只想降低門檻，一般會員每月 ${nt(TIERS.gen.fee)} 就夠。`,
  tier: "方案會放進批發的購物車，跟商品一起結帳。送出訂單就先升級，那張單直接用新的身分算；3 天內沒付款會恢復原本的身分。",
  pack: "給要在 FB、IG、Threads 開團的人：圖和文案都幫你準備好。付款確認後開通。", free: "VIP 已經包含素材包，不用另外買。",
};
/** 四個可以買的：兩種會員、兩種素材包 */
export const planCards = (own) => ({
  tiers: [{ id: "vip", pg: "lemon", title: own === "vip" ? "VIP・續約一個月" : "VIP", text: "批發用 VIP 價、不用湊總件數、運費券國內＋國際各 10 張、購物金、素材包免費。" },
    { id: "gen", pg: "paper", title: own === "gen" ? "一般會員・續約一個月" : "一般會員", text: `混搭滿 ${GEN_MIN_QTY} 件就能下單（不看金額），每月 5 張國內運費券。` }],
  packs: [{ id: "pack-week", title: "單週", text: "這週新品的宣傳圖，加上三個平台的開團文案。" }, { id: "pack-month", title: "包月", text: "連續四週都有，比一週一週買便宜。" }],
});
/** 選了這些（tier、pack）要付多少、放進購物車沒有：free＝素材包不用另外買；ids 選到的；todo 還沒放進購物車的 */
export function pickOf(tier, pack, own = liveTier()) {
  const free = tier === "vip" || own === "vip" || planInCart("vip"), ids = [tier, free ? null : pack].filter(Boolean), todo = ids.filter((id) => !planInCart(id));      // VIP 已經包含素材包（選了、已經是、或車裡有 VIP 方案）
  return { free, ids, todo, total: ids.reduce((n, id) => n + getPlan(id).price, 0), name: !ids.length ? "還沒選方案" : ids.map((id) => (getPlan(id).kind === "pack" ? "素材包" : getPlan(id).name)).join("＋"), go: ids.length && !todo.length ? "去購物車結帳" : "加入購物車" };
}
/** 購物車裡的批發商品，用 VIP 價可以少付多少 */
export function cartSaving() {
  const cart = cartLines().filter((l) => l.item && l.item.line !== "daigou");
  return { qty: cart.reduce((n, l) => n + l.qty, 0), save: cart.reduce((n, l) => n + vipSave(l.item, { small: l.small }) * l.qty, 0) };
}
/** 放進購物車。why＝不能買的原因；say＝做好之後要說的話；dropped＝VIP 已經包含素材包，車裡的素材包拿掉了 */
export function takePlans(todo) {
  const hadPack = planInCart("pack-week") || planInCart("pack-month");
  const no = todo.map((id) => joinPlan(id)).find((r) => !r.ok);          // 不能買的方案不會放進購物車，把原因說出來
  if (no) return { why: no.why };
  const dropped = todo.includes("vip") && hadPack;
  return { dropped, say: dropped ? "「VIP」已加入購物車；VIP 已經包含素材包，車裡的素材包拿掉了" : todo.length > 1 ? "兩個方案都加進購物車了" : `「${getPlan(todo[0]).name}」已加入購物車` };
}

export default function Member() {
  const own = liveTier();                                          // 你現在的身分（會員過期就是非會員）
  const range = saveRange();
  const inBagNow = cartSaving();

  let tier = own === "vip" ? "vip" : planInCart("gen") ? "gen" : "vip";            // 選了哪個等級（可以不選）
  let pack = planInCart("pack-week") ? "pack-week" : planInCart("pack-month") ? "pack-month" : null;
  let table, tierBox, tierNote, packBox, packNote, sumLabel, sumEl, btn, bagBtn, shown = 0;

  /* ---------- 三種身分的比較表 ---------- */
  const COLS = ["none", "gen", "vip"];
  const money = (n, size = 22) => Yen(n, { size });
  const cell = (c) => html`${c.n != null ? money(c.n) : c.big != null ? html`<span class="nowrap"><b class="fat">${c.big}</b><i>${c.unit}</i></span>` : c.no ? html`<span class="t-2">${c.text}</span>` : c.strong ? html`<b class="is-words">${c.text}</b>` : c.text}${c.sub ? html`<small>${c.sub}${c.range ? [" ", html`<span class="nowrap">${c.range}</span>`] : null}</small>` : null}`;
  const KIND = { 每月: "is-fee", 最少買: "is-min" };
  const cmp = html`<table class="mb-cmp" ref=${(n) => { table = n; }}>
    <caption class="sr-only">非會員、一般會員、VIP 的比較</caption>
    <thead><tr><td></td>${COLS.map((id) => html`<th scope="col" class="mb-c" data-c=${id}><b>${TIERS[id].name}</b><small>${compareSub(id, own)}</small></th>`)}</tr></thead>
    <tbody>${compareRows(range).map(([label, ...cells]) => html`<tr class=${KIND[label] || ""}><th scope="row">${label}</th>${cells.map((c, i) => html`<td class="mb-c" data-c=${COLS[i]}>${cell(c)}</td>`)}</tr>`)}</tbody>
  </table>`;

  /* ---------- 小計算機 ---------- */
  let nEl, saveEl, barEl, sayEl;
  const plain = (n) => nt(n).replace("NT$", "");
  function calc(n, animate) {
    const { save, pct, say } = calcOf(n, range.avg);
    nEl.textContent = String(n);
    if (animate) countUp(saveEl, save, { from: Number(saveEl.dataset.n || 0), fmt: plain, ms: 300 }); else saveEl.textContent = plain(save);
    saveEl.dataset.n = String(save);
    barEl.dataset.v = String(pct);
    if (animate) barEl.style.setProperty("--v", barEl.dataset.v);
    sayEl.replaceChildren(...say.map((t, i) => (i % 2 ? html`<b>${t}</b>` : t)));
  }
  const calcBox = html`<section class="section part">
    <h2 class="t-h1">幫你算</h2>
    <div class="soft-box mb-calc">
    <div class="mb-ask">
      <label class="t-name" for="mb-n">你每個月大概買幾件？</label>
      <output class="mb-n" for="mb-n"><b class="fat" ref=${(n) => { nEl = n; }}></b><span class="t-name">件</span></output>
    </div>
    <input class="mb-range" id="mb-n" type="range" min="0" max="200" step="5" value="60" @input=${(e) => calc(Number(e.currentTarget.value), true)} />
    <div class="mb-save">
      <span class="t-name">VIP 一個月省下<br><span class="t-caption t-2">${avgSay(range)}</span></span>
      <span class="pr"><small>NT$</small><b ref=${(n) => { saveEl = n; }}></b></span>
    </div>
    <div class="mb-bar">
      <span class="progress" role="img" aria-label="省下的價差跟月費比" data-v="0" ref=${(n) => { barEl = n; }}><i></i></span>
      <span class="row between t-caption t-2"><span>NT$0</span><span>月費 ${nt(TIERS.vip.fee)}</span></span>
    </div>
    <p class="t-body mb-say" aria-live="polite" ref=${(n) => { sayEl = n; }}></p>
    </div>
    ${inBagNow.save ? html`<p class="t-body">用你現在的購物車算：這 ${inBagNow.qty} 件用 VIP 價少付 <b>${nt(inBagNow.save)}</b>。</p>` : null}
    <p class="t-caption t-2">${MEMBER_SAY.honest}</p>
  </section>`;

  /* ---------- 選方案 ---------- */
  const inCart = (id) => (planInCart(id) ? html`<span class="badge badge-now">已在購物車</span>` : null);
  /** 會員等級＝一張票券；撕下來那截打勾 */
  const plans = planCards(own);
  const pass = ({ id, pg, title, text }) => { const p = getPlan(id); return html`<button class=${`ticket mb-tk pg-${pg}`} type="button" role="checkbox" data-p=${id} @click=${() => pick("tier", id)}>
    <span class="mb-tk-main"><span class="mb-tag"><b class="t-title">${title}</b>${inCart(id)}</span>
      <span class="mb-price">${money(p.price, 36)}<span class="t-name">／${p.per}</span></span>
      <span class="t-caption t-2">${text}</span></span>
    <span class="stub"><i class="mb-box">${icon("check")}</i><b class="t-name mb-pick"></b></span></button>`; };
  const tierChoices = html`<div class="mb-tks" role="group" aria-label="會員等級" ref=${(n) => { tierBox = n; }}>
    ${plans.tiers.map(pass)}
  </div>`;
  const packOf = ({ id, title, text }) => { const p = getPlan(id); return html`<button class="choice mb-pack" type="button" role="checkbox" data-p=${id} @click=${() => pick("pack", id)}>
    <span class="mb-tag"><b class="t-title">${title}</b>${inCart(id)}</span>
    ${money(p.price, 28)}
    <span class="t-caption t-2"><b>${p.days} 天</b>，${text}</span></button>`; };
  const packChoices = html`<div class="choices choices-2 mb-packs" role="group" aria-label="開團素材包" ref=${(n) => { packBox = n; }}>
    ${plans.packs.map(packOf)}
  </div>`;

  function pick(kind, id) {
    if (kind === "tier") tier = tier === id ? null : id; else pack = pack === id ? null : id;
    paint(true);
  }
  function paint(animate) {
    // 比現在還有效的等級低的方案不能選（VIP 還沒到期不能換成一般會員），原因寫在下面那行小字
    const blocked = [...tierBox.children].map((b) => ({ b, can: canJoinPlan(b.dataset.p) })).filter((x) => !x.can.ok);
    for (const b of tierBox.children) { const off = blocked.some((x) => x.b === b), on = !off && b.dataset.p === tier; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-disabled", off); b.disabled = off; b.querySelector(".mb-pick").textContent = off ? "不能選" : on ? "選好了" : "選這個"; }
    tierNote.textContent = blocked.length ? `${blocked[0].can.why}。${MEMBER_SAY.tier}` : MEMBER_SAY.tier;
    const { free, total, name, go } = pickOf(tier, pack, own);
    for (const b of packBox.children) { const on = !free && b.dataset.p === pack; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-disabled", free); b.disabled = free; }
    packNote.textContent = free ? MEMBER_SAY.free : MEMBER_SAY.pack;
    for (const c of table.querySelectorAll("[data-c]")) c.classList.toggle("is-on", c.dataset.c === (tier || own));
    sumLabel.textContent = name;
    if (animate) { countUp(sumEl, total, { from: shown, fmt: nt, ms: 300 }); if (total !== shown) bump(sumEl); } else sumEl.textContent = nt(total);
    shown = total;
    btn.textContent = go;
    const inBag = cartCount();
    bagBtn.querySelector(".count").textContent = String(inBag);
    bagBtn.querySelector(".count").hidden = !inBag;
    bagBtn.setAttribute("aria-label", inBag ? `購物車，裡面有 ${inBag} 樣` : "購物車");
  }

  async function add(e) {
    const { ids, todo } = pickOf(tier, pack, own);
    if (!ids.length) { shake(btn); toast("先選一個方案", { icon: "alert" }); tierBox.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (!todo.length) { nav.tab("cart", { line: "jp" }); return; }
    const from = (todo.includes(tier) ? tierBox : packBox).querySelector("[data-p].is-on") || e.currentTarget;
    const { why, say, dropped } = takePlans(todo);
    if (why) { shake(btn); toast(why, { icon: "alert", ms: 3200 }); paint(true); mountTags(); return; }
    flyTo(from, bagBtn);
    glint(btn);
    if (dropped) pack = null;                                              // VIP 已經包含素材包：車裡的素材包自動拿掉
    toast(say, { icon: "check", ms: dropped ? 3600 : undefined });
    paint(true);
    mountTags();
    bump(bagBtn.querySelector(".count"));
  }
  /** 「已在購物車」的小標籤跟著購物車更新 */
  function mountTags() {
    for (const b of [...tierBox.children, ...packBox.children]) {
      const slot = b.querySelector(".mb-tag");
      while (slot.children.length > 1) slot.lastElementChild.remove();
      const tag = inCart(b.dataset.p);
      if (tag) slot.append(tag);
    }
  }

  const el = Screen({
    title: "會員方案", back: true, pg: "lemon", className: "sb sb-member",
    sub: html`<b>你現在是${TIERS[own].name}。</b>${MEMBER_SAY.lead}`,
    right: html`<button class="icon-btn" type="button" aria-label="購物車" ref=${(n) => { bagBtn = n; }} @click=${() => nav.tab("cart", { line: "jp" })}>${icon("bag")}<b class="count" hidden></b></button>`,
    cta: html`<div class="cta-sum grow"><span class="t-micro t-2 clamp-1" ref=${(n) => { sumLabel = n; }}></span><span class="t-price" ref=${(n) => { sumEl = n; }}></span></div>
      <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { btn = n; }} @click=${add}></button>`,
    body: html`
      <section class="section part">${cmp}
        <p class="t-caption t-2">${MEMBER_SAY.only}</p></section>
      ${calcBox}
      <section class="section part">
        <div class="col"><h2 class="t-h1">選一個方案</h2><span class="t-caption t-2">一次一個月，不會自動扣款</span></div>
        ${tierChoices}
        <p class="t-caption t-2" ref=${(n) => { tierNote = n; }}></p>
      </section>
      <section class="section part">
        <div class="col"><h2 class="t-h1">開團素材包</h2><p class="t-caption t-2" ref=${(n) => { packNote = n; }}></p></div>
        ${packChoices}
      </section>`,
  });
  calc(60, false);
  paint(false);
  el.onShow = () => reveal(el);
  return el;
}
