// 客人版 — 我的
// 最上面是一張會員卡（等級、到期日、運費券、購物金）；中間是捷徑（訂單、湊單進度、會員方案、怎麼買）；
// 下面是設定：外觀、示範用的切換身分、客服 LINE、隱私權、刪除帳號、回到入口。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, md } from "../core/format.js";
import { Screen, nav, openApp, LOGO_DARK, LOGO_WHITE } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { glint, bump } from "../core/motion.js";
import { session, setTier, listOrders, resetSession, creditsUsable, creditsWaiting, couponsNow, liveTier } from "../data/session.js";
import { TIERS } from "../data/rules.js";
import { ACCENTS, prefs, setAccent } from "../data/prefs.js";
import { statusView, openLine } from "./order.js";

const DAY = 86400000;

export default function Me() {
  let passHost, tierSeg, tierNote, tiles;

  /* ---------- 會員卡 ---------- */
  function Pass() {
    const now = Date.now(), u = { ...session.get().user, tier: liveTier(now) };      // 會員過期了，卡片就顯示非會員
    const t = TIERS[u.tier] || TIERS.none;
    const days = u.until > now ? Math.ceil((u.until - now) / DAY) : 0;
    const credit = creditsUsable(Infinity, now);               // 現在可以用的購物金
    const waiting = creditsWaiting(now);                       // 會員方案送的，要等那張方案訂單確認收款才能用
    const later = waiting.reduce((n, c) => n + c.amt, 0);
    const tickets = couponsNow(now);                           // 會員過期就沒有運費券了
    const money = credit.reduce((n, c) => n + c.amt, 0);
    const soon = credit.length ? Math.min(...credit.map((c) => c.exp)) : 0;
    const stat = (num, unit, label, off) => html`<span class="col sb-pass-stat ${off ? "is-off" : ""}"><span class="t-title num">${num}<span class="t-micro">${unit}</span></span><span class="t-micro">${label}</span></span>`;
    return html`<button class="sb-pass is-${u.tier} ${u.tier === "vip" ? "" : "glass glass-float"} is-tint" type="button" @click=${() => nav.push("member")}>
      <span class="sb-pass-glow" aria-hidden="true"></span>
      <span class="row between g3"><img class="logo" src=${u.tier === "vip" ? LOGO_WHITE : LOGO_DARK} alt="ZOARÉ">
        <span class="badge ${u.tier === "vip" ? "badge-vip" : u.tier === "gen" ? "badge-action" : "badge-mute"}">${u.tier === "vip" ? icon("crown") : null}${t.name}</span></span>
      <span class="col g1"><span class="t-h1">${u.name}</span>
        <span class="t-caption sb-pass-sub">${u.tier === "none" ? "還沒加入會員・整張訂單滿 NT$3,000 才能下單" : `${t.rule.split("，")[0]}・${days ? `有效到 ${md(u.until)}（還有 ${days} 天）` : "已到期"}`}</span></span>
      <span class="sb-pass-stats">
        ${stat(tickets.dom, " 張", "國內運費券", !tickets.dom)}
        ${stat(tickets.intl, " 張", "國際運費券", !tickets.intl)}
        ${stat(nt(money), "", "購物金", !money)}
      </span>
      <span class="row between g3 t-micro sb-pass-more"><span>${later ? `購物金 ${nt(later)} 等會員方案確認收款後就能用` : money ? `購物金 ${md(soon)} 到期，結帳時選一張用` : u.tier === "vip" ? "運費券出貨時自動折抵" : u.tier === "gen" ? "升級 VIP：每件再便宜，沒有門檻" : "加入會員：門檻變低，每月送運費券"}</span><span class="row g1 nowrap">看方案${icon("chev-r", "ic-xs")}</span></span>
    </button>`;
  }

  /* ---------- 捷徑上的數字 ---------- */
  function Tiles() {
    const orders = listOrders();
    const n = (bucket) => orders.filter((o) => statusView(o).bucket === bucket).length;
    const pools = new Set(orders.flatMap((o) => o.groups.filter((g) => g.state === "wait" || g.state === "pool").map((g) => g.pool))).size;
    const u = session.get().user;
    const stat = (ic, label, num, status, tone) => html`<button class="sb-stat" type="button" @click=${() => nav.push("orders", { status })}>
      <span class="sb-stat-ico ${tone}">${icon(ic)}${num ? html`<b class="count">${num}</b>` : null}</span><span class="t-micro">${label}</span></button>`;
    const tile = (ic, tone, title, text, go) => html`<button class="card sb-tile" type="button" @click=${go}>
      <span class="mono tone-${tone}">${icon(ic)}</span><span class="col g1"><span class="t-name">${title}</span><span class="t-micro t-2 clamp-2">${text}</span></span></button>`;
    return html`<div class="col g4">
      <section class="card sb-stats" aria-label="我的訂單">
        ${stat("coin", "待付款", n("pay"), "pay", "is-need")}
        ${stat("box", "處理中", n("doing"), "doing", "")}
        ${stat("truck", "已完成", n("done"), "done", "")}
        ${stat("receipt", "全部訂單", 0, "all", "")}
      </section>
      <div class="grid-3">
        ${tile("users", 1, "湊單進度", pools ? `你有 ${pools} 組正在湊` : "看每一組湊到哪", () => nav.push("pools"))}
        ${tile("crown", 4, "會員方案", u.tier === "vip" ? "你是 VIP" : "比一比、算一算", () => nav.push("member"))}
        ${tile("help", 3, "怎麼買", "第一次買先看", () => nav.push("help"))}
      </div>
    </div>`;
  }

  /* ---------- 設定 ---------- */
  const swatches = html`<div class="sb-swatches" role="group" aria-label="主色">${ACCENTS.map((a) => html`
    <button class="sb-swatch" type="button" data-a=${a.id} aria-label=${`主色：${a.name}`} @click=${() => { setAccent(a.id); paintAccent(); }}><i style=${`background:${a.swatch}`}>${icon("check", "ic-sm")}</i><span class="t-micro">${a.name}</span></button>`)}</div>`;
  function paintAccent() {
    for (const b of swatches.children) { const on = b.dataset.a === prefs.get().accent; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
  }
  paintAccent();

  const ORDER = ["none", "gen", "vip"];
  function paintTier(animate) {
    const tier = liveTier();                     // 會員過期了就是非會員：上面的卡片、這一排、下面那句話要講同一件事
    tierSeg.style.setProperty("--i", String(ORDER.indexOf(tier)));
    for (const b of tierSeg.querySelectorAll("button")) { const on = b.dataset.t === tier; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    tierNote.textContent = `現在用「${TIERS[tier].name}」看：${TIERS[tier].rule}。`;
    mount(passHost, Pass());
    mount(tiles, Tiles());
    if (animate) { glint(passHost.firstElementChild); bump(tierNote); }
  }
  const switchTier = (t) => { if (t !== liveTier()) { setTier(t); paintTier(true); toast(`已切換成${TIERS[t].name}（示範）`, { icon: "swap" }); } };

  function openPrivacy() {
    openSheet({
      title: "隱私權政策",
      body: html`<div class="notice notice-need">${icon("info")}<span>這是設計預覽版。正式的隱私權政策條文，會在送審 App Store 之前補上。</span></div>
        <p class="t-body">現在的示範版不會把你的資料傳到任何地方：購物車、訂單、會員資料都只存在這台裝置上。</p>
        <p class="t-body">正式版會在這裡說清楚四件事：</p>
        <ul class="col g3">${[["user", "收集什麼", "LINE 名稱、收件人、手機、取貨門市、訂單內容。"], ["truck", "拿來做什麼", "出貨、對帳、客服聯絡，不會賣給別人。"], ["clock", "保存多久", "訂單資料依法保存，之後刪除。"], ["trash", "怎麼刪除", "在「我的 → 刪除帳號」就能刪掉帳號和資料。"]]
          .map(([ic, a, b]) => html`<li class="sb-rule"><span class="mono mono-sm">${icon(ic, "ic-sm")}</span><span class="col g1 grow"><span class="t-name">${a}</span><span class="t-caption t-2">${b}</span></span></li>`)}</ul>`,
    });
  }

  async function deleteAccount() {
    const ok = await confirmSheet({ title: "刪除帳號？",
      text: "正式版會永久刪除你的帳號、訂單紀錄和會員資料，不能復原。現在是示範：只會清掉這台裝置上的購物車、訂單和會員資料，然後回到入口。", yes: "刪除帳號", no: "先不要" });
    if (!ok) return;
    resetSession();
    toast("已刪除這台裝置上的資料（示範）", { icon: "trash" });
    openApp("launcher");
  }

  const row = (ic, title, text, go, extra) => html`<button class="list-row" type="button" @click=${go}><span class="mono mono-sm">${icon(ic, "ic-sm")}</span>
    <span class="grow col"><span class="t-name">${title}</span>${text ? html`<span class="t-micro t-2">${text}</span>` : null}</span>${extra || icon("chev-r", "ic-sm chev")}</button>`;

  const el = Screen({
    root: true, brand: true, title: "我的", className: "sb sb-big sb-me",
    right: html`<button class="icon-btn" type="button" aria-label="客服 LINE" @click=${() => openLine()}>${icon("chat")}</button>`,
    body: html`
      <header class="section sb-title fx-rise"><h1 class="t-display">我的</h1></header>
      <div class="section fx-rise" style="--i:1" ref=${(n) => { passHost = n; }}></div>
      <div class="section fx-rise" style="--i:2" ref=${(n) => { tiles = n; }}></div>
      <div class="section fx-rise" style="--i:3">
        <h2 class="t-heading">設定</h2>
        <section class="card card-pad col g4">
          <div class="row between g3"><span class="t-name">外觀</span><span class="t-micro t-2">點了馬上換主色</span></div>
          ${swatches}
        </section>
        <section class="card card-pad col g4 sb-demo">
          <div class="row between g3"><span class="t-name">切換身分</span><span class="badge badge-need">${icon("eye")}示範用</span></div>
          <div class="seg" role="group" aria-label="示範：切換會員身分" style="--n:3" ref=${(n) => { tierSeg = n; }}>
            <i class="seg-thumb"></i>
            ${ORDER.map((t) => html`<button type="button" data-t=${t} @click=${() => switchTier(t)}>${TIERS[t].name}</button>`)}
          </div>
          <p class="t-micro t-2" ref=${(n) => { tierNote = n; }}></p>
        </section>
        <div class="card list">
          ${row("chat", "客服 LINE", "有問題直接問我們", () => openLine())}
          ${row("bell", "到貨通知", "貨到 7-11 時提醒你", () => toast("通知要安裝版才有", { icon: "bell" }), html`<span class="badge badge-mute">安裝版才有</span>`)}
          ${row("shield", "隱私權政策", "", openPrivacy)}
          ${row("trash", "刪除帳號", "", deleteAccount)}
          ${row("logout", "回到入口", "換去看老闆的調度台", () => openApp("launcher"))}
        </div>
        <p class="t-micro t-2 t-center">ZOARÉ app 設計預覽・商品是真的，訂單和會員是示範資料</p>
      </div>`,
  });
  paintTier(false);

  // 訂單數字有變（付款對到了、出貨了）就更新捷徑；不整頁重畫
  const shape = () => { const s = session.get(); return listOrders().map((o) => o.status).join() + s.user.tier + s.user.until + s.user.credit.length; };
  let seen = shape();
  el.onDestroy = session.subscribe(() => { if (shape() !== seen && el.isConnected) { seen = shape(); paintTier(false); } });
  return el;
}
