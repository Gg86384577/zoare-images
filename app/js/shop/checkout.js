// 客人版 — 結帳＝訂購單的第二頁
// 最上面先看「買了什麼、多少錢」，接著確認三件事：去哪裡取貨（像包裹上的寄件標籤）、怎麼付款、要不要折抵。最後一顆「送出訂單」。
// 欄位先幫客人填好上次用的資料；填錯了在欄位下面用一句話說怎麼改，不會等到送出才跳錯。
// 代購多一格：每個商品的注意事項，看過打勾才能送出。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdTw } from "../core/format.js";
import { neat } from "./cards.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { shake, bump, countUp, reduced } from "../core/motion.js";
import { mobileOf } from "../core/number.js";
import { Pic } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { session, checkCart, creditsUsable, creditsWaiting, liveTier, couponsNow, sendOrder, lastPickup, isLive } from "../data/session.js";
import { TIERS, VIP_CREDIT, ORIGIN, poolView, shipFee, daigouText, dgRules, NO_DATE } from "../data/rules.js";
import { sells } from "../data/sells.js";
import { LINES, lineOf } from "./parts.js";
import { paintZone } from "./topbar.js";
import { PhotoStack, FlowSteps, pageWidth } from "./order.js";

const smooth = () => (reduced() ? "auto" : "smooth");

/* ------------------------------------------------------------------ 這一頁的規則和要說的話（手機版也用這幾個，不要各寫一份） */

/** 要填的三格：hint 平常的說明（只買會員方案、不用寄的時候說法不一樣）；bad(字)＝哪裡不對（對了回空字串） */
export const FIELDS = {
  name: { label: "收件人", place: "真實姓名", max: 20, hint: (ships) => (ships ? "要跟取貨證件上的名字一樣。" : "訂單上要顯示的名字。"), bad: (v) => (v.trim().length >= 2 ? "" : "請填收件人的姓名（至少 2 個字）。") },
  phone: { label: "手機", place: "09xx-xxx-xxx", max: 24, neat: mobileOf, hint: (ships) => (ships ? "貨到門市時，7-11 會傳簡訊到這支手機。" : "有問題時聯絡你用。"), bad: (v) => (mobileOf(v) ? "" : "手機號碼是 09 開頭、一共 10 個數字。") },
  store: { label: "7-11 取貨門市", place: "例：中山門市 或 店號 123456", max: 30, hint: () => "門市名稱或店號都可以。", bad: (v) => (v.trim().length >= 2 ? "" : "請填 7-11 的門市名稱或店號。") },
};
export const NO_STORE = "不用寄送（會員方案）";
export const PAY_WAYS = [
  { id: "bank", name: "銀行轉帳", text: "轉帳後回報帳號後五碼，我們對到就確認。" },
  { id: "linepay", name: "LINE Pay", text: "用 LINE Pay 付，付完回報交易號碼後五碼。" },
];

/** 購物金：use 這張單可以用的那一張（先幫客人選好）、more 用完還有幾張；不能用就是 text 一句話說為什麼（gap 還差多少）。text 空的＝沒什麼好說的，整格不用放 */
export function creditOf(line, check, now = Date.now()) {
  const mine = creditsUsable(Infinity, now).sort((a, b) => a.exp - b.exp);      // 現在可以用的購物金（不看這張單金額到了沒）
  const waiting = creditsWaiting(now);                                         // 會員方案送的，要等那張方案訂單確認收款才能用
  const use = line === "daigou" ? null : creditsUsable(check.goods, now).sort((a, b) => a.exp - b.exp)[0] || null;      // 代購不能用購物金
  if (use) return { use, title: `用一張購物金，折 ${nt(use.amt)}`, text: `${mdTw(use.exp)} 到期・一張單用一張${mine.length > 1 ? `・用完還有 ${mine.length - 1} 張` : ""}` };
  if (mine.length) return { use, text: `你有 ${mine.length} 張 ${nt(mine[0].amt)} 購物金，但商品要滿 ${nt(mine[0].min)} 才能用一張，這張單還差 `, gap: nt(mine[0].min - check.goods) };
  if (waiting.length) return { use, text: `你有 ${waiting.length} 張 ${nt(waiting[0].amt)} 購物金，要等${sells() ? "會員方案" : ""}確認收款後才能用。` };
  return { use, text: liveTier(now) === "vip" ? "這個月的購物金已經用完了。" : !sells() ? "" : `你還沒有購物金。VIP 每月送 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}（${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}，單筆滿 ${nt(VIP_CREDIT.min)} 用一張）。` };
}

export function couponOf(now = Date.now()) {
  const c = couponsNow(now);
  return { dom: c.dom, intl: c.intl, text: c.dom + c.intl === 0 ? (sells() ? "加入會員才有運費券：一般會員每月 5 張國內，VIP 每月國內、國際各 10 張。" : "")
    : !c.intl ? `出貨時自動折抵國內運費，不用現在選。${sells() ? "國際運費券是 VIP 才有（每月 10 張）。" : ""}`
    : "出貨時自動折抵運費，不用現在選。" };
}

/** 什麼時候到：一種出貨方式一列（湊單的幾組合成一列，各組進度放在 pools）；n 幾週（word 是一句話，不是數字） */
export function whenOf(check, ships) {
  const kinds = (k) => check.groups.filter((g) => g.kind === k), pools = kinds("pool");
  /* 代購：官方寫了出貨時間的，照那個時間分開寫；沒寫的就是買到後寄回來 */
  const dgLines = kinds("daigou").flatMap((g) => g.lines);
  const proxy = [...new Set(dgLines.map((l) => l.item?.shipText || ""))].map((t) => {
    const all = daigouText(dgLines.filter((l) => (l.item?.shipText || "") === t));
    return { word: t || (all.all === "self" ? "收到後" : "買到後"), title: t ? "代購・預購" : "代購", text: t ? `官方 ${t}出貨，再約 1–2 週到台灣；到貨秤重後再補運費。` : all.text };
  });
  const rows = [
    pools.length ? { n: "2–3", title: pools.length > 1 ? `要湊單的商品・分成 ${pools.length} 組` : "要湊單的商品", text: `${pools.length > 1 ? "每一組各自" : ""}湊滿就向日本叫貨，之後約 2–3 週到台灣。`,
      pools: pools.map((g) => ({ name: g.label.startsWith("少量") ? "少量叫貨" : g.label.replace(/^湊單組\s*/, ""), pct: poolView(g.pool)?.pct ?? 0 })) } : null,
    ...kinds("direct").map((g) => ({ ...(g.pre ? { word: g.shipText || "等通知" } : { n: "1–2" }), title: `${ORIGIN[g.origin] || "當地"}${g.pre ? "預購" : "現貨"}・不用湊單`, text: g.pre ? `預購：${g.shipText || NO_DATE}出貨，之後約 1–2 週到台灣。` : "付款後約 1–2 週到台灣。" })),
    kinds("clr").length ? { word: "付款後", title: "跳樓大拍賣", text: "限量現貨，不用湊單，付款後安排出貨。" } : null,
    kinds("women").length ? { n: "1–2", title: "女裝", text: "付款後約 1–2 週到台灣。" } : null,
    ...proxy,
  ].filter(Boolean);
  const note = !ships ? "會員方案確認收款後就生效，不用寄送。"
    : rows.length > 1 || pools.length > 1 ? `各自到貨。先到的可以選「先寄」（多一次運費 ${nt(shipFee({ kind: "dom" }))}）或「等齊再寄」。` : "到台灣後用 7-11 賣貨便寄到你選的門市，到店會收到簡訊。";
  return { rows, note };
}

/** 代購：這張單裡每個商品的注意事項（看過打勾才能送出）；many 會分成幾張單 */
export function dgNotes(line, lines) {
  const items = line === "daigou" ? [...new Map(lines.map((l) => [l.id, l.item])).values()] : [];
  return { list: items.map((it) => ({ name: it.name, rules: dgRules(it) })), many: items.length > 1 ? `一個代購商品是一張訂單，送出後會有 ${items.length} 張，請分別付款。` : "" };
}
export const lineSay = (l) => (l.plan ? (l.plan.per ? "1 個月" : `${l.plan.days} 天`) : `${nt(l.price)} × ${l.qty}${l.small ? "・少量叫貨" : ""}`);
export const lastWord = (line, check) => `${line === "daigou" ? "" : `${TIERS[check.tier].name}${check.tier === "vip" ? "・已經用 VIP 價計算" : "・用一般價計算"}。`}送出後到付款頁，付款並回報才算完成。`;

/** 一個輸入欄：離開欄位就檢查；錯了把下面那行小字換成「怎麼改」，對了右邊打勾。neat(字)＝離開的時候順便排整齊（看不懂回空字串，就不動他打的） */
function Field({ id, label, value = "", hint, bad, neat, type = "text", inputmode, autocomplete, placeholder, maxlength = 40 }) {
  let input, hintEl, okEl;
  const el = html`<div class="field">
    <label for=${id}>${label}</label>
    <div class="input-affix">
      <input class="input" id=${id} type=${type} inputmode=${inputmode} autocomplete=${autocomplete} placeholder=${placeholder} maxlength=${maxlength} value=${value}
        aria-describedby=${`${id}-hint`} ref=${(n) => { input = n; }} @blur=${() => { input.value = neat?.(input.value) || input.value; check(true); }} @input=${() => check(el.classList.contains("is-error"))} />
      <span class="affix sb-field-ok" hidden ref=${(n) => { okEl = n; }}>${icon("check", "ic-sm")}</span>
    </div>
    <p class="field-hint" id=${`${id}-hint`} ref=${(n) => { hintEl = n; }}>${hint}</p>
  </div>`;
  /** show＝要不要把錯誤顯示出來（還在打字時先不吵） */
  function check(show) {
    const why = bad(input.value);
    okEl.hidden = !!why;
    if (show || !why) {
      el.classList.toggle("is-error", !!why);
      input.setAttribute("aria-invalid", String(!!why));
      hintEl.replaceChildren(why ? html`${icon("alert", "ic-xs")}${why}` : hint);
    }
    return !why;
  }
  check(false);
  return { el, check, get input() { return input; }, get value() { return neat?.(input.value) || input.value.trim(); } };
}

/** 購物車空了或還沒過門檻就進來：說清楚為什麼，給一條回去的路 */
function Blocked(check) {
  const why = check.issues.length ? check.issues.map((i) => i.text) : ["購物車裡還沒有東西。"];
  return html`<section class="section pg-lemon sb-top sb-none">
    <h1 class="sb-huge" data-title>這張單還不能送出</h1>
    <ul class="list">${why.map((t) => html`<li class="list-row t-body">${t}</li>`)}</ul>
    <button class="btn btn-primary btn-lg" type="button" @click=${() => (nav.depth > 1 ? nav.pop() : nav.tab("cart"))}>回購物車調整</button>
  </section>`;
}

export default function Checkout({ params }) {
  const line = LINES.some((l) => l.id === params.line) ? params.line : session.get().line;
  const check = checkCart(line);
  if (!check.ok) return Screen({ title: "結帳", back: true, mast: "own", pg: "lemon", className: "sb", body: Blocked(check) });

  const s = session.get(), user = s.user, now = Date.now();
  const lines = check.groups.flatMap((g) => g.lines);
  const ships = check.qty > 0;                                   // 有實體商品才需要取貨門市（只買會員方案不用寄）
  const last = lastPickup();
  const cut = creditOf(line, check, now);
  let pay = "bank";
  let credit = cut.use;                                          // 能折就先幫客人選好，可以自己改成不用
  let busy = false;
  let shownTotal = check.total - (credit?.amt || 0);

  /* ---------- 取貨門市 ---------- */
  const ask = (k, value, more) => { const f = FIELDS[k]; return Field({ id: `co-${k}`, label: f.label, value, placeholder: f.place, maxlength: f.max, neat: f.neat, hint: f.hint(ships), bad: f.bad, ...more }); };
  const fName = ask("name", last.name || (isLive() ? "" : user.name) || "", { autocomplete: "name" });
  const fPhone = ask("phone", last.phone || "", { type: "tel", inputmode: "tel", autocomplete: "tel" });
  const fStore = ships ? ask("store", last.store || "") : null;
  const fields = [fName, fPhone, fStore].filter(Boolean);
  let noteEl;

  /* ---------- 代購：下單前要看的注意事項 ---------- */
  const dgs = dgNotes(line, lines);
  let agree, agreeBox;
  const rulesBox = dgs.list.length ? html`<section class="section part sb-rules" ref=${(n) => { agreeBox = n; }}>
      <h2 class="t-h1">下單前先看</h2>
      ${dgs.many ? html`<p class="t-body">${dgs.many}</p>` : null}
      ${dgs.list.map((it) => html`<div class="soft-box sb-rule-card"><h3 class="t-title">${it.name}</h3><ul>${it.rules.map((t) => html`<li>${t}</li>`)}</ul></div>`)}
      <label class="sb-agree"><input type="checkbox" ref=${(n) => { agree = n; }} @change=${() => agreeBox.classList.remove("is-miss")}><i aria-hidden="true">${icon("check")}</i><span class="t-title">我看過了，同意以上注意事項</span></label>
    </section>` : null;

  /* ---------- 付款方式、購物金：大的選項 ---------- */
  const radios = (group, value, onPick) => {
    for (const b of group.querySelectorAll(".choice")) { const on = b.dataset.v === value; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); }
    onPick?.();
  };
  const payBox = html`<div class="choices choices-2 sb-big-choices" role="radiogroup" aria-label="付款方式">
    ${PAY_WAYS.map((w) => html`<button class="choice" type="button" role="radio" data-v=${w.id} @click=${() => { pay = w.id; radios(payBox, pay); }}>
      <span class="t-title">${w.name}</span><span class="t-caption t-2">${w.text}</span></button>`)}
  </div>`;
  radios(payBox, pay);

  let sumEl, cutRow, cutEl, totalEl, btn, errBox;
  const repaint = () => {
    const total = check.total - (credit?.amt || 0);
    cutRow.hidden = !credit;
    if (credit) cutEl.textContent = `−${nt(credit.amt)}`;
    totalEl.replaceChildren(Yen(total, { size: 38 }));
    countUp(sumEl, total, { from: shownTotal, fmt: nt, ms: 420 });
    if (total !== shownTotal) { bump(sumEl); bump(totalEl); }
    shownTotal = total;
  };
  const creditBox = cut.use ? html`<div class="choices" role="radiogroup" aria-label="購物金">
      <button class="choice" type="button" role="radio" data-v="use" @click=${() => { credit = cut.use; radios(creditBox, "use", repaint); }}>
        <span class="t-title">${cut.title}</span>
        <span class="t-caption t-2">${cut.text}</span></button>
      <button class="choice" type="button" role="radio" data-v="skip" @click=${() => { credit = null; radios(creditBox, "skip", repaint); }}>
        <span class="t-title">這次先不用</span></button>
    </div>`
    : html`<p class="t-body">${cut.text}${cut.gap ? html`<b class="num">${cut.gap}</b>。` : null}</p>`;
  if (cut.use) radios(creditBox, "use");
  const c = couponOf(now);

  /* ---------- 買了什麼：一排小圖、合計最大；明細收起來，點了展開 ---------- */
  let fold;
  const plans = check.total - check.goods;
  const detail = html`<section class="sb-detail" ref=${(n) => { fold = n; }}>
    <div class="sb-detail-top">${PhotoStack(lines.map((l) => (l.plan ? { plan: l.plan.id } : l.item)), { max: 3, h: 52, room: pageWidth() - 150 })}
      <div class="col g2 end"><span class="t-caption t-2">合計・不含運費</span><span ref=${(n) => { totalEl = n; }}></span></div></div>
    <button class="sb-detail-head" type="button" aria-expanded="false" @click=${(e) => { const open = fold.classList.toggle("is-open"); e.currentTarget.setAttribute("aria-expanded", String(open)); }}>
      <span class="t-name grow">${lineOf(line).name}　${lines.length} 樣${check.qty ? `・${check.qty} 件` : ""}</span><span class="t-caption t-2">看每一樣</span>
      ${icon("chev-d", "ic-sm sb-detail-chev")}
    </button>
    <div class="sb-fold"><ul class="sb-detail-lines">${lines.map((l) => html`<li>
      ${l.plan ? html`<span class="mono sb-mono-sm">會</span>` : Pic(l.item, "thumb-sm")}
      <span class="col grow"><span class="t-name clamp-1">${l.plan ? l.plan.name : neat(l.item.name)}</span>
        <span class="t-caption t-2">${lineSay(l)}</span></span>
      <b class="fat">${nt(l.sub)}</b></li>`)}</ul></div>
    <div class="sb-kvs">
      ${check.qty ? html`<div class="kv"><span>商品 ${check.qty} 件</span><span>${nt(check.goods)}</span></div>` : null}
      ${plans ? html`<div class="kv"><span>會員方案</span><span>${nt(plans)}</span></div>` : null}
      <div class="kv" ref=${(n) => { cutRow = n; }}><span>購物金折抵</span><span ref=${(n) => { cutEl = n; }}></span></div>
      ${ships ? html`<div class="kv"><span>運費</span><span>出貨時才算</span></div>` : null}
    </div>
  </section>`;

  /* ---------- 到貨時間：左邊是「幾週」 ---------- */
  const when = whenOf(check, ships);
  const whenRows = when.rows.map((w) => html`<li><span class="sb-when-n">${w.n ? html`<b class="fat">${w.n}</b><b class="ming">週</b>` : html`<b class="ming is-words">${w.word}</b>`}</span>
    <span class="col g1"><span class="t-name t-strong">${w.title}</span><span class="t-caption t-2">${w.text}</span>${w.pools ? html`<span class="sb-when-p t-caption t-strong">${w.pools.map((g) => html`<span>${g.name}　${g.pct}%</span>`)}</span>` : null}</span></li>`);

  /* ---------- 送出 ---------- */
  const fail = (text) => {
    errBox.hidden = false;
    errBox.replaceChildren(icon("alert"), html`<span class="col g2 grow"><span class="is-lines">${text}</span>
      <button class="btn btn-ghost" type="button" @click=${() => (nav.depth > 1 ? nav.pop() : nav.tab("cart"))}>回購物車調整</button></span>`);
    errBox.scrollIntoView({ block: "center", behavior: smooth() });
    shake(btn);
  };
  async function submit() {
    if (busy) return;
    const bad = fields.filter((f) => !f.check(true));
    if (bad.length) {
      shake(btn);
      toast(bad.length > 1 ? `還有 ${bad.length} 個欄位要補` : "還有 1 個欄位要補", { icon: "alert" });
      bad[0].el.scrollIntoView({ block: "center", behavior: smooth() });
      bad[0].input.focus({ preventScroll: true });
      return;
    }
    if (agree && !agree.checked) {
      agreeBox.classList.add("is-miss");
      agreeBox.scrollIntoView({ block: "end", behavior: smooth() });
      shake(btn);
      toast("看過注意事項之後打個勾", { icon: "alert" });
      return;
    }
    busy = true;
    errBox.hidden = true;
    btn.classList.add("is-disabled");
    btn.replaceChildren(icon("refresh", "is-spinning"), "送出中…");
    const pickup = { name: fName.value, phone: fPhone.value, store: fStore ? fStore.value : NO_STORE };
    if (fStore) session.set({ pickup });                       // 就算沒送成，下次進來也不用重打
    try {
      const { orders, error, notice } = await sendOrder({ line, pay, creditId: credit?.id, note: noteEl.value.trim(), pickup });
      const one = orders.length === 1 && !error;
      if (!el.isConnected) toast(one ? "訂單送出了" : error || `送出了 ${orders.length} 張訂單`, { icon: "check", ms: 4200 });      // 等的時候離開了這一頁：不要把他現在看的畫面換掉
      else if (one) nav.replace("paid", { id: orders[0].id, notice });
      else {                                                                     // 有的沒送成：原因留在訂單頁上面，不會跳一下就不見
        nav.replace("orders", { status: "pay", notice: [error, notice].filter(Boolean).join("\n"), left: !!error });
        toast(error ? `送出了 ${orders.length} 張，還有沒送出去的` : `送出了 ${orders.length} 張訂單，請分別付款`, { icon: error ? "alert" : "check", ms: 5200 });
      }
    } catch (err) {
      if (!el.isConnected) { toast(String(err?.message || "訂單沒有送出去"), { icon: "alert", ms: 5200 }); return; }
      if (err?.data?.reload) { nav.replace("checkout", { line, why: err.message }); return; }      // 注意事項剛改過：整頁換成新的，再看一次
      busy = false;
      btn.classList.remove("is-disabled");
      btn.replaceChildren("送出訂單");
      fail(String(err?.message || "訂單沒有送出去，請再按一次。"));
    }
  }

  const coupon = (n, name) => html`<div class="ticket sb-coupon ${n ? "" : "is-none"}"><b class="fat">${n}</b><span class="stub">${name}<br>運費券</span></div>`;
  const el = Screen({
    title: "結帳", back: true, mast: "own", pg: "zone", className: "sb sb-checkout",
    cta: html`<div class="cta-sum"><span class="t-micro">合計・不含運費</span><span class="fat sb-sum" ref=${(n) => { sumEl = n; }}>${nt(0)}</span></div>
      <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { btn = n; }} @click=${submit}>送出訂單</button>`,
    body: html`
      <section class="section pg-zone sb-top">
        <h1 class="t-display fx-print" data-title>結帳</h1>
        ${FlowSteps(1)}
        <div class="notice notice-hot" role="alert" hidden ref=${(n) => { errBox = n; }}></div>
        ${detail}
      </section>
      <section class="section part">
        <div class="section-head"><h2 class="t-h1">${ships ? "取貨門市" : "聯絡資料"}</h2><span class="t-caption t-2">${ships ? "7-11 賣貨便" : "不用寄送"}</span></div>
        ${fields.map((f) => f.el)}
      </section>
      <section class="section part">
        <h2 class="t-h1">付款方式</h2>
        ${payBox}
      </section>
      ${rulesBox}
      ${ships && line !== "daigou" ? html`<section class="section part">
        <h2 class="t-h1">折抵</h2>
        ${creditBox}
        <div class="grid-2">${coupon(c.dom, "國內")}${coupon(c.intl, "國際")}</div>
        <p class="t-caption t-2">${c.text}</p>
      </section>` : null}
      <section class="section part">
        <h2 class="t-h1">到貨時間</h2>
        ${whenRows.length ? html`<ul class="sb-when">${whenRows}</ul>` : null}
        <p class="t-caption t-2">${when.note}</p>
        <div class="field sb-note">
          <label for="co-note">備註（選填）</label>
          <input class="input" id="co-note" maxlength="80" placeholder="有想先說的事可以寫在這裡" ref=${(n) => { noteEl = n; }} />
        </div>
        <p class="t-caption t-2">${lastWord(line, check)}</p>
      </section>`,
  });
  paintZone(el, line);
  repaint();
  sumEl.textContent = nt(0);
  el.onShow = () => { countUp(sumEl, shownTotal, { fmt: nt }); if (params.why) fail(params.why); };
  return el;
}
