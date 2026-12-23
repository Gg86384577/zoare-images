// 顏色自己選：不管選哪一個（內建的、自己調的），字都要看得清楚
import { test } from "node:test";
import assert from "node:assert/strict";
import { SWATCHES, FEELS, DEFAULT_COLOR, INK, WHITE, VAR_NAMES, BOT_COLORS, botColor, paletteOf, contrast, customColor, parseCustom, isColor, colorName, swatchOf, inkOf, styleOf, hexFrom, lchOf, hueTrack } from "../js/data/palette.js";
import { prefs, setColor, colorOf, colorLabel, choicesOf, setAccent } from "../js/data/prefs.js";

const all = [...SWATCHES.map((s) => s.id)];
for (let h = 0; h < 360; h += 3) for (const f of FEELS) all.push(customColor(h, f.id));

test("淺色版：按鈕上的字、主色當字用、主色當圖示用，每一個顏色都夠清楚", () => {
  for (const id of all) {
    const v = paletteOf(id, "light");
    assert.deepEqual(Object.keys(v).sort(), [...VAR_NAMES].sort(), `${id} 少了變數`);
    assert.ok(contrast(v["--action"], v["--action-ink"]) >= 4.5, `${id} 按鈕的字`);
    assert.ok(contrast(v["--action-2"], v["--action-ink"]) >= 4.5, `${id} 按鈕漸層另一端的字`);
    assert.ok(contrast(v["--action"], WHITE) >= 3, `${id} 主色當圖示`);
    for (const bg of [WHITE, "#f5f6fb", v["--action-soft"]]) assert.ok(contrast(v["--action-text"], bg) >= 4.5, `${id} 主色字壓在 ${bg}`);
    // 次要的字壓在背景光暈上（最深的那一塊）也要看得到
    assert.ok(contrast("#565c72", v["--aurora-1"]) >= 4.2, `${id} 次要字壓在光暈上`);
  }
});

test("深色版（調度台）：按鈕一律深色字，主色字在深色底上夠亮", () => {
  for (const id of all) {
    const v = paletteOf(id, "dark");
    assert.equal(v["--action-ink"], INK);
    assert.ok(contrast(v["--action"], INK) >= 6, `${id} 按鈕的字`);
    assert.ok(contrast(v["--action-2"], INK) >= 4.5, `${id} 漸層另一端的字`);
    assert.ok(contrast(v["--action-text"], "#1c1f30") >= 7, `${id} 主色字`);
  }
});

test("一開始的四個顏色跟以前一模一樣", () => {
  assert.equal(paletteOf("iris")["--action"], "#3d5afe");
  assert.equal(paletteOf("berry")["--action-text"], "#b02458");
  assert.equal(paletteOf("jade")["--aurora-1"], "#bdefdd");
  assert.equal(paletteOf("ink")["--action-press"], "#000000");
});

test("自己調的顏色：寫法認得、超出範圍會收回來、認不得的用預設", () => {
  assert.deepEqual(parseCustom("c:210:soft"), { hue: 210, feel: "soft" });
  assert.equal(customColor(-30, "vivid"), "c:330:vivid");
  assert.equal(customColor(725, "亂寫"), "c:5:vivid");
  for (const bad of ["", null, "c:999:vivid", "c:10:nope", "red", "c:10", "javascript:1"]) assert.equal(isColor(bad), false, String(bad));
  assert.deepEqual(paletteOf("亂寫"), paletteOf(DEFAULT_COLOR));
  assert.match(colorName("c:25:vivid"), /^自己調的紅色$/);
  assert.equal(colorName("mint"), "薄荷");
});

test("換算來回是同一個顏色；顯示不出來的鮮豔度會自動收", () => {
  for (const hex of ["#3d5afe", "#d6336c", "#19a591", "#ffffff", "#12131c"]) assert.equal(hexFrom(lchOf(hex)), hex);
  assert.match(hexFrom({ l: 0.9, c: 0.4, h: 145 }), /^#[0-9a-f]{6}$/);
  assert.match(hueTrack("soft"), /^linear-gradient\(90deg, #/);
  assert.match(swatchOf("honey"), /^linear-gradient/);
  assert.equal(inkOf("honey"), INK);
  assert.equal(inkOf("ocean"), WHITE);
  assert.match(styleOf("wine"), /--action:#8a1f3f;/);
});

test("內建色的代號、名字都不重複，每一個都跟別的分得出來", () => {
  assert.equal(new Set(SWATCHES.map((s) => s.id)).size, SWATCHES.length);
  assert.equal(new Set(SWATCHES.map((s) => s.name)).size, SWATCHES.length);
  assert.equal(SWATCHES.length, 16);
  for (const mode of ["light", "dark"]) for (const a of SWATCHES) for (const b of SWATCHES) {
    if (a.id < b.id) assert.notEqual(swatchOf(a.id, mode), swatchOf(b.id, mode), `${a.name}／${b.name}（${mode}）`);
  }
});

test("bot 的顏色：上面的深色字看得清楚、深色底上看得到", () => {
  assert.ok(BOT_COLORS.length >= 16);
  assert.equal(new Set(BOT_COLORS.map((c) => c.id)).size, BOT_COLORS.length);
  for (const c of BOT_COLORS) for (const x of [c.a, c.b]) {
    assert.ok(contrast(x, INK) >= 4.5, `${c.name} 上面的字`);
    assert.ok(contrast(x, "#121420") >= 4.5, `${c.name} 在深色底上`);
  }
  assert.equal(botColor("沒有").id, BOT_COLORS[0].id);
});

test("客人版和調度台各記各的顏色；亂給的不收", () => {
  prefs.reset();
  assert.equal(colorOf("shop"), "iris");
  assert.equal(colorOf("console"), "");
  assert.equal(colorLabel("console"), "極光");
  setColor("console", "peach");
  setAccent("mint");
  assert.equal(colorOf("shop"), "mint");
  assert.equal(colorOf("console"), "peach");
  setColor("shop", "亂寫");
  setColor("shop", "");                       // 「極光」只有調度台有
  assert.equal(colorOf("shop"), "mint");
  setColor("console", "");
  assert.equal(colorLabel("console"), "極光");
  assert.equal(choicesOf("shop").length, 16);
  assert.equal(choicesOf("console").length, 17);
  prefs.load({ accent: "舊的壞資料", console: 5 });
  assert.equal(colorOf("shop"), "iris");
  assert.equal(colorOf("console"), "");
  prefs.reset();
});
