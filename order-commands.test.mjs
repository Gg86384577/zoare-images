// 老闆的訂單指令：女裝訂單（ZW）和批發訂單（ZO）都要能處理；代購的後五碼不能蓋掉批發訂單
import test from "node:test";
import assert from "node:assert/strict";
import { shopOwnerCommand, handlePayment, verifyPaymentImage, memExpiry, memberInfo, sign, verOf } from "./shop.js";
import { buildData, handleAdmin } from "./admin.js";
import { handleDaigou } from "./daigou.js";

const UID = "U" + "a".repeat(32), sent = [];
const deps = { lineApi: async (env, path, body) => { sent.push(body.messages[0].text); return { ok: true }; }, loadCatalog: async () => [] };
const envOf = (d) => { const m = new Map(Object.entries(d)); return { m, SESSIONS: { get: async (k, t) => { const v = m.get(k) ?? null; return t === "json" && v ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) } }; };
const order = (id, over = {}) => ({ id, uid: UID, lineName: "小明", tier: "none", plat: id.startsWith("ZW") ? "women" : "jp", status: "待付款", at: "2026-12-20 10:00", lines: id.startsWith("ZW") ? [{ k: "韓系女裝 上衣|A-白", n: "上衣 白", b: "韓系女裝 上衣", q: 2, price: 390, cost: 200, sub: 780 }] : [{ k: "Ensky|1", n: "吊飾", b: "Ensky 測試", q: 3, price: 100, cost: 70, sub: 300, box: 3, moq: 3 }], total: id.startsWith("ZW") ? 780 : 300, qty: 3, form: { name: "測試", phone: "0900000000", ship: "7-11 賣貨便", addr: "測試門市", pay: "轉帳" }, notes: ["原本的提醒"], ...over });
const shop = (...os) => envOf({ orders: JSON.stringify(os.map((o) => o.id)), ["ou:" + UID]: JSON.stringify(os.map((o) => o.id)), ...Object.fromEntries(os.map((o) => ["o:" + o.id, JSON.stringify(o)])) });
const read = (env, id) => JSON.parse(env.m.get("o:" + id) || "null");

for (const id of ["ZO261220AB12", "ZW261220CD34"]) {
  test(id.slice(0, 2) + " 訂單：確認付款、備註、改數量、出貨、取消、刪除都有作用", async () => {
    let env = shop(order(id)); const run = (t) => shopOwnerCommand(env, t, deps);
    assert.match(String(await run(id + " 已付款")), /已改成「已付款」/); assert.equal(read(env, id).status, "已付款");
    assert.match(String(await run(id + " 備註 請先電話")), /備註已更新/); assert.equal(read(env, id).memo, "請先電話");
    await run(id + " #1 改 6"); assert.equal(read(env, id).lines[0].q, 6); assert.equal(read(env, id).total, read(env, id).lines[0].price * 6);
    if (id.startsWith("ZW")) assert.deepEqual(read(env, id).notes, ["原本的提醒"], "女裝不套用日本批發的起批提醒");
    assert.match(String(await run(id + " 分批出貨 全部 E1234567890 國際300")), /已標記出貨/); assert.equal(read(env, id).status, "已出貨"); assert.equal(read(env, id).track, "E1234567890");
    env = shop(order(id)); await run(id + " 取消"); assert.equal(read(env, id).status, "已取消");
    env = shop(order(id, { status: "已付款" })); assert.match(String(await run("批次出貨\n" + id + " E1234567890")), /完成：1 筆/); assert.equal(read(env, id).status, "已出貨");
    env = shop(order(id)); assert.match(String(await run("刪除 " + id)), /已刪除/); assert.equal(read(env, id), null);
  });
}
test("批次出貨：同一份清單送兩次，還沒到貨的不會跟著變成寄出；同一個寄件代碼不會登記兩次；到貨了再寄就寄得出去", async () => {
  const id = "ZO261220AB12", line = (m, n) => ({ k: m + "|A", n, b: m, m, q: 4, price: 300, sub: 1200, cost: 100 }), two = (over) => order(id, { status: "已付款", lines: [line("Nakajima", "吊飾"), line("Kamio", "鉛筆盒")], ...over });
  const env = shop(two({ arr: { Nakajima: { at: "2026-12-23 10:00", bid: "B1" } }, early: "先寄" })), run = (rows) => shopOwnerCommand(env, "批次出貨\n" + rows.join("\n"), deps); env.m.set("tier:" + UID, "vip"); env.m.set("tx:" + UID, String(Date.now() + 9e8));
  const now = () => { const o = read(env, id); return [Object.keys(o.sh || {}), o.status, o.shipDue || 0]; }, free = () => JSON.stringify([...env.m].filter(([k]) => k.startsWith("sc:")));
  sent.length = 0; assert.match(await run([id + " E63000000121 國際100"]), /完成：1 筆/); const was = now(), cp = free(); assert.deepEqual(was.slice(0, 2), [["Nakajima"], "已付款"]); assert.equal(sent.length, 1);
  // 一模一樣再送一次（網路斷了不確定有沒有成功、清單裡只有幾行沒過）
  const again = await run([id + " E63000000121 國際100"]); assert.match(again, /完成：0 筆，1 筆沒處理/); assert.match(again, /已經登記過/); assert.deepEqual(now(), was); assert.equal(free(), cp, "運費券沒有再扣"); assert.equal(sent.length, 1, "客人沒有再收到通知");
  // 換一個代碼，可是另一家還沒到：先不寄，說是哪一家
  const wait = await run([id + " E63000000999"]); assert.match(wait, /1 筆沒處理/); assert.match(wait, /Kamio 還沒到貨/); assert.deepEqual(now(), was);
  // 到貨了：用新的代碼寄出去；第一批用過的代碼還是不收
  const o = read(env, id); o.arr.Kamio = { at: "2026-12-24 10:00", bid: "B2" }; env.m.set("o:" + id, JSON.stringify(o)); assert.match(await run([id + " e63000000121"]), /已經登記過/); assert.match(await run([id + " E63000000999"]), /完成：1 筆/); assert.deepEqual(now().slice(0, 2), [["Nakajima", "Kamio"], "已出貨"]); assert.match(await run([id + " E63000000999"]), /0 筆，1 筆沒處理/);
  // 都沒按過到貨的（整張一次寄）：跟以前一樣一起寄出
  env.m.set("o:" + id, JSON.stringify(two())); assert.match(await run([id + " E63000000555"]), /完成：1 筆/); assert.equal(read(env, id).status, "已出貨");
});
test("女裝和日本批發分開寄：後台不建議合併，下指令也不會合併", async () => {
  const env = shop(order("ZO261220AB12"), order("ZW261220CD34"), order("ZW261220EF56")), d = await buildData(env), w = (id) => d.orders.find((o) => o.id === id).mergeWith;
  assert.deepEqual(w("ZO261220AB12"), []); assert.deepEqual(w("ZW261220CD34"), ["ZW261220CD34", "ZW261220EF56"]);
  assert.match(await shopOwnerCommand(env, "合併 ZO261220AB12 ZW261220CD34", deps), /不能合併/); assert.ok(read(env, "ZW261220CD34"));
  assert.match(await shopOwnerCommand(env, "合併 ZW261220CD34 ZW261220EF56", deps), /已合併成 ZW261220CD34/); assert.equal(read(env, "ZW261220EF56"), null);
});
test("客人回報代購的後五碼：記在代購單，批發單原封不動", async () => {
  const paid = order("ZO261220AB12", { status: "已付款" }), env = shop(paid); env.m.set("ol:" + UID, paid.id);
  const dg = { ...order("ZD261221GH78", { plat: "daigou", at: "2026-12-21 09:00" }) }; env.m.set("dgu:" + UID, JSON.stringify([dg.id])); env.m.set("o:" + dg.id, JSON.stringify(dg));
  assert.match(await handlePayment(env, deps, UID, "12345"), /ZD261221GH78/);
  assert.deepEqual(read(env, paid.id), paid); assert.equal(read(env, dg.id).paid5, "12345"); assert.equal(read(env, dg.id).status, "已回報匯款");
  const only = envOf({ ["dgu:" + UID]: JSON.stringify([dg.id]), ["o:" + dg.id]: JSON.stringify(dg) }); await handlePayment(only, deps, UID, "54321"); assert.equal(read(only, dg.id).paid5, "54321"); assert.equal(only.m.has("o:null"), false);
});

/* ---------- 會員單：取消、逾期只收回自己給的 ---------- */
const DAY = 864e5, day = (n) => new Date(Date.now() + 8 * 3600e3 + n * DAY).toISOString().slice(0, 10), left = async (env) => { const x = await memberInfo(env, UID); return [x.tier, x.until ? Math.round((x.until - Date.now()) / DAY / 30.4) : 0]; };
/** 照正常下單的樣子放一張會員單：當下就給會員 */
async function plan(env, id, mem, { q = 1, ago = 0, months = q } = {}) {
  const was = await memberInfo(env, UID), at = Date.now() - ago * DAY, base = was.tier === mem && was.until > at ? was.until : at;
  const o = order(id, { at: new Date(at + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " "), tier: mem, lines: [{ k: mem === "vip" ? "MEMBER|VIP" : "MEMBER|GEN", n: "會員", b: "會員", mem, q, price: 100, sub: 100 * q }], total: 100 * q, memGranted: mem, prevTier: was.tier, prevUntil: was.until, memAt: at });
  o.memUntil = new Date(new Date(base).setUTCMonth(new Date(base).getUTCMonth() + months)).getTime();
  env.m.set("tier:" + UID, mem); env.m.set("tx:" + UID, String(o.memUntil)); env.m.set("o:" + id, JSON.stringify(o));
  for (const k of ["orders", "ou:" + UID]) env.m.set(k, JSON.stringify([id, ...JSON.parse(env.m.get(k) || "[]")]));
  return o;
}
const A = "ZO261220AAAA", B = "ZO261221BBBB", C = "ZO261222CCCC";

test("舊的 VIP 單沒付、新的 VIP 單付了：取消舊的，VIP 還在，只少掉舊的那一個月", async () => {
  const env = shop(); await plan(env, A, "vip", { ago: 1 }); await plan(env, B, "vip");
  assert.match(String(await shopOwnerCommand(env, B + " 已付款", deps)), /已付款/); assert.deepEqual(await left(env), ["vip", 2]);
  await shopOwnerCommand(env, A + " 取消", deps); assert.deepEqual(await left(env), ["vip", 1]);
  await shopOwnerCommand(env, "刪除 " + A, deps); assert.deepEqual(await left(env), ["vip", 1], "取消過的再刪掉，不會再收一次");
});
test("三天沒付的 VIP 單自動收回：老闆後來手動設的、別張付過的，都不會不見；通知寫的是現在的等級", async () => {
  let env = shop(); env.m.set("owner", "U" + "d".repeat(32)); await plan(env, A, "vip", { ago: 4 }); sent.length = 0; await memExpiry(env, deps);
  assert.deepEqual(await left(env), ["none", 0]); assert.equal(read(env, A).memReverted, true); assert.match(sent.join(), /現在是非會員/); await memExpiry(env, deps); assert.equal(sent.length, 1, "只通知一次");
  env = shop(); await plan(env, A, "vip", { ago: 4 }); const { setMembership } = await import("./shop.js"); await setMembership(env, UID, "vip", { months: 3 }, false); await memExpiry(env, deps); assert.deepEqual(await left(env), ["vip", 3], "老闆手動設的不動");
  env = shop(); env.m.set("owner", "U" + "d".repeat(32)); await plan(env, A, "vip", { ago: 4 }); await plan(env, B, "vip"); await shopOwnerCommand(env, B + " 已付款", deps); sent.length = 0; await memExpiry(env, deps); assert.deepEqual(await left(env), ["vip", 1]); assert.match(sent.join(), /現在是VIP/);
});
test("一般會員、VIP 兩張都沒付：都取消就回到非會員，不會留下沒付錢的一般會員", async () => {
  for (const [x, y] of [[A, B], [B, A]]) { const env = shop(); await plan(env, A, "member", { ago: 1 }); await plan(env, B, "vip"); await shopOwnerCommand(env, x + " 取消", deps); assert.equal((await left(env))[0], x === A ? "vip" : "member"); await shopOwnerCommand(env, y + " 取消", deps); assert.deepEqual(await left(env), ["none", 0]); }
});
test("買三個月的 VIP 就是三個月；收回之後又付了錢，從付錢那天重新算；同一張按兩次只算一次", async () => {
  const env = shop(); await plan(env, A, "vip", { q: 3, ago: 4 }); await memExpiry(env, deps); assert.deepEqual(await left(env), ["none", 0]);
  await shopOwnerCommand(env, A + " 已付款", deps); assert.deepEqual(await left(env), ["vip", 3]); const at = read(env, A).paidAt;
  env.m.set("o:" + A, JSON.stringify({ ...read(env, A), paidAt: "2026-12-20 08:00" })); await shopOwnerCommand(env, A + " 已付款", deps); assert.deepEqual(await left(env), ["vip", 3]); assert.equal(read(env, A).paidAt, "2026-12-20 08:00", "付款時間留第一次的，先付款先寄才不會亂"); assert.ok(at);
  const up = shop(); await plan(up, B, "member"); up.m.set("tier:" + UID, "vip"); up.m.set("tx:" + UID, String(Date.now() + 90 * DAY)); await shopOwnerCommand(up, B + " 已付款", deps); assert.equal((await left(up))[0], "vip", "VIP 不會因為付了一般會員的錢被降級");
});
test("會員單併進別張：之後取消，會員一樣收得回來", async () => {
  const env = shop(order(C)); await plan(env, A, "vip"); assert.match(await shopOwnerCommand(env, `合併 ${C} ${A}`, deps), /已合併/);
  const id = [A, C].find((x) => read(env, x)); assert.equal(read(env, id).memGranted, "vip"); await shopOwnerCommand(env, id + " 取消", deps); assert.deepEqual(await left(env), ["none", 0]);
});

/* ---------- 對帳 ---------- */
test("最新的一張取消了：客人回報後五碼，記到還沒付的前一張", async () => {
  const env = shop(order(B, { status: "已取消" }), order(A)); env.m.set("ol:" + UID, B);
  assert.match(await handlePayment(env, deps, UID, "24680"), new RegExp(A)); assert.equal(read(env, A).paid5, "24680"); assert.equal(read(env, B).status, "已取消"); assert.equal(read(env, B).paid5, undefined);
});
test("看付款截圖的那幾秒，訂單變了：不拿舊的蓋回去", async () => {
  const look = (env, change) => verifyPaymentImage(env, { ...deps, claude: async () => { change(); return JSON.stringify({ is_payment: true, amount: 300, account: "", date: "", status: "success" }); } }, UID, { media_type: "image/jpeg", data: "AAAA" });
  let env = shop(order(A)); env.m.set("ou:" + UID, JSON.stringify([A])); env.m.set("owner", "U" + "d".repeat(32));
  sent.length = 0; const r = await look(env, () => env.m.set("o:" + A, JSON.stringify({ ...read(env, A), status: "已取消" })));
  assert.equal(read(env, A).status, "已取消", "客人剛取消的不會又變成已付款"); assert.match(String(r), /已取消/); assert.match(sent.join(), /請人工確認/);
  env = shop(order(A)); await look(env, () => env.m.set("o:" + A, JSON.stringify({ ...read(env, A), status: "已付款", paidAt: "2026-12-20 11:00", memo: "老闆寫的" }))); assert.equal(read(env, A).memo, "老闆寫的"); assert.equal(read(env, A).paidAt, "2026-12-20 11:00");
  env = shop(order(A)); await look(env, () => env.m.delete("o:" + A)); assert.equal(read(env, A), null, "刪掉的單不會又跑出來");
});

/* ---------- 改單 ---------- */
const JEAN = { n: "韓系女裝 高腰牛仔褲（藍）R01", b: "韓系女裝 韓國", code: "ZW-R01-1", g: 1010, v: 890, c0: 600, moq: "1", st: "現貨", org: "kr" };
test("女裝加一件：寫了尺寸就分開一列；沒寫就提醒，不會偷偷加到別的尺寸上", async () => {
  const id = "ZW261220CD34", d2 = { ...deps, loadCatalog: async () => [JEAN] }, line = { k: "韓系女裝 韓國|ZW-R01-1", n: JEAN.n + "・尺寸 M", b: JEAN.b, sz: "M", q: 2, price: 1010, cost: 600, sub: 2020 };
  const env = shop(order(id, { lines: [line], total: 2020, status: "已付款" })), run = (t) => shopOwnerCommand(env, t, d2);
  assert.match(String(await run(id + " 加 高腰牛仔褲 1")), /沒有寫尺寸/); assert.deepEqual(read(env, id).lines.map((l) => [l.sz || "", l.q]), [["M", 2], ["", 1]]);
  assert.match(String(await run(id + " 加 高腰牛仔褲 尺寸 L 1")), /尺寸 L/); await run(id + " 加 高腰牛仔褲 尺寸 m 1"); assert.deepEqual(read(env, id).lines.map((l) => [l.sz || "", l.q]), [["M", 3], ["", 1], ["L", 1]]);
});
test("拿掉還沒寄的那一樣，剩下的都寄過了：這張就完成", async () => {
  const two = [{ k: "Ensky|1", n: "吊飾", b: "Ensky 測試", q: 3, price: 100, cost: 70, sub: 300 }, { k: "Kamio|1", n: "筆袋", b: "Kamio 文具", q: 3, price: 100, cost: 70, sub: 300 }], half = { status: "已付款", lines: two, total: 600, sh: { Ensky: { at: "2026-12-21 10:00" } } };
  for (const t of [" 刪 筆袋", " #2 改 0"]) { const env = shop(order(A, half)); await shopOwnerCommand(env, A + t, deps); assert.equal(read(env, A).lines.length, 1); assert.equal(read(env, A).status, "已出貨", t); }
  const env = shop(order(A, { ...half, sh: {} })); await shopOwnerCommand(env, A + " 刪 筆袋", deps); assert.equal(read(env, A).status, "已付款", "還有沒寄的就不是完成");
});
test("LINE 沒傳到客人：照實說，單還是改好了；傳到一半斷線也一樣", async () => {
  for (const lineApi of [async () => ({ ok: false }), async () => { throw new Error("斷線"); }]) {
    const d2 = { ...deps, lineApi }, run = (env, t) => shopOwnerCommand(env, t, d2);
    let env = shop(order(A)); assert.match(String(await run(env, A + " 已付款")), /已改成「已付款」[\s\S]*LINE 沒有傳到/); assert.equal(read(env, A).status, "已付款");
    assert.match(String(await run(env, A + " #1 改 6")), /LINE 沒有傳到/); assert.equal(read(env, A).lines[0].q, 6);
    env = shop(order(A), order(B)); assert.match(String(await run(env, `合併 ${A} ${B}`)), /LINE 沒有傳到/);
    env = shop(order(A, { status: "已付款", lines: [...order(A).lines, { k: "Kamio|1", n: "筆袋", b: "Kamio 文具", q: 3, price: 100, cost: 70, sub: 300 }], po: { Ensky: { at: "2026-12-21 10:00", bid: "B1" } } })); env.m.set("batches", '["B1"]'); env.m.set("batch:B1", JSON.stringify({ id: "B1", m: "Ensky", at: "2026-12-21 10:00", orders: [A], nt: 1, status: "已叫貨" }));
    const r = String(await run(env, "到貨 B1")); assert.match(r, /要自己問：小明 ZO261220AAAA/); assert.ok(read(env, A).arr.Ensky, "到貨有記下來");
  }
});

/* ---------- 叫貨 ---------- */
test("少量叫貨的名字最後是空白的：叫貨、寄出、待出貨都對得到", async () => {
  const m = "少量・測試吊飾 十二個字的品名 剛好到這裡就是空 ", line = { k: "Ensky|1|S", n: "測試吊飾（少量）", b: "Ensky 測試", m, sg: 1, q: 3, price: 100, cost: 70, sub: 300 };
  const env = shop(order(A, { status: "已付款", lines: [line] })), run = (t) => shopOwnerCommand(env, t, deps);
  assert.match(String(await run(`叫貨 ${m.trim()} 完成`)), /共 1 筆訂單/); assert.ok(read(env, A).po[m]); assert.match(String(await run(`${A} 分批出貨 ${m.trim()} E1234567890 國際0`)), /已標記出貨/); assert.equal(read(env, A).status, "已出貨"); assert.equal(read(env, A).sh[m].track, "E1234567890");
});
test("訂單很多的時候：最近 200 張以外，還沒完成的不會從後台不見", async () => {
  const { handleShop } = await import("./shop.js"), old = Array.from({ length: 205 }, (_, i) => order("ZO2612" + String(i).padStart(6, "0"), { status: i === 200 ? "已付款" : i === 203 ? "待付款" : "已出貨" })), env = shop(...old); env.LINE_CHANNEL_SECRET = "test"; env.m.set("ou:" + UID, "[]");
  const item = { n: "Kamio 測試筆袋", b: "Kamio 文具", code: "K-1", g: 200, v: 180, c0: 120, moq: "6", st: "", pb: { c: "JPY", d: 600 } }, d2 = { ...deps, loadCatalog: async () => [item], isExpired: () => false, displayName: async () => "小明", ver: "t", catStamp: async () => "t" }, jobs = [];
  const r = await (await handleShop(new Request("https://x/shop/order", { method: "POST", body: JSON.stringify({ t: UID + "." + (await sign(env, UID)), items: [{ k: "Kamio 文具|K-1", q: 60 }], plat: "jp", form: { name: "小明", phone: "0900000000", addr: "門市", pay: "轉帳" } }) }), env, { waitUntil: (p) => jobs.push(p) }, d2)).json(); await Promise.all(jobs);
  assert.equal(r.ok, true, r.error); const ids = JSON.parse(env.m.get("orders")); assert.equal(ids[0], r.id); assert.equal(ids.length, 202); assert.ok(ids.includes(old[200].id)); assert.ok(ids.includes(old[203].id)); assert.ok(!ids.includes(old[204].id), "寄完的舊單照原本的只留最近 200 張");
});

/* ---------- 新的後台：畫面上看到的跟現在不一樣，就先不做 ---------- */
const OWNER = "U" + "d".repeat(32);
async function desk(env) {
  env.LINE_CHANNEL_SECRET = "test"; env.m.set("owner", OWNER); const key = OWNER + "." + (await sign(env, "admin:" + OWNER));
  const post = (h, path, body) => h(new Request("https://x" + path, { method: "POST", headers: { "x-admin": key }, body: JSON.stringify(body) }), env, { waitUntil() {} }, deps).then(async (r) => ({ http: r.status, ...(await r.json()) }));
  return { cmd: (text, expect) => post(handleAdmin, "/admin/api/cmd", { text, ...(expect ? { expect } : {}) }), dg: (body) => post(handleDaigou, "/daigou/admin/api/order", body), row: async (id) => (await buildData(env)).orders.find((o) => o.id === id) };
}
test("客人剛取消，畫面上還是待付款：按「收到了」不會把取消的單變成已付款", async () => {
  const env = shop(order(A)), d = await desk(env), v = (await d.row(A)).v; assert.equal(v, verOf(read(env, A)));
  env.m.set("o:" + A, JSON.stringify({ ...read(env, A), status: "已取消" })); sent.length = 0;
  const r = await d.cmd(A + " 已付款", { orders: [{ id: A, v }] }); assert.equal(r.ok, false); assert.equal(r.stale, true); assert.equal(r.http, 409); assert.match(r.error, /現在是「已取消」/); assert.equal(read(env, A).status, "已取消"); assert.equal(sent.length, 0);
  env.m.delete("o:" + A); assert.match((await d.cmd(A + " 已付款", { orders: [{ id: A, v }] })).error, /剛剛被刪掉了/);
  const ok = shop(order(A)), d2 = await desk(ok); assert.equal((await d2.cmd(A + " 已付款", { orders: [{ id: A, v: (await d2.row(A)).v }] })).ok, true); assert.equal((await d2.cmd(A + " 備註 沒帶代號的照舊")).ok, true);
});
test("叫貨：清單上沒有的新單剛進來，先不標記叫貨", async () => {
  const env = shop(order(A, { status: "已付款", paidAt: "2026-12-20 10:00" })), d = await desk(env), want = (await buildData(env)).pools.list.find((p) => p.m === "Ensky").orders.map((o) => o.id || o); assert.deepEqual(want, [A]);
  env.m.set("o:" + B, JSON.stringify(order(B, { status: "已付款", paidAt: "2026-12-21 10:00" }))); env.m.set("orders", JSON.stringify([B, A]));
  const r = await d.cmd("叫貨 Ensky 完成", { pool: want }); assert.equal(r.stale, true); assert.equal(read(env, A).po, undefined); assert.equal(read(env, B).po, undefined);
  assert.match((await d.cmd("叫貨 Ensky 完成", { pool: [A, B] })).result, /共 2 筆訂單/);
});
test("刪公告、提醒購物車：對不上就先不做", async () => {
  const env = shop(), d = await desk(env); env.m.set("news", JSON.stringify([{ d: "12/23", t: "新的" }, { d: "12/22", t: "舊的" }]));
  assert.equal((await d.cmd("刪除公告 1", { news: "舊的" })).stale, true); assert.equal(JSON.parse(env.m.get("news")).length, 2); assert.equal((await d.cmd("刪除公告 2", { news: "舊的" })).ok, true); assert.deepEqual(JSON.parse(env.m.get("news")).map((x) => x.t), ["新的"]);
  const cart = { uid: UID, name: "小明", at: Date.now() - 9 * 3600e3, qty: 3, total: 300, lines: [{ n: "吊飾", q: 3 }] }; env.m.set("ct:" + UID, JSON.stringify({ ...cart, reminded: 1 })); sent.length = 0;
  assert.match((await d.cmd("購物車提醒 " + UID, { cart: UID })).error, /已經提醒過/); env.m.delete("ct:" + UID); assert.match((await d.cmd("購物車提醒 " + UID, { cart: UID })).error, /剛剛結帳了/); assert.equal(sent.length, 0);
});
test("購物車提醒 LINE 沒傳到：不標成提醒過，可以再按一次", async () => {
  const env = shop(), cart = { uid: UID, name: "小明", at: Date.now() - 9 * 3600e3, qty: 3, total: 300, lines: [{ n: "吊飾", q: 3 }] }; env.LINE_CHANNEL_SECRET = "test"; env.m.set("carts", JSON.stringify([UID])); env.m.set("ct:" + UID, JSON.stringify(cart));
  assert.match(String(await shopOwnerCommand(env, "購物車提醒 " + UID, { ...deps, lineApi: async () => ({ ok: false }) })), /LINE 沒有傳到：小明/); assert.equal(JSON.parse(env.m.get("ct:" + UID)).reminded, undefined);
  assert.match(String(await shopOwnerCommand(env, "購物車提醒 " + UID, deps)), /給 1 位客人$/); assert.ok(JSON.parse(env.m.get("ct:" + UID)).reminded);
});
test("代購：畫面是舊的先不做；LINE 沒傳到要說；補運費單可以幫客人對上原訂單", async () => {
  const id = "ZD261221GH78", fee = "ZD261222FE01", dg = (i, more) => ({ ...order(i, { plat: "daigou", mode: "buy", pname: "公仔", feeName: "商品款", ...more }) });
  const env = shop(), d = await desk(env); env.m.set("o:" + id, JSON.stringify(dg(id))); env.m.set("o:" + fee, JSON.stringify(dg(fee, { mode: "ship", feeName: "運費" }))); env.m.set("dg:orders", JSON.stringify([fee, id]));
  const v = (await d.row(id)).v; env.m.set("o:" + id, JSON.stringify({ ...read(env, id), status: "已取消" })); const r = await d.dg({ id, v, status: "已付款", notify: true }); assert.equal(r.stale, true); assert.equal(read(env, id).status, "已取消");
  env.m.set("o:" + id, JSON.stringify(dg(id))); const was = deps.lineApi; deps.lineApi = async () => ({ ok: false }); const q = await d.dg({ id, v, status: "已付款", notify: true }); deps.lineApi = was; assert.equal(q.ok, true); assert.equal(q.sent, false); assert.equal(read(env, id).status, "已付款");
  assert.equal((await d.dg({ id: fee, ref: " zd261221gh78 " })).ok, true); assert.equal(read(env, fee).ref, id); await d.dg({ id, ref: "ZD000" }); assert.equal(read(env, id).ref, undefined, "只有補運費單有原訂單編號");
});
test("限購的代購：資源包 LINE 沒傳到，不會記成傳過了", async () => {
  const id = "ZD261221GH78", env = shop(), d = await desk(env); env.m.set("o:" + id, JSON.stringify({ ...order(id, { plat: "daigou", mode: "self", pid: "P1", pname: "公仔", feeName: "代購費" }) })); env.m.set("dg:orders", JSON.stringify([id])); env.m.set("dg:p:P1", JSON.stringify({ id: "P1", name: "公仔", pack: "官網在這裡" }));
  const was = deps.lineApi; deps.lineApi = async () => ({ ok: false }); await d.dg({ id, status: "已付款", notify: true }); deps.lineApi = was; assert.equal(read(env, id).packSent, undefined); assert.equal((await d.dg({ id, notify: true })).sent, true); assert.ok(read(env, id).packSent);
});
