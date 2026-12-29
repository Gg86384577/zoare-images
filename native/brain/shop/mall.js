// 我的商城（分頁第一層）：還不能開 → 說明；還沒開店 → 三步開店；開好了 → 自己的店。
// 規則、會變的那幾句話都是網頁版那一份（app/js/seller/mall.js、gate.js、kit.js、movein.js、linkbox.js）。
import { nt } from "../../../app/js/core/format.js";
import { choicesOf } from "../../../app/js/data/prefs.js";
import { applyFormula, formulaText } from "../../../app/js/data/formula.js";
import { canMall, cartQty, isLive, setTier } from "../../../app/js/data/session.js";
import { LIMIT, canList, costOf, listMany, listOne, listingOf, listingsView, ownItems, readyItems, rollup, rollupToCart, seedSeller, seller, setupStore, stats, toggleListing, updateStore, waitingItems } from "../../../app/js/data/seller.js";
import { doneLost, everOut, lostOrders, mallsync } from "../../../app/js/data/mallsync.js";
import { needText, opOf, sampleItems, tellNow } from "../../../app/js/seller/kit.js";
import { MODE_HINT, OTHER_SAY, STEPS, awaySay, bornSay, cartSay, cutSay, emptySay, keptSay, listSay, openSay, rowSay } from "../../../app/js/seller/mall.js";
import { SAMPLE_STORE, WHAT } from "../../../app/js/seller/gate.js";
import { MOVE_WAIT, moveAsk, moveFail } from "../../../app/js/seller/movein.js";
import { TAKE, takeIt } from "../../../app/js/seller/linkbox.js";
import { sells } from "../../../app/js/data/sells.js";
import { switchSay } from "../../../app/js/seller/listing.js";
import { DEFAULT_LOOK, PRESETS, presetOf, withPreset } from "../../../app/js/seller/looks.js";
import { titleSize } from "../../../app/js/shop/product.js";
import { toast } from "../../../app/js/core/sheet.js";
import { mine } from "../mine.js";
import { face } from "./face.js";
import { phrase, shot } from "./card.js";
import { gain, guide, heldOf, lockOf, plat, platsOf, shopRoute, thing } from "./mallkit.js";

/** 縮小的店面有多寬（店裡是照 390 寬排的，縮成 0.31） */
const MINI = 121;

/* ---------- 開好了：自己的店 ---------- */

const rowOf = (v) => {
  const { item, listing, paused, room } = v, back = paused && paused.code !== "missing" ? (paused.code === "unpaid" ? { text: "看訂單", name: "order", id: paused.orderId } : { text: "去叫貨", ...(shopRoute(item) || { name: "product", id: item.id }) }) : null;
  return { id: listing.id, ...thing(item), price: v.price, gain: gain(v, false), on: listing.on, off: !listing.on || !!paused, paused: paused ? { why: paused.why, go: back } : null, plats: platsOf(listing.platforms), room: rowSay(v), warn: !!room.over };
};
function needOf(roll) {
  const lacking = roll.byItem.filter((r) => r.more > 0), jp = lacking.filter((r) => r.item.line === "jp" && r.box > 0);
  if (!lacking.length) return null;
  const done = jp.length > 0 && jp.every((r) => cartQty(r.item.id) >= r.box);
  return {
    title: `還要再叫 ${roll.more} 件`, text: "客人喊的比你手上多，只補不夠的",
    rows: lacking.map((r) => ({ id: r.listing.id, ...thing(r.item), text: `喊了 ${r.qty} 件，你有 ${r.room.have - r.room.sold} 件`, more: needText(r).more || null, n: r.item.line === "jp" ? r.more : null, go: r.item.line === "jp" ? null : shopRoute(r.item) })),
    cart: jp.length ? { done, text: done ? "已經在購物車了，去結帳" : `把不夠的 ${jp.length} 款加進購物車` } : null,
  };
}
function shopOf(w) {
  const s = seller.get(), st = stats(), views = listingsView(), goods = readyItems(), todo = goods.filter((it) => !listingOf(it.id)), waiting = waitingItems(), own = ownItems().length, sync = mallsync.get();
  const fresh = !goods.length && !views.length && !waiting.length;      // 還沒叫過貨，也沒放自己的商品
  const tool = (id, icon, page, title, text, route, params = {}) => ({ id, icon, page, title, text, route, params });
  return {
    name: s.store.name, size: titleSize(s.store.name, Math.min(w, 480) - 40 - MINI - 16), line: s.store.lineId ? `LINE ${s.store.lineId}` : "還沒填 LINE ID", open: s.store.open, word: s.store.open ? "營業中" : "休息中", face: face({ most: 4 }),
    nums: fresh ? null : { on: st.on, pieces: st.pieces, profit: st.profit }, guide: fresh ? guide() : null, cta: fresh ? null : todo.length ? `上架叫過的貨（還有 ${todo.length} 款）` : "上架商品",
    other: sync.other ? { ...OTHER_SAY, take: TAKE } : null,
    tools: [
      tool("plus", "chat", "lemon", "整理喊單", st.pieces ? `已記 ${st.pieces} 件` : "貼上留言", "plusone"),
      tool("math", "calc", "sky", "我的公式", `${s.formulas.length} 個公式`, "formulas"),
      tool("own", "box", "alt", "自己的商品", own ? `${own} 款` : "放上自己的貨", "library", { zone: "own" }),
      tool("look", "store", "pink", "裝潢店面", "招牌、顏色", "decorate"),
      tool("set", "sliders", "cover", "商城設定", "取貨、運費", "mallset"),
      tool("share", "share", "lemon", "分享店面", "連結丟給客人", "storefront", { share: true }),
    ],
    news: sync.news ? { title: `${sync.news} 張新訂單`, text: "客人從連結下的，有留聯絡方式" } : null,
    cut: sync.pubCut ? (([title, text]) => ({ title, text }))(cutSay(sync.pubCut, sync.pubMax)) : null,
    need: needOf(rollup()),
    wait: waiting.length ? { title: `${waiting.length} 款等付款確認`, text: "確認後就能上架", shots: waiting.slice(0, 24).map(shot), order: canList(waiting[0]).orderId || "" } : null,
    list: fresh ? null : { sub: views.length ? listSay(st) : "", rows: views.map(rowOf), none: views.length ? null : emptySay(goods.length) },
  };
}

/** 還不能開的人看的那一頁；可以開就是 null */
function gateOf() {
  const lock = lockOf();
  return lock && { title: lock.say.title, sub: phrase(lock.say.sub), part: lock.say.part, text: lock.say.text, go: lock.say.go || null, held: lock.held, what: (sells() || lock.had ? WHAT : []).map(([icon, title, text]) => ({ icon, title, text })), demo: !isLive(), face: face({ from: lock.had ? "now" : "gate", most: 4 }) };
}
export const lock = () => ({ gate: gateOf() });
/** w＝螢幕多寬（店名要縮到多小） */
export function mall({ w = 390 } = {}) {
  const gate = gateOf();
  return { gate, shop: !gate && seller.get().store.name ? shopOf(w) : null };
}

/* ---------- 開店三步 ---------- */

/** 現在選的樣子：preset 整套、color 另外挑的顏色 */
const lookFor = (base, preset, color) => { const look = preset ? withPreset(base, preset) : base; return color ? { ...look, color } : look; };
/** 一鍵換風格那一排小店面。from＝new 還沒開店｜now 裝潢自己的店；last＝剛剛點的是哪一套（換了顏色還是同一套） */
export function looks({ from = "now", preset = "", color = "", name = "" } = {}) {
  const base = from === "new" ? DEFAULT_LOOK : seller.get().look, now = lookFor(base, preset, color), was = PRESETS.find((p) => p.id === preset), at = presetOf(now) || (was && was.style === now.style ? preset : "");
  return { at, color: now.color, list: PRESETS.map((p) => ({ id: p.id, name: p.name, note: p.note, face: face({ from, preset: p.id, name, peek: true, color: p.id === at ? now.color : "" }) })) };
}
/** 開店三步要的東西。name、preset、color＝填到現在的樣子（右上角的小店面照這個畫）；formula 選了哪個公式、platforms 在哪些平台賣（null＝還沒動過） */
export function mallStart({ name = "", preset = "", color = "", formula = "", platforms = null } = {}) {
  const s = seller.get(), f = s.formulas.find((x) => x.id === formula) || s.formulas[0], xs = sampleItems(), it = xs[1] || xs[0], on = platforms || s.platforms.filter((p) => p.on).map((p) => p.id), lost = lostOrders(), n = lost.reduce((a, o) => a + o.qty, 0), kept = keptSay(n);
  const r = it ? applyFormula(f, { cost: costOf(it) }) : null;
  return {
    steps: STEPS, max: { name: LIMIT.name, line: LIMIT.lineId }, colors: choicesOf("shop"), formula: f.id, face: face({ from: "new", name: name.trim(), preset, color, most: 4 }),
    formulas: s.formulas.map((x) => ({ id: x.id, op: opOf(x), name: x.name, text: `${formulaText(x)}・${MODE_HINT[x.mode]}` })),
    sample: r ? { ...thing(it), price: r.price, gain: gain(r, false), cost: `進貨價 ${nt(costOf(it))}` } : null,
    plats: s.platforms.map((p) => ({ ...plat(p), on: on.includes(p.id) })), kept: n ? { title: kept.title, text: kept.text, held: heldOf(null, lost, kept.foot) } : null, demo: !isLive(),
  };
}

/* ---------- 做事 ---------- */

const parcelOf = mine(() => ({ put: null }));        // 搬過來的那一包：先問過他要不要換掉，才放進來
const livemall = () => import("../../../app/js/live/mall.js");
export const mallActs = {
  /** 打開「我的商城」：接上伺服器，收客人從連結下的單。回傳他的店是不是在另一支手機 */
  mallAwake: async ({ full = false } = {}) => {
    if (!isLive()) return { away: null };
    const m = await livemall(), had = !!seller.get().store.name;
    if (canMall() && had) m.start();
    if (had || everOut()) await m.sync(full ? { full: true } : undefined).catch(() => {});
    const name = had ? "" : await m.elsewhere().catch(() => "");
    return { away: name ? awaySay(name) : null };
  },
  mallOpen: ({ open }) => { updateStore({ open: !!open }); tellNow(!!open); return { text: openSay(!!open) }; },
  openShop: ({ name = "", lineId = "", formula = "", platforms = [], preset = "", color = "" }) => {
    setupStore({ name, lineId, presetId: formula || seller.get().formulas[0].id, platformIds: platforms, look: lookFor(DEFAULT_LOOK, preset, color) });
    const goods = readyItems();
    return { name: seller.get().store.name, ...bornSay(seller.get().store.name, goods.length), n: goods.length, shots: goods.slice(0, 5).map(shot) };
  },
  /** 示範：看一家虛構的店｜用 VIP 身分看看 */
  demoMall: () => { if (!isLive()) seedSeller(); return null; },
  demoVip: () => { if (isLive()) return null; setTier("vip"); return { text: "示範：已經切成 VIP。到「我的」可以切回來" }; },
  /** 叫過的貨一次全部上架 */
  listAll: ({ ids } = {}) => {
    const n = listMany(ids || readyItems().map((it) => it.id));
    return { text: `${n} 款都上架了，售價照你的公式算`, n };
  },
  listOne: ({ id }) => { listOne(id); return null; },
  listToggle: ({ id }) => { const r = toggleListing(id); return { on: !!r.on, why: r.why || null, say: r.ok ? switchSay(!!r.on) : null }; },
  /** 把不夠的加進購物車 */
  mallCart: () => { const { added, lack } = rollupToCart(); return { text: cartSay({ added, lack }), warn: !!lack }; },
  /** 客人看到的換成這支手機上的這一份 */
  takeOver: () => takeIt(),
  /** 把別支手機的那一份搬過來。這裡已經有店的，先回一句要不要換掉（ask），yes 才真的換 */
  bringHere: async ({ yes = false } = {}) => {
    const box = parcelOf();
    try {
      if (!yes || !box.put) box.put = await (await import("../../../app/js/live/shop.js")).moveHere();
      if (!box.put) return { ok: false, text: MOVE_WAIT, icon: "hourglass", ask: null };
      const had = seller.get().store.name;
      if (had && !yes) return { ok: false, text: "", icon: "", ask: moveAsk(had) };
      const text = box.put(!!had);
      box.put = null;
      return { ok: true, text: text || "搬好了", icon: "check", ask: null };
    } catch (e) { box.put = null; return { ok: false, text: moveFail(e), icon: "alert", ask: null }; }
  },
  /** 商品下架之後客人才下的單：處理好了收起來，可以復原 */
  lostDone: ({ id }) => { const o = lostOrders().find((x) => (x.row || x.id) === id); if (!o) return null; const back = doneLost(o); toast("收起來了", { icon: "check", action: "復原", onAction: back, ms: 4200 }); return null; },
};
