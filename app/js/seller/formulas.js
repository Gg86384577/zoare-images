// 我的公式：售價＝貨源的公式，再把平台手續費補回去。
// 第一頁是一道印得很大的直式：進貨價 × 倍率、收尾數，一條粗線，下面就是售價；換進貨價，整頁的數字一起跳。
// 接著一個公式一條滿版的色帶（大大的 × ＋ %）；最下面是「貨源 × 平台」時刻表（點貨源換公式、點平台改手續費）。

import { html, mount, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { Shot } from "../core/shot.js";
import { toast } from "../core/sheet.js";
import { ROUNDS, applyFormula, formulaText } from "../data/formula.js";
import { listItems } from "../data/catalog.js";
import { seller, costOf, getFormula, platformsOn, setSourceFormula } from "../data/seller.js";
import { ready, Loading, PlatDot, ProfitChip, pickFormula, editPlatform, feeText, ntNum } from "./kit.js";

/** 算法的記號：跟價格的數字同一種畫法，一筆粗、一筆細 */
export const Glyph = (mode) => (mode === "margin" ? html`<b class="sf-g is-margin" aria-hidden="true">%</b>`
  : html`<svg class="sf-g" viewBox="0 0 100 100" aria-hidden="true">${svg`<g transform=${mode === "times" ? "rotate(-45 50 50)" : ""}><path d="M38 0H62V100H38Z" /><path d="M0 46.500H100V53.500H0Z" /></g>`}</svg>`);
const PAGES = ["lemon", "sky", "pink"];        // 公式的色帶輪流用
const COSTS = [100, 300, 800];
let sample = 300;                      // 用哪個進貨價試算（離開再回來還在）

/** 大數字最多能印多大：room＝有多寬（px），max＝最大的字高。雜誌數字一個約 0.6 個字高寬 */
const fitPx = (text, room, max) => Math.min(max, Math.floor(room / [...text].reduce((w, c) => w + (c === "," || c === "." ? 0.27 : 0.625), 0)));
const roomW = () => Math.min(document.getElementById("device")?.clientWidth || 390, 480) - 28;
/** 會跳的價格：從上次的數字跳到現在的；size 自己算好（Yen 的自動縮放關掉） */
function JumpYen(n, size, before, ms = 420) {
  const el = Yen(n, { size });
  el.style.setProperty("--k", "1");
  if (before != null && before !== n) countUp(el.querySelector("b"), n, { from: before, ms, fmt: ntNum });
  return el;
}

export default function Formulas() {
  if (!ready()) return Loading("我的公式");
  const S = () => seller.get();
  let sumHost, itemHost, cardsHost, tableHost, offHost;
  const shown = new Map();             // 每個位置上次顯示的價錢（換數字時從舊的跳到新的）
  const jump = (key, n, size) => { const el = JumpYen(n, size, shown.get(key)); shown.set(key, n); return el; };

  /* ---------- 第一頁：直式 ---------- */
  function paintSum() {
    const src = S().sources[0], f = getFormula(src.formulaId), W = roomW();
    const p = platformsOn().find((x) => x.feePct || x.feeFix) || platformsOn()[0];
    const base = applyFormula(f, { cost: sample }), fin = p ? applyFormula(f, { cost: sample, platform: p }) : null;
    const op = f.mode === "times" ? html`${Glyph("times")}<b class="fat">${f.value}</b>` : f.mode === "plus" ? html`${Glyph("plus")}${Yen(f.value, { size: 54 })}` : html`<span class="t-heading">留利潤</span><b class="fat">${f.value}%</b>`;
    mount(sumHost, html`
      <div class="sf-line"><span>進貨價</span>${jump("cost", sample, 54)}</div>
      <div class="sf-line"><span>${src.name}<br>套「${f.name}」</span><span class="sf-op">${op}</span></div>
      <div class="sf-line is-words"><span>最後收尾數</span><b class="t-heading">${ROUNDS[f.round]?.name || ROUNDS.none.name}</b></div>
      <div class="sf-total"><span class="vert">售價</span>${jump("base", base.price, fitPx(ntNum(base.price), W - 58, 186))}</div>
      ${fin ? html`<div class="sf-plat">
        <span class="col g1"><b class="t-title">在${p.name}賣</b><span class="t-caption">${p.feePct || p.feeFix ? `手續費 ${feeText(p)}，補回售價裡` : "免手續費，價格一樣"}</span><span class="t-caption">你實際賺 <b class="num">${nt(fin.profit)}</b></span></span>
        ${jump("fin", fin.price, 60)}</div>` : null}`);
  }
  /** 封面角落的商品：進貨價跟現在試算的數字最接近的那一款 */
  function paintItem() {
    const it = listItems({ line: "jp" }).filter((x) => !x.clr && costOf(x) > 0).sort((a, b) => Math.abs(costOf(a) - sample) - Math.abs(costOf(b) - sample))[0];
    mount(itemHost, it ? html`<span class="sf-item fx-place">${Shot(it, { eager: true })}</span>` : null);
  }

  /* ---------- 一個公式一條色帶 ---------- */
  function paintCards() {
    mount(cardsHost, [
      ...S().formulas.map((f, i) => {
        const r = applyFormula(f, { cost: sample });
        const used = S().sources.filter((x) => x.formulaId === f.id);
        return html`<button class="sl-fcard pg-${PAGES[i % PAGES.length]} grain" type="button" @click=${() => nav.push("formula", { id: f.id })}>
          <span class="sf-glyph">${Glyph(f.mode)}</span>
          <span class="col sf-band">
            <span class="row between g2"><span class="t-heading clamp-1">${f.name}</span>${icon("chev-r", "chev")}</span>
            <span class="t-name">${formulaText(f)}${f.minProfit ? html`<br>每個至少賺 ${nt(f.minProfit)}` : null}</span>
            <span class="sf-res"><span class="t-caption num">${nt(sample)}</span>${icon("arrow-r", "ic-sm")}${jump(f.id, r.price, fitPx(ntNum(r.price), roomW() - 230, 62))}${ProfitChip(r)}</span>
            <span class="t-caption">${used.length ? `${used.map((x) => x.name).join("、")}在用` : "還沒有貨源在用"}</span>
          </span>
        </button>`;
      }),
    ]);
  }

  /* ---------- 貨源 × 平台：時刻表 ---------- */
  function changeSource(src) {
    pickFormula({
      title: `${src.name}用哪個公式`, note: "之後上架的會照這個公式算。已經上架的不會變，可以到那個商品裡個別換。", currentId: src.formulaId, cost: sample,
      onPick: (id) => { if (id === src.formulaId) return; setSourceFormula(src.id, id); repaint(); toast(`${src.name}改套「${getFormula(id).name}」`, { icon: "calc" }); },
    });
  }
  function paintTable() {
    const ps = platformsOn();
    if (!ps.length) {
      mount(tableHost, html`<div class="notice notice-need">${icon("alert")}<span>你還沒打開任何平台。點下面的平台把它打開，就會出現對照表。</span></div>`);
    } else {
      const wide = ps.length > 4;                         // 四個平台以內，一個畫面就放得下；再多才左右捲
      mount(tableHost, html`<div class=${`sl-matrix ${wide ? "is-wide" : ""}`}>
        <div class="sl-xscroll" tabindex=${wide ? "0" : null} role="group" aria-label=${`貨源 × 平台 對照表${wide ? "，可以左右捲" : ""}`}>
          <div class="sl-mgrid" style=${`--cols:${ps.length}`}>
            <span class="sl-mcorner">貨源<br>售價 NT$</span>
            ${ps.map((p) => html`<button class="sl-mhead" type="button" aria-label=${`${p.name}，${feeText(p)}，點了改手續費`} @click=${() => editPlatform(p.id, repaint)}>
              ${PlatDot(p)}<b class="clamp-1">${p.name}</b><span class="num ${p.feePct || p.feeFix ? "sf-fee" : ""}">${feeText(p)}</span>
            </button>`)}
            ${S().sources.map((src) => {
              const f = getFormula(src.formulaId);
              return [
                html`<button class="sl-mrow" type="button" aria-label=${`${src.name}套「${f.name}」，點了換公式`} @click=${() => changeSource(src)}>
                  <b class="clamp-1">${src.name}</b><span class="clamp-1">${f.name}</span>
                </button>`,
                ...ps.map((p) => {
                  const r = applyFormula(f, { cost: sample, platform: p });
                  return html`<span class="sl-mcell">${jump(`${src.id}|${p.id}`, r.price, r.price > 999 ? 23 : 29)}<span class="num ${r.profit <= 0 ? "t-warn" : ""}">${r.warn ? icon("alert", "ic-xs") : null}${r.profit < 0 ? `賠 ${nt(-r.profit)}` : `賺 ${nt(r.profit)}`}</span></span>`;
                }),
              ];
            })}
          </div>
        </div>
      </div>`);
    }
    const off = S().platforms.filter((p) => !p.on);
    mount(offHost, off.length ? html`<div class="col g3"><b class="t-name">還沒打開的平台</b><div class="chips">${off.map((p) => html`<button class="chip" type="button" @click=${() => editPlatform(p.id, repaint)}>${icon("plus")}${p.name}</button>`)}</div></div>` : null);
  }

  // 試算用的進貨價：切換後，直式、色帶、時刻表一起換數字
  const costSeg = html`<div class="seg" role="group" aria-label="用哪個進貨價試算" style=${`--n:${COSTS.length}`}>
    <i class="seg-thumb"></i>
    ${COSTS.map((c) => html`<button type="button" @click=${() => { if (sample === c) return; sample = c; paintCosts(); paintItem(); repaint(); }}><span class="num">${nt(c)}</span></button>`)}
  </div>`;
  function paintCosts() {
    costSeg.style.setProperty("--i", COSTS.indexOf(sample));
    costSeg.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("is-on", COSTS[i] === sample); b.setAttribute("aria-pressed", String(COSTS[i] === sample)); });
  }
  function repaint() { paintSum(); paintCards(); paintTable(); }

  const body = html`
    <section class="section sf-first pg-pink grain">
      <div ref=${(x) => { itemHost = x; }}></div>
      <h1 class="sf-t fx-print" data-title>我的公式</h1>
      <p class="t-name sf-sub">售價＝貨源的公式<br>＋平台手續費</p>
      <div class="col g2 sf-cost">${costSeg}<span class="t-caption">換一個進貨價試算，下面的數字會一起變</span></div>
      <div class="sf-sum" ref=${(x) => { sumHost = x; }}></div>
    </section>
    <div ref=${(x) => { cardsHost = x; }}></div>
    <button class="sl-add pg-ink" type="button" @click=${() => nav.push("formula", { id: "new" })}>${icon("plus")}新增一個公式</button>
    <section class="section pg-paper sf-times">
      <div class="col g1"><h2 class="t-h1">貨源 × 平台</h2><p class="t-caption">每一格是算出來的售價。點左邊的貨源換公式，點上面的平台改手續費。</p></div>
      <div ref=${(x) => { tableHost = x; }}></div>
      <p class="t-caption t-2">手續費是你自己的數字，平台調整費率時記得回來改。</p>
      <div ref=${(x) => { offHost = x; }}></div>
    </section>`;

  const el = Screen({ title: "我的公式", back: true, pg: "pink", mast: "own", className: "sl sl-formulas", body });
  paintCosts(); paintItem(); repaint();
  // 時刻表可以用鍵盤左右鍵捲
  el.addEventListener("keydown", (e) => {
    const sc = e.target.closest?.(".sl-xscroll");
    if (!sc || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    sc.scrollBy({ left: e.key === "ArrowRight" ? 96 : -96, behavior: "smooth" });
  });
  return el;
}
