// 調度台 — 後台｜營業額：賣了多少、賺多少、每天的長條、賣最好的、會員、代購
// 長條圖：最近 14 天，一天一條；點一天看那天多少，下面的表把每天的數字都列出來。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { nt, num } from "../core/format.js";
import { Yen, fitYen } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { salesOf, daysOf, PERIODS, office } from "../data/office.js";
import { live, FreshBtn, DemoTag } from "./office-ui.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

/** 刻度最上面那條：比最高的那天大一點、對半也好念的整數（3 萬、6 萬、10 萬） */
export function niceTop(max) {
  if (!(max > 0)) return 1000;
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p;
  return [1, 1.2, 2, 3, 4, 6, 8, 10].find((x) => m <= x) * p;
}
const short = (n) => (n >= 10000 ? `${+(n / 10000).toFixed(1)} 萬` : num(n));

/**
 * 最近 14 天的長條，一種顏色，選到的那天是實的。still＝只是看的（首頁那一塊本身就是按鈕），標今天；
 * 不然整塊是一個可以左右滑的尺：手指放哪天、鍵盤左右鍵走到哪天，上面的字就換成那天的數字。
 */
export function Bars(days, { still = false } = {}) {
  const top = niceTop(Math.max(...days.map((x) => x.v), 0)), last = days.length - 1, best = days.reduce((b, x, i) => (x.v > days[b].v ? i : b), 0);
  let say, plot, at = -1;
  const word = (i) => `${days[i].day}${i === last ? "（今天）" : ""}　${nt(days[i].v)}`;
  const pick = (i) => {
    if (i === at || !days[i]) return;
    at = i;
    say.textContent = word(i);
    plot.setAttribute("aria-valuenow", i);
    plot.setAttribute("aria-valuetext", word(i));
    [...plot.querySelectorAll(".of-bar")].forEach((b, j) => b.classList.toggle("is-on", j === i));
  };
  const Bar = (x, i) => html`<span class=${`of-bar ${still && i === last ? "is-on" : ""}`}><i style=${`--h:${((x.v / top) * 100).toFixed(1)}%`}></i>${i === last ? html`<span>今天</span>` : i === 0 || i === last - 7 ? html`<span class="num">${x.day}</span>` : null}</span>`;
  const node = html`<div class="of-chart ${still ? "is-still" : ""}" aria-hidden=${still ? "true" : null}>
    ${still ? null : html`<p class="t-title" aria-hidden="true" ref=${(x) => { say = x; }}></p>`}
    <div class="of-plot" ref=${(x) => { plot = x; }}>${[1, 0.5].map((y) => html`<i class="of-grid" style=${`--y:${y}`}><b class="num">${short(top * y)}</b></i>`)}<i class="of-grid is-0" style="--y:0"></i>
      <div class="of-bars" style=${`--n:${days.length}`}>${days.map(Bar)}</div></div>
  </div>`;
  if (still || !days.length) return node;
  for (const [k, v] of Object.entries({ role: "slider", tabindex: 0, "aria-label": "看哪一天", "aria-valuemin": 0, "aria-valuemax": last })) plot.setAttribute(k, v);
  const from = (e) => { const r = plot.querySelector(".of-bars").getBoundingClientRect(); pick(Math.max(0, Math.min(last, Math.floor(((e.clientX - r.left) / r.width) * days.length)))); };
  plot.addEventListener("pointerdown", from);
  plot.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "mouse") from(e); });
  plot.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); pick(Math.max(0, Math.min(last, at + d))); } });
  pick(days[last].v ? last : best);
  return node;
}

const Fact = (label, value, note) => html`<div class="of-fact"><span>${label}</span><b class="t-heading">${value}</b>${note ? html`<span>${note}</span>` : null}</div>`;

export default function SalesScreen({ params }) {
  let host;
  const at = () => Math.max(0, PERIODS.findIndex((p) => p[0] === (params.period || "month")));
  const seg = Seg(PERIODS.map((p) => p[1]), at(), (i) => { params.period = PERIODS[i][0]; draw(office.get().data); }, "看哪一段時間");
  const el = Screen({ title: "營業額", desk: true, back: true, className: "of-screen", right: html`${DemoTag()}${FreshBtn()}`, mast: seg, body: html`<div ref=${(x) => { host = x; }}></div>` });

  function draw(d) {
    if (!d) return;
    const [id, label] = PERIODS[at()], s = salesOf(d, id), days = daysOf(d), top = (d.top || []).slice(0, 8), mem = d.members || {};
    paint(host, JSON.stringify([id, d.stats, d.daily, d.top, d.members]), () => html`
      <section class="section pg-ink of-money">
        <span class="t-heading">${label}賣了</span>
        ${Yen(s.rev, { size: fitYen(s.rev, 340, 104) })}
        <div class="of-facts">${Fact("淨利約", nt(s.profit), s.rate ? `毛利率 ${s.rate}%` : "")}${Fact("訂單", `${num(s.n)} 筆`)}${Fact("件數", `${num(s.pcs)} 件`)}</div>
      </section>
      <section class="section pg-paper"><h2 class="t-heading">最近 14 天</h2>${Bars(days)}
        <details class="acc of-table"><summary>看每天的數字</summary><div><table class="spec"><tbody>${[...days].reverse().map((x) => html`<tr><th scope="row">${x.day}</th><td class="num">${nt(x.v)}</td></tr>`)}</tbody></table></div></details></section>
      ${top.length ? html`<section class="section pg-lemon"><h2 class="t-heading">這個月賣最好</h2><ol class="list of-best">${top.map((x, i) => html`<li class="list-row"><b class="fat">${i + 1}</b>${x.img || x.id ? Pic(x, "thumb-sm") : null}<span class="grow clamp-2 t-name">${x.n}</span><b class="nowrap">${num(x.q)} 件</b></li>`)}</ol></section>` : null}
      <section class="section pg-paper"><h2 class="t-heading">會員和代購</h2><dl class="of-kv is-wide">
        <div><dt>VIP 會員</dt><dd>${num(mem.active?.vip || 0)} 位，這個月收 ${nt(mem.vip?.mamt || 0)}</dd></div>
        <div><dt>一般會員</dt><dd>${num(mem.active?.member || 0)} 位，這個月收 ${nt(mem.member?.mamt || 0)}</dd></div>
        <div><dt>代購（${label}）</dt><dd>${num(s.dg.n)} 筆，${nt(s.dg.rev)}</dd></div>
      </dl>
      ${s.dg.missing ? html`<p class="notice notice-need">${icon("alert")}<span>有 ${s.dg.missing} 筆代購沒填原價，沒有算進淨利。到代購後台補上就會準。</span></p>` : null}
      <p class="t-caption t-2">淨利：填過進價的批次用實際的成本，其他用報價公式估；沒有扣收款手續費。補運費是代收代付，不算毛利率。</p></section>`);
  }
  return live(el, host, draw);
}
