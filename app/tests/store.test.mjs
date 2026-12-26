// 存在手機裡的東西：一次換好幾樣（搬家、換人登入）、同一支手機開兩個視窗，都不能互相蓋掉
import { test } from "node:test";
import assert from "node:assert/strict";

const kept = new Map(), full = { yes: false };
const storage = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i] ?? null, getItem: (k) => kept.get(k) ?? null, removeItem: (k) => kept.delete(k),
  setItem(k, v) { if (full.yes) throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); kept.set(k, String(v)); } };
Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
/** 開一個視窗：各自有一份程式、各自收通知，手機裡存的是同一份 */
let count = 0;
async function open() {
  const on = {}, doc = { hidden: false, addEventListener: (type, fn) => { on[type] = fn; } };
  globalThis.window = { addEventListener: (type, fn) => { on[type] = fn; } }; globalThis.document = doc;
  const m = await import(`../js/core/store.js?w=${++count}`); delete globalThis.window; delete globalThis.document;
  /** 別的視窗存了這一個 key：瀏覽器會通知 */
  return { ...m, told: (store) => on.storage({ key: store?.key ?? null }), front: () => { globalThis.document = doc; on.visibilitychange(); delete globalThis.document; } };
}
const CART = { lines: [] }, LOG = { at: 0, owe: false };
const saved = (s) => JSON.parse(kept.get(s.key));

test("一次換好幾樣：全部換好才通知，聽到通知就去存別樣的人，不會拿舊的把剛放好的蓋掉", async () => {
  const w = await open(), shop = w.createStore("one-shop", { name: "" }), log = w.createStore("one-log", LOG), heard = [];
  shop.set({ name: "舊的店" }); log.set({ at: 1 }); shop.subscribe(() => { heard.push(log.get().at); if (!log.get().owe) log.set({ owe: true }); });
  kept.set(shop.key, JSON.stringify({ name: "搬來的店" })); kept.set(log.key, JSON.stringify({ at: 99, owe: false })); w.reread(["one-shop", "one-log"]);
  assert.equal(shop.get().name, "搬來的店"); assert.deepEqual(heard, [99], "通知的時候，另一樣也已經是新的"); assert.deepEqual([log.get(), saved(log)], [{ at: 99, owe: true }, { at: 99, owe: true }]);
});

test("換人登入：兩個人的東西各自一份，通知的時候都換好了，不會存到上一個人那裡", async () => {
  const w = await open(), shop = w.createStore("two-shop", { name: "" }, { mine: true }), log = w.createStore("two-log", LOG, { mine: true });
  w.useOwner("Ua"); shop.set({ name: "甲的店" }); log.set({ at: 5 }); shop.subscribe(() => log.set({ owe: true })); w.useOwner("Ub"); assert.deepEqual([shop.get().name, log.get()], ["", { at: 0, owe: true }]);
  assert.deepEqual(JSON.parse(kept.get("zoare-app/two-log/v1@Ua")), { at: 5, owe: false }, "甲的沒被動到"); w.useOwner("Ua"); assert.equal(shop.get().name, "甲的店");
});

test("兩個視窗：那邊放進購物車，這邊馬上知道，再放一樣，兩樣都在", async () => {
  const [a, b] = [await open(), await open()], ca = a.createStore("cart2", CART), cb = b.createStore("cart2", CART); let told = 0; cb.subscribe(() => told++);
  ca.set({ lines: ["甲"] }); b.told(ca); assert.deepEqual([cb.get().lines, told], [["甲"], 1]); cb.set((s) => ({ lines: [...s.lines, "乙"] })); a.told(cb); assert.deepEqual(ca.get().lines, ["甲", "乙"]); assert.deepEqual(saved(ca).lines, ["甲", "乙"]);
  // 停在背後、收不到通知的：回到前面先對一次；內容一樣就不重畫
  ca.set({ lines: ["丙"] }); assert.deepEqual(cb.get().lines, ["甲", "乙"]); b.front(); assert.deepEqual([cb.get().lines, told], [["丙"], 3]); b.front(); b.told(ca); b.told(null); assert.equal(told, 3);
  kept.set(cb.key, `{ "lines" : ["丙"] }`); b.told(cb); assert.equal(told, 3, "只是存的寫法不一樣"); kept.delete(cb.key); b.told(cb); assert.deepEqual(cb.get().lines, ["丙"], "那邊清掉的：手上的先留著");
});

test("兩個視窗：那邊一次改了好幾樣，這邊也是全部換好才通知", async () => {
  const [a, b] = [await open(), await open()], sa = a.createStore("three-shop", { name: "" }), la = a.createStore("three-log", LOG), sb = b.createStore("three-shop", { name: "" }), lb = b.createStore("three-log", LOG);
  sb.subscribe(() => { if (!lb.get().owe) lb.set({ owe: true }); }); sa.set({ name: "新的店" }); la.set({ at: 42 }); b.told(sa); assert.deepEqual([sb.get().name, lb.get(), saved(lb)], ["新的店", { at: 42, owe: true }, { at: 42, owe: true }]);
});

test("手機滿了、這邊剛改的沒存進去：不會被那邊的換掉；之後存得進去了才照常", async () => {
  const [a, b] = [await open(), await open()], ca = a.createStore("cart5", CART), cb = b.createStore("cart5", CART); ca.set({ lines: ["甲"] }); b.told(ca);
  full.yes = true; cb.set({ lines: ["甲", "剛放的"] }); full.yes = false; ca.set({ lines: ["甲", "乙"] }); b.told(ca); assert.deepEqual(cb.get().lines, ["甲", "剛放的"]); cb.set((s) => s); assert.deepEqual(saved(cb).lines, ["甲", "剛放的"]); ca.set({ lines: [] }); b.told(ca); assert.deepEqual(cb.get().lines, []);
});
