// 手機上的三種登入：假的 iPhone 接到真的伺服器程式，照 native/ios/Shared/Door.swift 的順序走一整趟。
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { structs, misfit } from "./swift.mjs";
import { server, jwt, HOST, ANN, BEA, PEN, CHARM } from "./server.mjs";
import { addNotes } from "../../../app-inbox.js";
import { runGoodbyes, REST } from "../../../app-who.js";

console.log = () => {};                       // 伺服器自己的記錄
const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), ALL = structs(`${IOS}/Common`, `${IOS}/Shared`, `${IOS}/ZoareGlance`, `${IOS}/Zoare`);
/** 大腦給的，Swift 的 struct 都放得進去 */
const fits = (name, v) => assert.deepEqual(misfit(ALL, name, v), [], name);
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** 一支手機，畫面那一邊照 Swift 做的：signIn → 登入視窗 → signBack → 重新打開或合在一起 */
function app(s, kept = {}, more = {}) {
  const p = phone({ kept, conf: { live: HOST, ...more }, net: s.net });
  const me = () => String(kept.zo_t || "").split(".")[0], user = () => p.view("me");
  const open = async () => { p.told.length = 0; p.now = await p.boot(); fits("Opening", p.now); return p.now; };
  /** 剛剛要他重新打開（登入、登出、合好了）的話就打開 */
  const settle = async () => { if (p.told.some((t) => t.name === "restart")) await open(); return p.now; };
  const cover = () => { const v = p.view("cover", { why: p.now.why, say: p.now.say, offline: p.now.offline }); fits("Cover", v); return v; };
  const back = async (args) => { const o = await p.act("signBack", args); if (o?.open) await open(); return o; };
  /** 按下去一直到回來。sub＝在 Google、Apple 是哪一個人；LINE 看 s.line */
  const sign = async (way, sub, { want = "in", ...more } = {}) => {
    const t = await p.act("signIn", { way, want });
    if (t.nonce) return back({ apple: more.why ? {} : { id: await jwt("apple", sub, t.nonce), code: "c", name: more.name || { first: "小明", last: "王" } } });
    return back({ url: await s.away(t.open, sub, more) });
  };
  const said = async () => { await nap(950); return p.told.filter((t) => t.name === "toast").map((t) => t.text); };
  return { p, kept, me, user, open, settle, cover, back, sign, said };
}

test("去登入的時候 app 被手機收掉：帶著票回來，重新打開就登入好了（正在開的那一次不算，開完再開一次）", async () => {
  for (const [way, phone] of [["line"], ["google", "droid"], ["apple", "droid"]]) {
    const s = server(), kept = {}, a = app(s, kept, phone && { phone }); s.env.APPLE_WEB_ID = "tw.test.web"; await a.open(); const { open } = await a.p.act("signIn", { way, want: "in" }); const url = await s.away(open, "someone"); a.p.off();
    // 重新打開的那一支：一邊在開，一邊收到登入帶回來的網址
    const b = app(s, kept, phone && { phone }), opening = b.p.boot(), back = b.p.act("signBack", { url }); await opening; assert.deepEqual(await back, { open: true });
    await b.open(); assert.equal(b.p.now.login, false, `${way}：回來還是沒有登入`); assert.ok(b.me(), way); b.p.off();
  }
});

test("去登入的那幾秒先把商品清單拿來；接上另一種登入的時候不用。沒拿到也不影響登入", async () => {
  const s = server(), a = app(s), lists = () => s.asked.filter((x) => String(x).includes("/shop/catalog")).length; await a.open(); assert.equal(lists(), 0, "還沒按登入，不要自己先拿");
  await a.p.act("signIn", { way: "google", want: "in" }); await nap(30); assert.equal(lists(), 1);
  s.how = (p) => (p === "/shop/catalog" ? "dead" : ""); await a.p.act("signIn", { way: "google", want: "in" }); await nap(30); s.how = () => ""; await a.sign("google", "someone"); assert.equal(a.p.now.login, false); assert.ok(a.me());
  const n = lists(); await a.p.act("signIn", { way: "line", want: "join" }); await nap(30); assert.equal(lists(), n); a.p.off();
});

test("第一次打開：封面照伺服器開了哪幾種；沒開 Google、Apple 的只有 LINE；連不上請他再試", async () => {
  const a = app(server()); await a.open();
  assert.equal(a.p.now.login, true); assert.deepEqual(a.cover().ways.map((w) => [w.way, w.label]), [["line", "使用 LINE 登入"], ["apple", "使用 Apple 登入"], ["google", "使用 Google 登入"]]); assert.deepEqual([a.cover().retry, a.cover().demo], ["", ""]);
  assert.deepEqual(a.cover().law, { agree: "登入就是同意", name: "隱私權政策", url: `${HOST}/app/privacy` }); assert.equal(a.p.view("privacy").url, `${HOST}/app/privacy`); assert.equal(a.p.view("privacy").need, ""); a.p.off();
  const b = app(server({ ways: false })); await b.open(); assert.deepEqual(b.cover().ways.map((w) => w.way), ["line"]); b.p.off();
  // 有登入過、這次沒有網路：不是要他重新登入
  const s = server(), c = app(s, { zo_t: await s.token() }); s.how = () => "dead"; await c.open(); assert.equal(c.p.now.login, true); assert.ok(c.cover().retry); assert.ok(c.me()); s.how = () => ""; await c.open(); assert.equal(c.p.now.login, false); c.p.off();
});

test("安卓：Apple 是打開網頁登入，不是手機自己跳出來；沒有小工具那一列，也沒有審查用的代碼", async () => {
  const s = server({ review: true }), a = app(s, {}, { phone: "droid" }), i = app(s); await a.open(); await i.open();
  assert.deepEqual(a.cover().ways.map((w) => w.way), ["line", "google"]);          // 網頁的 Apple 登入還沒設定好：不出現
  assert.equal(a.cover().code, null); assert.ok(i.cover().code); assert.deepEqual(i.cover().ways.map((w) => w.way), ["line", "apple", "google"]); i.p.off();
  s.env.APPLE_WEB_ID = "tw.test.web"; await a.open(); await nap(60); assert.deepEqual(a.cover().ways.map((w) => w.way), ["line", "apple", "google"]);
  const t = await a.p.act("signIn", { way: "apple" }); assert.equal(t.nonce, undefined);
  const to = new URL((await s.serve(new Request(t.open))).headers.get("location")); assert.equal(to.host, "appleid.apple.com"); assert.equal(to.searchParams.get("client_id"), "tw.test.web");
  const r = await s.serve(new Request(`${HOST}/shop/auth/apple/back`, { method: "POST", body: new URLSearchParams({ state: to.searchParams.get("state"), id_token: await jwt("apple", "sub-7", to.searchParams.get("nonce"), { aud: "tw.test.web" }) }) }));
  await a.back({ url: r.headers.get("location") }); assert.match(a.me(), /^A[0-9a-f]{32}$/); assert.ok(a.user().settings.length > 2); assert.ok(!a.user().settings.some((x) => x.id === "widgets")); a.p.off();
});

test("Google：第一次進來問以前用 LINE 買過嗎；說買過就去 LINE 登入，回來直接接上，不用再問", async () => {
  const s = server(), a = app(s); await a.open();
  const t = await a.p.act("signIn", { way: "google" }), u = new URL(t.open), v = JSON.parse(a.kept["zoare-app/who"]).v;
  assert.equal(u.origin + u.pathname, HOST + "/shop/auth/google"); assert.deepEqual([...u.searchParams.keys()].sort(), ["app", "c"]); assert.ok(!t.open.includes(v), "密碼留在手機");
  const url = await s.away(t.open, "sub-1"); assert.match(url, /^zoare:\/\/login\?k=/);
  assert.deepEqual(await a.back({ url }), { open: true }); const g = a.me(); assert.match(g, /^G[0-9a-f]{32}$/); assert.deepEqual([a.p.now.login, a.p.now.old.title, a.p.now.join], [false, "以前用 LINE 買過嗎？", false]); assert.equal(a.kept["zoare-app/who"], undefined, "用完就丟");
  await a.open(); assert.equal(a.p.now.old, null, "只問一次");
  a.user(); await a.p.act("cartAdd", { id: PEN, qty: 6 });
  assert.deepEqual(await a.sign("line", "", { want: "old" }), { join: true }); assert.equal(a.me(), g, "還沒接上之前是原本的帳號");
  assert.deepEqual(await a.p.act("joinLook"), {}); await a.settle(); assert.equal(a.me(), ANN); assert.equal(a.p.now.login, false);
  assert.deepEqual(await a.said(), ["接好了，用 LINE 或 Google 登入都一樣"]); assert.equal(a.p.view("cart", { line: "jp" }).groups[0].lines[0].good.qty, 6, "購物車跟著過去");
  assert.deepEqual(a.p.view("ways").rows.map((r) => [r.way, r.act]), [["line", ""], ["apple", "add"], ["google", "drop"]]);
  assert.deepEqual(a.p.errors(), []); a.p.off();
});

test("Apple：手機自己跳出來登入，憑證換登入；名字第一次才有；換到一半斷線，再打開接著換", async () => {
  const s = server(), a = app(s); await a.open(); s.how = (p) => (p === "/shop/auth/enter" ? "dead" : "");
  assert.deepEqual(await a.sign("apple", "sub-2"), { open: true }); assert.equal(a.p.now.login, true); assert.ok(a.cover().retry, "還沒換到：請他再試一次"); assert.equal(a.me(), "");
  s.how = () => ""; await a.open(); assert.equal(a.p.now.login, false); assert.match(a.me(), /^A[0-9a-f]{32}$/); assert.equal(a.user().user, "王小明"); assert.equal(a.p.now.old.yes.length > 1, true); const id = a.me();
  await a.p.act("leave"); await a.settle(); assert.equal(a.p.now.login, true); assert.equal(a.me(), ""); assert.match(a.cover().title, /Apple/, "上次是用哪一種登入的");
  await a.sign("apple", "sub-2", { name: {} }); assert.equal(a.me(), id); assert.equal(a.user().user, "王小明"); assert.equal(a.p.now.old, null, "同一個人再來"); a.p.off();
});

test("自己關掉、在對方那裡取消、別人的票、別的地方開始的：都進不去，該說的才說", async () => {
  const s = server(), a = app(s); await a.open();
  await a.p.act("signIn", { way: "google" }); assert.equal(await a.back({ stop: true }), null); assert.equal(a.kept["zoare-app/who"], undefined);
  await a.sign("google", "x", { why: "access_denied" }); assert.equal(a.p.now.login, true); assert.match(a.p.now.why, /取消/); assert.equal(a.cover().ways.length, 3);
  await a.sign("apple", "x", { why: "壞掉" }); assert.equal(a.me(), "");
  const t = await a.p.act("signIn", { way: "google" }), url = await s.away(t.open, "sub-9"), b = app(s); await b.open();
  await b.back({ url }); assert.equal(b.me(), ""); assert.match(b.p.now.why, /別的地方/);
  await b.p.act("signIn", { way: "google" }); await b.back({ url }); assert.equal(b.me(), ""); assert.match(b.p.now.why, /對不起來/);
  await b.back({ url: "zoare://login" }); assert.equal(b.me(), ""); 
  // 別人做的連結，直接帶著一個登入：不收，沒登入的還是沒登入，登入著的不會被換成別人
  const theirs = "zoare://login?t=" + (await s.token(BEA)); await b.back({ url: theirs }); assert.equal(b.me(), ""); await b.p.act("signIn", { way: "google" }); await b.back({ url: theirs }); assert.equal(b.me(), ""); b.p.off();
  const c = app(s, { zo_t: await s.token() }); await c.open(); for (const url of [theirs, theirs + "&k=x", theirs + "&e=lost"]) { await c.back({ url }); await c.open(); assert.equal(c.me(), ANN); assert.equal(c.p.now.login, false); } c.p.off();
  // 不是給這個 app 的 Apple 憑證
  const n = await a.p.act("signIn", { way: "apple" }); await a.back({ apple: { id: await jwt("apple", "sub-2", n.nonce, { aud: "tw.test.other" }) } }); assert.equal(a.me(), ""); assert.match(a.p.now.why, /沒有成功/); a.p.off();
});

test("網頁版：這個瀏覽器本來是別人登入的，點了 LINE 傳來的連結會換成連結那個人，換了要說現在是誰；自己的連結不用說", async () => {
  const s = server(), heard = (a) => a.p.told.filter((t) => t.name === "toast").map((t) => t.text), enter = async (a, uid) => { a.p.ctx.location.search = "?t=" + (await s.token(uid)); await a.open(); await new Promise((ok) => setTimeout(ok, 1000)); };
  const a = app(s, { zo_t: await s.token() }); await enter(a, ANN); assert.deepEqual(heard(a), []); await enter(a, BEA); assert.equal(a.me(), BEA); assert.deepEqual(heard(a), ["現在是「小貝」的帳號"]); a.p.off();
  const b = app(s); await enter(b, BEA); assert.deepEqual(heard(b), [], "第一次登入，沒有換人"); b.p.off();
});

test("兩邊都有東西：先看會變怎樣，按了才合；先不要就什麼都沒變；斷線再按一次就好", async () => {
  const s = server(), a = app(s); await a.open(); await a.sign("google", "sub-1"); a.user(); await a.p.act("cartAdd", { id: CHARM, qty: 4 }); const g = a.me();
  const WHO = { name: "收件人", phone: "0900000000", store: "測試門市" }, sent = await a.p.act("sendOrder", { line: "jp", ...WHO }); assert.equal(sent.route, "paid");
  assert.deepEqual(await a.sign("line", "", { want: "join" }), { join: true });
  const look = await a.p.act("joinLook"); fits("JoinStep", look); assert.deepEqual([look.say.from.way, look.say.to.way, look.say.yes.length > 1], ["google", "line", true]); assert.equal(s.m.get("idl:" + g), undefined, "只是看看");
  await a.p.act("joinSkip"); assert.deepEqual(await a.p.act("joinLook"), {}); assert.equal(a.me(), g); await a.open(); assert.equal(a.p.now.join, false, "不會每次打開都再問");
  assert.deepEqual(await a.sign("line", "", { want: "join" }), { join: true }); s.how = (p) => (p === "/shop/auth/link" ? "dead" : ""); const off = await a.p.act("joinLook"); fits("JoinStep", off); assert.ok(off.again); assert.ok(off.label);
  s.how = () => ""; assert.ok((await a.p.act("joinLook")).say); s.how = (p) => (p === "/shop/auth/link" ? "lost" : ""); assert.ok((await a.p.act("joinGo")).again, "伺服器做完了、回應沒回來"); s.how = () => "";
  const same = await a.p.act("joinLook"); assert.match(same.said, /同一個帳號/); await a.open(); assert.equal(a.me(), ANN); assert.equal(a.p.view("orders", { status: "all" }).list.length, 1); a.p.off();
});

test("不能合的：說為什麼，不會一直問；登入到一半關掉 app，下次打開接著問", async () => {
  const s = server(), a = app(s, { zo_t: await s.token() }); await a.open(); await a.sign("google", "sub-1", { want: "join" }); assert.deepEqual(await a.p.act("joinLook"), {}); await a.settle(); assert.deepEqual(a.p.view("ways").rows.map((r) => r.act), ["", "add", "drop"]); a.p.off();
  const b = app(s, { zo_t: await s.token(BEA) }); await b.open(); await b.sign("google", "sub-1", { want: "join" });
  const no = await b.p.act("joinLook"); fits("JoinStep", no); assert.match(no.stop.text, /已經接在另一個 LINE 帳號上了/); assert.ok(no.stop.title && no.stop.yes); assert.deepEqual(await b.p.act("joinLook"), {}); await b.open(); assert.equal(b.p.now.join, false); assert.equal(b.me(), BEA);
  await b.sign("google", "sub-7", { want: "join" }); await b.open(); assert.equal(b.p.now.join, true); assert.deepEqual(await b.p.act("joinLook"), {}); await b.settle(); assert.deepEqual(b.p.view("ways").rows.map((r) => r.act), ["", "add", "drop"]);
  // Apple 要接上：在手機換到票之後一樣
  assert.deepEqual(await b.sign("apple", "sub-8", { want: "join" }), { join: true }); assert.deepEqual(await b.p.act("joinLook"), {}); await b.settle(); assert.deepEqual(b.p.view("ways").rows.map((r) => r.act), ["", "drop", "drop"]);
  assert.match((await b.p.act("dropWay", { way: "google" })).say, /Google/); assert.deepEqual(b.p.view("ways").rows.map((r) => r.act), ["", "drop", "add"]);
  const x = await b.sign("google", "x", { want: "join", why: "access_denied" }); assert.match(x.say, /沒有加上 Google/); assert.equal(b.me(), BEA); b.p.off();
});

test("拿掉一種登入：這支手機照樣用，剛好在更新的那一次不會把他登出；別支手機要重新登入，會說為什麼", async () => {
  const s = server(), a = app(s, { zo_t: await s.token() }), b = app(s, { zo_t: await s.token() }); await a.open(); await b.open(); await a.sign("google", "sub-1", { want: "join" }); await a.p.act("joinLook"); await a.settle(); const was = a.kept.zo_t;
  // 更新到一半（伺服器回得慢）剛好拿掉：那一次用的是舊的代號，被退回來也不算過期
  s.how = (p) => (p === "/shop/app" ? "slow" : ""); const late = a.p.act("glanceSync").catch(() => {}); assert.match((await a.p.act("dropWay", { way: "google" })).say, /Google/); s.how = () => ""; await late; await nap(700);
  assert.equal(a.p.told.some((t) => t.name === "restart"), false); assert.notEqual(a.kept.zo_t, was); assert.equal(a.me(), ANN); await a.open(); assert.equal(a.p.now.login, false); assert.deepEqual(a.p.view("ways").rows.map((r) => r.act), ["", "add", "add"]); a.p.off();
  await b.open(); assert.equal(b.p.now.login, true); assert.match(b.p.now.why, /再登入一次/); assert.equal(b.me(), ""); b.p.off();
});

test("通知：放在「我的」最上面、分頁上有數字，看過了伺服器記得；打開那一則才拿掉", async () => {
  const s = server(), a = app(s); await a.open(); await a.sign("google", "sub-1"); const at = Date.now();
  await addNotes(s.env, a.me(), [1, 2, 3, 4].map((i) => ({ id: "n" + i, at: at - i * 1000, t: "通知 " + i, ...(i === 1 ? { x: "看這裡 https://shop.test/a 。" } : { go: "wish" }) })));
  await a.open(); assert.equal(a.p.view("tabs").me, 4, "還沒看的幾則，分頁上就寫幾"); const b = a.user().notes; assert.deepEqual([b.list.map((n) => n.title), !!b.more], [["通知 1", "通知 2", "通知 3"], true]); assert.deepEqual(b.list[0].parts.map((p) => [p.text, p.link]), [["看這裡 ", false], ["https://shop.test/a", true], [" 。", false]]); assert.equal(b.list[1].go.name, "wish");
  await a.p.act("noteSeen"); await nap(60); assert.equal(s.m.get("ibs:" + a.me()), String(at - 1000)); assert.equal(a.p.view("tabs").me, 0, "看過了，數字就不見"); assert.equal(a.user().notes.list.length, 3, "這次打開都還在");
  await a.p.act("noteOpen", { id: "n1" }); assert.deepEqual(a.user().notes.list.map((n) => n.id), ["n2", "n3", "n4"]); assert.equal(a.p.view("notes").list.length, 4);
  const again = app(s, a.kept); await again.open(); assert.equal(again.user().notes, null); assert.match(again.user().settings.find((r) => r.id === "notes").title, /通知/); again.p.off(); a.p.off();
});

test("刪除帳號：還沒付款的寫清楚會取消；刪了回到封面，這支手機上他的東西都不見", async () => {
  const s = server(), a = app(s); await a.open(); await a.sign("google", "sub-1"); a.user(); await a.p.act("cartAdd", { id: CHARM, qty: 4 }); const g = a.me(), { params } = await a.p.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" });
  const v = await a.p.act("gone"); fits("Goodbye", v); assert.deepEqual([v.yes, v.undo, v.open], ["刪除帳號", "", []]); assert.ok(v.gone.some((t) => t.includes(params.id))); assert.ok(v.sure && v.keep); assert.ok(s.m.get("wn:" + g), "先看不動手");
  // 看過之後又下了一張：再看一次，不會沒說就取消
  await a.p.act("cartAdd", { id: CHARM, qty: 4 }); const two = (await a.p.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" })).params.id, again = await a.p.act("gone", { sure: true }); fits("Goodbye", again); assert.ok([params.id, two].every((id) => again.gone.some((t) => t.includes(id)))); assert.equal(a.me(), g);
  assert.equal(await a.p.act("gone", { sure: true }), null); await a.settle(); assert.equal(a.p.now.login, true); assert.match(a.p.now.why, /刪掉了/); assert.equal(s.m.get("wn:" + g), undefined);
  assert.deepEqual(Object.entries(a.kept).filter(([k, v]) => k.includes(g) || v.includes(g)), []); assert.deepEqual(a.p.errors(), []); a.p.off();
});

test("刪除帳號：付過錢還沒寄的先登記，設定那一列看得到，可以反悔；時間到了自動刪，下次打開說刪掉了", async () => {
  const s = server(), a = app(s); await a.open(); await a.sign("google", "sub-1"); a.user(); await a.p.act("cartAdd", { id: CHARM, qty: 4 }); const g = a.me(), { params } = await a.p.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" }), row = () => a.user().settings.find((r) => r.id === "gone").text;
  const set = (x) => s.m.set("o:" + params.id, JSON.stringify({ ...JSON.parse(s.m.get("o:" + params.id)), ...x })); set({ status: "已付款", paidAt: "2026-12-01 10:00" }); await a.open();
  const v = await a.p.act("gone"); fits("Goodbye", v); assert.deepEqual([v.yes, v.open], ["登記刪除", [params.id]]); assert.equal(row(), ""); const r = await a.p.act("gone", { sure: true }); fits("Goodbye", r); assert.deepEqual([r.title, r.yes, r.undo, r.open], ["已經登記刪除", "", "不刪了", [params.id]]); assert.equal(row(), "登記了，訂單寄出後刪除"); assert.equal(a.me(), g);
  assert.match((await a.p.act("stay")).say, /帳號留著/); assert.equal(row(), ""); await a.p.act("gone"); await a.p.act("gone", { sure: true }); set({ status: "已出貨" }); const T = Date.now(), run = (now) => runGoodbyes(s.env, { waitUntil() {} }, { gap: 0, lineApi: async () => ({ ok: true }) }, now);
  await run(T); await a.open(); assert.match(row(), /^登記了，\d+\/\d+ 會刪除$/); const due = await a.p.act("gone"); fits("Goodbye", due); assert.deepEqual([due.yes, due.undo, due.open], ["現在就刪除", "不刪了", []]);
  assert.equal(await run(T + REST), 1); await a.open(); assert.equal(a.p.now.login, true); assert.match(a.p.now.why, /刪掉了/); assert.deepEqual(Object.entries(a.kept).filter(([k, x]) => k.includes(g) || x.includes(g)), []); await a.open(); assert.equal(a.p.now.why, "", "只說一次"); assert.deepEqual(a.p.errors(), []); a.p.off();
});

test("示範版：三種都進得去，登入方式、通知、刪除帳號都能走一遍，不會真的連出去", async () => {
  const p = phone(), open = async () => { p.told.length = 0; return p.boot(); }; let n = await open();
  assert.equal(n.login, true); assert.equal(p.view("cover", {}).ways.length, 3); assert.ok(p.view("cover", {}).demo); assert.equal(p.view("cover", {}).law, null, "示範版沒有接上伺服器，沒有那一頁"); assert.equal(p.view("privacy").url, "");
  await p.act("demoLogin", { way: "google" }); n = await open(); assert.equal(n.login, false); assert.ok(n.old); assert.ok(p.view("me").notes.list.length); assert.deepEqual(p.view("ways").rows.map((r) => [r.way, r.act]), [["line", "add"], ["apple", "add"], ["google", ""]]);
  assert.match((await p.act("signIn", { way: "line", want: "old" })).say, /LINE/); assert.match((await p.act("signIn", { way: "apple", want: "join" })).say, /Apple/); assert.equal(p.view("ways").rows.filter((r) => r.act === "add").length, 0);
  assert.match((await p.act("dropWay", { way: "apple" })).say, /Apple/); assert.equal((await open()).old, null);
  await p.act("demoCover"); assert.equal((await open()).login, true); await p.act("demoLogin", { way: "line" }); n = await open(); assert.equal(n.old, null); assert.equal(p.view("me").notes, null, "LINE 的通知在 LINE 看");
  const bye = await p.act("gone"); fits("Goodbye", bye); assert.equal(bye.yes, "刪除帳號"); await p.act("gone", { sure: true }); assert.ok(p.told.some((t) => t.name === "restart")); assert.equal((await open()).login, true); assert.deepEqual(p.errors(), []); p.off();
});
