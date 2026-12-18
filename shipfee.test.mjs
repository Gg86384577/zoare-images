// 代購運費新規則（2026-12-14）：國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。賣貨便運費 NT$38。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { daigouShippingFee, handleDaigou } from "./daigou.js";

const RULE = "國際運費每公斤 NT$300（未滿 1 公斤以 1 公斤計）；總重未滿 5 公斤，每公斤另加 NT$100。";
const EX = "例：總重 0.3 公斤（以 1 公斤計）→ 國際運費 NT$300 ＋ 未滿 5 公斤加收 NT$100 ＋ 賣貨便 NT$38 ＝ NT$438；總重 2.5 公斤（以 3 公斤計）→ NT$900 ＋ NT$300 ＋ NT$38 ＝ NT$1,238。";
const OLD = [/總重未滿 5 公斤，另加 NT\$100/, /總重未滿 5 公斤另加 NT\$100/, /總重未滿 5 公斤加 NT\$100/, /例：總重 0\.3 公斤 → 國際運費/];

test("運費試算：0.3kg→438、2.5kg→1,238、5kg→1,538、4.2kg 進位成 5kg（不算未滿 5 公斤）→1,538", () => {
  assert.equal(daigouShippingFee(0.3).total, 438);
  assert.equal(daigouShippingFee(2.5).total, 1238);
  assert.equal(daigouShippingFee(5).total, 1538);
  const r = daigouShippingFee(4.2);
  assert.deepEqual(r, { kg: 5, intl: 1500, under5: 0, cvs: 38, total: 1538 });
  assert.equal(daigouShippingFee(4).total, 1200 + 400 + 38);
  assert.equal(daigouShippingFee(4.01).total, 1538);
  assert.equal(daigouShippingFee(1).total, 300 + 100 + 38);
  assert.equal(daigouShippingFee(6.5).total, 300 * 7 + 38);
  assert.equal(daigouShippingFee(0), null);
});

test("原始碼：代購運費舊說法不殘留，新規則與新例子存在（daigou.js、line-guard.js、worker.js）", () => {
  for (const f of ["daigou.js", "line-guard.js", "worker.js", "daigou-catalog.js", "admin-daigou.js", "llms.txt"]) {
    const s = fs.readFileSync(new URL("./" + f, import.meta.url), "utf8");
    for (const re of OLD) assert.ok(!re.test(s), f + " 仍有舊運費說法 " + re);
  }
  const d = fs.readFileSync(new URL("./daigou.js", import.meta.url), "utf8");
  assert.ok(d.includes(RULE) && d.includes(EX));
  assert.ok(fs.readFileSync(new URL("./line-guard.js", import.meta.url), "utf8").includes(RULE));
});

test("線上頁面資料：/daigou、商品頁與運費補款頁的費用說明都是新規則，沒有舊說法", async () => {
  const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const store = { "dg:seeded": "1", "dg:idx": JSON.stringify(["D967C7"]), "dg:p:D967C7": JSON.stringify({ id: "D967C7", name: "OFKIM 韓國戒指兩件組", ip: "韓國", cur: "KRW", price: 38000, imgs: [], variants: [{ name: "銀色", limit: 0 }], totalLimit: 0, mode: "buy" }), "dg:rates": JSON.stringify({ manual: { KRW: 0.0271, JPY: 0 }, auto: { JPY: 0.21 }, day }) };
  const env = { SESSIONS: { get: async (k) => (k in store ? store[k] : null), put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async () => ({ keys: [] }) } };
  for (const path of ["/daigou", "/daigou/p/D967C7", "/daigou/p/SHIPPING"]) {
    const res = await handleDaigou(new Request("https://x" + path), env, {}, {});
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.ok(html.includes(RULE), path + " 缺新規則");
    for (const re of OLD) assert.ok(!re.test(html), path + " 仍有舊說法");
  }
  const api = await (await handleDaigou(new Request("https://x/daigou/api/products"), env, {}, {})).json();
  for (const p of api.products) { const t = (p.fees || []).join("\n"); assert.ok(t.includes(RULE) && t.includes(EX), p.id); }
  const ship = api.products.find((p) => p.id === "SHIPPING");
  assert.equal(ship.kind, "ship"); assert.ok(ship.max > 0); // 客人自填金額機制不變
});

test("賣貨便 NT$38（老闆 2026-12-18）：原始碼不再出現賣貨便 NT$60；批發國內運費 SHIP_DOM = 38", async () => {
  for (const f of ["daigou.js", "line-guard.js", "worker.js", "daigou-catalog.js", "shop.js", "admin.js"]) {
    const t = fs.readFileSync(new URL("./" + f, import.meta.url), "utf8");
    assert.ok(!/賣貨便\s*(?:運費)?\s*NT\$60(?!\d)/.test(t), f + " 仍有賣貨便 NT$60");
    assert.ok(!/國內運費[^\n]{0,12}NT\$60(?!\d)/.test(t), f + " 仍有國內運費 NT$60");
  }
  const { SHIP_DOM } = await import("./shop.js");
  assert.equal(SHIP_DOM, 38);
});
