// 對 iPhone 內建的 Siri 交代：收得到、回老實話；叫得醒 Claude 就給它做，不然等手機；同一句不會兩邊都做；沒有鑰匙的進不來
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { botsReset, handleBots } from "./app-bots.js";
import { SAID } from "./app-said.js";
import { tallyReset } from "./app-tally.js";
import { adminLink } from "./admin.js";
import worker from "./worker.js";

const OWNER = "U" + "c".repeat(32), MIN = 60e3, real = Date.now, realFetch = globalThis.fetch;
let clock = 0;
beforeEach(() => { tallyReset(); botsReset(); clock = Date.UTC(2027, 0, 2, 4); Date.now = () => clock; });
test.after(() => { Date.now = real; globalThis.fetch = realFetch; });

async function setup({ claude = false } = {}) {
  const m = new Map([["owner", OWNER]]), out = [];
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
  globalThis.fetch = async (u, init) => { out.push({ u: String(u), body: init?.body }); return Response.json({ ok: true }); };
  const key = new URL(await adminLink(env, OWNER)).searchParams.get("t"), hit = (path, init) => worker.fetch(new Request("https://x" + path, init), env, { waitUntil() {} });
  const boss = async (method, body) => (await hit("/admin/api/bots", { method, headers: { "x-admin": key }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  const a = await boss("PUT", { ai: ["claude", "siri"] }), siri = new URL(a.siri).pathname, mine = new URL(a.urls.claude).pathname;
  if (claude) assert.ok((await boss("PUT", { wake: `https://api.anthropic.com/v1/claude_code/routines/trig_${"a".repeat(24)}/fire sk-ant-oat01-${"b".repeat(90)}` })).wake.on);
  const tell = async (text, init) => (await hit(siri, init || { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) })).text();
  const call = async (name, args = {}) => (await (await hit(mine, { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result.content[0].text;
  return { m, env, out, hit, boss, a, siri, tell, call, state: () => boss("GET") };
}

test("網址只有老闆的手機拿得到，不會算成接上了一家 AI；鑰匙不對進不來", async () => {
  const s = await setup();
  assert.deepEqual(Object.keys(s.a.urls), ["claude"]); assert.match(s.a.siri, /^https:\/\/x\/bot\/siri\/[0-9a-f]{32}$/);
  assert.equal((await s.hit("/bot/siri/" + "0".repeat(32), { method: "POST", body: "{}" })).status, 404);
  const old = s.siri, fresh = (await s.boss("PUT", { ai: "siri", fresh: true })).siri; assert.notEqual(new URL(fresh).pathname, old); assert.equal((await s.hit(old, { method: "POST", body: "查訂單" })).status, 404);
});
test("Claude 還沒接好：老實說先排著，手機打開就收走，而且只有一支手機收得到", async () => {
  const s = await setup(), said = await s.tell("查一下今天的訂單");
  assert.match(said, /^收到：查一下今天的訂單。/); assert.ok(said.includes("打開 QBI bot")); assert.ok(!said.includes("現在去做"));
  const [x] = (await s.state()).said; assert.equal(x.t, "查一下今天的訂單"); assert.equal(x.s, "todo");
  assert.deepEqual((await s.boss("PUT", { said: [x.i] })).said, [x.i]); assert.deepEqual((await s.boss("PUT", { said: [x.i] })).said, []);
  assert.deepEqual((await s.state()).said, []);
  assert.doesNotMatch(await s.call("next_work"), /工作代號/);      // 手機收走了，Claude 就不會再做一次
});
test("叫得醒 Claude：馬上叫、先不給手機；做好了告訴老闆", async () => {
  const s = await setup({ claude: true }); s.out.length = 0;
  assert.ok((await s.tell("整理這週賣最好的十款")).includes("現在去做")); assert.equal(s.out.filter((x) => x.u.includes("/routines/")).length, 1);
  assert.deepEqual((await s.state()).said, []);
  const w = await s.call("next_work"), id = /工作代號：(\S+)/.exec(w)[1]; assert.match(id, /^say:/); assert.ok(w.includes("整理這週賣最好的十款")); assert.ok(w.includes("付款"));
  s.out.length = 0; await s.call("report", { job: id, state: "done", text: "第一名是貓咪杯" });
  const line = s.out.find((x) => x.u.includes("/message/push")); assert.ok(line?.body.includes("做好了") && line.body.includes("貓咪杯"));
  const [x] = (await s.state()).said; assert.equal(x.s, "done"); assert.ok(x.r.includes("貓咪杯"));
  assert.match(await s.call("report", { job: id, state: "done", text: "再一次" }), /回報過/);
});
test("Claude 覺得要先問：交回手機；它沒來、沒回報，也會交回手機", async () => {
  const s = await setup({ claude: true });
  await s.tell("群發這週新品"); const id = /工作代號：(\S+)/.exec(await s.call("next_work"))[1];
  await s.call("report", { job: id, state: "ask", text: "建議傳給 VIP" }); let [x] = (await s.state()).said; assert.equal(x.s, "todo"); assert.ok(x.r.includes("VIP")); await s.boss("PUT", { said: [x.i] });
  clock += 5 * MIN; await s.tell("看一下海巡結果"); assert.deepEqual((await s.state()).said, []); clock += SAID.first + 1; assert.equal((await s.state()).said.length, 1);
  await s.call("next_work"); assert.deepEqual((await s.state()).said, []); clock += SAID.run + 1; assert.equal((await s.state()).said.length, 1);
});
test("「以後都…」等手機記規矩；問做到哪直接回答；空的、重複的、亂碼都回得清楚", async () => {
  const s = await setup({ claude: true }); s.out.length = 0;
  assert.ok((await s.tell("以後貼文都放上價格")).includes("打開 QBI bot")); assert.equal(s.out.length, 0); assert.equal((await s.state()).said.length, 1);
  assert.match(await s.tell("現在做到哪了"), /件|沒有/); assert.equal((await s.state()).said.length, 1);
  assert.match(await s.tell(""), /沒有聽到/); assert.match(await s.tell("以後貼文都放上價格"), /剛剛收到了/);
  assert.match(await s.tell("", { method: "POST", body: "純文字也收" }), /純文字也收/);
  assert.match(await s.tell("", { method: "POST", body: new URLSearchParams({ text: "表單也收" }) }), /表單也收/);
  assert.ok(!/\u202e/.test(await s.tell("倒\u202e過來")));
});
test("資料庫壞掉：說現在存不進去，不會假裝收到了", async () => {
  const s = await setup(); s.env.SESSIONS.put = async () => { throw new Error("KV"); };
  const r = await handleBots(new Request("https://x" + s.siri, { method: "POST", body: "查訂單" }), s.env, new URL("https://x" + s.siri), null, clock);
  assert.match(await r.text(), /存不進去/);
});
