// 商品庫：叫過的貨點一下上架；還沒叫貨的先看賣了能賺多少；自己的商品也放這裡。
// 規則和字是網頁版那一份（app/js/seller/library.js）。library 是上半頁、locked 是「還沒叫貨」那一塊（找字、換分類只重算那一塊）。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { listItems } from "../../../app/js/data/catalog.js";
import { formulaText } from "../../../app/js/data/formula.js";
import { session } from "../../../app/js/data/session.js";
import { canList, costOf, getFormula, isListed, listMany, listOne, listingOf, ownItems, platformsOn, quote, readyItems, seller, stats, stockOf, toggleListing, unlist, waitingItems } from "../../../app/js/data/seller.js";
import { RULE, bulkSay, goodsSay, lockedGoods, lockedView } from "../../../app/js/seller/library.js";
import { gain, guide, plat, shopRoute, tag, thing } from "./mallkit.js";

const FEW = 8;                                       // 還沒叫貨的先放幾款，要看再往下放
/** 看哪個平台的售價：沒指定、或那個平台關掉了，就看第一個 */
const platAt = (id) => { const ps = platformsOn(); return (ps.find((p) => p.id === id) || ps[0])?.id || ""; };
/** 上過架的用那一筆自己的公式或改過的價，沒上過的照貨源的公式試算：點之前看到的價格＝點了之後的價格 */
const numbers = (item, platform) => quote(item, { platformId: platform || undefined });

function rowOf(item, platform) {
  const r = numbers(item, platform), room = stockOf(item), [had, left] = goodsSay(item, room);
  return { id: item.id, ...thing(item), tag: tag(item), had: had || null, left, warn: room.left === 0, cost: r.noCost ? "沒填" : nt(r.cost), price: r.price, gain: gain(r), on: isListed(item.id), own: !!item.own };
}

export function library({ zone = "", platform = "" } = {}) {
  const at = zone === "own" ? "own" : "zoare", ps = platformsOn(), p = platAt(platform), goods = at === "own" ? ownItems() : readyItems(), waiting = at === "own" ? [] : waitingItems();
  const todo = goods.filter((it) => !isListed(it.id)), [big, small] = bulkSay(todo.length, goods.length), n = goods.length;
  return {
    zone: at, zones: [{ id: "zoare", name: "ZOARÉ 批發商品" }, { id: "own", name: "我自己的商品" }], rule: RULE[at], count: stats().on, platform: p,
    plats: ps.map((x) => ({ ...plat(x), fee: x.feePct || x.feeFix ? plat(x).fee : "" })),
    goods: at === "zoare" && n ? { title: big, text: small, todo: todo.length } : null,
    own: at === "own" ? (n ? { title: `${n} 款自己的商品`, text: "進貨價只有你自己看得到，客人看不到。" } : { title: "放上你自己的商品", text: "手作的、二手的、別的地方進的都可以。會跟批發商品一起出現在你的商城，不會算進要向 ZOARÉ 叫的貨。" }) : null,
    rows: [...goods].sort((a, b) => (at === "own" ? 0 : isListed(a.id) - isListed(b.id))).map((it) => rowOf(it, p)),
    guide: at === "zoare" && !n && !waiting.length ? guide() : null,
    wait: waiting.length ? { text: `${waiting.length} 款，對到帳就能上架`, rows: waiting.map((it) => { const can = canList(it); return { ...thing(it), text: `叫了 ${can.qty} 件・${can.why}`, order: can.orderId }; }) } : null,
  };
}

/* 還沒叫貨的那些要把整本型錄排一次：訂單、上架、會員沒變就用上次排好的 */
let kept = { key: [], list: null };
function lockedAll() {
  const { orders, user } = session.get(), key = [listItems({}).length, orders, user, seller.get().listings];
  if (!kept.list || key.some((x, i) => x !== kept.key[i])) kept = { key, list: lockedGoods() };
  return kept.list;
}
export function locked({ platform = "", source = "all", cat = "", q = "", more = FEW } = {}) {
  const v = lockedView(lockedAll(), { source, cat, q }), p = platAt(platform), few = v.hits.slice(0, more), next = Math.min(FEW * 2, v.hits.length - few.length);
  return {
    n: v.hits.length, total: v.total, source, cat: v.cat, sources: v.sources, cats: v.cats.length > 1 ? v.cats : [], more: next > 0 ? next : 0,
    rows: few.map((it) => {
      const can = canList(it), r = costOf(it) ? numbers(it, p) : null, go = can.code === "order", was = !!listingOf(it.id);
      return { ...thing(it), route: shopRoute(it).name, cost: r ? `叫貨價 ${nt(r.cost)}` : null, price: r ? `可以賣 ${nt(r.price)}` : null, note: go && !was ? null : was ? "上架過，叫貨後會自己恢復" : can.why, go: go ? "去叫貨" : "看商品" };
    }),
  };
}

export const libraryActs = {
  /** 點「上架」：馬上上架；再點一次＝先不賣（留著喊單紀錄）。都可以復原 */
  libToggle: ({ id, platform = "" }) => {
    const had = listingOf(id);
    if (had?.on && isListed(id)) {
      toggleListing(had.id);
      toast("先不賣這款了", { icon: "pause", action: "復原", onAction: () => toggleListing(had.id), ms: 4200 });
      return { on: false };
    }
    const l = listOne(id), item = [...readyItems(), ...ownItems()].find((it) => it.id === id);
    toast(`已上架，賣 ${nt(numbers(item, platAt(platform)).price)}`, { icon: "check", action: "復原", onAction: () => { if (had) toggleListing(l.id); else unlist(l.id); }, ms: 4200 });
    return { on: true };
  },
  /** 叫過的貨一次全部上架，可以復原 */
  libAll: () => {
    const todo = readyItems().filter((it) => !isListed(it.id)), before = new Set(todo.filter((it) => listingOf(it.id)).map((it) => it.id)), n = listMany(todo.map((it) => it.id));
    toast(`${n} 款都上架了`, { icon: "check", action: "復原", ms: 4200, onAction: () => { for (const it of todo) { const l = listingOf(it.id); if (!l) continue; if (!before.has(it.id)) unlist(l.id); else if (l.on) toggleListing(l.id); } } });
    return { n };
  },
};
/** 「售價照哪個公式算」：每種貨源套哪一個 */
export const sources = () => ({ rows: seller.get().sources.map((x) => { const f = getFormula(x.formulaId); return { id: x.id, name: x.name, text: `「${f.name}」${formulaText(f)}` }; }) });
