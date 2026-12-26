// AI 與 bot 的名單：誰負責什麼、改名、換 AI、一個案子有幾個 bot
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as C from "../js/data/crew.js";
import { MODULES } from "../js/data/dispatch.js";
import { BOT_COLORS } from "../js/data/palette.js";
import { MINE } from "../js/data/crew-mine.js";

beforeEach(() => C.resetCrew());
/** 每個功能一定剛好有一個 bot 負責 */
const covered = () => { for (const m of MODULES) assert.equal(C.listBots().filter((b) => b.mods.includes(m.id)).length, 1, `${m.name} 要剛好一個 bot`); };
const task = (...steps) => ({ id: "t1", steps: steps.map(([module, state, gate], i) => ({ id: `s${i}`, module, state, text: module, gate: gate || null })) });

test("預設四個 AI：Grok Bot 一群 bot，Claude、ChatGPT、Muse 也是 bot；每個功能都有人做", () => {
  assert.deepEqual(C.listAis().map((a) => a.name), ["Grok Bot", "Claude", "ChatGPT", "Muse"]);
  covered();
  assert.ok(C.listBots("grok").length > 10);
  assert.deepEqual(C.listBots("chatgpt").map((b) => b.name), ["文案", "宣傳圖"]);
  assert.deepEqual(C.listBots("muse").map((b) => b.name), ["海巡"], "海巡交給 Muse");
  assert.equal(C.aiOf("catalog").name, "Claude");
  assert.equal(C.aiOf("code").name, "Claude");
  for (const b of C.listBots()) assert.ok(BOT_COLORS.some((c) => c.id === b.color), `${b.name} 的顏色`);
  assert.equal(new Set(C.listBots().map((b) => b.id)).size, C.listBots().length);
  assert.equal(new Set(C.listAis().map((a) => a.shape)).size, 4, "四家長得不一樣，不看顏色也分得出來");
});

test("公開的程式裡沒有放老闆真實的 bot 名單", () => assert.equal(MINE, null));

test("調度員可以自己取名字：去掉多餘空白、最多 8 個字、清空就變回調度員", () => {
  assert.equal(C.chiefName(), "調度員");
  assert.equal(C.chiefNamed(), false);
  assert.equal(C.nameChief("  阿  財 "), "阿 財");
  assert.equal(C.chiefNamed(), true);
  assert.equal(C.nameChief("一二三四五六七八九十"), "一二三四五六七八");
  assert.equal(C.nameChief("👨‍👩‍👧‍👦").length > 0, true);
  assert.equal(C.nameChief("   "), "調度員");
  assert.equal(C.chiefNamed(), false);
});

test("加新 bot、把功能交給它：原本的 bot 少掉那一項，每個功能還是剛好一個人", () => {
  const b = C.saveBot({ name: "設計總監", ai: "chatgpt", color: "violet", mods: ["poster"] });
  assert.equal(C.botOf("poster").id, b.id);
  assert.deepEqual(C.getBot("poster").mods, []);
  assert.equal(C.dutyText(C.getBot("poster")), "還沒分工作");
  covered();
});

test("改名、換顏色、換 AI；同名、沒名字、AI 不存在都擋下來", () => {
  C.saveBot({ id: "cs", name: "小客", color: "rose", ai: "claude" });
  const b = C.getBot("cs");
  assert.deepEqual([b.name, b.color, b.ai, b.mods], ["小客", "rose", "claude", ["cs"]]);
  assert.throws(() => C.saveBot({ id: "cs", name: "報價" }), /已經有一個 bot/);
  assert.throws(() => C.saveBot({ name: "  ", ai: "grok" }), /取個名字/);
  assert.throws(() => C.saveBot({ name: "新的", ai: "沒有" }), /選一個 AI/);
  C.saveBot({ id: "cs", color: "不存在的顏色" });
  assert.equal(C.getBot("cs").color, "rose");
  C.setBotAi("cs", "grok");
  assert.equal(C.aiOf("cs").id, "grok");
  covered();
});

test("勾掉一個 bot 的功能，或刪掉它：功能交給同一個 AI 手上最少的，不會沒人做", () => {
  C.saveBot({ name: "待命的", ai: "grok" });
  C.saveBot({ id: "patrol", mods: [] });
  assert.equal(C.botOf("patrol").name, "待命的");
  covered();
  C.saveBot({ id: "copy", mods: [] }, "cs");
  assert.equal(C.botOf("copy").id, "cs", "有指定就交給指定的");
  assert.equal(C.heirIf("poster").ai, "chatgpt");
  const before = C.removeBot("poster");
  assert.equal(C.getBot("poster"), undefined);
  assert.equal(C.aiOf("poster").id, "chatgpt");
  covered();
  C.restoreCrew(before);
  assert.equal(C.getBot("poster").name, "宣傳圖");
  covered();
});

test("功能換人做、AI 可以加改刪（底下還有 bot 的不能刪）", () => {
  C.moveModule("stock", "report");
  assert.deepEqual(C.getBot("report").mods, ["report", "stock"]);
  assert.equal(C.dutyText(C.getBot("report")), "報表、股票");
  covered();
  const ai = C.saveAi({ name: "Gemini", color: "lemon", shape: "hex" });
  assert.equal(C.listAis().length, 5);
  assert.throws(() => C.saveAi({ name: "Gemini" }), /已經有/);
  assert.throws(() => C.removeAi("grok"), /還有/);
  C.removeAi(ai.id);
  assert.equal(C.listAis().length, 4);
  C.saveAi({ id: "grok", name: "gorkbot" });
  assert.equal(C.getAi("grok").name, "gorkbot");
});

test("存壞的名單會自己修好：重複的功能、沒人做的功能、消失的 AI", () => {
  C.crew.load({ chief: { name: "阿財", named: true }, ais: [{ id: "grok", name: "Grok Bot", shape: "square", color: "ice", hint: "" }], bots: [{ id: "a", name: "甲", ai: "沒了", color: "ice", mods: ["cs", "cs", "copy", "不存在"], note: "" }, { id: "a", name: "同一個代號", ai: "grok", mods: [] }, { id: "b", name: "乙", ai: "grok", color: "ice", mods: ["copy"], note: "" }, null, { id: "c" }] });
  covered();
  assert.equal(C.chiefName(), "阿財");
  assert.equal(C.getBot("a").ai, "grok");
  assert.deepEqual(C.getBot("a").mods, ["cs", "copy"]);
  assert.deepEqual(C.getBot("b").mods, []);
  assert.ok(C.listBots().every((b) => b.ai === "grok"));
  C.crew.load({ ais: [], bots: [] });
  covered();
});

test("照老闆的名單做：同名的功能交給指定的 bot，其他照預設補齊", () => {
  const s = C.build({ chief: "總管", bots: [{ name: "甲", ai: "chatgpt", mods: ["poster", "poster", "copy"] }, { name: "乙", ai: "grok" }] });
  assert.equal(s.chief.name, "總管");
  assert.equal(s.chief.named, true);
  assert.deepEqual(s.bots.find((b) => b.name === "甲").mods, ["poster", "copy"]);
  assert.deepEqual(s.bots.find((b) => b.name === "乙").mods, []);
  for (const m of MODULES) assert.equal(s.bots.filter((b) => b.mods.includes(m.id)).length, 1);
  assert.equal(new Set(s.bots.map((b) => b.id)).size, s.bots.length);
});

test("一個案子有幾個 bot：同一個 bot 做兩站只算一個，正在做的、等你的分開數，也看得到各 AI 幾個", () => {
  C.moveModule("poster", "copy");                         // 文案和宣傳圖同一個 bot
  const t = task(["catalog", "done"], ["copy", "run"], ["poster", "run"], ["post", "todo", { hard: false }], ["blast", "todo", { hard: true }]);
  const c = C.teamCount(t);
  assert.deepEqual([c.total, c.run, c.todo, c.done], [4, 1, 2, 1]);
  assert.deepEqual(c.byAi.map((x) => [x.ai.name, x.n]), [["Grok Bot", 2], ["Claude", 1], ["ChatGPT", 1]]);
  assert.equal(C.teamText(t), "4 個 bot・1 個正在做");
  assert.equal(C.teamByAi(t), "Grok Bot 2・Claude 1・ChatGPT 1");
  const team = C.teamOf(t);
  assert.deepEqual(team.map((x) => x.bot.id), ["catalog", "copy", "post", "blast"]);
  assert.deepEqual(team[1].texts, ["copy", "poster"]);
  assert.equal(team[2].gate, true);
  assert.equal(team[3].hard, true);
});

test("案子的一句話：等你同意、卡住、還沒開始、做完、沒有站", () => {
  assert.equal(C.teamText(task(["copy", "done"], ["post", "wait", {}])), "2 個 bot・1 個等你同意");
  assert.equal(C.teamText(task(["cs", "stuck"])), "1 個 bot・1 個卡住");
  assert.equal(C.teamText(task(["cs", "todo"], ["quote", "todo"])), "2 個 bot・等著上場");
  assert.equal(C.teamText(task(["cs", "done"], ["quote", "todo"])), "2 個 bot・還有 1 個沒上場");
  assert.equal(C.teamText(task(["cs", "done"])), "1 個 bot・都做完了");
  assert.equal(C.teamText({ steps: [] }), "");
});
