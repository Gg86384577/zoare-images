// 我的商城 → 每個商品的連結：發布出去的那一份只有客人看得到的東西；客人從連結下的單收進來不會重複、不會漏，還剩幾件跟著對
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NOW, FORBIDDEN, SIMPLIFIED, ready } from "./helpers.mjs";
import * as C from "../js/data/catalog.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import * as Y from "../js/data/mallsync.js";
import { buildDoc, shopOf, pubItem, fixDim, docHash, orderRows } from "../js/data/malldoc.js";
import { sizeOf } from "../js/data/size.js";
import { shopNow } from "../js/seller/face.js";

await ready();
beforeEach(() => { S.resetSession(); M.resetSeller(); Y.mallsync.reset(); M.seedSeller(NOW); S.stopDemo(); });

/** 跟 live/mall.js 發布的時候同一個做法（照片的代號這裡用假的；示範商品的圖是相對路徑，換成正式版那種站內路徑） */
const liveImg = (it) => String(it.img || "").replace(/^media\/p\//, "/shop/i/");
const docNow = () => buildDoc(shopNow(), { kindsOf: M.choicesOf, infoOf: M.sized, logo: "", cover: "",
  imgOf: (it) => (it.own ? (it.hasPic ? "pic:" + "a".repeat(16) : "") : /^(https:\/\/|\/(?!\/))/.test(liveImg(it)) ? liveImg(it) : "") });
const ITEM_KEYS = ["id", "name", "price", "left", "promised", "line", "own", "origin", "stock", "pool", "clr", "type", "series", "shipText", "img", "seed", "kinds", "notes", "specs", "sizes", "size", "chart", "sizeBy"];
const oid = (n) => "M" + String(n).padStart(8, "2").replace(/[01]/g, (c) => "AB"[c]);
const order = (n, p, more = {}) => ({ id: oid(n), p, name: "商品", pick: "", qty: 1, price: 300, who: "小晴", contact: "@sunny-demo", how: { id: "711", name: "7-11 店到店", fee: 60 }, note: "", at: NOW + n * 1000, ...more });

test("發布出去的那一份：只有白名單上的欄位，店裡每一款在賣的都在，暫停、下架的不在", () => {
  const doc = docNow(), views = M.listingsView({ onlyOn: true });
  assert.deepEqual(Object.keys(doc).sort(), ["cover", "deadlineText", "items", "logo", "look", "pickups", "store"]);
  assert.deepEqual(Object.keys(doc.store).sort(), ["intro", "lineId", "name", "open"]);
  for (const p of doc.pickups) assert.deepEqual(Object.keys(p).sort(), ["fee", "id", "name"]);
  assert.equal(doc.items.length, views.length); assert.ok(doc.items.length >= 8);
  for (const it of doc.items) {
    for (const k of Object.keys(it)) assert.ok(ITEM_KEYS.includes(k), `多了一格「${k}」`);
    const v = views.find((x) => x.listing.id === it.id);
    assert.ok(v, "代號是上架的代號"); assert.equal(it.name, v.item.name); assert.equal(it.price, v.price);
    assert.equal(it.left, v.room.left ?? null); assert.equal(it.promised, v.room.promised || 0);
    assert.ok(it.own || !("seed" in it), "只有自己的商品帶小卡用的代號");
    for (const k of it.kinds) assert.deepEqual(Object.keys(k).sort(), ["label", "options"]);
  }
  // 暫停一款、下架一款：都不會出去
  const [a, b] = views; M.toggleListing(a.listing.id); M.unlist(b.listing.id);
  const ids = docNow().items.map((x) => x.id);
  assert.ok(!ids.includes(a.listing.id) && !ids.includes(b.listing.id)); assert.equal(ids.length, views.length - 2);
});

test("不會帶出去的：進貨價、公式、利潤、手續費、ZOARÉ 的商品代號、湊單組、批發條件、平台設定", () => {
  const doc = docNow(), text = JSON.stringify(doc), s = M.seller.get();
  for (const v of M.listingsView({ onlyOn: true })) {
    if (!v.item.own) { assert.ok(!text.includes(`"${v.item.id}"`), `ZOARÉ 的代號 ${v.item.id} 不該出去`); if (v.item.pool && typeof v.item.pool === "string") assert.ok(!text.includes(v.item.pool)); }
    assert.ok(!text.includes(v.listing.formulaId), "公式的代號");
  }
  for (const f of s.formulas) assert.ok(!text.includes(`"${f.name}"`), `公式「${f.name}」`);
  for (const k of ["cost", "formula", "profit", "fee\":{", "rate", "markup", "platforms", "priceOverride", "itemId", "minQty", "unit", "caseQty", "vendor", "jan", "retail", "msrp", "wholesale"]) assert.ok(!new RegExp(`"${k}`, "i").test(text), `不該有「${k}」`);
  assert.ok(!FORBIDDEN.test(text), "講到成本、匯率的字：" + (FORBIDDEN.exec(text) || [])[0]);
  assert.ok(!SIMPLIFIED.test(text), "簡體字：" + (SIMPLIFIED.exec(text) || [])[0]);
  assert.ok(!/起批|一箱|入數|箱入/.test(text), "批發條件是店家自己看的，不給他的客人");
  // 主打記的是商品的代號，出去的時候換成上架的代號（對不到的拿掉）
  const on = new Set(doc.items.map((x) => x.id));
  assert.ok(doc.look.featured.length > 0); for (const id of doc.look.featured) assert.ok(on.has(id) || M.getListing(id), id);
  // 店家自己量的尺寸可以出去（那是給客人看的）；賣完的不列款式
  const own = doc.items.find((x) => x.own && x.size); assert.ok(own && own.size.h > 0);
});

test("一款商品：款式照店家手上有的；賣完了就不列款式（不能選）；衣服的尺寸排成表", () => {
  const views = M.listingsView({ onlyOn: true }), withKinds = views.find((v) => M.choicesOf(v.item).length);
  const a = pubItem(withKinds, { kinds: M.choicesOf(withKinds.item), info: M.sized(withKinds.item) });
  assert.deepEqual(a.kinds, M.choicesOf(withKinds.item).map((k) => ({ label: k.label, options: [...k.options] })));
  const soldOut = buildDoc({ ...shopNow(), views: [{ ...withKinds, room: { ...withKinds.room, left: 0 } }] }, { kindsOf: M.choicesOf, infoOf: M.sized }).items[0];
  assert.deepEqual(soldOut.kinds, []); assert.equal(soldOut.left, 0);
  for (const v of views) { const it = pubItem(v, { info: M.sized(v.item) }); if (it.chart) { assert.ok(Array.isArray(it.chart.cols) && Array.isArray(it.chart.rows)); assert.ok(!it.specs.some((x) => /^尺寸：/.test(x)), "有尺寸表就不再重複寫一行尺寸"); } }
});

test("客人那邊畫得出一樣的店：品名、售價、還剩幾件、款式都跟店家手上的一樣", () => {
  const doc = JSON.parse(JSON.stringify(docNow())), mine = M.listingsView({ onlyOn: true });
  const shop = shopOf(doc, { picUrl: (h) => `https://x.test/pic/${h}`, abs: (p) => "https://x.test" + p, tile: (o) => `tile:${o.id}`, fixLook: (x) => x });
  assert.deepEqual(shop.store, { name: "小美選物", lineId: "@demo-shop", intro: shopNow().store.intro, open: true });
  assert.equal(shop.views.length, mine.length);
  for (const v of shop.views) {
    const m = mine.find((x) => x.listing.id === v.listing.id);
    assert.deepEqual([v.item.name, v.price, v.room.left, v.room.promised], [m.item.name, m.price, m.room.left ?? null, m.room.promised || 0]);
    assert.equal(v.item.id, v.listing.id, "客人那邊商品的代號就是上架的代號");
    assert.deepEqual(v.kinds, M.choicesOf(m.item).map((k) => ({ label: k.label, options: k.options.map(String) })));
    assert.ok(v.item.img, `${v.item.name} 要有圖`);
    if (!m.item.own) assert.equal(v.item.img, "https://x.test" + liveImg(m.item), "站內的圖接上網站的位址");
    if (m.item.own && !m.item.hasPic) assert.equal(v.item.img, `tile:${m.item.id}`, "沒放照片的自己的商品：小卡的顏色跟店家看到的一樣");
    // 尺寸：客人那邊讀到的跟店家手上的一樣
    assert.deepEqual(sizeOf(v.item) ? fixDim(sizeOf(v.item)) : null, fixDim(sizeOf(M.sized(m.item))), v.item.name);
  }
  assert.deepEqual(shop.pickups.map((p) => [p.id, p.name, p.fee]), shopNow().pickups.filter((p) => p.on !== false).map((p) => [p.id, p.name, p.fee]));
  // 自己拍的照片、站內的圖
  const one = shopOf({ store: { name: "x", open: true }, items: [{ id: "L1", name: "a", price: 10, img: "pic:abcd", own: true }, { id: "L2", name: "b", price: 10, img: "/shop/i/abc.jpg" }, { id: "L3", name: "c", price: 10, img: "https://raw.githubusercontent.com/x/y/z.jpg" }], logo: "pic:ffff" },
    { picUrl: (h) => "PIC/" + h, abs: (p) => "ABS" + p });
  assert.deepEqual(one.views.map((v) => v.item.img), ["PIC/abcd", "ABS/shop/i/abc.jpg", "https://raw.githubusercontent.com/x/y/z.jpg"]); assert.equal(one.logo, "PIC/ffff");
});

test("伺服器給的東西壞掉、被亂改：畫得出來的照畫，壞的丟掉，不會整個壞", () => {
  for (const bad of [null, undefined, 5, "x", [], {}, { items: "x" }, { items: [null, 5, "a", {}, { id: 1, name: "a", price: 5 }, { id: "L1", name: "", price: 5 }, { id: "L1", name: "a", price: -1 }, { id: "L1", name: "a", price: "9" }] }]) {
    const s = shopOf(bad); assert.deepEqual(s.views, []); assert.deepEqual(s.store, { name: "", lineId: "", intro: "", open: false }); assert.deepEqual(s.pickups, []);
  }
  const s = shopOf({ store: { name: 5, open: "yes" }, pickups: [null, { id: "a" }, { id: "a", name: "面交", fee: "x" }], items: [{ id: "L1", name: "a", price: 10, left: -3, promised: "x", kinds: [null, { label: "色" }, { label: "色", options: [1, 2] }], notes: "x", specs: [1], size: { w: "8", h: 1e9, also: "x" }, chart: "x", sizes: 5 }] });
  assert.equal(s.store.open, false); assert.deepEqual(s.pickups, [{ id: "a", name: "面交", fee: 0, on: true }]);
  assert.deepEqual(s.views[0].room, { left: 0, promised: 0 }); assert.deepEqual(s.views[0].kinds, [{ label: "色", options: ["1", "2"] }]);
  assert.deepEqual([s.views[0].notes, s.views[0].specs, s.views[0].item.sizes], [[], ["1"], []]); assert.ok(!("dim" in s.views[0].item) && !("chart" in s.views[0].item));
  for (const x of [null, 5, "a", [], { w: "8" }, { w: -1 }, { w: 1e6 }, { box: "x" }, { also: [null, 5] }]) assert.equal(fixDim(x), null, JSON.stringify(x));
  assert.deepEqual(fixDim({ w: 8, d: 6, h: 12, fit: true, foot: 1, box: [9, "x", 7, 3, 2], also: [{ w: 3, also: [{ w: 1 }] }], evil: "<b>" }), { w: 8, d: 6, h: 12, fit: true, box: [9, 7, 3], also: [{ w: 3 }] });
});

test("內容的指紋：一樣就一樣（不用重新發布），改了一個字就不一樣", () => {
  const a = docNow(), b = docNow();
  assert.equal(docHash(a), docHash(b)); assert.match(docHash(a), /^[a-z0-9]+$/);
  M.updateStore({ intro: "換一句介紹" }); assert.notEqual(docHash(docNow()), docHash(a));
  const v = M.listingsView({ onlyOn: true })[0]; M.setPrice(v.listing.id, v.price + 10); const c = docNow();
  assert.equal(c.items.find((x) => x.id === v.listing.id).price, v.price + 10, "改了售價，發布出去的跟著改");
  assert.notEqual(docHash({ doc: a, gotAt: 0, got: [] }), docHash({ doc: a, gotAt: 0, got: ["MAAAAAAAA"] }), "收了新單也算有變（要告訴伺服器）");
});

test("客人的單 → 記進喊單的幾列：帶著聯絡方式、取貨、備註；看過的不再記；商品下架的另外列", () => {
  const [a, b] = M.listingsView({ onlyOn: true }), has = (id) => !!M.getListing(id);
  const r = orderRows([order(1, a.listing.id, { qty: 2, pick: "粉", note: "要包裝" }), order(2, "Lgone000", { name: "下架的商品", who: "阿哲" }), order(3, b.listing.id, { who: "" }), null, { id: "" }, order(4, a.listing.id, { qty: 0 }), order(1, a.listing.id)], has, [oid(3)]);
  assert.deepEqual(r.ids, [oid(1), oid(2)], "3 看過了、4 是 0 件、重複的 1 只算一次");
  assert.deepEqual(r.rows, [{ who: "小晴", listingId: a.listing.id, qty: 2, pick: "粉", price: 300, at: NOW + 1000, link: { oid: oid(1), contact: "@sunny-demo", how: "7-11 店到店", howId: "711", fee: 60, note: "要包裝" } }]);
  assert.deepEqual(r.lost, [{ id: oid(2), who: "阿哲", name: "下架的商品", pick: "", qty: 1, price: 300, at: NOW + 2000, oid: oid(2), contact: "@sunny-demo", how: "7-11 店到店", howId: "711", fee: 60, note: "" }]);
  assert.equal(orderRows([order(5, a.listing.id, { who: "" })], has).rows[0].who, "（沒寫名字）");
  for (const junk of [null, undefined, "x", 5, {}]) assert.deepEqual(orderRows(junk, has), { rows: [], lost: [], ids: [] });
});

test("收單：記進喊單、還能賣的件數跟著少；同一張再來一次不會變兩筆；首頁知道有幾張新的", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 3), before = M.stockOf(v.item).left, had = M.seller.get().plusOnes.length;
  assert.deepEqual(Y.takeOrders([order(1, v.listing.id, { qty: 2, price: v.price })], NOW), { added: 1, lost: 0 });
  assert.equal(M.stockOf(v.item).left, before - 2); assert.equal(Y.mallsync.get().news, 1);
  const p = M.seller.get().plusOnes.find((x) => x.link?.oid === oid(1));
  assert.deepEqual([p.who, p.qty, p.price, p.at, p.state, p.link.contact, p.link.how, p.link.fee], ["小晴", 2, v.price, NOW + 1000, "ok", "@sunny-demo", "7-11 店到店", 60]);
  // 再來一次（摘要和全部對一次都會拿到同一張）
  assert.deepEqual(Y.takeOrders([order(1, v.listing.id, { qty: 2 })], NOW), { added: 0, lost: 0 });
  assert.equal(M.seller.get().plusOnes.length, had + 1); assert.equal(M.stockOf(v.item).left, before - 2); assert.equal(Y.mallsync.get().news, 1);
  // 店家把這一筆拿掉（客人不要了）：不會又從伺服器跑回來，件數加回去
  M.removePlusOne(p.id); assert.equal(M.stockOf(v.item).left, before);
  assert.deepEqual(Y.takeOrders([order(1, v.listing.id, { qty: 2 })], NOW), { added: 0, lost: 0 }); assert.equal(M.seller.get().plusOnes.length, had);
  // 看過了
  Y.readNews(); assert.equal(Y.mallsync.get().news, 0);
  // 直接塞同一個單號兩次（不經過 seen）：也只會有一筆
  const row = { who: "阿哲", listingId: v.listing.id, qty: 1, at: NOW, link: { oid: oid(9), contact: "0900000000", how: "面交", howId: "meet", fee: 0, note: "" } };
  assert.equal(M.addPlusOnes([row, row], NOW), 1); assert.equal(M.addPlusOnes([row], NOW), 0);
  // 單號格式不對的 link 不收（那一列照一般喊單記）
  assert.equal(M.addPlusOnes([{ who: "路人", listingId: v.listing.id, qty: 1, link: { oid: "<script>", contact: "x" } }], NOW), 1);
  assert.ok(!("link" in M.seller.get().plusOnes.find((x) => x.who === "路人")));
});

test("這團結束、喊單清空之後：收過的單不會再跑回來；商品下架的單留在另一個清單，可以一筆一筆拿掉", () => {
  const [a, b] = M.listingsView({ onlyOn: true }).filter((x) => x.room.left >= 2);
  Y.takeOrders([order(1, a.listing.id), order(2, b.listing.id)], NOW);
  M.closeRound(); assert.equal(M.seller.get().plusOnes.length, 0);
  assert.deepEqual(Y.takeOrders([order(1, a.listing.id), order(2, b.listing.id)], NOW), { added: 0, lost: 0 }); assert.equal(M.seller.get().plusOnes.length, 0);
  M.unlist(b.listing.id);
  assert.deepEqual(Y.takeOrders([order(3, b.listing.id, { name: b.item.name, who: "阿凱", note: "晚上取" })], NOW), { added: 0, lost: 1 });
  const lost = Y.mallsync.get().lost; assert.equal(lost.length, 1);
  assert.deepEqual([lost[0].id, lost[0].who, lost[0].name, lost[0].contact, lost[0].how, lost[0].note], [oid(3), "阿凱", b.item.name, "@sunny-demo", "7-11 店到店", "晚上取"]);
  Y.dropLost(oid(3)); assert.equal(Y.mallsync.get().lost.length, 0);
  assert.deepEqual(Y.takeOrders([order(3, b.listing.id)], NOW), { added: 0, lost: 0 }, "拿掉之後也不會再跑回來");
});

test("告訴伺服器「哪些收走了」：對過一次之後只報那之後的單號；時間不會往回、不會超過現在", () => {
  const v = M.listingsView({ onlyOn: true })[0];
  Y.takeOrders([order(1, v.listing.id), order(2, v.listing.id)], NOW);
  assert.deepEqual(Y.gotNow(), { gotAt: 0, got: [oid(1), oid(2)] });
  Y.markFull(NOW + 3600e3, NOW + 3600e3);                         // 一小時後全部對了一次
  assert.equal(Y.gotNow().gotAt, NOW + 3600e3 - 15 * 60000, "留 15 分鐘的餘裕"); assert.deepEqual(Y.gotNow().got, []);
  Y.takeOrders([order(4000, v.listing.id)], NOW + 3700e3);          // 之後又進來一張（下單時間在那之後）
  assert.deepEqual(Y.gotNow().got, [oid(4000)]);
  Y.markFull(NOW, NOW + 7200e3); assert.equal(Y.gotNow().gotAt, NOW + 3600e3 - 15 * 60000, "不會往回");
  Y.markFull(NOW + 99 * 864e5, NOW + 7200e3); assert.equal(Y.gotNow().gotAt, NOW + 7200e3 - 15 * 60000, "伺服器的時間怪怪的也不會超過現在");
  Y.markPublished("abc", NOW); assert.deepEqual([Y.mallsync.get().pubHash, Y.mallsync.get().pubAt], ["abc", NOW]);
  // 伺服器說有幾款放不上去（連結上的款數有上限）：記下來給「我的商城」提醒店家；下架到放得下，提醒就不見
  assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [0, 0]);
  Y.markPublished("abc", NOW, { cut: 30, max: 120 }); assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [30, 120]);
  Y.markPublished("abc", NOW, { cut: "x", max: -5 }); assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [0, 0], "亂七八糟的數字當成沒有");
  Y.markPublished("abc", NOW, { cut: 2, max: 120 }); Y.markPublished("abc", NOW); assert.equal(Y.mallsync.get().pubCut, 0);
});

test("照客人整理：從連結來的那幾筆帶著聯絡方式；同一個名字的合在一起", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 3);
  M.clearPlusOnes();
  Y.takeOrders([order(1, v.listing.id, { who: "阿凱", price: v.price }), order(2, v.listing.id, { who: "阿凱", price: v.price, contact: "0900000000", how: { id: "meet", name: "面交", fee: 0 } })], NOW);
  M.addPlusOnes([{ who: "阿凱", listingId: v.listing.id, qty: 1 }], NOW);
  const b = M.rollup(NOW).byBuyer.find((x) => x.who === "阿凱");
  assert.equal(b.qty, 3); assert.equal(b.total, v.price * 3);
  assert.deepEqual(b.links.map((l) => [l.oid, l.contact, l.how, l.fee]), [[oid(1), "@sunny-demo", "7-11 店到店", 60], [oid(2), "0900000000", "面交", 0]]);
});

test("預覽版在「看客人點開的樣子」下的單：照正式版的樣子記一筆，單號的樣子也一樣", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 2), before = M.stockOf(v.item).left;
  const r = Y.demoOrder({ listingId: v.listing.id, name: v.item.name, price: v.price, qty: 2, pick: "", who: "小晴", contact: "@sunny-demo", how: { id: "711", name: "7-11 店到店", fee: 60 }, note: "要包裝" }, NOW);
  assert.match(r.id, /^M[A-Z2-9]{8}$/); assert.deepEqual([r.qty, r.total, r.how.fee], [2, v.price * 2, 60]);
  const p = M.seller.get().plusOnes.find((x) => x.link?.oid === r.id);
  assert.deepEqual([p.who, p.qty, p.link.contact, p.link.note], ["小晴", 2, "@sunny-demo", "要包裝"]); assert.equal(M.stockOf(v.item).left, before - 2); assert.equal(Y.mallsync.get().news, 1);
});

test("存在手機裡的收單記錄被弄壞：開得起來，壞的那幾筆丟掉", () => {
  Y.mallsync.load({ seen: [["MAAAAAAAA", 5], "x", [5, 5], ["MBBBBBBBB", "x"], null], lost: [null, { id: 5 }, { id: "MCCCCCCCC", qty: 0 }, { id: "MDDDDDDDD", qty: 1, who: 5, name: "a".repeat(200), contact: {}, how: "面交", note: null }], gotAt: "x", news: -1 });
  const s = Y.mallsync.get();
  assert.deepEqual(s.seen, [["MAAAAAAAA", 5]]);
  assert.deepEqual(s.lost, [{ id: "MDDDDDDDD", who: "", name: "a".repeat(80), pick: "", qty: 1, price: 0, at: 0, contact: "", how: "面交", note: "" }]);
  assert.deepEqual([s.gotAt, s.news, s.fullAt, s.pubHash], [0, 0, 0, ""], "時間、張數壞掉就從 0 開始（頂多再全部對一次）");
  assert.doesNotThrow(() => Y.gotNow());
  for (const junk of ["壞掉", null, 5, [], { seen: "x", lost: 5 }]) { Y.mallsync.load(junk); assert.deepEqual([Y.mallsync.get().seen, Y.mallsync.get().lost], [[], []]); assert.doesNotThrow(() => Y.takeOrders([], NOW)); }
});
