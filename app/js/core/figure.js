// ZOARÉ app — bot 角色的畫法
//
// 每個造型存的不是圖片，是它的「形狀」：media/bots/造型.webp 裡有 8 格灰階，記著每一點朝哪個方向、有多亮、是哪個部位。
// 材質和顏色是在手機上即時算的，所以 50 個造型 × 5 種材質 × 任何顏色都不用另外存圖。
// 眼睛不在圖裡（由 botface.js 畫，才能眨、能動），這裡只回答「眼睛要用深色還是白色才看得清楚」。

export const SIDE = 288;                       // 一格的邊長
const N = SIDE * SIDE;
const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const dec = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const x = i / 4096; return Math.round((x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255); });
const enc = (x) => ENC[(clamp(x) * 4096 + 0.5) | 0];
const lin = (hex) => [1, 3, 5].map((i) => dec(parseInt(hex.slice(i, i + 2), 16) / 255));

/* ------------------------------------------------------------------ 五種材質 */

// 一點的顏色（線性光）寫進 O。x y z 是朝向（z 朝著你）、l 是柔光、u v 是在身體範圍裡的位置（-1…1，左上是 -1,-1）
const O = new Float64Array(3);
const hi = (x, y, z) => clamp(x * -0.52 + y * 0.62 + z * 0.59);

const MATS = {
  /** 霧面：斜斜的漸層，邊緣一圈反光 */
  matte(x, y, z, l, u, v, A, B, C) {
    const fr = 1 - z, g = ss(-0.95, 0.95, v * 0.8 + u * 0.24), sh = ss(0.35, 1, 1 - l) * 0.75, lit = 0.42 + 0.7 * l;
    const rim = ss(0.45, 1, fr) * ss(-0.2, 0.9, x * 0.75 + y * 0.2) * 0.62, h = 0.1 * hi(x, y, z) ** 6;
    for (let i = 0; i < 3; i++) O[i] = mix(mix(mix(A[i], B[i], g), B[i] * B[i] * 1.1, sh) * lit, C[i] * 1.05, rim) + h;
  },
  /** 果凍：左上角一點亮光，光穿過去在右下角亮起來 */
  jelly(x, y, z, l, u, v, A, B, C) {
    const fr = 1 - z, h = hi(x, y, z), core = ss(1.45, 0.05, Math.hypot(u - 0.3, v - 0.52)), top = ss(-0.2, -1, v) * 0.4;
    const edge = ss(0.28, 0.92, fr) * 0.62, thru = clamp(x * 0.45 - y * 0.78) ** 2 * ss(0.98, 0.4, fr) * 0.55, lit = 0.8 + 0.24 * l;
    const spot = ss(0.915, 0.972, h) * 0.92, soft = 0.16 * h ** 9, rim = ss(0.74, 1, fr) * (0.3 + 0.45 * ss(-0.2, 0.8, y));
    for (let i = 0; i < 3; i++) {
      const s = Math.max(B[i], 0.02) ** 1.18;
      let c = mix(mix(s * 0.86, mix(A[i], 1, 0.1), core * 0.92), mix(A[i], B[i], 0.45), top);
      c = (mix(c, s * 0.7, edge) + mix(A[i], 1, 0.3) * thru) * lit;
      O[i] = mix(mix(c, 1, spot) + soft, mix(A[i], 1, 0.6), rim);
    }
  },
  /** 幻彩：顏色跟著角度變，像泡泡 */
  holo(x, y, z, l, u, v, A, B, C) {
    const fr = 1 - z, h = hi(x, y, z), g = ss(-0.95, 0.95, v * 0.8 + u * 0.24) * 0.85, t = (0.95 * fr ** 0.75 + 0.3 * y + 0.24 * x + 0.22 * v + 0.42) * 1.12;
    const k = 0.4 + 0.42 * ss(0.03, 0.85, fr), lit = 0.62 + 0.46 * l, spot = ss(0.915, 0.975, h) * 0.8, soft = 0.18 * h ** 9, rim = ss(0.8, 1, fr) * 0.45;
    for (let i = 0; i < 3; i++) {
      const film = dec(0.4 + 0.6 * (0.5 + 0.5 * Math.cos(6.2832 * (t + i * 0.333))));
      const c = mix(mix(mix(A[i], B[i], g), film, k), 1, 0.08) * lit;
      O[i] = mix(mix(c, 1, spot) + soft, mix(C[i], 1, 0.3), rim);
    }
  },
  /** 金屬：上面亮、中間一條暗、下面又亮 */
  metal(x, y, z, l, u, v, A, B, C) {
    const fr = 1 - z, h = hi(x, y, z), g = ss(-0.95, 0.95, v * 0.8 + u * 0.24) * 0.8, w = 2 * z * y + 0.16 + 0.22 * x * z + 0.05 * Math.sin(u * 3.1 + v * 1.7);
    let env = 0.58 + 0.42 * ss(0.1, 0.62, w) - 0.34 * ss(0.7, 1, w) - 0.5 * ss(0.06, -0.1, w) * ss(-0.42, -0.16, w) + 0.26 * ss(-0.3, -0.62, w) - 0.4 * ss(-0.72, -1, w);
    env = mix(Math.min(1.15, Math.max(0.05, env)), 1.18, ss(0.9, 0.965, h) * 0.9) * (0.62 + 0.42 * l);
    const b = [mix(A[0], B[0], g), mix(A[1], B[1], g), mix(A[2], B[2], g)], top = Math.max(b[0], b[1], b[2], 0.05), rim = ss(0.72, 1, fr) * 0.5;
    for (let i = 0; i < 3; i++) O[i] = mix(env * mix(0.93 + 0.035 * i, b[i] / top, 0.62), C[i] * 1.05, rim);
  },
  /** 流光：幾團顏色在裡面流 */
  aurora(x, y, z, l, u, v, A, B, C) {
    const wu = u + 0.22 * Math.sin(v * 2.6 + 0.6) + 0.18 * x, wv = v + 0.2 * Math.sin(u * 2.9 + 1.4) - 0.18 * y;
    const q = (bx, by, r, k) => k * Math.exp(-((wu - bx) ** 2 + (wv - by) ** 2) / (r * r * 0.42));
    const a = q(-0.55, -0.6, 0.95, 1), c = q(0.62, -0.35, 0.8, 1), d = q(-0.5, 0.55, 0.85, 0.95), b = q(0.45, 0.7, 0.95, 1.15), w = q(0.05, -0.05, 0.42, 0.55), sum = a + b + c + d + w + 1e-4;
    const lit = 0.7 + 0.38 * l, rim = ss(0.5, 1, 1 - z) * 0.55, soft = 0.14 * hi(x, y, z) ** 7;
    for (let i = 0; i < 3; i++) O[i] = mix(((A[i] * a + C[i] * c + mix(B[i], C[i], 0.35) * d + B[i] * b + mix(A[i], 1, 0.65) * w) / sum) * lit, mix(C[i], 1, 0.45), rim) + soft;
  },
};
export const MATERIALS = [{ id: "matte", name: "霧面" }, { id: "jelly", name: "果凍" }, { id: "holo", name: "幻彩" }, { id: "metal", name: "金屬" }, { id: "aurora", name: "流光" }];

/* ------------------------------------------------------------------ 上色 */

/**
 * shape＝{ nx, ny, light, alpha, deep, glass, glow }（各一格灰階，SIDE × SIDE）；colors＝[亮的那頭, 深的那頭, 第三色]。
 * 回傳 { data: RGBA, side }。step 2 就是一半大小（選角色那一整排用，快四倍）。
 */
export function paint(shape, mat, colors, step = 1) {
  const f = MATS[mat] || MATS.matte, f2 = mat === "aurora" ? MATS.matte : f, side = Math.floor(SIDE / step), out = new Uint8ClampedArray(side * side * 4);
  const [A, B, C] = colors.map(lin), D1 = A.map((a, i) => mix(a, B[i], 0.72) * 0.8), D2 = B.map((b) => b * mix(0.42, 0.62, b));
  const [x0, y0, x1, y1] = shape.box, sx = 2 / (x1 - x0), sy = 2 / (y1 - y0);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const px = i * step, py = j * step, p = py * SIDE + px, o = (j * side + i) * 4;
    const a = step === 1 ? shape.alpha[p] : (shape.alpha[p] + shape.alpha[p + 1] + shape.alpha[p + SIDE] + shape.alpha[p + SIDE + 1]) / 4;
    if (a < 2) continue;
    let x = shape.nx[p] / 127.5 - 1, y = shape.ny[p] / 127.5 - 1;
    const r2 = x * x + y * y, z = r2 < 1 ? Math.sqrt(1 - r2) : 0;
    if (r2 > 1) { const r = Math.sqrt(r2); x /= r; y /= r; }
    const l = Math.min(1.25, (shape.light[p] / 255) * 1.3 / 0.95), u = (px + 0.5 - x0) * sx - 1, v = (py + 0.5 - y0) * sy - 1;
    const deep = shape.deep[p] / 255, glass = shape.glass[p] / 255, glow = shape.glow[p] / 255, body = Math.max(0, 1 - deep - glass - glow);
    let R = 0, G = 0, K = 0;
    if (body > 0.004) { f(x, y, z, l, u, v, A, B, C); R += enc(O[0]) * body; G += enc(O[1]) * body; K += enc(O[2]) * body; }
    if (deep > 0.004) { f2(x, y, z, l, u, v, D1, D2, C); R += enc(O[0]) * deep; G += enc(O[1]) * deep; K += enc(O[2]) * deep; }
    if (glass > 0.004) {                                             // 深色玻璃：面罩、螢幕、鼻子
      const t = ss(-1, 1, v), h = hi(x, y, z), s = ss(0.9, 0.95, h) * 0.2 + h ** 8 * 0.05, e = ss(0.55, 1, 1 - z) * 0.28;
      R += enc(mix(0.03, 0.004, t) + s + C[0] * e) * glass; G += enc(mix(0.036, 0.005, t) + s + C[1] * e) * glass; K += enc(mix(0.075, 0.014, t) + s + C[2] * e) * glass;
    }
    if (glow > 0.004) { const k = 0.8 + 0.3 * l; R += enc(mix(C[0], 1, 0.35) * k) * glow; G += enc(mix(C[1], 1, 0.35) * k) * glow; K += enc(mix(C[2], 1, 0.35) * k) * glow; }
    out[o] = R; out[o + 1] = G; out[o + 2] = K; out[o + 3] = a;
  }
  return { data: out, side };
}

/** 眼睛那一帶有多亮（0–1）：太暗就用白眼睛，不然用深色的 */
export function toneAt({ data, side }, look) {
  const r = Math.max(2, Math.round(side * 0.04)), y = Math.round(look.ey * side);
  let sum = 0, n = 0;
  for (const e of look.ex) for (let j = -r; j < r; j++) for (let i = -r; i < r; i++) {
    const o = ((y + j) * side + Math.round(e * side) + i) * 4;
    if (data[o + 3] > 200) { sum += 0.2126 * dec(data[o] / 255) + 0.7152 * dec(data[o + 1] / 255) + 0.0722 * dec(data[o + 2] / 255); n++; }
  }
  return n ? sum / n : 1;
}

/* ------------------------------------------------------------------ 載入、排隊、記住畫好的 */

const shapes = new Map(), made = new Map();
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** 朝向抹平一點點（直的橫的各一次 1-2-1），壓縮留下的小格子才不會讓反光的邊變鋸齒 */
function soften(a) {
  const t = new Uint8Array(N);
  for (let i = 1; i < N - 1; i++) t[i] = (a[i - 1] + 2 * a[i] + a[i + 1] + 2) >> 2;
  for (let i = SIDE; i < N - SIDE; i++) a[i] = (t[i - SIDE] + 2 * t[i] + t[i + SIDE] + 2) >> 2;
}
/** 8 格的圖拆成一格一格。回傳的 box 是身體的範圍 [左, 上, 右, 下] */
export function unpack(px, wide = SIDE * 4) {
  const cell = (k) => { const out = new Uint8Array(N), x0 = (k % 4) * SIDE, y0 = (k >> 2) * SIDE; for (let j = 0; j < SIDE; j++) for (let i = 0, o = ((y0 + j) * wide + x0) * 4; i < SIDE; i++, o += 4) out[j * SIDE + i] = px[o]; return out; };
  const [nx, ny, light, alpha, deep, glass, glow] = [0, 1, 2, 3, 4, 5, 6].map(cell);
  soften(nx); soften(ny);
  // 灰階壓縮過不會剛好是 0：把「幾乎是 0」的當 0，邊邊才乾淨
  for (const m of [deep, glass, glow]) for (let i = 0; i < N; i++) if (m[i] < 10) m[i] = 0;
  let a = SIDE, b = SIDE, c = 0, d = 0;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) if (alpha[j * SIDE + i] > 12) { if (i < a) a = i; if (j < b) b = j; if (i > c) c = i; if (j > d) d = j; }
  return { nx, ny, light, alpha, deep, glass, glow, box: [a, b, c + 1, d + 1] };
}

async function loadShape(id) {
  const res = await fetch(new URL(`../../media/bots/${id}.webp`, import.meta.url));
  if (!res.ok) throw new Error(`找不到角色 ${id}`);
  const blob = await res.blob(), g = canvas(SIDE * 4, SIDE * 2).getContext("2d", { willReadFrequently: true });
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none" }).catch(() => createImageBitmap(blob));
  g.drawImage(bmp, 0, 0); bmp.close?.();
  return unpack(g.getImageData(0, 0, SIDE * 4, SIDE * 2).data);
}
const shapeOf = (id) => { if (!shapes.has(id)) shapes.set(id, loadShape(id).catch((e) => { shapes.delete(id); throw e; })); return shapes.get(id); };

const breath = () => new Promise((r) => (document.hidden ? setTimeout(r, 0) : requestAnimationFrame(() => r())));
const keyOf = (look, mat, colors, step) => `${look.id}/${mat}/${colors.join("")}/${step}`;

/** 已經畫好的直接給（同步），還沒有就是 null */
export const figureNow = (look, mat, colors, step = 1) => made.get(keyOf(look, mat, colors, step))?.done || null;

/**
 * 畫一個角色：{ url, eye: "ink"｜"white"｜"glow" }。一格畫面只畫一點點，現在看得到的（el 在畫面上）先畫，不會卡。
 * lazy：挑角色那一整排用的。還沒輪到就被換掉的（顏色又改了）直接跳過，這時回傳 null。
 */
export function figure(look, mat, colors, step = 1, { el, lazy = false } = {}) {
  const key = keyOf(look, mat, colors, step), old = made.get(key);
  if (old) { if (el) old.els.push(el); if (!lazy) old.lazy = false; return old.wait; }
  const job = { key, look, mat, colors, step, lazy, els: el ? [el] : [], done: null };
  job.wait = new Promise((ok, no) => { job.ok = ok; job.no = no; });
  made.set(key, job);
  shapeOf(look.id).catch(() => {});               // 形狀檔先抓（大家一起抓），輪到它的時候馬上可以畫
  queue.push(job);
  pump();
  trim();
  return job.wait;
}

const queue = [];
let busy = false;
const seen = (job) => !job.els.length || job.els.some((e) => e.isConnected);
async function pump() {
  if (busy) return;
  busy = true;
  await breath();                                 // 這一格先讓畫面長出來，才知道誰在畫面上
  let from = performance.now(), room = 9;
  while (queue.length) {
    const i = Math.max(0, queue.findIndex(seen)), job = queue.splice(i, 1)[0];
    if (job.lazy && !seen(job)) { made.delete(job.key); job.ok(null); continue; }
    try { job.ok((job.done = await draw(job))); } catch (e) { made.delete(job.key); job.no(e); }
    job.els = [];
    // 一格畫面只用一小段時間，其他留給動畫；手機比較慢（一格本來就很久）的時候多畫一點，才不會等半天
    if (performance.now() - from > room) { const t = performance.now(); await breath(); from = performance.now(); room = Math.min(60, Math.max(9, (from - t) * 0.6)); }
  }
  busy = false;
}
async function draw({ look, mat, colors, step }) {
  const pic = paint(await shapeOf(look.id), mat, colors, step), c = canvas(pic.side, pic.side);
  c.getContext("2d").putImageData(new ImageData(pic.data, pic.side, pic.side), 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("這台裝置畫不出角色");
  return { url: URL.createObjectURL(blob), eye: look.eye === "dark" ? (toneAt(pic, look) < 0.16 ? "white" : "ink") : look.eye };
}
/** 記太多就把最早的放掉（正在畫面上的 <img> 已經解好圖，不受影響） */
function trim() {
  for (const [k, j] of made) { if (made.size <= 320) break; if (!j.done) continue; made.delete(k); const { url } = j.done; setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
