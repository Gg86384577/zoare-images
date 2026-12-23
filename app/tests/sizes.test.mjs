// js/core/sizes.js 裡只算不畫的三個：wearShape（這是什麼衣服）、wearPlan（示意圖怎麼畫、字母標在哪）、tablePlan（尺寸表怎麼排才不會比手機寬）
import { test } from "node:test";
import assert from "node:assert/strict";
import { wearShape, wearPlan, tablePlan } from "../js/core/sizes.js";

const TOP = ["衣長", "肩寬", "胸圍", "袖長", "下擺"], PANTS = ["腰圍", "臀圍", "大腿圍", "褲襠", "褲長", "褲口"];
const chart = (cols, sizes, v) => ({ cols, rows: sizes.map((size, r) => ({ size, v: cols.map((_, i) => (typeof v === "function" ? v(r, i) : v)) })) });
const ABC = (n) => "ABCDEFGH".slice(0, n).split("");
const sum = (a) => a.reduce((x, y) => x + y, 0);

/* ---------- tablePlan ---------- */

const NAMES = { one: ["F"], ascii: ["XS", "S", "M", "L", "XL", "XXL"], zh12: ["均碼加大加長版特別款甲乙", "標準版", "M"], en12: ["XXXXXXXXXXXL", "FREE SIZE 2X", "M"], w12: ["WWWWWWWWWWWW", "M"] };
const VALUES = { 整數: (r, i) => 60 + i * 9 + r, 小數: (r, i) => 60.5 + i * 9 + r, 最大: () => 299.5, 三百: () => 300, 空格: (r, i) => ((r + i) % 3 ? 100.5 : null) };

test("尺寸表：規格內的表（6 欄、到 300、名稱 12 個字）在 332px 都排得下，數字不小於 12px", () => {
  for (let n = 1; n <= 6; n++) for (const cols of [TOP.concat("腰圍").slice(0, n), PANTS.slice(0, n)]) for (const [vk, v] of Object.entries(VALUES)) for (const [nk, sizes] of Object.entries(NAMES)) for (const plain of [false, true]) {
    const c = chart(cols, sizes, v), p = tablePlan(c, { letters: plain ? undefined : ABC(n), fit: 332 }), what = `${n} 欄 ${cols.join("")} ${vk} ${nk} ${plain ? "樸素" : "型錄"}`;
    assert.equal(p.ok, true, `排不下：${what}`);
    assert.ok(p.px >= 12, `數字太小 ${p.px}：${what}`);
    assert.equal(p.widths.length, n + 1, what);
    assert.ok(p.widths.every((w) => w > 0), what);
    assert.ok(Math.abs(sum(p.widths) - 100) < 0.1, `欄寬加起來不是 100%（${sum(p.widths)}）：${what}`);
    assert.ok(p.gap >= 6, what);
  }
});

test("尺寸表：放得下的時候維持原本的樣子（型錄 30px、店面 19px，不疊字母、不折行）", () => {
  const two = chart(["衣長", "胸圍"], ["F"], (r, i) => [74, 146][i]);
  const a = tablePlan(two, { letters: ["A", "B"] }), b = tablePlan(two, {});
  assert.deepEqual([a.px, a.slim, a.stack, a.fold, a.wrap], [30, false, false, false, false]);
  assert.deepEqual([b.px, b.slim, b.stack, b.fold, b.wrap], [19, false, false, false, false]);
  const four = tablePlan(chart(TOP.slice(0, 4), ["S", "M", "L", "XL"], (r, i) => [60, 38, 92, 57][i] + r * 1.5), { letters: ABC(4) });
  assert.equal(four.px, 30);
});

test("尺寸表：放不下才縮；長的尺寸名稱折行；最壞的情況數字用窄的字", () => {
  const coat = tablePlan(chart(TOP.slice(0, 4), ["F"], (r, i) => [103.5, 52.5, 126.5, 58.5][i]), { letters: ABC(4) });       // 審查的人量到會超出去的那一個
  assert.ok(coat.ok && coat.px >= 20 && coat.px < 30, `大衣 ${coat.px}`);
  const long = tablePlan(chart(TOP.slice(0, 4), ["均碼加大加長版特別款", "XXL", "M"], (r) => [100.5, 72.5, 66][r]), { letters: ABC(4) });
  assert.ok(long.ok && long.wrap && long.px >= 20, `長名字 ${JSON.stringify(long)}`);
  const worst = tablePlan(chart(PANTS, ["均碼加大加長版特別款甲乙", "XXL", "M"], () => 299.5), { letters: ABC(6) });
  assert.ok(worst.ok && worst.slim && worst.wrap && worst.px >= 12, `最壞 ${JSON.stringify(worst)}`);
  const store = tablePlan(chart(PANTS, ["均碼加大加長版特別款甲乙", "XXL", "M"], () => 299.5), {});
  assert.ok(store.ok && store.px >= 12 && !store.slim && !store.stack, `店面最壞 ${JSON.stringify(store)}`);
});

test("尺寸表：可以用的寬度愈窄，數字不會反而愈大；窄到排不下也還是回一個排法", () => {
  const c = chart(PANTS, ["S", "M", "L"], (r, i) => 100.5 + i + r);
  let last = 99;
  for (const fit of [480, 362, 332, 300, 280, 240, 200]) {
    const p = tablePlan(c, { letters: ABC(6), fit });
    assert.ok(p && p.px <= last, `fit ${fit}：${p?.px} > ${last}`);
    assert.ok(Math.abs(sum(p.widths) - 100) < 0.1);
    last = p.px;
  }
  assert.equal(tablePlan(c, { letters: ABC(6), fit: 120 }).ok, false);
});

test("尺寸表：沒有字母的那一欄不留字母的位置", () => {
  const c = chart(["衣長", "帽高", "胸圍"], ["F"], () => 9);      // 數字很短：這一欄多寬是欄名（和字母）決定的
  const all = tablePlan(c, { letters: ["A", "B", "C"], fit: 2000 }), some = tablePlan(c, { letters: ["A", "", "B"], fit: 2000 });
  assert.ok(some.widths[2] < all.widths[2], `${some.widths} / ${all.widths}`);
});

/* ---------- wearShape ---------- */

test("衣服的樣子：洋裝是上半身接裙子、連身褲是上半身接褲管，其他照舊", () => {
  const s = (name, cols) => wearShape({ name }, cols);
  assert.deepEqual(s("碎花連衣裙", ["衣長", "胸圍"]), { up: true, low: "skirt", arms: true });
  assert.deepEqual(s("針織連身裙", ["衣長", "肩寬", "胸圍", "袖長"]), { up: true, low: "skirt", arms: true });
  assert.deepEqual(s("雪紡洋裝", ["衣長", "胸圍"]), { up: true, low: "skirt", arms: true });
  assert.deepEqual(s("牛仔連身褲", ["衣長", "胸圍"]), { up: true, low: "legs", arms: true });
  assert.deepEqual(s("牛仔吊帶褲", ["衣長", "腰圍"]), { up: true, low: "legs", arms: false });
  assert.deepEqual(s("細肩帶連身裙", ["衣長", "胸圍"]), { up: true, low: "skirt", arms: false });
  assert.deepEqual(s("直筒牛仔褲", ["腰圍", "臀圍", "褲長"]), { up: false, low: "legs", arms: false });
  assert.deepEqual(s("百褶半身裙", ["腰圍", "裙長"]), { up: false, low: "skirt", arms: false });
  assert.deepEqual(s("毛領寬鬆羽絨大衣", ["衣長", "胸圍"]), { up: true, low: "", arms: true });
  assert.deepEqual(s("毛領鋪棉背心", ["衣長", "胸圍"]), { up: true, low: "", arms: false });
  assert.deepEqual(s("針織背心", ["衣長", "胸圍", "袖長"]), { up: true, low: "", arms: true });      // 量了袖長就有袖子
  assert.deepEqual(s("棉質上衣", ["衣長", "褲長"]), { up: true, low: "legs", arms: true });            // 衣長、褲長都量：連身的
});

/* ---------- wearPlan ---------- */

const CASES = [
  ["碎花連衣裙", { 衣長: 110, 胸圍: 96 }], ["針織連身裙", { 衣長: 110, 肩寬: 38, 胸圍: 96, 袖長: 58 }], ["牛仔連身褲", { 衣長: 140, 胸圍: 100 }],
  ["工裝連身褲", { 衣長: 145, 肩寬: 40, 胸圍: 104, 腰圍: 80, 臀圍: 104, 褲長: 98 }], ["雪紡洋裝", { 衣長: 118.5, 肩寬: 38.5, 胸圍: 100.5, 腰圍: 104.5 }],
  ["長袖連身裙", { 衣長: 105, 胸圍: 92, 腰圍: 72, 裙長: 62 }], ["牛仔吊帶褲", { 衣長: 130, 腰圍: 80, 褲長: 96 }], ["細肩帶連身裙", { 衣長: 100, 胸圍: 84 }], ["背心裙", { 衣長: 95, 胸圍: 90, 下擺: 130 }],
  ["毛領寬鬆羽絨大衣", { 衣長: 74, 胸圍: 146 }], ["針織上衣", { 衣長: 60, 肩寬: 40, 胸圍: 96, 袖長: 58, 下擺: 100 }], ["收腰襯衫", { 衣長: 64, 肩寬: 38, 胸圍: 92, 腰圍: 78, 臀圍: 96, 袖長: 58 }], ["毛領鋪棉背心", { 衣長: 54, 胸圍: 120 }],
  ["直筒牛仔褲", { 腰圍: 66, 臀圍: 92, 大腿圍: 56, 褲襠: 30, 褲長: 100, 褲口: 22 }], ["寬褲", { 腰圍: 68, 褲長: 98 }], ["短褲", { 腰圍: 70, 臀圍: 100, 褲長: 38, 下擺: 64 }],
  ["百褶半身裙", { 腰圍: 66, 裙長: 62 }], ["包臀裙", { 腰圍: 66, 臀圍: 90, 裙長: 55, 下擺: 88 }],
];

test("示意圖：表格上有字母的每一欄，圖上都有同一個字母；字母照欄位順序 A、B、C", () => {
  for (const W of [360, 390, 332]) for (const [name, m] of CASES) {
    const cols = Object.keys(m), vals = Object.values(m), p = wearPlan(wearShape({ name }, cols), cols, vals, W);
    assert.deepEqual(p.letters, ABC(cols.length), `${name} @${W}：每一欄都要標得到`);
    assert.deepEqual(p.marks.map((x) => x.letter).sort(), ABC(cols.length), `${name} @${W}`);
    for (const x of p.marks) assert.equal(x.letter, p.letters[cols.indexOf(x.k)], `${name} ${x.k}`);
  }
});

test("示意圖：量線真的照比例畫（「圍」是平放的寬度，一圈的一半），左右對稱，從肩膀到下擺由上往下排", () => {
  // 每一欄在圖上應該多長（公分）：[最短, 最長]。長度從領口的弧線量起、臀圍往裡縮一點點，是為了線不要跟外框黏在一起
  const about = (n, less = 0) => [n - less - 0.5, n + 0.5];
  const want = { 肩寬: (n) => about(n), 胸圍: (n) => about(n / 2), 胸寬: (n) => about(n), 袖長: (n) => about(n), 腰圍: (n) => about(n / 2), 臀圍: (n) => about(n / 2, 3), 下擺: (n) => about(n / 2),
    衣長: (n) => about(n, 4.2), 裙長: (n) => about(n), 褲長: (n) => about(n), 褲襠: (n) => about(n), 褲口: (n) => about(n), 大腿圍: (n) => [n / 6, n / 2 + 0.5] };
  const down = ["肩寬", "胸圍", "腰圍", "臀圍", "下擺"], tall = ["衣長", "裙長", "褲長", "褲襠"], legs = (name) => /褲/.test(name);
  const seen = new Set();
  for (const W of [360, 390]) for (const [name, m] of [...CASES, ["針織背心", { 衣長: 56, 胸寬: 46 }]]) {
    const cols = Object.keys(m), p = wearPlan(wearShape({ name }, cols), cols, Object.values(m), W), at = Object.fromEntries(p.marks.map((x) => [x.k, x]));
    for (const x of p.marks) {
      const cm = Math.hypot(x.x2 - x.x1, x.y2 - x.y1) / p.s, [lo, hi] = want[x.k](m[x.k]), what = `${name} @${W} ${x.k} ${m[x.k]}`;
      seen.add(x.k);
      assert.ok(cm >= lo && cm <= hi, `${what}：圖上是 ${cm.toFixed(1)} 公分，應該在 ${lo}–${hi}`);
      if (tall.includes(x.k)) assert.equal(x.x1, x.x2, `${what}：長度的線要是直的`);
      else if (!["袖長", "大腿圍", "褲口"].includes(x.k) && !(x.k === "下擺" && legs(name))) {
        assert.equal(x.y1, x.y2, `${what}：寬度的線要是平的`);
        assert.ok(Math.abs((x.x1 + x.x2) / 2 - p.ox) < 0.6, `${what}：沒有對準衣服正中間`);
      }
    }
    const ys = down.filter((k) => at[k]).map((k) => at[k].y1);
    assert.deepEqual(ys, [...ys].sort((a, b) => a - b), `${name} @${W}：量線的上下順序不對`);
    // 外形左右對稱：每一個點，對面都有一個一樣高的
    const nums = p.d.match(/-?\d+(?:\.\d+)?/g).map(Number), mid = (p.ox - p.x0) / p.s, pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i] - mid, nums[i + 1]]);
    for (const [x, y] of pts) assert.ok(pts.some(([a, b]) => Math.abs(a + x) < 0.1 && Math.abs(b - y) < 0.05), `${name} @${W}：外形的點（${x.toFixed(1)}, ${y}）對面沒有`);
  }
  assert.deepEqual(Object.keys(want).filter((k) => !seen.has(k)), [], "每一種量法都要驗到");
});

test("示意圖：字母都在紙上、不互相疊到，量線不超出紙", () => {
  for (const W of [360, 390, 332]) for (const [name, m] of CASES) {
    const cols = Object.keys(m), p = wearPlan(wearShape({ name }, cols), cols, Object.values(m), W);
    assert.ok(p.H > 100 && p.H <= 330 && p.W === W && p.s >= 0.3, `${name} @${W}：紙 ${p.W}×${p.H}`);
    for (const a of p.marks) {
      assert.ok(a.cx >= 10 && a.cx <= W - 10 && a.cy >= 10 && a.cy <= p.H - 10, `${name} @${W} ${a.letter} 在紙外（${a.cx}, ${a.cy}）`);
      for (const v of [a.x1, a.x2]) assert.ok(v >= 0 && v <= W, `${name} @${W} ${a.letter} 的線超出紙（${v}）`);
      for (const v of [a.y1, a.y2]) assert.ok(v >= 0 && v <= p.H, `${name} @${W} ${a.letter} 的線超出紙（${v}）`);
      for (const b of p.marks) if (a !== b) assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= 20, `${name} @${W}：${a.letter} 和 ${b.letter} 疊在一起`);
    }
    assert.ok(!/NaN|undefined|Infinity/.test(p.d), `${name}：外形有壞掉的數字`);
  }
});

test("示意圖：字母的圓不壓在別條量線上（不然看不出來是標哪一條）", () => {
  const away = (o, x, y) => { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, t = Math.max(0, Math.min(1, ((x - o.x1) * dx + (y - o.y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - o.x1 - dx * t, y - o.y1 - dy * t); };
  for (const W of [360, 390, 332]) for (const [name, m] of CASES) {
    const cols = Object.keys(m), p = wearPlan(wearShape({ name }, cols), cols, Object.values(m), W);
    for (const a of p.marks) for (const b of p.marks) if (a !== b) assert.ok(away(b, a.cx, a.cy) >= 10, `${name} @${W}：${a.letter} 壓在 ${b.letter} 的線上（${away(b, a.cx, a.cy).toFixed(1)}px）`);
  }
});

test("示意圖：圖上標不到的欄位不發字母（表格、說明就不會出現圖上找不到的字母）", () => {
  const cols = ["衣長", "帽高", "胸圍"], p = wearPlan(wearShape({ name: "連帽外套" }, cols), cols, [70, 34, 110], 360);
  assert.deepEqual(p.letters, ["A", "", "B"]);
  assert.deepEqual(p.marks.map((x) => x.letter).sort(), ["A", "B"]);
  const none = wearPlan(wearShape({ name: "圍巾" }, ["長度"]), ["長度"], [180], 360);
  assert.deepEqual([none.letters, none.marks.length], [[""], 0]);
});

test("示意圖：長和寬都是這個尺寸自己量的，才說 1 格＝10 公分", () => {
  const cols = ["衣長", "胸圍"], shape = wearShape({ name: "碎花連衣裙" }, cols);
  assert.equal(wearPlan(shape, cols, [110, 96], 360).exact, true);
  assert.equal(wearPlan(shape, cols, [110, 96], 360, [110, null]).exact, false);      // 胸圍是跟別的尺寸借來畫的
  assert.equal(wearPlan(wearShape({ name: "牛仔吊帶褲" }, ["衣長", "腰圍"]), ["衣長", "腰圍"], [130, 80], 360).exact, false);      // 沒有胸圍：上半身多寬是示意
  assert.equal(wearPlan(wearShape({ name: "直筒牛仔褲" }, ["腰圍", "褲長"]), ["腰圍", "褲長"], [66, 100], 360).exact, true);
});

test("示意圖：右上角那塊「示意圖」牌子不會蓋到衣服（寬版外套的肩膀）和最上面的量線", () => {
  const wide = [["毛領寬鬆羽絨大衣", { 衣長: 74, 胸圍: 146 }], ["落肩寬版毛衣", { 衣長: 62, 肩寬: 70, 胸圍: 150, 袖長: 44 }], ["寬褲裙", { 腰圍: 120, 裙長: 60 }]];
  for (const W of [360, 390, 332]) for (const [name, m] of [...CASES, ...wide]) {
    const cols = Object.keys(m), p = wearPlan(wearShape({ name }, cols), cols, Object.values(m), W), tag = p.exact ? 150 : 64;
    // 外形一段一段看（畫的時候是 translate(x0, y0) scale(s)）：每一段切 20 份，沒有哪一點在牌子下面
    const nums = p.d.match(/-?\d+(?:\.\d+)?/g).map(Number), pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([p.x0 + nums[i] * p.s, p.y0 + nums[i + 1] * p.s]);
    const under = (x1, y1, x2, y2) => { for (let k = 0; k <= 20; k++) { const x = x1 + ((x2 - x1) * k) / 20, y = y1 + ((y2 - y1) * k) / 20; if (x > W - tag && y < 24) return [x, y]; } return null; };
    for (let i = 1; i < pts.length; i++) { const bad = under(...pts[i - 1], ...pts[i]); assert.ok(!bad, `${name} @${W}：衣服有一段在牌子下面（${bad?.map((n) => n.toFixed(1))}）`); }
    for (const a of p.marks) { const bad = under(a.x1, a.y1, a.x2, a.y2); assert.ok(!bad, `${name} @${W}：${a.letter} 的線有一段在牌子下面`); }
  }
  // 蓋不到的不用往下挪：只量了褲長的褲子，牌子只寫「示意圖」三個字、比較短，碰不到褲頭
  assert.equal(wearPlan(wearShape({ name: "直筒牛仔褲" }, ["褲長"]), ["褲長"], [100], 360).y0, 18);
  assert.equal(wearPlan(wearShape({ name: "毛領寬鬆羽絨大衣" }, ["衣長", "胸圍"]), ["衣長", "胸圍"], [74, 146], 360).y0, 28);
});

test("示意圖：隨便配的 800 件衣服（尺寸都在合理範圍）也不會畫出紙、被牌子蓋住、字母疊在一起", () => {
  // 每一種衣服可以量哪裡、合理的範圍（公分）
  const KINDS = [
    [["針織上衣", "雪紡襯衫", "寬鬆衛衣", "短版T恤"], { 衣長: [38, 78], 肩寬: [32, 62], 胸圍: [76, 150], 袖長: [12, 68], 腰圍: [60, 130], 臀圍: [80, 140], 下擺: [70, 160] }],
    [["針織背心", "毛領鋪棉背心", "細肩帶背心"], { 衣長: [35, 80], 肩寬: [28, 50], 胸寬: [35, 65], 腰圍: [60, 120], 下擺: [70, 140] }],
    [["毛領寬鬆羽絨大衣", "長版風衣", "落肩寬版毛衣"], { 衣長: [50, 130], 肩寬: [36, 75], 胸圍: [90, 170], 袖長: [40, 70], 下擺: [90, 190] }],
    [["直筒牛仔褲", "高腰闊腿褲", "西裝褲"], { 腰圍: [56, 110], 臀圍: [80, 130], 大腿圍: [44, 80], 褲襠: [22, 40], 褲長: [80, 115], 褲口: [12, 45] }],
    [["牛仔短褲", "運動短褲"], { 腰圍: [56, 110], 臀圍: [80, 130], 大腿圍: [50, 80], 褲襠: [24, 36], 褲長: [24, 50], 褲口: [24, 42], 下擺: [50, 84] }],
    [["百褶半身裙", "包臀短裙", "A字長裙"], { 腰圍: [56, 110], 臀圍: [80, 130], 裙長: [30, 100], 下擺: [80, 300] }],
    [["碎花洋裝", "針織連身裙", "細肩帶連身裙", "背心裙"], { 衣長: [75, 140], 裙長: [40, 135], 肩寬: [30, 50], 胸圍: [76, 130], 袖長: [15, 64], 腰圍: [60, 120], 臀圍: [84, 130], 下擺: [90, 300] }],
    [["牛仔連身褲", "牛仔吊帶褲", "連身短褲"], { 衣長: [70, 160], 肩寬: [32, 48], 胸圍: [80, 130], 袖長: [15, 62], 腰圍: [60, 120], 臀圍: [84, 130], 大腿圍: [48, 76], 褲襠: [24, 40], 褲長: [28, 110], 褲口: [14, 40] }],
  ];
  let seed = 20261223;           // 固定的種子：錯了重跑會是同一件衣服
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)], half = ([a, b]) => Math.round((a + rnd() * (b - a)) * 2) / 2;
  // 外形展開成一點一點（px）：直線切 12 段、弧線切 16 段
  const outline = (p) => {
    const pts = []; let at = null;
    for (const [, c, ...n] of p.d.matchAll(/([MLQ])(-?[\d.]+) (-?[\d.]+)(?: (-?[\d.]+) (-?[\d.]+))?/g)) {
      const [a, b, e, f] = n.map(Number);
      if (c === "M") pts.push([a, b]);
      else if (c === "L") for (let k = 1; k <= 12; k++) pts.push([at[0] + ((a - at[0]) * k) / 12, at[1] + ((b - at[1]) * k) / 12]);
      else for (let k = 1; k <= 16; k++) { const t = k / 16, u = 1 - t; pts.push([u * u * at[0] + 2 * u * t * a + t * t * e, u * u * at[1] + 2 * u * t * b + t * t * f]); }
      at = c === "Q" ? [e, f] : [a, b];
    }
    return pts.map(([x, y]) => [p.x0 + x * p.s, p.y0 + y * p.s]);
  };
  const away = (o, x, y) => { const dx = o.x2 - o.x1, dy = o.y2 - o.y1, t = Math.max(0, Math.min(1, ((x - o.x1) * dx + (y - o.y1) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - o.x1 - dx * t, y - o.y1 - dy * t); };
  for (let i = 0; i < 800; i++) {
    const [names, spec] = pick(KINDS), name = pick(names), W = pick([360, 390]);
    const cols = Object.keys(spec).map((k) => [k, rnd()]).sort((a, b) => a[1] - b[1]).slice(0, 1 + Math.floor(rnd() * 6)).map(([k]) => k).sort((a, b) => Object.keys(spec).indexOf(a) - Object.keys(spec).indexOf(b));
    const vals = cols.map((k) => half(spec[k])), p = wearPlan(wearShape({ name }, cols), cols, vals, W), what = `第 ${i} 件 ${name}（${cols.map((k, n) => k + vals[n]).join("、")}）@${W}`;
    const left = W - (p.exact ? 142.7 : 58.8), covered = (x, y, r = 0) => x + r > left && y - r < 23.6;       // 右上角那塊牌子，瀏覽器量到的大小
    const pts = outline(p), off = pts.find(([x, y]) => !(x >= 0 && x <= W && y >= 0 && y <= p.H)), hid = pts.find(([x, y]) => covered(x, y, 0.9));
    assert.ok(pts.length > 20 && !off, `${what}：衣服畫到紙外面了（${off}）`);
    assert.ok(!hid, `${what}：衣服有一段在牌子下面（${hid}）`);
    assert.deepEqual(p.letters.filter(Boolean), ABC(p.marks.length), `${what}：字母沒有照順序發`);
    assert.equal(new Set(p.marks.map((m) => m.k)).size, p.marks.length, `${what}：同一欄標了兩次`);
    for (const a of p.marks) {
      assert.equal(a.letter, p.letters[cols.indexOf(a.k)], `${what}：${a.k} 的字母跟表格對不上`);
      assert.ok([a.x1, a.x2].every((v) => v >= 0 && v <= W) && [a.y1, a.y2].every((v) => v >= 0 && v <= p.H), `${what}：${a.k} 的線超出紙`);
      assert.ok(a.cx >= 9.5 && a.cx <= W - 9.5 && a.cy >= 9.5 && a.cy <= p.H - 9.5, `${what}：${a.letter} 在紙外`);
      for (let k = 0; k <= 20; k++) assert.ok(!covered(a.x1 + ((a.x2 - a.x1) * k) / 20, a.y1 + ((a.y2 - a.y1) * k) / 20, 0.6), `${what}：${a.k} 的線在牌子下面`);
      assert.ok(Math.hypot(a.cx - Math.max(left, Math.min(W, a.cx)), a.cy - Math.min(23.6, a.cy)) >= 9.5, `${what}：${a.letter} 碰到牌子`);
      for (const b of p.marks) if (a !== b) {
        assert.ok(Math.hypot(a.cx - b.cx, a.cy - b.cy) >= 19, `${what}：${a.letter} 和 ${b.letter} 疊在一起`);
        if (away(b, a.x1, a.y1) > 1 || away(b, a.x2, a.y2) > 1) assert.ok(away(b, a.cx, a.cy) >= 9.5, `${what}：${a.letter} 壓在 ${b.letter} 的線上`);
      }
    }
  }
});
