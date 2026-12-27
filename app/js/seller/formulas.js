// 我的公式：售價＝貨源的公式，再把平台手續費補回去。
// 最上面試算：選一個進貨價，一行一行算到售價；接著每個公式一列（記號、名字、算出來的例子）；
// 最下面是「貨源 × 平台」對照表（點貨源換公式、點平台改手續費）。換進貨價，整頁的數字一起跳。

import { html, mount, svg } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp } from "../core/motion.js";
import { Yen } from "../core/print.js";
import { toast } from "../core/sheet.js";
import { ROUNDS, applyFormula, formulaText } from "../data/formula.js";
import { seller, getFormula, platformsOn, setSourceFormula } from "../data/seller.js";
import { SectionHead } from "../shop/parts.js";
import { ready, Loading, PlatDot, ProfitChip, pickFormula, editPlatform, feeText, ntNum, opOf } from "./kit.js";

/** 算法的記號：跟價格的數字同一種畫法，一筆粗、一筆細 */
export const Glyph = (mode) => (mode === "margin" ? html`<b class="sf-g is-margin" aria-hidden="true">%</b>`
  : html`<svg class="sf-g" viewBox="0 0 100 100" aria-hidden="true">${svg`<g transform=${mode === "times" ? "rotate(-45 50 50)" : ""}><path d="M38 0H62V100H38Z" /><path d="M0 46.500H100V53.500H0Z" /></g>`}</svg>`);
export const COSTS = [100, 300, 800];
let sample = 300;                      // 用哪個進貨價試算（離開再回來還在）

/** 會跳的價格：從上次的數字跳到現在的；字的大小固定，換數字時版面不會動 */
function JumpYen(n, size, before, ms = 420) {
  const el = Yen(n, { size });
  el.style.setProperty("--k", "1");
  if (before != null && before !== n) countUp(el.querySelector("b"), n, { from: before, ms, fmt: ntNum });
  return el;
}
/** 這個公式做的那一步，寫成一小句 */
export const opText = (f) => (f.mode === "times" ? `× ${f.value}` : f.mode === "plus" ? `＋ ${nt(f.value)}` : `留 ${f.value}% 利潤`);

/** 在這個平台賣：補了多少手續費、大約賺多少（寄給客人的運費看你怎麼收，這裡沒有扣） */
export const platSay = (p, r) => `${p.feePct || p.feeFix ? `補回手續費 ${feeText(p)}，` : "免手續費，"}約賺 ${nt(r.profit)}（還沒扣運費）`;
/** 這個公式現在是哪幾種貨源在用 */
export const usedSay = (used) => (used.length ? `${used.map((x) => x.name).join("、")}在用` : "還沒有貨源在用");
/** 對照表一格下面那行小字 */
export const gainSay = (r) => (r.profit < 0 ? `賠 ${ntNum(-r.profit)}` : `賺 ${ntNum(r.profit)}`);

export default function Formulas() {
  if (!ready()) return Loading("我的公式");
  const S = () => seller.get();
  let sumHost, cardsHost, tableHost, offHost;
  const shown = new Map();             // 每個位置上次顯示的價錢（換數字時從舊的跳到新的）
  const jump = (key, n, size) => { const el = JumpYen(n, size, shown.get(key)); shown.set(key, n); return el; };

  /* ---------- 試算：一行一行算到售價 ---------- */
  function paintSum() {
    const src = S().sources[0], f = getFormula(src.formulaId);
    const p = platformsOn().find((x) => x.feePct || x.feeFix) || platformsOn()[0];
    const base = applyFormula(f, { cost: sample }), fin = p ? applyFormula(f, { cost: sample, platform: p }) : null;
    mount(sumHost, html`
      <div class="sf-line"><span>進貨價</span><b class="num">${nt(sample)}</b></div>
      <div class="sf-line"><span>${src.name}套「${f.name}」</span><b class="num">${opText(f)}</b></div>
      <div class="sf-line"><span>收尾數</span><b>${ROUNDS[f.round]?.name || ROUNDS.none.name}</b></div>
      <div class="sf-total"><span class="t-title">售價</span>${jump("base", base.price, 40)}</div>
      ${fin ? html`<div class="sf-plat">
        <span class="col g1 grow"><b class="t-name">在${p.name}賣</b><span class="t-caption t-2">${platSay(p, fin)}</span></span>
        ${jump("fin", fin.price, 24)}</div>` : null}`);
  }

  /* ---------- 一個公式一列 ---------- */
  function paintCards() {
    const fs = S().formulas;
    mount(cardsHost, html`${SectionHead(`${fs.length} 個公式`, { sub: `右邊是進貨價 ${nt(sample)} 套上去的樣子` })}
      <div class="list">${fs.map((f) => {
        const r = applyFormula(f, { cost: sample });
        const used = S().sources.filter((x) => x.formulaId === f.id);
        return html`<button class="list-row sl-fcard" type="button" @click=${() => nav.push("formula", { id: f.id })}>
          <span class="sl-fop fat" aria-hidden="true">${opOf(f)}</span>
          <span class="col grow g1"><b class="t-title clamp-1">${f.name}</b>
            <span class="t-caption t-2">${formulaText(f)}${f.minProfit ? `，至少賺 ${nt(f.minProfit)}` : ""}</span>
            <span class="t-micro t-2">${usedSay(used)}</span></span>
          <span class="sl-fex">${jump(f.id, r.price, 24)}${ProfitChip(r, { withPct: false })}</span>
        </button>`;
      })}</div>
      <button class="btn btn-soft btn-block" type="button" @click=${() => nav.push("formula", { id: "new" })}>${icon("plus")}新增一個公式</button>`);
  }

  /* ---------- 貨源 × 平台：對照表 ---------- */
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
            <span class="sl-mcorner">售價 NT$</span>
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
                  return html`<span class="sl-mcell">${jump(`${src.id}|${p.id}`, r.price, 20)}<span class="num ${r.profit <= 0 ? "t-warn" : ""}">${r.warn ? icon("alert", "ic-xs") : null}${gainSay(r)}</span></span>`;
                }),
              ];
            })}
          </div>
        </div>
      </div>`);
    }
    const off = S().platforms.filter((p) => !p.on);
    mount(offHost, off.length ? html`<div class="col g2"><b class="t-name">還沒打開的平台</b><div class="chips">${off.map((p) => html`<button class="chip" type="button" @click=${() => editPlatform(p.id, repaint)}>${icon("plus")}${p.name}</button>`)}</div></div>` : null);
  }

  // 試算用的進貨價：切換後，算式、公式、對照表一起換數字
  const costSeg = html`<div class="seg" role="group" aria-label="用哪個進貨價試算" style=${`--n:${COSTS.length}`}>
    <i class="seg-thumb"></i>
    ${COSTS.map((c) => html`<button type="button" @click=${() => { if (sample === c) return; sample = c; paintCosts(); repaint(); }}><span class="num">${nt(c)}</span></button>`)}
  </div>`;
  function paintCosts() {
    costSeg.style.setProperty("--i", COSTS.indexOf(sample));
    costSeg.querySelectorAll("button").forEach((b, i) => { b.classList.toggle("is-on", COSTS[i] === sample); b.setAttribute("aria-pressed", String(COSTS[i] === sample)); });
  }
  function repaint() { paintSum(); paintCards(); paintTable(); }

  const body = html`
    <section class="section part sf-try">
      ${SectionHead("試算看看", { sub: "換一個進貨價，下面的數字會一起變" })}
      ${costSeg}
      <div class="soft-box sf-sum" ref=${(x) => { sumHost = x; }}></div>
    </section>
    <section class="section part" ref=${(x) => { cardsHost = x; }}></section>
    <section class="section part sf-times">
      ${SectionHead("每個平台賣多少", { sub: "點左邊的貨源換公式，點上面的平台改手續費" })}
      <div ref=${(x) => { tableHost = x; }}></div>
      <p class="t-caption t-2">手續費是你自己的數字，平台調整費率時記得回來改。</p>
      <div ref=${(x) => { offHost = x; }}></div>
    </section>`;

  const el = Screen({ title: "我的公式", sub: "售價＝貨源的公式＋平台手續費", back: true, pg: "pink", className: "sl sl-formulas", body });
  paintCosts(); repaint();
  // 對照表可以用鍵盤左右鍵捲
  el.addEventListener("keydown", (e) => {
    const sc = e.target.closest?.(".sl-xscroll");
    if (!sc || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    sc.scrollBy({ left: e.key === "ArrowRight" ? 96 : -96, behavior: "smooth" });
  });
  return el;
}
