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
import { LINES, tierNow } from "./parts.js";
import { openLineSheet } from "./home.js";
import { LINE_ID } from "./lineapp.js";

/* 三條線各四步：標題、一句話 */
const STEPS = {
  jp: [
    ["選商品", "先看「一次要買幾個」：有的 1 個就能買，有的要整盒、整箱。"],
    ["下單、付款", "銀行轉帳或 LINE Pay。付完把帳號後五碼告訴我們。"],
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
    ["下單、付款", "銀行轉帳或 LINE Pay。付完把帳號後五碼告訴我們。"],
    ["從韓國、中國寄出", "都是當地現貨，不用湊單。付款後約 1–2 週到台灣。"],
    ["7-11 取貨", "用 7-11 賣貨便寄到你選的門市。沒標價的款式用 LINE 問報價。"],
  ],
};

const JUMPS = [["steps", "步驟"], ["pool", "湊單"], ["stock", "現貨・預購"], ["ship", "運費"], ["pay", "付款"], ["member", "會員"], ["defect", "有問題"], ["contact", "找我們"]];

export default function Help() {
  const tier = tierNow();
  let line = session.get().line;
  let el;

  /* ---- 步驟：IP批發｜女裝批發｜各國代購 ---- */
  const stepsHost = html`<ol class="hp-steps"></ol>`;
  const seg = html`<div class="seg" role="group" aria-label="看哪一種的步驟" style=${`--n:${LINES.length}`}><i class="seg-thumb"></i>
    ${LINES.map((l) => html`<button type="button" data-line=${l.id} @click=${() => showSteps(l.id, true)}>${l.name}</button>`)}
  </div>`;
  function showSteps(id, animate) {
    line = id;
    seg.style.setProperty("--i", LINES.findIndex((l) => l.id === id));
    for (const b of seg.querySelectorAll("button")) { b.classList.toggle("is-on", b.dataset.line === id); b.setAttribute("aria-pressed", String(b.dataset.line === id)); }
    stepsHost.replaceChildren(...STEPS[id].map(([title, text], i) => html`<li class=${animate ? "fx-rise" : ""} style=${`--i:${i}`}>
      <span class="station">${i + 1}</span><span><b class="t-title">${title}</b><span class="t-body t-2">${text}</span></span>
    </li>`));
  }
  showSteps(line, false);

  /* ---- 運費試算 ---- */
  const perKg = shipFee({ kind: "intl", kg: 5 }) / 5;
  const extra = shipFee({ kind: "intl", kg: 1 }) - perKg;
  const dom = shipFee({ kind: "dom" });
  let kg = 2;
  let feeEl, sumEl, mathEl, kgHost;
  let shownFee = 0;
  function showFee(next, animate) {
    kg = next;
    const fee = shipFee({ kind: "intl", kg });
    for (const b of kgHost.children) { b.classList.toggle("is-on", Number(b.dataset.kg) === kg); b.setAttribute("aria-pressed", String(Number(b.dataset.kg) === kg)); }
    mathEl.textContent = kg < 5 ? `${kg} 公斤 ×（${nt(perKg)} ＋ 不到 5 公斤多 ${nt(extra)}）` : `${kg} 公斤 × ${nt(perKg)}`;
    if (animate) { countUp(feeEl, fee, { from: shownFee, ms: 420, fmt: nt }); bump(sumEl); } else feeEl.textContent = nt(fee);
    sumEl.textContent = nt(fee + dom).replace("NT$", "");
    shownFee = fee;
  }

  /* ---- 湊單示範：進度條自己往上湊，滿了就「叫貨」，再從頭來 ---- */
  const DEMO = [18, 34, 52, 67, 83, 100];
  let demoBar, demoPct, demoNote, demoAt = 3;
  function showDemo() {
    const pct = DEMO[demoAt];
    const full = pct >= 100;
    demoBar.firstElementChild.style.width = `${pct}%`;
    demoBar.classList.toggle("is-live", !full);
    demoPct.textContent = full ? "湊滿了" : `${pct}%`;
    demoPct.className = `hp-pct ${full ? "t-title" : "fat"}`;
    demoNote.textContent = full ? "湊滿了：向日本叫貨，約 2–3 週到台灣" : "大家陸續付款，進度往上走（付款後才算）";
  }

  let tabs;
  const stuckTop = () => parseFloat(getComputedStyle(tabs).top) || 0;
  /** 跳到那一章：停在黏住的目錄下面 */
  const jump = (id) => {
    const target = el.querySelector(`[data-sec="${id}"]`);
    if (target) el.scrollEl.scrollTo({ top: target.offsetTop - tabs.offsetHeight - stuckTop(), behavior: reduced() ? "auto" : "smooth" });
  };
  /** 一章：n 是章節數字 */
  const sec = (id, n, title, body) => html`<section class="section part hp-ch" data-sec=${id}>
    <header class="hp-hd"><b aria-hidden="true">${n}</b><h2 class="t-h1"><span class="sr-only">第 ${n} 章，</span>${title}</h2></header>
    ${body}
  </section>`;
  const plan = (id) => PLANS.find((p) => p.id === id);
  const tierRow = (id, fee, lines) => html`<li>
    <span class="row between g3"><span class="row g2"><b class="t-title">${TIERS[id].name}</b>${tier === id ? html`<span class="badge badge-pre">你現在</span>` : null}</span>${fee}</span>
    <span class="t-body t-2">${lines}</span>
  </li>`;

  el = Screen({
    title: "怎麼買",
    back: true,
    pg: "cover",
    sub: html`<b>三分鐘，看懂怎麼買。</b><br>想知道哪一件事，點一下就跳過去。`,
    className: "sb sb-help",
    body: html`
      <nav class="sticky-bar hp-bar" aria-label="跳到哪一段" ref=${(x) => { tabs = x; }}>
        <div class="hp-tabs">${JUMPS.map(([id, name]) => html`<button class="chip" type="button" data-jump=${id} @click=${() => jump(id)}>${name}</button>`)}</div>
      </nav>

      ${sec("steps", 1, "買一次東西，會經過四步", html`
        ${seg}
        ${stepsHost}`)}

      ${sec("pool", 2, "湊單＝大家一起湊一批", html`
        <div class="soft-box hp-demo" aria-hidden="true">
          <div class="row between"><b class="t-title">湊單組 A7（示範）</b><span ref=${(x) => { demoPct = x; }}></span></div>
          <span class="progress" ref=${(x) => { demoBar = x; }}><i></i></span>
          <span class="t-caption t-2" ref=${(x) => { demoNote = x; }}></span>
        </div>
        <p class="t-body">日本廠商要整批訂，所以同一組的商品，大家付款的訂單加起來一起湊。進度只看百分比；<b>付款後才算進去</b>，先付款的排前面。</p>
        <table class="spec hp-kv"><tbody>
          <tr><th scope="row">一組湊滿的目標</th><td>約 NT$30,000</td></tr>
          <tr><th scope="row">少量叫貨（只湊一款）的目標</th><td>約 NT$10,000</td></tr>
          <tr><th scope="row">湊滿叫貨後，到台灣</th><td>約 2–3 週</td></tr>
        </tbody></table>
        <button class="btn btn-ghost" type="button" @click=${() => nav.push("pools")}>看現在的湊單進度</button>`)}

      ${sec("stock", 3, "現貨和預購，都不是台灣現貨", html`
        <table class="spec hp-stock"><tbody>
          <tr><th scope="row"><span class="badge badge-now">日本現貨</span></th><td>日本廠商有庫存。<b>湊滿叫貨後約 2–3 週</b>到台灣。</td></tr>
          <tr><th scope="row"><span class="badge badge-now">韓國現貨</span><span class="badge badge-now">中國現貨</span></th><td>當地有庫存，不用湊單。<b>付款後約 1–2 週</b>到台灣。</td></tr>
          <tr><th scope="row"><span class="badge badge-pre">日本預購</span></th><td>還沒出貨。<b>商品上寫的時間</b>（例如「1 月下旬」）才從日本出貨，可以先下單。</td></tr>
          <tr><th scope="row"><span class="badge badge-hot">跳樓大拍賣</span></th><td>限量現貨，不用湊單。<b>專區混搭滿 ${CLR_MIN} 件</b>就能買，賣完就沒有了。</td></tr>
        </tbody></table>
        <div class="soft-box"><b class="t-title">「現貨」是指當地有貨</b><p class="t-body t-2">日本、韓國、中國當地有貨，不是放在台灣、隔天就能寄。每個商品的徽章旁邊都會寫大概多久到。</p></div>`)}

      ${sec("ship", 4, "運費到貨才知道，可以先試算", html`
        <p class="t-body">每次出貨付兩筆：<b>國際運費</b>（照重量）和<b>台灣 7-11 賣貨便 ${nt(dom)}</b>。商品到台灣秤重後，我們會通知你金額。</p>
        <div class="col g3">
          <b class="t-name" id="hp-kg">這一批大概多重？</b>
          <div class="hp-kgs" role="group" aria-labelledby="hp-kg" ref=${(x) => { kgHost = x; }}>
            ${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => html`<button class="chip" type="button" data-kg=${n} @click=${() => showFee(n, true)}><b class="fat">${n}</b> 公斤</button>`)}
          </div>
        </div>
        <div class="soft-box hp-bill">
          <table class="spec"><tbody>
            <tr><th scope="row">國際運費<span ref=${(x) => { mathEl = x; }}></span></th><td class="num" ref=${(x) => { feeEl = x; }}></td></tr>
            <tr><th scope="row">台灣 7-11 賣貨便</th><td class="num">${nt(dom)}</td></tr>
          </tbody></table>
          <div class="hp-sum"><b class="t-name">這一批的運費大約</b><span class="pr"><small>NT$</small><b ref=${(x) => { sumEl = x; }}></b></span></div>
        </div>
        <p class="t-caption t-2">未滿 1 公斤算 1 公斤。整批不到 5 公斤，每公斤多 ${nt(extra)}，所以湊到 5 公斤比較划算（4 公斤 ${nt(shipFee({ kind: "intl", kg: 4 }))}，5 公斤 ${nt(shipFee({ kind: "intl", kg: 5 }))}）。</p>
        <p class="t-caption t-2"><b>會員每個月有運費券，出貨時自動折抵：</b>一般會員 ${TIERS.gen.coupons.dom} 張國內；VIP ${TIERS.vip.coupons.dom} 張國內＋${TIERS.vip.coupons.intl} 張國際。</p>`)}

      ${sec("pay", 5, "轉帳或 LINE\u00a0Pay，付完回報後五碼", html`
        <table class="spec"><tbody>
          <tr><th scope="row">銀行轉帳</th><td>送出訂單後會看到帳號</td></tr>
          <tr><th scope="row">LINE Pay</th><td>送出訂單後照說明付</td></tr>
        </tbody></table>
        <div class="soft-box hp-five" role="img" aria-label="帳號的最後五個數字就是後五碼">
          <span class="t-caption t-2">你轉出的帳號</span>
          <span class="hp-acct"><i>•••</i><i>••••</i><i>••</i><b class="fat">12345</b></span>
          <span class="t-name">最後這五個數字，就是「後五碼」</span>
        </div>
        <p class="t-body">付完到訂單裡填後五碼，我們才對得出這筆錢是你付的。<b>確認收款後才算進湊單進度。</b></p>`)}

      ${sec("member", 6, "會員差在門檻、價格和運費券", html`
        <ul class="hp-tiers">
          ${tierRow("none", html`<b class="t-title">免費</b>`, `整張訂單滿 ${nt(NON_MIN)} 才能下單，用一般價，沒有運費券。`)}
          ${tierRow("gen", html`<span class="hp-fee">${Yen(plan("gen").price, { size: 24 })}<span class="t-caption t-2">／${plan("gen").per}</span></span>`, `混搭滿 ${GEN_MIN_QTY} 件就能下單，不看金額。用一般價，每月 ${TIERS.gen.coupons.dom} 張國內運費券。`)}
          ${tierRow("vip", html`<span class="hp-fee">${Yen(plan("vip").price, { size: 24 })}<span class="t-caption t-2">／${plan("vip").per}</span></span>`, `沒有門檻，1 件也能買。批發每件用 VIP 價，每月國內 ${TIERS.vip.coupons.dom} 張＋國際 ${TIERS.vip.coupons.intl} 張運費券。`)}
        </ul>
        <p class="t-caption t-2">會員價只有批發（IP、女裝）有。代購價格大家一樣，不分會員。</p>
        <button class="btn btn-ghost" type="button" @click=${() => nav.push("member")}>看會員方案</button>`)}

      ${sec("defect", 7, "收到有問題，跟我們說", html`
        <ul class="hp-tiers">
          <li><b class="t-title">收到 3 天內說</b><span class="t-body t-2">用 LINE 跟我們說哪裡有問題。</span></li>
          <li><b class="t-title">附開箱影片</b><span class="t-body t-2">拆箱的時候記得錄。影片和問題一起傳給我們，我們幫你處理。</span></li>
        </ul>`)}

      ${sec("contact", 8, "還是不確定？直接問", html`
        <div class="soft-box col g1"><span class="t-caption t-2">ZOARÉ 官方 LINE</span><b class="num hp-line">${LINE_ID}</b></div>
        <button class="btn btn-line btn-lg btn-block" type="button" @click=${() => openLineSheet({ zone: "ask" })}>用 LINE 找我們</button>`)}`,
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
  el.scrollEl.addEventListener("scroll", spy, { passive: true });
  el.onShow = spy;

  showFee(kg, false);
  showDemo();
  const demoTimer = reduced() ? 0 : setInterval(() => { demoAt = (demoAt + 1) % DEMO.length; showDemo(); }, 1600);
  el.onDestroy = () => clearInterval(demoTimer);
  return el;
}
