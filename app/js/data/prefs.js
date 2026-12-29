// ZOARÉ app — 外觀偏好：客人版和調度台各自的封面色。存在這台裝置上。
// 顏色怎麼配在 palette.js；這裡只記「選了哪一個」，並把它套到畫面上。
import { createStore } from "../core/store.js";
import { applyBook, isColor, SWATCHES, swatchOf, inkOf, colorName, zoneVars } from "./palette.js";

// 每個地方的顏色記在哪一欄、一開始是什麼顏色
const PLACE = { shop: ["accent", "tomato"], console: ["console", "jade"] };
/** 沒選過的時候是什麼顏色 */
export const FIRST = { shop: PLACE.shop[1], console: PLACE.console[1] };
const known = (id, first) => (isColor(id) ? id : first);
export const prefs = createStore("prefs", { accent: PLACE.shop[1], console: PLACE.console[1] }, {
  version: 3,
  clean: (s) => ({ ...s, accent: known(s.accent, PLACE.shop[1]), console: known(s.console, PLACE.console[1]) }),
});

export const colorOf = (place) => prefs.get()[(PLACE[place] || PLACE.shop)[0]];
export const colorLabel = (place) => colorName(colorOf(place));
/** 選顏色那排的格子：[{ id, name, bg, ink }] */
export const choicesOf = () => SWATCHES.map((s) => ({ id: s.id, name: s.name, bg: swatchOf(s.id), ink: inkOf(s.id) }));

/** 把這個 app 的顏色套到整台裝置上（是哪個 app，看入口網頁上寫的 data-app） */
export function applyPrefs() {
  const d = typeof document === "undefined" ? null : document.getElementById("device");
  if (!d) return;
  applyBook(d, colorOf(d.dataset.app), d.dataset.app);
  if (d.dataset.app === "shop") for (const [n, v] of Object.entries(zoneVars(colorOf("shop")))) d.style.setProperty(n, v);      // 三區各一張紙
}

export function setColor(place, id) {
  if (!PLACE[place] || !isColor(id)) return;
  prefs.set({ [PLACE[place][0]]: id });
  applyPrefs();
}
/** 客人版的封面色（量測工具也用這個換顏色） */
export const setAccent = (id) => setColor("shop", id);
