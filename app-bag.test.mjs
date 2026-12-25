// 搬家的伺服器那一半：只有本人放得進去、拿得到；拿走就刪；太大、太多次、額度滿了都講清楚，不會佔掉訂單要用的額度
import test from "node:test";
import assert from "node:assert/strict";
import { handleBag, BAG } from "./app-bag.js";
import { handleAppApi } from "./app-live.js";
import { handleAdmin, adminLink } from "./admin.js";
import { sign } from "./shop.js";

const UID = "U" + "a".repeat(32), YOU = "U" + "b".repeat(32), OWNER = "U" + "c".repeat(32);
console.log = console.error;
function setup() {
  const m = new Map([["owner", OWNER]]), puts = [];
  const text = async (v) => (typeof v === "string" ? v : new Response(v).text());
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k, how) => { const v = m.get(k) ?? null; return v != null && how === "stream" ? new Response(v).body : v; }, put: async (k, v, o) => { if (env.full) throw new Error("KV put() limit exceeded for the day."); puts.push([k, o]); m.set(k, await text(v)); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
  const deps = { lineApi: async () => ({ ok: true }), loadCatalog: async () => [], displayName: async () => "", isExpired: () => false, limit: async (rq, who) => { deps.asked.push(who); return deps.ok; }, asked: [], ok: true };
  const token = async (uid) => `${uid}.${await sign(env, uid)}`;
  const shop = async (method, uid, body, more = {}) => handleAppApi(new Request("https://x/shop/bag", { method, headers: { ...(uid ? { "x-shop": await token(uid) } : {}), ...(body ? { "content-length": String(Buffer.byteLength(body)) } : {}), ...more }, ...(body ? { body } : {}) }), env, {}, deps);
  return { m, env, deps, puts, token, shop };
}
/** Cloudflare 每個機房自己的暫存 */
function fakeCache() { const box = new Map(); globalThis.caches = { default: { match: async (k) => { const v = box.get(k.url); return v == null ? undefined : new Response(v); }, put: async (k, r) => { box.set(k.url, await r.text()); } } }; return box; }

test("放進去、拿出來、丟掉：原封不動；只放三天；別人拿不到", async () => {
  const s = setup(), body = JSON.stringify({ v: 1, box: { a: "小美選物" } });
  let r = await s.shop("POST", UID, body); assert.deepEqual([r.status, await r.json()], [200, { ok: true }]);
  assert.deepEqual(s.puts, [[`bag:shop:${UID}`, { expirationTtl: 3 * 86400 }]]);
  r = await s.shop("GET", UID); assert.equal(await r.text(), body); assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(await (await s.shop("GET", YOU)).json(), { ok: true }, "別人登入：什麼都沒有"); await s.shop("DELETE", YOU); assert.ok(s.m.has(`bag:shop:${UID}`), "別人刪不掉");
  assert.deepEqual(await (await s.shop("DELETE", UID)).json(), { ok: true }); assert.deepEqual(await (await s.shop("GET", UID)).json(), { ok: true });
});

test("沒登入、亂編的代號、別人的簽名：都進不來", async () => {
  const s = setup(), good = await s.token(UID); s.m.set(`bag:shop:${UID}`, "{}");
  for (const t of ["", "x", UID, `${UID}.aaaa`, good.replace(UID, YOU)]) for (const method of ["GET", "POST", "DELETE"]) { const r = await handleAppApi(new Request("https://x/shop/bag?t=" + good, { method, headers: { "x-shop": t }, ...(method === "POST" ? { body: "{}" } : {}) }), s.env, {}, s.deps); assert.equal(r.status, 401, `${method} ${t}`); assert.equal((await r.json()).login, true); }
  assert.ok(s.m.has(`bag:shop:${UID}`)); assert.equal(s.puts.length, 0);
});

test("老闆的調度台：只有老闆的鑰匙可以；客人的代號不行；跟商城的分開放", async () => {
  const s = setup(), key = new URL(await adminLink(s.env, OWNER)).searchParams.get("t"), body = JSON.stringify({ v: 1, box: {} });
  const call = (method, t, b) => handleAdmin(new Request("https://x/admin/api/bag", { method, headers: { "x-admin": t, ...(b ? { "content-length": String(b.length) } : {}) }, ...(b ? { body: b } : {}) }), s.env, {}, s.deps);
  assert.deepEqual(await (await call("POST", key, body)).json(), { ok: true }); assert.deepEqual([...s.m.keys()].filter((k) => k.startsWith("bag:")), [`bag:desk:${OWNER}`]); assert.equal(await (await call("GET", key)).text(), body);
  for (const t of [await s.token(OWNER), await s.token(UID), new URL(await adminLink(s.env, UID)).searchParams.get("t"), ""]) assert.equal((await call("GET", t)).status, 401, t.slice(0, 6));
});

test("空的、沒說多大、太大、太多次、別的方法：不存，講清楚", async () => {
  const s = setup();
  let r = await s.shop("POST", UID); assert.equal(r.status, 400);
  r = await s.shop("POST", UID, "{}", { "content-length": String(BAG.max + 1) }); assert.equal(r.status, 413); assert.match((await r.json()).error, /東西太多/);
  s.deps.ok = false; r = await s.shop("POST", UID, "{}"); assert.equal(r.status, 429); assert.match((await r.json()).error, /等十分鐘/); assert.deepEqual(s.deps.asked, [`bag-shop-${UID}`]);
  r = await s.shop("PUT", UID, "{}"); assert.equal(r.status, 404); assert.equal(s.puts.length, 0);
  s.deps.ok = true; s.env.full = true; r = await s.shop("POST", UID, "{}"); assert.equal(r.status, 503); assert.match((await r.json()).error, /等幾分鐘/, "資料庫不給寫：不能說成功，也不能變成看不懂的錯誤");
});

test("客人一天最多收幾次：滿了就先不搬，額度留給訂單；老闆自己的不算在內；隔天重算", async () => {
  const box = fakeCache();
  try {
    const s = setup(), today = `https://limit.invalid/bag/${new Date().toISOString().slice(0, 10)}`; box.set(today, String(BAG.perDay - 1));
    assert.equal((await s.shop("POST", UID, "{}")).status, 200); const r = await s.shop("POST", YOU, "{}"); assert.equal(r.status, 503); assert.match((await r.json()).error, /明天再試/); assert.equal(s.puts.length, 1);
    const rq = new Request("https://x/admin/api/bag", { method: "POST", headers: { "content-length": "2" }, body: "{}" }); assert.equal((await handleBag(rq, s.env, "desk", OWNER)).status, 200);
    box.clear(); box.set("https://limit.invalid/bag/2020-01-01", String(BAG.perDay)); assert.equal((await s.shop("POST", YOU, "{}")).status, 200, "昨天滿了不影響今天");
    assert.ok(BAG.perDay < 1000 / 3, "免費方案一天大約只能寫一千次，搬家最多用掉一小部分");
  } finally { delete globalThis.caches; }
});
