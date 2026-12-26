// ZOARÉ app — 我的商城接到伺服器（正式版才會用到；伺服器那一半在 app-mall.js）
//
//   publish()        把這台手機上的店面發布出去（客人點連結看到的就是這一份）。內容沒變就不會送
//   publishSoon()    等一下再發布（改了好幾樣東西只送一次）；沒送成功會自己隔久一點再試
//   sync()           看有沒有客人從連結下的新單，收進「客人下的單」
//   linkOf(上架代號)  這個商品的連結；不給代號就是整家店的連結
//   closeNow()       把網路上那一份換成「休息中」（要清掉商城重新開店之前）
//   takeOver()       網路上放的是別支手機的那一份：店家說要換成這支手機上的
//   carryOn()        商城剛搬到這支手機：網路上那一份由這裡接手
//   elsewhere()      這支手機上沒有商城：他的店是不是在另一支手機（或 LINE、瀏覽器）裡
//
// 商城的資料在店家的手機裡，網路上只有一份。同一個人在兩支手機（或 LINE 裡的瀏覽器和主畫面的 app）各開過一家的時候，
// 舊的那一份打開來不會自己把新的蓋掉：伺服器會說 other，畫面上問店家要不要換（mallsync 的 other）。
// 送出去沒收到回應的時候，網路上是舊的還是新的不知道，所以下次一定再送一次（mallsync 的 willPublish）。
//
// 發布和收單都會用到網站每天的儲存額度，所以：內容一樣不重送、改完等一分半才送、收單平常只看摘要。

import { LIVE } from "../config.js";
import { ask } from "./api.js";
import { token } from "./shop.js";
import { session, canMall } from "../data/session.js";
import { seller, pics as photos, choicesOf, sized, picOf, notLoaded, updateStore } from "../data/seller.js";
import { buildDoc, docHash } from "../data/malldoc.js";
import { mallsync, takeOrders, markFull, markLight, markPart, gotNow, markPublished, markOther, copyId, oweNow, settled, willPublish, everOut, TIDY } from "../data/mallsync.js";
import { shopNow } from "../seller/face.js";

const MIN = 60000;
/** 離那個時間多久了。手機的時鐘調過、記到「未來」的，當作很久以前（不然會一直以為剛剛才做過） */
const since = (t, now = Date.now()) => (t > now + MIN ? Infinity : now - t);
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

let busy = null, timer = 0, lazy = false, tries = 0, started = false, due = 0, tell = null;

/** 送出去。伺服器說「剛剛改的還在存」（busy）就等幾秒再送一次，不用叫店家自己重按 */
const WAITS = [5, 10, 15, 30];
async function send(body, ms) {
  for (let i = 0; ; i++) {
    try { return await ask("/shop/mall", { body: { t: token(), seen: mallsync.get().pubSeen, ...body }, ms }); }
    catch (e) { if (!e.data?.busy || i >= WAITS.length) throw e; }
    await new Promise((r) => { setTimeout(r, WAITS[i] * 1000); });
  }
}
async function run(force, quiet, over) {
  // 女裝、代購這次沒載入到：現在發布的話，那幾款在客人那邊會變成「下架了」。等載入好再送
  if (notLoaded()) throw Object.assign(new Error("商品還沒全部載入，等一下再試一次。"), { known: true, data: { busy: true } });
  const shop = shopNow(), pics = new Map(), ref = new Map();
  const add = async (key, url) => { const h = await picHash(url); if (h) { pics.set(h, url); ref.set(key, "pic:" + h); } };
  await Promise.all([add("logo", shop.logo), add("cover", shop.cover), ...shop.views.filter((v) => v.item.own && v.item.hasPic).map((v) => add(v.item.id, picOf(v.item.id)))]);
  const doc = buildDoc(shop, { kindsOf: choicesOf, infoOf: sized, logo: ref.get("logo") || "", cover: ref.get("cover") || "",
    imgOf: (it) => (it.own ? ref.get(it.id) || "" : /^(https:\/\/|\/(?!\/))/.test(it.img || "") ? it.img : "") });
  const main = { doc, ...gotNow() }, hash = docHash(main), front = docHash(doc), was = mallsync.get();
  // quiet＝客人看得到的沒變就不送；可是上次有東西沒送到（owe）的話要整份比：例如收走的單沒跟伺服器說，那邊的「還剩幾件」會少算
  const same = quiet && !was.owe ? was.pubDoc === front : was.pubHash === hash, due = was.tidyAt > 0 && Date.now() >= was.tidyAt;
  if (!force && !due && same && since(was.pubAt) < 15 * 86400e3) { settled(); return { ok: true, same: true }; }
  const body = { ...main, by: copyId(), ...(over ? { over: true } : {}), ...(willPublish() ? { unsure: true } : {}) };
  let r;
  try {
    r = await send(body, 30000);
    if (r.need?.length) {
      const files = {};
      for (const h of r.need) if (pics.has(h)) files[h] = pics.get(h);
      r = await send({ ...body, pics: files }, 60000);
      if (r.need?.length) throw new Error("照片傳不上去，等一下再試一次。");
    }
  } catch (e) { if (e.data?.other) markOther(e.data.at || Date.now()); throw e; }
  markPublished(hash, Date.now(), r, front);
  if (r.tidy) publishSoon(TIDY + 5e3, { quiet: true });              // 還有拿掉的照片等著刪
  return { ok: true, cut: r.cut || 0 };
}
/** 發布。force＝內容一樣也送一次（確認連結真的能用）；quiet＝客人看得到的沒變就不送；over＝把別支手機的那一份換掉。不是 VIP、還沒取店名就不送，回 { ok: false } */
export function publish({ force = false, quiet = false, over = false } = {}) {
  clearTimeout(timer); timer = 0; lazy = false;
  if (!LIVE || !token() || !mallId() || !canMall() || !seller.get().store.name) return Promise.resolve({ ok: false });
  const go = () => run(force, quiet, over).then((r) => { tries = 0; return r; }, (e) => { later(e); throw e; }).finally(() => { if (busy === mine) busy = null; });
  const mine = busy ? busy.catch(() => {}).then(go) : go();
  busy = mine;
  return mine;
}
const SOON = 1.5 * MIN, MOST = 5 * MIN;
/**
 * 等一下再送：一直改就一直往後延（改好幾樣只送一次），可是有底線——
 * 急的（剛按了休息、開門，ms 只有幾秒）照原本說好的時間送，後面又改了別的也一起帶到，不會被延成一分半；平常的從第一次改算起最多五分鐘。
 * onFail(錯誤)：這一次沒送成的時候叫（畫面上已經寫「休息中」，要跟店家說客人看到的還沒變）
 */
export function publishSoon(ms = SOON, { quiet = false, onFail = null } = {}) {
  if (!LIVE || (quiet && timer)) return;                 // 本來就排好要送了：不用再排一次「看看有沒有變」
  if (!quiet) oweNow();
  const now = Date.now(), last = timer && !lazy ? due : Infinity;
  due = Math.min(last, now + (ms < SOON ? ms : Math.max(ms, MOST)));
  if (onFail) tell = onFail;
  clearTimeout(timer); lazy = quiet;
  timer = setTimeout(() => { const say = tell; tell = null; publish({ quiet }).catch((e) => { if (say) say(e); }); }, Math.max(0, Math.min(now + ms, due) - now));
}
/** 沒送成功（網路斷了、伺服器在忙）：自己隔久一點再試。伺服器講清楚不行的（VIP 到期、照片太多）再送也一樣，不試 */
const AGAIN = [20e3, 60e3, 180e3, 600e3];
const later = (e) => { if ((e?.net || e?.data?.busy) && tries < AGAIN.length && !timer) publishSoon(AGAIN[tries++]); };

/** 換成這支手機上的這一份（店家在畫面上按了才換） */
export const takeOver = () => publish({ force: true, over: true });
/** 商城剛搬到這裡（裝到手機、換手機）：以前發布過的，網路上那一份就由這裡接手，原本那邊再改就不會蓋過來。搬來的不是網路上那一份（他在第三支手機還有一份更新的）：伺服器不收，畫面上會問他 */
export const carryOn = () => (everOut() ? publish({ force: true }) : Promise.resolve());
/** 收店：把網路上那一份換成「休息中」，客人才不會再下單。回傳有沒有真的去關：沒發布過、或網路上放的是別支手機的那一份，就不用（那是另一支手機的店）。沒成功會丟錯誤（店還是開著的） */
export async function closeNow() {
  const was = seller.get().store.open;
  if (!LIVE || !everOut()) return false;
  updateStore({ open: false });
  try { await publish({ force: true }); return true; } catch (e) { updateStore({ open: was }); if (e.data?.other) return false; throw e; }
}

/** 這支手機上沒有商城，可是網路上有他的店（在另一支手機、LINE 或瀏覽器裡開的）：回店名；沒有就是空字串。只問有沒有店，不拿單 */
export async function elsewhere() {
  if (!LIVE || !token() || !mallId() || !canMall() || seller.get().store.name) return "";      // 這支開過、清掉了也要問：後來搬到新手機去的，還可以搬回來
  const r = await ask(`/shop/mall/orders?t=${encodeURIComponent(token())}&full=0&by=${copyId()}&after=${Date.now() + MIN}`);
  return r.other > 0 ? r.shop || "你的商城" : "";
}

/* ---------- 收單 ---------- */

let syncing = null, deep = false;                       // 正在收單；deep＝這一次是全部對一次
async function pull(full) {
  let after = mallsync.get().gotAt, added = 0, lost = 0, asOf = 0, done = false;
  for (let i = 0; i < 12 && !done; i++) {
    const r = await ask(`/shop/mall/orders?t=${encodeURIComponent(token())}&full=${full ? 1 : 0}&by=${copyId()}&seen=${mallsync.get().pubSeen}${after ? `&after=${after}` : ""}`);
    if (!asOf) asOf = r.asOf || Date.now();
    if (Number.isFinite(r.other)) markOther(r.other);
    const got = takeOrders(r.orders);
    added += got.added; lost += got.lost;
    done = !r.more || !r.orders.length;
    if (!done) {
      after = r.orders[r.orders.length - 1].at - 1;
      if (full) markPart(after + 1);            // 單很多、一次拿不完：記到這裡，下次從這裡接著拿（不然每次都從頭拿同樣的那幾批，後面的永遠拿不到）
    }
  }
  if (full && done) markFull(asOf); else markLight();
  if (added || lost) publishSoon();                 // 告訴伺服器這些收走了
  return { added, lost };
}
/** 看有沒有新單。平常只看摘要（一分鐘內看過就不再看）；剛打開、每半小時全部對一次（full） */
export function sync({ full } = {}) {
  const s = mallsync.get(), now = Date.now(), none = Promise.resolve({ added: 0, lost: 0 });
  // 開過店就看（不看是不是 VIP，也不看店名還在不在）：VIP 到期、商城清掉重來之前客人下的單，店家還是要拿得到，才知道要出貨給誰
  if (!LIVE || !token() || !(seller.get().store.name || everOut())) return none;
  const all = full ?? since(s.fullAt, now) > 30 * MIN;
  if (!all && since(s.lightAt, now) < MIN) return none;
  if (syncing && (deep || !all)) return syncing;
  // 正在跑的只看了摘要，這次要全部對一次：等它看完再對（不能拿它的結果當作都收齊了）
  const job = (syncing ? syncing.catch(() => {}) : Promise.resolve()).then(() => pull(all)).finally(() => { if (syncing === job) { syncing = null; deep = false; } });
  syncing = job; deep = all;
  return job;
}

/** 打開「我的商城」的時候叫一次：之後商城有改就會自己發布，回到畫面就看一下有沒有新單 */
export function start() {
  if (started || !LIVE) return;
  started = true;
  const changed = () => { tries = 0; publishSoon(); };
  seller.subscribe(changed);
  photos.subscribe(changed);                       // 只換了、只拿掉招牌或封面的照片：商城的資料沒變，照片變了也要送
  // 上次改了、還沒送出去 app 就關掉了，或手上的貨變多了：客人看到的跟這裡不一樣才會送
  publishSoon(15e3, { quiet: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (timer) publish({ quiet: lazy }).catch(() => {}); }          // 要離開了：還沒送的現在送
    else if (canMall()) { sync().catch(() => {}); publishSoon(15e3, { quiet: true }); }
  });
}
