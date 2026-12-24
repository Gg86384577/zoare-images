// VIP 自己的商城（給他的客人看的那一面）：發布、客人打開、客人下單、店家拿單、平台暫停
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMallApi, mallIdOf, picId, fixDoc, setMallOff, mallCard, forgetMallBooks, goodPic, LIMITS, FLY, MALL_ID } from "./app-mall.js";
import { serveApp, handleAppApi } from "./app-live.js";
import { sign } from "./shop.js";
import { menuLinks, menuVersion, menuSwitch } from "./line-menu.js";

const VIP = "U" + "a".repeat(32), GEN = "U" + "b".repeat(32), OTHER = "U" + "c".repeat(32);
const PIC = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/**
 * 假的資料庫：會數讀寫次數，list 會帶 metadata（跟 Cloudflare 的一樣）。
 * rate＝學真的資料庫「同一個名字一秒只能寫一次」（第二次會丟錯誤）；fail(名字)＝這個名字寫不進去；gap＝伺服器等多久再寫同一個名字（測試預設不等）
 * 每次 setup 都把伺服器記在記憶體裡的東西清掉（真的機器重開也是這樣）
 */
function setup(extra = {}, { rate = false, fail = null, gap = 0 } = {}) {
  forgetMallBooks();
  const m = new Map(Object.entries({ ["tier:" + VIP]: "vip", ["tx:" + VIP]: String(Date.now() + 20 * 864e5), ["tier:" + OTHER]: "vip", ["tier:" + GEN]: "member", ...extra })), meta = new Map(), ops = { get: 0, put: 0, list: 0, del: 0, refused: 0 }, last = new Map();
  const env = { LINE_CHANNEL_SECRET: "test", SESSIONS: {
    get: async (k) => { ops.get++; return Array.isArray(k) ? new Map(k.map((x) => [x, m.get(x) ?? null])) : m.get(k) ?? null; },
    put: async (k, v, o = {}) => {
      ops.put++;
      if ((fail && fail(k)) || (rate && Date.now() - (last.get(k) || 0) < 1000)) { ops.refused++; throw new Error("KV PUT failed: 429 Too Many Requests"); }
      last.set(k, Date.now()); m.set(k, String(v)); if (o.metadata) meta.set(k, o.metadata); else meta.delete(k);
    },
    delete: async (k) => { ops.del++; m.delete(k); meta.delete(k); },
    list: async ({ prefix }) => { ops.list++; return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: meta.get(name) })), list_complete: true }; },
  } };
  const sent = [], jobs = [], ctx = { waitUntil: (p) => jobs.push(p) };
  const deps = { lineApi: async (e, path, body) => { sent.push({ to: body.to, text: body.messages[0].text }); return { ok: true }; }, gap };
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
  return { m, env, ops, sent, deps, ctx, call, tok, keys };
}
const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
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
  d.look.cost = 99; d.look.inner = { profit: 5, formula: "x", ok: "留著" };
  d.items[0].size = { w: 8, h: 12, cost: 7, also: [{ w: 3, g: 1 }] };
  d.items[1].chart = { cols: ["衣長", "胸圍", ""], rows: [{ size: "S", v: [60, 96, 1], cost: 5 }, { size: "M", v: [62, "x"] }, { size: "", v: [1] }, { size: "L", v: [] }], to: [0, 110], profit: 3 };
  const m = (await s.call("/shop/mall", { doc: d }, VIP)).m, saved = s.m.get("ml:" + m), pub = await s.call("/shop/mall?m=" + m);
  for (const bad of ["cost", "profit", "retail", "formula", "p9zk3", "f-std", "28.5", "湊單組", "某廠商", "4901234567890", "priceOverride", "plusOnes", "別的客人", "sources"]) {
    assert.ok(!saved.includes(bad), "存的裡面有 " + bad); assert.ok(!JSON.stringify(pub).includes(bad), "給客人的裡面有 " + bad);
  }
  assert.ok(!JSON.stringify(pub).includes(VIP), "給客人的資料裡不能有店主的 LINE 代號");
  assert.deepEqual(pub.shop.items[0].size, { w: 8, h: 12, also: [{ w: 3 }] });
  assert.equal(pub.shop.items[1].chart, undefined, "欄名有空的：整張表不收（對不上格子）");
  d.items[1].chart.cols = ["衣長", "胸圍"];
  await s.call("/shop/mall", { doc: d }, VIP);
  assert.deepEqual((await s.call("/shop/mall?m=" + m)).shop.items[1].chart, { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }, { size: "M", v: [62, null] }], to: [0, 110] }, "尺寸表的數字要留著");
  assert.equal(pub.shop.look.inner.ok, "留著");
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
  assert.deepEqual([img.status, img.type], [200, "image/png"]); assert.match(img.cache, /immutable/);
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

test("一張單花多少額度：存 3 次（這張單、號碼牌、摘要），列 2 次（有限量的商品多列 1 次對帳）；客人打開一次都不存、不列", async () => {
  const s = setup(), m = (await s.call("/shop/mall", { doc: DOC() }, VIP)).m;
  let b = { ...s.ops };
  await s.call("/shop/mall/order", { m, ...BUY({ p: "Lfree999" }) });
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list, s.ops.del - b.del], [3, 2, 0], "不限量的");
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
  assert.deepEqual([s.ops.put - b.put, s.ops.list - b.list], [0, 0]); assert.ok(s.ops.get - b.get <= 4);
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

test("連結貼到 LINE 的預覽卡片：顯示那家店、那個商品和售價，不是「ZOARÉ 商城」；休息中或找不到就照原本的", async () => {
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
  assert.match(await page("?m=" + "z".repeat(12)), /<title>ZOARÉ 商城<\/title>\n<meta name="robots" content="noindex">/);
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
  assert.ok(s.ops.put - b.put <= FLY.mall * 3, `寫了 ${s.ops.put - b.put} 次`);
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
  // 把第一張單搬到 61 分鐘前（它是發過通知的那一張）
  const k = `mlo:${m}:${a.order.id}`, old = Date.now() - 61 * 60000, o = JSON.parse(s.m.get(k));
  await s.env.SESSIONS.put(k, JSON.stringify({ ...o, at: old }), { metadata: { id: o.id, p: o.p, qty: o.qty, at: old, rid: o.rid, n: 1 } });
  forgetMallBooks();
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
