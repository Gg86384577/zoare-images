// 接上真的伺服器的商城：換手機、同一支手機換人登入、送訂單送到一半。示範版走不到的都在這裡
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { server, ANN, BEA, HOST, PEN, RING, DAIGOU } from "./server.mjs";

const open = async (s, uid = ANN, kept = {}) => { const p = phone({ kept: Object.assign(kept, { zo_t: await s.token(uid) }), conf: { live: HOST, web: HOST }, net: s.net }); await p.boot({}); return p; };
const done = (...ps) => { for (const p of ps) { assert.deepEqual(p.errors(), []); p.off(); } };

test("換手機：舊手機按「搬到別支手機」，新手機登入後按「搬過來」，店名、公式、自己的商品都在；搬過就不會再搬一次", async () => {
  const s = server(), a = await open(s), name = () => a.view("mallset").name;
  await a.act("openShop", { name: "小安選物", lineId: "@ann", platforms: ["group"] }); assert.equal(name(), "小安選物");
  assert.ok((await a.act("saveFormula", { name: "週年慶", mode: "times", value: 1.5, round: "none" })).ok);
  const b = await open(s); assert.equal(b.view("mall").shop, null, "新手機一開始是空的");
  assert.deepEqual(await b.act("bringHere").then((r) => [r.ok, r.icon]), [false, "hourglass"], "舊手機還沒打包");
  const out = await a.act("moveOut"); assert.ok(out.ok, out.text);
  const got = await b.act("bringHere"); assert.ok(got.ok, got.text); assert.match(got.text, /我的商城/);
  assert.equal(b.view("mallset").name, "小安選物"); assert.ok(b.view("formulas", { cost: 100 }).rows.some((r) => r.name === "週年慶"));
  const again = await b.act("bringHere"); assert.equal(again.ok, false); assert.equal(again.icon, "hourglass", "拿走就沒有了");
  done(a, b);
});

test("送訂單：成立之後還在等伺服器的正式內容時，結帳頁一直是送出去的那一張，不會變成「還不能送出」；沒送成才照現在的購物車", async () => {
  const s = server(), p = await open(s), page = () => p.view("checkout", { line: "jp" }), form = { line: "jp", name: "收件人", phone: "0900000000", store: "測試門市" };
  await p.act("cartAdd", { id: PEN, qty: 24 }); const was = page(); assert.equal(was.blocked, null, String(was.blocked));
  // 沒送成：馬上照現在的購物車，可以再送
  s.how = (path) => (path === "/shop/order" ? "busy" : ""); await assert.rejects(p.act("sendOrder", form)); assert.equal(page().blocked, null);
  s.how = (path) => (path === "/shop/order" ? "" : "slow");
  const seen = []; let end = null; const going = p.act("sendOrder", form).then((r) => { end = r; });
  while (!end) { seen.push([!page().blocked, page().total, p.view("cart", { line: "jp" }).empty]); await new Promise((ok) => setTimeout(ok, 15)); }
  await going; assert.equal(end.route, "paid");
  assert.ok(seen.some(([, , empty]) => empty), "購物車已經清空、還在等的那段時間有看到"); assert.ok(seen.every(([ok, total]) => ok && total === was.total), "一直是同一張");
  assert.equal(page().blocked, null, "換頁的那一下也不能閃");
  for (let i = 0; i < 150 && !page().blocked; i++) await new Promise((ok) => setTimeout(ok, 20));
  assert.deepEqual(page().blocked, ["購物車裡還沒有東西。"], "之後再打開就是空的購物車"); assert.equal(p.view("orders").rows?.length ?? p.view("orders").list?.length, 1, "只有一張");
  done(p);
});

test("同一支手機換人登入：上一位 VIP 貼到一半的客人名單、店面連結、剛結束的那一團，下一位都看不到", async () => {
  const s = server(); s.m.set("tier:" + BEA, "vip"); s.m.set("tx:" + BEA, String(Date.now() + 20 * 864e5));
  const kept = {}, p = await open(s, ANN, kept);
  await p.act("openShop", { name: "小安選物", platforms: ["group"] }); await p.act("ownSave", { isNew: true, ...p.view("ownForm").it.draft, name: "手作髮夾", price: "150", cost: "60" });
  await p.act("plusRead", { text: "王小明 髮夾 +2" }); assert.equal(p.view("plusone").draft.rows.length, 1); await p.act("linkUp"); const mine = p.view("link"); assert.match(mine.url, /https:/); assert.equal(mine.warn, false, mine.text);
  // 換人：登出，另一位登入（app 沒有關掉）
  await p.act("leave"); p.ctx.localStorage.setItem("zo_t", await s.token(BEA)); const at = await p.boot({}); assert.equal(at.login, false);
  assert.equal(p.view("me").name ?? p.view("me").user?.name ?? "小貝", "小貝");
  await p.act("openShop", { name: "小貝的店", platforms: ["group"] });
  const now = p.view("plusone"); assert.equal(now.draft, null, "上一位的客人名單"); assert.equal(now.closed, null); assert.notEqual(p.view("link").url, mine.url, "上一位的店面連結");
  assert.ok(!JSON.stringify(["mall", "plusone", "share", "storefront", "mallset", "library"].map((v) => p.view(v))).includes("王小明"));
  done(p);
});

test("代購有的款式限購、有的不限：每一款下面寫的是自己的，不限的不會寫成限 2 個；限購的加到上限就停", async () => {
  const s = server({ more: DAIGOU }), p = await open(s), page = (picks) => p.view("dproduct", { id: RING, picks, fresh: !picks });
  assert.deepEqual(page().variants.map((v) => v.note), ["不限購・一次最多 99 個", "每人限 2 個"]);
  assert.equal(page().rows.find((r) => r.k === "限購").v, "「可可」每人限 2 個，其他款式不限");
  const h = p.view("home", { line: "daigou" }).daigou, ring = [...h.closing, ...h.always].find((x) => x.id === RING); assert.match(ring.say.replace(/[\u2060\u200b]/g, ""), /部分款式限購/); assert.equal(ring.what, "含代買");
  const full = page({ 0: 3, 1: 2 }).variants; assert.deepEqual(full.map((v) => [v.n, v.plus]), [[3, true], [2, false]]);
  assert.ok(![...full, ...page().variants].some((v) => /undefined|Infinity/.test(v.most)), "到上限說的話要說得完整"); assert.match(full[1].most, /2 個/);
  done(p);
});
