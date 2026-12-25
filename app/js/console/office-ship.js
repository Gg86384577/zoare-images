// 調度台 — 後台｜寄貨：東西到齊的一張一列，按「寄出」；也可以整批複製去賣貨便建單，拿到代碼再整批貼回來
// 下面是在等客人說要不要先寄的，還有不用湊單、要跟廠商調貨的。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { orderOf, office, shipSheet } from "../data/office.js";
import { live, FreshBtn, DemoTag, ask, press, Thumbs } from "./office-ui.js";
import { SHIP, bulkSay, shipNow, shipOf } from "./officesay.js";
import { paint, setText } from "./inbox.js";

/** 一張要寄的：誰、寄什麼、寄到哪、按「寄出」 */
const One = (x) => html`<li class="of-ship"><button class="col" type="button" @click=${() => nav.push("order", { id: x.o.id })}><b class="t-title clamp-1">${x.o.name}</b><span class="t-caption t-2">${x.text}</span>${Thumbs(x.items, 4)}</button>
    ${x.word ? html`<button class="btn btn-soft" type="button" aria-label=${`${x.o.name}的，${x.word}`} @click=${() => press(shipNow(orderOf(office.get().data, x.o.id) || x.o, x.direct))}>${x.word}</button>` : icon("chev-r", "chev")}</li>`;
const Part = (title, list, { at = "", head = null } = {}) => html`<section class="section part" data-part=${at}><div class="section-head"><h2 class="t-h1">${title}<span class="cx-n">${list.length}</span></h2></div>${head}<ul class="of-ships">${list.map(One)}</ul></section>`;

export default function ShipScreen({ params }) {
  let host, say, jumped = false;
  const el = Screen({ title: SHIP.title, sub: html`<span ref=${(x) => { say = x; }}>${SHIP.say}</span>`, back: true, right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });

  function draw(d) {
    const p = shipOf(d), all = [p.ready, p.direct, p.hold], [head, text, copy, paste] = SHIP.bulk;
    setText(say, p.say);
    paint(host, JSON.stringify([all.map((l) => l.map((x) => x.o)), d.pools?.ready, d.pools?.hold]), () => html`
      ${p.ready.length ? Part(SHIP.ready, p.ready, { head: p.bulk > 1 ? html`<div class="soft-box of-bulk"><p class="t-caption"><b>${head}</b>${text}</p>
            <div class="row g3"><button class="btn" type="button" @click=${() => copyText(shipSheet(d), bulkSay(p.bulk))}>${icon("copy")}${copy}</button><button class="btn" type="button" @click=${() => ask("many")}>${paste}</button></div></div>` : null })
        : html`<section class="section part"><div class="soft-box"><p class="t-title">${SHIP.none[0]}</p><p class="t-caption t-2">${SHIP.none[1]}</p></div></section>`}
      ${p.direct.length ? Part(SHIP.direct, p.direct) : null}
      ${p.hold.length ? Part(SHIP.hold, p.hold, { at: "hold" }) : null}`);
    if (params.at === "hold" && !jumped) { jumped = true; requestAnimationFrame(() => host.querySelector('[data-part="hold"]')?.scrollIntoView({ block: "start" })); }
  }
  return live(el, host, draw);
}
