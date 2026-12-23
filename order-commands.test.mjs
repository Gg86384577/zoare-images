// 老闆的訂單指令：女裝訂單（ZW）和批發訂單（ZO）都要能處理；代購的後五碼不能蓋掉批發訂單
import test from "node:test";
import assert from "node:assert/strict";
import { shopOwnerCommand, handlePayment } from "./shop.js";
import { buildData } from "./admin.js";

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
