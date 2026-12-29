// 客人版 — 許願：想要的商品這裡沒有，跟我們說。
// 先問兩件事（老闆 12/24）：大概想批幾個、預計什麼時候訂。這兩題排在最前面，沒填送不出去；再問想要什麼。連結和照片可以不放。
// 上面切「我要許願／我的許願」：我們回覆了會通知他（LINE，或 app 裡的通知），回來這裡看得到回覆；上架了可以直接點去那個商品。

import { html, mount } from "../core/dom.js";
import { ownerNow } from "../core/store.js";
import { icon } from "../core/icons.js";
import { mdTw, rel } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, shake, reduced } from "../core/motion.js";
import { tidy } from "../core/number.js";
import { No } from "../core/print.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { getItem } from "../data/catalog.js";
import { session, isLive } from "../data/session.js";
import { wishes, listWishes, sendWish, dropWish, readWishes, unreadWishes, wishPic } from "../data/wish.js";
import { WISH_ZONES, WISH_FROM, WISH_WHEN, WISH_LIMIT, WISH_QUICK, checkWish, qtyAsk, stateOf, isOpen, whereText, planText, hostOf } from "../data/wishrules.js";
import { pickPhoto } from "../seller/photo.js";
import { openLineSheet } from "./home.js";
import { openItem } from "./parts.js";
import { paintZone } from "./topbar.js";

const blank = (zone = "jp") => ({ zone, from: "jp", text: "", qty: "", when: "", link: "", pic: "", rid: "" });
let draft = null, draftOf = "";            // 寫到一半先去看別的再回來，字還在（送出去就清掉；換人登入也清掉）
const applied = new WeakSet();             // 進這一頁時帶的區（從某一區、某個連結來）只套一次：之後他自己改了區，畫面重畫、看完別頁再回來，都不會被改回去
export const newRid = () => (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, "").slice(0, 14).padEnd(12, "0");
/** 多久以前：六小時內說「2 小時前」，再久就寫日期 */
export const ago = (t, now = Date.now()) => (now - t < 6 * 3600e3 ? rel(t, now) : mdTw(t));

/** 表單和清單上的字 */
export const WISH_SAY = {
  lead: ["想要的商品這裡沒有？", "跟我們說，找到了就通知你。"], zone: "哪一區的商品？", from: "想從哪一國買？", qty: ["例如 30", "抓個大概就好，不是下單，之後可以改。"],
  when: ["預計什麼時候訂？", "知道數量和時間，我們才好跟廠商談。"], text: ["想要什麼商品？", "品名、IP、款式、顏色，知道多少寫多少"], link: ["參考連結（可以不填）", "貼商品的網址", "在別的網站、IG 看到的，把網址貼過來最清楚。"],
  pic: ["照片（可以不放）", "有截圖或照片，我們找得比較準。"], demo: "設計預覽：許願只存在這台裝置，不會真的送出。", none: ["還沒有許願", "想要的商品這裡沒有？跟我們說，找到了就通知你。"],
  foot: `最多留 ${WISH_LIMIT.kept} 個。還在等回覆的最多 ${WISH_LIMIT.open} 個，一天可以許 ${WISH_LIMIT.perDay} 個。`,
};
export const wishDone = (live) => (live ? "收到了，有消息會通知你" : "收到了（示範：只存在這台裝置）");
/** 一個許願要怎麼寫。said＝我們的回覆（還在等就是 null）、item 上架了可以去看的商品、ask 可以用 LINE 說要訂、drop 拿掉之前要問的話 */
export function wishView(w) {
  const st = stateOf(w), item = w.pid ? getItem(w.pid) : null, open = isOpen(w);
  return {
    st, item, open, src: wishPic(w), where: `${whereText(w)}・${ago(w.at)}`, plan: planText(w), host: w.link ? hostOf(w.link) || "連結" : "",
    said: open && !w.reply ? null : { head: `ZOARÉ 回覆${w.rat ? `・${mdTw(w.rat)}` : ""}`, text: w.reply || (w.st === "none" ? "這個我們找不到貨源，抱歉沒幫上忙。" : w.st === "listed" ? "已經上架了。" : "找到了，用 LINE 問我們細節。") },
    ask: w.st === "found" || (w.st === "listed" && !item) ? { title: "用 LINE 跟我們說", lead: "要訂、想改數量，或是還有問題，直接跟我們說。", message: `我許願的「${w.text.slice(0, 60)}」${w.qty ? `，大概 ${w.qty} 個` : ""}：`, zone: w.zone } : null,
    drop: { title: "拿掉這個許願？", text: open ? "拿掉之後我們就不會幫你找這個商品了。" : "拿掉之後這裡就看不到這一則回覆了。", yes: "拿掉", no: "留著" },
  };
}

/** 許願附的一小張照片；讀不到就不放（不留破圖） */
const Photo = (src, cls) => html`<span class=${`ws-pic ${cls}`}><img src=${src} alt="" loading="lazy" decoding="async" draggable="false" @error=${(e) => { e.currentTarget.parentElement.hidden = true; }}></span>`;

export default function WishScreen({ params = {} } = {}) {
  const live = isLive(), who = ownerNow();
  if (!draft || draftOf !== who) { draft = blank(); draftOf = who; }
  const d = draft;
  const zoneIn = WISH_ZONES.some((z) => z[0] === params.zone) ? params.zone : "";
  const writing = !!(d.text.trim() || d.qty || d.when || d.link || d.pic), fresh = !applied.has(params);
  applied.add(params);
  if (zoneIn) { if (fresh && d.zone !== zoneIn) { d.zone = zoneIn; d.rid = ""; } }      // 區換了＝內容改了：算新的一次送出
  else if (!writing) d.zone = WISH_ZONES.some((z) => z[0] === session.get().line) ? session.get().line : "jp";
  if (typeof params.q === "string" && params.q.trim() && !d.text) d.text = [...params.q.trim()].slice(0, WISH_LIMIT.text).join("");
  // 先看哪一邊：指定的照指定；從某一區、某個找不到的字進來，或寫到一半的，看表單；有新回覆還沒看的，先看回覆
  let tab = params.tab === "mine" || (params.tab !== "new" && !zoneIn && !params.q && !writing && unreadWishes().length) ? "mine" : "new";
  let sending = false, el, qtyLabel, qtyInput, quickEl;
  const fields = {};

  /* ---------- 一題 ---------- */
  /** 這一題答好了沒（答好的，題號變成黑底） */
  const DONE = {
    zone: () => true,
    qty: () => /^[1-9]\d{0,3}$/.test(String(d.qty)),
    when: () => !!d.when,
    text: () => d.text.replace(/\s/g, "").length >= 2,
  };
  const paintDone = () => { for (const k of Object.keys(DONE)) fields[k].box.classList.toggle("is-done", DONE[k]()); };
  /** 內容改過：算新的一次送出，題號跟著變 */
  const touched = (key) => { d.rid = ""; if (key) fields[key].clear(); paintDone(); };
  /** 把一題登記起來。say(字)：換下面那句話；clear()：改過了，紅框拿掉；fail(字)：沒填好，框起來、捲到中間、晃一下 */
  const wire = (key, box, hintEl, hint) => {
    const say = (text) => { hintEl.textContent = text; hintEl.hidden = !text; };
    const now = () => (typeof hint === "function" ? hint() : hint);
    fields[key] = {
      box, say,
      clear: () => { if (box.classList.contains("is-error")) { box.classList.remove("is-error"); say(now()); } },
      fail: (text) => {
        box.classList.add("is-error"); say(text);
        const sc = el.scrollEl, r = box.getBoundingClientRect(), o = sc.getBoundingClientRect();
        sc.scrollTo({ top: Math.max(0, sc.scrollTop + r.top - o.top - (o.height - r.height) / 2), behavior: reduced() ? "auto" : "smooth" });
        shake(box);
        const input = box.querySelector("input, textarea");
        if (input) input.focus({ preventScroll: true });
      },
    };
    say(now());
    return box;
  };
  /** 一題的外框：題號（一定要答的才有）、題目、內容、下面一句話（hint 可以是函式：每次重算，像「12／200 個字」） */
  const Field = (key, label, body, hint = "", { forId = "", no = 0, ref } = {}) => {
    let hintEl;
    const name = html`${no ? No(no) : null}<span ref=${(x) => { if (ref) ref(x); }}>${label}</span>`;
    const box = html`<div class="field ws-q" data-q=${key}>${forId ? html`<label for=${forId}>${name}</label>` : html`<span class="field-label" id=${`ws-l-${key}`}>${name}</span>`}
      ${body}<p class="field-hint" id=${`ws-h-${key}`} ref=${(x) => { hintEl = x; }}></p></div>`;
    return wire(key, box, hintEl, hint);
  };
  /** 一排選一個的籌碼 */
  const Picks = (key, pairs, get, set) => {
    const host = html`<div class="chips" role="group" aria-labelledby=${`ws-l-${key}`}></div>`;
    const paint = () => mount(host, pairs.map(([id, name]) => html`<button class=${`chip ${get() === id ? "is-on" : ""}`} type="button" aria-pressed=${String(get() === id)}
      @click=${() => { set(id); touched(key); paint(); }}>${name}</button>`));
    paint();
    return host;
  };

  /* ---------- 1 哪一區（代購多問哪一國） ---------- */
  const zoneSeg = html`<div class="seg" role="group" aria-labelledby="ws-l-zone" style=${`--n:${WISH_ZONES.length}`}><i class="seg-thumb"></i>
    ${WISH_ZONES.map(([id, name]) => html`<button type="button" data-z=${id} @click=${() => { if (d.zone !== id) { d.zone = id; showZone(true); touched("qty"); } }}>${name}</button>`)}</div>`;
  const zoneBox = Field("zone", WISH_SAY.zone, zoneSeg, "", { no: 1 });
  const fromBox = Field("from", WISH_SAY.from, Picks("from", WISH_FROM, () => d.from, (id) => { d.from = id; }));
  function showZone(moved) {
    paintZone(el, d.zone);
    zoneSeg.style.setProperty("--i", String(WISH_ZONES.findIndex((z) => z[0] === d.zone)));
    for (const b of zoneSeg.querySelectorAll("button")) { const on = b.dataset.z === d.zone; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    fromBox.hidden = d.zone !== "daigou";
    qtyLabel.textContent = qtyAsk(d.zone);
    paintQuick();
    if (moved) bump(qtyLabel);
  }

  /* ---------- 2 大概幾個（一定要填） ---------- */
  const paintQuick = () => mount(quickEl, WISH_QUICK[d.zone].map((n) => html`<button class=${`chip ${Number(d.qty) === n ? "is-on" : ""}`} type="button" aria-pressed=${String(Number(d.qty) === n)}
    @click=${() => { d.qty = String(n); qtyInput.value = d.qty; touched("qty"); paintQuick(); bump(qtyInput); }}>${n} 個</button>`));
  const qtyBox = Field("qty", qtyAsk(d.zone), html`<div class="input-affix ws-qty"><input class="input" id="ws-qty" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder=${WISH_SAY.qty[0]} value=${d.qty} aria-describedby="ws-h-qty"
      ref=${(x) => { qtyInput = x; }} @input=${(e) => { d.qty = tidy(e.currentTarget, { max: 4, last: d.qty }); touched("qty"); paintQuick(); }}><span class="affix">個</span></div>
    <div class="chips" role="group" aria-label="常見的數量" ref=${(x) => { quickEl = x; }}></div>`, WISH_SAY.qty[1], { forId: "ws-qty", no: 2, ref: (x) => { qtyLabel = x; } });

  /* ---------- 3 什麼時候訂（一定要選） ---------- */
  const whenBox = Field("when", WISH_SAY.when[0], Picks("when", WISH_WHEN, () => d.when, (id) => { d.when = id; }), WISH_SAY.when[1], { no: 3 });

  /* ---------- 4 想要什麼 ---------- */
  const textHint = () => `${[...d.text].length}／${WISH_LIMIT.text} 個字`;
  const textBox = Field("text", WISH_SAY.text[0], html`<textarea class="textarea" id="ws-text" rows="3" maxlength=${WISH_LIMIT.text} enterkeyhint="done" placeholder=${WISH_SAY.text[1]} aria-describedby="ws-h-text"
    ref=${(x) => { x.value = d.text; }} @input=${(e) => { d.text = e.currentTarget.value; touched("text"); fields.text.say(textHint()); }}></textarea>`, textHint, { forId: "ws-text", no: 4 });

  /* ---------- 連結、照片（可以不放） ---------- */
  const linkBox = Field("link", WISH_SAY.link[0], html`<input class="input" id="ws-link" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" enterkeyhint="done" placeholder=${WISH_SAY.link[1]} value=${d.link} aria-describedby="ws-h-link"
    @input=${(e) => { d.link = e.currentTarget.value; touched("link"); }}>`, WISH_SAY.link[2], { forId: "ws-link" });
  const picHost = html`<div class="ws-photo"></div>`;
  function paintPic() {
    mount(picHost, html`${d.pic ? Photo(d.pic, "is-lg") : html`<span class="ws-pic is-lg" aria-hidden="true">${icon("image")}</span>`}
      <div class="col g2 grow"><button class="btn btn-soft" type="button" @click=${(e) => {
        const b = e.currentTarget;
        pickPhoto("item", { busy: (on) => { b.disabled = on; picHost.classList.toggle("is-busy", on); }, done: (url) => { d.pic = url; touched(); paintPic(); bump(picHost.firstElementChild); }, fail: (why) => toast(why, { icon: "alert", ms: 3600 }) });
      }}>${icon("camera")}${d.pic ? "換一張" : "選照片"}</button>
      ${d.pic ? html`<button class="btn btn-plain" type="button" @click=${() => { d.pic = ""; touched(); paintPic(); }}>不用照片</button>` : html`<span class="t-caption t-2">${WISH_SAY.pic[1]}</span>`}</div>`);
  }
  const picBox = html`<div class="field ws-q" data-q="pic"><span class="field-label"><span>${WISH_SAY.pic[0]}</span></span>${picHost}</div>`;

  /* ---------- 送出 ---------- */
  async function send() {
    if (sending) return;
    const c = checkWish(d);
    if (!c.ok) { if (fields[c.field]) fields[c.field].fail(c.error); return; }
    sending = true; paintCta();
    if (!d.rid) d.rid = newRid();
    try {
      await sendWish({ ...d });
      draft = blank(d.zone); draft.from = d.from; draftOf = who;
      toast(wishDone(live), { icon: "check", ms: 3600 });
      nav.replace("wish", { tab: "mine" });
    } catch (e) {
      sending = false; paintCta();
      if (e.field && fields[e.field]) fields[e.field].fail(e.message);
      else toast(e.known ? e.message : "沒有送出去，請再試一次", { icon: "alert", ms: 4600 });
    }
  }

  /* ---------- 我的許願 ---------- */
  function Card(w) {
    const v = wishView(w), { st, item, src } = v;
    const drop = async () => {
      if (!(await confirmSheet(v.drop))) return;
      try { await dropWish(w.id); toast("拿掉了", { icon: "trash" }); } catch (e) { toast(e.known ? e.message : "沒有拿掉，請再試一次", { icon: "alert" }); }
    };
    return html`<article class=${`card ws-card ${st.good ? "is-good" : ""}`} data-wish=${w.id}>
      <div class="row between g3"><span class=${`badge ${st.good ? "badge-need" : ""}`}>${st.label}</span><span class="t-micro t-2">${v.where}</span></div>
      <div class="row g4 ws-what">${src ? Photo(src, "") : null}
        <div class="col g1 grow"><b class="ws-text">${w.text}</b><span class="t-caption t-2">${v.plan}</span>
          ${w.link ? html`<a class="ws-link t-caption" href=${w.link} target="_blank" rel="noopener noreferrer">${icon("link")}<span class="clamp-1">${v.host}</span></a>` : null}</div></div>
      ${v.said ? html`<div class="ws-reply"><b class="t-micro">${v.said.head}</b><p class="t-body">${v.said.text}</p></div>` : null}
      <div class="row g3 ws-acts">
        ${item ? html`<button class="btn btn-soft" type="button" @click=${() => openItem(item)}>${icon("arrow-r")}去看商品</button>` : null}
        ${v.ask ? html`<button class="btn btn-soft" type="button" @click=${() => openLineSheet(v.ask)}>${icon("chat")}用 LINE 說要訂</button>` : null}
        ${v.open ? html`<p class="t-caption t-2 grow">${st.say}</p>` : null}
        <button class="btn btn-plain" type="button" aria-label=${`拿掉許願：${w.text.slice(0, 20)}`} @click=${drop}>拿掉</button>
      </div></article>`;
  }
  const mineEl = html`<section class="section part ws-mine"></section>`;
  function paintMine() {
    const list = listWishes();
    mount(mineEl, list.length ? html`<div class="col ws-list">${list.map(Card)}</div>
        <p class="t-caption t-2">${WISH_SAY.foot}</p>`
      : html`<div class="empty">${icon("star")}<p class="t-title">${WISH_SAY.none[0]}</p><p class="t-caption">${WISH_SAY.none[1]}</p></div>`);
  }

  /* ---------- 切換 ---------- */
  const tabsEl = html`<div class="seg ws-tabs" role="group" aria-label="許願" style="--n:2"></div>`;
  const formEl = html`<div class="ws-form">
    <section class="section part">
      ${zoneBox}
      ${fromBox}
      ${qtyBox}
      ${whenBox}
    </section>
    <section class="section part">
      ${textBox}
      ${linkBox}
      ${picBox}
      ${live ? null : html`<p class="t-micro t-2">${WISH_SAY.demo}</p>`}
    </section>
  </div>`;
  const ctaBtn = html`<button class="btn btn-primary btn-lg" type="button" @click=${() => (tab === "mine" ? show("new") : send())}>送出許願</button>`;
  function paintTabs() {
    const n = listWishes().length, fresh = unreadWishes().length;
    mount(tabsEl, html`<i class="seg-thumb"></i>
      <button type="button" class=${tab === "new" ? "is-on" : ""} aria-pressed=${String(tab === "new")} @click=${() => show("new")}>我要許願</button>
      <button type="button" class=${tab === "mine" ? "is-on" : ""} aria-pressed=${String(tab === "mine")} @click=${() => show("mine")}>我的許願${n ? `（${n}）` : ""}${fresh && tab !== "mine" ? html`<i class="ws-dot" role="img" aria-label="有新回覆"></i>` : null}</button>`);
    tabsEl.style.setProperty("--i", tab === "new" ? "0" : "1");
  }
  function paintCta() {
    ctaBtn.disabled = sending;
    ctaBtn.textContent = tab === "mine" ? "再許一個願" : sending ? "送出中…" : "送出許願";
  }
  function show(next, jump = true) {
    tab = next;
    formEl.hidden = tab !== "new"; mineEl.hidden = tab !== "mine";
    paintTabs(); paintCta();
    if (tab === "mine") { paintMine(); readWishes(); }
    if (jump) el.scrollEl.scrollTo({ top: 0 });
  }

  el = Screen({
    title: "許願", back: true, pg: "zone", className: "sb sb-wish",
    sub: html`<b>${WISH_SAY.lead[0]}</b><br>${WISH_SAY.lead[1]}`,
    mast: tabsEl,
    body: html`${formEl}${mineEl}`,
    cta: ctaBtn,
  });
  showZone(false); paintPic(); paintDone();
  show(tab, false);
  // 回覆進來了（自己更新、或老闆剛回）：清單和上面的數字跟著變
  const off = wishes.subscribe(() => { if (!el.isConnected) return; paintTabs(); if (tab === "mine") { paintMine(); readWishes(); } });
  el.onDestroy = off;
  return el;
}
