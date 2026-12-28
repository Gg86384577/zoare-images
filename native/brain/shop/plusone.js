// 整理喊單：留言貼上來 → 一筆一筆整理好 → 記下來 → 每款喊幾件、貨夠不夠、每位客人收多少。
// 規則和字是網頁版那一份（app/js/seller/plusone.js、data/seller.js）。整理好還沒記下的那幾列留在這裡，切到別的分頁再回來還在。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { doneLost, lostOrders, mallsync, readNews } from "../../../app/js/data/mallsync.js";
import { cartQty, isLive } from "../../../app/js/data/session.js";
import { addPlusOnes, clearPlusOnes, closeRound, getListing, itemOf, listingsView, parsePlusOnes, putRows, removePlusOne, reopenRound, rollup, rollupToCart, samplePlusOnes, seller } from "../../../app/js/data/seller.js";
import { needText } from "../../../app/js/seller/kit.js";
import { PLUS_HINT, PLUS_STEPS, buyerText, clearSay, draftRow, draftSay, feeSay, fillSay, finishSay, linkPieces, lostCutSay, lostSay, pickFor, plusStep, waitSay } from "../../../app/js/seller/plusone.js";
import { mine } from "../mine.js";
import { shopRoute, thing } from "./mallkit.js";

const hand = mine(() => ({ rows: null, done: null }));      // 整理好還沒記下的那幾列；剛結束的那一團 { pieces, total }
const turn = () => { globalThis.ZO_CHANGED(); return null; };      // 只動到上面這兩樣時，資料庫沒有變，要自己說一聲
const byItemLine = (r) => {
  const n = needText(r), have = r.room.have == null ? null : r.room.have - r.room.sold, go = r.more > 0 && r.item.line !== "jp" ? shopRoute(r.item)?.name || null : null;
  return { ...thing(r.item), picks: r.picks.length ? r.picks.map((p) => `${p.name} ${p.qty}`).join("・") : null, qty: r.qty, pct: have ? Math.min(100, Math.round((r.qty / have) * 100)) : null, need: n.text, hot: n.tone === "hot", more: n.more || null, have: have != null ? `你有 ${Math.max(0, have)} 件` : null, go };
};
/** ways＝每位客人選了哪種取貨方式（沒選的先照他自己在連結上選的） */
export function plusone({ ways = {} } = {}) {
  const my = hand(), s = seller.get(), views = listingsView({ onlyOn: true }), roll = rollup(), pickups = s.pickups.filter((p) => p.on), jp = roll.byItem.filter((r) => r.more > 0 && r.item.line === "jp" && r.box > 0);
  if (roll.pieces) my.done = null;
  const { rows, done } = my, say = rows ? draftSay(rows) : null, fromLink = linkPieces(), typed = roll.pieces - fromLink, away = lostOrders(), lost = away.filter((o) => !o.wait), waits = away.length - lost.length, cut = mallsync.get().lostCut;
  const feeOf = (b) => pickups.find((p) => p.id === ways[b.who]) || pickups.find((p) => b.links.some((l) => l.howId === p.id)) || pickups[0];
  return {
    steps: PLUS_STEPS, step: plusStep(roll, rows), hint: PLUS_HINT.replace(/「[^」]*」/g, (x) => [...x].join("\u2060").replace(/ /g, "\u00a0")), can: views.length > 0, demo: !isLive(), empty: isLive() ? "先把群組裡的留言貼上來。" : "先貼上留言，或按「貼上示範留言」試試。",
    draft: rows ? { ...say, rows: rows.map((r, i) => ({ id: String(i), ...draftRow(r), key: r.key || null })) } : null,
    picks: views.map((v) => ({ id: v.listing.id, ...thing(v.item), price: nt(v.price) })),
    lost: lost.length ? { title: `${lost.length} 張單的商品已經下架`, cut: cut ? lostCutSay(cut) : null, rows: lost.map((o, i) => ({ id: String(o.id ?? i), who: o.who, title: `${o.who}：${o.name}${o.pick ? `（${o.pick}）` : ""}\u00a0×\u00a0${o.qty}`, text: lostSay(o), contact: o.contact || "" })) } : null, wait: waits ? waitSay(waits) : null,
    state: roll.more ? `還要再叫 ${roll.more} 件` : roll.pieces ? "貨都夠" : null, short: roll.more > 0, closed: done && !roll.pieces ? `賣掉 ${done.pieces} 件，營業額 ${nt(done.total)}` : null,
    sum: roll.pieces ? { pieces: roll.pieces, total: roll.total, profit: roll.profit, note: roll.noCost ? `有 ${roll.noCost} 件沒填進貨價，沒有算進利潤。` : null } : null,
    items: roll.byItem.map(byItemLine),
    buyers: roll.byBuyer.map((b) => {
      const fee = feeOf(b), mine = s.plusOnes.filter((p) => p.who === b.who && p.state !== "cancelled" && itemOf(getListing(p.listingId)?.itemId));
      return {
        who: b.who, link: b.links.length > 0, wants: b.lines.map((l) => `${l.name} ×${l.qty}`).join("、"), sum: b.total + (fee?.fee || 0), fee: feeSay(fee), text: `${b.qty} 件・商品 ${nt(b.total)}`,
        ways: [...new Map(b.links.map((l) => [l.contact, l])).values()].filter((l) => l.contact).map((l) => ({ contact: l.contact, how: "", note: "" })), notes: b.links.filter((l) => l.note).map((l) => l.note),
        lines: mine.map((p) => ({ id: p.id, name: `${itemOf(getListing(p.listingId).itemId).name}${p.pick ? `・${p.pick}` : ""}`, qty: p.qty })), how: fee?.id || "", said: buyerText(b, fee, s.store.lineId),
      };
    }),
    pickups: pickups.map((p) => ({ id: p.id, name: p.name, fee: p.fee ? nt(p.fee) : "" })), none: roll.byItem.length || (done && !roll.pieces) ? false : true,
    finish: roll.pieces ? { title: "這團結束了？", text: finishSay(roll, fromLink), yes: "結束這一團", no: "還沒" } : null, clear: typed ? { title: "喊單清掉重來？", text: clearSay(typed, fromLink), yes: "清掉重來", no: "先不要" } : null,
    fill: jp.length ? { text: `${jp.length} 款・共 ${jp.reduce((n, r) => n + r.box, 0)} 件`, inCart: jp.every((r) => cartQty(r.item.id) >= r.box) } : null,
  };
}
const undo = (text, icon, back) => toast(text, { icon, action: "復原", onAction: back, ms: 4200 });

export const plusActs = {
  /** 打開這一頁：新單看到了；正式版順便去拿新的單 */
  plusOpen: async () => {
    readNews();
    if (isLive()) { try { const m = await import("../../../app/js/live/mall.js"); m.start(); await m.sync(); } catch { /* 連不上就先看手上的 */ } }
    return null;
  },
  plusSample: () => ({ text: samplePlusOnes() }),
  /** 自動整單 */
  plusRead: ({ text = "" }) => { const got = parsePlusOnes(text); hand().rows = got.length ? got : null; turn(); return { n: got.length }; },
  /** 看不懂的那一筆，他要的是這一款 */
  plusFix: ({ row, listing }) => { const r = hand().rows?.[Number(row)], v = listingsView({ onlyOn: true }).find((x) => x.listing.id === listing); if (r && v) pickFor(r, v); return turn(); },
  plusSkip: ({ row }) => { const my = hand(), left = (my.rows || []).filter((_, i) => i !== Number(row)); my.rows = left.length ? left : null; return turn(); },
  /** 記下來：看懂的記進去，看不懂的留著 */
  plusKeep: () => { const my = hand(), all = my.rows || [], left = all.filter((r) => r.unknown); my.rows = left.length ? left : null; turn(); return { text: `記下 ${addPlusOnes(all.filter((r) => !r.unknown))} 筆了` }; },
  plusDrop: ({ id }) => {
    const p = seller.get().plusOnes.find((x) => x.id === id);
    if (!p) return null;
    removePlusOne(id);
    undo("拿掉了", "trash", () => addPlusOnes([{ who: p.who, listingId: p.listingId, qty: p.qty, price: p.price, pick: p.pick, ...(p.link ? { link: p.link, at: p.at } : {}) }]));
    return null;
  },
  plusDone: ({ id }) => { const o = lostOrders().filter((x) => !x.wait).find((x, i) => String(x.id ?? i) === id); if (o) undo("收起來了", "check", doneLost(o)); return null; },
  /** 這團結束：喊走的件數記成賣掉了，喊單清空 */
  plusFinish: () => { const my = hand(), roll = rollup(); my.done = { pieces: roll.pieces, total: roll.total }; const keep = closeRound(); undo("這團結束了，可以開始收下一團", "check", () => { my.done = null; reopenRound(keep); }); return null; },
  plusClear: () => { const keep = clearPlusOnes(); undo("清掉了", "trash", () => putRows(keep)); return null; },
  /** 不夠的加進購物車 */
  plusFill: () => { const did = rollupToCart(); return { text: fillSay(did), warn: !!did.lack }; },
};
