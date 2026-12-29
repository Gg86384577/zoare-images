// 我的商城 — 店裡的商品面板（照片、售價、到貨、尺寸、選款式、選件數）。
// 兩個地方共用，客人看到的才會跟賣家預覽的一模一樣：
//   seller/storefront.js  賣家自己的預覽（資料在這台手機上）
//   seller/visit.js       客人點連結看到的店（資料是伺服器給的「客人看得到的那一份」）
// 這裡印出來的字客人都看得到：不能有進貨價、廠商、代號、批發條件。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { bump, shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { badgeFor, notesOf, soldChart, specLines } from "../data/copy.js";
import { sizeOf, chartOf } from "../data/size.js";
import { SizeBoard, SizeTable } from "../core/sizes.js";
import { Photo, Price, lookClass, paintLook, spareOf, whenText } from "./face.js";
import { wordOf } from "./looks.js";
import { lightOnly } from "./kit.js";

/** 從店裡打開的面板也穿上這家店的衣服：顏色、形狀、字都一樣 */
export function dress(sheet, look) {
  sheet.el.classList.add("store-sheet", ...lookClass(look).split(" "));
  paintLook(sheet.el, look);
  return sheet;
}

/**
 * 商品介紹那幾行：[圖示, 字]（哪裡來什麼時候到、賣家寫的重點、規格、還有幾件），和衣服的尺寸表。
 * 尺寸表只列這家店真的有賣的尺寸（跟可以選的、貼文裡寫的一樣）；規格一行一個（尺寸、材質、包裝…），衣服的尺寸排成表就不再一行一行寫
 */
export function itemSay(v, { word, room, kinds = [], info = v.item, notes, specs }) {
  const { item } = v, wearing = !!chartOf(info), have = kinds.flatMap((k) => k.options), chart = soldChart(info, have);
  const lines = specs || specLines(info, { have }).filter((x) => !wearing || /^(材質|說明|包裝|配件長度|容量)：/.test(x));
  const left = room.left === 0 || room.left === null ? [] : [["box", `${room.left <= 5 ? `剩 ${room.left} 件` : "還有貨"}${room.promised ? `，已經有人${word.id === "plus" ? "喊" : "訂"}了 ${room.promised} 件` : ""}`]];
  return { chart, facts: [["truck", `${badgeFor(item).text}・${whenText(item)}`], ...(notes || notesOf(item)).map((x) => ["check", x]), ...lines.map((x) => ["scale", x]), ...left] };
}
export const CHART_NOTE = "單位公分，衣服平放量的（不是身體的尺寸），手工量會差一點。";

/**
 * 打開一個商品。
 *   v：{ item, price }　store、look：這家店
 *   room：{ left（null＝不限量）, promised }　kinds：可以選的 [{ label, options }]　info：帶著尺寸的商品（沒給就是 v.item）
 *   notes、specs：有給就直接印（客人那一頁是存好的字）；沒給就照商品算
 *   say(qty)：按鈕上的字　go({ qty, pick, picks })：選好按下去（面板會先關）　ask()：賣完了問補貨
 */
export function openItemSheet(v, { store, look, room, kinds = [], info = v.item, notes, specs, say, go, ask }) {
  const { item } = v, word = wordOf(look.word), out = room.left === 0, max = Math.min(99, room.left ?? 99);
  const picked = kinds.map((k) => (k.options.length === 1 ? k.options[0] : ""));
  let qty = 1, numEl, sumEl, minus, plus;
  const rows = [];
  const label = say || ((n) => `${word.id === "plus" ? "喊單" : word.name}・${n} 件 ${nt(v.price * n)}`);
  const paint = () => { numEl.textContent = String(qty); minus.disabled = qty <= 1; plus.disabled = qty >= max; sumEl.textContent = label(qty); };
  const step = (d) => { qty = Math.min(max, Math.max(1, qty + d)); paint(); bump(numEl); };
  const send = () => {
    const miss = kinds.findIndex((_, i) => !picked[i]);
    if (miss >= 0) { rows[miss].classList.add("is-miss"); shake(rows[miss]); toast(`先選${kinds[miss].label}`, { icon: "tag" }); return; }
    s.close();
    go({ qty, pick: picked.filter(Boolean).join("・"), picks: [...picked] });
  };
  const { chart, facts } = itemSay(v, { word, room, kinds, info, notes, specs });
  const wide = Math.min(480, document.getElementById("device")?.clientWidth || 390) - 36;
  const board = sizeOf(info) ? SizeBoard(info, { width: wide, chipClass: "store-cat", spare: spareOf(item) }) : null;
  const s = dress(openSheet({
    title: "商品介紹",
    body: html`<div class="store-detail">
        ${Photo(item, { few: out ? "已完售" : "", eager: true })}
        <h3 class="store-detail-name">${item.name}</h3>
        ${Price(v.price)}
        <ul class="store-facts">${facts.map(([ic, x]) => html`<li>${icon(ic)}<span>${x}</span></li>`)}</ul>
        ${board ? html`<div class="store-size">${board}</div>` : null}
        ${chart ? html`<div class="store-size">${SizeTable({ ...info, chart })}<p class="store-size-note">${CHART_NOTE}</p></div>` : null}
      </div>
      ${kinds.map((k, i) => { const r = html`<div class="store-choice"><span>${k.label}</span><div role="radiogroup" aria-label=${k.label}>${k.options.map((o) => html`<button class="store-cat ${picked[i] === o ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(picked[i] === o)} @click=${(e) => {
        picked[i] = o; r.classList.remove("is-miss");
        lightOnly(e.currentTarget, "aria-checked");
      }}>${o}</button>`)}</div></div>`; rows.push(r); return r; })}
      ${out || !store.open ? null : html`<div class="store-qty"><span>要幾件</span><span class="stepper" role="group" aria-label="件數"><button type="button" aria-label="減少一件" ref=${(x) => { minus = x; }} @click=${() => step(-1)}>${icon("minus")}</button><output aria-live="polite" ref=${(x) => { numEl = x; }}></output><button type="button" class="is-plus" aria-label="增加一件" ref=${(x) => { plus = x; }} @click=${() => step(1)}>${icon("plus")}</button></span></div>`}`,
    foot: out ? html`<button class="store-buy is-ask" type="button" @click=${() => { s.close(); ask(); }}>${icon("chat")}<span>問什麼時候補貨</span></button>`
      : store.open ? html`<button class="store-buy" type="button" @click=${send}><span ref=${(x) => { sumEl = x; }}></span></button>` : html`<button class="store-buy" type="button" disabled>休息中，開店再來</button>`,
  }), look);
  if (sumEl) paint();
  return s;
}
