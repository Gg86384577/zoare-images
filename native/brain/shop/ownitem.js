// 我自己的商品：加一個、改一個、刪掉。填到一半的東西放在手機的畫面上，這裡負責三件事：一開始長怎樣、填到現在客人會看到什麼、存。
// 規則和字是網頁版那一份（app/js/seller/ownitem.js、sizeform.js）。進貨價只有自己看得到。
import { nt } from "../../../app/js/core/format.js";
import { toast } from "../../../app/js/core/sheet.js";
import { applyFormula } from "../../../app/js/data/formula.js";
import { WHERE, copyIsClean } from "../../../app/js/data/copy.js";
import { isLive } from "../../../app/js/data/session.js";
import { LIMIT, getFormula, getOwn, newOwnId, picOf } from "../../../app/js/data/seller.js";
import { BLANK, DESC_WARN, SHIP, addWords, cardSay, dropItem, dropItemSay, gainSay, keepSay, kindsSay, saveItem, savedSay } from "../../../app/js/seller/ownitem.js";
import { OWN_CATS, tileOf } from "../../../app/js/seller/tile.js";
import { artSrc } from "../svg.js";
import { mine } from "../mine.js";
import { light } from "./card.js";
import { tag } from "./mallkit.js";
import { formChart, formSize, typedOf } from "./listing.js";

// 還沒存的新商品先留一個代號：沒照片的小卡照代號和名字挑顏色，先留好，存之前之後才會是同一張
const next = mine(() => ({ id: newOwnId() }));

/** 一開始的樣子。id 空的＝新的 */
export function ownForm({ id = "" } = {}) {
  const had = id ? getOwn(id) : null, d = had || { ...BLANK, id: next().id }, photo = had ? picOf(had.id) : "";
  if (id && !had) return { gone: true, it: null };
  const draft = {
    id: d.id, name: d.name, price: d.price ? String(d.price) : "", cost: d.cost ? String(d.cost) : "", kind: d.kind, from: d.from, shipText: d.shipText || "", desc: d.desc || "", cat: d.cat, colors: d.colors || [], sizes: d.sizes || [], material: d.material || "",
    wear: !!d.chart || (!d.size && d.cat === "衣服"), stock: d.stock ?? null, ...typedOf(d),
  };
  return { gone: false, it: {
    isNew: !had, title: had ? "改商品" : "加我自己的商品", save: had ? "存起來" : "存好並上架", draft, say: ownSay(draft),
    pic: photo ? light(photo) : null, cats: OWN_CATS, wheres: Object.entries(WHERE).map(([k, name]) => ({ id: k, name })), ships: SHIP,
    max: { name: LIMIT.ownName, desc: LIMIT.ownDesc, ship: LIMIT.ownShip, material: LIMIT.ownMaterial, kinds: LIMIT.ownKinds, qty: LIMIT.qty },
    note: `沒有照片也可以，先用這張小卡。${isLive() ? "放了照片，客人點你的連結就看得到。" : "照片只存在這台裝置。"}`,
    drop: had ? { title: `刪掉「${had.name}」？`, text: dropItemSay(had.id), yes: "刪掉", no: "先不要" } : null,
  } };
}

const shaped = (d) => ({ ...d, size: formSize(d), chart: formChart(d) });
/** 填到現在：客人會看到什麼、賺多少、要提醒什麼 */
export function ownSay(args = {}) {
  const d = shaped({ ...BLANK, stock: null, wear: false, dims: {}, cols: [], cells: {}, ...args }), c = cardSay(d), g = gainSay(Number(d.price) || 0, Number(d.cost) || 0);
  return {
    tag: tag({ own: true, stock: d.kind, origin: d.from }), when: c.when, left: c.left, ship: c.ship, gain: { title: g.title, sub: g.sub, n: g.n, bad: g.bad }, canAsk: Number(d.cost) > 0,
    warn: copyIsClean(`${d.name}\n${d.desc}`) ? null : DESC_WARN, keep: keepSay(d, d.wear), colors: kindsSay(d.colors.length), sizes: kindsSay(d.sizes.length), tile: { src: light(artSrc(tileOf(d))), cut: false, r: 1, pg: "pink" },
  };
}

export const ownActs = {
  /** 顏色、尺寸：打一個加一個，用頓號隔開可以一次加好幾個 */
  ownWords: ({ list = [], typed = "" }) => ({ list: addWords(list, typed) }),
  /** 用公式算售價：只是幫忙算一個數字 */
  ownPrice: ({ formula, cost = 0 }) => { const { price } = applyFormula(getFormula(formula), { cost }); return { price, text: `售價填好了：${nt(price)}` }; },
  /** 存。typed＝打了字還沒按「加上」的，一起收進來；pic：不給＝照片沒動、空的＝拿掉、有字＝換成這張 */
  ownSave: ({ isNew = false, pic, colorsTyped = "", sizesTyped = "", ...args }) => {
    if (!isNew && !getOwn(args.id)) return { ok: false, field: "", text: "這個商品已經刪掉了" };
    const { dims, cols, cells, wear, ...d } = shaped({ ...args, colors: addWords(args.colors || [], colorsTyped), sizes: addWords(args.sizes || [], sizesTyped) });
    let did;
    try { did = saveItem({ ...(isNew ? BLANK : getOwn(d.id)), ...d, stock: d.stock ?? null }, { pic: pic === undefined || pic === null ? picOf(d.id) : pic, wear: !!wear, isNew }); }
    catch (e) { return { ok: false, field: e.field || "name", text: e.message }; }
    if (isNew) next().id = newOwnId();
    toast(savedSay(did.own, isNew, did.put), did.put.ok ? { icon: "check" } : { icon: "alert", ms: 5200 });
    return { ok: true, field: "", text: "" };
  },
  ownDrop: ({ id }) => { if (getOwn(id)) { const back = dropItem(id); toast("刪掉了", { icon: "trash", action: "復原", onAction: back, ms: 5200 }); } return null; },
};
