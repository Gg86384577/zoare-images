// 調度台 — 交代：跟調度員說一句話。你說的話靠右，它的回應是一塊一塊淡灰。
// 先看懂再動手（say.js 的 understand）：問句就回答你、不派人；要做的事、規矩、叫停才交出去（handover.js）。
// 說「以後都…」：直接存成技能、馬上算數（蓋「記住了」，可以復原）；「記住我們不賣仿冒品」：放進共用記憶；問「昨天的貼文在哪」：直接說在哪個專案；「開一個…專案」就直接開好；「取消群發」「以後文案給 Claude 寫」這種，改了哪幾樣列給你看，一樣可以復原。
// 一件事：它回你一份「分配方案」，最上面寫幾點做完，下面整棵樹寫派哪幾個 bot、誰跟誰同時做、哪裡要你同意。
// 不用按，給你看一眼就出發（設定關掉「交代完直接開始」的話，按「照這樣做」才開始）。方案上的 bot 飛到「bot」那一頁，這份方案縮成一列。
// 對話存在這台裝置，換分頁回來還在。打字的時候畫面不會整頁重畫，只改需要改的那一小塊。
// 它怎麼回應、卡片上寫什麼字、按下去會發生什麼，都在 chat.js（手機 app 也用同一份）；這裡只管網頁上怎麼畫、怎麼動。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { dur } from "../core/format.js";
import { toHant } from "../core/hant.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { bump, shake, glint, countUp, flyTo, reduced } from "../core/motion.js";
import { Stamp } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { desk, tree, getTask, getSkill, isAuto, startsNow } from "../data/console.js";
import { isOn } from "../data/dispatch.js";
import { VAGUE, HUH, RULE_TIPS } from "../data/say.js";
import { memory, getProject, notesOf, getNote } from "../data/memory.js";
import { chiefName } from "../data/crew.js";
import { viewOf, LevelBadge, StateTag, SayRow, follow, SimNote, flipSkill, tellStarted, LEVEL, getModule } from "./view.js";
import { StepTree } from "./treeview.js";
import { ChiefFace } from "./botface.js";
import { FaceOf, whoText } from "./team.js";
import { Seg, SkillFacts, dayTime, openSkillEditor, pickModule } from "./modules.js";
import { openVoice } from "./voice.js";
import { LIVE } from "../config.js";
import { shrinkTo, chooseFiles } from "../core/photo.js";
import { keepPic, picUrl } from "../live/bots.js";
import { msgs, patchMsg, talk, clearTalk, CLEARED, examples, SHORT_TIPS, HUH_TITLE, howItWorks, thoughts, fateOf, etaSay, stopSay, planOf, unsureSay, settledOf, beginPlan, dropPlan, handPlan, goFromNow, tellGo, PICS, picsLost,
  timesOf, sameTime, NO_TIME, recurTip, LEVELS, isPast, PAST, KEEP_ONE, ADJUSTED, adjustPlan, answerTo, changeOf, undoChange, notedOf, undoNoted, savedOf, undoSaved, keepSaved, openedOf, undoOpened, openAgain } from "./chat.js";

let typed = "";               // 打到一半、還沒送出的字（換分頁回來還在）
let pics = [];                // 選好、還沒送出的圖片 [{ id, src, busy }]
let usedParams = null;        // 別的畫面帶過來的那句話，只帶一次
const openWhy = new Set();    // 哪幾張方案的「為什麼這樣分配」是打開的

/** 去別的畫面：{ route｜tab, params } */
const goTo = ({ route, tab, params }) => (route ? nav.push(route, params) : nav.tab(tab, params));
/** 方案不用按就開始的，先給你看多久 */
const look = () => (reduced() ? 700 : 1700);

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

  let host, list = null, input, sendBtn, composer, picHost;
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
    const n = m.kind === "me" ? html`<div class="gv-said pg-cover ${fresh ? "fx-rise" : ""}"><span class="sr-only">你說：</span>${m.pics?.length ? html`<span class="gv-pics">${m.pics.map((x, i) => html`<img src=${x.src} alt=${`附的第 ${i + 1} 張圖片`} @error=${(e) => e.target.remove()}>`)}</span>` : null}<q>${m.text}</q></div>`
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
    const to = answerTo(m);
    return html`<div class="cc-answer gv-note soft-box ${fresh ? "fx-rise" : ""}">
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">${m.title}</h2>${m.note ? html`<p class="t-caption t-2">${m.note}</p>` : null}</div></div>
      ${m.tip ? Picks([m.tip]) : null}
      ${m.plain ? null : html`<footer class="gv-acts">${to ? html`<button class="btn btn-soft" type="button" @click=${() => goTo(to)}>${to.label}</button>` : null}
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
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">${HUH_TITLE}</h2>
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
      const say = stopSay(s, on);
      node.append(html`<span class="st-note gv-do">${say.does}</span>
        ${say.note ? html`<span class="st-note gv-do">${say.note}</span>` : null}
        ${say.ask ? html`<span class="st-note gv-do">${say.ask}</span>` : null}
        ${say.shut ? html`<span class="st-note gv-do gv-off">${say.shut}</span>` : null}`);
    }
    return n;
  }

  /** 預計幾點做完（固定排程的寫下一次幾點開始） */
  function EtaBlock(t, alone) {
    const e = etaSay(t, alone), tone = e.tone ? `is-${e.tone}` : "";
    const main = e.stop ? html`<b class="t-heading">${e.stop}</b>` : html`<span>${e.head}${e.day}</span> <b class="fat">${e.hour}</b> <span>${e.tail}</span>`;
    const n = html`<div class="cc-eta ${tone}" data-eta><p class="gv-eta">${main}</p><p class="t-caption">${e.sub}</p></div>`;
    n.dataset.sig = n.textContent;
    return n;
  }

  function PlanCard(m, fresh) {
    const t = getTask(m.taskId);
    if (fateOf(m, t) !== "draft") return Settled(m, t, fresh);
    if (m.unsure) return Unsure(m, t, fresh);
    const v = viewOf(t);
    const on = desk.get().modulesOn;
    const p = planOf(m, t);
    const card = html`<article class="cc-plan soft-box ${fresh ? "fx-rise" : ""}" data-live=${m.alone ? null : ""} data-task=${t.id} aria-label=${`${chiefName()}的分配方案`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="gv-head">
        <div class="gv-k1"><span>分配方案</span>${p.recur ? html`<span class="tag">${p.recur}</span>` : LevelBadge(p.level)}</div>
        ${p.title ? html`<h2 class="t-title">${p.title}</h2>` : null}
        ${EtaBlock(t, m.alone)}
      </header>
      ${Route(t, v, on)}
      <div class="gv-sum">
        <p class="t-title gv-pace">${p.pace}${p.mins ? html`，約 <span data-mins>${p.mins}</span> 分鐘` : null}</p>
        <p class="t-caption">${p.say}</p>
      </div>
      <div class="gv-more">
        ${p.skills.length ? html`<details class="acc cc-applied" open=${openWhy.has(`${m.id}:k`)} @toggle=${(e) => { e.currentTarget.open ? openWhy.add(`${m.id}:k`) : openWhy.delete(`${m.id}:k`); }}>
          <summary>照你存的 ${p.skills.length} 條技能</summary>
          <div>${p.skills.map((k) => html`<button class="gv-k cc-skill-chip" type="button" @click=${() => openSkillEditor(k.id)}><span class="grow">${k.name}</span>${icon("edit", "ic-sm")}</button>`)}</div>
        </details>` : null}
        <details class="acc cc-why" open=${openWhy.has(m.id)} @toggle=${(e) => { e.currentTarget.open ? openWhy.add(m.id) : openWhy.delete(m.id); }}>
          <summary>為什麼這樣分配</summary>
          <ul class="cc-why-list">${p.why.map((w) => html`<li>${w}</li>`)}</ul>
        </details>
      </div>
      ${m.alone ? html`<p class="cc-freed cc-alone">${icon("bolt", "ic-sm")}<span>${p.alone}</span></p>` : html`<footer class="cc-actions">
        <button class="btn btn-lg btn-dark" type="button" @click=${() => onConfirm(m, card)}>照這樣做</button>
        <button class="btn btn-ghost" type="button" @click=${() => openAdjust(m)}>調整</button>
        <button class="btn btn-soft cc-no" type="button" @click=${() => onDrop(m)}>不做了</button>
        ${!p.ask ? null : html`<button class="btn btn-plain cc-autotip" type="button" @click=${() => onAlways(m, card)}>以後都直接開始，不用再按</button>`}
      </footer>`}
    </article>`;
    return card;
  }

  /** 聽得懂字、但聽不出是哪一種事：不硬排方案，問你要交給誰 */
  function Unsure(m, t, fresh) {
    const card = html`<article class="cc-unsure gv-note soft-box ${fresh ? "fx-rise" : ""}" aria-label=${`${chiefName()}不確定要交給誰`}>
      <div class="gv-note-top">${ChiefFace({ size: "sm" })}<div class="col grow g1"><h2 class="t-title">這句我聽不出要交給誰</h2>
        <p class="t-caption t-2">${unsureSay(t)}</p></div></div>
      <footer class="gv-picks">
        <button class="btn btn-dark" type="button" @click=${() => pickModule({ onPick: (id) => handTo(m, id) })}><span>指定 bot</span>${icon("arrow-r", "ic-sm")}</button>
        <button class="btn btn-ghost" type="button" @click=${() => onConfirm(m, card)}><span>先記下來</span><span class="gv-jot" data-fly>${FaceOf(t.steps[0], { state: "idle", size: "sm" })}</span></button>
        <button class="btn btn-plain cc-no" type="button" @click=${() => onDrop(m)}>不用了</button>
      </footer>
    </article>`;
    return card;
  }

  /** 你指定了誰來做：知道要交給誰了，就照平常的（交代完直接開始） */
  function handTo(m, moduleId) {
    const now = handPlan(m, moduleId), card = redraw(m.id, true), r = now.alone ? begin(now) : null;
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
    const x = settledOf(m, t);
    if (x.off) return Folded(x.why, x.title, x.label, () => { typed = x.again; input.value = typed; grow(); updateSend(); input.focus(); }, fresh);
    return html`<button class="cc-settled is-sent soft-box ${fresh ? "fx-rise" : ""}" type="button" @click=${() => goTo(x)}>
      <span class="cc-glint" aria-hidden="true"></span>
      <span class="col grow g1"><span class="t-caption t-2">${x.head}</span><b class="t-title clamp-2">${x.title}</b>${x.line ? html`<span class="t-caption t-2 clamp-1">${x.line}</span>` : null}</span>
      ${fresh ? Stamp(x.stamp, { size: "sm", slam: true, tilt: -5 }) : StateTag(x.cls, x.word)}<span class="sr-only">，${x.see}</span>${icon("chev-r", "ic-sm")}
    </button>`;
  }

  /** 真的開始：排進去、對話裡這一張記成已經開始。回傳 confirmPlan 的結果 */
  function begin(m) {
    hold.add(m.id);
    const r = beginPlan(m);
    if (!r) hold.delete(m.id);
    return r;
  }
  /** 照這樣做 */
  function onConfirm(m, card) {
    const r = begin(m);
    if (r) leave(m, card, r);
  }
  /** 以後交代完就直接開始，這一件也是 */
  function onAlways(m, card) {
    goFromNow();
    onConfirm(m, card);
    tellGo();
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
    dropPlan(m);
    redraw(m.id, true);
  }

  /* ---------- 調整這個方案：輕重緩急、什麼時候做、這次派誰 ---------- */

  function openAdjust(m) {
    const t = getTask(m.taskId);
    if (!t || t.state !== "draft") return;
    const st = { level: t.priority?.level || "P4", time: m.adj?.time ? { ...m.adj.time } : null, off: new Set(), swap: {} };
    const presets = timesOf();
    let custom = !!st.time && !presets.some((p) => sameTime(p.time, st.time));
    let levelEl, timeEl, stepsEl;

    const drawLevel = () => mount(levelEl, LEVELS.map((lv) => html`<button class="choice ${st.level === lv ? "is-on" : ""}" type="button" aria-pressed=${String(st.level === lv)} @click=${() => { st.level = lv; drawLevel(); }}>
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
        : html`<p class="field-hint">${NO_TIME()}</p>`}`);

    const drawSteps = () => mount(stepsEl, t.steps.map((s) => {
      const mod = getModule(st.swap[s.id] || s.module), who = st.swap[s.id] || s;
      return html`<div class="cc-adj-step ${st.off.has(s.id) ? "is-off" : ""}">
        ${FaceOf(who, { state: "idle" })}
        <span class="col grow"><span class="t-name t-strong clamp-1">${whoText(who)}</span><span class="t-caption t-2 clamp-1">${st.swap[s.id] ? mod.does : s.text}・${dur(mod.minutes)}</span></span>
        <button class="btn btn-plain" type="button" aria-label=${`把「${whoText(who)}」換成別的 bot`} @click=${() => pickModule({ title: `「${whoText(who)}」換成誰`, taken: t.steps.map((x) => st.swap[x.id] || x.module), onPick: (id) => { st.swap[s.id] = id; drawSteps(); } })}>換</button>
        <label class="switch"><input type="checkbox" checked=${!st.off.has(s.id)} aria-label=${`這次要派「${whoText(who)}」`} @change=${(e) => {
          const box = e.currentTarget;
          if (!box.checked && st.off.size >= t.steps.length - 1) { box.checked = true; shake(box.parentElement); toast(KEEP_ONE, { icon: "info" }); return; }
          box.checked ? st.off.delete(s.id) : st.off.add(s.id);
          box.closest(".cc-adj-step").classList.toggle("is-off", !box.checked);
        }}><i></i></label>
      </div>`;
    }));

    function apply() {
      if (isPast(st.time)) { shake(timeEl); toast(PAST, { icon: "alert" }); return; }
      s.close();
      applyAdjust(m, st, t);
    }

    const s = openSheet({
      title: "調整這件事",
      body: html`
        ${t.recur ? html`<p class="notice">${icon("refresh")}<span>${recurTip(t)}</span></p>` : html`
          <div class="field"><p class="field-label">輕重緩急</p><div class="choices choices-2" ref=${(x) => { levelEl = x; }}></div></div>
          <div class="field"><p class="field-label">什麼時候做</p><div class="col g3" ref=${(x) => { timeEl = x; }}></div></div>`}
        <div class="field"><p class="field-label">這次派誰</p><div class="cc-adj-steps" ref=${(x) => { stepsEl = x; }}></div>
          <p class="field-hint">關掉＝這次跳過那一站；「換」＝這一站改給別的 bot 做。</p></div>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-dark" type="button" @click=${apply}>套用</button>`,
    });
    if (!t.recur) { drawLevel(); drawTime(); }
    drawSteps();
  }

  /** 把調整套上去：連續改好幾樣，全部改完才更新畫面 */
  function applyAdjust(m, st, t0) {
    quiet = true;
    adjustPlan(m, st, t0);
    quiet = false;
    const card = redraw(m.id, false);
    sync();
    if (card) { glint(card.querySelector(".cc-glint")); reveal(card); }
    toast(ADJUSTED, { icon: "sliders" });
  }

  /* ---------- 調度員的回應：改了什麼（停下來、收回、開關自動執行、換人做） ---------- */

  function ChangeCard(m, fresh) {
    const c = changeOf(m), undo = () => { const say = undoChange(m); redraw(m.id, true); toast(say, { icon: "undo" }); };
    return html`<article class="cc-change gv-note soft-box ${fresh ? "fx-rise" : ""} ${m.undone ? "is-off" : ""}" aria-label=${m.undone ? "復原了" : "改了什麼"}>
      ${m.undone ? html`<p class="cc-freed">${icon("undo", "ic-sm")}<span>${c.gone}</span></p>` : null}
      <ul class="cc-rows">${m.rows.map((x) => html`<li>${icon(x.icon || "check")}<span class="col grow g1"><b class="t-title">${x.text}</b>${m.undone ? null : html`<span class="t-caption t-2">${x.hint}</span>`}</span></li>`)}</ul>
      ${c.freed ? html`<p class="cc-freed">${icon("bolt", "ic-sm")}<span>${c.freed}</span></p>` : null}
      ${c.picks.length ? Picks(c.picks) : null}
      ${c.can ? html`<footer class="gv-acts"><button class="btn btn-soft" type="button" @click=${undo}>復原</button>
        <button class="btn btn-soft" type="button" @click=${() => goTo(c.see)}>${c.see.label}</button></footer>` : null}
    </article>`;
  }

  /* ---------- 調度員的回應：記住了一件事 ---------- */

  function NoteCard(m, fresh) {
    const c = notedOf(m), gone = !!c.gone, undo = () => { const say = undoNoted(m); redraw(m.id, true); toast(say, { icon: "undo" }); };
    return html`<article class="cc-change gv-note soft-box ${fresh ? "fx-rise" : ""} ${gone ? "is-off" : ""}" aria-label=${gone ? "沒有記下來" : "記住了"}>
      ${gone ? html`<p class="cc-freed">${icon("undo", "ic-sm")}<span>${c.gone}</span></p>` : null}
      <ul class="cc-rows">${m.rows.map((x) => html`<li>${icon(x.icon)}<span class="col grow g1"><b class="t-title">${x.text}</b>${gone ? null : html`<span class="t-caption t-2">${x.hint}</span>`}</span></li>`)}</ul>
      ${gone ? null : html`<footer class="gv-acts">${c.can ? html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>` : null}
        <button class="btn btn-soft" type="button" @click=${() => goTo(c.see)}>${c.see.label}</button></footer>`}
    </article>`;
  }

  /* ---------- 調度員的回應：存成技能 ---------- */

  function SkillCard(m, fresh) {
    const c = savedOf(m), k = c.k, undo = () => { const say = undoSaved(m); redraw(m.id, true); toast(say, { icon: "undo" }); };
    if (!k) return Folded(c.gone, c.name, c.label, () => { keepSaved(m); redraw(m.id, true); }, fresh);
    return html`<article class="cc-skill soft-box ${fresh ? "fx-rise" : ""} ${isOn(k) ? "" : "is-off"}" aria-label=${`技能：${k.name}`}>
      <span class="cc-glint" aria-hidden="true"></span>
      <header class="gv-head">
        <div class="gv-k1">${StateTag("is-done", c.word)}
          <label class="switch"><input type="checkbox" checked=${isOn(k)} aria-label="照這條技能做" @change=${(e) => flipSkill(k, e.currentTarget.checked)}><i></i></label></div>
        <div class="row between g4"><h2 class="t-heading">${k.name}</h2>${fresh && !m.again ? Stamp("記住了", { size: "sm", slam: true, tilt: -5 }) : null}</div>
      </header>
      ${SkillFacts(k)}
      ${c.freed ? html`<p class="cc-freed">${icon("bolt", "ic-sm")}<span>${c.freed}</span></p>` : null}
      <footer class="gv-acts">
        <button class="btn btn-soft" type="button" @click=${() => openSkillEditor(k.id)}>編輯</button>
        ${c.can ? html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>` : null}
        <button class="btn btn-soft" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>全部技能</button>
      </footer>
    </article>`;
  }

  /* ---------- 調度員的回應：開專案 ---------- */

  function ProjectCard(m, fresh) {
    const c = openedOf(m), p = c.p;
    if (!p) return Folded(c.gone, c.name, c.label, () => { if (openAgain(m)) redraw(m.id, true); }, fresh);
    const undo = () => { const { say, back } = undoOpened(m); redraw(m.id, true); toast(say, { icon: "undo", ...(back ? { action: "拿回來", onAction: () => { back(); if (el.isConnected) redraw(m.id, true); } } : {}) }); };
    return html`<article class="cc-proj gv-note soft-box ${fresh ? "fx-rise" : ""}" aria-label=${`專案：${p.name}`}>
      <div class="gv-note-top"><span class="cc-proj-ic">${icon(p.icon)}</span><div class="col grow g1"><h2 class="t-title">${c.title}</h2>
        <p class="t-caption t-2">${c.note}</p></div></div>
      <footer class="gv-acts"><button class="btn btn-soft" type="button" @click=${() => nav.push("project", { id: p.id })}>打開專案</button>
        ${c.can ? html`<button class="btn btn-soft" type="button" @click=${undo}>復原</button>` : null}</footer>
    </article>`;
  }

  /* ---------- 送出一句話 ---------- */

  /** 調度員「想一下」的樣子：三句話在換，下面的線一條一條長出來 */
  function Thinking() {
    const PHASES = thoughts();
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
    const mine = raw === undefined || raw === null ? pics : [];      // 點範例句的，不帶選好的圖片
    if (!text) { shake(composer); if (mine.length) toast("再寫一句要拿這張圖做什麼", { icon: "image" }); return; }
    if (mine.some((x) => x.busy)) { toast("圖片還在放上去，等一下再送", { icon: "image" }); return; }
    const said = talk(text, job, mine.map(({ id, src }) => ({ id, src }))), { out, got, old, plan, visit, late } = said, lost = picsLost(said);
    if (mine.length) { pics = []; drawPics(); }
    if (lost) toast(lost, { icon: "image" });
    for (const id of old) list?.querySelector(`[data-msg="${id}"]`)?.remove();
    if (!job) { typed = ""; input.value = ""; grow(); }
    if (!list) { list = ChatList(out[0].at); mount(host, [ChatMast(), list]); }
    const me = nodeOf(out[0], true);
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
      late?.then(() => { const m = msgs().find((x) => x.id === out[1].id), n = list?.querySelector(`[data-msg="${out[1].id}"]`); if (m && n) n.replaceWith(nodeOf(m, false)); });
      if (went) later(() => leave(plan, cards[out.indexOf(plan) - 1], went, got, out.filter((m) => ["skill", "change", "note"].includes(m.kind))), look());
      if (visit) later(() => { if (nav.route === "give") nav.push("project", { id: visit }); }, 260);
    }, reduced() ? 150 : visit ? 300 : 1200);
  }

  /* ---------- 附圖片：在手機上縮好、放到伺服器，做這件事的 AI 直接看得到 ---------- */

  function addPics() {
    if (pics.length >= PICS) { toast(`一次最多 ${PICS} 張`, { icon: "image" }); return; }
    chooseFiles((files) => {
      if (files.length > PICS - pics.length) toast(`一次最多 ${PICS} 張，多的沒有放`, { icon: "image" });
      for (const f of files.slice(0, PICS - pics.length)) addPic(f);
    }, { many: true });
  }
  async function addPic(file) {
    const x = { id: "", src: "", busy: true };
    pics = [...pics, x]; drawPics();
    try {
      const big = await shrinkTo(file, { side: [1568, 1200, 900], max: 900e3 });
      x.src = big; drawPics();
      x.id = LIVE ? await keepPic(big) : `demo${Date.now()}`;
      x.src = LIVE ? picUrl(x.id) : await shrinkTo(file, { side: [320, 200], max: 60e3 });
      x.busy = false;
    } catch (e) { pics = pics.filter((y) => y !== x); toast(e.message, { icon: "alert" }); }
    drawPics();
  }
  function drawPics() {
    if (!el.isConnected && !picHost) return;
    picHost.hidden = !pics.length;
    picHost.replaceChildren(...pics.map((x, i) => html`<span class="cc-pic ${x.busy ? "is-busy" : ""}">${x.src ? html`<img src=${x.src} alt=${`第 ${i + 1} 張圖片`}>` : null}<button class="press" type="button" aria-label=${`拿掉第 ${i + 1} 張圖片`} @click=${() => { pics = pics.filter((y) => y !== x); drawPics(); }}>${icon("x", "ic-sm")}</button></span>`));
    grow(); updateSend();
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
      <div class="cc-pics" hidden ref=${(x) => { picHost = x; }}></div>
      <button class="icon-btn cc-addpic" type="button" aria-label="附圖片" @click=${addPics}>${icon("image")}</button>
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
    const back = clearTalk();
    draw();
    el.scrollEl.scrollTop = 0;
    toast(CLEARED, { icon: "trash", action: "復原", onAction: () => { back(); if (el.isConnected) draw(); } });
  }

  /* ---------- 放上畫面之後 ---------- */

  el.onShow = () => {
    drawPics();
    if (list) sync();                      // 從專案、技能那一頁回來：那邊改了、拿掉了的，這裡跟著換
    if (list && el.scrollEl.scrollTop === 0) el.scrollEl.scrollTop = el.scrollEl.scrollHeight;     // 對話預設看最新的
    if (wantFocus) { wantFocus = false; input.focus({ preventScroll: true }); input.setSelectionRange(typed.length, typed.length); bump(sendBtn); }
  };
  const off = memory.subscribe(() => { if (el.isConnected) sync(); });      // 專案、記的事在別的地方收掉、拿回來，這裡的卡片跟著換
  el.onDestroy = () => { off(); for (const t of timers) clearTimeout(t); };
  return follow(el, { onClock: tickLive }, sync);
}
