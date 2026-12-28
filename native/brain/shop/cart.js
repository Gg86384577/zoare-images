// 購物車頁。門檻、分組、運費、購物金要說的話都用網頁版 app/js/shop/cart.js 那一份，這裡只排成 Swift 要畫的樣子。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { getItem, hotItems } from "../../../app/js/data/catalog.js";
import { session, cartLines, cartSet, cartRemove, joinPlan, leavePlan, checkCart, liveTier, leftNow, dgRoom, cartUnseen } from "../../../app/js/data/session.js";
import { TIERS, unitOf, snapQty, getPlan } from "../../../app/js/data/rules.js";
import { sells } from "../../../app/js/data/sells.js";
import { LINES, lineOf } from "../../../app/js/shop/parts.js";
import { KIND, dropSay, ruleOf, moreOf, metaOf, problemOf, groupOf, upsellOf, perksOf, rulesOf, RULE_NOTES, shipHelp } from "../../../app/js/shop/cart.js";
import { neat } from "../../../app/js/shop/cards.js";
import { card, shot, routeOf, phrase } from "./card.js";

/** 一列商品：u 一次加減幾個；minus／plus 還能不能再減、再加 */
function lineOfCart(l, issues) {
  if (l.plan) return { key: l.key, plan: { id: l.plan.id, name: l.plan.name, text: l.plan.text, n: l.plan.price, per: l.plan.per ? `／${l.plan.per}` : `・${l.plan.days} 天`, vip: l.plan.id === "vip", mono: l.plan.kind === "tier" ? "會" : "素" } };
  const it = l.item, jp = it.line === "jp", u = jp ? unitOf(it, { small: l.small }) : 1, left = leftNow(it), bad = problemOf(l, issues);
  const top = Math.min(it.line === "daigou" ? dgRoom(it, l.variant) : Infinity, left != null ? Math.floor(left / u) * u : Infinity);
  return { key: l.key, plan: null, good: { id: l.id, route: routeOf(it), name: phrase(neat(it.name)), meta: phrase(metaOf(l)).replace(/加 (?=\d)/g, "加\u00a0"), shot: shot(it), end: it.deadline || it.dg?.closeAt || null, qty: l.qty, u, minus: l.qty > (jp ? u : 1), plus: l.qty + u <= top, sub: l.sub,
    small: !!l.small, variant: l.variant || "", mode: l.mode || "", trouble: bad ? phrase(bad) : null } };
}

/** 門檻那一塊：big 大數字、of 斜線後面、cells 一件一格（沒有就畫一條） */
function heroOf(v, line) {
  const free = v.mode === "free", money = v.mode === "amount", done = v.met && v.ok, more = moreOf(line, v);
  return { free, have: free ? 0 : v.have, need: free ? 0 : v.need, money, of: free ? "" : money ? `／${nt(v.need)}` : `／${v.need} ${v.unit}`, cells: !!v.cells, pct: v.pct, ok: done, stamp: !free && done,
    tag: v.flat ? "不分會員" : TIERS[v.tier].name, vip: !v.flat && v.tier === "vip", early: !v.flat && v.tier !== liveTier() ? "車裡有這個方案，這張單先用它算" : null, head: phrase(v.head), sub: phrase(v.sub),
    // 還沒到門檻：最下面那顆按鈕寫什麼、帶他去哪（moreId 女裝差件數的那一款；moreCat 逛逛的哪一類）
    more: more?.label || null, moreId: more?.id || null, moreCat: more?.clr ? "clr" : "" };
}

export function cart({ line: want = "" } = {}) {
  const have = LINES.filter((l) => cartLines(l.id).length), unseen = cartUnseen();
  const at = (have.find((l) => l.id === want) || have.find((l) => l.id === session.get().line) || have[0])?.id || null;
  const lost = unseen ? `有 ${unseen} 樣商品沒有載入成功，先看不到。東西都還在，等一下會自己再試。` : null;
  if (!at) return { line: null, pg: session.get().line, unseen: lost, hot: hotItems(session.get().line, 4).slice(0, 4).map((x) => card(x)), empty: { title: "購物車還是空的", text: phrase("看到喜歡的按「加入」，就會出現在這裡。批發、代購、女裝會分成各自的一張單。") } };
  const check = checkCart(at), v = ruleOf(at, check), say = perksOf(at, check), plans = check.total - check.goods, help = shipHelp(), up = upsellOf(at, check);
  return {
    line: at, pg: at, unseen: lost, hot: null, empty: null,
    lines: have.map((l) => ({ id: l.id, name: l.name, n: cartLines(l.id).length })),
    sub: have.length > 1 ? "批發、代購、女裝分開結帳，一次結一張單。" : `${lineOf(at).name}・這些會一起結帳。`,
    hero: heroOf(v, at),
    count: `${check.groups.reduce((n, g) => n + g.lines.length, 0)} 樣${check.qty ? `・${check.qty} 件` : ""}`,
    groups: [...check.groups].sort((a, b) => KIND[a.kind] - KIND[b.kind]).map((g) => { const x = groupOf(g); return { id: g.id, title: x.title, num: x.num ?? null, pct: x.num == null ? null : Math.round(x.pct), full: !!x.full, text: phrase(x.text), lines: g.lines.map((l) => lineOfCart(l, check.issues)) }; }),
    money: [check.qty ? [`商品 ${check.qty} 件`, nt(check.goods)] : null, plans ? ["會員方案", nt(plans)] : null].filter(Boolean),
    ship: say.ship, perks: [say.coupon, say.credit].filter(Boolean), total: check.total,
    up: up && { save: up.save, text: up.text, title: "升級 VIP，這一車少付", go: "看方案" }, ok: check.ok, why: check.ok ? null : v.why || check.issues[0]?.text || "這張單還不能送出",
    // 還不能結帳時要帶他去看哪裡：某一組、某一樣（門檻還沒到的，按鈕本身就是「再挑幾件」）
    spot: check.ok ? null : !v.met ? "hero" : v.todos[0]?.group ? check.groups.find((g) => g.kind === v.todos[0].group)?.id || "hero" : check.groups.flatMap((g) => g.lines).find((l) => l.id === v.todos[0]?.item)?.key || "hero",
    rules: { tiers: rulesOf(liveTier()), notes: RULE_NOTES, go: sells() ? "比較會員方案" : null }, help,
  };
}

const optsOf = ({ small, variant, mode }) => ({ ...(small ? { small: true } : {}), ...(variant ? { variant } : {}), ...(mode ? { mode } : {}) });
export const cartActs = {
  /** 加減數量：n 是要變成幾個（照訂購單位、剩餘數量修正過才寫進去） */
  cartSet: ({ id, n, ...o }) => {
    const it = getItem(id), opts = optsOf(o), left = leftNow(it), u = it?.line === "jp" ? unitOf(it, opts) : 1;
    if (!it) throw new Error("這個商品可能下架了");
    const v = it.line === "jp" ? snapQty(it, n, { ...opts, left: left ?? undefined }) : Math.min(n, it.line === "daigou" ? dgRoom(it, opts.variant) : n);
    return { n: cartSet(id, Math.max(u, v), opts) };
  },
  /** 拿掉一樣（商品或方案），跳一句話可以復原 */
  cartDrop: ({ id, plan, qty = 0, ...o }) => {
    const opts = optsOf(o), name = plan ? getPlan(plan)?.name : getItem(id)?.name, undo = () => (plan ? joinPlan(plan) : cartSet(id, qty, opts));
    if (plan) leavePlan(plan); else cartRemove(id, opts);
    toast(dropSay(name || "這一樣"), { icon: "trash", action: "復原", onAction: undo, ms: 5200 });
  },
};
