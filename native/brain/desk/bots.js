// bot 區：誰正在做、誰等你、誰在待命；一個案子派了幾個 bot；名單上每一個 bot。還有它們的面板：看一個、改它、換角色、一家 AI、調度員。
import { clockNow, desk, getTask, viewCtx } from "../../../app/js/data/console.js";
import { LANES, MODULES, getModule } from "../../../app/js/data/dispatch.js";
import { CHIEF_IDEAS, CHIEF_NAME, SHAPES, chiefLook, chiefName, chiefNamed, getAi, getBot, kindName, listAis, listBots, nextLook, saveBot, teamOf, whoDoes } from "../../../app/js/data/crew.js";
import { OUT_ZONES, ZONES, casesOf, floorOf, markOf } from "../../../app/js/data/floor.js";
import { FIG_KINDS, FIG_MATS, LOOKS, isPic } from "../../../app/js/data/figures.js";
import { BOT_COLORS, botColor } from "../../../app/js/data/palette.js";
import { clockText, isLive, viewOf } from "../../../app/js/console/view.js";
import { linkNote } from "../../../app/js/data/work.js";
import { linkOf } from "../../../app/js/console/link.js";
import { NO_CASES, REST, ROW_GO, VIEW_NAMES, WAYS, alsoSay, bigOf, callOf, caseSay, casesSay, groupNote, groupSay, moreSay, restOf, rowSay, segCount } from "../../../app/js/console/bots.js";
import { CHIEF_SAY, NAME_HINT, aiCount, callHim, dressSay, dropAi, dropBot, dutyLine, dutyNotes, flipDuty, fromFacts, heldSay, homeSay, keepAi, keepBot, keepChief, nextColor, placesOf, seatDoes, seatSay, seatTag, wornBy, zoneSay } from "../../../app/js/console/botsheets.js";
import { FOLLOW, OWN_PIC, TABS, figFor, randomLook, wearSay } from "../../../app/js/console/lookpick.js";
import { holdText } from "../../../app/js/console/memo.js";
import { FACE, mateOf, stagesIn } from "../../../app/js/console/team.js";
import { light, picture } from "../shop/card.js";
import { usageBox } from "./overview.js";
import { aiMark, botFace, chiefFace, faceWith, faceOf, tag } from "./kit.js";

const VIEWS = ["work", "cases", "all"];
const floor = () => floorOf(desk.get(), viewCtx());
const words = ({ title, text }) => ({ title, text });
/** 自己放的圖有十幾萬個字：跟 Swift 來回都用代號，存的時候再換回來 */
const whole = (pic) => { const src = String(pic || "").startsWith("pic:") ? picture({ ref: pic }).src : pic; return isPic(src) ? src : ""; };

/* ---------------------------------------------------------------- 正在做 */

/** 出動在外的一個 bot：手上是哪件事、做到幾成 */
function out(b) {
  const j = b.job, work = b.zone === "work";
  return {
    id: b.id, name: b.name, face: botFace(b, b.zone), ai: aiMark(getAi(b.ai)), task: j.taskId, pct: work ? j.pct : null, big: work ? markOf(j, clockNow()) : "", text: j.text, title: j.title, also: alsoSay(b),
    note: work ? j.note : rowSay(b), more: work ? moreSay(b) : "", hard: !!j.hard, fix: !!j.fix, go: ROW_GO[b.zone] || "",
  };
}

/* ---------------------------------------------------------------- 案子 */

/** 一排隊伍：哪幾個 bot、各在幹嘛（框在一起的可以同時做）。ready＝還沒開始的：大家都醒著等出動 */
export function team(steps, { ready = false } = {}) {
  return stagesIn(steps).map((st) => ({
    done: !ready && st.every((s) => s.state === "done"),
    list: st.map((s) => {
      const fn = getModule(s.module)?.name || "", f = faceOf(s, ready ? "idle" : s.state), name = whoDoes(s)?.name || fn, mate = ready ? null : mateOf(s);
      return { id: s.id, name, fn: name === fn ? "" : fn, face: f, mate: mate ? faceOf(mate.who, mate.now ? "work" : "done") : null, st: ready ? "idle" : FACE[s.state] || "next" };
    }),
  }));
}
function caseBox(c) {
  const v = viewOf(c.id), { meta, sum, st } = caseSay(c, v);
  return {
    id: c.id, title: c.title, meta, tag: tag([st.cls, st.label]), team: v ? team(v.steps) : [], n: c.count.total, sum: sum.join("・"),
    ais: c.count.byAi.map((x) => ({ ai: aiMark(x.ai), n: c.count.byAi.length > 1 ? x.n : 0 })), say: `${c.title}。${st.label}。${c.count.total} 個 bot：${sum.join("、")}`,
  };
}

/* ---------------------------------------------------------------- 全部 bot */

const seat = (b) => ({ id: b.id, name: b.name, face: botFace(b, b.zone), does: seatDoes(b), tag: tag(seatTag(b)), say: seatSay(b) });

/** 還沒跳出去：剛交代的那件事點到的 bot 先當作待命（大數字照真的算） */
function wait(f, id) {
  const bots = f.bots.map((b) => (b.job?.taskId === id ? { ...b, zone: "idle", job: null } : b));
  return { ...f, bots, zones: Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z)])) };
}
/** view＝看哪一種（work｜cases｜all）；launch＝剛交代的那件事：它的 bot 排最前面；hold＝先讓它們站在架子上，等一下再跳出去 */
export function bots({ view = "work", launch = "", hold = false } = {}) {
  const real = floor(), f = launch && hold ? wait(real, launch) : real, now = clockNow(), t = launch ? getTask(launch) : null, call = callOf(t), mine = (b) => Number(b.job?.taskId === launch), [n, tail] = bigOf(view, f.counts);
  const lead = OUT_ZONES.find((z) => (z === "wait" || z === "stuck") && f.zones[z].length) || "", cases = view === "cases" ? casesOf(desk.get(), viewCtx(now)) : null;
  return {
    name: chiefName(), named: chiefNamed(), chief: chiefFace(f.counts.work ? "work" : "idle"), n, tail, line: restOf(f.counts), clock: isLive ? "" : clockText(now), playing: !!desk.get().playing, note: linkNote(),
    ais: f.byAi.map(({ ai, total, work }) => ({ id: ai.id, ai: aiMark(ai), total, work })), segs: VIEWS.map((id, i) => ({ id, name: VIEW_NAMES[i], n: segCount(id, f) })),
    call: call ? { ...call, who: [...new Set(teamOf(t).map((x) => x.bot.id))] } : null,
    zones: view === "work" ? OUT_ZONES.filter((z) => f.zones[z].length).map((z) => ({ id: z, label: ZONES[z].label, hint: ZONES[z].hint || "", lead: z === lead, list: [...f.zones[z]].sort((a, b) => mine(b) - mine(a)).map(out) })) : [],
    rest: words(REST(!!call)), idle: f.bots.filter((b) => b.zone === "idle").map((b) => ({ id: b.id, name: b.name, face: botFace(b, "idle") })),
    cases: cases ? { say: casesSay(cases), list: cases.map(caseBox), empty: cases.length ? null : words(NO_CASES) } : null,
    all: view === "all" ? { usage: usageBox(), groups: f.byAi.map((x) => ({ id: x.ai.id, ai: aiMark(x.ai), say: groupSay(x), note: groupNote(x.ai), seats: f.bots.filter((b) => b.ai === x.ai.id).map(seat) })), ways: WAYS } : null,
  };
}

/* ---------------------------------------------------------------- 看一個 bot、一家 AI */

export function bot({ id }) {
  const me = getBot(id), b = me && floor().bots.find((x) => x.id === id), j = b?.job;
  if (!b) return null;
  return {
    id, name: me.name, face: botFace(me, b.zone), ai: aiMark(getAi(me.ai)), duty: dutyLine(me), say: j ? "" : zoneSay(b), held: b.held ? heldSay(b.held) : "",
    job: j ? { task: j.taskId, inbox: b.zone === "wait" || b.zone === "stuck", k: { wait: "need", stuck: "stuck" }[b.zone] || "", label: ZONES[b.zone].label, text: j.text, sub: `${zoneSay(b)}，${j.note}` } : null,
    mods: me.mods.map((m) => ({ id: m, name: getModule(m).name, desc: getModule(m).desc, on: desk.get().modulesOn[m] !== false })),
    places: placesOf(me).map((p) => ({ id: p.id, icon: p.icon, name: p.name, text: holdText(p) })), on: wearing({ ...me, id }),
    kind: me.from ? kindName(me) : "", facts: fromFacts(me).map(([k, v]) => ({ k, v })), call: callHim(me),      // 自己報到的專案、Code：是哪一種、在做什麼、「交代它」那一顆
  };
}
export function ai({ id }) {
  const a = getAi(id);
  if (!a) return null;
  const list = floor().bots.filter((b) => b.ai === id), at = linkOf(id);
  return { id, ai: aiMark(a), n: list.length, say: aiCount(list.filter((b) => b.zone === "work").length, list.length), hint: a.hint || "", seats: list.map(seat), link: { line: at.line, tag: tag(at.tag) } };
}

/* ---------------------------------------------------------------- 改 bot、加 bot */

/** 身上這一套：造型、材質、顏色、自己的圖；長什麼樣、叫什麼。id＝誰的（動作錯開用） */
export function wearing({ look, mat = "matte", color = "", pic = "", id = "pick" }) {
  const d = { look, mat, color, pic: whole(pic) }, w = wearSay(d);
  return { wear: { look, mat, color, pic: light(d.pic) }, face: faceWith(d, figFor(color), id), name: w.name, sub: w.sub };
}
/** id 空的＝加一個新的（ai＝先放在哪一家）。一打開就把整張表交給 Swift，改到一半不會被重畫蓋掉 */
export function botEdit({ id = "", ai: home = "" } = {}) {
  const old = id ? getBot(id) : null;
  if (id && !old) return null;
  return {
    id, old: !!old, name: old?.name || "", ai: old?.ai || (getAi(home) ? home : listAis()[0].id), mods: old?.mods || [], on: wearing(old || { look: nextLook(), color: nextColor(), id: "new" }),
    home: old?.from ? homeSay(old) : "", hint: NAME_HINT, ais: listAis().map((a) => ({ id: a.id, ai: aiMark(a) })), can: !!old && listBots().length > 1,
    lanes: Object.entries(LANES).map(([lane, name]) => ({ id: lane, name, mods: MODULES.filter((m) => m.lane === lane).map((m) => ({ id: m.id, name: m.name })) })),
  };
}
/** 勾的功能會從誰手上換過來、放掉的交給誰 */
export const duties = ({ id = "", mods = [] } = {}) => dutyNotes(id ? getBot(id) : null, mods);

/* ---------------------------------------------------------------- 換角色 */

/** 挑角色的那一整張：50 個造型、5 種材質、18 種顏色。每一格的身體顏色由 Swift 拿現在這隻的顏色去套 */
export function looks({ chief = false } = {}) {
  const half = (id, name) => ({ id, name, fig: figFor(id) });
  return {
    tabs: TABS, own: OWN_PIC, kinds: FIG_KINDS.map((k) => ({ id: k.id, name: k.name, list: LOOKS.filter((l) => l.kind === k.id).map((l) => ({ id: l.id, name: l.name, face: faceWith({ look: l.id, mat: "matte", pic: "" }, figFor("silver"), l.id) })) })),
    mats: FIG_MATS.map((m) => ({ id: m.id, name: m.name })), colors: [...(chief ? [half(FOLLOW.id, FOLLOW.name)] : []), ...BOT_COLORS.map((c) => half(c.id, c.name))],
  };
}

/* ---------------------------------------------------------------- AI、調度員 */

const DOTS = () => BOT_COLORS.map((c) => ({ id: c.id, name: c.name, color: botColor(c.id).a }));
export function aiEdit({ id = "" } = {}) {
  const old = id ? getAi(id) : null;
  if (id && !old) return null;
  return { id, old: !!old, name: old?.name || "", shape: old?.shape || "hex", color: old?.color || "silver", shapes: SHAPES.map((x) => ({ id: x.id, name: x.name })), dots: DOTS(), can: !!old && listAis().length > 1 };
}
export const chief = () => ({ name: chiefNamed() ? chiefName() : "", place: CHIEF_NAME, named: chiefNamed(), say: CHIEF_SAY, ideas: CHIEF_IDEAS, on: wearing({ ...chiefLook(), id: "chief" }) });

export const botActs = {
  /** 打開、關掉它的一個功能 */
  duty: ({ id, on }) => flipDuty(id, on),
  botSave: ({ id = "", name, ai: home, mods, look, mat, color, pic = "" }) => { const b = keepBot(id ? getBot(id) : null, { name, ai: home, mods, look, mat, color, pic: whole(pic) }); return b.id; },
  botDrop: ({ id }) => { const b = getBot(id); if (b) dropBot(b); },
  /** 只換角色（不用進「改它」） */
  botWear: ({ id, look, mat, color, pic = "" }) => { if (!getBot(id)) return; saveBot({ id, look, mat, color, pic: whole(pic) }); dressSay(getBot(id)); },
  aiSave: ({ id = "", name, color, shape }) => keepAi(id ? getAi(id) : null, { name, color, shape }).id,
  aiDrop: ({ id }) => { const a = getAi(id); if (a) dropAi(a); },
  chiefSave: ({ name = "", look, mat, color = "", pic = "" }) => keepChief(name, { look, mat, color, pic: whole(pic) }),
  /** 隨機一身：盡量不跟別人一樣 */
  dice: ({ id = "", chief: boss = false }) => wearing({ ...randomLook(boss ? listBots().map((b) => b.look) : wornBy(id)), id: id || "pick" }),
};
