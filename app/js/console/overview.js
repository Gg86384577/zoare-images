// 調度台 — 總覽：一打開就知道「哪些事等你、哪些在跑、哪裡卡住」。最上面一塊淡色說重點，下面全白、一段一段往下看。
// 這一頁會跟著示範時間一直更新，但不會整頁重畫：每一塊只在自己的資料變了才換；
// 換位置會滑過去、同意的蓋了章才滑走，所以畫面不會閃，捲到哪裡也不會跑掉。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp, reduced } from "../core/motion.js";
import { Stamp } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { offerApp } from "../core/getapp.js";
import { DeskInstall, DeskPush } from "./install.js";
import { pushNow } from "../core/push.js";
import { hints, hide } from "../data/hints.js";
import { openSheet } from "../core/sheet.js";
import { desk, tree, inbox, clockNow, getTask, setPlaying, isAuto, viewCtx } from "../data/console.js";
import { effectName, periodText, isOn, nextWork } from "../data/dispatch.js";
import { chiefName } from "../data/crew.js";
import { floorOf } from "../data/floor.js";
import { memory, listProjects, memoryCount } from "../data/memory.js";
import { BotFace, ChiefFace } from "./botface.js";
import { FaceOf } from "./team.js";
import { office, todoCount } from "../data/office.js";
import { viewsOf, clockText, when, follow, SimNote, isLive, flipSkill } from "./view.js";
import { JobLine } from "./treeview.js";
import { UsageStrip, DigestCard } from "./usage.js";
import { Folder, folderSig } from "./memo.js";
import { OfficeStrip } from "./office-ui.js";
import { NeedCard, needKey, needSig, sortNeeds, syncList, paint, patchLive, needShop, dayWord, setText, FeedRow, feedSig, OFF_MS } from "./inbox.js";
import { EveryLine, everyLine } from "./everyday.js";

const DAY = 86400000;
let shown = null;        // 上次畫面上的數字：回到這頁時從上次的數字接著跳，不會每次都從 0 開始
let feedOpen = false;    // 動態有沒有展開看更多

/** 三格狀況：圓點的顏色跟下面每件事的小標一樣 */
export const TILES = [
  { key: "running", cls: "is-run", label: "在做" },
  { key: "waiting", cls: "is-need", label: "等你" },
  { key: "stuck", cls: "is-stuck", label: "卡住" },
];
const COUNTED = [...TILES.map((t) => t.key), "doneToday"];

/** 收起來的那一列：縮掉再拿走，下面的東西不會跳一下 */
function leaveRow(row) {
  if (reduced()) { row.remove(); return; }
  row.style.height = `${row.offsetHeight}px`;
  row.classList.add("is-gone");
  requestAnimationFrame(() => { row.style.height = "0px"; });
  setTimeout(() => row.remove(), 300);
}

/** 照時間打招呼 */
export function greet(now) {
  const h = new Date(now).getHours();
  return h < 5 ? "夜深了" : h < 11 ? "早安" : h < 14 ? "午安" : h < 18 ? "下午好" : "晚安";
}

/** 調度員現在在忙什麼（一句話） */
export function liveLine(sum, playing) {
  if (!playing) return `${chiefName()}先停在這裡（示範時間暫停中）`;
  const busy = sum.running + sum.queued, on = isAuto() ? "自動執行中" : "在線";
  return busy ? `${chiefName()}${on}，正在分配 ${busy} 件事` : `${chiefName()}${on}，目前沒有事情在排隊`;
}

/** 進行中的事：正在跑的排前面，再來是排隊中、暫停中 */
export function movingViews() {
  const rank = { running: 0, queued: 1, paused: 2 };
  return viewsOf().filter((v) => v.state in rank)
    .sort((a, b) => rank[a.state] - rank[b.state] || a.level.localeCompare(b.level) || (a.due || 0) - (b.due || 0));
}

/** 接下來排好時間要做的事：固定排程的下一次＋指定時間才做的那一站 */
export function upcoming(now) {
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
    if (r.rule?.kind === "often") continue;               // 一天好幾次的不排進時刻表，上面有一列寫今天自己做了幾次
    if (r.on && !taken.has(`${r.id}@${r.next}`)) rows.push({ id: r.id, at: nextWork(r, s.skills).at, title: r.title, sub: r.rule?.until ? `${r.cron.replace(/（[^）]*）$/, "")}・到 ${md(r.rule.until - 1)} 為止` : r.cron, mods: r.modules || [] });
  }
  return rows.sort((a, b) => a.at - b.at).slice(0, 5);
}

/** 幾天前學到的 */
function learnedText(at, now) {
  const d = Math.floor((now - at) / DAY);
  return d < 1 ? `${when(at, now)}學到` : `${d} 天前學到`;
}

/** 最上面那句話：有事等你就把件數放大；bot 沒事但客人的訂單有事，就說後台幾件；都沒有才說不用管 */
export function sayOf(n, running) {
  const s = office.get(), m = n || todoCount(s.data);
  return { n: m, text: n ? "件事等你處理" : m ? "件在後台等你" : !s.key ? "先連上你的後台" : !s.data && !s.err ? "看一下有沒有新單" : running ? "都在跑，不用管" : "現在不用你出手" };
}
/** 現在誰在做事：一排臉（放不下的寫「+N 還有」）、幾個等你、幾個待命 */
export function crewOf() {
  const { zones, counts: c } = floorOf(desk.get(), viewCtx());
  const out = [...zones.work, ...zones.wait, ...zones.stuck], most = out.length > 6 ? 5 : 6;
  return { title: `${c.work} 個 bot 正在做`, rest: [c.wait && `${c.wait} 個等你`, c.stuck && `${c.stuck} 個卡住`, `${c.idle} 個待命`].filter(Boolean).join("　"), bots: out.slice(0, most), more: Math.max(0, out.length - most), out };
}
export const nextTitleOf = (rows, now) => (rows.some((r) => dayWord(r.at, now) === "今天") ? "今天接下來的排程" : "接下來的排程");
export const nextSub = (r) => `${r.sub}${r.ask ? "・做之前先問你" : ""}`;
export const memorySay = (c = memoryCount()) => `${c.projects} 個專案、${c.notes} 件記住的事，所有 AI 共用`;
/** 最近學會的技能：前三個、每個下面那行小字 */
export const freshSkills = () => [...desk.get().skills].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
export const skillSay = (k, now) => `${effectName(k)}・${periodText(k) || `${learnedText(k.at, now)}，用過 ${k.uses || 0} 次`}`;
/** 今天做完的事 */
export function doneToday() {
  const day0 = new Date(clockNow()).setHours(0, 0, 0, 0);
  return viewsOf({ state: "done" }).filter((v) => (getTask(v.id)?.doneAt || 0) >= day0).map((v) => ({ id: v.id, title: v.title, at: hm(getTask(v.id).doneAt) }));
}
/** 正式版第一次打開、還沒交代過任何事：不要一整排「還沒有…」，只留一張「說一句話」 */
export function isBare() {
  const s = desk.get(), c = memoryCount();
  return isLive && !s.tasks.length && !s.skills.length && !s.recurring.length && !c.projects && !c.notes;
}
/** 還沒有東西的時候寫什麼 */
export const EMPTY = {
  first: () => ["還沒交代過事情", `說一句話，${chiefName()}就會挑 bot、排順序、分輕重緩急，走到哪一站都看得到。`],
  running: () => ["現在沒有事情在跑", `說一句話，${chiefName()}就會派 bot 去做。`],
  next: () => ["還沒有排程", `交代時說「每天九點…」，${chiefName()}就會固定幫你做。`],
  skills: () => ["還沒有學到技能", `交代時說一句「以後都…」，${chiefName()}就會記住，之後自動照做。`],
  feed: () => "還沒有動態。事情一有進展，就會出現在這裡。",
  done: () => ["今天還沒有做完的事", "做完的會出現在這裡。"],
};

export default function OverviewScreen() {
  let firstEl, needEl, deck, dotsEl, crewHost, sayEl, greetEl, liveEl, clockBtn, clockIco, clockSay, chiefHost, inboxBtn, runHost, runCount, runEmpty, nextHost, nextTitle, memHost, memSay, skillHost, feedHost, feedMore;
  const nums = {};
  let settle = 0, lift = 0, raf = 0, wasPlaying = null;
  let live = false;      // 畫面放上去、數字跳完之後才開始「有變就彈一下」

  /* ---------------------------------------------------------------- 等你處理（左右滑的卡片） */

  const gap = () => parseFloat(getComputedStyle(deck).columnGap) || 12;
  const slides = () => [...deck.children].filter((c) => !c.__gone);
  const page = () => Math.max(0, Math.min(slides().length - 1, Math.round(deck.scrollLeft / ((slides()[0]?.offsetWidth || 1) + gap()))));
  function goTo(i) {
    const list = slides();
    const to = list[Math.max(0, Math.min(list.length - 1, i))];
    if (to) deck.scrollTo({ left: to.offsetLeft - parseFloat(getComputedStyle(deck).paddingLeft), behavior: reduced() ? "auto" : "smooth" });
  }
  /** 下面那排點：亮的是現在這一張。整排是一顆按鈕，點了看下一張，到底再回第一張 */
  function markDot() {
    const btn = dotsEl.firstElementChild, i = page(), all = btn ? [...btn.querySelectorAll("i")] : [];
    all.forEach((d, k) => d.classList.toggle("is-on", k === i));
    btn?.setAttribute("aria-label", `第 ${i + 1} 張，共 ${all.length} 張，看下一張`);
  }

  function drawSay(n, running) {
    const { n: m, text: say } = sayOf(n, running);
    paint(sayEl, `${m}/${say}`, () => html`${m ? html`<b class="fat ov-n">${m}</b>` : null}<span class="ov-w">${say}</span>`);
    if (live && m && sayEl.__n !== m) bump(sayEl.querySelector(".ov-n"));
    sayEl.__n = m;
  }

  function drawNeed(sum = tree().summary) {
    const items = sortNeeds(inbox());
    const n = items.length;
    drawSay(n, sum.running);
    const count = inboxBtn.querySelector(".count");
    if (count.textContent !== String(n)) { count.textContent = String(n); bump(count); }
    count.hidden = !n;
    inboxBtn.setAttribute("aria-label", n ? `等你處理 ${n} 件` : "等你處理");
    // 最後一張同意了：先把位置留著，等它蓋完章、滑出去再收
    const last = !n && !needEl.hidden && live && slides().length;
    if (last) deck.style.minHeight = `${deck.offsetHeight}px`;
    deck.classList.toggle("is-single", n === 1);
    syncList(deck, items, {
      key: needKey,
      sig: (it) => needSig(it),
      render: (it) => NeedCard(it),
      wrap: () => html`<div class="ov-slide"></div>`,
    });
    clearTimeout(lift);
    const tidy = () => { deck.style.minHeight = ""; needEl.hidden = !n; };
    if (last) lift = setTimeout(tidy, reduced() ? 0 : OFF_MS); else tidy();
    paint(dotsEl, String(n), () => (n > 1 ? html`<button class="ov-dots" type="button" @click=${() => goTo((page() + 1) % n)}><span class="dots">${items.map(() => html`<i></i>`)}</span></button>` : null));
    markDot();
  }

  /* ---------------------------------------------------------------- 三格狀況 */

  function drawTiles(sum) {
    if (!live) return;
    for (const key of COUNTED) {
      if (shown[key] === sum[key]) continue;
      nums[key].textContent = String(sum[key]);
      bump(nums[key]);
    }
    shown = { ...sum };
  }

  function openTile(key) {
    if (key === "running") { runHost.closest("section").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }); return; }
    if (key === "waiting") { nav.push("inbox", { only: "approve" }); return; }
    if (key === "stuck") { nav.push("inbox", { only: "stuck" }); return; }
    const rows = doneToday();
    openSheet({
      title: `今天完成 ${rows.length} 件`,
      body: rows.length
        ? html`<div class="list">${rows.map((v) => html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: v.id })}>
            <span class="ov-at fat">${v.at}</span>
            <span class="t-title clamp-2 grow">${v.title}</span>
            ${Stamp("完成", { size: "sm" })}
          </button>`)}</div>`
        : html`<div class="empty"><p class="t-title">${EMPTY.done()[0]}</p><p class="t-caption">${EMPTY.done()[1]}</p></div>`,
    });
  }

  /* ---------------------------------------------------------------- 進行中：跟樹狀圖一樣的一行 */

  const RunRow = (v) => html`<button class="tv-main" type="button" @click=${() => nav.push("task", { id: v.id })}>${JobLine(v)}</button>`;

  function drawRunning() {
    const list = movingViews();
    const running = list.filter((v) => v.state === "running").length;
    if (runCount.textContent !== String(running)) { runCount.textContent = String(running); bump(runCount); }
    runCount.hidden = !running;
    runEmpty.hidden = list.length > 0;
    syncList(runHost, list, {
      key: (v) => v.id,
      sig: (v) => JSON.stringify([v.state, v.level, v.title, v.recur, v.steps.map((s) => s.module + s.state)]),
      render: RunRow,
      wrap: () => html`<div class="tv-task"></div>`,
      onChange(box, v, before) {            // 剛往前走的那一站彈一下
        for (const s of v.steps) {
          const old = before.steps.find((x) => x.id === s.id);
          if (old && old.state !== s.state) bump(box.querySelector(`[data-seg="${s.id}"]`));
        }
      },
    });
  }

  /* ---------------------------------------------------------------- 現在誰在做事：一排臉，點了去 bot 那一頁 */

  function drawCrew() {
    const { title, rest, bots, more, out } = crewOf();
    paint(crewHost, JSON.stringify([out.map((b) => [b.id, b.zone, b.name, b.color, b.look, b.mat, b.pic]), rest]), () => html`<button class="soft-box ov-crew" type="button" aria-label=${`${title}，${rest}。點一下看每個 bot 在做什麼`} @click=${() => nav.tab("bots", { view: "work" })}>
      <span class="ov-crew-top"><span class="col grow"><b class="t-title">${title}</b><span class="t-caption t-2">${rest}</span></span>${icon("chev-r", "ic-sm")}</span>
      ${out.length ? html`<span class="ov-crew-row" aria-hidden="true">${bots.map((b) => html`<span class="ov-cf">${BotFace(b, { state: b.zone, size: "" })}<span class="clamp-1">${b.name}</span></span>`)}${more ? html`<span class="ov-cf"><b class="num">+${more}</b><span>還有</span></span>` : null}</span>` : null}
    </button>`);
  }

  /* ---------------------------------------------------------------- 接下來：一張時刻表 */

  function drawNext() {
    const now = clockNow(), daily = everyLine(now);
    const rows = upcoming(now);
    setText(nextTitle, nextTitleOf(rows, now));
    paint(nextHost, JSON.stringify([daily, rows.map((r) => [r.id, r.at, r.title, r.sub, r.ask, dayWord(r.at, now)])]), () => (rows.length || daily.on
      ? html`<div class="list">${EveryLine(daily)}${rows.map((r) => html`<button class="list-row ov-next" type="button" @click=${() => (r.taskId ? nav.push("task", { id: r.taskId }) : nav.tab("schedule"))}>
          <span class="ov-next-time"><b class="num">${hm(r.at)}</b><span class="t-micro t-2">${dayWord(r.at, now)}</span></span>
          <span class="col grow">
            <b class="t-name clamp-1">${r.title}</b>
            <span class="t-caption t-2 clamp-1">${nextSub(r)}</span>
          </span>
          <span class="ov-next-face" aria-hidden="true">${r.mods[0] ? FaceOf(r.mods[0], { state: "idle" }) : null}</span>
        </button>`)}</div>`
      : html`<div class="empty"><p class="t-title">${EMPTY.next()[0]}</p><p class="t-caption">${EMPTY.next()[1]}</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>`));
  }

  /* ---------------------------------------------------------------- 專案與記憶：最近有動靜的兩個，像兩個資料夾 */

  function drawMemory() {
    const ps = listProjects().slice(0, 2);
    setText(memSay, memorySay());
    paint(memHost, folderSig(ps), () => ps.map((p) => Folder(p)));
    memHost.hidden = !ps.length;
  }

  /* ---------------------------------------------------------------- 最近學會的技能 */

  function drawSkills() {
    const now = clockNow();
    const list = freshSkills();
    paint(skillHost, JSON.stringify(list.map((k) => [k.id, k.name, k.raw, k.effect, k.from, k.until, k.uses])), () => (list.length
      ? html`<div class="list">${list.map((k) => {
          return html`<div class="list-row ov-skill" data-skill=${k.id}>
            <button class="col grow" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>
              <b class="t-name">${k.name}</b>
              <span class="t-caption t-2">${skillSay(k, now)}</span>
            </button>
            <label class="switch"><input type="checkbox" checked=${isOn(k)} aria-label=${`技能「${k.name}」`} @change=${(e) => flipSkill(k, e.currentTarget.checked)}><i></i></label>
          </div>`;
        })}</div>`
      : html`<div class="soft-box ov-none"><p class="t-title">${EMPTY.skills()[0]}</p><p class="t-caption t-2">${EMPTY.skills()[1]}</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>去交代</button></div>`));
  }

  /** 開關只改開關、不重畫：在別的地方改了、按了復原，這裡也跟著對 */
  function syncSwitches() {
    for (const row of skillHost.querySelectorAll("[data-skill]")) {
      const on = isOn(desk.get().skills.find((k) => k.id === row.dataset.skill)), sw = row.querySelector("input");
      row.classList.toggle("is-off", !on);
      if (sw.checked !== on) sw.checked = on;
    }
  }

  /* ---------------------------------------------------------------- 動態 */

  function drawFeed() {
    const all = desk.get().feed;
    const list = all.slice(0, feedOpen ? 20 : 5);
    feedHost.nextElementSibling.hidden = !!list.length;
    syncList(feedHost, list, {
      key: (f) => f.id,
      sig: feedSig,
      render: FeedRow,
      wrap: () => html`<li></li>`,
    });
    feedMore.hidden = all.length <= 5;
    setText(feedMore.firstElementChild, feedOpen ? "收起來" : "看更多動態");
    feedMore.classList.toggle("is-open", feedOpen);
  }

  /* ---------------------------------------------------------------- 最上面：問候、調度員、示範時間 */

  function drawHero(sum) {
    const { playing } = desk.get(), busy = sum.running > 0;
    setText(greetEl, `${greet(clockNow())}，老闆`);
    setText(liveEl, liveLine(sum, playing));
    paint(chiefHost, String(busy), () => ChiefFace({ state: busy ? "work" : "idle", size: "lg" }));
    if (playing !== wasPlaying) {
      wasPlaying = playing;
      setText(clockSay, playing ? "，快轉中，點一下暫停" : "，暫停中，點一下繼續");
      clockIco.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"));
    }
  }

  function drawBare() {
    const bare = isBare();
    firstEl.hidden = !bare;
    for (const x of el.querySelectorAll("[data-more]")) x.hidden = bare;
  }

  function draw() {
    const sum = tree().summary;
    drawBare();
    drawHero(sum);
    drawNeed(sum);
    drawTiles(sum);
    drawCrew();
    drawRunning();
    drawNext();
    drawMemory();
    drawSkills();
    syncSwitches();
    drawFeed();
    patchLive(el);
  }

  /* ---------------------------------------------------------------- 版面 */

  const start = shown || { running: 0, waiting: 0, stuck: 0, doneToday: 0 };
  const el = Screen({
    title: "總覽",
    mast: "own",
    pg: "cover",
    brand: true,
    root: true,
    className: "ov",
    right: html`<button class="icon-btn" type="button" aria-label="等你處理" ref=${(x) => { inboxBtn = x; }} @click=${() => nav.push("inbox")}>${icon("inbox")}<b class="count" hidden></b></button>
      <button class="icon-btn" type="button" aria-label="設定" @click=${() => nav.push("cset")}>${icon("sliders")}</button>`,
    body: html`
      <header class="mast pg-cover grain ov-hero">
        <div class="ov-hi"><span ref=${(x) => { greetEl = x; }}></span><button class="ov-clock" type="button" hidden=${isLive} ref=${(x) => { clockBtn = x; }} @click=${() => setPlaying(!desk.get().playing)}><span ref=${(x) => { clockIco = x; }}></span>示範時間 <b class="num" data-clock>${clockText()}</b><span class="sr-only" ref=${(x) => { clockSay = x; }}></span></button></div>
        <h1 class="ov-say fx-print" data-title ref=${(x) => { sayEl = x; }}></h1>
        <p class="ov-live" aria-live="polite" ref=${(x) => { liveEl = x; }}></p>
        <span class="ov-chief fx-place" ref=${(x) => { chiefHost = x; }}></span>
        <div class="cx-nums" role="group" aria-label="現在的狀況">${TILES.map((t) => html`<button class=${t.cls} type="button" @click=${() => openTile(t.key)}><b class="fat" ref=${(x) => { nums[t.key] = x; }}>${start[t.key]}</b><span>件${t.label}</span></button>`)}</div>
      </header>
      ${SimNote({ rest: true })}

      <section class="section part ov-need" aria-label="等你處理" ref=${(x) => { needEl = x; }}>
        ${SectionHead("等你處理", { more: "看全部", onMore: () => nav.push("inbox") })}
        <div class="hscroll cx-list ov-deck fx-stagger" tabindex="0" role="group" aria-roledescription="可以左右滑的卡片" aria-label="等你處理的事"
          ref=${(x) => { deck = x; }}
          @scroll=${() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(markDot); }}
          @keydown=${(e) => { if (e.target !== deck) return; if (e.key === "ArrowRight") { e.preventDefault(); goTo(page() + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); goTo(page() - 1); } }}></div>
        <div class="ov-page" ref=${(x) => { dotsEl = x; }}></div>
      </section>

      <div class="section ov-shop">${OfficeStrip()}${offerApp() && !hints.get().install ? DeskInstall((e) => { hide("install"); leaveRow(e.currentTarget.closest(".ga-row")); }) : null}${pushNow() === "off" && !hints.get().push ? DeskPush((row, done) => { if (!done) hide("push"); leaveRow(row); }) : null}</div>

      <section class="section part" aria-label="交代第一件事" hidden ref=${(x) => { firstEl = x; }}>
        <div class="soft-box ov-none"><p class="t-heading">${EMPTY.first()[0]}</p><p class="t-body t-2">${EMPTY.first()[1]}</p>
          <button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>交代第一件事</button></div>
      </section>

      <div class="section part" data-more ref=${(x) => { crewHost = x; }}></div>

      <section class="section part" data-more aria-label="進行中">
        <div class="section-head"><h2 class="t-h1">進行中<span class="num cx-n" hidden ref=${(x) => { runCount = x; }}></span></h2><button class="sec-more" type="button" @click=${() => nav.tab("tree")}>看樹狀圖${icon("chev-r", "ic-xs")}</button></div>
        <div class="cx-list tv-tasks fx-stagger" ref=${(x) => { runHost = x; }}></div>
        <div class="soft-box ov-none" hidden ref=${(x) => { runEmpty = x; }}><p class="t-title">${EMPTY.running()[0]}</p><p class="t-caption t-2">${EMPTY.running()[1]}</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>
      </section>

      <section class="section part" data-more aria-label="接下來的排程">
        <div class="section-head"><h2 class="t-h1" ref=${(x) => { nextTitle = x; }}>接下來的排程</h2><button class="sec-more" type="button" @click=${() => nav.tab("schedule")}>全部排程${icon("chev-r", "ic-xs")}</button></div>
        <div ref=${(x) => { nextHost = x; }}></div>
      </section>

      <section class="section part" data-more aria-label="AI 用量">${SectionHead("AI 用量")}${DigestCard()}${UsageStrip()}</section>

      <section class="section part" data-more aria-label="專案與記憶">
        <div class="section-head"><div class="col grow"><h2 class="t-h1">專案與記憶</h2><span class="t-caption t-2" ref=${(x) => { memSay = x; }}></span></div><button class="sec-more" type="button" @click=${() => nav.push("projects")}>全部${icon("chev-r", "ic-xs")}</button></div>
        <div class="pj-grid" ref=${(x) => { memHost = x; }}></div>
      </section>

      <section class="section part" data-more aria-label="最近學會的技能">
        ${SectionHead("最近學會的技能", { more: "全部技能", onMore: () => nav.push("modules", { tab: "skills" }) })}
        <div ref=${(x) => { skillHost = x; }}></div>
      </section>

      <section class="section part" data-more aria-label="動態">
        <div class="section-head"><h2 class="t-h1">動態</h2><button class="sec-more" type="button" @click=${() => openTile("doneToday")}>今天完成 <b class="num" ref=${(x) => { nums.doneToday = x; }}>${start.doneToday}</b> 件${icon("chev-r", "ic-xs")}</button></div>
        <ol class="cx-list ov-feed" ref=${(x) => { feedHost = x; }}></ol>
        <p class="t-body t-2" hidden>${EMPTY.feed()}</p>
        <button class="btn btn-soft ov-more" type="button" ref=${(x) => { feedMore = x; }} @click=${() => { feedOpen = !feedOpen; drawFeed(); patchLive(el); }}><span></span>${icon("chev-d", "ic-xs")}</button>
      </section>`,
  });

  needShop(() => { if (el.isConnected) drawNeed(); });
  draw();
  const offs = [office.subscribe(() => drawSay(inbox().length, tree().summary.running)), memory.subscribe(() => { drawBare(); drawMemory(); })];

  el.onShow = () => {
    const sum = tree().summary;
    for (const key of COUNTED) countUp(nums[key], sum[key], { from: start[key] });
    shown = { ...sum };
    live = true;
    patchLive(el);
    // 進場動畫播完就拿掉，之後紙換位置才不會又閃一次
    settle = setTimeout(() => { for (const h of el.querySelectorAll(".fx-stagger")) h.classList.remove("fx-stagger"); sayEl.classList.remove("fx-print"); }, 900);
  };
  el.onDestroy = () => { offs.forEach((f) => f()); clearTimeout(settle); clearTimeout(lift); cancelAnimationFrame(raf); };

  return follow(el, { onClock: () => { drawHero(tree().summary); patchLive(el); } }, draw);
}
