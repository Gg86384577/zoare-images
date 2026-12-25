// 數一數：短時間內做了幾次
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { tally, tallyReset } from "./app-tally.js";

const T0 = 1e12;
beforeEach(() => tallyReset());

test("到上限就擋；擋掉的不算次數；時間到了重新算；各算各的", () => {
  const ok = [1, 2, 3, 4].map((i) => tally("a", 3, 1000, T0 + i)); assert.deepEqual(ok, [true, true, true, false]);
  assert.equal(tally("b", 3, 1000, T0 + 5), true); assert.equal(tally("a", 3, 1000, T0 + 1000), false, "從第一次算起，還沒滿一秒"); assert.equal(tally("a", 3, 1000, T0 + 1001), true); assert.equal(tally("a", 3, 1000, T0 + 1002), true);
  assert.equal(tally("c", 0, 1000, T0), false);
});

test("人很多的時候：記不下的從最久沒用的丟，還在擋的那一個不會被擠掉", () => {
  for (let i = 0; i < 3; i++) tally("busy", 3, 1e6, T0);
  for (let i = 0; i < 3000; i++) tally("x" + i, 1, 1e6, T0 + 1);
  assert.equal(tally("busy", 3, 1e6, T0 + 2), false);
  for (let i = 0; i < 9000; i++) tally("y" + i, 1, 10, T0 + 3 + i);
  assert.equal(tally("y8999", 1, 10, T0 + 9002), false, "剛記的都還在");
});
