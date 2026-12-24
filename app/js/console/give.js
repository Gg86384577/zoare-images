// 調度台 — 交代：跟調度員說一句話。你說的話靠右，它的回應是一塊一塊淡灰。
// 先看懂再動手（say.js 的 understand）：問句就回答你、不派人；要做的事、規矩、叫停才交出去（handover.js）。
// 說「以後都…」：直接存成技能、馬上算數（蓋「記住了」，可以復原）；「記住我們不賣仿冒品」：放進共用記憶；問「昨天的貼文在哪」：直接說在哪個專案；「開一個…專案」就直接開好；「取消群發」「以後文案給 Claude 寫」這種，改了哪幾樣列給你看，一樣可以復原。
// 一件事：它回你一份「分配方案」，最上面寫幾點做完，下面整棵樹寫派哪幾個 bot、誰跟誰同時做、哪裡要你同意。
// 不用按，給你看一眼就出發（設定關掉「交代完直接開始」的話，按「照這樣做」才開始）。方案上的 bot 飛到「bot」那一頁，這份方案縮成一列。
// 對話存在這台裝置，換分頁回來還在。打字的時候畫面不會整頁重畫，只改需要改的那一小塊。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { dur } from "../core/format.js";
import { toHant } from "../core/hant.js";
import { createStore } from "../core/store.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { bump, shake, glint, countUp, flyTo, reduced } from "../core/motion.js";
import { Stamp } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { desk, clockNow, tree, getTask, getSkill, give, confirmPlan, discard, bump as setLevel, reassign, dropStep, restoreSkill, undoRules, isAuto, startsNow, goesAlone, setSettings } from "../data/console.js";
import { schedule, nextRun, reasonsOf, isOn } from "../data/dispatch.js";
import { handOver, takeBack } from "../data/handover.js";
import { understand, readBack, sayChanges, sayNotes, noRoomSay, VAGUE, HUH, RULE_TIPS, HALT_ALL } from "../data/say.js";
import { memory, getProject, openProject, closeProject, restoreProject, notesOf, homesOf, getNote, undoBring } from "../data/memory.js";
import { stagesOf } from "../data/stages.js";
import { chiefName, teamCount } from "../data/crew.js";
import { viewOf, LevelBadge, StateTag, SayRow, follow, SimNote, flipSkill, tellStarted, TASK_STATE, LEVEL, getModule } from "./view.js";
import { StepTree } from "./treeview.js";
import { ChiefFace } from "./botface.js";
import { FaceOf, whoText } from "./team.js";
import { Seg, SkillFacts, dayTime, openSkillEditor, pickModule } from "./modules.js";
import { openVoice } from "./voice.js";

/* ------------------------------------------------------------------ 對話的記憶 */

// 一則訊息：{ id, kind: "me" 你說的｜"plan" 分配方案｜"skill" 存成技能｜"project" 開了專案（go＝叫我打開的）｜"note" 記住了一件事｜"change" 停了、收回了、換人做了｜"answer" 回答你｜"vague" 是規矩但對不上哪一種事｜"huh" 聽不懂, at, … }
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
const examples = () => [
  { text: "客人在催了，馬上查訂單到哪了然後回覆客人", tag: "急件", note: "排最前面" },
  { text: "以後發文都直接發，不用問我", tag: "自動記住", note: "說一次就算數，不會再問你" },
  { text: "記住我們不賣仿冒品", tag: "記住", note: "放進共用記憶，每個 AI 都會先看" },
  { text: "每天早上 9 點給我昨天的報表", tag: "每天", note: "放進固定排程" },
  { text: "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", tag: "同時做", note: "文案和圖都好了才發" },
  isAuto() ? { text: "以後付款都先問我", tag: "例外", note: "自動執行開著，只有這種還是先問" } : { text: "跟廠商叫貨：湊單滿了的那一組", tag: "先問你", note: "要花錢的，下單前會問" },
  { text: "明天早上 10 點把結單倒數圖發到 IG", tag: "定時", note: "時間到才發" },
];
const SHORT_TIPS = ["查一下今天的訂單", "把新品發到 IG", "以後群發都先問我"];

/** 把一句話交給調度員。回傳 { out: 要加進對話的訊息（你的話＋它的回應）, got: 這句帶來的全部（takeBack 用；沒有動手就是 null） }。asJob＝你說了「這是要交代的事」，不當成問題 */
function respond(text, asJob = false) {
  const at = clockNow(), out = [], add = (kind, x) => { const m = { id: newId(), kind, at, ...x }; out.push(m); return m; }, u = understand(text, desk.get(), at, { asJob });
  const me = add("me", { text });
  if (u.kind === "huh" || u.kind === "vague") { add(u.kind); return { out, got: null }; }
  const answer = ({ title, note, go, taskId, projectId, tip, plain }, base, x = {}) => add("answer", { base, title, note, go, taskId, projectId, tip, plain, ...x });
  if (u.kind === "ask") { answer(readBack(u, desk.get(), at), text, { me: me.id }); return { out, got: null }; }
  const got = handOver(text, "", { asJob }), back = got.back || { rules: [], steps: [], begun: [] }, rows = sayChanges(got, { now: at }), own = (r) => got.skills.some((k) => k.id === r.id);
  for (const p of got.projects) add("project", { projectId: p.project.id, name: p.project.name, isNew: p.isNew });
  if (got.noRoom.length) answer({ ...noRoomSay(got.noRoom), plain: true }, text);
  if (got.open) add("project", { projectId: got.open, name: getProject(got.open).name, isNew: false, go: true });
  if (got.notes.length) add("note", { rows: sayNotes(got), back: got.noted, places: [...new Set(got.notes.map((n) => n.project))] });
  // 每一張各自可以復原：技能那張只收回那一條，其他改到的（停下來的、收回的、開關、換人做）都算在「改了什麼」那一張
  if (rows.length) add("change", { rows, freed: got.auto ? back.steps.length + back.begun.length : 0, back: { ...back, rules: back.rules.filter((r) => !own(r)) }, duty: got.duty?.back || [], shut: got.shut });
  let freed = rows.length && got.auto ? 0 : back.steps.length, rest = rows.length ? [] : back.rules.filter((r) => !own(r));      // freed＝正在等你的，因為這句話直接開始了幾件
  for (const k of got.skills) {
    add("skill", { skillId: k.id, snap: getSkill(k.id) || k, again: !!k.again, freed: k.effect === "auto" ? freed : 0, back: { rules: [...back.rules.filter((r) => r.id === k.id), ...rest], steps: back.steps } });
    if (k.effect === "auto") freed = 0;
    rest = [];
  }
  if (u.asked) answer(readBack(u, desk.get(), at).also, u.asked.text);      // 順便問的：另外回答，不派人
  if (got.task) add("plan", { taskId: got.task.id, base: got.task.raw, title: got.task.title, status: "draft", unsure: got.unsure, alone: got.alone });
  return { out, got };
}
const recurOf = (m) => desk.get().recurring.find((r) => (m.rid ? r.id === m.rid : r.text === m.base));
/** 這張方案後來怎麼了：draft 還在等你按｜sent 開始了｜recurring 排進固定排程了｜off 那條排程拿掉了｜dropped 你說不做了｜gone 沒有送出。沒在這裡按、自己開始的（打開了自動執行）也算開始 */
function fateOf(m, t = getTask(m.taskId)) {
  if (m.status === "recurring") return m.rid && !recurOf(m) ? "off" : "recurring";
  if (m.status !== "draft") return m.status;
  if (t) return t.state === "draft" ? "draft" : "sent";
  return recurOf(m) ? "recurring" : "gone";
}
/** 方案不用按就開始的，先給你看多久 */
const look = () => (reduced() ? 700 : 1700);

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

/** 方案剛出來：每個 bot 從調度員那裡走到自己的位子坐好 */
function takeSeats(card) {
  const chief = card.querySelector(".st-chief")?.getBoundingClientRect();
  if (!chief || reduced()) return;
  card.querySelectorAll(".st-face").forEach((f, i) => {
    const r = f.getBoundingClientRect();
    f.animate([{ transform: `translate(${chief.left - r.left}px, ${chief.top - r.top}px) scale(.7)`, opacity: 0 }, { transform: `translate(${(chief.left - r.left) * 0.5}px, ${(chief.top - r.top) * 0.6 - 16}px)`, opacity: 1, offset: 0.4 }, { transform: "none", opacity: 1 }],
      { duration: 620, delay: 260 + i * 130, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "backwards" });
  });
}

/* ------------------------------------------------------------------ 畫面 */

export default function GiveScreen({ params }) {
  let wantFocus = false;
  if (params?.prefill && params !== usedParams) { usedParams = params; typed = toHant(params.prefill).slice(0, 300); wantFocus = true; }

  let host, list = null, input, sendBtn, composer;
  let thinking = false;       // 調度員正在想（這時候不能再送）
  let sampled = null;         // 現在的範例句是照「自動執行」開著還是關著寫的
  let quiet = false;          // 連續改好幾樣資料時，先不要每改一樣就更新畫面
  const hold = new Set();     // 動畫還沒跑完、先不要換掉的卡片
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  const el = Screen({
    title: "交代",
    root: true,
    mast: "own",
    pg: "cover",
    className: "cc-give",
    right: html`<button class="icon-btn" type="button" aria-label="範例句、清空對話" @click=${openMenu}>${icon("list")}</button>`,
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
    mount(host, [ChatMast(), SimNote(), list].filter(Boolean));
  }
  /** 聊起來之後最上面那一塊：現在的狀況，調度員在右邊 */
  function ChatMast() {
    return html`<header class="mast pg-cover grain gv-top gv-mast"><h1 class="mast-t">交代</h1><p class="mast-sub" data-disp>${tree().dispatcher}</p>${ChiefFace({ cls: "gv-face" })}</header>`;
  }
  function ChatList(at) {       // 用 function：上面的 draw() 一開頁就會用到（回到聊到一半的對話時）
    return html`<div class="cc-chat" role="log" aria-label=${`你和${chiefName()}的對話`}><p class="cc-stamp t-micro">${dayTime(at)}</p></div>`;
  }

  function nodeOf(m, fresh) {
    const n = m.kind === "me" ? html`<div class="gv-said pg-cover ${fresh ? "fx-rise" : ""}"><span class="sr-only">你說：</span><q>${m.text}</q></div>`
      : m.kind === "skill" ? SkillCard(m, fresh)
      : m.kind === "project" ? ProjectCard(m, fresh)
      : m.kind === "plan" ? PlanCard(m, fresh)
      : m.kind === "change" ? ChangeCard(m, fresh)
      : m.kind === "note" ? NoteCard(m, fresh)
      : m.kind === "answer" ? AnswerCard(m, fresh)
      : m.kind === "vague" ? Vague(fresh)
      : Huh(fresh);
    n.dataset.msg = m.id;
    n.dataset.sig = sigOf(m);
    return n;
  }

  /** 一張卡片「內容的指紋」：指紋沒變就不重畫（開關那種小變化另外直接改） */
  function sigOf(m) {
    if (m.kind === "skill") { const k = getSkill(m.skillId); return k ? JSON.stringify([k.name, k.when, k.from, k.until, k.then, k.effect, k.scope]) : `gone${m.undone ? 1 : 0}`; }
    if (m.kind === "project") return `${m.kind}|${getProject(m.projectId)?.name || ""}|${notesOf(m.projectId).length > 0}`;
    if (m.kind === "change") return `${m.kind}|${m.undone ? 1 : 0}`;
    if (m.kind === "note") return `${m.kind}|${m.undone ? 1 : 0}|${(m.back?.notes || []).filter(getNote).length}|${m.places.filter(getProject).length}`;
    if (m.kind !== "plan") return m.kind;
    const t = getTask(m.taskId), fate = fateOf(m, t);
    if (fate === "draft") {
      const on = desk.get().modulesOn;
      return JSON.stringify([m.unsure, m.alone, startsNow(), isAuto(), t.title, t.priority?.level, t.priority?.reason, t.due, t.recur?.text, (t.applied || []).map((id) => getSkill(id)?.name),
        t.steps.map((s) => [s.module, s.text, s.note, s.notBefore, s.gate?.text, s.gate?.hard, on[s.module] !== false])]);
    }
    const v = t ? viewOf(t) : null;
    return JSON.stringify([fate, v?.state, v?.etaText, m.title, m.cron]);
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
    const d = host.querySelector("[data-disp]"), how = host.querySelector("[data-how]");
    if (d) d.textContent = tree().dispatcher;
    if (how) how.textContent = howItWorks();
    if (!list) { if (sampled !== isAuto()) draw(); return; }        // 還沒開始聊：範例句跟著「自動執行」換
    for (const m of msgs()) {
      const node = list.querySelector(`[data-msg="${m.id}"]`);
      if (!node || hold.has(m.id)) continue;
      if (node.dataset.sig !== sigOf(m)) { node.replaceWith(nodeOf(m, false)); continue; }
      if (m.kind !== "skill") continue;
      const k = getSkill(m.skillId);
      if (!k) continue;
      node.classList.toggle("is-off", !isOn(k));
      const sw = node.querySelector(".switch input");
      if (sw && sw.checked !== isOn(k)) sw.checked = isOn(k);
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
    const fresh = EtaBlock(t, false);
    if (fresh.dataset.sig !== slot.dataset.sig) slot.replaceWith(fresh);
  }

  /* ---------- 還沒說話：歡迎與範例 ---------- */

  /** 一句話說明它會怎麼做：看設定 */
  function howItWorks() {
    return `它會挑 bot、排順序、分輕重緩急，${isAuto() ? "全部直接做，不會來問你" : startsNow() ? "聽懂就直接去做" : "先給你看怎麼分"}。說「以後都…」會直接記住。`;
  }
  function Welcome() {
    sampled = isAuto();
    return html`<div class="cc-welcome">
      <header class="mast pg-cover grain gv-top">
        <h1 class="mast-t">說一句話，<br>交給${chiefName()}</h1>
        <p class="mast-sub" data-how>${howItWorks()}</p>
        <p class="gv-disp"><i class="dot dot-run is-live"></i><span data-disp>${tree().dispatcher}</span></p>
        ${ChiefFace({ cls: "gv-face fx-place" })}
      </header>
      ${SimNote()}
      <section class="section part">
        ${SectionHead("可以這樣說", { sub: "點一句，馬上試" })}
        <div class="cx-says fx-stagger">${examples().map((x) => SayRow(x.text, () => send(x.text), x))}</div>
      </section>
    </div>`;
  }

  /* ---------- 調度員的回應：回答你、對不上、聽不懂 ---------- */

  function Picks(list) {        // 用 function：回到聊到一半的對話時，一開頁就會畫到
    return html`<div class="gv-picks">${list.map((t) => html`<button class="btn btn-soft" type="button" @click=${() => send(t)}><span>${t}</span>${icon("arrow-ur", "ic-sm")}</button>`)}</div>`;
  }
  /** 你在問它，不是要交代事情：回答你，沒有派人。真的要派人的話，按一下就好 */
  function AnswerCard(m, fresh) {
    const to = m.taskId && getTask(m.taskId) ? () => nav.push("task", { id: m.taskId }) : m.projectId && getProject(m.projectId) ? () => nav.push("project", { id: m.projectId }) : ["inbox", "cset"].includes(m.go) ? () => nav.push(m.go) : m.go ? () => nav.tab(m.go) : null;
    return html`<div class="cc-answer gv-note soft-box ${fresh ? "fx-rise" : ""}">
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">${m.title}</h2>${m.note ? html`<p class="t-caption t-2">${m.note}</p>` : null}</div></div>
      ${m.tip ? Picks([m.tip]) : null}
      ${m.plain ? null : html`<footer class="gv-acts">${to ? html`<button class="btn btn-soft" type="button" @click=${to}>${m.go === "cset" ? "到設定改" : "去看看"}</button>` : null}
        <button class="btn btn-soft" type="button" @click=${() => send(m.base, m)}>這是要交代的事</button></footer>`}
    </div>`;
  }
  function Vague(fresh) {
    return html`<div class="cc-huh gv-note soft-box ${fresh ? "fx-rise" : ""}">
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">${VAGUE.title}</h2><p class="t-caption t-2">${VAGUE.note}</p></div></div>
      ${Picks(RULE_TIPS)}
    </div>`;
  }

  function Huh(fresh) {
    return html`<div class="cc-huh gv-note soft-box ${fresh ? "fx-rise" : ""}">
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">這句我聽不出要做什麼</h2>
        <p class="t-caption t-2">${HUH}</p></div></div>
      ${Picks(SHORT_TIPS)}
    </div>`;
  }

  /* ---------- 調度員的回應：分配方案 ---------- */

  /** 方案的樹：調度員在最上面，一段一段往下，同時做的並排；會停下來問你的那一站有「先問你」 */
  function Route(t, v, on) {
    const n = StepTree(v, { ready: true });
    n.classList.add("cc-route");
    n.querySelector(".st-chief")?.classList.add("cc-route-chief");
    for (const s of t.steps) {
      const node = n.querySelector(`.st-node[data-step="${s.id}"]`), off = on[s.module] === false;
      if (!node) continue;
      node.classList.add("cc-step", "team-mem");
      node.classList.toggle("is-shut", off);
      node.querySelector(".st-ai")?.classList.add("ai-tag");
      node.querySelector(".st-note")?.remove();
      const ask = !s.gate ? (s.freed ? `「${s.freed.text}」直接做，不用問你` : "") : s.gate.doubt ? `${s.gate.doubt}，所以「${s.gate.text}」之前先問你` : s.gate.hard ? `「${s.gate.text}」之前會先問你，做了收不回來` : s.gate.skill ? "照你的技能，做好先給你看" : `「${s.gate.text}」之前會先問你`;
      node.append(html`<span class="st-note gv-do">${s.text}・${dur(s.minutes || getModule(s.module)?.minutes || 10)}${s.notBefore && s.notBefore > clockNow() ? `，${dayTime(s.notBefore)} 才做` : ""}</span>
        ${s.note ? html`<span class="st-note gv-do">${s.note}</span>` : null}
        ${ask ? html`<span class="st-note gv-do">${ask}</span>` : null}
        ${off ? html`<span class="st-note gv-do gv-off">這個功能關著，打開才會做</span>` : null}`);
    }
    return n;
  }

  /** 預計幾點做完（固定排程的寫下一次幾點開始） */
  function EtaBlock(t, alone) {
    const now = clockNow();
    const Big = (head, at, tail) => { const [day, hour] = at.split(" "); return html`<span>${head}${day}</span> <b class="fat">${hour}</b> <span>${tail}</span>`; };
    let main, sub, tone = "";
    if (t.recur) {
      main = Big("下一次", dayTime(nextRun(t.recur, now), now), "開始");
      sub = `${t.recur.text}，時間到自動做，每次${dur(spanOf(t))}`;
    } else {
      const eta = etaOf(t);
      const late = !!(eta && t.due && eta > t.due);
      const off = t.steps.find((s) => desk.get().modulesOn[s.module] === false);       // 要用的功能關著：做不完，就不寫幾點完成
      tone = off ? "is-need" : late ? "is-late" : "";
      main = off ? html`<b class="t-heading">做到「${getModule(off.module).name}」會停住</b>` : Big("預計", dayTime(eta || now, now), "完成");
      sub = off ? "這個功能關著。按「調整」換別的 bot 做，或到「功能與技能」打開"
        : late ? `期限 ${dayTime(t.due, now)}，會晚${dur((eta - t.due) / 60000).replace("約", "")}${alone ? "" : "。按「調整」排前面一點"}`
        : `期限 ${dayTime(t.due, now)}，來得及`;
    }
    const n = html`<div class="cc-eta ${tone}" data-eta><p class="gv-eta">${main}</p><p class="t-caption">${sub}</p></div>`;
    n.dataset.sig = n.textContent;
    return n;
  }

  function PlanCard(m, fresh) {
    const t = getTask(m.taskId);
    if (fateOf(m, t) !== "draft") return Settled(m, t, fresh);
    if (m.unsure) return Unsure(m, t, fresh);
    const v = viewOf(t);
    const on = desk.get().modulesOn;
    const applied = (t.applied || []).map(getSkill).filter(Boolean);
    const gates = t.steps.filter((s) => s.gate).length;
    const tips = [t.once && `「${t.once}」還不會自動重複，這次先做一次`, stagesOf(t.steps).some((x) => x.length > 1) && "並排的可以同時做", gates && `有 ${gates} 站要你同意`, `做好的放在${homesOf(t.steps, t).map((x) => `「${x}」`).join("")}專案`].filter(Boolean);
    // 你那句話就在上面：標題跟它一樣的話不用再寫一次
    const all = msgs(), said = all.slice(0, all.findIndex((x) => x.id === m.id)).reverse().find((x) => x.kind === "me")?.text || "";
    const same = said.startsWith(t.title.replace(/…$/, "")), why = t.recur ? "固定會做的事：放進排程，時間到自動做。" : t.priority?.reason || LEVEL[v.level].hint;
    const card = html`<article class="cc-plan soft-box ${fresh ? "fx-rise" : ""}" data-live=${m.alone ? null : ""} data-task=${t.id} aria-label=${`${chiefName()}的分配方案`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="gv-head">
        <div class="gv-k1"><span>分配方案</span>${t.recur ? html`<span class="tag">${t.recur.text}</span>` : LevelBadge(v.level)}</div>
        ${same ? null : html`<h2 class="t-title">${t.title}</h2>`}
        ${EtaBlock(t, m.alone)}
      </header>
      ${Route(t, v, on)}
      <div class="gv-sum">
        <p class="t-title gv-pace">${paceOf(t)}，約 <span data-mins>${spanOf(t)}</span> 分鐘</p>
        <p class="t-caption">${[why.replace(/。$/, ""), ...tips].join("。")}。</p>
      </div>
      <div class="gv-more">
        ${applied.length ? html`<details class="acc cc-applied" open=${openWhy.has(`${m.id}:k`)} @toggle=${(e) => { e.currentTarget.open ? openWhy.add(`${m.id}:k`) : openWhy.delete(`${m.id}:k`); }}>
          <summary>照你存的 ${applied.length} 條技能</summary>
          <div>${applied.map((k) => html`<button class="gv-k cc-skill-chip" type="button" @click=${() => openSkillEditor(k.id)}><span class="grow">${k.name}</span>${icon("edit", "ic-sm")}</button>`)}</div>
        </details>` : null}
        <details class="acc cc-why" open=${openWhy.has(m.id)} @toggle=${(e) => { e.currentTarget.open ? openWhy.add(m.id) : openWhy.delete(m.id); }}>
          <summary>為什麼這樣分配</summary>
          <ul class="cc-why-list">${reasonsOf(t).map((w) => html`<li>${w}</li>`)}</ul>
        </details>
      </div>
      ${m.alone ? html`<p class="cc-freed cc-alone">${icon("bolt", "ic-sm")}<span>${isAuto() ? "自動執行開著，直接開始" : gates ? "直接開始，要你同意的那一步會來問" : "直接開始"}</span></p>` : html`<footer class="cc-actions">
        <button class="btn btn-lg btn-dark" type="button" @click=${() => onConfirm(m, card)}>照這樣做</button>
        <button class="btn btn-ghost" type="button" @click=${() => openAdjust(m)}>調整</button>
        <button class="btn btn-soft cc-no" type="button" @click=${() => onDrop(m)}>不做了</button>
        ${startsNow() ? null : html`<button class="btn btn-plain cc-autotip" type="button" @click=${() => onAlways(m, card)}>以後都直接開始，不用再按</button>`}
      </footer>`}
    </article>`;
    return card;
  }

  /** 聽得懂字、但聽不出是哪一種事：不硬排方案，問你要交給誰 */
  function Unsure(m, t, fresh) {
    const card = html`<article class="cc-unsure gv-note soft-box ${fresh ? "fx-rise" : ""}" aria-label=${`${chiefName()}不確定要交給誰`}>
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">這句我聽不出要交給誰</h2>
        <p class="t-caption t-2">「${t.title}」可以${t.recur ? `放進固定排程（${t.recur.text}）` : `先請「${whoText(t.steps[0].module)}」記下來`}，或你直接指定一個 bot。</p></div></div>
      <footer class="gv-picks">
        <button class="btn btn-dark" type="button" @click=${() => pickModule({ onPick: (id) => handTo(m, t, id) })}><span>指定 bot</span>${icon("arrow-r", "ic-sm")}</button>
        <button class="btn btn-ghost" type="button" @click=${() => onConfirm(m, card)}><span>先記下來</span><span class="gv-jot" data-fly>${FaceOf(t.steps[0].module, { state: "idle", size: "sm" })}</span></button>
        <button class="btn btn-plain cc-no" type="button" @click=${() => onDrop(m)}>不用了</button>
      </footer>
    </article>`;
    return card;
  }

  /** 你指定了誰來做：知道要交給誰了，就照平常的（交代完直接開始） */
  function handTo(m, t, moduleId) {
    reassign(t.id, t.steps[0].id, moduleId);
    const alone = goesAlone({ task: getTask(t.id), skills: [] });
    patchMsg(m.id, { unsure: false, alone });
    const now = msgs().find((x) => x.id === m.id), card = redraw(m.id, true), r = alone ? begin(now) : null;
    if (r) later(() => leave(now, card, r), look());
  }

  /** 沒有做的、復原掉的：縮成一列，旁邊可以反悔 */
  function Folded(title, sub, label, onClick, fresh) {
    return html`<div class="cc-settled is-off soft-box ${fresh ? "fx-rise" : ""}">
      <span class="col grow g1"><b class="t-title">${title}</b><s class="t-caption t-2 clamp-1">${sub}</s></span><button class="btn btn-soft" type="button" @click=${onClick}>${label}</button>
    </div>`;
  }

  /** 方案處理完之後縮成一列：剛按下去的蓋一個章，之後寫現在的狀態（已經交出去／已排進固定排程／沒有做） */
  function Settled(m, t, fresh) {
    const Line = (head, sub, line, stamp, tag, go, onClick) => html`<button class="cc-settled is-sent soft-box ${fresh ? "fx-rise" : ""}" type="button" @click=${onClick}>
      <span class="cc-glint" aria-hidden="true"></span>
      <span class="col grow g1"><span class="t-caption t-2">${head}</span><b class="t-title clamp-2">${sub}</b>${line ? html`<span class="t-caption t-2 clamp-1">${line}</span>` : null}</span>
      ${fresh ? Stamp(stamp, { size: "sm", slam: true, tilt: -5 }) : tag}<span class="sr-only">${go}</span>${icon("chev-r", "ic-sm")}
    </button>`;
    const fate = fateOf(m, t);
    if (fate === "recurring") return Line("已排進固定排程", m.title, m.cron || recurOf(m)?.cron || "", "排好了", StateTag("is-done", "排好了"), "，看排程", () => nav.tab("schedule", { view: "recur" }));
    if (fate === "sent" && t && t.state !== "cancelled") {
      const v = viewOf(t), st = TASK_STATE[v.state] || TASK_STATE.queued, word = v.state === "done" ? "完成" : "開始了";
      return Line(`已交給${chiefName()}`, m.title, v.etaText || "", word, StateTag(st.cls, st.label), "，看樹狀圖", () => nav.tab("tree"));
    }
    const why = { dropped: "這件事沒有做", sent: t ? "這件事已經取消了" : "這件事已經結束了", off: "這個固定排程拿掉了" }[fate] || "這個方案沒有送出";
    return Folded(why, m.title, "再說一次", () => { typed = m.base || m.title || ""; input.value = typed; grow(); updateSend(); input.focus(); }, fresh);
  }

  /** 真的開始：排進去、對話裡這一張記成已經開始。回傳 confirmPlan 的結果 */
  function begin(m) {
    hold.add(m.id);
    const r = confirmPlan(m.taskId);
    if (!r) { hold.delete(m.id); return null; }
    patchMsg(m.id, r.recurring ? { status: "recurring", rid: r.recurring.id, cron: r.recurring.cron, title: r.recurring.title } : { status: "sent" });
    return r;
  }
  /** 照這樣做 */
  function onConfirm(m, card) {
    const r = begin(m);
    if (r) leave(m, card, r);
  }
  /** 以後交代完就直接開始，這一件也是 */
  function onAlways(m, card) {
    setSettings({ go: true });
    onConfirm(m, card);
    toast("以後交代完就直接開始", { icon: "bolt", action: "復原", onAction: () => { setSettings({ go: false }); toast("改回來了，之後先給你看方案", { icon: "undo" }); } });
  }
  /** 方案上的 bot 一個一個飛到「bot」分頁（固定排程飛到「排程」），這張紙折成一條；一次性的事接著帶你過去看它們開工。got＝這句話帶來的全部：提示上按「復原」，規矩、換人做、新開的專案也一起收回；cards＝跟著變成「復原了」的那幾張 */
  function leave(m, card, r, got = {}, cards = []) {
    const tell = () => tellStarted({ ...got, started: r }, () => { for (const x of cards) patchMsg(x.id, { undone: true }); if (el.isConnected) sync(); });
    const dots = [...card.querySelectorAll("[data-fly] .bf, .cc-route .team-mem[data-step] .bf")].slice(0, 5);      // data-fly：聽不出要給誰的那張，飛的是幫你記下來的那個 bot
    for (const b of card.querySelectorAll("button")) b.disabled = true;
    const tabEl = nav.tabEl(r.recurring ? "schedule" : "bots");
    dots.forEach((d, i) => later(() => { if (d.isConnected) flyTo(d, tabEl); }, i * 90));
    later(() => bump(tabEl), dots.length * 90 + 520);
    later(() => {
      hold.delete(m.id);
      const row = redraw(m.id, true);
      if (row) glint(row.querySelector(".cc-glint"));
      if (m.alone && r.recurring) tell();
    }, dots.length * 90 + 140);
    // 最後一個飛到了才換頁。這中間你自己去了別頁、在打下一句、或又說了一句（要看那一句的回答），就不拉你走
    if (!r.recurring) later(() => {
      const all = msgs(), more = all.slice(all.findIndex((x) => x.id === m.id) + 1).some((x) => x.kind === "me");
      if (nav.route === "give" && !thinking && !more && !input.value.trim()) nav.tab("bots", { launch: m.taskId });
      if (m.alone) tell();             // 沒按就開始的：說一聲，不想做可以馬上收回
    }, reduced() ? 200 : dots.length * 90 + 640);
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

  /* ---------- 調度員的回應：改了什麼（停下來、收回、開關自動執行、換人做） ---------- */

  function ChangeCard(m, fresh) {
    const { back = {}, duty = [], shut = [], rows } = m, can = !!(duty.length || shut.length || back.rules?.length || back.begun?.length || back.halt);
    const undo = () => {
      patchMsg(m.id, { undone: true });
      const say = takeBack({ back, duty: { back: duty }, shut });
      redraw(m.id, true);
      toast(say, { icon: "undo" });
    };
    return html`<article class="cc-change gv-note soft-box ${fresh ? "fx-rise" : ""} ${m.undone ? "is-off" : ""}" aria-label=${m.undone ? "復原了" : "改了什麼"}>
      ${m.undone ? html`<p class="cc-freed">${icon("undo", "ic-sm")}<span>復原了，跟原本一樣</span></p>` : null}
      <ul class="cc-rows">${rows.map((x) => html`<li>${icon(x.icon || "check")}<span class="col grow g1"><b class="t-title">${x.text}</b>${m.undone ? null : html`<span class="t-caption t-2">${x.hint}</span>`}</span></li>`)}</ul>
      ${m.freed && !m.undone ? html`<p class="cc-freed">${icon("bolt", "ic-sm")}<span>正在等你的 ${m.freed} 件，也直接開始了</span></p>` : null}
      ${rows.some((x) => x.halt) ? Picks([HALT_ALL]) : null}
      ${can && !m.undone ? html`<footer class="gv-acts"><button class="btn btn-soft" type="button" @click=${undo}>復原</button>
        ${back.halt ? html`<button class="btn btn-soft" type="button" @click=${() => nav.tab(back.halt.tasks.length ? "tree" : "schedule")}>看進度</button>` : duty.length ? html`<button class="btn btn-soft" type="button" @click=${() => nav.tab("bots")}>看 bot</button>` : shut.length ? html`<button class="btn btn-soft" type="button" @click=${() => nav.push("projects")}>看專案</button>` : html`<button class="btn btn-soft" type="button" @click=${() => nav.push("cset")}>看設定</button>`}</footer>` : null}
    </article>`;
  }

  /* ---------- 調度員的回應：記住了一件事 ---------- */

  function NoteCard(m, fresh) {
    const left = [...(m.back?.notes || []), ...(m.back?.woke || [])].filter(getNote).length, gone = m.undone || (!left && m.back?.notes.length > 0), [one] = m.places;
    const undo = () => { patchMsg(m.id, { undone: true }); undoBring(m.back); redraw(m.id, true); toast("復原了，沒有記下來", { icon: "undo" }); };
    return html`<article class="cc-change gv-note soft-box ${fresh ? "fx-rise" : ""} ${gone ? "is-off" : ""}" aria-label=${gone ? "沒有記下來" : "記住了"}>
      ${gone ? html`<p class="cc-freed">${icon("undo", "ic-sm")}<span>${m.undone ? "復原了，沒有記下來" : "後來拿掉了"}</span></p>` : null}
      <ul class="cc-rows">${m.rows.map((x) => html`<li>${icon(x.icon)}<span class="col grow g1"><b class="t-title">${x.text}</b>${gone ? null : html`<span class="t-caption t-2">${x.hint}</span>`}</span></li>`)}</ul>
      ${gone ? null : html`<footer class="gv-acts">${left ? html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>` : null}
        <button class="btn btn-soft" type="button" @click=${() => (m.places.length === 1 && getProject(one) ? nav.push("project", { id: one }) : nav.push("projects"))}>去看看</button></footer>`}
    </article>`;
  }

  /* ---------- 調度員的回應：存成技能 ---------- */

  function SkillCard(m, fresh) {
    const k = getSkill(m.skillId);
    const undo = () => {
      patchMsg(m.id, { undone: true, snap: k });
      const n = undoRules(m.back || { rules: [{ id: k.id, was: null }], steps: [] });
      redraw(m.id, true);
      toast(n ? `復原了，${n} 件停下來再等你` : "復原了，沒有存這條技能", { icon: "undo" });
    };
    if (!k) return Folded(m.undone ? "復原了，沒有存這條技能" : "這條技能已經刪掉了", m.snap?.name || "", "存回來", () => { patchMsg(m.id, { undone: false }); restoreSkill(m.snap); redraw(m.id, true); }, fresh);
    return html`<article class="cc-skill soft-box ${fresh ? "fx-rise" : ""} ${isOn(k) ? "" : "is-off"}" aria-label=${`技能：${k.name}`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="gv-head">
        <div class="gv-k1">${StateTag("is-done", m.again ? "這條之前就存過了" : "已存成技能")}
          <label class="switch"><input type="checkbox" checked=${isOn(k)} aria-label="照這條技能做" @change=${(e) => flipSkill(k, e.currentTarget.checked)}><i></i></label></div>
        <div class="row between g4"><h2 class="t-heading">${k.name}</h2>${fresh && !m.again ? Stamp("記住了", { size: "sm", slam: true, tilt: -5 }) : null}</div>
      </header>
      ${SkillFacts(k)}
      ${m.freed ? html`<p class="cc-freed">${icon("bolt", "ic-sm")}<span>正在等你的 ${m.freed} 件，也直接開始了</span></p>` : null}
      <footer class="gv-acts">
        <button class="btn btn-soft" type="button" @click=${() => openSkillEditor(k.id)}>編輯</button>
        ${m.again ? null : html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>`}
        <button class="btn btn-soft" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>全部技能</button>
      </footer>
    </article>`;
  }

  /* ---------- 調度員的回應：開專案 ---------- */

  function ProjectCard(m, fresh) {
    const p = getProject(m.projectId);
    const again = () => { const r = openProject(m.name); if (r) { patchMsg(m.id, { projectId: r.project.id }); redraw(m.id, true); } };
    if (!p) return Folded("這個專案收掉了", m.name, "再開", again, fresh);
    // 已經有東西收在裡面的，這裡就不放「復原」：到專案裡面收，才不會一按東西就不見
    const undo = () => { const back = closeProject(p.id); redraw(m.id, true); toast("復原了，沒有開這個專案", { icon: "undo", ...(back?.notes.length ? { action: "拿回來", onAction: () => { restoreProject(back); if (el.isConnected) redraw(m.id, true); } } : {}) }); };
    return html`<article class="cc-proj gv-note soft-box ${fresh ? "fx-rise" : ""}" aria-label=${`專案：${p.name}`}>
      <div class="gv-note-top"><span class="cc-proj-ic">${icon(p.icon)}</span><div class="col grow g1"><h2 class="t-title">${m.go ? `「${p.name}」專案` : m.isNew ? `「${p.name}」專案開好了` : `「${p.name}」專案本來就有`}</h2>
        <p class="t-caption t-2">${m.go ? `放${p.holds}` : "之後提到它的事、它的規矩，都會收在一起，每個 AI 都看得到。"}</p></div></div>
      <footer class="gv-acts"><button class="btn btn-soft" type="button" @click=${() => nav.push("project", { id: p.id })}>打開專案</button>
        ${m.isNew && !notesOf(p.id).length ? html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>` : null}</footer>
    </article>`;
  }

  /* ---------- 送出一句話 ---------- */

  /** 調度員「想一下」的樣子：三句話在換，下面的線一條一條長出來 */
  function Thinking() {
    const PHASES = [`${chiefName()}在聽…`, "在挑適合的 bot…", "在排時間…"];
    let i = 0, label;
    const n = html`<div class="cc-think soft-box fx-rise" role="status">
      ${ChiefFace({ state: "work" })}
      <div class="col grow"><b class="t-title" ref=${(x) => { label = x; }}>${PHASES[0]}</b>
        <span class="gv-print" aria-hidden="true"><i></i><i></i><i></i></span></div>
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

  /** 送出一句話。job＝它當成問題回答了、你說「這是要交代的事」的那一則：那句話和回答拿掉，重新交代一次 */
  function send(raw, job = null) {
    const text = toHant(raw ?? input.value).trim().slice(0, 300);
    if (thinking) return;
    if (!text) { shake(composer); return; }
    const { out, got } = respond(text, !!job), plan = out.find((m) => m.alone), old = job ? [job.me, job.id] : [];
    for (const id of old) list?.querySelector(`[data-msg="${id}"]`)?.remove();
    saveMsgs([...msgs().filter((m) => !old.includes(m.id)), ...out]);
    if (!job) { typed = ""; input.value = ""; grow(); }
    if (!list) { list = ChatList(out[0].at); mount(host, [ChatMast(), list]); }
    const me = nodeOf(out[0], true), visit = got?.open && out.length === 2 ? got.open : "";      // 只是叫我打開專案：不用想，直接過去
    const think = Thinking(), cards = out.slice(1).map((m) => nodeOf(m, true));
    const went = plan ? begin(plan) : null;                // 不用你按的現在就算數（這時候離開這一頁也不會漏掉），方案先留著給你看一眼
    list.append(me, think);
    thinking = true;
    updateSend();
    reveal(me);
    later(() => {
      think.remove();
      out.slice(1).forEach((m, i) => {
        const n = cards[i];
        n.style.setProperty("--i", String(i * 3));
        list.append(n);
        if (m.kind === "skill" && !m.again) later(() => glint(n.querySelector(".cc-glint")), 200 + i * 135);
        if (m.kind === "plan" && n.querySelector("[data-mins]")) { countUp(n.querySelector("[data-mins]"), Number(n.querySelector("[data-mins]").textContent || 0)); takeSeats(n); }
      });
      thinking = false;
      updateSend();
      reveal(me);
      if (went) later(() => leave(plan, cards[out.indexOf(plan) - 1], went, got, out.filter((m) => ["skill", "change", "note"].includes(m.kind))), look());
      if (visit) later(() => { if (nav.route === "give") nav.push("project", { id: visit }); }, 260);
    }, reduced() ? 150 : visit ? 300 : 1200);
  }

  function updateSend() { sendBtn.disabled = thinking || !input.value.trim(); }

  /** 輸入框跟著字數長高（最多五行左右），下面的內容留出一樣高的空位 */
  function grow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 124)}px`;
    el.style.setProperty("--cc-composer-h", `${composer.offsetHeight}px`);
  }

  function Composer() {
    composer = html`<div class="cc-composer vellum">
      <label class="sr-only" for="cc-say">交代一件事</label>
      <textarea id="cc-say" class="cc-say" rows="1" maxlength="300" enterkeyhint="send" placeholder=${matchMedia("(max-width: 379px)").matches ? "交代一件事…" : "交代一件事，或說「以後都…」"} ref=${(x) => { input = x; }}
        @input=${() => { typed = input.value; grow(); updateSend(); }}
        @keydown=${(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } }}></textarea>
      <button class="icon-btn" type="button" aria-label="用說的" @click=${() => openVoice({ from: "give" })}>${icon("mic")}</button>
      <button class="btn btn-primary cc-send" type="button" aria-label="送出" ref=${(x) => { sendBtn = x; }} @click=${() => send()}>${icon("send")}</button>
    </div>`;
    input.value = typed;
    return composer;
  }

  /* ---------- 右上角：範例句、清空對話 ---------- */

  function openMenu() {
    const s = openSheet({
      title: "可以這樣說",
      body: html`<div class="cx-says">${examples().map((x) => SayRow(x.text, () => { s.close(); send(x.text); }, x))}</div>
        ${msgs().length ? html`<button class="btn btn-plain cc-danger" type="button" @click=${() => { s.close(); clearChat(); }}>${icon("trash")}清空這段對話</button>` : null}`,
    });
  }

  /** 清掉對話：交出去的事、存好的技能都不動，按「復原」整段回來 */
  function clearChat() {
    const old = msgs(), live = old.find((m) => m.kind === "plan" && fateOf(m) === "draft"), draft = live && getTask(live.taskId);
    if (draft) discard(draft.id);
    saveMsgs([]);
    draw();
    el.scrollEl.scrollTop = 0;
    toast("對話清空了，交代過的事都還在", { icon: "trash", action: "復原", onAction: () => {
      if (draft) undoRules({ rules: [], steps: [], halt: { at: clockNow(), tasks: [draft], recurring: [] } });
      saveMsgs([...old, ...msgs()]);
      if (el.isConnected) draw();
    } });
  }

  /* ---------- 放上畫面之後 ---------- */

  el.onShow = () => {
    grow();
    updateSend();
    if (list) sync();                      // 從專案、技能那一頁回來：那邊改了、拿掉了的，這裡跟著換
    if (list && el.scrollEl.scrollTop === 0) el.scrollEl.scrollTop = el.scrollEl.scrollHeight;     // 對話預設看最新的
    if (wantFocus) { wantFocus = false; input.focus({ preventScroll: true }); input.setSelectionRange(typed.length, typed.length); bump(sendBtn); }
  };
  const off = memory.subscribe(() => { if (el.isConnected) sync(); });      // 專案、記的事在別的地方收掉、拿回來，這裡的卡片跟著換
  el.onDestroy = () => { off(); for (const t of timers) clearTimeout(t); };
  return follow(el, { onClock: tickLive }, sync);
}
