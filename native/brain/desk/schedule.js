// 排程（「進度」的另一面）：同一批事情的三種看法。寫什麼字、怎麼排，都在 app/js/console/schedule.js、everyday.js（跟網頁同一份）。
//   matrix    輕重緩急：四格，右邊比較急、上面比較重要
//   timeline  時間軸：會來不及的排最上面、今天的時間條、一站一站
//   recur     固定排程：每天自動做的、每週的班表
import { clockNow, desk, getTask, inbox, isReal, plan } from "../../../app/js/data/console.js";
import { PACES, dailyOn } from "../../../app/js/data/daily.js";
import { teamCount, teamText } from "../../../app/js/data/crew.js";
import { linkNote } from "../../../app/js/data/work.js";
import { hm } from "../../../app/js/core/format.js";
import { LEVEL, TASK_STATE, clockText, isLive, viewOf } from "../../../app/js/console/view.js";
import { whoText } from "../../../app/js/console/team.js";
import * as S from "../../../app/js/console/schedule.js";
import { EVERY, everyFacts, everyPace, everyPicks, everyRows, flipDaily, flipEvery, hourPicks, pickEvery, pickHours, pickNow, pickPace } from "../../../app/js/console/everyday.js";
import { aiMark, botFace, facesOf, faceOf, tag } from "./kit.js";
import { team } from "./bots.js";

const empty = (e) => ({ title: e.title, text: e.text });
const stateTag = (st) => { const x = TASK_STATE[st] || TASK_STATE.queued; return tag([x.cls, x.label]); };
const two = (n) => Math.round(n * 100) / 100;
/** 時間條上的一段：從一整天的百分之幾開始、多長 */
const part = (x) => ({ l: two(x.l), w: two(x.w), k: x.k || "" });

/* ---------------------------------------------------------------- 輕重緩急 */

function matrix() {
  const data = S.quads(), total = S.Q.reduce((n, lv) => n + data[lv].length, 0);
  return {
    fact: { n: data.P1.length, word: "件要馬上做", text: S.matrixSay(total) },
    jump: S.warnSay(plan().warnings), foot: S.matrixFoot(), empty: total ? null : empty(S.EMPTY.matrix()),
    quads: S.Q.map((lv) => ({ id: lv, ...S.quadName(lv), none: S.Q_NONE[lv], n: data[lv].length, more: Math.max(0, data[lv].length - S.Q_MAX), list: data[lv].slice(0, S.Q_MAX).map((v) => ({ id: v.id, title: v.title, tag: stateTag(v.state) })) })),
  };
}
/** 點一件事：看細節，或移到另一格 */
export function job({ id }) {
  const v = getTask(id) && viewOf(id);
  if (!v) return null;
  const n = teamCount(v);
  return {
    id, title: v.title, tag: stateTag(v.state), level: LEVEL[v.level].label, eta: v.etaText, now: v.nowText, team: team(v.steps), who: teamText(v), ais: n.byAi.map((x) => ({ ai: aiMark(x.ai), n: n.byAi.length > 1 ? x.n : 0 })),
    cells: S.Q.map((lv) => ({ id: lv, hint: LEVEL[lv].hint, name: v.level === lv ? "現在在這格" : S.quadName(lv).name, on: v.level === lv })), hint: S.MOVE_HINT,
  };
}
/** 一格裡全部的事 */
export function quad({ id }) {
  const list = S.quads()[id] || [];
  return { title: `${LEVEL[id]?.hint || ""}・${list.length} 件`, list: list.map((v) => ({ id: v.id, title: v.title, eta: v.etaText, tag: stateTag(v.state) })) };
}

/* ---------------------------------------------------------------- 時間軸 */

const warning = (w) => {
  const x = S.warnOf(w);
  return { id: `${w.taskId}/${w.kind}`, task: w.taskId, kind: w.kind, tag: x.tag, title: x.task.title, why: x.why, face: x.at ? faceOf(x.at, x.state || "todo") : null, fix: x.fix?.label || "", go: !!x.fix?.go };
};
/** 時間軸上的一列。每一種都用同一個樣子交出去，沒有的欄位是空的 */
function row(it, m, open) {
  const out = { id: it.key, kind: it.kind, big: "", small: "", text: it.text || "", sub: "", why: "", rest: "", left: "", pct: 0, task: it.r?.t.id || "", tag: null, face: null };
  if (it.kind === "older") return { ...out, text: S.olderSay(it.n, open) };
  if (it.kind === "now") return { ...out, text: S.TIMELINE.now, big: hm(m.now) };
  if (it.kind === "quiet") { const q = S.quietSay(m); return { ...out, big: hm(m.qStart), small: `到 ${hm(m.qEnd)}`, text: q.title, sub: q.text }; }
  if (it.kind === "none") { const e = S.EMPTY.timeline(); return { ...out, text: e.title, sub: e.text }; }
  if (!it.r) return out;
  const { t, x, sl, why } = it.r;
  if (it.kind === "done") return { ...out, big: hm(x.end), text: `${whoText(x)}做完了`, sub: t.title, tag: tag(["is-done", "完成"]) };
  const base = { ...out, text: x.text, sub: `${whoText(x)}・${t.title}`, face: faceOf(x, why === "off" ? "off" : x.state) };
  if (it.kind === "hold") { const h = S.HOLD[why]; return { ...base, tag: tag([h.cls, h.tag]), ...S.holdSay(it.r) }; }
  const [big, small] = S.timesOf(it.r);
  if (it.kind === "run") return { ...base, big, small, left: isReal() ? S.spentText(sl.start, m.now) : S.leftText(sl.end, m.now), pct: isReal() ? 0 : S.pctOf(sl, m.now) };
  return { ...base, big, small, why: S.waitsFor(it.r, m.now), tag: sl.needsYou ? tag(["", S.TIMELINE.ask]) : null };
}
function timeline(open) {
  const m = S.railModel(), d = S.dayBar(m);
  return {
    fact: { n: m.left, word: S.TIMELINE.fact, text: S.lastSay(m) }, warns: m.warnings.map(warning), ok: isReal() ? S.TIMELINE.clear : S.TIMELINE.ok,
    day: { title: d.title, sub: d.sub, say: d.say, now: two(d.now), quiet: d.quiet.map(part), parts: d.parts.map(part), keys: S.dayKeys().map(([k, t]) => ({ k, t })) },
    title: S.TIMELINE.title, redo: S.TIMELINE.redo, rows: S.railRows(m, open).map((it) => row(it, m, open)),
  };
}

/* ---------------------------------------------------------------- 固定排程 */

/** 每天自動做：沒交代的時候自己做的那幾件 */
function everyday(now) {
  const p = everyPace(now), on = dailyOn();
  return {
    title: EVERY.title, sub: EVERY.sub, label: EVERY.label, off: EVERY.off, on, pace: EVERY.pace, names: p.names.map((name, i) => ({ id: PACES[i].id, name })), at: PACES[p.at].id, text: p.text, why: p.why.map((x) => ({ ai: aiMark(x.ai), text: x.text })), need: p.need, fill: EVERY.fill,
    rows: everyRows(now).map((x) => ({ id: x.id, title: x.title, face: botFace(x.bot, x.st), gap: x.gap, line: x.line, why: x.why, on: x.on })),
  };
}
function recur(now) {
  const list = S.sortedRecur(), n = S.nextUp();
  return {
    fact: { n: S.recurCount(), word: S.RECUR.fact, text: S.recurSay() }, every: everyday(now),
    next: n ? { kick: S.RECUR.next, day: n.day, at: n.at, left: n.left, title: n.r.title, who: n.who, ...facesOf(n.r.modules) } : null, none: S.RECUR.none, title: S.RECUR.title, sub: S.RECUR.sub,
    rows: list.map((r) => ({ id: r.id, at: r.rule?.at || "", title: r.title, next: S.nextLine(r), say: r.cron, on: !!r.on, ...S.weekOf(r), ...facesOf(r.modules) })),
    more: S.RECUR.more, moreSub: S.RECUR.moreSub, says: S.RECUR_EXAMPLES, empty: list.length ? null : empty(S.EMPTY.recur()), go: S.EMPTY.recur().go,
  };
}
/** 點一條班表：當時怎麼說的、上一次／下一次、誰來做 */
export function repeat({ id }) {
  const r = desk.get().recurring.find((x) => x.id === id);
  return r ? { id, title: r.title, facts: S.recurFacts(r).map(([k, v]) => ({ k, v })), team: team(S.crewSteps(r), { ready: true }), edit: S.RECUR.edit, again: S.RECUR.again, drop: S.RECUR.drop, raw: r.text } : null;
}
/** 點一件每天自動做的：誰在做、多久一次、幾點到幾點、今天做了幾次 */
export function every({ id }) {
  const x = everyFacts(id);
  return x ? {
    id, title: x.title, face: botFace(x.bot, x.st), who: x.who, does: x.does, why: x.why, facts: x.facts.map(([k, v]) => ({ k, v })), task: x.taskId, see: EVERY.see, say: EVERY.say,
    now: x.taskId ? "" : EVERY.now, often: EVERY.often, gaps: everyPicks(id), when: EVERY.hours, hours: hourPicks(id),
  } : null;
}

/** view＝看哪一種；older＝時間軸上更早做完的有沒有展開 */
export function schedule({ view = "matrix", older = false } = {}) {
  const now = clockNow(), at = S.VIEWS.some(([id]) => id === view) ? view : "matrix";
  const { fact, ...x } = at === "matrix" ? matrix() : at === "timeline" ? timeline(older) : recur(now);
  return { at, segs: S.VIEWS.map(([id, name]) => ({ id, name })), clock: isLive ? "" : clockText(now), playing: !!desk.get().playing, inbox: inbox().length, note: linkNote(), fact, go: S.EMPTY.matrix().go, matrix: at === "matrix" ? x : null, line: at === "timeline" ? x : null, recur: at === "recur" ? x : null };
}

export const scheduleActs = {
  /** 移到另一格 */
  place: ({ id, level }) => { const t = getTask(id); if (t && t.priority?.level !== level) S.putIn(id, level); },
  /** 按下提醒旁邊的解法（「去同意」是換頁，不會來這裡） */
  fixWarn: ({ task, kind }) => { const w = plan().warnings.find((x) => x.taskId === task && x.kind === kind), fix = w && S.warnOf(w).fix; if (fix && !fix.go) S.applyFix(task, fix); },
  resched: () => S.redo(),
  repeatOn: ({ id }) => S.flipRecur(id),
  repeatDrop: ({ id }) => S.dropRecur(id),
  /** 沒交代的時候要不要自己做（整區的開關） */
  daily: ({ on }) => flipDaily(!!on),
  everyOn: ({ id }) => { flipEvery(id); return !!desk.get().recurring.find((x) => x.id === id)?.on; },
  pace: ({ id }) => pickPace(id),
  everyMin: ({ id, min }) => pickEvery(id, min),
  everyHours: ({ id, open, close }) => pickHours(id, open, close),
  /** 不等下一次，現在就做一次 */
  everyNow: ({ id }) => { pickNow(id); },
};
