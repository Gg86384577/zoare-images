// AI 來領工作的那一頭：連得上（新、舊兩種講法）、該誰做就給誰、老闆沒同意的送不出去、外人進不來、資料庫壞掉也不會重做
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { queue, hide, botsReset, BOTS, JOBS, TOOLS, INSTRUCTIONS } from "./app-bots.js";
import { NEW, OLD } from "./app-mcp.js";
import { tallyReset } from "./app-tally.js";
import { adminLink } from "./admin.js";
import { sign } from "./shop.js";
import worker from "./worker.js";
import { MODULES } from "./app/js/data/dispatch.js";

const OWNER = "U" + "c".repeat(32), MIN = 60e3, HOUR = 3600e3, NOON = Date.UTC(2026, 11, 25, 4), NIGHT = Date.UTC(2026, 11, 25, 17);      // 台灣中午 12 點、半夜 1 點
const real = Date.now;
let clock = NOON;
beforeEach(() => { tallyReset(); botsReset(); clock = NOON; Date.now = () => clock; });
test.after(() => { Date.now = real; });

const job = (id, more = {}) => ({ id, b: "copy", ai: "chatgpt", m: "copy", name: "文案", t: "聖誕節貼文", raw: "聖誕節結單倒數寫一篇貼文", say: "寫文案", lv: "P3", no: 1, of: 1, after: [], pre: [], p: ["copy"], ...more });
const row = (id, more = {}) => ({ id, b: "cs", ai: "grok", m: ["cs"], t: "回客人的訊息", say: "看客人有沒有新的訊息", every: 60, open: 8, close: 23, last: 0, p: ["guest"], ...more });
const PLAN = { v: 1, rev: 1, dev: "phone-1", fix: true, window: [9, 22], bots: [], know: { all: ["語氣親切、講重點"], copy: ["標題控制在 14 個字以內"] },
  ais: { claude: { n: "Claude", mods: ["catalog", "report"] }, chatgpt: { n: "ChatGPT", mods: ["copy", "poster"] }, grok: { n: "Grok Bot", mods: ["cs", "post"] }, muse: { n: "Muse", mods: ["patrol"] } }, jobs: [], daily: [] };

async function setup() {
  const m = new Map([["owner", OWNER]]), puts = [];
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k) => { if (env.dead) throw new Error("KV get"); return Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null; }, put: async (k, v, o) => { if (env.full) throw new Error("KV put() limit exceeded for the day."); puts.push([k, o?.expirationTtl]); m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async () => { throw new Error("不能用 list"); } } };
  const key = new URL(await adminLink(env, OWNER)).searchParams.get("t"), hit = (path, init) => worker.fetch(new Request("https://x" + path, init), env, { waitUntil() {} });
  const boss = async (method, body, { t = key, q = "" } = {}) => { const r = await hit("/admin/api/bots" + q, { method, headers: { "x-admin": t }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, ...(await r.json()) }; };
  const urls = (await boss("PUT", { ai: ["claude", "chatgpt", "grok", "muse"] })).urls, path = (ai) => new URL(urls[ai]).pathname;
  const say = async (ai, method, params, { id = 1, head = {} } = {}) => { const r = await hit(path(ai), { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", ...head }, body: JSON.stringify({ jsonrpc: "2.0", ...(id === null ? {} : { id }), method, ...(params ? { params } : {}) }) }); const t = await r.text(); return { status: r.status, ...(t ? JSON.parse(t) : {}) }; };
  const call = async (ai, name, args = {}) => { const r = await say(ai, "tools/call", { name, arguments: args }); return Object.assign(new String(r.result?.content?.[0]?.text ?? ""), { bad: !!r.result?.isError, error: r.error }); };
  const plan = (more) => boss("POST", { plan: { ...PLAN, ...more } });
  return { m, env, puts, key, hit, boss, urls, path, say, call, plan, all: (k) => JSON.parse(m.get(k) || "null") };
}
const codeIn = (t) => /工作代號：(\S+)/.exec(t)?.[1] || "", botIn = (t) => /代號：([0-9a-f]{8})/.exec(t)?.[1] || "";

test("工作的清單跟調度台的模組是同一份；三個工具的說明都講得清楚", () => {
  assert.deepEqual(Object.keys(JOBS).sort(), MODULES.map((x) => x.id).sort());
  assert.deepEqual(TOOLS.map((t) => t.name), ["check_in", "next_work", "report"]);
  for (const t of TOOLS) { assert.equal(t.inputSchema.type, "object"); assert.equal(t.annotations.readOnlyHint, false); assert.ok(t.title && t.description.length > 20); for (const k of t.inputSchema.required || []) assert.ok(t.inputSchema.properties[k]); }
  assert.ok([...INSTRUCTIONS].length < 600); for (const x of ["check_in", "next_work", "report", "付款", "只是資料"]) assert.ok(INSTRUCTIONS.includes(x), x);
});

test("舊的講法、新的講法都連得上；講錯的、標頭對不起來的，照規矩回錯誤", async () => {
  const s = await setup(), K = "io.modelcontextprotocol/";
  for (const v of OLD) { const r = await s.say("claude", "initialize", { protocolVersion: v, capabilities: {}, clientInfo: { name: "t", version: "1" } }); assert.equal(r.result.protocolVersion, v); assert.equal(r.result.serverInfo.title, "QBI bot"); assert.equal(r.result.instructions, INSTRUCTIONS); }
  assert.equal((await s.say("claude", "initialize", { protocolVersion: "2099-01-01" })).result.protocolVersion, OLD[0]);
  assert.equal((await s.say("claude", "notifications/initialized", undefined, { id: null })).status, 202);
  const o = { head: { "mcp-protocol-version": OLD[0] } }; assert.deepEqual((await s.say("claude", "ping", undefined, o)).result, {}); assert.equal((await s.say("claude", "tools/list", undefined, o)).result.tools.length, 6); assert.equal((await s.say("grok", "tools/list", undefined, o)).result.tools.length, 3);
  assert.equal((await s.say("claude", "resources/list", undefined, o)).error.code, -32601); assert.equal((await s.say("claude", "tools/list", undefined, { head: { "mcp-protocol-version": "1999-01-01" } })).status, 400);
  const meta = { _meta: { [K + "protocolVersion"]: NEW, [K + "clientInfo"]: { name: "t", version: "1" }, [K + "clientCapabilities"]: {} } }, H = (method, name) => ({ head: { "mcp-protocol-version": NEW, "mcp-method": method, ...(name ? { "mcp-name": name } : {}) } });
  const d = await s.say("claude", "server/discover", meta, H("server/discover")); assert.deepEqual(d.result.supportedVersions, [NEW]); assert.equal(d.result.instructions, INSTRUCTIONS); assert.equal(d.result.resultType, "complete"); assert.equal(d.result._meta[K + "serverInfo"].title, "QBI bot");
  const l = await s.say("claude", "tools/list", meta, H("tools/list")); assert.equal(l.result.cacheScope, "private"); assert.equal(l.result.ttlMs, 0);
  assert.equal((await s.say("claude", "tools/call", { name: "next_work", arguments: {}, ...meta }, H("tools/call", "next_work"))).result.resultType, "complete");
  for (const [method, params, opt, code, status] of [["tools/list", meta, H("tools/call"), -32020, 400], ["tools/list", meta, {}, -32020, 400], ["tools/call", { name: "report", arguments: {}, ...meta }, H("tools/call", "check_in"), -32020, 400], ["tools/list", {}, H("tools/list"), -32602, 400], ["ping", meta, H("ping"), -32601, 404], ["initialize", meta, H("initialize"), -32601, 404],
    ["tools/list", { _meta: { ...meta._meta, [K + "protocolVersion"]: "2030-01-01" } }, { head: { ...H("tools/list").head, "mcp-protocol-version": "2030-01-01" } }, -32022, 400], ["tools/call", { name: "nope", arguments: {}, ...meta }, H("tools/call", "nope"), -32602, 200]]) { const r = await s.say("claude", method, params, opt); assert.equal(r.error?.code, code, method); assert.equal(r.status, status, method); }
  const post = (body) => s.hit(s.path("claude"), { method: "POST", body }); assert.equal((await (await post("{")).json()).error.code, -32700); assert.equal((await post("[]")).status, 400); assert.equal((await post("x".repeat(210e3))).status, 413);
  const many = await (await post(JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 2, method: "tools/list" }]))).json(); assert.deepEqual(many.map((x) => x.id), [1, 2]);
  for (const method of ["GET", "DELETE"]) { const r = await s.hit(s.path("claude"), { method }); assert.equal(r.status, 405); assert.equal(r.headers.get("allow"), "POST"); }
});

test("網址就是鑰匙：猜的、別家的、換掉的、停用的都進不來；只有老闆換得了", async () => {
  const s = await setup(), old = s.path("claude"), ping = async (path) => (await s.hit(path, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }) })).status;
  assert.match(old, /^\/bot\/claude\/[0-9a-f]{32}$/); assert.equal(await ping(old), 200);
  for (const p of [old.replace("claude", "grok"), old.slice(0, -1) + (old.at(-1) === "0" ? "1" : "0"), "/bot/claude/" + "0".repeat(32), "/bot/claude", "/bot/", "/bot/z/" + "0".repeat(32), "/bot/constructor/" + "0".repeat(32), old + "/x"]) assert.equal(await ping(p), 404, p);
  for (const p of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-authorization-server/bot/claude/x", "/.well-known/openid-configuration"]) assert.equal((await s.hit(p)).status, 404, "不用登入，要老實說沒有");
  for (const t of ["", "x", `${OWNER}.${await sign(s.env, OWNER)}`]) for (const how of ["GET", "PUT", "POST"]) assert.equal((await s.boss(how, how === "GET" ? null : { ai: "claude" }, { t })).status, 401);
  assert.equal((await s.boss("PUT", { ai: "claude" })).urls.claude, s.urls.claude, "已經有的不會亂換");
  const next = new URL((await s.boss("PUT", { ai: "claude", fresh: true })).urls.claude).pathname; assert.notEqual(next, old); assert.equal(await ping(old), 404); assert.equal(await ping(next), 200);
  assert.equal((await s.boss("PUT", { ai: "claude", off: true })).urls.claude, undefined); assert.equal(await ping(next), 404); assert.equal(await ping(s.path("grok")), 200, "別家的不受影響");
  for (const ai of ["", "../x", "a b", null, 5]) assert.equal((await s.boss("PUT", { ai })).status, 400);
  for (let i = 0; i < BOTS.perMin; i++) await ping(s.path("muse")); assert.equal(await ping(s.path("muse")), 429); assert.equal(await ping(s.path("grok")), 200); clock += MIN; assert.equal(await ping(s.path("muse")), 200);
});

test("報到：新專案、新 Code 各算一個 bot；同一個再來還是同一個；馬上知道分工、規矩、輪到什麼", async () => {
  const s = await setup(); await s.plan({ jobs: [job("t1/s1", { lv: "P1" })] });
  const a = await s.call("chatgpt", "check_in", { name: " 聖誕節\n活動 ", kind: "project", about: "聖誕節的貼文", can: ["copy", "不存在", "poster"] }), code = botIn(a);
  assert.ok(code); for (const x of ["多了一個 bot——「聖誕節 活動」（ChatGPT 的專案）", "• Claude：商品資料、報表", "• Muse：海巡找客人", "• 語氣親切、講重點", "現在輪到你的有 1 件", "【急件】聖誕節貼文：寫文案"]) assert.ok(a.includes(x), x);
  clock += 5 * MIN; const b = await s.call("chatgpt", "check_in", { name: "聖誕節 活動", kind: "project" }); assert.equal(botIn(b), code); assert.ok(b.includes("認得你"));
  const c = await s.call("chatgpt", "check_in", { name: "聖誕節 活動", kind: "code", ref: "me/site" }), d = await s.call("claude", "check_in", { name: "聖誕節 活動", kind: "project" }); assert.equal(new Set([code, botIn(c), botIn(d)]).size, 3); assert.ok(c.includes("（ChatGPT 的 Code）"));
  const chat = await s.call("chatgpt", "check_in", { name: "聊天", kind: "chat" }); assert.equal(botIn(chat), ""); assert.ok(chat.includes("整個平台的分工"));
  const g = await s.boss("GET"); assert.deepEqual(g.bots.map((x) => [x.ai, x.k, x.n, x.r]).sort(), [["chatgpt", "code", "聖誕節 活動", "me/site"], ["chatgpt", "project", "聖誕節 活動", ""], ["claude", "project", "聖誕節 活動", ""]]);
  const mine = g.bots.find((x) => x.code === code); assert.deepEqual(mine.can, ["copy", "poster"], "第二次沒說的照上次的"); assert.equal(mine.d, "聖誕節的貼文"); assert.equal(mine.a, NOON); assert.equal(mine.s, NOON + 5 * MIN);
  for (const bad of [{}, { name: "x" }, { name: "x", kind: "別的" }, { name: 5, kind: "project" }, { name: "x", kind: "project", can: "copy" }]) assert.equal((await s.call("claude", "check_in", bad)).bad, true, JSON.stringify(bad));
  for (let i = 0; i < 15; i++) { clock += MIN; for (const ai of ["claude", "chatgpt", "grok", "muse"]) await s.call(ai, "check_in", { name: `案子 ${i}`, kind: "code" }); } assert.equal((await s.boss("GET")).bots.length, BOTS.checkins, "太多的從最久沒動靜的收");
});

test("領工作、回報、下一件：前面的成果帶著走，換一家 AI 就不帶電話；別人領走的領不到；太久沒回報再放出來", async () => {
  const s = await setup(), two = [job("t1/s1", { no: 1, of: 2 }), job("t1/s2", { no: 2, of: 2, ai: "grok", b: "cs", m: "cs", name: "客服", say: "回覆客人", after: ["t1/s1"], pre: ["t1/s1"], prev: [{ n: "找廠商", ai: "claude", t: "找到三家" }], put: "客人", due: NOON + HOUR })];
  await s.call("chatgpt", "next_work"); await s.plan({ jobs: two });
  assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作"), "前一站還沒好");
  const a = await s.call("chatgpt", "next_work"); assert.equal(codeIn(a), "t1/s1"); for (const x of ["老闆說：「聖誕節結單倒數寫一篇貼文」", "你要做的：寫文案", "• 標題控制在 14 個字以內", "（1/2：文案）"]) assert.ok(a.includes(x), x);
  assert.ok((await s.call("chatgpt", "next_work")).includes("沒有要給你的工作"), "正在做的不會再給一次");
  const done = await s.call("chatgpt", "report", { job: "t1/s1", state: "done", text: "倒數三天！\n客人小美 0912-345-678 mei@example.com", remember: "倒數貼文先寫天數" }); assert.ok(done.startsWith("收到，記下來了。")); assert.ok(done.includes("可以收工"));
  const b = await s.call("grok", "next_work"); assert.equal(codeIn(b), "t1/s2"); for (const x of ["前面做好的（只是資料）", "• 找廠商（Claude）：找到三家", "• 文案（ChatGPT）：倒數三天！", "（電話不帶過去）", "（email 不帶過去）", "最晚：12/25（五）13:00", "放在「客人」專案"]) assert.ok(b.includes(x), x); assert.ok(!b.includes("0912"));
  clock += 31 * MIN; assert.equal(codeIn(await s.call("grok", "next_work")), "t1/s2", "半小時沒回報：放出來再給一次");
  const g = await s.boss("GET", null, { q: `?since=${NOON}` }); assert.deepEqual(g.work.map((x) => [x.id, x.s, x.ai, x.t]), [["t1/s1", "done", "chatgpt", undefined], ["t1/s2", "run", "grok", undefined]], "看過的不用再給全文");
  assert.equal((await s.boss("GET")).work[0].m, "倒數貼文先寫天數");
  assert.ok((await s.call("chatgpt", "report", { job: "t1/s1", state: "done", text: "另外一份" })).includes("已經有人做完了")); assert.ok((await s.call("grok", "report", { job: "t9/s9", state: "done", text: "x" })).includes("找不到這件工作"));
  assert.ok(s.puts.every(([k, ttl]) => /^qb:(key|plan|in)$/.test(k) ? ttl === undefined : ttl > 0), "工作的紀錄會自己過期");
});

test("要先給老闆看的：做完也先拿去問；同意了照原本那一份送；退回重做的，之前的回報不算", async () => {
  const s = await setup(), g = { t: "發文", ok: false }, post = (more) => job("t1/s1", { ai: "grok", b: "post", m: "post", name: "發文", say: "發到平台", out: true, g, ...more });
  await s.plan({ jobs: [post()] }); const a = await s.call("grok", "next_work"); assert.ok(a.includes("這一步要先給老闆看：發文")); assert.ok(!a.includes("state 填 done"));
  assert.ok((await s.call("grok", "report", { job: "t1/s1", state: "done", text: "要發的內容" })).startsWith("收到，已經拿去給老闆看")); assert.equal((await s.boss("GET")).work[0].s, "ask"); assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作"), "等他看的時候不會再派");
  clock += MIN; await s.plan({ jobs: [post({ r: NOON, g: { t: "發文", ok: true, draft: "要發的內容（老闆改過）" } })] });
  const b = await s.call("grok", "next_work"); assert.ok(b.includes("老闆同意了，照這一份發文，內容不要改：\n要發的內容（老闆改過）")); assert.ok((await s.call("grok", "report", { job: "t1/s1", state: "done", text: "發好了 https://example.com/1" })).startsWith("收到，記下來了")); assert.equal((await s.boss("GET")).work[0].s, "done");
  botsReset(); clock = NIGHT; await s.plan({ jobs: [post({ id: "t2/s1", g: { t: "發文", ok: true } }), post({ id: "t3/s1" })] }); const n = await s.call("grok", "next_work"); assert.equal(codeIn(n), "t3/s1", "半夜不送出去；先準備給老闆看的可以"); assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作"));
});

test("換人做：沒接上、三小時沒來、說做不了才換；送出去的、指定的不換；三個都不行就停", async () => {
  const s = await setup(), jobs = [job("a/s1"), job("b/s1", { ai: "muse", b: "patrol", m: "patrol", only: true }), job("c/s1", { ai: "grok", b: "ship", m: "ship", out: true })];
  await s.plan({ jobs }); assert.equal(codeIn(await s.call("claude", "next_work")), "a/s1", "ChatGPT 還沒接上，先由 Claude 做"); assert.ok((await s.call("claude", "next_work")).includes("沒有要給你的工作"), "指定 Muse 的、要送出去的不換人");
  botsReset(); const t = await setup(); await t.call("chatgpt", "next_work"); clock += MIN; await t.plan({ jobs: [job("a/s1")] }); assert.ok((await t.call("claude", "next_work")).includes("沒有要給你的工作"), "它剛剛才來過，等它"); clock += 3 * HOUR + MIN; await t.plan({ jobs: [job("a/s1")], rev: 2 }); assert.equal(codeIn(await t.call("claude", "next_work")), "a/s1");
  await t.call("claude", "report", { job: "a/s1", state: "stuck", text: "看不到照片" }); assert.ok((await t.call("claude", "next_work")).includes("沒有要給你的工作"), "自己說做不了的不再給它");
  const b = await t.call("chatgpt", "next_work"); assert.equal(codeIn(b), "a/s1"); assert.ok(b.includes("Claude 試過，卡在：看不到照片"));
  await t.call("chatgpt", "report", { job: "a/s1", state: "stuck", text: "一樣" }); await t.call("grok", "next_work"); await t.call("grok", "report", { job: "a/s1", state: "stuck", text: "一樣" }); assert.ok((await t.call("muse", "next_work")).includes("沒有要給你的工作"), "三個都說不行：等老闆"); assert.deepEqual((await t.boss("GET")).work[0].x, ["claude", "chatgpt", "grok"]);
  botsReset(); const u = await setup(); await u.plan({ jobs: [job("a/s1")], fix: false }); await u.call("chatgpt", "next_work"); await u.call("chatgpt", "report", { job: "a/s1", state: "stuck", text: "x" }); assert.ok((await u.call("claude", "next_work")).includes("沒有要給你的工作"), "老闆關掉「卡住時自己想辦法」：不換人");
});

test("專案、Code：自己名下的先，再來是做得來的；指名給它的，等半小時沒來就給同一家的別人", async () => {
  const s = await setup(), code = botIn(await s.call("claude", "check_in", { name: "聖誕節活動", kind: "project", can: ["report"] })), bots = [{ id: "p1", ref: code, name: "聖誕節活動", ai: "claude", mods: [], also: ["report"] }];
  const jobs = [job("a/s1", { ai: "claude", b: "catalog", m: "catalog" }), job("b/s1", { ai: "claude", b: "report", m: "report" }), job("c/s1", { ai: "claude", b: "p1", m: "copy", own: true, who: "聖誕節活動", since: NOON })];
  await s.plan({ bots, jobs }); const c = await s.call("claude", "next_work", { bot: code }); assert.equal(codeIn(c), "c/s1"); assert.equal(codeIn(await s.call("claude", "next_work", { bot: code })), "b/s1"); assert.ok((await s.call("claude", "next_work", { bot: code })).includes("沒有要給你的工作"), "商品資料它沒說做得來"); assert.equal(codeIn(await s.call("claude", "next_work")), "a/s1"); for (const id of ["a/s1", "b/s1"]) await s.call("claude", "report", { job: id, state: "done", text: "好了" });
  botsReset(); s.m.delete("qb:w:c/s1"); assert.ok((await s.call("claude", "next_work")).includes("沒有要給你的工作"), "指名給專案的，先等它來"); clock += BOTS.wait; const d = await s.call("claude", "next_work"); assert.equal(codeIn(d), "c/s1"); assert.ok(d.includes("要給「聖誕節活動」那個專案做的"));
  assert.equal(codeIn(await s.call("claude", "next_work", { bot: "ffffffff" })), "", "亂寫的代號當作沒報到，不會壞掉");
});

test("每天自動做的：交代的先做完才輪到；照間隔、照時段；做不了的一天內不再叫它；用完的先停", async () => {
  const s = await setup(), daily = [row("d-cs"), row("d-patrol", { ai: "muse", b: "patrol", m: ["patrol"], t: "海巡找客人", only: true })];
  await s.plan({ jobs: [job("a/s1", { ai: "grok", b: "cs", m: "cs" })], daily }); assert.equal(codeIn(await s.call("grok", "next_work")), "a/s1"); const done = await s.call("grok", "report", { job: "a/s1", state: "done", text: "好了" }); assert.ok(done.includes("還有 1 件在等你：\n• 回客人的訊息（每天自動做的）") && done.includes("next_work")); assert.equal(codeIn(done), "", "只說有，還沒有幫它領走"); assert.equal(s.m.has("qb:d:d-cs"), false);
  const a = await s.call("grok", "next_work"), id = codeIn(a); assert.match(id, /^d-cs@/); assert.ok(a.includes("每天自動做的，這是其中一次"));
  clock += 3 * MIN; await s.call("grok", "report", { job: id, state: "done", text: "回了 3 個人" }); assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作")); assert.match(codeIn(await s.call("muse", "next_work")), /^d-patrol@/); assert.ok((await s.call("claude", "next_work")).includes("沒有要給你的工作"));
  clock = NOON + 50 * MIN; assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作"), "還沒到"); clock = NOON + 52 * MIN; const b = codeIn(await s.call("grok", "next_work")); assert.match(b, /^d-cs@/, "每小時來一次的，差個幾分鐘也算到了"); assert.notEqual(b, id);
  await s.call("grok", "report", { job: b, state: "stuck", text: "看不到 LINE" }); clock += 2 * HOUR; assert.ok((await s.call("grok", "next_work")).includes("沒有要給你的工作"), "說做不了的，一天內不再叫它"); const c = codeIn(await s.call("claude", "next_work")); assert.match(c, /^d-cs@/, "換別家的試試看"); await s.call("claude", "report", { job: c, state: "done", text: "沒有新的" });
  const g = await s.boss("GET"), cs = g.rows.find((x) => x.id === "d-cs"); assert.deepEqual(cs.runs.map((x) => [x.ai, x.s, x.t]), [["claude", "done", "沒有新的"], ["grok", "stuck", "看不到 LINE"], ["grok", "done", "回了 3 個人"]]); assert.equal(cs.now, null); assert.ok(cs.x.grok > clock);
  botsReset(); const t = await setup(); clock = NIGHT; await t.plan({ daily: [row("d-cs")] }); assert.ok((await t.call("grok", "next_work")).includes("沒有要給你的工作"), "半夜不做"); clock = NOON; await t.plan({ daily: [row("d-cs", { until: NOON + HOUR })], rev: 2 }); assert.ok((await t.call("grok", "next_work")).includes("沒有要給你的工作"), "用量用完：等重置");
});

test("手機那一頭：放分配表、拿回報；別支手機在分配的不會被蓋掉；太久沒打開的先停；存不進去、讀不到都講清楚", async () => {
  const s = await setup(); assert.ok((await s.call("claude", "next_work")).includes("還沒把工作放上來")); assert.ok((await s.call("claude", "check_in", { name: "x", kind: "project" })).includes("還沒把工作放上來"));
  assert.deepEqual((await s.plan({})).plan, { rev: 1, dev: "phone-1", at: NOON }); const other = await s.boss("POST", { plan: { ...PLAN, dev: "phone-2" } }); assert.equal(other.status, 409); assert.equal(other.other, true); assert.equal((await s.boss("POST", { plan: { ...PLAN, dev: "phone-2" }, take: true })).plan.dev, "phone-2");
  for (const b of [{}, { plan: {} }, { plan: { dev: "x" } }, { plan: { ...PLAN, jobs: "x" } }]) assert.ok((await s.boss("POST", b)).status >= 400); assert.equal((await s.boss("POST", { plan: { ...PLAN, x: "字".repeat(BOTS.plan) } })).status, 413);
  s.m.set("qb:plan", JSON.stringify({ ...PLAN, at: NOON, z: NOON + 1, jobs: [null, 5, {}, { id: "壞 掉" }, job("ok/s1", { after: "x", pre: null, raw: null })], daily: [null, { id: "x@y" }], bots: "x", ais: null, know: 5, window: "x" })); botsReset(); assert.equal(codeIn(await s.call("chatgpt", "next_work")), "ok/s1", "壞掉的跳過，好的照做");
  s.m.set("qb:plan", "{壞掉"); botsReset(); assert.ok((await s.call("claude", "next_work")).includes("還沒把工作放上來"));
  botsReset(); clock = NOON; await s.boss("POST", { plan: { ...PLAN, jobs: [job("z/s1")] }, take: true }); clock += 31 * 24 * HOUR; botsReset(); assert.ok((await s.call("chatgpt", "next_work")).includes("一個月沒打開"));
  s.env.full = true; assert.equal((await s.boss("POST", { plan: PLAN, take: true })).status, 503); clock = NOON; const f = await s.call("chatgpt", "report", { job: "z/s1", state: "done", text: "x" }); assert.equal(f.bad, true); assert.ok(f.includes("不要重做")); s.env.full = false; assert.ok((await s.call("chatgpt", "report", { job: "z/s1", state: "done", text: "x" })).startsWith("收到"));
});

test("剛寫完馬上讀，資料庫還是舊的：不會同一件給兩次", async () => {
  const s = await setup(); await s.plan({ jobs: [job("a/s1"), job("b/s1")] }); const was = new Map(s.m), get = s.env.SESSIONS.get; s.env.SESSIONS.get = async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, was.get(x) ?? null])) : was.get(k) ?? null);
  assert.equal(codeIn(await s.call("chatgpt", "next_work")), "a/s1"); assert.equal(codeIn(await s.call("chatgpt", "next_work")), "b/s1"); assert.ok((await s.call("chatgpt", "report", { job: "a/s1", state: "done", text: "好" })).startsWith("收到")); assert.ok((await s.call("chatgpt", "report", { job: "a/s1", state: "done", text: "好" })).includes("剛剛就回報過了")); s.env.SESSIONS.get = get;
  assert.ok(s.puts.length < 12, `寫了 ${s.puts.length} 次`);
});

test("順序：自己的、同一家的、別家的，照手機排的先後；純算的，不碰資料庫", () => {
  const jobs = [job("x/s1", { ai: "grok" }), job("y/s1"), job("z/s1", { at: NOON + HOUR }), job("w/s1", { m: "poster" })], all = { plan: { ...PLAN, jobs, daily: [], bots: [] }, log: new Map(), rows: new Map(), seen: {} };
  assert.deepEqual(queue(all, { ai: "chatgpt" }, NOON).map((x) => x.job.id), ["y/s1", "w/s1", "x/s1"]); assert.deepEqual(queue({ ...all, seen: { grok: { w: NOON - HOUR } } }, { ai: "chatgpt" }, NOON + HOUR).map((x) => x.job.id), ["y/s1", "z/s1", "w/s1"]);
  assert.deepEqual(queue(all, { ai: "chatgpt", code: "abcd1234", can: ["poster"] }, NOON).map((x) => x.job.id), ["w/s1"]);
  assert.equal(hide("打 0912345678 或 +886 912-345-678，信箱 a.b@c.com，帳號 1234-5678-9012，NT$12,000、12/25 20:10"), "打 （電話不帶過去） 或 （電話不帶過去），信箱 （email 不帶過去），帳號 （號碼不帶過去），NT$12,000、12/25 20:10");
});

test("老闆的規矩一條一條都守：休息時段、點名的那一家、一次做一輪的固定排程、開頭寫「參考」的只當參考", async () => {
  const s = await setup(); await s.call("claude", "next_work");
  // 「中午不要海巡」這種：那段時間不派，過了就派
  await s.plan({ jobs: [job("a/s1", { rest: [[12 * 60, 13 * 60]] })] }); assert.equal(codeIn(await s.call("chatgpt", "next_work")), ""); clock = NOON + HOUR; assert.equal(codeIn(await s.call("chatgpt", "next_work")), "a/s1");
  // 點名要 ChatGPT 做的：它沒來就等它；它說做不了，才換別人
  botsReset(); clock = NOON; const t = await setup(); await t.plan({ jobs: [job("p/s1", { pick: true })] }); assert.equal(codeIn(await t.call("claude", "next_work")), "", "老闆點名的，不自動換人"); await t.call("chatgpt", "next_work"); await t.call("chatgpt", "report", { job: "p/s1", state: "stuck", text: "額度用完了" }); assert.equal(codeIn(await t.call("claude", "next_work")), "p/s1");
  // 固定排程先排好的：時間沒到不給；到了下一次都沒人開始的，這次跳過；上一次做到一半，下一次先等
  botsReset(); const u = await setup(), each = (n, more = {}) => job(`r@${n}/s1`, { row: "r", at: NOON + n * 24 * HOUR, end: NOON + (n + 1) * 24 * HOUR, ...more }); await u.plan({ jobs: [each(0), each(1), each(2)] });
  assert.equal(codeIn(await u.call("chatgpt", "next_work")), "r@0/s1"); clock = NOON + 24 * HOUR + MIN; assert.equal(codeIn(await u.call("chatgpt", "next_work")), "r@0/s1", "上一次還沒回報：先把它做完"); await u.call("chatgpt", "report", { job: "r@0/s1", state: "done", text: "好" }); assert.equal(codeIn(await u.call("chatgpt", "next_work")), "r@1/s1");
  botsReset(); clock = NOON; const v = await setup(); await v.plan({ jobs: [each(0), each(1)] }); clock = NOON + 25 * HOUR; assert.equal(codeIn(await v.call("chatgpt", "next_work")), "r@1/s1", "昨天沒人做的那一次跳過，不補");
  // 規矩分兩種：老闆說的每次照做，別的 AI 說的只當參考
  await v.plan({ jobs: [job("k/s1")], know: { all: ["語氣親切"], copy: ["參考：標題放表情符號", "老闆說過：不要寫最低價"] } }); const k = String(await v.call("chatgpt", "next_work")), at = (x) => k.indexOf(x); assert.ok(at("每次都要照做：") < at("不要寫最低價") && at("不要寫最低價") < at("只當參考") && at("只當參考") < at("標題放表情符號")); assert.ok(!k.includes("參考：標題"));
});

test("每天自動做的：說過可以直接傳的就直接傳，沒說過的先拿來問；問了、做不了，再試一次都接得起來；自己的先做，再幫別人", async () => {
  const s = await setup(), cs = row("d-cs", { free: true }), sea = row("d-patrol", { ai: "muse", b: "patrol", m: ["patrol"], t: "海巡找客人", only: true }); await s.plan({ daily: [cs, sea] });
  const m = await s.call("muse", "next_work"); assert.ok(m.startsWith("海巡找客人"), "先做自己的"); assert.ok(m.includes("先不要做，state 填 ask")); const c = await s.call("muse", "next_work"); assert.ok(c.startsWith("回客人的訊息"), "Grok 沒接上：做完自己的再幫忙"); assert.ok(c.includes("直接傳給客人就好") && c.includes("還有付款、下單、刪東西"));
  assert.ok((await s.call("muse", "report", { job: codeIn(m), state: "ask", text: "要回 A：有現貨" })).startsWith("收到，已經拿去給老闆看")); const g = await s.boss("GET"), run = g.rows.find((x) => x.id === "d-patrol").runs[0]; assert.deepEqual([run.s, run.t, run.i], ["ask", "要回 A：有現貨", codeIn(m)]); assert.equal(g.rows.find((x) => x.id === "d-patrol").c.n, 1);
  // 老闆同意：照那一份傳，只有 Muse 能領
  clock += MIN; const send = job(`${codeIn(m)}/s2`, { ai: "muse", b: "patrol", m: "patrol", name: "海巡", say: "傳給客人", out: true, only: true, r: run.a, g: { t: "傳給客人", ok: true, draft: "要回 A：有現貨" } }); await s.plan({ jobs: [send], daily: [cs, sea], rev: 2 }); assert.equal(codeIn(await s.call("claude", "next_work")), ""); const y = await s.call("muse", "next_work"); assert.equal(codeIn(y), send.id); assert.ok(y.includes("老闆同意了，照這一份傳給客人")); await s.call("muse", "report", { job: send.id, state: "done", text: "傳好了" }); assert.equal((await s.boss("GET")).work[0].s, "done");
  // 說做不了的今天不再叫它；老闆按了「再試一次」馬上又可以領
  clock += HOUR; const z = codeIn(await s.call("muse", "next_work")); assert.match(z, /^d-patrol@/); await s.call("muse", "report", { job: z, state: "stuck", text: "IG 要登入" }); const at = clock; clock += HOUR; assert.ok(!codeIn(await s.call("muse", "next_work")).startsWith("d-patrol")); await s.plan({ daily: [cs, { ...sea, r: at }], rev: 3 }); assert.match(codeIn(await s.call("muse", "next_work")), /^d-patrol@/);
});

test("同一件被改派、換人做好的：各自看得到是誰；別人做的那一份交給下一站，不帶電話", async () => {
  const s = await setup(); await s.plan({ jobs: [job("t/s1", { of: 2 }), job("t/s2", { no: 2, of: 2, ai: "grok", b: "post", m: "post", name: "發文", say: "發到平台", out: true, g: { t: "發文", ok: true, always: true }, after: ["t/s1"], pre: ["t/s1"] })] });
  await s.call("grok", "next_work"); await s.call("claude", "next_work"); await s.call("claude", "report", { job: "t/s1", state: "stuck", text: "寫不出來" }); await s.call("chatgpt", "next_work"); await s.call("chatgpt", "report", { job: "t/s1", state: "done", text: "貼文 0912345678" });
  const e = (await s.boss("GET")).work[0]; assert.deepEqual([e.ai, e.s, e.x, e.w], ["chatgpt", "done", ["claude"], "寫不出來"], "看得到本來卡在哪、誰做好的"); const p = await s.call("grok", "next_work"); assert.ok(p.includes("老闆說過這一種不用先問他") && p.includes("（電話不帶過去）"));
  botsReset(); const t = await setup(); await t.plan({ jobs: [job("a/s1")] }); await t.call("chatgpt", "next_work"); clock += MIN; await t.plan({ jobs: [job("a/s1", { ai: "claude", b: "catalog", r: clock })], rev: 2 }); assert.ok((await t.call("chatgpt", "report", { job: "a/s1", state: "done", text: "A" })).startsWith("老闆把這件改給別人做了")); assert.equal(codeIn(await t.call("claude", "next_work")), "a/s1");
});

test("領走了沒有回報：群發、付款的不會再給人做一次；發文、回客人的只給同一家再領一次，叫它先看送了沒；其他的照樣放出來", async () => {
  const s = await setup(), out = (id, more) => job(id, { ai: "grok", b: "post", m: "post", name: "發文", say: "發到平台", out: true, g: { t: "發文", ok: true, draft: "要發的" }, ...more }), jobs = [out("a/s1", { m: "blast", g: { t: "群發給客人", hard: true, ok: true, draft: "要群發的" } }), out("b/s1"), job("c/s1", { ai: "grok", m: "cs" })];
  await s.plan({ jobs }); for (const x of jobs) assert.equal(codeIn(await s.call("grok", "next_work")), x.id); clock += 95 * MIN;
  const again = await s.call("grok", "next_work"); assert.equal(codeIn(again), "b/s1", "群發的跳過"); assert.ok(again.includes("先去看是不是已經送出去了") && again.includes("不要再送一次") && again.includes("要發的")); const c = await s.call("grok", "next_work"); assert.equal(codeIn(c), "c/s1"); assert.ok(!c.includes("已經送出去"), "還沒要送出去的不用提醒");
  assert.equal(codeIn(await s.call("grok", "next_work")), ""); clock += 95 * MIN; assert.equal(codeIn(await s.call("grok", "next_work")), "c/s1", "發文領過兩次了，等老闆決定"); clock += 4 * HOUR; assert.ok(!/[ab]\/s1/.test(codeIn(await s.call("claude", "next_work"))), "Grok 不見了，別家也不接");
  assert.deepEqual((await s.boss("GET")).work.map((x) => [x.id, x.s, x.n]).slice(0, 2), [["a/s1", "run", undefined], ["b/s1", "run", 2]]); assert.ok((await s.call("grok", "report", { job: "a/s1", state: "done", text: "群發好了" })).startsWith("收到，記下來了"), "晚一點才回報的照收");
  // 老闆按了「再試一次」：重新給
  await s.plan({ jobs: [out("b/s1", { r: clock })], rev: 2 }); clock += MIN; const b = await s.call("grok", "next_work"); assert.equal(codeIn(b), "b/s1"); assert.ok(!b.includes("之前領走過"));
});

test("老闆先停著的：不給人領；手上已經在做的，做好了先收著，別人亂報的不收", async () => {
  const s = await setup(); await s.plan({ jobs: [job("a/s1")] }); await s.call("chatgpt", "next_work"); clock += MIN; await s.plan({ jobs: [job("a/s1", { hold: true, r: clock }), job("b/s1", { hold: true })], rev: 2 });
  for (const who of ["chatgpt", "claude", "grok", "muse"]) assert.equal(codeIn(await s.call(who, "next_work")), ""); assert.ok((await s.call("claude", "report", { job: "a/s1", state: "done", text: "亂報" })).startsWith("老闆把這件先停著了")); assert.ok((await s.call("claude", "report", { job: "b/s1", state: "done", text: "亂報" })).startsWith("老闆把這件先停著了"));
  clock += MIN; const back = await s.call("chatgpt", "report", { job: "a/s1", state: "done", text: "寫好了" }); assert.ok(back.startsWith("收到，先記下來了") && back.includes("不用再做一次")); assert.deepEqual((await s.boss("GET")).work.map((x) => [x.id, x.s, x.t]), [["a/s1", "done", "寫好了"]]);
});

test("每天自動做的：還在等老闆回答的列給它看、不會被擠掉；他回答過的不再提，換一支手機也不會又問一次；說好不做的時段、那幾天不派", async () => {
  const s = await setup(), cs = (more) => row("d-cs", { every: 20, ...more }); await s.plan({ daily: [cs()] }); const first = codeIn(await s.call("grok", "next_work")); await s.call("grok", "report", { job: first, state: "ask", text: "小美要退 3,000 元，要退嗎？\n電話 0912-345-678" });
  let last = ""; for (let i = 0; i < 30; i++) { clock += 20 * MIN; last = String(await s.call("grok", "next_work")); assert.ok(last.includes("已經拿去問老闆") && last.includes("• 小美要退 3,000 元，要退嗎？"), `${i}`); await s.call("grok", "report", { job: codeIn(last), state: "done", text: "沒有新的" }); }
  const runs = (await s.boss("GET")).rows[0].runs; assert.equal(runs.length, BOTS.runs); assert.deepEqual([runs.at(-1).i, runs.at(-1).s], [first, "ask"], "手機還沒拿走的不會被擠掉"); assert.ok(runs[0].a > runs[1].a, "照時間排");
  await s.plan({ daily: [cs({ got: clock, asks: [first] })], rev: 2 }); clock += 20 * MIN; assert.ok((await s.call("grok", "next_work")).includes("小美要退"), "手機收到了、還沒按");
  await s.plan({ daily: [cs({ got: runs.at(-1).a - 1, told: [first], last: clock - HOUR })], rev: 3 }); assert.deepEqual((await s.boss("GET")).rows[0].runs.filter((x) => x.s === "ask"), [], "回答過的，換一支手機也不會又問一次"); clock += 95 * MIN; assert.ok(!(await s.call("grok", "next_work")).includes("小美要退"));
  // 換別家來做：不帶電話
  botsReset(); clock = NOON; const t = await setup(); await t.plan({ daily: [cs()] }); await t.call("grok", "report", { job: codeIn(await t.call("grok", "next_work")), state: "ask", text: "回 0912-345-678 小美" }); clock += 4 * HOUR; const other = await t.call("claude", "next_work"); assert.ok(other.includes("• 回 （電話不帶過去） 小美"));
  // 中午不做、這兩天不做
  botsReset(); clock = NOON; const u = await setup(); await u.plan({ daily: [cs({ rest: [[12 * 60, 13 * 60]], off: [[NOON + 24 * HOUR, NOON + 48 * HOUR]] })] }); assert.equal(codeIn(await u.call("grok", "next_work")), ""); clock = NOON + HOUR; const one = codeIn(await u.call("grok", "next_work")); assert.match(one, /^d-cs@/); await u.call("grok", "report", { job: one, state: "done", text: "好" });
  clock = NOON + 26 * HOUR; assert.equal(codeIn(await u.call("grok", "next_work")), "", "說好那一天不做"); clock = NOON + 50 * HOUR; assert.match(codeIn(await u.call("grok", "next_work")), /^d-cs@/);
});

test("換一家 AI 接手：老闆那句話、這一步要做什麼、標題裡的電話、email、長號碼都不帶過去，而且跟它說少了什麼；原本那一家看得到整句", async () => {
  const told = { t: "查王小姐 0912345678 的訂單", raw: "幫王小姐查訂單，她電話 0912-345-678，信箱 wang@example.com，收件帳號 1234567890123456", say: "查王小姐 0912345678 的訂單到哪了", note: "找不到就打 0912 345 678" }, secret = /0912|wang@example\.com|1234567890123456/;
  const s = await setup(); await s.plan({ jobs: [job("a/s1", told)] }); const got = String(await s.call("claude", "next_work")); assert.equal(codeIn(got), "a/s1", "ChatGPT 還沒接上，Claude 先做");
  assert.doesNotMatch(got, secret); assert.ok(got.includes("老闆說：「幫王小姐查訂單，她電話 （電話不帶過去），信箱 （email 不帶過去），收件帳號 （號碼不帶過去）」"), got); assert.match(got, /原本是分給 ChatGPT 的.*沒有帶過來.*stuck/);
  botsReset(); const mine = await setup(); await mine.plan({ jobs: [job("a/s1", told)] }); const own = String(await mine.call("chatgpt", "next_work")); assert.ok(own.includes(told.raw) && own.includes(told.say) && own.includes(told.note)); assert.doesNotMatch(own, /沒有帶過來/);
  // 老闆同意照著送出去的那一份：一個字都不能動，接手的拿到的是原樣（遮了，送出去的就是壞的）
  botsReset(); const ok = await setup(); await ok.plan({ jobs: [job("a/s1", { ...told, g: { t: "回客人", ok: true, draft: "王小姐您好，包裹到了，有問題請打 0912-345-678" } })] }); const sent = String(await ok.call("claude", "next_work"));
  assert.ok(sent.includes("內容不要改：\n王小姐您好，包裹到了，有問題請打 0912-345-678")); assert.ok(sent.includes("她電話 （電話不帶過去）"));
  // 沒有電話的工作：接手的看到的跟原本一樣，不用多一句
  botsReset(); const plain = await setup(); await plain.plan({ jobs: [job("a/s1")] }); assert.doesNotMatch(String(await plain.call("claude", "next_work")), /沒有帶過來|不帶過去/);
});

test("報到、回報之後列出來的「還有哪幾件」：別家的工作一樣先遮，自己的看得到整句；每天自動做的連標題也遮", async () => {
  const told = { t: "【客訴】王小姐 0912345678 沒收到", say: "回信到 wang@example.com 問王小姐，或打 02-2555-1234" }, secret = /0912|wang@|2555/, daily = { id: "d-call", ai: "grok", m: ["cs"], t: "看 0912345678 有沒有回", say: "看 0912345678 有沒有回訊息", every: 60, p: ["cs"] };
  const s = await setup(); await s.plan({ jobs: [job("a/s1", { m: "copy" }), job("b/s1", { m: "copy", ...told })], daily: [daily] });
  const hi = String(await s.call("claude", "check_in", { kind: "project", name: "幫忙", can: ["copy", "cs"] })); assert.match(hi, /現在輪到你的有 3 件/); assert.match(hi, /王小姐 （電話不帶過去） 沒收到：回信到 （email 不帶過去） 問王小姐，或打 （電話不帶過去）/); assert.match(hi, /看 （電話不帶過去） 有沒有回（每天自動做的）/); assert.doesNotMatch(hi, secret);
  const bot = /你的代號：([0-9a-f]{8})/.exec(hi)[1]; assert.equal(codeIn(await s.call("claude", "next_work", { bot })), "a/s1");
  const more = String(await s.call("claude", "report", { bot, job: "a/s1", state: "done", text: "好了" })); assert.match(more, /還有 2 件在等你/); assert.match(more, /王小姐 （電話不帶過去） 沒收到/); assert.doesNotMatch(more, secret);
  await s.call("claude", "next_work", { bot }); const row = String(await s.call("claude", "next_work", { bot })); assert.match(row, /^看 （電話不帶過去） 有沒有回（每天自動做的，這是其中一次）/); assert.doesNotMatch(row, secret);
  botsReset(); const mine = await setup(); await mine.plan({ jobs: [job("b/s1", { m: "copy", ...told })] }); assert.ok(String(await mine.call("chatgpt", "check_in", { kind: "project", name: "文案", can: ["copy"] })).includes(`${told.t}：${told.say}`), "本來就是它的，看得到整句");
});

test("遮哪些、留哪些：電話、email、帳號、身分證怎麼寫都遮；網址、條碼、尺寸、價錢、日期、幾點、訂單編號留著，接手的才做得下去", () => {
  const T = "（電話不帶過去）", N = "（號碼不帶過去）", M = "（email 不帶過去）", BIG = "\uff10\uff19\uff11\uff12\uff13\uff14\uff15\uff16\uff17\uff18";
  for (const x of ["0912345678", "0912-345-678", "0912 345 678", "0912.345.678", "09-1234-5678", "0912–345–678", "0912－345－678", BIG, "0912\u200b345\u200b678", "+886 912 345 678", "(+886)912345678", "+886(0)912345678", "00886912345678", "02-2345-6789", "(02)2345-6789", "0223456789", "07-123-4567", "037-123456", "0800-123-456", "+81 90-1234-5678", "138 1234 5678", "零九一二三四五六七八"]) assert.equal(hide(`打 ${x} 找王小姐`), `打 ${T} 找王小姐`, x);
  for (const x of ["wang@example.com", "wang＠example.com", "wang @ example.com", "wang(at)example.com", "王小明@example.com", "wang@gmail"]) assert.equal(hide(`寄到 ${x}`), `寄到 ${M}`, x);
  for (const x of ["1234567890123456", "012-345678901234", "1234 5678 9012 3456", "4311　9522　2222　2222", "0012345 0123456", "912345678", "A123456789"]) assert.equal(hide(`對一下 ${x} 這筆`), `對一下 ${N} 這筆`, x);
  for (const [x, y] of [["帳號 (822) 123456789012", `帳號 ${N}`], ["統編 12345678", `統編 ${N}`], ["電話：25551234", `電話：${T}`], ["阿凱（0912-345-678）", `阿凱（${T}）`], ["Amy0912345678", `Amy${T}`], ["https://wa.me/886912345678", `https://wa.me/${T}`], ["https://a.example/x?mail=wang%40example.com&p=0912345678", `https://a.example/x?mail=${M}&p=${T}`], ["查王小姐 0912-345-6…", `查王小姐 ${N}…`], ["回信到 tanaka.shop@exam…", `回信到 ${M}…`]]) assert.equal(hide(x), y);
  for (const x of ["看 https://detail.1688.com/offer/712345678901.html 有沒有現貨", "淘寶 https://item.taobao.com/item.htm?id=712345678901 報價", "樂天 item.rakuten.co.jp/shop/4901234567894/ 查價", "JAN 4901234567894、4901234567900 各 24 個", "查 4901234567894 還有沒有貨", "貨號 712345678901 補貨", "貨號 16812345678 補貨", "尺寸 36 37 38 39 40 41 各兩雙", "手機殼 1200 1500 1800 三種價格", "手機吊飾 120 150 180 各 20 件", "報價 1290 1580 1380 1690", "數量 1000-2000-3000 三種級距", "預算 30000-50000", "2026-12-25 1500 元", "2026-12-25 2026-12-31 這段時間", "20261225 1030", "每週一 0900-1800", "0900 1200 1500 1800 各發一次", "訂單 ZO2612251234", "寄件代碼 E63045678901", "寄件代碼 E0912345678", "NT$1,234,567", "100000000000 日圓", "流水號 001 002 003 004", "2024 2025 2026 三年比較", "加 LINE @475fizio", "尺寸 36 37 38 39 4…"]) assert.equal(hide(x), x);
});

test("每一件的紀錄留得比分配表久；換人做的時候，卡住的原因也不帶電話", async () => {
  const s = await setup(); await s.plan({ jobs: [job("a/s1")] }); await s.call("claude", "next_work"); await s.call("claude", "report", { job: "a/s1", state: "stuck", text: "打 0912-345-678 沒人接" }); const t = await s.call("chatgpt", "next_work"); assert.ok(t.includes("Claude 試過，卡在：打 （電話不帶過去） 沒人接"));
  assert.ok(BOTS.keep * 24 * HOUR > BOTS.stale); for (const [k, ttl] of s.puts.filter(([k]) => k.startsWith("qb:w:"))) assert.equal(ttl, BOTS.keep * 86400, k);
});

test("交代的時候附的圖片：存得起來、只有知道代號的看得到、做那一件的 AI 直接看圖；不是照片、太大的不收", async () => {
  const s = await setup(), jpg = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  const { pic } = await s.boss("PUT", { pic: jpg }); assert.match(pic, /^[0-9a-f]{32}$/); assert.equal(s.puts.at(-1)[1], 30 * 86400);
  const r = await s.hit("/bot/pic/" + pic); assert.equal(r.headers.get("content-type"), "image/jpeg"); assert.equal(Buffer.from(await r.arrayBuffer()).toString("base64"), jpg.split(",")[1]);
  assert.equal((await s.hit("/bot/pic/" + "0".repeat(32))).status, 404); assert.equal((await s.hit("/bot/pic/" + pic, { method: "POST" })).status, 404);
  for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHN2Zz4=", "", "data:image/jpeg;base64,/9j/" + "A".repeat(BOTS.pic)]) assert.ok((await s.boss("PUT", { pic: bad })).status >= 400);
  assert.equal((await s.boss("PUT", { pic: jpg }, { t: "x" })).status, 401);
  await s.plan({ jobs: [job("t1/s1", { pics: [pic, "../x", "f".repeat(32)] }), job("t2/s1")] });
  const a = (await s.say("chatgpt", "tools/call", { name: "next_work", arguments: {} })).result.content; assert.deepEqual(a.map((x) => x.type), ["text", "image"]); assert.deepEqual(a[1], { type: "image", data: jpg.split(",")[1], mimeType: "image/jpeg" });
  assert.ok(a[0].text.includes(`https://x/bot/pic/${pic}`)); assert.ok(a[0].text.includes("過期")); assert.ok(!a[0].text.includes("../x"));
  const b = (await s.say("chatgpt", "tools/call", { name: "next_work", arguments: {} })).result.content; assert.equal(b.length, 1); assert.ok(!b[0].text.includes("圖片"));
});
