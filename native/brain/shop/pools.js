// 湊單進度：每一組湊到哪、有哪些商品。分組、排序、說法都用網頁版 app/js/shop/pools.js 那一份。
import { poolNow } from "../../../app/js/data/session.js";
import { itemsOfPool } from "../../../app/js/data/catalog.js";
import { poolView, priceOf } from "../../../app/js/data/rules.js";
import { poolGroups, POOLS_SAY, poolSay, stateText } from "../../../app/js/shop/pools.js";
import { tierNow } from "../../../app/js/shop/parts.js";
import { neat } from "../../../app/js/shop/cards.js";
import { shot, unitShort, phrase } from "./card.js";

const MANY = 40;
const rowOf = ({ p, v, mine }) => { const items = itemsOfPool(p.id); return { id: v.id, name: v.label.replace(/^少量・/, ""), pct: v.pct, full: v.pct >= 100, small: v.kind === "small", n: `${items.length} 款`, state: v.kind === "small" ? null : stateText(v), wait: mine === "wait", shots: items.slice(0, v.pct || mine ? 24 : 3).map(shot) }; };
export function pools() {
  const g = poolGroups(), part = (id, list) => (list.length ? { id, title: POOLS_SAY[id][0], sub: POOLS_SAY[id][1], list: list.map(rowOf) } : null);
  return { why: POOLS_SAY.why, steps: POOLS_SAY.steps, kpis: g.kpis.map(([n, label, unit]) => ({ n, label, unit })), none: g.mine.length ? null : { title: POOLS_SAY.none[0], text: POOLS_SAY.none[1] }, mineTitle: POOLS_SAY.mine[0], mineSub: POOLS_SAY.mine[1],
    parts: [part("mine", g.mine), part("open", g.open), part("zero", g.zero), part("small", g.small), part("done", g.done)].filter(Boolean) };
}
/** 點開一組：有哪些商品 */
export function pool({ id }) {
  const p = poolNow(id), v = p && poolView(p);
  if (!v) return { gone: "這一組已經結束了。" };
  const items = itemsOfPool(id), tier = tierNow(), small = v.kind === "small";
  return { gone: null, id, title: v.label, pct: v.pct, state: v.text, goal: `湊滿${v.target}`, say: poolSay(v), items: items.slice(0, MANY).map((it) => ({ id: it.id, name: phrase(neat(it.name)), unit: unitShort(it, { small }), n: priceOf(it, tier, { small }), shot: shot(it) })), more: items.length > MANY ? `看這一組的全部 ${items.length} 款` : null };
}
