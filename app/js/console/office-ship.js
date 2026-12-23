// 調度台 — 後台｜寄貨：東西到齊的一張一列，按「寄出」；也可以整批複製去賣貨便建單，拿到代碼再整批貼回來
// 下面是在等客人說要不要先寄的，還有不用湊單、要跟廠商調貨的。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { copyText } from "../core/copy.js";
import { num } from "../core/format.js";
import { rowsOf, orderOf, office, shipAll, parseCodes, shipSheet, directOf, partOf, leftOf } from "../data/office.js";
import { live, FreshBtn, DemoTag, ask, askShip, askDgShip, Thumbs } from "./office-ui.js";
import { paint, setText } from "./inbox.js";

/** 整批貼代碼：一行一張「訂單編號 寄件代碼 國際運費」 */
function askMany(d) {
  let box, hint, wrap;
  const example = (d.pools?.ready || []).slice(0, 2).map((r, i) => `${r.id} E6300000012${i + 1} 400`).join("\n") || "ZO2612221234 E63000000121 400";
  const check = () => { const { rows, bad } = parseCodes(box.value); hint.textContent = !box.value.trim() ? "訂單編號、寄件代碼、國際運費，中間空一格。運費還不知道就不用打。" : bad.length ? `有 ${bad.length} 行看不懂：${bad[0].slice(0, 24)}` : `看懂了，${rows.length} 張`; wrap.classList.toggle("is-error", !!bad.length); return { rows, bad }; };
  return ask({
    title: "整批貼寄件代碼",
    body: html`<div class="field" ref=${(x) => { wrap = x; }}><label for="of-many">一行一張</label><textarea class="textarea num" id="of-many" rows="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder=${example} ref=${(x) => { box = x; }} @input=${check}></textarea><p class="field-hint" aria-live="polite" ref=${(x) => { hint = x; }}>訂單編號、寄件代碼、國際運費，中間空一格。運費還不知道就不用打。</p></div>`,
    line: "會傳 LINE 給每一位：寄出了、寄件代碼、運費多少",
    yes: "全部寄出",
    go: () => { const { rows, bad } = check(); if (bad.length || !rows.length) { wrap.classList.add("is-error"); if (!rows.length && !bad.length) hint.textContent = "先把代碼貼上來"; box.focus(); return null; } return shipAll(rows); },
    done: (r) => r.text,
  });
}

export default function ShipScreen({ params }) {
  let host, say, jumped = false;
  const el = Screen({ title: "寄貨", sub: html`<span ref=${(x) => { say = x; }}>貨到齊的會排到這裡，先付款的先寄</span>`, back: true, right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });

  /** 一張要寄的：誰、寄什麼、寄到哪、按「寄出」 */
  const One = ({ o, items, note, go, word = "寄出" }) => html`<li class="of-ship"><button class="col" type="button" @click=${() => nav.push("order", { id: o.id })}><b class="t-title clamp-1">${o.name}</b><span class="t-caption t-2">${[note, o.form?.addr].filter(Boolean).join("・")}</span>${Thumbs(items, 4)}</button>
    ${go ? html`<button class="btn btn-soft" type="button" aria-label=${`${o.name}的，${word}`} @click=${go}>${word}</button>` : icon("chev-r", "chev")}</li>`;
  const Part = (title, list, body, { at = "", head = null } = {}) => html`<section class="section part" data-part=${at}><div class="section-head"><h2 class="t-h1">${title}<span class="cx-n">${list.length}</span></h2></div>${head}<ul class="of-ships">${list.map(body)}</ul></section>`;
  const cnt = (list) => `${num(list.reduce((n, i) => n + (i.q || 0), 0))} 件`;

  function draw(d) {
    const rows = rowsOf(d), P = d.pools || {}, set = new Map((P.ready || []).map((r) => [r.id, r]));
    const ready = rows.filter((r) => r.stage === "ship"), bulk = ready.filter((r) => set.has(r.o.id)), direct = rows.filter((r) => r.stage === "direct"), hold = rows.filter((r) => r.stage === "hold");
    // 先付款的先寄：照伺服器排好的順序，代購的接在後面
    const order = [...(P.ready || []).map((r) => r.id)], rank = (id) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
    ready.sort((a, b) => rank(a.o.id) - rank(b.o.id));
    setText(say, !ready.length && !direct.length ? "貨到齊的會排到這裡，先付款的先寄" : [ready.length ? `${ready.length} 筆可以寄了` : "", direct.length ? `${direct.length} 筆要調貨` : ""].filter(Boolean).join("，"));
    paint(host, JSON.stringify([ready, direct, hold, P.ready, P.hold]), () => html`
      ${ready.length ? Part("可以寄了", ready, ({ o }) => { const r = set.get(o.id), items = r?.items || o.lines; return One({ o, items, note: r?.waiting?.length ? `先寄 ${cnt(items)}` : cnt(items), go: () => { const x = orderOf(office.get().data, o.id) || o; return x.plat === "daigou" ? askDgShip(x) : askShip(x, (x.mst || []).some((g) => g.k === "arr") ? "已到貨" : "全部"); } }); },
          { head: bulk.length > 1 ? html`<div class="soft-box of-bulk"><p class="t-caption"><b>很多張一起寄：</b>先把資料複製到賣貨便建單，拿到代碼再整批貼回來。</p>
            <div class="row g3"><button class="btn" type="button" @click=${() => copyText(shipSheet(d), `${bulk.length} 張的寄件資料複製好了`)}>${icon("copy")}複製資料</button><button class="btn" type="button" @click=${() => askMany(office.get().data)}>貼代碼</button></div></div>` : null })
        : html`<section class="section part"><div class="soft-box"><p class="t-title">現在沒有要寄的</p><p class="t-caption t-2">貨到了，到「叫貨」按「到貨了」，到齊的就會排到這裡。</p></div></section>`}
      ${direct.length ? Part("要調貨", direct, ({ o }) => { const who = directOf(o), items = partOf(o, who); return One({ o, items, note: who === "全部" ? cnt(items) : `先寄 ${cnt(items)}，還有 ${leftOf(o).length - 1} 家在湊或還沒到`, go: () => { const x = orderOf(office.get().data, o.id) || o; return askShip(x, directOf(x)); }, word: "調到了，寄出" }); }) : null}
      ${hold.length ? Part("先等等", hold, ({ o }) => { const h = (P.hold || []).find((x) => x.id === o.id); return One({ o, items: h?.items || o.lines, note: h?.choice === "等齊" ? "客人說等到齊再寄" : "有一部分到了，等客人說要不要先寄" }); }, { at: "hold" }) : null}`);
    if (params.at === "hold" && !jumped) { jumped = true; requestAnimationFrame(() => host.querySelector('[data-part="hold"]')?.scrollIntoView({ block: "start" })); }
  }
  return live(el, host, draw);
}
