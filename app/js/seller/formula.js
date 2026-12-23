// 編輯公式：取名字 → 選算法（乘倍率／固定加價／目標利潤）→ 調數字 → 選尾數怎麼收。
// 這一頁最大的字就是那個倍率，下面是一把有刻度的尺；結果那一條一直黏在最上面。
// 每動一下，結果和下面三個真的商品（掛著價格吊牌）就馬上重算給你看；按「儲存公式」才真的存。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, shake } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { Pic, Shot } from "../core/shot.js";
import { MODES, ROUNDS, applyFormula, formulaText } from "../data/formula.js";
import { seller, costOf, saveFormula, removeFormula } from "../data/seller.js";
import { Glyph } from "./formulas.js";
import { ready, Loading, ProfitChip, StepsList, NumStep, ntNum, sampleItems, reveal } from "./kit.js";

const START = { times: 1.4, plus: 60, margin: 30 };       // 每種算法一開始的數字
const SIZE = ["便宜的", "中間的", "貴的"];
const EX_COST = 300;                                       // 尺下面那個小例子用的進貨價
const RULER = { times: [0.1, 0.5, 1], plus: [50, 250, 500], margin: [2, 10, 20] };      // 尺的刻度：短的、中的、長的（有數字）隔多少
const TAGS = ["lemon", "sky", "pink"];                     // 三張吊牌的顏色
let draft = null;                                          // 改到一半的內容（切到別的分頁再回來還在）

const fix2 = (n) => Math.round(n * 100) / 100;
/** 頁面中間那個大數字：1.4 倍、NT$60、30%。字高照位數算，加減的時候不會忽大忽小 */
function BigValue(mode, v) {
  const text = mode === "plus" ? ntNum(v) : String(v), n = mode === "times" ? 2.15 : Math.max(2, text.replace(",", "").length) * 0.64 + (v > 999 ? 0.27 : 0) + (mode === "margin" ? 0.8 : 0);
  const room = Math.min(document.getElementById("device")?.clientWidth || 390, 480) - 28 - 64 - 12 - (mode === "margin" ? 0 : 32);
  return html`<span class="fm-big" style=${`font-size:${Math.min(176, Math.floor(room / n))}px`}>${mode === "plus" ? html`<small>NT$</small>` : null}<b>${text}${mode === "margin" ? "%" : ""}</b>${mode === "times" ? html`<small class="is-unit"> 倍</small>` : null}</span>`;
}
/** 印刷的刻度：f＝在尺上的位置（0–1），長的那一格寫數字 */
function Ruler(mode) {
  const { min, max } = MODES[mode], [a, b, c] = RULER[mode], on = (v, step) => Math.abs(v / step - Math.round(v / step)) < 1e-6;
  const marks = [];
  for (let v = Math.ceil(min / a - 1e-6) * a; v <= max + 1e-6; v += a) marks.push(fix2(v));
  return html`<div class="fm-ruler" aria-hidden="true">${marks.map((v) => html`<i class=${on(v, c) ? "is-long" : on(v, b) ? "is-mid" : ""} style=${`--f:${((v - min) / (max - min)).toFixed(4)}`}>${on(v, c) ? html`<b>${v}${mode === "margin" ? "%" : ""}</b>` : null}</i>`)}</div>`;
}

export default function Formula({ params }) {
  if (!ready()) return Loading("公式");
  const isNew = params.id === "new";
  const saved = isNew ? null : seller.get().formulas.find((f) => f.id === params.id);
  if (!isNew && !saved) {
    return Screen({ title: "公式", back: true, className: "sl", body: html`<div class="section"><div class="empty">${icon("calc")}<p class="t-title">找不到這個公式</p><p class="t-caption">可能已經刪掉了。回去看看現在有哪些公式。</p>
      <button class="btn btn-soft" type="button" @click=${() => nav.replace("formulas")}>看我的公式</button></div></div>` });
  }
  if (!draft || draft.key !== params.id) {
    const f = saved || { name: "", mode: "times", value: START.times, round: "end9", minProfit: 0 };
    draft = { key: params.id, id: saved?.id, name: f.name, mode: f.mode, value: f.value, round: f.round, minProfit: f.minProfit || 0, vals: { ...START, [f.mode]: f.value } };
  }
  const d = draft;
  const formulaNow = () => ({ name: d.name, mode: d.mode, value: d.value, round: d.round, minProfit: d.minProfit || undefined });
  const samples = sampleItems();
  const mid = samples[Math.min(1, samples.length - 1)];
  const shown = new Map();                                 // 每個試算商品上次顯示的售價
  const usedBy = saved ? seller.get().listings.filter((l) => l.formulaId === saved.id && !l.priceOverride).length : 0;
  const usedSources = saved ? seller.get().sources.filter((x) => x.formulaId === saved.id) : [];
  let liveHost, nameField, nameHint, modeHost, valueHost, valueField, valueHint, roundHost, roundHint, previewHost, sumEl, saveBtn;

  /* ---------- 最上面吸頂的那一列：公式一句話＋一個商品的結果 ---------- */
  function paintLive(animate = true) {
    const f = formulaNow();
    if (!mid) { mount(liveHost, html`<span class="t-name t-strong">${formulaText(f)}</span>`); return; }
    const r = applyFormula(f, { cost: costOf(mid) }), price = Yen(r.price, { size: r.price > 999 ? 42 : 48 });
    mount(liveHost, html`
      ${Pic(mid)}
      <span class="col grow g1"><span class="t-caption t-strong clamp-1">${formulaText(f)}</span><span class="t-caption num">進貨價 ${nt(r.cost)}</span>${ProfitChip(r, { withPct: false })}</span>
      ${price}`);
    const before = shown.get("live");
    if (animate && before != null && before !== r.price) countUp(price.querySelector("b"), r.price, { from: before, ms: 320, fmt: ntNum });
    shown.set("live", r.price);
  }

  /* ---------- 算法：三個連在一起的分頁，大大的 × ＋ % ---------- */
  function paintModes() {
    mount(modeHost, Object.entries(MODES).map(([id, m]) => html`<button class="choice sl-mode ${id === d.mode ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(id === d.mode)} @click=${() => pickMode(id)}>
      ${Glyph(id)}<span class="t-title">${m.name}</span><span class="t-micro">${m.hint.replace("幾 %", "幾\u00a0%")}</span>
    </button>`));
  }
  function pickMode(id) {
    if (id === d.mode) return;
    d.vals[d.mode] = d.value;
    d.mode = id; d.value = d.vals[id];
    paintModes(); paintValue(); paintRound(); refresh();
  }

  /* ---------- 數字：整頁最大的字，右邊加減，下面一把尺 ---------- */
  function paintValue() {
    const m = MODES[d.mode];
    let out, range, minus, plus;
    const label = { times: "倍率", plus: "每個加多少", margin: "利潤佔售價的幾 %" }[d.mode];
    const sync = () => {
      mount(out, BigValue(d.mode, d.value));
      range.value = String(d.value);
      range.style.setProperty("--f", String((d.value - m.min) / (m.max - m.min)));
      minus.disabled = d.value <= m.min; plus.disabled = d.value >= m.max;
    };
    const set = (v, { fromRange = false } = {}) => {
      const n = fix2(Math.min(m.max, Math.max(m.min, v)));
      if (n === d.value) return;
      d.value = n; d.vals[d.mode] = n;
      sync(); if (!fromRange) bump(out.firstElementChild);
      valueField.classList.remove("is-error"); valueHint.textContent = hintOf();
      refresh();
    };
    const hintOf = () => {
      const base = applyFormula({ mode: d.mode, value: d.value, round: "none" }, { cost: EX_COST });
      return `進貨價 ${nt(EX_COST)} 的商品，先算到 ${nt(base.price)}（還沒收尾數）。`;
    };
    mount(valueHost, html`
      <div class="field" ref=${(x) => { valueField = x; }}>
        <span class="t-heading" id="val-label">${label}</span>
        <div class="stepper sl-bigstep" role="group" aria-labelledby="val-label">
          <button type="button" aria-label=${`${label}減少`} ref=${(x) => { minus = x; }} @click=${() => set(d.value - m.step)}>${icon("minus")}</button>
          <output aria-live="polite" ref=${(x) => { out = x; }}></output>
          <button type="button" class="is-plus" aria-label=${`${label}增加`} ref=${(x) => { plus = x; }} @click=${() => set(d.value + m.step)}>${icon("plus")}</button>
        </div>
        <div class="fm-scale">
          <input class="sl-range" type="range" min=${String(m.min)} max=${String(m.max)} step=${String(m.step)} aria-labelledby="val-label" ref=${(x) => { range = x; }}
            @input=${(e) => set(Number(e.currentTarget.value), { fromRange: true })}>
          ${Ruler(d.mode)}
        </div>
        <p class="field-hint" ref=${(x) => { valueHint = x; }}>${hintOf()}</p>
      </div>`);
    sync();
  }

  /* ---------- 尾數怎麼收 ---------- */
  function paintRound() {
    mount(roundHost, Object.entries(ROUNDS).map(([id, r]) => html`<button class="chip ${id === d.round ? "is-on" : ""}" type="button" aria-pressed=${String(id === d.round)}
      @click=${() => { if (d.round === id) return; d.round = id; paintRound(); refresh(); }}>${r.name}</button>`));
    const [from, to] = ROUNDS[d.round].hint.split(" → ").map(Number);
    mount(roundHint, html`<span class="t-caption">例</span><span class="num">${nt(from)}</span>${icon("arrow-r")}${Yen(to, { size: 96 })}`);
  }

  /* ---------- 三個真的商品，現在就算給你看 ---------- */
  function paintPreview(animate = true) {
    if (!samples.length) { mount(previewHost, html`<div class="notice">${icon("info")}<span>現在沒有可以試算的商品，公式一樣可以先存。</span></div>`); return; }
    const f = formulaNow();
    mount(previewHost, samples.map((it, i) => {
      const r = applyFormula(f, { cost: costOf(it) }), price = Yen(r.price, { size: 50 });
      const row = html`<article class="sl-pv">
        <div class="fm-goods">
          <span class="fm-shot">${Shot(it)}</span>
          <div class="fm-tag pg-${TAGS[i % TAGS.length]}"><span class="t-caption num">進貨價 ${nt(r.cost)}</span>${price}</div>
        </div>
        <div class="col g3">
          <div class="row g3"><span class="t-over">${SIZE[samples.length === 3 ? i : 1]}</span><h3 class="t-name grow clamp-1">${it.name}</h3>${ProfitChip(r)}</div>
          ${StepsList(r.steps)}
          ${r.warn ? html`<div class="notice ${r.profit <= 0 ? "notice-hot" : "notice-need"}">${icon("alert")}<span>${r.warn}</span></div>` : null}
        </div>
      </article>`;
      const before = shown.get(it.id);
      if (animate && before != null && before !== r.price) countUp(price.querySelector("b"), r.price, { from: before, ms: 320, fmt: ntNum });
      shown.set(it.id, r.price);
      return row;
    }));
  }

  function paintSum() {
    sumEl.textContent = formulaText(formulaNow());
  }
  function refresh() { paintLive(); paintPreview(); paintSum(); }

  /* ---------- 存、刪 ---------- */
  function save() {
    try {
      const f = saveFormula({ ...formulaNow(), id: d.id });
      draft = null;
      nav.pop();
      toast(isNew ? `「${f.name}」存好了，到「貨源 × 平台」點貨源就能套用` : `「${f.name}」存好了${usedBy ? `，${usedBy} 款商品跟著改價` : ""}`, { icon: "check", ms: 3200 });
    } catch (err) {
      const msg = String(err.message || err);
      const onName = /名字/.test(msg);
      const field = onName ? nameField : valueField;
      field.classList.add("is-error");
      (onName ? nameHint : valueHint).textContent = msg;
      reveal(field, { center: true });
      shake(saveBtn);
      if (onName) field.querySelector("input").focus({ preventScroll: true });
    }
  }
  async function remove() {
    const rest = seller.get().formulas.filter((f) => f.id !== saved.id);
    const ok = await confirmSheet({ title: `刪掉「${saved.name}」？`, text: usedBy || usedSources.length ? `用到它的貨源和商品會改用「${rest[0].name}」，售價會跟著變。` : "現在沒有貨源在用它，刪掉不會影響售價。", yes: "刪掉", no: "先不要" });
    if (!ok) return;
    try { removeFormula(saved.id); draft = null; nav.pop(); toast(`「${saved.name}」刪掉了`, { icon: "trash" }); } catch (err) { toast(String(err.message || err), { icon: "alert" }); }
  }
  const onlyOne = seller.get().formulas.length <= 1;

  const name = html`<div class="field fm-name" ref=${(x) => { nameField = x; }}>
    <label for="f-name">公式名稱</label>
    <input id="f-name" class="input" maxlength="12" autocomplete="off" placeholder="例：基本款、預購薄利" value=${d.name}
      @input=${(e) => { d.name = e.currentTarget.value; nameField.classList.remove("is-error"); nameHint.textContent = "最多 12 個字，自己看得懂就好。"; }}>
    <p class="field-hint" ref=${(x) => { nameHint = x; }}>最多 12 個字，自己看得懂就好。</p>
  </div>`;

  const body = html`
    <div class="sticky-bar sl-live pg-paper" aria-live="polite" ref=${(x) => { liveHost = x; }}></div>

    <section class="section pg-lemon grain fm-value">
      <h2 class="t-h1">怎麼算</h2>
      <div class="choices sl-modes" role="radiogroup" aria-label="怎麼算" ref=${(x) => { modeHost = x; }}></div>
      <div ref=${(x) => { valueHost = x; }}></div>
    </section>

    <section class="section pg-sky grain">
      <h2 class="t-h1">尾數怎麼收</h2>
      <p class="fm-round" aria-live="polite" ref=${(x) => { roundHint = x; }}></p>
      <div class="chips" role="group" aria-label="尾數怎麼收" ref=${(x) => { roundHost = x; }}></div>
      <div class="fm-min"><span class="col grow"><b class="t-title">每個至少賺</b><span class="t-caption">照算法賺不到這個數就補上。${nt(0)} 是不設定。</span></span>
        ${NumStep({ value: d.minProfit, step: 10, max: 500, money: true, label: "每個至少賺", onChange: (v) => { d.minProfit = v; refresh(); } })}</div>
    </section>

    <section class="section pg-paper">
      <h2 class="t-h1">算給你看</h2>
      <div class="col" ref=${(x) => { previewHost = x; }}></div>
      <p class="t-caption t-2">在有手續費的平台賣，會再把手續費補上去，利潤不會被吃掉。</p>
      ${saved ? html`<div class="fm-end">
        ${usedSources.length || usedBy ? html`<p class="t-name">${usedSources.length ? `${usedSources.map((x) => x.name).join("、")}在用這個公式。` : ""}${usedBy ? `儲存後，${usedBy} 款上架商品會跟著改價（自己訂價的不會變）。` : ""}</p>` : null}
        ${onlyOne
          ? html`<p class="t-caption t-2">至少要留一個公式，所以這個不能刪。</p>`
          : html`<button class="btn btn-plain sl-danger" type="button" @click=${remove}>${icon("trash")}刪掉這個公式</button>`}
      </div>` : null}
    </section>`;

  const cta = html`
    <div class="cta-sum"><span class="t-micro t-2">${isNew ? "新的公式" : "改成"}</span><span class="t-caption t-strong clamp-2" ref=${(x) => { sumEl = x; }}></span></div>
    <button class="btn btn-primary btn-lg" type="button" ref=${(x) => { saveBtn = x; }} @click=${save}>儲存公式</button>`;

  const el = Screen({ title: isNew ? "新增公式" : "編輯公式", back: true, pg: "pink", mast: name, onBack: () => { draft = null; nav.pop(); }, className: "sl sl-formula", body, cta });
  paintLive(false); paintModes(); paintValue(); paintRound(); paintPreview(false); paintSum();
  return el;
}
