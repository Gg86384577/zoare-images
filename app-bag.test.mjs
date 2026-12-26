// 搬家的伺服器那一半：只有本人放得進去、拿得到；拿走就刪；大的不會被小的蓋掉；太大、太多次、額度滿了都講清楚，不會佔掉訂單要用的額度
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { handleBag, BAG } from "./app-bag.js";
import { tally, tallyReset } from "./app-tally.js";
import { handleAppApi } from "./app-live.js";
import { handleAdmin, adminLink } from "./admin.js";
import { sign } from "./shop.js";

const UID = "U" + "a".repeat(32), YOU = "U" + "b".repeat(32), OWNER = "U" + "c".repeat(32), NOW = Date.UTC(2026, 11, 25, 3);
console.log = console.error;
beforeEach(() => tallyReset());
function setup() {
  const m = new Map([["owner", OWNER]]), meta = new Map(), puts = [], dels = [];
  const text = async (v) => (typeof v === "string" ? v : new Response(v).text()), open = (v, how) => (v != null && how === "stream" ? new Response(v).body : v);
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k, how) => open(m.get(k) ?? null, how), getWithMetadata: async (k, how) => ({ value: open(m.get(k) ?? null, how), metadata: meta.get(k) || null }),
    put: async (k, v, o) => { if (env.full) throw new Error("KV put() limit exceeded for the day."); puts.push([k, o]); m.set(k, await text(v)); meta.set(k, o?.metadata || null); }, delete: async (k) => { dels.push(k); m.delete(k); meta.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
  const deps = { lineApi: async () => ({ ok: true }), loadCatalog: async () => [], displayName: async () => "", isExpired: () => false };
  const token = async (uid) => `${uid}.${await sign(env, uid)}`;
  const shop = async (method, uid, body, { q = "", ...more } = {}) => handleAppApi(new Request("https://x/shop/bag" + q, { method, headers: { ...(uid ? { "x-shop": await token(uid) } : {}), ...(body ? { "content-length": String(Buffer.byteLength(body)) } : {}), ...more }, ...(body ? { body } : {}) }), env, {}, deps);
  /** 不管登入，直接叫；時間自己給 */
  const at = async (now, method, q = "", body = null, kind = "shop", uid = UID) => { const r = await handleBag(new Request("https://x/shop/bag" + q, { method, headers: body ? { "content-length": String(Buffer.byteLength(body)) } : {}, ...(body ? { body } : {}) }), env, kind, uid, now); return { status: r.status, at: Number(r.headers.get("x-bag-at")) || 0, data: await r.json() }; };
  return { m, env, deps, puts, dels, token, shop, at };
}

test("放進去、拿出來、丟掉：原封不動；只放三天；別人拿不到", async () => {
  const s = setup(), body = JSON.stringify({ v: 1, box: { a: "小美選物" } }), t0 = Date.now();
  let r = await s.shop("POST", UID, body); const made = await r.json(); assert.equal(r.status, 200); assert.equal(made.ok, true); assert.ok(made.at >= t0 && made.at <= Date.now());
  assert.deepEqual(s.puts, [[`bag:shop:${UID}`, { expirationTtl: 3 * 86400, metadata: { at: made.at, main: false } }]]);
  r = await s.shop("GET", UID); assert.equal(await r.text(), body); assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.equal(r.headers.get("x-bag-at"), String(made.at));
  assert.deepEqual(await (await s.shop("GET", YOU)).json(), { ok: true }, "別人登入：什麼都沒有"); await s.shop("DELETE", YOU); assert.ok(s.m.has(`bag:shop:${UID}`), "別人刪不掉"); assert.deepEqual(s.dels, [], "沒有東西就不用真的去刪（刪一次也算額度）");
  assert.deepEqual(await (await s.shop("DELETE", UID)).json(), { ok: true }); assert.deepEqual(await (await s.shop("GET", UID)).json(), { ok: true }); assert.equal(s.dels.length, 1);
});

test("沒登入、亂編的代號、別人的簽名：都進不來", async () => {
  const s = setup(), good = await s.token(UID); s.m.set(`bag:shop:${UID}`, "{}"); s.m.set(`bag:mall:${UID}`, "{}");
  for (const t of ["", "x", UID, `${UID}.aaaa`, good.replace(UID, YOU)]) for (const q of ["", "&for=mall"]) for (const method of ["GET", "POST", "DELETE"]) { const r = await handleAppApi(new Request("https://x/shop/bag?t=" + good + q, { method, headers: { "x-shop": t }, ...(method === "POST" ? { body: "{}" } : {}) }), s.env, {}, s.deps); assert.equal(r.status, 401, method + t); }
  assert.ok(s.m.has(`bag:shop:${UID}`) && s.m.has(`bag:mall:${UID}`)); assert.equal(s.puts.length, 0);
});

test("老闆的調度台：只有老闆的鑰匙可以；客人的代號不行；跟商城的分開放", async () => {
  const s = setup(), key = new URL(await adminLink(s.env, OWNER)).searchParams.get("t"), body = JSON.stringify({ v: 1, box: {} });
  const call = (method, t, b) => handleAdmin(new Request("https://x/admin/api/bag?main=1", { method, headers: { "x-admin": t, ...(b ? { "content-length": String(b.length) } : {}) }, ...(b ? { body: b } : {}) }), s.env, {}, s.deps);
  assert.equal((await (await call("POST", key, body)).json()).ok, true); assert.deepEqual([...s.m.keys()].filter((k) => k.startsWith("bag:")), [`bag:desk:${OWNER}`]); assert.equal(await (await call("GET", key)).text(), body);
  for (const t of [await s.token(OWNER), await s.token(UID), new URL(await adminLink(s.env, UID)).searchParams.get("t"), ""]) assert.equal((await call("GET", t)).status, 401, t.slice(0, 6));
});

test("店家按「搬到別支手機」的那一包另外放：舊手機自己的 app 打開，不會先拿走、不會蓋掉", async () => {
  const s = setup();
  await s.shop("POST", UID, '{"a":1}', { q: "?for=mall&main=1" }); assert.deepEqual([...s.m.keys()].filter((k) => k.startsWith("bag:")), [`bag:mall:${UID}`]);
  assert.deepEqual(await (await s.shop("GET", UID)).json(), { ok: true }, "自己的 app 看的是另外一包"); await s.shop("POST", UID, '{"b":1}'); await s.shop("DELETE", UID);
  assert.deepEqual(await (await s.shop("GET", UID, null, { q: "?for=mall" })).json(), { a: 1 });
});

test("有商城的那一包，不會被別的瀏覽器只有購物車的蓋掉；同一支手機自己的可以換；都有商城就用新的", async () => {
  const s = setup(), key = `bag:shop:${UID}`;
  const a = await s.at(NOW, "POST", "?main=1", '{"mall":1}'); assert.deepEqual(a.data, { ok: true, at: NOW });
  assert.deepEqual((await s.at(NOW + 1e3, "POST", "", '{"cart":1}')).data, { ok: true, kept: true }, "別的瀏覽器：留著有商城的那一包"); assert.equal(s.m.get(key), '{"mall":1}'); assert.equal(s.puts.length, 1);
  assert.equal((await s.at(NOW + 1e3, "POST", `?was=${NOW - 5}`, '{"cart":1}')).data.kept, true, "他放的早就被換掉了：一樣不能蓋");
  assert.deepEqual((await s.at(NOW + 2e3, "POST", `?was=${NOW}`, '{"cart":2}')).data, { ok: true, at: NOW + 2e3 }, "就是他自己放的：商城剛清掉，換成新的"); assert.equal(s.m.get(key), '{"cart":2}');
  await s.at(NOW + 3e3, "POST", "?main=1", '{"mall":2}'); await s.at(NOW + 4e3, "POST", "?main=1", '{"mall":3}'); assert.equal(s.m.get(key), '{"mall":3}');
  // 只有購物車的，隨時可以換
  const p = setup(); await p.at(NOW, "POST", "", "{}"); await p.at(NOW + 1, "POST", "", '{"cart":9}'); assert.equal(p.m.get(key), '{"cart":9}');
});

test("看過的不用再給；只丟指定的那一包，後來又放了新的不會被刪掉", async () => {
  const s = setup(); await s.at(NOW, "POST", "", '{"n":1}');
  assert.deepEqual((await s.at(NOW, "GET", `?since=${NOW}`)).data, { ok: true }); assert.deepEqual((await s.at(NOW, "GET", `?since=${NOW - 1}`)).data, { n: 1 }); assert.equal((await s.at(NOW, "GET")).at, NOW);
  await s.at(NOW + 5e3, "POST", "", '{"n":2}'); await s.at(NOW, "DELETE", `?at=${NOW}`); assert.deepEqual((await s.at(NOW, "GET", `?since=${NOW}`)).data, { n: 2 }, "他拿到的是舊的那一包，新的要留著"); assert.equal(s.dels.length, 0);
  await s.at(NOW, "DELETE", `?at=${NOW + 5e3}`); assert.deepEqual((await s.at(NOW, "GET")).data, { ok: true });
  // 看不出什麼時候放的（記號不見了）：一樣拿得到、丟得掉
  s.m.set(`bag:shop:${UID}`, '{"old":1}'); assert.deepEqual((await s.at(NOW, "GET")).data, { old: 1 }); await s.at(NOW, "DELETE"); assert.equal(s.m.has(`bag:shop:${UID}`), false);
});

test("空的、沒說多大、太大、別的方法、資料庫不給寫：不存，講清楚", async () => {
  const s = setup();
  let r = await s.shop("POST", UID); assert.equal(r.status, 400);
  r = await s.shop("POST", UID, "{}", { "content-length": String(BAG.max + 1) }); assert.equal(r.status, 413); assert.match((await r.json()).error, /東西太多/);
  r = await s.shop("PUT", UID, "{}"); assert.equal(r.status, 404); assert.equal(s.puts.length, 0);
  s.env.full = true; r = await s.shop("POST", UID, "{}"); assert.equal(r.status, 503); assert.match((await r.json()).error, /等幾分鐘/, "資料庫不給寫：不能說成功，也不能變成看不懂的錯誤");
});

test("一個人一天最多幾次、全部的客人一天最多幾次：滿了就先不搬，額度留給訂單；老闆的不算在客人裡；隔天重算", async () => {
  const s = setup();
  for (let i = 0; i < BAG.perUser; i++) assert.equal((await s.at(NOW + i, "POST", "", "{}")).status, 200);
  let r = await s.at(NOW + 99, "POST", "", "{}"); assert.equal(r.status, 429); assert.match(r.data.error, /明天再試/); assert.equal((await s.at(NOW + 99, "POST", "", "{}", "shop", YOU)).status, 200, "別人不受影響");
  assert.equal((await s.at(NOW + 864e5, "POST", "", "{}")).status, 200, "隔天重算");
  tallyReset(); for (let i = 0; i < BAG.perDay; i++) tally(`bag/all/${new Date(NOW).toISOString().slice(0, 10)}`, BAG.perDay, 86400e3, NOW);
  r = await s.at(NOW, "POST", "", "{}", "mall", YOU); assert.equal(r.status, 503); assert.match(r.data.error, /明天再試/); assert.equal((await s.at(NOW, "POST", "", "{}", "desk", OWNER)).status, 200, "老闆自己的不算在內"); assert.equal((await s.at(NOW + 864e5, "POST", "", "{}", "shop", YOU)).status, 200);
  assert.ok(BAG.perDay < 1000 / 3, "免費方案一天只能寫一千次，搬家最多用掉一小部分");
});
