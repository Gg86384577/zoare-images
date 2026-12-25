// 調度員：認得「以後都…」、把一句話分配給模組、分輕重緩急、自動排程
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
  for (const s of ["對一下今天的帳", "幫我把帳對好", "對昨天的帳", "這個月的帳整理一下", "對帳"]) assert.deepEqual(D.matchModules(s), ["recon"], s);
  for (const s of ["查帳號", "對他的帳號有疑問"]) assert.ok(!D.matchModules(s).includes("recon"), s);
  assert.ok(p.title.length <= 30 && !/^幫我/.test(plan("幫我對一下今天的匯款").title));
});

test("看不懂的話不會亂派：先記下來，讓你改派", () => {
  const p = plan("嗯嗯那個東西你知道的");
  assert.deepEqual(p.modules, ["archive"]);
  assert.match(p.why[0], /沒看到我認得的關鍵字/);
});

test("不能反悔的事平常都先問；你說過「全部同意」就真的不問，說「不能反悔的才問」就只留那幾種", () => {
  const jobs = [["寫好文案發到 IG，再群發給客人", "blast"], ["湊單滿了，向廠商叫貨", "pool"], ["把舊的宣傳圖刪掉", "archive"]];
  for (const [t, mod] of jobs) {
    const p = plan(t);
    assert.equal(p.steps.find((s) => s.module === mod).gate.hard, true, `什麼都沒說過：${t} 會停下來`);
    assert.ok(D.reasonsOf(p).some((w) => /不能反悔，做之前會先問你/.test(w)), t);
  }
  // 全部同意：一站都不停，而且記著是哪一條技能放行的、放行了什麼（做完會寫進「自動做了什麼」）
  const all = skill("全部同意不要再問我");
  assert.equal(all.effect, "auto");
  for (const [t, mod] of jobs) {
    const p = plan(t, [all]), s = p.steps.find((x) => x.module === mod);
    assert.ok(p.steps.every((x) => !x.gate), `${t} 不停下來`);
    assert.deepEqual([s.freed.hard, s.freed.by, s.note], [true, all.id, D.AUTO_NOTE], t);
    assert.ok(D.reasonsOf(p).some((w) => w === `「${s.freed.text}」你說過不用問，直接做`), t);
    assert.ok(!p.why.some((w) => /先問你|不用問/.test(w)), "會不會先問看的時候才算：規矩會變，不存在方案裡");
  }
  // 講明「不能反悔的才問」：發文直接做，群發照樣停
  const p = plan(jobs[0][0], [skill("全部同意不要再問我，只有不能反悔的才問")]);
  assert.equal(p.steps.find((s) => s.module === "post").gate, undefined);
  assert.equal(p.steps.find((s) => s.module === "blast").gate.hard, true);
  assert.equal(plan("把舊的宣傳圖歸檔").steps.find((s) => s.module === "archive").gate, undefined, "歸檔本來就不用問");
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

test("固定的時間：每月幾號、好幾個日子、月底、隔週，中間有空格或寫國字都一樣", () => {
  const now = new Date("2026-12-23T06:00:00").getTime(), day = (r, t = now) => { const d = new Date(D.nextRun(r, t)); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`; };
  for (const [say, text, next] of [
    ["每月 5 號早上 10 點給我上個月的報表", "每月 5 號 10:00", "1/5 10"], ["每月5號早上10點給我報表", "每月 5 號 10:00", "1/5 10"], ["每月五號早上十點給我報表", "每月 5 號 10:00", "1/5 10"],
    ["每個月的 5 號給我報表", "每月 5 號 09:00", "1/5 9"], ["每一個月 15 日對帳", "每月 15 號 09:00", "1/15 9"], ["每月二十號對帳", "每月 20 號 09:00", "1/20 9"],
    ["每個月1號和15號給我報表", "每月 1 號、15 號 09:00", "1/1 9"], ["每月 5、20 號早上 10 點對帳", "每月 5 號、20 號 10:00", "1/5 10"], ["每月 5 號和月底對帳", "每月 5 號、最後一天 09:00", "12/31 9"],
    ["每月底給我報表", "每月最後一天 09:00", "12/31 9"], ["每個月最後一天下午 3 點對帳", "每月最後一天 15:00", "12/31 15"], ["每月初給我報表", "每月 1 號 09:00", "1/1 9"], ["每個月給我報表", "每月 1 號 09:00", "1/1 9"],
    ["每一天早上九點海巡", "每天 09:00", "12/23 9"], ["隔週五下午兩點對帳", "隔週五 14:00", "12/25 14"], ["每兩週的週三早上十點對帳", "隔週三 10:00", "12/23 10"],
  ]) { const r = D.parseRecur(say, now); assert.deepEqual([r?.text, r && day(r)], [text, next], say); }
  // 沒有 31 號的月份，算最後一天；隔週真的是兩週一次
  const seq = (r, n = 4) => { let t = now; return Array.from({ length: n }, () => { t = D.nextRun(r, t); const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; }); };
  assert.deepEqual(seq(D.parseRecur("每月底對帳", now)), ["12/31", "1/31", "2/28", "3/31"]);
  assert.deepEqual(seq(D.parseRecur("每月 31 號對帳", now)), ["12/31", "1/31", "2/28", "3/31"]);
  assert.deepEqual(seq(D.parseRecur("隔週五對帳", now)), ["12/25", "1/8", "1/22", "2/5"]);
  // 同一件事換一種說法，還是同一條
  assert.equal(D.recurJob("每月 5 號早上 10 點對帳"), D.recurJob("每個月的五號早上十點對帳"));
  assert.ok(D.sameRule(D.parseRecur("每月5號對帳"), D.parseRecur("每個月的 5 號對帳")));
  assert.ok(!D.sameRule(D.parseRecur("每週五對帳", now), D.parseRecur("隔週五對帳", now)));
});

test("還不會自動重複的（每 3 天、每季）：老實說只先做一次", () => {
  for (const [say, w] of [["每 3 天海巡一次", "每 3 天"], ["每季給我報表", "每季"], ["每三個月整理一次檔案", "每三個月"]]) {
    assert.equal(D.oddCycle(say), w, say);
    const p = D.planTask(say, { now: NOW });
    assert.equal(p.recur, undefined, say); assert.equal(p.once, w, say);
    assert.ok(p.why.some((x) => x.includes(`「${w}」`) && x.includes("先做一次")), say);
  }
  for (const say of ["每天早上九點對帳", "每週五對帳", "每月 5 號對帳", "隔週一對帳", "每個客人都要回", "每件商品都寫出貨國"]) assert.equal(D.oddCycle(say), "", say);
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

/* ---------- 讀老闆的一句話：時間、急不急、是規則還是要做的事 ---------- */

test("「快一點、短一點」的「一點」是一些，不是一點鐘；點數也不是時間", () => {
  for (const t of ["幫我快一點回覆客人", "報價算便宜一點給小安", "晚一點再把新品發到 IG", "晚一點開始群發", "快一點到貨", "送小安100點購物金", "給小安 10 點積分", "這篇有兩點要改", "以下三點請注意"])
    assert.equal(D.parseClock(t), null, `不是在講幾點：${t}`);
  // 真的在講時間的，照樣讀得出來
  const hm = (t) => { const c = D.parseClock(t); return c && [c.h, c.m]; };
  assert.deepEqual(hm("下午一點發文"), [13, 0]);
  assert.deepEqual(hm("最晚一點前給我"), [13, 0]);
  assert.deepEqual(hm("快一點半了"), [13, 30]);
  assert.deepEqual(hm("一點到三點顧店"), [13, 0]);
  assert.deepEqual(hm("訂單一點開始出貨"), [13, 0]);
  assert.deepEqual(hm("寫簡單一點，三點前給我"), [15, 0], "前面那個「一點」跳過，後面真的時間照讀");
  // 數字中間有空格（手機打字、用講的常常這樣）：分鐘不會被漏掉
  for (const t of ["今天中午 11 點 10 分前寫三篇文案", "中午 11 點10 分前寫三篇文案", "中午11點10分前寫三篇文案"]) assert.deepEqual(hm(t), [11, 10], t);
  assert.deepEqual(hm("早上 九 點 三十 分發文"), [9, 30]);
  assert.deepEqual(hm("下午 3 點 2 箱要寄"), [15, 0], "後面是兩箱，不是兩分");
  assert.deepEqual(hm("早上 9 點 10 分鐘內回覆"), [9, 0], "十分鐘內不是九點十分");
  // 「快一點」是在催：現在就做，算急
  const p = plan("幫我快一點回覆客人");
  assert.equal(p.kind, "given");
  assert.equal(p.startAt, undefined);
  assert.ok(p.steps.every((s) => !s.notBefore), "沒有任何一站被排到一點鐘");
  assert.equal(p.priority.urgent, true);
  assert.match(p.priority.reason, /你說要快/);
  for (const t of ["快點把文案寫好", "趕一下這張宣傳圖"]) assert.equal(D.triage(t, { now: NOW }).urgent, true, t);
  assert.equal(plan("晚一點再把新品發到 IG").startAt, NOW + 30 * MIN, "不會被排到下午一點：晚一點＝大約半小時後再開始");
  // 「寫短一點」是做法，不是固定時間；之後的急件不會被它拖到一點鐘
  const k = skill("以後文案都寫短一點");
  assert.ok(["prefer", "note"].includes(k.effect), k.effect);
  assert.equal(k.clock, undefined);
  const hot = plan("客人在催了，馬上寫一份道歉文案", [k]);
  assert.equal(hot.steps[0].notBefore, undefined);
  assert.equal(hot.priority.level, "P1");
});

test("「不用先問我、不用等我確認、不用給我看」是直接做，不會存成相反的「先問我」", () => {
  const all = skill("全部同意不要再問我", { at: NOW - DAY });
  for (const [say, job, mod] of [["以後報價不用先問我", "報價給小安，30 個吊飾", "quote"], ["以後發文不用等我確認", "把結單倒數文案發到 IG", "post"],
    ["以後發文不用給我看過，直接發", "把結單倒數文案發到 IG", "post"], ["以後報價不必經過我", "報價給小安，30 個吊飾", "quote"], ["以後發文不需要我同意", "把結單倒數文案發到 IG", "post"]]) {
    const k = skill(say);
    assert.equal(k.effect, "auto", say);
    assert.deepEqual(k.scope, [mod], say);
    assert.ok(!/^先/.test(k.then) && !/不用?：|不要?：/.test(k.name), `技能的名字不會只剩「先問我」：${k.name}`);
    for (const skills of [[k], [all, k]]) {
      assert.equal(plan(job, skills).steps.find((s) => s.module === mod).gate, undefined, `${say} → 這一站不用再問`);
      assert.equal(D.askStateOf(skills, mod).auto, true, `${say} → 設定頁也是直接做`);
    }
  }
  // 「以後新品不用等我確認」只管新品，不會變成每件事都不用問
  const fresh = skill("以後新品不用等我確認");
  assert.equal(fresh.effect, "auto");
  assert.equal(fresh.when, "新品");
  assert.ok(plan("把結單倒數文案發到 IG", [fresh]).steps.find((s) => s.module === "post").gate, "不是新品的事照樣先問");
  // 真的要先問的，還是先問
  for (const say of ["以後報價都先問我", "以後發文都要等我確認", "以後發文都要我同意", "以後都先問我，除了整理檔案不用問"]) assert.equal(D.detectSkill(say).effect, "ask", say);
  // 不能反悔的事，點名說了不用問就不問；沒點名的那幾種照樣先問
  const k = skill("以後群發不用先問我");
  assert.equal(plan("把新品群發給客人", [k]).steps.find((s) => s.module === "blast").gate, undefined);
  assert.equal(plan("跟廠商叫貨", [k]).steps[0].gate.hard, true, "只說了群發，叫貨還是先問");
});

test("「直接傳、直接送」是直接做；「直接問我、直接給我看、直接傳給我」不是", () => {
  for (const say of ["以後報價算好就直接傳給客人", "以後寄件單建好就直接送", "以後文案寫好直接貼", "以後新品整理好直接上架"]) assert.equal(D.detectSkill(say).effect, "auto", say);
  for (const say of ["以後有事直接問我", "以後做好直接給我看", "以後有問題直接跟我說", "以後報價直接傳給我", "以後有客訴直接通知我", "以後有問題直接找我"])
    assert.notEqual(D.detectSkill(say).effect, "auto", `這句是要找你，不是叫調度員自己做：${say}`);
});

test("設定頁幫你填好的每一句話，調度員都聽得懂、也真的照做", () => {
  assert.ok(D.ASKS.length >= 7);
  for (const m of D.MODULES) if (m.gate) assert.ok(D.ASKS.some((g) => g.id === m.gate.kind && g.hard === m.gate.hard && g.home.includes(m.id)), `「${m.name}」會先問的事在表上`);
  for (const g of D.ASKS) {
    const auto = skill(g.auto, { id: "k_auto", at: NOW - DAY }), ask = skill(g.ask, { id: "k_ask", at: NOW });
    assert.equal(auto.effect, "auto", g.auto);
    assert.equal(ask.effect, "ask", g.ask);
    // 說「直接做」→ 真的直接做，而且只放這一種；再說「先問我」→ 又會先問（後說的蓋過先說的）
    const job = { post: "把結單倒數文案發到 IG", quote: "報價給小安，30 個吊飾", every: "把這則訊息轉給每個客人", buy: "跟廠商下單 30 個", cost: "房租這個月先付", back: "退費給小安", raw: "把廠商原檔傳給小安", erase: "把舊的宣傳圖刪掉" }[g.id];
    const asks = (skills) => plan(job, skills).steps.flatMap((s) => D.kindsOf(s)).includes(g.id);
    assert.deepEqual([asks([]), D.kindStateOf([], g.id).auto], [true, false], `${g.text}：平常先問`);
    assert.deepEqual([asks([auto]), D.kindStateOf([auto], g.id).auto], [false, true], g.auto);
    assert.deepEqual([asks([auto, ask]), D.kindStateOf([auto, ask], g.id).auto], [true, false], g.ask);
    for (const x of D.ASKS) if (x.id !== g.id) assert.equal(D.kindStateOf([auto], x.id).auto, false, `「${g.auto}」不會連「${x.text}」都放行`);
    // 開著「自動執行」，之後才說這一種要先問：只有這一種會停
    const master = { id: "auto", name: "自動執行", effect: "auto", kinds: "all", at: NOW - 2 * DAY, on: true };
    assert.equal(asks([master]), false);
    assert.equal(asks([master, ask]), true, `自動執行開著，後來說「${g.ask}」`);
    for (const x of D.ASKS) if (x.id !== g.id) assert.equal(D.kindStateOf([master, ask], x.id).auto, true, `「${g.ask}」不會連「${x.text}」都來問`);
  }
});

test("期限要跟著時間說（九點前、三天內、最晚週五）；單獨一個「前」「內」不算", () => {
  for (const t of ["今天晚上八點前把宣傳圖做好", "明天早上九點以前對帳", "明天中午之前把圖做好", "週五前給我報表", "月底前對完帳", "12/25前出貨", "25號前出貨", "三天內把報表整理好",
    "兩小時內回覆客人", "今天內把訂單整理好", "最晚週五給我報表", "報名截止了，把名單整理好"]) assert.equal(D.hasDeadline(t), true, `有講期限：${t}`);
  for (const t of ["明天早上九點把貼文內容發到 IG", "明天早上九點把之前拍的新品發到 IG", "明天早上九點把內搭褲新品發到 IG", "今天內搭褲上架", "把目前的訂單整理好", "發文前先寫好文案"])
    assert.equal(D.hasDeadline(t), false, `沒有講期限：${t}`);
  // 句子裡剛好有「內容、之前、內搭」：照樣排到明天早上九點才發（跟「明天早上九點把新品的宣傳圖發到 IG」一樣）
  for (const t of ["明天早上九點把貼文內容發到 IG", "明天早上九點把之前拍的新品發到 IG", "明天早上九點把內搭褲新品發到 IG"]) {
    const p = plan(t);
    assert.equal(p.kind, "scheduled", t);
    assert.equal(p.startAt, at(9, 0, 1), t);
    assert.equal(p.steps.find((s) => s.module === "post").notBefore, at(9, 0, 1), t);
    assert.match(D.triage(t, { now: NOW }).reason, /時間在一天內/);
  }
  // 真的是期限的：不會被當成「九點才開始做」
  const d = plan("明天早上九點前把新品文案發到 IG");
  assert.equal(d.startAt, undefined);
  assert.equal(d.due, at(9, 0, 1));
  assert.match(d.priority.reason, /期限在一天內/);
});

test("只講這一次的話不會存成技能：不要再拖了馬上出貨、對帳之後…都、這次只要…就好", () => {
  for (const t of ["不要再拖了，馬上把小安的訂單出貨", "對帳之後把沒對上的都列給我", "這次只要發到 IG 就好", "只要發到 IG 就好", "今天不要再通知我了", "這張訂單不要再改了", "別再等了，現在就出貨"])
    assert.equal(D.detectSkill(t), null, `這是一件要做的事，不是規則：${t}`);
  // 同一句真的有說「以後、一律、每次」的，還是規則
  for (const t of ["不要再半夜通知我", "以後今天進的貨都當天點完", "從現在起群發都改晚上八點", "從今天起發文都先給我看", "之後新品都先給我看過再發", "只要有客訴就先通知我", "不用再問我了，現在開始都直接做", "每次到貨都要馬上拍照"])
    assert.ok(D.detectSkill(t), `應該是技能：${t}`);
  const p = plan("不要再拖了，馬上把小安的訂單出貨");
  assert.equal(p.priority.level, "P1", "是急件");
  assert.deepEqual(p.modules, ["order", "ship"]);
  assert.deepEqual(plan("這次只要發到 IG 就好").modules, ["copy", "post"]);
});

test("時間怎麼讀：晚上十二點、每晚、今天已經過了的八點、大後天、下週一", () => {
  const due = (t, now = NOW) => D.triage(t, { now }).due;
  // 晚上／半夜十二點＝今天的 24:00（明天 0 點），不是中午
  assert.equal(due("今天晚上十二點前把報表整理好", at(10)), at(0, 0, 1));
  assert.equal(due("今晚 12 點前把報表整理好"), at(0, 0, 1));
  assert.equal(due("晚上12:00前把報表整理好"), at(0, 0, 1));
  assert.equal(due("明天中午十二點前把報表整理好"), at(12, 0, 1), "中午十二點還是中午");
  assert.equal(due("今天晚上八點半前把宣傳圖做好"), at(20, 30));
  assert.equal(due("晚上8:30前把宣傳圖做好"), at(20, 30), "8:30 前面有說晚上，就是晚上");
  // 每晚＝晚上
  assert.equal(D.parseRecur("每晚八點把新品群發給客人").at, "20:00");
  assert.equal(D.parseRecur("每晚整理訂單").at, "20:00");
  assert.equal(D.parseRecur("每天早上八點整理訂單").at, "08:00");
  assert.equal(D.parseRecur("每天晚上十二點備份").at, "00:00");
  // 今天的早上八點已經過了：「今天八點前」是晚上八點；還沒過就是早上八點
  assert.equal(due("今天八點前把宣傳圖做好"), at(20));
  assert.equal(due("今天八點前把宣傳圖做好", at(7)), at(8));
  assert.equal(due("今天早上八點前把宣傳圖做好", at(7)), at(8));
  assert.equal(plan("今天九點把新品文案發到 IG").startAt, at(21), "不會被排到明天早上九點");
  assert.equal(due("今天三點前把宣傳圖做好"), at(15), "沒說上午下午的三點本來就當下午");
  // 大後天是三天後；後天還是兩天後
  assert.equal(due("大後天對帳"), at(18, 0, 3));
  assert.equal(due("後天對帳"), at(18, 0, 2));
  // 現在是週二 12/22：下週一＝12/28、下週三＝12/30、下週日＝1/3；只說週一＝最近的週一（12/28）、只說週三＝明天
  assert.equal(due("下週一把報表整理好"), at(18, 0, 6));
  assert.equal(due("下週三把報表整理好"), at(18, 0, 8));
  assert.equal(due("下禮拜日把報表整理好"), at(18, 0, 12));
  assert.equal(due("下個星期一把報表整理好"), at(18, 0, 6));
  assert.equal(due("週一把報表整理好"), at(18, 0, 6));
  assert.equal(due("週三把報表整理好"), at(18, 0, 1));
  assert.equal(due("下週一把報表整理好", at(14, 0, 5)), at(18, 0, 6), "週日說的下週一，就是明天");
});

test("輕重緩急：「不用馬上、不急、不重要」不會被當成很急、很重要", () => {
  const tri = (t) => D.triage(t, { now: NOW });
  for (const t of ["這個不用馬上做，有空再整理舊的宣傳圖", "這個不重要，有空再整理舊的宣傳圖", "這個不急，有空再整理舊的宣傳圖", "不是很重要，有空整理一下舊的宣傳圖", "沒那麼急，整理一下舊的宣傳圖", "不用趕快，整理一下舊的宣傳圖"]) {
    const r = tri(t);
    assert.equal(r.level, "P4", t);
    assert.ok(!/你說要快|影響訂單/.test(r.reason), `${t} → ${r.reason}`);
  }
  // 沒有被否定的，照舊
  assert.equal(tri("特別重要，把合約整理好").important, true);
  assert.equal(tri("這個很急，整理一下舊的宣傳圖").level, "P3");
  assert.equal(tri("不急，但是對一下這個月的匯款").level, "P2", "不急，但跟錢有關還是重要");
});

test("一口氣說規則和要做的事：用逗號連著說也分得開，規則自己的下半句不會被切掉", () => {
  const rule = "以後報價都先給我看", job = "幫我報價給小安，她要 30 個美樂蒂吊飾";
  assert.deepEqual(D.splitSay(`${rule}。${job}`), [rule, job]);
  assert.deepEqual(D.splitSay(`${rule}，${job}`), [rule, job]);
  assert.deepEqual(D.splitSay(`${job}，${rule}`), [job, rule]);
  assert.deepEqual(D.splitSay(`${rule},${job}`), [rule, job], "半形逗號也一樣");
  // 規則自己的下半句：不拆
  for (const t of ["全部同意不要再問我，只有付款、下單、群發才問", "以後新品都先給我看，再發", "以後發文都直接發，不用問我", "以後客人問價格，都先給我看過再回", "以後報價不用再問我，直接回",
    "以後宣傳圖都先給我看，而且要附文案"]) assert.deepEqual(D.splitSay(t), [t], t);
  // 一件事的補充：不拆
  for (const t of ["對一下今天的匯款，沒對上的列給我", "客人在催了，馬上查小安那張訂單到哪了然後回覆客人", "不要再拖了，馬上把小安的訂單出貨"]) assert.deepEqual(D.splitSay(t), [t], t);
  assert.deepEqual(D.splitSay("不要再半夜通知我，馬上幫我查小安的訂單"), ["不要再半夜通知我", "馬上幫我查小安的訂單"]);
  assert.deepEqual(D.splitSay("以後報價都先給我看，\n幫我報價給小安；謝謝！"), [rule, "幫我報價給小安", "謝謝"]);
  assert.deepEqual(D.splitSay(""), []);
});

/* ---------- 不能反悔的事、技能怎麼套、時間怎麼排（第二輪檢查找到的） ---------- */

const SEED_ALL = "全部同意不要再問我，只有付款、下單、群發、刪檔、把廠商原檔外傳這類不能反悔的才問";
const gates = (p) => p.steps.map((s) => [s.module, s.gate ? (s.gate.hard ? "hard" : "ask") : null]);

test("不能反悔的事從整句話看：向廠商下單／付款、把原檔送出去、傳給所有客人，沒說過同意的都先問", () => {
  const all = skill(SEED_ALL);
  for (const skills of [[], [all]]) {
    // 向廠商下單、付款：交給拼單（做之前一定問），不是因為有「廠商」兩個字就派給找廠商
    for (const t of ["向廠商下單 30 個美樂蒂吊飾", "幫我付款給廠商，這批的貨款", "幫我匯款給廠商", "把錢匯給廠商", "跟供應商訂貨 50 個", "轉帳給廠商", "廠商那邊幫我下單"]) {
      const p = plan(t, skills);
      assert.deepEqual(gates(p), [["pool", "hard"]], t);
      assert.equal(p.steps[0].gate.text, "向廠商下單、付款", t);
      assert.ok(D.reasonsOf(p).some((w) => /不能反悔，做之前會先問你/.test(w)), t);
    }
    // 廠商的原檔、原圖要送出去：關卡在送出去的那一站
    assert.deepEqual(gates(plan("把原檔寄給小安", skills)), [["ship", "hard"]]);
    assert.deepEqual(gates(plan("把商品原檔發到社團", skills)), [["copy", null], ["post", "hard"]]);
    assert.deepEqual(gates(plan("把原始檔貼到社團", skills)), [["copy", null], ["post", "hard"]]);
    assert.equal(plan("把商品原檔發到社團", skills).steps[1].gate.text, "把廠商原檔傳出去");
    assert.equal(plan("把原圖傳給小安", skills).steps.at(-1).gate.hard, true);
    assert.equal(plan("把廠商原檔傳給客人", skills).steps.at(-1).gate.hard, true);
    // 傳給所有客人：是群發（一定問），不是客服
    for (const t of ["私訊所有客人說新品到了", "傳訊息給全部的客人", "每位客人都傳一則訊息說新年快樂", "跟每個客人說一聲新品到了"]) assert.deepEqual(gates(plan(t, skills)), [["copy", null], ["blast", "hard"]], t);
    assert.deepEqual(plan("回覆小安，然後通知所有客人新品到了", skills).modules, ["cs", "copy", "blast"], "真的要回覆某個人的，客服那一站還在");
  }
  // 真的要找廠商、問廠商的，還是派給找廠商；要下單的話後面多一站拼單（一定問）
  assert.deepEqual(plan("找廠商問條件").modules, ["vendor"]);
  assert.deepEqual(plan("幫我找貨源，比價一下").modules, ["vendor"]);
  assert.deepEqual(gates(plan("找廠商確認後叫貨：湊單滿了的那一組")), [["vendor", null], ["pool", "hard"]]);
  assert.deepEqual(gates(plan("找廠商比價然後下單")), [["vendor", null], ["pool", "hard"]]);
  // 不是這幾種事的，不會多一道關卡
  assert.deepEqual(plan("幫小安下單 3 個吊飾").modules, ["archive"], "客人的單不是向廠商下單");
  assert.deepEqual(plan("小安匯款了，幫我對帳，然後找廠商補貨").modules, ["recon", "vendor"], "客人匯款和找廠商是兩件事");
  for (const t of ["把原檔備份起來", "把原檔傳給我", "把廠商原檔整理好歸檔"]) assert.ok(plan(t).steps.every((s) => !s.gate), `沒有要送出去：${t}`);
  assert.deepEqual(plan("統計所有客人的消費").modules, ["report"]);
  assert.equal(plan("幫小安退款").steps[0].gate.hard, true, "退款照舊一定問");
});

test("「叫吉伊卡哇的貨」是叫貨，要先問過才付錢；「叫小安來拿貨」是叫一個人，不能當成叫貨", () => {
  for (const t of ["幫我叫吉伊卡哇的貨", "叫吉伊卡哇那批貨", "叫史努比的貨", "叫 mofusand 的貨", "叫吉伊卡哇的貨 20 個", "幫我叫吉伊卡哇的娃娃", "叫一下史努比的貨"]) { assert.deepEqual(D.matchModules(t), ["pool"], t); assert.deepEqual(gates(plan(t)), [["pool", "hard"]], t); }
  for (const t of ["叫小安來拿貨", "叫他們的貨", "叫阿珍點一下史努比的貨", "叫小安的貨先不要寄", "叫小安把貨寄出去", "幫我叫外送", "不要叫吉伊卡哇的貨"]) assert.ok(!D.matchModules(t).includes("pool"), t);
});

test("「先給我看過再回」點名客服：回覆之前會停下來；畫面上講的跟調度員做的一樣", () => {
  for (const [say, job] of [["以後回覆客人都先給我看過再回", "回覆小安的私訊，跟她說還要再等一週"], ["以後客訴都先給我看過再回", "小安客訴說收到瑕疵品，幫我回覆"], ["以後私訊都先給我看過再回", "回覆小安的私訊"]]) {
    const k = skill(say);
    assert.deepEqual([k.effect, k.scope, D.askStop(k)], ["ask", ["cs"], "out"], say);
    const p = plan(job, [k]);
    assert.equal(p.steps.find((s) => s.module === "cs").gate.skill, k.id, `${say} → 客服那一站會先問`);
    assert.deepEqual(p.applied, [k.id]);
    assert.equal(D.skillTouches(k, "cs"), "scoped");
    assert.equal(D.askStateOf([k], "cs").auto, false, "設定頁也說先問");
    assert.equal(D.askStateOf([k], "cs").skill.id, k.id);
    assert.match(D.effectHint(k), /要發出去之前.*沒有要發出去的，就在客服動手之前問/);
  }
  // 回覆後面還有報價要傳：兩站都會先問（回覆本身就是送到客人那邊）
  const k = skill("以後回覆客人都先給我看過再回");
  assert.deepEqual(gates(plan("回覆小安問多少錢", [k])), [["cs", "ask"], ["quote", "ask"]]);
  // 點名的模組只是在準備（做圖）、這件事沒有要發出去：直接做好放著，不會停下來問
  const pic = skill("以後宣傳圖都先給我看過再發");
  assert.equal(plan("做一張結單倒數圖", [pic]).steps[0].gate, undefined);
  assert.deepEqual(gates(plan("把這週的宣傳圖發到 IG", [pic])), [["copy", null], ["poster", null], ["post", "ask"]], "有要發出去的，還是只停在發文之前");
  // 沒點名模組的照舊：沒有要發出去的事，不會多一道同意
  assert.equal(plan("幫這週新品寫文案", [skill("以後新品都先給我看過再發")]).steps.filter((s) => s.gate).length, 0);
  assert.doesNotMatch(D.effectHint(skill("以後新品都先給我看過再發")), /動手之前問/);
});

test("「全部直接做，只有／除了 A、B 才問」：A、B 照樣先問，其他直接做；示範的那一條跟以前一樣", () => {
  const k1 = skill("全部同意不要再問我，只有發文和報價才問");
  assert.equal(k1.effect, "auto");
  assert.deepEqual(k1.scope, [], "後面那串不是這條技能管的模組");
  assert.deepEqual(k1.except, { scope: ["post", "quote"], topics: [] });
  assert.deepEqual(gates(plan("把結單倒數文案發到 IG", [k1])), [["copy", null], ["post", "ask"]]);
  assert.deepEqual(gates(plan("報價給小安，30 個吊飾", [k1])), [["quote", "ask"]]);
  assert.ok(plan("報價給小安，30 個吊飾", [k1]).why.some((w) => /例外.*「報價」還是先問你/.test(w)));
  assert.equal(D.askStateOf([k1], "post").auto, false);
  assert.equal(D.askStateOf([k1], "quote").auto, false);
  assert.equal(D.effectHint(k1), "全部直接做；只有發文、報價還是先問你");
  // 例外是哪一種事（新品）：講到新品的那件事，對外的站照樣問
  const k2 = skill("全部同意不要再問我，只有新品才問");
  assert.deepEqual(k2.except, { scope: [], topics: ["新品"] });
  assert.deepEqual(gates(plan("把這週新品文案發到 IG", [k2])), [["copy", null], ["post", "ask"]]);
  assert.deepEqual(gates(plan("把結單倒數文案發到 IG", [k2])), [["copy", null], ["post", null]]);
  const st = D.askStateOf([k2], "post");
  assert.deepEqual([st.auto, st.except.map((x) => [x.auto, x.label])], [true, [[false, "新品"]]]);
  assert.equal(D.effectHint(k2), "全部直接做；只有新品還是先問你");
  // 例外那半句有「要先問我」，整條也不會變成先問
  const k3 = skill("以後全部直接做不用問我，只有群發要先問我");
  assert.equal(k3.effect, "auto");
  assert.deepEqual(gates(plan("把結單倒數文案發到 IG", [k3])), [["copy", null], ["post", null]]);
  assert.deepEqual(gates(plan("報價給小安，30 個吊飾", [k3])), [["quote", null]]);
  assert.equal(plan("把新品群發給客人", [k3]).steps.find((s) => s.module === "blast").gate.hard, true);
  for (const say of ["以後全部直接做，只有報價要先問我", "以後全部直接做，除了報價", "以後發文都直接發，但是新品要先問我"]) assert.equal(D.detectSkill(say).effect, "auto", say);
  assert.doesNotMatch(D.detectSkill("以後全部直接做，只有回覆客人要先問我").name, /^先問我/, "名字不會只剩相反的「先問我」");
  // 點名的例外本來不用問的（寄件、回覆客人）：也幫你加上先問
  assert.equal(plan("幫小安寄件", [skill("以後都直接做，只有寄件才問")]).steps[0].gate.hard, false);
  assert.ok(plan("回覆小安", [skill("以後全部直接做，只有回覆客人要先問我")]).steps[0].gate);
  // 後半句只是多交代一句（不是例外）的，不算
  assert.equal(D.detectSkill("以後發文都直接發，但是要標預購").except, undefined);
  // 示範的那一條：不能反悔的都是例外，其他全部直接做
  const all = skill(SEED_ALL);
  assert.deepEqual([all.effect, all.scope, all.except], ["auto", [], { scope: [], topics: [], hard: true }]);
  assert.equal(D.effectHint(all), "全部直接做；只有收不回來的事（付款、下單、群發、刪檔…）還是先問你");
  assert.deepEqual(gates(plan("找廠商確認後叫貨，然後報價給小安再發到 IG", [all])), [["vendor", null], ["pool", "hard"], ["quote", null], ["copy", null], ["post", null]]);
});

test("設定頁（askStateOf）跟調度員（planTask）用同一段套技能的程式，兩條技能打架時說的也一樣", () => {
  const say = (st) => [st.auto, st.except.map((x) => [x.label, x.auto])];
  const postGate = (text, skills) => !plan(text, skills).steps.find((s) => s.module === "post").gate;       // true＝直接發
  {  // A：先說宣傳圖要先看，後說發文都直接發（一樣細，後說的算）
    const pic = skill("以後宣傳圖都先給我看過再發", { at: NOW - DAY }), auto = skill("以後發文都直接發，不用問我", { at: NOW });
    assert.equal(postGate("把這週的宣傳圖發到 IG", [pic, auto]), true);
    assert.deepEqual(say(D.askStateOf([pic, auto], "post")), [true, []], "不會再說「有宣傳圖的還是先問你」");
    // 反過來說：有宣傳圖的才問
    const pic2 = { ...pic, at: NOW + DAY };
    assert.equal(postGate("把這週的宣傳圖發到 IG", [pic2, auto]), false);
    assert.deepEqual(say(D.askStateOf([pic2, auto], "post")), [true, [["有宣傳圖的", false]]]);
  }
  {  // B：新品先說直接發，後來改口要先看
    const a1 = skill("以後新品都直接發不用問我", { at: NOW - DAY }), a2 = skill("以後新品都先給我看過再發", { at: NOW });
    assert.equal(postGate("把這週新品文案發到 IG", [a1, a2]), false);
    assert.deepEqual(say(D.askStateOf([a1, a2], "post")), [false, []], "不會再說「新品直接做」");
  }
  {  // C：全部同意 → 新品要先看 → 後來新品也直接發
    const all = skill("全部同意不要再問我", { at: NOW - 3 * DAY }), b1 = skill("以後新品都先給我看過再發", { at: NOW - DAY }), b2 = skill("以後新品都直接發不用問我", { at: NOW });
    assert.equal(postGate("把這週新品文案發到 IG", [all, b1, b2]), true);
    assert.deepEqual(say(D.askStateOf([all, b1, b2], "post")), [true, []], "不會再說「新品還是先問你」");
  }
  // 把設定頁那句照字面讀：這件事同時是好幾種（新品、有宣傳圖的），先看講得最細的那一條（有宣傳圖的新品），再看單獨講的
  const reads = (st, is) => (st.except.find((e) => e.mix && is.every((x) => e.label.includes(x))) || st.except.find((e) => !e.mix && is.includes(e.label)) || st).auto;
  // 每一種組合都對一次：設定頁說的「平常」「新品」「有宣傳圖的」，跟真的排出來的一樣
  const pool = ["全部同意不要再問我", "以後發文都直接發，不用問我", "以後發文都先給我看過再發", "以後新品都先給我看過再發", "以後新品都直接發不用問我", "以後宣傳圖都先給我看過再發", "以後報價都先給我看過再傳",
    "全部同意不要再問我，只有新品才問", "以後報價算好就直接傳給客人", "以後新品的宣傳圖都先給我看過再發", "以後發文都直接發，只有新品才問"];
  let checked = 0;
  for (let a = 0; a < pool.length; a++) for (let b = 0; b < pool.length; b++) for (let c = 0; c < pool.length; c++) {
    if (a === b || b === c || a === c) continue;
    const skills = [a, b, c].map((i, n) => skill(pool[i], { id: "k" + i, at: NOW + n * HOUR }));
    for (const [mod, plain, fresh, withPic] of [["post", "把結單倒數文案發到 IG", "把這週新品文案發到 IG", "把結單倒數的宣傳圖發到 IG"], ["quote", "報價給小安，30 個吊飾", "報價給小安，新品吊飾 30 個", null]]) {
      const st = D.askStateOf(skills, mod);
      const real = (text) => !plan(text, skills).steps.find((s) => s.module === mod).gate;
      const told = (label) => { const x = st.except.find((e) => e.label === label); return x ? x.auto : st.auto; };
      const names = [a, b, c].map((i) => pool[i]).join("｜");
      assert.equal(st.auto, real(plain), `平常的${mod}：${names}`);
      assert.equal(told("新品"), real(fresh), `新品的${mod}：${names}`);
      if (withPic) {
        assert.equal(told("有宣傳圖的"), real(withPic), `有宣傳圖的${mod}：${names}`);
        // 新品「又」有宣傳圖：設定頁那句照字面讀，也要跟真的排出來的一樣
        assert.equal(reads(st, ["新品", "有宣傳圖的"]), real("把這週新品的宣傳圖發到 IG"), `新品又有宣傳圖的${mod}：${names}｜${st.except.map((e) => e.label)}`);
      }
      for (const x of st.except) assert.ok(x.skill && (x.mix || x.auto !== st.auto), "例外一定跟平常不一樣（同時是兩種的 mix 除外），而且說得出是哪一條技能");
      checked++;
    }
  }
  assert.ok(checked > 900);
  // applySkills 回傳：用到哪些技能、為什麼、每一站是誰決定的
  const k = skill("以後發文都直接發，不用問我");
  const steps = D.stepsFor(["copy", "post"], "把文案發到 IG");
  const got = D.applySkills(steps, [k], "把文案發到 IG", { now: NOW });
  assert.deepEqual([got.applied, got.by.s2, steps[1].gate, steps[1].note], [[k.id], k.id, undefined, "照你的技能，不用問你"]);
  assert.match(got.why[0], /套用技能/);
});

test("同一刻說的兩條規則打架：看流水號，後說的算數", () => {
  const ask = skill("以後發文都先給我看過再發"), auto = skill("以後發文都直接發，不用問我");
  // 存的時候新的排前面（跟調度台一樣），時間一模一樣，只差流水號
  assert.equal(plan("把結單倒數文案發到 IG", [{ ...auto, seq: 2 }, { ...ask, seq: 1 }]).steps[1].gate, undefined, "後說直接發 → 直接發");
  assert.equal(plan("把結單倒數文案發到 IG", [{ ...ask, seq: 2 }, { ...auto, seq: 1 }]).steps[1].gate.skill, ask.id, "後說先給我看 → 先問");
  assert.equal(D.askStateOf([{ ...ask, seq: 2 }, { ...auto, seq: 1 }], "post").auto, false);
  assert.equal(D.askStateOf([{ ...auto, seq: 2 }, { ...ask, seq: 1 }], "post").auto, true);
  // 時間不一樣的，還是看時間
  assert.equal(plan("把結單倒數文案發到 IG", [{ ...ask, seq: 1, at: NOW + HOUR }, { ...auto, seq: 2, at: NOW }]).steps[1].gate.skill, ask.id);
});

test("做法和備註：有講是哪一種事就只管那一種；沒點名模組的，套在給客人看的站", () => {
  const size = skill("以後新品的文案都要加上尺寸表");
  assert.equal(size.effect, "prefer");
  assert.equal(plan("幫這週新品寫文案", [size]).steps[0].note, "加上尺寸表");
  for (const t of ["幫結單倒數寫文案", "寫一篇清倉特價的文案"]) {
    const p = plan(t, [size]);
    assert.equal(p.steps[0].note, undefined, `不是新品：${t}`);
    assert.deepEqual(p.applied, []);
  }
  const nt = skill("以後給客人看的金額一律只寫新台幣");
  assert.deepEqual([nt.effect, nt.scope], ["note", []]);
  const q = plan("報價給小安，30 個吊飾", [nt]);
  assert.equal(q.steps[0].note, "只寫新台幣");
  assert.ok(q.steps[0].gate, "備註不會動到要不要問");
  assert.deepEqual(q.applied, [nt.id]);
  assert.ok(q.why.some((w) => w.includes(nt.name)));
  assert.deepEqual(plan("回覆小安問多少錢", [nt]).steps.map((s) => s.note), ["只寫新台幣", "只寫新台幣"]);
  assert.deepEqual(plan("幫這週新品寫文案發到 IG", [nt]).steps.map((s) => s.note), ["只寫新台幣", "只寫新台幣"]);
  // 不是給客人看的站（報表、對帳、向廠商下單）不會被貼上
  for (const t of ["整理這個月的營收報表", "對一下今天的匯款", "湊單滿了，向廠商叫貨"]) {
    const p = plan(t, [nt]);
    assert.ok(p.steps.every((s) => !s.note), t);
    assert.deepEqual(p.applied, [], t);
  }
  // 模組頁列的技能跟調度員套的一樣
  for (const m of D.MODULES) {
    const got = D.applySkills(D.stepsFor([m.id], ""), [nt], "", { now: NOW });
    assert.equal(!!D.skillTouches(nt, m.id), got.applied.length === 1, `${m.name}：模組頁有沒有列，跟有沒有套用要一樣`);
  }
  assert.deepEqual(D.MODULES.filter((m) => D.skillTouches(nt, m.id)).map((m) => m.id).sort(), ["blast", "copy", "cs", "post", "poster", "quote", "ship"]);
  assert.equal(D.skillTouches(nt, "quote"), "face");
  assert.equal(D.skillTouches(nt, "report"), null);
  assert.equal(D.skillTouches(skill("不要再半夜通知我"), "copy"), "all", "不要吵我那一條照舊");
  // 有點名模組的備註照舊只管那個模組
  const fmt = skill("以後貼文都要標題自己一行、重點一行一個");
  assert.deepEqual(plan("把結單倒數的宣傳圖發到 IG", [nt, fmt]).steps.map((s) => s.note), ["標題自己一行、重點一行一個", "只寫新台幣", "標題自己一行、重點一行一個"]);
});

test("「以後晚上不要發文」是那一段時間不做，不是固定在晚上做", () => {
  const night = skill("以後晚上不要發文"), noon = skill("以後下午不要群發");
  assert.deepEqual([night.effect, night.avoid, night.clock, night.scope], ["time", { from: 18 * 60, to: 24 * 60 }, undefined, ["post"]]);
  assert.deepEqual([noon.effect, noon.avoid, noon.clock, noon.scope], ["time", { from: 12 * 60, to: 18 * 60 }, undefined, ["blast"]]);
  assert.equal(D.effectHint(night), "晚上 18:00–24:00 不做，等時段過了再做");
  assert.deepEqual([D.effectName(night), D.effectName(skill("以後群發一律晚上八點十分")), D.effectName(skill("全部同意不要再問我"))], ["這時段不做", "固定時間", "直接做"], "小標不會把「晚上不要發」叫成固定時間");
  assert.equal(D.effectHint(noon), "下午 12:00–18:00 不做，等時段過了再做");
  assert.deepEqual(D.detectSkill("以後不要在半夜寄件").avoid, { from: 0, to: 360 });
  assert.deepEqual(D.detectSkill("以後早上別群發").avoid, { from: 360, to: 720 });
  // 下午兩點交代的貼文：不會被拖到晚上八點
  const auto = skill("以後發文都直接發，不用問我");
  const p = plan("把新品文案發到 IG", [night, auto]);
  const post = p.steps.find((s) => s.module === "post");
  assert.equal(post.notBefore, undefined, "沒有被釘在晚上八點");
  assert.deepEqual(post.avoid, [[1080, 1440]]);
  assert.ok(p.applied.includes(night.id));
  const run = (now, text, skills) => {
    const q = D.planTask(text, { skills, modulesOn: ON, now });
    return D.schedule([{ id: "x", at: now, due: q.due, priority: q.priority, steps: q.steps, state: "queued" }], { now, windows: { out: [9, 22] }, modulesOn: ON }).slots;
  };
  assert.equal(run(NOW, "把新品文案發到 IG", [night, auto]).find((x) => x.module === "post").start, NOW + 10 * MIN, "下午照常發");
  assert.equal(run(at(19), "把新品文案發到 IG", [night, auto]).find((x) => x.module === "post").start, at(9, 0, 1), "晚上不發：等時段過了，再等到可以對外發送的早上");
  assert.equal(run(at(17, 55), "把新品文案發到 IG", [night, auto]).find((x) => x.module === "post").start, at(9, 0, 1), "文案寫完剛好過六點，也不發");
  assert.equal(run(NOW, "把新品群發給客人", [noon]).find((x) => x.module === "blast").start, at(18), "下午不群發：等到六點");
  assert.equal(D.earliestStart({ module: "blast", avoid: [[720, 1080]] }, at(13), [9, 22]), at(18));
  assert.equal(D.earliestStart({ module: "blast", avoid: [[720, 1080]] }, at(11), [9, 22]), at(11), "不在那一段就照常");
  // 沒點名模組的「晚上不要對外發東西」：管對外發送的站（發文、群發、寄件），不管回覆客人
  const anyOut = skill("以後晚上不要對外發東西");
  assert.deepEqual([anyOut.effect, anyOut.scope, anyOut.avoid], ["time", [], { from: 1080, to: 1440 }]);
  assert.deepEqual(plan("回覆小安然後把新品文案發到 IG", [anyOut]).steps.map((s) => [s.module, !!s.avoid]), [["cs", false], ["copy", false], ["post", true]]);
  assert.deepEqual([D.skillTouches(anyOut, "post"), D.skillTouches(anyOut, "cs")], ["out", null]);
  // 講得出幾點的否定句（十點以後不要發）不是一整段：先記成備註，絕對不會變成「固定十點做」
  const ten = D.detectSkill("以後晚上十點以後不要發文");
  assert.notEqual(ten.effect, "time");
  assert.equal(ten.clock, undefined);
  assert.equal(plan("把新品文案發到 IG", [{ id: "k10", ...ten, on: true, at: NOW }]).steps[1].notBefore, undefined);
  assert.notEqual(D.detectSkill("以後下午的訂單不要併單").effect, "time");
  // 真的固定時間、不要吵我的，照舊
  assert.equal(D.detectSkill("不要再半夜通知我").effect, "mute");
  const fixed = D.detectSkill("以後群發一律晚上八點十分");
  assert.deepEqual([fixed.effect, fixed.avoid, fixed.clock.h, fixed.clock.m], ["time", undefined, 20, 10]);
  assert.equal(D.detectSkill("從現在起群發都改晚上八點").effect, "time");
  assert.equal(D.effectHint(fixed), D.EFFECTS.time.hint);
});

test("固定時間的技能：時間剛好到的那一分鐘算今天；從這一站最早能開始的那天算起", () => {
  const k = skill("以後群發一律晚上八點十分");
  const blast = (text, now) => D.planTask(text, { skills: [k], modulesOn: ON, now }).steps.find((s) => s.module === "blast").notBefore;
  assert.equal(blast("把今天的新品群發給客人", NOW), at(20, 10));
  assert.equal(blast("把今天的新品群發給客人", at(20, 10)), at(20, 10), "剛好八點十分：就是現在，不會被推到明天");
  assert.equal(blast("把今天的新品群發給客人", at(20, 11)), at(20, 10, 1), "過了才是明天");
  assert.equal(blast("明天把新品群發給客人", NOW), at(20, 10, 1), "說明天的，是明天的八點十分");
  // 固定排程的句子自己不帶開始時間（什麼時候開由排程決定），技能的時間照樣留著
  const r = D.planTask("每天把今天的新品群發給客人", { skills: [k], modulesOn: ON, now: at(9, 0, 1) });
  assert.equal(r.startAt, undefined);
  assert.equal(r.steps.find((s) => s.module === "blast").notBefore, at(20, 10, 1));
});

test("只說哪一天、早上下午、多久以後：會對外的那一站到那時才做，前面的先準備好", () => {
  const post = (text, opts) => { const p = plan(text, [], opts); return [p.kind, p.startAt, p.steps.map((s) => s.notBefore)]; };
  assert.deepEqual(post("明天把新品文案發到 IG"), ["scheduled", at(9, 0, 1), [undefined, at(9, 0, 1)]], "只說明天：明天可以對外發送的第一個小時");
  assert.deepEqual(post("明天把新品文案發到 IG", { window: [10, 20] }), ["scheduled", at(10, 0, 1), [undefined, at(10, 0, 1)]], "照設定的發送時段");
  assert.deepEqual(post("明天下午把新品文案發到 IG"), ["scheduled", at(15, 0, 1), [undefined, at(15, 0, 1)]]);
  assert.deepEqual(post("後天早上再把新品文案發到 IG"), ["scheduled", at(9, 0, 2), [undefined, at(9, 0, 2)]]);
  assert.deepEqual(post("週五把新品文案發到 IG"), ["scheduled", at(9, 0, 3), [undefined, at(9, 0, 3)]]);
  assert.deepEqual(post("下週一把新品文案發到 IG"), ["scheduled", at(9, 0, 6), [undefined, at(9, 0, 6)]]);
  assert.deepEqual(post("今天晚上把新品文案發到 IG"), ["scheduled", at(20), [undefined, at(20)]]);
  assert.deepEqual(post("早上把新品文案發到 IG"), ["scheduled", at(9, 0, 1), [undefined, at(9, 0, 1)]], "下午兩點說的早上，是明天早上");
  // 今天、或那一段已經到了：現在就可以做
  for (const t of ["今天把新品文案發到 IG", "把新品文案發到 IG"]) assert.deepEqual(post(t), ["given", undefined, [undefined, undefined]], t);
  assert.equal(plan("下午把新品文案發到 IG", [], { now: at(16) }).startAt, undefined, "已經是下午了");
  // 期限的說法不是開始時間（第一輪修的，不能壞）
  assert.equal(plan("明天中午前把這週新品的宣傳圖發到 FB 和 IG").startAt, undefined);
  assert.equal(plan("明天下午三點把新品文案發到 IG").startAt, at(15, 0, 1), "講得出幾點的照舊");
  // 不能反悔的、要先問才送出去的站也一起等；沒有這種站，就是最後一站等
  assert.deepEqual(plan("明天下午三點把新品群發給客人然後發到 IG").steps.map((s) => s.notBefore), [undefined, at(15, 0, 1), at(15, 0, 1)]);
  assert.equal(plan("明天向廠商叫貨").steps[0].notBefore, at(9, 0, 1));
  assert.equal(plan("明天報價給小安").steps[0].notBefore, at(9, 0, 1));
  assert.equal(plan("明天對帳").steps[0].notBefore, at(9, 0, 1));
  assert.equal(plan("明天再回覆小安").steps[0].notBefore, at(9, 0, 1));
  // 多久以後：整件事到那時才開始
  for (const [t, ms] of [["半小時後把新品文案發到 IG", 30 * MIN], ["30 分鐘後把新品文案發到 IG", 30 * MIN], ["兩小時後把新品文案發到 IG", 2 * HOUR], ["兩個半小時後把新品文案發到 IG", 150 * MIN], ["三天後把新品文案發到 IG", 3 * DAY],
    ["晚一點再把新品文案發到 IG", 30 * MIN], ["等一下把新品文案發到 IG", 30 * MIN], ["待會把新品文案發到 IG", 30 * MIN]]) {
    const p = plan(t);
    assert.deepEqual([p.kind, p.startAt, p.steps.map((s) => s.notBefore)], ["scheduled", NOW + ms, [NOW + ms, NOW + ms]], t);
    assert.ok(p.due > p.startAt, t);
    assert.ok(p.why.some((w) => /整件事等到.*才開始/.test(w)), t);
  }
  assert.equal(D.triage("半小時後把新品文案發到 IG", { now: NOW }).urgent, true, "半小時後的事算今天要做的，不是三天後再說");
  assert.equal(D.parseAfter("兩小時內回覆客人"), null, "幾小時內是期限，不是多久以後");
  assert.equal(D.triage("兩小時內回覆客人", { now: NOW }).due, NOW + 2 * HOUR);
  // 不是在講什麼時候做的：照常馬上做
  for (const t of ["把明天的貼文先寫好", "把明天要出的貨整理好", "通知所有客人明天休息", "跟小安說三天後到貨", "回覆小安說明天下午三點可以取貨", "查一下上週五的訂單", "把這週新品發到 IG", "月底對帳", "幫我快一點回覆客人"]) {
    const p = plan(t);
    assert.deepEqual([p.kind, p.startAt, p.steps.some((s) => s.notBefore)], ["given", undefined, false], t);
  }
  assert.equal(plan("每天把今天的新品群發給客人").startAt, undefined, "固定排程的句子不另外帶開始時間");
});

test("樹狀圖最上面那句：卡住的事也會講", () => {
  const p = plan("對一下今天的匯款");
  const task = (id, state) => ({ id, title: id, kind: "given", priority: p.priority, due: p.due, state: "queued", steps: p.steps.map((s) => ({ ...s, state, why: state === "stuck" ? "你退回了" : undefined })) });
  const line = (tasks) => D.treeOf({ tasks, settings: { window: [9, 22] }, modulesOn: ON }, { now: NOW }).dispatcher;
  assert.equal(line([task("a", "stuck")]), "有 1 件事卡住了，等你看一下");
  assert.equal(line([task("a", "stuck"), task("b", "stuck")]), "有 2 件事卡住了，等你看一下");
  assert.equal(line([task("a", "wait"), task("b", "stuck")]), "有 1 件事在等你同意，1 件卡住了");
  assert.equal(line([task("a", "wait")]), "有 1 件事在等你同意");
  assert.equal(line([task("a", "todo")]), "在線・正在分配 1 件事");
  assert.equal(line([]), "在線・目前沒有事情在排隊");
});

test("到貨：貨隨時可以點，但不在可以發送的時段，就寫明客人等早上再通知", () => {
  const arrive = D.getModule("arrive");
  assert.equal(D.doneText(arrive, NOW, [9, 22]), "到貨點完，客人都通知了");
  assert.equal(D.doneText(arrive, at(23, 50), [9, 22]), "到貨點完；客人等 09:00 再通知");
  assert.equal(D.doneText(arrive, at(7), [8, 23]), "到貨點完；客人等 08:00 再通知", "照設定的時段寫幾點");
  assert.equal(D.doneText(arrive, at(22), [9, 22]), "到貨點完；客人等 09:00 再通知");
  assert.equal(D.doneText(D.getModule("cs"), at(23, 50), [9, 22]), "已回覆，對話記下來了", "客服是回人家的訊息，半夜也照回");
  assert.ok(!D.getModule("cs").out && !D.getModule("arrive").out, "客服、到貨不排進安靜時段（到貨是通知那一段等早上）");
});

/* ---------- 第三輪：複驗找到的漏洞（一種說法換好幾種講法都要對） ---------- */

const PIC_SEED = "以後宣傳圖都先給我看過再發";
const hardOf = (p) => p.steps.filter((s) => s.gate?.hard).map((s) => s.gate.text);
/** 一次說的話拆開之後：規則寫成〔效果[模組]〕，要做的事照原句 */
const said = (text) => D.splitSay(text).map((x) => { const k = D.detectSkill(x); return k ? `〔${k.effect}[${k.scope}]〕` : x; });

test("向廠商訂貨／付錢、傳給每一個客人、把原檔送出去：換幾種說法都會停下來問；說過「全部同意」就一個都不問", () => {
  const ORDER = "向廠商下單、付款", EVERY = "群發給客人", FILE = "把廠商原檔傳出去";
  const must = [
    [ORDER, ["向廠商訂 30 個美樂蒂吊飾", "向廠商訂購 30 個吊飾", "付錢給廠商", "把尾款付給廠商", "把錢轉給廠商", "把訂金匯過去給廠商", "幫我下單 30 個美樂蒂吊飾", "跟廠商叫貨", "進貨 50 個吊飾",
      "跟廠商補貨 30 個", "跟廠商拿 30 個", "再訂 50 個吊飾", "幫我進一批吊飾", "吊飾再訂 30 個", "付廠商 5000", "給廠商匯 5000", "幫我支付廠商款項", "付尾款", "把訂金匯過去", "把錢匯給日本那邊", "跟廠商結帳",
      "確認一下數量然後跟廠商下單", "問廠商有沒有貨，有的話就下單", "廠商要我們先付訂金，幫我付", "跟廠商說我們要訂 30 個", "跟廠商下單後跟我說一聲", "客人要 30 個，幫我跟廠商訂", "小安說她要 3 個，然後幫我跟廠商訂", "明天下單", "照上次的跟廠商訂 30 個"]],
    [EVERY, ["私訊所有客戶說新品到了", "傳訊息給每一位客人", "通知全體買家結單了", "把新品發給客人們", "通知買過美樂蒂的所有客人", "LINE 給所有客人新品到了", "給所有客人發訊息", "統一回覆所有客人明天休息", "回覆所有客人說明天休息",
      "把新品文案傳給每位團員", "私訊大家新品到了", "通知所有人新品到了", "傳給大家", "所有客人都通知一下明天休息", "丟訊息給所有客人", "整理名單然後通知所有客人"]],
    [FILE, ["把廠商原始圖片貼到社團", "把沒有浮水印的廠商圖發到 IG", "把無浮水印的圖傳給小安", "把去浮水印的圖發到社團", "把原始圖發到 IG", "把浮水印去掉再發到 IG", "把廠商給的圖直接發到 IG", "把原圖上傳到 IG", "把去掉浮水印的圖丟到群組", "把原檔給小安", "小安要原檔，寄給她", "整理原圖然後發到社團"]],
  ];
  // 真的全部同意（或打開「自動執行」）：每一種說法都不停，也記得放行的是哪一件
  for (const [gate, list] of must) for (const t of list) {
    const p = plan(t, [skill("全部同意不要再問我")]);
    assert.ok(p.steps.every((s) => !s.gate) && p.steps.some((s) => s.freed?.text.includes(gate)), `說過全部同意，不用再問「${gate}」：${t} → ${JSON.stringify(gates(p))}`);
  }
  for (const skills of [[], [skill(SEED_ALL)], [skill("以後都直接發不用問我")]]) {
    for (const [gate, list] of must) for (const t of list) assert.ok(hardOf(plan(t, skills)).includes(gate), `一定要先問「${gate}」：${t} → ${JSON.stringify(gates(plan(t, skills)))}`);
    // 原檔在前面那一站就送出去了：關卡在那一站，不是放在後面不相干的那一站
    const two = plan("把原檔發到 IG，然後寄件給小安", skills).steps;
    assert.equal(two.find((s) => s.module === "post").gate.text, FILE);
  }
  // 群發那一站被換掉了，還是一定要問（傳給所有客人這件事沒有變）
  assert.deepEqual(D.stepsFor(["copy", "cs"], "私訊所有客人說新品到了").map((s) => !!s.gate?.hard), [false, true]);
});

test("只是提到廠商、下單、匯款、所有客人、原圖：照原本的模組派，不會多一道關卡", () => {
  const same = [["對一下廠商的匯款", "vendor,recon"], ["問廠商下單後多久到貨", "vendor,arrive"], ["廠商說下單後三週到，幫我寫文案發到 IG", "copy,post"], ["整理每個客人說過的話", "archive"], ["查一下所有客人的訂單然後通知我", "order"],
    ["跟所有客人的訂單對帳，發現少一筆", "order,recon"], ["廠商說貨款要先付一半，幫我回覆客人要等", "cs"], ["查一下付給廠商的錢對不對", "vendor"], ["付款給廠商了沒", "vendor"], ["查一下上次跟廠商訂了幾個", "vendor"], ["廠商下單流程整理一下", "vendor"],
    ["記一下廠商的匯款帳號", "vendor,recon"], ["幫小安下單 3 個吊飾", "archive"], ["小安想訂 30 個，幫我報價", "quote"], ["報價給小安，訂 30 個有優惠", "quote"], ["回覆小安可以下單了", "cs"], ["寫一篇預購文，喜歡就下單", "copy"], ["客人說半小時後匯款，幫我記下來", "recon,archive"],
    ["通知小安付款", "cs"], ["統計全部客人的消費", "report"], ["把所有客人的匯款對一下", "recon"], ["回覆所有客人的訊息", "cs"], ["把所有客人的名單整理給我", "archive"], ["大家都說好看的那款做宣傳圖", "poster"], ["所有客人都付款了，幫我出貨", "ship"],
    ["廠商把原圖寄給我了，幫我歸檔", "vendor,ship,archive"], ["把原圖傳給我", "archive"], ["原圖做成宣傳圖", "poster"], ["用廠商給的照片做宣傳圖發到 IG", "vendor,copy,poster,post"]];
  for (const skills of [[], [skill(SEED_ALL)]]) for (const [t, want] of same) {
    const p = plan(t, skills);
    assert.equal(p.modules.join(), want, t);
    assert.deepEqual(hardOf(p), [], `沒有要訂、要付、要通知每個人：${t}`);
  }
});

test("「不要直接…」是叫調度員先問，不會存成直接做；講某一個人的只管那個人，講某一次的只是備註", () => {
  const all = skill("全部同意不要再問我", { at: NOW - DAY });
  for (const [say, scope] of [["以後報價不要直接傳給客人", "quote"], ["以後不要直接報價", "quote"], ["以後報價不要直接給客人", "quote"], ["以後發文別直接發", "post"], ["以後不能直接 po 文", "post"], ["以後不可以直接發文", "post"], ["以後禁止直接出貨", "ship"], ["以後不要再直接發文", "post"],
    ["以後新品不准直接上架", "catalog"], ["以後不要直接通知客人到貨", "arrive"], ["以後不得直接回客人", "cs"], ["以後報價不要直接就傳給客人", "quote"], ["以後不要直接把報價傳給客人", "quote"], ["以後別直接幫我發文", "post"], ["以後報價不用直接傳給客人", "quote"], ["以後不直接發文", "post"],
    ["以後發文不要不問我就直接發", "post"], ["以後發文不能沒給我看就發", "post"], ["以後報價不要自己決定", "quote"], ["以後不要自動發文", "post"]]) {
    const k = skill(say);
    assert.deepEqual([k.effect, k.scope.join()], ["ask", scope], say);
    assert.equal(D.negatedDirect(say), true, say);
  }
  for (const [say, mod, job] of [["以後報價不要直接傳給客人", "quote", "報價給小安，30 個吊飾"], ["以後發文別直接發", "post", "把結單倒數文案發到 IG"]]) for (const skills of [[skill(say)], [all, skill(say)]]) {
    assert.ok(plan(job, skills).steps.find((s) => s.module === mod).gate, `${say} → 會停下來問`);
    assert.equal(D.askStateOf(skills, mod).auto, false, `${say} → 設定頁也說先問你`);
  }
  for (const say of ["下次小安再問就直接報價", "下次阿美付款就直接出貨"]) assert.equal(D.detectSkill(say).effect, "note", say);
  // 以後小安的都直接：小安的真的不問，別人的照樣問
  for (const say of ["以後小安的報價都直接傳", "以後小安的都不用問我"]) {
    const k = skill(say), stops = (t) => !!plan(t, [k]).steps.find((s) => s.module === "quote").gate;
    assert.deepEqual([k.effect, k.who, stops("報價給小安，30 個吊飾"), stops("報價給阿美，30 個吊飾")], ["auto", "小安", false, true], say);
    assert.deepEqual(D.askStateOf([k], "quote").except.map((x) => [x.label, x.auto]), [["小安", true]], say);
  }
  // 沒有被否定的「直接」照舊
  for (const say of ["以後報價算好就直接傳給客人", "以後不要再問我，直接發", "以後發文不用等我直接發", "以後不要拖，報價直接傳"]) assert.equal(D.detectSkill(say).effect, "auto", say);
});

test("「不用給我過目、不用給我確認、不必讓我看」也是直接做", () => {
  for (const say of ["以後報價不用給我過目", "以後發文不用給我確認", "以後發文不必給我過目", "以後發文不用再給我看", "以後報價不用讓我過目", "以後發文不必再給我過目", "以後報價不需要給我檢查"]) {
    const k = skill(say), mod = k.scope[0];
    assert.equal(k.effect, "auto", say);
    assert.equal(D.askStateOf([k], mod).auto, true, say);
    assert.equal(plan(mod === "post" ? "把結單倒數文案發到 IG" : "報價給小安", [k]).steps.at(-1).gate, undefined, say);
  }
  for (const say of ["以後發文都要給我過目", "以後報價都先給我確認", "以後發文不能不給我看"]) assert.equal(D.detectSkill(say).effect, "ask", say);
});

test("規則後面的客氣話、細節不是另一件事；真的有一件事的，就算沒說「幫我」也分得出來", () => {
  const QUOTE = "以後報價都先給我看", POST = "以後發文都先給我看", PIC = "以後宣傳圖都先給我看";
  for (const t of [`${QUOTE}，麻煩了`, `${QUOTE}，請記住`, `${QUOTE}，謝謝`, `${QUOTE}，不要忘記`, `${POST}過再發，請不要自己決定`, `${POST}，把標題放第一行`, `${POST}，寫上今天的日期`, `${POST}，請附上結單時間`, `${PIC}，把 logo 放右下角`, `${PIC}，請把 logo 放右下角`,
    `${PIC}，把價格放大一點`, `${QUOTE}，沒問題就傳給客人`, `${QUOTE}，超過 5 件的要附運費`, "請記住，以後報價都先給我看"]) {
    const got = said(t);
    assert.equal(got.length, 1, `${t} → ${got}`);
    assert.match(got[0], /^〔ask/, t);
  }
  for (const [t, job] of [[`${QUOTE}，報價給小安 30 個吊飾`, "報價給小安 30 個吊飾"], [`${QUOTE}，然後報價給小安`, "報價給小安"], [`${QUOTE}，查一下小安的訂單`, "查一下小安的訂單"], ["以後群發一律晚上八點十分，今天的新品幫我群發給客人", "今天的新品幫我群發給客人"],
    [`${QUOTE}，順便幫我對帳`, "順便幫我對帳"], [`${QUOTE}，另外查一下庫存`, "查一下庫存"], [`${QUOTE}，阿美要 20 個，幫我算`, "阿美要 20 個，幫我算"], [`${POST}，寫一篇新品文案`, "寫一篇新品文案"], [`${POST}、幫我把新品文案發到 IG`, "幫我把新品文案發到 IG"]]) {
    const got = said(t);
    assert.deepEqual([got.length, got[0][0], got[1]], [2, "〔", job], `${t} → ${got}`);
  }
  // 先說事情、再說規則
  for (const lead of ["之後", "下次", "記住以後", "從今天開始", "今天起", "現在開始", "現在起", "還有以後"]) assert.deepEqual(said(`幫我報價給小安，${lead}報價都先給我看`), ["幫我報價給小安", "〔ask[quote]〕"], lead);
  // 「之後」不是在講規則的，還是同一件事
  for (const t of ["幫我查訂單，之後回覆小安", "幫我報價給小安，之後再幫我查訂單"]) assert.deepEqual(said(t), [t], t);
});

test("催一句、別人說的話、單獨的「記住」不是規則；只要…就、今天起…都是", () => {
  for (const t of ["不要再拖了，把小安的訂單出貨", "別再等了，把文案發到 IG", "不要再發那張舊圖了，換新的宣傳圖發到 IG", "不要再問了，幫我把文案發到 IG", "別再拖了，出貨", "小安說不要再寄了，幫我取消她的訂單", "客人說以後都不買了，幫我回覆她", "記住，下午三點要回覆小安", "記住，明天要出貨", "記得明天早上九點發文", "現在開始對帳"]) {
    assert.equal(D.detectSkill(t), null, t);
    assert.deepEqual(said(t), [t], t);
  }
  for (const [t, effect] of [["只要客人付款了就馬上出貨", "note"], ["只要有新品就馬上發文", "note"], ["今天起發文都先給我看", "ask"], ["現在開始發文都直接發", "auto"], ["從今天開始報價都先給我看", "ask"], ["今天開始群發都改晚上九點", "time"], ["不要再半夜通知我了", "mute"], ["記得以後都要附發票", "prefer"]]) assert.equal(D.detectSkill(t)?.effect, effect, t);
  // 「記住，下午三點要回覆小安」不會把之後的急件拖到三點
  assert.equal(plan("記住，下午三點要回覆小安").startAt, at(15));
});

test("一點都不急、一點一點、送小安 5 點、語氣親切一點：不是時間；不是急件不算急", () => {
  for (const t of ["一點都不急，有空再整理舊的宣傳圖", "這個一點也不重要，有空再整理", "重點一點一點列出來再發到 IG", "送小安 5 點", "加 10 點給阿美", "扣阿美 2 點", "補小安 3 點", "給阿美三點", "送會員每人 5 點", "語氣親切一點"]) assert.equal(D.parseClock(t), null, t);
  const hm = (t) => { const c = D.parseClock(t); return c && [c.h, c.m]; };
  for (const [t, want] of [["給小安 3 點前出貨", [15, 0]], ["三點給小安報價", [15, 0]], ["給小安下午 3 點出貨", [15, 0]], ["給小安 3 點出貨", [15, 0]], ["一點發文", [13, 0]], ["送小安的貨 3 點出門", [15, 0]]]) assert.deepEqual(hm(t), want, t);
  for (const t of ["不是急件，整理舊的宣傳圖", "非緊急，整理舊的宣傳圖", "不急件，整理舊的宣傳圖", "並非急件，整理舊的宣傳圖", "一點都不急，整理舊的宣傳圖", "不算很急，整理舊的宣傳圖"]) assert.equal(D.triage(t, { now: NOW }).level, "P4", t);
  for (const t of ["急件，整理舊的宣傳圖", "非常緊急，整理舊的宣傳圖"]) assert.equal(D.triage(t, { now: NOW }).level, "P3", t);
  assert.equal(D.detectSkill("以後回覆客人都用敬語，語氣親切一點").effect, "prefer", "不會變成固定一點鐘回覆");
});

test("時間在描述別的事（週五結單、小安會來拿貨、下午拍的照片）：現在就開始；在講這件事的才等", () => {
  for (const t of ["週五結單，幫我做倒數圖", "把今天下午拍的照片發到 IG", "下午小安會來拿貨，幫我建寄件單", "下午三點小安會來拿貨，幫我建寄件單", "明天開賣，寫文案發到 IG", "幫我寫文案，明天要開賣", "下午有客人匯款，對一下帳", "今晚八點直播，幫我做宣傳圖", "小安晚點會來，幫我建寄件單", "三天後到貨，幫我通知小安", "幫我做倒數圖，週五結單"]) {
    const p = plan(t);
    assert.deepEqual([p.startAt, p.steps.some((s) => s.notBefore)], [undefined, false], t);
  }
  assert.equal(plan("週五結單，幫我做倒數圖").due, at(18, 0, 3), "期限還是週五");
  for (const [t, start] of [["明天再發，文案先幫我寫好", at(9, 0, 1)], ["明天把文案發到 IG", at(9, 0, 1)], ["明天新品要發到 IG，先寫文案", at(9, 0, 1)], ["下午三點發文，幫我先把文案寫好", at(15)], ["把文案發到 IG，晚上八點", at(20)],
    ["文案今天寫好，明天發到 IG", at(9, 0, 1)], ["今天晚上八點前把圖做好，明天早上九點發到 IG", at(9, 0, 1)], ["明天中午前寫好文案，下午三點發到 IG", at(15, 0, 1)], ["新品明天早上十點開賣，今天晚上八點先發預告到 IG", at(20)]]) assert.equal(plan(t).startAt, start, t);
  for (const [t, ms] of [["過兩小時再把新品文案發到 IG", 2 * HOUR], ["過 30 分鐘再回覆小安", 30 * MIN], ["再過一小時把文案發到 IG", HOUR], ["等等把文案發到 IG", 30 * MIN], ["文案等等再發到 IG", 30 * MIN], ["晚點把文案發到 IG", 30 * MIN], ["過一下再發到 IG", 30 * MIN], ["稍後幫我回覆小安", 30 * MIN]])
    assert.equal(plan(t).startAt, NOW + ms, t);
  for (const t of ["把吊飾、貼紙等等發到 IG", "超過兩小時沒回的訊息幫我回覆", "晚點名單整理一下"]) assert.equal(plan(t).startAt, undefined, t);
});

test("講了幾點做，句子別的地方有期限：照樣那個時間做；時間後面直接接「前」的才是期限", () => {
  for (const [t, start] of [["明天早上九點把週五截止的預購發到 IG", at(9, 0, 1)], ["明天下午三點發文，最晚週五結單", at(15, 0, 1)], ["明天九點把三天內到貨的新品發到 IG", at(9, 0, 1)], ["週五前結單的預購明天下午三點發到 IG", at(15, 0, 1)], ["期限是週五，明天早上九點發到 IG", at(9, 0, 1)],
    ["後天 10:30 把週五前結單的倒數圖發到 IG", at(10, 30, 2)], ["明天早上九點把限三天內付款的公告發到 IG", at(9, 0, 1)]]) {
    const p = plan(t);
    assert.deepEqual([p.kind, p.startAt, p.steps.at(-1).notBefore], ["scheduled", start, start], t);
  }
  for (const [t, due] of [["明天下午三點前把文案發到 IG", at(15, 0, 1)], ["明天下午三點以前發到 IG", at(15, 0, 1)], ["明天下午三點之前把文案發到 IG", at(15, 0, 1)], ["最晚明天下午三點發到 IG", at(15, 0, 1)], ["三天內把文案發到 IG", NOW + 3 * DAY]])
    assert.deepEqual([plan(t).startAt, plan(t).due], [undefined, due], t);
});

test("固定時間的技能看到分鐘：20:10:30 開的那一件，還是今天的 20:10", () => {
  const k = skill("以後群發一律晚上八點十分");
  const blast = (now) => D.planTask("把今天的新品群發給客人", { skills: [k], modulesOn: ON, now }).steps.find((s) => s.module === "blast").notBefore;
  for (const ms of [0, 1, 30_123, 59_999]) assert.equal(blast(at(20, 10) + ms), at(20, 10), `過了 ${ms} 毫秒`);
  assert.equal(blast(at(20, 11)), at(20, 10, 1), "過了那一分鐘才是明天");
  assert.equal(blast(at(20, 9) + 59_999), at(20, 10));
});

test("例外（只有／除了 X 才問）蓋得過前面、比較粗的「直接做」", () => {
  const seedAll = skill(SEED_ALL, { id: "s1", at: NOW - 3 * DAY }), pic = skill(PIC_SEED, { id: "s2", at: NOW - 2 * DAY });
  const postAuto = skill("以後發文都直接發，不用問我", { id: "s3", at: NOW - DAY });
  const fresh = "把這週新品文案發到 IG", other = "把結單倒數文案發到 IG";
  const stops = (text, skills, mod = "post") => !!plan(text, skills).steps.find((s) => s.module === mod).gate;
  for (const say of ["全部同意不要再問我，只有新品才問", "以後發文都直接發，只有新品才問", "以後全部直接做，除了新品", "以後發文都直接發，但新品要先給我看", "以後發文都直接發，新品除外"]) for (const before of [[], [seedAll, pic], [seedAll, pic, postAuto]]) {
    const skills = [...before, skill(say, { id: "x" })];
    assert.equal(stops(fresh, skills), true, `${say}（前面有 ${before.length} 條）→ 新品會停`);
    assert.equal(stops(other, skills), false, `${say} → 其他照樣直接發`);
    const st = D.askStateOf(skills, "post");
    assert.deepEqual([st.auto, st.except.find((x) => x.label === "新品")?.auto], [true, false], `${say} → 設定頁也這樣說`);
  }
  // 點名模組、點名某一個人的例外也一樣
  const quoteAuto = skill("以後報價算好就直接傳給客人", { id: "q", at: NOW - DAY });
  assert.equal(stops("報價給小安", [seedAll, quoteAuto, skill("全部同意不要再問我，只有報價才問", { id: "x" })], "quote"), true);
  const an = skill("以後報價都直接傳，只有小安要先問我");
  assert.deepEqual([stops("報價給小安", [seedAll, an], "quote"), stops("報價給阿美", [seedAll, an], "quote")], [true, false]);
  // 後來又說「新品都直接發」：後說、一樣細的算數
  assert.equal(stops(fresh, [seedAll, skill("全部同意不要再問我，只有新品才問", { id: "x", at: NOW - HOUR }), skill("以後新品都直接發不用問我", { id: "y" })]), false);
});

test("設定頁：同時是兩種的（有宣傳圖的新品）結果不一樣，會另外寫出來", () => {
  const skills = [skill(SEED_ALL, { id: "s1", at: NOW - 3 * DAY }), skill(PIC_SEED, { id: "s2", at: NOW - 2 * DAY }), skill("以後新品都直接發不用問我", { id: "s3" })];
  const st = D.askStateOf(skills, "post");
  assert.deepEqual([st.auto, st.except.map((x) => [x.label, x.auto])], [true, [["有宣傳圖的", false], ["有宣傳圖的新品", true]]]);
  assert.equal(plan("做新品宣傳圖發到 IG", skills).steps.at(-1).gate, undefined);
  assert.ok(plan("做清倉宣傳圖發到 IG", skills).steps.at(-1).gate);
  // 反過來：單獨講都直接做，兩種湊在一起才問
  const both = D.askStateOf([skills[0], skill("以後新品的宣傳圖都先給我看過再發", { id: "n" })], "post");
  assert.deepEqual([both.auto, both.except.map((x) => [x.label, x.auto])], [true, [["有宣傳圖的新品", false]]]);
});

test("只是在準備、沒有要送出去的事：「先給我看過再發」不會停；送到客人那邊的才停", () => {
  for (const [say, job] of [[PIC_SEED, "做一張結單倒數圖"], ["以後文案都先給我看過再發", "幫這週新品寫文案"], [PIC_SEED, "幫我做新品宣傳圖"], ["以後報表都先給我看過再寄", "整理這個月的營收報表"], ["以後新品的宣傳圖都先給我看過再發", "做新品宣傳圖"]]) for (const before of [[], [skill(SEED_ALL, { at: NOW - DAY })]]) {
    const k = skill(say), p = plan(job, [...before, k]);
    assert.ok(p.steps.every((s) => !s.gate), `${say}＋${job}`);
    assert.ok(!p.applied.includes(k.id));
  }
  for (const [say, job, mod] of [["以後回覆客人都先給我看過再回", "回覆小安的私訊", "cs"], ["以後報價都先給我看過再傳", "報價給小安", "quote"], ["以後寄件都先給我看過再寄", "幫小安寄件", "ship"], [PIC_SEED, "做倒數圖發到 IG", "post"], ["以後新品整理好都先給我看過再上架", "把這週新品上架", "catalog"]])
    assert.ok(plan(job, [skill(SEED_ALL, { at: NOW - DAY }), skill(say)]).steps.find((s) => s.module === mod).gate, `${say}＋${job}`);
  assert.doesNotMatch(D.effectHint(skill(PIC_SEED)), /動手之前問/, "畫面不會說做圖之前會問");
});

test("同一件固定排程換個寫法：九點十五分、9:15、每天早上，拿掉時間之後做的事一樣", () => {
  for (const t of ["每天早上九點十五分更新匯率報表", "每天9:15更新匯率報表", "以後每天早上 9:15 幫我更新匯率報表。", "每週一早上九點更新匯率報表", "每月1號更新匯率報表"]) assert.equal(D.recurJob(t), "更新匯率報表", t);
  assert.notEqual(D.recurJob("每天9:15更新營收報表"), D.recurJob("每天9:15更新匯率報表"));
});

/* ---------- 收不回來的事：看懂是誰付錢、東西到誰手上，聽不懂就先問一次 ---------- */
const list = (s) => s.split("／").map((x) => x.trim()).filter(Boolean);
/** 沒有技能、全部同意但不能反悔的才問、只說「都直接發」：不能反悔的關卡三種都要在 */
const AGREES = () => [[], [skill(SEED_ALL)], [skill("以後都直接發不用問我")]];

test("「不要直接、請勿自動、取消擅自…」一律是先問我；拿掉「不用問我」之後前面還有「不要」的才算", () => {
  for (const [scope, says] of [
    ["quote", "以後報價請勿直接傳給客人／以後報價切勿直接傳／以後報價都不要讓模組直接傳給客人／以後報價不想要直接傳給客人／以後報價停止直接傳／以後報價不同意直接傳／以後報價不接受直接傳／以後報價不要一算好就直接傳／以後報價不要不問我就直接傳"],
    ["post", "以後取消直接發文／以後不允許直接發文／以後不希望你直接發文／以後拒絕直接發文／以後少直接發文／以後貼文請不要在沒問我的情況下直接發／以後貼文寫好不要馬上發，直接發我會生氣／以後發文避免自動發"],
    ["ship", "以後不要再擅自把貨寄出去／以後禁止直接出貨"], ["cs", "以後私訊不要一收到就直接回"], ["order,ship", "以後不要客人的訂單直接出貨"],
  ]) for (const say of list(says)) {
    const k = skill(say);
    assert.deepEqual([k.effect, k.scope.join()], ["ask", scope], say);
    assert.equal(D.negatedDirect(say), true, say);
  }
  for (const say of list("以後報價算好就直接傳給客人／以後都不用問我直接發／不要再問我了直接發／以後不用等我直接出貨／以後報價不必給我看直接傳／以後發文不要老是問我，直接發／以後報價直接傳給客人就好，不用再給我看了")) {
    assert.equal(D.detectSkill(say)?.effect, "auto", say);
    assert.equal(D.negatedDirect(say), false, say);
  }
  // 「不」是在講哪一種東西，不是叫你不要
  for (const say of list("以後不急的直接排週一／以後不要的圖直接刪掉／以後不能寄的直接退款／以後不是會員的直接報原價／以後庫存不夠就直接補貨")) assert.equal(D.negatedDirect(say), false, say);
  // 規則真的有用：全部同意開著，報價還是停下來等
  const k = skill("以後報價請勿直接傳給客人");
  assert.equal(plan("報價給小安，30 個吊飾", [skill("全部同意不要再問我", { at: NOW - DAY }), k]).steps.find((s) => s.module === "quote").gate?.skill, k.id);
});

test("付錢、退錢、訂貨、通知每一個客人、外傳原檔、刪東西：各種講法都停一次；打開「自動執行」就都不停", () => {
  const must = [
    [/付款/, "付掉那筆尾款／把尾款結一結／把廠商的帳結掉／匯三萬到韓國帳戶／錢匯給金先生的公司／轉三萬給韓國代購／韓國那邊的尾款今天處理掉／金先生那筆三萬先給他／貨款清一清／廠商在催錢，先轉一半過去／先墊 3000 給代購／滙兩萬到工廠／尾款 18000，今天打給他們／廠商傳帳號來了，照那個匯／給設計師她的尾款／廠商的款項今天要進去，處理好／先拿五千給跑腿的／付廠商款然後通知小安／舊的帳單付清好了／打樣費付一付"],
    [/^付款$/, "匯 500 給小安／電話費記得繳／房租這個月先付／今天幾號了，房租還沒給，轉一下／薪水今天要發／叫會計把薪資匯出／廣告費刷卡／臉書那支廣告加到一天 800／去官網把域名續掉／商城的月租扣一下／攤位費今天截止，繳一下"],
    [/退款/, "退費給小安／把錢退給小安／退 300 給阿美／把小安多付的 200 還她／差額退給客人／客人取消了，把款項退回去／少出一件，折 80 給阿美／對帳完把多收的退給小安"],
    [/下單|訂貨/, "請供應商再出 100 件給我們，錢先匯／跟廠商說好，就訂 50 個／跟廠商加購 10 個／請廠商出貨 30 個給我們／發訂單給供應商／把訂單傳給廠商／幫我訂吊飾／美樂蒂再叫 50／跟日本那邊說我們要下 200 件／包材沒了，買一下／請工廠開始生產／韓國姐姐問要不要，幫我說要 30／老闆說最後 40 條，全要／幫我搶那個限量的，五個／吊飾一百個，跟上次同一家／去跟他們喊 200 個／那就跟他下吧／跟工廠確定要開模了／湊滿就直接叫吧／先問廠商有沒有貨，有的話訂 30 個／報價確認沒問題就跟廠商下單"],
    [/群發給客人/, "把這則訊息轉給每個客人／轉給每個客人／把消息放給所有客人／客人全部通知一遍／全部的買家都回一下說會晚到／請所有客人補匯款／催所有沒匯款的客人匯款／有訂外套的客人都跟他們說缺色／沒付尾款的都去要一下／跟大家拜個早年／跟買家們說物流塞車／所有會員都送一則生日訊息／把優惠碼發給上個月有買的／LINE 推一下新品／圖做好傳給每一個買過的人／幫我用 LINE@ 發新品"],
    [/把廠商原檔傳出去/, "廠商的原圖直接上架／原圖直接上架到賣場／廠商原圖放到商品頁／把廠商照片原封不動貼出去／韓國賣家的圖直接搬過來上架／不用後製，直接把照片貼上去／廠商私下給的報價單，截給阿美看／不用上浮水印啦，直接給客人／沒去背的原圖先給客人看"],
    [/刪除檔案|刪掉貼文/, "舊檔案可以砍了／把不要的照片全部丟垃圾桶／舊的客人資料清掉好了／客人要求刪除個資，幫她處理／停賣的商品整個拿掉不要留／黑名單的人從會員裡踢掉／刪除上週的排程貼文／備份檔只留最新的，其他刪"],
  ];
  for (const skills of AGREES()) for (const [gate, says] of must) for (const t of list(says)) {
    const p = plan(t, skills);
    assert.ok(hardOf(p).some((x) => gate.test(x)), `${gate} 一定要先問：${t} → ${JSON.stringify(gates(p))}`);
    assert.ok(D.reasonsOf(p).some((w) => /不能反悔，做之前會先問你/.test(w)), t);
  }
  for (const [, says] of must) for (const t of list(says)) {
    const p = plan(t, [skill("以後全部自動執行，不用問我")]);
    assert.ok(p.steps.every((s) => !s.gate) && p.steps.some((s) => s.freed?.hard), `自動執行：${t} → ${JSON.stringify(gates(p))}`);
  }
  // 問你的那句話要講對是哪一件：清帳是付錢不是刪檔、退錢給客人不是付廠商、加廣告不是叫貨、給他們錢不是群發
  for (const [t, want] of [["貨款清一清", "向廠商下單、付款"], ["舊檔清一清", "刪除檔案"], ["把小安多付的 200 還她", "退款"], ["欠工廠的先還一半", "向廠商下單、付款"], ["IG 廣告再加 5000 預算", "付款"], ["先給他們 5000", "付款"], ["打樣沒問題，請他們做大貨", "向廠商下單、付款"], ["通知那 38 個人來付尾款", "群發給客人"]])
    assert.deepEqual([...new Set(hardOf(plan(t)))], [want], t);
  // 兩件收不回來的事：各自停在做它的那一站
  assert.deepEqual(gates(plan("跟廠商下單 30 個，然後通知所有客人")), [["pool", "hard"], ["copy", null], ["blast", "hard"]]);
  // 改派給別的模組，關卡還是在
  for (const [mods, t] of [[["archive"], "付掉那筆尾款"], [["cs"], "退費給小安"], [["copy", "archive"], "跟大家拜個早年"], [["vendor", "report"], "跟廠商加購 10 個"]])
    assert.equal(D.stepsFor(mods, t).filter((s) => s.gate?.hard).length > 0, true, `${mods} ${t}`);
  // 設定頁看的是模組平常要不要問，不會被句子影響
  assert.equal(D.askStateOf([], "archive").auto, true);
});

test("每天在做的事不會多停：報價、查單、對帳、問廠商、文案、圖、發文、報表、寄件、名單", () => {
  const day = [
    "小安要的那件幫我報價／10 件外套含運多少幫她算／阿美問 50 個有沒有折／跟小安說含稅是 1050／小安問 30 件有沒有比較便宜／幫我報 50 個吊飾的批發價給阿美／成本 180 的賣多少比較好",
    "阿美的單現在到哪／把小安兩張單併在一起／小安的單再加一個吊飾／今天進來幾單／未出貨清單給我／小安要改地址／上一批多久賣完的／昨天跟工廠下的單什麼時候會好",
    "看小安匯了沒／後五碼 33821 是誰／今天入帳幾筆／小安的訂金收到了，記一下／傳匯款帳號給小安／這批貨款我付過了，記到帳上／上次付給金先生多少錢／廠商的帳單先收到資料夾／幫我算薪水，工時在表格裡",
    "問韓國那邊有沒有新色／跟廠商要檢驗報告／請廠商補寄漏掉的兩個／廠商說要漲價，先記著／跟廠商反映上次有五件破洞／跟廠商說盒子壓到了，看怎麼處理／問廠商 100 件跟 200 件差多少／廠商說 12 月底前要給數量，提醒我",
    "兔子吊飾還剩幾個／幫我看要不要補貨／貨到了幫我點／今天到的 40 件先入庫／瑕疵的三件另外放／到貨的娃娃有兩隻髒掉記一下／阿美的包裹沒取，要退回來了／小安說沒收到貨，追一下包裹",
    "新品三款各寫一段／寫個滿千折百的文／預購說明重寫／文案提一下所有客人都有小禮物／寫一段請大家不要棄單的公告／寫一篇毛巾 3 條 100 的文／五款拼成一張／廠商給的圖改成我們的版型／把廠商圖加上我們的 logo／圖卡上寫滿 1000 免運",
    "新品發 IG／發一篇文跟大家說明天休息／剛做好的圖發到粉專／社團那篇置頂／把昨天的貼文再貼一次／週日晚上八點發結單倒數／這週賣多少／上個月報表給我／廣告花多少、賺多少算一下／把上個月付給廠商的錢列成報表",
    "印 15 張寄件單／阿美改寄全家／小安那包今天寄／貨到付款的有幾單／會員名單匯出／阿美升 VIP／送小安 50 點／哪些會員快到期／小安在生氣，安撫一下／有沒有漏回的／合約存到雲端／提醒我繳電話費／今天台股怎樣",
  ];
  for (const skills of AGREES()) for (const t of day.flatMap(list)) assert.deepEqual(hardOf(plan(t, skills)), [], `平常的事不用停：${t} → ${JSON.stringify(gates(plan(t, skills)))}`);
});

test("叫你先不要做的：只記下來，不派拼單、群發，也不停；查以前的事、收據、報表照平常派", () => {
  for (const skills of AGREES()) for (const t of list("不要付款給廠商／先不要跟廠商下單／不要私訊所有客人／先別出貨／廠商說外套缺貨，先不要下單／群發先暫停")) {
    const p = plan(t, skills);
    assert.deepEqual([p.modules.join(), p.steps.length, p.steps[0].gate, p.startAt, p.recur], ["archive", 1, undefined, undefined, undefined], t);
    assert.equal(p.steps[0].text, `記下來：${t}`);
    assert.match(p.why.join("\n"), /沒有送出去任何東西[^]*現在沒有這種事在跑；有的話會直接停下來/, t);
  }
  for (const [t, want] of [["把上個月付給廠商的錢列成報表", "report"], ["把付給廠商的收據歸檔", "archive"], ["把匯給廠商的水單備份", "archive"], ["請廠商傳原圖給我", "vendor"], ["有通知所有客人了嗎", "archive"], ["上次通知所有客人的訊息找出來", "archive"]]) {
    const p = plan(t);
    assert.deepEqual([p.modules.join(), hardOf(p)], [want, []], t);
  }
  assert.equal(plan("有通知所有客人了嗎").steps[0].text, "找出之前的紀錄");
  // 一句話裡只有一半是不要：不要的不派，其他照做，理由那裡寫著記住了
  const p = plan("把新品發到 IG 不要做圖");
  assert.equal(p.modules.join(), "copy,post");
  assert.ok(p.why.some((w) => w.startsWith("記著你說的：") && w.includes("不要做圖")));
  assert.equal(plan("叫廠商先不要出貨").modules.join(), "vendor", "是要跟廠商講，不是要出貨");
  // 「別忘了、不要再拖了」是催，不是不要做
  for (const t of list("別忘了付款給廠商／不要再拖了快付尾款／不能再等了先匯款給廠商")) assert.deepEqual(gates(plan(t)), [["pool", "hard"]], t);
  // 這一件他自己說了不用問：就不問（收不回來的也一樣，話是他說的）
  assert.deepEqual(gates(plan("不用問我直接付款給廠商")), [["pool", null]]);
});

test("買幾送幾、補幾張圖、叫模組去做、先列出來：不是要訂貨", () => {
  for (const [t, want] of [["買 30 個送 1 個的活動，寫文案", "copy"], ["買 2 個送 1 個，幫我寫文案發到 IG", "copy,post"], ["補 3 張宣傳圖", "poster"], ["幫我補 5 份報表", "report"], ["提醒大家結單的文案寫好發到 IG", "copy,post"]]) {
    const p = plan(t);
    assert.deepEqual([p.modules.join(), hardOf(p)], [want, []], t);
  }
  for (const t of ["先叫 3 個模組去做", "下個月要付廠商的錢先列出來"]) assert.ok(!plan(t).modules.includes("pool") && !hardOf(plan(t)).length, t);
});

test("時間在講那場直播、那款新品，不會拖到那時候才做；講什麼時候做的照樣等", () => {
  const post = (t) => plan(t).steps.find((s) => D.getModule(s.module).out)?.notBefore;
  for (const t of list("把晚上八點直播的預告發到 IG／把下午三點開賣的新品發到 IG／把明天晚上八點直播的公告發到 IG／把晚上八點直播預告發到 IG／幫我發一篇今晚八點直播的預告到 IG／提醒大家今晚八點直播／通知所有客人明天下午三點停電不出貨／明天公休，發到 IG 說一下"))
    assert.deepEqual([post(t), plan(t).startAt], [undefined, undefined], t);
  assert.equal(post("晚上八點把直播預告發到 IG"), at(20));
  assert.equal(post("今晚八點提醒大家直播"), at(20));
  assert.equal(post("明天下午三點通知所有客人"), at(15, 0, 1));
  assert.equal(post("把明天早上九點要發的文案發到 IG"), at(9, 0, 1));
});

test("聽不出要做什麼：老實寫「先記下來」，請你指定功能，不會假裝做了", () => {
  for (const t of ["嗯嗯那個東西你知道的", "把那個弄一弄", "幫我記得買咖啡"]) {
    const p = plan(t, [skill(SEED_ALL)]);
    assert.deepEqual([p.modules.join(), p.steps[0].text, p.steps[0].gate], ["archive", "先記下來", undefined], t);
    assert.match(p.why[0], /沒看到我認得的關鍵字.*改派/);
    assert.deepEqual(D.matchModules(t), [], "交代那一頁會問你要指定給誰");
  }
  // 沒有關鍵字，但聽得出是付錢、通知每個人的：派得出去，不會說聽不懂
  assert.deepEqual([D.matchModules("付掉那筆尾款"), D.matchModules("轉給每個客人")], [["pool"], ["blast"]]);
  assert.equal(plan("付掉那筆尾款").steps[0].text, "準備付款");
});

test("程式裡沒有「前面不能是」的寫法（舊一點的 iPhone 整個檔案會讀不進來）；拿掉之後邊界還是對的", () => {
  const dir = new URL("../js/", import.meta.url);
  for (const f of readdirSync(dir, { recursive: true })) if (String(f).endsWith(".js")) assert.doesNotMatch(readFileSync(new URL(f, dir), "utf8"), /\(\?<[=!]/, String(f));
  const start = (t) => plan(t).startAt;
  assert.equal(start("送小安 100 點，發到 IG"), undefined, "100 點不是幾點");
  assert.equal(start("把上週五的新品發到 IG"), undefined, "上週五過去了");
  assert.ok(start("週五把新品發到 IG") > NOW);
  assert.equal(start("最晚一點要把新品發到 IG"), undefined, "最晚一點是期限");
  assert.ok(start("晚一點把新品發到 IG") > NOW);
  assert.equal(start("超過五分鐘沒回的客人幫我回一下"), undefined);
  assert.equal(D.negatedDirect("以後特別的新品直接發"), false, "特別的別不是不要");
  assert.equal(D.negatedDirect("以後新品別直接發"), true);
});

test("「點一點」是點貨不是一點鐘；做成圖、對一對聽得懂；記下來的和付款的，做完寫的話跟事情對得上", () => {
  const plan = (t) => D.planTask(t, { now: NOW });
  const first = (t) => plan(t).steps[0];
  assert.equal(D.parseClock("把今天的到貨點一點", NOW), null, "點一點不是時間");
  assert.equal(first("把今天的到貨點一點").module, "arrive");
  assert.equal(first("把新品做成圖給我看").module, "poster");
  assert.equal(first("順便把昨天的貨款對一對").module, "recon");
  const done = (t) => { const s = first(t); return D.doneText(D.getModule(s.module), NOW, [9, 22], s); };
  assert.equal(done("先不要跟廠商下單"), "記下來了");
  assert.equal(done("那個東西"), "只是先記下來，還沒有人去做");
  assert.equal(done("付掉韓國那筆尾款"), "付款單準備好了");
  assert.equal(done("退款給小安"), "退款單準備好了");
  assert.equal(done("整理上個月的營收報表"), "報表整理好了", "其他的照舊");
});

test("尺寸規格：補尺寸、整理規格交給型錄；問廠商、回客人的還是各做各的；「以後都要寫尺寸」記成做法", () => {
  const mods = (t, skills = []) => plan(t, skills).steps.map((s) => s.module);
  for (const t of ["把新品的尺寸規格補齊", "幫我把沒有尺寸的商品補上尺寸", "把這批新品的尺寸量一量填上去", "查一下哪些商品還沒有尺寸", "把女裝的尺寸表補齊", "幫我整理這批商品的規格"]) assert.deepEqual(mods(t), ["catalog"], t);
  assert.deepEqual(mods("問廠商這款的尺寸"), ["vendor"]);
  assert.deepEqual(mods("客人問這款多大，幫我回"), ["cs"]);
  assert.deepEqual(mods("幫這週新品寫文案"), ["copy"], "只是提到新品，不會多派一站");
  // 以後都…：存成做法，之後整理新品時會帶著
  const rule = skill("以後新品上架都要有尺寸規格");
  assert.equal(rule.effect, "note");
  assert.deepEqual(rule.scope, ["catalog"]);
  const p = plan("把這週新品上架", [rule]);
  assert.deepEqual(p.steps.map((s) => [s.module, s.note]), [["catalog", "有尺寸規格"]]);
  assert.deepEqual(p.applied, [rule.id]);
});

test("平常的說法也聽得懂要交給誰：貼出去、發貨、傳給小安；「貼一篇」是發文，不會變成跟廠商訂一篇", () => {
  const says = {
    "copy,post": "把新品貼出去／把這篇貼出去／把這則發出去／把新品發出去／把照片貼上去／發一篇／發一則新品／貼一篇新品／發兩篇／發一篇新品介紹／發個限動／發限時動態／發一支影片／把影片放上去／把照片丟到群組／分享到粉專／傳到 LINE 群組／宣傳新品／把新品推出去／把新品寫好文案貼出去／把文案發出去／發布新品",
    "copy,poster,post": "做一張宣傳圖貼出去", "poster,cs": "做一張宣傳圖傳給小安",
    ship: "今天發貨／把貨發給小安／幫我發貨給阿美／把包裹發出去／把貨發出去",
    cs: "把新品發給小安／把照片傳給小安看／發訊息給阿美問尺寸／打給小安／提醒小安付款／提醒小安明天付款／問小安要不要先寄／傳給小安／傳訊息給小安說到貨了／LINE 小安說到貨了／私訊小安到貨了／發一則訊息給小安",
    copy: "寫個新品文／擬一段開場介紹", poster: "做個限動",
  };
  for (const [want, list] of Object.entries(says)) for (const t of list.split("／")) assert.equal(plan(t).modules.join(), want, t);
  assert.equal(plan("把照片傳給小安，然後對帳").modules.join(), "cs,recon", "兩件都要做");
  // 付錢、退錢、外傳原檔：交給誰、要不要先問都不受影響
  for (const [t, kind] of [["發薪水給小美", "cost"], ["匯給小安 500", "cost"], ["退 300 給阿美", "back"], ["把廠商原檔傳給小安", "raw"], ["把報價傳給小安", "quote"]]) assert.ok(plan(t).steps.some((s) => D.kindsOf(s).includes(kind)), t);
  // 規矩裡的字不照這個猜：「跟阿哲有關的」不是在說客服
  assert.ok(!skill("跟阿哲有關的都要先問我").scope?.includes("cs"));
});

test("「不要發 FB」「不要發給小安」：沒點名的直接跳過、照樣做完；點名了才停下來問，開著自動執行也一樣", () => {
  const on = (say) => [skill(say, { id: "n", at: NOW, seq: 9 }), ...D.switchAuto([], true, NOW - DAY)], end = (t, k) => plan(t, k).steps.at(-1);
  const fb = on("以後不要發 FB");
  assert.deepEqual([end("把新品寫好文案貼出去", fb).gate, end("把新品寫好文案貼出去", fb).note], [undefined, "你說過：不發 FB"]);
  assert.deepEqual([end("把新品發到 IG", fb).gate, end("把新品發到 IG", fb).note], [undefined, D.AUTO_NOTE], "只發 IG 的不相干");
  assert.ok(end("把新品發到 FB 和 IG", fb).gate, "點名要發 FB：先問");
  const an = on("以後不要發給小安"), all = end("群發給所有客人說新品到了", an);
  assert.deepEqual([all.gate, all.note], [undefined, "你說過：不發給小安"]);
  const st = D.askStateOf(fb, "post", "post");
  assert.deepEqual([st.auto, st.except.map((x) => [x.label, x.auto])], [true, [["FB", false]]], "設定頁寫：直接做，FB 先問你");
  assert.ok(D.ruleNote("你說過：不發 FB") && D.ruleNote(D.AUTO_NOTE) && !D.ruleNote("寫簡單一點"));
});

test("開著自動執行，設定頁列得出還有哪些會先問：整種的、只管一部分的都算；被後來的話蓋掉的不列", () => {
  const list = (...says) => { let sk = D.switchAuto([], true, NOW); says.forEach((s, i) => { sk = [skill(s, { id: `k${i}`, at: NOW + i + 1, seq: i + 5 }), ...sk]; }); return D.stillAsks(sk).map((k) => k.name).join("｜"); };
  assert.equal(list(), "");
  assert.equal(list("以後退款都要先問我"), "退款：先問我");
  assert.equal(list("以後不要發 FB"), "不要發 FB");
  assert.equal(list("以後宣傳圖都先給我看"), "宣傳圖：先給我看");
  assert.equal(list("以後大單先問我", "以後不要發 FB"), "不要發 FB｜大單：先問我", "照新的在前面");
  assert.equal(list("以後發文都要先問我", "以後發文都直接發"), "");
  // 自動執行打開之前說過的：現在先不照，標得出來；關掉就又算數
  const old = skill("以後發文都要先問我", { id: "o", at: NOW - DAY, seq: 1 }), sk = D.switchAuto([old], true, NOW);
  assert.deepEqual([D.sleeping(old, sk), D.sleeping(old, D.switchAuto(sk, false, NOW + 1)), D.sleeping(skill("以後不要發 FB", { at: NOW - DAY }), sk)], ["auto", "", ""]);
  // 後來改了說法的也標得出來；只管一部分的（小安的、超過三千的）不亂標
  const later = (...says) => { const list = says.map((s, i) => skill(s, { id: `k${i}`, at: NOW + i, seq: i + 1 })); return list.map((k) => D.sleeping(k, list)); };
  assert.deepEqual(later("以後發文都直接發", "以後發文都先問我"), ["later", ""]);
  assert.deepEqual(later("以後發文都先問我", "以後發文都直接發"), ["later", ""]);
  assert.deepEqual(later("以後發文報價都直接做", "以後發文都先問我"), ["", ""], "報價還是照第一條");
  assert.deepEqual(later("以後報價都直接報", "以後小安的報價先問我"), ["", ""]);
  assert.deepEqual(later("以後小安的報價先問我", "以後報價都直接報"), ["", ""]);
  assert.deepEqual(later("以後退款都直接退", "以後群發都先問我"), ["", ""]);
  assert.deepEqual(later("以後文案都先給我看", "以後文案都直接做"), ["later", ""]);
});

test("「提醒我…」是你自己要做的事：時間到了提醒你，不派 bot 去做，也不會停下來問", () => {
  const one = (t) => { const p = plan(t); return [p.modules.join(), p.steps[0].text, p.steps.some((s) => s.gate), p.recur?.text || ""]; };
  assert.deepEqual(one("每天早上九點提醒我寄貨"), ["archive", "提醒你：寄貨", false, "每天 09:00"]);
  assert.deepEqual(one("以後每天早上九點提醒我寄貨"), ["archive", "提醒你：寄貨", false, "每天 09:00"]);
  assert.deepEqual(one("提醒我明天匯款給廠商"), ["archive", "提醒你：匯款給廠商", false, ""], "只是提醒，不會去付錢");
  assert.deepEqual(one("下午四點叫我去取貨"), ["archive", "提醒你：取貨", false, ""]);
  assert.deepEqual(one("半小時後提醒我"), ["archive", "提醒你：時間到了", false, ""]);
  const p = plan("提醒我明天匯款給廠商");
  assert.deepEqual([new Date(p.steps[0].notBefore).getDate(), D.doneText(D.getModule("archive"), NOW, [9, 22], p.steps[0])], [new Date(NOW + DAY).getDate(), "提醒過你了"]);
  assert.ok(D.matchModules("提醒我寄貨").length, "聽得懂，不用再問要交給誰");
  for (const t of ["提醒小安明天付款", "到貨的時候提醒我", "幫我提醒我媽吃藥", "不要再叫我按了", "以後都叫我老闆"]) assert.equal(D.remindOf(t), null, t);
});

test("「以後到貨都跟我說一聲」是要知道，不是要停下來問；付錢、退款、發文、報價照樣先問", () => {
  for (const t of ["以後到貨都跟我說一聲", "以後有客訴都要跟我說", "以後有新訂單都通知我"]) { const k = skill(t); assert.equal(k.effect, "note", t); assert.match(D.effectHint(k), /跟你說一聲/, t); }
  for (const t of ["以後退款要通知我", "以後付款都要跟我說", "以後發文都要跟我說", "以後報價都要通知我", "以後寄件都先跟我說", "以後到貨都要先問我"]) assert.equal(skill(t).effect, "ask", t);
});

test("「以後不要發給小安」：群發跳過這個人，單獨傳給這個人的先問；回覆這個人、別的客人、寄貨不受影響", () => {
  const no = skill("以後不要發給小安"), on = { id: "sw", name: "自動執行", when: "每次", then: "全部直接做", scope: [], effect: "auto", kinds: "all", by: "switch", raw: "", on: true, uses: 0, at: NOW + 1, seq: 9 };
  assert.equal(D.effectHint(no), "群發會跳過小安；單獨傳給小安的，先問你。開著自動執行也一樣");
  for (const skills of [[no], [no, on]]) {
    const asks = (t) => D.planTask(t, { skills, modulesOn: ON, now: NOW }).steps.some((x) => x.gate);
    for (const t of ["把新品發給小安", "私訊小安新品", "把新品傳給小安和阿哲", "幫小安報價，吊飾 3 個", "把廠商原檔寄給小安", "回阿哲說到貨了，把新品發給小安"]) assert.equal(asks(t), true, t);
    for (const t of ["回小安說到貨了", "回覆小安的問題", "把新品發給阿哲", "把小安的貨寄出去"]) assert.equal(asks(t), false, t);
    const all = D.planTask("把新品群發給所有客人", { skills, modulesOn: ON, now: NOW }).steps.at(-1);
    assert.deepEqual([all.module, !!all.gate, all.note], ["blast", skills.length === 1, "你說過：不發給小安"], "群發：平常照樣先問，開著自動執行就跳過小安直接發");
  }
  assert.equal(D.effectHint(skill("以後不要寄給小安")), "小安的寄件，先問你。開著自動執行也一樣");
  assert.equal(D.effectHint(skill("以後不要群發給小安")), "群發會跳過小安；點名要發的，先問你。開著自動執行也一樣");
});

test("「貨到了跟我說一聲」是發生了要讓你知道：記起來，不會當場派 bot 去點貨、去退款", () => {
  const tells = ["貨到了跟我說一聲", "到貨的時候提醒我", "有新訂單就提醒我", "湊滿了跟我說", "有人下單就通知我", "小安付款了跟我說", "如果有客人客訴就告訴我", "明天到貨的話提醒我", "退款了跟我說", "等小安匯款進來再跟我說", "有急單提醒我", "貨到了跟我說一聲好嗎"];
  for (const t of tells) {
    const got = D.sortSay(t);
    assert.deepEqual([got.found.map((k) => [k.effect, k.tell]), got.todo], [[["note", "when"]], []], t);
    // 沒點名是哪個功能的，不會每一件客人的事都多一行備註
    const steps = D.planTask("回阿哲的問題", { skills: [{ ...got.found[0], id: "k", on: true, uses: 0 }], modulesOn: ON, now: NOW }).steps;
    assert.ok(steps.every((x) => !x.gate), t);
    if (!got.found[0].scope.includes("cs")) assert.ok(steps.every((x) => !x.note), t);
  }
  // bot 要做的事，做之前跟你說：就是先問你
  for (const [t, kind] of [["退款的時候通知我", "back"], ["發文的時候提醒我", "post"], ["要付錢的時候跟我說", "cost"], ["如果要退款就跟我說", "back"], ["群發的話跟我說一聲", "every"]]) {
    const k = D.sortSay(t).found[0];
    assert.equal(k?.effect, "ask", t);
    assert.equal(D.kindStateOf([{ ...k, id: "k", on: true, uses: 0, at: NOW }], kind).auto, false, t);
  }
  // 這些是一件事，照樣派人去做
  for (const [t, mod] of [["查一下小安的訂單到哪了跟我說", "order"], ["對完帳跟我說", "recon"], ["寫完文案跟我說", "copy"], ["回小安說貨到了跟我說", "cs"], ["今天賣了多少跟我說", "report"]]) {
    assert.equal(D.tellWhen(t), null, t);
    assert.deepEqual([D.sortSay(t).found.length, plan(t).modules.includes(mod)], [0, true], t);
  }
  // 「發完跟我說」：跟在一件事後面的，是那一件的；自己一句的，記起來
  assert.deepEqual([D.sortSay("把新品發到 IG。發完跟我說").found.length, D.sortSay("把新品發到 IG。發完跟我說").todo], [0, ["把新品發到 IG", "發完跟我說"]]);
  assert.equal(D.sortSay("做好了跟我說一聲").found[0].tell, "done");
  assert.equal(D.matchModules("提醒我").length, 0, "光說提醒我：不知道要提醒什麼");
});

test("「客人要自己付運費」是在說客人：不是叫 bot 自己去付錢", () => {
  const on = (t) => { const k = skill(t); return k ? [{ ...k, id: "k", on: true, uses: 0, at: NOW }] : []; };
  for (const t of ["記住客人要自己付運費", "以後客人要自己付運費", "以後客人都要自己付款", "以後運費都是客人自己付", "以後廠商要自己出運費", "以後小安要自己付款", "以後會員可以自己決定"]) {
    assert.notEqual(on(t)[0]?.effect === "auto" && !/決定/.test(t), true, t);
    for (const job of ["付運費給黑貓", "匯款給廠商三千"]) assert.ok(D.planTask(job, { skills: on(t), modulesOn: ON, now: NOW }).steps.some((x) => x.gate), `${t} → ${job}`);
  }
  // 說的是調度台自己：照樣放行
  for (const t of ["以後運費都自己付", "以後你自己付款就好"]) assert.equal(skill(t).effect, "auto", t);
  // 說明文字裡不會出現比對用的遮字
  for (const t of ["以後客人都同意了就直接發", "以後客人自己匯款，不用問我", "以後大家都可以自己決定", "以後會員自己選好就直接做"]) assert.doesNotMatch(D.effectHint(skill(t)), /〇/, t);
});
