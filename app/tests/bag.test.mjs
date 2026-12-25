// 搬家：從 LINE、瀏覽器搬到主畫面的 app，或換手機。只搬這個人的、只放進還空著的地方、放不下就全部退回去
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pack as wrap, unpack, holds, inside, SHOP_PARTS, DESK_PARTS } from "../js/data/bag.js";
import { PREFIX } from "../js/core/store.js";
import { shouldTake, shouldPack, movedText } from "../js/live/bag.js";
import { ready, FORBIDDEN } from "./helpers.mjs";

const ME = "U" + "a".repeat(32), YOU = "U" + "b".repeat(32), NOW = Date.UTC(2026, 11, 25), DAY = 864e5;
let box = new Map(), room = Infinity;
const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
before(async () => {
  await ready();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { get length() { return box.size; }, key: (i) => [...box.keys()][i] ?? null, getItem: (k) => box.get(k) ?? null, removeItem: (k) => { box.delete(k); },
    setItem(k, v) { let n = String(v).length; for (const [x, y] of box) if (x !== k) n += y.length; if (n > room) throw Object.assign(new Error("滿了"), { name: "QuotaExceededError" }); box.set(k, String(v)); } } });
});
after(() => { if (had) Object.defineProperty(globalThis, "localStorage", had); else delete globalThis.localStorage; });
const K = (name, who, v = 1) => `${PREFIX}/${name}/v${v}${who ? `@${who}` : ""}`;
const phone = (rows, size = Infinity) => { box = new Map(rows.map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])); room = size; };
const at = (k) => JSON.parse(box.get(k) || "null");
/** 打包出來的那一串字（沒有值得搬的是空字串） */
const pack = (...x) => wrap(...x)?.text || "";
const SHOP = (who = ME) => [
  [K("session", who), { cart: [{ id: "p1", qty: 6 }], pickup: { name: "小明" }, sending: { id: "s1" }, line: "jp", orders: [{ id: "ZO1" }], user: { tier: "vip" } }], [K("favs", who), { ids: ["p1", "p2"] }], [K("wishes", who), { read: { w1: 1 } }],
  [K("seller", who), { store: { name: "小美選物" }, listings: [{ id: "L1" }] }], [K("sellerpics", who), { pics: { a: "x".repeat(400) } }], [K("mallsync", who), { by: "OLDBY", at: 5 }], [K("prefs"), { accent: "honey", console: "x" }],
];

test("打包：只有這個人的；別人的、還沒登入時的、名單外的都不帶；沒有值得搬的就是空的", () => {
  phone([...SHOP(), ...SHOP(YOU), [K("session"), { cart: [{ id: "guest" }] }], ["zo_t", "secret"], [K("ranks", ME), { a: 1 }], ["other/app", "1"], [K("favs", ME, 9), "壞掉的"]]);
  const text = pack(SHOP_PARTS, ME, NOW), bag = JSON.parse(text);
  assert.equal(bag.v, 1); assert.equal(bag.at, NOW); assert.deepEqual(Object.keys(bag.box).sort(), SHOP().map(([k]) => k).sort()); assert.doesNotMatch(text, new RegExp(`${YOU}|secret|guest`));
  phone([[K("session", ME), { cart: [], pickup: { name: "小明" } }], [K("favs", ME), { ids: [] }], [K("seller", ME), { store: { name: "" } }], [K("sellerpics", ME), { pics: {} }]]);
  assert.equal(pack(SHOP_PARTS, ME), "", "購物車空的、沒開店：不用搬"); phone([]); assert.equal(pack(SHOP_PARTS, ME), "");
  phone([[K("constructor", ME), { a: 1 }], [K("__proto__", ME), { a: 1 }]]); assert.equal(pack(SHOP_PARTS, ME), "", "奇怪的名字不會被當成名單上的");
});

test("放進來：空的地方才放；會員、訂單以伺服器的為準；商城的代號重新取，舊的那份才分得出來", () => {
  phone(SHOP()); const bag = JSON.parse(pack(SHOP_PARTS, ME, NOW));
  phone([[K("session", ME), { cart: [], orders: [{ id: "ZO9" }], user: { tier: "none" }, seen: 1 }]]);
  assert.deepEqual(unpack(bag, SHOP_PARTS, ME).sort(), ["favs", "prefs", "seller", "session", "wishes"]);
  const s = at(K("session", ME)); assert.deepEqual(s.cart, [{ id: "p1", qty: 6 }]); assert.deepEqual(s.sending, { id: "s1" }, "送出去還不知道成立了沒的單要跟著走，不然會重複下單"); assert.deepEqual(s.orders, [{ id: "ZO9" }]); assert.deepEqual(s.user, { tier: "none" }); assert.equal(s.seen, 1);
  assert.equal(at(K("seller", ME)).store.name, "小美選物"); assert.ok(at(K("sellerpics", ME)).pics.a); assert.deepEqual(at(K("mallsync", ME)), { by: "", at: 5 }); assert.deepEqual(at(K("prefs")), { accent: "honey" }, "只帶商城的顏色");
  // 再放一次：都有東西了，什麼都不動
  const was = JSON.stringify([...box]); assert.deepEqual(unpack(bag, SHOP_PARTS, ME), []); assert.equal(JSON.stringify([...box]), was);
});

test("這裡已經有東西的不動：購物車留這裡的，商城有了就連照片、代號都不碰", () => {
  phone(SHOP()); const bag = JSON.parse(pack(SHOP_PARTS, ME, NOW));
  phone([[K("session", ME), { cart: [{ id: "mine", qty: 1 }] }], [K("seller", ME), { store: { name: "新的店" } }], [K("mallsync", ME), { by: "NEWBY" }]]);
  assert.deepEqual(unpack(bag, SHOP_PARTS, ME).sort(), ["favs", "prefs", "wishes"]);
  assert.equal(at(K("session", ME)).cart[0].id, "mine"); assert.equal(at(K("seller", ME)).store.name, "新的店"); assert.equal(at(K("mallsync", ME)).by, "NEWBY"); assert.equal(at(K("sellerpics", ME)), null);
});

test("別人的包、壞掉的包、版本不對的：一樣都不放", () => {
  phone(SHOP(YOU)); const yours = JSON.parse(pack(SHOP_PARTS, YOU, NOW)); phone([]);
  assert.deepEqual(unpack(yours, SHOP_PARTS, ME).filter((n) => n !== "prefs"), [], "只有不分人的顏色"); assert.equal([...box.keys()].some((k) => k.includes("@")), false);
  for (const bad of [null, {}, { v: 2, box: {} }, { v: 1 }, { v: 1, box: "x" }, { v: 1, box: { [K("session", ME)]: "x", [K("favs", ME)]: [1], zo_t: { a: 1 }, [K("seller", ME)]: null } }]) { phone([]); assert.deepEqual(unpack(bad, SHOP_PARTS, ME), [], JSON.stringify(bad)); assert.equal(box.size, 0); }
});

test("這支手機放不下：全部退回去，不會只搬一半；錯誤丟出去，伺服器那一份就不會被刪", () => {
  phone(SHOP()); const bag = JSON.parse(pack(SHOP_PARTS, ME, NOW)), mine = [[K("session", ME), { cart: [], keep: 1 }], [K("prefs"), { accent: "" }]];
  phone(mine, 420); const was = [...box];
  assert.throws(() => unpack(bag, SHOP_PARTS, ME), { name: "QuotaExceededError" }); assert.deepEqual([...box], was);
});

test("調度台：交代過的事、規矩、記憶是一整套；這裡已經有就整套不動", () => {
  const all = [[K("desk"), { tasks: [{ id: "t1" }], skills: [], recurring: [] }], [K("memory"), { notes: [1] }], [K("crew"), { chief: { name: "小幫手" } }], [K("usage"), { log: [] }], [K("voice"), { key: "k" }], [K("give-chat"), { rows: [] }], [K("prefs"), { console: "iris", accent: "x" }]];
  phone([...all, [K("office"), { data: { orders: [1] } }]]); const text = pack(DESK_PARTS, ""), bag = JSON.parse(text);
  assert.equal(K("office") in bag.box, false, "後台的訂單不打包，那邊自己跟伺服器拿");
  phone([]); assert.deepEqual(unpack(bag, DESK_PARTS, "").sort(), ["desk", "prefs"]); assert.equal(at(K("crew")).chief.name, "小幫手"); assert.deepEqual(at(K("prefs")), { console: "iris" });
  phone([[K("desk"), { tasks: [{ id: "x" }] }], [K("crew"), { chief: { name: "原本的" } }]]); assert.deepEqual(unpack(bag, DESK_PARTS, ""), ["prefs"]); assert.equal(at(K("crew")).chief.name, "原本的"); assert.equal(at(K("memory")), null);
  // 還沒交代過事情，只寫過記憶、只取過 bot 的名字：也是他做的，要搬、也不能被蓋掉
  const named = [K("crew"), { chief: { name: "小幫手" } }], wrote = [K("memory"), { projects: [], notes: [{ id: "n1" }] }], blank = [K("desk"), { tasks: [], skills: [], recurring: [], seeded: true }];
  for (const only of [named, wrote]) { phone([blank, only]); const b = JSON.parse(pack(DESK_PARTS, "")); phone([blank]); assert.deepEqual(unpack(b, DESK_PARTS, ""), ["desk"]); assert.deepEqual(at(only[0]), only[1]); phone([blank, only]); assert.deepEqual(unpack(bag, DESK_PARTS, ""), ["prefs"]); assert.deepEqual(at(only[0]), only[1]); }
  phone([blank, [K("memory"), { projects: [], notes: [] }], [K("usage"), { log: [1] }]]); assert.equal(pack(DESK_PARTS, ""), "", "什麼都還沒做：不用搬");
});

test("誰該打包、誰該拿：iPhone 的主畫面 app 每次打開都看；安卓從 LINE 換過來三天內沒拿到就再看；剛換過來的不會用空的蓋掉", () => {
  const ios = { os: "ios" }, droid = { os: "android" }, pc = { os: "pc" };
  // 拿：[哪裡, 記號, 要不要拿]
  for (const [p, mark, want] of [[ios, undefined, false], [ios, { moved: NOW }, false], [{ ...ios, home: true }, undefined, true], [{ ...ios, home: true }, { got: NOW - 9 * DAY }, true],
    [droid, undefined, false], [droid, { moved: NOW - DAY }, true], [droid, { moved: NOW - 4 * DAY }, false], [droid, { moved: 0, got: NOW }, false], [{ ...droid, home: true }, { moved: NOW - DAY }, true], [pc, { moved: NOW }, true]]) assert.equal(!!shouldTake(p, mark, NOW), want, JSON.stringify([p, mark]));
  for (const [p, mark, want] of [[{ ...ios, inside: true }, undefined, true], [ios, undefined, true], [ios, { moved: NOW - DAY }, false], [ios, { moved: NOW - 4 * DAY }, true], [{ ...ios, inside: true }, { moved: NOW - DAY }, true], [{ ...ios, home: true }, undefined, false],
    [{ ...droid, inside: true }, undefined, true], [droid, undefined, false], [pc, undefined, false], [{ ...ios, framed: true }, undefined, false]]) assert.equal(!!shouldPack({ inside: false, home: false, framed: false, ...p }, mark, NOW), want, JSON.stringify([p, mark]));
});

test("最要緊的那一份有沒有在裡面：我的商城、交代過的事算；只有購物車、收藏、顏色不算", () => {
  phone(SHOP()); assert.equal(wrap(SHOP_PARTS, ME).main, true); phone([[K("session", ME), { cart: [{ id: "p1", qty: 1 }] }], [K("prefs"), { accent: "honey" }]]); assert.equal(wrap(SHOP_PARTS, ME).main, false);
  phone([[K("desk"), { tasks: [{ id: "t" }] }]]); assert.equal(wrap(DESK_PARTS, "").main, true); phone([[K("prefs"), { console: "iris" }]]); assert.equal(wrap(DESK_PARTS, "").main, false); phone([]); assert.equal(wrap(DESK_PARTS, ""), null);
});

test("問得到裡面有什麼：沒開店的就說沒有；購物車長什麼樣子也看得到（那邊已經知道的訂單不用再扣一次）", () => {
  phone([[K("session", ME), { cart: [{ id: "p1", qty: 1 }], orders: [{ id: "ZO7" }] }], [K("seller", ME), { store: { name: "" } }]]); const bag = JSON.parse(pack(SHOP_PARTS, ME, NOW));
  assert.equal(holds(bag, SHOP_PARTS, ME, "session"), true); assert.equal(holds(bag, SHOP_PARTS, ME, "seller"), false); assert.equal(holds(bag, SHOP_PARTS, YOU, "session"), false); assert.equal(inside(bag, SHOP_PARTS, ME, "session").orders[0].id, "ZO7"); assert.equal(inside(bag, SHOP_PARTS, YOU, "session"), null); assert.equal(inside(null, SHOP_PARTS, ME, "session"), null);
});

test("搬回來：這裡有舊的商城，他說要換掉就整套換——舊照片也拿掉；購物車這些還是只放進空的地方；放不下就全部退回去", () => {
  phone([[K("seller", ME), { store: { name: "新手機的店" } }], [K("mallsync", ME), { by: "NEWBY", at: 9 }], [K("session", ME), { cart: [{ id: "new", qty: 1 }] }]]); const bag = JSON.parse(pack(SHOP_PARTS, ME, NOW));
  const old = [[K("seller", ME), { store: { name: "舊手機的店" } }], [K("sellerpics", ME), { pics: { a: "x".repeat(300) } }], [K("mallsync", ME), { by: "OLDBY", at: 1 }], [K("session", ME), { cart: [{ id: "old", qty: 2 }] }]];
  phone(old); assert.deepEqual(unpack(bag, SHOP_PARTS, ME), [], "沒說要換掉就不動");
  assert.deepEqual(unpack(bag, SHOP_PARTS, ME, ["seller"]), ["seller"]); assert.equal(at(K("seller", ME)).store.name, "新手機的店"); assert.equal(box.has(K("sellerpics", ME)), false, "那一份沒有照片：舊的也要拿掉，不然會配到別家的"); assert.deepEqual(at(K("mallsync", ME)), { by: "", at: 9 }); assert.equal(at(K("session", ME)).cart[0].id, "old");
  phone([[K("seller", ME), { store: { name: "大的店" }, listings: ["x".repeat(500)] }]]); const big = JSON.parse(pack(SHOP_PARTS, ME, NOW)); phone(old, 460); const was = JSON.stringify([...box].sort());
  assert.throws(() => unpack(big, SHOP_PARTS, ME, ["seller"]), { name: "QuotaExceededError" }); assert.equal(JSON.stringify([...box].sort()), was);
});

test("說給人聽的：一樣就不說「都」；顏色這種小事不提；沒有就不說話", () => {
  assert.equal(movedText(["session"]), "購物車搬過來了"); assert.equal(movedText(["session", "favs", "seller", "prefs", "wishes"]), "購物車、收藏、我的商城都搬過來了"); assert.equal(movedText(["desk"]), "交代過的事搬過來了"); assert.equal(movedText(["prefs"]), ""); assert.equal(movedText([]), "");
  assert.doesNotMatch(movedText(["session", "favs", "seller", "desk"]), FORBIDDEN);
});

/* ------------------------------------------------------------------ 整條走一遍：每一種手機開一個新的程式跑（core/place.js 只看一次） */

const run = promisify(execFile), LIVE_BAG = new URL("../js/live/bag.js", import.meta.url).href, DATA_BAG = new URL("../js/data/bag.js", import.meta.url).href;
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.20.0", CHROME = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
/** 假的瀏覽器＋假的伺服器（server＝{ body, at }）。body 裡用 b（那一包）、out（要看的東西）、asked（跟伺服器說了什麼） */
async function box2({ ua, home = false, kept = {}, server = null, size = 1e9 }, body) {
  const src = `const kept = new Map(Object.entries(${JSON.stringify(kept)}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)])), asked = [], out = {}; let server = ${JSON.stringify(server)}, down = false;
const def = (k, value) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value });
def("navigator", { userAgent: ${JSON.stringify(ua)}, maxTouchPoints: 5, standalone: ${home} }); def("window", { matchMedia: () => ({ matches: false }) }); window.self = window.top = window; def("location", { search: "", pathname: "/app/", hash: "" });
const node = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => "" : k in t ? t[k] : node()), apply: () => node(), set: () => true }); def("document", { documentElement: { dataset: {}, style: { setProperty() {} }, setAttribute() {} }, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, createElement: node, createElementNS: node });
def("localStorage", { get length() { return kept.size; }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, removeItem: (k) => { kept.delete(k); }, setItem: (k, v) => { let n = String(v).length; for (const [x, y] of kept) if (x !== k) n += y.length; if (n > ${size}) throw Object.assign(new Error("滿了"), { name: "QuotaExceededError" }); kept.set(k, String(v)); } });
def("fetch", async (url, o = {}) => { const q = new URL(url, "https://x").searchParams; asked.push([o.method, ...[...q].map(([k, v]) => k + "=" + v)].join(" ")); if (down) throw new TypeError("no");
  if (o.method === "GET") return server && !(Number(q.get("since")) >= server.at) ? new Response(server.body, { headers: { "x-bag-at": String(server.at) } }) : Response.json({ ok: true });
  if (o.method === "DELETE") { if (server && Number(q.get("at")) === server.at) server = null; return Response.json({ ok: true }); }
  server = { body: o.body, at: (server?.at || 1000) + 1 }; return Response.json({ ok: true, at: server.at }); });
const { bagOf } = await import(${JSON.stringify(LIVE_BAG)}), { SHOP_PARTS } = await import(${JSON.stringify(DATA_BAG)}), ME = ${JSON.stringify(ME)};
const b = bagOf({ id: "shop", path: "/shop/bag", header: "x-shop", parts: SHOP_PARTS, key: () => "k", who: () => ME }), state = (n) => JSON.parse(kept.get("${PREFIX}/" + n + "/v1@" + ME) || "null");
${body}
console.log("\\n@@" + JSON.stringify({ ...out, asked, server, mark: JSON.parse(kept.get("zoare-app/home") || "{}")["shop@" + ME] || {} }));`;
  const said = await run(process.execPath, ["--input-type=module", "-e", src]).catch((e) => { throw new Error(String(e.stderr || e).slice(-900)); });
  return JSON.parse(said.stdout.split("\n@@")[1]);
}
const CART = { [K("session", ME)]: { cart: [{ id: "p1", qty: 6 }] } }, STORE = { ...CART, [K("seller", ME)]: { store: { name: "小美選物" } } };
const bagText = (rows) => { phone(Object.entries(rows)); return pack(SHOP_PARTS, ME, 5); };

test("在 LINE 裡打包：有商城的要標出來；同樣的東西十分鐘內不再送；清空了就把之前放的拿掉", async () => {
  const r = await box2({ ua: LINE, kept: STORE }, `out.a = await b.pack(); out.b = await b.pack(); localStorage.setItem("${K("seller", ME)}", '{"store":{"name":"改了名"}}'); out.c = await b.pack(); kept.clear(); localStorage.setItem("zoare-app/home", JSON.stringify({ ["shop@" + ME]: { sent: server.at } })); out.d = await b.pack(); await 0;`);
  assert.deepEqual([r.a, r.b, r.c, r.d], [true, true, true, false]); assert.deepEqual(r.asked, ["POST main=1", "POST main=1 was=1001", "DELETE at=1002"]); assert.equal(r.server, null);
  assert.deepEqual((await box2({ ua: LINE, kept: {} }, "out.a = await b.pack();")).asked, [], "本來就沒有東西：不用吵伺服器");
  const bad = await box2({ ua: LINE, kept: CART }, "down = true; out.err = await b.pack().catch((e) => e.name); down = false; out.ok = await b.pack();"); assert.deepEqual([bad.err, bad.ok, bad.asked], ["TypeError", true, ["POST", "POST"]]);
});

test("iPhone 主畫面的 app：每次打開都看一下，拿到就丟掉那一包；看過的跟伺服器說，不用再給；放不下只說一次、伺服器那一包還在", async () => {
  const server = { body: bagText(STORE), at: 2000 };
  const r = await box2({ ua: IPHONE, home: true, server }, `const f = await b.fetch(); out.has = f.has("seller"); out.got = f.put(); out.cart = state("session").cart; await 0; out.again = await b.fetch();`);
  assert.deepEqual([r.has, r.got.sort(), r.cart, r.again, r.server], [true, ["seller", "session"], [{ id: "p1", qty: 6 }], null, null]); assert.deepEqual(r.asked, ["GET", "DELETE at=2000", "GET since=2000"]);
  const full = await box2({ ua: IPHONE, home: true, server, size: 90 }, `out.err = []; for (let i = 0; i < 2; i++) { try { out.last = (await b.fetch())?.put() || null; } catch (e) { out.err.push(e.name); } }`); assert.deepEqual([full.err, full.last], [["QuotaExceededError"], null]); assert.equal(full.server.at, 2000);
  const net = await box2({ ua: IPHONE, home: true, server }, `down = true; out.a = await b.fetch(); down = false; out.b = (await b.fetch()).put();`); assert.equal(net.a, null, "連不上：不擋著他打開 app"); assert.equal(net.b.length, 2);
  assert.deepEqual((await box2({ ua: IPHONE, server }, "out.a = await b.fetch(true);")).asked, [], "Safari 不拿，留給主畫面的 app");
});

test("從 LINE 換到 iPhone 的 Safari：三天內不拿自己空的、別的去蓋掉；安卓的 Chrome 換過去就拿，那時候連不上，下次打開再拿", async () => {
  const server = { body: bagText(STORE), at: 2000 };
  const s = await box2({ ua: IPHONE, server, kept: CART }, "await b.fetch(true); out.pack = await b.pack();"); assert.equal(s.pack, true, "有一包在等：就是從 LINE 帶過來的"); assert.deepEqual(s.asked, []);
  const c = await box2({ ua: CHROME, server }, `down = true; out.a = await b.fetch(true); down = false; const f = await b.fetch(); out.got = f.put().length; await 0; out.after = await b.fetch(); out.pack = await b.pack();`); assert.deepEqual([c.a, c.got, c.after, c.pack], [null, 2, null, true]); assert.deepEqual(c.asked, ["GET", "GET", "DELETE at=2000"], "拿到之後就不再問了");
  // 這裡都有了、什麼都沒放進來：那一包留著給別支手機，不要刪
  const none = await box2({ ua: CHROME, server, kept: STORE }, "out.got = (await b.fetch(true)).put(); await 0;"); assert.deepEqual(none.got, []); assert.equal(none.server.at, 2000);
});

test("店家自己按的（搬到別支手機）：哪一種手機都打包；安卓平常不用打包", async () => {
  const r = await box2({ ua: CHROME, kept: STORE }, "out.a = await b.pack(); out.b = await b.pack(true); out.c = await b.pack(true);"); assert.deepEqual([r.a, r.b, r.c], [false, true, true]); assert.deepEqual(r.asked, ["POST main=1", "POST main=1 was=1001"]);
  // 自己放上去、另一支手機還沒拿走的：在這裡按「搬過來」不會把自己舊的搬回來
  const own = await box2({ ua: CHROME, kept: STORE }, "await b.pack(true); out.mine = await b.look(); server.at++; out.other = !!(await b.look());"); assert.deepEqual([own.mine, own.other], [null, true]);
});
