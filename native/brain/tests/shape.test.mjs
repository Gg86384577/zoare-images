// 大腦給每一頁的內容，Swift 那邊放不放得進去。每一頁都看很多種狀況：空的、有東西的、還沒付款的、VIP…
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { phone } from "./phone.mjs";
import { structs, misfit } from "./swift.mjs";

const IOS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios"), ALL = structs(`${IOS}/Shared`, `${IOS}/Zoare`);
// 哪一頁放進哪個 struct。有兩種樣子的（空的購物車、找不到的訂單）看內容決定
const FIT = {
  home: "Home", browse: "Browse", product: (v) => (v.gone ? null : "Product"), theme: "Theme.Raw", orders: "Orders", me: "Me", pools: "Pools", member: "Member", wish: "Wish", help: "Help",
  cart: (v) => (v.empty ? null : "Cart"), checkout: (v) => (v.blocked ? null : "Checkout"), paid: (v) => (v.gone ? null : "Paid"), order: (v) => (v.gone ? null : "Order"), fee: (v) => (v.gone ? null : "FeeForm"), pool: (v) => (v.gone ? null : "PoolSheet"),
  dproduct: (v) => (v.gone ? null : "Proxy"), wproduct: (v) => (v.gone ? null : "Look"),
  cover: "Cover", notes: "Notes", ways: "Ways", privacy: "Privacy", leave: "Sure",
  mall: "Mall", lock: "Lock", mallStart: "MallStart", looks: "Looks", face: "Store",
};
/** 在下面「我的商城」那一輪看 */
const MALL = new Set(["mall", "lock", "mallStart", "looks", "face"]);
test("每一頁在每一種狀況下，內容都放得進 Swift 的 struct", async () => {
  const p = phone(), bad = new Set(), seen = {};
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot();
  const see = (name, args = {}) => { const v = p.view(name, args), fit = typeof FIT[name] === "function" ? FIT[name](v) : FIT[name]; seen[name] = (seen[name] || 0) + 1; if (fit) for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
  const all = () => {
    for (const line of ["jp", "women", "daigou"]) { see("cart", { line }); see("checkout", { line }); see("checkout", { line, name: "王", phone: "09", store: "" }); }
    see("me"); see("member"); see("member", { tier: "gen", pack: "pack-week" }); see("member", { tier: "", pack: "" }); see("pools"); see("help"); see("theme");
    for (const zone of ["jp", "women", "daigou"]) see("wish", { zone });
    for (const status of ["all", "pay", "doing", "done"]) for (const o of see("orders", { status }).list) { see("order", { id: o.id }); see("paid", { id: o.id }); see("fee", { id: o.id }); }
  };
  all();
  for (const x of [{}, { why: "登入過期了", say: "" }, { offline: "連不上" }]) see("cover", x);
  for (const way of ["google", "apple", "line"]) { await p.act("demoLogin", { way }); await p.boot(); for (const n of ["me", "notes", "ways", "privacy", "leave"]) see(n); if (way !== "line") { await p.act("signIn", { way: "line", want: "join" }); see("ways"); see("notes"); } }
  for (const line of ["jp", "women", "daigou"]) { await p.act("line", { line }); see("home"); see("browse"); see("browse", { q: "沒有這種東西" }); }
  for (const x of see("pools").parts.flatMap((b) => b.list).slice(0, 12)) see("pool", { id: x.id });
  for (const id of ["p031", "p046", "p079", "p035", "p006"]) { see("product", { id }); see("product", { id, qty: 24, small: true }); }
  for (const id of ["d01", "d02", "d03", "d04", "d05", "d06"]) { const m = see("dproduct", { id }); for (const x of m.modes || []) see("dproduct", { id, mode: x.id }); if (m.variants) see("dproduct", { id, fresh: false, picks: Object.fromEntries(m.variants.slice(0, 2).map((v) => [v.id, 1])) }); }
  for (let i = 1; i <= 19; i++) { const id = `w${String(i).padStart(2, "0")}`, m = see("wproduct", { id }), color = m.colors?.[0]?.id, size = m.sizes?.[0]?.id; if (!color && !size) continue; const c = see("wproduct", { id, color: color || "", size: size || "" }); see("wproduct", { id, color: color || "", size: size || "", picks: [{ key: c.key, n: 2 }] }); }
  // 購物車放東西、換三種會員身分、加方案，再看一輪
  await p.act("cartAdd", { id: "p031", qty: 6 }); await p.act("cartAdd", { id: "p079", qty: 12 }); await p.act("cartAdd", { id: "p046", qty: 12 }); see("cart");
  for (const id of ["none", "vip", "gen"]) { await p.act("tier", { id }); all(); }
  const d = p.view("dproduct", { id: "d03" }); await p.act("cartAdd", { id: "d03", qty: 1, variant: d.variants[0].id, mode: d.mode });
  const w = p.view("wproduct", { id: "w03" }), k = p.view("wproduct", { id: "w03", color: w.colors[0].id, size: w.sizes[0].id }).key; await p.act("cartAdd", { id: "w03", qty: 2, variant: k });
  await p.act("takePlans", { tier: "vip", pack: "" }); all();
  p.off();
  assert.deepEqual([...bad], [], "放不進去的欄位");
  assert.deepEqual(Object.keys(FIT).filter((n) => !seen[n] && !MALL.has(n)), [], "沒看到的頁");
  assert.deepEqual(p.errors(), []);
});
// 我的商城：還不能開、開店三步、剛開張、有喊單的、五種樣子的店面
const LOOKS = ["select", "macaron", "story", "fair", "board", "soda", "library", "honey"];
test("我的商城每一頁在每一種狀況下，內容都放得進 Swift 的 struct", async () => {
  const p = phone(), bad = new Set(), seen = {};
  await p.boot(); await p.act("demoLogin", { way: "line" }); await p.boot();
  const fits = (fit, v) => { for (const x of misfit(ALL, fit, v)) bad.add(x.replace(/\[\d+\]/g, "[]")); return v; };
  const see = (name, args = {}) => { seen[name] = 1; return fits(FIT[name], p.view(name, args)); };
  assert.ok(see("mall").gate); assert.ok(see("lock").gate); see("face", { from: "gate" });
  await p.act("tier", { id: "vip" });
  assert.equal(see("lock").gate, null); assert.deepEqual(see("mall"), { gate: null, shop: null });
  for (const x of [{}, { name: "小安選物店", preset: "board", color: "sky", formula: "f-thin", platforms: ["line"] }, { platforms: [] }]) see("mallStart", x);
  for (const preset of ["", ...LOOKS]) { see("looks", { from: "new", preset, name: "Mei" }); for (const color of ["", "ink"]) see("face", { from: "new", preset, color, name: "ZOE 日韓選物" }); }
  fits("Opened", await p.act("openShop", { name: "小安選物店", lineId: "@an", formula: "f-thin", platforms: ["line", "shopee"], preset: "story", color: "" }));
  see("mall"); await p.act("listAll"); see("mall"); see("looks", { preset: "fair" });
  await p.act("demoMall"); see("mall"); await p.act("mallOpen", { open: false }); see("mall"); see("face", { live: true });
  for (const preset of LOOKS) for (const x of [{}, { live: true, q: "沒有這種東西" }, { live: true, w: 402 }]) see("face", { preset, ...x });
  await p.act("mallCart"); see("mall");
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
