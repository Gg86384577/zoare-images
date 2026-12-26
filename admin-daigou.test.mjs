import test from "node:test";
import assert from "node:assert/strict";
import { loadDgOrders, dgView, dgSituation, DG_STATUSES, DG_PAID, DG_OPEN } from "./admin-daigou.js";
console.log = console.error;      // 被測程式印的記錄改走 stderr：node 22 的測試工具用 stdout 傳結果，混在一起偶爾會把整個檔誤判成失敗

const mk = (over = {}) => ({ id: "ZD261213ABCD", uid: "U" + "a".repeat(32), lineName: "小明", plat: "daigou", mode: "self", feeName: "代購費", pid: "YZ9007", pname: "Gal Roomwear 吊飾娃", lines: [{ vi: 0, vn: "小八", q: 2, price: 94, sub: 188, n: "Gal Roomwear 吊飾娃 小八", img: "https://x/y.jpg" }], total: 188, qty: 2, form: { name: "王", phone: "0912", ship: "7-11 賣貨便", addr: "某門市", pay: "轉帳" }, status: "待付款", at: "2026-12-13 10:00", ...over });

test("狀態集合一致", () => {
  for (const s of [...DG_PAID, ...DG_OPEN]) assert.ok(DG_STATUSES.includes(s), s);
});
test("dgView 欄位與後台訂單格式相容，不帶成本", () => {
  const v = dgView(mk());
  assert.equal(v.plat, "daigou"); assert.equal(v.total, 188); assert.equal(v.lines[0].sub, 188);
  assert.equal(v.dg.mode, "self"); assert.deepEqual(v.mergeWith, []); assert.equal(v.memOnly, false);
  assert.ok(!JSON.stringify(v).includes("cost"));
});
test("situation 依模式與狀態", () => {
  assert.match(dgSituation(mk({ status: "已付款" })), /還沒傳資源包/);
  assert.match(dgSituation(mk({ status: "已付款", packSent: "x" })), /資源包已傳/);
  assert.match(dgSituation(mk({ status: "已付款", mode: "buy" })), /等開賣代搶購/);
  assert.match(dgSituation(mk({ status: "已出貨", track: "ABC" })), /ABC/);
  assert.match(dgSituation(mk({ memo: "急" })), /📝 急/);
});
test("loadDgOrders 只讀 dg:orders 且濾掉非代購與壞資料", async () => {
  const store = { "dg:orders": JSON.stringify(["ZD1", "ZD2", "ZD3", "W1"]), "o:ZD1": JSON.stringify(mk({ id: "ZD1" })), "o:ZD2": "{壞", "o:W1": JSON.stringify({ id: "W1", lines: [], plat: "jp" }) };
  const env = { SESSIONS: { get: async (k) => store[k] ?? null } };
  const r = await loadDgOrders(env);
  assert.deepEqual(r.map((o) => o.id), ["ZD1"]);
  assert.deepEqual(await loadDgOrders({ SESSIONS: { get: async () => null } }), []);
});
