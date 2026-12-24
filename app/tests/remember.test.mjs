// 調度台：「記住…」「…在哪」「打開…專案」。聽懂、存在對的地方、復原乾淨；在問的不會變成一件事
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as M from "../js/data/memory.js";
import { MODULES } from "../js/data/dispatch.js";
import { understand, readBack } from "../js/data/say.js";
import { handOver, takeBack } from "../js/data/handover.js";
import { isHans } from "../js/core/hant.js";

const ON = Object.fromEntries(MODULES.map((m) => [m.id, true]));
beforeEach(() => { K.resetDesk(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); M.memory.reset(); M.seedMemory(NOW); });
const hear = (text, opt) => understand(text, K.desk.get(), NOW, opt);
const back = (u) => readBack(u, K.desk.get(), NOW);
const mind = () => JSON.stringify([M.memory.get().notes, M.memory.get().projects.map((p) => p.id).sort()]);
const rules = () => JSON.stringify(K.desk.get().skills.map((k) => [k.id, k.on !== false]));

test("「記住…」直接記，不派 bot、不問時間、不用按；放在找得到的地方，按復原就沒了", () => {
  for (const [say, place, text] of [
    ["記住我們不賣仿冒品", "all", "我們不賣仿冒品"], ["記住我們禮拜天休息", "all", "我們禮拜天休息"], ["讓所有AI都知道我們禮拜天休息", "all", "我們禮拜天休息"],
    ["記住客人最討厭等", "guest", "客人最討厭等"], ["記住小安喜歡粉色", "guest", "小安喜歡粉色"], ["記住圖都要用米白色底", "poster", "圖都要用米白色底"],
    ["记住我们不卖仿冒品", "all", "我們不賣仿冒品"],
  ]) {
    const was = mind(), jobs = K.desk.get().tasks.length, u = hear(say), r = back(u);
    assert.equal(mind(), was, `${say}：只是聽懂，還沒存`);
    assert.deepEqual([u.kind, u.alone, u.task, u.notes.map((n) => [n.project, n.text])], ["note", true, null, [[place, text]]], say);
    assert.equal(r.title, `「${text}」`);
    assert.match(r.note, new RegExp(`^記在「${(M.getProject(place) || M.PLACES.find((p) => p.id === place)).name}」`), say);
    const got = handOver(say);
    assert.deepEqual([got.task, got.skills.length, K.desk.get().tasks.length], [null, 0, jobs], `${say}：沒有派人`);
    assert.ok(M.notesOf(place).some((n) => n.text === text && n.by === "you"), say);
    assert.deepEqual(hear(say).notes.map((n) => n.again), [true], `${say}：再說一次，知道本來就記著了`);
    takeBack(got);
    assert.equal(mind(), was, `${say}：復原之後跟原本一樣`);
  }
});

test("一句話裡好幾樣：要記的、規矩、專案、要做的事各歸各的；復原全部收回", () => {
  const was = mind(), kept = rules();
  let got = handOver("開一個聖誕節專案，記住圖都要紅色");
  assert.equal(got.notes[0].project, got.projects[0].project.id, "講的是剛開的那個專案的圖");
  takeBack(got);
  got = handOver("記住我喜歡簡單的圖，以後發文都直接發");
  assert.deepEqual([got.notes.map((n) => n.text), got.skills.map((k) => k.effect), got.task], [["我喜歡簡單的圖"], ["auto"], null]);
  takeBack(got);
  got = handOver("幫我寫新品文案，記住我們不賣仿冒品");
  assert.deepEqual([got.task.raw, got.notes.map((n) => n.text)], ["幫我寫新品文案", ["我們不賣仿冒品"]]);
  got.started = K.confirmPlan(got.task.id);
  takeBack(got);
  assert.equal(K.getTask(got.task.id).state, "cancelled");
  assert.deepEqual([mind(), rules()], [was, kept]);
  // 「記住」後面接的是規矩的，還是一條規矩（才管得到 bot 怎麼做）
  assert.deepEqual([hear("記住客人問價格一律報含運").kind, hear("記住以後群發都先問我").skills[0].effect], ["rule", "ask"]);
});

test("問東西在哪：直接說在哪個專案、最近一份是什麼；沒有派人去找", () => {
  for (const [say, title, id] of [["昨天的貼文在哪", "在「社群」專案", "social"], ["上週的文案在哪裡", "在「文案」專案", "copy"], ["春裝專案在哪", "還沒有「春裝」這個專案", ""]]) {
    const u = hear(say), r = back(u);
    assert.deepEqual([u.kind, u.ask, r.title, r.projectId], ["ask", "where", title, id], say);
  }
  assert.match(back(hear("昨天的貼文在哪")).note, /^最近一份：/);
  // 他說了「這是要交代的事」：照做
  assert.equal(hear("昨天的貼文在哪", { asJob: true }).kind, "job");
  assert.ok(handOver("昨天的貼文在哪", "", { asJob: true }).task);
  // 打開專案：不是一件事，也不是要開新的
  assert.deepEqual([hear("打開文案專案").kind, hear("打開文案專案").open, hear("打開文案專案").alone, handOver("打開文案專案").task], ["open", "copy", true, null]);
});

test("順便問的那一句不會變成一件事，也不會混進規矩裡：另外回答", () => {
  const first = ["記住我們不賣仿冒品", "以後發文都直接發", "開一個春裝專案", "打開自動執行", "以後文案給 Claude 寫", "以後付款都先問我"];
  for (const a of first) for (const q of ["昨天的貼文在哪", "文案好了沒", "昨天的貼文在哪？"]) for (const say of [`${a}，${q}`, `${a}。${q}`]) {
    beforeOne();
    const u = hear(say), r = back(u), alone = hear(a);
    assert.deepEqual([u.task, u.kind, u.asked?.text.replace(/？$/, ""), !!r.also?.title], [null, alone.kind, q.replace(/？$/, ""), true], say);
    assert.deepEqual([u.notes, u.skills.map((k) => k.name)], [alone.notes, alone.skills.map((k) => k.name)], `${say}：規矩、要記的事沒有多出那一句`);
    assert.equal(handOver(say).task, null, `${say}：真的交出去也不會派人`);
  }
  // 查得到的還是派人去查；先講別人在問什麼、後面叫人做事的，是要做的事
  assert.equal(hear("以後發文都直接發，訂單到哪了").task?.raw, "訂單到哪了");
  for (const say of ["小美在問外套多少錢，把報價傳給她", "客人問有沒有現貨，回他有", "昨天的貼文在哪，幫我再發一次"]) assert.equal(hear(say).kind, "job", say);
  // 講的是要先看什麼、客人問什麼：是規矩的內容
  for (const say of ["以後出貨前先看，款項到了沒", "以後客人問在哪裡，就說在台中"]) assert.deepEqual([hear(say).asked, hear(say).skills.length], [null, 1], say);
});
function beforeOne() { K.resetDesk(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); M.memory.reset(); M.seedMemory(NOW); }

test("別人傳來的連結：要記的、要打開的都要你按；說回來的字看得懂", () => {
  for (const say of ["記住我們不賣仿冒品", "記住三件事：我們不賣仿冒品、週日休息、圖都用米白色底", "打開文案專案", "開一個春裝專案，記住圖都要紅色", "記住我們不賣仿冒品，昨天的貼文在哪"]) {
    const was = mind(), u = hear(say, { ask: true }), r = back(u);
    assert.equal(u.alone, false, say);
    assert.equal(mind(), was, `${say}：沒按就沒有存`);
    for (const x of [u, hear(say)].map(back)) {
      const words = [x.title, x.note, x.say, x.also?.title, x.also?.note, ...x.rules.flatMap((k) => [k.text, k.hint])].filter(Boolean).join("｜");
      assert.doesNotMatch(words, /undefined|null|NaN|\[object|〇/, say);
      assert.equal(isHans(words), false, words);
    }
    if (u.notes.length) assert.match(r.say, /要記住/, say);
  }
});

test("叫它記電話、帳號、密碼：不放進大家共用的記憶，老實說沒有記；一起說的事照做", () => {
  const kept = M.memory.get().notes.length, see = (t) => { const u = hear(t); return { u, r: back(u) }; };
  for (const [t, title] of [["幫我記一下廠商電話0912345678", "電話沒有記"], ["記住小安的電話是0912-345-678", "電話沒有記"], ["記住我的信箱是 test@example.com", "email 沒有記"], ["記住密碼是abc12345", "密碼沒有記"], ["記住小安的手機 0912345678", "電話沒有記"]]) {
    const { u, r } = see(t), got = handOver(t);
    assert.deepEqual([u.kind, u.ask, r.title, r.plain, got.notes.length, got.task, M.memory.get().notes.length], ["ask", "private", title, true, 0, null, kept], t);
    assert.match(r.note, /每個 AI 都看得到/);
  }
  // 還有別的內容：那一部分照記，下面寫清楚電話沒放
  let got = handOver("記住小安住高雄，電話0912345678");
  assert.deepEqual(got.notes.map((n) => n.text), ["小安住高雄，電話（電話不記）"]);
  assert.match(see("記住小安住高雄，電話0912345678").r.rules[0].hint, /電話沒有放進去$/);
  assert.doesNotMatch(JSON.stringify(M.memory.get()), /0912/);
  // 跟要做的事、規矩、別的要記的一起說：各做各的，電話那一件另外回答
  const both = see("記住小安的電話是0912345678，然後報價給小安 30 個吊飾");
  assert.deepEqual([both.u.kind, both.r.also.title], ["job", "電話沒有記"]);
  assert.equal(handOver("記住小安的電話是0912345678，然後報價給小安 30 個吊飾").task.title, "報價給小安 30 個吊飾");
  const rule = see("以後發文都直接發，記住廠商電話0912345678");
  assert.deepEqual([rule.u.kind, rule.u.skills.map((k) => k.name), rule.r.also.title], ["rule", ["發文：直接發"], "電話沒有記"]);
  // 自己在專案裡寫：一樣不收
  M.openProject("客人的事");
  assert.equal(M.addNote("guest", "小安 0912345678"), null);
  for (const t of ["小安住高雄電話 0912345678", "客服專線 0800123456 週一到週五", "尺寸 200x300 的圖"]) assert.ok(!M.onlyGone(M.mask(t)), t);
});
