// ZOARÉ app — 折角收藏：把喜歡的那一頁折起來，之後在「我的」找得到。只存在這台裝置。
import { createStore } from "../core/store.js";
import { getItem } from "./catalog.js";

export const favs = createStore("favs", { ids: [] }, { version: 1, mine: true, clean: (s) => ({ ids: Array.isArray(s?.ids) ? [...new Set(s.ids.filter((x) => typeof x === "string"))].slice(0, 300) : [] }) });
export const isFav = (id) => favs.get().ids.includes(id);
/** 折起來／放平；回傳現在有沒有收藏 */
export function toggleFav(id) {
  const on = !isFav(id);
  favs.set((s) => ({ ids: on ? [id, ...s.ids] : s.ids.filter((x) => x !== id) }));
  return on;
}
/** 收藏的商品，最近折的排前面；下架的不列 */
export const favItems = () => favs.get().ids.map(getItem).filter(Boolean);
