// 客人看到的店：預覽（照裝潢調好的樣子，每顆按鈕都能按）、商品介紹、下單、問補貨、分享。
// 字和規則跟網頁版同一份（app/js/seller/storefront.js、itemsheet.js、buyflow.js、linkbox.js）。
// 示範版送出會記一張示範的單；正式版只給看，不會真的送出，免得混進真的訂單。
import { isLive } from "../../../app/js/data/session.js";
import { mallsync } from "../../../app/js/data/mallsync.js";
import { choicesOf, getListing, listingOf, seller, sized, stockOf, updateStore } from "../../../app/js/data/seller.js";
import { shopNow } from "../../../app/js/seller/face.js";
import { CHART_NOTE, itemSay } from "../../../app/js/seller/itemsheet.js";
import { REASONS, askText, demoGuest, fineSay, formMiss, linkShop } from "../../../app/js/seller/buyflow.js";
import { SHARE_KINDS, demoSend, shareSay, stripOf } from "../../../app/js/seller/storefront.js";
import { TAKE, linkFail, linkSay } from "../../../app/js/seller/linkbox.js";
import { styleOfLook, wordOf } from "../../../app/js/seller/looks.js";
import { mine } from "../mine.js";
import { sizeBlock } from "./size.js";
import { face, goods, shotIn } from "./face.js";

const DEMO_URL = "https://my-shop.example";

/** 整頁預覽。w 螢幕多寬、cat 點了哪一類、q 正在找什麼 */
export function storefront({ w = 390, cat = "", q = "" } = {}) {
  const shop = shopNow();
  if (!shop.store.name) return { face: null, strip: null, demo: !isLive() };
  const strip = stripOf(shop, isLive());
  return { face: face({ w, live: true, cat, q, link: true }), strip: { title: strip.title, text: strip.text, word: strip.word || null, go: strip.go || "" }, demo: !isLive() };
}

const find = (shop, id) => shop.views.find((v) => v.listing.id === id) || shop.views.find((v) => v.item.id === id);
/** 商品介紹。id 是上架的代號；現在沒在賣就是 gone */
export function storeItem({ id = "" } = {}) {
  const shop = linkShop(shopNow()), { store, look } = shop, v = find(shop, id), gone = "這款現在沒有在賣，客人點連結會看到店裡其他的商品";
  if (!v) return { gone };
  const room = stockOf(v.item), out = room.left === 0, kinds = out ? [] : choicesOf(v.item), info = sized(v.item), { chart, facts } = itemSay(v, { word: wordOf(look.word), room, kinds, info }), size = sizeBlock(info, { pic: shotIn(v.item), shop: true });
  return { gone: null, it: {
    goods: goods(v, { look, opened: store.open, edge: styleOfLook(look.style).cut === "edge" }),
    facts: facts.map(([icon, text]) => ({ icon, text })), board: size?.board || null,
    chart: chart ? { cols: chart.cols, rows: chart.rows.map((r) => ({ size: r.size === "F" ? "單一尺寸" : r.size, v: r.v.map((n) => (n == null ? "—" : String(n))) })), note: CHART_NOTE } : null,
    kinds: kinds.map((k) => ({ label: k.label, options: k.options })), out, open: store.open, max: Math.min(99, room.left ?? 99), store: store.name, lineId: store.lineId,
    ways: shop.pickups.map((p) => ({ id: p.id, name: p.name, fee: p.fee })), fine: fineSay(shop), ask: askText(v.item.name), demo: !isLive(),
  } };
}
/** 檢舉的原因：客人看到的就是這幾個 */
export const reasons = () => ({ list: REASONS, store: seller.get().store.name });

/** 分享給客人：連結＋排好的文字。url 正式版準備好了才有 */
export function share({ which = "shop", id = "", url = "" } = {}) {
  const real = isLive(), shop = linkShop(shopNow()), { text, note } = shareSay(shop, which, { url, real });
  return { kinds: SHARE_KINDS.map((k) => ({ id: k.id, name: k.name })), which, text, note, link: link({ id }) };
}
/** 連結那一塊現在該寫什麼。正式版的真連結要先發布（linkUp），結果記在 pubs */
const pubsOf = mine(() => ({ url: "", ready: false, failed: "", other: false }));
export function link({ id: want = "" } = {}) {
  const pubs = pubsOf();
  const id = want && !getListing(want) ? listingOf(want)?.id || want : want;      // 也認得商品的代號
  const real = isLive(), say = linkSay({ listingId: id, real, other: real && (pubs.other || !!mallsync.get().other), failed: real ? pubs.failed : "", ready: !real || pubs.ready });
  return { url: real ? pubs.url && `${pubs.url}${id ? `&p=${id}` : ""}` : `${DEMO_URL}/${id ? `?p=${id}` : ""}`, real, text: say.text, warn: say.warn, take: real && pubs.other ? TAKE : null, copied: real ? "連結複製好了，貼給客人就能下單" : "示範網址複製好了（還不能打開）" };
}

export const storeActs = {
  /** 預覽最上面那一條：現在就開店 */
  openNow: () => { updateStore({ open: true }); return { text: "開店了，客人可以下單" }; },
  /** 開始填單：示範版先幫他填一位虛構的客人 */
  storeGuest: () => (isLive() ? { name: "", contact: "" } : demoGuest()),
  /** 送出一張示範的單。field＝哪一格要改；left＝不夠了，剩幾件 */
  storeOrder: ({ id, qty = 1, pick = "", name = "", contact = "", how = "", note = "" }) => {
    const shop = linkShop(shopNow()), v = find(shop, id), who = { name: name.trim(), contact: contact.trim(), how }, miss = formMiss(who, shop.pickups);
    if (miss) return { field: miss.field, text: miss.text, order: null };
    if (isLive() || !v) return { field: "", text: "沒有送出去，請再試一次。", order: null };
    try {
      const o = demoSend(shop, { v, qty, pick, ...who, note: note.trim() }), fee = o.how?.fee || 0;
      return { field: "", text: `「${shop.store.name}」收到你的訂單了。店家會用你留的聯絡方式，跟你確認付款和取貨。`, order: { id: o.id, name: o.name, pick: o.pick, qty: o.qty, total: o.total, how: o.how?.name || "", fee, sum: o.total + fee } };
    } catch (e) { return { field: "", text: e.known ? e.message : "沒有送出去，請再試一次。", order: null }; }
  },
  /** 正式版：把店面發布出去，確定客人真的打得開（示範版不用） */
  linkUp: async () => {
    if (!isLive()) return null;
    const pubs = pubsOf();
    try {
      const m = await import("../../../app/js/live/mall.js");
      pubs.url = m.linkOf("");
      const r = await m.publish();
      if (!r.ok) throw new Error("現在還不能發布，請確認 VIP 還在期限內。");
      if (r.same) { await m.sync().catch(() => {}); if (mallsync.get().other) throw Object.assign(new Error("網路上放的是另一份商城"), { data: { other: true } }); }
      pubs.ready = true; pubs.failed = ""; pubs.other = false;
    } catch (e) { pubs.other = !!e.data?.other; pubs.failed = linkFail(e); }
    return null;
  },
};
