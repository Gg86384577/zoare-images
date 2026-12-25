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
    see("theme"); see("overview"); see("doneList"); see("tree");
    for (const only of ["", "approve", "stuck"]) for (const n of see("needs", { only }).list) if (n.ask) see("back", { key: n.key });
    const all = tasks(p); see("tree", { open: all.map((t) => t.id) }); see("task", { id: "沒有這件" });
    for (const t of all) { see("levels", { id: t.id }); see("moves", { id: t.id }); for (const s of steps(see("task", { id: t.id }))) { see("step", { id: t.id, step: s.id }); see("moves", { id: t.id, step: s.id }); } }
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
