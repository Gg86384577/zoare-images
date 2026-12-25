// 調度台：放著讓它自己跑好幾天、中間亂按一通，規矩都不能破
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, DAY } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import { MODULES, ASKS, getModule, earliestStart } from "../js/data/dispatch.js";
import { stagesOf } from "../js/data/stages.js";

const MIN = 60e3;
/** 固定種子的亂數（每次跑結果都一樣，出錯才重現得了） */
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SAY = [
  "幫我寫一篇三麗鷗新品的文案發到 IG", "客人在催了，馬上查一下訂單到哪了然後回覆客人", "對一下今天的匯款", "做一張結單倒數圖",
  "明天中午前把這週新品的宣傳圖發到 FB 和 IG", "整理這個月的營收報表", "找廠商確認後叫貨", "把新品群發給客人", "有空的時候整理一下商品庫",
  "以後報表都用表格", "每天下午三點海巡找客源", "貨到了，點貨然後建立寄件單", "幫我想想",
  // 第二輪加的：不能反悔的站後面還有站、從句子看出來的關卡、指定哪一天、某個時段不做
  "把這週新品群發給客人然後發到 IG", "湊單滿了先叫貨，然後報價給小安", "把商品原檔發到社團", "私訊所有客人說新品到了", "明天把新品文案發到 IG", "半小時後回覆小安",
  "以後晚上不要發文", "以後回覆客人都先給我看過再回", "每天把今天的新品群發給客人",
  // 第三輪加的：一句話就放行、一句話又收回來
  "以後群發都直接發，不用問我", "以後都先問我", "以後跟廠商下單都直接下，不用問我", "以後小安的報價都直接傳", "全部同意不要再問我，只有付款才問",
];
const ACTIVE = (t) => !["draft", "cancelled", "paused", "done"].includes(t.state);

/** 三趟加起來，每一種按法都真的按到過 */
const did = { always: 0, stuck: 0, undo: 0, fixed: 0, freed: 0 }, solvedOnce = new Set();
const keyOf = (t, x) => `${t.id}/${x.id}/${x.module}`;

/** 每走一步都要成立的規矩。seenGate＝示範資料裡本來就做過的站；ok＝不能反悔的站被同意過幾次；ran＝它實際做完過幾次；moved＝被你改派過的事 */
function check(label, seenGate, ok = {}, ran = {}, moved = new Set()) {
  const s = K.desk.get();
  const now = s.clock;
  const running = {};
  for (const t of s.tasks) {
    // 一段一段照順序（同一段的可以同時做）：前面那一段沒做完，後面那一段不會動
    const stageOf = stagesOf(t.steps).flatMap((stage, n) => stage.map(() => n));
    const openStage = stageOf[t.steps.findIndex((x) => x.state !== "done")];
    t.steps.forEach((x, i) => {
      const mod = getModule(x.module);
      assert.ok(mod, `${label}：站「${x.id}」的模組不存在`);
      // 唯一的例外：前面準備的站被退回重做時，已經送出去、正在送出去的站（不能反悔的、對外發送的）不會收回來，也不會再做一次
      const sentAlready = (x.state === "done" || x.state === "run") && !!(x.gate?.hard || x.freed?.hard || mod.out);
      // 本來可以同時做的，另一個被你改派成別的功能：已經做好的留著、正在做的做完，不會停下來
      const early = (x.state === "done" || x.state === "run") && moved.has(t.id);
      if (openStage != null && stageOf[i] > openStage) assert.ok(["todo", "wait", "stuck"].includes(x.state) || sentAlready || early, `${label}：「${t.title}」前面還沒好，第 ${i + 1} 站卻是 ${x.state}`);
      // 要你同意的站：沒同意過，不會在做、也不會做完（被退回、正在照你的意見改的，是在改，還沒做）
      if (x.gate && ((x.state === "run" && !x.fix) || x.state === "done")) assert.ok(x.approved || seenGate.has(keyOf(t, x)), `${label}：「${t.title}」的「${mod.name}」沒問過就做了`);
      // 不能反悔的站：做完的次數不會比你同意的次數多（退回後面的站，不會讓它再做一次）
      if (x.gate?.hard && x.state === "done") {
        (ran[keyOf(t, x)] ||= new Set()).add(x.start);
        assert.ok(ran[keyOf(t, x)].size <= (ok[keyOf(t, x)] || 0), `${label}：「${t.title}」的「${mod.name}」（${x.gate.text}）同意了 ${ok[keyOf(t, x)] || 0} 次，卻做了 ${ran[keyOf(t, x)].size} 次`);
      }
      // 你放行過的（以後都同意、自動執行）才會不問就做，而且說得出是哪一種事
      if (x.freed) assert.ok(!x.gate && x.freed.text && x.freed.by, `${label}：「${t.title}」放行了什麼要說得出來`);
      if (x.fix) {
        assert.equal(x.state, "run", `${label}：有人在幫忙的站就是正在做`);
        assert.ok(getModule(x.fix.who) && x.fix.how && x.fix.why, `${label}：誰在幫、怎麼幫要說得出來`);
        assert.ok((x.tries || []).length < 3, `${label}：最多試三次`);
        assert.notEqual(s.modulesOn[x.fix.who], false, `${label}：關掉的功能不會被叫去幫忙`);
        if (ACTIVE(t) && x.fix.who !== x.module) { assert.ok(!running[x.fix.who], `${label}：來幫忙的「${getModule(x.fix.who).name}」同時在做兩件事`); running[x.fix.who] = t.id; }
      }
      if (x.state === "run" && ACTIVE(t)) {
        assert.ok(!running[x.module], `${label}：模組「${mod.name}」同時在做兩件事`);
        running[x.module] = t.id;
        assert.notEqual(s.modulesOn[x.module], false, `${label}：關掉的模組「${mod.name}」還在做事`);
        // 對外發送只在允許的時段開始
        if (mod.out && !x.fix) { const h = new Date(x.start).getHours(); assert.ok(h >= s.settings.window[0] && h < s.settings.window[1], `${label}：「${mod.name}」在 ${h} 點對外發送`); }
        // 技能說不做的時段（晚上不要發文）：不會在那一段開始
        if (x.avoid?.length && !x.fix) assert.equal(earliestStart({ avoid: x.avoid }, x.start), x.start, `${label}：「${mod.name}」在你說不做的時段開始了`);
        assert.ok(x.end > x.start, `${label}：開始和結束時間不對`);
      }
    });
    if (t.state === "done") assert.ok(t.steps.every((x) => x.state === "done"), `${label}：「${t.title}」標完成但還有站沒做`);
    if (t.steps.length && t.steps.every((x) => x.state === "done") && ACTIVE(t)) assert.fail(`${label}：「${t.title}」每一站都做完了卻沒標完成`);
  }
  assert.ok(s.feed.length <= 60, `${label}：動態太多筆`);
  assert.ok(Number.isFinite(now), `${label}：時間壞了`);
}

for (const seed of [7, 42, 2026]) {
  test(`放著跑 4 天、中間亂按（種子 ${seed}）：規矩都還在`, () => {
    K.resetDesk();
    K.seedDesk(NOW);
    K.setPlaying(false);
    const rand = rng(seed);
    const pick = (a) => a[Math.floor(rand() * a.length)];
    const seenGate = new Set(), ok = {}, ran = {}, moved = new Set();
    let back = null;
    // 示範資料裡本來就做完的站不用再問
    for (const t of K.desk.get().tasks) for (const x of t.steps) if (x.gate && (x.state === "done" || x.state === "run")) { seenGate.add(keyOf(t, x)); ok[keyOf(t, x)] = 1; }
    const approve = (b) => { if (b.step.gate?.hard) ok[keyOf(b.task, b.step)] = (ok[keyOf(b.task, b.step)] || 0) + 1; K.approve(b.task.id, b.step.id); };
    let rev = K.desk.get().rev, offWhileBusy = 0;
    check("一開始", seenGate, ok, ran, moved);
    for (let i = 0; i < 4 * 24 * 4; i++) {            // 每 15 分鐘看一次，共 4 天
      K.tick(15 * MIN);
      const r = rand();
      const s = K.desk.get();
      const box = K.inbox();
      if (r < 0.22 && box.length) { const b = pick(box); if (b.kind === "approve") approve(b); else K.retry(b.task.id, b.step.id); }
      else if (r < 0.27 && box.length) { const b = pick(box); if (b.kind === "approve") K.reject(b.task.id, b.step.id, "字太小"); }
      else if (r < 0.37) { const out = K.give(pick(SAY)); if (out.task && rand() < 0.8) K.confirmPlan(out.task.id); else if (out.task) K.discard(out.task.id); }
      else if (r < 0.41) K.toggleModule(pick(MODULES).id);
      else if (r < 0.45 && s.tasks.length) { const t = pick(s.tasks); if (t.state === "paused") K.resume(t.id); else if (ACTIVE(t)) K.pause(t.id); }
      else if (r < 0.48 && s.tasks.length) { const t = pick(s.tasks.filter(ACTIVE)); if (t) K.bump(t.id, pick(["P1", "P2", "P3", "P4"])); }
      else if (r < 0.51 && s.tasks.length) { const t = pick(s.tasks.filter(ACTIVE)); const x = t?.steps.find((y) => y.state === "todo"); if (x) { K.reassign(t.id, x.id, pick(MODULES).id); moved.add(t.id); } }
      else if (r < 0.53 && s.tasks.length) { const t = pick(s.tasks.filter(ACTIVE)); if (t) K.cancel(t.id); }
      else if (r < 0.55 && s.recurring.length) K.toggleRecurring(pick(s.recurring).id);
      else if (r < 0.57) K.setSettings({ window: pick([[9, 21], [8, 23], [10, 20]]) });
      else if (r < 0.63) {
        // 專挑正在做事的模組來關：關掉之後它手上那一站要馬上停（下面的規矩會檢查「關掉的模組沒有在做事」）
        const busy = s.tasks.filter(ACTIVE).flatMap((t) => t.steps).filter((x) => x.state === "run");
        if (busy.length) { K.toggleModule(pick(busy).module); offWhileBusy++; }
      }
      // 新的：以後都同意、設定頁的開關、自動執行、復原、說卡住了、關掉規則
      else if (r < 0.67) { const b = pick(box.filter((y) => y.kind === "approve")); if (b) { if (b.step.gate.hard) ok[keyOf(b.task, b.step)] = (ok[keyOf(b.task, b.step)] || 0) + 1; back = K.agreeAlways(b.task.id, b.step.id).back; did.always++; } }
      else if (r < 0.69) back = K.setAsk(pick(ASKS).id, rand() < 0.5);
      else if (r < 0.70) back = K.setAuto(rand() < 0.5);
      else if (r < 0.72 && back) { K.undoRules(back); back = null; did.undo++; }
      else if (r < 0.77) { const t = pick(s.tasks.filter((y) => ACTIVE(y) && y.steps.some((x) => x.state === "run"))); if (t) { K.stuck(t.id, t.steps.find((x) => x.state === "run").id, pick(["箱數對不上，少 1 箱", "平台說圖太大", "連不上", "資料找不到", "怪怪的"])); did.stuck++; } }
      else if (r < 0.78 && s.skills.length) K.toggleSkill(pick(s.skills).id);
      else if (r < 0.79) K.setSettings({ fix: rand() < 0.7 });
      const after = K.desk.get();
      assert.ok(after.rev >= rev, "內容版本只會往上");
      rev = after.rev;
      check(`第 ${i} 步`, seenGate, ok, ran, moved);
      for (const t of after.tasks) for (const x of t.steps) { for (const f of x.fixed || []) solvedOnce.add(`${seed}/${t.id}/${x.id}/${f.at}`); did.fixed = solvedOnce.size; if (x.freed && x.state === "done") did.freed++; }
      // 畫面要用的資料都算得出來
      const tree = K.tree();
      assert.ok(tree.branches.length >= 2 && tree.summary);
      K.plan();
    }
    const end = K.desk.get();
    const finished = end.tasks.filter((t) => t.state === "done" || t.state === "cancelled").length;
    assert.ok(finished <= K.KEEP_FINISHED, `做完的只留最近 ${K.KEEP_FINISHED} 件（現在 ${finished} 件）`);
    for (const r of end.recurring) assert.ok(end.tasks.filter((t) => t.from === r.id && ACTIVE(t)).length <= 1, `固定排程「${r.title}」同時只會有一件在跑`);
    assert.ok(end.clock - NOW >= 4 * DAY - HOUR);
    assert.ok(offWhileBusy >= 1, "這一趟真的有關到正在做事的模組");
    assert.ok(Object.keys(ran).length >= 1, "這一趟真的有不能反悔的站做完過");
  });
}

test("亂按的那幾趟，以後都同意、說卡住了、復原都真的按過，也真的有自己解決的、沒問就做完的", () => {
  for (const [k, n] of Object.entries(did)) assert.ok(n >= 3, `${k}：${n}`);
});

test("退回、暫停、關模組輪流來：不能反悔的那一站，做完的次數永遠不會比同意的次數多", () => {
  for (const text of ["把這週新品群發給客人然後發到 IG", "湊單滿了先叫貨，然後報價給小安", "把商品原檔發到社團然後回覆小安"]) {
    K.resetDesk();
    K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
    const id = K.give(text).task.id;
    K.confirmPlan(id);
    const ok = {}, ran = {};
    const rand = rng(text.length);
    for (let i = 0; i < 120; i++) {
      K.tick(10 * MIN);
      const t = K.getTask(id);
      if (t.state === "done") break;
      const box = K.inbox();
      const r = rand();
      if (box.length && box[0].kind === "approve") {
        const b = box[0];
        // 不能反悔的站一律同意；後面可以商量的站，一半機率退回（看前面會不會被拖下水再做一次）
        if (b.step.gate.hard || r < 0.5) { if (b.step.gate.hard) ok[keyOf(b.task, b.step)] = (ok[keyOf(b.task, b.step)] || 0) + 1; K.approve(id, b.step.id); }
        else K.reject(id, b.step.id, "再改一下");
      } else if (box.length) K.retry(id, box[0].step.id);
      else if (r < 0.15) { K.pause(id); K.resume(id); }
      else if (r < 0.3) { const x = t.steps.find((y) => y.state === "run"); if (x) { K.toggleModule(x.module); check(`${text} 關模組`, new Set(), ok, ran); K.toggleModule(x.module); } }
      check(`${text} 第 ${i} 步`, new Set(), ok, ran);
    }
    assert.equal(K.getTask(id).state, "done", `${text}：最後做得完`);
    assert.ok(Object.values(ran).every((x) => x.size === 1) && Object.keys(ran).length >= 1, `${text}：不能反悔的站剛好做一次`);
  }
});

test("固定排程：上一次還在等你的時候，不會每天再堆一件一樣的", () => {
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
  const r = K.give("每天晚上20:10把今天的新品群發給客人");
  K.confirmPlan(r.task.id);
  K.tick(5 * DAY);                                    // 五天都沒人按同意
  const same = K.desk.get().tasks.filter((t) => t.kind === "scheduled" && ACTIVE(t));
  assert.equal(same.length, 1, "只會有一件在等你，不會堆五件");
  assert.equal(K.inbox().length, 1);
  assert.ok(K.desk.get().feed.some((f) => /先跳過/.test(f.text)), "跳過的那幾次有寫在動態裡");
  // 同意之後，隔天照常
  const b = K.inbox()[0];
  K.approve(b.task.id, b.step.id);
  K.tick(DAY + HOUR);
  assert.ok(K.desk.get().tasks.filter((t) => t.kind === "scheduled").length >= 2, "同意之後下一次照常開");
});

test("同一句固定排程交代了好幾次，放著跑三天：還是只有一條，每天只開一件", () => {
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
  for (let i = 0; i < 3; i++) { K.confirmPlan(K.give("每天早上9:15更新匯率報表").task.id); K.tick(2 * HOUR); }
  assert.equal(K.desk.get().recurring.length, 1);
  K.tick(3 * DAY);
  const fired = K.desk.get().tasks.filter((t) => t.kind === "scheduled");
  const days = fired.map((t) => new Date(t.at).toDateString());
  assert.equal(new Set(days).size, days.length, "同一天不會開兩件一樣的");
  assert.ok(fired.length >= 3 && fired.every((t) => new Date(t.at).getHours() === 9 && new Date(t.at).getMinutes() === 15));
});
