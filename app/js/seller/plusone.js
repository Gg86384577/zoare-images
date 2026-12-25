// 整理喊單：把客人的留言貼上來 → 自動整理成一列一列（誰、哪一款、幾個）→ 記下來。
// 記下來之後就算好：每款喊了幾件、手上的貨夠不夠、還要再叫幾件；每個客人要收多少（含運費）。
// 只有「不夠的」才會加進 ZOARÉ 購物車；自己的商品永遠不會。這團結束後，喊走的件數會從「還能賣」扣掉。
// 排法：貼留言一格；整理好的一筆一列（看不懂的那一列是淡黃，取消的劃掉）；
// 彙總先放三個數字，下面照商品（畫「正」字）或照客人看；這團結束蓋一個小章。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, shake, reduced } from "../core/motion.js";
import { Stamp, Tally, Yen } from "../core/print.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { Pic } from "../core/shot.js";
import { cartQty, isLive } from "../data/session.js";
import { seller, itemOf, getListing, listingsView, parsePlusOnes, addPlusOnes, removePlusOne, clearPlusOnes, putRows, closeRound, reopenRound, linkedRows, samplePlusOnes, rollup, rollupToCart } from "../data/seller.js";
import { SectionHead, openItem } from "../shop/parts.js";
import { follow, ready, Loading, Seg, needText, copyText, undoToast, ntNum, reveal } from "./kit.js";
import { mallsync, mallview, readNews, lostOrders, doneLost, LOST_KEEP } from "../data/mallsync.js";

const draft = { text: "", rows: null, read: "" };          // 貼到一半的留言、整理好但還沒記下的列、那些列是從哪一段留言整理的
const view = { by: "item", jump: false };                  // 彙總看商品還是看客人；記下後要不要捲到彙總
const pickOf = new Map();                                  // 每個客人選的取貨方式
const openWho = new Set();                                 // 「照客人」裡展開了哪幾位
const shown = { pieces: 0, total: 0, profit: 0 };          // 三個數字上次顯示到多少
let done = null;                                           // 剛結束的那一團（蓋章用）：{ pieces, total }
const STEPS = ["貼留言", "記下來", "補不夠的貨"];
const HINT = "一行一則。看得懂「名字 +2 品名」「名字：品名 +1」「名字 取消 品名」。";

/* ---------- 這一頁寫的字：網頁和手機 app 共用 ---------- */
export { STEPS as PLUS_STEPS, HINT as PLUS_HINT };
/** 走到第幾步（0 貼留言｜1 記下來｜2 補不夠的貨｜3 都好了） */
export const plusStep = (roll, hasDraft) => (roll.byItem.length ? (roll.more ? 2 : 3) : hasDraft ? 1 : 0);
/** 整理好的一筆：state ok 看懂｜cancel 他要取消｜unknown 看不懂；fix＝可以幫他選商品 */
export function draftRow(r) {
  const state = r.unknown ? "unknown" : r.cancel ? "cancel" : "ok";
  return { state, who: r.who, qty: r.qty, mark: state === "cancel" ? "取消" : state === "unknown" ? r.why : "",
    what: state === "unknown" ? (r.key ? `他寫：「${r.key}」` : "只寫了數量，沒寫品名") : `${r.itemName}${r.pick ? `・${r.pick}` : ""}`,
    more: state === "cancel" ? (r.less ? `會把他這款的喊單少算 ${r.less} 件` : "會把他這款之前的喊單劃掉") : "", fix: state === "unknown" && !r.noPick };
}
/** 整理好的整批：can 記得下幾筆；title、sub 標題；bad 有看不懂的時候怎麼辦 */
export function draftSay(rows) {
  const ok = rows.filter((r) => !r.unknown && !r.cancel).length, cancel = rows.filter((r) => !r.unknown && r.cancel).length, bad = rows.filter((r) => r.unknown).length, can = ok + cancel;
  return { can, title: can ? `整理好 ${rows.length} 則留言` : `有 ${rows.length} 則還是看不懂`, sub: [can ? `看懂 ${ok} 筆` : "", cancel ? `取消 ${cancel} 筆` : "", bad ? `要你看一下 ${bad} 筆` : ""].filter(Boolean).join("・"),
    bad: !bad ? "" : rows.some((r) => r.unknown && r.noPick) ? "看不懂的不會記。有「選商品」的，選好就能記；沒有的，把那一行改寫再整一次。不要的按 ×。" : "看不懂的不會記。幫它選好商品就能記，不要的按 ×。" };
}
/** 他要的是哪一款：把看不懂的那一筆改成這一款 */
export function pickFor(r, v) { Object.assign(r, { listingId: v.listing.id, itemName: v.item.name, qty: Math.max(1, r.qty) }); delete r.unknown; delete r.why; }
/** 給一位客人的訊息（品名、款式、金額、取貨方式；LINE ID 自己一行） */
export const buyerText = (b, fee, lineId) => [
  `${b.who} 你好，這次的喊單整理好了：`,
  "",
  ...b.lines.map((l, i) => `${i + 1}. ${l.name}${l.pick ? `（${l.pick}）` : ""} × ${l.qty}｜${nt(l.sub)}`),
  "",
  `商品 ${nt(b.total)}`,
  ...(fee ? [`${fee.name}${fee.fee ? ` ${nt(fee.fee)}` : "（免運費）"}`, `一共 ${nt(b.total + fee.fee)}`] : []),
  ...(lineId ? ["", "LINE ID", lineId] : []),
].join("\n");
export const feeSay = (fee) => (!fee ? "還沒算運費" : fee.fee ? `含運費 ${nt(fee.fee)}` : "免運費");
/** 客人從連結下的有幾件（算在彙總裡的那些）；其他是自己貼留言記的 */
export const linkPieces = () => linkedRows().filter((p) => itemOf(getListing(p.listingId)?.itemId)).reduce((n, p) => n + p.qty, 0);
export const finishSay = (roll, fromLink) => `${roll.pieces} 件會記成賣掉，「還能賣幾件」照這個扣；喊單清空，可以開始收下一團。${fromLink ? "客人從連結下單留的聯絡方式也會一起清掉，先確認都聯絡過了。" : ""}${roll.more ? `還沒叫的 ${roll.more} 件會繼續留在這裡提醒你。` : ""}`;
export const clearSay = (typed, fromLink) => `會把你貼留言記下的 ${typed} 件清掉，當作沒賣過，還能賣的件數會加回來。${fromLink ? `客人從連結下的 ${fromLink} 件會留著；不要的到「照客人」一筆一筆拿掉。` : ""}`;
/** 不夠的加進購物車之後說的話 */
export const fillSay = ({ added, skipped, lack }) => `加進購物車了：${added} 款${skipped ? `，另外 ${skipped} 款要自己選款式` : ""}${lack ? `；ZOARÉ 不夠，有 ${lack} 件叫不到` : ""}`;
export const lostCutSay = (n) => `另外有 ${n} 張更舊的放不下（最多留 ${LOST_KEEP} 張），已經不在這裡了。處理好的請收起來，新的才放得下。`;
export const lostSay = (o) => [o.contact, o.how, o.note].filter(Boolean).join("・");
export const waitSay = (n) => `有 ${n} 張單的商品這次沒有載入，先不算在下面。連線好了會自己出現。`;

let cameWith = null;                                       // 上一次帶著什麼進來（從「新訂單」進來先看「照客人」，只算一次）
export default function PlusOne({ params = {} } = {}) {
  if (!ready()) return Loading("整理喊單");
  if (params.by && params !== cameWith) { cameWith = params; view.by = params.by; }
  const S = seller.get();
  const views = listingsView({ onlyOn: true });
  const roll = rollup();
  const pickups = S.pickups.filter((p) => p.on);
  const lacking = roll.byItem.filter((r) => r.more > 0), jp = lacking.filter((r) => r.item.line === "jp" && r.box > 0);
  const inCart = jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  let railHost, textEl, textField, textHint, parseBtn, draftHost, rollEl, listHost, kPieces, kTotal, kProfit;
  if (roll.pieces) done = null;

  /* ---------- 走到第幾步 ---------- */
  function paintRail() {
    const step = plusStep(roll, draft.rows);
    mount(railHost, STEPS.map((t, i) => html`<li class=${i < step ? "is-done" : i === step ? "is-now" : ""} aria-current=${i === step ? "step" : null}>${i + 1}　${t}</li>`));
  }

  /* ---------- 1 貼留言 ---------- */

  /** 格子跟著字變長（最多 300 高，再多就在裡面捲）；手上有字要整理時，「自動整單」才是整塊黑 */
  function fitNote() {
    if (!textEl) return;
    textEl.style.height = "auto";
    textEl.style.height = `${Math.min(300, Math.max(132, textEl.scrollHeight))}px`;
    const strong = draft.text.trim() ? !draft.rows || draft.text !== draft.read : !draft.rows && !jp.length;
    parseBtn.classList.toggle("btn-dark", strong); parseBtn.classList.toggle("btn-ghost", !strong);
  }
  function fillSample() {
    draft.text = samplePlusOnes();
    textEl.value = draft.text;
    fitNote();
    textField.classList.remove("is-error"); textHint.textContent = HINT;
    bump(textField);
    toast("示範留言貼好了，按「自動整單」", { icon: "check" });
  }
  function parse() {
    if (!draft.text.trim()) {
      textField.classList.add("is-error"); textHint.textContent = isLive() ? "先把群組裡的留言貼上來。" : "先貼上留言，或按「貼上示範留言」試試。";
      shake(textEl);
      return;
    }
    // 先放骨架，再把整理好的列一列一列放進來
    mount(draftHost, html`<div class="section part" aria-busy="true" aria-label="整理中">${[0, 1, 2].map(() => html`<div class="skeleton sl-skel-row"></div>`)}</div>`);
    reveal(draftHost, { center: true });
    setTimeout(() => {
      if (!el.isConnected) return;
      draft.rows = parsePlusOnes(draft.text); draft.read = draft.text;
      paintDraft(true); paintRail();
      reveal(draftHost);
    }, reduced() ? 0 : 480);
  }

  /* ---------- 2 整理結果：確認、修正、記下來 ---------- */

  function fixRow(r) {
    const s = openSheet({
      title: `${r.who}要的是哪一款`,
      body: html`
        ${r.key ? html`<p class="t-caption t-2">他寫的是「${r.key}」。</p>` : null}
        <ul class="list">${views.map((v) => html`<li><button class="list-row" type="button" @click=${() => {
          pickFor(r, v);
          s.close(); paintDraft();
        }}>
          ${Pic(v.item, "thumb-sm")}
          <span class="col grow"><span class="t-name clamp-1">${v.item.name}</span><span class="t-caption t-2 num">${nt(v.price)}</span></span>${icon("chev-r", "chev")}
        </button></li>`)}</ul>`,
    });
  }
  // 記下來：看懂的記進去；留言框清空（同一批留言再整一次會重複算）
  function record() {
    const n = addPlusOnes(draft.rows.filter((r) => !r.unknown));
    const left = draft.rows.filter((r) => r.unknown);
    draft.rows = left.length ? left : null;
    draft.text = "";
    view.jump = true;
    toast(`記下 ${n} 筆了`, { icon: "check" });
  }
  function dropRow(r) {
    draft.rows = draft.rows.filter((x) => x !== r);
    if (!draft.rows.length) draft.rows = null;
    paintDraft(); paintRail();
  }
  const DraftRow = (r) => {
    const { state, mark, what, more, fix } = draftRow(r);
    return html`<li class="sl-po-row is-${state} ${state === "unknown" ? "pg-lemon" : ""}">
      <span class="col grow g1">
        <span class="row g2 wrap"><b class="t-name">${r.who}</b>
          ${state === "cancel" ? html`<span class="badge">${mark}</span>` : state === "unknown" ? html`<b class="t-caption">${mark}</b>` : null}</span>
        <span class="t-caption clamp-2 po-what">${what}</span>
        ${more ? html`<span class="t-caption">${more}</span>` : null}
        ${fix ? html`<button class="btn btn-ghost sl-po-fix" type="button" @click=${() => fixRow(r)}>${icon("search")}選商品</button>` : null}
      </span>
      ${state === "ok" ? html`<b class="fat">+${r.qty}</b>` : null}
      <button class="icon-btn is-plain" type="button" aria-label=${`不算 ${r.who} 這一筆`} @click=${() => dropRow(r)}>${icon("x")}</button>
    </li>`;
  };
  function paintDraft(animate = false) {
    const rows = draft.rows;
    fitNote();
    if (!rows) { mount(draftHost, null); return; }
    const { can, title, sub, bad } = draftSay(rows);
    mount(draftHost, html`<section class="section part po-draft">
      ${SectionHead(title, { sub })}
      <ul class="po-rows ${animate ? "fx-stagger" : ""}">${rows.map(DraftRow)}</ul>
      ${bad ? html`<p class="t-caption t-2">${bad}</p>` : null}
      ${can ? html`<button class="btn btn-dark btn-lg btn-block" type="button" @click=${record}>記下這 ${can} 筆</button>
        <p class="t-caption t-2">同一批留言記一次就好，重複貼會重複算。</p>` : null}
    </section>`);
  }

  /* ---------- 3 彙總 ---------- */

  // 客人從連結下單時自己選了取貨方式：先照他選的
  for (const b of roll.byBuyer) { const id = b.links.map((l) => l.howId).find((x) => pickups.some((p) => p.id === x)); if (id && !pickOf.has(b.who)) pickOf.set(b.who, id); }
  const feeOf = (who) => pickups.find((p) => p.id === pickOf.get(who)) || pickups[0];
  const growBars = () => requestAnimationFrame(() => el.querySelectorAll(".progress[data-v]").forEach((p) => p.style.setProperty("--v", p.dataset.v)));

  // 照商品：一款一列。喊一個畫一筆，右邊是件數；下面那條是手上的貨喊走多少
  const ByItem = () => html`<ul class="po-items">
    ${roll.byItem.map((r) => {
      const n = needText(r), have = r.room.have == null ? null : r.room.have - r.room.sold;
      return html`<li>
        ${Pic(r.item)}
        <div class="col grow">
          <h3 class="t-name clamp-2">${r.item.name}</h3>
          ${r.picks.length ? html`<span class="t-caption">${r.picks.map((p) => `${p.name} ${p.qty}`).join("・")}</span>` : null}
          <div class="po-tally">${r.qty ? html`${Tally(r.qty)}<span class="po-n"><b class="fat">${r.qty}</b>件<span class="sr-only">喊單</span></span>` : html`<b class="t-name">上一團欠的</b>`}</div>
          ${have ? html`<span class="progress" role="progressbar" aria-valuemin="0" aria-valuemax=${have} aria-valuenow=${Math.min(r.qty, have)} aria-label=${`${r.item.name} 喊走的件數`} data-v=${Math.min(100, Math.round((r.qty / have) * 100))}><i></i></span>` : null}
          <span class="row between g3 t-caption po-need"><b class=${n.tone === "hot" ? "t-warn" : ""}>${n.text}</b>${have != null ? html`<span class="num nowrap t-2">你有 ${Math.max(0, have)} 件</span>` : null}</span>
          ${n.more ? html`<span class="t-caption t-2">${n.more}</span>` : null}
          ${r.more > 0 && r.item.line !== "jp" ? html`<button class="btn btn-ghost sl-po-go" type="button" @click=${() => openItem(r.item)}>顏色款式要自己選，去商品頁叫貨${icon("chev-r")}</button>` : null}
        </div>
      </li>`;
    })}
  </ul>`;

  // 照客人：一位一列，點開看明細、選取貨方式、複製給他的訊息
  const Buyer = (b) => {
    const mine = S.plusOnes.filter((p) => p.who === b.who && p.state !== "cancelled" && itemOf(getListing(p.listingId)?.itemId));
    let sumEl, noteEl;
    const paintSum = (animate) => {
      const fee = feeOf(b.who), to = b.total + (fee?.fee || 0);
      const y = Yen(to, { size: 24 });
      if (animate) countUp(y.querySelector("b"), to, { from: Number(sumEl.dataset.n) || 0, ms: 320, fmt: ntNum });
      mount(sumEl, y); sumEl.dataset.n = String(to);
      noteEl.textContent = feeSay(fee);
    };
    const card = html`<details class="acc sl-po-buyer" open=${openWho.has(b.who)} @toggle=${(e) => { if (e.currentTarget.open) openWho.add(b.who); else openWho.delete(b.who); }}>
      <summary>
        <span class="col grow g1"><span class="row g2"><span class="t-title clamp-1">${b.who}</span>${b.links.length ? html`<span class="badge">連結下單</span>` : null}</span><span class="t-caption clamp-2 po-wants">${b.lines.map((l) => `${l.name} ×${l.qty}`).join("、")}</span></span>
        <span class="col sl-po-sum"><span ref=${(x) => { sumEl = x; }}></span><span class="t-caption num" ref=${(x) => { noteEl = x; }}></span></span>
      </summary>
      <div class="col g4">
        <p class="t-caption num">${b.qty} 件・商品 ${nt(b.total)}</p>
        ${b.links.length ? html`<ul class="sl-po-links">${[...new Map(b.links.map((l) => [l.contact, l])).values()].filter((l) => l.contact).map((l) => html`<li class="row g3">
          <span class="col grow g1"><span class="t-micro t-2">他留的聯絡方式</span><b class="t-name sl-po-contact">${l.contact}</b></span>
          <button class="btn btn-soft shrink0" type="button" aria-label=${`複製 ${b.who} 的聯絡方式`} @click=${() => copyText(l.contact, { done: "聯絡方式複製好了" })}>${icon("copy")}複製</button></li>`)}
          ${b.links.filter((l) => l.note).map((l) => html`<li class="t-caption"><span class="t-2">備註：</span>${l.note}</li>`)}</ul>` : null}
        <ul class="sl-po-lines">${mine.map((p) => {
          const it = itemOf(getListing(p.listingId).itemId);
          return html`<li class="row g2"><span class="t-name grow clamp-1">${it.name}${p.pick ? `・${p.pick}` : ""}</span><b class="t-name num nowrap">× ${p.qty}</b>
            <button class="icon-btn is-plain" type="button" aria-label=${`拿掉 ${b.who} 的 ${it.name}`} @click=${() => {
              removePlusOne(p.id);
              undoToast("拿掉了", () => addPlusOnes([{ who: p.who, listingId: p.listingId, qty: p.qty, price: p.price, pick: p.pick, ...(p.link ? { link: p.link, at: p.at } : {}) }]), { icon: "trash" });
            }}>${icon("x", "ic-sm")}</button></li>`;
        })}</ul>
        ${pickups.length > 1 ? html`<div class="chips" role="group" aria-label=${`${b.who} 的取貨方式`}>
          ${pickups.map((p) => html`<button class="chip ${feeOf(b.who).id === p.id ? "is-on" : ""}" type="button" aria-pressed=${String(feeOf(b.who).id === p.id)} @click=${(e) => {
            pickOf.set(b.who, p.id);
            [...e.currentTarget.parentElement.children].forEach((c) => { const on = c === e.currentTarget; c.classList.toggle("is-on", on); c.setAttribute("aria-pressed", String(on)); });
            paintSum(true);
          }}>${p.name}${p.fee ? html`<span class="num">${nt(p.fee)}</span>` : null}</button>`)}
        </div>` : null}
        <button class="btn btn-ghost btn-block" type="button" @click=${() => copyText(buyerText(b, feeOf(b.who), S.store.lineId), { done: `給 ${b.who} 的訊息複製好了` })}>${icon("copy")}複製給他的訊息</button>
      </div>
    </details>`;
    paintSum(false);
    return card;
  };

  function paintList(animate = false) {
    if (!listHost) return;
    const byItem = view.by === "item" || !roll.byBuyer.length;
    mount(listHost, html`<div class="${animate ? "fx-fade" : ""}">
      ${byItem ? ByItem() : roll.byBuyer.map(Buyer)}
      ${!byItem && !pickups.length ? html`<p class="t-caption po-nofee">還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。</p>` : null}
    </div>`);
    growBars();
  }

  const fromLink = linkPieces(), typed = roll.pieces - fromLink;

  /** 這團結束：喊走的件數記成賣掉了，喊單清空，開始收下一團 */
  async function finish() {
    const ok = await confirmSheet({
      title: "這團結束了？",
      text: finishSay(roll, fromLink),
      yes: "結束這一團", no: "還沒",
    });
    if (!ok) return;
    done = { pieces: roll.pieces, total: roll.total, slam: true };
    const keep = closeRound();
    undoToast("這團結束了，可以開始收下一團", () => { done = null; reopenRound(keep); }, { icon: "check" });
  }
  async function clearAll() {
    const ok = await confirmSheet({ title: "喊單清掉重來？", text: clearSay(typed, fromLink), yes: "清掉重來", no: "先不要" });
    if (!ok) return;
    const keep = clearPlusOnes();
    undoToast("清掉了", () => putRows(keep), { icon: "trash" });
  }

  /* ---------- 整頁 ---------- */

  // 這團的喊單：三個數字一格
  const facts = roll.pieces ? html`<div class="po-facts">
      <span><b class="fat" ref=${(x) => { kPieces = x; }}>${shown.pieces}</b>件喊單</span>
      <span><span class="pr"><small>NT$</small><b ref=${(x) => { kTotal = x; }}>${ntNum(shown.total)}</b></span>營業額</span>
      <span><span class="pr"><small>NT$</small><b ref=${(x) => { kProfit = x; }}>${ntNum(shown.profit)}</b></span>預估利潤</span>
    </div>
    ${roll.noCost ? html`<p class="t-caption t-2">有 ${roll.noCost} 件沒填進貨價，沒有算進利潤。</p>` : null}` : null;
  // 剛結束的那一團：總數留著，蓋一個小章
  const closed = done && !roll.pieces ? html`<div class="soft-box po-closed"><div class="col g1"><b class="t-title">上一團結束了</b><span class="t-caption t-2">賣掉 ${done.pieces} 件，營業額 ${nt(done.total)}</span></div>${Stamp("完成", { size: "sm", ink: true, tilt: -5, slam: done.slam })}</div>` : null;
  if (done) done.slam = false;
  const none = roll.byItem.length || closed ? null : html`<div class="soft-box po-none">
      <b class="t-title">還沒有記下的喊單</b>
      <p class="t-caption t-2">貼上留言、按「自動整單」，這裡就會算好每款喊了幾件、貨夠不夠、每個客人要收多少。</p>
      ${views.length ? html`<button class="btn btn-soft" type="button" @click=${() => { reveal(textField, { center: true }); textEl.focus({ preventScroll: true }); }}>去貼留言</button>` : null}
    </div>`;

  /* 客人從連結下單，可是那個商品已經不在了（你下架了，或 ZOARÉ 拿掉了）：沒辦法算進喊單，請直接聯絡他 */
  const away = lostOrders(), lost = away.filter((o) => !o.wait), waits = away.length - lost.length;
  const waitNote = waits ? html`<p class="notice">${icon("refresh")}<span>${waitSay(waits)}</span></p>` : null;
  const lostBlock = lost.length ? html`<section class="section part sl-po-lost">
    ${SectionHead(`${lost.length} 張單的商品已經下架`, { sub: "客人從連結下的單，請直接聯絡他" })}
    ${mallsync.get().lostCut ? html`<p class="notice">${icon("alert")}<span>${lostCutSay(mallsync.get().lostCut)}</span></p>` : null}
    <ul class="list is-plain">${lost.map((o) => html`<li class="list-row">
      <span class="col grow g1"><span class="t-name">${o.who}：${o.name}${o.pick ? `（${o.pick}）` : ""}\u00a0×\u00a0${o.qty}</span>
        <span class="t-caption t-2 sl-po-contact">${lostSay(o)}</span></span>
      <button class="btn btn-soft shrink0" type="button" aria-label=${`複製 ${o.who} 的聯絡方式`} @click=${() => copyText(o.contact, { done: "聯絡方式複製好了" })}>${icon("copy")}複製</button>
      <button class="icon-btn is-plain" type="button" aria-label=${`${o.who} 這張處理好了，收起來`} @click=${() => undoToast("收起來了", doneLost(o))}>${icon("check")}</button>
    </li>`)}</ul>
  </section>` : null;

  const body = html`
    ${views.length ? html`<section class="section po-paste">
      <div class="field" ref=${(x) => { textField = x; }}>
        <label class="t-h1" for="po-text">客人的留言</label>
        <textarea id="po-text" class="textarea" rows="4" autocomplete="off" placeholder="例：小安 +2 美樂蒂吊飾" ref=${(x) => { textEl = x; x.value = draft.text; }}
          @input=${(e) => { draft.text = e.currentTarget.value; textField.classList.remove("is-error"); textHint.textContent = HINT; fitNote(); }}></textarea>
        <p class="field-hint" ref=${(x) => { textHint = x; }}>${HINT}</p>
      </div>
      <div class="row g3">
        ${isLive() ? null : html`<button class="btn btn-ghost grow" type="button" @click=${fillSample}>貼上示範留言</button>`}
        <button class="btn btn-dark grow" type="button" ref=${(x) => { parseBtn = x; }} @click=${parse}>自動整單${icon("arrow-r")}</button>
      </div>
    </section>` : html`<section class="section po-paste"><h2 class="t-h1">先上架商品，才能整單</h2>
      <p class="t-name t-2">整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。</p>
      <div><button class="btn btn-primary" type="button" @click=${() => nav.push("library")}>去上架商品${icon("arrow-r")}</button></div></section>`}

    ${lostBlock}${waitNote}
    <div ref=${(x) => { draftHost = x; }}></div>

    <section class="section part po-roll" ref=${(x) => { rollEl = x; }}>
      <div class="po-head"><h2 class="t-h1">這團的喊單</h2>${roll.more ? html`<b class="po-state is-need">還要再叫 ${roll.more} 件</b>` : roll.pieces ? html`<b class="po-state">${icon("check", "ic-xs")}貨都夠</b>` : null}</div>
      ${closed}${none}${facts}
    </section>
    ${roll.byItem.length ? html`<section class="section po-sheet">
      ${roll.byBuyer.length ? Seg([{ id: "item", name: `照商品（${roll.byItem.length} 款）` }, { id: "buyer", name: `照客人（${roll.byBuyer.length} 位）` }], view.by, (id) => { view.by = id; paintList(true); }, "彙總怎麼看") : null}
      <div ref=${(x) => { listHost = x; }}></div>
      ${roll.pieces ? html`<div class="row g3"><button class="btn btn-ghost grow" type="button" @click=${finish}>這團結束</button>${typed ? html`<button class="btn btn-plain sl-danger" type="button" @click=${clearAll}>清掉重來</button>` : null}</div>` : null}
    </section>` : null}`;

  const cta = jp.length ? html`
    <div class="cta-sum"><span class="t-caption">只補不夠的</span><span class="t-caption t-strong num">${jp.length} 款・共 ${jp.reduce((n, r) => n + r.box, 0)} 件</span></div>
    ${inCart
      ? html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.tab("cart")}>去購物車結帳${icon("chev-r")}</button>`
      : html`<button class="btn btn-primary btn-lg" type="button" @click=${() => {
        const did = rollupToCart();
        toast(fillSay(did), { icon: did.lack ? "alert" : "bag" });
        nav.tab("cart");
      }}>${icon("bag")}加進購物車</button>`}` : null;

  if (isLive()) import("../live/mall.js").then((m) => { m.start(); return m.sync(); }).catch(() => {});
  const el = Screen({ title: "整理喊單", sub: "留言貼上來，自動整理好", mast: html`<ol class="po-steps" ref=${(x) => { railHost = x; }}></ol>`, pg: "pink", back: true, className: "sl sl-plus", body, cta });
  follow(el, [mallview]);
  readNews();                                               // 新單看到了，首頁的提醒收起來
  if (!openWho.size && roll.byBuyer.length) openWho.add(roll.byBuyer[0].who);
  paintRail(); paintDraft(); paintList();
  el.onShow = () => {
    if (textEl) fitNote();
    // 進度條從 0 長出來；三個數字從上次的值跳到新的值
    growBars();
    if (kPieces) {
      countUp(kPieces, roll.pieces, { from: shown.pieces });
      countUp(kTotal, roll.total, { from: shown.total, fmt: ntNum });
      countUp(kProfit, roll.profit, { from: shown.profit, fmt: ntNum });
    }
    Object.assign(shown, { pieces: roll.pieces, total: roll.total, profit: roll.profit });
    if (view.jump) { view.jump = false; reveal(rollEl); }
  };
  return el;
}
