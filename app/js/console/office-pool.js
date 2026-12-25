// 調度台 — 後台｜一組湊單：湊到多少、要叫哪些貨（可以整份複製給廠商）、誰在等
// 湊滿了：最下面那顆是「叫好貨了」；還沒滿：是「請大家一起湊」。
// 少量叫貨（單一款自己一組、另一個貨源）不發全體邀請；跳樓大拍賣不用湊，付款就能調。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { Pic } from "../core/shot.js";
import { office, poolSheet, poolName } from "../data/office.js";
import { live, goneBlank, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { GONE, POOL, poolIn, poolOf } from "./officesay.js";
import { StateTag } from "./treeview.js";
import { paint } from "./inbox.js";

export default function PoolScreen({ params }) {
  let top, host, foot;
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: poolName(params.m), mast: "own", pg: "cover", back: true, className: "of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { top = x; }}></div><div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar");
  bar.hidden = true;

  function draw(d) {
    const p = poolIn(d, params.m);
    bar.hidden = !p;
    el.classList.toggle("has-cta", !!p);
    if (!p) { goneBlank({ top, host }, GONE.pool, GONE.back); return; }
    const x = poolOf(d, p), now = () => poolIn(office.get().data, params.m) || p;
    paint(foot, JSON.stringify([p.ready, p.pct]), () => x.btns.map((b) => html`<button class="btn ${b.main ? "btn-primary" : "btn-soft"} btn-lg ${x.btns.length > 1 ? "" : "btn-block"}" type="button" @click=${() => ask(b.kind, now())}>${b.label}</button>`));
    paint(top, JSON.stringify([p, d.pools.need]), () => html`<header class="mast pg-cover grain of-top">
      <div class="of-top-k">${StateTag(x.cls, x.tag)}<span>${x.wait}</span></div>
      <h1 class="mast-t" data-title>${x.name}</h1>
      <div class="of-meter"><b class="fat">${x.n}<small>${x.unit}</small></b>
        <span class="of-facts">${x.facts.map(([k, v]) => html`<span>${k}<b>${v}</b></span>`)}</span></div>
      ${x.direct ? null : html`<span class="progress progress-lg ${p.ready ? "" : "is-live"}"><i style=${`--v:${x.pct}`}></i></span>`}
      ${x.from || x.code ? html`<ul class="of-from">
        ${x.from ? html`<li>${icon("truck")}<span>${x.from}</span></li>` : null}
        ${x.code ? html`<li>${icon("eye")}<span>${x.code}</span></li>` : null}</ul>` : null}
    </header>`);
    paint(host, JSON.stringify(p), () => html`
      <section class="section part"><div class="section-head"><h2 class="t-h1">${POOL.items}</h2><button class="sec-more of-h-more" type="button" aria-label="複製叫貨單" @click=${() => copyText(poolSheet(p), POOL.copied)}>${icon("copy", "ic-xs")} 複製</button></div>
        <div class="list of-lines">${x.items.map((i) => html`<div class="list-row">${i.i.img || i.i.id ? Pic(i.i) : html`<span class="thumb of-nopic">${icon("box")}</span>`}<span class="col grow"><b class="t-name clamp-2">${i.name}</b>${i.jan ? html`<span class="num">${i.jan}</span>` : null}</span><b class="fat of-q">${i.n}<small>件</small></b></div>`)}</div>
        <p class="of-all-n">${x.all}</p></section>
      <section class="section part"><div class="section-head"><div class="col grow"><h2 class="t-h1">${POOL.orders[0]}</h2><span class="t-caption t-2">${POOL.orders[1]}</span></div></div>
        <ol class="list of-lines">${x.orders.map((o, i) => html`<li><button class="list-row" type="button" @click=${() => nav.push("order", { id: o.id })}><b class="no">${i + 1}</b><span class="col grow"><b class="t-name">${o.name}</b><span>${o.text}</span></span>${icon("chev-r", "chev")}</button></li>`)}</ol></section>`);
  }
  return live(el, host, draw, { top });
}
