// ZOARÉ 調度台 — 狀態（任務、技能、模組開關、固定排程、動態）
// 注意：這個檔匯出的 store 叫 desk（不叫 console，免得跟瀏覽器的 console 打架）。
// 示範版：任務不會真的去發文、叫貨，只是照時間一站一站往前走，讓你看得到流程。接上正式的機器人後換掉這個檔。

import { createStore } from "../core/store.js";
import { MODULES, getModule, detectSkill, splitSay, planTask, stepsFor, applySkills, earliestStart, doneText, schedule, parseRecur, sameRule, recurJob, nextRun, matchModules, justPolite, taskState, treeOf, isJot, MIN, HOUR, DAY } from "./dispatch.js";
import { activeOf, beforeOf } from "./stages.js";

const INITIAL = {
  tasks: [],
  skills: [],
  modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])),
  recurring: [],                 // [{ id, title, text, cron（白話）, rule, modules, on, next }]
  feed: [],                      // [{ id, at, kind, text, taskId? }]
  settings: { window: [9, 22], quiet: [22, 9], speed: 30 },   // 對外發送的時段、安靜時段、示範快轉倍數
  clock: 0,                      // 示範時間（毫秒）。快轉時會跑得比真實時間快
  playing: true,
  rev: 0,                        // 內容有變就 +1（只有時間在走不算），畫面用它判斷要不要重畫
  seeded: false,
};

export const desk = createStore("desk", INITIAL, { version: 4 });
const S = () => desk.get();
const uid = (p = "t") => p + Math.random().toString(36).slice(2, 8);

/** 調度台現在的時間（示範時間） */
export const clockNow = () => S().clock || Date.now();

const withFeed = (s, kind, text, taskId) => ({ ...s, feed: [{ id: uid("f"), at: s.clock || Date.now(), kind, text, taskId }, ...s.feed].slice(0, 60) });
const mapTask = (s, id, fn) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) });
const mapStep = (t, stepId, fn) => ({ ...t, steps: t.steps.map((x) => (x.id === stepId ? fn(x) : x)) });
const commit = (s) => desk.set({ ...retime(prune(s)), rev: (s.rev || 0) + 1 });

/** 重新排程：算每件事預計幾點做完，寫回任務上 */
function retime(s) {
  const now = s.clock || Date.now();
  const plan = schedule(s.tasks, { now, windows: { out: s.settings.window }, modulesOn: s.modulesOn });
  return { ...s, tasks: s.tasks.map((t) => (plan.eta[t.id] && t.eta !== plan.eta[t.id] ? { ...t, eta: plan.eta[t.id] } : t)) };
}

/** 現在的排程結果（時間軸、預計完成、會來不及的提醒） */
export const plan = () => schedule(S().tasks, { now: clockNow(), windows: { out: S().settings.window }, modulesOn: S().modulesOn });
export const reschedule = () => { commit(S()); return plan(); };

/** 樹狀圖的資料 */
export const tree = () => treeOf(S(), { now: clockNow() });

export const getTask = (id) => S().tasks.find((t) => t.id === id);
export const getSkill = (id) => S().skills.find((k) => k.id === id);

/* ---------- 交代一句話 ---------- */

// 同一條規則：管的事（when）、做法（then）、模組都一樣。「新品都先給我看」和「預購都先給我看」是兩條
function sameSkill(a, b) { return (a.when || "每次") === (b.when || "每次") && a.then === b.then && (a.scope || []).join() === (b.scope || []).join(); }

/**
 * 交代一句話。可能同時產生：
 *   skills — 聽到「以後都…」自動存成的技能（已經存好）
 *   task   — 一件要做的事，先是草稿（state: "draft"），你按「就這樣做」才開始（confirmPlan）
 *   recurring — 固定排程（「每天九點…」），也是按確定才生效
 */
export function give(text) {
  const raw = String(text || "").trim();
  if (!raw) return { skills: [], task: null, plan: null };
  const now = clockNow();
  // 一句一句拆開看（規則和要做的事用逗號連在一起說，也分得出來）
  const parts = splitSay(raw);
  const found = [], rest = [];
  for (const p of parts) { const k = detectSkill(p); if (k) found.push(k); else rest.push(p); }
  const todo = found.length ? rest.filter((p) => !justPolite(p)) : rest;      // 規則後面的「麻煩了」「請記住」不是一件事
  let s = S();
  const saved = [];
  // 每條技能一個只會變大的流水號（seq）：同一刻說的兩條（時間暫停、或同一則訊息裡），也分得出誰後說，後說的算數
  let seq = s.skills.reduce((n, k) => Math.max(n, k.seq || 0), 0);
  for (const k of found) {
    const old = s.skills.find((x) => sameSkill(x, k));
    if (old) { seq += 1; s = { ...s, skills: s.skills.map((x) => (x.id === old.id ? { ...x, on: true, at: now, seq } : x)) }; saved.push({ ...old, on: true, again: true }); continue; }
    const skill = { id: uid("k"), ...k, at: now, seq: ++seq, on: true, uses: 0 };
    s = withFeed({ ...s, skills: [skill, ...s.skills] }, "skill", `學到新技能：「${skill.name}」`);
    saved.push(skill);
  }
  // 「以後每天九點都先對帳」這種：除了存技能，也是一件固定要做的事
  const recurText = found.map((k) => k.raw).find((r) => parseRecur(r) && matchModules(r).length);
  const taskText = todo.join("，") || recurText || "";
  let task = null, p = null;
  if (taskText.length >= 3) {
    p = planTask(taskText, { skills: s.skills, modulesOn: s.modulesOn, now, window: s.settings.window });
    task = { id: uid("t"), kind: p.kind, title: p.title, raw: taskText, at: now, due: p.due, priority: p.priority, steps: p.steps, state: "draft",
      applied: p.applied, why: p.why, recur: p.recur, once: p.once, startAt: p.startAt };
    s = { ...s, tasks: [task, ...s.tasks.filter((t) => t.state !== "draft")] };
  }
  commit(s);
  return { skills: saved, skill: saved[0] || null, task: task ? getTask(task.id) : null, plan: p };
}

/** 草稿 → 開始做。固定排程的會放進「固定排程」，到時間自動開一件新的（同一條已經有了就不重複加，回傳的 again 是 true） */
export function confirmPlan(taskId) {
  let s = S();
  const t = s.tasks.find((x) => x.id === taskId);
  if (!t || t.state !== "draft") return null;
  const now = clockNow();
  if (t.recur) {
    // 一模一樣的固定排程已經有了：不再加一條（不然每天會開兩件一樣的），關著的話幫你打開
    const old = s.recurring.find((x) => sameRule(x.rule, t.recur) && recurJob(x.text) === recurJob(t.raw));
    if (old) {
      const back = { ...old, on: true, next: old.on ? old.next : nextRun(old.rule, now) };
      s = withFeed({ ...s, recurring: s.recurring.map((x) => (x.id === old.id ? back : x)), tasks: s.tasks.filter((x) => x.id !== taskId) }, "info",
        `固定排程裡本來就有「${old.title}」（${old.cron}），沒有再加一條${old.on ? "" : "，幫你重新打開了"}`);
      commit(s);
      return { recurring: back, again: true };
    }
    const r = { id: uid("r"), title: t.title, text: t.raw, cron: t.recur.text, rule: t.recur, modules: t.steps.map((x) => x.module), on: true, next: nextRun(t.recur, now) };
    s = withFeed({ ...s, recurring: [r, ...s.recurring], tasks: s.tasks.filter((x) => x.id !== taskId) }, "info", `排進固定排程：${r.title}（${r.cron}）`);
    commit(s);
    return { recurring: r };
  }
  s = withFeed(mapTask(s, taskId, (x) => ({ ...x, state: "queued", at: now })), "info", `收到：${t.title}`, taskId);
  s = { ...s, skills: s.skills.map((k) => (t.applied?.includes(k.id) ? { ...k, uses: (k.uses || 0) + 1 } : k)) };
  commit(advance(s, now));
  return { task: getTask(taskId) };
}
/** 不要這個草稿了 */
export const discard = (taskId) => commit({ ...S(), tasks: S().tasks.filter((t) => !(t.id === taskId && t.state === "draft")) });

/* ---------- 你的決定：同意、退回、暫停、取消、調整 ---------- */

/** 同意這一站，馬上開始做 */
export function approve(taskId, stepId) {
  let s = mapTask(S(), taskId, (t) => mapStep(t, stepId, (x) => ({ ...x, approved: true, state: x.state === "wait" ? "todo" : x.state })));
  const t = s.tasks.find((x) => x.id === taskId);
  if (t) s = withFeed(s, "info", `你同意了：${t.title}`, taskId);
  commit(advance(s, s.clock || Date.now()));
}

/** 已經送出去、收不回來的站（群發發了、單下了、貼文發了、寄件單建了）：不能因為後面被退回就再做一次 */
const wentOut = (x) => !!(x.gate?.hard || getModule(x.module)?.out);

/**
 * 退回這一站的話，會請哪一站重做：往前找最近一個「還在準備」的站（不是不能反悔的、也不是對外發送的）；
 * 前面都是已經送出去的站，就回傳這一站自己（它會記著你的意見、再等你同意一次）。
 * 前面沒有站（第一站、或跟第一站一起做的）被退回回傳 null（先停著等你處理）。
 */
export function redoStep(task, stepId) {
  const i = task ? task.steps.findIndex((x) => x.id === stepId) : -1;
  const before = i < 0 ? [] : beforeOf(task.steps, i);      // 同一段的是跟它一起做的，不是它的前一站
  if (!before.length) return null;
  for (let j = Math.max(...before); j >= 0; j--) if (!wentOut(task.steps[j])) return task.steps[j];
  return task.steps[i];
}

/**
 * 退回之後真的會發生什麼事（退回面板和提示照這個說，才不會說「會重做」其實沒有）：
 *   redo 請前面準備的那一站重做｜wait 前面沒有可以重做的站，這一站帶著你的意見、繼續等你同意｜stop 第一站，整件先停著
 */
export function rejectText(task, stepId) {
  const back = redoStep(task, stepId), name = back ? getModule(back.module)?.name : "";
  if (!back) return { kind: "stop", body: "這件事會先停下來，等你決定下一步。", done: "已退回，這件事先停著" };
  if (back.id === stepId) return { kind: "wait", body: `前面沒有可以重做的步驟，所以現在不會重做。你的意見會記在「${name}」上，它會繼續等你同意；你同意了，才照你的意見做。`, done: `已退回，意見記下來了，「${name}」還在等你同意` };
  return { kind: "redo", body: `會請「${name}」照你的意見重做，做好再拿來給你看。`, done: `已退回，「${name}」會重做` };
}

/** 退回：把前面準備的那一站打回去重做（附上你的意見）；已經送出去的站不會再做一次；第一站被退回就停在這裡等你處理 */
export function reject(taskId, stepId, why = "") {
  const note = String(why || "").trim().slice(0, 60);
  const redo = note ? `照你的意見重做：${note}` : "你退回了，重做一次";
  let s = mapTask(S(), taskId, (t) => {
    const i = t.steps.findIndex((x) => x.id === stepId);
    if (i < 0) return t;
    const back = redoStep(t, stepId);
    const steps = t.steps.map((x, j) => {
      // 打回去重做的站：有要先問的，重做完要再問一次（上次的同意不算數）
      if (back && j !== i && x.id === back.id) return { ...x, state: "todo", start: undefined, end: undefined, out: undefined, note: redo, ...(x.gate ? { approved: false } : {}) };
      // 跟它一起等的站（群發和發文同時等你）：還沒送出去的，內容重做好再一起問，不會拿舊的內容送出去
      if (back && j !== i && j > t.steps.indexOf(back) && x.gate && (x.state === "wait" || (x.state === "todo" && x.approved))) return { ...x, state: "todo", approved: false };
      if (j === i) return !back ? { ...x, state: "stuck", why: note ? `你退回了：${note}` : "你退回了" } : { ...x, state: "todo", approved: false, ...(back.id === x.id ? { note: redo } : {}) };
      return x;
    });
    return { ...t, steps };
  });
  const t = s.tasks.find((x) => x.id === taskId);
  if (t) s = withFeed(s, "stuck", `你退回了：${t.title}${note ? `（${note}）` : ""}`, taskId);
  commit(advance(s, s.clock || Date.now()));
}

/** 卡住的站再試一次 */
export function retry(taskId, stepId) {
  const s = mapTask(S(), taskId, (t) => mapStep(t, stepId, (x) => ({ ...x, state: "todo", why: undefined })));
  commit(advance(s, s.clock || Date.now()));
}
export function pause(taskId) {
  commit(mapTask(S(), taskId, (t) => ({ ...t, state: "paused", steps: t.steps.map((x) => (x.state === "run" ? { ...x, state: "todo", start: undefined, end: undefined } : x)) })));
}
export function resume(taskId) {
  const s = mapTask(S(), taskId, (t) => ({ ...t, state: "queued" }));
  commit(advance(s, s.clock || Date.now()));
}
export function cancel(taskId) {
  const t = getTask(taskId);
  if (!t) return;
  commit(withFeed(mapTask(S(), taskId, (x) => ({ ...x, state: "cancelled" })), "info", `取消了：${t.title}`));
}
/** 手動調整輕重緩急（P1～P4） */
export function bump(taskId, level) {
  if (!["P1", "P2", "P3", "P4"].includes(level)) return;
  commit(mapTask(S(), taskId, (t) => ({ ...t, priority: { ...t.priority, level, urgent: level === "P1" || level === "P3", important: level === "P1" || level === "P2", manual: true, reason: "你手動調整的" } })));
}
const REDO_NOTE = /^(?:照你的意見重做|你退回了)/;
/**
 * 把這一站改派給別的模組。要不要先問、帶什麼備註，跟重新交代一次、直接派給這個模組一樣（技能照樣算，舊模組留下的備註不留）。
 * 後面還沒做的站也一起重新算：文案改派成宣傳圖，「宣傳圖先給我看過再發」就要在發文那一站停下來。已經在做、做完的站不動。
 */
export function reassign(taskId, stepId, moduleId) {
  const mod = getModule(moduleId);
  if (!mod) return;
  const s0 = S(), now = s0.clock || Date.now();
  const s = mapTask(s0, taskId, (t) => {
    const i = t.steps.findIndex((x) => x.id === stepId);
    if (i < 0) return t;
    // 用換過模組的順序重排一次、再套一次現在開著的技能（跟分配方案用同一段）
    const fresh = stepsFor(t.steps.map((x, j) => (j === i ? moduleId : x.module)), t.raw || "");
    fresh.forEach((f, j) => {
      // 你指定的開始時間留著；改派成會對外、要先問的站，也等到那個時間
      const old = t.steps[j];
      if (t.startAt > now && (old.notBefore >= t.startAt || (j === i && (f.gate || mod.out)))) f.notBefore = t.startAt;
    });
    const got = applySkills(fresh, s0.skills, t.raw || "", { now });
    const steps = t.steps.map((x, j) => {
      const f = fresh[j];
      let next;
      if (j === i) {
        const done = x.state === "done";
        next = { ...x, module: moduleId, text: done ? mod.does : f.text, minutes: mod.minutes, state: done ? "done" : "todo", why: undefined, approved: false,
          gate: f.gate, note: f.note, avoid: f.avoid, notBefore: f.notBefore };
        if (!done) { next.start = undefined; next.end = undefined; }
      } else {
        if (x.state === "done" || x.state === "run") return x;
        next = { ...x, avoid: f.avoid, note: REDO_NOTE.test(x.note || "") ? x.note : f.note };
        // 已經停下來等你的，就算技能算出來不用問，也不會自己跑掉
        next.gate = f.gate || (x.state === "wait" ? x.gate : undefined);
        // 上次的同意只算原本那件事：要你同意的內容變了，就要再問
        if (x.approved && (next.gate?.text !== x.gate?.text || !!next.gate?.hard !== !!x.gate?.hard)) next.approved = false;
        // 時間只會往後，不會因為別站改派就提早；已經等到時間的不再往後推
        if (!(x.notBefore <= now)) next.notBefore = Math.max(x.notBefore || 0, f.notBefore || 0) || undefined;
      }
      for (const key of ["gate", "note", "avoid", "notBefore"]) if (next[key] === undefined) delete next[key];
      return next;
    });
    return { ...t, steps, applied: got.applied };
  });
  commit(advance(s, now));
}
/** 草稿裡拿掉一站 */
export function dropStep(taskId, stepId) {
  commit(mapTask(S(), taskId, (t) => (t.steps.length > 1 ? { ...t, steps: t.steps.filter((x) => x.id !== stepId) } : t)));
}

/* ---------- 模組、技能、固定排程、設定 ---------- */

export function toggleModule(id) {
  const off = S().modulesOn[id] !== false;                 // 這次是要關掉
  let s = { ...S(), modulesOn: { ...S().modulesOn, [id]: !off } };
  // 關掉的時候，它手上正在做的那一站先放下（回到還沒做），等模組打開或改派再繼續；不然關了還是會做完、發出去
  if (off) {
    const stop = (x) => (x.module === id && x.state === "run" ? { ...x, state: "todo", start: undefined, end: undefined } : x);
    s = { ...s, tasks: s.tasks.map((t) => (t.steps.some((x) => x.module === id && x.state === "run") ? { ...t, steps: t.steps.map(stop) } : t)) };
  }
  commit(advance(s, s.clock || Date.now()));
}
export const toggleSkill = (id) => commit({ ...S(), skills: S().skills.map((k) => (k.id === id ? { ...k, on: k.on === false } : k)) });
export function editSkill(id, patch) {
  const clean = {};
  if (patch.name != null) clean.name = String(patch.name).trim().slice(0, 24) || "沒有名字的技能";
  if (patch.then != null) clean.then = String(patch.then).trim().slice(0, 80);
  if (patch.when != null) clean.when = String(patch.when).trim().slice(0, 40) || "每次";
  if (patch.effect != null) clean.effect = patch.effect;
  if (patch.scope != null) clean.scope = patch.scope.filter((m) => getModule(m));
  commit({ ...S(), skills: S().skills.map((k) => (k.id === id ? { ...k, ...clean } : k)) });
}
export const removeSkill = (id) => commit({ ...S(), skills: S().skills.filter((k) => k.id !== id) });
/** 復原刪掉的技能 */
export const restoreSkill = (skill) => { if (skill && !getSkill(skill.id)) commit({ ...S(), skills: [skill, ...S().skills] }); };
export function toggleRecurring(id) {
  const now = clockNow();
  commit({ ...S(), recurring: S().recurring.map((r) => (r.id === id ? { ...r, on: !r.on, next: nextRun(r.rule, now) } : r)) });
}
export const removeRecurring = (id) => commit({ ...S(), recurring: S().recurring.filter((r) => r.id !== id) });
export const setSettings = (patch) => commit({ ...S(), settings: { ...S().settings, ...patch } });
export const setPlaying = (on) => desk.set({ playing: !!on });

/* ---------- 等你處理 ---------- */

/** 等你處理的事：要你同意的站、卡住的站 */
export function inbox() {
  const out = [];
  for (const t of S().tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t.state)) continue;
    for (const s of t.steps) {
      if (s.state === "wait") out.push({ task: t, step: s, kind: "approve", module: getModule(s.module) });
      else if (s.state === "stuck") out.push({ task: t, step: s, kind: "stuck", module: getModule(s.module) });
    }
  }
  return out;
}

/** 每個模組現在忙不忙：正在做哪件事、後面排幾件 */
export function moduleLoad() {
  const load = Object.fromEntries(MODULES.map((m) => [m.id, { running: null, queue: 0 }]));
  for (const t of S().tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t.state)) continue;
    for (const s of t.steps) {
      if (!load[s.module]) continue;
      if (s.state === "run") load[s.module].running = { task: t, step: s };
      else if (s.state === "todo" || s.state === "wait") load[s.module].queue += 1;
    }
  }
  return load;
}

/* ---------- 時間往前走 ---------- */

const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };
const inWindow = (t, [from, to]) => { const h = new Date(t).getHours(); return h >= from && h < to; };

/** 在某個時間點把能動的都動一下（回傳新的狀態；沒變就回原本那份） */
function advance(s, now) {
  let changed = false;
  let st = s;
  // 固定排程：時間到就開一件新的
  for (const r of st.recurring) {
    if (!r.on || r.next > now) continue;
    // 上一次還沒做完（例如還在等你同意）：這次先跳過，不要每天堆一件一樣的
    const open = st.tasks.find((t) => t.from === r.id && !["done", "cancelled"].includes(t.state));
    // 先開好、排在這個時間的就是這一次（示範的「新品群發」下午就先寫好文案）：不是跳過，也不用再開一件
    if (open && open.steps.some((x) => x.notBefore && Math.floor(x.notBefore / MIN) === Math.floor(r.next / MIN))) {
      st = { ...st, recurring: st.recurring.map((x) => (x.id === r.id ? { ...x, next: nextRun(r.rule, now) } : x)) };
      changed = true;
      continue;
    }
    if (open) {
      st = withFeed({ ...st, recurring: st.recurring.map((x) => (x.id === r.id ? { ...x, next: nextRun(r.rule, now), skipped: (x.skipped || 0) + 1 } : x)) }, "info", `「${r.title}」上一次還沒做完，這次先跳過`, open.id);
      changed = true;
      continue;
    }
    // 開的那一刻才排、才套技能：排程訂好之後才存的技能也算數。技能給的時間（例：群發一律 20:10）要留著，期限跟著往後
    const p = planTask(r.text, { skills: st.skills, modulesOn: st.modulesOn, now, window: st.settings.window });
    const held = Math.max(0, ...p.steps.map((x) => x.notBefore || 0));
    const task = { id: uid("t"), kind: "scheduled", title: r.title, raw: r.text, at: now, due: Math.max(now + Math.max(HOUR, p.minutes * 2 * MIN), held ? held + HOUR : 0), priority: p.priority,
      steps: p.steps, state: "queued", applied: p.applied, why: p.why, recur: { ...r.rule, text: r.cron }, from: r.id };
    st = withFeed({ ...st, tasks: [task, ...st.tasks], recurring: st.recurring.map((x) => (x.id === r.id ? { ...x, next: nextRun(r.rule, now), last: now } : x)) }, "info", `固定排程開始：${r.title}`, task.id);
    changed = true;
  }
  const busy = new Set();
  for (const t of st.tasks) if (!["draft", "cancelled", "paused"].includes(t.state)) for (const x of t.steps) if (x.state === "run" && x.end > now) busy.add(x.module);
  const order = st.tasks.filter((t) => !["draft", "cancelled", "paused", "done"].includes(t.state))
    .sort((a, b) => (LV[a.priority?.level] || 4) - (LV[b.priority?.level] || 4) || (a.due || Infinity) - (b.due || Infinity) || (a.at || 0) - (b.at || 0));
  const next = new Map();
  const notes = [];
  for (const t0 of order) {
    let t = t0, touched = false;
    for (let guard = 0; guard < 8; guard++) {
      let moved = false;                            // 這一輪有沒有哪一站做完（有的話再看一次，下一段可能可以馬上開始）
      for (const x of t.steps) if (x.state === "run" && !(x.end > now)) {
        t = mapStep(t, x.id, (y) => ({ ...y, state: "done", out: y.out || doneText(getModule(x.module), y.end || now, st.settings.window, y) }));
        busy.delete(x.module); touched = moved = true;
      }
      // 輪到的那一段：段裡的每一站彼此不用等，能開始的都開始（寫文案和做圖同時做）
      for (const i of activeOf(t.steps)) {
        const x = t.steps[i], mod = getModule(x.module);
        if (x.state !== "todo") continue;            // 正在做、等你同意、卡住：不動
        if (st.modulesOn[x.module] === false) continue;
        if (x.notBefore && x.notBefore > now) continue;
        if (mod?.out && !inWindow(now, st.settings.window)) continue;
        if (x.avoid?.length && earliestStart(x, now) > now) continue;      // 技能說這個時段不做：等時段過了
        if (x.gate && !x.approved) {
          t = mapStep(t, x.id, (y) => ({ ...y, state: "wait", since: now }));
          notes.push(["need", `等你同意：${t.title}（${x.gate.text}）`, t.id]);
          touched = true; continue;
        }
        if (busy.has(x.module)) continue;
        t = mapStep(t, x.id, (y) => ({ ...y, state: "run", start: now, end: now + (y.minutes || mod?.minutes || 10) * MIN }));
        busy.add(x.module); touched = true;
      }
      if (!moved) break;
    }
    if (touched) {
      const state = taskState(t);
      if (state === "done" && t.state !== "done") { t = { ...t, state: "done", doneAt: now }; notes.push(["done", `${t.steps.every(isJot) ? "記下來了" : "完成"}：${t.title}`, t.id]); }
      else if (state !== "done") t = { ...t, state: state === "queued" ? "queued" : state };
      next.set(t.id, t);
    }
  }
  if (next.size) {
    st = { ...st, tasks: st.tasks.map((t) => next.get(t.id) || t) };
    for (const [kind, text, id] of notes) st = withFeed(st, kind, text, id);
    changed = true;
  }
  return changed ? { ...prune(st), rev: (st.rev || 0) + 1 } : s;      // 沒變就回原本那一份（呼叫的人用 === 判斷）
}

/** 做完、取消的事只留最近 KEEP_FINISHED 件，放久了才不會越積越多 */
export const KEEP_FINISHED = 24;
function prune(st) {
  const fin = st.tasks.filter((t) => t.state === "done" || t.state === "cancelled");
  if (fin.length <= KEEP_FINISHED) return st;
  const when = (t) => t.doneAt || t.at || 0;
  const drop = new Set(fin.sort((a, b) => when(b) - when(a)).slice(KEEP_FINISHED).map((t) => t.id));
  return { ...st, tasks: st.tasks.filter((t) => !drop.has(t.id)) };
}

/**
 * 示範時間往前走 ms 毫秒（一分鐘一分鐘走，每件事會一站一站往前）。
 * 只有時間在走的時候不會讓畫面整個重畫（rev 不變）。
 */
export function tick(ms) {
  let s = S();
  const from = s.clock || Date.now();
  const to = from + Math.min(Math.max(0, ms), 30 * DAY);       // 一次最多走 30 天
  let t = from, any = false;
  while (t < to) {
    t = Math.min(to, t + MIN);
    const base = { ...s, clock: t };
    const n = advance(base, t);
    if (n !== base) any = true;
    s = n;
  }
  desk.set(any ? retime(s) : s);
  return any;
}

let timer = null;
/** 開始自動走（只在瀏覽器裡用）：每秒走 settings.speed 秒的示範時間。real＝跟著真的時間走（正式版） */
export function startClock({ real = false } = {}) {
  if (timer || typeof setInterval === "undefined") return;
  timer = setInterval(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (real) syncClock(); else if (S().playing) tick((S().settings.speed || 30) * 1000);
  }, 1000);
}
export function stopClock() { if (timer) { clearInterval(timer); timer = null; } }

/** 打開調度台時：示範時間落後真實時間就補上（離開的這段時間事情照樣有在做） */
export function syncClock(now = Date.now()) {
  const c = S().clock;
  if (!c) { desk.set({ clock: now }); return; }
  if (c < now) tick(Math.min(now - c, 12 * HOUR));
  if ((S().clock || 0) < now) desk.set({ clock: now });
}

/* ---------- 示範資料 ---------- */

const SEED_SKILLS = [
  "全部同意不要再問我，只有付款、下單、群發、刪檔、把廠商原檔外傳這類不能反悔的才問",
  "以後宣傳圖都先給我看過再發",
  "以後群發一律晚上八點十分",
  "以後貼文都要標題自己一行、重點一行一個",
  "以後給客人看的金額一律只寫新台幣",
  "以後商品標現貨都要寫清楚是日本還是韓國",
];
const SEED_RECUR = [
  ["更新匯率", "每天早上9:15更新匯率報表"],
  ["新品群發", "每天晚上20:10把今天的新品群發給客人"],
  ["定期宣傳", "每週二、五中午12:00寫文案做宣傳圖發到 FB 和 IG"],
  ["早上海巡", "每天早上9:00海巡找客源"],
  ["結單倒數圖", "每天下午18:00做結單倒數圖發到 IG"],
];

export function seedDesk(now = Date.now()) {
  if (S().seeded) return false;
  const skills = SEED_SKILLS.map((raw, i) => ({ id: "k" + (i + 1), ...detectSkill(raw), at: now - (20 - i * 3) * DAY, seq: i + 1, on: true, uses: [41, 12, 18, 23, 57, 30][i] })).filter((k) => k.then);
  if (skills[0]) skills[0].name = "全部同意，不能反悔的才問";
  const modulesOn = Object.fromEntries(MODULES.map((m) => [m.id, true]));
  const mk = (text, ago, patch) => {
    const at = now - ago;
    const p = planTask(text, { skills, modulesOn, now: at });
    const t = { id: uid("t"), kind: p.kind, title: p.title, raw: text, at, due: p.due, priority: p.priority, steps: p.steps, state: "queued", applied: p.applied, why: p.why, recur: p.recur };
    return patch ? patch(t) : t;
  };
  const late = new Date(now).getHours() >= 18;      // 晚上才打開的話，示範任務的期限改成明天
  const doneStep = (x, endAgo) => ({ ...x, state: "done", start: now - endAgo - x.minutes * MIN, end: now - endAgo, out: doneText(getModule(x.module), now - endAgo) });
  const tasks = [
    mk(`${late ? "明天中午前" : "今天晚上八點前"}把這週新品的宣傳圖發到 FB 和 IG`, 70 * MIN, (t) => ({ ...t, state: "waiting",
      steps: t.steps.map((x, i, a) => (i < a.length - 1 ? doneStep(x, (a.length - 1 - i) * 22 * MIN) : { ...x, state: "wait", since: now - 18 * MIN })) })),
    mk("客人在催了，馬上查小安那張訂單到哪了然後回覆客人", 6 * MIN, (t) => ({ ...t, state: "running",
      steps: t.steps.map((x, i) => (i === 0 ? { ...x, state: "run", start: now - 4 * MIN, end: now + 2 * MIN } : x)) })),
    mk("對一下今天的匯款，沒對上的列給我", 3 * MIN),
    mk("找廠商確認後叫貨：湊單滿了的那一組", 3 * HOUR, (t) => ({ ...t, state: "waiting",
      steps: t.steps.map((x, i, a) => (i < a.length - 1 ? doneStep(x, 40 * MIN) : { ...x, state: "wait", since: now - 35 * MIN })) })),
    mk("貨到了，點貨然後建立寄件單", 2 * HOUR, (t) => ({ ...t, state: "stuck",
      steps: t.steps.map((x, i) => (i === 0 ? { ...x, state: "stuck", why: "箱數跟叫貨單對不上，少 1 箱", start: now - 50 * MIN } : x)) })),
    mk("整理上個月的營收報表", 5 * HOUR, (t) => ({ ...t, state: "done", doneAt: now - 4 * HOUR, steps: t.steps.map((x) => doneStep(x, 4 * HOUR)) })),
  ];
  const recurring = SEED_RECUR.map(([title, text], i) => {
    const p = planTask(text, { skills, modulesOn, now });
    return { id: "r" + (i + 1), title, text, cron: p.recur?.text || "每天 09:00", rule: p.recur || { kind: "daily", at: "09:00" }, modules: p.steps.map((x) => x.module), on: true, next: nextRun(p.recur || { kind: "daily", at: "09:00" }, now) };
  });
  // 今天已經跑過、正在跑的固定排程
  const h = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  const sched = (r, patch) => {
    const p = planTask(r.text, { skills, modulesOn, now });
    const t = { id: uid("t"), kind: "scheduled", title: r.title, raw: r.text, at: now - HOUR, due: now + 2 * HOUR, priority: p.priority, steps: p.steps, state: "queued",
      applied: p.applied, why: p.why, recur: { ...r.rule, text: r.cron }, from: r.id };
    return patch(t);
  };
  if (h >= 9.5) tasks.push(sched(recurring[0], (t) => ({ ...t, state: "done", doneAt: now - Math.round((h - 9.5) * HOUR), steps: t.steps.map((x) => doneStep(x, Math.round((h - 9.5) * HOUR))) })));
  tasks.push(sched(recurring[3], (t) => ({ ...t, state: "running", steps: t.steps.map((x, i) => (i === 0 ? { ...x, state: "run", start: now - 25 * MIN, end: now + 15 * MIN } : x)) })));
  tasks.push(sched(recurring[1], (t) => ({ ...t, due: recurring[1].next + HOUR, steps: t.steps.map((x, i, a) => (i === a.length - 1 ? { ...x, notBefore: recurring[1].next } : x)) })));
  const feed = [
    { id: "f1", at: now - 4 * MIN, kind: "info", text: "收到：客人在催了，馬上查小安那張訂單…" },
    { id: "f2", at: now - 18 * MIN, kind: "need", text: "等你同意：這週新品的宣傳圖發到 FB 和 IG（發文）" },
    { id: "f3", at: now - 35 * MIN, kind: "need", text: "等你同意：叫貨（向廠商下單、付款）" },
    { id: "f4", at: now - 50 * MIN, kind: "stuck", text: "卡住了：點貨時箱數對不上，少 1 箱" },
    { id: "f5", at: now - 4 * HOUR, kind: "done", text: "完成：整理上個月的營收報表" },
  ];
  const first = { ...S(), tasks, skills, recurring, feed, modulesOn, clock: now, seeded: true, rev: 1 };
  desk.set(retime(advance(first, now)));       // 能開始的先開始（例如排隊中的對帳）
  return true;
}

/** 正式版第一次打開：從空的開始，不放示範的事。你交代的、學到的都是自己的 */
export function openDesk(now = Date.now()) {
  if (S().seeded) return false;
  desk.set({ ...S(), tasks: [], skills: [], recurring: [], feed: [], clock: now, playing: true, seeded: true, rev: 1 });
  return true;
}

/** 重設調度台的示範資料 */
export function resetDesk() { desk.reset(); }
