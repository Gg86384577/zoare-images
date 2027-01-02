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

/* ------------------------------------------------------------------ 先想一下：當場回答、當場派出去 */

const use = (name, input) => ({ stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "tool_use", id: "t1", name, input }] }), says = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
/** 接好 AI 的：replies 是它一句一句回什麼（函式就拿得到送過去的內容） */
async function smart(replies, opt) {
  const s = await setup(opt), asked = [], base = globalThis.fetch, wait = []; s.env.ANTHROPIC_API_KEY = "k";
  globalThis.fetch = async (u, init) => { if (String(u) !== "https://api.anthropic.com/v1/messages") return base(u, init); const b = JSON.parse(init.body), x = replies.shift(); asked.push(b); return typeof x === "number" ? new Response("{}", { status: x }) : Response.json(typeof x === "function" ? x(b) : x || says("")); };
  const ask = async (text) => { const r = await worker.fetch(new Request("https://x" + s.siri, { method: "POST", body: JSON.stringify({ text }) }), s.env, { waitUntil: (p) => wait.push(p) }); return r.text(); };
  return { ...s, asked, ask, done: () => Promise.all(wait.splice(0)) };
}
const plan = (more = {}) => ({ plan: { dev: "d", rev: 1, jobs: [], daily: [], notes: [], bots: [], know: {}, ais: { claude: { n: "Claude", mods: ["copy"] }, grok: { n: "Grok Bot", mods: ["patrol"] } }, ...more } });
const pushed = (s) => s.out.filter((x) => x.u.includes("/message/push")).map((x) => JSON.parse(x.body).messages[0].text);

test("問事情：自己查真的資料，當場回答；不會留在手機上", async () => {
  const s = await smart([use("look", { what: "orders" }), (b) => { const r = b.messages.at(-1).content[0]; assert.equal(r.type, "tool_result"); assert.match(r.content, /沒有等老闆處理/); assert.equal(b.messages[1].content[0].type, "thinking"); return says("**現在沒有**要處理的訂單。\n- 都寄完了 https://x.y/z"); }]);
  const a = await s.ask("有哪些訂單要處理"); assert.match(a, /現在沒有要處理的訂單/); assert.doesNotMatch(a, /[*#]|https|- /); assert.deepEqual((await s.state()).said, []);
});
test("要它寫東西：馬上回、背景寫完、通知老闆，手機上看得到成果", async () => {
  const s = await smart([use("do", { kind: "write" }), says("貼文一：貓咪杯到貨")]);
  assert.match(await s.ask("幫我寫一篇新品貼文"), /現在就做.*通知你/); await s.done();
  assert.ok(pushed(s).some((x) => x.includes("✅ 做好了") && x.includes("貓咪杯到貨"))); const [x] = (await s.state()).said; assert.equal(x.s, "done"); assert.ok(x.r.includes("貓咪杯"));
});
test("寫不出來：老實說、放回手機", async () => {
  const s = await smart([use("do", { kind: "write" }), 500]); await s.ask("寫一篇貼文"); await s.done();
  assert.ok(pushed(s).some((x) => x.includes("要你看一下"))); assert.equal((await s.state()).said[0].s, "todo");
});
test("要別家做的：只交給有在跑的那一家；它領得到、做完通知；別家領不到", async () => {
  const s = await smart([use("do", { kind: "hand", ai: "grok" }), use("do", { kind: "hand", ai: "grok" })]);
  const urls = (await s.boss("PUT", { ai: ["grok", "muse"] })).urls; await s.boss("POST", plan());
  const as = (ai) => async (name, args = {}) => (await (await s.hit(new URL(urls[ai]).pathname, { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })).json()).result.content[0].text;
  assert.doesNotMatch(await s.ask("叫 Grok 去海巡"), /交給 Grok/);      // 沒來過：不會假裝交出去了
  await as("grok")("next_work"); clock += 5 * MIN;
  const before = (await s.state()).said.length; assert.match(await s.ask("叫 Grok 去海巡找娃娃的貼文"), /交給 Grok Bot 了/); assert.equal((await s.state()).said.length, before);
  assert.doesNotMatch(await as("muse")("next_work"), /海巡找娃娃/); const w = await as("grok")("next_work"); assert.ok(w.includes("海巡找娃娃")); const id = /工作代號：(\S+)/.exec(w)[1];
  assert.match(await as("muse")("report", { job: id, state: "done", text: "亂報" }), /找不到/); s.out.length = 0; await as("grok")("report", { job: id, state: "done", text: "找到三篇" }); assert.ok(pushed(s).some((x) => x.includes("找到三篇")));
});
test("提醒：不用打開手機，時間到就傳，只傳一次；時間不對會再問", async () => {
  const at = "2027-01-02T12:30", s = await smart([use("do", { kind: "remind", at, what: "寄貨" }), use("do", { kind: "remind", at: "2026-01-01T10:00", what: "寄貨" })]);
  assert.match(await s.ask("半小時後提醒我寄貨"), /今天下午 12 點 30 分提醒你：寄貨/); assert.match(await s.ask("昨天提醒我"), /再說一次/); assert.deepEqual((await s.state()).said, []);
  const { botsTick } = await import("./app-bots.js"), got = [], deps = { notify: async (e, x) => got.push(x) }; await botsTick(s.env, deps, clock, { sleep: async () => {} }); assert.equal(got.length, 0);
  clock += 26 * MIN; await botsTick(s.env, deps, clock, { sleep: async () => {} }); clock += 5 * MIN; await botsTick(s.env, deps, clock, { sleep: async () => {} }); assert.deepEqual(got, ["⏰ 提醒你：寄貨"]);
});
test("規矩：馬上照做；「不用問我」這種要在手機上按過。會花錢的只記著", async () => {
  const s = await smart([use("do", { kind: "rule" }), use("do", { kind: "rule" }), use("do", { kind: "ask" })]); await s.boss("POST", plan({ jobs: [{ id: "j1", ai: "claude", m: "copy", t: "貼文", say: "寫貼文", raw: "寫貼文", after: [], p: [] }] }));
  assert.match(await s.ask("以後貼文都放價格"), /現在開始/); assert.match(await s.ask("以後發文都不用問我"), /按一次才算/); assert.match(await s.ask("幫我退款給小美"), /點頭/);
  const w = await s.call("next_work"); assert.ok(w.includes("以後貼文都放價格")); assert.ok(!w.includes("不用問我")); assert.equal((await s.state()).said.length, 3);
});
test("嘴上說做了、其實沒做的不算；AI 壞掉也照原本的收好", async () => {
  const s = await smart([says("好，我已經幫你發文了。"), 500, 400, says("現在是下午。")]);
  assert.match(await s.ask("發一篇文"), /^收到：發一篇文/); assert.match(await s.ask("整理訂單"), /^收到：整理訂單/); assert.equal((await s.state()).said.length, 2);
  assert.match(await s.ask("現在幾點"), /下午/); assert.ok(s.asked[2].output_config && !s.asked[3].output_config);
});
