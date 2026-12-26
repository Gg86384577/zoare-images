// 對 Siri 說的四句：回的話唸得出來、聽懂就做、要點頭的先問；會花錢的、收不回來的不能用講的同意。排程頁的按鈕也在這裡。
import test from "node:test";
import assert from "node:assert/strict";
import { DESK, phone } from "./phone.mjs";
import { misfit } from "./swift.mjs";
import { ALL } from "./walk.mjs";

const KEY = "zoare-app/desk/v4";
const open = async (kept = {}) => { const p = phone({ pack: DESK, kept }); await p.boot(); return p; };
const tasks = (p) => p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks);
const toast = (p) => p.told.filter((x) => x.name === "toast").at(-1);
const undo = (p) => p.act("toastTap", { id: toast(p).id });
/** 每一句回答：放得進 Swift 的 Answer、唸得出來（沒有括號、斜線、直線、簡寫的錢） */
function fine(x, why = "") {
  assert.deepEqual(misfit(ALL, "Answer", x), [], why);
  assert.ok(["done", "sure", "again", "open"].includes(x.how), why); assert.ok(x.say && !/[「」『』｜|／/]|NT\$|undefined|null|NaN|。。|，。/.test(x.say), `${why}：${x.say}`);
  assert.equal(x.how === "sure", !!(x.yes && x.no), why); assert.ok(x.card.kick && x.card.title, why);
  return x;
}
/** 改手機裡存的事（關掉再打開） */
async function changed(p, fn) { const kept = p.kept, d = JSON.parse(kept[KEY]); p.off(); fn(d); kept[KEY] = JSON.stringify(d); return open(kept); }

test("用講的交代：聽懂就開始做；要點頭的先問，點了才做；沒聽懂再問一次；聽不出給誰就收著", async () => {
  const p = await open(), n = () => tasks(p).length, was = n(), tell = async (said, sure = false) => fine(await p.act("siriTell", { said, sure }), said);
  let x = await tell("把這週新品寫文案、做宣傳圖，發到 FB 和 IG"); assert.equal(x.how, "done"); assert.equal(n(), was + 1);
  x = await tell("剛剛那件取消"); assert.equal(x.how, "done"); assert.equal(n(), was, "用講的也收得回來");
  x = await tell("以後發文都直接發，不用問我"); assert.equal(x.how, "done"); assert.match(p.view("overview").skills.rows[0].name, /發文/);
  const ask = await tell("跟廠商叫貨，湊單滿了的那一組"); if (ask.how === "sure") { const m = n(); await tell("跟廠商叫貨，湊單滿了的那一組"); assert.equal(n(), m, "還沒點頭，什麼都不動"); assert.equal((await tell("跟廠商叫貨，湊單滿了的那一組", true)).how, "done"); assert.equal(n(), m + 1); }
  for (const said of ["嗯", "嗯嗯"]) { const m = n(); x = await tell(said); assert.equal(x.how, "again", said); assert.equal(n(), m); }
  const m = n(); x = await tell("幫我弄一下那個東西"); assert.equal(x.how, "open"); assert.equal(n(), m); assert.match(x.say, /打開/);
  x = await tell("現在做到哪了"); assert.equal(x.how, "done"); assert.equal(n(), m); assert.deepEqual(p.errors(), []); p.off();
});

test("問做到哪：說得出幾件在做、幾件在等、最急的是哪一件；一件都沒有也說得通", async () => {
  const p = await open(), v = p.view("overview"), x = fine(await p.act("siriNow")); assert.equal(x.how, "done"); assert.match(x.say, new RegExp(`${v.inbox} ?件`)); assert.match(x.say, /最急的是/); p.off();
  const none = await changed(p, (d) => { d.tasks = []; d.recurring = []; }); fine(await none.act("siriNow")); const y = fine(await none.act("siriNext", { first: true })); assert.equal(y.how, "done"); assert.match(y.say, /沒有/); none.off();
});

test("有什麼等我：一件一件問；同意的接著做，先放著的不動；會花錢的、收不回來的一定要打開看", async () => {
  const p = await open(), need = () => p.view("needs").list.map((n) => n.key), hard = new Set();
  // 全部說「同意」：能用講的都做了，剩下的都是要看過才能按的
  let x = fine(await p.act("siriNext", { first: true })), said = [];
  for (let i = 0; i < 20 && x.how === "sure"; i++) { assert.ok(need().includes(x.key)); said.push(x.key); x = fine(await p.act("siriNext", { yes: x.key })); assert.ok(!need().includes(said.at(-1)), "同意了就不在清單上"); }
  assert.ok(said.length >= 1); for (const n of p.view("needs").list) hard.add(n.key);
  assert.equal(x.how, hard.size ? "open" : "done"); assert.equal(x.go, hard.size ? "inbox" : ""); p.off();
  // 先放著：問過的不再問，也沒有動到
  const q = await open(), before = q.view("needs").list.map((n) => n.key), skip = []; let y = await q.act("siriNext", { first: true });
  for (let i = 0; i < 20 && y.how === "sure"; i++) { assert.ok(!skip.includes(y.key)); skip.push(y.key); y = fine(await q.act("siriNext", { skip })); }
  assert.deepEqual(q.view("needs").list.map((n) => n.key), before); assert.match(y.say, /先放著的有/); assert.equal(fine(await q.act("siriNext", { skip: [], stop: true })).how === "sure", false); q.off();
});
test("把每一種「要先問你」的事都放一件：花錢、群發、刪檔、退款、改價錢這些，Siri 不會問、硬說同意也不會做", async () => {
  const seed = await open(), kinds = ["post", "quote", "every", "buy", "cost", "back", "raw", "erase", "cs", "patrol"], say = new Set(["post", "quote", "cs", "patrol"]);
  const p = await changed(seed, (d) => {
    const t = d.tasks.find((x) => x.steps.some((s) => s.state === "wait")), at = t.steps.findIndex((s) => s.state === "wait");
    d.tasks = kinds.map((kind) => { const c = structuredClone(t); c.id = `t-${kind}`; c.title = `試${kind}`; c.steps = [{ ...c.steps[at], id: "s1", state: "wait", after: undefined, gate: { kind, text: kind, hard: !["post", "quote", "cs", "patrol"].includes(kind) } }]; return c; });
    d.tasks.push({ ...structuredClone(d.tasks[0]), id: "t-money", title: "AI 自己問的", steps: [{ ...structuredClone(d.tasks[0].steps[0]), asked: 1, gate: { kind: "cs", text: "先問你", hard: false }, draft: "客人说要退款 500 元，可以转账给他吗" }] });
  });
  const keys = p.view("needs").list.map((n) => n.key); assert.equal(keys.length, kinds.length + 1);
  const offered = [], skip = []; let x = await p.act("siriNext", { first: true });
  for (let i = 0; i < 20 && x.how === "sure"; i++) { offered.push(x.key.split("/")[0].slice(2)); skip.push(x.key); x = await p.act("siriNext", { skip }); }
  assert.deepEqual(offered.sort(), [...say].sort()); assert.equal(x.how, "open"); assert.equal(x.go, "inbox");
  for (const k of keys.filter((k) => !say.has(k.split("/")[0].slice(2)))) { const y = fine(await p.act("siriNext", { yes: k }), k); assert.ok(p.view("needs").list.some((n) => n.key === k), `${k} 不能用講的同意`); assert.notEqual(y.how, "sure"); }
  assert.deepEqual(p.errors(), []); p.off();
});

test("對 Siri 說「都可以」「以後都同意」「打開自動執行」：會花錢、群發、收不回來的一件都不會過去；先收著，打開 app 看過、按了才算", async () => {
  const BIG = ["退款給小安 500 元", "把貨款付給阿明 8000 元", "群發給所有客人說明天公休", "跟廠商叫貨，湊單滿了的那一組"], POST = "把新品發到 FB";
  // 真的交代這幾件，都做到「等你同意」那一步
  const made = async (jobs) => {
    const p = await changed(await open(), (d) => { d.tasks = []; d.recurring = []; d.skills = []; }); for (const said of jobs) await p.act("siriTell", { said, sure: true });
    return changed(p, (d) => { d.tasks = d.tasks.map((t) => ({ ...t, state: "waiting", steps: t.steps.filter((x) => x.gate).map((x) => ({ ...x, after: undefined, state: "wait", since: d.clock })) })).filter((t) => t.steps.length); });
  };
  const state = (p) => { const d = JSON.parse(p.kept[KEY]); return JSON.stringify([d.tasks.map((t) => [t.raw, t.state, t.steps.map((x) => [x.id, x.state, !!x.approved, !!x.gate])]), d.skills.map((k) => [k.name, k.on, k.effect])]); };
  for (const said of ["都可以", "全部同意", "可以退款", "可以群發", "打開自動執行", "以後都同意", "以後都不用問我", "以後退款都直接退", "以後付款給阿明都直接付", "把貨款付給小美 3000 元，不用問我"]) {
    const p = await made([...BIG, POST]), was = state(p); assert.equal(p.view("needs").list.length, 5, "五件都在等");
    for (const sure of [false, true]) { const x = fine(await p.act("siriTell", { said, sure }), said); assert.equal(x.how, "open", said); assert.match(x.say, /不能用講的同意/); assert.match(x.say, /打開 QBI bot 看過再按/); assert.equal(state(p), was, `${said}：什麼都不能動`); }
    // 打開 app：這句話攤開給他看，要按才算
    const h = p.view("hear", { said, from: "siri" }); assert.deepEqual(misfit(ALL, "Understood", h), []); assert.equal(h.alone, false, said); assert.match(h.warn.at(-1).text, /看過再按$/); assert.ok(h.screen.acts.some((a) => a.run === "go"), said); assert.equal(state(p), was);
    const y = await p.act("hearGo", { said, from: "siri" }); assert.ok(y.screen || y.go, said); assert.notEqual(state(p), was, `${said}：按了就算`); assert.deepEqual(p.errors(), []); p.off();
  }
  // 聽不出是哪一件（要付錢的有兩件）：說聽不出來，一件都不動
  const two = await made(BIG), was = state(two), z = fine(await two.act("siriTell", { said: "可以付款" })); assert.match(z.say, /聽不出是哪一件/); await two.act("siriTell", { said: "可以付款", sure: true }); assert.equal(state(two), was); two.off();
  // 發文這種收得回來的，用講的照樣可以；在 app 裡說的規矩照平常直接記住
  const p = await made([POST]); const x = fine(await p.act("siriTell", { said: "可以" })); assert.equal(x.how, "done"); assert.equal(p.view("needs").list.length, 0); p.off();
  const q = await made(BIG); assert.equal(q.view("hear", { said: "以後退款都直接退" }).alone, true); const yes = q.view("hear", { said: "都可以" }); assert.equal(yes.alone, false, "在 app 裡說的點頭，花錢的也要按"); assert.equal(yes.screen.title, "同意 4 件事"); assert.deepEqual(yes.screen.asides.map((a) => a.go.route), ["inbox"]); q.off();
});

test("現在就去：海巡、回客人、看訂單、看新品都叫得動；正在做就說正在做；關掉的先說關著", async () => {
  const p = await open();
  for (const what of ["patrol", "cs", "order", "news"]) { const x = fine(await p.act("siriChore", { what }), what); assert.equal(x.how, "done"); assert.match((await p.act("siriChore", { what })).say, /正在做|已經排好/, `${what} 再叫一次不會多排一件`); }
  assert.match(fine(await p.act("siriChore", { what: "沒有這件" })).say, /找不到/);
  await p.act("duty", { id: "patrol", on: false }); const q = p.view("every", { id: "d-patrol" }); for (const t of tasks(p)) await p.act("callOff", { id: t.id }); assert.match((await p.act("siriChore", { what: "patrol" })).say, /關著/); assert.ok(q); p.off();
});
test("「嘿 Siri」那一頁只是看看：每一句、每一件都演一次，什麼都沒動", async () => {
  const p = await open(), now = () => JSON.stringify([tasks(p).map((t) => [t.id, t.st]), p.view("needs").list.map((n) => n.key), p.view("overview").skills]), was = now(), v = p.view("siri");
  assert.equal(v.says.length, 4); for (const s of v.says) for (const c of v.chores) for (const l of p.view("siri", { id: s.id, what: c.id }).talk) assert.ok(l.me || !/[「」｜／]|NT\$/.test(l.t), l.t);
  assert.equal(now(), was); assert.equal(p.told.filter((x) => x.name === "toast").length, 0); p.off();
});

// ---- 排程、每天自動做的 ----
test("排程：換一格、再換回來；卡到的一鍵解決；班表關掉、刪掉、復原", async () => {
  const p = await open(), m = () => p.view("schedule").matrix.quads, where = (id) => m().find((q) => p.view("quad", { id: q.id }).list.some((x) => x.id === id)).id, a = p.view("quad", { id: "P1" }).list[0] || p.view("quad", { id: "P2" }).list[0], from = where(a.id), to = from === "P4" ? "P3" : "P4";
  await p.act("place", { id: a.id, level: to }); assert.equal(where(a.id), to); assert.ok(p.view("job", { id: a.id }).cells.find((c) => c.id === to).on); await p.act("place", { id: a.id, level: from }); assert.equal(where(a.id), from);
  const line = p.view("schedule", { view: "timeline" }).line; for (const w of line.warns.filter((x) => x.fix && !x.go)) await p.act("fixWarn", { task: w.task, kind: w.kind }); await p.act("resched");
  assert.ok(p.view("schedule", { view: "timeline", older: true }).line.rows.length >= line.rows.length);
  const rows = () => p.view("schedule", { view: "recur" }).recur.rows, r = rows()[0]; await p.act("repeatOn", { id: r.id }); assert.equal(rows().find((x) => x.id === r.id).on, !r.on); await p.act("repeatOn", { id: r.id });
  await p.act("repeatDrop", { id: r.id }); assert.ok(!rows().some((x) => x.id === r.id)); assert.equal(p.view("repeat", { id: r.id }), null); await undo(p); assert.ok(rows().some((x) => x.id === r.id)); assert.deepEqual(p.errors(), []); p.off();
});
test("每天自動做：開關、多勤、多久一次、幾點到幾點、現在做一次；都收得回來", async () => {
  const p = await open(), ev = () => p.view("schedule", { view: "recur" }).recur.every, one = () => p.view("every", { id: "d-patrol" });
  await p.act("daily", { on: false }); assert.equal(ev().on, false); await p.act("daily", { on: true }); assert.equal(ev().on, true);
  for (const n of ev().names) { await p.act("pace", { id: n.id }); assert.equal(ev().at, n.id); }
  const gap = one().gaps.find((g) => !g.on && g.min); await p.act("everyMin", { id: "d-patrol", min: gap.min }); assert.ok(one().gaps.find((g) => g.min === gap.min).on); await undo(p); assert.ok(!one().gaps.find((g) => g.min === gap.min).on);
  const h = one().hours.find((x) => !x.on); await p.act("everyHours", { id: "d-patrol", open: h.open, close: h.close }); assert.ok(one().hours.find((x) => x.t === h.t).on);
  assert.equal(await p.act("everyOn", { id: "d-patrol" }), false); assert.equal(await p.act("everyOn", { id: "d-patrol" }), true);
  if (one().task) await p.act("callOff", { id: one().task }); assert.ok(one().now && !one().task); await p.act("everyNow", { id: "d-patrol" }); const id = one().task; assert.ok(id && !one().now, "叫了就有一件在做"); assert.equal(p.view("task", { id }).title.length > 0, true); await undo(p); assert.ok(!one().task); p.off();
});

// ---- 接上 AI ----
test("接上 AI：預覽裡看得到接上的樣子；開一個新的專案、新的 Code 就多一個 bot", async () => {
  const p = await open(), all = () => p.view("link").all, muse = () => p.view("link", { ai: "muse" }).one;
  assert.ok(muse().cta && !muse().url && muse().demo); await p.act("linkCheck", { ai: "muse" }); assert.equal(muse().cta, ""); assert.equal(all().title, "都接上了");
  assert.equal(all().mine.length, 0); await p.act("linkTry"); const got = all().mine; assert.equal(got.length, 1); const b = p.view("bot", { id: got[0].id }); assert.ok(b && b.name); assert.ok(p.view("bots", { view: "all" }).all.groups.some((g) => g.seats.some((s) => s.id === got[0].id)));
  const t = tasks(p).find((x) => x.st === "running"), m = p.view("moves", { id: t.id }); assert.ok(m.lanes.some((l) => /專案/.test(l.name) && l.mods.some((x) => x.id.includes(got[0].id) || x.name === b.name)), "改派的時候選得到它"); assert.ok(all().siri.title && all().siri.text); p.off();
});
