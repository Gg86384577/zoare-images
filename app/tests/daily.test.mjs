// 沒交代的時候，每天的事自己做：多久一次看用量、你交代的先做、用一句話調、畫面上的字
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, DAY, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as D from "../js/data/daily.js";
import * as C from "../js/data/crew.js";
import * as U from "../js/data/usage.js";
import * as H from "../js/data/handover.js";
import * as E from "../js/console/everyday.js";
import { sayChanges } from "../js/data/say.js";
import { takeDaily } from "../js/data/dailysay.js";
import { memory } from "../js/data/memory.js";
import { planTask, matchModules, MIN } from "../js/data/dispatch.js";
import { spoken } from "../js/data/say.js";
import { pctOf, spentOf, markOf } from "../js/data/floor.js";
import { sp } from "../js/core/format.js";

/** 調度台是空的，只有每天自動做的那四件 */
function start(at = NOW) {
  K.resetDesk(); C.resetCrew(); U.usage.reset(); memory.reset();
  K.openDesk(at); K.desk.set({ clock: at, playing: false }); D.layDaily(at);
}
beforeEach(() => start());
const row = (key) => D.listDaily().find((x) => x.r.daily === key), every = () => Object.fromEntries(D.listDaily().map((x) => [x.r.daily, x.pace.every]));
const rounds = (key) => K.desk.get().tasks.filter((t) => t.from === `d-${key}` && !["done", "cancelled"].includes(t.state));
/** 填一家的官方用量：這禮拜用了幾 %，幾天後重置 */
const used = (ai, n, days = 3) => { U.usage.set((s) => ({ ...s, looks: { ...s.looks, [ai]: [{ at: K.clockNow(), used: n, reset: K.clockNow() + days * DAY, cycle: "week" }] } })); D.replan(); };
/** 說一句話，照平常的樣子做 */
const say = (text) => { const got = H.handOver(text); if (got.task && got.alone) K.confirmPlan(got.task.id); return got; };

test("四件每天的事都放好；再打開不會多一份，以前的「早上海巡」換成它", () => {
  assert.deepEqual(D.listDaily().map((x) => [x.id, x.title, x.bot.name]), [["d-cs", "回客人的訊息", "客服"], ["d-patrol", "海巡找客人", "海巡"], ["d-order", "看訂單、對匯款", "訂單"], ["d-news", "看廠商新品", "找廠商"]]);
  assert.equal(D.layDaily(), false); assert.equal(D.listDaily().length, 4);
  K.desk.set((s) => ({ ...s, recurring: [{ id: "r4", title: "早上海巡", text: "早上海巡", rule: { kind: "daily", h: 9, m: 0, text: "每天 09:00" }, modules: ["patrol"], on: true, next: NOW + DAY }, ...s.recurring.filter((r) => r.daily !== "patrol")] }));
  assert.equal(D.layDaily(), true); assert.ok(!K.desk.get().recurring.some((r) => r.title === "早上海巡")); assert.equal(D.listDaily().length, 4);
  for (const d of D.DAILY) assert.deepEqual(planTask(d.title, { now: NOW }).steps.map((s) => s.module), d.mods, `「${d.title}」這句話，調度員要派給同樣的功能`);
});

test("沒交代任何事，過一整天：回客人最常做、再來是海巡；半夜不做；動態一件一行，不洗版", () => {
  start(new Date(2026, 11, 22, 0, 5).getTime());
  const seen = new Map();
  for (let i = 0; i < 24 * 12 - 2; i++) { K.tick(5 * MIN); for (const t of K.desk.get().tasks) if (t.round) seen.set(t.id, [t.from.slice(2), new Date(t.at).getHours()]); }
  const n = {}, hours = [...seen.values()].map(([k, h]) => { n[k] = (n[k] || 0) + 1; return h; });
  assert.ok(n.cs > n.patrol && n.patrol > n.order && n.order > n.news && n.news >= 3, JSON.stringify(n)); assert.ok(n.cs >= 40 && n.patrol >= 14, JSON.stringify(n));
  assert.ok(Math.min(...hours) >= 8 && Math.max(...hours) < 23, "早上 8 點到晚上 11 點");
  assert.deepEqual(D.listDaily().map((x) => x.n), [n.cs, n.patrol, n.order, n.news], "畫面上的次數就是真的做了幾次");
  assert.equal(K.desk.get().feed.length, 4); assert.ok(K.desk.get().feed.some((f) => f.text === `回客人的訊息：今天做了 ${n.cs} 次`)); assert.equal(K.inbox().length, 0); assert.ok(K.desk.get().tasks.length <= 12, "做完的舊的收掉，不會越積越多");
});

test("你交代的事永遠先做：同一個 bot 手上是每天自動做的，先讓開，做完再回來接著做", () => {
  K.tick(6 * MIN); const mine = () => rounds("cs")[0]; assert.equal(mine()?.steps[0].state, "run");
  const got = say("回覆阿美的訊息，跟對方說明天會出貨"), id = got.task.id; K.tick(1000);
  assert.equal(K.getTask(id).steps[0].module, "cs"); assert.equal(K.getTask(id).steps[0].state, "run", "馬上開始"); assert.equal(mine().steps[0].state, "todo", "每天自動做的先讓開");
  for (let i = 0; i < 60 && K.getTask(id).state !== "done"; i++) K.tick(MIN);
  assert.equal(K.getTask(id).state, "done"); K.tick(MIN); assert.equal(mine()?.steps[0].state, "run", "接著做");
});

test("看用量：快不夠的先少做別的，回客人、海巡最多只慢一半；還很多就多做；沒填照平常", () => {
  assert.deepEqual(every(), { cs: 20, patrol: 60, order: 120, news: 240 }); assert.deepEqual(D.usageWhy().need.map((a) => a.name), ["Grok Bot", "Muse"], "請他去填");
  used("grok", 86); const slow = every(); assert.deepEqual([slow.cs, slow.patrol], [30, 60], "Muse 沒填，海巡照平常"); assert.ok(slow.order >= 240 && slow.news >= 480, JSON.stringify(slow));
  assert.ok(/^Grok Bot 用得比較快，看訂單、看新品先少做，回客人還是常做，撐到.+重置$/.test(D.usageWhy().rows[0].text), D.usageWhy().rows[0].text);
  used("grok", 10, 2); used("muse", 12, 2); const fast = every(); assert.ok(fast.cs < 20 && fast.patrol < 60, JSON.stringify(fast)); assert.ok(fast.cs >= 10 && fast.patrol >= 30, "再快客人也會煩");
  D.setPace("save"); assert.ok(every().cs > fast.cs); D.setPace("more"); assert.deepEqual([every().cs, every().patrol], [10, 30]);
});

test("用完了：先停，重置後自己接著做；有別家的專案能做，就先換它", () => {
  used("muse", 100, 2); const x = row("patrol"); assert.equal(x.state, "stop"); assert.ok(/^Muse 用完了，.+重置後自己接著做$/.test(x.pace.why), x.pace.why);
  K.tick(3 * HOUR); assert.equal(row("patrol").n, 0, "這段時間不做"); assert.ok(row("cs").n > 3, "別的照做");
  const b = C.checkIn({ ai: "claude", kind: "project", name: "找批發客人", about: "海巡、找在找貨源的人" }).bot; assert.ok(b.also.includes("patrol"));
  assert.equal(row("patrol").pace.state, "swap"); K.tick(HOUR); const t = K.desk.get().tasks.find((y) => y.from === "d-patrol"); assert.equal(t.steps[0].bot, b.id); assert.ok(row("patrol").n >= 1);
  start(); used("muse", 100, 2); K.tick(2 * DAY + 3 * HOUR); assert.ok(row("patrol").n >= 1, "重置了，自己接著做");
});

test("自己選多久一次、幾點到幾點：照你說的；改回「看用量」就又自己調", () => {
  used("grok", 86); D.setEvery("d-order", 60); assert.equal(row("order").pace.every, 60); assert.equal(row("order").pace.why, "照你說的"); assert.ok(E.everyPicks("d-order").find((p) => p.min === 60).on);
  D.setEvery("d-order", 0); assert.ok(row("order").pace.every >= 240); assert.ok(E.everyPicks("d-order").find((p) => p.min === 0).on);
  D.setHours("d-cs", 0, 24); K.tick(11 * HOUR); const n = row("cs").n; K.tick(4 * HOUR); assert.ok(row("cs").n > 3, `半夜也在做（${n}）`); assert.ok(E.hourPicks("d-cs").find((h) => h.on).t === "整天都做");
  D.setDaily(false); const was = K.desk.get().tasks.length; K.tick(6 * HOUR); assert.ok(K.desk.get().tasks.filter((t) => t.round && t.at > K.clockNow() - 5 * HOUR).length === 0, "整個關掉就不動"); assert.ok(was >= 0); assert.ok(D.listDaily().every((x) => x.state === "off"));
});

test("用一句話調：老闆自己說的那句、多做少做、不要自動、幾點到幾點；復原就跟沒說過一樣", () => {
  const same = () => JSON.stringify([K.desk.get().settings.daily, K.desk.get().settings.pace || "fit", D.listDaily().map((x) => [x.r.on, x.r.own || 0, x.r.lean || 1, x.r.rule.every, x.r.rule.open, x.r.rule.close])]);
  const cases = [
    ["在我沒分配時也要依照用量自動把我每天的事情執行（比如海巡、回客服用更高頻率執行）", () => D.dailyOn() && every().cs === 10 && every().patrol === 30 && every().order === 120],
    ["海巡多做幾次", () => every().patrol === 30], ["回客人勤一點", () => every().cs === 10], ["看新品不用那麼常", () => every().news === 480], ["不要自動海巡了", () => !row("patrol").on && row("cs").on],
    ["回客人做到晚上十二點", () => row("cs").r.rule.close === 24], ["半夜也要回客人", () => row("cs").r.rule.open === 0], ["晚上十點以後不要海巡", () => row("patrol").r.rule.close === 22], ["省著用", () => D.paceNow().id === "save"], ["每天自動做的先關掉", () => !D.dailyOn()],
    ["海巡早上十點到晚上八點每45分鐘一次", () => row("patrol").pace.every === 45 && row("patrol").r.rule.open === 10 && row("patrol").r.rule.close === 20],
  ];
  for (const [text, ok] of cases) {
    start(); if (/沒分配/.test(text)) K.setSettings({ daily: false });
    const was = same(), got = say(text); assert.ok(!got.task, `「${text}」是在調整，不是一件要做的事`); assert.ok(ok(), `「${text}」：${same()}`);
    const said = sayChanges(got, { now: K.clockNow() }); assert.ok(said.length && said.every((x) => x.text && !SIMPLIFIED.test(x.text + x.hint)), text); H.takeBack(got); assert.equal(same(), was, `「${text}」按復原`);
  }
  for (const t of ["海巡要多做幾次嗎？", "客人多一點", "幫我海巡找日文的客人", "寫一篇貼文（發到 FB）", "以後自動回客人"]) assert.equal(takeDaily(t).turns.length, 0, `「${t}」不是在調這個`);
  assert.deepEqual([takeDaily("（海巡多做幾次）幫我寫文案").rest, takeDaily("幫我寫文案（海巡多做幾次）").rest], ["幫我寫文案", "幫我寫文案"], "剩下的那句照樣交代");
});

test("「不要發文」「先停一下」講的不是每天自動做的；講到海巡才會動到它", () => {
  K.tick(6 * MIN); say("以後不要發文"); assert.ok(D.listDaily().every((x) => x.on)); assert.ok(!K.desk.get().tasks.some((t) => t.round && ["paused", "cancelled"].includes(t.state)));
  say("今天不要海巡"); K.tick(3 * HOUR); assert.equal(row("patrol").n, 0); assert.ok(row("patrol").r.on, "只有今天，不是以後都不要"); assert.ok(row("cs").n > 2); K.tick(20 * HOUR); assert.ok(row("patrol").n >= 1, "隔天自己恢復");
});

test("畫面上的字：每一種狀態都說得清楚，沒有奇怪的數字，中文和英數之間有空格", () => {
  const look = (when) => {
    const all = [E.everyRows().map((r) => [r.title, r.gap, r.line, r.why]), E.everyPace(), E.everyLine().text, E.everyNote(), ...D.listDaily().map((x) => [E.everyFacts(x.id), E.everyPicks(x.id).map((p) => p.t), E.hourPicks(x.id).map((p) => p.t)])].map((x) => JSON.stringify(x, (k, v) => (["bot", "ai", "id", "taskId", "st", "icon"].includes(k) ? undefined : v)));
    for (const t of all) { assert.ok(!/undefined|NaN|null|Infinity|1970/.test(t), `${when}：${t}`); assert.ok(!SIMPLIFIED.test(t), `${when}：${t}`); assert.equal(t, sp(t), `${when}：空格`); }
  };
  look("剛打開"); assert.equal(E.everyRows()[0].line, "下一次 14:01"); K.tick(6 * MIN); look("正在做"); assert.equal(E.everyRows()[0].line, "正在做第 1 次");
  K.tick(5 * HOUR); look("做了一陣子"); assert.ok(/^回客人 \d+、海巡 \d+、看訂單 \d+/.test(E.everyLine().text), E.everyLine().text);
  used("grok", 86); used("muse", 100, 2); for (let i = 0; i < 40 && row("patrol").state === "run"; i++) K.tick(MIN); look("快不夠、用完"); assert.equal(E.everyRows()[1].gap, "先停一下"); D.setEvery("d-cs", 30); D.setPace("more"); look("自己選"); D.setDaily(false); look("關掉"); assert.equal(E.everyRows().length, 0); assert.equal(E.everyLine().on, false);
});

test("現在做一次：不等下一次的時間，馬上排一件急的；正在做的不會多排，功能關著先說，按了復原就收回", () => {
  const busy = () => K.desk.get().tasks.filter((t) => t.now === "d-patrol" && !["done", "cancelled"].includes(t.state)), next = () => row("patrol").r.next, was = next();
  const dry = D.dailyNow("d-patrol", { dry: true }); assert.ok(dry.made && !busy().length, "先看看：什麼都沒動"); assert.match(E.nowSay(dry), /這就去海巡/);
  const got = D.dailyNow("d-patrol"); assert.equal(busy().length, 1); assert.equal(got.made.priority.level, "P3"); assert.equal(got.made.priority.urgent, true); assert.ok(next() >= was && next() >= K.clockNow() + row("patrol").pace.every * MIN, "平常那一次往後排，不會馬上又做一次");
  assert.match(K.desk.get().feed[0].text, /現在就做：/); const again = D.dailyNow("d-patrol"); assert.ok(again.busy && !again.made); assert.equal(busy().length, 1); assert.match(E.nowSay(again), /正在做|已經排好/);
  K.cancel(got.made.id); assert.equal(busy().length, 0); K.toggleModule("patrol", false); const shut = D.dailyNow("d-patrol"); assert.ok(shut.shut && !shut.made); assert.match(E.nowSay(shut), /關著/); assert.equal(D.dailyNow("沒有這件"), null);
});
test("「去看新品」「有沒有新貨」：是去看廠商；講的是新品的文案、照片、賣得怎樣，就不是", () => {
  for (const t of ["去看新品", "看一下有沒有新品", "幫我查一下今天的新品", "檢查新品", "看看有沒有新貨"]) assert.deepEqual(matchModules(t), ["vendor"], t);
  for (const t of ["幫我看新品賣得怎麼樣", "幫我看新品的照片", "看新品的貼文", "看新品到貨了沒", "整理新品", "找新品的尺寸"]) assert.ok(!matchModules(t).includes("vendor"), t);
});
test("唸出來的字：括號、直線、NT$、2–3 都換成用講的；真的 AI 在做的，寫做了多久，不寫做到幾成", () => {
  assert.equal(spoken("「發文」｜等你同意", "NT$1,200，2–3 週"), spoken("發文，等你同意", "1,200 元，2 到 3 週")); assert.ok(!/[「」｜–]|NT\$/.test(spoken("「A」｜NT$30 1–2 天")));
  const at = NOW, step = { start: at, end: at + 10 * MIN }; assert.equal(pctOf(step, at + 5 * MIN), 50); assert.equal(pctOf({ ...step, lease: at + 30 * MIN }, at + 5 * MIN), null);
  assert.deepEqual([0, 5, 59, 60, 125].map((m) => spentOf(at, at + m * MIN)), ["剛剛", "5 分", "59 分", "1 小時", "2 小時"]); assert.equal(markOf({ pct: null, start: at }, at + 7 * MIN), "7 分"); assert.equal(markOf({ pct: 42, start: at }, at), "42%");
});
