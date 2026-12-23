// 調度台 — 總覽：一打開就知道「哪些事等你、哪些在跑、哪裡卡住」。
// 這一頁會跟著示範時間一直更新，但不會整頁重畫：每一塊只在自己的資料變了才換；
// 卡片換位置會滑過去、不見了會淡出，所以畫面不會閃，捲到哪裡也不會跑掉。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp, flyTo, glint, reduced } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, tree, inbox, clockNow, getTask, setPlaying, toggleSkill } from "../data/console.js";
import { effectName } from "../data/dispatch.js";
import { chiefName } from "../data/crew.js";
import { floorOf } from "../data/floor.js";
import { BotFace, ChiefFace } from "./botface.js";
import { TeamStrip, TeamLine, FaceOf } from "./team.js";
import { viewsOf, LevelBadge, clockText, when, follow, TASK_STATE } from "./view.js";
import { UsageStrip, DigestCard } from "./usage.js";
import { NeedCard, needKey, needSig, sortNeeds, syncList, paint, patchLive, needShop, dayWord, clockAt, setText } from "./inbox.js";

const DAY = 86400000;
let shown = null;        // 上次畫面上的四個數字：回到這頁時從上次的數字接著跳，不會每次都從 0 開始
let feedOpen = false;    // 動態有沒有展開看更多

const TILES = [
  { key: "running", label: "進行中", tone: "t-action" },
  { key: "waiting", label: "等你", tone: "t-need" },
  { key: "stuck", label: "卡住", tone: "t-warn" },
  { key: "doneToday", label: "今天完成", tone: "t-ok" },
];
/** 技能的種類 → 小圖示 */
const SKILL_ICON = { ask: "chat", auto: "bolt", time: "clock", mute: "bell", prefer: "wand", note: "book" };
/** 動態的種類 → 時間軸上那顆點的樣子 */
const FEED_CLS = { need: "is-need", done: "is-done", stuck: "is-stuck", skill: "is-skill" };

/** 照時間打招呼 */
function greet(now) {
  const h = new Date(now).getHours();
  return h < 5 ? "夜深了" : h < 11 ? "早安" : h < 14 ? "午安" : h < 18 ? "下午好" : "晚安";
}

/** 調度員現在在忙什麼（一句話） */
function liveLine(sum, playing) {
  if (!playing) return `${chiefName()}先停在這裡（示範時間暫停中）`;
  const busy = sum.running + sum.queued;
  return busy ? `${chiefName()}在線・正在分配 ${busy} 件事` : `${chiefName()}在線・目前沒有事情在排隊`;
}

/** 進行中的事：正在跑的排前面，再來是排隊中、暫停中 */
function movingViews() {
  const rank = { running: 0, queued: 1, paused: 2 };
  return viewsOf().filter((v) => v.state in rank)
    .sort((a, b) => rank[a.state] - rank[b.state] || a.level.localeCompare(b.level) || (a.due || 0) - (b.due || 0));
}

/** 接下來排好時間要做的事：固定排程的下一次＋指定時間才做的那一站 */
function upcoming(now) {
  const s = desk.get();
  const rows = [];
  const taken = new Set();
  for (const t of s.tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t.state)) continue;
    const x = t.steps.find((st) => st.state !== "done" && st.notBefore && st.notBefore > now);
    if (!x) continue;
    rows.push({ id: `${t.id}/${x.id}`, at: x.notBefore, title: t.title, sub: t.recur?.text || "你指定的時間", mods: [x.module], taskId: t.id, ask: !!x.gate && !x.approved });
    if (t.from) taken.add(`${t.from}@${x.notBefore}`);
  }
  for (const r of s.recurring) {
    if (r.on && !taken.has(`${r.id}@${r.next}`)) rows.push({ id: r.id, at: r.next, title: r.title, sub: r.cron, mods: r.modules || [] });
  }
  return rows.sort((a, b) => a.at - b.at).slice(0, 5);
}

/** 幾天前學到的 */
function learnedText(at, now) {
  const d = Math.floor((now - at) / DAY);
  return d < 1 ? `${when(at, now)}學到` : `${d} 天前學到`;
}

export default function OverviewScreen() {
  let deck, dotsEl, clearEl, crewHost, needCount, headEl, greetEl, liveEl, liveDot, chip, chipText, chipIco, inboxBtn, runHost, runCount, runEmpty, nextHost, nextTitle, skillHost, feedHost, feedMore;
  const nums = {};
  let settle = 0, raf = 0, wasPlaying = null;
  let live = false;      // 畫面放上去、數字跳完之後才開始「有變就彈一下」

  /* ---------------------------------------------------------------- 等你處理（橫向滑的大卡） */

  const gap = () => parseFloat(getComputedStyle(deck).columnGap) || 12;
  const slides = () => [...deck.children].filter((c) => !c.__gone);
  const page = () => Math.max(0, Math.min(slides().length - 1, Math.round(deck.scrollLeft / ((slides()[0]?.offsetWidth || 1) + gap()))));
  function goTo(i) {
    const list = slides();
    const to = list[Math.max(0, Math.min(list.length - 1, i))];
    if (to) deck.scrollTo({ left: to.offsetLeft - parseFloat(getComputedStyle(deck).paddingLeft), behavior: reduced() ? "auto" : "smooth" });
  }
  function markDot() {
    const i = page();
    [...dotsEl.children].forEach((d, k) => { d.classList.toggle("is-on", k === i); if (k === i) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current"); });
  }

  /** 同意的那一下：舉手的那個 bot 飛到「進行中」那格，表示這件事接著往下走了 */
  function flyToRunning(card) {
    const tile = nums.running?.closest(".ov-tile");
    const dev = document.getElementById("device");
    if (!tile || !dev || tile.getBoundingClientRect().top > dev.getBoundingClientRect().bottom - 96) return;
    flyTo(card.querySelector(".bf"), tile);
  }

  function drawNeed() {
    const items = sortNeeds(inbox());
    const n = items.length;
    setText(headEl.previousSibling, n ? "有 " : "現在");
    setText(headEl, n ? `${n} 件事` : "不用你出手");
    setText(headEl.nextSibling, n ? "等你處理" : "");
    if (needCount.textContent !== String(n)) { needCount.textContent = String(n); bump(needCount); }
    needCount.hidden = !n;
    const count = inboxBtn.querySelector(".count");
    if (count.textContent !== String(n)) { count.textContent = String(n); bump(count); }
    count.hidden = !n;
    inboxBtn.setAttribute("aria-label", n ? `等你處理 ${n} 件` : "等你處理");
    deck.classList.toggle("is-single", n === 1);
    syncList(deck, items, {
      key: needKey,
      sig: (it) => needSig(it),
      render: (it) => NeedCard(it, { before: flyToRunning }),
      wrap: () => html`<div class="ov-slide"></div>`,
    });
    deck.hidden = !n;
    clearEl.hidden = !!n;
    paint(dotsEl, String(n), () => (n > 1 ? items.map((_, i) => html`<button class="ov-dot" type="button" aria-label=${`第 ${i + 1} 張，共 ${n} 張`} @click=${() => goTo(i)}><i></i></button>`) : null));
    dotsEl.hidden = n < 2;
    markDot();
  }

  /* ---------------------------------------------------------------- 四個數字 */

  function drawTiles(sum) {
    for (const t of TILES) {
      const node = nums[t.key];
      const n = sum[t.key];
      node.classList.toggle("is-zero", !n);         // 0 就不用上色，免得看起來像有事
      if (!live || shown[t.key] === n) continue;
      node.textContent = String(n);
      bump(node);
      if (t.key === "doneToday" && n > shown[t.key]) glint(node.closest(".ov-tile"));
    }
    if (live) shown = { ...sum };
  }

  function openTile(key) {
    if (key === "running") { runHost.closest(".section").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }); return; }
    if (key === "waiting") { nav.push("inbox", { only: "approve" }); return; }
    if (key === "stuck") { nav.push("inbox", { only: "stuck" }); return; }
    const day0 = new Date(clockNow()).setHours(0, 0, 0, 0);
    const rows = viewsOf({ state: "done" }).filter((v) => (getTask(v.id)?.doneAt || 0) >= day0);
    openSheet({
      title: `今天完成 ${rows.length} 件`,
      body: rows.length
        ? html`<div class="list card-flat">${rows.map((v) => html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: v.id })}>
            <span class="station is-done">${icon("check", "ic-xs")}</span>
            <span class="col grow"><span class="t-name clamp-1">${v.title}</span><span class="t-caption t-2 num">${clockAt(getTask(v.id).doneAt)} 做完</span></span>
            ${icon("chev-r", "ic-sm chev")}
          </button>`)}</div>`
        : html`<div class="empty">${icon("clock")}<p class="t-title">今天還沒有做完的事</p><p class="t-caption">做完的會出現在這裡。</p></div>`,
    });
  }

  /* ---------------------------------------------------------------- 進行中 */

  function RunCard(v) {
    const st = TASK_STATE[v.state] || TASK_STATE.queued;
    const cur = getTask(v.id)?.steps.find((s) => s.state === "run");
    return html`<button class="card ov-run ${st.cls}" type="button" @click=${() => nav.push("task", { id: v.id })}>
      <span class="row g2 ov-run-top">
        ${v.recur ? html`<span class="badge badge-mute">${icon("clock")}${v.recur}</span>` : LevelBadge(v.level)}
        <span class="ov-state">${st.label}</span>
        <span class="grow"></span>
        <span class="t-caption t-2 num nowrap" data-eta=${v.id}>${v.etaText}</span>
      </span>
      <span class="t-name ov-run-title clamp-2">${v.title}</span>
      ${TeamStrip(v)}
      ${TeamLine(v)}
      <span class="t-caption t-2 clamp-1" data-now=${v.id}>${v.nowText}</span>
      ${cur ? html`<span class="progress is-live ov-bar" data-run=${`${cur.start},${cur.end}`} style="--v:0"><i></i></span>` : null}
    </button>`;
  }

  function drawRunning() {
    const list = movingViews();
    const running = list.filter((v) => v.state === "running").length;
    if (runCount.textContent !== String(running)) { runCount.textContent = String(running); bump(runCount); }
    runCount.hidden = !running;
    runEmpty.hidden = list.length > 0;
    syncList(runHost, list, {
      key: (v) => v.id,
      sig: (v) => JSON.stringify([v.state, v.level, v.title, v.recur, v.steps.map((s) => s.module + s.state)]),
      render: RunCard,
      wrap: () => html`<div class="ov-run-item"></div>`,
      onChange(box, v, before) {            // 剛往前走的那一站彈一下
        for (const s of v.steps) {
          const old = before.steps.find((x) => x.id === s.id);
          if (old && old.state !== s.state) bump(box.querySelector(`[data-step="${s.id}"]`));
        }
      },
    });
  }

  /* ---------------------------------------------------------------- bot 區的入口：現在誰在做事 */

  function drawCrew() {
    const { zones, counts: c } = floorOf(desk.get(), { now: clockNow() });
    const out = [...zones.work, ...zones.wait, ...zones.stuck];
    const rest = [c.wait && `${c.wait} 個等你`, c.stuck && `${c.stuck} 個卡住`, `${c.idle} 個待命`].filter(Boolean).join("・");
    paint(crewHost, JSON.stringify([chiefName(), out.map((b) => [b.id, b.zone, b.name, b.color]), rest]), () => html`<button class="card-glass glass ov-crew" type="button" aria-label=${`${c.work} 個 bot 正在做，${rest}。點一下看每個 bot 在做什麼`} @click=${() => nav.tab("bots", { view: "work" })}>
      ${ChiefFace({ size: "sm", state: c.work ? "work" : "idle" })}
      <span class="col grow"><span class="t-title"><b class="num t-action">${c.work}</b> 個 bot 正在做</span><span class="t-caption t-2 clamp-1">${rest}</span></span>
      <span class="cx-faces" aria-hidden="true">${out.slice(0, 3).map((b) => BotFace(b, { state: b.zone, size: "xs" }))}</span>
      ${icon("chev-r", "ic-sm chev")}
    </button>`);
  }

  /* ---------------------------------------------------------------- 接下來的排程 */

  function drawNext() {
    const now = clockNow();
    const rows = upcoming(now);
    setText(nextTitle, rows.some((r) => dayWord(r.at, now) === "今天") ? "今天接下來的排程" : "接下來的排程");
    paint(nextHost, JSON.stringify(rows.map((r) => [r.id, r.at, r.title, r.sub, r.ask, dayWord(r.at, now)])), () => (rows.length
      ? html`<div class="card list">${rows.map((r) => html`<button class="list-row ov-next" type="button" @click=${() => (r.taskId ? nav.push("task", { id: r.taskId }) : nav.tab("schedule"))}>
          <span class="col ov-next-time"><b class="num t-title">${hm(r.at)}</b><span class="t-micro t-2">${dayWord(r.at, now)}</span></span>
          <span class="col grow">
            <span class="t-name clamp-1">${r.title}</span>
            <span class="t-caption t-2 clamp-1">${r.sub}${r.ask ? html`<span class="ov-ask">${icon("lock", "ic-xs")}做之前會先問你</span>` : null}</span>
          </span>
          <span class="cx-faces" aria-hidden="true">${r.mods.slice(0, 2).map((m) => FaceOf(m, { state: "idle", size: "xs" }))}${r.mods.length > 2 ? html`<b class="t-micro t-2 num">+${r.mods.length - 2}</b>` : null}</span>
        </button>`)}</div>`
      : html`<div class="card empty">${icon("calendar")}<p class="t-title">還沒有排程</p><p class="t-caption">交代時說「每天九點…」，${chiefName()}就會固定幫你做。</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>`));
  }

  /* ---------------------------------------------------------------- 最近學會的技能 */

  function drawSkills() {
    const now = clockNow();
    const list = [...desk.get().skills].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
    paint(skillHost, JSON.stringify(list.map((k) => [k.id, k.name, k.raw, k.effect, k.uses])), () => (list.length
      ? html`<div class="card list">${list.map((k) => {
          const row = html`<div class="list-row ov-skill ${k.on === false ? "is-off" : ""}">
            <button class="ov-skill-main" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>
              <span class="ov-skill-ico">${icon(SKILL_ICON[k.effect] || "sparkle", "ic-sm")}</span>
              <span class="col grow">
                <span class="t-name clamp-1">${k.name}</span>
                <span class="t-caption t-2 clamp-1">你說：「${k.raw}」</span>
                <span class="row g2 ov-skill-meta"><span class="badge badge-action">${effectName(k)}</span><span class="t-micro t-2 clamp-1">${learnedText(k.at, now)}・用過 ${k.uses || 0} 次</span></span>
              </span>
            </button>
            <label class="switch"><input type="checkbox" checked=${k.on !== false} aria-label=${`技能「${k.name}」`} @change=${(e) => {
              toggleSkill(k.id);
              row.classList.toggle("is-off", !e.target.checked);
              toast(e.target.checked ? "技能打開了，之後的事會照做" : "技能先關掉，之後的事不會套用", { icon: e.target.checked ? "check" : "pause" });
            }}><i></i></label>
          </div>`;
          return row;
        })}</div>`
      : html`<div class="card empty">${icon("sparkle")}<p class="t-title">還沒有學到技能</p><p class="t-caption">交代時說一句「以後都…」，${chiefName()}就會記住，之後自動照做。</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>去交代</button></div>`));
  }

  /* ---------------------------------------------------------------- 動態 */

  function FeedRow(f) {
    const [head, ...rest] = String(f.text).split("：");
    const text = html`<span class="t-caption ov-feed-text">${rest.length ? html`<b>${head}</b>：${rest.join("：")}` : head}</span>`;
    const time = html`<span class="t-micro t-2 num" data-rel=${f.at}>${when(f.at)}</span>`;
    return f.taskId && getTask(f.taskId)
      ? html`<button class="ov-feed-row" type="button" @click=${() => nav.push("task", { id: f.taskId })}><span class="col grow">${text}${time}</span>${icon("chev-r", "ic-sm chev")}</button>`
      : html`<div class="ov-feed-row"><span class="col grow">${text}${time}</span></div>`;
  }

  function drawFeed() {
    const all = desk.get().feed;
    const list = all.slice(0, feedOpen ? 20 : 5);
    feedHost.hidden = !list.length;
    feedHost.nextElementSibling.hidden = !!list.length;
    syncList(feedHost, list, {
      key: (f) => f.id,
      sig: (f) => `${f.text}|${f.taskId && getTask(f.taskId) ? 1 : 0}`,
      render: FeedRow,
      wrap: (f) => html`<li class=${FEED_CLS[f.kind] || ""}></li>`,
    });
    feedMore.hidden = all.length <= 5;
    setText(feedMore.firstElementChild, feedOpen ? "收起來" : "看更多動態");
    feedMore.classList.toggle("is-open", feedOpen);
  }

  /* ---------------------------------------------------------------- 最上面：問候、調度員、示範時間 */

  function drawHero(sum) {
    const { playing } = desk.get();
    setText(greetEl, `${greet(clockNow())}，老闆`);
    setText(liveEl, liveLine(sum, playing));
    if (playing !== wasPlaying) {
      wasPlaying = playing;
      liveDot.className = `dot ${playing ? "dot-run is-live" : "dot-wait"}`;
      chip.setAttribute("aria-pressed", String(!playing));
      setText(chipText, playing ? "示範・時間加速中" : "示範・時間暫停中");
      chipIco.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"));
    }
  }

  function draw() {
    const sum = tree().summary;
    drawHero(sum);
    drawNeed();
    drawTiles(sum);
    drawCrew();
    drawRunning();
    drawNext();
    drawSkills();
    drawFeed();
    patchLive(el);
  }

  /* ---------------------------------------------------------------- 版面 */

  const start = shown || { running: 0, waiting: 0, stuck: 0, doneToday: 0 };
  const el = Screen({
    brand: true,
    root: true,
    className: "ov",
    right: html`<button class="icon-btn" type="button" aria-label="等你處理" ref=${(x) => { inboxBtn = x; }} @click=${() => nav.push("inbox")}>${icon("inbox")}<b class="count" hidden></b></button>
      <button class="icon-btn" type="button" aria-label="設定" @click=${() => nav.push("cset")}>${icon("sliders")}</button>`,
    body: html`
      <header class="section ov-hero fx-stagger">
        <h1 class="t-display"><span ref=${(x) => { greetEl = x; }}></span><br><span class="ov-head">有 <span class="t-grad" ref=${(x) => { headEl = x; }}></span>等你處理</span></h1>
        <p class="ov-live"><i class="dot" ref=${(x) => { liveDot = x; }}></i><span aria-live="polite" ref=${(x) => { liveEl = x; }}></span></p>
        <div><button class="chip is-glass ov-demo" type="button" ref=${(x) => { chip = x; }} @click=${() => setPlaying(!desk.get().playing)}>
          <span ref=${(x) => { chipText = x; }}></span><b class="num" data-clock>${clockText()}</b><span class="ov-demo-ico" ref=${(x) => { chipIco = x; }}></span>
        </button></div>
      </header>

      <section class="section ov-need" aria-label="等你處理">
        <div class="cx-head">
          <h2 class="t-heading">等你處理<b class="cx-count is-need num" hidden ref=${(x) => { needCount = x; }}></b></h2>
          <button class="btn btn-plain" type="button" @click=${() => nav.push("inbox")}>看全部${icon("chev-r")}</button>
        </div>
        <div class="hscroll cx-list ov-deck fx-stagger" tabindex="0" role="group" aria-roledescription="可以左右滑的卡片" aria-label="等你處理的事"
          ref=${(x) => { deck = x; }}
          @scroll=${() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(markDot); }}
          @keydown=${(e) => { if (e.target !== deck) return; if (e.key === "ArrowRight") { e.preventDefault(); goTo(page() + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); goTo(page() - 1); } }}></div>
        <div class="ov-dots" ref=${(x) => { dotsEl = x; }}></div>
        <div class="card-glass glass ov-clear" hidden ref=${(x) => { clearEl = x; }}>
          <span class="ov-clear-ico">${icon("check")}</span>
          <span class="col grow"><span class="t-title">都處理完了</span><span class="t-caption t-2">有需要你決定的事，${chiefName()}才會來找你。</span></span>
        </div>
      </section>

      <section class="section" aria-label="現在的狀況">
        <div class="grid-4 fx-stagger">
          ${TILES.map((t) => html`<button class="card kpi ov-tile" type="button" @click=${() => openTile(t.key)}>
            <b class="kpi-num ${t.tone}" ref=${(x) => { nums[t.key] = x; }}>${start[t.key]}</b><span class="kpi-label">${t.label}</span>
          </button>`)}
        </div>
        <div ref=${(x) => { crewHost = x; }}></div>
      </section>

      <section class="section" aria-label="AI 用量">${DigestCard()}${UsageStrip()}</section>
      <section class="section" aria-label="進行中">
        <div class="cx-head">
          <h2 class="t-heading">進行中<b class="cx-count num" hidden ref=${(x) => { runCount = x; }}></b></h2>
          <button class="btn btn-plain" type="button" @click=${() => nav.tab("tree")}>看樹狀圖${icon("chev-r")}</button>
        </div>
        <div class="cx-list ov-runs fx-stagger" ref=${(x) => { runHost = x; }}></div>
        <div class="card empty" hidden ref=${(x) => { runEmpty = x; }}>${icon("sparkle")}<p class="t-title">現在沒有事情在跑</p><p class="t-caption">說一句話，${chiefName()}就會派 bot 去做。</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>
      </section>

      <section class="section" aria-label="接下來的排程">
        <div class="cx-head">
          <h2 class="t-heading" ref=${(x) => { nextTitle = x; }}>接下來的排程</h2>
          <button class="btn btn-plain" type="button" @click=${() => nav.tab("schedule")}>全部排程${icon("chev-r")}</button>
        </div>
        <div class="fx-rise" ref=${(x) => { nextHost = x; }}></div>
      </section>

      <section class="section" aria-label="最近學會的技能">
        <div class="cx-head">
          <h2 class="t-heading">最近學會的技能</h2>
          <button class="btn btn-plain" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>全部技能${icon("chev-r")}</button>
        </div>
        <div class="fx-rise" ref=${(x) => { skillHost = x; }}></div>
      </section>

      <section class="section" aria-label="動態">
        <div class="cx-head"><h2 class="t-heading">動態</h2></div>
        <ol class="timeline cx-list ov-feed" ref=${(x) => { feedHost = x; }}></ol>
        <div class="card empty" hidden>${icon("bell")}<p class="t-title">還沒有動態</p><p class="t-caption">事情一有進展，就會出現在這裡。</p></div>
        <button class="btn btn-plain ov-more" type="button" ref=${(x) => { feedMore = x; }} @click=${() => { feedOpen = !feedOpen; drawFeed(); patchLive(el); }}><span></span>${icon("chev-d")}</button>
      </section>`,
  });

  needShop(() => { if (el.isConnected) drawNeed(); });
  draw();

  el.onShow = () => {
    const sum = tree().summary;
    for (const t of TILES) countUp(nums[t.key], sum[t.key], { from: start[t.key] });
    shown = { ...sum };
    live = true;
    // 進度條從 0 長出來；進場動畫播完就拿掉，之後卡片換位置才不會又閃一次
    requestAnimationFrame(() => requestAnimationFrame(() => patchLive(el)));
    settle = setTimeout(() => { for (const h of el.querySelectorAll(".fx-stagger")) h.classList.remove("fx-stagger"); }, 900);
  };
  el.onDestroy = () => { clearTimeout(settle); cancelAnimationFrame(raf); };

  return follow(el, { onClock: () => { drawHero(tree().summary); patchLive(el); } }, draw);
}
