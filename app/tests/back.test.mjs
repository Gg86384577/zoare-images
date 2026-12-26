// 手機的返回鍵：退一步，不是整個關掉。瀏覽器那邊的格數跟著 app 裡疊了幾層走
import { test } from "node:test";
import assert from "node:assert/strict";
import { backKeeper, levels } from "../js/core/back.js";

const tick = () => new Promise((r) => setImmediate(r));
/** 假的瀏覽器紀錄（跟真的一樣：go() 是等一下才發生，發生了才通知）＋假的 app。locked＝正在換頁，退不了 */
function setup({ state = null, before = 0 } = {}) {
  const app = { depth: 1, first: true, sheets: 0, locked: false, dirty: false }, timers = [], left = { yes: false };
  const list = [...Array.from({ length: before }, () => ({ state: null })), { state }]; let i = list.length - 1, keeper;
  const history = { get state() { return list[i].state; }, pushState(s) { list.length = i + 1; list.push({ state: s }); i++; }, replaceState(s) { list[i].state = s; },
    go(n) { setImmediate(() => { if (i + n < 0) { left.yes = true; return; } i = Math.min(i + n, list.length - 1); keeper.onPop(list[i].state); }); } };
  const want = () => levels(app);
  const step = () => {
    if (app.locked) return false;
    if (app.sheets) app.sheets--; else if (app.depth > 1) { if (app.dirty) app.sheets++; else app.depth--; } else if (!app.first) app.first = true; else return false;
    return true;
  };
  keeper = backKeeper({ history, want, step, later: (fn, ms) => timers.push([ms, fn]) });
  const settle = async () => { for (let n = 0; n < 6; n++) await tick(); };
  return { app, history, left, settle, have: () => list[i].state?.zo, entries: () => list.length, at: () => i, forward: () => history.go(1),
    act: async (fn) => { fn(app); keeper.follow(); await settle(); }, back: async () => { history.go(-1); await settle(); }, hash: async () => { list.length = i + 1; list.push({ state: null }); i++; keeper.onPop(null); await settle(); },
    late: async (ms) => { for (const t of timers.splice(0)) if (!ms || t[0] === ms) t[1](); await settle(); } };
}

test("幾層：第一頁是 0；疊一頁、開一個面板、離開第一個分頁各算一層", () => {
  assert.deepEqual([{ depth: 1, first: true, sheets: 0 }, { depth: 3, first: true, sheets: 0 }, { depth: 1, first: false, sheets: 0 }, { depth: 2, first: false, sheets: 2 }, { depth: 0, first: true, sheets: 0 }].map(levels), [0, 2, 1, 4, 0]);
});

test("按返回：一次退一步——先關面板，再退一頁，再回第一個分頁，最後才離開", async () => {
  const s = setup(); await s.act((a) => { a.first = false; }); await s.act((a) => { a.depth = 2; }); await s.act((a) => { a.depth = 3; }); await s.act((a) => { a.sheets = 1; }); assert.equal(s.have(), 4);
  await s.back(); assert.deepEqual([s.app.sheets, s.app.depth, s.have()], [0, 3, 3]); await s.back(); assert.deepEqual([s.app.depth, s.have()], [2, 2]); await s.back(); assert.deepEqual([s.app.depth, s.app.first, s.have()], [1, false, 1]);
  await s.back(); assert.deepEqual([s.app.first, s.have()], [true, 0]); assert.equal(s.left.yes, false); await s.back(); assert.equal(s.left.yes, true, "都退完了：真的離開");
});

test("按畫面上的「←」、關掉面板：瀏覽器那邊也退掉，之後按返回不會空按一下；一口氣退好幾層也對", async () => {
  const s = setup(); await s.act((a) => { a.depth = 2; }); await s.act((a) => { a.sheets = 1; }); await s.act((a) => { a.sheets = 0; }); assert.equal(s.have(), 1); await s.act((a) => { a.depth = 1; }); assert.equal(s.have(), 0);
  await s.act((a) => { a.depth = 4; a.sheets = 1; }); assert.equal(s.have(), 4); await s.act((a) => { a.depth = 1; a.sheets = 0; }); assert.equal(s.have(), 0); await s.back(); assert.equal(s.left.yes, true);
});

test("關面板的同時打開一頁：加起來一格都沒變，瀏覽器那邊不動", async () => {
  const s = setup(); await s.act((a) => { a.sheets = 1; }); const n = s.entries(); s.app.sheets = 0; s.app.depth = 2; await s.act(() => {}); assert.deepEqual([s.entries(), s.have()], [n, 1]); await s.back(); assert.equal(s.app.depth, 1);
});

test("剛好在換頁的時候按：等一下再退，不會沒反應、也不會多退", async () => {
  const s = setup(); await s.act((a) => { a.depth = 3; }); s.app.locked = true; await s.back(); assert.equal(s.app.depth, 3); s.app.locked = false; await s.late(340); assert.deepEqual([s.app.depth, s.have()], [2, 1]);
  // 一直退不了（那一頁不給退）：格數補回來，下次按還有得退
  s.app.locked = true; await s.back(); await s.late(340); assert.deepEqual([s.app.depth, s.have()], [2, 1]); s.app.locked = false; await s.back(); assert.equal(s.app.depth, 1);
  // 連按兩下：退兩層
  const d = setup(); await d.act((a) => { a.depth = 3; }); d.history.go(-1); d.history.go(-1); await d.settle(); assert.deepEqual([d.app.depth, d.have(), d.left.yes], [1, 0, false]);
});

test("那一頁還沒存、要先問：開了確認的面板，再按一次返回是關掉面板", async () => {
  const s = setup(); await s.act((a) => { a.depth = 2; a.dirty = true; }); await s.back(); assert.deepEqual([s.app.depth, s.app.sheets, s.have()], [2, 1, 2]); await s.back(); assert.deepEqual([s.app.depth, s.app.sheets, s.have()], [2, 0, 1]);
  s.app.dirty = false; await s.back(); assert.equal(s.app.depth, 1);
});

test("重新整理：app 從第一頁開始，瀏覽器那邊留著的格數退掉；按「下一頁」不會跑到已經收掉的那一頁", async () => {
  const s = setup({ state: { zo: 2 }, before: 2 }); await s.act(() => {}); assert.deepEqual([s.app.depth, s.at()], [1, 0]);
  const f = setup(); await f.act((a) => { a.depth = 2; }); await f.act((a) => { a.depth = 1; }); f.forward(); await f.settle(); assert.deepEqual([f.app.depth, f.have()], [1, 0]);
});

test("網址後面換了 #…：不當作按返回；叫瀏覽器退、它沒有回應的，過一下就不等了", async () => {
  const s = setup(); await s.act((a) => { a.depth = 2; }); await s.hash(); assert.deepEqual([s.app.depth, s.have()], [2, 1]); await s.back(); assert.equal(s.app.depth, 2, "退回同一格：還在這一頁"); await s.back(); assert.equal(s.app.depth, 1);
  const q = setup(); await q.act((a) => { a.depth = 2; }); const go = q.history.go; q.history.go = () => {}; await q.act((a) => { a.depth = 1; }); q.history.go = go; await q.act((a) => { a.depth = 3; }); assert.equal(q.have(), 1, "還在等"); await q.late(1200); await q.act(() => {}); assert.equal(q.have(), 2);
});
