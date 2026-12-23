// 調度台 — 後台｜一家廠商：湊到多少、要叫哪些貨（可以整份複製給廠商）、誰在等
// 湊滿了：最下面那顆是「叫好貨了」；還沒滿：是「請買家一起湊」。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { md, nt, num } from "../core/format.js";
import { Binder } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { office, CMD, act, ms, poolSheet } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper, ask } from "./office-ui.js";
import { paint } from "./inbox.js";

export default function PoolScreen({ params }) {
  let host, foot;
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: params.m, mast: "own", desk: true, back: true, className: "of-screen of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar"), find = (d) => (d.pools?.list || []).find((x) => x.m === params.m);
  bar.hidden = true;

  const ordered = (p) => ask({
    title: "叫好貨了？",
    body: html`<p class="t-body">${p.m}這 ${num(p.orders.length)} 筆訂單會變成「等到貨」，新的單另外湊下一批。</p>${p.ready ? null : html`<p class="notice notice-need">${icon("alert")}<span>還沒湊滿，只到 ${p.pct}%。確定先叫？</span></p>`}`,
    line: false,
    yes: "叫好了",
    go: () => act(CMD.ordered(p.m)),
    done: () => { if (nav.route === "pool") nav.pop(); return `${p.m}叫好了，到貨再按「到貨了」`; },
  });
  const invite = (p) => ask({
    title: "請買家一起湊？",
    body: `傳給所有下過單的客人：${p.m}湊到 ${p.pct}% 了，一起湊比較快。`,
    line: "會傳 LINE 給所有買家，傳出去收不回來",
    yes: "傳出去",
    go: () => act(CMD.invite(p.m)),
    done: (r) => r.text,
  });

  function draw(d) {
    const p = find(d);
    bar.hidden = !p;
    if (!p) {
      paint(host, "gone", () => Paper(html`<p class="t-heading">這家沒有在湊的單了</p><p class="t-body">可能已經叫好貨，回上一頁看「叫了的貨」。</p><button class="btn btn-ghost" type="button" @click=${() => nav.pop()}>回上一頁</button>`, { cls: "of-blank" }));
      return;
    }
    const need = p.need || d.pools.need, qty = p.items.reduce((n, i) => n + i.q, 0), now = () => find(office.get().data) || p;
    paint(foot, JSON.stringify([p.ready, p.pct]), () => (p.ready ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => ordered(now())}>叫好貨了</button>`
      : html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => ordered(now())}>先叫</button><button class="btn btn-primary btn-lg" type="button" @click=${() => invite(now())}>請買家一起湊</button>`));
    paint(host, JSON.stringify(p), () => html`<div class="of-one">
      <div class="of-top form on-desk pg-${p.ready ? "pink" : "lemon"}"><span class="form-p"></span>${Binder("left:22px;top:-22px")}<div class="of-in">
        <b class="t-over">${p.ready ? "湊滿了" : "還在湊"}</b>
        <b class="fat of-big">${Math.min(100, p.pct)}<small>%</small></b>
        <h1 class="t-heading" data-title>${p.m}</h1>
        <span class="progress progress-lg"><i style=${`--v:${Math.min(100, p.pct)}`}></i></span>
        <p class="t-name">進價 ${nt(p.nt)}，要到 ${nt(need)}</p></div></div>
      ${Paper(html`<div class="of-h"><h2 class="t-title">要叫的貨</h2><button class="btn btn-plain" type="button" @click=${() => copyText(poolSheet(p), "叫貨單複製好了，貼給廠商")}>${icon("copy")}複製</button></div>
        <div class="list is-plain of-lines">${p.items.map((i) => html`<div class="list-row">${i.img || i.id ? Pic(i) : html`<span class="thumb of-nopic">${icon("box")}</span>`}<span class="col grow"><b class="t-name clamp-2">${i.n}</b>${i.jan ? html`<span class="num">${i.jan}</span>` : null}</span><b class="fat of-q">${num(i.q)}</b></div>`)}</div>
        <p class="t-name">一共 ${num(p.items.length)} 款 ${num(qty)} 件</p>
        <div class="of-h"><h2 class="t-title">誰在等</h2><span>先付款的先寄</span></div>
        <ol class="list is-plain">${p.orders.map((o, i) => html`<li><button class="list-row" type="button" @click=${() => nav.push("order", { id: o.id })}><b class="no">${i + 1}</b><span class="col grow"><b class="t-name">${o.name}</b><span>${ms(o.at) ? `${md(ms(o.at))} 付款` : o.id}${o.ans && o.ans !== "未回覆" ? `・${o.ans === "順延" ? "這批先不要" : "要出貨"}` : ""}</span></span>${icon("chev-r", "chev")}</button></li>`)}</ol>`)}
    </div>`);
  }
  return live(el, host, draw);
}
