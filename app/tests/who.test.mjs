// 三種登入、通知（手機這一半，不碰畫面、不連伺服器的部分）：放哪幾顆按鈕、說哪一句話、什麼時候可以按；兩個帳號合在一起時，這支手機上的東西怎麼合
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as W from "../js/data/who.js";
import * as N from "../js/data/notes.js";
import { follow, wipe, SHOP_PARTS } from "../js/data/bag.js";
import { PREFIX, useOwner } from "../js/core/store.js";
import { listItems } from "../js/data/catalog.js";
import { session, seedSession, resetSession, listOrders } from "../js/data/session.js";
import { favs, toggleFav } from "../js/data/favs.js";
import { wishes } from "../js/data/wish.js";
import { ready, NOW, HOUR, DAY, ROOT, FORBIDDEN, SIMPLIFIED } from "./helpers.mjs";

const ALL = ["line", "google", "apple"], GOO = "G" + "a".repeat(32), LINE = "U" + "b".repeat(32), OTHER = "U" + "c".repeat(32);
const ways = (v) => v.ways.map((w) => w.way), K = (name, who, v = 1) => `${PREFIX}/${name}/v${v}@${who}`;
let box = new Map(), full = null;      // full：存到這樣的東西就說放不下
const had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
before(async () => {
  await ready();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { get length() { return box.size; }, key: (i) => [...box.keys()][i] ?? null, getItem: (k) => box.get(k) ?? null, removeItem: (k) => { box.delete(k); },
    setItem(k, v) { if (full?.test(v)) throw new Error("滿了"); box.set(k, String(v)); } } });
});
after(() => { if (had) Object.defineProperty(globalThis, "localStorage", had); else delete globalThis.localStorage; });
beforeEach(() => { box = new Map(); full = null; });
const phone = (rows) => { box = new Map(rows.map(([k, v]) => [k, JSON.stringify(v)])); }, at = (k) => JSON.parse(box.get(k) || "null");

/* ------------------------------------------------------------------ 登入封面 */

test("三顆按鈕：順序固定 LINE、Apple、Google；只放伺服器說可以的；在別的 app 裡面不放 Google，說清楚去哪裡用", () => {
  assert.deepEqual(ways(W.loginView({ have: ALL })), ["line", "apple", "google"]); assert.deepEqual(ways(W.loginView({ have: ["google", "line"] })), ["line", "google"]);
  assert.deepEqual(ways(W.loginView({ have: ["line"] })), ["line"]); assert.deepEqual(ways(W.loginView({ have: [] })), ["line"], "LINE 一定有"); assert.deepEqual(ways(W.loginView({ have: ["line", "facebook"] })), ["line"], "沒聽過的不放");
  const v = W.loginView({ have: ALL, inside: true, where: "LINE", web: "Safari" }); assert.deepEqual(ways(v), ["line", "apple"]); assert.equal(v.hint, "LINE 裡面不能用 Google 登入，要用的話改用 Safari 打開。");
  assert.equal(W.loginView({ have: ["line", "apple"], inside: true }).hint, "", "本來就沒開 Google：不用提"); assert.equal(W.loginView({ have: ALL }).hint, "");
  assert.deepEqual(v.ways[1], { way: "apple", name: "Apple", label: "使用 Apple 登入", busy: "正在打開 Apple…" });
});

test("封面上的字：先說為什麼又要登入，再說登入完去哪；上次用哪一種寫出來，免得多開一個空的帳號；連不上就只有「再試一次」", () => {
  assert.equal(W.loginView().title, "登入就看得到全部商品和價格"); assert.equal(W.loginView({ say: "登入後直接帶你到那個商品" }).title, "登入後直接帶你到那個商品"); assert.equal(W.loginView({ why: "登入過期了", say: "登入後直接帶你到那個商品" }).title, "登入過期了");
  assert.equal(W.loginView({ have: ["line"], last: "line" }).title, "登入就看得到全部商品和價格"); assert.equal(W.loginView({ have: ["line"], last: "line" }).note, "用你平常的 LINE 就可以，不用另外註冊"); assert.equal(W.loginView({ have: ALL }).note, "", "三顆按鈕自己就看得懂，不用再說一句");
  assert.equal(W.loginView({ have: ALL, last: "google" }).title, "上次是用 Google 登入的"); assert.equal(W.loginView({ have: ALL, last: "google", inside: true }).title, "登入就看得到全部商品和價格", "上次是 Google，這裡用不了：不要叫他用");
  assert.equal(W.loginView({ have: ALL, last: "google", why: "登入過期了，再登入一次" }).title, "登入過期了，再登入一次"); assert.equal(W.loginView({ have: ALL, last: "google", why: "登入過期了，再登入一次" }).note, "上次是用 Google 登入的");
  const off = W.loginView({ have: ALL, offline: "連不到伺服器，請再試一次。" }); assert.deepEqual([off.title, off.note, off.ways, off.retry, off.hint], ["連不上 ZOARÉ", "連不到伺服器，請再試一次。", [], "再試一次", ""]);
  assert.ok(W.loginView({ have: ALL, home: true }).paste); assert.equal(W.loginView({ have: ALL }).paste, "", "不是從主畫面打開的不用貼"); assert.equal(W.loginView({ have: ALL, live: false, home: true }).paste, "");
  assert.match(W.loginView({ have: ALL, live: false }).demo, /示範/); assert.equal(W.loginView({ have: ALL }).demo, "");
  assert.match(W.PASTE.bad("  "), /先把登入碼貼上/); assert.match(W.PASTE.bad("abc"), /這不是登入碼/);
});

test("沒登入成的原因：每一種都有一句看得懂的；要接在現在帳號上的，說「沒有加上」；亂填的也有話說", () => {
  assert.equal(W.whySay("cancel", "google"), "剛剛取消了，再選一個帳號登入"); assert.equal(W.whySay("cancel", "google", true), "沒有加上 Google");
  assert.equal(W.whySay("busy", "apple"), "現在連不上 Apple，等幾分鐘再試"); assert.equal(W.whySay("off", "apple"), "Apple 登入還沒開放，請選別種"); assert.equal(W.whySay("off", "apple", true), "沒有加上 Apple：Apple 登入還沒開放");
  for (const e of ["cancel", "expired", "busy", "off", "lost", "fail", "", "constructor", "__proto__", "toString"]) for (const way of ["line", "google", "apple", "", "什麼"]) for (const join of [false, true]) {
    const t = W.whySay(e, way, join); assert.equal(typeof t, "string"); assert.ok(t.length > 5 && t.length < 50, `${e}/${way}/${join}：${t}`); assert.doesNotMatch(t, /undefined|null|\[|function/); assert.equal(/^沒有加上/.test(t), join);
  }
});

test("上次用哪一種：記得住；不是這三種的不記", () => {
  assert.equal(W.lastWay(), ""); W.keepWay("google"); assert.equal(W.lastWay(), "google"); W.keepWay("facebook"); W.keepWay(""); W.keepWay(undefined); assert.equal(W.lastWay(), "google"); W.keepWay("line"); assert.equal(W.lastWay(), "line");
  assert.deepEqual(W.waysOf(null), ["line"]); assert.deepEqual(W.waysOf({ ways: [] }), ["line"]); assert.deepEqual(W.waysOf({ ways: ["google", "line"] }), ["google", "line"]);
  assert.equal(W.byLine({ ways: ["line", "google"] }), true); assert.equal(W.byLine({ ways: ["google"] }), false, "主要的不是 LINE：我們傳不到"); assert.equal(W.waysText(["google", "line"]), "LINE、Google"); assert.equal(W.waysText(["google", "line"], " 或 "), "LINE 或 Google"); assert.equal(W.waysText(null), "");
});

/* ------------------------------------------------------------------ 登入方式、設定、刪除帳號 */

test("登入方式：主要的那一種拿不掉；別種可以加上、拿掉；這裡用不了、又沒接的不列", () => {
  const rows = (x) => W.waysView(x).rows.map((r) => `${r.way}:${r.act}`);
  assert.deepEqual(rows({ mine: ["line"], have: ALL }), ["line:", "apple:add", "google:add"]); assert.deepEqual(rows({ mine: ["google", "apple"], have: ALL }), ["line:add", "apple:drop", "google:"]);
  assert.deepEqual(rows({ mine: ["line"], have: ALL, inside: true }), ["line:", "apple:add"], "在 LINE 裡面：Google 沒得按"); assert.deepEqual(rows({ mine: ["line", "google"], have: ALL, inside: true }), ["line:", "apple:add", "google:drop"], "已經接上的看得到、拿得掉");
  assert.deepEqual(rows({ mine: ["line", "google"], have: ["line"] }), ["line:", "google:drop"], "後來關掉 Google 登入：已經接上的還是看得到");
  for (const r of W.waysView({ mine: ["line", "google"], have: ALL }).rows) assert.equal(!!r.go, !!r.act);
  assert.match(W.waysView({ mine: ["google"], have: ALL }).note, /加上 LINE/); assert.match(W.waysView({ mine: ["line"], have: ALL }).note, /同一個帳號/);
});

test("設定那幾列：只有 LINE 可以用就不放「登入方式」；沒有通知就不放「通知」；示範版沒有登出", () => {
  const ids = (x) => W.settingsRows(x).map((r) => r.id);
  assert.deepEqual(ids({}), ["line", "privacy", "leave", "gone"]); assert.deepEqual(ids({ live: false, have: ALL }), ["ways", "line", "privacy", "gone"]); assert.deepEqual(ids({ have: ALL, notes: 3, install: true }), ["install", "notes", "ways", "line", "privacy", "leave", "gone"]);
  const row = (x, id) => W.settingsRows(x).find((r) => r.id === id); assert.equal(row({ notes: 3, fresh: 2 }, "notes").text, "2 則還沒看"); assert.equal(row({ notes: 3 }, "notes").text, "看過的也在這裡"); assert.equal(row({ ways: ["line", "google"], have: ["line"] }, "ways").text, "LINE、Google");
  assert.deepEqual([row({}, "gone").text, row({ bye: { at: 1 } }, "gone").text, row({ bye: { at: 1, due: Date.parse("2027-01-09T00:30:00+08:00") } }, "gone").text], ["", "登記了，訂單寄出後刪除", "登記了，1/9 會刪除"]);
  assert.equal(row({ name: "小安" }, "leave").text, "小安"); assert.match(W.leaveSay(["google", "line"]).text, /用 LINE 或 Google 登入/);
});

test("刪除帳號：馬上刪、要等訂單寄出、登記過了，各說各的；會不見的列清楚，沒有會員、沒開商城的不嚇他", () => {
  const plain = W.goneSay({}); assert.deepEqual([plain.yes, plain.no, plain.undo, plain.later, plain.open], ["刪除帳號", "先不要", undefined, undefined, undefined]); assert.equal(plain.gone.length, 1); assert.doesNotMatch(plain.gone.join(), /會員|商城|訂單/);
  const full = W.goneSay({ member: true, mall: true, cut: ["ZO1", "ZD2"] }); assert.match(full.gone.join(), /會員資格.*券/); assert.match(full.gone.join(), /商城/); assert.match(full.gone.join(), /還沒付款的訂單 ZO1、ZD2，會直接取消/); assert.match(full.sure, /再按一次/); assert.match(W.goneSay({}, false).text, /示範/);
  // 付過錢、還沒寄出：先登記，會不見什麼一樣寫清楚
  const wait = W.goneSay({ open: ["ZO1", "ZO2"], cut: ["ZO3"], member: true }); assert.deepEqual([wait.later, wait.yes, wait.open, wait.undo], [true, "登記刪除", ["ZO1", "ZO2"], undefined]); assert.match(wait.text, /還有 2 張訂單沒完成.*寄出兩個星期後/); assert.match(wait.gone.join(), /ZO3/); assert.match(wait.sure, /確定登記/);
  // 登記過了：等的時候沒有東西要按，只能反悔；都寄出了，寫哪一天，也可以現在就刪
  const asked = W.goneSay({ asked: 1, open: ["ZO1"] }); assert.deepEqual([asked.title, asked.yes, asked.undo, asked.no, asked.gone], ["已經登記刪除", undefined, "不刪了", "知道了", undefined]);
  const due = W.goneSay({ asked: 1, due: Date.parse("2027-01-09T00:30:00+08:00"), mall: true }); assert.match(due.text, /訂單都寄出了，1\/9 會自動刪除/); assert.deepEqual([due.yes, due.undo, due.later], ["現在就刪除", "不刪了", undefined]); assert.match(due.gone.join(), /商城/); assert.match(W.goneSay({ asked: 1 }).text, /兩個星期後會自動刪除/);
});

test("合在一起：兩邊是誰寫清楚、沒有名字也通；合好了、本來就是同一個、還在搬，各說各的", () => {
  const v = W.mergeSay({ keep: { way: "line", name: "小安" }, join: { way: "google", name: "" } }); assert.equal(v.text, "Google 帳號的訂單、會員、許願，都會搬到 LINE「小安」。"); assert.match(v.note, /不能分開/);
  assert.equal(W.mergedSay({ ways: ["line", "apple"] }), "接好了，用 LINE 或 Apple 登入都一樣"); assert.match(W.mergedSay({ same: true }), /本來就是/); assert.match(W.mergedSay({ ways: ["line"], late: true }), /還在搬/);
  assert.match(W.lineFirst("google").text, /加上 Google/); assert.match(W.dropSay("apple").text, /另一個新的帳號/);
});

/* ------------------------------------------------------------------ 通知 */

const note = (id, ago, more = {}) => ({ id, at: NOW - ago, t: `第 ${id} 則`, ...more });
test("通知：新的在前面，壞掉的不收；幾則還沒看照伺服器的；這裡看過的不會又跳出來", () => {
  N.clearNotes(); const told = []; N.useNotesRemote({ seen: (at) => told.push(at) });
  N.setNotes([note("a", 3 * HOUR), note("b", HOUR), null, {}, { id: "x" }, { id: "y", at: "壞的", t: "z" }, note("c", 2 * HOUR)], 2); assert.deepEqual(N.listNotes().map((n) => n.id), ["b", "c", "a"]); assert.deepEqual(N.unreadNotes().map((n) => n.id), ["b", "c"], "在別支手機看過的那一則也算看過");
  N.readNotes(); assert.equal(N.unreadNotes().length, 0); assert.deepEqual(told, [NOW - HOUR]); N.readNotes(); assert.equal(told.length, 1, "都看過了就不用再說");
  N.setNotes([note("a", 3 * HOUR), note("b", HOUR), note("c", 2 * HOUR)], 3); assert.equal(N.unreadNotes().length, 0, "伺服器還不知道這裡看過了"); N.setNotes([note("d", 0), note("b", HOUR), note("c", 2 * HOUR)], 3); assert.deepEqual(N.unreadNotes().map((n) => n.id), ["d"]);
  let n = 0; const off = N.notes.subscribe(() => { n++; }); N.setNotes([note("d", 0), note("b", HOUR), note("c", 2 * HOUR)], 1); assert.equal(n, 0, "一樣的東西不用叫畫面重畫"); off?.();
  N.setNotes(Array.from({ length: 80 }, (_, i) => note(`n${i}`, i * HOUR)), 80); assert.equal(N.listNotes().length, 50); N.setNotes(null); assert.equal(N.listNotes().length, 0); N.useNotesRemote(null);
});

test("通知點下去看哪裡：訂單、商品、那一頁；已經不在的不給按；內容只認 https 的網址", () => {
  resetSession(); seedSession(NOW); const [o] = listOrders(), byLine = (line) => listItems({ line })[0].id;
  assert.deepEqual(N.noteTo(note("a", 0, { o: o.id })).params, { id: o.id }); assert.equal(N.noteTo(note("a", 0, { o: "ZO99999999" })), null); assert.equal(N.noteTo(note("a", 0)), null); assert.equal(N.noteTo(note("a", 0, { p: "沒有這個" })), null);
  assert.deepEqual(["jp", "women", "daigou"].map((l) => N.noteTo(note("a", 0, { p: byLine(l) })).route), ["product", "wproduct", "dproduct"]); assert.deepEqual(["wish", "member", "cart", "mall", "亂寫"].map((go) => { const t = N.noteTo(note("a", 0, { go })); return t && (t.tab || t.route); }), ["wish", "member", "cart", "mall", null]);
  const p = N.noteParts("步驟在這裡：https://example.com/a?b=1 看完再跟我們說。http://bad.example javascript:alert(1)"); assert.deepEqual(p.filter((x) => x.u).map((x) => x.u), ["https://example.com/a?b=1"]); assert.equal(p.map((x) => x.u || x.t).join(""), "步驟在這裡：https://example.com/a?b=1 看完再跟我們說。http://bad.example javascript:alert(1)");
  assert.equal(N.noteDay(note("a", 0), NOW), "今天"); assert.match(N.noteDay(note("a", 2 * DAY), NOW), /12.*20/);
});

/* ------------------------------------------------------------------ 兩個帳號合在一起：這支手機上的東西 */

test("合起來：同一樣商品照剛剛在用的那一車；另一車多的加進來；收藏不重複；別人的不動", () => {
  phone([[K("session", GOO, 3), { cart: [{ id: "p1", qty: 9 }, { id: "p2", qty: 1, variant: "紅" }], cartAt: { a: 5 }, pickup: { name: "新的" }, sending: { r1: "x" }, line: "women", orders: [{ id: "ZO2" }], user: { name: "谷哥" } }], [K("favs", GOO), { ids: ["p1", "p3"] }], [K("wishes", GOO), { read: { w1: 1 } }],
    [K("session", LINE, 3), { cart: [{ id: "p1", qty: 6 }, { id: "p2", qty: 2, variant: "藍" }], cartAt: { a: 1, b: 2 }, pickup: { name: "舊的" }, sending: { r2: "y" }, line: "jp", orders: [{ id: "ZO1" }], user: { name: "小安" } }], [K("favs", LINE), { ids: ["p2", "p3"] }], [K("favs", OTHER), { ids: ["p9"] }]]);
  follow(SHOP_PARTS, GOO, LINE); const s = at(K("session", LINE, 3));
  assert.deepEqual(s.cart, [{ id: "p1", qty: 9 }, { id: "p2", qty: 1, variant: "紅" }, { id: "p2", qty: 2, variant: "藍" }]); assert.deepEqual([s.pickup.name, s.line, s.cartAt, s.sending, s.user.name], ["新的", "women", { a: 5, b: 2 }, { r1: "x", r2: "y" }, "小安"]); assert.deepEqual(s.orders.map((o) => o.id), ["ZO1", "ZO2"]);
  assert.deepEqual(at(K("favs", LINE)).ids, ["p2", "p3", "p1"]); assert.deepEqual(at(K("wishes", LINE)).read, { w1: 1 }); assert.deepEqual(at(K("favs", OTHER)).ids, ["p9"]); assert.deepEqual([...box.keys()].filter((k) => k.endsWith(GOO)), []);
  const was = JSON.stringify([...box]); follow(SHOP_PARTS, GOO, LINE); follow(SHOP_PARTS, LINE, LINE); follow(SHOP_PARTS, "", LINE); assert.equal(JSON.stringify([...box]), was, "再做一次不會變");
});

test("兩邊都有商城：不能混在一起，兩份都原樣留著；只有這邊有就整套過去", () => {
  const mall = (who, name) => [[K("seller", who, 2), { store: { name } }], [K("sellerpics", who), { pics: { a: name } }], [K("mallsync", who), { by: name }]];
  phone([...mall(GOO, "新店"), ...mall(LINE, "老店")]); const was = JSON.stringify([...box].sort()); follow(SHOP_PARTS, GOO, LINE); assert.equal(JSON.stringify([...box].sort()), was);
  phone(mall(GOO, "新店")); follow(SHOP_PARTS, GOO, LINE); assert.deepEqual([at(K("seller", LINE, 2)).store.name, at(K("sellerpics", LINE)).pics.a, at(K("mallsync", LINE)).by, at(K("seller", GOO, 2))], ["新店", "新店", "新店", null], "是同一支手機自己的商城，發布的代號照舊");
});

test("手機滿了、放不下：什麼都不動，東西還在原本那一份；刪除帳號只拿掉他自己的", () => {
  phone([[K("favs", GOO), { ids: ["p1"] }], [K("favs", LINE), { ids: ["p2"] }]]); full = /p2.*p1/; const was = JSON.stringify([...box].sort()); follow(SHOP_PARTS, GOO, LINE); assert.equal(JSON.stringify([...box].sort()), was); full = null;
  phone([[K("favs", GOO), { ids: ["p1"] }], [K("notes", GOO), { list: [] }], [K("seller", GOO, 2), {}], [K("favs", LINE), { ids: ["p2"] }], [`${PREFIX}/prefs/v1`, { accent: "honey" }]]); wipe(""); assert.equal(box.size, 5); wipe(GOO); assert.deepEqual([...box.keys()].sort(), [K("favs", LINE), `${PREFIX}/prefs/v1`].sort());
});

/* ------------------------------------------------------------------ 示範版、整份檢查 */

test("示範版：按哪一種就是哪一種；用 Google、Apple 的有示範通知，也會問以前用 LINE 買過嗎；刪除帳號把畫面上寫的都清掉", async () => {
  const S = await import("../js/shop/who.js"); useOwner(""); resetSession(); seedSession(NOW); N.clearNotes();
  assert.deepEqual(S.haveNow(), ["line", "apple", "google"]); assert.deepEqual(S.demoSign("google"), { ask: "old", way: "google" }); assert.deepEqual([W.waysOf(session.get().user), W.lastWay()], [["google"], "google"]); assert.ok(N.unreadNotes().length >= 1);
  assert.equal(S.demoSign("line"), null); assert.equal(N.listNotes().length, 0, "用 LINE 的，通知在 LINE 看"); S.demoSign("apple"); toggleFav(listItems({ line: "jp" })[0].id); wishes.set((s) => ({ ...s, read: { w1: 1 } }));
  S.demoGone(); assert.deepEqual([session.get().cart.length, listOrders().length, favs.get().ids.length, Object.keys(wishes.get().read).length, N.listNotes().length], [0, 0, 0, 0, 0]);
});

test("給客人看的字：沒有成本、簡體；收不到 LINE 的人不會看到「用 LINE 通知你」", () => {
  const say = [W.ASK_OLD, W.PASTE, W.GOING, W.CANT_MERGE, W.DEMO, N.NOTE_SAY, W.privacySay(true), W.privacySay(false), W.goneSay({ member: true, mall: true }), W.goneSay({}, false), W.goneSay({ open: ["ZO1"] }), W.settingsRows({ have: ALL, notes: 1, install: true }), W.loginView({ have: ALL, live: false, inside: true }), W.waysView({ mine: ["google"], have: ALL }), W.leaveSay(["line"]), W.lineFirst("google"), W.dropSay("google"), W.mergeSay({ keep: { way: "line" }, join: { way: "google" } })];
  const files = ["js/data/who.js", "js/data/notes.js", "js/live/who.js", "js/shop/who.js", "js/shop/notes.js"].map((f) => readFileSync(ROOT + f, "utf8"));
  for (const t of [JSON.stringify(say), ...files]) { assert.doesNotMatch(t, FORBIDDEN); assert.doesNotMatch(t, SIMPLIFIED); }
  assert.doesNotMatch(JSON.stringify(say), /undefined|null|！|~|♡/);
  for (const f of readdirSync(ROOT + "js/shop").filter((x) => x.endsWith(".js"))) assert.doesNotMatch(readFileSync(`${ROOT}js/shop/${f}`, "utf8"), /用 LINE (通知|跟你(說|確認))|LINE 會通知/, f);
});
