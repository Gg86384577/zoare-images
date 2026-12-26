// App Store 審查的人在手機上走一趟：假的 iPhone 接到真的伺服器程式。伺服器那一半在 app-review.test.mjs。
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";
import { structs, misfit } from "./swift.mjs";
import { server, ANN, CODE, HOST, PEN } from "./server.mjs";

console.log = () => {};
const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), ALL = structs(`${IOS}/Common`, `${IOS}/Shared`, `${IOS}/ZoareGlance`, `${IOS}/Zoare`);
/** 跟 Swift 一樣：大腦說要重新打開就打開；封面、進來之後的每一頁都放得進 Swift 的 struct */
function app(s, kept = {}) {
  const p = phone({ kept, conf: { live: HOST, web: HOST, plans: false }, net: s.net });
  const open = async () => { p.told.length = 0; p.now = await p.boot(); return p.now; };
  const settle = async () => { if (p.told.some((t) => t.name === "restart")) await open(); return p.now; };
  const cover = () => { const v = p.view("cover", { why: p.now.why, say: p.now.say, offline: p.now.offline }); assert.deepEqual(misfit(ALL, "Cover", v), []); return v; };
  const enter = async (code) => { const r = await p.act("codeIn", { code }); await settle(); return r; };
  return { p, kept, open, settle, cover, enter, me: () => String(kept.zo_t || "").split(".")[0] };
}
/** 真的那一區。clrsold（跳樓大拍賣賣了幾個）、specs1（尺寸表）是暫存：誰打開商城都會照真的資料重算一次，不是他寫的 */
const real = (s) => JSON.stringify([...s.m].filter(([k]) => !/^(?:rv:|specs1:|clrsold$)/.test(k)).sort());

test("伺服器沒開的時候，登入頁沒有這一行；開了才有，寫清楚是給誰的；沒有網路的時候不放", async () => {
  const off = app(server()); await off.open(); assert.equal(off.cover().code, null); assert.equal((await off.enter(CODE)).say.length > 5, true); assert.equal(off.me(), ""); off.p.off();
  const s = server({ review: true }), a = app(s); await a.open(); const v = a.cover(); assert.equal(v.code.label, "App Review 登入"); assert.match(v.code.text, /審查人員.*一般客人/); assert.deepEqual(v.ways.map((w) => w.way), ["line", "apple", "google"]);
  a.p.off(); const b = app(s, { ...a.kept, zo_t: await s.token() }); s.how = () => "dead"; await b.open(); assert.ok(b.cover().retry); assert.equal(b.cover().code, null); b.p.off();
  // 後來伺服器關掉了：再打開就沒有
  s.how = () => ""; delete s.env.APP_REVIEW; const c = app(s, a.kept); await c.open(); for (let i = 0; i < 50 && c.cover().code; i++) await new Promise((ok) => setTimeout(ok, 10)); assert.equal(c.cover().code, null); c.p.off();
});

test("代碼不對說為什麼，還在登入頁；對了直接進去：VIP、有寄到的訂單、可以開商城，每一頁都打得開", async () => {
  const s = server({ review: true }), was = real(s), a = app(s), { p } = a; await a.open();
  assert.deepEqual(await a.enter("NOPE"), { say: "代碼不對，再看一次" }); assert.equal(p.now.login, true); assert.equal(a.me(), "");
  assert.equal(await a.enter(" " + CODE.toLowerCase()), null); assert.equal(p.now.login, false); assert.match(a.me(), /^A[0-9a-f]{32}$/); assert.equal(p.now.old, null, "不會問他以前用 LINE 買過嗎");
  assert.equal(p.view("me").user, "審查員"); assert.equal(p.view("tabs").mall, 0, "VIP 有「我的商城」"); assert.deepEqual(p.view("orders").list.map((o) => o.label), ["已寄出"]);
  for (const v of ["home", "browse", "cart", "me", "member", "pools", "help", "wish", "ways", "privacy", "notes", "orders", "theme"]) p.view(v);
  // 叫過貨的可以上架；開店、上架、拿到店面連結
  await p.act("openShop", { name: "審查的店", platforms: ["group"] }); await p.act("listAll"); const list = p.view("mall").shop.list; assert.ok((list.rows || list).length >= 1, "示範訂單的商品可以上架"); await p.act("linkUp"); assert.match(p.view("link").url, /^https:/);
  // 下一張單、取消；重新打開東西都還在
  await p.act("cartAdd", { id: PEN, qty: 12 }); const sent = await p.act("sendOrder", { line: "jp", name: "Reviewer", phone: "0900000000", store: "Test" }); assert.equal(sent.route, "paid");
  a.p.off(); const b = app(s, a.kept); await b.open(); assert.equal(b.p.now.login, false); assert.equal(b.p.view("orders").list.length, 2); assert.equal(b.p.view("mallset").name, "審查的店");
  assert.equal(real(s), was, "真的資料一個字都沒變"); assert.deepEqual(s.sent, [], "沒有傳 LINE"); assert.deepEqual([...p.errors(), ...b.p.errors()], []); b.p.off();
});

test("接別種登入會說不行；登出回到登入頁；刪除帳號真的刪掉，再用代碼進來是新的", async () => {
  const s = server({ review: true }), was = real(s), a = app(s), { p } = a; await a.open(); await a.enter(CODE);
  const t = await p.act("signIn", { way: "line", want: "join" }); assert.deepEqual(await p.act("signBack", { url: await s.away(t.open) }), { join: true }); assert.match((await p.act("joinLook")).stop.text, /審查用的帳號/); assert.match(a.me(), /^A/);
  await p.act("leave"); await a.settle(); assert.equal(p.now.login, true); assert.ok(a.cover().code); await a.enter(CODE); assert.equal(p.view("orders").list.length, 1);
  const look = await p.act("gone"); assert.equal(look.yes, "刪除帳號", look.text); await p.act("gone", { sure: true }); await a.settle(); assert.equal(p.now.login, true); assert.equal(a.me(), "");
  await new Promise((ok) => setTimeout(ok, 5)); await a.enter(CODE); assert.equal(p.now.login, false); assert.equal(p.view("orders").list.length, 1);
  assert.equal(real(s).includes(ANN), was.includes(ANN)); assert.deepEqual(p.errors(), []); p.off();
});
