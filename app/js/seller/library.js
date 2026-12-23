// 商品庫：最上面切兩區。
// 「ZOARÉ 批發商品」：叫過貨、付款確認的才能上架。先放現在就能上架的，再放等付款確認的，最後才是還沒叫貨的（可以找、可以逛，點了去叫貨）。
// 「我自己的商品」：自己的貨，加了就上架，不會算進要向 ZOARÉ 叫的貨。
// 每張卡片有進貨價 → 售價 → 你賺（照這種貨源的公式、看你選的平台算），點一下上架，可以復原。
// 能不能上架由 seller.js 的 canList 決定，這裡只照它回的原因帶人去下一步。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, pct } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { countUp, bump, flyTo, shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { listItems, catsOf } from "../data/catalog.js";
import { formulaText, sourceOf } from "../data/formula.js";
import { seller, costOf, canList, quote, stats, stockOf, getFormula, getPlatform, platformsOn, setSourceFormula, listOne, listMany, unlist, toggleListing, listingOf, isListed, readyItems, waitingItems, ownItems } from "../data/seller.js";
import { openItem, toneOf } from "../shop/parts.js";
import { ready, Loading, ItemBadge, Seg, StartGuide, Thumb, openHow, pickFormula, roomText, shortWarn, feeText, undoToast } from "./kit.js";

// 上次看的是哪一區、哪個平台、找了什麼（離開再回來還在）
const FEW = 12;                                // 還沒叫貨的先放幾款，要看再往下放
const view = { zone: "zoare", platformId: "", source: "all", cat: "", q: "", more: FEW };

export default function Library({ params }) {
  if (!ready()) return Loading("商品庫");
  if (params.zone) { view.zone = params.zone; delete params.zone; }       // 從別頁指定要看哪一區：只算第一次，之後照他自己切的
  const S = () => seller.get();
  if (!platformsOn().some((p) => p.id === view.platformId)) view.platformId = platformsOn()[0]?.id || "";
  const recs = new Map();                      // 商品 id → 卡片上要更新的那幾個元素
  let el, zoneHost, countEl, countNum, bulkHost;
  const goods = readyItems(), waiting = waitingItems(), platform = () => getPlatform(view.platformId);

  /* ---------- 公式和平台：每種貨源套哪個公式、看哪個平台的售價 ---------- */

  function changeFormula(sourceId) {
    const cur = S().sources.find((x) => x.id === sourceId);
    const costs = listItems({}).filter((it) => sourceOf(it) === sourceId).map(costOf).filter(Boolean).sort((a, b) => a - b);
    pickFormula({
      title: `${cur.name}用哪個公式`,
      note: "之後新上架的會照這個公式算。上過架的（包含先不賣的）不會變，可以到那個商品裡個別換。",
      currentId: cur.formulaId, cost: costs[Math.floor(costs.length / 2)] || 300,
      onPick: (id) => { if (id === cur.formulaId) return; setSourceFormula(sourceId, id); repaintNumbers(); toast(`${cur.name}改套「${getFormula(id).name}」`, { icon: "calc" }); },
    });
  }
  function openSources() {
    const s = openSheet({
      title: "售價照哪個公式算",
      body: html`<p class="t-caption t-2">每種貨源可以套不同的公式。平台的手續費會另外補上。點一種就能換。</p>
        <div class="card-flat list">${S().sources.map((x) => { const f = getFormula(x.formulaId); return html`<button class="list-row" type="button" @click=${() => { s.close(); changeFormula(x.id); }}>
          <span class="col grow"><span class="t-name t-strong">${x.name}</span><span class="t-caption t-2">「${f.name}」${formulaText(f)}</span></span>${icon("chev-r", "chev")}</button>`; })}</div>
        <button class="btn btn-plain" type="button" @click=${() => { s.close(); nav.push("formulas"); }}>${icon("calc")}管理我的公式</button>`,
    });
  }
  function PriceBar() {
    const plats = platformsOn();
    return html`<div class="card sl-pricebar">
      <button class="sl-pricebar-f" type="button" @click=${openSources}><span class="t-caption t-strong grow">售價照公式算</span><span class="row t-caption t-action t-strong nowrap">換公式${icon("chev-r", "ic-xs")}</span></button>
      ${plats.length ? html`<div class="sl-pricebar-p"><span class="t-micro t-2 nowrap" id="lib-plat">看哪裡的售價</span><div class="sl-pricebar-chips" role="group" aria-labelledby="lib-plat">${plats.map((p) => html`<button class="chip ${p.id === view.platformId ? "is-on" : ""}" type="button" aria-pressed=${String(p.id === view.platformId)}
        @click=${(e) => {
          if (view.platformId === p.id) return;
          view.platformId = p.id;
          for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-pressed", String(b === e.currentTarget)); }
          repaintNumbers();
        }}>${p.name}${p.feePct || p.feeFix ? html`<span class="num">${feeText(p)}</span>` : null}</button>`)}</div></div>` : null}
    </div>`;
  }

  /* ---------- 一張能上架的卡片 ---------- */

  const inView = (card) => { const r = card.getBoundingClientRect(); return r.bottom > 0 && r.top < (el?.clientHeight || 900); };
  /** 上過架的用那一筆自己的公式或改過的價，沒上過的照貨源的公式試算：點之前看到的價格＝點了之後的價格 */
  const numbers = (item) => quote(item, { platformId: view.platformId || undefined });

  function paintNumbers(rec, animate = false) {
    const r = numbers(rec.item);
    rec.cost.textContent = r.noCost ? "沒填" : nt(r.cost);
    if (animate && rec.last !== r.price && inView(rec.card)) countUp(rec.price, r.price, { from: rec.last, ms: 420, fmt: nt }); else rec.price.textContent = nt(r.price);
    rec.last = r.price;
    rec.profit.className = `num ${r.noCost ? "" : r.profit <= 0 ? "t-warn" : r.warn ? "t-need" : "t-ok"}`;
    rec.profit.textContent = r.noCost ? "—" : r.profit < 0 ? `賠 ${nt(-r.profit)}` : `${nt(r.profit)}・${pct(r.margin)}`;
    mount(rec.foot, r.warn ? html`<span class="badge ${r.profit <= 0 ? "badge-hot" : "badge-need"}">${icon("alert")}${shortWarn(r.warn)}</span>` : null);
  }
  function paintState(rec, animate = false) {
    const on = isListed(rec.item.id);
    rec.card.classList.toggle("is-listed", on);
    rec.btn.classList.toggle("is-on", on);
    rec.btn.setAttribute("aria-pressed", String(on));
    mount(rec.btn, html`<span class="row g2 ${animate ? "fx-pop" : ""}">${on ? icon("check") : icon("plus")}${on ? "已上架" : "上架"}</span>`);
  }
  const repaintNumbers = () => { for (const rec of recs.values()) paintNumbers(rec, true); };
  function paintCount(animate = true) {
    const n = stats().on;
    if (animate && countNum.textContent !== String(n)) bump(countEl);
    countNum.textContent = String(n);
    countEl.setAttribute("aria-label", `在賣 ${n} 款，回我的商城`);
  }
  const after = (rec) => { paintState(rec, true); paintNumbers(rec); paintCount(); paintBulk(); };

  /** 點「上架」：馬上上架；再點一次＝先不賣（留著喊單紀錄） */
  function toggle(rec) {
    const { item } = rec, had = listingOf(item.id);
    if (had?.on && isListed(item.id)) {
      toggleListing(had.id); after(rec);
      undoToast("先不賣這款了", () => { toggleListing(had.id); after(rec); }, { icon: "pause" });
      return;
    }
    let listing;
    try { listing = listOne(item.id); } catch (err) { toast(err.message, { icon: "alert" }); shake(rec.btn); return; }
    paintState(rec, true); paintNumbers(rec); paintBulk();
    flyTo(rec.img, countEl).then(() => paintCount());
    undoToast(`已上架，賣 ${nt(numbers(item).price)}`, () => { if (had) toggleListing(listing.id); else unlist(listing.id); after(rec); });
  }
  function how(rec) {
    const r = numbers(rec.item);
    openHow(rec.item, { result: r, formula: r.formula, platform: platform(), onChange: rec.item.own || listingOf(rec.item.id) ? null : () => changeFormula(sourceOf(rec.item)) });
  }

  function Card(item) {
    const rec = { item, last: 0 }, room = stockOf(item), had = item.own ? "" : `你叫了 ${room.have} 件`;
    rec.card = html`<article class="pcard sl-goods" data-id=${item.id}>
      <span class="pcard-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-tall" : ""}">
        <img src=${item.img} alt="" loading="lazy" decoding="async" ref=${(x) => { rec.img = x; }}>${ItemBadge(item)}</span>
      <div class="pcard-body">
        <h3 class="pcard-name clamp-2">${item.name}</h3>
        <p class="sl-stock">${had ? html`<b>${had}</b>` : null}<span class=${room.left === 0 ? "t-warn" : ""}>${roomText(room)}</span></p>
        <button class="sl-ledger" type="button" @click=${() => how(rec)}>
          <span class="kv"><span>進貨價</span><span class="num" ref=${(x) => { rec.cost = x; }}></span></span>
          <span class="kv"><span>售價</span><b class="pcard-price" ref=${(x) => { rec.price = x; }}></b></span>
          <span class="kv"><span>你賺</span><b ref=${(x) => { rec.profit = x; }}></b></span>
          <span ref=${(x) => { rec.foot = x; }}></span><span class="sr-only">，看售價怎麼算的</span>
        </button>
        <div class="sl-goods-act"><button class="btn btn-soft grow sl-list-btn" type="button" ref=${(x) => { rec.btn = x; }} @click=${() => toggle(rec)}></button>
          ${item.own ? html`<button class="btn btn-ghost" type="button" aria-label=${`改「${item.name}」`} @click=${() => nav.push("ownitem", { id: item.id })}>改</button>` : null}</div>
      </div>
    </article>`;
    paintNumbers(rec); paintState(rec);
    recs.set(item.id, rec);
    return rec.card;
  }

  /* ---------- 第一區：ZOARÉ 批發商品 ---------- */

  function paintBulk() {
    if (!bulkHost) return;
    const todo = (view.zone === "own" ? ownItems() : goods).filter((it) => !isListed(it.id));
    mount(bulkHost, todo.length > 1 ? html`<button class="btn btn-primary btn-block" type="button" @click=${() => bulk(todo)}>全部上架（${todo.length} 款）</button>`
      : !todo.length ? html`<p class="t-caption t-2 row g2">${icon("check", "ic-sm")}叫過的貨都上架了</p>` : null);
  }
  function bulk(todo) {
    const before = new Map(todo.map((it) => [it.id, listingOf(it.id)]));
    const n = listMany(todo.map((it) => it.id));
    todo.forEach((it, i) => { const rec = recs.get(it.id); if (rec) setTimeout(() => { paintState(rec, true); paintNumbers(rec); }, Math.min(i, 10) * 45); });
    paintCount(); paintBulk();
    undoToast(`${n} 款都上架了`, () => {
      for (const it of todo) { const l = listingOf(it.id); if (!l) continue; if (before.get(it.id)) { if (l.on) toggleListing(l.id); } else unlist(l.id); }
      for (const it of todo) { const rec = recs.get(it.id); if (rec) { paintState(rec, true); paintNumbers(rec); } }
      paintCount(); paintBulk();
    });
  }

  /** 等付款確認的：看得到是哪張訂單 */
  const WaitRow = (item) => { const can = canList(item); return html`<li class="list-row"><button class="sl-lmain" type="button" @click=${() => nav.push("order", { id: can.orderId })}>
    ${Thumb(item)}<span class="col grow g1"><span class="t-name clamp-2">${item.name}</span><span class="t-caption t-2">叫了 ${can.qty} 件・${can.why}</span></span><span class="row t-caption t-action t-strong nowrap">看訂單${icon("chev-r", "ic-xs")}</span></button></li>`; };

  /** 還沒叫貨的：先給他看賣了能賺多少，按鈕帶他去叫貨 */
  function LockedCard(item) {
    const can = canList(item), r = costOf(item) ? quote(item, { platformId: view.platformId || undefined }) : null, go = can.code === "order";
    let img;
    return html`<article class="pcard sl-goods is-locked">
      <button class="sl-goods-open" type="button" @click=${() => openItem(item, img)}>
        <span class="pcard-img tone-${toneOf(item)} ${item.photo ? "is-photo" : ""} ${item.line === "women" ? "is-tall" : ""}"><img src=${item.img} alt="" loading="lazy" decoding="async" ref=${(x) => { img = x; }}>${ItemBadge(item)}</span>
        <span class="pcard-body"><span class="pcard-name clamp-2">${item.name}</span>
          ${r ? html`<span class="sl-ledger"><span class="kv"><span>叫貨價</span><b class="pcard-price">${nt(r.cost)}</b></span><span class="kv"><span>可以賣</span><span class="num">${nt(r.price)}</span></span></span>` : null}
          <span class="sl-lock">${icon("lock", "ic-xs")}<span>${listingOf(item.id) ? "上架過，叫貨後會自己恢復" : can.why}</span></span></span>
      </button>
      <div class="sl-goods-act"><button class="btn btn-ghost btn-block" type="button" @click=${() => openItem(item, img)}>${go ? "先去叫貨" : "看商品"}</button></div>
    </article>`;
  }
  /** 還沒叫貨的那一區：可以找、可以照貨源和分類看 */
  function Locked() {
    let grid, srcHost, catHost, moreHost, noteEl;
    const mine = new Set([...goods, ...waiting].map((it) => it.id));
    // 要自己在官網買的不能上架，不放；上架過、正在暫停的排最前面；現在能叫的排前面
    const rank = (it) => (listingOf(it.id) ? 0 : canList(it).code === "order" ? 1 : 2);
    const all = listItems({ sort: "hot" }).filter((it) => !mine.has(it.id) && canList(it).code !== "self").map((it, i) => [it, rank(it), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
    const inSource = (it) => view.source === "all" || sourceOf(it) === view.source;
    const hits = () => { const q = view.q.trim().toLowerCase(); return all.filter((it) => inSource(it) && (!view.cat || (it.cats || [it.cat]).includes(view.cat)) && (!q || `${it.name}${it.series || ""}${it.type || ""}${it.brand || ""}`.toLowerCase().includes(q))); };
    const chip = (on, name, n, fn) => html`<button class="chip ${on ? "is-on" : ""}" type="button" aria-pressed=${String(on)} @click=${fn}>${name}<span class="num">${n}</span></button>`;
    const paintChips = () => {
      mount(srcHost, [{ id: "all", name: "全部" }, ...S().sources].map((x) => [x, all.filter((it) => x.id === "all" || sourceOf(it) === x.id).length]).filter(([, n]) => n)
        .map(([x, n]) => chip(view.source === x.id, x.name, n, () => { view.source = x.id; view.cat = ""; view.more = FEW; paintChips(); paint(); })));
      const pool = all.filter(inSource);
      const cats = catsOf().filter((c) => !["kr", "cn"].includes(c.id)).map((c) => [c, pool.filter((it) => (it.cats || [it.cat]).includes(c.id)).length]).filter(([, n]) => n);
      if (view.cat && !cats.some(([c]) => c.id === view.cat)) view.cat = "";
      catHost.hidden = cats.length < 2;
      mount(catHost, [chip(!view.cat, "全部分類", pool.length, () => { view.cat = ""; view.more = FEW; paintChips(); paint(); }), ...cats.map(([c, n]) => chip(view.cat === c.id, c.name, n, () => { view.cat = c.id; view.more = FEW; paintChips(); paint(); }))]);
    };
    const paint = () => {
      const xs = hits(), few = xs.slice(0, view.more);
      noteEl.textContent = `${xs.length} 款`;
      mount(grid, few.length ? few.map(LockedCard) : html`<div class="empty sl-lib-empty"><p class="t-title">找不到商品</p><p class="t-caption">換個字，或換一個貨源、分類看看。</p><button class="btn btn-soft" type="button" @click=${() => { Object.assign(view, { source: "all", cat: "", q: "", more: FEW }); search.value = ""; paintChips(); paint(); }}>看全部</button></div>`);
      mount(moreHost, xs.length > few.length ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => { view.more += FEW * 2; paint(); }}>再看 ${Math.min(FEW * 2, xs.length - few.length)} 款</button>` : null);
    };
    let search;
    const block = html`<section class="section sl-zone-part">
      <div class="section-head"><h2 class="t-heading">還沒叫貨</h2><span class="t-caption t-2 num" ref=${(x) => { noteEl = x; }}></span></div>
      <p class="t-caption t-2">先叫貨才能上架。下面是照你的公式，叫了可以賣多少。</p>
      <label class="sl-find">${icon("search")}<input type="search" class="input" placeholder="找商品、角色" aria-label="找還沒叫貨的商品" enterkeyhint="search" value=${view.q} ref=${(x) => { search = x; }} @input=${(e) => { view.q = e.currentTarget.value; view.more = FEW; paint(); }}></label>
      <div class="chips hscroll" role="group" aria-label="貨源" ref=${(x) => { srcHost = x; }}></div>
      <div class="chips hscroll" role="group" aria-label="分類" ref=${(x) => { catHost = x; }}></div>
      <div class="pgrid" ref=${(x) => { grid = x; }}></div>
      <div ref=${(x) => { moreHost = x; }}></div>
    </section>`;
    paintChips(); paint();
    return block;
  }

  const ZoareZone = () => html`
    ${goods.length ? html`<section class="section sl-zone-part">
        <div class="section-head"><h2 class="t-heading">可以上架</h2><span class="t-caption t-2 num">${goods.length} 款・付款確認過的貨</span></div>
        <div ref=${(x) => { bulkHost = x; }}></div>
        ${PriceBar()}
        <div class="pgrid fx-stagger">${goods.map(Card)}</div>
      </section>` : waiting.length ? null : html`<div class="section">${StartGuide()}</div>`}
    ${waiting.length ? html`<section class="section sl-zone-part">
        <div class="section-head"><h2 class="t-heading">等付款確認</h2><span class="t-caption t-2 num">${waiting.length} 款</span></div>
        <ul class="card list">${waiting.map(WaitRow)}</ul>
      </section>` : null}
    ${Locked()}`;

  /* ---------- 第二區：我自己的商品 ---------- */

  function OwnZone() {
    const mine = ownItems(), add = (cls) => html`<button class="btn ${cls}" type="button" @click=${() => nav.push("ownitem")}>${icon("plus")}加一個商品</button>`;
    if (!mine.length) return html`<div class="section"><div class="card sl-none">
      <p class="t-title">放上你自己的商品</p>
      <p class="t-caption t-2">手作的、二手的、別的地方進的都可以。會跟批發商品一起出現在你的商城，不會算進要向 ZOARÉ 叫的貨。</p>${add("btn-primary btn-lg")}</div></div>`;
    return html`<section class="section sl-zone-part">
      <div class="section-head"><h2 class="t-heading">我自己的商品</h2><span class="t-caption t-2 num">${mine.length} 款</span></div>
      ${add("btn-primary btn-block")}
      <div class="pgrid fx-stagger">${mine.map(Card)}</div>
      <p class="t-caption t-2">進貨價只有你自己看得到，客人看不到。</p>
    </section>`;
  }

  /* ---------- 畫面 ---------- */

  const paintZone = () => { recs.clear(); bulkHost = null; mount(zoneHost, view.zone === "own" ? OwnZone() : ZoareZone()); paintBulk(); };
  el = Screen({
    title: "商品庫", back: true, className: "sl sl-lib",
    right: html`<button class="sl-count" type="button" ref=${(x) => { countEl = x; }} @click=${() => nav.tab("mall")}>在賣<b class="num" ref=${(x) => { countNum = x; }}></b>款</button>`,
    body: html`<div class="sl-zones">${Seg([{ id: "zoare", name: "ZOARÉ 批發商品" }, { id: "own", name: "我自己的商品" }], view.zone, (id) => { view.zone = id; paintZone(); el.scrollEl.scrollTo({ top: 0 }); }, "看哪一區")}</div>
      <div class="col" ref=${(x) => { zoneHost = x; }}></div>`,
  });
  paintZone(); paintCount(false);
  return el;
}
