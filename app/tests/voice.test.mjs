// 用講的交代：外面帶進來的字要洗乾淨、看懂的結果跟打字一模一樣（而且先不動手）、說回來的話對不對、沒有麥克風也不會壞
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, HOUR, DAY, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import { MODULES, schedule } from "../js/data/dispatch.js";
import { nameChief, resetCrew, saveBot, chiefName } from "../js/data/crew.js";
import { handOver, takeBack } from "../js/data/handover.js";
import { memory, listProjects } from "../js/data/memory.js";
import { SAY_MAX, cleanSay, sayFromUrl, sayAddress, makesSense, seemsCut, isQuestion, understand, readBack, sayTime } from "../js/data/say.js";
import * as Speech from "../js/core/speech.js";
import { CAUTION, SHORT, heardScreen, lookWord, readSaid } from "../js/console/heard.js";

const MIN = 60e3;
/** 乾淨的調度台：沒有示範任務，時間固定在 14:00 */
function clean() {
  K.resetDesk();
  memory.reset();
  K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])) });
}
const hear = (text, opt) => understand(text, K.desk.get(), NOW, opt);
const back = (text, opt) => readBack(hear(text, opt), K.desk.get(), NOW);
beforeEach(() => { clean(); resetCrew(); });

/* ------------------------------------------------------------------ 外面帶進來的字 */

test("外面帶進來的字：控制字元、倒著排的字元、換行、太長的，都先洗乾淨", () => {
  assert.equal(cleanSay("  查一下\u0000今天\u202e的\u200b訂單\t 謝謝 "), "查一下今天的訂單 謝謝");
  assert.equal(cleanSay("先對帳\n然後回覆客人\r\n"), "先對帳。然後回覆客人");
  assert.equal(cleanSay("\n。，查訂單"), "查訂單");
  assert.equal(cleanSay("\ud800查訂單\udfff"), "查訂單", "壞掉的半個字拿掉");
  assert.equal(cleanSay(null), "");
  assert.equal(cleanSay({}), "[object Object]", "什麼東西進來都只會變成字");
  assert.equal([...cleanSay("好".repeat(900))].length, SAY_MAX);
  assert.equal([...cleanSay("🙂".repeat(900))].length, SAY_MAX, "用字數算，不會把一個字切成兩半");
  assert.equal(cleanSay("<img src=x onerror=alert(1)>查訂單"), "<img src=x onerror=alert(1)>查訂單", "不會變成程式，原樣當文字");
});

test("網址裡帶的那句話：放前面、放 # 後面都認，讀完會把它從網址拿掉", () => {
  const say = "把新品發到 IG，然後回覆客人", e = encodeURIComponent(say);
  assert.deepEqual(sayFromUrl(`https://x.tw/app/desk.html#say=${e}`), { text: say, key: "", clean: "https://x.tw/app/desk.html" });
  assert.deepEqual(sayFromUrl(`https://x.tw/app/desk.html?say=${e}#top`), { text: say, key: "", clean: "https://x.tw/app/desk.html#top" });
  assert.deepEqual(sayFromUrl(`https://x.tw/?a=1&say=${e}&b=2#console`), { text: say, key: "", clean: "https://x.tw/?a=1&b=2#console" });
  assert.deepEqual(sayFromUrl(`https://x.tw/#?say=${e}`), { text: say, key: "", clean: "https://x.tw/" });
  assert.equal(sayFromUrl("https://x.tw/desk.html#top"), null);
  assert.equal(sayFromUrl("https://x.tw/?essay=abc"), null, "別的參數不會誤認");
  assert.equal(sayFromUrl(""), null);
  assert.deepEqual(sayFromUrl("https://x.tw/#say="), { text: "", key: "", clean: "https://x.tw/" }, "空的也要把網址清乾淨");
});

test("自己的捷徑：網址裡帶著這台手機的密碼，讀得出來，也會從網址拿掉；放錯地方、格式不對的都不算", () => {
  const key = "a1b2c3d4e5f6", loc = { origin: "https://x.tw", pathname: "/desk.html", hostname: "x.tw", protocol: "https:" };
  const at = sayAddress(loc, false, key).url;
  assert.equal(at, `https://x.tw/desk.html#k=${key}&say=`);
  assert.deepEqual(sayFromUrl(at + encodeURIComponent("以後發文都不用問我")), { text: "以後發文都不用問我", key, clean: "https://x.tw/desk.html" });
  assert.equal(sayFromUrl(`https://x.tw/desk.html?k=${key}&say=查訂單`).key, "", "放在 ? 後面會送到網站主機，不認");
  assert.equal(sayFromUrl("https://x.tw/desk.html#k=短&say=查訂單").key, "");
  assert.equal(sayFromUrl(`https://x.tw/desk.html#say=查訂單&k=${key}`).key, "", "接在話後面的，是話的一部分");
});

test("捷徑傳來的字：沒編碼的中文、編碼兩次、被切斷、有 & 和 +1 都讀得出來", () => {
  const at = "https://x.tw/#say=";
  assert.equal(sayFromUrl(at + "查一下今天的訂單").text, "查一下今天的訂單");
  assert.equal(sayFromUrl(at + encodeURIComponent(encodeURIComponent("查訂單"))).text, "查訂單");
  assert.equal(sayFromUrl(at + encodeURIComponent("查訂單").slice(0, -4)).text, "查訂", "最後一個字被切斷，前面的還在");
  assert.equal(sayFromUrl(at + "幫小安 +1&順便查訂單#2").text, "幫小安 +1&順便查訂單#2", "say= 後面全部都是那句話");
  assert.equal(sayFromUrl(at + "查訂單+回覆客人").text, "查訂單 回覆客人");
  assert.equal(sayFromUrl(at + "打 8 折 50%").text, "打 8 折 50%", "單獨的 % 不會讓它壞掉");
  assert.equal(sayFromUrl(at + "%00%1b%E2%80%AE查訂單").text, "查訂單", "編碼過的控制字元也拿掉");
});

test("捷徑要貼的網址：正式網址才給用；預覽框、自己電腦上的會說不行", () => {
  const loc = (href) => { const u = new URL(href); return { origin: u.origin, pathname: u.pathname, hostname: u.hostname, protocol: u.protocol }; };
  assert.deepEqual(sayAddress(loc("https://x.tw/app/desk.html?v=3#top")), { url: "https://x.tw/app/desk.html#say=", why: "" });
  assert.equal(sayAddress(loc("https://x.tw/app/"), true).why, "frame");
  for (const bad of ["http://localhost:8787/index.html", "http://192.168.1.5/", "https://127.0.0.1/", "http://x.tw/"]) assert.equal(sayAddress(loc(bad)).why, "local", bad);
  assert.equal(sayFromUrl(sayAddress(loc("https://x.tw/app/index.html")).url + "查訂單").text, "查訂單", "照這個網址接上字，讀得回來");
});

/* ------------------------------------------------------------------ 看懂：跟打字一樣，但先不動手 */

const SENTENCES = [
  "客人在催了，馬上查訂單到哪了，然後回覆客人", "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", "每天早上九點給我昨天的報表", "以後新品都先給我看過再發", "跟廠商叫貨，湊單滿了的那一組",
  "明天早上十點把結單倒數圖發到 IG", "今天有幾張訂單？", "昨天賣了多少", "通知所有客人週五結單，然後把報表給我", "以後群發都先問我，幫我把新品發到 IG", "半小時後提醒我打給廠商", "幫我記得買咖啡",
  "查一下今天的訂單，順便把昨天的貨款對一對", "以後都直接做不用問我", "以後晚上不要發文", "以後每天九點都先對帳", "跟廠商下單 30 個，貨款匯一下", "客人要退款，先查一下", "每週二、五中午把湊單進度發到社團",
  "以後報價都先給我看。幫我報價給小安，她要 30 個美樂蒂吊飾", "以後新品的宣傳圖都先給我看過再發", "每次群發之前都要先問我，麻煩了", "把廠商給的原圖傳給客人", "幫我寫一篇貼文，標題放第一行，最晚週五前要好",
  "請記住，以後發文都標上預購", "以後全部直接做，只有發文和報價才問", "刪掉上個月的宣傳圖", "看一下股票，整理重點給我", "搜尋在找批發的客人，整理成名單", "會員快到期的列出來，發運費券給他們", "明天下午三點", "幫小安寄件，順便更新訂單", "查單", "把新品",
];
const STATES = {
  "乾淨的": () => {},
  "有示範資料": () => { K.resetDesk(); K.seedDesk(NOW); K.desk.set({ clock: NOW, playing: false }); },
  "本來就有幾條規矩": () => { K.give("以後新品都先給我看過再發"); K.give("以後都直接做不用問我"); K.give("以後晚上不要發文"); K.toggleSkill(K.desk.get().skills[0].id); },
  "發文和報表關著": () => K.desk.set({ modulesOn: { ...K.desk.get().modulesOn, post: false, report: false } }),
  "半夜": () => K.desk.set({ clock: NOW + 9 * HOUR }),
};
/** 拿掉每次都不一樣的代號，技能用內容比 */
const plain = ({ name, when, then, effect, scope, raw, clock, avoid, except, on }) => ({ name, when, then, effect, scope, raw, clock, avoid, except, on });
const plan = (t, skills) => t && { title: t.title, kind: t.kind, raw: t.raw, due: t.due, priority: t.priority, recur: t.recur, startAt: t.startAt, why: t.why, applied: t.applied.map((id) => skills.find((k) => k.id === id)?.raw),
  steps: t.steps.map((s) => ({ ...s, gate: s.gate && { ...s.gate, skill: skills.find((k) => k.id === s.gate.skill)?.raw } })) };

test("用講的跟打字的結果一模一樣：同一句話、同樣的調度台，規矩和分配方案都相同", () => {
  for (const [name, setup] of Object.entries(STATES)) for (const text of SENTENCES) {
    clean(); setup();
    const s = K.desk.get(), now = K.clockNow(), u = understand(text, s, now);
    const mine = JSON.stringify({ skills: u.skills.map(plain), again: u.skills.map((k) => !!k.again), task: plan(u.task, [...u.skills, ...s.skills]) });
    const eta = u.task && readBack(u, s, now).when;
    const r = K.give(text);
    const real = JSON.stringify({ skills: r.skills.map(plain), again: r.skills.map((k) => !!k.again), task: plan(r.task, K.desk.get().skills) });
    assert.equal(mine, real, `${name}：${text}`);
    if (u.kind === "job" || u.kind === "rule") assert.equal(u.alone, r.task ? K.goesAlone(r) : r.skills.length > 0, `${name}：${text} 要不要按`);
    if (!eta || r.task.recur) continue;
    // 說的完成時間，就是按下去之後排程算出來的時間
    const after = schedule(K.desk.get().tasks.map((t) => (t.id === r.task.id ? { ...t, state: "queued" } : t)), { now, windows: { out: K.desk.get().settings.window }, modulesOn: K.desk.get().modulesOn });
    assert.equal(eta.at, after.eta[r.task.id], `${name}：${text} 的完成時間`);
  }
});

test("聽不出要交給誰、你自己指定：方案跟打字那邊改派之後的一樣", () => {
  const shape = (t, skills) => t.steps.map(({ module, text, minutes, state, gate, note, avoid, notBefore }) => ({ module, text, minutes, state, gate: gate && { ...gate, skill: skills.find((k) => k.id === gate.skill)?.raw }, note, avoid, notBefore }));
  for (const [name, setup] of Object.entries(STATES)) for (const text of ["幫我記得買咖啡", "明天早上十點把這個弄好", "把那個弄一弄", "週五把那個弄一弄"]) for (const pick of MODULES.map((m) => m.id)) {
    clean(); setup();
    const s = K.desk.get(), now = K.clockNow(), u = understand(text, s, now, { pick });
    assert.equal(u.kind, "job", text);
    const mine = JSON.stringify([shape(u.task, s.skills), u.task.applied.map((id) => s.skills.find((k) => k.id === id)?.raw)]);
    const t = K.give(text).task;
    K.reassign(t.id, t.steps[0].id, pick);
    const after = K.getTask(t.id);
    assert.equal(mine, JSON.stringify([shape(after, s.skills), after.applied.map((id) => s.skills.find((k) => k.id === id)?.raw)]), `${name}：${text} → ${pick}`);
  }
  assert.equal(hear("把新品發到 IG", { pick: "cs" }).task.steps.at(-1).module, "post", "聽得懂的就照聽懂的，不會被換掉");
});

test("只是看懂：不存規矩、不建草稿、不動原本打到一半的方案", () => {
  K.give("把這週新品發到 FB");
  const before = JSON.stringify(K.desk.get());
  for (const text of SENTENCES) back(text);
  assert.equal(JSON.stringify(K.desk.get()), before);
});

test("聽到的是哪一種：要做的事、只有規矩、聽不出給誰、在問我、聽不懂", () => {
  const kinds = { "把新品發到 IG": "job", "以後新品都先給我看過再發": "rule", "以後群發都先問我，幫我把新品發到 IG": "job", "幫我記得買咖啡": "unsure", "現在幾點了": "ask", "現在做到哪了？": "ask", "嗯": "huh", "啊啊啊": "huh", "。。。！": "huh", "123": "huh", "": "huh" };
  for (const [text, kind] of Object.entries(kinds)) assert.equal(hear(text).kind, kind, text || "（空的）");
  assert.equal(makesSense("hello there"), false);
  assert.equal(makesSense("IG"), true);
});

test("在問，還是在交代：客氣話不算問；查得到的派人去查；問調度員自己的就直接回答", () => {
  for (const t of ["現在幾點了", "今天有幾張訂單？", "昨天賣了多少", "文案寫好了沒", "發文了沒", "哪些事情在等我"]) assert.equal(isQuestion(t), true, t);
  for (const t of ["可以幫我查訂單嗎", "可以把新品發到 IG 嗎？", "能不能發一篇文", "提醒我問阿美要不要來", "查一下今天有幾張訂單", "確認貨到了沒", "發一篇文，問大家想要什麼"]) assert.equal(isQuestion(t), false, t);
  assert.deepEqual([hear("今天有幾張訂單？").kind, hear("今天有幾張訂單？").lookup], ["job", true]);
  assert.match(back("今天有幾張訂單？").title, /^我派人去看：/);
  assert.equal(hear("現在幾點了").ask, "other");
  assert.equal(hear("現在幾點了", { asJob: true }).kind, "unsure", "他說這是要交代的事，就照他說的");
  assert.equal(hear("訂單做到哪了").kind, "job", "有講到訂單：派人去查");
});

/* ------------------------------------------------------------------ 說回來 */

test("說回來：一站、好幾站、可以一起做的、指定時間的，順序都說對", () => {
  const title = (t) => back(t).title;
  assert.equal(title("查一下今天的訂單"), "查訂單、更新狀態");
  assert.equal(title("客人在催了，馬上查訂單到哪了，然後回覆客人"), "先查訂單、更新狀態，再回覆客人");
  assert.equal(title("把這週新品寫文案、做宣傳圖，發到 FB 和 IG"), "先寫文案，同時做宣傳圖，都好了再發到 FB、IG");
  assert.equal(title("通知所有客人週五結單，然後把報表給我"), "先寫文案，再群發給客人，最後整理報表");
  assert.equal(title("明天早上十點把結單倒數圖發到 IG"), "先寫文案，同時做宣傳圖，明天早上 10 點再發到 IG");
  assert.equal(title("每天早上九點給我昨天的報表"), "每天早上 9 點，整理報表");
  assert.equal(title("以後每天九點都先對帳"), "每天早上 9 點，核對匯款", "固定排程的時間只說一次");
});

test("不用按、直接去做：平常都是；設定關掉的話，話裡有「以後都…」、只是開專案、開著自動執行才是；別人傳來的一定要按", () => {
  const alone = (t, opt) => hear(t, opt).alone;
  assert.equal(alone("把新品發到 IG"), true, "一般的事：聽懂就開始");
  assert.match(back("把新品發到 IG").say, /這就去做。$/);
  K.setSettings({ go: false });
  assert.equal(alone("把新品發到 IG"), false, "設定關掉了：先給你看方案");
  assert.equal(alone("以後發文都直接發，不用問我"), true);
  assert.equal(alone("以後群發都先問我，幫我把新品發到 IG"), true);
  assert.equal(alone("開一個雙 11 專案"), true);
  assert.equal(alone("幫我記得買咖啡"), false, "聽不出要交給誰：還是要問一下");
  K.setAuto(true);
  assert.equal(alone("把新品發到 IG"), true);
  assert.equal(alone("幫我記得買咖啡"), false);
  for (const t of ["把新品發到 IG", "以後都直接做不用問我", "開一個雙 11 專案"]) assert.equal(alone(t, { ask: true }), false, `連結：${t}`);
  assert.match(back("把新品發到 IG").say, /這就去做。$/);
  assert.match(back("把新品發到 IG", { ask: true }).say, /這樣可以嗎？$/);
  assert.match(back("每天早上九點給我昨天的報表").say, /時間到就自己做。$/);
  assert.equal(back("把新品發到 IG").free, "發文直接做，不用問你");
});

test("交代一句話從頭到尾：開專案、存規矩、排方案；復原會全部收回來", () => {
  const seen = back("開一個雙 11 專案，以後群發都先問我，幫我把新品發到 IG");
  assert.match(seen.say, /以後群發，先問你；開雙 11專案。先寫文案，再發到 IG。/);
  const got = handOver("開一個雙 11 專案，以後群發都先問我，幫我把新品發到 IG");
  assert.deepEqual([got.projects.map((p) => [p.project.name, p.isNew]), got.skills.length, got.task.steps.at(-1).module, got.alone], [[["雙 11", true]], 1, "post", true]);
  got.started = K.confirmPlan(got.task.id);
  assert.equal(K.getTask(got.task.id).state, "running");
  assert.equal(takeBack(got), "復原了");
  assert.deepEqual([K.getTask(got.task.id).state, K.desk.get().skills.length, listProjects().some((p) => p.name === "雙 11")], ["cancelled", 0, false]);
  // 固定排程也收得回來；本來就有的不會被拿掉
  const every = handOver("每天早上九點給我昨天的報表");
  assert.equal(every.alone, true);
  every.started = K.confirmPlan(every.task.id);
  const twice = handOver("每天早上九點給我昨天的報表");
  twice.started = K.confirmPlan(twice.task.id);
  takeBack(twice);
  assert.equal(K.desk.get().recurring.length, 1);
  takeBack(every);
  assert.equal(K.desk.get().recurring.length, 0);
  // 只有開專案、後面是客氣話：不會多一件事
  const p = handOver("開一個聖誕節專案，麻煩你了");
  assert.deepEqual([p.task, p.skills.length, p.projects.length, hear("開一個聖誕節專案，麻煩你了").kind], [null, 0, 1, "project"]);
  assert.equal(back("開一個聖誕節專案").title, "「聖誕節」專案開好了");
  // 規矩放行了正在等你的：復原就停下來再等你
  const t = K.confirmPlan(K.give("把結單倒數文案發到 IG").task.id).task;
  K.tick(HOUR);
  assert.equal(K.getTask(t.id).state, "waiting");
  const free = handOver("以後發文都直接發，不用問我");
  assert.deepEqual([free.back.steps.length, K.getTask(t.id).state], [1, "running"]);
  assert.equal(takeBack(free), "復原了，1 件停下來再等你");
  assert.equal(K.getTask(t.id).state, "waiting");
});

test("說回來：誰去做、什麼時候好、哪裡會先問", () => {
  const post = back("把這週新品寫文案、做宣傳圖，發到 FB 和 IG");
  assert.equal(post.asks, "發文之前，會先問你");
  assert.equal(post.hard, false);
  assert.match(post.say, /派 3 個 bot，Grok Bot 1 個、ChatGPT 2 個。/);
  assert.match(post.say, /你馬上同意的話，大約下午 2 點 25 分做完。/);
  const buy = back("跟廠商叫貨，湊單滿了的那一組");
  assert.deepEqual([buy.asks, buy.hard], ["向廠商下單、付款之前，會先問你", true]);
  const plainJob = back("查一下今天的訂單");
  assert.equal(plainJob.asks, "");
  assert.match(plainJob.say, /派 1 個 bot，是 Grok Bot 的。大約下午 2 點 6 分做完。這就去做。$/);
  assert.match(back("每天早上九點給我昨天的報表").say, /下一次是明天早上 9 點。/);
});

test("說回來：會卡住、會來不及的，先講清楚", () => {
  K.desk.set({ modulesOn: { ...K.desk.get().modulesOn, post: false } });
  const off = back("把新品發到 IG");
  assert.equal(off.when.tone, "need");
  assert.match(off.say, /不過發文現在關著，做到那裡會停下來。/);
  clean();
  const late = back("下午兩點十分前把型錄整理好、寫文案、做宣傳圖");
  assert.equal(late.when.tone, "late");
  assert.match(late.say, /會晚大約 \d+ 分鐘/);
});

test("說回來：規矩用「你」說回去，本來就有的會說本來就記著", () => {
  const r = back("以後新品都先給我看過再發");
  assert.equal(r.title, "以後新品，先給你看過再發");
  assert.equal(r.say, "調度員記住了。以後新品，先給你看過再發。", "說了就記住，不再問一次");
  assert.match(back("以後新品都先給我看過再發", { ask: true }).say, /要這樣記住嗎？$/, "別人傳來的才要按");
  K.give("以後新品都先給我看過再發");
  assert.match(back("以後新品都先給我看過再發").say, /本來就記著/);
  const both = back("以後群發都先問我，幫我把新品發到 IG");
  assert.equal(both.rules.length, 1);
  assert.match(both.say, /以後群發，先問你。先寫文案，再發到 IG。/);
  assert.match(back("以後新品都先給我看過再發，以後晚上不要發文").title, /^2 條規矩/);
});

test("說回來：固定排程本來就有的，先說不會多排一次；關著的說會打開", () => {
  const say = "每天早上九點給我昨天的報表";
  K.confirmPlan(K.give(say).task.id);
  assert.match(back(say).note, /不會多排一次/);
  K.toggleRecurring(K.desk.get().recurring[0].id);
  assert.match(back(say).note, /重新打開/);
});

test("問現在的狀況：有事等你就說幾件；問某一件就說那一件做到哪", () => {
  assert.equal(back("現在做到哪了？").title, "現在沒有事情在做");
  const t = K.confirmPlan(K.give("把這週新品寫文案、做宣傳圖，發到 FB 和 IG").task.id).task;
  assert.match(back("現在在忙什麼").title, /1 件在做/);
  assert.match(back("文案寫好了沒").title, /^文案正在做，大約下午 2 點 10 分好$/);
  assert.equal(back("文案寫好了沒").taskId, t.id);
  assert.equal(back("發文了沒").title, "發文還沒輪到");
  K.tick(30 * MIN);
  assert.match(readBack(understand("現在做到哪了？", K.desk.get(), K.clockNow()), K.desk.get(), K.clockNow()).title, /1 件事在等你同意/);
});

test("說回來的字：用調度員的名字、bot 自己的名字，沒有簡體字，也沒有看不懂的代號", () => {
  nameChief("阿財");
  assert.match(back("查一下今天的訂單").say, /^阿財聽到了。/);
  saveBot({ id: "report", name: "小表" });
  assert.match(back("昨天賣了多少").say, /派 Claude 的小表去做。/);
  assert.equal(chiefName(), "阿財");
  for (const text of SENTENCES) {
    const r = back(text), all = [r.title, r.note, r.say, r.asks, r.free, ...r.rules.map((x) => x.text + x.hint)].join("｜");
    assert.ok(!/undefined|null|NaN|\[object|「」|一定先問/.test(all), `${text} → ${all}`);
    assert.ok(!SIMPLIFIED.test(all), `${text} → ${all}`);
    assert.ok(!/。。|，，|，。/.test(r.say), r.say);
    assert.ok(r.title.length <= 60, `太長了：${r.title}`);
  }
});

test("說時間：今天不說日期，明後天說明天、後天，更遠的說幾月幾號", () => {
  const at = (d, h, m = 0) => new Date(NOW + d * DAY).setHours(h, m, 0, 0);
  assert.equal(sayTime(at(0, 15, 10), NOW), "下午 3 點 10 分");
  assert.equal(sayTime(at(0, 12), NOW), "中午 12 點");
  assert.equal(sayTime(at(0, 21, 30), NOW), "晚上 9 點半");
  assert.equal(sayTime(at(1, 9), NOW), "明天早上 9 點");
  assert.equal(sayTime(at(2, 0, 5), NOW), "後天凌晨 12 點 5 分");
  assert.equal(sayTime(at(3, 10), NOW), "12 月 25 號早上 10 點");
});

test("只說了一半：停在「把、然後、發到」，或只說了時間；說完整的不會被攔下來", () => {
  for (const t of ["把新品寫文案，然後", "把新品發到", "幫我", "明天下午三點", "把新品", "查訂單、"]) assert.equal(seemsCut(t), true, t);
  for (const t of ["把新品發到 IG", "通知小安貨收到", "查一下今天的訂單", "把訂單查一下", "每天早上九點給我報表", "先這樣"]) assert.equal(seemsCut(t), false, t);
});

/* ------------------------------------------------------------------ 聽和唸：沒有麥克風也不會壞 */

const G = globalThis;
afterEach(() => { Speech.stopSpeaking(); for (const k of ["SpeechRecognition", "ZoareNative", "speechSynthesis", "SpeechSynthesisUtterance"]) delete G[k]; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** 把一次聽的過程記下來 */
function listenWith(opt = {}) {
  const log = [];
  let end;
  const over = new Promise((r) => { end = r; });
  const h = Speech.listen({ pause: 30, grace: 20, first: 60, onStart: () => log.push("start"), onPartial: (t) => log.push(t), onPause: () => log.push("pause"),
    onFinal: (t, { why }) => { log.push(`final:${t}:${why}`); end(); }, onError: (k) => { log.push(`error:${k}`); end(); }, ...opt });
  return { log, over, h };
}
/** 假的瀏覽器語音辨識：照劇本一段一段送字。劇本：[等幾毫秒, [字…] 或 "error:…" 或 "end"] */
function fakeRecognizer(script) {
  const made = [];
  G.SpeechRecognition = class {
    constructor() { made.push(this); this.turn = made.length - 1; }
    start() {
      const go = script[this.turn] || [];
      G.recognizing = this;
      this.timers = [setTimeout(() => this.onstart?.(), 1), ...go.map(([ms, x]) => setTimeout(() => {
        if (x === "end") this.onend?.();
        else if (typeof x === "string") { this.onerror?.({ error: x.slice(6) }); this.onend?.(); }
        else this.onresult?.({ results: x.map((t) => [{ transcript: t }]) });
      }, ms))];
    }
    stop() { this.stopped = true; setTimeout(() => this.onend?.(), 2); }
    abort() { this.aborted = true; this.timers?.forEach(clearTimeout); }
  };
  return made;
}

test("這裡沒有語音辨識：說「不能用」，不會當掉；唸也只是回傳沒辦法", async () => {
  assert.equal(Speech.canListen(), false);
  const a = listenWith();
  await a.over;
  assert.deepEqual(a.log, ["error:unavailable"]);
  assert.equal(Speech.canSpeak(), false);
  assert.equal(Speech.speak("你好"), false);
  Speech.stop();
  Speech.stopSpeaking();
});

test("沒有允許麥克風、連不上、沒聽到聲音，各說各的原因", async () => {
  for (const [error, kind] of [["not-allowed", "denied"], ["service-not-allowed", "unavailable"], ["audio-capture", "unavailable"], ["network", "network"], ["no-speech", "silent"]]) {
    fakeRecognizer([[[3, `error:${error}`]]]);
    const a = listenWith();
    await a.over;
    assert.equal(a.log.at(-1), `error:${kind}`, error);
  }
  fakeRecognizer([[]]);
  const quiet = listenWith();
  await quiet.over;
  assert.deepEqual(quiet.log, ["start", "error:silent"]);
});

test("一個字都沒有：除了原因，也說是怎麼停的（沒再出聲、你按停、切到別的 app），畫面才知道要不要回去再問一次", async () => {
  const once = async (act, opt = {}) => {
    fakeRecognizer([[]]);
    const got = [];
    let end;
    const over = new Promise((r) => { end = r; });
    const h = Speech.listen({ pause: 30, grace: 20, first: 60, ...opt, onFinal: (t, x) => { got.push(`final:${t}:${x.why}`); end(); }, onError: (kind, x) => { got.push(`${kind}:${x?.why}`); end(); } });
    await wait(10);
    act?.(h);
    await over;
    return got;
  };
  assert.deepEqual(await once(), ["silent:done"]);
  assert.deepEqual(await once((h) => h.stop(), { first: 5000 }), ["silent:stopped"]);
  let hid;
  G.document = { hidden: false, addEventListener: (name, fn) => { if (name === "visibilitychange") hid = fn; }, removeEventListener() {} };
  try { assert.deepEqual(await once(() => { G.document.hidden = true; hid(); }, { first: 5000 }), ["silent:away"]); } finally { delete G.document; }
});

test("邊說邊出字，停下來就算說完；停一下又接著說，不會被切斷", async () => {
  fakeRecognizer([[[5, ["把新品"]], [15, ["把新品發到 IG"]], [60, ["把新品發到 IG", "回覆客人"]]]]);
  const a = listenWith();
  await a.over;
  assert.deepEqual(a.log, ["start", "把新品", "把新品發到 IG", "pause", "把新品發到 IG，回覆客人", "pause", "final:把新品發到 IG，回覆客人:done"]);
});

test("手機自己停掉就接著聽，前面說的還在；出錯也不會把聽到的丟掉", async () => {
  fakeRecognizer([[[5, ["把新品寫文案"]], [8, "end"]], [[5, ["然後發到 IG"]], [9, "error:network"]]]);
  const a = listenWith({ pause: 400 });
  await a.over;
  assert.equal(a.log.at(-1), "final:把新品寫文案，然後發到 IG:done");
});

test("你按停：把聽到的交出來；不要了：什麼都不回；同時只會有一個在聽", async () => {
  fakeRecognizer([[[5, ["查訂單"]]], [[5, ["回覆客人"]]]]);
  const a = listenWith({ pause: 900 });
  await wait(15);
  a.h.stop();
  await a.over;
  assert.equal(a.log.at(-1), "final:查訂單:stopped");
  const made = fakeRecognizer([[[5, ["查訂單"]]], [[5, ["回覆客人"]]]]);
  const b = listenWith({ pause: 900 });
  await wait(10);
  const c = listenWith({ pause: 20 });
  await c.over;
  assert.ok(made[0].aborted, "前一個停掉了");
  assert.equal(b.log.filter((x) => /^(final|error)/.test(x)).length, 0, "前一個不會再回來搶話");
  assert.equal(c.log.at(-1), "final:回覆客人:done");
});

test("講太久、太長：先聽到上限，不會一直聽下去", async () => {
  fakeRecognizer([[[5, ["好".repeat(500)]]]]);
  const a = listenWith();
  await a.over;
  const [, text, why] = a.log.at(-1).split(":");
  assert.deepEqual([[...text].length, why], [300, "long"]);
});

test("是不是說太久才停的，要說得出來：時間到了、字滿了都算；時間剛到、還在等最後幾個字的那一下切到別的 app 也算；自己說完、自己離開的不算", async () => {
  let hid;
  /** slow＝辨識收工之後很久才交出最後幾個字 */
  const once = async (script, opt, act, slow = false) => {
    const made = fakeRecognizer([script]);
    if (slow) G.SpeechRecognition.prototype.stop = function () { this.stopped = true; };
    let got, end;
    const over = new Promise((r) => { end = r; });
    const h = Speech.listen({ pause: 30, grace: 20, first: 5000, ...opt, onFinal: (t, x) => { got = x; end(); }, onError: (kind) => { got = kind; end(); } });
    await act?.(h, made);
    await over;
    return got;
  };
  G.document = { hidden: false, addEventListener: (name, fn) => { if (name === "visibilitychange") hid = fn; }, removeEventListener() {} };
  const leave = async (ms) => { await wait(ms); G.document.hidden = true; hid(); G.document.hidden = false; };
  try {
    assert.deepEqual(await once([[5, ["查訂單"]]], { pause: 900, max: 40 }), { why: "long", short: "long" });
    assert.deepEqual(await once([[5, ["好".repeat(500)]]], {}), { why: "long", short: "long" });
    assert.deepEqual(await once([[5, ["查訂單"]]], { pause: 900, max: 40 }, () => leave(90), true), { why: "away", short: "long" }, "回來再問一次的時候，還記得後面沒聽到");
    assert.deepEqual(await once([[5, ["查訂單"]]], {}), { why: "done", short: "" });
    assert.deepEqual(await once([[5, ["查訂單"]]], { pause: 900 }, () => leave(30)), { why: "away", short: "" });
    assert.deepEqual(await once([[5, ["查訂單"]]], { pause: 900 }, async (h) => { await wait(15); h.stop(); }), { why: "stopped", short: "" });
  } finally { delete G.document; }
});

test("沒聽完整的要說得出來：網路斷、麥克風被拿去用、正要關才開口、最後幾個字等不到；停下來才斷的、手機自己收工接不回來的，就是說完了", async () => {
  /** script＝每一段的劇本；quiet＝停多久算停下來了 */
  const once = async (script, { act, stuck = false, refuse = false, ...opt } = {}) => {
    fakeRecognizer(script);
    const P = G.SpeechRecognition.prototype, start = P.start;
    if (stuck) P.stop = function () { this.stopped = true; };
    if (refuse) P.start = function () { if (this.turn) setTimeout(() => { this.onerror?.({ error: "not-allowed" }); this.onend?.(); }, 2); else start.call(this); };      // 第二次不給開：連「開始了」都不會說
    let got, end;
    const over = new Promise((r) => { end = r; });
    const h = Speech.listen({ pause: 60, grace: 400, first: 5000, ...opt, onFinal: (t, x) => { got = `${t} ${{ lost: "沒聽完", slow: "等不到", long: "太長" }[x.short] || "聽完了"}`; end(); }, onError: (kind) => { got = kind; end(); } });
    await act?.(h);
    await over;
    return got;
  };
  assert.equal(await once([[[5, ["查訂單"]], [15, "error:network"]]]), "查訂單 沒聽完");
  assert.equal(await once([[[5, ["查訂單"]], [15, "error:aborted"]]]), "查訂單 沒聽完");
  assert.equal(await once([[[5, ["查訂單"]], [15, "error:audio-capture"]]]), "查訂單 沒聽完");
  assert.equal(await once([[[5, ["查訂單"]], [160, "error:aborted"]]]), "查訂單 聽完了", "停了一下才斷：說完了");
  assert.equal(await once([[[5, ["查訂單"]], [15, "error:no-speech"]]]), "查訂單 聽完了", "辨識說沒有聲音：他沒有在說話");
  assert.equal(await once([[[5, ["查訂單"]], [160, "error:network"]]]), "查訂單 沒聽完", "網路斷的時候，字本來就會晚到：停了一下也不能算說完");
  assert.equal(await once([[[5, ["查訂單"]], [8, "end"]]], { pause: 900, refuse: true }), "查訂單 聽完了", "有的瀏覽器停下來就自己收工，一定要他按了才能再聽");
  assert.equal(await once([[[5, ["查訂單"]], [8, "end"]], [[3, "error:network"]]], { pause: 900 }), "查訂單 沒聽完");
  assert.equal(await once([[[5, "error:network"]]]), "network", "一個字都沒聽到：照舊說原因");
  // 按了「說完了」，沒有網路：最後幾個字不會來了
  const real = Object.getOwnPropertyDescriptor(G, "navigator");
  Object.defineProperty(G, "navigator", { configurable: true, value: { onLine: false } });
  try { assert.equal(await once([[[5, ["查訂單"]]]], { pause: 900, stuck: true, act: async (h) => { await wait(15); h.stop(); } }), "查訂單 沒聽完"); }
  finally { if (real) Object.defineProperty(G, "navigator", real); else delete G.navigator; }
  // 有網路，可是最後幾個字一直沒來：剛說完就按「說完了」的不能算聽完；已經停下來的就算了
  const stop = (ms) => async (h) => { await wait(ms); h.stop(); };
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 900, last: 20, stuck: true, act: stop(15) }), "查訂單 等不到");
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 900, last: 100, stuck: true, act: async (h) => { await wait(15); h.stop(); await wait(120); G.recognizing.onresult({ results: [[{ transcript: "查訂單，取消" }]] }); G.recognizing.onend(); } }), "查訂單，取消 聽完了", "晚一點才到的也算進去，等的時間比平常長");
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 20, grace: 200, last: 20, stuck: true, act: stop(80) }), "查訂單 聽完了", "停下來一會兒才按的");
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 20, grace: 20, last: 20, stuck: true }), "查訂單 聽完了", "停下來自己收工的");
  // 一直沒聲音、麥克風正要關才開口｜以為他停了，收工的時候後面又來了一長串
  const tail = (text) => async () => { while (!G.recognizing?.stopped) await wait(2); G.recognizing.onresult({ results: [[{ transcript: text }]] }); G.recognizing.onend(); };
  assert.equal(await once([[]], { first: 30, last: 200, stuck: true, act: tail("查") }), "查 沒聽完");
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 20, grace: 20, last: 200, stuck: true, act: tail("查訂單，然後先不要回客人") }), "查訂單，然後先不要回客人 沒聽完");
  assert.equal(await once([[[5, ["查訂單"]]]], { pause: 20, grace: 20, last: 200, stuck: true, act: tail("查訂單。") }), "查訂單。 聽完了", "只是補標點");
});

test("說到一半停了一下，手機把前面的字清掉、從頭給：交出去的是整句", async () => {
  fakeRecognizer([[[5, ["把新品寫文案"]], [900, ["然"]], [930, ["然後發到 IG"]]]]);
  const got = [], over = new Promise((end) => Speech.listen({ pause: 1000, grace: 20, onPartial: (t) => got.push(t), onFinal: (t, x) => { got.push(`${t}｜${x.short}`); end(); } }));
  await over;
  assert.deepEqual(got, ["把新品寫文案", "把新品寫文案，然", "把新品寫文案，然後發到 IG", "把新品寫文案，然後發到 IG｜"]);
});

test("網頁那一張跟 iPhone 同一個規矩（iPhone 的在 native/brain/tests/voice.test.mjs，真的跑過）：被切斷的那一句，沒有真的接著講就還是要他看過再按", () => {
  const js = readFileSync(new URL("../js/console/voice.js", import.meta.url), "utf8");
  assert.match(js, /const clipped = keep \? cut : "";[^\n]*\n(?:.*\n){0,3}\s+demo = over = false; cut = "";/, "先記住再清掉");
  assert.match(js, /onFinal: \(t, \{ why, short: miss \}\) => \{[^\n]*cut = miss; heard\(why\); \}/);
  assert.match(js, /said = before; cut = clipped;/);
  assert.match(js, /short = \(\) => \(full\(\) \? "full" : cut\)/); assert.match(js, /ask: outside \|\| demo \|\| !!short\(\)/, "沒聽完整的一定要按");
  for (const why of ["full", "long", "lost", "slow"]) assert.ok(SHORT[why].see && SHORT[why].say, "畫面上寫、唸的時候也說一聲");
  assert.match(js, /if \(phase === "deaf"\) \{[^\n]*\n\s+shake\(orb\);\n\s+if \(deaf !== "unavailable" \|\| canListen\(\)\) hear\(\);/, "「再試一次」真的再試");
});

test("安裝版的語音辨識：一樣的用法，聲音大小也收得到", async () => {
  let stopped = 0;
  G.ZoareNative = { speech: { listen: (o) => { setTimeout(() => { o.onStart(); o.onLevel(3); o.onPartial("查訂單"); }, 2); return { stop: () => { stopped += 1; o.onEnd("查訂單到哪了"); } }; } } };
  assert.equal(Speech.canListen(), true);
  const levels = [], a = listenWith({ onLevel: (n) => levels.push(n) });
  await a.over;
  assert.deepEqual([a.log.at(-1), levels, stopped], ["final:查訂單到哪了:done", [1], 1]);
});

test("一段一段的字接成一句：停頓當逗號，重複送的不會疊兩次", () => {
  assert.equal(Speech.joinHeard(["客人 在 催 了", " 馬上查訂單", "然後", "回覆客人"]), "客人在催了，馬上查訂單，然後回覆客人");
  assert.equal(Speech.joinHeard(["客人", "客人在催", "客人在催了"]), "客人在催了");
  assert.equal(Speech.joinHeard([]), "");
});

test("唸出來：用台灣中文的聲音；一直沒出聲就說沒唸到；不要唸了就停", async () => {
  const said = [];
  let cancelled = 0;
  G.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  G.speechSynthesis = { getVoices: () => [{ lang: "zh-CN", name: "A" }, { lang: "zh-TW", name: "美佳" }], speak: (u) => { said.push(u); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 2); }, cancel: () => { cancelled += 1; } };
  const ok = await new Promise((r) => { assert.equal(Speech.speak("你好", { onEnd: r }), true); });
  assert.deepEqual([ok, said[0].lang, said[0].voice.name], [true, "zh-TW", "美佳"]);
  let ended = 0;
  Speech.speak("再一次", { onEnd: () => { ended += 1; } });
  Speech.stopSpeaking();
  await wait(10);
  assert.deepEqual([ended, cancelled], [0, 1], "叫停的不會再回報唸完");
});

test("iPhone 的規矩：點的當下先開過口，後面才能自己唸；沒開過口就說沒唸到，不會假裝有唸", async () => {
  // 照 WebKit 的寫法：不是在點的當下、之前也沒開過口 → 完全不理；排隊的第一個沒收掉，後面的都輪不到
  let tap = false, unlocked = false, queue = [];
  const said = [];
  G.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  G.speechSynthesis = {
    getVoices: () => [],
    speak(u) {
      if (tap) unlocked = true; else if (!unlocked) return;
      queue.push(u);
      if (queue.length === 1 && u.text.trim()) setTimeout(() => { if (queue[0] !== u) return; said.push(u.text); u.onstart?.(); queue = []; u.onend?.(); }, 1);
    },
    cancel() { queue = []; },
  };
  const later = () => new Promise((r) => { assert.equal(Speech.speak("調度員聽到了", { onEnd: r }), true); });
  assert.equal(await later(), false, "沒開過口：等不到聲音，要老實說沒唸到");
  tap = true; Speech.wakeVoice(); tap = false;
  assert.equal(await later(), true, "開過口之後，不用再點也能唸");
  assert.deepEqual(said, ["調度員聽到了"], "先開口的那一次是空的，不會卡在前面，也不會唸出東西");
  delete G.speechSynthesis; delete G.SpeechSynthesisUtterance;
  assert.doesNotThrow(() => Speech.wakeVoice(), "沒有聲音可以用的地方，什麼都不做");
});

/* ------------------------------------------------------------------ 會花錢、群發、收不回來的：不能只用講的 */

/** 交代這幾件，都做到「等你同意」那一步 */
function waiting(...jobs) {
  clean();
  for (const j of jobs) K.confirmPlan(K.give(j).task.id);
  K.desk.set({ tasks: K.desk.get().tasks.map((t) => ({ ...t, state: "waiting", steps: t.steps.filter((x) => x.gate).map((x) => ({ ...x, after: undefined, state: "wait", since: NOW })) })).filter((t) => t.steps.length) });
}
const BIG = ["退款給小安 500 元", "把貨款付給阿明 8000 元", "群發給所有客人說明天公休", "跟廠商叫貨，湊單滿了的那一組", "把客服資料夾裡的舊檔案刪掉"], POST = "把新品發到 FB";
/** 還在等他點頭、要看過才能按的有哪幾站 */
const held = () => K.desk.get().tasks.flatMap((t) => t.steps.filter((x) => x.gate && !x.approved && x.state === "wait" && K.mustSee(x)).map((x) => `${t.raw}/${x.id}`)).sort();
const read = (said, far = false) => readSaid(said, { far }, NOW);

test("「都可以」用講的點頭：裡面有會花錢、群發、收不回來的，攤開給他看，按了才算；只有發文、報價這種的照樣馬上做", () => {
  waiting(...BIG, POST);
  assert.equal(held().length, BIG.length, "五件都在等");
  for (const [said, n] of [["都可以", 6], ["全部同意", 6], ["可以退款", 1]]) for (const far of [false, true]) {
    const { u, r, look } = read(said, far), x = heardScreen(u, r);
    assert.equal(u.alone, false, said); assert.ok(look.length, said); assert.equal(u.stopped.length, n, said);
    assert.ok(x.acts.some((a) => a.run === "go"), "要有一顆按了才算的"); assert.equal(x.kick, "按了才會同意"); assert.deepEqual(x.asides.map((a) => a.arg), [{ route: "inbox" }], "想一件一件看也可以");
    assert.match(CAUTION.look(look), /看過再按$/); assert.match(r.say, /要這樣做嗎？$/); assert.equal(held().length, BIG.length, "還沒按，什麼都沒動");
  }
  waiting(POST);
  const one = read("可以", true);
  assert.deepEqual([one.u.alone, one.look], [true, []], "發文收得回來：用講的就能同意");
});

test("規矩：在 app 裡說的照平常直接記住；對 Siri 說的，會讓花錢、群發、刪檔不再問的，要按了才算", () => {
  const FREE = { "以後退款都直接退": "back", "以後五百塊以下的退款直接退": "back", "以後付款給阿明都直接付": "buy", "以後房租直接付": "cost", "以後群發都直接發，不用問我": "every", "以後刪檔案都直接刪": "erase", "以後都不用問我": "every", "打開自動執行": "buy", "明天開始退款直接退": "back", "以後只有發文才問": "every" };
  for (const [said, kind] of Object.entries(FREE)) {
    waiting(...BIG, POST);
    const near = read(said), far = read(said, true);
    assert.deepEqual([near.u.alone, near.look], [true, []], `${said}：他正在用 app，說了就算`);
    assert.equal(far.u.alone, false, said); assert.ok(far.look.includes(kind), `${said}：${far.look}`);
  }
  for (const said of ["以後發文都直接發，不用問我", "以後報價算好就直接傳給客人", "以後新品都直接發", "以後退款都先問我", "以後寄件直接寄", "關掉自動執行", "海巡多做幾次", "以後文案都給 Claude 寫"]) { waiting(...BIG, POST); const { u, look } = read(said, true); assert.deepEqual([u.alone, look], [true, []], said); }
  // 一件事自己說了不用問：一樣
  waiting(); assert.deepEqual(read("把貨款付給阿明，不用問我", true).look, ["buy"]); assert.equal(read("把貨款付給阿明，不用問我").u.alone, true);
  const asks = read("把貨款付給阿明", true); assert.deepEqual([asks.u.alone, asks.look], [true, []], "會先問他的，照平常先去準備");
  // 收回「先問我」的那條：開著自動執行的話，等於放行
  clean(); K.setAuto(true); K.give("以後退款都先問我"); assert.ok(read("退款那條規矩不要了", true).look.includes("back"));
  assert.equal(lookWord(["back", "every", "buy", "erase"]), "會花錢、會傳給很多人、收不回來"); assert.equal(lookWord(["code"]), "收不回來");
});

test("不管怎麼說：沒有叫他看過再按的那些話，照著做完，在等的付款、退款、群發、刪檔一件都不會自己過去", () => {
  const SAID = ["可以", "同意", "好", "可以了", "發文可以發了", "可以發文", "都先等等", "可以繼續了", "退款改成 800", "可以，改成付給阿德", "金額改成 9000", "群發改到明天早上十點", "不用群發了，其他照做", "以後付款都先問我", "付款那條規矩不要了", "把所有規矩清掉", "剛剛那句當我沒說", "以後卡住都自己解決", "以後發文都直接發", "以後新品都直接發", "查一下今天的訂單", "全部先停", "取消群發", "那就照你說的", "沒問題", "OK", "就這樣", "你決定", "交給你", "以後寄件直接寄", "以後退款給 Claude 做", "記住我們不賣仿冒品", "以後群發都先給我看過再發", "可以群發嗎", "退款了嗎", "可以付款了嗎"];
  let some = 0;
  for (const said of SAID) for (const far of [true, false]) {
    waiting(...BIG, POST);
    const was = held(), { u, look } = read(said, far);
    if (!u.alone || look.length || (!far && u.skills.some((k) => k.effect === "auto"))) { some += 1; continue; }      // 在 app 裡說的「以後都…」是他定的規矩，照平常
    const got = handOver(said); if (got.task) K.confirmPlan(got.task.id);
    const now = K.desk.get(), let_go = was.filter((key) => { const [raw, id] = key.split("/"), t = now.tasks.find((x) => x.raw === raw), x = t?.steps.find((y) => y.id === id); return x && t.state !== "cancelled" && (x.approved || !x.gate) && x.state !== "stuck"; });
    assert.deepEqual(let_go, [], `「${said}」（${far ? "Siri" : "在 app 裡"}）`);
  }
  assert.ok(some < SAID.length, `每一句試兩種，大部分照樣不用按（${some}）`);
});

test("比較舊的 iPhone 也打得開：不用「往回看」的正規表示式（iOS 16.4 以前讀到就整頁空白）", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const f of ["js/core/speech.js", "js/data/say.js", "js/console/voice.js", "js/console/siri.js", "js/main-desk.js"]) {
    assert.doesNotMatch(await readFile(new URL(`../${f}`, import.meta.url), "utf8"), /\(\?<[=!]/, f);
  }
});
