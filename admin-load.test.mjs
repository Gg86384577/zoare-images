// 商家後台打得開：資料再多也不超過 Cloudflare 一次 1,000 次的上限；哪裡壞掉就只少那裡，畫面一定有原因和重試
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleAdmin, buildData, adminErr } from "./admin.js";
import { getMany, readMany } from "./kv-read.js";
import { sign } from "./shop.js";
console.log = console.error;      // 被測程式印的記錄改走 stderr：node 22 的測試工具用 stdout 傳結果，混在一起偶爾會把整個檔誤判成失敗

const U = (n) => "U" + n.toString(16).padStart(32, "0"), OWNER = U(1);
// 假的 KV：跟真的一樣，一次請求超過 limit 次就出錯；一批最多 100 個、整批算 1 次
function fakeKV(data, { limit = 1000, fail = () => false } = {}) {
  const kv = { ops: 0, data: new Map(Object.entries(data)) };
  const hit = (key) => { if (++kv.ops > limit) throw new Error("Too many API requests by single Worker invocation."); const m = fail(key); if (m) throw new Error(m); };
  kv.get = async (k) => {
    if (Array.isArray(k)) { if (k.length > 100) throw new Error("KV GET_BULK failed: 400 maximum of 100 keys"); hit(k.join(",")); return new Map(k.map((x) => [x, kv.data.get(x) ?? null])); }
    hit(k); return kv.data.get(k) ?? null;
  };
  kv.put = async (k, v) => { hit(k); kv.data.set(k, String(v)); };
  kv.delete = async (k) => { hit(k); kv.data.delete(k); };
  kv.list = async ({ prefix }) => { hit("list:" + prefix); return { keys: [...kv.data.keys()].filter((k) => k.startsWith(prefix)).slice(0, 1000).map((name) => ({ name })), list_complete: true }; };
  return kv;
}
function shop({ orders = 3, friends = 3, carts = 1 } = {}) {
  const d = { owner: OWNER, bank: "測試銀行", news: "[]" }, ids = [], cu = [];
  for (let i = 0; i < orders; i++) { const id = "ZO2612" + String(i).padStart(6, "0"); ids.push(id); d["o:" + id] = JSON.stringify({ id, uid: U(100 + i), lineName: "客人" + i, tier: "none", status: ["待付款", "已付款", "已出貨"][i % 3], at: "2026-12-01 10:00", paidAt: "2026-12-01 11:00", lines: [{ k: "a|" + i, n: "商品" + i, b: "Ensky 測試", q: 3, price: 100, cost: 70, sub: 300 }], total: 300, qty: 3, form: { name: "測試", phone: "0900000000", ship: "7-11 賣貨便", addr: "測試門市", pay: "轉帳" }, notes: [] }); }
  for (let i = 0; i < friends; i++) { d["n:好友" + i] = U(9000 + i); if (i % 4 === 0) { d["tier:" + U(9000 + i)] = "vip"; d["tx:" + U(9000 + i)] = String(Date.now() + 864e5); } }
  for (let i = 0; i < carts; i++) { cu.push(U(9000 + i)); d["ct:" + U(9000 + i)] = JSON.stringify({ uid: U(9000 + i), name: "好友" + i, tier: "none", lines: [{ k: "a", n: "測試", q: 3, price: 100 }], total: 300, qty: 3, at: 1 }); }
  d.orders = JSON.stringify(ids); d.carts = JSON.stringify(cu); return d;
}
const envOf = (data, opt) => ({ SESSIONS: fakeKV(data, opt), LINE_CHANNEL_SECRET: "test" });
async function open(env, path = "/admin/api/data", init = {}, deps = {}) {
  const t = OWNER + "." + (await sign(env, "admin:" + OWNER));
  const r = await handleAdmin(new Request("https://x" + path, { ...init, headers: { "x-admin": t } }), env, {}, deps);
  return { status: r.status, j: await r.json() };
}

test("200 張訂單、300 位好友：打開一次後台遠低於 1,000 次上限", async () => {
  const env = envOf(shop({ orders: 200, friends: 320, carts: 120 })), { status, j } = await open(env);
  assert.equal(status, 200); assert.equal(j.ok, true); assert.equal(j.orders.length, 200); assert.equal(j.carts.length, 120);
  assert.equal(j.warn, undefined); assert.equal(j.members.active.vip, 75, "會員等級要讀得到（前 300 位好友裡每 4 位 1 位）");
  assert.ok(env.SESSIONS.ops < 60, `用了 ${env.SESSIONS.ops} 次`);
});

test("最近 200 張以外、還沒完成的：批發、代購都看得到；寄完的舊單才不列", async () => {
  const d = shop({ orders: 230 }), dg = [];      // 批發的索引（shop.js 的 addToIndex）後面只會接還沒完成的，讀的時候整份都要
  for (let i = 0; i < 230; i++) { const id = "ZD2612" + String(i).padStart(6, "0"); dg.push(id); d["o:" + id] = JSON.stringify({ id, plat: "daigou", uid: U(5000 + i), lineName: "代購客人" + i, mode: "buy", status: i === 210 ? "已採購" : "已出貨", at: "2026-12-01 10:00", total: 100, qty: 1, form: {}, lines: [{ n: "x", q: 1, price: 100, sub: 100 }] }); }
  d["dg:orders"] = JSON.stringify(dg); const { j } = await open(envOf(d)), of = (p) => j.orders.filter((o) => o.id.startsWith(p));
  assert.equal(of("ZO").length, 230); assert.equal(of("ZD").length, 201); assert.ok(of("ZD").some((o) => o.id === dg[210]));
});

test("後台不讀整份型錄；舊訂單沒存的照片另外補", async () => {
  let loads = 0; const deps = { loadCatalog: async () => { loads++; return [{ b: "a", jan: "", code: "0", n: "x", img: "https://img/0.jpg" }]; } };
  const env = envOf(shop()), { j } = await open(env, "/admin/api/data", {}, deps);
  assert.equal(loads, 0); const l = j.orders.find((o) => o.id.endsWith("0")).lines[0]; assert.deepEqual([l.img, l.ik], ["", ["a|0", ""]]);
  const r = await open(env, "/admin/api/imgs", { method: "POST", body: JSON.stringify({ keys: [l.ik, ["沒有這個", ""]] }) }, deps);
  assert.deepEqual(r.j, { ok: true, imgs: ["https://img/0.jpg", ""] });
});

test("壞掉或缺欄位的訂單，不會讓其他訂單跟著看不到", async () => {
  const d = shop({ orders: 4 }); const ids = JSON.parse(d.orders);
  d["o:" + ids[0]] = "{這不是資料"; d["o:" + ids[1]] = JSON.stringify({ id: ids[1], uid: U(5), lineName: "缺欄位", status: "已付款" });
  const { j } = await open(envOf(d)); assert.equal(j.ok, true); assert.deepEqual(j.orders.map((o) => o.id).sort(), ids.slice(1)); assert.equal(j.orders.find((o) => o.id === ids[1]).pay, "轉帳");
});

test("某一區讀不到：其他照常，並寫明少了哪一區；設定讀不到不給空白", async () => {
  const { j } = await open(envOf(shop(), { fail: (k) => (k === "carts" ? "KV GET failed: 500" : /linepay/.test(k) ? "KV GET failed: 500" : "") }));
  assert.equal(j.ok, true); assert.equal(j.orders.length, 3); assert.deepEqual(j.carts, []); assert.equal(j.settings, null);
  assert.match(j.warn.join(), /購物車/); assert.match(j.warn.join(), /設定/);
});

test("代購的訂單、商品讀不到：要寫出來，不能當成「沒有代購」", async () => {
  for (const [key, name] of [["dg:orders", "代購訂單"], ["dg:idx", "代購商品"]]) {
    const { j } = await open(envOf(shop(), { fail: (k) => (k === key ? "KV get() limit exceeded for the day." : "") }));
    assert.equal(j.ok, true); assert.equal(j.orders.length, 3); assert.equal(j.warn.length, 1); assert.match(j.warn[0], new RegExp(`^${name}（.*用量用完`));
  }
});

test("整個讀不到：回一句看得懂的原因，不是丟錯", async () => {
  const quota = await open(envOf(shop(), { fail: (k) => (k === "orders" ? "KV get() limit exceeded for the day." : "") }));
  assert.equal(quota.status, 500); assert.equal(quota.j.ok, false); assert.match(quota.j.error, /早上 8 點/); assert.match(quota.j.detail, /limit exceeded/);
  assert.match(adminErr(new Error("Too many API requests by single Worker invocation.")), /一次讀不完/); assert.equal(adminErr(new Error("x")), "系統暫時出錯");
  const env = envOf(shop()), no = await handleAdmin(new Request("https://x/admin/api/data?t=a.b"), env, {}, {}); assert.equal(no.status, 401); assert.equal((await no.json()).link, true);
});

test("一批一批讀：超過 100 筆會分批；環境不支援整批讀就一筆一筆讀", async () => {
  const data = Object.fromEntries(Array.from({ length: 250 }, (_, i) => ["k" + i, JSON.stringify({ i })])), keys = Object.keys(data);
  const kv = fakeKV(data), got = await getMany({ SESSIONS: kv }, [...keys, "沒有", "k0"]); assert.equal(got.size, 251); assert.equal(got.get("沒有"), null); assert.equal(kv.ops, 3);
  const old = { get: async (k) => data[k] ?? null }; assert.deepEqual((await readMany({ SESSIONS: old }, keys)).map((x) => x.i), keys.map((_, i) => i));
  const down = { get: async (k) => { if (Array.isArray(k)) throw new Error("KV GET_BULK failed: 413"); return data[k] ?? null; } }; assert.equal((await readMany({ SESSIONS: down }, keys)).length, 250);
});

test("好友名單會重複利用，但剛加入的新好友馬上看得到", async () => {
  const env = envOf(shop({ friends: 50 })), a = await buildData(env), n = env.SESSIONS.ops; env.SESSIONS.data.set("n:新朋友", U(7777));
  const b = await buildData(env); assert.equal(b.customers.length, a.customers.length + 1); assert.ok(b.customers.some((c) => c.name === "新朋友")); assert.ok(env.SESSIONS.ops - n <= n);
});

// ---- 網頁 ----
function page(fetch) {
  const src = fs.readFileSync("./admin.js", "utf8"), a = src.indexOf("<script>", src.indexOf("const PAGE")), js = src.slice(a + 8, src.indexOf("</script>", a));
  const toasts = [], mk = () => ({ innerHTML: "", hidden: false, value: "", dataset: {}, classList: { toggle() {} }, insertAdjacentHTML(_, h) { this.innerHTML = h + this.innerHTML; }, appendChild(d) { toasts.push(d.textContent); }, remove() {} }), els = {}, get = (s) => (els[s] = els[s] || mk());
  const box = { document: { querySelector: get, querySelectorAll: () => [], getElementById: get, createElement: mk, body: get("body") }, location: { search: "?t=x" }, fetch, setTimeout: () => 0, clearTimeout() {}, scrollTo() {}, confirm: () => true, alert: (t) => toasts.push(t), URLSearchParams, AbortController, console };
  get("#m").innerHTML = "載入中…"; box.window = box; vm.createContext(box); vm.runInContext(js + "\n;globalThis.__run=(t)=>cmd(t);globalThis.__D=()=>D;", box);
  return { get, toasts, box, settle: () => new Promise((r) => setTimeout(r, 20)) };
}
const reply = (status, body) => async () => ({ status, text: async () => body });
test("網頁：不管怎麼壞，都不會停在「載入中…」", async () => {
  for (const [f, want] of [[reply(503, "<html>error code: 1102</html>"), /處理不完[\s\S]*HTTP 503／1102/], [reply(500, "<html>oops</html>"), /沒有正常回應/], [async () => { throw new TypeError("Load failed"); }, /連不上網路/], [async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); }, /等太久沒有回應/], [reply(500, JSON.stringify({ ok: false, error: "今天的資料庫用量用完了", detail: "limit" })), /用量用完了/]]) {
    const p = page(f); await p.settle(); const h = p.get("#m").innerHTML; assert.doesNotMatch(h, /載入中/); assert.match(h, want); assert.match(h, /再試一次/); assert.equal(typeof p.get("#again").onclick, "function"); assert.equal(p.get("#rf").disabled, false);
  }
  const p = page(reply(401, JSON.stringify({ ok: false, link: true, error: "沒有權限，請在 LINE 傳「後台」重新取得連結" }))); await p.settle(); assert.match(p.get("#m").innerHTML, /重新取得連結/); assert.doesNotMatch(p.get("#m").innerHTML, /再試一次/);
});
test("網頁：指令沒有收到結果時，不會說「完成」，已經打開的畫面也不會不見", async () => {
  const env = envOf(shop()), data = JSON.stringify((await open(env)).j); let dead = false;
  const p = page(async () => { if (dead) throw new TypeError("Load failed"); return { status: 200, text: async () => data }; }); await p.settle(); const seen = p.get("#m").innerHTML; assert.match(seen, /今日銷售額/);
  dead = true; await p.box.__run("ZO2612000000 已付款"); assert.ok(p.toasts.some((t) => /沒有收到結果/.test(t))); assert.ok(!p.toasts.includes("完成")); assert.ok(p.toasts.some((t) => /沒有更新成功/.test(t))); assert.equal(p.get("#m").innerHTML, seen); assert.ok(p.box.__D());
});
