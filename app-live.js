// ZOARÉ app 的伺服器端
//
//   /app/         客人的商城（app/index.html）
//   /desk/        老闆的調度台（app/desk.html）
//   /app/privacy、/desk/privacy  隱私權政策（app-legal.js）
//   /app/android  安卓版的下載頁（app-droid.js）
//   /shop/app     客人自己的資料，一次拿齊：會員、購物金、訂單、湊單進度、付款資料
//   /shop/pay     回報付款（後五碼）
//   /shop/ship    有一部分到貨時，選先寄還是等到齊一起寄
//   /shop/cancel  取消還沒付款的訂單
//   /shop/mall…   VIP 自己的商城：給他的客人看、客人下單（app-mall.js）
//   /shop/wish…   許願代購、批發商品（app-wish.js）
//   /shop/bag     裝到手機、換手機時把購物車、我的商城帶過去（app-bag.js）
//   /shop/auth/…  登入（LINE、Google、Apple）、把帳號合在一起、刪除帳號（app-who.js）
//   /shop/seen    「我的」上面的通知看過了（app-inbox.js）
//
// 下單還是走原本的 /shop/order 和 /daigou/api/order，訂單跟原本存在同一個地方，
// 所以 app 下的單，現在的後台、LINE 指令、自動對帳都看得到、都能處理。
// 給客人的資料不會有進價、廠商名、品番（廠商只給「湊單組」代號，跟商城同一套遮法）。

import { readMany } from "./kv-read.js";
import { pubKey, pubGroup, pubImg, scrub } from "./mask.js";
import { styleOf } from "./women.js";
import { MALL_ID, mallIdOf, mallCard } from "./app-mall.js";
import { handleBag } from "./app-bag.js";
import { wishState } from "./app-wish.js";
import { isLine } from "./who-id.js";
import { linksOf, waysOf, waysNow, due, settle, tokenOf, byeOf, goneNo } from "./app-who.js";
import { notesOf, markSeen } from "./app-inbox.js";
import { tally } from "./app-tally.js";
import { pushApi } from "./app-push.js";
import { legal } from "./app-legal.js";
import { droid } from "./app-droid.js";
import {
  SHOP_BASE, CLR_MFR, mfrOf, orderMfrs, platOf, arrivalState, getPools, computePools, memberInfo, couponView, shipCoupons, packAccess,
  earlyShipReply, verifyToken, goneCode, guestCancel, pushTo, nowMin, payText,
} from "./shop.js";

/* ------------------------------------------------------------------ 兩個 app 的檔案 */

// repo 裡的網頁是「示範」；從 /app/、/desk/ 打開的就是接上真的資料（data-live，見 app/js/config.js）。
// 程式、樣式、字型、圖片改成 /js/… 這種網址：Cloudflare 直接給，不會叫醒 worker、不算次數（wrangler.jsonc 的 run_worker_first）
/** 先拿好的那一排程式（index.html，app/tools/ahead.mjs 做的）：一般客人拿登入頁、首頁的；點 VIP 的店的連結進來的，換成店家頁的 */
const aheadFor = (t, store) => (store ? t.replace(/<!-- 先拿好[\s\S]*?<!-- \/先拿好 -->\n?/, "").replace(/<!-- 店家頁先拿好\n([\s\S]*?)-->\n?/, "$1") : t.replace(/<!-- 店家頁先拿好\n[\s\S]*?-->\n?/, ""));
const livePage = (t, ways) => t.replace(/<html ([^>]*)>/, `<html data-live="" $1${ways ? ` data-ways="${ways}"` : ""}>`).replace(/\b(href|src)="(?=(?:js|css|fonts|media)\/)/g, '$1="/');
// 客人的網址拿不到調度台的檔案
export const DESK_ONLY = /^\/(?:desk\.|js\/main-desk\.js|js\/console\/|js\/core\/(?:figure|hant|speech)\.js|js\/data\/(?:aside|asking|console|crew|crew-mine|daily|dailysay|dispatch|figures|floor|halt|handover|memory|mind|office|office-demo|say|stages|teamwork|unclear|usage|work)\.js|js\/live\/(?:bots|office)\.js|css\/(?:console|bot-face|tree)|media\/(?:bots\/|icon-desk))/;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** 那家店叫什麼；休息、找不到、讀不到都叫「商店」（不能露出是跟誰批貨的） */
const cardOf = async (env, m, p = "") => { try { return (MALL_ID.test(m) && env.SESSIONS && (await mallCard(env, m, p))) || null; } catch (e) { return null; } };
const ANY = "商店";
/**
 * VIP 商城的連結（/app/?m=代號&p=商品）是他的客人在看，整頁都要是那家店，不是「ZOARÉ 商城」：
 *   貼到 LINE、FB 的預覽卡片顯示那家店、那個商品和售價；他的客人把店加到手機主畫面，名字是那家店、圖示不是 ZOARÉ 的、點開還是那家店。
 * 那家店不能看（休息、找不到）就只寫「商店」。這種頁面不給搜尋引擎收。
 */
async function withCard(env, url, page) {
  const m = url.searchParams.get("m") || "", p = url.searchParams.get("p") || "";
  const card = await cardOf(env, m, /^L[a-z0-9]{4,12}$/.test(p) ? p : ""), shop = (card && card.shop) || ANY;
  page = page.replace(/<link rel="icon"[^>]*>/, '<link rel="icon" href="/media/icon-store-192.png">').replace(/<link rel="apple-touch-icon"[^>]*>/, '<link rel="apple-touch-icon" href="/media/icon-store-180.png">')
    .replace(/<link rel="manifest"[^>]*>/, `<link rel="manifest" href="store.webmanifest?m=${encodeURIComponent(MALL_ID.test(m) ? m : "")}">`)
    .replace(/<meta name="apple-mobile-web-app-title"[^>]*>/, () => `<meta name="apple-mobile-web-app-title" content="${esc(shop)}">`).replace(/<meta name="(?:claude:search|(?:apple-)?mobile-web-app-capable)"[^>]*>\n?/g, "")
    .replace(/<img src="[^"]*logo-cat\.png"[^>]*>/, () => `<b class="boot-name">${esc(shop)}</b>`).replace('class="boot boot-box"', 'class="boot"');      // 載入中的那一頁：寫那家店的名字，不放 ZOARÉ 的紙套
  if (!card) return page.replace(/<title>[^<]*<\/title>/, `<title>${ANY}</title>\n<meta name="robots" content="noindex">`);
  const img = card.img ? (card.img.startsWith("/") ? url.origin + card.img : card.img) : "";
  const tags = [`<title>${esc(card.title)}</title>`, '<meta name="robots" content="noindex">', `<meta property="og:title" content="${esc(card.title)}">`, `<meta property="og:description" content="${esc(card.text)}">`,
    '<meta property="og:type" content="website">', img ? `<meta property="og:image" content="${esc(img)}">` : ""].filter(Boolean).join("\n");
  return page.replace(/<title>[^<]*<\/title>/, () => tags);
}

/**
 * 那家店加到主畫面時的名字和圖示，點開就是那家店。
 * display 是 browser（用瀏覽器打開），不裝成一個 app：每家店的網址都在 /app/ 底下，裝成 app 的話，安卓會把 ZOARÉ 和別家店的連結也交給它開。
 */
async function storeManifest(env, url) {
  const m = MALL_ID.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : "", card = await cardOf(env, m), name = (card && card.shop) || ANY;
  const icons = [192, 512].map((n) => ({ src: `/media/icon-store-${n}.png`, sizes: `${n}x${n}`, type: "image/png" }));
  return new Response(JSON.stringify({ id: `/app/?m=${m}`, name, short_name: name, lang: "zh-Hant", start_url: `/app/?m=${m}`, scope: "/app/", display: "browser", background_color: "#ffffff", theme_color: "#ffffff",
    icons: [...icons, { ...icons[1], purpose: "maskable" }] }), { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "no-cache", "x-content-type-options": "nosniff" } });
}

export async function serveApp(request, env) {
  const url = new URL(request.url), m = /^\/(app|desk)(\/.*)?$/.exec(url.pathname);
  if (!m) return null;
  if (!m[2]) return Response.redirect(`${url.origin}/${m[1]}/${url.search}`, 302);
  const path = m[2] === "/" ? (m[1] === "app" ? "/index.html" : "/desk.html") : m[2];
  const none = () => new Response("找不到這個頁面", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  if (request.method !== "GET" && request.method !== "HEAD") return none();
  if (m[1] === "app" ? DESK_ONLY.test(path) : path === "/index.html") return none();
  const law = legal(m[1], path);                          // 隱私權政策、客服：App Store、Google 登入要填的網址
  if (law) return request.method === "HEAD" ? new Response(null, law) : law;
  const apk = await droid(url, request.headers.get("user-agent") || "");
  if (apk) return request.method === "HEAD" ? new Response(null, apk) : apk;
  if (m[1] === "app" && path === "/store.webmanifest") return storeManifest(env, url);
  if (!env.ASSETS) return new Response("app 的檔案還沒放上來", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  const page = /\.html$/.test(path), r = await env.ASSETS.fetch(page ? new Request(url.origin + path) : new Request(url.origin + path, request));
  if (r.status === 404) return none();
  const h = new Headers(r.headers);
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "same-origin");                 // 網址上的登入代號不會跟著圖片連結傳出去
  if (!page) return new Response(r.body, { status: r.status, headers: h });
  h.set("cache-control", "no-cache"); h.set("x-frame-options", "SAMEORIGIN"); if (m[1] === "desk") h.set("x-robots-tag", "noindex");
  h.delete("etag"); h.delete("content-length");            // 內容改過了，不能用原檔的
  if (request.method === "HEAD") return new Response(null, { status: r.status, headers: h });
  const store = m[1] === "app" && url.searchParams.has("m"), ways = waysNow(env), html = livePage(aheadFor(await r.text(), store), m[1] === "app" ? Object.keys(ways).filter((w) => ways[w]).join(" ") : "");      // 可以用哪幾種登入直接寫在網頁上：登入頁不用再問一次，按鈕不會晚一步才跳出來
  return new Response(store ? await withCard(env, url, html) : html, { status: r.status, headers: h });
}

/* ------------------------------------------------------------------ 訂單 → app 看得懂的樣子 */

const UNPAID = ["待付款", "已回報匯款", "待確認"];
const RANK = { none: 0, member: 1, vip: 2 };
const PLAN = { "MEMBER|VIP": "vip", "MEMBER|GEN": "gen", "PACK|WEEK": "pack-week", "PACK|MONTH": "pack-month" };
const tierId = (t) => (t === "vip" ? "vip" : t === "member" ? "gen" : "none");

/** 「2026-12-23 14:05」（台灣時間）→ 毫秒；看不懂就回 0 */
export function ms(t) {
  const m = /^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d))?/.exec(String(t || ""));
  return (m && Date.parse(`${m[1]}T${m[2] || "00:00"}:00+08:00`)) || 0;
}
const first = (...a) => a.find((x) => x > 0) || 0;
/** 只留有值的欄位，傳給手機的資料才不會一堆空的 */
const slimObj = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "" && v !== null));

/** 從品牌看得出是哪一國出貨的（舊訂單沒記 org） */
const orgOf = (l) => l.org || (/韓國/.test(l.b || "") ? "kr" : /中國現貨|^韓系女裝 現貨/.test(l.b || "") ? "cn" : undefined);

function baseOf(o, status) {
  const f = o.form || {}, at = ms(o.at);
  const times = slimObj({ 待付款: at || undefined, 已回報匯款: ms(o.paid5At) || undefined, 已付款: ms(o.paidAt) || undefined });
  return { id: o.id, at, status, times, total: o.total, pay: f.pay === "LINE Pay" ? "linepay" : "bank", note: f.note || "", tier: tierId(o.tier),
    pickup: { name: f.name || "", phone: f.phone || "", store: f.addr || "" }, ...slimObj({ paid5: o.paid5, track: o.track, shot: o.payShot ? true : undefined, check: o.status === "待確認" ? true : undefined, rid: o.rid }) };
}

/**
 * 批發、女裝的訂單。P：現在各家的湊單進度（computePools 的 pools）
 * 一家廠商一組：wait 還沒付款｜pool 湊單中（nth 排第幾位）｜po 叫貨了｜arr 到台灣｜sh 寄出｜direct 不用湊單（女裝、跳樓大拍賣）
 * 韓國、中國的現貨要不要另外分組，由 app 照商品資料分（app/js/live/orders.js）。
 */
export function appOrder(o, P = {}, base = SHOP_BASE) {
  if (o.plat === "daigou" || /^ZD/.test(o.id)) return appDaigou(o, base);
  const women = platOf(o) === "women";
  const gid = (m) => (women ? "women" : m === CLR_MFR ? "clr" : pubGroup(m));
  const lines = (o.lines || []).map((l) => {
    const row = { qty: l.q, price: l.price, sub: l.sub ?? l.price * l.q };
    if (l.mem) { const plan = PLAN[l.k] || (l.mem === "vip" ? "vip" : l.mem === "member" ? "gen" : "pack-week"); return { id: "plan:" + plan, plan, name: l.n, ...row }; }
    const small = !!l.sg || /\|S$/.test(l.k || ""), st = women ? styleOf(l.k) : null;
    return slimObj({ id: st ? st.id : pubKey(small ? String(l.k).replace(/\|S$/, "") : l.k), name: scrub(small ? String(l.n).replace(/（少量）$/, "") : l.n), img: pubImg(l.img || "", base),
      variant: st ? [st.color, l.sz].filter(Boolean).join("・") : undefined, small: small || undefined, ...row, grp: gid(l.m || mfrOf(l.b)), org: orgOf(l), eta: l.eta });
  });
  const po = o.po || {}, arr = o.arr || {}, sh = o.sh || {}, sent = o.status === "已出貨";
  const lastSh = Math.max(0, ...Object.values(sh).map((x) => ms(x && x.at)));
  const byId = new Map();
  for (const m of orderMfrs(o)) {
    const id = gid(m), p = P[m], direct = women || m === CLR_MFR, nth = p && p.orders ? p.orders.indexOf(o.id) + 1 : 0;
    const g = { pool: id, label: women ? "女裝" : pubGroup(m), pct: direct ? 100 : p ? p.pct : 0 };
    if (sh[m] || sent) Object.assign(g, { state: "sh", at: first(ms(sh[m] && sh[m].at), lastSh, ms(o.doneAt)) || undefined, track: (sh[m] && sh[m].track) || undefined });
    else if (arr[m]) Object.assign(g, { state: "arr", at: ms(arr[m].at) || undefined });
    else if (direct) Object.assign(g, { state: "direct", po: po[m] ? ms(po[m].at) || undefined : undefined });
    else if (po[m]) Object.assign(g, { state: "po", at: ms(po[m].at) || undefined, pct: 100 });
    else if (o.status === "已付款") Object.assign(g, { state: "pool", nth: nth || undefined, defer: (o.defer && o.defer[m]) ? true : undefined });
    else g.state = "wait";
    if (!byId.has(id)) byId.set(id, slimObj(g));
  }
  const groups = [...byId.values()], left = groups.filter((g) => g.state !== "sh");
  // 後台的狀態只有「已付款」一種，app 再照每一組走到哪細分
  let status = o.status === "待確認" ? "已回報匯款" : o.status;
  if (status === "已付款" && groups.length && !left.length) status = "已出貨";      // 每一家都寄了，只是狀態還沒跟著改
  else if (status === "已付款" && left.some((g) => g.state === "arr")) status = "已到貨";
  else if (status === "已付款" && left.length && left.every((g) => g.state === "po" || g.po)) status = "已叫貨";
  const out = baseOf(o, status), at = (st) => groups.filter((g) => st.includes(g.state)).map((g) => (g.state === "direct" ? g.po : g.at) || 0);
  const pos = Object.values(po).map((x) => ms(x && x.at)), arrs = Object.values(arr).map((x) => ms(x && x.at));
  if (["已叫貨", "已到貨", "已出貨"].includes(status) && pos.length) out.times.已叫貨 = Math.max(...pos);
  if (["已到貨", "已出貨"].includes(status) && arrs.length) out.times.已到貨 = Math.max(...arrs);
  if (status === "已出貨") { const t = first(Math.max(0, ...at(["sh"])), ms(o.doneAt)); if (t) out.times.已出貨 = t; }
  const goods = lines.filter((l) => !l.plan).reduce((n, l) => n + l.sub, 0);
  const pend = Object.values(sh).some((x) => x && x.fee && !x.fee.same && x.fee.intl === null);
  return { ...out, line: women ? "women" : "jp", lines, groups, goods, discount: o.coupon ? o.coupon.amt : 0,
    ...slimObj({ ship: o.early === "先寄" ? "first" : o.early === "等齊" ? "together" : undefined, shipDue: o.shipDue || undefined, shipPend: pend || undefined, creditId: o.coupon ? o.coupon.id : undefined }) };
}

/** 代購的訂單。沒買到、退款的在 app 是「取消」，另外用 refund 說退款走到哪；mode "ship" 是補運費，不用寄東西 */
export function appDaigou(o, base = SHOP_BASE) {
  const MAP = { 待確認: "已回報匯款", 已採購: "已叫貨", "已到貨-待收運費": "已到貨", "沒搶到-待退款": "已取消", 已退款: "已取消" };
  const out = baseOf(o, MAP[o.status] || o.status), fee = o.mode === "ship", t = o.stAt || {};
  const put = (k, v) => { if (v) out.times[k] = v; };
  put("已叫貨", ms(t.已採購)); put("已到貨", ms(t["已到貨-待收運費"])); put("已出貨", ms(t.已出貨));
  const lines = (o.lines || []).map((l) => slimObj({ id: o.pid, name: fee ? "補運費" : o.pname || l.n, variant: fee ? undefined : l.vn, vid: String(l.vi), mode: o.mode === "self" ? "self" : "buy", fee: fee || undefined,
    img: l.img ? pubImg(l.img, base) : "", qty: l.q, price: l.price, sub: l.sub ?? l.price * l.q }));
  return { ...out, line: "daigou", lines, groups: [], goods: o.total, discount: 0,
    ...slimObj({ refund: o.status === "沒搶到-待退款" ? "wait" : o.status === "已退款" ? "done" : undefined, feeNote: o.fee, ref: o.ref, kit: o.packSent ? true : undefined }) };
}

/** 折抵券 → 購物金：失效、過期的不給；wait＝送它的那張訂單還沒付款 */
export const appCredit = (list) => (list || []).filter((c) => c.status !== "已失效" && c.status !== "已過期")
  .map((c) => slimObj({ id: c.id, amt: c.amt, min: c.min, name: c.name, exp: ms(c.exp + " 23:59"), used: c.status === "已使用" || undefined, wait: c.status === "付款後生效" || undefined, from: c.src }));

/* ------------------------------------------------------------------ 客人的資料 */

const ids = async (env, k, n) => { try { const a = JSON.parse((await env.SESSIONS.get(k)) || "[]"); return Array.isArray(a) ? a.slice(0, n) : []; } catch (e) { return []; } };
const save = (env, o) => env.SESSIONS.put("o:" + o.id, JSON.stringify(o), { expirationTtl: (o.plat === "daigou" ? 400 : 180) * 86400 });      // 保存多久跟原本下單時一樣
const read = async (env, id) => { try { return JSON.parse((await env.SESSIONS.get("o:" + id)) || "null"); } catch (e) { return null; } };

async function appData(env, deps, uid) {
  const [mine, dg, G, info, sc, pack, name, bank, linepay, news, wishes, inbox, bye] = await Promise.all([
    ids(env, "ou:" + uid, 40), ids(env, "dgu:" + uid, 30), getPools(env), memberInfo(env, uid), shipCoupons(env, uid), packAccess(env, uid),
    env.SESSIONS.get("wn:" + uid), env.SESSIONS.get("bank"), env.SESSIONS.get("linepay"), ids(env, "news", 3), wishState(env, uid).catch(() => null), notesOf(env, uid).catch(() => null), byeOf(env, uid).catch(() => null)]);      // 許願讀不到不擋整頁；回 null（不是空清單）：app 看到 null 就留著手上的，不會以為許願都不見了
  const mall = info.tier === "vip" ? await mallIdOf(env, uid) : "";          // 只有 VIP 有自己的商城（連結裡的代號）
  const orders = (await readMany(env, [...new Set([...mine, ...dg])].map((id) => "o:" + id))).filter((o) => o.uid === uid);
  const cps = await couponView(env, uid, new Map(orders.map((o) => [o.id, o])));
  const pools = {}; for (const m in G.pools) pools[pubGroup(m)] = G.pools[m].pct;
  const out = [];
  for (const o of orders) { try { out.push(appOrder(o, G.pools)); } catch (e) { console.log("app order", o.id, String(e).slice(0, 200)); } }      // 一張壞掉的舊訂單不會讓整頁打不開
  return { ok: true, now: Date.now(),
    user: { name: name || (isLine(uid) ? await deps.displayName(env, uid) : "") || "", tier: tierId(info.tier), until: info.until || 0, coupons: { dom: sc.dom, intl: sc.intl }, credit: appCredit(cps), pack: pack.until || 0, mall, ...(bye ? { bye } : {}) },      // bye：登記了要刪除帳號（app-who.js）
    orders: out.sort((a, b) => b.at - a.at), pools, pay: { bank: bank || "", linepay: payText(linepay) }, news: news.filter((n) => n && n.t).map((n) => ({ d: n.d || "", t: scrub(n.t) })), wishes: wishes && wishes.list, wishVer: wishes ? wishes.ver : 0,
    notes: inbox && inbox.notes, unread: inbox ? inbox.unread : 0 };      // 通知：沒有 LINE 的客人才會有（app-inbox.js）；讀不到回 null，app 留著手上的
}

const J = (x, status = 200) => Response.json(x, { status, headers: { "cache-control": "no-store" } });
const LOGIN = { ok: false, login: true, error: "登入過期了，請重新登入" };

/** 這幾個網址歸 app 管；其他的回 null，交給原本的商城處理 */
export async function handleAppApi(request, env, ctx, deps) {
  const url = new URL(request.url), p = url.pathname;
  if (p === "/shop/app" && request.method === "GET") {
    const t = url.searchParams.get("t"), uid = await verifyToken(env, t);
    if (!uid) return (await goneCode(env, t).catch(() => false)) ? goneNo() : J(LOGIN, 401);
    let [links, out] = await Promise.all([linksOf(env, uid).catch(() => null), appData(env, deps, uid)]);
    // 帳號剛合在一起、東西還沒搬完：搬完再拿一次。搬不動也照樣給他看手上有的，下次再搬
    if (due(links)) {
      links = await settle(env, deps, ctx, uid, links).catch((e) => { console.log("app settle", String((e && e.stack) || e).slice(0, 300)); return links; });
      out = await appData(env, deps, uid);
    }
    out.user.ways = waysOf(uid, links);                                    // 可以用哪幾種登入，第一個是主要的
    if (!t.startsWith(uid)) out.t = await tokenOf(env, uid);               // 他手機裡存的是合起來之前的登入代號：給新的
    return J(out);
  }
  if (p === "/shop/seen" && request.method === "POST") {
    let b; try { b = await request.json(); } catch (e) { b = null; }
    const uid = await verifyToken(env, b && b.t);
    if (!uid) return J(LOGIN, 401);
    if (tally("seen/" + uid, 60, 3600e3)) await markSeen(env, uid, b.at).catch((e) => console.log("seen", String(e).slice(0, 160)));      // 沒記到就下次再記，不用讓客人看到錯誤
    return J({ ok: true });
  }
  if (p === "/shop/push" && request.method === "POST") {                       // 手機通知：打開、關掉這一台
    const uid = await verifyToken(env, request.headers.get("x-shop"));
    return !uid ? J(LOGIN, 401) : tally("push/" + uid, 30, 3600e3) ? pushApi(request, env, uid) : J({ ok: false, error: "按太多次了，過一會兒再試。" }, 429);
  }
  if (p === "/shop/bag") {
    const uid = await verifyToken(env, request.headers.get("x-shop"));
    return uid ? handleBag(request, env, url.searchParams.get("for") === "mall" ? "mall" : "shop", uid) : J(LOGIN, 401);
  }
  if (!["/shop/pay", "/shop/ship", "/shop/cancel"].includes(p) || request.method !== "POST") return null;
  let b; try { b = await request.json(); } catch (e) { return J({ ok: false, error: "資料格式錯誤" }, 400); }
  const uid = await verifyToken(env, b && b.t);
  if (!uid) return J(LOGIN, 401);
  const id = String((b && b.id) || "").toUpperCase(), o = /^Z[OWD][0-9A-Z]{6,14}$/.test(id) ? await read(env, id) : null;
  if (!o || o.uid !== uid) return J({ ok: false, error: "找不到這張訂單" }, 404);
  const done = async (x) => J({ ok: true, order: appOrder(x, (await getPools(env)).pools) });
  const tell = async (text) => { const owner = await env.SESSIONS.get("owner"); if (owner) await pushTo(deps, env, owner, text); };
  const who = o.lineName || (o.form && o.form.name) || "客人", amt = `NT$${Number(o.total || 0).toLocaleString("en-US")}`;

  if (p === "/shop/pay") {
    if (!UNPAID.includes(o.status)) return J({ ok: false, error: o.status === "已取消" ? "這張訂單已經取消了" : "這張訂單已經確認收款了" }, 400);
    const linepay = (o.form && o.form.pay) === "LINE Pay", five = String(b.last5 || "").replace(/\D/g, "");
    if (five.length !== 5 && !(linepay && !five)) return J({ ok: false, error: linepay ? "請輸入 5 個數字（LINE Pay 交易號碼的後五碼），找不到可以不填" : "請輸入 5 個數字（你匯款帳號的後五碼）" }, 400);
    if (o.status === "待付款") o.status = "已回報匯款";
    if (five) o.paid5 = five;
    o.paid5At = nowMin();
    await save(env, o);
    ctx.waitUntil(tell(`💰 ${who} 在 app 回報付款\n訂單 ${id}　${amt}　${linepay ? "LINE Pay" : "轉帳"}${five ? "\n後五碼：" + five : ""}\n對到帳請傳「${id} 已付款」`));
    return done(o);
  }

  if (p === "/shop/ship") {
    if (o.plat === "daigou" || !arrivalState(o).arrived.length) return J({ ok: false, error: "這張訂單現在沒有已到貨、還沒寄的商品" }, 400);
    await earlyShipReply(env, uid, `${b.how === "first" ? "先寄" : "等齊再寄"} ${id}`, deps);          // 跟客人在 LINE 回「先寄」走同一段，老闆會收到通知
    return done((await read(env, id)) || o);
  }

  // 取消：只有還沒付款的可以自己取消，做的事跟老闆在後台按取消一樣
  if (o.status !== "待付款") return J({ ok: false, error: o.status === "已取消" ? "這張訂單已經取消了" : "已經回報付款的訂單不能自己取消，請用 LINE 找我們" }, 400);
  if (o.memGranted && !o.memReverted) {
    // 這張單讓會員升級了，後面又用會員價下了別張：先說清楚，不然會變成沒付會員費卻拿到會員價
    const later = (await readMany(env, (await ids(env, "ou:" + uid, 50)).filter((x) => x !== id).map((x) => "o:" + x)))
      .find((x) => x.uid === uid && x.status !== "已取消" && String(x.at) >= String(o.at) && RANK[x.tier] > (RANK[o.prevTier] || 0) && (x.lines || []).some((l) => !l.mem));
    if (later) return J({ ok: false, error: UNPAID.includes(later.status) ? `另一張訂單 ${later.id} 是用這個會員身分算的。先取消那張，才能取消這張。` : `訂單 ${later.id} 已經用這個會員身分付款了，這張要取消請用 LINE 找我們。` }, 400);
  }
  await guestCancel(env, o);
  ctx.waitUntil((async () => { if (o.plat !== "daigou") await computePools(env, deps).catch(() => {}); await tell(`🗑 ${who} 在 app 取消了還沒付款的訂單\n${id}　${amt}`); })());
  return done(o);
}
