// 調度台：「這禮拜不要發文」說的時候已經在做的、每天固定會做的——到日子過了自己接著做，不會停在那裡沒人管，也不會補發兩次
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES, nextWork } from "../js/data/dispatch.js";
import { handOver, takeBack } from "../js/data/handover.js";

const HOUR = 3600e3, at = (m, d, h = 0, y = 2026) => new Date(y, m - 1, d, h).getTime(), NOW = at(12, 24, 10);      // 2026/12/24（四）10:00
const clean = (auto = true) => { K.resetDesk(); M.memory.reset(); K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], skills: [], recurring: [], feed: [], modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) }); K.setAuto(auto); };
beforeEach(() => clean());
const goto = (t) => { while (K.clockNow() < t) K.tick(Math.min(t - K.clockNow(), HOUR)); };
const start = (say) => { const g = handOver(say); if (g.task && K.getTask(g.task.id)?.state === "draft") K.confirmPlan(g.task.id); return g; };
const job = (say) => { const id = start(say).task.id; return () => K.getTask(id); };
const mods = (t) => t.steps.map((s) => s.module).join(">");
/** 固定排程開出來的那幾件 */
const runs = () => K.desk.get().tasks.filter((t) => t.from).sort((a, b) => a.at - b.at), daily = () => K.desk.get().recurring[0];
const POST = "把新品發到 IG", BACK = "退款 800 元給小美";

test("正在做的，說了那幾天不要：先停著，日子過了自己接著做；自動執行開著就做完，沒開的停下來等你", () => {
  const post = job(POST), back = job(BACK);
  handOver("這禮拜不要發文");
  assert.deepEqual([post().state, !!post().held, back().state === "paused"], ["paused", true, false], "只停發文那一件");
  goto(at(12, 27, 23)); assert.equal(post().state, "paused"); assert.equal(back().state, "done");
  goto(at(12, 28, 12)); assert.deepEqual([post().state, !!post().held], ["done", false]);
  clean(false); const slow = job(POST); handOver("這禮拜不要發文"); assert.equal(slow().state, "paused");
  goto(at(12, 28, 12)); assert.equal(slow().state, "waiting", "沒開自動執行：接著做，做到要發出去那一步停下來等你");
});

test("那條規矩關掉、拿掉、收回：馬上接著做；收回的時候，本來在做的就接著做", () => {
  for (const undo of [(g) => K.toggleSkill(g.skills[0].id), (g) => K.removeSkill(g.skills[0].id), (g) => takeBack(g)]) {
    clean(); const post = job(POST), g = handOver("這禮拜不要發文"); assert.equal(post().state, "paused");
    undo(g); K.tick(6 * HOUR); assert.equal(post().state, "done", String(undo));
  }
});

test("留到日子過了再做的，後來又說全部先停：就不會自己又做起來", () => {
  const post = job(POST); handOver("這禮拜不要發文"); handOver("全部先停");
  goto(at(12, 29, 12)); assert.equal(post().state, "paused");
});

test("每天固定發文：不要的那幾天跳過，過了照常發，一天一篇，不會補發", () => {
  start("每天早上九點發一篇新品到 IG");
  handOver("這禮拜不要發文");
  assert.equal(nextWork(daily(), K.desk.get().skills).at, at(12, 28, 9), "下一次是 28 號");
  goto(at(12, 28, 8)); assert.equal(runs().length, 0);
  goto(at(12, 30, 8)); assert.deepEqual(runs().map((t) => [new Date(t.at).getDate(), t.state]), [[28, "done"], [29, "done"]]);
});

test("過年期間不要：前一天照做、那幾天跳過、過完照常", () => {
  start("每天早上九點對帳"); handOver("過年期間不要對帳"); goto(at(2, 13, 0, 2027));
  const days = runs().map((t) => new Date(t.at)).filter((d) => d.getMonth() === 1).map((d) => d.getDate());
  assert.deepEqual(days, [1, 2, 3, 4, 11, 12]);
});

test("一個禮拜一次、一個月一次的：不是跳過，留到日子過了再做", () => {
  start("每週五早上九點付貨款給阿明 12000 元");
  handOver("明天不要付款給廠商"); goto(at(12, 25, 20));
  assert.deepEqual(runs().map((t) => t.state), ["paused"]);
  goto(at(12, 26, 12)); assert.deepEqual(runs().map((t) => t.state), ["done"]);
});

test("一次做好幾件的：只有不要的那一件不做，其他照做", () => {
  start("每天早上九點對帳，然後發一篇新品到 IG");
  handOver("明天不要發文"); goto(at(12, 26, 20));
  assert.deepEqual(runs().map((t) => [mods(t), t.state]), [["recon", "done"], ["recon>copy>post", "done"]]);
  clean(); start("每天早上九點海巡，然後發一篇新品到 IG"); handOver("明天不用海巡"); goto(at(12, 26, 20));
  assert.deepEqual(runs().map((t) => mods(t)), ["copy>post", "patrol>copy>post"]);
  const seen = (every, no) => { clean(); start(every); handOver(no); const w = nextWork(daily(), K.desk.get().skills); return [new Date(w.at).getDate(), w.skip?.then || "", w.off ? `${w.off.how} ${w.off.ban.then}` : ""]; };
  assert.deepEqual(seen("每天早上九點對帳，然後發一篇新品到 IG", "這禮拜不要發文"), [25, "", "part 不要發文"], "畫面上看得出那一次會少做哪一樣");
  assert.deepEqual(seen("每天早上九點發一篇新品到 IG", "這禮拜不要發文"), [28, "不要發文", ""]);
  assert.deepEqual(seen("每週五早上九點付貨款給阿明 12000 元", "明天不要付款給廠商"), [25, "", "hold 不要付款給廠商"]);
});

test("做出來是要拿去發的：前面那樣不做了，就不會空空的發出去", () => {
  start("每天早上九點整理報表發到群組"); handOver("明天不用給我報表"); goto(at(12, 26, 20));
  assert.deepEqual(runs().map((t) => [new Date(t.at).getDate(), mods(t), t.state]), [[26, "report>copy>post", "done"]]);
});

test("平常就不用問的事（海巡、報表、對帳、做圖）：說了不要，就不會自己去做；你另外交代的照做，不會再問一次", () => {
  const old = job("幫我海巡同行社團找客源"), g = handOver("這禮拜不要海巡");
  assert.equal(old().state, "paused");
  assert.match(g.skills[0].name, /不要海巡/);
  const again = job("幫我海巡一下 Threads"); K.tick(6 * HOUR); assert.equal(again().state, "done"); assert.equal(old().state, "paused");
  goto(at(12, 28, 12)); assert.equal(old().state, "done");
  for (const [every, no, want] of [
    ["每天早上九點整理報表", "以後不用給我報表", "off"], ["每天早上九點海巡同行社團", "以後不要海巡了", "off"], ["每天早上九點寫一篇文案", "以後不用寫文案", "off"], ["每天早上九點更新匯率", "以後不用更新匯率", "off"],
    ["每天早上九點海巡，然後發一篇新品到 IG", "以後不要海巡", "copy>post"], ["每天早上九點寫文案做圖發到 IG", "以後不要做圖", "copy>post"], ["每天早上九點對帳，然後發一篇新品到 IG", "以後不要發文", "recon"],
  ]) {
    clean(); start(every); handOver(no); goto(at(12, 25, 20));
    assert.equal(daily().on === false ? "off" : runs().map(mods).join(), want, `${every} ＋ ${no}`);
  }
});

test("要先問你的事：那幾天另外交代，還是先問；過了那幾天照平常", () => {
  handOver("這禮拜不要發文"); const post = job(POST); K.tick(6 * HOUR); assert.equal(post().state, "waiting");
  goto(at(12, 28, 10)); const later = job(POST); K.tick(6 * HOUR); assert.equal(later().state, "done");
});
