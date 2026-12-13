// 私訊詢價（沒有確認台幣售價的商品）測試：型錄標 inq: true → 商城照樣展示，但不顯示價格、不能加入購物車或下單
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleShop, sign, slim, isInq, productCards } from "./shop.js";

const IMG = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/";
const UID = "U" + "c".repeat(32);
const priced = { n: "測試吊飾 小八", b: "測試品牌", s: "小八", g: 300, v: 280, moq: "1", pack: "入數 1", st: "現貨", jan: "4900000000001", code: "T-1", img: IMG + "T1.jpg", pb: { c: "JPY", a: 1000 } };
const inq = { n: "三麗鷗 Hello Kitty 萌趣豆（私訊詢價款）", b: "三麗鷗", s: "Hello Kitty", moq: "1", pack: "入數 1", st: "現貨", jan: "", code: "INQ-1", img: IMG + "inq1.jpg", gi: [IMG + "inq1_b.jpg"], inq: true, ad: "2026-12-13" };
const noPriceNoInq = { n: "沒有價格也沒有標記的商品", b: "測試品牌", s: "", moq: "1", pack: "入數 1", st: "現貨", code: "NP-1", img: IMG + "np.jpg" };
const items = () => [{ ...priced }, { ...inq }, { ...noPriceNoInq }];
const deps = () => ({ loadCatalog: async () => items(), isExpired: () => false, catStamp: async () => "x", displayName: async () => "t" });

test("isInq：只有 inq 為 true／1／\"1\" 才算私訊詢價", () => {
  assert.equal(isInq({ inq: true }), true); assert.equal(isInq({ inq: 1 }), true); assert.equal(isInq({ inq: "1" }), true);
  for (const x of [{}, { inq: false }, { inq: 0 }, { inq: "" }, null, undefined, { g: 0 }]) assert.equal(isInq(x), false);
});

test("slim：詢價商品進清單（價格 0、帶 inq），有價商品完全不變，沒價格又沒標記的照舊不上架", () => {
  const out = slim(items(), () => false);
  const a = out.find((x) => /小八/.test(x.n)), b = out.find((x) => /萌趣豆/.test(x.n));
  assert.equal(a.g, 300); assert.equal(a.v, 280); assert.equal("inq" in a, false);
  assert.equal(b.g, 0); assert.equal(b.v, 0); assert.equal(b.inq, 1); assert.equal("su" in b, false);
  assert.deepEqual(b.gi, [IMG + "inq1_b.jpg"]);
  assert.equal(out.some((x) => /沒有價格也沒有標記/.test(x.n)), false);
});

test("/shop/catalog：詢價商品輸出 inq，沒有 NT$0／NaN／進價／人民幣；有價商品照常", async () => {
  const r = await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, deps());
  assert.equal(r.status, 200);
  const txt = await r.text(); const out = JSON.parse(txt);
  const b = out.find((x) => /萌趣豆/.test(x.n)), a = out.find((x) => /小八/.test(x.n));
  assert.equal(b.inq, 1); assert.equal(b.g, 0); assert.equal(a.g, 300);
  assert.doesNotMatch(txt, /NT\$0|NaN|undefined|"pb"|"c0"|進價|成本|人民幣|CNY/);
});

test("下單 API：購物車裡有詢價商品 → 400，說明改走官方 LINE @475fizio，不產生訂單", async () => {
  const store = {};
  const env = { SESSIONS: { get: async (k) => store[k] ?? null, put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async () => ({ keys: [] }) }, CHANNEL_SECRET: "t", LINE_CHANNEL_SECRET: "t" };
  const t = UID + "." + (await sign(env, UID));
  const cat = await (await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, deps())).json();
  const b = cat.find((x) => /萌趣豆/.test(x.n));
  const r = await handleShop(new Request("https://x/shop/order", { method: "POST", body: JSON.stringify({ t, items: [{ k: b.k, q: 1 }], form: { name: "測試", phone: "0912345678", addr: "x" } }) }), env, {}, deps());
  const j = await r.json();
  assert.equal(r.status, 400); assert.equal(j.ok, false);
  assert.match(j.error, /私訊詢價/); assert.match(j.error, /@475fizio/);
  assert.equal(Object.keys(store).some((k) => /^(o:|order)/.test(k)), false);
  // 購物車追蹤也不收詢價商品
  const r2 = await handleShop(new Request("https://x/shop/cart", { method: "POST", body: JSON.stringify({ t, cart: { [b.k]: 1 } }) }), env, {}, deps());
  assert.equal((await r2.json()).ok, true);
  assert.equal(Object.keys(store).some((k) => /^ct:/.test(k) && /萌趣豆/.test(store[k])), false);
});

test("LINE 商品卡：詢價商品顯示「私訊詢價」，不出現 NT$undefined／NT$0", async () => {
  const env = { SESSIONS: null };
  const card = await productCards(env, UID, [{ ...inq }, { ...priced }], "x");
  const txt = JSON.stringify(card);
  assert.match(txt, /私訊詢價/);
  assert.doesNotMatch(txt, /NT\$undefined|NT\$NaN|NT\$0"/);
  assert.match(txt, /NT\$300/);
});

// ---- 前端腳本（在 vm 裡跑）
const mk = () => ({ innerHTML: "", textContent: "", hidden: false, value: "", dataset: {}, style: { setProperty() {}, removeProperty() {} }, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } }, files: [], onclick: null, oninput: null, onchange: null, onkeydown: null, scrollTop: 0, focus() {}, setSelectionRange() {}, insertAdjacentHTML() {}, appendChild() {}, remove() {}, scrollIntoView() {}, select() {}, addEventListener() {}, scrollTo() {}, getAttribute() { return null; }, getBoundingClientRect() { return { top: 0, bottom: 0, height: 0, left: 0, right: 0, width: 0 }; }, offsetHeight: 0, offsetWidth: 0, setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, parentNode: { style: {} } });
async function loadFront(catalog, savedCart) {
  const html = await (await handleShop(new Request("https://x/shop"), { SESSIONS: null }, {}, { ver: "t" })).text();
  let js = "", i = 0;
  for (;;) { const a = html.indexOf("<script>", i); if (a < 0) break; const b = html.indexOf("<\/script>", a); const s = html.slice(a + 8, b); if (s.includes("function qtyBox")) { js = s; break; } i = b + 9; }
  assert.ok(js, "找不到前端腳本");
  const els = {}; const get = (s) => (els[s] = els[s] || mk());
  let grid = ""; get("#grid").insertAdjacentHTML = (w, h) => { grid += h; };
  const store = { zo_cart: JSON.stringify(savedCart || {}) };
  const sandbox = { document: { querySelector: get, querySelectorAll: () => [], getElementById: get, createElement: mk, body: mk(), addEventListener() {}, title: "" }, location: { search: "", pathname: "/shop", href: "https://x/shop" }, history: { pushState() {}, replaceState() {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async (u) => ({ json: async () => (String(u).startsWith("/shop/catalog") ? catalog : /shop\/me/.test(String(u)) ? { guest: true } : {}) , text: async () => "" }),
    setTimeout() { return 1; }, clearTimeout() {}, setInterval() { return 1; }, clearInterval() {}, scrollTo() {}, addEventListener() {}, navigator: {}, URLSearchParams, Date, Math, JSON, Promise, console, Number, String, Array, Object, Map, Set, CSS: { escape: (s) => s }, innerHeight: 800, scrollY: 0, requestAnimationFrame() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), IntersectionObserver: function () { this.observe = () => {}; }, MutationObserver: function () { this.observe = () => {}; }, confirm: () => true, alert() {}, Image: function () {}, encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, RegExp, Error, Symbol };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  await new Promise((r) => setTimeout(r, 80));
  return { sandbox, grid: () => grid, store };
}

test("前端：卡片顯示「私訊詢價」，按鈕改成私訊 LINE 詢價；有價商品照舊 NT$ ＋ 加入", async () => {
  const cat = await (await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, deps())).json();
  const { sandbox } = await loadFront(cat);
  const run = (c) => vm.runInContext(c, sandbox);
  const a = cat.find((x) => /小八/.test(x.n)), b = cat.find((x) => /萌趣豆/.test(x.n));
  sandbox.__a = a; sandbox.__b = b;
  const hb = run("card(__b)"), ha = run("card(__a)");
  assert.match(hb, /私訊詢價/);
  const qb = run("qtyBox(__b,0)");
  assert.match(qb, /私訊 LINE 詢價/); assert.match(qb, /line\.me\/R\/ti\/p\/%40475fizio/);
  assert.doesNotMatch(hb, /NT\$|data-a="add"|NaN|加入（/);
  assert.match(ha, /NT\$<\/small>300|NT\$300/); assert.match(run("qtyBox(__a,0)"), /data-a="add"/); assert.doesNotMatch(ha, /私訊詢價/);
  assert.equal(qb.includes('data-a="add"'), false);
});

test("前端：詢價商品不能加入購物車（setQ 擋掉）、舊購物車裡的詢價商品會被清掉，有價商品數量與合計照舊", async () => {
  const cat = await (await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, deps())).json();
  const a = cat.find((x) => /小八/.test(x.n)), b = cat.find((x) => /萌趣豆/.test(x.n));
  const { sandbox, store } = await loadFront(cat, { [b.k]: 3, [a.k]: 2 });
  const run = (c) => vm.runInContext(c, sandbox);
  assert.equal(run("Object.keys(cart).length"), 1, "舊購物車的詢價商品要被移除");
  assert.equal(run("cart[" + JSON.stringify(a.k) + "]"), 2);
  run("setQ(" + JSON.stringify(b.k) + ",5)");
  assert.equal(run("cart[" + JSON.stringify(b.k) + "]"), undefined);
  run("setQ(" + JSON.stringify(a.k) + ",4)");
  assert.equal(run("cart[" + JSON.stringify(a.k) + "]"), 4);
  assert.equal(run("lines().length"), 1);
  assert.equal(run("lines()[0].sub"), 300 * 4);
});

test("前端：規格切換區（款式）顯示私訊詢價、不顯示 NT$0，也不給數量按鈕", async () => {
  const fam = [{ ...inq, n: "三麗鷗 萌趣豆 / 款式A", code: "I-A" }, { ...inq, n: "三麗鷗 萌趣豆 / 款式B", code: "I-B" }, { ...priced, n: "三麗鷗 萌趣豆 / 款式C", code: "I-C", g: 350, v: 330 }];
  const cat = await (await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, { ...deps(), loadCatalog: async () => fam, catStamp: async () => "fam" })).json();
  assert.equal(cat.filter((x) => x.inq).length, 2);
  const { sandbox } = await loadFront(cat);
  const run = (c) => vm.runInContext(c, sandbox);
  const L = cat.slice();
  sandbox.__L = L;
  // 直接用腳本內的 renderVar：把這三款當成同一組規格
  run("FAM['t1']=__L;__L.forEach(function(y,i){y._f='t1';y._v='款式'+i;y._fb='萌趣豆'});openVar('t1',0)");
  const grid = sandbox.document.querySelector("#vgrid").innerHTML, det = sandbox.document.querySelector("#vdet").innerHTML, pr = sandbox.document.querySelector("#vpr").innerHTML;
  assert.match(grid, /私訊詢價/); assert.match(grid, /NT\$350/);
  assert.match(det, /私訊 LINE 詢價/); assert.match(det, /@475fizio/); assert.doesNotMatch(det, /NT\$0|NaN|data-a="add"/);
  assert.match(pr, /私訊詢價/); assert.doesNotMatch(pr, /NT\$|NaN/);
  run("VI=2;renderVar()");
  assert.match(sandbox.document.querySelector("#vpr").innerHTML, /350/);
  assert.match(sandbox.document.querySelector("#vdet").innerHTML, /data-a="add"/);
});

test("紅線：新增的商城程式沒有人民幣、進價、成本字樣，也沒有簡體字", () => {
  const src = fs.readFileSync("./shop.js", "utf8");
  const i = src.indexOf("私訊詢價：型錄商品標 inq"), j = src.indexOf("// ---------- 訂購規則");
  assert.ok(i > 0 && j > i);
  const seg = src.slice(i, j);
  assert.doesNotMatch(seg, /人民幣|RMB|CNY|進價|成本|[进价货关门买优]/);
});
