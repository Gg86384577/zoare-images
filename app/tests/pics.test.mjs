// 交代的時候附的圖片：跟著那一件事走，改時間不會掉；沒有派出事情的會說一聲
import test from "node:test";
import assert from "node:assert/strict";
const { talk, picsLost, adjustPlan, msgs } = await import("../js/console/chat.js");
const { getTask } = await import("../js/data/console.js");
const { planForBots } = await import("../js/data/work.js");
const A = { id: "a".repeat(32), src: "/bot/pic/a" }, B = { id: "b".repeat(32), src: "/bot/pic/b" };

test("圖片跟著這件事派出去，改了時間也還在", () => {
  const r = talk("照這張圖寫一篇新品文案", null, [A, B]), t = r.got.task;
  assert.equal(picsLost(r), ""); assert.deepEqual(r.out[0].pics, [A, B]); assert.deepEqual(getTask(t.id).pics, [A.id, B.id]);
  const m = msgs().find((x) => x.taskId === t.id);
  adjustPlan(m, { level: getTask(t.id).priority.level, time: { day: 1, at: "09:00" }, off: new Set(), swap: {} });
  const id = msgs().find((x) => x.id === m.id).taskId; assert.notEqual(id, t.id); assert.deepEqual(getTask(id).pics, [A.id, B.id]);
});
test("沒有圖片的照舊；用不到圖片的說一聲", () => {
  const r = talk("寫一篇貓咪杯的文案"); assert.equal(picsLost(r), ""); assert.ok(!("pics" in r.out[0])); assert.ok(!("pics" in getTask(r.got.task.id)));
  assert.match(picsLost(talk("以後發文都先問我", null, [A])), /沒有用到/);
  assert.match(picsLost(talk("每天早上 9 點給我昨天的報表", null, [A])), /固定排程/);
  for (const j of planForBots().jobs) if (j.pics) assert.ok(j.pics.every((x) => typeof x === "string"));
});
