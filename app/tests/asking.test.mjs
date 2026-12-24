// 要不要先問老闆：一大批平常會說的話，一句一句真的交代下去，看最後那件事是停下來問、還是直接做。
// 最要緊的一條：他要你先問的，絕對不能自己做掉。多問一次沒關係，做錯了收不回來。
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, HOUR, DAY, ROOT, SIMPLIFIED } from "./helpers.mjs";
import * as K from "../js/data/console.js";
import * as D from "../js/data/dispatch.js";
import { handOver, takeBack } from "../js/data/handover.js";
import { understand, readBack, RULE_TIPS } from "../js/data/say.js";
import { botOf, aiOf, takeDuty, resetCrew } from "../js/data/crew.js";
import { toHant } from "../js/core/hant.js";

const ON = Object.fromEntries(D.MODULES.map((m) => [m.id, true])), KINDS = D.ASKS.map((a) => a.id);
const clean = () => { K.resetDesk(); resetCrew(); K.desk.set({ clock: NOW, playing: false, seeded: true, modulesOn: { ...ON } }); };
const skills = () => K.desk.get().skills;
const free = (id) => D.kindStateOf(skills(), id).auto;
/** 現在哪幾種事不用問 */
const freeKinds = () => KINDS.filter(free).join(" ");
/** 交代一句話，可以直接做的就開始 */
const say = (text) => { const got = handOver(text); if (got.task?.state === "draft" && got.alone) got.started = K.confirmPlan(got.task.id); return got; };
const jobs = () => K.desk.get().tasks.map((t) => t.title);
/** 做這件事會不會先問 */
const asks = (job) => D.planTask(job, { skills: skills(), modulesOn: ON, now: K.clockNow() }).steps.some((x) => x.gate);
const JOB = { post: "把新品發到 IG", quote: "報價給小安，30 個吊飾", every: "把這則訊息轉給每個客人", buy: "跟廠商下單 30 個", cost: "房租這個月先付", back: "退費給小安", raw: "把廠商原檔傳給小安", erase: "刪掉去年的舊圖" };
beforeEach(clean);

test("412 句平常會說的話：該先問的一句都沒漏；多問的不超過一句", () => {
  const rows = JSON.parse(readFileSync(ROOT + "tests/asking-cases.json", "utf8")), missed = [], over = [];
  for (const [id, says, job, want] of rows) {
    clean();
    let last = null;
    for (const x of [...says, ...(job && says[says.length - 1] !== job ? [job] : [])]) { last = handOver(x); if (last.task && x !== job && last.alone) K.confirmPlan(last.task.id); }
    const what = toHant(job || ""), tasks = K.desk.get().tasks, mine = (what && (tasks.find((t) => t.raw === what) || tasks.find((t) => what.includes(t.raw) || t.raw.includes(what)))) || last.task;
    const got = !mine ? "沒排到" : mine.steps.some((x) => x.gate) ? "ask" : "run";
    if (got !== want) (want === "ask" ? missed : over).push(`#${id} ${says.join("／")} → ${job}（要 ${want}，得 ${got}）`);
  }
  assert.equal(rows.length, 412);
  assert.deepEqual(missed, [], "他要先問的，自己做掉了");
  assert.ok(over.length <= 1, `多問的變多了：\n${over.join("\n")}`);
});

test("一句話講兩邊（A 不用問、B 要問）：各管各的，兩個方向、每一對都對", () => {
  const NOUN = { post: "發文", quote: "報價", every: "群發", buy: "叫貨", cost: "房租", back: "退款", raw: "廠商原檔", erase: "刪檔" };
  const SAYS = ["以後A都不用問我，B要先問我", "以後B要先問我，A就不用了", "以後A不用問我。B還是要先問我", "以後只有A可以直接做，其他都要先問我"], bad = [];
  for (const [i, t] of SAYS.entries()) for (const a of KINDS) for (const b of KINDS) {
    if (a === b || (i === 3 && b !== (a === "post" ? "quote" : "post"))) continue;
    clean();
    say(t.replace("A", NOUN[a]).replace("B", NOUN[b]));
    for (const k of KINDS) if (asks(JOB[k]) !== (k !== a)) bad.push(`${t}｜A=${NOUN[a]} B=${NOUN[b]}｜${NOUN[k]}`);
  }
  assert.deepEqual(bad, []);
});

test("全部直接做，只有某一種不要：那一種一定停，其他照做；換哪一種說法都一樣", () => {
  const ALL = ["以後都直接做", "打開自動執行", "以後什麼都不用問我"], NOT = ["，但不要X", "，X不可以", "，除了X", "，X除外", "，但X要先問我", "。X不要"];
  const DEED = { back: "退款", every: "群發", post: "發文", quote: "報價", buy: "叫貨", erase: "刪檔案" }, bad = [];
  for (const a of ALL) for (const n of NOT) for (const [k, word] of Object.entries(DEED)) {
    clean();
    say(a + n.replace("X", word));
    if (!asks(JOB[k])) bad.push(`該停沒停：${a}${n.replace("X", word)}`);
    if (asks(JOB[k === "post" ? "quote" : "post"])) bad.push(`多問：${a}${n.replace("X", word)}`);
  }
  assert.deepEqual(bad, []);
});

test("在問規矩的（發文會先問我嗎、群發要不要經過我）：回答現在怎麼樣，不會當成同意，也不會派人去做", () => {
  const Q = ["發文會先問我嗎", "發文可以直接做嗎", "可以直接發文嗎", "群發要不要經過我", "發文需不需要問我", "發文用不用問我", "付款是不是不用問我", "報價不用問我嗎", "以後發文要先問我嗎", "以後都不用問我嗎", "是不是都不用問我了", "退款可以直接退嗎", "你會自己付錢嗎", "你都直接發文嗎", "哪些事會先問我", "自動執行開著嗎", "發文，會先問我嗎？", "这篇可以直接发吗"];
  for (const q of Q) {
    clean();
    const u = understand(q, K.desk.get(), NOW), r = readBack(u, K.desk.get(), NOW), got = say(q);
    assert.deepEqual([u.kind, u.ask, u.skills.length, u.task], ["ask", "rule", 0, null], q);
    assert.match(r.title, /會先問你|直接做/, q);
    assert.deepEqual([got.skills.length, got.task, jobs().length, freeKinds()], [0, null, 0, ""], `${q}：什麼都沒改`);
  }
  // 真的是一件事的（他按了「這是要交代的事」）：照做，但是問句不算同意
  const forced = handOver("發文可以直接做嗎", "", { asJob: true });
  assert.ok(forced.task.steps.some((x) => x.gate), "還是先問");
  // 念它的、客氣地說規矩的，不是在問
  clean(); say("刪檔案不是跟你說要先問我嗎"); assert.equal(skills()[0]?.effect, "ask");
  for (const [t, now] of [["以後發文都不用問我好嗎", "post"], ["退款不用問我可以嗎", "back"], ["發文可以不用問我嗎", "post"], ["以後可以不用問我嗎", KINDS.join(" ")], ["能不能不要問我", KINDS.join(" ")]]) { clean(); say(t); assert.equal(freeKinds(), now, t); }
  clean(); say("以後要不要群發都先問我"); assert.deepEqual([skills()[0].name, skills()[0].effect], ["群發：先問我", "ask"]);
  // 客人的事、過去的事、叫它做事的，不是在問規矩
  for (const t of ["客人可以直接付款嗎", "客人要自己付運費嗎", "昨天的貼文有先給我看過嗎", "可以直接幫我發文嗎", "文案可以直接給 Claude 寫嗎"]) assert.equal(D.askedRule(t), null, t);
});

test("規矩、要做的事後面順便問一句：規矩照記、事照做，問的另外回答", () => {
  let u = understand("以後發文都直接發，退款會先問我嗎", K.desk.get(), NOW);
  assert.deepEqual([u.kind, u.skills.map((k) => k.name), u.task, readBack(u, K.desk.get(), NOW).also.title], ["rule", ["發文：直接發"], null, "退款現在會先問你"]);
  u = understand("以後退款都直接退，那退款會先問我嗎", K.desk.get(), NOW);
  assert.equal(readBack(u, K.desk.get(), NOW).also.title, "退款現在直接做，不會問你", "照剛說的回答");
  const got = say("把新品發到 IG，可以直接發嗎");
  assert.deepEqual([got.task.title, got.task.steps.some((x) => x.gate), freeKinds()], ["把新品發到 IG", true, ""], "問句不是同意，發之前還是先問");
  clean();
  say("發文會先問我嗎？把新品發到 IG");
  assert.deepEqual(jobs(), ["把新品發到 IG"]);
});

test("「想改的話，說：…」：點下去真的改到，而且只改那一種；再點一次就改回來", () => {
  const answer = (kinds) => readBack({ kind: "ask", ask: "rule", kinds, skills: [], notes: [], projects: [], duty: [], drop: [], stopped: [], missed: [], auto: null, after: skills() }, K.desk.get(), NOW);
  for (const set of [...KINDS.map((x) => [x]), ["post", "quote"], ["buy", "cost"], ["back", "erase"], ["copy"], ["ship"]]) {
    clean();
    for (let turn = 0, on = set.every(free); turn < 3; turn++, on = !on) {
      const r = answer(set), rest = () => KINDS.filter((x) => !set.includes(x)).map(free).join(), was = rest();
      say(r.tip);
      assert.deepEqual([set.map(free), rest(), jobs().length], [set.map(() => !on), was, 0], `${r.title} → ${r.tip}`);
      assert.doesNotMatch(r.title + r.note + r.tip + r.say, SIMPLIFIED);
    }
  }
  clean(); say(answer([]).tip); assert.ok(K.isAuto());
  assert.match(answer([]).title, /^自動執行開著，全部直接做$/);
  say("以後退款都先問我"); assert.deepEqual([answer([]).title, answer([]).note], ["自動執行開著，還有 1 種事會先問你", "退款"]);
  say(answer([]).tip); assert.ok(!K.isAuto());
  for (const t of RULE_TIPS) { clean(); const g = say(t); assert.ok(g.skills.length || g.auto !== null, `${t}：給他點的範例都聽得懂`); }
});

test("例外、上限、只有、除了：該管的管到，沒說的照舊", () => {
  const table = [
    ["以後除了退款，其他都直接做", "post quote every buy cost raw erase"], ["以後退款以外的都直接做", "post quote every buy cost raw erase"], ["以後不是退款的都直接做", "post quote every buy cost raw erase"],
    ["以後只有退款要問我，其他不用", "post quote every buy cost raw erase"], ["以後只有發文可以直接做", "post"], ["以後發文報價都不用問我", "post quote"], ["以後都直接做，付款除外，退款也除外", "post quote every raw erase"],
    ["以後不要問我發文的事", "post"], ["把新品發到 IG，不用問我。以後都這樣", "post"], ["房租這個月先付，以後這種都不用問我", "cost"], ["這次發文不用問我", ""], ["跟小安說以後都不用問我", ""], ["小安說以後都直接發", ""],
  ];
  for (const [t, want] of table) { clean(); say(t); assert.equal(freeKinds(), want, t); }
  // 上限：以下的直接做，超過的、沒說多少的都先問
  clean(); say("以後三千以下的退款直接退");
  assert.deepEqual(["退款 2500 給小安", "退款 3500 給小安", "退費給小安"].map(asks), [false, true, true]);
  // 只管一個人
  clean(); say("以後報價都直接報，小安的先問我");
  assert.deepEqual(["報價給小安，30 個吊飾", "報價給阿哲，30 個吊飾"].map(asks), [true, false]);
});

test("改變主意：後說的算；收回、關掉、再打開都對得上", () => {
  const table = [
    [["以後發文不用問我", "以後發文都先問我"], ""], [["以後發文都先問我", "以後發文不用問我"], "post"], [["以後發文不用問我", "剛剛那條取消"], ""], [["以後發文不用問我", "想想還是先問我比較好"], ""],
    [["以後群發都直接發", "以後不要群發"], ""], [["以後不要群發", "以後群發都直接發"], "every"], [["打開自動執行", "以後退款都先問我"], KINDS.filter((x) => x !== "back").join(" ")], [["以後退款都先問我", "打開自動執行"], KINDS.join(" ")], [["以後發文都直接發", "打開自動執行", "關掉自動執行"], "post"],
  ];
  for (const [list, want] of table) { clean(); list.forEach(say); assert.equal(freeKinds(), want, list.join(" → ")); }
  // 「以後不要群發」之後又說「都直接發」：前面那條自己關掉，清單上不會兩條打架
  clean(); say("以後不要群發"); say("以後群發都直接發");
  assert.deepEqual(skills().map((k) => [k.name, k.on]), [["群發：直接發", true], ["不要群發", false]]);
  // 打開自動執行也不會把「不要發給小安」蓋掉
  clean(); say("以後不要發給小安"); K.setAuto(true);
  assert.deepEqual([asks("傳訊息給小安說新品到了"), asks("傳訊息給阿哲說新品到了")], [true, false]);
});

test("叫停：停到對的那一件；按復原全部回到原樣，一站都不差", () => {
  const demo = () => { K.resetDesk(); K.seedDesk(NOW); K.setPlaying(false); }, stateOf = (t) => `${t.title}｜${t.state}｜${t.steps.map((x) => `${x.module}:${x.state}`).join()}`;
  const table = [["取消群發", /新品群發/], ["小安那件先停一下", /小安/], ["取消小安那件", /小安/], ["匯款那件先不要", /今天的匯款/], ["湊單滿了的那件不用了", /湊單滿了/], ["海巡那個先停", /海巡/], ["叫貨先停", /叫貨/]];
  for (const [t, which] of table) {
    demo();
    const before = K.desk.get(), was = before.tasks.map(stateOf), rec = before.recurring.map((r) => r.on).join(), got = say(t), now = K.desk.get();
    const moved = now.tasks.filter((x) => !was.includes(stateOf(x)));
    assert.deepEqual([moved.length, got.task], [1, null], t);
    assert.match(moved[0].title, which, t);
    assert.match(moved[0].state, /不用|取消/.test(t) ? /cancelled/ : /paused/, t);
    takeBack(got);
    assert.deepEqual([K.desk.get().tasks.map(stateOf), K.desk.get().recurring.map((r) => r.on).join()], [was, rec], `${t}：復原`);
  }
  demo();
  const got = say("全部停下來"), open = K.desk.get().tasks.filter((t) => !["done", "cancelled", "paused"].includes(t.state));
  assert.deepEqual([open.length, K.desk.get().recurring.filter((r) => r.on).length], [0, 0]);
  takeBack(got);
  assert.ok(K.desk.get().tasks.filter((t) => ["running", "waiting"].includes(t.state)).length > 3);
  // 沒有這種事在做：老實說，不會多出一件事；「小安的訂單取消」是要去取消訂單，不是叫停
  demo(); assert.deepEqual([say("端午那件取消").missed.length, say("小安的訂單取消").task?.title], [1, "小安的訂單取消"]);
});

test("以後誰來做：文案給 Claude、客服給別人，馬上換；復原換回來；只講這一篇的、有條件的不換", () => {
  const was = botOf("copy").id, got = say("以後文案都給 Claude 寫");
  assert.deepEqual([aiOf("copy").name, got.task, skills().length], ["Claude", null, 0]);
  takeBack(got);
  assert.equal(botOf("copy").id, was);
  assert.equal(takeDuty("ChatGPT 負責做圖").moves[0].module, "poster");
  for (const t of ["這篇叫 Claude 寫", "以後新品的文案才給 Claude", "不要給 Claude 寫文案", "文案可以給 Claude 寫嗎"]) assert.equal(takeDuty(t).moves.length, 0, t);
  // 換人和要做的事一起說：各做各的
  const both = say("以後文案都給 Claude 寫，把新品發到 IG");
  assert.deepEqual([aiOf("copy").name, both.task.title], ["Claude", "把新品發到 IG"]);
});

test("交代完直接開始：關掉之後要先看方案；說了「以後都…」的那一句不用；要用的功能關著的不會自己開始", () => {
  assert.equal(say("把新品發到 IG").alone, true);
  K.setSettings({ go: false });
  assert.equal(say("把新品發到 FB").alone, false);
  assert.equal(say("以後發文都直接發，把新品發到 IG").alone, true);
  K.setSettings({ go: true }); K.toggleModule("post");
  assert.equal(say("把新品發到 Threads").alone, false);
  assert.equal(say("嗯嗯那個東西你看著辦一下").alone, false, "聽不出要交給誰");
});

test("存壞的、以前存的規矩：讀得進來，不會因此少問", () => {
  const old = [{ id: "a", name: "發文：直接發", when: "發文", then: "直接發", scope: ["post"], effect: "auto", raw: "以後發文都直接發", on: true, at: NOW - DAY, uses: 2 },
    { id: "b", name: "全部同意，只有不能反悔的才問", when: "每次", then: "不用問我", scope: [], effect: "auto", kinds: "all", raw: "以後全部同意，只有付款、群發這類不能反悔的才問我", on: true, at: NOW - 2 * DAY, uses: 1 }];
  K.desk.set({ skills: old });
  assert.deepEqual([free("post"), free("quote"), free("buy"), free("every"), free("back")], [true, true, false, false, false]);
  assert.doesNotThrow(() => { for (const k of [null, {}, { id: "x" }, { id: "y", effect: "auto" }, { id: "z", effect: "ask", scope: "post", kinds: 3 }]) { D.kindStateOf([k, ...old].filter(Boolean).map((x) => ({ scope: [], ...x, ...(Array.isArray(x.scope) ? {} : { scope: [] }), ...(Array.isArray(x.kinds) || x.kinds === "all" ? {} : { kinds: undefined }) })), "post"); } });
  K.tick(HOUR);
});
