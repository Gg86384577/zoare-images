// bot 區：每個 bot 現在在待命還是出動在外（正在做／等你同意／卡住／等著上場），每個案子派了幾個 bot、交代之後誰被點名
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as F from "../js/data/floor.js";
import * as C from "../js/data/crew.js";
import { MODULES } from "../js/data/dispatch.js";

const MIN = 60e3;
function clean() {
  C.resetCrew();
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
}
beforeEach(clean);
const floor = () => F.floorOf(K.desk.get());
const cases = () => F.casesOf(K.desk.get());
const bot = (id) => floor().bots.find((b) => b.id === id);
/** 交代一句話、按「照這樣做」，回傳那件事的 id */
function go(text) {
  const r = K.give(text);
  assert.ok(r.task, `「${text}」要排得出方案`);
  K.confirmPlan(r.task.id);
  return r.task.id;
}
const seed = (at = NOW) => { K.resetDesk(); K.desk.set({ clock: at, playing: false }); K.seedDesk(at); };

/** 不管資料長怎樣都要成立的事 */
function sane(f, label = "") {
  assert.deepEqual(f.bots.map((b) => b.id), C.seatOrder().map((b) => b.id), "照名單的順序");
  const c = f.counts;
  assert.equal(c.work + c.wait + c.stuck + c.next + c.idle + c.off + c.spare, c.total, `每個 bot 剛好在一區 ${label}`);
  assert.equal(c.total, C.listBots().length);
  assert.equal(c.out, c.work + c.wait + c.stuck + c.next);
  assert.equal(f.byAi.reduce((n, x) => n + x.total, 0), c.total, "每家 AI 的 bot 加起來就是全部");
  assert.equal(f.byAi.reduce((n, x) => n + x.work, 0), c.work);
  for (const z of F.OUT_ZONES) {
    assert.equal(f.zones[z].length, c[z], z);
    for (const b of f.zones[z]) {
      assert.equal(b.zone, z);
      assert.ok(b.job && b.job.taskId && b.job.stepId && b.job.title && b.job.note, `${b.name} 出動在外就要說得出在做哪件事 ${label}`);
      assert.ok(!/undefined|null|NaN/.test(b.job.note + b.job.title + b.job.text), `${b.name}：${b.job.note}`);
      assert.ok(K.getTask(b.job.taskId), "那件事真的存在");
      assert.ok(b.mods.includes(b.job.module), `${b.name} 手上的事是它負責的功能`);
    }
  }
  for (const b of f.bots) {
    if (!F.OUT_ZONES.includes(b.zone)) assert.equal(b.job, null, `${b.name} 沒出動就沒有手上的事`);
    if (b.zone === "work") for (const j of [b.job, ...b.also]) assert.ok(j.pct >= 0 && j.pct <= 100 && j.end > j.start, `${b.name} 進度 ${j.pct}`);
    else assert.equal(b.also.length, 0);
    assert.ok(b.more >= 0 && b.held >= 0);
  }
  assert.ok(f.line && !SIMPLIFIED.test(f.line + JSON.stringify(f.bots.map((b) => b.job?.note || ""))), "沒有簡體字");
}
/** 案子那一頁：跟 bot 那一頁說的是同一件事 */
function saneCases(list, label = "") {
  for (const c of list) {
    const t = K.getTask(c.id), cells = c.team.flat();
    assert.equal(cells.length, t.steps.length, `${label}「${t.title}」每一站都看得到`);
    assert.deepEqual(cells.map((x) => x.stepId), t.steps.map((x) => x.id), "順序不變");
    // 來幫忙解決問題的 bot 也算在這個案子裡（現在正在幫的、之前幫過的）
    const helped = t.steps.flatMap((x) => [...(x.fixed || []), ...(x.fix ? [x.fix] : [])]).map((f) => C.botOf(f.who).id);
    assert.equal(c.count.total, new Set([...cells.map((x) => x.bot.id), ...helped]).size, "同一個 bot 做兩站只算一個");
    for (const [i, x] of cells.entries()) assert.equal(x.help?.bot.id, t.steps[i].fix && t.steps[i].fix.who !== t.steps[i].module ? C.botOf(t.steps[i].fix.who).id : undefined, "有人來幫忙的那一格，兩個 bot 都看得到");
    assert.equal(c.count.run + c.count.wait + c.count.stuck + c.count.todo + c.count.done, c.count.total);
    assert.equal(c.count.byAi.reduce((n, x) => n + x.n, 0), c.count.total);
    assert.ok(c.pct >= 0 && c.pct < 100, `還在跑的案子進度 ${c.pct}`);
    for (const x of cells) { assert.ok(x.note && !/undefined|null|NaN/.test(x.note), `${t.title}：${x.note}`); assert.ok(x.ai && x.bot); }
  }
}

test("名單：預設 20 個 bot（Grok Bot 13、Claude 4、ChatGPT 2、Muse 1），一開始都在待命", () => {
  const f = floor();
  sane(f);
  assert.deepEqual(f.counts, { work: 0, wait: 0, stuck: 0, next: 0, idle: 20, off: 0, spare: 0, total: 20, out: 0 });
  assert.deepEqual(f.byAi.map((x) => [x.ai.name, x.total, x.work]), [["Grok Bot", 13, 0], ["Claude", 4, 0], ["ChatGPT", 2, 0], ["Muse", 1, 0]]);
  assert.equal(f.line, "現在沒有事在跑，20 個 bot 待命");
  K.toggleModule("stock");
  assert.equal(floor().line, "現在沒有事在跑，19 個 bot 待命、1 個關著");
  assert.equal(bot("stock").zone, "off");
  const b = C.saveBot({ name: "設計總監", ai: "chatgpt" });
  assert.equal(bot(b.id).zone, "spare", "還沒給它工作");
  sane(floor());
});

test("交代一件事：被點名的 bot 離開待命，第一個馬上開始做，後面的等著上場", () => {
  const r = K.give("客人在催了，馬上查小安那張訂單到哪了然後回覆客人");
  assert.deepEqual(C.teamOf(r.task).map((c) => c.bot.id), ["order", "cs"]);
  assert.equal(floor().counts.out, 0, "還沒按「照這樣做」：大家都還在待命");
  assert.equal(cases().length, 0, "草稿不算案子");
  K.confirmPlan(r.task.id);
  K.tick(MIN);
  const f = floor();
  sane(f);
  assert.deepEqual([bot("order").zone, bot("cs").zone], ["work", "next"]);
  assert.equal(bot("order").job.taskId, r.task.id);
  assert.match(bot("order").job.note, /^約 14:0\d 好$/);
  assert.equal(bot("cs").job.note, "接在「訂單」後面");
  assert.equal(f.counts.idle, 18);
  assert.equal(f.line, "派了 2 個 bot 出去：1 個正在做、1 個等著上場");
  // 訂單做完：客服接手，訂單回去待命
  K.tick(7 * MIN);
  assert.deepEqual([bot("order").zone, bot("cs").zone], ["idle", "work"]);
  K.tick(20 * MIN);
  const end = floor();
  sane(end);
  assert.equal(end.counts.out, 0);
  assert.equal(K.getTask(r.task.id).state, "done");
});

test("同一個案子兩個 bot 同時做：寫文案和做圖一起開工，發文等它們兩個", () => {
  const id = go("把這週新品寫文案、做宣傳圖，發到 FB 和 IG");
  K.tick(MIN);
  const f = floor();
  sane(f);
  assert.deepEqual(f.zones.work.map((b) => b.id).sort(), ["copy", "poster"]);
  assert.equal(bot("post").job.note, "接在「文案」「宣傳圖」後面");
  const [c] = cases();
  saneCases([c]);
  assert.equal(c.id, id);
  assert.deepEqual(c.team.map((stage) => stage.map((x) => x.module)), [["copy", "poster"], ["post"]]);
  assert.deepEqual([c.count.total, c.count.run, c.count.todo], [3, 2, 1]);
  assert.deepEqual(c.count.byAi.map((x) => `${x.ai.name} ${x.n}`), ["Grok Bot 1", "ChatGPT 2"]);
  assert.equal(C.teamText(K.getTask(id)), "3 個 bot・2 個正在做");
});

test("兩件不相干的事，bot 一起工作；同一個功能一次只做一件，另一件排在後面", () => {
  const a = go("對一下今天的匯款，沒對上的列給我");
  const b = go("整理上個月的營收報表");
  K.tick(MIN);
  let f = floor();
  sane(f);
  assert.deepEqual(f.zones.work.map((x) => x.id).sort(), ["recon", "report"]);
  assert.deepEqual([bot("recon").job.taskId, bot("report").job.taskId], [a, b]);
  const c = go("對一下昨天的匯款");
  K.tick(MIN);
  f = floor();
  sane(f);
  assert.equal(bot("recon").job.taskId, a, "先做完手上的");
  assert.equal(bot("recon").more, 1, "後面還有 1 件");
  assert.equal(cases().find((x) => x.id === c).team[0][0].note, "忙完手上的就接");
  K.tick(12 * MIN);
  assert.equal(bot("recon").job.taskId, c, "做完第一件，接著做第二件");
});

test("一個 bot 負責好幾個功能：同時做的都看得到，關掉其中一個不算整個關掉", () => {
  C.saveBot({ id: "copy", mods: ["copy", "poster"] });
  assert.equal(C.getBot("copy").mods.length, 2);
  const id = go("把這週新品寫文案、做宣傳圖，發到 FB 和 IG");
  K.tick(MIN);
  let f = floor();
  sane(f);
  assert.equal(f.counts.work, 1, "是同一個 bot，不是兩個");
  assert.equal(bot("copy").job.module, "copy");
  assert.deepEqual(bot("copy").also.map((x) => x.module), ["poster"]);
  assert.equal(bot("poster").zone, "spare", "功能被接走的 bot 還在名單上");
  const c = cases().find((x) => x.id === id);
  saneCases([c]);
  assert.deepEqual([c.count.total, c.count.run], [2, 1]);
  // 關掉宣傳圖：文案照做；有 1 站在等
  K.toggleModule("poster");
  f = floor();
  sane(f);
  assert.deepEqual([bot("copy").zone, bot("copy").off, bot("copy").held, bot("copy").also.length], ["work", false, 1, 0]);
  assert.equal(cases()[0].team[0][1].note, "這個功能關著");
  K.toggleModule("copy");
  assert.equal(bot("copy").zone, "off", "兩個功能都關掉才算關著");
});

test("要你同意的站：bot 停在「等你同意」，你點頭它才繼續；不能反悔的會標出來", () => {
  const id = go("跟廠商叫貨：湊單滿了的那一組");
  K.tick(MIN);
  const f = floor();
  sane(f);
  const p = bot("pool");
  assert.deepEqual([p.zone, p.job.hard], ["wait", true]);
  assert.match(p.job.note, /^等你同意：向廠商下單、付款$/);
  assert.equal(f.line, "派了 1 個 bot 出去：1 個等你同意");
  assert.equal(cases()[0].team[0][0].hard, true);
  K.tick(3 * HOUR);
  assert.equal(bot("pool").zone, "wait", "放再久也不會自己做");
  K.approve(id, p.job.stepId);
  K.tick(MIN);
  assert.equal(bot("pool").zone, "work");
  K.tick(30 * MIN);
  assert.equal(bot("pool").zone, "idle");
});

test("時間還沒到、安靜時段、被關掉：等著上場的 bot 說得出為什麼還沒開始", () => {
  go("明天早上 10 點把結單倒數圖發到 IG");
  K.tick(40 * MIN);
  let f = floor();
  sane(f);
  const up = f.bots.find((b) => b.zone === "next" && b.job.first);
  assert.ok(up, "輪到了，但時間還沒到");
  assert.match(up.job.note, /明天 \d\d:\d\d 開始/);
  // 關掉的：等它的站數看得到；打開就回去做
  clean();
  go("整理上個月的營收報表");
  K.toggleModule("report");
  K.tick(5 * MIN);
  f = floor();
  sane(f);
  assert.deepEqual([bot("report").zone, bot("report").held, bot("report").job], ["off", 1, null]);
  assert.equal(f.counts.out, 0);
  K.toggleModule("report");
  K.tick(MIN);
  assert.equal(bot("report").zone, "work");
  // 安靜時段：對外發的等到早上
  clean();
  K.desk.set({ clock: NOW + 9 * HOUR });        // 23:00
  go("把這週新品的文案發到 IG");
  K.tick(40 * MIN);
  const post = bot("post");
  assert.deepEqual([post.zone, post.job.first], ["next", true]);
  assert.match(post.job.note, /^安靜時段不對外發送，.*繼續$/);
});

test("示範資料：有問題的 bot 自己在解決、等你同意的不會顯示成待命；暫停的事不佔 bot", () => {
  seed();
  const f = floor();
  sane(f, "示範資料");
  saneCases(cases(), "示範資料");
  // 少一箱：到貨（Grok Bot）和來幫忙的歸檔（Claude）都在做，兩邊都說得出在幹嘛
  const [me, mate] = [bot("arrive"), bot("archive")];
  assert.notEqual(me.ai, mate.ai, "找另一家 AI 的來幫，換個腦袋看");
  assert.deepEqual([me.zone, me.job.help, me.job.text], ["work", false, "「歸檔」在幫「到貨」：翻出叫貨單，一箱一箱對"]);
  assert.match(me.job.fix, /少 1 箱/);
  assert.deepEqual([mate.zone, mate.job.help, mate.job.module, mate.job.text], ["work", true, "archive", "幫「到貨」翻出叫貨單，一箱一箱對"]);
  assert.match(me.job.note, /^約 \d\d:\d\d 解決$/);
  for (const it of K.inbox()) assert.ok(["wait", "stuck", "work"].includes(bot(C.botOf(it.step.module).id).zone), `${it.module.name} 有事等你，不會顯示成待命`);
  const load = K.moduleLoad();
  for (const b of f.bots) assert.equal(b.zone === "work", b.mods.some((m) => load[m].running), b.name);
  assert.ok(f.counts.work >= 2, "一打開就有好幾個 bot 同時在做");
  const list = cases();
  assert.ok(list[0].count.run > 0, "有 bot 正在做的案子排最前面");
  const idle = list.findIndex((c) => !c.count.run), last = list.map((c) => !!c.count.run).lastIndexOf(true);
  assert.ok(idle < 0 || idle > last);
  const running = f.zones.work[0], n = list.length;
  K.pause(running.job.taskId);
  assert.notEqual(bot(running.id).job?.taskId, running.job.taskId);
  assert.equal(cases().length, n - 1, "暫停的案子先不列");
  K.resume(running.job.taskId);
  assert.equal(cases().length, n);
});

test("沒有 bot 能幫的時候：卡住的那個說得出原因，也算在「卡住了」", () => {
  seed();
  K.setSettings({ fix: false });
  const t = K.desk.get().tasks.find((x) => x.steps[0].module === "arrive");
  K.stuck(t.id, "s1", "箱數跟叫貨單對不上，少 1 箱");
  const f = floor();
  sane(f, "自己解決關著");
  saneCases(cases(), "自己解決關著");
  assert.deepEqual([bot("arrive").zone, bot("arrive").job.note], ["stuck", "箱數跟叫貨單對不上，少 1 箱"]);
  assert.notEqual(bot("archive").job?.taskId, t.id, "來幫忙的回去做自己的事");
  assert.match(f.line, /1 個卡住/);
});

test("調度員點名的那句話：用你取的名字、說是哪一家的哪個 bot、哪一步會先問你", () => {
  const a = K.give("客人在催了，馬上查小安那張訂單到哪了然後回覆客人").task;
  assert.equal(F.rollCall(a), "調度員會派 2 個 bot 去做：Grok Bot 的「訂單」「客服」。急件排最前面。");
  const b = K.give("跟廠商叫貨：湊單滿了的那一組").task;
  assert.match(F.rollCall(b), /^調度員會派 1 個 bot 去做：Grok Bot 的「拼單」。.+，不能反悔的那一步會先問你。$/);
  C.nameChief("阿財");
  const c = K.give("把這週新品寫文案、做宣傳圖，發到 FB 和 IG").task;
  assert.match(F.rollCall(c), /^阿財會派 3 個 bot 去做：ChatGPT 的「文案」「宣傳圖」、Grok Bot 的「發文」。.+，要送出去之前會先問你。$/);
  assert.equal(F.rollCall({ steps: [] }), "");
  for (const t of [a, b, c]) assert.ok(!SIMPLIFIED.test(F.rollCall(t)));
});

test("放著跑一整天（示範資料＋固定排程）：每五分鐘，bot 頁和案子頁的資料都對得起來", () => {
  seed(NOW + 30123);
  C.saveBot({ id: "order", mods: ["order", "recon", "cs"] });          // 有一個 bot 包三個功能
  let peak = 0, most = 0;
  for (let i = 0; i < 24 * 12; i++) {
    K.tick(5 * MIN);
    const f = floor();
    sane(f, `第 ${i * 5} 分鐘`);
    saneCases(cases(), `第 ${i * 5} 分鐘`);
    peak = Math.max(peak, f.counts.work);
    most = Math.max(most, 0, ...cases().map((c) => c.count.run));
    if (i === 6) for (const it of K.inbox()) { if (it.kind === "approve") K.approve(it.task.id, it.step.id); }
  }
  assert.ok(peak >= 2, `一天裡最多同時 ${peak} 個 bot 在做`);
  assert.ok(most >= 2, `同一個案子最多同時 ${most} 個 bot 在做`);
});
