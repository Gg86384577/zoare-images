// 調度台 — 後台｜叫貨：哪一組湊滿了可以叫、哪一組還差多少、叫了的到了沒、花了多少
// 湊滿的排最上面、淡黃色的一塊；其他一組一列。點了看要叫哪些貨。金額是進價，只有你看得到。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { Pic } from "../core/shot.js";
import { live, FreshBtn, DemoTag, press } from "./office-ui.js";
import { POOLS, poolsOf } from "./officesay.js";
import { paint, setText } from "./inbox.js";

/** 一組一列：商品、名字、還差多少、湊到幾成。滿的用淡黃的一塊；不用湊的寫幾件 */
const Pool = (p) => html`<li><button class="of-pool ${p.full ? "soft-box pg-lemon" : ""}" type="button" @click=${() => nav.push("pool", { m: p.m })}>
    ${p.first ? Pic(p.first) : html`<span class="thumb of-nopic">${icon("box")}</span>`}
    <span class="col"><b class="t-title clamp-2">${p.name}</b><span class="t-caption t-2">${p.text}</span>${p.code ? html`<span class="t-caption t-2">${p.code}</span>` : null}</span>
    <b class="fat of-pct">${p.n}<small>${p.unit}</small></b>
    ${p.direct ? null : html`<span class="progress"><i style=${`--v:${p.pct}`}></i></span>`}
    ${p.tip ? html`<span class="of-tip">${p.tip}</span>` : null}</button></li>`;

/** 叫了的一批：還沒到的可以按「到貨了」，到了的填實際花多少 */
const Batch = (b) => html`<li class="list-row of-batch"><span class="col grow"><b class="t-title">${b.name}</b>
      <span>${b.text}</span>
      <span>${b.cost}</span></span>
    <button class="btn btn-soft" type="button" aria-label=${b.say} @click=${() => press(b)}>${b.btn}</button></li>`;

export default function PoolsScreen({ params }) {
  let host, say, jumped = false;
  const el = Screen({ title: POOLS.title, sub: html`<span ref=${(x) => { say = x; }}>${POOLS.say}</span>`, back: true, right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });
  function draw(d) {
    const p = poolsOf(d);
    setText(say, p.say);
    const Part = (title, n, list, cls = "") => (list.length ? html`<section class="section part"><div class="section-head"><h2 class="t-h1">${title}${n ? html`<span class="cx-n">${n}</span>` : null}</h2></div><ul class="of-pools ${cls}">${list.map(Pool)}</ul></section>` : null);
    paint(host, JSON.stringify([d.pools?.list, d.pools?.batches]), () => html`
      ${Part(POOLS.full, p.full.length, p.full, "is-full")}
      ${Part(POOLS.rest, p.rest.length, p.rest)}
      ${Part(POOLS.direct, "", p.direct)}
      ${p.none ? html`<section class="section part"><div class="soft-box"><p class="t-title">${POOLS.none[0]}</p><p class="t-caption t-2">${POOLS.none[1]}</p></div></section>` : null}
      <section class="section part" data-batches>${SectionHead(POOLS.batches[0], { sub: POOLS.batches[1] })}
        ${p.batches.length ? html`<ul class="list">${p.batches.map(Batch)}</ul>` : html`<div class="soft-box"><p class="t-caption t-2">${POOLS.never}</p></div>`}</section>`);
    if (params.at === "batches" && !jumped) { jumped = true; requestAnimationFrame(() => host.querySelector("[data-batches]")?.scrollIntoView({ block: "start" })); }
  }
  return live(el, host, draw);
}
