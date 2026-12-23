// 調度台 — 一個功能的細節：它是做什麼的、誰負責（可以換別的 bot）、開著還是關著、現在在做什麼、後面排了什麼、
// 今天做完什麼、哪些技能管到它、它的哪些動作一定先問你。開著的時候會跟著示範時間更新。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, countUp } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { Stamp } from "../core/print.js";
import { desk, clockNow, plan, toggleModule } from "../data/console.js";
import { getModule, LANES, effectName, skillTouches } from "../data/dispatch.js";
import { crew, chiefName, listAis, listBots, getBot, botOf, getAi, dutyText, moveModule } from "../data/crew.js";
import { follow } from "./view.js";
import { BotFace } from "./botface.js";
import { FaceOf, AiTag } from "./team.js";
import { undoToast } from "./botsheets.js";
import { sure, paint, patchLive, clockAt, noUndoText, setText } from "./inbox.js";

const OPEN = (t) => !["draft", "cancelled", "done"].includes(t.state);

/** 交代裡提到特定的事時，這幾個功能也會先問（照調度員的規則） */
const EXTRA_GATES = {
  archive: [{ text: "刪除檔案", hard: true, when: "交代裡有說要刪的時候" }],
  vendor: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  catalog: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  cs: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  ship: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  post: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  blast: [{ text: "把廠商原檔傳出去", hard: true, when: "要把原檔傳給別人的時候" }],
  recon: [{ text: "付款／退款", hard: true, when: "要退款或付錢出去的時候" }],
};

/** 這個功能手上的事：正在做的、排著的（等你同意、卡住的排前面）、今天做完的 */
function workOf(id, now) {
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
      queue.push({ task: t, step: s, start: slots.find((x) => x.taskId === t.id && x.stepId === s.id)?.start, paused: t.state === "paused" });
    }
  }
  const rank = (r) => (r.step.state === "wait" ? 0 : r.step.state === "stuck" ? 1 : r.paused ? 3 : 2);
  queue.sort((a, b) => rank(a) - rank(b) || (a.start || Infinity) - (b.start || Infinity));
  done.sort((a, b) => (b.step.end || 0) - (a.step.end || 0));
  return { running, queue, done };
}

/** 現在的狀況 → [說法, 臉的表情, 那一頁的顏色] */
const STATE = {
  off: ["關著", "off", "paper"],
  run: ["正在做", "run", "sky"],
  stuck: ["卡住了", "stuck", "alt"],
  wait: ["等你同意", "wait", "lemon"],
  idle: ["待命", "idle", "cover"],
};
const stateOf = (on, w) => (!on ? "off" : w.running ? "run" : w.queue.some((r) => r.step.state === "stuck") ? "stuck" : w.queue.some((r) => r.step.state === "wait") ? "wait" : "idle");

/** 沒在做事的時候，說一句為什麼 */
function idleText(on, w) {
  if (!on) return "打開上面的開關，它才會接事情。";
  const wait = w.queue.filter((r) => r.step.state === "wait" && !r.paused).length;
  if (wait) return `有 ${wait} 站在等你同意，你點頭它就接著做。`;
  if (w.queue.some((r) => r.step.state === "stuck" && !r.paused)) return "有一站卡住了，等你處理。";
  return w.queue.length ? "排著的事輪到了就會開始。" : "有事交代下來，馬上就能做。";
}

/** 排著的那一站現在是什麼狀況（字＋顏色＋前面的小圓點） */
function queueState(r, now, on) {
  if (r.paused) return { text: "暫停中", cls: "t-2", mark: icon("pause", "ic-xs"), st: "is-wait" };
  if (r.step.state === "wait") return { text: "等你同意", cls: "t-need", mark: "你", st: "is-need" };
  if (r.step.state === "stuck") return { text: "卡住了", cls: "t-warn", mark: "!", st: "is-stuck" };
  if (!on) return { text: "先停住", cls: "t-2", mark: icon("pause", "ic-xs"), st: "is-wait" };
  return { text: r.start ? `預計 ${clockAt(r.start, now)}` : "排隊中", cls: "t-2", mark: icon("clock", "ic-xs"), st: "is-wait" };
}

export default function ModuleScreen({ params }) {
  const id = params.id;
  const m = getModule(id);
  if (!m) {
    return Screen({
      title: "功能", back: true, className: "mo",
      body: html`<div class="section"><div class="empty">${icon("search")}<p class="t-title">找不到這個功能</p><p class="t-caption">它可能改名或拿掉了。</p>
        <button class="btn btn-ghost" type="button" @click=${() => nav.pop()}>回上一頁</button></div></div>`,
    });
  }

  let heroEl, faceHost, stEl, whoHost, swInput, swLabel, swNote, nowHost, queueHost, queueCount, doneHost, doneCount, skillHost, gateHost;
  const nums = {};
  let shown = null;       // 畫面上那三個數字現在是多少（有變才彈一下）

  const isOn = () => desk.get().modulesOn[id] !== false;

  /** 開／關這個功能；關掉前如果手上有事，先說清楚會怎樣 */
  async function flipSwitch() {
    const on = isOn();
    const w = workOf(id, clockNow());
    const n = w.queue.length + (w.running ? 1 : 0);
    if (on && n) {
      const ok = await sure({ title: `關掉「${m.name}」？`, text: `手上的 ${n} 站會先停住，等你打開或換別的 bot 做才會繼續。`, yes: "關掉" });
      if (!ok) { swInput.checked = true; return; }
    }
    toggleModule(id);
    if (on) toast(n ? `「${m.name}」關掉了，手上的 ${n} 站先停住` : `「${m.name}」關掉了，之後先不做`, { icon: "pause" });
    else toast(`「${m.name}」打開了${n ? `，接著做手上的 ${n} 站` : ""}`, { icon: "play" });
  }

  /** 換人：把這個功能交給別的 bot（照每家 AI 分開列，現在負責的那一家排最前面） */
  function openMove() {
    const from = botOf(id);
    const does = (b) => (!b.mods.length ? "還沒分工作" : dutyText(b) === b.name ? getModule(b.mods[0]).desc : `負責：${dutyText(b)}`);
    const groups = listAis().map((ai) => ({ ai, bots: listBots(ai.id) })).filter((g) => g.bots.length).sort((a, b) => (b.ai.id === from?.ai) - (a.ai.id === from?.ai));
    const s = openSheet({
      title: `「${m.name}」交給誰`,
      body: html`<p class="t-body t-2">換了之後，新的和排著的都交給那個 bot。</p>
        ${groups.map(({ ai, bots }) => html`<div>
          <h3 class="mo-ai">${AiTag(ai)}</h3>
          <div class="list">${bots.map((b) => html`<button class="list-row mo-bot" type="button" disabled=${b.id === from?.id} @click=${() => {
            s.close();
            moveModule(id, b.id);
            undoToast(`「${m.name}」改由「${b.name}」負責`, () => { if (from && getBot(from.id)) moveModule(id, from.id); });
          }}>
            ${BotFace(b, { size: "" })}
            <span class="col grow"><span class="t-title">${b.name}</span><span class="t-caption t-2 clamp-2">${does(b)}</span></span>
            ${b.id === from?.id ? html`<span class="row g1 t-caption t-strong t-action nowrap">${icon("check", "ic-xs")}現在是它</span>` : icon("chev-r", "ic-sm chev")}
          </button>`)}</div>
        </div>`)}`,
    });
  }

  /** 誰負責這個功能：大臉（跟著現在的狀況變表情）、名字、哪一家 AI、換人 */
  function drawWho(st) {
    const b = botOf(id), ai = getAi(b?.ai);
    paint(faceHost, JSON.stringify([st, b]), () => FaceOf(id, { state: STATE[st][1], size: "xl" }));
    paint(whoHost, JSON.stringify([b, ai]), () => html`
      <span class="col grow"><span class="mo-label">負責的 bot</span><span class="mo-who-n"><span class="t-title">${b?.name || "還沒有人"}</span>${AiTag(ai)}</span></span>
      <button class="btn btn-ghost" type="button" aria-label=${`換人：把「${m.name}」交給別的 bot`} @click=${openMove}>${icon("swap")}換人</button>`);
  }

  function drawHero(w) {
    const on = isOn();
    const st = stateOf(on, w);
    for (const [, , pg] of Object.values(STATE)) for (const n of [heroEl, el.querySelector(".navbar")]) n.classList.toggle(`pg-${pg}`, pg === STATE[st][2]);
    setText(stEl, STATE[st][0]);
    drawWho(st);
    swInput.checked = on;
    const n = w.queue.length + (w.running ? 1 : 0);
    setText(swLabel, on ? "開著" : "關著");
    setText(swNote, on
      ? (n ? `關掉的話，手上的 ${n} 站會先停住，打開或換別的 bot 做才會繼續。` : `關掉的話，${chiefName()}就不會派這種事。`)
      : (n ? `手上的 ${n} 站先停住了，打開就會接著做。` : `${chiefName()}現在不會派這種事，打開就能用。`));
    const next = { queue: w.queue.length, done: w.done.length };
    for (const k of Object.keys(next)) {
      if (shown && shown[k] !== next[k]) { nums[k].textContent = String(next[k]); bump(nums[k]); }
    }
    if (shown) shown = next;
  }

  function drawNow(w) {
    const on = isOn();
    const r = w.running;
    paint(nowHost, JSON.stringify([on, r && [r.task.id, r.step.id, r.task.title, r.step.text, r.step.start, r.step.end], idleText(on, w)]), () => (r
      ? html`<button class="mo-now" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
          <span class="col g1"><b class="t-heading clamp-3">${r.task.title}</b><span class="t-name">${r.step.text}</span></span>
          <span class="mo-eta">約<b class="fat">${hm(r.step.end)}</b>好</span>
          <span class="progress progress-lg is-live" data-run=${`${r.step.start},${r.step.end}`} style="--v:0"><i></i></span>
        </button>`
      : html`<div class="mo-idle"><b class="t-h1">${on ? "現在有空" : "關著，沒有在做事"}</b><span class="t-name">${idleText(on, w)}</span></div>`));
  }

  function drawQueue(w, now) {
    if (queueCount.textContent !== String(w.queue.length)) queueCount.textContent = String(w.queue.length);
    queueCount.hidden = !w.queue.length;
    paint(queueHost, JSON.stringify(w.queue.map((r) => [r.task.id, r.step.id, r.task.title, r.step.text, queueState(r, now, isOn()).text])), () => (w.queue.length
      ? html`<div class="list">${w.queue.map((r) => {
          const q = queueState(r, now, isOn());
          return html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
            <span class="station ${q.st}">${q.mark}</span>
            <span class="col grow"><b class="t-name clamp-1">${r.task.title}</b><span class="t-micro t-2 clamp-1">${r.step.text}</span></span>
            <b class="t-micro nowrap ${q.cls}">${q.text}</b>
          </button>`;
        })}</div>`
      : html`<div class="mo-zero"><p class="t-title">沒有事在排隊</p><p class="t-name">交代的事需要「${m.name}」時，${chiefName()}會自動排進來。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>交代一件事</button></div>`));
  }

  function drawDone(w) {
    if (doneCount.textContent !== String(w.done.length)) doneCount.textContent = String(w.done.length);
    doneCount.hidden = !w.done.length;
    paint(doneHost, JSON.stringify(w.done.map((r) => [r.task.id, r.step.id, r.task.title, r.step.out, r.step.end])), () => (w.done.length
      ? html`<div class="list">${w.done.map((r) => html`<button class="list-row" type="button" @click=${() => nav.push("task", { id: r.task.id })}>
          <b class="fat mo-time">${r.step.end ? hm(r.step.end) : ""}</b>
          <span class="col grow"><b class="t-name clamp-1">${r.task.title}</b><span class="t-micro t-2 clamp-1">${r.step.out || m.done}</span></span>
          ${icon("chev-r", "ic-sm chev")}
        </button>`)}</div>${Stamp("完成", { size: "sm" })}`
      : html`<p class="mo-none">今天還沒有做完的事，做完的會列在這裡。</p>`));
  }

  function drawSkills() {
    const list = desk.get().skills.filter((k) => skillTouches(k, id)).sort((a, b) => (b.scope?.includes(id) ? 1 : 0) - (a.scope?.includes(id) ? 1 : 0) || (b.at || 0) - (a.at || 0));
    paint(skillHost, JSON.stringify(list.map((k) => [k.id, k.name, k.raw, k.effect, k.on, k.scope?.length])), () => (list.length
      ? html`<div class="list">${list.map((k) => html`<button class="list-row mo-skill ${k.on === false ? "is-off" : ""}" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>
          <span class="col grow g1">
            <span class="row g3"><span class="badge">${effectName(k)}</span><span class="t-micro">${k.on === false ? "關著，不會套用" : { scoped: "專門管這個功能", out: "對外發出去的站都適用", face: "給客人看的站都適用", all: "所有功能都適用", via: `有${(k.scope || []).map((x) => getModule(x)?.name).filter(Boolean).join("、")}的事，從這一站發出去之前會先問` }[skillTouches(k, id)]}</span></span>
            <span class="t-title clamp-2">${k.name}</span>
            <span class="t-micro clamp-2">你說：「${k.raw}」</span>
          </span>
          ${icon("chev-r", "ic-sm chev")}
        </button>`)}</div>`
      : html`<div class="mo-zero"><p class="t-title">還沒有技能管到它</p><p class="t-name">交代時說「以後${m.name}都…」，${chiefName()}就會記住。</p>
          <button class="btn btn-ghost" type="button" @click=${() => nav.tab("give", { prefill: `以後${m.name}都` })}>去交代</button></div>`));
  }

  function drawGates() {
    const [from, to] = desk.get().settings.window;
    const gates = [...(m.gate ? [{ ...m.gate }] : []), ...(EXTRA_GATES[id] || [])];
    const span = `${String(from).padStart(2, "0")}:00–${String(to).padStart(2, "0")}:00`;
    paint(gateHost, JSON.stringify([gates, m.out, span]), () => html`
      ${gates.length ? html`<ul class="list">${gates.map((g) => html`<li class="list-row mo-gate">
        ${icon(g.hard ? "lock" : "bell")}
        <span class="col grow g1">
          <span class="t-title">${g.text}<span class="badge ${g.hard ? "badge-vip" : ""}">${g.hard ? "一定先問" : "預設先問"}</span></span>
          <span class="t-name">${g.hard ? `不能反悔：${noUndoText(g)}。${g.when || "每次"}都會先問你，關不掉。` : "預設先問你；交代「以後都直接做」就不再問。"}</span>
        </span>
      </li>`)}</ul>` : html`<p class="mo-none">「${m.name}」做的事都收得回來，不會另外停下來問你。做完會寫在動態裡。</p>`}
      ${m.out ? html`<button class="mo-out" type="button" @click=${() => nav.push("cset")}><b class="fat">${span}</b><span>它會把東西送到外面，只在這段時間做；其他時間先排著。</span>${icon("chev-r")}</button>` : null}`);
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

  const letters = [...m.name].length;
  const el = Screen({
    title: m.name,
    back: true,
    pg: STATE[stateOf(isOn(), workOf(id, clockNow()))][2],
    mast: "own",
    className: "mo",
    body: html`
      <header class="mo-hero grain" ref=${(x) => { heroEl = x; }}>
        <h1 class="mo-name fx-print" data-title style=${`--t:${letters <= 2 ? 136 : letters === 3 ? 104 : 80}px`}>${m.name}</h1>
        <div class="mo-face fx-place" style=${`--i:2;--ft:${letters <= 2 ? 74 : 38}px`} ref=${(x) => { faceHost = x; }}></div>
        <div class="mo-intro fx-rise" style="--i:2">
          <span class="mo-state"><b class="t-over">${LANES[m.lane]}</b><b ref=${(x) => { stEl = x; }}></b></span>
          <p class="mo-desc">${m.desc.split("、").map((x, i, all) => html`<span class="nowrap">${x}${i < all.length - 1 ? "、" : ""}</span>`)}</p>
        </div>
        <div class="mo-stats">
          <div><b class="fat" ref=${(x) => { nums.queue = x; }}>0</b><span>站在<br>排隊</span></div>
          <div><b class="fat" ref=${(x) => { nums.done = x; }}>0</b><span>站今天<br>做完</span></div>
          <div><b class="fat">${m.minutes}</b><span>分鐘<br>一站</span></div>
        </div>
        <div class="mo-who" role="group" aria-label="誰負責這個功能" ref=${(x) => { whoHost = x; }}></div>
        <div class="mo-switch">
          <span class="col grow"><b class="t-name" ref=${(x) => { swLabel = x; }}></b><span class="t-caption" ref=${(x) => { swNote = x; }}></span></span>
          <label class="switch"><input type="checkbox" aria-label=${`${m.name}開著`} ref=${(x) => { swInput = x; }} @change=${flipSwitch}><i></i></label>
        </div>
      </header>
      <section class="section pg-paper" aria-label="現在在做">
        <b class="t-over">現在在做</b>
        <div ref=${(x) => { nowHost = x; }}></div>
      </section>
      <section class="section" aria-label="排隊中">
        <div class="cx-head"><h2 class="t-heading">排隊中<b class="cx-count" hidden ref=${(x) => { queueCount = x; }}></b></h2></div>
        <div ref=${(x) => { queueHost = x; }}></div>
      </section>
      <section class="section pg-paper mo-done" aria-label="今天做完的">
        <div class="cx-head"><h2 class="t-heading">今天做完的<b class="cx-count" hidden ref=${(x) => { doneCount = x; }}></b></h2></div>
        <div ref=${(x) => { doneHost = x; }}></div>
      </section>
      <section class="section pg-lemon grain" aria-label="做之前會先問你的事">
        <h2 class="t-h1">做之前會先問你的事</h2>
        <div class="col g5" ref=${(x) => { gateHost = x; }}></div>
      </section>
      <section class="section pg-pink grain" aria-label="會影響它的技能">
        <h2 class="t-h1">會影響它的技能</h2>
        <div ref=${(x) => { skillHost = x; }}></div>
      </section>`,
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
