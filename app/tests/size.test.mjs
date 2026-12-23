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
    ["全長 22~24cm", "長約 22–24 公分"],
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

/* ---------- 拿真的兩萬多款商品跑過以後補的：讀錯比讀不到更糟 ---------- */

test("太小的數字不是商品大小：筆芯 0.5mm、方格 5MM、四捨五入後是 0 的，都不寫", () => {
  for (const name of ["Opt 自動鉛筆0.5mm/MELLOW ENAGA", "1PUSH 筆芯 HB 0.5MM/銀喉長尾山雀", "大耳狗 B5方格筆記本5MM/WAITER TIM"]) assert.equal(T("", name), "", name);
  assert.equal(T("自動鉛筆 0.3mm"), ""); assert.equal(T("φ0.4mm"), "");
  assert.deepEqual(specRows({ spec: "自動鉛筆 0.3mm" }), [["說明", "自動鉛筆 0.3mm"]]);      // 讀不成尺寸的，原文留著
  assert.equal(T("", "兒童筷 21cm"), "約 21 公分"); assert.equal(T("", "迷你徽章 1.5cm"), "約 1.5 公分");
  assert.equal(T("約 H10×W8×D0.04cm"), "約寬 8 × 高 10 公分");
  for (const s of [{}, { w: 0 }, { lo: 0, hi: 5 }, { len: 0 }, { dia: 0 }, { box: [0, 0] }]) assert.equal(sizeText(s), "", JSON.stringify(s));
  assert.equal(fixSize({ w: 0.04 }), null); assert.deepEqual(fixSize({ w: "12.55", h: "0.04" }), { w: 12.6 });
});

test("只量了深的也寫得出來，不會出現 undefined；長條的東西卡片上也寫「長」", () => {
  assert.equal(sizeShort({ size: { d: 5 } }), "深 5 cm"); assert.equal(sizeText(sizeOf({ size: { d: 5 } })), "深約 5 公分");
  assert.equal(sizeShort({ spec: "D5cm" }), "深 5 cm");
  assert.equal(sizeShort({ spec: "26.0x 0.2x 48.0cm" }), "長 48 cm"); assert.equal(T("26.0x 0.2x 48.0cm"), "約寬 26 × 厚 0.2 × 長 48 公分");
  assert.equal(sizeShort({ spec: "27cm(座高)" }), "坐高 27 cm"); assert.equal(sizeShort({ spec: "H10xW10cm" }), "高 10 cm");
});

test("H／W／D 黏在英文字裡的不是寬深高，品名也不會被切掉一個字", () => {
  for (const [spec, want, more] of [["LED 5cm 小夜燈", "約 5 公分", "LED、小夜燈"], ["3D 8cm 公仔", "約 8 公分", "3D、公仔"], ["POSTCARD 10x15cm", "約 10 × 15 公分", "POSTCARD"],
    ["iPad 20x30cm 保護套", "約 20 × 30 公分", "iPad、保護套"], ["Switch 10x5cm 收納包", "約 10 × 5 公分", "Switch、收納包"], ["WITH 10cm", "約 10 公分", "WITH"]]) {
    assert.equal(T(spec), want, spec); assert.equal(Object.fromEntries(specRows({ spec })).說明, more, spec);
  }
  assert.deepEqual(specRows({ spec: "(H12xW8cm)" }), [["尺寸", "約寬 8 × 高 12 公分"]]);
});

test("範圍的各種寫法；襪子、鞋子才是腳長，襪子造型的吊飾、鞋帶、鞋盒不是", () => {
  for (const name of ["躲貓貓襪子 海豚（23-25cm）", "短襪 23–25cm", "短襪 23cm~25cm", "襪子 23～25cm"]) assert.equal(T("", name), "適合腳長 23–25 公分", name);
  assert.equal(T("", "韓國童襪 13-18cm"), "適合腳長 13–18 公分");
  assert.equal(T("腳長 22~24cm", "室內拖"), "適合腳長 22–24 公分"); assert.deepEqual(specRows({ spec: "腳長 22~24cm", name: "室內拖" }), [["尺寸", "適合腳長 22–24 公分"]]);
  for (const [spec, name, want] of [["80~120cm", "鞋帶", "80–120 公分"], ["20~30cm", "鞋盒收納", "20–30 公分"], ["5~6cm", "娃娃鞋子造型吊飾", "5–6 公分"], ["20~25cm", "聖誕襪造型掛飾", "20–25 公分"], ["40〜45 cm", "鞋拔", "40–45 公分"]]) {
    const it = { spec, name };
    assert.equal(sizeText(sizeOf(it)), want, name); assert.equal(bandOf(it), "", name); assert.equal(faceOf(sizeOf(it)), null, name);
  }
});

test("廠商只寫範圍、沒寫量哪裡：照抄，不說它是長，也不畫圖、不分大小", () => {
  const it = { name: "好餓的毛毛蟲 臉型", spec: "22~24 cm" };
  assert.equal(sizeText(sizeOf(it)), "22–24 公分"); assert.equal(sizeShort(it), "22–24 cm");
  assert.equal(bandOf(it), ""); assert.equal(faceOf(sizeOf(it)), null); assert.equal(longest(sizeOf(it)), 0);
  assert.deepEqual(specRows(it), [["尺寸", "22–24 公分"]]);
  assert.equal(T("全長 30~40cm"), "長約 30–40 公分"); assert.equal(bandOf({ spec: "全長 30~40cm" }), "l");
  assert.equal(T("座高 20~25cm"), "坐高約 20–25 公分");
  assert.equal(T("24~22cm"), ""); assert.equal(T("500~600cm"), "");
});

test("前面被切掉的規格不讀；千分位逗號、斜線、每個數字都帶單位的讀得懂；分不出來的原文留著", () => {
  for (const spec of [".3x 0.5x 14.9cm", ".5x 0.5x 15.0cm", "2x 0.5x 14.7cm"]) { assert.equal(parseSize(spec), null, spec); assert.deepEqual(specRows({ spec }), [], spec); }
  assert.equal(T("約 H1,200×W800mm"), "約寬 80 × 高 120 公分"); assert.equal(T("全長 1,200mm"), "約 120 公分");
  assert.deepEqual(specRows({ spec: "H12.5/W10/D5cm" }), [["尺寸", "約寬 10 × 深 5 × 高 12.5 公分"]]);
  assert.equal(T("10cm x 5cm x 3cm"), "約 10 × 5 × 3 公分"); assert.equal(T("收納袋 10cm x 13cm"), "約 10 × 13 公分"); assert.equal(T("H10cm x W5cm x D3cm"), "約寬 5 × 深 3 × 高 10 公分");
  assert.deepEqual(specRows({ spec: "100mm x 50mm" }), [["尺寸", "約 10 × 5 公分"]]);
  assert.equal(T("全長12,5cm"), ""); assert.deepEqual(specRows({ spec: "全長12,5cm" }), [["說明", "全長12,5cm"]]);
  assert.equal(T("型號 KT-25cm"), ""); assert.deepEqual(specRows({ spec: "型號 KT-25cm" }), [["說明", "型號 KT-25cm"]]);
  assert.equal(T("", "美樂蒂玩偶-20cm"), "約 20 公分");                    // 中文後面的「-」只是分隔，尺寸照讀
});

test("「含包裝」只看尺寸後面括號裡寫的；個別包裝、不含包裝都不是", () => {
  const box = "約寬 8 × 深 3 × 高 10 公分";
  for (const spec of ["H10xW8xD3cm 個別包裝＋紙卡", "H10xW8xD3cm OPP袋包裝", "H10xW8xD3cm・包裝：吊卡", "H10xW8xD3cm(不含包裝)", "不含包裝 H10xW8xD3cm"]) assert.equal(T(spec), box, spec);
  assert.equal(T("H10xW8xD3cm（含包裝）"), `${box}（含包裝）`);
  assert.equal(T("商品 H10xW8xD3cm／包裝 H12xW9xD4cm"), `${box}；約寬 9 × 深 4 × 高 12 公分（含包裝）`);
  assert.deepEqual(specRows({ spec: "H10xW8xD3cm・包裝：吊卡" }), [["尺寸", box], ["包裝", "吊卡"]]);
  assert.deepEqual(specRows({ spec: "不含包裝 H10xW8xD3cm" }), [["尺寸", box], ["說明", "不含包裝"]]);
});

test("照片比例怪怪的（0、負的、沒有）當成正方形，不會算出 0 或負的寬高", () => {
  for (const r of [0, -1, NaN, Infinity, null, 0.05, 20]) {
    assert.deepEqual(faceOf({ len: 12 }, r), { w: 12, h: 12, show: "w" }, String(r));
    const f = faceOf({ w: 8, h: 12 }, r); assert.ok(f.w > 0 && f.h > 0, String(r));
  }
});

test("自己填的數字只收真的數字；尺寸表的欄名、尺寸名重複或不是字的都不收", () => {
  for (const x of [{ w: "1e2" }, { w: "0x10" }, { w: true }, { w: [5] }, { w: "12cm" }, { w: 401 }, [1, 2, 3]]) assert.equal(fixSize(x), null, JSON.stringify(x));
  assert.deepEqual(fixSize({ w: " 12 ", d: "１２．５", h: ".5" }), { w: 12, d: 12.5, h: 0.5 });
  assert.equal(fixChart({ cols: ["衣長"], rows: [{ size: "均".repeat(500), v: [60] }] }).rows[0].size, "均".repeat(12));
  assert.deepEqual(fixChart({ cols: ["衣長"], rows: [{ size: "S", v: [60] }, { size: "S", v: [62] }, { size: " S ", v: [63] }] }), { cols: ["衣長"], rows: [{ size: "S", v: [60] }] });
  assert.deepEqual(fixChart({ cols: [null, {}, "衣長", "衣長", 5, "  ", "胸圍"], rows: [{ size: "S", v: [1, 2, 60, 61, 62, 63, 96] }] }), { cols: ["衣長", "胸圍"], rows: [{ size: "S", v: [60, 96] }] });
  assert.deepEqual(fixChart({ cols: ["衣長"], rows: [{ size: {}, v: [60] }, { size: 38, v: [61] }, { size: "  ", v: [62] }, null, { size: "M" }] }), { cols: ["衣長"], rows: [{ size: "38", v: [61] }] });
  assert.deepEqual(fixChart({ cols: ["衣長", "胸圍"], rows: [{ size: "S", v: ["1e2", "0x10"] }, { size: "M", v: [true, [5]] }, { size: "L", v: [0.04, 300] }] }), { cols: ["胸圍"], rows: [{ size: "L", v: [300] }] });
  assert.deepEqual(fixChart({ cols: ["衣長"], rows: [{ size: "L-XL", v: [60] }, { size: "M", v: [58] }] }, ["M", " L-XL "]).rows.map((r) => r.size), ["L-XL", "M"]);
});

test("衣服的尺寸文字：吋、尺、兩個數字、同一個地方寫兩次的都不亂讀，原文留給客人看", () => {
  const W = (spec, sizes = ["F"]) => ({ line: "women", sizes, spec });
  assert.deepEqual(chartOf(W("腰圍64-80 褲長98")), { cols: ["腰圍", "褲長"], rows: [{ size: "F", v: [64, 98] }], to: [80, 0], note: "腰圍廠商寫 64–80 公分" });
  assert.deepEqual(sizeLines(W("腰圍64-80 褲長98")), ["單一尺寸：腰圍 64–80、褲長 98 公分"]);
  assert.deepEqual(specRows(W("腰圍64-80 褲長98")), []);
  const kept = { ...W("腰圍64-80 褲長98"), chart: chartOf(W("腰圍64-80 褲長98")) };                       // 貼文只留買得到的尺寸時會把表再包一次：範圍不能不見
  assert.deepEqual(sizeLines(kept), ["單一尺寸：腰圍 64–80、褲長 98 公分"]);
  for (const spec of ["腰圍 26吋 褲長 38吋", "腰圍 2尺1", "裙長 80/85", "衣長60-65", "衣長 60 inch", "衣長 999", "S 衣長60 M 衣長62"]) {
    assert.equal(chartOf(W(spec)), null, spec); assert.deepEqual(specRows(W(spec)), [["說明", spec]], spec);
  }
  assert.equal(chartOf(W("外套衣長60 胸圍110｜內搭衣長55 胸圍90")), null);
  assert.deepEqual(specRows(W("外套衣長60 胸圍110｜內搭衣長55 胸圍90")), [["說明", "外套衣長60 胸圍110、內搭衣長55 胸圍90"]]);
  assert.equal(chartOf(W("衣長 0 胸圍 0")), null); assert.deepEqual(specRows(W("衣長 0 胸圍 0")), []);
  assert.deepEqual(specRows(W("衣長74 胸圍146", ["S", "M"])), [["說明", "衣長 74、胸圍 146 公分（廠商沒寫是哪個尺寸量的）"]]);
  assert.equal(chartOf({ line: "jp", spec: "娃衣・衣長 12cm" }), null); assert.equal(T("娃衣・衣長 12cm"), "約 12 公分");      // 不是女裝的（娃衣）不排成衣服的尺寸表
});

test("小賣家自己的商品不從品名猜尺寸；品名寫的是「給多大的娃娃用」也不算", () => {
  assert.equal(sizeOf({ own: true, name: "手作鑰匙圈 18cm" }), null);
  assert.equal(sizeOf({ own: true, name: "娃衣 20cm 娃娃用" }), null);
  assert.deepEqual(sizeOf({ own: true, name: "手作鑰匙圈 18cm", size: { h: 6 } }), { h: 6 });
  assert.equal(sizeOf({ name: "娃衣 20cm 娃娃用" }), null); assert.equal(sizeOf({ name: "娃娃衣服 適用 15~20cm 玩偶" }), null);
  assert.deepEqual(sizeLines({ own: true, sizes: ["大", "小"], size: { w: 8, d: 6, h: 12 } }), ["大小：約寬 8 × 深 6 × 高 12 公分"]);
  assert.deepEqual(sizeLines({ own: true, size: { w: 8, d: 6, h: 12 } }), ["尺寸：約寬 8 × 深 6 × 高 12 公分"]);
});

test("同一個商品後來改了規格，要讀到新的", () => {
  const it = { spec: "H10xW8cm", name: "x" };
  assert.equal(sizeText(sizeOf(it)), "約寬 8 × 高 10 公分"); it.spec = "20cm"; assert.equal(sizeText(sizeOf(it)), "約 20 公分");
});
