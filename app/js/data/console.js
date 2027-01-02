// ZOARÉ 調度台 — 狀態（任務、技能、模組開關、固定排程、動態）
// 注意：這個檔匯出的 store 叫 desk（不叫 console，免得跟瀏覽器的 console 打架）。
// 示範版：任務不會真的去發文、叫貨，只是照時間一站一站往前走，讓你看得到流程。
// 正式版（setReal）：真的是 Claude、ChatGPT、Grok、Muse 在做。時間到了不算做完，要它們自己回報（work.js 把回報放進來，rework）；
// 要先給你看的，等它準備好、或前面那幾站寫好了，才拿來問你。

import { createStore } from "../core/store.js";
import { toHant } from "../core/hant.js";
import { alikeOf, onDates, bansOn, putOff, onBan, missOf, doesOne, periodText, isOn, MODULES, ASKS, AUTO_NOTE, ruleNote, askName, asksOf, kindsOf, kindStateOf, unasked, saidFree, sayable, autoRule, learn, getModule, detectSkill, planTask, stepsFor, applySkills, earliestStart, doneText, schedule, lineUp, parseRecur, sameRule, recurJob, nextRun, matchModules, taskState, treeOf, isJot, bySelf, MIN, HOUR, DAY, sortSay, switchAuto, letAgain, leaveOut, handOf, handsOf, firstRun, pastBan, byTurn } from "./dispatch.js";
import { activeOf, beforeOf } from "./stages.js";
import { helpFor } from "./teamwork.js";
import { namedIn, matesByModule } from "./crew.js";

const INITIAL = {
  tasks: [],
  skills: [],
  modulesOn: Object.fromEntries(MODULES.map((m) => [m.id, true])),
  recurring: [],                 // [{ id, title, text, cron（白話）, rule, modules, on, next }]
  feed: [],                      // [{ id, at, kind, text, taskId? }]
  settings: { window: [9, 22], quiet: [22, 9], speed: 30, fix: true, go: true, daily: true, pace: "fit" },   // 對外發送的時段、安靜時段、示範快轉倍數、卡住時 bot 自己互相幫忙、交代完直接開始、沒交代的時候自己做每天的事、做多勤（daily.js）
  solved: {},                    // 哪一種問題解決過幾次（下次照著做，比較快）
  clock: 0,                      // 示範時間（毫秒）。快轉時會跑得比真實時間快
  playing: true,
  rev: 0,                        // 內容有變就 +1（只有時間在走不算），畫面用它判斷要不要重畫
  seeded: false,
};

const day = (t) => (Number.isFinite(t) && t > 0 ? t : undefined), KNOWN = ["ask", "auto", "time", "mute", "prefer", "note"], list = (x) => (Array.isArray(x) ? x : []);
/** 存下來的資料先整理：壞掉的一列、不認得的功能拿掉，剩下的照常打得開（不然一列壞掉，整個調度台都開不起來） */
const cleanDesk = (s) => ({ ...s,
  tasks: s.tasks.filter((t) => t?.id && Array.isArray(t.steps)).map((t) => ({ ...t, held: t.held && t.state === "paused" ? true : undefined, title: String(t.title || ""), steps: t.steps.filter((x) => x?.id && getModule(x.module)) })).filter((t) => t.steps.length),
  skills: s.skills.filter((k) => k?.id && KNOWN.includes(k.effect)).map((k) => ({ ...k, name: String(k.name || "沒有名字的技能"), when: String(k.when || "每次"), then: String(k.then || ""), raw: String(k.raw || ""), scope: list(k.scope).filter(getModule), from: day(k.from), until: day(k.until), held: day(k.held) })),
  recurring: s.recurring.filter((r) => r?.id && r.rule && typeof r.text === "string").map((r) => ({ ...r, modules: list(r.modules).filter(getModule) })),
  feed: s.feed.filter((x) => x?.id && typeof x.text === "string"),
});
export const desk = createStore("desk", INITIAL, { version: 4, clean: cleanDesk });
const S = () => desk.get();
const uid = (p = "t") => p + Math.random().toString(36).slice(2, 8);

/** 調度台現在的時間（示範時間） */
export const clockNow = () => S().clock || Date.now();

const withFeed = (s, kind, text, taskId, at = 0) => ({ ...s, feed: [{ id: uid("f"), at: at || s.clock || Date.now(), kind, text, taskId }, ...s.feed].slice(0, 60) });
/** 動態加一句（別的檔有事要說的時候用：例如自動開了專案） */
export const tell = (kind, text, taskId) => { const s = S(); desk.set({ ...withFeed(s, kind, text, taskId), rev: (s.rev || 0) + 1 }); };
const mapTask = (s, id, fn) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) });
/** 每天自動做的（round）：一種一天只留一句，做一次改一次，動態才不會被洗掉 */
const feedRound = (s, r, text, taskId) => { const day0 = dayStart(s.clock || Date.now()), n = withFeed({ ...s, feed: s.feed.filter((x) => !(x.round === r.id && x.at >= day0)) }, "round", text, taskId); return { ...n, feed: [{ ...n.feed[0], round: r.id }, ...n.feed.slice(1)] }; };
const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
const mapStep = (t, stepId, fn) => ({ ...t, steps: t.steps.map((x) => (x.id === stepId ? fn(x) : x)) });
const commit = (s) => desk.set({ ...retime(prune(s)), rev: (s.rev || 0) + 1 });

/** 重新排程：算每件事預計幾點做完，寫回任務上 */
function retime(s) {
  if (real) return s.tasks.some((t) => t.eta) ? { ...s, tasks: s.tasks.map(({ eta, ...t }) => t) } : s;      // 真的有 AI 在做：幾點好要看它們，不猜
  const now = s.clock || Date.now();
  const plan = schedule(s.tasks, { now, windows: { out: s.settings.window }, modulesOn: s.modulesOn, mates: matesByModule() });
  return { ...s, tasks: s.tasks.map((t) => (plan.eta[t.id] && t.eta !== plan.eta[t.id] ? { ...t, eta: plan.eta[t.id] } : t)) };
}

/** 現在的排程結果（時間軸、預計完成、會來不及的提醒） */
export const plan = () => (real ? lineUp : schedule)(S().tasks, { now: clockNow(), windows: { out: S().settings.window }, modulesOn: S().modulesOn, mates: matesByModule() });
export const reschedule = () => { commit(S()); return plan(); };

/* ---------- 正式版：真的有 AI 在做 ---------- */

let real = false, ready = null;
export const setReal = (on) => { real = !!on; };
export const isReal = () => real;
/** 輪到的那一站還沒有人領的時候寫什麼（work.js 說了算：「等 Claude 來領」「Muse 還沒接上」） */
export const setReady = (fn) => { ready = fn; };
/** 把一件事變成畫面要的樣子（taskView）時要知道的 */
export const viewCtx = (now = clockNow()) => ({ now, window: S().settings.window, modulesOn: S().modulesOn, skills: S().skills, ready: real ? ready : null });
/**
 * AI 回報的東西放進來：fn(現在的樣子, 幾個小工具) → 新的樣子，改完照規矩往前走一步再存。沒有變就不動、回傳 false。
 */
export function rework(fn, now = clockNow()) {
  const s0 = S(), s = fn(s0, { withFeed, feedRound }), n = advance(s.feed === s0.feed ? s : { ...s, feed: [...s.feed].sort((a, b) => b.at - a.at) }, now);
  if (n === s0) return false;
  commit(n);
  return true;
}
/** 固定排程某一次的代號：手機和分配表都這樣寫，AI 在你沒打開手機的時候做的，回來也對得上是哪一次 */
export const turnId = (r, at = r.next) => `${r.id}@${Math.floor(at / 1000).toString(36)}`;
/** 反過來：代號 → { row 哪一條, at 什麼時候 }；不是固定排程開的回傳 null */
export const turnOf = (id) => { const m = /^(.+)@([0-9a-z]{5,8})$/.exec(id || ""); return m && { row: m[1], at: parseInt(m[2], 36) * 1000 }; };
/** 固定排程開一次：那一刻才排、才套技能，排程訂好之後才存的技能也算數。技能給的時間（例：群發一律 20:10）要留著，期限跟著往後 */
export function turnTask(st, r, now, { id = uid("t"), bot = "", only = null } = {}) {
  const many = r.rule.kind === "often", p = planTask(r.text, { skills: st.skills, modulesOn: st.modulesOn, now, window: st.settings.window, named: many ? null : namedIn(r.text) });
  if (bot) for (const x of p.steps) x.bot = bot;
  if (only) p.steps = leaveOut(p.steps, only, r.text);      // 「每天海巡完發一篇」：海巡照做，文先不發
  const held = Math.max(0, ...p.steps.map((x) => x.notBefore || 0));
  return { id, kind: "scheduled", title: r.title, raw: r.text, at: now, due: Math.max(now + Math.max(HOUR, p.minutes * 2 * MIN), held ? held + HOUR : 0), priority: many ? { ...p.priority, level: "P4", urgent: false, important: false, reason: ROUND_WHY } : p.priority,
    steps: p.steps, state: "queued", applied: p.applied, why: p.why, recur: { ...r.rule, text: r.daily ? "每天自動做" : r.cron }, from: r.id, ...(many ? { round: ranToday(r, now) + 1 } : {}) };
}
/** 要送出去的那一站，前面已經寫好、做好了：那一份就是要給你看的，不用再叫人準備一次 */
const draftFrom = (t, i) => (["post", "blast"].includes(t.steps[i].module) ? t.steps.slice(0, i).filter((y) => y.state === "done" && ["copy", "poster"].includes(y.module)).map((y) => y.full || y.out).filter(Boolean).join("\n\n") : "");
export const showsFirst = (t, i) => ["post", "blast"].includes(t.steps[i].module) && !!t.steps[i].gate && !t.steps[i].approved && t.steps.slice(0, i).some((y) => ["copy", "poster"].includes(y.module));
/**
 * 真的會送出去、會花錢的那一下（你同意過的，或你說過不用問的）：領走了沒有回報，不知道送了沒，不能就這樣再叫人做一次。
 * 收不回來的（群發、付款、退款…）一次都不重來；其他的（發一篇文、回一個客人）同一家再領一次、叫它先看是不是已經送了，n＝第幾次領走。伺服器那一頭是 app-bots.js 的 lostFor
 */
const really = (x) => (x.gate ? !!x.approved : !!x.freed || (!!getModule(x.module)?.out && !x.back));
export const maybeSent = (x, n = 1) => really(x) && (!!(x.gate || x.freed)?.hard || n >= 2);
/** 真的在做的時候往前走一步。做完、卡住都等 AI 回報，這裡只管：太久沒回報的放出來、該給你看的拿出來、整件做完了收好 */
function stand(st, now) {
  const next = new Map(), notes = [], drop = new Set();
  for (const t0 of st.tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t0.state)) continue;
    if (t0.round && t0.steps.some((x) => x.state === "run" && !(x.lease > now) && !x.approved)) { drop.add(t0.id); continue; }      // 每天自動做的，領走了沒有回報：這一輪不算，下次再領
    let t = t0;
    for (let guard = 0; guard < 8; guard++) {
      let moved = false;
      for (const i of activeOf(t.steps)) {
        const x = t.steps[i];
        if (x.state === "run" && !(x.lease > now)) { if (!maybeSent(x, x.turn)) t = mapStep(t, x.id, putDown); continue; }      // 可能已經送出去的：等伺服器說沒有收到回報，才拿來問你（work.js 的 heard）
        if (x.state !== "todo" || st.modulesOn[x.module] === false) continue;
        if (bySelf(x, t)) {
          if (x.notBefore > now) continue;
          t = mapStep(t, x.id, (y) => ({ ...y, state: "done", start: now, end: now, out: doneText(getModule(x.module), now, st.settings.window, y) }));
          if (/^提醒你：/.test(x.text)) notes.push(["remind", x.text, t.id, now]);
          moved = true;
          continue;
        }
        const draft = x.gate && !x.approved ? x.draft || draftFrom(t, i) : "";
        if (draft) { t = mapStep(t, x.id, (y) => ({ ...y, state: "wait", since: now, draft })); notes.push(["need", `等你同意：${t.title}（${x.gate.text}）`, t.id, now]); }
      }
      if (!moved) break;
    }
    const state = taskState(t), end = state === "done" ? Math.max(0, ...t.steps.map((x) => x.end || 0)) || now : 0;
    if (state === t.state && t === t0) continue;
    if (state === "done") { t = { ...t, state, doneAt: end }; if (!t.round && !/^提醒你：/.test(t.steps[0]?.text)) notes.push(["done", `${t.steps.every(isJot) ? "記下來了" : "完成"}：${t.title}`, t.id, end]); } else t = { ...t, state };
    next.set(t.id, t);
  }
  if (!next.size && !drop.size) return st;
  let n = { ...st, tasks: st.tasks.filter((t) => !drop.has(t.id)).map((t) => next.get(t.id) || t) };
  for (const x of notes) n = withFeed(n, ...x);
  return notes.length ? { ...n, feed: [...n.feed].sort((a, b) => b.at - a.at) } : n;
}

/** 樹狀圖的資料 */
export const tree = () => treeOf(S(), viewCtx());

export const getTask = (id) => S().tasks.find((t) => t.id === id);
export const getSkill = (id) => S().skills.find((k) => k.id === id);

/* ---------- 交代一句話 ---------- */

/** 重新排過的站換一組代號（s1 → s1-2）：AI 照舊的說法做好的那一份，伺服器是用代號記的，才不會算在新的上面 */
const renew = (steps, n) => steps.map((x) => ({ ...x, id: `${x.id}-${n}` }));
/** 講錯人、講錯金額，改好重新做：還是同一件，不會變成兩件 */
function redone(t, h, s, now) {
  const p = planTask(h.text, { skills: s.skills, modulesOn: s.modulesOn, now, window: s.settings.window, named: namedIn(h.text) }), later = (x) => t.steps.find((o) => o.module === x.module)?.notBefore ?? x.notBefore, turn = real ? (t.redo || 1) + 1 : 0;
  return { ...t, title: p.title, raw: h.text, applied: p.applied, why: p.why, ...(turn ? { redo: turn } : {}), state: ["paused", "draft"].includes(t.state) && !t.beat ? t.state : "queued", beat: undefined, steps: (turn ? renew(p.steps, turn) : p.steps).map((x) => ({ ...x, ...(later(x) ? { notBefore: later(x) } : {}), ...(h.ok && x.gate ? { approved: true } : {}) })) };
}
/**
 * 交代一句話。可能同時產生：
 *   skills — 聽到「以後都…」自動存成的技能（已經存好、馬上生效：正在等你的，規則說不用問就直接做）
 *   task   — 一件要做的事，先是草稿（state: "draft"）。goesAlone 說可以的就直接開始（confirmPlan），不然等你按「照這樣做」
 *   recurring — 固定排程（「每天九點…」），也一樣
 *   back   — 復原用（undoRules）
 */
export function give(text, { asked = null, asJob = false, doubt = "", late = null } = {}) {
  const raw = toHant(text).trim();
  if (!raw) return { skills: [], task: null, plan: null, drop: [], auto: null, vague: [], stopped: [], missed: [] };
  const now = clockNow();
  // 一句一句拆開看（規則和要做的事用逗號連在一起說，也分得出來）
  const s0 = S(), { found, todo: jobs, asks, drop, auto, vague, stopped, missed } = sortSay(raw, { ...s0, now, late: asJob ? null : late }), todo = asJob ? [...jobs, ...asks] : jobs;      // 在問規矩的，他說了「這是要交代的事」才算一件事
  let s = s0;
  // 「取消群發」「全部停下來」：正在做的停下來（按「復原」會接著做）
  for (const h of stopped) s = h.how === "drop" ? withFeed({ ...s, tasks: s.tasks.filter((t) => t.id !== h.id) }, "info", `不做了：${h.title}`)
    : h.how === "go" ? withFeed(h.rid ? { ...s, recurring: s.recurring.map((r) => (r.id === h.rid ? { ...r, on: true, halted: undefined, ...turn(r, now) } : r)) } : mapTask(s, h.id, (t) => ({ ...t, state: "queued", held: undefined, beat: undefined, steps: h.ok ? t.steps.map((x) => (x.state !== "done" && x.gate && doesOne(x, h.ok) ? { ...x, approved: true } : x)) : t.steps })), "info", `接著做：${h.title}`, h.id)
    : h.how === "yes" ? withFeed(mapTask(s, h.id, (t) => ({ ...t, steps: t.steps.map((x) => (h.steps.includes(x.id) ? { ...x, approved: true, state: x.state === "wait" ? "todo" : x.state } : x)) })), "info", `你同意了：${h.title}`, h.id)
    : h.how === "fix" ? withFeed(mapTask(s, h.id, (t) => redone(t, h, s, now)), "info", `改好了：${h.name}`, h.id)
    : h.how === "move" ? withFeed(mapTask(s, h.id, (t) => laterOn(t, h)), "info", `改時間：${h.name}`, h.id)
    : h.how === "shift" ? withFeed({ ...s, recurring: s.recurring.map((r) => (r.id === h.rid ? { ...r, next: h.at } : r)) }, "info", `這一次改時間：${h.title}`)
    : h.how === "rule" ? withFeed({ ...s, recurring: s.recurring.map((r) => (r.id === h.rid ? { ...r, rule: h.rule, cron: h.rule.text, ...(r.daily ? { own: true } : { text: h.text, title: h.name, ...(h.mods?.length ? { modules: h.mods } : {}) }), miss: undefined, next: soonest(r, h.rule, now) } : r)) }, "info", `固定排程改了：${h.name}（${h.rule.text}）`)
    : h.how === "miss" ? withFeed({ ...s, recurring: s.recurring.map((r) => (r.id === h.rid ? { ...r, miss: [...(r.miss || []).filter((m) => m.until > now), { from: h.from, until: h.until, hold: h.hold }] } : r)) }, "info", `${h.day}那次${h.hold ? "先停著" : "不做"}：${h.title}`)
    : h.how === "ask" ? withFeed(mapTask(s, h.id, (t) => ({ ...t, raw: `${t.raw}，${h.say}`, steps: t.steps.map((x) => (x.state === "done" || !x.approved ? x : { ...x, approved: false })) })), "info", `會先問你：${h.title}`, h.id)
    : h.how === "skip" ? withFeed(mapTask(s, h.id, (t) => ({ ...t, steps: t.steps.filter((x) => !h.steps.includes(x.id)) })), "info", `不${h.what}了，其他照做：${h.title}`, h.id) : h.rid ? withFeed({ ...s, recurring: s.recurring.map((r) => (r.id === h.rid ? { ...r, on: false, halted: h.all } : r)) }, "info", `固定排程${h.all ? "先停著" : "先關掉"}：${h.title}`)
    : withFeed(mapTask(s, h.id, (t) => (h.how === "cancel" ? { ...t, state: "cancelled" } : halt(t, h.held, h.beat))), "info", `${h.once ? "這次不做了" : h.how === "cancel" ? "取消了" : h.held ? "先停著" : "停下來了"}：${h.title}`, h.id);
  // 「剛剛那句當我沒說」：關掉最近的那一條（技能裡看得到，要用再打開）｜「打開自動執行」：就是設定裡的那個開關
  for (const k of drop) s = withFeed({ ...s, skills: s.skills.map((x) => (x.id === k.id ? { ...x, on: false } : x)) }, "skill", `收回了：「${k.name}」`);
  if (auto !== null) s = withAuto(s, auto);
  const { skills, saved } = learn(s.skills, found, now, () => uid("k"));
  if (saved.length) s = { ...s, skills };
  for (const k of saved) if (!k.again) s = withFeed(s, "skill", `學到新技能：「${k.name}」`);
  // 規則存好就算數：還沒開始的站重新看一次要不要先問；已經在等你、規則說不用問了的，直接做
  if (drop.length || auto !== null || saved.some(aboutAsking) || stopped.some((h) => h.how === "ask")) { const n = regate(s); if (n !== s || n.tasks.some((t) => t.held)) s = advance(n, now); }
  if (saved.some(onFix) || stopped.some((h) => ["skip", "go", "yes", "fix"].includes(h.how))) s = advance(s, now);              // 「以後卡住都自己解決」：現在卡住的馬上有人去看
  const back = { ...mark(s0, s), ...(stopped.length ? { halt: { at: now, tasks: s0.tasks.filter((t) => stopped.some((h) => h.id === t.id)), recurring: s0.recurring.filter((r) => stopped.some((h) => h.rid === r.id)) } } : {}) };
  // 「以後每天九點都先對帳」這種：除了存技能，也是一件固定要做的事
  const recurText = found.find((k) => !k.avoid && !k.never && parseRecur(k.raw) && (k.effect === "time" || matchModules(k.raw).length))?.raw;
  const taskText = asked?.(todo.join("，")) ? "" : todo.join("，") || recurText || "";      // 「記住…，昨天的貼文在哪」：後面那句是在問你，不是一件事
  let task = null, p = null;
  if (taskText.length >= 3) {
    const alike = doubt ? { why: doubt, all: true } : alikeOf(taskText, s.tasks, now);      // doubt＝後面改了主意，怕連這件也不要了（mind.js）
    p = planTask(taskText, { skills: s.skills, modulesOn: s.modulesOn, now, window: s.settings.window, alike, named: namedIn(taskText) });
    task = { id: uid("t"), kind: p.kind, title: p.title, raw: taskText, at: now, due: p.due, priority: p.priority, steps: p.steps, state: "draft", ...(alike ? { alike } : {}),
      applied: p.applied, why: p.why, recur: p.recur, once: p.once, startAt: p.startAt };
    s = { ...s, tasks: [task, ...s.tasks.filter((t) => t.state !== "draft")] };
  }
  commit(s);
  return { skills: saved, skill: saved[0] || null, task: task ? getTask(task.id) : null, plan: p, back, drop, auto, vague, stopped, missed };
}
/** 交代完就直接開始嗎：平常都是（要先問你的事，做到那一步還是會停下來問）。設定裡關掉的話，先給你看分配方案、按「照這樣做」才開始 */
export const startsNow = () => S().settings.go !== false || !!autoRule(S().skills);
/** 這一件可以直接開始、不用按嗎。話裡有「以後都…」的一定可以；要用的功能關著的不行：做到那裡會停住，要你決定換人還是打開 */
export const goesAlone = (got) => !!got?.task && (startsNow() || got.skills.length > 0) && got.task.steps.every((x) => S().modulesOn[x.module] !== false);

/** 草稿 → 開始做。固定排程的會放進「固定排程」，到時間自動開一件新的（同一條已經有了就不重複加，回傳的 again 是 true） */
/** 交代的時候附的圖片（伺服器上的代號）：跟著這件事，派出去的時候一起給 */
export const attach = (taskId, pics) => { const s = S(); if (pics.length && s.tasks.some((t) => t.id === taskId)) commit(mapTask(s, taskId, (t) => ({ ...t, pics }))); };
export function confirmPlan(taskId) {
  const s0 = S(), r = begin(s0, taskId, clockNow());
  if (!r) return null;
  commit(r.recurring && r.recurring.rule.kind !== "often" ? r.s : advance(r.s, clockNow()));      // 一天好幾次的：馬上做第一輪
  return r.recurring ? { recurring: r.recurring, ...(r.again ? { again: true } : {}), ...(r.was ? { was: r.was } : {}) } : { task: getTask(taskId) };
}
/** 一天好幾次的、做同一件事的那一條：「每 30 分鐘海巡一次」要改的是本來就在做的海巡。沒有就是 undefined */
export const twinOf = (rows, rule, mods) => (rule?.kind === "often" ? (rows || []).find((x) => x.rule.kind === "often" && [...x.modules].sort().join() === [...mods].sort().join()) : undefined);
/** 改了多久一次：一天好幾次的，從上一次做完開始算（剛做完的不用馬上再做一次）；其他的照平常算 */
const soonest = (r, rule, now) => firstRun(rule, rule.kind === "often" && r.last ? Math.max(now, r.last + rule.every * MIN) : now);
/** 草稿開始做之後的樣子（還沒存） */
function begin(s0, taskId, now) {
  const t = s0.tasks.find((x) => x.id === taskId);
  if (!t || t.state !== "draft") return null;
  if (t.recur) {
    // 「每 30 分鐘海巡一次」：每天自動做的事裡本來就有海巡，只改多久一次，不會變成兩個人在巡
    const same = twinOf(s0.recurring, t.recur, t.steps.map((y) => y.module));
    if (same && !(same.on && same.own && sameRule(same.rule, t.recur))) {
      const next = { ...same, on: true, over: undefined, halted: undefined, rule: t.recur, cron: t.recur.text, own: true, lean: undefined, next: soonest(same, t.recur, now) };
      return { again: true, was: same, recurring: next, s: withFeed({ ...s0, recurring: s0.recurring.map((x) => (x.id === same.id ? next : x)), tasks: s0.tasks.filter((x) => x.id !== taskId) }, "info", `「${same.title}」改成${t.recur.text}做一次`) };
    }
    // 一模一樣的固定排程已經有了：不再加一條（不然每天會開兩件一樣的），關著的話幫你打開
    const old = s0.recurring.find((x) => sameRule(x.rule, t.recur) && recurJob(x.text) === recurJob(t.raw)), tasks = s0.tasks.filter((x) => x.id !== taskId);
    if (old) {
      const back = { ...old, on: true, ...(old.on ? {} : again(old, now)) };
      return { again: true, recurring: back, s: withFeed({ ...s0, recurring: s0.recurring.map((x) => (x.id === old.id ? back : x)), tasks }, "info", `固定排程裡本來就有「${old.title}」（${old.cron}），沒有再加一條${old.on ? "" : "，幫你重新打開了"}`) };
    }
    const r = { id: uid("r"), title: t.title, text: t.raw, cron: t.recur.text, rule: t.recur, modules: t.steps.map((x) => x.module), on: true, at: now, next: firstRun(t.recur, now), ...(t.recur.kind === "often" ? { own: true } : {}) };
    return { recurring: r, s: withFeed({ ...s0, recurring: [r, ...s0.recurring], tasks }, "info", `排進固定排程：${r.title}（${r.cron.replace(/（(.+)）$/, "，$1")}）`) };
  }
  const s = withFeed(mapTask(s0, taskId, (x) => ({ ...x, state: "queued", at: now })), "info", `收到：${t.title}`, taskId);
  return { s: { ...s, skills: s.skills.map((k) => (t.applied?.includes(k.id) ? { ...k, uses: (k.uses || 0) + 1 } : k)) } };
}
/** 不要這個草稿了 */
export const discard = (taskId) => commit({ ...S(), tasks: S().tasks.filter((t) => !(t.id === taskId && t.state === "draft")) });

/* ---------- 你的決定：同意、退回、暫停、取消、調整 ---------- */

/** 同意這一站，馬上開始做 */
export function approve(taskId, stepId) { approveAll([{ taskId, stepId }]); }
/** 好幾件一起同意。回傳復原用的（undoRules） */
export function approveAll(list) {
  const s0 = S();
  let s = s0;
  for (const { taskId, stepId } of list) {
    s = mapTask(s, taskId, (t) => mapStep(t, stepId, (x) => ({ ...x, approved: true, state: x.state === "wait" ? "todo" : x.state })));
    const t = s.tasks.find((x) => x.id === taskId);
    if (t) s = withFeed(s, "info", `你同意了：${t.title}`, taskId);
  }
  s = advance(s, s.clock || Date.now());
  const back = mark(s0, s);
  commit(s);
  return back;
}

/* ---------- 「以後都同意」「自動執行」：規則一變，馬上算數 ---------- */

const aboutAsking = (k) => k.effect === "ask" || k.effect === "auto" || !!k.free;
const seqOf = (s) => s.skills.reduce((n, k) => Math.max(n, k.seq || 0), 0) + 1;

/**
 * 規則變了：每一站重新看一次要不要先問你。做完的不動，你親自同意過的也不動；時間和做法的備註不動。
 *   正在等你、規則說不用問了的 → 回到「還沒做」，接著就會開始
 *   因為不用問才開始、現在又要先問的 → 停下來，再等你（真的有 AI 領走了的，已經叫它去做了：這一次讓它做完，下一次才照新的）
 *   卡住的、別的 bot 正在幫忙的 → 先記著，弄好了照新的規則走
 * 沒有東西變就回傳原本那一份。
 */
function regate(s) {
  const now = s.clock || Date.now();
  let any = false;
  const tasks = s.tasks.map((t) => {
    if (["done", "cancelled"].includes(t.state) || t.steps.every((x) => x.state === "done")) return t;
    const fresh = stepsFor(t.steps.map((x) => x.module), t.raw || ""), got = applySkills(fresh, s.skills, t.raw || "", { now, start: t.startAt, alike: t.alike });
    let moved = false;
    const steps = t.steps.map((x, i) => {
      if (x.asked && x.state === "wait" && !x.firm && !risky(x.draft) && kindsOf(x).every((k) => goesFree(k, s))) { moved = true; return { ...x, state: "todo", approved: true }; }      // AI 自己拿來問你的：這一種說過以後都同意了。說過了它還是特地來問的（firm）、講到錢的，要你自己看過
      if (x.state === "done" || x.asked || (x.state === "run" && !x.fix && !x.freed) || (real && x.state === "run" && x.lease > now)) return x;
      const f = fresh[i];
      const own = !x.note || ruleNote(x.note), told = own && x.note !== f.note && (ruleNote(x.note) || ruleNote(f.note));      // 備註跟著規矩改；你自己交代的不動
      if (!told && JSON.stringify([x.gate, x.freed]) === JSON.stringify([f.gate, f.freed])) return x;
      moved = true;
      const next = { ...x, gate: f.gate, freed: f.freed };
      if (x.approved && f.gate && f.gate.text !== x.gate?.text) next.approved = false;      // 上次的同意只算原本那件事
      if (x.state === "wait" && !f.gate) { next.state = "todo"; delete next.since; }
      if (x.state === "run" && !x.fix && f.gate && !next.approved) { next.state = "wait"; next.since = now; delete next.start; delete next.end; }
      if (told) next.note = f.note;
      for (const key of ["gate", "freed", "note"]) if (next[key] === undefined) delete next[key];
      return next;
    });
    if (!moved) return t;
    any = true;
    const n = { ...t, steps, applied: got.applied };
    return ["draft", "paused"].includes(t.state) ? n : { ...n, state: taskState(n) };
  });
  return any ? { ...s, tasks } : s;
}

/** 記下這次改了什麼（哪幾條規則、哪幾站因此不等了、哪幾件草稿因此開始了），按「復原」用 */
function mark(before, after) {
  const was = new Map(before.skills.map((k) => [k.id, k])), now = new Map(after.skills.map((k) => [k.id, k])), task = new Map(after.tasks.map((t) => [t.id, t]));
  const rules = [...new Set([...was.keys(), ...now.keys()])].filter((id) => was.get(id) !== now.get(id)).map((id) => ({ id, was: was.get(id) || null }));
  const steps = [];
  for (const t of before.tasks) for (const x of t.steps) {
    if (x.state !== "wait") continue;
    const y = task.get(t.id)?.steps.find((z) => z.id === x.id);
    if (y && y.state !== "wait") steps.push({ taskId: t.id, stepId: x.id, gate: x.gate, since: x.since });
  }
  const had = new Set(before.recurring.map((r) => r.id));
  const begun = before.tasks.filter((t) => t.state === "draft" && task.get(t.id)?.state !== "draft").map((t) => ({ task: t, recurring: after.recurring.find((r) => !had.has(r.id) && r.text === t.raw)?.id || "" }));
  const woke = before.tasks.filter((t) => t.held && task.get(t.id) && task.get(t.id).state !== "paused").map((t) => t.id);      // 等日子過的，因為這次改規矩接著做了
  return { rules, steps, begun, woke };
}
/** 原本在做、現在停下來等你的有幾站 */
const stoppedIn = (before, after) => after.tasks.reduce((n, t) => { const old = before.tasks.find((u) => u.id === t.id); return n + t.steps.filter((x) => x.state === "wait" && old?.steps.some((y) => y.id === x.id && y.state === "run")).length; }, 0);
/** 復原：規則變回原本的樣子；因此開始做、還沒做完的停下來，再等你。已經做完的收不回來。回傳有幾站停下來了 */
export function undoRules(back) {
  if (!back) return 0;
  const s0 = S();
  let s = s0;
  if (back.rules.length) {
    const gone = new Map(back.rules.map((r) => [r.id, r.was]));
    const skills = s.skills.filter((k) => !gone.has(k.id) || gone.get(k.id)).map((k) => gone.get(k.id) || k);
    for (const r of back.rules) if (r.was && !skills.some((k) => k.id === r.id)) skills.unshift(r.was);
    s = withFeed({ ...s, skills }, "skill", "改回來了：規矩照原本的");
  }
  const waits = (st) => st.tasks.reduce((n, t) => n + t.steps.filter((x) => x.state === "wait").length, 0);
  for (const b of back.steps) s = mapTask(s, b.taskId, (t) => {
    const x = t.steps.find((y) => y.id === b.stepId);
    if (!x || ["done", "cancelled"].includes(t.state) || !["run", "todo"].includes(x.state)) return t;
    const y = { ...x, state: "wait", approved: false, gate: b.gate, since: b.since };
    for (const key of ["start", "end", "freed", "fix"]) delete y[key];
    if (y.note === AUTO_NOTE) delete y.note;
    return { ...t, ...(t.state === "paused" ? {} : { state: "waiting" }), steps: t.steps.map((z) => (z.id === y.id ? y : z)) };
  });
  // 草稿因此自己開始的：放回草稿，等你按（已經做完的就留著）
  for (const { task, recurring } of back.begun || []) {
    const t = s.tasks.find((x) => x.id === task.id);
    if (t ? ["done", "cancelled"].includes(t.state) : !recurring) continue;
    s = { ...s, recurring: s.recurring.filter((r) => r.id !== recurring), tasks: t ? s.tasks.map((x) => (x.id === task.id ? task : x)) : [task, ...s.tasks] };
  }
  for (const id of back.woke || []) if (!back.halt?.tasks.some((t) => t.id === id)) s = mapTask(s, id, (t) => (["done", "cancelled", "paused"].includes(t.state) ? t : halt(t, true)));
  // 叫停的接著做：做到一半的那一站，照原本還剩多久繼續
  if (back.halt) {
    const now = clockNow(), late = now - back.halt.at, old = new Map(back.halt.tasks.map((t) => [t.id, { ...t, steps: t.steps.map((x) => (x.state === "run" ? { ...x, start: x.start + late, end: x.end + late } : x)) }]));
    // 少做一站的：把那一站放回原本的位置；改過時間的、你說「可以」才放行的：那一站照原本的樣子。其他站做到哪就到哪
    const put = (t, was) => {
      if (t.redo !== was.redo) return was;      // 改過說法、站的代號都換過了：整件照原本的
      const have = new Map(t.steps.map((x) => [x.id, x])), kept = (x) => { const y = have.get(x.id); return y && (y.state === "done" || (!y.approved === !x.approved && y.notBefore === x.notBefore)) ? y : null; }, later = ["raw", "title", "startAt", "due"].some((k) => t[k] !== was[k]);
      if (!later && was.steps.every(kept)) return t;
      const n = { ...t, raw: was.raw, title: was.title, startAt: was.startAt, due: was.due, state: "queued", steps: [...was.steps.map((x) => kept(x) || (have.has(x.id) ? x : { ...x, state: "todo", start: undefined, end: undefined })), ...t.steps.filter((x) => !was.steps.some((y) => y.id === x.id))] };
      return { ...n, state: taskState(n) };
    };
    s = { ...s, tasks: s.tasks.map((t) => (!old.has(t.id) || t.state === "done" ? t : ["paused", "cancelled"].includes(t.state) ? old.get(t.id) : old.get(t.id).state === "paused" ? halt(t, old.get(t.id).held) : put(t, old.get(t.id)))), recurring: s.recurring.map((r) => back.halt.recurring.find((x) => x.id === r.id) || r) };
    s = { ...s, tasks: [...back.halt.tasks.filter((t) => !s.tasks.some((x) => x.id === t.id || (t.state === "draft" && x.state === "draft"))), ...s.tasks] };
  }
  s = regate(s);
  const n = Math.max(0, waits(s) - waits(s0));
  commit(advance(s, s.clock || Date.now()));
  return n;
}

/** 一種事一條的開關（id 是 kind-發文 這種）：按「以後都同意」、在設定頁切換，都是改這一條 */
function kindRule(s, kind, effect) {
  const a = ASKS.find((x) => x.id === kind), id = `kind-${kind}`, old = s.skills.find((k) => k.id === id), auto = effect === "auto";
  const rule = { id, name: `${askName(kind)}：${auto ? "以後都同意" : "先問我"}`, when: "每次", then: auto ? "直接做，不用問我" : "做之前先問我", scope: a ? a.home : [kind], effect, kinds: [kind],
    raw: a ? a[effect] : `以後${askName(kind)}都${auto ? "直接做，不用問我" : "先問我"}`, at: s.clock || Date.now(), seq: seqOf(s), on: true, uses: old?.uses || 0, by: "tap" };
  return { ...s, skills: letAgain([rule, ...s.skills.filter((k) => k.id !== id)], rule) };
}

/**
 * 「以後都同意」：這一站馬上做；從現在起同一種事都直接做，不再問你。已經在等你的、同一種的，也一起放行。
 * 沒給是哪一站：這件事裡現在等你的全部都算。
 * 剛剛讓它停下來的那條「先問我」如果只管這幾種事，就關掉（技能裡看得到，要用再打開）；還管別的事的留著，只有這幾種不再問。
 * 回傳 { names: 哪幾種事, more: 還一起放行了幾件, off: 關掉的技能, back: 復原用 }
 */
export function agreeAlways(taskId, stepId) {
  const s0 = S(), now = clockNow(), mine = (getTask(taskId)?.steps || []).filter((x) => x.gate && (stepId ? x.id === stepId : x.state === "wait"));
  if (!mine.length) return null;
  const kinds = [...new Set(mine.flatMap(kindsOf))];
  const off = [...new Set(mine.map((x) => x.gate.skill).filter(Boolean))].map(getSkill).filter((k) => k?.effect === "ask" && !k.kinds && asksOf(k).every((x) => kinds.includes(x)));
  let s = off.length ? { ...s0, skills: s0.skills.map((k) => (off.includes(k) ? { ...k, on: false } : k)) } : s0;
  for (const kind of kinds) s = kindRule(s, kind, "auto");
  s = { ...s, skills: s.skills.map((k) => (kinds.some((kind) => k.id === `kind-${kind}`) ? { ...k, uses: (k.uses || 0) + 1 } : k)) };
  s = withFeed(s, "skill", `以後「${kinds.map(askName).join("、")}」都直接做，不再問你`, taskId);
  // 你點的這一件是你親自同意的，排第一個先做；其他在等的再照新的規則放行
  s = advance(mapTask(s, taskId, (u) => ({ ...u, steps: u.steps.map((y) => (y.state === "wait" && mine.some((x) => x.id === y.id) ? { ...y, state: "todo", approved: true } : y)) })), now);
  s = advance(regate(s), now);
  const back = mark(s0, s);
  commit(s);
  return { names: kinds.map(askName), more: Math.max(0, back.steps.length - mine.length), off, back };
}

/** 設定頁的開關：這一種事直接做（true）還是先問我（false）。本來就是那樣的，不多存一條 */
export function setAsk(kind, auto) {
  const s0 = S(), rest = { ...s0, skills: s0.skills.filter((k) => k.id !== `kind-${kind}`) }, plain = kindStateOf(rest.skills, kind);
  return change(plain.auto === auto && !plain.except.length ? rest : kindRule(s0, kind, auto ? "auto" : "ask"));
}
/** 規則換成這一份，馬上算數：放行的開始做，又要先問的停下來。回傳復原用的（undoRules）；stopped＝有幾站停下來再等你 */
function change(next) {
  const s0 = S(), s = advance(regate(next), clockNow()), back = { ...mark(s0, s), stopped: stoppedIn(s0, s) };
  commit(s);
  return back;
}

/** 這一種事說過「以後都同意」「直接做」了嗎（本來就不用問的不算：那是沒說過，不是說可以）。真的有人在做的時候才用得到 */
export const goesFree = (kind, s = S()) => saidFree(s.skills, kind);
/** 要送出去的這一份，講到付錢、退錢、下單、刪東西：不管說過什麼「以後都」，都要你自己看過才算 */
const RISKY = /付款|付錢|匯款|轉帳|下單|退款|退錢|退費|刪除|刪掉|退\s*(?:NT\$|\$)?\s*[\d,，]+/;
export const risky = (draft) => RISKY.test(toHant(draft || ""));
/** 這一站不能用講的同意，一定要看過再按：花錢、群發、刪檔、改網站、寄貨這種；AI 自己拿來問、裡面講到錢的也是 */
export const mustSee = (x) => !!x.gate?.hard || !kindsOf(x).every(sayable) || (!!x.asked && risky(x.draft));
/**
 * 照這句話做，有沒有「要看過再按」的事就這樣過去了。還沒動手，只是看（u＝say.js 的 understand）。
 *   yes    他用講的點頭的有幾件（「都可以」「可以退款」）
 *   kinds  哪幾種事會因為這句話不用他看過：點頭的那幾件是什麼事，加上新的規矩放行的（「以後退款都直接退」「打開自動執行」「把貨款付給阿明，不用問我」）
 */
export function slips(u, s = S()) {
  const now = s.clock || Date.now(), kinds = new Set(), add = (list) => { for (const k of list) kinds.add(k); };
  let yes = 0;
  for (const h of u.stopped) {
    const t = s.tasks.find((x) => x.id === h.id), plan = () => planTask(h.text, { skills: s.skills, modulesOn: s.modulesOn, now, window: s.settings.window }).steps;
    const nod = !t ? [] : h.how === "yes" ? t.steps.filter((x) => h.steps.includes(x.id)) : !h.ok ? [] : h.how === "go" ? t.steps.filter((x) => x.state !== "done" && x.gate && doesOne(x, h.ok)) : h.how === "fix" ? plan().filter((x) => x.gate) : [];
    const look = nod.filter(mustSee);
    if (!look.length) continue;
    yes += 1; add(look.flatMap((x) => { const own = kindsOf(x).filter((k) => !sayable(k)); return own.length ? own : ["cost"]; }));      // AI 自己拿來問的，講到錢：算花錢
  }
  // 規矩變了：用那幾條規矩自己說的話，每一種功能都試一次；正在等他點頭的每一站也照新的規矩看一次（跟 regate 一樣）
  const was = s.skills, after = u.after || was, rules = after.filter((k) => !was.includes(k)), gone = was.filter((k) => k.on !== false && !after.some((x) => x.id === k.id && x.on !== false));
  if (rules.length || gone.length) {
    const all = MODULES.map((m) => m.id), free = (k) => saidFree(after, k);
    add(ASKS.filter((a) => a.hard && kindStateOf(after, a.id).auto && !kindStateOf(was, a.id).auto).map((a) => a.id));
    for (const k of [...rules, ...gone]) if (k.kinds !== "all" || !kinds.size) add(unasked(all, k.raw || "", was, after, { now, start: k.from || 0 }));      // 只管某個人、某個金額的：上面看不出來
    for (const t of s.tasks) {
      const at = ["done", "cancelled"].includes(t.state) ? [] : t.steps.map((x, i) => i).filter((i) => { const x = t.steps[i]; return x.state !== "done" && x.gate && !x.approved && mustSee(x); });
      if (!at.length) continue;
      const fresh = stepsFor(t.steps.map((x) => x.module), t.raw || "");
      applySkills(fresh, after, t.raw || "", { now, start: t.startAt, alike: t.alike });
      for (const i of at) { const x = t.steps[i], own = kindsOf(x).filter((k) => !sayable(k)); add(x.asked ? (own.every(free) ? own : []) : own.filter((k) => !kindsOf(fresh[i]).includes(k))); }
    }
  }
  if (u.task) add(unasked(u.task.steps.map((x) => x.module), u.task.raw, was, after, { now, start: u.task.startAt, said: true }));
  return { yes, kinds: [...kinds] };
}
/** 「自動執行」開著嗎：什麼都直接做，不問 */
export const isAuto = () => !!autoRule(S().skills);
const onFix = (k) => typeof k.fix === "boolean";
/**
 * 卡住的時候 bot 會不會自己互相幫忙：平常就是會。「自動執行」開著的時候一定會；
 * 說過「以後卡住都自己解決」「以後卡住先跟我說」的，照最後說的那一條；都沒說過，照設定頁的開關。
 */
export function fixesItself(s = S()) {
  if (autoRule(s.skills)) return true;
  const said = s.skills.filter((k) => k.on !== false && onFix(k)).sort((a, b) => (a.at || 0) - (b.at || 0) || (a.seq || 0) - (b.seq || 0)).pop();
  return said ? said.fix : s.settings.fix !== false;
}
/**
 * 真正的自動執行。開：從現在起全部直接做，之前說過的「先問我」都不算（之後再說的還是算）；正在等你的馬上開始。
 * 關：回到一種一種看。它也是一條技能，所以在技能裡看得到。回傳復原用的（undoRules）
 */
export function setAuto(on) { return change(withAuto(S(), on)); }
function withAuto(s0, on) {
  const now = s0.clock || Date.now();
  let s = withFeed({ ...s0, skills: switchAuto(s0.skills, on, now) }, "skill", on ? "打開「自動執行」：以後全部直接做，不再問你" : "關掉「自動執行」：照規則，該問的先問你");
  // 還停在「照這樣做」、等你按的那一件也直接開始（聽不出要交給誰的、要用的功能關著的，還是要你決定）
  if (on) for (const t of s.tasks.filter((x) => x.state === "draft" && matchModules(x.raw || "").length && x.steps.every((y) => s.modulesOn[y.module] !== false))) s = begin(s, t.id, now).s;
  return s;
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

/** 每天自動做的那一輪、拿來問你能不能送的（真的在做的時候才有）：那一輪已經過去了，退回就是這次不送，不會重做 */
const sentOnce = (t) => real && !!t?.round;
/**
 * 退回之後真的會發生什麼事（退回面板和提示照這個說，才不會說「會重做」其實沒有）：
 *   redo 請前面準備的那一站重做｜wait 前面沒有可以重做的站，這一站帶著你的意見、繼續等你同意｜again 第一站，自己照你的意見改好再問一次｜stop 第一站，整件先停著（「卡住時自己解決」關著的時候）
 */
export function rejectText(task, stepId) {
  if (sentOnce(task)) return { kind: "drop", body: "這一次就不送了。你說的話會記住，下一次照著做。", done: "已退回，這次不送" };
  const back = redoStep(task, stepId), name = back ? getModule(back.module)?.name : "";
  if (!back && fixesItself()) { const me = getModule(task?.steps.find((x) => x.id === stepId)?.module)?.name || ""; return { kind: "again", body: `「${me}」會照你的意見改，改好再拿來給你看。`, done: `已退回，「${me}」正在照你的意見改` }; }
  if (!back) return { kind: "stop", body: "這件事會先停下來，等你決定下一步。", done: "已退回，這件事先停著" };
  if (back.id === stepId) return { kind: "wait", body: `前面沒有可以重做的步驟，所以現在不會重做。你的意見會記在「${name}」上，它會繼續等你同意；你同意了，才照你的意見做。`, done: `已退回，意見記下來了，「${name}」還在等你同意` };
  return { kind: "redo", body: `會請「${name}」照你的意見重做，做好再拿來給你看。`, done: `已退回，「${name}」會重做` };
}

/** 退回：把前面準備的那一站打回去重做（附上你的意見）；已經送出去的站不會再做一次；第一站被退回就停在這裡等你處理 */
export function reject(taskId, stepId, why = "") {
  const note = toHant(why).trim().slice(0, 60);
  const redo = note ? `照你的意見重做：${note}` : "你退回了，重做一次", s0now = clockNow();
  let s = mapTask(S(), taskId, (t) => {
    const i = t.steps.findIndex((x) => x.id === stepId);
    if (i < 0) return t;
    if (sentOnce(t)) return { ...t, state: "cancelled", ...(note ? { heard: [...(t.heard || []), { at: s0now, text: note, module: t.steps[i].module }] } : {}) };
    const back = redoStep(t, stepId);
    const steps = t.steps.map((x, j) => {
      // 打回去重做的站：有要先問的，重做完要再問一次（上次的同意不算數）
      if (back && j !== i && x.id === back.id) return { ...x, state: "todo", start: undefined, end: undefined, out: undefined, full: undefined, draft: undefined, note: redo, ...(x.gate ? { approved: false } : {}) };
      // 跟它一起等的站（群發和發文同時等你）：還沒送出去的，內容重做好再一起問，不會拿舊的內容送出去
      if (back && j !== i && j > t.steps.indexOf(back) && x.gate && (x.state === "wait" || (x.state === "todo" && x.approved))) return { ...x, state: "todo", approved: false, draft: undefined };
      if (j === i && !back && real && fixesItself()) return { ...x, state: "todo", approved: false, draft: undefined, note: redo };      // 真的有人在做：帶著你的意見再排給它
      if (j === i) return !back ? { ...x, draft: undefined, state: "stuck", why: note ? `你退回了：${note}` : "你退回了", approved: false, tries: undefined } : { ...x, state: "todo", approved: false, draft: undefined, ...(back.id === x.id ? { note: redo } : {}) };
      return x;
    });
    // 你說的話留著：會記進那個專案的「學到的」，下次先照著做
    const heard = note ? [...(t.heard || []), { at: s0now, text: note, module: (back || t.steps[i]).module }] : t.heard;
    return { ...t, steps, ...(heard ? { heard } : {}) };
  });
  const t = s.tasks.find((x) => x.id === taskId);
  if (t) s = withFeed(s, "stuck", `你退回了：${t.title}${note ? `（${note}）` : ""}`, taskId);
  commit(advance(s, s.clock || Date.now()));
}

/** 卡住的站再試一次。more＝你補充的一句話（缺的東西、怎麼做），來做的那個 AI 看得到 */
export function retry(taskId, stepId, more = "") {
  const old = real && getTask(taskId);
  if (old?.round && !old.steps.find((y) => y.id === stepId)?.approved) { const x = old.steps.find((y) => y.id === stepId); commit({ ...S(), tasks: S().tasks.filter((t) => t.id !== taskId), recurring: S().recurring.map((r) => (r.id === old.from ? { ...r, r: x?.log || r.r } : r)) }); return; }      // 每天自動做的：那一輪收掉，下次照樣讓它來領
  const add = toHant(more).trim().slice(0, 200);
  const s = mapTask(S(), taskId, (t) => mapStep(t, stepId, (x) => ({ ...x, state: "todo", why: undefined, tries: undefined, tried: undefined, ask: undefined, soon: undefined, lost: undefined, turn: undefined, ...(real ? { r: x.log || x.r, ...(add ? { note: [x.note === AUTO_NOTE ? "" : x.note, `你補充的：${add}`].filter(Boolean).join("；") } : /^你退回了/.test(x.why || "") ? { note: x.why.replace(/^你退回了：?/, "照你的意見重做：").replace(/：$/, "") } : {}) } : {}) })));
  commit(advance(s, s.clock || Date.now()));
}
/** 領走了沒有回報、你看過其實已經送出去了：記成做好了，接著做後面的 */
export function alreadySent(taskId, stepId) {
  const now = clockNow();
  commit(advance(mapTask(S(), taskId, (t) => mapStep(t, stepId, (x) => { const { why, lost, turn, lease, tried, soon, ask, ...y } = x; return { ...y, state: "done", start: x.start || now, end: now, out: "你看過，已經送出去了", r: x.log || x.r }; })), now));
}
/** 正在做的先放下：回到還沒做；正在排除問題的，回到卡住的樣子（之後再找人幫）。真的有人在做的：它手上那一份不算了，再開始的時候重新派 */
const putDown = (x) => { const y = { ...x, state: x.fix ? "stuck" : "todo", start: undefined, end: undefined }; if (x.fix) { y.why = x.fix.why; delete y.fix; } delete y.lease; if (!y.pick) delete y.bot; return y; };
/** 這一站卡住了（正式接上 bot 之後，它們自己會回報；示範按鈕也走這裡）：開著「卡住時自己解決」就馬上找人幫 */
export function stuck(taskId, stepId, why) {
  const s = mapTask(S(), taskId, (t) => mapStep(t, stepId, (x) => { const y = { ...putDown(x), state: "stuck", why: String(why || "").trim().slice(0, 60) || "需要你看一下" }; if (x.fix) y.tries = [...(x.tries || []), x.fix.who]; return y; }));
  commit(advance(regate(s), s.clock || Date.now()));
}
/** 叫 bot 現在就互相幫忙解決這一站（總開關關著的時候，單獨按一次） */
export function helpNow(taskId, stepId) {
  const s = S(), t = getTask(taskId), x = t?.steps.find((y) => y.id === stepId);
  if (x?.state !== "stuck") return null;
  if (real) { commit(mapTask(s, taskId, (u) => mapStep(u, stepId, (y) => ({ ...y, ask: true, soon: true })))); return null; }      // 真的有人在做：排給別家的 AI，誰先來誰做
  const n = advance(mapTask(s, taskId, (u) => mapStep(u, stepId, (y) => ({ ...y, tries: undefined, ask: true }))), clockNow());
  commit(n);
  return getTask(taskId).steps.find((y) => y.id === stepId).fix || null;
}
/** 停下來：做到一半的那一站先放下。held＝碰到「這禮拜不要發文」這種，日子過了自己接著做（advance） */
const letGo = (x) => ({ ...putDown(x), ...(real && x.log ? { r: x.log } : {}) });
const halt = (t, held, beat) => ({ ...t, state: "paused", held: held || undefined, beat: beat || undefined, steps: t.steps.map((x) => (x.state === "run" ? letGo(x) : x)) });
/** 改到什麼時候才做：會送出去、會付錢的那幾站等到那時（沒有這種站，就是最後一站）；正在做的先放下 */
function laterOn(t, { at, whole, name }) {
  const left = t.steps.filter((x) => x.state !== "done"), outs = whole ? left : left.filter((x) => x.gate || x.freed || x.notBefore || getModule(x.module).out), wait = new Set((outs.length ? outs : left.slice(-1)).map((x) => x.id));
  const steps = t.steps.map((x) => { if (!wait.has(x.id)) return x; const y = { ...(x.state === "run" ? letGo(x) : x), notBefore: at }; if (y.state === "wait") { y.state = "todo"; delete y.since; } return y; }), six = new Date(at).setHours(18, 0, 0, 0);
  const n = { ...t, title: name || t.title, state: "queued", held: undefined, beat: undefined, startAt: at, due: six > at ? six : at + HOUR, steps };
  return { ...n, state: taskState(n) };
}
export function pause(taskId) {
  commit(mapTask(S(), taskId, (t) => halt(t)));
}
export function resume(taskId) {
  const s = mapTask(S(), taskId, (t) => ({ ...t, state: "queued", held: undefined, beat: undefined }));
  commit(advance(s, s.clock || Date.now()));
}
/** 取消這件事。回傳復原用的（undoRules）：接著做，已經做完的站不變 */
export function cancel(taskId) {
  const t = getTask(taskId);
  if (!t) return null;
  commit(withFeed(mapTask(S(), taskId, (x) => ({ ...x, state: "cancelled" })), "info", `取消了：${t.title}`));
  return { rules: [], steps: [], begun: [], stopped: 0, halt: { at: clockNow(), tasks: [t], recurring: [] } };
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
export function reassign(taskId, stepId, moduleId, botId = "") {
  const mod = getModule(moduleId);
  if (!mod) return;
  const who = botId ? { bot: botId, pick: true } : { bot: undefined, pick: undefined };      // 交給一個專案、Code；不寫就是負責那個功能的 bot
  const s0 = S(), now = s0.clock || Date.now();
  const s = mapTask(s0, taskId, (t) => {
    const i = t.steps.findIndex((x) => x.id === stepId);
    if (i < 0) return t;
    // 每天自動做的那一輪拿來問你的：要送的那一份留著，只換誰去送
    if (t.round && t.steps[i].asked && t.steps[i].state !== "done") return { ...t, steps: t.steps.map((x, j) => { if (j !== i) return x; const { ai, bot, pick, lease, lost, turn, why, tried, soon, ...y } = x; return { ...y, module: moduleId, ...(botId ? { bot: botId, pick: true } : {}), state: x.approved ? "todo" : "wait", r: x.log || x.r }; }) };
    // 用換過模組的順序重排一次、再套一次現在開著的技能（跟分配方案用同一段）
    const fresh = stepsFor(t.steps.map((x, j) => (j === i ? moduleId : x.module)), t.raw || "");
    fresh.forEach((f, j) => {
      // 你指定的開始時間留著；改派成會對外、要先問的站，也等到那個時間
      const old = t.steps[j];
      if (t.startAt > now && (old.notBefore >= t.startAt || (j === i && (f.gate || mod.out)))) f.notBefore = t.startAt;
    });
    const got = applySkills(fresh, s0.skills, t.raw || "", { now, start: t.startAt, alike: t.alike });
    const steps = t.steps.map((x, j) => {
      const f = fresh[j];
      let next;
      if (j === i) {
        const done = x.state === "done";
        next = { ...x, module: moduleId, ...who, text: done ? mod.does : f.text, minutes: mod.minutes, state: done ? "done" : "todo", why: undefined, approved: false,
          gate: f.gate, freed: f.freed, note: f.note, avoid: f.avoid, notBefore: f.notBefore, fix: undefined, tries: undefined, tried: undefined, soon: undefined, ask: undefined, asked: undefined, firm: undefined, draft: undefined, lease: undefined, lost: undefined, turn: undefined, ai: undefined, r: x.log || x.r };
        if (!done) { next.start = undefined; next.end = undefined; }
      } else {
        if (x.state === "done" || x.state === "run") return x;
        next = { ...x, avoid: f.avoid, note: REDO_NOTE.test(x.note || "") ? x.note : f.note };
        // 已經停下來等你的，就算技能算出來不用問，也不會自己跑掉
        next.gate = f.gate || (x.state === "wait" ? x.gate : undefined);
        next.freed = next.gate ? undefined : f.freed;
        // 上次的同意只算原本那件事：要你同意的內容變了，就要再問
        if (x.approved && (next.gate?.text !== x.gate?.text || !!next.gate?.hard !== !!x.gate?.hard)) next.approved = false;
        // 時間只會往後，不會因為別站改派就提早；已經等到時間的不再往後推
        if (!(x.notBefore <= now)) next.notBefore = Math.max(x.notBefore || 0, f.notBefore || 0) || undefined;
      }
      for (const key of ["gate", "freed", "note", "avoid", "notBefore", "fix", "tries", "soon", "ask", "asked", "firm", "draft", "lease", "lost", "turn", "ai", "r", "bot", "pick"]) if (next[key] === undefined) delete next[key];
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
    const on = (x) => x.state === "run" && (x.module === id || x.fix?.who === id);      // 正在幫別人的也放下，會另外找人
    s = { ...s, tasks: s.tasks.map((t) => (t.steps.some(on) ? { ...t, steps: t.steps.map((x) => (on(x) ? letGo(x) : x)) } : t)) };
  }
  commit(advance(s, s.clock || Date.now()));
}
/** 開或關一條技能，馬上算數。重新打開的，算是「現在說的」：後說的算數；還沒到的日子照舊（held 先記著），過了期限的才變成一直都算 */
export function toggleSkill(id) {
  const s = S(), now = clockNow(), ahead = (t) => (t > now ? t : undefined);
  return change({ ...s, skills: s.skills.map((k) => (k.id !== id ? k : isOn(k) ? { ...k, on: false, from: undefined, held: k.from }
    : { ...k, on: !ahead(k.held), at: now, seq: seqOf(s), from: ahead(k.held), until: ahead(k.until), held: undefined })) });
}
export function editSkill(id, patch) {
  const clean = {};
  if (patch.name != null) clean.name = toHant(patch.name).trim().slice(0, 24) || "沒有名字的技能";
  if (patch.then != null) clean.then = toHant(patch.then).trim().slice(0, 80);
  if (patch.when != null) clean.when = toHant(patch.when).trim().slice(0, 40) || "每次";
  if (patch.effect != null) clean.effect = patch.effect;
  if (patch.scope != null) clean.scope = patch.scope.filter((m) => getModule(m));
  if (patch.always) Object.assign(clean, { from: undefined, until: undefined, held: undefined }, getSkill(id)?.from ? { on: true } : {});      // 本來只管幾天的，改成一直都算
  const s = S(), old = getSkill(id);
  if (!old) return;
  // 改了「管哪些功能」：照你挑的算（hand），不再看原本那句話。只改「先問我／直接做」：管的事不變，只是換一種做法
  const moved = clean.scope != null && clean.scope.join() !== (old.scope || []).join(), turned = clean.effect != null && clean.effect !== old.effect, tap = Array.isArray(old.kinds) && old.by === "tap";
  if (turned && !moved && tap && clean.name === old.name) clean.name = `${old.kinds.map(askName).join("、")}：${clean.effect === "auto" ? "以後都同意" : "先問我"}`;
  change({ ...s, skills: s.skills.map((k) => {
    if (k.id !== id) return k;
    const n = { ...k, ...clean };
    if (!moved && !turned) return n;
    Object.assign(n, { at: clockNow(), seq: seqOf(s) }, moved || !k.kinds ? { hand: true } : {});
    for (const key of moved ? ["kinds", "except", "free", "fix"] : ["except", "free", "fix"]) delete n[key];
    return n;
  }) });
}
export const removeSkill = (id) => change({ ...S(), skills: S().skills.filter((k) => k.id !== id) });
/** 復原刪掉的技能 */
export const restoreSkill = (skill) => { if (skill && !getSkill(skill.id)) change({ ...S(), skills: [skill, ...S().skills] }); };
let pacer = null;
/** 一天好幾次的，現在隔多久做一次：看那個 AI 還剩多少用量（daily.js 說了算）。{ every 幾分鐘, stop 先不做, bot 這次換誰做 } */
export const setPacer = (fn) => { pacer = fn; };
export const gapOf = (r, now = clockNow()) => pacer?.(r, now) || { every: r.rule.every };
/** 今天做到第幾次 */
export const ranToday = (r, now = clockNow()) => (r.ran?.d === dayStart(now) ? r.ran.n : 0);

/** 固定排程的下一次。說好做到哪天的，過了那天就自己關掉（over） */
const turn = (r, now, until) => { const many = r.rule.kind === "often", next = until && many ? pastBan(r.rule, now, until) : nextRun(many ? { ...r.rule, every: gapOf(r, now).every } : r.rule, now); return next < Infinity ? { next } : { next: r.rule.until || now, on: false, over: true }; };
/** 再打開：已經過了說好的那天，就照原本的時間繼續做，不再有結束的日子 */
const again = (r, now) => { const { from, until, ...rule } = r.rule; return nextRun(r.rule, now) < Infinity ? { next: nextRun(r.rule, now), over: undefined } : { rule, cron: r.cron.replace(/（[^）]*(?:為止|開始)）$/, ""), next: nextRun(rule, now), over: undefined }; };
export function toggleRecurring(id) {
  const now = clockNow();
  const s = { ...S(), recurring: S().recurring.map((r) => (r.id === id ? { ...r, on: !r.on, halted: undefined, ...(r.on ? { next: r.next } : r.rule.kind === "often" ? { ...again(r, now), next: firstRun(r.rule, now) } : again(r, now)) } : r)) };
  commit(s.recurring.find((r) => r.id === id)?.rule.kind === "often" ? advance(s, now) : s);
}
/** 固定排程的一條，不等下一次，現在就做一次（「叫 QBI 去海巡」「現在做一次」）：開一件急的。一天好幾次的從現在重新算時間，不會剛做完又來一輪。回傳新開的那一件 */
export function nowOf(id, raw = "") {
  const now = clockNow(), s = S(), r = s.recurring.find((x) => x.id === id);
  if (!r) return null;
  const { round, recur, from, ...t } = turnTask(s, r, now);
  const task = { ...t, kind: "given", raw: raw || r.text, now: r.id, priority: { ...t.priority, level: "P3", urgent: true, important: false, manual: true, reason: "你說現在就做" } };
  const rows = r.rule.kind === "often" ? s.recurring.map((x) => (x.id === id ? { ...x, asked: now, next: Math.max(x.next, now + gapOf(r, now).every * MIN) } : x)) : s.recurring;
  commit(advance(withFeed({ ...s, tasks: [task, ...s.tasks], recurring: rows }, "info", `現在就做：${r.title}`, task.id), now));
  return getTask(task.id) || task;
}
/** 拿掉一個固定排程，回傳復原用的（restoreRecurring） */
export function removeRecurring(id) {
  const r = S().recurring.find((x) => x.id === id);
  if (r) commit({ ...S(), recurring: S().recurring.filter((x) => x.id !== id) });
  return r || null;
}
/** 改過多久一次的，換回原本那樣 */
export const putBack = (r) => commit({ ...S(), recurring: S().recurring.map((x) => (x.id === r.id ? { ...r, ran: x.ran, last: x.last } : x)) });
export function restoreRecurring(r) {
  if (r && !S().recurring.some((x) => x.id === r.id)) commit({ ...S(), recurring: [...S().recurring, { ...r, ...turn(r, clockNow()) }] });
}
export function setSettings(patch) {
  let s = { ...S(), settings: { ...S().settings, ...patch } };
  if (!("fix" in patch)) { commit(s); return; }
  // 「卡住時自己想辦法」在設定頁按了：之前說過相反的那幾條先關掉（技能裡看得到），不然開關按了沒有用。打開的話，現在卡住的馬上有人去看
  s = { ...s, skills: s.skills.map((k) => (k.on !== false && onFix(k) && k.fix !== patch.fix ? { ...k, on: false } : k)) };
  commit(advance(s, clockNow()));
}
export const setPlaying = (on) => desk.set({ playing: !!on });

/* ---------- 等你處理 ---------- */

/** 等你處理的事：要你同意的站、卡住的站（有 bot 等一下就來幫忙的不算，不用你看） */
export function inbox() {
  const out = [];
  for (const t of S().tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t.state)) continue;
    for (const s of t.steps) {
      if (s.state === "wait") out.push({ task: t, step: s, kind: "approve", module: getModule(s.module) });
      else if (s.state === "stuck" && !s.soon) out.push({ task: t, step: s, kind: "stuck", module: getModule(s.module) });
    }
  }
  return out;
}

/** 每個模組現在忙不忙：正在做哪件事（help＝正在幫別人解決問題）、後面排幾件 */
export function moduleLoad() {
  const load = Object.fromEntries(MODULES.map((m) => [m.id, { running: null, queue: 0 }]));
  for (const t of S().tasks) {
    if (["draft", "cancelled", "paused", "done"].includes(t.state)) continue;
    for (const s of t.steps) {
      if (!load[s.module]) continue;
      if (s.fix && s.fix.who !== s.module && load[s.fix.who]) load[s.fix.who].running = { task: t, step: s, help: true };
      if (s.state === "run") load[s.module].running = { task: t, step: s };
      else if (s.state === "todo" || s.state === "wait") load[s.module].queue += 1;
    }
  }
  return load;
}

/* ---------- 時間往前走 ---------- */

/** 每天自動做的，輕重緩急寫這句 */
export const ROUND_WHY = "每天自動做的：你交代的事先做";
const inWindow = (t, [from, to]) => { const h = new Date(t).getHours(); return h >= from && h < to; };

/** 在某個時間點把能動的都動一下（回傳新的狀態；沒變就回原本那份） */
function advance(s, now) {
  let changed = false;
  let st = s;
  const due = onDates(st.skills, now);                     // 「下個月開始不用問我」「這禮拜都直接做」：日子到了
  if (due !== st.skills) {
    for (const k of st.skills) { const x = due.find((y) => y.id === k.id); if (x !== k) st = withFeed(st, "skill", `${x.on === false ? "到期了，不再照這條" : "開始照這條"}：「${k.name}」`); }
    const begun = due.filter((k) => k.never && k.on !== false && st.skills.some((x) => x.id === k.id && x.from));
    st = regate({ ...st, skills: due }); changed = true;
    // 「過年期間不要群發」今天開始算：之前交代、還沒做完的先停著（後來才指定要做的照樣先問）；沒說到哪天為止的，固定排程一起關掉
    for (const h of putOff(st.tasks.filter((t) => t.from || begun.some((k) => !(t.at > k.at))), st.recurring, begun, now)) st = withFeed(mapTask(st, h.id, (t) => (h.once ? { ...t, state: "cancelled" } : halt(t, true))), "info", `${h.once ? "這次不做了" : "先停著"}：${h.title}`, h.id);
    const ever = begun.filter((k) => !k.until);
    for (const r of ever.length ? st.recurring : []) if (r.on && bansOn({ raw: r.text, steps: stepsFor(r.modules, r.text) }, ever, now).length) st = withFeed({ ...st, recurring: st.recurring.map((x) => (x.id === r.id ? { ...x, on: false } : x)) }, "info", `固定排程先關掉：${r.title}`);
  }
  // 碰到「這禮拜不要發文」停著的：日子過了、那條規矩關掉了，就接著做。原本排在幾點的，照樣等到那個時間
  let free = st.tasks.filter((t) => t.state === "paused" && t.held && !bansOn(t, st.skills, now).length);
  const soon = free.filter((t) => { const r = t.from && st.recurring.find((x) => x.id === t.from && x.on); return r && t.at < now - HOUR && r.next - now < 2 * DAY && !t.steps.some((x) => kindsOf(x).includes("cost") || /付款/.test(x.text)); });
  if (soon.length) {
    for (const t of soon) st = withFeed(mapTask(st, t.id, (x) => ({ ...x, state: "cancelled" })), "info", `這次不補做，馬上就是下一次了：${t.title}`, t.id);
    free = free.filter((t) => !soon.includes(t)); changed = true;
  }
  if (free.length) {
    const day0 = new Date(now).setHours(0, 0, 0, 0), same = (at) => (at < day0 ? new Date(now).setHours(new Date(at).getHours(), new Date(at).getMinutes(), 0, 0) : at);
    st = { ...st, tasks: st.tasks.map((t) => (free.includes(t) ? { ...t, state: taskState({ ...t, state: "queued" }), held: undefined, steps: t.steps.map((x) => (x.state !== "done" && x.notBefore ? { ...x, notBefore: same(x.notBefore) } : x)) } : t)) };
    for (const t of free) st = withFeed(st, "info", `接著做：${t.title}`, t.id);
    changed = true;
  }
  // 固定排程：時間到就開一件新的
  const set = (r, patch) => ({ ...st, recurring: st.recurring.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) });
  for (const old of st.recurring) {
    let r = old;
    if (!r.on || r.next > now || (r.daily && st.settings.daily === false)) continue;
    if (real) for (let at = r.next, i = 0; r.rule.kind !== "often" && i < 400; i++) { at = nextRun(r.rule, at); if (!(at > r.next && at <= now)) break; r = { ...r, next: at }; }      // 手機好幾天沒打開：只看最近的那一次，不把前幾天的補做一遍
    // 一天好幾次的：用量用完了，先等重置（過一會再看一次）；上一次還沒做完，做完再說。都不用一直講
    const many = r.rule.kind === "often", gap = many ? gapOf(r, now) : null;
    if (many && real) continue;                           // 真的在做的：AI 照這個間隔自己來領，做了幾次看它的回報（work.js）
    if (many && (gap.stop || st.tasks.some((t) => (t.from === r.id || t.now === r.id) && !["done", "cancelled"].includes(t.state)))) { st = set(r, { next: now + (gap.stop ? 30 : Math.min(5, gap.every)) * MIN }); continue; }
    // 「明天的發文取消」：只有這一次不做。「明天的貨款先不要付」：開好放著，等你說可以
    const miss = missOf(r, r.next);
    if (miss && !miss.hold) {
      st = withFeed(set(r, turn(r, now, miss.until)), "info", `「${r.title}」這次不做：你說過了`);
      changed = true;
      continue;
    }
    // 這幾天說了不要做的：每天都有的跳過這次，過了自己恢復，不用來問
    const off = onBan(r, st.skills, now);
    if (off?.how === "skip") {
      st = withFeed(set(r, turn(r, now, off.ban.until)), "info", `「${r.title}」這次跳過：你說${periodText(off.ban)}${off.ban.then}`);
      changed = true;
      continue;
    }
    if (real && st.tasks.some((t) => t.id === turnId(r))) { st = set(r, turn(r, now)); changed = true; continue; }      // 這一次已經開好了（AI 先回報的）
    // 上一次還沒做完（例如還在等你同意）：這次先跳過，不要每天堆一件一樣的
    const open = st.tasks.find((t) => t.from === r.id && !["done", "cancelled"].includes(t.state));
    // 先開好、排在這個時間的就是這一次（示範的「新品群發」下午就先寫好文案）：不是跳過，也不用再開一件
    if (open && open.steps.some((x) => x.notBefore && Math.floor(x.notBefore / MIN) === Math.floor(r.next / MIN))) {
      st = set(r, turn(r, now));
      changed = true;
      continue;
    }
    if (open) {
      st = withFeed(set(r, { ...turn(r, now), skipped: (r.skipped || 0) + 1 }), "info", `「${r.title}」上一次還沒做完，這次先跳過`, open.id);
      changed = true;
      continue;
    }
    const made = turnTask(st, r, real ? r.next : now, { id: real ? turnId(r) : undefined, bot: gap?.bot, only: off?.how === "part" ? off.kinds : null });
    const task = { ...made, state: off?.how === "hold" || miss ? "paused" : "queued", held: off?.how === "hold" && !miss ? true : undefined };
    st = { ...set(r, { ...turn(r, now), last: real ? r.next : now }), tasks: [task, ...st.tasks] };
    changed = true;
    if (many && !off && !miss) continue;                  // 每天自動做的：做完再講一句就好
    st = withFeed(st, "info", `${miss ? "先停著，等你說可以再做" : off?.how === "hold" ? "先留著，日子過了再做" : "固定排程開始"}：${r.title}${off ? `（你說${periodText(off.ban)}${off.ban.then}）` : ""}`, task.id, real ? r.next : 0);
  }
  if (real && st !== s && st.feed !== s.feed) st = { ...st, feed: [...st.feed].sort((a, b) => b.at - a.at) };
  if (real) { const n = stand(st, now); return n === s ? s : { ...prune(n), rev: (n.rev || 0) + 1 }; }
  // 誰的手正在忙（一隻手一次一件）；easy＝手上是每天自動做的，你交代的事來了就先讓開
  const busy = new Set(), easy = new Map();
  for (const t of st.tasks) if (!["draft", "cancelled", "paused"].includes(t.state)) for (const x of t.steps) if (x.state === "run" && x.end > now) { busy.add(handOf(x)); if (x.fix) busy.add(x.fix.who); else if (t.round) easy.set(handOf(x), [t.id, x.id]); }
  const order = st.tasks.filter((t) => !["draft", "cancelled", "paused", "done"].includes(t.state)).sort(byTurn);
  const next = new Map(), solved = { ...st.solved }, helps = fixesItself(st);
  const notes = [], ran = [];
  let mates = null;
  /** 這一站現在可以交到誰手上：負責的 bot、能一起做的專案；都在忙的話，手上是每天自動做的那一個先讓開。都不行就是 null */
  const handFor = (x, round) => {
    const hands = handsOf(x, mates ||= matesByModule()), open = hands.find((h) => !busy.has(h));
    if (open || round) return open || null;
    const h = hands.find((y) => easy.has(y));
    if (!h) return null;
    const [tid, sid] = easy.get(h);
    next.set(tid, { ...mapStep(next.get(tid) || st.tasks.find((t) => t.id === tid), sid, putDown), state: "queued" });
    easy.delete(h); busy.delete(h);
    return h;
  };
  for (const t0 of order) {
    let t = next.get(t0.id) || t0, touched = false;
    for (let guard = 0; guard < 8; guard++) {
      let moved = false;                            // 這一輪有沒有哪一站做完（有的話再看一次，下一段可能可以馬上開始）
      for (const x of t.steps) if (x.state === "run" && !(x.end > now)) {
        busy.delete(handOf(x)); touched = moved = true;
        if (x.fix) {
          // 問題排除了：這一站回去做它本來的事。誰幫的、怎麼解決的留在 fixed，會記進共用記憶
          busy.delete(x.fix.who);
          solved[x.fix.id] = (solved[x.fix.id] || 0) + 1;
          t = mapStep(t, x.id, (y) => { const z = { ...y, state: "todo", start: undefined, end: undefined, fixed: [...(y.fixed || []), { ...y.fix, end: y.end || now }], tries: [...(y.tries || []), y.fix.who] }; for (const key of ["fix", "why", "ask"]) delete z[key]; if (x.fix.id === "said") z.note = x.fix.why.replace(/^你退回了：?/, "照你的意見改好了：").replace(/：$/, ""); return z; });
          notes.push(["fix", `自己解決了：${t.title}（${x.fix.done}）`, t.id]);
          continue;
        }
        t = mapStep(t, x.id, (y) => ({ ...y, state: "done", out: y.out || doneText(getModule(x.module), y.end || now, st.settings.window, y) }));
        if (x.freed && !t.round) notes.push(["auto", `直接做完，沒有問你：${x.freed.text}（${t.title}）`, t.id]);
      }
      // 輪到的那一段：段裡的每一站彼此不用等，能開始的都開始（寫文案和做圖同時做）
      for (const i of activeOf(t.steps)) {
        const x = t.steps[i], mod = getModule(x.module);
        if (x.state === "stuck") {
          // 卡住了：找一個 bot 來一起解決。都在忙就等一下（soon）；都試過了、或你叫它不要自己解決，才留著等你
          const h = (helps || x.ask) && st.modulesOn[x.module] !== false ? helpFor(x, { on: st.modulesOn, busy, solved }) : null, soon = !!h?.wait;
          if (!h || soon) { if (soon !== !!x.soon) { t = mapStep(t, x.id, (y) => { const z = { ...y, soon: true }; if (!soon) delete z.soon; return z; }); touched = true; } continue; }
          const { minutes, ...fix } = h;
          t = mapStep(t, x.id, (y) => { const z = { ...y, state: "run", start: now, end: now + minutes * MIN, fix: { ...fix, why: x.why || "需要看一下", at: now } }; delete z.soon; return z; });
          busy.add(handOf(x)); busy.add(h.who); touched = true;
          notes.push(["fix", `${h.who === x.module ? `「${mod?.name}」在改` : `「${getModule(h.who).name}」去幫「${mod?.name}」`}：${x.why || t.title}`, t.id]);
          continue;
        }
        if (x.state !== "todo") continue;            // 正在做、等你同意、卡住：不動
        if (st.modulesOn[x.module] === false) continue;
        if (x.notBefore && x.notBefore > now) continue;
        if (mod?.out && !x.back && !inWindow(now, st.settings.window)) continue;
        if (x.avoid?.length && earliestStart(x, now) > now) continue;      // 技能說這個時段不做：等時段過了
        if (x.gate && !x.approved) {
          t = mapStep(t, x.id, (y) => ({ ...y, state: "wait", since: now }));
          notes.push(["need", `等你同意：${t.title}（${x.gate.text}）`, t.id]);
          touched = true; continue;
        }
        const hand = handFor(x, !!t.round);
        if (!hand) continue;
        t = mapStep(t, x.id, (y) => ({ ...y, state: "run", start: now, end: now + (y.minutes || mod?.minutes || 10) * MIN, ...(hand[0] === "@" ? { bot: hand.slice(1) } : {}) }));
        busy.add(hand); touched = true;
      }
      if (!moved) break;
    }
    if (touched) {
      const state = taskState(t);
      if (state === "done" && t.state !== "done") { t = { ...t, state: "done", doneAt: now }; if (t.round) ran.push(t); else notes.push(["done", `${t.steps.every(isJot) ? "記下來了" : "完成"}：${t.title}`, t.id]); }
      else if (state !== "done") t = { ...t, state: state === "queued" ? "queued" : state };
      next.set(t.id, t);
    }
  }
  if (next.size) {
    st = { ...st, solved, tasks: st.tasks.map((t) => next.get(t.id) || t) };
    for (const [kind, text, id] of notes) st = withFeed(st, kind, text, id);
    for (const t of ran) { const r = st.recurring.find((x) => x.id === t.from), n = r ? ranToday(r, now) + 1 : 0; if (r) st = feedRound(set(r, { ran: { d: dayStart(now), n } }), r, `${r.title}：今天做了 ${n} 次`, t.id); }
    changed = true;
  }
  return changed ? { ...prune(st), rev: (st.rev || 0) + 1 } : s;      // 沒變就回原本那一份（呼叫的人用 === 判斷）
}

/** 做完、取消的事只留最近 KEEP_FINISHED 件，放久了才不會越積越多 */
export const KEEP_FINISHED = 24;
const ROUND_KEEP = 40 * MIN;
function prune(st) {
  const over = st.tasks.filter((t) => t.state === "done" || t.state === "cancelled"), when = (t) => t.doneAt || t.at || 0, late = (a, b) => when(b) - when(a);
  // 每天自動做的，每一種留最近那一次就好（剛做完的先留著，用量才記得到），不佔你交代的事的位子
  const now = st.clock || Date.now(), newest = new Set(), rounds = over.filter((t) => t.round).sort(late).filter((t) => (newest.has(t.from) ? now - when(t) > ROUND_KEEP : (newest.add(t.from), false)));
  const fin = over.filter((t) => !t.round);
  if (fin.length <= KEEP_FINISHED && !rounds.length) return st;
  const drop = new Set([...rounds, ...fin.sort(late).slice(KEEP_FINISHED)].map((t) => t.id));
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
  if (real) {      // 真的有人在做：不用一分鐘一分鐘模擬，看現在這一刻就好（手機的時間往回調過也照新的走）
    if (Math.abs(now - c) < 500) return;
    const base = { ...S(), clock: now }, n = advance(base, now);
    desk.set(n === base ? { clock: now } : retime(n));
    return;
  }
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

/** 示範：做圖的時候有一張比例不合，別的 bot 幫忙解決過了 */
function seedFixed(x, now) {
  const why = "有一張圖的比例，IG 放不進去", { minutes, ...fix } = helpFor({ ...x, why }) || {};
  return fix.who ? { ...x, fixed: [{ ...fix, why, at: now - 36 * MIN, end: now - 28 * MIN }], tries: [fix.who] } : x;
}
/** 示範：點貨的時候少了一箱，別的 bot 已經過去幫忙核對 */
function seedFix(x, now) {
  const why = "箱數跟叫貨單對不上，少 1 箱", { minutes, ...fix } = helpFor({ ...x, why }) || {};
  return fix.who ? { ...x, state: "run", start: now - 6 * MIN, end: now + 44 * MIN, why, fix: { ...fix, why, at: now - 6 * MIN } } : { ...x, state: "stuck", why };
}

/** daily＝每天自動做的那幾件（daily.js 給的）：海巡就算在裡面，不用再排一條「早上海巡」 */
export function seedDesk(now = Date.now(), { daily = [] } = {}) {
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
      steps: t.steps.map((x, i, a) => (i < a.length - 1 ? (x.module === "poster" ? seedFixed(doneStep(x, 22 * MIN), now) : doneStep(x, (a.length - 1 - i) * 22 * MIN)) : { ...x, state: "wait", since: now - 18 * MIN })) })),
    mk("客人在催了，馬上查小安那張訂單到哪了然後回覆客人", 6 * MIN, (t) => ({ ...t, state: "running",
      steps: t.steps.map((x, i) => (i === 0 ? { ...x, state: "run", start: now - 4 * MIN, end: now + 2 * MIN } : x)) })),
    mk("對一下今天的匯款，沒對上的列給我", 3 * MIN),
    mk("找廠商確認後叫貨：湊單滿了的那一組", 3 * HOUR, (t) => ({ ...t, state: "waiting",
      steps: t.steps.map((x, i, a) => (i < a.length - 1 ? doneStep(x, 40 * MIN) : { ...x, state: "wait", since: now - 35 * MIN })) })),
    mk("貨到了，點貨然後建立寄件單", 2 * HOUR, (t) => ({ ...t, state: "running", steps: t.steps.map((x, i) => (i === 0 ? seedFix(x, now) : x)) })),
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
      applied: p.applied, why: p.why, recur: { ...r.rule, text: r.daily ? "每天自動做" : r.cron }, from: r.id };
    return patch(t);
  };
  if (h >= 9.5) tasks.push(sched(recurring[0], (t) => ({ ...t, state: "done", doneAt: now - Math.round((h - 9.5) * HOUR), steps: t.steps.map((x) => doneStep(x, Math.round((h - 9.5) * HOUR))) })));
  const patrol = daily.find((r) => r.daily === "patrol"), [morning] = patrol ? recurring.splice(3, 1, patrol) : [];
  tasks.push(sched(recurring[3], (t) => ({ ...t, ...(morning ? { round: ranToday(patrol, now) + 1, priority: { ...t.priority, level: "P4", urgent: false, important: false, reason: ROUND_WHY } } : {}), state: "running", steps: t.steps.map((x, i) => (i === 0 ? { ...x, state: "run", start: now - 25 * MIN, end: now + 15 * MIN } : x)) })));
  tasks.push(sched(recurring[1], (t) => ({ ...t, due: recurring[1].next + HOUR, steps: t.steps.map((x, i, a) => (i === a.length - 1 ? { ...x, notBefore: recurring[1].next } : x)) })));
  const stepOf = (key) => tasks.flatMap((t) => t.steps.map((x) => ({ t, x }))).find(({ x }) => x[key]?.who || x[key]?.[0]?.who), helping = stepOf("fix"), solved = stepOf("fixed"), nameOf = (id) => getModule(id).name;
  const feed = [
    { id: "f1", at: now - 4 * MIN, kind: "info", text: "收到：客人在催了，馬上查小安那張訂單…" },
    ...(helping ? [{ id: "f4", at: now - 6 * MIN, kind: "fix", text: `「${nameOf(helping.x.fix.who)}」去幫「${nameOf(helping.x.module)}」：${helping.x.why}`, taskId: helping.t.id }] : []),
    { id: "f2", at: now - 18 * MIN, kind: "need", text: "等你同意：這週新品的宣傳圖發到 FB 和 IG（發文）" },
    ...(solved ? [{ id: "f6", at: now - 28 * MIN, kind: "fix", text: `自己解決了：${solved.t.title}（${solved.x.fixed[0].done}）`, taskId: solved.t.id }] : []),
    { id: "f3", at: now - 35 * MIN, kind: "need", text: "等你同意：叫貨（向廠商下單、付款）" },
    { id: "f5", at: now - 4 * HOUR, kind: "done", text: "完成：整理上個月的營收報表" },
  ];
  if (morning) recurring.splice(3, 1);
  const first = { ...S(), tasks, skills, recurring: [...recurring, ...daily], feed, modulesOn, clock: now, seeded: true, rev: 1 };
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
