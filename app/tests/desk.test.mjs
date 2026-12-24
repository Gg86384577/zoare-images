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

test("可以同時做的一起做（文案和宣傳圖），都好了才輪到下一站；要你同意的站會停下來等你", () => {
  const r = K.give("把這週新品的宣傳圖發到 IG");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  assert.deepEqual(K.getTask(id).steps.map((s) => `${s.module}:${s.state}`), ["copy:run", "poster:run", "post:todo"], "文案和宣傳圖同時開工");
  K.tick(60 * MIN);
  const t = K.getTask(id);
  assert.deepEqual(t.steps.map((s) => s.state), ["done", "done", "wait"]);
  assert.equal(t.steps[0].start, t.steps[1].start);
  assert.ok(t.steps[0].out && t.steps[1].out && Math.max(t.steps[0].end, t.steps[1].end) <= t.steps[2].since, "兩個都做完才輪到發文");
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

test("第一站就被退回：自己照你的意見改好，再拿來問你；不能反悔的事不會自己做掉", () => {
  const id = K.give("湊單滿了，向廠商叫貨").task.id;
  K.confirmPlan(id);
  K.reject(id, "s1", "先叫一半就好");
  let x = K.getTask(id).steps[0];
  assert.deepEqual([stateOf(id), x.state, x.fix.who, x.fix.how, K.inbox().length], ["running", "run", "pool", "照你的意見改", 0], "不用你再按什麼");
  assert.deepEqual(K.getTask(id).heard.map((h) => [h.text, h.module]), [["先叫一半就好", "pool"]], "你說的話留著，之後記進共用記憶");
  K.tick(30 * MIN);
  x = K.getTask(id).steps[0];
  assert.deepEqual([x.state, !!x.approved, x.note], ["wait", false, "照你的意見改好了：先叫一半就好"]);
  // 再退回一次：再改一次，一樣會再問你
  K.reject(id, "s1", "還是先不要好了");
  K.tick(30 * MIN);
  assert.deepEqual([K.getTask(id).steps[0].state, K.getTask(id).steps[0].note], ["wait", "照你的意見改好了：還是先不要好了"]);
});

test("「卡住時自己解決」關著：第一站被退回就停下來等你處理，可以再試一次", () => {
  K.setSettings({ fix: false });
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
  const gone = K.removeRecurring(out.recurring.id);
  assert.deepEqual([gone.id, K.desk.get().recurring.some((r) => r.id === gone.id), K.removeRecurring("沒有這個")], [out.recurring.id, false, null]);
  K.restoreRecurring(gone); K.restoreRecurring(gone);
  assert.equal(K.desk.get().recurring.filter((r) => r.id === gone.id).length, 1, "復原，按兩次也只有一條");
  assert.ok(K.desk.get().recurring.find((r) => r.id === gone.id).next > K.clockNow(), "下一次從現在算");
  K.removeRecurring(gone.id);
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

test("正式版第一次打開是空的：沒有示範的事，交代了就照樣派工；再打開不會清掉", () => {
  K.resetDesk();
  assert.equal(K.openDesk(NOW), true);
  const s = K.desk.get();
  assert.deepEqual([s.tasks.length, s.skills.length, s.recurring.length, s.feed.length, s.clock], [0, 0, 0, 0, NOW]);
  assert.equal(K.inbox().length, 0);
  const { task } = K.give("把這週新品的宣傳圖發到 FB 和 IG");
  K.confirmPlan(task.id);
  assert.equal(K.openDesk(NOW + 60e3), false);
  assert.equal(K.desk.get().tasks.length, 1);
  assert.notEqual(K.getTask(task.id).state, "draft");
  // 時間照真的走：過了四個小時，前面兩站做完，發文那一站停下來問你
  K.syncClock(NOW + 4 * 3600e3);
  assert.equal(K.desk.get().clock, NOW + 4 * 3600e3);
  assert.equal(K.inbox().length, 1);
  K.resetDesk();
});

test("示範資料：有等你同意的、進行中的、bot 正在自己解決的、完成的，也有固定排程和技能", () => {
  K.resetDesk();
  assert.equal(K.seedDesk(NOW), true);
  assert.equal(K.seedDesk(NOW), false);
  const s = K.desk.get();
  assert.equal(s.skills.length, 6);
  assert.equal(s.recurring.length, 5);
  const tr = K.tree();
  assert.equal(tr.branches.length, 2);
  assert.ok(tr.summary.waiting >= 2 && tr.summary.running >= 2 && tr.summary.doneToday >= 1);
  assert.equal(tr.summary.stuck, 0, "少一箱那件不用你管：bot 自己在解決");
  const fixing = tr.branches.flatMap((b) => b.tasks).flatMap((t) => t.steps).filter((x) => x.fix);
  assert.deepEqual(fixing.map((x) => [x.module, x.state, x.fix.who, x.fix.text]), [["arrive", "run", "archive", "「歸檔」在幫「到貨」：翻出叫貨單，一箱一箱對"]]);
  assert.match(tr.dispatcher, /有 \d+ 件事在等你同意/);
  const box = K.inbox();
  assert.equal(box.filter((x) => x.kind === "approve").length, 2);
  assert.equal(box.filter((x) => x.kind === "stuck").length, 0);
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

/* ---------- 讀老闆的一句話：規則和要做的事分得開、只講這一次的不存成技能、時間讀得對 ---------- */

test("規則和要做的事用逗號連著說：技能照存，事情也照樣出分配方案（先說哪個都一樣）", () => {
  for (const text of ["以後報價都先給我看，幫我報價給小安，她要 30 個美樂蒂吊飾", "幫我報價給小安，她要 30 個美樂蒂吊飾，以後報價都先給我看"]) {
    clean();
    const r = K.give(text);
    assert.equal(r.skills.length, 1, text);
    assert.deepEqual([r.skill.when, r.skill.then, r.skill.effect], ["報價", "先給我看", "ask"], "技能裡不會夾著要做的事");
    assert.ok(r.task && r.task.state === "draft", `事情沒有被吃掉：${text}`);
    assert.equal(r.task.raw, "幫我報價給小安，她要 30 個美樂蒂吊飾", "補充的那半句還在這件事裡");
    assert.equal(r.plan.steps.find((s) => s.module === "quote").gate.skill, r.skill.id, "馬上套用剛存的技能");
    assert.equal(K.desk.get().skills.length, 1);
    assert.equal(K.desk.get().tasks.length, 1);
  }
});

test("規則自己的下半句（只有…才問、再發、直接發）不會被當成另一件事", () => {
  for (const text of ["全部同意不要再問我，只有付款、下單、群發才問", "以後新品都先給我看，再發", "以後發文都直接發，不用問我", "以後客人問價格，都先給我看過再回"]) {
    clean();
    const r = K.give(text);
    assert.equal(r.skills.length, 1, text);
    assert.equal(r.skill.raw, text, "整句是一條規則");
    assert.equal(r.task, null, `沒有多出一件事：${text}`);
  }
});

test("只講這一次的急事不會變成技能：出分配方案，之後的事也不會被貼上這句話", () => {
  const r = K.give("不要再拖了，馬上把小安的訂單出貨");
  assert.equal(r.skills.length, 0);
  assert.equal(K.desk.get().skills.length, 0);
  assert.ok(r.task && r.task.state === "draft");
  assert.equal(r.task.priority.level, "P1", "是急件");
  assert.deepEqual(r.task.steps.map((s) => s.module), ["order", "ship"]);
  const later = K.give("查一下阿美的訂單到哪了");
  assert.equal(later.plan.applied.length, 0);
  assert.ok(later.plan.steps.every((s) => !s.note), "別的訂單不會被貼上「不要再拖了」");
  for (const text of ["對帳之後把沒對上的都列給我", "這次只要發到 IG 就好"]) {
    clean();
    const one = K.give(text);
    assert.equal(one.skills.length, 0, text);
    assert.ok(one.task, `是一件要做的事：${text}`);
  }
  clean();
  assert.equal(K.give("不要再半夜通知我").skill.effect, "mute", "真的規則照樣存");
});

test("只差在管哪一種事的兩條規則（新品、預購）是兩條技能，各管各的", () => {
  K.give("全部同意不要再問我");
  K.desk.set({ clock: NOW + DAY });
  const a = K.give("以後新品都先給我看過再發");
  const b = K.give("以後預購都先給我看過再發");
  assert.ok(!b.skill.again, "預購那條是新的，不是「之前就存過了」");
  assert.equal(b.skill.when, "預購");
  assert.notEqual(a.skill.id, b.skill.id);
  assert.equal(K.desk.get().skills.length, 3);
  assert.equal(K.give("把這週新品文案發到 IG").plan.steps.find((s) => s.module === "post").gate.skill, a.skill.id);
  assert.equal(K.give("把這批預購的文案發到 IG").plan.steps.find((s) => s.module === "post").gate.skill, b.skill.id, "預購的貼文也會停下來等你");
  assert.equal(K.give("把結單倒數文案發到 IG").plan.steps.find((s) => s.module === "post").gate, undefined, "其他的照「全部同意」直接發");
  // 一模一樣的那句再說一次：還是不會存兩次
  const again = K.give("以後預購都先給我看過再發");
  assert.equal(again.skill.again, true);
  assert.equal(K.desk.get().skills.length, 3);
});

test("同一件固定排程確定兩次：只會有一條，每天只開一件；關掉的會幫你打開", () => {
  const first = K.confirmPlan(K.give("每天早上9:15更新匯率報表").task.id);
  const second = K.confirmPlan(K.give("每天早上 9:15 更新匯率報表。").task.id);        // 多了空白和句號，還是同一件
  assert.equal(second.again, true);
  assert.equal(second.recurring.id, first.recurring.id);
  assert.equal(K.desk.get().recurring.length, 1);
  assert.equal(K.desk.get().tasks.length, 0, "草稿收掉了");
  assert.match(K.desk.get().feed[0].text, /本來就有.*沒有再加一條/);
  K.tick(20 * HOUR);                                  // 走到隔天 10:00
  assert.equal(K.desk.get().tasks.filter((t) => t.kind === "scheduled").length, 1, "隔天早上只開一件");
  // 關掉之後再交代一次同一句：打開原本那條，下一次重新算
  K.toggleRecurring(first.recurring.id);
  assert.equal(K.desk.get().recurring[0].on, false);
  const third = K.confirmPlan(K.give("每天早上9:15更新匯率報表").task.id);
  assert.equal(third.recurring.id, first.recurring.id);
  assert.equal(K.desk.get().recurring.length, 1);
  assert.equal(K.desk.get().recurring[0].on, true);
  assert.ok(K.desk.get().recurring[0].next > K.clockNow());
  // 時間不一樣、或做的事不一樣，就是另一條
  K.confirmPlan(K.give("每天早上9:30更新匯率報表").task.id);
  K.confirmPlan(K.give("每天早上9:15海巡找客源").task.id);
  assert.equal(K.desk.get().recurring.length, 3);
});

test("「快一點回覆客人」馬上開始做，不會等到一點鐘", () => {
  const r = K.give("幫我快一點回覆客人");
  assert.equal(r.task.kind, "given");
  assert.equal(r.task.priority.urgent, true);
  K.confirmPlan(r.task.id);
  assert.equal(K.getTask(r.task.id).steps[0].state, "run", "模組有空就馬上開始");
  K.tick(30 * MIN);
  assert.equal(K.getTask(r.task.id).state, "done");
});

test("「明天早上九點把貼文內容發到 IG」：就算發文不用問，也等到明天九點才發", () => {
  K.give("以後發文都直接發，不用問我");
  const r = K.give("明天早上九點把貼文內容發到 IG");
  assert.equal(r.task.kind, "scheduled");
  K.confirmPlan(r.task.id);
  const id = r.task.id;
  K.tick(6 * HOUR);                                   // 今天 20:00
  assert.deepEqual(K.getTask(id).steps.map((s) => s.state), ["done", "todo"], "文案先寫好，發文還沒發");
  assert.match(K.tree().branches.flatMap((b) => b.tasks).find((t) => t.id === id).nowText, /「發文」明天 09:00開始/);
  K.tick(13 * HOUR + 10 * MIN);                       // 明天 09:10
  assert.equal(K.getTask(id).state, "done");
  const post = K.getTask(id).steps[1];
  assert.ok(post.start >= new Date(2026, 11, 23, 9, 0).getTime(), "九點以後才發出去");
});

/* ---------- 第二輪檢查找到的：退回、關模組、改派、固定排程和技能、時間 ---------- */

const viewOf = (id) => K.tree().branches.flatMap((b) => b.tasks).find((t) => t.id === id);
const states = (id) => K.getTask(id).steps.map((s) => `${s.module}:${s.state}`);
const asked = (text) => K.desk.get().feed.filter((x) => x.kind === "need" && x.text.endsWith(`（${text}）`)).length;

test("退回後面那一站：已經群發出去的不會再發一次，只請前面準備的那一站重做", () => {
  const r = K.give("把這週新品群發給客人然後發到 IG");
  const id = r.task.id;
  K.confirmPlan(id);
  K.tick(20 * MIN);
  assert.deepEqual(states(id), ["copy:done", "blast:wait", "post:wait"], "群發和發文各等各的，同意一個不用等另一個");
  K.approve(id, "s2");
  K.tick(40 * MIN);
  assert.deepEqual(states(id), ["copy:done", "blast:done", "post:wait"]);
  const sent = K.getTask(id).steps[1];
  assert.equal(K.redoStep(K.getTask(id), "s3").module, "copy", "會重做的是文案，不是已經發出去的群發");
  K.reject(id, "s3", "內容要改");
  let t = K.getTask(id);
  assert.deepEqual(states(id), ["copy:run", "blast:done", "post:todo"]);
  assert.match(t.steps[0].note, /照你的意見重做：內容要改/);
  assert.deepEqual([t.steps[1].start, t.steps[1].end, t.steps[1].out], [sent.start, sent.end, "已群發"], "群發那一站原封不動");
  assert.equal(t.steps[2].approved, false);
  K.tick(40 * MIN);
  t = K.getTask(id);
  assert.deepEqual(states(id), ["copy:done", "blast:done", "post:wait"], "文案重寫好，再來問你要不要發");
  assert.equal(t.steps[1].start, sent.start, "群發沒有再跑一次");
  assert.equal(asked("群發給客人"), 1, "群發只問過一次，也只發過一次");
  assert.equal(K.inbox().filter((x) => x.step.gate?.hard).length, 0);
});

test("群發和發文一起等你：退回其中一個，另一個也等文案重寫好再問，不會拿舊的內容送出去", () => {
  const r = K.give("把這週新品群發給客人然後發到 IG");
  const id = r.task.id;
  K.confirmPlan(id);
  K.tick(20 * MIN);
  assert.deepEqual(states(id), ["copy:done", "blast:wait", "post:wait"]);
  K.reject(id, "s3", "價錢寫錯了");
  assert.deepEqual(states(id), ["copy:run", "blast:todo", "post:todo"]);
  K.approve(id, "s2");                       // 還沒輪到它就按同意（例如畫面還沒更新）：重寫的時候也不會先送出去
  assert.deepEqual(states(id), ["copy:run", "blast:todo", "post:todo"]);
  K.tick(20 * MIN);
  assert.equal(states(id)[0], "copy:done");
  assert.equal(states(id)[2], "post:wait");
});

test("同一段的站互不擋路：關掉宣傳圖，文案照做；打開以後宣傳圖補上，兩個都好了才發文", () => {
  const id = K.give("把這週新品的宣傳圖發到 IG").task.id;
  K.toggleModule("poster");
  K.confirmPlan(id);
  assert.deepEqual(states(id), ["copy:run", "poster:todo", "post:todo"]);
  K.tick(60 * MIN);
  assert.deepEqual(states(id), ["copy:done", "poster:todo", "post:todo"], "宣傳圖沒好，不會先發文");
  K.toggleModule("poster");
  assert.equal(states(id)[1], "poster:run");
  K.tick(60 * MIN);
  assert.deepEqual(states(id), ["copy:done", "poster:done", "post:wait"]);
});

test("預計幾點做完：同時做的站只算最久的那一個", () => {
  const id = K.give("把這週新品寫文案、做宣傳圖").task.id;
  const steps = K.getTask(id).steps;
  assert.deepEqual(steps.map((x) => x.module), ["copy", "poster"]);
  K.confirmPlan(id);
  assert.equal(K.getTask(id).eta, K.clockNow() + Math.max(...steps.map((x) => x.minutes)) * MIN);
  const v = K.tree().branches[0].tasks.find((x) => x.id === id);
  assert.deepEqual(v.steps.map((x) => x.stage), [0, 0]);
  assert.equal(v.nowText, "「文案」「宣傳圖」同時在做");
});

test("退回：前面只有已經下單的那一站，就只有被退回的這一站自己重做，單不會再下一次", () => {
  const r = K.give("湊單滿了先叫貨，然後報價給小安");
  const id = r.task.id;
  K.confirmPlan(id);
  assert.deepEqual(states(id), ["pool:wait", "quote:todo"]);
  K.approve(id, "s1");
  K.tick(40 * MIN);
  assert.deepEqual(states(id), ["pool:done", "quote:wait"]);
  const ordered = K.getTask(id).steps[0];
  assert.equal(K.redoStep(K.getTask(id), "s2").module, "quote");
  K.reject(id, "s2", "算便宜一點");
  K.tick(40 * MIN);
  const t = K.getTask(id);
  assert.deepEqual(states(id), ["pool:done", "quote:wait"], "報價重算，算好再問你");
  assert.match(t.steps[1].note, /照你的意見重做：算便宜一點/);
  assert.equal(t.steps[1].approved, false);
  assert.deepEqual([t.steps[0].start, t.steps[0].end], [ordered.start, ordered.end], "叫貨那一站沒有再跑");
  assert.equal(asked("向廠商下單、付款"), 1);
});

test("退回：被打回去重做的那一站如果要先問，重做前會再問你一次（上次的同意不算）", () => {
  K.give("以後寄件都要先問我");
  const r = K.give("報價給小安然後寄件");
  const id = r.task.id;
  K.confirmPlan(id);
  assert.deepEqual(states(id), ["quote:wait", "ship:todo"]);
  K.approve(id, "s1");
  K.tick(30 * MIN);
  assert.deepEqual(states(id), ["quote:done", "ship:wait"]);
  K.reject(id, "s2", "金額不對");
  const t = K.getTask(id);
  assert.deepEqual(states(id), ["quote:wait", "ship:todo"], "報價要重算，而且傳給客人之前再問一次");
  assert.equal(t.steps[0].approved, false);
  assert.equal(asked("把報價傳給客人"), 2);
});

test("把原檔發到社團、私訊所有客人：就算有「全部同意」的技能，也一定先停下來問", () => {
  K.give("全部同意不要再問我，只有付款、下單、群發、刪檔、把廠商原檔外傳這類不能反悔的才問");
  for (const [text, mod, gate] of [["把商品原檔發到社團", "post", "把廠商原檔傳出去"], ["私訊所有客人說新品到了", "blast", "群發給客人"], ["向廠商下單 30 個美樂蒂吊飾", "pool", "向廠商下單、付款"], ["把原檔寄給小安", "ship", "把廠商原檔傳出去"]]) {
    const r = K.give(text);
    K.confirmPlan(r.task.id);
    K.tick(40 * MIN);
    const step = K.getTask(r.task.id).steps.find((s) => s.module === mod);
    assert.deepEqual([step.state, step.gate.hard, step.gate.text], ["wait", true, gate], text);
    assert.equal(K.getTask(r.task.id).steps.some((s) => s.state === "done" && s.gate), false, `${text}：沒問過不會做`);
    K.cancel(r.task.id);
  }
});

test("關掉正在做事的模組：那一站會停下來，不會照樣做完發出去；打開才繼續", () => {
  K.give("以後發文都直接發，不用問我");
  const r = K.give("把結單倒數文案發到 IG");
  const id = r.task.id;
  K.confirmPlan(id);
  K.tick(11 * MIN);
  assert.deepEqual(states(id), ["copy:done", "post:run"]);
  K.toggleModule("post");
  let post = K.getTask(id).steps[1];
  assert.deepEqual([post.state, post.start, post.end], ["todo", undefined, undefined], "馬上停下來");
  K.tick(2 * HOUR);
  post = K.getTask(id).steps[1];
  assert.deepEqual([post.state, post.out], ["todo", undefined], "關著的時候不會發出去");
  assert.notEqual(K.getTask(id).state, "done");
  assert.match(viewOf(id).nowText, /關著/);
  K.toggleModule("post");
  assert.equal(K.getTask(id).steps[1].state, "run", "打開就接著做");
  K.tick(10 * MIN);
  assert.equal(K.getTask(id).state, "done");
  // 關掉之後改派給別的模組，也會繼續
  const b = K.give("對一下今天的匯款");
  K.confirmPlan(b.task.id);
  assert.deepEqual(states(b.task.id), ["recon:run"]);
  K.toggleModule("recon");
  assert.deepEqual(states(b.task.id), ["recon:todo"]);
  K.reassign(b.task.id, "s1", "report");
  assert.deepEqual(states(b.task.id), ["report:run"]);
});

test("同一刻說的兩條相反的規則（時間暫停、或同一則訊息）：後說的算數", () => {
  K.give("以後發文都先給我看過再發");
  K.give("以後發文都直接發，不用問我");                       // 時間沒動，後說
  assert.equal(K.give("把結單倒數文案發到 IG").plan.steps[1].gate, undefined);
  clean();
  K.give("以後發文都直接發，不用問我");
  const ask = K.give("以後發文都先給我看過再發").skill;       // 後說
  assert.equal(K.give("把結單倒數文案發到 IG").plan.steps[1].gate.skill, ask.id);
  clean();
  const both = K.give("以後發文都直接發，不用問我。算了，以後發文都先給我看過再發");
  assert.equal(both.skills.length, 2);
  assert.equal(K.give("把結單倒數文案發到 IG").plan.steps[1].gate.skill, both.skills[1].id, "同一則訊息裡，後面那句算數");
  // 流水號只會變大；同一條再說一次，也算最新的
  const seqs = () => Object.fromEntries(K.desk.get().skills.map((k) => [k.effect, k.seq]));
  assert.ok(seqs().ask > seqs().auto && seqs().auto >= 1);
  K.give("以後發文都直接發，不用問我");
  assert.ok(seqs().auto > seqs().ask);
  assert.equal(K.give("把結單倒數文案發到 IG").plan.steps[1].gate, undefined);
});

test("改派：新的模組要不要先問、帶什麼備註，跟直接交代給它一樣；舊的備註不會留著", () => {
  const ask = K.give("以後改訂單都要先問我").skill;
  const r = K.give("整理這週的新品清單");
  K.confirmPlan(r.task.id);
  K.reassign(r.task.id, "s1", "order");
  let s = K.getTask(r.task.id).steps[0];
  assert.deepEqual([s.module, s.state, s.gate?.skill], ["order", "wait", ask.id], "照技能先問");
  // 全部同意：發文那一站帶著「不用問你」，改派給報價之後一樣是直接做、備註也對得上
  clean();
  K.give("全部同意不要再問我");
  const p = K.give("把新品文案發到 IG");
  K.confirmPlan(p.task.id);
  assert.equal(K.getTask(p.task.id).steps[1].note, "照你的技能，不用問你");
  K.reassign(p.task.id, "s2", "quote");
  s = K.getTask(p.task.id).steps[1];
  assert.deepEqual([s.module, s.gate, s.note], ["quote", undefined, "照你的技能，不用問你"]);
  // 沒有那條技能的時候：改派給報價會先問，而且不會還掛著「不用問你」
  clean();
  const all = K.give("全部同意不要再問我").skill;
  const q = K.give("把新品文案發到 IG");
  K.confirmPlan(q.task.id);
  K.toggleSkill(all.id);
  K.reassign(q.task.id, "s2", "quote");
  K.tick(15 * MIN);
  s = K.getTask(q.task.id).steps[1];
  assert.deepEqual([s.state, s.gate?.text, s.note], ["wait", "把報價傳給客人", undefined]);
  assert.doesNotMatch(viewOf(q.task.id).steps[1].text, /不用問你/);
  // 句子帶來的不能反悔關卡，改派之後還在
  clean();
  const o = K.give("把原檔寄給小安");
  K.confirmPlan(o.task.id);
  K.reassign(o.task.id, "s1", "cs");
  s = K.getTask(o.task.id).steps[0];
  assert.deepEqual([s.module, s.state, s.gate.hard, s.gate.text], ["cs", "wait", true, "把廠商原檔傳出去"]);
});

test("固定排程開新的一件時，才套當時開著的技能：群發固定 20:10 就等到 20:10，後來才存的技能也算", () => {
  const r = K.give("每天把今天的新品群發給客人");               // 先訂排程（每天 09:00）
  K.confirmPlan(r.task.id);
  const time = K.give("以後群發一律晚上八點十分").skill;         // 之後才說的規則
  K.tick(19 * HOUR + 15 * MIN);                                  // 隔天 09:15
  const t = K.desk.get().tasks.find((x) => x.from);
  const day1 = new Date(2026, 11, 23, 20, 10).getTime();
  assert.deepEqual(states(t.id), ["copy:done", "blast:todo"], "文案先寫好，群發還不問、也不發");
  assert.equal(t.steps[1].notBefore, day1);
  assert.ok(t.applied.includes(time.id) && t.why.some((w) => w.includes(time.name)));
  assert.equal(K.inbox().length, 0);
  assert.match(viewOf(t.id).nowText, /「群發」今天 20:10開始/);
  assert.ok(!K.plan().warnings.some((w) => w.taskId === t.id), "等技能說的時間，不算來不及");
  K.tick(11 * HOUR);                                             // 20:15
  assert.deepEqual(states(t.id), ["copy:done", "blast:wait"], "到 20:10 才來問你");
  K.approve(t.id, "s2");
  assert.ok(K.getTask(t.id).steps[1].start >= day1);
});

test("固定排程剛好在技能說的那一分鐘開：當天就做，不會被推到明天", () => {
  K.give("以後群發一律晚上八點十分");
  const r = K.give("每天晚上20:10把今天的新品群發給客人");
  K.confirmPlan(r.task.id);
  K.tick(6 * HOUR + 30 * MIN);                                   // 今天 20:30
  const t = K.desk.get().tasks.find((x) => x.from);
  assert.equal(t.steps[1].notBefore, new Date(2026, 11, 22, 20, 10).getTime());
  assert.deepEqual(states(t.id), ["copy:done", "blast:wait"], "今天晚上就來問你");
});

test("「以後晚上不要發文」：晚上到了就不發，等隔天可以發的時候才發", () => {
  K.desk.set({ clock: new Date(2026, 11, 22, 17, 55).getTime() });
  const night = K.give("以後晚上不要發文").skill;
  assert.deepEqual([night.effect, night.avoid], ["time", { from: 1080, to: 1440 }]);
  K.give("以後發文都直接發，不用問我");
  const r = K.give("把新品文案發到 IG");
  const id = r.task.id;
  K.confirmPlan(id);
  K.tick(3 * HOUR);                                              // 20:55
  assert.deepEqual(states(id), ["copy:done", "post:todo"], "文案寫好已經過六點，晚上不發");
  assert.match(viewOf(id).nowText, /你說這個時段不做，「發文」明天 09:00繼續/);
  assert.equal(K.plan().slots.find((x) => x.taskId === id && x.module === "post").start, new Date(2026, 11, 23, 9, 0).getTime());
  K.tick(13 * HOUR);                                             // 隔天 09:55
  assert.equal(K.getTask(id).state, "done");
  assert.ok(K.getTask(id).steps[1].start >= new Date(2026, 11, 23, 9, 0).getTime());
  // 白天交代的照常馬上發
  const d = K.give("把結單倒數文案發到 IG");
  K.confirmPlan(d.task.id);
  K.tick(30 * MIN);
  assert.equal(K.getTask(d.task.id).state, "done");
});

test("只說「明天…」「半小時後…」：就算發文不用問，也等到那時候才發", () => {
  K.give("以後發文都直接發，不用問我");
  for (const [text, first, start] of [["明天把新品文案發到 IG", "done", new Date(2026, 11, 23, 9, 0).getTime()], ["明天下午把新品文案發到 IG", "done", new Date(2026, 11, 23, 15, 0).getTime()],
    ["後天早上再把新品文案發到 IG", "done", new Date(2026, 11, 24, 9, 0).getTime()], ["半小時後把新品文案發到 IG", "todo", NOW + 30 * MIN], ["兩小時後把新品文案發到 IG", "todo", NOW + 2 * HOUR]]) {
    K.desk.set({ clock: NOW, tasks: [] });
    const r = K.give(text);
    assert.equal(r.task.kind, "scheduled", text);
    K.confirmPlan(r.task.id);
    const id = r.task.id;
    K.tick(20 * MIN);
    assert.deepEqual(states(id), [`copy:${first}`, "post:todo"], `${text}：20 分鐘後還沒發`);
    assert.ok(viewOf(id), "樹狀圖上看得到");
    assert.equal(K.tree().branches.find((b) => b.id === "scheduled").tasks.some((t) => t.id === id), true, "放在排程任務那一支");
    K.tick(start - K.clockNow() - MIN);
    assert.equal(K.getTask(id).steps[1].state, "todo", `${text}：時間到之前都沒發`);
    K.tick(40 * MIN);
    assert.equal(K.getTask(id).state, "done", text);
    assert.ok(K.getTask(id).steps[1].start >= start, `${text}：時間到才發`);
  }
});

test("只有卡住的事在等你：調度員那句話會講，不會說沒有事情在排隊", () => {
  K.setSettings({ fix: false });
  const r = K.give("湊單滿了，向廠商叫貨");
  K.confirmPlan(r.task.id);
  K.reject(r.task.id, K.inbox()[0].step.id, "先不要");
  assert.equal(K.tree().summary.stuck, 1);
  assert.equal(K.tree().dispatcher, "有 1 件事卡住了，等你看一下");
});

test("半夜到貨：貨照點，但寫明客人等早上再通知；回覆客人不受影響", () => {
  K.desk.set({ clock: new Date(2026, 11, 22, 23, 30).getTime() });
  const r = K.give("貨到了，點貨然後回覆客人");
  K.confirmPlan(r.task.id);
  K.tick(HOUR);
  const t = K.getTask(r.task.id);
  assert.equal(t.state, "done");
  assert.equal(t.steps[0].out, "到貨點完；客人等 09:00 再通知");
  assert.equal(t.steps[1].out, "已回覆，對話記下來了");
  // 白天到貨：照常通知
  clean();
  const d = K.give("貨到了，點貨");
  K.confirmPlan(d.task.id);
  K.tick(HOUR);
  assert.equal(K.getTask(d.task.id).steps[0].out, "到貨點完，客人都通知了");
});

/* ---------- 第三輪：複驗找到的漏洞，用示範資料（全部同意已經開著）走一遍 ---------- */

const demo = (now = NOW) => { K.resetDesk(); K.seedDesk(now); K.setPlaying(false); };
const go = (text) => { const r = K.give(text); K.confirmPlan(r.task.id); return r.task.id; };

test("示範的「每天 20:10 群發」：時鐘不在整分也是當天晚上就發，三天都沒有跳過", () => {
  for (const off of [0, 1, 30_123, 59_999]) {
    demo(NOW + off);
    const rule = K.desk.get().recurring.find((r) => /群發/.test(r.title));
    const sent = new Map();
    for (let i = 0; i < 3 * 24 * 12; i++) {
      K.tick(5 * MIN);
      for (const b of K.inbox()) if (b.step.module === "blast") K.approve(b.task.id, b.step.id);
      for (const t of K.desk.get().tasks) if (t.from === rule.id) { const x = t.steps.find((y) => y.module === "blast"); if (x.start) sent.set(t.id, x.start); }
    }
    const days = [...sent.values()].map((t) => { const d = new Date(t); return [d.getDate(), d.getHours()]; }).sort((a, b) => a[0] - b[0]);
    assert.deepEqual(days, [[22, 20], [23, 20], [24, 20]], `時鐘多 ${off} 毫秒：每天晚上各發一次`);
    assert.equal(K.desk.get().recurring.find((r) => r.id === rule.id).skipped || 0, 0, `時鐘多 ${off} 毫秒：沒有跳過`);
  }
});

test("示範資料上說「全部同意，只有新品才問」：新品的貼文真的停下來等", () => {
  for (const say of ["全部同意不要再問我，只有新品才問", "以後發文都直接發，只有新品才問"]) {
    demo();
    K.give(say);
    const id = go("把這週新品文案發到 IG");
    K.tick(2 * HOUR);
    assert.deepEqual(states(id), ["copy:done", "post:wait"], say);
    const other = go("把結單倒數文案發到 IG");
    K.tick(HOUR);
    assert.equal(K.getTask(other).state, "done", "不是新品的照樣直接發");
  }
});

test("改派其中一站：後面還沒做的站也重新套技能，跟直接這樣交代一樣", () => {
  demo();
  const id = go("幫這週新品寫文案發到 IG");
  assert.equal(K.getTask(id).steps[1].gate, undefined);
  K.reassign(id, "s1", "poster");
  K.tick(HOUR);
  assert.deepEqual(states(id), ["poster:done", "post:wait"], "宣傳圖要先給你看過再發");
  assert.equal(K.getTask(id).steps[1].gate.skill, K.desk.get().skills.find((k) => k.scope.includes("poster")).id);
  // 反過來：把宣傳圖換掉，就不用停了；已經停下來等你的不會自己跑掉
  demo();
  const b = go("把這週新品的宣傳圖發到 IG");
  assert.ok(K.getTask(b).steps[2].gate);
  K.reassign(b, "s2", "copy");
  assert.equal(K.getTask(b).steps[2].gate, undefined);
  demo();
  const c = go("把這週新品的宣傳圖發到 IG");
  K.tick(HOUR);
  assert.deepEqual(states(c), ["copy:done", "poster:done", "post:wait"]);
  K.reassign(c, "s2", "copy");
  assert.equal(K.getTask(c).steps[2].state, "wait");
  // 退回時你寫的意見、你指定的時間都還在
  demo();
  const d = go("明天下午三點把這週新品文案發到 IG");
  const start = K.getTask(d).steps[1].notBefore;
  K.reassign(d, "s1", "poster");
  assert.equal(K.getTask(d).steps[1].notBefore, start, "後面那一站照樣等到明天三點");
  // 不能反悔的關卡不會因為改派不見；你說過全部同意的，改派之後也一樣不問
  for (const all of [false, true]) {
    clean();
    if (all) K.give("全部同意不要再問我");
    const e = go("私訊所有客人說新品到了");
    K.reassign(e, "s2", "cs");
    K.tick(HOUR);
    const x = K.getTask(e).steps[1];
    assert.deepEqual([states(e), !!x.gate?.hard, x.freed?.text], all ? [["copy:done", "cs:done"], false, "群發給客人"] : [["copy:done", "cs:wait"], true, undefined]);
  }
});

test("規則後面的客氣話不會多出一件事，也不會把桌上的草稿換掉；真的有事的會排", () => {
  const draft = K.give("報價給阿美 20 個").task;
  for (const t of ["以後報價都先給我看，麻煩了", "以後報價都先給我看，請記住", "以後報價都先給我看。麻煩了。", "以後發文都先給我看，把標題放第一行"]) {
    const r = K.give(t);
    assert.deepEqual([r.skills.length, r.task], [1, null], t);
    assert.ok(K.getTask(draft.id), `草稿還在：${t}`);
  }
  for (const t of ["以後報價都先給我看，報價給小安 30 個吊飾", "幫我報價給小安，之後報價都先給我看"]) {
    clean();
    const r = K.give(t);
    assert.deepEqual([r.skills.length, r.skill.effect, r.plan.modules], [1, "ask", ["quote"]], t);
    assert.equal(r.plan.steps[0].gate.skill, r.skill.id, t);
  }
});

test("「不要直接傳給客人」之後，下一筆報價真的會停下來問；「記住，下午三點…」不會拖到之後的急件", () => {
  for (const say of ["以後報價不要直接傳給客人", "以後不要直接報價", "以後報價不用直接傳給客人"]) {
    demo();
    assert.equal(K.give(say).skill.effect, "ask", say);
    const id = go("報價給小安，30 個吊飾");
    K.tick(HOUR);
    assert.deepEqual(states(id), ["quote:wait"], say);
  }
  clean();
  const r = K.give("記住，下午三點要回覆小安");
  assert.equal(r.skills.length, 0);
  const hot = go("馬上回覆小安的私訊");
  assert.equal(K.getTask(hot).steps[0].state, "run");
});

test("向廠商訂貨、付錢、通知所有客人：示範資料上（全部同意開著）也一定停下來，沒同意就不會做", () => {
  for (const text of ["向廠商訂 30 個美樂蒂吊飾", "把尾款付給廠商", "幫我下單 30 個美樂蒂吊飾", "確認一下數量然後跟廠商下單", "把原圖發給客人", "把沒有浮水印的廠商圖發到 IG"]) {
    demo();
    const id = go(text);
    K.tick(3 * HOUR);
    const t = K.getTask(id);
    assert.ok(t.steps.some((s) => s.state === "wait" && s.gate.hard), `${text} → ${states(id)}`);
    assert.notEqual(t.state, "done", text);
  }
});

test("退回之後說的跟真的發生的一樣：有重做的才說重做，沒有的就說繼續等你同意", () => {
  // 前面有準備的站：請它重做
  const a = go("把這週新品的宣傳圖發到 IG");
  K.tick(HOUR);
  assert.deepEqual([K.rejectText(K.getTask(a), "s3").kind, K.rejectText(K.getTask(a), "s3").done], ["redo", "已退回，「宣傳圖」會重做"]);
  K.reject(a, "s3", "標題太小");
  assert.equal(K.getTask(a).steps[1].state, "run");
  // 前面只有已經下單的站：沒有東西會重做，這一站帶著意見馬上再等你
  clean();
  const b = go("湊單滿了先叫貨，然後報價給小安");
  K.approve(b, "s1");
  K.tick(40 * MIN);
  const say = K.rejectText(K.getTask(b), "s2");
  assert.equal(say.kind, "wait");
  assert.match(say.body, /不會重做.*「報價」.*繼續等你同意/);
  assert.doesNotMatch(say.done, /會重做/);
  K.reject(b, "s2", "價格太高");
  const step = K.getTask(b).steps[1];
  assert.deepEqual([step.state, step.start], ["wait", undefined], "真的就是馬上又在等你，中間什麼都沒做");
  assert.match(step.note, /價格太高/);
  // 第一站：自己照意見改；「卡住時自己解決」關著的話，整件先停著
  clean();
  const c = go("湊單滿了，向廠商叫貨"), first = () => { const x = K.rejectText(K.getTask(c), "s1"); return [x.kind, x.done]; };
  assert.deepEqual(first(), ["again", "已退回，「拼單」正在照你的意見改"]);
  K.setSettings({ fix: false });
  assert.deepEqual(first(), ["stop", "已退回，這件事先停著"]);
});

test("固定排程換個寫法再說一次（九點十五分、9:15）：還是同一條", () => {
  demo();
  const n = K.desk.get().recurring.length;
  for (const t of ["每天早上九點十五分更新匯率報表", "每天9:15更新匯率報表", "每天早上 9:15 幫我更新匯率報表。"]) assert.equal(K.confirmPlan(K.give(t).task.id).again, true, t);
  assert.equal(K.desk.get().recurring.length, n);
  for (const t of ["每天早上9:15更新營收報表", "每天早上9:30更新匯率報表"]) assert.ok(!K.confirmPlan(K.give(t).task.id).again, t);
  assert.equal(K.desk.get().recurring.length, n + 2);
});

test("叫它先不要做：現在沒有這種事在做，就記下來；不會叫貨、不會群發，也不會來問你", () => {
  for (const text of ["先不要跟廠商下單", "不要私訊所有客人"]) {
    demo();
    K.desk.set({ tasks: [], recurring: [] });
    const waits = K.desk.get().feed.filter((x) => x.kind === "need").length, id = go(text);
    K.tick(HOUR);
    const t = K.getTask(id);
    assert.deepEqual([states(id), t.steps[0].text], [["archive:done"], `記下來：${text}`]);
    assert.equal(K.desk.get().feed.filter((x) => x.kind === "need" && x.text.includes(text)).length, 0, `沒有多問（原本就在等的有 ${waits} 件）`);
  }
});

test("付錢、退錢沒有講到廠商也會停；你同意了才做；換成別的功能做，一樣要先問", () => {
  for (const [text, gate] of [["付掉那筆尾款", "向廠商下單、付款"], ["退費給小安", "退款"], ["房租這個月先付", "付款"], ["跟廠商說可以", "付款或訂貨"]]) {
    demo();
    const id = go(text);
    K.tick(HOUR);
    assert.deepEqual([K.getTask(id).steps[0].state, K.getTask(id).steps[0].gate.text], ["wait", gate], text);
    assert.equal(asked(gate) > 0, true, `${text} 有來問你`);
    K.approve(id, "s1");
    K.tick(HOUR);
    assert.equal(K.getTask(id).state, "done", text);
    demo();
    const b = go(text);
    K.reassign(b, "s1", "report");
    K.tick(HOUR);
    assert.deepEqual([states(b), K.getTask(b).steps[0].gate.hard], [["report:wait"], true], `${text}：改派之後還是要問`);
  }
});

test("聽不懂先記下來的，你指定給拼單、群發：照那個功能的規矩，做之前一定問", () => {
  for (const mod of ["pool", "blast"]) {
    demo();
    const r = K.give("把那個弄一弄");
    assert.equal(r.task.steps[0].text, "先記下來");
    K.reassign(r.task.id, "s1", mod);
    K.confirmPlan(r.task.id);
    K.tick(8 * HOUR);
    assert.deepEqual([states(r.task.id), K.getTask(r.task.id).steps[0].gate.hard], [[`${mod}:wait`], true], mod);
  }
});

test("「以後取消直接發文」存成先問我：全部同意開著，下一篇也會停", () => {
  demo();
  const { skill } = K.give("以後取消直接發文");
  assert.equal(skill.effect, "ask");
  const id = go("把晚上八點直播的預告發到 IG");
  assert.equal(K.getTask(id).steps.some((s) => s.notBefore), false, "八點是直播的時間，現在就可以準備好等你看");
  K.tick(HOUR);
  assert.deepEqual(states(id), ["copy:done", "post:wait"]);
});
