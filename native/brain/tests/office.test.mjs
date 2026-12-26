// 後台：客人的訂單 → 老闆在手機上按 → 伺服器真的照做、客人真的收到。每一張確認面板都打開過、該擋的有擋。
import test from "node:test";
import assert from "node:assert/strict";
import { DESK, phone } from "./phone.mjs";
import { clock } from "./clock.mjs";
import { ANN, HOST, PEN, server } from "./server.mjs";
import { misfit } from "./swift.mjs";
import { ALL, presses, walker } from "./walk.mjs";

clock("14:00");
const open = async (more = {}) => { const p = phone({ pack: DESK, ...more }); await p.boot(); await p.act("officeFresh"); p.no = 0; return p; };
const book = (p, plat = "all") => p.view("orders", { plat, shown: 500 }).d.rows, one = (p, id) => p.view("order", { id }).d.one;
/** 目前走到某一步的第一張單 */
const first = (p, stage, ok = () => true) => { for (const x of book(p)) { const o = one(p, x.id); if (o.stage === stage && ok(o)) return o; } return null; };
/** 開一張確認面板 → { no, a, go(填的字), now(填的字) }；go 會照 Swift 的 struct 對一次 */
function panel(p, x) {
  opened.add(x.ask); const no = ++p.no, a = p.view("officeAsk", { no, kind: x.ask, at: x.at, more: x.more }); assert.ok(a, `${x.ask} 開不出來`);
  return { no, a, now: (form = {}) => p.view("officeNow", { no, form: { ...a.start, ...form } }), go: async (form = {}) => { const r = await p.act("officeGo", { no, form: { ...a.start, ...form } }); assert.deepEqual(misfit(ALL, "AskDone", r), []); return r; } };
}
const opened = new Set();                       // 整份測試開過哪幾種面板（最後一項會對）
const said = (p) => p.told.filter((t) => t.name === "toast").at(-1);
const of = (o, kind) => presses(o).find((x) => x.ask === kind);

test("示範：每一頁、每一張單、每一張確認面板都放得進 Swift", async () => {
  const { walk, bad, kinds } = walker(), p = await open(); walk(p);
  assert.deepEqual([...bad], []); p.off(); for (const k of kinds) opened.add(k); assert.ok(kinds.size >= 27, "示範資料一打開就按得到的");
});

test("收到錢 → 開始湊單；做好的面板不能再按一次；還在處理的時候再按會說等一下", async () => {
  const p = await open(), was = p.view("tabs").office, row = book(p).find((x) => x.quick), x = panel(p, row.quick);
  assert.match(x.a.title, /^收到 NT\$/); assert.ok(x.a.now.line.sends && /示範不會真的傳/.test(x.a.now.line.text)); assert.equal(x.a.yes, "收到了");
  const [r, again] = await Promise.all([x.go(), x.go()]); assert.equal(r.how, "done"); assert.match(r.say, /收到了/); assert.deepEqual([again.how, again.icon], ["say", "hourglass"]);
  assert.notEqual(one(p, row.id).stage, "check"); assert.ok(p.view("tabs").office < was, "分頁上的數字少一件"); assert.equal((await x.go()).how, "gone"); assert.deepEqual(p.errors(), []); p.off();
});

test("寄出：代碼整理成大寫、不留空格；寄出了才蓋章；運費打公斤幫他算", async () => {
  const p = await open(), o = first(p, "ship", (z) => z.main.press.ask === "ship"), x = panel(p, o.main.press), { rows } = x.now({ code: "e630 0000 0121" });
  assert.equal(rows.code.clean, "E63000000121"); const { n } = p.view("officeFee", { kg: "1.2" }); assert.match(n, /^\d+$/); assert.match(x.now({ intl: n }).rows.intl.hint, /國內 \d+＋國際/);
  const r = await x.go({ code: "e630 0000 0121", intl: n, kg: "1.2" }); assert.equal(r.how, "done"); assert.match(r.say, /寄出了/);
  const after = p.view("order", { id: o.id, was: o.stage }).d.one; assert.deepEqual([after.stage, after.stamp], ["done", "寄出了"]); assert.equal(one(p, o.id).stamp, "", "重新打開就不蓋了"); assert.ok(presses(after).every((b) => b.ask !== "ship")); p.off();
});

test("代購一路：買到 → 到貨收運費（沒填會擋）→ 寄出；沒買到 → 退款", async () => {
  const p = await open(), o = first(p, "buy"); let x = panel(p, of(o, "bought")); assert.equal((await x.go()).how, "done"); assert.equal(one(p, o.id).stage, "coming");
  x = panel(p, of(one(p, o.id), "arrived")); let r = await x.go(); assert.deepEqual([r.how, r.at], ["bad", "intl"]); r = await x.go({ intl: "400", kg: "0.8" }); assert.equal(r.how, "done"); assert.equal(one(p, o.id).stage, "fee"); assert.match(one(p, o.id).fee.text, /0\.8 公斤/);
  x = panel(p, of(one(p, o.id), "dgShip")); assert.match(x.a.note, /收到了再寄/); assert.equal((await x.go({ code: "E63000000001" })).how, "done"); assert.equal(one(p, o.id).stage, "done");
  assert.deepEqual(p.errors(), []); p.off();
  const q = await open(), b = first(q, "buy").id; assert.equal((await panel(q, of(one(q, b), "nobuy")).go()).how, "done"); assert.equal(one(q, b).stage, "refund"); assert.equal((await panel(q, of(one(q, b), "refund")).go()).how, "done"); assert.equal(one(q, b).stage, "off"); assert.deepEqual(q.errors(), []); q.off();
});

test("改數量：沒變會說；改成 0 而且只有這一樣 → 改開「取消」；加商品要填的沒填會擋；備註；刪掉要離開那一頁", async () => {
  const p = await open(), o = first(p, "pool", (z) => z.lines.rows.some((l) => l.press?.ask === "qty")), id = o.id, line = () => one(p, id).lines.rows.find((l) => l.press?.ask === "qty");
  let x = panel(p, line().press), r = await x.go(); assert.deepEqual([r.how, r.say], ["say", "數量沒有變"]); assert.match(x.now({ n: "0" }).rows.n.hint, /拿掉/); const n = Number(x.a.start.n) + 6; assert.equal((await x.go({ n: String(n) })).how, "done"); assert.equal(panel(p, line().press).a.start.n, String(n));
  x = panel(p, of(one(p, id), "add")); assert.deepEqual(await x.go().then((z) => [z.how, z.at]), ["bad", "name"]); assert.deepEqual(await x.go({ name: "測試", q: "" }).then((z) => [z.how, z.at]), ["bad", "q"]);
  x = panel(p, one(p, id).memo.press); assert.equal((await x.go({ memo: "先寄這張" })).how, "done"); assert.deepEqual([one(p, id).memo.own, one(p, id).memo.text], [true, "先寄這張"]);
  for (let i = one(p, id).lines.rows.length; i > 1; i--) assert.equal((await panel(p, line().press).go({ n: "0" })).how, "done");
  r = await panel(p, line().press).go({ n: "0" }); assert.equal(r.how, "next"); assert.deepEqual([r.next.ask, r.next.at], ["cancel", id]); x = panel(p, r.next); assert.match(x.a.text, /退給他/); assert.equal(x.a.no, "留著"); assert.equal((await x.go()).how, "done"); assert.equal(one(p, id).stage, "off");
  r = await panel(p, of(one(p, id), "remove")).go(); assert.deepEqual([r.how, r.leave], ["done", "order"]); assert.ok(p.view("order", { id }).d.gone.title); p.off();
});

test("整批貼代碼：空的、看不懂的會擋；寄出去的結果很多行就開一張給他看", async () => {
  const p = await open(), page = p.view("ship").d, x = panel(p, page.bulk.press), ids = page.parts.find((z) => z.id === "ready").rows.map((z) => z.id);
  let r = await x.go(); assert.deepEqual([r.how, r.at, r.say], ["bad", "many", "先把代碼貼上來"]); const now = x.now({ many: "亂打的" }); assert.ok(now.rows.many.bad && /看不懂/.test(now.rows.many.hint)); r = await x.go({ many: "亂打的" }); assert.deepEqual([r.how, r.at, r.say], ["bad", "many", ""], "原因已經寫在那一格下面了");
  r = await x.go({ many: ids.map((id, i) => `${id} E6300000100${i} 400`).join("\n") }); assert.equal(r.how, "done"); assert.match(r.say, new RegExp(`^${ids.length} 張寄出了`)); for (const id of ids) assert.ok(["done", "pool", "coming"].includes(one(p, id).stage), one(p, id).stage); p.off();
});

test("叫貨 → 到貨 → 填進價；邀請大家湊", async () => {
  const p = await open(), row = p.view("pools").d.parts.flatMap((z) => z.rows).find((z) => !z.direct), m = row.m, at = () => p.view("pool", { m }).d.one; if (of(at(), "invite")) assert.match((await panel(p, of(at(), "invite")).go()).say, /位客人/);
  const had = new Set(p.view("pools").d.batches.rows.map((z) => z.id)), r = await panel(p, of(at(), "ordered")).go(); assert.deepEqual([r.how, r.leave], ["done", "pool"]); assert.ok(p.view("pool", { m }).d.gone.title);
  const b = () => p.view("pools").d.batches.rows.find((z) => !had.has(z.id)); assert.equal(b().press.ask, "here"); const got = await panel(p, b().press).go(); assert.equal(got.how, "done"); assert.match(got.say, /到貨了/);
  assert.equal(b().press.ask, "cost"); const x = panel(p, b().press); assert.deepEqual(await x.go().then((z) => [z.how, z.at]), ["bad", "jpy"]); assert.equal((await x.go({ jpy: "90,000", rate: "0.21", ship: "300" })).how, "done"); assert.match(b().cost, /19,200/); p.off();
});

test("客人：改會員、提醒結帳；許願：沒選、沒貼連結會擋，選了才寫會不會傳 LINE", async () => {
  const p = await open(), who = p.view("people", { shown: 500 }).d.rows.find((z) => !z.vip), x = panel(p, p.view("person", { uid: who.uid }).press); assert.equal(x.a.fields[0].list.length, 3); assert.equal((await x.go({ pick: "vip" })).how, "done"); assert.ok(p.view("people", { shown: 500 }).d.rows.find((z) => z.uid === who.uid).vip);
  const carts = () => p.view("people", { tab: "carts" }).d; if (carts().due) assert.equal((await panel(p, carts().due.press).go()).how, "done"); else assert.equal((await panel(p, carts().carts.find((c) => c.btn).press).go()).how, "done"); assert.equal(carts().due, null);
  const w = p.view("wishes").d.rows.find((z) => z.fresh), y = panel(p, w.press); assert.ok(y.a.box.text); assert.equal(y.now().line, null, "還沒選結果：先不說"); assert.equal(y.now().rows.pid.show, false); let r = await y.go(); assert.deepEqual([r.how, r.at], ["bad", "st"]); assert.ok(r.say);
  assert.equal(y.now({ st: "listed" }).rows.pid.show, true); r = await y.go({ st: "listed" }); assert.deepEqual([r.how, r.at], ["bad", "pid"]); assert.ok(y.now({ st: "none" }).line.sends); assert.equal(y.now({ st: "look" }).line.sends, false); r = await y.go({ st: "look", reply: "在問廠商了" }); assert.equal(r.how, "done"); assert.match(r.say, /在找了/); assert.ok(!p.view("wishes").d.rows.find((z) => z.id === w.id)?.fresh); p.off();
});

test("收款資料先給他看一次才存；公告會加上去、拿得掉", async () => {
  const p = await open(), x = panel(p, { ask: "pay", at: "bank", more: "測試銀行 000\n帳號 000-0000-0000\n戶名 測試" }); assert.match(x.a.pre, /000-0000-0000/); assert.equal((await x.go()).how, "done"); assert.match(p.view("payset").d.pays[0].text, /000-0000-0000/); assert.equal(p.view("officeAsk", { no: 900, kind: "pay", at: "沒有這種", more: "x" }), null);
  const y = panel(p, p.view("payset").d.news.press); assert.deepEqual(await y.go().then((z) => [z.how, z.at]), ["bad", "news"]); assert.match((await y.go({ news: "長".repeat(301) })).say, /最多 300 個字/); assert.equal((await y.go({ news: "1/4 恢復出貨" })).how, "done"); const top = p.view("payset").d.news.rows[0]; assert.equal(top.t, "1/4 恢復出貨"); assert.equal((await panel(p, top.press).go()).how, "done"); assert.ok(p.view("payset").d.news.rows.every((z) => z.t !== "1/4 恢復出貨")); p.off();
});

test("示範：假裝有客人下單 → 跳一句、按「去看」就打開那一張", async () => {
  const p = await open(), n = book(p).length; await p.act("officeTry"); assert.equal(book(p).length, n + 1); const t = said(p); assert.ok(t.action); await p.act("toastTap", { id: t.tap ?? t.id }); const go = p.told.filter((z) => z.name === "nav").at(-1); assert.equal(go.route ?? go.name2 ?? go.to, "order"); p.off();
});

test("正式版：客人下單、付款 → 老闆按收到 → 客人收到 LINE；慢一步、沒網路都不會做錯；鑰匙不會漏到畫面上", async () => {
  const s = server(), key = await s.key(), conf = { live: HOST, web: HOST }, shop = phone({ kept: { zo_t: await s.token() }, conf: { live: HOST }, net: s.net }); await shop.boot();
  const buy = async () => { await shop.act("cartAdd", { id: PEN, qty: 6 }); return (await shop.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" })).params.id; };
  // 還沒連上：請他去 LINE 拿連結；貼錯的不收
  const p = await open({ conf, net: s.net, kept: {} }); assert.equal(p.view("office").on.state, "key"); assert.match(p.view("officeKey").url, /^https:\/\/line\.me\//); assert.equal(p.view("office").d, null);
  assert.equal((await p.act("officeLink", { text: "" })).ok, false); const wrong = await p.act("officeLink", { text: "你好" }); assert.ok(!wrong.ok && wrong.why); assert.deepEqual(await p.act("officeLink", { text: `點這裡打開 QBI bot：${HOST}/desk/?t=${key} 不要傳給別人` }), { ok: true, why: "" }); assert.ok(p.told.some((t) => t.name === "restart"));
  await p.boot(); await p.act("officeFresh"); assert.equal(p.view("office").on.state, "ok"); assert.equal(p.view("office").on.demo, false); assert.equal(p.view("office").d.rest.demo, null, "正式版沒有示範的按鈕");

  const id = await buy(); assert.ok(id, "客人下好單了"); await shop.act("pay", { id, five: "12345" }); await p.act("officeFresh"); assert.deepEqual([one(p, id).stage, p.view("office").d.hero.n, p.view("tabs").office], ["check", 1, 1]);
  s.sent.length = 0; const x = panel(p, one(p, id).main.press); assert.ok(!/示範/.test(x.a.now.line.text)); const r = await x.go(); assert.equal(r.how, "done"); assert.match(r.say, /通知客人/); assert.equal(s.sent.filter((z) => z.to === ANN).length, 1); assert.equal(JSON.parse(s.m.get("o:" + id)).status, "已付款"); assert.equal(one(p, id).stage, "pool");

  // 他打開面板之後，那張單在別的地方被取消了：伺服器不照舊的做，面板說原因、請他先看一下
  const two = await buy(); await shop.act("pay", { id: two, five: "54321" }); await p.act("officeFresh"); const y = panel(p, one(p, two).main.press); s.m.set("o:" + two, JSON.stringify({ ...JSON.parse(s.m.get("o:" + two)), status: "已取消", v: (JSON.parse(s.m.get("o:" + two)).v || 1) + 1 })); let z = await y.go(); assert.deepEqual([z.how, z.look], ["fail", true]); assert.ok(z.say); assert.equal(JSON.parse(s.m.get("o:" + two)).status, "已取消");
  // 送出去了、回應沒回來：不說做好了，也不讓他照舊再按
  const three = await buy(); await shop.act("pay", { id: three, five: "54321" }); await p.act("officeFresh"); const w = panel(p, one(p, three).main.press); s.how = (path) => (path === "/admin/api/cmd" ? "lost" : ""); z = await w.go(); s.how = () => ""; assert.deepEqual([z.how, z.look], ["fail", true]); assert.match(z.say, /不確定/);
  // 打不開的時候：手上的還看得到，說得出原因
  s.how = () => "dead"; await p.act("officeFresh"); s.how = () => ""; assert.equal(said(p).icon, "alert"); assert.ok(book(p).length >= 2);

  const { walk, bad, said: words } = walker(); await p.act("officeFresh"); walk(p); assert.deepEqual([...bad], []); assert.ok([...words].every((t) => !t.includes(key)), "鑰匙不能出現在任何一頁"); assert.match(await p.act("officeOld", { id: "admin" }), new RegExp(`^${HOST}/admin\\?t=`)); p.off(); shop.off();
});

test("正式版：有差額、寄了才補代碼、補運費沒寫是哪一張 → 每一種都有地方處理", async () => {
  const s = server(), shop = phone({ kept: { zo_t: await s.token() }, conf: { live: HOST }, net: s.net }), t = await s.token(); await shop.boot();
  const call = async (path, body) => JSON.parse((await s.net(body ? "POST" : "GET", HOST + path + (body ? "" : `?t=${t}`), body ? JSON.stringify({ t, ...body }) : undefined, {})).text), form = { name: "收件人", phone: "0900000000", addr: "測試門市", note: "", pay: "轉帳" };
  await call("/daigou/api/products");                       // 第一次打開會先放進內建的商品，再加上測試用的
  s.m.set("dg:idx", JSON.stringify([...JSON.parse(s.m.get("dg:idx")), "TT0001"])); s.m.set("dg:p:TT0001", JSON.stringify({ id: "TT0001", name: "測試公仔", mode: "buy", cur: "JPY", price: 2000, variants: [{ name: "A 款", price: 2000 }], limit: 5 }));
  const proxy = async (pid, more = {}, ref = "") => { const rv = (await call("/daigou/api/products")).products.find((x) => x.id === pid)?.rv, r = await call("/daigou/api/order", { pid, items: [{ v: 0, q: 1 }], agree: true, rv, form: { ...form, ...(ref ? { ref } : {}) }, ...more }); assert.equal(r.ok, true, r.error); return r.id; };
  const p = await open({ conf: { live: HOST, web: HOST }, net: s.net, kept: { zo_admin: await s.key() } }), fresh = () => p.act("officeFresh"), press = async (id, kind, form) => { const r = await panel(p, of(one(p, id), kind)).go(form); assert.equal(r.how, "done", `${kind}：${r.say}`); return r; };

  // 批發：付過錢才改數量 → 有差額要處理；寄的時候沒有代碼 → 之後補，客人才收到
  await shop.act("cartAdd", { id: PEN, qty: 6 }); const a = (await shop.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" })).params.id; await fresh(); await press(a, "paid"); await press(a, "qty", { n: "12" }); assert.ok(one(p, a).diff.text); await press(a, "diff"); assert.equal(one(p, a).diff, null);
  await press(a, "ship", { intl: "0" }); assert.equal(one(p, a).stage, "done"); assert.ok(of(one(p, a), "code"), "寄了沒代碼：還補得上"); assert.deepEqual(await panel(p, of(one(p, a), "code")).go().then((z) => [z.how, z.at]), ["bad", "code"]); s.sent.length = 0; await press(a, "code", { code: "e63000000777" }); assert.match(s.sent.at(-1).text, /E63000000777/);
  // 代購：到貨要收運費，客人付了但是沒寫是補哪一張 → 老闆自己對
  const b = await proxy("TT0001"); await fresh(); await press(b, "paid"); await press(b, "bought"); await press(b, "arrived", { intl: "400", kg: "1" }); const f = await proxy("SHIPPING", { amount: 438 }, "不知道"); await fresh(); await press(f, "paid"); assert.equal(one(p, f).stage, "match");
  const m = panel(p, one(p, f).main.press); assert.deepEqual(m.a.fields[0].list.map((x) => x.id), [b]); assert.equal(m.a.start.pick, b, "金額剛好對得上：先幫他選好"); assert.equal((await m.go({ pick: "" })).how, "say"); assert.equal((await m.go()).how, "done"); assert.deepEqual([one(p, f).stage, one(p, b).stage], ["done", "ship"]); assert.equal(one(p, f).ref.id, b); await press(b, "dgShip", { code: "E63000000888" });
  assert.deepEqual(p.errors(), []); p.off(); shop.off();
});

test("31 種確認面板：每一種在上面都真的開過、按過", () => {
  const all = "paid refund match diff ship intl arrived dgShip code many bought nobuy pack mem qty add memo merge cancel remove ordered invite here cost tier cart carts wish pay news newsOff".split(" ");
  assert.deepEqual(all.filter((k) => !opened.has(k)), []); assert.equal(all.length, 31);
});
