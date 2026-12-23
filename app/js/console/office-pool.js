// 調度台 — 後台｜一家廠商：湊到多少、要叫哪些貨（可以整份複製給廠商）、誰在等
// 湊滿了：最下面那顆是「叫好貨了」；還沒滿：是「請大家一起湊」。
// 少量叫貨（單一款自己一組、另一個貨源）不發全體邀請；跳樓大拍賣不用湊，付款就能調。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { md, nt, num } from "../core/format.js";
import { Binder } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { office, CMD, act, ms, poolSheet, isDirect, poolName, codesOf } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper, ask } from "./office-ui.js";
import { paint } from "./inbox.js";

export default function PoolScreen({ params }) {
  let host, foot;
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: poolName(params.m), mast: "own", desk: true, back: true, className: "of-screen of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar"), find = (d) => (d.pools?.list || []).find((x) => x.m === params.m);
  bar.hidden = true;

  const ordered = (p) => ask({
    title: "叫好貨了？",
    body: html`<p class="t-body">${poolName(p.m)}這 ${num(p.orders.length)} 筆訂單會變成「等到貨」，新的單另外湊下一批。</p>${p.ready ? null : html`<p class="notice notice-need">${icon("alert")}<span>還沒湊滿，只到 ${p.pct}%。確定先叫？</span></p>`}`,
    line: false,
    yes: "叫好了",
    go: () => act(CMD.ordered(p.m), { pool: p.orders.map((o) => o.id) }),
    done: (r) => { if (nav.route === "pool") nav.pop(); const n = /共 (\d+) 筆/.exec(r.text)?.[1]; return `${poolName(p.m)}叫好了${n ? `，${n} 筆訂單` : ""}。到貨再按「到貨了」`; },
  });
  const invite = (p) => ask({
    title: "請大家一起湊？",
    body: `${p.m}湊到 ${p.pct}% 了，問大家要不要一起湊。下過單的、傳過訊息的、購物車裡有東西的客人都會收到。`,
    line: "會傳 LINE 給這些客人，傳出去收不回來",
    yes: "傳出去",
    go: () => act(CMD.invite(p.m)),
    done: (r) => { const n = /共 (\d+) 位/.exec(r.text)?.[1]; return n ? `傳給 ${n} 位客人了` : r.text; },
  });

  function draw(d) {
    const p = find(d);
    bar.hidden = !p;
    if (!p) {
      paint(host, "gone", () => Paper(html`<p class="t-heading">這家沒有在湊的單了</p><p class="t-body">可能已經叫好貨，回上一頁看「叫了的貨」。</p><button class="btn btn-ghost" type="button" @click=${() => nav.pop()}>回上一頁</button>`, { cls: "of-blank" }));
      return;
    }
    const need = p.need || d.pools.need, qty = p.items.reduce((n, i) => n + i.q, 0), now = () => find(office.get().data) || p, direct = isDirect(p);
    paint(foot, JSON.stringify([p.ready, p.pct]), () => (p.sg && !p.ready ? html`<button class="btn btn-ghost btn-lg btn-block" type="button" @click=${() => ordered(now())}>還沒滿，先叫</button>` : p.ready ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => ordered(now())}>叫好貨了</button>`
      : html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => ordered(now())}>先叫</button><button class="btn btn-primary btn-lg" type="button" @click=${() => invite(now())}>請大家一起湊</button>`));
    paint(host, JSON.stringify(p), () => html`<div class="of-one">
      <div class="of-top form on-desk pg-${direct ? "sky" : p.ready ? "pink" : "lemon"}"><span class="form-p"></span>${Binder("left:22px;top:-22px")}<div class="of-in">
        <b class="t-over">${direct ? "不用湊" : `${p.sg ? "少量，" : ""}${p.ready ? "湊滿了" : "還在湊"}`}</b>
        <b class="fat of-big">${direct ? num(qty) : Math.min(100, p.pct)}<small>${direct ? "件" : "%"}</small></b>
        <h1 class="t-heading" data-title>${poolName(p.m)}</h1>
        ${direct ? null : html`<span class="progress progress-lg"><i style=${`--v:${Math.min(100, p.pct)}`}></i></span>`}
        <p class="t-name">進價 ${nt(p.nt)}${direct ? "" : `，要到 ${nt(need)}`}</p>
        ${p.from ? html`<p class="t-name of-from">${icon("truck")}<span>跟${p.from}叫${p.tip ? `。${p.tip}` : ""}</span></p>` : null}
        ${p.code ? html`<p class="t-name of-from">${icon("eye")}<span>客人看到的是「湊單組 ${codesOf(d.pools.list).get(p.m)}」</span></p>` : null}</div></div>
      ${Paper(html`<div class="of-h"><h2 class="t-title">要叫的貨</h2><button class="btn btn-plain" type="button" @click=${() => copyText(poolSheet(p), "叫貨單複製好了，貼給廠商")}>${icon("copy")}複製</button></div>
        <div class="list is-plain of-lines">${p.items.map((i) => html`<div class="list-row">${i.img || i.id ? Pic(i) : html`<span class="thumb of-nopic">${icon("box")}</span>`}<span class="col grow"><b class="t-name clamp-2">${p.sg ? i.n.replace(/（少量）$/, "") : i.n}</b>${i.jan ? html`<span class="num">${i.jan}</span>` : null}</span><b class="fat of-q">${num(i.q)}</b></div>`)}</div>
        <p class="t-name">一共 ${num(p.items.length)} 款 ${num(qty)} 件</p>
        <div class="of-h"><h2 class="t-title">誰在等</h2><span>先付款的先寄</span></div>
        <ol class="list is-plain">${p.orders.map((o, i) => html`<li><button class="list-row" type="button" @click=${() => nav.push("order", { id: o.id })}><b class="no">${i + 1}</b><span class="col grow"><b class="t-name">${o.name}</b><span>${ms(o.at) ? `${md(ms(o.at))} 付款` : o.id}${o.ans && o.ans !== "未回覆" ? `・${o.ans === "順延" ? "這批先不要" : "要出貨"}` : ""}</span></span>${icon("chev-r", "chev")}</button></li>`)}</ol>`)}
    </div>`);
  }
  return live(el, host, draw);
}
