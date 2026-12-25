// 調度台 — 後台｜客人：名單（買了多少、什麼會員）和購物車還沒結帳的
// 點一位看他的訂單、改會員。會員一次開一個月，從今天算。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { sp } from "../core/format.js";
import { office, dueCarts } from "../data/office.js";
import { live, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { PEOPLE, cartRow, cartsIn, moreSay, peopleIn, peopleNone, personOf, personRow, remindSay } from "./officesay.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

const { page: PAGE } = PEOPLE;

/** 一位客人：買了多少、他的訂單 */
function openOne(c, d) {
  const x = personOf(d, c);
  const s = openSheet({
    title: c.name,
    body: html`<dl class="cc-kv">${x.kv.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      ${x.rows.length ? html`<div class="list">${x.rows.map((o) => html`<button class="list-row" type="button" @click=${() => { s.close(); nav.push("order", { id: o.id }); }}><span class="col grow"><b class="t-name">${o.name}</b><span class="t-caption">${o.text}</span></span>${icon("chev-r", "chev")}</button>`)}</div>` : html`<p class="t-body">${PEOPLE.none}</p>`}`,
    foot: html`<button class="btn btn-dark" type="button" @click=${() => { s.close(); ask("tier", c); }}>${PEOPLE.tier}</button>`,
  });
}

export default function PeopleScreen({ params: p }) {
  p.q = p.q || "";
  let host, shown = PAGE, input, find;
  const seg = Seg(PEOPLE.tabs, p.tab === "carts" ? 1 : 0, (i) => { p.tab = i ? "carts" : ""; find.hidden = !!i; draw(office.get().data); el.scrollEl.scrollTop = 0; }, "看名單，還是購物車還沒結帳的");
  const el = Screen({
    title: PEOPLE.title, back: true, right: html`${DemoTag()}${FreshBtn()}`,
    mast: html`<div class="of-find">${seg}<label class="search" hidden=${p.tab === "carts"} ref=${(x) => { find = x; }}>${icon("search")}<input type="search" enterkeyhint="search" placeholder=${PEOPLE.find} aria-label="找客人" value=${p.q} ref=${(x) => { input = x; }} @input=${() => { p.q = input.value; shown = PAGE; draw(office.get().data); }}></label></div>`,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  const Row = (c, d) => { const x = personRow(c); return html`<button class="list-row" type="button" @click=${() => openOne(c, d)}><span class="col grow"><span class="of-person"><b class="t-title clamp-1">${x.name}</b>${x.tier ? html`<span class="tag ${x.vip ? "tag-vip" : ""}">${x.tier}</span>` : null}</span><span>${x.text}</span></span>
    <b class="t-name nowrap">${x.sum}</b></button>`; };
  const Cart = (c) => { const x = cartRow(c); return html`<li class="of-cart"><div class="of-o-top"><b class="t-title clamp-1">${x.name}</b><b class="t-name nowrap of-sum">${x.sum}</b></div>
    <span class="of-o-sub">${sp(x.when)}・${x.n}</span>
    <div class="of-cart-f"><p class="clamp-2">${x.text}</p>
      <button class="btn btn-soft" type="button" disabled=${x.off} aria-label=${`提醒${x.name}結帳`} @click=${() => ask("cart", c)}>${x.btn}</button></div></li>`; };

  function draw(d) {
    if (!d) return;
    const carts = p.tab === "carts", list = carts ? cartsIn(d) : peopleIn(d, p.q), due = dueCarts(d).length, more = carts ? "" : moreSay(list.length, shown, PAGE, "位");
    paint(host, JSON.stringify([carts, shown, list, d.orders.length]), () => (list.length
      ? carts ? html`<section class="section part">${due > 1 ? html`<button class="btn btn-dark btn-lg btn-block" type="button" @click=${() => ask("carts", dueCarts(office.get().data))}>${icon("bell")}${remindSay(due)}</button>` : null}<ul class="of-carts">${list.map(Cart)}</ul></section>`
        : html`<section class="section of-people"><div class="list is-plain">${list.slice(0, shown).map((c) => Row(c, d))}</div>
          ${more ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>${more}</button>` : null}</section>`
      : html`<div class="empty"><p class="t-title">${peopleNone(carts, p.q)}</p></div>`));
  }
  return live(el, host, draw);
}
