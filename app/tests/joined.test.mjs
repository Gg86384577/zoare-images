// Claude、ChatGPT 開了新專案、新 Code，自己報到就算一個 bot：取名、認人、講到它就派給它、刪掉的不會自己跑回來
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, DAY } from "./helpers.mjs";
import * as C from "../js/data/crew.js";
import * as K from "../js/data/console.js";
import * as B from "../js/console/botsheets.js";
import { groupNote } from "../js/console/bots.js";
import { MODULES, planTask } from "../js/data/dispatch.js";
import { noSecret } from "../js/data/memory.js";

beforeEach(() => { C.resetCrew(); K.resetDesk(); K.openDesk(NOW); K.desk.set({ clock: NOW, playing: false }); });
/** 每個功能還是剛好一個 bot 負責（報到的只是來幫忙，不會把別人的工作搶走） */
const covered = () => { for (const m of MODULES) assert.equal(C.listBots().filter((b) => b.mods.includes(m.id)).length, 1, `${m.name} 要剛好一個 bot`); };
const joined = () => C.listBots().filter((b) => b.from);
/** 關掉再打開：從存檔讀回來 */
const reopen = (change = (s) => s) => C.crew.load(change(JSON.parse(JSON.stringify(C.crew.get()))));
/** 伺服器給的一列 */
const row = (code, ai, k, n, at = NOW, more = {}) => ({ code, ai, k, n, a: at, s: at, ...more });

test("第一次來就是一個 bot：名字縮短、分得出專案、Code、Codex，會做什麼自己猜好", () => {
  const n = C.listBots().length, all = [["Claude", "code", "ZOARÉ 商城改版", "改商城網站的首頁", "商城改版", "Code"], ["claude", "project", "女裝文案專案", "寫女裝的貼文文案", "女裝文案", "專案"], ["Codex", "code", "對帳小工具", "寫程式對匯款", "對帳小工具", "Codex"], ["GPT", "project", "夏季型錄", "做型錄封面的圖", "夏季型錄", "專案"]].map(([ai, kind, name, about, short, word]) => { const { bot, fresh } = C.checkIn({ ai, kind, name, about, at: NOW }); assert.ok(fresh); assert.deepEqual([bot.name, C.kindName(bot), bot.mods], [short, word, []], name); return bot; });
  assert.equal(C.listBots().length, n + 4); covered();
  assert.ok(all[0].also.includes("code") && all[2].also.includes("code"), "Code 一定會寫程式"); assert.ok(all[1].also.includes("copy")); assert.ok(all[3].also.includes("poster"));
  assert.equal(new Set(C.listBots().map((b) => b.name)).size, n + 4, "名字不會一樣"); assert.equal(C.checkIn({ ai: "claude", name: "商城改版", at: NOW }).bot.name, "商城改版2", "同名的加個號碼");
  assert.notEqual(all[0].color, all[1].color, "同一家的顏色分得開"); assert.ok(C.teamByAi({ steps: [] }) !== undefined);
  assert.throws(() => C.checkIn({ ai: "沒這家", name: "x" })); assert.throws(() => C.checkIn({ ai: "claude", name: "  " }));
});

test("同一個再來、後來改了名字：還是同一個 bot，你取的名字、顏色不會被蓋掉", () => {
  const { bot } = C.checkIn({ ai: "claude", kind: "code", name: "商城改版", ref: "ab12", at: NOW }); C.saveBot({ ...bot, name: "小商", color: "mint" });
  const again = C.checkIn({ ai: "claude", kind: "code", name: "商城第二版", about: "做商品頁", ref: "ab12", at: NOW + DAY });
  assert.equal(again.fresh, false); assert.equal(again.bot.id, bot.id); assert.deepEqual([again.bot.name, again.bot.color, again.bot.from.full, again.bot.from.seen], ["小商", "mint", "商城第二版", NOW + DAY]); assert.equal(joined().length, 1);
});

test("伺服器給的一整批：新的加進來、來過的更新；你刪掉的不會自己回來，它又報到才會", () => {
  const rows = [row("a1", "claude", "code", "商城改版"), row("b2", "chatgpt", "project", "夏季型錄", NOW, { d: "做型錄封面", can: ["poster"] }), row("c3", "沒這家", "project", "x"), row("", "claude", "code", "沒代號"), null];
  assert.deepEqual(C.joinIn(rows, NOW).map((b) => b.name), ["商城改版", "夏季型錄"]); assert.deepEqual(C.joinIn(rows, NOW), [], "同一批再來一次，沒有新的"); assert.equal(joined().length, 2); assert.deepEqual(joined()[1].also, ["poster"]); covered();
  const gone = joined()[0]; C.removeBot(gone.id); assert.deepEqual(C.joinIn(rows, NOW), []); assert.equal(joined().length, 1, "你刪掉的，不會每三分鐘又跑出來");
  reopen(); assert.deepEqual(C.joinIn(rows, NOW), [], "關掉再打開也記得"); assert.equal(joined()[0].name, "夏季型錄");
  assert.equal(C.joinIn([row("a1", "claude", "code", "商城改版", NOW, { s: NOW + DAY })], NOW + DAY)[0]?.name, "商城改版", "它又來報到，就是又在用了"); covered();
});

test("太久沒動靜的先收起來：Code 兩個禮拜、專案兩個月；你有分工作給它的留著", () => {
  C.joinIn([row("a1", "claude", "code", "商城改版"), row("b2", "claude", "project", "女裝文案"), row("c3", "claude", "code", "對帳小工具")], NOW); const keep = joined().find((b) => b.name === "對帳小工具"); C.moveModule("recon", keep.id);
  C.joinIn([], NOW + 13 * DAY); assert.equal(joined().length, 3); C.joinIn([], NOW + 15 * DAY); assert.deepEqual(joined().map((b) => b.name), ["女裝文案", "對帳小工具"]);
  C.joinIn([], NOW + 61 * DAY); assert.deepEqual(joined().map((b) => b.name), ["對帳小工具"]); covered();
  assert.deepEqual(C.joinIn([row("d4", "claude", "code", "舊的那個", NOW)], NOW + 30 * DAY), [], "很久以前報到過的，不會突然冒出來");
});

test("講到它就派給它；跟功能同名的，要說「專案」才算在叫它；沒講到的照平常派", () => {
  const shop = C.checkIn({ ai: "claude", kind: "code", name: "商城改版", about: "改商城的網站", at: NOW }).bot, copy = C.checkIn({ ai: "chatgpt", kind: "project", name: "文案", about: "寫文案", at: NOW }).bot;
  const who = (text) => { const g = K.give(text), s = g.task.steps[0]; K.discard(g.task.id); return s.bot || s.module; };
  assert.equal(who("商城改版的首頁字放大一點"), shop.id); assert.equal(who("叫商城改版那個 Code 把按鈕改成綠色"), shop.id); assert.equal(who("寫一篇新品文案"), "copy", "沒有在叫那個專案"); assert.equal(who("文案專案寫三篇新品"), copy.id);
  assert.equal(planTask("商城改版的首頁字放大一點", { now: NOW, named: C.namedIn("商城改版的首頁字放大一點") }).steps[0].module, "code");
  assert.deepEqual(C.matesOf("copy").map((b) => b.id), [copy.id]); assert.deepEqual(C.matesByModule().copy, [copy.id]);
  // 「以後文案都給 ChatGPT 寫」：給平常那個 bot，不是給臨時的專案
  assert.ok(!C.seatIn("chatgpt", "copy").from); C.setHelp(copy.id, ["poster", "沒這個"]); assert.deepEqual(C.getBot(copy.id).also, ["poster"]); assert.deepEqual(C.matesOf("copy"), []);
});

test("bot 頁上看得出來是誰開的、什麼時候來過", () => {
  const { bot } = C.checkIn({ ai: "claude", kind: "code", name: "ZOARÉ 商城改版", about: "改商城網站", at: NOW - 2 * DAY });
  const f = JSON.stringify(B.fromFacts(bot, NOW)); assert.ok(f.includes("ZOARÉ 商城改版") && f.includes("改商城網站"), f); assert.ok(/「?商城改版」?/.test(JSON.stringify(B.callHim(bot))), "教他怎麼叫它");
  assert.ok(!/undefined|NaN|null/.test(f)); assert.equal(typeof groupNote(C.getAi("claude")) === "string" || groupNote(C.getAi("claude")) === null, true);
});

test("存檔壞掉：報到的資料修得回來，壞的那一格拿掉，好的照用", () => {
  const { bot } = C.checkIn({ ai: "claude", kind: "code", name: "商城改版", ref: "a1", at: NOW }), one = (x) => (s) => ({ ...s, bots: s.bots.map((b) => (b.id === bot.id ? { ...b, ...x } : b)) });
  reopen(one({ also: ["code", "沒這個", 3, "code"], from: { ...bot.from, about: null, seen: "x" } })); assert.deepEqual([C.getBot(bot.id).also, C.getBot(bot.id).from.about, C.getBot(bot.id).from.seen], [["code"], "", 0]);
  reopen(one({ from: { full: "沒有代號" } })); assert.equal(C.getBot(bot.id).from, undefined, "認不出是誰的，就當平常的 bot"); covered();
  for (const gone of [null, "x", undefined]) { reopen((s) => ({ ...s, gone })); assert.equal(C.joinIn([row(`g${gone}`, "claude", "code", "新來的")], NOW).length, 1); }
});

test("密碼、驗證碼不會跟著工作出去", () => {
  for (const [t, bad] of [["後台密碼是 abc12345，登入後改首頁", "abc12345"], ["密碼：Zoa-2026!", "Zoa-2026"], ["驗證碼 482913 幫我填", "482913"], ["password: hunter2x", "hunter2x"]]) assert.ok(!noSecret(t).includes(bad), `${t} → ${noSecret(t)}`);
  for (const t of ["每款 NT$320，12/25 晚上 8 點結單", "改密碼那一頁的字太小", "寫一篇教客人怎麼改密碼的貼文"]) assert.equal(noSecret(t), t, "沒有密碼的不動它");
});
