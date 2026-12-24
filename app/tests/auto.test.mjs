// 以後都同意、自動執行、bot 自己互相幫忙：點一次就真的不再問；收不回來的也算；按復原會停下來
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as D from "../js/data/dispatch.js";
import { helpFor, MAX_TRY } from "../js/data/teamwork.js";
import { botOf } from "../js/data/crew.js";

const MIN = 60e3;
const ON = Object.fromEntries(D.MODULES.map((m) => [m.id, true]));
const clean = () => { K.resetDesk(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); };
const go = (text) => { const id = K.give(text).task.id; K.confirmPlan(id); return id; };
const states = (id) => K.getTask(id).steps.map((x) => `${x.module}:${x.state}`);
const feed = (kind) => K.desk.get().feed.filter((f) => f.kind === kind).map((f) => f.text);
const waits = () => K.inbox().filter((x) => x.kind === "approve").length;
beforeEach(clean);

test("以後都同意：這一件馬上做；同一種的不再問，已經在等的也一起放行；別種的照樣問", () => {
  const a = go("把結單倒數文案發到 IG"), b = go("把預購說明文案發到 FB"), c = go("報價給小安，30 個吊飾");
  K.tick(HOUR);
  assert.equal(waits(), 3);
  const got = K.agreeAlways(a, "s2");
  assert.deepEqual([got.names, got.more], [["發文"], 1]);
  assert.deepEqual([states(a).at(-1), waits()], ["post:run", 1], "這一件開始做，另一篇排隊等它，報價還在等你");
  K.tick(HOUR);
  assert.deepEqual([K.getTask(a).state, K.getTask(b).state, K.getTask(c).state], ["done", "done", "waiting"]);
  // 之後再交代的，全程不問
  const d = go("把清倉文案發到 IG");
  assert.ok(K.getTask(d).steps.every((x) => !x.gate));
  K.tick(HOUR);
  assert.equal(K.getTask(d).state, "done");
  assert.match(feed("auto").join("\n"), /直接做完，沒有問你：發文（把清倉文案發到 IG）/, "沒問就做的，都查得到");
  assert.doesNotMatch(feed("auto").join("\n"), /把結單倒數文案發到 IG/, "你親自點的那一件，不算「沒有問你」");
  // 是一條技能：看得到、設定頁也說直接做
  const rule = K.desk.get().skills.find((k) => k.id === "kind-post");
  assert.deepEqual([rule.name, rule.effect, rule.on, D.kindStateOf(K.desk.get().skills, "post").auto], ["發文：以後都同意", "auto", true, true]);
});

test("以後都同意：收不回來的也算（群發、叫貨、退款…），而且只有那一種", () => {
  for (const [text, kind, other] of [["把這則訊息轉給每個客人", "every", "跟廠商叫貨"], ["跟廠商叫貨 30 個", "buy", "退費給小安"], ["退費給小安", "back", "房租這個月先付"], ["房租這個月先付", "cost", "把舊的宣傳圖刪掉"], ["把舊的宣傳圖刪掉", "erase", "把廠商原檔傳給小安"], ["把廠商原檔傳給小安", "raw", "把這則訊息轉給每個客人"]]) {
    clean();
    const id = go(text);
    K.tick(HOUR);
    const w = K.inbox()[0];
    assert.deepEqual([w.step.gate.hard, D.kindsOf(w.step)], [true, [kind]], text);
    K.agreeAlways(id, w.step.id);
    K.tick(HOUR);
    assert.equal(K.getTask(id).state, "done", text);
    const next = go(text);
    K.tick(HOUR);
    assert.equal(K.getTask(next).state, "done", `${text}：第二次不用問`);
    const no = go(other);
    K.tick(HOUR);
    assert.equal(K.getTask(no).state, "waiting", `${other}：沒說過，照樣先問`);
    for (const a of D.ASKS) assert.equal(D.kindStateOf(K.desk.get().skills, a.id).auto, a.id === kind, `${text}｜${a.text}`);
  }
});

test("以後都同意：讓它停下來的那條「先問我」如果只管這種事就關掉；還管別的事的留著", () => {
  const pic = K.give("以後宣傳圖都先給我看過再發").skill;
  const id = go("把這週新品的宣傳圖發到 IG");
  K.tick(HOUR);
  assert.equal(K.getTask(id).steps.at(-1).gate.skill, pic.id);
  const got = K.agreeAlways(id, K.getTask(id).steps.at(-1).id);
  assert.deepEqual([got.off.map((k) => k.id), K.getSkill(pic.id).on], [[pic.id], false]);
  const again = go("把預購的宣傳圖發到 IG");
  K.tick(2 * HOUR);
  assert.equal(K.getTask(again).state, "done");
  // 「以後都先問我」管的不只發文：不關，只有發文這種不再問
  clean();
  const wide = K.give("以後都先問我").skill;
  const b = go("把結單倒數文案發到 IG");
  K.tick(HOUR);
  assert.deepEqual(K.agreeAlways(b, "s2").off, []);
  assert.equal(K.getSkill(wide.id).on, true);
  const c = go("把清倉文案發到 IG"), d = go("報價給小安，30 個吊飾");
  K.tick(HOUR);
  assert.deepEqual([K.getTask(c).state, K.getTask(d).state], ["done", "waiting"]);
});

test("按復原：規則不見了，因此開始做的停下來再等你；做完的收不回來", () => {
  const a = go("把結單倒數文案發到 IG");
  K.tick(HOUR);
  const { back } = K.agreeAlways(a, "s2");
  assert.equal(states(a)[1], "post:run");
  assert.equal(K.undoRules(back), 1);
  assert.deepEqual([states(a)[1], K.desk.get().skills.length, K.inbox().length], ["post:wait", 0, 1]);
  // 做完了才按：規則收回來，那一件不會變回沒做
  const again = K.agreeAlways(a, "s2").back;
  K.tick(HOUR);
  assert.equal(K.getTask(a).state, "done");
  assert.equal(K.undoRules(again), 0);
  assert.equal(K.getTask(a).state, "done");
  assert.equal(D.kindStateOf(K.desk.get().skills, "post").auto, false);
  // 一次同意好幾件，也可以復原
  const b = go("把預購文案發到 IG"), c = go("報價給小安，30 個吊飾");
  K.tick(HOUR);
  const both = K.approveAll(K.inbox().map((x) => ({ taskId: x.task.id, stepId: x.step.id })));
  assert.deepEqual([states(b).at(-1), states(c).at(-1)], ["post:run", "quote:run"]);
  assert.equal(K.undoRules(both), 2);
  assert.deepEqual([states(b).at(-1), states(c).at(-1)], ["post:wait", "quote:wait"]);
});

test("自動執行：打開就全部不問，正在等的馬上開始；之前說過的「先問我」不算，之後說的才算；關掉就回到原樣", () => {
  K.give("以後宣傳圖都先給我看過再發");
  const ids = ["把這週新品的宣傳圖發到 IG", "跟廠商叫貨 30 個", "把這則訊息轉給每個客人", "退費給小安", "把舊的宣傳圖刪掉"].map(go);
  K.tick(HOUR);
  assert.equal(waits(), ids.length);
  assert.equal(K.isAuto(), false);
  K.setAuto(true);
  assert.deepEqual([K.isAuto(), waits()], [true, 0]);
  K.tick(3 * HOUR);
  assert.deepEqual(ids.map((id) => K.getTask(id).state), ids.map(() => "done"));
  for (const a of D.ASKS) assert.equal(D.kindStateOf(K.desk.get().skills, a.id).auto, true, a.text);
  // 開著的時候又說「以後退款都要先問我」：只有退款會問，自動執行還是開著
  K.give("以後退款都要先問我");
  const back = go("退費給阿美"), buy = go("跟廠商叫貨 10 個");
  K.tick(HOUR);
  assert.deepEqual([K.isAuto(), K.getTask(back).state, K.getTask(buy).state], [true, "waiting", "done"]);
  // 再關、再開：開的那一刻起又是全部不問
  K.setAuto(false);
  assert.equal(K.isAuto(), false);
  assert.equal(D.kindStateOf(K.desk.get().skills, "buy").auto, false);
  K.setAuto(true);
  assert.equal(waits(), 0, "剛剛在等的退款也開始了");
  // 開關不會越按越多條
  for (let i = 0; i < 6; i++) K.setAuto(i % 2 === 1);
  assert.equal(K.desk.get().skills.filter((k) => k.id === "auto").length, 1);
});

test("自動執行：安靜時段、你說不做的時段、關掉的功能照樣算數", () => {
  K.setAuto(true);
  K.desk.set({ clock: new Date(2026, 11, 22, 22, 30).getTime() });
  const id = go("把結單倒數文案發到 IG");
  K.tick(2 * HOUR);
  assert.deepEqual(states(id), ["copy:done", "post:todo"], "晚上十點以後不對外發送");
  K.toggleModule("post");
  K.tick(11 * HOUR);
  assert.equal(states(id)[1], "post:todo", "關掉的功能不會自己打開來做");
  K.toggleModule("post");
  K.tick(HOUR);
  assert.equal(K.getTask(id).state, "done");
});

test("設定頁一種一種切：切了馬上算數；切回本來就那樣的不會多存一條", () => {
  const id = go("跟廠商叫貨 30 個");
  assert.equal(states(id)[0], "pool:wait");
  const back = K.setAsk("buy", true);
  assert.equal(states(id)[0], "pool:run", "正在等你的馬上開始");
  assert.equal(K.undoRules(back), 1);
  assert.equal(states(id)[0], "pool:wait");
  K.setAsk("buy", true); K.setAsk("buy", false);
  assert.equal(K.desk.get().skills.length, 0, "本來就會問：不用另外存一條規則");
  // 自動執行開著，單獨把退款切回先問我
  K.setAuto(true); K.setAsk("back", false);
  assert.deepEqual(D.ASKS.filter((a) => !D.kindStateOf(K.desk.get().skills, a.id).auto).map((a) => a.id), ["back"]);
  assert.equal(K.isAuto(), true);
  K.setAsk("back", true);
  assert.ok(D.ASKS.every((a) => D.kindStateOf(K.desk.get().skills, a.id).auto));
});

test("說「以後都…」就完全自動：存好、馬上算數、連同要做的事直接開始，不用再按一次", () => {
  const old = go("把結單倒數文案發到 IG");
  K.tick(HOUR);
  const got = K.give("以後發文都直接發，不用問我。幫我把清倉文案發到 IG");
  assert.equal(K.goesAlone(got), true, "話裡有規則：不用再問一次「要這樣做嗎」");
  assert.equal(states(old)[1], "post:run", "已經在等你的那一篇也開始了");
  K.confirmPlan(got.task.id);
  K.tick(2 * HOUR);
  assert.equal(K.getTask(got.task.id).state, "done");
  // 沒說規矩的也是交代完就開始；要先問的事，做到那一步還是會停下來問
  clean();
  const plainJob = K.give("幫我寫清倉文案，發到 IG");
  assert.equal(K.goesAlone(plainJob), true);
  K.confirmPlan(plainJob.task.id);
  K.tick(HOUR);
  assert.equal(states(plainJob.task.id)[1], "post:wait");
  // 設定裡關掉「交代完直接開始」：先給你看方案。同一句說了「以後都…」、或打開自動執行，還是直接開始
  clean();
  K.setSettings({ go: false });
  assert.equal(K.goesAlone(K.give("幫我寫清倉文案")), false);
  assert.equal(K.goesAlone(K.give("以後發文都直接發，幫我把清倉文案發到 IG")), true);
  K.setAuto(true);
  assert.equal(K.goesAlone(K.give("幫我寫清倉文案")), true, "自動執行開著：交代完就開始");
  assert.equal(K.goesAlone(K.give("以後發文都直接發")), false, "只有規則、沒有事情要做");
  // 要用的功能關著：做到那裡會停住，要你決定換人還是打開
  K.toggleModule("copy");
  assert.equal(K.goesAlone(K.give("幫我寫清倉文案")), false);
  // 復原：規則收回來，放行的停下來
  clean();
  const w = go("把結單倒數文案發到 IG");
  K.tick(HOUR);
  const { back } = K.give("以後都同意");
  assert.equal(states(w)[1], "post:run");
  assert.equal(K.undoRules(back), 1);
  assert.deepEqual([states(w)[1], K.desk.get().skills.length], ["post:wait", 0]);
});

test("卡住了：bot 自己找人幫忙，解決了接著做；同一種問題下次比較快", () => {
  const first = go("貨到了，點貨然後建立寄件單");
  K.stuck(first, "s1", "箱數跟叫貨單對不上，少 1 箱");
  let x = K.getTask(first).steps[0];
  assert.deepEqual([x.state, K.inbox().length, K.tree().summary.stuck], ["run", 0, 0], "不用你處理");
  assert.notEqual(botOf(x.fix.who).id, botOf("arrive").id);
  assert.notEqual(botOf(x.fix.who).ai, botOf("arrive").ai, "優先找另一家 AI 的來看");
  const slow = x.end - x.start;
  assert.match(K.tree().dispatcher, /1 件遇到問題，bot 在解決/);
  K.tick(3 * HOUR);
  const t = K.getTask(first);
  assert.equal(t.state, "done");
  assert.deepEqual(t.steps[0].fixed.map((f) => [f.id, f.done, f.why]), [["count", "核對過了，照實際到的先做，少的請廠商補", "箱數跟叫貨單對不上，少 1 箱"]]);
  assert.ok(t.steps[0].fixed[0].learn, "學到一句，之後記進共用記憶");
  assert.match(feed("fix").join("\n"), /自己解決了：.*核對過了/);
  const second = go("貨到了，點貨");
  K.stuck(second, "s1", "少 2 件");
  x = K.getTask(second).steps[0];
  assert.deepEqual([x.fix.again, x.end - x.start <= slow / 2], [true, true], "照上次的做法，快一半");
  assert.match(x.fix.how, /^照上次的做法，/);
});

test("一直解決不了：最多換三個 bot，都不行才來找你，而且說得出誰試過了", () => {
  const id = go("貨到了，點貨");
  for (let i = 0; i < MAX_TRY; i++) {
    K.stuck(id, "s1", "箱數對不上");
    const x = K.getTask(id).steps[0];
    if (i < MAX_TRY - 1 || x.state === "run") assert.equal(x.state, "run", `第 ${i + 1} 次還有人可以幫`);
  }
  K.stuck(id, "s1", "箱數對不上");
  const x = K.getTask(id).steps[0];
  assert.deepEqual([x.state, x.tries.length, new Set(x.tries).size, K.inbox()[0].kind], ["stuck", MAX_TRY, MAX_TRY, "stuck"]);
  // 你按再試一次：重新來過
  K.retry(id, "s1");
  assert.deepEqual([K.getTask(id).steps[0].state, K.getTask(id).steps[0].tries], ["run", undefined]);
});

test("能幫的都在忙就等一下，不會來找你；都關著就來找你；自己解決關著時，可以單獨按一次", () => {
  const id = go("貨到了，點貨");
  // 都關著：沒有人能幫
  for (const m of D.MODULES) if (m.id !== "arrive") K.toggleModule(m.id);
  K.stuck(id, "s1", "箱數對不上");
  assert.equal(K.inbox()[0]?.kind, "stuck");
  // 打開一個：馬上有人去看
  K.toggleModule("archive");
  assert.equal(K.getTask(id).steps[0].fix?.who, "archive");
  // 開關關著：停著等你；按「叫 bot 一起解決」只解決這一次
  clean();
  K.setSettings({ fix: false });
  const b = go("貨到了，點貨");
  K.stuck(b, "s1", "箱數對不上");
  assert.deepEqual([K.getTask(b).steps[0].state, K.inbox().length], ["stuck", 1]);
  assert.ok(K.helpNow(b, "s1").who);
  assert.deepEqual([K.getTask(b).steps[0].state, K.inbox().length], ["run", 0]);
  K.tick(2 * HOUR);
  assert.equal(K.getTask(b).state, "done");
  // 自動執行開著：不管那個開關，一定會自己解決
  clean();
  K.setSettings({ fix: false }); K.setAuto(true);
  const c = go("貨到了，點貨");
  K.stuck(c, "s1", "箱數對不上");
  assert.equal(K.getTask(c).steps[0].state, "run");
  // 打開開關的那一刻，現在卡住的馬上有人去看
  clean();
  K.setSettings({ fix: false });
  const d = go("貨到了，點貨");
  K.stuck(d, "s1", "箱數對不上");
  K.setSettings({ fix: true });
  assert.equal(K.getTask(d).steps[0].state, "run");
});

test("用說的也一樣：「不要一直要本人確認」全部放行；「卡住都自己解決」「卡住先跟我說」只管卡住怎麼辦", () => {
  for (const text of ["以後都同意", "以後都不要一直要本人確認", "以後不要一直問我", "以後都自動化", "以後交代的事都直接做完", "以後完全自動，不要再問我", "以後不用每次都要我點頭"]) {
    clean();
    const k = K.give(text).skill;
    assert.deepEqual([k?.effect, k?.kinds, K.isAuto()], ["auto", "all", true], text);
    assert.doesNotMatch(D.effectHint(k), /還是會先問/, `${text}：說明不能寫錯`);
  }
  // 講的是別的事：不能變成全部放行
  assert.deepEqual([D.detectSkill("以後不用每次都要我點頭").when, D.detectSkill("以後不用每次都要我點頭").then], ["每次", "不用每次都要我點頭"], "切開來意思會相反，所以整句留著");
  for (const text of ["以後不要同意退貨", "以後客人有問題都先問我", "以後不要一直傳訊息給客人", "以後別再問客人生日"]) { clean(); K.give(text); assert.equal(K.isAuto(), false, text); }
  const TALK = { "以後卡住都自己解決": true, "以後遇到問題，AI 互相幫忙解決": true, "以後 AI 互相合作自動排除問題": true, "以後有問題都自己想辦法處理": true, "以後卡住先跟我說": false, "以後遇到問題就先停下來等我看": false };
  for (const [text, fix] of Object.entries(TALK)) {
    clean();
    const k = K.give(text).skill;
    assert.deepEqual([k?.fix, k?.effect, K.isAuto()], [fix, "note", false], text);
    assert.equal(K.fixesItself(), fix, text);
    assert.match(D.effectHint(k), /卡住了/);
  }
  assert.equal(D.detectSkill("以後客人有問題都先問我").fix, undefined, "客人的問題，不是 bot 卡住");
  assert.equal(D.detectSkill("以後別再問客人生日").effect, "note", "是叫我不要問客人，不是不用問老闆");
  assert.deepEqual(D.splitSay("以後遇到問題，AI 互相幫忙解決，幫我查一下今天的訂單"), ["以後遇到問題，AI 互相幫忙解決", "幫我查一下今天的訂單"]);
});

test("卡住怎麼辦：後說的、後按的算數；規則說了「自己解決」，現在卡住的馬上有人去看；復原就回到原本", () => {
  K.setSettings({ fix: false });
  const id = go("貨到了，點貨");
  K.stuck(id, "s1", "箱數對不上");
  const got = K.give("以後卡住都自己解決");
  assert.deepEqual([K.fixesItself(), K.getTask(id).steps[0].state], [true, "run"]);
  K.undoRules(got.back);
  assert.equal(K.fixesItself(), false);
  K.give("以後卡住都自己解決"); K.give("以後卡住先跟我說");
  assert.equal(K.fixesItself(), false, "後說的算數");
  K.setSettings({ fix: true });
  assert.equal(K.fixesItself(), true, "在設定頁按了，說過相反的那一條就先關掉");
  assert.deepEqual(K.desk.get().skills.filter((k) => k.fix === false).map((k) => k.on), [false]);
  K.setSettings({ fix: false }); K.setAuto(true);
  assert.equal(K.fixesItself(), true, "自動執行開著，一定會自己解決");
});

test("能幫的 bot 都在忙：寫「等有空的 bot」，有空就去，不算卡住", () => {
  const busy = new Set(D.MODULES.map((m) => m.id).filter((id) => id !== "arrive"));
  assert.deepEqual(helpFor({ module: "arrive", why: "箱數對不上" }, { busy }), { wait: true });
  // 真的讓能幫的都忙：訂單、歸檔、報表、客服、找廠商各有一件在做
  const jobs = ["把合約存到雲端", "整理這個月的營收報表", "回覆小安的私訊", "找廠商問條件", "查一下小安的訂單"].map(go);
  const id = go("貨到了，點貨");
  K.stuck(id, "s1", "箱數對不上");
  const x = K.getTask(id).steps[0];
  assert.deepEqual([x.state, x.soon, K.inbox().length], ["stuck", true, 0], states(jobs[0]).join());
  assert.match(K.tree().branches[0].tasks.find((t) => t.id === id).nowText, /等有空的 bot 來一起解決/);
  K.tick(HOUR);
  assert.notEqual(K.getTask(id).steps[0].state, "stuck");
  K.tick(3 * HOUR);
  assert.equal(K.getTask(id).state, "done");
});

test("卡住的時候不會因此跳過「要先問你」：解決完，沒同意過的照樣等你", () => {
  const id = go("跟廠商叫貨 30 個");
  assert.equal(states(id)[0], "pool:wait");
  K.stuck(id, "s1", "廠商沒回應");
  K.tick(HOUR);
  assert.equal(states(id)[0], "pool:wait");
  K.approve(id, "s1");
  K.stuck(id, "s1", "廠商沒回應");
  K.tick(2 * HOUR);
  assert.equal(K.getTask(id).state, "done", "同意過的，解決完就接著做，不用再同意一次");
});

test("畫面上會看到的字：沒有簡體、沒有 undefined", () => {
  K.setAuto(true);
  for (const why of ["箱數對不上", "圖太大", "貼文被擋", "資料找不到", "連不上", "怪怪的", ""]) {
    const id = go("貨到了，點貨然後通知所有客人");
    K.stuck(id, "s1", why);
    const say = JSON.stringify([K.tree(), K.desk.get().feed.map((f) => f.text), K.desk.get().skills]);
    assert.ok(!SIMPLIFIED.test(say) && !/undefined|NaN|null」/.test(say), why);
    K.tick(HOUR);
  }
  for (const a of D.ASKS) for (const effect of ["auto", "ask"]) assert.ok(D.effectHint({ effect, kinds: [a.id], raw: a[effect] }).includes(a.text));
});
