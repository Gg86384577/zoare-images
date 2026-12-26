// ZOARÉ app — 我的商城：沒有照片的商品，用一張畫出來的小卡代替（純函式，回傳圖片網址，直接放進 img 就能用）
// 顏色照商品名字挑，圖案照分類換；同一個商品每次畫出來都一樣。顏色都從 palette.js 來，這裡不寫色碼。

import { paletteOf, WHITE } from "../data/palette.js";

const TINTS = ["sakura", "peach", "honey", "mint", "sky", "lavender", "jade", "berry"];

// 小圖示：a 主色、b 輔色、w 白。座標以中心為 0，大小約 120 × 120
const GLYPH = {
  "吊飾・鑰匙圈": (a, b, w) => `<circle cy="-46" r="13" fill="none" stroke="${b}" stroke-width="7"/><path d="M0-33v14" stroke="${b}" stroke-width="7" stroke-linecap="round"/><path d="M0-18l14 28 31 5-22 22 5 31-28-15-28 15 5-31-22-22 31-5z" fill="${a}" stroke="${a}" stroke-width="12" stroke-linejoin="round"/>`,
  絨毛娃娃: (a, b, w) => `<circle cx="-36" cy="-34" r="20" fill="${a}"/><circle cx="36" cy="-34" r="20" fill="${a}"/><circle cx="-36" cy="-34" r="9" fill="${b}"/><circle cx="36" cy="-34" r="9" fill="${b}"/><circle cy="4" r="52" fill="${a}"/><ellipse cy="20" rx="25" ry="19" fill="${w}"/><circle cx="-20" cy="-4" r="5.5" fill="${w}"/><circle cx="20" cy="-4" r="5.5" fill="${w}"/><ellipse cy="13" rx="7.5" ry="5.5" fill="${b}"/><path d="M0 18v5m-7 4q7 6 14 0" fill="none" stroke="${b}" stroke-width="3.5" stroke-linecap="round"/>`,
  "包袋・收納": (a, b, w) => `<path d="M-24-18v-16a24 24 0 0 1 48 0v16" fill="none" stroke="${b}" stroke-width="9" stroke-linecap="round"/><path d="M-46-20h92l8 66a14 14 0 0 1-14 16h-80a14 14 0 0 1-14-16z" fill="${a}"/><path d="M0 40c-26-16-20-34-8-34 5 0 8 4 8 8 0-4 3-8 8-8 12 0 18 18-8 34z" fill="${w}"/>`,
  衣服: (a, b, w) => `<path d="M-22-52l-40 22 13 30 13-6v56a6 6 0 0 0 6 6h60a6 6 0 0 0 6-6v-56l13 6 13-30-40-22c-6 14-38 14-44 0z" fill="${a}" stroke="${a}" stroke-width="6" stroke-linejoin="round"/><path d="M-22-52c6 14 38 14 44 0" fill="none" stroke="${b}" stroke-width="7" stroke-linecap="round"/>`,
  飾品: (a, b, w) => `<path d="M-8 8l-22 48 20-7 8-20zM8 8l22 48-20-7-8-20z" fill="${b}"/><path d="M-6-6c-18-30-52-34-54-14-1 14-1 30 0 40 4 18 38 8 54-14zM6-6c18-30 52-34 54-14 1 14 1 30 0 40-4 18-38 8-54-14z" fill="${a}"/><rect x="-15" y="-18" width="30" height="32" rx="12" fill="${b}"/><path d="M-46-8q12 2 20 8M46-8q-12 2-20 8" fill="none" stroke="${w}" stroke-width="4.5" stroke-linecap="round"/>`,
  文具: (a, b, w) => `<rect x="-44" y="-50" width="76" height="100" rx="13" fill="${a}"/><path d="M-26-24h40M-26-4h40M-26 16h22" stroke="${w}" stroke-width="6" stroke-linecap="round"/><g transform="translate(34 14) rotate(28)"><path d="M-10-52h20v78l-10 20-10-20z" fill="${b}" stroke="${w}" stroke-width="5" stroke-linejoin="round"/><path d="M-10-34h20" stroke="${w}" stroke-width="5"/></g>`,
  生活雜貨: (a, b, w) => `<path d="M-16-62q-9 9 0 17t0 17M12-62q-9 9 0 17t0 17" fill="none" stroke="${b}" stroke-width="6" stroke-linecap="round"/><path d="M38-8h8a18 18 0 0 1 0 36h-10" fill="none" stroke="${b}" stroke-width="9"/><path d="M-46-18h88v46a28 28 0 0 1-28 28h-32a28 28 0 0 1-28-28z" fill="${a}"/>`,
  吃的: (a, b, w) => `<path d="M-40 6h80l-10 48a8 8 0 0 1-8 6h-44a8 8 0 0 1-8-6z" fill="${b}"/><path d="M-20 10l5 48M0 10v48M20 10l-5 48" stroke="${w}" stroke-width="4" stroke-linecap="round" opacity=".8"/><path d="M-46 10a17 17 0 0 1 2-33 21 21 0 0 1 24-22 25 25 0 0 1 42 0 21 21 0 0 1 22 22 17 17 0 0 1 2 33z" fill="${a}"/><circle cx="1" cy="-54" r="9" fill="${b}"/><path d="M-22-14l8-6M18-22l9 4M-4-4l9-3" stroke="${w}" stroke-width="5.5" stroke-linecap="round"/>`,
  其他: (a, b, w) => `<rect x="-46" y="-12" width="92" height="68" rx="11" fill="${a}"/><rect x="-54" y="-30" width="108" height="26" rx="9" fill="${a}"/><path d="M-54-6h108" stroke="${b}" stroke-width="3" opacity=".5"/><rect x="-9" y="-30" width="18" height="86" fill="${w}"/><path d="M0-30c-10-24-38-30-38-13 0 11 22 13 38 13zM0-30c10-24 38-30 38-13 0 11-22 13-38 13z" fill="none" stroke="${b}" stroke-width="8" stroke-linejoin="round"/>`,
};

/** 自己的商品可以選的分類：跟 ZOARÉ 批發商品用同一套名字，客人在店裡才不會看到兩個差不多的分類 */
export const OWN_CATS = Object.keys(GLYPH);

const hash = (s) => [...String(s || "")].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);

/** 畫一張商品小卡：tileOf({ id, name, cat }) → "data:image/svg+xml,…"。一片底色、一個圖案，跟真的商品照放在一起不會太花 */
export function tileOf({ id = "", name = "", cat = "" } = {}) {
  const p = paletteOf(TINTS[(hash(id + name) >>> 9) % TINTS.length], "light");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" fill="${p["--action-soft"]}"/>`
    + `<g transform="translate(200 200) scale(1.5)">${(GLYPH[cat] || GLYPH.其他)(p["--action"], p["--action-2"], WHITE)}</g></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
