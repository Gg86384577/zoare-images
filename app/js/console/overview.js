// 調度台 — 總覽：一打開就知道「哪些事等你、哪些在跑、哪裡卡住」。桌面是切割墊，一件事一張報表紙。
// 這一頁會跟著示範時間一直更新，但不會整頁重畫：每一塊只在自己的資料變了才換；
// 紙換位置會滑過去、同意的蓋了章才滑出桌面，所以畫面不會閃，捲到哪裡也不會跑掉。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp, reduced } from "../core/motion.js";
import { Stamp } from "../core/print.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, tree, inbox, clockNow, getTask, setPlaying, toggleSkill } from "../data/console.js";
import { effectName } from "../data/dispatch.js";
import { chiefName, teamOf, teamText } from "../data/crew.js";
import { floorOf } from "../data/floor.js";
import { BotFace, ChiefFace } from "./botface.js";
import { FaceOf, FACE } from "./team.js";
import { office, todoCount } from "../data/office.js";
import { viewsOf, clockText, when, follow, SimNote, isLive, TASK_STATE, LEVEL } from "./view.js";
import { UsageStrip, DigestCard } from "./usage.js";
import { OfficeStrip } from "./office-ui.js";
import { NeedCard, needKey, needSig, sortNeeds, syncList, paint, patchLive, needShop, dayWord, setText, OFF_MS } from "./inbox.js";

const DAY = 86400000;
let shown = null;        // 上次畫面上的數字：回到這頁時從上次的數字接著跳，不會每次都從 0 開始
let feedOpen = false;    // 動態有沒有展開看更多

/** 三格狀況：顏色跟下面的紙一樣（樹狀圖右上角也是這三格） */
const TILES = [
  { key: "running", pg: "sky", label: "件在做" },
  { key: "waiting", pg: "lemon", label: "件等你" },
  { key: "stuck", pg: "alt", label: "件卡住" },
];
const COUNTED = [...TILES.map((t) => t.key), "doneToday"];

/** 照時間打招呼 */
function greet(now) {
  const h = new Date(now).getHours();
  return h < 5 ? "夜深了" : h < 11 ? "早安" : h < 14 ? "午安" : h < 18 ? "下午好" : "晚安";
}

/** 調度員現在在忙什麼（一句話） */
function liveLine(sum, playing) {
  if (!playing) return `${chiefName()}先停在這裡（示範時間暫停中）`;
  const busy = sum.running + sum.queued;
  return busy ? `${chiefName()}在線，正在分配 ${busy} 件事` : `${chiefName()}在線，目前沒有事情在排隊`;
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
  let firstEl, deck, footEl, dotsEl, crewHost, sayEl, greetEl, liveEl, clockBtn, clockIco, clockSay, chiefHost, inboxBtn, runHost, runCount, runEmpty, nextHost, nextTitle, skillHost, feedHost, feedMore, feedDay;
  const nums = {};
  let settle = 0, lift = 0, raf = 0, wasPlaying = null;
  let live = false;      // 畫面放上去、數字跳完之後才開始「有變就彈一下」

  /* ---------------------------------------------------------------- 等你處理（橫向滑的一疊紙） */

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

  /** 最上面那句話：有事等你就把件數印到最大；bot 沒事但客人的訂單有事，就說後台幾件；都沒有才說不用管 */
  function drawSay(n, running) {
    const s = office.get(), m = n || todoCount(s.data);
    const [a, b] = n ? ["件事", "等你處理"] : m ? ["件在", "後台等你"] : !s.key ? ["先連上", "你的後台"] : !s.data && !s.err ? ["看一下", "有沒有新單"] : running ? ["都在跑，", "不用管"] : ["現在不用", "你出手"];
    paint(sayEl, `${m}/${a}`, () => html`${m ? html`<b class="fat ov-n ${m > 99 ? "is-3" : m > 9 ? "is-2" : ""}">${m}</b>` : null}<span class="ov-w ${m ? "" : "is-calm"}"><span>${a}</span><span>${b}</span></span>`);
    chiefHost.classList.toggle("is-side", m > 9);          // 兩位數的時候字比較寬，臉小一點才不會疊到字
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
    const last = !n && !deck.hidden && live && slides().length;
    if (last) deck.style.minHeight = `${deck.offsetHeight}px`;
    deck.classList.toggle("is-single", n === 1);
    syncList(deck, items, {
      key: needKey,
      sig: (it) => needSig(it),
      render: (it) => NeedCard(it),
      wrap: () => html`<div class="ov-slide"></div>`,
    });
    clearTimeout(lift);
    const tidy = () => { deck.style.minHeight = ""; deck.hidden = footEl.hidden = !n; };
    if (last) lift = setTimeout(tidy, reduced() ? 0 : OFF_MS); else tidy();
    paint(dotsEl, String(n), () => (n > 1 ? items.map((_, i) => html`<button class="ov-dot" type="button" aria-label=${`第 ${i + 1} 張，共 ${n} 張`} @click=${() => goTo(i)}><i></i></button>`) : null));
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
    if (key === "running") { runHost.closest(".ov-part").scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" }); return; }
    if (key === "waiting") { nav.push("inbox", { only: "approve" }); return; }
    if (key === "stuck") { nav.push("inbox", { only: "stuck" }); return; }
    const day0 = new Date(clockNow()).setHours(0, 0, 0, 0);
    const rows = viewsOf({ state: "done" }).filter((v) => (getTask(v.id)?.doneAt || 0) >= day0);
    openSheet({
      title: `今天完成 ${rows.length} 件`,
      body: rows.length
        ? html`<div class="list">${rows.map((v) => html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: v.id })}>
            <span class="ov-at fat">${hm(getTask(v.id).doneAt)}</span>
            <span class="t-title clamp-2 grow">${v.title}</span>
            ${Stamp("完成", { size: "sm" })}
          </button>`)}</div>`
        : html`<div class="empty"><p class="t-title">今天還沒有做完的事</p><p class="t-caption">做完的會出現在這裡。</p></div>`,
    });
  }

  /* ---------------------------------------------------------------- 進行中：跟樹狀圖一樣的一條紙 */

  function RunRow(v) {
    const st = TASK_STATE[v.state] || TASK_STATE.queued, team = teamOf(v), rank = { run: 0, wait: 1, stuck: 2, todo: 3, done: 4 };
    const on = team.filter((x) => x.state === "run"), faces = (on.length ? on : [...team].sort((a, b) => rank[a.state] - rank[b.state])).slice(0, 2);
    return html`<div class="tv-strip form on-desk pg-${st.pg}"><span class="form-p"></span>
      <button class="tv-main" type="button" @click=${() => nav.push("task", { id: v.id })}>
        <span class="tv-faces n-${faces.length}" aria-hidden="true">${faces.map((x) => BotFace(x.bot, { state: FACE[x.state] || "idle", size: "" }))}</span>
        <span class="tv-txt">
          <span class="tv-meta"><b>${v.recur || (LEVEL[v.level] || LEVEL.P4).label}</b><span data-eta=${v.id}>${v.etaText || st.label}</span></span>
          <b class="tv-title clamp-2">${v.title}</b>
          <span class="tv-sub">${teamText(v).replace("・", "　") || st.label}</span>
        </span>
        <span class="tv-segs" aria-hidden="true">${v.steps.map((s) => html`<i class=${`is-${s.state}`} data-step=${s.id}></i>`)}<b>${v.total} 站</b>${icon("chev-r", "ic-xs")}</span>
      </button>
    </div>`;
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
      render: RunRow,
      onChange(box, v, before) {            // 剛往前走的那一站彈一下
        for (const s of v.steps) {
          const old = before.steps.find((x) => x.id === s.id);
          if (old && old.state !== s.state) bump(box.querySelector(`[data-step="${s.id}"]`));
        }
      },
    });
  }

  /* ---------------------------------------------------------------- 現在誰在做事：一排臉，點了去 bot 那一頁 */

  function drawCrew() {
    const { zones, counts: c } = floorOf(desk.get(), { now: clockNow() });
    const out = [...zones.work, ...zones.wait, ...zones.stuck], MAX = out.length > 6 ? 5 : 6;
    const rest = [c.wait && `${c.wait} 個等你`, c.stuck && `${c.stuck} 個卡住`, `${c.idle} 個待命`].filter(Boolean).join("　");
    paint(crewHost, JSON.stringify([out.map((b) => [b.id, b.zone, b.name, b.color, b.look, b.mat, b.pic]), rest]), () => html`<button class="ov-crew form on-desk pg-paper" type="button" aria-label=${`${c.work} 個 bot 正在做，${rest}。點一下看每個 bot 在做什麼`} @click=${() => nav.tab("bots", { view: "work" })}><span class="form-p"></span>
      <span class="ov-crew-top"><b class="fat">${c.work}</b><span class="col grow"><b class="t-heading">個 bot 正在做</b><span>${rest}</span></span>${icon("arrow-r")}</span>
      ${out.length ? html`<span class="ov-crew-row" aria-hidden="true">${out.slice(0, MAX).map((b) => html`<span class="ov-cf">${BotFace(b, { state: b.zone, size: "" })}<b class="clamp-1">${b.name}</b></span>`)}${out.length > MAX ? html`<span class="ov-cf"><b class="fat">+${out.length - MAX}</b><b>還有</b></span>` : null}</span>` : null}
    </button>`);
  }

  /* ---------------------------------------------------------------- 接下來：一張時刻表 */

  function drawNext() {
    const now = clockNow();
    const rows = upcoming(now);
    setText(nextTitle, rows.some((r) => dayWord(r.at, now) === "今天") ? "今天接下來的排程" : "接下來的排程");
    paint(nextHost, JSON.stringify(rows.map((r) => [r.id, r.at, r.title, r.sub, r.ask, dayWord(r.at, now)])), () => (rows.length
      ? html`<div class="list">${rows.map((r) => html`<button class="list-row ov-next" type="button" @click=${() => (r.taskId ? nav.push("task", { id: r.taskId }) : nav.tab("schedule"))}>
          <span class="ov-next-time"><b class="fat">${hm(r.at)}</b><span>${dayWord(r.at, now)}</span></span>
          <span class="col grow">
            <b class="t-title clamp-1">${r.title}</b>
            <span class="clamp-1">${r.sub}${r.ask ? "　做之前會先問你" : ""}</span>
          </span>
          <span class="ov-next-faces" aria-hidden="true">${r.mods.slice(0, 2).map((m) => FaceOf(m, { state: "idle" }))}${r.mods.length > 2 ? html`<b>+${r.mods.length - 2}</b>` : null}</span>
        </button>`)}</div>`
      : html`<div class="empty"><p class="t-title">還沒有排程</p><p class="t-caption">交代時說「每天九點…」，${chiefName()}就會固定幫你做。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>`));
  }

  /* ---------------------------------------------------------------- 最近學會的技能：一張一張黃色便條 */

  function drawSkills() {
    const now = clockNow();
    const list = [...desk.get().skills].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 3);
    paint(skillHost, JSON.stringify(list.map((k) => [k.id, k.name, k.raw, k.effect, k.uses])), () => (list.length
      ? html`<div class="hscroll ov-notes">${list.map((k, i) => {
          const note = html`<div class="ov-note pg-lemon ${k.on === false ? "is-off" : ""}" style=${`--tilt:${[-1.2, 0.9, -0.6][i]}deg`}>
            <button class="ov-note-main" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>
              <span class="t-over">${effectName(k)}</span>
              <b class="t-title clamp-3">${k.name}</b>
              <span class="clamp-2">你說：「${k.raw}」</span>
            </button>
            <div class="ov-note-foot"><span>${learnedText(k.at, now)}<br>用過 ${k.uses || 0} 次</span>
              <label class="switch"><input type="checkbox" checked=${k.on !== false} aria-label=${`技能「${k.name}」`} @change=${(e) => {
                toggleSkill(k.id);
                note.classList.toggle("is-off", !e.target.checked);
                toast(e.target.checked ? "技能打開了，之後的事會照做" : "技能先關掉，之後的事不會套用", { icon: e.target.checked ? "check" : "pause" });
              }}><i></i></label></div>
          </div>`;
          return note;
        })}</div>`
      : html`<div class="ov-none form on-desk pg-paper"><span class="form-p"></span><div><p class="t-title">還沒有學到技能</p><p>交代時說一句「以後都…」，${chiefName()}就會記住，之後自動照做。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>去交代</button></div></div>`));
  }

  /* ---------------------------------------------------------------- 動態：一張收銀機的紙 */

  function FeedRow(f) {
    const [head, ...rest] = String(f.text).split("："), far = dayWord(f.at) !== "今天";
    const text = html`<span class="grow">${rest.length ? html`<b>${head}</b>　${rest.join("：")}` : head}</span>`;
    const time = html`<span class="ov-feed-at num">${far ? html`<span>${dayWord(f.at)}</span>` : null}${hm(f.at)}</span>`;
    return f.taskId && getTask(f.taskId)
      ? html`<button class="ov-feed-row" type="button" @click=${() => nav.push("task", { id: f.taskId })}>${time}${text}${icon("chev-r", "ic-xs")}</button>`
      : html`<div class="ov-feed-row">${time}${text}</div>`;
  }

  function drawFeed() {
    const all = desk.get().feed;
    const list = all.slice(0, feedOpen ? 20 : 5);
    feedHost.nextElementSibling.hidden = !!list.length;
    syncList(feedHost, list, {
      key: (f) => f.id,
      sig: (f) => `${f.text}|${dayWord(f.at)}|${f.taskId && getTask(f.taskId) ? 1 : 0}`,
      render: FeedRow,
      wrap: () => html`<li></li>`,
    });
    setText(feedDay, md(clockNow()));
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

  /** 正式版第一次打開、還沒交代過任何事：不要一整排「還沒有…」，只留一張「說一句話」 */
  function drawBare() {
    const s = desk.get(), bare = isLive && !s.tasks.length && !s.skills.length && !s.recurring.length;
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
    drawSkills();
    drawFeed();
    patchLive(el);
  }

  /* ---------------------------------------------------------------- 版面 */

  const start = shown || { running: 0, waiting: 0, stuck: 0, doneToday: 0 };
  const el = Screen({
    title: "總覽",
    mast: "own",
    desk: true,
    brand: true,
    root: true,
    className: "ov",
    right: html`<button class="icon-btn" type="button" aria-label="等你處理" ref=${(x) => { inboxBtn = x; }} @click=${() => nav.push("inbox")}>${icon("inbox")}<b class="count" hidden></b></button>
      <button class="icon-btn" type="button" aria-label="設定" @click=${() => nav.push("cset")}>${icon("sliders")}</button>`,
    body: html`
      <header class="ov-hero">
        <div class="ov-hi"><b ref=${(x) => { greetEl = x; }}></b><button class="ov-clock" type="button" hidden=${isLive} ref=${(x) => { clockBtn = x; }} @click=${() => setPlaying(!desk.get().playing)}><span ref=${(x) => { clockIco = x; }}></span>示範時間 <b class="num" data-clock>${clockText()}</b><span class="sr-only" ref=${(x) => { clockSay = x; }}></span></button></div>
        <h1 class="ov-say fx-print" data-title ref=${(x) => { sayEl = x; }}></h1>
        <span class="ov-chief fx-place" ref=${(x) => { chiefHost = x; }}></span>
        <div class="ov-now">
          <div class="ov-tiles" role="group" aria-label="現在的狀況">${TILES.map((t) => html`<button class="tv-count pg-${t.pg}" type="button" @click=${() => openTile(t.key)}><b class="fat" ref=${(x) => { nums[t.key] = x; }}>${start[t.key]}</b><span>${t.label}</span></button>`)}</div>
          <p aria-live="polite" ref=${(x) => { liveEl = x; }}></p>
        </div>
      </header>
      ${SimNote()}

      <section class="ov-need" aria-label="等你處理">
        <div class="hscroll cx-list ov-deck fx-stagger" tabindex="0" role="group" aria-roledescription="可以左右滑的卡片" aria-label="等你處理的事"
          ref=${(x) => { deck = x; }}
          @scroll=${() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(markDot); }}
          @keydown=${(e) => { if (e.target !== deck) return; if (e.key === "ArrowRight") { e.preventDefault(); goTo(page() + 1); } if (e.key === "ArrowLeft") { e.preventDefault(); goTo(page() - 1); } }}></div>
        <div class="ov-foot" ref=${(x) => { footEl = x; }}><div class="ov-dots" ref=${(x) => { dotsEl = x; }}></div><button class="btn btn-plain" type="button" @click=${() => nav.push("inbox")}>看全部</button></div>
      </section>

      ${OfficeStrip()}

      <section class="ov-part" aria-label="交代第一件事" hidden ref=${(x) => { firstEl = x; }}>
        <div class="ov-none form on-desk pg-paper"><span class="form-p"></span><div><p class="t-heading">還沒交代過事情</p><p>說一句話，${chiefName()}就會挑 bot、排順序、分輕重緩急，走到哪一站都看得到。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>交代第一件事</button></div></div>
      </section>

      <div class="ov-part" data-more ref=${(x) => { crewHost = x; }}></div>

      <section class="ov-part" data-more aria-label="進行中">
        <div class="ov-h"><h2 class="t-h1">進行中</h2><b class="fat" hidden ref=${(x) => { runCount = x; }}></b><button class="btn btn-plain" type="button" @click=${() => nav.tab("tree")}>看樹狀圖</button></div>
        <div class="cx-list ov-runs fx-stagger" ref=${(x) => { runHost = x; }}></div>
        <div class="ov-none form on-desk pg-paper" hidden ref=${(x) => { runEmpty = x; }}><span class="form-p"></span><div><p class="t-title">現在沒有事情在跑</p><p>說一句話，${chiefName()}就會派 bot 去做。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div></div>
      </section>

      <section class="section pg-paper ov-table" data-more aria-label="接下來的排程">
        <div class="ov-h"><h2 class="t-h1" ref=${(x) => { nextTitle = x; }}>接下來的排程</h2><button class="btn btn-plain" type="button" @click=${() => nav.tab("schedule")}>全部排程</button></div>
        <div ref=${(x) => { nextHost = x; }}></div>
      </section>

      <section class="ov-part ov-usage" data-more aria-label="AI 用量">${DigestCard()}${UsageStrip()}</section>

      <section class="ov-part" data-more aria-label="最近學會的技能">
        <div class="ov-h"><h2 class="t-h1">最近學會的技能</h2><button class="btn btn-plain" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>全部技能</button></div>
        <div ref=${(x) => { skillHost = x; }}></div>
      </section>

      <section class="ov-part ov-roll" data-more aria-label="動態"><div class="slip pg-paper">
        <div class="ov-roll-h"><h2 class="t-heading">動態</h2><span class="fat" ref=${(x) => { feedDay = x; }}></span></div>
        <ol class="cx-list ov-feed" ref=${(x) => { feedHost = x; }}></ol>
        <p class="ov-feed-none" hidden>還沒有動態。事情一有進展，就會出現在這裡。</p>
        <button class="btn btn-plain ov-more" type="button" ref=${(x) => { feedMore = x; }} @click=${() => { feedOpen = !feedOpen; drawFeed(); patchLive(el); }}><span></span>${icon("chev-d", "ic-xs")}</button>
        <button class="ov-total" type="button" @click=${() => openTile("doneToday")}><b class="t-heading">今天完成</b><b class="fat" ref=${(x) => { nums.doneToday = x; }}>${start.doneToday}</b><span>件</span>${icon("chev-r", "ic-sm")}</button>
      </div></section>`,
  });

  needShop(() => { if (el.isConnected) drawNeed(); });
  draw();
  const offOffice = office.subscribe(() => drawSay(inbox().length, tree().summary.running));

  el.onShow = () => {
    const sum = tree().summary;
    for (const key of COUNTED) countUp(nums[key], sum[key], { from: start[key] });
    shown = { ...sum };
    live = true;
    patchLive(el);
    // 進場動畫播完就拿掉，之後紙換位置才不會又閃一次
    settle = setTimeout(() => { for (const h of el.querySelectorAll(".fx-stagger")) h.classList.remove("fx-stagger"); sayEl.classList.remove("fx-print"); }, 900);
  };
  el.onDestroy = () => { offOffice(); clearTimeout(settle); clearTimeout(lift); cancelAnimationFrame(raf); };

  return follow(el, { onClock: () => { drawHero(tree().summary); patchLive(el); } }, draw);
}
