// 首頁：三區各一張紙。封面放誰、下面每一段放什麼、寫什麼字，都跟網頁版（app/js/shop/home.js）用同一份規則（app/js/data/front.js）；手機只管畫。
import { session, setLine, cartQty, shopInfo, liveTier } from "../../../app/js/data/session.js";
import { catalogReady, lineMissing } from "../../../app/js/data/catalog.js";
import { priceOf, unitOf, badgeOf, vipSave, shipFee, CLR_MIN, WOMEN_MIN } from "../../../app/js/data/rules.js";
import { ipFront, womenFront, daigouFront, poolsFront, orderSay, coverName, coverSpec, listName, faceName, unitShort, WISH_SAY } from "../../../app/js/data/front.js";
import { cutOf } from "../../../app/js/data/cut.js";
import { untilOf, dgTime } from "../../../app/js/data/cardline.js";
import { sells, pitchy } from "../../../app/js/data/sells.js";
import { nt, sp } from "../../../app/js/core/format.js";
import { neat, soft, tight } from "../../../app/js/shop/cards.js";
import { FIND } from "../../../app/js/shop/topbar.js";
import { card, shot, phrase, price, routeOf, whole } from "./card.js";

export const LINES = [{ id: "jp", name: "IP批發", short: "批發", pg: "cover" }, { id: "women", name: "女裝批發", short: "女裝批發", pg: "pink" }, { id: "daigou", name: "各國代購", short: "代購", pg: "sky" }];
export const lineOf = (id) => LINES.find((l) => l.id === id) || LINES[0];

const KITTEN = { jp: "ip", women: "women", daigou: "dg" };
/** 每一區最後那隻小貓：找不到就許願（逛逛的最後也放這個） */
export const wish = (line) => ({ title: WISH_SAY.title.join("\n"), text: WISH_SAY.text.join("\n"), go: WISH_SAY.go, src: `media/cats/wish-${KITTEN[line]}.webp` });

/* ---------------------------------------------------------------- 封面 */

/** 封面上的一個。w、h 去背照最大畫多大（原本幾點的三分之二，再大在手機上會糊）｜unit 按鈕直接加入幾個，0 是去商品頁選｜end 什麼時候結單 */
function star(item, tier) {
  const women = item.line === "women", c = cutOf(item), unit = item.line === "jp" ? unitOf(item) : 0;
  return {
    id: item.id, route: routeOf(item), name: item.name, shot: shot(item), w: c ? Math.round(c[0] / 1.5) : null, h: c ? Math.round(c[1] / 1.5) : null,
    title: women ? whole(soft(listName(item))) : phrase(neat(coverName(item)), 11), spec: phrase(coverSpec(item)), price: priceOf(item, tier),
    label: !unit ? (women || item.dg?.variants?.length > 1 ? "選款式" : "看商品") : cartQty(item.id) ? `再加 ${unit} 個` : `加入 ${unit} 個`, unit, end: item.deadline || null,
  };
}
/** say 旁白怎麼唸這一塊｜news、go 右下角「新品 N 款　看全部」要去哪 */
const cover = (word, name, say, goods, tier, news, go) => ({ word, say, goods: goods.map((it) => star(it, tier)), news, go, blank: sp(`${name}的新品上架了會放在這裡。`) });

/* ---------------------------------------------------------------- 三區 */

/** 首頁上的商品卡：品名上面那一行寫這一段要講的時間，其他的小字不寫 */
const bare = (time, tier) => (item) => ({ ...card(item, { tier }), time: time(item), meta: null, end: null, size: null, badge: { k: "", t: "" } });
const steps = (list) => list.map(([title, text]) => ({ title, text: phrase(text) }));

function wholesale() {
  const f = ipFront(), tier = liveTier(), vip = tier === "vip", saves = [...f.hot, ...f.goods].some((it) => vipSave(it) > 0), st = orderSay(), one = new Set(f.clear.map((it) => priceOf(it, tier))).size === 1;
  return [cover("ip", "IP", f.news.week ? "IP批發，這週新品" : "IP批發，最近的新品", f.goods, tier, `新品 ${f.news.n} 款`, { sort: "new", line: "jp" }), {
    total: f.total,
    order: st ? { title: phrase(sp(st.title)), text: phrase(sp(st.text)), need: st.need } : null,
    pools: poolsFront(3).map((p) => ({ id: p.id, label: p.label, pct: p.pct, note: p.note, mine: p.mine })),
    faces: f.faces.map(({ name, item }) => ({ name, shot: shot(item) })),
    closing: f.closing.map(bare((it) => ({ at: it.deadline, lead: "剩 ", done: "已結單" }), tier)),
    sale: f.clear.length ? { text: `混搭滿 ${CLR_MIN} 件就能買，不用湊單、不用會員`, one: one ? priceOf(f.clear[0], tier) : null, goods: f.clear.map((it) => ({ id: it.id, route: routeOf(it), name: faceName(it), say: `${it.name}，${nt(priceOf(it, tier))}`, shot: shot(it), price: priceOf(it, tier) })) } : null,
    hot: f.hot.map((it) => ({ id: it.id, route: routeOf(it), name: it.name, nice: phrase(neat(listName(it)), 10), from: phrase(tight(`${badgeOf(it).text}・${unitShort(it)}`)), shot: shot(it), price: price(it, { tier }) })),
    vip: saves && (vip || sells()) ? { title: vip ? "你用的是 VIP 價" : "VIP 不用湊件數", text: phrase(vip ? "每一個都有便宜，不用湊件數。" : "每款買到最少數量就能下單，每一個都再便宜。"), go: vip ? "看我的會員" : "看會員方案" } : null,
    steps: steps([["選商品", "每款會寫一次\u200b要買幾個"], ["付款湊單", "先付款先排，\u200b湊滿就叫貨"], ["7-11 取貨", "廠商湊滿後\u200b約\u00a02–3\u00a0週\u200b到台灣"]]),
  }];
}

function women() {
  const f = womenFront(), tier = liveTier();
  return [cover("women", "女裝", "女裝批發，新款", f.goods, tier, `新款 ${f.total} 款`, { cat: "", line: "women" }), {
    facts: [[String(WOMEN_MIN), "件起", "同款可混色、\u200b混尺寸"], ["1–2", "週", "付款後\u200b約到台灣"], [String(f.total), "款", "韓國、中國\u200b現貨"]].map(([n, unit, text]) => ({ n, unit, text: phrase(text) })),
    tabs: f.tabs.filter((t) => t.items.length).map((t, i) => ({ name: t.name, q: t.q, all: i ? `${t.name}全部 ${t.n} 款` : `瀏覽全部 ${t.n} 款`, items: t.items.map((it) => card(it, { tier })) })),
    quotes: f.quotes ? `還有 ${f.quotes} 款沒標價，私訊報價` : null,
  }];
}

function proxy() {
  const f = daigouFront(), some = f.closing.length + f.soon.length + f.always.length > 0, perKg = shipFee({ kind: "intl", kg: 5 }) / 5, small = shipFee({ kind: "intl", kg: 1 }) - perKg;
  return [cover("dg", "代購", f.open ? "各國代購，現在可以買" : "各國代購，即將開放", f.goods, "none", f.open ? `開放中 ${f.open} 款` : `即將開放 ${f.soon.length} 款`, { cat: "", line: "daigou" }), {
    empty: !f.total, hint: some,
    closing: f.closing.map(bare((it) => untilOf(it.dg.closeAt))), soon: f.soon.map(bare((it) => dgTime(it))), always: f.always.map(bare(() => null)),
    ways: [["幫我買", "我們替你下單、搶購", "現在付商品款，已含代買", "沒買到全額退"], ["我自己買", "自己上官網買，我們給教學、收件地址", "現在只付代購費", "沒買到照官網規定"]].map(([title, ...lines]) => ({ title, lines: lines.map((x) => phrase(x)) })),
    fee: { buy: [["商品款", "現在付"], ["代購費", "已含在內"], ["運費", "秤重再付"]], own: [["商品款", "官網刷卡"], ["代購費", "現在付"], ["運費", "秤重再付"]], note: `運費到貨秤重後才知道：國際每公斤 ${nt(perKg)}（總重不到 5 公斤，每公斤多 ${nt(small)}），加上國內 7-\u206011 賣貨便 ${nt(shipFee({ kind: "dom" }))}。` },
    closed: f.closed.map((it) => ({ id: it.id, route: routeOf(it), name: it.name, nice: phrase(neat(listName(it)), 7), shot: shot(it) })),
  }];
}

const PLACE = { jp: ["jp", "ip", "IP", wholesale], women: ["women", "women", "女裝", women], daigou: ["daigou", "dg", "代購", proxy] };
export function home({ line } = {}) {
  const at = lineOf(line || session.get().line).id, [key, word, name, make] = PLACE[at], news = shopInfo().news || [], none = { jp: null, women: null, daigou: null };
  const base = { line: at, lines: LINES, find: FIND[at], wish: wish(at), ready: catalogReady(), missing: lineMissing(at), news: news.filter((n) => sells() || !pitchy(n.t)).map((n) => ({ d: n.d || "", t: n.t || "" })) };
  if (!base.ready) return { ...base, cover: cover(word, name, lineOf(at).name, [], "none", "", {}), ...none };
  const [top, rest] = make();
  return { ...base, cover: top, ...none, [key]: rest };
}

export const homeActs = { line: ({ line }) => { setLine(line); } };
