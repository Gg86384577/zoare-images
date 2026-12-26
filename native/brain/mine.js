// 只放在記憶體裡的東西（貼到一半的客人名單、剛做完的結果…）。
// 手機 app 換人登入的時候程式沒有重新開，這些會留著：所以一定跟著人走，換了人就從頭來，不能讓下一位看到上一位的。
import { ownerNow } from "../../app/js/core/store.js";

/** const hand = mine(() => ({ rows: null }))：hand() 拿到現在這個人的那一份 */
export function mine(make) {
  let who, box = null;
  return () => { const now = ownerNow(); if (!box || who !== now) { who = now; box = make(); } return box; };
}
