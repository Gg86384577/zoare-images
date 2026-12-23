// 客人看到的店：照裝潢頁調好的樣子畫出來，每顆按鈕都能真的按按看。
// 深色的框（上面的標題列、下面兩顆按鈕）是給賣家自己用的工具，框裡面才是客人看到的畫面。
// 預覽版下單會用一位示範客人（虛構的名字）記一筆喊單，方便把整個流程試一遍；正式版只給看，不會記，免得混進真的喊單。
// 檢舉是示範；店還沒有自己的網址，分享出去的是排好的文字。這些畫面上都會寫清楚。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { badgeFor, groupNotice, notesOf, shareText, soldChart, specLines } from "../data/copy.js";
import { seller, updateStore, addPlusOnes, removePlusOne, choicesOf, stockOf, sized } from "../data/seller.js";
import { sizeOf, chartOf } from "../data/size.js";
import { SizeBoard, SizeTable } from "../core/sizes.js";
import { Face, Photo, Price, lookClass, paintLook, shopNow, whenText } from "./face.js";
import { wordOf } from "./looks.js";
import { isLive } from "../data/session.js";
import { ready, Loading, Seg, copyText, lightOnly, undoToast } from "./kit.js";

const DEMO = ["小晴", "阿凱", "Momo", "雯雯", "大雄"];        // 示範客人（虛構）
const URL = "https://my-shop.example";                        // 示範網址：.example 是保留給範例用的，不會真的連到誰
let demoAt = 0;

/** 從店裡打開的面板也穿上這家店的衣服：顏色、形狀、字都一樣 */
function dress(sheet, look) {
  sheet.el.classList.add("store-sheet", ...lookClass(look).split(" "));
  paintLook(sheet.el, look);
  return sheet;
}

/** 檢舉、封鎖：客人在每家店的最下面都找得到 */
function openReport(name) {
  let why = "";
  const REASONS = ["假貨或仿冒品", "跟圖片、說明不一樣", "收了錢沒有出貨", "騷擾或不當的內容", "其他"];
  const fake = (text) => { s.close(); toast(text, { icon: "eye", ms: 3200 }); };
  const s = openSheet({
    title: `檢舉「${name}」`,
    body: html`
      <p class="t-body">發生什麼事？選一個原因，我們會看過並處理，不會告訴店家是誰檢舉的。</p>
      <div class="choices" role="radiogroup" aria-label="檢舉原因">${REASONS.map((r) => html`<button class="choice" type="button" role="radio" aria-checked="false" @click=${(e) => {
        why = r;
        lightOnly(e.currentTarget, "aria-checked");
      }}><span class="t-name t-strong">${r}</span></button>`)}</div>
      <button class="btn btn-plain" type="button" @click=${() => fake("這是預覽，沒有真的封鎖")}>${icon("lock")}封鎖這家店，以後都不要看到</button>
      <div class="notice">${icon("eye")}<span>你正在預覽，按了不會真的送出。</span></div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button>
      <button class="btn btn-primary" type="button" @click=${(e) => { if (!why) { shake(e.currentTarget); toast("先選一個原因", { icon: "flag" }); return; } fake("這是預覽，沒有真的送出檢舉"); }}>送出檢舉</button>`,
  });
}

/** 分享：介紹整家店，或貼一則開團公告。文字都排好了，複製就能貼 */
export function openShare(shop) {
  const { store, look, views, deadlineText } = shop, open = views.filter((v) => v.room.left !== 0);
  const TEXT = {
    shop: () => shareText({ store, count: open.length, deadlineText, word: look.word, url: isLive() ? "" : URL }),
    round: () => groupNotice(open.map((v) => ({ item: v.item, price: v.price, deadlineText })), store),
  };
  let which = "shop", box, note;
  const paint = () => {
    box.textContent = TEXT[which]();
    note.textContent = which === "shop" ? (isLive() ? "介紹你的店、怎麼買、LINE ID，貼到群組或限動就好。" : "這段文字裡的網址是示範，還不能打開。正式版才會給你自己的網址。") : "把還有貨的商品列成一則，貼到群組就能開團。";
  };
  openSheet({
    title: "分享給客人", className: "sl-share",
    body: html`
      ${Seg([{ id: "shop", name: "介紹我的商城" }, { id: "round", name: "開團公告" }], which, (id) => { which = id; paint(); }, "要分享什麼")}
      <pre class="sl-copy" ref=${(x) => { box = x; }}></pre>
      <div class="notice">${icon("info")}<span ref=${(x) => { note = x; }}></span></div>`,
    foot: html`${typeof navigator.share === "function" ? html`<button class="btn btn-ghost" type="button" @click=${() => navigator.share({ text: TEXT[which]() }).catch(() => {})}>${icon("share")}傳到別的 app</button>` : null}
      <button class="btn btn-primary" type="button" @click=${() => copyText(TEXT[which](), { box, done: "複製好了，貼上就能傳" })}>${icon("copy")}複製文字</button>`,
  });
  paint();
}

export default function Storefront() {
  if (!ready()) return Loading("客人看到的樣子");
  const shop = shopNow(), { store, look, views } = shop, word = wordOf(look.word);
  if (!store.name) {
    return Screen({ title: "客人看到的樣子", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，這裡才有東西可以看。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }

  /* ---------- 下單、私訊、問補貨 ---------- */
  let face;
  const record = (v, { qty = 1, pick = "", card } = {}) => {
    if (isLive()) { toast(`這是預覽。客人${look.word === "plus" ? "喊單" : "下單"}之後，到「整理喊單」記下來就好`, { icon: "eye", ms: 3600 }); return; }
    const who = DEMO[demoAt++ % DEMO.length];
    addPlusOnes([{ who, listingId: v.listing.id, qty, ...(pick ? { pick } : {}) }]);
    const id = seller.get().plusOnes.at(-1)?.id;
    face.sync();
    if (card) card.append(html`<span class="sl-plus-fly" aria-hidden="true" @animationend=${(e) => e.currentTarget.remove()}>+${qty}</span>`);
    undoToast(`示範客人「${who}」${look.word === "plus" ? "喊了" : "買了"} ${qty} 件`, () => { removePlusOne(id); face.sync(); }, { icon: "check" });
  };
  /** 要傳給店家的一段話：複製起來，到 LINE 貼上 */
  const openMessage = (title, text) => {
    let box;
    const s = dress(openSheet({
      title,
      body: html`<p class="t-body">複製下面這段話，到 LINE 貼給店家。</p>
        <pre class="sl-copy" ref=${(x) => { box = x; }}>${text}</pre>
        ${store.lineId ? html`<div class="store-line"><span class="store-line-id"><small>LINE ID</small><b>${store.lineId}</b></span><button class="store-line-copy" type="button" aria-label=${`複製 LINE ID：${store.lineId}`} @click=${() => copyText(store.lineId, { done: "LINE ID 複製好了" })}>${icon("copy")}<span>複製</span></button></div>`
          : html`<div class="notice notice-need">${icon("alert")}<span>你還沒填 LINE ID，客人不知道要傳去哪裡。到「裝潢」的「內容」填一下。</span></div>`}`,
      foot: html`<button class="store-buy" type="button" @click=${() => { copyText(text, { box, done: "訊息複製好了" }); }}>${icon("copy")}<span>複製訊息</span></button>`,
    }), look);
    return s;
  };
  const ask = (v) => openMessage("問什麼時候補貨", `你好，想問「${v.item.name}」還會補貨嗎？\n會的話幫我留 1 件，謝謝！`);

  /* ---------- 商品面板 ---------- */
  function openItem(v) {
    const { item } = v, badge = badgeFor(item), room = stockOf(item), out = room.left === 0, max = room.left ?? 99;
    const kinds = out ? [] : choicesOf(item), picked = kinds.map((k) => (k.options.length === 1 ? k.options[0] : ""));
    let qty = 1, numEl, sumEl, minus, plus;
    const rows = [];
    const paint = () => { numEl.textContent = String(qty); minus.disabled = qty <= 1; plus.disabled = qty >= max; sumEl.textContent = `${word.id === "plus" ? "喊單" : word.name}・${qty} 件 ${nt(v.price * qty)}`; };
    const step = (d) => { qty = Math.min(max, Math.max(1, qty + d)); paint(); bump(numEl); };
    const go = () => {
      const miss = kinds.findIndex((_, i) => !picked[i]);
      if (miss >= 0) { rows[miss].classList.add("is-miss"); shake(rows[miss]); toast(`先選${kinds[miss].label}`, { icon: "tag" }); return; }
      const pick = picked.filter(Boolean).join("・");
      s.close();
      if (word.id === "dm") openMessage("私訊下單", [`你好，我想買「${store.name}」的：`, "", `📌 ${item.name}`, ...(pick ? [`📌 ${pick}`] : []), `📌 ${qty} 件，共 ${nt(v.price * qty)}`, "", "請告訴我怎麼付款，謝謝！"].join("\n"));
      else record(v, { qty, pick });
    };
    // 尺寸表只列這家店真的有賣的尺寸（跟可以選的、貼文裡寫的一樣）
    const notes = notesOf(item), info = sized(item), wearing = !!chartOf(info), have = kinds.flatMap((k) => k.options), chart = soldChart(info, have);
    // 規格一行一個（尺寸、材質、包裝…）；衣服的尺寸排成表，不再一行一行寫
    const specs = specLines(info, { have }).filter((x) => !wearing || /^(材質|說明|包裝|配件長度|容量)：/.test(x));
    const wide = Math.min(480, document.getElementById("device")?.clientWidth || 390) - 36;
    const board = sizeOf(info) ? SizeBoard(info, { width: wide, chipClass: "store-cat" }) : null;
    const s = dress(openSheet({
      title: "商品介紹",
      body: html`<div class="store-detail">
          ${Photo(item, { few: out ? "已完售" : "", eager: true })}
          <h3 class="store-detail-name">${item.name}</h3>
          ${Price(v.price)}
          <ul class="store-facts">
            <li>${icon("truck")}<span>${badge.text}・${whenText(item)}</span></li>
            ${notes.map((x) => html`<li>${icon("check")}<span>${x}</span></li>`)}
            ${specs.map((x) => html`<li>${icon("scale")}<span>${x}</span></li>`)}
            ${out ? null : room.left === null ? null : html`<li>${icon("box")}<span>${room.left <= 5 ? `剩 ${room.left} 件` : "還有貨"}${room.promised ? `，已經有人${word.id === "plus" ? "喊" : "訂"}了 ${room.promised} 件` : ""}</span></li>`}
          </ul>
          ${board ? html`<div class="store-size">${board}</div>` : null}
          ${chart ? html`<div class="store-size">${SizeTable({ ...info, chart })}<p class="store-size-note">單位公分，衣服平放量的（不是身體的尺寸），手工量會差一點。</p></div>` : null}
        </div>
        ${kinds.map((k, i) => { const r = html`<div class="store-choice"><span>${k.label}</span><div role="radiogroup" aria-label=${k.label}>${k.options.map((o) => html`<button class="store-cat ${picked[i] === o ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(picked[i] === o)} @click=${(e) => {
          picked[i] = o; r.classList.remove("is-miss");
          lightOnly(e.currentTarget, "aria-checked");
        }}>${o}</button>`)}</div></div>`; rows.push(r); return r; })}
        ${out || !store.open ? null : html`<div class="store-qty"><span>要幾件</span><span class="stepper" role="group" aria-label="件數"><button type="button" aria-label="減少一件" ref=${(x) => { minus = x; }} @click=${() => step(-1)}>${icon("minus")}</button><output aria-live="polite" ref=${(x) => { numEl = x; }}></output><button type="button" class="is-plus" aria-label="增加一件" ref=${(x) => { plus = x; }} @click=${() => step(1)}>${icon("plus")}</button></span></div>`}`,
      foot: out ? html`<button class="store-buy is-ask" type="button" @click=${() => { s.close(); ask(v); }}>${icon("chat")}<span>問什麼時候補貨</span></button>`
        : store.open ? html`<button class="store-buy" type="button" @click=${go}><span ref=${(x) => { sumEl = x; }}></span></button>` : html`<button class="store-buy" type="button" disabled>休息中，開店再來</button>`,
    }), look);
    if (sumEl) paint();
  }

  /* ---------- 店面 ---------- */
  face = Face(shop, { live: {
    open: openItem,
    // 有顏色、尺寸要選，或是要私訊的，先打開商品面板；其他的點一下就記一件
    buy: (v, btn, card) => { if (word.id === "dm" || choicesOf(v.item).length) openItem(v); else { bump(btn); record(v, { card }); } },
    ask,
    copyLine: () => copyText(store.lineId, { done: "LINE ID 複製好了" }),
    report: () => openReport(store.name),
  } });

  /* ---------- 深色的框：說明現在是預覽，還有什麼要補 ---------- */
  const strip = !store.open ? ["你現在關店中", "客人看到「休息中」，不能下單。", "開店", () => { updateStore({ open: true }); toast("開店了，客人可以下單", { icon: "store" }); nav.refresh(); }]
    : !seller.get().listings.length ? ["還沒有商品", "客人看到的是空的，先放幾款上去。", "去上架", () => nav.push("library")]
      : !views.length ? ["現在沒有在賣的商品", "上架的都暫停或關掉了。", "去打開", () => nav.tab("mall")]
        : !store.lineId ? ["還沒填 LINE ID", "客人找不到你，填一下比較好。", "去填", () => nav.push("decorate", { tab: "text" })]
          : isLive() ? ["這是預覽", "你的客人看到的就是這個樣子。"] : ["都能按按看", "下單會記成示範客人，可以復原。"];
  const body = html`<div class="sl-preview-tip"><span class="grow"><b>${strip[0]}</b>　${strip[1]}</span>${strip[2] ? html`<button class="btn btn-soft" type="button" @click=${strip[3]}>${strip[2]}</button>` : null}</div>${face}`;

  const el = Screen({
    title: "預覽：客人看到的樣子", back: true, pg: "ink", mast: false, className: "sl sl-preview pg-ink", body,
    cta: html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => nav.push("decorate")}>${icon("edit")}改裝潢</button>
      <button class="btn btn-primary btn-lg" type="button" @click=${() => openShare(shop)}>${icon("share")}分享給客人</button>`,
  });
  return el;
}
