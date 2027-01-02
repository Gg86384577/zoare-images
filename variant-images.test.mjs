// 規格圖（代購＋批發）測試：後台儲存、前台輸出、舊資料向下相容、匯率不被動到、紅線字樣
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleDaigou } from "./daigou.js";
import { sign, giOf, handleShop } from "./shop.js";
import { pubItem } from "./mask.js";

const OWNER = "U" + "b".repeat(32), UID = "U" + "a".repeat(32);
const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const RATES = JSON.stringify({ manual: { KRW: 0.0271, JPY: 0 }, auto: { JPY: 0.21 }, day, at: day + " 00:00", err: "" });
const legacy = { id: "D967C7", name: "韓國戒指（舊資料）", ip: "韓國", cur: "KRW", price: 38000, imgs: ["https://example.com/main.jpg"], variants: [{ name: "銀色", limit: 0 }, { name: "金色", limit: 0 }], totalLimit: 0, mode: "buy", country: "韓國", cats: ["飾品"], rules: "測試", off: false, created: "2026-12-13 10:00" };
const store = { owner: OWNER, "dg:seeded": "1", "dg:idx": JSON.stringify(["D967C7"]), "dg:p:D967C7": JSON.stringify(legacy), "dg:rates": RATES };
const env = { SESSIONS: { get: async (k) => store[k] ?? null, put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async () => ({ keys: [] }) }, CHANNEL_SECRET: "t", LINE_CHANNEL_SECRET: "t" };
const call = (path, init) => handleDaigou(new Request("https://x" + path, init), env, {}, {});
let T;
test.before(async () => { T = OWNER + "." + (await sign(env, "admin:" + OWNER)); });

test("舊資料（沒有規格圖）：前台規格輸出不帶 img 欄位，完全不變", async () => {
  const j = await (await call("/daigou/api/products?pid=D967C7")).json();
  assert.deepEqual(j.one.variants, [{ i: 0, n: "銀色", limit: 0 }, { i: 1, n: "金色", limit: 0 }]);
  assert.deepEqual(j.one.imgs, ["https://example.com/main.jpg"]);
});

test("後台儲存規格圖：合法網址保留、非法網址（javascript:、data:）丟掉、沒填的不帶欄位", async () => {
  const body = { ...legacy, variants: [
    { name: "銀色", limit: 0, img: "https://example.com/silver.jpg" },
    { name: "金色", limit: 1, img: "/daigou/img/abc123" },
    { name: "玫瑰金", limit: 0, img: "javascript:alert(1)" },
    { name: "黑色", limit: 0, img: "data:image/png;base64,AAAA" },
    { name: "白色", limit: 0 },
  ] };
  const r = await (await call("/daigou/admin/api/product", { method: "POST", headers: { "x-admin": T }, body: JSON.stringify(body) })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  const saved = JSON.parse(store["dg:p:D967C7"]);
  assert.equal(saved.variants[0].img, "https://example.com/silver.jpg");
  assert.equal(saved.variants[1].img, "/daigou/img/abc123");
  for (const i of [2, 3, 4]) assert.equal("img" in saved.variants[i], false, "第 " + i + " 個規格不該有 img");
  assert.deepEqual(saved.imgs, ["https://example.com/main.jpg"]);
  const j = await (await call("/daigou/api/products?pid=D967C7")).json();
  assert.equal(j.one.variants[0].img, "https://example.com/silver.jpg");
  assert.equal(j.one.variants[1].img, "/daigou/img/abc123");
  assert.equal("img" in j.one.variants[2], false);
  // 後台資料 API 也帶回規格圖，編輯時才不會把圖弄丟
  const d = await (await call("/daigou/admin/api/data?t=" + encodeURIComponent(T))).json();
  assert.equal(d.products.find((x) => x.id === "D967C7").variants[0].img, "https://example.com/silver.jpg");
});

test("規格圖不會動到韓元匯率 0.0271（KV 原封不動，後台資料與前台單價都用 0.0271）", async () => {
  assert.equal(store["dg:rates"], RATES);
  const d = await (await call("/daigou/admin/api/data?t=" + encodeURIComponent(T))).json();
  assert.equal(d.rates.KRW.v, 0.0271); assert.equal(d.rates.KRW.src, "手動");
  const j = await (await call("/daigou/api/products?pid=D967C7")).json();
  assert.equal(j.one.unit, Math.ceil(38000 * 0.0271 * 1.03 * 1.15 - 1e-9));
  assert.equal(store["dg:rates"], RATES);
  const src = fs.readFileSync("./daigou.js", "utf8");
  assert.equal(/0\.0271/.test(src), false, "程式碼不得寫死匯率");
});

function fakeDom() {
  const mk = () => ({ innerHTML: "", hidden: false, value: "", dataset: {}, style: {}, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } }, files: [], onclick: null, oninput: null, onchange: null, onkeydown: null, scrollTop: 0, focus() {}, setSelectionRange() {}, insertAdjacentHTML() {}, appendChild() {}, remove() {}, scrollIntoView() {}, select() {}, addEventListener() {}, scrollTo() {} });
  const els = {}; const get = (s) => (els[s] = els[s] || mk());
  return { els, get, doc: { querySelector: get, querySelectorAll: () => [], getElementById: get, createElement: mk, body: mk(), title: "" } };
}
const scriptOf = (html, marker) => { let i = 0; for (;;) { const a = html.indexOf("<script>", i); if (a < 0) throw new Error("no script " + marker); const b = html.indexOf("<\/script>", a); const js = html.slice(a + 8, b); if (js.includes(marker)) return js; i = b + 9; } };

test("客人商品頁腳本：語法正確，規格列有縮圖、主圖輪播含規格圖，沒圖的規格不加縮圖", async () => {
  const html = await (await call("/daigou/p/D967C7")).text();
  const js = scriptOf(html, "function open(id,push)");
  const { els, get, doc } = fakeDom();
  const sandbox = { document: doc, location: { search: "", pathname: "/daigou/p/D967C7" }, history: { pushState() {}, replaceState() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (u) => call(String(u)), setTimeout() { return 1; }, clearTimeout() {}, setInterval() { return 1; }, clearInterval() {}, scrollTo() {}, window: {}, navigator: {}, URLSearchParams, Date, Math, JSON, Promise, console, Number, String, Array, Object };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  await new Promise((r) => setTimeout(r, 50));
  const h = get("#main").innerHTML;
  assert.match(h, /id="hero2"/);
  assert.match(h, /silver\.jpg/); assert.match(h, /\/daigou\/img\/abc123/);
  assert.equal((h.match(/class="vt"/g) || []).length, 2, "只有 2 個有圖的規格有縮圖");
  assert.equal((h.match(/class="s"><img/g) || []).length, 3, "主圖 1 張＋規格圖 2 張");
  assert.match(h, /data-vr="4"/);
  assert.doesNotMatch(h, /進價|成本|人民幣|RMB|供應商/);
});

test("客人商品頁（舊資料沒有規格圖）：版面與先前一致，沒有縮圖", async () => {
  store["dg:p:D967C7"] = JSON.stringify(legacy);
  const html = await (await call("/daigou/p/D967C7")).text();
  const js = scriptOf(html, "function open(id,push)");
  const { get, doc } = fakeDom();
  const sandbox = { document: doc, location: { search: "", pathname: "/daigou/p/D967C7" }, history: { pushState() {}, replaceState() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (u) => call(String(u)), setTimeout() { return 1; }, clearTimeout() {}, setInterval() { return 1; }, clearInterval() {}, scrollTo() {}, window: {}, navigator: {}, URLSearchParams, Date, Math, JSON, Promise, console, Number, String, Array, Object };
  sandbox.window = sandbox; vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  await new Promise((r) => setTimeout(r, 50));
  const h = get("#main").innerHTML;
  assert.equal((h.match(/class="vt"/g) || []).length, 0);
  assert.equal((h.match(/class="s"><img/g) || []).length, 1);
  assert.match(h, /銀色/); assert.match(h, /金色/);
});

test("代購後台編輯頁：語法正確，每個規格有上傳／網址／預覽／清除欄位", async () => {
  const html = await (await call("/daigou/admin")).text();
  const js = scriptOf(html, "function edit(p)");
  const { get, doc } = fakeDom();
  const sandbox = { document: doc, location: { search: "?t=x", pathname: "/daigou/admin" }, history: { replaceState() {}, pushState() {} }, localStorage: { getItem: () => null, setItem() {} }, fetch: () => new Promise(() => {}), setTimeout() {}, clearTimeout() {}, scrollTo() {}, navigator: {}, confirm: () => true, prompt: () => "", alert() {}, URLSearchParams, Date, Math, JSON, Promise, console, Image: function () {}, URL: { createObjectURL() {}, revokeObjectURL() {} } };
  sandbox.window = sandbox; vm.createContext(sandbox);
  const js2 = js.replace(/\nload\(\);\n\}\)\(\);\s*$/, "\nglobalThis.__e={setD:function(d){D=d},edit:edit};\n})();");
  assert.notEqual(js2, js);
  vm.runInContext(js2, sandbox);
  sandbox.__e.setD({ products: [], rates: { JPY: { v: 0.2 }, KRW: { v: 0.0271 } }, orders: [], statuses: [] });
  sandbox.__e.edit({ ...JSON.parse(store["dg:p:D967C7"]), variants: [{ name: "銀色", limit: 0, img: "https://example.com/silver.jpg" }, { name: "金色", limit: 0 }] });
  const h = get("#pn").innerHTML;
  assert.match(h, /規格圖預覽/); assert.match(h, /沒有規格圖/);
  assert.equal((h.match(/data-vf="/g) || []).length, 2); assert.equal((h.match(/data-vu="/g) || []).length, 2);
  assert.equal((h.match(/data-vc="/g) || []).length, 1, "只有有圖的規格才有清除鈕");
  assert.match(h, /silver\.jpg/);
});

test("批發：款式額外圖 gi 只收 https、最多 5 張，舊資料沒有 gi 時為空陣列", () => {
  assert.deepEqual(giOf({}), []); assert.deepEqual(giOf({ gi: "x" }), []); assert.deepEqual(giOf(null), []);
  assert.deepEqual(giOf({ gi: ["https://a/1.jpg", "http://a/2.jpg", "javascript:1", "", " https://a/3.jpg "] }), ["https://a/1.jpg", "https://a/3.jpg"]);
  assert.equal(giOf({ gi: Array.from({ length: 9 }, (_, i) => "https://a/" + i + ".jpg") }).length, 5);
});

test("批發：/shop/catalog 帶出款式額外圖；沒填的商品輸出不含 gi；不外洩進價", async () => {
  const items = [
    { n: "測試吊飾 小八", b: "測試品牌", s: "小八", g: 300, v: 280, moq: "1", pack: "入數 1", st: "現貨", jan: "4900000000001", code: "T-1", img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/T1.jpg", gi: ["https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/T1_b.jpg", "http://bad/x.jpg"], pb: { c: "JPY", a: 1000 } },
    { n: "測試吊飾 吉伊", b: "測試品牌", s: "吉伊", g: 300, v: 280, moq: "1", pack: "入數 1", st: "現貨", jan: "4900000000002", code: "T-2", img: "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/T2.jpg", pb: { c: "JPY", a: 1000 } },
  ];
  const r = await handleShop(new Request("https://x/shop/catalog"), { SESSIONS: null }, {}, { loadCatalog: async () => items, isExpired: () => false });
  const out = await r.json();
  const a = out.find((x) => /小八/.test(x.n)), b = out.find((x) => /吉伊/.test(x.n));
  assert.deepEqual(a.gi, ["https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/T1_b.jpg"]);
  assert.equal("gi" in b, false);
  assert.doesNotMatch(JSON.stringify(out), /"pb"|"c0"|進價|成本|人民幣/);
  assert.deepEqual(pubItem({ k: "a", n: "x", b: "b", s: "", img: "", gi: [] }).gi, []);
});

test("批發商城頁腳本語法正確（含款式主圖切換）", async () => {
  const r = await handleShop(new Request("https://x/shop"), { SESSIONS: null }, {}, { ver: "t" });
  const html = await r.text();
  let n = 0, i = 0;
  for (;;) { const a = html.indexOf("<script>", i); if (a < 0) break; const b = html.indexOf("<\/script>", a); new vm.Script(html.slice(a + 8, b)); n++; i = b + 9; }
  assert.ok(n >= 1);
  assert.match(html, /GI\.length/);
});

test("紅線：這次修改的檔案沒有簡體字、人民幣字樣", () => {
  const diff = fs.readFileSync("./variant-images.test.mjs", "utf8");
  for (const f of ["daigou.js", "mask.js"]) assert.doesNotMatch(fs.readFileSync("./" + f, "utf8").split("\n").filter((l) => /vimg|okImg|showVar|規格圖/.test(l)).join("\n"), /[进价库发货们这来对显设图优惠为]|人民幣|RMB|CNY/);
  assert.ok(diff.length > 0);
});

test("批次上架的代購：每一款都有自己的照片，款式名稱對得上", async () => {
  const { CATALOG, VARIANT_IMG } = await import("./daigou-catalog.js"), { existsSync } = await import("node:fs");
  for (const p of CATALOG.filter((x) => x.variants.length > 1)) { const m = VARIANT_IMG[p.id], all = p.variants.map((v) => m?.[v.name]); assert.ok(all.every(Boolean), p.id); assert.equal(new Set(all).size, all.length, p.id); }
  for (const u of Object.values(VARIANT_IMG).flatMap(Object.values)) { assert.ok(u.length < 300); if (u.startsWith("/media/")) assert.ok(existsSync(new URL("./app" + u, import.meta.url)), u); }
});
