// ZOARÉ app — 配色：從「一個封面色」配出整套要用的顏色
//
// 三個地方共用：客人版、老闆的調度台、賣家自己的商城。每個人都可以自己選顏色，也可以自己調，
// 所以顏色不能只靠人眼挑：這裡保證不管選哪一個，字都看得清楚（WCAG）——
//   每一塊顏色上的字 ≥ 4.5:1（亮的顏色配黑字，深的顏色配白字，程式自己決定）
// 顏色一律平塗：不做漸層、不發光。
//
// app 是一本型錄，有五頁顏色：封面（自己選的）＋四頁固定的（檸檬黃、天空藍、粉紅、第五頁）。
// 選的封面色跟其中一頁太像，那一頁就換成沒用到的那個顏色，五頁永遠分得出來（bookOf）。
// 調度台的顏色還帶意思：天空藍＝正在做、檸檬黃＝等你、第五頁＝卡住；旁邊一定有字，不會只靠顏色。
// 只算資料，不碰畫面（applyBook、applyInks 除外），所以可以直接測。
//
// 顏色用一個字串記：內建的寫代號（"jade"），自己調的寫 "c:色相:感覺"（"c:210:vivid"）。

export const INK = "#14110f";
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
 * 內建 17 色（加上「自己調」剛好三排）。seed＝封面的顏色，畫面上就是這個色碼，不會被調暗；
 * to＝賣家店面封面圖案的第二個顏色（沒寫就自動轉一點色相）。代號會存在每個人的設定裡，不要改。
 */
export const SWATCHES = [
  { id: "tomato", name: "番茄紅", seed: "#ef3f23", to: "#ff8a5c" },
  { id: "honey", name: "檸檬黃", seed: "#ffdc0a", to: "#ffb800" },
  { id: "sky", name: "天空藍", seed: "#6ec6f1", to: "#3fa6df" },
  { id: "sakura", name: "泡泡糖粉", seed: "#ff94be", to: "#ff6fa6" },
  { id: "jade", name: "草地綠", seed: "#27b35c", to: "#6fd08f" },
  { id: "peach", name: "橘子", seed: "#ff8a1f", to: "#ffb15c" },
  { id: "lime", name: "萊姆", seed: "#bfe21a", to: "#96c200" },
  { id: "mint", name: "薄荷", seed: "#6fdcbe", to: "#3fbf9d" },
  { id: "lavender", name: "薰衣草", seed: "#b9a2ff", to: "#9a7bf0" },
  { id: "caramel", name: "牛皮紙", seed: "#d9b98a", to: "#c39c62" },
  { id: "iris", name: "鈷藍", seed: "#2748f0", to: "#1233c4" },
  { id: "grape", name: "葡萄紫", seed: "#6a2bd9", to: "#4f1caa" },
  { id: "berry", name: "莓果紅", seed: "#d0114a", to: "#a00c38" },
  { id: "wine", name: "酒紅", seed: "#7a1030", to: "#5b0a23" },
  { id: "forest", name: "森林綠", seed: "#0e5a3a", to: "#0a4229" },
  { id: "ocean", name: "深海藍", seed: "#0b4f7d", to: "#083a5d" },
  { id: "ink", name: "墨黑", seed: "#14110f", to: "#4a4440" },
];
export const DEFAULT_COLOR = "tomato";

/** 自己調顏色的三種感覺：同一個色相，鮮豔／柔和／沉穩 */
export const FEELS = [
  { id: "vivid", name: "鮮豔", l: 0.7, c: 0.2 },
  { id: "soft", name: "柔和", l: 0.84, c: 0.1 },
  { id: "deep", name: "沉穩", l: 0.4, c: 0.13 },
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

const PAPER = "#ffffff";       // 淺色版的畫面底（跟 --surface-0 一樣）
const NIGHT = "#14110f";       // 深色版的畫面底

/** 主色塊：顏色照原樣，只決定上面的字用黑還是白。黑白都不夠清楚的（很少見的中間色）才調深一點，用白字 */
function solid(lch) {
  const hex = hexFrom(lch);
  if (contrast(hex, INK) >= 4.6) return { hex, ink: INK, lch };
  const x = walk(lch, -0.004, (h) => contrast(h, WHITE) >= 4.6);
  return { hex: hexFrom(x), ink: WHITE, lch: x };
}

function lightVars({ seed, to }) {
  const a = solid(seed), grey = seed.c < 0.03;
  // 第二個顏色跟主色用同一種字，所以也要對得上那個字
  const raw = to || { l: seed.l - 0.08, c: seed.c, h: (seed.h + (grey ? 0 : 14)) % 360 };
  const b = walk(raw, a.ink === WHITE ? -0.004 : 0.004, (hex) => contrast(hex, a.ink) >= 4.6);
  const softHex = hexFrom({ l: 0.952, c: Math.min(0.045, seed.c * 0.26), h: seed.h });
  const text = walk({ ...a.lch, c: Math.min(seed.c, 0.2) }, -0.004, (hex) => contrast(hex, softHex) >= 5.4 && contrast(hex, PAPER) >= 5.8);
  return {
    "--action": a.hex,
    "--action-2": hexFrom(b),
    "--action-press": hexFrom({ ...a.lch, l: a.lch.l - 0.06 }),
    "--action-ink": a.ink,
    "--action-text": hexFrom(text),
    "--action-soft": softHex,
  };
}

/** 深色底（賣家店面的「菜單」樣子）：同一個顏色調亮，字一律用黑的 */
function darkVars({ seed, to }) {
  const grey = seed.c < 0.03;
  const lift = (x, d, max) => ({ l: clamp(0.74 + (seed.l - 0.5) * 0.36, 0.68, 0.9) + d, c: grey ? 0.004 : clamp(x.c, 0.11, max), h: x.h });
  const a = walk(lift(seed, 0, 0.2), 0.004, (hex) => contrast(hex, INK) >= 6.2 && contrast(hex, NIGHT) >= 6.2);
  const b = walk(lift(to || seed, -0.09, 0.21), 0.004, (hex) => contrast(hex, INK) >= 4.9);
  const hexA = hexFrom(a);
  const text = walk({ ...a, l: 0.87, c: a.c * 0.62 }, 0.004, (hex) => contrast(hex, NIGHT) >= 11);
  return {
    "--action": hexA,
    "--action-2": hexFrom(b),
    "--action-press": hexFrom({ ...a, l: a.l - 0.06 }),
    "--action-ink": INK,
    "--action-text": hexFrom(text),
    "--action-soft": rgba(hexA, 0.14),
  };
}

const cache = new Map();
/** 某個顏色在某種底色（light／dark）下的整套變數：{ "--action": …, "--action-ink": … } */
export function paletteOf(id, mode = "light") {
  const key = `${isColor(id) ? id : DEFAULT_COLOR}/${mode}`;
  if (!cache.has(key)) { const c = key.split("/")[0]; cache.set(key, mode === "dark" ? darkVars(seedOf(c)) : lightVars(seedOf(c))); }
  return cache.get(key);
}
export const VAR_NAMES = ["--action", "--action-2", "--action-press", "--action-ink", "--action-text", "--action-soft"];

/* ------------------------------------------------------------------ 五頁的顏色（客人版、調度台） */

/** 印刷的五個顏色。黑字在上面：番茄 4.8、檸檬 13.9、天空 9.9、粉紅 9.2、草地 6.9 */
export const PRESS = { tomato: "#ef3f23", lemon: "#ffdc0a", sky: "#6ec6f1", pink: "#ff94be", grass: "#27b35c" };
const INK2 = "#3a3531";        // 次要字
/** 每個地方四頁固定的顏色，和封面撞色時要換成誰（照順序找第一個不撞的） */
const BOOKS = {
  shop: { lemon: ["lemon", "tomato", "grass"], sky: ["sky", "tomato", "grass"], pink: ["pink", "tomato", "sky"], alt: ["grass", "tomato", "ink"] },
  console: { lemon: ["lemon", "pink"], sky: ["sky", "grass"], pink: ["pink", "grass"], alt: ["tomato", "ink"] },
};
/** 兩個顏色看起來差多少（OKLab 距離）；小於 CLASH 的放在一起分不清楚 */
export function apart(a, b) {
  const p = lchOf(a), q = lchOf(b), r = (x) => (x.h * Math.PI) / 180;
  return Math.hypot(p.l - q.l, p.c * Math.cos(r(p)) - q.c * Math.cos(r(q)), p.c * Math.sin(r(p)) - q.c * Math.sin(r(q)));
}
export const CLASH = 0.13;

/**
 * 大塊的底色：同一個顏色調淡，看久了眼睛不累，上面一律黑字（對比 ≥ 11:1）。
 * 黃色本來就亮，調淡的時候要再亮一點，才不會變土色；黑、灰就是淺灰。
 */
export function softOf(hex) {
  const { c, h } = lchOf(hex), sun = Math.max(0, 1 - Math.abs(h - 100) / 45);
  return hexFrom({ l: 0.892 + 0.052 * sun, c: Math.min(c, 0.082 + 0.05 * sun), h });
}

/** 商城的紙（12/27）：跟首頁那三張一樣淡、一樣灰一點，整個商城才像同一疊紙。黃色要亮一點、濃一點才不會變土色 */
function sheetOf(hex) {
  const { c, h } = lchOf(hex), sun = Math.max(0, 1 - Math.abs(h - 100) / 45);
  return hexFrom({ l: 0.86 + 0.045 * sun, c: Math.min(c, 0.028 + 0.028 * sun), h });
}
const books = new Map();
/** 細線和淡底：黑字的頁用黑線、半透明的白；白字的頁反過來，淡底要很淡，白字才看得清楚 */
const thin = (role, ink) => ({ [`--${role}-line`]: ink === INK ? "rgba(20, 17, 15, .5)" : "rgba(255, 255, 255, .5)", [`--${role}-soft`]: ink === INK ? "rgba(255, 255, 255, .5)" : "rgba(255, 255, 255, .14)" });
/** 選了這個封面色之後，整本的五頁：{ "--cover": …, "--cover-ink": …, "--lemon": …, … } */
export function bookOf(id, place = "shop") {
  const color = isColor(id) ? id : DEFAULT_COLOR, key = `${place}/${color}`;
  if (books.has(key)) return books.get(key);
  const cover = solid(seedOf(color).seed), used = [cover.hex], out = {
    "--cover": cover.hex,
    "--cover-ink": cover.ink,
    "--cover-btn-ink": cover.ink === INK ? WHITE : INK,
    "--cover-pg": softOf(cover.hex),
    ...thin("cover", cover.ink),
  };
  const plan = BOOKS[place] || BOOKS.shop;
  const hexOfPage = (n) => (n === "ink" ? INK : PRESS[n]);
  for (const role of Object.keys(plan)) {
    const free = (n) => used.every((u) => apart(u, hexOfPage(n)) >= CLASH);
    const reserved = (n) => Object.keys(plan).some((r) => r !== role && plan[r][0] === n && apart(cover.hex, hexOfPage(n)) >= CLASH);      // 別頁本來就要用的不搶
    const name = plan[role].find((n) => free(n) && !reserved(n)) || plan[role].find(free) || plan[role][0];
    const hex = hexOfPage(name), ink = name === "ink" ? WHITE : INK;
    used.push(hex);
    out[`--${role}`] = hex;
    out[`--${role}-ink`] = ink;
    out[`--${role}-ink2`] = ink === WHITE ? WHITE : contrast(hex, INK2) >= 4.6 ? INK2 : INK;
    out[`--${role}-btn-ink`] = ink === INK ? WHITE : INK;
    out[`--${role}-pg`] = softOf(hex);
    Object.assign(out, thin(role, ink));
  }
  // 商城：封面＝IP批發那張紙、粉紅那頁＝女裝的、天空那頁＝代購的，會員和「我的」照自己的顏色調成一樣的紙。調度台不動
  if (place === "shop") {
    const s = sheetsOf(color);
    Object.assign(out, { "--cover-pg": s.jp.paper, "--pink-pg": s.women.paper, "--sky-pg": s.daigou.paper, "--lemon-pg": sheetOf(out["--lemon"]), "--alt-pg": sheetOf(out["--alt"]) });
  }
  books.set(key, out);
  return out;
}
/** 把整本的顏色套到一個元素上（整台裝置，或畫面裡的一塊） */
export function applyBook(el, id, place = "shop") {
  if (el) for (const [n, v] of Object.entries(bookOf(id, place))) el.style.setProperty(n, v);
}
/* ------------------------------------------------------------------ 首頁：三區各一張有顏色的紙 */

/** 三區的紙。paper 紙、ink 從紙上挖空看到的顏色（大字、數字、進度）、tint 很淡的底、text 紙上的字。IP批發那一張跟著客人選的顏色，這裡是番茄紅的 */
const SHEETS = {
  jp: { paper: "#e8cbc2", ink: "#c43c2b", tint: "#f9efeb", text: "#2b130e" },
  women: { paper: "#e5dbd0", ink: "#8b552f", tint: "#f6f0e9", text: "#2b1a0e" },
  daigou: { paper: "#c3cfd8", ink: "#255a83", tint: "#edf2f6", text: "#0f1d29" },
};
/** 客人選的顏色跟那一區太像，三區會分不出來，就換這幾張裡差最多的 */
const SPARE = {
  women: [{ paper: "#e6d0d6", ink: "#9b3f5f", tint: "#f8f0f2", text: "#2d1019" }, { paper: "#d9d0e0", ink: "#6d4a8c", tint: "#f4f0f7", text: "#22132e" }],
  daigou: [{ paper: "#c9d6cb", ink: "#2f6b47", tint: "#eef4ef", text: "#10261a" }],
};
/** 兩張紙一眼分不分得出來：挖空的顏色差得夠多，而且不是同一種色（一深一淺的藍也算同一種） */
const alike = (a, b) => { const p = lchOf(a.ink), q = lchOf(b.ink), turn = Math.abs(((p.h - q.h + 540) % 360) - 180); return apart(a.ink, b.ink) < 0.078 || (p.c > 0.03 && turn < 23); };
const PAGE = "#fffdfa";        // 首頁的白紙
const sheets = new Map();
/**
 * 首頁三區的紙：{ jp, women, daigou }，每一張 { paper, ink, tint, text }。
 * 挖空的大字、進度條在有顏色的紙上 ≥ 3:1，數字在白紙上 ≥ 4.5:1；紙上的小字 ≥ 9:1
 */
export function sheetsOf(id) {
  const key = isColor(id) ? id : DEFAULT_COLOR;
  if (sheets.has(key)) return sheets.get(key);
  const out = { ...SHEETS }, { l, c, h } = seedOf(key).seed, grey = c < 0.03;
  if (key !== DEFAULT_COLOR) {
    const sun = Math.max(0, 1 - Math.abs(h - 100) / 45), some = (x) => (grey ? 0.004 : x);      // 黃色本來就亮，要亮一點、濃一點才不會變土色
    const paper = hexFrom({ l: 0.864 + 0.04 * sun, c: some(clamp(c * 0.162, 0.022, 0.036) + 0.036 * sun), h });
    const ink = walk({ l: clamp(l, 0.3, 0.553), c: some(clamp(c * 0.81, 0.1, 0.175)), h }, -0.004, (x) => contrast(x, paper) >= 3.3 && contrast(x, PAGE) >= 4.8);
    out.jp = { paper, ink: hexFrom(ink), tint: hexFrom({ l: 0.959, c: some(0.012), h }), text: hexFrom({ l: 0.221, c: some(0.036), h }) };
    for (const [line, more] of Object.entries(SPARE)) if (alike(out.jp, out[line])) out[line] = [out[line], ...more].filter((x, i) => i || !alike(out.jp, x)).sort((a, b) => apart(b.ink, out.jp.ink) - apart(a.ink, out.jp.ink))[0];
  }
  sheets.set(key, out);
  return out;
}
/** 三區的紙寫成變數：{ "--z-jp-paper": …, "--z-jp-ink": …, … }。放在整台裝置上，客人一換顏色，開著的每一頁一起變 */
export const zoneVars = (id) => Object.fromEntries(Object.entries(sheetsOf(id)).flatMap(([line, s]) => Object.entries(s).map(([k, v]) => [`--z-${line}-${k}`, v])));
/** 整本五頁用到的變數名字（紙的顏色在上面才算得出來，所以放這裡） */
export const BOOK_VARS = Object.keys(bookOf(DEFAULT_COLOR));

/* ------------------------------------------------------------------ 賣家的店面：兩色印刷 */

/**
 * 店面像便宜又好看的兩色印刷：一種紙（他選的顏色）＋一種油墨（大字用），再加一張跳出來的貼紙。
 * 內建的顏色配哪一種油墨是一組一組挑的；自己調的顏色當場配（色相轉到對面，再調到看得清楚）。
 */
const SECOND = {
  tomato: "#ffffff", honey: "#cf230d", sky: "#9c1c10", sakura: "#00525b", jade: "#241058", peach: "#12236f", lime: "#7a0f55", mint: "#8e1038", lavender: "#5a0f3d", caramel: "#123a78",
  iris: "#ffdc0a", grape: "#ffdc0a", berry: "#ffd0e0", wine: "#ff9cc2", forest: "#ffb6d2", ocean: "#ffc46b", ink: "#ffdc0a",
};
/** 大字（24px 以上）要的對比；小字一律用黑或白 */
const BIG = 3.4;
const POPS = ["#ffe600", "#ff94be", "#6ec6f1", "#ffffff"];
/** 印在紙上的圖案：同一個顏色淡一點（配白字的紙、本來就很亮的紙，深一點）。店名、小字都會壓在上面，所以只調到還看得清楚為止 */
function tint({ lch, ink, hex }, second, grey) {
  const down = ink === WHITE || lch.l > 0.87;
  for (let d = 0.065; d > 0; d -= 0.005) {
    const x = hexFrom({ ...lch, l: clamp(lch.l + (down ? -d : d)), c: lch.c * (down || grey ? 1 : 1 - d * 3) });
    if (contrast(x, ink) >= 4.6 && contrast(x, second) >= 3.1) return x;
  }
  return hex;
}
const inks = new Map();
/**
 * { --c 紙、--c-ink 紙上的小字、--c2 紙上的大字、--c2-ink 大字顏色當底時上面的字、--c-w／--c2-w 這兩個顏色放在白紙上、
 *   --c-t 印在紙上的圖案、--c-pale 很淺的底、--c-board 黑板的底、--c-chalk 黑板上的粉筆色、--pop 貼紙 }
 */
export function inksOf(id) {
  const key = isColor(id) ? id : DEFAULT_COLOR;
  if (inks.has(key)) return inks.get(key);
  const { seed } = seedOf(key), paper = solid(seed), grey = seed.c < 0.03, dark = paper.ink === WHITE;
  const onWhite = (lch) => hexFrom(walk({ ...lch, c: Math.min(lch.c, 0.2) }, -0.004, (h) => contrast(h, WHITE) >= 4.8));
  let second = SECOND[key];
  if (!second) {
    const h = (seed.h + 180) % 360;
    second = hexFrom(dark ? walk({ l: 0.86, c: 0.13, h }, 0.004, (x) => contrast(x, paper.hex) >= 4.6) : walk({ l: 0.42, c: 0.15, h }, -0.004, (x) => contrast(x, paper.hex) >= 4.6));
    if (contrast(second, paper.hex) < BIG) second = paper.ink;
  }
  const s2 = lchOf(second), light2 = lum(second) > 0.4;
  const v = {
    "--c": paper.hex, "--c-ink": paper.ink, "--c2": second, "--c2-ink": contrast(second, INK) >= 4.6 ? INK : WHITE,
    "--c-w": onWhite(paper.lch), "--c2-w": light2 ? onWhite(paper.lch) : onWhite(s2),
    "--c-t": tint(paper, second, grey),
    "--c-pale": hexFrom({ l: 0.955, c: Math.min(0.04, seed.c * 0.24), h: seed.h }),
    "--c-board": hexFrom({ l: 0.265, c: grey ? 0.004 : 0.032, h: seed.h }),
    "--pop": POPS.find((x) => apart(x, paper.hex) >= 0.17) || POPS[3],
  };
  v["--c-chalk"] = hexFrom(walk({ l: 0.84, c: grey ? 0.004 : clamp(seed.c, 0.09, 0.15), h: seed.h }, 0.004, (x) => contrast(x, v["--c-board"]) >= 8));
  inks.set(key, v);
  return v;
}
export const INK_VARS = Object.keys(inksOf(DEFAULT_COLOR));
/** 把這家店的兩色套到一個元素上 */
export function applyInks(el, id) { if (el) for (const [n, v] of Object.entries(inksOf(id))) el.style.setProperty(n, v); }

/** 選顏色那排方塊的底 */
export const swatchOf = (id, mode = "light") => paletteOf(id, mode)["--action"];
/** 方塊上打勾用的顏色 */
export const inkOf = (id, mode = "light") => paletteOf(id, mode)["--action-ink"];

/** 自己調顏色那條滑桿的底：同一種感覺，一整圈的色相 */
export function hueTrack(feel = "vivid") {
  const f = FEELS.find((x) => x.id === feel) || FEELS[0];
  const n = 24, part = (i) => `${((i / n) * 100).toFixed(2)}%`;                // 一格一格的色條，不是漸層
  return `linear-gradient(90deg, ${Array.from({ length: n }, (_, i) => `${hexFrom({ l: f.l, c: f.c, h: ((i + 0.5) * 360) / n })} ${part(i)} ${part(i + 1)}`).join(", ")})`;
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
