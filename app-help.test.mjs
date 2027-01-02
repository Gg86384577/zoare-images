// 只用 Claude、一有事就馬上動：客人問倒機器人就叫醒它、它查完直接回、該老闆決定的傳到 LINE；做完回報；時間到提醒；叫不動就照原本的通知老闆
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { botsReset, askClaude, botsTick, wakeClaude } from "./app-bots.js";
import { HELP, bossSays } from "./app-help.js";
import { WAKE, keyIn } from "./app-wake.js";
import { tallyReset } from "./app-tally.js";
import { adminLink } from "./admin.js";
import worker, { handleEvent } from "./worker.js";

const OWNER = "U" + "c".repeat(32), GUEST = "U" + "a".repeat(32), TWO = "U" + "b".repeat(32), MIN = 60e3, NOON = Date.UTC(2027, 0, 1, 4), NIGHT = Date.UTC(2027, 0, 1, 17);
const KEY = `https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJK/fire\nsk-ant-oat01-${"x".repeat(40)}`;
const real = Date.now, net = globalThis.fetch;
let clock = NOON, fires, pushes, answer;
beforeEach(() => {
  tallyReset(); botsReset(); clock = NOON; Date.now = () => clock; HELP.look = 0; fires = []; pushes = []; answer = () => new Response("{}", { status: 200 });
  globalThis.fetch = async (u, init) => {
    const url = String(u?.url || u);
    if (url.startsWith("https://api.anthropic.com/v1/claude_code/")) { fires.push({ url, ...init }); return answer(); }
    if (url.includes("/message/push")) { pushes.push(JSON.parse(init.body)); return Response.json({ sentMessages: [] }); }
    if (url.includes("/profile/")) return Response.json({ displayName: "小安" });
    return new Response("[]", { status: 200 });
  };
});
test.after(() => { Date.now = real; globalThis.fetch = net; });
const job = (id, more = {}) => ({ id, b: "x", ai: "claude", m: "copy", name: "文案", t: "聖誕節貼文", raw: "寫貼文", say: "寫文案", lv: "P3", no: 1, of: 1, after: [], pre: [], p: [], ...more });
const CS = { id: "cs", b: "cs", ai: "claude", m: ["cs"], t: "回客人的訊息", say: "看客人有沒有新的訊息", every: 60, open: 8, close: 23, last: 0, p: [], free: true };
async function setup({ jobs = [], daily = [CS], notes = [], key = KEY } = {}) {
  const m = new Map([["owner", OWNER]]), later = [];
  const env = { LINE_CHANNEL_SECRET: "test", LINE_CHANNEL_ACCESS_TOKEN: "t", SESSIONS: { get: async (k, t) => (Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : t === "json" ? JSON.parse(m.get(k) || "null") : m.get(k) ?? null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) } };
  const t = new URL(await adminLink(env, OWNER)).searchParams.get("t"), hit = (path, init) => worker.fetch(new Request("https://x" + path, init), env, { waitUntil: (p) => later.push(p) });
  const boss = async (method, body) => { const r = await hit("/admin/api/bots", { method, headers: { "x-admin": t }, ...(body ? { body: JSON.stringify(body) } : {}) }), j = await r.json(); await Promise.all(later.splice(0)); return { status: r.status, ...j }; };
  const plan = (more) => boss("POST", { plan: { v: 1, rev: 1, dev: "p", fix: true, window: [9, 22], bots: [], know: {}, ais: { claude: { n: "Claude", mods: ["cs", "copy", "post"] } }, jobs, daily, notes, ...more } });
  const url = (await boss("PUT", { ai: ["claude"] })).urls.claude;
  const call = async (name, args = {}) => { const r = await hit(new URL(url).pathname, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), j = await r.json(); return Object.assign(new String(j.result?.content?.[0]?.text ?? ""), { bad: !!j.result?.isError }); };
  if (key) await boss("PUT", { wake: key });
  await plan();
  return { m, env, boss, plan, call, cs: () => JSON.parse(m.get("qb:cs") || "{}"), deps: { notifyOwner: async (e, u, x) => { pushes.push({ to: "fallback", uid: u, x }); }, notify: async (e, x) => { pushes.push({ to: OWNER, messages: [{ text: x }] }); } } };
}
const has = (x, re) => assert.match(String(x), re);
const codeIn = (t) => /工作代號：(\S+)/.exec(t)?.[1] || "";
const toBoss = () => pushes.filter((p) => p.to === OWNER).map((p) => p.messages[0].text);

test("鑰匙：分兩次貼也行、只收那一條網址、後台和紀錄都看不到", async () => {
  const s = await setup({ key: "" }), [u, t] = KEY.split("\n");
  assert.deepEqual(keyIn("https://evil.example/v1/claude_code/routines/trig_01ABCDEFGHJK/fire"), { u: "", t: "" });
  assert.equal((await s.boss("PUT", { wake: "你好" })).status, 400);
  assert.deepEqual((await s.boss("PUT", { wake: u })).wake.need, ["t"]);
  const a = await s.boss("PUT", { wake: `鑰匙 ${t}` }); assert.equal(a.wake.on, true); assert.ok(!JSON.stringify(a).includes("sk-ant")); assert.ok(!JSON.stringify(a).includes("trig_"));
});
test("交代的事一放上來就叫它；叫了還沒來不重複叫；收工之後有新的再叫；沒鑰匙就不叫", async () => {
  const s = await setup({ jobs: [job("t1/s1")] });
  assert.equal(fires.length, 1); has(fires[0].headers.authorization, /^Bearer sk-ant-oat01-/); assert.ok(!fires[0].body.includes("貼文"));
  await s.plan({ jobs: [job("t1/s1"), job("t2/s1")] }); assert.equal(fires.length, 1);
  clock += MIN; for (const id of ["t1/s1", "t2/s1"]) { const w = await s.call("next_work"); assert.equal(codeIn(w), id); await s.call("report", { job: id, state: "done", text: "寫好了" }); }
  clock += MIN; await s.plan({ jobs: [job("t3/s1")] }); assert.equal(fires.length, 2);
  clock += WAKE.gap + MIN; await wakeClaude(s.env); assert.equal(fires.length, 3);
  fires = []; botsReset(); await setup({ jobs: [job("t1/s1")], key: "" }); assert.equal(fires.length, 0);
});
test("鑰匙被退回來：不再一直叫，跟老闆說一次", async () => {
  answer = () => new Response("{}", { status: 401 });
  const s = await setup({ jobs: [job("t1/s1")] }); assert.equal(fires.length, 1);
  for (let i = 0; i < 3; i++) { clock += 10 * MIN; await botsTick(s.env, s.deps); }
  assert.equal(fires.length, 1); assert.equal(toBoss().filter((x) => x.includes("叫不動 Claude")).length, 1);
  answer = () => new Response("{}", { status: 200 }); await s.boss("PUT", { wake: KEY }); await wakeClaude(s.env); assert.equal(fires.length, 2);
});
test("客人問倒機器人：馬上叫 Claude，它看得到問題、回得出去，老闆收到一則", async () => {
  const s = await setup(); assert.equal(fires.length, 0);      // 沒有人在等，不白跑
  assert.equal(await askClaude(s.env, { uid: GUEST, name: "小安", text: "可以開統編嗎 0912345678" }), true); assert.equal(fires.length, 1);
  s.m.set("h:" + GUEST, "auto");
  const w = await s.call("next_work"), id = codeIn(w); has(w, /1 位客人在 LINE 等答案/);
  const look = await s.call("shop_look", { what: "customers" }), to = /客人代號：(\w+)/.exec(look)[1]; has(look, /可以開統編嗎/); assert.ok(!look.includes("0912345678")); assert.ok(!look.includes(GUEST));
  assert.ok((await s.call("shop_do", { what: "reply", job: "亂寫", to, text: "可以" })).bad);
  for (const text of ["這款 NT$777 喔", "Kamio 那邊缺貨", "我幫您退款喔", "保證三天到貨"]) assert.ok((await s.call("shop_do", { what: "reply", job: id, to, text })).bad, text);
  assert.equal(pushes.length, 0);
  const ok = await s.call("shop_do", { what: "reply", job: id, to, text: "目前沒有開統編，會附收據給您喔" }); assert.equal(ok.bad, false);
  assert.deepEqual(pushes.map((p) => p.to), [GUEST, OWNER]); assert.equal(s.m.get("h:" + GUEST), undefined); has(s.m.get("s:" + GUEST), /附收據/);
  assert.ok((await s.call("shop_do", { what: "reply", job: id, to, text: "再一次" })).bad); assert.equal(pushes.length, 2);
  await s.call("report", { job: id, state: "done", text: "回了一位" }); has(await s.call("next_work"), /沒有要給你的工作/);
});
test("要老闆決定的：傳到他的 LINE，按同意才送；客人又傳話就重擬；也可以自己改、自己回", async () => {
  const s = await setup(); await askClaude(s.env, { uid: GUEST, name: "小安", text: "我要退款" });
  const id = codeIn(await s.call("next_work")), to = Object.values(s.cs()).find((x) => x.c).c, deps = { lineApi: async (e, p, b) => { pushes.push(b); return { ok: true }; }, getSession: async () => ({ history: [] }), saveSession: async () => {} };
  await s.call("shop_do", { what: "ask", job: id, to, text: "好的，我幫您退款 NT$980", why: "要不要退" });
  assert.equal(pushes.length, 1); has(pushes[0].messages[0].text, /要你決定/); assert.equal(pushes[0].messages[0].quickReply.items[0].action.text, `同意回覆 ${to}`);
  assert.equal(await bossSays(s.env, deps, "今天天氣好"), null);
  await askClaude(s.env, { uid: GUEST, name: "小安", text: "算了換貨好了" }); has(await bossSays(s.env, deps, `同意回覆 ${to}`), /重新擬/); assert.equal(pushes.length, 1);
  has(await bossSays(s.env, deps, `改回 ${to} 可以換喔`), /送出去了/); assert.equal(pushes.at(-1).to, GUEST); assert.equal(pushes.at(-1).messages[0].text, "可以換喔");
  has(await bossSays(s.env, deps, `同意回覆 ${to}`), /處理好了/);
});
test("Claude 沒有來：過幾分鐘照原本的交給老闆，只說一次；老闆接手的不插話", async () => {
  const s = await setup(); await askClaude(s.env, { uid: GUEST, name: "小安", text: "問題一" }); await askClaude(s.env, { uid: TWO, name: "阿凱", text: "問題二" });
  clock += 2 * MIN; await botsTick(s.env, s.deps); assert.equal(pushes.length, 0);
  clock += 4 * MIN; await botsTick(s.env, s.deps); await botsTick(s.env, s.deps); assert.deepEqual(pushes.map((p) => p.uid), [GUEST, TWO]);
  botsReset(); const t = await setup(); await askClaude(t.env, { uid: GUEST, name: "小安", text: "x" }); const id = codeIn(await t.call("next_work")), to = Object.values(t.cs()).find((x) => x.c).c; t.m.set("h:" + GUEST, "1"); pushes = [];
  has(await t.call("shop_do", { what: "reply", job: id, to, text: "您好" }), /親自/); assert.equal(pushes.length, 0);
});
test("叫不動、不歸它管、過了時間：askClaude 是 false，不留在名單上", async () => {
  const ask = (s) => askClaude(s.env, { uid: GUEST, name: "小安", text: "x" });
  assert.equal(await ask(await setup({ key: "" })), false); botsReset();
  assert.equal(await ask(await setup({ daily: [{ ...CS, ai: "grok" }] })), false); botsReset();
  clock = NIGHT; assert.equal(await ask(await setup()), false); botsReset(); clock = NOON;
  const s = await setup(); answer = () => new Response("{}", { status: 429, headers: { "retry-after": "600" } }); assert.equal(await ask(s), false); assert.equal(s.cs()[GUEST], undefined);
});
test("做好了用 LINE 回報：好幾步的只在最後說一次；要看的、卡住的馬上說；晚上不出聲音；每天自動做完不吵", async () => {
  const s = await setup({ jobs: [job("t1/s1", { of: 2 }), job("t1/s2", { no: 2, of: 2, after: ["t1/s1"] })] });
  await s.call("next_work"); await s.call("report", { job: "t1/s1", state: "done", text: "第一步" }); assert.equal(pushes.length, 0);
  await s.call("next_work"); await s.call("report", { job: "t1/s2", state: "done", text: "全部好了" }); assert.equal(pushes.length, 1); has(toBoss()[0], /做好了：聖誕節貼文[\s\S]*全部好了[\s\S]*\/desk\//);
  clock = NIGHT; await s.plan({ jobs: [job("t2/s1")] }); await s.call("next_work"); await s.call("report", { job: "t2/s1", state: "stuck", text: "缺照片" }); assert.equal(pushes.at(-1).notificationDisabled, true); has(toBoss().at(-1), /卡住了/);
});
test("時間到的提醒：只傳一次，太久以前的不補", async () => {
  const s = await setup({ notes: [{ id: "n1", at: NOON + 3 * MIN, t: "搶票 https://a.b/c" }, { id: "n2", at: NOON - 7 * 60 * MIN, t: "舊的" }, { id: "n3", at: NOON + 9 * MIN, t: "晚一點" }] }), slept = [], sleep = async (ms) => { slept.push(ms); };
  await botsTick(s.env, s.deps, NOON, { sleep }); await botsTick(s.env, s.deps, NOON, { sleep });
  assert.deepEqual(toBoss(), ["⏰ 提醒你：搶票 https://a.b/c"]); assert.ok(slept[0] > 2 * MIN && slept[0] <= 3 * MIN);
});
test("發 Threads：要真的是發文的工作、同意過的；同一件只發一次；一般 AI 沒有這兩個工具", async () => {
  const s = await setup({ daily: [], jobs: [job("t1/s1", { m: "post", out: true, g: { t: "發文" } })] }), id = codeIn(await s.call("next_work"));
  has(await s.call("shop_do", { what: "threads_post", job: id, text: "新品來了" }), /老闆看過/);
  botsReset(); const t = await setup({ daily: [], jobs: [job("t1/s1", { m: "copy" })] }), j = codeIn(await t.call("next_work")); has(await t.call("shop_do", { what: "threads_post", job: j, text: "新品來了" }), /不是發文/);
  has(await t.call("shop_do", { what: "reply", job: j, to: "abcdef", text: "hi" }), /不是回客人/);
});
test("發 Threads 成功：真的送出去一次，再叫一次就擋；再開一輪也擋", async () => {
  const s = await setup({ daily: [], jobs: [job("t1/s1", { m: "post", out: true, free: true })] }), id = codeIn(await s.call("next_work")), posts = [], was = globalThis.fetch;
  s.m.set("thr:tok", JSON.stringify({ tok: "x" }));
  globalThis.fetch = async (u, init) => { const url = String(u?.url || u); if (!url.includes("graph.threads.net")) return was(u, init); posts.push(url); return Response.json({ id: "p1" }); };
  const b = setTimeout; globalThis.setTimeout = (f, ms, ...a) => b(f, 0, ...a);
  try {
    has(await s.call("shop_do", { what: "threads_post", job: id, text: "新品來了" }), /✅/); const n = posts.length; assert.ok(n >= 2);
    has(await s.call("shop_do", { what: "threads_post", job: id, text: "新品來了" }), /已經發過/); botsReset();
    has(await s.call("shop_do", { what: "threads_post", job: id, text: "新品來了" }), /已經發過/); assert.equal(posts.length, n);
  } finally { globalThis.setTimeout = b; }
});

/* 從客人傳 LINE 進來開始，整段走一次 */
const MODEL = (said, seen) => { const was = globalThis.fetch; globalThis.fetch = async (u, init) => { const url = String(u?.url || u); if (url.includes("/v1/messages")) { seen.push(JSON.parse(init.body)); return Response.json({ content: [{ type: "text", text: said }] }); } if (url.includes("/message/reply")) { pushes.push({ to: "reply", messages: JSON.parse(init.body).messages }); return Response.json({ sentMessages: [] }); } return was(u, init); }; };
const chat = async (env, text, uid = GUEST) => { const b = setTimeout; globalThis.setTimeout = (f, ms, ...a) => b(f, 0, ...a); try { await handleEvent(env, { type: "message", replyToken: "r", source: { type: "user", userId: uid }, message: { type: "text", id: "m" + Math.random(), text } }); } finally { globalThis.setTimeout = b; } };
test("客人傳來機器人答不出來的：當下叫醒 Claude，不再吵老闆；Claude 回完，客人收到", async () => {
  const s = await setup(), seen = []; Object.assign(s.env, { ANTHROPIC_API_KEY: "k", CATALOG_URL: "https://x.test/catalog.json" }); MODEL("我請專人確認一下喔\n#HANDOFF", seen); fires.length = 0; s.m.set("ct:" + GUEST, "wholesale");
  await chat(s.env, "請問你們可以幫忙包裝成禮盒嗎");
  assert.equal(fires.length, 1); assert.ok(!String(fires[0].body).includes("禮盒"), "客人說的話不會放進叫醒的那一通"); assert.ok(s.cs()[GUEST]); assert.equal(toBoss().length, 0);
  const t = await s.call("next_work"); has(t, /1 位客人/); has(await s.call("shop_look", { what: "customers" }), /禮盒/);
  await s.call("shop_do", { what: "reply", job: codeIn(t), to: s.cs()[GUEST].c, text: "可以喔，下單時在備註寫「禮盒」就好" });
  assert.match(pushes.filter((p) => p.to === GUEST).at(-1).messages[0].text, /禮盒/); assert.ok(!s.cs()[GUEST]);
});
test("客人問自己的訂單：機器人看得到他自己的進度，看不到電話、地址、廠商；別人的訂單不會出現", async () => {
  const s = await setup(), seen = []; Object.assign(s.env, { ANTHROPIC_API_KEY: "k", CATALOG_URL: "https://x.test/catalog.json" }); MODEL("幫您看到了，正在湊單中", seen);
  const o = (id, uid) => ({ id, uid, name: "小安", at: "2026-12-30 12:00", ts: NOON - 864e5, qty: 3, total: 960, status: "待付款", tier: "normal", notes: [], form: { pay: "LINE Pay", phone: "0912000111", name: "王小明", store: "測試門市" }, lines: [{ c: "1", n: "杯子", b: "測試", m: "丸眞株式会社", q: 3, sub: 960 }] });
  for (const [id, u] of [["ZW1", GUEST], ["ZW2", TWO]]) { s.m.set("o:" + id, JSON.stringify(o(id, u))); s.m.set("ou:" + u, JSON.stringify([id])); }
  s.m.set("ct:" + GUEST, "wholesale");
  await chat(s.env, "我的訂單什麼時候會寄出呀想知道一下");
  const all = JSON.stringify(seen.map((x) => x.messages));
  assert.ok(seen.length, "有問到模型"); assert.match(all, /ZW1/); assert.match(all, /第 1 組：付款後開始湊單/); assert.doesNotMatch(all, /ZW2|0912000111|測試門市|王小明|丸眞/);
});

/* Claude 當調度員：其他幾家照樣接著做 */
const TEAM = { claude: { n: "Claude", mods: ["cs", "code"] }, chatgpt: { n: "ChatGPT", mods: ["copy", "poster"] }, grok: { n: "Grok Bot", mods: ["post"] } };
async function team(jobs) {
  const s = await setup({ daily: [] }), urls = (await s.boss("PUT", { ai: ["chatgpt", "grok"] })).urls;
  const as = (ai) => async (name, args = {}) => (await (await worker.fetch(new Request("https://x" + new URL(urls[ai]).pathname, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), s.env, { waitUntil() {} })).json()).result?.content[0].text;
  const gpt = as("chatgpt"), grok = as("grok"); await gpt("next_work"); await grok("next_work"); fires.length = 0;
  await s.plan({ ais: TEAM, jobs, rev: 2 });
  return { ...s, gpt, grok, state: () => s.boss("GET") };
}
const fresh = (id, more) => job(id, { ai: "chatgpt", since: NOON, ...more });
test("調度員：新的事先叫醒 Claude 分工，別家等它一下；分好之後照它分的做，帶著它補充的那一句", async () => {
  const s = await team([fresh("t1/s1"), fresh("t2/s1", { raw: "跟王小姐 0912-345-678 說", t: "回電" })]);
  assert.equal(fires.length, 1, "有新的事就叫醒"); has(await s.gpt("next_work"), /沒有要給你/);
  const t = await s.call("next_work"); has(t, /你是調度員/); has(t, /t1\/s1/); has(t, /chatgpt（ChatGPT/); assert.ok(!/0912/.test(t), "別家的電話不帶過去");
  has(await s.call("lead", { set: [{ job: "t1/s1", ai: "grok", tip: "標題短一點" }, { job: "t2/s1", ai: "nobody" }, { job: "沒有", ai: "grok" }] }), /給 Grok Bot[\s\S]*沒有這一家[\s\S]*找不到/);
  assert.deepEqual((await s.state()).lead, [{ id: "t1/s1", ai: "grok" }]);
  const g = await s.grok("next_work"); has(g, /工作代號：t1\/s1/); has(g, /調度員補充.*標題短一點/); has(await s.gpt("next_work"), /工作代號：t2\/s1/);
  has(await s.call("lead"), /t1\/s1.*Grok Bot｜正在做/); has(await s.call("lead", { set: [{ job: "t1/s1", ai: "claude" }] }), /已經有人在做/);
  has(await s.call("next_work"), /沒有要給你/); assert.match((await s.gpt("lead")) || "沒有", /沒有/);
});
test("小工具看進度：要老闆處理的排前面，看了不會動到任何東西，別家看不到", async () => {
  const s = await team([fresh("t1/s1", { t: "寫新品文案", ai: "claude" }), fresh("t2/s1", { t: "回電 0912-345-678", ai: "claude" })]);
  const look = () => s.call("shop_look", { what: "progress" }), zero = await look();
  assert.match(zero.text || String(zero), /^等你 0、卡住 0、在做 0、還沒開始 2、做好 0、等回覆的客人 0\n還沒開始｜/); assert.doesNotMatch(String(zero.text || zero), /0912/);
  const before = JSON.stringify(await s.state()); await look(); assert.equal(JSON.stringify(await s.state()), before);
  assert.equal(await s.gpt("shop_look", { what: "progress" }), undefined, "別家沒有這個工具");
});
test("調度員沒有來：幾分鐘後照原本的做；老闆點名的、他自己改了的，不動", async () => {
  const s = await team([fresh("t1/s1"), fresh("t2/s1", { pick: true })]);
  has(await s.gpt("next_work"), /工作代號：t2\/s1/); has(await s.gpt("next_work"), /沒有要給你/); clock += 5 * MIN; has(await s.gpt("next_work"), /工作代號：t1\/s1/);
  const u = await team([fresh("t3/s1"), fresh("t4/s1", { pick: true })]); await u.call("next_work"); has(await u.call("lead", { set: [{ job: "t4/s1", ai: "grok" }] }), /老闆指定/);
  await u.call("lead", { set: [{ job: "t3/s1", ai: "grok" }] }); await u.plan({ ais: TEAM, jobs: [fresh("t3/s1", { ai: "claude" })], rev: 3 });
  has(await u.call("next_work"), /工作代號：t3\/s1/); assert.deepEqual((await u.state()).lead, []);
});
test("調度員：分出去太久沒有人接的，回來重新分，最多兩次；只接了 Claude 一家就不用分", async () => {
  const s = await team([fresh("t1/s1")]); await s.call("next_work"); await s.call("lead", { set: [{ job: "t1/s1", ai: "grok" }] }); await s.call("next_work");
  clock += 95 * MIN; fires.length = 0; await botsTick(s.env, s.deps, clock); assert.equal(fires.length, 1); has(await s.call("next_work"), /太久沒有人接/);
  await s.call("lead", { set: [{ job: "t1/s1", ai: "claude" }] }); has(await s.call("next_work"), /工作代號：t1\/s1/);
  botsReset(); clock = NOON; const one = await setup({ daily: [], jobs: [job("t9/s1", { since: NOON })] }); has(await one.call("next_work"), /工作代號：t9\/s1/);
});
test("訂單的工作派給別家：訂單一起給它，不給客人名字和電話；別種工作、Claude 都不附", async () => {
  const { ordersFor, ORDER_JOBS } = await import("./app-help.js"), o = (id, name, status, more) => ({ id, name, status, at: "2027-01-02 10:00", qty: 2, total: 1200, lines: [{ n: "貓咪杯", q: 2 }], form: { phone: "0912345678" }, ...more });
  const deps = { buildData: async () => ({ counts: { 已付款: 1, 已出貨: 2, 已取消: 0 }, orders: [o("ZA1", "陳小美", "已出貨", { track: "E091" }), o("ZA2", "王大明", "已出貨"), o("ZA3", "林小華", "已付款")] }) };
  const t = await ordersFor({}, deps, "查一下王大明的訂單"); for (const x of ["陳小美", "王大明", "林小華", "0912345678"]) assert.ok(!t.includes(x), x);
  has(t, /【老闆說的】ZA2/); assert.ok(t.indexOf("ZA2") < t.indexOf("ZA3") && t.indexOf("ZA3") < t.indexOf("ZA1")); has(t, /物流 E091/); has(t, /貓咪杯×2/); has(t, /不用登入/); assert.ok(!t.includes("已取消 0"));
  has(await ordersFor({}, { buildData: async () => { throw new Error("KV"); } }, ""), /讀不到/); assert.ok(ORDER_JOBS.has("order") && !ORDER_JOBS.has("poster"));
  const s = await team([fresh("t1/s1", { ai: "chatgpt", m: "order", t: "查訂單", raw: "查訂單在哪裡" }), fresh("t2/s1", { ai: "chatgpt", m: "poster" }), fresh("t3/s1", { ai: "claude", m: "order" })]); clock += 5 * MIN;
  has(await s.gpt("next_work"), /後台的訂單/); assert.ok(!(await s.gpt("next_work")).includes("後台的訂單")); assert.ok(!(await s.call("next_work")).includes("後台的訂單"));
});
