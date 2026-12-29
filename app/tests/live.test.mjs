// 正式版：把商城現在的商品、訂單換成 app 的樣子，下單換成伺服器要的樣子。不連網路，伺服器用假的
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { NOW, DAY, HOUR, PICKUP, FORBIDDEN } from "./helpers.mjs";
import * as G from "../js/live/goods.js";
import * as O from "../js/live/orders.js";
import { payRows } from "../js/data/paytext.js";
import { poolLabels } from "../js/data/rules.js";
import * as C from "../js/data/catalog.js";
import * as S from "../js/data/session.js";
import { hasCut, pageOf, shotRatio, shotSrc } from "../js/core/shot.js";
import { canLead, photoKey } from "../js/data/cut.js";
import { cardLine } from "../js/data/cardline.js";
import { mdTw, mdhmTw } from "../js/core/format.js";

const tw = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 8, mi);

/* ------------------------------------------------------------------ 時間 */

test("台灣時間：不管手機設在哪一國都一樣；看不懂的是 0", () => {
  assert.equal(G.twTime("2026-12-31 18:00"), tw(2026, 12, 31, 18));
  assert.equal(G.twTime("2026-12-15"), tw(2026, 12, 15));
  assert.equal(G.twTime("2026-12-15", "23:59"), tw(2026, 12, 15, 23, 59));
  assert.equal(G.twTime("快了"), 0);
  assert.equal(G.twTime(undefined), 0);
});

test("到貨字樣 → 預購的出貨時間；比現在早兩個月以上的算明年", () => {
  const at = (t) => G.shipOf(t, NOW);
  assert.deepEqual(at("預計 1月下旬到貨"), { text: "1 月下旬", at: Date.UTC(2027, 0, 31, 4) });
  assert.deepEqual(at("預計 1/18 發售"), { text: "1/18", at: Date.UTC(2027, 0, 18, 4) });
  assert.deepEqual(at("下一批 3月到貨"), { text: "3 月", at: Date.UTC(2027, 2, 31, 4) });
  assert.deepEqual(at("預計 1～2月到貨"), { text: "1–2 月", at: Date.UTC(2027, 1, 28, 4) });
  assert.equal(at("預計 12月中旬到貨").at, Date.UTC(2026, 11, 20, 4));
  assert.equal(at("預計 11月到貨").at, Date.UTC(2026, 10, 30, 4), "上個月的還是今年");
  assert.equal(at("現貨"), null);
  assert.equal(at("預計廠商確認中"), null);
});

test("代購的出貨時間：官方寫幾年幾月才算；開賣日不是出貨時間", () => {
  assert.deepEqual(G.dgShipOf("預購，預計 2027 年 3 月下旬發售，國際運費另計", NOW), { text: "3 月下旬", at: Date.UTC(2027, 2, 31, 4) });
  assert.equal(G.dgShipOf("2027 年 1 月上旬", NOW).at, Date.UTC(2027, 0, 10, 4));
  assert.equal(G.dgShipOf("2027年2月底", NOW).text, "2 月下旬");
  assert.equal(G.dgShipOf("預計 2027 年 12 月出貨", NOW).text, "2027 年 12 月", "離現在快一年的，連年份一起寫");
  assert.equal(G.dgShipOf("12/18 官方線上開賣", NOW), null);
  assert.equal(G.dgShipOf("2027 年 13 月", NOW), null);
});

test("店裡的日子照台灣的日期：手機在日本、韓國、美國的時間都一樣", () => {
  const was = process.env.TZ, end = tw(2026, 12, 31, 23, 59), start = tw(2027, 1, 1);
  try { for (const z of ["Asia/Taipei", "Asia/Tokyo", "Asia/Seoul", "America/Los_Angeles", "UTC"]) { process.env.TZ = z; assert.deepEqual([mdTw(end), mdTw(start), mdTw(new Date(end)), S.groupText({ state: "arr", at: end }), mdhmTw(end), mdhmTw(new Date(start))], ["12/31", "1/1", "12/31", "已到台灣（12/31）", "12/31 23:59", "1/1 00:00"], z); } }
  finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test("商城裡的時間都用照台灣的那一種：結單、下單、付款、許願，沒有哪一頁又用回手機的時間", () => {
  const at = new URL("../js/", import.meta.url), bad = [];
  for (const dir of ["shop", "seller", "live"]) for (const f of fs.readdirSync(new URL(`${dir}/`, at)).filter((x) => x.endsWith(".js"))) if (/import \{[^}]*\b(md|mdw|hm|mdhm)\b[^}]*\} from "[^"]*format\.js"/.test(fs.readFileSync(new URL(`${dir}/${f}`, at), "utf8"))) bad.push(`${dir}/${f}`);
  assert.deepEqual(bad, []);
});

/* ------------------------------------------------------------------ 商品 */

const raw = (more) => ({ k: "p1", n: "美樂蒂 亮面吊飾", c: ["三麗鷗", "包袋收納"], g: 100, v: 88, moq: 6, m: "湊單組 AB12CD", o: "jp", img: "/img/a.jpg", ad: "2026-12-20", b: "HG", sh: "現貨", ...more });

test("批發商品：件數、會員價、湊單組、圖片網址都換對", () => {
  const it = G.toItem(raw(), { now: NOW, base: "https://shop.test" });
  assert.deepEqual([it.id, it.line, it.unit, it.g, it.v, it.pool, it.stock, it.origin, it.series], ["p1", "jp", 6, 100, 88, "湊單組 AB12CD", "now", "jp", "美樂蒂"]);
  assert.equal(it.img, "https://shop.test/img/a.jpg");
  assert.equal(it.packText, "6 個起，每次加 6 個");
  assert.equal(it.added, tw(2026, 12, 20));
  assert.equal(it.retail, 149);
  const box = G.toItem(raw({ box: 8, pk: "盲盒一盒" }), { now: NOW });
  assert.deepEqual([box.unit, box.type, box.boxed, box.packText], [8, "盒玩・盲盒", true, "盲盒整盒 8 個・隨機出貨"]);
});

test("預購：還沒到的寫時間；發售日過了的當現貨；只寫預購的沒有時間", () => {
  const pre = G.toItem(raw({ sh: "預計 1月下旬到貨" }), { now: NOW });
  assert.deepEqual([pre.stock, pre.shipText], ["pre", "1 月下旬"]);
  const out = G.toItem(raw({ sh: "預計 12/15 發售", st: "預購" }), { now: NOW });
  assert.deepEqual([out.stock, out.shipText], ["now", undefined]);
  assert.equal(G.toItem(raw({ sh: "預計 12/22 發售" }), { now: NOW }).stock, "pre", "發售當天還算預購");
  const some = G.toItem(raw({ sh: "", st: "預購中" }), { now: NOW });
  assert.deepEqual([some.stock, some.shipText], ["pre", undefined]);
});

test("韓國、中國、跳樓大拍賣不湊單；少量叫貨只有日本的有", () => {
  const kr = G.toItem(raw({ o: "kr", su: 2 }), { now: NOW });
  assert.deepEqual([kr.pool, kr.small, kr.origin], [undefined, undefined, "kr"]);
  const clr = G.toItem(raw({ clr: 1, stk: 9, c: ["跳樓大拍賣"] }), { now: NOW, left: { p1: 4 } });
  assert.deepEqual([clr.pool, clr.left, clr.v, clr.cat], [undefined, 4, 100, "clr"]);
  assert.equal(G.toItem(raw({ clr: 1, stk: 9 }), { now: NOW }).left, 9, "還沒問到剩幾個，先用商品上寫的");
  const small = G.toItem(raw({ su: 2 }), { now: NOW }).small;
  assert.deepEqual([small.g, small.v, small.unit, small.pool], [105, 93, 2, "少量・美樂蒂 亮面吊飾"]);
  assert.equal(G.toItem(raw({ su: 2, inq: 1 }), { now: NOW }).small, undefined, "私訊報價的沒有少量價");
});

test("角色認得出來；認不出來也有字", () => {
  assert.equal(G.seriesOf({ n: "マイメロ ポーチ", c: ["三麗鷗"] }), "美樂蒂");
  assert.equal(G.seriesOf({ n: "絨毛娃娃", c: ["三麗鷗", "絨毛娃娃"] }), "三麗鷗");
  assert.equal(G.seriesOf({ n: "小包", c: ["吉伊卡哇", "包袋收納"] }), "吉伊卡哇");
  assert.equal(G.seriesOf({ n: "毛巾", c: ["其他"], o: "kr" }), "韓國雜貨");
  assert.equal(G.seriesOf({ n: "毛巾", c: [] }), "日本雜貨");
});

test("角色怎麼寫都認得：大寫、小寫、日文、中間隔著符號；一個名字裡有兩個角色，照固定的順序挑", () => {
  const who = (n) => G.seriesOf({ n, c: ["三麗鷗"] });
  for (const n of ["Hello Kitty 毛巾", "HELLO KITTY", "KiTTy 杯", "ハローキティ", "凱蒂貓"]) assert.equal(who(n), "Hello Kitty", n);
  for (const n of ["キキララ", "キキ＆ララ 皿", "キキとララ", "リトルツインスターズ", "雙子星"]) assert.equal(who(n), "雙子星", n);
  assert.equal(who("キキ 　と ララ"), "三麗鷗");                 // 隔太遠就不是一個名字
  assert.equal(who("Hello Kitty × 美樂蒂"), "美樂蒂"); assert.equal(who("酷洛米／大耳狗"), "酷洛米");
});

test("哪一種東西：最後一個字是「包」才算包包，麵包不算；盲盒最優先", () => {
  const kind = (n, more = {}) => G.typeOf({ n, ...more });
  assert.equal(kind("美樂蒂 小包"), "包袋・收納"); assert.notEqual(kind("麵包小偷 貓貓"), "包袋・收納");
  assert.equal(kind("絨毛娃娃 盲盒"), "盒玩・盲盒"); assert.equal(kind("絨毛娃娃", { box: 6, pk: "盲盒一盒" }), "盒玩・盲盒"); assert.equal(kind("絨毛娃娃"), "絨毛娃娃");
  assert.equal(kind("折疊傘 收納袋"), "雨傘雨具"); assert.equal(kind(""), "生活雜貨"); assert.equal(kind(undefined), "生活雜貨");
});

test("一次找很多詞：跟一個一個比的結果一樣（前面的優先）", () => {
  const lists = [["甲", ["貓", "大貓"]], ["乙", ["貓咪", "狗", "ab"]], ["丙", ["大貓咪娃娃", "娃"]], ["丁", ["b"]]], fast = G.finder(lists), slow = (t) => lists.find(([, words]) => words.some((w) => t.includes(w)))?.[0];
  const bits = ["貓", "大", "咪", "娃", "狗", "a", "b", " ", "x"];
  for (let i = 0; i < 6000; i++) { let t = ""; for (let k = i; k; k = Math.floor(k / 9)) t += bits[k % 9]; assert.equal(fast(t), slow(t), t); }
});

test("同一款的不同角色、尺寸收成一家；只有一個的不收", () => {
  assert.deepEqual(G.famOf({ n: "亮面束口袋／美樂蒂" }), ["亮面束口袋", "美樂蒂"]);
  assert.deepEqual(G.famOf({ n: "美樂蒂 亮面束口袋 L" }), ["亮面束口袋", "美樂蒂 L"]);
  const list = [raw({ k: "a", n: "亮面束口袋 L 美樂蒂" }), raw({ k: "b", n: "亮面束口袋 S 美樂蒂" }), raw({ k: "c", n: "亮面束口袋 S 酷洛米" }), raw({ k: "d", n: "單獨一個杯子" }), raw({ k: "e", n: "亮面束口袋 S 布丁狗", b: "別的牌子" })];
  const items = G.buildCatalog({ catalog: list }, { now: NOW }).items, of = (id) => items.find((x) => x.id === id);
  assert.equal(of("a").famKey, of("b").famKey);
  assert.equal(of("a").fam, "亮面束口袋");
  assert.ok(of("b").famAt < of("a").famAt, "小的尺寸排前面");
  assert.equal(of("d").fam, undefined);
  assert.equal(of("e").fam, undefined, "不同牌子不收在一起");
});

test("女裝：一款一個商品，顏色對到下單的代號；沒標價的是私訊報價", () => {
  const w = G.toWomen({ id: "R01", n: "高腰牛仔褲", c: "kr", p: 1010, v: 890, co: "藍、黑", sz: "S/M/L｜腰圍 64–72", m: "內刷毛・韓國東大門新品直送", img: "https://x.test/r01.jpg", keys: { 藍: "K-1", 黑: "K-2" } });
  assert.deepEqual([w.line, w.min, w.colors, w.sizes, w.origin, w.stock], ["women", 2, ["藍", "黑"], ["S", "M", "L"], "kr", "now"]);
  assert.equal(w.spec, "腰圍 64–72｜內刷毛");
  assert.equal(w.keys.黑, "K-2");
  const q = G.toWomen({ id: "Q01", n: "羽絨", c: "cn", sz: "", co: "" });
  assert.deepEqual([q.quote, q.cat, q.sizes, q.retail], [true, "w-more", ["F"], undefined]);
});

const proxy = (more) => ({ id: "CK1", name: "兔兔玩偶", ip: "吉伊卡哇", country: "日本", mode: "buy", unit: 456, state: "open", imgs: ["/a.jpg"], variants: [{ i: 0, n: "小八", limit: 3, img: "/b.jpg" }, { i: 1, n: "兔兔" }], ship: "預購，2027 年 3 月下旬發售", rv: "r1", ...more });
test("代購：款式、限購、開賣和結單時間；補運費、下架的不當商品；結單的排最後", () => {
  const it = G.toDaigou(proxy({ publishMs: NOW + HOUR, closeMs: NOW + DAY, totalLimit: 5 }), { base: "https://s.test", now: NOW });
  assert.deepEqual([it.dg.mode, it.dg.only, it.dg.totalLimit, it.dg.rv, it.packText, it.origin], ["buy", true, 5, "r1", "每款限 3 個", "jp"]);
  assert.deepEqual([it.dg.openAt, it.dg.closeAt, it.shipText], [NOW + HOUR, NOW + DAY, "3 月下旬"]);
  assert.deepEqual(it.dg.variants.map((v) => [v.id, v.name, v.limit]), [["0", "小八", 3], ["1", "兔兔", undefined]]);
  assert.deepEqual(it.imgs, ["https://s.test/a.jpg", "https://s.test/b.jpg"]);
  assert.equal(G.toDaigou(proxy({ kind: "ship" })), null);
  assert.equal(G.toDaigou(proxy({ state: "off" })), null);
  assert.equal(G.toDaigou(proxy({ unit: 0 })).quote, true, "還沒公布價格的不能買");
  assert.ok(G.toDaigou(proxy({ state: "closed" }), { at: 0 }).added < G.toDaigou(proxy(), { at: 50 }).added);
  assert.equal(G.toDaigou(proxy({ ship: "2026 年 10 月" }), { now: NOW }).shipText, undefined, "日子過了就不寫");
  assert.equal(G.toDaigou(proxy({ country: "韓國", mode: "self" })).origin, "kr");
});

test("整份合起來：少了哪一份都還能開；會員方案、沒有價格的不放進來", () => {
  const all = { catalog: [raw(), raw({ k: "p2", g: 0 }), raw({ k: "p3", mem: 1 }), raw({ k: "p4", img: "" }), raw({ k: "p5", g: 0, inq: 1, n: "大抱枕" }), raw({ k: "p6", hid: 1, n: "藏起來的" })], hot: ["p5", "p1"], pools: { pct: { "湊單組 AB12CD": 41.4 } },
    women: [{ id: "R1", n: "外套", c: "kr", p: 500, sz: "F", co: "黑" }], daigou: { products: [proxy(), proxy({ kind: "ship", id: "SHIPPING" })] } };
  const c = G.buildCatalog(all, { now: NOW });
  assert.deepEqual(c.items.map((x) => x.id), ["p1", "p5", "p6", "R1", "CK1"]);
  assert.equal(c.items.find((x) => x.id === "p5").hot, 1);
  assert.deepEqual(c.pools.map((p) => [p.id, p.pct, p.kind]), [["湊單組 AB12CD", 41, "normal"]]);
  assert.deepEqual(c.cats.filter((x) => x.line !== "jp").map((x) => [x.id, x.count]), [["w-kr", 1], ["dg-jp", 1]]);
  assert.deepEqual(G.buildCatalog({}, { now: NOW }).items, []);
  assert.doesNotMatch(JSON.stringify(c), FORBIDDEN);
});

test("自動去背照：三區都對得上；店裡換過照片的、清單壞掉或沒拿到，照舊放原本的照片", () => {
  const base = "https://shop.test", women = [{ id: "R1", n: "外套", c: "kr", p: 500, sz: "F", co: "黑", img: "https://pics.test/r1.jpg" }], daigou = { products: [proxy({ image: "https://pics.test/ck.jpg", images: ["https://pics.test/ck.jpg"] })] };
  const all = { catalog: [raw(), raw({ k: "p2" }), raw({ k: "p3" })], women, daigou }, plain = G.buildCatalog(all, { now: NOW, base }), of = (c, id) => c.items.find((x) => x.id === id), key = (id) => photoKey(of(plain, id).img.replace(base, ""));
  assert.ok(plain.items.every((x) => !hasCut(x) && shotSrc(x) === x.img && canLead(x)));
  const week = { cuts: { p1: [300, 400, key("p1"), 1], p2: [900, 300, "old", 1], R1: [300, 900, key("R1"), 0], CK1: [500, 500, key("CK1"), 1], 不認得: [1, 1, "a", 1] }, no: { p3: ["一張圖好幾樣", key("p3")] } };
  const c = G.buildCatalog({ ...all, week }, { now: NOW, base });
  assert.equal(shotSrc(of(c, "p1")), `${base}/media/week/p1.webp`);
  assert.equal(shotRatio(of(c, "p1")), 0.75);
  assert.ok(pageOf(of(c, "p1")), "沒寫顏色的照角色分");
  assert.deepEqual(["p1", "p2", "p3", "R1", "CK1"].map((id) => [hasCut(of(c, id)), canLead(of(c, id))]), [[true, true], [false, true], [false, false], [true, false], [true, true]]);
  for (const bad of [null, "壞掉", { cuts: [] }, { cuts: { p1: [0, 0, key("p1"), 1] } }, { cuts: { p1: { x: 1 } }, no: "壞" }]) assert.deepEqual(G.buildCatalog({ ...all, week: bad }, { now: NOW, base }).items, plain.items);
});

test("自動去背照：店裡自己轉的照片，網頁和手機 app 都對得上", () => {
  const site = "https://shop.test", key = photoKey;
  // 商品清單寫的是整個網址；去背的工作（tools/week/want.mjs）記的是拿掉網站以後的那一段
  const list = { catalog: [raw({ img: `${site}/shop/i/a1` }), raw({ k: "p2", img: `${site}/shop/i/b2` }), raw({ k: "p3", img: `${site}/shop/i/new` })], daigou: { products: [proxy({ imgs: ["/daigou/img/c3"] })] } };
  const week = { cuts: { p1: [300, 400, key("/shop/i/a1"), 1], p3: [300, 400, key("/shop/i/old"), 1], CK1: [500, 500, key("/daigou/img/c3"), 1] }, no: { p2: ["還在打樣的照片", key("/shop/i/b2")] } };
  for (const base of ["", site]) {      // 網頁不用寫網站，手機 app 要寫
    const c = G.buildCatalog({ ...list, week }, { now: NOW, base }), of = (id) => c.items.find((x) => x.id === id);
    assert.deepEqual(["p1", "p2", "p3", "CK1"].map((id) => [hasCut(of(id)), canLead(of(id))]), [[true, true], [false, false], [false, true], [true, true]], base || "網頁");
    assert.equal(shotSrc(of("p1")), `${base}/media/week/p1.webp`);
  }
  assert.notEqual(key("https://pics.test/shop/a.jpg"), key("/shop/a.jpg"), "別的網站的照片，整個網址都算");
});

/* ------------------------------------------------------------------ 查商品：用正式版的資料 */

test("查商品：同款收成一個、藏起來的不出現、湊單進度和剩幾個可以單獨更新", async () => {
  const list = [raw({ k: "a", n: "亮面束口袋 美樂蒂" }), raw({ k: "b", n: "亮面束口袋 酷洛米" }), raw({ k: "c", n: "吉伊卡哇 相框", c: ["吉伊卡哇"], su: 1, m: "湊單組 ZZ9" }), raw({ k: "h", n: "藏起來的", hid: 1 }), raw({ k: "z", n: "出清杯", clr: 1, stk: 5, c: ["跳樓大拍賣"] })];
  const build = () => G.buildCatalog({ catalog: list, daigou: { products: [proxy({ closeMs: NOW + DAY }), proxy({ id: "CK2", state: "closed", closeMs: NOW - DAY })] } }, { now: NOW });
  await C.loadCatalog(build(), NOW);
  assert.equal(C.listItems({ line: "jp" }).length, 4);
  assert.equal(C.listItems({ line: "jp", fold: true }).length, 3);
  assert.equal(C.listItems({ q: "吉伊卡哇相框" })[0].id, "c", "沒打空格也找得到");
  assert.equal(C.listItems({ q: "酷洛米" }).length, 1);
  assert.ok(C.getItem("h"), "藏起來的還是認得（別的商品會帶過去）");
  assert.deepEqual(C.itemsOfPool("湊單組 ZZ9").map((x) => x.id), ["c"]);
  assert.deepEqual(C.listItems({ pool: "少量・吉伊卡哇 相框" }).map((x) => x.id), ["c"]);
  C.setPools({ "湊單組 ZZ9": 100, "湊單組 AB12CD": 33.3 });
  assert.deepEqual([C.getPool("湊單組 ZZ9").state, C.getPool("湊單組 AB12CD").pct], ["full", 33]);
  C.setPools({});
  assert.equal(C.getPool("湊單組 ZZ9").pct, 0, "沒列到的就是還沒有人付款");
  C.setLeft({ z: 2 });
  assert.equal(C.getItem("z").left, 2);
  assert.equal(C.getItem("a").added, tw(2026, 12, 20), "時間本來就是真的，不再換算");
  C.useSource(async () => G.buildCatalog({ catalog: list.slice(0, 1) }, { now: NOW }));
  await C.reloadCatalog();
  assert.equal(C.listItems({}).length, 1);
  C.useSource(async () => { throw new Error("斷線"); });
  await C.reloadCatalog();
  assert.equal(C.listItems({}).length, 1, "拿不到就用手上這一份");
});

test("代購小字：已結單、還沒開放、價格還沒公布、快結單", () => {
  const say = (more) => { const x = cardLine(G.toDaigou(proxy(more), { now: Date.now() })); return x.end ? "倒數" : x.text; };
  assert.match(say({ state: "closed", closeMs: Date.now() - DAY }), /已結單/);
  assert.match(say({ publishMs: Date.now() + DAY }), /開放|開賣/);
  assert.match(say({ unit: 0, state: "tba" }), /價格/);
  assert.doesNotMatch(say({}), /undefined|NaN|null/);
});

test("正式版的商品顏色照角色分，同一個角色都一樣；沒有見過的角色也有顏色", () => {
  const a = G.toItem(raw(), { now: NOW }), b = G.toItem(raw({ k: "p9", n: "美樂蒂 杯子" }), { now: NOW });
  assert.equal(pageOf(a), pageOf(b));
  assert.match(pageOf({ id: "x", series: "沒見過的角色", line: "jp" }), /^(cover|lemon|sky|pink|alt)$/);
});

/* ------------------------------------------------------------------ 訂單 */

const L = (id, m, org, eta) => ({ id, name: id, qty: 3, price: 10, sub: 30, pool: m, grp: m, org, eta });
const live = (more) => ({ id: "ZO1", line: "jp", at: NOW - DAY, status: "已付款", times: { 待付款: NOW - DAY, 已付款: NOW - DAY }, lines: [], groups: [], ...more });

test("一家廠商有三國的貨：日本的湊單，韓國、中國的分出來；預購的再分一組", () => {
  const o = O.fitOrder(live({ lines: [L("j", "M1", "jp"), L("k", "M1", "kr"), L("k2", "M2", "kr"), L("c", "M1", "cn"), L("kp", "M1", "kr", "預計 1月下旬到貨"), L("j2", "M2", "jp")], groups: [{ pool: "M1", label: "湊單組 M1", pct: 40, state: "pool", nth: 2 }, { pool: "M2", label: "湊單組 M2", pct: 10, state: "pool" }] }));
  assert.deepEqual(o.groups.map((g) => [g.pool, g.state, g.origin]), [["M1", "pool", undefined], ["direct-kr", "direct", "kr"], ["direct-kr-pre", "direct", "kr"], ["direct-cn", "direct", "cn"], ["M2", "pool", undefined]]);
  assert.deepEqual(o.lines.filter((l) => l.grp === "direct-kr").map((l) => l.id), ["k", "k2"], "不同廠商、走到同一步的合成一組");
  const pre = o.groups.find((g) => g.pool === "direct-kr-pre");
  assert.equal(pre.ship, "1 月下旬");
  assert.ok(pre.shipAt > NOW);
});

test("湊單組的代號只寫最後三碼；剛好一樣的多寫一碼；少量、拍賣照原樣；訂單寫的跟商品頁一樣", () => {
  const ids = ["湊單組 1TVCMO1", "湊單組 79ZR5T", "少量・測試吊飾", "跳樓大拍賣", "湊單組 1AAR5T", "湊單組 M4"];
  assert.deepEqual([...poolLabels(ids).values()], ["湊單組 MO1", "湊單組 ZR5T", "少量・測試吊飾", "跳樓大拍賣", "湊單組 AR5T", "湊單組 M4"]);
  assert.deepEqual([...poolLabels(["湊單組 1TVCMO1", "湊單組 1TVCMO1"]).values()], ["湊單組 MO1"], "同一組出現兩次不算撞名");
  const pools = G.poolsOf([{ pool: "湊單組 1TVCMO1", small: { pool: "少量・測試吊飾" } }, { pool: "湊單組 79ZR5T" }], { "湊單組 1TVCMO1": 15 });
  assert.deepEqual(pools.map((p) => [p.id, p.label, p.pct]), [["湊單組 1TVCMO1", "湊單組 MO1", 15], ["湊單組 79ZR5T", "湊單組 R5T", 0], ["少量・測試吊飾", "少量・測試吊飾", 0]]);
  const g = (id) => ({ pool: id, label: id, pct: 15, state: "pool" }), of = (id, get) => O.fitOrder(live({ lines: [L("j", id, "jp")], groups: [g(id)] }), undefined, get).groups[0].label;
  assert.equal(of("湊單組 79ZR5T", () => ({ label: "湊單組 ZR5T" })), "湊單組 ZR5T", "跟商品頁一樣");
  assert.equal(of("湊單組 79ZR5T"), "湊單組 R5T", "那一組已經沒有商品了，自己縮短");
  assert.equal(of("少量・測試吊飾"), "少量・測試吊飾");
  const long = "三麗鷗 吐司捏捏吊飾 Hello Kitty 凱蒂貓 吊飾", [a, b] = [raw({ k: "p2", n: long, su: 3 }), raw({ su: 3 })].map((x) => G.toItem(x, { now: NOW }));
  assert.deepEqual(G.poolsOf([a, b]).filter((x) => x.kind === "small").map((x) => [x.id, x.label]), [["少量・" + long.slice(0, 24), `少量・${long.slice(0, 24)}…`], ["少量・美樂蒂 亮面吊飾", "少量・美樂蒂 亮面吊飾"]], "名字被切短的補「…」，編號不變");
});

test("整家都是韓國的：不留空的湊單組；到貨、寄出的狀態跟著廠商走，寄件單號也帶過去", () => {
  const o = O.fitOrder(live({ status: "已到貨", lines: [L("k", "M1", "kr"), L("j", "M2", "jp")], groups: [{ pool: "M1", label: "M1", pct: 100, state: "sh", at: NOW, track: "TW1" }, { pool: "M2", label: "M2", pct: 100, state: "po", at: NOW - 3 * DAY }] }));
  assert.deepEqual(o.groups.map((g) => [g.pool, g.state, g.track]), [["direct-kr", "sh", "TW1"], ["M2", "po", undefined]]);
  const p = O.fitOrder(live({ lines: [L("k", "M1", "kr")], groups: [{ pool: "M1", label: "M1", pct: 100, state: "po", at: NOW - 2 * DAY }] })).groups[0];
  assert.deepEqual([p.state, p.po], ["direct", NOW - 2 * DAY], "不用湊單的：叫貨了記在 po，日期從那天算");
});

test("只寫「預購」沒寫時間的：等廠商確認；女裝用商品的名字；代購原樣帶過去", () => {
  assert.equal(O.fitOrder(live({ lines: [L("k", "M1", "kr", "預購")], groups: [{ pool: "M1", label: "M1", pct: 0, state: "pool" }] })).groups[0].ship, "廠商確認時間後");
  const w = (get) => O.fitOrder(live({ line: "women", lines: [{ id: "R01", name: "韓系女裝 高腰牛仔褲（藍）R01・尺寸 M", variant: "藍・M", qty: 1, org: "kr" }], groups: [{ pool: "women", label: "女裝", state: "direct" }] }), get);
  assert.equal(w(() => ({ name: "高腰牛仔褲（新版）" })).lines[0].name, "高腰牛仔褲（新版）");
  assert.equal(w(() => null).lines[0].name, "高腰牛仔褲", "商品下架了，也只留款式名字");
  assert.equal(w(() => null).groups[0].origin, "kr");
  const d = live({ line: "daigou", lines: [{ id: "CK1", name: "兔兔", qty: 1 }] });
  assert.deepEqual(O.fitOrder(d).lines, d.lines);
});

test("送單：代號、尺寸、少量叫貨、會員方案都換對；對不到代號的先擋下來", () => {
  assert.deepEqual(O.splitVariant("米白・M"), ["米白", "M"]);
  assert.deepEqual(O.splitVariant("黑・白・L"), ["黑・白", "L"]);
  assert.deepEqual(O.splitVariant(""), ["", ""]);
  const w = { line: "women", id: "R1", keys: { 藍: "K1" } };
  assert.deepEqual(O.sendLine({ item: w, variant: "藍・M", qty: 2 }), { k: "K1", v: "M", q: 2 });
  assert.deepEqual(O.sendLine({ item: { line: "jp", id: "p1" }, small: true, qty: 4 }), { k: "p1|S", q: 4 });
  assert.deepEqual(O.sendLine({ plan: { id: "vip" } }), { k: "MEMBER|VIP", q: 1 });
  assert.equal(O.cannotSend([{ item: w, variant: "紅・M", qty: 1 }, { item: w, variant: "藍・M", qty: 1 }]).length, 1);
});

test("剛改過的先用手上這一份；伺服器跟上了、時間過了就聽伺服器的", () => {
  const mine = live({ id: "A", status: "已回報匯款" }), recent = new Map([["A", { order: mine, until: NOW + 1000 }], ["B", { order: live({ id: "B", at: NOW }), until: NOW + 1000 }]]);
  let out = O.mergeRecent([live({ id: "A", status: "待付款" })], recent, NOW);
  assert.deepEqual(out.map((o) => [o.id, o.status]), [["B", "已付款"], ["A", "已回報匯款"]]);
  out = O.mergeRecent([live({ id: "A", status: "已付款" })], recent, NOW);
  assert.equal(out.find((o) => o.id === "A").status, "已付款", "伺服器比較新就用伺服器的");
  assert.equal(O.mergeRecent([live({ id: "A", status: "已取消" })], recent, NOW).find((o) => o.id === "A").status, "已取消");
  const ship = new Map([["A", { order: live({ id: "A", status: "已到貨", ship: "first" }), until: NOW + 9 }]]);
  assert.equal(O.mergeRecent([live({ id: "A", status: "已到貨" })], ship, NOW)[0].ship, "first");
  assert.deepEqual(O.mergeRecent([], recent, NOW + 5000), []);
  assert.equal(recent.size, 0);
});

/* ------------------------------------------------------------------ 付款資料 */

test("老闆打的付款資料：一行一行排好；帳號複製只留數字；連結可以直接按", () => {
  assert.deepEqual(payRows("銀行：示範銀行（000）\n帳號：0000-0000-0000-00\n\n戶名：示範"), [{ k: "銀行", v: "示範銀行（000）" }, { k: "帳號", v: "0000-0000-0000-00", copy: "00000000000000" }, { k: "戶名", v: "示範" }]);
  assert.deepEqual(payRows("示範銀行 000-000000000000"), [{ k: "", v: "示範銀行 000-000000000000", copy: "000000000000" }], "前面三碼是銀行代碼，不算在帳號裡");
  assert.equal(payRows("帳號：123-456-789012")[0].copy, "123456789012", "帳號本來就分三段的，整串都要");
  assert.equal(payRows("帳號：123-018-0001234")[0].copy, "1230180001234", "後面還有十個數字，但 123 不是銀行代碼");
  assert.equal(payRows("示範銀行（000）\n帳號 822-0000000000000")[1].copy, "8220000000000000", "代碼另外寫明了是 000，前面的 822 就是帳號的一部分");
  assert.equal(payRows("銀行代碼：822\n帳號 822-000000000000")[1].copy, "000000000000");
  assert.equal(payRows("822 000000000000")[0].copy, "000000000000");
  assert.deepEqual(payRows("LINE Pay：https://pay.test/abc。"), [{ k: "LINE Pay", v: "", href: "https://pay.test/abc" }]);
  assert.equal(payRows("電話 0900-000").at(0).copy, undefined);
  assert.deepEqual(payRows("戶名：示範 電話 0900-000-000"), [{ k: "戶名", v: "示範 電話 0900-000-000" }], "電話不是帳號，不能叫客人複製去匯款");
  assert.deepEqual(payRows("帳號：００００－１２３４５６７８"), [{ k: "帳號", v: "００００－１２３４５６７８", copy: "000012345678" }], "全形的數字也能複製");
  assert.deepEqual(payRows(""), []);
});

/* ------------------------------------------------------------------ 跟伺服器講話 */

const { ask, tokenBox } = await import("../js/live/api.js");
const real = { fetch: globalThis.fetch, location: globalThis.location, history: globalThis.history, localStorage: globalThis.localStorage };
const answer = (status, body) => { globalThis.fetch = async () => ({ status, json: async () => { if (body === undefined) throw new Error("不是 JSON"); return body; } }); };
after(() => { for (const [k, v] of Object.entries(real)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; });

test("伺服器說不行：把原因照原樣講給客人聽；要重新登入的另外標", async () => {
  answer(200, { ok: true, login: true, n: 1 });
  assert.equal((await ask("/x")).n, 1, "ok 又寫 login 是「你已經登入」，不是要你登入");
  answer(200, { ok: false, error: "這款賣完了" });
  await assert.rejects(ask("/x"), (e) => e.message === "這款賣完了" && !e.login && e.known);
  for (const [status, body] of [[401, { ok: false }], [200, { ok: false, login: true, error: "請先登入" }], [200, { ok: false, link: "/login" }]]) { answer(status, body); await assert.rejects(ask("/x"), (e) => e.login === true); }
  answer(502, undefined);
  await assert.rejects(ask("/x"), (e) => e.net === true && /502/.test(e.message));
  answer(500, { ok: false, error: "系統暫時出錯" });
  await assert.rejects(ask("/x"), (e) => e.net === true, "做到一半出錯：不知道做了沒");
  answer(503, { ok: false, error: "價格更新中" });
  await assert.rejects(ask("/x"), (e) => !e.net && e.message === "價格更新中", "清楚說現在不行：不用去查");
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(ask("/x"), (e) => e.net === true && !/fetch/i.test(e.message));
});

test("登入代號：從網址收下來、把網址清乾淨；亂寫的不收；登出就忘掉", () => {
  const kept = new Map(), good = `U${"0".repeat(32)}.${"a".repeat(22)}`;
  let url = "";
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  globalThis.history = { state: null, replaceState: (_, __, u) => { url = u; } };
  const go = (search) => { globalThis.location = { search, pathname: "/app/", hash: "" }; return tokenBox("t1"); };
  let box = go(`?t=${good}&a=1`);
  assert.equal(box.take(), good);
  assert.equal(url, "/app/?a=1");
  assert.equal(kept.get("t1"), good);
  box = go("");
  assert.equal(box.take(), good, "下次打開還記得");
  // 伺服器不收這一個了，可是別的視窗已經換成新的：存著的新的要留下來，重新打開就接得回去
  const newer = `${good}k3f9ab12`;
  kept.set("t1", newer);
  box.drop(good);
  assert.equal(box.value, "");
  assert.equal(box.take(), newer);
  box.drop(newer);
  assert.equal(kept.has("t1"), false, "存著的就是不收的那一個：忘掉");
  box = go(`?t=${good}`);
  box.take();
  kept.set("t1", newer);
  box.drop();
  assert.equal(box.value, "");
  assert.equal(kept.has("t1"), false, "自己按登出：不管存著的是哪一個都忘掉");
  assert.equal(go("?t=<script>").take(), "");
});

/* ------------------------------------------------------------------ 接上伺服器之後的購物車、訂單 */

const calls = [];
test("接上伺服器：不帶示範資料；送單、付款、寄法、取消、補運費都交給伺服器；沒收到前不動購物車", async () => {
  await C.loadCatalog(G.buildCatalog({ catalog: [raw({ g: 600, v: 500 })], pools: { pct: {} } }, { now: NOW }), NOW);
  const remote = {
    order: async (d) => { calls.push(["order", d.order.lines.length]); if (remote.bad) throw new Error("這款剛剛下架了"); const o = { ...d.order, id: "ZO261222AAAA" }; S.commitOrder({ ...d, order: o }); return { orders: [o], error: "" }; },
    pay: async (id, five) => { calls.push(["pay", id, five]); return S.putOrder({ ...S.getOrder(id), status: "已回報匯款", paid5: five }); },
    ship: async (id, how) => { calls.push(["ship", id, how]); }, cancel: async (id) => { calls.push(["cancel", id]); },
    fee: async (x) => { calls.push(["fee", x.order.id, x.amount, x.pay]); return S.putOrder(S.feeOrder(x.order, { id: "ZD261222FEE1", amount: x.amount, pay: x.pay }, NOW)); }, info: () => ({ pay: { bank: "帳號" }, news: [], fee: { max: 20000 } }), logout() {},
  };
  S.connect(remote);
  assert.ok(S.isLive());
  assert.deepEqual([S.listOrders().length, S.session.get().cart.length, S.liveTier()], [0, 0, "none"], "示範的訂單、會員不會混進來");
  S.syncAccount({ user: { name: "測試", tier: "gen", until: Date.now() + DAY, coupons: { dom: 1, intl: 0 }, credit: [], pack: 0 }, orders: [] });
  assert.equal(S.liveTier(), "gen");
  S.cartAdd("p1", 24);
  remote.bad = true;
  await assert.rejects(S.sendOrder({ line: "jp", pay: "bank", pickup: PICKUP }), /剛剛下架/);
  assert.equal(S.cartQty("p1"), 24, "沒送成，購物車要留著");
  assert.equal(S.listOrders().length, 0);
  remote.bad = false;
  const sent = await S.sendOrder({ line: "jp", pay: "bank", pickup: PICKUP });
  assert.equal(sent.orders[0].id, "ZO261222AAAA");
  assert.equal(S.cartCount("jp"), 0);
  await S.sendPay("ZO261222AAAA", "12345");
  assert.equal(S.getOrder("ZO261222AAAA").status, "已回報匯款");
  await S.sendShip("ZO261222AAAA", "first");
  await S.sendCancel("ZO261222AAAA");
  assert.equal(S.cancelBlock("ZO261222AAAA"), "", "能不能取消由伺服器決定");
  S.putOrder({ ...S.getOrder("ZO261222AAAA"), id: "ZD1", line: "daigou", groups: [], lines: [{ id: "CK1", name: "兔兔", qty: 1, price: 1, sub: 1, mode: "buy" }] });
  await assert.rejects(S.sendFee({ id: "ZD1", amount: 0 }), /運費金額/);
  await assert.rejects(S.sendFee({ id: "ZD1", amount: 20001 }), /運費金額/);
  const fee = await S.sendFee({ id: "ZD1", amount: 338, pay: "linepay" });
  assert.deepEqual([fee.ref, fee.total, S.feeOf("ZD1").id], ["ZD1", 338, "ZD261222FEE1"]);
  assert.deepEqual(S.mainOrders().map((o) => o.id).sort(), ["ZD1", "ZO261222AAAA"], "運費單跟著原本那張，不自己佔一張");
  assert.deepEqual(calls.map((c) => c[0]), ["order", "order", "pay", "ship", "cancel", "fee"]);
  assert.equal(S.shopInfo().pay.bank, "帳號");
});
