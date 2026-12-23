// 尺寸規格：各家廠商的寫法都要讀得懂，讀不懂的要老實當成沒有
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSize, sizeText, sizeShort, sizeOf, sizeParts, faceOf, fixSize, bandOf, longest, chartOf, fixChart, sizesText, specRows, sizeLines, PLACES } from "../js/data/size.js";

const T = (spec, name = "") => sizeText(sizeOf({ spec, name }));

test("各家廠商的寫法，讀成同一種", () => {
  const same = [
    ["13.0x 2.0x 19.0cm", "約寬 13 × 深 2 × 高 19 公分"],
    ["H25.5xW21.5xD11.5cm", "約寬 21.5 × 深 11.5 × 高 25.5 公分"],
    ["約 H180×W112×D112mm・聚酯纖維", "約寬 11.2 × 深 11.2 × 高 18 公分"],
    ["H20×D8×W14 cm", "約寬 14 × 深 8 × 高 20 公分"],
    ["16xW11xD14cm", "約寬 11 × 深 14 × 高 16 公分"],
    ["H57xW62x45 cm", "約寬 62 × 深 45 × 高 57 公分"],
    ["H22.5.xW23xD11cm", "約寬 23 × 深 11 × 高 22.5 公分"],
    ["約H36×W47cm", "約寬 47 × 高 36 公分"],
    ["全長約18cm", "約 18 公分"],
    ["韓國正版・8cm・附正版吊牌", "約 8 公分"],
    ["27cm(座高)", "坐高約 27 公分"],
    ["座高約12cm", "坐高約 12 公分"],
    ["22~24cm", "長約 22–24 公分"],
    ["長さ 75〜85 cm (5段階調節)", "長約 75–85 公分（可調）"],
    ["約 φ58×D8mm・馬口鐵", "約直徑 5.8 × 厚 0.8 公分"],
    ["約H10cm×直徑15cm", "約直徑 15 × 高 10 公分"],
    ["カップ口直径 8 x H 8.5 cm", "約直徑 8 × 高 8.5 公分"],
    ["PU・PVC 約H190×W130×D20mm 紙卡", "約寬 13 × 深 2 × 高 19 公分"],
    ["H13xW15xD3cm(収納時)", "約寬 15 × 深 3 × 高 13 公分（收起來的時候）"],
    ["H20.5xW25xD17cm(パッケージ)", "約寬 25 × 深 17 × 高 20.5 公分（含包裝）"],
  ];
  for (const [spec, want] of same) assert.equal(T(spec), want, spec);
});

test("沒寫哪個是寬、哪個是高的，只寫數字，不亂猜", () => {
  assert.equal(T("13×9×14cm"), "約 13 × 9 × 14 公分");
  assert.equal(T("11x11 cm"), "約 11 × 11 公分");
  assert.deepEqual(parseSize("15.5x13x14 cm"), { box: [15.5, 13, 14] });
  assert.equal(sizeShort({ spec: "13×9×14cm" }), "約 14 cm");
});

test("襪子、鞋子寫的是適合的腳長，不能當成商品多大", () => {
  const sock = { name: "KG 兒童 襪子 霧色", spec: "13~18cm" };
  assert.equal(sizeText(sizeOf(sock)), "適合腳長 13–18 公分");
  assert.equal(sizeShort(sock), "腳長 13–18 cm");
  assert.equal(bandOf(sock), ""); assert.equal(faceOf(sizeOf(sock), 1), null);
  assert.deepEqual(specRows(sock), [["尺寸", "適合腳長 13–18 公分"]]);
  assert.equal(sizeText(sizeOf({ name: "伸縮拐杖", spec: "長さ 75〜85 cm (5段階調節)" })), "長約 75–85 公分（可調）");
});

test("容量自己一列", () => {
  assert.deepEqual(specRows({ spec: "容量 50ml" }), [["容量", "50 毫升"]]);
  assert.deepEqual(specRows({ spec: "約 H10cm×直徑8cm・350ml・陶瓷" }), [["尺寸", "約直徑 8 × 高 10 公分"], ["容量", "350 毫升"], ["材質", "陶瓷"]]);
});

test("廠商沒填的、不是尺寸的，都當成沒有", () => {
  for (const spec of ["0.0x 0.0x 0.0cm", "", null, undefined, "絨毛公仔", "盲盒・全 6 款隨機 1 款", "日本廠商在庫充足，廠商湊滿後約 2–3 週到貨", "韓國正版・8 款角色・湊整箱叫貨，約 2～3 週到", "900x 900x 900cm", "H10xH12cm"]) {
    assert.equal(parseSize(spec), null, String(spec));
  }
  assert.equal(sizeText(null), ""); assert.equal(sizeShort({ name: "大眼蛙 橡膠鑰匙圈" }), ""); assert.equal(bandOf({ name: "x" }), "");
});

test("提把、肩帶、伸縮繩的長度不能當成商品多大", () => {
  const bag = "約 H85×W100×D54mm・PU・提把約 130mm・霧面質感・扣環可拆";
  assert.equal(T(bag), "約寬 10 × 深 5.4 × 高 8.5 公分");
  assert.deepEqual(specRows({ spec: bag }), [["尺寸", "約寬 10 × 深 5.4 × 高 8.5 公分"], ["材質", "PU"], ["配件長度", "提把約 13 公分"], ["說明", "霧面質感、扣環可拆"]]);
  assert.equal(parseSize("提把約 130mm"), null);
  assert.equal(specRows({ spec: "本體約 H195×W125×D45mm・聚酯纖維・肩帶 580～1100mm 可調・附角色小包" }).find((r) => r[0] === "配件長度")[1], "肩帶 58–110 公分，可調");
});

test("平的東西寫「厚」、毛毯寫「長」；沒有厚度的不寫 0", () => {
  assert.equal(T("31.6x 0.5x 32.0cm"), "約寬 31.6 × 厚 0.5 × 高 32 公分");
  assert.equal(T("95.0x 1.0x 160.0cm"), "約寬 95 × 厚 1 × 長 160 公分");
  assert.equal(T("6.9x 0.0x 5.7cm"), "約寬 6.9 × 高 5.7 公分");
});

test("一組好幾件、每件不一樣大：都寫出來", () => {
  assert.equal(T("H16xW21xD2cm(パッケージ) H15.5xW18xD2cm(パッケージ)"), "約寬 21 × 深 2 × 高 16 公分（含包裝）；約寬 18 × 深 2 × 高 15.5 公分（含包裝）");
});

test("規格裡沒寫，品名有寫的也算；規格優先", () => {
  assert.equal(T("", "三麗鷗 蛋糕酷洛米 13cm 玩偶（韓國正版）"), "約 13 公分");
  assert.equal(T("H20xW10xD5cm", "三麗鷗 13cm 玩偶"), "約寬 10 × 深 5 × 高 20 公分");
});

test("商品卡上的短寫法：挑看得最明顯的那一邊", () => {
  assert.equal(sizeShort({ spec: "6.0x 4.0x 12.0cm" }), "高 12 cm");
  assert.equal(sizeShort({ spec: "H20xW30xD10cm" }), "寬 30 cm");
  assert.equal(sizeShort({ spec: "8cm" }), "約 8 cm");
  assert.equal(sizeShort({ spec: "約 φ58×D8mm" }), "直徑 5.8 cm");
  assert.equal(sizeShort({ line: "women", sizes: ["S", "M", "L", "XL"] }), "S–XL");
  assert.equal(sizeShort({ line: "women", sizes: ["F"] }), "單一尺寸");
  assert.equal(sizesText(["S", "M"]), "S、M"); assert.equal(sizesText(["S", "L", "XL"]), "S、L、XL"); assert.equal(sizesText([]), "");
});

test("逛逛的大小篩選照最長的那一邊分", () => {
  assert.equal(bandOf({ spec: "H5xW3.5xD0.5cm" }), "s"); assert.equal(bandOf({ spec: "10cm" }), "s");
  assert.equal(bandOf({ spec: "6.0x 4.0x 12.0cm" }), "m"); assert.equal(bandOf({ spec: "20cm" }), "m");
  assert.equal(bandOf({ spec: "H8xW15xD30cm" }), "l");
  assert.equal(longest({ box: [3, 9, 4] }), 9);
});

test("方格紙上要畫多寬多高：量過的照實畫，只知道一個長度的照照片比例算，而且標明哪一邊是真的", () => {
  assert.deepEqual(faceOf({ w: 8, d: 5, h: 12 }, 0.7), { w: 8, h: 12, show: "wh" });
  assert.deepEqual(faceOf({ w: 30, d: 10, h: 20 }, 1), { w: 30, h: 30, show: "w" });          // 照片拍到提把：只有寬照實畫
  assert.deepEqual(faceOf({ w: 7.5, d: 7.5, h: 27 }, 0.68), { w: 18.4, h: 27, show: "h" });   // 正面背面排在一起拍
  assert.deepEqual(faceOf({ dia: 15, h: 10 }, 1.5), { w: 15, h: 10, show: "wh" });
  assert.deepEqual(faceOf({ len: 12 }, 0.5), { w: 6, h: 12, show: "h" });
  assert.deepEqual(faceOf({ len: 12 }, 2), { w: 12, h: 6, show: "w" });
  assert.deepEqual(faceOf({ box: [13, 9, 14] }, 0.5), { w: 7, h: 14, show: "h" });
  assert.deepEqual(faceOf({ dia: 6 }), { w: 6, h: 6, show: "w" });
  assert.equal(faceOf(null), null);
});

test("衣服的尺寸表：規格文字、存好的表都行；有好幾號卻只有一組數字的不亂套", () => {
  const coat = { line: "women", sizes: ["F"], spec: "衣長74 胸圍146｜90鴨絨 105g・環保毛領" };
  assert.deepEqual(chartOf(coat), { cols: ["衣長", "胸圍"], rows: [{ size: "F", v: [74, 146] }] });
  assert.deepEqual(specRows(coat), [["材質", "90鴨絨 105g"], ["說明", "環保毛領"]]);
  assert.deepEqual(sizeLines(coat), ["單一尺寸：衣長 74、胸圍 146 公分"]);
  assert.deepEqual(chartOf({ line: "women", sizes: ["F"], spec: "胸寬65（彈性至73）衣長72" }), { cols: ["衣長", "胸寬"], rows: [{ size: "F", v: [72, 65] }], note: "胸寬可以撐到 73 公分" });
  assert.equal(chartOf({ line: "women", sizes: ["S", "M"], spec: "衣長74 胸圍146" }), null);
  assert.equal(chartOf({ line: "women", sizes: ["S", "M"], spec: "內刷毛加絨" }), null);
  const table = { cols: ["腰圍", "褲長"], rows: [{ size: "S", v: [64, 98] }, { size: "M", v: ["68", ""] }, { size: "XXL", v: [90, 100] }, { size: "L", v: [0, -3] }] };
  assert.deepEqual(fixChart(table, ["S", "M", "L"]), { cols: ["腰圍", "褲長"], rows: [{ size: "S", v: [64, 98] }, { size: "M", v: [68, null] }] });
  assert.deepEqual(sizeLines({ sizes: ["S", "M"], chart: table }), ["S：腰圍 64、褲長 98 公分", "M：腰圍 68 公分"]);
  assert.equal(fixChart({ cols: ["腰圍"], rows: [{ size: "S", v: ["abc"] }] }), null); assert.equal(fixChart(null), null);
});

test("小賣家自己填的尺寸：有數字的才算，亂填的不收", () => {
  assert.deepEqual(fixSize({ w: "8", d: "", h: "12.34" }), { w: 8, h: 12.3 });
  assert.equal(fixSize({ w: "abc", h: -1 }), null); assert.equal(fixSize("8cm"), null);
  assert.deepEqual(sizeOf({ size: { h: 12 }, spec: "99cm" }), { h: 12 });
  assert.deepEqual(sizeParts({ w: 8, d: 5, h: 12 }), [["寬", 8], ["深", 5], ["高", 12]]);
});

test("規格表不會混進批發條件、備貨天數；客人該知道的（隨機、不保證齊款）要留著", () => {
  const rows = (spec) => Object.fromEntries(specRows({ spec }));
  assert.deepEqual(rows("7.0x 5.0x 12.5cm・跳樓大拍賣限量款・專區隨意搭配滿 20 件即可批發・售完為止"), { 尺寸: "約寬 7 × 深 5 × 高 12.5 公分" });
  assert.deepEqual(rows("韓國正版・5 款造型・隨機出貨・湊整箱叫貨，約 2～3 週到"), { 說明: "韓國正版、5 款造型、隨機出貨" });
  assert.deepEqual(rows("盲盒・全 6 款隨機 1 款・盲盒不保證整盒齊款"), { 說明: "盲盒、全 6 款隨機 1 款、盲盒不保證整盒齊款" });
  assert.deepEqual(rows("約 H10.5×W16.5×D6cm・聚酯纖維70%・棉30%・貼布刺繡"), { 尺寸: "約寬 16.5 × 深 6 × 高 10.5 公分", 材質: "聚酯纖維70%、棉30%", 說明: "貼布刺繡" });
  assert.deepEqual(rows("矽膠 紙卡"), { 材質: "矽膠", 包裝: "紙卡" });
  assert.deepEqual(specRows({ name: "沒有規格的" }), []);
});

test("示範商品：有尺寸的真的讀得到，規格表裡沒有不該給客人看的字", () => {
  const items = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")).items;
  const jp = items.filter((it) => it.line === "jp"), sized = jp.filter((it) => sizeOf(it));
  assert.ok(sized.length >= 28, `只有 ${sized.length} 款有尺寸`);
  assert.deepEqual(new Set(sized.map(bandOf)), new Set(["s", "m", "l"]));
  for (const it of items) for (const [k, v] of specRows(it)) assert.ok(!/批發|叫貨|在庫|undefined|NaN|\d(mm|cm)/.test(v), `${it.id} ${k} ${v}`);
  const charts = items.filter((it) => it.line === "women" && chartOf(it));
  assert.ok(charts.length >= 7); for (const it of charts) for (const c of chartOf(it).cols) assert.ok(PLACES.includes(c));
});
