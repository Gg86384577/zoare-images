// 我的公式：試算、每個公式、貨源 × 平台對照表；編輯公式；選公式、改手續費、「售價怎麼算的」三張面板。
// 算法、字都是網頁版那一份（app/js/data/formula.js、app/js/seller/formulas.js、formula.js、kit.js）。
import { nt, stick } from "../../../app/js/core/format.js";
import { listItems } from "../../../app/js/data/catalog.js";
import { badgeFor } from "../../../app/js/data/copy.js";
import { MODES, ROUNDS, applyFormula, formulaText, sourceOf } from "../../../app/js/data/formula.js";
import { costOf, getFormula, getListing, getPlatform, itemOf, listingOf, platformsOn, quote, removeFormula, saveFormula, seller, setListingFormula, setPlatform, setSourceFormula } from "../../../app/js/data/seller.js";
import { feeExample, ntNum, opOf, resultRows, sampleItems, shortWarn, sourceNameOf, stepsOf, sumSay } from "../../../app/js/seller/kit.js";
import { COSTS, gainSay, opText, platSay, usedSay } from "../../../app/js/seller/formulas.js";
import { DIAL, SIZE, START, dialSay, dropSay, listedWith, marksOf, savedSay, usingSay } from "../../../app/js/seller/formula.js";
import { phrase } from "./card.js";
import { gain, plat, tag, thing } from "./mallkit.js";

/* ---------- 我的公式 ---------- */

export function formulas({ cost = 300 } = {}) {
  const s = seller.get(), at = COSTS.includes(cost) ? cost : 300, src = s.sources[0], f = getFormula(src.formulaId), ps = platformsOn(), p = ps.find((x) => x.feePct || x.feeFix) || ps[0];
  const base = applyFormula(f, { cost: at }), fin = p ? applyFormula(f, { cost: at, platform: p }) : null;
  return {
    costs: COSTS, at, price: base.price, plat: fin ? { title: `在${p.name}賣`, text: platSay(p, fin), price: fin.price } : null,
    lines: [["進貨價", nt(at)], [`${src.name}套「${f.name}」`, opText(f)], ["收尾數", ROUNDS[f.round]?.name || ROUNDS.none.name]].map(([k, v]) => ({ k, v })),
    title: `${s.formulas.length} 個公式`, sub: `右邊是進貨價 ${nt(at)} 套上去的樣子`,
    rows: s.formulas.map((x) => { const r = applyFormula(x, { cost: at }); return { id: x.id, op: opOf(x), name: x.name, text: phrase(`${formulaText(x)}${x.minProfit ? `，至少賺 ${nt(x.minProfit)}` : ""}`), used: phrase(usedSay(s.sources.filter((y) => y.formulaId === x.id))), price: r.price, gain: gain(r, false) }; }),
    table: ps.length ? { plats: ps.map((x) => ({ ...plat(x), paid: !!(x.feePct || x.feeFix) })), rows: s.sources.map((x) => { const y = getFormula(x.formulaId); return { id: x.id, name: x.name, formula: y.name, cells: ps.map((z) => { const r = applyFormula(y, { cost: at, platform: z }); return { price: ntNum(r.price), gain: gainSay(r), warn: !!r.warn, bad: r.profit <= 0 }; }) }; }) } : null,
    off: s.platforms.filter((x) => !x.on).map(plat),
  };
}

/* ---------- 編輯公式 ---------- */

/** id＝new 是新的。其他欄位是他改到一半的（沒給就用存好的）；vals 記著每種算法調到多少，換來換去不會不見 */
export function formula({ id = "new", name = null, mode = "", value = null, round = "", minProfit = null, vals = {} } = {}) {
  const s = seller.get(), isNew = id === "new", saved = isNew ? null : s.formulas.find((f) => f.id === id);
  if (!isNew && !saved) return { gone: true, it: null };
  const was = saved || { name: "", mode: "times", value: START.times, round: "end9", minProfit: 0 }, m = mode || was.mode, kept = { ...START, [was.mode]: was.value, ...vals };
  const f = { name: name ?? was.name, mode: m, value: value ?? kept[m], round: round || was.round, minProfit: (minProfit ?? was.minProfit) || undefined }, lim = MODES[m], xs = sampleItems(), mid = xs[Math.min(1, xs.length - 1)];
  const calc = (it) => applyFormula(f, { cost: costOf(it) }), r = mid ? calc(mid) : null, [from, to] = ROUNDS[f.round].hint.split(" → ").map(Number), used = saved ? listedWith(saved.id) : 0, by = saved ? s.sources.filter((x) => x.formulaId === saved.id) : [], rest = saved ? s.formulas.filter((x) => x.id !== saved.id) : [];
  return { gone: false, it: {
    isNew, name: f.name, mode: m, value: f.value, round: f.round, minProfit: f.minProfit || 0, vals: { ...kept, [m]: f.value }, text: formulaText(f),
    modes: Object.entries(MODES).map(([k, x]) => ({ id: k, name: x.name, text: phrase(x.hint.replace("幾 %", "幾\u00a0%")) })), min: lim.min, max: lim.max, step: lim.step, label: DIAL[m], marks: marksOf(m), say: dialSay(m, f.value),
    rounds: Object.entries(ROUNDS).map(([k, x]) => ({ id: k, name: x.name })), from: nt(from), to,
    live: r ? { ...thing(mid), cost: `進貨價 ${nt(r.cost)}`, price: r.price, gain: gain(r, false) } : null,
    tries: xs.map((it, i) => { const y = calc(it); return { ...thing(it), size: SIZE[xs.length === 3 ? i : 1], price: y.price, gain: gain(y), text: y.steps.join("，"), warn: y.warn ? shortWarn(y.warn) : null }; }),
    using: by.length || used ? usingSay(by, used) : null, drop: rest.length ? { title: `刪掉「${saved.name}」？`, text: dropSay(used || by.length, rest[0].name), yes: "刪掉", no: "先不要" } : null, only: !isNew && !rest.length,
  } };
}

/* ---------- 面板 ---------- */

/** 選公式：每一列附一個用 cost 算的例子。source＝這種貨源要用哪個；listing＝只改這一款；都沒有＝只是幫忙算一個售價 */
export function formulaPick({ source = "", listing = "", cost = 0 } = {}) {
  const s = seller.get(), src = s.sources.find((x) => x.id === source), l = listing ? getListing(listing) : null;
  const all = src && !cost ? listItems({}).filter((it) => sourceOf(it) === source).map(costOf).filter(Boolean).sort((a, b) => a - b) : [], c = cost || (l ? costOf(itemOf(l.itemId)) : 0) || all[Math.floor(all.length / 2)] || 300;
  return {
    title: l ? "這款用哪個公式" : src ? `${src.name}用哪個公式` : "用哪個公式算售價", at: l ? l.formulaId || "" : src?.formulaId || "",
    note: `${l ? "只改這一款，不會動到其他商品。" : !src ? "只是幫你算一個數字，之後還是可以自己改。" : "之後新上架的會照這個公式算。上過架的（包含先不賣的）不會變，可以到那個商品裡個別換。"}右邊是進貨價 ${nt(c)} 的商品，套上去會賣多少。`,
    rows: s.formulas.map((f) => { const r = applyFormula(f, { cost: c }); return { id: f.id, op: opOf(f), name: f.name, text: stick(formulaText(f)), price: r.price, gain: `賺 ${nt(r.profit)}` }; }),
  };
}
/** 改一個平台的手續費：下面那句例子跟著他調的數字變 */
export function platform({ id = "", feePct = null, feeFix = null } = {}) {
  const p = getPlatform(id);
  if (!p) return { it: null };
  const d = { feePct: feePct ?? p.feePct, feeFix: feeFix ?? p.feeFix };
  return { it: { plat: plat(p), ...d, text: feeExample(p, d) } };
}
/** 售價怎麼算的：一步一步，最後賺多少 */
export function how({ id = "", platform: pid = "" } = {}) {
  const item = itemOf(id);
  if (!item) return { it: null };
  const p = getPlatform(pid) || null, r = quote(item, { platformId: p?.id }), f = r.formula, from = sourceNameOf(item);
  return { it: {
    ...thing(item), tag: tag(item), from: [badgeFor(item).text, ""].includes(from) ? null : from, lead: item.own ? "自己的商品，售價就是你填的數字。" : f ? `${from}用的公式：**${f.name}**・${formulaText(f)}` : null,
    steps: stepsOf(r.steps), rows: resultRows(r, { platform: p, own: item.own }).map(([k, v]) => ({ k, v })), sum: sumSay(r)[0], less: sumSay(r)[1], profit: r.noCost ? null : Math.abs(r.profit), pct: gain(r).pct || null,
    warn: r.warn || null, bad: r.profit <= 0, retail: item.retail && !item.own ? `ZOARÉ 建議售價 ${nt(item.retail)}，只是參考，價格由你決定。` : null, source: item.own || listingOf(item.id) ? null : sourceOf(item),
  } };
}

export const formulaActs = {
  sourceFormula: ({ source, formula: id }) => { setSourceFormula(source, id); return { text: `${seller.get().sources.find((x) => x.id === source).name}改套「${getFormula(id).name}」` }; },
  listingFormula: ({ listing, formula: id }) => { setListingFormula(listing, id); return { text: `改套「${getFormula(id).name}」` }; },
  setPlat: ({ id, feePct, feeFix, on }) => { setPlatform(id, { feePct, feeFix, on }); return { text: `${getPlatform(id).name}的手續費改好了` }; },
  /** 存公式。field＝哪一格要改（name 名字、value 數字） */
  saveFormula: ({ id = "new", name = "", mode, value, round, minProfit = 0 }) => {
    const isNew = id === "new", used = isNew ? 0 : listedWith(id);
    try { const f = saveFormula({ name, mode, value, round, minProfit: minProfit || undefined, ...(isNew ? {} : { id }) }); return { ok: true, field: "", text: savedSay(f.name, isNew, used) }; }
    catch (e) { const text = String(e.message || e); return { ok: false, field: /名字/.test(text) ? "name" : "value", text }; }
  },
  dropFormula: ({ id }) => { const f = getFormula(id); removeFormula(id); return { text: `「${f.name}」刪掉了` }; },
};

