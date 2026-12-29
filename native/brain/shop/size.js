// 尺寸規格：方格紙比大小要的數字、寬深高、規格表。畫的部分在 Swift（native/ios/Zoare/Parts/SizeBoard.swift）。
import { sizeOf, faceOf, sizeParts, sizeText, specRows } from "../../../app/js/data/size.js";
import { hasCut, noPhoto, shotRatio } from "../../../app/js/core/shot.js";
import { shot } from "./card.js";

const REFS = [["coin", "十元硬幣", "直徑 2.6 公分", 2.6, 2.6], ["card", "卡片", "信用卡大小 8.6 × 5.4", 8.56, 5.4], ["phone", "手機", "約 7 × 15 公分", 7.2, 14.8], ["a4", "A4 紙", "21 × 29.7 公分", 21, 29.7], ["body", "160 公分的人", "站著比", 46, 160]]
  .map(([id, name, note, w, h]) => ({ id, name, note, w, h }));
const refFor = (n) => (n <= 7 ? 0 : n <= 14 ? 1 : n <= 34 ? 2 : n <= 90 ? 3 : 4);
const trim = (n) => String(Math.round(n * 10) / 10);

/** 方格紙：商品照真的大小放上去。沒有尺寸（或只有適合腳長）回 null */
function board(item, size, pic, shop) {
  const cut = hasCut(item);
  const face = cut ? faceOf(size, shotRatio(item)) : (size.w || size.dia) && size.h ? { w: size.w || size.dia, h: size.h, show: "wh" } : faceOf(size, 1);
  if (!face) return null;
  const auto = refFor(Math.max(face.w, face.h)), from = Math.max(0, Math.min(auto - 1, REFS.length - 3));
  const real = (side) => (size.lo ? `${size.lo}–${size.hi}` : trim(side === "w" ? size.w || size.dia || face.w : size.h || face.h));
  return { shot: pic, w: face.w, h: face.h, wText: face.show.includes("w") ? `${real("w")} cm` : null, hText: face.show.includes("h") ? `${real("h")} cm` : null, exact: cut ? face.show === "wh" : true, boxed: !cut, bare: !cut && ((Boolean(item.own) && !item.hasPic) || (shop && noPhoto(item))), refs: REFS.slice(from, from + 3), at: REFS[auto].id };
}

/** 一整塊；沒有尺寸就是 null（那時候規格放在上面的表格裡）。VIP 自己的店給 shop: true 和店裡的那張照片 pic */
export function sizeBlock(item, { pic = shot(item), shop = false } = {}) {
  const size = sizeOf(item);
  if (!size) return null;
  const b = board(item, size, pic, shop);
  return { text: sizeText(size), board: b, nums: sizeParts(size).map(([k, v]) => ({ k: k || "約", v: String(v) })),
    rows: specRows(item).filter(([k]) => k !== "尺寸" || size.also || size.state).map(([k, v]) => ({ k, v })),
    foot: `${!b ? "" : b.boxed ? "虛線框是照尺寸畫的，照片只是放進去對照；" : b.exact ? "圖是照尺寸放的，" : "圖只有標數字的那一邊是照實放的，"}${size.fit ? "廠商只寫了這個範圍，沒寫量的是哪裡，" : ""}實際商品可能差一點。` };
}
export { specRows, sizeOf, sizeText };
