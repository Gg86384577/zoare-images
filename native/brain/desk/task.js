// 一件事的細節：你說了什麼 → 調度員怎麼判斷 → 整棵樹走到哪一站（等你的那一站直接在上面決定）→ 為什麼這樣排。
import { getTask } from "../../../app/js/data/console.js";
import { getModule } from "../../../app/js/data/dispatch.js";
import { chiefName, getAi, whoDoes } from "../../../app/js/data/crew.js";
import { placeText } from "../../../app/js/data/memory.js";
import { faceOfTask } from "../../../app/js/console/treeview.js";
import { viewOf, when } from "../../../app/js/console/view.js";
import { needShop } from "../../../app/js/console/inbox.js";
import { NO_SKILL, PAUSED_ASK, askOn, callOff, flipPause, isOver, judgeOf, levelHint, levelNow, levelsOf, moveTo, movesOf, pickLevel, routeSteps, stepOf, stripOf, whyOf } from "../../../app/js/console/task.js";
import { FACE } from "../../../app/js/console/team.js";
import { aiMark, askBlock, botFace, branch, faceOf, stuckBlock, tag, whoText } from "./kit.js";

const alive = (id) => { const t = getTask(id); return t && t.state !== "draft" ? t : null; };

export function task({ id }) {
  needShop(globalThis.ZO_CHANGED);
  const t = alive(id);
  if (!t) return { gone: true, id };
  const v = viewOf(t), s = stripOf(t, v), x = faceOfTask(t), why = whyOf(t), over = isOver(t);
  // 等你的、卡住的那一站下面直接接著可以決定的那一塊
  const asks = Object.fromEntries(t.steps.map((st) => {
    const how = askOn(t, st), item = { task: t, step: st, kind: st.state === "stuck" ? "stuck" : "approve", module: getModule(st.module) };
    return [st.id, how ? { how, ask: how === "ask" ? askBlock(item, true) : null, stuck: how === "stuck" ? stuckBlock(item) : null, text: how === "paused" ? PAUSED_ASK : "", hot: st.state === "stuck" } : null];
  }).filter(([, a]) => a));
  return {
    gone: false, id, title: t.title, tag: tag(s.tag), lead: `${s.lead}・${t.kind === "scheduled" ? "固定排程" : `${when(t.at)}交代`}`, face: botFace(x?.bot, FACE[x?.state] || "idle"), now: v.nowText, segs: v.steps.map((y) => y.state), prog: s.prog,
    by: t.kind === "scheduled" ? "固定排程" : "你說", raw: t.raw || t.title, judge: judgeOf(t, v), tree: branch({ ...v, steps: routeSteps(t, v) }, { look: (y) => placeText(y, t) }), asks,
    whyTitle: `${chiefName()}為什麼這樣排`, why: why.why, skillTitle: `照這些技能做${why.skills.length ? `（${why.skills.length}）` : ""}`, skills: why.skills.map((k) => k.name), noSkill: why.skills.length ? "" : NO_SKILL(), over, paused: t.state === "paused",
    ends: v.state === "done",
  };
}

/** 點一站之後的面板 */
export function step({ id, step: sid }) {
  const t = alive(id), s = t?.steps.find((x) => x.id === sid);
  if (!s) return null;
  const x = stepOf(t, s), bot = whoDoes(s);
  return { title: x.title, who: whoText(s), face: faceOf(s, s.state), ai: aiMark(getAi(bot?.ai)), tag: tag(x.tag), st: s.state, rows: x.rows.map(([k, v]) => ({ k, v })), full: x.full, place: x.place, move: x.move, bot: bot?.id || "", module: s.module };
}
/** 輕重緩急那個面板 */
export const levels = ({ id }) => { const t = alive(id); return t ? { say: levelNow(t), hint: levelHint(), list: levelsOf(t) } : null; };
/** 改派那個面板。step＝先選哪一站。bot＝點名某一個專案、Code，其他的是功能 */
export function moves({ id, step: sid }) {
  const x = movesOf(alive(id), sid);
  return x ? { ...x, lanes: x.lanes.map((l) => ({ name: l.name, mods: l.mods.map(({ bot, ...m }) => ({ ...m, face: bot ? botFace(bot, "idle") : faceOf(m.id, m.state) })) })) } : null;
}

export const taskActs = {
  pause: ({ id }) => flipPause(id),
  level: ({ id, level }) => { const t = alive(id); if (t) pickLevel(t, level); },
  move: ({ id, step: sid, to }) => moveTo(id, sid, to),
  callOff: ({ id }) => callOff(id),
};
