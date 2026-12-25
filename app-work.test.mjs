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
  go(MIN); await L.sync(); assert.equal(step(id).state, "run"); assert.equal(view(id).nowText, "「文案」正在寫文案"); assert.ok(/^約 /.test(view(id).steps[0].when));
  go(20 * MIN); assert.equal(view(id).steps[0].when, "還在做", "過了平常的時間還沒回報：不說好了"); assert.ok(view(id).steps[0].pct < 1);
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
  assert.equal(step(id).soon, true); assert.equal(C.inbox().length, 0); assert.ok(view(id).nowText.includes("等有空的 bot 來一起解決"));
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

test("暫停、取消、改派：手上那一份不算；繼續之後馬上有人可以領", async () => {
  await quiet();
  const id = await give("寫一篇開箱文案"), t = await ai("chatgpt", "next_work"); await L.sync(); C.pause(id); await L.sync({ look: false }); clock += 1000; assert.ok((await ai("chatgpt", "report", { job: jobIn(t), state: "done", text: "x" })).startsWith("找不到這件工作"));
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
