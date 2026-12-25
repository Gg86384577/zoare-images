// 設定、功能與技能、專案與記憶：每個開關、每顆按鈕按下去真的有改，按錯的收得回來，寫錯的說得出為什麼
import test from "node:test";
import assert from "node:assert/strict";
import { DESK, phone } from "./phone.mjs";

const open = async (kept = {}) => { const p = phone({ pack: DESK, kept }); await p.boot(); return p; };
const toast = (p) => p.told.filter((x) => x.name === "toast").at(-1);
const undo = (p) => p.act("toastTap", { id: toast(p).id });
const auto = (p, id) => p.view("cset").autos.find((x) => x.id === id);
const over = (p) => { assert.deepEqual(p.errors(), []); p.off(); };

test("自動執行：打開後全部直接做、另外兩個鎖在開；復原就回到原來的樣子，等你的還是等你", async () => {
  const p = await open(), was = p.view("cset"), waits = p.view("needs").list.length; assert.ok(waits > 0 && !auto(p, "auto").on);
  assert.equal(await p.act("auto", { id: "auto", on: true }), true);
  const v = p.view("cset"); assert.ok(v.autos[0].on && !v.autos[0].lock); for (const id of ["go", "fix"]) assert.ok(auto(p, id).on && auto(p, id).lock, id); assert.ok(p.view("needs").list.length < waits, "等你的開始做了");
  await undo(p); assert.deepEqual(p.view("cset").autos, was.autos); assert.deepEqual(p.view("cset").asks, was.asks); assert.equal(p.view("needs").list.length, waits);
  for (const id of ["go", "fix", "daily"]) { assert.equal(await p.act("auto", { id, on: false }), false, id); assert.ok(!auto(p, id).on && !auto(p, id).lock); assert.equal(await p.act("auto", { id, on: true }), true, id); }
  assert.equal(await p.act("auto", { id: "沒有這個", on: true }), false); over(p);
});
test("哪些事直接做：一個一個改，設定頁和功能頁看到的一樣；提示上可以復原", async () => {
  const p = await open(), row = (id) => p.view("cset").asks.rows.find((x) => x.id === id), here = () => p.view("module", { id: "post" }).one.asks.rows.find((x) => x.id === "post");
  assert.equal(await p.act("askOn", { id: "post", on: false }), false); assert.ok(!row("post").on && !here().on && /先問你/.test(row("post").text) && /先問你/.test(here().text));
  await undo(p); assert.ok(row("post").on && here().on); assert.equal(await p.act("askOn", { id: "erase", on: true }), true); assert.ok(row("erase").on && !/收不回來/.test(row("erase").text)); assert.equal(await p.act("askOn", { id: "沒有這種", on: true }), false); over(p);
});
test("對外發送的時段：一次一小時、到底就不能再按；照這個時段的功能那一頁寫的也跟著變", async () => {
  const p = await open(), h = () => p.view("cset").hours; assert.deepEqual([h().from, h().to], [9, 22]); assert.equal(h().names, "寄件、發文、群發"); assert.equal(h().faces.length, 3);
  await p.act("hour", { id: "from", by: 1 }); assert.equal(h().ends[0].text, "10:00"); assert.match(p.view("module", { id: "post" }).one.out.span, /10:00–22:00/);
  for (let i = 0; i < 9; i++) { await p.act("hour", { id: "from", by: 1 }); await p.act("hour", { id: "to", by: -1 }); } assert.deepEqual([h().from, h().to], [12, 17]); assert.deepEqual(h().ends.map((e) => [e.less, e.more]), [[true, false], [false, true]]);
  for (let i = 0; i < 9; i++) { await p.act("hour", { id: "from", by: -1 }); await p.act("hour", { id: "to", by: 1 }); } assert.deepEqual([h().from, h().to], [5, 24]); assert.deepEqual(h().ends.map((e) => [e.less, e.more]), [[false, true], [true, false]]); over(p);
});
test("示範時間：暫停、繼續、換速度；重設之後拿得回來", async () => {
  const p = await open(), d = () => p.view("cset").demo; assert.equal(p.view("cset").law, null); await p.act("play", { on: false }); assert.ok(!d().playing && d().btn === "繼續"); await p.act("speed", { id: "120" }); assert.equal(d().at, "120"); await p.act("speed", { id: "7" }); assert.equal(d().at, "120", "沒有這種速度");
  const ids = () => p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks).map((t) => t.id).sort(); await p.act("say", { text: "把這週新品寫文案，發到 IG" }); const mine = ids(); assert.equal(p.view("cset").wipe.bring, "");
  await p.act("wipe"); assert.notDeepEqual(ids(), mine); assert.ok(p.view("cset").wipe.bring, "拿得回來"); await p.act("bring"); assert.deepEqual(ids(), mine); assert.equal(p.view("cset").wipe.bring, ""); await p.act("bring"); over(p);
});

test("功能：關掉就停住、打開再接著做；同一個動作按兩次不會變成反過來", async () => {
  const p = await open(), mod = () => p.view("modules").works.lanes.flatMap((l) => l.mods).find((m) => m.id === "patrol"), n = () => p.view("modules").fact.n, all = n(); assert.ok(mod().on && mod().live && mod().pct >= 0);
  for (let i = 0; i < 2; i++) assert.equal(await p.act("moduleOn", { id: "patrol", on: false }), false); assert.ok(!mod().on && !mod().live && mod().pct === null); assert.equal(n(), all - 1); const one = p.view("module", { id: "patrol" }).one; assert.ok(!one.on && !one.now.live && one.word !== p.view("module", { id: "post" }).one.word);
  for (let i = 0; i < 2; i++) assert.equal(await p.act("moduleOn", { id: "patrol", on: true }), true); assert.equal(n(), all); assert.ok(p.view("module", { id: "patrol" }).one.on); over(p);
});
test("換人：交給別的 bot，名單上馬上換成它；提示上可以復原", async () => {
  const p = await open(), who = () => p.view("module", { id: "copy" }).one.who, mine = () => p.view("movers", { id: "copy" }).groups.flatMap((g) => g.bots).filter((b) => b.mine).map((b) => b.id), was = who();
  assert.equal(mine().length, 1); await p.act("moduleTo", { id: "copy", bot: "code" }); assert.deepEqual(mine(), ["code"]); assert.notEqual(who().name, was.name); await undo(p); assert.deepEqual(who(), was); over(p);
});

test("記一句：記得進去、一樣的不重複、電話帳號不放；關掉、改內容、換專案、刪掉再復原", async () => {
  const p = await open(), rows = (id = "copy") => p.view("project", { id }).one.notes.rows, add = (text, project = "copy") => p.act("noteAdd", { project, text }), n = rows().length;
  assert.equal(await add("結尾放一個問句"), true); assert.equal(rows().length, n + 1); const it = rows().find((x) => x.text === "結尾放一個問句"); assert.ok(it.on);
  assert.equal(await add("結尾放一個問句"), false); assert.match(toast(p).text, /本來就有/); assert.equal(await add(" "), false); assert.match(toast(p).text, /先寫一句/); assert.equal(await add("0912345678"), false); assert.equal(await add("寫一句", "沒有這個"), false); assert.equal(rows().length, n + 1);
  assert.equal(await p.act("noteOn", { id: it.id, on: false }), false); assert.ok(!rows().find((x) => x.id === it.id).on); assert.equal(await p.act("noteOn", { id: "沒有這件", on: true }), false);
  await assert.rejects(p.act("noteSave", { id: it.id, text: " ", project: "copy" }), /最少 2 個字/); await p.act("noteSave", { id: it.id, text: "結尾放兩個問句", project: "poster" }); assert.equal(rows().length, n); assert.ok(rows("poster").some((x) => x.text === "結尾放兩個問句"));
  await p.act("noteDrop", { id: it.id }); assert.ok(!rows("poster").some((x) => x.id === it.id)); assert.equal(p.view("noteEdit", { id: it.id }), null); await undo(p); assert.ok(rows("poster").some((x) => x.id === it.id)); over(p);
});
test("開專案：沒寫名字會說、開好就進得去；改名字和「提到哪些字就算」；收掉再復原", async () => {
  const p = await open(), names = () => p.view("projects").folders.map((f) => f.name); await assert.rejects(p.act("projectNew", { name: " " }), /\S/);
  const id = await p.act("projectNew", { name: "聖誕節活動" }); assert.ok(names().includes("聖誕節活動")); assert.equal(p.view("project", { id }).one.name, "聖誕節活動"); assert.ok(p.view("projectEdit", { id }).own);
  await p.act("projectSave", { id, name: "聖誕節", words: "聖誕、耶誕" }); const e = p.view("projectEdit", { id }); assert.equal(e.name, "聖誕節"); assert.match(e.words, /耶誕/);
  await p.act("projectDrop", { id }); assert.ok(!names().includes("聖誕節")); assert.ok(p.view("project", { id }).gone); await undo(p); assert.equal(p.view("project", { id }).one.name, "聖誕節");
  await p.act("projectSave", { id: "copy", name: "貼文文案" }); assert.equal(p.view("project", { id: "copy" }).one.name, "貼文文案"); assert.equal(p.view("projectEdit", { id: "all" }), null, "「大家都要知道」不能改名、不能收掉"); over(p);
});
test("從別的 AI 搬進來：先看有幾件、略過哪幾行，還沒按就不動；搬了說放到哪裡，復原就全部拿掉；一樣的再搬一次說得出為什麼沒有", async () => {
  const p = await open(), n = () => p.view("projects").nums.map((x) => x.n), was = n(), text = "好的，以下是整理：\n- 宣傳圖右下角放網址\n- 貼文最多三個標籤\n- 回客人先說謝謝";
  const see = p.view("bringSee", { text }); assert.equal(see.n, 3); assert.ok(see.skip.length === 1 && see.skipSay); assert.deepEqual(n(), was); assert.equal(p.view("bringSee").n, 0);
  const got = await p.act("bringIn", { ai: "chatgpt", text }); assert.equal(got.n, 3); assert.equal(got.places.reduce((a, x) => a + Number(/\d+/.exec(x.text)[0]), 0), 3); assert.equal(n()[2], was[2] + 3); assert.match(p.view("mind", { ai: "chatgpt" }).one.notes.rows.map((x) => x.text).join(), /三個標籤/);
  assert.equal(await p.act("bringIn", { ai: "chatgpt", text }), null); assert.match(toast(p).text, /本來就記著/); await p.act("bringUndo"); assert.deepEqual(n(), was); await p.act("bringUndo"); assert.deepEqual(n(), was);
  const all = p.view("carry"), one = p.view("carry", { id: "copy" }); assert.ok(all.text.length > one.text.length && /文案/.test(one.title)); assert.equal(p.view("carry", { id: "沒有這個" }).title, all.title); over(p);
});
