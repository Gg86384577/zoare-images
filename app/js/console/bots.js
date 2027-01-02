// 調度台 — bot 區。最上面說現在幾個在做（調度員站在旁邊），下面三種看法：
//   正在做   正在做事的 bot 一格一個、兩欄一樣大；等你同意的一塊淡黃、卡住的一塊淡紅、等著上場的排在最後。
//            最下面是待命的架子：交代一件事之後，被點名的 bot 從架子上跳到自己那一格開始做；做完再跳回來。
//   案子     一件事一塊：派了幾個 bot、各做到哪，哪幾個可以同時做
//   全部 bot 一家 AI 一段（Grok Bot、Claude、ChatGPT…），底下的 bot 排成型錄，可以改名、換角色、加新的
// 資料在 data/floor.js（現在的樣子）和 data/crew.js（名單）；這個檔只管畫和動。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { reduced, retrigger, countUp } from "../core/motion.js";
import { clockNow, desk, getTask, setPlaying, viewCtx } from "../data/console.js";
import { crew, chiefName, chiefNamed, getAi, teamOf } from "../data/crew.js";
import { floorOf, casesOf, rollCall, pctOf, markOf, spentOf, OUT_ZONES, ZONES } from "../data/floor.js";
import { SectionHead } from "../core/section.js";
import { follow, clockText, viewOf, SimNote, isLive, StateTag, TASK_STATE, LEVEL } from "./view.js";
import { Seg } from "./modules.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { AiTag, TeamStrip } from "./team.js";
import { UsageStrip } from "./usage.js";
import { Seat, AddSeat, BotSheet, BotEditor, AiSheet, AiEditor, ChiefSheet } from "./botsheets.js";

const VIEWS = ["work", "cases", "all"];
/* ---------------------------------------------------------------- 寫什麼字（手機 app 也用這幾個） */

export const VIEW_NAMES = ["正在做", "案子", "全部 bot"];
/** 最上面的大數字跟著看法換：幾個 bot 在做、幾個案子在跑、名單上幾個 bot */
export const bigOf = (view, c) => (view === "cases" ? [casesIn(), "個案子還在跑"] : view === "all" ? [c.total, "個 bot 在名單上"] : [c.work, "個 bot 正在做"]);
const casesIn = () => casesOf(desk.get(), viewCtx()).length;
/** 大數字下面那一行：還有幾個在等 */
export function restOf(c) {
  const rest = [c.wait && `${c.wait} 個等你`, c.stuck && `${c.stuck} 個卡住`, c.next && `${c.next} 個等上場`].filter(Boolean);
  return rest.length ? rest.join("・") : c.work ? "其他的都在待命" : `${c.idle} 個都在待命，隨時可以出動`;
}
/** 切換的那一排上面的小數字 */
export const segCount = (view, f) => (view === "work" ? f.counts.work : view === "cases" ? new Set(f.bots.flatMap((x) => (x.job ? [x.job.taskId] : []))).size : 0);
export const moreSay = (b) => (b.more ? `後面還有 ${b.more} 件` : "");
export const alsoSay = (b) => (b.also.length ? `同時還在：${b.also.map((x) => x.text).join("、")}` : "");
/** 等你同意、卡住了、等著上場的那一列：說明、右邊那顆按鈕 */
export const rowSay = (b) => `${b.job.note}${b.more ? `，後面還有 ${b.more} 件` : ""}`;
export const ROW_GO = { wait: "去同意", stuck: "去看看" };
export const REST = (calling) => ({ title: calling ? "馬上出動…" : "大家都在待命", text: "說一句話交代，被點名的 bot 就會跳出來開始做。" });
export const NO_CASES = { title: "現在沒有案子在跑", text: "交代一件事，這裡就會看到派了幾個 bot、各做到哪。" };
export const casesSay = (list) => `${list.length} 個案子還在跑，${list.filter((c) => c.count.run).length} 個有 bot 正在做。放在同一塊底上的 bot 可以同時做。`;
const COUNTS = [["run", "個正在做"], ["wait", "個等你同意"], ["stuck", "個卡住"], ["todo", "個還沒上場"], ["done", "個做完了"]];
/** 一個案子的那一塊：上面的小字、幾個 bot 各在幹嘛、狀態。v＝viewOf() */
export const caseSay = (c, v) => ({ meta: [c.recur || (LEVEL[c.level] || LEVEL.P4).label, v?.etaText].filter(Boolean).join("・"), sum: COUNTS.filter(([k]) => c.count[k]).map(([k, t]) => `${c.count[k]} ${t}`), st: TASK_STATE[v?.state] || TASK_STATE.queued });
/** 全部 bot 最下面三條路 */
export const WAYS = [
  { to: "link", icon: "link", title: "接上 AI", text: "一家接一次，它們就自己來領工作" },
  { to: "projects", icon: "folder", title: "專案與記憶", text: "每個 AI 記得什麼、東西放在哪" },
  { to: "", icon: "plus", title: "加一個 AI", text: "還有別的 AI 在幫你做事，也放進來" },
  { to: "modules", icon: "sliders", title: "功能開關與技能", text: "哪些功能要開、你說過的「以後都…」" },
];
/** 會自己長出 bot 的那兩家：標題下面寫一句 */
export const groupNote = (ai) => (/claude/i.test(ai.name) ? "開新專案、新 Code，會自己加進來" : /gpt/i.test(ai.name) ? "開新專案、新 Codex，會自己加進來" : "");
export const groupSay = ({ total, work }) => `${total} 個${work ? `・${work} 個在做` : ""}`;
/** 剛交代的那件事：調度員點了誰的名 */
export const callOf = (t) => (!t || t.state === "draft" || t.state === "cancelled" ? null : { kick: `${chiefName()}剛派出去`, title: t.title, text: rollCall(t) });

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
    const f = floorOf(desk.get(), viewCtx());
    if (!callId) return f;
    const bots = hold.size ? f.bots.map((b) => (hold.has(b.id) && b.job?.taskId === callId ? { ...b, zone: "idle", job: null } : b)) : f.bots;
    // 剛交代的那件事排最前面，跳出去的 bot 才會落在看得到的地方
    const mine = (b) => Number(b.job?.taskId === callId);
    return { ...f, bots, zones: Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z).sort((a, b) => mine(b) - mine(a))])) };
  }

  /* ---------------------------------------------------------------- 正在做 */

  const more = (b) => (b.more ? html`<span class="bt-more">${moreSay(b)}</span>` : null);

  /** 正在做的 bot：一格一個，做到幾成跟著時間長；真的 AI 在做的不知道還要多久，寫做了多久 */
  function Tile(b) {
    const j = b.job;
    return html`<button class="bt-tile" type="button" data-bot=${b.id} @click=${() => nav.push("task", { id: j.taskId })}>
      <span class="bt-tile-top">${BotFace(b, { state: "work", size: "" })}<b class=${`fat ${j.pct === null ? "is-spent" : ""}`} data-pct>${markOf(j, clockNow())}</b></span>
      <span class="bt-who"><b class="clamp-1">${b.name}</b>${AiTag(getAi(b.ai))}</span>
      <span class="bt-do"><b class=${j.fix ? "clamp-2" : "clamp-1"}>${j.text}</b><span class="clamp-2">${j.title}</span>${b.also.length ? html`<span class="clamp-1">${alsoSay(b)}</span>` : null}</span>
      <span class=${`progress ${j.pct === null ? "is-open" : "is-live"}`} aria-hidden="true" style=${`--v:${j.pct || 0}`} data-start=${j.start} data-end=${j.end}><i></i></span>
      <span class="bt-note">${j.note}${more(b)}<span class="sr-only">，看這個案子</span></span>
    </button>`;
  }

  /** 等你同意、卡住了、等著上場：一列一個。lead＝整頁最該按的那一個，只有它是黑的按鈕 */
  function Row(b, lead) {
    const j = b.job, z = b.zone;
    const go = z === "next" ? () => nav.push("task", { id: j.taskId }) : () => nav.push("inbox");
    const tail = ROW_GO[z];
    return html`<button class="list-row bt-row is-${z}" type="button" data-bot=${b.id} @click=${go}>
      ${BotFace(b, { state: z, size: "" })}
      <span class="col grow bt-row-main">
        <span class="bt-row-name"><b>${b.name}</b><span class="sr-only">，${ZONES[z].label}</span>${j.hard ? html`<span class="cc-gate">不能反悔</span>` : null}</span>
        <span class="clamp-2">${rowSay(b)}</span>
        <span class="clamp-1 t-2">${j.title}</span>
      </span>
      ${tail ? html`<span class="btn ${lead ? "btn-primary" : "btn-soft"} bt-row-go">${tail}</span>` : icon("chev-r", "ic-sm")}
    </button>`;
  }

  const BOX = { wait: "pg-lemon", stuck: "pg-alt" };
  function Zone(z, list, lead) {
    if (!list.length) return null;
    const head = SectionHead(html`${ZONES[z].label}<span class="num cx-n">${list.length}</span>`, { sub: ZONES[z].hint });
    if (z === "work") return html`<section class="section part" aria-label=${ZONES[z].label}>${head}<div class="bt-tiles ${list.length > 1 ? "" : "is-one"}">${list.map(Tile)}</div></section>`;
    return html`<section class="section part bt-zone is-${z}" aria-label=${ZONES[z].label}>${head}<div class=${BOX[z] ? `soft-box ${BOX[z]} bt-box` : "list"}>${list.map((b, i) => Row(b, lead && !i))}</div></section>`;
  }

  function WorkView(f) {
    const lead = OUT_ZONES.find((z) => (z === "wait" || z === "stuck") && f.zones[z].length);
    const out = OUT_ZONES.map((z) => Zone(z, f.zones[z], z === lead));
    if (out.some(Boolean)) return out;
    const none = REST(!!callId);
    return html`<section class="section part"><div class="soft-box bt-rest">
      <div class="bt-rest-row" aria-hidden="true">${f.bots.filter((b) => b.zone === "idle").slice(0, 4).map((b) => BotFace(b, { size: "" }))}</div>
      <p class="t-heading">${none.title}</p>
      <p class="t-body t-2">${none.text}</p>
      <button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>交代一件事</button>
    </div></section>`;
  }

  /** 待命的架子：貼在分頁列上面，左右滑 */
  function Dock(f) {
    const idle = f.bots.filter((b) => b.zone === "idle");
    return html`<button class="bt-dock-n" type="button" @click=${() => go(2)}><b class="fat">${idle.length}</b><span><span class="sr-only"> 個 bot </span>待命<span class="sr-only">，看全部的 bot</span></span></button>
      <div class="bt-dock-row" role="group" aria-label="待命的 bot">${idle.map((b) => html`<button class="bt-dock-bot" type="button" data-dock=${b.id} aria-label=${`${b.name}，待命中`} @click=${() => BotSheet(b.id)}>${BotFace(b, { size: "sm" })}<span>${b.name}</span></button>`)}</div>`;
  }

  /* ---------------------------------------------------------------- 案子 */

  function Case(c) {
    const n = c.count, v = viewOf(c.id), { meta, sum, st } = caseSay(c, v);
    return html`<button class="soft-box bt-case" type="button" data-case=${c.id} aria-label=${`${c.title}。${st.label}。${n.total} 個 bot：${sum.join("、")}`} @click=${() => nav.push("task", { id: c.id })}>
      <span class="tv-meta"><span>${meta}</span>${StateTag(st.cls, st.label)}</span>
      <b class="tv-title clamp-2">${c.title}</b>
      ${v ? TeamStrip(v, { size: "sm", name: "bot" }) : null}
      <span class="bt-case-sum"><span><b class="fat">${n.total}</b> 個 bot</span><span>${sum.join("・")}</span>
        <span class="bt-case-ai">${n.byAi.map((x) => html`<span class="ai-tag">${AiMark(x.ai)}${x.ai.name}${n.byAi.length > 1 ? ` ${x.n} 個` : ""}</span>`)}</span></span>
    </button>`;
  }
  function CasesView() {
    const list = casesOf(desk.get(), viewCtx());
    if (!list.length) return html`<section class="section part"><div class="soft-box bt-rest"><p class="t-heading">${NO_CASES.title}</p><p class="t-body t-2">${NO_CASES.text}</p><button class="btn btn-primary" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div></section>`;
    return html`<section class="section part bt-cases" aria-label="案子">
      <p class="t-caption t-2">${casesSay(list)}</p>
      ${list.map(Case)}
      <button class="btn btn-soft" type="button" @click=${() => nav.tab("tree")}>看樹狀圖</button>
    </section>`;
  }

  /* ---------------------------------------------------------------- 全部 bot */

  function AllView(f) {
    return html`<section class="section part" aria-label="AI 用量">${UsageStrip()}</section>
      ${f.byAi.map(({ ai, total, work }) => html`<section class="section part bt-group" aria-label=${ai.name}>
        <button class="section-head bt-group-head" type="button" @click=${() => AiSheet(ai.id)}>${AiMark(ai)}<b class="t-h1 clamp-1">${ai.name}</b><span class="sec-more">${groupSay({ total, work })}${icon("chev-r", "ic-xs")}</span></button>
        ${groupNote(ai) ? html`<p class="t-caption t-2 bt-grows">${groupNote(ai)}</p>` : null}
        <div class="bt-seats">${f.bots.filter((b) => b.ai === ai.id).map((b) => Seat(b, () => BotSheet(b.id)))}${AddSeat(() => BotEditor(null, { ai: ai.id }))}</div>
      </section>`)}
      <section class="section part"><div class="list">
        ${WAYS.map((w) => html`<button class="list-row" type="button" @click=${() => (w.to ? nav.push(w.to) : AiEditor())}>${icon(w.icon)}<span class="col grow"><b class="t-name">${w.title}</b><span class="t-caption t-2">${w.text}</span></span>${icon("chev-r", "ic-sm chev")}</button>`)}
      </div></section>`;
  }

  /* ---------------------------------------------------------------- 最上面：調度員、每家 AI */

  function paintHead(f, animate) {
    const c = f.counts, [n, tail] = bigOf(VIEWS[view], c);
    if (animate) countUp(countEl, n, { from: Number(countEl.textContent) || 0, ms: 420 }); else setText(countEl, String(n));
    setText(tailEl, tail);
    setText(lineEl, restOf(c));
    setText(nameEl, chiefName());
    face.classList.toggle("is-work", c.work > 0);
    face.classList.toggle("is-idle", !c.work);
    const playing = desk.get().playing;
    chip.replaceChildren(icon(playing ? "pause" : "play", "ic-xs"), html`<span>示範時間 </span>`, html`<b class="num" data-clock>${clockText()}</b>`, html`<span class="sr-only">${playing ? "，快轉中，點一下暫停" : "，暫停中，點一下繼續"}</span>`);
    mount(aiHost, f.byAi.map(({ ai, total, work }) => html`<button class="bt-ai" type="button" @click=${() => AiSheet(ai.id)}>
      <span class="bt-ai-n"><b class="fat">${work}</b>／${total} 在做<span class="sr-only">（${total} 個 bot，${work} 個正在做）</span></span>
      <span class="bt-ai-name">${AiMark(ai)}<b class="clamp-1">${ai.name}</b></span>
    </button>`));
    const ais = f.byAi.length;      // 四家排兩排兩個；五、六家一排三個，不夠的放中間
    aiHost.style.setProperty("--n", String(ais === 4 ? 2 : Math.min(3, ais)));
    aiHost.classList.toggle("is-4", ais === 4);
  }

  function Call() {
    const c = callOf(callId ? getTask(callId) : null);
    return c && html`<div class="bt-call fx-rise" role="status">
      <p class="t-2">${c.kick}</p>
      <p class="t-title clamp-2">${c.title}</p>
      <p>${c.text}</p>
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
    for (const [i, b] of [...seg.querySelectorAll("button")].entries()) { const n = segCount(VIEWS[i], f); b.querySelector(".bt-seg-n")?.remove(); if (n) b.append(html`<i class="bt-seg-n">${n}</i>`); }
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
      const start = Number(bar.dataset.start), open = bar.classList.contains("is-open"), pct = pctOf({ start, end: Number(bar.dataset.end) }, now);
      if (!open) bar.style.setProperty("--v", String(pct));
      setText(bar.parentElement.querySelector("[data-pct]"), open ? spentOf(start, now) : `${pct}%`);
    }
    for (const n of el.querySelectorAll("[data-clock]")) setText(n, clockText(now));
  }

  /* ---------------------------------------------------------------- 版面 */

  const el = Screen({
    title: "bot",
    root: true,
    pg: "cover",
    mast: "own",
    className: "bt",
    left: html`<button class="tv-clock" type="button" hidden=${isLive} ref=${(x) => { chip = x; }} @click=${() => { setPlaying(!desk.get().playing); paintHead(floor, false); }}></button>`,
    right: html`<button class="icon-btn" type="button" aria-label="每個月用量" @click=${() => nav.push("usage")}>${icon("chart")}</button>`,
    body: html`
      <header class="mast pg-cover grain ov-hero bt-hero">
        <button class="bt-name" type="button" @click=${ChiefSheet}><b ref=${(x) => { nameEl = x; }}></b>${icon("edit", "ic-xs")}${chiefNamed() ? null : html`<span>幫它取名字</span>`}</button>
        <h1 class="ov-say" data-title><b class="fat ov-n" ref=${(x) => { countEl = x; }}>0</b><span class="ov-w fx-print" ref=${(x) => { tailEl = x; }}></span></h1>
        <p class="ov-live" aria-live="polite" ref=${(x) => { lineEl = x; }}></p>
        <button class="ov-chief bt-chief fx-place" type="button" aria-label="幫它取名字、換角色" ref=${(x) => { chief = x; }} @click=${ChiefSheet}></button>
        <div class="cx-nums bt-ais" role="group" aria-label="每家 AI 幾個在做" ref=${(x) => { aiHost = x; }}></div>
        <div class="bt-callbox" ref=${(x) => { callHost = x; }}></div>
      </header>
      ${SimNote({ rest: true })}
      <div class="sticky-bar cc-segbar" ref=${(x) => { seg = x; }}>${Seg(VIEW_NAMES, view, (i) => { view = i; paint(floor); paintHead(floor, true); }, "看正在做的、看案子、看全部的 bot")}</div>
      <div ref=${(x) => { host = x; }}></div>`,
  });
  dock = html`<div class="bt-dock vellum"></div>`;
  el.append(dock);
  const drawChief = () => { face = ChiefFace({ size: "lg" }); mount(chief, face); };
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
