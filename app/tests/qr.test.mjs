// 付款連結畫成的方塊圖：電腦上的客人拿手機掃。這幾張的樣子用 OpenCV 真的讀過、字一個不差，之後不能變
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { qrCells, qrPath } from "../js/core/qr.js";

const mark = (m) => createHash("sha256").update(m.map((r) => r.join("")).join("\n")).digest("hex").slice(0, 16);

test("方塊圖：短的、一般長度的付款連結、最長的，跟真的讀過的那幾張一樣", () => {
  const got = ["https://a.b/x", "https://pay.test/" + "abc123".repeat(16), "x".repeat(213)].map((t) => { const m = qrCells(t); return [m.length, mark(m)]; });
  assert.deepEqual(got, [[21, "28f582de44c6f71a"], [45, "870f92cbca32fc9d"], [57, "f8a692e420006d88"]]);
});

test("方塊圖：三個角的框都在；太長的不畫（畫面就不放）", () => {
  const m = qrCells("https://pay.test/abc"), n = m.length, corner = (x, y) => Array.from({ length: 7 }, (_, i) => m[y + i].slice(x, x + 7).join("")).join("/"), eye = "1111111/1000001/1011101/1011101/1011101/1000001/1111111";
  for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) assert.equal(corner(x, y), eye);
  assert.ok(m.every((r) => r.length === n && r.every((c) => c === 0 || c === 1)));
  assert.equal(qrCells("x".repeat(214)), null); assert.equal(qrPath("x".repeat(400)), null);
});

test("方塊圖：畫成一條路徑，四周留白四格，黑的格子一格不少", () => {
  const t = "https://pay.test/abc", m = qrCells(t), { box, d } = qrPath(t), n = m.length + 8;
  assert.equal(box, `0 0 ${n} ${n}`);
  const back = m.map((r) => r.map(() => 0)); for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(w); i++) back[y - 4][x - 4 + i] = 1;
  assert.deepEqual(back, m);
});
