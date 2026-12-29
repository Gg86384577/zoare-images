// 女裝：顏色、尺寸怎麼選。只算、不碰畫面（shop/wproduct.js 用）。
//   好幾個顏色、好幾個尺寸 → 一張表，一格是一種，按一下加 1 件（ChatGPT 12/27：小老闆要一次下「米色 S 一件、米色 M 兩件、黑色 L 一件」）
//   只有一種尺寸 → 一個顏色一列；只有一個顏色 → 一個尺寸一列；都只有一種 → 就一列。直接調件數
import { clothHex } from "./cloth.js";

export const sizeName = (s) => (s === "F" ? "F（單一尺寸）" : s);
export const colorsOf = (item) => (item.colors?.length ? item.colors : ["單一顏色"]);
export const sizesOf = (item) => (item.sizes?.length ? item.sizes : ["F"]);
/** 購物車裡寫的那一種：「黑・M」 */
export const comboKey = (color, size) => `${color}・${size}`;

const TITLE = { table: "選顏色和尺寸", color: "選顏色", size: "選尺寸", one: "要幾件" };
const FIRST = { table: "先選顏色和尺寸", color: "先選顏色", size: "先選尺寸", one: "先選要幾件" };
const MIX = { table: "，可以混顏色、混尺寸", color: "，可以混顏色", size: "，可以混尺寸", one: "" };

/**
 * 這一件怎麼選：kind（table｜color｜size｜one）、title 標題、first 還沒選的時候按鈕上的字、mix 起批那句話後面接的
 * rows＝一列一列 [{ name, dot, note, key }]（表的話 cells＝每個尺寸一格 [{ size, key }]），cols＝表上面那一排尺寸
 */
export function pickPlan(item) {
  const colors = colorsOf(item), sizes = sizesOf(item), kind = colors.length > 1 ? (sizes.length > 1 ? "table" : "color") : sizes.length > 1 ? "size" : "one";
  const only = sizes[0] === "F" ? "單一尺寸" : sizes[0];
  const rows = kind === "table" ? colors.map((c) => ({ name: c, dot: clothHex(c), cells: sizes.map((s) => ({ size: s, key: comboKey(c, s) })) }))
    : kind === "size" ? sizes.map((s) => ({ name: s, dot: "", note: "", key: comboKey(colors[0], s) }))
      : colors.map((c) => ({ name: c, dot: clothHex(c), note: only, key: comboKey(c, sizes[0]) }));
  return { kind, title: TITLE[kind], first: FIRST[kind], mix: MIX[kind], cols: kind === "table" ? sizes : [], rows };
}
