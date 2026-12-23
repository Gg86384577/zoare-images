// 調度台 — 後台｜一組湊單：湊到多少、要叫哪些貨（可以整份複製給廠商）、誰在等
// 湊滿了：最下面那顆是「叫好貨了」；還沒滿：是「請大家一起湊」。
// 少量叫貨（單一款自己一組、另一個貨源）不發全體邀請；跳樓大拍賣不用湊，付款就能調。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { md, nt, num, sp } from "../core/format.js";
import { Pic } from "../core/shot.js";
import { office, CMD, act, ms, poolSheet, isDirect, poolName, codesOf } from "../data/office.js";
import { live, blank, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { StateTag } from "./treeview.js";
import { paint } from "./inbox.js";

export default function PoolScreen({ params }) {
  let top, host, foot;
  const cta = html`<div class="of-cta" ref=${(x) => { foot = x; }}></div>`;
  const el = Screen({ title: poolName(params.m), mast: "own", pg: "cover", back: true, className: "of-order", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { top = x; }}></div><div ref=${(x) => { host = x; }}></div>`, cta });
  const bar = cta.closest(".cta-bar"), find = (d) => (d.pools?.list || []).find((x) => x.m === params.m);
  bar.hidden = true;

  const ordered = (p) => ask({
    title: "叫好貨了？",
    body: html`<p class="t-body">${sp(`${poolName(p.m)}這 ${num(p.orders.length)} 筆訂單會變成「等到貨」，新的單另外湊下一批。`)}</p>${p.ready ? null : html`<p class="notice notice-need">${icon("alert")}<span>還沒湊滿，只到 ${p.pct}%。確定先叫？</span></p>`}`,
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
    el.classList.toggle("has-cta", !!p);
    if (!p) {
      if (host.__sig !== "gone") blank({ top, host }, { sig: "gone", title: "這組沒有在湊的單了", text: "可能已經叫好貨，回上一頁看「叫了的貨」。", body: html`<button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button>` });
      return;
    }
    const need = p.need || d.pools.need, qty = p.items.reduce((n, i) => n + i.q, 0), now = () => find(office.get().data) || p, direct = isDirect(p), pct = Math.min(100, p.pct);
    paint(foot, JSON.stringify([p.ready, p.pct]), () => (p.sg && !p.ready ? html`<button class="btn btn-soft btn-lg btn-block" type="button" @click=${() => ordered(now())}>還沒滿，先叫</button>` : p.ready ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => ordered(now())}>叫好貨了</button>`
      : html`<button class="btn btn-soft btn-lg" type="button" @click=${() => ordered(now())}>先叫</button><button class="btn btn-primary btn-lg" type="button" @click=${() => invite(now())}>請大家一起湊</button>`));
    paint(top, JSON.stringify([p, need]), () => html`<header class="mast pg-cover grain of-top">
      <div class="of-top-k">${StateTag(direct || p.ready ? "is-need" : "", direct ? "可以調貨" : p.ready ? "湊滿了" : "還在湊")}<span>${p.sg ? "少量・" : ""}${num(p.orders.length)} 筆訂單在等</span></div>
      <h1 class="mast-t" data-title>${poolName(p.m)}</h1>
      <div class="of-meter"><b class="fat">${direct ? num(qty) : pct}<small>${direct ? "件" : "%"}</small></b>
        <span class="of-facts"><span>進價<b>${nt(p.nt)}</b></span>${direct ? null : html`<span>要到<b>${nt(need)}</b></span>`}</span></div>
      ${direct ? null : html`<span class="progress progress-lg ${p.ready ? "" : "is-live"}"><i style=${`--v:${pct}`}></i></span>`}
      ${p.from || p.code ? html`<ul class="of-from">
        ${p.from ? html`<li>${icon("truck")}<span>跟${p.from}叫${p.tip ? `。${p.tip}` : ""}</span></li>` : null}
        ${p.code ? html`<li>${icon("eye")}<span>客人看到的是「湊單組 ${codesOf(d.pools.list).get(p.m)}」</span></li>` : null}</ul>` : null}
    </header>`);
    paint(host, JSON.stringify(p), () => html`
      <section class="section part"><div class="section-head"><h2 class="t-h1">要叫的貨</h2><button class="sec-more of-h-more" type="button" aria-label="複製叫貨單" @click=${() => copyText(poolSheet(p), "叫貨單複製好了，貼給廠商")}>${icon("copy", "ic-xs")} 複製</button></div>
        <div class="list of-lines">${p.items.map((i) => html`<div class="list-row">${i.img || i.id ? Pic(i) : html`<span class="thumb of-nopic">${icon("box")}</span>`}<span class="col grow"><b class="t-name clamp-2">${p.sg ? i.n.replace(/（少量）$/, "") : i.n}</b>${i.jan ? html`<span class="num">${i.jan}</span>` : null}</span><b class="fat of-q">${num(i.q)}<small>件</small></b></div>`)}</div>
        <p class="of-all-n">一共 ${num(p.items.length)} 款 ${num(qty)} 件</p></section>
      <section class="section part"><div class="section-head"><div class="col grow"><h2 class="t-h1">誰在等</h2><span class="t-caption t-2">先付款的先寄</span></div></div>
        <ol class="list of-lines">${p.orders.map((o, i) => html`<li><button class="list-row" type="button" @click=${() => nav.push("order", { id: o.id })}><b class="no">${i + 1}</b><span class="col grow"><b class="t-name">${o.name}</b><span>${ms(o.at) ? `${md(ms(o.at))} 付款` : o.id}${o.ans && o.ans !== "未回覆" ? `・${o.ans === "順延" ? "這批先不要" : "要出貨"}` : ""}</span></span>${icon("chev-r", "chev")}</button></li>`)}</ol></section>`);
  }
  return live(el, host, draw, { top });
}
