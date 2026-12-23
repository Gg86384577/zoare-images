// 調度台 — 功能與技能（從 bot 那一頁進來）：19 個功能的開關與忙不忙（自由調度）＋你存過的技能（開關、編輯、刪除）
// 檔案後半段是「交代」「排程」也會用到的小零件：分段切換、技能的效果徽章、技能編輯面板、挑誰來做的面板、時間的說法。
// 說法：「功能」是做什麼事（可以開關），「bot」是誰在做；程式裡的 module 就是功能。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { bump, shake, countUp, flip } from "../core/motion.js";
import { desk, clockNow, getSkill, inbox, moduleLoad, toggleModule, toggleSkill, editSkill, removeSkill, restoreSkill } from "../data/console.js";
import { MODULES, DAY, effectName } from "../data/dispatch.js";
import { chiefName, botOf } from "../data/crew.js";
import { follow, EFFECTS, LANES, getModule } from "./view.js";
import { FaceOf } from "./team.js";

// 記住上次看的是哪一邊（換分頁回來還在）
let tab = 0;                // 0 功能｜1 技能
let usedParams = null;      // 別的畫面帶過來的指示（直接看技能），只照做一次；從下一層回來時還停在剛才那一邊
let justDeleted = null;     // 剛刪掉的技能，讓你可以馬上復原

/** 教你怎麼存技能的兩句範例（點了會帶到「交代」） */
const SKILL_EXAMPLES = ["以後新品都先給我看過再發", "以後客人問價格，都先給我看過再回"];

export default function ModulesScreen({ params }) {
  if (params !== usedParams) { usedParams = params; tab = params?.tab === "skills" ? 1 : 0; }
  let host;
  const show = (animated) => {
    host.classList.toggle("no-fx", !animated);
    mount(host, tab === 0 ? ModulesView(() => el.scrollEl) : SkillsView());
    if (host.isConnected) kick(host);
  };
  const el = Screen({
    title: "功能與技能",
    back: true,
    body: html`
      <div class="section sticky-bar cc-segbar">${Seg(["功能", "技能"], tab, (i) => { tab = i; el.scrollEl.scrollTop = 0; show(true); }, "看功能還是技能")}</div>
      <div class="cc-view" ref=${(x) => { host = x; }}></div>`,
  });
  show(true);
  stickyShade(el);
  el.onShow = () => kick(host);
  // 資料變了：只改有變的那幾塊（開關的動畫才不會被打斷）
  return follow(el, { onClock: () => tickBars(host) }, () => (tab === 0 ? syncModules(host) : syncSkills(host)));
}

/* ------------------------------------------------------------------ 功能 */

/** 每個功能現在的樣子：關閉／忙／等你／待命，排了幾站；再照「哪一類」加總 */
function stats() {
  const on = desk.get().modulesOn;
  const load = moduleLoad();
  const need = {};
  for (const it of inbox()) need[it.step.module] = it.kind === "stuck" ? "stuck" : need[it.step.module] || "approve";
  const mods = MODULES.map((m) => {
    const l = load[m.id] || { running: null, queue: 0 };
    const off = on[m.id] === false;
    const st = off ? "off" : l.running ? "busy" : need[m.id] === "stuck" ? "stuck" : need[m.id] ? "need" : "idle";
    return { ...m, off, st, running: l.running, queue: l.queue, load: (l.running ? 1 : 0) + l.queue };
  });
  const lanes = Object.entries(LANES).map(([id, name]) => {
    const list = mods.filter((m) => m.lane === id);
    return { id, name, mods: list, load: list.reduce((n, m) => n + m.load, 0), busy: list.some((m) => m.st === "busy") };
  });
  const top = Math.max(...lanes.map((l) => l.load));
  return { mods, lanes, top, busy: mods.filter((m) => m.st === "busy").length, on: mods.filter((m) => !m.off).length };
}

// face＝負責的 bot 的表情
const ST = {
  off: { dot: "dot-wait", text: "關著", face: "off" },
  busy: { dot: "dot-run is-live", text: "正在做", face: "run" },
  need: { dot: "dot-need", text: "等你同意", face: "wait" },
  stuck: { dot: "dot-warn", text: "卡住了", face: "stuck" },
  idle: { dot: "dot-ok", text: "待命", face: "idle" },
};

/** 功能卡上的那一行狀態：圓點＋白話＋後面排幾站 */
function statusLine(m) {
  const st = ST[m.st];
  const doing = m.st === "busy" && m.running ? m.running.task.title : st.text;
  return html`<span class="cc-mod-st" data-line>
    <i class="dot ${st.dot}"></i><span class="t-caption clamp-1 grow">${doing}</span>
    ${m.queue && !m.off ? html`<span class="badge ${m.queue >= 3 ? "badge-need" : "badge-mute"} num">排 ${m.queue} 站</span>` : null}
  </span>`;
}

/** 正在做的那一站做到哪：0～100 */
const stepPct = (step, now = clockNow()) => Math.round(Math.min(1, Math.max(0, (now - step.start) / Math.max(1, step.end - step.start))) * 100);

/** 正在做的功能卡最下面那條會動的進度條。first＝剛放上畫面（從 0 長出來） */
function liveBar(m, first) {
  const step = m.running.step;
  const v = stepPct(step);
  return html`<span class="progress is-live cc-mod-bar" aria-hidden="true" style=${`--v:${first ? 0 : v}`} data-v=${v} data-start=${step.start} data-end=${step.end}><i></i></span>`;
}

/** 時間在走：進度條跟著長 */
function tickBars(host) {
  for (const bar of host.querySelectorAll(".cc-mod-bar")) bar.style.setProperty("--v", String(stepPct({ start: Number(bar.dataset.start), end: Number(bar.dataset.end) })));
}

const tileCls = (m) => `cc-mod card is-${m.st}`;
/** 誰負責（bot 的名字跟功能一樣就不用再寫一次） */
const byWho = (m) => { const b = botOf(m.id); return b && b.name !== m.name ? b.name : ""; };
function Tile(m) {
  const who = byWho(m);
  return html`<div class=${tileCls(m)} data-mod=${m.id} data-st=${m.st}>
    <button class="cc-mod-main" type="button" @click=${() => nav.push("module", { id: m.id })}>
      <span class="cc-mod-top">${FaceOf(m.id, { state: ST[m.st].face })}</span>
      <span class="t-name t-strong">${m.name}</span>
      ${who ? html`<span class="t-caption t-2 clamp-1">${who} 負責</span>` : null}
      ${statusLine(m)}
      ${m.st === "busy" ? liveBar(m, true) : null}
    </button>
    <label class="switch cc-mod-switch"><input type="checkbox" checked=${!m.off} aria-label=${`${m.name}開著`} @change=${() => flipModule(m.id)}><i></i></label>
  </div>`;
}

/** 開／關一個功能，順便說清楚會怎樣 */
function flipModule(id) {
  const m = getModule(id);
  const wasOn = desk.get().modulesOn[id] !== false;
  const l = moduleLoad()[id], n = (l?.queue || 0) + (l?.running ? 1 : 0);      // 正在做的那一站也會先放下
  toggleModule(id);
  if (wasOn) toast(n ? `「${m.name}」關掉了，手上的 ${n} 站先停住` : `「${m.name}」關掉了，之後先不做`, { icon: "pause" });
  else toast(`「${m.name}」打開了${n ? `，接著做手上的 ${n} 站` : ""}`, { icon: "play" });
}

/** 這一類是不是最忙的（手上有 3 站以上，而且是最多的） */
const isTop = (l, top) => l.load >= 3 && l.load === top;
const laneBarCls = (l, top) => `progress ${l.busy ? "is-live" : ""} ${isTop(l, top) ? "is-need" : ""}`;
const lanePct = (l, top) => Math.round((l.load / Math.max(4, top)) * 100);
const laneTail = (l, top) => html`<span class="cc-lane-n t-caption" data-tail><b class="num">${l.load}</b> 站${isTop(l, top) ? html`<span class="badge badge-need">最忙</span>` : null}</span>`;

/** 哪一類最忙：一條一條的量表（正在做＋排隊的站數） */
function laneRow(l, top, onPick) {
  return html`<button class="cc-lane-row" type="button" data-lane=${l.id} @click=${() => onPick(l.id)}>
    <span class="t-caption t-strong cc-lane-name">${l.name}</span>
    <span class=${laneBarCls(l, top)} style="--v:0" data-v=${lanePct(l, top)}><i></i></span>
    ${laneTail(l, top)}
  </button>`;
}

/** 每一類標題旁邊的小字：幾個功能、手上幾站 */
const laneNote = (l) => `${l.mods.length} 個功能・${l.load ? `手上 ${l.load} 站` : "現在沒事"}`;

function ModulesView(scroller) {
  const s = stats();
  const jump = (lane) => {
    const sc = scroller();
    const to = sc.querySelector(`[data-lane-sec="${lane}"]`);
    if (to) sc.scrollTo({ top: to.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 120, behavior: "smooth" });
  };
  return html`
    <header class="section cc-hero fx-stagger">
      <p class="t-over">自由調度</p>
      <h2 class="t-display"><span class="num t-grad" data-count=${s.on} data-on>0</span> 個功能開著</h2>
      <p class="t-body t-2" data-busy>${busyLine(s)}</p>
    </header>
    <div class="section fx-rise" style="--i:2">
      <div class="card-glass glass cc-lanes ${s.lanes.some((l) => isTop(l, s.top)) ? "has-top" : ""}" data-lanes>${s.lanes.map((l) => laneRow(l, s.top, jump))}</div>
      <p class="notice">${icon("info")}<span>關掉就先不做：排到的那一站會停住，等你打開，或在那件事裡換別的 bot 做。</span></p>
    </div>
    ${s.lanes.map((l, i) => html`<section class="section fx-rise" style=${`--i:${i + 3}`} data-lane-sec=${l.id}>
      <div class="section-head"><h3 class="t-title">${l.name}</h3><span class="t-caption t-2" data-lane-note=${l.id}>${laneNote(l)}</span></div>
      <div class="cc-mods">${l.mods.map(Tile)}</div>
    </section>`)}`;
}

const busyLine = (s) => `一共 ${s.mods.length} 個，隨時可以開關。${s.busy ? `現在 ${s.busy} 個正在做。` : "現在都有空。"}`;

/** 資料變了：改每張功能卡的狀態、量表、上面的數字 */
function syncModules(host) {
  const s = stats();
  for (const m of s.mods) {
    const tile = host.querySelector(`[data-mod="${m.id}"]`);
    if (!tile) continue;
    const main = tile.querySelector(".cc-mod-main");
    tile.className = tileCls(m);
    if (tile.dataset.st !== m.st) { tile.dataset.st = m.st; mount(tile.querySelector(".cc-mod-top"), FaceOf(m.id, { state: ST[m.st].face })); }
    tile.querySelector("[data-line]").replaceWith(statusLine(m));
    tile.querySelector(".cc-mod-bar")?.remove();
    if (m.st === "busy") main.append(liveBar(m, false));
    const sw = tile.querySelector("input");
    if (sw.checked === m.off) sw.checked = !m.off;
  }
  const lanes = host.querySelector("[data-lanes]");
  if (!lanes) return;
  lanes.classList.toggle("has-top", s.lanes.some((l) => isTop(l, s.top)));
  for (const l of s.lanes) {
    const row = lanes.querySelector(`[data-lane="${l.id}"]`);
    const bar = row.querySelector(".progress");
    bar.className = laneBarCls(l, s.top);
    bar.style.setProperty("--v", String(lanePct(l, s.top)));
    row.querySelector("[data-tail]").replaceWith(laneTail(l, s.top));
    host.querySelector(`[data-lane-note="${l.id}"]`).textContent = laneNote(l);
  }
  const on = host.querySelector("[data-on]");
  if (on && on.textContent !== String(s.on)) { on.textContent = String(s.on); bump(on); }
  const busy = host.querySelector("[data-busy]");
  if (busy) busy.textContent = busyLine(s);
}

/* ------------------------------------------------------------------ 技能 */

const skillSig = (k) => JSON.stringify([k.name, k.when, k.then, k.effect, k.scope, k.uses]);

function SkillCard(k) {
  const ui = EFFECT_UI[k.effect] || EFFECT_UI.note;
  return html`<article class="cc-sk card ${k.on === false ? "is-off" : ""}">
    <button class="cc-sk-main" type="button" @click=${() => openSkillEditor(k.id)}>
      <span class="cc-ex-ico is-${ui.tone}">${icon(ui.icon, "ic-sm")}</span>
      <span class="col grow g2">
        <span class="t-name t-strong clamp-2 cc-sk-name">${k.name}</span>
        <span class="t-caption t-2 clamp-2">${k.when}${icon("arrow-r", "ic-xs cc-arrow")}${k.then}</span>
        <span class="row g3 wrap">${EffectBadge(k.effect, effectName(k))}${ScopeMonos(k.scope, 3, k.effect)}<span class="t-caption t-2">用過 <b class="num">${k.uses || 0}</b> 次</span></span>
      </span>
    </button>
    <label class="switch cc-sk-switch"><input type="checkbox" checked=${k.on !== false} aria-label=${`照「${k.name}」做`} @change=${(e) => {
      toggleSkill(k.id);
      toast(e.currentTarget.checked ? "打開了，之後照這條做" : "先關掉，之後不照這條做", { icon: e.currentTarget.checked ? "check" : "pause" });
    }}><i></i></label>
  </article>`;
}

/** 剛刪掉的技能：給一條可以按「復原」的提示（15 秒內） */
function undoBar() {
  if (!justDeleted || Date.now() - justDeleted.at > 15000) { justDeleted = null; return null; }
  const k = justDeleted.skill;
  return html`<div class="notice cc-undo fx-drop"><span class="grow">剛刪掉「${k.name}」</span>
    <button class="btn btn-plain" type="button" @click=${() => { justDeleted = null; restoreSkill(k); toast("復原了", { icon: "undo" }); }}>${icon("undo")}復原</button></div>`;
}

function SkillsView() {
  const skills = desk.get().skills;
  const uses = skills.reduce((n, k) => n + (k.uses || 0), 0);
  const say = (text) => nav.tab("give", { prefill: text });
  return html`
    <header class="section cc-hero fx-stagger">
      <p class="t-over">技能</p>
      <h2 class="t-display">你說過的 <span class="num t-grad" data-count=${skills.length} data-total>0</span> 條規矩</h2>
      <p class="t-body t-2">${chiefName()}每次分配都會照做，一共用過 <b class="num t-strong" data-count=${uses}>0</b> 次。</p>
    </header>
    <div class="section fx-rise" style="--i:2">
      <div class="card-glass glass grad-border cc-hint">
        <div class="row g4 top">
          <span class="cc-orb">${icon("sparkle", "ic-sm")}</span>
          <p class="t-name grow">到「交代」說「以後…都…」，就會自動存在這裡。</p>
        </div>
        ${SKILL_EXAMPLES.map((t) => html`<button class="cc-say-row" type="button" @click=${() => say(t)}><span class="grow">「${t}」</span><span class="cc-say-go">去說${icon("arrow-r", "ic-xs")}</span></button>`)}
      </div>
    </div>
    <div class="section">
      <div data-undo>${undoBar()}</div>
      ${skills.length
        ? html`<div class="cc-skills fx-stagger" data-skills>${skills.map((k) => { const n = SkillCard(k); n.dataset.key = k.id; n.dataset.sig = skillSig(k); return n; })}</div>`
        : html`<div class="cc-skills" data-skills></div>`}
      <div class="empty" data-none hidden=${skills.length > 0}>${icon("book")}<p class="t-title">還沒有技能</p><p class="t-caption">到「交代」說一句「以後…都…」，${chiefName()}就會記住。</p>
        <button class="btn btn-soft" type="button" @click=${() => say(SKILL_EXAMPLES[0])}>去說一句試試</button></div>
    </div>`;
}

function syncSkills(host) {
  const list = host.querySelector("[data-skills]");
  if (!list) return;
  const skills = desk.get().skills;
  host.classList.add("no-fx");
  keyed(list, skills, { key: (k) => k.id, sig: skillSig, render: SkillCard });
  for (const k of skills) {
    const card = list.querySelector(`[data-key="${k.id}"]`);
    card.classList.toggle("is-off", k.on === false);
    const sw = card.querySelector("input");
    if (sw.checked !== (k.on !== false)) sw.checked = k.on !== false;
  }
  host.querySelector("[data-none]").hidden = skills.length > 0;
  mount(host.querySelector("[data-undo]"), undoBar());
  const total = host.querySelector("[data-total]");
  if (total && total.textContent !== String(skills.length)) { total.textContent = String(skills.length); bump(total); }
}

/* ================================================================== 共用零件 */

/** 分段切換：Seg(["功能", "技能"], 0, (i) => …)。左右方向鍵也能換 */
export function Seg(labels, index, onChange, label = "切換") {
  const n = labels.length;
  const el = html`<div class="seg glass" role="tablist" aria-label=${label} style=${`--n:${n}`}>
    <i class="seg-thumb" style=${`--n:${n};--i:${index}`}></i>
    ${labels.map((t, i) => html`<button type="button" role="tab" class=${i === index ? "is-on" : ""} aria-selected=${String(i === index)} tabindex=${i === index ? "0" : "-1"} @click=${() => pick(i)}>${t}</button>`)}
  </div>`;
  const tabs = [...el.querySelectorAll("button")];
  function pick(i, focus) {
    if (i === index || i < 0 || i >= n) return;
    index = i;
    el.querySelector(".seg-thumb").style.setProperty("--i", String(i));
    tabs.forEach((b, j) => { b.classList.toggle("is-on", j === i); b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    if (focus) tabs[i].focus();
    onChange(i);
  }
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") pick(index + 1, true);
    else if (e.key === "ArrowLeft") pick(index - 1, true);
  });
  return el;
}

/** 往下捲之後，吸在上面的切換列後面加一層霧面（才不會跟內容疊在一起） */
export function stickyShade(el) {
  const bar = el.querySelector(".cc-segbar");
  el.scrollEl.addEventListener("scroll", () => bar.classList.toggle("is-stuck", el.scrollEl.scrollTop > 4), { passive: true });
}

/** 畫面放上去之後：重要的數字跳一下、進度條從 0 長出來 */
export function kick(root) {
  for (const n of root.querySelectorAll("[data-count]")) {
    if (n.dataset.counted) continue;
    n.dataset.counted = "1";
    countUp(n, Number(n.dataset.count));
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const p of root.querySelectorAll("[data-v]")) p.style.setProperty("--v", p.dataset.v);
  }));
}

/** 清單對齊：同一個 key 的節點留著（位置變了會滑過去），內容變了才重畫，沒了的拿掉 */
export function keyed(host, items, { key, sig, render, animate = true }) {
  const old = new Map([...host.children].map((n) => [n.dataset.key, n]));
  const run = () => {
    const next = items.map((it) => {
      const k = String(key(it)), s = sig(it);
      let node = old.get(k);
      if (!node || node.dataset.sig !== s) { node = render(it); node.dataset.key = k; node.dataset.sig = s; }
      else settled(node);
      return node;
    });
    place(host, next);
  };
  if (animate) flip([...old.values()], run); else run();
}

/** 已經在畫面上的：脫掉進場動畫。不脫的話，等一下只要搬動它，瀏覽器就會從透明重播一次，看起來像閃一下 */
export const settled = (node) => { node.classList.remove("fx-rise", "fx-pop"); return node; };
/** 照順序放好。先拿掉不要的，後面的就不用跟著搬 */
export function place(host, nodes) {
  const keep = new Set(nodes);
  for (const n of [...host.children]) if (!keep.has(n)) n.remove();
  nodes.forEach((n, i) => { if (host.children[i] !== n) host.insertBefore(n, host.children[i] || null); });
}

/** 時間的說法：「今天 15:40」「明天 09:05」「12/24 09:00」（哪一天是照調度台的示範時間算） */
export function dayTime(t, now = clockNow()) {
  const day0 = (x) => new Date(x).setHours(0, 0, 0, 0);
  const dd = Math.round((day0(t) - day0(now)) / DAY);
  const day = dd === 0 ? "今天" : dd === 1 ? "明天" : dd === 2 ? "後天" : dd === -1 ? "昨天" : md(t);
  return `${day} ${hm(t)}`;
}

/** 技能會改變什麼：圖示與顏色（說法用資料層的 EFFECTS） */
export const EFFECT_UI = {
  ask: { icon: "eye", badge: "badge-need", tone: "need" },
  auto: { icon: "bolt", badge: "badge-now", tone: "ok" },
  time: { icon: "clock", badge: "badge-pre", tone: "pre" },
  mute: { icon: "bell", badge: "badge-mute", tone: "mute" },
  prefer: { icon: "wand", badge: "badge-action", tone: "action" },
  note: { icon: "book", badge: "badge-mute", tone: "mute" },
};
export function EffectBadge(effect, name) {
  const ui = EFFECT_UI[effect] || EFFECT_UI.note;
  return html`<span class="badge ${ui.badge}">${icon(ui.icon)}${name || (EFFECTS[effect] || EFFECTS.note).name}</span>`;
}

/** 這條技能管到哪些功能（或這件事要用到哪些功能）：一排負責的 bot 的臉＋功能的名字；沒指定就是全部 */
export function ScopeMonos(scope, max = 5, effect = "") {
  const ids = (scope || []).filter((id) => getModule(id));
  // 沒點名功能的「先問我」只會停在對外發出去的那一站（發文、群發、寄件、報價），不是每個功能都問
  if (!ids.length) return html`<span class="tag">${effect === "ask" ? "對外發出去的站" : "全部功能"}</span>`;
  return html`<span class="cc-scope"><span class="cx-faces" aria-hidden="true">${ids.slice(0, max).map((id) => FaceOf(id, { state: "idle", size: "xs" }))}${ids.length > max ? html`<span class="tag num">+${ids.length - max}</span>` : null}</span>
    <span class="t-caption t-2">${ids.map((id) => getModule(id).name).join("、")}</span></span>`;
}

/** 挑誰來做的面板：一格一個功能，坐著負責的 bot。taken＝已經在用的（不能再選）；關著的也不能選 */
export function pickModule({ title = "交給誰做", taken = [], onPick }) {
  const on = desk.get().modulesOn;
  const s = openSheet({
    title,
    body: html`${Object.entries(LANES).map(([lane, name]) => html`<div class="col g3">
      <p class="field-label">${name}</p>
      <div class="cc-pick">${MODULES.filter((m) => m.lane === lane).map((m) => {
        const off = on[m.id] === false;
        return html`<button class="cc-pick-btn" type="button" disabled=${off || taken.includes(m.id)} @click=${() => { s.close(); onPick(m.id); }}>
          ${FaceOf(m.id, { state: off ? "off" : "idle" })}<span class="t-caption t-strong">${m.name}</span><span class="t-micro t-2">${off ? "關著" : taken.includes(m.id) ? "已經在用" : byWho(m) || m.does}</span>
        </button>`;
      })}</div>
    </div>`)}`,
  });
  return s;
}

/** 技能的編輯面板：改名字、什麼時候、怎麼做、會改變什麼、管到哪些功能；也可以刪掉 */
export function openSkillEditor(id) {
  const k = getSkill(id);
  if (!k) return null;
  const draft = { name: k.name, when: k.when, then: k.then, effect: k.effect, scope: new Set(k.scope || []) };
  let nameEl, whenEl, thenEl, effectsEl, scopeEl, thenField;

  const drawEffects = () => mount(effectsEl, Object.entries(EFFECTS).map(([key, e]) => html`<button class="choice ${draft.effect === key ? "is-on" : ""}" type="button" aria-pressed=${String(draft.effect === key)} @click=${() => { draft.effect = key; drawEffects(); }}>
    <span class="t-name t-strong">${e.name}</span><span class="t-micro t-2">${e.hint}</span></button>`));
  const drawScope = () => mount(scopeEl, html`
    <button class="chip ${draft.scope.size ? "" : "is-on"}" type="button" aria-pressed=${String(!draft.scope.size)} @click=${() => { draft.scope.clear(); drawScope(); }}>全部功能</button>
    ${MODULES.map((m) => html`<button class="chip ${draft.scope.has(m.id) ? "is-on" : ""}" type="button" aria-pressed=${String(draft.scope.has(m.id))} @click=${() => { draft.scope.has(m.id) ? draft.scope.delete(m.id) : draft.scope.add(m.id); drawScope(); }}>${m.name}</button>`)}`);

  async function del() {
    const ok = await confirmSheet({ title: "刪除這條技能？", text: `刪掉「${k.name}」之後，${chiefName()}就不會再照這條做。`, yes: "刪除", no: "先留著" });
    if (!ok) return;
    justDeleted = { skill: getSkill(id) || k, at: Date.now() };
    removeSkill(id);
    s.close();
    toast("刪掉了", { icon: "trash" });
  }
  function save() {
    const then = thenEl.value.trim();
    if (!then) { thenField.classList.add("is-error"); shake(thenEl); thenEl.focus(); return; }
    editSkill(id, { name: nameEl.value.trim() || then, when: whenEl.value, then, effect: draft.effect, scope: MODULES.map((m) => m.id).filter((x) => draft.scope.has(x)) });
    s.close();
    toast("技能改好了", { icon: "check" });
  }

  const s = openSheet({
    title: "編輯技能",
    body: html`
      <div class="field"><label for="sk-name">名字</label><input id="sk-name" class="input" maxlength="24" value=${k.name} ref=${(x) => { nameEl = x; }}></div>
      <div class="field"><label for="sk-when">什麼時候</label><input id="sk-when" class="input" maxlength="40" value=${k.when} placeholder="例如：新品、宣傳圖、每次" ref=${(x) => { whenEl = x; }}></div>
      <div class="field" ref=${(x) => { thenField = x; }}><label for="sk-then">怎麼做</label>
        <textarea id="sk-then" class="textarea" maxlength="80" ref=${(x) => { thenEl = x; x.value = k.then; }} @input=${() => thenField.classList.remove("is-error")}></textarea>
        <p class="field-hint">一句話就好，${chiefName()}每次分配都會照做。</p></div>
      <div class="field"><p class="field-label">會改變什麼</p><div class="choices choices-2" ref=${(x) => { effectsEl = x; }}></div></div>
      <div class="field"><p class="field-label">管到哪些功能</p><div class="chips" ref=${(x) => { scopeEl = x; }}></div></div>
      <button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}刪除這條技能</button>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-dark" type="button" @click=${save}>存好</button>`,
  });
  drawEffects();
  drawScope();
  return s;
}
