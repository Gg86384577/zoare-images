// 客人版 — 怎麼買（一本說明書）
// 八章，白底，靠留白分開：章節數字＋一句大標，下面用圖或可以點的小東西講一件事。
// 步驟（IP批發｜女裝批發｜各國代購）→ 湊單是什麼（會動的進度條）→ 現貨和預購（真的徽章）→ 運費（可以試算）
// → 付款和回報後五碼 → 會員差在哪 → 收到有問題 → 用 LINE 找我們。目錄黏在最上面，現在看到哪一章就反白。

import { html } from "../core/dom.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { reduced, countUp, bump } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { session } from "../data/session.js";
import { TIERS, PLANS, NON_MIN, GEN_MIN_QTY, CLR_MIN, WOMEN_MIN, shipFee } from "../data/rules.js";
import { sells } from "../data/sells.js";
import { LINES, tierNow } from "./parts.js";
import { paintZone } from "./topbar.js";
import { openLineSheet } from "./home.js";
import { LINE_ID } from "./lineapp.js";

/* 三條線各四步：標題、一句話 */
export const STEPS = {
  jp: [
    ["選商品", "先看「一次要買幾個」：有的 1 個就能買，有的要整盒、整箱。"],
    ["下單、付款", "用 LINE Pay 付，付完把交易號碼後五碼告訴我們。"],
    ["跟大家一起湊單", "付款後才算進進度。同一組湊滿約 NT$30,000，就向日本叫貨。"],
    ["到台灣，7-11 取貨", "叫貨後約 2–3 週到台灣，用 7-11 賣貨便寄到你選的門市。"],
  ],
  daigou: [
    ["選款式", "看這款是「幫我買」還是「我自己買」，還有每人限幾個。"],
    ["先付第一筆", "幫我買：付商品款。我自己買：只付代購費，商品在官網自己刷卡。"],
    ["買到，寄回台灣", "幫我買的沒買到，全額退。買到後從當地寄回台灣。"],
    ["到貨秤重，補運費", "秤重後通知你運費，付完用 7-11 賣貨便寄到門市。"],
  ],
  women: [
    ["選顏色和尺寸", `每款 ${WOMEN_MIN} 件起，同一款可以混顏色、混尺寸。`],
    ["下單、付款", "用 LINE Pay 付，付完把交易號碼後五碼告訴我們。"],
    ["從韓國、中國寄出", "都是當地現貨，不用湊單。付款後約 1–2 週到台灣。"],
    ["7-11 取貨", "用 7-11 賣貨便寄到你選的門市。沒標價的款式用 LINE 問報價。"],
  ],
};

export const JUMPS = [["steps", "步驟"], ["pool", "湊單"], ["stock", "現貨・預購"], ["ship", "運費"], ["pay", "付款"], ["member", "會員"], ["defect", "有問題"], ["contact", "找我們"]];

/* 八章的內容。字裡面的 **…** 是粗體；網頁和手機 app 用同一份字，價錢、門檻都從 data/rules.js 來。不賣方案的 app 沒有「會員」那一章（native/brain/shop/help.js） */
export function helpBook() {
  const kg1 = shipFee({ kind: "intl", kg: 1 }), kg4 = shipFee({ kind: "intl", kg: 4 }), kg5 = shipFee({ kind: "intl", kg: 5 }), dom = shipFee({ kind: "dom" }), { gen, vip } = TIERS, plan = (id) => PLANS.find((p) => p.id === id);
  return {
    lead: ["三分鐘，看懂怎麼買。", "想知道哪一件事，點一下就跳過去。"],
    titles: { steps: "買一次東西，會經過四步", pool: "湊單＝大家一起湊一批", stock: "現貨和預購，都不是台灣現貨", ship: "運費到貨才知道，可以先試算", pay: "用\u00a0LINE\u00a0Pay\u00a0付，付完回報後五碼", member: "會員差在門檻、價格和運費券", defect: "收到有問題，跟我們說", contact: "還是不確定？直接問" },
    pool: {
      name: "湊單組 A7（示範）", demo: [18, 34, 52, 67, 83, 100], full: ["湊滿了", "湊滿了：向日本叫貨，約 2–3 週到台灣"], going: "大家陸續付款，進度往上走（付款後才算）",
      text: "日本廠商要整批訂，所以同一組的商品，大家付款的訂單加起來一起湊。進度只看百分比；**付款後才算進去**，先付款的排前面。",
      rows: [["一組湊滿的目標", "約 NT$30,000"], ["少量叫貨（只湊一款）的目標", "約 NT$10,000"], ["湊滿叫貨後，到台灣", "約 2–3 週"]], go: "看現在的湊單進度",
    },
    stock: {
      rows: [[[["now", "日本現貨"]], "日本廠商有庫存。**湊滿叫貨後約 2–3 週**到台灣。"], [[["now", "韓國現貨"], ["now", "中國現貨"]], "當地有庫存，不用湊單。**付款後約 1–2 週**到台灣。"],
        [[["pre", "日本預購"]], "還沒出貨。**商品上寫的時間**（例如「1 月下旬」）才從日本出貨，可以先下單。"], [[["hot", "跳樓大拍賣"]], `限量現貨，不用湊單。**專區混搭滿 ${CLR_MIN} 件**就能買，賣完就沒有了。`]],
      title: "「現貨」是指當地有貨", text: "日本、韓國、中國當地有貨，不是放在台灣、隔天就能寄。每個商品的徽章旁邊都會寫大概多久到。",
    },
    ship: {
      text: `每次出貨付兩筆：**國際運費**（照重量）和**台灣 7-11 賣貨便 ${nt(dom)}**。商品到台灣秤重後，我們會通知你金額。`, ask: "這一批大概多重？", kgs: [1, 2, 3, 4, 5, 6, 8, 10], dom, rows: ["國際運費", "台灣 7-11 賣貨便"], sum: "這一批的運費大約",
      note: `未滿 1 公斤算 1 公斤。整批不到 5 公斤，每公斤多 ${nt(kg1 - kg5 / 5)}，所以湊到 5 公斤比較划算（4 公斤 ${nt(kg4)}，5 公斤 ${nt(kg5)}）。`,
      coupon: !sells() ? "有運費券的話，出貨時會自動折抵，不用自己選。" : `**會員每個月有運費券，出貨時自動折抵：**一般會員 ${gen.coupons.dom} 張國內；VIP ${vip.coupons.dom} 張國內＋${vip.coupons.intl} 張國際。`,
    },
    pay: { rows: [["LINE Pay", "送出訂單後，按一下打開付款頁"], ["付完以後", "回到訂單，填交易號碼後五碼"]], five: ["LINE Pay 的交易號碼", "最後這五個數字，就是「後五碼」"], text: "付完到訂單裡填後五碼，我們才對得出這筆錢是你付的。**確認收款後才算進湊單進度。**" },
    member: {
      rows: [{ id: "none", fee: null, per: "", text: `整張訂單滿 ${nt(NON_MIN)} 才能下單，用一般價，沒有運費券。` },
        { id: "gen", fee: plan("gen").price, per: plan("gen").per, text: `混搭滿 ${GEN_MIN_QTY} 件就能下單，不看金額。用一般價，每月 ${gen.coupons.dom} 張國內運費券。` },
        { id: "vip", fee: plan("vip").price, per: plan("vip").per, text: `不用湊總件數，每款買到最少數量就能下單。批發每件用 VIP 價，每月國內 ${vip.coupons.dom} 張＋國際 ${vip.coupons.intl} 張運費券。` }],
      note: "會員價只有批發（IP、女裝）有。代購價格大家一樣，不分會員。", go: "看會員方案",
    },
    defect: [["收到 3 天內說", "用 LINE 跟我們說哪裡有問題。"], ["附開箱影片", "拆箱的時候記得錄。影片和問題一起傳給我們，我們幫你處理。"]],
    contact: { label: "ZOARÉ 官方 LINE", go: "用 LINE 找我們" },
  };
}
/** 運費試算：kg 公斤的國際運費、算式、加上國內的總共 */
export function shipCalc(kg) {
  const fee = shipFee({ kind: "intl", kg }), perKg = shipFee({ kind: "intl", kg: 5 }) / 5, extra = shipFee({ kind: "intl", kg: 1 }) - perKg;
  return { fee, math: kg < 5 ? `${kg} 公斤 ×（${nt(perKg)} ＋ 不到 5 公斤多 ${nt(extra)}）` : `${kg} 公斤 × ${nt(perKg)}`, sum: fee + shipFee({ kind: "dom" }) };
}
const bold = (t) => t.split("**").map((x, i) => (i % 2 ? html`<b>${x}</b>` : x));

export default function Help() {
  const tier = tierNow(), book = helpBook();
  let line = session.get().line;
  let el;

  /* ---- 步驟：IP批發｜女裝批發｜各國代購 ---- */
  const stepsHost = html`<ol class="hp-steps"></ol>`;
  const seg = html`<div class="seg" role="group" aria-label="看哪一種的步驟" style=${`--n:${LINES.length}`}><i class="seg-thumb"></i>
    ${LINES.map((l) => html`<button type="button" data-line=${l.id} @click=${() => showSteps(l.id, true)}>${l.name}</button>`)}
  </div>`;
  function showSteps(id, animate) {
    line = id;
    if (el) paintZone(el, id);
    seg.style.setProperty("--i", LINES.findIndex((l) => l.id === id));
    for (const b of seg.querySelectorAll("button")) { b.classList.toggle("is-on", b.dataset.line === id); b.setAttribute("aria-pressed", String(b.dataset.line === id)); }
    stepsHost.replaceChildren(...STEPS[id].map(([title, text], i) => html`<li class=${animate ? "fx-rise" : ""} style=${`--i:${i}`}>
      <span class="station">${i + 1}</span><span><b class="t-title">${title}</b><span class="t-body t-2">${text}</span></span>
    </li>`));
  }
  showSteps(line, false);

  /* ---- 運費試算 ---- */
  let kg = 2;
  let feeEl, sumEl, mathEl, kgHost;
  let shownFee = 0;
  function showFee(next, animate) {
    kg = next;
    const { fee, math, sum } = shipCalc(kg);
    for (const b of kgHost.children) { b.classList.toggle("is-on", Number(b.dataset.kg) === kg); b.setAttribute("aria-pressed", String(Number(b.dataset.kg) === kg)); }
    mathEl.textContent = math;
    if (animate) { countUp(feeEl, fee, { from: shownFee, ms: 420, fmt: nt }); bump(sumEl); } else feeEl.textContent = nt(fee);
    sumEl.textContent = nt(sum).replace("NT$", "");
    shownFee = fee;
  }

  /* ---- 湊單示範：進度條自己往上湊，滿了就「叫貨」，再從頭來 ---- */
  const DEMO = book.pool.demo;
  let demoBar, demoPct, demoNote, demoAt = 3;
  function showDemo() {
    const pct = DEMO[demoAt];
    const full = pct >= 100;
    demoBar.firstElementChild.style.width = `${pct}%`;
    demoBar.classList.toggle("is-live", !full);
    demoPct.textContent = full ? book.pool.full[0] : `${pct}%`;
    demoPct.className = `hp-pct ${full ? "t-title" : "fat"}`;
    demoNote.textContent = full ? book.pool.full[1] : book.pool.going;
  }

  let tabs;
  const stuckTop = () => parseFloat(getComputedStyle(tabs).top) || 0;
  /** 跳到那一章：停在黏住的目錄下面 */
  const jump = (id) => {
    const target = el.querySelector(`[data-sec="${id}"]`);
    if (target) el.scrollEl.scrollTo({ top: target.offsetTop - tabs.offsetHeight - stuckTop(), behavior: reduced() ? "auto" : "smooth" });
  };
  /** 一章：n 是章節數字 */
  const sec = (id, n, body, title = book.titles[id]) => html`<section class="section part hp-ch" data-sec=${id}>
    <header class="hp-hd"><b aria-hidden="true">${n}</b><h2 class="t-h1"><span class="sr-only">第 ${n} 章，</span>${title}</h2></header>
    ${body}
  </section>`;
  const kv = ([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`;

  el = Screen({
    title: "怎麼買",
    back: true,
    pg: "zone",
    sub: html`<b>${book.lead[0]}</b><br>${book.lead[1]}`,
    className: "sb sb-help",
    body: html`
      <nav class="sticky-bar hp-bar" aria-label="跳到哪一段" ref=${(x) => { tabs = x; }}>
        <div class="hp-tabs">${JUMPS.map(([id, name]) => html`<button class="chip" type="button" data-jump=${id} @click=${() => jump(id)}>${name}</button>`)}</div>
      </nav>

      ${sec("steps", 1, html`
        ${seg}
        ${stepsHost}`)}

      ${sec("pool", 2, html`
        <div class="soft-box hp-demo" aria-hidden="true">
          <div class="row between"><b class="t-title">${book.pool.name}</b><span ref=${(x) => { demoPct = x; }}></span></div>
          <span class="progress" ref=${(x) => { demoBar = x; }}><i></i></span>
          <span class="t-caption t-2" ref=${(x) => { demoNote = x; }}></span>
        </div>
        <p class="t-body">${bold(book.pool.text)}</p>
        <table class="spec hp-kv"><tbody>
          ${book.pool.rows.map(kv)}
        </tbody></table>
        <button class="btn btn-ghost" type="button" @click=${() => nav.push("pools")}>${book.pool.go}</button>`)}

      ${sec("stock", 3, html`
        <table class="spec hp-stock"><tbody>
          ${book.stock.rows.map(([marks, text]) => html`<tr><th scope="row">${marks.map(([k, t]) => html`<span class=${`badge badge-${k}`}>${t}</span>`)}</th><td>${bold(text)}</td></tr>`)}
        </tbody></table>
        <div class="soft-box"><b class="t-title">${book.stock.title}</b><p class="t-body t-2">${book.stock.text}</p></div>`)}

      ${sec("ship", 4, html`
        <p class="t-body">${bold(book.ship.text)}</p>
        <div class="col g3">
          <b class="t-name" id="hp-kg">${book.ship.ask}</b>
          <div class="hp-kgs" role="group" aria-labelledby="hp-kg" ref=${(x) => { kgHost = x; }}>
            ${book.ship.kgs.map((n) => html`<button class="chip" type="button" data-kg=${n} @click=${() => showFee(n, true)}><b class="fat">${n}</b> 公斤</button>`)}
          </div>
        </div>
        <div class="soft-box hp-bill">
          <table class="spec"><tbody>
            <tr><th scope="row">${book.ship.rows[0]}<span ref=${(x) => { mathEl = x; }}></span></th><td class="num" ref=${(x) => { feeEl = x; }}></td></tr>
            <tr><th scope="row">${book.ship.rows[1]}</th><td class="num">${nt(book.ship.dom)}</td></tr>
          </tbody></table>
          <div class="hp-sum"><b class="t-name">${book.ship.sum}</b><span class="pr"><small>NT$</small><b ref=${(x) => { sumEl = x; }}></b></span></div>
        </div>
        <p class="t-caption t-2">${book.ship.note}</p>
        <p class="t-caption t-2">${bold(book.ship.coupon)}</p>`)}

      ${sec("pay", 5, html`
        <table class="spec"><tbody>
          ${book.pay.rows.map(kv)}
        </tbody></table>
        <div class="soft-box hp-five" role="img" aria-label="交易號碼的最後五個數字就是後五碼">
          <span class="t-caption t-2">${book.pay.five[0]}</span>
          <span class="hp-acct"><i>•••</i><i>••••</i><i>••</i><b class="fat">12345</b></span>
          <span class="t-name">${book.pay.five[1]}</span>
        </div>
        <p class="t-body">${bold(book.pay.text)}</p>`)}

      ${sec("member", 6, html`
        <ul class="hp-tiers">
          ${book.member.rows.map((m) => html`<li>
    <span class="row between g3"><span class="row g2"><b class="t-title">${TIERS[m.id].name}</b>${tier === m.id ? html`<span class="badge badge-pre">你現在</span>` : null}</span>${m.fee ? html`<span class="hp-fee">${Yen(m.fee, { size: 24 })}<span class="t-caption t-2">／${m.per}</span></span>` : html`<b class="t-title">免費</b>`}</span>
    <span class="t-body t-2">${m.text}</span>
  </li>`)}
        </ul>
        <p class="t-caption t-2">${book.member.note}</p>
        <button class="btn btn-ghost" type="button" @click=${() => nav.push("member")}>${book.member.go}</button>`)}

      ${sec("defect", 7, html`
        <ul class="hp-tiers">
          ${book.defect.map(([t, x]) => html`<li><b class="t-title">${t}</b><span class="t-body t-2">${x}</span></li>`)}
        </ul>`)}

      ${sec("contact", 8, html`
        <div class="soft-box col g1"><span class="t-caption t-2">${book.contact.label}</span><b class="num hp-line">${LINE_ID}</b></div>
        <button class="btn btn-line btn-lg btn-block" type="button" @click=${() => openLineSheet({ zone: "ask" })}>${book.contact.go}</button>`)}`,
  });

  /** 目錄：現在看到哪一章，那一格反白、捲到看得到的地方 */
  const list = tabs.firstElementChild, chapters = [...el.querySelectorAll("[data-sec]")];
  let at = "";
  const spy = () => {
    const edge = el.scrollEl.scrollTop + tabs.offsetHeight + stuckTop() + 60;
    const now = el.scrollEl.scrollTop + el.scrollEl.clientHeight >= el.scrollEl.scrollHeight - 4 ? chapters[chapters.length - 1] : chapters.filter((c) => c.offsetTop <= edge).pop();
    const id = now && el.scrollEl.scrollTop > 40 ? now.dataset.sec : "";
    if (id === at) return;
    at = id;
    for (const b of list.children) {
      const on = b.dataset.jump === id;
      b.classList.toggle("is-on", on);
      if (on) { b.setAttribute("aria-current", "true"); list.scrollTo({ left: b.offsetLeft - (list.clientWidth - b.offsetWidth) / 2, behavior: reduced() ? "auto" : "smooth" }); } else b.removeAttribute("aria-current");
    }
  };
  paintZone(el, line);
  el.scrollEl.addEventListener("scroll", spy, { passive: true });
  el.onShow = spy;

  showFee(kg, false);
  showDemo();
  const demoTimer = reduced() ? 0 : setInterval(() => { demoAt = (demoAt + 1) % DEMO.length; showDemo(); }, 1600);
  el.onDestroy = () => clearInterval(demoTimer);
  return el;
}
