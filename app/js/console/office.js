// 調度台 — 後台：客人的訂單現在卡在哪、輪到你做什麼。跟原本的商家後台是同一份訂單（js/data/office.js）
// 最上面一塊淡色放最急的那一件；下面全白：四個入口 → 其他等你做的，一種一列 → 在等別人的 → 這個月賣多少 → 其他
// 寫什麼字、放哪幾件在 officesay.js（iPhone 也用那一份）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { SectionHead } from "../core/section.js";
import { Yen, fitYen, Stamp } from "../core/print.js";
import { office, refresh, todoOf, waitOf, rowsOf, oldLinks, demoOrder, orderOf, isDemo, wishesOf } from "../data/office.js";
import { live, FreshBtn, DemoTag } from "./office-ui.js";
import { HOME, OLD, TRY, heroOf, peekOf, restOf, tilesOf, todoRow, trySay } from "./officesay.js";
import { Bars } from "./office-sales.js";
import { paint } from "./inbox.js";

const go = (x) => nav.push(...x);

/** 最急的那一件：一個大數字、一句話、一顆黑的按鈕。沒有要做的就說做完了；有資料沒讀到的時候不能說做完了 */
function Hero(x) {
  if (!x.n) {
    return html`<header class="mast pg-cover grain ov-hero of-hero"><h1 class="mast-t fx-print" data-title>${x.word}</h1>
      <p class="of-hero-t">${x.text}</p>
      ${x.miss ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => refresh()}>${x.btn}${icon("refresh")}</button>` : Stamp(x.stamp, { size: "sm", ink: true, tilt: -5 })}</header>`;
  }
  return html`<header class="mast pg-cover grain ov-hero of-hero">
    <h1 class="ov-say fx-print" data-title aria-label=${`${x.n} ${x.word}`}><b class="fat ov-n" aria-hidden="true">${x.n}</b><span class="ov-w" aria-hidden="true">${x.word}</span></h1>
    <p class="of-hero-t">${x.text}${x.sum ? html`。<b>共 ${x.sum}</b>` : null}</p>
    <button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => go(x.go)}>${x.btn}${icon("arrow-r")}</button>
  </header>`;
}

/** 四個入口，下面寫現在有幾件 */
const Tiles = (d) => html`<div class="section of-tiles fx-stagger">${tilesOf(d).map((t) => html`<button class="of-tile" type="button" @click=${() => nav.push(t.route)}>
    ${icon(t.icon)}<b>${t.name}</b><span class="num">${t.say ? html`<span class="sr-only">${t.say}有</span>` : null}${t.n}</span></button>`)}</div>`;

/** 一種事一列：幾件、什麼事、一句話 */
const Todo = (x) => html`<button class="list-row of-todo" type="button" @click=${() => go(x.go)}>
  <b class=${`fat of-num ${x.cls}`} aria-hidden="true">${x.n}</b><span class="col grow"><b class="t-title"><span class="sr-only">${x.say}</span>${x.word}</b><span class="t-caption t-2">${x.text}</span></span>${icon("chev-r", "chev")}</button>`;
const Todos = (title, list) => html`<section class="section part" aria-label=${title}>${SectionHead(title)}<div class="list">${list.map((x) => Todo(todoRow(x)))}</div></section>`;

/** 這個月賣多少：點了看營業額 */
function Sales(d) {
  const m = peekOf(d);
  return html`<section class="section part" aria-label=${HOME.sold}>${SectionHead(HOME.sold)}
    <button class="soft-box of-peek" type="button" @click=${() => nav.push("sales")}>
      <span class="row between g4">${Yen(m.rev, { size: fitYen(m.rev, 262, 46) })}${icon("chev-r", "chev")}</span>
      <span class="of-facts">${m.facts.map(([k, v]) => html`<span>${k}<b>${v}</b></span>`)}</span>
      ${Bars(m.days, { still: true })}
    </button></section>`;
}

/** 最下面：不用每天看的 */
function Rest(d) {
  const old = oldLinks(), inside = (ic, title, text, end) => html`${icon(ic)}<span class="col grow"><b class="t-title">${title}</b><span class="t-caption t-2">${text}</span></span>${icon(end, "chev")}`;
  return html`<section class="section part of-rows" aria-label=${HOME.rest}>${SectionHead(HOME.rest)}<div class="list">
      ${restOf(d).map(([route, ...x]) => html`<button class="list-row" type="button" @click=${() => nav.push(route)}>${inside(...x, "chev-r")}</button>`)}
      ${old ? OLD.map(([k, ...x]) => html`<a class="list-row" href=${old[k]} target="_blank" rel="noopener">${inside(...x, "arrow-ur")}</a>`) : null}
      ${isDemo ? html`<button class="list-row" type="button" @click=${tryOrder}>${inside("cart", TRY.title, TRY.text, "plus")}</button>` : null}
    </div>
    ${isDemo ? html`<p class="t-caption t-2">${TRY.note}</p>` : null}</section>`;
}
async function tryOrder() {
  const id = await demoOrder(), o = orderOf(office.get().data, id);
  if (o) toast(trySay(o), { icon: "cart", action: TRY.go, onAction: () => nav.push("order", { id }) });
}

export default function OfficeScreen() {
  let hero, main;
  const el = Screen({
    title: HOME.title,
    mast: "own",
    pg: "cover",
    root: true,
    className: "of-home",
    left: html`<span class="of-state">${DemoTag()}<span data-fresh-text></span></span>`,
    right: FreshBtn(),
    body: html`<div ref=${(x) => { hero = x; }}></div><div ref=${(x) => { main = x; }}></div>`,
  });

  function draw(d) {
    const list = todoOf(d), wait = waitOf(d), wish = wishesOf(d);
    paint(hero, JSON.stringify([list[0] || 0, !!d.warn]), () => Hero(heroOf(d)));
    paint(main, JSON.stringify([list, wait, d.stats, d.daily, rowsOf(d).length, (d.customers || []).length, wish.open.length, wish.all.length]), () => html`
      ${Tiles(d)}
      ${list.length > 1 ? Todos(HOME.todo, list.slice(1)) : null}
      ${wait.length ? Todos(HOME.wait, wait) : null}
      ${Sales(d)}
      ${Rest(d)}`);
  }
  return live(el, main, draw, { top: hero });
}
