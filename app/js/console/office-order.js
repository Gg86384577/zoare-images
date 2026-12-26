// 調度台 — 後台｜一張訂單：最上面是現在輪到誰、多少錢、走到第幾站；下面是每一組的狀況、買了什麼、寄到哪、帳
// 最下面只有一顆黑的：這一步該做的事。其他能改的（改數量、加一樣、備註、合併、取消）收在各自的地方。
// 每一步寫什麼、按了開哪一張面板，都在 officesay.js 和 officeask.js（iPhone 也用那兩份）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { SectionHead } from "../core/section.js";
import { num } from "../core/format.js";
import { Yen, fitYen, Stamp } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { office, orderOf, stageOf, lookup, isFee, refOf } from "../data/office.js";
import { live, goneBlank, FreshBtn, DemoTag, ask, press } from "./office-ui.js";
import { GONE, ORDER, bookOf, diffSay, feeFor, linesOf, mainOf, moreOf, stampOf, stepsOf, topOf, whereCopy, whereOf } from "./officesay.js";
import { StateTag } from "./treeview.js";
import { paint } from "./inbox.js";

const Part = (title, body, { n = "", more = null } = {}) => html`<section class="section part"><div class="section-head"><h2 class="t-h1">${title}${n ? html`<span class="cx-n">${n}</span>` : null}</h2>${more}</div>${body}</section>`;

/** 最上面那塊：輪到誰、誰的單、多少錢、一句話、走到第幾站。stamp：剛剛按了寄出，蓋一個章 */
function Top(o, stage, d, stamp) {
  const { st, kind, say, road } = topOf(o, stage, d);
  return html`<header class="mast pg-cover grain of-top">
    <div class="of-top-k">${StateTag(st.cls, st.label)}<span>${kind}</span></div>
    <h1 class="mast-t" data-title>${o.name}</h1>
    ${Yen(o.total, { size: fitYen(o.total, 320, 50) })}
    <p class="of-top-t">${say}</p>
    ${road ? html`<ol class="of-road" aria-label="走到哪">${road.steps.map((word, i) => html`<li class=${i < road.at ? "is-done" : i === road.at ? "is-now" : ""}><span class="progress ${i === road.at ? "is-live" : ""}" aria-hidden="true"><i style=${`--v:${i < road.at ? 100 : i === road.at ? 46 : 0}`}></i></span><span>${word}<span class="sr-only">${i < road.at ? "，好了" : i === road.at ? "，現在在這一站" : "，還沒到"}</span></span></li>`)}</ol>` : null}
    ${stamp ? Stamp(stamp, { size: "sm", ink: true, slam: true, tilt: -5 }) : null}
  </header>`;
}

/** 一組一列：湊到幾成、叫了沒、到了沒、寄了沒；可以先寄這一組的，點一下就開 */
const Steps = (o) => html`<div class="list">${stepsOf(o).map((g) => {
  const row = html`<span class="col grow"><b class="t-name">${g.m}</b><span>${g.text}</span>${g.pct === null ? null : html`<span class="progress"><i style=${`--v:${g.pct}`}></i></span>`}</span>`;
  return g.ask ? html`<button class="list-row of-step" type="button" @click=${() => press(g)}>${row}<span class="cx-go">${ORDER.first}${icon("arrow-r", "ic-xs")}</span></button>` : html`<div class="list-row of-step">${row}${g.done ? icon("check") : null}</div>`;
})}</div>`;

/** 買了什麼。還能改的，點一列改數量、拿掉 */
const Lines = (o) => html`<div class="list of-lines">${linesOf(o).map((x) => {
  const inside = html`${x.l.img || x.l.id ? Pic(x.l) : html`<span class="thumb of-nopic">${icon(o.memOnly ? "crown" : "box")}</span>`}
    <span class="col grow"><b class="t-name clamp-2">${x.name}</b><span>${x.size ? html`<b>尺寸 ${x.size}</b>` : null}${x.size ? "　" : ""}${x.price}</span></span><b class="t-name nowrap">${x.sub}</b>`;
  return x.ask ? html`<button class="list-row" type="button" @click=${() => press(x)}>${inside}<span class="sr-only">，改數量</span></button>` : html`<div class="list-row">${inside}</div>`;
})}</div>`;

const Kv = (rows) => html`<dl class="cc-kv">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

export default function OrderScreen({ params }) {
  let top, host, foot, was = "", stamp = "";
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: ORDER.title, mast: "own", pg: "cover", back: true, className: "of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { top = x; }}></div><div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar");
  bar.hidden = true;

  function draw(d) {
    const o = orderOf(d, params.id);
    if (!o) {
      bar.hidden = true;
      el.classList.remove("has-cta");
      goneBlank({ top, host }, GONE.order, GONE.back);
      return;
    }
    const stage = stageOf(o, lookup(d)), main = mainOf(o, stage), more = moreOf(o, stage, d), fee = isFee(o) && feeFor(o, d), steps = o.mst?.length && !o.memOnly && stage !== "off";
    if (was && was !== stage) stamp = stampOf(was, stage, o);
    was = stage;
    bar.hidden = !main;
    el.classList.toggle("has-cta", !!main);
    paint(foot, JSON.stringify([main?.label]), () => (main ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => press(mainOf(orderOf(office.get().data, o.id), stage))}>${main.label}</button>` : ""));
    paint(top, JSON.stringify([o, stage, stamp]), () => Top(o, stage, d, stamp));
    paint(host, JSON.stringify([o, stage, fee, more.map((x) => x.name)]), () => html`
      ${o.diff ? html`<section class="section part"><div class="soft-box pg-lemon of-diff"><p class="t-name">${diffSay(o)}</p><button class="btn btn-soft" type="button" @click=${() => ask("diff", o)}>${ORDER.diff}</button></div></section>` : null}
      ${steps ? Part(ORDER.steps, Steps(o)) : null}
      ${o.dg?.fee && stage !== "off" ? Part(ORDER.fee, html`<p class="t-body">${o.dg.fee}</p>`) : null}
      ${fee ? Part(ORDER.feeFor, fee.id ? html`<div class="list"><button class="list-row" type="button" @click=${() => nav.push("order", { id: refOf(o) })}><b class="grow t-name num">${fee.id}</b>${icon("chev-r", "chev")}</button></div>` : html`<p class="t-body t-2">${fee.text}</p>`)
        : Part(o.memOnly ? ORDER.mem : ORDER.lines, Lines(o), { n: o.memOnly ? "" : `${num(o.qty)} 件` })}
      ${o.memOnly || fee ? null : Part(ORDER.where, Kv(whereOf(o)), { more: html`<button class="sec-more of-h-more" type="button" aria-label="複製收件資料" @click=${() => copyText(whereCopy(o), ORDER.copied)}>${icon("copy", "ic-xs")} 複製</button>` })}
      ${Part(ORDER.book, Kv(bookOf(o)))}
      <section class="section part"><button class="soft-box of-memo" type="button" @click=${() => ask("memo", o)}><span class="col grow"><b class="t-title">${o.memo ? ORDER.memo[0] : ORDER.memo[1]}</b><span class=${o.memo ? "t-body" : "t-caption t-2"}>${o.memo || ORDER.memo[2]}</span></span>${icon("edit")}</button></section>
      ${more.length ? html`<section class="section part of-rows">${SectionHead(ORDER.more)}<div class="list">${more.map((x) => html`<button class="list-row" type="button" @click=${() => press(x)}>${icon(x.icon)}<span class="col grow"><b class="t-name">${x.name}</b><span class="t-caption t-2">${x.text}</span></span></button>`)}</div></section>` : null}`);
  }
  return live(el, host, draw, { top });
}
