// 客人版 — 結帳＝訂購單的第二頁
// 最上面先看「買了什麼、多少錢」，接著確認三件事：去哪裡取貨（像包裹上的寄件標籤）、怎麼付款、要不要折抵。最後一顆「送出訂單」。
// 欄位先幫客人填好上次用的資料；填錯了在欄位下面用一句話說怎麼改，不會等到送出才跳錯。
// 代購多一格：每個商品的注意事項，看過打勾才能送出。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdTw } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { shake, bump, countUp, reduced } from "../core/motion.js";
import { mobileOf } from "../core/number.js";
import { Pic } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { session, checkCart, creditsUsable, creditsWaiting, liveTier, couponsNow, sendOrder, lastPickup, isLive } from "../data/session.js";
import { TIERS, VIP_CREDIT, ORIGIN, poolView, shipFee, daigouText, dgRules, NO_DATE } from "../data/rules.js";
import { LINES, lineOf } from "./parts.js";
import { PhotoStack, FlowSteps, pageWidth } from "./order.js";

const smooth = () => (reduced() ? "auto" : "smooth");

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
  return html`<section class="section pg-lemon grain sb-top sb-none">
    <b class="fat sb-none-0" aria-hidden="true">!</b>
    <h1 class="sb-huge" data-title>這張單<br>還不能送出</h1>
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
  const mine = creditsUsable(Infinity, now).sort((a, b) => a.exp - b.exp);      // 現在可以用的購物金（不看這張單金額到了沒）
  const waiting = creditsWaiting(now);                                         // 會員方案送的，要等那張方案訂單確認收款才能用
  const usable = line === "daigou" ? [] : creditsUsable(check.goods, now).sort((a, b) => a.exp - b.exp);      // 代購不能用購物金
  let pay = "bank";
  let credit = usable[0] || null;                                // 能折就先幫客人選好，可以自己改成不用
  let busy = false;
  let shownTotal = check.total - (credit?.amt || 0);

  /* ---------- 取貨門市 ---------- */
  const fName = Field({ id: "co-name", label: "收件人", value: last.name || (isLive() ? "" : user.name) || "", autocomplete: "name", placeholder: "真實姓名", maxlength: 20,
    hint: ships ? "要跟取貨證件上的名字一樣。" : "訂單上要顯示的名字。", bad: (v) => (v.trim().length >= 2 ? "" : "請填收件人的姓名（至少 2 個字）。") });
  const fPhone = Field({ id: "co-phone", label: "手機", value: last.phone || "", type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "09xx-xxx-xxx", maxlength: 24, neat: mobileOf,
    hint: ships ? "貨到門市時，7-11 會傳簡訊到這支手機。" : "有問題時聯絡你用。", bad: (v) => (mobileOf(v) ? "" : "手機號碼是 09 開頭、一共 10 個數字。") });
  const fStore = ships ? Field({ id: "co-store", label: "7-11 取貨門市", value: last.store || "", placeholder: "例：中山門市 或 店號 123456", maxlength: 30,
    hint: "門市名稱或店號都可以。", bad: (v) => (v.trim().length >= 2 ? "" : "請填 7-11 的門市名稱或店號。") }) : null;
  const fields = [fName, fPhone, fStore].filter(Boolean);
  let noteEl;

  /* ---------- 代購：下單前要看的注意事項 ---------- */
  const dgs = line === "daigou" ? [...new Map(lines.map((l) => [l.id, l.item])).values()] : [];
  let agree, agreeBox;
  const rulesBox = dgs.length ? html`<section class="section pg-alt grain sb-rules" ref=${(n) => { agreeBox = n; }}>
      <h2 class="t-h1">下單前先看</h2>
      ${dgs.length > 1 ? html`<p class="t-body">一個代購商品是一張訂單，送出後會有 ${dgs.length} 張，請分別付款。</p>` : null}
      ${dgs.map((it) => html`<div class="pg-paper sb-rule-card"><h3 class="t-title">${it.name}</h3><ul>${dgRules(it).map((t) => html`<li>${t}</li>`)}</ul></div>`)}
      <label class="sb-agree"><input type="checkbox" ref=${(n) => { agree = n; }} @change=${() => agreeBox.classList.remove("is-miss")}><i aria-hidden="true">${icon("check")}</i><span class="t-title">我看過了，同意以上注意事項</span></label>
    </section>` : null;

  /* ---------- 付款方式、購物金：大的選項 ---------- */
  const radios = (group, value, onPick) => {
    for (const b of group.querySelectorAll(".choice")) { const on = b.dataset.v === value; b.classList.toggle("is-on", on); b.setAttribute("aria-checked", String(on)); }
    onPick?.();
  };
  const payBox = html`<div class="choices choices-2 sb-big-choices" role="radiogroup" aria-label="付款方式">
    <button class="choice" type="button" role="radio" data-v="bank" @click=${() => { pay = "bank"; radios(payBox, pay); }}>
      <span class="t-heading">銀行轉帳</span><span class="t-caption t-2">轉帳後回報帳號後五碼，我們對到就確認。</span></button>
    <button class="choice" type="button" role="radio" data-v="linepay" @click=${() => { pay = "linepay"; radios(payBox, pay); }}>
      <span class="t-heading">LINE Pay</span><span class="t-caption t-2">用 LINE Pay 付，付完回報交易號碼後五碼。</span></button>
  </div>`;
  radios(payBox, pay);

  let sumEl, cutRow, cutEl, totalEl, btn, errBox;
  const repaint = () => {
    const total = check.total - (credit?.amt || 0);
    cutRow.hidden = !credit;
    if (credit) cutEl.textContent = `−${nt(credit.amt)}`;
    totalEl.replaceChildren(Yen(total, { size: 66 }));
    countUp(sumEl, total, { from: shownTotal, fmt: nt, ms: 420 });
    if (total !== shownTotal) { bump(sumEl); bump(totalEl); }
    shownTotal = total;
  };
  const creditBox = usable.length ? html`<div class="choices" role="radiogroup" aria-label="購物金">
      <button class="choice" type="button" role="radio" data-v="use" @click=${() => { credit = usable[0]; radios(creditBox, "use", repaint); }}>
        <span class="t-title">用一張購物金，折 ${nt(usable[0].amt)}</span>
        <span class="t-caption t-2">${mdTw(usable[0].exp)} 到期・一張單用一張${mine.length > 1 ? `・用完還有 ${mine.length - 1} 張` : ""}</span></button>
      <button class="choice" type="button" role="radio" data-v="skip" @click=${() => { credit = null; radios(creditBox, "skip", repaint); }}>
        <span class="t-title">這次先不用</span></button>
    </div>`
    : mine.length ? html`<p class="t-body">你有 ${mine.length} 張 ${nt(mine[0].amt)} 購物金，但商品要滿 ${nt(mine[0].min)} 才能用一張，這張單還差 <b class="num">${nt(mine[0].min - check.goods)}</b>。</p>`
    : waiting.length ? html`<p class="t-body">你有 ${waiting.length} 張 ${nt(waiting[0].amt)} 購物金，要等會員方案確認收款後才能用。</p>`
    : html`<p class="t-body">${liveTier(now) === "vip" ? "這個月的購物金已經用完了。" : `你還沒有購物金。VIP 每月送 ${nt(VIP_CREDIT.n * VIP_CREDIT.amt)}（${VIP_CREDIT.n} 張 ${nt(VIP_CREDIT.amt)}，單筆滿 ${nt(VIP_CREDIT.min)} 用一張）。`}</p>`;
  if (usable.length) radios(creditBox, "use");

  const c = couponsNow(now);
  const couponRule = c.dom + c.intl === 0 ? "加入會員才有運費券：一般會員每月 5 張國內，VIP 每月國內、國際各 10 張。"
    : !c.intl ? "出貨時自動折抵國內運費，不用現在選。國際運費券是 VIP 才有（每月 10 張）。"
    : "出貨時自動折抵運費，不用現在選。";

  /* ---------- 買了什麼：商品站成一排、合計最大；明細收起來，點了展開 ---------- */
  let fold;
  const plans = check.total - check.goods;
  const detail = html`<section class="sb-detail" ref=${(n) => { fold = n; }}>
    <div class="sb-detail-top">${PhotoStack(lines.map((l) => (l.plan ? { plan: l.plan.id } : l.item)), { max: 4, h: 96, room: pageWidth() - 176 })}
      <div class="col g2 end"><span class="t-caption t-strong">合計・不含運費</span><span ref=${(n) => { totalEl = n; }}></span></div></div>
    <button class="sb-detail-head" type="button" aria-expanded="false" @click=${(e) => { const open = fold.classList.toggle("is-open"); e.currentTarget.setAttribute("aria-expanded", String(open)); }}>
      <span class="t-name t-strong">${lineOf(line).full}　${lines.length} 樣${check.qty ? `・${check.qty} 件` : ""}</span><span class="t-caption grow">點開看每一樣</span>
      ${icon("chev-d", "ic-sm sb-detail-chev")}
    </button>
    <div class="sb-fold"><ul class="sb-detail-lines">${lines.map((l) => html`<li>
      ${l.plan ? html`<span class="mono">會</span>` : Pic(l.item, "thumb-sm")}
      <span class="col grow"><span class="t-name clamp-1">${l.plan ? l.plan.name : l.item.name}</span>
        <span class="t-caption">${l.plan ? (l.plan.per ? "1 個月" : `${l.plan.days} 天`) : `${nt(l.price)} × ${l.qty}${l.small ? "・少量叫貨" : ""}`}</span></span>
      <b class="fat">${nt(l.sub)}</b></li>`)}</ul></div>
    <div class="sb-kvs">
      ${check.qty ? html`<div class="kv"><span>商品 ${check.qty} 件</span><span>${nt(check.goods)}</span></div>` : null}
      ${plans ? html`<div class="kv"><span>會員方案</span><span>${nt(plans)}</span></div>` : null}
      <div class="kv" ref=${(n) => { cutRow = n; }}><span>購物金折抵</span><span ref=${(n) => { cutEl = n; }}></span></div>
      ${ships ? html`<div class="kv"><span>運費</span><span>出貨時才算</span></div>` : null}
    </div>
  </section>`;

  /* ---------- 到貨時間：一種出貨方式一列，左邊是大大的「幾週」（湊單的幾組合成一列，各組進度寫在下面） ---------- */
  const kinds = (k) => check.groups.filter((g) => g.kind === k);
  const weeks = (n) => html`<b class="fat">${n}</b><b class="ming">週</b>`;
  const whenRow = (big, title, text, extra) => html`<li><span class="sb-when-n">${big}</span>
    <span class="col g1"><span class="t-name t-strong">${title}</span><span class="t-caption t-2">${text}</span>${extra || null}</span></li>`;
  const pools = kinds("pool");
  /** 代購：官方寫了出貨時間的，照那個時間分開寫；沒寫的就是買到後寄回來 */
  function proxyRows() {
    const lines = kinds("daigou").flatMap((g) => g.lines), times = [...new Set(lines.map((l) => l.item?.shipText || ""))];
    return times.map((t) => { const mine = lines.filter((l) => (l.item?.shipText || "") === t), all = daigouText(mine);
      return whenRow(html`<b class="ming is-words">${t || (all.all === "self" ? "收到後" : "買到後")}</b>`, t ? "代購・預購" : "代購", t ? `官方 ${t}出貨，再約 1–2 週到台灣；到貨秤重後再補運費。` : all.text); });
  }
  const whenRows = [
    pools.length ? whenRow(weeks("2–3"), pools.length > 1 ? `要湊單的商品・分成 ${pools.length} 組` : "要湊單的商品", `${pools.length > 1 ? "每一組各自" : ""}湊滿就向日本叫貨，之後約 2–3 週到台灣。`,
      html`<span class="row wrap g3 t-caption t-strong">${pools.map((g) => html`<span>${g.label.startsWith("少量") ? "少量叫貨" : g.label.replace(/^湊單組\s*/, "")}　${poolView(g.pool)?.pct ?? 0}%</span>`)}</span>`) : null,
    ...kinds("direct").map((g) => {
      return whenRow(g.pre ? html`<b class="ming is-words">${g.shipText || "等通知"}</b>` : weeks("1–2"), `${ORIGIN[g.origin] || "當地"}${g.pre ? "預購" : "現貨"}・不用湊單`, g.pre ? `預購：${g.shipText || NO_DATE}出貨，之後約 1–2 週到台灣。` : "付款後約 1–2 週到台灣。");
    }),
    kinds("clr").length ? whenRow(html`<b class="ming is-words">付款後</b>`, "跳樓大拍賣", "限量現貨，不用湊單，付款後安排出貨。") : null,
    kinds("women").length ? whenRow(weeks("1–2"), "女裝", "付款後約 1–2 週到台灣。") : null,
    ...proxyRows(),
  ].filter(Boolean);
  const whenNote = !ships ? "會員方案確認收款後就生效，不用寄送。"
    : whenRows.length > 1 || pools.length > 1 ? `各自到貨。先到的可以選「先寄」（多一次運費 ${nt(shipFee({ kind: "dom" }))}）或「等齊再寄」。` : "到台灣後用 7-11 賣貨便寄到你選的門市，到店會收到簡訊。";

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
    const pickup = { name: fName.value, phone: fPhone.value, store: fStore ? fStore.value : "不用寄送（會員方案）" };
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

  const coupon = (n, name) => html`<div class="ticket pg-paper sb-coupon ${n ? "" : "is-none"}"><b class="fat">${n}</b><span class="stub">${name}<br>運費券</span></div>`;
  const el = Screen({
    title: "結帳", back: true, mast: "own", pg: "sky", className: "sb sb-checkout",
    cta: html`<div class="cta-sum"><span class="t-micro">合計・不含運費</span><span class="fat sb-sum" ref=${(n) => { sumEl = n; }}>${nt(0)}</span></div>
      <button class="btn btn-primary btn-lg" type="button" ref=${(n) => { btn = n; }} @click=${submit}>送出訂單</button>`,
    body: html`
      <section class="section pg-sky grain sb-top">
        <div class="sb-co-t"><h1 class="t-display fx-print" data-title>結帳</h1>${FlowSteps(1)}</div>
        <div class="notice notice-hot" role="alert" hidden ref=${(n) => { errBox = n; }}></div>
        ${detail}
      </section>
      <section class="pg-lemon grain sb-label">
        <div class="pg-ink sb-label-k"><h2><b>${ships ? "取貨" : "聯絡"}</b><span class="sr-only">${ships ? "門市" : "資料"}</span></h2><span>${ships ? "7-11 賣貨便" : "不用寄送"}</span></div>
        <div class="sb-label-f">${fields.map((f) => f.el)}</div>
      </section>
      <section class="section pg-paper">
        <h2 class="t-h1">付款方式</h2>
        ${payBox}
      </section>
      ${rulesBox}
      ${ships && line !== "daigou" ? html`<section class="section pg-pink grain">
        <h2 class="t-h1">折抵</h2>
        ${creditBox}
        <div class="grid-2">${coupon(c.dom, "國內")}${coupon(c.intl, "國際")}</div>
        <p class="t-caption">${couponRule}</p>
      </section>` : null}
      <section class="section pg-paper">
        <h2 class="t-h1">到貨時間</h2>
        ${whenRows.length ? html`<ul class="list sb-when">${whenRows}</ul>` : null}
        <p class="t-caption t-2">${whenNote}</p>
        <div class="field sb-note">
          <label for="co-note">備註（選填）</label>
          <input class="input" id="co-note" maxlength="80" placeholder="有想先說的事可以寫在這裡" ref=${(n) => { noteEl = n; }} />
        </div>
        <p class="t-caption t-2">${line === "daigou" ? "" : `${TIERS[check.tier].name}${check.tier === "vip" ? "・已經用 VIP 價計算" : "・用一般價計算"}。`}送出後到付款頁，付款並回報才算完成。</p>
      </section>`,
  });
  repaint();
  sumEl.textContent = nt(0);
  el.onShow = () => { countUp(sumEl, shownTotal, { fmt: nt }); if (params.why) fail(params.why); };
  return el;
}
