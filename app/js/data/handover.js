// ZOARÉ 調度台 — 交代一句話，從頭到尾都走這裡：打字的、用講的、iPhone 捷徑帶進來的，做的事一模一樣
//
//   handOver(text, pick)   換人做（以後文案給 Claude 寫）、開專案、記住的事（記住我們不賣仿冒品）、存規矩、排方案。alone＝不用再按「照這樣做」，可以直接開始（confirmPlan）
//   takeBack(got)          復原這一句帶來的全部：規矩、因此放行的、開始的事、記住的事、新開的專案
//
// 什麼時候 alone：平常都是（goesAlone；設定裡可以關）。不算的只有兩種：聽不出要交給誰、要用的功能關著 —— 那不是要他同意，是真的要他決定。

import { toHant } from "../core/hant.js";
import { give, goesAlone, reassign, undoRules, cancel, getTask, removeRecurring, putBack } from "./console.js";
import { takeProjects, openProject, closeProject, restoreProject, takeNotes, keepNotes, undoBring, placesToOpen, placeNew } from "./memory.js";
import { matchModules, tuckIn } from "./dispatch.js";
import { takeDuty, giveDuty, undoDuty } from "./crew.js";
import { askedIn } from "./say.js";
import { takeDaily, turnDaily, undoDaily } from "./dailysay.js";
import { mindOf, lateMind } from "./mind.js";

/** 交代一句話。pick＝聽不出要交給誰的時候，他指定的功能；asJob＝他說了「這是要交代的事」，問句也照做。started 由畫面填（confirmPlan 回傳的），復原才知道要收回哪一件 */
export function handOver(text, pick = "", { asJob = false } = {}) {
  const mind = mindOf(toHant(text), { asJob }), say = takeDuty(mind.text), duty = say.moves.length ? giveDuty(say.moves) : null;
  const { turns, rest: told } = asJob || pick ? { turns: [], rest: say.rest } : takeDaily(say.rest), daily = turns.length ? turnDaily(turns) : null;      // 「海巡多做幾次」：每天自動做的，直接調
  const { names, rest: words, open = "", shut: ids = [], lost = [] } = takeProjects(told), projects = [], noRoom = [], shut = ids.map(closeProject).filter(Boolean);      // noRoom＝自己開的滿 20 個了，沒開成的
  const openAll = (list) => { for (const n of list) { const r = openProject(n); if (r) projects.push(r); else noRoom.push(n); } };
  openAll(names);
  const { notes, rest } = takeNotes(words, { into: projects[0]?.project.id }), noted = notes.length ? keepNotes(notes).back : null;
  const got = rest ? give(rest, { asked: asJob || pick ? null : askedIn, asJob: asJob || !!pick, doubt: mind.doubt, late: lateMind }) : { skills: [], task: null, back: null, drop: [], auto: null, vague: [], stopped: [], missed: [] };
  const to = got.task && tuckIn(got.task.raw)?.to;
  if (to && placeNew(to)) openAll([to]);                  // 「把退款單放到聖誕專案」：那個專案還沒有，順便開好
  openAll(got.skills.flatMap(placesToOpen));      // 「以後聖誕的圖都放聖誕專案」：那個專案還沒有，順便開好
  if (got.task && pick) reassign(got.task.id, got.task.steps[0].id, pick);
  const task = got.task ? getTask(got.task.id) : null, unsure = !!task && !pick && !matchModules(task.raw).length && !task.steps.some((x) => x.pick || x.module === "code");      // 點名交給哪個專案、聽得出是改網站的，不用再問
  return { duty, daily, projects, noRoom, open, shut, lost, notes, noted, skills: got.skills, back: got.back || null, task, unsure, alone: goesAlone(got) && !unsure, started: null, drop: got.drop, auto: got.auto, vague: got.vague, stopped: got.stopped, missed: [...mind.took, ...got.missed] };
}

/** 復原。回傳要跟他說的那一句 */
export function takeBack({ projects = [], back = null, started = null, duty = null, daily = null, noted = null, shut = [] }) {
  undoDuty(duty?.back);
  undoDaily(daily?.back);
  const t = started?.task && getTask(started.task.id), late = t?.state === "done";
  if (t && !late && t.state !== "cancelled") cancel(t.id);
  if (started?.was) putBack(started.was);
  else if (started?.recurring && !started.again) removeRecurring(started.recurring.id);
  undoBring(noted);
  for (const p of shut) restoreProject(p);
  for (const p of projects) if (p.isNew) closeProject(p.project.id);
  const n = undoRules(back);
  return late ? "改回來了，已經做完的收不回來" : n ? `復原了，${n} 件停下來再等你` : "復原了";
}
