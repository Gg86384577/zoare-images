// 機器人區：每個機器人現在在待命區還是出動在外（工作中／等你同意／卡住／排隊等上場），交代之後誰被點名
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as F from "../js/data/floor.js";
import { MODULES, LANES, getModule } from "../js/data/dispatch.js";

const MIN = 60e3;
function clean() {
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
}
beforeEach(clean);
const floor = () => F.floorOf(K.desk.get());
const bot = (id) => floor().bots.find((b) => b.id === id);
/** 交代一句話、按「照這樣做」，回傳那件事的 id */
function go(text) {
  const r = K.give(text);
  assert.ok(r.task, `「${text}」要排得出方案`);
  K.confirmPlan(r.task.id);
  return r.task.id;
}
/** 不管資料長怎樣都要成立的事 */
function sane(f, label = "") {
  assert.equal(f.bots.length, MODULES.length, label);
  assert.deepEqual(f.bots.map((b) => b.id), F.SEATS, "照座位順序");
  const c = f.counts;
  assert.equal(c.work + c.wait + c.stuck + c.next + c.idle + c.off, MODULES.length, `每個機器人剛好在一區 ${label}`);
  assert.equal(c.out, c.work + c.wait + c.stuck + c.next);
  for (const z of F.OUT_ZONES) {
    assert.equal(f.zones[z].length, c[z], z);
    for (const b of f.zones[z]) {
      assert.equal(b.zone, z);
      assert.ok(b.job && b.job.taskId && b.job.stepId && b.job.title && b.job.note, `${b.name} 出動在外就要說得出在做哪件事 ${label}`);
      assert.ok(!/undefined|null|NaN/.test(b.job.note + b.job.title + b.job.text), `${b.name}：${b.job.note}`);
      assert.ok(K.getTask(b.job.taskId), "那件事真的存在");
    }
  }
  for (const b of f.bots) {
    if (b.zone === "idle" || b.zone === "off") assert.equal(b.job, null, `${b.name} 在座位上就沒有手上的事`);
    if (b.zone === "work") assert.ok(b.job.pct >= 0 && b.job.pct <= 100 && b.job.end > b.job.start, `${b.name} 進度 ${b.job.pct}`);
    assert.ok(b.more >= 0 && b.held >= 0);
    if (!b.off) assert.equal(b.held, 0);
  }
  assert.ok(f.line && !SIMPLIFIED.test(f.line + JSON.stringify(f.bots.map((b) => b.job?.note || ""))), "沒有簡體字");
}

test("座位：19 個機器人照「客人、貨與單、內容、數字與檔案」排，位子固定", () => {
  assert.equal(F.SEATS.length, MODULES.length);
  assert.equal(new Set(F.SEATS).size, MODULES.length, "一個機器人一個位子");
  const lanes = F.SEATS.map((id) => getModule(id).lane);
  assert.deepEqual([...new Set(lanes)], Object.keys(LANES), "同一類坐在一起，順序跟模組頁一樣");
  assert.deepEqual(F.SEATS.slice(0, 3), ["cs", "quote", "member"], "客人這一類：客服、報價、會員");
  const f = floor();
  sane(f);
  assert.deepEqual(f.counts, { work: 0, wait: 0, stuck: 0, next: 0, idle: 19, off: 0, total: 19, out: 0 });
  assert.equal(f.line, "現在沒有事在跑，19 個機器人都在待命");
  K.toggleModule("stock");
  assert.equal(floor().line, "現在沒有事在跑，18 個機器人待命、1 個關著");
  assert.equal(bot("stock").zone, "off");
});

test("交代一件事：被點名的機器人離開待命區，第一個馬上開始做，後面的排隊等上場", () => {
  const r = K.give("客人在催了，馬上查小安那張訂單到哪了然後回覆客人");
  assert.deepEqual(F.crewOf(r.task).map((c) => c.id), ["order", "cs"]);
  assert.equal(floor().counts.out, 0, "還沒按「照這樣做」：大家都還在待命區");
  K.confirmPlan(r.task.id);
  K.tick(MIN);
  const f = floor();
  sane(f);
  assert.deepEqual([bot("order").zone, bot("cs").zone], ["work", "next"]);
  assert.deepEqual(f.zones.work.map((b) => b.id), ["order"]);
  assert.equal(bot("order").job.taskId, r.task.id);
  assert.match(bot("order").job.note, /^約 14:0\d 好$/);
  assert.equal(bot("cs").job.note, "接在「訂單」後面");
  assert.equal(f.counts.idle, 17);
  assert.equal(f.line, "派了 2 個機器人出去：1 個正在做、1 個排隊等上場");
  // 訂單做完：客服接手，訂單回座位
  K.tick(7 * MIN);
  assert.deepEqual([bot("order").zone, bot("cs").zone], ["idle", "work"]);
  // 全部做完：都回待命區
  K.tick(20 * MIN);
  const end = floor();
  sane(end);
  assert.equal(end.counts.out, 0);
  assert.equal(K.getTask(r.task.id).state, "done");
});

test("同時做：兩件不相干的事，兩個機器人一起工作；同一個機器人一次只做一件，另一件排在它後面", () => {
  const a = go("對一下今天的匯款，沒對上的列給我");
  const b = go("整理上個月的營收報表");
  K.tick(MIN);
  let f = floor();
  sane(f);
  assert.deepEqual(f.zones.work.map((x) => x.id).sort(), ["recon", "report"]);
  assert.equal(f.counts.work, 2, "兩個機器人同時在做");
  assert.deepEqual([bot("recon").job.taskId, bot("report").job.taskId], [a, b]);
  // 再來一件也要對帳的：對帳機器人手上有事，新的那一站排在它後面
  const c = go("對一下昨天的匯款");
  K.tick(MIN);
  f = floor();
  sane(f);
  assert.equal(bot("recon").zone, "work");
  assert.equal(bot("recon").job.taskId, a, "先做完手上的");
  assert.equal(bot("recon").more, 1, "後面還排 1 站");
  K.tick(12 * MIN);
  assert.equal(bot("recon").job.taskId, c, "做完第一件，接著做第二件");
});

test("要你同意的站：機器人停在「等你同意」，你點頭它才繼續；不能反悔的會標出來", () => {
  const id = go("跟廠商叫貨：湊單滿了的那一組");
  K.tick(MIN);
  let f = floor();
  sane(f);
  const p = bot("pool");
  assert.equal(p.zone, "wait");
  assert.equal(p.job.hard, true);
  assert.match(p.job.note, /^等你同意：向廠商下單、付款$/);
  assert.equal(f.counts.wait, 1);
  assert.equal(f.line, "派了 1 個機器人出去：1 個等你同意");
  assert.equal(K.inbox().length, 1);
  K.tick(3 * HOUR);
  assert.equal(bot("pool").zone, "wait", "放再久也不會自己做");
  K.approve(id, p.job.stepId);
  K.tick(MIN);
  assert.equal(bot("pool").zone, "work");
  K.tick(30 * MIN);
  assert.equal(bot("pool").zone, "idle");
});

test("時間還沒到、安靜時段、被關掉：排隊的那一站說得出為什麼還沒開始", () => {
  // 指定時間
  go("明天早上 10 點把結單倒數圖發到 IG");
  K.tick(40 * MIN);
  let f = floor();
  sane(f);
  const waiting = f.zones.next.concat(f.zones.wait);
  assert.ok(waiting.length >= 1);
  const firstUp = f.bots.find((b) => b.zone === "next" && b.job.first);
  assert.ok(firstUp, "有一個機器人輪到了，但時間還沒到");
  assert.match(firstUp.job.note, /明天 \d\d:\d\d 開始/);
  assert.ok(!/undefined/.test(firstUp.job.note));
  // 關掉的機器人：留在座位上（關著），等它的站數看得到；打開就回去排隊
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
  // 安靜時段：對外發的機器人等到早上
  clean();
  K.desk.set({ clock: NOW + 9 * HOUR });        // 23:00
  go("把這週新品的文案發到 IG");
  K.tick(40 * MIN);
  const post = bot("post");
  if (post.zone === "next" && post.job.first) assert.match(post.job.note, /安靜時段不對外發送，.*繼續/);
});

test("卡住的機器人排在「卡住了」，寫得出原因；暫停的事不佔機器人", () => {
  K.seedDesk(NOW);            // seeded: true 時不會重灌，所以先清掉
  K.resetDesk();
  K.desk.set({ clock: NOW, playing: false });
  K.seedDesk(NOW);
  const f = floor();
  sane(f, "示範資料");
  assert.equal(bot("arrive").zone, "stuck");
  assert.match(bot("arrive").job.note, /箱數/);
  // 示範資料裡：等你同意的每一站，那個機器人都不在待命區
  for (const it of K.inbox()) assert.ok(["wait", "stuck", "work"].includes(bot(it.step.module).zone), `${it.module.name} 有事等你，不會顯示成待命`);
  // 正在做的跟「模組忙不忙」那一份資料一致
  const load = K.moduleLoad();
  for (const b of f.bots) assert.equal(b.zone === "work", !!load[b.id].running, b.name);
  assert.ok(f.counts.work >= 2, "示範資料一打開就有好幾個機器人同時在做");
  // 暫停一件正在做的事：它的機器人回座位
  const running = f.zones.work[0];
  K.pause(running.job.taskId);
  assert.notEqual(bot(running.id).job?.taskId, running.job.taskId);
  K.resume(running.job.taskId);
});

test("調度員點名的那句話：派誰、多急、哪一步會先問你", () => {
  const a = K.give("客人在催了，馬上查小安那張訂單到哪了然後回覆客人").task;
  assert.equal(F.rollCall(a), "調度員會派「訂單」「客服」去做，急件排最前面。");
  const b = K.give("跟廠商叫貨：湊單滿了的那一組").task;
  assert.match(F.rollCall(b), /^調度員會派「拼單」去做，.+。不能反悔的那一步會先問你。$/);
  const c = K.give("把這週新品寫文案、做宣傳圖，發到 FB 和 IG").task;
  assert.deepEqual(F.crewOf(c).map((x) => x.name), ["文案", "宣傳圖", "發文"]);
  assert.match(F.rollCall(c), /^調度員會派「文案」「宣傳圖」「發文」去做，.+。要送出去之前會先問你。$/);
  assert.equal(F.rollCall({ steps: [] }), "");
  for (const t of [a, b, c]) assert.ok(!SIMPLIFIED.test(F.rollCall(t)));
});

test("放著跑一整天（示範資料＋固定排程）：每一分鐘機器人區的資料都對得起來", () => {
  K.resetDesk();
  K.desk.set({ clock: NOW + 30123, playing: false });
  K.seedDesk(NOW + 30123);
  let peak = 0;
  for (let i = 0; i < 24 * 12; i++) {
    K.tick(5 * MIN);
    const f = floor();
    sane(f, `第 ${i * 5} 分鐘`);
    peak = Math.max(peak, f.counts.work);
    // 一個機器人一次只做一件：工作中的機器人不重複
    assert.equal(new Set(f.zones.work.map((b) => b.id)).size, f.zones.work.length);
    if (i === 6) for (const it of K.inbox()) { if (it.kind === "approve") K.approve(it.task.id, it.step.id); }
  }
  assert.ok(peak >= 2, `一天裡最多同時 ${peak} 個機器人在做`);
});
