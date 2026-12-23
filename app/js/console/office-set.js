// 調度台 — 後台｜收款資料、公告：客人付款時看到的帳號和 LINE Pay、逛逛那頁的公告
// 自動對帳會比對這裡的帳號和收款人，改錯了客人的截圖會對不上，所以存之前再看一次。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { office, CMD, act } from "../data/office.js";
import { live, FreshBtn, DemoTag, Paper, ask } from "./office-ui.js";
import { paint } from "./inbox.js";

/** 一種收款方式：改了才能存 */
function Pay({ id, label, hint, now, cmd }) {
  let box, btn;
  const same = () => box.value.trim() === String(now || "").trim();
  const save = () => {
    if (!box.value.trim()) { box.focus(); toast("先填收款資料", { icon: "info" }); return; }
    ask({ title: `${label}改成這樣？`, body: html`<p class="t-body of-say">${box.value.trim()}</p><p class="t-caption">之後下單的客人會看到這個。再看一次帳號有沒有打錯。</p>`, line: false, yes: "存起來", go: () => act(cmd(box.value)), done: `${label}改好了` });
  };
  return html`<div class="field"><label for=${id}>${label}</label>
    <textarea class="textarea" id=${id} rows="4" ref=${(x) => { box = x; x.value = now || ""; }} @input=${() => { btn.disabled = same(); }}></textarea>
    <p class="field-hint">${hint}</p>
    <button class="btn btn-ghost" type="button" disabled ref=${(x) => { btn = x; }} @click=${save}>${/^[A-Za-z]/.test(label) ? "存 " : "存"}${label}</button></div>`;
}

export default function PaySetScreen() {
  let host;
  const el = Screen({ title: "收款資料", desk: true, back: true, className: "of-screen", right: html`${DemoTag()}${FreshBtn()}`, body: html`<div ref=${(x) => { host = x; }}></div>` });

  function addNews() {
    let t;
    ask({
      title: "寫一則公告",
      body: html`<div class="field"><label class="sr-only" for="of-news">公告</label><textarea class="textarea" id="of-news" rows="3" placeholder="例如：年底出貨到 12/30，1/4 恢復" ref=${(x) => { t = x; }}></textarea><p class="field-hint">日期會自動加上。最多留 10 則，舊的會自己不見。</p></div>`,
      line: "不會傳 LINE；客人打開商城就看得到",
      yes: "貼出去",
      go: () => { if (!t.value.trim()) { t.closest(".field").classList.add("is-error"); t.focus(); return null; } return act(CMD.news(t.value.trim().slice(0, 300))); },
      done: "公告貼好了",
    });
  }
  const dropNews = (i, x) => ask({ title: "拿掉這則公告？", body: x.t, line: false, yes: "拿掉", no: "留著", go: () => act(CMD.newsOff(i)), done: "拿掉了" });

  function draw(d) {
    const s = d.settings || {}, news = s.news || [];
    // 他正在改的時候不要把打到一半的字蓋掉：只有伺服器上的內容真的變了才重畫
    paint(host, JSON.stringify([s.bank, s.linepay, news]), () => html`
      <section class="of-part">${Paper(html`${Pay({ id: "of-bank", label: "轉帳資料", hint: "銀行、帳號、戶名。自動對帳會比對帳號。", now: s.bank, cmd: CMD.bank })}`)}</section>
      <section class="of-part">${Paper(html`${Pay({ id: "of-line", label: "LINE Pay", hint: "收款人的名字要跟客人截圖上看到的一樣。", now: s.linepay, cmd: CMD.linepay })}`)}</section>
      <section class="of-part"><h2 class="t-h1">公告</h2>
        ${Paper(html`${news.length ? html`<ul class="list is-plain">${news.map((x, i) => html`<li class="list-row"><span class="col grow"><b class="t-name">${x.t}</b><span>${x.d}</span></span><button class="icon-btn" type="button" aria-label=${`拿掉公告：${x.t}`} @click=${() => dropNews(i, x)}>${icon("trash")}</button></li>`)}</ul>` : html`<p class="t-body">現在沒有公告。</p>`}
        <button class="btn btn-ghost btn-block" type="button" @click=${addNews}>${icon("plus")}寫一則公告</button>`)}</section>`);
  }
  return live(el, host, draw);
}
