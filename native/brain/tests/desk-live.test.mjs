// QBI bot 正式的樣子：手機（真的大腦）↔ 伺服器（真的 worker.js，資料放記憶體）↔ 假的 Claude、Muse（照真的規格來領工作、回報）
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../../../worker.js";
import { adminLink } from "../../../admin.js";
import { DESK, phone } from "./phone.mjs";
import { clock } from "./clock.mjs";
import { misfit } from "./swift.mjs";
import { ALL, FIT, walker } from "./walk.mjs";

clock("14:00");      // 晚上不發文：這一輪要走到發出去，所以固定在下午
const HOST = "https://desk.test", OWNER = "U" + "c".repeat(32);
/** 一間空的店：伺服器、老闆的手機、來領工作的 AI */
async function shop() {
  const kv = new Map([["owner", OWNER]]);
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, kv.get(x) ?? null])) : kv.get(k) ?? null), put: async (k, v) => { kv.set(k, String(v)); }, getWithMetadata: async (k) => ({ value: kv.has(k) ? new Response(kv.get(k)).body : null, metadata: null }), delete: async (k) => { kv.delete(k); }, list: async ({ prefix = "" }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } };
  const s = { kv, dead: false }, key = new URL(await adminLink(env, OWNER)).searchParams.get("t"), serve = (rq) => worker.fetch(rq, env, { waitUntil() {} });
  const net = async (method, url, body, headers) => { if (s.dead) return null; const r = await serve(new Request(url, { method, headers, body: method === "GET" ? undefined : body })); return { status: r.status, text: await r.text(), headers: Object.fromEntries(r.headers) }; };
  s.phone = async (kept = { zo_admin: key }) => { const p = phone({ pack: DESK, kept, conf: { live: HOST, web: HOST }, net }); await p.boot(); return p; };
  /** 一個 AI 用它的網址做一件事；回它看到的字 */
  s.ai = async (url, name, args = {}) => { const r = await serve(new Request(url, { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })), t = await r.text(); return (JSON.parse(t.startsWith("{") ? t : t.match(/data: (.*)/)[1]).result?.content || []).map((c) => c.text).join("\n"); };
  return s;
}
const urlOf = async (p, ai) => { assert.equal(await p.act("linkUrl", { ai }), true); return p.view("link", { ai }).one.url; };
const code = (t) => /工作代號：(\S+)/.exec(t)?.[1] || "";
const tasks = (p) => p.view("tree", { open: ["-"] }).branches.flatMap((b) => b.tasks);
const nodes = (p, id) => p.view("task", { id }).tree.stages.flatMap((x) => x.nodes);

test("正式版走一輪：接上 → 交代 → AI 來領 → 問你 → 用講的同意 → 做完；每一頁都放得進 Swift，也不亂猜時間", async () => {
  const s = await shop(), p = await s.phone(), { walk, bad, seen, said } = walker();
  walk(p); await p.act("linkLook"); walk(p); assert.match(p.view("overview").note.b, /還沒有 AI 接上/); assert.equal(tasks(p).length, 0, "正式版不放示範的事");
  const claude = await urlOf(p, "claude"), muse = await urlOf(p, "muse"); assert.match(claude, /^https:\/\/desk\.test\/bot\/claude\/[0-9a-f]{32}$/); assert.notEqual(claude, muse);
  await s.ai(claude, "check_in", { name: "聖誕文案", kind: "project", about: "寫聖誕檔期的文案" }); await s.ai(claude, "next_work"); const early = await s.ai(muse, "next_work"); await p.act("linkCheck", { ai: "claude" });
  const all = p.view("link").all; assert.equal(all.rows.find((r) => r.id === "claude").k, "on"); assert.equal(all.mine.length, 1); assert.match(all.mine[0].name, /聖誕文案/); walk(p);

  // 用講的交代：馬上送到伺服器，AI 一來就領得到
  const x = await p.act("siriTell", { said: "幫我寫聖誕節的文案，然後發到 IG" }); assert.equal(x.how, "done"); assert.ok(!/連不上|還不會動/.test(x.say), x.say);
  const job = await s.ai(claude, "next_work"), id = tasks(p)[0].id; assert.match(job, /聖誕節的文案/); assert.ok(code(job));
  await p.act("siriNow"); let one = nodes(p, id)[0]; assert.equal(one.st, "run"); assert.equal(one.pct ?? null, null, "真的 AI 在做：不猜做到幾成");
  const tile = p.view("bots", { view: "work" }).zones.find((z) => z.id === "work").list[0]; assert.equal(tile.pct ?? null, null); assert.equal(tile.big, "剛剛"); walk(p);
  await s.ai(claude, "report", { job: code(job), state: "done", text: "聖誕禮物先準備好\n\n📌 三麗鷗吊飾\n📌 NT$180 起" }); await p.act("siriNow"); assert.equal(nodes(p, id)[0].st, "done");

  // 發文要先問：用講的同意，伺服器馬上知道，下一次來領就是去發
  let next = await p.act("siriNext", { first: true }); assert.equal(next.how, "sure"); assert.match(next.say, /聖誕禮物先準備好/); assert.deepEqual(misfit(ALL, "Answer", next), []); walk(p);
  next = await p.act("siriNext", { yes: next.key }); assert.equal(next.how, "done"); assert.ok(!/聖誕禮物先準備好/.test(await s.ai(claude, "next_work")), "真的要發出去的，只給負責發文的那一家");
  const send = await s.ai(await urlOf(p, "grok"), "next_work"); assert.match(send, /聖誕禮物先準備好/); assert.match(send, /同意/); await s.ai(p.view("link", { ai: "grok" }).one.url, "report", { job: code(send), state: "done", text: "發好了" });
  await p.act("siriNow"); assert.ok(p.view("task", { id }).over || nodes(p, id).every((n) => n.st === "done"));

  // 現在就去海巡：排成急件，只給 Muse；卡住了會說。（下午是海巡的時間，Muse 剛剛已經領了平常的那一次，先做完）
  assert.match((await p.act("siriChore", { what: "patrol" })).say, /正在做/); await s.ai(muse, "report", { job: code(early), state: "done", text: "找到兩位在問批發的" }); await p.act("siriNow");
  const go = await p.act("siriChore", { what: "patrol" }); assert.match(go.say, /Muse/); assert.ok(!/海巡/.test(await s.ai(claude, "next_work")), "海巡只給 Muse");
  const sea = await s.ai(muse, "next_work"); assert.match(sea, /海巡|找/); await s.ai(muse, "report", { job: code(sea), state: "stuck", text: "Instagram 要重新登入" }); await p.act("siriNow"); walk(p);

  // 沒有網路：照樣記著，也老實說還沒送出去
  s.dead = true; const off = await p.act("siriTell", { said: "幫我寫一篇新年的文案" }); assert.equal(off.how, "done"); assert.match(off.say, /連不上網路/); s.dead = false;
  assert.deepEqual([...bad], []); assert.deepEqual(Object.keys(FIT).filter((n) => !seen[n] && !["again"].includes(n)), []); assert.deepEqual(p.errors(), []);
  const guess = [...said].filter((t) => /(預計|大約|約|還要) ?\d+ ?(分|小時|:)|約 \d{1,2}:\d{2}/.test(t) && !/\d+–\d+ ?週|約 1–2/.test(t)); assert.deepEqual(guess, [], "正式版不猜還要多久"); p.off();
});

test("老闆的鑰匙過期、換一支手機：說得出該怎麼辦，不會當作做好了", async () => {
  const s = await shop(), p = await s.phone(); await urlOf(p, "claude"); p.off();
  const q = await s.phone({}); assert.equal(await q.act("linkUrl", { ai: "claude" }), false); const one = q.view("link", { ai: "claude" }).one; assert.ok(one.login && !one.ready); const x = await q.act("siriTell", { said: "幫我寫一篇新年的文案" }); assert.match(x.say, /後台還沒連上/); q.off();
});
