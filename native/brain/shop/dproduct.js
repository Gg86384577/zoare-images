// 代購商品頁。Swift 給「怎麼買、每個款式選了幾個」，這裡回整頁要寫的字；每人限幾個、還能買幾個、要付多少都用網頁版那一份規則。
import { getItem, listItems } from "../../../app/js/data/catalog.js";
import { dgCost, dgState, dgRules } from "../../../app/js/data/rules.js";
import { modeOpen, modesOf, roomOf, totalRoomOf, variantSay, costOf, dgSteps, dgCta, dgPriceSay, stateName, dgRows, DG_ASK } from "../../../app/js/shop/dproduct.js";
import { card } from "./card.js";
import { headOf, row } from "./product.js";
import { sizeBlock, specRows } from "./size.js";

export function dproduct({ id, mode: want = "", picks = {}, fresh = true } = {}) {
  const item = getItem(id);
  if (!item || item.line !== "daigou" || !item.dg?.variants?.length) return { gone: "這個代購可能已經結束了。" };
  const dg = item.dg, state = dgState(item), open = state === "open", vs = dg.variants, multi = vs.length > 1, all = totalRoomOf(item);
  const modes = modesOf(item), both = modes.every((m) => modeOpen(item, m.id)), mode = both && modes.some((m) => m.id === want) ? want : dg.mode;
  // 每個款式選了幾個：剛進來、只有一款的先幫他選 1 個；之後照 Swift 給的，超過能買的就收回來
  const picked = new Map(vs.map((v) => [v.id, 0]));
  let used = 0;
  for (const v of vs) { const n = fresh ? (!multi && open ? 1 : 0) : Number(picks[v.id]) || 0, ok = Math.max(0, Math.min(n, roomOf(item, v), all - used)); picked.set(v.id, ok); used += ok; }
  const cost = costOf(item, mode, picked), cta = dgCta(item, mode, picked), size = sizeBlock(item), specs = specRows(item).filter(([k]) => k !== "尺寸"), [b, t] = dgPriceSay(mode), head = headOf(item);
  return {
    gone: null, ...head, state, stateName: stateName(state), until: open && dg.closeAt ? { at: dg.closeAt, word: "結單" } : state === "soon" && dg.openAt ? { at: dg.openAt, word: "開放" } : null,
    price: item.quote ? null : dgCost(item, vs[0].id, mode, 1).total, fee: mode === "self" && !item.quote ? "代購費" : null, priceSay: item.quote ? null : { b, t },
    rows: [...dgRows(item).map(([k, bold, v, down]) => row(k, bold, down ? `\n${v}` : v)), size ? row("尺寸", "", size.text) : specs.some(([k]) => k === "容量") ? null : { k: "尺寸", b: null, v: "官方還沒提供", ask: true }, ...(size ? [] : specs.map(([k, v]) => row(k, "", v))), row("取貨", "", "7-11 賣貨便，到店取貨")].filter(Boolean),
    size, ask: { title: "用 LINE 問尺寸", lead: DG_ASK, message: `想問尺寸：${item.name}`, zone: "daigou" },
    mode, modes: both ? modes : [modes.find((m) => m.id === dg.mode)], modeTitle: both ? "這款怎麼買" : modes.find((m) => m.id === dg.mode).name, note: dg.note || null,
    variants: multi ? vs.map((v) => { const say = variantSay(item, v), room = roomOf(item, v), n = picked.get(v.id), top = Math.min(room, all - used + n); return { id: v.id, name: v.name, img: v.img || null, at: v.img ? head.shots.findIndex((x) => x.src === v.img) : -1, note: say.note, full: say.full, n, step: open && Math.min(room, all) > 0, plus: n < top, most: n < room && dg.totalLimit ? `這個商品每人最多 ${dg.totalLimit} 個` : `這一款最多選 ${room} 個`, tag: say.tag, lit: open && say.have > 0 }; }) : null,
    varSub: vs[0].img ? "點小圖可以看那一款的照片" : null,
    // 只有一款的：數量在最下面那一條選
    one: !multi && open && Math.min(roomOf(item, vs[0]), all) > 0 ? { id: vs[0].id, n: picked.get(vs[0].id), minus: picked.get(vs[0].id) > 1, plus: picked.get(vs[0].id) < Math.min(roomOf(item, vs[0]), all) } : null,
    picks: Object.fromEntries(picked),
    cost: item.quote ? null : { sub: cost.sub, parts: cost.parts.map((p) => ({ title: p.title, n: p.n ?? null, about: !!p.about, word: p.word, text: p.text, main: !!p.main })), note: cost.note },
    steps: dgSteps(mode), rules: dg.rules?.length ? dgRules(item) : [],
    more: listItems({ line: "daigou" }).filter((x) => x.id !== item.id && dgState(x) !== "closed").slice(0, 12).map((x) => card(x)),
    back: state === "closed" ? "看其他開放中的代購" : null,
    // go＝還沒選，按了帶他去選；bare＝這時候只剩一顆按鈕，上面那行先收起來
    cta: { ok: cta.ok, go: !!cta.go, bare: open && !cta.n, sum: cta.sum, lead: open ? "現在先付" : "每個", note: cta.note, label: cta.label },
  };
}
