// 顏色自己選：不管選哪一個（內建的、自己調的），字都要看得清楚，每一頁都分得出來
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SWATCHES, sheetsOf, FEELS, DEFAULT_COLOR, INK, WHITE, BOOK_VARS, INK_VARS, VAR_NAMES, BOT_COLORS, apart, bookOf, botColor, contrast, customColor, inksOf, paletteOf, parseCustom, isColor, colorName, swatchOf, inkOf, hexFrom, lchOf, hueTrack } from "../js/data/palette.js";
import { prefs, setColor, colorOf, colorLabel, choicesOf, setAccent } from "../js/data/prefs.js";

const all = SWATCHES.map((s) => s.id);
for (let h = 0; h < 360; h += 3) for (const f of FEELS) all.push(customColor(h, f.id));
const PAGES = ["cover", "lemon", "sky", "pink", "alt"];

test("整本五頁：每一頁上的字、次要的字、按鈕上的字都夠清楚", () => {
  for (const place of ["shop", "console"]) for (const id of all) {
    const v = bookOf(id, place), at = `${place} ${id}`;
    assert.deepEqual(Object.keys(v), BOOK_VARS, `${at} 少了變數`);
    for (const p of PAGES) {
      const page = v[`--${p}`], ink = v[`--${p}-ink`];
      assert.ok(contrast(page, ink) >= 4.5, `${at} ${p} 上的字`);
      if (p !== "cover") assert.ok(contrast(page, v[`--${p}-ink2`]) >= 4.5, `${at} ${p} 上的次要字`);
      assert.ok(contrast(ink, v[`--${p}-btn-ink`]) >= 4.5, `${at} ${p} 按鈕上的字`);
    }
  }
});

test("最上面那塊淡色、等你、卡住的淡色塊：上面的黑字、灰字都看得清楚", () => {
  const css = readFileSync(new URL("../css/tokens.css", import.meta.url), "utf8"), hex = (n) => new RegExp(`${n}:\\s*(#[0-9a-f]{6})`).exec(css)[1];
  const grey = hex("--ink-2"), deep = hex("--ink-3");
  for (const place of ["shop", "console"]) for (const id of all) {
    const v = bookOf(id, place);
    for (const p of PAGES) {
      const pg = v[`--${p}-pg`], at = `${place} ${id} ${p} ${pg}`;
      assert.ok(contrast(pg, INK) >= 11, `${at} 黑字`);
      assert.ok(contrast(pg, deep) >= 7, `${at} 次要的字`);
      assert.ok(contrast(pg, grey) >= 4.5, `${at} 灰字`);
    }
  }
});

test("五頁的顏色永遠分得出來：選的顏色跟哪一頁太像，那一頁就換掉", () => {
  for (const place of ["shop", "console"]) for (const id of all) {
    const v = bookOf(id, place), cs = PAGES.map((p) => v[`--${p}`]);
    for (let i = 0; i < 5; i++) for (let j = 0; j < i; j++) assert.ok(apart(cs[i], cs[j]) >= 0.1, `${place} ${id}：${PAGES[i]} 和 ${PAGES[j]} 太像（${cs[i]}、${cs[j]}）`);
  }
  // 調度台：正在做＝天空藍、等你＝檸檬黃、卡住＝番茄紅，只有撞色的時候才換
  const v = bookOf("jade", "console");
  assert.deepEqual([v["--sky"], v["--lemon"], v["--alt"]], ["#6ec6f1", "#ffdc0a", "#ef3f23"]);
  assert.notEqual(bookOf("sky", "console")["--sky"], "#6ec6f1");
});

test("賣家的店面（兩色印刷）：小字、大字、白紙上、黑板上都看得清楚", () => {
  for (const id of all) {
    const v = inksOf(id);
    assert.deepEqual(Object.keys(v), INK_VARS, `${id} 少了變數`);
    assert.ok(contrast(v["--c"], v["--c-ink"]) >= 4.5, `${id} 紙上的小字`);
    assert.ok(contrast(v["--c"], v["--c2"]) >= 3, `${id} 紙上的大字`);
    assert.ok(contrast(v["--c-t"], v["--c-ink"]) >= 4.5, `${id} 小字壓在封面圖案上`);
    assert.ok(contrast(v["--c-t"], v["--c2"]) >= 3, `${id} 大字壓在封面圖案上`);
    assert.ok(contrast(v["--c2"], v["--c2-ink"]) >= 4.5, `${id} 第二色當底時上面的字`);
    for (const k of ["--c-w", "--c2-w"]) assert.ok(contrast(v[k], WHITE) >= 4.5, `${id} ${k} 放在白紙上`);
    assert.ok(contrast(v["--c-pale"], v["--c2-w"]) >= 4, `${id} 淺底上的字`);
    assert.ok(contrast(v["--c-board"], v["--c-chalk"]) >= 7 && contrast(v["--c-board"], "#f7f3e9") >= 10, `${id} 黑板上的字`);
    assert.ok(contrast(v["--pop"], INK) >= 4.5 && apart(v["--pop"], v["--c"]) >= 0.17, `${id} 貼紙`);
  }
});

test("自己調的顏色：寫法認得、超出範圍會收回來、認不得的用預設", () => {
  assert.deepEqual(parseCustom("c:210:soft"), { hue: 210, feel: "soft" });
  assert.equal(customColor(-30, "vivid"), "c:330:vivid");
  assert.equal(customColor(725, "亂寫"), "c:5:vivid");
  for (const bad of ["", null, "c:999:vivid", "c:10:nope", "red", "c:10", "javascript:1"]) assert.equal(isColor(bad), false, String(bad));
  assert.deepEqual([paletteOf("亂寫"), bookOf("亂寫"), inksOf("亂寫")], [paletteOf(DEFAULT_COLOR), bookOf(DEFAULT_COLOR), inksOf(DEFAULT_COLOR)]);
  assert.match(colorName("c:25:vivid"), /^自己調的紅色$/);
  assert.equal(colorName("mint"), "薄荷");
});

test("換算來回是同一個顏色；顯示不出來的鮮豔度會自動收", () => {
  for (const hex of ["#3d5afe", "#d6336c", "#19a591", "#ffffff", "#12131c"]) assert.equal(hexFrom(lchOf(hex)), hex);
  assert.match(hexFrom({ l: 0.9, c: 0.4, h: 145 }), /^#[0-9a-f]{6}$/);
  assert.match(hueTrack("soft"), /^linear-gradient\(90deg, #/);
  assert.equal(inkOf("honey"), INK);
  assert.equal(inkOf("ocean"), WHITE);
});

test("內建色的代號、名字都不重複，每一個都跟別的分得出來；以前存的代號都還認得", () => {
  assert.equal(SWATCHES.length, 17);
  assert.equal(new Set(SWATCHES.map((s) => s.id)).size, 17);
  assert.equal(new Set(SWATCHES.map((s) => s.name)).size, 17);
  for (const a of SWATCHES) for (const b of SWATCHES) if (a.id < b.id) assert.ok(apart(swatchOf(a.id), swatchOf(b.id)) >= 0.05, `${a.name}／${b.name}`);
  for (const id of ["iris", "sky", "ocean", "mint", "jade", "forest", "lime", "honey", "peach", "sakura", "berry", "grape", "lavender", "wine", "caramel", "ink"]) assert.ok(isColor(id), id);
  for (const id of all) { const v = paletteOf(id); assert.deepEqual(Object.keys(v), VAR_NAMES); assert.ok(contrast(v["--action"], v["--action-ink"]) >= 4.5, `${id} 方塊上的勾`); }
});

test("bot 的顏色：上面的深色字看得清楚、深色底上看得到", () => {
  assert.ok(BOT_COLORS.length >= 16);
  assert.equal(new Set(BOT_COLORS.map((c) => c.id)).size, BOT_COLORS.length);
  for (const c of BOT_COLORS) for (const x of [c.a, c.b]) {
    assert.ok(contrast(x, INK) >= 4.5, `${c.name} 上面的字`);
    assert.ok(contrast(x, "#14110f") >= 4.5, `${c.name} 在深色底上`);
  }
  assert.equal(botColor("沒有").id, BOT_COLORS[0].id);
});

test("客人版和調度台各記各的顏色；亂給的不收", () => {
  prefs.reset();
  assert.deepEqual([colorOf("shop"), colorOf("console")], ["tomato", "jade"]);
  assert.equal(colorLabel("console"), "草地綠");
  setColor("console", "peach");
  setAccent("mint");
  assert.deepEqual([colorOf("shop"), colorOf("console")], ["mint", "peach"]);
  setColor("shop", "亂寫"); setColor("console", ""); setColor("別的地方", "honey");
  assert.deepEqual([colorOf("shop"), colorOf("console")], ["mint", "peach"]);
  assert.equal(choicesOf().length, 17);
  assert.deepEqual(Object.keys(choicesOf()[0]), ["id", "name", "bg", "ink"]);
  prefs.load({ accent: "舊的壞資料", console: 5 });
  assert.deepEqual([colorOf("shop"), colorOf("console")], ["tomato", "jade"]);
  prefs.reset();
});

test("舊 iPhone 沒有 .at()：core/compat.js 補上的跟原本的一樣；兩個 app 都第一個載入它", async () => {
  const fs = await import("node:fs");
  for (const f of ["main-shop.js", "main-desk.js"]) {
    const main = fs.readFileSync(new URL(`../js/${f}`, import.meta.url), "utf8");
    assert.equal(main.match(/^import .+$/m)[0].startsWith('import "./core/compat.js";'), true, `${f}：compat.js 要排在所有 import 的最前面`);
  }
  const real = { a: Array.prototype.at, s: String.prototype.at };
  const cases = [0, 1, 2, 3, -1, -2, -3, -4, 1.9, -1.9, NaN, undefined, "1", Infinity, -Infinity];
  const want = cases.map((n) => [[10, 20, 30].at(n), "甲乙丙".at(n), [].at(n)]);
  try {
    delete Array.prototype.at; delete String.prototype.at;
    assert.equal([].at, undefined);
    await import("../js/core/compat.js?old-iphone");
    assert.deepEqual(cases.map((n) => [[10, 20, 30].at(n), "甲乙丙".at(n), [].at(n)]), want);
    assert.deepEqual(Object.keys([1, 2]), ["0", "1"], "補上去的不會跑進 for…in");
  } finally {
    Object.defineProperty(Array.prototype, "at", { configurable: true, writable: true, value: real.a });
    Object.defineProperty(String.prototype, "at", { configurable: true, writable: true, value: real.s });
  }
  // 現在的手機本來就有：不會被換掉
  await import("../js/core/compat.js?new-iphone");
  assert.equal(Array.prototype.at, real.a);
});

test("首頁的三張紙：客人選什麼顏色都看得清楚、三區分得出來；預設就是老闆看過的那三張", () => {
  assert.deepEqual(sheetsOf(DEFAULT_COLOR), {
    jp: { paper: "#e8cbc2", ink: "#c43c2b", tint: "#f9efeb", text: "#2b130e" },
    women: { paper: "#e5dbd0", ink: "#8b552f", tint: "#f6f0e9", text: "#2b1a0e" },
    daigou: { paper: "#c3cfd8", ink: "#255a83", tint: "#edf2f6", text: "#0f1d29" },
  });
  const ids = [...SWATCHES.map((s) => s.id), ...Array.from({ length: 36 }, (_, i) => FEELS.map((f) => `c:${i * 10}:${f.id}`)).flat()];
  for (const id of ids) {
    const z = sheetsOf(id), [a, b, c] = [z.jp, z.women, z.daigou];
    for (const [k, v] of Object.entries(z)) {
      assert.ok(contrast(v.ink, v.paper) >= 3, `${id} ${k} 鏤空的大字 ${contrast(v.ink, v.paper).toFixed(2)}`);
      assert.ok(contrast(v.ink, "#fffdfa") >= 4.5, `${id} ${k} 白紙上的百分比`);
      assert.ok(contrast(v.text, v.paper) >= 9 && contrast(v.text, v.tint) >= 9, `${id} ${k} 紙上的字`);
      const mix = (t, p) => `#${[1, 3, 5].map((i) => Math.round(parseInt(t.slice(i, i + 2), 16) * 0.72 + parseInt(p.slice(i, i + 2), 16) * 0.28).toString(16).padStart(2, "0")).join("")}`;
      assert.ok(contrast(mix(v.text, v.paper), v.paper) >= 4.5, `${id} ${k} 沒選到的那兩區淡一點也要看得清楚`);
    }
    for (const [x, y, t] of [[a, b, "IP／女裝"], [a, c, "IP／代購"], [b, c, "女裝／代購"]]) assert.ok(apart(x.ink, y.ink) >= 0.07, `${id} ${t} 太像`);
  }
  assert.deepEqual(sheetsOf("沒有這個顏色"), sheetsOf(DEFAULT_COLOR));
});
