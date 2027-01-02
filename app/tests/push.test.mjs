// 手機通知在手機上的那一半：現在是哪一種樣子、收到一定會跳、點了去對的地方
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { stateOf, pushSay } from "../js/core/push.js";
import { placeOf } from "../js/core/place.js";
import { parseStart } from "../js/data/startlink.js";
import { settingsRows } from "../js/data/who.js";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", DROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
test("現在是哪一種樣子：iPhone 要先裝到手機；關掉的、沒有的都說得出來", () => {
  const s = (ua, more = {}, x = {}) => stateOf({ live: true, here: placeOf({ ua, ...more }), can: true, allow: "default", on: false, ...x });
  assert.equal(s(IOS, {}, { can: false }), "home"); assert.equal(s(IOS, { home: true }), "off"); assert.equal(s(IOS, { home: true }, { can: false }), "none");
  assert.equal(s(DROID), "off"); assert.equal(s(DROID, {}, { allow: "granted", on: true }), "on"); assert.equal(s(DROID, {}, { allow: "granted" }), "off"); assert.equal(s(DROID, {}, { allow: "denied", on: true }), "blocked");
  assert.equal(s(DROID, {}, { live: false }), "none"); assert.equal(s(DROID, { packed: true }), "none"); assert.equal(s(DROID, { framed: true }), "none");
  for (const x of ["on", "off", "home", "blocked"]) assert.ok(pushSay(x).length > 4); assert.equal(pushSay("none"), "");
  assert.ok(settingsRows({ push: "開著" }).some((r) => r.id === "push")); assert.ok(!settingsRows({}).some((r) => r.id === "push"));
});
function worker(scope, open = []) {
  const on = {}, shown = [], went = [], told = [];
  const clients = { matchAll: async () => open.map((url) => ({ url, focus: async () => {}, postMessage: (m) => told.push(m) })), openWindow: async (u) => went.push(u), claim() {} };
  const self = { addEventListener: (k, f) => { on[k] = f; }, registration: { scope, showNotification: async (t, o) => shown.push([t, o]) }, clients, skipWaiting() {} };
  vm.runInNewContext(fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8"), { self, URL, fetch, Response });
  const fire = async (k, e) => { const jobs = []; on[k]({ ...e, waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); };
  return { shown, went, told, push: (x) => fire("push", { data: x === undefined ? null : { json: () => JSON.parse(x) } }), tap: (u) => fire("notificationclick", { notification: { close() {}, data: { u } } }) };
}
test("收到就跳出來，看不懂的也要跳一則；圖示是自己那一個 app 的", async () => {
  const w = worker("https://x/desk/");
  await w.push(JSON.stringify({ t: "✅ 做好了", x: "第一名", u: "/desk/" })); assert.equal(w.shown[0][0], "✅ 做好了"); assert.equal(w.shown[0][1].body, "第一名"); assert.match(w.shown[0][1].icon, /icon-desk-192/);
  await w.push("壞掉"); await w.push(undefined); assert.equal(w.shown.length, 3); assert.match(w.shown[2][0], /QBI bot/);
  const s = worker("https://x/app/"); await s.push("{}"); assert.match(s.shown[0][0], /ZOARÉ/); for (const i of ["icon-desk-192.png", "icon-shop-192.png"]) assert.ok(fs.existsSync(new URL("../media/" + i, import.meta.url)));
});
test("點了：開著的拉到前面、帶到那裡；沒開就打開；別的網站的網址不會去；VIP 的店不算", async () => {
  const a = worker("https://x/app/"); await a.tap("/app/?go=me"); assert.deepEqual(a.went, ["https://x/app/?go=me"]); await a.tap("https://evil.com/"); assert.equal(a.went[1], "https://x/app/");
  const b = worker("https://x/app/", ["https://x/app/"]); await b.tap("/app/?p=w1"); assert.equal(b.went.length, 0); assert.equal(b.told[0].go, "?p=w1");
  const c = worker("https://x/app/", ["https://x/app/?m=abc"]); await c.tap("/app/"); assert.equal(c.went.length, 1);
  assert.deepEqual(parseStart("?go=me"), { go: "me" });
});
