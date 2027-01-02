// 新版 app 接上現有的後台：app 下的單就是後台的單；客人看到的進度跟後台一致；不該給客人看的不會出現
import test from "node:test";
import assert from "node:assert/strict";
import { handleShop, shopOwnerCommand, sign, mergeOrders, specText, appTo, appBack } from "./shop.js";
import { handleAppApi, serveApp, appOrder, appDaigou, appCredit, ms, DESK_ONLY } from "./app-live.js";
import { buildData } from "./admin.js";
import { handleWomen } from "./women.js";
import { pubKey, pubGroup, pubItem, scrub } from "./mask.js";
import { handleDaigou } from "./daigou.js";
import worker from "./worker.js";
import { filesOf } from "./app/tools/pack.mjs";
import { readFileSync, existsSync } from "node:fs";

const UID = "U" + "c".repeat(32), OWNER = "U" + "d".repeat(32);
// 測試用的商品：兩家日本廠商、一款韓國現貨、一款女裝兩個顏色
const ITEMS = [
  { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", pack: "6 個起", st: "", pb: { c: "JPY", d: 600 }, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/kamio_1.jpg" },
  { n: "測試吊飾", b: "Nakajima 吊飾", code: "N-1", g: 300, v: 270, c0: 210, moq: "4", pack: "4 個起", st: "預購", ship: "2027年1月下旬", pb: { c: "JPY", d: 900 }, img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/a.jpg" },
  { n: "三麗鷗 測試玩偶", b: "三麗鷗 韓國現貨", code: "KR-1", g: 500, v: 470, c0: 400, moq: "1", st: "現貨", org: "kr", img: "" },
  { n: "韓系女裝 冬季加絨高腰喇叭牛仔褲（藍）R01", b: "韓系女裝 韓國", code: "ZW-R01-1", g: 1010, v: 890, c0: 600, moq: "1", st: "現貨", org: "kr", hid: 1, img: "" },
  { n: "韓系女裝 冬季加絨高腰喇叭牛仔褲（黑）R01", b: "韓系女裝 韓國", code: "ZW-R01-2", g: 1010, v: 890, c0: 600, moq: "1", st: "現貨", org: "kr", hid: 1, img: "" },
];
const K = { a: pubKey("Kamio 文具|K-1"), b: pubKey("Nakajima 吊飾|N-1"), kr: pubKey("三麗鷗 韓國現貨|KR-1") };

function setup(extra = {}) {
  const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000-0000-0000", linepay: "測試 LINE Pay", rates: JSON.stringify({ JPY: 0.21, CNY: 4.9 }), ["tier:" + UID]: "vip", ["tx:" + UID]: String(Date.now() + 20 * 864e5), ["wn:" + UID]: "小明", ...extra }));
  const get = async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null);
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
  const deps = { loadCatalog: async () => ITEMS, isExpired: () => false, displayName: async () => "小明", lineApi: async (e, path, body) => { sent.push({ to: body.to, text: body.messages.map((x) => x.text || "").join("\n") }); return { ok: true }; }, ver: "t", catStamp: async () => "t" };
  const call = async (path, body, uid = UID) => {
    const t = uid + "." + (await sign(env, uid)), url = "https://x" + path + (body ? "" : "?t=" + t);
    const rq = () => new Request(url, body ? { method: "POST", body: JSON.stringify({ t, ...body }) } : {});
    const r = (await handleAppApi(rq(), env, ctx, deps)) || (await handleShop(rq(), env, ctx, deps));
    await Promise.all(jobs.splice(0));
    return { status: r.status, ...(await r.json()) };
  };
  const boss = async (text) => { const r = String(await shopOwnerCommand(env, text, deps)); await Promise.all(jobs.splice(0)); return r; };
  const raw = (id) => JSON.parse(m.get("o:" + id) || "null");
  return { m, env, sent, call, boss, raw, deps, mine: async (id) => (await call("/shop/app")).orders.find((o) => o.id === id), order: (items, more = {}) => call("/shop/order", { items, plat: "jp", form: { name: "小明", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳" }, ...more }) };
}

test("沒登入、代號不對：不給資料，請他重新登入", async () => {
  const s = setup(), r = await handleAppApi(new Request("https://x/shop/app"), s.env, {}, s.deps), j = await r.json();
  assert.equal(r.status, 401); assert.equal(j.login, true); assert.equal(j.orders, undefined);
  const bad = await handleAppApi(new Request("https://x/shop/app?t=" + UID + ".aaaa"), s.env, {}, s.deps); assert.equal(bad.status, 401);
  assert.equal(await handleAppApi(new Request("https://x/shop/catalog"), s.env, {}, s.deps), null, "其他網址交給原本的商城");
});

test("從下單到寄出：後台按一步，客人的 app 就走一步", async () => {
  const s = setup(), r = await s.order([{ k: K.a, q: 6 }, { k: K.b, q: 4 }]);
  assert.equal(r.ok, true, r.error); const id = r.id, M = ["Kamio", "Nakajima"];
  // 後台看得到同一張單
  const row = (await buildData(s.env, s.deps)).orders.find((o) => o.id === id); assert.equal(row.status, "待付款"); assert.equal(row.total, 180 * 6 + 270 * 4);
  let o = await s.mine(id);
  assert.equal(o.status, "待付款"); assert.equal(o.total, row.total); assert.equal(o.line, "jp"); assert.equal(o.tier, "vip"); assert.deepEqual(o.lines.map((l) => l.id), [K.a, K.b]);
  assert.deepEqual(o.groups.map((g) => [g.pool, g.state]), M.map((x) => [pubGroup(x), "wait"])); assert.equal(o.lines[1].eta, "預計 1月下旬到貨"); assert.equal(o.lines[0].org, "jp");

  // 回報後五碼：少一個數字不行；回報後老闆收到通知，後台變成「已回報匯款」
  assert.equal((await s.call("/shop/pay", { id, last5: "1234" })).ok, false); assert.equal(s.raw(id).status, "待付款");
  s.sent.length = 0; const p = await s.call("/shop/pay", { id, last5: "12345" }); assert.equal(p.order.status, "已回報匯款"); assert.equal(p.order.paid5, "12345"); assert.ok(p.order.times.已回報匯款 > 0);
  assert.equal(s.raw(id).paid5, "12345"); assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, OWNER); assert.match(s.sent[0].text, /12345/); assert.match(s.sent[0].text, new RegExp(id + " 已付款"));

  // 老闆按已付款 → 開始湊單，看得到排第幾位
  await s.boss(id + " 已付款"); o = await s.mine(id); assert.equal(o.status, "已付款"); assert.ok(o.times.已付款 > 0);
  assert.deepEqual(o.groups.map((g) => [g.state, g.nth]), [["pool", 1], ["pool", 1]]); assert.ok(o.groups[1].pct > 0 && o.groups[1].pct < 100);
  assert.equal((await s.call("/shop/pay", { id, last5: "12345" })).ok, false, "收款後不能再回報");

  // 一家叫貨、到貨；另一家還在湊 → 問先寄還是等齊
  await s.boss("叫貨 Kamio 完成"); o = await s.mine(id); assert.deepEqual(o.groups.map((g) => g.state), ["po", "pool"]); assert.equal(o.status, "已付款");
  await s.boss("到貨 Kamio"); o = await s.mine(id); assert.deepEqual(o.groups.map((g) => g.state), ["arr", "pool"]); assert.equal(o.status, "已到貨"); assert.equal(o.ship, undefined);
  s.sent.length = 0; const sh = await s.call("/shop/ship", { id, how: "first" }); assert.equal(sh.order.ship, "first"); assert.equal(s.raw(id).early, "先寄"); assert.equal(s.sent[0].to, OWNER);
  assert.equal((await s.call("/shop/ship", { id, how: "together" })).order.ship, "together");

  // 分批出貨
  await s.boss(id + " 分批出貨 Kamio E11122233344 國際200"); o = await s.mine(id);
  assert.equal(o.groups[0].state, "sh"); assert.equal(o.groups[0].track, "E11122233344"); assert.equal(o.groups[1].state, "pool"); assert.equal(o.status, "已付款"); assert.equal(o.ship, undefined, "下一批到了會再問一次");
  await s.boss("叫貨 Nakajima 完成"); o = await s.mine(id); assert.equal(o.status, "已叫貨"); assert.ok(o.times.已叫貨 > 0);
  await s.boss(id + " 分批出貨 全部 E55566677788"); o = await s.mine(id); assert.equal(o.status, "已出貨"); assert.ok(o.times.已出貨 > 0); assert.equal(o.track, "E55566677788"); assert.ok(o.groups.every((g) => g.state === "sh"));
});

test("給客人的資料沒有廠商名、進價、品番、別人的資料", async () => {
  const s = setup(), r = await s.order([{ k: K.a, q: 6 }, { k: K.b, q: 4 }]); await s.boss(r.id + " 已付款");
  const other = { ...s.raw(r.id), id: "ZO261201QQQQ", uid: OWNER }; s.m.set("o:" + other.id, JSON.stringify(other)); s.m.set("ou:" + UID, JSON.stringify([r.id, other.id]));
  const d = await s.call("/shop/app"), t = JSON.stringify(d);
  assert.doesNotMatch(t, /Kamio|Nakajima|K-1|N-1|cost|c0|"rc"|lineName|ZO261201QQQQ|U[cd]{32}/); assert.equal(d.orders.length, 1);
  assert.equal(d.user.name, "小明"); assert.equal(d.user.tier, "vip"); assert.deepEqual(d.user.coupons, { dom: 10, intl: 10 }); assert.equal(d.pay.bank, "測試銀行 000-0000-0000"); assert.ok(pubGroup("Kamio") in d.pools);
});

test("別人的訂單：看不到、不能回報、不能取消", async () => {
  const s = setup(), { id } = await s.order([{ k: K.a, q: 6 }]), you = "U" + "e".repeat(32);
  for (const [p, b] of [["/shop/pay", { last5: "12345" }], ["/shop/ship", { how: "first" }], ["/shop/cancel", {}]]) { const r = await s.call(p, { id, ...b }, you); assert.equal(r.ok, false); assert.equal(r.status, 404); }
  assert.equal(s.raw(id).status, "待付款"); assert.equal((await s.call("/shop/app", null, you)).orders.length, 0);
});

test("取消：只有還沒付款的可以；購物金還回來、老闆收到通知；已回報付款的請他找我們", async () => {
  const s = setup({ ["cp:" + UID]: JSON.stringify([{ id: "CPAAA", amt: 200, min: 1000, name: "VIP 購物金", src: "ZO261101AAAA", at: "2026-12-01", exp: "2099-12-31", used: "" }]), "o:ZO261101AAAA": JSON.stringify({ id: "ZO261101AAAA", uid: UID, status: "已付款", at: "2026-11-01 10:00", lines: [], form: {}, tier: "vip", total: 1000 }) });
  const r = await s.order([{ k: K.b, q: 8 }], { coupon: "CPAAA" }); assert.equal(r.discount, 200);
  let d = await s.call("/shop/app"); assert.equal(d.orders.find((o) => o.id === r.id).discount, 200); assert.equal(d.user.credit[0].used, true);
  s.sent.length = 0; const c = await s.call("/shop/cancel", { id: r.id }); assert.equal(c.order.status, "已取消"); assert.equal(s.raw(r.id).cancelBy, "客人"); assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, OWNER);
  d = await s.call("/shop/app"); assert.equal(d.user.credit[0].used, undefined); assert.equal((await s.call("/shop/cancel", { id: r.id })).ok, false);
  const r2 = await s.order([{ k: K.b, q: 8 }]); await s.call("/shop/pay", { id: r2.id, last5: "11111" }); const no = await s.call("/shop/cancel", { id: r2.id }); assert.equal(no.ok, false); assert.match(no.error, /LINE/); assert.equal(s.raw(r2.id).status, "已回報匯款");
});

test("買會員方案的單：取消就回到原本的等級；後面有單是用會員價算的就先擋下來", async () => {
  const s = setup({ ["tier:" + UID]: "none" });
  const a = await s.order([{ k: "MEMBER|VIP", q: 1 }]); assert.equal(a.ok, true, a.error); let d = await s.call("/shop/app");
  assert.equal(d.user.tier, "vip"); assert.equal(d.user.credit.length, 5); assert.ok(d.user.credit.every((c) => c.wait)); assert.deepEqual(d.orders[0].lines.map((l) => [l.id, l.plan]), [["plan:vip", "vip"]]); assert.deepEqual(d.orders[0].groups, []);
  const b = await s.order([{ k: K.b, q: 4 }]); assert.equal(b.ok, true, b.error);
  let c = await s.call("/shop/cancel", { id: a.id }); assert.equal(c.ok, false); assert.match(c.error, new RegExp(b.id)); assert.equal(s.raw(a.id).status, "待付款");
  await s.call("/shop/cancel", { id: b.id }); c = await s.call("/shop/cancel", { id: a.id }); assert.equal(c.ok, true, c.error); d = await s.call("/shop/app"); assert.equal(d.user.tier, "none"); assert.equal(d.user.credit.length, 0);
});

test("女裝：尺寸跟著訂單走，後台的品名看得到；同色不同尺寸不會被併成一列", async () => {
  const s = setup(), keys = (await handleWomen(new Request("https://x/women/app.json")).json()).find((x) => x.id === "R01").keys; assert.deepEqual(Object.keys(keys), ["藍", "黑"]);
  const r = await s.order([{ k: keys.藍, q: 1, v: "M" }, { k: keys.藍, q: 1, v: "L" }, { k: keys.黑, q: 1, v: "S<b>" }], { plat: "women" }); assert.equal(r.ok, true, r.error); assert.match(r.id, /^ZW/);
  const o = await s.mine(r.id); assert.deepEqual(o.lines.map((l) => [l.id, l.variant]), [["R01", "藍・M"], ["R01", "藍・L"], ["R01", "黑・Sb"]]); assert.deepEqual(o.groups, [{ pool: "women", label: "女裝", pct: 100, state: "direct" }]);
  assert.match((await buildData(s.env, s.deps)).orders.find((x) => x.id === r.id).lines[0].n, /尺寸 M$/);
  const r2 = await s.order([{ k: keys.藍, q: 2, v: "M" }], { plat: "women" }); assert.match(await mergeOrders(s.env, s.deps, [r.id, r2.id]), /已合併/);
  assert.deepEqual(s.raw([r.id, r2.id].find((x) => s.raw(x))).lines.map((l) => [l.sz, l.q]).sort(), [["L", 1], ["M", 3], ["Sb", 1]].sort());
  assert.equal((await s.order([{ k: keys.藍, q: 1, v: "M" }], { plat: "women" })).ok, false, "每款還是要 2 件起");
});

test("韓國現貨的單記得從哪一國出貨", async () => {
  const s = setup(), r = await s.order([{ k: K.kr, q: 1 }]), o = await s.mine(r.id);
  assert.equal(o.lines[0].org, "kr"); assert.equal(appOrder({ ...s.raw(r.id), lines: s.raw(r.id).lines.map(({ org, ...l }) => l) }, {}).lines[0].org, "kr", "舊訂單沒記，從品牌看");
});

test("代購的狀態換成 app 的說法：採購、到貨、沒買到、退款、補運費", () => {
  const o = (status, more = {}) => appDaigou({ id: "ZD261220AAAA", uid: UID, plat: "daigou", mode: "buy", pid: "HKTC01", pname: "測試代購", status, at: "2026-12-20 10:00", paidAt: "2026-12-20 12:00", total: 500, form: { name: "a", phone: "1", addr: "b", pay: "LINE Pay" }, lines: [{ vi: 0, vn: "單款", q: 1, price: 500, sub: 500, n: "測試代購 單款", img: "" }], ...more });
  assert.deepEqual(["待確認", "已採購", "已到貨-待收運費", "已出貨", "沒搶到-待退款", "已退款", "已取消"].map((x) => [o(x).status, o(x).refund]), [["已回報匯款", undefined], ["已叫貨", undefined], ["已到貨", undefined], ["已出貨", undefined], ["已取消", "wait"], ["已取消", "done"], ["已取消", undefined]]);
  const x = o("已採購", { stAt: { 已採購: "2026-12-22 09:30" } }); assert.equal(x.times.已叫貨, Date.parse("2026-12-22T09:30:00+08:00")); assert.equal(x.pay, "linepay"); assert.deepEqual([x.lines[0].id, x.lines[0].variant, x.lines[0].vid, x.lines[0].mode], ["HKTC01", "單款", "0", "buy"]);
  const f = o("已付款", { mode: "ship", ref: "ZD261201BBBB" }); assert.equal(f.lines[0].fee, true); assert.equal(f.ref, "ZD261201BBBB");
});

test("購物金：過期、失效的不給；等付款的標起來", () => {
  const c = appCredit([{ id: "1", amt: 200, min: 3000, exp: "2099-01-31", status: "可使用", src: "a" }, { id: "2", amt: 200, min: 3000, exp: "2099-01-31", status: "付款後生效", src: "b" }, { id: "3", status: "已過期" }, { id: "4", status: "已失效" }, { id: "5", amt: 100, min: 0, exp: "2099-01-31", status: "已使用", src: "c" }]);
  assert.deepEqual(c.map((x) => [x.id, x.wait, x.used]), [["1", undefined, undefined], ["2", true, undefined], ["5", undefined, true]]); assert.equal(c[0].exp, Date.parse("2099-01-31T23:59:00+08:00"));
  assert.equal(ms("亂寫"), 0); assert.equal(ms("2026-12-23"), Date.parse("2026-12-23T00:00:00+08:00"));
});

test("兩個 app 的網址：客人的網址拿不到調度台的檔案；從這裡打開就是接上真的資料", async () => {
  const env = { ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname, { headers: { "content-type": "text/html", etag: "\"src\"" } }) } }, get = (p) => serveApp(new Request("https://x" + p), env);
  assert.equal(await (await get("/app/?t=1")).text(), "/index.html"); assert.equal(await (await get("/desk/")).text(), "/desk.html"); assert.equal((await get("/app?t=1")).headers.get("location"), "https://x/app/?t=1");
  assert.equal((await get("/desk/")).headers.get("x-robots-tag"), "noindex"); assert.equal((await get("/shop")), null);
  const shop = new Set(filesOf("shop")), desk = filesOf("desk").filter((f) => !shop.has(f));
  assert.deepEqual([...shop].filter((f) => DESK_ONLY.test("/" + f)), [], "客人要用的檔案不能被擋"); assert.deepEqual(desk.filter((f) => !DESK_ONLY.test("/" + f)), [], "只有調度台用的檔案都要擋");
  for (const f of desk.slice(0, 5)) assert.equal((await get("/app/" + f)).status, 404); assert.equal((await serveApp(new Request("https://x/app/", { method: "POST" }), env)).status, 404);
});

test("打開 app：網頁寫明接上真的資料；程式、樣式、圖片都走 Cloudflare 直接給的網址，不叫醒伺服器", async () => {
  const env = { ASSETS: { fetch: async (r) => new Response(readFileSync("app" + new URL(r.url).pathname), { headers: { "content-type": "text/html", etag: "\"src\"" } }) } };
  const free = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")).assets.run_worker_first; assert.equal(free[0], "/*", "其他網址都還是先進 worker");
  for (const p of ["/app/", "/desk/"]) {
    const r = await serveApp(new Request("https://x" + p, { headers: { "if-none-match": "\"src\"" } }), env), t = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get("etag"), null); assert.match(t, /<html data-live="" lang/);
    const own = [...t.matchAll(/(?:href|src)="([^":#]+)"/g)].map((m) => m[1]).filter((x) => !/webmanifest$/.test(x)); assert.ok(own.length > 10);
    for (const x of own) assert.ok(free.some((f) => f[0] === "!" && x.startsWith(f.slice(1, -1))), x + " 會叫醒伺服器");
  }
  const { LIVE } = await import("./app/js/config.js"); assert.equal(LIVE, null, "直接打開檔案、預覽是示範");
  // 可以用哪幾種登入寫在網頁上：設定好的才有；調度台只有老闆的 LINE，不寫
  const ways = async (p, more) => /<html [^>]*data-ways="([^"]*)"/.exec(await (await serveApp(new Request("https://x" + p), { ...env, ...more })).text())?.[1], all = { GOOGLE_CLIENT_ID: "g", APPLE_WEB_ID: "a", APPLE_APP_IDS: "b" };
  assert.deepEqual([await ways("/app/"), await ways("/app/", { GOOGLE_CLIENT_ID: "g" }), await ways("/app/", all), await ways("/app/", { APPLE_APP_IDS: "b" }), await ways("/desk/", all)], ["line", "line google", "line google apple", "line", undefined], "只有手機 app 的 Apple 設定，網頁不能用");
});

test("一次先拿好的程式：一般客人拿登入頁、首頁的；點 VIP 的店的連結，換成店家頁的那一排", async () => {
  const env = { ASSETS: { fetch: async (r) => new Response(readFileSync("app" + new URL(r.url).pathname), { headers: { "content-type": "text/html" } }) } };
  const open = async (p) => (await serveApp(new Request("https://x" + p), env)).text(), first = (t) => [...t.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  const shop = await open("/app/?t=1"), store = await open("/app/?m=abcdefgh2345&p=Lab12"), rows = [first(shop), first(store)];
  for (const f of rows.flat()) assert.match(f, /^\/js\/[\w/-]+\.js$/);
  assert.ok(rows[0].includes("/js/shop/login.js") && rows[0].includes("/js/shop/home.js") && !rows[0].includes("/js/seller/visit.js"));
  assert.ok(rows[1].includes("/js/seller/visit.js") && rows[1].includes("/js/core/dom.js") && !rows[1].includes("/js/shop/login.js") && !rows[1].includes("/js/shop/home.js"));
  for (const t of [shop, store]) assert.doesNotMatch(t, /店家頁先拿好/, "換好了就不留在網頁裡");
  assert.doesNotMatch(store, /先拿好|ZOAR/i);
  const desk = first(await open("/desk/")); assert.ok(desk.includes("/js/main-desk.js") && desk.includes("/js/console/boot.js")); for (const f of desk) assert.ok(existsSync("app" + f), f);
  assert.ok(![...rows[0], ...rows[1]].some((f) => f.startsWith("/js/console/")), "客人的網頁不拿老闆那一邊的程式");
});

test("用 LINE 登入完，回到新版 app", async () => {
  const s = setup(), old = globalThis.fetch; s.env.LINE_LOGIN_ID = "1"; s.env.LINE_LOGIN_SECRET = "2";
  globalThis.fetch = async (u) => Response.json(String(u).includes("/token") ? { id_token: "x" } : { sub: UID, name: "小明", aud: "2011841725", client_id: "2011841725", expires_in: 100 });
  try {
    const ts = Date.now().toString(36), st = `${ts}.APP.${await sign(s.env, "ll:" + ts + ".APP")}`;
    const r = await handleShop(new Request("https://x/shop/callback?code=1&state=" + encodeURIComponent(st)), s.env, {}, s.deps);
    assert.equal(r.status, 302); assert.match(r.headers.get("location"), new RegExp(`/app/\\?t=${UID}\\.`));
    const j = await (await handleShop(new Request("https://x/shop/liff-auth", { method: "POST", body: JSON.stringify({ id: "x", at: "y", g: "APP" }) }), s.env, {}, s.deps)).json(); assert.match(String(j.url), /\/app\/\?t=/);
  } finally { globalThis.fetch = old; }
});

test("從連結來的（某個商品、某一區、許願）：登入完直接回到那裡；亂帶的字不會被接到網址後面", async () => {
  const s = setup(), old = globalThis.fetch; s.env.LINE_LOGIN_ID = "1"; s.env.LINE_LOGIN_SECRET = "2";
  globalThis.fetch = async (u) => Response.json(String(u).includes("/token") ? { id_token: "x" } : { sub: UID, name: "小明", aud: "2011841725", client_id: "2011841725", expires_in: 100 });
  const { carryOf, parseStart } = await import("./app/js/data/startlink.js");
  try {
    // app 組出來的字，伺服器看得懂；登入完的網址，app 也讀得回同一個地方
    for (const [link, back] of [["?p=p1a2b3c4d5e6f7", "&p=p1a2b3c4d5e6f7"], ["?p=R01", "&p=R01"], ["?z=women", "&z=women"], ["?z=dg", "&z=daigou"], ["?go=wish&z=daigou", "&go=wish&z=daigou"], ["?go=wish", "&go=wish"]]) {
      const to = carryOf(parseStart(link)); assert.equal(appTo(to), to, link); assert.equal(appBack(to), back, link);
      // 去 LINE 之前：要去哪一起簽進 state
      const go = await handleShop(new Request("https://x/shop/login?g=APP&to=" + encodeURIComponent(to)), s.env, {}, s.deps);
      const st = new URL(go.headers.get("location")).searchParams.get("state"); assert.equal(st.split(".").length, 4); assert.equal(st.split(".")[3], to);
      const r = await handleShop(new Request("https://x/shop/callback?code=1&state=" + encodeURIComponent(st)), s.env, {}, s.deps);
      assert.equal(r.status, 302);
      const loc = new URL(r.headers.get("location")); assert.equal(loc.pathname, "/app/"); assert.match(loc.searchParams.get("t"), new RegExp("^" + UID + "\\."));
      loc.searchParams.delete("t"); assert.deepEqual(parseStart(loc.search), parseStart(link.replace("z=dg", "z=daigou")), link);
      // 沒設 LINE Login 的時候走 LIFF：一樣帶得回來
      const j = await (await handleShop(new Request("https://x/shop/liff-auth", { method: "POST", body: JSON.stringify({ id: "x", at: "y", g: "APP", to }) }), s.env, {}, s.deps)).json();
      assert.ok(String(j.url).endsWith(back), j.url);
    }
    // 改過的 state：簽名對不起來
    const good = new URL((await handleShop(new Request("https://x/shop/login?g=APP&to=p-abc"), s.env, {}, s.deps)).headers.get("location")).searchParams.get("state");
    const bad = await handleShop(new Request("https://x/shop/callback?code=1&state=" + encodeURIComponent(good.replace(/p-abc$/, "p-zzz"))), s.env, {}, s.deps);
    assert.equal(bad.status, 400);
    // 亂帶的：當作沒帶，回 app 首頁；舊商城的登入（g 不是 APP）不看 to，state 還是三段
    for (const to of ["https://evil.example", "p-a/b", "p-" + "a".repeat(41), "x-1", "z-women&t=1", "p-a.b"]) {
      assert.equal(appTo(to), ""); assert.equal(appBack(to), "");
      const st = new URL((await handleShop(new Request("https://x/shop/login?g=APP&to=" + encodeURIComponent(to)), s.env, {}, s.deps)).headers.get("location")).searchParams.get("state");
      assert.equal(st.split(".").length, 3, to);
      const j = await (await handleShop(new Request("https://x/shop/liff-auth", { method: "POST", body: JSON.stringify({ id: "x", at: "y", g: "APP", to }) }), s.env, {}, s.deps)).json();
      assert.match(String(j.url), /\/app\/\?t=[^&]+$/, to);
    }
    const oldSt = new URL((await handleShop(new Request("https://x/shop/login?g=ABCD12&to=p-abc"), s.env, {}, s.deps)).headers.get("location")).searchParams.get("state");
    assert.equal(oldSt.split(".").length, 3);
    const ts = oldSt.split(".")[0]; assert.equal(oldSt, `${ts}.ABCD12.${await sign(s.env, "ll:" + ts + ".ABCD12")}`, "舊商城的 state 跟以前一模一樣");
    const r0 = await handleShop(new Request("https://x/shop/callback?code=1&state=" + encodeURIComponent(oldSt)), s.env, {}, s.deps);
    assert.match(r0.headers.get("location"), /\/shop\?t=[^&]+&cart=ABCD12$/);
    // 沒設 LINE Login：轉去 LIFF 的網址也帶著
    delete s.env.LINE_LOGIN_ID;
    const liff = (await handleShop(new Request("https://x/shop/login?g=APP&to=z-women"), s.env, {}, s.deps)).headers.get("location");
    assert.match(liff, /\?g=APP&to=z-women$/);
    assert.match((await handleShop(new Request("https://x/shop/login?g=APP"), s.env, {}, s.deps)).headers.get("location"), /\?g=APP$/);
  } finally { globalThis.fetch = old; }
});

test("尺寸規格：只留尺寸、材質；交期、庫存、進價、過期的商品都不給", async () => {
  assert.equal(specText({ n: "測試杯", spec: "約 8×9 cm・陶瓷・在庫 20・進價 ¥300・約 2–3 週到貨" }), "約 8×9 cm・陶瓷");
  assert.equal(specText({ n: "測試杯 約 8 cm", spec: "約 8 cm" }), "", "品名裡已經有寫的不重複");
  assert.equal(specText({ n: "沒寫" }), "");
  const s = setup(), items = [{ ...ITEMS[0], spec: "15×8×4 cm・批發限定" }, { ...ITEMS[1], spec: "已過期 5 cm", old: true }];
  const deps = { ...s.deps, loadCatalog: async () => items, isExpired: (x) => !!x.old, catStamp: async () => "v1" }, jobs = [];
  const ask = async () => { const r = await handleShop(new Request("https://x/shop/specs"), s.env, { waitUntil: (p) => jobs.push(p) }, deps); await Promise.all(jobs.splice(0)); return { cache: r.headers.get("cache-control"), text: await r.text() }; };
  const a = await ask();
  assert.deepEqual(JSON.parse(a.text), { [K.a]: "15×8×4 cm" }); assert.match(a.cache, /max-age/);
  items.length = 0;
  assert.equal((await ask()).text, a.text, "商品清單沒換版，就用存起來的那一份");
});

/* ------------------------------------------------------------------ 送單：同一次只成立一張、做完才算 */

test("同一次送單又送來一次（沒收到回應又按、重新整理再按）：回原本那一張，購物金也只用一張", async () => {
  const s = setup({ ["cp:" + UID]: JSON.stringify([{ id: "CPAAA", amt: 200, min: 1000, name: "VIP 購物金", src: "ZO261101AAAA", at: "2026-12-01", exp: "2099-12-31", used: "" }]), "o:ZO261101AAAA": JSON.stringify({ id: "ZO261101AAAA", uid: UID, status: "已付款", at: "2026-11-01 10:00", lines: [], form: {}, tier: "vip", total: 1000 }) });
  const send = (rid, q = 8, more = {}) => s.order([{ k: K.b, q }], { rid, ...more }), a = await send("send-0001", 8, { coupon: "CPAAA" }), b = await send("send-0001", 12);
  assert.equal(a.ok, true, a.error); assert.equal(a.again, undefined); assert.deepEqual([b.ok, b.again, b.id, b.total, b.discount], [true, true, a.id, a.total, 200]);
  let d = await s.call("/shop/app"); assert.deepEqual(d.orders.map((o) => [o.id, o.rid]), [[a.id, "send-0001"]]); assert.equal(d.user.credit.filter((c) => c.used).length, 1);
  const c = await send("send-0002"); assert.notEqual(c.id, a.id, "不同次的就是新的一張");
  await s.call("/shop/cancel", { id: a.id }); assert.notEqual((await send("send-0001")).id, a.id, "取消了再送是新的一張");
  assert.notEqual((await s.order([{ k: K.b, q: 8 }])).id, (await s.order([{ k: K.b, q: 8 }])).id, "原本的商城沒有編號，跟以前一樣"); d = await s.call("/shop/app"); assert.equal(d.orders.length, 5);
});

test("代購、補運費也一樣只成立一張；一次超過 99 個要講清楚，不能默默少記", async () => {
  const p = { id: "TEST01", name: "測試代購", ip: "測試", cur: "JPY", price: 1000, variants: [{ name: "甲", limit: 0 }, { name: "乙", limit: 0 }], totalLimit: 0, saleAt: "", publishAt: "", closeAt: "", rules: "注意", mode: "buy" }, fee = { id: "SHIPPING", kind: "ship", name: "運費補款", cur: "TWD", price: 1, variants: [{ name: "運費" }], rules: "照通知的金額填", mode: "buy", closeAt: "" };
  const s = setup({ "dg:seeded": "1", "dg:idx": JSON.stringify(["TEST01", "SHIPPING"]), "dg:p:TEST01": JSON.stringify(p), "dg:p:SHIPPING": JSON.stringify(fee), "dg:rates": JSON.stringify({ manual: { JPY: 0.22 }, day: "2099-01-01" }) }), t = UID + "." + (await sign(s.env, UID));
  const jobs = [], ctx = { waitUntil: (x) => jobs.push(x) }, go = async (path, body) => { const r = await handleDaigou(new Request("https://x" + path + (body ? "" : "?t=" + t), body ? { method: "POST", body: JSON.stringify({ t, agree: true, form: { name: "小明", phone: "0900000000", addr: "測試門市" }, ...body }) } : {}), s.env, ctx, s.deps); await Promise.all(jobs.splice(0)); return r.json(); };
  const rv = Object.fromEntries((await go("/daigou/api/products")).products.map((x) => [x.id, x.rv])), buy = (items, rid) => go("/daigou/api/order", { pid: "TEST01", rv: rv.TEST01, items, rid });
  const a = await buy([{ v: 0, q: 2 }], "send-1001"), b = await buy([{ v: 0, q: 3 }], "send-1001"); assert.equal(a.ok, true, a.error); assert.deepEqual([b.again, b.id, b.total], [true, a.id, a.total]);
  const f = (amount, rid) => go("/daigou/api/order", { pid: "SHIPPING", rv: rv.SHIPPING, amount, rid, form: { name: "小明", phone: "0900000000", ref: a.id } }), x = await f(438, "send-2001"), y = await f(438, "send-2001"); assert.equal(x.ok, true, x.error); assert.equal(y.id, x.id);
  assert.equal(JSON.parse(s.m.get("dg:orders")).length, 2); assert.equal(s.raw(x.id).ref, a.id);
  const big = await buy([{ v: 0, q: 100 }, { v: 1, q: 2 }], "send-1002"); assert.equal(big.ok, false); assert.match(big.error, /「甲」一次最多 99 個/); assert.equal((await buy([{ v: 7, q: 1 }], "send-1003")).reload, true, "款式不見了：請他重新選"); assert.equal((await buy([{ v: 0, q: 99 }], "send-1004")).qty, 99);
});

test("銀行的匯率網頁打不開：等幾秒就先用上一次的匯率，不讓客人卡在那邊", async () => {
  const s = setup({ "dg:idx": "[]", "dg:rates": JSON.stringify({ auto: { JPY: 0.21 }, day: "2026-01-01" }) }), old = globalThis.fetch, lim = AbortSignal.timeout; let ms = 0;
  globalThis.fetch = (u, o) => new Promise((ok, no) => { o.signal.addEventListener("abort", () => no(new Error("等太久"))); }); AbortSignal.timeout = (n) => { ms = n; const c = new AbortController(); setTimeout(() => c.abort(), 5); return c.signal; };
  try { const j = await (await handleDaigou(new Request("https://x/daigou/api/products?t=" + UID + "." + (await sign(s.env, UID))), s.env, { waitUntil() {} }, s.deps)).json(); assert.equal(j.ok, true); assert.ok(ms > 0 && ms <= 5000); assert.equal(JSON.parse(s.m.get("dg:rates")).auto.JPY, 0.21); } finally { globalThis.fetch = old; AbortSignal.timeout = lim; }
});

test("合併訂單：用掉的購物金記在留下來的那一張，之後取消才還得回來", async () => {
  const s = setup({ ["cp:" + UID]: JSON.stringify([{ id: "CPAAA", amt: 200, min: 1000, name: "VIP 購物金", src: "ZO261101AAAA", at: "2026-12-01", exp: "2099-12-31", used: "" }]), "o:ZO261101AAAA": JSON.stringify({ id: "ZO261101AAAA", uid: UID, status: "已付款", at: "2026-11-01 10:00", lines: [], form: {}, tier: "vip", total: 1000 }) });
  const a = await s.order([{ k: K.a, q: 6 }]), b = await s.order([{ k: K.b, q: 8 }], { coupon: "CPAAA" }); s.m.set("o:" + a.id, JSON.stringify({ ...s.raw(a.id), at: "2026-12-01 10:00" }));
  assert.match(await mergeOrders(s.env, s.deps, [a.id, b.id]), /已合併/); assert.equal(s.raw(a.id).coupon.id, "CPAAA"); assert.equal(JSON.parse(s.m.get("cp:" + UID))[0].used, a.id);
  await s.boss(a.id + " 取消"); assert.equal(JSON.parse(s.m.get("cp:" + UID))[0].used, "");
});

test("舊的會員單自動收回過了，後面又用會員價下了單：舊的還是可以自己取消", async () => {
  const s = setup({ ["tier:" + UID]: "none" }), a = await s.order([{ k: "MEMBER|VIP", q: 1 }]); s.m.set("o:" + a.id, JSON.stringify({ ...s.raw(a.id), memReverted: true, at: "2026-12-01 10:00" }));
  const b = await s.order([{ k: "MEMBER|VIP", q: 1 }, { k: K.b, q: 4 }]); await s.boss(b.id + " 已付款");
  const c = await s.call("/shop/cancel", { id: a.id }); assert.equal(c.ok, true, c.error); assert.equal((await s.call("/shop/app")).user.tier, "vip");
});

test("每一家都寄了、狀態還沒跟著改：客人看到的是已出貨", async () => {
  const s = setup(), r = await s.order([{ k: K.a, q: 6 }]); s.m.set("o:" + r.id, JSON.stringify({ ...s.raw(r.id), status: "已付款", paidAt: "2026-12-20 10:00", sh: { Kamio: { at: "2026-12-22 10:00", track: "E123" } } }));
  const o = await s.mine(r.id); assert.equal(o.status, "已出貨"); assert.ok(o.times.已出貨 > 0);
});

test("少量叫貨那一組的代號：品名有遮掉廠商名的，伺服器直接給，兩邊才對得起來", async () => {
  const { toItem } = await import("./app/js/live/goods.js"), of = (n) => { const x = pubItem({ k: "K|1", n, b: "OST", m: "OST", su: 2, g: 100, v: 90, o: "jp", c: ["三麗鷗"], sh: "現貨" }); return [x.sp, toItem(x).small.pool, pubGroup("少量・" + n.slice(0, 24))]; };
  const long = of("OST 三麗鷗 吐司捏捏吊飾 Hello Kitty 粉紅色大號款"), short = of("三麗鷗 吐司捏捏吊飾"); assert.equal(long[1], long[2]); assert.ok(long[0]); assert.equal(short[1], short[2]); assert.equal(short[0], undefined, "本來就對得上的不用多傳");
});

test("品名裡夾著廠商名、廠商的編號：網站的清單、LINE 的商品卡都不寫出來", async () => {
  const { productCards } = await import("./shop.js"), it = (n, s = "") => ({ n, s, b: "OST", g: 100, v: 90, st: "現貨", img: "https://x/a.jpg", moq: "3" });
  for (const [from, to] of [["兒童雨衣 ロミ 品番やSR18O 品番SSR181", "兒童雨衣 ロミ"], ["短襪 ベティー 品番JJGS1166 白", "短襪 ベティー 白"], ["短襪 小矮人 品番 JGSO865", "短襪 小矮人"], ["OST 三麗鷗 吊飾", "三麗鷗 吊飾"], ["三麗鷗 吊飾 A5 款", "三麗鷗 吊飾 A5 款"]]) {
    assert.equal(scrub(from), to); assert.equal(pubItem({ k: "K|1", n: from, s: from, b: "OST", m: "OST", c: [] }).n, to);
    const card = await productCards({ SESSIONS: { get: async () => null } }, "", [it(from)]); assert.equal(card.contents.contents[0].body.contents[1].text, to);
  }
});

test("傳給客人的 LINE：品名、系列名跟網站清單一樣遮好；老闆收到的是原本的名字", async () => {
  const { newsText, customerOrderDetail } = await import("./shop.js"), s = setup(), all = []; s.deps.lineApi = async (e, path, body) => { all.push([body.to, JSON.stringify(body.messages)]); return { ok: true }; };
  const said = () => { const L = all.splice(0), of = (who) => L.filter((x) => x[0] === who).map((x) => x[1]).join("\n"); return { guest: of(UID), boss: of(OWNER) }; };
  const guest = (t, what) => { assert.match(t, /測試筆袋/, what); assert.doesNotMatch(t, /Kamio 測試/, what); };
  const bad = await s.order([{ k: K.a, q: 5 }]); guest(bad.error, "數量不對的提醒"); said();
  const a = await s.order([{ k: K.a, q: 6 }, { k: K.b, q: 4 }]); assert.ok(a.ok, a.error); let m = said(); guest(m.guest, "訂單成立（文字和商品卡）"); assert.match(m.boss, /Kamio 測試筆袋/, "老闆看原本的名字");
  guest(await customerOrderDetail(s.env, UID, a.id), "傳訂單編號來查"); assert.match(await s.boss(a.id), /Kamio 測試筆袋/);
  await s.boss(a.id + " 已付款"); await s.boss("叫貨 Kamio 完成"); said(); await s.boss("到貨 Kamio"); guest(said().guest, "到貨"); await s.boss(a.id + " 分批出貨 Kamio E11122233344 國際200"); guest(said().guest, "出貨");
  const b = await s.order([{ k: K.a, q: 6 }, { k: K.b, q: 4 }]); said(); await s.boss(b.id + " 測試筆袋 改 12"); guest(said().guest, "改數量"); await s.boss(b.id + " 刪 測試筆袋"); guest(said().guest, "移除"); await s.boss(b.id + " 加 測試筆袋 6"); guest(said().guest, "加入");
  s.m.set("carts", JSON.stringify([UID])); s.m.set("ct:" + UID, JSON.stringify({ uid: UID, name: "小明", tier: "vip", lines: [{ n: ITEMS[0].n, q: 6, price: 180 }], total: 1080, qty: 6, at: Date.now() - 864e5 }));
  await s.boss("購物車提醒 " + UID); guest(said().guest, "購物車提醒");
  const ad = new Date(Date.now() + 288e5).toISOString().slice(0, 10), news = await newsText(s.env, ["309 三麗鷗", "Kamio 三麗鷗", "Nakajima"].map((b, i) => ({ k: "k" + i, n: "x", b, ad, st: "", sh: "" })), "https://x");
  assert.match(news, /　三麗鷗　2 款/, "遮掉之後一樣的合成一行"); assert.match(news, /　角色雜貨　1 款/); assert.doesNotMatch(news, /309|Kamio|Nakajima/);
});

test("LINE 的湊單連結：打開就是那一組的商品（清單上的分組寫的是代號，連結寫廠商名會一款都找不到）", async () => {
  const { mfrLink, runPoolReminders } = await import("./shop.js"), s = setup(), t = UID + "." + (await sign(s.env, UID));
  const list = await (await handleShop(new Request("https://x/shop/catalog?t=" + t), s.env, { waitUntil() {} }, s.deps)).json(), names = (link) => { const mf = new URL(link).searchParams.get("mf"); return list.filter((x) => x.m === mf).map((x) => x.k); };
  assert.deepEqual(names(await mfrLink(s.env, UID, "Kamio")), [K.a]);
  const o = await s.order([{ k: K.a, q: 6 }]); assert.ok(o.ok, o.error); await s.boss(`${o.id} 已付款`); s.sent.length = 0;
  assert.equal((await runPoolReminders(s.env, s.deps, { force: true, only: "Kamio" })).sent, 1);
  const said = s.sent.find((x) => x.to === UID).text; assert.deepEqual(names(said.match(/https:\/\/\S+/)[0]), [K.a], "湊單邀請附的連結");
  const open = (q) => handleShop(new Request("https://x/shop?t=" + t + q), s.env, { waitUntil() {} }, s.deps), old = await open("&mf=Kamio&v=x");
  assert.equal(old.status, 302, "以前發出去的連結帶的是廠商名，打開時換成代號"); const to = old.headers.get("location"); assert.deepEqual([names(to), new URL(to).searchParams.get("t"), new URL(to).searchParams.get("v")], [[K.a], t, "x"]);
  for (const q of ["", "&mf=", "&mf=" + encodeURIComponent(pubGroup("Kamio")), "&mf=" + encodeURIComponent("跳樓大拍賣")]) assert.equal((await open(q)).status, 200, "不會一直轉：" + q);
});

test("送出後馬上關掉畫面：伺服器先登記要做完，訂單不會只寫一半", async () => {
  const s = setup(), t = UID + "." + (await sign(s.env, UID)), jobs = [], hit = async (path, method) => { jobs.length = 0; await worker.fetch(new Request("https://x" + path, method === "POST" ? { method, body: JSON.stringify({ t, id: "ZO261220AAAA" }) } : {}), s.env, { waitUntil: (p) => jobs.push(p) }); return jobs.length; };
  assert.ok((await hit("/shop/cancel", "POST")) >= 1); assert.ok((await hit("/daigou/api/order", "POST")) >= 1); assert.equal(await hit("/shop/app?t=" + t, "GET"), 0, "只是看資料的不用");
});
