// 客人版 — 逛逛（翻型錄）
// 由上到下：搜尋（往下滑會黏在最上面）→ 批發｜代購｜女裝 → 目錄頁：找到幾款（大數字）、分類的索引標籤、篩選、這條線的規則一句話
//          → 一頁一頁的商品：六個一頁，每頁一塊顏色，第一個滿版放大，其他一大一小錯開排，角落有頁碼
// 條件會記住（切到別頁再回來還在）；從首頁、商品頁帶條件進來時，會先清掉舊的再套上新的。
// 商品可能有兩萬款：每一頁先佔好位子（高度固定），滑到附近才把商品排進去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { reduced, bump } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { Shot, Pic, hasCut, pageOf } from "../core/shot.js";
import { No } from "../core/print.js";
import { session, setLine } from "../data/session.js";
import { listItems, catsOf, seriesOf, getPool, catalogReady, lineMissing } from "../data/catalog.js";
import { ORIGIN, TIERS, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { BANDS, bandOf, sizeShort } from "../data/size.js";
import { LINES, lineOf, lineTwo, tierNow, TierTag, Badge, PriceText, ProductCard, LineSwitch, openItem, titleParts } from "./parts.js";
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
const blank = () => ({ cat: "", stock: "", origin: "", band: "", size: "", pool: "", sort: "hot" });
const WEAR = ["XS", "S", "M", "L", "XL", "XXL", "F"];                    // 衣服的尺寸照這個順序排；F＝單一尺寸
const wearName = (s) => (s === "F" ? "單一尺寸" : s);
const memo = { q: "", jp: blank(), daigou: blank(), women: blank() };

/** 從別頁帶條件進來：{ cat, q, clr, sort, pool 只看這個湊單組 }。有帶就先清掉舊條件；只用一次 */
function takeParams(p) {
  if (!p) return false;
  const given = ["cat", "q", "clr", "sort", "pool"].some((k) => k in p);
  if (given) {
    const cat = p.clr ? "clr" : p.cat || "";
    const home = p.pool ? "jp" : catsOf().find((c) => c.id === cat)?.line;
    if (home && home !== session.get().line) setLine(home);
    memo.q = String(p.q || "").trim();
    // 帶關鍵字來、但現在這條線找不到：換到找得到的那條線
    if (memo.q && !listItems({ line: session.get().line, q: memo.q }).length) {
      const other = LINES.find((l) => listItems({ line: l.id, q: memo.q }).length);
      if (other) setLine(other.id);
    }
    memo[session.get().line] = { ...blank(), cat, pool: p.pool || "", sort: SORTS.some((s) => s.id === p.sort) ? p.sort : "hot" };
  }
  const focus = !!p.focus;
  for (const k of ["cat", "q", "clr", "sort", "pool", "focus"]) delete p[k];
  return focus;
}

/* ================================================================== 一頁六個 */

const PER = 6;
const TURN = ["lemon", "sky", "pink", "alt"];       // 照片沒有去背、看不出適合哪一色時，照這個順序輪

/** 這一頁用什麼顏色：看裡面的商品大多適合哪一色；不跟上一頁重複，每四頁休息一頁白的 */
function colorOf(items, i, prev) {
  if (i % 4 === 2 && prev !== "paper") return "paper";
  const votes = new Map();
  items.forEach((it, j) => { if (hasCut(it)) votes.set(pageOf(it), (votes.get(pageOf(it)) || 0) + (j ? 1 : 1.5)); });      // 放最大的那個多算一點
  const best = [...votes].filter(([pg]) => pg !== prev).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : TURN.filter((pg) => pg !== prev)[i % 3];
}

/** 大字的品名只在詞和詞中間換行（「蝴蝶結」不會被拆成兩行）；太舊的手機沒有斷詞，就照一般的換行 */
const cutter = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("zh-Hant", { granularity: "word" }) : null;
const Words = (text) => (cutter ? [...cutter.segment(text)].map((x, i) => [i ? html`<wbr>` : null, x.segment]) : text);

/** 徽章＋一次買幾個（跟商品卡寫的一樣） */
const Meta = (it) => html`<span class="pcard-meta">${Badge(it)}<span class="clamp-1">${lineTwo(it)}</span></span>`;

/** 滿版的一個：商品佔一邊，另一邊是品名，下面是最大的價格。wide＝這一頁最後單獨剩下的那個，矮一點 */
function Hero(item, { tier, no, right = false, wide = false, eager = false }) {
  const { t, rest } = titleParts(item);
  let img;
  return html`<button class=${`pcard bw-hero ${right ? "is-r" : ""} ${wide ? "is-wide" : ""} ${hasCut(item) ? "" : "is-print"}`} type="button" data-id=${item.id} @click=${() => openItem(item, img)}>
    <span class="bw-hero-shot">${Shot(item, { eager, ref: (x) => { img = x; } })}</span>
    <span class="bw-hero-t">
      <span class="row g2">${No(no)}${item.series ? html`<b class="t-name clamp-1">${item.series}</b>` : null}</span>
      <b class=${`bw-hero-n ${cutter ? "is-cut" : ""} ${[...t].length <= 9 ? "is-short" : ""}`}>${Words(t)}</b>
      ${rest.length && !wide ? html`<span class="t-name clamp-2">${rest.join("・")}</span>` : null}
      ${sizeShort(item) ? html`<span class="sz-mark is-line">${sizeShort(item)}</span>` : null}
    </span>
    <span class="bw-hero-p">${PriceText(item, { tier, size: wide ? 64 : 112 })}${Meta(item)}</span>
  </button>`;
}

/** 型錄的一頁：先給一張佔好位子的空白頁，fill() 才把商品排進去 */
function Leaf(items, { pg, i, total, from, tier, book }) {
  const el = document.createElement("section"), n = items.length;
  el.className = `section hm-page bw-page pg-${pg} grain${items[0].line === "women" ? " is-women" : ""}`;
  el.style.setProperty("--rows", String((n - 1) >> 1));
  el.style.setProperty("--tail", String((n - 1) % 2));
  let made = false;
  el.fill = () => { if (!made) { made = true; el.append(...Sheet(items, { i, total, from, tier, book })); } };
  return el;
}
/** 一頁裡面的東西：滿版的一個、一大一小的幾排、頁碼 */
function Sheet(items, { i, total, from, tier, book }) {
  const [first, ...more] = items, last = more.length % 2 ? more.pop() : null, pairs = [];
  for (let k = 0; k < more.length; k += 2) {
    const left = (i + k / 2) % 2 === 1;                                  // 大的那個跟上一排錯開
    pairs.push(html`<div class=${`hm-pair ${left ? "" : "is-r"}`}>${more.slice(k, k + 2).map((it, j) => { const c = ProductCard(it, { tier, no: from + 1 + k + j }); c.classList.toggle("is-big", (j === 0) === left); return c; })}</div>`);
  }
  return [Hero(first, { tier, no: from, right: i % 2 === 1, eager: i === 0 }), ...pairs,
    ...(last ? [Hero(last, { tier, no: from + items.length - 1, right: i % 2 === 0, wide: true })] : []),
    html`<span class="hm-folio" aria-hidden="true">${book}<b class="fat">${i + 1}</b>／${total}</span>`];
}

export default function Browse({ params }) {
  if (!catalogReady()) return Screen({ root: true, navbar: false, className: "sb sb-browse", body: EmptyCatalog() });

  const wantFocus = takeParams(params);
  const tier = tierNow();
  const line = () => session.get().line;
  const f = () => memo[line()];
  let el, input, clearBtn, bar, top, catHost, filterHost, noteHost, headHost, book, emptyHost, timer = 0;

  const found = (over = {}) => {
    const c = { ...f(), q: memo.q, ...over };
    return listItems({ line: over.line || line(), cat: c.cat || undefined, stock: c.stock || undefined, origin: c.origin || undefined, band: c.band || undefined, size: c.size || undefined, pool: c.pool || undefined, q: c.q || undefined, sort: c.sort, fold: true });
  };
  const hasFilter = () => !!(f().cat || f().stock || f().origin || f().band || f().size || f().pool);
  const poolName = () => getPool(f().pool)?.label.replace(/^少量・/, "") || "";

  /* ---- 分類：型錄邊上的索引標籤，選到的那一張是黑的、往上抽出來一點 ---- */
  function paintCats() {
    const all = listItems({ line: line(), fold: true }).length;
    const tab = (id, name, c) => html`<button class="chip bw-cat ${f().cat === id ? "is-on" : ""}" type="button" data-cat=${id} aria-pressed=${String(f().cat === id)} @click=${() => pickCat(id)}>
      ${c ? Pic({ id: c.img.replace(/^.*\/|\.\w+$/g, ""), img: c.img }, "bw-cat-img") : html`<b class="fat bw-cat-img bw-cat-all" style=${`--n:${all > 9999 ? 20 : all > 999 ? 25 : 30}px`} aria-hidden="true">${all}</b>`}<span>${name}</span>
    </button>`;
    catHost.replaceChildren(tab("", "全部", null), ...catsOf(line()).map((c) => tab(c.id, c.name, c)));
    top.className = top.className.replace(/pg-\w+/, `pg-${lineOf(line()).pg}`);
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
    const women = line() === "women", sized = women ? all.some((it) => it.sizes?.length) : all.some((it) => bandOf(it));
    if (women) f().band = ""; else f().size = "";
    const pick = women ? f().size : f().band;
    filterHost.replaceChildren(
      f().pool ? html`<button class="chip is-on bw-pool" type="button" aria-label=${`不要只看${poolName()}`} @click=${() => { f().pool = ""; paintFilters(); apply(true); }}><span class="clamp-1">${poolName()}</span>${icon("x", "ic-sm")}</button>` : "",
      html`<button class="chip is-soft" type="button" aria-haspopup="dialog" @click=${openSort}>${icon("sort")}${SORTS.find((s) => s.id === f().sort).name}${icon("chev-d")}</button>`,
      sized ? html`<button class="chip bw-size ${pick ? "is-on" : "is-soft"}" type="button" aria-haspopup="dialog" @click=${openSize}>${pick ? (women ? `尺寸 ${wearName(pick)}` : BANDS.find(([id]) => id === pick)[1]) : women ? "尺寸" : "大小"}${icon("chev-d")}</button>` : "",
      ...(line() !== "daigou" && stocks.length > 1 ? stocks.map(([id, name]) => toggle("stock", id, name)) : []),
      ...(origins.length > 1 ? origins.map((o) => toggle("origin", o, `${ORIGIN[o]}出貨`)) : []),
    );
  }
  const sortsHere = () => SORTS.filter((s) => s.id !== "closing" || listItems({ line: line() }).some((it) => it.deadline || it.dg?.closeAt));
  function openSort() {
    const sheet = openSheet({
      title: "要怎麼排",
      body: html`<div class="choices bw-sorts" role="group" aria-label="排序方式">
        ${sortsHere().map((s) => html`<button class="choice ${f().sort === s.id ? "is-on" : ""}" type="button" aria-pressed=${String(f().sort === s.id)} @click=${() => { f().sort = s.id; sheet.close(); paintFilters(); apply(true); }}>
          <span class="t-title">${s.name}</span><span class="t-caption">${s.note}</span>
        </button>`)}
      </div>`,
    });
  }

  /** 挑大小（衣服挑尺寸）：每一個選項寫現在有幾款；廠商沒給尺寸的有幾款也老實寫 */
  function openSize() {
    const women = line() === "women", key = women ? "size" : "band";
    const pool = found({ band: "", size: "" });
    const opts = women
      ? WEAR.filter((s) => listItems({ line: "women" }).some((it) => it.sizes?.includes(s))).map((s) => [s, wearName(s), pool.filter((it) => it.sizes?.includes(s)).length])
      : BANDS.map(([id, name]) => [id, name, pool.filter((it) => bandOf(it) === id).length]);
    const none = women ? 0 : pool.filter((it) => !bandOf(it)).length;
    const choose = (id) => { f()[key] = id; sheet.close(); paintFilters(); apply(true); };
    const Opt = (id, name, n, note) => html`<button class="choice ${f()[key] === id ? "is-on" : ""}" type="button" aria-pressed=${String(f()[key] === id)} disabled=${!n && f()[key] !== id} @click=${() => choose(id)}>
      <span class="t-title">${name}</span><span class="t-caption">${note || `${n} 款`}</span>
    </button>`;
    const sheet = openSheet({
      title: women ? "要哪個尺寸" : "東西多大",
      body: html`<div class="col g4">
        <div class="choices choices-2 bw-sizes" role="group" aria-label=${women ? "尺寸" : "大小"}>
          ${Opt("", women ? "全部尺寸" : "全部大小", pool.length)}
          ${opts.map(([id, name, n]) => Opt(id, name, n, women || id !== "s" ? "" : `${n} 款・吊飾、徽章這種`))}
        </div>
        <p class="t-caption">${women ? "選了尺寸，只會看到有那個尺寸的款式。" : `照最長的那一邊分。${none ? `另外有 ${none} 款廠商還沒給尺寸，選了大小就看不到它們。` : ""}`}</p>
      </div>`,
    });
  }

  /* ---- 這條線的規則，一句話 ---- */
  function paintNote() {
    const go = (to, lead, text) => html`<button class="bw-note" type="button" @click=${() => nav.push(to)}>${lead}<span class="grow">${text}</span>${icon("chev-r", "ic-sm")}</button>`;
    noteHost.replaceChildren(
      f().cat === "clr" ? html`<p class="bw-note"><span><b>專區混搭滿 ${CLR_MIN} 件</b>就能下單，不用會員、不用湊單。限量，賣完就沒有了。</span></p>`
        : line() === "women" ? html`<p class="bw-note"><span><b>每款 ${WOMEN_MIN} 件起</b>，可以混色、混尺寸。付款後約 1–2 週到台灣。</span></p>`
          : line() === "daigou" ? go("help", null, html`<b>代購分兩次付</b>：現在付商品款或代購費，到貨秤重後再補運費。`)
            : go("member", TierTag(tier), TIERS[tier].rule));
  }

  /* ---- 結果 ---- */
  let shownCount = -1, shown = [], shownLine = "", pages = [];
  function apply(animate) {
    const list = found();
    const cat = catsOf(line()).find((c) => c.id === f().cat);
    const title = memo.q ? `「${memo.q}」` : cat ? cat.name : f().pool ? poolName() : `全部${lineOf(line()).name}`;
    let countEl;
    headHost.replaceChildren(html`
      <div class="col grow"><h2 class="bw-t clamp-2" style=${`--t:${Math.max(27, Math.min(44, Math.floor((Math.min(480, document.getElementById("device").clientWidth) - 176) / [...title].length)))}px`}>${title}</h2>
        ${memo.q && cat ? html`<span class="t-name">在「${cat.name}」裡找</span>` : null}
        ${hasFilter() || memo.q ? html`<button class="btn btn-plain bw-reset" type="button" @click=${clearAll}>清除條件</button>` : null}</div>
      <p class="bw-n" aria-live="polite"><span class="sr-only">找到 </span><b class="fat" style=${`--n:${[104, 104, 104, 104, 82, 64][String(list.length).length] || 52}px`} ref=${(x) => { countEl = x; }}>${list.length}</b> 款</p>`);
    if (animate && shownCount !== list.length) bump(countEl);
    shownCount = list.length;
    paintNote();

    if (list.length && shownLine === line() && list.length === shown.length && list.every((it, i) => it.id === shown[i].id)) return;      // 結果一樣就不重排（打字打到一半）
    shown = list; shownLine = line();
    const total = Math.ceil(list.length / PER), leaves = [];
    let pg = lineOf(line()).pg;
    for (let i = 0; i < total; i++) {
      const items = list.slice(i * PER, (i + 1) * PER);
      pg = colorOf(items, i, pg);
      leaves.push(Leaf(items, { pg, i, total, from: i * PER + 1, tier, book: lineOf(line()).name }));
    }
    pages = leaves;
    for (const x of leaves.slice(0, 2)) { x.fill(); if (animate) x.classList.add("is-new"); }
    book.replaceChildren(...leaves);
    emptyHost.replaceChildren(list.length ? "" : Empty());
    fillNear();
  }
  /** 把看得到的、快滑到的那幾頁排出來 */
  function fillNear() {
    if (!el?.isConnected) return;
    const h = el.scrollEl.clientHeight || 800, near = [];
    let lo = 0, hi = pages.length;                                         // 找第一個還沒滑過頭的頁
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pages[mid].getBoundingClientRect().bottom < -h) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < pages.length && pages[i].getBoundingClientRect().top < h * 3; i++) near.push(pages[i]);
    for (const p of near) p.fill();
  }

  /** 找不到：說為什麼，給出路（清條件、別條線有、常找的角色） */
  function Empty() {
    if (lineMissing(line())) return EmptyCatalog(line());
    const elsewhere = memo.q ? LINES.filter((l) => l.id !== line()).map((l) => ({ l, n: listItems({ line: l.id, q: memo.q, fold: true }).length })).filter((x) => x.n) : [];
    const loose = hasFilter() ? found({ cat: "", stock: "", origin: "", band: "", size: "", pool: "" }).length : 0;
    const ideas = seriesOf(line()).slice(0, 4);
    return html`<section class="section hm-page bw-none pg-lemon grain">
      <h2 class="t-display">${memo.q ? html`找不到<br>「${memo.q}」` : html`這個條件下<br>沒有商品`}</h2>
      <p class="t-body">${loose ? `拿掉篩選的話有 ${loose} 款。` : memo.q ? "換個說法試試，例如角色名字或「吊飾」「盲盒」。" : "換一個分類或拿掉篩選看看。"}</p>
      <div class="row g3 wrap">
        <button class="btn btn-primary" type="button" @click=${clearAll}>看全部商品</button>
        ${loose ? html`<button class="btn btn-ghost" type="button" @click=${() => { Object.assign(f(), blank(), { sort: f().sort }); paintCats(); paintFilters(); apply(true); }}>拿掉篩選（${loose} 款）</button>` : null}
        ${elsewhere.map(({ l, n }) => html`<button class="btn btn-ghost" type="button" @click=${() => switchLine(l.id)}>看${l.name}的 ${n} 款</button>`)}
      </div>
      ${memo.q && ideas.length ? html`<div class="col g3 bw-ideas"><b class="t-title">大家常找</b><div class="chips">${ideas.map((s) => html`<button class="chip" type="button" @click=${() => setQuery(s.name)}>${s.name}</button>`)}</div></div>` : null}
    </section>`;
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

  el = Screen({
    root: true,
    navbar: false,
    className: "sb sb-browse",
    body: html`
      <div class="sticky-bar bw-bar" ref=${(x) => { bar = x; }}>
        <div class="search">
          ${icon("search")}
          <input type="search" aria-label="搜尋商品" placeholder="搜尋商品、角色，例如 吉伊卡哇" autocomplete="off" enterkeyhint="search" value=${memo.q}
            ref=${(x) => { input = x; }} @input=${onType} @keydown=${(e) => { if (e.key === "Enter") input.blur(); }} />
          <button class="icon-btn is-plain bw-clear" type="button" aria-label="清除搜尋" hidden=${!memo.q} ref=${(x) => { clearBtn = x; }} @click=${() => { setQuery(""); input.focus(); }}>${icon("x")}</button>
        </div>
      </div>
      ${LineSwitch({ onChange: (_id, side) => { paintCats(); paintFilters(); apply(false); slide(side); } })}
      <section class="section bw-top pg-cover grain" ref=${(x) => { top = x; }}>
        <div class="bw-head" ref=${(x) => { headHost = x; }}></div>
        <div class="hscroll bw-cats" role="group" aria-label="分類" ref=${(x) => { catHost = x; }}></div>
        <div class="chips hscroll bw-filters" role="group" aria-label="快速篩選" ref=${(x) => { filterHost = x; }}></div>
        <div ref=${(x) => { noteHost = x; }}></div>
      </section>
      <div class="bw-book" ref=${(x) => { book = x; }}></div>
      <div ref=${(x) => { emptyHost = x; }}></div>`,
  });

  /** 換線：整本從旁邊推進來 */
  function slide(side) {
    if (reduced()) return;
    for (const x of [top, ...[...book.children].slice(0, 2)]) x.animate([{ transform: `translateX(${side * 100}%)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.22, 1, .36, 1)" });
  }

  paintCats(); paintFilters(); apply(false);

  let waiting = 0;
  el.scrollEl.addEventListener("scroll", () => {
    bar.classList.toggle("is-stuck", el.scrollEl.scrollTop > 4);
    waiting ||= requestAnimationFrame(() => { waiting = 0; fillNear(); });
  }, { passive: true });
  el.onShow = () => {
    fillNear();
    centerOn(catHost.querySelector(".is-on"), false);
    if (wantFocus && !el.classList.contains("no-fx")) input.focus({ preventScroll: true });
  };

  // 會員等級變了，價格要重畫
  let lastTier = tier;
  const off = session.subscribe((s) => { if (el.isConnected && s.user.tier !== lastTier) { lastTier = s.user.tier; nav.refresh(); } });
  addEventListener("resize", fillNear);
  el.onDestroy = () => { off(); clearTimeout(timer); cancelAnimationFrame(waiting); removeEventListener("resize", fillNear); };
  return el;
}
