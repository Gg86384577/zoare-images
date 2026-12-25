// 交代：跟調度員說一句話，它的回應一張一張排好。它怎麼回應、每張寫什麼字、按下去會怎樣，都在 app/js/console/chat.js（跟網頁同一份）。
// 動畫（想一下、先給你看一眼、bot 飛走）是 Swift 的事：say、chatGo 把「接著要演什麼」一起交回去，畫面演完了再照 give 這一份畫。
import { dur } from "../../../app/js/core/format.js";
import { toHant } from "../../../app/js/core/hant.js";
import { toast } from "../../../app/js/core/sheet.js";
import { desk, getSkill, getTask, inbox, tree } from "../../../app/js/data/console.js";
import { MODULES, isOn, periodText } from "../../../app/js/data/dispatch.js";
import { HUH, RULE_TIPS, SAY_MAX, VAGUE } from "../../../app/js/data/say.js";
import { linkNote } from "../../../app/js/data/work.js";
import * as T from "../../../app/js/console/chat.js";
import { LEVEL, getModule, tellStarted, viewOf } from "../../../app/js/console/view.js";
import { dayTime, dropSkill, effectList, factsOf, pickLanes, saveSkill, thenHint, ALWAYS, SKILL_SAVED, WHEN_EG } from "../../../app/js/console/modules.js";
import { branch, chiefFace, chiefName, faceOf, whoText } from "./kit.js";

/** 按了要去哪一頁：{ label, route, params }；分頁也是用名字去 */
const way = (x) => (x ? { label: x.label || "", route: x.route || x.tab, params: x.params || {} } : null);

/* ---------- 每一張卡片 ---------- */

/** 一張技能攤開來看：什麼時候、怎麼做、管到誰（bot 的臉最多五張）、會改變什麼 */
export function factBlock(k) {
  const f = factsOf(k), ids = f.scope.ids;
  return { when: f.when, then: f.then, scope: f.scope.text, faces: ids.slice(0, 5).map((id) => faceOf(id, "idle")), more: Math.max(0, ids.length - 5), effect: f.effect, hint: f.hint };
}

function planCard(m, t) {
  const p = T.planOf(m, t), on = desk.get().modulesOn, whole = branch(viewOf(t), { ready: true });
  // 每一站寫：做什麼、照哪條做法、會不會先問你；功能關著的那一站，bot 閉著眼睛
  for (const n of whole.stages.flatMap((x) => x.nodes)) { const x = T.stopSay(t.steps.find((s) => s.id === n.id), on); n.note = x.does; n.lines = [x.note, x.ask].filter(Boolean); n.hot = x.shut; if (x.shut) n.face = { ...n.face, st: "off" }; }
  return {
    task: t.id, tag: { k: !p.recur && p.level === "P1" ? "stuck" : "", t: p.recur || LEVEL[p.level].label }, title: p.title, eta: T.etaSay(t, !!m.alone), tree: whole,
    pace: p.pace, mins: p.mins, say: p.say, skills: p.skills.map((k) => ({ id: k.id, name: k.name })), why: p.why, alone: p.alone, ask: p.ask, name: chiefName(),
  };
}
const fold = (m, x, keep) => ({ id: m.id, kind: "fold", fold: { why: x.why, title: x.title, label: x.label, keep, again: x.again || "" } });
const box = (m, x) => ({ id: m.id, kind: "box", box: { face: null, icon: "", title: "", note: "", gone: "", rows: [], freed: "", picks: [], acts: [], ...x } });
/** 一顆按鈕：run＝要做的事（undo｜job），或 go＝要去哪一頁 */
const act = (t, run, go = null) => ({ t, run, go });

/** 對話裡的一則 → 一張卡片 */
export function card(m) {
  if (m.kind === "me") return { id: m.id, kind: "me", text: m.text };
  if (m.kind === "plan") {
    const t = getTask(m.taskId);
    if (T.fateOf(m, t) === "draft") return m.unsure ? { id: m.id, kind: "unsure", unsure: { title: "這句我聽不出要交給誰", say: T.unsureSay(t), jot: faceOf(t.steps[0], "idle"), chief: chiefFace("idle") } } : { id: m.id, kind: "plan", plan: planCard(m, t) };
    const x = T.settledOf(m, t);
    return x.off ? fold(m, x, false) : { id: m.id, kind: "line", line: { head: x.head, title: x.title, line: x.line, stamp: x.stamp, tag: { k: x.cls.replace(/^is-/, ""), t: x.word }, go: way({ ...x, label: x.see }) } };
  }
  if (m.kind === "skill") {
    const c = T.savedOf(m);
    return c.k ? { id: m.id, kind: "skill", skill: { id: c.k.id, word: c.word, name: c.k.name, on: isOn(c.k), facts: factBlock(c.k), freed: c.freed, can: c.can } } : fold(m, { why: c.gone, title: c.name, label: c.label }, true);
  }
  if (m.kind === "project") {
    const c = T.openedOf(m);
    return c.p ? box(m, { icon: c.p.icon, title: c.title, note: c.note, acts: [act("打開專案", "", way({ route: "project", params: { id: c.p.id } })), c.can && act("復原", "undo")].filter(Boolean) }) : fold(m, { why: c.gone, title: c.name, label: c.label }, true);
  }
  const rows = () => m.rows.map((x) => ({ icon: x.icon || "check", text: x.text, hint: x.hint || "" }));
  if (m.kind === "change") { const c = T.changeOf(m); return box(m, { gone: c.gone, rows: rows(), freed: c.freed, picks: c.picks, acts: c.can ? [act("復原", "undo"), act(c.see.label, "", way(c.see))] : [] }); }
  if (m.kind === "note") { const c = T.notedOf(m); return box(m, { gone: c.gone, rows: rows(), acts: [c.can && act("復原", "undo"), c.see && act(c.see.label, "", way(c.see))].filter(Boolean) }); }
  const face = chiefFace("idle");
  if (m.kind === "answer") { const to = T.answerTo(m); return box(m, { face, title: m.title, note: m.note || "", picks: m.tip ? [m.tip] : [], acts: m.plain ? [] : [to && act(to.label, "", way(to)), act("這是要交代的事", "job")].filter(Boolean) }); }
  return m.kind === "vague" ? box(m, { face, title: VAGUE.title, note: VAGUE.note, picks: RULE_TIPS }) : box(m, { face, title: T.HUH_TITLE, note: HUH, picks: T.SHORT_TIPS });
}

/* ---------- 畫面 ---------- */

export function give() {
  const list = T.msgs(), name = chiefName();
  return {
    name, chief: chiefFace("idle"), disp: tree().dispatcher, inbox: inbox().length, note: linkNote(), title: list.length ? "交代" : `說一句話，\n交給${name}`, how: list.length ? "" : T.howItWorks(),
    says: T.examples(), think: T.thoughts(), stamp: list.length ? dayTime(list[0].at) : "", list: list.map(card), max: SAY_MAX,
  };
}
/** 調整方案。swap＝這次先換好的（還沒按套用）：{ 站: 功能 } */
export function adjust({ id, swap = {} }) {
  const m = T.getMsg(id), t = m && getTask(m.taskId);
  if (!t || t.state !== "draft") return null;
  return {
    recur: t.recur ? T.recurTip(t) : "", level: t.priority?.level || "P4", levels: T.LEVELS.map((lv) => ({ id: lv, name: LEVEL[lv].hint, note: LEVEL[lv].label })),
    time: m.adj?.time ? { mode: "start", ...m.adj.time } : null, times: T.timesOf().map((x) => ({ label: x.label, time: x.time ? { mode: "start", ...x.time } : null })), none: T.NO_TIME(), keep: T.KEEP_ONE,
    steps: t.steps.map((s) => { const mod = getModule(swap[s.id] || s.module), who = swap[s.id] || s; return { id: s.id, module: mod.id, who: whoText(who), face: faceOf(who, "idle"), sub: `${swap[s.id] ? mod.does : s.text}・${dur(mod.minutes)}` }; }),
  };
}
/** 挑一個 bot 來做。taken＝已經在用的（不能再選） */
export const picks = ({ taken = [] } = {}) => ({ lanes: pickLanes(taken).map((l) => ({ id: l.id, name: l.name, mods: l.mods.map((x) => ({ id: x.id, name: x.name, sub: x.sub, off: x.off || x.used, face: faceOf(x.id, x.off ? "off" : "idle") })) })) });
/** 編輯一條技能 */
export function skill({ id }) {
  const k = getSkill(id);
  return k ? { id, name: k.name, when: k.when || "", then: k.then, effect: k.effect, scope: k.scope || [], period: periodText(k) || "", always: ALWAYS, effects: effectList().map((e) => ({ id: e.id, name: e.name, note: e.hint })), mods: MODULES.map((m) => ({ id: m.id, name: m.name })), eg: WHEN_EG, hint: thenHint() } : null;
}

/* ---------- 按下去 ---------- */

const told = new Map();        // 沒按就開始的那幾張：這句話帶來的全部（提示上按「復原」，規矩、換人做、新開的專案也一起收回）
const need = (id) => { const m = T.getMsg(id); if (!m) throw new Error("這一則已經不在了"); return m; };
/** 開始做。回傳接著要演的：哪一張、哪件事、是不是固定排程、是不是沒按就開始的 */
function begin(m, got = null, with_ = []) {
  const r = T.beginPlan(m);
  if (!r) return null;
  if (m.alone) { told.set(m.id, { got: { ...got, started: r }, with: with_ }); if (told.size > 10) told.delete(told.keys().next().value); }
  return { id: m.id, task: m.taskId, recurring: !!r.recurring, alone: !!m.alone };
}

export const giveActs = {
  /** 說一句話。job＝它當成問題回答了、你說「這是要交代的事」的那一則（照原本那句再交代一次）。cards 是還沒開始之前的樣子：不用你按的方案也先給你看一眼 */
  say({ text = "", job = "" }) {
    const from = job ? need(job) : null, said = toHant(String(from ? from.base : text)).trim().slice(0, SAY_MAX);
    if (!said) throw new Error("先說一件事");
    const { out, got, old, plan, visit } = T.talk(said, from), cards = out.map(card);
    return { cards, old, visit, go: plan ? begin(plan, got, out.filter((m) => ["skill", "change", "note"].includes(m.kind)).map((m) => m.id)) : null };
  },
  /** 照這樣做；always＝以後都直接開始，不用再按 */
  chatGo({ id, always = false }) {
    const m = need(id);
    if (always) T.goFromNow();
    const go = begin(m);
    if (!go) throw new Error("這個方案已經不在了，再說一次就好");
    if (always) T.tellGo();
    return go;
  },
  /** 你指定了誰來做：先給你看排好的樣子，再開始 */
  chatHand({ id, module }) {
    const m = T.handPlan(need(id), module), c = card(m);
    return { card: c, go: m.alone ? begin(m) : null };
  },
  chatDrop: ({ id }) => T.dropPlan(need(id)),
  /** 沒按就開始的：說一聲，不想做可以馬上收回 */
  chatTold({ id }) {
    const x = told.get(id);
    told.delete(id);
    if (x) tellStarted(x.got, () => { for (const i of x.with) T.patchMsg(i, { undone: true }); });
  },
  chatUndo({ id }) {
    const m = need(id);
    if (m.kind === "project") { const { say, back } = T.undoOpened(m); toast(say, { icon: "undo", ...(back ? { action: "拿回來", onAction: back } : {}) }); return; }
    toast((m.kind === "skill" ? T.undoSaved : m.kind === "note" ? T.undoNoted : T.undoChange)(m), { icon: "undo" });
  },
  /** 復原掉、刪掉的再拿回來（技能、專案） */
  chatKeep({ id }) { const m = need(id); if (m.kind === "project") T.openAgain(m); else T.keepSaved(m); },
  chatAdjust({ id, level, time = null, off = [], swap = {} }) {
    if (T.isPast(time)) throw new Error(T.PAST);
    T.adjustPlan(need(id), { level, time, off: new Set(off), swap });
    toast(T.ADJUSTED, { icon: "sliders" });
  },
  chatClear() { const back = T.clearTalk(); toast(T.CLEARED, { icon: "trash", action: "復原", onAction: back }); },
  skillSave({ id, ...x }) { if (!saveSkill(id, x)) throw new Error("「怎麼做」要寫一句話"); toast(SKILL_SAVED, { icon: "check" }); },
  skillDrop: ({ id }) => dropSkill(id),
};
