// 商品檔的內部欄位鎖起來以後：客人看到的、訂單記下的，跟鎖之前一模一樣；打不開的時候商城照樣開得了；鑰匙不會跑出去
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newPair, seal, open, takeOut, putBack, addBox, openLock, ensureKey, lockKey, hasFields, forget } from "./catalog-lock.js";
import { sign } from "./shop.js";

const UID = "U" + "c".repeat(32), OWNER = "U" + "d".repeat(32), copy = (x) => JSON.parse(JSON.stringify(x));
// 真的商品檔裡有的每一種寫法都放一款；230456 這個品番兩家都有，價格不一樣
const PLAIN = [
  { b: "309 三麗鷗", n: "三麗鷗 娃娃 S", code: "230456", jan: "4900000000001", pack: "12 個起（6）", moq: "12", st: "", g: 1, v: 1, pb: { c: "JPY", y: 1200, d: 0.8, cd: 0.7 }, img: "https://img.test/1.jpg" },
  { b: "Kamio 史努比", n: "史努比 筆袋", code: "230456", jan: "4900000000002", pack: "6 個起", moq: "6", st: "", g: 1, v: 1, pb: { c: "JPY", y: 800, d: 0.6 } },
  { b: "日本現貨 雜貨", n: "日本現貨 杯子", code: "J-3", pack: "1 個起", moq: "1", st: "現貨", g: 1, v: 1, pb: { c: "JPY", a: 900 } },
  { b: "中國現貨 娃娃", n: "中國現貨 娃娃", code: "C-4", pack: "1 個起", moq: "1", st: "現貨", g: 1, v: 1, pb: { c: "CNY", a: 25.5 } },
  { b: "Kamio 盲盒", n: "盲盒 一中盒", code: "C-5", pack: "盲盒 8 個", moq: "8", st: "現貨", g: 1, v: 1, pb: { c: "CNY", a: 312, n: 8 } },
  { b: "韓國選品", n: "韓國 髮夾", code: "K-6", pack: "1 個起", moq: "1", st: "現貨", org: "kr", g: 1, v: 1, pb: { c: "CNY", a: 9 } },
  { b: "跳樓大拍賣", n: "限量 吊飾", code: "S-7", pack: "1 個起", moq: "1", st: "現貨・限量", clr: 1, stk: 50, g: 150, v: 150, c0: 90 },
  { b: "標誌 寶可夢", n: "皮卡丘 鑰匙扣", jan: "4900000000008", pack: "3 個起", moq: "3", st: "", g: 1, v: 1, pb: { c: "JPY", y: 700, d: 0.7 } },
  { b: "其他", n: "還沒定價的", code: "Q-9", st: "", inq: true, pack: "", g: 0, v: 0 },
  { b: "韓國選品", n: "固定價的 帽子", code: "K-10", pack: "1 個起", moq: "1", st: "現貨", org: "kr", g: 400, v: 370 },
];
const pair = await newPair(), RATES = { JPY: 0.2082, CNY: 4.955, date: "2099-01-01" };
const RULES = { tax: 1.1, g: [0.4, 10, 90], v: [0.2, 5, 60], real: 0.8, few: 40000 }; // 編的：計價的數字以後只放在鎖裡，測試不靠程式裡寫的那一組
// 檔案裡本來就有上次算好的價格：跟真的一樣，先照同一天的匯率算好放著
const lockUp = async (items, rules) => { const L = copy(items), base = {}; for (const it of L) takeOut(it, base); return { L, text: JSON.stringify({ v: 1, key: pair.pub, box: [await seal(pair.pub, { base, ...(rules ? { rules } : {}) })] }) }; };

// 每次都當成剛開機：整組程式重新載入一份
registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx), m = /[?&]fresh=(\d+)/.exec(ctx.parentURL || ""); return m && spec.startsWith(".") ? { ...r, url: r.url + "?fresh=" + m[1] } : r; } });
let nth = 0;
async function boot({ items, lock = null, kv = {} }) {
  const m = new Map(Object.entries({ owner: OWNER, bank: "測試銀行 000", rates: JSON.stringify(RATES), catkey: JSON.stringify({ ...pair, at: "2099-01-01" }), ["tier:" + UID]: "vip", ["tx:" + UID]: String(Date.now() + 20 * 864e5), ["wn:" + UID]: "小明", ...kv }));
  const get = async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null);
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "t", SESSIONS: { get, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const net = { lock, sent: [], asked: 0 }, jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
  const fake = async (u, o) => {
    u = String(u && u.url || u);
    if (u.endsWith("/catalog.json")) return new Response(JSON.stringify(items));
    if (u.endsWith("/catalog.lock")) { net.asked++; if (net.lock === "斷線") throw new TypeError("network"); return typeof net.lock === "string" ? new Response(net.lock) : new Response("404", { status: net.lock || 404 }); }
    if (u.includes("api.line.me")) { if (o && o.body) net.sent.push(JSON.parse(o.body)); return Response.json({ displayName: "小明" }); }
    return new Response("404", { status: 404 });
  };
  const { default: worker } = await import("./worker.js?fresh=" + ++nth), was = globalThis.fetch;
  (await import("./catalog-lock.js?fresh=" + nth)).usePrice(RULES);
  const run = async (fn) => { const say = console.log; console.log = () => {}; globalThis.fetch = fake; try { const r = await fn(); await Promise.all(jobs.splice(0)); return r; } finally { globalThis.fetch = was; console.log = say; } };
  const hit = (path, init) => run(() => worker.fetch(new Request("https://x" + path, init), env, ctx));
  return { m, env, net, hit, cron: () => run(async () => { await worker.scheduled({}, env, ctx); await Promise.all(jobs.splice(0)); }), list: async () => (await hit("/shop/catalog")).json(),
    order: async (items) => { const r = await (await hit("/shop/order", { method: "POST", body: JSON.stringify({ t: UID + "." + (await sign(env, UID)), items, plat: "jp", form: { name: "小明", phone: "0900000000", addr: "測試門市" } }) })).json(); assert.equal(r.ok, true, r.error); return JSON.parse(m.get("o:" + r.id)); } };
}

test("鎖之前、鎖之後：客人看到的清單一個字都不差，訂單記下來的也一樣", async () => {
  const { L, text } = await lockUp(PLAIN);
  assert.ok(!L.some(hasFields)); assert.doesNotMatch(JSON.stringify(L), /"pb"|"c0"|"cd"/);
  const a = await boot({ items: PLAIN }), b = await boot({ items: L, lock: text });
  const la = await a.list(), lb = await b.list();
  assert.deepEqual(lb, la); assert.equal(la.length >= PLAIN.length, true);
  assert.deepEqual(la.slice(0, 7).map((x) => x.o), ["jp", "jp", "jp", "cn", "cn", "kr", "jp"], "出貨國沒有變");
  assert.ok(la[0].su && lb[0].su === la[0].su, "少量叫貨的選項還在");
  assert.ok(la[0].g > 100 && la[0].g !== la[1].g, "同一個品番、不同貨源，各算各的");
  const pick = [0, 1, 3, 6].map((i) => ({ k: la[i].k, q: 48 })).concat({ k: la[0].k + "|S", q: 6 });
  const oa = await a.order(pick), ob = await b.order(pick), lines = (o) => o.lines.map((l) => [l.k, l.q, l.price, l.cost, l.rc, l.org]);
  assert.deepEqual(lines(ob), lines(oa)); assert.equal(oa.total, ob.total); assert.ok(oa.lines[0].cost > 0 && oa.lines[0].rc < oa.lines[0].cost);
  assert.ok([...b.m.keys()].some((k) => k.startsWith("slimc5:")), "正常的時候清單有存起來");
});

test("還沒上鎖的商品檔（旁邊沒有鎖）：照原本的做，不會一直重試", async () => {
  const s = await boot({ items: PLAIN }); await s.list(); await s.list(); assert.equal(s.net.asked, 1);
  assert.ok([...s.m.keys()].some((k) => k.startsWith("slimc5:")));
});

test("鎖打不開：商城照樣開，價格用檔案裡上次算好的，也不把這份清單存起來；過一分鐘自己好", async () => {
  const good = await (await boot({ items: PLAIN })).list(), priced = copy(PLAIN); // 檔案裡放著上次算好的價格
  for (const it of priced) { const x = good.find((y) => y.n === it.n); if (x && !it.inq) { it.g = x.g; it.v = x.v; } }
  const { L, text } = await lockUp(priced), other = await newPair(), foreign = JSON.stringify({ v: 1, key: other.pub, box: [] });
  const now = Date.now; let shift = 0; Date.now = () => now() + shift;
  try {
    for (const bad of ["斷線", 500, 404, "壞掉的檔", foreign]) {
      const s = await boot({ items: L, lock: bad }), first = await s.list();
      assert.deepEqual(first.map((x) => [x.n, x.g, x.v, x.o]), good.map((x) => [x.n, x.g, x.v, x.o]), String(bad));
      assert.ok(!first.some((x) => x.su), "算不出成本的時候，先不給選少量");
      assert.ok(![...s.m.keys()].some((k) => k.startsWith("slimc5:")), "備用的清單不存：" + bad);
      s.net.lock = text; await s.list(); assert.equal(s.net.asked, 1, "一分鐘內不重試");
      shift += 61e3; assert.deepEqual(await s.list(), good, "過一分鐘就好了"); shift = 0;
      assert.ok([...s.m.keys()].some((k) => k.startsWith("slimc5:")));
    }
  } finally { Date.now = now; }
});

test("計價的數字以鎖裡的為準", async () => {
  const { L, text } = await lockUp(PLAIN, { g: [0.5, 10, 9000], v: [0.4, 10, 9000] }), a = await (await boot({ items: PLAIN })).list(), b = await (await boot({ items: L, lock: text })).list();
  assert.ok(b[0].g > a[0].g && b[0].v > a[0].v); assert.equal(b[6].g, 150, "固定價的不受影響");
});

test("排程做鑰匙：只做一次，以後永遠是同一把；網址只給上鎖的那一半", async () => {
  const s = await boot({ items: PLAIN, kv: { catkey: "" } }); s.m.delete("catkey");
  assert.equal((await s.hit("/lock-key")).status, 503, "還沒有鑰匙");
  await s.cron(); const kept = s.m.get("catkey"), p = JSON.parse(kept); assert.ok(p.pub && p.jwk.d);
  await s.cron(); assert.equal(s.m.get("catkey"), kept);
  const r = await s.hit("/lock-key"), t = await r.text(), j = JSON.parse(t);
  assert.equal(j.key, p.pub); assert.equal(j.open, 8); assert.equal(j.plain, 8); assert.ok(!t.includes(p.jwk.d) && !/jwk|"d"/.test(t));
  forget(); const kv = new Map(), env = { SESSIONS: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  assert.equal(await lockKey(env), null); assert.equal(await ensureKey(env), true); assert.equal(await ensureKey(env), false); const one = kv.get("catkey"); forget(); assert.equal(await ensureKey(env), false); assert.equal(kv.get("catkey"), one); forget();
});

test("連續半小時打不開：傳一句給老闆，一天一次；好了就不再傳", async () => {
  const { L } = await lockUp(PLAIN), s = await boot({ items: L, lock: 500 });
  for (let i = 0; i < 9; i++) await s.cron();
  const told = () => s.net.sent.filter((x) => JSON.stringify(x).includes("catalog.lock")); assert.equal(told().length, 1); assert.equal(told()[0].to, OWNER);
});

test("進價表：只有老闆的後台連結打得開", async () => {
  const { L, text } = await lockUp([...PLAIN, { b: "Kamio 文具", n: '=壞公式,"引號"', code: "X-1", pack: "1 個起", st: "", g: 1, v: 1, pb: { c: "JPY", y: 100, d: 0.5 } }]), s = await boot({ items: L, lock: text });
  const t = async (u) => u + "." + (await sign(s.env, "admin:" + u)), at = async (u, p) => s.hit(p + "?t=" + (await t(u)));
  for (const p of ["/admin/api/cost", "/admin/api/cost.csv"]) { assert.equal((await at(UID, p)).status, 401); assert.equal((await s.hit(p)).status, 401); }
  const j = await (await at(OWNER, "/admin/api/cost")).json(); assert.equal(j.open, 9); assert.equal(j.plain, 0);
  const r = await at(OWNER, "/admin/api/cost.csv"), csv = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await r.arrayBuffer()), rows = csv.split("\r\n");
  assert.match(r.headers.get("content-disposition"), /attachment/); assert.equal(csv.charCodeAt(0), 0xfeff); assert.equal(rows.length, PLAIN.length + 2);
  assert.match(rows[1], /^309 三麗鷗,三麗鷗 娃娃 S,230456,4900000000001,日幣,1200,0\.8,0\.7,,220,/);
  assert.match(csv, /"'=壞公式,""引號"""/, "品名不會被當成公式");
});

test("一包一包加：後面的蓋掉前面的，寫 null 就是拿掉；包數多了只開新加的", async () => {
  const kv = new Map([["catkey", JSON.stringify(pair)]]); let writes = 0; const env = { SESSIONS: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { writes++; kv.set(k, v); } } };
  const box = [], text = () => JSON.stringify({ v: 1, key: pair.pub, box }), add = async (d) => { box.push(await seal(pair.pub, d)); };
  await add({ base: { 甲: { 1: { c: "JPY", a: 1 }, 2: { c: "JPY", a: 2 } } }, rules: { g: [1, 1, 1] }, notes: "第一版" }); await add({ base: { 甲: { 1: { c: "JPY", a: 9 }, 2: null }, 乙: { 1: { c0: 5 } } }, notes: "第二版" });
  forget(); let b = await openLock(env, text()); assert.deepEqual(b, { base: { 甲: { 1: { c: "JPY", a: 9 } }, 乙: { 1: { c0: 5 } } }, rules: { g: [1, 1, 1] }, notes: "第二版" }); assert.equal(writes, 0);
  for (let i = 0; i < 8; i++) await add({ base: { 丙: { [i]: { c0: i + 1 } } } });
  const old = text(); forget(); b = await openLock(env, old); assert.equal(Object.keys(b.base.丙).length, 8); assert.equal(writes, 1); const full = copy(b);
  // 前面的包就算壞掉了，開過的還在：代表真的只開新加的那一包
  await add({ base: { 丁: { 1: { c0: 1 } } } }); const ok = text(); forget(); b = await openLock(env, ok); assert.deepEqual(b, { ...full, base: { ...full.base, 丁: { 1: { c0: 1 } } } }); assert.equal(writes, 2);
  forget(); assert.deepEqual(await openLock(env, old), full, "還在跑舊版的那一台，讀到的是舊的"); assert.equal(writes, 2, "也不會把新的蓋掉");
  kv.delete("catbook"); forget(); assert.deepEqual(await openLock(env, ok), b, "存的那一份不見了，就從頭開"); forget();
});

test("鎖好的內容被改過、不是這把鑰匙的，都打不開", async () => {
  const box = await seal(pair.pub, { base: { 甲: { 1: { c0: 5 } } } }), other = await newPair(); assert.deepEqual(await open(pair, box), { base: { 甲: { 1: { c0: 5 } } } });
  await assert.rejects(open(other, box)); await assert.rejects(open({ ...other, pub: pair.pub }, box));
  const flip = (s, i) => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1); for (const i of [0, 1, 2]) { const x = [...box]; x[i] = flip(x[i], 6); await assert.rejects(open(pair, x)); }
  const book = addBox({ base: {} }, JSON.parse('{"base":{"__proto__":{"x":{"c0":1}},"constructor":{"name":{"c0":2}}}}')); assert.equal({}.x, undefined); assert.equal(putBack([{ b: "toString", n: "name" }], book), 0);
});

test("維護工具：收好、再跑一次不變、改價、拿掉、只檢查", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lock-")), at = (f) => join(dir, f), read = () => JSON.parse(readFileSync(at("catalog.json"), "utf8"));
  const run = (...a) => { try { return [0, execFileSync(process.execPath, ["tools/lock-catalog.mjs", "--dir", dir, ...a], { encoding: "utf8" })]; } catch (e) { return [e.status, e.stdout]; } };
  const book = async () => { const env = { SESSIONS: { get: async (k) => (k === "catkey" ? JSON.stringify(pair) : null), put: async () => {} } }; forget(); const b = await openLock(env, readFileSync(at("catalog.lock"), "utf8")); forget(); return b; };
  try {
    const was = JSON.stringify(PLAIN); writeFileSync(at("catalog.json"), was);
    assert.match(run()[1], /還沒有 catalog\.lock/); assert.equal(readFileSync(at("catalog.json"), "utf8"), was); assert.ok(!existsSync(at("catalog.lock")), "沒有鑰匙之前什麼都不動");
    writeFileSync(at("n.txt"), "計價說明\n"); assert.match(run("--key", pair.pub, "--notes", at("n.txt"))[1], /8 款、計價說明/);
    const once = [readFileSync(at("catalog.json"), "utf8"), readFileSync(at("catalog.lock"), "utf8")]; assert.ok(!read().some(hasFields)); assert.equal(read()[3].org, "cn"); assert.equal(read()[0].org, undefined); assert.equal(read()[5].org, "kr");
    assert.match(run()[1], /沒有要收的/); assert.deepEqual([readFileSync(at("catalog.json"), "utf8"), readFileSync(at("catalog.lock"), "utf8")], once); assert.equal(run("--check")[0], 0);
    // 放回去就是原本的樣子
    const L = read(); putBack(L, await book()); assert.deepEqual(L.map(({ org, ...x }) => x), PLAIN.map(({ org, ...x }) => x));
    const now = read(); now[1].pb = { c: "JPY", y: 999, d: 0.6 }; now[2].pb = null; now.push({ b: "新貨源", n: "新的", code: "N-1", g: 1, v: 1, pb: { c: "CNY", a: 3 } }); writeFileSync(at("catalog.json"), JSON.stringify(now));
    assert.equal(run("--check")[0], 1); assert.match(run()[1], /3 款/); const b = await book();
    assert.equal(b.base["Kamio 史努比"]["230456"].y, 999); assert.equal(b.base["309 三麗鷗"]["230456"].y, 1200); assert.equal(b.base["日本現貨 雜貨"]["J-3"], undefined); assert.equal(b.base["新貨源"]["N-1"].a, 3); assert.equal(b.notes, "計價說明"); assert.equal(read().at(-1).org, "cn");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("放在這裡的商品檔：上鎖以後，不公開的欄位不能再出現", () => {
  if (!existsSync("catalog.lock")) return; // 還沒上鎖
  assert.equal(JSON.parse(readFileSync("catalog.json", "utf8")).filter(hasFields).length, 0, "跑一次 node tools/lock-catalog.mjs");
});
