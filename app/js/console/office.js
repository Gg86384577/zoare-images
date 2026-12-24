// 調度台 — 後台：客人的訂單現在卡在哪、輪到你做什麼。跟原本的商家後台是同一份訂單（js/data/office.js）
// 最上面一塊淡色放最急的那一件；下面全白：四個入口 → 其他等你做的，一種一列 → 在等別人的 → 這個月賣多少 → 其他

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { SectionHead } from "../core/section.js";
import { nt, num } from "../core/format.js";
import { Yen, fitYen, Stamp } from "../core/print.js";
import { office, refresh, todoOf, waitOf, rowsOf, salesOf, daysOf, oldLinks, demoOrder, orderOf, isDemo, STAGES, wishesOf } from "../data/office.js";
import { live, FreshBtn, DemoTag } from "./office-ui.js";
import { Bars } from "./office-sales.js";
import { paint } from "./inbox.js";

/** 最急的那一件，按鈕上寫的字 */
const VERB = { check: "去對帳", refund: "去退款", match: "去對單", ship: "去寄貨", po: "去叫貨", direct: "看要調哪些", buy: "去買", pack: "去傳資源包", wish: "去看許願", intl: "去填運費", diff: "去處理", mem: "去標記", cost: "去填進價" };

const go = ([route, params]) => nav.push(route, params);

/** 最急的那一件：一個大數字、一句話、一顆黑的按鈕。沒有要做的就說做完了；有資料沒讀到的時候不能說做完了 */
function Hero(x, miss) {
  if (!x) {
    return html`<header class="mast pg-cover grain ov-hero of-hero"><h1 class="mast-t fx-print" data-title>${miss ? "有些資料沒讀到" : "都處理完了"}</h1>
      <p class="of-hero-t">${miss ? "還不知道有沒有要處理的，再更新一次看看。" : "有新的單、有人付款，這裡會告訴你。"}</p>
      ${miss ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => refresh()}>再更新一次${icon("refresh")}</button>` : Stamp("收工", { size: "sm", ink: true, tilt: -5 })}</header>`;
  }
  return html`<header class="mast pg-cover grain ov-hero of-hero">
    <h1 class="ov-say fx-print" data-title aria-label=${`${x.n} ${x.unit}${x.word}`}><b class="fat ov-n" aria-hidden="true">${x.n}</b><span class="ov-w" aria-hidden="true">${x.unit}${x.word}</span></h1>
    <p class="of-hero-t">${x.text}${x.sum ? html`。<b>共 ${nt(x.sum)}</b>` : null}</p>
    <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => go(x.go)}>${VERB[x.id]}${icon("arrow-r")}</button>
  </header>`;
}

/** 四個入口，下面寫現在有幾件 */
function Tiles(d) {
  const rows = rowsOf(d), n = (...s) => rows.filter((r) => s.includes(r.stage)).length;
  const open = rows.filter((r) => ["me", "them"].includes(STAGES[r.stage].who)).length;
  return html`<div class="section of-tiles fx-stagger">${[
    ["orders", "訂單", "receipt", open, "筆", "還沒完成的"],
    ["pools", "叫貨", "layers", (d.pools?.list || []).length, "組", "正在湊單的"],
    ["ship", "寄貨", "truck", n("ship", "direct"), "筆", "可以寄的"],
    ["people", "客人", "users", (d.customers || []).length, "位", ""],
  ].map(([route, label, ic, count, unit, say]) => html`<button class="of-tile" type="button" @click=${() => nav.push(route)}>
    ${icon(ic)}<b>${label}</b><span class="num">${say ? html`<span class="sr-only">${say}有</span>` : null}${num(count)} ${unit}</span></button>`)}</div>`;
}

/** 一種事一列：幾件、什麼事、一句話 */
const Todo = (x) => html`<button class="list-row of-todo" type="button" @click=${() => go(x.go)}>
  <b class=${`fat of-num ${x.cls || ""}`} aria-hidden="true">${x.n}</b><span class="col grow"><b class="t-title"><span class="sr-only">${x.n} ${x.unit || "筆"}</span>${x.word}</b><span class="t-caption t-2">${x.text}${x.sum ? `・${nt(x.sum)}` : ""}</span></span>${icon("chev-r", "chev")}</button>`;
const Todos = (title, list) => html`<section class="section part" aria-label=${title}>${SectionHead(title)}<div class="list">${list.map(Todo)}</div></section>`;

/** 這個月賣多少：點了看營業額 */
function Sales(d) {
  const m = salesOf(d), t = salesOf(d, "today"), days = daysOf(d), y = days.at(-2)?.v || 0;
  return html`<section class="section part" aria-label="這個月賣了">${SectionHead("這個月賣了")}
    <button class="soft-box of-peek" type="button" @click=${() => nav.push("sales")}>
      <span class="row between g4">${Yen(m.rev, { size: fitYen(m.rev, 262, 46) })}${icon("chev-r", "chev")}</span>
      <span class="of-facts">${[["淨利約", m.profit], ["今天", t.rev], ["昨天", y]].map(([k, v]) => html`<span>${k}<b>${nt(v)}</b></span>`)}</span>
      ${Bars(days, { still: true })}
    </button></section>`;
}

export default function OfficeScreen() {
  let hero, main;
  const el = Screen({
    title: "後台",
    mast: "own",
    pg: "cover",
    root: true,
    className: "of-home",
    left: html`<span class="of-state">${DemoTag()}<span data-fresh-text></span></span>`,
    right: FreshBtn(),
    body: html`<div ref=${(x) => { hero = x; }}></div><div ref=${(x) => { main = x; }}></div>`,
  });

  function draw(d) {
    const list = todoOf(d), wait = waitOf(d);
    paint(hero, JSON.stringify([list[0] || 0, !!d.warn]), () => Hero(list[0], !!d.warn));
    const wish = wishesOf(d);
    paint(main, JSON.stringify([list, wait, d.stats, d.daily, rowsOf(d).length, (d.customers || []).length, wish.open.length, wish.all.length]), () => html`
      ${Tiles(d)}
      ${list.length > 1 ? Todos("其他等你做的", list.slice(1)) : null}
      ${wait.length ? Todos("在等別人", wait) : null}
      ${Sales(d)}
      ${Rows(wish)}`);
  }

  /** 最下面：不用每天看的 */
  function Rows(wish) {
    const old = oldLinks();
    return html`<section class="section part of-rows" aria-label="其他">${SectionHead("其他")}<div class="list">
      <button class="list-row" type="button" @click=${() => nav.push("wishes")}>${icon("star")}<span class="col grow"><b class="t-title">客人的許願</b><span class="t-caption t-2">${wish.open.length ? `${num(wish.open.length)} 個還沒有結果` : "客人想要什麼、大概幾個、什麼時候訂"}</span></span>${icon("chev-r", "chev")}</button>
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

  return live(el, main, draw, { top: hero });
}
