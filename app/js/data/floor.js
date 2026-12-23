// ZOARÉ 調度台 — 機器人區的資料：每個機器人（＝一個模組）現在在哪一區、手上是哪件事
//
// 待命區的座位是固定的。被調度員點到名的機器人「出動」到工作區，做完回原本的座位：
//   work  工作中（正在做某一站）
//   wait  等你同意（做到要你點頭的地方停下來）
//   stuck 卡住了（要你看一下）
//   next  排隊等上場（事情已經派給它：前一站做完、時間到，它就開始）
//   idle  待命（在座位上）
//   off   關著（在座位上，不接事）
//
// 只算資料、不碰畫面，所以可以直接測。資料從調度台的狀態來（tasks、modulesOn、settings、clock）。

import { MODULES, getModule, earliestStart } from "./dispatch.js";
import { hm, rel } from "../core/format.js";

const SKIP = new Set(["draft", "cancelled", "paused", "done"]);
const LANE_ORDER = ["cs", "ops", "content", "data"];
const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };

/** 待命區座位的順序：照「客人／貨與單／內容／數字與檔案」排，同一類照原本的順序。固定不變，機器人回來坐同一個位子 */
export const SEATS = [...MODULES].sort((a, b) => LANE_ORDER.indexOf(a.lane) - LANE_ORDER.indexOf(b.lane)).map((m) => m.id);

/** 出動在外的四種狀態（照畫面由上到下的順序） */
export const OUT_ZONES = ["work", "wait", "stuck", "next"];
export const ZONES = {
  work: { label: "工作中", hint: "同時在做" },
  wait: { label: "等你同意", hint: "做到一半，等你點頭" },
  stuck: { label: "卡住了", hint: "要你看一下" },
  next: { label: "排隊等上場", hint: "前一站做完就接手" },
  idle: { label: "待命" },
  off: { label: "關著" },
};

/** 「25 分鐘後開始」「今天 20:10 開始」：數字結尾的補一個空格，讀起來才不會黏在一起 */
const startsAt = (t, now, tail = "開始") => { const r = rel(t, now); return r === "剛剛" ? `馬上${tail}` : `${r}${/\d$/.test(r) ? " " : ""}${tail}`; };

/** 做到哪了：0～100 */
export const pctOf = (step, now) => Math.round(Math.min(1, Math.max(0, (now - step.start) / Math.max(1, (step.end || 0) - step.start))) * 100);

/** 排隊的那一站為什麼還沒開始（一句話） */
function waitingWhy(job, { now, window, busy }) {
  const { step, first, prev } = job;
  const mod = getModule(step.module);
  if (!first) return `接在「${getModule(prev.module)?.name || "前一站"}」後面`;
  if (step.notBefore && step.notBefore > now) return startsAt(step.notBefore, now);
  const open = earliestStart(step, now, window);
  if (open > now) return step.avoid?.length && earliestStart(step, now) > now ? `你說這個時段不做，${startsAt(open, now, "繼續")}` : `安靜時段不對外發送，${startsAt(open, now, "繼續")}`;
  if (busy) return `「${mod?.name || "它"}」忙完手上的就接`;
  if (step.gate && !step.approved) return "準備好了，馬上問你";
  return "馬上開始";
}

/**
 * 機器人區現在的樣子。
 * state＝調度台的狀態（desk.get()）；回傳：
 *   bots   — 每個機器人一筆，照座位順序：{ id, name, mono, tone, lane, desc, zone, off, job, more, held }
 *            job＝它手上最要緊的那一站：{ taskId, stepId, title, text, level, kind, note, start, end, pct, hard, gateText, since }
 *            more＝除了這一站，後面還排了幾站；held＝它關著的時候，有幾站在等它
 *   zones  — { work: [...], wait: [...], stuck: [...], next: [...] }（出動在外的，照座位順序）
 *   counts — { work, wait, stuck, next, idle, off, out, total }
 *   line   — 調度員的一句話
 */
export function floorOf(state, { now = state?.clock || Date.now() } = {}) {
  const on = state?.modulesOn || {};
  const window = state?.settings?.window;
  const rows = new Map(SEATS.map((id) => [id, { run: null, stuck: [], wait: [], next: [] }]));
  const live = (state?.tasks || []).filter((t) => !SKIP.has(t.state))
    .sort((a, b) => (LV[a.priority?.level] || 4) - (LV[b.priority?.level] || 4) || (a.due || Infinity) - (b.due || Infinity) || (a.at || 0) - (b.at || 0));
  for (const t of live) {
    const steps = t.steps || [];
    const cur = steps.findIndex((x) => x.state !== "done");
    if (cur < 0) continue;
    for (let i = cur; i < steps.length; i++) {
      const x = steps[i];
      const row = rows.get(x.module);
      if (!row) continue;
      const job = { task: t, step: x, first: i === cur, prev: i > cur ? steps[i - 1] : null };
      if (x.state === "run") { if (!row.run) row.run = job; }
      else if (x.state === "stuck") row.stuck.push(job);
      else if (x.state === "wait") row.wait.push(job);
      else if (x.state === "todo") row.next.push(job);
    }
  }
  const view = (job, zone, busy) => {
    const { task: t, step: x } = job;
    const base = { taskId: t.id, stepId: x.id, title: t.title, text: x.text, level: t.priority?.level || "P4", kind: t.kind === "scheduled" ? "scheduled" : "given", first: job.first };
    if (zone === "work") return { ...base, start: x.start, end: x.end, pct: pctOf(x, now), note: x.end ? `約 ${hm(x.end)} 好` : "正在做" };
    if (zone === "wait") return { ...base, since: x.since, hard: !!x.gate?.hard, gateText: x.gate?.text || x.text, note: `等你同意：${x.gate?.text || x.text}` };
    if (zone === "stuck") return { ...base, note: x.why || "需要你看一下" };
    return { ...base, note: waitingWhy(job, { now, window, busy }) };
  };
  const bots = SEATS.map((id) => {
    const m = getModule(id);
    const r = rows.get(id);
    const off = on[id] === false;
    // 排隊的：輪到它的（那件事的下一站就是它）排前面
    const next = [...r.next].sort((a, b) => Number(b.first) - Number(a.first));
    const zone = r.run ? "work" : r.stuck.length ? "stuck" : r.wait.length ? "wait" : off ? "off" : next.length ? "next" : "idle";
    const main = r.run || r.stuck[0] || r.wait[0] || (off ? null : next[0]) || null;
    const all = (r.run ? 1 : 0) + r.stuck.length + r.wait.length + next.length;
    return { id, name: m.name, mono: m.mono, tone: m.tone, lane: m.lane, desc: m.desc, zone, off,
      job: main ? view(main, zone, !!r.run) : null, more: Math.max(0, all - (main ? 1 : 0)), held: off ? next.length : 0 };
  });
  const zones = Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z)]));
  const n = (z) => bots.filter((b) => b.zone === z).length;
  const counts = { work: n("work"), wait: n("wait"), stuck: n("stuck"), next: n("next"), idle: n("idle"), off: n("off"), total: bots.length };
  counts.out = counts.work + counts.wait + counts.stuck + counts.next;
  return { bots, zones, counts, line: lineOf(counts) };
}

/** 調度員的一句話：派了幾個出去、各在做什麼 */
export function lineOf(c) {
  if (!c.out) return c.off ? `現在沒有事在跑，${c.idle} 個機器人待命、${c.off} 個關著` : `現在沒有事在跑，${c.idle} 個機器人都在待命`;
  const parts = [];
  if (c.work) parts.push(`${c.work} 個正在做`);
  if (c.wait) parts.push(`${c.wait} 個等你同意`);
  if (c.stuck) parts.push(`${c.stuck} 個卡住`);
  if (c.next) parts.push(`${c.next} 個排隊等上場`);
  return `派了 ${c.out} 個機器人出去：${parts.join("、")}`;
}

/**
 * 一件事派給了哪些機器人（照做的順序，同一個機器人做兩站只列一次）。
 * 回傳 [{ id, name, mono, tone, state }]；state＝這個機器人在這件事裡最前面那一站的狀態。交代完「調度員點名」那一排用這個。
 */
export function crewOf(task) {
  const seen = new Map();
  for (const x of task?.steps || []) {
    if (seen.has(x.module)) continue;
    const m = getModule(x.module);
    if (m) seen.set(x.module, { id: m.id, name: m.name, mono: m.mono, tone: m.tone, state: x.state, gate: !!x.gate && !x.approved, hard: !!x.gate?.hard });
  }
  return [...seen.values()];
}

/**
 * 調度員點名的一句話（Siri 會唸、交代完也會顯示）：「調度員會派「訂單」「客服」去做，急件排最前面。」
 * task＝分配方案（草稿）或已經開始的事。
 */
export function rollCall(task) {
  const crew = crewOf(task);
  if (!crew.length) return "";
  const names = crew.map((c) => `「${c.name}」`);
  const who = names.length <= 3 ? names.join("") : `${names.slice(0, 3).join("")}等 ${names.length} 個機器人`;
  const lv = task.priority?.level;
  const pace = lv === "P1" ? "急件排最前面" : lv === "P3" ? "會盡快做" : lv === "P2" ? "重要的事排好時間做" : "有空檔就做";
  const asks = crew.filter((c) => c.gate);
  const ask = asks.length ? `${asks.some((c) => c.hard) ? "不能反悔的那一步" : "要送出去之前"}會先問你。` : "";
  return `調度員會派${who}去做，${pace}。${ask}`;
}
