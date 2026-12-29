// 「我的商城」每一頁共用的小零件：平台的記號、賺多少、來源的徽章、還沒貨可以上架時的說明。
// 字和規則都是網頁版那一份（app/js/seller/kit.js、data/seller.js），這裡只是整理成 Swift 拿得到的樣子。
import { badgeFor } from "../../../app/js/data/copy.js";
import { TIERS } from "../../../app/js/data/rules.js";
import { canMall, liveTier } from "../../../app/js/data/session.js";
import { getPlatform, seller, rollup } from "../../../app/js/data/seller.js";
import { sells } from "../../../app/js/data/sells.js";
import { lostOrders } from "../../../app/js/data/mallsync.js";
import { START_STEPS, chipOf, feeText, platMark } from "../../../app/js/seller/kit.js";
import { heldOrders, lockSay, piecesOf, waysIn } from "../../../app/js/seller/gate.js";
import { routeOf, shot } from "./card.js";

/** 平台：一個代表字、一個顏色、手續費一句話 */
export const plat = (p) => { const [tone, mark] = platMark(p); return { id: p.id, name: p.name, mark, tone, fee: feeText(p), on: !!p.on }; };
/** 在哪些平台賣（整個關掉的平台不算） */
export const platsOf = (ids = []) => ids.map(getPlatform).filter((p) => p?.on).map(plat);
/** 賺多少那一條 */
export const gain = (r, withPct = true) => chipOf(r, { withPct });
/** 賣家自己看的徽章：日本現貨、台灣現貨（只有自己的商品才會有）… */
export const tag = (item) => { const b = badgeFor(item); return { k: b.kind, t: b.text }; };
/** 清單裡的一款商品 */
export const thing = (item) => ({ item: item.id, name: item.name, shot: shot(item) });
/** 商品頁在哪（自己的商品沒有商品頁） */
export const shopRoute = (item) => (item.own ? null : { name: routeOf(item), id: item.id });
export const guide = () => START_STEPS.map(([title, text]) => ({ title, text }));

/** 已經下的單：一位一列，聯絡方式可以複製 */
export const heldOf = (roll, lost, foot) => {
  const n = piecesOf(roll, lost);
  return n ? { title: `客人已經下的單（${n} 件）`, go: `看客人已經下的單（${n} 件）`, foot, list: heldOrders(roll, lost).map((x) => ({ who: x.who, what: x.what, total: x.total, ways: waysIn(x.links).map((l) => ({ contact: l.contact, how: l.how || "", note: l.note || "" })) })) } : null;
};
/** 下面那排放不放「我的商城」。不賣方案的 app：不能開商城、也沒開過、手上也沒有客人的單的人，就不放一個打不開的分頁 */
export const mallShown = () => sells() || canMall() || !!seller.get().store.name || lostOrders().length > 0;
/** 還不能開（不是 VIP）、VIP 到期：這一頁寫什麼。可以開就是 null */
export function lockOf() {
  if (canMall()) return null;
  const had = !!seller.get().store.name, say = lockSay(had, TIERS[liveTier()]);
  return { had, say, held: heldOf(had ? rollup() : null, lostOrders(), say.foot) };
}
