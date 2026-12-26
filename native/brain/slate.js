// 兩個 app 的小工具都要的：五頁的顏色、一張圖的代號。內容各自寫在 desk/glance.js、shop/glance.js。
import { bookOf } from "../../app/js/data/palette.js";
import { colorOf } from "../../app/js/data/prefs.js";

const PAGES = ["cover", "lemon", "sky", "pink", "alt"];
/** 五頁的顏色，小工具只要這幾個。where＝prefs 裡的哪一個 app */
export function colors(where) {
  const id = colorOf(where), v = bookOf(id, where);
  return { id, choices: [], v: Object.fromEntries(PAGES.flatMap((p) => ["-pg", "", "-ink"].map((x) => [`--${p}${x}`, v[`--${p}${x}`]]))) };
}
/** 一張圖的代號：內容一樣就是同一張，app 只要做一次、存成一個檔 */
export function mark(...x) {
  let n = 2166136261;
  for (const c of JSON.stringify(x)) n = Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0;
  return `f${n.toString(36)}`;
}
/** 存的時候：算到分就好，同一分鐘內存兩次是同一份 */
export const minute = (now = Date.now()) => Math.floor(now / 60e3) * 60e3;
