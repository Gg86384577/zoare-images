// 我的公式：售價＝貨源的公式，再把平台手續費補回去。
// 上面一張圖說明怎麼組合；中間是每個公式的卡片；下面是「貨源 × 平台」對照表（點貨源換公式、點平台改手續費）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, glint } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { applyFormula, formulaText } from "../data/formula.js";
import { seller, getFormula, platformsOn, setSourceFormula } from "../data/seller.js";
import { ready, Loading, PlatDot, ProfitChip, pickFormula, editPlatform, feeText } from "./kit.js";

const MODE_ICON = { times: "x", plus: "plus", margin: "percent" };
const COSTS = [100, 300, 800];
let sample = 300;                      // 用哪個進貨價試算（離開再回來還在）

export default function Formulas() {
  if (!ready()) return Loading("我的公式");
  const S = () => seller.get();
  let eqHost, cardsHost, tableHost, offHost;
  const shownPrice = new Map();        // 對照表每一格上次顯示的價錢（換數字時從舊的跳到新的）

  /* ---------- 最上面：一張圖說明售價怎麼組合 ---------- */
  function paintEq() {
    const src = S().sources[0];
    const f = getFormula(src.formulaId);
    const p = platformsOn().find((x) => x.feePct || x.feeFix) || platformsOn()[0];
    const base = applyFormula(f, { cost: sample });
    const fin = applyFormula(f, { cost: sample, platform: p });
    mount(eqHost, html`
      <div class="sl-eq-row">
        <div class="sl-eq-node"><span class="mono tone-1">${icon("box")}</span><span class="t-micro t-2">進貨價</span><b class="t-name num">${nt(sample)}</b></div>
        <i class="station-link is-now"></i>
        <div class="sl-eq-node"><span class="mono tone-3">${icon("calc")}</span><span class="t-micro t-2">貨源的公式</span><b class="t-name num">${nt(base.price)}</b></div>
        <i class="station-link is-now"></i>
        <div class="sl-eq-node"><span class="mono is-on">${icon("tag")}</span><span class="t-micro t-2">補平台手續費</span><b class="t-name num">${nt(fin.price)}</b></div>
      </div>
      <p class="t-caption t-2">例：${src.name}套「${f.name}」${p ? `，在${p.name}賣（${feeText(p) === "免手續費" ? "免手續費" : `手續費 ${feeText(p)}`}）` : ""}。賺 <b class="num t-ok">${nt(fin.profit)}</b>。</p>`);
  }

  /* ---------- 公式卡片 ---------- */
  function paintCards() {
    mount(cardsHost, [
      ...S().formulas.map((f) => {
        const r = applyFormula(f, { cost: sample });
        const used = S().sources.filter((x) => x.formulaId === f.id);
        return html`<button class="card sl-fcard" type="button" aria-label=${`編輯公式 ${f.name}`} @click=${() => nav.push("formula", { id: f.id })}>
          <span class="mono is-on">${icon(MODE_ICON[f.mode])}</span>
          <span class="col grow g1">
            <span class="row between g2"><span class="t-title clamp-1">${f.name}</span>${icon("chev-r", "ic-sm chev")}</span>
            <span class="t-caption t-2">${formulaText(f)}${f.minProfit ? `・每個至少賺 ${nt(f.minProfit)}` : ""}</span>
            <span class="row g2 wrap t-caption num"><span>進貨價 ${nt(sample)}</span>${icon("arrow-r", "ic-xs")}<b>賣 ${nt(r.price)}</b>${ProfitChip(r)}</span>
            <span class="row g2 wrap">${used.length ? used.map((x) => html`<span class="tag">${x.name}</span>`) : html`<span class="tag">還沒有貨源在用</span>`}</span>
          </span>
        </button>`;
      }),
      html`<button class="sl-add" type="button" @click=${() => nav.push("formula", { id: "new" })}>${icon("plus")}新增一個公式</button>`,
    ]);
  }

  /* ---------- 貨源 × 平台 對照表 ---------- */
  function changeSource(src) {
    pickFormula({
      title: `${src.name}用哪個公式`, note: "之後上架的會照這個公式算。已經上架的不會變，可以到那個商品裡個別換。", currentId: src.formulaId, cost: sample,
      onPick: (id) => { if (id === src.formulaId) return; setSourceFormula(src.id, id); repaint(); toast(`${src.name}改套「${getFormula(id).name}」`, { icon: "calc" }); },
    });
  }
  function paintTable(animate = false) {
    const ps = platformsOn();
    if (!ps.length) {
      mount(tableHost, html`<div class="notice notice-need">${icon("alert")}<span>你還沒打開任何平台。點下面的平台把它打開，就會出現對照表。</span></div>`);
    } else {
      mount(tableHost, html`<div class="card sl-matrix">
        <div class="sl-xscroll" tabindex="0" role="group" aria-label="貨源 × 平台 對照表，可以左右捲">
          <div class="sl-mgrid" style=${`--cols:${ps.length}`}>
            <span class="sl-mcorner t-micro t-2">貨源＼平台</span>
            ${ps.map((p) => html`<button class="sl-mhead" type="button" aria-label=${`${p.name}，${feeText(p)}，點了改手續費`} @click=${() => editPlatform(p.id, repaint)}>
              ${PlatDot(p)}<span class="t-micro t-strong clamp-1">${p.name}</span><span class="t-badge num ${p.feePct || p.feeFix ? "t-need" : "t-2"}">${feeText(p)}</span>
            </button>`)}
            ${S().sources.map((src) => {
              const f = getFormula(src.formulaId);
              return [
                html`<button class="sl-mrow" type="button" aria-label=${`${src.name}套「${f.name}」，點了換公式`} @click=${() => changeSource(src)}>
                  <span class="t-caption t-strong clamp-1">${src.name}</span><span class="t-micro t-action t-strong clamp-1">${f.name}</span>
                </button>`,
                ...ps.map((p) => {
                  const r = applyFormula(f, { cost: sample, platform: p });
                  const key = `${src.id}|${p.id}`;
                  let priceEl;
                  const cell = html`<span class="sl-mcell"><b class="t-name num" ref=${(x) => { priceEl = x; }}>${nt(r.price)}</b><span class="row g1 t-micro num ${r.profit <= 0 ? "t-warn" : r.warn ? "t-need" : "t-ok"}">${r.warn ? icon("alert", "ic-xs") : null}${r.profit < 0 ? `賠 ${nt(-r.profit)}` : `賺 ${nt(r.profit)}`}</span></span>`;
                  const before = shownPrice.get(key);
                  if (animate && before != null && before !== r.price) countUp(priceEl, r.price, { from: before, ms: 420, fmt: nt });
                  shownPrice.set(key, r.price);
                  return cell;
                }),
              ];
            })}
          </div>
        </div>
      </div>`);
    }
    const off = S().platforms.filter((p) => !p.on);
    mount(offHost, off.length ? html`<div class="col g2"><span class="t-caption t-2">還沒打開的平台</span><div class="chips">${off.map((p) => html`<button class="chip" type="button" @click=${() => editPlatform(p.id, repaint)}>${icon("plus")}${p.name}</button>`)}</div></div>` : null);
  }

  // 試算用的進貨價：切換後，上面的圖、公式卡片、對照表一起換數字
  const costSeg = html`<div class="seg" role="group" aria-label="用哪個進貨價試算" style=${`--n:${COSTS.length}`}>
    <i class="seg-thumb"></i>
    ${COSTS.map((c) => html`<button type="button" @click=${() => { if (sample === c) return; sample = c; paintCosts(); paintEq(); paintCards(); paintTable(true); }}><span class="num">${nt(c)}</span></button>`)}
  </div>`;
  function paintCosts() {
    costSeg.style.setProperty("--i", COSTS.indexOf(sample));
    costSeg.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("is-on", COSTS[i] === sample); b.setAttribute("aria-pressed", String(COSTS[i] === sample)); });
  }
  function repaint() { paintEq(); paintCards(); paintTable(true); glint(tableHost.firstElementChild); }

  const body = html`
    <header class="section sl-fhead fx-stagger">
      <span class="t-over">你的訂價規則</span>
      <h2 class="t-h1"><span class="nowrap">售價＝<span class="t-grad">貨源的公式</span></span> <span class="nowrap">＋平台手續費</span></h2>
      <div class="card-glass glass glass-float sl-eq">
        <div class="col g4" ref=${(x) => { eqHost = x; }}></div>
        <div class="col g2"><span class="t-micro t-2">換一個進貨價試算，下面的數字會一起變</span>${costSeg}</div>
      </div>
    </header>
    <div class="section fx-rise" style="--i:4">
      <div class="section-head"><h2 class="t-heading">公式</h2><span class="t-caption t-2">點一個就能改</span></div>
      <div class="col g3" ref=${(x) => { cardsHost = x; }}></div>
    </div>
    <div class="section fx-rise" style="--i:5">
      <div class="section-head"><h2 class="t-heading">貨源 × 平台</h2><span class="t-caption t-2">每一格是算出來的售價</span></div>
      <div ref=${(x) => { tableHost = x; }}></div>
      <div class="notice">${icon("info")}<span>點左邊的貨源可以換公式；點上面的平台可以改手續費。手續費是你自己的數字，平台調整費率時記得回來改。</span></div>
      <div ref=${(x) => { offHost = x; }}></div>
    </div>`;

  const el = Screen({ title: "我的公式", back: true, className: "sl sl-formulas", body });
  paintCosts(); paintEq(); paintCards(); paintTable();
  // 對照表可以用鍵盤左右鍵捲
  el.addEventListener("keydown", (e) => {
    const sc = e.target.closest?.(".sl-xscroll");
    if (!sc || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    sc.scrollBy({ left: e.key === "ArrowRight" ? 96 : -96, behavior: "smooth" });
  });
  return el;
}
