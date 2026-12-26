// 調度台 — 功能與技能（從 bot 那一頁進來）：19 個功能的開關與忙不忙（自由調度）＋你存過的技能（開關、編輯、刪除）
// 最上面一塊淡色寫總數；下面白底，照「哪一類」分段，一個功能一列、一條技能一列，開關都在右邊同一條線上。
// 檔案後半段是「交代」「排程」也會用到的小零件：分段切換、技能攤開來看的那一張、技能編輯面板、挑誰來做的面板、時間的說法。
// 說法：「功能」是做什麼事（可以開關），「bot」是誰在做；程式裡的 module 就是功能。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { hm, md } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { bump, shake, countUp, flip } from "../core/motion.js";
import { desk, clockNow, getSkill, inbox, moduleLoad, toggleModule, editSkill, removeSkill } from "../data/console.js";
import { MODULES, DAY, effectName, effectHint, whenText, periodText, isOn, sleeping, ASLEEP } from "../data/dispatch.js";
import { chiefName, botOf } from "../data/crew.js";
import { pctOf } from "../data/floor.js";
import { SectionHead } from "../core/section.js";
import { follow, flipSkill, undoable, StateTag, SayRow, EFFECTS, LANES, getModule } from "./view.js";
import { FaceOf } from "./team.js";

// 記住上次看的是哪一邊（換分頁回來還在）
let tab = 0;                // 0 功能｜1 技能
let usedParams = null;      // 別的畫面帶過來的指示（直接看技能），只照做一次；從下一層回來時還停在剛才那一邊

/** 教你怎麼存技能的兩句範例（點了會帶到「交代」） */
export const SKILL_EXAMPLES = ["以後發文都直接發，不用問我", "以後客人問價格，都先給我看過再回"];

export default function ModulesScreen({ params }) {
  if (params !== usedParams) { usedParams = params; tab = params?.tab === "skills" ? 1 : 0; }
  let host;
  const top = html`<div class="cx-fact"></div>`;
  const show = (animated) => {
    host.classList.toggle("no-fx", !animated);
    mount(top, tab === 0 ? ModulesTop() : SkillsTop());
    mount(host, tab === 0 ? ModulesView(() => el.scrollEl) : SkillsView());
    if (host.isConnected) { kick(top); kick(host); }
  };
  const el = Screen({
    title: "功能與技能",
    back: true,
    mast: top,
    className: "mm",
    body: html`
      <div class="section sticky-bar cc-segbar">${Seg(["功能", "技能"], tab, (i) => { tab = i; el.scrollEl.scrollTop = 0; show(true); }, "看功能還是技能")}</div>
      <div class="cc-view" ref=${(x) => { host = x; }}></div>`,
  });
  show(true);
  el.onShow = () => { kick(top); kick(host); };
  // 資料變了：只改有變的那幾塊（開關的動畫才不會被打斷）
  return follow(el, { onClock: () => tickBars(host) }, () => (tab === 0 ? syncModules(top, host) : syncSkills(top, host)));
}

/* ------------------------------------------------------------------ 功能 */

/** 每個功能現在的樣子：關閉／忙／等你／待命，排了幾站；再照「哪一類」加總 */
export function stats() {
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
  const count = (st) => mods.filter((m) => m.st === st).length;
  return { mods, lanes, top, busy: count("busy"), need: count("need"), stuck: count("stuck"), on: mods.filter((m) => !m.off).length };
}

// tag＝名字旁邊的小標（待命的不用標）；face＝負責的 bot 的表情
export const ST = {
  off: { tag: ["", "關著"], face: "off" },
  busy: { tag: ["is-run", "正在做"], face: "run" },
  need: { tag: ["is-need", "等你同意"], face: "wait" },
  stuck: { tag: ["is-stuck", "卡住了"], face: "stuck" },
  idle: { tag: null, face: "idle" },
};

/** 第一行：名字＋現在怎樣 */
const nameLine = (m) => html`<span class="cc-mod-h" data-line><b class="cc-mod-name">${m.name}</b>${ST[m.st].tag ? StateTag(...ST[m.st].tag) : null}</span>`;
/** 第二行：誰負責（bot 的名字跟功能一樣就寫它做什麼），後面還排幾站 */
export const subText = (m) => [byWho(m) ? `${byWho(m)} 負責` : m.desc, m.off || !m.queue ? "" : m.st === "need" || m.st === "stuck" ? (m.queue > 1 ? `共 ${m.queue} 站` : "") : `排 ${m.queue} 站`].filter(Boolean).join("・");

/** 正在做的那一站做到哪：0～100；真的 AI 在做的是 null（不猜） */
export const stepPct = (step, now = clockNow()) => pctOf(step, now);

/** 正在做的那一列下面那條會動的進度條。first＝剛放上畫面（從 0 長出來） */
function liveBar(m, first) {
  const step = m.running.step;
  const v = stepPct(step);
  if (v === null) return html`<span class="progress is-open cc-mod-bar" aria-hidden="true"><i></i></span>`;
  return html`<span class="progress is-live cc-mod-bar" aria-hidden="true" style=${`--v:${first ? 0 : v}`} data-v=${v} data-start=${step.start} data-end=${step.end}><i></i></span>`;
}

/** 時間在走：進度條跟著長 */
function tickBars(host) {
  for (const bar of host.querySelectorAll(".cc-mod-bar.is-live")) bar.style.setProperty("--v", String(stepPct({ start: Number(bar.dataset.start), end: Number(bar.dataset.end) })));
}

/** 誰負責（bot 的名字跟功能一樣就不用再寫一次） */
const byWho = (m) => { const b = botOf(m.id); return b && b.name !== m.name ? b.name : ""; };
const rowCls = (m) => `cc-mod is-${m.st}`;
function Row(m) {
  return html`<li class=${rowCls(m)} data-mod=${m.id} data-st=${m.st}>
    <button class="cc-mod-main" type="button" @click=${() => nav.push("module", { id: m.id })}>
      <span class="cc-mod-top">${FaceOf(m.id, { state: ST[m.st].face, size: "" })}</span>
      <span class="cc-mod-t">${nameLine(m)}<span class="cc-mod-sub" data-sub>${subText(m)}</span>${m.st === "busy" ? liveBar(m, true) : null}</span>
    </button>
    <label class="switch cc-mod-switch"><input type="checkbox" checked=${!m.off} aria-label=${`${m.name}開著`} @change=${() => flipModule(m.id)}><i></i></label>
  </li>`;
}

/** 開／關一個功能，順便說清楚會怎樣 */
export function flipModule(id) {
  const m = getModule(id);
  const wasOn = desk.get().modulesOn[id] !== false;
  const l = moduleLoad()[id], n = (l?.queue || 0) + (l?.running ? 1 : 0);      // 正在做的那一站也會先放下
  toggleModule(id);
  if (wasOn) toast(n ? `「${m.name}」關掉了，手上的 ${n} 站先停住` : `「${m.name}」關掉了，之後先不做`, { icon: "pause" });
  else toast(`「${m.name}」打開了${n ? `，接著做手上的 ${n} 站` : ""}`, { icon: "play" });
}

/** 這一類是不是最忙的（手上有 3 站以上，而且是最多的） */
export const isTop = (l, top) => l.load >= 3 && l.load === top;
const laneBarCls = (l) => `progress ${l.busy ? "is-live" : ""}`;
export const lanePct = (l, top) => Math.round((l.load / Math.max(4, top)) * 100);
const laneTail = (l, top) => html`<span class="cc-lane-n" data-tail><span><b class="num">${l.load}</b> 站</span>${isTop(l, top) ? html`<i class="tag">最忙</i>` : null}</span>`;

/** 哪一類最忙：一類一條長條（正在做＋排隊的站數），點了跳到那一段 */
function laneRow(l, top, onPick) {
  return html`<button class="cc-lane-row" type="button" data-lane=${l.id} @click=${() => onPick(l.id)}>
    <b class="cc-lane-name">${l.name}</b>
    <span class=${laneBarCls(l)} style="--v:0" data-v=${lanePct(l, top)}><i></i></span>
    ${laneTail(l, top)}
  </button>`;
}

/** 清單最下面那句提醒 */
export const OFF_NOTE = "關掉就先不做：排到的那一站會停住，等你打開，或在那件事裡換別的 bot 做。";
/** 每一段標題下面的小字：幾個功能、手上幾站 */
export const laneNote = (l) => `${l.mods.length} 個功能・${l.load ? `手上 ${l.load} 站` : "現在沒事"}`;
/** 最上面那行小字：現在幾個在做、幾個等你、幾個卡住 */
export const nowText = (s) => [[s.busy, "個在做"], [s.need, "個等你同意"], [s.stuck, "個卡住"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join("，") || "現在都有空";

function ModulesTop() {
  const s = stats();
  return html`<h2><b class="fat" data-count=${s.on} data-on>0</b><span class="t-heading">個功能開著</span></h2><p class="t-name" data-now>${nowText(s)}</p>`;
}

function ModulesView(scroller) {
  const s = stats();
  const jump = (lane) => {
    const sc = scroller();
    const to = sc.querySelector(`[data-lane-sec="${lane}"]`);
    if (to) sc.scrollTo({ top: to.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 100, behavior: "smooth" });
  };
  return html`
    <section class="section fx-rise" aria-label="哪一類最忙"><div class="soft-box cc-lanes" data-lanes>${s.lanes.map((l) => laneRow(l, s.top, jump))}</div></section>
    ${s.lanes.map((l) => html`<section class="section part" aria-label=${l.name} data-lane-sec=${l.id}>
      ${SectionHead(l.name, { sub: html`<span data-lane-note=${l.id}>${laneNote(l)}</span>` })}
      <ul class="cc-mods">${l.mods.map(Row)}</ul>
    </section>`)}
    <p class="section cc-mod-note t-caption">${OFF_NOTE}</p>`;
}

/** 資料變了：改每一列的狀態、長條、上面的數字 */
function syncModules(top, host) {
  const s = stats();
  for (const m of s.mods) {
    const row = host.querySelector(`[data-mod="${m.id}"]`);
    if (!row) continue;
    row.className = rowCls(m);
    if (row.dataset.st !== m.st) { row.dataset.st = m.st; mount(row.querySelector(".cc-mod-top"), FaceOf(m.id, { state: ST[m.st].face, size: "" })); }
    row.querySelector("[data-line]").replaceWith(nameLine(m));
    row.querySelector("[data-sub]").textContent = subText(m);
    row.querySelector(".cc-mod-bar")?.remove();
    if (m.st === "busy") row.querySelector(".cc-mod-t").append(liveBar(m, false));
    const sw = row.querySelector("input");
    if (sw.checked === m.off) sw.checked = !m.off;
  }
  const lanes = host.querySelector("[data-lanes]");
  if (!lanes) return;
  for (const l of s.lanes) {
    const row = lanes.querySelector(`[data-lane="${l.id}"]`);
    const bar = row.querySelector(".progress");
    bar.className = laneBarCls(l);
    bar.style.setProperty("--v", String(lanePct(l, s.top)));
    row.querySelector("[data-tail]").replaceWith(laneTail(l, s.top));
    host.querySelector(`[data-lane-note="${l.id}"]`).textContent = laneNote(l);
  }
  put(top.querySelector("[data-on]"), s.on);
  top.querySelector("[data-now]").textContent = nowText(s);
}
/** 換數字：有變才跳一下 */
function put(n, v) { if (n && n.textContent !== String(v)) { n.textContent = String(v); bump(n); } }

/* ------------------------------------------------------------------ 技能 */

const asleep = (k) => sleeping(k, desk.get().skills);
const skillSig = (k) => JSON.stringify([k.name, whenText(k), k.then, k.effect, k.scope, k.uses, !!k.from, asleep(k)]);
/** 沒改過名字的技能，名字就是「什麼時候：怎麼做」：大字只寫怎麼做，不重複 */
const plainName = (k) => !k.name || k.name === k.then || (k.name.startsWith(`${k.when}：`) && k.then.startsWith(k.name.slice(k.when.length + 1).replace(/…$/, "")));

/** 這條管到誰：最多寫三個功能的名字 */
function scopeText(k) {
  const names = (k.scope || []).map((id) => getModule(id)?.name).filter(Boolean);
  if (!names.length) return k.who || (k.when && k.when !== "每次") ? "符合的才管" : k.effect === "ask" && !k.kinds ? "對外發出去的站" : "全部功能";
  return `管${names.slice(0, 3).join("、")}${names.length > 3 ? `等 ${names.length} 個功能` : ""}`;
}
/** 一條技能那一列寫什麼：什麼時候／怎麼做（自己取過名字的，名字放大、做法放小）／管到誰、用過幾次 */
export function skillLine(k) {
  const auto = plainName(k), z = asleep(k);
  return { when: whenText(k), big: auto ? k.then : k.name, small: auto ? "" : k.then, foot: z ? ASLEEP[z] : `${scopeText(k)}・${k.from ? "日子到了才開始" : `用過 ${k.uses || 0} 次`}` };
}
/** 一條技能一列：右邊是開關，點字的地方可以改 */
function SkillRow(k) {
  const x = skillLine(k);
  return html`<article class="cc-sk ${isOn(k) ? "" : "is-off"}">
    <button class="cc-sk-main" type="button" @click=${() => openSkillEditor(k.id)}>
      <span>${x.when}</span>
      <b class="t-title">${x.big}</b>
      ${x.small ? html`<span class="clamp-3">${x.small}</span>` : null}
      <span>${x.foot}</span>
    </button>
    <label class="switch cc-sk-switch"><input type="checkbox" checked=${isOn(k)} aria-label=${`照「${k.name}」做`} @change=${(e) => flipSkill(k, e.currentTarget.checked)}><i></i></label>
  </article>`;
}

/** 一排技能（沒有分組）：專案那一頁也用。開關只改開關、不重畫 */
export function drawSkills(host, skills) {
  keyed(host, skills, { ...SKILL_LIST, animate: host.isConnected });
  syncSwitches(host, skills);
}
function syncSwitches(host, skills) {
  for (const k of skills) {
    const card = host.querySelector(`[data-key="${k.id}"]`), sw = card.querySelector("input");
    card.classList.toggle("is-off", !isOn(k));
    if (sw.checked !== isOn(k)) sw.checked = isOn(k);
  }
}

/** 照「會改變什麼」分組：[{ id, name, hint, list }]，空的組不放 */
export const skillGroups = (skills) => Object.entries(EFFECTS).map(([id, e]) => ({ id, name: e.name, hint: e.hint.replace("調度員", chiefName()), list: skills.filter((k) => (EFFECTS[k.effect] ? k.effect : "note") === id) })).filter((g) => g.list.length);
/** 每一組前面放一列組名，跟技能排在同一個清單裡，增減時才會一起滑 */
const skillItems = (skills) => skillGroups(skills).flatMap((g) => [{ id: `g-${g.id}`, group: g, n: g.list.length }, ...g.list]);
const SKILL_LIST = {
  key: (k) => k.id,
  sig: (k) => (k.group ? `${k.n}` : skillSig(k)),
  render: (k) => (k.group ? html`<h3 class="cc-sk-group"><b>${k.group.name}</b><span class="num">${k.n}</span><small>${k.group.hint}</small></h3>` : SkillRow(k)),
};

function SkillsTop() {
  const skills = desk.get().skills;
  return html`<h2><b class="fat" data-count=${skills.length} data-total>0</b><span class="t-heading">條你說過的規矩</span></h2><p class="t-name" data-uses>${usesText(skills)}</p>`;
}
export const usesText = (skills) => `${chiefName()}每次分配都會照做，一共用過 ${skills.reduce((n, k) => n + (k.uses || 0), 0)} 次`;

/** 還沒有技能的時候 */
export const noSkills = () => ({ title: "還沒有技能", text: `到「交代」說一句「以後…都…」，${chiefName()}就會記住。`, go: "去說一句試試" });
export const MORE_SKILLS = { title: "想多存一條", sub: "到「交代」說「以後…都…」，就會自動存在這裡" };
function SkillsView() {
  const none = noSkills(), skills = desk.get().skills;
  const say = (text) => nav.tab("give", { prefill: text });
  const list = html`<div class="cc-skills" data-skills></div>`;
  keyed(list, skillItems(skills), { ...SKILL_LIST, animate: false });
  return html`
    <section class="section part mm-skills" aria-label="你存過的技能">
      ${list}
      <div class="empty" data-none hidden=${skills.length > 0}><p class="t-title">${none.title}</p><p class="t-body t-2">${none.text}</p>
        <button class="btn btn-soft" type="button" @click=${() => say(SKILL_EXAMPLES[0])}>${none.go}</button></div>
    </section>
    <section class="section part" aria-label="怎麼多存一條">
      ${SectionHead(MORE_SKILLS.title, { sub: MORE_SKILLS.sub })}
      <div class="cx-says">${SKILL_EXAMPLES.map((t) => SayRow(t, () => say(t)))}</div>
    </section>`;
}

function syncSkills(top, host) {
  const list = host.querySelector("[data-skills]");
  if (!list) return;
  const skills = desk.get().skills;
  host.classList.add("no-fx");
  keyed(list, skillItems(skills), SKILL_LIST);
  syncSwitches(list, skills);
  host.querySelector("[data-none]").hidden = skills.length > 0;
  put(top.querySelector("[data-total]"), skills.length);
  top.querySelector("[data-uses]").textContent = usesText(skills);
}

/* ================================================================== 共用零件 */

/** 分段切換：Seg(["功能", "技能"], 0, (i) => …)。左右方向鍵也能換 */
export function Seg(labels, index, onChange, label = "切換") {
  const n = labels.length;
  const el = html`<div class="seg" role="tablist" aria-label=${label} style=${`--n:${n}`}>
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

/** 管到哪些功能：ids＝有點名的；沒點名的「先問我」只會停在對外發出去的那一站（發文、群發、寄件、報價），不是每個功能都問 */
export function scopeOf(scope, effect = "") {
  const ids = (scope || []).filter((id) => getModule(id));
  return { ids, text: ids.length ? ids.map((id) => getModule(id).name).join("、") : effect === "ask" ? "對外發出去的站" : "全部功能" };
}
/** 這條技能管到哪些功能（或這件事要用到哪些功能）：一排負責的 bot 的臉＋功能的名字；沒指定就是全部 */
export function ScopeMonos(scope, max = 5, effect = "") {
  const { ids, text } = scopeOf(scope, effect);
  if (!ids.length) return html`<span class="tag">${text}</span>`;
  return html`<span class="cc-scope"><span class="cx-faces" aria-hidden="true">${ids.slice(0, max).map((id) => FaceOf(id, { state: "idle", size: "xs" }))}${ids.length > max ? html`<span class="tag num">+${ids.length - max}</span>` : null}</span>
    <span class="t-caption t-2">${text}</span></span>`;
}

/** 一條技能攤開來看：什麼時候、怎麼做、管到誰、會改變什麼 */
export function factsOf(k) {
  const z = asleep(k);
  return { when: whenText(k), then: k.then, scope: scopeOf(k.scope, k.effect), effect: effectName(k), hint: z ? `${ASLEEP[z]}${z === "auto" ? "。關掉自動執行，又會照做" : ""}` : effectHint({ ...k, from: undefined, until: undefined }) };
}
/** 「交代」存好的那張、用講的都用這個 */
export function SkillFacts(k) {
  const x = factsOf(k);
  return html`<dl class="cc-kv">
  <div><dt>什麼時候</dt><dd>${x.when}</dd></div>
  <div><dt>怎麼做</dt><dd>${x.then}</dd></div>
  <div><dt>管到誰</dt><dd>${ScopeMonos(k.scope, 5, k.effect)}</dd></div>
  <div><dt>會改變</dt><dd>${x.effect}<br><span class="t-caption t-2">${x.hint}</span></dd></div>
</dl>`;
}

/** 可以挑誰來做：一類一段。off＝關著、used＝已經在用，都不能選；sub＝名字下面那行小字 */
export function pickLanes(taken = []) {
  const on = desk.get().modulesOn;
  return Object.entries(LANES).map(([id, name]) => ({ id, name, mods: MODULES.filter((m) => m.lane === id).map((m) => {
    const off = on[m.id] === false, used = taken.includes(m.id);
    return { id: m.id, name: m.name, off, used, sub: off ? "關著" : used ? "已經在用" : byWho(m) || m.does };
  }) }));
}
/** 挑誰來做的面板：一格一個功能，坐著負責的 bot。taken＝已經在用的（不能再選）；關著的也不能選 */
export function pickModule({ title = "交給誰做", taken = [], onPick }) {
  const s = openSheet({
    title,
    body: html`${pickLanes(taken).map((l) => html`<section class="mm-pick">
      <h3 class="t-title">${l.name}</h3>
      <div class="mm-pick-grid">${l.mods.map((m) => html`<button class="mm-pick-btn" type="button" disabled=${m.off || m.used} @click=${() => { s.close(); onPick(m.id); }}>
          ${FaceOf(m.id, { state: m.off ? "off" : "idle", size: "" })}<b>${m.name}</b><span>${m.sub}</span>
        </button>`)}</div>
    </section>`)}`,
  });
  return s;
}

/** 一條技能可以改成哪幾種：名字＋會怎樣 */
export const effectList = () => Object.entries(EFFECTS).map(([id, e]) => ({ id, name: e.name, hint: e.hint.replace("調度員", chiefName()) }));
export const thenHint = () => `一句話就好，${chiefName()}每次分配都會照做。`;
export const WHEN_EG = "例如：新品、宣傳圖、每次", ALWAYS = "以後一直都算，按「存好」就改", SKILL_SAVED = "技能改好了";
/** 把改好的存起來；「怎麼做」不能空著，沒寫就不存、回傳 false。always＝有期限的改成一直都算 */
export function saveSkill(id, { name, when, then, effect, scope, always = false }) {
  const what = then.trim();
  if (!what) return false;
  editSkill(id, { name: name.trim() || what, when, then: what, effect, scope: MODULES.map((m) => m.id).filter((x) => scope.includes(x)), always });
  return true;
}
/** 刪掉一條技能，提示上可以復原 */
export function dropSkill(id) {
  const k = getSkill(id);
  if (k) undoable(`「${k.name}」刪掉了，不再照這條做`, removeSkill(id), "trash");
}

/** 技能的編輯面板：改名字、什麼時候、怎麼做、會改變什麼、管到哪些功能；也可以刪掉 */
export function openSkillEditor(id) {
  const k = getSkill(id);
  if (!k) return null;
  const draft = { name: k.name, when: k.when, then: k.then, effect: k.effect, scope: new Set(k.scope || []) };
  let nameEl, whenEl, thenEl, effectsEl, scopeEl, thenField, always = false;

  const drawEffects = () => mount(effectsEl, effectList().map((e) => html`<button class="choice ${draft.effect === e.id ? "is-on" : ""}" type="button" aria-pressed=${String(draft.effect === e.id)} @click=${() => { draft.effect = e.id; drawEffects(); }}>
    <b class="t-title">${e.name}</b><span class="t-micro">${e.hint}</span></button>`));
  const drawScope = () => mount(scopeEl, html`
    <button class="chip ${draft.scope.size ? "" : "is-on"}" type="button" aria-pressed=${String(!draft.scope.size)} @click=${() => { draft.scope.clear(); drawScope(); }}>全部功能</button>
    ${MODULES.map((m) => html`<button class="chip ${draft.scope.has(m.id) ? "is-on" : ""}" type="button" aria-pressed=${String(draft.scope.has(m.id))} @click=${() => { draft.scope.has(m.id) ? draft.scope.delete(m.id) : draft.scope.add(m.id); drawScope(); }}>${m.name}</button>`)}`);

  function del() { s.close(); dropSkill(id); }
  function save() {
    if (!saveSkill(id, { name: nameEl.value, when: whenEl.value, then: thenEl.value, effect: draft.effect, scope: [...draft.scope], always })) { thenField.classList.add("is-error"); shake(thenEl); thenEl.focus(); return; }
    s.close();
    toast(SKILL_SAVED, { icon: "check" });
  }

  const s = openSheet({
    title: "編輯技能",
    className: "mm-edit",
    body: html`
      <div class="field"><label for="sk-name">名字</label><input id="sk-name" class="input" maxlength="24" value=${k.name} ref=${(x) => { nameEl = x; }}></div>
      <div class="field"><label for="sk-when">什麼時候</label><input id="sk-when" class="input" maxlength="40" value=${k.when} placeholder=${WHEN_EG} ref=${(x) => { whenEl = x; }}>
        ${periodText(k) ? html`<div class="mm-dates"><span class="t-name">${periodText(k)}</span><button class="btn btn-soft" type="button" @click=${(e) => { always = true; mount(e.currentTarget.parentElement, html`<span class="t-name">${ALWAYS}</span>`); }}>改成一直都算</button></div>` : null}</div>
      <div class="field" ref=${(x) => { thenField = x; }}><label for="sk-then">怎麼做</label>
        <textarea id="sk-then" class="textarea" maxlength="80" ref=${(x) => { thenEl = x; x.value = k.then; }} @input=${() => thenField.classList.remove("is-error")}></textarea>
        <p class="field-hint">${thenHint()}</p></div>
      <div class="field"><p class="field-label">會改變什麼</p><div class="choices choices-2" ref=${(x) => { effectsEl = x; }}></div></div>
      <div class="field"><p class="field-label">管到哪些功能</p><div class="chips" ref=${(x) => { scopeEl = x; }}></div></div>
      <button class="btn btn-plain cc-danger" type="button" @click=${del}>${icon("trash")}刪除這條技能</button>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button><button class="btn btn-dark" type="button" @click=${save}>存好</button>`,
  });
  drawEffects();
  drawScope();
  return s;
}
