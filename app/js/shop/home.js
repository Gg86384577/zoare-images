// 客人版 — 首頁
// 一疊剪紙（老闆 12/26：首頁不要這麼普通；不要櫃子；要真的有質感）：
//   最上面一張是這一區的顏色：鏤空的大字，這週的商品直接放在紙上（home-cover.js）
//   中間一張白紙：湊單、角色、快結單、跳樓大拍賣（一張紅紙壓在上面）、熱賣、VIP、第一次來
//   最後露出底下那張有顏色的紙，小貓坐在上面：找不到想要的，許願
// 三區「IP批發｜女裝批發｜各國代購」跟 LINE 官方選單同名、同順序，換一區就換一張紙。沒有東西的那一段整段不出現。
// 要放哪些商品在 data/front.js 挑，三區的紙和字的顏色跟著客人選的顏色走（data/palette.js 的 sheetsOf）。
// 這個檔的最下面還放了「逛的這幾個畫面」共用的小零件（頁點、購物車鈕、複製 LINE ID…），商品頁、湊單頁、怎麼買都從這裡拿。

import { html, clamp } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdTw, sp } from "../core/format.js";
import { Screen, nav, LOGO } from "../core/app.js";
import { reduced, bump, flyTo } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { copyText as copy } from "../core/copy.js";
import { Yen } from "../core/print.js";
import { session, setLine, cartCount, dgLeft as dgLeftNow, isLive, shopInfo } from "../data/session.js";
import { listItems, closingSoon, catalogReady, loadCatalog, reloadCatalog, lineMissing } from "../data/catalog.js";
import { priceOf, badgeOf, vipSave, dgLimitText, shipFee, CLR_MIN, WOMEN_MIN } from "../data/rules.js";
import { ipFront, womenFront, daigouFront, poolsFront, orderSay, faceName, dgWhat, coverSpec, unitShort, myPools } from "../data/front.js";
import { sheetsOf } from "../data/palette.js";
import { colorOf } from "../data/prefs.js";
import { sells } from "../data/sells.js";
import { LINE_ID, LineLink, ZonePick } from "./lineapp.js";
import { zoneSay } from "../data/linezone.js";
import { LINES, tierNow, openItem, lineOf, Countdown, PoolBar } from "./parts.js";
import { Cut, Head, Ghost, Cost, Thing, Good, Pool, nameOf, tight } from "./home-parts.js";
import { Cover } from "./home-cover.js";
import { enliven } from "./home-move.js";
export { unitShort, myPools };

/** 上面那一排的搜尋，每一區找的東西不一樣（老闆 12/27：不要寫角色，寫 IP） */
const FIND = { jp: "找商品、IP", women: "找衣服、款式", daigou: "找商品、品牌" };

/** 這幾區看過了：回到首頁不再從頭演一次 */
const seen = new Set();

export default function Home() {
  const host = html`<div class="hm-body"></div>`;      // 跟著三區換的那一疊
  let patchers = [];           // 訂單、湊單進度、購物車有變時，要原地更新的小塊
  let boundary = 0;            // 下一個「開放／結單」的時間點，到了就重畫
  let turning = 0;             // 換一張紙的動畫還沒跑完
  let stop = () => {};         // 停掉往下滑的動態
  let lid = null;              // 現在這一區的封面
  let line = session.get().line;
  const sheets = sheetsOf(colorOf("shop"));

  const el = Screen({ root: true, navbar: false, className: "sb sb-home", body: host }), sc = el.scrollEl;
  const find = html`<span></span>`, top = html`<header class="hm-top vellum"><h1 class="hm-logo"><img src=${LOGO} alt="ZOARÉ"></h1><button class="hm-find" type="button" @click=${() => nav.tab("browse", { focus: true })}>${icon("search")}${find}</button></header>`;
  const zones = html`<div class="hm-zones" role="group" aria-label="選擇要逛哪一種">${LINES.map((l) => html`<button type="button" data-line=${l.id} @click=${() => pick(l.id)}>${l.name}</button>`)}</div>`;
  el.insertBefore(html`<div class="hm-scrim" aria-hidden="true"></div>`, sc);
  el.insertBefore(top, sc);
  el.insertBefore(zones, sc);

  /** 這一區的紙、挖空的字、小卡、字是什麼顏色 */
  const dress = (node, id) => { const s = sheets[id]; for (const [k, v] of [["paper", s.paper], ["ink", s.ink], ["tint", s.tint], ["text", s.text]]) node.style.setProperty(`--k-${k}`, v); };
  const paint = () => { find.textContent = FIND[line]; el.lens = sheets[line].paper; dress(el, line); if (el.isConnected) nav.tabEl("home")?.closest(".tabbar")?.style.setProperty("--lens", el.lens); for (const b of zones.children) b.setAttribute("aria-pressed", String(b.dataset.line === line)); };

  /** 排好某一區的那一疊 */
  function build(id) {
    patchers = [];
    clearTimeout(boundary);
    const ctx = { tier: tierNow(), onPatch: (fn) => patchers.push(fn) };
    const [cover, rest] = catalogReady() ? (id === "daigou" ? Daigou(ctx) : id === "women" ? Women(ctx) : Wholesale(ctx)) : [Cover({ line: id, goods: [], title: lineOf(id).name, onPatch: ctx.onPatch }), EmptyCatalog()];
    const book = html`<div class="hm-book" data-line=${id}>${cover}<div class="hm-page">${rest}</div>${End(id)}</div>`;
    dress(book, id);
    lid = cover;
    // 代購照時間分組、批發有快結單：到了下一個時間點就重畫一次
    const now = Date.now();
    const next = (id === "daigou" ? listItems({ line: id }).flatMap((it) => [it.dg?.openAt, it.dg?.closeAt]) : id === "jp" ? closingSoon(1).map((it) => it.deadline) : [])
      .filter((t) => t && t > now).sort((a, b) => a - b)[0];
    if (next) boundary = setTimeout(() => { if (el.isConnected && session.get().line === id) nav.refresh(); }, Math.min(next - now + 500, 2 ** 31 - 1));
    return book;
  }

  function pick(id) {
    if (id === session.get().line) return;
    const at = (x) => LINES.findIndex((l) => l.id === x), side = at(id) > at(line) ? 1 : -1;
    setLine(id);
    swap(id, side);
  }

  /** 換一區：新的那張紙從旁邊推進來，蓋在舊的上面，再把字剪開、商品放上去 */
  function swap(id, side) {
    el.classList.remove("no-fx");
    stop();
    clearTimeout(turning);
    while (host.children.length > 1) host.firstElementChild.remove();
    const was = sc.scrollTop, old = host.lastElementChild, next = build(id);
    line = id;
    paint();
    if (reduced() || !old) { host.replaceChildren(next); sc.scrollTop = 0; } else {
      Object.assign(old.style, { position: "absolute", left: 0, right: 0, top: `${-was}px` });
      Object.assign(host.style, { height: `${sc.clientHeight}px`, overflow: "hidden" });
      for (const x of [old, next]) x.style.setProperty("--side", String(side));
      old.classList.add("is-out");
      next.classList.add("is-in");
      host.append(next);
      sc.scrollTop = 0;
      turning = setTimeout(() => { old.remove(); next.classList.remove("is-in"); host.style.cssText = ""; }, 440);
    }
    fit();
    lid.enter(reduced() ? 0 : 120);
    if (!seen.has(id)) stop = enliven(next, sc);
    seen.add(id);
    scrolled();
    sc.dispatchEvent(new Event("scroll"));                 // 手機最上面那一條也換成這一區的顏色
  }

  /* 往下滑：三區先收起來，只留搜尋；往上滑就回來，後面墊一片玻璃 */
  let last = 0, deep = 0;
  function scrolled() {
    const y = sc.scrollTop, up = y < last - 2, down = y > last + 2;
    el.classList.toggle("is-sc", y > 30);
    el.classList.toggle("is-lo", y > deep);
    if (y < 30 || up) el.classList.remove("is-hz"); else if (down) el.classList.add("is-hz");
    last = y;
  }
  sc.addEventListener("scroll", scrolled, { passive: true });
  el.topTint = () => (el.classList.contains("is-lo") ? "#fffdfa" : sheets[line].paper);      // core/homescreen.js：手機最上面那一條的顏色

  /** 封面剛好放滿一個畫面：下面露出小圖那一排，不被分頁列蓋到 */
  function fit() {
    const bar = nav.tabEl("home")?.closest(".tabbar"), box = bar?.offsetParent;
    if (!sc.clientHeight || !lid) return;
    lid.fit(bar?.offsetHeight && box ? bar.offsetTop : sc.clientHeight - 72);
    deep = lid.offsetHeight - 70 - top.offsetTop;
  }
  const watch = typeof ResizeObserver === "function" ? new ResizeObserver(() => fit()) : null;

  host.replaceChildren(build(line));
  paint();
  let shown = false;
  el.onShow = () => {
    fit();
    scrolled();
    last = sc.scrollTop;
    el.classList.remove("is-hz");
    if (shown) return;
    shown = true;
    watch?.observe(sc);
    document.fonts?.ready.then(() => { if (el.isConnected) fit(); });      // 字型到了，名字佔幾行可能不一樣
    if (el.classList.contains("no-fx") || seen.has(line)) { seen.add(line); return; }
    seen.add(line);
    lid.enter(document.querySelector("#device .boot-box") ? 340 : 60);      // 剛打開：等紙套抽開再放商品
    stop = enliven(host.lastElementChild, sc);
  };

  // 會員等級變了就整頁重畫；訂單、湊單進度、購物車變了只更新那幾小塊
  let was = session.get();
  const off = session.subscribe((s) => {
    const prev = was;
    was = s;
    if (!el.isConnected) return;
    if (s.user.tier !== prev.user.tier || s.user.name !== prev.user.name) { nav.refresh(); return; }
    if (s.orders !== prev.orders || s.pools !== prev.pools || s.cart !== prev.cart) for (const fn of patchers) fn();
  });
  el.onDestroy = () => { off(); stop(); watch?.disconnect(); clearTimeout(boundary); clearTimeout(turning); };
  return el;
}

/** 店裡的公告（老闆在後台發的）：一行，點開看全部；沒有就不出現 */
function News() {
  const list = shopInfo().news;
  if (!list.length) return null;
  const open = () => openSheet({ title: "公告", body: html`<ul class="list">${list.map((n) => html`<li class="list-row"><span class="col g1 grow"><span class="t-caption t-2 num">${n.d}</span><span class="t-body is-lines">${n.t}</span></span></li>`)}</ul>` });
  return html`<button class="hm-line hm-news" type="button" @click=${open}><b>公告</b><span class="clamp-1 grow">${list[0].t.split("\n")[0]}</span>${icon("chev-r", "ic-sm")}</button>`;
}

/** 每一區的最後：底下那張有顏色的紙，小貓坐在上面（批發、女裝、代購都可以許願） */
const End = (line) => html`<section class="hm-fin"><img class="hm-kit" src=${`media/cats/wish-${{ jp: "ip", women: "women", daigou: "dg" }[line]}.webp`} alt="" loading="lazy" draggable="false">
  <div class="hm-fin-b"><h2>找不到<br>想要的？</h2><p>想要什麼、大概幾個，<br>找到了就通知你。</p>${Ghost("許願", () => nav.push("wish", { zone: line }), "hm-wish")}</div></section>`;

/* ================================================================== IP批發 */

function Wholesale({ tier, onPatch }) {
  const f = ipFront(), browse = (p) => () => nav.tab("browse", p), vip = tier === "vip", saves = f.hot.some((it) => vipSave(it) > 0) || f.goods.some((it) => vipSave(it) > 0);
  const cover = Cover({ line: "jp", goods: f.goods, tier, title: f.news.week ? "IP批發，這週新品" : "IP批發，最近的新品", news: [`新品 ${f.news.n} 款`, browse({ sort: "new" })], onPatch });
  const [first, ...others] = f.hot;
  return [cover, html`
    ${News()}
    ${Pools(onPatch)}

    ${f.faces.length ? html`${Head("找 IP", { more: `全部 ${f.total} 款`, go: browse({ cat: "" }) })}
    <section class="hm-who">${f.faces.map(({ name, item }) => html`<button type="button" @click=${browse({ q: name })}>${Thing(item)}<b>${name}</b></button>`)}</section>` : null}

    ${f.closing.length ? html`${Head("快結單", { sub: "時間到就收單，這一批就買不到了", more: "看全部", go: browse({ sort: "closing" }) })}
    <section class="hm-two is-ruled">${f.closing.map((it) => Good(it, { tier, top: Countdown(it.deadline, { prefix: "剩 " }) }))}</section>` : null}

    ${f.clear.length ? html`<section class="hm-sale">
      <h2 class="hm-sw"><img src="media/paper/sale.webp" alt="跳樓大拍賣" draggable="false"></h2>
      <div class="hm-row" style=${`--n:${f.clear.length}`}>${f.clear.map((it) => Clear(it, tier))}</div>
      <div class="hm-ft"><p>混搭滿 ${CLR_MIN} 件就能買<br>不用湊單、不用會員</p>${Ghost("進去挑", browse({ clr: true }))}</div>
    </section>` : null}

    ${first ? html`${Head("熱賣排行", { sub: "大家最近買最多", more: "看全部", go: browse({ sort: "hot" }) })}
    <ol class="hm-hot"><li>${Top(first, tier)}</li>${others.map((it, i) => html`<li>${Rank(it, i + 2, tier)}</li>`)}</ol>` : null}

    ${saves && (vip || sells()) ? html`<section class="hm-vip"><img src="media/paper/vip.webp" alt="VIP" draggable="false">
      <div><div><h2>${vip ? "你用的是 VIP 價" : "沒有門檻"}</h2><p>${vip ? html`每一個都有便宜，<br>不用湊件數。` : html`1 件也能下單，<br>每一個都再便宜。`}</p></div>${Ghost(vip ? "看我的會員" : "看會員方案", () => nav.push("member"))}</div></section>` : null}

    ${Head("第一次來？", { more: "看圖解", go: () => nav.push("help") })}
    <ol class="hm-steps">${[["選商品", "每款會寫一次\u200b要買幾個"], ["付款湊單", "先付款先排，\u200b湊滿就叫貨"], ["7-11 取貨", "廠商湊滿後\u200b約\u00a02\u2060–\u20603\u00a0週\u200b到台灣"]].map(([a, b], i) => html`<li>${Cut(`s${i + 1}`, `is-s${i + 1}`, `第 ${i + 1} 步`)}<h3>${a}</h3><p>${b}</p></li>`)}</ol>`];
}

/** 湊單進度：最大的那一條（你付了款的先），旁邊兩組小的，下面是你的訂單現在怎樣。進度會自己更新 */
function Pools(onPatch) {
  const rows = html`<div></div>`, mine = html`<div></div>`, el = html`<section class="hm-pl">${rows}${mine}</section>`;
  let shown = null, said = null;
  const paint = () => {
    const list = poolsFront(3), key = list.map((p) => p.id + p.note).join();
    if (key === shown) for (const p of list) rows.querySelector(`[data-pool="${p.id}"]`)?.sync(p);
    else {
      shown = key;
      const [a, ...b] = list;
      rows.replaceChildren(...(a ? [Pool(a, true)] : []), ...(b.length ? [html`<div class="hm-others">${b.map((p) => Pool(p))}</div>`] : []));
    }
    const st = orderSay(), text = st?.text || "";
    if (text !== said) {
      said = text;
      mine.replaceChildren(...(st ? [html`<button class="hm-line" type="button" @click=${() => nav.push("orders")}>${st.need ? html`<i class="dot dot-need"></i>` : null}<span class="grow">${sp(st.text)}</span>${icon("chev-r", "ic-sm")}</button>`] : []));
    }
    el.hidden = !list.length && !st;
  };
  paint();
  onPatch(paint);
  return el;
}

/** 跳樓大拍賣的一個：紅紙上只寫是誰和價格 */
function Clear(item, tier) {
  let img;
  return html`<button class="hm-clr" type="button" data-id=${item.id} aria-label=${`${item.name}，${nt(priceOf(item, tier))}`} @click=${() => openItem(item, img)}>${Thing(item, { ref: (x) => { img = x; } })}<b class="clamp-1">${faceName(item)}</b><span class="hm-pr">${Yen(priceOf(item, tier), { size: 20 })}</span></button>`;
}
const from = (item) => tight(`${badgeOf(item).text}・${unitShort(item)}`);
/** 熱賣第一名：放大 */
function Top(item, tier) {
  let img;
  return html`<button class="hm-no1" type="button" data-id=${item.id} @click=${() => openItem(item, img)}>${Cut("r1", "is-r1", "第 1 名")}${Thing(item, { ref: (x) => { img = x; } })}<span class="hm-rt"><b class="hm-n clamp-3">${nameOf(item)}</b><span class="hm-s">${from(item)}</span>${Cost(item, { tier, size: 28 })}</span></button>`;
}
/** 第二名以後：一列一個 */
function Rank(item, n, tier) {
  let img;
  return html`<button class="hm-rk" type="button" data-id=${item.id} @click=${() => openItem(item, img)}>${Cut(`r${n}`, `is-r${n}`, `第 ${n} 名`)}${Thing(item, { ref: (x) => { img = x; } })}<span class="hm-rt"><b class="hm-n clamp-2">${nameOf(item)}</b><span class="hm-s">${from(item)}</span></span>${Cost(item, { tier, size: 21 })}</button>`;
}

/* ================================================================== 女裝批發 */

function Women({ tier, onPatch }) {
  const f = womenFront(), browse = (p) => () => nav.tab("browse", p);
  const cover = Cover({ line: "women", goods: f.goods, tier, title: "女裝批發，新款", news: [`新款 ${f.total} 款`, browse({ cat: "" })], onPatch });
  if (lineMissing("women")) return [cover, EmptyCatalog("women")];
  return [cover, html`
    ${News()}
    <section class="hm-twos"><h2 aria-label=${`每款 ${WOMEN_MIN} 件起`}><span>每款</span>${WOMEN_MIN === 2 ? Cut("two", "is-two") : html`<b class="fat">${WOMEN_MIN}</b>`}<span>件起</span></h2><p>可以混顏色、混尺寸<br>韓國、中國現貨，付款後約 1–2 週到台灣</p></section>

    ${f.looks.length > 1 ? html`${Head("找款式", { more: `全部 ${f.total} 款`, go: browse({ cat: "" }) })}
    <section class="hm-looks" style=${`--n:${f.looks.length}`}>${f.looks.map(({ name, q, item }) => html`<button type="button" @click=${browse({ q })}><span><img src=${item.img} alt="" loading="lazy" decoding="async" draggable="false"></span><b>${name}</b></button>`)}</section>` : null}

    ${f.more.length ? html`${Head("新款", { sub: "有標價的直接下單，沒標價的私訊問", more: "看全部", go: browse({ sort: "new" }) })}
    <section class="hm-two">${f.more.map((it) => Good(it, { tier, box: "is-tall", sub: coverSpec(it) }))}</section>` : null}
    ${f.quotes ? html`<button class="hm-line is-low" type="button" @click=${browse({ cat: "w-more" })}><span class="grow">還有 ${f.quotes} 款沒標價，私訊報價</span>${icon("chev-r", "ic-sm")}</button>` : null}`];
}

/* ================================================================== 各國代購 */

/** 這個款式（或整個商品）你還能買幾個；沒限量回傳 null。算法在 data/session.js，購物車和下單檢查用的是同一個數字 */
export const dgLeft = (item, variantId) => dgLeftNow(item, variantId);

/** 收單時間：三天內倒數，更久的寫日期（台灣時間） */
const until = (t, now = Date.now()) => (t - now > 3 * 86400000 ? `${mdTw(t)} 收單` : Countdown(t, { prefix: "剩 " }));

function Daigou({ onPatch }) {
  const f = daigouFront(), browse = (p) => () => nav.tab("browse", p), about = (it) => [dgWhat(it), dgLimitText(it)].filter(Boolean).join("・");
  const cover = Cover({ line: "daigou", goods: f.goods, title: f.open ? "各國代購，現在可以買" : "各國代購，即將開放", news: [f.open ? `開放中 ${f.open} 款` : `即將開放 ${f.soon.length} 款`, browse({ cat: "" })], onPatch });
  if (lineMissing("daigou")) return [cover, EmptyCatalog("daigou")];
  const two = (list, top) => html`<section class="hm-two">${list.map((it) => Good(it, { box: "is-wide", top: top(it), sub: about(it) }))}</section>`;
  return [cover, html`
    ${News()}
    ${f.total ? null : html`<div class="empty hm-empty"><p class="t-title">現在沒有開放的代購</p><p class="t-caption">新的代購會先放在這裡，也可以先逛批發。</p>${Ghost("去逛批發", () => { setLine("jp"); nav.tab("browse", { cat: "" }); })}</div>`}
    ${f.closing.length ? html`${Head("快收單", { sub: "時間到就收單，收單前都可以改", more: "看全部", go: browse({ sort: "closing" }) })}${two(f.closing, (it) => until(it.dg.closeAt))}` : null}
    ${f.soon.length ? html`${Head("即將開放", { sub: "時間到才能下單，可以先看" })}${two(f.soon, (it) => (it.quote || !it.dg.openAt ? "價格公布後開放" : html`${Countdown(it.dg.openAt, { prefix: "再 ", done: "開放了" })}${it.dg.openAt > Date.now() ? " 開放" : ""}`))}` : null}
    ${f.always.length ? html`${Head("隨時可以買", { more: "看全部", go: browse({ cat: "" }) })}${two(f.always, () => null)}` : null}

    ${Head("兩種買法", { sub: "每個商品會寫清楚是哪一種" })}
    <section class="hm-how">
      <div class="hm-hw">${[["幫我買", "我們替你下單、搶購", "現在付商品款，已含代買", "沒買到全額退"], ["我自己買", "自己上官網買，我們給教學、收件地址", "現在只付代購費", "沒買到照官網規定"]].map(([a, ...b]) => html`<div><h3>${a}</h3>${b.map((t) => html`<p>${t}</p>`)}</div>`)}</div>
      <div class="hm-fee"><h3>費用怎麼算</h3>${FeeDiagram()}</div>
    </section>

    ${f.closed.length ? html`${Head("已結束", { sub: "這一批收單了" })}<section class="hm-gone">${f.closed.map((it) => { let img; return html`<button type="button" data-id=${it.id} @click=${() => openItem(it, img)}>${Thing(it, { box: "is-wide", ref: (x) => { img = x; } })}<b class="hm-n clamp-2">${nameOf(it)}</b></button>`; })}</section>` : null}`];
}

/** 代購費用的小圖：商品款 ＋ 代購費 ＋ 到貨秤重後補運費。可以切「幫我買｜我自己買」看差在哪 */
export function FeeDiagram(mode = "buy") {
  const perKg = shipFee({ kind: "intl", kg: 5 }) / 5, small = shipFee({ kind: "intl", kg: 1 }) - perKg;
  const TEXT = {
    buy: [["商品款", "現在付"], ["代購費", "已含在內"], ["運費", "秤重再付"]],
    self: [["商品款", "官網刷卡"], ["代購費", "現在付"], ["運費", "秤重再付"]],
  };
  const tiles = html`<div class="hm-sum"></div>`;
  const seg = html`<div class="seg" role="group" aria-label="選一種買法看費用" style="--n:2"><i class="seg-thumb"></i>
    ${[["buy", "幫我買"], ["self", "我自己買"]].map(([id, name]) => html`<button type="button" data-mode=${id} @click=${() => pick(id)}>${name}</button>`)}
  </div>`;
  function pick(id) {
    seg.style.setProperty("--i", id === "buy" ? 0 : 1);
    for (const b of seg.querySelectorAll("button")) { b.classList.toggle("is-on", b.dataset.mode === id); b.setAttribute("aria-pressed", String(b.dataset.mode === id)); }
    tiles.replaceChildren(...TEXT[id].flatMap(([name, note], i) => [i ? html`<em aria-hidden="true">＋</em>` : null, html`<span class="fx-pop" style=${`--i:${i}`}><b>${name}</b>${note}</span>`]).filter(Boolean));
  }
  pick(mode);
  return html`${seg}${tiles}<p>運費到貨秤重後才知道：國際每公斤 ${nt(perKg)}（總重不到 5 公斤，每公斤多 ${nt(small)}），加上國內 7-\u206011 賣貨便 ${nt(shipFee({ kind: "dom" }))}。</p>`;
}

/** 剩下的時間 → 翻頁鐘的三排；超過一天就改成天、時、分 */
export function clockParts(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, "0");
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return d ? [[p(d), "天"], [p(h % 24), "時"], [p(m), "分"]] : [[p(h), "時"], [p(m), "分"], [p(s % 60), "秒"]];
}

/* ================================================================== 逛的這幾個畫面共用的小零件 */

/**
 * 橫向滑動的頁點。Pager(那個橫向捲動的容器) → 一排可以點的小點；左右鍵也能換頁。
 * 只有一頁就不顯示（回傳 null）。
 */
export function Pager(scroller, { label = "內容" } = {}) {
  const pages = [...scroller.children];
  if (pages.length < 2) return null;
  let at = 0;
  const go = (i) => scroller.scrollTo({ left: pages[clamp(i, 0, pages.length - 1)].offsetLeft - pages[0].offsetLeft, behavior: reduced() ? "auto" : "smooth" });
  // 頁點只是告訴你現在在第幾張；換頁用滑的（鍵盤用左右鍵）
  const dots = html`<div class="pager" role="img" aria-label=${`${label}：第 1 張，共 ${pages.length} 張`}>
    ${pages.map(() => html`<span><i></i></span>`)}
  </div>`;
  const paintDots = () => {
    const x = scroller.scrollLeft + pages[0].offsetLeft;
    at = pages.reduce((best, p, i) => (Math.abs(p.offsetLeft - x) < Math.abs(pages[best].offsetLeft - x) ? i : best), 0);
    [...dots.children].forEach((b, i) => b.classList.toggle("is-on", i === at));
    dots.setAttribute("aria-label", `${label}：第 ${at + 1} 張，共 ${pages.length} 張`);
  };
  let raf = 0;
  scroller.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paintDots(); }); }, { passive: true });
  scroller.tabIndex = 0;
  scroller.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    go(at + (e.key === "ArrowRight" ? 1 : -1));
  });
  paintDots();
  dots.go = go;
  return dots;
}

/** 商品資料沒載到（多半是網路不穩）時放這個：說明＋「再試一次」。line：只有這條線（女裝、代購）沒載到 */
export function EmptyCatalog(line) {
  let btn;
  const retry = async () => {
    btn.disabled = true;
    const ok = await (line ? reloadCatalog().then(() => !lineMissing(line)) : loadCatalog()).catch(() => false);
    if (ok) { nav.refresh(); return; }
    btn.disabled = false;
    toast("還是載不到，等一下再試", { icon: "alert" });
  };
  return html`<div class="section"><div class="empty">${icon("alert")}<p class="t-title">${line ? `${lineOf(line).short}的商品沒有載入成功` : "商品載入不了"}</p><p class="t-caption">可能是網路不穩，商品還在，等一下再試一次。</p>
    <button class="btn btn-soft" type="button" ref=${(x) => { btn = x; }} @click=${retry}>${icon("refresh")}再試一次</button></div></div>`;
}

/** 一排步驟：方格＋底下兩行字。Steps([{ icon, label, note }], { now: 正在第幾步（從 0 算，-1＝都還沒）, flow: 只是說明順序 }) */
export function Steps(list, { now = -1, flow = false } = {}) {
  return html`<span class="steps ${flow ? "is-flow" : ""}" style=${`--n:${list.length}`}>
    ${list.map((s, i) => html`<span class="step ${i < now ? "is-done" : i === now ? "is-now" : ""}">
      <span class="station ${i < now ? "is-done" : i === now ? "is-now" : ""}">${s.icon ? icon(s.icon) : i + 1}</span>
      <span class="t-micro t-strong">${s.label}</span>
      ${s.note ? html`<span class="t-micro t-2">${s.note}</span>` : null}
    </span>`)}
  </span>`;
}

/** 讓這一塊裡的進度條從 0 長到該有的長度（放上畫面後呼叫） */
export function growBars(root) {
  if (!root || reduced()) return;
  const bars = [...root.querySelectorAll(".progress > i")];
  for (const b of bars) { b.dataset.w = b.style.width; b.style.transition = "none"; b.style.width = "0%"; }
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const b of bars) { b.style.transition = ""; b.style.width = b.dataset.w; } }));
}

/** 湊單進度變了：原地把 PoolBar 的長度和數字換掉（湊滿了就整條換新的） */
export function syncPoolBar(barEl, pool) {
  if (!barEl || !pool) return;
  const pct = Math.round(pool.pct);
  const num = barEl.querySelector(".num");
  if (!num || num.textContent === String(pct)) return;
  if (pct >= 100) { barEl.replaceWith(PoolBar(pool, { compact: !barEl.querySelector(".progress-lg") })); return; }
  num.textContent = String(pct);
  bump(num.parentElement);
  const bar = barEl.querySelector(".progress > i");
  if (bar) bar.style.width = `${Math.max(4, pct)}%`;
  barEl.querySelector(".progress")?.setAttribute("aria-valuenow", String(pct));
}

/**
 * 導覽列右上角的購物車鈕（有數字）。
 * btn.sync() 重新讀數字；btn.hold(true) 先不要換數字（商品圖還在飛），btn.hold(false) 飛到了，換數字並跳一下。
 */
export function CartButton() {
  let count;
  let held = false;
  const btn = html`<button class="icon-btn" type="button" @click=${() => nav.tab("cart")}>${icon("bag")}<b class="count" hidden ref=${(x) => { count = x; }}></b></button>`;
  const paint = (animate) => {
    const n = cartCount();
    count.textContent = String(n);
    count.hidden = !n;
    btn.setAttribute("aria-label", n ? `購物車，裡面有 ${n} 樣` : "購物車");
    if (animate && n) bump(count);
  };
  btn.sync = () => { if (!held) paint(false); };
  btn.hold = (on) => { held = on; if (!on) paint(true); };
  paint(false);
  return btn;
}

/**
 * 加入購物車，連同回饋一起做：商品圖飛到購物車鈕 → 飛到了數字才跳 → 上面跳出一句話。
 * add() 是真的把東西加進購物車的那一步，回傳要跳出來的那句話。
 */
export function addWithFx(imgEl, cartBtn, add) {
  cartBtn.hold(true);
  toast(add(), { icon: "bag", kind: "cart" });
  flyTo(imgEl, cartBtn).then(() => cartBtn.hold(false));
}

/** 有按鈕的提示訊息：actionToast("已上架", "去看看", () => …) */
export function actionToast(text, label, onTap, { icon: ic = "check" } = {}) {
  const t = toast(text, { icon: ic, ms: 4200 });
  t.classList.add("sb-toast");
  t.append(html`<button class="btn btn-plain" type="button" @click=${() => { t.remove(); onTap(); }}>${label}</button>`);
  return t;
}

/** 複製文字。複製不了（有些瀏覽器不給）就把字選起來，讓客人自己長按複製 */
export const copyText = (text, el, done = "已複製") => copy(text, done, el);

/**
 * 用 LINE 找我們的面板。正式版：按一下就打開 LINE，話先幫他打好；預覽版：複製官方 LINE ID，再複製一段寫好的話貼過去。
 * openLineSheet({ title, lead: 最上面那句說明, message: 幫客人寫好的話（可以不給）, zone: 哪一區 })
 * zone（老闆 12/24：LINE 官方一樣分三區）：
 *   "jp"｜"women"｜"daigou"＝從那一區的商品、許願問的，寫好的話最前面直接帶【女裝批發】這種記號（客人看得到、可以改）；
 *   "ask"＝一般的入口，多一排「想問哪一區？」讓他選，選的那一區會帶在最前面；
 *   不給＝跟哪一區沒關係的事，什麼都不帶。
 */
export function openLineSheet({ title = "用 LINE 找我們", lead = "在 LINE 加我們好友，直接跟我們說。", message = "", zone = "" } = {}) {
  let idEl, msgEl;
  const pick = zone === "ask" ? ZonePick(session.get().line) : null;
  if (!pick && message) message = zoneSay(zone, message);
  const said = () => (pick ? zoneSay(pick.zone(), msgEl?.value || "") : msgEl?.value || "");
  if (isLive()) return openSheet({
    title,
    body: html`
      <p class="t-body">${lead}</p>
      ${pick ? pick.el : null}
      ${message ? html`<div class="field"><label for="line-msg">幫你寫好的話（可以改）</label>
        <textarea class="textarea" id="line-msg" rows="4" ref=${(x) => { msgEl = x; x.value = message; }}></textarea></div>` : null}
      ${LineLink("打開 LINE", said, "btn-block", message || pick ? "" : zone)}`,
  });
  return openSheet({
    title,
    body: html`
      <p class="t-body">${lead}</p>
      <div class="line-box">
        <span class="col g1 grow"><span class="t-micro t-2">ZOARÉ 官方 LINE ID</span><b class="t-heading num line-id" ref=${(x) => { idEl = x; }}>${LINE_ID}</b></span>
        <button class="btn btn-line" type="button" @click=${() => copyText(LINE_ID, idEl, "已複製 LINE ID")}>${icon("copy")}複製 ID</button>
      </div>
      ${Steps([{ label: "複製 ID" }, { label: "打開 LINE", note: "加好友 → 搜尋 ID" }, { label: "傳訊息給我們" }])}
      ${pick ? pick.el : null}
      ${message ? html`<div class="field">
        <label for="line-msg">幫你寫好的話（可以改）</label>
        <textarea class="textarea" id="line-msg" rows="4" ref=${(x) => { msgEl = x; x.value = message; }}></textarea>
        <button class="btn btn-soft" type="button" @click=${() => copyText(said(), msgEl, "已複製，貼到 LINE 就好")}>${icon("copy")}複製這段話</button>
      </div>` : null}
      <p class="t-caption t-2">這是預覽。正式上線後，按一下就會打開 LINE。</p>`,
  });
}
