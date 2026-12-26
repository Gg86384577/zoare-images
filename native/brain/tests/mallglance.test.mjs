// 商城小工具看的那一份：放得進 Swift、照片一張都不少；桌面上旁邊的人也看得到，所以不寫金額和訂單編號；登出就清乾淨。
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";
import { clock } from "./clock.mjs";
import { structs, misfit } from "./swift.mjs";
import { server, HOST, PEN } from "./server.mjs";

clock("14:00");
console.log = () => {};                       // 伺服器自己的記錄
const IOS = new URL("../../ios/", import.meta.url), at = (f) => fileURLToPath(new URL(f, IOS)), swift = (f) => readFileSync(new URL(f, IOS), "utf8");
const ALL = structs(at("Common"), at("Shared"), at("ZoareGlance"), at("Zoare"));
const demo = async () => { const p = phone(); await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot(); return p; };
const used = (g) => [...g.rows.flatMap((r) => r.shots), ...g.soon.map((x) => x.shot)], said = (g) => g.rows.flatMap((r) => [r.tag, r.title, r.sub]);

test("示範：放得進小工具的 struct、照片一張都不少；跟「我的」看到的是同一批貨，要他處理的排最前面", async () => {
  const p = await demo(), g = p.view("glance"), me = p.view("me");
  assert.deepEqual(misfit(ALL, "Glance", g), []); assert.deepEqual(misfit(ALL, "[String: Shot]", g.shots), [], "app 存照片的時候要看這幾樣（Zoare/Snaps.swift）");
  assert.deepEqual([...new Set(used(g))].sort(), Object.keys(g.shots).sort(), "用到的都有，用不到的不要做"); assert.ok(used(g).every((k) => /^f[0-9a-z]+$/.test(k)), "代號會拿去當檔名");
  assert.equal(g.rows.length, 6); assert.equal(g.todo, me.unpaid.length + me.ships.filter((s) => s.need).length); assert.equal(g.rows.length + g.more, me.pools.length + me.unpaid.length + me.ships.length);
  const need = g.rows.map((r) => r.need); assert.deepEqual(need, [...need].sort((a, b) => b - a)); assert.ok(need[0]);
  for (const r of g.rows) { assert.equal(r.date, /^\d/.test(r.title) && r.pct === null, r.title); assert.ok(r.tag && r.title && r.sub, JSON.stringify(r)); }
  p.off();
});

test("放在桌面上給旁邊的人看到也沒關係：沒有金額、沒有訂單編號；放久了也不會變成錯的", async () => {
  const p = await demo();
  for (const id of ["", "gen", "vip"]) {
    if (id) await p.act("tier", { id });
    const g = p.view("glance"); assert.deepEqual(said(g).filter((t) => /NT\$|\$|元|Z[A-Z]\d{6}/.test(t)), []); assert.deepEqual(said(g).filter((t) => /還有 ?\d+ ?天|\d+ ?天後|今天|明天|剛剛|(分鐘|小時)前/.test(t)), []);
    assert.equal(g.at % 60000, 0);
    // 快結單：最快的在前面、都還沒過、價格是他這個等級的
    assert.ok(g.soon.length >= 3); const ends = g.soon.map((x) => x.end); assert.deepEqual(ends, [...ends].sort((a, b) => a - b)); assert.ok(ends[0] > Date.now());
    for (const x of g.soon.slice(0, 3)) assert.equal(x.n, p.view("product", { id: x.id }).price, x.name);
  }
  for (const x of ["cover", "lemon", "sky", "pink", "alt"]) for (const y of ["-pg", "", "-ink"]) assert.match(p.view("glance").theme.v[`--${x}${y}`], /^#[0-9a-f]{6}$/i, `${x}${y}`);
  p.off();
});

test("登出：只剩顏色，上一個人的訂單、照片、看得到的價格都不留", async () => {
  const p = await demo(), g = p.view("glance", { out: true });
  assert.deepEqual([g.out, g.rows, g.soon, g.shots, g.todo, g.more, g.any], [true, [], [], {}, 0, 0, false]); assert.deepEqual(misfit(ALL, "Glance", g), []);
  assert.deepEqual(Object.keys(g).sort(), Object.keys(p.view("glance")).sort(), "少一格，小工具就打不開這一份"); p.off();
  const keep = swift("Shared/Keeper.swift"), app = swift("Zoare/ZoareApp.swift"); assert.match(keep, /case \.login\(let o\): return o\.offline\.isEmpty \? \["out": true\] : nil/); assert.match(app, /if case \.login = now \{ Task \{ await Keeper\.keep\(shell\) \} \}/);
});

test("點了會打開對的那一頁；連結只會打開頁面，亂寫的編號不理", async () => {
  const p = await demo(), g = p.view("glance"), way = swift("ZoareGlance/Glance.swift"), pages = swift("Zoare/Pages.swift"), go = (q) => p.act("land", { query: "?" + q });
  const kinds = [...way.matchAll(/at=([a-z]+)/g)].map((m) => m[1]); assert.deepEqual([...new Set(kinds)].sort(), ["closing", "me", "order"]);
  for (const k of new Set(kinds)) { const to = await go(`at=${k}`); assert.ok(pages.includes(`case "${to.route}":`), k); assert.deepEqual(Object.keys(to).sort(), ["params", "route"]); }
  for (const r of g.rows.filter((x) => x.order)) { const to = await go(`at=order&id=${r.order}`); assert.deepEqual(to, { route: "order", params: { id: r.order } }); assert.ok(!p.view("order", { id: r.order }).gone); }
  assert.deepEqual(await go("at=order"), { route: "orders", params: { status: "doing" } }); assert.deepEqual(await go("at=order&id=../../x"), { route: "orders", params: { status: "doing" } });
  for (const x of g.soon) assert.deepEqual(await go(`p=${x.id}`), { route: "product", params: { id: x.id } }); for (const q of ["at=pay&id=1", "at=constructor", "at=", ""]) assert.equal(await go(q), null, q);
  assert.deepEqual(p.errors(), []); p.off();
});

test("接上真的伺服器：下單了就在上面；在背後看一下只問訂單，商品才剛拿過就不再拿；斷線也不會壞；登出後什麼都沒有", async () => {
  const s = server(), kept = { zo_t: await s.token() }, p = phone({ kept, conf: { live: HOST }, net: s.net });
  assert.equal((await p.boot()).login, false); const g0 = p.view("glance"); assert.deepEqual([g0.demo, g0.rows.length, g0.any], [false, 0, false]);
  await p.act("cartAdd", { id: PEN, qty: 6 }); const o = await p.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" });
  const g1 = p.view("glance"); assert.equal(g1.rows.length, 1, JSON.stringify(o)); assert.deepEqual([g1.rows[0].title, g1.rows[0].need, g1.todo], ["等你付款", true, 1]); assert.deepEqual(misfit(ALL, "Glance", g1), []);
  s.asked.length = 0; assert.equal(await p.act("glanceSync"), true); assert.ok(s.asked.includes("/shop/app"), s.asked.join()); assert.ok(!s.asked.includes("/shop/catalog"), "那一包比較大，剛拿過就不用再拿");
  s.how = () => "dead"; assert.equal(await p.act("glanceSync"), true); assert.equal(p.view("glance").rows.length, 1, "連不上就留著上一份"); s.how = () => "";
  await p.act("leave"); assert.equal((await p.boot()).login, true); const g2 = p.view("glance", { out: true }); assert.deepEqual([g2.rows, g2.soon, g2.shots], [[], [], {}]); p.off();
});

test("app 和小工具在同一個資料夾拿東西；背後更新的代號、字型都寫好了", () => {
  const pbx = swift("Zoare.xcodeproj/project.pbxproj"), ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([\w.]+);/g)].map((m) => m[1]);
  for (const [app, id] of [["Zoare", "tw.zoare.mall"], ["QBI", "tw.zoare.qbibot"]]) {
    assert.ok(ids.includes(id) && ids.includes(`${id}.widgets`), "小工具的代號要接在 app 的後面");
    for (const f of [app, `${app}Widgets`]) { assert.ok(swift(`Config/${f}.entitlements`).includes(`<string>group.${id}</string>`), f); assert.ok(pbx.includes(`CODE_SIGN_ENTITLEMENTS = "Config/${f}.entitlements";`), f); }
    const info = swift(`Config/${app}-Info.plist`); assert.ok(info.includes(`<string>${id}.refresh</string>`), app); assert.match(info, /<key>UIBackgroundModes<\/key>\s*<array>\s*<string>fetch<\/string>/);
    const small = swift(`Config/${app}Widgets-Info.plist`); assert.ok(small.includes("com.apple.widgetkit-extension")); for (const [, font] of small.matchAll(/<string>([\w-]+\.ttf)<\/string>/g)) assert.ok(existsSync(at(`Common/Fonts/${font}`)), font);
  }
  assert.match(swift("Shared/Keeper.swift"), /static let look = "\\\(Bundle\.main\.bundleIdentifier \?\? "app"\)\.refresh"/);
});
