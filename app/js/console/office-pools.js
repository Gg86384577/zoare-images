// 調度台 — 後台｜叫貨：哪一家湊滿了可以叫、哪一家還差多少、叫了的到了沒、花了多少
// 湊滿的排最上面、整張有顏色；點一家看要叫哪些貨。金額是進價，只有你看得到。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { md, nt, num } from "../core/format.js";
import { Yen } from "../core/print.js";
import { shake } from "../core/motion.js";
import { CMD, act, ms, isDirect, poolName, codesOf, numIn } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper, ask, Thumbs } from "./office-ui.js";
import { paint } from "./inbox.js";

/** 一組：湊到幾成最大。滿的有顏色；不用湊的寫幾件；少量的另外寫跟誰叫（貨源不一樣） */
const Pool = (p, need, code) => {
  const direct = isDirect(p);
  return html`<li><button class="of-pool form on-desk pg-${direct ? "sky" : p.ready ? "pink" : "paper"}" type="button" @click=${() => nav.push("pool", { m: p.m })}><span class="form-p"></span>
  <span class="of-in"><span class="of-pool-t">${p.sg ? html`<span class="col of-sg"><b class="t-over">少量</b><b class="t-title clamp-2">${poolName(p.m)}</b></span>` : html`<span class="col of-sg"><b class="t-heading clamp-2">${p.m}</b>${code ? html`<span class="t-caption">客人看到「${code}」</span>` : null}</span>`}<b class="fat of-pct">${direct ? num(p.items.reduce((n, i) => n + i.q, 0)) : Math.min(100, p.pct)}<small>${direct ? "件" : "%"}</small></b></span>
    ${direct ? null : html`<span class="progress progress-lg"><i style=${`--v:${Math.min(100, p.pct)}`}></i></span>`}
    <span class="row between g4"><span class="t-name">${direct ? "付款了，可以調貨" : p.ready ? "湊滿了，可以叫貨" : `還差 ${nt(Math.max(0, (p.need || need) - p.nt))}`}</span><span class="t-name">${num(p.orders.length)} 筆</span></span>
    ${p.sg && p.from ? html`<span class="t-caption of-tip">跟${p.from}叫${p.tip ? `，${p.tip}` : ""}</span>` : null}
    ${Thumbs(p.items, 6)}</span></button></li>`;
};

/** 叫了的一批：還沒到的可以按「到貨了」，到了的填實際花多少 */
function Batch(b) {
  const here = b.status === "已到貨", at = ms(b.at), days = Math.max(0, Math.round((Date.now() - at) / 86400e3));
  return html`<li class="list-row of-batch"><span class="col grow"><b class="t-title">${poolName(b.m)}</b>
      <span>${here ? `到貨了，${num(b.n)} 筆訂單` : `${md(at)} 叫的，第 ${days + 1} 天・${num(b.n)} 筆訂單`}</span>
      <span>${b.cost ? `實際花 ${nt(b.cost.nt)}（日圓 ${num(b.cost.jpy)}）` : `估 ${nt(b.nt)}`}</span></span>
    ${here ? html`<button class="btn btn-ghost" type="button" aria-label=${`${poolName(b.m)}這批，${b.cost ? "改進價" : "填進價"}`} @click=${() => askCost(b)}>${b.cost ? "改進價" : "填進價"}</button>`
      : html`<button class="btn btn-dark" type="button" aria-label=${`${poolName(b.m)}這批到貨了`} @click=${() => askHere(b)}>到貨了</button>`}</li>`;
}

const askHere = (b) => ask({
  title: `${poolName(b.m)} 到貨了？`,
  body: `這批有 ${num(b.n)} 筆訂單。東西都到齊的，會出現在「寄貨」；還有別家沒到的，會問客人要不要先寄。`,
  line: "會傳 LINE：問還有別家沒到的客人，要不要先寄",
  yes: "到貨了",
  go: () => act(CMD.arrived(b.id), { touch: b.orders || [] }),
  done: (r) => {
    const [ok, asked] = ["可以直接出貨", "要不要先寄"].map((k) => Number(new RegExp(`${k}：(\\d+)`).exec(r.text)?.[1] || 0)), quiet = /LINE 沒有傳到，要自己問：(.+)/.exec(r.text)?.[1];
    return `${poolName(b.m)} 到貨了${ok ? `，${ok} 筆可以寄` : ""}${asked ? `，${asked} 筆在問客人要不要先寄` : ""}${quiet ? `。\nLINE 沒有傳到，要自己問他們要不要先寄：\n${quiet.split("、").join("\n")}` : ""}`;
  },
});

/** 這批實際花多少：日圓、匯率、運費 → 這批的成本，營業額的淨利會跟著準 */
function askCost(b) {
  const box = {}, one = (k, label, hint, unit, value = "") => html`<div class="field"><label for=${`of-c-${k}`}>${label}</label><span class="input-affix"><input class="input" id=${`of-c-${k}`} type="text" inputmode="decimal" autocomplete="off" value=${value} ref=${(x) => { box[k] = x; }}><span class="affix">${unit}</span></span>${hint ? html`<p class="field-hint">${hint}</p>` : null}</div>`;
  const val = (k) => numIn(box[k].value);
  return ask({
    title: "這批花了多少？",
    body: html`${one("jpy", "付給廠商的日圓", "含稅的總額", "日圓", b.cost?.jpy || "")}${one("rate", "匯率", "空著就用今天台銀的匯率", "", b.cost?.rate || "")}${one("ship", "國際運費和其他費用", "", "元", b.cost?.ship || "")}`,
    line: false,
    yes: "記下來",
    go: () => { if (!(val("jpy") > 0)) { box.jpy.closest(".field").classList.add("is-error"); shake(box.jpy); box.jpy.focus(); return null; } return act(CMD.cost(b.id, { jpy: val("jpy"), rate: val("rate"), ship: val("ship") })); },
    done: "記好了，淨利會照這個算",
  });
}

/** 少量的排後面：貨源不一樣，分開看比較不會叫錯 */
const last = (list) => [...list.filter((p) => !p.sg), ...list.filter((p) => p.sg)];

export default function PoolsScreen({ params }) {
  let host, jumped = false;
  const el = Screen({ title: "叫貨", desk: true, back: true, className: "of-screen", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });
  function draw(d) {
    const P = d.pools || {}, all = P.list || [], now = all.filter(isDirect), codes = codesOf(all), one = (p) => Pool(p, P.need, codes.get(p.m)), full = last(all.filter((p) => p.ready && !isDirect(p))), rest = last(all.filter((p) => !p.ready).sort((a, b) => b.pct - a.pct)), away = (P.batches || []).filter((b) => b.status !== "已到貨"), here = (P.batches || []).filter((b) => b.status === "已到貨").sort((a, b) => !!a.cost - !!b.cost);
    paint(host, JSON.stringify([P.list, P.batches]), () => html`
      ${full.length ? html`<section class="of-part"><h2 class="t-h1">湊滿了 <b class="fat">${full.length}</b></h2><ul class="of-stack">${full.map(one)}</ul></section>` : null}
      ${rest.length ? html`<section class="of-part"><h2 class="t-h1">還在湊 <b class="fat">${rest.length}</b></h2><ul class="of-stack">${rest.map(one)}</ul></section>` : null}
      ${now.length ? html`<section class="of-part"><h2 class="t-h1">不用湊的</h2><ul class="of-stack">${now.map(one)}</ul></section>` : null}
      ${all.length ? null : html`<section class="of-part">${Paper(html`<p class="t-heading">現在沒有在湊的</p><p class="t-body">客人付款之後，每一家湊到多少會出現在這裡。</p>`, { cls: "of-blank" })}</section>`}
      <section class="of-part" data-batches><h2 class="t-h1">叫了的貨</h2>
        ${away.length + here.length ? Paper(html`<ul class="list is-plain">${away.map(Batch)}${here.slice(0, 12).map(Batch)}</ul>`) : Paper(html`<p class="t-body">還沒有叫過貨。</p>`, { cls: "of-blank" })}</section>`);
    if (params.at === "batches" && !jumped) { jumped = true; requestAnimationFrame(() => host.querySelector("[data-batches]")?.scrollIntoView({ block: "start" })); }
  }
  return live(el, host, draw);
}
