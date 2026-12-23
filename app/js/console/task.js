// 調度台 — 一件事的細節：你說了什麼 → 調度員怎麼判斷 → 派了哪些 bot、走到哪 → 每一站誰做、做了什麼、做出什麼。
// 開著的時候會跟著示範時間更新：每一塊只在自己的資料變了才換，剛往前走的那一站會彈一下。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, glint } from "../core/motion.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, clockNow, getTask, getSkill, plan, moduleLoad, pause, resume, cancel, bump as setLevel, reassign } from "../data/console.js";
import { MODULES, getModule, LANES, QUADRANTS } from "../data/dispatch.js";
import { chiefName, botOf, getAi } from "../data/crew.js";
import { ChiefFace } from "./botface.js";
import { TeamStrip, TeamLine, FaceOf, AiTag, whoText } from "./team.js";
import { BotSheet } from "./botsheets.js";
import { viewOf, LevelBadge, StateChip, when, warningsOf, follow, LEVEL } from "./view.js";
import { AskBody, AskActs, tryAgain, sure, paint, patchLive, largeTitle, needShop, clockAt, dayWord, howLong } from "./inbox.js";

/** 時間軸上每一站的樣子與說法 */
const STEP = {
  done: { cls: "is-done", badge: "badge-now", label: "完成" },
  run: { cls: "is-now", badge: "badge-action", label: "進行中" },
  wait: { cls: "is-need", badge: "badge-need", label: "等你同意" },
  stuck: { cls: "is-stuck", badge: "badge-hot", label: "卡住了" },
  todo: { cls: "", badge: "badge-mute", label: "還沒輪到" },
};
/** 四個象限各配一個小圖示（不只靠顏色分） */
const QUAD_ICON = { P1: "bolt", P2: "calendar", P3: "layers", P4: "hourglass" };
const OVER = ["done", "cancelled"];      // 已經結束的事：不能再暫停、改派、取消
/** 標題是不是就是你原本那句話（只差句尾標點）。是的話就不用再貼一次原話 */
const sameWords = (t) => { const raw = String(t.raw || "").replace(/[。.!！\s]+$/g, ""); return !raw || raw === t.title; };

/** 整件事做到幾成（做完的站＋正在做的那一站做到哪） */
function progressOf(t, now) {
  if (!t.steps.length) return 0;
  let n = 0;
  for (const s of t.steps) {
    if (s.state === "done") n += 1;
    else if (s.state === "run" && s.end > s.start) n += Math.min(1, Math.max(0, (now - s.start) / (s.end - s.start)));
  }
  return Math.round((n / t.steps.length) * 100);
}

export default function TaskScreen({ params }) {
  const id = params.id;
  let head, said, judge, route, steps, why, gone, content, bar, pauseBtn;
  let last = null;        // 上一次每一站的狀態，用來找出「剛剛往前走的那一站」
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
          }}>${icon(QUAD_ICON[q.level])}<span class="t-name t-strong">${q.name}</span><span class="t-caption t-2">${q.hint}</span></button>`).map((b, i) => { b.classList.toggle("is-on", t.priority?.level === `P${i + 1}`); return b; })}
        </div>
        <p class="t-caption t-2">越急、越重要的排越前面；改了之後，${chiefName()}會把所有事情重新排一次。</p>`,
    });
  }

  /** 改派：選一站，換別的 bot 來做 */
  function openReassign(stepId) {
    const t0 = getTask(id);
    const open = (t0?.steps || []).filter((x) => x.state !== "done");
    if (!open.length) return;
    let cur = open.some((x) => x.id === stepId) ? stepId : open[0].id;
    const chips = html`<div></div>`;
    const list = html`<div class="col g5"></div>`;
    const s = openSheet({ title: "換誰來做", body: html`${chips}${list}` });
    const draw = () => {
      const t = getTask(id);
      const step = t?.steps.find((x) => x.id === cur);
      if (!step) { s.close(); return; }
      const load = moduleLoad();
      const on = desk.get().modulesOn;
      mount(chips, open.length > 1 ? html`<p class="t-caption t-2">要改派哪一站？</p>
        <div class="chips" role="group" aria-label="要改派哪一站">
          ${open.map((x) => html`<button class="chip ${x.id === cur ? "is-on" : ""}" type="button" aria-pressed=${String(x.id === cur)} @click=${() => { cur = x.id; draw(); }}>第 ${t.steps.indexOf(x) + 1} 站・${getModule(x.module)?.name}</button>`)}
        </div>` : html`<p class="t-body">現在是「${whoText(step.module)}」。換給誰做？</p>`);
      mount(list, Object.entries(LANES).map(([lane, name]) => html`<div class="col g2">
        <h3 class="t-caption t-2 t-strong">${name}</h3>
        <div class="list card-flat">${MODULES.filter((m) => m.lane === lane).map((m) => {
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
              <span class="t-name">${whoText(m.id)}${m.gate ? html`<span class="tk-asks">${icon("lock", "ic-xs")}${m.gate.hard ? "一定先問你" : "預設先問你"}</span>` : null}</span>
              <span class="t-caption t-2 clamp-1">${m.desc}</span>
            </span>
            <span class="t-micro nowrap ${here ? "t-action" : off ? "t-warn" : "t-2"}">${here ? "現在這一站" : off ? "已關閉" : busy}</span>
          </button>`;
        })}</div>
      </div>`));
    };
    draw();
  }

  async function askCancel() {
    const ok = await sure({ title: "取消這件事？", text: "還沒做的站都不會做了；已經做完的不會收回。", yes: "取消這件事" });
    if (!ok) return;
    cancel(id);
    toast("已取消", { icon: "x" });
    nav.pop();
  }

  /* ---------------------------------------------------------------- 每一塊怎麼畫 */

  function Head(t, v) {
    return html`<div class="row g3 wrap">
        ${v.recur ? html`<span class="badge badge-mute">${icon("clock")}${v.recur}</span>` : null}
        ${LevelBadge(v.level)}
        ${v.state === "cancelled" ? html`<span class="row g2 t-caption t-strong nowrap"><i class="dot dot-wait"></i>已取消</span>` : StateChip(v.state)}
      </div>
      <h1 class="t-h1">${t.title}</h1>
      ${sameWords(t) ? html`<p class="t-caption t-2">${From(t)}</p>` : null}`;
  }

  /** 這件事是怎麼來的：你什麼時候說的，或是哪個固定排程 */
  function From(t) {
    return t.kind === "scheduled" ? `固定排程・${t.recur?.text || "時間到自動開始"}` : html`你說的・<span data-rel=${t.at}>${when(t.at)}</span>交代`;
  }

  /** 你原本說的那句話（標題是縮短過的才需要） */
  function Said(t) {
    return html`<span class="t-caption t-2">${From(t)}</span><p class="bubble bubble-me">${t.raw}</p>`;
  }

  function Judge(t, v) {
    const lv = LEVEL[v.level] || LEVEL.P4;
    const late = warningsOf(id).find((w) => w.kind === "late");
    const end = v.state === "done" ? ["做完了", t.doneAt ? clockAt(t.doneAt) : "完成"]
      : v.state === "cancelled" ? ["已取消", "不會做了"]
      : v.state === "paused" ? ["預計做完", "暫停中"]
      : v.state === "stuck" ? ["預計做完", "先解決卡住的"]
      : ["預計做完", t.eta ? clockAt(t.eta) : "排程中"];
    return html`<span class="tk-chief">${ChiefFace({ size: "sm", state: OVER.includes(v.state) ? "idle" : v.state === "running" ? "work" : "idle" })}</span>
      <div class="bubble bubble-bot tk-judge-body">
        <span class="t-caption t-2">${chiefName()}的判斷</span>
        <p class="t-body"><b>${lv.label}</b>・${lv.hint}</p>
        <p class="t-caption t-2">${t.priority?.reason || ""}</p>
        <dl class="tk-facts">
          <div><dt class="t-caption t-2">期限</dt><dd class="t-body t-strong num">${t.due ? clockAt(t.due) : "沒有期限"}</dd></div>
          <div><dt class="t-caption t-2">${end[0]}</dt><dd class="t-body t-strong num ${late ? "t-warn" : ""}">${end[1]}</dd></div>
        </dl>
        ${v.state === "waiting" ? html`<p class="t-caption t-2">這是假設你馬上同意算出來的時間。</p>` : null}
        ${late ? html`<p class="notice notice-hot">${icon("alert")}<span>${late.text}。想趕上，可以把它調成更急，或把某一站改派給有空的 bot。</span></p>` : null}
      </div>`;
  }

  /** 路線上每一站下面那行小字：幾點做完、幾點會好、預計幾點輪到（不是今天就多一行寫哪一天） */
  function stopWhen(s, raw, slots, now) {
    if (s.state === "done") return raw.end ? hm(raw.end) : "完成";
    if (s.state === "run") return raw.end ? `約 ${hm(raw.end)}` : "進行中";
    if (s.state === "wait") return "等你同意";
    if (s.state === "stuck") return "卡住了";
    const slot = slots.find((x) => x.stepId === s.id);
    if (!slot) return "";
    const day = dayWord(slot.start, now);
    return day === "今天" ? hm(slot.start) : html`${day}<br>${hm(slot.start)}`;
  }

  function Route(t, v) {
    const slots = plan().slots.filter((x) => x.taskId === id);
    const over = OVER.includes(v.state);
    const now = clockNow();
    return html`<div class="row between g3">
        <h2 class="t-title">派了誰</h2>
        <span class="t-caption t-2">${v.state === "done" ? `${v.total} 站都走完了` : `做完 ${v.done} 站，共 ${v.total} 站`}</span>
      </div>
      ${TeamStrip(v, { size: v.total > 5 ? "xs" : "sm", note: (s) => stopWhen(s, t.steps.find((x) => x.id === s.id), slots, now) })}
      ${TeamLine(t)}
      <div class="progress ${v.state === "running" ? "is-live" : ""} ${v.state === "done" ? "is-ok" : ""}" style="--v:0" data-whole><i></i></div>
      ${over ? null : html`<p class="t-caption t-2" data-now=${id}>${v.nowText}</p>`}`;
  }

  function Steps(t) {
    const now = clockNow();
    const slots = plan().slots.filter((x) => x.taskId === id);
    const active = !OVER.includes(t.state) && t.state !== "paused";
    return t.steps.map((s) => {
      const mod = getModule(s.module);
      const st = STEP[s.state] || STEP.todo;
      const item = { task: t, step: s, kind: s.state === "stuck" ? "stuck" : "approve", module: mod };
      const slot = slots.find((x) => x.stepId === s.id);
      const time = s.state === "done" ? (s.start && s.end ? `${hm(s.start)}–${hm(s.end)}` : "")
        : s.state === "run" ? `約 ${hm(s.end)} 好`
        : s.state === "wait" && s.since ? html`等了 <span data-ago=${s.since}>${howLong(now - s.since)}</span>`
        : s.state === "stuck" && s.start ? html`卡了 <span data-ago=${s.start}>${howLong(now - s.start)}</span>`
        : s.notBefore && s.notBefore > now ? `${clockAt(s.notBefore)} 才做`
        : slot && active ? `預計 ${clockAt(slot.start)}` : "";
      return html`<li class=${st.cls}>
        <div class="row g3 tk-step-head">
          <button class="tk-mod" type="button" aria-label=${`${whoText(s.module)}，看這個 bot`} @click=${() => { const b = botOf(s.module); b ? BotSheet(b.id) : nav.push("module", { id: s.module }); }}>${FaceOf(s.module, { state: s.state, size: "xs" })}<span class="t-name">${whoText(s.module)}</span></button>
          ${AiTag(getAi(botOf(s.module)?.ai))}
          <span class="badge ${st.badge}">${st.label}</span>
          <span class="grow"></span>
          <span class="t-caption t-2 num nowrap">${time}</span>
        </div>
        <p class="t-caption">${s.text}</p>
        ${s.note ? html`<p class="t-caption tk-note">${icon("sparkle", "ic-xs")}<span>${s.note}</span></p>` : null}
        ${s.out && s.state === "done" ? html`<p class="t-caption tk-out">${icon("check", "ic-xs")}<span>${s.out}</span></p>` : null}
        ${s.gate && s.state === "todo" ? (s.approved
          ? html`<p class="t-caption tk-out">${icon("check", "ic-xs")}<span>你已經同意了，時間到就做</span></p>`
          : html`<p class="t-caption tk-gate">${icon("lock", "ic-xs")}<span>做之前會先問你：${s.gate.text}${s.gate.hard ? "（不能反悔）" : ""}</span></p>`) : null}
        ${(s.state === "wait" || s.state === "stuck") && t.state === "paused" ? html`<p class="t-caption tk-gate">${icon("pause", "ic-xs")}<span>這件事暫停中，按下面的「繼續」才能處理這一站。</span></p>` : null}
        ${s.state === "wait" && active ? html`<div class="tk-ask">${AskBody(item, { full: true })}<div class="ap-acts">${AskActs(item)}</div></div>` : null}
        ${s.state === "stuck" && active ? html`<div class="tk-ask">
          <p class="notice notice-hot">${icon("alert")}<span>${s.why || "這一站需要你看一下"}</span></p>
          <div class="ap-acts">
            <button class="btn btn-ghost" type="button" @click=${() => openReassign(s.id)}>${icon("swap")}改派</button>
            <button class="btn btn-soft" type="button" @click=${() => tryAgain(item)}>${icon("refresh")}再試一次</button>
          </div>
        </div>` : null}
      </li>`;
    });
  }

  function Why(t) {
    const skills = (t.applied || []).map(getSkill).filter(Boolean);
    return html`<details class="acc" open>
        <summary>${chiefName()}為什麼這樣排</summary>
        <ul class="tk-why">${(t.why?.length ? t.why : ["照你說的順序，一站一站做。"]).map((w) => html`<li>${w}</li>`)}</ul>
      </details>
      <div class="col g3">
        <h2 class="t-title">照這些技能做</h2>
        ${skills.length
          ? html`<div class="chips">${skills.map((k) => html`<button class="chip is-soft" type="button" @click=${() => nav.push("modules", { tab: "skills" })}>${icon("sparkle")}${k.name}</button>`)}</div>`
          : html`<p class="t-caption t-2">這件事沒有套用技能。交代時說一句「以後都…」，${chiefName()}就會記住，下次自動照做。</p>`}
      </div>`;
  }

  /* ---------------------------------------------------------------- 畫面 */

  function tick() {
    const t = getTask(id);
    if (!t) return;
    // 還沒放上畫面就先不動進度條：等放上去再從 0 長出來
    if (el.isConnected) el.querySelector("[data-whole]")?.style.setProperty("--v", String(progressOf(t, clockNow())));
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
    const now = clockNow();
    const navTitle = el.querySelector(".nav-title");      // 往下捲之後，上面那條列顯示這件事的名字
    navTitle.textContent = t.title;
    navTitle.removeAttribute("aria-hidden");

    paint(head, JSON.stringify([v.state, v.level, t.title, v.recur]), () => Head(t, v));
    said.hidden = sameWords(t);
    if (!said.hidden) paint(said, JSON.stringify([t.raw, t.kind, t.recur?.text]), () => Said(t));
    paint(judge, JSON.stringify([v.state, t.priority, t.due, t.eta, t.doneAt, warningsOf(id)]), () => Judge(t, v));
    if (paint(route, JSON.stringify([v.state, t.steps.map((s) => [s.module, s.state, s.end]), plan().slots.filter((x) => x.taskId === id).map((x) => x.start)]), () => Route(t, v)) && last) {
      for (const s of t.steps) if (last[s.id] && last[s.id] !== s.state) bump(route.querySelector(`[data-step="${s.id}"]`));
      if (v.state === "done" && lastState && lastState !== "done") { glint(route); toast("這件事做完了", { icon: "check" }); }
    }
    last = Object.fromEntries(t.steps.map((s) => [s.id, s.state]));
    lastState = v.state;
    paint(steps, JSON.stringify([t.state, t.steps, plan().slots.filter((x) => x.taskId === id).map((x) => clockAt(x.start, now)), desk.get().skills.length]), () => Steps(t));
    paint(why, JSON.stringify([t.why, t.applied, (t.applied || []).map((k) => getSkill(k)?.name)]), () => Why(t));

    const paused = t.state === "paused";
    mount(pauseBtn, html`${icon(paused ? "play" : "pause")}<span>${paused ? "繼續" : "暫停"}</span>`);
    tick();
  }

  const el = largeTitle(Screen({
    title: "任務細節",
    back: true,
    className: "tk",
    cta: html`
      <button class="tk-tool" type="button" ref=${(x) => { pauseBtn = x; }} @click=${togglePause}></button>
      <button class="tk-tool" type="button" @click=${openLevel}>${icon("flag")}<span>輕重緩急</span></button>
      <button class="tk-tool" type="button" @click=${() => openReassign()}>${icon("swap")}<span>改派</span></button>
      <button class="tk-tool" type="button" @click=${askCancel}>${icon("x")}<span>取消</span></button>`,
    body: html`
      <div ref=${(x) => { content = x; }}>
        <header class="section cx-hero fx-rise" ref=${(x) => { head = x; }}></header>
        <div class="section tk-chat">
          <div class="tk-said fx-rise" style="--i:1" ref=${(x) => { said = x; }}></div>
          <div class="tk-judge fx-rise" style="--i:2" ref=${(x) => { judge = x; }}></div>
        </div>
        <div class="section fx-rise" style="--i:3"><div class="card-glass glass tk-route-card" ref=${(x) => { route = x; }}></div></div>
        <div class="section fx-rise" style="--i:4">
          <h2 class="t-heading">每一站</h2>
          <ol class="timeline card card-pad tk-steps" ref=${(x) => { steps = x; }}></ol>
        </div>
        <div class="section fx-rise" style="--i:5" ref=${(x) => { why = x; }}></div>
      </div>
      <div class="section" hidden ref=${(x) => { gone = x; }}>
        <div class="empty">${icon("search")}<p class="t-title">找不到這件事</p><p class="t-caption">它可能已經取消，或是示範資料重設過了。</p>
          <button class="btn btn-soft" type="button" @click=${() => nav.pop()}>回上一頁</button></div>
      </div>`,
  }));
  bar = el.querySelector(".cta-bar");
  bar.classList.add("tk-bar");

  needShop(() => { if (el.isConnected) { steps.__sig = ""; draw(); } });
  draw();
  // 進度條從 0 長出來
  el.onShow = () => requestAnimationFrame(() => requestAnimationFrame(tick));
  return follow(el, { onClock: tick }, draw);
}
