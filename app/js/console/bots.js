// 調度台 — bot 區。桌面是切割墊：最上面一個大數字和調度員，下面三種看法：
//   正在做   正在做事的 bot 一人一張藍紙，兩欄錯開；等你同意的夾在一張黃紙上、卡住的一張紅紙、等著上場的一張白紙。
//            最下面是待命的架子：交代一件事之後，被點名的 bot 從架子上跳到自己的紙上開始做；做完再跳回來。
//   案子     一件事一張紙：派了幾個 bot（大數字）、各做到哪，哪幾個可以同時做
//   全部 bot 一家 AI 一頁（Grok Bot、Claude、ChatGPT…），底下的 bot 排成型錄，可以改名、換角色、加新的
// 資料在 data/floor.js（現在的樣子）和 data/crew.js（名單）；這個檔只管畫和動。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { reduced, retrigger, countUp } from "../core/motion.js";
import { desk, clockNow, getTask, setPlaying } from "../data/console.js";
import { crew, chiefName, chiefNamed, getAi, teamOf } from "../data/crew.js";
import { floorOf, casesOf, rollCall, pctOf, OUT_ZONES, ZONES } from "../data/floor.js";
import { Binder, No } from "../core/print.js";
import { follow, clockText, viewOf, TASK_STATE, LEVEL } from "./view.js";
import { Seg } from "./modules.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { AiTag, TeamStrip } from "./team.js";
import { UsageStrip } from "./usage.js";
import { Seat, AddSeat, BotSheet, BotEditor, AiSheet, AiEditor, ChiefSheet, aiPage, bigName } from "./botsheets.js";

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
  let host, dock, bigEl, countEl, tailEl, lineEl, chief, nameEl, chip, aiHost, callHost, seg, face;
  const timers = new Set(), ghosts = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /** 現在的樣子；還沒「跳上去」的 bot 先當作待命 */
  function read() {
    const f = floorOf(desk.get(), { now: clockNow() });
    if (!callId) return f;
    const bots = hold.size ? f.bots.map((b) => (hold.has(b.id) && b.job?.taskId === callId ? { ...b, zone: "idle", job: null } : b)) : f.bots;
    // 剛交代的那件事排最前面，跳出去的 bot 才會落在看得到的地方
    const mine = (b) => Number(b.job?.taskId === callId);
    return { ...f, bots, zones: Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z).sort((a, b) => mine(b) - mine(a))])) };
  }

  /* ---------------------------------------------------------------- 正在做 */

  const more = (b) => (b.more ? html`<span class="bt-more">後面還有 ${b.more} 件</span>` : null);

  /** 正在做的 bot：一張藍紙，臉站在紙的上緣，做到幾成是最大的字，跟著時間長 */
  function Tile(b, i) {
    const j = b.job;
    return html`<button class="bt-tile on-desk pg-sky" type="button" data-bot=${b.id} aria-label=${`${b.name}（${getAi(b.ai).name}）正在${j.text}：${j.title}。${j.note}。點一下看這個案子`} @click=${() => nav.push("task", { id: j.taskId })}>
      <span class="bt-tile-face">${BotFace(b, { state: "work", size: "lg" })}</span>${No(i + 1)}
      <span class="bt-tile-name"><b class="clamp-2">${b.name}</b>${AiTag(getAi(b.ai))}</span>
      <span class="bt-do"><b class="clamp-1">${j.text}</b><span class="clamp-2">${j.title}</span>${b.also.length ? html`<span class="clamp-1">同時還在：${b.also.map((x) => x.text).join("、")}</span>` : null}</span>
      <span class="bt-tile-foot"><b class="fat" data-pct>${j.pct}%</b><span>${j.note}${more(b)}</span></span>
      <span class="progress is-live" aria-hidden="true" style=${`--v:${j.pct}`} data-start=${j.start} data-end=${j.end}><i></i></span>
    </button>`;
  }

  /** 等你同意、卡住了、等著上場：同一張紙上一列一個。lead＝整頁最該按的那一個，只有它是黑的按鈕 */
  function Row(b, lead) {
    const j = b.job, z = b.zone;
    const go = z === "next" ? () => nav.push("task", { id: j.taskId }) : () => nav.push("inbox");
    const tail = z === "wait" ? "去同意" : z === "stuck" ? "去看看" : "";
    return html`<button class="bt-row is-${z}" type="button" data-bot=${b.id} aria-label=${`${b.name}，${ZONES[z].label}：${j.note}。${j.title}${tail ? `。點一下${tail}` : ""}`} @click=${go}>
      ${BotFace(b, { state: z, size: z === "next" ? "sm" : "lg" })}
      <span class="bt-row-main">
        <span class="bt-row-name"><b>${b.name}</b>${j.hard ? html`<span class="cc-gate is-hot">不能反悔</span>` : null}${more(b)}</span>
        <span class="clamp-1">${j.title}</span>
        <span class="bt-row-note clamp-2">${j.note}</span>
      </span>
      ${tail ? html`<span class="btn ${lead ? "btn-primary" : "btn-ghost"} bt-row-go">${tail}</span>` : icon("chev-r", "ic-sm")}
    </button>`;
  }

  const PAPER = { wait: "lemon", stuck: "alt", next: "paper" };
  function Zone(z, list, lead) {
    if (!list.length) return null;
    if (z === "work") {
      // 兩欄錯開：右邊那欄低一截，空出來的地方寫「同時在做」
      const col = (k) => html`<div class="bt-col">${k ? html`<span class="bt-with">${list.length} 個同時在做</span>` : null}${list.map((b, i) => (i % 2 === k ? Tile(b, i) : null))}</div>`;
      return html`<section class="bt-tiles ${list.length > 1 ? "" : "is-one"}" aria-label=${ZONES[z].label}>${list.length > 1 ? [col(0), col(1)] : Tile(list[0], 0)}</section>`;
    }
    return html`<section class="bt-zone is-${z} form on-desk pg-${PAPER[z]}" aria-label=${ZONES[z].label}><span class="form-p"></span>
      <div class="bt-zone-head"><b class="fat">${list.length}</b><h2 class="t-heading">${ZONES[z].label}</h2><span class="t-name">${ZONES[z].hint}</span></div>
      <div>${list.map((b, i) => Row(b, lead && !i))}</div>
      ${z === "wait" ? Binder("left:20px;top:-23px") : null}
    </section>`;
  }

  function WorkView(f) {
    const lead = OUT_ZONES.find((z) => (z === "wait" || z === "stuck") && f.zones[z].length);
    const out = OUT_ZONES.map((z) => Zone(z, f.zones[z], z === lead));
    if (out.some(Boolean)) return html`<div class="bt-out">${out}</div>`;
    return html`<div class="bt-out"><div class="bt-rest form on-desk pg-paper"><span class="form-p"></span>
      <div class="bt-rest-row" aria-hidden="true">${f.bots.filter((b) => b.zone === "idle").slice(0, 4).map((b) => BotFace(b))}</div>
      <p class="t-h1">${callId ? "馬上出動…" : "大家都在待命"}</p>
      <p class="t-body">說一句話交代，被點名的 bot 就會跳出來開始做。</p>
      <button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>${icon("plus")}交代一件事</button>
    </div></div>`;
  }

  /** 待命的架子：貼在分頁列上面，左右滑 */
  function Dock(f) {
    const idle = f.bots.filter((b) => b.zone === "idle");
    return html`<button class="bt-dock-n" type="button" aria-label=${`${idle.length} 個 bot 待命。看全部的 bot`} @click=${() => go(2)}><b class="fat">${idle.length}</b><span>待命</span></button>
      <div class="bt-dock-row" role="group" aria-label="待命的 bot">${idle.map((b) => html`<button class="bt-dock-bot" type="button" data-dock=${b.id} aria-label=${`${b.name}，待命中`} @click=${() => BotSheet(b.id)}>${BotFace(b, { size: "sm" })}<span>${b.name}</span></button>`)}</div>`;
  }

  /* ---------------------------------------------------------------- 案子 */

  const COUNTS = [["run", "個正在做"], ["wait", "個等你同意"], ["stuck", "個卡住"], ["todo", "個還沒上場"], ["done", "個做完了"]];
  function Case(c) {
    const n = c.count, v = viewOf(c.id), sum = COUNTS.filter(([k]) => n[k]).map(([k, t]) => `${n[k]} ${t}`), st = TASK_STATE[v?.state] || TASK_STATE.queued;
    return html`<button class="bt-case form on-desk pg-${st.pg}" type="button" data-case=${c.id} aria-label=${`${c.title}。${n.total} 個 bot：${sum.join("、")}`} @click=${() => nav.push("task", { id: c.id })}><span class="form-p"></span>
      <span class="bt-case-top"><b>${c.recur || (LEVEL[c.level] || LEVEL.P4).label}</b><span>${v?.etaText || ""}</span></span>
      <b class="bt-case-t clamp-2">${c.title}</b>
      <span class="bt-case-team"><span class="bt-case-n"><b class="fat">${n.total}</b><span>個<br>bot</span></span>${v ? TeamStrip(v, { size: "sm", name: "bot" }) : null}</span>
      <span class="bt-case-sum"><b>${sum.join("　")}</b><span>${n.byAi.map((x) => html`<span class="ai-tag">${AiMark(x.ai)}${x.ai.name}${n.byAi.length > 1 ? ` ${x.n}` : ""}</span>`)}</span></span>
      ${n.wait ? Binder("left:20px;top:-23px") : null}
    </button>`;
  }
  function CasesView() {
    const list = casesOf(desk.get(), { now: clockNow() });
    if (!list.length) return html`<div class="bt-out"><div class="bt-rest form on-desk pg-paper"><span class="form-p"></span><p class="t-h1">現在沒有案子在跑</p><p class="t-body">交代一件事，這裡就會看到派了幾個 bot、各做到哪。</p><button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div></div>`;
    const busy = list.filter((c) => c.count.run).length;
    return html`<div class="bt-out bt-cases">
      <p class="t-body"><b>${list.length}</b> 個案子還在跑，<b>${busy}</b> 個有 bot 正在做。<wbr>框在一起的可以同時做。</p>
      ${list.map(Case)}
      <button class="btn btn-plain" type="button" @click=${() => nav.tab("tree")}>看樹狀圖${icon("chev-r")}</button>
    </div>`;
  }

  /* ---------------------------------------------------------------- 全部 bot */

  function AllView(f) {
    return html`<section class="bt-out bt-usage" aria-label="AI 用量">${UsageStrip()}</section>
      ${f.byAi.map(({ ai, total, work }) => html`<section class="section bt-group pg-${aiPage(ai.id)} grain" aria-label=${ai.name}>
        <button class="bt-group-head" type="button" @click=${() => AiSheet(ai.id)}>${bigName(ai.name)}<span class="bt-group-sub">${AiMark(ai)}<b>${total} 個 bot${work ? `・${work} 個正在做` : ""}</b>${icon("chev-r", "ic-sm")}</span></button>
        <div class="bt-seats">${f.bots.filter((b) => b.ai === ai.id).map((b) => Seat(b, () => BotSheet(b.id)))}${AddSeat(() => BotEditor(null, { ai: ai.id }))}</div>
      </section>`)}
      <section class="section pg-paper bt-tail"><div class="list">
        <button class="list-row" type="button" @click=${() => AiEditor()}>${icon("plus")}<span class="col grow"><span class="t-title">加一個 AI</span><span class="t-caption">還有別的 AI 在幫你做事，也放進來</span></span>${icon("chev-r", "ic-sm chev")}</button>
        <button class="list-row" type="button" @click=${() => nav.push("modules")}>${icon("sliders")}<span class="col grow"><span class="t-title">功能開關與技能</span><span class="t-caption">哪些功能要開、你說過的「以後都…」</span></span>${icon("chev-r", "ic-sm chev")}</button>
      </div></section>`;
  }

  /* ---------------------------------------------------------------- 最上面：調度員、每家 AI */

  function paintHead(f, animate) {
    const c = f.counts;
    // 大數字跟著看法換：幾個 bot 在做、幾個案子在跑、名單上幾個 bot
    const [n, tail] = view === 1 ? [casesIn(), "個案子\n還在跑"] : view === 2 ? [c.total, "個 bot\n在名單上"] : [c.work, "個 bot\n正在做"];
    bigEl.style.setProperty("--k", n > 9 ? ".66" : "1");
    if (animate) countUp(countEl, n, { from: Number(countEl.textContent) || 0, ms: 420 }); else setText(countEl, String(n));
    setText(tailEl, tail);
    const rest = [c.wait && `${c.wait} 個等你`, c.stuck && `${c.stuck} 個卡住`, c.next && `${c.next} 個等上場`].filter(Boolean);
    setText(lineEl, rest.length ? rest.join("・") : c.work ? "其他的都在待命" : `${c.idle} 個都在待命，隨時可以出動`);
    setText(nameEl, chiefName());
    face.classList.toggle("is-work", c.work > 0);
    face.classList.toggle("is-idle", !c.work);
    const playing = desk.get().playing;
    chip.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"), html`<span>示範時間</span>`, html`<b class="num" data-clock>${clockText()}</b>`);
    chip.setAttribute("aria-label", playing ? "示範時間在走，點一下暫停" : "示範時間暫停中，點一下繼續");
    mount(aiHost, f.byAi.map(({ ai, total, work }) => html`<button class="bt-ai" type="button" aria-label=${`${ai.name}：${total} 個 bot，${work} 個正在做`} @click=${() => AiSheet(ai.id)}>
      <span class="bt-ai-name">${AiMark(ai)}<b class="clamp-1">${ai.name}</b></span>
      <span class="bt-ai-n"><b class="fat">${work}</b>／${total} 在做</span>
    </button>`));
    aiHost.style.setProperty("--n", String(Math.min(3, f.byAi.length)));
  }
  const casesIn = () => casesOf(desk.get(), { now: clockNow() }).length;

  /** 剛交代的那件事：調度員點了誰的名 */
  function Call() {
    const t = callId ? getTask(callId) : null;
    if (!t || t.state === "draft" || t.state === "cancelled") return null;
    return html`<div class="bt-call slip pg-paper fx-paste" role="status">
      <p class="t-over">${chiefName()}剛派出去</p>
      <p class="t-title clamp-2">${t.title}</p>
      <p class="t-caption">${rollCall(t)}</p>
    </div>`;
  }

  /* ---------------------------------------------------------------- 畫與動 */

  function paint(f) {
    mount(host, view === 0 ? WorkView(f) : view === 1 ? CasesView() : AllView(f));
    const left = dock.querySelector(".bt-dock-row")?.scrollLeft || 0;
    mount(dock, Dock(f));
    dock.querySelector(".bt-dock-row").scrollLeft = left;
    aiHost.hidden = view !== 0;
    dock.hidden = view !== 0 || !f.bots.some((b) => b.zone === "idle");
    el.classList.toggle("has-dock", !dock.hidden);
    for (const [i, b] of [...seg.querySelectorAll("button")].entries()) { const n = i === 0 ? f.counts.work : i === 1 ? new Set(f.bots.flatMap((x) => (x.job ? [x.job.taskId] : []))).size : 0; b.querySelector(".bt-seg-n")?.remove(); if (n && i < 2) b.append(html`<i class="bt-seg-n">${n}</i>`); }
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
    Object.assign(ghost.style, { left: `${from.left - box.left}px`, top: `${from.top - box.top}px` });
    ghost.firstElementChild.style.setProperty("--d", `${from.width}px`);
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
    for (const bar of host.querySelectorAll(".bt-tile .progress")) {
      const pct = pctOf({ start: Number(bar.dataset.start), end: Number(bar.dataset.end) }, now);
      bar.style.setProperty("--v", String(pct));
      setText(bar.parentElement.querySelector("[data-pct]"), `${pct}%`);
    }
    for (const n of el.querySelectorAll("[data-clock]")) setText(n, clockText(now));
  }

  /* ---------------------------------------------------------------- 版面 */

  const el = Screen({
    title: "bot",
    root: true,
    desk: true,
    mast: "own",
    className: "bt",
    left: html`<button class="tv-clock" type="button" ref=${(x) => { chip = x; }} @click=${() => { setPlaying(!desk.get().playing); paintHead(floor, false); }}></button>`,
    right: html`<button class="icon-btn" type="button" aria-label="每個月用量" @click=${() => nav.push("usage")}>${icon("chart")}</button>`,
    body: html`
      <header class="bt-hero">
        <h1 class="bt-big" data-title ref=${(x) => { bigEl = x; }}><b class="fat" ref=${(x) => { countEl = x; }}>0</b><span class="fx-print" ref=${(x) => { tailEl = x; }}></span></h1>
        <button class="bt-chief fx-place" type="button" aria-label="幫它取名字、換角色" ref=${(x) => { chief = x; }} @click=${ChiefSheet}></button>
        <div class="bt-say on-desk pg-paper">
          <button class="bt-name" type="button" @click=${ChiefSheet}><b ref=${(x) => { nameEl = x; }}></b>${icon("edit", "ic-xs")}${chiefNamed() ? null : html`<span>幫它取名字</span>`}</button>
          <p aria-live="polite" ref=${(x) => { lineEl = x; }}></p>
        </div>
        <div class="bt-callbox" ref=${(x) => { callHost = x; }}></div>
      </header>
      <div class="sticky-bar cc-segbar" ref=${(x) => { seg = x; }}>${Seg(["正在做", "案子", "全部 bot"], view, (i) => { view = i; paint(floor); paintHead(floor, true); }, "看正在做的、看案子、看全部的 bot")}</div>
      <div ref=${(x) => { host = x; }}></div>
      <div class="bt-ais" role="group" aria-label="每家 AI 幾個在做" ref=${(x) => { aiHost = x; }}></div>`,
  });
  dock = html`<div class="bt-dock vellum"></div>`;
  el.append(dock);
  const drawChief = () => { face = ChiefFace({ size: "xl" }); mount(chief, face); };
  drawChief();

  paint(floor);
  paintHead(floor, false);
  mount(callHost, Call());

  el.onShow = () => {
    if (!hold.size) return;
    // 剛交代完：等畫面進來、調度員講完話，被點名的 bot 一個一個跳出去
    retrigger(face, "is-calling");
    later(() => { hold.clear(); sync({ gap: 190 }); }, 760);
  };
  const offCrew = crew.subscribe(() => { if (el.isConnected) { floor = read(); drawChief(); paint(floor); paintHead(floor, false); mount(callHost, Call()); } });
  el.onDestroy = () => { offCrew(); for (const t of timers) clearTimeout(t); timers.clear(); for (const g of ghosts) g.remove(); };
  return follow(el, { onClock }, () => sync());
}
