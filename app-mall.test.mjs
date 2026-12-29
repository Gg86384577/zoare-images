// VIP 自己的商城（給他的客人看的那一面）：發布、客人打開、客人下單、店家拿單、平台暫停
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMallApi, mallIdOf, picId, fixDoc, setMallOff, mallCard, forgetMallBooks, goodPic, orderIds, LIMITS, FLY, MALL_ID } from "./app-mall.js";
import { serveApp, handleAppApi } from "./app-live.js";
import { sign } from "./shop.js";
import { menuLinks, menuVersion, menuSwitch } from "./line-menu.js";

const VIP = "U" + "a".repeat(32), GEN = "U" + "b".repeat(32), OTHER = "U" + "c".repeat(32);
const PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/**
 * 假的資料庫：會數讀寫次數，list 會帶 metadata（跟 Cloudflare 的一樣）。
 * rate＝學真的資料庫「同一個名字一秒只能寫一次」（第二次會丟錯誤）；fail(名字)＝這個名字寫不進去；gap＝伺服器等多久再寫同一個名字（測試預設不等）
 * 每次 setup 都把伺服器記在記憶體裡的東西清掉（真的機器重開也是這樣）
 * hook：測試中途可以改——noLine＝LINE 不收訊息；failGet(名字)＝這個名字讀不到（資料庫暫時壞掉）；hangPut(名字)＝寫到一半請求就不見了（永遠不回來）；delayPut(名字)＝慢幾毫秒才寫進去
 */
function setup(extra = {}, { rate = false, fail = null, gap = 0 } = {}) {
  forgetMallBooks();
  const hook = { noLine: false, failGet: null, hangPut: null, delayPut: null };
  const m = new Map(Object.entries({ ["tier:" + VIP]: "vip", ["tx:" + VIP]: String(Date.now() + 20 * 864e5), ["tier:" + OTHER]: "vip", ["tier:" + GEN]: "member", ...extra })), meta = new Map(), ops = { get: 0, put: 0, list: 0, del: 0, refused: 0 }, last = new Map();
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: {
    get: async (k) => { ops.get++; if (hook.failGet && [].concat(k).some((x) => hook.failGet(x))) throw new Error("KV GET failed: 500"); return Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null; },
    put: async (k, v, o = {}) => {
      ops.put++;
      if (hook.hangPut && hook.hangPut(k)) return new Promise(() => {});
      const slow = hook.delayPut && hook.delayPut(k);
      if (slow) await (typeof slow === "number" ? new Promise((r) => setTimeout(r, slow)) : slow);
      if ((fail && fail(k)) || (rate && Date.now() - (last.get(k) || 0) < 1000)) { ops.refused++; throw new Error("KV PUT failed: 429 Too Many Requests"); }
      last.set(k, Date.now()); m.set(k, String(v)); if (o.metadata) meta.set(k, o.metadata); else meta.delete(k);
    },
    delete: async (k) => { ops.del++; m.delete(k); meta.delete(k); },
    list: async ({ prefix }) => { ops.list++; return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: meta.get(name) })), list_complete: true }; },
  } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
  const deps = { lineApi: async (e, path, body) => { if (hook.noLine) return { ok: false, status: 429, text: async () => "" }; sent.push({ to: body.to, text: body.messages[0].text }); return { ok: true }; }, gap };
  const tok = async (uid) => uid + "." + (await sign(env, uid));
  /** api＝用哪一台機器收（預設同一台；另一台是同一支程式再載入一次，記憶體各記各的、資料庫共用） */
  const call = async (path, body, uid, api = handleMallApi) => {
    const t = uid ? await tok(uid) : "", url = "https://x" + path + (body || !uid ? "" : (path.includes("?") ? "&" : "?") + "t=" + t);
    const r = await api(new Request(url, body ? { method: "POST", body: JSON.stringify(uid ? { t, ...body } : body) } : {}), env, ctx, deps);
    await Promise.all(jobs.splice(0));
    if (!r) return null;
    return (r.headers.get("content-type") || "").includes("json") ? { status: r.status, ...(await r.json()) } : { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), bytes: new Uint8Array(await r.arrayBuffer()) };
  };
  const keys = (prefix) => [...m.keys()].filter((k) => k.startsWith(prefix));
  /** 不等結果的下單（模擬請求送到一半就不見了） */
  const fire = (path, body, api = handleMallApi) => { api(new Request("https://x" + path, { method: "POST", body: JSON.stringify(body) }), env, { waitUntil: () => {} }, deps).catch(() => {}); };
  return { m, env, ops, sent, deps, ctx, call, tok, keys, hook, meta, fire };
}
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
/** 店家那一份往前搬 ms（當作他是那麼久以前發布、拿掉照片的） */
const later = (s, m, ms) => { const k = "ml:" + m, d = JSON.parse(s.m.get(k)); d.at -= ms; for (const h of Object.keys(d.drop || {})) d.drop[h] -= ms; s.m.set(k, JSON.stringify(d)); };
/** 給 hook.delayPut 用：寫 mlo:（訂單）的時候等 n 張都到了才一起寫。兩台機器都已經看過「還有貨」、決定要收了，才真的寫進去——每次都一定撞在一起，不看誰跑得快 */
const together = (n = 2) => { let go, wait = n; const all = new Promise((r) => { go = r; }); return (k) => { if (!k.startsWith("mlo:")) return 0; if (--wait <= 0) go(); return all; }; };
const item = (id, more = {}) => ({ id, name: "拉拉熊 串珠吊飾", price: 280, left: 5, promised: 0, line: "jp", origin: "jp", stock: "now", pool: true, type: "吊飾", img: "https://raw.githubusercontent.com/x/y/main/img/a.jpg", kinds: [], notes: [], specs: ["尺寸：約高 8 公分"], sizes: [], ...more });
const DOC = () => ({ store: { name: "小美選物", lineId: "@demo-shop", intro: "每週開團", open: true }, look: { style: "zine", word: "plus", notice: "週日結單\n平日晚上回訊息", featured: ["Labc1234"], sections: [{ id: "all", on: true }] },
  pickups: [{ id: "711", name: "7-11 店到店", fee: 60 }, { id: "meet", name: "面交", fee: 0 }], deadlineText: "週日 23:59", logo: "", cover: "",
  items: [item("Labc1234"), item("Lkind567", { name: "手縫小熊", own: true, line: "own", origin: "tw", left: 3, seed: "own-abc12", kinds: [{ label: "顏色", options: ["奶茶", "雪白"] }] }), item("Lfree999", { name: "不限量的", left: null })] });
const BUY = (more = {}) => ({ p: "Labc1234", qty: 1, picks: [], name: "小晴", contact: "@sunny", how: "711", note: "", rid: "r" + Math.random().toString(36).slice(2, 12), ...more });

test("商城代號：同一個人永遠同一個、12 個字、每個人不一樣、看不出是誰", async () => {
  const { env } = setup(), a = await mallIdOf(env, VIP), b = await mallIdOf(env, OTHER);
  assert.match(a, MALL_ID); assert.equal(a, await mallIdOf(env, VIP)); assert.notEqual(a, b);
  assert.ok(!a.includes("a".repeat(6)), "不會把 LINE 的代號露出來");
  assert.notEqual(a, (await sign(env, VIP)).slice(0, 12).toLowerCase(), "跟登入用的簽章不是同一串");
});

test("發布：只有 VIP 可以；沒登入、一般會員、VIP 到期都不行，什麼都不會存", async () => {
  const s = setup({ ["tier:" + GEN]: "member" });
  assert.equal((await s.call("/shop/mall", { doc: DOC() })).status, 401);
  const gen = await s.call("/shop/mall", { doc: DOC() }, GEN);
  assert.deepEqual([gen.status, gen.ok, gen.vip], [403, false, true]); assert.match(gen.error, /VIP/);
  const late = setup({ ["tx:" + VIP]: String(Date.now() - 1000) }), out = await late.call("/shop/mall", { doc: DOC() }, VIP);
  assert.equal(out.status, 403, "VIP 到期了也不能發布");
  assert.equal([...s.m.keys(), ...late.m.keys()].filter((k) => k.startsWith("ml")).length, 0);
  const ok = await s.call("/shop/mall", { doc: DOC() }, VIP);
  assert.deepEqual([ok.status, ok.ok, ok.m], [200, true, await mallIdOf(s.env, VIP)]);
  assert.equal((await s.call("/shop/mall", { doc: { store: { name: "  " } } }, VIP)).status, 400, "沒有店名不算一家店");
});

test("存下來的只有客人看得到的：進貨價、公式、利潤、ZOARÉ 的代號硬塞也進不來", async () => {
  const s = setup(), d = DOC();
  Object.assign(d.items[0], { cost: 120, profit: 160, g: 150, v: 120, retail: 400, small: 3, itemId: "p9zk3", formulaId: "f-std", pb: 28.5, group: "湊單組 T6", vendor: "某廠商", jan: "4901234567890", priceOverride: 280 });
  Object.assign(d, { formulas: [{ id: "f-std", value: 1.4 }], uid: VIP, sources: [1], plusOnes: [{ who: "別的客人" }] });
  // 名字換個寫法的（costPrice、vendorName…）以前進得來：現在裝潢、尺寸都只收認得的那幾格
  Object.assign(d.look, { cost: 99, costPrice: 120, CostTWD: 1, profitRate: 0.4, vendorName: "某廠商", janCode: "4901234567890", groupId: "T6", retailPrice: 400, pbRate: 28.5, pool: "湊單組 T6",
    inner: { profit: 5, formula: "x", ok: "不認得的也不收" }, list: [{ costJPY: 800, mfrName: "m", itemId: "p9zk3" }] });
  d.items[0].size = { w: 8, h: 12, cost: 7, costPrice: 120, wholesale: 150, supplier: "某廠商", itemId: "p9zk3", also: [{ w: 3, g: 1, unitCost: 99 }] };
  d.items[1].chart = { cols: ["衣長", "胸圍", ""], rows: [{ size: "S", v: [60, 96, 1], cost: 5 }, { size: "M", v: [62, "x"] }, { size: "", v: [1] }, { size: "L", v: [] }], to: [0, 110], profit: 3 };
  const m = (await s.call("/shop/mall", { doc: d }, VIP)).m, saved = s.m.get("ml:" + m), pub = await s.call("/shop/mall?m=" + m);
  for (const bad of ["cost", "Cost", "profit", "retail", "formula", "p9zk3", "f-std", "28.5", "湊單組", "某廠商", "4901234567890", "priceOverride", "plusOnes", "別的客人", "sources", "vendor", "jan", "group", "wholesale", "supplier", "mfr", "不認得的"]) {
    assert.ok(!saved.includes(bad), "存的裡面有 " + bad); assert.ok(!JSON.stringify(pub).includes(bad), "給客人的裡面有 " + bad);
  }
  assert.ok(!JSON.stringify(pub).includes(VIP), "給客人的資料裡不能有店主的 LINE 代號");
  assert.deepEqual(pub.shop.items[0].size, { w: 8, h: 12, also: [{ w: 3 }] });
  assert.equal(pub.shop.items[1].chart, undefined, "欄名有空的：整張表不收（對不上格子）");
  d.items[1].chart.cols = ["衣長", "胸圍"];
  await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual((await s.call("/shop/mall?m=" + m)).shop.items[1].chart, { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }, { size: "M", v: [62, null] }], to: [0, 110] }, "尺寸表的數字要留著");
  assert.deepEqual(Object.keys(pub.shop.look).sort(), ["featured", "notice", "sections", "style", "word"], "裝潢只留認得的那幾格");
  assert.deepEqual([pub.shop.look.style, pub.shop.look.featured, pub.shop.look.sections], ["zine", ["Labc1234"], [{ id: "all", on: true }]]);
  assert.deepEqual(Object.keys(pub.shop.items[0]).sort(), ["clr", "id", "img", "kinds", "left", "line", "name", "notes", "origin", "own", "pool", "price", "promised", "series", "shipText", "size", "sizes", "specs", "stock", "type"]);
  assert.equal(pub.shop.look.notice, "週日結單\n平日晚上回訊息", "公告的換行要留著");
});

test("亂七八糟的內容：欄位照規矩修，壞的商品丟掉，不會整個壞掉", () => {
  const d = fixDoc({ store: { name: "A".repeat(99), open: "yes" }, look: "不是物件", pickups: [{ id: "71 1", name: "x" }, { id: "ok", name: "面交", fee: -5 }, null],
    items: [null, "x", { id: "bad", name: "x", price: 1 }, item("Lok12345", { price: "280", left: "3", promised: -2, img: "javascript:alert(1)", line: "外星", origin: "火星", stock: 9, kinds: [{ label: "顏色", options: ["紅", "紅", "", 5] }, { label: "", options: ["x"] }] }),
      item("Lok12345"), item("Lfree0001", { price: 0 }), item("Lpic00001", { img: "pic:" + "0".repeat(16) }), item("Lrel00001", { img: "/shop/i/ab12" }), item("Lbad00001", { img: "//evil.example/x.png" }), item("Ldata0001", { img: "data:image/svg+xml,<svg onload=alert(1)>" })] });
  assert.equal(d.store.name.length, 30); assert.equal(d.store.open, false); assert.deepEqual(d.look, {});
  assert.deepEqual(d.pickups, [{ id: "ok", name: "面交", fee: 0 }]);
  assert.deepEqual(d.items.map((i) => i.id), ["Lok12345", "Lpic00001", "Lrel00001", "Lbad00001", "Ldata0001"], "代號不對、沒有價格、重複的都不收");
  const a = d.items[0];
  assert.deepEqual([a.price, a.left, a.promised, a.img, a.line, a.origin, a.stock], [280, 3, 0, "", "jp", "jp", "now"]);
  assert.deepEqual(a.kinds, [{ label: "顏色", options: ["紅", "5"] }]);
  assert.deepEqual(d.items.slice(1).map((i) => i.img), ["pic:" + "0".repeat(16), "/shop/i/ab12", "", ""], "圖片只收自己的照片、站內路徑、https");
  assert.equal(fixDoc(null), null); assert.equal(fixDoc({ store: {} }), null);
  assert.equal(fixDoc({ store: { name: "店" }, items: Array.from({ length: 500 }, (_, i) => item("L" + String(i).padStart(6, "0"))) }).items.length, LIMITS.items);
});

test("照片：先只送代號，伺服器沒有才叫 app 送上來；同一張只存一次；別人的網址拿得到圖", async () => {
  const s = setup(), d = DOC(), h = await picId(PIC);
  d.logo = "pic:" + h; d.items[1].img = "pic:" + h;
  const ask = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([ask.ok, ask.need], [true, [h]]);
  assert.equal(s.ops.put, 0, "還沒拿到照片，什麼都不存");
  const done = await s.call("/shop/mall", { doc: d, pics: { [h]: PIC, x: "data:text/html;base64,PGI+" } }, VIP);
  assert.equal(done.need, undefined); assert.equal(s.ops.put, 2, "一張照片＋一份商城");
  const again = await s.call("/shop/mall", { doc: { ...d, deadlineText: "週六" } }, VIP);
  assert.equal(again.need, undefined); assert.equal(s.ops.put, 3, "照片已經有了，不用再送、不用再存");
  const img = await s.call(`/shop/mall/pic?m=${done.m}&h=${h}`);
  assert.deepEqual([img.status, img.type], [200, "image/png"]); assert.match(img.cache, /^private, .*immutable/, "只讓瀏覽器自己留著，不放進公用的快取");
  assert.deepEqual([...img.bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal((await s.call(`/shop/mall/pic?m=${done.m}&h=${"1".repeat(16)}`)).status, 404);
  assert.equal((await s.call(`/shop/mall/pic?m=${done.m}&h=../../o:x`)).status, 404);
  const many = DOC(); many.items = Array.from({ length: LIMITS.pics + 1 }, (_, i) => item("L" + String(i).padStart(6, "0"), { img: "pic:" + String(i).padStart(16, "0") }));
  assert.equal((await s.call("/shop/mall", { doc: many }, VIP)).status, 400, "照片太多");
});

test("內容沒變就不重存（存一次算一次額度）；改了才存", async () => {
  const s = setup();
  const a = await s.call("/shop/mall", { doc: DOC() }, VIP), n = s.ops.put;
  const b = await s.call("/shop/mall", { doc: DOC() }, VIP);
  assert.deepEqual([b.same, b.at, s.ops.put], [true, a.at, n]);
  const d = DOC(); d.items[0].price = 300;
  const c = await s.call("/shop/mall", { doc: d }, VIP);
  assert.equal(c.same, undefined); assert.equal(s.ops.put, n + 1);
});

test("客人打開連結：不用登入就看得到；找不到的、VIP 到期的、被平台暫停的各有各的說法", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const v = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([v.status, v.ok, v.rest, v.shop.store.name, v.shop.items.length], [200, true, undefined, "小美選物", 3]);
  assert.deepEqual((await s.call("/shop/mall?m=" + "z".repeat(12))).status, 404);
  assert.equal((await s.call("/shop/mall?m=<script>")).status, 404);
  s.m.set("tx:" + VIP, String(Date.now() - 1000));                    // VIP 到期
  const rest = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([rest.status, rest.rest, rest.shop.store.name, rest.shop.items], [200, true, "小美選物", undefined], "休息中：只說店名，商品和聯絡方式都不給");
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY() })).status, 403, "休息中不能下單");
  s.m.set("tx:" + VIP, String(Date.now() + 864e5));                   // 續了
  assert.equal((await s.call("/shop/mall?m=" + m)).rest, undefined, "續了自己恢復，不用重新發布");
});

test("客人下單：不用登入；店家收到通知；店家打開 app 拿得到這張單（別人拿不到）", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const r = await s.call("/shop/mall/order", { m, ...BUY({ qty: 2, note: "要包裝" }) });
  assert.deepEqual([r.status, r.ok, r.order.qty, r.order.price, r.order.total, r.order.name, r.left], [200, true, 2, 280, 560, "拉拉熊 串珠吊飾", 3]);
  assert.match(r.order.id, /^M[A-Z2-9]{8}$/);
  assert.deepEqual(r.order.how, { id: "711", name: "7-11 店到店", fee: 60 });
  assert.deepEqual(r.order.store, { name: "小美選物", lineId: "@demo-shop" });
  assert.equal(r.order.contact, undefined, "回給客人的不用再帶他的聯絡方式");
  assert.equal(s.sent.length, 1); assert.equal(s.sent[0].to, VIP);
  assert.match(s.sent[0].text, /小美選物.*新訂單[\s\S]*小晴：拉拉熊 串珠吊飾 ×2　NT\$560/);
  const mine = await s.call("/shop/mall/orders", null, VIP);
  assert.deepEqual([mine.ok, mine.m, mine.orders.length, mine.more], [true, m, 1, false]);
  assert.ok(Math.abs(mine.asOf - Date.now()) < 5000);
  assert.deepEqual({ ...mine.orders[0], id: 0, at: 0 }, { id: 0, p: "Labc1234", name: "拉拉熊 串珠吊飾", pick: "", qty: 2, price: 280, who: "小晴", contact: "@sunny", how: { id: "711", name: "7-11 店到店", fee: 60 }, note: "要包裝", at: 0 });
  assert.equal((await s.call("/shop/mall/orders", null, OTHER)).orders.length, 0, "別的 VIP 看不到這家店的單");
  assert.equal((await s.call("/shop/mall/orders")).status, 401);
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).orders.length, 1, "直接從資料庫列也拿得到");
  // 客人再打開：剩的件數、已經訂走的件數跟著變
  const v = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([v.shop.items[0].left, v.shop.items[0].promised], [3, 2]);
});

test("售價照伺服器存的那一份算，客人自己改數字沒有用；款式、件數、名字、聯絡方式、取貨都要對", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = (more) => s.call("/shop/mall/order", { m, ...BUY(more) });
  const cheap = await buy({ price: 1, total: 1 });
  assert.deepEqual([cheap.order.price, cheap.order.total], [280, 280]);
  for (const [more, why] of [[{ qty: 0 }, /件數/], [{ qty: 100 }, /件數/], [{ qty: "abc" }, /件數/], [{ name: "  " }, /名字/], [{ contact: "ab" }, /LINE ID 或電話/], [{ how: "post" }, /取貨/], [{ how: "" }, /取貨/],
    [{ picks: ["紅"] }, /不用選/], [{ p: "Lkind567" }, /顏色/], [{ p: "Lkind567", picks: ["綠"] }, /顏色/], [{ p: "Lkind567", picks: ["奶茶", "雪白"] }, /顏色/], [{ rid: "短" }, /資料不完整/]]) {
    const r = await buy(more);
    assert.equal(r.status, 400, JSON.stringify(more)); assert.match(r.error, why);
  }
  assert.equal((await buy({ p: "Lgone0000" })).status, 404);
  assert.equal((await s.call("/shop/mall/order", { m: "y".repeat(12), ...BUY() })).status, 404);
  const ok = await buy({ p: "Lkind567", picks: ["雪白"], name: "<b>阿凱</b>\n第二行", contact: "0912-345-678\u200b" });
  assert.deepEqual([ok.status, ok.order.pick], [200, "雪白"]);
  const o = (await s.call("/shop/mall/orders", null, VIP)).orders.at(-1);
  assert.deepEqual([o.who, o.contact, o.pick], ["<b>阿凱</b> 第二行", "0912-345-678", "雪白"], "名字原樣存（畫面是當文字印的），換行和看不到的字元拿掉");
  const big = await handleMallApi(new Request("https://x/shop/mall/order", { method: "POST", body: JSON.stringify({ m, ...BUY({ note: "x".repeat(5000) }) }) }), s.env, s.ctx, s.deps);
  assert.equal(big.status, 413, "太大的直接不收");
  const junk = await handleMallApi(new Request("https://x/shop/mall/order", { method: "POST", body: "不是 JSON" }), s.env, s.ctx, s.deps);
  assert.equal(junk.status, 400);
});

test("還剩幾件：照店家發布的數字，扣掉之後進來、店家還沒收走的單；賣完就擋，不限量的不擋", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = (more) => s.call("/shop/mall/order", { m, ...BUY(more) });
  assert.equal((await buy({ qty: 3 })).left, 2);
  const over = await buy({ qty: 3 });
  assert.deepEqual([over.status, over.left, over.error], [409, 2, "只剩 2 件"]);
  assert.equal((await buy({ qty: 2 })).left, 0);
  const none = await buy();
  assert.deepEqual([none.status, none.left, none.error], [409, 0, "賣完了"]);
  for (let i = 0; i < 3; i++) assert.equal((await buy({ p: "Lfree999", qty: 50 })).left, null, "不限量的一直可以訂");
  // 店家把單收走、重新發布（他那邊的「還剩」已經扣過了）：不會再扣一次
  const got = (await s.call("/shop/mall/orders", null, VIP)).orders.map((o) => o.id), d = DOC();
  d.items[0].left = 0; d.items[0].promised = 5;
  await s.call("/shop/mall", { doc: d, got }, VIP);
  let v = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([v.shop.items[0].left, v.shop.items[0].promised], [0, 5]);
  // 店家補貨了
  d.items[0].left = 4; d.items[0].promised = 0;
  await s.call("/shop/mall", { doc: d, got }, VIP);
  assert.equal((await buy({ qty: 4 })).left, 0);
  v = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([v.shop.items[0].left, v.shop.items[0].promised], [0, 4]);
});

test("同一次送出按了兩下（或網路斷了重送）：只會有一張單", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, b = { m, ...BUY({ qty: 2 }) };
  const a = await s.call("/shop/mall/order", b), again = await s.call("/shop/mall/order", b);
  assert.deepEqual([again.status, again.again, again.order.id], [200, true, a.order.id]);
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).orders.length, 1);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 3, "件數只扣一次");
});

test("兩個客人同時下單：兩張都在（一張單存一筆，不會蓋掉對方）", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const [a, b, c] = await Promise.all([1, 2, 3].map((i) => s.call("/shop/mall/order", { m, ...BUY({ name: "客人" + i, p: "Lfree999" }) })));
  assert.deepEqual([a.ok, b.ok, c.ok], [true, true, true]);
  assert.equal(new Set([a.order.id, b.order.id, c.order.id]).size, 3);
  assert.equal((await s.call("/shop/mall/orders", null, VIP)).orders.length, 3, "摘要也三張都有（店家平常收單看的是摘要）");
  assert.deepEqual((await s.call("/shop/mall/orders?full=1", null, VIP)).orders.map((o) => o.who).sort(), ["客人1", "客人2", "客人3"]);
  await s.call("/shop/mall/order", { m, ...BUY({ name: "客人4", p: "Lfree999" }) });
  assert.equal((await s.call("/shop/mall/orders", null, VIP)).orders.length, 4);
});

test("上限：一家店一天幾張、全部的店一天幾張、同一個網路位址太頻繁，都擋得住，而且說得出原因", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = () => s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  for (let i = 0; i < LIMITS.perDay; i++) assert.equal((await buy()).status, 200, "第 " + (i + 1) + " 張");
  const full = await buy();
  assert.deepEqual([full.status, full.full], [429, true]); assert.match(full.error, /今天的訂單滿了/);
  assert.equal(s.sent.length, 1, "通知一個小時最多一則，不會每張單都傳 LINE");
  // 滿了之後再來的：這台機器記得，連資料庫都不用碰
  const b4 = { ...s.ops };
  assert.equal((await buy()).status, 429);
  assert.deepEqual([s.ops.put - b4.put, s.ops.list - b4.list], [0, 0]);
  // 全部的店加起來：一張單一張號碼牌，數號碼牌
  const g = setup(), gm = (await g.call("/shop/mall", { doc: DOC() }, VIP)).m, day = today();
  for (let i = 0; i < LIMITS.allDay - 1; i++) g.m.set(`mlt:${day}:MX${String(i).padStart(7, "0")}`, "1");
  const last = await g.call("/shop/mall/order", { m: gm, ...BUY() });
  assert.equal(last.status, 200, "還差一張才滿");
  assert.equal(g.keys(`mlt:${day}:`).length, LIMITS.allDay, "這張單自己也拿一張號碼牌");
  const all = await g.call("/shop/mall/order", { m: gm, ...BUY() });
  assert.equal(all.status, 429); assert.match(all.error, /今天下單的人太多了/);
  assert.equal(g.m.get("mlf:" + day), "1", "記一個「今天滿了」，別台機器讀一次就知道");
  const b5 = { ...g.ops };
  assert.equal((await g.call("/shop/mall/order", { m: gm, ...BUY() })).status, 429);
  assert.deepEqual([g.ops.put - b5.put, g.ops.list - b5.list], [0, 0], "滿了之後不再列、不再寫");
  // 剛開機的機器（什麼都不記得）：讀到「今天滿了」就擋，不用列
  forgetMallBooks();
  const b6 = { ...g.ops };
  assert.equal((await g.call("/shop/mall/order", { m: gm, ...BUY() })).status, 429);
  assert.deepEqual([g.ops.put - b6.put, g.ops.list - b6.list], [0, 0]);
  // 同一個網路位址太頻繁（worker 給的那一層說不行）
  const c = setup(), cm = (await c.call("/shop/mall", { doc: DOC() }, VIP)).m;
  c.deps.limit = async () => false;
  const fast = await c.call("/shop/mall/order", { m: cm, ...BUY() });
  assert.equal(fast.status, 429); assert.match(fast.error, /太頻繁/);
});

test("一張單花多少額度：存 3 次（這張單、號碼牌、摘要；有通知店家的那一張多記 1 次），列 2 次（有限量的商品多列 1 次對帳）；客人打開一次都不存、不列", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  let b = { ...s.ops };
  await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list, s.ops.del - b.del], [4, 2, 0], "不限量的（這一張有通知店家）");
  b = { ...s.ops };
  await s.call("/shop/mall/order", { m, ...BUY() });
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list, s.ops.del - b.del], [3, 3, 0], "有限量的");
  // 被擋下來的（賣完了）：讀摘要就知道，不列、不寫
  await s.call("/shop/mall/order", { m, ...BUY({ qty: 4 }) });
  b = { ...s.ops };
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY() })).status, 409);
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list], [0, 0], "賣完了的不花額度");
  b = { ...s.ops };
  await s.call("/shop/mall?m=" + m);
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list], [0, 0]); assert.ok(s.ops.get - b.get <= 5, "店、暫停的記號、店主的會員等級和期限、摘要");
  b = { ...s.ops };
  await s.call("/shop/mall/orders", null, VIP);
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list], [0, 0], "平常拿單不用列資料庫");
});

test("店家關店（open 關掉）：客人看得到店，但不能下單", async () => {
  const s = setup(), d = DOC(); d.store.open = false;
  const m = (await s.call("/shop/mall", { doc: d }, VIP)).m;
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.store.open, false);
  const r = await s.call("/shop/mall/order", { m, ...BUY() });
  assert.deepEqual([r.status, r.rest], [403, true]);
});

test("平台暫停一家店：客人看到休息中、不能下單、店家也不能再發布；恢復之後都正常", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  assert.equal(await setMallOff(s.env, m, true), "小美選物");
  assert.equal((await s.call("/shop/mall?m=" + m)).rest, true);
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY() })).status, 403);
  const pub = await s.call("/shop/mall", { doc: DOC() }, VIP);
  assert.deepEqual([pub.status, pub.off], [403, true]);
  assert.equal(await mallCard(s.env, m, "Labc1234"), null);
  assert.equal(await setMallOff(s.env, m, false), "小美選物");
  assert.equal((await s.call("/shop/mall?m=" + m)).rest, undefined);
  assert.equal(await setMallOff(s.env, "q".repeat(12), true), null);
});

test("不是這裡管的網址回 null（交給原本的商城）；方法不對的說找不到", async () => {
  const s = setup();
  assert.equal(await s.call("/shop/app"), null);
  assert.equal(await s.call("/shop/mallx"), null);
  assert.equal((await s.call("/shop/mall/nothing")).status, 404);
  assert.equal((await handleMallApi(new Request("https://x/shop/mall/orders", { method: "POST", body: "{}" }), s.env, s.ctx, s.deps)).status, 404);
});

test("帳號資料裡有自己的商城代號：只有 VIP 有", async () => {
  const s = setup({ owner: VIP }), deps = { displayName: async () => "小明", lineApi: async () => ({ ok: true }), loadCatalog: async () => [] };
  const app = async (uid) => (await handleAppApi(new Request("https://x/shop/app?t=" + (await s.tok(uid))), s.env, s.ctx, deps)).json();
  assert.equal((await app(VIP)).user.mall, await mallIdOf(s.env, VIP));
  assert.equal((await app(GEN)).user.mall, "");
});

test("連結貼到 LINE 的預覽卡片：顯示那家店、那個商品和售價，不是「ZOARÉ 商城」；找不到就只寫「商店」（不能讓他的客人看到是跟誰批貨）", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  s.env.ASSETS = { fetch: async () => new Response('<html lang="zh-Hant"><head><title>ZOARÉ 商城</title><link href="css/a.css"></head></html>', { headers: { "content-type": "text/html" } }) };
  const page = async (q) => (await serveApp(new Request("https://shop.test/app/" + q), s.env)).text();
  const one = await page(`?m=${m}&p=Labc1234`);
  assert.match(one, /<title>拉拉熊 串珠吊飾｜小美選物<\/title>/); assert.match(one, /og:description" content="NT\$280　點開就能下單"/);
  assert.match(one, /og:image" content="https:\/\/raw\.githubusercontent\.com\/x\/y\/main\/img\/a\.jpg"/); assert.match(one, /noindex/); assert.match(one, /data-live/);
  assert.match(await page(`?m=${m}`), /<title>小美選物<\/title>/);
  assert.match(await page(`?m=${m}&p=Lnope0000`), /<title>小美選物<\/title>/);
  const plain = await page("");
  assert.match(plain, /<title>ZOARÉ 商城<\/title>/); assert.ok(!plain.includes("noindex") && !plain.includes("og:title"));
  for (const q of ["?m=" + "z".repeat(12), "?m=a/b"]) { const none = await page(q); assert.match(none, /<title>商店<\/title>\n<meta name="robots" content="noindex">/); assert.doesNotMatch(none, /ZOARÉ/); }
  // 店名、品名裡有引號、角括號：不會把網頁弄壞
  const d = DOC(); d.store.name = '小美"><script>'; d.items[0].name = "A&B <i>";
  await s.call("/shop/mall", { doc: d }, VIP);
  const odd = await page(`?m=${m}&p=Labc1234`);
  assert.ok(!odd.includes("<script>") && !odd.includes("<i>")); assert.match(odd, /A&amp;B &lt;i&gt;｜小美&quot;&gt;&lt;script&gt;/);
});

test("LINE 選單上面三格：沒切換之前跟原本一樣（不會被重建）；老闆說接新商城才開新 app 的三區", () => {
  assert.deepEqual(menuLinks("https://h", false), [{ label: "IP批發", uri: "https://h/shop" }, { label: "女裝批發", uri: "https://h/women" }, { label: "各國代購", uri: "https://h/daigou" }]);
  assert.deepEqual(menuLinks("https://h", true).map((x) => x.uri), ["https://h/app/?z=jp", "https://h/app/?z=women", "https://h/app/?z=daigou"]);
  assert.equal(menuVersion("v15", false), "v15", "沒切換：版本跟現在線上存的一樣，排程不會動選單");
  assert.notEqual(menuVersion("v15", true), "v15");
  assert.deepEqual(["選單接新商城", "#選單接新商城", " 選單接 新商城 ", "選單接舊商城", "更新選單", "選單接新商城吧", ""].map(menuSwitch), [true, true, true, false, null, null, null]);
});

test("單很多的時候：一次給一批、從舊的開始，app 接著拿，一張都不會漏", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, total = LIMITS.page + 7;
  for (let i = 0; i < total; i++) { const id = "M" + String(i).padStart(8, "0").replace(/\d/g, (c) => "ABCDEFGHJK"[c]), at = 1000 + i; await s.env.SESSIONS.put(`mlo:${m}:${id}`, JSON.stringify({ id, m, p: "Lfree999", name: "不限量的", qty: 1, price: 280, who: "客" + i, contact: "@x" + i, at }), { metadata: { id, p: "Lfree999", qty: 1, at, rid: "rid" + i } }); }
  const a = await s.call("/shop/mall/orders?full=1", null, VIP);
  assert.deepEqual([a.orders.length, a.more, a.orders[0].who], [LIMITS.page, true, "客0"]);
  const b = await s.call("/shop/mall/orders?full=1&after=" + a.orders.at(-1).at, null, VIP);
  assert.deepEqual([b.orders.length, b.more, b.orders.at(-1).who], [7, false, "客" + (total - 1)]);
  assert.equal(new Set([...a.orders, ...b.orders].map((o) => o.id)).size, total);
});

test("店家說「這個時間以前的單都收了」：舊的單不再從還剩幾件裡扣（不然收過的會被扣兩次）", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  await s.call("/shop/mall/order", { m, ...BUY({ qty: 2 }) });
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 3);
  const asOf = (await s.call("/shop/mall/orders?full=1", null, VIP)).asOf, d = DOC();
  d.items[0].left = 3; d.items[0].promised = 2;                       // 店家收進去了，他那邊剩 3
  await s.call("/shop/mall", { doc: d, gotAt: asOf }, VIP);
  let v = await s.call("/shop/mall?m=" + m);
  assert.deepEqual([v.shop.items[0].left, v.shop.items[0].promised], [3, 2]);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ qty: 3 }) })).left, 0, "之後進來的照樣扣");
  // 時間不會被往回調、也不能調到未來
  await s.call("/shop/mall", { doc: { ...d, deadlineText: "x" }, gotAt: 5 }, VIP);
  assert.equal(JSON.parse(s.m.get("ml:" + m)).gotAt, asOf);
  await s.call("/shop/mall", { doc: { ...d, deadlineText: "y" }, gotAt: Date.now() + 9e9 }, VIP);
  assert.ok(JSON.parse(s.m.get("ml:" + m)).gotAt <= Date.now());
});

test("整條接起來（app 的程式＋伺服器的程式）：app 做的那一份存進去、拿出來一個字都沒少；客人下單 → 店家的 app 收進喊單 → 兩邊算的「還剩幾件」一樣", async () => {
  const H = await import("./app/tests/helpers.mjs"); await H.ready();
  const M = await import("./app/js/data/seller.js"), SS = await import("./app/js/data/session.js"), Y = await import("./app/js/data/mallsync.js");
  const { buildDoc, shopOf, docHash } = await import("./app/js/data/malldoc.js"), { shopNow } = await import("./app/js/seller/face.js"), { fixLook } = await import("./app/js/seller/looks.js");
  SS.resetSession(); M.resetSeller(); Y.mallsync.reset(); M.seedSeller(H.NOW); SS.stopDemo(); SS.setTier("vip");
  const liveImg = (it) => String(it.img || "").replace(/^media\/p\//, "/shop/i/");
  const docNow = () => buildDoc(shopNow(), { kindsOf: M.choicesOf, infoOf: M.sized, imgOf: (it) => (it.own ? "" : liveImg(it)) });
  const s = setup(), m = await mallIdOf(s.env, VIP), doc = docNow();
  assert.ok(doc.items.length >= 8 && doc.items.some((x) => x.chart) && doc.items.some((x) => x.size) && doc.items.some((x) => x.kinds.length), "示範的店要有尺寸表、尺寸、款式，這個測試才有意義");
  const pub = await s.call("/shop/mall", { doc, ...Y.gotNow() }, VIP);
  assert.deepEqual([pub.status, pub.ok], [200, true], pub.error);
  // 伺服器存的 → 客人拿到的：跟 app 送的一模一樣（白名單沒有把該給客人看的東西濾掉、改掉）
  const view = await s.call("/shop/mall?m=" + m);
  assert.deepEqual(view.shop.items, doc.items);
  assert.deepEqual(view.shop.store, doc.store); assert.deepEqual(view.shop.pickups, doc.pickups); assert.equal(view.shop.deadlineText, doc.deadlineText);
  assert.deepEqual(view.shop.look, doc.look, "裝潢一樣，客人看到的店面才會跟店家預覽的一樣");
  // 客人那邊的 app 畫得出來：每一款的名字、售價、件數
  const shop = shopOf(view.shop, { picUrl: (h) => "/shop/mall/pic?m=" + m + "&h=" + h, abs: (p) => "https://x" + p, tile: (o) => "tile:" + o.id, fixLook });
  const mine = M.listingsView({ onlyOn: true });
  assert.deepEqual(shop.views.map((v) => [v.listing.id, v.item.name, v.price, v.room.left]), mine.map((v) => [v.listing.id, v.item.name, v.price, v.room.left ?? null]));
  assert.deepEqual(shop.look, fixLook(doc.look));
  // 客人下單（有款式的那一款，要 2 件）
  const v = mine.find((x) => M.choicesOf(x.item).length && x.room.left >= 3), pick = M.choicesOf(v.item)[0].options[0], before = M.stockOf(v.item).left;
  const r = await s.call("/shop/mall/order", { m, ...BUY({ p: v.listing.id, qty: 2, picks: [pick], name: "阿凱", contact: "@kai-test", how: doc.pickups[0].id, note: "要包裝" }) });
  assert.deepEqual([r.status, r.ok, r.order.total, r.left], [200, true, v.price * 2, before - 2], r.error);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items.find((x) => x.id === v.listing.id).left, before - 2, "別的客人馬上看到少 2 件");
  // 店家的 app 收單
  const got = await s.call("/shop/mall/orders?full=1", null, VIP);
  assert.deepEqual(Y.takeOrders(got.orders), { added: 1, lost: 0 }); Y.markFull(got.asOf);
  const p = M.seller.get().plusOnes.find((x) => x.link);
  assert.deepEqual([p.who, p.qty, p.pick, p.price, p.link.contact, p.link.how, p.link.fee, p.link.note], ["阿凱", 2, pick, v.price, "@kai-test", doc.pickups[0].name, doc.pickups[0].fee, "要包裝"]);
  assert.equal(M.stockOf(v.item).left, before - 2, "店家手機上也少 2 件");
  // 收走之後再發布（帶著「收了哪些」）：伺服器不會再扣一次
  const doc2 = docNow(); assert.notEqual(docHash({ doc: doc2, ...Y.gotNow() }), docHash({ doc, gotAt: 0, got: [] }));
  assert.equal((await s.call("/shop/mall", { doc: doc2, ...Y.gotNow() }, VIP)).ok, true);
  const after = (await s.call("/shop/mall?m=" + m)).shop.items.find((x) => x.id === v.listing.id);
  assert.deepEqual([after.left, after.promised], [before - 2, M.stockOf(v.item).promised]);
  // 店家把這筆拿掉（客人不要了）→ 再發布：件數加回來；這團結束 → 記成賣掉，客人看到的還是對的
  M.removePlusOne(p.id);
  assert.equal((await s.call("/shop/mall", { doc: docNow(), ...Y.gotNow() }, VIP)).ok, true);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items.find((x) => x.id === v.listing.id).left, before);
  assert.deepEqual(Y.takeOrders((await s.call("/shop/mall/orders?full=1", null, VIP)).orders), { added: 0, lost: 0 }, "拿掉的不會再跑回來");
});

/* ------------------------------------------------------------------ 很多人同一秒下單 */

test("三百張同時灌進來：同一瞬間只處理幾張，其他的請他等幾秒（不碰資料庫）；通知只傳一則；一路灌到滿，上限一張都不會多", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const burst = (n) => Promise.all(Array.from({ length: n }, (_, i) => s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999", name: "灌" + i }) })));
  let b = { ...s.ops };
  const first = await burst(300), ok = first.filter((r) => r.status === 200), wait = first.filter((r) => r.status === 503);
  assert.equal(ok.length, FLY.mall, "這一瞬間只收這幾張");
  assert.equal(wait.length, 300 - FLY.mall); assert.ok(wait.every((r) => r.busy && /等幾秒再按一次/.test(r.error)));
  assert.ok(s.ops.put - b.put <= FLY.mall * 3 + 1, `寫了 ${s.ops.put - b.put} 次`);
  assert.ok(s.ops.list - b.list <= FLY.mall * 2, `列了 ${s.ops.list - b.list} 次`);
  assert.equal(s.sent.length, 1, "三百張同時進來，店家只收到一則 LINE");
  let got = ok.length;
  for (let i = 0; i < 40 && got < LIMITS.perDay; i++) got += (await burst(50)).filter((r) => r.status === 200).length;
  assert.equal(got, LIMITS.perDay, "剛好收到上限");
  b = { ...s.ops };
  const over = await burst(100);
  assert.ok(over.every((r) => r.status === 429 || r.status === 503)); assert.ok(over.some((r) => r.full));
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list], [0, 0], "滿了之後再灌，一次都不寫、不列");
  assert.equal(s.keys(`mlo:${m}:`).length, LIMITS.perDay); assert.equal(s.keys(`mlt:${today()}:`).length, LIMITS.perDay);
  assert.equal(s.sent.length, 1);
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).orders.length, LIMITS.perDay, "店家全部拿得到");
  assert.equal((await s.call("/shop/mall/orders", null, VIP)).orders.length, LIMITS.perDay, "摘要也是完整的");
});

test("最後一件，兩個客人同一瞬間下單（同一台機器）：只有一個人訂到，另一個看到賣完了，資料庫裡只有一張", async () => {
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m;
  const [a, b] = await Promise.all(["甲", "乙"].map((name) => s.call("/shop/mall/order", { m, ...BUY({ name }) })));
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const lost = a.status === 409 ? a : b;
  assert.deepEqual([lost.left, lost.error], [0, "賣完了"]);
  assert.equal(s.keys(`mlo:${m}:`).length, 1);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 0);
  // 五件、八個人同時各要一件：剛好五個人訂到
  const d5 = DOC(), s5 = setup(), m5 = (await s5.call("/shop/mall", { doc: d5 }, VIP)).m;
  const r5 = await Promise.all(Array.from({ length: 8 }, (_, i) => s5.call("/shop/mall/order", { m: m5, ...BUY({ name: "客" + i }) })));
  assert.equal(r5.filter((r) => r.status === 200).length, 5); assert.equal(r5.filter((r) => r.status === 409).length, 3);
  assert.equal(s5.keys(`mlo:${m5}:`).length, 5);
});

test("最後一件，兩台機器同一瞬間各收到一張：寫完對帳，晚的那一張自己退掉（單、號碼牌、摘要都不留）", async () => {
  const two = await import("./app-mall.js?machine=2");
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m;
  two.forgetMallBooks();
  const [a, b] = await Promise.all([s.call("/shop/mall/order", { m, ...BUY({ name: "甲" }) }), s.call("/shop/mall/order", { m, ...BUY({ name: "乙" }) }, null, two.handleMallApi)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], "兩台機器記憶體不通，還是只成立一張");
  const won = a.status === 200 ? a : b, lost = a.status === 200 ? b : a;
  assert.deepEqual([lost.left, lost.error], [0, "賣完了"]);
  assert.deepEqual(s.keys(`mlo:${m}:`), [`mlo:${m}:${won.order.id}`]);
  assert.deepEqual(s.keys(`mlt:${today()}:`), [`mlt:${today()}:${won.order.id}`]);
  assert.deepEqual(JSON.parse(s.m.get("mlq:" + m)).list.map((e) => e.id), [won.order.id]);
  assert.equal(s.sent.length <= 1, true);
  const mine = await s.call("/shop/mall/orders?full=1", null, VIP);
  assert.deepEqual(mine.orders.map((o) => o.id), [won.order.id]);
  // 不限量的商品：兩台機器各收一張，兩張都在
  const [c, e] = await Promise.all([s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) }), s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) }, null, two.handleMallApi)]);
  assert.deepEqual([c.status, e.status], [200, 200]);
  assert.equal(s.keys(`mlo:${m}:`).length, 3);
});

test("資料庫同一個名字一秒只能寫一次：同一秒的第二張單照樣成立、不會回錯誤；摘要晚一點補上，兩張都在", async () => {
  const s = setup({}, { rate: true, gap: 1100 }), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const t0 = Date.now();
  const a = await s.call("/shop/mall/order", { m, ...BUY({ name: "甲" }) }), b = await s.call("/shop/mall/order", { m, ...BUY({ name: "乙" }) });
  assert.deepEqual([a.status, b.status, b.left], [200, 200, 3]);
  assert.equal(s.ops.refused, 0, "伺服器自己排開，沒有一次是被資料庫擋下來的");
  assert.deepEqual(JSON.parse(s.m.get("mlq:" + m)).list.map((e) => e.id), [a.order.id, b.order.id]);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 3);
  assert.equal((await s.call("/shop/mall/orders", null, VIP)).orders.length, 2);
  assert.ok(Date.now() - t0 < 4000);
});

test("別台機器剛寫過摘要（被資料庫擋下來）：這張單還是成立，摘要等一下再試；店家連按兩次發布也不會出錯", async () => {
  const s = setup({}, { rate: true, gap: 1100 }), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  await s.env.SESSIONS.put("mlq:" + m, JSON.stringify({ at: Date.now(), list: [] }));      // 別台機器剛寫
  const a = await s.call("/shop/mall/order", { m, ...BUY() });
  assert.equal(a.status, 200); assert.equal(s.ops.refused, 1, "第一次寫摘要被擋");
  assert.deepEqual(JSON.parse(s.m.get("mlq:" + m)).list.map((e) => e.id), [a.order.id], "等一下再寫就進去了");
  // 發布：同一秒連發兩次（內容不一樣）
  const d = DOC(); d.deadlineText = "週一 12:00";
  const p1 = await s.call("/shop/mall", { doc: d }, VIP);
  d.deadlineText = "週二 12:00";
  const p2 = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([p1.ok, p2.ok, p2.status], [true, true, 200]);
  assert.equal(JSON.parse(s.m.get("ml:" + m)).pub.deadlineText, "週二 12:00");
});

test("資料庫寫不進去（額度用完、暫時壞掉）：回一句看得懂的話、不會整個出錯；帳本不留假的單，好了之後照常下單", async () => {
  let broken = true;
  const s = setup({}, { fail: (k) => broken && k.startsWith("mlo:") }), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = BUY({ qty: 5 });
  const bad = await s.call("/shop/mall/order", { m, ...buy });
  assert.deepEqual([bad.status, bad.ok], [500, false]); assert.match(bad.error, /沒有送出去，請再按一次/);
  assert.equal(s.keys("mlo:").length + s.keys("mlt:").length, 0, "單和號碼牌都沒留下");
  assert.equal(s.sent.length, 0);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 5, "沒成立的單不會佔掉件數");
  broken = false;
  const good = await s.call("/shop/mall/order", { m, ...buy });
  assert.deepEqual([good.status, good.left, good.again], [200, 0, undefined]);
  // 摘要寫不進去：單照樣成立；店家「全部對一次」的時候補回來
  broken = true;
  const q = setup({}, { fail: (k) => broken && k.startsWith("mlq:") }), qm = (await q.call("/shop/mall", { doc: DOC() }, VIP)).m;
  const o = await q.call("/shop/mall/order", { m: qm, ...BUY() });
  assert.equal(o.status, 200); assert.equal(q.m.get("mlq:" + qm), undefined);
  forgetMallBooks();                                                   // 機器重開，記憶體裡的也沒了
  assert.equal((await q.call("/shop/mall/orders", null, VIP)).orders.length, 0, "摘要沒寫到，平常收單先看不到");
  broken = false;
  assert.equal((await q.call("/shop/mall/orders?full=1", null, VIP)).orders.length, 1, "全部對一次就拿到了");
  assert.deepEqual(JSON.parse(q.m.get("mlq:" + qm)).list.map((e) => e.id), [o.order.id], "順便把摘要補齊");
  assert.equal((await q.call("/shop/mall/orders", null, VIP)).orders.length, 1);
});

test("同一次送出同時到了兩次（連點、或重送剛好撞在一起）：只成立一張，兩邊拿到同一張單", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, b = { m, ...BUY({ qty: 2 }) };
  const [x, y] = await Promise.all([s.call("/shop/mall/order", b), s.call("/shop/mall/order", b)]);
  assert.deepEqual([x.status, y.status], [200, 200]);
  assert.equal(x.order.id, y.order.id); assert.equal([x, y].filter((r) => r.again).length, 1);
  assert.equal(s.keys(`mlo:${m}:`).length, 1);
  assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 3);
  // 機器重開之後重送（記憶體裡沒有了）：從資料庫認得出來，還是同一張，而且告訴他還剩幾件
  forgetMallBooks();
  const z = await s.call("/shop/mall/order", b);
  assert.deepEqual([z.status, z.again, z.order.id, z.left], [200, true, x.order.id, 3]);
});

test("通知店家：一個小時一則；過了一個小時的下一張單再通知", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = () => s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  const a = await buy(); await buy(); await buy();
  assert.equal(s.sent.length, 1);
  // 這台機器忘了、三分鐘過了：資料庫記著「通知過了」，還是不再傳
  const k0 = `mlo:${m}:${a.order.id}`, o0 = JSON.parse(s.m.get(k0));
  await s.env.SESSIONS.put(k0, JSON.stringify({ ...o0, at: Date.now() - 10 * 60000 }), { metadata: { id: o0.id, p: o0.p, qty: o0.qty, at: Date.now() - 10 * 60000, rid: o0.rid, n: 1 } });
  forgetMallBooks(); await buy();
  assert.equal(s.sent.length, 1, "十分鐘前通知過了");
  // 把第一張單搬到 61 分鐘前（它是發過通知的那一張）；「通知過了」的紀錄一小時後自己會消失
  const k = `mlo:${m}:${a.order.id}`, old = Date.now() - 61 * 60000, o = JSON.parse(s.m.get(k));
  await s.env.SESSIONS.put(k, JSON.stringify({ ...o, at: old }), { metadata: { id: o.id, p: o.p, qty: o.qty, at: old, rid: o.rid, n: 1 } });
  s.m.delete("mln:" + m); forgetMallBooks();
  await buy();
  assert.equal(s.sent.length, 2, "超過一個小時沒通知過了");
  await buy();
  assert.equal(s.sent.length, 2);
});

test("發布超過上限的款數：回來的數字說得出放了幾款、少了幾款；壞掉的照片、不是字的代號都不收", async () => {
  const s = setup(), d = DOC();
  d.items = Array.from({ length: LIMITS.items + 30 }, (_, i) => item("L" + String(i).padStart(5, "0")));
  const r = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([r.ok, r.kept, r.cut, r.max], [true, LIMITS.items, 30, LIMITS.items]);
  assert.equal((await s.call("/shop/mall?m=" + r.m)).shop.items.length, LIMITS.items);
  const same = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([same.same, same.cut], [true, 30], "內容沒變的時候也照樣告訴他");
  // 代號是陣列（改過的 app 硬塞）：那一款不收
  const odd = DOC(); odd.items[0].id = ["Labc1234"]; odd.items[1].seed = ["own-abc12"];
  const o = await s.call("/shop/mall", { doc: odd, got: [["MAAAAAAAA"], "MBBBBBBBB"] }, VIP);
  assert.deepEqual([o.kept, o.cut], [2, 1]);
  const kept = JSON.parse(s.m.get("ml:" + o.m));
  assert.deepEqual([kept.pub.items.map((x) => typeof x.id), kept.pub.items[0].seed, kept.got], [["string", "string"], undefined, ["MBBBBBBBB"]]);
  // 照片：內容解不開的不收（當作沒送，會再跟 app 要一次）；存進去的一定開得出來
  for (const bad of ["data:image/png;base64,A", "data:image/png;base64,AAA=A", "data:image/png;base64,AAAAA===", "data:image/gif;base64,AAAA", "data:text/html;base64,AAAA"]) assert.equal(goodPic(bad, LIMITS.pic), false, bad);
  assert.equal(goodPic(PIC, LIMITS.pic), true); assert.equal(goodPic(PIC, 20), false);
  const bad = "data:image/png;base64,A", pd = DOC(); pd.logo = "pic:" + (await picId(bad));
  const need = await s.call("/shop/mall", { doc: pd, pics: { a: bad } }, VIP);
  assert.deepEqual(need.need, [await picId(bad)]);
  s.m.set(`mlp:${need.m}:${await picId(bad)}`, bad);                    // 就算資料庫裡真的有一張壞的
  const got = await s.call(`/shop/mall/pic?m=${need.m}&h=${await picId(bad)}`);
  assert.equal(got.status, 404, "回找不到，不會整個出錯");
});

test("下單的欄位要是字：名字、聯絡方式塞數字或陣列都不收", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  for (const [more, field] of [[{ name: 0 }, "name"], [{ name: ["小晴"] }, "name"], [{ contact: 912345678 }, "contact"], [{ contact: { a: 1 } }, "contact"]]) {
    const r = await s.call("/shop/mall/order", { m, ...BUY(more) });
    assert.deepEqual([r.status, r.field], [400, field], JSON.stringify(more));
  }
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: ["Labc1234"] }) })).status, 404);
  assert.equal((await s.call("/shop/mall/order", { m: [m], ...BUY() })).status, 404);
  assert.equal(s.keys("mlo:").length, 0);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("已經成立的單重送一次（回覆在半路不見了）：落在哪一台機器都拿到原本那一張，不會被說成賣完了、滿了、太頻繁", async () => {
  const two = await import("./app-mall.js?machine=2");
  const d = DOC(); d.items[0].left = 1; d.items[1].left = 5;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m;
  two.forgetMallBooks();
  // 最後一件
  const one = { m, ...BUY() }, first = await s.call("/shop/mall/order", one);
  assert.deepEqual([first.status, first.left], [200, 0]);
  const far = await s.call("/shop/mall/order", one, null, two.handleMallApi);
  assert.deepEqual([far.status, far.again, far.order.id, far.left], [200, true, first.order.id, 0], "別台機器：原本那一張");
  const near = await s.call("/shop/mall/order", one);
  assert.deepEqual([near.status, near.again, near.order.id, near.left], [200, true, first.order.id, 0], "同一台機器：原本那一張，也說得出還剩幾件");
  assert.equal(s.keys(`mlo:${m}:`).length, 1, "還是只有一張");
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY() }, null, two.handleMallApi)).status, 409, "別的客人才是賣完了");
  // 剩 5 件訂 3 件：重送不會變成「只剩 2 件」
  const three = { m, ...BUY({ p: "Lkind567", qty: 3, picks: ["奶茶"] }) }, a = await s.call("/shop/mall/order", three), b = await s.call("/shop/mall/order", three, null, two.handleMallApi);
  assert.deepEqual([a.status, a.left, b.status, b.again, b.left, b.order.id], [200, 2, 200, true, 2, a.order.id]);
  // 這台機器已經忘了、摘要也還沒寫到（剛開機的機器）：列出來一樣認得
  forgetMallBooks(); s.m.delete("mlq:" + m);
  const cold = await s.call("/shop/mall/order", three);
  assert.deepEqual([cold.status, cold.again, cold.order.id], [200, true, a.order.id]);
  assert.equal(s.keys(`mlo:${m}:`).length, 2);
});

test("今天第 60 張（剛好滿）的單重送：拿到原本那一張，不是「今天的訂單滿了」；太頻繁的限制也不會算到重送頭上", async () => {
  const two = await import("./app-mall.js?machine=2");
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  two.forgetMallBooks();
  let last = null, r = null;
  for (let i = 0; i < LIMITS.perDay; i++) { last = { m, ...BUY({ p: "Lfree999" }) }; r = await s.call("/shop/mall/order", last); assert.equal(r.status, 200); }
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 429, "第 61 張：滿了（這台機器也記住滿了）");
  for (const api of [handleMallApi, two.handleMallApi]) {
    const re = await s.call("/shop/mall/order", last, null, api);
    assert.deepEqual([re.status, re.again, re.order.id], [200, true, r.order.id]);
  }
  assert.equal(s.keys(`mlo:${m}:`).length, LIMITS.perDay);
  // 同一個網路位址太頻繁：重送的不算次數
  const c = setup(), cm = (await c.call("/shop/mall", { doc: DOC() }, VIP)).m;
  let n = 0; c.deps.limit = async () => ++n <= 1;
  const mine = { m: cm, ...BUY({ p: "Lfree999" }) };
  assert.equal((await c.call("/shop/mall/order", mine)).status, 200);
  const re = await c.call("/shop/mall/order", mine);
  assert.deepEqual([re.status, re.again, n], [200, true, 1], "重送：認得，沒有多算一次");
  const next = await c.call("/shop/mall/order", { m: cm, ...BUY({ p: "Lfree999" }) });
  assert.equal(next.status, 429); assert.match(next.error, /太頻繁/);
});

test("單號是從送出代號算出來的：同一次送出同時落在兩台機器，寫的是同一筆（一張單、一張號碼牌）；跟別人的單號撞到就換下一個", async () => {
  const two = await import("./app-mall.js?machine=2");
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m;
  two.forgetMallBooks();
  const free = { m, ...BUY({ p: "Lfree999" }) };
  const [x, y] = await Promise.all([s.call("/shop/mall/order", free), s.call("/shop/mall/order", free, null, two.handleMallApi)]);
  assert.deepEqual([x.status, y.status, x.order.id], [200, 200, y.order.id]);
  assert.deepEqual([s.keys(`mlo:${m}:`).length, s.keys(`mlt:${today()}:`).length], [1, 1]);
  const lastOne = { m, ...BUY() };
  const [p, q] = await Promise.all([s.call("/shop/mall/order", lastOne), s.call("/shop/mall/order", lastOne, null, two.handleMallApi)]);
  assert.deepEqual([p.status, q.status, p.order.id], [200, 200, q.order.id], "最後一件、同一次送出到了兩台機器：兩邊都說成立，而且是同一張");
  assert.equal(s.keys(`mlo:${m}:`).length, 2);
  assert.deepEqual((await orderIds(s.env, m, free.rid))[0], x.order.id, "單號算得出來，而且每次都一樣");
  // 撞號：別人的單剛好用掉了第一個候選單號
  const mine = { m, ...BUY({ p: "Lfree999" }) }, ids = await orderIds(s.env, m, mine.rid), other = { id: ids[0], m, p: "Lfree999", name: "不限量的", pick: "", qty: 1, price: 280, total: 280, who: "別人", contact: "@other", how: null, note: "", at: Date.now() - 5000, rid: "someone-else-1" };
  s.m.set(`mlo:${m}:${ids[0]}`, JSON.stringify(other)); s.meta.set(`mlo:${m}:${ids[0]}`, { id: ids[0], p: "Lfree999", qty: 1, at: other.at, rid: other.rid });
  const got = await s.call("/shop/mall/order", mine);
  assert.deepEqual([got.status, got.again, got.order.id], [200, undefined, ids[1]], "換下一個單號，不會蓋掉別人的單，也不會被當成重送");
  assert.equal(JSON.parse(s.m.get(`mlo:${m}:${ids[0]}`)).who, "別人");
  const re = await s.call("/shop/mall/order", mine);
  assert.deepEqual([re.status, re.again, re.order.id], [200, true, ids[1]]);
});

test("平台暫停不會被店家的發布蓋掉：正在發布的時候暫停、發布時讀不到舊資料、店的內容過期後再發布，暫停都還在；恢復之後才能再開", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  // 店家的發布寫到一半（寫得慢），老闆按了暫停。等它真的開始寫了才按（不靠「等 10 毫秒」：電腦忙的時候它還沒走到那裡）
  let writing;
  const began = new Promise((r) => { writing = r; });
  s.hook.delayPut = (k) => { if (k !== "ml:" + m) return 0; writing(); return 40; };
  const going = s.call("/shop/mall", { doc: { ...DOC(), deadlineText: "改了" } }, VIP);
  await began;
  assert.equal(await setMallOff(s.env, m, true), "小美選物");
  await going;
  s.hook.delayPut = null;
  assert.equal(JSON.parse(s.m.get("ml:" + m)).pub.deadlineText, "改了", "那一次發布照樣寫進去了");
  assert.equal((await s.call("/shop/mall?m=" + m)).rest, true, "可是店還是暫停的");
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY() })).status, 403);
  // 發布的時候資料庫剛好讀不到：不能當成「沒有舊資料」就寫過去
  s.hook.failGet = (k) => k === "ml:" + m || k === "mlb:" + m;
  const blind = await s.call("/shop/mall", { doc: { ...DOC(), deadlineText: "再改" } }, VIP);
  assert.deepEqual([blind.status, blind.busy], [503, true]);
  s.hook.failGet = null;
  assert.equal(JSON.parse(s.m.get("ml:" + m)).pub.deadlineText, "改了");
  // 店的內容放到過期了（四個月沒動）：暫停的記號不會跟著過期
  s.m.delete("ml:" + m);
  const late = await s.call("/shop/mall", { doc: DOC() }, VIP);
  assert.deepEqual([late.status, late.off], [403, true]);
  assert.equal(await setMallOff(s.env, m, false), "", "內容已經沒有了也解得開");
  assert.equal(await setMallOff(s.env, m, false), null, "沒有暫停、也沒有這家店：找不到");
  assert.equal((await s.call("/shop/mall", { doc: DOC() }, VIP)).status, 200);
  assert.equal((await s.call("/shop/mall?m=" + m)).rest, undefined);
});

test("照片：被平台暫停的店拿不到照片；店家拿掉的照片，伺服器上那一份過兩分鐘也刪掉", async () => {
  const s = setup(), d = DOC(), h = await picId(PIC);
  d.logo = "pic:" + h;
  const m = (await s.call("/shop/mall", { doc: d, pics: { [h]: PIC } }, VIP)).m, url = `/shop/mall/pic?m=${m}&h=${h}`;
  assert.equal((await s.call(url)).status, 200);
  await setMallOff(s.env, m, true);
  const gone = await s.call(url);
  assert.deepEqual([gone.status, gone.cache], [404, "no-store"], "暫停：照片也不給");
  await setMallOff(s.env, m, false);
  assert.equal((await s.call(url)).status, 200, "恢復：照片還在，不用重傳");
  // 店家把招牌的照片拿掉再發布
  d.logo = "";
  const off = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([off.status, off.tidy], [200, true], "請 app 過幾分鐘再送一次，好把照片刪掉");
  assert.deepEqual(s.keys("mlp:"), [`mlp:${m}:${h}`], "剛拿掉的先留兩分鐘（他可能馬上放回來、或別的機房還照舊資料走）");
  assert.equal((await s.call("/shop/mall", { doc: d }, VIP)).same, true, "兩分鐘內再送：內容一樣，不用存");
  later(s, m, 3 * 60e3);
  const tidy = await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual([tidy.ok, tidy.same, tidy.tidy], [true, undefined, undefined], "內容一樣也要存一次：把照片從名單拿掉");
  assert.deepEqual(s.keys("mlp:"), [], "伺服器上那一份刪掉了");
  assert.equal((await s.call(url)).status, 404);
  assert.equal((await s.call("/shop/mall", { doc: d }, VIP)).same, true, "刪完之後就跟平常一樣");
  // 再放回去：伺服器會叫 app 重新送上來
  d.logo = "pic:" + h;
  assert.deepEqual((await s.call("/shop/mall", { doc: d }, VIP)).need, [h]);
});

test("資料庫暫時讀不到：不會說「找不到這家店」；下單回「請再按一次」（app 留著同一個送出代號）；只有摘要讀不到的話照常開店、照常下單", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  for (const bad of [(k) => k === "ml:" + m, (k) => k === "mlb:" + m, (k) => k.startsWith("tier:")]) {
    s.hook.failGet = bad;
    const v = await s.call("/shop/mall?m=" + m);
    assert.deepEqual([v.status, v.busy, v.gone], [503, true, undefined]);
    const o = await s.call("/shop/mall/order", { m, ...BUY() });
    assert.deepEqual([o.status, o.gone, o.rest], [500, undefined, undefined]); assert.match(o.error, /再按一次/);
  }
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).status, 200);
  s.hook.failGet = (k) => k === "mlq:" + m;
  assert.equal((await s.call("/shop/mall/orders", null, VIP)).status, 503, "店家收單：讀不到就說等一下，不會當成沒有新單");
  assert.equal(s.keys("mlo:").length, 0, "讀不到的時候什麼都沒寫");
  // 只有摘要讀不到：摘要本來就只是省額度用的，店照開、單照收
  assert.equal((await s.call("/shop/mall?m=" + m)).status, 200);
  const ok = await s.call("/shop/mall/order", { m, ...BUY() });
  assert.deepEqual([ok.status, ok.left], [200, 4]);
  s.hook.failGet = null;
  // 讀單子內容的時候出錯：店家收單回「等一下」，不是整個壞掉
  s.hook.failGet = (k) => k.startsWith("mlo:");
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).status, 503);
  s.hook.failGet = null;
  assert.equal((await s.call("/shop/mall/orders?full=1", null, VIP)).orders.length, 1);
});

test("請求送到一半就不見了（寫入永遠沒回來）：不會一直佔著「正在處理」的位子，也不會一直佔著庫存", async () => {
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m, was = FLY.stuck;
  try {
    FLY.stuck = 80;
    s.hook.hangPut = (k) => k.startsWith("mlo:");
    const lost = { m, ...BUY() };
    for (let i = 0; i < FLY.mall; i++) s.fire("/shop/mall/order", i ? { m, ...BUY({ p: "Lfree999" }) } : lost);
    await sleep(20);
    assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 503, "八張都卡著的時候：請他等幾秒");
    await sleep(100);
    s.hook.hangPut = null;
    const next = await s.call("/shop/mall/order", { m, ...BUY() });
    assert.deepEqual([next.status, next.left], [200, 0], "過了時間：位子空出來了，最後一件也沒有被卡住的那張佔走");
    const again = await s.call("/shop/mall/order", lost);
    assert.equal(again.status, 409, "卡住的那張單重送：它其實沒成立，現在賣完了");
    assert.equal(s.keys(`mlo:${m}:`).length, 1);
  } finally { FLY.stuck = was; }
});

test("兩台機器搶同一個商品，輸的那張退掉之後：贏的那台機器寫摘要時不會把輸的那張也寫進去（不然會一直顯示賣完）", async () => {
  const two = await import("./app-mall.js?machine=2"), three = await import("./app-mall.js?machine=3");
  const s = setup({}, { rate: true, gap: 60 }), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  two.forgetMallBooks(); three.forgetMallBooks();
  const meet = together(); let n = 0; s.hook.delayPut = (k) => (k.startsWith("mlq:") ? (n++ === 0 ? 40 : 0) : meet(k));      // 兩張一定撞在一起；贏的那台第一次寫摘要慢一點，讓它排在輸的後面
  const [a, b] = await Promise.all([s.call("/shop/mall/order", { m, ...BUY({ qty: 3 }) }), s.call("/shop/mall/order", { m, ...BUY({ qty: 3 }) }, null, two.handleMallApi)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  await sleep(1150);
  await s.call("/shop/mall?m=" + m);
  s.hook.delayPut = null;
  const won = a.status === 200 ? a : b;
  assert.deepEqual(s.keys(`mlo:${m}:`), [`mlo:${m}:${won.order.id}`]);
  assert.deepEqual(JSON.parse(s.m.get("mlq:" + m)).list.map((e) => e.id), [won.order.id], "摘要裡只有成立的那一張");
  const v = await s.call("/shop/mall?m=" + m, null, null, three.handleMallApi);
  assert.equal(v.shop.items[0].left, 2, "第三台機器看摘要：還剩 2 件");
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ qty: 2 }) }, null, three.handleMallApi)).status, 200);
});

test("這張單沒寫進去（資料庫出錯）：別張單因為它才看到的「今天滿了」不會留著；本來要通知店家的是它，下一張成立的單補通知", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  for (let i = 0; i < LIMITS.perDay - 1; i++) assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 200);
  let failed = 0; s.hook.failGet = null;
  const put = s.env.SESSIONS.put;
  // 第 60 張的寫入慢一點才失敗：這段時間同時進來的第 61 張會看到「滿了」
  s.env.SESSIONS.put = (k, v, o) => (k.startsWith("mlo:") && failed++ === 0 ? new Promise((_, no) => setTimeout(() => no(new Error("KV PUT failed: 500")), 40)) : put(k, v, o));
  const A = { m, ...BUY({ p: "Lfree999" }) };
  const pa = s.call("/shop/mall/order", A);
  await sleep(15);
  const [ra, rb] = await Promise.all([pa, s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })]);
  assert.deepEqual([ra.status, rb.status], [500, 429], "第 60 張沒寫進去；同時來的第 61 張被擋");
  const again = await s.call("/shop/mall/order", A);
  assert.equal(again.status, 200, "第 60 張再按一次：成立（不會被剛剛那個「滿了」的記號擋住）");
  assert.equal(s.keys(`mlo:${m}:`).length, LIMITS.perDay);
  // 通知：會發通知的那一張寫失敗，同時成立的另一張補通知
  const t = setup(), tm = (await t.call("/shop/mall", { doc: DOC() }, VIP)).m, tput = t.env.SESSIONS.put;
  let once = 0;
  t.env.SESSIONS.put = (k, v, o) => (k.startsWith("mlo:") && once++ === 0 ? Promise.reject(new Error("KV PUT failed: 500")) : new Promise((r) => setTimeout(r, 15)).then(() => tput(k, v, o)));
  const [fa, fb] = await Promise.all([t.call("/shop/mall/order", { m: tm, ...BUY({ p: "Lfree999" }) }), t.call("/shop/mall/order", { m: tm, ...BUY() })]);
  assert.deepEqual([fa.status, fb.status].sort(), [200, 500], "先寫的那一張失敗（電腦忙的時候，兩張誰先寫不一定）");
  assert.equal(t.sent.length, 1, "成立的那一張有通知到店家");
});

test("已經成立的單重送：就算這時候店休息了、商品下架了、太頻繁、今天滿了、賣完了，回的都是原本那一張，不會說成沒訂到", async () => {
  const s = setup(), d = DOC(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m, b = { m, ...BUY({ p: "Lfree999" }) };
  const first = await s.call("/shop/mall/order", b);
  assert.equal(first.status, 200);
  const same = async (why, ctx = {}) => {
    forgetMallBooks();                                              // 記憶體裡沒有了（別台機器、機器重開）
    Object.assign(s.deps, ctx.deps || {});
    const r = await s.call("/shop/mall/order", b);
    assert.deepEqual([r.status, r.again, r.order && r.order.id, r.changed], [200, true, first.order.id, undefined], why);
    return r;
  };
  s.m.delete("mlq:" + m);                                           // 摘要裡也沒有（剛好漏記）：只能照單號直接找
  // 太頻繁
  await same("太頻繁", { deps: { limit: async () => false } }); delete s.deps.limit;
  // 全部的店今天滿了
  s.m.set("mlf:" + new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10), "1");
  await same("全部滿了"); assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 429, "新的單照樣擋");
  for (const k of s.keys("mlf:")) s.m.delete(k);
  // 店休息、商品下架、款式改了
  const off = DOC(); off.store.open = false; await s.call("/shop/mall", { doc: off }, VIP);
  await same("店休息"); assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 403);
  const gone = DOC(); gone.items = gone.items.filter((x) => x.id !== "Lfree999"); await s.call("/shop/mall", { doc: gone }, VIP);
  assert.equal((await same("商品下架")).left, 0); assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 404);
  const kinds = DOC(); kinds.items.find((x) => x.id === "Lfree999").kinds = [{ label: "顏色", options: ["紅", "藍"] }]; await s.call("/shop/mall", { doc: kinds }, VIP);
  await same("款式改了"); assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 400);
  // 賣完了
  const none = DOC(); none.items.find((x) => x.id === "Lfree999").left = 0; await s.call("/shop/mall", { doc: none }, VIP);
  await same("賣完了"); assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 409);
  assert.equal(s.keys("mlo:").length, 1);
  // 那一筆剛好讀不到：不確定，請他再按一次（500，app 留著同一個送出代號），不能說「賣完了」
  forgetMallBooks(); s.hook.failGet = (k) => k.startsWith("mlo:");
  const bad = await s.call("/shop/mall/order", b);
  assert.deepEqual([bad.status, bad.busy], [500, true]);
});

test("重送的時候改了件數或聯絡方式：回原本那一張，並說「跟這次填的不一樣」；沒成立過的，改了再送就是照新的收", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, b = { m, ...BUY({ qty: 2 }) };
  const first = await s.call("/shop/mall/order", b);
  assert.equal(first.changed, undefined);
  for (const more of [{ qty: 1 }, { contact: "0999-888-777" }, { name: "別的名字" }, { note: "要包裝" }]) {
    const r = await s.call("/shop/mall/order", { ...b, ...more });
    assert.deepEqual([r.status, r.again, r.changed, r.order.id, r.order.qty], [200, true, true, first.order.id, 2], JSON.stringify(more));
  }
  assert.equal(s.keys("mlo:").length, 1);
  // 只剩 3 件，先要 4 件：不行；改成 3 件用同一個代號再送：收，只有一張
  const c = { m, ...BUY({ qty: 4 }) }, no = await s.call("/shop/mall/order", c), yes = await s.call("/shop/mall/order", { ...c, qty: 3 });
  assert.deepEqual([no.status, no.left, yes.status, yes.again, yes.left], [409, 3, 200, undefined, 0]);
});

test("兩台機器搶輸、退掉的那張，改成剩下的件數用同一個代號再送：照樣成立，店家也看得到", async () => {
  const two = await import("./app-mall.js?machine=2"), s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  two.forgetMallBooks();
  const A = { m, ...BUY({ qty: 3 }) }, B = { m, ...BUY({ qty: 3 }) };
  s.hook.delayPut = together();              // 兩邊都看到「還有 3 件」才寫：寫完再對一次，其中一張退掉
  const [a, b] = await Promise.all([s.call("/shop/mall/order", A), s.call("/shop/mall/order", B, null, two.handleMallApi)]);
  s.hook.delayPut = null;
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const lostA = a.status === 409, api = lostA ? undefined : two.handleMallApi, body = lostA ? A : B;
  assert.equal((lostA ? a : b).fresh, true, "收了又退掉：請 app 換一個新的送出代號"); assert.equal((lostA ? b : a).fresh, undefined);
  const again = await s.call("/shop/mall/order", body, null, api);
  assert.equal(again.status, 409, "件數沒改：還是賣完了，不會說成有訂到"); assert.equal(again.fresh, undefined, "一開始就不收的不用換");
  await sleep(3);
  const less = await s.call("/shop/mall/order", { ...body, qty: 2 }, null, api);
  assert.deepEqual([less.status, less.again, less.left], [200, undefined, 0]);
  const got = await s.call("/shop/mall/orders?full=1", null, VIP, api);
  assert.deepEqual(got.orders.map((o) => o.qty).sort(), [2, 3]);
  assert.equal((await s.call("/shop/mall?m=" + m, null, null, api)).shop.items[0].left, 0);
});

test("這台機器退掉的單，同一個代號改了件數、在另一台機器成立：這台也認得那是新的一張，不會一直當成退掉的", async () => {
  const two = await import("./app-mall.js?machine=2"), s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  two.forgetMallBooks();
  const A = { m, ...BUY({ qty: 3 }) }, B = { m, ...BUY({ qty: 3 }) };
  s.hook.delayPut = together();
  const [a, b] = await Promise.all([s.call("/shop/mall/order", A), s.call("/shop/mall/order", B, null, two.handleMallApi)]);
  s.hook.delayPut = null; assert.equal((a.status === 409 ? a : b).fresh, true);
  const lostA = a.status === 409, here = lostA ? undefined : two.handleMallApi, there = lostA ? two.handleMallApi : undefined, body = lostA ? A : B;
  await sleep(3);
  assert.equal((await s.call("/shop/mall/order", { ...body, qty: 1 }, null, there)).status, 200, "另一台收了 1 件");
  const got = await s.call("/shop/mall/orders?full=1", null, VIP, here);
  assert.deepEqual(got.orders.map((o) => o.qty).sort(), [1, 3], "退過單的這台，店家收單也看得到那一張");
  assert.equal((await s.call("/shop/mall?m=" + m, null, null, here)).shop.items[0].left, 1);
  assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ qty: 2 }) }, null, here)).left, 1, "只剩 1 件：不會多賣");
  const re = await s.call("/shop/mall/order", { ...body, qty: 1 }, null, here); assert.deepEqual([re.status, re.again], [200, true]);
});

test("要通知店家的那張單卡住了：後面成立的單照樣通知，而且只有一則；同一瞬間好幾張也只有一則", async () => {
  const was = FLY.stuck;
  try {
    FLY.stuck = 80;
    const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = () => s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
    let n = 0; s.hook.hangPut = (k) => k.startsWith("mlo:") && n++ === 0;
    s.fire("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });              // 本來要通知的是它，可是永遠寫不完
    await sleep(15);
    const [b1, b2, b3] = await Promise.all([buy(), buy(), buy()]);
    assert.deepEqual([b1.status, b2.status, b3.status], [200, 200, 200]);
    assert.equal(s.sent.length, 1, "三張同時成立：一則");
    await buy(); await sleep(100); await buy();
    assert.equal(s.sent.length, 1);
  } finally { FLY.stuck = was; }
});

test("寫得很慢（超過一分鐘）才好的單：空出來的最後一件已經給了別人，慢的那張自己退掉，不會賣出兩件", async () => {
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m, was = FLY.stuck;
  try {
    FLY.stuck = 60;
    let n = 0; s.hook.delayPut = (k) => (k.startsWith("mlo:") && n++ === 0 ? 200 : 0);
    const slow = s.call("/shop/mall/order", { m, ...BUY({ name: "慢的" }) });
    await sleep(100);
    const quick = await s.call("/shop/mall/order", { m, ...BUY({ name: "快的" }) });
    assert.deepEqual([quick.status, quick.left], [200, 0]);
    const late = await slow;
    assert.deepEqual([late.status, late.left], [409, 0]);
    assert.deepEqual(s.keys(`mlo:${m}:`), [`mlo:${m}:${quick.order.id}`]);
    assert.equal((await s.call("/shop/mall?m=" + m)).shop.items[0].left, 0);
    // 沒有人搶的話：慢歸慢，照樣成立
    n = 0; s.hook.delayPut = (k) => (k.startsWith("mlo:") && n++ === 0 ? 100 : 0);
    const alone = await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999", name: "慢的" }) });
    assert.equal(alone.status, 200);
  } finally { FLY.stuck = was; }
});

test("發布完馬上再發布，讀到的還是舊的那一份：先不寫、請 app 等幾秒再送（不會以為內容沒變就跳過）；拿掉又放回來的照片還在", async () => {
  const s = setup(), h = await picId(PIC), A = DOC(), B = DOC();
  A.logo = "pic:" + h; B.deadlineText = "改過的";
  const a = await s.call("/shop/mall", { doc: A, pics: { [h]: PIC } }, VIP), k = "ml:" + a.m, old = s.m.get(k);
  await sleep(3);
  const b = await s.call("/shop/mall", { doc: B, seen: a.at }, VIP);
  assert.ok(b.ok && b.at > a.at);
  // 馬上改回來（跟第一次一模一樣），可是這個機房讀到的還是第一次那一份
  const get = s.env.SESSIONS.get; let stale = true;
  s.env.SESSIONS.get = async (x) => (stale && x === k ? old : get(x));
  const c = await s.call("/shop/mall", { doc: A, seen: b.at }, VIP);
  assert.deepEqual([c.status, c.busy, c.same], [503, true, undefined]); assert.match(c.error, /等幾秒再試/);
  assert.equal(JSON.parse(s.m.get(k)).pub.deadlineText, "改過的", "沒有寫");
  stale = false;
  const done = await s.call("/shop/mall", { doc: A, seen: b.at }, VIP);
  assert.ok(done.ok && !done.need && !done.tidy, "看得到最新的之後：照片還在，不用重新送，也不會被刪"); assert.equal((await s.call(`/shop/mall/pic?m=${a.m}&h=${h}`)).status, 200);
  // 沒帶、亂帶、帶很久以前的：照常
  for (const seen of [undefined, "abc", -5, Date.now() + 9e8, 5]) assert.equal((await s.call("/shop/mall", { doc: A, seen }, VIP)).same, true, String(seen));
});

/* ---------- 第三輪複查 ---------- */
test("通知店家：LINE 沒收（額度用完、暫時壞掉）就不算通知過，過幾秒再試一次；還是不收，下一張單馬上補；收了才算", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, buy = () => s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  s.hook.noLine = true;
  const a = await buy();
  assert.equal(a.status, 200, "通知沒傳成，單照樣成立");
  assert.deepEqual(s.keys("mln:"), [], "沒有記成通知過了");
  // 這台機器知道剛剛那張沒傳成：下一張單馬上補，之後一小時內不再傳
  s.hook.noLine = false;
  await buy(); assert.equal(s.sent.length, 1, "下一張單馬上補"); assert.equal(s.keys("mln:").length, 1);
  await buy(); assert.equal(s.sent.length, 1);
  // 換一台機器：只看得到標籤，三分鐘內以為有人正在通知，先不傳
  s.sent.length = 0; s.m.delete(s.keys("mln:")[0]); forgetMallBooks();
  await buy();
  assert.equal(s.sent.length, 0, "三分鐘內：看標籤以為有人正在通知，先不傳");
  // 三分鐘過了還沒有「通知過了」的紀錄
  for (const k of s.keys(`mlo:${m}:`)) s.meta.set(k, { ...s.meta.get(k), at: s.meta.get(k).at - 4 * 60e3 });
  forgetMallBooks();
  await buy();
  assert.equal(s.sent.length, 1, "補傳"); assert.equal(s.keys("mln:").length, 1);
  await buy(); assert.equal(s.sent.length, 1);
});
test("要通知店家的那張單，存好之後請求就斷了：同一張重送會補通知（只補一次）；沒重送的話，三分鐘後的下一張單補", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, A = { m, ...BUY({ p: "Lfree999" }) };
  await s.call("/shop/mall/order", A);
  assert.equal(s.sent.length, 1);
  // 變成「單在、可是沒有人通知過」
  const lost = (ms) => { s.sent.length = 0; s.m.delete("mln:" + m); for (const k of s.keys(`mlo:${m}:`)) { const o = JSON.parse(s.m.get(k)); o.at -= ms; s.m.set(k, JSON.stringify(o)); s.meta.set(k, { ...s.meta.get(k), at: o.at }); } forgetMallBooks(); };
  lost(5e3);
  assert.equal((await s.call("/shop/mall/order", A)).again, true); assert.equal(s.sent.length, 0, "才五秒：原本那個請求可能正在通知");
  lost(30e3);
  assert.equal((await s.call("/shop/mall/order", A)).again, true); assert.equal(s.sent.length, 1, "半分鐘了還沒有紀錄：補");
  assert.equal((await s.call("/shop/mall/order", A)).again, true); forgetMallBooks(); assert.equal((await s.call("/shop/mall/order", A)).again, true);
  assert.equal(s.sent.length, 1, "補過就不再補");
  lost(4 * 60e3);
  await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  assert.equal(s.sent.length, 1, "沒重送：下一張單補");
});
test("下單是交給 waitUntil 做的：客人的網路斷了、頁面關了，單還是會存好、店家還是會收到通知", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, jobs = [];
  s.hook.delayPut = (k) => (k.startsWith("mlo:") ? 20 : 0);
  handleMallApi(new Request("https://x/shop/mall/order", { method: "POST", body: JSON.stringify({ m, ...BUY() }) }), s.env, { waitUntil: (p) => jobs.push(p) }, s.deps).catch(() => {});      // 沒有人在等它的回應
  await sleep(5);
  assert.ok(jobs.length >= 1, "還在寫的時候就已經交出去了");
  while (jobs.length) await Promise.all(jobs.splice(0));
  assert.equal(s.keys(`mlo:${m}:`).length, 1); assert.equal(s.sent.length, 1);
});
test("號碼牌寫不進去、寫完對帳的那一次列不出來（或等太久）：單照樣成立，店家照樣收到通知", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  s.deps.patience = 30;
  s.hook.hangPut = (k) => k.startsWith("mlt:");
  const list = s.env.SESSIONS.list; let n = 0;
  s.env.SESSIONS.list = (o) => (o.prefix.startsWith("mlo:") && s.keys(`mlo:${m}:`).length && n++ === 0 ? new Promise(() => {}) : list(o));
  const t0 = Date.now(), jobs = s.ctx.waitUntil; s.ctx.waitUntil = (p) => { jobs(Promise.race([p, sleep(200)])); };        // 永遠不會好的那一個不等
  const a = await s.call("/shop/mall/order", { m, ...BUY() });
  assert.equal(a.status, 200); assert.ok(n >= 1, "真的有卡住"); assert.ok(Date.now() - t0 < 1500);
  assert.equal(s.sent.length, 1);
});
test("同一次送出的第一個請求還在寫，第二個又到了：請他等一下，不會跟他說「賣完了」（賣完的是他自己那一件）", async () => {
  for (const gap of [0, 20]) {      // 第二個早一點到、晚一點到
    const d = DOC(); d.items[0].left = 1;
    const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m, A = { m, ...BUY() };
    s.hook.delayPut = (k) => (k.startsWith("mlo:") ? 60 : 0);
    const first = s.call("/shop/mall/order", A);
    await sleep(gap);
    const second = await s.call("/shop/mall/order", A);
    // 第一個寫好了＝回那一張；還沒寫好＝500「還在送出」（app 看到 500 會留著同一個代號）。電腦忙不忙會碰到不同的那一種，兩種都對
    assert.ok(second.status === 200 || (second.status === 500 && second.busy), `第二個：${second.status} ${second.error || ""}`); assert.ok(!/賣完|剩/.test(second.error || ""));
    const other = await s.call("/shop/mall/order", { m, ...BUY() });
    assert.equal(other.status, 409, "別人的才是賣完了");
    assert.equal((await first).status, 200);
    const third = await s.call("/shop/mall/order", A);
    assert.deepEqual([third.status, third.again], [200, true]); assert.equal(s.keys(`mlo:${m}:`).length, 1);
  }
});
test("寫得很慢的那一次，客人已經用同一個代號重送、而且成立了：晚到的不會把成立的那張蓋掉、也不會刪掉", async () => {
  const was = FLY.stuck;
  try {
    FLY.stuck = 60;
    for (const how of ["寫進去了", "最後失敗"]) {
      const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, rid = "rslowslow1";
      let n = 0; const put = s.env.SESSIONS.put;
      s.env.SESSIONS.put = async (k, v, o) => {
        if (k.startsWith("mlo:") && n++ === 0) { await sleep(160); if (how === "最後失敗") throw new Error("KV PUT failed: 500"); }
        return put(k, v, o);
      };
      const slow = s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999", qty: 1, rid }) });
      await sleep(100);
      const quick = await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999", qty: 3, rid }) });
      assert.deepEqual([quick.status, quick.order.qty], [200, 3], "重送的那一次改成 3 件，成立了");
      const late = await slow, kept = s.keys(`mlo:${m}:`);
      assert.deepEqual(kept, [`mlo:${m}:${quick.order.id}`], how);
      assert.equal(JSON.parse(s.m.get(kept[0])).qty, 3, how + "：還是 3 件的那一張"); assert.equal(s.meta.get(kept[0]).qty, 3);
      assert.equal(s.keys(`mlt:${today()}:`).length, 1, how + "：號碼牌也還在");
      if (how === "寫進去了") assert.deepEqual([late.status, late.again, late.order.qty], [200, true, 3], "回的也是成立的那一張");
      else assert.equal(late.status, 500);
      assert.equal((await s.call("/shop/mall/orders", null, VIP)).orders[0].qty, 3);
    }
  } finally { FLY.stuck = was; }
});
test("今天滿了是因為一張後來退掉的單：退掉之後馬上收得到下一張，不用等十分鐘", async () => {
  const d = DOC(); d.items[0].left = 1;
  const s = setup(), m = (await s.call("/shop/mall", { doc: d }, VIP)).m, two = await import("./app-mall.js?machine=2");
  two.forgetMallBooks();
  for (let i = 0; i < LIMITS.perDay - 2; i++) assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) })).status, 200);
  // 兩台機器搶最後一件；輸的那一台在對帳的時候又來了一張單，它會看到「滿了」
  const list = s.env.SESSIONS.list; let slow = false;
  s.env.SESSIONS.list = async (o) => { const w = slow && o.prefix.startsWith("mlo:"), r = await list(o); if (w) await sleep(60); return r; };
  const meet = together(); s.hook.delayPut = (k) => { const w = meet(k); if (w) w.then(() => { slow = true; }); return w; };
  const A = s.call("/shop/mall/order", { m, ...BUY() }); await sleep(3);
  const B = s.call("/shop/mall/order", { m, ...BUY() }, null, two.handleMallApi); await sleep(25);
  s.hook.delayPut = null;
  const during = [await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) }), await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) }, null, two.handleMallApi)];
  const [a, b] = await Promise.all([A, B]); slow = false;
  assert.deepEqual([a.status, b.status].sort(), [200, 409]); assert.ok(during.every((r) => r.status === 200 || r.status === 429));
  const loser = a.status === 409 ? handleMallApi : two.handleMallApi;
  if (s.keys(`mlo:${m}:`).length < LIMITS.perDay) assert.equal((await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) }, null, loser)).status, 200, "退掉的那台機器馬上收得到");
  assert.equal(s.keys(`mlo:${m}:`).length, LIMITS.perDay);
  // 別台機器記的「滿了」：最後一張是剛剛才來的，只記一分鐘（它可能會退掉）；最後一張是很久以前的，就記久一點，不用一直查
  const now = Date.now, rows = (ago) => Array.from({ length: LIMITS.perDay }, (_, i) => [`M${String(i).padStart(8, "C").replace(/0/g, "A").replace(/1/g, "B")}`, "Lfree999", 1, now() - ago - (LIMITS.perDay - i) * 1000, "r" + String(i).padStart(9, "0")]);
  for (const [ago, wait, ok] of [[1000, 90e3, true], [600e3, 90e3, false]]) {
    const t = setup(), tm = (await t.call("/shop/mall", { doc: DOC() }, VIP)).m;
    for (const [id, p, qty, at, rid] of rows(ago)) await t.env.SESSIONS.put(`mlo:${tm}:${id}`, JSON.stringify({ id, m: tm, p, qty, at, rid, who: "x" }), { metadata: { id, p, qty, at, rid } });
    assert.equal((await t.call("/shop/mall/order", { m: tm, ...BUY({ p: "Lfree999" }) })).status, 429);
    const last = t.keys(`mlo:${tm}:`).pop(); t.m.delete(last); t.meta.delete(last); t.m.delete("mlq:" + tm);            // 退掉了一張
    try { Date.now = () => now() + wait; assert.equal((await t.call("/shop/mall/order", { m: tm, ...BUY({ p: "Lfree999" }) })).status, ok ? 200 : 429, `最後一張是 ${ago / 1000} 秒前的`); } finally { Date.now = now; }
  }
});
test("老闆才停掉一分鐘內就恢復：就算讀到的還是「沒有暫停」，記號也會真的刪掉", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m, get = s.env.SESSIONS.get;
  await setMallOff(s.env, m, true);
  s.env.SESSIONS.get = async (k) => (k === "mlb:" + m ? null : get(k));          // 這個機房還沒看到剛剛的暫停
  await setMallOff(s.env, m, false);
  s.env.SESSIONS.get = get;
  assert.deepEqual(s.keys("mlb:"), []); assert.equal((await s.call("/shop/mall?m=" + m)).status, 200);
});
test("上一次送出去沒收到回應（unsure）：內容看起來一樣也要存，因為這裡讀到的可能是更早的那一份", async () => {
  const s = setup(), A = DOC(), a = await s.call("/shop/mall", { doc: A }, VIP), puts = () => s.ops.put;
  let b = puts(); assert.equal((await s.call("/shop/mall", { doc: A, seen: a.at }, VIP)).same, true); assert.equal(puts(), b);
  b = puts(); const u = await s.call("/shop/mall", { doc: A, seen: a.at, unsure: true }, VIP);
  assert.deepEqual([u.ok, u.same, puts() - b], [true, undefined, 1]);
});
test("店家照舊資料發布：剛拿掉的照片不會不見（網路上那一份還用得到的照片，永遠拿得到）", async () => {
  const s = setup(), h = await picId(PIC), A = DOC(), B = DOC(); A.logo = "pic:" + h; B.deadlineText = "改過的";
  const a = await s.call("/shop/mall", { doc: A, pics: { [h]: PIC } }, VIP), k = "ml:" + a.m, old = s.m.get(k), get = s.env.SESSIONS.get;
  await s.call("/shop/mall", { doc: B, seen: a.at }, VIP);
  // 手機沒收到上一個回應，所以 seen 還是更早的；這個機房讀到的也是更早的那一份
  s.env.SESSIONS.get = async (x) => (x === k ? old : get(x));
  const c = await s.call("/shop/mall", { doc: A, seen: a.at, unsure: true }, VIP);
  s.env.SESSIONS.get = get;
  assert.ok(c.ok && !c.need);
  const shop = (await s.call("/shop/mall?m=" + a.m)).shop;
  assert.equal(shop.logo, "pic:" + h); assert.equal((await s.call(`/shop/mall/pic?m=${a.m}&h=${h}`)).status, 200, "招牌的照片打得開");
});
test("同一個人有兩份（兩支手機、兩個瀏覽器）：別的那一份比較新，這一份送來的先不收、說清楚；他說要換才換；客人看不到是哪一份", async () => {
  const s = setup(), A = DOC(), B = DOC(); B.store.name = "新手機的店"; const one = "copyone111", two = "copytwo222";
  const a = await s.call("/shop/mall", { doc: A, by: one }, VIP); assert.ok(a.ok);
  await sleep(3);
  // 新手機第一次發布：網路上有舊手機的那一份 → 先問
  const ask = await s.call("/shop/mall", { doc: B, by: two }, VIP);
  assert.deepEqual([ask.status, ask.ok, ask.other, ask.at], [409, false, true, a.at]); assert.match(ask.error, /另一支手機/);
  assert.equal((await s.call("/shop/mall?m=" + a.m)).shop.store.name, "小美選物", "沒有動到");
  const over = await s.call("/shop/mall", { doc: B, by: two, over: true }, VIP); assert.ok(over.ok);
  assert.equal((await s.call("/shop/mall?m=" + a.m)).shop.store.name, "新手機的店");
  // 舊手機打開來（送一樣的、改過的都一樣）：不會蓋回去
  for (const doc of [A, { ...A, deadlineText: "舊手機改的" }]) { const r = await s.call("/shop/mall", { doc, by: one, seen: a.at }, VIP); assert.deepEqual([r.status, r.other], [409, true]); }
  assert.equal((await s.call("/shop/mall?m=" + a.m)).shop.store.name, "新手機的店");
  // 新手機自己繼續改：照常
  await sleep(3); assert.ok((await s.call("/shop/mall", { doc: { ...B, deadlineText: "改" }, by: two, seen: over.at }, VIP)).ok);
  // 舊手機說要換回來
  const back = await s.call("/shop/mall", { doc: A, by: one, seen: a.at, over: true }, VIP); assert.ok(back.ok && !back.same);
  assert.equal((await s.call("/shop/mall?m=" + a.m)).shop.store.name, "小美選物");
  assert.ok(!JSON.stringify(await s.call("/shop/mall?m=" + a.m)).includes(one), "代號不給客人看");
  // 沒帶代號、亂帶的：照常收（不會擋住）
  for (const by of [undefined, "", 5, "X!", "a".repeat(40)]) assert.ok((await s.call("/shop/mall", { doc: A, by }, VIP)).ok, String(by));
});
