// 滑動中不重畫：停手才補，只補最後一次
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers.mjs";
const { calmly } = await import("../js/console/view.js");
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

test("沒在滑：馬上畫", () => {
  const c = calmly(new EventTarget()); let n = 0;
  c.run(() => n++);
  assert.equal(n, 1); assert.equal(c.waiting(), false);
});
test("手還在滑：先不畫，停下來畫最後那一次", async () => {
  const box = new EventTarget(), c = calmly(box, { rest: 40 }), got = [];
  box.dispatchEvent(new Event("scroll"));
  c.run(() => got.push("a")); c.run(() => got.push("b"));
  assert.deepEqual(got, []); assert.equal(c.waiting(), true);
  await nap(90);
  assert.deepEqual(got, ["b"]); assert.equal(c.waiting(), false);
});
test("離開這一頁：不再畫", async () => {
  const box = new EventTarget(), c = calmly(box, { rest: 30 }); let n = 0;
  box.dispatchEvent(new Event("scroll")); c.run(() => n++); c.stop();
  await nap(70);
  assert.equal(n, 0);
});
