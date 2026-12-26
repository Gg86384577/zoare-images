// 許願：四題的表單、我的許願。規則和說法用網頁版 app/js/shop/wish.js、app/js/data/wishrules.js 那一份。
import { session, isLive } from "../../../app/js/data/session.js";
import { listWishes, sendWish, dropWish, readWishes, unreadWishes } from "../../../app/js/data/wish.js";
import { WISH_ZONES, WISH_FROM, WISH_WHEN, WISH_LIMIT, WISH_QUICK, checkWish, qtyAsk } from "../../../app/js/data/wishrules.js";
import { WISH_SAY, wishView, wishDone, newRid } from "../../../app/js/shop/wish.js";
import { routeOf } from "./card.js";

const pairs = (list) => list.map(([id, name]) => ({ id, name }));
export function wish({ zone = "" } = {}) {
  const list = listWishes(), at = WISH_ZONES.some((z) => z[0] === zone) ? zone : session.get().line, S = WISH_SAY;
  return {
    lead: S.lead, live: isLive(), n: list.length, fresh: unreadWishes().length, zone: at, demo: isLive() ? null : S.demo, foot: S.foot, none: { title: S.none[0], text: S.none[1] },
    zones: WISH_ZONES.map(([id, name]) => ({ id, name, ask: qtyAsk(id), quick: WISH_QUICK[id] })), from: pairs(WISH_FROM), when: pairs(WISH_WHEN), max: { text: WISH_LIMIT.text, pic: WISH_LIMIT.pic },
    say: { zone: S.zone, from: S.from, qtyPlace: S.qty[0], qtyHint: S.qty[1], when: S.when[0], whenHint: S.when[1], text: S.text[0], textPlace: S.text[1], link: S.link[0], linkPlace: S.link[1], linkHint: S.link[2], pic: S.pic[0], picHint: S.pic[1] },
    list: list.map((w) => { const v = wishView(w); return { id: w.id, label: v.st.label, good: !!v.st.good, where: v.where, text: w.text, plan: v.plan, img: v.src || null, link: w.link || null, host: v.host, said: v.said, wait: v.open ? v.st.say : null, item: v.item ? { route: routeOf(v.item), id: v.item.id } : null, ask: v.ask, drop: v.drop }; }),
  };
}
export const wishActs = {
  /** 送出。field＝哪一題沒填好（畫面捲過去、框起來）；其他的錯直接丟出去 */
  wishSend: async (d) => {
    const c = checkWish(d);
    if (!c.ok) return { field: c.field, why: c.error };
    try { await sendWish({ ...d, rid: d.rid || newRid() }); return { text: wishDone(isLive()) }; } catch (e) { if (e.field) return { field: e.field, why: e.message }; throw e; }
  },
  wishDrop: async ({ id }) => { await dropWish(id); return { text: "拿掉了" }; },
  wishRead: () => { readWishes(); },
};
