// 調度台 — 一件事的細節：你說了什麼 → 調度員怎麼判斷 → 整棵樹走到哪一站（等你的那一站直接在上面決定）→ 為什麼這樣排。
// 開著的時候會跟著示範時間更新：每一塊只在自己的資料變了才換，剛做完的那一站會彈一下。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, clockNow, getTask, getSkill, plan, moduleLoad, pause, resume, cancel, undoRules, bump as setLevel, reassign, fixesItself } from "../data/console.js";
import { MODULES, getModule, fixText, reasonsOf, LANES, QUADRANTS } from "../data/dispatch.js";
import { briefOf, briefText, placeText } from "../data/memory.js";
import { chiefName, botOf, getAi } from "../data/crew.js";
import { BotFace } from "./botface.js";
import { FaceOf, FACE, AiTag, whoText } from "./team.js";
import { StepTree, StateTag, Segs, tickSteps, faceOfTask, STEP_CLS } from "./treeview.js";
import { BotSheet } from "./botsheets.js";
import { viewOf, when, warningsOf, follow, LEVEL, TASK_STATE } from "./view.js";
import { AskBody, AskActs, StuckActs, stuckTip, stampOn, paint, patchLive, needShop, clockAt, dayWord, howLong } from "./inbox.js";

/** 每一站的狀態怎麼說 */
const STEP = { done: "完成", run: "進行中", wait: "等你同意", stuck: "卡住了", todo: "還沒輪到" };
/** 狀態 → 那一小塊的顏色 */
const STEP_PG = { done: "is-plain", run: "is-plain", wait: "pg-lemon", stuck: "pg-alt", todo: "is-plain" };
/** 四個象限各配一個小圖示（不只靠顏色分） */
const QUAD_ICON = { P1: "bolt", P2: "calendar", P3: "layers", P4: "hourglass" };
const OVER = ["done", "cancelled"];      // 已經結束的事：不能再暫停、改派、取消
export default function TaskScreen({ params }) {
  const id = params.id;
  let strip, said, judge, route, why, gone, content, bar, pauseBtn;
  let last = null;        // 上一次每一站的狀態，用來找出「剛剛做完的那一站」
  let lastState = null;

  /* ---------------------------------------------------------------- 動作 */

  function togglePause() {
    const t = getTask(id);
    if (!t) return;
    if (t.state === "paused") { resume(id); toast(`繼續了，${chiefName()}接著往下排`, { icon: "play" }); }
    else { pause(id); toast("先暫停，這件事不會往下做", { icon: "pause" }); }
  }

  /** 調整輕重緩急：四個象限，用白話寫 */
  function openLevel() {
    const t = getTask(id);
    if (!t) return;
    const s = openSheet({
      title: "調整輕重緩急",
      body: html`<p class="t-body">${t.priority?.manual ? "現在是你手動調整的。" : `${chiefName()}的判斷：${t.priority?.reason || ""}`}</p>
        <div class="choices choices-2">
          ${Object.values(QUADRANTS).map((q) => html`<button class="choice tk-quad" type="button" aria-pressed=${String(t.priority?.level === q.level)} @click=${() => {
            s.close();
            if (t.priority?.level === q.level) return;
            setLevel(id, q.level);
            toast(`改成「${q.name}」，順序重新排好了`, { icon: "flag" });
          }}>${icon(QUAD_ICON[q.level])}<b class="t-title">${q.name}</b><span class="t-caption">${q.hint}</span></button>`).map((b, i) => { b.classList.toggle("is-on", t.priority?.level === `P${i + 1}`); return b; })}
        </div>
        <p class="t-caption">越急、越重要的排越前面；改了之後，${chiefName()}會把所有事情重新排一次。</p>`,
    });
  }

  /** 改派：選一站，換別的 bot 來做 */
  function openReassign(stepId) {
    const t0 = getTask(id);
    const open = (t0?.steps || []).filter((x) => x.state !== "done");
    if (!open.length) return;
    let cur = open.some((x) => x.id === stepId) ? stepId : open[0].id;
    const chips = html`<div></div>`;
    const list = html`<div class="col tk-lanes"></div>`;
    const s = openSheet({ title: "換誰來做", body: html`${chips}${list}` });
    const draw = () => {
      const t = getTask(id);
      const step = t?.steps.find((x) => x.id === cur);
      if (!step) { s.close(); return; }
      const load = moduleLoad();
      const on = desk.get().modulesOn;
      mount(chips, open.length > 1 ? html`<p class="t-body">要改派哪一站？</p>
        <div class="chips" role="group" aria-label="要改派哪一站">
          ${open.map((x) => html`<button class="chip ${x.id === cur ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === cur)} @click=${() => { cur = x.id; draw(); }}>第 ${t.steps.indexOf(x) + 1} 站・${getModule(x.module)?.name}</button>`)}
        </div>` : html`<p class="t-body">現在是「${whoText(step.module)}」。換給誰做？</p>`);
      mount(list, Object.entries(LANES).map(([lane, name]) => html`<div class="col">
        <h3 class="t-heading">${name}</h3>
        <div class="list">${MODULES.filter((m) => m.lane === lane).map((m) => {
          const here = m.id === step.module;
          const off = on[m.id] === false;
          const l = load[m.id] || { queue: 0 };
          const busy = l.running ? `正在忙${l.queue ? `，後面排 ${l.queue} 件` : ""}` : l.queue ? `後面排 ${l.queue} 件` : "現在有空";
          return html`<button class="list-row tk-pick" type="button" disabled=${here || off} @click=${() => {
            reassign(id, cur, m.id);
            s.close();
            toast(`改派給「${whoText(m.id)}」了`, { icon: "swap" });
          }}>
            ${FaceOf(m.id, { state: here ? "run" : off ? "off" : l.running ? "run" : "idle" })}
            <span class="col grow">
              <b class="t-name">${whoText(m.id)}</b>
              <span class="t-micro">${m.desc}</span>
            </span>
            ${here ? html`<b class="t-over nowrap">現在這一站</b>` : html`<span class="t-micro">${off ? "已關閉" : busy}</span>`}
          </button>`;
        })}</div>
      </div>`));
    };
    draw();
  }

  function askCancel() {
    const back = cancel(id);
    toast("取消了，還沒做的都不做了", { icon: "x", action: "復原", onAction: () => { undoRules(back); toast("復原了，接著做", { icon: "undo" }); } });
    nav.pop();
  }

  /* ---------------------------------------------------------------- 每一塊怎麼畫 */

  /** 最上面那一塊：什麼狀態、什麼事、現在在做什麼、走到第幾站 */
  function Strip(t, v) {
    const st = v.state === "cancelled" ? { label: "已取消", cls: "" } : TASK_STATE[v.state] || TASK_STATE.queued, x = faceOfTask(t);
    return html`<header class="mast pg-cover grain">
      <div class="tk-meta">${StateTag(st.cls, st.label)}<span>${v.recur || (LEVEL[v.level] || LEVEL.P4).label}・${From(t)}</span></div>
      <h1 class="mast-t tk-h">${t.title}</h1>
      <div class="tk-line"><span aria-hidden="true">${x ? BotFace(x.bot, { state: FACE[x.state] || "idle", size: "" }) : null}</span><p data-now=${id}>${v.nowText}</p></div>
      <div class="tk-prog">${Segs(v)}<span>${v.state === "done" ? `${v.total} 站都走完了` : `做完 ${v.done} 站，共 ${v.total} 站`}</span></div>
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
  function At(label, t, words, late) {
    const day = t ? dayWord(t) : "";
    return html`<div class="${late ? "is-late" : ""}"><dt>${label}${day && day !== "今天" ? `（${day}）` : ""}</dt><dd class=${t ? "fat" : ""}>${t ? hm(t) : words}</dd></div>`;
  }

  /** 調度員的判斷：多急、為什麼；期限和預計幾點做完印得最大 */
  function Judge(t, v) {
    const lv = LEVEL[v.level] || LEVEL.P4;
    const late = warningsOf(id).find((w) => w.kind === "late");
    const end = v.state === "done" ? ["做完了", t.doneAt, "完成"]
      : v.state === "cancelled" ? ["已取消", 0, "不會做了"]
      : v.state === "paused" ? ["預計做完", 0, "暫停中"]
      : v.state === "stuck" ? ["預計做完", 0, "先解決卡住的"]
      : ["預計做完", t.eta, "排程中"];
    const why = String(t.priority?.reason || "").split(" → "), said = why.length > 1 || t.priority?.manual ? why[0] : "";      // 「你說要快、跟錢有關」；沒有特別原因的，前面那幾個字就夠了
    return html`<p><b>${lv.label}，${lv.hint}</b>${said ? `　${said}` : ""}</p>
      <dl class="tk-facts">${At("期限", t.due, "沒有期限")}${At(end[0], end[1], end[2], late)}</dl>
      ${v.state === "waiting" ? html`<p class="t-caption t-2">這是假設你馬上同意算出來的時間。</p>` : null}
      ${late ? html`<p class="notice notice-hot">${icon("alert")}<span>${late.text}。想趕上，可以把它調成更急，或把某一站改派給有空的 bot。</span></p>` : null}`;
  }

  const slotOf = (s) => plan().slots.find((x) => x.taskId === id && x.stepId === s.id);
  const activeNow = (t) => !OVER.includes(t.state) && t.state !== "paused";
  const itemOf = (t, s) => ({ task: t, step: s, kind: s.state === "stuck" ? "stuck" : "approve", module: getModule(s.module) });

  /** 樹：等你的那一站下面直接接著草稿和「退回／以後都同意／同意」；卡住的那一站接著怎麼辦 */
  function Route(t, v, fresh) {
    const active = activeNow(t);
    const steps = v.steps.map((s) => { const slot = s.state === "todo" && !s.when && active && slotOf(s); return slot ? { ...s, when: `預計 ${clockAt(slot.start)} 開始` } : s.state === "stuck" && active ? { ...s, out: "" } : s; });      // 卡住的原因下面會印大的
    const tree = StepTree({ ...v, steps }, { fresh, onStep: (s) => openStep(s.id), look: (s) => placeText(s, t) });
    for (const s of t.steps) {
      if ((s.state !== "wait" && s.state !== "stuck") || s.soon) continue;      // soon＝有空的 bot 馬上就來幫，不用你看
      const item = itemOf(t, s);
      const block = !active ? (t.state === "paused" ? html`<div class="tk-ask ${STEP_PG[s.state]}"><p>這件事暫停中，按下面的「繼續」才能處理這一站。</p></div>` : null)
        : s.state === "wait" ? html`<div class="tk-ask pg-lemon">${AskBody(item, { full: true })}<div class="ap-acts">${AskActs(item, { before: () => { const lift = stampOn(content); setTimeout(lift, 1500); return lift; } })}</div></div>`
        : html`<div class="tk-ask pg-alt"><p class="ap-reason">${s.why || "這一站需要你看一下"}</p><p class="ap-stuck-tip">${stuckTip(s)}</p>
            <div class="ap-acts">${StuckActs(item, html`<button class="btn btn-ghost" type="button" @click=${() => openReassign(s.id)}>改派</button>`)}</div></div>`;
      const node = tree.querySelector(`[data-step="${s.id}"]`);
      if (block && node) { node.classList.add("has-ask"); node.after(block); }
    }
    return tree;
  }

  /** 這一站要不要問你：還沒做的寫會不會停、照哪一條；做完的寫是不是直接做的 */
  function asked(s) {
    if (s.freed) { const k = getSkill(s.freed.by); return ["問你嗎", `${s.state === "done" ? "直接做完，沒有問你" : "不用，直接做"}${k ? `（照「${k.name}」）` : ""}`]; }
    if (!s.gate || s.state !== "todo") return null;
    return ["問你嗎", s.approved ? "你已經同意了，時間到就做" : `${s.gate.text}之前會先問你`];
  }

  /** 點一站：誰做的、什麼時候、做了什麼、做出什麼、去哪個專案找東西 */
  function openStep(stepId) {
    const t = getTask(id), s = t?.steps.find((x) => x.id === stepId);
    if (!s) return;
    const now = clockNow(), slot = slotOf(s), bot = botOf(s.module);
    const time = s.state === "done" ? (s.start && s.end ? ["時間", `${hm(s.start)}–${hm(s.end)}`] : null)
      : s.state === "run" ? ["會好", `約 ${hm(s.end)}`]
      : s.state === "wait" && s.since ? ["等了", howLong(now - s.since)]
      : s.state === "stuck" && s.start ? ["卡了", howLong(now - s.start)]
      : s.notBefore && s.notBefore > now ? ["開始", `${clockAt(s.notBefore)} 才做`]
      : slot && activeNow(t) ? ["開始", `預計 ${clockAt(slot.start)}`] : null;
    const rows = [["做什麼", s.text], time, s.note ? ["交代", s.note] : null, s.out && s.state === "done" ? ["做出來的", s.out] : null, s.state === "stuck" ? ["卡在哪", s.why || "這一站需要你看一下"] : null,
      s.fix ? ["怎麼解決", fixText(s)] : null, ...(s.fixed || []).map((f) => ["解決過", `${f.why}：${f.done}（「${whoText(f.who)}」${f.who === s.module ? "自己改好" : "來幫忙"}）`]), asked(s)].filter(Boolean);
    const brief = briefOf(t, s.id), at = s.state === "done" ? brief?.put : brief?.project, place = at ? html`<div class="list"><button class="list-row" type="button" @click=${() => { sheet.close(); nav.push("project", { id: at.id }); }}>${icon(at.icon || "folder")}<span class="col grow"><b class="t-name">「${at.name}」專案</b><span class="t-caption t-2">${briefText(t, s.id)}</span></span>${icon("chev-r", "ic-sm chev")}</button></div>` : null;
    const sheet = openSheet({
      title: `第 ${t.steps.indexOf(s) + 1} 站`,
      body: html`<div class="tk-who ${STEP_PG[s.state]}">${FaceOf(s.module, { state: s.state, size: "" })}<div class="col g1 grow"><b class="t-heading">${whoText(s.module)}</b>${AiTag(getAi(bot?.ai))}</div>${StateTag(STEP_CLS[s.soon ? "todo" : s.state] || "", s.fix ? "正在解決" : s.soon ? "等人來幫" : STEP[s.state] || STEP.todo)}</div>
        <table class="spec"><tbody>${rows.map(([k, x]) => html`<tr><th scope="row">${k}</th><td>${x}</td></tr>`)}</tbody></table>
        ${place}`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => { sheet.close(); bot ? BotSheet(bot.id) : nav.push("module", { id: s.module }); }}>看這個 bot</button>
        ${s.state !== "done" && !OVER.includes(t.state) ? html`<button class="btn btn-ghost" type="button" @click=${() => { sheet.close(); openReassign(s.id); }}>改派</button>` : null}`,
    });
  }

  function Why(t) {
    const skills = (t.applied || []).map(getSkill).filter(Boolean);
    return html`<details class="acc" open>
        <summary>${chiefName()}為什麼這樣排</summary>
        <ol class="tk-why">${(reasonsOf(t).length ? reasonsOf(t) : ["照你說的順序，一站一站做。"]).map((w, i) => html`<li><span class="no" aria-hidden="true">${i + 1}</span><span>${w}</span></li>`)}</ol>
      </details>
      <details class="acc">
        <summary>照這些技能做${skills.length ? `（${skills.length}）` : ""}</summary>
        ${skills.length
          ? html`<div class="chips">${skills.map((k) => html`<button class="chip" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>${k.name}</button>`)}</div>`
          : html`<p>這件事沒有套用技能。交代時說一句「以後都…」，${chiefName()}就會記住，下次自動照做。</p>`}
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
    const over = missing || OVER.includes(t.state);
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
      <button class="tk-tool" type="button" ref=${(x) => { pauseBtn = x; }} @click=${togglePause}></button>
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
