// 逛逛的篩選（js/data/sift.js）、衣服的顏色（cloth.js）、女裝怎麼選（combo.js、shop/wproduct.js 的 womenBar）、三區的紙（palette.js 的 zoneVars）
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ready } from "./helpers.mjs";
import { listItems, catsOf } from "../js/data/catalog.js";
import { priceOf } from "../js/data/rules.js";
import * as S from "../js/data/session.js";
import * as F from "../js/data/front.js";
import { SORTS, sortsOf, wearName, blank, picked, sift, groupsOf, chosen } from "../js/data/sift.js";
import { TONES, toneOf, tonesOf, clothHex, clothDots } from "../js/data/cloth.js";
import { pickPlan, comboKey, sizeName } from "../js/data/combo.js";
import { womenBar } from "../js/shop/wproduct.js";
import { SWATCHES, DEFAULT_COLOR, sheetsOf, zoneVars, bookOf } from "../js/data/palette.js";

await ready();
beforeEach(async () => { await ready(); S.resetSession(); });
const ZONES = ["jp", "women", "daigou"];

test("篩選旁邊寫幾款，按下去就真的是幾款：一個條件都沒加、已經加了一個、正在找字，都一樣", () => {
  let n = 0;
  for (const line of ZONES) for (const tier of ["none", "vip"]) {
    const from = [[blank(line), ""], ...groupsOf(line, blank(line), "", { tier }).map((g) => [{ ...blank(line), [g.key]: g.opts[0].id }, ""]), [blank(line), line === "women" ? "毛領" : "吉伊卡哇"]];
    for (const [c, q] of from) for (const g of groupsOf(line, c, q, { tier })) for (const o of g.opts) {
      assert.equal(o.n, sift(line, { ...c, [g.key]: o.id }, q, { tier }).length, `${line} ${tier}「${g.title}：${o.name}」已經加的：${JSON.stringify(chosen(line, c))} 找：${q}`);
      n += 1;
    }
  }
  assert.ok(n > 150, `量了 ${n} 個`);
});

test("只有一種的那一組不放、沒有的選項不放；批發分東西，女裝分顏色和尺寸，代購沒有價格這一組", () => {
  const keys = (line) => groupsOf(line, blank(line)).map((g) => g.key);
  assert.ok(keys("jp").includes("kind") && keys("jp").includes("price") && !keys("jp").includes("tone"));
  assert.ok(keys("women").includes("tone") && keys("women").includes("size") && !keys("women").includes("kind") && !keys("women").includes("stock"), "女裝都是現貨，不用分");
  assert.ok(!keys("daigou").includes("price") && !keys("daigou").includes("tone"));
  for (const line of ZONES) for (const g of groupsOf(line, blank(line))) { assert.ok(g.opts.length > 1, `${line} ${g.title} 只有一個可以選`); for (const o of g.opts) assert.ok(o.n > 0, `${line} ${o.name} 一款都沒有`); }
});

test("價格照看到的那一種分：VIP 看 VIP 價；剛好 300 的算在 300 以下那一段；沒標價的只在「私訊報價」", () => {
  const jp = groupsOf("jp", blank("jp")).find((g) => g.key === "price").opts, w = groupsOf("women", blank("women")).find((g) => g.key === "price").opts;
  for (const tier of ["none", "vip"]) for (const [line, opts] of [["jp", jp], ["women", w]]) {
    const seen = opts.flatMap((o) => sift(line, { ...blank(line), price: o.id }, "", { tier }).map((it) => it.id));
    assert.equal(new Set(seen).size, seen.length, "一個商品只在一段裡");
    for (const o of opts.filter((x) => x.id !== "ask")) { const [a, b] = o.id.split("-").map(Number); for (const it of sift(line, { ...blank(line), price: o.id }, "", { tier })) { const p = priceOf(it, tier); assert.ok(!it.quote && p > a && (!b || p <= b), `${it.id} ${p} 不在 ${o.name}`); } }
  }
  assert.ok(sift("women", { ...blank("women"), price: "ask" }).every((it) => it.quote));
  assert.equal(sift("women", { ...blank("women"), price: "ask" }).length, listItems({ line: "women" }).filter((it) => it.quote).length);
});

test("加了哪些條件：寫得出名字、拿掉一個就是拿掉；排序不算條件", () => {
  const c = { ...blank("women"), tone: "blue", size: "F", price: "ask" };
  assert.deepEqual(chosen("women", c), [{ key: "tone", name: "藍" }, { key: "size", name: "單一尺寸" }, { key: "price", name: "私訊報價" }]);
  assert.equal(picked(c), true);
  assert.equal(picked({ ...blank("jp"), sort: "price-asc" }), false);
  assert.deepEqual(chosen("jp", { ...blank("jp"), cat: "sanrio" }), [], "分類在上面那一排，不用再寫一次");
  assert.deepEqual(chosen("jp", { ...blank("jp"), origin: "kr", stock: "now" }).map((x) => x.name), ["現貨", "韓國出貨"]);
  assert.equal(wearName("F"), "單一尺寸");
});

test("怎麼排：每一區只放用得到的排法；便宜的在前、貴的在前真的照順序", () => {
  assert.deepEqual(sortsOf("women").some((s) => s.id === "closing"), false, "女裝沒有結單時間");
  assert.ok(sortsOf("daigou").some((s) => s.id === "closing"));
  for (const line of ZONES) { assert.equal(blank(line).sort, sortsOf(line)[0].id); for (const s of sortsOf(line)) assert.ok(SORTS.includes(s)); }
  const p = sift("jp", { ...blank("jp"), sort: "price-asc" }).map((it) => priceOf(it, "none")), q = sift("jp", { ...blank("jp"), sort: "price-desc" }).map((it) => priceOf(it, "none"));
  assert.deepEqual(p, [...p].sort((a, b) => a - b)); assert.deepEqual(q, [...q].sort((a, b) => b - a));
});

test("全部分類那一頁：每一格寫的款數就是點進去的款數，圖是那一類的商品", () => {
  for (const line of ["jp", "daigou"]) for (const x of F.shelves(line)) {
    assert.equal(x.n, sift(line, { ...blank(line), cat: x.id }).length, `${line} ${x.name}`);
    assert.ok(x.item && (x.item.cats || [x.item.cat]).includes(x.id), `${x.name} 的圖不是這一類的`);
  }
  const ids = F.shelves("jp").map((x) => x.id);
  assert.equal(ids[0], "clr", "跳樓大拍賣排第一個");
  assert.deepEqual([...ids].sort(), catsOf("jp").map((x) => x.id).sort());
});

test("衣服的顏色：店裡真的寫過的名字都認得出是哪一大類，也畫得出色點", () => {
  const want = { black: ["黑", "黑色"], white: ["白", "本白", "米白", "象牙白", "奶白"], beige: ["米", "米杏", "杏", "燕麥"], brown: ["卡其", "駝", "咖啡", "深棕", "巧克力色", "咖啡豹紋", "奶茶"], grey: ["灰", "淺灰", "炭灰", "銀灰"], blue: ["藍", "淺藍", "藏青", "霧霾藍"], green: ["綠", "軍綠", "墨綠"], pink: ["粉", "紅", "酒紅"], purple: ["紫"], gold: ["黃", "橘"] };
  for (const [tone, names] of Object.entries(want)) { assert.ok(TONES.some((t) => t.id === tone)); for (const n of names) assert.equal(toneOf(n), tone, n); }
  assert.match(clothHex("淺藍身深藍袖"), /^linear-gradient/); assert.equal(clothHex("沒聽過的"), ""); assert.equal(toneOf("沒聽過的"), "");
  assert.deepEqual(tonesOf(["黑", "霧霾藍", "藏青"]), ["black", "blue"]);
  assert.deepEqual([clothDots(["黑", "白"]).more, clothDots(["黑", "白", "米", "灰", "藍"]).dots.length, clothDots(["黑", "白", "米", "灰", "藍"]).more, clothDots(["黑", "沒聽過的"]).dots.length], [0, 3, 2, 0]);
  for (const it of listItems({ line: "women" })) for (const c of it.colors || []) assert.ok(toneOf(c) && clothHex(c), `${it.id} 的「${c}」認不出來`);
});

test("女裝怎麼選：好幾色好幾碼是一張表，只有一種尺寸就一色一列，只有一色就一碼一列；每一格寫進購物車的都不一樣", () => {
  const plan = (colors, sizes) => pickPlan({ colors, sizes });
  const t = plan(["黑", "藍"], ["S", "M", "L"]);
  assert.deepEqual([t.kind, t.title, t.first, t.cols, t.rows.length, t.rows[1].cells[2].key], ["table", "選顏色和尺寸", "先選顏色和尺寸", ["S", "M", "L"], 2, "藍・L"]);
  const c = plan(["黑", "米白"], ["F"]); assert.deepEqual([c.kind, c.first, c.rows.map((r) => r.key), c.rows[0].note], ["color", "先選顏色", ["黑・F", "米白・F"], "單一尺寸"]);
  const s = plan(["藍"], ["S", "M"]); assert.deepEqual([s.kind, s.first, s.rows.map((r) => [r.name, r.key])], ["size", "先選尺寸", [["S", "藍・S"], ["M", "藍・M"]]]);
  const o = plan(["黑"], ["F"]); assert.deepEqual([o.kind, o.first, o.rows.length, o.mix], ["one", "先選要幾件", 1, ""]);
  assert.deepEqual([plan([], []).kind, plan([], []).rows[0].key, sizeName("F"), comboKey("黑", "M")], ["one", "單一顏色・F", "F（單一尺寸）", "黑・M"]);
  for (const it of listItems({ line: "women" })) { const p = pickPlan(it), keys = p.kind === "table" ? p.rows.flatMap((r) => r.cells.map((x) => x.key)) : p.rows.map((r) => r.key); assert.equal(new Set(keys).size, (it.colors.length || 1) * (it.sizes.length || 1), it.id); }
});

test("女裝最下面那一條：還沒選說先選什麼，1 件說還差 1 件，2 件可以加入；沒標價的一律問報價；車裡已經有的一起算", () => {
  const it = listItems({ line: "women" }).find((x) => !x.quote && x.colors.length > 1 && x.sizes.length > 1), ask = listItems({ line: "women" }).find((x) => x.quote), p = priceOf(it, "none");
  assert.deepEqual(womenBar(it, 0, p), { ok: false, note: "一件", sum: p, label: "先選顏色和尺寸" });
  assert.deepEqual(womenBar(it, 1, p), { ok: false, note: "已選 1 件", sum: p, label: "還差 1 件" });
  assert.deepEqual(womenBar(it, 3, p), { ok: true, note: "已選 3 件", sum: p * 3, label: "加入（3 件）" });
  assert.deepEqual(womenBar(ask, 0, null), { ok: true, note: "這款還沒標價", word: "每款 2 件起", label: "用 LINE 問報價" });
  assert.equal(womenBar(ask, 2, null).word, "已選 2 件");
  S.cartAdd(it.id, 2, { variant: comboKey(it.colors[0], it.sizes[0]) });
  assert.deepEqual(womenBar(it, 1, p), { ok: true, note: "已選 1 件", sum: p, label: "加入（1 件）" });
});

test("三區的紙放在整台裝置上：換哪一個顏色都有十二個、跟首頁算出來的一樣，也跟整本的顏色對得起來", () => {
  for (const id of [...SWATCHES.map((s) => s.id), "c:95:vivid"]) {
    const v = zoneVars(id), s = sheetsOf(id), b = bookOf(id, "shop");
    assert.equal(Object.keys(v).length, 12);
    for (const line of ZONES) for (const k of ["paper", "ink", "tint", "text"]) assert.equal(v[`--z-${line}-${k}`], s[line][k]);
    assert.deepEqual([b["--cover-pg"], b["--pink-pg"], b["--sky-pg"]], [s.jp.paper, s.women.paper, s.daigou.paper], id);
  }
  assert.deepEqual(zoneVars("沒有這個顏色"), zoneVars(DEFAULT_COLOR));
});
