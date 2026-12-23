// 調度台 — bot 區。三種看法：
//   正在做   現在誰在做事、誰在等你、誰等著上場；下面一排是待命的 bot。
//            交代一件事之後，被點名的 bot 從那一排跳上去開始做；做完再跳回來。
//   案子     每件事派了幾個 bot、各做到哪，哪幾個可以同時做
//   全部 bot 照 AI 分（Grok Bot、Claude、ChatGPT…），可以改名、換顏色、加新的
// 資料在 data/floor.js（現在的樣子）和 data/crew.js（名單）；這個檔只管畫和動。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { reduced, retrigger, countUp } from "../core/motion.js";
import { desk, clockNow, getTask, setPlaying } from "../data/console.js";
import { crew, chiefName, chiefNamed, getAi, teamOf } from "../data/crew.js";
import { floorOf, casesOf, rollCall, pctOf, OUT_ZONES, ZONES } from "../data/floor.js";
import { follow, clockText, viewOf, LevelBadge } from "./view.js";
import { Seg, stickyShade } from "./modules.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { AiTag, Seat, AddSeat, BotSheet, BotEditor, AiSheet, AiEditor, ChiefSheet } from "./botsheets.js";

const VIEWS = ["work", "cases", "all"];
let view = 0;                   // 上次看的是哪一種（換分頁回來還在）
let used = null;                // 別的畫面帶過來的指示（剛交代完、直接看案子），只照做一次
const isOut = (zone) => OUT_ZONES.includes(zone);
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

export default function BotsScreen({ params }) {
  const fresh = params && params !== used ? params : null;
  used = params;
  let callId = fresh?.launch || null;          // 剛交代的那件事
  if (callId) view = 0; else if (fresh?.view) view = Math.max(0, VIEWS.indexOf(fresh.view));
  // 剛交代完：先讓被點名的 bot 還站在待命的那一排，等一下再一個一個跳上去
  const hold = new Set(callId && !reduced() ? teamOf(getTask(callId)).map((x) => x.bot.id) : []);

  let floor = read();
  let host, dock, countEl, tailEl, lineEl, chief, nameEl, chip, aiHost, callHost, seg, face;
  const timers = new Set(), ghosts = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /** 現在的樣子；還沒「跳上去」的 bot 先當作待命 */
  function read() {
    const f = floorOf(desk.get(), { now: clockNow() });
    if (!hold.size) return f;
    const bots = f.bots.map((b) => (hold.has(b.id) && b.job?.taskId === callId ? { ...b, zone: "idle", job: null } : b));
    return { ...f, bots, zones: Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z)])) };
  }

  /* ---------------------------------------------------------------- 正在做 */

  const more = (b) => (b.more ? html`<span class="bt-more num">後面還有 ${b.more} 件</span>` : null);

  /** 正在做的 bot：一張小卡，進度條跟著時間長 */
  function Tile(b) {
    const j = b.job;
    return html`<button class="bt-tile card" type="button" data-bot=${b.id} aria-label=${`${b.name}（${getAi(b.ai).name}）正在${j.text}：${j.title}。${j.note}。點一下看這個案子`} @click=${() => nav.push("task", { id: j.taskId })}>
      <span class="bt-tile-top">${BotFace(b, { state: "work" })}<span class="bt-tile-name"><b class="t-name clamp-2">${b.name}</b>${AiTag(getAi(b.ai))}</span></span>
      <span class="t-name t-strong bt-do clamp-1">${j.text}</span>
      <span class="t-caption t-2 clamp-2 bt-tile-job">${j.title}</span>
      ${b.also.length ? html`<span class="t-caption bt-also clamp-1">同時還在：${b.also.map((x) => x.text).join("、")}</span>` : null}
      <span class="progress is-live" aria-hidden="true" style=${`--v:${j.pct}`} data-start=${j.start} data-end=${j.end}><i></i></span>
      <span class="bt-tile-foot"><span class="t-caption t-2 num">${j.note}</span>${more(b)}</span>
    </button>`;
  }

  /** 等你同意、卡住了、等著上場：一列一個 */
  function Row(b) {
    const j = b.job, z = b.zone;
    const go = z === "next" ? () => nav.push("task", { id: j.taskId }) : () => nav.push("inbox");
    const tail = z === "wait" ? "去同意" : z === "stuck" ? "去看看" : "";
    return html`<button class="bt-row card is-${z}" type="button" data-bot=${b.id} aria-label=${`${b.name}，${ZONES[z].label}：${j.note}。${j.title}${tail ? `。點一下${tail}` : ""}`} @click=${go}>
      ${BotFace(b, { state: z, size: "sm" })}
      <span class="bt-row-main">
        <span class="row g2 bt-row-name"><b class="t-name">${b.name}</b>${j.hard ? html`<span class="cc-gate is-hot">不能反悔</span>` : null}${more(b)}</span>
        <span class="t-caption clamp-1">${j.title}</span>
        <span class="t-caption clamp-1 bt-row-note">${j.note}</span>
      </span>
      ${tail ? html`<span class="bt-row-go">${tail}${icon("chev-r")}</span>` : icon("chev-r", "chev")}
    </button>`;
  }

  function Zone(z, list) {
    if (!list.length) return null;
    const dot = { work: "dot-run is-live", wait: "dot-need", stuck: "dot-warn", next: "dot-wait" }[z];
    return html`<section class="bt-zone" aria-label=${ZONES[z].label}>
      <div class="bt-zone-head"><h2 class="t-title"><i class="dot ${dot}"></i>${ZONES[z].label}<b class="cx-count num ${z === "wait" ? "is-need" : ""}">${list.length}</b></h2><span class="t-caption t-2">${z === "work" ? (list.length > 1 ? "同時在做" : "") : ZONES[z].hint}</span></div>
      ${z === "work" ? html`<div class="bt-tiles">${list.map(Tile)}</div>` : html`<div class="bt-rows">${list.map(Row)}</div>`}
    </section>`;
  }

  function WorkView(f) {
    const out = OUT_ZONES.map((z) => Zone(z, f.zones[z]));
    if (out.some(Boolean)) return html`<div class="section bt-out">${out}</div>`;
    return html`<div class="section"><div class="bt-rest card-glass glass">
      <div class="bt-rest-row" aria-hidden="true">${f.bots.filter((b) => b.zone === "idle").slice(0, 5).map((b) => BotFace(b))}</div>
      <p class="t-title">${callId ? "馬上出動…" : "大家都在待命"}</p>
      <p class="t-body t-2">說一句話交代，被點名的 bot 就會跳出來開始做。</p>
      <button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>${icon("plus")}交代一件事</button>
    </div></div>`;
  }

  /** 待命的那一排：貼在分頁列上面，左右滑 */
  function Dock(f) {
    const idle = f.bots.filter((b) => b.zone === "idle");
    return html`<button class="bt-dock-n" type="button" aria-label=${`${idle.length} 個 bot 待命。看全部的 bot`} @click=${() => go(2)}><b class="num">${idle.length}</b><span>待命</span></button>
      <div class="bt-dock-row" role="group" aria-label="待命的 bot">${idle.map((b) => html`<button class="bt-dock-bot" type="button" data-dock=${b.id} aria-label=${`${b.name}，待命中`} @click=${() => BotSheet(b.id)}>${BotFace(b, { size: "sm" })}<span>${b.name}</span></button>`)}</div>`;
  }

  /* ---------------------------------------------------------------- 案子 */

  /** 案子裡的一個 bot：臉、名字、它在這個案子裡走到哪 */
  function Member(x) {
    return html`<span class="bt-mem is-${x.state}">${BotFace(x.bot, { state: x.state, size: "sm" })}<span class="bt-mem-name clamp-1">${x.bot.name}</span></span>`;
  }
  /** 一個案子的隊伍：照順序排；同一框裡的可以同時做 */
  const Team = (team) => html`<span class="bt-team" aria-hidden="true">${team.map((stage, i) => [i ? html`<i class="bt-team-go ${team[i - 1].every((x) => x.state === "done") ? "is-done" : ""}"></i>` : null, html`<span class="bt-stage ${stage.length > 1 ? "is-many" : ""}">${stage.map(Member)}</span>`])}</span>`;

  const COUNTS = [["run", "dot-run is-live", "個正在做"], ["wait", "dot-need", "個等你同意"], ["stuck", "dot-warn", "個卡住"], ["todo", "dot-wait", "個還沒上場"], ["done", "dot-ok", "個做完了"]];
  function Case(c) {
    const n = c.count, v = viewOf(c.id);
    const say = `${c.title}。${n.total} 個 bot：${COUNTS.filter(([k]) => n[k]).map(([k, , t]) => `${n[k]} ${t}`).join("、")}`;
    return html`<button class="bt-case card" type="button" data-case=${c.id} aria-label=${say} @click=${() => nav.push("task", { id: c.id })}>
      <span class="row g2 bt-case-top">${c.recur ? html`<span class="badge badge-mute">${icon("clock")}${c.recur}</span>` : LevelBadge(c.level)}<span class="grow"></span><span class="t-caption t-2 num nowrap">${v?.etaText || ""}</span></span>
      <span class="t-name t-strong clamp-2">${c.title}</span>
      ${Team(c.team)}
      <span class="bt-case-n"><b class="t-title num">${n.total} 個 bot</b>${n.byAi.map((x) => html`<span class="ai-tag">${AiMark(x.ai)}${x.ai.name} ${x.n}</span>`)}</span>
      <span class="bt-case-sum">${COUNTS.filter(([k]) => n[k]).map(([k, dot, t]) => html`<span class="t-caption"><i class="dot ${dot}"></i>${n[k]} ${t}</span>`)}</span>
    </button>`;
  }
  function CasesView() {
    const list = casesOf(desk.get(), { now: clockNow() });
    if (!list.length) return html`<div class="section"><div class="card empty">${icon("tree")}<p class="t-title">現在沒有案子在跑</p><p class="t-caption">交代一件事，這裡就會看到派了幾個 bot、各做到哪。</p><button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div></div>`;
    const busy = list.filter((c) => c.count.run).length;
    return html`<div class="section bt-cases">
      <p class="t-body t-2"><b class="num t-strong">${list.length}</b> 個案子還在跑，<b class="num t-strong">${busy}</b> 個有 bot 正在做。框在一起的可以同時做。</p>
      ${list.map(Case)}
      <button class="btn btn-plain" type="button" @click=${() => nav.tab("tree")}>看樹狀圖${icon("chev-r")}</button>
    </div>`;
  }

  /* ---------------------------------------------------------------- 全部 bot */

  function AllView(f) {
    return html`${f.byAi.map(({ ai, total, work }) => html`<section class="section bt-group" aria-label=${ai.name}>
        <button class="bt-group-head" type="button" @click=${() => AiSheet(ai.id)}>${AiMark(ai, "ai-mark-lg")}<span class="col grow"><span class="t-title">${ai.name}</span><span class="t-caption t-2">${total} 個 bot${work ? `・${work} 個正在做` : ""}</span></span>${icon("chev-r", "ic-sm chev")}</button>
        <div class="card-glass glass bt-seats">${f.bots.filter((b) => b.ai === ai.id).map((b) => Seat(b, () => BotSheet(b.id)))}${AddSeat(() => BotEditor(null, { ai: ai.id }))}</div>
      </section>`)}
      <section class="section"><div class="card list">
        <button class="list-row" type="button" @click=${() => AiEditor()}>${icon("plus")}<span class="col grow"><span class="t-name">加一個 AI</span><span class="t-caption t-2">還有別的 AI 在幫你做事，也放進來</span></span>${icon("chev-r", "ic-sm chev")}</button>
        <button class="list-row" type="button" @click=${() => nav.push("modules")}>${icon("sliders")}<span class="col grow"><span class="t-name">功能開關與技能</span><span class="t-caption t-2">哪些功能要開、你說過的「以後都…」</span></span>${icon("chev-r", "ic-sm chev")}</button>
      </div></section>`;
  }

  /* ---------------------------------------------------------------- 最上面：調度員、每家 AI */

  function paintHead(f, animate) {
    const c = f.counts;
    if (animate) countUp(countEl, c.work, { from: Number(countEl.textContent) || 0, ms: 420 }); else setText(countEl, String(c.work));
    setText(tailEl, " 個 bot 正在做");
    const rest = [c.wait && `${c.wait} 個等你同意`, c.stuck && `${c.stuck} 個卡住了`, c.next && `${c.next} 個等著上場`].filter(Boolean);
    setText(lineEl, rest.length ? rest.join("・") : c.work ? "其他的都在待命" : `${c.idle} 個都在待命，隨時可以出動`);
    setText(nameEl, chiefName());
    face.classList.toggle("is-work", c.work > 0);
    face.classList.toggle("is-idle", !c.work);
    const playing = desk.get().playing;
    chip.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"), html`<b class="num" data-clock>${clockText()}</b>`);
    chip.setAttribute("aria-label", playing ? "示範時間在走，點一下暫停" : "示範時間暫停中，點一下繼續");
    mount(aiHost, f.byAi.map(({ ai, total, work }) => html`<button class="bt-ai card-glass glass ${work ? "is-busy" : ""}" type="button" aria-label=${`${ai.name}：${total} 個 bot，${work} 個正在做`} @click=${() => AiSheet(ai.id)}>
      <span class="bt-ai-name">${AiMark(ai)}<b class="t-caption clamp-1">${ai.name}</b></span>
      <span class="t-caption t-2"><b class="num t-title ${work ? "t-action" : ""}">${work}</b>／${total} 在做</span>
    </button>`));
    aiHost.style.setProperty("--n", String(Math.min(3, f.byAi.length)));
  }

  /** 剛交代的那件事：調度員點了誰的名 */
  function Call() {
    const t = callId ? getTask(callId) : null;
    if (!t || t.state === "draft" || t.state === "cancelled") return null;
    return html`<div class="bt-call card-glass glass fx-pop" role="status">
      <p class="t-caption t-strong t-action">${chiefName()}剛派出去</p>
      <p class="t-name t-strong clamp-2">${t.title}</p>
      <p class="t-caption t-2">${rollCall(t)}</p>
    </div>`;
  }

  /* ---------------------------------------------------------------- 畫與動 */

  function paint(f) {
    mount(host, view === 0 ? WorkView(f) : view === 1 ? CasesView() : AllView(f));
    const left = dock.querySelector(".bt-dock-row")?.scrollLeft || 0;
    mount(dock, Dock(f));
    dock.querySelector(".bt-dock-row").scrollLeft = left;
    dock.hidden = view !== 0 || !f.bots.some((b) => b.zone === "idle");
    el.classList.toggle("has-dock", !dock.hidden);
    for (const [i, b] of [...seg.querySelectorAll("button")].entries()) { const n = i === 0 ? f.counts.work : i === 1 ? new Set(f.bots.flatMap((x) => (x.job ? [x.job.taskId] : []))).size : 0; b.querySelector(".bt-seg-n")?.remove(); if (n && i < 2) b.append(html`<i class="bt-seg-n num">${n}</i>`); }
  }
  function go(i) { seg.querySelectorAll("button")[i]?.click(); }

  const faceOf = (id) => host.querySelector(`[data-bot="${id}"] .bf`) || dock.querySelector(`[data-dock="${id}"] .bf`);
  const cardOf = (id) => host.querySelector(`[data-bot="${id}"]`);
  /** 待命那一排可以左右滑：捲到看不見的，就當作從那一排的邊邊跳出來（跳回去也是） */
  function rectOf(id) {
    const n = faceOf(id);
    if (!n) return null;
    const r = n.getBoundingClientRect(), row = n.closest(".bt-dock-row")?.getBoundingClientRect();
    if (!row) return r;
    const left = Math.min(row.right - r.width, Math.max(row.left, r.left));
    return { left, top: r.top, width: r.width, height: r.height };
  }

  /** 一個 bot 從 from 跳到 toEl。先原地站好，等 delay 再跳 */
  function hop(bot, state, from, toEl, delay, done) {
    const dev = document.getElementById("device");
    const to = rectOf(bot.id);
    if (!dev || !from?.width || !to?.width || document.hidden) { done(); return; }
    const box = dev.getBoundingClientRect(), dx = to.left - from.left, dy = to.top - from.top, s = to.width / from.width;
    const ghost = html`<span class="bt-fly">${BotFace(bot, { state: "idle" })}</span>`;
    Object.assign(ghost.style, { left: `${from.left - box.left}px`, top: `${from.top - box.top}px`, "--u": "" });
    ghost.firstElementChild.style.setProperty("--u", `${from.width / 48}px`);
    dev.append(ghost);
    ghosts.add(ghost);
    const lift = Math.min(84, 36 + Math.abs(dy) * 0.14);
    const anim = ghost.animate([
      { transform: "translate(0, 0) scale(1)", offset: 0 },
      { transform: "translate(0, 5px) scale(1.16, .8)", offset: 0.12 },                                                        // 先蹲一下
      { transform: `translate(${dx * 0.5}px, ${Math.min(0, dy * 0.6) - lift}px) scale(${(1 + s) / 2 * 1.1}) rotate(${dx > 0 ? 8 : -8}deg)`, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, offset: 1 },
    ], { duration: Math.round(Math.min(880, 540 + Math.hypot(dx, dy) * 0.45)), delay, easing: "cubic-bezier(.35, .1, .3, 1)", fill: "backwards" });
    anim.finished.catch(() => {}).then(() => { ghost.remove(); ghosts.delete(ghost); done(); });
  }

  /** 資料變了：重畫，然後把「換了區」的 bot 動給你看 */
  function sync({ gap = 150 } = {}) {
    const before = floor, was = new Map(before.bots.map((b) => [b.id, b.zone]));
    const from = new Map(), cards = new Map();
    if (view === 0 && !reduced()) for (const b of before.bots) { const r = rectOf(b.id); if (r) from.set(b.id, r); const c = cardOf(b.id); if (c) cards.set(b.id, c.getBoundingClientRect()); }
    floor = read();
    paint(floor);
    paintHead(floor, true);
    mount(callHost, Call());
    if (view !== 0 || reduced()) return;
    let k = 0;
    for (const b of floor.bots) {
      const old = was.get(b.id), card = cardOf(b.id);
      if (isOut(b.zone) && !isOut(old) && from.has(b.id) && card) {
        // 被點名：從待命那一排跳上去
        card.classList.add("is-arriving");
        hop(b, b.zone, from.get(b.id), card, k++ * gap, () => { card.classList.remove("is-arriving"); retrigger(card, "is-new"); const x = card.querySelector(".bf"); if (x) retrigger(x, "is-land"); });
      } else if (!isOut(b.zone) && isOut(old) && from.has(b.id)) {
        // 做完：跳回待命那一排
        const x = faceOf(b.id);
        if (!x) continue;
        x.style.visibility = "hidden";
        hop(b, b.zone, from.get(b.id), x, k++ * 110, () => { x.style.visibility = ""; retrigger(x, "is-land"); });
      } else if (card && cards.has(b.id)) {
        // 還在外面，只是換了位置或換了區：滑過去
        const o = cards.get(b.id), n = card.getBoundingClientRect(), dx = o.left - n.left, dy = o.top - n.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.22, 1, .36, 1)" });
        if (old !== b.zone) { const x = card.querySelector(".bf"); if (x) retrigger(x, "is-land"); }
      }
    }
    if (floor.bots.some((b) => isOut(b.zone) && !isOut(was.get(b.id)))) retrigger(face, "is-calling");
  }

  /** 只有時間在走：進度條跟著長、時鐘跟著跳 */
  function onClock(now) {
    for (const bar of host.querySelectorAll(".bt-tile .progress")) bar.style.setProperty("--v", String(pctOf({ start: Number(bar.dataset.start), end: Number(bar.dataset.end) }, now)));
    for (const n of el.querySelectorAll("[data-clock]")) setText(n, clockText(now));
  }

  /* ---------------------------------------------------------------- 版面 */

  const el = Screen({
    title: "bot",
    root: true,
    className: "bt",
    left: html`<button class="chip is-glass bt-clock" type="button" ref=${(x) => { chip = x; }} @click=${() => { setPlaying(!desk.get().playing); paintHead(floor, false); }}></button>`,
    right: html`<button class="icon-btn" type="button" aria-label="每個月用量" @click=${() => nav.push("usage")}>${icon("chart")}</button>`,
    body: html`
      <header class="section bt-hero fx-stagger">
        <div class="bt-who">
          <button class="bt-chief" type="button" aria-label="改調度員的名字" ref=${(x) => { chief = x; }} @click=${ChiefSheet}>${ChiefFace({ size: "lg" })}</button>
          <div class="bt-say card-glass glass">
            <button class="bt-name" type="button" @click=${ChiefSheet}><b class="t-name" ref=${(x) => { nameEl = x; }}></b>${icon("edit", "ic-xs")}${chiefNamed() ? null : html`<span class="t-caption t-2">幫它取名字</span>`}</button>
            <h2 class="t-h1"><span class="t-grad num" ref=${(x) => { countEl = x; }}>0</span><span ref=${(x) => { tailEl = x; }}></span></h2>
            <p class="t-caption t-2" aria-live="polite" ref=${(x) => { lineEl = x; }}></p>
          </div>
        </div>
        <div class="bt-ais" ref=${(x) => { aiHost = x; }}></div>
        <div class="bt-callbox" ref=${(x) => { callHost = x; }}></div>
      </header>
      <div class="section sticky-bar cc-segbar" ref=${(x) => { seg = x; }}>${Seg(["正在做", "案子", "全部 bot"], view, (i) => { view = i; paint(floor); }, "看正在做的、看案子、看全部的 bot")}</div>
      <div class="bt-host" ref=${(x) => { host = x; }}></div>`,
  });
  dock = html`<div class="bt-dock glass glass-strong"></div>`;
  el.append(dock);
  face = chief.querySelector(".bf");
  stickyShade(el);

  paint(floor);
  paintHead(floor, false);
  mount(callHost, Call());

  el.onShow = () => {
    if (!hold.size) return;
    // 剛交代完：等畫面進來、調度員講完話，被點名的 bot 一個一個跳出去
    retrigger(face, "is-calling");
    later(() => { hold.clear(); sync({ gap: 190 }); }, 760);
  };
  const offCrew = crew.subscribe(() => { if (el.isConnected) { floor = read(); paint(floor); paintHead(floor, false); mount(callHost, Call()); } });
  el.onDestroy = () => { offCrew(); for (const t of timers) clearTimeout(t); timers.clear(); for (const g of ghosts) g.remove(); };
  return follow(el, { onClock }, () => sync());
}
