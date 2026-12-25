// 調度台 — 一個功能的細節：它是做什麼的、誰負責（可以換別的 bot）、開著還是關著、現在在做什麼、後面排了什麼、
// 今天做完什麼、哪幾種事直接做還是先問你（可以改）、哪些技能管到它。開著的時候會跟著示範時間更新。
// 最上面一塊淡色：名字、現在怎樣、三個數字；下面全白，一段一個標題。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { SectionHead } from "../core/section.js";
import { bump, countUp } from "../core/motion.js";
import { openSheet } from "../core/sheet.js";
import { desk, clockNow, plan, isReal } from "../data/console.js";
import { comer } from "../data/work.js";
import { getModule, ASKS, LANES, effectName, skillTouches, sleeping, periodText, ASLEEP, isOn } from "../data/dispatch.js";
import { crew, chiefName, listAis, listBots, getBot, botOf, getAi, dutyText, moveModule } from "../data/crew.js";
import { follow, StateTag } from "./view.js";
import { BotFace } from "./botface.js";
import { FaceOf, AiTag } from "./team.js";
import { undoToast } from "./botsheets.js";
import { AskRow } from "./askrow.js";
import { flipModule } from "./modules.js";
import { paint, patchLive, clockAt, setText } from "./inbox.js";

const OPEN = (t) => !["draft", "cancelled", "done"].includes(t.state);

/** 這個功能會碰到哪幾種「平常會先問你」的事，什麼情況才會碰到 */
const RAW = new Set(["vendor", "catalog", "cs", "ship", "post", "blast"]);      // 可能把廠商原檔傳出去的
export const WHEN = { erase: "交代裡有說要刪的時候", raw: "要把原檔傳給別人的時候", back: "要退款的時候", cost: "要付錢出去的時候" };
export const asksIn = (id) => ASKS.filter((a) => a.home.includes(id) || (a.id === "raw" && RAW.has(id)));

/** 這個功能手上的事：正在做的、排著的（等你同意、卡住的排前面）、今天做完的 */
export function workOf(id, now) {
  const slots = plan().slots;
  const day0 = new Date(now).setHours(0, 0, 0, 0);
  let running = null;
  const queue = [], done = [];
  for (const t of desk.get().tasks) {
    if (t.state === "draft") continue;
    for (const s of t.steps) {
      if (s.module !== id) continue;
      if (s.state === "done") { if (t.state !== "cancelled" && (s.end || 0) >= day0) done.push({ task: t, step: s }); continue; }
      if (!OPEN(t)) continue;
      if (s.state === "run") { running = { task: t, step: s }; continue; }
      const slot = slots.find((x) => x.taskId === t.id && x.stepId === s.id);
      queue.push({ task: t, step: s, start: slot?.start, turn: !!slot?.turn, paused: t.state === "paused" });
    }
  }
  const rank = (r) => (r.step.state === "wait" ? 0 : r.step.state === "stuck" ? 1 : r.paused ? 3 : 2);
  queue.sort((a, b) => rank(a) - rank(b) || (a.start || Infinity) - (b.start || Infinity));
  done.sort((a, b) => (b.step.end || 0) - (a.step.end || 0));
  return { running, queue, done };
}

/** 現在的狀況 → [小標的顏色, 說法, 臉的表情] */
export const STATE = {
  off: ["", "關著", "off"],
  run: ["is-run", "正在做", "run"],
  stuck: ["is-stuck", "卡住了", "stuck"],
  wait: ["is-need", "等你同意", "wait"],
  idle: ["", "待命", "idle"],
};
export const stateOf = (on, w) => (!on ? "off" : w.running ? "run" : w.queue.some((r) => r.step.state === "stuck" && !r.paused) ? "stuck" : w.queue.some((r) => r.step.state === "wait" && !r.paused) ? "wait" : "idle");

/** 沒在做事的時候，說一句為什麼 */
export function idleText(on, w) {
  if (!on) return "打開上面的開關，它才會接事情。";
  const wait = w.queue.filter((r) => r.step.state === "wait" && !r.paused).length;
  if (wait) return `有 ${wait} 站在等你同意，你點頭它就接著做。`;
  if (w.queue.some((r) => r.step.state === "stuck" && !r.paused)) return "有一站卡住了，等你處理。";
  return w.queue.some((r) => !r.paused) ? "排著的事輪到了就會開始。" : w.queue.length ? "手上的事先停著。" : "有事交代下來，馬上就能做。";
}

/** 排著的那一站現在是什麼狀況 → 小標（預計幾點的只寫字） */
export function queueState(r, now, on) {
  if (r.paused) return { text: "暫停中", tag: "" };
  if (r.step.state === "wait") return { text: "等你同意", tag: "is-need" };
  if (r.step.state === "stuck") return { text: "卡住了", tag: "is-stuck" };
  if (!on) return { text: "先停住", tag: "" };
  if (isReal()) { const c = comer(r.step); return { text: r.start ? `${clockAt(r.start, now)} 以後` : r.turn ? (c.k === "none" ? `等 ${c.name} 接上` : `等 ${c.name || "AI"} 來領`) : "排隊中", tag: null }; }      // 真的有 AI 在做：不猜幾點
  return { text: r.start ? `約 ${clockAt(r.start, now)}` : "排隊中", tag: null };
}

/** 正在做的那一站下面那句：真的 AI 在做的只寫幾點開始，不猜幾點好 */
export const runSay = (step) => (isReal() ? `${hm(step.start)} 開始` : `大約 ${hm(step.end)} 好`);

/** 這一頁的標題和沒有東西的時候寫的（iPhone 版也用這一份） */
export const MOD = {
  gone: ["找不到這個功能", "它可能改名或拿掉了。"], who: "負責的 bot", nobody: "還沒有人", swap: "換人", swapSay: "換了之後，新的和排著的都交給那個 bot。", mine: "現在是它",
  nums: ["站在排隊", "站今天做完", "分鐘做一站", "條技能管它"], now: "現在在做", free: "現在有空", shut: "關著，沒有在做事", queue: "排隊中", give: "交代一件事", done: "今天做完的", doneNone: "今天還沒有做完的事，做完的會列在這裡。",
  asks: "要不要先問你", asksSub: "打開是直接做，關掉是先問你", out: "它會把東西送到外面，只在這段時間做，其他時間先排著。", skills: "會影響它的技能", tell: "去交代",
};
export const queueNone = (m) => `現在沒有。交代的事需要「${m.name}」時，${chiefName()}會自動排進來。`;
export const asksNone = (m) => `「${m.name}」做的事都收得回來，不會另外停下來問你。做完會寫在動態裡。`;
export const skillsNone = (m) => `還沒有。交代時說「以後${m.name}都…」，${chiefName()}就會記住。`;
/** 開關下面那行小字：n＝手上幾站 */
export const switchSay = (on, n) => (on
  ? (n ? `關掉的話，手上的 ${n} 站會先停住，打開或換別的 bot 做才會繼續。` : `關掉的話，${chiefName()}就不會派這種事。`)
  : (n ? `手上的 ${n} 站先停住了，打開就會接著做。` : `${chiefName()}現在不會派這種事，打開就能用。`));
export const switchWord = (on) => (on ? "開著" : "關著");
/** 對外發送的時段：「08:00–23:00」 */
export const spanText = () => { const [from, to] = desk.get().settings.window; return `${String(from).padStart(2, "0")}:00–${String(to).padStart(2, "0")}:00`; };
/** 管得到這個功能的技能：專門管它的排前面 */
export const skillsOn = (id) => desk.get().skills.filter((k) => skillTouches(k, id)).sort((a, b) => (b.scope?.includes(id) ? 1 : 0) - (a.scope?.includes(id) ? 1 : 0) || (b.at || 0) - (a.at || 0));
/** 大標下面三格數字的第三格：示範是一站做幾分鐘；真的 AI 在做的時候要多久不猜，改寫有幾條技能管它 */
export const lastNum = (id) => (isReal() ? { n: skillsOn(id).length, text: MOD.nums[3] } : { n: getModule(id).minutes, text: MOD.nums[2] });
/** 技能上面那行小字：會改變什麼、為什麼管得到它 */
export const skillKick = (k, id) => `${effectName(k)}・${!isOn(k) ? "關著，不會套用" : periodText(k) ? periodText(k) : sleeping(k, desk.get().skills) ? ASLEEP[sleeping(k, desk.get().skills)] : { scoped: "專門管這個功能", out: "對外發出去的站都適用", face: "給客人看的站都適用", all: "所有功能都適用", via: `有${(k.scope || []).map((x) => getModule(x)?.name).filter(Boolean).join("、")}的事，從這一站發出去之前會先問` }[skillTouches(k, id)]}`;
/** 可以交給誰：照每家 AI 分開列，現在負責的那一家排最前面 → [{ ai, bots: [{ bot, does, mine }] }] */
export function moversOf(id) {
  const from = botOf(id), does = (b) => (!b.mods.length ? "還沒分工作" : dutyText(b) === b.name ? getModule(b.mods[0]).desc : `負責：${dutyText(b)}`);
  return listAis().map((ai) => ({ ai, bots: listBots(ai.id).map((b) => ({ bot: b, does: does(b), mine: b.id === from?.id })) })).filter((g) => g.bots.length).sort((a, b) => (b.ai.id === from?.ai) - (a.ai.id === from?.ai));
}
/** 把這個功能交給別的 bot */
export function giveTo(id, botId) {
  const from = botOf(id), m = getModule(id), to = getBot(botId);
  if (!m || !to) return;
  moveModule(id, botId);
  undoToast(`「${m.name}」改由「${to.name}」負責`, () => { if (from && getBot(from.id)) moveModule(id, from.id); });
}

export default function ModuleScreen({ params }) {
  const id = params.id;
  const m = getModule(id);
  if (!m) {
    return Screen({
      title: "功能", back: true, className: "mo",
      body: html`<div class="section"><div class="empty">${icon("search")}<p class="t-title">${MOD.gone[0]}</p><p class="t-caption">${MOD.gone[1]}</p>
        <button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button></div></div>`,
    });
  }

  let faceHost, stHost, whoHost, swInput, swLabel, swNote, nowHost, queueHost, queueCount, doneHost, doneCount, skillHost, outHost;
  const asks = asksIn(id).map((a) => AskRow(a, { module: id, when: WHEN[a.id] }));
  const nums = {};
  let shown = null;       // 畫面上那三個數字現在是多少（有變才彈一下）

  const open = () => desk.get().modulesOn[id] !== false;      // 這個功能開著嗎（技能開著嗎是 dispatch.js 的 isOn）

  /** 換人：把這個功能交給別的 bot（照每家 AI 分開列，現在負責的那一家排最前面） */
  function openMove() {
    const s = openSheet({
      title: `「${m.name}」交給誰`,
      body: html`<p class="t-body t-2">${MOD.swapSay}</p>
        ${moversOf(id).map(({ ai, bots }) => html`<div>
          <h3 class="mo-ai">${AiTag(ai)}</h3>
          <div class="list">${bots.map(({ bot: b, does, mine }) => html`<button class="list-row mo-bot" type="button" disabled=${mine} @click=${() => { s.close(); giveTo(id, b.id); }}>
            ${BotFace(b, { size: "" })}
            <span class="col grow"><span class="t-title">${b.name}</span><span class="t-caption t-2 clamp-2">${does}</span></span>
            ${mine ? html`<span class="tag">${MOD.mine}</span>` : icon("chev-r", "ic-sm chev")}
          </button>`)}</div>
        </div>`)}`,
    });
  }

  /** 誰負責這個功能：大臉（跟著現在的狀況變表情）、名字、哪一家 AI、換人 */
  function drawWho(st) {
    const b = botOf(id), ai = getAi(b?.ai);
    paint(faceHost, JSON.stringify([st, b]), () => FaceOf(id, { state: STATE[st][2], size: "lg" }));
    paint(whoHost, JSON.stringify([b, ai]), () => html`
      <span class="col grow"><span class="t-caption t-2">${MOD.who}</span><span class="mo-who-n"><b class="t-title">${b?.name || MOD.nobody}</b>${AiTag(ai, b?.name)}</span></span>
      <button class="btn btn-soft" type="button" aria-label=${`換人：把「${m.name}」交給別的 bot`} @click=${openMove}>${icon("swap")}${MOD.swap}</button>`);
  }

  function drawHero(w) {
    const on = open();
    const st = stateOf(on, w);
    paint(stHost, st, () => StateTag(STATE[st][0], STATE[st][1]));
    drawWho(st);
    swInput.checked = on;
    const n = w.queue.length + (w.running ? 1 : 0);
    setText(swLabel, switchWord(on));
    setText(swNote, switchSay(on, n));
    const next = { queue: w.queue.length, done: w.done.length };
    for (const k of Object.keys(next)) {
      if (shown && shown[k] !== next[k]) { nums[k].textContent = String(next[k]); bump(nums[k]); }
    }
    if (shown) shown = next;
  }

  function drawNow(w) {
    const on = open();
    const r = w.running;
    paint(nowHost, JSON.stringify([on, r && [r.task.id, r.step.id, r.task.title, r.step.text, r.step.start, r.step.end], idleText(on, w)]), () => (r
      ? html`<button class="mo-now soft-box" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
          <b class="t-title clamp-3">${r.task.title}</b><span class="t-name t-2">${r.step.text}</span>
          ${r.step.lease ? html`<span class="progress is-open"><i></i></span>` : html`<span class="progress is-live" data-run=${`${r.step.start},${r.step.end}`} style="--v:0"><i></i></span>`}
          <span class="t-caption t-2">${runSay(r.step)}</span>
        </button>`
      : html`<div class="mo-idle soft-box"><b class="t-title">${on ? MOD.free : MOD.shut}</b><span class="t-name t-2">${idleText(on, w)}</span></div>`));
  }

  function drawQueue(w, now) {
    if (queueCount.textContent !== String(w.queue.length)) queueCount.textContent = String(w.queue.length);
    queueCount.hidden = !w.queue.length;
    paint(queueHost, JSON.stringify(w.queue.map((r) => [r.task.id, r.step.id, r.task.title, r.step.text, queueState(r, now, open()).text])), () => (w.queue.length
      ? html`<div class="list">${w.queue.map((r) => {
          const q = queueState(r, now, open());
          return html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
            <span class="col grow"><b class="t-name t-strong clamp-1">${r.task.title}</b><span class="t-caption t-2 clamp-1">${r.step.text}</span></span>
            ${q.tag === null ? html`<span class="t-caption t-2 nowrap">${q.text}</span>` : StateTag(q.tag, q.text)}
          </button>`;
        })}</div>`
      : html`<div class="mo-zero"><p class="mo-none">${queueNone(m)}</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>${MOD.give}</button></div>`));
  }

  function drawDone(w) {
    if (doneCount.textContent !== String(w.done.length)) doneCount.textContent = String(w.done.length);
    doneCount.hidden = !w.done.length;
    paint(doneHost, JSON.stringify(w.done.map((r) => [r.task.id, r.step.id, r.task.title, r.step.out, r.step.end])), () => (w.done.length
      ? html`<div class="list">${w.done.map((r) => html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
          <b class="num mo-time">${r.step.end ? hm(r.step.end) : ""}</b>
          <span class="col grow"><b class="t-name t-strong clamp-1">${r.task.title}</b><span class="t-caption t-2 clamp-1">${r.step.out || m.done}</span></span>
          ${icon("chev-r", "ic-sm chev")}
        </button>`)}</div>`
      : html`<p class="mo-none">${MOD.doneNone}</p>`));
  }

  function drawSkills() {
    const list = skillsOn(id);
    setText(nums.last, String(lastNum(id).n));
    paint(skillHost, JSON.stringify(list.map((k) => [k.id, k.name, k.raw, k.effect, k.on, k.from, k.until, k.scope?.length])), () => (list.length
      ? html`<div class="list">${list.map((k) => html`<button class="list-row mo-skill ${isOn(k) ? "" : "is-off"}" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>
          <span class="col grow g1">
            <span class="t-caption t-2">${skillKick(k, id)}</span>
            <b class="t-title clamp-2">${k.name}</b>
          </span>
          ${icon("chev-r", "ic-sm chev")}
        </button>`)}</div>`
      : html`<div class="mo-zero"><p class="mo-none">${skillsNone(m)}</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.tab("give", { prefill: `以後${m.name}都` })}>${MOD.tell}</button></div>`));
  }

  function drawGates() {
    const span = spanText();
    for (const k of asks) k.sync(desk.get().skills);
    if (m.out) paint(outHost, span, () => html`<button class="mo-out soft-box" type="button" @click=${() => nav.push("cset")}><b class="fat">${span}</b><span>${MOD.out}</span>${icon("chev-r", "ic-sm chev")}</button>`);
  }

  function draw() {
    const now = clockNow();
    const w = workOf(id, now);
    drawHero(w);
    drawNow(w);
    drawQueue(w, now);
    drawDone(w);
    drawSkills();
    drawGates();
    patchLive(el);
  }

  const Part = (title, count, inside) => html`<section class="section part" aria-label=${title}>
    <h2 class="t-h1">${title}${count ? html`<b class="cx-n num" hidden ref=${count}></b>` : null}</h2>${inside}</section>`;
  const el = Screen({
    title: m.name,
    back: true,
    pg: "cover",
    mast: "own",
    className: "mo",
    body: html`
      <header class="mast pg-cover grain mo-top">
        <p class="mo-state"><span ref=${(x) => { stHost = x; }}></span>${LANES[m.lane]}</p>
        <h1 class="mast-t" data-title>${m.name}</h1>
        <p class="mast-sub">${m.desc}</p>
        <div class="mo-face fx-place" ref=${(x) => { faceHost = x; }}></div>
        <div class="cx-nums">
          <div><b class="fat" ref=${(x) => { nums.queue = x; }}>0</b><span>${MOD.nums[0]}</span></div>
          <div><b class="fat" ref=${(x) => { nums.done = x; }}>0</b><span>${MOD.nums[1]}</span></div>
          <div><b class="fat" ref=${(x) => { nums.last = x; }}>${lastNum(id).n}</b><span>${lastNum(id).text}</span></div>
        </div>
      </header>
      <section class="section" aria-label="誰負責、開著還是關著"><div class="list is-plain">
        <div class="list-row mo-who" role="group" aria-label="誰負責這個功能" ref=${(x) => { whoHost = x; }}></div>
        <div class="list-row mo-switch">
          <span class="col grow"><b class="t-title" ref=${(x) => { swLabel = x; }}></b><span class="t-caption t-2" ref=${(x) => { swNote = x; }}></span></span>
          <label class="switch"><input type="checkbox" aria-label=${`${m.name}開著`} ref=${(x) => { swInput = x; }} @change=${() => flipModule(id)}><i></i></label>
        </div>
      </div></section>
      ${Part(MOD.now, null, html`<div ref=${(x) => { nowHost = x; }}></div>`)}
      ${Part(MOD.queue, (x) => { queueCount = x; }, html`<div ref=${(x) => { queueHost = x; }}></div>`)}
      ${Part(MOD.done, (x) => { doneCount = x; }, html`<div ref=${(x) => { doneHost = x; }}></div>`)}
      <section class="section part" aria-label=${MOD.asks}>
        ${SectionHead(MOD.asks, { sub: asks.length ? MOD.asksSub : "" })}
        ${asks.length ? html`<div class="list">${asks.map((k) => k.el)}</div>` : html`<p class="mo-none">${asksNone(m)}</p>`}
        ${m.out ? html`<div ref=${(x) => { outHost = x; }}></div>` : null}
      </section>
      ${Part(MOD.skills, null, html`<div ref=${(x) => { skillHost = x; }}></div>`)}`,
  });

  draw();
  el.onShow = () => {
    const w = workOf(id, clockNow());
    countUp(nums.queue, w.queue.length);
    countUp(nums.done, w.done.length);
    shown = { queue: w.queue.length, done: w.done.length };
    requestAnimationFrame(() => requestAnimationFrame(() => patchLive(el)));     // 進度條從 0 長出來
  };
  el.onDestroy = crew.subscribe(() => draw());      // 換人、改名字、換顏色：臉和名字馬上跟著變
  return follow(el, { onClock: () => patchLive(el) }, draw);
}
