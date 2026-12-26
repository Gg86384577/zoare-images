// 調度台 — 一件事的細節：你說了什麼 → 調度員怎麼判斷 → 整棵樹走到哪一站（等你的那一站直接在上面決定）→ 為什麼這樣排。
// 開著的時候會跟著示範時間更新：每一塊只在自己的資料變了才換，剛做完的那一站會彈一下。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, clockNow, getTask, getSkill, plan, moduleLoad, pause, resume, cancel, undoRules, bump as setLevel, reassign, fixesItself, isReal } from "../data/console.js";
import { MODULES, getModule, fixText, reasonsOf, LANES, QUADRANTS } from "../data/dispatch.js";
import { briefOf, briefText, placeText } from "../data/memory.js";
import { chiefName, whoDoes, getAi, getBot, listJoined, kindName } from "../data/crew.js";
import { comer, link } from "../data/work.js";
import { BotFace } from "./botface.js";
import { FaceOf, FACE, AiTag, whoText } from "./team.js";
import { StepTree, StateTag, Segs, tickSteps, faceOfTask, STEP_CLS } from "./treeview.js";
import { BotSheet } from "./botsheets.js";
import { viewOf, when, warningsOf, follow, LEVEL, TASK_STATE } from "./view.js";
import { copyText } from "../core/copy.js";
import { AskBody, AskActs, StuckActs, Long, linked, phrases, stuckTip, stuckWhy, stampOn, paint, patchLive, needShop, clockAt, dayWord, howLong } from "./inbox.js";

/** 每一站的狀態怎麼說 */
const STEP = { done: "完成", run: "進行中", wait: "等你同意", stuck: "卡住了", todo: "還沒輪到" };
/** 狀態 → 那一小塊的顏色 */
const STEP_PG = { done: "is-plain", run: "is-plain", wait: "pg-lemon", stuck: "pg-alt", todo: "is-plain" };
/** 四個象限各配一個小圖示（不只靠顏色分） */
const QUAD_ICON = { P1: "bolt", P2: "calendar", P3: "layers", P4: "hourglass" };
const OVER = ["done", "cancelled"];      // 已經結束的事：不能再暫停、改派、取消

/* ================================================================== 這一頁要寫什麼（原生 app 也照這份） */

export const isOver = (t) => OVER.includes(t.state);
const activeNow = (t) => !isOver(t) && t.state !== "paused";
const slotOf = (t, s) => plan().slots.find((x) => x.taskId === t.id && x.stepId === s.id);
const lateOf = (t) => warningsOf(t.id).find((w) => w.kind === "late");
/** 真的有 AI 在做：不猜幾點做完，寫真的知道的（幾點開始的、等誰、它上次什麼時候來）→ [小標, 時間, 沒有時間的時候寫什麼] */
function realNow(t, v) {
  if (t.steps.some((s) => s.state === "stuck" && s.soon) && v.state !== "running") return ["現在", 0, "等別家接手"];
  const run = t.steps.filter((s) => s.state === "run").map((s) => s.start || 0), i = v.steps.findIndex((s) => s.state === "todo"), who = i < 0 ? null : comer(t.steps[i]), last = who?.id ? link.get().seen[who.id]?.w : 0;
  if (v.state === "stuck") return ["現在", 0, "卡住了，等你看"];
  if (v.state === "waiting") return ["現在", 0, "等你同意"];
  if (v.state === "running") return ["開始", Math.min(...run), "正在做"];
  return last ? [`${who.name} 上次來`, last, ""] : ["現在", 0, who?.k === "none" ? `等 ${who.name} 接上` : "等 AI 來領"];
}

/** 最上面那一塊：狀態小標、多急、走到第幾站 */
export function stripOf(t, v) {
  const st = v.state === "cancelled" ? { label: "已取消", cls: "" } : TASK_STATE[v.state] || TASK_STATE.queued;
  return { tag: [st.cls, st.label], lead: v.recur || (LEVEL[v.level] || LEVEL.P4).label, prog: v.state === "done" ? `${v.total} 站都走完了` : `做完 ${v.done} 站，共 ${v.total} 站` };
}
/** 調度員的判斷：多急、為什麼、期限和預計幾點做完。時間＝{ label, day（不是今天才寫）, at（沒有就寫 words）} */
export function judgeOf(t, v) {
  const lv = LEVEL[v.level] || LEVEL.P4, late = lateOf(t);
  const end = v.state === "done" ? ["做完了", t.doneAt, "完成"]
    : v.state === "cancelled" ? ["已取消", 0, "不會做了"]
    : v.state === "paused" ? [isReal() ? "現在" : "預計做完", 0, "暫停中"]
    : isReal() ? realNow(t, v)
    : v.state === "stuck" ? ["預計做完", 0, "先解決卡住的"]
    : ["預計做完", t.eta, "排程中"];
  const why = String(t.priority?.reason || "").split(" → "), said = why.length > 1 || t.priority?.manual ? why[0] : "";      // 「你說要快、跟錢有關」；沒有特別原因的，前面那幾個字就夠了
  const at = (label, time, words, isLate = false) => { const day = time ? dayWord(time) : ""; return { label, day: day === "今天" ? "" : day, at: time ? hm(time) : "", words, late: isLate }; };
  return {
    level: `${lv.label}，${lv.hint}`, said, due: at("期限", t.due, "沒有期限"), end: at(...end, !!late),
    guess: v.state === "waiting" && !isReal() ? "這是假設你馬上同意算出來的時間。" : "",
    late: late ? `${late.text}。${isReal() ? "想快一點" : "想趕上"}，可以把它調成更急，或把某一站改派給有空的 bot。` : "",
  };
}
/** 還沒開始的那一站幾點開始：預計的；真的有 AI 在做的只寫「幾點以後」（指定的時間、安靜時段），不然就不寫 */
const startSay = (slot) => (isReal() ? (slot.start ? `${clockAt(slot.start)} 以後` : "") : `預計 ${clockAt(slot.start)} 開始`);
/** 樹上每一站：還沒輪到的補上預計幾點開始；卡住的原因下面會印大的，這裡不重複 */
export function routeSteps(t, v) {
  const active = activeNow(t);
  return v.steps.map((s) => { const slot = s.state === "todo" && !s.when && active && slotOf(t, s); return slot ? { ...s, when: startSay(slot) } : s.state === "stuck" && active ? { ...s, out: "" } : s; });
}
/** 這一站下面要不要接著讓你決定："ask" 要你同意｜"stuck" 卡住了｜"paused" 暫停中，先不能處理｜"" 不用 */
export function askOn(t, s) {
  if ((s.state !== "wait" && s.state !== "stuck") || s.soon) return "";      // soon＝有空的 bot 馬上就來幫，不用你看
  return activeNow(t) ? (s.state === "wait" ? "ask" : "stuck") : t.state === "paused" ? "paused" : "";
}
export const PAUSED_ASK = "這件事暫停中，按下面的「繼續」才能處理這一站。";

/** 這一站要不要問你：還沒做的寫會不會停、照哪一條；做完的寫是不是直接做的 */
function asked(s) {
  if (s.freed) { const k = getSkill(s.freed.by); return ["問你嗎", `${s.state === "done" ? "直接做完，沒有問你" : "不用，直接做"}${k ? `（照「${k.name}」）` : ""}`]; }
  if (!s.gate || s.state !== "todo") return null;
  return ["問你嗎", s.approved ? "你已經同意了，時間到就做" : `${s.gate.text}之前會先問你`];
}
/** 點一站之後的面板：第幾站、誰做的、小標、一行一行的說明、去哪個專案找 */
export function stepOf(t, s) {
  const now = clockNow(), slot = slotOf(t, s);
  const time = s.state === "done" ? (s.start && s.end ? ["時間", `${hm(s.start)}–${hm(s.end)}`] : null)
    : s.state === "run" ? (isReal() ? ["開始", hm(s.start)] : ["會好", `約 ${hm(s.end)}`])
    : s.state === "wait" && s.since ? ["等了", howLong(now - s.since)]
    : s.state === "stuck" && s.start ? ["卡了", howLong(now - s.start)]
    : s.notBefore && s.notBefore > now ? ["開始", `${clockAt(s.notBefore)} 才做`]
    : slot && activeNow(t) ? (!isReal() ? ["開始", `預計 ${clockAt(slot.start)}`] : slot.start ? ["開始", `${clockAt(slot.start)} 以後`] : slot.turn ? ["現在", comer(s).k === "none" ? `等 ${comer(s).name} 接上` : `等 ${comer(s).name || "AI"} 來領`] : ["開始", "前一站做完就接著做"]) : null;
  const rows = [["做什麼", s.text], time, s.note ? ["交代", s.note] : null, s.out && s.state === "done" ? ["做出來的", s.out] : null, s.state === "stuck" ? ["卡在哪", stuckWhy(s)] : null,
    s.fix ? ["怎麼解決", fixText(s)] : null, ...(s.fixed || []).map((f) => ["解決過", f.ai ? `${f.why}，${f.done}` : `${f.why}：${f.done}（「${whoText(f.who)}」${f.who === s.module ? "自己改好" : "來幫忙"}）`]), asked(s)].filter(Boolean);
  const brief = briefOf(t, s.id), at = s.state === "done" ? brief?.put : brief?.project;
  return {
    title: `第 ${t.steps.indexOf(s) + 1} 站`, tag: [STEP_CLS[s.soon ? "todo" : s.state] || "", s.fix ? "正在解決" : s.soon ? "等人來幫" : STEP[s.state] || STEP.todo], rows,
    full: s.state === "done" ? s.full || "" : "",      // AI 交回來的整份（上面只寫第一句）
    place: at ? { id: at.id, icon: at.icon || "folder", name: `「${at.name}」專案`, text: briefText(t, s.id) } : null, move: s.state !== "done" && !isOver(t),
  };
}
export const FULL = { title: "整份內容", copy: "複製", copied: "整份複製好了" };
/** 為什麼這樣排（一條一條）、照哪些技能做 */
export function whyOf(t) {
  const why = reasonsOf(t);
  return { why: why.length ? why : ["照你說的順序，一站一站做。"], skills: (t.applied || []).map(getSkill).filter(Boolean) };
}
export const NO_SKILL = () => `這件事沒有套用技能。交代時說一句「以後都…」，${chiefName()}就會記住，下次自動照做。`;

/** 輕重緩急那個面板：現在是誰判斷的、四格 */
export const levelNow = (t) => (t.priority?.manual ? "現在是你手動調整的。" : `${chiefName()}的判斷：${t.priority?.reason || ""}`);
export const levelsOf = (t) => Object.values(QUADRANTS).map((q) => ({ id: q.level, icon: QUAD_ICON[q.level], name: q.name, hint: q.hint, on: t.priority?.level === q.level }));
export const levelHint = () => `越急、越重要的排越前面；改了之後，${chiefName()}會把所有事情重新排一次。`;
/** 改成哪一格（本來就是那一格就不動） */
export function pickLevel(t, level) {
  if (t.priority?.level === level) return;
  setLevel(t.id, level);
  toast(`改成「${Object.values(QUADRANTS).find((q) => q.level === level).name}」，順序重新排好了`, { icon: "flag" });
}

/** 自己加進來的專案、Code：也可以指定給它（代號前面加 @，跟功能分開） */
const joinedFor = (step) => listJoined().sort((a, b) => b.from.seen - a.from.seen).slice(0, 12).map((b) => {
  const here = step.bot === b.id;
  return { id: `@${b.id}`, bot: b, name: b.name, desc: `${getAi(b.ai)?.name || ""} 的${kindName(b)}`, here, off: false, state: here ? "run" : "idle", say: here ? "現在這一站" : `${when(b.from.seen)}來過` };
});
/** 改派：還沒做完的站（選哪一站）、每一區的 bot 現在忙不忙 */
export function movesOf(t, stepId) {
  const open = (t?.steps || []).filter((x) => x.state !== "done"), step = open.find((x) => x.id === stepId) || open[0], load = moduleLoad(), on = desk.get().modulesOn;
  if (!step) return null;
  const mine = joinedFor(step);
  return {
    cur: step.id, say: open.length > 1 ? "要改派哪一站？" : `現在是「${whoText(step)}」。換給誰做？`,
    steps: open.length > 1 ? open.map((x) => ({ id: x.id, name: `第 ${t.steps.indexOf(x) + 1} 站・${getModule(x.module)?.name}` })) : [],
    lanes: [...(mine.length ? [{ name: "專案和 Code", mods: mine }] : []), ...Object.entries(LANES).map(([lane, name]) => ({ name, mods: MODULES.filter((m) => m.lane === lane).map((m) => {
      const here = m.id === step.module && !mine.some((x) => x.here), off = on[m.id] === false, l = load[m.id] || { queue: 0 };
      const busy = l.running ? `正在忙${l.queue ? `，後面排 ${l.queue} 件` : ""}` : l.queue ? `後面排 ${l.queue} 件` : "現在有空";
      return { id: m.id, name: whoText(m.id), desc: m.desc, here, off, state: here ? "run" : off ? "off" : l.running ? "run" : "idle", say: here ? "現在這一站" : off ? "已關閉" : busy };
    }) }))],
  };
}
/** 真的改派。to＝功能的代號，或「@」開頭的專案、Code（做的事一樣，換它來做） */
export function moveTo(id, stepId, to) {
  const bot = to[0] === "@" ? getBot(to.slice(1)) : null, step = getTask(id)?.steps.find((x) => x.id === stepId);
  if (!step || (to[0] === "@" && !bot)) return;
  reassign(id, stepId, bot ? step.module : to, bot?.id);
  toast(`改派給「${bot ? bot.name : whoText(to)}」了`, { icon: "swap" });
}

/** 暫停／繼續、取消（取消可以復原） */
export function flipPause(id) {
  const t = getTask(id);
  if (!t) return;
  if (t.state === "paused") { resume(id); toast(`繼續了，${chiefName()}接著往下排`, { icon: "play" }); }
  else { pause(id); toast("先暫停，這件事不會往下做", { icon: "pause" }); }
}
export function callOff(id) {
  const back = cancel(id);
  toast("取消了，還沒做的都不做了", { icon: "x", action: "復原", onAction: () => { undoRules(back); toast("復原了，接著做", { icon: "undo" }); } });
}

/* ================================================================== 畫面 */

export default function TaskScreen({ params }) {
  const id = params.id;
  let strip, said, judge, route, why, gone, content, bar, pauseBtn;
  let last = null;        // 上一次每一站的狀態，用來找出「剛剛做完的那一站」
  let lastState = null;

  /* ---------------------------------------------------------------- 動作 */

  /** 調整輕重緩急：四個象限，用白話寫 */
  function openLevel() {
    const t = getTask(id);
    if (!t) return;
    const s = openSheet({
      title: "調整輕重緩急",
      body: html`<p class="t-body">${levelNow(t)}</p>
        <div class="choices choices-2">
          ${levelsOf(t).map((q) => html`<button class=${`choice tk-quad${q.on ? " is-on" : ""}`} type="button" aria-pressed=${String(q.on)} @click=${() => { s.close(); pickLevel(t, q.id); }}>${icon(q.icon)}<b class="t-title">${q.name}</b><span class="t-caption">${q.hint}</span></button>`)}
        </div>
        <p class="t-caption">${levelHint()}</p>`,
    });
  }

  /** 改派：選一站，換別的 bot 來做 */
  function openReassign(stepId) {
    const first = movesOf(getTask(id), stepId);
    if (!first) return;
    let cur = first.cur;
    const chips = html`<div></div>`;
    const list = html`<div class="col tk-lanes"></div>`;
    const s = openSheet({ title: "換誰來做", body: html`${chips}${list}` });
    const draw = () => {
      const now = movesOf(getTask(id), cur);
      if (!now) { s.close(); return; }
      cur = now.cur;
      mount(chips, now.steps.length ? html`<p class="t-body">${now.say}</p>
        <div class="chips" role="group" aria-label="要改派哪一站">
          ${now.steps.map((x) => html`<button class="chip ${x.id === cur ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === cur)} @click=${() => { cur = x.id; draw(); }}>${x.name}</button>`)}
        </div>` : html`<p class="t-body">${now.say}</p>`);
      mount(list, now.lanes.map(({ name, mods }) => html`<div class="col">
        <h3 class="t-heading">${name}</h3>
        <div class="list">${mods.map((m) => html`<button class="list-row tk-pick" type="button" disabled=${m.here || m.off} @click=${() => { moveTo(id, cur, m.id); s.close(); }}>
            ${m.bot ? BotFace(m.bot, { state: "idle", size: "sm" }) : FaceOf(m.id, { state: m.state })}
            <span class="col grow">
              <b class="t-name">${m.name}</b>
              <span class="t-micro">${m.desc}</span>
            </span>
            ${m.here ? html`<b class="t-over nowrap">${m.say}</b>` : html`<span class="t-micro">${m.say}</span>`}
          </button>`)}</div>
      </div>`));
    };
    draw();
  }

  function askCancel() { callOff(id); nav.pop(); }

  /* ---------------------------------------------------------------- 每一塊怎麼畫 */

  /** 最上面那一塊：什麼狀態、什麼事、現在在做什麼、走到第幾站 */
  function Strip(t, v) {
    const s = stripOf(t, v), x = faceOfTask(t);
    return html`<header class="mast pg-cover grain">
      <div class="tk-meta">${StateTag(...s.tag)}<span>${s.lead}・${From(t)}</span></div>
      <h1 class="mast-t tk-h">${t.title}</h1>
      <div class="tk-line"><span aria-hidden="true">${x ? BotFace(x.bot, { state: FACE[x.state] || "idle", size: "" }) : null}</span><p data-now=${id}>${v.nowText}</p></div>
      <div class="tk-prog">${Segs(v)}<span>${s.prog}</span></div>
    </header>`;
  }

  /** 這件事是怎麼來的：你什麼時候說的，或是哪個固定排程 */
  function From(t) {
    return t.kind === "scheduled" ? "固定排程" : html`<span data-rel=${t.at}>${when(t.at)}</span>交代`;
  }

  /** 你原本說的那句話 */
  function Said(t) {
    return html`<p class="tv-said"><span class="t-caption t-2">${t.kind === "scheduled" ? "固定排程" : "你說"}</span><q>${t.raw || t.title}</q></p>`;
  }

  /** 時間：不是今天就多寫哪一天 */
  const At = (x) => html`<div class="${x.late ? "is-late" : ""}"><dt>${x.label}${x.day ? `（${x.day}）` : ""}</dt><dd class=${x.at ? "fat" : ""}>${x.at || x.words}</dd></div>`;

  /** 調度員的判斷：多急、為什麼；期限和預計幾點做完印得最大 */
  function Judge(t, v) {
    const j = judgeOf(t, v);
    return html`<p><b>${j.level}</b>${j.said ? `　${j.said}` : ""}</p>
      <dl class="tk-facts">${At(j.due)}${At(j.end)}</dl>
      ${j.guess ? html`<p class="t-caption t-2">${j.guess}</p>` : null}
      ${j.late ? html`<p class="notice notice-hot">${icon("alert")}<span>${j.late}</span></p>` : null}`;
  }

  const itemOf = (t, s) => ({ task: t, step: s, kind: s.state === "stuck" ? "stuck" : "approve", module: getModule(s.module) });

  /** 樹：等你的那一站下面直接接著草稿和「退回／以後都同意／同意」；卡住的那一站接著怎麼辦 */
  function Route(t, v, fresh) {
    const tree = StepTree({ ...v, steps: routeSteps(t, v) }, { fresh, onStep: (s) => openStep(s.id), look: (s) => placeText(s, t) });
    for (const s of t.steps) {
      const how = askOn(t, s);
      if (!how) continue;
      const item = itemOf(t, s);
      const block = how === "paused" ? html`<div class="tk-ask ${STEP_PG[s.state]}"><p>${PAUSED_ASK}</p></div>`
        : how === "ask" ? html`<div class="tk-ask pg-lemon">${AskBody(item, { full: true })}<div class="ap-acts">${AskActs(item, { before: () => { const lift = stampOn(content); setTimeout(lift, 1500); return lift; } })}</div></div>`
        : html`<div class="tk-ask pg-alt"><p class="ap-reason">${phrases(stuckWhy(s))}</p><p class="ap-stuck-tip">${stuckTip(s, t.round)}</p>
            <div class="ap-acts">${StuckActs(item, html`<button class="btn btn-ghost" type="button" @click=${() => openReassign(s.id)}>改派</button>`)}</div></div>`;
      const node = tree.querySelector(`[data-step="${s.id}"]`);
      if (block && node) { node.classList.add("has-ask"); node.after(block); }
    }
    return tree;
  }

  /** 點一站：誰做的、什麼時候、做了什麼、做出什麼、去哪個專案找東西 */
  function openStep(stepId) {
    const t = getTask(id), s = t?.steps.find((x) => x.id === stepId);
    if (!s) return;
    const x = stepOf(t, s), bot = whoDoes(s), at = x.place;
    const place = at ? html`<div class="list"><button class="list-row" type="button" @click=${() => { sheet.close(); nav.push("project", { id: at.id }); }}>${icon(at.icon)}<span class="col grow"><b class="t-name">${at.name}</b><span class="t-caption t-2">${at.text}</span></span>${icon("chev-r", "ic-sm chev")}</button></div>` : null;
    const sheet = openSheet({
      title: x.title,
      body: html`<div class="tk-who ${STEP_PG[s.state]}">${FaceOf(s, { state: s.state, size: "" })}<div class="col g1 grow"><b class="t-heading">${phrases(whoText(s))}</b>${AiTag(getAi(bot?.ai))}</div>${StateTag(...x.tag)}</div>
        <table class="spec"><tbody>${x.rows.map(([k, word]) => html`<tr><th scope="row">${k}</th><td>${word}</td></tr>`)}</tbody></table>
        ${x.full ? html`<section class="tk-full"><div class="row"><h3 class="t-title grow">${FULL.title}</h3><button class="btn btn-soft btn-sm" type="button" @click=${() => copyText(x.full, FULL.copied)}>${icon("copy")}${FULL.copy}</button></div>${Long(x.full.split("\n").map((l) => html`<span>${linked(l)}</span>`))}</section>` : null}
        ${place}`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => { sheet.close(); bot ? BotSheet(bot.id) : nav.push("module", { id: s.module }); }}>看這個 bot</button>
        ${x.move ? html`<button class="btn btn-ghost" type="button" @click=${() => { sheet.close(); openReassign(s.id); }}>改派</button>` : null}`,
    });
  }

  function Why(t) {
    const { why, skills } = whyOf(t);
    return html`<details class="acc" open>
        <summary>${chiefName()}為什麼這樣排</summary>
        <ol class="tk-why">${why.map((w, i) => html`<li><span class="no" aria-hidden="true">${i + 1}</span><span>${w}</span></li>`)}</ol>
      </details>
      <details class="acc">
        <summary>照這些技能做${skills.length ? `（${skills.length}）` : ""}</summary>
        ${skills.length
          ? html`<div class="chips">${skills.map((k) => html`<button class="chip" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>${k.name}</button>`)}</div>`
          : html`<p>${NO_SKILL()}</p>`}
      </details>`;
  }

  /* ---------------------------------------------------------------- 畫面 */

  function tick() {
    const v = viewOf(id);
    if (!v) return;
    tickSteps(el, [v]);
    patchLive(el);
  }

  function draw() {
    const t = getTask(id);
    const missing = !t || t.state === "draft";
    gone.hidden = !missing;
    content.hidden = missing;
    const over = missing || isOver(t);
    bar.hidden = over;
    el.classList.toggle("has-cta", !over);
    if (missing) return;
    const v = viewOf(t);
    const navTitle = el.querySelector(".nav-title");      // 往下捲之後，上面那條列顯示這件事的名字
    navTitle.textContent = t.title;
    navTitle.removeAttribute("aria-hidden");

    const moved = last ? t.steps.filter((s) => last[s.id] && last[s.id] !== s.state) : [];
    const fresh = new Set(moved.filter((s) => s.state === "done").map((s) => s.id));
    if (paint(strip, JSON.stringify([v.state, v.level, t.title, v.recur, t.steps.map((s) => s.module + s.state)]), () => Strip(t, v)) && last) {
      strip.classList.remove("no-fx");
      for (const s of moved) bump(strip.querySelector(`[data-seg="${s.id}"]`));
      if (v.state === "done" && lastState && lastState !== "done") toast("這件事做完了", { icon: "check" });
    }
    paint(said, JSON.stringify([t.raw, t.kind]), () => Said(t));
    paint(judge, JSON.stringify([v.state, t.priority, t.due, t.eta, t.doneAt, warningsOf(id)]), () => Judge(t, v));
    if (paint(route, JSON.stringify([t.state, t.steps, plan().slots.filter((x) => x.taskId === id).map((x) => clockAt(x.start)), desk.get().skills.length, fixesItself()]), () => Route(t, v, fresh))) {
      for (const s of moved) if (!fresh.has(s.id)) bump(route.querySelector(`.st-node[data-step="${s.id}"] .st-face`));
    }
    last = Object.fromEntries(t.steps.map((s) => [s.id, s.state]));
    lastState = v.state;
    paint(why, JSON.stringify([reasonsOf(t), t.applied, (t.applied || []).map((k) => getSkill(k)?.name)]), () => Why(t));

    const paused = t.state === "paused";
    mount(pauseBtn, html`${icon(paused ? "play" : "pause")}<span>${paused ? "繼續" : "暫停"}</span>`);
    tick();
  }

  const el = Screen({
    title: "任務細節",
    mast: "own",
    pg: "cover",
    back: true,
    className: "tk",
    cta: html`
      <button class="tk-tool" type="button" ref=${(x) => { pauseBtn = x; }} @click=${() => flipPause(id)}></button>
      <button class="tk-tool" type="button" @click=${openLevel}>${icon("flag")}<span>輕重緩急</span></button>
      <button class="tk-tool" type="button" @click=${() => openReassign()}>${icon("swap")}<span>改派</span></button>
      <button class="tk-tool" type="button" @click=${askCancel}>${icon("x")}<span>取消</span></button>`,
    body: html`
      <div class="tk-desk" data-task=${id} ref=${(x) => { content = x; }}>
        <div class="tk-top" data-title ref=${(x) => { strip = x; }}></div>
        <section class="section part"><div ref=${(x) => { said = x; }}></div><div class="tk-judge" ref=${(x) => { judge = x; }}></div></section>
        <section class="section part"><h2 class="t-h1">走到哪了</h2><div class="soft-box tk-tree" ref=${(x) => { route = x; }}></div></section>
        <section class="section part" ref=${(x) => { why = x; }}></section>
      </div>
      <div class="tk-gone" hidden ref=${(x) => { gone = x; }}>
        <p class="t-h1">找不到這件事</p><p class="t-body t-2">它可能已經取消，或是清空過了。</p>
        <button class="btn btn-primary" type="button" @click=${() => nav.pop()}>回上一頁</button>
      </div>`,
  });
  bar = el.querySelector(".cta-bar");
  bar.classList.add("tk-bar");

  needShop(() => { if (el.isConnected) { route.__sig = ""; draw(); } });
  draw();
  return follow(el, { onClock: tick }, draw);
}
