// 調度台 — 後台｜訂單：現在卡在哪一步的，一步一種標籤；可以照平台看，也可以找客人、電話、商品、訂單編號
// 一張單一列，名字旁邊寫現在輪到誰：有顏色的等你做，灰的在等別人。要對帳的直接在這裡按「收到了」。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { nt, num } from "../core/format.js";
import { office, findOrders, countStages, sumOf, STAGES, PLATS, isDemo } from "../data/office.js";
import { live, FreshBtn, DemoTag, OrderRow } from "./office-ui.js";
import { Seg } from "./modules.js";
import { syncList } from "./inbox.js";

const PAGE = 30;
const ONLY = { intl: "運費沒填", diff: "有差額" };

export default function OrdersScreen({ params: p }) {
  // 看哪一種、找什麼都記在這一頁的 params，看完一張單回來還在
  p.plat = p.plat || "all"; p.stage = p.stage || "all"; p.q = p.q || "";
  let host, chips, list, foot, note, input, shown = PAGE;
  const again = () => { shown = PAGE; draw(office.get().data); el.scrollEl.scrollTop = 0; };
  const seg = Seg(PLATS.map((x) => x[1]), Math.max(0, PLATS.findIndex((x) => x[0] === p.plat)), (i) => { p.plat = PLATS[i][0]; if (p.stage !== "all" && !countStages(office.get().data, p.plat)[p.stage]) p.stage = "all"; p.only = ""; again(); }, "看哪一種訂單");
  const el = Screen({
    title: "訂單",
    back: true,
    className: "of-screen",
    right: html`${DemoTag()}${FreshBtn()}`,
    mast: html`<div class="of-find"><label class="search">${icon("search")}<input type="search" enterkeyhint="search" placeholder="客人、電話、商品、訂單編號" aria-label="找訂單" value=${p.q} ref=${(x) => { input = x; }} @input=${() => { p.q = input.value; again(); }}></label>${seg}</div>`,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  function Chips(d) {
    const n = countStages(d, p.plat), all = Object.values(n).reduce((a, b) => a + b, 0);
    const pick = (stage) => { p.stage = stage; p.only = ""; again(); };
    const one = (id, label, count, on) => html`<button class="chip ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} @click=${() => pick(id)}>${STAGES[id]?.who === "me" ? html`<i class="dot ${STAGES[id].cls === "is-stuck" ? "dot-warn" : "dot-need"}"></i>` : null}${label} <span class="num">${count}</span></button>`;
    return html`${p.only ? html`<button class="chip is-on" type="button" aria-label=${`只看${ONLY[p.only]}的，點一下看全部`} @click=${() => pick("all")}>${ONLY[p.only]}${icon("x")}</button>` : null}
      ${one("all", "全部", all, p.stage === "all" && !p.only)}${Object.entries(STAGES).filter(([id]) => n[id]).map(([id, s]) => one(id, s.label, n[id], p.stage === id))}`;
  }

  function draw(d) {
    if (!d) return;
    if (!list?.isConnected) {
      mount(host, html`<div class="section sticky-bar of-chips"><div class="chips hscroll" role="group" aria-label="卡在哪一步" ref=${(x) => { chips = x; }}></div></div>
        <p class="of-note" aria-live="polite" ref=${(x) => { note = x; }}></p>
        <ul class="of-list of-orders cx-list" ref=${(x) => { list = x; }}></ul><div class="of-foot" ref=${(x) => { foot = x; }}></div>`);
    }
    const rows = findOrders(d, p), left = chips.scrollLeft;
    mount(chips, Chips(d));
    chips.scrollLeft = left;
    if (!draw.once) { draw.once = true; const on = chips.querySelector(".is-on"); if (on) requestAnimationFrame(() => { chips.scrollLeft = on.offsetLeft - 14; }); }
    note.textContent = rows.length ? `${num(rows.length)} 筆，共 ${nt(sumOf(rows))}` : "";
    syncList(list, rows.slice(0, shown), { key: (r) => r.o.id, sig: (r) => JSON.stringify([r.stage, r.o.total, r.o.qty, r.o.name, r.o.paid5, r.o.lines.map((l) => l.img || l.id)]), render: (r) => OrderRow(r), wrap: () => html`<li></li>` });
    mount(foot, rows.length > shown ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>再看 ${Math.min(PAGE, rows.length - shown)} 筆</button>`
      : rows.length ? null : html`<div class="empty"><p class="t-title">${p.q ? `找不到「${p.q}」` : "這裡沒有訂單"}</p><p class="t-name">${p.q ? "換客人的 LINE 名字、電話，或商品的一兩個字試試。" : isDemo ? "換一個標籤看看。" : "有新的單進來就會出現。"}</p></div>`);
  }
  return live(el, host, draw);
}
