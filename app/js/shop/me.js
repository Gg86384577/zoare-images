// 客人版 — 我的
// 最上面是「我的貨」（mygoods.js）：湊單湊到幾成、什麼時候寄出——客人打開這一頁最想知道的就是這個。
// 只用 Google、Apple 登入的客人沒有 LINE 可以通知，還沒看的通知放在它前面（shop/notes.js）。
// 往下都是白底：訂單的四個數字＋三個入口 → 會員票券（等級、運費券和購物金；撕下來那截是有效期限）→ 收藏 → 顏色 → 示範用的切換身分 → 設定清單。
// 設定有哪幾列、每一句話在 data/who.js（手機原生 app 用同一份）。正式版沒有「切換身分」那一塊，設定多一個登出。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, mdTw } from "../core/format.js";
import { Screen, nav, restart } from "../core/app.js";
import { clearAll } from "../core/store.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { glint, bump } from "../core/motion.js";
import { session, setTier, mainOrders, creditsUsable, creditsWaiting, couponsNow, liveTier, isLive, logout, feeOf } from "../data/session.js";
import { favs, favItems } from "../data/favs.js";
import { wishes, listWishes, unreadWishes, waitingWishes } from "../data/wish.js";
import { notes, listNotes, unreadNotes } from "../data/notes.js";
import { DEMO, LAW, waysOf, settingsRows, privacySay, leaveSay } from "../data/who.js";
import { at } from "../live/api.js";
import { TIERS } from "../data/rules.js";
import { sells } from "../data/sells.js";
import { choicesOf, colorOf, setColor } from "../data/prefs.js";
import { ColorPicker } from "../core/colorpick.js";
import { Mini } from "./cards.js";
import { statusView, openLine } from "./order.js";
import { myPools } from "./home.js";
import { MyGoods } from "./mygoods.js";
import { NoteBoard, openNotes } from "./notes.js";
import { haveNow, openWays, openDelete } from "./who.js";
import { offerApp } from "../core/getapp.js";
import { pushNow, onPush, pushSay, tapPush, PushRow } from "../core/push.js";
import { hints, hide } from "../data/hints.js";

const DAY = 86400000;

/** 會員票券上的字和數字（會員過期了就顯示非會員）；days＝還有幾天、0＝到期了或還沒加入 */
export function passOf(now = Date.now()) {
  const u = { ...session.get().user, tier: liveTier(now) }, t = TIERS[u.tier] || TIERS.none;
  const credit = creditsUsable(Infinity, now);               // 現在可以用的購物金
  const later = creditsWaiting(now).reduce((n, c) => n + c.amt, 0);      // 會員方案送的，要等那張方案訂單確認收款才能用
  const tickets = couponsNow(now), money = credit.reduce((n, c) => n + c.amt, 0), soon = credit.length ? Math.min(...credit.map((c) => c.exp)) : 0;      // 會員過期就沒有運費券了
  return { tier: u.tier, who: u.name || "你的會員", name: t.name, rule: u.tier === "none" ? "整張訂單滿 NT$3,000 才能下單" : t.rule.split("，")[0], dom: tickets.dom, intl: tickets.intl, money,
    until: u.tier !== "none" || u.until ? mdTw(u.until) : "", days: u.until > now ? Math.ceil((u.until - now) / DAY) : 0,
    more: later ? `購物金 ${nt(later)} 等${sells() ? "會員方案" : ""}確認收款後就能用` : money ? `購物金 ${mdTw(soon)} 到期，結帳時選一張用` : u.tier === "vip" || (u.tier === "gen" && !sells()) ? "運費券出貨時自動折抵" : !sells() ? "" : u.tier === "gen" ? "升級 VIP：批發每件再便宜，沒有門檻" : "加入會員：門檻變低，每月送運費券" };
}
/** 「我的許願」那一列右邊的字；fresh＝有幾個新回覆 */
export function wishSay() {
  const all = listWishes().length, fresh = unreadWishes().length, wait = waitingWishes().length;
  return { all, fresh, text: fresh ? `有 ${fresh} 個新回覆` : wait ? `${wait} 個在等回覆` : all ? "看我們回了什麼" : "想要的商品跟我們說" };
}
/** 「湊單進度」那一列右邊的字 */
export function poolsSay() {
  const mine = [...myPools().values()], n = mine.filter((x) => x === "paid").length;
  return n ? `你有 ${n} 組正在湊` : mine.length ? "你的單付款後開始湊" : "看每一組湊到哪";
}

export default function Me() {
  let tierSeg, tierNote, tiles, setHost;
  const live = isLive();
  const passHost = html`<div class="me-pass"></div>`;
  const goods = MyGoods(), board = NoteBoard();

  /* ---------- 會員票券 ---------- */
  function Pass() {
    const u = passOf();
    const stat = (num, label) => html`<span><b class="fat">${num}</b><span>${label}</span></span>`;
    return html`<button class=${`ticket me-tk ${u.tier === "vip" ? "pg-ink" : "pg-cover"}`} type="button" @click=${() => nav.push("member")}>
      <span class="me-tk-main">
        <span class="t-caption t-2">${u.who}</span>
        <b class="me-tier">${u.name}</b>
        <span class="t-caption t-2">${u.rule}</span>
        <span class="me-nums">${stat(u.dom, "國內運費券")}${stat(u.intl, "國際運費券")}${stat(html`<small>NT$</small>${nt(u.money).replace("NT$", "")}`, "購物金")}</span>
      </span>
      <span class="stub">
        ${u.tier === "none" ? html`<span class="t-caption">還沒<br>加入會員</span>` : u.days ? html`<span class="t-caption">有效到</span><b class="fat me-until">${u.until}</b><span class="t-caption">還有 ${u.days} 天</span>` : html`<span class="t-caption">已到期</span><b class="fat me-until">${u.until}</b>`}
        <span class="me-go">看方案</span>
      </span>
      <span class="me-more t-caption">${u.more}</span>
    </button>`;
  }

  /* ---------- 捷徑上的數字 ---------- */
  function Tiles() {
    const orders = mainOrders();
    const n = (bucket) => orders.filter((o) => statusView(o).bucket === bucket).length;
    const u = session.get().user;
    const stat = (label, num, status, need) => html`<button class=${`me-stat ${need && num ? "is-need" : ""}`} type="button" @click=${() => nav.push("orders", { status })}><b class="fat">${num}</b><span>${label}</span></button>`;
    const row = (title, text, go) => html`<button class="list-row" type="button" @click=${go}><b class="t-body t-strong grow">${title}</b><span class="t-caption t-2">${text}</span>${icon("chev-r", "chev")}</button>`;
    return html`
      <h2 class="t-h1">訂單</h2>
      <div class="me-stats" role="group" aria-label="我的訂單">
        ${stat("待付款", n("pay"), "pay", true)}
        ${stat("處理中", n("doing"), "doing")}
        ${stat("已完成", n("done"), "done")}
        ${stat("全部訂單", orders.length, "all")}
      </div>
      <div class="list is-plain">
        ${row("湊單進度", poolsSay(), () => nav.push("pools"))}
        ${row("會員方案", u.tier === "vip" ? "你是 VIP" : "比一比、算一算", () => nav.push("member"))}
        ${WishRow()}
        ${row("怎麼買", "第一次買先看", () => nav.push("help"))}
      </div>`;
  }

  /* ---------- 許願：有新回覆的時候亮起來 ---------- */
  function WishRow() {
    const { all, fresh, text } = wishSay();
    return html`<button class="list-row" type="button" @click=${() => nav.push("wish", all ? { tab: "mine" } : {})}><b class="t-body t-strong grow">我的許願</b>
      ${fresh ? html`<span class="badge badge-need">${text}</span>` : html`<span class="t-caption t-2">${text}</span>`}${icon("chev-r", "chev")}</button>`;
  }

  /* ---------- 收藏 ---------- */
  const favHost = html`<section class="section part me-favs"></section>`;
  function paintFavs() {
    const items = favItems(), tier = liveTier();
    favHost.replaceChildren(html`
      <div class="section-head"><h2 class="t-h1">收藏</h2>${items.length ? html`<span class="t-caption t-2">${items.length} 款</span>` : null}</div>
      ${items.length ? html`<div class="hscroll">${items.map((it) => Mini(it, { tier }))}</div>`
        : html`<div class="soft-box me-nofav">${icon("heart")}<p class="t-caption">商品頁右上角的愛心按一下，就收在這裡。</p></div>`}`);
  }
  paintFavs();

  /* ---------- 設定 ---------- */
  const colors = ColorPicker({ choices: choicesOf("shop"), value: colorOf("shop"), label: "這個 app 的顏色", onPick: (id) => setColor("shop", id) });

  const ORDER = ["none", "gen", "vip"];
  function paintTier(animate) {
    const tier = liveTier();                     // 會員過期了就是非會員：上面的卡片、這一排、下面那句話要講同一件事
    if (tierSeg) {
      tierSeg.style.setProperty("--i", String(ORDER.indexOf(tier)));
      for (const b of tierSeg.querySelectorAll("button")) { const on = b.dataset.t === tier; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
      tierNote.textContent = `現在用「${TIERS[tier].name}」看：${TIERS[tier].rule}。`;
    }
    mount(passHost, Pass());
    mount(tiles, Tiles());
    paintFavs();
    if (animate) { glint(passHost.firstElementChild); bump(tierNote); }
  }
  const switchTier = (t) => { if (t !== liveTier()) { setTier(t); paintTier(true); toast(`已切換成${TIERS[t].name}（示範）`, { icon: "swap" }); } };

  function openPrivacy() {
    const v = privacySay(live);
    openSheet({ title: v.title, body: html`${v.need ? html`<div class="notice notice-need"><span>${v.need}</span></div>` : null}${v.lead.map((t) => html`<p class="t-body">${t}</p>`)}
        <table class="spec"><tbody>${v.rows.map(([a, b]) => html`<tr><th scope="row">${a}</th><td>${b}</td></tr>`)}</tbody></table>
        ${live ? html`<a class="btn btn-soft btn-block" href=${at(LAW.path)} target="_blank" rel="noopener">${LAW.more}</a>` : null}` });
  }

  async function leave() { if (await confirmSheet(leaveSay(waysOf(session.get().user)))) logout(); }

  async function resetDemo() {
    if (!(await confirmSheet(DEMO.reset))) return;
    clearAll({ keep: ["prefs"] });
    toast(DEMO.reset.done, { icon: "refresh" });
    restart();
  }

  /** 設定那幾列：登入方式、還沒看的通知會變，所以可以自己重畫 */
  const GO = { install: () => nav.push("install"), push: () => tapPush(() => nav.push("install")), notes: openNotes, ways: openWays, line: () => openLine(), privacy: openPrivacy, leave, gone: openDelete };
  function paintSet() {
    const u = session.get().user;
    mount(setHost, settingsRows({ live, ways: waysOf(u), have: haveNow(), name: u.name, notes: listNotes().length, fresh: unreadNotes().length, install: offerApp(), bye: u.bye, push: pushSay() })
      .map((r) => html`<button class="list-row" type="button" data-set=${r.id} @click=${GO[r.id]}>
        <span class="grow col"><b class="t-body t-strong">${r.title}</b>${r.text ? html`<span class="t-caption t-2">${r.text}</span>` : null}</span>${icon("chev-r", "chev")}</button>`));
  }

  const el = Screen({
    root: true, brand: true, title: "我的", className: "sb sb-me", mast: html`${board.el}${goods.board}`,
    right: html`<button class="icon-btn" type="button" aria-label="客服 LINE" @click=${() => openLine()}>${icon("chat")}</button>`,
    body: html`
      ${goods.times}
      ${pushNow() === "off" && !hints.get().push ? html`<section class="section">${PushRow({ img: "media/icon-shop-192.png", text: "付款、到貨、出貨馬上知道", onClose: (row, done) => { if (!done) hide("push"); row.closest("section").remove(); } })}</section>` : null}
      <section class="section part me-orders" ref=${(n) => { tiles = n; }}></section>
      <section class="section part"><h2 class="t-h1">會員</h2>${passHost}</section>
      ${favHost}
      <section class="section part">
        <h2 class="t-h1">顏色</h2>
        ${colors}
      </section>
      ${live ? null : html`<section class="section part"><div class="soft-box me-demo">
        <div class="row between g3"><h2 class="t-title">切換身分</h2><span class="badge badge-need">示範用</span></div>
        <div class="seg" role="group" aria-label="示範：切換會員身分" style="--n:3" ref=${(n) => { tierSeg = n; }}>
          <i class="seg-thumb"></i>
          ${ORDER.map((t) => html`<button type="button" data-t=${t} @click=${() => switchTier(t)}>${TIERS[t].name}</button>`)}
        </div>
        <p class="t-caption t-2" ref=${(n) => { tierNote = n; }}></p>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("login")}>${DEMO.cover}</button>
        <button class="btn btn-plain" type="button" @click=${resetDemo}>${DEMO.reset.row}</button>
      </div></section>`}
      <section class="section part">
        <h2 class="t-h1">設定</h2>
        <div class="list is-plain" ref=${(n) => { setHost = n; }}></div>
        ${live ? null : html`<p class="t-micro t-2">ZOARÉ app 設計預覽・商品是真的，訂單和會員是示範資料</p>`}
      </section>`,
  });
  paintTier(false);
  paintSet();

  // 訂單數字有變（付款對到了、出貨了）就更新捷徑；不整頁重畫
  const shape = () => { const s = session.get(); return mainOrders().map((o) => o.status + (feeOf(o.id)?.status || "")).join() + s.user.tier + s.user.until + s.user.credit.length + s.user.name + waysOf(s.user) + JSON.stringify(s.user.bye || ""); };
  let seen = shape();
  const off = session.subscribe(() => {
    if (!el.isConnected) return;
    goods.paint(true);                          // 湊單進度會自己動
    if (shape() !== seen) { seen = shape(); paintTier(false); paintSet(); }
  });
  const offPush = onPush(() => { if (el.isConnected) paintSet(); });
  const offFavs = favs.subscribe(paintFavs);
  const offWish = wishes.subscribe(() => { if (el.isConnected) mount(tiles, Tiles()); });      // 回覆進來了、看過了：那一列跟著變
  const offNotes = notes.subscribe(() => { if (el.isConnected) { board.paint(); paintSet(); } });
  el.onShow = () => { board.seen(); if (!el.classList.contains("no-fx")) goods.show(); };
  el.onDestroy = () => { off(); offFavs(); offWish(); offNotes(); offPush(); };
  return el;
}
