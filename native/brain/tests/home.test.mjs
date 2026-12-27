// 大腦在沒有瀏覽器的地方跑得起來，三區首頁、逛逛、商品頁給的東西跟網頁版同一套規則
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";

const pack = fileURLToPath(new URL("../../ios/Packs/shop/", import.meta.url));
const open = async (o = {}) => { const p = phone({ pack, ...o }); const s = await p.boot({}); return { p, s }; };
const inside = async () => { const { p } = await open(); await p.act("demoLogin", { way: "google" }); assert.equal((await p.boot({})).login, false); return p; };

test("沒登入只看得到封面；登入過下次直接進去", async () => {
  const { p, s } = await open();
  assert.equal(s.login, true);
  await p.act("demoLogin", { way: "apple" });
  assert.equal((await p.boot({})).login, false);
  p.off();
});
test("三區首頁都有東西，價格只有台幣、沒有成本欄位", async () => {
  const p = await inside();
  for (const line of ["jp", "women", "daigou"]) {
    await p.act("line", { line });
    const m = p.view("home", {});
    assert.equal(m.line, line);
    assert.ok(m[line === "jp" ? "jp" : line], line);
    const raw = JSON.stringify(m);
    for (const bad of ["\"pb\"", "\"cost\"", "人民幣", "日幣", "匯率", "進價", "成本", "利潤"]) assert.ok(!raw.includes(bad), `${line} 有 ${bad}`);
  }
  assert.deepEqual(p.errors(), []);
  p.off();
});
test("逛逛：找字、分類、排序；找不到的時候給出路", async () => {
  const p = await inside();
  const all = p.view("browse", { n: 45 });
  assert.ok(all.count > 45 && all.items.length === 45);
  const one = p.view("browse", { q: "史努比", n: 45 });
  assert.ok(one.count > 0 && one.count < all.count);
  assert.ok(p.view("browse", { q: "沒有這個東西", n: 45 }).empty);
  p.off();
});
test("商品頁：數量只能是一組的倍數，加入之後購物車真的多那些", async () => {
  const p = await inside();
  const id = p.view("home", {}).cover.goods[0].id, m = p.view("product", { id, qty: 1 });
  assert.equal(m.qty % m.unit.u, 0);
  assert.equal(m.cta.sum, m.price * m.qty);
  const before = p.view("tabs", {}).cart, r = await p.act("cartAdd", { id, qty: m.qty });
  assert.equal(r.text, `已加入 ${m.qty} 個`);
  assert.equal(p.view("tabs", {}).cart - before, 1);          // 分頁上的數字是「幾樣」，不是幾個
  assert.equal(p.view("product", { id, qty: 0 }).cta.note, `購物車裡已經有 ${m.qty} 個`);
  assert.equal(p.view("product", { id: "沒有這個" }).gone != null, true);
  p.off();
});
test("用 LINE 問：示範版不會真的打開 LINE", async () => {
  const p = await inside();
  assert.equal(p.view("line", { zone: "women", text: "你好" }).url, null);
  p.off();
});
