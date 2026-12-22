// 調度台：交代一句話 → 自動存技能／分配方案 → 開始做 → 等你同意 → 一站一站往前走
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, DAY } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import { MODULES } from "../js/data/dispatch.js";

const MIN = 60e3;
/** 乾淨的調度台：沒有示範任務，時間固定在 14:00 */
function clean() {
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
}
const stateOf = (id) => K.tree().branches.flatMap((b) => b.tasks).find((t) => t.id === id)?.state;
beforeEach(clean);

test("說「以後都…」會自動存成技能，不用另外按", () => {
  const r = K.give("以後新品的宣傳圖都先給我看過再發");
  assert.equal(r.task, null, "這句只是規則，沒有要做的事");
  assert.equal(r.skills.length, 1);
  assert.equal(r.skill.effect, "ask");
  const saved = K.desk.get().skills;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].on, true);
  assert.equal(saved[0].uses, 0);
  assert.match(K.desk.get().feed[0].text, /學到新技能/);
  const again = K.give("以後新品的宣傳圖都先給我看過再發");
  assert.equal(K.desk.get().skills.length, 1, "同一條規則不會存兩次");
  assert.equal(again.skill.again, true);
});

test("一句話同時有規則和要做的事：技能先存，事情出一份分配方案", () => {
  const r = K.give("以後報價都先給我看。幫我報價給小安，她要 30 個美樂蒂吊飾");
  assert.equal(r.skills.length, 1);
  assert.ok(r.task && r.task.state === "draft");
  assert.ok(r.plan.steps.find((s) => s.module === "quote").gate, "馬上套用剛存的技能");
  assert.ok(r.plan.applied.includes(r.skill.id));
  assert.ok(r.plan.why.some((w) => w.includes("套用技能")));
  assert.equal(K.tree().summary.total, 0, "還沒按確定，不會出現在樹狀圖");
});

test("之後交代的事會自動套用技能，而且記錄用了幾次", () => {
  const { skill } = K.give("以後貼文都先給我看過再發");
  const r = K.give("把這週新品做成貼文發到 IG");
  const post = r.plan.steps.find((s) => s.module === "post");
  assert.equal(post.gate.skill, skill.id);
  K.confirmPlan(r.task.id);
  assert.equal(K.getSkill(skill.id).uses, 1);
  K.toggleSkill(skill.id);
  assert.equal(K.getSkill(skill.id).on, false);
  const kept = K.getSkill(skill.id);
  K.removeSkill(skill.id);
  assert.equal(K.getSkill(skill.id), undefined);
  K.restoreSkill(kept);
  assert.equal(K.getSkill(skill.id).id, skill.id, "刪錯了可以復原");
  K.editSkill(skill.id, { name: "發文前先看" });
  assert.equal(K.getSkill(skill.id).name, "發文前先看");
});

test("按「照這樣做」才開始；不做了就丟掉草稿；新的草稿會換掉舊的", () => {
  const a = K.give("查小安那張訂單到哪了");
  const b = K.give("對一下今天的匯款");
  assert.equal(K.getTask(a.task.id), undefined, "只留最新的草稿");
  K.discard(b.task.id);
  assert.equal(K.desk.get().tasks.length, 0);
  const c = K.give("對一下今天的匯款");
  const done = K.confirmPlan(c.task.id);
  assert.equal(done.task.state, "running", "模組有空就馬上開始");
  assert.equal(K.tree().branches.find((x) => x.id === "given").tasks.length, 1);
  assert.equal(K.confirmPlan(c.task.id), null, "不會重複開始");
});

test("一站一站往前走；要你同意的站會停下來等你", () => {
  const r = K.give("把這週新品的宣傳圖發到 IG");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  assert.deepEqual(K.getTask(id).steps.map((s) => s.state), ["run", "todo", "todo"]);
  K.tick(60 * MIN);
  const t = K.getTask(id);
  assert.deepEqual(t.steps.map((s) => s.state), ["done", "done", "wait"]);
  assert.ok(t.steps[0].out && t.steps[0].end <= t.steps[1].start, "前一站做完才開始下一站");
  assert.equal(stateOf(id), "waiting");
  const box = K.inbox();
  assert.equal(box.length, 1);
  assert.deepEqual([box[0].kind, box[0].step.module, box[0].module.name], ["approve", "post", "發文"]);
  K.tick(3 * HOUR);
  assert.equal(K.getTask(id).steps[2].state, "wait", "你不同意就不會自己發出去");
  K.approve(id, "s3");
  assert.equal(K.getTask(id).steps[2].state, "run");
  K.tick(30 * MIN);
  assert.equal(K.getTask(id).state, "done");
  assert.equal(stateOf(id), "done");
  assert.equal(K.inbox().length, 0);
  assert.equal(K.tree().summary.doneToday, 1);
});

test("退回：前一站照你的意見重做，做好再問你一次", () => {
  const r = K.give("把這週新品的宣傳圖發到 IG");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  K.tick(60 * MIN);
  K.reject(id, "s3", "標題太小");
  let t = K.getTask(id);
  assert.equal(t.steps[1].state, "run", "宣傳圖重做");
  assert.match(t.steps[1].note, /照你的意見重做：標題太小/);
  assert.equal(t.steps[2].state, "todo");
  K.tick(60 * MIN);
  t = K.getTask(id);
  assert.deepEqual(t.steps.map((s) => s.state), ["done", "done", "wait"]);
  assert.match(K.desk.get().feed.map((f) => f.text).join("\n"), /你退回了：.*標題太小/);
});

test("第一站就被退回：停下來等你處理，可以再試一次", () => {
  const r = K.give("湊單滿了，向廠商叫貨");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  const first = K.getTask(id).steps[0];
  if (first.state !== "wait") K.tick(2 * HOUR);
  const w = K.inbox().find((x) => x.task.id === id);
  assert.equal(w.step.gate.hard, true);
  if (K.getTask(id).steps[0].id === w.step.id) {
    K.reject(id, w.step.id, "先不要");
    assert.equal(stateOf(id), "stuck");
    assert.equal(K.inbox()[0].kind, "stuck");
    K.retry(id, w.step.id);
    assert.equal(K.getTask(id).steps[0].state, "wait", "不能反悔的事，再試一次還是會先問你");
  }
});

test("暫停、繼續、取消", () => {
  const r = K.give("對一下今天的匯款");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  K.pause(id);
  assert.equal(stateOf(id), "paused");
  K.tick(2 * HOUR);
  assert.ok(K.getTask(id).steps.every((s) => s.state === "todo"), "暫停的時候不會偷偷做");
  K.resume(id);
  assert.equal(stateOf(id), "running");
  K.cancel(id);
  assert.equal(stateOf(id), undefined, "取消的不會出現在樹狀圖");
  assert.equal(K.inbox().length, 0);
});

test("兩件事搶同一個模組：急又重要的先做，可以手動調整", () => {
  const a = K.give("有空整理一下舊的宣傳文案");
  K.confirmPlan(a.task.id);
  const b = K.give("客人在催了，馬上寫一份道歉文案");
  K.confirmPlan(b.task.id);
  assert.equal(K.getTask(a.task.id).steps[0].state, "run", "已經在做的不會被打斷");
  assert.equal(K.getTask(b.task.id).priority.level, "P1");
  const c = K.give("有空再寫一份下個月的活動文案");
  K.confirmPlan(c.task.id);
  K.tick(K.getTask(a.task.id).steps[0].minutes * MIN + MIN);
  assert.equal(K.getTask(b.task.id).steps[0].state, "run", "模組一有空，先做急又重要的");
  assert.equal(K.getTask(c.task.id).steps[0].state, "todo");
  K.bump(c.task.id, "P1");
  assert.equal(K.getTask(c.task.id).priority.manual, true);
  assert.equal(K.getTask(c.task.id).priority.reason, "你手動調整的");
  const etas = K.plan().eta;
  assert.ok(etas[b.task.id] && etas[c.task.id] && K.getTask(c.task.id).eta === etas[c.task.id], "預計完成時間跟著重排");
});

test("自由調度：關掉模組，那一站會停下來並提醒；改派或打開就繼續", () => {
  K.toggleModule("order");
  assert.equal(K.desk.get().modulesOn.order, false);
  const r = K.give("查小安那張訂單到哪了然後回覆客人");
  assert.ok(r.plan.why.some((w) => /現在關著/.test(w)), "分配方案會先講");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  const step = K.getTask(id).steps.find((s) => s.module === "order");
  K.tick(HOUR);
  assert.equal(K.getTask(id).steps.find((s) => s.id === step.id).state, "todo");
  assert.ok(K.plan().warnings.some((w) => w.taskId === id && w.kind === "stuck" && /關著/.test(w.text)));
  assert.match(K.tree().branches[0].tasks.find((t) => t.id === id).nowText, /關著/);
  K.reassign(id, step.id, "cs");
  assert.equal(K.getTask(id).steps.find((s) => s.id === step.id).module, "cs");
  K.tick(HOUR);
  assert.equal(K.getTask(id).state, "done");
  K.toggleModule("order");
  assert.equal(K.desk.get().modulesOn.order, true);
});

test("改派到會對外或不能反悔的模組，還是會先問你", () => {
  const r = K.give("整理這週的新品清單");
  K.confirmPlan(r.task.id);
  const id = r.task.id, s0 = K.getTask(id).steps[0];
  K.reassign(id, s0.id, "blast");
  const s = K.getTask(id).steps[0];
  assert.equal(s.module, "blast");
  assert.equal(s.gate.hard, true);
  assert.equal(s.state, "wait");
});

test("說「每天…」會變成固定排程，時間到自動開一件新的", () => {
  const r = K.give("每天早上9:15更新匯率報表");
  assert.ok(r.task.recur);
  const out = K.confirmPlan(r.task.id);
  assert.ok(out.recurring && /09:15/.test(out.recurring.cron));
  assert.equal(K.desk.get().tasks.length, 0, "還沒到時間，不會出現任務");
  assert.equal(K.desk.get().recurring.length, 1);
  K.tick(20 * HOUR);                                  // 走到隔天 10:00
  const sched = K.tree().branches.find((b) => b.id === "scheduled").tasks;
  assert.equal(sched.length, 1);
  assert.equal(sched[0].state, "done");
  assert.ok(K.desk.get().recurring[0].next > K.clockNow(), "下一次排到後天");
  K.toggleRecurring(out.recurring.id);
  K.tick(2 * DAY);
  assert.equal(K.desk.get().tasks.filter((t) => t.kind === "scheduled").length, 1, "關掉之後不會再自動開");
  K.removeRecurring(out.recurring.id);
  assert.equal(K.desk.get().recurring.length, 0);
});

test("安靜時段：晚上不對外發送，到早上才繼續", () => {
  K.desk.set({ clock: new Date(2026, 11, 22, 22, 30).getTime() });
  const r = K.give("把新品文案發到 IG");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  K.tick(HOUR);
  assert.deepEqual(K.getTask(id).steps.map((s) => s.state), ["done", "todo"], "文案先寫好，發文等早上");
  assert.match(K.tree().branches[0].tasks[0].nowText, /安靜時段不對外發送/);
  K.tick(10 * HOUR);
  assert.equal(K.getTask(id).steps[1].state, "wait", "早上 9 點後才來問你要不要發");
  K.setSettings({ window: [8, 23] });
  assert.deepEqual(K.desk.get().settings.window, [8, 23]);
});

test("只有時間在走的時候，內容版本（rev）不變；有事情發生才會變", () => {
  const r0 = K.desk.get().rev;
  assert.equal(K.tick(10 * MIN), false);
  assert.equal(K.desk.get().rev, r0);
  assert.equal(K.clockNow(), NOW + 10 * MIN);
  const r = K.give("對一下今天的匯款");
  K.confirmPlan(r.task.id);
  const r1 = K.desk.get().rev;
  assert.ok(r1 > r0);
  assert.equal(K.tick(HOUR), true);
  assert.ok(K.desk.get().rev > r1);
});

test("示範資料：有等你同意的、進行中的、卡住的、完成的，也有固定排程和技能", () => {
  K.resetDesk();
  assert.equal(K.seedDesk(NOW), true);
  assert.equal(K.seedDesk(NOW), false);
  const s = K.desk.get();
  assert.equal(s.skills.length, 6);
  assert.equal(s.recurring.length, 5);
  const tr = K.tree();
  assert.equal(tr.branches.length, 2);
  assert.ok(tr.summary.waiting >= 2 && tr.summary.running >= 2 && tr.summary.stuck === 1 && tr.summary.doneToday >= 1);
  assert.match(tr.dispatcher, /有 \d+ 件事在等你同意/);
  const box = K.inbox();
  assert.equal(box.filter((x) => x.kind === "approve").length, 2);
  assert.equal(box.filter((x) => x.kind === "stuck").length, 1);
  assert.ok(box.some((x) => x.step.gate?.hard), "有一件是不能反悔的（向廠商下單、付款）");
  const load = K.moduleLoad();
  assert.ok(Object.values(load).some((m) => m.running));
  for (const t of tr.branches.flatMap((b) => b.tasks)) {
    assert.ok(t.title && t.nowText && t.steps.length >= 1, t.title);
    assert.ok(!/undefined|NaN/.test(JSON.stringify(t)), t.title);
  }
  // 放著跑一陣子也不會壞
  for (let i = 0; i < 48; i++) K.tick(30 * MIN);
  const later = K.tree();
  assert.ok(later.summary.total >= 1);
  assert.ok(!/undefined|NaN/.test(JSON.stringify(later)));
});
