// 調度台：不跳「確定嗎」，做了之後可以復原。復原要真的回到按之前的樣子
import { test, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, HOUR } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import { memory } from "../js/data/memory.js";
import { office, refresh } from "../js/data/office.js";
import { MODULES } from "../js/data/dispatch.js";
import { startOver, emptyDesk } from "../js/console/boot.js";
import { arrive } from "../js/data/office-demo.js";

// 後台的示範訂單要用到商品資料：從檔案讀，不連網路
const net = globalThis.fetch;
before(() => { globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => JSON.parse(readFileSync(new URL(`../${url}`, import.meta.url), "utf8")) }); });
after(() => { globalThis.fetch = net; });

const ON = Object.fromEntries(MODULES.map((m) => [m.id, true]));
beforeEach(() => { K.resetDesk(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); });
const go = (text) => { const id = K.give(text).task.id; K.confirmPlan(id); return id; };
/** 一件事現在的樣子（不看時間戳記） */
const look = (id) => { const t = K.getTask(id); return [t.state, t.steps.map((x) => [x.module, x.state, !!x.gate, x.note || ""])]; };
/** 調度台除了動態和版本號以外的全部 */
const all = () => { const { rev, feed, clock, ...rest } = K.desk.get(); return JSON.stringify(rest); };

test("取消一件事可以復原：正在做的接著做、等你的還是等你，別的事不受影響", () => {
  const a = go("把這週新品寫文案，發到 IG"), b = go("幫我對一下今天的帳");
  K.tick(HOUR);
  const was = look(a), other = look(b);
  assert.equal(was[0], "waiting", "做到發文，停下來等你");
  const back = K.cancel(a);
  assert.equal(K.getTask(a).state, "cancelled");
  assert.equal(K.inbox().filter((x) => x.task.id === a).length, 0, "等你處理那邊也不見了");
  assert.deepEqual(look(b), other);
  K.undoRules(back);
  assert.deepEqual(look(a), was);
  assert.equal(K.inbox().filter((x) => x.task.id === a).length, 1);
  // 取消之後規矩改了（發文都不用問）：復原的時候照現在的規矩，不會停在不用再問的地方
  const again = K.cancel(a);
  K.setAsk("post", true);
  K.undoRules(again);
  assert.equal(K.getTask(a).steps.some((x) => x.gate && x.state === "wait"), false);
});

test("重設、清空都可以復原：任務、規矩、設定、共用記憶一樣不少", async () => {
  go("把這週新品寫文案，發到 IG");
  K.give("以後退款都要先問我");
  K.setSettings({ go: false });
  memory.set((s) => ({ ...s, projects: [...s.projects, { id: "p1", name: "聖誕節", at: NOW }], notes: [{ id: "n1", project: "all", text: "不賣仿冒品", kind: "learn", by: "you", at: NOW }, ...s.notes] }));
  for (const wipe of [startOver, emptyDesk]) {
    const desk = all(), mind = JSON.stringify(memory.get());
    const back = wipe();
    assert.notEqual(all(), desk, "真的清掉了");
    assert.equal(memory.get().notes.some((n) => n.id === "n1"), wipe === emptyDesk && memory.get().notes.length > 0);
    await back();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(all(), desk, `${wipe.name}：復原之後跟按之前一模一樣`);
    assert.equal(JSON.stringify(memory.get()), mind);
  }
});

test("重設會連後台的示範訂單一起回到一開始；復原也拿得回來", async () => {
  const settled = () => new Promise((r) => setTimeout(r, 30));
  await refresh({ force: true });
  const start = office.get().data.orders.length;
  arrive();                                                 // 有客人下了一張單
  await refresh({ force: true });
  const before = JSON.stringify(office.get().data.orders);
  assert.equal(office.get().data.orders.length, start + 1);
  const back = startOver();
  await settled();
  assert.equal(office.get().data.orders.length, start, "回到一開始：剛剛那張不在了");
  back();
  await settled();
  assert.equal(JSON.stringify(office.get().data.orders), before, "復原：剛剛那張也回來");
});
