// 調度台：說了日子的規矩。「這禮拜不要發文」「過年期間不要群發」「下個月開始退款不用問我」——到那幾天才算，過了自己恢復
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES, banOf, periodText, whenText, isOn, effectHint } from "../js/data/dispatch.js";
import { understand, readBack } from "../js/data/say.js";
import { handOver, takeBack } from "../js/data/handover.js";

const HOUR = 3600e3, at = (m, d, h = 0, y = 2026) => new Date(y, m - 1, d, h).getTime(), NOW = at(12, 24, 10);      // 2026/12/24（四）10:00
const clean = (auto = true) => { K.resetDesk(); M.memory.reset(); K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], skills: [], recurring: [], modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) }); K.setAuto(auto); };
beforeEach(() => clean());
const goto = (t) => { while (K.clockNow() < t) K.tick(Math.min(t - K.clockNow(), 6 * HOUR)); };
const rule = (word) => K.desk.get().skills.find((k) => k.name.includes(word));
/** 現在交代這件事，會不會先問 */
const asks = (job) => understand(job, { ...K.desk.get(), tasks: [] }, K.clockNow()).task.steps.some((s) => s.gate);
const POST = "把新品發到 IG", BLAST = "把特價訊息群發給全部客人", BACK = "退款 800 元給小美", BUY = "跟廠商叫貨 30 個吊飾";

test("說的是哪幾天：算得出從哪天到哪天；一直都算的、每個禮拜的、講時段的不歸這裡管", () => {
  for (const [say, from, until] of [
    ["今天不要發文", 0, at(12, 25)], ["今天不要再發文了", 0, at(12, 25)], ["明天不要發文", at(12, 25), at(12, 26)], ["後天不要群發", at(12, 26), at(12, 27)], ["這禮拜不要發文", 0, at(12, 28)], ["這禮拜天不要發文", at(12, 27), at(12, 28)],
    ["下禮拜不要叫貨", at(12, 28), at(1, 4, 0, 2027)], ["下禮拜開始不要叫貨", at(12, 28), 0], ["這個月不要付款給廠商", 0, at(1, 1, 0, 2027)], ["下個月不要群發", at(1, 1, 0, 2027), at(2, 1, 0, 2027)],
    ["發文先停三天", 0, at(12, 27)], ["暫停發文一個禮拜", 0, at(12, 31)], ["12/25 到 1/3 不要叫貨", at(12, 25), at(1, 4, 0, 2027)], ["月底前不要退款", 0, at(1, 1, 0, 2027)],
    ["過年期間不要群發", at(2, 5, 0, 2027), at(2, 11, 0, 2027)], ["過年前不要叫貨", 0, at(2, 5, 0, 2027)], ["聖誕節不要發文", at(12, 25), at(12, 26)], ["跨年不要群發", at(12, 31), at(1, 2, 0, 2027)], ["元旦不要出貨", at(1, 1, 0, 2027), at(1, 2, 0, 2027)], ["中秋節不要叫貨", at(9, 15, 0, 2027), at(9, 16, 0, 2027)],
  ]) {
    const b = banOf(say, NOW);
    assert.ok(b?.rule?.never, `${say}：是「不要做」`);
    assert.deepEqual([b.from || 0, b.until || 0], [from, until], `${say}：${periodText(b)}`);
  }
  for (const say of ["以後不要發文", "每個禮拜天不要發文", "晚上十點後不要發文", "這禮拜幫我發文", "這禮拜不要忘記發文", "明天不要忘了出貨", "今天發文了嗎", "不要發文"]) assert.equal(banOf(say, NOW), null, say);
});

test("到了那幾天真的停、過了自己恢復；自動執行開著也一樣", () => {
  for (const [say, job, ...days] of [
    ["這禮拜不要發文", POST, [NOW, true], [at(12, 27, 20), true], [at(12, 28, 10), false]],
    ["明天不要群發", BLAST, [NOW, false], [at(12, 25, 10), true], [at(12, 26, 10), false]],
    ["過年期間不要群發", BLAST, [NOW, false], [at(2, 4, 10, 2027), false], [at(2, 5, 10, 2027), true], [at(2, 10, 20, 2027), true], [at(2, 11, 10, 2027), false]],
    ["12/25 到 1/3 不要叫貨", BUY, [NOW, false], [at(12, 25, 10), true], [at(1, 3, 20, 2027), true], [at(1, 4, 10, 2027), false]],
    ["下禮拜開始不要叫貨", BUY, [NOW, false], [at(12, 28, 10), true], [at(1, 20, 10, 2027), true]],
  ]) {
    clean(); handOver(say);
    for (const [t, want] of days) { goto(t); assert.equal(asks(job), want, `${say}，${new Date(t).toLocaleString("zh-TW")}`); }
  }
});

test("排在那一天才做的，交代的時候就看得出來會先問；別天的照做", () => {
  handOver("這禮拜天不要發文");
  assert.equal(asks("禮拜天早上十點把新品發到 IG"), true);
  assert.equal(asks("禮拜六早上十點把新品發到 IG"), false);
});

test("一句話帶著別的：不要的那幾天、也不要的另一種、要做的事，各歸各的", () => {
  const u = (say) => understand(say, K.desk.get(), NOW), names = (say) => u(say).skills.map((k) => `${k.name}／${periodText(k)}`);
  assert.deepEqual(names("這禮拜不要發文，也不要群發"), ["不要發文／到 12 月 27 號為止", "不要群發／到 12 月 27 號為止"]);
  assert.deepEqual(names("這禮拜不要發文，下禮拜再發"), ["不要發文／到 12 月 27 號為止"]);
  assert.deepEqual(names("明天放假，不要出貨"), ["不要出貨／12 月 25 號那天"]);
  assert.deepEqual(names("過年我們公休，不要叫貨"), ["不要叫貨／2 月 5 號到 2 月 10 號"]);
  const two = u("這禮拜不要發文，幫我查一下今天的訂單");
  assert.deepEqual([two.skills.length, two.kind, two.task.raw], [1, "job", "幫我查一下今天的訂單"]);
  for (const say of ["這禮拜不要發文，下禮拜再發", "這禮拜不要發文，大家都在放假", "明天放假，不要出貨", "每個禮拜天不要發文", "每天晚上不要群發"]) assert.equal(u(say).task, null, `${say}：不會多一件事`);
});

test("一直都不要的，不會被「這禮拜不要」蓋掉；日子不一樣的各算各的", () => {
  handOver("以後不要群發"); handOver("這禮拜不要群發"); goto(at(1, 5, 10, 2027));
  assert.equal(asks(BLAST), true, "本來就一直不發的，過了這禮拜還是不發");
  clean(); handOver("明天不要發文"); handOver("這禮拜天不要發文");
  goto(at(12, 25, 10)); assert.equal(asks(POST), true); goto(at(12, 26, 10)); assert.equal(asks(POST), false); goto(at(12, 27, 10)); assert.equal(asks(POST), true); goto(at(12, 28, 10)); assert.equal(asks(POST), false);
});

test("還沒到日子的規矩：看起來是開著的，寫得出哪幾天；關掉再打開，日子照舊；按復原就沒了", () => {
  const got = handOver("過年期間不要群發"), id = rule("群發").id, now = () => K.getSkill(id);
  assert.deepEqual([isOn(now()), now().on, whenText(now())], [true, false, "2 月 5 號到 2 月 10 號"]);
  K.toggleSkill(id); assert.deepEqual([isOn(now()), whenText(now())], [false, "2 月 5 號到 2 月 10 號"], "關掉了，還看得到是哪幾天");
  goto(at(2, 6, 10, 2027)); assert.equal(asks(BLAST), false, "關掉的，到了也不會自己打開");
  clean(); handOver("過年期間不要群發"); const k = rule("群發").id; K.toggleSkill(k); K.toggleSkill(k);
  assert.deepEqual([isOn(K.getSkill(k)), whenText(K.getSkill(k)), asks(BLAST)], [true, "2 月 5 號到 2 月 10 號", false], "再打開，不會變成現在就開始");
  goto(at(2, 6, 10, 2027)); assert.equal(asks(BLAST), true);
  goto(at(2, 12, 10, 2027)); assert.equal(isOn(K.getSkill(k)), false, "過了就關著"); assert.equal(asks(BLAST), false);
  K.toggleSkill(k); assert.deepEqual([isOn(K.getSkill(k)), whenText(K.getSkill(k)), asks(BLAST)], [true, "每次", true], "過期了又打開：變成一直都算");
  clean(); const g = handOver("這禮拜不要發文"); assert.equal(asks(POST), true); takeBack(g); assert.equal(asks(POST), false); assert.equal(rule("不要發文"), undefined);
  assert.ok(got.skills.length);
});

test("編輯那一條：可以改成一直都算；只改名字的，日子不會不見", () => {
  handOver("這禮拜不要發文"); const id = rule("不要發文").id;
  K.editSkill(id, { name: "先不要發文" }); assert.equal(whenText(K.getSkill(id)), "到 12 月 27 號為止");
  K.editSkill(id, { always: true }); assert.equal(whenText(K.getSkill(id)), "每次"); goto(at(1, 5, 10, 2027)); assert.equal(asks(POST), true);
  clean(); handOver("過年期間不要群發"); const k = rule("群發").id; K.editSkill(k, { always: true }); assert.deepEqual([K.getSkill(k).on, asks(BLAST)], [true, true], "還沒開始的，改成一直都算就是現在開始");
});

test("放行也可以只有幾天：這禮拜都直接做、下個月開始不用問", () => {
  clean(false); handOver("這禮拜發文都直接發，不用問我"); assert.equal(asks(POST), false); goto(at(12, 28, 10)); assert.equal(asks(POST), true, "過了這禮拜，照平常先問");
  clean(false); handOver("下個月開始退款不用問我"); assert.equal(asks(BACK), true); goto(at(1, 1, 10, 2027)); assert.equal(asks(BACK), false);
});

test("說回來的字：寫得出是哪幾天、不會兩種都說「每次」；停了事又記了規矩的，說幾件事", () => {
  const say = (t) => { const u = understand(t, K.desk.get(), NOW); return readBack(u, K.desk.get(), NOW); };
  assert.deepEqual([say("這禮拜不要發文").title, say("這禮拜不要發文").note], ["不要發文", "到 12 月 27 號為止：不會去做；真的要做，一定先問你。開著自動執行也一樣"]);
  assert.match(say("過年期間不要群發").note, /^2 月 5 號到 2 月 10 號：/);
  K.confirmPlan(handOver("把這件外套的照片發到 IG").task.id); assert.equal(say("這禮拜不要發文").title, "2 件事，都照你說的改好了");
  assert.match(effectHint({ ...understand("這禮拜不要發文", K.desk.get(), NOW).skills[0] }), /^到 12 月 27 號為止：/);
});

test("存檔裡的日子壞掉了：當作沒寫日子，照樣打得開", () => {
  K.desk.load({ ...K.desk.get(), skills: [{ id: "a", effect: "ask", kinds: ["post"], never: true, scope: ["post"], name: "不要發文", then: "不要發文", raw: "不要發文", from: "昨天", until: null, held: NaN }, { id: "b", effect: "ask", kinds: ["blast"], scope: ["blast"], name: "x", then: "x", raw: "x", until: at(12, 30) }] });
  assert.deepEqual(K.desk.get().skills.map((k) => [k.from, k.until, k.held]), [[undefined, undefined, undefined], [undefined, at(12, 30), undefined]]);
  K.tick(HOUR);
});
