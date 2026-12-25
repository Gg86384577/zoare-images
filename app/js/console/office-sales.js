// 調度台 — 後台｜營業額：最上面是賣了多少、賺多少；下面是每天的長條、賣最好的、會員、代購
// 長條圖：最近 14 天，一天一條；點一天看那天多少，下面的表把每天的數字都列出來。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { nt, num } from "../core/format.js";
import { Yen, fitYen } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { daysOf, PERIODS, office } from "../data/office.js";
import { live, FreshBtn, DemoTag } from "./office-ui.js";
import { SALES, barsOf, moneyOf, periodAt } from "./officesay.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

/**
 * 最近 14 天的長條，一種顏色，選到的那天是實的。still＝只是看的（首頁那一塊本身就是按鈕），標今天；
 * 不然整塊是一個可以左右滑的尺：手指放哪天、鍵盤左右鍵走到哪天，上面的字就換成那天的數字。
 */
export function Bars(days, { still = false } = {}) {
  const { ticks, bars, at: start } = barsOf(days), last = bars.length - 1;
  let say, plot, at = -1;
  const pick = (i) => {
    if (i === at || !bars[i]) return;
    at = i;
    say.textContent = bars[i].say;
    plot.setAttribute("aria-valuenow", i);
    plot.setAttribute("aria-valuetext", bars[i].say);
    [...plot.querySelectorAll(".of-bar")].forEach((b, j) => b.classList.toggle("is-on", j === i));
  };
  const Bar = (x, i) => html`<span class=${`of-bar ${still && i === last ? "is-on" : ""}`}><i style=${`--h:${x.h.toFixed(1)}%`}></i>${x.x ? html`<span class=${i === last ? null : "num"}>${x.x}</span>` : null}</span>`;
  const node = html`<div class="of-chart ${still ? "is-still" : ""}" aria-hidden=${still ? "true" : null}>
    ${still ? null : html`<p class="t-title" aria-hidden="true" ref=${(x) => { say = x; }}></p>`}
    <div class="of-plot" ref=${(x) => { plot = x; }}>${ticks.map(([y, n]) => html`<i class="of-grid" style=${`--y:${y}`}><b class="num">${n}</b></i>`)}<i class="of-grid is-0" style="--y:0"></i>
      <div class="of-bars" style=${`--n:${bars.length}`}>${bars.map(Bar)}</div></div>
  </div>`;
  if (still || !bars.length) return node;
  for (const [k, v] of Object.entries({ role: "slider", tabindex: 0, "aria-label": "看哪一天", "aria-valuemin": 0, "aria-valuemax": last })) plot.setAttribute(k, v);
  const from = (e) => { const r = plot.querySelector(".of-bars").getBoundingClientRect(); pick(Math.max(0, Math.min(last, Math.floor(((e.clientX - r.left) / r.width) * bars.length)))); };
  plot.addEventListener("pointerdown", from);
  plot.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "mouse") from(e); });
  plot.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d) { e.preventDefault(); pick(Math.max(0, Math.min(last, at + d))); } });
  pick(start);
  return node;
}

export default function SalesScreen({ params }) {
  let host, top;
  const seg = Seg(PERIODS.map((p) => p[1]), periodAt(params.period), (i) => { params.period = PERIODS[i][0]; draw(office.get().data); }, "看哪一段時間");
  const el = Screen({ title: SALES.title, back: true, right: html`${DemoTag()}${FreshBtn()}`, mast: html`<div class="of-money">${seg}<div class="of-money-n" ref=${(x) => { top = x; }}></div></div>`, body: html`<div ref=${(x) => { host = x; }}></div>` });

  function draw(d) {
    if (!d) return;
    const id = PERIODS[periodAt(params.period)][0], m = moneyOf(d, id), days = daysOf(d);
    paint(top, JSON.stringify([id, m]), () => html`<span class="t-name">${m.sold}</span>
      ${Yen(m.rev, { size: fitYen(m.rev, 320, 54) })}
      <p class="t-name">${m.profit}</p>
      <div class="cx-nums">${m.nums.map(([n, say]) => html`<div><b class="fat">${n}</b><span>${say}</span></div>`)}</div>`);
    paint(host, JSON.stringify([id, d.stats, d.daily, d.top, d.members]), () => html`
      <section class="section part">${SectionHead(SALES.days)}${Bars(days)}
        <details class="acc of-table"><summary>${SALES.table}</summary><div><table class="spec"><tbody>${[...days].reverse().map((x) => html`<tr><th scope="row">${x.day}</th><td class="num">${nt(x.v)}</td></tr>`)}</tbody></table></div></details></section>
      ${m.best.length ? html`<section class="section part">${SectionHead(SALES.best)}<ol class="list of-best">${m.best.map((x, i) => html`<li class="list-row"><b class="fat">${i + 1}</b>${x.img || x.id ? Pic(x, "thumb-sm") : null}<span class="grow clamp-2 t-name">${x.n}</span><b class="nowrap">${num(x.q)} 件</b></li>`)}</ol></section>` : null}
      <section class="section part">${SectionHead(SALES.mem)}<dl class="cc-kv is-wide">${m.mem.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      ${m.miss ? html`<p class="notice notice-need">${icon("alert")}<span>${m.miss}</span></p>` : null}
      <p class="t-caption t-2">${SALES.note}</p></section>`);
  }
  return live(el, host, draw);
}
