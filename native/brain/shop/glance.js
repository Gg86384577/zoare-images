// 小工具看的那一份：我的貨走到哪、快要結單的有哪些。app 離開畫面的時候存一份（Shared/Keeper.swift），小工具只負責畫。
// 放在桌面、鎖定畫面上，旁邊的人也看得到：我的訂單不寫金額、不寫訂單編號。
// 存好以後會放一陣子才更新：只寫日期和做到哪一步，不寫「還有幾天」這種放著就不對的。結單的倒數是 iPhone 自己在跳的。
import { LIVE } from "../../../app/js/config.js";
import { closingSoon, catalogAge, reloadCatalog } from "../../../app/js/data/catalog.js";
import { isLive, liveTier } from "../../../app/js/data/session.js";
import { goodsNow, goodsOf, leftSay, qtyOf, unpaidSay } from "../../../app/js/shop/mygoods.js";
import { colors, mark, minute } from "../slate.js";
import { pic, price, routeOf } from "./card.js";

const ROWS = 6, SOON = 9;                      // 我的貨最多列幾批；快結單多給幾個，前面的時間到了後面的自己補上來
const isDate = (s) => /^[\d/–]+$/.test(s);

/** out：登出了。只留顏色，上一個人的東西一樣都不留 */
export function glance({ out = false } = {}) {
  const base = { at: minute(), demo: !isLive(), out, theme: colors("shop") };
  if (out) return { ...base, todo: 0, more: 0, any: false, rows: [], soon: [], shots: {} };
  const shots = {}, keep = (x) => { const s = pic(x); if (!s.src) return ""; const k = mark(s.src); shots[k] = s; return k; };
  const pics = (lines) => goodsOf(lines).slice(0, 3).map(keep).filter(Boolean);
  const g = goodsNow(), tier = liveTier(), row = (x) => ({ pct: null, date: false, need: false, ...x });
  const ship = (t) => row({ key: t.id, order: t.order.id, need: t.step === "ask", tag: t.tag, title: t.when, date: isDate(t.when), sub: t.step === "ask" ? t.why : [t.label, qtyOf(t.lines)].filter(Boolean).join("・"), lines: t.lines });
  const rows = [
    ...g.ships.filter((t) => t.step === "ask").map(ship),
    ...g.unpaid.map((o) => row({ key: o.id, order: o.id, need: true, tag: "下單了", title: "等你付款", sub: unpaidSay(o), lines: o.lines })),
    ...g.ships.filter((t) => !["ask", "sent"].includes(t.step)).map(ship),
    // 同一組有好幾張單：點下去看全部還在處理的
    ...g.pools.map((p) => row({ key: p.pool, order: p.orders.length > 1 ? "" : p.orders[0].id, tag: p.label, title: `${p.pct}%`, sub: leftSay(p.pct, p.nth), pct: p.pct, lines: p.lines })),
    ...g.ships.filter((t) => t.step === "sent").map(ship),
  ];
  return {
    ...base, todo: rows.filter((r) => r.need).length, more: Math.max(0, rows.length - ROWS), any: g.any,
    rows: rows.slice(0, ROWS).map(({ lines, ...r }) => ({ ...r, shots: pics(lines) })),          // 照片只存看得到的這幾批
    soon: closingSoon(SOON).map((it) => { const p = price(it, { tier, hint: false }); return { id: it.id, route: routeOf(it), name: it.name, series: it.series || "", n: p.n, words: p.words, end: it.deadline, shot: keep(it) }; }), shots,
  };
}

/** 小工具點下去的連結（zoare://open?at=order&id=…）→ 打開哪一頁。只會打開頁面：別的 app、網頁也叫得出這種連結。不是這種連結就是 undefined */
const AT = {
  order: (id) => (id ? { route: "order", params: { id } } : { route: "orders", params: { status: "doing" } }),
  closing: () => ({ route: "browse", params: { line: "jp", sort: "closing" } }),
  me: () => ({ route: "me", params: {} }),
};
export function glanceTo(query) {
  const q = new URLSearchParams(String(query || "")), at = q.get("at"), id = q.get("id") || "";
  return at && Object.hasOwn(AT, at) ? AT[at](/^[A-Za-z0-9_-]{1,40}$/.test(id) ? id : "") : undefined;
}

/** iPhone 讓 app 在背後看一下：訂單每次都問，商品三小時問一次就好（那一包比較大）。最多等 18 秒，iPhone 給的時間不長 */
const HEAVY = 3 * 3600e3, WAIT = 18e3;
export async function glanceSync() {
  if (!LIVE) return true;
  const { refresh } = await import("../../../app/js/live/shop.js"), jobs = [refresh(), ...(catalogAge() > HEAVY ? [reloadCatalog()] : [])];
  return Promise.race([Promise.allSettled(jobs).then(() => true), new Promise((ok) => setTimeout(() => ok(false), WAIT))]);
}
