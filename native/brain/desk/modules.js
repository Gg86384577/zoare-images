// 功能與技能：每個功能開著沒、忙不忙，你存過的技能；點進去是一個功能（誰負責、在做什麼、要不要先問你）。
// 寫什麼字、怎麼算，都在 app/js/console/modules.js、module.js（跟網頁同一份）。
import { LANES, getModule, isOn } from "../../../app/js/data/dispatch.js";
import { botOf, getAi } from "../../../app/js/data/crew.js";
import { clockNow, desk } from "../../../app/js/data/console.js";
import { hm } from "../../../app/js/core/format.js";
import { askOf } from "../../../app/js/console/askrow.js";
import * as L from "../../../app/js/console/modules.js";
import * as M from "../../../app/js/console/module.js";
import { aiMark, botFace, faceOf, tag } from "./kit.js";

const { MOD } = M;
const words = ([title, text]) => ({ title, text });
/** 一條技能一列（專案那一頁也用） */
export const rule = (k) => ({ id: k.id, name: k.name, on: isOn(k), ...L.skillLine(k) });

function works() {
  const s = L.stats();
  return {
    off: L.OFF_NOTE,
    lanes: s.lanes.map((l) => ({
      id: l.id, name: l.name, n: l.load, pct: L.lanePct(l, s.top), top: L.isTop(l, s.top), live: l.busy, note: L.laneNote(l),
      mods: l.mods.map((m) => ({ id: m.id, name: m.name, face: faceOf(m.id, L.ST[m.st].face), tag: tag(L.ST[m.st].tag), sub: L.subText(m), on: !m.off, live: m.st === "busy", pct: m.st === "busy" ? L.stepPct(m.running.step) : null })),
    })),
    fact: { n: s.on, word: "個功能開著", text: L.nowText(s) },
  };
}
function rules() {
  const skills = desk.get().skills, none = L.noSkills();
  return {
    none: skills.length ? null : none, groups: L.skillGroups(skills).map((g) => ({ id: g.id, name: g.name, hint: g.hint, list: g.list.map(rule) })), title: L.MORE_SKILLS.title, sub: L.MORE_SKILLS.sub, says: L.SKILL_EXAMPLES,
    fact: { n: skills.length, word: "條你說過的規矩", text: L.usesText(skills) },
  };
}
/** tab＝works 功能｜skills 技能 */
export function modules({ tab = "works" } = {}) {
  const at = tab === "skills" ? "skills" : "works", { fact, ...x } = at === "skills" ? rules() : works();
  return { title: "功能與技能", at, segs: [{ id: "works", name: "功能" }, { id: "skills", name: "技能" }], fact, works: at === "works" ? x : null, skills: at === "skills" ? x : null };
}

/** 正在做的那一站；沒在做事就說為什麼 */
function doing(on, w) {
  const r = w.running;
  return r
    ? { task: r.task.id, title: r.task.title, text: r.step.text, sub: M.runSay(r.step), live: true, pct: L.stepPct(r.step) }
    : { task: "", title: on ? MOD.free : MOD.shut, text: M.idleText(on, w), sub: "", live: false, pct: null };
}
const waiting = (r, now, on) => { const q = M.queueState(r, now, on); return { id: `${r.task.id}/${r.step.id}`, task: r.task.id, title: r.task.title, text: r.step.text, side: q.tag === null ? q.text : "", tag: q.tag === null ? null : tag([q.tag, q.text]) }; };

/** 一個功能。沒有這個功能回傳 { gone } */
export function module({ id }) {
  const m = getModule(id);
  if (!m) return { gone: words(MOD.gone), one: null };
  const now = clockNow(), w = M.workOf(id, now), on = desk.get().modulesOn[id] !== false, st = M.stateOf(on, w), [k, label, look] = M.STATE[st], b = botOf(id), ai = getAi(b?.ai), asks = M.asksIn(id), hand = w.queue.length + (w.running ? 1 : 0);
  return {
    gone: null,
    one: {
      id, name: m.name, lane: LANES[m.lane], desc: m.desc, face: faceOf(id, look), tag: tag([k, label]),
      nums: [{ n: w.queue.length, text: MOD.nums[0] }, { n: w.done.length, text: MOD.nums[1] }, M.lastNum(id)],
      who: { title: MOD.who, name: b?.name || MOD.nobody, ai: ai && ai.name !== b?.name ? aiMark(ai) : null, swap: MOD.swap }, on, word: M.switchWord(on), note: M.switchSay(on, hand),
      now: { head: MOD.now, ...doing(on, w) },
      queue: { title: MOD.queue, none: M.queueNone(m), go: MOD.give, rows: w.queue.map((r) => waiting(r, now, on)) },
      done: { title: MOD.done, none: MOD.doneNone, rows: w.done.map((r) => ({ id: `${r.task.id}/${r.step.id}`, task: r.task.id, title: r.task.title, text: r.step.out || m.done, at: r.step.end ? hm(r.step.end) : "" })) },
      asks: { title: MOD.asks, sub: asks.length ? MOD.asksSub : "", none: M.asksNone(m), rows: asks.map((a) => askOf(a, { module: id, when: M.WHEN[a.id] })) }, out: m.out ? { span: M.spanText(), text: MOD.out } : null,
      skills: { title: MOD.skills, none: M.skillsNone(m), go: MOD.tell, say: `以後${m.name}都`, rows: M.skillsOn(id).map((x) => ({ id: x.id, name: x.name, kick: M.skillKick(x, id), on: isOn(x) })) },
    },
  };
}
/** 換人：可以交給誰 */
export function movers({ id }) {
  const m = getModule(id);
  return m ? { title: `「${m.name}」交給誰`, sub: MOD.swapSay, mine: MOD.mine, groups: M.moversOf(id).map((g) => ({ id: g.ai.id, ai: aiMark(g.ai), bots: g.bots.map((x) => ({ id: x.bot.id, name: x.bot.name, does: x.does, mine: x.mine, face: botFace(x.bot, "idle") })) })) } : null;
}

export const moduleActs = {
  moduleOn: ({ id, on }) => { if (getModule(id) && (desk.get().modulesOn[id] !== false) !== !!on) L.flipModule(id); return desk.get().modulesOn[id] !== false; },
  moduleTo: ({ id, bot }) => M.giveTo(id, bot),
};
