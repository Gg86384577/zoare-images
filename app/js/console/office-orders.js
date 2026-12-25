// 調度台 — 後台｜訂單：現在卡在哪一步的，一步一種標籤；可以照平台看，也可以找客人、電話、商品、訂單編號
// 一張單一列，名字旁邊寫現在輪到誰：有顏色的等你做，灰的在等別人。要對帳的直接在這裡按「收到了」。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { office, isDemo } from "../data/office.js";
import { live, FreshBtn, DemoTag, OrderRow } from "./office-ui.js";
import { ORDERS, PLATS, chipsOf, moreSay, ordersNone, ordersOf, stageIn } from "./officesay.js";
import { Seg } from "./modules.js";
import { syncList } from "./inbox.js";

const { page: PAGE } = ORDERS;

export default function OrdersScreen({ params: p }) {
  // 看哪一種、找什麼都記在這一頁的 params，看完一張單回來還在
  p.plat = p.plat || "all"; p.stage = p.stage || "all"; p.q = p.q || "";
  let host, chips, list, foot, note, input, shown = PAGE;
  const again = () => { shown = PAGE; draw(office.get().data); el.scrollEl.scrollTop = 0; };
  const seg = Seg(PLATS.map((x) => x[1]), Math.max(0, PLATS.findIndex((x) => x[0] === p.plat)), (i) => { p.plat = PLATS[i][0]; p.stage = stageIn(office.get().data, p); p.only = ""; again(); }, "看哪一種訂單");
  const el = Screen({
    title: ORDERS.title,
    back: true,
    className: "of-screen",
    right: html`${DemoTag()}${FreshBtn()}`,
    mast: html`<div class="of-find"><label class="search">${icon("search")}<input type="search" enterkeyhint="search" placeholder=${ORDERS.find} aria-label="找訂單" value=${p.q} ref=${(x) => { input = x; }} @input=${() => { p.q = input.value; again(); }}></label>${seg}</div>`,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  const Chip = (c) => html`<button class="chip ${c.on ? "is-on" : ""}" type="button" aria-pressed=${c.say ? null : String(c.on)} aria-label=${c.say || null} @click=${() => { p.stage = c.id; p.only = ""; again(); }}>${c.dot ? html`<i class="dot dot-${c.dot}"></i>` : null}${c.name}${c.say ? icon("x") : html` <span class="num">${c.n}</span>`}</button>`;

  function draw(d) {
    if (!d) return;
    if (!list?.isConnected) {
      mount(host, html`<div class="section sticky-bar of-chips"><div class="chips hscroll" role="group" aria-label="卡在哪一步" ref=${(x) => { chips = x; }}></div></div>
        <p class="of-note" aria-live="polite" ref=${(x) => { note = x; }}></p>
        <ul class="of-list of-orders cx-list" ref=${(x) => { list = x; }}></ul><div class="of-foot" ref=${(x) => { foot = x; }}></div>`);
    }
    const { rows, note: say } = ordersOf(d, p), left = chips.scrollLeft, more = moreSay(rows.length, shown, PAGE, "筆");
    mount(chips, chipsOf(d, p).map(Chip));
    chips.scrollLeft = left;
    if (!draw.once) { draw.once = true; const on = chips.querySelector(".is-on"); if (on) requestAnimationFrame(() => { chips.scrollLeft = on.offsetLeft - 14; }); }
    note.textContent = say;
    syncList(list, rows.slice(0, shown), { key: (r) => r.o.id, sig: (r) => JSON.stringify([r.stage, r.o.total, r.o.qty, r.o.name, r.o.paid5, r.o.lines.map((l) => l.img || l.id)]), render: (r) => OrderRow(r), wrap: () => html`<li></li>` });
    const none = rows.length ? null : ordersNone(p.q, isDemo);
    mount(foot, more ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>${more}</button>`
      : none ? html`<div class="empty"><p class="t-title">${none[0]}</p><p class="t-name">${none[1]}</p></div>` : null);
  }
  return live(el, host, draw);
}
