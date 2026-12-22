// 調度員：認得「以後都…」、把一句話分配給模組、分輕重緩急、自動排程
import { test } from "node:test";
import assert from "node:assert/strict";
import { NOW, HOUR, DAY } from "./helpers.mjs";
import * as D from "../js/data/dispatch.js";

const MIN = 60e3;
const ON = Object.fromEntries(D.MODULES.map((m) => [m.id, true]));
const at = (h, m = 0, day = 0) => { const d = new Date(NOW + day * DAY); d.setHours(h, m, 0, 0); return d.getTime(); };
const skill = (text, extra = {}) => ({ id: "k_" + text.slice(0, 6), ...D.detectSkill(text), at: NOW, on: true, ...extra });
const plan = (text, skills = [], opts = {}) => D.planTask(text, { skills, modulesOn: ON, now: NOW, ...opts });

test("模組：每個都有名字、代號、說明；不能反悔的動作一定標出來", () => {
  assert.ok(D.MODULES.length >= 15);
  const ids = new Set();
  for (const m of D.MODULES) {
    assert.ok(m.id && m.name && m.mono && m.desc && m.does && m.done && m.minutes > 0 && D.LANES[m.lane], m.id);
    assert.ok(!ids.has(m.id)); ids.add(m.id);
    assert.equal([...m.mono].length, 1, `${m.name} 的代號是一個字`);
  }
  assert.equal(D.getModule("pool").gate.hard, true, "向廠商下單、付款");
  assert.equal(D.getModule("blast").gate.hard, true, "群發");
  assert.equal(D.getModule("post").gate.hard, false, "發文可以用技能改成不用問");
  assert.ok(D.getModule("post").out && D.getModule("blast").out && D.getModule("ship").out);
});

test("「以後都…」會被認成技能；一般交代的事不會", () => {
  const yes = ["以後發文前都先給我看", "以後新品都先給我看過再發", "每次到貨都要先拍照", "不要再半夜通知我", "以後每天早上九點都先對帳", "記住客人問價格一律報含運",
    "往後報價一律用 VIP 價算", "只要有客訴就先通知我", "從現在起群發都改晚上八點", "全部同意不要再問我"];
  const no = ["幫我把這週新品發到 FB 和 IG", "之後幫我查一下訂單", "查小安那張單到哪了", "今天晚上八點前把宣傳圖做好", "好", ""];
  for (const t of yes) assert.ok(D.detectSkill(t), `應該是技能：${t}`);
  for (const t of no) assert.equal(D.detectSkill(t), null, `不應該是技能：${t}`);
});

test("技能會分出：什麼時候、怎麼做、影響哪些模組、是哪一種", () => {
  const k = D.detectSkill("以後新品的宣傳圖都先給我看過再發");
  assert.equal(k.effect, "ask");
  assert.ok(k.scope.includes("poster") || k.scope.includes("post"));
  assert.ok(k.name.length <= 22 && k.then.length > 0 && k.raw.startsWith("以後"));
  assert.equal(D.detectSkill("以後報價不用再問我，直接回").effect, "auto");
  assert.equal(D.detectSkill("不要再半夜通知我").effect, "mute");
  const t = D.detectSkill("以後群發一律晚上八點十分");
  assert.equal(t.effect, "time");
  assert.deepEqual([t.clock.h, t.clock.m], [20, 10]);
  for (const e of ["ask", "auto", "time", "mute", "prefer", "note"]) assert.ok(D.EFFECTS[e], e);
});

test("分配：照這句話提到的事找模組，照順序排", () => {
  assert.deepEqual(plan("查小安那張訂單到哪了然後回覆客人").modules.slice().sort(), ["cs", "order"].sort());
  const p = plan("把這週新品的宣傳圖發到 FB 和 IG");
  assert.deepEqual(p.modules, ["copy", "poster", "post"], "發文前要先有文案和圖");
  assert.equal(p.steps[2].text, "發到 FB、IG");
  assert.equal(p.kind, "given");
  assert.ok(p.why.some((w) => /幫你補上/.test(w)), "會說明為什麼多了一站");
  assert.ok(p.minutes === p.steps.reduce((n, s) => n + s.minutes, 0));
  assert.ok(p.title.length <= 24 && !/^幫我/.test(plan("幫我對一下今天的匯款").title));
});

test("看不懂的話不會亂派：先記下來，讓你改派", () => {
  const p = plan("嗯嗯那個東西你知道的");
  assert.deepEqual(p.modules, ["archive"]);
  assert.match(p.why[0], /沒看到我認得的關鍵字/);
});

test("不能反悔的事一定先問；可以商量的才照技能", () => {
  const all = skill("全部同意不要再問我");
  assert.equal(all.effect, "auto");
  const p = plan("寫好文案發到 IG，再群發給客人", [all]);
  const post = p.steps.find((s) => s.module === "post"), blast = p.steps.find((s) => s.module === "blast");
  assert.equal(post.gate, undefined, "發文：照技能不用問");
  assert.equal(blast.gate.hard, true, "群發：不能反悔，技能也關不掉");
  assert.ok(p.why.some((w) => /不能反悔，做之前一定先問你/.test(w)));
  const pay = plan("湊單滿了，向廠商叫貨", [all]);
  assert.equal(pay.steps.find((s) => s.module === "pool").gate.hard, true);
  assert.equal(plan("把舊的宣傳圖刪掉", [all]).steps.find((s) => s.module === "archive").gate.hard, true);
  assert.equal(plan("把舊的宣傳圖歸檔", [all]).steps.find((s) => s.module === "archive").gate, undefined);
});

test("技能互相衝突：指定模組的蓋過全部的，後說的蓋過先說的", () => {
  const all = skill("全部同意不要再問我", { at: NOW - DAY });
  const ask = skill("以後宣傳圖都先給我看過再發", { at: NOW });
  assert.ok(ask.scope.length > 0);
  const p = plan("把這週新品的宣傳圖發到 IG", [all, ask]);
  const gated = p.steps.filter((s) => s.gate);
  assert.ok(gated.length >= 1 && gated.every((s) => s.gate.skill === ask.id), "被這條技能加上「先問我」");
  assert.ok(p.applied.includes(ask.id));
  assert.ok(p.why.some((w) => w.includes(ask.name)));
  const off = plan("把這週新品的宣傳圖發到 IG", [all, { ...ask, on: false }]);
  assert.equal(off.steps.filter((s) => s.gate).length, 0, "關掉的技能不算");
});

test("輕重緩急：急不急看時間和語氣，重不重要看跟錢、訂單、客人有沒有關係", () => {
  const lv = (t) => D.triage(t, { now: NOW }).level;
  assert.equal(lv("客人在催了，馬上查那張訂單"), "P1");
  assert.equal(lv("對一下這個月的匯款"), "P2");
  assert.equal(lv("今天晚上八點前把宣傳圖做好"), "P3");
  assert.equal(lv("有空整理一下舊的宣傳圖"), "P4");
  const t = D.triage("客人在催了，馬上查那張訂單", { now: NOW });
  assert.ok(t.urgent && t.important && t.due - NOW <= 2 * HOUR);
  assert.match(t.reason, /你說要快.*急又重要/);
  assert.equal(D.triage("今天晚上八點前把宣傳圖做好", { now: NOW }).due, at(20));
  assert.equal(D.triage("明天早上九點前對帳", { now: NOW }).due, at(9, 0, 1));
  for (const q of ["q1", "q2", "q3", "q4"]) assert.ok(D.QUADRANTS[q].name && D.QUADRANTS[q].hint);
});

test("指定時間、固定排程", () => {
  const p = plan("明天早上九點把新品的宣傳圖發到 IG");
  assert.equal(p.kind, "scheduled");
  assert.equal(p.startAt, at(9, 0, 1));
  assert.equal(p.steps.find((s) => s.module === "post").notBefore, at(9, 0, 1), "只有對外發送那一站等到那個時間");
  assert.equal(p.steps[0].notBefore, undefined, "前面的先準備好");
  const r = plan("每天早上9:15更新匯率報表");
  assert.equal(r.kind, "scheduled");
  assert.match(r.recur.text, /每天.*09:15/);
  assert.equal(D.nextRun(r.recur, NOW), at(9, 15, 1), "今天的已經過了，下一次是明天");
  assert.equal(D.nextRun(r.recur, at(8)), at(9, 15));
  const w = D.parseRecur("每週二、五中午12:00做宣傳");
  assert.ok(w && /二/.test(w.text) && /五/.test(w.text));
  const nx = D.nextRun(w, NOW);                                  // 現在是週二 14:00 → 下一次是週五 12:00
  assert.equal(new Date(nx).getDay(), 5);
  assert.equal(new Date(nx).getHours(), 12);
  assert.equal(D.parseRecur("明天早上九點發文"), null);
});

test("自動排程：急的先做、同一個模組一次只做一件、對外發送只排在白天", () => {
  const mk = (id, text, extra = {}) => { const p = plan(text); return { id, title: p.title, at: NOW, due: p.due, priority: p.priority, steps: p.steps, state: "queued", ...extra }; };
  const slow = mk("a", "有空整理一下舊的宣傳圖文案");
  const fast = mk("b", "客人在催了，馬上寫一份道歉文案");
  const s = D.schedule([slow, fast], { now: NOW, windows: { out: [9, 22] }, modulesOn: ON });
  const copyA = s.slots.find((x) => x.taskId === "a" && x.module === "copy"), copyB = s.slots.find((x) => x.taskId === "b" && x.module === "copy");
  assert.ok(copyB.start < copyA.start, "急又重要的先做");
  assert.ok(copyA.start >= copyB.end, "同一個模組不會同時做兩件");
  assert.equal(s.eta.b, Math.max(...s.slots.filter((x) => x.taskId === "b").map((x) => x.end)));

  const night = at(23, 30);
  const post = D.planTask("把新品文案發到 IG", { skills: [], modulesOn: ON, now: night });
  const sn = D.schedule([{ id: "n", at: night, due: post.due, priority: post.priority, steps: post.steps, state: "queued" }], { now: night, windows: { out: [9, 22] }, modulesOn: ON });
  const slot = sn.slots.find((x) => x.module === "post");
  assert.equal(slot.start, at(9, 0, 1), "半夜不對外發送，排到早上 9 點");
  assert.equal(slot.needsYou, true);
});

test("排程會提醒：來不及的、卡住的、模組關掉的", () => {
  const p = plan("客人在催了，馬上查訂單回覆客人");
  const late = { id: "x", at: NOW, due: NOW + 5 * MIN, priority: p.priority, steps: p.steps, state: "queued" };
  const w1 = D.schedule([late], { now: NOW, modulesOn: ON }).warnings;
  assert.equal(w1[0].kind, "late");
  assert.match(w1[0].text, /會來不及/);
  const stuck = { ...late, due: NOW + DAY, steps: p.steps.map((s, i) => (i === 0 ? { ...s, state: "stuck", why: "找不到這張單" } : s)) };
  assert.match(D.schedule([stuck], { now: NOW, modulesOn: ON }).warnings[0].text, /卡在.*找不到這張單/);
  const off = D.schedule([{ ...late, due: NOW + DAY }], { now: NOW, modulesOn: { ...ON, [p.steps[0].module]: false } }).warnings;
  assert.match(off[0].text, /關著/);
  assert.equal(D.schedule([{ ...late, state: "done" }, { ...late, id: "y", state: "paused" }], { now: NOW, modulesOn: ON }).slots.length, 0, "做完和暫停的不排");
});

test("任務的狀態與一句話說明", () => {
  const p = plan("把新品文案發到 IG");
  const t = { id: "t1", title: p.title, kind: "given", priority: p.priority, due: p.due, steps: p.steps, state: "queued" };
  assert.equal(D.taskState(t), "queued");
  const run = { ...t, steps: t.steps.map((s, i) => (i === 0 ? { ...s, state: "run", start: NOW, end: NOW + 10 * MIN } : s)) };
  assert.equal(D.taskState(run), "running");
  assert.match(D.nowTextOf(run, NOW), /「文案」正在/);
  const wait = { ...t, steps: t.steps.map((s, i) => (i === 0 ? { ...s, state: "done" } : { ...s, state: "wait" })) };
  assert.equal(D.taskState(wait), "waiting");
  assert.match(D.nowTextOf(wait, NOW), /^等你同意/);
  const v = D.taskView(wait, { now: NOW });
  assert.deepEqual([v.done, v.total, v.state, v.level], [1, 2, "waiting", p.priority.level]);
  assert.ok(v.steps.every((s) => s.mono && s.name) && v.steps[1].gate === true && v.steps[1].when === "等你");
  const ready = { ...t, steps: t.steps.map((s, i) => (i === 0 ? { ...s, state: "done" } : { ...s, approved: true })) };
  assert.match(D.nowTextOf(ready, at(23, 30), { window: [9, 22], modulesOn: ON }), /安靜時段不對外發送/);
  assert.match(D.nowTextOf(ready, NOW, { window: [9, 22], modulesOn: { ...ON, post: false } }), /關著/);
  assert.equal(D.taskState({ ...t, steps: t.steps.map((s) => ({ ...s, state: "done" })) }), "done");
  assert.equal(D.taskState({ ...t, state: "paused" }), "paused");
});

test("「先給我看過再發」只停在發出去的那一站，不會每一站都問", () => {
  const k = skill("以後新品都先給我看過再發");
  assert.equal(k.effect, "ask");
  assert.equal(k.when, "新品");
  assert.equal(D.askStop(k), "out");
  const p = plan("把這週新品寫文案、做宣傳圖，發到 FB 和 IG", [k]);
  assert.deepEqual(p.modules, ["copy", "poster", "post"]);
  assert.deepEqual(p.steps.map((s) => !!s.gate), [false, false, true], "文案、宣傳圖先做好，發文之前才問");
  assert.equal(p.steps[2].gate.skill, k.id);
  assert.ok(p.applied.includes(k.id));
  // 沒有要發出去的事：沒有東西要攔，不會多一道同意
  assert.equal(plan("幫這週新品寫文案", [k]).steps.filter((s) => s.gate).length, 0);
  // 點名模組、又沒說「再發」的：停在那個模組動手之前
  const o = skill("以後改訂單都要先問我");
  assert.equal(D.askStop(o), "step");
  const q = plan("幫小安改訂單然後回覆客人", [o]);
  assert.equal(q.steps.find((s) => s.module === "order").gate.skill, o.id);
  assert.equal(q.steps.find((s) => s.module === "cs").gate, undefined);
  assert.match(D.effectHint(k), /要發出去之前/);
  assert.match(D.effectHint(o), /動手之前/);
});

test("技能有講是哪一種事（新品…）就只管那一種；講得細的蓋過講得粗的", () => {
  const fresh = skill("以後新品都先給我看過再發", { at: NOW - DAY });
  assert.ok(D.skillFits(fresh, "把這週新品發到 IG") && !D.skillFits(fresh, "把結單倒數圖發到 IG"));
  assert.ok(D.skillFits(skill("以後發文前都先給我看"), "隨便一件事"), "沒講是哪一種事的，每次都算");
  const auto = skill("以後發文都直接發，不用問我", { at: NOW });
  assert.equal(auto.effect, "auto");
  // 平常直接發；新品還是先給你看（雖然「直接發」比較晚說，但「新品」講得比較細）
  const other = plan("把結單倒數圖發到 IG", [fresh, auto]);
  assert.equal(other.steps.find((s) => s.module === "post").gate, undefined);
  assert.ok(!other.applied.includes(fresh.id), "不是新品的事，不會說套用了新品那條");
  const news = plan("把這週新品做成貼文發到 IG", [fresh, auto]);
  assert.equal(news.steps.find((s) => s.module === "post").gate.skill, fresh.id);
  // 設定頁看到的跟調度員做的一樣
  const st = D.askStateOf([fresh, auto], "post");
  assert.equal(st.auto, true);
  assert.equal(st.skill.id, auto.id);
  assert.deepEqual(st.except.map((x) => [x.skill.id, x.auto, x.label]), [[fresh.id, false, "新品"]]);
  assert.equal(D.askStateOf([], "post").auto, false, "發文預設先問");
  assert.equal(D.askStateOf([fresh], "post").except.length, 0, "本來就先問，新品不算例外");
  // 模組頁只列真的管得到它的技能
  assert.equal(D.skillTouches(fresh, "post"), "out");
  assert.equal(D.skillTouches(fresh, "copy"), null);
  assert.equal(D.skillTouches(auto, "post"), "scoped");
  assert.equal(D.skillTouches(skill("不要再半夜通知我"), "copy"), "all");
});

test("「全部同意，只有…才問」後面那串是例外，不是這條技能管的模組", () => {
  const all = skill("全部同意不要再問我，只有付款、下單、群發、刪檔、把廠商原檔外傳這類不能反悔的才問", { at: NOW - DAY });
  assert.equal(all.effect, "auto");
  assert.deepEqual(all.scope, [], "沒有點名模組：全部都算");
  const pic = skill("以後宣傳圖都先給我看過再發", { at: NOW });
  // 平常發文直接做；有宣傳圖的，發出去之前還是先給你看；群發不能反悔，一定問
  assert.equal(plan("把新品文案發到 IG", [all, pic]).steps.find((s) => s.module === "post").gate, undefined);
  const withPic = plan("把這週新品的宣傳圖發到 FB 和 IG", [all, pic]);
  assert.deepEqual(withPic.steps.map((s) => [s.module, s.gate?.skill || null]), [["copy", null], ["poster", null], ["post", pic.id]]);
  assert.equal(plan("晚上群發這週新品給客人", [all, pic]).steps.find((s) => s.module === "blast").gate.hard, true);
  const st = D.askStateOf([all, pic], "post");
  assert.equal(st.auto, true);
  assert.deepEqual(st.except.map((x) => [x.skill.id, x.label]), [[pic.id, "有宣傳圖的"]]);
  assert.equal(D.skillTouches(pic, "post"), "via");
  assert.equal(D.skillTouches(pic, "poster"), "scoped");
  assert.equal(D.skillTouches(pic, "blast"), null, "群發本來就一定問，技能改不了它");
  assert.equal(D.askStateOf([all, pic], "quote").auto, true);
  assert.equal(D.askStateOf([all, pic], "quote").except.length, 0, "宣傳圖那條管不到報價");
  assert.equal(D.skillTouches(pic, "quote"), null);
  assert.equal(plan("做一張宣傳圖，然後報價給小安", [all, pic]).steps.find((s) => s.module === "quote").gate, undefined);
});
