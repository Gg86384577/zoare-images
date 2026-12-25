// 調度台 — 後台｜收款資料、公告：客人付款時看到的帳號和 LINE Pay、逛逛那頁的公告
// 自動對帳會比對這裡的帳號和收款人，改錯了客人的截圖會對不上，所以存之前再看一次。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { toast } from "../core/sheet.js";
import { refresh } from "../data/office.js";
import { live, blank, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { NODATA, PAY, PAYSET } from "./officesay.js";
import { paint } from "./inbox.js";

/** 一種收款方式：改了才能存 */
function Pay(id, now) {
  let box, btn;
  const { label, hint, save } = PAY[id], same = () => box.value.trim() === String(now || "").trim();
  const go = () => { if (box.value.trim()) ask("pay", id, box.value); else { box.focus(); toast(PAYSET.first, { icon: "info" }); } };
  return html`<div class="field"><label for=${`of-${id}`}>${label}</label>
    <textarea class="textarea" id=${`of-${id}`} rows="4" ref=${(x) => { box = x; x.value = now || ""; }} @input=${() => { btn.disabled = same(); }}></textarea>
    <p class="field-hint">${hint}</p>
    <button class="btn btn-soft" type="button" disabled ref=${(x) => { btn = x; }} @click=${go}>${save}</button></div>`;
}

export default function PaySetScreen() {
  let host, bank, line, board;
  const el = Screen({ title: PAYSET.title, sub: PAYSET.sub, back: true, right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });

  function draw(d) {
    const s = d.settings, news = s?.news || [];
    if (!s) {      // 這次沒讀到：不能給空白的格子，會以為收款資料不見了。他正在改的時候就先留著
      if (!bank?.isConnected && host.__sig !== "miss") blank({ host }, { sig: "miss", title: PAYSET.miss[0], text: PAYSET.miss[1], body: html`<button class="btn btn-primary" type="button" @click=${() => refresh()}>${NODATA.again}</button>` });
      return;
    }
    if (!bank?.isConnected) {
      host.__sig = undefined;
      mount(host, html`<section class="section part" ref=${(x) => { bank = x; }}></section><section class="section part" ref=${(x) => { line = x; }}></section><section class="section part" ref=${(x) => { board = x; }}></section>`);
    }
    // 三塊分開畫：他正在改的時候不要把打到一半的字蓋掉，存了轉帳資料也不會動到 LINE Pay 那一格
    paint(bank, JSON.stringify(s.bank || ""), () => Pay("bank", s.bank));
    paint(line, JSON.stringify(s.linepay || ""), () => Pay("linepay", s.linepay));
    paint(board, JSON.stringify(news), () => html`${SectionHead(PAYSET.news)}
        ${news.length ? html`<ul class="list of-lines">${news.map((x, i) => html`<li class="list-row"><span class="col grow"><b class="t-name">${x.t}</b><span>${x.d}</span></span><button class="icon-btn" type="button" aria-label=${`拿掉公告：${x.t}`} @click=${() => ask("newsOff", i, x)}>${icon("trash")}</button></li>`)}</ul>` : html`<div class="soft-box"><p class="t-caption t-2">${PAYSET.none}</p></div>`}
        <button class="btn btn-soft btn-block" type="button" @click=${() => ask("news")}>${icon("plus")}${PAYSET.add}</button>`);
  }
  return live(el, host, draw);
}
