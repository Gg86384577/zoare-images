// 客人版 — 逛逛
// 上面一張這一區顏色的紙：搜尋和篩選（玻璃的，往下滑收起來、往上滑一點就回來）→ IP批發｜女裝批發｜各國代購 → 現在在看什麼、幾款、怎麼排 → 分類（往下滑，名字黏在最上面）
// 下面一張白紙：加了哪些條件 → 這一區的規則一句話 → 整齊兩欄的商品，每一格一樣大才好比 → 最後小貓：找不到就許願
// 條件會記住（切到別頁再回來還在）；從首頁、商品頁帶條件進來時，會先清掉舊的再套上新的。條件怎麼算在 data/sift.js。
// 商品可能有兩萬款：十二個一組，先佔好位子，滑到附近才把商品排進去。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { num } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { reduced, bump } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { session, setLine } from "../data/session.js";
import { listItems, catsOf, seriesOf, getPool, catalogReady, lineMissing } from "../data/catalog.js";
import { TIERS, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { shelves, womenLooks } from "../data/front.js";
import { SORTS, sortsOf, blank, picked, sift, groupsOf, chosen } from "../data/sift.js";
import { LINES, lineOf, tierNow, TierTag } from "./parts.js";
import { Ware, Tile, gridOf } from "./cards.js";
import { FIND, wearZone, Zones, sideOf, shyTop } from "./topbar.js";
import { End, EmptyCatalog } from "./home.js";

/** 記住的條件：關鍵字全部共用；分類、篩選、排序每一區各記各的 */
const memo = { q: "" };
const memoOf = (line) => (memo[line] ||= blank(line));
const ALL = { jp: "全部商品", women: "全部女裝", daigou: "全部代購" };

/** 從別頁帶條件進來：{ cat, look 女裝哪一種款式, q, clr, sort, pool 只看這個湊單組 }。有帶就先清掉舊條件；只用一次 */
const GIVEN = ["cat", "look", "q", "clr", "sort", "pool"];
function takeParams(p) {
  if (!p) return false;
  if (GIVEN.some((k) => k in p)) {
    const cat = p.clr ? "clr" : p.cat || "";
    const home = p.pool ? "jp" : catsOf().find((c) => c.id === cat)?.line;
    if (home && home !== session.get().line) setLine(home);
    memo.q = String(p.q || "").trim();
    // 帶關鍵字來、但現在這一區找不到：換到找得到的那一區
    if (memo.q && !listItems({ line: session.get().line, q: memo.q }).length) {
      const other = LINES.find((l) => listItems({ line: l.id, q: memo.q }).length);
      if (other) setLine(other.id);
    }
    const line = session.get().line;
    memo[line] = { ...blank(line), cat, look: line === "women" ? p.look || "" : "", pool: p.pool || "" };
    if (sortsOf(line).some((s) => s.id === p.sort)) memo[line].sort = p.sort;
  }
  const focus = !!p.focus;
  for (const k of [...GIVEN, "focus"]) delete p[k];
  return focus;
}

/* ================================================================== 十二個一組 */

const PER = 12;
/** 一組：先給一塊佔好位子的空白，fill() 才把商品排進去 */
function Leaf(items, i, tier) {
  const el = document.createElement("section");
  el.className = `bw-leaf ${gridOf(items[0].line)}`;
  el.style.setProperty("--rows", String((items.length + 1) >> 1));
  let made = false;
  el.fill = () => { if (!made) { made = true; el.append(...items.map((it, k) => Ware(it, { tier, eager: !i && k < 4 }))); } };
  return el;
}

export default function Browse({ params }) {
  if (!catalogReady()) return Screen({ root: true, navbar: false, className: "sb", body: EmptyCatalog() });

  const wantFocus = takeParams(params), tier = tierNow();
  const line = () => session.get().line, f = () => memoOf(line());
  const found = (c = f(), q = memo.q) => sift(line(), c, q, { tier });
  const poolName = () => getPool(f().pool)?.label.replace(/^少量・/, "") || "";
  /** 改一個條件，畫面跟著換 */
  const set = (over) => { Object.assign(f(), over); paintCats(false); apply(true); toTop(); };
  let input, clearBtn, siftBtn, head, cats, row, mark, sheet, extra, note, book, none, fin, timer = 0;

  /* ---------------------------------------------------------------- 分類：批發有圖，女裝、代購只有字 */

  let shelf = [];
  function paintCats(fresh = true) {
    const women = line() === "women", now = women ? f().look : f().cat;
    if (fresh) {
      shelf = women ? womenLooks().map((t) => ({ id: t.q, name: t.name })) : [{ id: "", name: "全部" }, ...shelves(line())];
      const pics = shelf.filter((c) => c.item).length >= 6, few = pics && shelf.length > 14 ? shelf.slice(0, 13) : shelf;
      const one = (c) => html`<button class="bw-cat" type="button" data-cat=${c.id} @click=${() => pickCat(c.id)}>${pics ? (c.item ? Tile(c.item, { cls: "bw-pic" }) : html`<span class="bw-pic bw-all">${icon("grid")}</span>`) : null}<b>${c.name}</b></button>`;
      cats.classList.toggle("has-pic", pics);
      row.replaceChildren(...few.map(one), few.length < shelf.length ? html`<button class="bw-cat" type="button" aria-haspopup="dialog" @click=${openShelf}><span class="bw-pic bw-all"><i>＋${shelf.length - few.length}</i></span><b>全部分類</b></button>` : "");
    }
    // 選到的那一類不在這一排（從「全部分類」挑的）：排到「全部」後面
    let on = [...row.children].find((b) => b.dataset.cat === now);
    if (!on && now) { const c = shelf.find((x) => x.id === now); if (c) { on = row.children[1].cloneNode(true); on.dataset.cat = c.id; on.addEventListener("click", () => pickCat(c.id)); on.querySelector("b").textContent = c.name; on.querySelector(".bw-pic")?.replaceWith(c.item ? Tile(c.item, { cls: "bw-pic" }) : html`<span class="bw-pic"></span>`); row.children[0].after(on); } }
    for (const b of row.children) if (b.dataset.cat != null) b.setAttribute("aria-pressed", String(b === on));
    center(on, !fresh);
  }
  const pickCat = (id) => set(line() === "women" ? { look: f().look === id ? "" : id } : { cat: f().cat === id ? "" : id });
  /** 把選到的那一個捲到中間（只動橫向那一排） */
  function center(b, smooth) {
    if (b && row.clientWidth) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: smooth && !reduced() ? "smooth" : "auto" });
  }
  /** 全部的分類，一次看完：圖、名字、幾款 */
  function openShelf() {
    const s = openSheet({ title: "全部分類", className: "bw-dir", body: html`<div class="bw-shelf">${shelf.map((c) => html`<button type="button" aria-pressed=${String(f().cat === c.id)} @click=${() => { s.close(); set({ cat: c.id }); }}>
      ${c.item ? Tile(c.item) : html`<span class="hm-tile bw-all">${icon("grid")}</span>`}<b class="clamp-2">${c.name}</b>${c.n ? html`<small>${num(c.n)} 款</small>` : null}</button>`)}</div>` });
  }

  /* ---------------------------------------------------------------- 怎麼排、篩選 */

  function openSort() {
    const s = openSheet({
      title: "要怎麼排",
      body: html`<div class="choices bw-sorts" role="group" aria-label="排序方式">${sortsOf(line()).map((x) => html`<button class="choice ${f().sort === x.id ? "is-on" : ""}" type="button" aria-pressed=${String(f().sort === x.id)} @click=${() => { s.close(); set({ sort: x.id }); }}>
        <span class="t-title">${x.name}</span><span class="t-caption">${x.note}</span></button>`)}</div>`,
    });
  }

  /** 篩選：全部的條件放在一起，選了馬上算出還有幾款；再按一次就拿掉。後面的商品跟著換，關掉就看得到 */
  function openSift() {
    const btns = new Map(), notes = new Map();
    let go, wipe;
    const all = groupsOf(line(), f(), memo.q, { tier }), tap = (key, id) => { f()[key] = f()[key] === id ? "" : id; mark1(); setTimeout(redo); };
    const mark1 = () => { for (const [k, b] of btns) { const on = f()[k[0]] === k[1]; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); } };
    const body = html`<div class="bw-sift">${all.map((g) => html`<section><h3>${g.title}</h3><div class="chips" role="group" aria-label=${g.title}>${g.opts.map((o) => {
      const b = html`<button class="chip" type="button" @click=${() => tap(g.key, o.id)}>${o.dot ? html`<u style=${`background:${o.dot}`}></u>` : null}${o.name}<small></small></button>`;
      btns.set([g.key, o.id], b);
      return b;
    })}</div>${g.note ? html`<p ref=${(x) => notes.set(g.key, x)}></p>` : null}</section>`)}</div>`;
    const redo = (first) => {
      const now = first === true ? all : groupsOf(line(), f(), memo.q, { tier });
      for (const [k, b] of btns) { const n = now.find((g) => g.key === k[0])?.opts.find((o) => o.id === k[1])?.n || 0; b.lastElementChild.textContent = num(n); b.disabled = !n && f()[k[0]] !== k[1]; }
      for (const g of now) if (notes.has(g.key)) notes.get(g.key).textContent = g.note;
      if (first !== true) { apply(false); toTop(); }
      const n = shown.length;
      go.textContent = n ? `看 ${num(n)} 款` : "沒有這樣的商品"; wipe.disabled = !picked(f());
    };
    const s = openSheet({ title: "篩選", body, foot: html`<button class="btn btn-ghost bw-wipe" type="button" ref=${(x) => { wipe = x; }} @click=${() => { drop(); mark1(); redo(); }}>全部拿掉</button><button class="btn btn-primary" type="button" ref=${(x) => { go = x; }} @click=${() => s.close()}></button>` });
    mark1(); redo(true);
  }
  /** 條件全部拿掉（怎麼排留著） */
  const drop = () => { memo[line()] = { ...blank(line()), sort: f().sort }; paintCats(false); };

  /* ---------------------------------------------------------------- 標題、條件、規則 */

  let count = -1;
  function paintHead(n, animate) {
    const c = line() === "women" ? f().look && { name: f().look } : shelf.find((x) => x.id && x.id === f().cat), sorts = sortsOf(line());
    let el;
    head.replaceChildren(html`<div><h1 class="clamp-2">${memo.q ? `「${memo.q}」` : c ? c.name : f().pool ? poolName() : ALL[line()]}</h1>
      <p aria-live="polite"><span class="sr-only">找到 </span><b ref=${(x) => { el = x; }}>${num(n)}</b> 款${memo.q && c ? `・在「${c.name}」裡找` : ""}</p></div>
      ${sorts.length > 1 ? html`<button class="bw-sort" type="button" aria-haspopup="dialog" aria-label=${`怎麼排：${SORTS.find((s) => s.id === f().sort)?.name}`} @click=${openSort}><span>${SORTS.find((s) => s.id === f().sort)?.name}</span>${icon("chev-d")}</button>` : null}`);
    if (animate && count !== n) bump(el);
    count = n;
  }
  function paintExtra() {
    const list = chosen(line(), f()), n = list.length;
    siftBtn.setAttribute("aria-label", n ? `篩選，已經選了 ${n} 個` : "篩選");
    siftBtn.classList.toggle("is-on", !!n);
    siftBtn.lastElementChild.textContent = n ? `篩選 ${n}` : "篩選";
    extra.hidden = !n;
    extra.replaceChildren(...list.map((x) => html`<button type="button" aria-label=${`不要只看「${x.name}」`} @click=${() => set({ [x.key]: "" })}><span class="clamp-1">${x.name}</span>${icon("x")}</button>`), n > 1 ? html`<button class="is-all" type="button" @click=${() => { drop(); apply(true); toTop(); }}>全部拿掉</button>` : "");
  }
  /** 這一區的規則，一句話 */
  function paintNote() {
    const go = (to, body) => html`<button type="button" @click=${() => nav.push(to)}>${body}${icon("chev-r", "ic-sm")}</button>`, at = line();
    note.replaceChildren(f().cat === "clr" ? html`<p><span><b>專區混搭滿 ${CLR_MIN} 件</b>就能下單，不用會員、不用湊單。限量，賣完就沒有了。</span></p>`
      : at === "women" ? html`<p><span><b>每款 ${WOMEN_MIN} 件起</b>，可以混顏色、混尺寸。付款後約\u00a01\u2060–\u20602\u00a0週\u200b到台灣。</span></p>`
        : at === "daigou" ? go("help", html`<span><b>代購分兩次付</b>：現在付商品款或代購費，到貨秤重後再補運費。</span>`)
          : go("member", html`${TierTag(tier)}<span>${TIERS[tier].rule}</span>`));
  }

  /* ---------------------------------------------------------------- 商品 */

  let shown = [], from = "", leaves = [];
  function apply(animate) {
    const list = found();
    paintHead(list.length, animate); paintExtra(); paintNote();
    if (list.length && from === line() && list.length === shown.length && list.every((it, i) => it.id === shown[i].id)) return;      // 結果一樣就不重排（打字打到一半）
    shown = list; from = line();
    leaves = Array.from({ length: Math.ceil(list.length / PER) }, (_, i) => Leaf(list.slice(i * PER, (i + 1) * PER), i, tier));
    fitCol();
    for (const x of leaves.slice(0, 1)) { x.fill(); if (animate) x.classList.add("is-new"); }
    book.replaceChildren(...leaves, list.length > PER ? html`<p class="bw-end">到底了，共 ${num(list.length)} 款</p>` : "");
    none.replaceChildren(list.length ? "" : Empty());
    fillNear();
  }
  /** 一格多寬：還沒排的那幾組要先佔多高，照這個算 */
  const fitCol = () => { const w = document.getElementById("device")?.clientWidth || 390; book.style.setProperty("--col", `${Math.floor((w - (line() === "women" ? 38 : 52)) / 2)}px`); };
  /** 把看得到的、快滑到的那幾組排出來 */
  function fillNear() {
    if (!el.isConnected) return;
    const h = sc.clientHeight || 800, near = [];
    let lo = 0, hi = leaves.length;                                         // 找第一個還沒滑過頭的
    while (lo < hi) { const mid = (lo + hi) >> 1; if (leaves[mid].getBoundingClientRect().bottom < -h) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < leaves.length && leaves[i].getBoundingClientRect().top < h * 3; i++) near.push(leaves[i]);
    for (const p of near) p.fill();
  }

  /** 找不到：說為什麼，給出路（拿掉條件、別區有、大家常找的） */
  function Empty() {
    if (lineMissing(line())) return EmptyCatalog(line());
    const other = memo.q ? LINES.filter((l) => l.id !== line()).map((l) => ({ l, n: listItems({ line: l.id, q: memo.q, fold: true }).length })).filter((x) => x.n) : [];
    const loose = picked(f()) ? found({ ...blank(line()), sort: f().sort }).length : 0, ideas = memo.q && line() !== "daigou" ? seriesOf(line()).filter((s) => !/雜貨$/.test(s.name)).slice(0, 5) : [];
    return html`<section class="bw-none">
      <h2>${memo.q ? html`找不到<br>「${memo.q}」` : html`這個條件下<br>沒有商品`}</h2>
      <p>${loose ? `拿掉條件的話有 ${num(loose)} 款。` : memo.q ? (line() === "women" ? "換個說法試試，例如「大衣」「針織」。" : "換個說法試試，例如 IP 的名字，或「吊飾」「盲盒」。") : "換一個分類，或拿掉條件看看。"}</p>
      <div class="row g3 wrap">
        ${loose ? html`<button class="btn btn-primary" type="button" @click=${() => { drop(); apply(true); }}>拿掉條件（${num(loose)} 款）</button>` : html`<button class="btn btn-primary" type="button" @click=${() => { drop(); setQuery(""); }}>看全部商品</button>`}
        ${other.map(({ l, n }) => html`<button class="btn btn-ghost" type="button" @click=${() => pick(l.id)}>看${l.name}的 ${num(n)} 款</button>`)}
      </div>
      ${ideas.length ? html`<div class="bw-ideas"><h3>大家常找</h3><div class="chips">${ideas.map((s) => html`<button class="chip" type="button" @click=${() => setQuery(s.name)}>${s.name}</button>`)}</div></div>` : null}
    </section>`;
  }

  /* ---------------------------------------------------------------- 搜尋 */

  function setQuery(q) {
    memo.q = q; input.value = q; clearBtn.hidden = !q;
    apply(true); toTop();
  }
  function onType() {
    clearBtn.hidden = !input.value;
    clearTimeout(timer);
    timer = setTimeout(() => { memo.q = input.value.trim(); apply(true); toTop(); }, 150);
  }

  /* ---------------------------------------------------------------- 組起來 */

  const zones = Zones((id) => pick(id));
  const el = Screen({
    root: true, navbar: false, className: "sb sb-browse",
    body: html`
      <section class="bw-lid">${zones}<div class="bw-head" ref=${(x) => { head = x; }}></div></section>
      <i class="bw-mark" ref=${(x) => { mark = x; }}></i>
      <div class="bw-cats" ref=${(x) => { cats = x; }}><div class="bw-row" role="group" aria-label="分類" ref=${(x) => { row = x; }}></div></div>
      <div class="bw-sheet" ref=${(x) => { sheet = x; }}>
        <div class="bw-extra" role="group" aria-label="加了哪些條件" ref=${(x) => { extra = x; }}></div>
        <div class="bw-note" ref=${(x) => { note = x; }}></div>
        <div class="bw-book" ref=${(x) => { book = x; }}></div>
        <div ref=${(x) => { none = x; }}></div>
      </div>
      <div ref=${(x) => { fin = x; }}></div>`,
  }), sc = el.scrollEl;
  const top = html`<div class="hm-top vellum bw-find" role="search">${icon("search")}
    <input type="search" aria-label="搜尋商品" autocomplete="off" enterkeyhint="search" ref=${(x) => { input = x; }} @input=${onType} @focus=${() => top.classList.add("is-typing")} @blur=${() => top.classList.remove("is-typing")} @keydown=${(e) => { if (e.key === "Enter") input.blur(); }}>
    <button class="icon-btn is-plain bw-clear" type="button" aria-label="清除搜尋" ref=${(x) => { clearBtn = x; }} @click=${() => { setQuery(""); input.focus(); }}>${icon("x")}</button>
    <button class="bw-siftb" type="button" aria-haspopup="dialog" ref=${(x) => { siftBtn = x; }} @click=${openSift}>${icon("sliders")}<span>篩選</span></button></div>`;
  el.insertBefore(html`<div class="hm-scrim" aria-hidden="true"></div>`, sc);
  el.insertBefore(top, sc);
  input.value = memo.q; clearBtn.hidden = !memo.q;

  /** 分類那一排黏在上面的時候，最上面要讓多少（搜尋在的話要讓給它） */
  const lay = () => ({ at: mark.offsetTop, pics: cats.offsetHeight - 46, top: top.offsetTop - 6 + (el.classList.contains("is-hz") ? 0 : 56) });
  /** 換了條件：已經滑下去的，回到商品的第一排 */
  function toTop() {
    const { at, pics, top: t } = lay(), y = at + pics - t;
    if (el.isConnected && sc.scrollTop > y) sc.scrollTop = y;
  }

  /** 這一區的紙、字、小貓 */
  function paint() {
    const id = line();
    el.dataset.zone = id;
    wearZone(el, id, "browse");
    zones.mark(id);
    input.placeholder = FIND[id];
    fin.replaceChildren(End(id, () => (memo.q ? { q: memo.q } : {})));
    paintCats(); apply(false);
  }
  /** 換一區：字從旁邊推進來，紙換一種顏色 */
  function pick(id) {
    if (id === line()) return;
    const side = sideOf(id, line());
    setLine(id);
    sc.scrollTop = 0;
    paint();
    shy.show();
    sc.dispatchEvent(new Event("scroll"));      // 手機最上面那一條也跟著換
    if (!reduced()) [head, cats, sheet].forEach((x, i) => x.animate([{ transform: `translateX(${side * 44}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 360, delay: i * 30, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "backwards" }));
  }

  let waiting = 0;
  const shy = shyTop(el, sc, {
    keep: () => document.activeElement === input,
    onMove(y) {
      const { at, pics, top: t } = lay();
      el.classList.toggle("is-lo", y > 6 && y >= at + pics - t);
      waiting ||= requestAnimationFrame(() => { waiting = 0; fillNear(); });
    },
  });
  el.topTint = () => (el.classList.contains("is-lo") ? "#fdfbf8" : getComputedStyle(el).getPropertyValue("--k-paper").trim());      // core/homescreen.js：手機最上面那一條的顏色
  paint();

  el.onShow = () => {
    fillNear(); shy.show();
    center(row.querySelector('[aria-pressed="true"]'), false);
    if (wantFocus && !el.classList.contains("no-fx")) input.focus({ preventScroll: true });
  };

  // 會員等級變了，價格要重畫
  let last = tier;
  const off = session.subscribe((s) => { if (el.isConnected && s.user.tier !== last) { last = s.user.tier; nav.refresh(); } });
  const onSize = () => { fitCol(); fillNear(); };
  addEventListener("resize", onSize);
  el.onDestroy = () => { off(); clearTimeout(timer); cancelAnimationFrame(waiting); removeEventListener("resize", onSize); };
  return el;
}
