// 調度台 — 交代：跟調度員說一句話。
// 它回你一張「分配方案」：派哪幾個 bot、照什麼順序（框在一起的同時做）、多急多重要、預計幾點做完。
// 你按「照這樣做」才開始：方案上的 bot 飛到「bot」那一頁，畫面也跟過去，看它們跳出來開工。
// 說「以後都…」這種話，會自動存成技能（馬上生效，可以復原）。
// 對話存在這台裝置，換分頁回來還在。打字的時候畫面不會整頁重畫，只改需要改的那一小塊。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { dur } from "../core/format.js";
import { createStore } from "../core/store.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { bump, shake, glint, countUp, flyTo, reduced } from "../core/motion.js";
import { desk, clockNow, tree, getTask, getSkill, give, confirmPlan, discard, bump as setLevel, reassign, dropStep, toggleSkill, removeSkill, restoreSkill } from "../data/console.js";
import { schedule, matchModules, detectSkill, nextRun, effectHint, effectName } from "../data/dispatch.js";
import { stagesOf } from "../data/stages.js";
import { chiefName, teamCount } from "../data/crew.js";
import { viewOf, StateChip, LevelBadge, follow, LEVEL, getModule } from "./view.js";
import { ChiefFace } from "./botface.js";
import { TeamStrip, FaceOf, AiOf, whoText } from "./team.js";
import { Seg, EffectBadge, ScopeMonos, dayTime, openSkillEditor, pickModule } from "./modules.js";
import { openVoice } from "./voice.js";

/* ------------------------------------------------------------------ 對話的記憶 */

// 一則訊息：{ id, kind: "me" 你說的｜"plan" 分配方案｜"skill" 存成技能｜"huh" 聽不懂, at, … }
const chat = createStore("give-chat", { msgs: [] }, { version: 1 });
const msgs = () => chat.get().msgs;
const saveMsgs = (list) => chat.set({ msgs: list.slice(-40) });
const patchMsg = (id, patch) => saveMsgs(msgs().map((m) => (m.id === id ? { ...m, ...patch } : m)));
let seq = 0;
const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

let typed = "";               // 打到一半、還沒送出的字（換分頁回來還在）
let usedParams = null;        // 別的畫面帶過來的那句話，只帶一次
const openWhy = new Set();    // 哪幾張方案的「為什麼這樣分配」是打開的

/** 範例句：都是老闆平常會說的話，各示範一種調度員會做的事 */
const EXAMPLES = [
  { text: "客人在催了，馬上查訂單到哪了然後回覆客人", note: "急件，排最前面", icon: "bolt", tone: "hot" },
  { text: "以後新品都先給我看過再發", note: "聽到「以後都」，自動存成技能", icon: "sparkle", tone: "action" },
  { text: "每天早上 9 點給我昨天的報表", note: "固定會做的事，放進排程", icon: "refresh", tone: "pre" },
  { text: "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", note: "文案和圖同時做，都好了才發", icon: "layers", tone: "ok" },
  { text: "跟廠商叫貨：湊單滿了的那一組", note: "要花錢的，下單前一定先問你", icon: "shield", tone: "need" },
  { text: "明天早上 10 點把結單倒數圖發到 IG", note: "指定時間，到時候才發", icon: "calendar", tone: "mute" },
];
const SHORT_TIPS = ["查一下今天的訂單", "把新品發到 IG", "以後群發都先問我"];

/** 這句話聽不聽得懂：太短、只有符號、同一個字一直重複、或沒有中文又沒提到任何功能 → 聽不懂 */
function makesSense(text) {
  const core = text.replace(/[\s\p{P}\p{S}\d]/gu, "");
  if (core.length < 2 || /^(.)\1+$/u.test(core)) return false;
  return /\p{Script=Han}/u.test(core) || matchModules(text).length > 0 || !!detectSkill(text);
}

/** 把一句話交給調度員，回傳要加進對話的訊息（你的話＋它的回應） */
function respond(text) {
  const at = clockNow();
  const out = [{ id: newId(), kind: "me", text, at }];
  const r = makesSense(text) ? give(text) : { skills: [], task: null };
  for (const k of r.skills) out.push({ id: newId(), kind: "skill", skillId: k.id, snap: getSkill(k.id) || k, again: !!k.again, at });
  if (r.task) out.push({ id: newId(), kind: "plan", taskId: r.task.id, base: r.task.raw, title: r.task.title, status: "draft", unsure: !matchModules(r.task.raw).length, at });
  if (out.length === 1) out.push({ id: newId(), kind: "huh", at });
  return out;
}

/** 草稿還沒開始排，先假裝它已經排進去，算出「照現在的狀況幾點做完」 */
function etaOf(task) {
  const s = desk.get();
  return schedule(s.tasks.map((t) => (t.id === task.id ? { ...t, state: "queued" } : t)), { now: clockNow(), windows: { out: s.settings.window }, modulesOn: s.modulesOn }).eta[task.id];
}
/** 從頭到尾要多久（分鐘）：同一段的一起做，只算最久的那一站；一段做完才換下一段 */
const spanOf = (task) => stagesOf(task.steps).reduce((n, stage) => n + Math.max(...stage.map((i) => task.steps[i].minutes || 0)), 0);
/** 派了幾個 bot、怎麼配合：「3 個 bot 接力」「2 個 bot 同時做」「1 個 bot 就能做」 */
function paceOf(task) {
  const n = teamCount(task).total;
  if (n < 2) return task.steps.length > 1 ? "1 個 bot 從頭做到完" : "1 個 bot 就能做";
  return `${n} 個 bot ${stagesOf(task.steps).length === 1 ? "同時做" : "接力"}`;
}

/* 「調整 → 指定時間」：把時間加在原本那句話前面，請調度員重新分配一次。
   原本那句話裡的時間（今天、明天、八點前…）先拿掉，才不會兩個時間打架。 */
const CLOCK_WORDS = /(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|半夜)?\s*(\d{1,2}[:：]\d{2}|(\d{1,2}|[一二兩三四五六七八九十]{1,3})\s*點(半|\d{1,2}分?|[一二兩三四五六七八九十]{1,3}分?)?)\s*(以前|之前|前)?/g;
const DAY_WORDS = /(今天|今日|今晚|明天|明早|明晚|明日|後天|等一下|等下)的?/g;
function withTime(base, time) {
  if (!time) return base;
  const rest = base.replace(CLOCK_WORDS, "").replace(DAY_WORDS, "").replace(/^[，,、\s]+/, "");
  return `${time.day ? "明天" : "今天"} ${time.at}${time.mode === "by" ? " 前" : " "}${rest}`;
}
const sameTime = (a, b) => (!a && !b) || (!!a && !!b && a.day === b.day && a.at === b.at);
const sameWhen = (a, b) => sameTime(a, b) && (a?.mode || "start") === (b?.mode || "start");

/* ------------------------------------------------------------------ 畫面 */

export default function GiveScreen({ params }) {
  let wantFocus = false;
  if (params?.prefill && params !== usedParams) { usedParams = params; typed = String(params.prefill).slice(0, 300); wantFocus = true; }

  let host, list = null, input, sendBtn, composer;
  let thinking = false;       // 調度員正在想（這時候不能再送）
  let quiet = false;          // 連續改好幾樣資料時，先不要每改一樣就更新畫面
  const hold = new Set();     // 動畫還沒跑完、先不要換掉的卡片
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  const el = Screen({
    title: "交代",
    root: true,
    className: "cc-give",
    right: html`<button class="icon-btn" type="button" aria-label="範例句、清空對話" @click=${openMenu}>${icon("wand")}</button>`,
    body: html`<div class="cc-talk" ref=${(x) => { host = x; }}></div>`,
  });
  el.append(Composer());
  draw();

  /* ---------- 整段對話 ---------- */

  function draw() {
    const all = msgs();
    if (!all.length) { list = null; mount(host, Welcome()); return; }
    list = ChatList(all[0].at);
    list.append(...all.map((m) => nodeOf(m, false)));
    mount(host, list);
  }
  function ChatList(at) {       // 用 function：上面的 draw() 一開頁就會用到（回到聊到一半的對話時）
    return html`<div class="cc-chat" role="log" aria-label=${`你和${chiefName()}的對話`}><p class="cc-stamp t-micro">${dayTime(at)}</p></div>`;
  }

  function nodeOf(m, fresh) {
    const n = m.kind === "me" ? html`<p class="bubble bubble-me ${fresh ? "fx-rise" : ""}">${m.text}</p>`
      : m.kind === "skill" ? SkillCard(m, fresh)
      : m.kind === "plan" ? PlanCard(m, fresh)
      : Huh(fresh);
    n.dataset.msg = m.id;
    n.dataset.sig = sigOf(m);
    return n;
  }

  /** 一張卡片「內容的指紋」：指紋沒變就不重畫（開關那種小變化另外直接改） */
  function sigOf(m) {
    if (m.kind === "skill") { const k = getSkill(m.skillId); return k ? JSON.stringify([k.name, k.when, k.then, k.effect, k.scope]) : `gone${m.undone ? 1 : 0}`; }
    if (m.kind !== "plan") return m.kind;
    const t = getTask(m.taskId);
    if (m.status === "draft" && t?.state === "draft") {
      const on = desk.get().modulesOn;
      return JSON.stringify([m.unsure, t.title, t.priority?.level, t.priority?.reason, t.due, t.recur?.text, (t.applied || []).map((id) => getSkill(id)?.name),
        t.steps.map((s) => [s.module, s.text, s.note, s.notBefore, s.gate?.text, s.gate?.hard, on[s.module] !== false])]);
    }
    const v = t ? viewOf(t) : null;
    return JSON.stringify([m.status, v?.state, v?.etaText, m.title, m.cron]);
  }

  /** 重畫一張卡片。fresh＝是你剛剛按出來的變化：新的那張彈出來，高度用滑的（大卡片縮成一列才不會用跳的） */
  function redraw(id, fresh) {
    const m = msgs().find((x) => x.id === id);
    const old = list?.querySelector(`[data-msg="${id}"]`);
    if (!m || !old) return null;
    const node = nodeOf(m, fresh);
    const from = old.offsetHeight;
    old.replaceWith(node);
    const to = node.offsetHeight;
    if (fresh && !reduced() && Math.abs(from - to) > 8) {
      const css = getComputedStyle(el);
      node.style.overflow = "hidden";
      node.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: parseFloat(css.getPropertyValue("--t-slow")), easing: css.getPropertyValue("--ease-out").trim() })
        .finished.catch(() => {}).then(() => { node.style.overflow = ""; });
    }
    return node;
  }

  /** 調度台的資料變了（別的分頁改了技能、任務往前走了…）：只換內容真的有變的卡片 */
  function sync() {
    if (quiet) return;
    if (!list) { const d = host.querySelector("[data-disp]"); if (d) d.textContent = tree().dispatcher; return; }
    for (const m of msgs()) {
      const node = list.querySelector(`[data-msg="${m.id}"]`);
      if (!node || hold.has(m.id)) continue;
      if (node.dataset.sig !== sigOf(m)) { node.replaceWith(nodeOf(m, false)); continue; }
      if (m.kind !== "skill") continue;
      const k = getSkill(m.skillId);
      if (!k) continue;
      node.classList.toggle("is-off", k.on === false);
      const sw = node.querySelector(".switch input");
      if (sw && sw.checked !== (k.on !== false)) sw.checked = k.on !== false;
      if (JSON.stringify(k) !== JSON.stringify(m.snap)) patchMsg(m.id, { snap: k });     // 記住最新的樣子，之後「存回來」才是對的
    }
    tickLive();
  }

  /** 時間在走：還沒送出的那張方案，「預計幾點做完」要跟著變 */
  function tickLive() {
    const card = list?.querySelector(".cc-plan[data-live]");
    const slot = card?.querySelector("[data-eta]");
    const t = card && getTask(card.dataset.task);
    if (!slot || !t) return;
    const fresh = EtaBlock(t);
    if (fresh.dataset.sig !== slot.dataset.sig) slot.replaceWith(fresh);
  }

  /* ---------- 還沒說話：歡迎與範例 ---------- */

  function Example(x, onPick) {
    return html`<button class="cc-ex" type="button" @click=${onPick}>
      <span class="cc-ex-ico is-${x.tone}">${icon(x.icon, "ic-sm")}</span>
      <span class="col grow"><span class="t-name">${x.text}</span><span class="t-caption t-2">${x.note}</span></span>
      ${icon("arrow-ur", "ic-sm cc-ex-go")}
    </button>`;
  }

  function Welcome() {
    return html`<div class="cc-welcome">
      <header class="section cc-hero fx-stagger">
        ${ChiefFace({ size: "lg" })}
        <h2 class="t-display">說一句話，<br>交給<span class="t-grad">${chiefName()}</span></h2>
        <p class="t-body t-2">它會挑 bot、排順序、分輕重緩急，先給你看方案，你點頭才開始。</p>
        <p class="row g2 t-caption t-2"><i class="dot dot-run is-live"></i><span data-disp>${tree().dispatcher}</span></p>
      </header>
      <div class="section fx-rise" style="--i:4">
        <div class="section-head"><h3 class="t-title">可以這樣說</h3><span class="t-caption t-2">點一句，馬上試</span></div>
        <div class="card-glass glass cc-exs">${EXAMPLES.map((x) => Example(x, () => send(x.text)))}</div>
      </div>
    </div>`;
  }

  /* ---------- 調度員的回應：聽不懂 ---------- */

  function Huh(fresh) {
    return html`<div class="bubble bubble-bot cc-huh ${fresh ? "fx-rise" : ""}">
      <p>這句我聽不出要做什麼。直接說要做的事就好；想讓我記住規矩，就說「以後…都…」。</p>
      <div class="chips">${SHORT_TIPS.map((t) => html`<button class="chip is-soft" type="button" @click=${() => send(t)}>${t}</button>`)}</div>
    </div>`;
  }

  /* ---------- 調度員的回應：分配方案 ---------- */

  /** 路線：調度員站最前面，一條線接到要出動的 bot；同時做的框在一起，要你同意的那一站多一個「你」 */
  function Route(v, fresh) {
    const n = html`<div class="cc-route">
      <span class="cc-route-chief" aria-hidden="true"><span>${ChiefFace({ size: "xs" })}</span><b class="t-micro clamp-1">${chiefName()}</b></span>
      <i class="cc-route-line" aria-hidden="true"></i>
      ${TeamStrip(v, { size: "sm", ready: true, name: "bot", max: 6 })}
    </div>`;
    if (fresh) n.querySelectorAll(".team-mem").forEach((x, i) => { x.classList.add("fx-pop"); x.style.setProperty("--i", String(i * 3 + 4)); });
    return n;
  }

  /** 一站：誰做（臉、名字、哪一家 AI）、做什麼、要多久、會不會先問你 */
  function StepRow(s, on) {
    const mod = getModule(s.module), off = on[s.module] === false;
    const ask = !s.gate ? "" : s.gate.hard ? `「${s.gate.text}」不能反悔，做之前一定先問你` : s.gate.skill ? "照你的技能，做好先給你看" : `「${s.gate.text}」之前會先問你`;
    return html`<li class="cc-step">
      ${FaceOf(s.module, { state: off ? "off" : "idle", size: "xs" })}
      <span class="col grow">
        <span class="t-name t-strong">${s.text}${s.gate ? html`<span class="cc-gate">要你同意</span>` : null}${off ? html`<span class="cc-gate is-off">關著</span>` : null}</span>
        <span class="cc-step-who t-caption t-2"><span>${whoText(s.module)}・${dur(s.minutes || mod?.minutes || 10)}</span>${AiOf(s.module)}</span>
        ${s.notBefore && s.notBefore > clockNow() ? html`<span class="t-caption t-2">${dayTime(s.notBefore)} 才做</span>` : null}
        ${ask ? html`<span class="t-caption t-need">${ask}</span>` : null}
        ${s.note ? html`<span class="t-caption cc-note">${icon("sparkle", "ic-xs")}${s.note}</span>` : null}
      </span>
    </li>`;
  }
  /** 照順序的每一站；可以同時做的框在一起，寫上「同時做」 */
  function Steps(t, on) {
    return html`<ol class="cc-steps">${stagesOf(t.steps).map((stage) => (stage.length > 1
      ? html`<li class="cc-together"><p class="cc-together-tag">${icon("layers", "ic-xs")}同時做</p><ul>${stage.map((i) => StepRow(t.steps[i], on))}</ul></li>`
      : StepRow(t.steps[stage[0]], on)))}</ol>`;
  }

  /** 預計幾點做完（固定排程的寫下一次幾點開始） */
  function EtaBlock(t) {
    const now = clockNow();
    let main, sub, tone = "";
    if (t.recur) {
      main = html`下一次 <b class="num t-action">${dayTime(nextRun(t.recur, now), now)}</b> 開始`;
      sub = `${t.recur.text}，時間到自動做，每次${dur(spanOf(t))}`;
    } else {
      const eta = etaOf(t);
      const late = !!(eta && t.due && eta > t.due);
      const off = t.steps.find((s) => desk.get().modulesOn[s.module] === false);       // 要用的功能關著：做不完，就不寫幾點完成
      tone = off ? "is-need" : late ? "is-late" : "";
      main = off ? `做到「${getModule(off.module).name}」會停住`
        : html`預計 <b class="num ${late ? "t-warn" : "t-action"}">${dayTime(eta || now, now)}</b> 完成`;
      sub = off ? "這個功能關著。按「調整」換別的 bot 做，或到「功能與技能」打開"
        : late ? `期限 ${dayTime(t.due, now)}，會晚${dur((eta - t.due) / 60000).replace("約", "")}。按「調整」排前面一點`
        : `期限 ${dayTime(t.due, now)}，來得及`;
    }
    const n = html`<div class="cc-eta ${tone}" data-eta>
      <span class="cc-eta-ico">${icon(tone ? "alert" : "clock", "ic-sm")}</span>
      <span class="col grow"><span class="t-body t-strong">${main}</span><span class="t-caption ${tone === "is-late" ? "t-warn" : tone ? "t-need" : "t-2"}">${sub}</span></span>
    </div>`;
    n.dataset.sig = n.textContent;
    return n;
  }

  function PlanCard(m, fresh) {
    const t = getTask(m.taskId);
    if (m.status !== "draft" || t?.state !== "draft") return Settled(m, t, fresh);
    if (m.unsure) return Unsure(m, t, fresh);
    const v = viewOf(t);
    const on = desk.get().modulesOn;
    const applied = (t.applied || []).map(getSkill).filter(Boolean);
    const gates = t.steps.filter((s) => s.gate).length;
    const tips = [stagesOf(t.steps).some((x) => x.length > 1) && "框起來的可以同時做", gates && `有 ${gates} 站要你同意`].filter(Boolean);
    const card = html`<article class="cc-plan card-glass glass glass-float grad-border ${fresh ? "fx-rise" : ""}" data-live data-task=${t.id} aria-label=${`${chiefName()}的分配方案`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="cc-plan-head">
        <div class="row g2">
          <span class="cc-kicker">${icon("sparkle", "ic-xs")}分配方案</span>
          <span class="grow"></span>
          ${t.recur ? html`<span class="badge badge-pre">${icon("refresh")}${t.recur.text}</span>` : LevelBadge(v.level)}
        </div>
        <h3 class="t-title">${t.title}</h3>
        <p class="t-caption t-2">${t.recur ? "固定會做的事：你點頭後放進排程，時間到自動做。" : t.priority?.reason || LEVEL[v.level].hint}</p>
      </header>
      <div class="cc-plan-route">
        ${Route(v, fresh)}
        <p class="t-name t-strong">${paceOf(t)}，約 <span class="num" data-mins>${spanOf(t)}</span> 分鐘</p>
        ${tips.length ? html`<p class="t-caption t-2">${tips.join("，")}</p>` : null}
      </div>
      ${Steps(t, on)}
      ${EtaBlock(t)}
      ${applied.length ? html`<div class="cc-applied">
        <p class="t-caption t-2">照你存的技能</p>
        <div class="chips">${applied.map((k) => html`<button class="chip is-soft cc-skill-chip" type="button" @click=${() => openSkillEditor(k.id)}>${icon("sparkle")}<span class="clamp-1">${k.name}</span></button>`)}</div>
      </div>` : null}
      <details class="acc cc-why" open=${openWhy.has(m.id)} @toggle=${(e) => { e.currentTarget.open ? openWhy.add(m.id) : openWhy.delete(m.id); }}>
        <summary>為什麼這樣分配</summary>
        <ul class="cc-why-list">${(t.why || []).map((w) => html`<li>${w}</li>`)}</ul>
      </details>
      <footer class="cc-actions">
        <button class="btn btn-dark grow" type="button" @click=${() => onConfirm(m, card)}>${icon("check")}照這樣做</button>
        <button class="btn btn-ghost" type="button" @click=${() => openAdjust(m)}>調整</button>
        <button class="btn btn-plain cc-no" type="button" @click=${() => onDrop(m)}>不做了</button>
      </footer>
    </article>`;
    return card;
  }

  /** 聽得懂字、但聽不出是哪一種事：不硬排方案，問你要交給誰 */
  function Unsure(m, t, fresh) {
    const card = html`<article class="cc-unsure card-glass glass ${fresh ? "fx-rise" : ""}" aria-label=${`${chiefName()}不確定要交給誰`}>
      <header class="row g4 top">
        <span class="cc-ex-ico is-need" data-fly>${icon("help", "ic-sm")}</span>
        <span class="col grow g1">
          <h3 class="t-name t-strong">這句我聽不出要交給誰</h3>
          <p class="t-caption t-2">「${t.title}」可以${t.recur ? `放進固定排程（${t.recur.text}）` : `先請「${whoText(t.steps[0].module)}」記下來`}，或你直接指定一個 bot。</p>
        </span>
      </header>
      <footer class="cc-actions">
        <button class="btn btn-soft grow" type="button" @click=${() => pickModule({ onPick: (id) => { patchMsg(m.id, { unsure: false }); reassign(t.id, t.steps[0].id, id); redraw(m.id, true); } })}>指定 bot</button>
        <button class="btn btn-ghost" type="button" @click=${() => onConfirm(m, card)}>先記下來</button>
        <button class="btn btn-plain cc-no" type="button" @click=${() => onDrop(m)}>不用了</button>
      </footer>
    </article>`;
    return card;
  }

  /** 方案處理完之後縮成一列：已經交出去／已排進固定排程／沒有做 */
  function Settled(m, t, fresh) {
    const cls = `cc-settled card ${fresh ? "fx-pop" : ""}`;
    if (m.status === "recurring") {
      return html`<button class="${cls} is-sent" type="button" @click=${() => nav.tab("schedule", { view: "recur" })}>
        <span class="cc-glint" aria-hidden="true"></span>
        <span class="cc-settled-ico">${icon("refresh", "ic-sm")}</span>
        <span class="col grow g1"><span class="t-name t-strong">已排進固定排程</span><span class="t-caption t-2 clamp-1">${m.cron}・${m.title}</span></span>
        <span class="cc-settled-go">排程${icon("chev-r", "ic-xs")}</span>
      </button>`;
    }
    if (m.status === "sent" && t && t.state !== "cancelled") {
      const v = viewOf(t);
      return html`<button class="${cls} is-sent" type="button" @click=${() => nav.tab("tree")}>
        <span class="cc-glint" aria-hidden="true"></span>
        <span class="cc-settled-ico">${icon("check", "ic-sm")}</span>
        <span class="col grow g1"><span class="t-name t-strong">已交給${chiefName()}</span><span class="t-caption t-2 clamp-1">${m.title}</span>
          <span class="row g3">${StateChip(v.state)}<span class="t-caption t-2 clamp-1">${v.etaText}</span></span></span>
        <span class="cc-settled-go">樹狀圖${icon("chev-r", "ic-xs")}</span>
      </button>`;
    }
    const why = m.status === "dropped" ? "這件事沒有做" : m.status === "sent" ? "這件事已經取消了" : "這個方案沒有送出";
    return html`<div class="${cls} is-off">
      <span class="cc-settled-ico">${icon("x", "ic-sm")}</span>
      <span class="col grow g1"><span class="t-name t-strong">${why}</span><span class="t-caption t-2 clamp-1">${m.title}</span></span>
      <button class="btn btn-plain" type="button" @click=${() => { typed = m.base || m.title || ""; input.value = typed; grow(); updateSend(); input.focus(); }}>再說一次</button>
    </div>`;
  }

  /** 照這樣做：方案上的 bot 一個一個飛到「bot」分頁（固定排程飛到「排程」），卡片縮成一列；一次性的事接著帶你過去看它們開工 */
  function onConfirm(m, card) {
    const t = getTask(m.taskId);
    if (!t || t.state !== "draft") return;
    const dots = [...card.querySelectorAll("[data-fly], .cc-route .team-mem[data-step] .bf")].slice(0, 5);      // data-fly：聽不出要給誰的那張卡，飛的是它的圖示
    hold.add(m.id);
    const r = confirmPlan(m.taskId);
    if (!r) { hold.delete(m.id); return; }
    patchMsg(m.id, r.recurring ? { status: "recurring", cron: r.recurring.cron, title: r.recurring.title } : { status: "sent" });
    for (const b of card.querySelectorAll("button")) b.disabled = true;
    const tabEl = nav.tabEl(r.recurring ? "schedule" : "bots");
    dots.forEach((d, i) => later(() => { if (d.isConnected) flyTo(d, tabEl); }, i * 90));
    later(() => bump(tabEl), dots.length * 90 + 520);
    later(() => {
      hold.delete(m.id);
      const row = redraw(m.id, true);
      if (row) glint(row.querySelector(".cc-glint"));
    }, dots.length * 90 + 140);
    // 最後一個飛到了才換頁。這中間你自己去了別頁、或在打下一句，就不拉你走
    if (!r.recurring) later(() => { if (nav.route === "give" && !thinking && !input.value.trim()) nav.tab("bots", { launch: m.taskId }); }, reduced() ? 200 : dots.length * 90 + 640);
  }

  function onDrop(m) {
    patchMsg(m.id, { status: "dropped" });
    discard(m.taskId);
    redraw(m.id, true);
  }

  /* ---------- 調整這個方案：輕重緩急、什麼時候做、這次派誰 ---------- */

  function openAdjust(m) {
    const t = getTask(m.taskId);
    if (!t || t.state !== "draft") return;
    const now = clockNow();
    const st = { level: t.priority?.level || "P4", time: m.adj?.time ? { ...m.adj.time } : null, off: new Set(), swap: {} };
    const presets = [{ label: "不指定", time: null }];
    if (new Date(now).setHours(20, 0, 0, 0) - now > 10 * 60000) presets.push({ label: "今天 20:00", time: { day: 0, at: "20:00" } });
    presets.push({ label: "明天 09:00", time: { day: 1, at: "09:00" } });
    let custom = !!st.time && !presets.some((p) => sameTime(p.time, st.time));
    let levelEl, timeEl, stepsEl;

    const drawLevel = () => mount(levelEl, ["P1", "P2", "P3", "P4"].map((lv) => html`<button class="choice ${st.level === lv ? "is-on" : ""}" type="button" aria-pressed=${String(st.level === lv)} @click=${() => { st.level = lv; drawLevel(); }}>
      <span class="t-name t-strong">${LEVEL[lv].hint}</span><span class="t-micro t-2">${LEVEL[lv].label}</span></button>`));

    const drawTime = () => mount(timeEl, html`
      <div class="chips">
        ${presets.map((p) => html`<button class="chip ${!custom && sameTime(p.time, st.time) ? "is-on" : ""}" type="button" @click=${() => { custom = false; st.time = p.time ? { ...p.time, mode: st.time?.mode || "start" } : null; drawTime(); }}>${p.label}</button>`)}
        <button class="chip ${custom ? "is-on" : ""}" type="button" @click=${() => { custom = true; st.time = st.time || { day: 1, at: "09:00", mode: "start" }; drawTime(); }}>自己選</button>
      </div>
      ${custom ? html`<div class="cc-adj-when">
        ${Seg(["今天", "明天"], st.time.day, (i) => { st.time.day = i; }, "哪一天")}
        <input class="input" type="time" aria-label="幾點" value=${st.time.at} @change=${(e) => { if (e.currentTarget.value) st.time.at = e.currentTarget.value; }}>
      </div>` : null}
      ${st.time
        ? Seg(["時間到才做", "這之前做完"], st.time.mode === "by" ? 1 : 0, (i) => { st.time.mode = i ? "by" : "start"; }, "這個時間是開始還是期限")
        : html`<p class="field-hint">不指定：${chiefName()}照輕重緩急自己排。</p>`}`);

    const drawSteps = () => mount(stepsEl, t.steps.map((s) => {
      const mod = getModule(st.swap[s.id] || s.module);
      return html`<div class="cc-adj-step ${st.off.has(s.id) ? "is-off" : ""}">
        ${FaceOf(mod.id, { state: "idle" })}
        <span class="col grow"><span class="t-name t-strong clamp-1">${whoText(mod.id)}</span><span class="t-caption t-2 clamp-1">${st.swap[s.id] ? mod.does : s.text}・${dur(mod.minutes)}</span></span>
        <button class="btn btn-plain" type="button" aria-label=${`把「${whoText(mod.id)}」換成別的 bot`} @click=${() => pickModule({ title: `「${whoText(mod.id)}」換成誰`, taken: t.steps.map((x) => st.swap[x.id] || x.module), onPick: (id) => { st.swap[s.id] = id; drawSteps(); } })}>換</button>
        <label class="switch"><input type="checkbox" checked=${!st.off.has(s.id)} aria-label=${`這次要派「${whoText(mod.id)}」`} @change=${(e) => {
          const box = e.currentTarget;
          if (!box.checked && st.off.size >= t.steps.length - 1) { box.checked = true; shake(box.parentElement); toast("至少要留一站", { icon: "info" }); return; }
          box.checked ? st.off.delete(s.id) : st.off.add(s.id);
          box.closest(".cc-adj-step").classList.toggle("is-off", !box.checked);
        }}><i></i></label>
      </div>`;
    }));

    function apply() {
      if (st.time && st.time.day === 0) {
        const [h, mi] = st.time.at.split(":").map(Number);
        if (new Date(clockNow()).setHours(h, mi, 0, 0) <= clockNow()) { shake(timeEl); toast("今天這個時間已經過了，選晚一點或改明天", { icon: "alert" }); return; }
      }
      s.close();
      applyAdjust(m, st, t);
    }

    const s = openSheet({
      title: "調整這件事",
      body: html`
        ${t.recur ? html`<p class="notice">${icon("refresh")}<span>這是固定排程（${t.recur.text}）。想改時間，重新說一次就好，例如「每天早上 8 點…」。</span></p>` : html`
          <div class="field"><p class="field-label">輕重緩急</p><div class="choices choices-2" ref=${(x) => { levelEl = x; }}></div></div>
          <div class="field"><p class="field-label">什麼時候做</p><div class="col g3" ref=${(x) => { timeEl = x; }}></div></div>`}
        <div class="field"><p class="field-label">這次派誰</p><div class="cc-adj-steps" ref=${(x) => { stepsEl = x; }}></div>
          <p class="field-hint">關掉＝這次跳過那一站；「換」＝這一站改給別的 bot 做。</p></div>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-dark" type="button" @click=${apply}>套用</button>`,
    });
    if (!t.recur) { drawLevel(); drawTime(); }
    drawSteps();
  }

  /** 把調整套上去。改了時間就請調度員重新分配一次，再把之前換過、關過的站照做一遍 */
  function applyAdjust(m, st, t0) {
    const prev = m.adj || {};
    const reTime = !t0.recur && !sameWhen(st.time, prev.time);
    const off = [...new Set([...(prev.off || []), ...st.off])];
    const swaps = { ...(prev.swap || {}), ...st.swap };
    const picked = st.level !== t0.priority?.level;
    const level = picked ? st.level : prev.level || null;
    let id = t0.id;
    quiet = true;
    if (reTime) id = give(withTime(m.base, st.time)).task?.id || id;
    for (const [stepId, mod] of Object.entries(reTime ? swaps : st.swap)) reassign(id, stepId, mod);
    for (const stepId of reTime ? off : st.off) dropStep(id, stepId);
    if (level && (picked || reTime)) setLevel(id, level);
    quiet = false;
    patchMsg(m.id, { taskId: id, title: getTask(id)?.title || m.title, adj: { time: st.time, off, swap: swaps, level } });
    const card = redraw(m.id, false);
    sync();
    if (card) { glint(card.querySelector(".cc-glint")); reveal(card); }
    toast("調整好了，方案更新了", { icon: "sliders" });
  }

  /* ---------- 調度員的回應：存成技能 ---------- */

  function SkillCard(m, fresh) {
    const k = getSkill(m.skillId);
    if (!k) {
      return html`<div class="cc-settled card is-off ${fresh ? "fx-pop" : ""}">
        <span class="cc-settled-ico">${icon("undo", "ic-sm")}</span>
        <span class="col grow g1"><span class="t-name t-strong">${m.undone ? "復原了，沒有存這條技能" : "這條技能已經刪掉了"}</span><span class="t-caption t-2 clamp-1">${m.snap?.name || ""}</span></span>
        <button class="btn btn-plain" type="button" @click=${() => { patchMsg(m.id, { undone: false }); restoreSkill(m.snap); redraw(m.id, true); }}>存回來</button>
      </div>`;
    }
    return html`<article class="cc-skill card-glass glass ${fresh ? "fx-rise is-fresh" : ""} ${k.on === false ? "is-off" : ""}" aria-label=${`技能：${k.name}`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="row g4">
        <span class="cc-orb cc-spark">${icon("sparkle", "ic-sm")}<i></i><i></i><i></i></span>
        <span class="col grow">
          <span class="cc-kicker is-ok">${icon("check", "ic-xs")}${m.again ? "這條之前就存過了" : "已存成技能"}</span>
          <h3 class="t-title clamp-2">${k.name}</h3>
        </span>
        <label class="switch"><input type="checkbox" checked=${k.on !== false} aria-label="照這條技能做" @change=${() => toggleSkill(k.id)}><i></i></label>
      </header>
      <dl class="cc-kv">
        <div><dt>什麼時候</dt><dd>${k.when}</dd></div>
        <div><dt>怎麼做</dt><dd>${k.then}</dd></div>
        <div><dt>管到誰</dt><dd>${ScopeMonos(k.scope, 5, k.effect)}</dd></div>
        <div><dt>會改變</dt><dd><span class="row g2 wrap">${EffectBadge(k.effect, effectName(k))}<span class="t-caption t-2">${effectHint(k)}</span></span></dd></div>
      </dl>
      <footer class="row g2">
        <button class="btn btn-ghost" type="button" @click=${() => openSkillEditor(k.id)}>${icon("edit")}編輯</button>
        ${m.again ? null : html`<button class="btn btn-plain" type="button" @click=${() => { patchMsg(m.id, { undone: true, snap: k }); removeSkill(k.id); redraw(m.id, true); toast("復原了，沒有存這條技能", { icon: "undo" }); }}>${icon("undo")}復原</button>`}
        <span class="grow"></span>
        <button class="btn btn-plain" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>全部技能</button>
      </footer>
    </article>`;
  }

  /* ---------- 送出一句話 ---------- */

  /** 調度員「想一下」的樣子：三句話在換、路線的雛形在閃 */
  function Thinking() {
    const PHASES = [`${chiefName()}在聽…`, "在挑適合的 bot…", "在排時間…"];
    let i = 0, label;
    const n = html`<div class="cc-think bubble bubble-bot fx-rise" role="status">
      <span class="row g3">${ChiefFace({ size: "xs", state: "work" })}<span class="t-name t-strong" ref=${(x) => { label = x; }}>${PHASES[0]}</span><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span></span>
      <span class="cc-think-route" aria-hidden="true"><i class="skeleton"></i><b></b><i class="skeleton"></i><b></b><i class="skeleton"></i></span>
      <span class="skeleton cc-think-line" aria-hidden="true"></span>
    </div>`;
    const step = () => { i += 1; if (i < PHASES.length && n.isConnected) { label.textContent = PHASES[i]; later(step, 380); } };
    later(step, 380);
    return n;
  }

  /** 把這個節點捲到看得到的地方（放在導覽列下面一點） */
  function reveal(node) {
    const sc = el.scrollEl;
    const top = node.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 60;
    sc.scrollTo({ top: Math.max(0, top), behavior: reduced() ? "auto" : "smooth" });
  }

  function send(raw) {
    const text = String(raw ?? input.value).trim().slice(0, 300);
    if (thinking) return;
    if (!text) { shake(composer); return; }
    const out = respond(text);
    saveMsgs([...msgs(), ...out]);
    typed = "";
    input.value = "";
    grow();
    if (!list) { list = ChatList(out[0].at); mount(host, list); }
    const me = nodeOf(out[0], true);
    const think = Thinking();
    list.append(me, think);
    thinking = true;
    updateSend();
    reveal(me);
    later(() => {
      think.remove();
      out.slice(1).forEach((m, i) => {
        const n = nodeOf(m, true);
        n.style.setProperty("--i", String(i * 3));
        list.append(n);
        if (m.kind === "skill" && !m.again) later(() => glint(n.querySelector(".cc-glint")), 200 + i * 135);
        if (m.kind === "plan") countUp(n.querySelector("[data-mins]"), Number(n.querySelector("[data-mins]")?.textContent || 0));
      });
      thinking = false;
      updateSend();
      reveal(me);
    }, reduced() ? 150 : 1200);
  }

  function updateSend() { sendBtn.disabled = thinking || !input.value.trim(); }

  /** 輸入框跟著字數長高（最多五行左右），下面的內容留出一樣高的空位 */
  function grow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 124)}px`;
    el.style.setProperty("--cc-composer-h", `${composer.offsetHeight}px`);
  }

  function Composer() {
    composer = html`<div class="cc-composer glass glass-float">
      <button class="icon-btn is-plain" type="button" aria-label="用說的" @click=${() => openVoice({ from: "give" })}>${icon("mic")}</button>
      <label class="sr-only" for="cc-say">交代一件事</label>
      <textarea id="cc-say" class="cc-say" rows="1" maxlength="300" enterkeyhint="send" placeholder=${matchMedia("(max-width: 379px)").matches ? "交代一件事…" : "交代一件事，或說「以後都…」"} ref=${(x) => { input = x; }}
        @input=${() => { typed = input.value; grow(); updateSend(); }}
        @keydown=${(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } }}></textarea>
      <button class="btn btn-primary cc-send" type="button" aria-label="送出" ref=${(x) => { sendBtn = x; }} @click=${() => send()}>${icon("send")}</button>
    </div>`;
    input.value = typed;
    return composer;
  }

  /* ---------- 右上角：範例句、清空對話 ---------- */

  function openMenu() {
    const s = openSheet({
      title: "可以這樣說",
      body: html`<div class="cc-exs">${EXAMPLES.map((x) => Example(x, () => { s.close(); send(x.text); }))}</div>
        ${msgs().length ? html`<button class="btn btn-plain cc-danger" type="button" @click=${() => { s.close(); clearChat(); }}>${icon("trash")}清空這段對話</button>` : null}`,
    });
  }

  async function clearChat() {
    const ok = await confirmSheet({ title: "清空這段對話？", text: `已經交給${chiefName()}的事、存好的技能都還在，只是把這裡的對話清掉。`, yes: "清空", no: "先留著" });
    if (!ok) return;
    const live = msgs().find((m) => m.kind === "plan" && m.status === "draft" && getTask(m.taskId)?.state === "draft");
    if (live) discard(live.taskId);
    saveMsgs([]);
    draw();
    el.scrollEl.scrollTop = 0;
  }

  /* ---------- 放上畫面之後 ---------- */

  el.onShow = () => {
    grow();
    updateSend();
    if (list && el.scrollEl.scrollTop === 0) el.scrollEl.scrollTop = el.scrollEl.scrollHeight;     // 對話預設看最新的
    if (wantFocus) { wantFocus = false; input.focus({ preventScroll: true }); input.setSelectionRange(typed.length, typed.length); bump(sendBtn); }
  };
  el.onDestroy = () => { for (const t of timers) clearTimeout(t); };
  return follow(el, { onClock: tickLive }, sync);
}
