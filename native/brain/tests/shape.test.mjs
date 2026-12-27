// 大腦給每一頁的內容，Swift 那邊放不放得進去。每一頁都看很多種狀況：空的、有東西的、還沒付款的、VIP…
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";
import { walkMall, walkShop } from "./shopwalk.mjs";
import { structs, misfit } from "./swift.mjs";

const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), ALL = structs(`${IOS}/Common`, `${IOS}/Shared`, `${IOS}/ZoareGlance`, `${IOS}/Zoare`);
// 哪一頁放進哪個 struct。有兩種樣子的（空的購物車、找不到的訂單）看內容決定
const FIT = {
  home: "Home", browse: "Browse", sifting: "Sift", product: (v) => (v.gone ? null : "Product"), theme: "Theme.Raw", orders: "Orders", me: "Me", pools: "Pools", member: (v) => (v.mine ? "MemberPage" : "Member"), wish: "Wish", help: "Help",
  cart: (v) => (v.empty ? null : "Cart"), checkout: (v) => (v.blocked ? null : "Checkout"), paid: (v) => (v.gone ? null : "Paid"), order: (v) => (v.gone ? null : "Order"), fee: (v) => (v.gone ? null : "FeeForm"), pool: (v) => (v.gone ? null : "PoolSheet"),
  dproduct: (v) => (v.gone ? null : "Proxy"), wproduct: (v) => (v.gone ? null : "Look"),
  glance: "Glance", cover: "Cover", notes: "Notes", ways: "Ways", privacy: "Privacy", leave: "Sure",
  mall: "Mall", lock: "Lock", mallStart: "MallStart", looks: "Looks", face: "Store",
  storefront: "Front", storeItem: "StoreItem", reasons: "Reasons", share: "ShareSay", link: "MallLink", library: "Library", locked: "Locked", sources: "Sources", formulas: "Formulas", formula: "FormulaEdit",
  formulaPick: "FormulaPick", platform: "PlatEdit", how: "HowTo", listing: "Listing", sizeForm: "SizeForm", measure: "Measure", plusone: "Plus", mallset: "Mallset",
  decorate: "Deco", decoFace: "DecoFace", ownForm: "OwnForm", ownSay: "OwnSay",
};
/** 在下面「我的商城」那一輪看 */
const MALL = new Set(Object.keys(FIT).slice(Object.keys(FIT).indexOf("mall")));
// 賣不賣會員方案兩種都走一遍（iPhone 上架的那一版先不賣）
for (const plans of [true, false]) test(`每一頁在每一種狀況下，內容都放得進 Swift 的 struct${plans ? "" : "（不賣方案的那一版）"}`, async () => {
  const p = phone({ conf: { live: null, plans } }), bad = new Set(), seen = {};
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot();
  const see = (name, args = {}) => { const v = p.view(name, args), fit = typeof FIT[name] === "function" ? FIT[name](v) : FIT[name]; seen[name] = (seen[name] || 0) + 1; if (fit) for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
  await walkShop(p, see, { plans });
  p.off();
  assert.deepEqual([...bad], [], "放不進去的欄位");
  assert.deepEqual(Object.keys(FIT).filter((n) => !seen[n] && !MALL.has(n)), [], "沒看到的頁");
  assert.deepEqual(p.errors(), []);
});
// 我的商城：還不能開、開店三步、剛開張、有喊單的、五種樣子的店面
for (const plans of [true, false]) test(`我的商城每一頁在每一種狀況下，內容都放得進 Swift 的 struct${plans ? "" : "（不賣方案的那一版）"}`, async () => {
  const p = phone({ conf: { live: null, plans } }), bad = new Set(), seen = {};
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot();
  const fits = (fit, v) => { for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
  const see = (name, args = {}) => { seen[name] = 1; return fits(FIT[name], p.view(name, args)); };
  await walkMall(p, see, fits);
  p.off();
  assert.deepEqual([...bad], [], "放不進去的欄位");
  assert.deepEqual([...MALL].filter((n) => !seen[n]), [], "沒看到的頁");
  assert.deepEqual(p.errors(), []);
});
test("找不到的東西只給一句話", async () => {
  const p = phone();
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot();
  for (const [name, id] of [["order", "X"], ["paid", "X"], ["fee", "X"], ["pool", "X"], ["product", "x"], ["dproduct", "x"], ["wproduct", "x"]]) assert.match(p.view(name, { id }).gone, /[^\s]{4,}/, name);
  p.off();
});
test("這支檢查真的抓得到：少一個欄位、型別不對、裡面那一層不對", async () => {
  const p = phone();
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot(); await p.act("cartAdd", { id: "p031", qty: 6 });
  const v = p.view("cart");
  p.off();
  assert.deepEqual(misfit(ALL, "Cart", v), []);
  const broken = structuredClone(v);
  delete broken.sub; broken.total = "582"; broken.hero.pct = null; broken.groups[0].lines[0].good.qty = 6.5;
  assert.equal(misfit(ALL, "Cart", broken).length, 4);
});
test("連網路：等多久是規則算的，手機自己的上限一定比它久（不然規則說等 90 秒，手機 25 秒就先說連不到，其實伺服器做好了）", () => {
  const from = resolve(IOS, "../../app/js/live"), most = Math.max(...readdirSync(from).flatMap((f) => [...readFileSync(`${from}/${f}`, "utf8").matchAll(/\bms(?: =|:) (\d{4,})/g)].map((m) => Number(m[1]))));
  assert.ok(most >= 90000, "找得到規則那邊寫的時間"); assert.ok(Number(/timeoutIntervalForRequest = (\d+)/.exec(readFileSync(`${IOS}/Shared/Brain.swift`, "utf8"))[1]) * 1000 > most);
});
