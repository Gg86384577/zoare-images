// 通知：用 Google、Apple 登入的客人沒有 LINE，本來要傳 LINE 的改放在 app 裡
import test from "node:test";
import assert from "node:assert/strict";
import { noteOf, holdPush, addNotes, notesOf, markSeen, moveNotes, dropNotes, forgetRecent, INBOX, WAIT } from "./app-inbox.js";

WAIT.ms = 1;
const G = "G" + "a".repeat(32), A = "A" + "b".repeat(32), U = "U" + "c".repeat(32), X = "X" + "d".repeat(32), GROUP = "C" + "e".repeat(32);
const PUSH = "/v2/bot/message/push", MANY = "/v2/bot/message/multicast";
function kv(init = {}) {
  const m = new Map(Object.entries(init)), bad = { put: 0, get: 0 }, n = { get: 0, put: 0 };
  return { m, bad, n, env: { SESSIONS: {
    get: async (k) => { n.get++; if (bad.get > 0) { bad.get--; throw new Error("KV GET failed"); } return m.get(k) ?? null; },
    put: async (k, v) => { n.put++; if (bad.put > 0) { bad.put--; throw new Error("KV PUT failed: 429"); } m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } } } };
}
const say = (text) => [{ type: "text", text }];
/** 假的時間：從一天前開始算 */
const T = Date.now() - 86400e3;
const push = (env, to, text) => holdPush(env, Array.isArray(to) ? MANY : PUSH, { to, messages: say(text) });
test.beforeEach(() => forgetRecent());

test("有 LINE 的、群組、不是傳訊息的：照原本的送，一次資料庫都不多讀", async () => {
  const s = kv();
  for (const to of [U, GROUP, "", undefined]) assert.equal(await push(s.env, to, "你好"), null);
  assert.equal(await push(s.env, [U, U.replace("c", "d")], "你好"), null);
  assert.equal(await holdPush(s.env, "/v2/bot/message/reply", { replyToken: "x", messages: say("a") }), null);
  assert.equal(await holdPush(s.env, "/v2/bot/richmenu", { name: "x" }), null); assert.equal(await holdPush(s.env, PUSH, undefined), null);
  assert.deepEqual(s.n, { get: 0, put: 0 });
});

test("用 Google、Apple 登入的：不送 LINE，放進他的通知；叫的人看到的是「傳到了」", async () => {
  const s = kv();
  for (const who of [G, A]) {
    const r = await push(s.env, who, "🚚 已出貨（7-11 賣貨便）\n訂單 ZD261225ABCD\n物流單號：E123");
    assert.equal(r.res.ok, true); const { notes, unread } = await notesOf(s.env, who);
    assert.equal(unread, 1); assert.equal(notes[0].t, "已出貨（7-11 賣貨便）"); assert.equal(notes[0].x, "物流單號：E123"); assert.equal(notes[0].o, "ZD261225ABCD");
  }
});

test("一次傳給很多人：LINE 的照傳，其他的各自放進通知", async () => {
  const s = kv(), r = await push(s.env, [U, G, A], "新品上線");
  assert.deepEqual(r.payload.to, [U]); assert.deepEqual(r.payload.messages, say("新品上線")); assert.equal(r.res, undefined);
  assert.equal((await notesOf(s.env, G)).notes.length, 1); assert.equal((await notesOf(s.env, A)).notes.length, 1);
  assert.equal((await push(s.env, [G, A], "新品上線")).res.ok, true, "全部都不是 LINE：不用傳了");
});

test("後來跟 LINE 合在一起的：舊訂單上寫的還是原本的代號，也傳得到他的 LINE", async () => {
  const s = kv({ ["idl:" + G]: U });
  assert.equal((await push(s.env, G, "已出貨")).payload.to, U); assert.deepEqual((await push(s.env, [G, U], "已出貨")).payload.to, [U], "不會傳兩次");
  assert.equal(s.m.has("inbox:" + G), false);
});

test("帳號刪掉了、資料庫存不進去：回「沒傳到」，老闆那邊才會知道", async () => {
  const s = kv(); assert.equal((await push(s.env, X, "已出貨")).res.ok, false); assert.equal(s.n.put, 0);
  s.bad.put = 3; assert.equal((await push(s.env, G, "已出貨")).res.ok, false); assert.equal((await notesOf(s.env, G)).notes.length, 0, "沒放進去的不會時有時無");
  s.bad.put = 2; assert.equal((await push(s.env, G, "已出貨")).res.ok, true, "被擋一兩次會再試"); assert.equal((await notesOf(s.env, G)).notes.length, 1);
  s.bad.get = 9; assert.equal((await push(s.env, G, "第二則")).res.ok, false, "讀不到舊的就不寫，不會把舊的蓋掉"); s.bad.get = 0;
  assert.equal(JSON.parse(s.m.get("inbox:" + G)).length, 1);
});

test("接連兩則（已付款、資源包），第二次還讀到舊的：兩則都在", async () => {
  const s = kv(); await push(s.env, G, "第一則"); const old = s.m.get("inbox:" + G); s.m.delete("inbox:" + G);      // 別的地方還沒看到剛寫的
  await push(s.env, G, "第二則"); assert.deepEqual((await notesOf(s.env, G)).notes.map((n) => n.t).sort(), ["第一則", "第二則"]);
  assert.equal(JSON.parse(s.m.get("inbox:" + G)).length, 2); assert.equal(JSON.parse(old).length, 1);
});

test("最多留 50 則，新的在前面；壞掉的內容當作沒有", async () => {
  const s = kv(); const all = Array.from({ length: 60 }, (_, i) => ({ id: "n" + i, at: T + 1000 + i, t: "第 " + i }));
  await addNotes(s.env, G, all); const { notes } = await notesOf(s.env, G); assert.equal(notes.length, INBOX.keep); assert.equal(notes[0].t, "第 59");
  forgetRecent(); s.m.set("inbox:" + A, "{壞掉"); assert.deepEqual((await notesOf(s.env, A)).notes, []); s.m.set("inbox:" + A, JSON.stringify([{ id: 1 }, null, { id: "ok", at: T + 5, t: "好的" }])); assert.equal((await notesOf(s.env, A)).notes.length, 1);
});

test("超過 180 天的通知不留：看不到，下一則進來的時候也不會跟著寫回去", async () => {
  const s = kv(), old = { id: "old", at: Date.now() - (INBOX.days + 1) * 86400e3, t: "半年前的" }, ok = { id: "ok", at: Date.now() - (INBOX.days - 1) * 86400e3, t: "還在的" };
  s.m.set("inbox:" + G, JSON.stringify([ok, old])); assert.deepEqual((await notesOf(s.env, G)).notes.map((n) => n.id), ["ok"]);
  await push(s.env, G, "新的一則"); assert.deepEqual(JSON.parse(s.m.get("inbox:" + G)).map((n) => n.t), ["新的一則", "還在的"]);
});

test("看過了：之後才來的還是沒看過；記過的時間不會往回退", async () => {
  const s = kv(), last = String(T + 200); await addNotes(s.env, G, [{ id: "a", at: T + 100, t: "一" }, { id: "b", at: T + 200, t: "二" }]); assert.equal((await notesOf(s.env, G)).unread, 2);
  await markSeen(s.env, G, T + 100); assert.equal((await notesOf(s.env, G)).unread, 1); await markSeen(s.env, G, T + 200); assert.equal((await notesOf(s.env, G)).unread, 0);
  await markSeen(s.env, G, T + 100); assert.equal(s.m.get("ibs:" + G), last); await markSeen(s.env, G, "壞"); await markSeen(s.env, G, undefined); assert.equal(s.m.get("ibs:" + G), last);
  await markSeen(s.env, G, Date.now() + 9e9); assert.ok(Number(s.m.get("ibs:" + G)) <= Date.now(), "手機時間快的，不會把以後的也當成看過");
});

test("合在一起：通知搬過去，再搬一次不會變兩份；看過的記號取新的", async () => {
  const s = kv(); await addNotes(s.env, G, [{ id: "a", at: T + 100, t: "一" }, { id: "b", at: T + 200, t: "二" }]); await markSeen(s.env, G, T + 200); await addNotes(s.env, U, [{ id: "c", at: T + 150, t: "原本的" }]); await markSeen(s.env, U, T + 150);
  const copy = s.m.get("inbox:" + G); await moveNotes(s.env, G, U);
  let r = await notesOf(s.env, U); assert.deepEqual(r.notes.map((n) => n.id), ["b", "c", "a"]); assert.equal(r.unread, 0); assert.equal(s.m.has("inbox:" + G), false); assert.equal(s.m.has("ibs:" + G), false);
  s.m.set("inbox:" + G, copy); await moveNotes(s.env, G, U); r = await notesOf(s.env, U); assert.equal(r.notes.length, 3);
  assert.equal(await moveNotes(s.env, A, U), 0); await addNotes(s.env, A, [{ id: "z", at: T + 9, t: "z" }]); s.bad.put = 3; await assert.rejects(moveNotes(s.env, A, U)); assert.ok(s.m.has("inbox:" + A), "搬不過去：原本的還在");
  await dropNotes(s.env, U); assert.deepEqual((await notesOf(s.env, U)).notes, []);
});

test("LINE 的話放進 app：短標題、不帶登入代號的連結、沒有指令、沒有廠商名", () => {
  const n = (t) => noteOf(say(t));
  assert.equal(noteOf(say("謝謝您的訂購🙏 我們已收到訂單囉\n\n訂單編號：ZO261225ABCD")), null, "剛下單，付款頁就在眼前，不用再通知一次");
  for (const bad of [null, [], [{ type: "image" }], say("  ")]) assert.equal(noteOf(bad), null);
  let x = n("您好～您的會員資格已在 2026/12/25 到期，謝謝您這段時間的支持🙏\n隨時想恢復會員價，傳「會員方案」就能直接續約喔～");
  assert.equal(x.t, "你的會員資格已在 2026/12/25 到期"); assert.match(x.x, /到「會員方案」就能續約/); assert.equal(x.go, "member"); assert.equal(x.o, undefined);
  x = n("🎁 你許願的「小八 杯子」上架了！\n\n直接看商品：https://x.example/app/?p=k3f9ab"); assert.deepEqual([x.t, x.x, x.p, x.go], ["你許願的「小八 杯子」上架了", undefined, "k3f9ab", undefined]);
  x = n("你許願的「徽章」這次找不到 🙏\n\n打開 app 看：https://x.example/app/?go=wish"); assert.deepEqual([x.t, x.x, x.go], ["你許願的「徽章」這次找不到", undefined, "wish"]);
  x = n("✅ 付款確認成功！謝謝您🙏\n訂單 ZD261225ABCD　代購費 NT$500\n開賣後我們會代為搶購，結果會在 LINE 通知您。"); assert.equal(x.t, "付款確認成功"); assert.match(x.x, /結果會在這裡通知你/); assert.doesNotMatch(x.x, /LINE|ZD26/); assert.equal(x.o, "ZD261225ABCD");
  x = n("您的訂單 ZO261225ABCD 已更新：移除「Kamio 測試筆袋」\n新的合計 NT$1,080"); assert.equal(x.t, "訂單已更新：移除「測試筆袋」"); assert.equal(x.x, "新的合計 NT$1,080");
  x = n("王小明（Google） 您好～您的購物車裡還有 2 款商品（12 件）還沒結帳喔🛒\n\n・Kamio 筆袋 ×6\n\n要下單的話點這裡繼續👇\nhttps://x/shop?t=Gaaa.bbbbbbbbbbbbbbbbbbbbbb"); assert.equal(x.go, "cart"); assert.equal(x.x, "・筆袋 ×6"); assert.doesNotMatch(JSON.stringify(x), /https|Kamio|t=G/);
  x = n("📦 您的資源包\n訂單 ZD261225ABCD\n\n1. 打開官網 https://example.jp/item/1\n2. 👉 選「宅配」"); assert.equal(x.t, "資源包來了"); assert.equal(x.x, "1. 打開官網 https://example.jp/item/1\n2. 👉 選「宅配」", "資源包整段留著，連結也要"); assert.equal(x.o, "ZD261225ABCD");
  x = n("很".repeat(60) + "\n下一行"); assert.equal(x.t.length, 40); assert.match(x.x, /^很{60}\n下一行$/); assert.ok(n("字".repeat(3000)).x.length <= INBOX.text);
  assert.equal(noteOf([{ type: "flex", altText: "✨ 新品上線" }]).t, "新品上線");
});
