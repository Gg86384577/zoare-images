// ZOARÉ 調度台 — bot 區的資料：每個 bot 現在在哪一區、手上是哪件事；每個案子派了幾個 bot、各做到哪
//
// 被調度員點到名的 bot「出動」，做完回待命區：
//   work  正在做（正在做某一站）
//   wait  等你同意（做到要你點頭的地方停下來）
//   stuck 卡住了（要你看一下）
//   next  等著上場（事情已經派給它：前一站做完、時間到，它就開始）
//   idle  待命
//   off   關著（它的功能都關掉了，不接事）
//   spare 還沒分工作（名單上有它，但還沒給它任何功能）
//
// 誰是哪個 bot 在 crew.js；一站是哪個功能在 dispatch.js。這裡只算資料、不碰畫面，所以可以直接測。

import { getModule, earliestStart, opensAt, fixText, byTurn } from "./dispatch.js";
import { activeOf, beforeOf, stagesOf } from "./stages.js";
import { seatOrder, botOf, whoDoes, getAi, teamOf, teamCount, dutyText, chiefName, listAis } from "./crew.js";
import { hm, rel } from "../core/format.js";

const SKIP = new Set(["draft", "cancelled", "paused", "done"]);

/** 出動在外的四種狀態（照畫面由上到下的順序） */
export const OUT_ZONES = ["work", "wait", "stuck", "next"];
export const ZONES = {
  work: { label: "正在做" },
  wait: { label: "等你同意", hint: "做到一半，等你點頭" },
  stuck: { label: "卡住了", hint: "要你看一下" },
  next: { label: "等著上場", hint: "輪到它就開始" },
  idle: { label: "待命" },
  off: { label: "關著" },
  spare: { label: "還沒分工作" },
};

/** 「25 分鐘後開始」「今天 20:10 開始」：數字結尾的補一個空格，讀起來才不會黏在一起 */
const startsAt = (t, now, tail = "開始") => { const r = rel(t, now); return r === "剛剛" ? `馬上${tail}` : `${r}${/\d$/.test(r) ? " " : ""}${tail}`; };

/** 做到哪了：0～100。真的有 AI 在做的（lease）不知道還要多久，回 null：只說做了多久，不猜 */
export const pctOf = (step, now) => (step.lease ? null : Math.round(Math.min(1, Math.max(0, (now - step.start) / Math.max(1, (step.end || 0) - step.start))) * 100));
/** 格子右上角的大字：做到幾成，或做了多久 */
export const spentOf = (start, now) => { const m = Math.floor((now - start) / 60e3); return m < 1 ? "剛剛" : m < 60 ? `${m} 分` : `${Math.floor(m / 60)} 小時`; };
export const markOf = (job, now) => (job.pct === null ? spentOf(job.start, now) : `${job.pct}%`);

/** 還沒開始的那一站為什麼還沒開始（一句話）。ready＝真的有 AI 在做的（console.js 的 viewCtx）：寫等誰來領，不說「馬上開始」 */
function waitingWhy(job, { now, window, busy, ready }) {
  const { task, step, i, first } = job;
  if (!first) return `接在${beforeOf(task.steps, i).map((k) => `「${whoDoes(task.steps[k])?.name || getModule(task.steps[k].module)?.name || "前一站"}」`).join("")}後面`;
  if (step.notBefore && step.notBefore > now) return startsAt(step.notBefore, now);
  const open = ready ? opensAt(step, now, window) : earliestStart(step, now, window);
  if (open > now) return step.avoid?.length && earliestStart(step, now) > now ? `你說這個時段不做，${startsAt(open, now, "繼續")}` : `安靜時段不對外發送，${startsAt(open, now, "繼續")}`;
  if (ready) return ready(task, step, now);
  if (busy) return "忙完手上的就接";
  if (step.gate && !step.approved) return "準備好了，馬上問你";
  return "馬上開始";
}

/** 一站 → 畫面要的樣子 */
function jobView(job, zone, ctx) {
  const { task: t, step: x } = job, { now } = ctx;
  const base = { taskId: t.id, stepId: x.id, module: x.module, title: t.title, text: x.text, level: t.priority?.level || "P4", kind: t.kind === "scheduled" ? "scheduled" : "given", round: t.round || 0, first: job.first };
  // 正在排除問題：做事的那一格寫「在幫誰、怎麼解決」；來幫忙的那個 bot 也是正在做
  if (zone === "work" && x.fix) return { ...base, module: job.help ? x.fix.who : x.module, text: job.help ? `幫「${getModule(x.module)?.name}」${x.fix.how}` : fixText(x), fix: x.fix.why, help: !!job.help, start: x.start, end: x.end, pct: pctOf(x, now), note: x.end && !ctx.ready ? `約 ${hm(x.end)} 解決` : "正在解決" };
  if (zone === "work") return { ...base, start: x.start, end: x.end, pct: pctOf(x, now), note: ctx.ready ? `${hm(x.start)} 開始` : x.end ? `約 ${hm(x.end)} 好` : "正在做" };
  if (zone === "wait") return { ...base, since: x.since, hard: !!x.gate?.hard, gateText: x.gate?.text || x.text, note: `等你同意：${x.gate?.text || x.text}` };
  if (zone === "stuck") return { ...base, note: x.soon ? (ctx.ready ? "等別的 AI 來接手" : "等有空的 bot 來一起解決") : x.why || "需要你看一下" };
  return { ...base, note: waitingWhy(job, ctx) };
}

/** 還在走的事：急的排前面，每天自動做的排最後 */
const liveTasks = (state) => (state?.tasks || []).filter((t) => !SKIP.has(t.state)).sort(byTurn);

/**
 * bot 區現在的樣子。state＝調度台的狀態（desk.get()）；回傳：
 *   bots   — 每個 bot 一筆，照 AI 分組排：{ id, name, ai（AI 的代號）, color, look, mat, pic, mods, duty, zone, off, spare, job, also, more, held }
 *            job＝它手上最要緊的那一站：{ taskId, stepId, module, title, text, level, kind, note, start, end, pct, hard, gateText, since }
 *            also＝它同時在做的另外幾站（一個 bot 負責好幾個功能時）；more＝後面還排了幾站；held＝有幾站因為功能關著在等
 *   zones  — { work: [...], wait: [...], stuck: [...], next: [...] }（出動在外的）
 *   counts — { work, wait, stuck, next, idle, off, spare, out, total }
 *   byAi   — [{ ai, total, work, out }]：每個 AI 有幾個 bot、幾個正在做、幾個出動
 *   line   — 調度員的一句話
 */
export function floorOf(state, { now = state?.clock || Date.now(), ready = null } = {}) {
  const on = state?.modulesOn || {};
  const window = state?.settings?.window;
  const list = seatOrder();
  const rows = new Map(list.map((b) => [b.id, { run: [], stuck: [], wait: [], next: [], held: 0 }]));
  for (const t of liveTasks(state)) {
    const steps = t.steps || [], active = new Set(activeOf(steps));
    steps.forEach((x, i) => {
      if (x.state === "done") return;
      const row = rows.get(whoDoes(x)?.id);
      if (!row) return;
      const job = { task: t, step: x, i, first: active.has(i) };
      if (x.fix && x.fix.who !== x.module) rows.get(botOf(x.fix.who)?.id)?.run.push({ ...job, help: true });
      if (x.state === "todo") { if (on[x.module] === false) row.held += 1; else row.next.push(job); }
      else row[x.state]?.push(job);
    });
  }
  const bots = list.map((b) => {
    const r = rows.get(b.id);
    const does = [...b.mods, ...(b.also || [])], spare = !does.length && !b.from, off = !!does.length && does.every((m) => on[m] === false);
    // 還沒開始的：已經輪到的排前面
    const next = [...r.next].sort((x, y) => Number(y.first) - Number(x.first));
    const zone = r.run.length ? "work" : r.stuck.length ? "stuck" : r.wait.length ? "wait" : next.length ? "next" : off ? "off" : spare ? "spare" : "idle";
    const main = r.run[0] || r.stuck[0] || r.wait[0] || next[0] || null;
    const ctx = { now, window, ready, busy: r.run.length > 0 };
    const all = r.run.length + r.stuck.length + r.wait.length + next.length;
    return { id: b.id, name: b.name, ai: b.ai, color: b.color, look: b.look, mat: b.mat, pic: b.pic, mods: b.mods, from: b.from || null, duty: dutyText(b), zone, off, spare,
      job: main ? jobView(main, zone, ctx) : null, also: r.run.slice(1).map((j) => jobView(j, "work", ctx)), more: Math.max(0, all - Math.max(1, r.run.length)) * (main ? 1 : 0), held: r.held };
  });
  const zones = Object.fromEntries(OUT_ZONES.map((z) => [z, bots.filter((b) => b.zone === z)]));
  const counts = { ...Object.fromEntries(Object.keys(ZONES).map((z) => [z, bots.filter((b) => b.zone === z).length])), total: bots.length };
  counts.out = counts.work + counts.wait + counts.stuck + counts.next;
  const byAi = listAis().map((ai) => { const mine = bots.filter((b) => b.ai === ai.id); return { ai, total: mine.length, work: mine.filter((b) => b.zone === "work").length, out: mine.filter((b) => OUT_ZONES.includes(b.zone)).length }; });
  return { bots, zones, counts, byAi, line: lineOf(counts) };
}

/** 調度員的一句話：派了幾個出去、各在做什麼 */
export function lineOf(c) {
  if (!c.out) return `現在沒有事在跑，${c.idle} 個 bot 待命${c.off ? `、${c.off} 個關著` : ""}`;
  const parts = [];
  if (c.work) parts.push(`${c.work} 個正在做`);
  if (c.wait) parts.push(`${c.wait} 個等你同意`);
  if (c.stuck) parts.push(`${c.stuck} 個卡住`);
  if (c.next) parts.push(`${c.next} 個等著上場`);
  return `派了 ${c.out} 個 bot 出去：${parts.join("、")}`;
}

/**
 * 照案子看：每一件還在走的事派了哪些 bot、現在各在做什麼。有 bot 正在做的排最前面，再來是等你的、卡住的。
 * 回傳 [{ id, title, level, kind, state, count（teamCount）, pct, team: [[一起做的 { bot, ai, state, text, note, hard }…], …] }]
 * team 是一段一段的：同一段裡的 bot 可以同時做，整段做完才輪到下一段。help＝來幫這一站解決問題的 bot。
 */
export function casesOf(state, { now = state?.clock || Date.now(), ready = null } = {}) {
  const window = state?.settings?.window, on = state?.modulesOn || {};
  const running = new Set(liveTasks(state).flatMap((t) => t.steps.filter((x) => x.state === "run").map((x) => x.module)));
  const rank = (c) => (c.count.run ? 0 : c.count.wait || c.count.stuck ? 1 : 2);
  // 每天自動做的一輪一輪換很快，不算一個案子；要你看的那一輪才放進來
  return liveTasks(state).filter((t) => t.steps?.length && (!t.round || ["waiting", "stuck"].includes(t.state))).map((t) => {
    const active = new Set(activeOf(t.steps));
    const cell = (i) => {
      const x = t.steps[i], bot = whoDoes(x), zone = { run: "work", todo: "next" }[x.state] || x.state;
      const job = { task: t, step: x, i, first: active.has(i) };
      const note = x.state === "done" ? x.out || "做完了" : on[x.module] === false && x.state === "todo" ? "這個功能關著" : jobView(job, zone, { now, window, ready, busy: running.has(x.module) }).note;
      // 有別的 bot 來幫忙解決問題：兩個都在這一格
      const mate = x.fix && x.fix.who !== x.module ? botOf(x.fix.who) : null;
      return { bot, ai: getAi(bot?.ai), stepId: x.id, module: x.module, state: zone, text: x.fix ? fixText(x) : x.text, note, hard: !!x.gate?.hard && x.state === "wait", start: x.start, end: x.end,
        help: mate ? { bot: mate, ai: getAi(mate.ai), module: x.fix.who } : null };
    };
    const parts = t.steps.reduce((n, x) => n + (x.state === "done" ? 1 : x.state === "run" ? (pctOf(x, now) || 0) / 100 : 0), 0);
    return { id: t.id, title: t.title, level: t.priority?.level || "P4", kind: t.kind === "scheduled" ? "scheduled" : "given", recur: t.recur?.text || "", state: t.state,
      count: teamCount(t), pct: Math.round((parts / t.steps.length) * 100), team: stagesOf(t.steps).map((stage) => stage.map(cell)) };
  }).sort((a, b) => rank(a) - rank(b));
}

/**
 * 調度員點名的一句話（交代完會顯示，用講的交代時會唸出來）：
 *   「阿財會派 3 個 bot 去做：ChatGPT 的「文案」「宣傳圖」、Grok Bot 的「發文」。有空檔就做，要送出去之前會先問你。」
 * task＝分配方案（草稿）或已經開始的事。
 */
export function rollCall(task) {
  const team = teamOf(task);
  if (!team.length) return "";
  // 一家 AI 一家 AI 說，照上場的順序
  const who = [...new Map(team.map((x) => [x.bot.ai, x.ai])).values()].map((ai) => {
    const names = team.filter((x) => x.bot.ai === ai.id).map((x) => `「${x.bot.name}」`);
    return `${ai.name} 的${names.length <= 3 ? names.join("") : `${names.slice(0, 3).join("")}等 ${names.length} 個`}`;
  });
  const pace = { P1: "急件排最前面", P2: "重要的事排好時間做", P3: "會盡快做" }[task.priority?.level] || "有空檔就做";
  const asks = team.filter((x) => x.gate);
  const ask = asks.length ? `，${asks.some((x) => x.hard) ? "不能反悔的那一步" : "要送出去之前"}會先問你` : (task.steps || []).some((x) => x.freed) ? "，全程不用問你" : "";
  return `${chiefName()}會派 ${team.length} 個 bot 去做：${who.join("、")}。${pace}${ask}。`;
}
