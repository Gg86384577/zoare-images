// 批發商品頁。Swift 給「選了幾個、整箱還是少量」，這裡回整頁要寫的字：價格、小計、門檻還差多少都在這裡算好。
import { nt } from "../../../app/js/core/format.js";
import { getItem, listItems, familyOf } from "../../../app/js/data/catalog.js";
import { liveTier, leftNow, poolNow, cartAdd, cartQty, cartLines, checkCart, canMall } from "../../../app/js/data/session.js";
import { priceOf, unitOf, snapQty, vipSave, badgeOf, leadText, stockNote, poolView, vipRule, NON_MIN, GEN_MIN_QTY, CLR_MIN } from "../../../app/js/data/rules.js";
import { seller, listOne, listingOf, isListed, canList, stockOf, priceOfListing, preview } from "../../../app/js/data/seller.js";
import { titleParts } from "../../../app/js/shop/parts.js";
import { titleSize } from "../../../app/js/shop/product.js";
import { itemLink, shareText, lineShareUrl } from "../../../app/js/data/startlink.js";
import { isFav, toggleFav } from "../../../app/js/data/favs.js";
import { sells } from "../../../app/js/data/sells.js";
import { LIVE } from "../../../app/js/config.js";
import { myPools } from "../../../app/js/data/front.js";
import { card, shot, badge, pool, unitShort, whole } from "./card.js";
import { sizeBlock, specRows } from "./size.js";

/** 商品自己的連結。還沒接上正式系統時是示範網址（.example 不會連到誰） */
export function shareOf(item) {
  const real = !!LIVE, url = itemLink(real ? LIVE.base : "https://zoare-shop.example", item.id), text = shareText(item.name, url);
  return { name: item.name, url, text, line: lineShareUrl(text), real };
}
/** 照片：第一張是主圖，後面是原本的照片 */
export const shotsOf = (item) => [shot(item), ...[...new Set((item.imgs || []).filter((x) => x && x !== item.img))].map((src) => ({ src, cut: false, r: 1, pg: "lemon" }))];
/** 三種商品頁的頭：圖、大標、系列。big＝大標放多大（跟網頁版同一個算法），nice＝大標只在空格的地方換行 */
export function headOf(item) {
  const { t, rest } = titleParts(item), big = titleSize(t);
  return { id: item.id, name: item.name, title: t, nice: whole(t, Math.floor(350 / (big * 0.955))), big, series: item.series || "", by: rest, shots: shotsOf(item), pg: shot(item).pg, badge: badge(item), fav: isFav(item.id), share: shareOf(item), line: item.line };
}
/** 規格表的一列：b 粗體開頭、v 直接接著寫的（要換行的自己帶 \n） */
export const row = (k, b, v = "") => (b || v ? { k, b: b || null, v: v || null, ask: false } : null);
export const askRow = () => ({ k: "尺寸", b: null, v: "廠商還沒提供", ask: true });

function unitWords(item, small) {
  const u = unitOf(item, { small });
  if (item.boxed && item.type === "盒玩・盲盒") return [`整盒 ${u} 個（盲盒）`, `盲盒要整盒買：一盒 ${u} 個、款式隨機，不能單挑。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (item.boxed) return [`整箱 ${u} 個`, `這款只能整箱訂，一箱 ${u} 個。數量只能是 ${u}、${u * 2}、${u * 3}…`];
  if (u === 1) return ["1 個就能買", "數量隨你加，一次加 1 個。"];
  return [`${u} 個起，每次加 ${u} 個`, `這款以 ${u} 個為一組，數量只能是 ${u}、${u * 2}、${u * 3}…`];
}

/** 下單門檻（照會員等級），連同「加入後還差多少」一起講。go＝還差的時候旁邊那顆按鈕（去看會員方案） */
function ruleOf(item, { tier, small, qty, price }) {
  const lines = cartLines("jp").filter((l) => l.item), mine = lines.find((l) => l.id === item.id && !!l.small === small), others = lines.filter((l) => l !== mine), after = (mine?.qty || 0) + qty;
  const count = (keep) => others.filter(keep).reduce((n, l) => n + l.qty, 0);
  let text, goal = 0, have = 0, money = false;
  if (item.clr) { goal = CLR_MIN; have = count((l) => l.item.clr) + after; text = `跳樓大拍賣要在專區混搭滿 ${CLR_MIN} 件才能下單（不用會員、不用湊單）。`; }
  else if (tier === "vip") text = vipRule(unitOf(item, { small }));
  else if (tier === "gen") { goal = GEN_MIN_QTY; have = count((l) => !l.item.clr) + after; text = `一般會員整張訂單要混搭滿 ${GEN_MIN_QTY} 件才能下單（不看金額，可以跟別款湊）。`; }
  else { goal = NON_MIN; money = true; have = others.filter((l) => !l.item.clr).reduce((n, l) => n + l.sub, 0) + after * price; text = `非會員整張訂單要滿 ${nt(NON_MIN)} 才能下單（可以跟別款湊）。`; }
  const fmt = (n) => (money ? nt(n) : `${n} 件`), ok = have >= goal;
  return { text, ok, pct: goal ? Math.min(100, Math.max(4, Math.round((have / goal) * 100))) : null, sum: goal ? `加入後共 ${fmt(have)}，` : null, tail: goal ? (ok ? "可以下單" : `還差 ${fmt(goal - have)}`) : null, go: sells() && goal && !ok && !item.clr ? "VIP 不用湊總件數，看會員方案" : null };
}

function poolOf(item, small) {
  const id = small && item.small ? item.small.pool : item.pool, p = id ? poolNow(id) : null;
  if (!p) return { pool: null, title: "不用湊單", lead: item.stock === "pre" ? `${leadText(item)}。` : item.clr ? "付款後直接寄出。" : "付款後就安排出貨。", text: item.clr ? "限量現貨，不用等別人一起湊；賣完就沒有了。" : `${stockNote(item)}。`, notes: [] };
  const mine = myPools().get(p.id), v = poolView(p);
  return { pool: pool(p), title: "湊單進度", lead: null, text: null, notes: [v.pct >= 100 ? "這一組湊滿了，正在向日本叫貨。" : small ? "少量叫貨只看這一款，大家一起湊；湊滿那天就向日本叫貨。" : "跟同一組的其他商品、其他客人一起湊；湊滿那天就向日本叫貨。", "付款後才算進進度，先付款的排前面。", ...(mine ? [mine === "paid" ? "你有付款的單在這組。" : "你有一張單，付款後就算進這組。"] : [])] };
}

/** 上架到我的商城：叫過貨、付款確認了才能上架；還不行的就說清楚下一步。btn.go＝要去哪；list＝直接上架。不能開商城、這個 app 又不賣方案的，整塊不放（null） */
function sellOf(item) {
  const can = canList(item), had = listingOf(item.id), store = seller.get().store.name;
  const say = (text, label = null, go = null, params = {}) => ({ text, label, go, params });
  if (!canMall() && !sells()) return store ? say("VIP 到期了，你的商城先休息。") : null;
  if (!canMall()) return say(store ? "VIP 到期了，你的商城先休息。續 VIP 就能繼續上架。" : "VIP 可以開自己的商城：叫過的貨點一下就上架，每個商品都有連結可以丟給客人。", "看 VIP", "member");
  if (!store) return say("開一家自己的商城，叫過的貨點一下就能上架，售價照你的公式算。", "去開店", "mall");
  if (isListed(item.id)) { const { left } = stockOf(item); return say(`在你的商城賣 ${nt(priceOfListing(had).price)}，${left ? `還能賣 ${left} 件` : "你手上的賣完了，再叫貨就能繼續賣"}。`, "已上架", "listing", { id: had.id }); }
  if (can.ok) { const est = had ? priceOfListing(had) : preview(item); return say(`你叫了 ${can.qty} 件。${had?.priceOverride ? "照你之前訂的售價賣" : "照你的公式賣"} ${nt(est.price)}，一件約賺 ${nt(est.profit)}（還沒扣運費）。`, "上架", "list"); }
  if (can.code === "unpaid") return say(`你叫了 ${can.qty} 件，${can.why}。`, "看訂單", "order", { id: can.orderId });
  return say(can.code === "order" ? `先叫貨，付款確認後就能上架。照你的公式可以賣 ${nt(preview(item).price)}。` : `${can.why}。`);
}

export function product({ id, qty: want = 0, small: lot = false } = {}) {
  const item = getItem(id);
  if (!item || item.line !== "jp") return { gone: "可能已經下架或結單了。" };
  const tier = checkCart("jp").tier, small = !!(lot && item.small), opts = { small }, u = unitOf(item, opts);
  const left = leftNow(item), soldOut = left != null && left < u, closed = !!item.deadline && item.deadline <= Date.now();
  const top = left == null ? Infinity : Math.floor(left / u) * u, qty = Math.max(u, Math.min(top, snapQty(item, want || 1, { ...opts, left: left ?? undefined })));
  const p = priceOf(item, tier, opts), save = vipSave(item, opts), size = sizeBlock(item), b = badgeOf(item);
  const [unitTitle, unitText] = unitWords(item, small), groups = Math.max(1, Math.round(qty / u));
  const family = familyOf(item), have = cartQty(item.id, opts);
  const lot1 = (isSmall) => { const o = { small: isSmall }, v = poolView(poolNow(isSmall ? item.small.pool : item.pool)); return { small: isSmall, title: isSmall ? "少量叫貨" : "整箱叫貨", n: priceOf(item, tier, o), lines: [unitShort(item, o), ...(v ? [`湊滿${v.target}`, `現在 ${v.pct}%`] : ["不用湊單"])] }; };
  return {
    gone: null, ...headOf(item), until: item.deadline && !closed ? item.deadline : null, closed, soldOut, left: left != null ? (left > 0 ? `剩 ${left} 個` : "賣完了") : null,
    price: p, tag: "個",
    vip: item.clr ? { title: "不分會員同價", text: "跳樓大拍賣", go: false } : tier === "vip" ? (save ? { title: "你的 VIP 價", text: `比原價 ${nt(priceOf(item, "none", opts))} 省 ${nt(save).slice(3)}`, go: false } : null) : save && sells() ? { title: `VIP ${nt(priceOf(item, "vip", opts))}`, text: `每個省 ${nt(save)}`, go: true } : null,
    planned: tier !== liveTier() ? "購物車裡有會員方案，這裡先用新等級的價格" : null,
    rows: [row(b.text, leadText(item), item.clr ? "" : `\n${stockNote(item)}`), row("出貨時間", "", item.stock === "pre" && item.shipText ? item.shipText : ""), item.retail ? row("建議售價", nt(item.retail), `，照這個價賣，一個約賺 ${nt(item.retail - p)}（還沒扣運費）`) : null,
      size ? row("尺寸", "", size.text) : askRow(), ...(size ? [] : specRows(item).filter(([k]) => k !== "尺寸").map(([k, v]) => row(k, "", v))), row("種類", "", item.type), row("取貨", "", "7-11 賣貨便，到店取貨")].filter(Boolean),
    size,
    unit: { title: unitTitle, text: unitText, u, groups, next: `再加就是 ${qty + u} 個` },
    lots: item.small ? [lot1(false), lot1(true)] : null,
    lotNote: item.small ? (small ? `少量：每個貴 ${nt(priceOf(item, tier, { small: true }) - priceOf(item, tier, {}))}，但只看這一款，湊滿約 NT$10,000 就叫貨。` : "整箱：跟同一組的商品一起湊，湊滿約 NT$30,000 就叫貨，價格比較便宜。") : null,
    rule: soldOut || closed ? null : ruleOf(item, { tier, small, qty, price: p }),
    pool: poolOf(item, small),
    family: family.length > 1 ? { title: item.fam, n: family.length, items: family.map((f) => ({ id: f.id, name: f.variant || f.name, n: priceOf(f, tier), shot: shot(f) })) } : null,
    more: listItems({ line: "jp", series: item.series }).filter((x) => x.id !== item.id && !family.includes(x)).slice(0, 10).map((x) => card(x, { tier, hint: false })),
    sell: sellOf(item),
    qty, small, cta: { ok: !soldOut && !closed, note: soldOut ? "這款賣完了" : closed ? "這款已經結單，不能下單" : have ? `購物車裡已經有 ${have} 個` : unitTitle, sum: soldOut || closed ? 0 : qty * p, label: soldOut ? "賣完了" : closed ? "已結單" : `加入（${qty} 件）`, minus: qty > u, plus: qty + u <= top },
    ask: { title: "用 LINE 問尺寸", lead: "這款廠商還沒提供尺寸。用 LINE 問我們，話已經幫你寫好，我們問到再回你。", message: `想問尺寸：${item.name}`, zone: item.line },
  };
}

export const productActs = {
  /** 加入購物車（批發、女裝、代購都用這一個）。回傳要跳出來的那句話 */
  cartAdd: ({ id, qty = 1, small, variant, mode }) => {
    const item = getItem(id);
    if (item?.deadline && item.deadline <= Date.now()) throw new Error("這款已經結單了");
    const opts = { ...(small ? { small } : {}), ...(variant ? { variant } : {}), ...(mode ? { mode } : {}) }, have = cartQty(id, opts), total = cartAdd(id, qty, opts), more = total - have;
    if (more <= 0) throw new Error("現在加不進去，可能賣完或買到上限了");
    return { total, text: have ? `已加入 ${more} 個，購物車裡這款共 ${total} 個` : `已加入 ${more} 個` };
  },
  fav: ({ id }) => ({ on: toggleFav(id) }),
  list: ({ id }) => ({ text: `已上架，售價 ${nt(priceOfListing(listOne(id)).price)}` }),
};
