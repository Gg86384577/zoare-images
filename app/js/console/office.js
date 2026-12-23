// 調度台 — 後台：客人的訂單現在卡在哪、輪到你做什麼。跟原本的商家後台是同一份訂單（js/data/office.js）
// 由上到下：最急的那一件（最大）→ 訂單、叫貨、寄貨、客人四個入口 → 其他等你做的，一種一條 → 在等別人的 → 這個月賣多少 → 收款資料

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { nt, num } from "../core/format.js";
import { Yen, fitYen, Stamp } from "../core/print.js";
import { office, refresh, todoOf, waitOf, rowsOf, salesOf, daysOf, oldLinks, demoOrder, orderOf, isDemo, STAGES } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper } from "./office-ui.js";
import { Bars } from "./office-sales.js";
import { paint } from "./inbox.js";

/** 最急的那一件，按鈕上寫的字 */
const VERB = { check: "去對帳", refund: "去退款", match: "去對單", ship: "去寄貨", po: "去叫貨", direct: "看要調哪些", buy: "去買", pack: "去傳資源包", intl: "去填運費", diff: "去處理", mem: "去標記", cost: "去填進價" };
/** 大字照字數縮，兩位數的數字旁邊位置更少 */
const wordSize = (word, n) => { const room = n > 9 ? 226 : 262, w = [...word].length; return Math.min(53, Math.floor(room / (w * 0.965))); };

const go = ([route, params]) => nav.push(route, params);

function Hero(top, miss) {
  if (!top && miss) {      // 有資料沒讀到，不能說都處理完了
    return html`<header class="ov-hero of-hero"><h1 class="ov-say fx-print" data-title><span class="ov-w is-calm"><span>有些資料</span><span>沒讀到</span></span></h1>
      <p class="of-hero-t">還不知道有沒有要處理的，再更新一次看看。</p><button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => refresh()}>再更新一次${icon("refresh")}</button></header>`;
  }
  if (!top) {
    return html`<header class="ov-hero of-hero"><h1 class="ov-say fx-print" data-title><span class="ov-w is-calm"><span>都處理</span><span>完了</span></span></h1>
      <span class="of-calm">${Stamp("收工", { size: "lg", ink: true })}</span><p class="of-hero-t">有新的單、有人付款，這裡會告訴你。</p></header>`;
  }
  return html`<header class="ov-hero of-hero">
    <h1 class="ov-say fx-print" data-title aria-label=${`${top.n} ${top.unit}${top.word}`}><b class=${`fat ov-n ${top.n > 9 ? "is-2" : ""}`} aria-hidden="true">${top.n}</b><span class="ov-w" aria-hidden="true" style=${`font-size:${wordSize(top.word, top.n)}px`}><span>${top.unit}</span><span>${top.word}</span></span></h1>
    <p class="of-hero-t">${top.text}${top.sum ? html`。<b>共 ${nt(top.sum)}</b>` : null}</p>
    <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => go(top.go)}>${VERB[top.id]}${icon("arrow-r")}</button>
  </header>`;
}

/** 四個入口，數字是現在有幾件 */
function Tiles(d) {
  const rows = rowsOf(d), n = (...s) => rows.filter((r) => s.includes(r.stage)).length;
  const open = rows.filter((r) => ["me", "them"].includes(STAGES[r.stage].who)).length;
  return html`<div class="of-tiles fx-stagger">${[
    ["orders", "訂單", "receipt", open, "還沒完成的"],
    ["pools", "叫貨", "layers", (d.pools?.list || []).length, "正在湊單的廠商"],
    ["ship", "寄貨", "truck", n("ship", "direct"), "可以寄的"],
    ["people", "客人", "users", (d.customers || []).length, ""],
  ].map(([route, label, ic, count, say]) => html`<button class="of-tile pg-paper" type="button" @click=${() => nav.push(route)}>
    <b class="fat">${num(count)}</b>${icon(ic)}<span>${label}${say ? html`<span class="sr-only">，${say}</span>` : null}</span></button>`)}</div>`;
}

/** 其他等你做的：一種一條滿版的顏色 */
const Band = (x) => html`<button class="of-band pg-${x.pg}" type="button" @click=${() => go(x.go)}>
  <b class=${`fat ${x.n > 9 ? "is-2" : ""}`}>${x.n}</b><span class="col"><b class="t-heading">${x.unit}${x.word}</b><span>${x.text}${x.sum ? `　${nt(x.sum)}` : ""}</span></span>${icon("arrow-r")}</button>`;

const Waits = (list) => html`<section class="of-part"><h2 class="t-h1">在等別人</h2>
  ${Paper(html`<div class="list is-plain">${list.map((x) => html`<button class="list-row of-wait-row" type="button" @click=${() => go(x.go)}>
    <b class="fat">${x.n}</b><span class="col grow"><b class="t-title">${x.unit || "筆"}${x.word}</b><span>${x.text}</span></span>${icon("chev-r", "chev")}</button>`)}</div>`)}</section>`;

/** 這個月賣多少：點了看營業額 */
function Sales(d) {
  const m = salesOf(d), t = salesOf(d, "today"), days = daysOf(d), y = days.at(-2)?.v || 0;
  return html`<button class="section pg-ink of-peek" type="button" @click=${() => nav.push("sales")}>
    <span class="row between"><b class="t-heading">這個月賣了</b>${icon("arrow-r")}</span>
    ${Yen(m.rev, { size: fitYen(m.rev, 330, 96) })}
    <span class="of-peek-p">淨利約 ${nt(m.profit)}　今天 ${nt(t.rev)}　昨天 ${nt(y)}</span>
    ${Bars(days, { still: true })}
  </button>`;
}

export default function OfficeScreen() {
  let hero, main;
  const el = Screen({
    title: "後台",
    mast: "own",
    desk: true,
    root: true,
    className: "of-home",
    left: html`<span class="of-state">${DemoTag()}<span data-fresh-text></span></span>`,
    right: FreshBtn(),
    body: html`<div ref=${(x) => { hero = x; }}></div><div ref=${(x) => { main = x; }}></div>`,
  });

  function draw(d) {
    const list = todoOf(d), wait = waitOf(d);
    paint(hero, JSON.stringify([list[0] || 0, !!d.warn]), () => Hero(list[0], !!d.warn));
    paint(main, JSON.stringify([list, wait, d.stats, d.daily, rowsOf(d).length, (d.customers || []).length]), () => html`
      ${Tiles(d)}
      ${list.length > 1 ? html`<section class="of-bands" aria-label="其他要處理的">${list.slice(1).map(Band)}</section>` : null}
      ${wait.length ? Waits(wait) : null}
      ${Sales(d)}
      ${Rows()}`);
  }

  /** 最下面：不用每天看的 */
  function Rows() {
    const old = oldLinks();
    return html`<section class="section pg-paper of-rows"><div class="list is-plain">
      <button class="list-row" type="button" @click=${() => nav.push("payset")}>${icon("card")}<span class="col grow"><b class="t-title">收款資料、公告</b><span class="t-caption t-2">客人付款時看到的帳號、逛逛那頁的公告</span></span>${icon("chev-r", "chev")}</button>
      ${old ? html`<a class="list-row" href=${old.daigou} target="_blank" rel="noopener">${icon("tag")}<span class="col grow"><b class="t-title">代購商品</b><span class="t-caption t-2">上架、改價、匯率，在代購後台做</span></span>${icon("arrow-ur", "chev")}</a>
        <a class="list-row" href=${old.admin} target="_blank" rel="noopener">${icon("grid")}<span class="col grow"><b class="t-title">原本的後台</b><span class="t-caption t-2">同一份訂單，兩邊都能用</span></span>${icon("arrow-ur", "chev")}</a>` : null}
      ${isDemo ? html`<button class="list-row" type="button" @click=${tryOrder}>${icon("cart")}<span class="col grow"><b class="t-title">假裝有客人下單</b><span class="t-caption t-2">看新的單進來會怎樣（示範才有）</span></span>${icon("plus", "chev")}</button>` : null}
    </div>
    ${isDemo ? html`<p class="t-caption t-2">這裡的客人、金額都是編的。上線後打開，看到的就是你真的訂單。</p>` : null}</section>`;
  }
  async function tryOrder() {
    const id = await demoOrder(), o = orderOf(office.get().data, id);
    if (o) toast(`${o.name}剛下單：${nt(o.total)}`, { icon: "cart", action: "去看", onAction: () => nav.push("order", { id }) });
  }

  // 沒有資料的時候，說明放在最上面那一塊
  return live(el, hero, draw, () => { main.__sig = undefined; main.replaceChildren(); });
}
