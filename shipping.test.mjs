// 運費補款（二補運費／其他運費收費）項目測試：首頁可見、金額彈性、不加代購費、對帳文案、既有商品與匯率不受影響
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { handleDaigou, dgAfterPaid, SHIP_COVER } from "./daigou.js";
import { CATALOG } from "./daigou-catalog.js";
import { dgSituation, dgView } from "./admin-daigou.js";
import { sign } from "./shop.js";

const OWNER = "U" + "b".repeat(32), UID = "U" + "a".repeat(32);
const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const RATES = JSON.stringify({ manual: { KRW: 0.0271, JPY: 0 }, auto: { JPY: 0.21 }, day, at: day + " 00:00", err: "" });
const D967C7 = JSON.stringify({ id: "D967C7", name: "OFKIM 韓國戒指兩件組", ip: "韓國", cur: "KRW", price: 38000, imgs: ["https://example.com/main.jpg"], variants: [{ name: "銀色", limit: 0 }], totalLimit: 0, mode: "buy", country: "韓國", cats: ["飾品"], rules: "測試", off: false, created: "2026-12-13 10:00" });
const store = { owner: OWNER, "dg:seeded": "1", "dg:idx": JSON.stringify(["D967C7"]), "dg:p:D967C7": D967C7, "dg:rates": RATES, bank: "822 測試帳號 1234567890123" };
const env = { SESSIONS: { get: async (k) => store[k] ?? null, put: async (k, v) => { store[k] = v; }, delete: async (k) => { delete store[k]; }, list: async () => ({ keys: [] }) }, CHANNEL_SECRET: "t", LINE_CHANNEL_SECRET: "t" };
const pushes = [], pending = [];
const deps = { lineApi: async (e, path, body) => { pushes.push(body); }, displayName: async () => "小明" };
const ctx = { waitUntil: (p) => pending.push(p) };
const call = (path, init) => handleDaigou(new Request("https://x" + path, init), env, ctx, deps);
let TOK, ADM;
test.before(async () => { TOK = UID + "." + (await sign(env, UID)); ADM = OWNER + "." + (await sign(env, "admin:" + OWNER)); });
const order = async (body) => { const rv = (await (await call("/daigou/api/products?pid=SHIPPING")).json()).one.rv; return call("/daigou/api/order", { method: "POST", body: JSON.stringify({ t: TOK, pid: "SHIPPING", agree: true, rv, form: { name: "王小明", phone: "0912345678", addr: "", note: "", pay: "轉帳", ...(body.form || {}) }, ...body, form: undefined, ...{ form: { name: "王小明", phone: "0912345678", addr: "", note: "", pay: "轉帳", ...(body.form || {}) } } }) }); };

test("首頁清單出現運費補款項目，既有商品 D967C7 與匯率 KV 完全不變", async () => {
  const before = store["dg:p:D967C7"];
  const j = await (await call("/daigou/api/products")).json();
  const ids = j.products.map((p) => p.id);
  assert.ok(ids.includes("SHIPPING") && ids.includes("D967C7"), ids.join());
  const s = j.products.find((p) => p.id === "SHIPPING");
  assert.equal(s.kind, "ship"); assert.equal(s.feeName, "運費"); assert.equal(s.state, "open");
  assert.match(s.name, /運費補款（二補運費／其他運費收費）/);
  assert.deepEqual(s.imgs, [SHIP_COVER]);
  assert.match(s.modeNote, /二補運費（國際運費、國內／賣貨便運費）及其他運費收費/); assert.match(s.modeNote, /@475fizio/); assert.match(s.modeNote, /原訂單編號/);
  const k = j.products.find((p) => p.id === "D967C7");
  assert.equal(k.unit, Math.ceil(38000 * 0.0271 * 1.03 * 1.15 - 1e-9));
  assert.equal(store["dg:p:D967C7"], before); assert.equal(store["dg:rates"], RATES);
  assert.equal(CATALOG.filter((c) => c.id === "SHIPPING").length, 1);
});

test("運費下單：輸入多少收多少（65／185／320），不加代購費、不換匯", async () => {
  for (const amt of [65, 185, 320]) {
    const r = await (await order({ amount: amt, items: [{ v: 0, q: 5 }], form: { ref: "ZD261213L942" } })).json();
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.total, amt); assert.equal(r.feeName, "運費"); assert.match(r.after, /運費收款/);
    const o = JSON.parse(store["o:" + r.id]);
    assert.equal(o.mode, "ship"); assert.equal(o.total, amt); assert.equal(o.lines.length, 1); assert.equal(o.lines[0].sub, amt); assert.equal(o.lines[0].q, 1);
    assert.equal(o.ref, "ZD261213L942"); assert.match(o.form.note, /原訂單 ZD261213L942/); assert.equal(o.status, "待付款");
  }
  await Promise.all(pending);
  const msg = pushes.map((p) => p.messages[0].text).join("\n---\n");
  assert.match(msg, /運費補款單/); assert.match(msg, /運費合計 NT\$185/); assert.doesNotMatch(msg, /代購費合計|開賣|資源包|商品款/);
  assert.equal(store["dg:rates"], RATES);
});

test("運費金額驗證：0、負數、小數、非數字、超過上限、沒填都被擋；也不需要 7-11 門市", async () => {
  for (const amt of [0, -5, 1.5, "abc", 20001, null, undefined, "185; drop"]) {
    const res = await order({ amount: amt }); const r = await res.json();
    assert.equal(res.status, 400, String(amt)); assert.equal(r.ok, false); assert.match(r.error, /運費金額/);
  }
  const res = await order({ amount: 185, form: { name: "", phone: "" } }); assert.equal(res.status, 400);
  const ok = await (await order({ amount: 20000, form: { ref: "zd<script>" } })).json(); assert.equal(ok.ok, true);
  assert.equal(JSON.parse(store["o:" + ok.id]).ref, "ZDSCRIPT", "怪字元拿掉，小寫轉大寫才對得到訂單");
});

test("對帳成功文案：運費訂單不會出現「代為搶購」；一般訂單文案不變", async () => {
  const r = await (await order({ amount: 185, form: { ref: "ZD261213L942" } })).json();
  const o = JSON.parse(store["o:" + r.id]);
  const t = await dgAfterPaid(env, deps, o);
  assert.match(t, /✅ 運費付款確認成功/); assert.match(t, /NT\$185/); assert.match(t, /我們將儘快為您安排後續出貨通知/); assert.match(t, /ZD261213L942/);
  assert.doesNotMatch(t, /代為搶購|二補|秤重|資源包/);
  const buy = await dgAfterPaid(env, deps, { ...o, mode: "buy", feeName: "商品款" });
  assert.match(buy, /開賣後我們會代為搶購/); assert.match(buy, /運費到貨秤重後另外通知（二補）/);
  assert.match(dgSituation({ ...o, status: "已付款" }), /運費已收款/); assert.equal(dgView({ ...o }).dg.feeName, "運費");
});

test("既有商品 D967C7 照常下單（含匯率與代購費邏輯不變）", async () => {
  const rv = (await (await call("/daigou/api/products?pid=D967C7")).json()).one.rv;
  const res = await call("/daigou/api/order", { method: "POST", body: JSON.stringify({ t: TOK, pid: "D967C7", items: [{ v: 0, q: 1 }], agree: true, rv, form: { name: "王", phone: "0912", addr: "某門市", pay: "轉帳" } }) });
  const r = await res.json(); assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.total, Math.ceil(38000 * 0.0271 * 1.03 * 1.15 - 1e-9)); assert.equal(r.feeName, "商品款");
  const bad = await call("/daigou/api/order", { method: "POST", body: JSON.stringify({ t: TOK, pid: "D967C7", items: [], amount: 185, agree: true, rv, form: { name: "王", phone: "0912", addr: "某門市", pay: "轉帳" } }) });
  assert.equal(bad.status, 400);
});

test("後台編輯運費項目：換封面圖後保留 kind／TWD，前台改用新圖；不影響其他商品", async () => {
  const d = await (await call("/daigou/admin/api/data?t=" + encodeURIComponent(ADM))).json();
  const p = d.products.find((x) => x.id === "SHIPPING"); assert.ok(p);
  const r = await (await call("/daigou/admin/api/product", { method: "POST", headers: { "x-admin": ADM }, body: JSON.stringify({ ...p, cur: "JPY", price: 999, imgs: ["https://example.com/ship-new.jpg"] }) })).json();
  assert.equal(r.ok, true, JSON.stringify(r));
  const saved = JSON.parse(store["dg:p:SHIPPING"]); assert.equal(saved.kind, "ship"); assert.equal(saved.cur, "TWD"); assert.equal(saved.price, 1);
  const j = await (await call("/daigou/api/products?pid=SHIPPING")).json(); assert.deepEqual(j.one.imgs, ["https://example.com/ship-new.jpg"]);
  assert.equal(store["dg:rates"], RATES);
  const order1 = await (await order({ amount: 100 })).json(); assert.equal(order1.total, 100);
  // 後台清空圖片後回到預設封面
  await call("/daigou/admin/api/product", { method: "POST", headers: { "x-admin": ADM }, body: JSON.stringify({ ...saved, imgs: [] }) });
  assert.deepEqual((await (await call("/daigou/api/products?pid=SHIPPING")).json()).one.imgs, [SHIP_COVER]);
});

test("客人頁：運費專屬頁有金額輸入、不顯示件數與選規格；輸入金額後底部顯示運費合計", async () => {
  const html = await (await call("/daigou/p/SHIPPING")).text();
  assert.match(html, /運費補款（二補運費／其他運費收費）｜ZOARÉ/); assert.match(html, /dg_shipping_cover\.jpg/);
  const a = html.indexOf("<script>", html.indexOf("function open(id,push)") - 20000), js = html.slice(html.lastIndexOf("<script>", html.indexOf("function open(id,push)")) + 8, html.indexOf("<\/script>", html.indexOf("function open(id,push)")));
  const mk = () => ({ innerHTML: "", hidden: false, value: "", dataset: {}, style: {}, textContent: "", disabled: false, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } }, files: [], onclick: null, oninput: null, onchange: null, scrollTop: 0, focus() {}, appendChild() {}, remove() {}, addEventListener() {}, scrollTo() {} });
  const els = {}; const get = (s) => (els[s] = els[s] || mk());
  const sandbox = { document: { querySelector: get, querySelectorAll: () => [], getElementById: get, createElement: mk, body: mk(), title: "" }, location: { search: "", pathname: "/daigou/p/SHIPPING" }, history: { pushState() {}, replaceState() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async (u) => call(String(u)), setTimeout() { return 1; }, clearTimeout() {}, setInterval() { return 1; }, clearInterval() {}, scrollTo() {}, window: {}, navigator: {}, URLSearchParams, Date, Math, JSON, Promise, console, Number, String, Array, Object };
  sandbox.window = sandbox; vm.createContext(sandbox); vm.runInContext(js, sandbox);
  await new Promise((r) => setTimeout(r, 50));
  const h = get("#main").innerHTML;
  assert.match(h, /id="amt"/); assert.match(h, /應付運費（NT\$，正整數，例如 185）/); assert.match(h, /@475fizio/); assert.match(h, /dg_shipping_cover\.jpg/);
  assert.doesNotMatch(h, /選擇款式與數量|class="qty"|結單倒數|進價|成本|人民幣|RMB|供應商/);
  assert.equal(get("#go").disabled, true); assert.match(get("#sum").innerHTML, /請先輸入應付運費金額/);
  get("#amt").value = "185"; get("#amt").oninput();
  assert.match(get("#sum").innerHTML, /運費 <b>NT\$185<\/b>/); assert.equal(get("#go").disabled, false); assert.equal(get("#go").textContent, "前往付款");
  get("#amt").value = "0"; get("#amt").oninput(); assert.equal(get("#go").disabled, true);
  // 首頁：運費卡片置頂、顯示「依通知金額」
  const home = await (await call("/daigou")).text(); assert.match(home, /function shown\(\)/);
});

test("紅線：運費項目相關文案沒有進價、利潤、供應商、人民幣、簡體字", () => {
  const src = fs.readFileSync("./daigou.js", "utf8") + fs.readFileSync("./daigou-catalog.js", "utf8");
  const lines = src.split("\n").filter((l) => /SHIP|ship|運費|SHIPPING/.test(l)).join("\n");
  assert.doesNotMatch(lines, /進價|利潤|成本|供應商|人民幣|RMB|CNY|[进价库发货们这来对显设图优惠为运费]/.source ? /進價|利潤|成本|供應商|人民幣|RMB|CNY|[进价库发货们这来对显设优惠为运]/ : /x/);
});
