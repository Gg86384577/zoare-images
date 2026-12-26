// 商家後台代購淨利測試
import test from "node:test";
import assert from "node:assert/strict";
import { dgProfit, loadDgProducts, dgView } from "./admin-daigou.js";
import { handleAdmin } from "./admin.js";
import { sign } from "./shop.js";
console.log = console.error;      // 被測程式印的記錄改走 stderr：node 22 的測試工具用 stdout 傳結果，混在一起偶爾會把整個檔誤判成失敗

const P = { D967C7: { id: "D967C7", cur: "KRW", price: 32000 }, CHIK01: { id: "CHIK01", cur: "JPY", price: 2200 } };

test("代買款：實收－原價×下單匯率×件數", () => {
  const r = dgProfit({ pid: "D967C7", mode: "buy", cur: "KRW", rate: 0.0271, total: 1028, qty: 1, lines: [] }, P);
  assert.equal(r.missing, false); assert.equal(r.profit, 161); assert.equal(r.origCost, 867);
  const r2 = dgProfit({ pid: "D967C7", mode: "buy", rate: 0.0271, total: 2056, qty: 2, lines: [] }, P);
  assert.equal(r2.profit, Math.round(2056 - 32000 * 0.0271 * 2));
});
test("限購款（只收代購費）：全額算淨利", () => {
  assert.equal(dgProfit({ pid: "CHIK01", mode: "self", rate: 0.2087, total: 71, qty: 1 }, P).profit, 71);
  assert.equal(dgProfit({ pid: "X", feeName: "代購費", total: 94, qty: 1 }, {}).profit, 94);
});
test("運費補款：淨利 0", () => {
  assert.equal(dgProfit({ pid: "SHIPPING", mode: "ship", total: 460, qty: 1 }, {}).profit, 0);
  assert.equal(dgProfit({ pid: "SHIPPING", total: 460, qty: 1 }, {}).profit, 0);
});
test("缺原價或缺匯率：標示缺原價，不出現 NaN", () => {
  const a = dgProfit({ pid: "GONE", mode: "buy", rate: 0.2, total: 500, qty: 1 }, P);
  assert.equal(a.missing, true); assert.equal(a.profit, null);
  const b = dgProfit({ pid: "D967C7", mode: "buy", rate: 0, total: 500, qty: 1 }, P);
  assert.equal(b.missing, true);
  const c = dgProfit({ pid: "GONE", mode: "buy", origPrice: 1000, rate: 0.2, total: 260, qty: 1 }, {});
  assert.equal(c.profit, 60); // 訂單自己存了原價就用訂單的
});
test("loadDgProducts 讀 dg:idx 與 dg:p:", async () => {
  const store = { "dg:idx": JSON.stringify(["A", "B"]), "dg:p:A": JSON.stringify({ id: "A", price: 10 }), "dg:p:B": "{壞" };
  const m = await loadDgProducts({ SESSIONS: { get: async (k) => store[k] ?? null } });
  assert.deepEqual(Object.keys(m), ["A"]);
  assert.deepEqual(await loadDgProducts({ SESSIONS: { get: async () => null } }), {});
});
test("dgView 帶淨利欄位", () => {
  const o = { id: "ZD1", lines: [], form: {}, mode: "buy", total: 1 };
  const v = dgView(o, { profit: 5, missing: false });
  assert.equal(v.profit, 5); assert.equal(v.profitMissing, false);
  assert.equal(dgView({ ...o, mode: "ship" }, { profit: 0 }).dg.mode, "ship");
});

test("後台 data：今日／本月淨利含代購，運費補款不加淨利，缺原價列出", async () => {
  const OWNER = "U" + "b".repeat(32), UID = "U" + "a".repeat(32);
  const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  const base = { uid: UID, lineName: "小明", plat: "daigou", form: { pay: "轉帳" }, status: "已付款", at: now, paidAt: now, notes: [] };
  const store = {
    owner: OWNER, orders: JSON.stringify([]),
    "dg:idx": JSON.stringify(["D967C7", "CHIK01"]),
    "dg:p:D967C7": JSON.stringify(P.D967C7), "dg:p:CHIK01": JSON.stringify(P.CHIK01),
    "dg:orders": JSON.stringify(["Z1", "Z2", "Z3", "Z4", "Z5"]),
    "o:Z1": JSON.stringify({ ...base, id: "Z1", pid: "D967C7", pname: "戒指", mode: "buy", cur: "KRW", rate: 0.0271, total: 1028, qty: 1, lines: [{ n: "戒指", q: 1, price: 1028, sub: 1028 }] }),
    "o:Z2": JSON.stringify({ ...base, id: "Z2", pid: "CHIK01", pname: "吉伊", mode: "self", cur: "JPY", rate: 0.2087, total: 71, qty: 1, lines: [{ n: "吉伊", q: 1, price: 71, sub: 71 }] }),
    "o:Z3": JSON.stringify({ ...base, id: "Z3", pid: "SHIPPING", pname: "運費補款", mode: "ship", cur: "TWD", rate: 1, total: 460, qty: 1, lines: [{ n: "運費補款", q: 1, price: 460, sub: 460 }] }),
    "o:Z4": JSON.stringify({ ...base, id: "Z4", pid: "DELETED", pname: "已刪商品", mode: "buy", cur: "JPY", rate: 0.2, total: 300, qty: 1, lines: [{ n: "已刪商品", q: 1, price: 300, sub: 300 }] }),
    "o:Z5": JSON.stringify({ ...base, id: "Z5", pid: "CHIK01", pname: "吉伊", mode: "self", total: 71, qty: 1, status: "已取消", lines: [{ n: "吉伊", q: 1, price: 71, sub: 71 }] }),
  };
  const env = { SESSIONS: { get: async (k) => store[k] ?? null, put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async ({ prefix }) => ({ keys: Object.keys(store).filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) }, CHANNEL_SECRET: "t", LINE_CHANNEL_SECRET: "t" };
  const t = OWNER + "." + (await sign(env, "admin:" + OWNER));
  const j = await (await handleAdmin(new Request("https://x/admin/api/data?t=" + t), env, {}, { loadCatalog: async () => [] })).json();
  assert.equal(j.ok, true);
  assert.equal(j.stats.today.rev, 1028 + 71 + 460 + 300);
  assert.equal(j.stats.today.profit, 161 + 71);
  assert.equal(j.stats.month.profit, 232);
  assert.equal(j.stats.today.dgProfit, 232);
  assert.equal(j.stats.today.dgMissing, 1);
  assert.equal(j.stats.today.shipRev, 460);
  assert.deepEqual(j.dgMissingList.map((m) => m.id), ["Z4"]);
  const by = Object.fromEntries(j.orders.map((o) => [o.id, o]));
  assert.equal(by.Z1.profit, 161); assert.equal(by.Z3.profit, 0); assert.equal(by.Z4.profitMissing, true);
  assert.ok(!JSON.stringify(j).includes("NaN"));
});
