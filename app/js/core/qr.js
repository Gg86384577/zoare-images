// ZOARÉ app — 把網址畫成手機掃得到的方塊圖。電腦打不開 LINE Pay，付款的時候要給他用手機掃
// 只做這裡用得到的：英文數字的網址、壞掉一成五還讀得到（容錯 M）、最多 213 個字。
// 做法照 ISO/IEC 18004：字變成位元 → 補上檢查碼 → 從右下角彎來彎去填進格子 → 挑最好掃的那一種花紋。

const PER = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];      // 第幾號大小：一段幾個檢查碼、分幾段
/** 這個大小放得下幾個位元（扣掉三個角、對齊用的格子） */
const bitsOf = (v) => { let n = (16 * v + 128) * v + 64; if (v > 1) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55 + (v > 6 ? 36 : 0); } return n; };
const roomOf = (v) => (bitsOf(v) >> 3) - PER[v] * BLOCKS[v];

const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function maker(n) {
  const r = Array(n).fill(0); r[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++) r[j] = mul(r[j], root) ^ (j + 1 < n ? r[j + 1] : 0);
  return r;
}
const checkOf = (data, by) => { let r = by.map(() => 0); for (const b of data) { const f = b ^ r[0]; r = by.map((c, i) => (r[i + 1] || 0) ^ mul(c, f)); } return r; };

/** 字 → 排好順序、帶檢查碼的位元組 */
function bytesOf(text, v) {
  const raw = new TextEncoder().encode(text), bits = [], put = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push((n >>> i) & 1); }, room = roomOf(v);
  put(4, 4); put(raw.length, v < 10 ? 8 : 16);
  for (const b of raw) put(b, 8);
  put(0, Math.min(4, room * 8 - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let pad = 0xec; data.length < room; pad ^= 0xfd) data.push(pad);
  const all = bitsOf(v) >> 3, n = BLOCKS[v], short = n - (all % n), len = Math.floor(all / n) - PER[v], by = maker(PER[v]), parts = [];
  for (let i = 0, at = 0; i < n; i++) { const d = data.slice(at, at += len + (i < short ? 0 : 1)); parts.push({ d, c: checkOf(d, by) }); }
  const out = [];
  for (let i = 0; i <= len; i++) for (const p of parts) if (i < p.d.length) out.push(p.d[i]);
  for (let i = 0; i < PER[v]; i++) for (const p of parts) out.push(p.c[i]);
  return out;
}

const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/** 同一個顏色連太長、整塊都一樣、黑白差太多的，相機比較難讀：分數越低越好 */
function hard(m) {
  const n = m.length; let bad = 0, dark = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    dark += m[y][x];
    if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) bad += 3;
  }
  for (const line of [...m, ...m.map((_, x) => m.map((r) => r[x]))]) { const s = line.join(""); for (const r of s.match(/0{5,}|1{5,}/g) || []) bad += r.length - 2; bad += 40 * (s.match(/(?=00001011101|10111010000)/g) || []).length; }
  return bad + 10 * Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n));
}

/** 網址 → 一格一格的黑白（1 黑、0 白）；放不下回 null */
export function qrCells(text) {
  const size = new TextEncoder().encode(text).length; let v = 1;
  while (v <= 10 && roomOf(v) < size + (v < 10 ? 2 : 3)) v++;
  if (v > 10) return null;
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), kept = m.map((r) => r.map(() => false));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = on ? 1 : 0; kept[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  if (v > 1) {
    const a = Math.floor(v / 7) + 2, step = Math.ceil((n - 13) / (a * 2 - 2)) * 2, at = [6, ...Array.from({ length: a - 1 }, (_, i) => n - 7 - step * (a - 2 - i))];
    at.forEach((cy, i) => at.forEach((cx, j) => { if ((!i && !j) || (!i && j === a - 1) || (i === a - 1 && !j)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const on = (b >>> i) & 1, p = n - 11 + (i % 3), q = Math.floor(i / 3); set(p, q, on); set(q, p, on); } }
  const label = (mask) => {
    let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((mask << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  label(0);
  const bytes = bytesOf(text, v); let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1) & 2 ? k : n - 1 - k; if (!kept[y][x] && i < bytes.length * 8) { m[y][x] = (bytes[i >>> 3] >>> (7 - (i & 7))) & 1; i++; } }
  }
  const flip = (f) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!kept[y][x] && !f(x, y)) m[y][x] ^= 1; };
  let best = 0, low = Infinity;
  MASK.forEach((f, id) => { flip(f); label(id); const s = hard(m); if (s < low) { low = s; best = id; } flip(f); });
  flip(MASK[best]); label(best);
  return m;
}

/** 畫成一條路徑（一格＝1），外面留四格白邊：{ box: "0 0 45 45", d } */
export function qrPath(text) {
  const m = qrCells(text);
  if (!m) return null;
  let d = "";
  m.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { let w = 1; while (r[x + w]) w++; d += `M${x + 4} ${y + 4}h${w}v1h${-w}z`; x += w; } });
  return { box: `0 0 ${m.length + 8} ${m.length + 8}`, d };
}
