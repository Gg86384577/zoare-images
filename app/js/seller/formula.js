// 編輯公式：取名字 → 選算法（乘倍率／固定加價／目標利潤）→ 調數字 → 選尾數怎麼收。
// 每動一下，上面那一列和下面三個真的商品就馬上重算給你看；按「儲存公式」才真的存。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, shake, glint } from "../core/motion.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { MODES, ROUNDS, applyFormula, formulaText } from "../data/formula.js";
import { seller, costOf, saveFormula, removeFormula } from "../data/seller.js";
import { ready, Loading, ProfitChip, StepsList, NumStep, sampleItems, reveal } from "./kit.js";

const START = { times: 1.4, plus: 60, margin: 30 };       // 每種算法一開始的數字
const SIZE = ["便宜的", "中間的", "貴的"];
const EX_COST = 300;                                       // 算法卡片上的小例子用的進貨價
let draft = null;                                          // 改到一半的內容（切到別的分頁再回來還在）

/** 數字怎麼寫：1.4 倍、加 60 元、30% */
const valueText = (mode, v) => (mode === "plus" ? nt(v) : `${v}${MODES[mode].unit === "倍" ? " 倍" : "%"}`);
const fix2 = (n) => Math.round(n * 100) / 100;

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
    const r = applyFormula(f, { cost: costOf(mid) });
    let priceEl;
    mount(liveHost, html`
      <img class="thumb thumb-sm ${mid.photo ? "is-photo" : ""}" src=${mid.img} alt="">
      <span class="col grow">
        <span class="t-micro t-2 clamp-1">${formulaText(f)}</span>
        <span class="row g2 t-caption num nowrap"><span>進貨價 ${nt(r.cost)}</span>${icon("arrow-r", "ic-xs")}<b class="t-price" ref=${(x) => { priceEl = x; }}>${nt(r.price)}</b></span>
      </span>
      ${ProfitChip(r, { withPct: false })}`);
    const before = shown.get("live");
    if (animate && before != null && before !== r.price) countUp(priceEl, r.price, { from: before, ms: 320, fmt: nt });
    shown.set("live", r.price);
  }

  /* ---------- 算法：三張卡片，各帶一個小例子 ---------- */
  function paintModes() {
    mount(modeHost, Object.entries(MODES).map(([id, m]) => {
      const v = id === d.mode ? d.value : d.vals[id];
      const step = applyFormula({ mode: id, value: v, round: "none" }, { cost: EX_COST }).steps[0].split("（")[0];
      return html`<button class="choice sl-mode ${id === d.mode ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(id === d.mode)} @click=${() => pickMode(id)}>
        <span class="row g3"><span class="mono mono-sm ${id === d.mode ? "is-on" : ""}">${icon({ times: "x", plus: "plus", margin: "percent" }[id], "ic-sm")}</span>
          <span class="col"><span class="t-name t-strong">${m.name}</span><span class="t-caption t-2">${m.hint}</span></span></span>
        <span class="t-micro num sl-mode-ex">例：${step}</span>
      </button>`;
    }));
  }
  function pickMode(id) {
    if (id === d.mode) return;
    d.vals[d.mode] = d.value;
    d.mode = id; d.value = d.vals[id];
    paintModes(); paintValue(); paintRound(); refresh();
  }

  /* ---------- 數字：大大的加減＋拉桿 ---------- */
  function paintValue() {
    const m = MODES[d.mode];
    let out, range, minus, plus;
    const label = { times: "倍率", plus: "每個加多少", margin: "利潤佔售價的幾 %" }[d.mode];
    const sync = () => {
      out.textContent = valueText(d.mode, d.value);
      range.value = String(d.value);
      range.style.setProperty("--p", `${((d.value - m.min) / (m.max - m.min)) * 100}%`);
      minus.disabled = d.value <= m.min; plus.disabled = d.value >= m.max;
    };
    const set = (v, { fromRange = false } = {}) => {
      const n = fix2(Math.min(m.max, Math.max(m.min, v)));
      if (n === d.value) return;
      d.value = n; d.vals[d.mode] = n;
      sync(); if (!fromRange) bump(out);
      valueField.classList.remove("is-error"); valueHint.textContent = hintOf();
      paintModes(); refresh();
    };
    const hintOf = () => {
      const base = applyFormula({ mode: d.mode, value: d.value, round: "none" }, { cost: EX_COST });
      return `進貨價 ${nt(EX_COST)} 的商品，先算到 ${nt(base.price)}（還沒收尾數）。`;
    };
    mount(valueHost, html`
      <div class="field" ref=${(x) => { valueField = x; }}>
        <span class="field-label" id="val-label">${label}</span>
        <div class="stepper sl-bigstep" role="group" aria-labelledby="val-label">
          <button type="button" aria-label=${`${label}減少`} ref=${(x) => { minus = x; }} @click=${() => set(d.value - m.step)}>${icon("minus")}</button>
          <output aria-live="polite" ref=${(x) => { out = x; }}></output>
          <button type="button" class="is-plus" aria-label=${`${label}增加`} ref=${(x) => { plus = x; }} @click=${() => set(d.value + m.step)}>${icon("plus")}</button>
        </div>
        <input class="sl-range" type="range" min=${String(m.min)} max=${String(m.max)} step=${String(m.step)} aria-labelledby="val-label" ref=${(x) => { range = x; }}
          @input=${(e) => set(Number(e.currentTarget.value), { fromRange: true })}>
        <div class="row between t-micro t-2 num"><span>${valueText(d.mode, m.min)}</span><span>${valueText(d.mode, m.max)}</span></div>
        <p class="field-hint" ref=${(x) => { valueHint = x; }}>${hintOf()}</p>
      </div>`);
    sync();
  }

  /* ---------- 尾數怎麼收 ---------- */
  function paintRound() {
    mount(roundHost, Object.entries(ROUNDS).map(([id, r]) => html`<button class="chip ${id === d.round ? "is-on" : ""}" type="button" aria-pressed=${String(id === d.round)}
      @click=${() => { if (d.round === id) return; d.round = id; paintRound(); refresh(); }}>${r.name}</button>`));
    roundHint.textContent = `例：${ROUNDS[d.round].hint.split(" → ").map((n) => nt(Number(n))).join(" → ")}`;
  }

  /* ---------- 三個真的商品，現在就算給你看 ---------- */
  function paintPreview(animate = true) {
    if (!samples.length) { mount(previewHost, html`<div class="notice">${icon("info")}<span>現在沒有可以試算的商品，公式一樣可以先存。</span></div>`); return; }
    const f = formulaNow();
    mount(previewHost, samples.map((it, i) => {
      const r = applyFormula(f, { cost: costOf(it) });
      let priceEl;
      const card = html`<article class="card card-pad col g3 sl-pv">
        <div class="row g4">
          <img class="thumb thumb-lg ${it.photo ? "is-photo" : ""}" src=${it.img} alt="" loading="lazy">
          <div class="col grow g1">
            <span class="row g2"><span class="tag">${SIZE[samples.length === 3 ? i : 1]}</span><span class="t-micro t-2 num">進貨價 ${nt(r.cost)}</span></span>
            <h3 class="t-name clamp-1">${it.name}</h3>
            <span class="row g3 wrap"><b class="t-price" ref=${(x) => { priceEl = x; }}>${nt(r.price)}</b>${ProfitChip(r)}</span>
          </div>
        </div>
        ${StepsList(r.steps)}
        ${r.warn ? html`<div class="notice ${r.profit <= 0 ? "notice-hot" : "notice-need"}">${icon("alert")}<span>${r.warn}</span></div>` : null}
      </article>`;
      const before = shown.get(it.id);
      if (animate && before != null && before !== r.price) countUp(priceEl, r.price, { from: before, ms: 320, fmt: nt });
      shown.set(it.id, r.price);
      return card;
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

  const body = html`
    <div class="sticky-bar sl-strip-wrap fx-drop">
      <div class="glass glass-strong glass-float sl-live" aria-live="polite" ref=${(x) => { liveHost = x; }}></div>
    </div>

    <div class="section fx-rise">
      <div class="field" ref=${(x) => { nameField = x; }}>
        <label for="f-name">公式名稱</label>
        <input id="f-name" class="input" maxlength="12" autocomplete="off" placeholder="例：基本款、預購薄利" value=${d.name}
          @input=${(e) => { d.name = e.currentTarget.value; nameField.classList.remove("is-error"); nameHint.textContent = "最多 12 個字，自己看得懂就好。"; }}>
        <p class="field-hint" ref=${(x) => { nameHint = x; }}>最多 12 個字，自己看得懂就好。</p>
      </div>
    </div>

    <div class="section fx-rise" style="--i:1">
      <div class="section-head"><h2 class="t-heading">怎麼算</h2><span class="t-caption t-2">選一種</span></div>
      <div class="choices" role="radiogroup" aria-label="怎麼算" ref=${(x) => { modeHost = x; }}></div>
    </div>

    <div class="section fx-rise" style="--i:2">
      <div class="card card-pad" ref=${(x) => { valueHost = x; }}></div>
    </div>

    <div class="section fx-rise" style="--i:3">
      <div class="section-head"><h2 class="t-heading">尾數怎麼收</h2><span class="t-caption t-2 num" ref=${(x) => { roundHint = x; }}></span></div>
      <div class="chips" role="group" aria-label="尾數怎麼收" ref=${(x) => { roundHost = x; }}></div>
      <div class="card-flat sl-setrows">
        <div class="row between g3"><span class="col"><span class="t-name">每個至少賺</span><span class="t-caption t-2">照算法賺不到這個數就補上。${nt(0)} 是不設定。</span></span>
          ${NumStep({ value: d.minProfit, step: 10, max: 500, money: true, label: "每個至少賺", onChange: (v) => { d.minProfit = v; refresh(); } })}</div>
      </div>
    </div>

    <div class="section fx-rise" style="--i:4">
      <div class="section-head"><h2 class="t-heading">算給你看</h2><span class="t-caption t-2">三個真的商品</span></div>
      <div class="col g4" ref=${(x) => { previewHost = x; }}></div>
      <p class="t-caption t-2">在有手續費的平台賣，會再把手續費補上去，利潤不會被吃掉。</p>
    </div>

    ${saved ? html`<div class="section fx-rise" style="--i:5">
      ${usedSources.length || usedBy ? html`<div class="notice">${icon("info")}<span>${usedSources.length ? `${usedSources.map((x) => x.name).join("、")}在用這個公式。` : ""}${usedBy ? `儲存後，${usedBy} 款上架商品會跟著改價（自己訂價的不會變）。` : ""}</span></div>` : null}
      ${onlyOne
        ? html`<p class="t-caption t-2 t-center">至少要留一個公式，所以這個不能刪。</p>`
        : html`<button class="btn btn-plain sl-danger" type="button" @click=${remove}>${icon("trash")}刪掉這個公式</button>`}
    </div>` : null}`;

  const cta = html`
    <div class="cta-sum"><span class="t-micro t-2">${isNew ? "新的公式" : "改成"}</span><span class="t-caption t-strong clamp-2" ref=${(x) => { sumEl = x; }}></span></div>
    <button class="btn btn-primary btn-lg" type="button" ref=${(x) => { saveBtn = x; }} @click=${save}>儲存公式</button>`;

  const el = Screen({ title: isNew ? "新增公式" : "編輯公式", back: true, onBack: () => { draft = null; nav.pop(); }, className: "sl sl-formula", body, cta });
  paintLive(false); paintModes(); paintValue(); paintRound(); paintPreview(false); paintSum();
  el.onShow = () => glint(liveHost);
  return el;
}
