// 客人看到的店：照裝潢頁調好的樣子畫出來，每顆按鈕都能真的按按看。
// 淡灰的外框（上面的標題列、下面兩顆按鈕）是給賣家自己用的工具，圓角的那一張才是客人看到的畫面。
// 這裡跟客人點連結看到的是同一套（seller/buyflow.js）：點商品 → 選件數 → 填名字和聯絡方式 → 送出。
// 預覽版送出會記一張示範的單（名字是虛構的），方便把整個流程試一遍；正式版只給看，不會真的送出，免得混進真的訂單。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { groupNotice, shareText } from "../data/copy.js";
import { seller, updateStore, choicesOf, stockOf, sized } from "../data/seller.js";
import { demoOrder } from "../data/mallsync.js";
import { Face, shopNow } from "./face.js";
import { buyFlow, linkShop } from "./buyflow.js";
import { LinkBox } from "./linkbox.js";
import { isLive } from "../data/session.js";
import { ready, Loading, Seg, copyText } from "./kit.js";

export const SHARE_KINDS = [{ id: "shop", name: "介紹我的商城" }, { id: "round", name: "開團公告" }];
/** 要貼出去的字：shop 介紹整家店｜round 開團公告。url 正式版發布好才有（示範網址只給看，不寫進要貼出去的文字） */
export function shareSay(shop, which, { url = "", real = false } = {}) {
  const { store, look, views, deadlineText } = shop, open = views.filter((v) => v.room.left !== 0);
  return which === "round"
    ? { text: groupNotice(open.map((v) => ({ item: v.item, price: v.price, deadlineText })), store, { url }), note: "把還有貨的商品列成一則，貼到群組就能開團。" }
    : { text: shareText({ store, count: open.length, deadlineText, word: look.word, url }), note: `介紹你的店、怎麼買、LINE ID${real ? "和商城連結" : ""}，貼到群組或限動就好。${real ? "" : "正式版會把你的商城連結也寫進去。"}` };
}
/** 預覽最上面那一條：現在是什麼狀況、還有什麼要補。go＝按鈕要做的事：open 開店｜library｜mall｜line 去填 LINE ID */
export function stripOf({ store, views }, live) {
  return !store.open ? { title: "你現在關店中", text: "客人看到「休息中」，不能下單。", word: "開店", go: "open" }
    : !seller.get().listings.length ? { title: "還沒有商品", text: "客人看到的是空的，先放幾款上去。", word: "去上架", go: "library" }
      : !views.length ? { title: "現在沒有在賣的商品", text: "上架的都暫停或關掉了。", word: "去打開", go: "mall" }
        : !store.lineId ? { title: "還沒填 LINE ID", text: "客人找不到你，填一下比較好。", word: "去填", go: "line" }
          : live ? { title: "這是預覽", text: "客人點連結看到的就是這個樣子。" } : { title: "都能按按看", text: "送出會記成一張示範的單。" };
}
/** 分享：介紹整家店，或貼一則開團公告。文字都排好了，複製就能貼 */
export function openShare(shop) {
  const real = isLive();
  let url = "";
  let which = "shop", box, note;
  const now = () => shareSay(shop, which, { url, real });
  const paint = () => { const { text, note: say } = now(); box.textContent = text; note.textContent = say; };
  openSheet({
    title: "分享給客人", className: "sl-share",
    body: html`
      ${LinkBox({ onUrl: (u) => { url = u; paint(); } })}
      ${Seg(SHARE_KINDS, which, (id) => { which = id; paint(); }, "要分享什麼")}
      <pre class="sl-copy" ref=${(x) => { box = x; }}></pre>
      <div class="notice">${icon("info")}<span ref=${(x) => { note = x; }}></span></div>`,
    foot: html`${typeof navigator.share === "function" ? html`<button class="btn btn-ghost" type="button" @click=${() => navigator.share({ text: now().text }).catch(() => {})}>${icon("share")}傳到別的 app</button>` : null}
      <button class="btn btn-primary" type="button" @click=${() => copyText(now().text, { box, done: "複製好了，貼上就能傳" })}>${icon("copy")}複製文字</button>`,
  });
  paint();
}

/** 送出示範的單：先看還剩幾件。不行就丟出看得懂的錯誤（data.left＝還剩幾件） */
export function demoSend(shop, { v, qty, pick, name, contact, how, note }) {
  const room = stockOf(v.item);
  if (room.left != null && qty > room.left) throw Object.assign(new Error(room.left ? `只剩 ${room.left} 件` : "賣完了"), { known: true, data: { left: room.left } });
  const way = shop.pickups.find((x) => x.id === how);
  return demoOrder({ listingId: v.listing.id, name: v.item.name, price: v.price, qty, pick, who: name, contact, how: way ? { id: way.id, name: way.name, fee: way.fee } : null, note });
}

export default function Storefront({ params = {} } = {}) {
  if (!ready()) return Loading("客人看到的樣子");
  const shop = linkShop(shopNow()), { store, views } = shop;
  if (!store.name) {
    return Screen({ title: "客人看到的樣子", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("store")}<p class="t-title">還沒開店</p><p class="t-caption">先幫商城取個名字，這裡才有東西可以看。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("mall")}>去開店</button></div></div>` });
  }

  /* ---------- 店面和下單 ---------- */
  let face;
  const flow = buyFlow({
    shop, mode: isLive() ? "mine" : "demo", sync: () => face.sync(),
    roomOf: (v) => stockOf(v.item), kindsOf: (v) => choicesOf(v.item), infoOf: (v) => sized(v.item),
    send: async (x) => demoSend(shop, x),
  });
  face = Face(shop, { live: flow.live });

  /* ---------- 外框：說明現在是預覽，還有什麼要補 ---------- */
  const strip = stripOf(shop, isLive());
  const GO = { open: () => { updateStore({ open: true }); toast("開店了，客人可以下單", { icon: "store" }); nav.refresh(); }, library: () => nav.push("library"), mall: () => nav.tab("mall"), line: () => nav.push("decorate", { tab: "text" }) };
  const body = html`<div class="sl-preview-tip"><span class="grow"><b>${strip.title}</b>，${strip.text}</span>${strip.word ? html`<button class="btn btn-soft" type="button" @click=${GO[strip.go]}>${strip.word}</button>` : null}</div>${face}`;

  const el = Screen({
    title: "預覽：客人看到的樣子", back: true, mast: false, className: "sl sl-preview", body,
    cta: html`<button class="btn btn-ghost btn-lg" type="button" @click=${() => nav.push("decorate")}>${icon("edit")}改裝潢</button>
      <button class="btn btn-primary btn-lg" type="button" @click=${() => openShare(shop)}>${icon("share")}分享給客人</button>`,
  });
  // 從某個商品的「看客人點開的樣子」進來：直接打開那個商品（客人點商品連結就是這樣）
  let shown = false;
  el.onShow = () => {
    if (shown || !params.p) return;
    shown = true;
    const v = views.find((x) => x.listing.id === params.p);
    if (v) flow.openItem(v); else toast("這款現在沒有在賣，客人點連結會看到店裡其他的商品", { icon: "info", ms: 3600 });
  };
  return el;
}
