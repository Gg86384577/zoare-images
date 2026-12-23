// 調度台 — 後台｜叫貨：哪一組湊滿了可以叫、哪一組還差多少、叫了的到了沒、花了多少
// 湊滿的排最上面、淡黃色的一塊；其他一組一列。點了看要叫哪些貨。金額是進價，只有你看得到。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { md, nt, num } from "../core/format.js";
import { SectionHead } from "../core/section.js";
import { Pic } from "../core/shot.js";
import { shake } from "../core/motion.js";
import { CMD, act, ms, isDirect, poolName, codesOf, numIn } from "../data/office.js";
import { live, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { paint, setText } from "./inbox.js";

/** 一組一列：商品、名字、還差多少、湊到幾成。滿的用淡黃的一塊；不用湊的寫幾件；少量的另外寫跟誰叫（貨源不一樣） */
const Pool = (p, need, code) => {
  const direct = isDirect(p), full = p.ready && !direct, pct = Math.min(100, p.pct), first = p.items.find((i) => i.img || i.id);
  const say = direct ? "付款了，可以調貨" : full ? "湊滿了，可以叫貨" : `還差 ${nt(Math.max(0, (p.need || need) - p.nt))}`;
  return html`<li><button class="of-pool ${full ? "soft-box pg-lemon" : ""}" type="button" @click=${() => nav.push("pool", { m: p.m })}>
    ${first ? Pic(first) : html`<span class="thumb of-nopic">${icon("box")}</span>`}
    <span class="col"><b class="t-title clamp-2">${poolName(p.m)}</b><span class="t-caption t-2">${p.sg ? "少量・" : ""}${say}・${num(p.orders.length)} 筆</span>${code ? html`<span class="t-caption t-2">客人看到「${code}」</span>` : null}</span>
    <b class="fat of-pct">${direct ? num(p.items.reduce((n, i) => n + i.q, 0)) : pct}<small>${direct ? "件" : "%"}</small></b>
    ${direct ? null : html`<span class="progress"><i style=${`--v:${pct}`}></i></span>`}
    ${full && p.from ? html`<span class="of-tip">跟${p.from}叫${p.tip ? `，${p.tip}` : ""}</span>` : null}</button></li>`;
};

/** 叫了的一批：還沒到的可以按「到貨了」，到了的填實際花多少 */
function Batch(b) {
  const here = b.status === "已到貨", at = ms(b.at), days = Math.max(0, Math.round((Date.now() - at) / 86400e3));
  return html`<li class="list-row of-batch"><span class="col grow"><b class="t-title">${poolName(b.m)}</b>
      <span>${here ? `到貨了，${num(b.n)} 筆訂單` : `${md(at)} 叫的，第 ${days + 1} 天・${num(b.n)} 筆訂單`}</span>
      <span>${b.cost ? `實際花 ${nt(b.cost.nt)}（日圓 ${num(b.cost.jpy)}）` : `估 ${nt(b.nt)}`}</span></span>
    ${here ? html`<button class="btn btn-soft" type="button" aria-label=${`${poolName(b.m)}這批，${b.cost ? "改進價" : "填進價"}`} @click=${() => askCost(b)}>${b.cost ? "改進價" : "填進價"}</button>`
      : html`<button class="btn btn-soft" type="button" aria-label=${`${poolName(b.m)}這批到貨了`} @click=${() => askHere(b)}>到貨了</button>`}</li>`;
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
  let host, say, jumped = false;
  const el = Screen({ title: "叫貨", sub: html`<span ref=${(x) => { say = x; }}>湊滿的先叫，還沒滿的看差多少</span>`, back: true, right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });
  function draw(d) {
    const P = d.pools || {}, all = P.list || [], now = all.filter(isDirect), codes = codesOf(all), one = (p) => Pool(p, P.need, codes.get(p.m)), full = last(all.filter((p) => p.ready && !isDirect(p))), rest = last(all.filter((p) => !p.ready).sort((a, b) => b.pct - a.pct)), away = (P.batches || []).filter((b) => b.status !== "已到貨"), here = (P.batches || []).filter((b) => b.status === "已到貨").sort((a, b) => !!a.cost - !!b.cost);
    setText(say, !all.length ? "湊滿的先叫，還沒滿的看差多少" : [full.length ? `${full.length} 組湊滿了` : "", rest.length ? `${rest.length} 組還在湊` : "", now.length ? `${now.length} 組可以直接調` : ""].filter(Boolean).join("，"));
    const Part = (title, n, list, cls = "") => (list.length ? html`<section class="section part"><div class="section-head"><h2 class="t-h1">${title}${n ? html`<span class="cx-n">${n}</span>` : null}</h2></div><ul class="of-pools ${cls}">${list.map(one)}</ul></section>` : null);
    paint(host, JSON.stringify([P.list, P.batches]), () => html`
      ${Part("湊滿了", full.length, full, "is-full")}
      ${Part("還在湊", rest.length, rest)}
      ${Part("不用湊的", "", now)}
      ${all.length ? null : html`<section class="section part"><div class="soft-box"><p class="t-title">現在沒有在湊的</p><p class="t-caption t-2">客人付款之後，每一組湊到多少會出現在這裡。</p></div></section>`}
      <section class="section part" data-batches>${SectionHead("叫了的貨", { sub: "到貨了按一下，會排進「寄貨」" })}
        ${away.length + here.length ? html`<ul class="list">${away.map(Batch)}${here.slice(0, 12).map(Batch)}</ul>` : html`<div class="soft-box"><p class="t-caption t-2">還沒有叫過貨。</p></div>`}</section>`);
    if (params.at === "batches" && !jumped) { jumped = true; requestAnimationFrame(() => host.querySelector("[data-batches]")?.scrollIntoView({ block: "start" })); }
  }
  return live(el, host, draw);
}
