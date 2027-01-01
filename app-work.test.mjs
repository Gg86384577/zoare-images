// 真的有 AI 在做的時候，從頭到尾走一遍：手機（app/js 真的程式）排好放上去 → 伺服器（真的 worker.js）→ 假的 AI 來領、回報 → 手機上看得到。
// 只有網路和資料庫是假的。規矩見 app/js/data/work.js、app/js/live/bots.js、app-bots.js 開頭。
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { botsReset } from "./app-bots.js";
import { tallyReset } from "./app-tally.js";
import { adminLink } from "./admin.js";
import worker from "./worker.js";

process.env.TZ = "Asia/Taipei";      // 老闆的手機在台灣
const OWNER = "U" + "c".repeat(32), MIN = 60e3, HOUR = 3600e3, DAY = 86400e3, NOON = Date.UTC(2026, 11, 25, 4);      // 台灣 12/25（五）中午 12 點
const realNow = Date.now, realFetch = globalThis.fetch;
let clock = NOON;
Date.now = () => clock;
const box = new Map(), kv = new Map(), puts = [];
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { get length() { return box.size; }, key: (i) => [...box.keys()][i] ?? null, getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, String(v)); }, removeItem: (k) => { box.delete(k); } } });
globalThis.document = { hidden: true, cookie: "", documentElement: { dataset: { live: "" } }, addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelector: () => null };      // hidden：背景不會自己去拿，測試自己叫
globalThis.location = { search: "", pathname: "/desk/", hash: "", origin: "https://x", href: "https://x/desk/" };
const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: { get: async (k) => (Array.isArray(k) ? new Map(k.map((x) => [x, kv.get(x) ?? null])) : kv.get(k) ?? null), put: async (k, v) => { puts.push(k); kv.set(k, String(v)); }, delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [], list_complete: true }) } };
const hit = (url, init) => worker.fetch(new Request(url, init), env, { waitUntil() {} });
let net = true;
globalThis.fetch = async (u, init) => { if (!net) throw new TypeError("offline"); return hit(new URL(u, "https://x"), init); };
test.after(() => { Date.now = realNow; globalThis.fetch = realFetch; });

kv.set("owner", OWNER);
box.set("zo_admin", new URL(await adminLink(env, OWNER)).searchParams.get("t"));
const C = await import("./app/js/data/console.js"), W = await import("./app/js/data/crew.js"), D = await import("./app/js/data/daily.js"), M = await import("./app/js/data/memory.js"), U = await import("./app/js/data/usage.js"), X = await import("./app/js/data/dispatch.js");
const I = await import("./app/js/console/inbox.js"), TK = await import("./app/js/console/task.js"), SC = await import("./app/js/console/schedule.js"), EV = await import("./app/js/console/everyday.js"), CS = await import("./app/js/console/cset.js"), LK = await import("./app/js/console/link.js"), HD = await import("./app/js/console/heard.js"), CH = await import("./app/js/console/chat.js"), SY = await import("./app/js/data/say.js"), FL = await import("./app/js/data/floor.js");
const K = await import("./app/js/data/work.js"), O = await import("./app/js/live/office.js"), L = await import("./app/js/live/bots.js");
O.ready();

const S = () => C.desk.get(), T = (id) => C.getTask(id), step = (id, n = 0) => T(id).steps[n], view = (id) => X.taskView(T(id), C.viewCtx());
const go = (ms) => { clock += ms; C.syncClock(clock); };
/** 交代一件事，放上去 */
async function give(text) { const r = C.give(text); if (r.task) C.confirmPlan(r.task.id); await L.sync({ look: false }); return r.task?.id || r.recurring?.id; }
/** AI 叫一個工具。回傳它看到的字 */
async function ai(who, name, args = {}) { const r = await hit(K.link.get().urls[who], { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }); return (await r.json()).result.content[0].text; }
const jobIn = (t) => /工作代號：(\S+)/.exec(t)?.[1] || "";
/** 領一件、過幾分鐘、回報，手機再看一次 */
async function does(who, text, { state = "done", min = 3, ...more } = {}) { const t = await ai(who, "next_work", more.bot ? { bot: more.bot } : {}), job = jobIn(t); assert.ok(job, `${who} 沒有領到：${t}`); clock += min * MIN; const back = await ai(who, "report", { job, state, text, ...more }); C.syncClock(clock); await L.sync(); return { t, job, back }; }
/** 每天自動做的先關掉：只看交代的事 */
const quiet = async () => { D.setDaily(false); await L.sync({ look: false }); };

/** 四家都來領過工作了（剛剛） */
const met = async () => { const at = clock - MIN; kv.set("qb:in", JSON.stringify({ seen: Object.fromEntries(["claude", "chatgpt", "grok", "muse"].map((k) => [k, { c: at, s: at, w: at }])), bots: {}, z: at })); botsReset(); await L.sync(); };

beforeEach(async () => {
  tallyReset(); botsReset(); clock += 40 * DAY; clock -= clock % DAY - 4 * HOUR; net = true;      // 每個測試都是另一天的中午
  for (const k of [...kv.keys()]) if (k.startsWith("qb:")) kv.delete(k);
  for (const s of [C.desk, W.crew, M.memory, U.usage, K.link]) s.reset();
  C.setReal(true); C.openDesk(clock); D.layDaily(clock);
  await L.address(["claude", "chatgpt", "grok", "muse"]); await L.sync();
  puts.length = 0;
});

test("交代一件事：放上去、AI 來領、看得到正在做；做完看得到成果，要先問的停下來等你，同意了才真的送出去", async () => {
  await quiet();
  const id = await give("新品到了，寫一篇文案、做宣傳圖，發到 FB");
  assert.equal(view(id).nowText, "「文案」等 ChatGPT 接上"); assert.deepEqual(K.planForBots().jobs.map((j) => j.m), ["copy", "poster"], "發文要先給你看過，還沒放上去");
  const t = await ai("chatgpt", "next_work"); assert.ok(t.includes("老闆說：「新品到了，寫一篇文案、做宣傳圖，發到 FB」")); assert.equal(await ai("claude", "next_work").then(jobIn), "", "一次一個人做");
  go(MIN); await L.sync(); assert.equal(step(id).state, "run"); assert.equal(view(id).nowText, "「文案」正在寫文案"); assert.deepEqual([view(id).steps[0].when, view(id).etaText, C.plan().eta], ["12:00 開始", "1 分鐘前開始", {}], "只寫真的幾點開始的，不猜幾點好");
  go(20 * MIN); assert.equal(view(id).steps[0].when, "12:00 開始", "過了平常的時間還沒回報：不說好了"); assert.ok(view(id).steps[0].pct < 1);
  const next = await ai("chatgpt", "report", { job: jobIn(t), state: "done", text: "做好了，內容如下：\n\n🎄 聖誕結單倒數\n📌 12/25 晚上 8 點結單", remember: "結單時間放第一行" });
  assert.ok(next.startsWith("收到，記下來了。") && next.includes("還有 1 件在等你：") && next.includes("做宣傳圖"), "後面還有什麼一起說"); await L.sync(); assert.equal(step(id, 1).state, "todo", "還沒領就不算它在做");
  const pic = await ai("chatgpt", "next_work"); assert.ok(pic.includes("聖誕結單倒數"), "前面寫好的一起給"); await L.sync();
  assert.deepEqual([step(id).state, step(id).out, step(id).learn], ["done", "🎄 聖誕結單倒數", "結單時間放第一行"]); assert.ok(step(id).full.includes("晚上 8 點")); assert.equal(step(id, 1).state, "run");
  go(9 * MIN); await ai("chatgpt", "report", { job: jobIn(pic), state: "done", text: "https://example.com/a.png" }); await L.sync();
  const need = C.inbox(); assert.equal(need.length, 1); assert.deepEqual([need[0].kind, need[0].step.id], ["approve", "s3"]); assert.ok(need[0].step.draft.includes("聖誕結單倒數") && need[0].step.draft.includes("a.png"), "要發的整份拿來給你看");
  assert.equal(jobIn(await ai("grok", "next_work")), "", "你還沒同意，沒有人領得到"); C.approve(id, "s3"); await L.sync({ look: false });
  const p = await ai("grok", "next_work"); assert.ok(p.includes("老闆同意了，照這一份") && p.includes("內容不要改") && !p.includes("前面做好的"), "同一份不寫兩次"); go(MIN); await ai("grok", "report", { job: jobIn(p), state: "done", text: "發好了：https://example.com/p/1" }); await L.sync();
  assert.equal(T(id).state, "done"); assert.ok(S().feed.some((f) => f.kind === "done" && f.text.startsWith("完成：新品")));
  // 它學到的做法記起來，帶給別人的時候只當參考；做好的歸檔、用量也算到
  assert.equal(M.fileAway().opened.map((x) => x.id).sort().join(), "copy,poster,social"); assert.ok(M.notesOf("copy", { kind: "learn" }).some((n) => n.text === "結單時間放第一行" && n.ai === "chatgpt")); assert.deepEqual(M.knowOf("copy"), ["參考：結單時間放第一行"]);
});

test("沒有 AI 回報，就不會變成做完；手機放著半天也一樣", async () => {
  await quiet();
  const id = await give("寫一篇開箱文案"); for (let i = 0; i < 12; i++) go(HOUR); assert.equal(step(id).state, "todo"); assert.equal(T(id).state, "queued");
  assert.equal(view(id).etaText, "", "沒有人領，不猜幾點好"); clock += 60 * DAY; C.syncClock(clock); assert.equal(step(id).state, "todo");
});

test("領走了沒有回報：時間到放出來，別人領得到；手機記的跟伺服器一樣", async () => {
  await quiet();
  const id = await give("寫一篇開箱文案"); await ai("chatgpt", "next_work"); go(MIN); await L.sync(); assert.equal(step(id).state, "run");
  go(31 * MIN); assert.equal(step(id).state, "todo", "過了半小時沒回報，放出來"); await does("chatgpt", "開箱文"); assert.equal(T(id).state, "done");
});

test("做不了就換一家，不用找你；做好了看得到誰接手。三家都不行才來找你，按再試一次重新來過", async () => {
  await quiet();
  await met();
  const id = await give("做一張聖誕宣傳圖"); await does("chatgpt", "今天的圖片額度用完了", { state: "stuck", min: 1 });
  assert.equal(step(id).soon, true); assert.equal(C.inbox().length, 0); assert.ok(view(id).nowText.includes("等別的 AI 來接手"));
  const { t } = await does("claude", "https://example.com/x.png"); assert.ok(t.includes("ChatGPT 試過，卡在：今天的圖片額度用完了"));
  assert.deepEqual([step(id).state, step(id).fixed[0].why, step(id).fixed[0].done], ["done", "今天的圖片額度用完了", "Claude 接手做好了"]); assert.equal(W.whoDoes(step(id)).ai, "claude");
  const two = await give("對今天的匯款"); for (const who of ["grok", "claude", "chatgpt"]) await does(who, "登不進網銀", { state: "stuck", min: 1 });
  assert.deepEqual(C.inbox().map((x) => [x.kind, x.step.why]), [["stuck", "登不進網銀"]]); C.retry(two, "s1"); await L.sync({ look: false }); await does("grok", "對好了，都對得上"); assert.equal(T(two).state, "done");
});

test("「卡住時自己解決」關著：做不了就直接來找你；按「叫 bot 解決」才換人", async () => {
  await quiet(); C.setSettings({ fix: false }); await met();
  const id = await give("做一張聖誕宣傳圖"); await does("chatgpt", "額度用完了", { state: "stuck" }); assert.equal(step(id).state, "stuck"); assert.equal(C.inbox().length, 1); assert.equal(jobIn(await ai("claude", "next_work")), "");
  C.helpNow(id, "s1"); await L.sync({ look: false }); assert.equal(C.inbox().length, 0); await does("claude", "https://example.com/x.png"); assert.equal(T(id).state, "done");
});

test("退回：帶著你的意見重做，舊的那一版不算；第一站拿來問的也一樣", async () => {
  await quiet();
  const id = await give("寫一篇文案發到 FB"); await does("chatgpt", "第一版"); C.reject(id, "s2", "太長了，短一點"); await L.sync({ look: false }); assert.equal(step(id).state, "todo");
  const { t } = await does("chatgpt", "第二版"); assert.ok(t.includes("注意：照老闆的意見重做：太長了，短一點")); assert.equal(C.inbox()[0].step.draft, "第二版");
  const two = await give("報價給新客人"); await does("grok", "報價單 A", { state: "ask" }); assert.equal(step(two).draft, "報價單 A"); C.reject(two, "s1", "運費寫清楚"); await L.sync({ look: false });
  assert.equal(step(two).state, "todo"); await does("grok", "報價單 B", { state: "ask" }); assert.equal(step(two).draft, "報價單 B");
});

test("「以後都同意」：等著的馬上去做，之後同一種的不用再等你、手機沒開也會一路做完；步驟上寫給你看的話不會丟給 AI", async () => {
  await quiet();
  const id = await give("寫一篇文案發到 FB"); await does("chatgpt", "第一篇"); C.agreeAlways(id, "s2"); await L.sync({ look: false }); const { t } = await does("grok", "發好了"); assert.ok(t.includes("老闆說過這一種不用先問他") && !t.includes("照你的技能")); assert.equal(T(id).state, "done");
  const two = await give("寫一篇文案發到 IG"); const a = await ai("chatgpt", "next_work"); await ai("chatgpt", "report", { job: jobIn(a), state: "done", text: "第二篇" }); const b = await ai("grok", "next_work"); assert.ok(b.includes("第二篇")); clock += MIN; await ai("grok", "report", { job: jobIn(b), state: "done", text: "也發好了" });
  await L.sync(); assert.equal(T(two).state, "done");
});

test("AI 自己拿來問的（本來不用問的事）：一樣等你；說了「以後都同意」下次就放行", async () => {
  await quiet();
  const id = await give("回客人的訊息"); await does("grok", "要回：現貨有 3 件，可以幫您留", { state: "ask" }); assert.deepEqual([step(id).state, step(id).gate.text, step(id).asked], ["wait", "回給客人", true]);
  C.setSettings({ window: [9, 21] }); assert.equal(step(id).state, "wait", "改別的設定不會把它問的問題弄不見"); C.approve(id, "s1"); await L.sync({ look: false }); const { t } = await does("grok", "回好了"); assert.ok(t.includes("老闆同意了，照這一份回給客人")); assert.equal(T(id).state, "done");
});

test("暫停、取消、改派：先停著的沒有人領得到，繼續之後馬上有人可以領；取消的、改給別人的，手上那一份不算", async () => {
  await quiet();
  const id = await give("寫一篇開箱文案"), t = await ai("chatgpt", "next_work"); await L.sync(); C.pause(id); await L.sync({ look: false }); clock += 1000; for (const who of ["chatgpt", "claude", "grok"]) assert.equal(jobIn(await ai(who, "next_work")), "", "停著的不派");
  C.resume(id); await L.sync({ look: false }); const again = await ai("chatgpt", "next_work"); assert.equal(jobIn(again), jobIn(t)); await L.sync(); clock += 1000;
  C.reassign(id, "s1", "copy", W.listBots("claude")[0].id); await L.sync({ look: false }); assert.ok((await ai("chatgpt", "report", { job: jobIn(t), state: "done", text: "A" })).startsWith("老闆把這件改給別人做了")); await does("claude", "B"); assert.equal(step(id).out, "B");
  const two = await give("寫一段文案"), b = await ai("chatgpt", "next_work"); C.cancel(two); await L.sync({ look: false }); assert.ok((await ai("chatgpt", "report", { job: jobIn(b), state: "done", text: "x" })).startsWith("找不到這件工作"));
});

test("新專案、新 Code 自己報到：手機上多一個 bot，指名給它的事只有它領；同名的再來還是同一個，你刪掉的不會自己跑回來", async () => {
  await quiet();
  const say = await ai("claude", "check_in", { name: "商城改版", kind: "code", about: "重做商城畫面", can: ["code", "poster"], ref: "someone/shop" }), bot = /代號：([0-9a-f]{8})/.exec(say)[1]; await L.sync();
  const b = W.listJoined("claude")[0]; assert.deepEqual([b.name, b.from.kind, b.from.key, b.also], ["商城改版", "code", `claude/${bot}`, ["code", "poster"]]); assert.ok(S().feed.some((f) => f.kind === "bot" && f.text === "多了一個 bot：商城改版（Claude 的 Code）"));
  const id = await give("叫商城改版那個 Code 把首頁的字放大"); assert.equal(jobIn(await ai("claude", "next_work")), "", "沒說自己是誰的，先等那一個來"); const { t } = await does("claude", "字放大了", { bot }); assert.ok(t.includes("這件是要給「商城改版」那個專案做的")); assert.equal(W.whoDoes(step(id)).id, b.id);
  await ai("claude", "check_in", { name: "商城改版", kind: "code", ref: "someone/shop" }); await L.sync(); assert.equal(W.listJoined("claude").length, 1);
  await ai("chatgpt", "check_in", { name: "聖誕活動", kind: "project" }); await ai("claude", "check_in", { name: "隨便聊", kind: "chat" }); await L.sync(); assert.deepEqual(W.listJoined("chatgpt").map((x) => x.name), ["聖誕活動"]); assert.equal(W.listJoined("claude").length, 1);
  W.removeBot(b.id); await L.sync(); assert.equal(W.listJoined("claude").length, 0, "刪掉了就不回來"); clock += HOUR; await ai("claude", "check_in", { name: "商城改版", kind: "code", ref: "someone/shop" }); await L.sync(); assert.equal(W.listJoined("claude").length, 1, "它又開始做事，才再出現");
});

test("沒交代的時候：每天的事自己來領，照手機算的多久一次；做了幾次、做了什麼都看得到，不會一次一條洗版", async () => {
  assert.ok((await ai("claude", "next_work")).startsWith("回客人的訊息"), "Grok 還沒接上：回客人別家先頂著"); kv.delete("qb:d:d-cs"); await met(); const t = await ai("muse", "next_work"); assert.ok(t.startsWith("海巡找客人（每天自動做的")); go(MIN); await L.sync();
  const d = () => D.listDaily(clock).find((x) => x.id === "d-patrol"); assert.equal(d().state, "run"); assert.equal(d().n, 0); go(9 * MIN); await ai("muse", "report", { job: jobIn(t), state: "done", text: "找到 2 位：\n• A 在問三麗鷗\n• B 在問女裝" }); await L.sync();
  assert.equal(d().n, 1); assert.equal(d().state, "idle"); const one = S().tasks.find((x) => x.from === "d-patrol"); assert.equal(one.state, "done"); assert.ok(one.steps[0].full.includes("女裝")); assert.equal(S().feed.filter((f) => f.text.startsWith("海巡找客人")).length, 1);
  assert.equal(jobIn(await ai("muse", "next_work")), "", "一小時一次：還沒到"); clock += 55 * MIN; await does("muse", "沒有新的"); assert.equal(d().n, 2); assert.equal(S().feed.filter((f) => f.text.startsWith("海巡找客人")).length, 1, "一天一條，寫最近的一次"); assert.ok(S().feed.find((f) => f.text.startsWith("海巡找客人")).text.includes("今天第 2 次"));
  clock += 5 * HOUR; await L.sync(); assert.ok(!(await ai("claude", "next_work")).startsWith("海巡"), "海巡不換人：老闆說給 Muse");
});

test("海巡找到人：要傳的先給你看，同意了 Muse 才傳；退回就是這次不送；多久一次、哪幾點做改了會放上去", async () => {
  await met(); await does("muse", "要回 A：您好，有現貨可以批", { state: "ask" }); let need = C.inbox(); assert.deepEqual(need.map((x) => [x.task.title, x.step.gate.text, x.step.draft]), [["海巡找客人", "傳給客人", "要回 A：您好，有現貨可以批"]]);
  C.approve(need[0].task.id, need[0].step.id); await L.sync({ look: false }); assert.equal(jobIn(await ai("claude", "next_work")).startsWith("d-patrol"), false); const p = await ai("muse", "next_work"); assert.ok(p.includes("老闆同意了，照這一份傳給客人") && !p.includes("最晚") && !p.includes("前面做好的")); clock += MIN; await ai("muse", "report", { job: jobIn(p), state: "done", text: "傳好了" }); C.syncClock(clock); await L.sync(); assert.equal(T(need[0].task.id).state, "done");
  clock += HOUR; await does("muse", "要回 B：可以幫您問", { state: "ask" }); need = C.inbox(); assert.equal(C.rejectText(need[0].task, need[0].step.id).done, "已退回，這次不送"); C.reject(need[0].task.id, need[0].step.id, "先不要推銷"); await L.sync({ look: false }); assert.equal(C.inbox().length, 0); assert.equal(jobIn(await ai("muse", "next_work")), "");
  M.fileAway(); assert.ok(K.planForBots().know.social.includes("老闆說過：先不要推銷"), "退回時說的，下一次大家都看得到");
  D.setEvery("d-patrol", 30); D.setHours("d-cs", 8, 24); await L.sync({ look: false }); const plan = JSON.parse(kv.get("qb:plan")); assert.equal(plan.daily.find((r) => r.id === "d-patrol").every, 30); assert.equal(plan.daily.find((r) => r.id === "d-cs").close, 24);
  D.setDaily(false); await L.sync({ look: false }); assert.deepEqual(JSON.parse(kv.get("qb:plan")).daily, []); clock += 2 * HOUR; assert.equal(jobIn(await ai("muse", "next_work")), "", "關掉就不做");
});

test("用量快用完：回客人、海巡最多少一點，其他的先少做；用完了就停，等重置", async () => {
  await met();
  const every = () => Object.fromEntries(K.planForBots().daily.map((r) => [r.id, r.every])), was = every(); assert.deepEqual(was, { "d-cs": 20, "d-patrol": 60, "d-order": 120, "d-news": 240 });
  U.usage.set({ looks: { ...U.usage.get().looks, grok: [{ at: clock, used: 80, reset: clock + 4 * DAY, cycle: "week" }] } }); const now = every(); assert.ok(now["d-cs"] > 20 && now["d-cs"] <= 30, JSON.stringify(now)); assert.ok(now["d-news"] > 240 && now["d-patrol"] === 60);
  U.usage.set({ looks: { ...U.usage.get().looks, muse: [{ at: clock, used: 100, reset: clock + DAY, cycle: "week" }] } }); assert.equal(K.planForBots().daily.find((r) => r.id === "d-patrol").until, clock + DAY); await L.sync({ look: false }); assert.equal(jobIn(await ai("muse", "next_work")), "");
});

test("固定排程：手機沒開，時間到 AI 也照做；打開的時候看得到做了什麼，要問的在等你。沒有人做的，過了就跳過，不會一次補好幾天", async () => {
  await quiet();
  await give("每天晚上八點寫一篇文案發到 FB"); await give("每天早上九點半更新匯率報表"); assert.equal(K.planForBots().jobs.length, 15); assert.equal(jobIn(await ai("chatgpt", "next_work")), "", "時間還沒到");
  const day = clock; clock = day + 8 * HOUR + 2 * MIN; const a = await ai("chatgpt", "next_work"); clock += 5 * MIN; await ai("chatgpt", "report", { job: jobIn(a), state: "done", text: "今晚的貼文" }); clock = day + 21.5 * HOUR + 2 * MIN; const b = await ai("claude", "next_work"); clock += MIN; await ai("claude", "report", { job: jobIn(b), state: "done", text: "匯率 0.2212" });
  clock += HOUR; C.syncClock(clock); await L.sync(); const by = (x) => S().tasks.filter((t) => t.title.includes(x)); assert.deepEqual([by("匯率").length, by("匯率")[0].state, by("匯率")[0].steps[0].out], [1, "done", "匯率 0.2212"]); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["今晚的貼文"]);
  C.cancel(by("文案")[0].id); clock = day + 5 * DAY; C.syncClock(clock); await L.sync(); assert.equal(by("匯率").filter((t) => t.state !== "done").length, 1, "五天沒開：只開最近的那一次"); assert.equal(by("文案").filter((t) => t.state === "queued").length, 1);
});

test("記一筆、到時間提醒你、收進專案：手機自己做，不派給 AI", async () => {
  await quiet();
  const id = await give("先記著：包裝紙快用完了"); go(1000); assert.equal(T(id).state, "done"); await give("下午三點提醒我付貨款"); const t = S().tasks.find((x) => /付貨款/.test(x.title)); assert.ok(t); assert.deepEqual(K.planForBots().jobs, []); assert.equal(t.state, "queued");
  clock += 3 * HOUR + MIN; C.syncClock(clock); assert.equal(T(t.id).state, "done"); assert.ok(S().feed.some((f) => f.kind === "remind"));
});

test("資料庫省著用：AI 自己做出來的變化不重放；沒有變、換到隔天之前都不寫；沒接上任何一家也不寫", async () => {
  await quiet(); const id = await give("寫一篇文案、做一張宣傳圖"); puts.length = 0; await does("chatgpt", "文案"); await does("chatgpt", "圖"); assert.equal(T(id).state, "done"); for (let i = 0; i < 5; i++) { go(HOUR); await L.sync({ look: false }); } assert.equal(puts.includes("qb:plan"), false, puts.join());
  await L.address(["claude", "chatgpt", "grok", "muse"], { off: true }); puts.length = 0; await give("寫一段文案"); assert.deepEqual(puts, []); assert.deepEqual(K.link.get().urls, {});
});

test("兩支手機：不會互相蓋掉；要換這一支分配，自己按", async () => {
  await quiet(); await give("寫一篇文案"); const rev = JSON.parse(kv.get("qb:plan")).rev; K.link.set({ dev: "phone-two" }); await give("寫一段介紹"); assert.ok(K.link.get().other > 0); assert.equal(JSON.parse(kv.get("qb:plan")).rev, rev, "沒有蓋掉");
  await L.takeOver(); assert.equal(K.link.get().other, 0); assert.equal(JSON.parse(kv.get("qb:plan")).dev, "phone-two"); assert.equal(JSON.parse(kv.get("qb:plan")).jobs.length, 2);
});

test("沒有網路：事情照排，不會不見；連上再放", async () => {
  await quiet(); net = false; const id = await give("寫一篇文案"); assert.ok(K.link.get().error); assert.equal(T(id).state, "queued"); net = true; assert.equal(await L.sync(), true); assert.equal(K.link.get().error, ""); assert.equal(JSON.parse(kv.get("qb:plan")).jobs.length, 1);
});

/** 這件事在每一頁上寫的字，全部接在一起 */
function words(id) {
  const t = T(id), v = view(id), m = SC.railModel(), out = [v.etaText, v.nowText, v.steps, TK.judgeOf(t, v), TK.routeSteps(t, v).map((s) => s.when), t.steps.map((s) => TK.stepOf(t, s).rows.map((r) => r.filter((x) => typeof x === "string"))), SC.lastSay(m), m.run.concat(m.todo).map((r) => [SC.timesOf(r), SC.waitsFor(r, m.now)]), m.hold.map(SC.holdSay), C.plan().warnings, EV.everyRows().map((r) => [r.gap, r.line]), EV.everyLine().text, CS.outNote()];
  const f = FL.floorOf(S(), C.viewCtx()); out.push(f.line, f.bots.map((b) => b.job?.note || ""), FL.casesOf(S(), C.viewCtx()).map((c) => c.team.flat().map((b) => b.note)));
  for (const n of C.inbox()) out.push(n.kind === "approve" ? [I.afterOf(n).text, I.draftOf(n.task, n.step)] : [I.stuckWhy(n.step), I.stuckTip(n.step, n.task.round)]);
  return JSON.stringify(out);
}
const GUESS = /預計|大約|約 \d|還要 \d+ 分鐘|第 0 次|草稿|1970|NaN|undefined/;

test("真的有 AI 在做：每一頁都不猜幾點好，也不放示範的內容；同意前看到的就是 AI 寫的那一份", async () => {
  await quiet(); await met(); const id = await give("新品到了，寫一篇文案、做宣傳圖，發到 FB"), seen = [["剛交代", words(id)]];
  const a = await ai("chatgpt", "next_work"); go(MIN); await L.sync(); seen.push(["正在做", words(id)]); go(40 * MIN); seen.push(["過了平常的時間", words(id)]);
  await does("chatgpt", "🎄 倒數\n\n📌 12/25 晚上 8 點結單\nhttps://example.com/a.png"); seen.push(["做好一站", words(id)]); assert.equal(step(id).out, "🎄 倒數"); await does("chatgpt", "https://example.com/b.png"); assert.equal(step(id, 1).out, "做好了，連結在裡面", "網址不寫在列表上"); assert.equal(step(id, 1).full, "https://example.com/b.png", "點開看得到");
  seen.push(["等同意", words(id)]); const n = C.inbox()[0], d = I.draftOf(n.task, n.step); assert.deepEqual([d.label, d.lines[0], d.facts], ["要發的貼文", "🎄 倒數", [["發到哪裡", "FB"]]]); assert.ok(d.lines.includes("📌 12/25 晚上 8 點結單") && d.lines.at(-1) === "https://example.com/b.png"); assert.equal(I.afterOf(n).text, "同意後，Grok Bot 一來領就發到 FB。");
  C.agreeAlways(id, "s3"); await L.sync({ look: false }); seen.push(["以後都同意", words(id)]); const p = await ai("grok", "next_work"); assert.ok(p.includes("🎄 倒數") && p.includes("https://example.com/b.png"), "照你看過的那一份發");
  go(MIN); await ai("grok", "report", { job: jobIn(p), state: "stuck", text: "FB 登入過期了" }); await L.sync(); seen.push(["卡住", words(id)]); assert.deepEqual(K.spareAis(step(id, 2)), [], "真的要送出去的不換人"); assert.ok(I.stuckTip(step(id, 2)).startsWith("真的要送出去的不換人，免得送兩次"));
  go(MIN); C.retry(id, "s3", "我重新登入了"); await L.sync({ look: false }); const again = await does("grok", "發好了：https://example.com/p/1"); assert.ok(again.t.includes("注意：老闆補充的：我重新登入了") && again.t.includes("🎄 倒數")); assert.equal(step(id, 2).out, "發好了"); seen.push(["做完", words(id)]);
  for (const [when, text] of seen) assert.equal(GUESS.exec(text)?.[0], undefined, `${when}：${text.slice(Math.max(0, (GUESS.exec(text)?.index || 0) - 60), (GUESS.exec(text)?.index || 0) + 60)}`);
  assert.equal(jobIn(a).endsWith("/s1"), true);
});

test("要等時間的：寫幾點以後，後面的站跟著；過了期限說過了多久", async () => {
  await quiet(); await met(); clock += 11 * HOUR; C.syncClock(clock); C.setAuto(true);      // 晚上 11 點：不對外發送
  const id = await give("寫一篇開箱文案，發到 FB，再群發給所有客人"), at = Object.fromEntries(C.plan().slots.filter((x) => x.taskId === id).map((x) => [x.module, x.start ? new Date(x.start).getHours() : 0])); assert.equal(at.copy, 0); assert.equal(at.post, 9); assert.equal(at.blast, 9);
  assert.ok(TK.routeSteps(T(id), view(id))[1].when.endsWith("09:00 以後")); assert.equal(I.clockAt(C.plan().slots.find((x) => x.module === "post").start, clock), "明天 09:00"); C.setAuto(false);
  const two = await give("回客人的訊息，今天要回完"); clock = T(two).due + 90 * MIN; C.syncClock(clock); const w = C.plan().warnings.find((x) => x.taskId === two); assert.equal(w?.text, "過了期限約 1.5 小時，還沒做完"); assert.equal(SC.warnOf(w).tag, "過期了");
});

test("卡住的：還有別家就說得出誰試過、可以叫誰；按了「叫 bot 解決」一直等到有人來", async () => {
  await quiet(); C.setSettings({ fix: false }); await met(); const id = await give("做一張聖誕宣傳圖"); await does("chatgpt", "額度用完了", { state: "stuck", min: 1 });
  assert.deepEqual([step(id).tried, K.spareAis(step(id)).map((a) => a.name)], [["chatgpt"], ["Grok Bot", "Claude", "Muse"]]); assert.equal(I.stuckTip(step(id)), "ChatGPT 試過了。補上它缺的再試一次，或叫別的 AI 接手。");
  C.helpNow(id, "s1"); await L.sync({ look: false }); clock += 5 * HOUR; await L.sync(); assert.equal(step(id).soon, true, "它們好幾個小時沒來，也還在等"); assert.equal(C.inbox().length, 0); assert.equal(TK.judgeOf(T(id), view(id)).end.words, "等別家接手");
  await does("claude", "https://example.com/x.png"); assert.equal(T(id).state, "done"); assert.ok(TK.stepOf(T(id), step(id)).rows.some(([k, x]) => k === "解決過" && x === "額度用完了，Claude 接手做好了"));
});

test("用講的、方案卡：寫誰來了就開始，不猜幾分鐘；改海巡多久一次，說原本是多少", async () => {
  await quiet(); await met();
  const hear = (x) => { const u = SY.understand(x, S(), clock), r = SY.readBack(u, S(), clock); return [r.title, r.note, r.when ? HD.whenSay(u, r)[0] : "", r.say]; };
  let r = hear("寫一篇開箱文案"); assert.equal(r[2], "ChatGPT 一來領就開始"); assert.ok(!GUESS.test(r.join()), r.join()); r = hear("下午五點提醒我付貨款"); assert.equal(r[2], "時間到就提醒你"); assert.ok(!r[3].includes("派 1 個 bot"), "提醒是手機自己做的");
  D.setDaily(true); assert.equal(hear("每 30 分鐘海巡一次")[1], "原本看用量決定多久一次，改成固定每 30 分鐘一次。"); D.setEvery("d-patrol", 30); assert.equal(hear("每 45 分鐘海巡一次")[1], "原本每 30 分鐘一次，改成固定每 45 分鐘一次。"); assert.equal(hear("每 30 分鐘海巡一次")[1], "這個固定排程本來就有了，不會多排一次。");
  C.setSettings({ go: false }); const g = C.give("寫一篇開箱文案"), p = CH.planOf({ id: "m", taskId: g.task.id }); assert.equal(p.mins, 0); assert.ok(!GUESS.test(JSON.stringify(p)), JSON.stringify(p)); C.setSettings({ go: true });
});

test("「接上 AI」：還沒接、接上了沒來、在線、停掉，每一種都說得清楚；停掉就不算接上", async () => {
  const say = (id) => LK.linkOf(id, clock).tag[1]; assert.deepEqual(["claude", "muse"].map((x) => K.aiState(x, clock)), ["none", "none"]); assert.ok(LK.linkShort().startsWith("還沒有"));
  const none = say("claude"); await hit(K.link.get().urls.claude, { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } }) }); await L.sync();
  assert.equal(K.aiState("claude", clock), "idle"); assert.notEqual(say("claude"), none); await ai("claude", "next_work"); await L.sync(); assert.equal(K.aiState("claude", clock), "on"); assert.ok(LK.linkShort().startsWith("Claude 接上了")); clock += 5 * HOUR; await L.sync(); assert.equal(K.aiState("claude", clock), "away");
  const old = K.link.get().urls.claude; await L.address("claude", { fresh: true }); assert.notEqual(K.link.get().urls.claude, old); assert.equal(K.aiState("claude", clock), "none", "換了網址：要重新貼才算接上"); assert.ok((await hit(old, { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json" }, body: "{}" })).status >= 400, "舊的馬上不能用");
  await L.address("claude", { off: true }); assert.equal(K.link.get().urls.claude, undefined); assert.equal(K.aiState("claude", clock), "none"); assert.equal(JSON.parse(kv.get("qb:in")).seen.claude, undefined, "以前來過的紀錄也清掉");
});

test("手機什麼時候放、什麼時候看：改完等 7 秒、按了復原就不放；離開畫面馬上放；忙的時候一分鐘看一次，平常三分鐘；不在畫面上就不動", async (t) => {
  await quiet(); await met(); t.mock.timers.enable({ apis: ["setTimeout"] });
  let busy = 0;
  const flush = async () => { do { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); } while (busy); }, wait = async (ms) => { for (let left = ms; left > 0; left -= 500) { clock += Math.min(500, left); t.mock.timers.tick(Math.min(500, left)); await flush(); } };
  const calls = [], was = globalThis.fetch; globalThis.fetch = (u, init) => { if (String(u).includes("/admin/api/bots")) calls.push(init?.method || (init?.body ? "POST" : "GET")); busy++; return was(u, init).finally(() => { busy--; }); };
  let seen = null; const doc = globalThis.document; globalThis.document = { ...doc, hidden: false, addEventListener: (k, f) => { if (k === "visibilitychange") seen = f; } };
  const show = async (on) => { globalThis.document.hidden = !on; seen(); await flush(); }, took = () => calls.splice(0).join();
  try {
    L.start(); L.start(); await flush(); assert.equal(took(), "GET", "打開就看一次");
    await wait(59000); assert.equal(took(), ""); await wait(2000); assert.equal(took(), "GET", "剛打開：一分鐘看一次"); await wait(5 * MIN); took(); await wait(170e3); const slow = took().split(",").filter(Boolean).length; assert.ok(slow <= 1, `沒事的時候三分鐘一次（${slow}）`);
    // 改了：等 7 秒才放；復原了就不放
    const id = C.give("寫一篇開箱文案").task.id; C.confirmPlan(id); await wait(6500); assert.equal(took(), "", "還在可以復原的時間"); await wait(1000); assert.equal(took(), "POST"); await wait(1000);
    const x = C.give("做一張宣傳圖"); C.confirmPlan(x.task.id); await wait(3000); C.discard(x.task.id); C.cancel(x.task.id); C.desk.set((s) => ({ ...s, tasks: s.tasks.filter((y) => y.id !== x.task.id), rev: s.rev + 1 })); await wait(8000); assert.ok(!took().includes("POST"), "按了復原，跟沒交代過一樣");
    // 有 AI 正在做：一分鐘看一次
    await ai("chatgpt", "next_work"); await wait(61000); took(); assert.equal(step(id).state, "run"); await wait(6 * MIN); assert.ok(took().split(",").length >= 5, "有人在做的時候看得勤一點");
    // 離開畫面：沒放的馬上放，之後就不動；回來再看
    C.setSettings({ fix: false }); await flush(); await show(false); assert.equal(took(), "POST", "離開的那一刻馬上放"); await wait(10 * MIN); assert.equal(took(), "", "不在畫面上就不動"); await show(true); assert.equal(took(), "GET", "回來馬上看");
    // 登入過期：不會一直敲門
    env.LINE_CHANNEL_SECRET = "換過了"; await wait(6 * MIN); assert.equal(K.link.get().error, "login"); took(); await wait(20 * MIN); assert.equal(took(), ""); env.LINE_CHANNEL_SECRET = "test"; await show(false); await show(true); assert.equal(K.link.get().error, "", "重新登入了就自己接回來");
  } finally { await show(false); globalThis.document = doc; globalThis.fetch = was; t.mock.timers.reset(); }
});

/* ------------------------------------------------------------------ 獨立複查找到的（2026-12-25）：每一條先寫成會失敗的測試，才改程式 */

/** 一直領、把別的先做掉，直到領到開頭是 re 的那一件；沒有就是空字串 */
async function until(who, re) { for (let i = 0; i < 8; i++) { const t = await ai(who, "next_work"); if (re.test(t)) return t; if (!jobIn(t)) return ""; await ai(who, "report", { job: jobIn(t), state: "done", text: "沒有新的" }); } return ""; }
const GUEST = /^回客人的訊息/, PATROL = /^海巡找客人/, SENDS = "直接傳給客人就好", FIRST = "先不要做，state 填 ask", put = () => L.sync({ look: false });
const say = async (who, t, text, state = "done", min = 1) => { clock += min * MIN; const back = await ai(who, "report", { job: jobIn(t), state, text }); C.syncClock(clock); await L.sync(); return back; };

test("每天自動做的要不要先問：說過兩次的算後面那一次；只說小安的，不會變成每一個客人都直接傳", async () => {
  await met();
  C.give("以後回客人都直接回，不用問我"); await put(); assert.ok((await until("grok", GUEST)).includes(SENDS));
  go(HOUR); C.give("以後回客人都先給我看過"); await put(); assert.ok((await until("grok", GUEST)).includes(FIRST), "後來說要先看過的");
  C.give("以後海巡都直接傳，不用問我"); await put(); const p = await until("muse", PATROL); assert.ok(p.includes(SENDS)); await say("muse", p, "沒有新的"); go(HOUR + 5 * MIN); C.give("以後海巡找到人都先給我看過"); await put(); assert.ok((await until("muse", PATROL)).includes(FIRST), "海巡也一樣，照後面那一句");
  C.desk.reset(); C.openDesk(clock); D.layDaily(clock); C.setAuto(true); go(MIN); C.give("以後海巡傳給客人都先問我"); assert.equal(C.goesFree("patrol"), false, "開了自動執行，後來又說這一種要先問"); assert.equal(C.goesFree("post"), true);
  C.desk.reset(); C.openDesk(clock); D.layDaily(clock); for (const x of ["以後小安的訊息都直接回", "以後新品發文都直接發", "以後三千元以下的報價都直接報"]) C.give(x); assert.deepEqual(["cs", "post", "quote"].map((k) => C.goesFree(k)), [false, false, false], "只管一部分的");
});

test("AI 特地拿來問的（本來可以直接傳，還是來問）：改別的規矩不會自己變成同意；講到退錢、付款的也不會", async () => {
  await met();
  let t = await until("grok", GUEST); await say("grok", t, "回小美：有現貨", "ask"); C.agreeAlways(C.inbox()[0].task.id, C.inbox()[0].step.id); await put(); t = await until("grok", /照這一份/); assert.ok(t.includes("回小美：有現貨")); await say("grok", t, "傳好了"); go(25 * MIN);
  t = await until("grok", GUEST); assert.ok(t.includes(SENDS)); await say("grok", t, "小美要退 3,000 元，要退嗎？同意我就退", "ask"); assert.equal(C.inbox().length, 1);
  C.setAsk("poster", false); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["小美要退 3,000 元，要退嗎？同意我就退"], "改宣傳圖的規矩，跟退錢沒有關係"); C.setSettings({ window: [9, 21] }); assert.equal(C.inbox().length, 1);
});

test("還沒說過「以後都同意」的時候拿來問的：說了之後，一般的回覆放行；講到錢的留著，要你自己看過", async () => {
  await met(); let t = await until("muse", PATROL); await say("muse", t, "回 A：有現貨可以批", "ask"); go(HOUR); t = await until("muse", PATROL); await say("muse", t, "回 B：可以先幫您下單、付款", "ask"); go(HOUR); t = await until("muse", PATROL); await say("muse", t, "回 C：這款有三個顏色", "ask");
  const three = C.inbox(); assert.equal(three.length, 3); const c = three.find((x) => x.step.draft.startsWith("回 C")); C.agreeAlways(c.task.id, c.step.id); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["回 B：可以先幫您下單、付款"]);
});

test("「不是 8000，是 9000」：AI 照舊的數字寫好的那一份不算，重新給它做；手上那一份晚一點才交的也不算", async () => {
  await quiet();
  const id = await give("報價給小安 8000 元"); await does("grok", "小安您好，報價 8000 元", { state: "ask", min: 1 }); assert.equal(step(id).draft, "小安您好，報價 8000 元");
  assert.equal(C.give("不是 8000，是 9000").stopped[0]?.how, "fix"); await put(); go(MIN); await L.sync(); assert.equal(C.inbox().length, 0, "舊的那一份不會又跑回來"); assert.ok(T(id).raw.includes("9000"));
  const t = await ai("grok", "next_work"); assert.ok(t.includes("9000") && !t.includes("8000"), t); await L.sync(); assert.equal(step(id).state, "run");
  C.give("不是 9000，是 9500"); await put(); await say("grok", t, "小安您好，報價 9000 元", "ask"); assert.equal(C.inbox().length, 0, "照舊的數字做的，晚交也不算");
  await does("grok", "小安您好，報價 9500 元", { state: "ask", min: 1 }); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["小安您好，報價 9500 元"]); C.approve(id, step(id).id); await put(); assert.ok((await ai("grok", "next_work")).includes("照這一份報價給客人".slice(0, 4)));
});

test("群發、付款同意之後，領走了沒有回報：不會自己再送一次，手機上說清楚、你決定；晚一點才回報的照樣收", async () => {
  await quiet();
  const id = await give("寫一篇結單文案，群發給所有客人"); await does("chatgpt", "今天晚上 8 點結單"); const n = C.inbox()[0]; C.approve(id, n.step.id); await put(); const who = K.planForBots().jobs[0].ai;
  const t = await ai(who, "next_work"); assert.ok(t.includes("老闆同意了，照這一份")); await L.sync(); assert.equal(step(id, 1).state, "run");
  go(40 * MIN); await L.sync(); for (let i = 0; i < 3; i++) { assert.equal(jobIn(await ai(who, "next_work")), "", "不知道送出去了沒：不能再送一次"); go(HOUR); await L.sync(); }
  assert.deepEqual([step(id, 1).state, C.inbox().map((x) => x.kind).join()], ["stuck", "stuck"]); assert.ok(I.stuckWhy(step(id, 1)).includes("可能已經送出去了"), I.stuckWhy(step(id, 1))); assert.equal(I.canCall(C.inbox()[0]), false, "不換別家做"); assert.ok(I.stuckTip(step(id, 1)).includes("「已經送了」")); assert.equal(I.againWords(C.inbox()[0]), null, "不是缺東西：不用問要補充什麼");
  await say(who, t, "群發好了，312 人"); assert.deepEqual([T(id).state, step(id, 1).out], ["done", "群發好了，312 人"], "晚一點才回報");
  // 手機一直沒開的：打開的時候也一樣說得清楚；按了「再試一次」才會再給
  const two = await give("寫一篇新品文案，群發給所有客人"); await does("chatgpt", "新品到了"); C.approve(two, "s2"); await put(); assert.ok(jobIn(await ai(who, "next_work"))); clock += 5 * HOUR; C.syncClock(clock); await L.sync(); assert.equal(step(two, 1).state, "stuck"); assert.equal(jobIn(await ai(who, "next_work")), "");
  C.retry(two, "s2"); await put(); const again = await ai(who, "next_work"); assert.ok(again.includes("老闆同意了，照這一份")); await say(who, again, "群發好了"); assert.equal(T(two).state, "done");
  // 你去看過，真的送了：記成做好了，後面接著做，也不會再派給誰
  const three = await give("寫一篇補貨文案，群發給所有客人，再整理成一份報表"); await does("chatgpt", "補貨到了"); const at = T(three).steps.findIndex((x) => x.module === "blast"); C.approve(three, step(three, at).id); await put(); await ai(who, "next_work"); go(3 * HOUR); await L.sync(); assert.equal(step(three, at).state, "stuck");
  C.alreadySent(three, step(three, at).id); await put(); assert.equal(step(three, at).state, "done"); assert.ok(!K.planForBots().jobs.some((j) => j.id === `${three}/${step(three, at).id}`)); await L.sync(); assert.equal(step(three, at).state, "done", "伺服器那一筆舊的不會又變回來"); assert.equal(C.inbox().length, 0);
});

test("發文、回一個客人，領走了沒有回報：同一家再領一次，叫它先看是不是已經送了；又沒有回報就來找你", async () => {
  await quiet();
  const id = await give("寫一篇文案發到 FB"); await does("chatgpt", "聖誕貼文"); C.approve(id, "s2"); await put(); const t = await ai("grok", "next_work"); assert.ok(!t.includes("已經送")); await L.sync(); go(40 * MIN); await L.sync(); assert.equal(step(id, 1).state, "todo");
  assert.equal(jobIn(await ai("claude", "next_work")), "", "別家不接"); const b = await ai("grok", "next_work"); assert.equal(jobIn(b), jobIn(t)); assert.ok(b.includes("先去看是不是已經送出去了") && b.includes("不要再送一次"), b); await L.sync(); assert.equal(step(id, 1).state, "run");
  go(40 * MIN); await L.sync(); assert.equal(jobIn(await ai("grok", "next_work")), ""); assert.equal(step(id, 1).state, "stuck"); await say("grok", b, "剛剛就發好了：https://example.com/p/1"); assert.equal(T(id).state, "done");
  // 領走之後三個小時都沒有再來：不等它了，來找你
  const two = await give("寫一篇文案發到 IG"); await does("chatgpt", "第二篇"); C.approve(two, "s2"); await put(); await ai("grok", "next_work"); go(2 * HOUR); await L.sync(); assert.equal(step(two, 1).state, "todo", "先等它再來"); go(3 * HOUR); await L.sync(); assert.equal(step(two, 1).state, "stuck");
});

test("做到一半改規矩、暫停、關掉功能：它做好的收下來，不會叫它重做、也不會又問一次", async () => {
  await quiet();
  const id = await give("寫一篇文案發到 FB"); await does("chatgpt", "第一篇"); C.agreeAlways(id, "s2"); await put(); const t = await ai("grok", "next_work"); assert.ok(t.includes("不用先問他")); await L.sync(); C.setAsk("post", false); await put(); assert.equal(step(id, 1).state, "run", "已經叫它去發了：這一次讓它做完");
  await say("grok", t, "發好了：https://example.com/p/2"); assert.equal(T(id).state, "done"); assert.equal(C.inbox().length, 0); const next = await give("寫一篇文案發到 IG"); await does("chatgpt", "第二篇"); assert.equal(C.inbox()[0]?.task.id, next, "下一次照新的規矩先問");
  C.cancel(next); await put(); const two = await give("寫一篇開箱文案"), a = await ai("chatgpt", "next_work"); await L.sync(); C.pause(two); await put(); const back = await say("chatgpt", a, "開箱文，寫好了"); assert.ok(back.startsWith("收到，先記下來了") && !back.includes("找不到"), back); assert.equal(T(two).state, "paused");
  C.resume(two); await put(); await L.sync(); assert.deepEqual([T(two).state, step(two).out], ["done", "開箱文，寫好了"], "接著做的時候，做好的那一份還在"); assert.equal(jobIn(await ai("chatgpt", "next_work")), "");
  assert.ok((await ai("claude", "report", { job: jobIn(a), state: "done", text: "別人亂報" })).startsWith("這件已經有人做完了"), "別人的不收"); await L.sync(); assert.equal(step(two).out, "開箱文，寫好了");
});

test("手機一整天沒打開：早上問的那一句還在，不會被後面「沒有新的」擠掉；還在等的它不會一直重複問", async () => {
  await met(); clock += 20 * HOUR + 5 * MIN; C.syncClock(clock); await met(); await put();      // 隔天早上八點五分
  let t = await until("grok", GUEST); await ai("grok", "report", { job: jobIn(t), state: "ask", text: "小美要退 3,000 元，要退嗎？" }); let n = 0; const end = clock + 13 * HOUR;
  while (clock < end) { clock += 10 * MIN; t = await ai("grok", "next_work"); if (GUEST.test(t)) { n++; assert.ok(t.includes("已經拿去問老闆") && t.includes("小美要退 3,000 元"), "還在等他回答的，不用再問一次"); } if (jobIn(t)) await ai("grok", "report", { job: jobIn(t), state: "done", text: "沒有新的" }); }
  assert.ok(n > 26, `${n} 輪`); C.syncClock(clock); await L.sync(); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["小美要退 3,000 元，要退嗎？"]);
  // 手機收到了、還沒按：一樣不重複問；按了就不再提
  clock += 11.5 * HOUR; C.syncClock(clock); await put(); t = await until("grok", GUEST); assert.ok(t.includes("小美要退 3,000 元")); await say("grok", t, "沒有新的"); C.reject(C.inbox()[0].task.id, C.inbox()[0].step.id, "先不退"); await put(); go(25 * MIN); t = await until("grok", GUEST); assert.ok(t && !t.includes("小美要退 3,000 元"));
  await say("grok", t, "回小華：可以幫您留兩件嗎？", "ask"); assert.equal(C.inbox().length, 1); await put(); C.desk.reset(); C.openDesk(clock); D.layDaily(clock); await L.sync(); assert.deepEqual(C.inbox().map((x) => x.step.draft), ["回小華：可以幫您留兩件嗎？"], "換一支手機、清空之後：還沒回答的看得到，回答過的不會又問一次");
});

test("「以後中午不要海巡」「假日不要海巡」：每天自動做的也照這個時段停，過了自己接著做", async () => {
  await met(); C.give("以後中午不要海巡"); await put(); const at = (h, m = 0) => { const d = new Date(clock); d.setHours(h, m, 0, 0); clock = +d; C.syncClock(clock); };
  assert.equal(await until("muse", PATROL), "", "中午 12 點"); const row = () => D.listDaily(clock).find((x) => x.id === "d-patrol"); assert.equal(new Date(row().next).getHours(), 13, "寫下一次的時間也要跳過"); at(13, 5); assert.ok(await until("muse", PATROL));
  C.give("以後假日不要海巡"); await put(); const day = new Date(clock).getDay(); clock += ((6 - day + 7) % 7 || 7) * DAY; at(15); await put(); assert.equal(await until("muse", PATROL), "", "星期六"); assert.equal(new Date(row().next).getDay(), 1); clock += 2 * DAY; C.syncClock(clock); assert.ok(await until("muse", PATROL), "星期一");
});

test("「這禮拜天不要海巡」：說完就沒再打開手機，那一天也不會派；過了自己接著做", async () => {
  await met(); const sun = new Date(clock); sun.setDate(sun.getDate() + ((7 - sun.getDay()) % 7 || 7)); sun.setHours(15, 0, 0, 0); clock = +sun - 3 * DAY; C.syncClock(clock); await met(); C.give("這禮拜天不要海巡"); await put();
  assert.ok(await until("muse", PATROL), "今天照做"); clock = +sun; assert.equal(await until("muse", PATROL), "", "禮拜天"); clock += DAY; assert.ok(await until("muse", PATROL), "禮拜一");
});

test("每天自動做的拿來問、你改派給別家的：同意之後是新的那一家去送", async () => {
  await met(); const t = await until("grok", GUEST); await say("grok", t, "回 A：有現貨", "ask"); const n = C.inbox()[0], b = W.listBots("claude")[0]; C.reassign(n.task.id, n.step.id, "cs", b.id); await put();
  assert.deepEqual(C.inbox().map((x) => [x.kind, x.step.draft, W.botOf(x.step.module) && x.step.bot]), [["approve", "回 A：有現貨", b.id]], "問的那一份還在，等你按"); C.approve(n.task.id, n.step.id); await put(); const j = K.planForBots().jobs.find((x) => x.id.startsWith(n.task.id)); assert.deepEqual([j?.ai, j?.g.draft], ["claude", "回 A：有現貨"]);
  assert.ok(!(await until("grok", /照這一份/)), "原本那一家領不到"); const c = await until("claude", /照這一份/); assert.ok(c.includes("回 A：有現貨")); await say("claude", c, "傳好了"); assert.equal(C.inbox().length, 0);
});

test("Claude 當調度員：貼了鑰匙，交代的事先到它那裡；它換人做，樹狀圖上就換成那一家", async () => {
  const was = globalThis.fetch; let woke = 0;
  globalThis.fetch = async (u, init) => (String(u).startsWith("https://api.anthropic.com/") ? (woke++, new Response("{}")) : was(u, init));
  try {
    await quiet(); await met(); await L.keepWake(`https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJK/fire sk-ant-oat01-${"x".repeat(40)}`);
    const id = await give("寫一篇新品文案"), key = `${id}/${step(id).id}`, first = W.whoDoes(step(id)).ai, to = first === "chatgpt" ? "grok" : "chatgpt";
    assert.ok(woke >= 1, "一交代就叫醒"); assert.match(await ai("claude", "next_work"), /你是調度員/);
    await ai("claude", "lead", { set: [{ job: key, ai: to, tip: "短一點" }] }); await L.sync();
    assert.equal(W.whoDoes(step(id)).ai, to, "還沒開始，畫面上就換了"); const puts0 = puts.filter((k) => k === "qb:plan").length; await L.sync(); assert.equal(puts.filter((k) => k === "qb:plan").length, puts0, "不會因為換人就一直重放");
    await does(to, "新品文案寫好了"); await L.sync(); assert.equal(step(id).state, "done"); assert.equal(W.whoDoes(step(id)).ai, to);
  } finally { globalThis.fetch = was; }
});
