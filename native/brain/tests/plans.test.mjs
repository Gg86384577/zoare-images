// iPhone 版先不賣會員方案、素材包（app/js/data/sells.js、native/ios 的 ZO_PLANS）：
// 把每一頁、每一種身分都走一遍，不能有哪一頁還在寫月費、叫人升級、放買方案的按鈕；是會員的照樣用自己的價格、券、商城。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";
import { ANN, BEA, HOST, PEN, server } from "./server.mjs";
import { walkMall, walkShop } from "./shopwalk.mjs";
import { holdPush } from "../../../app-inbox.js";

const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), DAY = 864e5;
/** 在賣會員的話：月費、方案、叫人加入／升級／續、「VIP 才有」這種 */
const PITCH = /月費|方案|素材包|續約|續 ?VIP|升級|(加入|成為|恢復|買)[^，。！？!?\n]{0,8}(會員|VIP)|看 ?VIP|每月送|VIP ?(才|免費|NT\$)|是 VIP 才|[\d,]+ ?[／/]\s*月/;
/** 一頁裡的每一句字。示範版才有的「切換身分」不算，真的客人看不到 */
const words = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => (k === "demo" ? [] : words(x))) : []);
const saved = (kept) => { const k = Object.keys(kept).find((x) => /\/session\/v\d+/.test(x)); return { k, s: k ? JSON.parse(kept[k]) : null }; };
/** 現在是什麼會員；到期的說 past */
const tierOf = (kept) => { const u = saved(kept).s?.user; return !u ? "none" : u.tier !== "none" && u.until < Date.now() ? "past" : u.tier; };

/** 一支不賣方案的手機。看過的每一頁都記下字，找到在賣的就記在 bad：「身分・頁：那一句」。不是 VIP 的人連「VIP」三個字都不該看到。net：接上假的伺服器 */
function shy(kept = {}, net = null) {
  const p = phone({ kept, conf: { live: net && HOST, web: net && HOST, plans: false }, net }), bad = new Set(), act = p.act, said = new Set();
  const look = (from, v) => { const at = tierOf(kept); for (const w of words(v)) { said.add(w); if (PITCH.test(w) || (/VIP/.test(w) && !["vip", "past"].includes(at))) bad.add(`${at}・${from}：${w.slice(0, 90)}`); } return v; };
  p.act = async (name, args) => { try { const r = await act(name, args); return name === "tier" ? r : look(`做 ${name}`, r); } catch (e) { look(`做 ${name}`, e.message); throw e; } };
  return { p, bad, said, kept, see: (name, args = {}) => look(name, p.view(name, args)) };
}
const enter = async (p) => { await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot(); };
/** 會員昨天到期了：改手機裡存的那一份，重新打開 */
function expire(kept) { const { k, s } = saved(kept); s.user.until = Date.now() - DAY; kept[k] = JSON.stringify(s); return shy(kept); }

test("逛、買、訂單、會員、通知：三種身分走一輪，沒有一句在賣會員", async () => {
  const { p, bad, see } = shy();
  await enter(p); await walkShop(p, see, { plans: false }); p.off();
  assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
});
test("我的商城：每一頁走一輪，沒有一句在賣會員", async () => {
  const { p, bad, see } = shy();
  await enter(p); await walkMall(p, see); p.off();
  assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
});
test("VIP 到期了：開過店的看到「先休息」、沒開過的就沒有那個分頁，都不叫他續", async () => {
  for (const shop of [true, false]) {
    const a = shy();
    await enter(a.p); await a.p.act("tier", { id: "vip" });
    if (shop) { await a.p.act("openShop", { name: "小安選物", platforms: ["line"] }); await a.p.act("listAll"); }
    a.p.off();
    const { p, bad, see } = expire(a.kept);
    await p.boot(); await walkShopLite(p, see);
    const gate = see("mall").gate, me = see("me"), pass = see("member").mine;
    assert.equal(p.view("tabs").mall, shop ? 0 : -1);
    assert.deepEqual([gate.go, gate.part], [null, shop ? "休息的時候" : ""]); if (shop) assert.match(gate.text, /已經下的單都還在/);
    assert.deepEqual([me.pass.name, me.pass.none, me.pass.go], ["非會員", null, "看明細"]); assert.equal(me.rows.find((r) => r.id === "member").text, "已到期");
    assert.match(pass.lead, /到期了/); assert.equal(pass.pass.go, null); assert.deepEqual(pass.rows[0], ["最少買", "整張訂單滿 NT$3,000"]);
    const sell = see("product", { id: p.view("orders").list.map((o) => p.view("order", { id: o.id }).lines[0].id).find((id) => id?.startsWith("p")) }).sell;
    if (shop) assert.deepEqual([sell.text, sell.label], ["VIP 到期了，你的商城先休息。", null]); else assert.equal(sell, null);
    p.off(); assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
  }
});
/** 走一小圈：跟會員有關的那幾頁 */
async function walkShopLite(p, see) {
  await p.act("cartAdd", { id: "p031", qty: 6 });
  for (const line of ["jp", "women", "daigou"]) { await p.act("line", { line }); see("home"); see("browse"); see("cart", { line }); see("checkout", { line }); }
  for (const id of ["p031", "p046", "p079"]) see("product", { id }); for (const id of ["w03", "w12"]) see("wproduct", { id });
  for (const n of ["help", "notes", "ways", "privacy", "lock", "library"]) see(n);
}
test("是會員的照樣用自己的：VIP 價、不用湊件數、券和購物金、可以開商城；一般會員照 21 件算", async () => {
  const { p, bad, see } = shy(), was = phone();
  await enter(p); await enter(was);
  for (const id of ["none", "gen", "vip"]) {
    await p.act("tier", { id }); await was.act("tier", { id });
    for (const x of ["p031", "p046", "p079"]) assert.deepEqual([see("product", { id: x }).price, see("product", { id: x }).lots?.map((l) => l.n)], [was.view("product", { id: x }).price, was.view("product", { id: x }).lots?.map((l) => l.n)], `${id} ${x}`);
    assert.equal(p.view("tabs").mall, id === "vip" ? 0 : -1); assert.equal(was.view("tabs").mall, 0, "賣方案的那一版，分頁一直都在");
    const me = see("me"), mine = see("member").mine;
    assert.deepEqual([!!me.pass, me.rows.some((r) => r.id === "member"), !!mine.pass], id === "none" ? [false, false, false] : [true, true, true]);
    if (id !== "none") assert.deepEqual([me.pass.dom, me.pass.intl, me.pass.money], [was.view("me").pass.dom, was.view("me").pass.intl, was.view("me").pass.money]);
    assert.deepEqual(mine.rows[0][1], { none: "整張訂單滿 NT$3,000", gen: "混搭滿 21 件", vip: "1 件就可以" }[id]);
    assert.deepEqual(p.view("cart", { line: "jp" }).rules?.tiers ?? [], []);
  }
  await p.act("cartAdd", { id: "p031", qty: 6 }); await was.act("cartAdd", { id: "p031", qty: 6 });
  const [a, b] = [see("cart", { line: "jp" }), was.view("cart", { line: "jp" })]; assert.deepEqual([a.total, a.ok, a.hero.free], [b.total, true, true]);
  assert.deepEqual([a.rules.tiers.map((t) => [t.name, t.fee]), a.rules.go, a.up], [[["VIP", ""]], null, null], "只寫自己的那一種");
  assert.ok((await p.act("openShop", { name: "小安選物", platforms: ["line"] })).name ?? true); assert.ok(p.view("mall").shop);
  p.off(); was.off(); assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
});
test("從網頁搬過來的購物車裡有方案：當作沒有，不先升級、不會跟著下單；買不了方案", async () => {
  const kept = {}, web = phone({ kept });
  await enter(web); await web.act("tier", { id: "none" }); await web.act("cartAdd", { id: "p031", qty: 48 }); await web.act("takePlans", { tier: "vip", pack: "" }); const n = web.view("tabs").cart; web.off();
  const { p, bad, see } = shy(kept); await p.boot();
  const cart = see("cart", { line: "jp" }), one = see("product", { id: "p031" });
  assert.equal(p.view("tabs").cart, n - 1); assert.ok(cart.groups.every((g) => g.lines.every((l) => !l.plan))); assert.equal(one.planned, null); assert.equal(cart.hero.free, false);
  await assert.rejects(p.act("takePlans", { tier: "gen", pack: "" })); await assert.rejects(p.act("takePlans", { tier: "", pack: "pack-week" }));
  const r = await p.act("sendOrder", { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" }), order = see("order", { id: r.params?.id ?? r.id });
  assert.ok(order.lines.length && order.lines.every((l) => l.route)); assert.equal(see("me").pass, null, "沒有因此變成會員");
  p.off(); assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
});
test("接上真的伺服器：在網頁只買方案的單不列出來、打不開；混著商品的照常；公告、擋單的原因把叫人買的那句拿掉", async () => {
  const s = server(), web = phone({ kept: { zo_t: await s.token(BEA) }, conf: { live: HOST, web: HOST }, net: s.net }), form = { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" };
  s.m.set("news", JSON.stringify([{ d: "12/20", t: "一般會員 NT$100／月，加入會員就沒有金額門檻" }, { d: "12/21", t: "新年期間照常出貨" }]));
  await web.boot({}); await web.act("takePlans", { tier: "gen", pack: "" }); const only = (await web.act("sendOrder", form)).params.id;
  await web.act("cartAdd", { id: PEN, qty: 24 }); await web.act("takePlans", { tier: "vip", pack: "" }); const both = (await web.act("sendOrder", form)).params.id; web.off();
  s.m.set("tier:" + BEA, "member"); s.m.set("tx:" + BEA, String(Date.now() + 20 * DAY));
  const { p, bad, see } = shy({ zo_t: await s.token(BEA) }, s.net); await p.boot({});
  assert.deepEqual(see("orders").list.map((o) => o.id), [both]); assert.equal(see("me").stats.at(-1).n, 1);
  for (const v of ["order", "paid", "fee"]) assert.match(see(v, { id: only }).gone, /找|訂單/, v); assert.equal(p.view("order", { id: both }).gone, null);
  assert.deepEqual(see("home").news.map((n) => n.t), ["新年期間照常出貨"]);
  // 伺服器那邊是一般會員、手機還以為是 VIP：伺服器擋下來，原因只講差幾件
  s.m.set("tier:" + ANN, "vip"); const q = shy({ zo_t: await s.token(ANN) }, s.net); await q.p.boot({}); await q.p.act("cartAdd", { id: PEN, qty: 6 });
  s.m.set("tier:" + ANN, "member"); await assert.rejects(q.p.act("sendOrder", form), (e) => { assert.match(e.message, /要 21 件以上/); assert.doesNotMatch(e.message, /VIP|加入/); return true; });
  s.m.delete("tier:" + ANN); s.m.delete("tx:" + ANN); await assert.rejects(q.p.act("sendOrder", form), (e) => { assert.match(e.message, /NT\$3,000/); assert.doesNotMatch(e.message, /VIP|加入|／月/); return true; });
  p.off(); q.p.off(); assert.deepEqual([...bad].filter((x) => !x.includes("・order：")), []); assert.deepEqual([...q.bad], []);
});
test("通知（不是用 LINE 登入的客人在 app 裡看）：會員快到期、到期了只說哪一天，不叫他續；點下去看自己的會員", async () => {
  const s = server(), who = "G" + "c".repeat(32), push = (text) => holdPush(s.env, "/v2/bot/message/push", { to: who, messages: [{ type: "text", text }] });
  s.m.set("wn:" + who, "小葵"); s.m.set("tier:" + who, "vip"); s.m.set("tx:" + who, String(Date.now() + 2 * DAY));
  await push("您好～提醒您，您的 VIP 會員 將在 12/28 到期☺️\n想繼續享有會員價和每月運費券的話，點下面直接續約，會從到期日往後延長，不會浪費天數喔～");
  await push("您好～您的會員資格已在 12/28 到期，謝謝您這段時間的支持🙏\n隨時想恢復會員價，傳「會員方案」就能直接續約喔～");
  await push("您的訂單 ZO261226ABCD 已收到付款\n湊滿就會叫貨");
  const { p, bad, see } = shy({ zo_t: await s.token(who) }, s.net); await p.boot({});
  const list = see("notes").list, text = list.map((n) => [n.title, ...n.parts.map((x) => x.text)].join("\n")), end = list.filter((n) => /到期/.test(n.title + n.parts.map((x) => x.text).join("")));
  assert.equal(list.length, 3); assert.equal(end.length, 2, text.join("｜")); assert.ok(text.some((t) => /12\/28/.test(t))); assert.ok(text.some((t) => /湊滿就會叫貨/.test(t)), "別的通知一個字都不動");
  assert.deepEqual(end.map((n) => [n.go.name, n.go.say]), [["member", "看我的會員"], ["member", "看我的會員"]]);
  p.off(); assert.deepEqual([...bad], []); assert.deepEqual(p.errors(), []);
});
test("Swift 自己寫的字也沒有在賣：全部由大腦給，只有賣方案的那一頁（MemberView）例外；上架的專案設定是不賣", () => {
  const files = (dir) => readdirSync(dir).flatMap((f) => { const x = join(dir, f); return statSync(x).isDirectory() ? files(x) : x.endsWith(".swift") ? [x] : []; }), bad = [];
  for (const f of ["Zoare", "ZoareWidgets", "ZoareGlance", "Shared", "Common"].flatMap((d) => files(join(IOS, d)))) if (!f.endsWith("MemberView.swift")) {
    for (const line of readFileSync(f, "utf8").replace(/\/\/.*$/gm, "").split("\n")) for (const [, w] of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) if (PITCH.test(w)) bad.push(`${f.split("/").at(-1)}：${w}`);
  }
  assert.deepEqual(bad, []);
  const project = readFileSync(join(IOS, "Zoare.xcodeproj/project.pbxproj"), "utf8"), mall = project.split("PRODUCT_BUNDLE_IDENTIFIER = tw.zoare.mall;").slice(1).map((x) => x.slice(0, x.indexOf("};")));
  assert.equal(mall.length, 2); for (const x of mall) assert.match(x, /ZO_PLANS = NO;/);
  assert.match(readFileSync(join(IOS, "Config/Zoare-Info.plist"), "utf8"), /<key>ZOPlans<\/key>\s*<string>\$\(ZO_PLANS\)<\/string>/);
  assert.match(readFileSync(join(IOS, "Zoare/ZoareApp.swift"), "utf8"), /"ZOPlans"\) as\? String == "YES"/);
});
test("這支檢查真的抓得到：同一輪用「賣方案」的那一版走，會找到一大堆", async () => {
  const p = phone(), found = new Set();
  await enter(p); await walkShop(p, (name, args = {}) => { const v = p.view(name, args); for (const w of words(v)) if (PITCH.test(w)) found.add(name); return v; }); p.off();
  for (const n of ["home", "product", "wproduct", "cart", "checkout", "me", "member", "help"]) assert.ok(found.has(n), n);
});
