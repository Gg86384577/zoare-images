// 訂單：下單完成、訂單查詢、一張訂單、補運費。狀態怎麼說、每一組走到哪，都用網頁版 app/js/shop 那幾頁的同一份。
import { nt, mdhmTw } from "../../../app/js/core/format.js";
import { getItem } from "../../../app/js/data/catalog.js";
import { getOrder as orderOf, planOnly, sendPay, sendShip, sendCancel, cancelBlock, sendFee, isLive, shopInfo } from "../../../app/js/data/session.js";
import { orderKind, orderProgress, feeAmount } from "../../../app/js/data/rules.js";
import { etaOf } from "../../../app/js/data/trips.js";
import { zoneOfLine } from "../../../app/js/data/linezone.js";
import { sells } from "../../../app/js/data/sells.js";
import { lineOf } from "../../../app/js/shop/parts.js";
import { statusView, pageOfOrder, stationsOf, miniOf, groupView, payOf, shipAsk, SHIP_SAID, CANCEL_ASK, trackSay, soonOf, moneyOf, headRows } from "../../../app/js/shop/order.js";
import { stageOf, SEAL, AMOUNT, wordsOf, afterOf, stubSay } from "../../../app/js/shop/paid.js";
import { FILTERS, inFilter, ordersNow, orderSay, footSay } from "../../../app/js/shop/orders.js";
import { feeView, FEE_SAY, feeTidy } from "../../../app/js/shop/fee.js";
import { thumb } from "./checkout.js";
import { neat } from "../../../app/js/shop/cards.js";
import { routeOf, phrase } from "./card.js";

/** 只買方案的單在網頁那邊看、那邊付；不賣方案的 app 當作沒有這一張 */
const getOrder = (id) => { const o = orderOf(id); return o && (sells() || !planOnly(o)) ? o : null; };
/** 訂單的一行 → 小圖。商品下架了也看得到（用訂單自己記的那張） */
const pics = (lines) => lines.map((l) => thumb(l.plan || (l.fee && !l.img) ? { plan: !!l.plan, fee: !!l.fee } : { ...getItem(l.id), id: l.id, img: l.img || getItem(l.id)?.img || "media/logo-cat.png" }));
const steps = (o) => (o.status === "已取消" ? null : stationsOf(o));
const mini = (o) => { const m = miniOf(o); return m && { text: `${m.n}／${m.of}　${m.name}`, states: m.states }; };
const groups = (o) => o.groups.map((g) => { const { mine, ...v } = groupView(o, g); return { id: g.pool, ...v, eta: v.eta || null, trk: v.trk || null, count: v.count || null, thumbs: pics(mine) }; });
function pay(o) {
  const v = payOf(o);
  if (!v) return null;
  return { state: v.state, title: v.title || null, total: v.total, five: v.five || null, text: v.text || null, line: !!v.line, live: v.live ?? isLive(), label: v.label || null, hint: v.hint || null, go: v.go || null,
    rows: (v.rows || []).map((r) => ({ k: r.k || (r.copy ? "帳號" : ""), v: r.v || "", copy: r.copy || null, href: r.href || null })) };
}
const gone = () => ({ gone: `${isLive() ? "可能是比較早以前的訂單" : "可能是示範資料重設過了"}。到訂單查詢看看目前有哪些訂單。` });

/* ---------- 下單完成 ---------- */
export function paid({ id }) {
  const o = getOrder(id);
  if (!o) return gone();
  const at = stageOf(o), [title, text] = wordsOf(o), after = at === "paid" ? afterOf(o) : null;
  return { gone: null, id: o.id, pg: lineOf(o.line).id, at, title, text, step: at === "paid" ? 4 : 3, seal: SEAL[at], label: AMOUNT[at], total: o.total, stub: stubSay(o), thumbs: pics(o.lines), pay: at === "paid" ? null : pay(o),
    after: after && { say: after.say || null, title: after.title || null, sub: after.sub || null, note: after.note || null, groups: after.title ? groups(o) : [] } };
}

/* ---------- 訂單查詢 ---------- */
export function orders({ status = "all" } = {}) {
  const { orders: all, todo, title, sub } = ordersNow(), at = FILTERS.some((f) => f.id === status) ? status : "all", f = FILTERS.find((x) => x.id === at), list = all.filter((o) => inFilter(o, at));
  return {
    at, title, sub, filters: FILTERS.map((x) => ({ id: x.id, name: x.name, n: all.filter((o) => inFilter(o, x.id)).length })), empty: list.length ? null : { title: f.empty, text: f.tip },
    list: list.map((o) => { const v = statusView(o), foot = footSay(o); return { id: o.id, label: v.label, pg: pageOfOrder(o), say: orderSay(o), thumbs: pics(o.lines), total: o.total, mini: mini(o), track: foot.track || null, eta: foot.eta || null, text: foot.text, act: v.act, first: o === todo[0] }; }),
  };
}

/* ---------- 一張訂單 ---------- */
export function order({ id }) {
  const o = getOrder(id);
  if (!o) return gone();
  const v = statusView(o), k = orderKind(o), pooled = k.kind === "pool", ask = shipAsk(o), soon = soonOf(o), fee = feeView(o), off = v.bucket === "off", paying = o.status === "待付款" || o.status === "已回報匯款";
  return {
    gone: null, id: o.id, line: lineOf(o.line).name, zone: zoneOfLine(o.line), pg: off ? "paper" : lineOf(o.line).id, head: headRows(v.head).map((x) => phrase(x)), eta: etaOf(o) || null, next: v.next,
    seal: v.bucket === "done" || off ? v.label : null, off, thumbs: pics(o.lines), steps: steps(o),
    track: o.track ? { no: o.track, text: trackSay(o) } : null,
    pay: paying ? pay(o) : null,
    ask: ask && { text: ask.text, at: o.ship || null, ways: ask.ways },
    fee: fee && { title: fee.title, total: fee.total || null, text: fee.text || null, act: fee.act || null, go: fee.go || null, main: !!fee.main, id: fee.fee?.id || null, ask: fee.ask || null },
    parts: off || !o.groups.length ? null : { title: pooled ? "每一組的進度" : "出貨進度", sub: o.groups.length > 1 ? (pooled ? "各自湊滿、各自到貨" : "各自出貨、各自到貨") : null, groups: groups(o) },
    soon: off || !soon ? null : { tag: soon.tag, when: soon.when, date: /^[\d/–]+$/.test(soon.when), why: `${soon.why}。` },
    lines: o.lines.map((l, i) => ({ key: `${i}`, thumb: pics([l])[0], name: phrase(neat(l.name)), text: [[l.variant, l.small ? "少量叫貨" : ""].filter(Boolean).join("・"), l.plan ? "" : `${nt(l.price)} × ${l.qty}`].filter(Boolean), n: l.sub, id: l.plan || l.fee || !getItem(l.id) ? null : l.id, route: l.plan || l.fee || !getItem(l.id) ? null : routeOf(getItem(l.id)) })),
    money: moneyOf(o), total: o.total, noShip: k.kind === "fee" ? null : "不含運費",
    due: o.shipDue || o.shipPend ? `已寄出的運費 ${nt(o.shipDue || 0)}${o.shipPend ? "，國際運費確定後另外通知" : ""}。我們會用 LINE 跟你確認付款。` : null,
    log: orderProgress(o).map((s) => ({ label: s.label, note: s.note, state: s.state, at: s.at && s.state !== "todo" ? mdhmTw(s.at) : null })),
    pickup: k.kind === "plan" || k.kind === "fee" ? null : { title: o.pickup?.store || "還沒填取貨門市", text: `${o.pickup?.name || ""}・${o.pickup?.phone || ""}・7-11 賣貨便` },
    help: `${lineOf(o.line).name}・下單時間 ${mdhmTw(o.at)}`, cancel: o.status === "待付款" ? CANCEL_ASK : null,
  };
}

/* ---------- 補運費（填金額的面板） ---------- */
export function fee({ id }) {
  const o = getOrder(id);
  if (!o) return gone();
  const n = feeAmount(o.feeNote);
  return { gone: null, note: o.feeNote || null, amount: n ? String(n) : "", rules: shopInfo().fee?.rules || [], hint: FEE_SAY.hint, agree: FEE_SAY.agree, go: FEE_SAY.go };
}

export const orderActs = {
  pay: async ({ id, five = "" }) => { await sendPay(id, five); return { text: "已回報，正在核對" }; },
  ship: async ({ id, how }) => { await sendShip(id, how); return { text: SHIP_SAID[how] }; },
  /** 能不能自己取消；不能的話說為什麼（後面還有單在用這張買的會員） */
  cancelWhy: ({ id }) => ({ why: cancelBlock(id) || null }),
  cancel: async ({ id }) => { await sendCancel(id); return { text: "訂單已取消" }; },
  sendFee: async ({ id, amount = "", pay: how = "linepay" }) => {
    const n = Number(feeTidy(amount));
    if (!Number.isInteger(n) || n < 1) throw new Error(FEE_SAY.bad);
    try { return { id: (await sendFee({ id, amount: n, pay: how })).id }; } catch (e) { if (e?.data?.reload) return { reload: e.message }; throw e; }
  },
};
