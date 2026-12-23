// 商品庫：最上面切兩區。
// 「ZOARÉ 批發商品」：叫過貨、付款確認的才能上架。先放現在就能上架的，再放等付款確認的，最後才是還沒叫貨的（可以找、可以逛，點了去叫貨）。
// 「我自己的商品」：自己的貨，加了就上架，不會算進要向 ZOARÉ 叫的貨。
// 能上架的一款一列：左邊一塊顏色壓著商品，右邊是價格吊牌（進貨價 → 售價 → 賺，照這種貨源的公式、看你選的平台算），點一下上架，可以復原。
// 還沒上架的排前面。大標下面那一條直接寫規則：有叫貨才能上架。
// 能不能上架由 seller.js 的 canList 決定，這裡只照它回的原因帶人去下一步。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, flyTo, glint, shake } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { listItems, catsOf } from "../data/catalog.js";
import { formulaText, sourceOf } from "../data/formula.js";
import { seller, costOf, canList, quote, stats, stockOf, getFormula, getPlatform, platformsOn, setSourceFormula, listOne, listMany, unlist, toggleListing, listingOf, isListed, readyItems, waitingItems, ownItems } from "../data/seller.js";
import { No } from "../core/print.js";
import { Shot, pageOf } from "../core/shot.js";
import { openItem } from "../shop/parts.js";
import { ready, Loading, ItemBadge, ProfitChip, Seg, StartGuide, Thumb, YenNum, openHow, pickFormula, roomText, shortWarn, feeText, undoToast } from "./kit.js";

// 上次看的是哪一區、哪個平台、找了什麼（離開再回來還在）
const FEW = 12;                                // 還沒叫貨的先放幾款，要看再往下放
const view = { zone: "zoare", platformId: "", source: "all", cat: "", q: "", more: FEW };

export default function Library({ params }) {
  if (!ready()) return Loading("商品庫");
  if (params.zone) { view.zone = params.zone; delete params.zone; }       // 從別頁指定要看哪一區：只算第一次，之後照他自己切的
  const S = () => seller.get();
  if (!platformsOn().some((p) => p.id === view.platformId)) view.platformId = platformsOn()[0]?.id || "";
  const recs = new Map();                      // 商品 id → 卡片上要更新的那幾個元素
  let el, zoneHost, ruleHost, countEl, countNum, bulkHost;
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
      body: html`<p class="t-caption">每種貨源可以套不同的公式。平台的手續費會另外補上。點一種就能換。</p>
        <div class="list">${S().sources.map((x) => { const f = getFormula(x.formulaId); return html`<button class="list-row" type="button" @click=${() => { s.close(); changeFormula(x.id); }}>
          <span class="col grow"><span class="t-title">${x.name}</span><span class="t-caption">「${f.name}」${formulaText(f)}</span></span>${icon("chev-r", "chev")}</button>`; })}</div>
        <button class="btn btn-plain" type="button" @click=${() => { s.close(); nav.push("formulas"); }}>${icon("calc")}管理我的公式</button>`,
    });
  }
  function PriceBar() {
    const plats = platformsOn();
    return html`<div class="ruled sl-pricebar">
      <button class="sl-pricebar-f" type="button" @click=${openSources}><b class="t-caption grow">售價照公式算</b><span class="row t-caption t-strong nowrap">換公式${icon("chev-r", "ic-xs")}</span></button>
      ${plats.length ? html`<div class="sl-pricebar-p"><b class="t-caption nowrap" id="lib-plat">看哪裡的售價</b><div class="sl-pricebar-chips" role="group" aria-labelledby="lib-plat">${plats.map((p) => html`<button class="chip ${p.id === view.platformId ? "is-on" : ""}" type="button" aria-pressed=${String(p.id === view.platformId)}
        @click=${(e) => {
          if (view.platformId === p.id) return;
          view.platformId = p.id;
          for (const b of e.currentTarget.parentElement.children) { b.classList.toggle("is-on", b === e.currentTarget); b.setAttribute("aria-pressed", String(b === e.currentTarget)); }
          repaintNumbers();
        }}>${p.name}${p.feePct || p.feeFix ? html`<span class="num">${feeText(p)}</span>` : null}</button>`)}</div></div>` : null}
    </div>`;
  }

  /* ---------- 能上架的一列 ---------- */

  const inView = (card) => { const r = card.getBoundingClientRect(); return r.bottom > 0 && r.top < (el?.clientHeight || 900); };
  /** 上過架的用那一筆自己的公式或改過的價，沒上過的照貨源的公式試算：點之前看到的價格＝點了之後的價格 */
  const numbers = (item) => quote(item, { platformId: view.platformId || undefined });

  function paintNumbers(rec, animate = false) {
    const r = numbers(rec.item);
    rec.cost.textContent = r.noCost ? "沒填" : nt(r.cost);
    rec.price.set(r.price, { jump: animate && inView(rec.card), size: r.price > 999 ? 46 : 52 });
    mount(rec.profit, r.warn ? html`<span class="sl-profit is-${r.profit <= 0 ? "hot" : "need"}">${icon("alert")}<span>${r.profit < 0 ? "賠" : "賺"} <span class="num">${nt(Math.abs(r.profit))}</span>・${shortWarn(r.warn)}</span></span>` : ProfitChip(r));
  }
  function paintState(rec, animate = false) {
    const on = isListed(rec.item.id);
    rec.card.classList.toggle("is-listed", on);
    rec.btn.classList.toggle("is-on", on);
    rec.btn.setAttribute("aria-pressed", String(on));
    mount(rec.btn, on ? html`<span class="stamp stamp-sm ${animate ? "is-slam" : ""}" style="--tilt:-5deg">已上架</span>` : html`<span class="row g2">${icon("plus")}上架</span>`);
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

  let lastPg = "";                                               // 上下兩列的顏色不要一樣，才看得出是兩款
  const NEXT_PG = { lemon: "sky", sky: "pink", pink: "lemon", alt: "lemon" };
  function Card(item) {
    const own = pageOf(item), pg = own === lastPg ? NEXT_PG[own] || "sky" : own; lastPg = pg;
    const rec = { item, price: YenNum(0, { size: 52 }) }, room = stockOf(item), had = item.own ? "" : `你叫了 ${room.have} 件`;
    rec.card = html`<article class="sl-goods" data-id=${item.id}>
      <span class=${`sl-goods-pic pg-${pg} grain`}>${Shot(item, { ref: (x) => { rec.img = x; } })}</span>
      <div class="sl-goods-body">
        <div class="sl-goods-top">${ItemBadge(item)}<span class="sl-stock">${had ? html`${had}・` : null}<b class=${room.left === 0 ? "t-warn" : ""}>${roomText(room)}</b></span>${item.own ? html`<button class="btn btn-plain" type="button" aria-label=${`改「${item.name}」`} @click=${() => nav.push("ownitem", { id: item.id })}>改</button>` : null}</div>
        <h3 class="t-name clamp-2">${item.name}</h3>
        <button class="sl-ledger sl-how" type="button" @click=${() => how(rec)}>
          <span class="sl-from"><small>進貨價</small><b class="num" ref=${(x) => { rec.cost = x; }}></b></span><i class="sl-to" aria-hidden="true"></i>
          <span class="sl-sell"><small class="sr-only">售價</small>${rec.price}</span><span class="sr-only">，看售價怎麼算的</span>
        </button>
        <div class="sl-goods-act"><span class="grow" ref=${(x) => { rec.profit = x; }}></span>
          <button class="btn btn-ghost sl-list-btn" type="button" ref=${(x) => { rec.btn = x; }} @click=${() => toggle(rec)}></button></div>
      </div>
    </article>`;
    paintNumbers(rec); paintState(rec);
    recs.set(item.id, rec);
    return rec.card;
  }

  /* ---------- 第一區：ZOARÉ 批發商品 ---------- */

  function paintBulk() {
    if (!bulkHost) return;
    const todo = goods.filter((it) => !isListed(it.id)), n = todo.length;
    mount(bulkHost, html`<div class="sl-bulk"><b class="fat">${n || goods.length}</b><div class="col grow"><h2 class="t-h1">${n ? "款可以上架" : "款都上架了"}</h2><span class="t-caption">${n ? `叫過、付款確認的貨有 ${goods.length} 款` : "叫過的貨都上架了"}</span></div></div>
      ${n > 1 ? html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${(e) => { glint(e.currentTarget); bulk(todo); }}>全部上架（${n} 款）</button>` : null}`);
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
    ${Thumb(item)}<span class="col grow g1"><span class="t-name clamp-2">${item.name}</span><span class="t-caption">叫了 ${can.qty} 件・${can.why}</span></span><span class="row t-caption t-strong nowrap">看訂單${icon("chev-r", "ic-xs")}</span></button></li>`; };

  /** 還沒叫貨的：先給他看賣了能賺多少，按鈕帶他去叫貨 */
  function LockedCard(item) {
    const can = canList(item), r = costOf(item) ? quote(item, { platformId: view.platformId || undefined }) : null, go = can.code === "order";
    let img;
    return html`<article class="sl-locked">
      <button class="sl-locked-open" type="button" @click=${() => openItem(item, img)}>
        <span class="sl-locked-pic">${Shot(item, { shadow: false, ref: (x) => { img = x; } })}</span>
        <span class="sl-locked-name clamp-2">${item.name}</span>
        ${r ? html`<span class="sl-locked-sum num"><span>叫貨價 ${nt(r.cost)}</span><b>可以賣 ${nt(r.price)}</b></span>` : null}
        ${go && !listingOf(item.id) ? null : html`<span class="sl-lock">${listingOf(item.id) ? "上架過，叫貨後會自己恢復" : can.why}</span>`}
      </button>
      <button class="btn btn-ghost" type="button" aria-label=${`${go ? "去叫貨" : "看商品"}：${item.name}`} @click=${() => openItem(item, img)}>${go ? "去叫貨" : "看商品"}</button>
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
      mount(grid, few.length ? few.map(LockedCard) : html`<div class="empty sl-lib-empty"><p class="t-title">找不到商品</p><p class="t-caption">換個字，或換一個貨源、分類看看。</p><button class="btn btn-ghost" type="button" @click=${() => { Object.assign(view, { source: "all", cat: "", q: "", more: FEW }); search.value = ""; paintChips(); paint(); }}>看全部</button></div>`);
      mount(moreHost, xs.length > few.length ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => { view.more += FEW * 2; paint(); }}>再看 ${Math.min(FEW * 2, xs.length - few.length)} 款</button>` : null);
    };
    let search;
    const block = html`<section class="section pg-paper sl-lockedpage">
      <div class="section-head"><div class="col g1 grow"><h2 class="t-h1 row g3">${icon("lock")}還沒叫貨</h2><p class="t-caption t-2">先叫貨才能上架。下面是照你的公式，叫了可以賣多少。</p></div><span class="t-caption num nowrap" ref=${(x) => { noteEl = x; }}></span></div>
      <label class="search sl-find">${icon("search")}<input type="search" placeholder="找商品、角色" aria-label="找還沒叫貨的商品" enterkeyhint="search" value=${view.q} ref=${(x) => { search = x; }} @input=${(e) => { view.q = e.currentTarget.value; view.more = FEW; paint(); }}></label>
      <div class="chips hscroll" role="group" aria-label="貨源" ref=${(x) => { srcHost = x; }}></div>
      <div class="chips hscroll" role="group" aria-label="分類" ref=${(x) => { catHost = x; }}></div>
      <div class="sl-lockgrid" ref=${(x) => { grid = x; }}></div>
      <div ref=${(x) => { moreHost = x; }}></div>
    </section>`;
    paintChips(); paint();
    return block;
  }

  const ZoareZone = () => html`
    ${goods.length ? html`<section class="section pg-lemon grain sl-canlist"><div class="col g4" ref=${(x) => { bulkHost = x; }}></div>${PriceBar()}</section>
      <div class="pg-paper sl-rows">${[...goods].sort((a, b) => isListed(a.id) - isListed(b.id)).map(Card)}</div>` : waiting.length ? null : StartGuide()}
    ${waiting.length ? html`<section class="section pg-sky grain">
        <div class="sl-bulk"><b class="fat">${waiting.length}</b><div class="col grow"><h2 class="t-h1">款等付款確認</h2><span class="t-caption">對到帳就能上架</span></div></div>
        <ul class="list">${waiting.map(WaitRow)}</ul>
      </section>` : null}
    ${Locked()}`;

  /* ---------- 第二區：我自己的商品 ---------- */

  function OwnZone() {
    const mine = ownItems(), add = html`<button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.push("ownitem")}>${icon("plus")}加一個商品</button>`;
    if (!mine.length) return html`<section class="section pg-sky grain sl-ownempty">
      <p class="t-display sl-keep"><span>放上你</span><span>自己的商品</span></p>
      <p class="t-body">手作的、二手的、別的地方進的都可以。會跟批發商品一起出現在你的商城，不會算進要向 ZOARÉ 叫的貨。</p>${add}</section>`;
    return html`<section class="section pg-sky grain">
        <div class="sl-bulk"><b class="fat">${mine.length}</b><div class="col grow"><h2 class="t-h1">款自己的商品</h2><span class="t-caption">進貨價只有你自己看得到，客人看不到。</span></div></div>${add}
      </section>
      <div class="pg-paper sl-rows">${mine.map(Card)}</div>`;
  }

  /* ---------- 畫面 ---------- */

  /** 大標下面那一條：這一區的規則，一眼就要看到 */
  const RULE = { zoare: ["有叫貨才能上架", ["叫貨", "付款確認", "上架"]], own: ["自己的貨，隨時能上架", ["填資料", "存好", "上架"]] };
  const paintRule = () => { const [say, steps] = RULE[view.zone] || RULE.zoare; mount(ruleHost, html`<b class="t-heading">${say}</b><ol>${steps.map((x, i) => html`<li>${No(i + 1)}${x}</li>`)}</ol>`); };
  const paintZone = () => { recs.clear(); bulkHost = null; lastPg = ""; paintRule(); mount(zoneHost, view.zone === "own" ? OwnZone() : ZoareZone()); paintBulk(); };
  const tabs = Seg([{ id: "zoare", name: "ZOARÉ 批發商品" }, { id: "own", name: "我自己的商品" }], view.zone, (id) => { view.zone = id; paintZone(); const top = zoneHost.offsetTop - tabs.offsetHeight - 48; if (el.scrollEl.scrollTop > top) el.scrollEl.scrollTo({ top: Math.max(0, top) }); }, "看哪一區", "sl-zones sticky-bar");
  el = Screen({
    title: "商品庫", back: true, className: "sl sl-lib",
    mast: html`<div class="sl-rule pg-ink" ref=${(x) => { ruleHost = x; }}></div>`,
    right: html`<button class="sl-count" type="button" ref=${(x) => { countEl = x; }} @click=${() => nav.tab("mall")}>在賣<b class="num" ref=${(x) => { countNum = x; }}></b>款</button>`,
    body: html`${tabs}<div class="sl-zone" ref=${(x) => { zoneHost = x; }}></div>`,
  });
  paintZone(); paintCount(false);
  return el;
}
