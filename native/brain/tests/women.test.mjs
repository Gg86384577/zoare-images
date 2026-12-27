// 女裝內頁（老闆 12/27「女裝內頁可以」定案的樣子）：手機拿到的跟網頁版同一套 — 三區的紙、列表怎麼分怎麼篩、卡片上寫什麼、顏色×尺寸的表、最下面那一條
import test from "node:test";
import assert from "node:assert/strict";
import { phone } from "./phone.mjs";
import { kinds } from "./shopwalk.mjs";
import { phrase } from "../shop/card.js";

const inside = async (o) => { const p = phone(o); await p.boot({}); await p.act("demoLogin", { way: "line" }); await p.boot({}); return p; };
const bare = (s) => s.replace(/[\u200b\u2060]/g, "").replace(/\u00a0/g, " "), HEX = /^#[0-9a-f]{6}$/i;

test("三區各有一張紙；客人換了顏色，IP批發那一張跟著換", async () => {
  const p = await inside(), a = p.view("theme").sheets;
  assert.deepEqual(Object.keys(a), ["jp", "women", "daigou"]);
  for (const s of Object.values(a)) for (const k of ["paper", "ink", "tint", "text"]) assert.match(s[k], HEX);
  await p.act("color", { id: "iris" });
  assert.notEqual(p.view("theme").sheets.jp.paper, a.jp.paper); assert.deepEqual(p.errors(), []); p.off();
});

test("女裝列表：照款式分、可以篩顏色和尺寸；選了什麼寫得出來，拿掉就回來", async () => {
  const p = await inside(), at = (x = {}) => p.view("browse", { line: "women", n: 60, ...x }), all = at();
  assert.deepEqual([all.title, all.find, all.shelf.key, all.shelf.pics, all.shelf.list[0].name, all.count, all.note.lead], ["全部女裝", "找衣服、款式", "look", false, "全部", 19, "每款 2 件起"]);
  assert.equal(all.sort, all.sorts[0].id);
  const look = all.shelf.list[1], some = at({ look: look.id });
  assert.deepEqual([some.title, some.shelf.on, some.count, some.chosen], [look.name, look.id, look.n, []]);
  const { groups } = p.view("sifting", { line: "women" }), of = (key) => groups.find((g) => g.key === key);
  assert.deepEqual(groups.map((g) => g.title).slice(0, 3), ["顏色", "尺寸", "價格"]); assert.ok(of("tone").opts.every((o) => HEX.test(o.dot)));
  for (const g of groups) for (const o of g.opts) assert.equal(at({ [g.key]: o.id }).count, o.n, `${g.title} ${o.name}：寫幾款就真的有幾款`);
  const two = { tone: "blue", size: "M" }, got = at(two), sheet = p.view("sifting", { line: "women", ...two });
  assert.deepEqual([got.chosen.map((x) => x.name), sheet.count, sheet.any, sheet.groups.find((g) => g.key === "size").on], [["藍", "尺寸 M"], got.count, true, "M"]);
  assert.ok(got.items.every((c) => c.line === "women"));
  const none = at({ q: "沒有這種衣服" }); assert.deepEqual([none.empty.title, none.empty.go, none.empty.loose], ["找不到\n「沒有這種衣服」", "看全部商品", 0]);
  const tight = at({ tone: "purple", size: "XL", price: "2000-" }).empty; assert.match(tight.go, /^拿掉條件（\d+ 款）$/);
  assert.deepEqual(p.errors(), []); p.off();
});

test("別區的條件不會帶過來：在女裝選的款式，換到批發不算", async () => {
  const p = await inside(), all = p.view("browse", { line: "jp" });
  assert.equal(p.view("browse", { line: "jp", look: "褲裝" }).count, all.count); assert.equal(all.shelf.key, "cat"); assert.ok(all.shelf.pics);
  assert.deepEqual(p.view("browseStart", { cat: "w-new" }), { line: "women", q: "", want: { cat: "w-new", look: "", pool: "", sort: "" } });
  assert.equal(p.view("browseStart", { q: "大衣", line: "jp" }).line, "women"); assert.equal(p.view("browseStart", { line: "women", look: "褲裝", sort: "price-asc" }).want.sort, "price-asc"); p.off();
});

test("衣服的卡片：原本的照片整張放、色點和尺寸、換行的記號拿掉就是品名", async () => {
  const p = await inside(), { items } = p.view("browse", { line: "women", n: 60 });
  for (const c of items) { assert.equal(c.shot.cut, false, c.id); assert.ok(bare(c.nice).length >= 4 && c.name.includes(bare(c.nice).slice(0, 4)), c.nice); for (const d of c.dots) for (const x of d.split(" ")) assert.match(x, HEX); }
  const w01 = items.find((c) => c.id === "w01"); assert.deepEqual([w01.dots.length, w01.more, w01.size, w01.price.n, w01.price.vip], [2, 0, "S–XL", 1010, 890]);
  p.off();
});

test("商品頁：好幾色好幾種尺寸的是一張表；最下面那一條跟著選了幾件變", async () => {
  const p = await inside(), at = (n) => p.view("wproduct", { id: "w01", picks: n ? [{ key: "藍・S", n }] : [] }), m = at(0);
  assert.deepEqual([m.plan.kind, m.plan.title, m.plan.say, m.plan.cols], ["table", "選顏色和尺寸", "每款 2 件起，可以混顏色、混尺寸", ["S", "M", "L", "XL"]]);
  assert.deepEqual(m.plan.rows.map((r) => [r.name, HEX.test(r.dot), r.cells[0].key]), [["藍", true, "藍・S"], ["黑", true, "黑・S"]]);
  assert.deepEqual([0, 1, 3].map((n) => at(n).bar), [{ ok: false, note: "一件", sum: 1010, word: null, label: "先選顏色和尺寸" }, { ok: false, note: "已選 1 件", sum: 1010, word: null, label: "還差 1 件" }, { ok: true, note: "已選 3 件", sum: 3030, word: null, label: "加入（3 件）" }]);
  assert.deepEqual([m.vip, m.say, m.more.length, m.all], [{ title: "VIP NT$890", text: null, go: true }, "韓國現貨・付款後約 1–2 週到台灣", 6, 19]);
  assert.ok(m.shots.length && m.shots.every((s) => !s.cut)); assert.ok(!m.rows.some((r) => ["顏色", "尺寸"].includes(r.k)), "上面看得到的不再寫一次");
  await p.act("cartAdd", { id: "w01", qty: 2, variant: "黑・M" }); assert.equal(at(0).plan.say, "購物車裡這款已經有 2 件，這次加幾件都可以。"); assert.equal(at(1).bar.ok, true);
  assert.deepEqual(p.errors(), []); p.off();
});

test("只有一種尺寸、只有一個顏色、什麼都只有一種：一列一種，直接調件數", async () => {
  const p = await inside(), of = (id) => p.view("wproduct", { id }).plan;
  assert.deepEqual([of("w13").kind, of("w02").kind, of("w11").kind], ["color", "size", "one"]);
  for (const id of ["w13", "w02", "w11"]) { const x = of(id); assert.ok(x.rows.every((r) => r.key && !r.cells.length) && !x.cols.length, id); assert.equal(kinds({ plan: x }).length, x.rows.length); }
  p.off();
});

test("還沒標價的：寫私訊報價，按鈕帶著選好的去問", async () => {
  const p = await inside(), m = p.view("wproduct", { id: "w17" }), k = kinds(m)[0], one = p.view("wproduct", { id: "w17", picks: [{ key: k, n: 2 }] });
  assert.deepEqual([m.price, m.bar], [null, { ok: true, note: "這款還沒標價", sum: null, word: "每款 2 件起", label: "用 LINE 問報價" }]);
  assert.equal(one.bar.word, "已選 2 件"); assert.ok(one.quoteAsk.message.includes(`${k} × 2 件`)); p.off();
});

test("買到付款：購物車、付款、訂單都在女裝的紙上；步驟條亮在「付款」，付好了全部亮；取消的單變白紙", async () => {
  const p = await inside(), who = { name: "收件人", phone: "0900000000", store: "測試門市" };
  await p.act("cartAdd", { id: "w01", qty: 2, variant: "藍・M" }); await p.act("line", { line: "women" });
  const cart = p.view("cart"); assert.deepEqual([cart.pg, cart.hero.ok], ["women", true]); assert.equal(bare(cart.groups[0].lines[0].good.name), "冬季加絨高腰喇叭牛仔褲");
  const { params } = await p.act("sendOrder", { line: "women", ...who }), paid = p.view("paid", { id: params.id });
  assert.deepEqual([paid.pg, paid.at, paid.step], ["women", "pay", 3]);
  const o = p.view("order", { id: params.id }); assert.deepEqual([o.pg, o.zone, bare(o.head.join(""))], ["women", "women", "等你付款"]);
  await p.act("cancel", { id: params.id }); assert.equal(p.view("order", { id: params.id }).pg, "paper");
  await p.act("cartDrop", { id: "w01", variant: "藍・M" }).catch(() => {}); await p.act("line", { line: "jp" }); assert.equal(p.view("cart").pg, "jp", "空的購物車也在那一區的紙上");
  assert.deepEqual(p.errors(), []); p.off();
});

test("長的句子只在標點後面換行：數字跟單位、「1–2 週」不會拆成兩行", async () => {
  const p = await inside(), note = p.view("browse", { line: "women" }).note.text, dg = p.view("browse", { line: "daigou" });
  assert.equal(phrase("付款後約 1–2 週到台灣。"), "付\u2060款\u2060後\u2060約 1\u2060–\u20602\u00a0週\u2060到\u2060台\u2060灣。"); assert.equal(phrase("一二三四五六七八九十一二三四五", 14), "一二三四五六七八九十一二三四五", "太長的照平常那樣拆");
  assert.equal(bare(note), "，可以混顏色、混尺寸。付款後約 1–2 週到台灣。"); assert.equal(bare(dg.note.text), "：現在付商品款或代購費，到貨秤重後再補運費。");
  assert.equal(bare(dg.items.find((c) => c.id === "d02").say), "商品款自己在官網付・每人每款限 1 個"); p.off();
});
