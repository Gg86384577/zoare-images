// 把網頁版畫的圖案（一段 SVG）換成手機自己畫得出來的樣子：一筆一筆，每一筆是絕對座標的路徑（只有 M L C Z）＋顏色。
// 認得 g、path、rect、circle、ellipse；路徑的每一種寫法（相對、弧線、接續的曲線）都會先算好。
// 店面的封面花紋、沒有照片的商品小卡都走這裡，跟網頁畫的是同一張圖。
const K = 0.5522847498;
const r1 = (n) => Math.round(n * 10) / 10 || 0;

/* ---------- 座標 ---------- */
const ONE = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const turn = (deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; };
const numbers = (s) => (String(s).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
function matrixOf(text) {
  let m = ONE;
  for (const [, name, args] of String(text || "").matchAll(/(\w+)\(([^)]*)\)/g)) {
    const a = numbers(args);
    if (name === "translate") m = mul(m, [1, 0, 0, 1, a[0] || 0, a[1] || 0]);
    else if (name === "scale") m = mul(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (name === "rotate") m = a.length > 2 ? mul(mul(mul(m, [1, 0, 0, 1, a[1], a[2]]), turn(a[0])), [1, 0, 0, 1, -a[1], -a[2]]) : mul(m, turn(a[0]));
    else if (name === "matrix") m = mul(m, a);
  }
  return m;
}

/* ---------- 路徑：全部換成 [["M", x, y], ["L", …], ["C", …], ["Z"]] ---------- */

/** 一段弧線換成幾條曲線（SVG 規格附錄 F.6 的算法） */
function arc(x1, y1, rx, ry, phi, large, sweep, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [["L", x2, y2]];
  const p = (phi * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, u = c * dx + s * dy, v = -s * dx + c * dy;
  const grow = (u * u) / (rx * rx) + (v * v) / (ry * ry);
  if (grow > 1) { rx *= Math.sqrt(grow); ry *= Math.sqrt(grow); }
  const top = rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u, q = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / (rx * rx * v * v + ry * ry * u * u)));
  const cu = (q * rx * v) / ry, cv = (-q * ry * u) / rx, cx = c * cu - s * cv + (x1 + x2) / 2, cy = s * cu + c * cv + (y1 + y2) / 2;
  const from = Math.atan2((v - cv) / ry, (u - cu) / rx);
  let span = Math.atan2((-v - cv) / ry, (-u - cu) / rx) - from;
  if (sweep && span < 0) span += Math.PI * 2; else if (!sweep && span > 0) span -= Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-6)), step = span / n, k = (4 / 3) * Math.tan(step / 4), out = [];
  const at = (a, b) => [cx + rx * a * c - ry * b * s, cy + rx * a * s + ry * b * c];
  for (let i = 0; i < n; i++) {
    const a = from + step * i, b = a + step, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    out.push(["C", ...at(ca - k * sa, sa + k * ca), ...at(cb + k * sb, sb - k * cb), ...(i === n - 1 ? [x2, y2] : at(cb, sb))]);
  }
  return out;
}
/** 弧線的兩個開關常常黏在一起寫（0 01-14 16），要一個字一個字拿 */
function arcNumbers(s) {
  const out = [], re = /\s*,?\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy, flag = /\s*,?\s*([01])/y;
  let at = 0;
  for (let i = 0; ; i++) { const r = i % 7 === 3 || i % 7 === 4 ? flag : re; r.lastIndex = at; const m = r.exec(s); if (!m) return out; out.push(Number(m[1])); at = r.lastIndex; }
}
const SIZE = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
export function pathOf(d) {
  const out = [];
  let x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, last = "";
  for (const [, letter, rest] of String(d).matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const up = letter.toUpperCase(), rel = letter !== up;
    if (up === "Z") { out.push(["Z"]); x = sx; y = sy; last = "Z"; continue; }
    const n = up === "A" ? arcNumbers(rest) : numbers(rest), size = SIZE[up];
    for (let i = 0; i + size <= n.length; i += size) {
      const a = n.slice(i, i + size), X = (v) => (rel ? x + v : v), Y = (v) => (rel ? y + v : v), op = up === "M" && i ? "L" : up;
      if (op === "M") { x = X(a[0]); y = Y(a[1]); sx = x; sy = y; out.push(["M", x, y]); }
      else if (op === "L") { x = X(a[0]); y = Y(a[1]); out.push(["L", x, y]); }
      else if (op === "H") { x = X(a[0]); out.push(["L", x, y]); }
      else if (op === "V") { y = Y(a[0]); out.push(["L", x, y]); }
      else if (op === "A") { const ex = X(a[5]), ey = Y(a[6]); out.push(...arc(x, y, a[0], a[1], a[2], a[3], a[4], ex, ey)); x = ex; y = ey; }
      else if (op === "C" || op === "S") {
        const smooth = op === "S", c1 = smooth ? (/[CS]/.test(last) ? [2 * x - cx, 2 * y - cy] : [x, y]) : [X(a[0]), Y(a[1])], b = smooth ? a : a.slice(2);
        cx = X(b[0]); cy = Y(b[1]); const ex = X(b[2]), ey = Y(b[3]);
        out.push(["C", ...c1, cx, cy, ex, ey]); x = ex; y = ey;
      } else {
        const smooth = op === "T", c = smooth ? (/[QT]/.test(last) ? [2 * x - cx, 2 * y - cy] : [x, y]) : [X(a[0]), Y(a[1])], b = smooth ? a : a.slice(2), ex = X(b[0]), ey = Y(b[1]);
        [cx, cy] = c;
        out.push(["C", x + ((cx - x) * 2) / 3, y + ((cy - y) * 2) / 3, ex + ((cx - ex) * 2) / 3, ey + ((cy - ey) * 2) / 3, ex, ey]); x = ex; y = ey;
      }
      last = op;
    }
  }
  return out;
}
const oval = (x, y, rx, ry) => [["M", x + rx, y], ["C", x + rx, y + ry * K, x + rx * K, y + ry, x, y + ry], ["C", x - rx * K, y + ry, x - rx, y + ry * K, x - rx, y], ["C", x - rx, y - ry * K, x - rx * K, y - ry, x, y - ry], ["C", x + rx * K, y - ry, x + rx, y - ry * K, x + rx, y], ["Z"]];
function box(x, y, w, h, rx, ry = rx) {
  const a = Math.min(rx, w / 2), b = Math.min(ry, h / 2), i = 1 - K;
  if (!a || !b) return [["M", x, y], ["L", x + w, y], ["L", x + w, y + h], ["L", x, y + h], ["Z"]];
  return [["M", x + a, y], ["L", x + w - a, y], ["C", x + w - a * i, y, x + w, y + b * i, x + w, y + b], ["L", x + w, y + h - b], ["C", x + w, y + h - b * i, x + w - a * i, y + h, x + w - a, y + h],
    ["L", x + a, y + h], ["C", x + a * i, y + h, x, y + h - b * i, x, y + h - b], ["L", x, y + b], ["C", x, y + b * i, x + a * i, y, x + a, y], ["Z"]];
}
/** 一條 <path d> 換成 Swift 讀得懂的（絕對座標，只有 M L C Z） */
export const flat = (d) => written(pathOf(d), ONE);
const written = (path, m) => path.map(([op, ...n]) => { let s = op; for (let i = 0; i < n.length; i += 2) s += `${i ? " " : ""}${r1(m[0] * n[i] + m[2] * n[i + 1] + m[4])} ${r1(m[1] * n[i] + m[3] * n[i + 1] + m[5])}`; return s; }).join("");

/* ---------- 一整張 ---------- */

/**
 * strokesOf(一段 SVG, { a: "#…", b, c, w }) → [{ d, f 填什麼色, s 描邊什麼色, w 線多粗, r 線頭是圓的, o 濃淡 }]
 * class 裡的 a、b、c、w 是「哪一支筆」，line 是只描邊（跟 css/store.css 的寫法一樣）
 */
export function strokesOf(markup, pens = {}) {
  const out = [];
  let now = { m: ONE, f: "#000000", s: null, w: 1, r: false, o: 1 };
  const stack = [];
  for (const [, close, tag, attrs, self] of String(markup).matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g)) {
    if (close) { if (tag === "g" || tag === "svg") now = stack.pop() || now; continue; }
    const at = Object.fromEntries([...attrs.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((x) => [x[1], x[2]])), me = { ...now }, cls = (at.class || "").split(/\s+/), pen = cls.map((c) => pens[c]).find(Boolean);
    if (at.fill) me.f = at.fill === "none" ? null : at.fill;
    if (at.stroke) me.s = at.stroke === "none" ? null : at.stroke;
    if (pen) { if (cls.includes("line")) { me.f = null; me.s = pen; } else me.f = pen; }
    if (at["stroke-width"]) me.w = Number(at["stroke-width"]);
    if (at["stroke-linecap"] || at["stroke-linejoin"]) me.r = /round/.test(`${at["stroke-linecap"]}${at["stroke-linejoin"]}`);
    if (at.opacity) me.o = now.o * Number(at.opacity);
    if (at.transform) me.m = mul(now.m, matrixOf(at.transform));
    if (tag === "g" || tag === "svg") { if (!self) { stack.push(now); now = me; } continue; }
    const n = (k, d = 0) => (at[k] == null ? d : Number(at[k]));
    const path = tag === "path" ? pathOf(at.d) : tag === "circle" ? oval(n("cx"), n("cy"), n("r"), n("r")) : tag === "ellipse" ? oval(n("cx"), n("cy"), n("rx"), n("ry"))
      : tag === "rect" ? box(n("x"), n("y"), n("width"), n("height"), n("rx", n("ry")), n("ry", n("rx"))) : null;
    if (!path || (!me.f && !me.s)) continue;
    const zoom = Math.sqrt(Math.abs(me.m[0] * me.m[3] - me.m[1] * me.m[2]));
    out.push({ d: written(path, me.m), ...(me.f ? { f: me.f } : {}), ...(me.s ? { s: me.s, w: r1(me.w * zoom), ...(me.r ? { r: true } : {}) } : {}), ...(me.o < 1 ? { o: Math.round(me.o * 100) / 100 } : {}) });
  }
  return out;
}

/** 圖檔的網址換成手機看得懂的：一般的圖原封不動；畫出來的（data:image/svg+xml）換成「art:」＋一筆一筆 */
const drawn = new Map();
export function artSrc(src) {
  if (!String(src).startsWith("data:image/svg+xml,")) return src;
  if (drawn.has(src)) return drawn.get(src);
  const svg = decodeURIComponent(src.slice("data:image/svg+xml,".length)), [, , w = 100, h = 100] = numbers(/viewBox="([^"]*)"/.exec(svg)?.[1] || "");
  const out = `art:${JSON.stringify({ w, h, list: strokesOf(svg) })}`;
  if (drawn.size > 300) drawn.clear();
  drawn.set(src, out);
  return out;
}
