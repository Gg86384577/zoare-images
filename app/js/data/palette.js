// ZOARÉ app — 配色：從「一個顏色」算出整套主色（按鈕、字、淡底、光暈、背景的流光）
//
// 三個地方共用：客人版、老闆的調度台、賣家自己的商城。每個人都可以自己選顏色，也可以自己調，
// 所以顏色不能只靠人眼挑：這裡保證不管選哪一個，字都看得清楚（WCAG）——
//   主色上的字 ≥ 4.5:1（亮的顏色配深色字，深的顏色配白字，程式自己決定）
//   主色當字用（連結、選到的字）≥ 4.5:1，壓在淡底和背景光暈上也一樣
//   主色當圖示、開關、進度條用，跟底色 ≥ 3:1
// 只算資料，不碰畫面（applyVars 除外），所以可以直接測。
//
// 顏色用一個字串記：內建的寫代號（"coral"），自己調的寫 "c:色相:感覺"（"c:210:vivid"）。

export const INK = "#12131c";
export const WHITE = "#ffffff";

/* ------------------------------------------------------------------ 顏色換算（sRGB ↔ OKLCH） */

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function rgbOf(hex) {
  const h = String(hex).replace("#", "");
  const f = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
}
const hexOf = (rgb) => "#" + rgb.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, "0")).join("");

export function lchOf(hex) {
  const [r, g, b] = rgbOf(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function linOf({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}
const inGamut = (rgb) => rgb.every((c) => c >= -0.0005 && c <= 1.0005);
/** OKLCH → 色碼。螢幕顯示不出來的（太鮮豔）就把彩度降到剛好顯示得出來，明度和色相不變 */
export function hexFrom({ l, c, h }) {
  const L = clamp(l);
  let lo = 0, hi = Math.max(0, c);
  if (!inGamut(linOf({ l: L, c: hi, h }))) {
    for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (inGamut(linOf({ l: L, c: mid, h }))) lo = mid; else hi = mid; }
    hi = lo;
  }
  return hexOf(linOf({ l: L, c: hi, h }).map((x) => toGam(clamp(x))));
}
const rgba = (hex, a) => `rgba(${rgbOf(hex).map((c) => Math.round(c * 255)).join(", ")}, ${a})`;

export function lum(hex) { const [r, g, b] = rgbOf(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
/** 兩個顏色的對比（WCAG） */
export function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

/** 把明度往 step 的方向一點一點調，直到 ok 成立（最多調到底） */
function walk(lch, step, ok) {
  let x = { ...lch };
  for (let i = 0; i < 200 && !ok(hexFrom(x)); i++) { x = { ...x, l: clamp(x.l + step) }; if (x.l <= 0 || x.l >= 1) break; }
  return x;
}

/* ------------------------------------------------------------------ 內建的顏色 */

/**
 * 內建 16 色。seed＝主色的樣子，to＝漸層另一端（沒寫就自動轉一點色相）。
 * 前四個是一開始手工調好的（數值跟 css/tokens.css 一樣），直接用原本的值。
 */
export const SWATCHES = [
  { id: "iris", name: "流光藍", seed: "#3d5afe", to: "#5b3df5" },
  { id: "sky", name: "天空藍", seed: "#0a7bd6", to: "#1668e3" },
  { id: "ocean", name: "深海藍", seed: "#0f5f8c", to: "#12466f" },
  { id: "mint", name: "薄荷", seed: "#19a591", to: "#33b3a6" },
  { id: "jade", name: "玉石綠", seed: "#087f65", to: "#0b6e8a" },
  { id: "forest", name: "森林綠", seed: "#33703a", to: "#4c6b22" },
  { id: "honey", name: "蜂蜜黃", seed: "#cf8e0c", to: "#dd7a1c" },
  { id: "caramel", name: "焦糖", seed: "#94592a", to: "#7d3f23" },
  { id: "peach", name: "蜜桃橘", seed: "#ee6c4d", to: "#f0607c" },
  { id: "tomato", name: "番茄紅", seed: "#cf3324", to: "#bb2145" },
  { id: "wine", name: "酒紅", seed: "#8a1f3f", to: "#6a1d56" },
  { id: "berry", name: "莓果粉", seed: "#d6336c", to: "#b5309a" },
  { id: "sakura", name: "櫻花粉", seed: "#ea6f9d", to: "#d876c4" },
  { id: "lavender", name: "薰衣草", seed: "#8b76e0", to: "#a86fd9" },
  { id: "grape", name: "葡萄紫", seed: "#7431c4", to: "#5a2fd0" },
  { id: "ink", name: "墨黑", seed: "#12131c", to: "#2b2e45" },
];
export const DEFAULT_COLOR = "iris";

/** 自己調顏色的三種感覺：同一個色相，鮮豔／柔和／沉穩 */
export const FEELS = [
  { id: "vivid", name: "鮮豔", l: 0.62, c: 0.21 },
  { id: "soft", name: "柔和", l: 0.68, c: 0.12 },
  { id: "deep", name: "沉穩", l: 0.42, c: 0.13 },
];
export const customColor = (hue, feel = "vivid") => `c:${((Math.round(Number(hue) || 0) % 360) + 360) % 360}:${FEELS.some((f) => f.id === feel) ? feel : "vivid"}`;
/** "c:210:vivid" → { hue, feel }；不是自己調的顏色回傳 null */
export function parseCustom(id) {
  const m = /^c:(\d{1,3}):([a-z]+)$/.exec(String(id || ""));
  return m && Number(m[1]) < 360 && FEELS.some((f) => f.id === m[2]) ? { hue: Number(m[1]), feel: m[2] } : null;
}
/** 認得的顏色代號（內建的或自己調的） */
export const isColor = (id) => SWATCHES.some((s) => s.id === id) || !!parseCustom(id);
const HUES = [[10, "粉紅"], [35, "紅"], [62, "橘"], [85, "金"], [108, "黃"], [135, "草綠"], [165, "綠"], [215, "青"], [245, "天藍"], [280, "藍"], [312, "紫"], [345, "粉紫"], [361, "粉紅"]];
/** 顏色的名字（畫面上、旁白用） */
export function colorName(id) {
  const s = SWATCHES.find((x) => x.id === id);
  if (s) return s.name;
  const c = parseCustom(id);
  return c ? `自己調的${HUES.find(([to]) => c.hue < to)[1]}色` : SWATCHES[0].name;
}
function seedOf(id) {
  const s = SWATCHES.find((x) => x.id === id);
  if (s) return { seed: lchOf(s.seed), to: s.to ? lchOf(s.to) : null };
  const c = parseCustom(id);
  if (c) { const f = FEELS.find((x) => x.id === c.feel); return { seed: lchOf(hexFrom({ l: f.l, c: f.c, h: c.hue })), to: null }; }
  return seedOf(DEFAULT_COLOR);
}

/* ------------------------------------------------------------------ 整套主色 */

const PAPER = "#f5f6fb";       // 淺色版的畫面底（跟 --surface-0 一樣）
const NIGHT = "#07080f";       // 深色版的畫面底

/**
 * 淺色版：主色跟白底要 ≥ 3:1（圖示、開關看得到），上面的字要 ≥ 4.5:1。
 * 夠深（白字 ≥ 4.5）用白字；亮的用深色字。剛好卡在中間（白字、深字都不夠）的就再深一點，用白字。
 */
function solidLight(lch) {
  let x = walk(lch, -0.004, (hex) => contrast(hex, WHITE) >= 3.1);
  const w = contrast(hexFrom(x), WHITE);
  if (w < 4.55 && contrast(hexFrom(x), INK) < 4.6) x = walk(x, -0.004, (hex) => contrast(hex, WHITE) >= 4.55);
  return { lch: x, hex: hexFrom(x), dark: contrast(hexFrom(x), WHITE) >= 4.55 };
}

function lightVars({ seed, to }) {
  const a = solidLight(seed);
  const ink = a.dark ? WHITE : INK;
  // 漸層另一端：跟主色用同一種字，所以也要對得上那個字
  const raw = to || { l: seed.l - 0.02, c: seed.c, h: (seed.h + (seed.c < 0.03 ? 0 : 26)) % 360 };
  const b = walk(raw, a.dark ? -0.004 : 0.004, (hex) => contrast(hex, ink) >= 4.6);
  const soft = { l: 0.952, c: Math.min(0.045, seed.c * 0.26), h: seed.h };
  const softHex = hexFrom(soft);
  // 主色當字用：壓在淡底、卡片、背景光暈上都要看得清楚
  const grey = seed.c < 0.03;
  const tint = (dh, l, c) => hexFrom({ l, c: grey ? 0.018 : c, h: (seed.h + dh + 360) % 360 });
  const halo = tint(0, 0.885, 0.07);
  const text = walk({ ...a.lch, c: Math.min(seed.c, 0.2) }, -0.004, (hex) => contrast(hex, softHex) >= 5.4 && contrast(hex, PAPER) >= 5.8 && contrast(hex, halo) >= 4.6);
  return {
    "--action": a.hex,
    "--action-2": hexFrom(b),
    "--action-press": hexFrom({ ...a.lch, l: a.lch.l - 0.07 }),
    "--action-ink": ink,
    "--action-text": hexFrom(text),
    "--action-soft": softHex,
    "--action-glow": rgba(a.hex, 0.3),
    "--aurora-1": halo,
    "--aurora-2": tint(48, 0.9, 0.06),
    "--aurora-3": tint(-120, 0.92, 0.055),
    "--aurora-4": tint(150, 0.93, 0.05),
  };
}

/** 深色版（調度台）：同一個顏色調亮，字一律用深色 */
function darkVars({ seed, to }) {
  const grey = seed.c < 0.03;
  // 深色底上不用調到很淡：夠亮、夠鮮豔就好，深的顏色也比亮的顏色深一點，每一個才分得出來
  const lift = (x, d, max) => ({ l: clamp(0.72 + (seed.l - 0.5) * 0.36, 0.67, 0.84) + d, c: grey ? 0.012 : clamp(x.c, 0.11, max), h: x.h });
  const a = walk(lift(seed, 0, 0.2), 0.004, (hex) => contrast(hex, INK) >= 6.2 && contrast(hex, NIGHT) >= 6.2);
  const other = to || { l: seed.l, c: seed.c, h: (seed.h + (grey ? 0 : 40)) % 360 };
  // 漸層另一端離主色遠一點，深色底上才看得出是漸層
  const far = grey ? other : { ...other, h: (seed.h + clampAngle(other.h - seed.h) * 1.6 + 360) % 360 };
  const b = walk(lift(far, -0.07, 0.21), 0.004, (hex) => contrast(hex, INK) >= 4.9);
  const hexA = hexFrom(a), hexB = hexFrom(b);
  const text = walk({ ...a, l: 0.87, c: a.c * 0.62 }, 0.004, (hex) => contrast(hex, NIGHT) >= 11);
  const glow = (dh, l, c, o) => rgba(hexFrom({ l, c: grey ? 0.02 : c, h: (seed.h + dh + 360) % 360 }), o);
  return {
    "--action": hexA,
    "--action-2": hexB,
    "--action-press": hexFrom({ ...a, l: a.l - 0.06 }),
    "--action-ink": INK,
    "--action-text": hexFrom(text),
    "--action-soft": rgba(hexA, 0.14),
    "--action-glow": rgba(hexA, 0.4),
    "--aurora-1": glow(12, 0.52, 0.2, 0.46),
    "--aurora-2": glow(-28, 0.72, 0.14, 0.26),
    "--aurora-3": glow(70, 0.62, 0.22, 0.2),
    "--aurora-4": glow(0, 0.86, 0.12, 0.12),
  };
}
const clampAngle = (d) => { const x = ((d + 540) % 360) - 180; return Math.abs(x) < 20 ? (x < 0 ? -20 : 20) : clamp(x, -50, 50); };

// 一開始手工調好的三套（淺色版）：值跟以前一模一樣
const HAND = {
  berry: { "--action": "#d6336c", "--action-2": "#b5309a", "--action-press": "#b02458", "--action-ink": WHITE, "--action-text": "#b02458", "--action-soft": "#ffe8f0", "--action-glow": "rgba(214, 51, 108, .3)", "--aurora-1": "#ffc7da", "--aurora-2": "#e2d1ff", "--aurora-3": "#ffd9c2", "--aurora-4": "#cfe6ff" },
  jade: { "--action": "#087f65", "--action-2": "#0b6e8a", "--action-press": "#06664f", "--action-ink": WHITE, "--action-text": "#06664f", "--action-soft": "#ddf5ee", "--action-glow": "rgba(8, 127, 101, .3)", "--aurora-1": "#bdefdd", "--aurora-2": "#c4e6ff", "--aurora-3": "#f1f0bf", "--aurora-4": "#e3d6ff" },
  ink: { "--action": "#12131c", "--action-2": "#2b2e45", "--action-press": "#000000", "--action-ink": WHITE, "--action-text": "#12131c", "--action-soft": "#e9eaf2", "--action-glow": "rgba(18, 19, 28, .26)", "--aurora-1": "#d6dbea", "--aurora-2": "#e8dff2", "--aurora-3": "#d6ebee", "--aurora-4": "#f1ead9" },
  iris: { "--action": "#3d5afe", "--action-2": "#5b3df5", "--action-press": "#2e45d8", "--action-ink": WHITE, "--action-text": "#2e45d8", "--action-soft": "#e8ecff", "--action-glow": "rgba(61, 90, 254, .32)", "--aurora-1": "#c3ceff", "--aurora-2": "#ebcfff", "--aurora-3": "#bff0e5", "--aurora-4": "#ffe3c4" },
};

const cache = new Map();
/** 某個顏色在某種底色（light／dark）下的整套變數：{ "--action": …, "--action-ink": … } */
export function paletteOf(id, mode = "light") {
  const key = `${isColor(id) ? id : DEFAULT_COLOR}/${mode}`;
  if (!cache.has(key)) { const c = key.split("/")[0]; cache.set(key, mode === "dark" ? darkVars(seedOf(c)) : HAND[c] || lightVars(seedOf(c))); }
  return cache.get(key);
}
export const VAR_NAMES = Object.keys(HAND.iris);
/** 選顏色那排小圓點的底：主色到漸層另一端 */
export const swatchOf = (id, mode = "light") => { const v = paletteOf(id, mode); return `linear-gradient(135deg, ${v["--action"]}, ${v["--action-2"]})`; };
/** 小圓點上打勾用的顏色 */
export const inkOf = (id, mode = "light") => paletteOf(id, mode)["--action-ink"];

/** 自己調顏色那條滑桿的底：同一種感覺，一整圈的色相 */
export function hueTrack(feel = "vivid") {
  const f = FEELS.find((x) => x.id === feel) || FEELS[0];
  return `linear-gradient(90deg, ${Array.from({ length: 13 }, (_, i) => hexFrom({ l: f.l, c: f.c, h: (i * 30) % 360 })).join(", ")})`;
}
/** 整套變數寫成 style 屬性用的字（預覽別人的商城、卡片上的小樣子用） */
export const styleOf = (id, mode = "light") => Object.entries(paletteOf(id, mode)).map(([n, v]) => `${n}:${v}`).join(";");

/** 把整套變數套到一個元素上（整台裝置、或只有某一家商城那一塊）；id 給空的就拿掉，回到 css 裡的預設 */
export function applyVars(el, id, mode = "light") {
  if (!el) return;
  if (!id) { for (const n of VAR_NAMES) el.style.removeProperty(n); return; }
  for (const [n, v] of Object.entries(paletteOf(id, mode))) el.style.setProperty(n, v);
}

/* ------------------------------------------------------------------ bot 的顏色 */

/**
 * bot 的顏色。a、b 是介面用的（小圓點、進度條），兩種底色上都看得到，上面的字一律深色 ≥ 4.5:1；
 * fig 是角色身上用的三個顏色：[亮的那頭, 深的那頭, 第三色（邊緣反光、流光）]，一色一色調過。
 */
export const BOT_COLORS = [
  ["ice", "冰藍", 215, "#b5f0ff", "#1e9bff", "#cdd6ff"], ["sea", "海水藍", 240, "#9be7ff", "#2f6bff", "#d9c2ff"], ["blue", "寶藍", 262, "#a9c4ff", "#2b3cff", "#b5f0ff"],
  ["violet", "紫羅蘭", 290, "#d9c4ff", "#6a3dff", "#8fe9ff"], ["grape", "葡萄", 312, "#ecc4ff", "#8a24e6", "#ffc6ee"], ["orchid", "蘭花", 332, "#ffd0f6", "#c934d8", "#b9d4ff"],
  ["pink", "粉紅", 355, "#ffc4e4", "#ff3d9a", "#ffe0b0"], ["rose", "玫瑰", 12, "#ffb8c8", "#f5224f", "#ffd9a8"], ["coral", "珊瑚", 30, "#ffc9b0", "#ff4f3a", "#ffe39a"],
  ["orange", "橘子", 52, "#ffd79a", "#ff6a13", "#ffb3d1"], ["amber", "琥珀", 72, "#ffe9a0", "#ff9500", "#ffc2a6"], ["lemon", "檸檬", 98, "#fff6a8", "#f5bf00", "#c7f7a0"],
  ["lime", "萊姆", 122, "#e3ff8f", "#7ac70c", "#fff3a6"], ["leaf", "葉綠", 145, "#c3f78f", "#2fae3a", "#e9ffa0"], ["mint", "薄荷", 168, "#b6ffcf", "#0fb57e", "#bdf3ff"], ["teal", "湖水綠", 190, "#a5f3ea", "#0c93a8", "#cfe0ff"],
].map(([id, name, h, ...fig]) => ({ id, name, ...pairOf(h), fig })).concat([
  { id: "silver", name: "銀白", a: "#eef1f8", b: "#b3bbcf", fig: ["#ffffff", "#b9c2e0", "#cfe4ff"] },
  { id: "slate", name: "石墨", a: "#a7b0c6", b: "#7f8aa6", fig: ["#8d98c6", "#232a52", "#9fb4ff"] },
]);
/** 介面用的一對：黃、綠本來就亮，留亮一點才不會變土色 */
function pairOf(h, c = 1) {
  const bright = h > 85 && h < 135 ? 0.86 : 0.8;
  return { a: hexFrom({ l: bright + 0.05, c: 0.13 * c, h }), b: hexFrom({ l: bright - 0.09, c: 0.16 * c, h: (h + 14) % 360 }) };
}
/** 自己調的三種感覺，角色身上的亮、深 */
const FIG_FEEL = { vivid: [0.91, 0.1, 0.62, 0.23], soft: [0.95, 0.05, 0.78, 0.11], deep: [0.72, 0.12, 0.36, 0.15] };
/** 從任何一個色碼配出角色身上的三個顏色（調度員跟著調度台的主色時用） */
export function figOf(hex) {
  const { c, h } = lchOf(hex), k = c < 0.03 ? 0.1 : 1, at = (l, x, d) => hexFrom({ l, c: x * k, h: (h + d + 360) % 360 });
  return [at(0.91, 0.1, -16), at(0.62, 0.22, 12), at(0.88, 0.1, 80)];
}
const ownColors = new Map();
export const isBotColor = (id) => BOT_COLORS.some((c) => c.id === id) || !!parseCustom(id);
/** 顏色代號 → { id, name, a, b, fig }。自己調的（"c:210:vivid"）當場算；不認得的回第一個 */
export function botColor(id) {
  const own = parseCustom(id);
  if (!own) return BOT_COLORS.find((c) => c.id === id) || BOT_COLORS[0];
  if (!ownColors.has(id)) {
    const [l1, c1, l2, c2] = FIG_FEEL[own.feel], h = own.hue, up = h > 85 && h < 135 ? 0.08 : 0;
    const at = (l, c, d) => hexFrom({ l, c, h: (h + d + 360) % 360 });
    ownColors.set(id, { id, name: colorName(id), ...pairOf(h, own.feel === "vivid" ? 1 : 0.65), fig: [at(l1, c1, -16), at(l2 + up, c2, 10), at(0.88, 0.09, 75)] });
  }
  return ownColors.get(id);
}
