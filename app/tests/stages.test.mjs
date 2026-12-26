// 一件事裡哪幾站可以同時做
import { test } from "node:test";
import assert from "node:assert/strict";
import { stagesOf, activeOf, beforeOf } from "../js/data/stages.js";
const s = (...m) => m.map((x) => (Array.isArray(x) ? { module: x[0], state: x[1] } : { module: x, state: "todo" }));

test("文案和宣傳圖一起做，做完才發文；一般的站還是一站接一站", () => {
  assert.deepEqual(stagesOf(s("catalog", "copy", "poster", "post", "blast", "cs")), [[0], [1, 2], [3, 4], [5]]);
  assert.deepEqual(stagesOf(s("order", "cs")), [[0], [1]]);
  assert.deepEqual(stagesOf(s("copy", "post", "poster")), [[0], [1], [2]], "沒排在一起的不會硬湊");
  assert.deepEqual(stagesOf([]), []);
});
test("三站要兩兩都不用等才會放在一起", () => {
  assert.deepEqual(stagesOf(s("catalog", "patrol", "copy")), [[0, 1], [2]], "型錄和文案有先後，不能一起");
  assert.deepEqual(stagesOf(s("copy", "poster", "patrol")), [[0, 1, 2]]);
});
test("輪到哪幾站：同一段裡還沒做完的全部輪到；前一段沒做完就輪不到後面", () => {
  assert.deepEqual(activeOf(s(["copy", "done"], ["poster", "run"], "post")), [1]);
  assert.deepEqual(activeOf(s("copy", "poster", "post")), [0, 1]);
  assert.deepEqual(activeOf(s(["copy", "done"], ["poster", "done"], "post")), [2]);
  assert.deepEqual(activeOf(s(["copy", "done"])), []);
  assert.deepEqual(beforeOf(s("copy", "poster", "post"), 2), [0, 1]);
  assert.deepEqual(beforeOf(s("copy", "poster", "post"), 1), []);
});
