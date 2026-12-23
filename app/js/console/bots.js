// 調度台 — 機器人區：上面是「待命區」（每個機器人一個固定座位），下面是「出動中」
// （工作中／等你同意／卡住了／排隊等上場）。交代一件事之後，被調度員點到名的機器人
// 會從座位跳到下面開始工作；做完跳回座位。同時有幾個在做，一眼就看得到。
// 資料在 data/floor.js（floorOf）；這個檔只管畫和動。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { reduced, retrigger, countUp } from "../core/motion.js";
import { desk, clockNow, getTask, setPlaying, toggleModule } from "../data/console.js";
import { floorOf, crewOf, rollCall, pctOf, OUT_ZONES, ZONES } from "../data/floor.js";
import { ModuleMono, follow, clockText, getModule } from "./view.js";

let usedLaunch = null;          // 「剛交代完，來看機器人出動」只播一次
const isOut = (zone) => OUT_ZONES.includes(zone);
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

/** 機器人的樣子：字章＋頭上的天線。zone 決定天線的燈 */
function Ava(b, zone = b.zone, cls = "") {
  return html`<span class="bt-ava is-${zone} ${cls}" data-ava=${b.id} aria-hidden="true">${ModuleMono(b.id, "", { deco: true })}</span>`;
}

export default function BotsScreen({ params }) {
  const launchId = params?.launch && params !== usedLaunch ? params.launch : null;
  if (launchId) usedLaunch = params;
  let floor = floorOf(desk.get(), { now: clockNow() });
  let callId = launchId;         // 剛交代的那件事（上面多一塊「調度員點了誰」）
  let host, countEl, headTail, lineEl, orb, chipText, chipIco, callHost;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /* ---------------------------------------------------------------- 待命區 */

  function Seat(b, k) {
    const away = isOut(b.zone);
    const say = away ? `${b.name}，出動中：${ZONES[b.zone].label}。點一下看它在做什麼` : b.zone === "off" ? `${b.name}，關著${b.held ? `，有 ${b.held} 站在等它` : ""}。點一下看設定` : `${b.name}，待命中。點一下看它會做什麼`;
    return html`<button class="bt-seat is-${away ? "away" : b.zone}" type="button" data-seat=${b.id} style=${`--k:${k % 7}`} aria-label=${say} @click=${() => onSeat(b.id)}>
      ${away ? html`<span class="bt-hole is-${b.zone}" aria-hidden="true"><i></i></span>` : Ava(b)}
      <span class="bt-seat-name">${b.name}</span>
    </button>`;
  }

  function Bay(f) {
    const c = f.counts;
    return html`<div class="bt-bay card-glass glass">
      <div class="bt-bay-head">
        <h2 class="t-title">待命區<b class="cx-count num">${c.idle}</b></h2>
        <span class="t-micro t-2">${c.out ? `${c.out} 個出動中，座位先空著` : "交代一件事，被點名的就出動"}</span>
      </div>
      <div class="bt-seats">${f.bots.map(Seat)}</div>
      <div class="bt-bay-foot">
        <p class="bt-legend" aria-hidden="true"><span><i class="dot dot-ok"></i>待命</span><span><i class="dot dot-run"></i>出動</span>${c.off ? html`<span><i class="dot dot-wait"></i>關著 ${c.off}</span>` : null}</p>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("modules")}>開關與技能${icon("chev-r")}</button>
      </div>
    </div>`;
  }

  /* ---------------------------------------------------------------- 出動中 */

  const moreTag = (b) => (b.more ? html`<span class="bt-more num">後面還 ${b.more} 站</span>` : null);

  /** 工作中的機器人：一張小卡，進度條跟著時間長 */
  function Tile(b) {
    const j = b.job;
    return html`<button class="bt-tile card" type="button" data-bot=${b.id} data-zone="work" aria-label=${`${b.name}正在做：${j.title}。${j.note}。點一下看這件事`} @click=${() => nav.push("task", { id: j.taskId })}>
      <span class="bt-tile-top">${Ava(b)}<span class="bt-tile-name"><span class="t-name t-strong clamp-1">${b.name}</span><span class="t-micro">${j.text}</span></span></span>
      <span class="t-caption clamp-2 bt-tile-job">${j.title}</span>
      <span class="progress is-live" aria-hidden="true" style=${`--v:${j.pct}`} data-start=${j.start} data-end=${j.end}><i></i></span>
      <span class="bt-tile-foot"><span class="t-micro num">${j.note}</span>${moreTag(b)}</span>
    </button>`;
  }

  /** 等你同意、卡住了、排隊等上場：一列一個 */
  function Row(b) {
    const j = b.job;
    const z = b.zone;
    const go = z === "next" ? () => nav.push("task", { id: j.taskId }) : () => nav.push("inbox");
    const tail = z === "wait" ? "去同意" : z === "stuck" ? "去看看" : "";
    const say = z === "wait" ? `${b.name}在等你同意：${j.gateText}。${j.title}。點一下去同意` : z === "stuck" ? `${b.name}卡住了：${j.note}。${j.title}。點一下去看` : `${b.name}排隊等上場：${j.note}。${j.title}`;
    return html`<button class="bt-row card is-${z}" type="button" data-bot=${b.id} data-zone=${z} aria-label=${say} @click=${go}>
      ${Ava(b, z, z === "next" ? "bt-ava-sm" : "")}
      <span class="bt-row-main">
        <span class="row g3"><span class="t-name t-strong nowrap">${b.name}</span>${j.hard ? html`<span class="cc-gate is-hot">不能反悔</span>` : null}${moreTag(b)}</span>
        <span class="t-caption clamp-1">${j.title}</span>
        <span class="t-micro clamp-1 bt-row-note">${j.note}</span>
      </span>
      ${tail ? html`<span class="bt-row-go">${tail}${icon("chev-r")}</span>` : icon("chev-r", "chev")}
    </button>`;
  }

  function Zone(z, list) {
    if (!list.length) return null;
    const dot = { work: "dot-run is-live", wait: "dot-need", stuck: "dot-warn", next: "dot-wait" }[z];
    return html`<div class="bt-zone" data-zone-box=${z}>
      <div class="bt-zone-head"><h3 class="t-name t-strong"><i class="dot ${dot}"></i>${ZONES[z].label}</h3><b class="cx-count num ${z === "wait" ? "is-need" : ""}">${list.length}</b><span class="t-micro">${z === "work" && list.length > 1 ? `${list.length} 個同時在做` : ZONES[z].hint}</span></div>
      ${z === "work" ? html`<div class="bt-tiles">${list.map(Tile)}</div>` : html`<div class="bt-rows">${list.map(Row)}</div>`}
    </div>`;
  }

  function Out(f) {
    if (!f.counts.out) {
      return html`<div class="bt-rest card-glass glass">
        <span class="bt-rest-ico">${icon("check")}</span>
        <div class="col grow g1"><p class="t-name t-strong">現在沒有事在跑</p><p class="t-caption t-2">到「交代」說一句話，被點名的機器人就會從上面跳下來開始做。</p></div>
      </div>`;
    }
    return OUT_ZONES.map((z) => Zone(z, f.zones[z]));
  }

  /** 剛交代的那件事：調度員點了誰的名（照順序） */
  function Call() {
    const t = callId ? getTask(callId) : null;
    if (!t || t.state === "draft" || t.state === "cancelled") return null;
    const crew = crewOf(t);
    return html`<div class="bt-call card-glass glass fx-pop" role="status">
      <p class="cc-kicker">${icon("sparkle", "ic-xs")}調度員剛派出去</p>
      <p class="t-name t-strong clamp-2">${t.title}</p>
      <p class="bt-call-crew" aria-label=${`派給：${crew.map((c) => c.name).join("、")}`}>${crew.map((c, i) => [i ? icon("arrow-r", "ic-xs") : null, html`<span class="bt-call-bot">${ModuleMono(c.id, "", { deco: true })}${c.name}</span>`])}</p>
      <p class="t-caption t-2">${rollCall(t)}</p>
    </div>`;
  }

  /* ---------------------------------------------------------------- 畫與動 */

  function paintHead(f, animate) {
    const c = f.counts;
    if (animate) countUp(countEl, c.out, { from: Number(countEl.textContent) || 0, ms: 420 }); else setText(countEl, String(c.out));
    setText(headTail, c.out ? " 個機器人出動中" : " 個出動，大家都在待命");
    setText(lineEl, c.out ? f.line.replace(/^.*?：/, "") : "交代一件事，被點名的機器人就會跳出去開始做。");
    const playing = desk.get().playing;
    setText(chipText, playing ? "示範・時間加速中" : "示範・時間暫停中");
    chipIco.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"));
  }

  function paint(f) {
    mount(host, html`
      <section class="section" aria-label="待命區">${Bay(f)}</section>
      <section class="section bt-out" aria-label="出動中的機器人">
        <div class="cx-head"><h2 class="t-heading">出動中<b class="cx-count num">${f.counts.out}</b></h2>
          <button class="btn btn-plain" type="button" @click=${() => nav.tab("tree")}>看樹狀圖${icon("chev-r")}</button></div>
        ${Out(f)}
      </section>`);
  }

  const seatEl = (id) => host.querySelector(`[data-seat="${id}"]`);
  const cardEl = (id) => host.querySelector(`[data-bot="${id}"]`);
  const avaOf = (node) => node?.querySelector(".bt-ava, .bt-hole") || null;

  /** 一個機器人從 from（畫面上的位置）跳到 toNode 的位置。做完呼叫 done */
  function hop(bot, zone, fromRect, toNode, done) {
    const dev = document.getElementById("device");
    const to = toNode?.getBoundingClientRect();
    if (!dev || !to || !to.width || !fromRect?.width || reduced() || document.hidden) { done?.(); return; }
    const db = dev.getBoundingClientRect();
    const ghost = html`<span class="bt-fly">${Ava(bot, zone)}</span>`;
    Object.assign(ghost.style, { left: `${fromRect.left - db.left}px`, top: `${fromRect.top - db.top}px`, width: `${fromRect.width}px`, height: `${fromRect.height}px` });
    dev.append(ghost);
    const dx = to.left - fromRect.left, dy = to.top - fromRect.top;
    const s = to.width / fromRect.width;
    const lift = Math.min(64, 28 + Math.abs(dy) * 0.12);
    const anim = ghost.animate([
      { transform: "translate(0, 0) scale(1)", offset: 0 },
      { transform: `translate(0, ${-lift * 0.5}px) scale(1.12, .9)`, offset: 0.14 },
      { transform: `translate(${dx * 0.35}px, ${Math.min(0, dy * 0.3) - lift}px) scale(1.2)`, offset: 0.48 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, offset: 1 },
    ], { duration: Math.round(Math.min(820, 480 + Math.hypot(dx, dy) * 0.5)), easing: "cubic-bezier(.3, .6, .3, 1)" });
    anim.finished.catch(() => {}).then(() => { ghost.remove(); done?.(); });
  }

  /** 讓 ids 這幾個機器人從座位跳到下面的卡片（一個接一個）。交代完、或有新的事派下來時用 */
  function launch(ids, f, { delay = 0, gap = 150 } = {}) {
    ids.forEach((id, i) => {
      const b = f.bots.find((x) => x.id === id);
      const seat = seatEl(id), card = cardEl(id);
      if (!b || !seat || !card || reduced()) return;
      const hole = avaOf(seat), target = avaOf(card);
      // 出發前：座位上先看得到它，下面那張卡先藏著
      const stand = Ava(b, "idle");
      hole.replaceWith(stand);
      card.classList.add("is-arriving");
      later(() => {
        if (!seat.isConnected || !card.isConnected) { card.classList.remove("is-arriving"); return; }
        const from = stand.getBoundingClientRect();
        stand.replaceWith(hole);
        hop(b, b.zone, from, target, () => {
          card.classList.remove("is-arriving");
          if (card.isConnected) { retrigger(card, "is-new"); retrigger(target, "is-land"); }
        });
      }, delay + i * gap);
    });
    if (ids.length && !reduced()) { retrigger(orb, "is-calling"); }
  }

  /** 做完的機器人從原本那張卡的位置跳回座位 */
  function land(ids, f, rects) {
    ids.forEach((id, i) => {
      const b = f.bots.find((x) => x.id === id);
      const seat = seatEl(id);
      const from = rects.get(id);
      if (!b || !seat || !from || reduced()) return;
      const ava = avaOf(seat);
      ava.classList.add("is-ghosted");
      later(() => hop(b, b.zone, from, ava, () => { ava.classList.remove("is-ghosted"); if (ava.isConnected) retrigger(ava, "is-land"); }), i * 110);
    });
  }

  /** 資料變了：重畫，然後把「換了區」的機器人動給你看 */
  function sync() {
    const before = floor;
    const rects = new Map(), cards = new Map();
    for (const b of before.bots) {
      const card = cardEl(b.id);
      if (card) { cards.set(b.id, card.getBoundingClientRect()); const a = avaOf(card); if (a) rects.set(b.id, a.getBoundingClientRect()); }
    }
    floor = floorOf(desk.get(), { now: clockNow() });
    paint(floor);
    paintHead(floor, true);
    mount(callHost, Call());
    const was = new Map(before.bots.map((b) => [b.id, b.zone]));
    const leaving = floor.bots.filter((b) => isOut(b.zone) && !isOut(was.get(b.id))).map((b) => b.id);
    const back = floor.bots.filter((b) => !isOut(b.zone) && isOut(was.get(b.id))).map((b) => b.id);
    launch(leaving, floor);
    land(back, floor, rects);
    if (reduced()) return;
    // 還在外面、只是換了位置或換了區的：滑過去
    for (const b of floor.bots) {
      if (!isOut(b.zone) || !isOut(was.get(b.id))) continue;
      const card = cardEl(b.id), old = cards.get(b.id);
      if (!card || !old) continue;
      const now = card.getBoundingClientRect();
      const dx = old.left - now.left, dy = old.top - now.top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.22, 1, .36, 1)" });
      if (was.get(b.id) !== b.zone) retrigger(avaOf(card), "is-land");
    }
  }

  /** 只有時間在走：進度條跟著長、時鐘跟著跳 */
  function onClock(now) {
    for (const bar of host.querySelectorAll(".bt-tile .progress")) bar.style.setProperty("--v", String(pctOf({ start: Number(bar.dataset.start), end: Number(bar.dataset.end) }, now)));
    for (const n of el.querySelectorAll("[data-clock]")) setText(n, clockText(now));
  }

  /* ---------------------------------------------------------------- 點座位 */

  function onSeat(id) {
    const b = floor.bots.find((x) => x.id === id);
    if (!b) return;
    if (isOut(b.zone)) {
      const card = cardEl(id);
      if (card) { card.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "center" }); retrigger(card, "is-new"); }
      return;
    }
    BotSheet(b);
  }

  /** 待命／關著的機器人：它會做什麼、現在的狀態、開關 */
  function BotSheet(b) {
    const m = getModule(b.id);
    let s;
    const flip = () => {
      const wasOn = desk.get().modulesOn[b.id] !== false;
      toggleModule(b.id);
      s.close();
      toast(wasOn ? `「${b.name}」關掉了，先不派事給它` : `「${b.name}」打開了${b.held ? `，接著做排給它的 ${b.held} 站` : "，回到待命"}`, { icon: wasOn ? "pause" : "play" });
    };
    s = openSheet({
      title: `${b.name}機器人`,
      body: html`<div class="col g5">
        <div class="bt-card-top">${Ava(b)}<div class="col grow g1"><p class="t-title">${b.name}</p><p class="t-caption t-2">${m.desc}</p></div></div>
        <div class="bt-card-facts">
          <div><span class="t-micro t-2">現在</span><b class="t-name">${b.off ? "關著，不接事" : "待命中，隨時可以出動"}</b></div>
          <div><span class="t-micro t-2">做一次大約</span><b class="t-name num">${m.minutes} 分鐘</b></div>
        </div>
        ${b.off && b.held ? html`<p class="notice notice-need">${icon("alert")}<span>有 ${b.held} 站排給它，打開才會接著做。</span></p>` : null}
        ${m.gate ? html`<p class="t-caption t-2">${m.gate.hard ? `「${m.gate.text}」不能反悔，它每次都會先等你同意。` : `「${m.gate.text}」之前預設會先問你，可以用「以後都直接做」改掉。`}</p>` : null}
      </div>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${flip}>${b.off ? "打開" : "先關掉"}</button>
        <button class="btn btn-soft" type="button" @click=${() => { s.close(); nav.push("module", { id: b.id }); }}>看它的設定</button>`,
    });
  }

  /* ---------------------------------------------------------------- 版面 */

  const el = Screen({
    title: "機器人區",
    root: true,
    className: "bt",
    right: html`<button class="icon-btn" type="button" aria-label="機器人的開關與技能" @click=${() => nav.push("modules")}>${icon("sliders")}</button>`,
    body: html`
      <header class="section bt-hero fx-stagger">
        <div class="bt-who">
          <span class="cc-orb" ref=${(x) => { orb = x; }}>${icon("sparkle")}</span>
          <div class="col grow">
            <p class="t-over">調度員</p>
            <h2 class="t-h1"><span class="t-grad num bt-count" ref=${(x) => { countEl = x; }}>0</span><span ref=${(x) => { headTail = x; }}></span></h2>
          </div>
        </div>
        <p class="t-body bt-line" aria-live="polite" ref=${(x) => { lineEl = x; }}></p>
        <div><button class="chip is-glass ov-demo" type="button" @click=${() => { setPlaying(!desk.get().playing); paintHead(floor, false); }}>
          <span ref=${(x) => { chipText = x; }}></span><b class="num" data-clock>${clockText()}</b><span class="ov-demo-ico" ref=${(x) => { chipIco = x; }}></span>
        </button></div>
        <div ref=${(x) => { callHost = x; }}></div>
      </header>
      <div class="bt-host" ref=${(x) => { host = x; }}></div>`,
  });

  paint(floor);
  paintHead(floor, false);
  mount(callHost, Call());

  el.onShow = () => {
    if (!launchId) return;
    // 剛交代完：被點名的機器人從座位一個一個跳出去
    const t = getTask(launchId);
    const ids = t ? crewOf(t).map((c) => c.id).filter((id) => isOut(floor.bots.find((b) => b.id === id)?.zone) && floor.bots.find((b) => b.id === id)?.job?.taskId === launchId) : [];
    launch(ids, floor, { delay: 520, gap: 170 });
  };
  const prevDestroy = el.onDestroy;
  el.onDestroy = () => { for (const t of timers) clearTimeout(t); timers.clear(); prevDestroy?.(); };

  return follow(el, { onClock }, sync);
}
