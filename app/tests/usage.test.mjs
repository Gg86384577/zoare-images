// 每月 AI 用量：一件只記一次、換人改名不改以前的數字、台灣的月份、官方數字、建議、月報
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as K from "../js/data/console.js";
import * as C from "../js/data/crew.js";
import * as U from "../js/data/usage.js";
import { MODULES, MIN, HOUR, DAY } from "../js/data/dispatch.js";
import { contrast } from "../js/data/palette.js";
import boot from "../js/console/boot.js";
import { cutSay } from "../js/console/usesay.js";
import { sp } from "../js/core/format.js";
import { SIMPLIFIED } from "./helpers.mjs";

/** 台灣時間 → 毫秒 */
const tw = (y, m, d, h = 12, min = 0) => Date.UTC(y, m - 1, d, h - 8, min);
const NOW = tw(2026, 12, 23, 14);
let n = 0;

/** 全部回到一開始；調度台是空的、從 now 開始數 */
function start(now = NOW) {
  K.resetDesk(); C.resetCrew(); U.usage.reset();
  K.desk.set({ clock: now, playing: false, seeded: true, rev: 1, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
  U.collect();
}
/** 調度台上做完一站（end 做完的時間） */
function did(module, end = K.clockNow(), minutes = 10) {
  const id = `t${(n += 1)}`;
  K.desk.set((s) => ({ ...s, clock: Math.max(s.clock, end), rev: s.rev + 1, tasks: [{ id, title: id, state: "done", doneAt: end, steps: [{ id: "s1", module, state: "done", start: end - minutes * MIN, end, minutes }] }, ...s.tasks] }));
  U.collect();
  return id;
}
const saved = () => JSON.parse(JSON.stringify(U.usage.get()));

test("組出來的句子：中文和英文、數字之間留一個空格，本來就有的不會變兩個", () => {
  assert.equal(sp("湊單組 J1這 3 筆訂單"), "湊單組 J1 這 3 筆訂單");
  assert.equal(sp("昨天 09:02放的"), "昨天 09:02 放的");
  assert.equal(sp("大約今天 05:19做完"), "大約今天 05:19 做完");
  assert.equal(sp("湊到 69% 了，提醒Nina結帳？"), "湊到 69% 了，提醒 Nina 結帳？");
  assert.equal(sp("布丁媽的 NT$10,044"), "布丁媽的 NT$10,044");
  assert.equal(U.sp, sp, "用量頁用的是同一個");
});
const ai = (r, id) => r.ais.find((a) => a.id === id);
/** 填一個官方數字：用掉幾 %、幾天後重置（每週） */
const look = (id, pct, days, now = K.clockNow()) => U.saveLook(id, { pct, reset: U.nextReset({ in: days }, now), cycle: "week" }, now);
/** 這個月從頭數到現在：Grok 每天對帳、接案、客服，Claude 每天型錄，ChatGPT 每天文案 */
function busyMonth(now = NOW) {
  start(tw(2026, 12, 1, 0));
  for (let d = 1; d < 23; d++) { did("recon", tw(2026, 12, d), 20); did("cs", tw(2026, 12, d), 60); did("gig", tw(2026, 12, d), 40); did("catalog", tw(2026, 12, d), 30); did("copy", tw(2026, 12, d), 30); }
  K.desk.set({ clock: now });
}
const oneOwner = () => { for (const m of MODULES) assert.equal(C.listBots().filter((b) => b.mods.includes(m.id)).length, 1, `${m.name} 要剛好一個 bot`); };

beforeEach(() => start());

test("大標題的換行點：旁邊有空白的地方不能再放一個（Chrome 排大標題時整頁會當掉），字一個都不少", () => {
  const show = (parts) => cutSay(parts).map((line) => line.map((x) => (x === null ? "|" : x.b ? `[${x.b}]` : x)).join(""));
  assert.deepEqual(show([["這個月"], [" ChatGPT", true], [" 做了"], [" 2 件", true]]), ["這個月 [ChatGPT] 做了 [2 件]"]);
  assert.deepEqual(show([["這個月"], ["大家", true], ["都很忙，照這樣到"], [" 12/31 ", true], ["剛好"]]), ["這個月|[大家]|都很忙，", "照這樣到 [12/31] 剛好"]);
  assert.deepEqual(show("還沒看過，按一下填"), ["還沒看過，", "按一下填"]);
  const said = [];
  did("copy", NOW, 1); said.push(U.monthReport().headline.parts);                          // 只有一家做過事
  did("recon", NOW, 90); look("grok", 88, 4); look("chatgpt", 20, 2);
  const r = U.monthReport(); said.push(r.headline.parts); for (const t of r.tips) if (t.text) said.push(t.text);
  U.seedUsage(); for (const key of U.listMonths()) said.push(U.monthReport(key).headline.parts);
  assert.ok(said.length >= 9);
  const side = (x) => (x ? x.b || x : "");
  for (const parts of said) for (const line of cutSay(parts)) line.forEach((x, i) => { if (x === null) assert.ok(!/ $/.test(side(line[i - 1])) && !/^ /.test(side(line[i + 1])), JSON.stringify(line)); });
  for (const parts of said) assert.equal(cutSay(parts).flat().map((x) => (x === null ? "" : x.b || x)).join(""), typeof parts === "string" ? parts : parts.map(([t]) => t).join(""), "字要一樣");
});

/* ---------- 數 ---------- */

test("做完一站記一次：再數幾遍、關掉重開都不會重複", () => {
  did("recon", NOW, 12);
  did("copy", NOW, 9);
  assert.equal(U.collect(), 0);
  U.usage.load(saved());                                   // 關掉再打開
  assert.equal(U.collect(), 0);
  const r = U.monthReport();
  assert.equal(r.total.jobs, 2);
  assert.equal(r.total.minutes, 21);
  assert.deepEqual([ai(r, "grok").jobs, ai(r, "claude").jobs, ai(r, "chatgpt").jobs], [1, 0, 1]);
});

test("真的交代一件事跑完：每一站都記到，時間照實際的開始和結束", () => {
  const r = K.give("對一下今天的匯款，然後整理報表");
  K.confirmPlan(r.task.id);
  let last = -1;
  const off = K.desk.subscribe((s) => { if (s.rev !== last) { last = s.rev; U.collect(); } });
  K.tick(6 * HOUR);
  off();
  const done = K.desk.get().tasks.flatMap((t) => t.steps).filter((x) => x.state === "done");
  assert.ok(done.length >= 2, "有做完的站");
  const m = U.monthReport();
  assert.equal(m.total.jobs, done.length);
  assert.equal(m.total.minutes, done.reduce((a, x) => a + Math.round((x.end - x.start) / MIN), 0));
  assert.equal(m.counted, done.length);
  assert.equal(m.demo, false);
});

test("時鐘走一格、內容沒變：什麼都不寫", () => {
  did("recon");
  let writes = 0;
  const off = U.usage.subscribe(() => { writes += 1; });
  K.tick(3 * MIN);
  U.collect(); U.collect();
  off();
  assert.equal(writes, 0);
});

test("第一次打開、重設示範資料：裡面本來就做完的不算，已經數到的留著", () => {
  U.usage.reset(); K.resetDesk();
  assert.equal(K.seedDesk(NOW), true);
  assert.equal(U.collect({ fresh: true }), 0);
  assert.equal(U.monthReport().total.jobs, 0);
  did("recon");
  assert.equal(U.monthReport().total.jobs, 1);
  K.resetDesk(); U.collect();                              // 調度台設定裡的「重設」：先清空，再放示範
  K.seedDesk(NOW); U.collect();
  assert.equal(U.monthReport().total.jobs, 1, "重設調度台不會重複數，也不會把用量弄不見");
  did("copy");
  assert.equal(U.monthReport().total.jobs, 2, "重設之後新做的照樣算");
});

test("退回重做的那一站，重做一次就再算一次（真的又做了一遍）", () => {
  const id = did("poster", NOW);
  const again = (x, patch) => { K.desk.set((s) => ({ ...s, rev: s.rev + 1, tasks: s.tasks.map((t) => (t.id === id ? { ...t, steps: [{ ...t.steps[0], ...patch }] } : t)) })); return U.collect(); };
  assert.equal(again(id, { state: "todo", start: undefined, end: undefined }), 0);
  assert.equal(again(id, { state: "done", start: NOW + 5 * MIN, end: NOW + 25 * MIN }), 1);
  assert.equal(U.monthReport().total.jobs, 2);
});

test("調度台把舊的事收掉，數字不會少；記號也跟著收，不會越積越多", () => {
  for (let i = 0; i < 40; i++) did("cs", NOW + i * MIN);
  assert.equal(U.monthReport().total.jobs, 40);
  K.desk.set((s) => ({ ...s, rev: s.rev + 1, tasks: s.tasks.slice(0, 3) }));
  U.collect();
  assert.equal(U.monthReport().total.jobs, 40);
  assert.equal(U.usage.get().seen.length, 3);
});

/* ---------- 換人、改名、拿掉 ---------- */

test("功能換人之後，以前做的還是算原本那個 AI", () => {
  did("recon", NOW, 30);
  C.moveModule("recon", "archive");                        // 換給 Claude 底下的 bot
  did("recon", NOW + HOUR, 30);
  const r = U.monthReport();
  assert.equal(ai(r, "grok").jobs, 1);
  assert.equal(ai(r, "claude").jobs, 1);
  assert.deepEqual(r.bots.map((b) => b.id).sort(), ["archive", "recon"]);
});

test("整個 bot 換到別的 AI，之前的用量留在原本的 AI 那邊", () => {
  did("cs", NOW, 8);
  C.setBotAi("cs", "claude");
  did("cs", NOW + HOUR, 8);
  const r = U.monthReport();
  assert.deepEqual([ai(r, "grok").jobs, ai(r, "claude").jobs], [1, 1]);
  assert.equal(r.bots.length, 1, "同一個 bot 併成一列");
  assert.deepEqual(r.bots[0].ais, ["grok", "claude"]);
});

test("改名：畫面寫現在的名字；看以前的月份會註明當時叫什麼", () => {
  did("recon", NOW);
  C.saveAi({ id: "grok", name: "阿克" });
  C.saveBot({ id: "recon", name: "帳房" });
  let r = U.monthReport();
  assert.equal(ai(r, "grok").name, "阿克");
  assert.equal(ai(r, "grok").was, "");
  assert.equal(r.bots[0].name, "帳房");
  K.desk.set({ clock: tw(2027, 1, 5) });
  r = U.monthReport("2026-12");
  assert.equal(ai(r, "grok").name, "阿克");
  assert.equal(ai(r, "grok").was, "Grok Bot");
  assert.equal(r.bots[0].was, "對帳");
});

test("拿掉 bot、拿掉 AI：那個月的數字還在，認得出是誰，而且標成已經拿掉", () => {
  did("copy", NOW, 15);
  did("poster", NOW, 20);
  const b = C.listBots("chatgpt").map((x) => x.id), was = C.botOf("poster"), look = [was.look, was.mat];
  C.removeBot(b[0], "recon"); C.removeBot(b[1], "recon"); C.removeAi("chatgpt");
  const r = U.monthReport(), x = ai(r, "chatgpt");
  assert.equal(x.jobs, 2);
  assert.equal(x.name, "ChatGPT");
  assert.equal(x.gone, true);
  assert.equal(x.color, "mint");
  assert.equal(r.ais.at(-1).id, "chatgpt", "拿掉的排在最後面");
  assert.ok(r.bots.every((y) => y.gone && y.name));
  assert.ok(look && r.bots.every((y) => y.look && y.mat), "它的角色也記著，不會變成別人的樣子");
  assert.deepEqual([r.bots[0].look, r.bots[0].mat], look);
  oneOwner();
});

test("新加的 AI：馬上出現在這個月，還沒做事就是 0", () => {
  const a = C.saveAi({ name: "新來的", color: "pink", shape: "hex" });
  did("recon");
  const x = ai(U.monthReport(), a.id);
  assert.equal(x.jobs, 0);
  assert.equal(x.look, null);
  assert.equal(x.team, 0);
});

/* ---------- 月份 ---------- */

test("月份照台灣時間切：12/31 23:59 是 12 月，過了午夜是 1 月", () => {
  assert.equal(U.monthKey(tw(2026, 12, 31, 23, 59)), "2026-12");
  assert.equal(U.monthKey(tw(2027, 1, 1, 0, 0)), "2027-01");
  assert.equal(U.monthKey(Date.UTC(2026, 11, 31, 16, 0)), "2027-01", "UTC 還在 12/31，台灣已經是 1/1");
  start(tw(2026, 12, 31, 20));
  did("recon", tw(2026, 12, 31, 23, 59));
  did("recon", tw(2027, 1, 1, 0, 1));
  assert.equal(U.monthReport("2026-12").total.jobs, 1);
  assert.equal(U.monthReport("2027-01").total.jobs, 1);
  assert.deepEqual(U.listMonths(), ["2026-12", "2027-01"]);
});

test("跟上個月比：只跟上個月同一天、同一個時間以前的比", () => {
  start(tw(2026, 11, 1, 0));
  for (let d = 1; d <= 30; d++) for (let i = 0; i < 2; i++) did("recon", tw(2026, 11, d, 6));     // 上個月每天 2 件
  for (let d = 1; d <= 10; d++) for (let i = 0; i < 3; i++) did("recon", tw(2026, 12, d, 6));     // 這個月每天 3 件
  const now = tw(2026, 12, 11, 0), c = U.monthReport("2026-12", { now }).total.change;
  assert.equal(c.was, 20, "上個月前 10 天是 20 件，不是整個月的 60 件");
  assert.equal(c.pct, 50);
  assert.equal(c.dir, "up");
  assert.equal(c.text, "比上個月同期多 50%");
  assert.deepEqual([c.big, c.small], ["多 50%", "比上個月同期"]);
  const past = U.monthReport("2026-11", { now });
  assert.equal(past.total.change.text, "", "再前面沒有資料，就不要硬比");
});

test("月初、還沒從頭數過的月份都不拿來比", () => {
  start(tw(2026, 11, 20));
  did("recon", tw(2026, 11, 25));
  did("recon", tw(2026, 12, 5));
  assert.match(U.monthReport("2026-12", { now: tw(2026, 12, 10) }).total.change.text, /11\/20 才開始數/);
  start(tw(2026, 11, 1, 0));
  did("recon", tw(2026, 11, 25));
  did("recon", tw(2026, 12, 1));
  assert.match(U.monthReport("2026-12", { now: tw(2026, 12, 2) }).total.change.text, /剛開始/);
});

test("只留 13 個月，再久以前的收掉", () => {
  start(tw(2025, 1, 5));
  for (let m = 0; m < 20; m++) did("recon", tw(2025, 1 + m, 5));
  const keys = Object.keys(U.usage.get().months).sort();
  assert.equal(keys.length, 13);
  assert.equal(keys.at(-1), "2026-08");
  assert.equal(keys[0], "2025-08");
  assert.ok(JSON.stringify(U.usage.get()).length < 60000);
});

test("示範時間跑到下個月，重設回現在：未來的月份收掉，這個月的一件不少", () => {
  did("recon", NOW);
  did("recon", tw(2026, 12, 30));
  did("recon", tw(2027, 1, 3));
  K.resetDesk(); U.collect();
  K.seedDesk(NOW); U.collect();
  assert.deepEqual(U.listMonths(NOW), ["2026-12"]);
  const r = U.monthReport("2026-12", { now: NOW });
  assert.equal(r.total.jobs, 2);
  assert.equal(U.usage.get().months["2026-12"].real.days.grok.length, 23, "還沒到的日子併進今天");
  assert.equal(U.usage.get().months["2026-12"].real.days.grok.reduce((a, b) => a + b, 0), 2);
});

test("時間往回跳的時候，他自己填的不會不見：官方數字離重置一樣久、月費從這個月算、換過的還能復原", () => {
  const later = tw(2027, 1, 3);
  K.desk.set({ clock: later });
  look("claude", 40, 3, later);
  U.saveFee("claude", 650, later);
  const old = C.botOf("recon").id;
  U.applyMove({ module: "recon", from: old, to: C.listBots("claude")[0].id }, later);
  K.resetDesk(); U.collect();
  K.seedDesk(NOW); U.collect();
  const x = ai(U.monthReport(undefined, { now: NOW }), "claude");
  assert.equal(x.look.used, 40);
  assert.equal(x.look.reset - NOW, tw(2027, 1, 6) - later, "一樣是三天後重置");
  assert.equal(x.fee, 650);
  assert.equal(U.undoMove(NOW), true);
  assert.equal(C.botOf("recon").id, old);
});

/* ---------- 示範數字 ---------- */

test("示範數字：前五個月加這個月，每次都一樣，標成示範，只放一次", () => {
  assert.equal(U.seedUsage(NOW), true);
  const a = JSON.stringify(U.usage.get().months);
  assert.equal(U.seedUsage(NOW), false);
  assert.equal(JSON.stringify(U.usage.get().months), a);
  assert.deepEqual(U.listMonths(NOW), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  start(); U.seedUsage(NOW);
  assert.equal(JSON.stringify(U.usage.get().months), a, "同一份名單、同一天，數字一樣");
  for (const k of U.listMonths(NOW)) { const r = U.monthReport(k, { now: NOW }); assert.equal(r.demo, true); assert.equal(r.counted, 0); assert.ok(r.total.jobs > 100); }
  const r = U.monthReport();
  assert.ok(r.ais.every((x) => x.look.demo && x.feeDemo), "官方 % 和月費也標成示範");
  assert.ok(r.ais.every((x) => x.look.used < 97), "不會拿真的帳號的數字來當示範");
});

test("示範會從上次放到的地方接著放：跟一次放完一樣，中間換過人也不會改到前面的", () => {
  const later = tw(2026, 12, 29, 16), demo = () => U.usage.get().months["2026-12"].demo;
  U.seedUsage(later);
  const once = JSON.stringify(demo());
  start(); U.seedUsage(NOW);
  for (const t of [NOW + HOUR, NOW + DAY, later]) assert.equal(U.seedUsage(t), false);
  assert.deepEqual(demo().days, JSON.parse(once).days);
  start(); U.seedUsage(NOW);
  const cell = (id) => Object.values(demo().rows[id] || {}).reduce((n, b) => n + (b.copy?.[0] || 0), 0), had = cell("chatgpt");
  C.moveModule("copy", C.listBots("claude")[0].id);
  U.seedUsage(later);
  assert.equal(cell("chatgpt"), had, "換人之前做的還是原本那一家");
  assert.ok(cell("claude") > 0);
});

test("隔了一個月再打開：示範接得上，不會變成這個月突然少做很多", () => {
  U.seedUsage(NOW);
  const later = tw(2027, 1, 20, 23);
  U.seedUsage(later);
  const r = U.monthReport(undefined, { now: later });
  assert.equal(r.key, "2027-01");
  assert.equal(r.demo, true);
  assert.ok(Math.abs(r.total.change.pct) < 30, r.total.change.text);
  assert.equal(U.usage.get().months["2026-12"].demo.days.grok.length, 31, "上個月剩下的日子也補滿");
  start(); U.seedUsage(NOW); U.showDemo(false);
  U.seedUsage(later);
  assert.equal(U.usage.get().months["2027-01"], undefined, "示範收起來的時候不用再放");
});

test("上個月是示範、這個月是真的數到的：不拿來比", () => {
  U.seedUsage(NOW);
  const later = tw(2027, 1, 8);
  did("recon", tw(2027, 1, 6));
  const c = U.monthReport(undefined, { now: later }).total.change;
  assert.equal(c.dir, "");
  assert.match(c.text, /示範/);
});

test("真的數到的加在示範上面；示範收起來就只剩真的", () => {
  U.seedUsage(NOW);
  const before = U.monthReport().total.jobs;
  did("recon", NOW, 12);
  const r = U.monthReport();
  assert.equal(r.total.jobs, before + 1);
  assert.equal(r.counted, 1);
  U.showDemo(false);
  const real = U.monthReport();
  assert.deepEqual([real.total.jobs, real.total.minutes, real.demo], [1, 12, false]);
  assert.ok(real.ais.every((x) => x.look === null && x.fee === null));
  assert.deepEqual(U.listMonths(), ["2026-12"]);
  U.showDemo(true);
  assert.equal(U.monthReport().total.jobs, before + 1);
});

test("示範照當時的名單產生：AI 換過、只剩一家都放得出來", () => {
  for (const b of [...C.listBots("claude"), ...C.listBots("chatgpt"), ...C.listBots("muse")]) C.setBotAi(b.id, "grok");
  C.removeAi("claude"); C.removeAi("chatgpt"); C.removeAi("muse");
  U.seedUsage(NOW);
  const r = U.monthReport();
  assert.deepEqual(r.ais.map((a) => a.id), ["grok"]);
  assert.equal(r.ais[0].share, 100);
  assert.match(r.headline.text, /Grok Bot/);
  assert.ok(!r.tips.some((t) => t.kind === "move"), "只有一家，沒有別人可以換");
});

test("過期的示範官方數字會換新的，自己填的不會動", () => {
  U.seedUsage(NOW);
  look("claude", 40, 2, NOW);
  const later = NOW + 9 * DAY;
  U.seedUsage(later);
  const r = U.monthReport(undefined, { now: later });
  assert.notEqual(ai(r, "grok").look.state, "stale");
  assert.equal(ai(r, "claude").look.state, "stale");
  assert.equal(ai(r, "claude").look.used, 40);
});

/* ---------- 數字要兜得起來 ---------- */

test("加總對得上：bot 加起來是 AI，AI 加起來是全部，佔比剛好 100%，趨勢最後一根是這個月", () => {
  U.seedUsage(NOW);
  did("recon", NOW, 12);
  C.moveModule("gig", "report");
  did("gig", NOW, 33);
  for (const key of U.listMonths()) {
    const r = U.monthReport(key), sum = (xs, k) => xs.reduce((a, x) => a + x[k], 0);
    assert.equal(sum(r.ais, "jobs"), r.total.jobs, key);
    assert.equal(sum(r.ais, "minutes"), r.total.minutes);
    assert.equal(sum(r.ais, "share"), 100);
    assert.equal(sum(r.bots, "jobs"), r.total.jobs);
    for (const a of r.ais) { assert.equal(sum(a.bots, "jobs"), a.jobs); assert.equal(sum(a.bots, "minutes"), a.minutes); }
    const col = r.trend.find((t) => t.key === key);
    assert.equal(col.jobs, r.total.jobs);
    assert.equal(sum(col.parts, "jobs"), col.jobs);
    const m = U.usage.get().months[key], days = [m.real, m.demo].flatMap((b) => Object.values(b.days).flat()).reduce((a, b) => a + b, 0);
    assert.equal(days, r.total.jobs, "每天的加起來也是同一個數字");
  }
});

test("佔比湊成剛好 100%；很小的寫不到 1%", () => {
  assert.deepEqual(U.shares([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(U.shares([0, 0]), [0, 0]);
  assert.equal(U.shares([997, 2, 1]).reduce((a, b) => a + b, 0), 100);
  assert.equal(U.shareText(0, 1), "不到 1%");
  assert.equal(U.shareText(0, 0), "0%");
});

test("平均每件多少錢＝月費除以這個月到今天做的件數", () => {
  U.saveFee("grok", "NT$1,200");
  for (let i = 0; i < 16; i++) did("recon");
  const x = ai(U.monthReport(), "grok");
  assert.equal(x.perJob, 75);
  assert.equal(U.perJobText(x.perJob), "NT$75");
  assert.equal(U.perJobText(3.14), "NT$3.1");
  assert.equal(ai(U.monthReport(), "claude").perJob, null, "沒填月費、沒做事就不算");
});

/* ---------- 官方的數字 ---------- */

test("官方數字：全形、% 都看得懂；看不懂的、超過範圍的擋下來，什麼都不存", () => {
  assert.equal(look("grok", " ８６％ ", 3).used, 86);
  for (const bad of ["", "abc", "-3", "101", "1e9", null]) assert.throws(() => look("grok", bad, 3), /0 到 100/);
  assert.throws(() => U.saveLook("grok", { pct: 50 }), /哪一天重置/);
  assert.throws(() => U.saveLook("grok", { pct: 50, reset: NOW - DAY }), /重置的日子不對/);
  assert.throws(() => U.saveLook("grok", { pct: 50, reset: NOW + 20 * DAY, cycle: "week" }), /重置的日子不對/);
  assert.throws(() => look("nobody", 50, 3), /不在名單上/);
  assert.equal(U.usage.get().looks.grok.length, 1);
});

test("頁面寫「還剩下」的，存的時候換成用掉多少；同一天重填就換成新的", () => {
  U.saveLook("chatgpt", { pct: 30, left: true, reset: U.nextReset({ in: 2 }) });
  assert.equal(ai(U.monthReport(), "chatgpt").look.used, 70);
  U.saveLook("chatgpt", { pct: 65, reset: U.nextReset({ in: 2 }) });
  assert.equal(U.usage.get().looks.chatgpt.length, 1);
  assert.equal(ai(U.monthReport(), "chatgpt").look.used, 65);
});

test("撐不撐得到重置：照這一輪到現在的速度算", () => {
  const at = tw(2026, 12, 23, 12), reset = at + 3 * DAY, one = (used, extra) => U.outlook({ at, used, reset, cycle: "week", ...extra }, at);
  const hot = one(80);                                     // 4 天用 80%，一天 20%，再 1 天就沒了
  assert.equal(hot.state, "near");
  assert.equal(Math.round(hot.perDay), 20);
  assert.equal(hot.outAt, at + DAY);
  assert.equal(hot.tight, true);
  assert.match(hot.text, /明天就會用完/);
  assert.deepEqual([one(60).state, one(60).tight], ["fast", true], "還沒八成，但一樣撐不到");
  assert.deepEqual([one(40).state, one(40).tight], ["ok", false]);
  assert.equal(one(100).state, "full");
  assert.equal(U.outlook({ at, used: 40, reset, cycle: "week" }, reset + HOUR).state, "stale");
  const early = U.outlook({ at, used: 5, reset: at + 6.9 * DAY, cycle: "week" }, at);
  assert.equal(early.perDay, 0, "才剛重置，看不出速度就不要亂猜");
  assert.equal(early.state, "ok");
});

test("快用完、但剛好撐得到重置：標快用完，不說會提早沒有", () => {
  const at = tw(2026, 12, 23, 12), o = U.outlook({ at, used: 85, reset: at + DAY, cycle: "week" }, at);
  assert.equal(o.state, "near");
  assert.equal(o.tight, false);
  assert.match(o.text, /撐得到/);
});

test("每個月重置的方案：月底 31 號遇到小月也算得對", () => {
  const now = tw(2027, 2, 14, 13), reset = U.nextReset({ day: 31 }, now);
  assert.equal(reset, tw(2027, 2, 28, 12));
  U.saveLook("claude", { pct: 50, reset, cycle: "month" }, now);
  const o = U.outlook(U.usage.get().looks.claude[0], now);
  assert.ok(o.perDay > 2.5 && o.perDay < 3.5, String(o.perDay));
  assert.ok(U.nextReset({ day: 1 }, now) === tw(2027, 3, 1, 12));
  assert.ok(U.nextReset({ in: 0 }, tw(2027, 2, 14, 23, 59)) > tw(2027, 2, 14, 23, 59), "再晚也不會變成過去的時間");
});

test("前幾天看的數字：如果中間已經重置過，就說過期了，不拿來算現在", () => {
  const o = U.outlook(U.saveLook("claude", { pct: 90, ago: 2, reset: U.nextReset({ in: 6 }), cycle: "week" }), NOW);
  assert.equal(o.state, "stale");
  assert.equal(o.tight, false);
});

test("月費：從這個月開始改，以前的月份照舊；空白是不填，0 是免費", () => {
  U.saveFee("claude", 650, tw(2026, 11, 3));
  U.saveFee("claude", "3,300", NOW);
  assert.equal(ai(U.monthReport("2026-12"), "claude").fee, 3300);
  did("report", tw(2026, 11, 5));
  assert.equal(ai(U.monthReport("2026-11"), "claude").fee, 650);
  U.saveFee("claude", "");
  assert.equal(ai(U.monthReport(), "claude").fee, null);
  U.saveFee("claude", "0");
  assert.equal(ai(U.monthReport(), "claude").fee, 0);
  for (const bad of ["-1", "很多", "99999999"]) assert.throws(() => U.saveFee("claude", bad), /月費/);
});

test("付了月費、那個月卻沒用到的 AI：也列出來，月費加起來才不會少算", () => {
  U.saveFee("claude", 650, tw(2026, 11, 3));
  U.saveFee("grok", 990, tw(2026, 11, 3));
  did("recon", tw(2026, 11, 5));
  const r = U.monthReport("2026-11");
  assert.deepEqual(r.ais.map((a) => [a.id, a.jobs, a.fee]), [["grok", 1, 990], ["claude", 0, 650]]);
  assert.equal(r.total.fee, 1640);
  assert.equal(ai(r, "claude").perJob, null);
});

test("去哪裡看官方數字：四家都有步驟；ChatGPT、Muse 寫的是還剩下；沒查過的老實說", () => {
  for (const a of C.listAis()) { const w = U.whereToLook(a); assert.equal(w.known, true); assert.ok(w.steps.length >= 3); }
  assert.equal(U.whereToLook(C.getAi("chatgpt")).left, true);
  assert.equal(U.whereToLook(C.getAi("muse")).left, true);
  assert.equal(U.whereToLook(C.getAi("claude")).left, false);
  const other = U.whereToLook({ id: "x1", name: "別家的" });
  assert.equal(other.known, false);
  assert.match(other.look, /沒有查過/);
});

/* ---------- 建議 ---------- */

const moveOf = (now) => U.advise(now).find((t) => t.kind === "move");

test("有人撐不到重置、有人還有空間：建議換一個功能，講得出省多少、接手的會用到多少", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  const t = moveOf();
  assert.equal(t.module, "gig", "客服不建議換；剩下的裡面接案佔最多");
  assert.equal(t.from.id, "grok");
  assert.equal(t.to.id, "claude");
  assert.equal(t.cut, 33);                                 // 40 ÷ (20+60+40)
  assert.ok(t.use <= 80);
  assert.ok(t.after > t.before);
  assert.match(t.gain, /每週大約少用 33%/);
  assert.match(t.assume, /估的/);
});

test("按下換過去：功能換了、每個功能還是剛好一個 bot；復原就換回來", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  const t = moveOf(), old = C.botOf("gig").id;
  t.apply();
  assert.equal(C.aiOf("gig").id, "claude");
  oneOwner();
  assert.equal(U.lastMove().name, "接案");
  assert.equal(moveOf(), undefined, "剛換過，等看到新的官方數字再說，不要一直叫他換");
  assert.equal(U.undoMove(), true);
  assert.equal(C.botOf("gig").id, old);
  assert.equal(U.lastMove(), null);
  assert.equal(U.undoMove(), false);
  oneOwner();
});

test("換過以後又看了一次還是太多：可以再建議下一個", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 10, 3);
  moveOf().apply();
  const later = K.clockNow() + DAY;
  K.desk.set({ clock: later });
  look("grok", 97, 2, later);
  assert.equal(moveOf(), undefined, "Claude 剛接手，它之前的數字還沒把新工作算進去");
  assert.ok(U.advise().some((t) => t.kind === "ask" && ["claude", "chatgpt", "muse"].includes(t.ai.id)));
  look("claude", 20, 2, later);
  assert.equal(moveOf().module, "recon");
});

test("說了先不要：一個禮拜不再提，也不會馬上改推另一個；填了新的數字才會再提", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 15, 3);
  U.skipTip(moveOf());
  assert.equal(moveOf(), undefined);
  assert.equal(C.aiOf("gig").id, "grok", "先不要就是什麼都沒動");
  const later = K.clockNow() + HOUR;
  look("grok", 92, 3, later);
  assert.equal(moveOf(later).module, "gig");
});

test("不會叫他換給自己也快用完的、過期的、沒有 bot 的 AI", () => {
  busyMonth();
  look("grok", 86, 3);
  look("claude", 82, 1); look("chatgpt", 60, 4);           // 一個快用完，一個用太快
  assert.equal(moveOf(), undefined);
  look("claude", 45, 3);                                   // 自己夠用，但是接手之後會超過八成
  assert.equal(moveOf(), undefined);
  look("claude", 15, 1);
  assert.equal(moveOf().to.id, "claude");
  assert.equal(moveOf(K.clockNow() + 1.5 * DAY)?.to.id, undefined, "Claude 的數字過期了，不能拿來當還有空間");
  for (const b of C.listBots("claude")) C.setBotAi(b.id, "grok");
  assert.equal(moveOf(), undefined, "Claude 底下沒有 bot 可以接");
});

test("會送出去、要登入平台、要做圖的功能不會建議換", () => {
  start(tw(2026, 12, 1, 0));
  for (let d = 1; d < 23; d++) for (const m of ["ship", "post", "blast", "patrol", "cs", "order", "vendor", "quote", "pool", "arrive"]) did(m, tw(2026, 12, d), 30);
  did("catalog", tw(2026, 12, 20), 30);
  K.desk.set({ clock: NOW });
  look("grok", 90, 3); look("claude", 5, 1);
  assert.equal(moveOf(), undefined);
});

test("建議用到哪一種示範數字，都說得出來", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  assert.equal(moveOf().demo, "", "全部都是真的數到的、自己填的");
  busyMonth(); U.seedUsage(NOW);
  assert.equal(moveOf().demo, "look");
  look("grok", 86, 3); look("claude", 20, 2);
  assert.equal(moveOf().demo, "jobs", "官方數字填了，做的件數還有示範的");
});

test("AI 取中文名字：句子裡不會多出空格", () => {
  busyMonth();
  C.saveAi({ id: "claude", name: "小克" }); C.saveAi({ id: "grok", name: "阿格" });
  look("grok", 86, 3);
  const texts = [U.monthReport().headline.text, ...U.advise().flatMap((t) => [t.title, t.text])];
  look("claude", 20, 2);
  for (const t of U.advise()) texts.push(t.title, t.text, t.gain, t.effect, t.room);
  look("grok", 100, 3);
  for (const t of U.advise()) texts.push(t.title, t.text, t.gain, t.effect, t.room);
  assert.ok(texts.some((t) => /換給小克做/.test(t)));
  for (const t of texts.filter(Boolean)) assert.ok(!/[\u4e00-\u9fff」，。] +[\u4e00-\u9fff「]/.test(t), t);
});

test("付了錢卻很少用的會提醒；免費的不會叫他停", () => {
  busyMonth();
  C.setBotAi("copy", "claude"); C.setBotAi("poster", "claude");
  U.usage.set((s) => { const months = JSON.parse(JSON.stringify(s.months)); delete months["2026-12"].real.rows.chatgpt; return { ...s, months }; });
  const idle = () => U.advise().filter((t) => t.kind === "idle").map((t) => t.ai.id);
  U.saveFee("chatgpt", 650);
  assert.deepEqual(idle(), ["chatgpt"]);
  U.saveFee("chatgpt", 0);
  assert.deepEqual(idle(), []);
});

test("大家都夠用：什麼都不說", () => {
  busyMonth();
  look("grok", 30, 3); look("claude", 20, 2); look("chatgpt", 25, 2);
  assert.deepEqual(U.advise(), []);
});

test("少一個數字才算得出來的時候，請他補那一個", () => {
  busyMonth();
  assert.deepEqual(U.advise().map((t) => [t.kind, t.ai.id]), [["ask", "grok"]], "都沒填：先問用最多的");
  look("grok", 86, 3);
  const t = U.advise().find((x) => x.kind === "ask");
  assert.ok(["claude", "chatgpt", "muse"].includes(t.ai.id), "知道 Grok 不夠了，再問誰還有空間");
});

test("官方寫快用完，可是這裡幾乎沒交給它做事：說清楚換人沒有用", () => {
  busyMonth();
  C.setBotAi("copy", "claude"); C.setBotAi("poster", "claude"); C.setBotAi("stock", "chatgpt");
  look("chatgpt", 95, 3);
  const t = U.advise();
  assert.equal(t[0].kind, "outside");
  assert.ok(!t.some((x) => x.kind === "move"));
});

test("每天固定跑、又很花時間的排程：建議少跑幾次", () => {
  busyMonth();
  K.desk.set({ recurring: [{ id: "r1", title: "早上找廠商", rule: { kind: "daily", at: "09:00" }, modules: ["vendor"], on: true }, { id: "r2", title: "停掉的", rule: { kind: "daily", at: "09:00" }, modules: ["patrol", "vendor"], on: false }] });
  look("grok", 86, 3);
  const t = U.advise().find((x) => x.kind === "ease");
  assert.match(t.title, /早上找廠商/);
  assert.ok(t.save < t.share && t.save > 0);
});

test("建議放著的時候名單變了：不會換錯，請他重看一次", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  const t = moveOf();
  C.moveModule("gig", "cs");
  assert.throws(() => t.apply(), /名單剛剛有變/);
  assert.equal(C.botOf("gig").id, "cs");
  start(); busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  const u = moveOf();
  C.removeBot(u.toBot.id);
  assert.throws(() => u.apply(), /名單剛剛有變/);
  oneOwner();
});

test("換過去之後又自己改過：復原不會亂搬", () => {
  busyMonth();
  look("grok", 86, 3); look("claude", 20, 2);
  moveOf().apply();
  C.moveModule("gig", "cs");
  assert.equal(U.lastMove(), null);
  assert.equal(U.undoMove(), false);
  assert.equal(C.botOf("gig").id, "cs");
});

/* ---------- 月報 ---------- */

test("月報：上個月的，看過就不再出來，下個月才有新的", () => {
  U.seedUsage(NOW);
  const d = U.monthlyDigest(NOW);
  assert.equal(d.month, "2026-11");
  assert.equal(d.demo, true);
  assert.match(d.title, /11 月/);
  assert.deepEqual(d.lines.map((x) => /^一共做了|10 月|^最忙|^月費/.exec(x)?.[0]), ["一共做了", "10 月", "最忙", "月費"], "一行講一件事");
  U.markDigestSeen(d.month);
  assert.equal(U.monthlyDigest(NOW), null);
  assert.equal(U.monthlyDigest(tw(2026, 12, 31, 23, 59)), null);
  assert.equal(U.monthlyDigest(tw(2027, 1, 1, 0, 0)).month, "2026-12", "過了 1 號就有上個月的");
  U.markDigestSeen("2026-10");
  assert.equal(U.monthlyDigest(NOW), null, "回頭看更早的月份，不會把看過的又叫出來");
});

test("上個月沒有做事：不要跳出一張空的月報", () => {
  did("recon", NOW);
  assert.equal(U.monthlyDigest(NOW), null);
});

/* ---------- 空的、壞的 ---------- */

test("第一個月什麼都還沒有：句子好好的，沒有奇怪的數字", () => {
  const r = U.monthReport();
  assert.equal(r.empty, true);
  assert.equal(r.headline.text, "這個月還沒有做完的事");
  assert.equal(r.ais.length, 4);
  assert.deepEqual(r.tips, []);
  assert.equal(r.total.expect, 0);
  assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(r)));
});

test("存檔壞掉：壞的格子拿掉，好的照用，畫面要的東西都算得出來", () => {
  U.seedUsage(NOW);
  did("recon", NOW, 12);
  const good = saved(), jobs = U.monthReport().total.jobs;
  U.usage.load({
    ...good, seen: [1, null, ...good.seen], since: "昨天", digest: 7, move: { at: "x" }, demo: { at: good.demo.at, on: "yes" },
    months: { ...good.months, "2026-13": good.months["2026-12"], "": 3, "2026-06": null, "2026-05": { real: { rows: { grok: { a: { cs: [NaN, 1] }, b: null }, x: 5 }, days: { grok: "abc" } }, demo: [], who: 9 } },
    looks: { grok: [null, { at: 1 }, { at: NOW, used: 300, reset: NOW + DAY, cycle: "week" }, ...good.looks.grok], claude: "x" },
    fees: { grok: [{ from: "很久以前", fee: 5 }, ...good.fees.grok], claude: [{ from: "2026-12", fee: -5 }] },
  });
  const r = U.monthReport();
  assert.equal(r.total.jobs, jobs);
  assert.equal(ai(r, "grok").look.used, 86);
  assert.equal(ai(r, "grok").fee, good.fees.grok[0].fee);
  assert.equal(ai(r, "claude").fee, null);
  assert.deepEqual(Object.keys(U.usage.get().months).filter((k) => !/^2026-(0[5-9]|1[0-2])$/.test(k)), []);
  assert.equal(U.monthReport("2026-05").empty, true);
  assert.ok(U.monthlyDigest(NOW));
  for (const junk of [null, 5, "x", [], { months: [] }, { months: { "2026-12": 1 }, looks: [], fees: 3 }]) { U.usage.load(junk); assert.ok(U.monthReport().headline.text); assert.equal(U.collect(), 0); }
});

/* ---------- 字和顏色 ---------- */

test("給他看的字：繁體、白話，中文和數字之間有空格", () => {
  busyMonth(); U.seedUsage(NOW);
  const texts = [];
  for (const key of U.listMonths(NOW)) { const r = U.monthReport(key); assert.equal(r.headline.parts.map(([t]) => t).join(""), r.headline.text); texts.push(r.headline.text, r.sub, r.total.change.big, r.total.change.small, ...r.ais.flatMap((a) => [a.change.text, a.look?.text])); for (const t of r.tips) texts.push(t.title, t.text, t.gain, t.effect, t.room, t.assume); }
  for (const p of [1, 40, 79, 86, 100]) for (const d of [0, 1, 3, 6]) texts.push(U.outlook(look("grok", p, d), NOW).text);
  const d = U.monthlyDigest(NOW); texts.push(d.title, ...d.lines);
  for (const t of texts.filter(Boolean)) {
    assert.ok(!SIMPLIFIED.test(t), t);
    assert.ok(!/NaN|undefined|null|token|API/i.test(t), t);
    assert.ok(!/[\u4e00-\u9fff][A-Za-z0-9]|[A-Za-z0-9%][\u4e00-\u9fff]/.test(t), `少一個空格：${t}`);
    assert.ok(!/ {2}/.test(t), `多一個空格：${t}`);
  }
});

test("圖表的顏色：在深色底上看得清楚，每家之間分得開（選到同一個顏色也一樣）", () => {
  const all = (ais) => { const c = Object.values(U.chartColors(ais)); assert.equal(new Set(c).size, ais.length, c.join(" ")); for (const x of c) assert.ok(contrast(x, "#171a28") >= 3, x); };
  all(C.listAis());
  all(["ice", "ice", "ice"].map((color, i) => ({ id: `a${i}`, color })));
  all(["teal", "mint", "ice"].map((color, i) => ({ id: `a${i}`, color })));
  all(["silver", "slate"].map((color, i) => ({ id: `a${i}`, color })));
});

/* ---------- 調度台打開的時候 ---------- */

test("打開調度台：離開半天做完的都記到（中間被收掉的也算），重複打開不會多算", async () => {
  try {
    K.resetDesk(); U.usage.reset();
    await boot();
    K.stopClock();
    const real = () => U.monthReport().counted;
    assert.equal(real(), 0, "第一次打開，示範本來就做完的不算");
    assert.equal(U.usage.get().demo.on, true);
    // 把調度台調回 11 小時前，放 60 件各自要做的事，讓它自己補上
    const now = Date.now(), from = now - 11 * HOUR, key = U.monthKey(now);
    K.desk.set((s) => ({ ...s, clock: from, recurring: [], settings: { ...s.settings, daily: false }, rev: s.rev + 1, tasks: Array.from({ length: 60 }, (_, i) => ({ id: `z${i}`, title: `z${i}`, kind: "given", raw: "", at: from, due: null, priority: 2, state: "queued", applied: [], why: [], steps: [{ id: "s1", module: MODULES[i % 5].id, text: "做", minutes: 40, state: "todo" }] })) }));
    const before = Object.values(U.usage.get().months).reduce((a, m) => a + Object.values(m.real.days).flat().reduce((x, y) => x + y, 0), 0);
    await boot();
    K.stopClock();
    const total = () => Object.values(U.usage.get().months).reduce((a, m) => a + Object.values(m.real.days).flat().reduce((x, y) => x + y, 0), 0);
    assert.equal(total() - before, 60);
    assert.ok(K.desk.get().tasks.length < 60, "調度台自己已經收掉一些了");
    assert.ok(U.usage.get().months[key]);
    await boot();
    K.stopClock();
    assert.equal(total() - before, 60);
  } finally { K.stopClock(); }
});
