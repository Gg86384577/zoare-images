// ZOARÉ app — 伺服器給的訂單 → 畫面要的樣子（純函式）
//
// 伺服器（app-live.js）一家廠商給一組。有的廠商同時有日本、韓國、中國的貨，走法不一樣：
//   日本的跟大家湊單，湊滿才向日本叫貨；韓國、中國的不用湊單，付款後就從當地寄。
// 所以這裡照每一樣商品的出貨國再分一次，客人看到的「什麼時候寄出」才會對。
import { shipOf } from "./goods.js";
import { NO_DATE, poolLabels } from "../data/rules.js";

const WAITING = ["wait", "pool", "po"];
/** 訂單上記的到貨字樣 → 預購的出貨時間：ship 給人看的字、shipAt 那天的日期（只寫「預購」沒寫時間的，沒有日期） */
function markShip(l, now) {
  const s = l.eta ? shipOf(l.eta, now) : null;
  if (s) { l.ship = s.text; l.shipAt = s.at; } else if (/預購/.test(l.eta || "")) l.ship = NO_DATE;
}

/** 湊單組的名字跟商品頁寫的一樣（那一組已經沒有商品了，就自己縮短） */
const nameOf = (id, getPool) => getPool(id)?.label || poolLabels([id]).get(id);

export function fitOrder(o, getItem = () => null, getPool = () => null) {
  const order = { ...o, times: { ...o.times }, lines: o.lines.map((l) => ({ ...l })), groups: (o.groups || []).map((g) => ({ ...g })) };
  if (o.line === "daigou") return order;
  if (o.line === "women") { for (const l of order.lines) { l.grp = "women"; l.name = getItem(l.id)?.name || plainWomen(l.name); } for (const g of order.groups) if (g.state === "direct") g.origin = originIn(order.lines, getItem); return order; }

  const groups = [];
  for (const g of order.groups) if (/^(?:湊單組|少量)/.test(g.pool)) g.label = nameOf(g.pool, getPool);
  for (const g of order.groups) {
    const lines = order.lines.filter((l) => !l.plan && l.grp === g.pool);
    if (g.pool === "clr") { g.origin = originIn(lines, getItem); groups.push(g); continue; }
    for (const l of lines) markShip(l, o.at);
    const from = (l) => (["kr", "cn"].includes(l.org) ? l.org : l.org === "jp" ? "jp" : getItem(l.id)?.origin || "jp"), jp = lines.filter((l) => from(l) === "jp");
    if (jp.length || !lines.length) groups.push(g);
    for (const origin of ["kr", "cn"]) for (const pre of [false, true]) {
      const mine = lines.filter((l) => from(l) === origin && !!l.ship === pre);
      if (!mine.length) continue;
      const waiting = WAITING.includes(g.state), one = { label: "", pct: 100, state: waiting ? "direct" : g.state, origin, ...(waiting ? (g.state === "po" ? { po: g.at } : {}) : { at: g.at, track: g.track }), ...(pre ? { ship: mine[0].ship, ...(mine[0].shipAt ? { shipAt: Math.max(...mine.map((l) => l.shipAt || 0)) } : {}) } : {}) };
      // 不同廠商、走到同一步的合成一組；走得不一樣的分開
      const same = groups.find((x) => x.origin === origin && !!x.ship === pre && x.state === one.state && (x.at || 0) === (one.at || 0) && (x.po || 0) === (one.po || 0));
      const id = same?.pool || `direct-${origin}${pre ? "-pre" : ""}${groups.filter((x) => x.origin === origin && !!x.ship === pre).length || ""}`;
      if (!same) groups.push({ pool: id, ...one });
      for (const l of mine) l.grp = id;
    }
  }
  order.groups = groups;
  return order;
}

/** 女裝的訂單把顏色、代號、尺寸都寫在品名裡；畫面上另外有一行寫顏色和尺寸，品名只留款式 */
const plainWomen = (name) => String(name || "").replace(/^韓系女裝\s*/, "").replace(/(?:（[^（）]*）)?\s*[A-Z]\d+・尺寸.*$/, "") || String(name || "");

/** 這幾樣是不是同一國出貨的（有兩國以上就不寫） */
function originIn(lines, getItem) {
  const all = new Set(lines.map((l) => l.org || getItem(l.id)?.origin).filter(Boolean));
  return all.size === 1 ? [...all][0] : undefined;
}

/* ------------------------------------------------------------------ 送單：畫面上的一列 → 伺服器要的一列 */

export const PLAN_KEY = { vip: "MEMBER|VIP", gen: "MEMBER|GEN", "pack-week": "PACK|WEEK", "pack-month": "PACK|MONTH" };
/** 「米白・M」→ [顏色, 尺寸]（顏色本身可能有「・」，所以從最後一個切） */
export const splitVariant = (v) => { const i = String(v || "").lastIndexOf("・"); return i < 0 ? [String(v || ""), ""] : [v.slice(0, i), v.slice(i + 1)]; };

export function sendLine(l) {
  if (l.plan) return { k: PLAN_KEY[l.plan.id], q: 1 };
  if (l.item.line === "women") { const [color, size] = splitVariant(l.variant); return { k: l.item.keys?.[color], v: size, q: l.qty }; }
  return { k: l.item.id + (l.small ? "|S" : ""), q: l.qty };
}

/** 查得到代號才送得出去；回傳還沒辦法下單的那幾列（女裝的顏色對不到代號時） */
export const cannotSend = (rows) => rows.filter((l) => !sendLine(l).k);

/* ------------------------------------------------------------------ 剛改過的訂單 */

const STEP = ["待付款", "已回報匯款", "已付款", "已叫貨", "已到貨", "已出貨"];
/**
 * 剛送出、剛改過的訂單，伺服器有時要過一下子才查得到最新的樣子。
 * 這段時間先用手上這一份，畫面才不會「剛回報付款，又變回待付款」、「剛下的單不見了」。
 * recent：Map 單號 → { order, until 留到什麼時候 }；過了時間的會順便清掉，之後都聽伺服器的。
 */
export function mergeRecent(list, recent, now) {
  for (const [id, r] of recent) if (now >= r.until) recent.delete(id);
  const behind = (o, mine) => o.status !== "已取消" && (mine.status === "已取消" || STEP.indexOf(o.status) < STEP.indexOf(mine.status) || (o.status === mine.status && !!mine.ship && o.ship !== mine.ship));
  const out = list.map((o) => { const r = recent.get(o.id); return r && behind(o, r.order) ? r.order : o; }), seen = new Set(list.map((o) => o.id));
  for (const [id, r] of recent) if (!seen.has(id)) out.push(r.order);
  return out.sort((a, b) => b.at - a.at);
}
