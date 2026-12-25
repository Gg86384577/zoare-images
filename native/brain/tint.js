// 自己調顏色：一條色相、三種感覺。兩個 app 選顏色都用這一份（網頁版在 app/js/core/colorpick.js）
import { FEELS, colorName, hueTrack, inkOf, swatchOf } from "../../app/js/data/palette.js";

/** 三種感覺，各一條一格一格的顏色 */
const feels = FEELS.map((f) => ({ id: f.id, name: f.name, track: hueTrack(f.id).match(/#[0-9a-f]{6}/gi) || [] }));
/** 自己調的這個顏色叫什麼、色票和上面的打勾是什麼顏色 */
export const tint = ({ id = "", mode = "light" } = {}) => ({ name: colorName(id), bg: swatchOf(id, mode), ink: inkOf(id, mode), feels });
