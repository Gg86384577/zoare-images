// bot 角色：手機上（ios/QBI/Bots/Figure.swift）畫的，跟網頁上（app/js/core/figure.js）畫的要一模一樣。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的比。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { MATERIALS, SIDE, paint, toneAt, unpack } from "../../../app/js/core/figure.js";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url));

/** 一個做出來的形狀：一顆球，每一格都有各種深淺，也有深色、玻璃、發光的部位，邊邊是半透明的 */
function ball() {
  const W = SIDE * 4, px = new Uint8Array(W * SIDE * 2 * 4), clamp = (x) => Math.max(0, Math.min(255, Math.round(x)));
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const x = (i - 140) / 118, y = (j - 150) / 122, r = Math.hypot(x, y), n = rnd() * 8 - 4;
    const cells = [127.5 + x * 127 + n, 127.5 + y * 127 - n, 90 + 120 * (1 - y) * 0.6 + n * 3, r < 0.98 ? 255 : r < 1.02 ? (1.02 - r) * 6000 : 0,
      y > 0.62 ? 240 : y > 0.5 ? (y - 0.5) * 1900 : rnd() * 9, Math.hypot(x, y + 0.3) < 0.3 ? 250 : 4, Math.hypot(x - 0.55, y + 0.6) < 0.12 ? 255 : 0, 0];
    cells.forEach((v, k) => { const o = (((k >> 2) * SIDE + j) * W + (k % 4) * SIDE + i) * 4; px[o] = px[o + 1] = px[o + 2] = clamp(v); px[o + 3] = 255; });
  }
  return px;
}

test("角色：手機畫的跟網頁畫的，每一點都一樣", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const box = mkdtempSync(join(tmpdir(), "figcheck-"));
  try {
    const bin = join(box, "figcheck"), px = ball(), shape = unpack(px);
    writeFileSync(join(box, "a.rgba"), px);
    execFileSync(SWIFTC, ["-O", at("../../ios/QBI/Bots/Figure.swift"), at("./figcheck/main.swift"), "-o", bin], { stdio: "pipe" });
    for (const { id } of [...MATERIALS, { id: "沒有這種" }]) for (const colors of [["#ffd54a", "#ff7a1a", "#ff4fa0"], ["#0b0b12", "#1c2b7a", "#9df1ff"]]) for (const step of [1, 2]) {
      const want = paint(shape, id, colors, step), tone = Number(execFileSync(bin, [join(box, "a.rgba"), join(box, "out"), id, colors.join(","), String(step)]).toString());
      const got = readFileSync(join(box, "out"));
      assert.equal(got.length, want.data.length);
      let far = 0, off = 0;
      for (let i = 0; i < got.length; i++) { const d = Math.abs(got[i] - want.data[i]); if (d) { off++; far = Math.max(far, d); } }
      assert.ok(far <= 1 && off < got.length / 500, `${id} ${colors} ${step}：差最多 ${far}，不一樣的有 ${off} 個`);
      assert.ok(Math.abs(tone - toneAt(want, { ex: [0.42, 0.58], ey: 0.5 })) < 0.002, `${id}：眼睛那一帶的亮度`);
    }
  } finally { rmSync(box, { recursive: true, force: true }); }
});
