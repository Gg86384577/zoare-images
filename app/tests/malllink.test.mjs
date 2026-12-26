// 我的商城 → 每個商品的連結：發布出去的那一份只有客人看得到的東西；客人從連結下的單收進來不會重複、不會漏，還剩幾件跟著對
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NOW, RAW, FORBIDDEN, SIMPLIFIED, ready } from "./helpers.mjs";
import * as C from "../js/data/catalog.js";
import * as M from "../js/data/seller.js";
import * as S from "../js/data/session.js";
import * as Y from "../js/data/mallsync.js";
import { buildDoc, shopOf, pubItem, fixDim, docHash, orderRows, roomAfter, contactKey, keepApart } from "../js/data/malldoc.js";
import { ridFor, willSend, didSend, reopenSends } from "../js/data/sendonce.js";
import { linkState } from "../js/seller/linkbox.js";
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
  assert.deepEqual(r.rows, [{ who: "小晴", listingId: a.listing.id, qty: 2, pick: "粉", price: 300, at: NOW + 1000, link: { oid: oid(1), contact: "@sunny-demo", how: "7-11 店到店", howId: "711", fee: 60, note: "要包裝", name: "商品" } }]);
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
  // 伺服器說它是什麼時候存的（下次發布帶著，伺服器讀到更舊的就知道自己還沒跟上）：只會往後；客人看得到的那一半另外記
  Y.markPublished("abc", NOW, { at: NOW + 50 }, "front"); assert.deepEqual([Y.mallsync.get().pubSeen, Y.mallsync.get().pubDoc], [NOW + 50, "front"]);
  Y.markPublished("abc", NOW, { at: NOW + 20 }, "front"); assert.equal(Y.mallsync.get().pubSeen, NOW + 50); Y.markPublished("abc", NOW, { at: "x" }); assert.equal(Y.mallsync.get().pubSeen, NOW + 50);
  // 伺服器說有幾款放不上去（連結上的款數有上限）：記下來給「我的商城」提醒店家；下架到放得下，提醒就不見
  assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [0, 0]);
  Y.markPublished("abc", NOW, { cut: 30, max: 120 }); assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [30, 120]);
  Y.markPublished("abc", NOW, { cut: "x", max: -5 }); assert.deepEqual([Y.mallsync.get().pubCut, Y.mallsync.get().pubMax], [0, 0], "亂七八糟的數字當成沒有");
  Y.markPublished("abc", NOW, { cut: 2, max: 120 }); Y.markPublished("abc", NOW); assert.equal(Y.mallsync.get().pubCut, 0);
});

test("照客人整理：從連結來的那幾筆帶著聯絡方式；同一個人（聯絡方式一樣）合在一起，同名不同聯絡方式的是不同的人、分開記", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 5);
  M.clearPlusOnes();
  Y.takeOrders([order(1, v.listing.id, { who: "阿凱", price: v.price }), order(2, v.listing.id, { who: "阿凱", price: v.price, contact: "0900-000-000", how: { id: "meet", name: "面交", fee: 0 } })], NOW);
  M.addPlusOnes([{ who: "阿凱", listingId: v.listing.id, qty: 1 }], NOW);      // 自己記的喊單（沒有聯絡方式）：跟第一位阿凱放一起
  // 之後再收：第一位阿凱（聯絡方式一樣，大小寫不同）又下一張 → 還是他；第二位阿凱（電話寫法不同）又下一張 → 還是第二位
  Y.takeOrders([order(3, v.listing.id, { who: "阿凱", price: v.price, contact: "@Sunny-Demo" }), order(4, v.listing.id, { who: "阿凱", price: v.price, contact: "0900 000 000" })], NOW);
  const roll = M.rollup(NOW).byBuyer, first = roll.find((x) => x.who === "阿凱"), second = roll.find((x) => x.who === "阿凱（0900-000-000）");
  assert.deepEqual(roll.map((x) => x.who).sort(), ["阿凱", "阿凱（0900-000-000）"]);
  assert.equal(first.qty, 3); assert.equal(first.total, v.price * 3);
  assert.deepEqual(first.links.map((l) => [l.oid, l.contact, l.how, l.fee]), [[oid(1), "@sunny-demo", "7-11 店到店", 60], [oid(3), "@Sunny-Demo", "7-11 店到店", 60]]);
  assert.equal(second.qty, 2); assert.equal(second.total, v.price * 2, "第二位的錢沒有算到第一位頭上");
  assert.deepEqual(second.links.map((l) => [l.oid, l.contact, l.how]), [[oid(2), "0900-000-000", "面交"], [oid(4), "0900 000 000", "7-11 店到店"]]);
  // 同一批裡的第三位同名：也分開；沒留聯絡方式的不拆
  const r = orderRows([order(5, v.listing.id, { who: "阿凱", contact: "@third" }), order(6, v.listing.id, { who: "阿凱", contact: "" }), order(7, v.listing.id, { who: "新客人", contact: "@n1" }), order(8, v.listing.id, { who: "新客人", contact: "@n2" })],
    () => true, [], [["阿凱", "@sunny-demo"], ["阿凱（0900-000-000）", "0900-000-000"]]);
  assert.deepEqual(r.rows.map((x) => x.who), ["阿凱（@third）", "阿凱", "新客人", "新客人（@n2）"]);
});

test("下架一款：客人從連結下的單不會跟著消失，移到「商品已經下架」那一區；復原下架，單號、聯絡方式、下單時間原樣放回去", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 4), id = v.listing.id;
  M.clearPlusOnes();
  Y.takeOrders([order(1, id, { who: "客人甲", price: v.price, note: "要包裝" }), order(2, id, { who: "客人乙", price: v.price, contact: "0911222333" })], NOW);
  M.addPlusOnes([{ who: "留言的人", listingId: id, qty: 1 }], NOW);
  // 跟「下架」按鈕做的一樣（seller/listing.js 的 remove）
  const rowsOf = () => M.seller.get().plusOnes.filter((p) => p.listingId === id && p.state !== "cancelled");
  const keep = M.getListing(id), at = M.seller.get().listings.indexOf(keep), linked = rowsOf().filter((p) => p.link);
  const rows = rowsOf().map(({ who, qty, price, pick, link, at: when }) => ({ who, qty, price, pick, ...(link ? { link, at: when } : {}) }));
  // 客人從連結下的單：連下單時間都要原樣回來；自己記的喊單（沒有 link）復原時算現在記的，跟以前一樣
  const shape = () => rowsOf().map((p) => [p.who, p.qty, p.price, p.link ? p.at : 0, p.link?.oid, p.link?.contact, p.link?.how, p.link?.fee, p.link?.note]);
  const before = shape();
  M.unlist(id);
  const moved = Y.keepLost(linked, v.item.name);
  assert.deepEqual(moved, [oid(1), oid(2)]); assert.equal(rowsOf().length, 0);
  assert.deepEqual(Y.mallsync.get().lost.map((o) => [o.id, o.who, o.name, o.qty, o.price, o.contact, o.note]), [[oid(1), "客人甲", v.item.name, 1, v.price, "@sunny-demo", "要包裝"], [oid(2), "客人乙", v.item.name, 1, v.price, "0911222333", ""]]);
  assert.deepEqual(Y.takeOrders([order(1, id), order(2, id)], NOW), { added: 0, lost: 0 }, "伺服器再給一次同樣的單：不會多一筆");
  assert.equal(Y.mallsync.get().lost.length, 2);
  // 復原
  const back = M.restoreListing(keep, at);
  moved.forEach(Y.dropLost);
  M.addPlusOnes(rows.map((r) => ({ ...r, listingId: back.id })), NOW + 5000);
  assert.deepEqual(shape(), before, "跟下架前一模一樣（連結單的下單時間、取貨方式、運費都是原本的）");
  assert.equal(before.filter((r) => r[4]).length, 2);
  assert.equal(Y.mallsync.get().lost.length, 0);
  assert.deepEqual(M.rollup(NOW).byBuyer.map((b) => [b.who, b.links.length]).sort(), [["客人乙", 1], ["客人甲", 1], ["留言的人", 0]]);
  assert.deepEqual(Y.takeOrders([order(1, id), order(2, id)], NOW), { added: 0, lost: 0 });
});

test("商品已經下架的單很多：最多留 300 張，放不下的有幾張記下來（畫面上會講），不會悄悄不見；清單清空就歸零", () => {
  assert.equal(Y.LOST_KEEP, 300);
  const many = (from, n) => Array.from({ length: n }, (_, i) => ({ id: "M" + String(from + i).padStart(8, "2").replace(/[01]/g, (c) => "AB"[c]), p: "Lgone000", name: "下架的商品", pick: "", qty: 1, price: 100, who: "客人" + (from + i), contact: "@c" + (from + i), how: null, note: "", at: NOW + from + i }));
  assert.deepEqual(Y.takeOrders(many(2000, 40), NOW), { added: 0, lost: 40 });
  assert.deepEqual([Y.mallsync.get().lost.length, Y.mallsync.get().lostCut, Y.mallsync.get().seen.length], [40, 0, 40], "以前只留 30 張，其他 10 張就這樣不見了");
  assert.equal(Y.mallsync.get().lost[0].who, "客人2000");
  assert.deepEqual(Y.takeOrders(many(3000, 280), NOW), { added: 0, lost: 280 });
  assert.deepEqual([Y.mallsync.get().lost.length, Y.mallsync.get().lostCut], [300, 20]);
  assert.equal(Y.mallsync.get().lost[0].who, "客人2020", "放不下的是最舊的");
  // 存起來再讀回來：還在
  Y.mallsync.load(JSON.parse(JSON.stringify(Y.mallsync.get())));
  assert.deepEqual([Y.mallsync.get().lost.length, Y.mallsync.get().lostCut], [300, 20]);
  for (const o of [...Y.mallsync.get().lost]) Y.dropLost(o.id);
  assert.deepEqual([Y.mallsync.get().lost.length, Y.mallsync.get().lostCut], [0, 0]);
});

test("單很多、一次拿不完：拿到哪裡記到哪裡，下次從那裡接著拿（留 15 分鐘的餘裕、不會往回、不會超過現在）", () => {
  assert.equal(Y.gotNow().gotAt, 0);
  Y.markPart(NOW - 5 * 864e5, NOW);
  assert.equal(Y.gotNow().gotAt, NOW - 5 * 864e5 - 15 * 60000); assert.equal(Y.mallsync.get().fullAt, 0, "還沒全部收完：不算對過一次");
  Y.markPart(NOW - 9 * 864e5, NOW); assert.equal(Y.gotNow().gotAt, NOW - 5 * 864e5 - 15 * 60000, "不會往回");
  Y.markPart(NOW + 864e5, NOW); assert.equal(Y.gotNow().gotAt, NOW - 15 * 60000, "不會超過現在");
});

test("這一款的連結，客人點了看不看得到：在賣的看得到；開關關著的、被暫停的看不到；超過連結上最多放的款數、排在後面的也看不到", () => {
  const on = M.listingsView({ onlyOn: true });
  assert.ok(on.length >= 3);
  assert.equal(linkState(""), "ok", "整家店的連結");
  assert.equal(linkState(on[0].listing.id), "ok"); assert.equal(linkState(on[2].listing.id, 0), "ok", "還不知道上限：當作都放得下");
  assert.equal(linkState(on[2].listing.id, 2), "cut"); assert.equal(linkState(on[1].listing.id, 2), "ok");
  assert.equal(linkState("L不存在"), "off");
  // 跟真的發布出去的那一份對：關掉的那款不在裡面
  const id = on[1].listing.id;
  M.toggleListing(id);
  assert.equal(linkState(id), "off"); assert.ok(!docNow().items.some((x) => x.id === id));
  assert.equal(linkState(on[2].listing.id, 2), "ok", "前面關掉一款，後面的就補上來了");
  M.toggleListing(id);
  assert.equal(linkState(id), "ok"); assert.ok(docNow().items.some((x) => x.id === id));
  // 發布時伺服器說的上限（mallsync.pubMax）就是預設的 max
  Y.markPublished("h", NOW, { cut: on.length - 1, max: 1 });
  assert.equal(linkState(on[0].listing.id), "ok"); assert.equal(linkState(on[1].listing.id), "cut");
});

test("客人在店面下單之後的「還剩幾件」：照伺服器說的；伺服器沒說就自己扣；重送拿到同一張單也要算進去", () => {
  assert.deepEqual(roomAfter({ left: 5, promised: 2 }, { left: 3 }, 2), { left: 3, promised: 4 });
  assert.deepEqual(roomAfter({ left: 5, promised: 2 }, { left: 3, again: true }, 2), { left: 3, promised: 4 }, "上一次的回應沒收到，這台手機沒算過");
  assert.deepEqual(roomAfter({ left: 5, promised: 0 }, {}, 2), { left: 3, promised: 2 }, "伺服器沒說還剩幾件");
  assert.deepEqual(roomAfter({ left: 1, promised: 0 }, { again: true }, 2), { left: 0, promised: 2 }, "不會變成負的");
  assert.deepEqual(roomAfter({ left: null, promised: 1 }, { left: null }, 3), { left: null, promised: 4 }, "不限量的還是不限量");
  assert.deepEqual(roomAfter({ left: null, promised: 1 }, {}, 3), { left: null, promised: 4 });
  assert.deepEqual(roomAfter({ left: 4, promised: 0 }, { left: 0 }, 1), { left: 0, promised: 1 }, "別人同時買走了：照伺服器的");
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

/** 把某幾款從商品庫拿掉（老闆下架了），或整條線這次沒載入到，再重新載入 */
const reload = async (gone = [], missed = []) => C.loadCatalog({ ...RAW, items: RAW.items.filter((it) => !gone.includes(it.id) && !missed.includes(it.line)), missed }, NOW);
const linkRows = () => M.seller.get().plusOnes.filter((p) => p.link && p.state !== "cancelled");

test("聯絡方式比對：電話換個寫法是同一個人；LINE ID 只差底線、點、連字號的是不同的人", () => {
  for (const x of ["0912-345-678", "0912 345 678", "(0912)345678", "０９１２３４５６７８", "+886 912-345-678", "+886(0)912345678", "00886912345678", "886912345678", "電話：0912–345–678", " 0912.345.678 "]) assert.equal(contactKey(x), "tel:0912345678", x);
  for (const x of ["@Sunny_demo", "sunny_demo", "LINE ID：sunny_demo", "line: @sunny_demo", "Line sunny_demo", "ID:sunny_demo", "賴 sunny_demo", "賴：＠ＳＵＮＮＹ＿ｄｅｍｏ", " sunny_demo "]) assert.equal(contactKey(x), "sunny_demo", x);
  assert.equal(new Set(["a_bc", "abc", "a.bc", "a-bc", "ab_c"].map(contactKey)).size, 5);
  for (const x of ["linelover", "ida.chen", "tel.lin"]) assert.equal(contactKey(x), x, "ID 本來就是這樣開頭的，不能切掉");
  assert.equal(new Set(["0912345678", "0912345679", "12345", "0912-345"].map(contactKey)).size, 4);
  for (const x of [null, undefined, 5, {}]) assert.equal(contactKey(x), "");
});

test("同名的兩位客人：不管哪一位先被拿掉、取消，另一位再下單還是記在他自己的名字下面，不會換成別人的", () => {
  const v = M.listingsView({ onlyOn: true }).find((x) => x.room.left >= 5), id = v.listing.id, A = "0911-111-111", B = "@b_two";
  const who = (n, more) => { Y.takeOrders([order(n, id, more)], NOW); return linkRows().find((p) => p.link.oid === oid(n)).who; };
  assert.equal(who(1, { contact: A }), "小晴"); assert.equal(who(2, { contact: B }), "小晴（@b_two）");
  // 第一位取消了：名字還是他的，第二位再下單不會變成「小晴」
  M.seller.set((s) => ({ ...s, plusOnes: s.plusOnes.map((p) => (p.link?.oid === oid(1) ? { ...p, state: "cancelled" } : p)) }));
  assert.equal(who(3, { contact: "B_two" }), "小晴（@b_two）"); assert.equal(who(4, { contact: "+886 911 111 111" }), "小晴");
  // 第一位整筆拿掉：第二位還是原本那個名字
  M.seller.set((s) => ({ ...s, plusOnes: s.plusOnes.filter((p) => ![oid(1), oid(4)].includes(p.link?.oid)) }));
  assert.equal(who(5, { contact: B }), "小晴（@b_two）");
  // 有人剛好就叫這個名字（或故意打成這樣），聯絡方式不一樣：是另一個人
  assert.equal(who(6, { who: "小晴（@b_two）", contact: "@c_three" }), "小晴（@b_two）（@c_three）");
  assert.equal(who(7, { who: "小晴（@b_two）", contact: "@c_three" }), "小晴（@b_two）（@c_three）", "同一個人再下一張");
  // 只差底線的 ID：不同人
  assert.equal(who(8, { contact: "@btwo" }), "小晴"); assert.equal(who(9, { contact: "@b.two" }), "小晴（@b.two）");
  // 名字剛好都被用掉了：後面加數字，還是認得回來
  const t = [["小華", "@x1"], ["小華（@x2）", "@y9"]], r = (c) => orderRows([order(20, id, { who: "小華", contact: c })], () => true, [], t).rows[0].who;
  assert.equal(r("@x2"), "小華（@x2）2"); t.push(["小華（@x2）2", "@x2"]); assert.equal(r("X2"), "小華（@x2）2");
});

test("商品從商品庫不見了（ZOARÉ 下架）：客人的單另外列出來，結束這一團、清掉重來都不會把它弄丟；商品回來就回到彙總", async () => {
  try {
    M.clearPlusOnes();
    const [a, b] = M.listingsView({ onlyOn: true }).filter((x) => !x.item.own && x.room.left >= 3);
    Y.takeOrders([order(1, a.listing.id, { price: a.price, name: a.item.name, note: "要包裝" }), order(2, b.listing.id, { price: b.price, who: "阿哲", contact: "@che" })], NOW);
    M.addPlusOnes([{ who: "留言的人", listingId: b.listing.id, qty: 1 }], NOW);
    assert.deepEqual([Y.lostOrders().length, M.rollup(NOW).pieces], [0, 3]);
    await reload([a.item.id]);
    assert.equal(M.rollup(NOW).pieces, 2, "彙總裡看不到那一張了");
    const [o] = Y.lostOrders(); assert.equal(Y.lostOrders().length, 1);
    assert.deepEqual([o.id, o.who, o.name, o.contact, o.how, o.note, o.qty, o.price, o.wait], [oid(1), "小晴", a.item.name, "@sunny-demo", "7-11 店到店", "要包裝", 1, a.price, false]);
    // 清掉重來：貼留言記的清掉，客人從連結下的都留著；復原也不會蓋掉剛進來的
    const was = M.clearPlusOnes(); assert.deepEqual(linkRows().map((p) => p.link.oid), [oid(1), oid(2)]); assert.equal(M.seller.get().plusOnes.length, 2);
    Y.takeOrders([order(3, b.listing.id, { price: b.price, who: "新來的", contact: "@new" })], NOW);
    M.putRows(was); assert.deepEqual(M.seller.get().plusOnes.map((p) => p.who).sort(), ["小晴", "新來的", "留言的人", "阿哲"].sort());
    // 結束這一團：看不到的那一張沒有算進去，留著；別的照常記成賣掉
    const keep = M.closeRound(); assert.deepEqual(M.seller.get().plusOnes.map((p) => p.link?.oid), [oid(1)]);
    assert.deepEqual([M.seller.get().sold[b.item.id].qty, M.seller.get().sold[a.item.id]], [3, undefined]);
    Y.takeOrders([order(4, b.listing.id, { price: b.price, who: "又一位", contact: "@four" })], NOW);
    M.reopenRound(keep); assert.equal(M.seller.get().plusOnes.length, 5, "復原：原本的四筆，加上剛進來的那一張"); assert.equal(M.seller.get().sold[b.item.id], undefined);
    // 處理好了收起來，可以復原
    const undo = Y.doneLost(Y.lostOrders()[0]); assert.equal(Y.lostOrders().length, 0); assert.ok(!linkRows().some((p) => p.link.oid === oid(1)));
    undo(); assert.equal(Y.lostOrders().length, 1);
    await reload(); assert.deepEqual([Y.lostOrders().length, M.rollup(NOW).pieces], [0, 5], "商品回來了：回到彙總");
  } finally { await reload(); }
});

test("女裝、代購這次沒載入到（連線不穩）：不是下架，說清楚；自己記的喊單也不會因為這時候結束一團就不見；不能發布（客人會以為那幾款沒了）", async () => {
  try {
    M.clearPlusOnes();
    const w = M.listingsView({ onlyOn: true }).find((x) => x.item.line === "women"), j = M.listingsView({ onlyOn: true }).find((x) => x.item.line === "jp" && x.room.left >= 1);
    assert.ok(w && j); assert.equal(M.notLoaded(), false);
    Y.takeOrders([order(1, w.listing.id, { price: w.price })], NOW); M.addPlusOnes([{ who: "留言的人", listingId: w.listing.id, qty: 1 }, { who: "留言的人", listingId: j.listing.id, qty: 1 }], NOW);
    await reload([], ["women"]);
    assert.equal(M.notLoaded(), true); assert.deepEqual(Y.lostOrders().map((o) => [o.id, o.wait]), [[oid(1), true]]);
    M.closeRound(); assert.deepEqual(M.seller.get().plusOnes.map((p) => p.listingId), [w.listing.id, w.listing.id], "女裝那兩筆留著");
    await reload([], ["daigou"]); assert.equal(M.notLoaded(), M.seller.get().listings.some((l) => !M.itemOf(l.itemId)));
    await reload(); assert.deepEqual([M.notLoaded(), Y.lostOrders().length, M.rollup(NOW).pieces], [false, 0, 2]);
  } finally { await reload(); }
});

test("刪掉自己的商品：客人從連結下的單移到「商品已經下架」，復原就全部放回去；整個商城清掉重來也一樣留著", () => {
  M.clearPlusOnes();
  const v = M.listingsView({ onlyOn: true }).find((x) => x.item.own && (x.room.left == null || x.room.left >= 3)), id = v.listing.id;
  Y.takeOrders([order(1, id, { price: v.price }), order(2, id, { price: v.price, who: "一個名字特別特別長長長長長長長長長的客人", contact: "@long_long_long_long_long_long_id" }), order(3, id, { price: v.price, who: "一個名字特別特別長長長長長長長長長的客人", contact: "@long_long_long_long_long_long_id2" })], NOW);
  // 跟「刪掉這個商品」按鈕做的一樣（seller/ownitem.js 的 remove）
  const rows = () => M.seller.get().plusOnes.filter((p) => p.listingId === id), before = JSON.stringify(rows());
  const linked = rows().filter((p) => p.link), pack = M.removeOwn(v.item.id), moved = Y.keepLost(linked, v.item.name);
  assert.equal(rows().length, 0); assert.deepEqual(Y.lostOrders().map((o) => [o.id, o.name]), [[oid(1), v.item.name], [oid(2), v.item.name], [oid(3), v.item.name]]);
  const long = Y.lostOrders()[2].who; assert.ok(long.endsWith("（@long_long_long_long_long_long_id2）"), "很長的名字和聯絡方式：分得出是哪一位");
  Y.mallsync.load(JSON.parse(JSON.stringify(Y.mallsync.get()))); assert.equal(Y.lostOrders()[2].who, long, "存起來再打開：沒有被切掉");
  assert.equal(M.restoreOwn(pack), true); moved.forEach(Y.dropLost);
  assert.equal(JSON.stringify(rows()), before); assert.equal(Y.lostOrders().length, 0); assert.equal(M.restoreOwn(pack), false, "已經在了：不會放兩份");
  // 清掉重來（seller/mallset.js 的 restart，正式版）
  Y.keepLinked(); M.resetSeller();
  assert.deepEqual(Y.lostOrders().map((o) => [o.id, o.name, o.contact]), [[oid(1), v.item.name, "@sunny-demo"], [oid(2), v.item.name, "@long_long_long_long_long_long_id"], [oid(3), v.item.name, "@long_long_long_long_long_long_id2"]]);
});

test("客人送單的代號：沒收到回應的，30 分鐘內再送（關掉重開也一樣）還是同一個；送成功之後、別的商品、過太久都是新的", () => {
  const box = new Map(), had = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: (k) => box.delete(k) } });
  try {
    reopenSends();
    const a = ridFor("m1|L1", NOW); assert.match(a, /^[0-9a-f]{24}$/); assert.notEqual(ridFor("m1|L1", NOW), a, "還沒送：每次打開都是新的");
    willSend("m1|L1", a, NOW); reopenSends();
    assert.equal(ridFor("m1|L1", NOW + 29 * 60000), a); assert.notEqual(ridFor("m1|L2", NOW), a); assert.notEqual(ridFor("m2|L1", NOW), a);
    assert.notEqual(ridFor("m1|L1", NOW + 31 * 60000), a); assert.notEqual(ridFor("m1|L1", NOW - 1000), a, "手機時間往回調：不用");
    willSend("m1|L1", a, NOW); didSend("m1|L1", NOW); reopenSends(); assert.notEqual(ridFor("m1|L1", NOW), a);
    for (let i = 0; i < 30; i++) willSend("m1|L" + i, ridFor("m1|L" + i, NOW), NOW + i);
    assert.ok(JSON.parse(box.get("zo/visit/send")).length <= 10);
    for (const junk of ["{", "5", "null", '[1,["a"],["a","b",3]]', '{"a":1}']) { box.set("zo/visit/send", junk); reopenSends(); assert.match(ridFor("m1|L1", NOW), /^[0-9a-f]{24}$/, junk); }
    // 瀏覽器不給存：這一頁開著的時候還是記得
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("no"); } }); reopenSends();
    willSend("m1|L1", a, NOW); assert.equal(ridFor("m1|L1", NOW + 1000), a);
  } finally { reopenSends(); if (had) Object.defineProperty(globalThis, "localStorage", had); else delete globalThis.localStorage; }
});

test("按「復原」之前，剛好有同名的另一位下了單：放回來的留原名，後來的那位分開記，不會併成一個人（五種復原都一樣）", () => {
  const A = { who: "小晴", contact: "@sunny-a" }, B = { who: "小晴", contact: "0912-345-678" }, people = () => Object.fromEntries(M.rollup().byBuyer.map((b) => [b.who, [...new Set(b.links.map((l) => l.contact))]]));
  const want = { "小晴": ["@sunny-a"], "小晴（0912-345-678）": ["0912-345-678"] };
  const ways = {
    "這團結束": (p) => { const keep = M.closeRound(); return () => M.reopenRound(keep); },
    "拿掉一筆": (p) => { const r = M.linkedRows()[0]; M.removePlusOne(r.id); return () => M.addPlusOnes([{ who: r.who, listingId: r.listingId, qty: r.qty, price: r.price, pick: r.pick, link: r.link, at: r.at }]); },
    "一次放回好幾筆": (p) => { const rows = M.linkedRows(); rows.forEach((r) => M.removePlusOne(r.id)); return () => M.putRows(rows); },
    "下架": (p) => { const keep = M.getListing(p), rows = M.linkedRows(); M.unlist(p); const moved = Y.keepLost(rows, "x"); return () => { M.restoreListing(keep, 0); moved.forEach(Y.dropLost); M.addPlusOnes(rows.map((r) => ({ ...r, listingId: p }))); }; },
  };
  for (const [name, away] of Object.entries(ways)) {
    M.resetSeller(); Y.mallsync.reset(); M.seedSeller(NOW); M.seller.set({ plusOnes: [] });
    const [v, w] = M.listingsView({ onlyOn: true }).filter((x) => x.room.left === null || x.room.left >= 2), p = v.listing.id, q = w.listing.id;
    Y.takeOrders([order(1, p, A)], NOW);
    const undo = away(p);
    Y.takeOrders([order(2, q, B)], NOW);
    assert.deepEqual(people(), { "小晴": ["0912-345-678"] }, name + "：這時候只有後來的那位");
    undo();
    assert.deepEqual(people(), want, name);
    // 之後兩位再下單，都記在自己的名字下面
    Y.takeOrders([order(3, q, A), order(4, p, { ...B, contact: "0912345678" })], NOW);
    assert.deepEqual(Object.keys(people()).sort(), Object.keys(want).sort(), name + "：之後再下單");
    assert.deepEqual(M.rollup().byBuyer.map((b) => b.qty), [2, 2], name);
  }
  // 自己的商品刪掉再復原
  M.resetSeller(); Y.mallsync.reset(); M.seedSeller(NOW); M.seller.set({ plusOnes: [] });
  const own = M.saveOwn({ name: "手縫小熊", price: 100, stock: 9 }); M.listOne(own.id);
  const q = M.listingsView({ onlyOn: true }).find((x) => x.item.id !== own.id && (x.room.left === null || x.room.left >= 1)).listing.id;
  Y.takeOrders([order(1, M.listingOf(own.id).id, A)], NOW);
  const pack = M.removeOwn(own.id); Y.takeOrders([order(2, q, B)], NOW); assert.equal(M.restoreOwn(pack), true);
  assert.deepEqual(people(), want, "刪掉自己的商品");
  // 沒有同名的、同一個人的：一個字都不改（連陣列都是原本那一個）
  const rows = [{ who: "小晴", link: { contact: "@sunny-a" } }, { who: "阿凱", link: { contact: "@k" } }, { who: "小晴" }];
  assert.equal(keepApart(rows, [{ who: "小晴", link: { contact: "SUNNY-A" } }]), rows);
});

test("喊單清掉重來：自己記的清掉、連結下的留著；商品這次沒載入到的（畫面上看不到）也留著，不會偷偷清掉", async () => {
  const L = M.listingsView({ onlyOn: true }), w = L.find((x) => x.item.line === "women"), j = L.find((x) => x.item.line === "jp" && x.room.left >= 2);
  assert.ok(w && j, "示範商城裡要有女裝和日本批發");
  M.seller.set({ plusOnes: [] });
  M.addPlusOnes([{ who: "自己記的女裝", listingId: w.listing.id, qty: 1 }, { who: "自己記的", listingId: j.listing.id, qty: 1 }], NOW); Y.takeOrders([order(1, j.listing.id)], NOW);
  // 女裝這次沒載入到
  let was;
  try { await reload([], ["women"]); assert.equal(M.halfLoaded(), true); was = M.clearPlusOnes(); assert.deepEqual(M.seller.get().plusOnes.map((p) => p.who), ["自己記的女裝", "小晴"]); } finally { await reload(); }
  M.putRows(was); assert.equal(M.seller.get().plusOnes.length, 3);
  M.clearPlusOnes(); assert.deepEqual(M.seller.get().plusOnes.map((p) => p.who), ["小晴"], "都載入好的時候：只留連結下的");
});

test("發布的記帳：送出去之前先擦掉上次的內容，收到回應才記新的；代號清不掉、壞掉的值會修好", () => {
  Y.markPublished("h1", NOW, { at: 5 }, "d1"); Y.oweNow();
  assert.equal(Y.willPublish(), false, "上一次有收到回應");
  assert.deepEqual([Y.mallsync.get().pubHash, Y.mallsync.get().pubDoc, Y.mallsync.get().sent, Y.mallsync.get().owe], ["", "", true, false]);
  Y.oweNow(); assert.equal(Y.willPublish(), true, "上一次沒收到回應"); Y.oweNow();
  Y.markPublished("h2", NOW, { at: 9, tidy: true }, "d2");
  const s = Y.mallsync.get(); assert.deepEqual([s.pubHash, s.sent, s.owe, s.tidyAt], ["h2", false, true, NOW + Y.TIDY], "送的途中又改了東西：還是欠著");
  Y.settled(); assert.equal(Y.mallsync.get().owe, false); assert.equal(Y.everOut(), true);
  const by = Y.copyId(); assert.match(by, /^[a-z0-9]{18}$/); assert.equal(Y.copyId(), by);
  Y.markOther(NOW); assert.equal(Y.mallsync.get().other, NOW); Y.markOther(0); assert.equal(Y.mallsync.get().other, 0);
  Y.mallsync.load({ by: "<x>", other: "abc", owe: "yes", sent: 1, tidyAt: -4 });
  assert.deepEqual([Y.mallsync.get().by, Y.mallsync.get().other, Y.mallsync.get().owe, Y.mallsync.get().sent, Y.mallsync.get().tidyAt], ["", 0, false, false, 0]);
  Y.mallsync.reset(); assert.equal(Y.everOut(), false);
});

test("發布一次會記好幾次「送到哪裡」：畫面不跟著一直重畫；看得到的（新單、另一份商城、放不下的、下架的單）變了才重畫，而且只有現在這一頁會重畫", () => {
  const p = M.listingsView({ onlyOn: true })[0].listing.id;
  let n = 0; const off = Y.mallview.subscribe(() => { n += 1; });
  try {
    Y.copyId(); Y.oweNow(); Y.willPublish(); Y.markPublished("h1", NOW, { at: 5, tidy: true }, "d1"); Y.oweNow(); Y.settled(); Y.markLight(NOW); Y.markFull(NOW, NOW); Y.markPart(NOW, NOW);
    assert.equal(n, 0, "發布、收單的記帳：不重畫");
    Y.markOther(NOW); assert.equal(n, 1, "客人看到的是另一份"); Y.markOther(NOW); assert.equal(n, 1); Y.markOther(0); assert.equal(n, 2);
    Y.takeOrders([order(1, p)], NOW); assert.equal(n, 3, "新單"); Y.readNews(); assert.equal(n, 4);
    Y.takeOrders([order(2, "Lgone000")], NOW); assert.equal(n, 5, "下架的單"); Y.dropLost(oid(2)); assert.equal(n, 6);
    Y.markPublished("h2", NOW, { at: 9, cut: 3, max: 120 }, "d2"); assert.equal(n, 7, "有 3 款放不下");
  } finally { off(); }
  Y.markOther(NOW + 1); assert.equal(n, 7, "離開之後就不聽了");
  const src = (f) => readFileSync(new URL("../js/" + f, import.meta.url), "utf8");
  for (const f of ["seller/mall.js", "seller/plusone.js", "seller/gate.js"]) assert.doesNotMatch(src(f), /follow\(el, \[mallsync\]\)|mallsync\.subscribe\(/, f);
  assert.match(src("seller/kit.js"), /alive && nav\.shown === el/, "翻頁的時候，正在離開的那一頁不能叫新的那一頁重畫");
});
