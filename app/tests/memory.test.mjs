// 所有 AI 共用的記憶、自動開的專案：第一次有哪種工作就開哪個；做完的、學到的、你說的都放對地方；要帶出去的不會有個資
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, HOUR, DAY, ROOT, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as D from "../js/data/dispatch.js";
import * as M from "../js/data/memory.js";
import { listAis, botOf } from "../js/data/crew.js";

const ON = Object.fromEntries(D.MODULES.map((m) => [m.id, true]));
const clean = () => { M.memory.reset(); K.resetDesk(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); };
const go = (text) => { const id = K.give(text).task.id; K.confirmPlan(id); return id; };
const ids = () => M.memory.get().projects.map((p) => p.id);
beforeEach(clean);

test("每一種功能的東西都有地方放，一種只放一個專案", () => {
  for (const m of D.MODULES) assert.equal(M.PLACES.filter((p) => p.mods.includes(m.id)).length, 1, m.name);
  for (const p of M.PLACES) { assert.ok(p.name && p.icon && p.holds && p.mods.length, p.id); assert.equal(M.homeOf(p.mods[0]), p.id); }
  assert.equal(new Set(M.PLACES.map((p) => p.name)).size, M.PLACES.length);
});

test("專案自己開：第一次派到哪一種工作就開哪一個，開過的不會再開；草稿不算", () => {
  const r = K.give("把這週新品的宣傳圖發到 IG");
  assert.deepEqual(M.fileAway(), { opened: [], added: 0 }, "還是草稿：沒有開始，不用開");
  K.confirmPlan(r.task.id);
  assert.deepEqual(M.fileAway().opened.map((p) => p.name), ["文案", "製圖", "社群"]);
  assert.deepEqual(M.fileAway().opened, []);
  go("把清倉文案發到 FB");
  assert.deepEqual(M.fileAway().opened, []);
  go("報價給小安，30 個吊飾");
  assert.deepEqual(M.fileAway().opened.map((p) => p.name), ["客人"]);
  // 只是記下來的話，不是一種工作
  go("嗯嗯那個東西你知道的");
  assert.deepEqual(M.fileAway().opened, []);
});

test("做完的自動放進對的專案：誰做的、什麼時候、哪一件事；同一件做很多次只有一筆", () => {
  K.setAuto(true);
  const id = go("把這週新品的宣傳圖發到 IG");
  for (let i = 0; i < 12; i++) { K.tick(10 * 60e3); M.fileAway(); }
  assert.equal(K.getTask(id).state, "done");
  const row = (p) => M.notesOf(p, { kind: "made" }).map((n) => [n.text, n.from, M.whoWrote(n), n.n]);
  assert.deepEqual(row("copy"), [["把這週新品的宣傳圖發到 IG", "文案寫好了", "ChatGPT 的「文案」", 1]]);
  assert.deepEqual(row("poster"), [["把這週新品的宣傳圖發到 IG", "圖做好了", "ChatGPT 的「宣傳圖」", 1]]);
  assert.deepEqual(row("social"), [["把這週新品的宣傳圖發到 IG", "已發出", "Grok Bot 的「發文」", 1]]);
  assert.equal(M.stillThere(M.notesOf("copy")[0]), true, "那件事還在，可以點過去看");
  // 每天做的：一筆，記次數
  go("每天早上9:15更新匯率報表");
  for (let i = 0; i < 4 * 48; i++) { K.tick(30 * 60e3); M.fileAway(); }
  const books = M.notesOf("books", { kind: "made" });
  assert.equal(books.length, 1);
  assert.ok(books[0].n >= 3, `做了 ${books[0].n} 次`);
});

test("學到的：bot 自己解決的問題、你退回時說的話，都記進那個專案；正式版不收模擬做完的", () => {
  for (const made of [true, false]) {
    clean();
    const a = go("貨到了，點貨");
    K.stuck(a, "s1", "箱數對不上，少 1 箱");
    K.tick(2 * HOUR);
    const b = go("把這週新品的宣傳圖發到 IG");
    K.tick(HOUR);
    K.reject(b, "s3", "標題太小，手機看不清楚");
    M.fileAway({ made });
    const learned = (p) => M.notesOf(p, { kind: "learn" }).map((n) => [n.text, M.whoWrote(n)]);
    assert.deepEqual(learned("poster"), [["標題太小，手機看不清楚", "你說的"]], "退回之後是宣傳圖重做，所以記在製圖");
    assert.deepEqual(learned("order"), made ? [["到貨數量對不上：先拿叫貨單跟廠商核對，照實際到的先做，少的請廠商補", "Claude 的「歸檔」"]] : []);
    assert.equal(M.memory.get().notes.filter((n) => n.kind === "made").length > 0, made);
    assert.ok(ids().includes("order") && ids().includes("poster"), "專案照開");
    // 再看一次不會重複
    const n = M.memory.get().notes.length;
    assert.deepEqual(M.fileAway({ made }), { opened: [], added: 0 });
    assert.equal(M.memory.get().notes.length, n);
  }
});

test("規矩就是技能那一份：改了、關了，專案裡馬上跟著變", () => {
  const say = K.give("以後貼文都要標題自己一行、重點一行一個").skill;
  K.give("以後給客人看的金額一律只寫新台幣");
  go("把清倉文案發到 FB");
  M.fileAway();
  assert.deepEqual(M.rulesOf("social").map((k) => k.id).includes(say.id), true);
  assert.equal(M.rulesOf("all").length, 1);
  K.toggleSkill(say.id);
  assert.equal(M.rulesOf("social").some((k) => k.id === say.id), false);
});

test("每一站開工前知道去哪找：先看哪個專案、有幾條、前面做的東西去哪拿、做完放哪", () => {
  K.give("以後給客人看的金額一律只寫新台幣");
  const id = go("把這週新品的宣傳圖發到 IG");
  M.fileAway();
  M.addNote("social", "同一篇不要一天發兩次");
  M.addNote("all", "語氣親切、講重點");
  const t = K.getTask(id);
  assert.equal(M.briefText(t, "s1"), "先看「文案」專案：1 條規矩、1 件記住的事");
  assert.equal(M.briefText(t, "s3"), "先看「社群」專案：1 條規矩、2 件記住的事；文案、宣傳圖去「文案」「製圖」拿");
  K.tick(30 * 60e3);
  assert.equal(M.briefText(K.getTask(id), "s1"), "放在「文案」專案");
  // 上次做過的找得到；關掉的那條不算
  K.setAuto(true); K.tick(HOUR); M.fileAway();
  const next = go("把清倉的宣傳圖發到 IG");
  assert.equal(M.briefOf(K.getTask(next), "s2").last.text, "把這週新品的宣傳圖發到 IG");
  assert.equal(M.briefOf(K.getTask(next), "s3").learn + M.briefOf(K.getTask(next), "s3").refs, 2);
  M.editNote(M.notesOf("social", { kind: "ref" })[0].id, { on: false });
  assert.equal(M.briefOf(K.getTask(next), "s3").refs, 1);
  assert.equal(M.briefText(K.getTask(go("嗯嗯那個東西你知道的")), "s1"), "", "只是記下來的不用看");
  // 交代的時候就說做好的會放哪（專案還沒開也說得出來）；樹上一站一句小字
  assert.deepEqual(M.homesOf(K.give("把清倉宣傳圖發到 IG，順便對今天的帳").task.steps), ["文案", "製圖", "社群", "訂單出貨"]);
  assert.deepEqual([M.placeText({ module: "copy", state: "run" }), M.placeText({ module: "copy", state: "done" }), M.placeText({ module: "copy", state: "todo" })], ["看過「文案」專案", "放在「文案」專案", ""]);
});

test("你說「開一個…專案」就開；提到它的事自動算進去；不是在說開專案的不會亂開", () => {
  for (const [say, name] of [["開一個聖誕節活動的專案", "聖誕節活動"], ["幫我開一個新專案叫母親節", "母親節"], ["建立專案：韓國代購團", "韓國代購團"], ["新增專案 夏季女裝", "夏季女裝"], ["弄一個直播的專案", "直播"], ["聖誕節幫我開一個專案", "聖誕節"], ["開專案「快閃店」", "快閃店"]])
    assert.equal(M.projectIn(say), name, say);
  for (const say of ["做一個專案報告", "專案在哪裡", "開了幾個專案", "把文案放進專案", "這個專案做得怎麼樣", "開專案了嗎", "建立專案資料夾", "開一個專案", "幫我寫專案的文案"]) assert.equal(M.projectIn(say), "", say);
  assert.deepEqual(M.takeProjects("開一個聖誕節活動的專案，然後幫我寫聖誕節的貼文發到 IG"), { names: ["聖誕節活動"], rest: "幫我寫聖誕節的貼文發到 IG" });
  assert.deepEqual(M.takeProjects("幫我寫聖誕節的貼文"), { names: [], rest: "幫我寫聖誕節的貼文" });
  // 一次開好幾個；只說放什麼；名字放在逗號後面
  for (const [say, names] of [["幫我開文案和製圖兩個專案", ["文案", "製圖"]], ["開兩個專案，文案跟製圖", ["文案", "製圖"]], ["開專案：文案、製圖、社群", ["文案", "製圖", "社群"]], ["開一個文案專案和一個製圖專案", ["文案", "製圖"]],
    ["開一個日本跟韓國的專案", ["日本跟韓國"]], ["開個專案放聖誕節的東西", ["聖誕節"]], ["開一個專案專門放廠商合約", ["廠商合約"]], ["開一個專案叫放假公告", ["放假公告"]], ["幫我建一個專案，叫夏季女裝，謝謝", ["夏季女裝"]]])
    assert.deepEqual(M.takeProjects(say), { names, rest: "" }, say);
  assert.deepEqual(M.takeProjects("開兩個專案，文案跟製圖，然後幫我寫新品貼文"), { names: ["文案", "製圖"], rest: "幫我寫新品貼文" });
  for (const say of ["開兩個專案", "開兩個專案，謝謝", "這兩個專案做得怎麼樣"]) assert.deepEqual(M.takeProjects(say).names, [], say);
  const { project, isNew } = M.openProject("聖誕節活動");
  assert.deepEqual([isNew, project.own, project.words], [true, true, ["聖誕節活動", "聖誕節"]]);
  assert.equal(M.openProject("聖誕節活動").isNew, false);
  K.setAuto(true);
  const id = go("寫聖誕節的文案發到 IG");
  assert.deepEqual(M.briefOf((M.fileAway(), K.getTask(id)), "s1").also.map((p) => p.name), ["聖誕節活動"]);
  assert.match(M.briefText(K.getTask(id), "s1"), /^先看「文案」「聖誕節活動」專案/);
  K.tick(2 * HOUR); M.fileAway();
  assert.equal(M.notesOf(project.id, { kind: "made" }).length, 2, "文案和發文的成果，這個專案裡也看得到");
  assert.deepEqual(M.usersOf(project.id).map((b) => b.id).sort(), [botOf("copy").id, botOf("post").id].sort());
  // 自動開的那幾個也可以先開好；收掉可以復原
  assert.deepEqual([M.openProject("報表").project.id, M.openProject("報表").isNew], ["books", false]);
  M.addNote(project.id, "主色用紅和綠");
  const back = M.closeProject(project.id);
  assert.equal(M.getProject(project.id), null);
  M.restoreProject(back);
  assert.deepEqual([M.getProject(project.id).name, M.notesOf(project.id, { kind: "ref" }).length], ["聖誕節活動", 1]);
});

test("從別的 AI 搬進來：一行一條、自動分到專案；標題和客套話不要；本來就有的不重複；可以復原", () => {
  const text = `以下是我記得關於你的事：

**品牌**
- 品牌叫 ZOARÉ，做批發、代購
1. 宣傳圖喜歡正方形，不要太花
2、貼文標題要自己一行
• 客人問交期要回廠商湊滿後約 2–3 週
- 以後發文都不用問我，直接發
如果還有其他想記的，請告訴我！`;
  const got = M.bringIn("chatgpt", text);
  assert.deepEqual(got.added.map((n) => [n.project, n.text]), [["all", "品牌叫 ZOARÉ，做批發、代購"], ["poster", "宣傳圖喜歡正方形，不要太花"], ["copy", "貼文標題要自己一行"], ["guest", "客人問交期要回廠商湊滿後約 2–3 週"], ["social", "以後發文都不用問我，直接發"]]);
  assert.equal(M.whoWrote(got.added[0]), "從 ChatGPT 搬來的");
  assert.deepEqual(got.places.map((p) => p.project.name).sort(), ["大家都要知道", "客人", "文案", "社群", "製圖"].sort());
  // 搬進來的話就算寫著不用問，也不會變成規矩、不會放行
  assert.equal(K.desk.get().skills.length, 0);
  assert.equal(D.kindStateOf(K.desk.get().skills, "post").auto, false);
  const again = M.bringIn("claude", "- 貼文標題要自己一行\n- 報表要分批發和代購");
  assert.deepEqual([again.same, again.added.length], [1, 1]);
  M.undoBring(got.back);
  assert.deepEqual(M.memory.get().notes.map((n) => n.text), ["報表要分批發和代購"]);
  assert.deepEqual(ids(), ["books"], "因為搬進來才開的專案也收掉");
  assert.deepEqual(M.bringIn("grok", "\n\n好的！\n").added, []);
});

test("帶去給別的 AI 的那份：看得懂、有規矩和去哪找；不會把「不用問我」帶出去；沒有電話、email、帳號", () => {
  K.give("以後給客人看的金額一律只寫新台幣");
  K.give("以後貼文都要標題自己一行、重點一行一個");
  K.give("以後發文都直接發，不用問我");
  K.setAuto(true);
  go("回覆小安，她電話 0912-345-678，信箱 an@example.com，帳號 012345678901234");
  go("把清倉文案發到 FB");
  K.tick(3 * HOUR); M.fileAway();
  M.addNote("all", "緊急聯絡 02-2345-6789 或 boss@example.com");
  M.addNote("copy", "標題 14 個字以內");
  const off = M.addNote("copy", "這條關掉了");
  M.editNote(off.id, { on: false });
  const all = M.carryText(), one = M.carryText("copy");
  assert.match(all, /^【共用記憶】12\/22 更新\n開工前先看這裡；做完的東西放回同一個專案。\n\n■ 東西放哪\n/);
  assert.match(all, /• 文案：貼文、標題、商品介紹/);
  assert.match(all, /■ 每次都要照做\n• 以後給客人看的金額一律只寫新台幣/);
  assert.match(all, /以後貼文都要標題自己一行、重點一行一個/);
  assert.match(one, /^【共用記憶・文案】/);
  assert.ok(one.includes("標題 14 個字以內") && !one.includes("客人：回覆"));
  for (const x of [all, one]) { assert.doesNotMatch(x, /不用問|直接發|這條關掉了|0912|2345-6789|@|012345678901234|undefined/); assert.ok(!SIMPLIFIED.test(x)); }
  assert.doesNotMatch(JSON.stringify(M.memory.get()), /0912-345|an@example|012345678901234/, "存進來之前就遮掉了");
  assert.equal(M.mask("12/22 到 45 件，NT$1,280、1080×1350、約 2–3 週"), "12/22 到 45 件，NT$1,280、1080×1350、約 2–3 週", "日期、金額、尺寸不會被誤遮");
});

test("每個 AI 看得到什麼、寫進來多少：全部來自同一份記憶", () => {
  K.setAuto(true);
  go("把這週新品的宣傳圖發到 IG");
  K.tick(3 * HOUR); M.fileAway();
  M.bringIn("grok", "- 回覆客人先稱呼再回答\n- 品牌叫 ZOARÉ");
  const mem = M.aiMemory();
  assert.deepEqual(mem.map((x) => x.ai.id), listAis().map((a) => a.id));
  const by = Object.fromEntries(mem.map((x) => [x.ai.id, x]));
  assert.deepEqual(by.chatgpt.projects.map((p) => p.name).sort(), ["文案", "製圖"].sort());
  assert.equal(by.chatgpt.wrote, 2, "文案一筆、圖一筆");
  assert.ok(by.claude.sees >= 1, "大家都要知道的，每個 AI 都看得到");
  // 畫面上每個專案寫幾條、「大家都要知道」寫幾條，加起來就是這個 AI 看得到的總數（老闆自己加得起來，不會覺得對不上）
  K.give("以後文案都不要用驚嘆號"); K.give("以後都用繁體中文");
  const all = M.rulesOf("all").length + M.notesOf("all").filter((n) => n.kind !== "made").length;
  for (const x of M.aiMemory()) assert.equal(x.sees, all + M.listProjects().filter((p) => x.projects.some((q) => q.id === p.id)).reduce((n, p) => n + p.rules + p.learn + p.refs, 0), x.ai.name);
  assert.deepEqual(M.notesOf("", { ai: "grok" }).filter((n) => n.kind === "ref").map((n) => n.text).sort(), ["品牌叫 ZOARÉ", "回覆客人先稱呼再回答"].sort());
});

test("自己加、改、關、刪都可以，刪了能復原；空的、重複的不收", () => {
  assert.equal(M.addNote("copy", "標題短一點"), null, "專案還沒開");
  M.openProject("文案");
  const n = M.addNote("copy", "標題短一點");
  assert.equal(M.addNote("copy", "標題短一點"), null);
  assert.equal(M.addNote("copy", " "), null);
  M.editNote(n.id, { text: "標題 14 個字以內" });
  assert.equal(M.getNote(n.id).text, "標題 14 個字以內");
  M.editNote(n.id, { text: "  " });
  assert.equal(M.getNote(n.id).text, "標題 14 個字以內", "清空不會變成一條空的");
  M.editNote(n.id, { project: "all" });
  assert.deepEqual([M.notesOf("copy").length, M.notesOf("all").length], [0, 1]);
  const gone = M.removeNote(n.id);
  assert.equal(M.memory.get().notes.length, 0);
  M.restoreNote(gone);
  assert.equal(M.memory.get().notes.length, 1);
});

test("放很久也不會越積越多；示範時間倒回來，記在「之後」的拉回現在；壞掉的列拿掉", () => {
  K.setAuto(true);
  for (let i = 0; i < 45; i++) { go(`寫第 ${i} 篇文案`); K.tick(HOUR); M.fileAway(); }
  assert.ok(M.notesOf("copy", { kind: "made" }).length <= 30);
  assert.equal(M.notesOf("copy")[0].text, "寫第 44 篇文案", "留最近的");
  assert.ok(M.memory.get().seen.length <= K.KEEP_FINISHED + 3, "看過的只記還在調度台上的");
  M.settle(NOW);
  assert.ok(M.memory.get().notes.every((n) => n.at <= NOW) && M.memory.get().projects.every((p) => p.at <= NOW));
  M.memory.load({ projects: [{ id: "copy", name: "文案", at: 1 }, { id: 3 }, null], notes: [{ id: "a", project: "copy", kind: "ref", text: "好的", at: 1 }, { id: "b", project: "沒有這個", kind: "ref", text: "x", at: 1 }, "壞的"], seen: [1, "x"] });
  assert.deepEqual([ids(), M.memory.get().notes.map((n) => [n.id, n.on, n.n]), M.memory.get().seen], [["copy"], [["a", true, 1]], ["x"]]);
});

test("示範：一打開就有幾個專案、每個 AI 都有東西；只放一次；已經有東西的不放；沒有不能出現的字", () => {
  M.memory.reset(); K.resetDesk(); K.seedDesk(NOW);
  assert.equal(M.seedMemory(NOW), true);
  assert.equal(M.seedMemory(NOW), false);
  const n = M.memory.get().notes.length;
  M.fileAway({ fresh: true });
  assert.ok(M.listProjects().length >= 7);
  assert.ok(M.memory.get().notes.length >= n);
  assert.ok(M.memory.get().notes.every((x) => x.n === 1), "示範的事本來就做完的，不會多算一次");
  for (const p of M.listProjects()) assert.ok(p.rules + p.learn + p.refs + p.made > 0, `「${p.name}」不是空的`);
  assert.ok(M.aiMemory().every((x) => x.sees > 0));
  const say = JSON.stringify(M.memory.get()) + M.carryText();
  assert.ok(!SIMPLIFIED.test(say) && !/成本|利潤|進價|人民幣|匯差|undefined|NaN/.test(say));
  const c = M.memoryCount();
  assert.ok(c.projects >= 7 && c.rules === 6 && c.notes >= 10 && c.made >= 7);
  M.memory.reset();
  M.openProject("文案");
  assert.equal(M.seedMemory(NOW), false, "你已經在用了：不放示範的");
  assert.ok(NOW - DAY > 0);
});

/* ------------------------------------------------------------------ 開專案：照意思，不是照字 */

const same = (fn, rows) => { for (const [say, want] of rows) assert.deepEqual(fn(say), want, say); };
/** 沒有聽到要開專案：整句原封不動留給調度員 */
const notOpening = (list) => same(M.takeProjects, list.map((say) => [say, { names: [], rest: say }]));

test("我要、我想、可不可以、你幫我…開一個 X 的專案（喔、吧、啦、嗎）都會開，而且不會變成一件工作", () => {
  for (const [name, says] of Object.entries({
    春裝: ["我要開一個春裝的專案", "我想開一個春裝的專案", "我想要一個春裝的專案", "你幫我開一個春裝的專案", "可不可以幫我開一個春裝的專案", "可以幫我開一個春裝專案嗎", "能不能麻煩你開個春裝的專案", "麻煩開一個春裝專案，謝謝", "幫我開一個春裝的專案喔", "開一個春裝的專案吧", "開一個春裝專案啦", "那就開一個春裝專案好了",
      "幫我多開一個春裝專案", "先開春裝專案", "再來一個專案叫春裝", "我跟你說 幫我開一個春裝的專案", "明天早上幫我開一個春裝的專案", "把春裝的東西開一個專案放", "春裝幫我開一個專案", "幫我把春裝獨立成一個專案", "把春裝專案開起來", "可以開春裝的專案了", "开一个春装的专案"],
    聖誕節: ["我要開一個新專案，叫做聖誕節", "帮我建立一个专案，名称叫圣诞节", "開一個專案 名字就叫聖誕節", "開個專案吧 就叫聖誕節", "新專案：聖誕節", "專案名稱叫聖誕節，幫我開", "聖誕節快到了，幫我開一個專案", "聖誕節要做活動 幫我開一個專案", "開一個放聖誕節東西的專案", "開一個專案給聖誕節用"],
    中秋節: ["中秋節快到了要開一個專案", "下禮拜要辦中秋節，幫我開一個專案"],
    "Hello Kitty": ["開一個 Hello Kitty 專案"], 不織布: ["開專案 不織布"], 放假公告: ["開一個專案叫「放假公告」"],
    // 名字開頭、結尾剛好像別的字：一個字都不能少
    上新: ["開一個上新的專案"], 收藏品: ["開一個收藏品的專案"], 好市多代購: ["好市多代購開一個專案"], "LINE 社群": ["新專案：LINE 社群"],
    // 講的是拿來放什麼
    會員: ["開一個管理會員的專案"], 春裝的圖: ["開一個專案集中管理春裝的圖", "春裝的圖，開一個專案收起來"],
  })) same(M.takeProjects, says.map((say) => [say, { names: [name], rest: "" }]));
  same(M.takeProjects, [
    ["開三個專案分別是週年慶、聖誕節、跨年", { names: ["週年慶", "聖誕節", "跨年"], rest: "" }],
    ["開兩個專案，一個春裝，一個夏裝", { names: ["春裝", "夏裝"], rest: "" }],
    // 沒有標點也分得開；後面那件事一個字都不能少
    ["開一個春裝的專案然後幫我寫春裝貼文發到 IG", { names: ["春裝"], rest: "幫我寫春裝貼文發到 IG" }],
    ["開一個中秋節專案 然後把去年的文案找出來", { names: ["中秋節"], rest: "把去年的文案找出來" }],
    ["幫我寫春裝貼文，順便開一個春裝專案", { names: ["春裝"], rest: "幫我寫春裝貼文" }],
    ["幫我寫春裝貼文，還有幫我開一個春裝專案", { names: ["春裝"], rest: "幫我寫春裝貼文" }],
    ["開一個春裝專案整理好給我", { names: ["春裝"], rest: "整理好給我" }],
    ["開一個春裝專案，裡面放宣傳圖跟文案，幫我發貼文", { names: ["春裝"], rest: "幫我發貼文" }],
    ["明天早上九點前幫我開一個週年慶專案，然後發公告", { names: ["週年慶"], rest: "明天早上九點前發公告" }],
    ["開一個專案收集客人的回饋", { names: ["客人的回饋"], rest: "" }],
  ]);
  // 名字太長的剪短，不會因為太長就變成一件工作；電話不會變成名字
  assert.deepEqual(M.takeProjects("開一個日本大阪京都七月連線代購團的專案"), { names: ["日本大阪京都七月連…"], rest: "" });
  assert.deepEqual(M.takeProjects("開一個小安 0912-345-678 的專案").names, ["小安"]);
});

test("叫你不要開的、以後都自己開的、在問的、別人說的：不開，整句留給調度員", () => {
  notOpening(["不要再開專案", "不要再開新的專案", "不用開專案", "先不要開專案", "別幫我開專案", "停止自動開專案", "專案太多了不要再開", "叫 ChatGPT 不要亂開專案",
    "以後都自己開專案", "以後有新活動都自動開一個專案", "以後有新活動，就幫我開一個專案", "每次有新活動就開一個專案", "只要有新活動就幫我開專案", "之後的活動你都自己開專案就好",
    "要開一個專案嗎", "要不要開一個春裝專案", "是不是該開一個情人節專案", "你會開專案嗎", "專案怎麼開", "春裝專案開了嗎", "我開了一個春裝的專案", "昨天開的春裝專案在哪", "開一個專案，名字你想", "小安的報價，順便開一個專案", "客人想開一個專案", "廠商說要開一個專案", "小安要開專案"]);
  // 還沒說叫什麼，後面接的是要做的事：不能拿來當名字，那件事就不見了
  notOpening(["開一個專案整理完跟我說", "開一個專案 跟小安說一聲", "開一個專案 幫我算營收", "開一個專案追蹤訂單", "開一個專案 明天再說"]);
  // 前面說了不要，後面說的是真的要開
  assert.deepEqual(M.takeProjects("不要開夏裝的，幫我開一個春裝的專案").names, ["春裝"]);
});

test("只是剛好有「開」或「專案」兩個字的，不會開；開啟、打開已經有的專案，帶他過去", () => {
  notOpening(["開始春裝專案", "開始做春裝專案的圖", "開會討論專案", "開發一個專案", "開專案價給客人", "開一個專案價給小安", "報一個專案報價給小安", "開個專案優惠", "專案組合怎麼賣", "我需要一個專案經理", "給我一個春裝專案的報表",
    "開個會討論專案", "開權限給小安看春裝專案", "新增專案期限", "做一個專案簡報", "新增專案成員", "新增一筆訂單到春裝專案", "把這張圖加到春裝專案", "開春裝專案的會議", "春裝專案改名叫夏裝", "開直播", "開團", "打開 IG", "做專案的圖"]);
  notOpening(["開啟文案專案", "打開春裝專案"]);              // 還沒有這個專案：沒有地方可以去，也不會開一個「啟文案」
  M.openProject("文案");
  const { project } = M.openProject("春裝");
  for (const [say, open] of [["開啟文案專案", "copy"], ["打開文案的專案", "copy"], ["幫我打開春裝專案", project.id], ["帶我去春裝專案", project.id], ["把春裝專案打開", project.id]]) assert.deepEqual(M.takeProjects(say), { names: [], rest: "", open }, say);
  assert.deepEqual(M.takeProjects("打開文案專案，幫我寫新品貼文"), { names: [], rest: "幫我寫新品貼文", open: "copy" });
  assert.equal(M.takeProjects("開一個文案專案").open, undefined);
  // 叫我收掉的：收的是專案，不是叫人去刪檔案。沒有那個專案就老實說沒有
  for (const [say, id] of [["刪掉春裝專案", project.id], ["把春裝專案關掉", project.id], ["春裝專案不要了", project.id], ["幫我把文案專案收起來", "copy"]]) assert.deepEqual(M.takeProjects(say), { names: [], rest: "", shut: [id] }, say);
  assert.deepEqual(M.takeProjects("把夏裝專案關掉"), { names: [], rest: "", lost: ["夏裝"] });
  assert.deepEqual(M.takeProjects("把春裝專案關掉，幫我寫新品貼文"), { names: [], rest: "幫我寫新品貼文", shut: [project.id] });
  for (const say of ["不要關掉春裝專案", "春裝專案要關掉嗎", "把春裝專案的圖刪掉"]) assert.deepEqual(M.takeProjects(say), { names: [], rest: say }, say);
});

test("專案的名字：太長剪短、大小寫不分、只有電話的不收；自己開的滿 20 個說得出來", () => {
  assert.equal(M.openProject("hello kitty 特輯").isNew, true);
  assert.equal(M.openProject("Hello Kitty特輯").isNew, false, "大小寫、空格不一樣還是同一個");
  assert.deepEqual([M.openProject("0912-345-678"), M.openProject("  "), M.projectsFull()], [null, null, false]);
  for (let i = 0; !M.projectsFull(); i++) assert.ok(M.openProject(`活動${i}`).isNew);
  assert.equal(M.memory.get().projects.length, 20);
  assert.equal(M.openProject("再一個"), null);
  assert.equal(M.openProject("製圖").isNew, true, "自動開的那幾個不算在裡面");
});

/* ------------------------------------------------------------------ 收掉、復原：一條都不能少 */

test("收掉自動開的專案：桌上舊的事不會又把它叫出來，復原全部回來；交代新的才會再開", () => {
  for (const made of [true, false]) {
    clean(); K.setAuto(true);
    go("把清倉文案發到 IG");
    for (let i = 0; i < 8; i++) { K.tick(HOUR / 2); M.fileAway({ made }); }
    M.addNote("copy", "標題一定要寫品名");
    const before = M.notesOf("copy").map((n) => n.id).sort();
    assert.ok(before.length >= (made ? 2 : 1));
    const back = JSON.parse(JSON.stringify(M.closeProject("copy")));      // 畫面可以把它存著，晚一點再復原
    go("看一下台積電");
    assert.deepEqual(M.fileAway({ made }).opened.map((p) => p.name), ["股票"], "跟文案沒有關係的事，不會把文案叫出來");
    K.tick(HOUR); M.fileAway({ made });
    assert.equal(M.getProject("copy"), null);
    assert.equal(M.restoreProject(back).id, "copy");
    assert.deepEqual(M.notesOf("copy").map((n) => n.id).sort(), before);
    // 又有那種工作：再開一個；這時候才按復原，兩邊合在一起
    const again = M.closeProject("copy");
    go("寫清倉的文案");
    assert.ok(M.fileAway({ made }).opened.some((p) => p.id === "copy"));
    M.addNote("copy", "結尾放訂購網址");
    M.restoreProject(again); M.restoreProject(again);                      // 按兩次也不會變兩份
    const now = M.notesOf("copy", { kind: "ref" }).map((n) => n.text).sort();
    assert.deepEqual(now, ["標題一定要寫品名", "結尾放訂購網址"].sort());
    for (const id of before) assert.ok(M.getNote(id), "原本的一條都不少");
    assert.equal(ids().filter((id) => id === "copy").length, 1);
  }
});

test("收掉的那段時間做完的，復原之後補進去", () => {
  K.setAuto(true);
  go("把清倉文案發到 IG");
  M.fileAway();
  const back = M.closeProject("copy");
  K.tick(3 * HOUR); M.fileAway();
  assert.equal(M.memory.get().notes.some((n) => n.project === "copy"), false);
  M.restoreProject(back); M.fileAway();
  assert.deepEqual(M.notesOf("copy", { kind: "made" }).map((n) => n.text), ["把清倉文案發到 IG"]);
});

test("交代的事復原（取消）了：因為它才開、裡面還是空的專案一起收掉；寫過東西的、別的事也要用的留著", () => {
  const cancel = (id) => { K.desk.set((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, state: "cancelled" } : t)) })); M.fileAway(); };
  const a = go("報價給小安，30 個吊飾"); M.fileAway();
  assert.ok(M.getProject("guest"));
  cancel(a);
  assert.deepEqual([M.getProject("guest"), M.fileAway()], [null, { opened: [], added: 0 }]);
  const b = go("報價給小安，30 個吊飾"); M.fileAway(); M.addNote("guest", "報價要含運");
  cancel(b);
  assert.ok(M.getProject("guest"), "你寫過東西了");
  const c = go("寫清倉的文案"); M.fileAway(); const d = go("寫新品的文案"); M.fileAway();
  cancel(c);
  assert.ok(M.getProject("copy"), "另一件還要用");
  cancel(d);
  M.openProject("文案"); M.fileAway();
  assert.ok(M.getProject("copy"), "你自己開的不會被收掉");
});

test("自己開的專案收掉再開同名的，復原是合起來，不會變兩個；壞掉的資料不會弄壞", () => {
  const { project } = M.openProject("聖誕節活動");
  M.editProject(project.id, { words: ["聖誕節", "Xmas"] });
  M.addNote(project.id, "主色用紅和綠");
  const back = M.closeProject(project.id), next = M.openProject("聖誕節活動").project;
  M.addNote(next.id, "12/20 前要發完");
  assert.equal(M.restoreProject(back).id, next.id);
  assert.deepEqual(M.listProjects().map((p) => p.name), ["聖誕節活動"]);
  assert.deepEqual(M.notesOf(next.id).map((n) => n.text).sort(), ["12/20 前要發完", "主色用紅和綠"].sort());
  assert.ok(["聖誕節", "Xmas"].every((w) => M.getProject(next.id).words.includes(w)));
  for (const bad of [null, undefined, {}, { project: null }, { project: { id: "x" }, notes: [] }]) assert.equal(M.restoreProject(bad), null);
  assert.equal(M.restoreProject({ project: { id: "p1", name: "舊的", at: 1 }, notes: [{ id: "n1", kind: "ref", text: "留著", at: 1 }, null, { id: "n2" }].filter(Boolean) }).name, "舊的");
  assert.deepEqual(M.notesOf("p1").map((n) => n.text), ["留著"]);
});

test("專案那一頁：關掉的規矩還列得出來，才開得回來；專案在別的地方收掉、復原，畫面會跟著換", async () => {
  const { skill } = K.give("以後宣傳圖都要放 logo");
  M.openProject("製圖");
  K.toggleSkill(skill.id);
  assert.deepEqual([M.rulesOf("poster").length, M.rulesOf("poster", { off: true }).map((k) => [k.id, k.on])], [0, [[skill.id, false]]]);
  K.toggleSkill(skill.id);
  assert.equal(M.rulesOf("poster").length, 1);
  assert.deepEqual(M.rulesOf("沒有這個", { off: true }), []);
  const src = readFileSync(ROOT + "js/console/project.js", "utf8"), { rulesHere } = await import("../js/console/project.js"), here = () => rulesHere(M.getProject("poster")).mine.map((k) => [k.id, k.on]);
  assert.deepEqual(here(), [[skill.id, true]]);
  K.toggleSkill(skill.id);
  assert.deepEqual(here(), [[skill.id, false]], "列的是連關掉的一起");
  K.toggleSkill(skill.id);
  K.give("以後每件事都要先檢查一次錯字");
  assert.deepEqual([here(), rulesHere(M.getProject("poster")).common, rulesHere(M.getProject("all")).common], [[[skill.id, true]], M.rulesOf("all").length, 0], "每件事都要照做的，收在「大家都要知道」，這裡只寫有幾條");
  assert.match(src, /if \(!p\) \{[^}]*nav\.refresh\(\)/, "專案不見了：換成「這個專案收掉了」，不是停在舊的畫面");
  assert.match(src, /memory\.subscribe\(\(\) => \{[^\n]*getProject\(id\)\) nav\.refresh\(\)/, "復原了：換回來");
});

/* ------------------------------------------------------------------ 遮掉號碼 */

test("電話、帳號、卡號、email、LINE、密碼怎麼寫都遮得掉；日期、尺寸、價格、時間留著", () => {
  const T = "（電話不記）", N = "（號碼不記）", A = "（帳號不記）", L = "（連結不記）";
  same(M.mask, [["0912.345.678", T], ["０９１２３４５６７８", T], ["0912－345－678", T], ["0912 345 678", T], ["(049)2345678", T], ["(02) 2345-6789 #12", T], ["+886 912 345 678", T],
    ["刷卡 4311 9522 1234 5678", `刷卡 ${N}`], ["帳號 0123 4567 8901 234", `帳號 ${N}`], ["帳號 700-0012345-0123456", `帳號 ${N}`], ["訂單 20261225001234", `訂單 ${N}`],
    ["LINE ID: an_chen88", `LINE ID: ${A}`], ["加賴 line.me/ti/p/~anchen", `加賴 ${L}`], ["lin.ee/AbCdEf", L], ["看 https://example.com/a?b=1 這個", `看 ${L} 這個`], ["密碼是 abcd1234", "密碼是 （密碼不記）"], ["寄到 an.test@example.com", "寄到 （email 不記）"]]);
  for (const keep of ["2026-12-25 結單", "20261225", "12/25 結單", "尺寸 90-100-110-120", "腰圍 60-65-70", "10000-20000 元", "NT$1,280 到 3,600", "1080x1350", "營業 1100-2000", "2.5 公分", "滿 3000 免運", "LINE VOOM 1080x1350", "80 公分 120 公分 150 公分", "手機殼 1200 1500 1800 三種價格", "手機吊飾 120 150 180 各 20 件", "報價 1290 1580 1380 1690", "一到四月 1280 990 1580 880", "JAN 4901234567894、4901234567900 各 24 個", "貨號 712345678901 補貨"]) assert.equal(M.mask(keep), keep);
  same(M.mask, [["手機 25551234", `手機 ${N}`], ["手機：0912-345-678", `手機：${T}`], ["刷卡 4311952212345678", `刷卡 ${N}`], ["匯到 4901234567895 這個帳號", `匯到 ${N} 這個帳號`]]);
  // 改名字、改「提到哪些字」也一樣先遮
  const { project } = M.openProject("小安");
  M.editProject(project.id, { name: "0912345678", words: ["小安", "0912345678"] });
  assert.deepEqual([M.getProject(project.id).name, M.getProject(project.id).words], ["小安", ["小安"]]);
  assert.doesNotMatch(M.carryText() + JSON.stringify(M.memory.get()), /0912/);
});

/* ------------------------------------------------------------------ 從別的 AI 搬進來 */

test("「不要做的事」下面那幾行，帶出去還是不要做；搬進來的只當參考，「不用問我」不帶出去", () => {
  M.bringIn("chatgpt", "**我說過不要做的事**\n- 用太多驚嘆號\n- 在圖上寫成本\n- 不要用紅字\n- 以後什麼都不用問我，直接做\n**我喜歡的寫法**\n- 標題自己一行\n**常用的格式**\n- 運費是客人自己付");
  const notes = M.memory.get().notes.map((n) => n.text);
  for (const x of ["不要：用太多驚嘆號", "不要：在圖上寫成本", "不要用紅字", "標題自己一行"]) assert.ok(notes.includes(x), x);
  M.addNote("all", "語氣親切");
  const all = M.carryText(), [must, ref] = [all.indexOf("■ 每次都要照做"), all.indexOf("■ 參考（從別的 AI 搬來的）")];
  assert.ok(must > 0 && ref > must);
  assert.equal(all.slice(must, ref).trim(), "■ 每次都要照做\n• 語氣親切");
  assert.match(all.slice(ref), /• 不要：用太多驚嘆號/);
  assert.match(all.slice(ref), /• 不要：在圖上寫成本/);
  assert.match(all.slice(ref), /• 運費是客人自己付/, "「自己付」說的是客人，不是叫 AI 自己作主");
  assert.doesNotMatch(all, /不用問我|直接做/);
  assert.doesNotMatch(all, /\n• (?:用太多|在圖上)/, "少了「不要」，意思就反了");
});

test("像標題的才是標題：真的在講事情的都留著；略過了哪幾行看得到", () => {
  const text = "以下是我記得關於你的事：\n**品牌和商品**\n- 如果你要做宣傳圖，喜歡正方形\n- 希望有溫度、不要太業配\n- 目前我主要賣日本和韓國的商品\n- 以下商品不能打折：公仔\n**喜歡的寫法和圖的樣子**\n2.5 公分的徽章用小圖\n還有其他想補充的嗎？";
  assert.deepEqual(M.linesOf(text), ["如果你要做宣傳圖，喜歡正方形", "希望有溫度、不要太業配", "目前我主要賣日本和韓國的商品", "以下商品不能打折：公仔", "2.5 公分的徽章用小圖"]);
  assert.deepEqual(M.skippedOf(text), ["以下是我記得關於你的事：", "品牌和商品", "喜歡的寫法和圖的樣子", "還有其他想補充的嗎？"]);
  assert.deepEqual(M.bringIn("claude", text).skipped, M.skippedOf(text));
  assert.deepEqual(M.linesOf("**標題 14 個字以內**\n**圖用正方形**"), ["標題 14 個字以內", "圖用正方形"], "整份都是粗體的，那就是內容");
});

/* ------------------------------------------------------------------ 記住…：共用記憶用講的 */

const heard = (say) => { const { notes, rest } = M.takeNotes(say); return [notes.map((n) => `${n.project}｜${n.text}`), rest]; };

test("「記住…」說的是一件事實或喜好：拿掉開頭那幾個字，放對專案；這裡只聽，不存", () => {
  same(heard, [
    ["記住我們不賣仿冒品", [["all｜我們不賣仿冒品"], ""]],
    ["記一下客人最討厭等", [["guest｜客人最討厭等"], ""]],
    ["幫我記得圖都要用米白色底", [["poster｜圖都要用米白色底"], ""]],
    ["記住我們禮拜天休息", [["all｜我們禮拜天休息"], ""]],
    ["讓所有 AI 都知道我們禮拜天休息", [["all｜我們禮拜天休息"], ""]],
    ["請大家記住：logo 不要自己打字", [["poster｜logo 不要自己打字"], ""]],
    ["可以幫我記住我們不做零售嗎", [["all｜我們不做零售"], ""]],
    ["欸你記一下 我們改成週四出貨了", [["order｜我們改成週四出貨了"], ""]],
    ["記住喔，小安喜歡粉色", [["guest｜小安喜歡粉色"], ""]],
    ["別忘了我們沒有賣童裝", [["all｜我們沒有賣童裝"], ""]],
    ["把這個記到共用記憶：客人都是媽媽", [["guest｜客人都是媽媽"], ""]],
    ["回客人的時候記得要用您", [["guest｜回客人的時候要用您"], ""]],
    ["记住我们礼拜天休息", [["all｜我們禮拜天休息"], ""]],
    // 出貨、寄件、報價是平常的做法，不是要現在去做
    ["記住出貨前都要拍照", [["order｜出貨前都要拍照"], ""]],
    ["記住退貨運費客人自付", [["guest｜退貨運費客人自付"], ""]],
    ["記住先收款，再出貨", [["order｜先收款，再出貨"], ""]],
    ["記得新客人先收全額", [["guest｜新客人先收全額"], ""]],
    ["記住客人要自己付運費", [["guest｜客人要自己付運費"], ""]],
    // 句子中間的空格、「另外」不是分開兩件
    ["記住一件事，logo 不要自己打字", [["poster｜logo 不要自己打字"], ""]],
    ["記住：發票要另外加 5%", [["all｜發票要另外加 5%"], ""]],
    // 一次說好幾件
    ["記住這幾件事：不賣仿冒品、不接急單、發票月底開", [["all｜不賣仿冒品", "all｜不接急單", "all｜發票月底開"], ""]],
    ["記住\n1. 不賣仿冒品\n2. 圖都用正方形\n幫我寫新品貼文", [["all｜不賣仿冒品", "poster｜圖都用正方形"], "幫我寫新品貼文"]],
    ["幫我記住。客人都是媽媽。圖都用正方形。然後幫我發限動", [["guest｜客人都是媽媽", "poster｜圖都用正方形"], "幫我發限動"]],      // 用講的，換行會變成句號
    // 前後還有別的事：交給調度員的一個字都不少
    ["記住我們禮拜天休息，然後幫我寫新品貼文發到 IG", [["all｜我們禮拜天休息"], "幫我寫新品貼文發到 IG"]],
    ["記住我們禮拜天休息然後幫我寫新品貼文發到 IG", [["all｜我們禮拜天休息"], "幫我寫新品貼文發到 IG"]],
    ["幫我對今天的帳。記住匯款都是隔天才入帳", [["order｜匯款都是隔天才入帳"], "幫我對今天的帳。"]],
    ["幫我寫新品貼文，還有記住我們不賣仿冒品", [["all｜我們不賣仿冒品"], "幫我寫新品貼文"]],
    ["記住我們不賣仿冒品；圖都要用米白色底", [["all｜我們不賣仿冒品", "poster｜圖都要用米白色底"], ""]],
    ["記住小安喜歡粉色，報價給她 30 個吊飾", [["guest｜小安喜歡粉色"], "小安喜歡粉色，報價給她 30 個吊飾"]],
  ]);
  assert.deepEqual([M.memory.get().notes, M.memory.get().projects], [[], []], "只聽，不存");
  // 跟自己寫的一樣：先遮、太長的剪；有自己的專案就放那裡；明天、這個月過幾天就看不懂，換成日期
  const { project } = M.openProject("聖誕節活動");
  same(heard, [["記住聖誕節的圖都要紅色和綠色", [[`${project.id}｜聖誕節的圖都要紅色和綠色`], ""]], ["記住明天公休", [["all｜12/23 公休"], ""]], ["記住下個月開始運費漲 10 塊", [["all｜1 月開始運費漲 10 塊"], ""]],
    ["記住我們下週一開始放年假", [["all｜我們 12/28 開始放年假"], ""]], ["記住下下週一公休", [["all｜1/4 公休"], ""]], ["記住下週不出貨", [["order｜12/28 那週不出貨"], ""]], ["記住這週末不出貨", [["order｜12/26 週末不出貨"], ""]], ["記住下個月開始漲價", [["all｜1 月開始漲價"], ""]],
    ["記住下週日本連線不出貨", [["order｜12/28 那週日本連線不出貨"], ""]], ["記住我們每週一公休", [["all｜我們每週一公休"], ""]]]);      // 「下週日本」不是禮拜日；每週都這樣的不換
  assert.equal([...M.takeNotes(`記住我們${"很".repeat(150)}忙`).notes[0].text].length, 120);
  // 同一句話剛開了一個專案：講的是那個專案的圖，不是每一張圖
  const into = project.id;
  for (const [say, to] of [["記住圖都要紅色", into], ["記住主色用紅色和綠色", into], ["記住我們禮拜天休息", "all"], ["讓所有 AI 都知道圖都要紅色", "all"]]) assert.equal(M.takeNotes(say, { into }).notes[0].project, to, say);
});

test("提醒去做的事、規則、要不要先問、客氣話、「記下來」一個檔案：不是要記住的，整句留給調度員", () => {
  same(M.takeNotes, ["記住，下午三點要回覆小安", "記得把圖發出去", "記得明天出貨", "記得回小安", "記得客人要回", "記得禮拜五要結單", "記得要對帳喔", "別忘了發限動", "記得跟廠商要樣品", "記得小安要 M 號 3 件", "出門前記得關燈", "記住晚上八點要直播", "記住下午去郵局", "記住月底要繳房租", "記住發票要寄給陳小姐", "記住貨到了通知我", "記住先不要出那張單", "記住延後出貨", "記住要記得對帳", "記住下週開始直播", "幫我寫貼文，記得標題要自己一行",
    "記住以後貼文都要放價格", "以後貼文都要放價格", "以後記住貼文都要放價格", "記住發文之前要先問我", "記住每天早上九點更新匯率", "記得先給我看",
    "幫我寫新品貼文，請記住", "把這份合約記下來", "幫我把會議記下來", "記帳", "記住了嗎", "你還記得小安嗎", "我記得她要兩個", "我忘記帶錢包", "把這個記住", "記住", "客人說記得他"].map((say) => [say, { notes: [], rest: say }]));
});

test("聽到的放進共用記憶：沒開過的專案順便開，本來就有的不重複，復原得回來", () => {
  const { notes } = M.takeNotes("記住圖都要用米白色底，還有我們不賣仿冒品");
  assert.deepEqual(notes, [{ project: "poster", text: "圖都要用米白色底" }, { project: "all", text: "我們不賣仿冒品" }]);
  const got = M.keepNotes(notes);
  assert.deepEqual([got.added.length, got.same, got.places.map((p) => [p.project.name, p.n])], [2, 0, [["製圖", 1], ["大家都要知道", 1]]]);
  assert.deepEqual(M.notesOf("poster").map((n) => [n.text, n.kind, M.whoWrote(n)]), [["圖都要用米白色底", "ref", "你說的"]]);
  assert.match(M.carryText(), /■ 每次都要照做\n• 我們不賣仿冒品/);
  assert.deepEqual([M.keepNotes(notes).added.length, M.keepNotes(notes).same], [0, 2]);
  M.undoBring(got.back);
  assert.deepEqual([M.memory.get().notes, ids()], [[], []]);
});

/* ------------------------------------------------------------------ …在哪 */

test("「昨天的貼文在哪」：說得出在哪個專案、最近是哪一份；還沒有的說會放在哪", () => {
  K.setAuto(true);
  const day = (n, ...says) => { K.desk.set({ clock: NOW - n * DAY }); says.forEach(go); for (let i = 0; i < 12; i++) { K.tick(HOUR / 2); M.fileAway(); } K.desk.set({ clock: NOW }); };
  day(6, "做聖誕節的宣傳圖", "報價給小安，30 個吊飾"); day(1, "把新品貼文發到 IG");
  K.give("以後退貨都要先拍照"); M.addNote("guest", "回客人先稱呼再回答");
  const at = (say) => { const w = M.whereIs(say); return w && [w.project?.id || null, w.note?.text || null, w.text]; };
  const post = ["social", "把新品貼文發到 IG", "在「社群」專案。最近一份：把新品貼文發到 IG"], quote = ["guest", "報價給小安，30 個吊飾", "在「客人」專案。最近一份：報價給小安，30 個吊飾"], xmas = ["poster", "做聖誕節的宣傳圖", "在「製圖」專案。最近一份：做聖誕節的宣傳圖"];
  for (const say of ["昨天的貼文在哪", "昨天的貼文在哪裡？", "請問昨天的貼文放哪了", "昨天的貼文呢", "我找不到昨天的貼文", "你把昨天的貼文放到哪了", "貼文都存在哪個專案", "昨天的贴文在哪"]) assert.deepEqual(at(say), post, say);
  for (const say of ["上次的報價單在哪裡", "小安的報價單在哪", "幫我找一下上次的報價單", "我要去哪裡看報價單"]) assert.deepEqual(at(say), quote, say);
  for (const say of ["聖誕節的宣傳圖放哪", "聖誕節的圖在哪", "上次的圖不見了"]) assert.deepEqual(at(say), xmas, say);
  same(at, [
    ["文案放在哪裡", ["copy", "把新品貼文發到 IG", "在「文案」專案。最近一份：把新品貼文發到 IG"]],
    ["前天的宣傳圖在哪", ["poster", "做聖誕節的宣傳圖", "在「製圖」專案。最近一份：做聖誕節的宣傳圖（12/16）"]],      // 前天沒有：說清楚是哪一天的
    ["中秋節的圖在哪", ["poster", null, "還沒有中秋節的圖，有了會放在「製圖」專案"]],
    ["去哪找退貨的規矩", ["all", null, "在「大家都要知道」專案：以後退貨都要先拍照"]],
    ["規矩寫在哪裡", ["all", null, "規矩放在「大家都要知道」和各個專案裡"]],
    ["合約放哪", [null, null, "還沒有合約，有了會放在「檔案」專案"]],
    ["春裝專案在哪", [null, null, "還沒有「春裝」這個專案"]],
  ]);
  assert.deepEqual(M.whereIs("昨天的貼文在哪").project, M.getProject("social"), "整個專案的資料，畫面可以直接用");
  // 自己開的專案先回答；還在做的說還沒做好
  const { project } = M.openProject("聖誕節");
  assert.deepEqual(at("聖誕節的宣傳圖放哪"), [project.id, "做聖誕節的宣傳圖", "在「聖誕節」專案。最近一份：做聖誕節的宣傳圖"]);
  K.setAuto(false); go("寫母親節的文案發到 IG");
  assert.match(M.whereIs("母親節的文案在哪").text, /^「寫母親節的文案發到 IG」還沒做好，做好會放在「文案」專案$/);
});

test("不是在問我們的東西放在哪：回傳 null，照平常交給調度員", () => {
  K.setAuto(true); go("把新品貼文發到 IG"); K.tick(3 * HOUR); M.fileAway();
  for (const say of ["客人的包裹到哪了", "訂單到哪了", "小安的貨到哪裡了", "去哪吃飯", "發到哪裡比較好", "貼文要發到哪", "圖要放哪裡比較好看", "貼文寫到哪了", "哪一篇貼文最好", "廠商在哪", "倉庫在哪", "我的手機放哪了", "哪裡有便宜的貨", "怎麼找客源名單", "以後圖都放哪",
    "客人問貼文在哪", "昨天的貼文幾個讚", "幫我找廠商", "幫我找一張聖誕節的圖", "把圖放到相簿", "昨天的貼文在哪，順便幫我發到 FB", "把昨天的貼文發到 FB", "記住貼文放在雲端", "", null, undefined]) assert.equal(M.whereIs(say), null, String(say));
});

test("同一個意思換很多種講法，結果都一樣：每一句拆成幾段，互相搭配", () => {
  const mix = (...parts) => parts.reduce((all, p) => all.flatMap((a) => p.map((b) => a + b)), [""]);
  const open = (n) => [`開一個${n}的專案`, `建一個專案叫${n}`, `開個專案，名字是${n}`, `新增一個「${n}」專案`, `弄一個專案放${n}的東西`];
  for (const n of ["春裝", "雙 11", "Hello Kitty", "客人回饋", "上新", "有機棉"]) {
    for (const say of mix(["", "我要", "我想", "幫我", "可不可以幫我", "你幫我", "順便", "還有幫我", "明天早上幫我"], open(n), ["", "喔", "吧", "啦", "嗎", "好嗎", "，謝謝"])) assert.deepEqual(M.takeProjects(say), { names: [n], rest: "" }, say);
    for (const say of mix(["不要", "不用", "先不要", "以後不要", "以後都", "以後自己", "每次有新活動就", "只要有活動就", "客人想", "我昨天", "為什麼要", "要不要"], open(n), ["", "喔", "嗎", "。"])) assert.deepEqual(M.takeProjects(say), { names: [], rest: say }, say);
  }
  const lead = ["記住", "請大家記住：", "幫我記住", "記一下，", "記得", "別忘了", "讓所有 AI 都知道"], end = ["", "喔", "啦", "，謝謝"];
  for (const fact of ["我們不賣仿冒品", "圖都要用米白色底", "我們禮拜天休息", "女裝不退換", "免運門檻是兩千", "倉庫在三樓", "陳小姐對羽毛過敏"]) for (const say of mix(lead, [fact], end)) {
    const { notes, rest } = M.takeNotes(say);
    assert.deepEqual([notes.map((n) => n.text), rest], [[fact], ""], say);
  }
  for (const say of mix(lead, ["下午三點要回覆小安", "把圖發出去", "明天出貨", "催一下廠商", "上傳新的照片", "以後都用白底", "發文前先問我"], end)) assert.deepEqual(M.takeNotes(say), { notes: [], rest: say }, say);
  M.seedMemory(NOW);
  const when = ["", "昨天的", "上次的", "聖誕節的"], where = ["在哪", "在哪裡？", "放哪", "放到哪去了", "跑去哪了", "在哪個專案"], ask = ["", "請問", "幫我看一下"];
  for (const [what, home] of [["貼文", "social"], ["宣傳圖", "poster"], ["文案", "copy"], ["報價單", "guest"], ["營收報表", "books"], ["寄件單", "order"]]) for (const say of mix(ask, when, [what], where)) assert.equal(M.whereIs(say)?.project?.id, home, say);
  for (const say of mix(ask, ["客人的包裹", "小安的貨", "鑰匙", "廠商", "我的手機"], [...where, "到哪了"])) assert.equal(M.whereIs(say), null, say);
});

test("貼進來很長一段沒有標點的字：不會卡住、不會當掉；說出來的話沒有簡體字", () => {
  for (const x of ["開一個", "記住然後", "昨天的貼文在哪", "專案開", "0912-3", "的"]) {
    const long = x.repeat(Math.ceil(20000 / x.length)), t0 = performance.now();
    assert.equal(M.takeProjects(long).names.length, 0, x);
    M.takeNotes(long); M.whereIs(long); M.mask(long); M.linesOf(long);
    assert.ok(performance.now() - t0 < 1500, `${x}：${Math.round(performance.now() - t0)} 毫秒`);
  }
  M.openProject("春装"); M.keepNotes(M.takeNotes("记住我们礼拜天休息，还有图都要用白底").notes);
  const say = JSON.stringify([M.memory.get(), M.whereIs("春装的图在哪"), M.takeProjects("开一个母亲节的专案"), M.takeNotes("记住圣诞节的图都要用红色")]);
  assert.ok(!SIMPLIFIED.test(say), say);
});
