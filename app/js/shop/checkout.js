// 客人版 — 結帳
// 最上面先看「買了什麼、多少錢」，接著確認三件事：去哪裡取貨、怎麼付款、要不要折抵。最後一顆「送出訂單」。
// 欄位先幫客人填好上次用的資料；填錯了在欄位下面用一句話說怎麼改，不會等到送出才跳錯。

import { html, wait } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { shake, bump, countUp, reduced } from "../core/motion.js";
import { session, checkCart, creditsUsable, creditsWaiting, liveTier, couponsNow, placeOrder, listOrders } from "../data/session.js";
import { TIERS, VIP_CREDIT, ORIGIN, poolView, shipFee, daigouText } from "../data/rules.js";
import { LINES, lineOf } from "./parts.js";
import { PhotoStack, FlowSteps } from "./order.js";

const smooth = () => (reduced() ? "auto" : "smooth");

/** 一個輸入欄：離開欄位就檢查；錯了把下面那行小字換成「怎麼改」，對了右邊打勾 */
function Field({ id, label, value = "", hint, bad, type = "text", inputmode, autocomplete, placeholder, maxlength = 40 }) {
  let input, hintEl, okEl;
  const el = html`<div class="field">
    <label for=${id}>${label}</label>
    <div class="input-affix">
      <input class="input" id=${id} type=${type} inputmode=${inputmode} autocomplete=${autocomplete} placeholder=${placeholder} maxlength=${maxlength} value=${value}
        aria-describedby=${`${id}-hint`} ref=${(n) => { input = n; }} @blur=${() => check(true)} @input=${() => check(el.classList.contains("is-error"))} />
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
  return { el, check, get input() { return input; }, get value() { return input.value.trim(); } };
}

/** 購物車空了或還沒過門檻就進來：說清楚為什麼，給一條回去的路 */
function Blocked(check) {
  const why = check.issues.length ? check.issues.map((i) => i.text) : ["購物車裡還沒有東西。"];
  return html`<div class="section sb-empty fx-stagger">
    <span class="sb-orb" aria-hidden="true">${icon("alert")}</span>
    <h1 class="t-h1">這張單還不能送出</h1>
    <ul class="col g2">${why.map((t) => html`<li class="t-body t-2">${t}</li>`)}</ul>
    <button class="btn btn-primary btn-lg" type="button" @click=${() => (nav.depth > 1 ? nav.pop() : nav.tab("cart"))}>回購物車調整</button>
  </div>`;
}

export default function Checkout({ params }) {
  const line = LINES.some((l) => l.id === params.line) ? params.line : session.get().line;
  const check = checkCart(line);
  if (!check.ok) return Screen({ title: "結帳", back: true, className: "sb", body: Blocked(check) });

  const s = session.get(), user = s.user, now = Date.now();
  const lines = check.groups.flatMap((g) => g.lines);
  const ships = check.qty > 0;                                   // 有實體商品才需要取貨門市（只買會員方案不用寄）
  const last = s.pickup?.name ? s.pickup : listOrders()[0]?.pickup || {};
  const mine = creditsUsable(Infinity, now).sort((a, b) => a.exp - b.exp);      // 現在可以用的購物金（不看這張單金額到了沒）
  const waiting = creditsWaiting(now);                                         // 會員方案送的，要等那張方案訂單確認收款才能用
  const usable = creditsUsable(check.goods, now).sort((a, b) => a.exp - b.exp);
  let pay = "bank";
  let credit = usable[0] || null;                                // 能折就先幫客人選好，可以自己改成不用
  let busy = false;
  let shownTotal = check.total - (credit?.amt || 0);

  /* ---------- 取貨門市 ---------- */
  const fName = Field({ id: "co-name", label: "收件人", value: last.name || user.name || "", autocomplete: "name", placeholder: "真實姓名", maxlength: 20,
    hint: ships ? "要跟取貨證件上的名字一樣。" : "訂單上要顯示的名字。", bad: (v) => (v.trim().length >= 2 ? "" : "請填收件人的姓名（至少 2 個字）。") });
  const fPhone = Field({ id: "co-phone", label: "手機", value: last.phone || "", type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "09xx-xxx-xxx", maxlength: 13,
    hint: ships ? "貨到門市時，7-11 會傳簡訊到這支手機。" : "有問題時聯絡你用。", bad: (v) => (/^09\d{8}$/.test(v.replace(/\D/g, "")) ? "" : "手機號碼是 09 開頭、一共 10 個數字。") });
  const fStore = ships ? Field({ id: "co-store", label: "7-11 取貨門市", value: last.store || "", placeholder: "例：中山門市 或 店號 123456", maxlength: 30,
    hint: "門市名稱或店號都可以。", bad: (v) => (v.trim().length >= 2 ? "" : "請填 7-11 的門市名稱或店號。") }) : null;
  const fields = [fName, fPhone, fStore].filter(Boolean);
  let noteEl;

  /* ---------- 付款方式、購物金：選項卡 ---------- */
  const radios = (group, value, onPick) => {
    for (const b of group.querySelectorAll(".choice")) { const on = b.dataset.v === value; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); }
    onPick?.();
  };
  const payBox = html`<div class="choices choices-2" role="radiogroup" aria-label="付款方式">
    <button class="choice" type="button" role="radio" data-v="bank" @click=${() => { pay = "bank"; radios(payBox, pay); }}>
      <span class="row g2 t-name">${icon("card", "ic-sm")}銀行轉帳</span><span class="t-micro t-2">轉帳後回報帳號後五碼，我們對到就確認。</span></button>
    <button class="choice" type="button" role="radio" data-v="linepay" @click=${() => { pay = "linepay"; radios(payBox, pay); }}>
      <span class="row g2 t-name">${icon("chat", "ic-sm")}LINE Pay</span><span class="t-micro t-2">用 LINE Pay 付，付完回報交易號碼後五碼。</span></button>
  </div>`;
  radios(payBox, pay);

  let sumEl, cutRow, cutEl, totalEl, btn, errBox;
  const repaint = () => {
    const total = check.total - (credit?.amt || 0);
    cutRow.hidden = !credit;
    if (credit) cutEl.textContent = `−${nt(credit.amt)}`;
    totalEl.textContent = nt(total);
    countUp(sumEl, total, { from: shownTotal, fmt: nt, ms: 420 });
    if (total !== shownTotal) { bump(sumEl); bump(totalEl); }
    shownTotal = total;
  };
  const creditBox = usable.length ? html`<div class="choices" role="radiogroup" aria-label="購物金">
      <button class="choice" type="button" role="radio" data-v="use" @click=${() => { credit = usable[0]; radios(creditBox, "use", repaint); }}>
        <span class="row g2 t-name">${icon("coin", "ic-sm")}用一張購物金，折 ${nt(usable[0].amt)}</span>
        <span class="t-micro t-2">${md(usable[0].exp)} 到期・一張單用一張${mine.length > 1 ? `・用完還有 ${mine.length - 1} 張` : ""}</span></button>
      <button class="choice" type="button" role="radio" data-v="skip" @click=${() => { credit = null; radios(creditBox, "skip", repaint); }}>
        <span class="t-name">這次先不用</span></button>
    </div>`
    : mine.length ? html`<div class="notice">${icon("lock")}<span>你有 ${mine.length} 張 ${nt(mine[0].amt)} 購物金，但商品要滿 ${nt(mine[0].min)} 才能用一張，這張單還差 <b class="num">${nt(mine[0].min - check.goods)}</b>。</span></div>`
    : waiting.length ? html`<div class="notice">${icon("lock")}<span>你有 ${waiting.length} 張 ${nt(waiting[0].amt)} 購物金，要等會員方案確認收款後才能用。</span></div>`
    : html`<div class="notice">${icon("coin")}<span>${liveTier(now) === "vip" ? "這個月的購物金已經用完了。" : `你還沒有購物金。VIP 每月送 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}（${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}，單筆滿 ${nt(VIP_CREDIT.min)} 用一張）。`}</span></div>`;
  if (usable.length) radios(creditBox, "use");

  const c = couponsNow(now);
  const couponRule = c.dom + c.intl === 0 ? "加入會員才有運費券：一般會員每月 5 張國內，VIP 每月國內、國際各 10 張。"
    : !c.intl ? "出貨時自動折抵國內運費，不用現在選。國際運費券是 VIP 才有（每月 10 張）。"
    : "出貨時自動折抵運費，不用現在選。";

  /* ---------- 訂單明細（預設收起來，點了展開） ---------- */
  let fold;
  const plans = check.total - check.goods;
  const detail = html`<section class="card-glass glass glass-float sb-detail" ref=${(n) => { fold = n; }}>
    <button class="sb-detail-head" type="button" aria-expanded="false" @click=${(e) => { const open = fold.classList.toggle("is-open"); e.currentTarget.setAttribute("aria-expanded", String(open)); }}>
      ${PhotoStack(lines.map((l) => (l.plan ? { plan: l.plan.id } : { img: l.item.img, name: l.item.name, photo: l.item.photo })), { max: 4 })}
      <span class="col grow"><span class="t-name">${lines.length} 樣${check.qty ? `・${check.qty} 件` : ""}</span><span class="t-micro t-2">點開看每一樣</span></span>
      ${icon("chev-d", "ic-sm sb-detail-chev")}
    </button>
    <div class="sb-fold"><ul class="sb-detail-lines">${lines.map((l) => html`<li class="row g3">
      ${l.plan ? html`<span class="mono tone-1">${icon("crown", "ic-sm")}</span>` : html`<img class="thumb thumb-sm ${l.item.photo ? "is-photo" : ""}" src=${l.item.img} alt="" loading="lazy">`}
      <span class="col grow"><span class="t-name clamp-1">${l.plan ? l.plan.name : l.item.name}</span>
        <span class="t-micro t-2 num">${l.plan ? (l.plan.per ? "1 個月" : `${l.plan.days} 天`) : `${nt(l.price)} × ${l.qty}${l.small ? "・少量叫貨" : ""}`}</span></span>
      <span class="t-name num">${nt(l.sub)}</span></li>`)}</ul></div>
    <div class="col g3 sb-detail-sum">
      ${check.qty ? html`<div class="kv"><span class="t-body">商品 ${check.qty} 件</span><span class="t-body num">${nt(check.goods)}</span></div>` : null}
      ${plans ? html`<div class="kv"><span class="t-body">會員方案</span><span class="t-body num">${nt(plans)}</span></div>` : null}
      <div class="kv" ref=${(n) => { cutRow = n; }}><span class="t-body">購物金折抵</span><span class="t-body num t-ok" ref=${(n) => { cutEl = n; }}></span></div>
      ${ships ? html`<div class="kv"><span class="t-body">運費</span><span class="t-body t-2">出貨時才算</span></div>` : null}
      <hr class="hr">
      <div class="kv"><span class="t-body t-strong">合計</span><span class="t-price" ref=${(n) => { totalEl = n; }}></span></div>
    </div>
  </section>`;

  /* ---------- 到貨時間：一種出貨方式一句話（湊單的幾組合成一列，各組進度用小標籤） ---------- */
  const kinds = (k) => check.groups.filter((g) => g.kind === k);
  const whenRow = (ic, title, text, extra) => html`<li class="row top g3"><span class="mono mono-sm">${icon(ic, "ic-sm")}</span>
    <span class="col g1 grow"><span class="t-name">${title}</span><span class="t-caption t-2">${text}</span>${extra || null}</span></li>`;
  const pools = kinds("pool");
  const whenRows = [
    pools.length ? whenRow("users", pools.length > 1 ? `要湊單的商品・分成 ${pools.length} 組` : "要湊單的商品", `${pools.length > 1 ? "每一組各自" : ""}湊滿就向日本叫貨，之後約 2–3 週到台灣。`,
      html`<span class="row wrap g2">${pools.map((g) => html`<span class="badge badge-action num">${g.label.startsWith("少量") ? "少量叫貨" : g.label.replace(/^湊單組\s*/, "")}・${poolView(g.pool)?.pct ?? 0}%</span>`)}</span>`) : null,
    ...kinds("direct").map((g) => {
      const pre = g.lines.find((l) => l.item?.stock === "pre" && l.item.shipText)?.item;
      return whenRow("plane", `${ORIGIN[g.lines[0]?.item?.origin] || "當地"}${pre ? "預購" : "現貨"}・不用湊單`, pre ? `預購：${pre.shipText}出貨，之後約 1–2 週到台灣。` : "付款後約 1–2 週到台灣。");
    }),
    kinds("clr").length ? whenRow("tag", "跳樓大拍賣", "限量現貨，不用湊單，付款後安排出貨。") : null,
    kinds("women").length ? whenRow("hanger", "女裝", "付款後約 1–2 週到台灣。") : null,
    kinds("daigou").length ? whenRow("sparkle", "代購", daigouText(kinds("daigou").flatMap((g) => g.lines)).text) : null,
  ].filter(Boolean);
  const whenNote = !ships ? "會員方案確認收款後就生效，不用寄送。"
    : whenRows.length > 1 || pools.length > 1 ? `各自到貨。先到的可以選「先寄」（多一次運費 ${nt(shipFee({ kind: "dom" }))}）或「等齊再寄」。` : "到台灣後用 7-11 賣貨便寄到你選的門市，到店會收到簡訊。";

  /* ---------- 送出 ---------- */
  const fail = (text) => {
    errBox.hidden = false;
    errBox.replaceChildren(icon("alert"), html`<span class="col g2 grow"><span>${text}</span>
      <button class="btn btn-soft" type="button" @click=${() => (nav.depth > 1 ? nav.pop() : nav.tab("cart"))}>回購物車調整</button></span>`);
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
    busy = true;
    errBox.hidden = true;
    btn.classList.add("is-disabled");
    btn.replaceChildren(icon("refresh", "is-spinning"), "送出中…");
    await wait(520);          // 正式版：這段時間是把訂單送到伺服器
    try {
      const order = placeOrder({ line, pay, creditId: credit?.id, note: noteEl.value.trim(),
        pickup: { name: fName.value, phone: fPhone.value, store: fStore ? fStore.value : "不用寄送（會員方案）" } });
      nav.replace("paid", { id: order.id });
    } catch (err) {
      busy = false;
      btn.classList.remove("is-disabled");
      btn.replaceChildren("送出訂單");
      fail(String(err?.message || "訂單沒有送出去，請再按一次。"));
    }
  }

  const el = Screen({
    title: "結帳", back: true, className: "sb sb-checkout",
    cta: html`<div class="cta-sum"><span class="t-micro t-2">合計・不含運費</span><span class="t-price" ref=${(n) => { sumEl = n; }}>${nt(0)}</span></div>
      <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { btn = n; }} @click=${submit}>送出訂單</button>`,
    body: html`
      <header class="section sb-co-head fx-rise">
        ${FlowSteps(1)}
        <p class="t-over">${lineOf(line).full}</p>
        <h1 class="t-display">確認後就送出</h1>
        <div class="notice notice-hot" role="alert" hidden ref=${(n) => { errBox = n; }}></div>
      </header>
      <div class="section fx-stagger">
        ${detail}
        <section class="card card-pad col g4">
          <div class="row between g2"><h2 class="t-title">${ships ? "取貨門市" : "聯絡資料"}</h2>${ships ? html`<span class="badge badge-now">${icon("pin")}7-11 賣貨便</span>` : html`<span class="badge badge-mute">不用寄送</span>`}</div>
          ${fields.map((f) => f.el)}
        </section>
        <section class="card card-pad col g4">
          <h2 class="t-title">付款方式</h2>
          ${payBox}
        </section>
        ${ships ? html`<section class="card card-pad col g4">
          <h2 class="t-title">折抵</h2>
          ${creditBox}
          <div class="sb-tickets">
            <div class="sb-ticket ${c.dom ? "" : "is-none"}"><span class="t-title num">${c.dom}</span><span class="t-micro">國內運費券</span></div>
            <div class="sb-ticket ${c.intl ? "" : "is-none"}"><span class="t-title num">${c.intl}</span><span class="t-micro">國際運費券</span></div>
          </div>
          <p class="t-caption t-2">${couponRule}</p>
        </section>` : null}
        <section class="card card-pad col g4">
          <h2 class="t-title">到貨時間</h2>
          ${whenRows.length ? html`<ul class="col g4">${whenRows}</ul>` : null}
          <p class="t-caption t-2">${whenNote}</p>
        </section>
        <div class="field">
          <label for="co-note">備註<span class="t-2">（選填）</span></label>
          <input class="input" id="co-note" maxlength="80" placeholder="有想先說的事可以寫在這裡" ref=${(n) => { noteEl = n; }} />
        </div>
        <p class="t-micro t-2 t-center">${TIERS[check.tier].name}${check.tier === "vip" ? "・已經用 VIP 價計算" : "・用一般價計算"}。送出後到付款頁，付款並回報才算完成。</p>
      </div>`,
  });
  repaint();
  sumEl.textContent = nt(0);
  el.onShow = () => countUp(sumEl, shownTotal, { fmt: nt });
  return el;
}
