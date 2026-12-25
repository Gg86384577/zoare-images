// 搬家：從 LINE、瀏覽器搬到主畫面的 app，或換手機。只搬這個人的、只放進還空著的地方、放不下就全部退回去
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { pack, unpack, SHOP_PARTS, DESK_PARTS } from "../js/data/bag.js";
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
});

test("誰該打包、誰該拿：iPhone 給主畫面的 app 拿；安卓從 LINE 換過來就拿；剛換過來的不會用空的蓋掉", () => {
  const ios = { os: "ios" }, droid = { os: "android" }, pc = { os: "pc" };
  // 拿：[哪裡, 記號, 剛從 LINE 換過來, 要不要拿]
  for (const [p, mark, fresh, want] of [[ios, undefined, true, false], [{ ...ios, home: true }, undefined, false, true], [{ ...ios, home: true }, { at: NOW - DAY }, false, true], [{ ...ios, home: true }, { at: NOW - 4 * DAY }, false, false], [{ ...ios, home: true }, { at: NOW - DAY, got: NOW }, false, false],
    [droid, undefined, true, true], [droid, undefined, false, false], [{ ...droid, home: true }, undefined, false, false], [pc, undefined, true, true]]) assert.equal(!!shouldTake(p, mark, fresh, NOW), want, JSON.stringify([p, mark, fresh]));
  for (const [p, mark, want] of [[{ ...ios, inside: true }, undefined, true], [ios, undefined, true], [ios, { moved: NOW - DAY }, false], [ios, { moved: NOW - 4 * DAY }, true], [{ ...ios, inside: true }, { moved: NOW - DAY }, true], [{ ...ios, home: true }, undefined, false],
    [{ ...droid, inside: true }, undefined, true], [droid, undefined, false], [pc, undefined, false], [{ ...ios, framed: true }, undefined, false]]) assert.equal(!!shouldPack({ inside: false, home: false, framed: false, ...p }, mark, NOW), want, JSON.stringify([p, mark]));
});

test("說給人聽的：一樣就不說「都」；顏色這種小事不提；沒有就不說話", () => {
  assert.equal(movedText(["session"]), "購物車搬過來了"); assert.equal(movedText(["session", "favs", "seller", "prefs", "wishes"]), "購物車、收藏、我的商城都搬過來了"); assert.equal(movedText(["desk"]), "交代過的事搬過來了"); assert.equal(movedText(["prefs"]), ""); assert.equal(movedText([]), "");
  assert.doesNotMatch(movedText(["session", "favs", "seller", "desk"]), FORBIDDEN);
});
