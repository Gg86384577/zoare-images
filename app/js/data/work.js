// QBI bot — 真的有 AI 在做（正式版）：把排好的事變成一張分配表放到伺服器上，AI 自己來領；它們回報的再放回調度台。
// 伺服器那一頭是 app-bots.js，什麼時候放、什麼時候拿在 live/bots.js。預覽版沒有伺服器，事情照示範的時間自己走（console.js）。
//
//   planForBots(now)        現在的分配表
//   marksOf(plan)、stale(marks)  上次放上去的跟現在的差在哪：伺服器自己就知道的變化（做完了、拿來問你了）不用再放一次
//   applyWork(answer, now)  伺服器回來的：報到過的專案加進名單、每一站做到哪、每天自動做的做了幾次。
//                           回傳 { fresh 新加進來的 bot, again 有一份成果沒拿到全文（要再拿一次整份的） }
//   link                    連線的樣子：每一家的網址、什麼時候來過、是不是別支手機在分配
//
// 規矩：不在分配表上的，伺服器當作已經做完了。所以等你同意的、卡住要你看的、關掉的功能，連同它們後面的站都不放上去。
// 時間有兩種：r、log 是伺服器記的那一刻（拿來對「這一份回報我看過了沒」，照原樣存）；畫面上的時間換成這支手機的。

import { createStore } from "../core/store.js";
import { sp } from "../core/format.js";
import { LIVE } from "../config.js";
import { desk, clockNow, rework, setReady, turnId, turnOf, turnTask, showsFirst, fixesItself, goesFree, maybeSent, ranToday } from "./console.js";
import { getModule, stepsFor, nextRun, missOf, onBan, breaksOf, bansAhead, bySelf, isJot, byTurn, kindStateOf, AUTO_NOTE, ONCE_NOTE, MIN, HOUR, DAY } from "./dispatch.js";
import { stagesOf } from "./stages.js";
import { listAis, listBots, getAi, getBot, botOf, whoDoes, joinIn, seatIn } from "./crew.js";
import { knowOf, placesOf, noSecret } from "./memory.js";
import { dailyOf, paceOf } from "./daily.js";
import { addJobs } from "./usage.js";

const TP = 8 * HOUR, AHEAD = 7 * DAY, JOBS = 120, SEEN = 3 * HOUR;
/** 不換人做的：海巡（老闆說交給 Muse） */
const ONLY = new Set(["patrol"]);

/* ------------------------------------------------------------------ 連線的樣子 */

/** urls 每一家的網址｜seen 每一家什麼時候來過｜at 上次拿的時間（伺服器的）｜dev 這支手機的代號｜other 別支手機在分配｜sent、sentAt、rev 上次放上去的 */
export const link = createStore("link", { urls: {}, seen: {}, at: 0, dev: "", other: 0, error: "", rev: 0, sent: {}, sentAt: 0 }, { version: 1 });

/** 這一家現在怎樣：none 還沒接上｜idle 接上了、還沒來領過工作｜on 最近有來｜away 很久沒來 */
export function aiState(id, now = Date.now()) {
  const x = link.get().urls[id] && link.get().seen[id];      // 網址停用了，以前來過也不算
  return !x ? "none" : !x.w ? "idle" : now - x.w < SEEN ? "on" : "away";
}
export const linkedAis = () => listAis().filter((a) => aiState(a.id) !== "none");
/** 每一頁最上面那一條（正式版）：沒有人接上、很久沒人來、別支手機在分配的時候才出現。go＝link 去「接上 AI」｜mine 改用這一支 */
export function linkNote(now = Date.now()) {
  const s = link.get();
  if (!LIVE || !s.at) return null;      // 還沒跟伺服器對過：先不要嚇他
  if (s.other) return { b: "另一支手機在分配工作", t: "要從這裡交代，就改用這一支", go: "mine", label: "改用這支" };
  const ks = listAis().map((a) => aiState(a.id, now));
  if (ks.every((k) => k === "none")) return { b: "還沒有 AI 接上", t: "交代的事先排好，接上就開始做", go: "link", label: "接上 AI" };
  if (!ks.includes("on")) return { b: ks.includes("away") ? "三小時沒有 AI 來領工作了" : "接上了，還沒有 AI 來領工作", t: "去跟它說一聲「領工作」", go: "link", label: "看哪一家" };
  return null;
}
/** 有接上的、也有還沒接的：還差哪幾家（總覽、bot 那兩頁才寫，都接上就不見） */
export function restNote() {
  if (!LIVE || !link.get().at || link.get().other) return null;
  const rest = listAis().filter((a) => aiState(a.id) === "none");
  return rest.length ? { b: `還有 ${rest.length} 家 AI 沒接`, t: rest.map((a) => a.name).join("、"), go: "link", label: "接上 AI" } : null;
}
/* ------------------------------------------------------------------ 誰會來做（什麼時候做要看它們，所以寫等誰，不寫幾點） */

/** 老闆點名要這一家做的：等它來，不自動換人（它說做不了才換） */
const picked = (x) => !!x.pick;
const free = (x) => { const m = getModule(x.module); return !x.lost && !ONLY.has(x.module) && !(m?.out && !(x.gate && !x.approved)) && !(x.approved && x.gate?.hard); };      // 別家也可以接手的（真的要送出去的不換人）
/** 這一站會是誰來領：{ id, name, k 它現在怎樣（aiState） }。它還沒接上、別家又可以先做的：name 是空的（誰先來誰做） */
export function comer(x) {
  const ai = getAi(x.ai) || getAi(ownerOf(x)?.ai), k = aiState(ai?.id);
  return k === "none" && free(x) && !picked(x) && linkedAis().length ? { id: "", name: "", k: "on" } : { id: ai?.id || "", name: ai?.name || "AI", k };
}
/** 輪到了、還沒有人領的那一站寫什麼：「等 Claude 來領」「等 Muse 接上」 */
setReady((t, x) => { const c = comer(x); return c.k === "none" ? `等 ${c.name} 接上` : `等 ${c.name || "AI"} 來領`; });
/** 還沒發生的說法：「Grok Bot 一來領就發文」 */
export const onceHere = (x, act) => { const c = comer(x); return sp(c.k === "none" ? `${c.name} 接上就${act}` : c.name ? `${c.name} 一來領就${act}` : `有 AI 來領就${act}`); };
/** 每天自動做的一條，要等哪一家先接上（別家可以先做的就不用等）：名字，不用等是空的 */
export const rowWaits = (r, ai) => (!ai || aiState(ai.id) !== "none" || (linkedAis().length && !(r.modules || []).some((m) => ONLY.has(m))) ? "" : ai.name);
/** 這一站為什麼不換別家做（可以換的是空的） */
export const staysWith = (x) => (ONLY.has(x.module) ? sp(`「${getModule(x.module).name}」只有 ${getAi(ownerOf(x)?.ai)?.name || "負責的 AI"} 做`) : x.lost ? "不知道送出去了沒，不換別家做，免得送兩次" : free(x) ? "" : "真的要送出去的不換人，免得送兩次");
/** 卡住的那一站，還有哪幾家可以接手：接上了、還沒試過的（三家為止；海巡只有 Muse 做，真的要送出去的不換人） */
export const spareAis = (x) => (free(x) && (x.tried || []).length < 3 ? linkedAis().filter((a) => !(x.tried || []).includes(a.id)) : []);

/* ------------------------------------------------------------------ 放上去的 */

/** 這一站原本是誰的（別家只是這次幫忙做的不算） */
const ownerOf = (x) => (x.bot && x.pick && getBot(x.bot)) || botOf(x.module);
const codeOf = (bot) => (/^[^/]+\/([0-9a-f]{8})$/.exec(bot?.from?.key || "") || [])[1] || "";
const cut = (x, max) => { const a = [...String(x || "")]; return a.length > max ? `${a.slice(0, max - 1).join("")}…` : a.join(""); };
/** 空的格子拿掉：表小一點，也不會因為「沒有」有兩種寫法就以為變了 */
const tight = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false && v !== 0 && !(Array.isArray(v) && !v.length)));
/** 步驟上的備註是寫給老闆看的：「不用問你」AI 另外會看到，其他的把「你」換成「老闆」 */
const noteFor = (note) => (!note || note === AUTO_NOTE || note === ONCE_NOTE ? "" : cut(noSecret(note).replace(/照你的意見/g, "照老闆的意見").replace(/你(?=說|交代|退回|補充|的)/g, "老闆"), 200));
const gateOf = (x) => (x.gate ? tight({ t: x.gate.text, hard: !!x.gate.hard, ok: !!x.approved, draft: x.approved ? x.draft : "" }) : x.freed ? tight({ t: x.freed.text || "", hard: !!x.freed.hard, ok: true, always: true }) : null);
/** 有人領走過、現在先不派的（你暫停了、功能關了、領走了沒有回報）：不再給人領，它晚一點做好了還是收得到 */
const held = (x, clock) => !!x.lost || (x.state === "todo" && x.log > 0 && x.log === x.r && clock - x.log < 2 * HOUR);

/** 一件事現在可以做的站：一段一段看，有一站要等老闆（或手機自己）的，後面的都先不放 */
function jobsOf(s, t, { at = 0, row = "", end = 0, clock = 0 } = {}) {
  const out = [], ahead = [], idle = t.state === "paused";
  for (const stage of stagesOf(t.steps)) {
    const now = [];
    let shut = false;
    for (const i of stage) {
      const x = t.steps[i];
      if (x.state === "done") continue;
      if (bySelf(x, t) || x.state === "wait" || (x.state === "stuck" && !x.soon) || s.modulesOn[x.module] === false || showsFirst(t, i) || (t.round && !x.approved) || idle) shut = true;
      const hold = shut && held(x, clock);
      if (shut && !hold) continue;
      const bot = ownerOf(x), mod = getModule(x.module), home = placesOf(t, x), named = !!(x.pick && bot?.from);
      if (!bot || !mod) { shut = true; continue; }
      now.push(tight({
        id: `${t.id}/${x.id}`, b: bot.id, ai: x.ai && getAi(x.ai) ? x.ai : bot.ai, m: x.module, name: mod.name, t: cut(noSecret(t.title), 80), raw: cut(noSecret(t.raw || t.title), 1200), ...(t.pics?.length ? { pics: t.pics } : {}), say: cut(noSecret(x.text), 200), note: noteFor(x.note),
        lv: t.priority?.level, at: Math.max(at, x.notBefore || 0), since: t.at, due: t.round ? 0 : t.due, after: [...ahead], pre: [...ahead, ...now.map((j) => j.id)], no: i + 1, of: t.steps.length,
        prev: t.round ? [] : t.steps.slice(0, i).filter((y) => y.state === "done" && !isJot(y)).map((y) => ({ n: getModule(y.module)?.name || "", ai: whoDoes(y)?.ai || "", t: cut(y.full || y.out, 1500) })),
        p: home.ids, put: home.put, g: gateOf(x), out: !!mod.out && !x.back, only: ONLY.has(x.module) || !!t.round || !!(x.approved && x.gate?.hard), own: named, pick: picked(x), who: named ? bot.from.full : "",
        r: x.r, min: x.minutes || mod.minutes, rest: x.avoid, fix: !!x.ask, row, end, hold,
      }));
    }
    out.push(...now);
    ahead.push(...now.map((j) => j.id));
    if (shut && !idle) break;
  }
  return out;
}

/** 今天結束的那一刻。跟著時間一直變的都對齊到這裡：一天最多變一次，不會每過一會兒就要重放一次分配表 */
const nightOf = (now) => new Date(now).setHours(24, 0, 0, 0);
/* 固定排程先排好接下來七天的：手機沒打開，時間到了 AI 也會照做。每一次怎麼排要算好幾步，規矩沒有變就用上次算好的 */
const drawn = new Map();
let drawnBy = [];
function aheadOf(s, now) {
  const by = [s.skills, s.modulesOn, s.settings.window];
  if (by.some((x, i) => x !== drawnBy[i])) { drawn.clear(); drawnBy = by; }
  const out = [], used = new Set(), far = nightOf(now) + AHEAD;
  for (const r of s.recurring) {
    if (!r.on || r.rule.kind === "often" || (r.daily && s.settings.daily === false)) continue;
    let at = r.next > now ? r.next : nextRun(r.rule, now);
    for (let n = 0; n < 14 && at < far; n++) {
      const next = nextRun(r.rule, at), off = onBan(r, s.skills, at), id = turnId(r, at);
      if (!missOf(r, at) && (!off || off.how === "part") && !s.tasks.some((t) => t.id === id)) {
        const was = drawn.get(id), only = off?.how === "part" ? off.kinds : null;
        const task = was?.r === r.text && was.t === r.title ? was.task : turnTask(s, r, at, { id, only });
        drawn.set(id, { r: r.text, t: r.title, task });
        used.add(id);
        out.push({ at, task, row: r.id, end: Math.min(next, at + 7 * DAY) });
      }
      if (!(next > at)) break;
      at = next;
    }
  }
  for (const id of [...drawn.keys()]) if (!used.has(id)) drawn.delete(id);
  return out.sort((a, b) => a.at - b.at);
}

/** 每天自動做的，拿來問過你的那幾輪：asks 還在等你的｜told 你已經決定的。沒有回答的，伺服器會跟它說不用再問一次 */
function askedOf(s, r) {
  const rows = s.tasks.filter((t) => t.round && t.from === r.id && t.steps.some((x) => x.asked)), waits = (t) => t.state !== "cancelled" && t.steps.some((x) => x.asked && x.state === "wait");
  return { asks: rows.filter(waits).map((t) => t.id).sort(), told: rows.filter((t) => !waits(t)).map((t) => t.id).sort() };
}
/** 每天自動做的一列：給誰、多久一次、幾點到幾點（多久一次看用量，daily.js 算） */
function dailyJob(s, r, now) {
  const mods = (r.modules || []).filter((m) => s.modulesOn[m] !== false), d = dailyOf(r), p = paceOf(r, now), off = onBan(r, s.skills, now), bot = (p.bot && getBot(p.bot)) || botOf(mods[0]);
  if (!mods.length || !bot) return null;
  const shut = (r.modules || []).filter((m) => !mods.includes(m)).map((m) => getModule(m).name), home = placesOf({ id: r.id, title: r.title, raw: r.text, steps: stepsFor(mods, r.text) }, stepsFor(mods, r.text)[0]);
  return tight({
    id: r.id, b: bot.id, ai: bot.ai, m: mods, t: r.title, say: d?.what || r.text, note: shut.length ? `「${shut.join("、")}」關著，這一部分不用做` : "", p: home.ids, every: p.every, open: r.rule.open, close: r.rule.close, last: Math.max(r.last || 0, r.asked || 0),
    until: Math.max(p.stop ? p.until || 0 : 0, off && off.how !== "part" ? off.ban.until || nightOf(now) : 0), only: mods.some((m) => ONLY.has(m)), min: mods.reduce((n, m) => n + getModule(m).minutes, 0), r: r.r,
    rest: breaksOf({ ...r, modules: mods }, s.skills, now), off: bansAhead(r, s.skills, now, nightOf(now) + AHEAD), got: r.got, ...askedOf(s, r),      // 說好不做的時段、接下來哪幾天不做；拿來問過你的那幾個
    free: mods.every((m) => goesFree(m, s) || (m === "cs" && kindStateOf(s.skills, "cs").auto)),      // 回客人平常就是直接回；其他的說過「以後都同意」才直接傳
  });
}

/** 時間到要提醒你的：手機沒打開的時候，伺服器用 LINE 傳。固定排程的先放接下來七天 */
const notesFor = (s, open, now) => [...open.map((task) => ({ task, at: 0 })), ...aheadOf(s, now)].flatMap(({ task, at }) => task.steps.filter((x) => x.state !== "done" && /^提醒你：/.test(x.text || "")).map((x) => ({ id: `${task.id}/${x.id}`, at: Math.max(at, x.notBefore || 0), t: cut(noSecret(x.text.slice(4)), 600) }))).filter((x) => x.at > now).sort((a, b) => a.at - b.at).slice(0, 60);
/** 現在的分配表（app-bots.js 的 tidy 照這個樣子讀）。rev、dev 放上去的時候才填 */
export function planForBots(now = clockNow()) {
  const s = desk.get(), open = s.tasks.filter((t) => !["draft", "cancelled", "paused", "done"].includes(t.state)).sort(byTurn);
  const jobs = open.flatMap((t) => jobsOf(s, t, t.round ? { clock: now } : { row: t.from, at: turnOf(t.id)?.at, clock: now }));
  jobs.push(...s.tasks.filter((t) => t.state === "paused" && t.steps.some((x) => held(x, now))).flatMap((t) => jobsOf(s, t, { clock: now })));
  for (const x of aheadOf(s, now)) {
    const more = jobsOf(s, x.task, x);
    if (jobs.length + more.length > JOBS) break;
    jobs.push(...more);
  }
  const daily = s.settings.daily === false ? s.recurring.filter((r) => !r.daily) : s.recurring;
  const rows = daily.filter((r) => r.on && r.rule.kind === "often").map((r) => dailyJob(s, r, now)).filter(Boolean).slice(0, 40);
  const need = new Set(["all", ...jobs.flatMap((j) => j.p || []), ...rows.flatMap((r) => r.p || [])]);
  return {
    v: 1, fix: fixesItself(), window: s.settings.window, ais: Object.fromEntries(listAis().map((a) => [a.id, { n: a.name, mods: listBots(a.id).flatMap((b) => b.mods) }])),
    know: Object.fromEntries([...need].map((id) => [id, knowOf(id)]).filter(([, x]) => x.length)),
    bots: listBots().filter((b) => codeOf(b)).map((b) => tight({ id: b.id, ref: codeOf(b), name: b.name, ai: b.ai, mods: b.mods, also: b.also })), jobs: jobs.slice(0, JOBS), daily: rows,
    notes: notesFor(s, open, now),
  };
}

/** 短短的記號：一樣的東西一樣的字 */
function mark(x) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of JSON.stringify(x)) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}
/** 每一件一個記號。前面的成果、輪到第幾站、上次什麼時候做的，伺服器自己就算得出來，不算在裡面 */
export function marksOf(plan) {
  const out = { "@": mark([plan.fix, plan.window, plan.ais, plan.know, plan.bots]), ...(plan.notes?.length ? { "~": mark(plan.notes) } : {}) };
  for (const { prev, pre, after, since, end, ...j } of plan.jobs) out[j.id] = mark(j);
  for (const { last, got, asks, ...r } of plan.daily) out[`${r.id}@`] = mark(r);
  return out;
}
/** 少掉的這一件，伺服器自己知道嗎：照它的回報做完、拿來問你、卡住的；固定排程時間過了的，沒有人做它自己會跳過 */
function knows(k, now) {
  const m = /^(.+)\/([^/]+)$/.exec(k), t = m && desk.get().tasks.find((y) => y.id === m[1]);
  if (!m) return false;
  if (!t) return turnOf(m[1])?.at <= now;
  const x = ["cancelled", "paused"].includes(t.state) ? null : t.steps.find((y) => y.id === m[2]);
  return !!x?.log && (x.state === "stuck" ? x.log > (x.r || 0) : ["done", "wait"].includes(x.state) && x.log === x.r);
}
/** 上次放的還能用嗎：多了、改了，或少了一件伺服器不知道的（取消、暫停），就要重放 */
export const stale = (marks, was = link.get().sent, now = clockNow()) => Object.keys(marks).some((k) => was[k] !== marks[k]) || Object.keys(was).some((k) => !(k in marks) && !knows(k, now));

/* ------------------------------------------------------------------ 拿回來的 */

/** 成果的第一句：列表、樹狀圖上寫這一句，點開才看整份。「做好了，內容如下：」這種只是開頭，看下一句；網址不寫出來（點開看得到、按得到） */
export function firstLine(x) {
  const said = String(x || ""), all = said.split("\n").map((l) => l.replace(/[：:（(「\s]*https?:\/\/\S+/g, "").replace(/^[\s#>*•・\-–—]+|[*\s]+$/g, "").trim()).filter((l) => /[\p{L}\p{N}]/u.test(l));
  return cut(all.find((l) => !/[：:]$/.test(l)) || all[0] || (/https?:\/\//.test(said) ? "做好了，連結在裡面" : "做好了"), 60);
}
/** AI 自己說要先問你的，沒有寫是什麼事：照功能寫一句 */
const ASKS = { cs: "回給客人", quote: "把報價傳給客人", patrol: "傳給客人", member: "傳給會員", vendor: "照這樣做", post: "發文", blast: "群發給客人", ship: "寄出去", code: "改上去" };
const askGate = (m) => ({ kind: m, text: ASKS[m] || "照這樣做", hard: false });

/** 真的做的是哪個 bot：報到過的專案就是它，不然是那一家負責同一類事的。跟原本負責的一樣就不用記 */
function runner(x, e) {
  const mine = ownerOf(x), bot = (e.b && listBots(e.ai).find((b) => codeOf(b) === e.b)) || (mine?.ai === e.ai ? mine : seatIn(e.ai, x.module));
  return bot && bot.id !== mine?.id ? bot.id : x.pick ? x.bot : undefined;
}
const clean = (x) => { for (const k of ["why", "tries", "tried", "soon", "ask", "lease", "bot", "since", "fix", "lost", "turn", "firm"]) if (x[k] === undefined) delete x[k]; return x; };

/** 一站收到一筆回報之後的樣子。看過的、比較舊的不算，回傳原本那一份 */
function heard(s, t, x, e, { T, now, got }) {
  if (!(e.a > (x.r || 0)) || x.state === "done" || x.state === "wait") return x;
  const base = { ...x, bot: runner(x, e), log: e.a, why: undefined, tries: undefined, tried: undefined, soon: undefined, ask: undefined, lease: undefined, since: undefined, fix: undefined, lost: undefined, turn: undefined }, from = T(e.f || e.a);
  if (e.s === "run") {
    const u = T(e.u), n = e.n || 1;
    if (u > now) return x.state === "run" && x.log === e.a ? x : clean({ ...base, ask: x.ask, state: "run", start: from, end: from + (x.minutes || 10) * MIN, lease: u, turn: n > 1 ? n : undefined });
    if (!maybeSent(x, now - u > 3 * HOUR ? 2 : n) || (x.lost && x.log === e.a)) return x;      // 三個小時都沒有再來的，不等它了
    // 領走了沒有回報，而且是真的會送出去、會花錢的：不知道送了沒，你決定
    got.notes.push(["stuck", `卡住了：${t.title}（領走了沒有回報）`, t.id, u]);
    return clean({ ...base, state: "stuck", start: from, end: undefined, why: sp(`${getAi(e.ai)?.name || "它"} 領走之後沒有回報，可能已經送出去了`), lost: true });
  }
  if (e.s === "stuck") {
    // 別家的還可以試（三家為止、最近有來的才算）：先不用找你。ask＝你自己按了「叫 bot 解決」：等得久一點也沒關係
    const asked = !!x.ask, left = linkedAis().filter((a) => !e.x?.includes(a.id) && (asked || ["on", "idle"].includes(aiState(a.id, now)))), soon = (fixesItself(s) || asked) && free(x) && (e.x || []).length < 3 && left.length > 0 && (asked || now - T(e.a) < SEEN);
    if (x.state === "stuck" && x.log === e.a && !!x.soon === soon) return x;
    if (x.log !== e.a && !soon) got.notes.push(["stuck", `卡住了：${t.title}（${cut(e.w || e.t, 40)}）`, t.id, T(e.a)]);
    return clean({ ...base, bot: x.pick ? x.bot : undefined, ask: x.ask, state: "stuck", start: from, end: undefined, why: cut(e.w || e.t || "需要你看一下", 60), soon: soon || undefined, tried: e.x?.length ? e.x : [e.ai] });      // tried＝哪幾家試過了
  }
  if (e.t === undefined) { got.again = true; return x; }      // 手機沒記到這一份的全文：整份再拿一次
  if (e.s === "ask") {
    got.notes.push(["need", `等你同意：${t.title}（${x.gate?.text || askGate(x.module).text}）`, t.id, T(e.a)]);
    return clean({ ...base, state: "wait", since: T(e.a), start: from, end: undefined, draft: e.t, r: e.a, approved: false, gate: x.gate || askGate(x.module), ...(x.gate ? {} : { asked: true, firm: !!x.freed || goesFree(x.module, s) || undefined }) });      // firm＝說過可以直接做了，它還是特地來問
  }
  const line = firstLine(e.t), y = clean({ ...base, state: "done", start: from, end: T(e.a), out: line, r: e.a, draft: undefined });
  delete y.draft;
  if (e.t.trim() !== line) y.full = e.t; else delete y.full;
  if (e.m) y.learn = e.m;
  if (e.x?.length) y.fixed = [...(x.fixed || []), { id: "swap", who: x.module, ai: e.ai, how: "換人做", done: sp(`${getAi(e.ai)?.name || "別家"}接手做好了`), learn: "", why: cut(e.w || "做不了", 60), at: from, end: T(e.a) }];
  return y;
}

/** 固定排程的一次：手機沒打開的時候 AI 就做了，照當初放上去的樣子開出來 */
function born(s, id) {
  const m = turnOf(id), r = m && s.recurring.find((x) => x.id === m.row);
  return r && r.rule.kind !== "often" ? turnTask(s, r, m.at, { id }) : null;
}

/** 每天自動做的一輪，變成一件看得到的事。w＝一次紀錄 { i 代號, ai, b, f 開始, a 做完, s, t }；還在做的沒有 a */
function round(s, r, w, { T, now }) {
  const base = turnTask(s, r, T(w.f), { id: w.i }), n = base.steps.length, from = T(w.f), to = w.a ? T(w.a) : 0, part = to ? (to - from) / n : 0, line = firstLine(w.t);
  const steps = base.steps.map((x, i) => {
    const y = { id: x.id, module: x.module, text: x.text, minutes: x.minutes, bot: runner(x, w), start: from, r: w.a, log: w.a || w.f };
    if (!to) return clean({ ...y, state: "run", end: from + (x.minutes || 10) * n * MIN, lease: T(w.u) });
    if (w.s === "stuck") return clean({ ...y, state: i ? "todo" : "stuck", why: i ? undefined : cut(w.t || "需要你看一下", 60), tried: i ? undefined : [w.ai] });
    return clean({ ...y, state: "done", start: from + part * i, end: from + part * (i + 1), out: i === n - 1 ? (w.s === "ask" ? "準備好了，等你同意" : line) : `跟「${getModule(base.steps[n - 1].module).name}」一起做好了`, ...(i === n - 1 && w.s !== "ask" && w.t !== line ? { full: w.t } : {}), ...(i === n - 1 && w.m ? { learn: w.m } : {}) });
  });
  // 要先給你看的：多一站，同意了才真的送出去（還是同一個 AI 去送）
  const last = base.steps[n - 1].module;
  if (w.s === "ask") steps.push(clean({ id: `s${n + 1}`, module: last, text: askGate(last).text, minutes: 5, bot: steps[n - 1].bot, ai: w.ai, state: "wait", since: to, start: to, draft: w.t, gate: askGate(last), asked: true, firm: goesFree(last, s) || undefined, approved: false }));
  return { ...base, steps, round: Math.max(1, ranToday(r, now)), state: !to ? "running" : w.s === "ask" ? "waiting" : w.s === "stuck" ? "stuck" : "done", ...(w.s === "done" ? { doneAt: to } : {}) };
}

export function applyWork(a, now = clockNow()) {
  const skew = Math.abs(now - a.now) < 5000 ? 0 : now - a.now, T = (x) => (x || 0) + skew, today = new Date(now).setHours(0, 0, 0, 0), dayNo = Math.floor((a.now + TP) / DAY);      // skew＝這支手機的時鐘跟伺服器差多少
  const fresh = joinIn(a.bots || [], a.now), got = { again: false, notes: [] }, past = [];
  link.set({ urls: a.urls || {}, seen: a.seen || {}, at: a.now, error: "" });
  const kit = { T, now, got };
  rework((s0, { withFeed, feedRound }) => {
    let s = s0;
    // 一、你交代的、固定排程的：一站一站放回去
    const by = new Map();
    for (const e of a.work || []) { const i = e.id.indexOf("/"), k = e.id.slice(0, i); if (i > 0) by.set(k, [...(by.get(k) || []), [e.id.slice(i + 1), e]]); }
    for (const [id, list] of by) {
      let t = s.tasks.find((x) => x.id === id);
      const made = !t && list.some(([, e]) => e.s !== "run" || T(e.u) > now) ? born(s, id) : null;
      if (made) { t = made; s = { ...s, tasks: [t, ...s.tasks], recurring: s.recurring.map((r) => (r.id === t.from ? { ...r, last: Math.max(r.last || 0, t.at) } : r)) }; }
      if (!t || ["draft", "cancelled", "done"].includes(t.state)) continue;
      const map = new Map(list), steps = t.steps.map((x) => (map.has(x.id) ? heard(s, t, x, map.get(x.id), kit) : x));
      if (steps.some((x, i) => x !== t.steps[i])) s = { ...s, tasks: s.tasks.map((u) => (u.id === id ? { ...u, steps } : u)) };
    }
    // 調度員（Claude）換了人做的：還沒開始的那幾站，樹狀圖上先換成那一家；改回來、老闆自己改了，就照原本的
    const led = new Map((a.lead || []).map((x) => [x.id, x.ai]));
    for (const t of s.tasks) {
      if (["draft", "cancelled", "done"].includes(t.state)) continue;
      const steps = t.steps.map((x) => {
        const ai = led.get(`${t.id}/${x.id}`);
        if (x.state !== "todo" || x.pick || (x.led || "") === (ai || "")) return x;
        const { led: was, ...y } = x;
        return ai && getAi(ai) ? { ...y, bot: runner(x, { ai }), led: ai } : { ...y, bot: undefined };
      });
      if (steps.some((x, i) => x !== t.steps[i])) s = { ...s, tasks: s.tasks.map((u) => (u.id === t.id ? { ...u, steps } : u)) };
    }
    // 二、每天自動做的：做了幾次、最近那一次做了什麼、現在有沒有人在做
    for (const w of a.rows || []) {
      const r = s.recurring.find((x) => x.id === w.id);
      if (!r || r.rule.kind !== "often") continue;
      const news = (w.runs || []).filter((x) => x.a > (r.got || 0)).sort((x, y) => x.a - y.a), short = news.find((x) => x.t === undefined);
      if (short) { got.again = true; continue; }      // 有一次的全文沒拿到：這一條下一次再收
      const n = w.c?.d === dayNo ? w.c.n : 0, last = Math.max(r.last || 0, ...(w.runs || []).map((x) => T(x.f)), w.now ? T(w.now.f) : 0), p = paceOf(r, now);
      const next = { ...r, got: Math.max(r.got || 0, ...news.map((x) => x.a)), last, next: Math.max(now, last + p.every * MIN), ...(n ? { ran: { d: today, n } } : {}) };
      if (["got", "last", "next"].some((k) => (k === "next" ? Math.abs(next[k] - r[k]) > MIN : next[k] !== r[k])) || n !== ranToday(r, now)) s = { ...s, recurring: s.recurring.map((x) => (x.id === r.id ? next : x)) };
      // 收掉的：上次還在做、後來沒有回報就不見的；已經有新一次的「做不了」
      const live = w.now && T(w.now.u) > now ? w.now : null, gone = (t) => t.from === r.id && t.round && t.id !== live?.i && (t.state === "running" || (t.state === "stuck" && news.some((x) => x.s !== "stuck")));
      if (s.tasks.some(gone)) s = { ...s, tasks: s.tasks.filter((t) => !gone(t)) };
      news.forEach((x, i) => {
        const end = i === news.length - 1;
        if (x.s === "ask" || (x.s === "stuck" && !news.slice(i + 1).some((y) => y.s !== "stuck")) || end) s = { ...s, tasks: [round(s, next, x, kit), ...s.tasks.filter((t) => t.id !== x.i)] };
        else past.push(...(r.modules || []).map((module, k, all) => ({ step: { module, bot: runner({ module }, x) }, start: T(x.f), end: T(x.f) + ((x.a - x.f) / all.length) * (k + 1), minutes: (x.a - x.f) / all.length / MIN })));
        if (x.s === "ask") s = withFeed(s, "need", `等你同意：${r.title}（${askGate(r.modules.at(-1)).text}）`, x.i, T(x.a));
        else if (x.s === "stuck") s = withFeed(s, "stuck", sp(`${r.title}：${getAi(x.ai)?.name || "AI"}做不了（${cut(x.t, 40)}）`), x.i, T(x.a));
        else if (end) s = feedRound(s, r, `${r.title}：${firstLine(x.t)}${n > 1 ? `（今天第 ${n} 次）` : ""}`, x.i);
      });
      if (live && !s.tasks.some((t) => t.id === live.i)) s = { ...s, tasks: [round(s, next, live, kit), ...s.tasks] };
    }
    for (const x of got.notes) s = withFeed(s, ...x);
    return s;
  }, now);
  if (past.length) addJobs(past);
  return { fresh, again: got.again };
}
