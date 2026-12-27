// QBI bot 每一頁都會用到的小零件：bot 的臉、AI 的標誌、狀態小標、一件事的一行、整棵樹、一張「等你處理」的卡片。
// 寫什麼字、什麼時候出現，一律用網頁版（app/js/console）那一份；這裡只把它排成 Swift 好讀的樣子。
import { aiOf, botOf, chiefLook, chiefName, getAi, whoDoes } from "../../../app/js/data/crew.js";
import { getLook } from "../../../app/js/data/figures.js";
import { botColor } from "../../../app/js/data/palette.js";
import { clockNow, getTask, inbox } from "../../../app/js/data/console.js";
import { getModule } from "../../../app/js/data/dispatch.js";
import { chiefFig, phase } from "../../../app/js/console/botface.js";
import { FACE, sayTeam, stagesIn, whoText } from "../../../app/js/console/team.js";
import { jobOf, nodeOf, stageState, teamSize, withText } from "../../../app/js/console/treeview.js";
import { afterOf, againWords, agreeWord, canCall, draftOf, moneyIn, needHead, needKey, noUndoText, stuckTip, stuckWhy, whyAsk } from "../../../app/js/console/inbox.js";
import { light, shot } from "../shop/card.js";

/* ---------- 臉 ---------- */

/** 一個角色：look 造型、mat 材質、fig 身上三個顏色、pic 自己放的圖（有就不畫眼睛）、眼睛在哪多大、k 動作錯開多少、st 現在的表情 */
function face({ look, mat, pic }, fig, id, st) {
  const l = getLook(look), r = (n) => Math.round(n * 1e4) / 1e4;
  return { look: l.id, mat: mat || "matte", fig, pic: pic ? light(pic) : "", k: phase(id), ex: r((l.ex[0] + l.ex[1]) / 2), gap: r(l.ex[1] - l.ex[0]), ey: r(l.ey), es: l.size, eye: l.eye, st };
}
/** 還沒存的樣子（挑角色的時候） */
export const faceWith = (wear, fig, id, st = "idle") => face(wear, fig, id, st);
export const botFace = (bot, st = "idle") => (bot ? face(bot, botColor(bot.color).fig, bot.id, st) : null);
export const chiefFace = (st = "idle", as = chiefLook()) => face(as, chiefFig(as.color), "chief", st);
/** 那個 bot 的臉（st＝那一站的狀態）。給功能的代號或一站都可以 */
export const faceOf = (x, st = "todo") => botFace(typeof x === "string" ? botOf(x) : whoDoes(x), FACE[st] || st);
/** AI 的小標誌：一家一種形狀＋顏色 */
export const aiMark = (ai) => (ai ? { name: ai.name, shape: ai.shape, color: botColor(ai.color).a } : null);
export const aiOfMod = (moduleId) => aiMark(aiOf(moduleId));
export { chiefName, getAi };

/** 一條固定排程、一個方案會派出去的：最多幾張臉、還有幾個沒畫 */
export const facesOf = (modules, max = 3) => { const ids = [...new Set(modules)]; return { faces: ids.slice(0, max).map((id) => faceOf(id, "idle")), more: Math.max(0, ids.length - max) }; };

/* ---------- 小標、一件事的一行 ---------- */

/** 小標：k 是哪一種顏色（run｜need｜stuck｜done｜wait｜空的） */
export const tag = (x) => (x ? { k: String(x[0] || "").replace(/^is-/, ""), t: x[1] } : null);
/** 一件事的一行。v＝viewOf() 的結果 */
export function job(v) {
  const x = jobOf(v);
  return { id: v.id, lead: x.lead, eta: x.eta, tag: tag(x.tag), title: v.title, sub: x.sub, face: botFace(x.bot, x.face), segs: v.steps.map((s) => s.state), st: v.state };
}

/* ---------- 樹 ---------- */

function node(s, opt) {
  const x = nodeOf(s, opt), ready = !!opt.ready;
  return {
    id: s.id, name: s.name, st: ready ? "ready" : s.state, who: x.who, tag: tag(x.tag), note: x.note, at: x.at, solved: x.solved,
    fix: x.fix ? { face: faceOf(x.fix.who, "run"), text: x.fix.text } : null, face: faceOf(s, ready ? "idle" : s.state), pct: s.pct === null ? null : Math.round((s.pct || 0) * 1000) / 1000,
    lines: [], hot: "",                 // 方案裡多寫的幾行、要注意的那一行（紅字）
  };
}
/** 一件事的整棵樹：調度員 → 一段一段（同一段的並排） */
export function branch(v, { ready = false, look } = {}) {
  return {
    chief: chiefFace(!ready && v.state === "running" ? "work" : "idle"), name: chiefName(), team: `分給 ${teamSize(v)} 個 bot`, say: sayTeam(v, ready),
    stages: stagesIn(v.steps).map((st) => ({ st: ready ? "todo" : stageState(st), with: st.length > 1 ? withText(st) : "", nodes: st.map((s) => node(s, { ready, look })) })),
  };
}

/* ---------- 等你處理的一張卡片 ---------- */

const facts = (list) => list.map(([k, v]) => ({ k, v }));
/** 這一站準備送出去的東西長什麼樣：貼文（有宣傳圖）、訂單（金額印最大）、訊息、檔案 */
function draft(item, full) {
  const d = draftOf(item.task, item.step), money = moneyIn(d), rest = money ? money.rest.slice(0, full ? 9 : 1) : d.facts;
  return {
    label: d.label, money: money ? { about: money.about.trim(), n: money.n } : null, lines: money ? [] : full ? d.lines : d.lines.slice(0, 3), post: !!d.poster,
    poster: (d.poster || []).map((x) => ({ shot: shot(x), n: x.g })), facts: facts(money || full || (!d.poster && !d.lines.length) ? rest : []),
  };
}
/** 要你同意的那一塊：草稿、同意之後會怎樣、收不回來的提醒、為什麼問你 */
export function askBlock(item, full = false) {
  const a = afterOf(item);
  return { key: needKey(item), yes: agreeWord(item.step), draft: draft(item, full), after: a.text, why: a.why, lock: item.step.gate?.hard ? noUndoText(item.step.gate) : "", ask: full ? whyAsk(item.step) : "" };
}
/** 卡住的那一塊：卡在哪、可以怎麼做；help＝要不要放「叫 bot 解決」；more＝按「再試一次」先開一張面板，讓你補一句 */
export const stuckBlock = (item) => ({ key: needKey(item), why: stuckWhy(item.step), tip: stuckTip(item.step, item.task.round), help: canCall(item), more: !!againWords(item), sent: !!item.step.lost });
export function need(item, full = false) {
  const { task, step, kind } = item, h = needHead(item, clockNow()), stuck = kind === "stuck";
  return {
    key: needKey(item), task: task.id, title: task.title, face: faceOf(step, stuck ? "stuck" : "wait"), meta: `${h.level}・${h.word}${h.ago ? ` ${h.ago}` : ""}了`, say: h.say,
    ask: stuck ? null : askBlock(item, full), stuck: stuck ? stuckBlock(item) : null,
  };
}
/** 用代號找回是哪一件、哪一站（key＝「任務/站」）；已經處理掉的丟一句話 */
export function itemOf(key) {
  const [t, s] = String(key).split("/"), hit = inbox().find((x) => x.task.id === t && x.step.id === s);
  if (hit) return hit;
  const task = getTask(t), step = task?.steps.find((x) => x.id === s);
  if (!step || !["wait", "stuck"].includes(step.state)) throw Object.assign(new Error("這一件已經處理好了"), { known: true });
  return { task, step, kind: step.state === "stuck" ? "stuck" : "approve", module: getModule(step.module) };
}
export { whoText };
