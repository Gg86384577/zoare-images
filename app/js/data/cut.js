// 商品有沒有去背照（商品直接剪下來，沒有背景）。有兩種：
//   跟著 app 一起出的   cuts.js 裡列著，檔在 media/cut/<代號>.webp
//   自動做的           商品自己帶著 cut（live/goods.js 照 media/week/list.json 放上去的；怎麼做的見 tools/week）
// 兩種都沒有，畫面就放原本的照片。
import { CUTS } from "./cuts.js";

/** [寬, 高, 放在哪一頁的顏色最清楚]；沒有去背照是 null */
export const cutOf = (item) => CUTS[item?.id] || item?.cut || null;
/** 圖檔在哪裡；沒有去背照是空的 */
export const cutSrc = (item) => (CUTS[item?.id] ? `media/cut/${item.id}.webp` : item?.cut?.[3] || "");

/** 放大當封面的主角好不好看：自動做的，做的時候就量好了；跟著 app 出的都是看過的，夠大就行。沒有去背照也算可以（放原本的照片），沒過的除外 */
export function canLead(item) {
  const c = CUTS[item.id];
  return c ? Math.max(c[0], c[1]) >= 380 : item.cut ? item.cut[4] : !item.uncut;
}

/** 店裡自己轉的照片（/shop/i/…、/daigou/img/…），有的前面寫了網站、有的沒有：都是同一張 */
const OURS = /^https?:\/\/[^/]+(?=\/(?:shop\/i|daigou\/img)\/)/;

/** 照片的記號：自動做的那一張是照哪一張照片剪的。店裡換了照片，舊的那張就不用了 */
export function photoKey(url) {
  const src = url.replace(OURS, "");
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) h = Math.imul(h ^ src.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/**
 * 把自動做的去背照放到商品上。week＝{ cuts: { 代號: [寬, 高, 照片的記號, 能不能當封面] }, no: { 代號: [為什麼不行, 照片的記號] } }，
 * base＝網站在哪裡（網頁是空的）。做過、但是不適合的記 uncut（照片上有字、缺一塊…）：封面不要挑到它
 */
export function putCuts(items, week, base = "") {
  const { cuts, no } = week || {}, has = (x) => !!x && typeof x === "object";
  if (!has(cuts)) return items;
  const same = (it, key) => key === photoKey(base && it.img.startsWith(base) ? it.img.slice(base.length) : it.img);
  for (const it of items) {
    const c = cuts[it.id], n = has(no) ? no[it.id] : null;
    if (!it.img) continue;
    if (Array.isArray(c) && c[0] > 0 && c[1] > 0 && same(it, c[2])) it.cut = [c[0], c[1], "", `${base}/media/week/${it.id}.webp`, c[3] === 1];
    else if (Array.isArray(n) && same(it, n[1])) it.uncut = true;
  }
  return items;
}
