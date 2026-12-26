// QBI bot — 沒交代的時候，每天的事自己做：回客人的訊息、海巡找客人、看訂單對匯款、看廠商新品
//
// 這幾件就是固定排程裡「一天好幾次」的那幾條（rule.kind＝often，daily＝哪一件）。什麼時候開新的一輪、
// 你交代的事先做，都在 console.js；這個檔只管一件事：現在隔多久做一次。
//
//   平常的次數 × 你選的步調（省著用、剛剛好、盡量做）× 那個 AI 還剩多少用量
//
// 用量看你填的官方數字（usage.js）：用得太快就少做幾次，撐到重置；還剩很多就多做幾次；用完了先停，
// 有別家的專案能做就換它做。沒填的照平常的次數。你自己說過多久一次的（own），照你說的，只有用完才停。
// 回客人、海巡是老闆要最常做的（often）：要省的時候先省別的，這兩件最多只慢一半。

import { sp } from "../core/format.js";
import { desk, clockNow, nowOf, turnTask, setPacer, setSettings, gapOf, ranToday } from "./console.js";
import { MIN, HOUR, DAY, DAY_OPEN, DAY_CLOSE, everyText, oftenText, firstRun, nextWork } from "./dispatch.js";
import { botOf, aiOf, getAi, getBot, matesOf } from "./crew.js";
import { outlook, latestLook, dayText } from "./usage.js";

/** 每天自己做的事。short 短的名字｜often 要省用量的時候也要常做｜every 平常幾分鐘一次｜least、most 最快、最慢（回客人的不能拖太久）｜picks 面板上可以選的｜what 給 AI 看的那一句 */
export const DAILY = [
  { key: "cs", title: "回客人的訊息", short: "回客人", often: true, mods: ["cs"], every: 20, least: 10, most: 60, picks: [10, 20, 30, 60], icon: "chat", does: "看有沒有新的訊息，會回的就回", what: "看客人有沒有新的訊息，照平常的方式回；沒把握的先問我" },
  { key: "patrol", title: "海巡找客人", short: "海巡", often: true, mods: ["patrol"], every: 60, least: 30, most: 240, picks: [30, 60, 120, 240], icon: "radar", does: "找正在問批發、代購的人", what: "到社團和社群找正在問批發、代購的人，列成名單，寫好要回的第一句" },
  { key: "order", title: "看訂單、對匯款", short: "看訂單", mods: ["order", "recon"], every: 120, least: 60, most: 360, picks: [60, 120, 180, 360], icon: "list", does: "新訂單、匯款、對不上的列出來", what: "看有沒有新訂單、對今天的匯款，對不上的列出來" },
  { key: "news", title: "看廠商新品", short: "看新品", mods: ["vendor"], every: 240, least: 120, most: 720, picks: [120, 240, 360, 720], icon: "tag", does: "有新的先整理好，等你決定要不要上", what: "看廠商有沒有新品，整理好放著，等我決定要不要上架" },
];
const KEYS = new Map(DAILY.map((d) => [d.key, d]));
export const dailyOf = (r) => KEYS.get(r?.daily) || null;

/** 你選的步調 */
export const PACES = [
  { id: "save", name: "省著用", x: 2, text: "次數少一半，用量留給你交代的事" },
  { id: "fit", name: "剛剛好", x: 1, text: "照平常的次數，看用量自己加減" },
  { id: "more", name: "盡量做", x: 0.5, text: "次數多一倍，用量快不夠時會自己慢下來" },
];
export const paceNow = () => PACES.find((p) => p.id === desk.get().settings.pace) || PACES[1];

/* ------------------------------------------------------------------ 現在隔多久做一次 */

const NICE = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** 湊成好唸的分鐘數：37 → 30、100 → 90 */
const nice = (m) => NICE.reduce((a, b) => (Math.abs(Math.log(b / m)) < Math.abs(Math.log(a / m)) ? b : a));

/**
 * 這個 AI 現在可以做多勤。x＝間隔要乘幾倍（2 是少做一半）；state：none 沒填｜stale 過期｜full 用完｜slow 要省｜fast 還很多｜ok
 * 算法：照填的數字推到現在，剩下的留一成，平均分給到重置為止的每一天；比平常一天用的少，就照比例拉長間隔。
 */
export function speedOf(aiId, now = clockNow()) {
  const look = latestLook(aiId), o = look && outlook(look, now);
  if (!o) return { state: "none", x: 1 };
  if (o.state === "stale") return { state: "stale", x: 1 };
  if (o.state === "full") return { state: "full", x: 1, until: o.reset };
  const used = Math.min(99, o.used + (o.perDay * Math.max(0, now - o.at)) / DAY), left = 100 - used, days = Math.max(0.25, (o.reset - now) / DAY), x = o.perDay ? o.perDay / ((left * 0.9) / days) : o.state === "near" ? 2 : 1;
  return { state: x >= 1.25 ? "slow" : x <= 0.7 && left >= 25 ? "fast" : "ok", x: x >= 1.25 || (x <= 0.7 && left >= 25) ? clamp(x, 0.5, 4) : 1, until: o.reset, left: Math.round(left) };
}

/**
 * 這一條現在隔多久做一次：{ every, usual 平常幾分鐘, ai, state, why 一句原因, by 原因是哪一種, stop 先不做, until, bot 這次換哪個專案做 }。
 * by：usage 看用量加減的｜own、lean 你說的｜pace 你選的步調｜swap、stop 用完了｜""＝平常的次數。一件事要好幾個 AI 一起做的，看最吃緊的那一個。
 */
export function paceOf(r, now = clockNow()) {
  const d = dailyOf(r), usual = r.rule.every, ais = [...new Map((r.modules || []).map((m) => [aiOf(m)?.id, aiOf(m)])).values()].filter(Boolean);
  const rows = ais.map((ai) => ({ ai, ...speedOf(ai.id, now) })), hot = rows.reduce((a, b) => (!a || (b.state === "full" ? 9 : b.x) > (a.state === "full" ? 9 : a.x) ? b : a), null);
  if (!hot) return { every: usual, usual, ai: null, state: "none", why: "", by: "" };
  const out = { usual, ai: hot.ai, state: hot.state, until: hot.until };
  if (hot.state === "full") {
    // 用完了：有別家的專案能做就換它（只有一站的才換，不然要換好幾個）；沒有就等重置
    const mate = r.modules.length === 1 ? matesOf(r.modules[0]).find((b) => b.ai !== hot.ai.id && speedOf(b.ai, now).state !== "full") : null;
    if (mate) return { ...out, every: usual, bot: mate.id, ai: getAi(mate.ai), state: "swap", by: "swap", why: `${hot.ai.name} 用完了，先換「${mate.name}」做` };
    return { ...out, every: usual, stop: true, by: "stop", why: `${hot.ai.name} 用完了，${dayText(hot.until, now)}重置後自己接著做` };
  }
  if (r.own || !d) return { ...out, every: usual, why: "照你說的", by: "own" };
  const p = paceNow(), lean = r.lean || 1, every = nice(clamp(usual * p.x * lean * (d.often ? Math.min(hot.x, 1.5) : hot.x), d.least, d.most)), room = hot.state === "fast" && every < usual, tight = hot.state === "slow" && every > usual;
  const why = tight ? `${hot.ai.name} 用得比較快，少做幾次，撐到${dayText(hot.until, now)}重置` : room ? `${hot.ai.name} 還剩 ${hot.left}%，多做幾次` : lean !== 1 && every !== usual ? `你說${lean < 1 ? "多" : "少"}做幾次` : p.id !== "fit" && every !== usual ? `你選了「${p.name}」`
    : hot.state === "none" ? `還沒填 ${hot.ai.name} 的用量，先照平常的次數` : hot.state === "stale" ? `${hot.ai.name} 的用量過期了，先照平常的次數` : "照平常的次數";
  return { ...out, every, why: sp(why), by: tight || room ? "usage" : lean !== 1 && every !== usual ? "lean" : p.id !== "fit" && every !== usual ? "pace" : "" };
}
/** 用量現在怎麼影響次數，一個 AI 一句（畫面上寫一次就好，不用每一列都寫）：[{ ai, text }]。need＝還沒填用量的 AI */
export function usageWhy(now = clockNow()) {
  const s = desk.get(), by = new Map(), need = [];
  for (const r of s.recurring) {
    if (r.rule.kind !== "often" || !r.daily || r.on === false) continue;
    const p = paceOf(r, now), d = dailyOf(r);
    if (p.ai && (p.state === "none" || p.state === "stale") && !need.includes(p.ai)) need.push(p.ai);
    if (p.by !== "usage") continue;
    const row = by.get(p.ai.id) || { ai: p.ai, state: p.state, until: p.until, left: speedOf(p.ai.id, now).left, names: [], often: [] };
    (d.often && p.state === "slow" ? row.often : row.names).push(d.short);
    by.set(p.ai.id, row);
  }
  const all = [...by.values()].map((x) => ({ ai: x.ai, text: sp(x.state === "fast" ? `${x.ai.name} 還剩 ${x.left}%，${x.names.join("、")}多做幾次`
    : `${x.ai.name} 用得比較快，${x.names.length ? `${x.names.join("、")}先少做` : `${x.often.join("、")}少做幾次`}${x.names.length && x.often.length ? `，${x.often.join("、")}還是常做` : ""}，撐到${dayText(x.until, now)}重置`) }));
  return { rows: all, need };
}
setPacer(paceOf);

/* ------------------------------------------------------------------ 放進固定排程 */

const ruleOf = (d) => ({ kind: "often", every: d.every, open: DAY_OPEN, close: DAY_CLOSE, text: oftenText(d.every) });
/** 多做一點、少做一點：自動的那幾件乘一個倍數（一樣會看用量）；你自己說過多久一次的，直接改那個時間 */
export function leanMore(r, more) {
  const d = dailyOf(r), x = more ? 0.5 : 2;
  if (r.own || !d) { const every = clamp(nice(r.rule.every * x), 5, 720), text = oftenText(every, r.rule.open, r.rule.close); return { ...r, own: true, rule: { ...r.rule, every, text }, cron: text }; }
  const lean = clamp((r.lean || 1) * x, 0.25, 4), same = nice(clamp(r.rule.every * paceNow().x * lean, d.least, d.most)) === nice(clamp(r.rule.every * paceNow().x * (r.lean || 1), d.least, d.most));
  return same ? r : { ...r, lean: lean === 1 ? undefined : lean };
}
/** 一條一條做好的樣子。shown＝示範：今天已經做過幾次照時間算（不然下午打開看到的都是第 1 次） */
export function dailyRows(now = clockNow(), { shown = false } = {}) {
  const day0 = new Date(now).setHours(0, 0, 0, 0), gone = clamp((now - day0) / HOUR, DAY_OPEN, DAY_CLOSE) - DAY_OPEN;
  return DAILY.map((d, i) => {
    const r = { id: `d-${d.key}`, daily: d.key, title: d.title, text: d.title, rule: ruleOf(d), cron: everyText(d.every), modules: d.mods, on: true, at: now }, start = now + (i * 3 + 1) * MIN;
    const every = paceOf(r, now).every, n = shown ? Math.floor((gone * 60) / every) : 0;
    return { ...r, next: firstRun(r.rule, shown && d.key === "patrol" ? start + every * MIN : start), ...(n ? { ran: { d: day0, n }, last: now - Math.min(every, 25) * MIN } : {}) };
  });
}
/** 打開的時候補齊：還沒有的那幾條加進去。以前示範的「早上海巡」就是它，不用兩條 */
export function layDaily(now = clockNow()) {
  const s = desk.get(), have = new Set(s.recurring.map((r) => r.daily).filter(Boolean)), add = dailyRows(now).filter((r) => !have.has(r.daily));
  if (!add.length) return false;
  desk.set({ recurring: [...s.recurring.filter((r) => !(r.id === "r4" && r.title === "早上海巡")), ...add], rev: (s.rev || 0) + 1 });
  return true;
}

/* ------------------------------------------------------------------ 給畫面用 */

export const dailyOn = () => desk.get().settings.daily !== false;
/** 每天自動做的那幾條，照 DAILY 的順序；你自己說的「每 30 分鐘…」排在後面 */
export function listDaily(now = clockNow()) {
  const s = desk.get(), at = (r) => (r.daily ? DAILY.findIndex((d) => d.key === r.daily) : 90);
  return s.recurring.filter((r) => r.rule.kind === "often").sort((a, b) => at(a) - at(b) || (a.at || 0) - (b.at || 0)).map((r) => {
    const p = paceOf(r, now), open = s.tasks.find((t) => (t.from === r.id || t.now === r.id) && !["done", "cancelled"].includes(t.state)), on = r.on !== false && (!r.daily || dailyOn());
    const step = open?.steps.find((x) => x.state === "run" || x.state === "wait"), bot = (step?.bot && getBot(step.bot)) || (p.bot && getBot(p.bot)) || botOf(r.modules[0]);
    return { r, id: r.id, title: r.title, does: dailyOf(r)?.does || "", icon: dailyOf(r)?.icon || "clock", bot, ai: getAi(bot?.ai), on, n: ranToday(r, now), last: r.last || 0, next: nextWork(r, s.skills).at, pace: p, task: open || null, state: !on ? "off" : step?.state === "wait" ? "need" : step ? "run" : p.stop ? "stop" : "idle" };
  });
}
/** 換步調：下一次馬上照新的算，不用等上一個間隔過完 */
export function setPace(id) {
  if (!PACES.some((p) => p.id === id)) return;
  setSettings({ pace: id });
  replan();
}
/** 用量填了新的、換了步調：下一次重新算（只會提早，不會把快到的往後推太多） */
export function replan(now = clockNow()) {
  const s = desk.get(), rows = s.recurring.map((r) => { if (r.rule.kind !== "often" || !r.on || !r.last) return r; const at = firstRun(r.rule, Math.max(now + MIN, r.last + gapOf(r, now).every * MIN)); return at === r.next ? r : { ...r, next: at }; });
  if (rows.some((r, i) => r !== s.recurring[i])) desk.set({ recurring: rows, rev: (s.rev || 0) + 1 });
}
/** 每天自動做：整個打開、關掉（正在做的那一輪做完就停） */
export const setDaily = (on) => { setSettings({ daily: !!on }); if (on) replan(); };
/** 改一條多久一次。every 是空的＝改回自動（看用量） */
export function setEvery(id, every) {
  const s = desk.get(), now = clockNow();
  desk.set({ recurring: s.recurring.map((r) => {
    if (r.id !== id) return r;
    const d = dailyOf(r), n = every ? clamp(Math.round(every), 5, 720) : d?.every || r.rule.every, text = oftenText(n, r.rule.open, r.rule.close), next = { ...r, own: every ? true : undefined, lean: undefined, cron: text, rule: { ...r.rule, every: n, text } };
    return { ...next, next: firstRun(next.rule, Math.max(now, (r.last || 0) + gapOf(next, now).every * MIN)) };
  }), rev: (s.rev || 0) + 1 });
}
/** 改一條幾點到幾點做（多久一次照原本的：自動的還是看用量） */
export function setHours(id, open, close) {
  const s = desk.get(), now = clockNow();
  desk.set({ recurring: s.recurring.map((r) => {
    if (r.id !== id) return r;
    const text = oftenText(r.rule.every, open, close), next = { ...r, cron: text, rule: { ...r.rule, open, close, text } };
    return { ...next, next: firstRun(next.rule, Math.max(now, (r.last || 0) + gapOf(next, now).every * MIN)) };
  }), rev: (s.rev || 0) + 1 });
}
/** 不等下一次，現在就去做一次。id 是哪一條（或 cs、patrol…）。回傳 { x 那一條, made 新開的那一件 }；已經在做、在排的不多開（busy 那一件）；功能關著的不開（shut 哪一個功能）。dry＝只看會怎樣，不真的開 */
export function dailyNow(id, { dry = false, now = clockNow() } = {}) {
  const x = listDaily(now).find((y) => y.id === id || y.r.daily === id);
  if (!x) return null;
  const shut = (x.r.modules || []).find((m) => desk.get().modulesOn[m] === false);
  if (shut) return { x, shut };
  return x.task && (x.task.now || x.state === "run") ? { x, busy: x.task } : { x, made: dry ? turnTask(desk.get(), x.r, now) : nowOf(x.id, `現在做一次：${dailyOf(x.r)?.what || x.r.text}`) };
}
/** 「每 20 分鐘」：現在真的隔多久 */
export const gapText = (p) => sp(everyText(p.every));
/** 今天總共自己做了幾次 */
export const ranAll = (now = clockNow()) => desk.get().recurring.reduce((n, r) => n + (r.rule.kind === "often" ? ranToday(r, now) : 0), 0);
