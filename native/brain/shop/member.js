// 會員方案：對照表、幫你算、選方案。數字和說法用網頁版 app/js/shop/member.js 那一份。
import { nt } from "../../../app/js/core/format.js";
import { liveTier, canJoinPlan, planInCart, cartCount } from "../../../app/js/data/session.js";
import { TIERS, getPlan } from "../../../app/js/data/rules.js";
import { saveRange, calcOf, compareRows, compareSub, MEMBER_SAY, planCards, pickOf, cartSaving, takePlans } from "../../../app/js/shop/member.js";

/** 剛進來先選哪一個：現在的 VIP、車裡已經放的，不然就 VIP */
const startTier = (own) => (own === "vip" ? "vip" : planInCart("gen") ? "gen" : "vip");
const startPack = () => (planInCart("pack-week") ? "pack-week" : planInCart("pack-month") ? "pack-month" : "");

/** tier、pack＝選了哪一個（"" 是沒選；不給就用剛進來的樣子） */
export function member({ tier: a, pack: b } = {}) {
  const own = liveTier(), tier = a ?? startTier(own), pack = b ?? startPack(), range = saveRange(), cards = planCards(own), pick = pickOf(tier || null, pack || null, own), bag = cartSaving();
  const plan = (x, extra) => { const p = getPlan(x.id); return { id: x.id, title: x.title, n: p.price, per: p.per ? `／${p.per}` : "", text: x.text, days: p.days ? `${p.days} 天` : null, inCart: planInCart(x.id), ...extra }; };
  const tiers = cards.tiers.map((x) => { const can = canJoinPlan(x.id); return plan(x, { on: can.ok && x.id === tier, off: !can.ok, why: can.ok ? null : can.why, pg: x.pg }); }), blocked = tiers.find((x) => x.off);
  return {
    lead: [`你現在是${TIERS[own].name}。`, MEMBER_SAY.lead], only: MEMBER_SAY.only, honest: MEMBER_SAY.honest,
    cols: ["none", "gen", "vip"].map((id) => ({ id, name: TIERS[id].name, sub: compareSub(id, own), on: id === (tier || own) })),
    rows: compareRows(range).map(([k, ...cells]) => ({ k, cells: cells.map((c) => ({ n: c.n ?? null, big: c.big == null ? null : String(c.big), unit: c.unit || null, text: c.text || null, sub: c.sub ? `${c.sub}${c.range ? ` ${c.range}` : ""}` : null, no: !!c.no, strong: !!c.strong })) })),
    calc: { avg: `每件平均省 ${nt(range.avg)}`, fee: `月費 ${nt(TIERS.vip.fee)}`, start: 60, steps: Array.from({ length: 41 }, (_, i) => { const c = calcOf(i * 5, range.avg); return { n: i * 5, save: c.save, pct: c.pct, say: c.say.map((t, k) => (k % 2 ? `**${t}**` : t)).join("") }; }), bag: bag.save ? `用你現在的購物車算：這 ${bag.qty} 件用 VIP 價少付 **${nt(bag.save)}**。` : null },
    tiers, tierNote: blocked ? `${blocked.why}。${MEMBER_SAY.tier}` : MEMBER_SAY.tier,
    packs: cards.packs.map((x) => plan(x, { on: !pick.free && x.id === pack, off: pick.free, why: null, pg: "paper" })), packNote: pick.free ? MEMBER_SAY.free : MEMBER_SAY.pack,
    tier, pack: pick.free ? "" : pack, cta: { ok: pick.ids.length > 0, sum: pick.total, note: pick.name, label: pick.go, done: pick.ids.length > 0 && !pick.todo.length }, bag: cartCount(),
  };
}
export const memberActs = {
  /** 選好的方案放進購物車。goCart＝都已經在車裡了，直接去購物車 */
  takePlans: ({ tier = "", pack = "" }) => {
    const { ids, todo } = pickOf(tier || null, pack || null);
    if (!ids.length) throw new Error("先選一個方案");
    if (!todo.length) return { goCart: true };
    const { why, say } = takePlans(todo);
    if (why) throw new Error(why);
    return { text: say };
  },
};
