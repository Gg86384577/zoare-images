// 商品庫：點一下就上架
// 上面吸頂的玻璃列寫清楚「現在套哪個公式」和「看哪個平台的售價」；每張卡片有進貨價 → 售價 → 你賺，
// 一顆「上架」點下去馬上進自己的商城（可以復原）。選了分類可以整組一次上架。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, pct } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, glint, flyTo, shake } from "../core/motion.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { listItems, catsOf } from "../data/catalog.js";
import { formulaText, sourceOf } from "../data/formula.js";
import { seller, costOf, canList, preview, getFormula, getPlatform, platformsOn, setSourceFormula, listOne, listMany, unlist, toggleListing, listingOf, isListed, priceOfListing } from "../data/seller.js";
import { Badge, toneOf } from "../shop/parts.js";
import { ready, Loading, openHow, pickFormula, shortWarn, sourceName, feeText, undoToast } from "./kit.js";

// 上次看的篩選（離開再回來還在）
const view = { source: "all", cat: "", platformId: "" };
const LINE_ORDER = { jp: 0, daigou: 1, women: 2 };

export default function Library() {
  if (!ready()) return Loading("商品庫");
  const S = () => seller.get();
  if (!platformsOn().some((p) => p.id === view.platformId)) view.platformId = platformsOn()[0]?.id || "";
  const all = listItems({ sort: "hot" }).sort((a, b) => LINE_ORDER[a.line] - LINE_ORDER[b.line]);
  const recs = new Map();                      // 商品 id → 卡片上要更新的那幾個元素
  let el, grid, catHost, bulkHost, f1, f2, fAct, countEl, countNum, srcHost;

  const listedCount = () => S().listings.filter((l) => l.on).length;
  const inSource = (it) => view.source === "all" || sourceOf(it) === view.source;
  const shownItems = () => all.filter((it) => inSource(it) && (!view.cat || (it.cats || [it.cat]).includes(view.cat)));
  const platform = () => getPlatform(view.platformId);

  /** 這個商品現在的數字：已經上架的用那筆上架自己的公式或改過的價，還沒上架的用貨源的公式試算 */
  function numbers(item) {
    const l = listingOf(item.id);
    if (l?.on) return { ...priceOfListing(l, view.platformId || undefined), formula: l.priceOverride ? null : getFormula(l.formulaId) };
    return preview(item, { platformId: view.platformId || undefined });
  }

  /* ---------- 吸頂列：套哪個公式、看哪個平台 ---------- */

  function paintStrip() {
    if (view.source === "all") {
      f1.textContent = "每種貨源套各自的公式";
      f2.textContent = S().sources.map((x) => `${x.name}「${getFormula(x.formulaId).name}」`).join("・");
      fAct.textContent = "看公式";
    } else {
      const f = getFormula(S().sources.find((x) => x.id === view.source)?.formulaId);
      f1.textContent = `${sourceName(view.source)} 套「${f.name}」`;
      f2.textContent = formulaText(f);
      fAct.textContent = "換公式";
    }
  }
  const medianCost = (sourceId) => {
    const xs = all.filter((it) => sourceOf(it) === sourceId).map(costOf).filter(Boolean).sort((a, b) => a - b);
    return xs.length ? xs[Math.floor(xs.length / 2)] : 300;
  };
  function changeFormula(sourceId) {
    const cur = S().sources.find((x) => x.id === sourceId);
    pickFormula({
      title: `${cur.name}用哪個公式`,
      note: "之後上架的會照這個公式算。已經上架的不會變，可以到那個商品裡個別換。",
      currentId: cur.formulaId, cost: medianCost(sourceId),
      onPick: (id) => {
        if (id === cur.formulaId) return;
        setSourceFormula(sourceId, id);
        paintStrip(); repaintNumbers();
        toast(`${cur.name}改套「${getFormula(id).name}」`, { icon: "calc" });
      },
    });
  }
  function openSources() {
    const s = openSheet({
      title: "每種貨源套哪個公式",
      body: html`<p class="t-caption t-2">貨源決定基本加價；平台的手續費會另外補上。點一種貨源就能換公式。</p>
        <div class="card-flat list">${S().sources.map((x) => {
          const f = getFormula(x.formulaId);
          return html`<button class="list-row" type="button" @click=${() => { s.close(); changeFormula(x.id); }}>
            <span class="col grow"><span class="t-name t-strong">${x.name}</span><span class="t-caption t-2">「${f.name}」${formulaText(f)}</span></span>${icon("chev-r", "chev")}
          </button>`;
        })}</div>`,
    });
  }

  /* ---------- 卡片 ---------- */

  const inView = (card) => { const r = card.getBoundingClientRect(); return r.bottom > 0 && r.top < (el?.clientHeight || 900); };

  function paintNumbers(rec, animate = false) {
    if (!rec.ok) return;
    const r = numbers(rec.item);
    rec.cost.textContent = nt(r.cost);
    if (animate && rec.last !== r.price && inView(rec.card)) countUp(rec.price, r.price, { from: rec.last, ms: 420, fmt: nt }); else rec.price.textContent = nt(r.price);
    rec.last = r.price;
    rec.profit.className = `num ${r.profit <= 0 ? "t-warn" : r.warn ? "t-need" : "t-ok"}`;
    rec.profit.textContent = r.profit < 0 ? `賠 ${nt(-r.profit)}` : `${nt(r.profit)}・${pct(r.margin)}`;
    mount(rec.foot, [
      r.warn ? html`<span class="badge ${r.profit <= 0 ? "badge-hot" : "badge-need"}">${icon("alert")}${shortWarn(r.warn)}</span>` : null,
      html`<span class="sl-how">怎麼算的${icon("chev-r", "ic-xs")}</span>`,
    ]);
  }
  function paintState(rec, animate = false) {
    if (!rec.ok) return;
    const on = isListed(rec.item.id);
    rec.card.classList.toggle("is-listed", on);
    rec.on.hidden = !on;
    rec.btn.classList.toggle("is-on", on);
    rec.btn.setAttribute("aria-pressed", String(on));
    mount(rec.btn, html`<span class="row g2 ${animate ? "fx-pop" : ""}">${on ? icon("check", animate ? "check-mark is-on" : "") : icon("plus")}${on ? "已上架" : "上架"}</span>`);
  }
  const repaintNumbers = () => { for (const rec of recs.values()) paintNumbers(rec, true); };

  function paintCount(animate = true) {
    const n = listedCount();
    if (animate && countNum.textContent !== String(n)) bump(countEl);
    countNum.textContent = String(n);
    countEl.setAttribute("aria-label", `已上架 ${n} 款，回我的商城`);
  }

  /** 點「上架」：馬上上架；再點一次＝先不賣（留著喊單紀錄） */
  function toggle(rec) {
    const { item } = rec;
    const had = listingOf(item.id);
    if (had?.on) {
      toggleListing(had.id);
      paintState(rec, true); paintNumbers(rec); paintCount(); paintBulk();
      undoToast("先不賣這款了", () => { toggleListing(had.id); paintState(rec, true); paintNumbers(rec); paintCount(); paintBulk(); }, { icon: "pause" });
      return;
    }
    let listing;
    try { listing = listOne(item.id); } catch (err) { toast(err.message, { icon: "alert" }); shake(rec.btn); return; }
    paintState(rec, true); paintNumbers(rec);
    glint(rec.card);
    flyTo(rec.img, countEl).then(() => paintCount());
    paintBulk();
    undoToast(`已上架，賣 ${nt(numbers(item).price)}`, () => {
      if (had) toggleListing(listing.id); else unlist(listing.id);
      paintState(rec, true); paintNumbers(rec); paintCount(); paintBulk();
    });
  }

  function how(rec) {
    const r = numbers(rec.item);
    openHow(rec.item, { result: r, formula: r.formula, platform: platform(), onChange: isListed(rec.item.id) ? null : () => changeFormula(sourceOf(rec.item)) });
  }

  function Card(item) {
    const can = canList(item);
    const rec = { item, ok: can.ok, last: 0 };
    rec.card = html`<article class="pcard sl-lc" data-id=${item.id}>
      <span class="pcard-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-tall" : ""}">
        <img src=${item.img} alt="" loading="lazy" decoding="async" ref=${(x) => { rec.img = x; }}>
        ${Badge(item)}
        <span class="sl-lc-on" hidden ref=${(x) => { rec.on = x; }}>${icon("check", "ic-xs")}</span>
      </span>
      <div class="pcard-body">
        <h3 class="pcard-name clamp-2">${item.name}</h3>
        ${can.ok ? html`
          <button class="sl-ledger" type="button" aria-label=${`${item.name}：售價怎麼算的`} @click=${() => how(rec)}>
            <span class="kv"><span>進貨價</span><span class="num" ref=${(x) => { rec.cost = x; }}></span></span>
            <span class="kv"><span>售價</span><b class="pcard-price" ref=${(x) => { rec.price = x; }}></b></span>
            <span class="kv"><span>你賺</span><b ref=${(x) => { rec.profit = x; }}></b></span>
            <span class="sl-ledger-foot" ref=${(x) => { rec.foot = x; }}></span>
          </button>
          <button class="btn btn-soft btn-block sl-list-btn" type="button" ref=${(x) => { rec.btn = x; }} @click=${() => toggle(rec)}></button>`
        : html`<p class="sl-lc-no t-micro">${icon("lock", "ic-xs")}<span>${can.why}</span></p>`}
      </div>
    </article>`;
    paintNumbers(rec); paintState(rec);
    recs.set(item.id, rec);
    return rec.card;
  }

  /* ---------- 篩選 ---------- */

  const SOURCES = [{ id: "all", name: "全部" }, ...S().sources];
  const countOf = (id) => all.filter((it) => id === "all" || sourceOf(it) === id).length;

  function paintCats() {
    const pool = all.filter(inSource);
    const cats = catsOf().filter((c) => !["kr", "cn"].includes(c.id)).map((c) => ({ ...c, n: pool.filter((it) => (it.cats || [it.cat]).includes(c.id)).length })).filter((c) => c.n);
    if (view.cat && !cats.some((c) => c.id === view.cat)) view.cat = "";
    const chip = (id, name, n) => html`<button class="chip ${view.cat === id ? "is-on" : ""}" type="button" aria-pressed=${String(view.cat === id)} @click=${() => { view.cat = id; paintCats(); paintGrid(); }}>${name}<span class="num">${n}</span></button>`;
    mount(catHost, [chip("", "全部分類", pool.length), ...cats.map((c) => chip(c.id, c.name, c.n))]);
  }

  function paintBulk() {
    if (!view.cat) { mount(bulkHost, null); return; }
    const name = catsOf().find((c) => c.id === view.cat)?.name || "";
    const todo = shownItems().filter((it) => canList(it).ok && !isListed(it.id));
    mount(bulkHost, todo.length
      ? html`<button class="btn btn-primary btn-block fx-rise" type="button" @click=${() => bulk(todo, name)}>${icon("sparkle")}這 ${todo.length} 款全部上架</button>`
      : html`<div class="notice notice-ok fx-rise">${icon("check")}<span>「${name}」能上的都上架了。</span></div>`);
  }

  async function bulk(todo, name) {
    if (todo.length > 12 && !(await confirmSheet({ title: `一次上架 ${todo.length} 款？`, text: `「${name}」還沒上架的 ${todo.length} 款會全部進你的商城，售價照公式算。上架後可以復原。`, yes: "全部上架", no: "再想想" }))) return;
    const before = new Map(todo.map((it) => [it.id, listingOf(it.id)]));
    const n = listMany(todo.map((it) => it.id));
    todo.forEach((it, i) => {
      const rec = recs.get(it.id);
      if (rec) setTimeout(() => { paintState(rec, true); paintNumbers(rec); if (inView(rec.card)) glint(rec.card); }, Math.min(i, 10) * 45);
    });
    paintCount(); paintBulk();
    undoToast(`已上架 ${n} 款`, () => {
      for (const it of todo) { const l = listingOf(it.id); if (!l) continue; if (before.get(it.id)) { if (l.on) toggleListing(l.id); } else unlist(l.id); }
      for (const it of todo) { const rec = recs.get(it.id); if (rec) { paintState(rec, true); paintNumbers(rec); } }
      paintCount(); paintBulk();
    }, { icon: "sparkle" });
  }

  function paintGrid() {
    const items = shownItems();
    recs.clear();
    paintBulk();
    if (!items.length) {
      mount(grid, html`<div class="empty sl-lib-empty">${icon("search")}<p class="t-title">這裡目前沒有商品</p><p class="t-caption">換一個貨源或分類看看。</p>
        <button class="btn btn-soft" type="button" @click=${() => { view.source = "all"; view.cat = ""; paintSources(); paintStrip(); paintCats(); paintGrid(); }}>看全部商品</button></div>`);
      return;
    }
    mount(grid, items.map(Card));
  }

  function paintSources() {
    mount(srcHost, SOURCES.map((x) => html`<button class="chip ${view.source === x.id ? "is-on" : ""}" type="button" aria-pressed=${String(view.source === x.id)}
      @click=${() => { view.source = x.id; view.cat = ""; paintSources(); paintStrip(); paintCats(); paintGrid(); el.scrollEl.scrollTo({ top: 0 }); }}>${x.name}<span class="num">${countOf(x.id)}</span></button>`));
  }

  /* ---------- 畫面 ---------- */

  const platChip = (p) => html`<button class="chip ${p.id === view.platformId ? "is-on" : ""}" type="button" aria-pressed=${String(p.id === view.platformId)} data-p=${p.id}
    @click=${(e) => {
      if (view.platformId === p.id) return;
      view.platformId = p.id;
      for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-pressed", String(b === e.currentTarget)); }
      repaintNumbers();
    }}>${p.name}${p.feePct || p.feeFix ? html`<span class="num">${feeText(p)}</span>` : null}</button>`;

  const body = html`
    <div class="sticky-bar sl-strip-wrap fx-drop">
      <div class="glass glass-strong glass-float sl-strip">
        <button class="sl-strip-f" type="button" @click=${() => (view.source === "all" ? openSources() : changeFormula(view.source))}>
          <span class="mono mono-sm is-on">${icon("calc", "ic-sm")}</span>
          <span class="col grow">
            <span class="t-caption t-strong clamp-1" ref=${(x) => { f1 = x; }}></span>
            <span class="t-micro t-2 clamp-1" ref=${(x) => { f2 = x; }}></span>
          </span>
          <span class="row t-caption t-action t-strong nowrap"><span ref=${(x) => { fAct = x; }}></span>${icon("chev-r", "ic-xs")}</span>
        </button>
        <div class="sl-strip-p">
          <span class="t-micro t-2 nowrap" id="lib-plat-label">看哪個平台的售價</span>
          <div class="sl-strip-plats" role="group" aria-labelledby="lib-plat-label">${platformsOn().map(platChip)}</div>
        </div>
      </div>
    </div>
    <div class="section section-tight fx-rise" style="--i:1">
      <div class="chips hscroll" role="group" aria-label="貨源" ref=${(x) => { srcHost = x; }}></div>
      <div class="chips hscroll" role="group" aria-label="分類" ref=${(x) => { catHost = x; }}></div>
    </div>
    <div class="section">
      <div ref=${(x) => { bulkHost = x; }}></div>
      <div class="pgrid fx-stagger" ref=${(x) => { grid = x; }}></div>
    </div>`;

  el = Screen({
    title: "商品庫", back: true, className: "sl sl-lib",
    right: html`<button class="sl-count" type="button" ref=${(x) => { countEl = x; }} @click=${() => nav.tab("mall")}>已上架<b class="num" ref=${(x) => { countNum = x; }}></b>款</button>`,
    body,
  });
  paintStrip(); paintSources(); paintCats(); paintGrid(); paintCount(false);
  return el;
}
