// ZOARÉ app — 我的商城接到伺服器（正式版才會用到；伺服器那一半在 app-mall.js）
//
//   publish()        把這台手機上的店面發布出去（客人點連結看到的就是這一份）。內容沒變就不會送
//   publishSoon()    等一下再發布（改了好幾樣東西只送一次）
//   sync()           看有沒有客人從連結下的新單，收進「客人下的單」
//   linkOf(上架代號)  這個商品的連結；不給代號就是整家店的連結
//
// 發布和收單都會用到網站每天的儲存額度，所以：內容一樣不重送、改完等一分半才送、收單平常只看摘要。

import { LIVE } from "../config.js";
import { ask } from "./api.js";
import { token } from "./shop.js";
import { session, canMall } from "../data/session.js";
import { seller, choicesOf, sized, picOf } from "../data/seller.js";
import { buildDoc, docHash } from "../data/malldoc.js";
import { mallsync, takeOrders, markFull, markLight, gotNow, markPublished } from "../data/mallsync.js";
import { shopNow } from "../seller/face.js";

const MIN = 60000;
/** 我的商城代號（伺服器給的，只有 VIP 有）；沒有就是空字串 */
export const mallId = () => (LIVE ? session.get().user?.mall || "" : "");
const origin = () => LIVE?.base || location.origin;
export const linkOf = (listingId = "") => `${origin()}/app/?m=${mallId()}${listingId ? `&p=${listingId}` : ""}`;

/* ---------- 照片：先算代號，伺服器沒有的才送 ---------- */

const hashes = new Map();
/** 照片的代號（跟伺服器同一個算法：內容的 SHA-256 前 16 個字）。這台裝置算不了就回空字串，那張照片先不放 */
async function picHash(url) {
  if (typeof url !== "string" || !url.startsWith("data:image/")) return "";
  if (!hashes.has(url)) {
    let h = "";
    try { h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16); } catch { h = ""; }
    hashes.set(url, h);
  }
  return hashes.get(url);
}

/* ---------- 發布 ---------- */

let busy = null, timer = 0, started = false;

async function run(force) {
  const shop = shopNow(), pics = new Map(), ref = new Map();
  const add = async (key, url) => { const h = await picHash(url); if (h) { pics.set(h, url); ref.set(key, "pic:" + h); } };
  await Promise.all([add("logo", shop.logo), add("cover", shop.cover), ...shop.views.filter((v) => v.item.own && v.item.hasPic).map((v) => add(v.item.id, picOf(v.item.id)))]);
  const doc = buildDoc(shop, { kindsOf: choicesOf, infoOf: sized, logo: ref.get("logo") || "", cover: ref.get("cover") || "",
    imgOf: (it) => (it.own ? ref.get(it.id) || "" : /^(https:\/\/|\/(?!\/))/.test(it.img || "") ? it.img : "") });
  const body = { doc, ...gotNow() }, hash = docHash(body), was = mallsync.get();
  if (!force && was.pubHash === hash && Date.now() - was.pubAt < 15 * 86400e3) return { ok: true, same: true };
  let r = await ask("/shop/mall", { body: { t: token(), ...body }, ms: 30000 });
  if (r.need?.length) {
    const send = {};
    for (const h of r.need) if (pics.has(h)) send[h] = pics.get(h);
    r = await ask("/shop/mall", { body: { t: token(), ...body, pics: send }, ms: 60000 });
    if (r.need?.length) throw new Error("照片傳不上去，等一下再試一次。");
  }
  markPublished(hash, Date.now(), r);
  return { ok: true, cut: r.cut || 0 };
}
/** 發布。force＝內容一樣也送一次（確認連結真的能用）。不是 VIP、還沒取店名就不送，回 { ok: false } */
export function publish({ force = false } = {}) {
  clearTimeout(timer); timer = 0;
  if (!LIVE || !token() || !mallId() || !canMall() || !seller.get().store.name) return Promise.resolve({ ok: false });
  const go = () => run(force).finally(() => { if (busy === mine) busy = null; });
  const mine = busy ? busy.catch(() => {}).then(go) : go();
  busy = mine;
  return mine;
}
export function publishSoon(ms = 1.5 * MIN) {
  if (!LIVE) return;
  clearTimeout(timer);
  timer = setTimeout(() => { timer = 0; publish().catch(() => {}); }, ms);
}

/* ---------- 收單 ---------- */

let syncing = null;
async function pull(full) {
  let after = mallsync.get().gotAt, added = 0, lost = 0, asOf = 0, done = false;
  for (let i = 0; i < 12 && !done; i++) {
    const r = await ask(`/shop/mall/orders?t=${encodeURIComponent(token())}&full=${full ? 1 : 0}${after ? `&after=${after}` : ""}`);
    if (!asOf) asOf = r.asOf || Date.now();
    const got = takeOrders(r.orders);
    added += got.added; lost += got.lost;
    done = !r.more || !r.orders.length;
    if (!done) after = r.orders[r.orders.length - 1].at - 1;
  }
  if (full && done) markFull(asOf); else markLight();
  if (added || lost) publishSoon();                 // 告訴伺服器這些收走了
  return { added, lost };
}
/** 看有沒有新單。平常只看摘要（一分鐘內看過就不再看）；剛打開、每半小時全部對一次（full） */
export function sync({ full } = {}) {
  const s = mallsync.get(), now = Date.now(), none = Promise.resolve({ added: 0, lost: 0 });
  // 開過店就看（不看是不是 VIP）：VIP 到期前客人下的單，店家還是要拿得到，才知道要出貨給誰
  if (!LIVE || !token() || !seller.get().store.name) return none;
  const all = full ?? now - s.fullAt > 30 * MIN;
  if (!all && now - s.lightAt < MIN) return none;
  if (!syncing) syncing = pull(all).finally(() => { syncing = null; });
  return syncing;
}

/** 打開「我的商城」的時候叫一次：之後商城有改就會自己發布，回到畫面就看一下有沒有新單 */
export function start() {
  if (started || !LIVE) return;
  started = true;
  seller.subscribe(() => publishSoon());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (timer) publish().catch(() => {}); }          // 要離開了：還沒送的現在送
    else if (canMall()) sync().catch(() => {});
  });
}
