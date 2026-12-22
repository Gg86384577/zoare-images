// 客人版 — 怎麼買（圖解）
// 不是一大篇字：每一段用圖或可以點的小東西講一件事。
// 步驟（批發｜代購｜女裝）→ 湊單是什麼（會動的進度條）→ 現貨和預購（真的徽章）→ 運費（可以試算）
// → 付款和回報後五碼 → 會員差在哪 → 收到有問題 → 用 LINE 找我們。最上面的小鈕可以直接跳到那一段。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { reduced, countUp, bump } from "../core/motion.js";
import { session } from "../data/session.js";
import { TIERS, PLANS, NON_MIN, GEN_MIN_QTY, CLR_MIN, WOMEN_MIN, shipFee } from "../data/rules.js";
import { LINES, tierNow } from "./parts.js";
import { LINE_ID, openLineSheet } from "./home.js";

/* 三條線各四步：圖示、標題、一句話 */
const STEPS = {
  jp: [
    ["bag", "選商品", "先看「一次要買幾個」：有的 1 個就能買，有的要整盒、整箱。"],
    ["coin", "下單、付款", "銀行轉帳或 LINE Pay。付完把帳號後五碼告訴我們。"],
    ["users", "跟大家一起湊單", "付款後才算進進度。同一組湊滿約 NT$30,000，就向日本叫貨。"],
    ["box", "到台灣，7-11 取貨", "叫貨後約 2–3 週到台灣，用 7-11 賣貨便寄到你選的門市。"],
  ],
  daigou: [
    ["sparkle", "選款式", "看這款是「幫我買」還是「我自己買」，還有每人限幾個。"],
    ["coin", "先付第一筆", "幫我買：付商品款。我自己買：只付代購費，商品在官網自己刷卡。"],
    ["plane", "買到，寄回台灣", "幫我買的沒買到，全額退。買到後從當地寄回台灣。"],
    ["scale", "到貨秤重，補運費", "秤重後通知你運費，付完用 7-11 賣貨便寄到門市。"],
  ],
  women: [
    ["hanger", "選顏色和尺寸", `每款 ${WOMEN_MIN} 件起，同一款可以混顏色、混尺寸。`],
    ["coin", "下單、付款", "銀行轉帳或 LINE Pay。付完把帳號後五碼告訴我們。"],
    ["truck", "從韓國、中國寄出", "都是當地現貨，不用湊單。付款後約 1–2 週到台灣。"],
    ["box", "7-11 取貨", "用 7-11 賣貨便寄到你選的門市。沒標價的款式用 LINE 問報價。"],
  ],
};

const JUMPS = [["steps", "步驟"], ["pool", "湊單"], ["stock", "現貨・預購"], ["ship", "運費"], ["pay", "付款"], ["member", "會員"], ["defect", "有問題"], ["contact", "找我們"]];

export default function Help() {
  const tier = tierNow();
  let line = session.get().line;
  let el;

  /* ---- 步驟：批發｜代購｜女裝 ---- */
  const stepsHost = html`<ol class="hp-steps"></ol>`;
  const seg = html`<div class="seg" role="group" aria-label="看哪一種的步驟" style=${`--n:${LINES.length}`}><i class="seg-thumb"></i>
    ${LINES.map((l) => html`<button type="button" data-line=${l.id} @click=${() => showSteps(l.id, true)}>${l.name}</button>`)}
  </div>`;
  function showSteps(id, animate) {
    line = id;
    seg.style.setProperty("--i", LINES.findIndex((l) => l.id === id));
    for (const b of seg.querySelectorAll("button")) { b.classList.toggle("is-on", b.dataset.line === id); b.setAttribute("aria-pressed", String(b.dataset.line === id)); }
    stepsHost.replaceChildren(...STEPS[id].map(([ic, title, text], i) => html`<li class="hp-step ${animate ? "fx-rise" : ""}" style=${`--i:${i}`}>
      <span class="mono is-on">${i + 1}</span>
      <span class="col g1 grow"><span class="row g2 t-body t-strong">${icon(ic, "ic-sm")}${title}</span><span class="t-caption t-2">${text}</span></span>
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
    sumEl.textContent = nt(fee + dom);
    shownFee = fee;
  }

  /* ---- 湊單示範：進度條自己往上湊，滿了就「叫貨」，再從頭來 ---- */
  const DEMO = [18, 34, 52, 67, 83, 100];
  let demoBar, demoPct, demoNote, demoAt = 3;
  function showDemo() {
    const pct = DEMO[demoAt];
    const full = pct >= 100;
    demoBar.firstElementChild.style.width = `${pct}%`;
    demoBar.classList.toggle("is-ok", full);
    demoBar.classList.toggle("is-live", !full);
    demoPct.textContent = full ? "湊滿了" : `${pct}%`;
    demoPct.className = `num ${full ? "t-ok" : "t-action"}`;
    demoNote.textContent = full ? "湊滿了：向日本叫貨，約 2–3 週到台灣" : "大家陸續付款，進度往上走（付款後才算）";
  }

  const jump = (id) => {
    const target = el.querySelector(`[data-sec="${id}"]`);
    if (target) el.scrollEl.scrollTo({ top: target.offsetTop - 56, behavior: reduced() ? "auto" : "smooth" });
  };
  const sec = (id, over, title, i, body) => html`<div class="section fx-rise" data-sec=${id} style=${`--i:${i}`}>
    <div class="col g1"><span class="t-over">${over}</span><h2 class="t-heading">${title}</h2></div>
    ${body}
  </div>`;
  const plan = (id) => PLANS.find((p) => p.id === id);
  const tierCol = (id, fee, per, lines) => html`<div class="hp-tier ${tier === id ? "is-me" : ""} ${id === "vip" ? "is-vip" : ""}">
    <span class="tag ${id === "vip" ? "tag-vip" : ""}">${TIERS[id].name}</span>
    <span class="col"><b class="t-name num nowrap">${fee}</b><span class="t-micro">${per}</span></span>
    ${lines.map((t) => html`<span class="t-micro hp-perk">${t}</span>`)}
    ${tier === id ? html`<span class="badge badge-action">你現在</span>` : null}
  </div>`;

  el = Screen({
    title: "怎麼買",
    back: true,
    className: "sb sb-help",
    body: html`
      <div class="section hp-lead fx-stagger">
        <h2 class="t-display">三分鐘，<span class="t-grad">看懂怎麼買</span></h2>
        <p class="t-body t-2">想知道哪一件事，點一下就跳過去。</p>
        <div class="chips hscroll" role="group" aria-label="跳到哪一段">
          ${JUMPS.map(([id, name]) => html`<button class="chip is-glass" type="button" @click=${() => jump(id)}>${name}</button>`)}
        </div>
      </div>

      ${sec("steps", "一、步驟", "買一次東西，會經過四步", 1, html`
        ${seg}
        <div class="card card-pad">${stepsHost}</div>`)}

      ${sec("pool", "二、湊單", "湊單＝大家一起湊一批", 2, html`
        <div class="card card-pad col g4">
          <div class="hp-demo" aria-hidden="true">
            <div class="row between g2 t-caption t-strong"><span>湊單組 A7（示範）</span><span class="num" ref=${(x) => { demoPct = x; }}></span></div>
            <span class="progress progress-lg" ref=${(x) => { demoBar = x; }}><i></i></span>
            <span class="t-micro t-2" ref=${(x) => { demoNote = x; }}></span>
          </div>
          <p class="t-caption">日本廠商要整批訂，所以同一組的商品，大家付款的訂單加起來一起湊。進度只看百分比；<b>付款後才算進去</b>，先付款的排前面。</p>
          <div class="hp-facts">
            <div class="kv"><span class="t-caption t-2">一組湊滿的目標</span><span class="t-caption t-strong">約 NT$30,000</span></div>
            <div class="kv"><span class="t-caption t-2">少量叫貨（只湊一款）的目標</span><span class="t-caption t-strong">約 NT$10,000</span></div>
            <div class="kv"><span class="t-caption t-2">湊滿叫貨後，到台灣</span><span class="t-caption t-strong">約 2–3 週</span></div>
          </div>
          <button class="btn btn-soft" type="button" @click=${() => nav.push("pools")}>${icon("target")}看現在的湊單進度</button>
        </div>`)}

      ${sec("stock", "三、現貨和預購", "都不是台灣現貨", 3, html`
        <div class="card hp-badges">
          <div class="hp-badge-row"><span class="col g2 hp-badge-col"><span class="badge badge-now">日本現貨</span></span>
            <span class="t-caption">日本廠商有庫存。<b>湊滿叫貨後約 2–3 週</b>到台灣。</span></div>
          <div class="hp-badge-row"><span class="col g2 hp-badge-col"><span class="badge badge-now">韓國現貨</span><span class="badge badge-now">中國現貨</span></span>
            <span class="t-caption">當地有庫存，不用湊單。<b>付款後約 1–2 週</b>到台灣。</span></div>
          <div class="hp-badge-row"><span class="col g2 hp-badge-col"><span class="badge badge-pre">日本預購</span></span>
            <span class="t-caption">還沒出貨。<b>商品上寫的時間</b>（例如「1 月下旬」）才從日本出貨，可以先下單。</span></div>
          <div class="hp-badge-row"><span class="col g2 hp-badge-col"><span class="badge badge-hot">跳樓大拍賣</span></span>
            <span class="t-caption">限量現貨，不用湊單。<b>專區混搭滿 ${CLR_MIN} 件</b>就能買，賣完就沒有了。</span></div>
        </div>
        <div class="notice notice-need">${icon("info")}<span>「現貨」是指<b>當地（日本、韓國、中國）有貨</b>，不是放在台灣、隔天就能寄。每個商品的徽章旁邊都會寫大概多久到。</span></div>`)}

      ${sec("ship", "四、運費", "到貨秤重後才知道，可以先試算", 4, html`
        <div class="card card-pad col g4">
          <p class="t-caption">每次出貨付兩筆：<b>國際運費</b>（照重量）和<b>台灣 7-11 賣貨便 ${nt(dom)}</b>。商品到台灣秤重後，我們會通知你金額。</p>
          <div class="col g2">
            <span class="t-caption t-2" id="hp-kg">這一批大概多重？</span>
            <div class="chips" role="group" aria-labelledby="hp-kg" ref=${(x) => { kgHost = x; }}>
              ${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => html`<button class="chip" type="button" data-kg=${n} @click=${() => showFee(n, true)}>${n} 公斤</button>`)}
            </div>
          </div>
          <div class="hp-calc">
            <div class="kv"><span class="col"><span class="t-caption t-strong">國際運費</span><span class="t-caption t-2" ref=${(x) => { mathEl = x; }}></span></span><span class="t-caption t-strong num" ref=${(x) => { feeEl = x; }}></span></div>
            <div class="kv"><span class="t-caption t-strong">台灣 7-11 賣貨便</span><span class="t-caption t-strong num">${nt(dom)}</span></div>
            <hr class="hr" />
            <div class="kv"><span class="t-caption t-strong">這一批的運費大約</span><span class="t-price" ref=${(x) => { sumEl = x; }}></span></div>
          </div>
          <p class="t-caption t-2">未滿 1 公斤算 1 公斤。整批不到 5 公斤，每公斤多 ${nt(extra)}，所以湊到 5 公斤比較划算（4 公斤 ${nt(shipFee({ kind: "intl", kg: 4 }))}，5 公斤 ${nt(shipFee({ kind: "intl", kg: 5 }))}）。</p>
          <div class="notice notice-action">${icon("ticket")}<span>會員每個月有運費券，出貨時自動折抵：一般會員 ${TIERS.gen.coupons.dom} 張國內；VIP ${TIERS.vip.coupons.dom} 張國內＋${TIERS.vip.coupons.intl} 張國際。</span></div>
        </div>`)}

      ${sec("pay", "五、付款", "轉帳或 LINE Pay，付完回報後五碼", 5, html`
        <div class="card card-pad col g4">
          <div class="grid-2 hp-pays">
            <div class="kpi card-flat">${icon("card")}<span class="t-caption t-strong">銀行轉帳</span><span class="kpi-label">送出訂單後會看到帳號</span></div>
            <div class="kpi card-flat">${icon("coin")}<span class="t-caption t-strong">LINE Pay</span><span class="kpi-label">送出訂單後照說明付</span></div>
          </div>
          <div class="hp-five" role="img" aria-label="帳號的最後五個數字就是後五碼">
            <span class="t-micro t-2">你轉出的帳號</span>
            <span class="hp-acct num"><i>•••</i><i>••••</i><i>••</i><b>12345</b></span>
            <span class="t-micro t-strong t-action">最後這五個數字，就是「後五碼」</span>
          </div>
          <p class="t-caption">付完到訂單裡填後五碼，我們才對得出這筆錢是你付的。<b>確認收款後才算進湊單進度。</b></p>
        </div>`)}

      ${sec("member", "六、會員", "差在門檻、價格和運費券", 6, html`
        <div class="hp-tiers">
          ${tierCol("none", "免費", "不用加入", [`整張訂單滿 ${nt(NON_MIN)}`, "一般價", "沒有運費券"])}
          ${tierCol("gen", nt(plan("gen").price), `每${plan("gen").per}`, [`混搭滿 ${GEN_MIN_QTY} 件，不看金額`, "一般價", `每月 ${TIERS.gen.coupons.dom} 張國內運費券`])}
          ${tierCol("vip", nt(plan("vip").price), `每${plan("vip").per}`, ["沒有門檻，1 件也能買", "VIP 價，每件更便宜", `每月 ${TIERS.vip.coupons.dom}＋${TIERS.vip.coupons.intl} 張運費券`])}
        </div>
        <button class="btn btn-soft" type="button" @click=${() => nav.push("member")}>${icon("crown")}看會員方案</button>`)}

      ${sec("defect", "七、收到有問題", "3 天內跟我們說，記得錄開箱影片", 7, html`
        <div class="grid-2">
          <div class="card kpi">${icon("calendar")}<span class="t-name t-strong">收到 3 天內</span><span class="kpi-label">跟我們說哪裡有問題</span></div>
          <div class="card kpi">${icon("camera")}<span class="t-name t-strong">附開箱影片</span><span class="kpi-label">拆箱的時候記得錄</span></div>
        </div>
        <p class="t-caption t-2">把開箱影片和哪裡有問題，用 LINE 傳給我們，我們幫你處理。</p>`)}

      ${sec("contact", "八、找我們", "還是不確定？直接問", 8, html`
        <div class="card card-pad row g4">
          <div class="col g1 grow"><span class="t-micro t-2">ZOARÉ 官方 LINE</span><b class="t-title num">${LINE_ID}</b></div>
          <button class="btn btn-line shrink0" type="button" @click=${() => openLineSheet()}>${icon("chat")}用 LINE 找我們</button>
        </div>`)}`,
  });

  showFee(kg, false);
  showDemo();
  const demoTimer = reduced() ? 0 : setInterval(() => { demoAt = (demoAt + 1) % DEMO.length; showDemo(); }, 1600);
  el.onDestroy = () => clearInterval(demoTimer);
  return el;
}
