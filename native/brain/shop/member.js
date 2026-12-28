// 會員方案：對照表、幫你算、選方案。數字和說法用網頁版 app/js/shop/member.js 那一份。
// 不賣方案的 app（app/js/data/sells.js）：這一頁變成「我的會員」（mine），只說他現在的會員怎麼樣。
import { nt } from "../../../app/js/core/format.js";
import { liveTier, canJoinPlan, planInCart, cartCount } from "../../../app/js/data/session.js";
import { TIERS, getPlan, GEN_MIN_QTY, NON_MIN } from "../../../app/js/data/rules.js";
import { sells } from "../../../app/js/data/sells.js";
import { saveRange, avgSay, calcOf, compareRows, compareSub, MEMBER_SAY, planCards, pickOf, cartSaving, takePlans } from "../../../app/js/shop/member.js";
import { passNow } from "./me.js";

/** 「NT$10–32」中間不換行 */
const firm = (s) => [...s].join("\u2060");
/** 剛進來先選哪一個：現在的 VIP、車裡已經放的，不然就 VIP */
const startTier = (own) => (own === "vip" ? "vip" : planInCart("gen") ? "gen" : "vip");
const startPack = () => (planInCart("pack-week") ? "pack-week" : planInCart("pack-month") ? "pack-month" : "");

/** 我的會員：現在是什麼、有效到哪天、有幾張券、下單要買多少。沒有價錢、不提別的等級、沒有要按的 */
function mine() {
  const own = liveTier(), pass = passNow();
  return {
    title: "我的會員", lead: own !== "none" ? `你現在是${TIERS[own].name}。` : pass ? "會員到期了，現在照非會員的門檻和價格下單。" : "你現在是非會員，每一樣商品都可以買。",
    pass: pass && { ...pass, go: null }, part: "下單的時候",
    rows: [["最少買", own === "vip" ? "1 件就可以" : own === "gen" ? `混搭滿 ${GEN_MIN_QTY} 件` : `整張訂單滿 ${nt(NON_MIN)}`], ["批發（IP、女裝）", own === "vip" ? "VIP 價" : "一般價"], ["各國代購", "大家同一個價格"]],
    notes: [pass?.dom || pass?.intl ? "運費券出貨時會自動折抵，不用自己選。" : "", pass?.money ? "購物金在結帳的時候選一張用。" : ""].filter(Boolean),
  };
}
/** 幫你算：一格幾件。start 是第幾格（從 60 件開始，跟網頁版一樣），不是幾件 */
const GRID = 5;
/** tier、pack＝選了哪一個（"" 是沒選；不給就用剛進來的樣子） */
export function member({ tier: a, pack: b } = {}) {
  if (!sells()) return { mine: mine() };
  const own = liveTier(), tier = a ?? startTier(own), pack = b ?? startPack(), range = saveRange(), cards = planCards(own), pick = pickOf(tier || null, pack || null, own), bag = cartSaving();
  const plan = (x, extra) => { const p = getPlan(x.id); return { id: x.id, title: x.title, n: p.price, per: p.per ? `／${p.per}` : "", text: x.text, days: p.days ? `${p.days} 天` : null, inCart: planInCart(x.id), ...extra }; };
  const tiers = cards.tiers.map((x) => { const can = canJoinPlan(x.id); return plan(x, { on: can.ok && x.id === tier, off: !can.ok, why: can.ok ? null : can.why, pg: x.pg }); }), blocked = tiers.find((x) => x.off);
  return {
    lead: [`你現在是${TIERS[own].name}。`, MEMBER_SAY.lead], only: MEMBER_SAY.only, honest: MEMBER_SAY.honest,
    cols: ["none", "gen", "vip"].map((id) => ({ id, name: TIERS[id].name, sub: compareSub(id, own), on: id === (tier || own) })),
    rows: compareRows(range).map(([k, ...cells]) => ({ k, cells: cells.map((c) => ({ n: c.n ?? null, big: c.big == null ? null : String(c.big), unit: c.unit || null, text: c.text || null, sub: c.sub ? `${c.sub}${c.range ? ` ${firm(c.range)}` : ""}` : null, no: !!c.no, strong: !!c.strong })) })),
    calc: { avg: avgSay(range), fee: `月費 ${nt(TIERS.vip.fee)}`, start: 60 / GRID, steps: Array.from({ length: 200 / GRID + 1 }, (_, i) => { const c = calcOf(i * GRID, range.avg); return { n: i * GRID, save: c.save, pct: c.pct, say: c.say.map((t, k) => (k % 2 ? `**${t}**` : t)).join("") }; }), bag: bag.save ? `用你現在的購物車算：這 ${bag.qty} 件用 VIP 價少付 **${nt(bag.save)}**。` : null },
    tiers, tierNote: blocked ? `${blocked.why}。${MEMBER_SAY.tier}` : MEMBER_SAY.tier,
    packs: cards.packs.map((x) => plan(x, { on: !pick.free && x.id === pack, off: pick.free, why: null, pg: "paper" })), packNote: pick.free ? MEMBER_SAY.free : MEMBER_SAY.pack,
    tier, pack: pick.free ? "" : pack, cta: { ok: pick.ids.length > 0, sum: pick.total, note: pick.name, label: pick.go, done: pick.ids.length > 0 && !pick.todo.length }, bag: cartCount(),
  };
}
export const memberActs = {
  /** 選好的方案放進購物車。goCart＝都已經在車裡了，直接去購物車 */
  takePlans: ({ tier = "", pack = "" }) => {
    if (!sells()) throw new Error("這裡沒有這個東西");
    const { ids, todo } = pickOf(tier || null, pack || null);
    if (!ids.length) throw new Error("先選一個方案");
    if (!todo.length) return { goCart: true };
    const { why, say } = takePlans(todo);
    if (why) throw new Error(why);
    return { text: say };
  },
};
