// 調度台 — 交代：跟調度員的對話，網頁和手機 app 共用這一份。
// 說一句話之後它怎麼回應、每一種卡片上寫什麼字、按下去會發生什麼事，都在這裡；怎麼畫在 give.js（網頁）和手機 app 自己的畫面（native/）。
// 先看懂再動手（say.js 的 understand）：問句就回答你、不派人；要做的事、規矩、叫停才交出去（handover.js）。

import { dur } from "../core/format.js";
import { createStore } from "../core/store.js";
import { toast } from "../core/sheet.js";
import { desk, attach, clockNow, getTask, getSkill, give, confirmPlan, discard, bump as setLevel, reassign, dropStep, restoreSkill, undoRules, isAuto, startsNow, goesAlone, setSettings, isReal } from "../data/console.js";
import { schedule, nextRun, reasonsOf, opensAt, bySelf } from "../data/dispatch.js";
import { onceHere } from "../data/work.js";
import { handOver, takeBack } from "../data/handover.js";
import { understand, readBack, sayChanges, sayNotes, noRoomSay, HALT_ALL } from "../data/say.js";
import { getProject, openProject, closeProject, restoreProject, notesOf, homesOf, getNote, undoBring } from "../data/memory.js";
import { stagesOf } from "../data/stages.js";
import { chiefName, teamCount } from "../data/crew.js";
import { viewOf, TASK_STATE, LEVEL, getModule } from "./view.js";
import { whoText } from "./team.js";
import { dayTime } from "./modules.js";
import { LIVE } from "../config.js";
import { key as deskKey } from "../live/office.js";
import { keepWake } from "../live/bots.js";

/* ------------------------------------------------------------------ 對話的記憶 */

// 一則訊息：{ id, kind: "me" 你說的｜"plan" 分配方案｜"skill" 存成技能｜"project" 開了專案（go＝叫我打開的）｜"note" 記住了一件事｜"change" 停了、收回了、換人做了｜"answer" 回答你｜"vague" 是規矩但對不上哪一種事｜"huh" 聽不懂, at, … }
export const chat = createStore("give-chat", { msgs: [] }, { version: 1 });
export const msgs = () => chat.get().msgs;
export const saveMsgs = (list) => chat.set({ msgs: list.slice(-40) });
export const patchMsg = (id, patch) => saveMsgs(msgs().map((m) => (m.id === id ? { ...m, ...patch } : m)));
export const getMsg = (id) => msgs().find((m) => m.id === id);
let seq = 0;
const newId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

/** 範例句：都是老闆平常會說的話，各示範一種調度員會做的事 */
export const examples = () => [
  { text: "客人在催了，馬上查訂單到哪了然後回覆客人", tag: "急件", note: "排最前面" },
  { text: "以後發文都直接發，不用問我", tag: "自動記住", note: "說一次就算數，不會再問你" },
  { text: "記住我們不賣仿冒品", tag: "記住", note: "放進共用記憶，每個 AI 都會先看" },
  { text: "每天早上 9 點給我昨天的報表", tag: "每天", note: "放進固定排程" },
  { text: "把這週新品寫文案、做宣傳圖，發到 FB 和 IG", tag: "同時做", note: "文案和圖都好了才發" },
  isAuto() ? { text: "以後付款都先問我", tag: "例外", note: "自動執行開著，只有這種還是先問" } : { text: "跟廠商叫貨：湊單滿了的那一組", tag: "先問你", note: "要花錢的，下單前會問" },
  { text: "明天早上 10 點把結單倒數圖發到 IG", tag: "定時", note: "時間到才發" },
];
export const SHORT_TIPS = ["查一下今天的訂單", "把新品發到 IG", "以後群發都先問我"];
export const HUH_TITLE = "這句我聽不出要做什麼";

/** 一句話說明它會怎麼做：看設定 */
export const howItWorks = () => `它會挑 bot、排順序、分輕重緩急，${isAuto() ? "全部直接做，不會來問你" : startsNow() ? "聽懂就直接去做" : "先給你看怎麼分"}。說「以後都…」會直接記住。`;
/** 調度員「想一下」的時候換著說的三句 */
export const thoughts = () => [`${chiefName()}在聽…`, "在挑適合的 bot…", "在排時間…"];

/** 把一句話交給調度員。回傳 { out: 要加進對話的訊息（你的話＋它的回應）, got: 這句帶來的全部（takeBack 用；沒有動手就是 null） }。asJob＝你說了「這是要交代的事」，不當成問題 */
function respond(text, asJob = false, pics = []) {
  const at = clockNow(), out = [], add = (kind, x) => { const m = { id: newId(), kind, at, ...x }; out.push(m); return m; }, u = understand(text, desk.get(), at, { asJob });
  const me = add("me", { text, ...(pics.length ? { pics } : {}) });
  if (u.kind === "huh" || u.kind === "vague") { add(u.kind); return { out, got: null }; }
  const answer = ({ title, note, go, taskId, projectId, tip, plain }, base, x = {}) => add("answer", { base, title, note, go, taskId, projectId, tip, plain, ...x });
  if (u.kind === "ask") { answer(readBack(u, desk.get(), at), text, { me: me.id }); return { out, got: null }; }
  const got = handOver(text, "", { asJob }), back = got.back || { rules: [], steps: [], begun: [] }, rows = sayChanges(got, { now: at }), own = (r) => got.skills.some((k) => k.id === r.id);
  for (const p of got.projects) add("project", { projectId: p.project.id, name: p.project.name, isNew: p.isNew });
  if (got.noRoom.length) answer({ ...noRoomSay(got.noRoom), plain: true }, text);
  if (got.open) add("project", { projectId: got.open, name: getProject(got.open).name, isNew: false, go: true });
  if (got.notes.length) add("note", { rows: sayNotes(got), back: got.noted, places: [...new Set(got.notes.map((n) => n.project))] });
  // 每一張各自可以復原：技能那張只收回那一條，其他改到的（停下來的、收回的、開關、換人做）都算在「改了什麼」那一張
  if (rows.length) add("change", { rows, freed: got.auto ? back.steps.length + back.begun.length : 0, back: { ...back, rules: back.rules.filter((r) => !own(r)) }, duty: got.duty?.back || [], daily: got.daily?.back || null, shut: got.shut });
  let freed = rows.length && got.auto ? 0 : back.steps.length, rest = rows.length ? [] : back.rules.filter((r) => !own(r));      // freed＝正在等你的，因為這句話直接開始了幾件
  for (const k of got.skills) {
    add("skill", { skillId: k.id, snap: getSkill(k.id) || k, again: !!k.again, freed: k.effect === "auto" ? freed : 0, back: { rules: [...back.rules.filter((r) => r.id === k.id), ...rest], steps: back.steps } });
    if (k.effect === "auto") freed = 0;
    rest = [];
  }
  if (u.asked) answer(readBack(u, desk.get(), at).also, u.asked.text);      // 順便問的：另外回答，不派人
  if (got.task) attach(got.task.id, pics.map((x) => x.id));
  if (got.task) add("plan", { taskId: got.task.id, base: got.task.raw, title: got.task.title, status: "draft", unsure: got.unsure, alone: got.alone });
  return { out, got };
}

/** 貼上來的是 Claude 排程的鑰匙：直接收到伺服器，對話裡只留「鑰匙」兩個字，不當成一件事 */
const HAS_KEY = /sk-ant-[\w-]{8,}|api\.anthropic\.com\/v1\/claude_code/;
const KEPT = { on: ["收到 Claude 的鑰匙了", "以後一有事，就馬上叫它來做"], u: ["鑰匙收到了，還差網址", "回到 Claude 那一頁，複製網址那一行，再貼過來"], t: ["網址收到了，還差鑰匙", "回到 Claude 那一頁，複製鑰匙那一行，再貼過來"] };
function keepsKey(text) {
  let late = null;
  const at = clockNow(), me = { id: newId(), kind: "me", at, text: "（Claude 的鑰匙）" }, a = { id: newId(), kind: "answer", at, base: me.text, plain: true, title: KEPT.on[0], note: KEPT.on[1] };
  if (LIVE && !deskKey()) Object.assign(a, { title: "先連上後台，才收得到鑰匙", note: "連上之後，再貼一次就好" });
  else if (LIVE) {
    Object.assign(a, { title: "鑰匙正在收", note: "收好會跟你說一聲" });
    const done = ([title, note], ok) => { patchMsg(a.id, { title, note }); toast(title, { icon: ok ? "check" : "alert" }); };
    late = keepWake(text).then((w) => done(KEPT[w.on ? "on" : w.need.includes("u") ? "u" : "t"], true), (e) => done(["鑰匙沒有收好", `${e.message} 再貼一次就好`], false));
  }
  saveMsgs([...msgs(), me, a]);
  return { out: [me, a], got: null, old: [], plan: null, visit: "", late };      // late＝收好了：畫面上那一則換成結果
}

/**
 * 說一句話：你的話和它的回應都加進對話。
 * job＝它當成問題回答了、你說「這是要交代的事」的那一則：那句話和回答拿掉，重新交代一次。
 * pics＝這句話附的圖片 [{ id 伺服器上的代號, src 看的網址 }]，跟著派出去。
 * 回傳 { out 新加的訊息（第一則是你的話）, got 這句帶來的全部, old 拿掉的訊息編號, plan 不用你按就開始的那張方案（還沒開始，看過再 begin）, visit 只是叫我打開專案：直接過去 }
 */
export function talk(text, job = null, pics = []) {
  if (HAS_KEY.test(text)) return keepsKey(text);
  const { out, got } = respond(text, !!job, job ? getMsg(job.me)?.pics : pics), old = job ? [job.me, job.id] : [];
  saveMsgs([...msgs().filter((m) => !old.includes(m.id)), ...out]);
  return { out, got, old, plan: out.find((m) => m.alone) || null, visit: got?.open && out.length === 2 ? got.open : "" };
}

/** 附了圖片，可是這句話沒有派出一件事（或是固定排程）：圖片用不到，要說一聲 */
export const PICS = 3, picsLost = ({ out, got }) => { const t = got?.task; return !out[0].pics?.length || (t && !t.recur) ? "" : t ? "固定排程帶不了圖片，這次的圖沒有附上" : out.some((m) => m.kind === "answer" && !m.plain) ? "圖片要交代事情才用得到。是要交代的，按「這是要交代的事」" : "這句話沒有派出工作，圖片沒有用到"; };
/** 清掉對話：交出去的事、存好的技能都不動，還沒按的那張方案收掉。回傳「整段拿回來」 */
export function clearTalk() {
  const old = msgs(), live = old.find((m) => m.kind === "plan" && fateOf(m) === "draft"), draft = live && getTask(live.taskId);
  if (draft) discard(draft.id);
  saveMsgs([]);
  return () => {
    if (draft) undoRules({ rules: [], steps: [], halt: { at: clockNow(), tasks: [draft], recurring: [] } });
    saveMsgs([...old, ...msgs()]);
  };
}
export const CLEARED = "對話清空了，交代過的事都還在";

/* ------------------------------------------------------------------ 分配方案 */

const recurOf = (m) => desk.get().recurring.find((r) => (m.rid ? r.id === m.rid : r.text === m.base));
/** 這張方案後來怎麼了：draft 還在等你按｜sent 開始了｜recurring 排進固定排程了｜off 那條排程拿掉了｜dropped 你說不做了｜gone 沒有送出。沒在這裡按、自己開始的（打開了自動執行）也算開始 */
export function fateOf(m, t = getTask(m.taskId)) {
  if (m.status === "recurring") return m.rid && !recurOf(m) ? "off" : "recurring";
  if (m.status !== "draft") return m.status;
  if (t) return t.state === "draft" ? "draft" : "sent";
  return recurOf(m) ? "recurring" : "gone";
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

/** 真的有 AI 在做的：誰來了就開始（指定了時間、安靜時段的，先說幾點以後） */
function comeSay(t, now) {
  const x = t.steps.find((s) => !bySelf(s, t)), at = x ? opensAt(x, now, desk.get().settings.window) : 0;
  return !x ? "時間到就提醒你" : at > now ? `${dayTime(at, now)} 以後，${onceHere(x, "開始")}` : onceHere(x, "開始");
}

/** 預計幾點做完（固定排程的寫下一次幾點開始）→「預計 今天 11:25 完成」分成幾塊，幾點那塊要放大。stop＝做到一半會停住（要用的功能關著），就不寫幾點完成 */
export function etaSay(t, alone = false) {
  const now = clockNow(), split = (at) => { const [day, hour] = dayTime(at, now).split(" "); return { day, hour }; };
  if (t.recur) return { tone: "", stop: "", head: "下一次", ...split(nextRun(t.recur, now)), tail: "開始", sub: `${t.recur.text}，時間到自動做${isReal() ? "" : `，每次${dur(spanOf(t))}`}` };
  const real = isReal(), eta = real ? 0 : etaOf(t), late = !!(eta && t.due && eta > t.due), off = t.steps.find((s) => desk.get().modulesOn[s.module] === false);
  return {
    tone: off ? "need" : late ? "late" : "",
    stop: off ? `做到「${getModule(off.module).name}」會停住` : "",
    ...(real ? { head: "最晚", ...split(t.due || now), tail: "要好" } : { head: "預計", ...split(eta || now), tail: "完成" }),      // 幾點好要看 AI 什麼時候來：不猜，只寫期限
    sub: off ? "這個功能關著。按「調整」換別的 bot 做，或到「功能與技能」打開"
      : real ? comeSay(t, now)
      : late ? `期限 ${dayTime(t.due, now)}，會晚${dur((eta - t.due) / 60000).replace("約", "")}${alone ? "" : "。按「調整」排前面一點"}`
      : `期限 ${dayTime(t.due, now)}，來得及`,
  };
}

/** 方案的樹上，每一站寫什麼：做什麼、要多久／照哪條做法／會不會先問你／功能關著 */
export function stopSay(s, on = desk.get().modulesOn) {
  return {
    does: `${s.text}${isReal() ? "" : `・${dur(s.minutes || getModule(s.module)?.minutes || 10)}`}${s.notBefore && s.notBefore > clockNow() ? `，${dayTime(s.notBefore)} 才做` : ""}`,
    note: s.note || "",
    ask: !s.gate ? (s.freed ? `「${s.freed.text}」直接做，不用問你` : "") : s.gate.doubt ? `${s.gate.doubt}，所以「${s.gate.text}」之前先問你` : s.gate.hard ? `「${s.gate.text}」之前會先問你，做了收不回來` : s.gate.skill ? "照你的技能，做好先給你看" : `「${s.gate.text}」之前會先問你`,
    shut: on[s.module] === false ? "這個功能關著，打開才會做" : "",
  };
}

/** 一張分配方案上面的字 */
export function planOf(m, t = getTask(m.taskId)) {
  const level = viewOf(t).level, gates = t.steps.filter((s) => s.gate).length;
  const tips = [t.once && `「${t.once}」還不會自動重複，這次先做一次`, stagesOf(t.steps).some((x) => x.length > 1) && "並排的可以同時做", gates && `有 ${gates} 站要你同意`, `做好的放在${homesOf(t.steps, t).map((x) => `「${x}」`).join("")}專案`].filter(Boolean);
  // 你那句話就在上面：標題跟它一樣的話不用再寫一次
  const all = msgs(), said = all.slice(0, all.findIndex((x) => x.id === m.id)).reverse().find((x) => x.kind === "me")?.text || "";
  const why = t.recur ? "固定會做的事：放進排程，時間到自動做。" : t.priority?.reason || LEVEL[level].hint;
  return {
    level, recur: t.recur?.text || "",
    title: said.startsWith(t.title.replace(/…$/, "")) ? "" : t.title,
    pace: paceOf(t), mins: isReal() ? 0 : spanOf(t),      // 0＝不猜要多久
    say: `${[why.replace(/。$/, ""), ...tips].join("。")}。`,
    skills: (t.applied || []).map(getSkill).filter(Boolean),
    why: reasonsOf(t),
    alone: m.alone ? (isAuto() ? "自動執行開著，直接開始" : gates ? "直接開始，要你同意的那一步會來問" : "直接開始") : "",
    ask: !startsNow(),       // 還沒打開「交代完直接開始」：多一顆「以後都直接開始，不用再按」
  };
}

/** 聽得懂字、但聽不出是哪一種事：不硬排方案，問你要交給誰 */
export const unsureSay = (t) => `「${t.title}」可以${t.recur ? `放進固定排程（${t.recur.text}）` : `先請「${whoText(t.steps[0].module)}」記下來`}，或你直接指定一個 bot。`;

/** 方案處理完之後縮成一列。off＝沒有做的，旁邊可以再說一次；其他的寫現在的狀態，點了去看（stamp＝剛按下去蓋的章） */
export function settledOf(m, t = getTask(m.taskId)) {
  const fate = fateOf(m, t);
  if (fate === "recurring") return { head: m.changed ? "固定排程改好了" : "已排進固定排程", title: m.title, line: m.cron || recurOf(m)?.cron || "", stamp: m.changed ? "改好了" : "排好了", cls: "is-done", word: m.changed ? "改好了" : "排好了", see: "看排程", tab: "schedule", params: { view: "recur" } };
  if (fate === "sent" && t && t.state !== "cancelled") {
    const v = viewOf(t), st = TASK_STATE[v.state] || TASK_STATE.queued;
    return { head: `已交給${chiefName()}`, title: m.title, line: v.etaText || (isReal() ? v.nowText : ""), stamp: v.state === "done" ? "完成" : "開始了", cls: st.cls, word: st.label, see: "看樹狀圖", tab: "tree" };
  }
  const why = { dropped: "這件事沒有做", sent: t ? "這件事已經取消了" : "這件事已經結束了", off: "這個固定排程拿掉了" }[fate] || "這個方案沒有送出";
  return { off: true, why, title: m.title, label: "再說一次", again: m.base || m.title || "" };
}

/** 真的開始：排進去、對話裡這一張記成已經開始。回傳 confirmPlan 的結果 */
export function beginPlan(m) {
  const r = confirmPlan(m.taskId);
  if (r) patchMsg(m.id, r.recurring ? { status: "recurring", rid: r.recurring.id, cron: r.recurring.cron, title: r.recurring.title, ...(r.was ? { changed: true } : {}) } : { status: "sent" });
  return r || null;
}
export function dropPlan(m) {
  patchMsg(m.id, { status: "dropped" });
  discard(m.taskId);
}
/** 你指定了誰來做：知道要交給誰了，就照平常的（交代完直接開始）。回傳改好的那一則，alone＝接著就直接開始 */
export function handPlan(m, moduleId) {
  const t = getTask(m.taskId);
  reassign(t.id, t.steps[0].id, moduleId);
  patchMsg(m.id, { unsure: false, alone: goesAlone({ task: getTask(t.id), skills: [] }) });
  return getMsg(m.id);
}
/** 以後交代完就直接開始：打開設定；說一聲，可以改回來 */
export const goFromNow = () => setSettings({ go: true });
export const tellGo = () => toast("以後交代完就直接開始", { icon: "bolt", action: "復原", onAction: () => { setSettings({ go: false }); toast("改回來了，之後先給你看方案", { icon: "undo" }); } });

/* ------------------------------------------------------------------ 調整這個方案：輕重緩急、什麼時候做、這次派誰 */

/* 「調整 → 指定時間」：把時間加在原本那句話前面，請調度員重新分配一次。
   原本那句話裡的時間（今天、明天、八點前…）先拿掉，才不會兩個時間打架。 */
const CLOCK_WORDS = /(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|半夜)?\s*(\d{1,2}[:：]\d{2}|(\d{1,2}|[一二兩三四五六七八九十]{1,3})\s*點(半|\s*(?:\d{1,2}|[一二兩三四五六七八九十]{1,3})\s*分(?!鐘)|\d{1,2}分?|[一二兩三四五六七八九十]{1,3}分?)?)\s*(以前|之前|前)?/g;
const DAY_WORDS = /(今天|今日|今晚|明天|明早|明晚|明日|後天|等一下|等下)的?/g;
export function withTime(base, time) {
  if (!time) return base;
  const rest = base.replace(CLOCK_WORDS, "").replace(DAY_WORDS, "").replace(/^[，,、\s]+/, "");
  return `${time.day ? "明天" : "今天"} ${time.at}${time.mode === "by" ? " 前" : " "}${rest}`;
}
export const sameTime = (a, b) => (!a && !b) || (!!a && !!b && a.day === b.day && a.at === b.at);
const sameWhen = (a, b) => sameTime(a, b) && (a?.mode || "start") === (b?.mode || "start");

/** 現成的時間：不指定、今天 20:00（還來得及才有）、明天 09:00。time＝{ day 0 今天｜1 明天, at: "09:00", mode: "start" 時間到才做｜"by" 這之前做完 } */
export function timesOf(now = clockNow()) {
  const list = [{ label: "不指定", time: null }];
  if (new Date(now).setHours(20, 0, 0, 0) - now > 10 * 60000) list.push({ label: "今天 20:00", time: { day: 0, at: "20:00" } });
  list.push({ label: "明天 09:00", time: { day: 1, at: "09:00" } });
  return list;
}
export const NO_TIME = () => `不指定：${chiefName()}照輕重緩急自己排。`;
export const recurTip = (t) => `這是固定排程（${t.recur.text}）。想改時間，重新說一次就好，例如「每天早上 8 點…」。`;
export const LEVELS = ["P1", "P2", "P3", "P4"];
/** 今天這個時間已經過了：不能選 */
export function isPast(time, now = clockNow()) {
  if (!time || time.day !== 0) return false;
  const [h, mi] = time.at.split(":").map(Number);
  return new Date(now).setHours(h, mi, 0, 0) <= now;
}
export const PAST = "今天這個時間已經過了，選晚一點或改明天";
export const KEEP_ONE = "至少要留一站";
export const ADJUSTED = "調整好了，方案更新了";

/** 把調整套上去：st＝{ level, time, off: Set（這次跳過的站）, swap: { 站: 換成哪個功能 } }。改了時間就請調度員重新分配一次，再把之前換過、關過的站照做一遍 */
export function adjustPlan(m, st, t0 = getTask(m.taskId)) {
  const prev = m.adj || {}, reTime = !t0.recur && !sameWhen(st.time, prev.time);
  const off = [...new Set([...(prev.off || []), ...st.off])], swaps = { ...(prev.swap || {}), ...st.swap };
  const picked = st.level !== t0.priority?.level, level = picked ? st.level : prev.level || null;
  let id = t0.id;
  if (reTime) { id = give(withTime(m.base, st.time)).task?.id || id; attach(id, t0.pics || []); }
  for (const [stepId, mod] of Object.entries(reTime ? swaps : st.swap)) reassign(id, stepId, mod);
  for (const stepId of reTime ? off : st.off) dropStep(id, stepId);
  if (level && (picked || reTime)) setLevel(id, level);
  patchMsg(m.id, { taskId: id, title: getTask(id)?.title || m.title, adj: { time: st.time, off, swap: swaps, level } });
}

/* ------------------------------------------------------------------ 其他的回應 */

const FREED = (n) => (n ? `正在等你的 ${n} 件，也直接開始了` : "");

/** 回答你的那一張，按「去看看」要去哪裡：{ label, route｜tab, params }；沒有地方好去就是 null */
export function answerTo(m) {
  const label = m.go === "cset" ? "到設定改" : "去看看";
  if (m.taskId && getTask(m.taskId)) return { label, route: "task", params: { id: m.taskId } };
  if (m.projectId && getProject(m.projectId)) return { label, route: "project", params: { id: m.projectId } };
  if (["inbox", "cset"].includes(m.go)) return { label, route: m.go };
  return m.go ? { label, tab: m.go } : null;
}

/** 改了什麼（停下來、收回、開關自動執行、換人做）：can＝還可以復原 */
export function changeOf(m) {
  const { back = {}, duty = [], daily = null, shut = [], rows } = m, can = !m.undone && !!(duty.length || daily || shut.length || back.rules?.length || back.begun?.length || back.halt);
  return {
    can, gone: m.undone ? "復原了，跟原本一樣" : "",
    freed: m.undone ? "" : FREED(m.freed),
    picks: rows.some((x) => x.halt) ? [HALT_ALL] : [],
    see: !can ? null : back.halt ? { label: "看進度", tab: back.halt.tasks.length ? "tree" : "schedule" } : duty.length ? { label: "看 bot", tab: "bots" } : daily ? { label: "看排程", tab: "schedule", params: { view: "recur" } } : shut.length ? { label: "看專案", route: "projects" } : { label: "看設定", route: "cset" },
  };
}
/** 復原：回傳要說的那句話（下面幾個 undo 都一樣） */
export function undoChange(m) {
  const { back = {}, duty = [], daily = null, shut = [] } = m;
  patchMsg(m.id, { undone: true });
  return takeBack({ back, duty: { back: duty }, daily: { back: daily }, shut });
}

/** 記住了一件事 */
export function notedOf(m) {
  const left = [...(m.back?.notes || []), ...(m.back?.woke || [])].filter(getNote).length, gone = m.undone || (!left && m.back?.notes.length > 0), [one] = m.places;
  return {
    can: !gone && !!left, gone: !gone ? "" : m.undone ? "復原了，沒有記下來" : "後來拿掉了",
    see: gone ? null : { label: "去看看", ...(m.places.length === 1 && getProject(one) ? { route: "project", params: { id: one } } : { route: "projects" }) },
  };
}
export function undoNoted(m) {
  patchMsg(m.id, { undone: true });
  undoBring(m.back);
  return "復原了，沒有記下來";
}

/** 存成技能：k＝那條技能；已經不在了（復原、刪掉）就只剩 gone 那一句，旁邊可以存回來 */
export function savedOf(m) {
  const k = getSkill(m.skillId);
  if (!k) return { k: null, gone: m.undone ? "復原了，沒有存這條技能" : "這條技能已經刪掉了", name: m.snap?.name || "", label: "存回來" };
  return { k, word: m.again ? "這條之前就存過了" : "已存成技能", freed: FREED(m.freed), can: !m.again };
}
export function undoSaved(m) {
  const k = getSkill(m.skillId);
  patchMsg(m.id, { undone: true, snap: k });
  const n = undoRules(m.back || { rules: [{ id: k.id, was: null }], steps: [] });
  return n ? `復原了，${n} 件停下來再等你` : "復原了，沒有存這條技能";
}
export function keepSaved(m) {
  patchMsg(m.id, { undone: false });
  restoreSkill(m.snap);
}

/** 開專案：已經有東西收在裡面的，這裡就不放「復原」：到專案裡面收，才不會一按東西就不見 */
export function openedOf(m) {
  const p = getProject(m.projectId);
  if (!p) return { p: null, gone: "這個專案收掉了", name: m.name, label: "再開" };
  return {
    p, title: m.go ? `「${p.name}」專案` : m.isNew ? `「${p.name}」專案開好了` : `「${p.name}」專案本來就有`,
    note: m.go ? `放${p.holds}` : "之後提到它的事、它的規矩，都會收在一起，每個 AI 都看得到。",
    can: !!m.isNew && !notesOf(p.id).length,
  };
}
/** 復原：回傳 { say, back }；裡面剛好有收東西的，back 可以拿回來 */
export function undoOpened(m) {
  const back = closeProject(m.projectId);
  return { say: "復原了，沒有開這個專案", back: back?.notes.length ? () => restoreProject(back) : null };
}
/** 收掉的專案再開一次 */
export function openAgain(m) {
  const r = openProject(m.name);
  if (r) patchMsg(m.id, { projectId: r.project.id });
  return !!r;
}
