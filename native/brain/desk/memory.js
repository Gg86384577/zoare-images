// 專案與記憶：所有 AI 共用的那一份。每個專案、一個專案、一個 AI 記得的，還有改一件、開專案、從別的 AI 搬進來、整份帶過去。
// 寫什麼字、怎麼算，都在 app/js/console/memo.js、projects.js、project.js、mind.js（跟網頁同一份）。
import { ASK_AI, aiMemory, getNote, getProject, listProjects, stillThere, usersOf } from "../../../app/js/data/memory.js";
import { getAi, listAis } from "../../../app/js/data/crew.js";
import { linkNote } from "../../../app/js/data/work.js";
import * as T from "../../../app/js/console/memo.js";
import { MEM, addSay, aiSay, allSay, madeNow, memCounts } from "../../../app/js/console/projects.js";
import { ONE, commonSay, holdsSay, rulesHere, thingsHere, whoSay } from "../../../app/js/console/project.js";
import { MIND, mindOf, mindSay } from "../../../app/js/console/mind.js";
import { aiMark, botFace } from "./kit.js";
import { folder } from "./overview.js";
import { rule } from "./modules.js";

const part = ([title, sub]) => ({ title, sub }), words = ([title, text]) => ({ title, text });
/** 記住的一件事、做好的一份東西：place＝要不要寫在哪個專案 */
const note = (n, place) => ({ id: n.id, text: n.text, line: T.noteLine(n, place), on: !!n.on });
const made = (n, place) => ({ id: n.id, text: n.text, line: T.madeLine(n, place), task: stillThere(n) ? n.task : "" });
const place = (p, text) => ({ id: p.id, icon: p.icon, name: p.name, text });

export function projects() {
  const list = listProjects(), n = memCounts();
  return {
    title: MEM.title, sub: MEM.sub, nums: MEM.nums.map(([k, text]) => ({ n: n[k], text })), note: linkNote(), list: part(MEM.list), all: place({ id: "all", icon: "star", name: MEM.all }, allSay()), folders: list.map((p) => folder(p)), add: { title: MEM.add, text: addSay(list.length) },
    ais: { title: MEM.ais, rows: aiMemory().map((x) => ({ id: x.ai.id, ai: aiMark(x.ai), text: aiSay(x) })) }, move: words(MEM.move), bring: MEM.bring, carry: MEM.carry, made: { title: MEM.made, rows: madeNow().map((x) => made(x, true)) }, safe: MEM.safe,
  };
}
/** 一個專案（id＝all 是「大家都要知道」）。收掉了回傳 { gone }：復原之後會自己回來 */
export function project({ id }) {
  const p = getProject(id);
  if (!p) return { gone: words(ONE.gone), one: null };
  const bots = usersOf(id), { mine, common } = rulesHere(p), { notes, made: done } = thingsHere(id);
  return {
    gone: null,
    one: {
      id, name: p.name, holds: holdsSay(p), who: whoSay(id, bots.length), bots: bots.slice(0, id === "all" ? 7 : 5).map((b) => ({ id: b.id, name: b.name, face: botFace(b) })), note: linkNote(), carry: ONE.carry, edit: id === "all" ? "" : ONE.edit,
      rules: { ...part(ONE.rules), none: ONE.rulesNone, rows: mine.map(rule) }, also: common ? place(getProject("all"), commonSay(common)) : null,
      notes: { ...part(ONE.notes), none: ONE.notesNone, rows: notes.map((n) => note(n)) }, hint: T.addHint(id), add: ONE.add, made: { ...part(ONE.made), rows: done.map((n) => made(n)) },
    },
  };
}
/** 一個 AI 記得的 */
export function mind({ ai: id }) {
  const ai = getAi(id), me = ai && aiMemory().find((x) => x.ai.id === id);
  if (!me) return { gone: words(MIND.gone), one: null };
  const x = mindOf(id, me);
  return {
    gone: null,
    one: {
      id, ai: aiMark(ai), sub: mindSay(id, me), note: linkNote(), bring: MIND.bring, carry: MIND.carry, notes: { ...part(MIND.put), none: MIND.none, rows: x.notes.map((n) => note(n, true)) },
      places: { ...part(MIND.see), rows: x.places.map((p) => place(p, T.holdText(p))) }, made: { title: MIND.made, rows: x.made.map((n) => made(n, true)) },
    },
  };
}

/** 改一件：內容、放在哪個專案 */
export const noteEdit = ({ id }) => { const n = getNote(id); return n ? { id, text: n.text, from: T.noteFrom(n), at: n.project, places: T.notePlaces() } : null; };
/** 開一個專案（沒給 id）、改一個專案 */
export function projectEdit({ id = "" } = {}) {
  const p = id && id !== "all" ? getProject(id) : null, X = T.PROJ;
  if (id && !p) return null;
  return p
    ? { id, title: X.edit, name: p.name, eg: "", hint: "", own: !!p.own, words: p.own ? p.words.join("、") : "", wordsName: X.words, wordsHint: X.wordsHint, note: "", close: X.close, back: p.own ? "" : X.back, save: "存好" }
    : { id: "", title: X.open, name: "", eg: X.eg, hint: X.hint, own: false, words: "", wordsName: "", wordsHint: "", note: X.auto, close: "", back: "", save: "開好" };
}

let last = null;           // 剛剛搬進來的那一次：復原用
/** 從別的 AI 搬進來：三步。貼上來的那一段先看有幾件、略過哪幾行（不會先存） */
export const bring = ({ ai = "" } = {}) => ({ title: T.BRING.title, which: T.BRING.which, ais: listAis().map((a) => ({ id: a.id, ai: aiMark(a) })), at: getAi(ai)?.id || listAis()[0]?.id || "", ask: T.BRING.ask, line: ASK_AI, copy: T.BRING.copy, copied: T.BRING.copied, paste: T.BRING.paste, eg: T.BRING.eg, safe: T.BRING.safe, go: T.BRING.go });
const skipped = (lines) => ({ skip: lines, skipSay: lines.length ? T.skipSay(lines) : "" });
export const bringSee = ({ text = "" } = {}) => { const { n, say, skip } = T.bringLook(String(text)); return { n, say, ...skipped(skip) }; };
/** 整份帶去給別的 AI；id 有給就只帶那個專案 */
export const carry = ({ id = "" } = {}) => { const { title, say, text, copied } = T.carryOf(id && getProject(id) ? id : ""); return { title, say, text, copied }; };

export const memoryActs = {
  /** 記下一句：回傳有沒有記進去 */
  noteAdd: ({ project: at, text }) => T.jotDown(at, String(text || "")),
  noteOn: ({ id, on }) => { if (getNote(id)) T.flipNote(id, !!on); return !!getNote(id)?.on; },
  noteSave({ id, text, project: at }) { if (!T.keepNote(id, String(text || ""), at)) throw new Error("寫一句要記住的事，最少 2 個字"); },
  noteDrop: ({ id }) => T.dropNote(id),
  /** 開一個專案：回傳新的那一個 */
  projectNew({ name }) { const r = T.startProject(String(name || "")); if (r.why) throw new Error(r.why); return r.id; },
  projectSave: ({ id, name, words: list }) => T.keepProject(id, String(name || ""), getProject(id)?.own ? String(list || "") : undefined),
  projectDrop: ({ id }) => T.dropProject(id),
  /** 真的搬進來：回傳搬了幾件、放到哪裡；什麼都沒搬到是 null（提示上會說為什麼） */
  bringIn({ ai, text }) {
    const r = T.bringNow(ai, String(text || ""));
    if (!r) return null;
    last = r;
    return { n: r.added.length, word: T.BRING.got, notes: T.bringNotes(r), places: r.places.map((x) => place(x.project, `放進 ${x.n} 件`)), wrong: T.BRING.wrong, ok: T.BRING.ok, ...skipped(r.skipped) };
  },
  bringUndo() { if (last) T.bringBack(last); last = null; },
};
