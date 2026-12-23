// 調度台 — 後台｜客人：名單（買了多少、什麼會員）和購物車還沒結帳的
// 點一位看他的訂單、改會員。會員一次開一個月，從今天算。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { md, nt, num, rel } from "../core/format.js";
import { office, CMD, TIERS, act, setTier, ms, rowsOf, dueCarts, remindCarts, STAGES } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper, ask } from "./office-ui.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

const PAGE = 40;
const tierName = (id) => (TIERS.find((t) => t[0] === id) || TIERS[0])[1];
const NOTE = { none: "批發一次要滿 NT$3,000", member: "NT$100 一個月，21 件起", vip: "NT$1,000 一個月，價格最低" };

/** 改會員：選好按下去就生效，不會通知客人 */
function askTier(c) {
  let pick = c.tier, box;
  const draw = () => mount(box, TIERS.map(([id, name]) => html`<button class="choice ${id === pick ? "is-on" : ""}" type="button" aria-pressed=${String(id === pick)} @click=${() => { pick = id; draw(); }}><b class="t-name">${name}</b><span class="t-caption">${NOTE[id]}</span></button>`));
  return ask({
    title: `${c.name}的會員`,
    body: html`<div class="choices" ref=${(x) => { box = x; draw(); }}></div><p class="t-caption">設成會員，從今天算一個月。</p>`,
    line: false,
    yes: "改好了",
    go: () => setTier(c.uid, pick),
    done: `${c.name}改成${tierName(pick)}了`,
  }).then((r) => r);
}

/** 一位客人：買了多少、他的訂單 */
function openOne(c, d) {
  const rows = rowsOf(d).filter((r) => r.o.uid === c.uid), cart = (d.carts || []).find((x) => x.uid === c.uid);
  const s = openSheet({
    title: c.name,
    body: html`<dl class="of-kv">
        <div><dt>會員</dt><dd>${tierName(c.tier)}${c.until && c.tier !== "none" ? `，到 ${c.until}` : ""}</dd></div>
        <div><dt>買過</dt><dd>${num(c.orders)} 筆，付了 ${nt(c.spent)}</dd></div>
        ${cart ? html`<div><dt>購物車</dt><dd>${num(cart.qty)} 件，${nt(cart.total)}</dd></div>` : null}</dl>
      ${rows.length ? html`<div class="list">${rows.slice(0, 12).map(({ o, stage }) => html`<button class="list-row" type="button" @click=${() => { s.close(); nav.push("order", { id: o.id }); }}><span class="col grow"><b class="t-name">${STAGES[stage].label}　${nt(o.total)}</b><span class="t-caption">${md(ms(o.at))}・${o.id}</span></span>${icon("chev-r", "chev")}</button>`)}</div>` : html`<p class="t-body">最近沒有訂單。</p>`}`,
    foot: html`<button class="btn btn-dark" type="button" @click=${() => { s.close(); askTier(c); }}>改會員</button>`,
  });
}

const remind = (c) => ask({
  title: `提醒${c.name}結帳？`,
  body: `購物車裡有 ${num(c.qty)} 件，${nt(c.total)}，${rel(c.at)}放的。`,
  line: "會傳 LINE：購物車還有東西沒結帳",
  yes: "提醒他",
  go: () => act(CMD.cart(c.uid), { cart: c.uid }),
  done: `提醒${c.name}了`,
});

/** 還沒提醒過的，一次全部提醒 */
const remindAll = (list) => ask({
  title: `提醒 ${list.length} 位結帳？`,
  body: `${list.slice(0, 5).map((c) => c.name).join("、")}${list.length > 5 ? `，還有 ${list.length - 5} 位` : ""}。提醒過的、剛放進購物車不到一小時的，不會再傳。`,
  line: "會傳 LINE 給這幾位，傳出去收不回來",
  yes: "提醒他們",
  go: () => remindCarts(list),
  done: (r) => r.text,
});

export default function PeopleScreen({ params: p }) {
  p.q = p.q || "";
  let host, shown = PAGE, input, find;
  const seg = Seg(["名單", "還沒結帳"], p.tab === "carts" ? 1 : 0, (i) => { p.tab = i ? "carts" : ""; find.hidden = !!i; draw(office.get().data); el.scrollEl.scrollTop = 0; }, "看名單，還是購物車還沒結帳的");
  const el = Screen({
    title: "客人", desk: true, back: true, className: "of-screen", right: html`${DemoTag()}${FreshBtn()}`,
    mast: html`<div class="of-find">${seg}<label class="search" hidden=${p.tab === "carts"} ref=${(x) => { find = x; }}>${icon("search")}<input type="search" enterkeyhint="search" placeholder="客人的 LINE 名字" aria-label="找客人" value=${p.q} ref=${(x) => { input = x; }} @input=${() => { p.q = input.value; shown = PAGE; draw(office.get().data); }}></label></div>`,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  const Row = (c, d) => html`<button class="list-row" type="button" @click=${() => openOne(c, d)}><span class="col grow"><b class="t-title clamp-1">${c.name}</b><span>${c.orders ? `${num(c.orders)} 筆・最近 ${md(ms(c.last))}` : "還沒下過單"}</span></span>
    ${c.tier === "none" ? null : html`<span class="badge ${c.tier === "vip" ? "badge-vip" : ""}">${tierName(c.tier)}</span>`}<b class="t-name nowrap of-spent">${nt(c.spent)}</b></button>`;
  const Cart = (c) => html`<li>${Paper(html`<div class="of-ship"><span class="col grow"><b class="t-heading">${c.name}</b><span>${rel(c.at)}放的・${num(c.qty)} 件</span></span><b class="t-heading nowrap">${nt(c.total)}</b></div>
    <p class="t-caption">${c.lines.slice(0, 3).map((l) => `${l.n} ×${l.q}`).join("、")}${c.lines.length > 3 ? `，還有 ${c.lines.length - 3} 樣` : ""}</p>
    <button class="btn btn-ghost" type="button" disabled=${!!c.reminded} aria-label=${`提醒${c.name}結帳`} @click=${() => remind(c)}>${c.reminded ? "提醒過了" : "提醒他結帳"}</button>`)}</li>`;

  function draw(d) {
    if (!d) return;
    const carts = p.tab === "carts", list = carts ? [...(d.carts || [])].sort((a, b) => b.total - a.total) : (d.customers || []).filter((c) => c.name.toLowerCase().includes(p.q.trim().toLowerCase()));
    paint(host, JSON.stringify([carts, shown, list, d.orders.length]), () => (list.length
      ? carts ? html`<section class="of-part">${dueCarts(d).length > 1 ? html`<button class="btn btn-dark btn-block of-all" type="button" @click=${() => remindAll(dueCarts(office.get().data))}>${icon("bell")}一次提醒 ${dueCarts(d).length} 位</button>` : null}<ul class="of-stack">${list.map(Cart)}</ul></section>`
        : html`<section class="section pg-paper of-people"><div class="list is-plain">${list.slice(0, shown).map((c) => Row(c, d))}</div>
          ${list.length > shown ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>再看 ${Math.min(PAGE, list.length - shown)} 位</button>` : null}</section>`
      : html`<section class="of-part">${Paper(html`<p class="t-heading">${carts ? "沒有還沒結帳的購物車" : p.q ? `找不到「${p.q}」` : "還沒有客人"}</p>`, { cls: "of-blank" })}</section>`));
  }
  return live(el, host, draw);
}
