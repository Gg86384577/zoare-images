// 我的：湊單狀況、什麼時候寄出、訂單、會員、收藏。說法用網頁版 app/js/shop/mygoods.js、me.js 那一份。
import { nt } from "../../../app/js/core/format.js";
import { session, mainOrders, liveTier, isLive, setTier } from "../../../app/js/data/session.js";
import { TIERS } from "../../../app/js/data/rules.js";
import { favItems } from "../../../app/js/data/favs.js";
import { statusView } from "../../../app/js/shop/order.js";
import { goodsNow, goodsOf, qtyOf, leftSay, unpaidSay, GOODS_NOTE } from "../../../app/js/shop/mygoods.js";
import { passOf, wishSay, poolsSay } from "../../../app/js/shop/me.js";
import { DEMO } from "../../../app/js/data/who.js";
import { sells } from "../../../app/js/data/sells.js";
import { card, pic } from "./card.js";
import { noteBoard, settings } from "./who.js";

const pics = (lines) => goodsOf(lines).map(pic);
/** 會員票。none＝還沒加入的那一截寫什麼、go＝最下面那幾個字。不賣方案的 app：從來沒當過會員的人沒有這張票（null） */
export function passNow() {
  const p = passOf(), had = p.tier !== "none" || !!p.until;
  if (!sells() && !had) return null;
  return { tier: p.tier, who: p.who, name: p.name, rule: p.rule, dom: p.dom, intl: p.intl, money: p.money, until: p.until, days: p.days, more: p.more, none: had ? null : "還沒\n加入會員", go: sells() ? "看方案" : "看明細" };
}
export function me() {
  const g = goodsNow(), all = mainOrders(), n = (bucket) => all.filter((o) => statusView(o).bucket === bucket).length, w = wishSay(), pass = passNow(), tier = liveTier(), favs = favItems();
  return {
    notes: noteBoard(), settings: settings(),
    all: g.more ? `還有 ${g.more} 組` : "看每一組", why: g.top.length ? null : g.why, any: g.any, note: g.top.length ? GOODS_NOTE : null,
    pools: g.top.map((x) => ({ id: x.pool, name: x.label, pct: x.pct, n: qtyOf(x.lines), state: leftSay(x.pct, x.nth), shots: pics(x.lines), order: x.orders.length > 1 ? null : x.orders[0].id })),
    unpaid: g.unpaid.slice(0, 2).map((o) => ({ id: o.id, title: `${nt(o.total)} 還沒付款`, text: unpaidSay(o) })),
    ships: g.ships.slice(0, 6).map((t) => ({ id: t.id, need: t.step === "ask", tag: t.tag, when: t.when, date: /^[\d/–]+$/.test(t.when), why: t.why, no: `${t.label ? `${t.label}・` : ""}${qtyOf(t.lines)}・${t.order.id}`, shots: pics(t.lines), order: t.order.id })),
    stats: [{ label: "待付款", n: n("pay"), status: "pay", need: true }, { label: "處理中", n: n("doing"), status: "doing", need: false }, { label: "已完成", n: n("done"), status: "done", need: false }, { label: "全部訂單", n: all.length, status: "all", need: false }],
    rows: [{ id: "pools", title: "湊單進度", text: poolsSay(), dot: false }, ...(sells() ? [{ id: "member", title: "會員方案", text: tier === "vip" ? "你是 VIP" : "比一比、算一算", dot: false }] : pass ? [{ id: "member", title: "我的會員", text: tier === "none" ? "已到期" : TIERS[tier].name, dot: false }] : []), { id: "wish", title: "我的許願", text: w.text, dot: w.fresh > 0 }, { id: "help", title: "怎麼買", text: "第一次買先看", dot: false }],
    pass,
    favs: favs.map((it) => card(it, { tier })), user: session.get().user.name || "",
    demo: isLive() ? null : { at: tier, tiers: ["none", "gen", "vip"].map((id) => ({ id, name: TIERS[id].name })), text: `現在用「${TIERS[tier].name}」看：${TIERS[tier].rule}。`, cover: DEMO.cover, reset: { row: DEMO.reset.row, title: DEMO.reset.title, text: DEMO.reset.text, yes: DEMO.reset.yes, no: DEMO.reset.no, done: DEMO.reset.done } },
  };
}
export const meActs = {
  /** 示範：換一種會員身分看看 */
  tier: ({ id }) => { if (isLive() || !TIERS[id]) return null; setTier(id); return { text: `已切換成${TIERS[id].name}（示範）` }; },
};
