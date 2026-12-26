// 首頁：上面三區的分頁，下面那一區的內容。字跟網頁版（app/js/shop/home.js）同一套。
import { session, setLine, poolNow, poolsNow, mainOrders, listOrders, cartQty, shopInfo } from "../../../app/js/data/session.js";
import { listItems, catsOf, hotItems, freshItems, closingSoon, clearance, catalogReady, lineMissing } from "../../../app/js/data/catalog.js";
import { priceOf, unitOf, vipSave, dgState, shipFee, CLR_MIN, WOMEN_MIN } from "../../../app/js/data/rules.js";
import { shotRatio } from "../../../app/js/core/shot.js";
import { liveTier } from "../../../app/js/data/session.js";
import { dgLimitText } from "../../../app/js/shop/home.js";
import { sells, pitchy } from "../../../app/js/data/sells.js";
import { nt } from "../../../app/js/core/format.js";
import { card, shot, price, pool, unitShort } from "./card.js";

const DAY = 86400000;
export const LINES = [{ id: "jp", name: "IP批發", short: "批發", pg: "cover" }, { id: "women", name: "女裝批發", short: "女裝批發", pg: "pink" }, { id: "daigou", name: "各國代購", short: "代購", pg: "sky" }];
export const lineOf = (id) => LINES.find((l) => l.id === id) || LINES[0];

/** 我的訂單在哪幾個湊單組：Map(湊單組 id → "paid" 已付款、算進進度了｜"wait" 還沒付款) */
export function myPools() {
  const m = new Map();
  for (const o of listOrders({ line: "jp" })) {
    if (o.status === "已取消") continue;
    for (const g of o.groups || []) {
      if (g.state === "pool") m.set(g.pool, "paid");
      else if (g.state === "wait" && !m.has(g.pool)) m.set(g.pool, "wait");
    }
  }
  return m;
}

/** 品名去掉前後重複的角色名（旁邊已經寫了） */
const plainName = (item) => item.name.split(" ").filter((w) => w && w !== item.series).join(" ") || item.name;
const SHORT = { sanx: "拉拉熊", blind: "盲盒", plush: "娃娃", mofusand: "" };

/** 現在的狀況一句話：有訂單就講訂單，沒有就請他去逛 */
function status() {
  const orders = mainOrders(), n = (s) => orders.filter((o) => o.status === s).length;
  const pooling = orders.filter((o) => o.status === "已付款" && o.groups?.some((g) => g.state === "pool")).length, unpaid = n("待付款"), arrived = n("已到貨"), ordered = n("已叫貨");
  const parts = [];
  if (pooling) parts.push(`${pooling} 張單在湊單中`);
  if (unpaid) parts.push(`${unpaid} 張等你付款`);
  if (arrived) parts.push(`${arrived} 張到台灣了`);
  if (ordered) parts.push(`${ordered} 張已經叫貨`);
  return parts.length ? { text: `你有 ${parts.slice(0, 2).join("、")}`, dot: unpaid ? "need" : pooling ? "run" : "ok", orders: true } : { text: "還沒有進行中的訂單，先逛逛新品", dot: "wait", orders: false };
}

function belt() {
  const mine = myPools();
  const open = poolsNow().filter((p) => p.kind !== "small" && p.pct < 100).sort((a, b) => b.pct - a.pct);
  const ids = [...new Set([...[...mine.keys()].filter((id) => mine.get(id) === "paid"), ...open.map((p) => p.id)])].slice(0, 3);
  return { hint: ids.some((id) => mine.get(id) === "paid") ? "第一組有你付款的單" : "湊滿約 NT$30,000 就向廠商叫貨", pools: ids.map((id) => pool(poolNow(id))).filter(Boolean), status: status() };
}

function wholesale() {
  const tier = liveTier(), now = Date.now();
  const all = listItems({ line: "jp", fold: true }), closing = closingSoon(9), fresh = freshItems("jp", 10), hot = hotItems("jp", 5), clr = clearance();
  const front = closing[0] || fresh[0];
  const week = all.filter((it) => now - it.added <= 7 * DAY), isWeek = week.length >= 3, recent = isWeek ? week : all.filter((it) => now - it.added <= 30 * DAY);
  const best = all.reduce((a, it) => Math.max(a, vipSave(it)), 0);
  const eg = best && (hot.find((it) => vipSave(it) === best) || all.find((it) => vipSave(it) === best && it !== front));
  const list = (xs) => xs.map((it) => card(it, { tier }));
  return {
    cover: front ? { ...card(front, { tier }), title: front.deadline ? "最快結單" : "最新上架", until: front.deadline || null, plain: plainName(front), under: `${front.series}・${front.boxed ? unitShort(front) : `${unitOf(front)} 個起`}`, unit: unitOf(front), have: cartQty(front.id) } : null,
    belt: belt(),
    total: all.length,
    cats: catsOf("jp").filter((c) => c.id !== "clr").map((c) => ({ id: c.id, name: SHORT[c.id] || c.name, shot: shot({ id: c.img.replace(/^.*\/|\.\w+$/g, ""), img: c.img }) })),
    closing: list(closing.slice(1, 5)),
    clr: clr.length ? { shot: shot(clr[0]), text: `混搭滿 ${CLR_MIN} 件就能買，不用湊單、不用會員。` } : null,
    fresh: { title: isWeek ? "這週新上架" : "最近新上架", n: recent.length, items: list(fresh) },
    hot: list(hot),
    vip: eg && (sells() || tier === "vip") ? { is: tier === "vip", shot: shot(eg), n: priceOf(eg, "vip"), was: priceOf(eg, "none"), title: tier === "vip" ? "你用的是 VIP 價" : "VIP 沒有門檻", text: tier === "vip" ? "每一個都有便宜，不用湊件數。" : "1 件也能下單，每一個都再便宜。", go: tier === "vip" ? "看我的會員" : "看會員方案" } : null,
  };
}

function proxy() {
  const items = listItems({ line: "daigou" }), by = { open: [], soon: [], closed: [] };
  for (const it of items) by[dgState(it)].push(it);
  by.open.sort((a, b) => (a.dg.closeAt || Infinity) - (b.dg.closeAt || Infinity));
  const front = by.open.find((it) => it.dg.mode !== "self" && shotRatio(it) < 0.9) || by.open[0] || by.soon[0] || items[0];
  const row = (state) => (it) => {
    const inCart = (it.dg?.variants || []).reduce((n, v) => n + cartQty(it.id, { variant: v.id }), 0), limit = dgLimitText(it);
    return { ...card(it, { hint: false }), state, how: it.dg?.mode === "self" ? "只收代購費，商品你自己在官網買" : "商品款，已含代買",
      openAt: state === "soon" && !it.quote ? it.dg.openAt || null : null, closeAt: state === "open" ? it.dg.closeAt || null : null,
      tags: [state === "open" && !it.dg.closeAt ? "開放中" : "", state === "soon" && it.quote ? "價格公布後開放" : "", limit && state !== "closed" ? limit : "", inCart ? `已選 ${inCart} 個` : ""].filter(Boolean) };
  };
  const perKg = shipFee({ kind: "intl", kg: 5 }) / 5, small = shipFee({ kind: "intl", kg: 1 }) - perKg;
  return {
    front: front ? card(front, { hint: false }) : null,
    open: by.open.map(row("open")), soon: by.soon.map(row("soon")), closed: by.closed.map(row("closed")),
    ways: [["誰下單", "我們替你下單、搶購", "你在官網下單，我們給教學和收件地址"], ["現在付", "商品款（已含代買）", "只付代購費"], ["你自己付", "沒有", "官網的商品款（刷卡）"], ["到貨後", "秤重補運費", "秤重補運費"], ["沒買到", "全額退", "照官網規定"]],
    fee: { buy: [["商品款", "現在付我們", "now"], ["代購費", "已含在商品款", "in"], ["運費", "到貨秤重後付", "later"]], self: [["商品款", "你在官網刷卡", "self"], ["代購費", "現在付我們", "now"], ["運費", "到貨秤重後付", "later"]],
      note: `運費到貨秤重後才知道：國際每公斤 ${nt(perKg)}（總重不到 5 公斤，每公斤多 ${nt(small)}），加上國內 7-11 賣貨便 ${nt(shipFee({ kind: "dom" }))}。` },
  };
}

function women() {
  const items = listItems({ line: "women", sort: "new" }), looks = listItems({ line: "women", sort: "hot" });
  const front = looks.find((it) => it.id === "w03") || looks.find((it) => !it.quote) || looks[0];
  return { min: WOMEN_MIN, front: front ? card(front, { hint: false }) : null, items: items.map((it) => ({ ...card(it), priced: !it.quote })) };
}

export function home({ line } = {}) {
  const at = lineOf(line || session.get().line).id, news = shopInfo().news || [];
  const base = { line: at, lines: LINES, ready: catalogReady(), missing: lineMissing(at), news: news.filter((n) => sells() || !pitchy(n.t)).map((n) => ({ d: n.d || "", t: n.t || "" })), wish: "許願給我們：想要什麼、大概幾個，找到了用 LINE 通知你。", jp: null, daigou: null, women: null };
  if (!base.ready) return base;
  if (at === "daigou") base.daigou = proxy(); else if (at === "women") base.women = women(); else base.jp = wholesale();
  return base;
}

export const homeActs = { line: ({ line }) => { setLine(line); } };
export { price };
