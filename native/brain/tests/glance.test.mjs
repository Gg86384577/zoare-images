// 小工具看的那一份：放得進 Swift、每張臉都有畫、寫的字放久了也不會變成錯的；點了真的會去做
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESK, phone } from "./phone.mjs";
import { clock } from "./clock.mjs";
import { misfit } from "./swift.mjs";
import { ALL } from "./walk.mjs";

clock("14:00");
const IOS = new URL("../../ios/", import.meta.url), swift = (f) => readFileSync(new URL(f, IOS), "utf8");
const open = async (o = {}) => { const p = phone({ pack: DESK, ...o }); await p.boot(); return p; };
/** 用到的每一張臉都要真的給：少一張，桌面上就是一個灰圓圈 */
const used = (g) => [g.chief, g.smile, ...g.wait.rows.map((r) => r.face), ...g.run.rows.flatMap((w) => w.crew.map((m) => m.face))];
const texts = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(texts) : []);

test("示範：內容放得進小工具的 struct，臉一張都不少，數字跟 app 裡看到的一樣", async () => {
  const p = await open(), g = p.view("glance");
  assert.deepEqual(misfit(ALL, "Glance", g), []); assert.deepEqual(misfit(ALL, "[String: Face]", g.faces), []);
  for (const k of used(g)) assert.ok(g.faces[k], `少了一張臉：${k}`); assert.deepEqual(Object.keys(g.faces).filter((k) => !used(g).includes(k)), [], "用不到的臉不用畫");
  assert.ok(Object.keys(g.faces).every((k) => /^f[0-9a-z]+$/.test(k)), "代號會拿去當檔名");
  const home = p.view("overview"); assert.equal(g.wait.n, home.inbox); assert.equal(g.wait.n, p.view("needs", { only: "all" }).list.length); assert.equal(g.run.n, home.tiles.find((t) => t.id === "running").n);
  assert.ok(g.wait.rows.length > 0 && g.wait.rows.length <= 5); assert.ok(g.run.rows.length > 0 && g.run.rows.length <= 3); assert.ok(g.run.rows.every((w) => w.crew.length > 0 && w.crew.length <= 5));
  for (const r of g.wait.rows) assert.match(r.sub, /(等你同意|卡住了)$/); assert.ok(g.demo); p.off();
});

test("存好以後放著看也不會錯：不寫幾分鐘前、還要多久；顏色每一頁都有", async () => {
  const p = await open(), g = p.view("glance"), said = texts({ ...g, theme: null, faces: null });
  assert.deepEqual(said.filter((t) => /(分鐘|小時)前|剛剛|還要|預計|大約|約 ?\d/.test(t)), []);
  for (const x of ["cover", "lemon", "sky", "pink", "alt"]) for (const y of ["-pg", "", "-ink"]) assert.match(g.theme.v[`--${x}${y}`], /^#[0-9a-f]{6}$/i, `${x}${y}`);
  assert.equal(g.at % 60000, 0, "一分鐘裡面看幾次都一樣，畫面不用一直重畫"); p.off();
});

test("每天做的四件：代號跟 Swift 的 Chore 一樣；按了就去，再按一次不會排兩次；沒有這件會老實說", async () => {
  const p = await open(), ids = () => p.view("glance").chores.map((c) => c.id), one = (id) => p.view("glance").chores.find((c) => c.id === id);
  const cases = /enum Chore: String, AppEnum \{\s*case ([a-z, ]+)/.exec(swift("QBIGlance/Glance.swift"))[1].split(",").map((x) => x.trim()); assert.deepEqual([...ids()].sort(), [...cases].sort());
  for (const id of cases) assert.equal(await p.act("everyNow", { id }), true, id); for (const id of cases) assert.ok(one(id).busy, id);
  const tasks = () => p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks).length, n = tasks(); assert.equal(await p.act("everyNow", { id: "patrol" }), true); assert.equal(tasks(), n);
  assert.equal(await p.act("everyNow", { id: "沒有這件" }), false); assert.equal(await p.act("glanceSync"), true); assert.deepEqual(p.errors(), []); p.off();
});

test("小工具點了會去的地方，QBI bot 都認得；連結先分清楚是誰叫的，才輪得到 bot 做事（knock.test.mjs）", () => {
  const spots = /enum Spot: String, AppEnum \{\s*case ([a-z, ]+)/.exec(swift("QBIGlance/Glance.swift"))[1].split(",").map((x) => x.trim()), app = swift("QBI/QBIApp.swift"), hey = swift("QBI/Voice/Hey.swift");
  for (const s of spots) assert.ok(app.includes(`case .spot(.${s})`), s);
  const link = /static func link\(_ url: URL\) \{[\s\S]*?\n {4}\}\n/.exec(hey)[0]; assert.ok(link.includes("switch Knock(url, pass: Slate.pass()) {")); assert.deepEqual(link.split("\n").filter((l) => l.includes(".chore(")).map((l) => l.trim().slice(0, 9)), ["case .go("], "別的 app、網頁也叫得出這種連結");
  assert.match(swift("Config/QBI-Info.plist"), /<string>qbibot<\/string>/); assert.ok(swift("Config/QBI-Info.plist").includes("<string>tw.zoare.qbibot.refresh</string>"), "背後看一下的代號（Shared/Keeper.swift 的 look）沒寫進 Info.plist");
  for (const f of ["QBI", "QBIWidgets"]) assert.ok(swift(`Config/${f}.entitlements`).includes("group.tw.zoare.qbibot"), f);
});
