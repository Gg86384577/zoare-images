// ZOARÉ app — 外觀偏好：客人版和調度台各自的顏色。存在這台裝置上。
// 顏色怎麼算在 palette.js；這裡只記「選了哪一個」，並把它套到畫面上。
import { createStore } from "../core/store.js";
import { applyVars, isColor, DEFAULT_COLOR, SWATCHES, swatchOf, inkOf, colorName } from "./palette.js";

/** 調度台原本的樣子（青色到紫色的極光），定義在 css/tokens.css，不用另外算 */
export const AURORA = { id: "", name: "極光", bg: "linear-gradient(135deg, #6ee7f9, #a78bfa)", ink: "#12131c" };

export const prefs = createStore("prefs", { accent: DEFAULT_COLOR, console: AURORA.id }, {
  version: 1,
  clean: (s) => ({ ...s, accent: isColor(s.accent) ? s.accent : DEFAULT_COLOR, console: isColor(s.console) ? s.console : AURORA.id }),
});

// 每個地方的顏色記在哪一欄、底是淺的還是深的、預設是哪一個（預設就用 css 裡寫好的，不用再蓋）
const PLACE = { shop: { key: "accent", mode: "light", base: DEFAULT_COLOR }, console: { key: "console", mode: "dark", base: AURORA.id } };

export const colorOf = (place) => prefs.get()[PLACE[place].key];
export const modeOf = (place) => PLACE[place].mode;
export const colorLabel = (place) => colorOf(place) ? colorName(colorOf(place)) : AURORA.name;
/** 選顏色那排的格子：[{ id, name, bg, ink }] */
export const choicesOf = (place) => [...(place === "console" ? [AURORA] : []), ...SWATCHES.map((s) => ({ id: s.id, name: s.name, bg: swatchOf(s.id, modeOf(place)), ink: inkOf(s.id, modeOf(place)) }))];

/** 把某個地方的顏色套到元素上（跟預設一樣就拿掉，回到 css 的值） */
export function paintPlace(el, place) {
  const p = PLACE[place], id = colorOf(place);
  applyVars(el, id === p.base ? "" : id, p.mode);
}
/** 把現在打開的 app 的顏色套到整台裝置上 */
export function applyPrefs() {
  const d = typeof document === "undefined" ? null : document.getElementById("device");
  if (d) paintPlace(d, d.classList.contains("theme-dark") ? "console" : "shop");
}

export function setColor(place, id) {
  const p = PLACE[place];
  if (!p || !(isColor(id) || id === p.base)) return;
  prefs.set({ [p.key]: id });
  applyPrefs();
}
/** 客人版的主色（量測工具也用這個換顏色） */
export const setAccent = (id) => setColor("shop", id);
