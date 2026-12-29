// 字型：fonts.css 寫「這個字在哪一份檔」，那一份檔裡就要真的有那個字（不然畫面上會突然換成手機內建的字）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { ROOT } from "./helpers.mjs";

/** 一份 woff2 裡有哪些字（讀檔頭 → 解壓 → cmap 的 4、12 兩種格式） */
function letters(file) {
  const b = readFileSync(file), many = b.readUInt16BE(12), packed = b.readUInt32BE(20);
  assert.equal(b.toString("latin1", 0, 4), "wOF2", file);
  let at = 48, start = 0, cmap = null;
  const num = () => { let n = 0; for (;;) { const x = b[at++]; n = n * 128 + (x & 127); if (x < 128) return n; } };
  for (let i = 0; i < many; i++) {
    const flag = b[at++], tag = flag & 63, turn = flag >> 6;
    if (tag === 63) at += 4;
    const size = num(), glyphs = tag === 10 || tag === 11, len = (glyphs ? turn !== 3 : turn !== 0) ? num() : size;      // 10、11 是字形，平常就是換過寫法的
    if (tag === 0) cmap = [start, len];
    start += len;
  }
  const all = brotliDecompressSync(b.subarray(at, at + packed)), t = all.subarray(cmap[0], cmap[0] + cmap[1]), out = new Set();
  for (let i = 0; i < t.readUInt16BE(2); i++) {
    const o = t.readUInt32BE(4 + i * 8 + 4), kind = t.readUInt16BE(o);
    if (kind === 12) for (let k = 0; k < t.readUInt32BE(o + 12); k++) for (let c = t.readUInt32BE(o + 16 + k * 12); c <= t.readUInt32BE(o + 20 + k * 12); c++) out.add(c);
    if (kind === 4) {
      const n = t.readUInt16BE(o + 6), end = o + 14, from = end + n + 2;
      for (let k = 0; k < n; k += 2) {
        const a = t.readUInt16BE(from + k), z = t.readUInt16BE(end + k), step = t.readUInt16BE(from + n + k), jump = from + 2 * n + k, where = t.readUInt16BE(jump);
        for (let c = a; c <= z && c !== 0xffff; c++) if (where ? t.readUInt16BE(jump + where + (c - a) * 2) : (c + step) & 0xffff) out.add(c);
      }
    }
  }
  return out;
}

const css = readFileSync(`${ROOT}fonts/fonts.css`, "utf8"), faces = css.split("\n").filter((x) => x.startsWith("@font-face"));

test("每一份字型：對照表寫的字，檔案裡都有；檔案都用得到、一個不少", () => {
  const used = new Set();
  for (const line of faces) {
    const file = /url\("([^"]+)"\)/.exec(line)[1], range = /unicode-range: ([^;]+);/.exec(line)?.[1], have = letters(`${ROOT}fonts/${file}`);
    used.add(file);
    assert.ok(have.size, file);
    const miss = [];
    for (const part of range ? range.split(", ") : []) { const [a, z = a] = part.slice(2).split("-").map((x) => parseInt(x, 16)); for (let c = a; c <= z; c++) if (!have.has(c)) miss.push(String.fromCodePoint(c)); }
    assert.equal(miss.join(""), "", `${file} 少了這些字：再跑一次 tools/fonts.py`);
  }
  assert.deepEqual(readdirSync(`${ROOT}fonts`).filter((f) => f.endsWith(".woff2") && !used.has(f)), []);
});

test("畫面上常用的字，黑體、明體都在第一份：不會一個字細、一個字粗", () => {
  const all = "許願找不到想要的首頁逛我的商城購物車登入隱私權政策女裝批發各國代購新款看全部", home = "許願找不到想要的女裝代購新款瀏覽全部湊單進度跳樓大拍賣熱賣排行第一次來褲裝裙裝針織大衣短版";      // 細明體的第一份只放首頁、女裝會用到的字
  for (const [tag, words] of [["zo-hei", all], ["zo-ming", all], ["zo-song", home]]) { const have = letters(`${ROOT}fonts/${tag}.woff2`); for (const c of words) assert.ok(have.has(c.codePointAt(0)), `${tag} 沒有「${c}」`); }
});
