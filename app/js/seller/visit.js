// 客人點連結看到的店（VIP 自己的商城）：/app/?m=商城代號[&p=商品]
// 不用登入、不用下載：打開就是那家店，點商品 → 填名字和聯絡方式 → 送出，店家就收到。
// 這一頁沒有 ZOARÉ 的分頁列和招牌，客人看到的只有那家店；資料是伺服器給的「客人看得到的那一份」（沒有進貨價那些）。
// 預覽版沒有伺服器：畫的是這台手機上的示範商城，下的單記成示範的單。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { toast } from "../core/sheet.js";
import { LIVE } from "../config.js";
import { ask, at } from "../live/api.js";
import { shopOf } from "../data/malldoc.js";
import { demoOrder } from "../data/mallsync.js";
import { choicesOf, stockOf, sized } from "../data/seller.js";
import { Face, shopNow } from "./face.js";
import { buyFlow, linkShop } from "./buyflow.js";
import { fixLook } from "./looks.js";
import { tileOf } from "./tile.js";

/** 還在載入、找不到、休息中、連不上：都是一張置中的小卡 */
const Card = (ic, title, text, more = null) => html`<div class="sl-visit-card">${icon(ic)}<h1 class="t-h1">${title}</h1><p class="t-body t-2">${text}</p>${more}</div>`;

export default function Visit({ params = {} } = {}) {
  const m = String(params.m || ""), p = String(params.p || ""), real = !!LIVE;
  let host, opened = false;
  const el = Screen({ title: real ? "" : "客人點開的樣子", navbar: !real, back: !real && nav.depth > 1, root: real, mast: false, className: "sl sl-preview sl-visit",
    body: html`<div class="sl-visit-host" ref=${(x) => { host = x; }}></div>` });

  /** 畫店面；有指定商品就直接打開它 */
  function show(shop, more) {
    let face;
    const flow = buyFlow({ shop, m, sync: () => face.sync(), ...more });
    face = Face(shop, { live: flow.live });
    mount(host, face);
    if (opened) return;
    opened = true;
    if (!p) return;
    const v = shop.views.find((x) => x.listing.id === p);
    if (v) flow.openItem(v); else toast("這個商品下架了，看看店裡其他的", { icon: "info", ms: 3600 });
  }

  /* ---------- 預覽版：這台手機上的示範商城 ---------- */
  function demo() {
    const shop = linkShop(shopNow());
    if (!shop.store.name) { mount(host, Card("store", "還沒有店", "這是預覽。先到「我的商城」開一家示範的店，這裡才有東西可以看。")); return; }
    show(shop, { mode: "demo", roomOf: (v) => stockOf(v.item), kindsOf: (v) => choicesOf(v.item), infoOf: (v) => sized(v.item),
      send: async ({ v, qty, pick, name, contact, how, note }) => {
        const room = stockOf(v.item);
        if (room.left != null && qty > room.left) throw Object.assign(new Error(room.left ? `只剩 ${room.left} 件` : "賣完了"), { known: true, data: { left: room.left } });
        const way = shop.pickups.find((x) => x.id === how);
        return demoOrder({ listingId: v.listing.id, name: v.item.name, price: v.price, qty, pick, who: name, contact, how: way ? { id: way.id, name: way.name, fee: way.fee } : null, note });
      } });
  }

  /* ---------- 正式版：跟伺服器拿那家店 ---------- */
  async function load() {
    mount(host, html`<div class="sl-visit-wait" aria-busy="true" aria-label="載入中"><div class="skeleton sl-skel-hero"></div><div class="grid-2"><div class="skeleton sl-skel-card"></div><div class="skeleton sl-skel-card"></div></div></div>`);
    let j;
    try { j = await ask(`/shop/mall?m=${encodeURIComponent(m)}`); }
    catch (e) {
      if (e.data?.gone) mount(host, Card("store", "找不到這家店", "連結可能打錯了，或是店家已經收起來了。請跟給你連結的人再確認一次。"));
      else mount(host, Card("alert", "現在打不開", e.known ? e.message : "可能是網路不穩，再試一次看看。", html`<button class="btn btn-soft" type="button" @click=${load}>${icon("refresh")}再試一次</button>`));
      return;
    }
    const name = j.shop?.store?.name || "這家店";
    document.title = name;
    if (j.rest) { mount(host, Card("pause", `「${name}」休息中`, "店家現在沒有營業，晚一點再來看看，或直接聯絡店家。")); return; }
    const shop = linkShop(shopOf(j.shop, { picUrl: (h) => at(`/shop/mall/pic?m=${m}&h=${h}`), abs: at, tile: tileOf, fixLook }));
    show(shop, { mode: "real", roomOf: (v) => v.room, kindsOf: (v) => v.kinds,
      send: async ({ v, qty, picks, name: who, contact, how, note, rid }) => {
        let r;
        try { r = await ask("/shop/mall/order", { body: { m, p: v.listing.id, qty, picks, name: who, contact, how, note, rid }, ms: 25000 }); }
        catch (e) { if (e.data?.left != null) v.room = { ...v.room, left: e.data.left }; throw e; }
        // again＝同一次送出重送，拿到原本那一張：件數不用再加；伺服器沒說還剩幾件（left 沒給）就照原本的
        v.room = { left: r.left === undefined ? v.room.left : r.left, promised: v.room.promised + (r.again ? 0 : qty) };
        return r.order;
      } });
  }

  if (real && m && m !== "demo") load(); else demo();
  return el;
}
