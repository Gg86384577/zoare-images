// QBI bot 的大腦：每一頁在各種狀況下都放得進 Swift 的 struct；每個按鈕按下去，事情真的有往下走
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DESK, phone } from "./phone.mjs";
import { misfit, structs } from "./swift.mjs";

const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), ALL = structs(`${IOS}/Shared`, `${IOS}/QBI`), KEY = "zoare-app/desk/v4";
const FIT = {
  theme: "Theme.Raw", overview: "Overview", doneList: "DoneSheet.Page", needs: "NeedsView.Page", back: "BackSheet.Words", tree: "TreePage", task: (v) => (v.gone ? null : "TaskPage"),
  step: (v) => (v ? "StepSheet.Page" : null), levels: (v) => (v ? "LevelSheet.Page" : null), moves: (v) => (v ? "MoveSheet.Page" : null),
  give: "GivePage", adjust: (v) => (v ? "AdjustSheet.Page" : null), picks: "PickSheet.Page", skill: (v) => (v ? "SkillSheet.Page" : null), mic: "MicPage", ear: "EarText", hear: "Understood", hearOther: "Heard",
  bots: "BotsPage", bot: (v) => (v ? "BotSheet.Page" : null), ai: (v) => (v ? "AiSheet.Page" : null), botEdit: (v) => (v ? "BotEditSheet.Page" : null), aiEdit: (v) => (v ? "AiEditSheet.Page" : null), looks: "LookSheet.Book", wearing: "Outfit", chief: "ChiefSheet.Page", tint: "ColorPick.Tint",
};
const open = async (kept = {}) => { const p = phone({ pack: DESK, kept }); await p.boot(); return p; };
const tasks = (p) => p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks);
const jams = (p) => p.view("needs").tiles.find((x) => x.id === "stuck").n;
const steps = (t) => t.tree.stages.flatMap((s) => s.nodes);
/** 讓一站卡住（關掉「自己想辦法」，不然馬上就有別的 bot 來幫忙） */
async function jammed() {
  const p = await open(), kept = p.kept, d = JSON.parse(kept[KEY]), t = d.tasks.find((x) => x.steps.some((s) => s.state === "wait")), s = t.steps.find((x) => x.state === "wait");
  p.off();
  d.settings.fix = false; Object.assign(s, { state: "stuck", why: "廠商還沒回覆" }); t.state = "stuck"; kept[KEY] = JSON.stringify(d);
  return { p: await open(kept), id: t.id, step: s.id };
}

test("每一頁在每一種狀況下，內容都放得進 Swift 的 struct", async () => {
  const bad = new Set(), seen = {};
  const walk = (p) => {
    const see = (name, args = {}) => { const v = p.view(name, args), fit = typeof FIT[name] === "function" ? FIT[name](v) : FIT[name]; seen[name] = 1; if (fit) for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
    see("theme"); see("overview"); see("doneList"); see("tree"); see("mic"); see("picks", { taken: ["copy"] }); see("adjust", { id: "沒有這張" }); see("skill", { id: "沒有這條" }); see("ear", { before: "", parts: ["好"] }); see("hear", { said: "今天有幾件訂單" }); see("hearOther", { kind: "half" });
    for (const c of see("give").list) { if (c.plan) see("adjust", { id: c.id }); if (c.skill) see("skill", { id: c.skill.id }); }
    for (const only of ["", "approve", "stuck"]) for (const n of see("needs", { only }).list) if (n.ask) see("back", { key: n.key });
    const all = tasks(p); see("tree", { open: all.map((t) => t.id) }); see("task", { id: "沒有這件" });
    for (const t of all) { see("levels", { id: t.id }); see("moves", { id: t.id }); for (const s of steps(see("task", { id: t.id }))) { see("step", { id: t.id, step: s.id }); see("moves", { id: t.id, step: s.id }); } }
    // bot 區：三種看法、每個 bot、每家 AI 的面板
    see("bots", { view: "work" }); see("bots", { view: "cases" }); const every = see("bots", { view: "all" }).all; see("chief"); see("looks", { chief: true }); see("looks"); see("tint", { id: "c:210:vivid", mode: "dark" }); see("tint", { id: "tomato", mode: "light" });
    for (const id of ["沒有這個", ...every.groups.flatMap((g) => g.seats.map((s) => s.id))]) { see("bot", { id }); see("botEdit", { id, ai: "" }); } for (const id of ["沒有這家", "", ...every.groups.map((g) => g.id)]) { see("ai", { id }); see("aiEdit", { id }); see("botEdit", { id: "", ai: id }); }
    see("wearing", { look: "prism", mat: "holo", color: "c:20:soft", pic: "", id: "" });
    assert.deepEqual(p.errors(), []);
  };
  const p = await open(); walk(p);
  const [a, b] = p.view("needs").list;
  await p.act("always", { key: a.key }); walk(p); await p.act("sendBack", { key: b.key, why: "語氣太硬" }); walk(p);
  for (const t of tasks(p)) if (t.st !== "done") await p.act("pause", { id: t.id }); walk(p);
  for (const t of tasks(p)) await p.act("callOff", { id: t.id }); walk(p); p.off();
  const j = await jammed(); walk(j.p); assert.equal(jams(j.p), 1); await j.p.act("callHelp", { key: `${j.id}/${j.step}` }); walk(j.p); j.p.off();
  const none = await open({ [KEY]: JSON.stringify({ ...JSON.parse(j.p.kept[KEY]), tasks: [], skills: [], recurring: [], feed: [] }) }); walk(none); { const v = none.view("overview"); assert.ok(!v.needs.length && !v.moving.rows.length && v.moving.empty.title && !v.feed.rows.length); } none.off();
  assert.deepEqual([...bad], [], "放不進去的欄位"); assert.deepEqual(Object.keys(FIT).filter((n) => !seen[n]), [], "沒看到的頁");
});

test("同意：那一站接著做；以後都同意：同一類的不再問；退回：重做，下次照你說的", async () => {
  const p = await open(), was = p.view("overview"), [a, b] = p.view("needs").list, at = (key) => { const [id, step] = key.split("/"); return p.view("step", { id, step }); };
  assert.ok(was.needs.length >= 2 && was.inbox === was.needs.length && p.view("tabs").overview === was.inbox); assert.equal(at(a.key).st, "wait");
  await p.act("agree", { key: a.key }); assert.equal(at(a.key).st, "run"); assert.equal(p.view("tabs").overview, was.inbox - 1);
  assert.ok(p.view("back", { key: b.key }).reasons.length >= 3); await p.act("sendBack", { key: b.key, why: "語氣太硬" }); assert.notEqual(at(b.key).st, "wait"); const redo = b.key.split("/")[0]; assert.ok(steps(p.view("task", { id: redo })).some((s) => p.view("step", { id: redo, step: s.id }).rows.some((r) => /語氣太硬/.test(r.v))), "重做的那一站看得到退回的原因");
  p.off();
  const q = await open(), n = q.view("needs").list[0], [id, step] = n.key.split("/"); await q.act("always", { key: n.key });
  assert.equal(q.view("step", { id, step }).st, "run"); assert.match(q.told.filter((t) => t.name === "toast").at(-1).text, /以後/); assert.match(q.view("overview").skills.rows[0].name, /以後都同意$/);
  q.off();
});
test("全部同意、卡住了叫人幫忙、再試一次", async () => {
  const p = await open(); await p.act("agreeAll"); assert.equal(p.view("tabs").overview, 0); assert.equal(p.view("needs").list.length, 0); p.off();
  for (const name of ["callHelp", "tryAgain"]) { const j = await jammed(), key = `${j.id}/${j.step}`; assert.equal(j.p.view("step", { id: j.id, step: j.step }).st, "stuck"); assert.ok(j.p.view("task", { id: j.id }).asks[j.step].stuck.why); await j.p.act(name, { key }); assert.equal(jams(j.p), 0, name); j.p.off(); }
});
test("暫停、繼續、調急、改派、取消再復原", async () => {
  const p = await open(), t = tasks(p).find((x) => x.st === "running"), get = () => p.view("task", { id: t.id });
  await p.act("pause", { id: t.id }); assert.ok(get().paused); await p.act("pause", { id: t.id }); assert.ok(!get().paused);
  await p.act("level", { id: t.id, level: "P4" }); assert.ok(p.view("levels", { id: t.id }).list.find((q) => q.id === "P4").on); assert.match(p.view("levels", { id: t.id }).say, /你手動調整/);
  const m = p.view("moves", { id: t.id }), to = m.lanes.flatMap((l) => l.mods).find((x) => !x.here && !x.off); await p.act("move", { id: t.id, step: m.cur, to: to.id }); assert.equal(p.view("step", { id: t.id, step: m.cur }).who, to.name);
  await p.act("callOff", { id: t.id }); assert.ok(get().over); const undo = p.told.filter((x) => x.name === "toast").at(-1); assert.equal(undo.action, "復原"); await p.act("toastTap", { id: undo.id }); assert.ok(!get().over);
  p.off();
});
test("樹狀圖：一開始攤開等你的那一件；點了哪幾件就給哪幾件的樹；草稿裡的商品照片會補上", async () => {
  const p = await open(), first = p.view("tree"), list = first.branches.flatMap((b) => b.tasks);
  assert.deepEqual(list.filter((t) => t.tree).map((t) => t.id), [first.first]); assert.equal(first.map.reduce((n, r) => n + r.n, 0), list.length); assert.equal(first.filters[0].n, list.length);
  const two = list.slice(-2).map((t) => t.id); assert.deepEqual(p.view("tree", { open: two }).branches.flatMap((b) => b.tasks).filter((t) => t.tree).map((t) => t.id), two); assert.equal(tasks(p).filter((t) => t.tree).length, 0);
  for (let i = 0; i < 40 && !p.view("needs").list.some((n) => n.ask?.draft.poster.length); i++) await new Promise((r) => setTimeout(r, 100));
  const poster = p.view("needs").list.flatMap((n) => n.ask?.draft.poster || []); assert.ok(poster.length && poster.every((x) => x.shot.src && x.n > 0), "宣傳圖那一件要有照片和價格");
  assert.ok(p.told.some((t) => t.name === "changed")); p.off();
});
test("關掉再打開：同意過的、選的顏色都還在", async () => {
  const p = await open(), key = p.view("needs").list[0].key; await p.act("agree", { key }); await p.act("color", { id: "honey" }); p.off();
  const q = await open(p.kept); assert.equal(q.view("theme").id, "honey"); assert.ok(!q.view("needs").list.some((n) => n.key === key)); q.off();
});

// ---- 交代 ----
const SAYS = ["把這週新品寫文案、做宣傳圖，發到 FB 和 IG", "以後發文都直接發，不用問我", "每天早上九點給我昨天的報表", "幫我弄一下那個", "今天有幾件訂單", "幫我開一個專案叫聖誕檔期", "全部暫停"];
const last = (p, kind) => p.view("give").list.filter((c) => c.kind === kind).at(-1);
test("交代：每一種回應都放得進 Swift 的 struct，畫面上的先後也對", async () => {
  const p = await open(), bad = new Set(), see = (name, args) => { const v = p.view(name, args), fit = typeof FIT[name] === "function" ? FIT[name](v) : FIT[name]; if (fit) for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; }, kinds = new Set();
  assert.equal(p.view("give").list.length, 0); assert.ok(p.view("give").says.length >= 5);
  for (const text of SAYS) {
    const out = await p.act("say", { text }); assert.equal(out.cards[0].kind, "me"); assert.equal(out.cards[0].text, text); assert.ok(out.cards.length > 1, text);
    for (const x of misfit(ALL, "Said", out)) bad.add(x);
    for (const c of see("give").list) { kinds.add(c.kind); if (c.plan) see("adjust", { id: c.id }); if (c.skill) see("skill", { id: c.skill.id }); }
  }
  for (const k of ["me", "line", "skill", "unsure", "box"]) assert.ok(kinds.has(k), k);
  assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
  await p.act("chatClear"); assert.equal(p.view("give").list.length, 0); assert.equal(p.told.filter((x) => x.name === "toast").at(-1).action, "復原");
  await p.act("toastTap", { id: p.told.filter((x) => x.name === "toast").at(-1).id }); assert.ok(p.view("give").list.length > 0); p.off();
});
test("交代：說完就開始做；不想做可以收回；聽不出要給誰就請他指定", async () => {
  const p = await open(), n = tasks(p).length, a = await p.act("say", { text: SAYS[0] }); assert.ok(a.go?.task && !a.go.recurring); assert.equal(tasks(p).length, n + 1);
  assert.equal(last(p, "line").line.stamp.length > 0, true); await p.act("chatTold", { id: a.go.id }); const undo = p.told.filter((x) => x.name === "toast").at(-1); assert.equal(undo.action, "復原"); await p.act("toastTap", { id: undo.id }); assert.equal(tasks(p).length, n); assert.equal(p.view("give").list.at(-1).kind, "fold");
  await p.act("say", { text: SAYS[3] }); const q = last(p, "unsure"); assert.ok(q.unsure.chief); const h = await p.act("chatHand", { id: q.id, module: "copy" }); assert.ok(h.go?.task); assert.equal(tasks(p).length, n + 1);
  const b = await p.act("say", { text: SAYS[2] }); assert.ok(b.go?.recurring); p.off();
});

// ---- 用講的 ----
test("用講的：每一張都放得進 Swift 的 struct；聽懂了直接做，做完可以收回", async () => {
  const p = await open(), bad = new Set(), see = (type, v) => { for (const x of misfit(ALL, type, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; }, runs = new Set("again more type think go pick tip say job way see undo close done".split(" "));
  see("MicPage", p.view("mic"));
  for (const kind of ["half", "type", "fail"]) for (const why of ["", "away", "denied", "unavailable", "silent", "empty", "network"]) see("Heard", p.view("hearOther", { kind, why }));
  for (const said of [...SAYS, "客人在催了，馬上查訂單到哪了，然後回覆客人", "跟廠商叫貨，湊單滿了的那一組", "上架的時候以後都先給我看", "好"]) for (const from of ["", "siri", "demo", "link", "locked"]) {
    const u = see("Understood", p.view("hear", { said, from, left: 1 })); assert.ok(u.screen.title && u.say, said); for (const x of [...u.screen.acts, ...u.screen.asides]) assert.ok(runs.has(x.run), x.run);
    if (["demo", "link", "locked"].includes(from)) assert.ok(!u.alone, `${from} 一定要他按了才算：${said}`);
    assert.equal(u.warn.length > 0, from === "link" || from === "locked" || (from === "demo" && u.warn.length > 0));
  }
  const n = tasks(p).length, u = p.view("hear", { said: SAYS[0] }); assert.ok(u.alone); assert.equal(tasks(p).length, n, "看懂還沒動手");
  const r = see("Went", await p.act("hearGo", { said: SAYS[0] })); see("Heard", r.screen); assert.ok(r.alone && r.go.route); assert.equal(tasks(p).length, n + 1);
  await p.act("hearSeen"); const undo = p.told.filter((x) => x.name === "toast").at(-1); assert.equal(undo.action, "復原"); await p.act("toastTap", { id: undo.id }); assert.equal(tasks(p).length, n);
  assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []); p.off();
});
test("用講的：聽到的字接起來；還沒說完就多等一下；太長會切掉", async () => {
  const p = await open(), ear = (before, ...parts) => p.view("ear", { before, parts });
  assert.equal(ear("", "把新品寫文案，", "然後發到 IG").text, "把新品寫文案，然後發到 IG"); assert.ok(ear("", "把新品寫文案，然後").more); assert.ok(ear("", "把新品寫文案，然後").cut); assert.ok(!ear("", "把新品寫文案").cut);
  const long = ear("", "客".repeat(400)); assert.equal(long.text.length, 300); assert.ok(long.full); assert.equal(ear("", "").text, "");
  await p.act("aloud", { on: false }); assert.equal(p.view("mic").aloud, false); p.off(); const q = await open(p.kept); assert.equal(q.view("mic").aloud, false); q.off();
});

// ---- bot 區 ----
const crewOf = (p, view = "work", more = {}) => p.view("bots", { view, ...more });
const toasts = (p) => p.told.filter((x) => x.name === "toast");
test("bot 區：人數對得上；交代一件事，被點名的先站在架子上，再跳到自己那一格", async () => {
  const p = await open(), v = crewOf(p), out = v.zones.flatMap((z) => z.list), work = v.zones.find((z) => z.id === "work").list;
  assert.equal(v.n, work.length); assert.equal(new Set(out.map((b) => b.id)).size, out.length); assert.ok(!v.idle.some((b) => out.some((o) => o.id === b.id))); assert.equal(v.ais.reduce((n, a) => n + a.total, 0), out.length + v.idle.length); assert.equal(v.ais.reduce((n, a) => n + a.work, 0), v.n); assert.equal(v.segs.length, 3);
  const said = await p.act("say", { text: SAYS[0] }), id = said.go.task, held = crewOf(p, "work", { launch: id, hold: true }), gone = crewOf(p, "work", { launch: id });
  assert.ok(held.call.who.length); const mine = (x) => x.zones.flatMap((z) => z.list).filter((b) => b.task === id).map((b) => b.id), jump = mine(gone); assert.ok(jump.length);
  for (const b of jump) { assert.ok(held.idle.some((i) => i.id === b), "還沒跳：站在架子上"); assert.ok(!gone.idle.some((i) => i.id === b), "跳出去了：架子上沒有"); } assert.equal(mine(held).length, 0); assert.equal(gone.zones.find((z) => z.id === "work").list[0].task, id, "剛交代的排最前面");
  const cases = crewOf(p, "cases").cases; assert.ok(cases.list.some((c) => c.id === id)); assert.ok(cases.list.every((c) => c.n === new Set(c.team.flatMap((s) => s.list.flatMap((m) => [JSON.stringify([m.face.look, m.face.fig]), ...(m.mate ? [JSON.stringify([m.mate.look, m.mate.fig])] : [])]))).size && c.team.every((s) => new Set(s.list.map((m) => m.id)).size === s.list.length))); p.off();
});
test("bot：關掉、打開它的功能；換角色；加一個、改名、拿掉、復原；名字不對會說為什麼", async () => {
  const p = await open(), all = () => crewOf(p, "all").all.groups.flatMap((g) => g.seats), first = all().find((s) => p.view("bot", { id: s.id }).mods.length), b = p.view("bot", { id: first.id }), m = b.mods[0];
  await p.act("duty", { id: m.id, on: !m.on }); assert.equal(p.view("bot", { id: b.id }).mods[0].on, !m.on); await p.act("duty", { id: m.id, on: m.on }); assert.equal(p.view("bot", { id: b.id }).mods[0].on, m.on);
  await p.act("botWear", { id: b.id, look: "cat", mat: "metal", color: "c:200:deep", pic: "" }); const w = p.view("bot", { id: b.id }).on; assert.deepEqual([w.wear.look, w.wear.mat, w.wear.color], ["cat", "metal", "c:200:deep"]);
  const fresh = p.view("botEdit", { id: "", ai: "claude" }), on = fresh.on.wear, make = (name, id = "") => p.act("botSave", { id, name, ai: "claude", mods: [], ...on });
  await assert.rejects(make("  "), /名字/); await assert.rejects(make(b.name), /[\u4e00-\u9fff]/); const n = all().length, id = await make("小幫手"); assert.equal(all().length, n + 1); assert.equal(p.view("bot", { id }).name, "小幫手");
  await make("大幫手", id); assert.equal(p.view("bot", { id }).name, "大幫手"); assert.equal(all().length, n + 1);
  await p.act("botDrop", { id }); assert.equal(p.view("bot", { id }), null); const undo = toasts(p).at(-1); assert.equal(undo.action, "復原"); await p.act("toastTap", { id: undo.id }); assert.equal(p.view("bot", { id }).name, "大幫手");
  const dice = await p.act("dice", { id }); assert.ok(dice.name && dice.wear.look); assert.deepEqual(misfit(ALL, "Outfit", dice), []); assert.deepEqual(p.errors(), []); p.off();
});
test("調度員取名字、換角色；AI 加一家、改顏色，底下還有 bot 的不能拿掉；自己的圖不會整張傳來傳去", async () => {
  const p = await open(), c = p.view("chief"), w = c.on.wear; assert.ok(!c.named && c.place && c.ideas.length > 2);
  await p.act("chiefSave", { name: "阿寶", ...w, look: "fox" }); const now = p.view("chief"); assert.ok(now.named && now.name === "阿寶" && now.on.wear.look === "fox"); assert.equal(crewOf(p).name, "阿寶"); await p.act("chiefSave", { name: "", ...w }); assert.ok(!p.view("chief").named);
  const e = p.view("aiEdit", { id: "" }), id = await p.act("aiSave", { id: "", name: "Gemini", shape: e.shapes[1].id, color: e.dots[3].id }); assert.equal(p.view("ai", { id }).ai.name, "Gemini"); await assert.rejects(p.act("aiSave", { id: "", name: "Gemini", shape: e.shape, color: e.color }), /[\u4e00-\u9fff]/);
  await assert.rejects(p.act("aiDrop", { id: "claude" }), /bot/); await p.act("aiDrop", { id }); assert.equal(p.view("ai", { id }), null);
  const pic = "data:image/png;base64," + "A".repeat(4000), mine = p.view("wearing", { ...w, pic, id: "chief" }); assert.ok(mine.wear.pic.startsWith("pic:") && mine.face.pic.startsWith("pic:")); assert.ok(p.raw("wearing", { ...w, pic, id: "chief" }).length < 1200);
  await p.act("chiefSave", { name: "阿寶", ...mine.wear }); assert.ok(p.view("chief").on.face.pic.startsWith("pic:")); assert.equal(p.view("picture", { ref: p.view("chief").on.face.pic }).src, pic); p.off();
});
