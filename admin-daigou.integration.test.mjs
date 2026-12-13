// 後台資料 API 加上代購後的整合測試（模擬 KV）＋ 後台頁面各分頁渲染不報錯
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleAdmin } from "./admin.js";
import { sign } from "./shop.js";

const UID = "U" + "a".repeat(32), OWNER = "U" + "b".repeat(32);
const dg = (id, over = {}) => ({ id, uid: UID, lineName: "小明", plat: "daigou", mode: "self", feeName: "代購費", pid: "YZ9007", pname: "Gal Roomwear 吊飾娃", lines: [{ vi: 0, vn: "小八", q: 2, price: 94, sub: 188, n: "Gal Roomwear 吊飾娃 小八", img: "" }], total: 188, qty: 2, form: { name: "王", phone: "0912", ship: "7-11 賣貨便", addr: "某門市", pay: "轉帳" }, status: "待付款", at: new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace("T", " "), notes: [], ...over });
const wh = { id: "A1", uid: UID, lineName: "小明", tier: "none", lines: [{ n: "批發品", q: 1, price: 100, sub: 100, jan: "1", b: "x" }], total: 100, qty: 1, form: { pay: "轉帳" }, status: "待付款", at: "2026-12-01 10:00", notes: [] };
const store = {
  owner: OWNER, orders: JSON.stringify(["A1"]), "o:A1": JSON.stringify(wh),
  "dg:orders": JSON.stringify(["ZD2", "ZD1"]),
  "o:ZD1": JSON.stringify(dg("ZD1", { status: "已付款" })),
  "o:ZD2": JSON.stringify(dg("ZD2", { mode: "buy", status: "已付款", total: 5000, lines: [{ vi: 0, vn: "a", q: 1, price: 5000, sub: 5000, n: "戒指", img: "" }], qty: 1 })),
  bank: "822", "n:小明": UID,
};
const env = { SESSIONS: { get: async (k) => store[k] ?? null, put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async ({ prefix }) => ({ keys: Object.keys(store).filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) }, CHANNEL_SECRET: "t", LINE_CHANNEL_SECRET: "t" };
const deps = { loadCatalog: async () => [] };

test("後台 data 同時含批發與代購，且不動到批發 orders 索引", async () => {
  const t = OWNER + "." + (await sign(env, "admin:" + OWNER));
  const before = store.orders;
  const res = await handleAdmin(new Request("https://x/admin/api/data?t=" + t), env, {}, deps);
  const j = await res.json();
  assert.equal(j.ok, true, JSON.stringify(j).slice(0, 300));
  const plats = j.orders.map((o) => o.plat).sort();
  assert.deepEqual(plats, ["daigou", "daigou", "jp"]);
  assert.equal(j.counts["已付款"], 2); assert.equal(j.counts["待付款"], 1);
  assert.equal(j.stats.all.dgN, 2); assert.equal(j.stats.all.dgRev, 5188);
  assert.equal(j.dg.buy, 1); assert.equal(j.dg.pack, 1);
  assert.equal(store.orders, before);
  const c = j.customers.find((x) => x.uid === UID); assert.equal(c.orders, 3);
  globalThis.__DATA = j;
});

test("後台頁面腳本：各分頁渲染、代購篩選不報錯", () => {
  const src = fs.readFileSync("./admin.js", "utf8");
  const a = src.indexOf("<script>", src.indexOf("const PAGE")), b = src.indexOf("</script>", a);
  const js = src.slice(a + 8, b);
  const mk = () => ({ innerHTML: "", hidden: false, value: "", dataset: {}, classList: { toggle() {} }, onclick: null, oninput: null, onchange: null, focus() {}, setSelectionRange() {}, insertAdjacentHTML(_, h) { this.innerHTML = h + this.innerHTML; }, appendChild() {}, remove() {}, scrollIntoView() {}, select() {} });
  const els = {}; const get = (s) => (els[s] = els[s] || mk());
  const sandbox = { document: { querySelector: get, querySelectorAll: () => [], getElementById: get, createElement: mk, body: mk() }, location: { search: "?t=x", pathname: "/admin" }, history: {}, fetch: async () => ({ json: async () => ({}) }), setTimeout() {}, clearTimeout() {}, scrollTo() {}, navigator: {}, confirm: () => true, prompt: () => "", alert() {}, localStorage: {}, URLSearchParams, Date, Math, JSON, Promise, console };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(js + "\n;globalThis.__api={setD:(d)=>{D=d},run:(v)=>{V=v;render()},pf:(p,f)=>{PF=p;OF=f}};", sandbox);
  sandbox.__api.setD(globalThis.__DATA);
  for (const v of ["home", "orders", "cust", "pools", "carts", "sales"]) { sandbox.__api.run(v); assert.ok(get("#m").innerHTML.length > 0, v); }
  sandbox.__api.pf("daigou", "進行中"); sandbox.__api.run("orders");
  const h = get("#m").innerHTML; assert.match(h, /🛍️ 代購/); assert.match(h, /ZD1/); assert.doesNotMatch(h, /批發品/);
  sandbox.__api.pf("jp", "進行中"); sandbox.__api.run("orders");
  const h2 = get("#m").innerHTML; assert.match(h2, /批發品/); assert.doesNotMatch(h2, /ZD1/);
  sandbox.__api.run("home"); assert.match(get("#m").innerHTML, /三個平台/);
  sandbox.__api.run("pools"); assert.match(get("#m").innerHTML, /代購不走批發叫貨/);
  sandbox.__api.run("sales"); assert.match(get("#m").innerHTML, /其中代購/);
  // 紅線：頁面不出現進價／供應商相關字樣於代購卡
  sandbox.__api.pf("daigou", "全部"); sandbox.__api.run("orders");
  assert.doesNotMatch(get("#m").innerHTML, /進價|成本|人民幣|RMB|¥/);
});
