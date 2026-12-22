// 客人版 — 逛逛（找商品）
// 由上到下：搜尋框（往下滑會黏在最上面）→ 批發｜代購｜女裝 → 分類（有照片的小圓鈕）→ 快速篩選（排序、現貨／預購、出貨國）
//          → 這條線的規則一句話 → 找到幾款 → 兩欄商品（全部畫出來，圖片滑到才載入）
// 條件會記住（切到別頁再回來還在）；從首頁、商品頁帶條件進來時，會先清掉舊的再套上新的。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { flip, reduced, bump } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { session, setLine } from "../data/session.js";
import { listItems, catsOf, seriesOf, catalogReady } from "../data/catalog.js";
import { ORIGIN, TIERS, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { LINES, lineOf, tierNow, toneOf, TierTag, ProductCard, LineSwitch } from "./parts.js";
import { EmptyCatalog } from "./home.js";

const SORTS = [
  { id: "hot", name: "熱賣", note: "大家最近買最多的排前面" },
  { id: "new", name: "最新", note: "最新上架的排前面" },
  { id: "price-asc", name: "價格低到高", note: "便宜的排前面" },
  { id: "price-desc", name: "價格高到低", note: "貴的排前面" },
  { id: "closing", name: "快結單", note: "最快收單的排前面" },
];
const STOCKS = [["now", "現貨"], ["pre", "預購"]];

// 記住的條件：關鍵字全部共用；分類、篩選、排序每條線各記各的
const blank = () => ({ cat: "", stock: "", origin: "", sort: "hot" });
const memo = { q: "", jp: blank(), daigou: blank(), women: blank() };

/** 從別頁帶條件進來：{ cat, q, clr, sort }。有帶就先清掉舊條件；只用一次 */
function takeParams(p) {
  if (!p) return false;
  const given = ["cat", "q", "clr", "sort"].some((k) => k in p);
  if (given) {
    const cat = p.clr ? "clr" : p.cat || "";
    const home = catsOf().find((c) => c.id === cat)?.line;
    if (home && home !== session.get().line) setLine(home);
    memo.q = String(p.q || "").trim();
    // 帶關鍵字來、但現在這條線找不到：換到找得到的那條線
    if (memo.q && !listItems({ line: session.get().line, q: memo.q }).length) {
      const other = LINES.find((l) => listItems({ line: l.id, q: memo.q }).length);
      if (other) setLine(other.id);
    }
    memo[session.get().line] = { ...blank(), cat, sort: SORTS.some((s) => s.id === p.sort) ? p.sort : "hot" };
  }
  const focus = !!p.focus;
  for (const k of ["cat", "q", "clr", "sort", "focus"]) delete p[k];
  return focus;
}

export default function Browse({ params }) {
  if (!catalogReady()) return Screen({ root: true, navbar: false, className: "sb sb-browse", body: EmptyCatalog() });

  const wantFocus = takeParams(params);
  const tier = tierNow();
  const line = () => session.get().line;
  const f = () => memo[line()];
  const cards = new Map();                 // 商品 id → 畫面上那張卡（重排時沿用，不重畫）
  let input, clearBtn, bar, catHost, filterHost, noteHost, headHost, grid, emptyHost, timer = 0;

  const found = (over = {}) => {
    const c = { ...f(), q: memo.q, ...over };
    return listItems({ line: over.line || line(), cat: c.cat || undefined, stock: c.stock || undefined, origin: c.origin || undefined, q: c.q || undefined, sort: c.sort });
  };
  const hasFilter = () => !!(f().cat || f().stock || f().origin);

  /* ---- 分類：有照片的小圓鈕 ---- */
  function paintCats() {
    const chip = (id, name, c) => html`<button class="chip bw-cat ${f().cat === id ? "is-on" : ""}" type="button" data-cat=${id} aria-pressed=${String(f().cat === id)} @click=${() => pickCat(id)}>
      ${c ? html`<img class="bw-cat-img tone-${toneOf(c)}" src=${c.img} alt="" loading="lazy" />` : html`<span class="bw-cat-img bw-cat-all">${icon("grid")}</span>`}${name}
    </button>`;
    catHost.replaceChildren(chip("", "全部", null), ...catsOf(line()).map((c) => chip(c.id, c.name, c)));
    centerOn(catHost.querySelector(".is-on"), false);
  }
  function pickCat(id) {
    f().cat = f().cat === id ? "" : id;
    for (const b of catHost.children) { const on = b.dataset.cat === f().cat; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    centerOn(catHost.querySelector(".is-on"), true);
    apply(true);
  }
  /** 把選到的那顆捲到中間（只動橫向那一排） */
  function centerOn(chip, smooth) {
    if (!chip) return;
    const left = chip.offsetLeft - (catHost.clientWidth - chip.offsetWidth) / 2;
    catHost.scrollTo({ left, behavior: smooth && !reduced() ? "smooth" : "auto" });
  }

  /* ---- 快速篩選：排序（開面板）、現貨／預購、出貨國。這條線只有一種的就不放 ---- */
  function paintFilters() {
    const all = listItems({ line: line() });
    const stocks = STOCKS.filter(([id]) => all.some((it) => it.stock === id));
    const origins = Object.keys(ORIGIN).filter((o) => all.some((it) => it.origin === o));
    if (!sortsHere().some((s) => s.id === f().sort)) f().sort = "hot";
    const toggle = (key, id, name) => html`<button class="chip ${f()[key] === id ? "is-on" : ""}" type="button" aria-pressed=${String(f()[key] === id)} @click=${() => { f()[key] = f()[key] === id ? "" : id; paintFilters(); apply(true); }}>${name}</button>`;
    filterHost.replaceChildren(
      html`<button class="chip is-soft" type="button" aria-haspopup="dialog" @click=${openSort}>${icon("sort")}${SORTS.find((s) => s.id === f().sort).name}${icon("chev-d")}</button>`,
      ...(line() !== "daigou" && stocks.length > 1 ? stocks.map(([id, name]) => toggle("stock", id, name)) : []),
      ...(origins.length > 1 ? origins.map((o) => toggle("origin", o, `${ORIGIN[o]}出貨`)) : []),
    );
  }
  const sortsHere = () => SORTS.filter((s) => s.id !== "closing" || listItems({ line: line() }).some((it) => it.deadline));
  function openSort() {
    const sheet = openSheet({
      title: "要怎麼排",
      body: html`<div class="col g3" role="group" aria-label="排序方式">
        ${sortsHere().map((s) => html`<button class="choice ${f().sort === s.id ? "is-on" : ""}" type="button" aria-pressed=${String(f().sort === s.id)} @click=${() => { f().sort = s.id; sheet.close(); paintFilters(); apply(true); }}>
          <span class="t-body t-strong">${s.name}</span><span class="t-caption t-2">${s.note}</span>
        </button>`)}
      </div>`,
    });
  }

  /* ---- 這條線的規則，一句話 ---- */
  function paintNote() {
    let node = null;
    if (f().cat === "clr") node = html`<div class="notice notice-hot">${icon("bolt")}<span><b>跳樓大拍賣</b>：專區混搭滿 ${CLR_MIN} 件就能下單，不用會員、不用湊單。限量，賣完就沒有了。</span></div>`;
    else if (line() === "women") node = html`<div class="notice">${icon("hanger")}<span><b>每款 ${WOMEN_MIN} 件起</b>，可以混色、混尺寸。付款後約 1–2 週到台灣。</span></div>`;
    else if (line() === "daigou") node = html`<button class="notice bw-note press" type="button" @click=${() => nav.push("help")}>${icon("scale")}<span class="grow"><b>代購分兩次付</b>：現在付商品款或代購費，到貨秤重後再補運費。</span>${icon("chev-r")}</button>`;
    else node = html`<button class="notice bw-note press" type="button" @click=${() => nav.push("member")}>${TierTag(tier)}<span class="grow">${TIERS[tier].rule}</span>${icon("chev-r")}</button>`;
    noteHost.replaceChildren(node);
  }

  /* ---- 結果 ---- */
  let shownCount = -1;
  function apply(animate) {
    const list = found();
    const cat = catsOf(line()).find((c) => c.id === f().cat);
    const title = memo.q ? `「${memo.q}」` : cat ? cat.name : `全部${lineOf(line()).name}`;
    let countEl;
    headHost.replaceChildren(html`
      <div class="col g1 grow"><h2 class="t-heading clamp-1">${title}</h2>
        <span class="t-caption t-2" aria-live="polite">找到 <b class="num t-strong" ref=${(x) => { countEl = x; }}>${list.length}</b> 款${memo.q && cat ? `・在「${cat.name}」裡` : ""}</span></div>
      ${hasFilter() || memo.q ? html`<button class="btn btn-plain shrink0" type="button" @click=${clearAll}>${icon("undo")}清除條件</button>` : null}`);
    if (animate && shownCount !== list.length) bump(countEl);
    shownCount = list.length;

    const next = list.map((it, i) => {
      const old = cards.get(it.id);
      if (old?.isConnected) { old.classList.remove("fx-pop"); return old; }
      const card = ProductCard(it, { tier });
      if (animate) { card.classList.add("fx-pop"); card.style.setProperty("--i", Math.min(i, 8)); }
      cards.set(it.id, card);
      return card;
    });
    if (animate) flip([...grid.children], () => grid.replaceChildren(...next)); else grid.replaceChildren(...next);
    emptyHost.replaceChildren(list.length ? "" : Empty());
    paintNote();
  }

  /** 找不到：說為什麼，給出路（清條件、別條線有、常找的角色） */
  function Empty() {
    const elsewhere = memo.q ? LINES.filter((l) => l.id !== line()).map((l) => ({ l, n: listItems({ line: l.id, q: memo.q }).length })).filter((x) => x.n) : [];
    const loose = hasFilter() ? found({ cat: "", stock: "", origin: "" }).length : 0;
    const ideas = seriesOf(line()).slice(0, 4);
    return html`<div class="empty fx-rise">
      ${icon("search")}
      <p class="t-title">${memo.q ? `找不到「${memo.q}」` : "這個條件下沒有商品"}</p>
      <p class="t-caption">${loose ? `拿掉篩選的話有 ${loose} 款。` : memo.q ? "換個說法試試，例如角色名字或「吊飾」「盲盒」。" : "換一個分類或拿掉篩選看看。"}</p>
      <div class="row g3 wrap center">
        ${loose ? html`<button class="btn btn-soft" type="button" @click=${() => { Object.assign(f(), blank(), { sort: f().sort }); paintCats(); paintFilters(); apply(true); }}>拿掉篩選（${loose} 款）</button>` : null}
        ${elsewhere.map(({ l, n }) => html`<button class="btn btn-soft" type="button" @click=${() => switchLine(l.id)}>看${l.name}的 ${n} 款</button>`)}
        <button class="btn btn-ghost" type="button" @click=${clearAll}>看全部商品</button>
      </div>
      ${memo.q && ideas.length ? html`<div class="col g2 bw-ideas"><span class="t-micro">大家常找</span><div class="chips center">${ideas.map((s) => html`<button class="chip" type="button" @click=${() => setQuery(s.name)}>${s.name}</button>`)}</div></div>` : null}
    </div>`;
  }

  function clearAll() {
    memo[line()] = { ...blank(), sort: f().sort };
    setQuery("");
    paintCats(); paintFilters();
  }
  function setQuery(q) {
    memo.q = q;
    input.value = q;
    clearBtn.hidden = !q;
    apply(true);
  }
  function switchLine(id) {
    setLine(id);
    nav.refresh();
  }
  function onType() {
    clearBtn.hidden = !input.value;
    clearTimeout(timer);
    timer = setTimeout(() => { memo.q = input.value.trim(); apply(true); }, 150);
  }

  const el = Screen({
    root: true,
    navbar: false,
    className: "sb sb-browse",
    body: html`
      <div class="sticky-bar bw-bar" ref=${(x) => { bar = x; }}>
        <div class="search glass">
          ${icon("search")}
          <input type="search" aria-label="搜尋商品" placeholder="搜尋商品、角色，例如 吉伊卡哇" autocomplete="off" enterkeyhint="search" value=${memo.q}
            ref=${(x) => { input = x; }} @input=${onType} @keydown=${(e) => { if (e.key === "Enter") input.blur(); }} />
          <button class="icon-btn is-plain bw-clear" type="button" aria-label="清除搜尋" hidden=${!memo.q} ref=${(x) => { clearBtn = x; }} @click=${() => { setQuery(""); input.focus(); }}>${icon("x")}</button>
        </div>
      </div>
      <div class="section section-tight bw-top fx-rise">
        ${LineSwitch({ onChange: () => { cards.clear(); paintCats(); paintFilters(); apply(false); retrigger(); } })}
        <div class="chips hscroll bw-cats" role="group" aria-label="分類" ref=${(x) => { catHost = x; }}></div>
        <div class="chips hscroll bw-filters" role="group" aria-label="快速篩選" ref=${(x) => { filterHost = x; }}></div>
      </div>
      <div class="section section-tight bw-list fx-rise" style="--i:1">
        <div ref=${(x) => { noteHost = x; }}></div>
        <div class="row g3 bw-head" ref=${(x) => { headHost = x; }}></div>
        <div class="pgrid" ref=${(x) => { grid = x; }}></div>
        <div ref=${(x) => { emptyHost = x; }}></div>
      </div>`,
  });

  /** 換線時讓清單重新進場 */
  function retrigger() {
    const box = el.querySelector(".bw-list");
    box.classList.remove("fx-rise");
    void box.offsetWidth;
    box.classList.add("fx-rise");
  }

  paintCats(); paintFilters(); apply(false);

  el.scrollEl.addEventListener("scroll", () => bar.classList.toggle("is-stuck", el.scrollEl.scrollTop > 4), { passive: true });
  el.onShow = () => {
    centerOn(catHost.querySelector(".is-on"), false);
    if (wantFocus && !el.classList.contains("no-fx")) input.focus({ preventScroll: true });
  };

  // 會員等級變了，價格要重畫
  let lastTier = tier;
  const off = session.subscribe((s) => { if (el.isConnected && s.user.tier !== lastTier) { lastTier = s.user.tier; nav.refresh(); } });
  el.onDestroy = () => { off(); clearTimeout(timer); };
  return el;
}
