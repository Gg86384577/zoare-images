// ZOARÉ 調度台 — 每月 AI 用量：每個 AI、每個 bot 這個月做了幾件、做了多久，跟上個月比是多是少，誰快用完了、可以換什麼
//
// 有兩種數字，來源不一樣，不能混在一起講：
//   1. 這裡數得到的：調度台上每一站做完，就記在「那時候」負責的 bot 和它的 AI 名下，算進做完那天的月份（台灣時間）。
//      之後把功能換人、改名、拿掉 bot，以前的數字都不會跟著變。
//   2. 官方的用量 %：個人方案沒有開放給別的 app 讀，只能老闆自己去它的用量頁看一眼，填進來。
// 只留每個月的合計（最多 13 個月），不留每一件的紀錄，放多久都不會越來越大。
// 示範的數字另外放（demo），跟數到的分開存：畫面才能老實標「示範」，也可以整個收起來。

import { createStore } from "../core/store.js";
import { nt, num, sp } from "../core/format.js";
import { desk, clockNow, isReal } from "./console.js";
import { listAis, listBots, getAi, getBot, botOf, whoDoes, moveModule } from "./crew.js";
import { MODULES, getModule, bySelf, MIN, HOUR, DAY, everyText, DAY_OPEN, DAY_CLOSE } from "./dispatch.js";
import { botColor, lchOf, hexFrom } from "./palette.js";

const KEEP = 13;            // 留幾個月：這個月，加上前面一整年
const SPAN = 6;             // 趨勢看幾個月
const NEAR = 80;            // 官方用量到這個 % 就算「快用完了」
const ROOM = 80;            // 別的 AI 接手之後，一整輪用到這個 % 以內才算「還有空間」
const WORTH = 0.05;         // 換過去省不到 5% 的，不值得建議
const FEE_MAX = 1000000;

/* ------------------------------------------------------------------ 台灣的月份和日子 */

const TP = 8 * HOUR;                              // 台灣比 UTC 快 8 小時，沒有夏令時間，可以直接加：裝置設成哪個時區都算得一樣
const tp = (ms) => new Date(ms + TP);             // 之後一律用 getUTC… 讀
const WEEK = "日一二三四五六";
const dayNo = (ms) => Math.floor((ms + TP) / DAY);

export const monthKey = (ms) => tp(ms).toISOString().slice(0, 7);
const shift = (key, n) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5) - 1 + n, 1)).toISOString().slice(0, 7);
const startOf = (key) => Date.UTC(+key.slice(0, 4), +key.slice(5) - 1, 1) - TP;
const daysIn = (key) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5), 0)).getUTCDate();
/** "2026-12" → 「12 月」 */
const monthName = (key) => `${+key.slice(5)} 月`;
const mdText = (ms) => `${tp(ms).getUTCMonth() + 1}/${tp(ms).getUTCDate()}`;
/** 「今天」「明天」「12/27（日）」 */
export function dayText(ms, now = clockNow()) {
  const n = dayNo(ms) - dayNo(now);
  return n >= -1 && n <= 2 ? ["昨天", "今天", "明天", "後天"][n + 1] : `${mdText(ms)}\u2060（${WEEK[tp(ms).getUTCDay()]}）`;      // 中間那個看不見的字：換行不會把日期和星期拆開
}
/** 25 → 「25 分鐘」、200 → 「3.3 小時」、5400 → 「90 小時」 */
export const hoursText = (min) => (min < 60 ? `${Math.round(min)} 分鐘` : min < 600 ? `${(min / 60).toFixed(1).replace(".0", "")} 小時` : `${num(min / 60)} 小時`);
export { sp };      // 組出來的句子最後都過這一道（中文和英文、數字之間留一個空格）
/** 平均一件多少錢：十塊以下留一位小數，不然每個都是 NT$3 */
export const perJobText = (x) => (x < 10 ? `NT$${x.toFixed(1).replace(".0", "")}` : nt(x));

/* ------------------------------------------------------------------ 存在這台裝置的資料 */

const INITIAL = {
  months: {},                    // "2026-12" → { real, demo, who }。real／demo＝{ rows: { ai: { bot: { 功能: [幾件, 幾分鐘] } } }, days: { ai: [1 號幾件, 2 號幾件…] } }
  seen: [],                      // 已經記過、而且還留在調度台上的站
  since: 0,                      // 從什麼時候開始數（調度台的時間）
  looks: {},                     // ai → 填過的官方數字 [{ at, used, reset, cycle, demo? }]，新的在後面
  fees: {},                      // ai → 月費 [{ from: "2026-07", fee, demo? }]：從哪個月起是多少。改了不會動到以前的月份
  demo: { at: 0, on: true },     // 示範數字：放到什麼時候為止、現在要不要看
  move: null,                    // 最近一次照建議換的：{ at, module, from, to, fromAi, toAi, cut, hide? }（from、to 是 bot）
  skip: {},                      // 說過「先不要」的建議 → 什麼時候說的
  digest: "",                    // 看過哪個月的月報
};

const okNum = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;
const okMonth = (x) => /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const okText = (x) => typeof x === "string" && x !== "";
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
/** 一格一格整理一個物件：fn 回傳 undefined 的就不要 */
const each = (o, fn) => Object.fromEntries(Object.entries(isObj(o) ? o : {}).map(([k, v]) => [k, fn(v, k)]).filter(([, v]) => v !== undefined));
const some = (o) => (Object.keys(o).length ? o : undefined);
const book = () => ({ rows: {}, days: {} });
const cleanBook = (b) => ({
  rows: each(b?.rows, (bots) => some(each(bots, (mods) => some(each(mods, (x) => (Array.isArray(x) && okNum(x[0]) && x[0] > 0 && okNum(x[1]) ? [x[0], x[1]] : undefined)))))),
  days: each(b?.days, (d) => (Array.isArray(d) ? d.slice(0, 31).map((n) => (okNum(n) ? n : 0)) : undefined)),
});
const cleanName = (x) => (Array.isArray(x) && okText(x[0]) ? x.map((v) => (okText(v) ? v : "")) : undefined);
const cleanWho = (w) => ({ ais: each(w?.ais, cleanName), bots: each(w?.bots, cleanName) });

/** 存下來的東西先整理過：壞掉的格子拿掉，其他照用（不會因為一格壞掉就全部重來） */
function clean(s) {
  const list = (o, ok) => each(o, (xs) => (Array.isArray(xs) ? xs.filter((x) => isObj(x) && ok(x)) : undefined));
  return {
    ...s,
    months: each(s.months, (m, key) => (okMonth(key) && isObj(m) ? { real: cleanBook(m.real), demo: cleanBook(m.demo), who: cleanWho(m.who) } : undefined)),
    seen: s.seen.filter(okText),
    since: okNum(s.since) ? s.since : 0,
    looks: list(s.looks, (x) => okNum(x.at) && okNum(x.used) && x.used <= 100 && okNum(x.reset) && x.reset > x.at && (x.cycle === "week" || x.cycle === "month")),
    fees: list(s.fees, (x) => okMonth(x.from) && okNum(x.fee) && x.fee <= FEE_MAX),
    demo: { at: okNum(s.demo.at) ? s.demo.at : 0, on: s.demo.on !== false },
    move: isObj(s.move) && okNum(s.move.at) && ["module", "from", "to", "fromAi", "toAi"].every((k) => okText(s.move[k])) ? s.move : null,
    skip: each(s.skip, (x) => (okNum(x) ? x : undefined)),
    digest: okMonth(s.digest) ? s.digest : "",
  };
}

export const usage = createStore("usage", INITIAL, { version: 1, clean });
const S = () => usage.get();
const visible = (x) => !x.demo || S().demo.on;

/* ------------------------------------------------------------------ 數：調度台每做完一站，記一筆 */

/** 記一筆（直接改 b）：誰、哪個功能、幾號、幾件、幾分鐘 */
function put(b, ai, bot, mod, day, jobs, minutes) {
  const cell = (((b.rows[ai] ||= {})[bot] ||= {})[mod] ||= [0, 0]);
  cell[0] += jobs;
  cell[1] += minutes;
  const d = (b.days[ai] ||= []);
  while (d.length < day) d.push(0);
  d[day - 1] += jobs;
}
/** 記下那時候叫什麼、長什麼樣子：之後改名、拿掉了，那個月還是看得出是誰 */
function sign(who, ai, bot) {
  who.ais[ai.id] = [ai.name, ai.color, ai.shape];
  who.bots[bot.id] = [bot.name, bot.color, bot.look, bot.mat];
}
const draftOf = (m) => (m ? JSON.parse(JSON.stringify(m)) : { real: book(), demo: book(), who: { ais: {}, bots: {} } });
const recent = (months, nowKey) => each(months, (m, key) => (key > shift(nowKey, -KEEP) ? m : undefined));
/** 這一站做了幾分鐘：看真正的開始和結束；對不起來就用這個功能平常要花的時間 */
function minutesOf(x) {
  const m = Math.round((x.end - x.start) / MIN);
  return m > 0 && m <= 1440 ? m : x.minutes || getModule(x.module)?.minutes || 10;
}

let renewed = false;      // 調度台剛被重設，示範資料還沒放回來

/**
 * 把調度台上做完的站記進來，每一站只記一次。調度台的內容有變才需要呼叫；沒有新的就什麼都不寫。回傳新記了幾件。
 * fresh＝剛放好示範資料：裡面本來就「做完」的站是示範，做個記號就好，不算進來。
 * 退回之後重做的，重做那次會再記一件：它真的又做了一次，用量也真的又花了一次。
 */
export function collect({ fresh = false } = {}) {
  const d = desk.get(), s = S();
  if (!d.seeded) { renewed = true; return 0; }
  const base = fresh || renewed || !s.since;
  renewed = false;
  const had = new Set(s.seen), seen = [], add = [];
  const see = (id, x) => { seen.push(id); if (!base && !had.has(id)) add.push(x); };
  for (const t of d.tasks) for (const x of t.steps) {
    // 去幫別的 bot 解決問題也是用量，算在來幫忙的那個 bot 和它的 AI 名下
    (x.fixed || []).forEach((f, i) => f.ai || see(`${t.id}/${x.id}/fix${i}/${f.end || 0}`, { module: f.who, start: f.at, end: f.end, minutes: 12 }));
    if (x.state === "done" && !(isReal() && bySelf(x, t))) see(`${t.id}/${x.id}/${x.end || 0}`, x);      // 手機自己做完的（記下來、提醒你）沒有用到哪個 AI
  }
  if (!base && !add.length && seen.length === s.seen.length) return 0;
  const now = clockNow(), nowKey = monthKey(now);
  if (base) { usage.set({ ...rewound(s, now), seen }); return 0; }
  const months = recent(s.months, nowKey), touched = new Set();
  let n = 0;
  for (const x of add) {
    const end = Math.min(x.end || now, now), key = monthKey(end), bot = whoDoes(x), ai = getAi(bot?.ai);
    if (!ai || key <= shift(nowKey, -KEEP)) continue;
    if (!touched.has(key)) { touched.add(key); months[key] = draftOf(months[key]); }
    put(months[key].real, ai.id, bot.id, x.module, tp(end).getUTCDate(), 1, minutesOf(x));
    sign(months[key].who, ai, bot);
    n += 1;
  }
  usage.set({ months, seen });
  return n;
}

/** 真的在做的時候：每天自動做的，手機沒打開那段時間做過的（沒有一件一件留在調度台上）。rows＝[{ step: { module, bot }, start, end, minutes }] */
export function addJobs(rows) {
  const now = clockNow(), months = recent(S().months, monthKey(now)), touched = new Set();
  for (const x of rows) {
    const end = Math.min(x.end || now, now), key = monthKey(end), bot = whoDoes(x.step), ai = getAi(bot?.ai);
    if (!ai || key <= shift(monthKey(now), -KEEP)) continue;
    if (!touched.has(key)) { touched.add(key); months[key] = draftOf(months[key]); }
    put(months[key].real, ai.id, bot.id, x.step.module, tp(end).getUTCDate(), 1, Math.max(1, Math.round(x.minutes || 1)));
    sign(months[key].who, ai, bot);
  }
  if (touched.size) usage.set({ months });
}

/**
 * 調度台重設後時間會回到現在（示範時間跑得快，可能已經到下個月）：還沒到的月份拿掉，這個月「還沒到的日子」做的併進今天，不會少。
 * 他自己填的、剛換過的不能跟著不見：在「之後」填的官方數字當作現在填的（離重置一樣久），月費從這個月算起。
 */
function rewound(s, now) {
  const nowKey = monthKey(now), today = tp(now).getUTCDate(), last = shift(nowKey, -1);
  const pull = (xs) => { const x = xs.filter((l) => l.at > now && !l.demo).at(-1), old = xs.filter((l) => l.at <= now); return x ? [...old, { ...x, at: now, reset: x.reset - (x.at - now) }] : old; };
  const refee = (xs) => { const x = xs.filter((f) => f.from > nowKey).at(-1); return x ? [...xs.filter((f) => f.from < nowKey), { ...x, from: nowKey }] : xs; };
  const months = each(recent(s.months, nowKey), (m, key) => (key > nowKey ? undefined : m));
  if (months[nowKey]) {
    const m = (months[nowKey] = draftOf(months[nowKey]));
    for (const b of [m.real, m.demo]) for (const d of Object.values(b.days)) if (d.length > today) d[today - 1] += d.splice(today).reduce((a, x) => a + x, 0);
  }
  return {
    months,
    since: Math.min(s.since || now, now),
    looks: each(s.looks, pull),
    fees: each(s.fees, refee),
    demo: { ...s.demo, at: Math.min(s.demo.at, startOf(shift(nowKey, 1))) },      // 這個月的示範都留著（併進今天了），只有下個月的要重放
    move: s.move && { ...s.move, at: Math.min(s.move.at, now) },
    digest: s.digest > last ? last : s.digest,
  };
}

/* ------------------------------------------------------------------ 示範數字 */

// 示範用：每個功能平常一天大約做幾件（編的）
const RATE = { cs: 3, quote: 1.1, order: 2.2, recon: 1, vendor: 0.4, pool: 0.3, arrive: 0.3, ship: 0.9, catalog: 0.9, copy: 1.6, poster: 1.2, post: 1.5, patrol: 1, blast: 0.9, member: 0.4, report: 1, archive: 0.5, stock: 0.7, gig: 1, code: 0.5 };
const GROW = [0.6, 0.7, 0.76, 0.88, 0.9, 1];       // 半年下來慢慢變多
/** 0～1 之間、看起來隨機，但同一個字串永遠一樣：同一份名單在同一天打開，示範數字都一樣 */
function roll(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
/** 示範：這個功能在某一天、到 t 這一刻為止做了幾件（早上八點到晚上十點在做事，週末少一點） */
function demoJobs(mod, key, d, t, grow) {
  const day = startOf(key) + (d - 1) * DAY, w = tp(day).getUTCDay(), passed = Math.min(1, Math.max(0, (t - day - 8 * HOUR) / (14 * HOUR)));
  const pace = (RATE[mod.id] ?? 0.4) * grow * (0.88 + 0.24 * roll(`${key}/${mod.id}`));
  return Math.floor((pace * (w === 0 ? 0.6 : w === 6 ? 0.8 : 1.12) + roll(`${key}/${d}/${mod.id}`)) * passed);
}
/** 把 from 到 to 這段時間的示範數字加進那個月：照現在的名單，每個功能記在現在負責的 bot 名下 */
function addDemo(m, key, from, to, grow) {
  for (const mod of MODULES) {
    const bot = botOf(mod.id), ai = getAi(bot?.ai);
    if (!ai) continue;
    for (let d = 1; d <= daysIn(key); d++) {
      const jobs = demoJobs(mod, key, d, to, grow) - demoJobs(mod, key, d, from, grow);
      if (jobs > 0) { put(m.demo, ai.id, bot.id, mod.id, d, jobs, jobs * mod.minutes); sign(m.who, ai, bot); }
    }
  }
  return m;
}
const noonOf = (ms) => (dayNo(ms) * DAY - TP) + 12 * HOUR;

/** 示範的官方數字：做最多的那個 AI 快用完，其他的還有空間。數字是編的，跟任何真的帳號無關 */
function demoLook(rank, now) {
  const [used, days] = [[86, 3], [22, 2], [38, 1]][rank] || [18, 5];       // 用掉幾 %、幾天後重置
  return { at: now - 2 * HOUR, used, reset: noonOf(now + days * DAY), cycle: "week", demo: true };
}

/**
 * 放示範數字：前五個月，加上這個月到今天；真的數到的另外加在上面。第一次放回傳 true。
 * 之後每次打開，從上次放到的地方接著放到現在。不接的話，過幾天再看會變成「突然少做很多」，那是假的。
 * 示範的官方數字過了重置日就換一份新的（自己填的不會動）。
 */
export function seedUsage(now = clockNow()) {
  const s = S(), nowKey = monthKey(now), first = !s.demo.at;
  const months = { ...s.months }, looks = { ...s.looks }, fees = { ...s.fees };
  const byWork = () => {
    const load = {};
    for (const m of MODULES) { const id = botOf(m.id)?.ai; load[id] = (load[id] || 0) + (RATE[m.id] ?? 0.4) * m.minutes; }
    return listAis().filter((a) => load[a.id]).sort((a, b) => load[b.id] - load[a.id]);
  };
  const more = first || (s.demo.on && now > s.demo.at);
  if (more) for (let ago = (first ? SPAN : KEEP) - 1; ago >= 0; ago--) {
    const key = shift(nowKey, -ago);
    if (first || key >= monthKey(s.demo.at)) months[key] = addDemo(draftOf(months[key]), key, s.demo.at, now, first ? GROW[SPAN - 1 - ago] : 1);
  }
  let old = 0;
  byWork().forEach((ai, rank) => {
    const last = looks[ai.id]?.at(-1);
    if (first && !last) {
      const past = GROW.slice(0, -1).map((g, i) => { const at = startOf(shift(nowKey, i - SPAN + 1)) + (23 + rank) * DAY + 12 * HOUR; return { at, used: Math.round([92, 44, 52, 38][Math.min(rank, 3)] * g), reset: at + 2 * DAY, cycle: "week", demo: true }; });
      looks[ai.id] = [...past, demoLook(rank, now)];
    } else if (last?.demo && last.reset <= now) { looks[ai.id] = trim([...looks[ai.id], demoLook(rank, now)], now); old += 1; }
    if (first && !fees[ai.id]?.length) fees[ai.id] = [{ from: shift(nowKey, 1 - SPAN), fee: rank ? 650 : 990, demo: true }];
  });
  if (more || old) usage.set({ months, looks, fees, demo: { ...s.demo, at: more ? now : s.demo.at } });
  return first;
}
/** 示範數字要不要看（收起來只剩真的數到的、自己填的） */
export const showDemo = (on) => usage.set({ demo: { ...S().demo, on: !!on } });

/* ------------------------------------------------------------------ 官方的 % 和月費：老闆自己填 */

/** 打字進來的數字：全形、逗號、%、NT$ 都看得懂；不是數字就回傳 NaN */
function readNum(x) {
  const t = String(x ?? "").normalize("NFKC").replace(/[\s,%]|NT\$?|\$|元|塊/gi, "");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
const trim = (xs, now) => xs.filter((x) => x.at > startOf(shift(monthKey(now), 1 - KEEP))).slice(-40);

/** 下一次重置是哪個時間：in＝幾天後（每週重置，0 是今天）；day＝每個月幾號 */
export function nextReset({ in: days, day }, now = clockNow()) {
  if (days != null) { const t = noonOf(now + days * DAY); return t > now ? t : Math.max(now + MIN, t + 12 * HOUR - MIN); }      // 官方有寫幾點，這裡只問哪一天，當作中午；今天中午已經過了就當作今天晚上
  const key = monthKey(now), at = (k) => startOf(k) + (Math.min(day, daysIn(k)) - 1) * DAY + 12 * HOUR;
  return at(key) > now ? at(key) : at(shift(key, 1));
}

/**
 * 把表單上填的變成一筆官方數字（還沒存；邊填邊預覽也用這個）。填錯就丟一句看得懂的話。
 *   pct 頁面上寫的 %｜left 那個數字是「還剩下」｜ago 幾天前看的（0 今天）｜reset 下一次什麼時候重置｜cycle week 每週｜month 每個月
 */
export function readLook({ pct, left = false, ago = 0, reset, cycle = "week" } = {}, now = clockNow()) {
  const n = readNum(pct), len = cycle === "month" ? 31 * DAY : 7 * DAY;
  if (!(n >= 0 && n <= 100)) throw new Error("填 0 到 100 之間的數字");
  if (!(ago >= 0) || !okNum(reset)) throw new Error("選哪一天重置");
  if (reset <= now || reset > now + len + DAY) throw new Error("重置的日子不對，選下一次重置的那一天");
  // 看的那天在上一次重置之前：這個數字算上一輪的，記著就好，不會拿來算現在
  const at = now - ago * DAY;
  let own = reset;
  while (cycleStart(own, cycle) > at) own = cycleStart(own, cycle);
  return { at, used: Math.round(left ? 100 - n : n), reset: own, cycle };
}
/** 存起來。填錯什麼都不會存 */
export function saveLook(aiId, form, now = clockNow()) {
  if (!getAi(aiId)) throw new Error("這個 AI 已經不在名單上了");
  const look = readLook(form, now), old = S().looks[aiId] || [];
  const mine = old.filter((x) => !x.demo && dayNo(x.at) < dayNo(look.at));                  // 同一天填過的換成新的（打錯重填），畫面上永遠是最後填的那個
  const demo = old.filter((x) => x.demo && monthKey(x.at) < monthKey(now));                 // 前幾個月的示範留著，這個月的換成真的
  usage.set({ looks: { ...S().looks, [aiId]: trim([...demo, ...mine, look], now) } });
  return look;
}

/** 存月費，從這個月開始算；以前的月份照舊。空白＝不填，0＝免費 */
export function saveFee(aiId, fee, now = clockNow()) {
  const from = monthKey(now), old = (S().fees[aiId] || []).filter((x) => x.from < from);
  const blank = String(fee ?? "").trim() === "", n = readNum(fee);
  if (!blank && !(n >= 0 && n <= FEE_MAX)) throw new Error("月費填數字就好，例如 650");
  usage.set({ fees: { ...S().fees, [aiId]: [...old, blank ? { from, fee: 0, none: true } : { from, fee: Math.round(n) }].slice(-KEEP) } });
}
/** 那個月的月費；沒填過是 null */
function feeOf(aiId, key) {
  const x = (S().fees[aiId] || []).filter((f) => visible(f) && f.from <= key).at(-1);
  return x && !x.none ? x : null;
}

/**
 * 每個 AI 的用量頁在哪裡（2026 年 12 月查過官方說明；選單的名字是照官方英文版寫的）。
 * left＝那一頁寫的是「還剩下幾 %」，不是「用掉幾 %」。沒查過的 AI 回傳 known: false，畫面要老實說。
 */
const WHERE = [
  { is: /claude/i, steps: ["Claude", "設定 Settings", "用量 Usage"], look: "看「Weekly limits」那一條，寫的是已經用掉幾\u00a0%。" },
  { is: /grok/i, steps: ["Grok Bot", "設定 Settings", "Usage & billing"], look: "看「Usage limits」那一格，寫的是這一週用掉幾\u00a0%。手機上叫 Usage。" },
  { is: /gpt|openai/i, steps: ["ChatGPT", "設定 Settings", "用量 Usage"], look: "看每週的那一條。它寫的是「還剩下」幾\u00a0%，不是用掉幾\u00a0%。有些帳號還沒有這一頁，找不到就先不填。", left: true },
  { is: /muse/i, steps: ["Muse", "選單 Menu", "設定 Settings"], look: "看最上面用量那一條，每週算一次，寫的是「還剩下」幾\u00a0%。用完了會停到下一週，或自己加買。", left: true },
];
export function whereToLook(ai) {
  const x = WHERE.find((w) => w.is.test(`${ai.id} ${ai.name}`));
  return x ? { known: true, steps: x.steps, look: x.look, left: !!x.left, cycle: "week" }
    : { known: false, steps: [ai.name, "設定 Settings", "用量 Usage"], look: "這個 AI 的用量頁我們沒有查過，通常在「設定」裡，找「用量」或 Usage。", left: false, cycle: "month" };
}

/* ------------------------------------------------------------------ 照目前的速度，撐不撐得到重置 */

/** 這一輪是從什麼時候開始的 */
function cycleStart(reset, cycle) {
  if (cycle === "week") return reset - 7 * DAY;
  const key = monthKey(reset), prev = shift(key, -1), d = tp(reset);
  return startOf(prev) + (Math.min(d.getUTCDate(), daysIn(prev)) - 1) * DAY + ((reset + TP) % DAY);
}
/**
 * 看官方數字和現在的時間，算這一輪撐不撐得住。
 *   state  full 用完了｜near 快用完了（八成以上）｜fast 還沒到八成，但會提早用完｜ok 夠用｜stale 已經重置過，數字過期了
 *   perDay 一天大約用幾 %（才剛重置、還看不出速度時是 0）｜outAt 照這個速度什麼時候用完｜cycleUse 一整輪大約要用幾 %｜tight 撐不到重置
 */
export function outlook(look, now = clockNow()) {
  const from = cycleStart(look.reset, look.cycle), len = look.reset - from, gone = look.at - from;
  const perDay = gone >= len * 0.07 && look.used > 0 ? (look.used / gone) * DAY : 0;
  const outAt = look.used >= 100 ? look.at : perDay ? look.at + ((100 - look.used) / perDay) * DAY : 0;
  const early = !!outAt && outAt < look.reset;
  const state = now >= look.reset ? "stale" : look.used >= 100 ? "full" : look.used >= NEAR ? "near" : early ? "fast" : "ok";
  const tight = state !== "stale" && (early || (state === "near" && !perDay));
  const out = { ...look, state, perDay, outAt, tight, left: 100 - look.used, cycleUse: Math.round((perDay * len) / DAY) };
  const back = dayText(look.reset, now);
  out.text = state === "stale" ? `${back}重置過了，這個數字過期了，再看一次`
    : state === "full" ? `已經用完了，${back}重置`
    : early && outAt <= now ? `照這個速度，現在可能已經用完了，再看一次`
    : early ? (dayNo(outAt) === dayNo(look.reset) ? `照這個速度剛好撐到${back}重置，有點緊` : `照這個速度，${dayText(outAt, now)}就會用完，${back}才重置`)
    : perDay ? `照這個速度，撐得到${back}重置` : `${back}重置`;
  out.text = sp(out.text);
  return out;
}
export const STATE_NAME = { full: "用完了", near: "快用完了", fast: "用太快", ok: "夠用", stale: "過期了" };
export const latestLook = (aiId) => (S().looks[aiId] || []).filter(visible).at(-1);
const latest = (aiId) => (S().looks[aiId] || []).filter(visible).at(-1);

/* ------------------------------------------------------------------ 一個月的報告 */

/** 佔比湊成剛好 100%（一個一個四捨五入，加起來會變 99 或 101） */
export function shares(list) {
  const all = list.reduce((a, b) => a + b, 0);
  if (!all) return list.map(() => 0);
  const raw = list.map((n) => (n / all) * 100), out = raw.map(Math.floor);
  const order = raw.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = 100 - out.reduce((a, b) => a + b, 0); k < left; k++) out[order[k][1]] += 1;
  return out;
}
export const shareText = (share, jobs) => (jobs && !share ? "不到 1%" : `${share}%`);

/** 一個月的帳攤平：每一列是「哪個 AI 的哪個 bot 做哪個功能，幾件、幾分鐘」 */
function tally(key) {
  const m = S().months[key], out = { key, rows: [], days: {}, jobs: 0, minutes: 0, demo: false, counted: 0, who: m?.who || { ais: {}, bots: {} } };
  for (const part of m ? ["real", "demo"] : []) {
    if (part === "demo" && !S().demo.on) continue;
    for (const [ai, bots] of Object.entries(m[part].rows)) for (const [bot, mods] of Object.entries(bots)) for (const [mod, [jobs, minutes]] of Object.entries(mods)) {
      out.rows.push({ ai, bot, mod, jobs, minutes });
      out.jobs += jobs;
      out.minutes += minutes;
      if (part === "demo") out.demo = true; else out.counted += jobs;
    }
    for (const [ai, d] of Object.entries(m[part].days)) d.forEach((n, i) => { (out.days[ai] ||= Array(31).fill(0))[i] += n; });
  }
  return out;
}
const add = (rows) => rows.reduce((a, r) => ({ jobs: a.jobs + r.jobs, minutes: a.minutes + r.minutes }), { jobs: 0, minutes: 0 });

/** 現在的名字、顏色；已經拿掉的就用那時候記下來的。was＝那個月叫別的名字 */
function known(live, old, lost, past) {
  return { name: live?.name || old?.[0] || lost, color: live?.color || old?.[1] || "silver", gone: !live, was: past && live && old && old[0] !== live.name ? old[0] : "" };
}
const aiInfo = (id, who, past) => { const live = getAi(id), old = who.ais[id]; return { id, shape: live?.shape || old?.[2] || "hex", ...known(live, old, "拿掉的 AI", past) }; };
const botInfo = (id, who, past) => { const live = getBot(id), old = who.bots[id]; return { id, look: live?.look || old?.[2] || "", mat: live?.mat || old?.[3] || "", ...known(live, old, "拿掉的 bot", past) }; };

/** 同一個 bot 的幾列併成一列，做最久的在前面 */
function byBot(rows, who, past) {
  const out = new Map();
  for (const r of rows) {
    const x = out.get(r.bot) || { ...botInfo(r.bot, who, past), jobs: 0, minutes: 0, mods: [], ais: [] };
    x.jobs += r.jobs;
    x.minutes += r.minutes;
    const name = getModule(r.mod)?.name;
    if (name && !x.mods.includes(name)) x.mods.push(name);
    if (!x.ais.includes(r.ai)) x.ais.push(r.ai);
    out.set(r.bot, x);
  }
  return [...out.values()].sort((a, b) => b.minutes - a.minutes || b.jobs - a.jobs);
}

/** 那個月有沒有從頭數到尾（中途才開始數的，拿來比會以為暴增） */
const whole = (t) => t.demo || (!!S().since && S().since <= startOf(t.key) + DAY);

/**
 * 跟上個月比。這個月還沒過完，只跟上個月「同一天、同一個時間」以前的比；不然月初看起來永遠是「變少」。
 * 回傳 { dir: up｜down｜same｜""（不能比）, pct, was, text 一句話, big 大字「多 8%」, small 小字「比上個月同期」 }
 */
function compare(jobs, days, prev, { isNow, day, part, demo }) {
  const base = isNow ? "上個月同期" : monthName(prev.key), say = (o) => ({ dir: "", big: "", small: "", ...o, text: sp(o.text) });
  if (!prev.jobs) return say({ text: "" });
  if (!whole(prev)) return say({ text: `${monthName(prev.key)}是${mdText(S().since)}才開始數的，還不能比` });
  if (prev.demo && !demo) return say({ text: `${monthName(prev.key)}有示範數字，不能拿來比` });
  if (isNow && day <= 2) return say({ text: "這個月才剛開始，過幾天再比" });
  const d = days || [], was = Math.round(isNow ? d.slice(0, day - 1).reduce((a, n) => a + n, 0) + (d[day - 1] || 0) * part : d.reduce((a, n) => a + n, 0));
  if (!was) return say({ dir: jobs ? "up" : "same", was, text: `${base}${jobs ? "還沒開始做" : "也沒有做"}` });
  const diff = jobs - was, pct = Math.round((diff / was) * 100), more = diff > 0 ? "多" : "少", dir = diff > 0 ? "up" : "down";
  if (Math.abs(pct) < 3) return say({ dir: "same", pct, was, text: `跟${base}差不多`, big: "差不多", small: sp(`跟${base}比`) });
  if (pct >= 100 && was >= 10) { const x = `${(jobs / was).toFixed(1).replace(".0", "")}倍`; return say({ dir, pct, was, text: `是${base}的${x}`, big: sp(x), small: sp(`跟${base}比`) }); }
  const how = was < 10 ? `${Math.abs(diff)}件` : `${Math.abs(pct)}%`;                 // 件數很少的時候講幾 % 會嚇到人
  return say({ dir, pct, was, text: `比${base}${more}${how}`, big: sp(`${more}${how}`), small: sp(`比${base}`) });
}

/** 有資料的第一個月到這個月（中間沒資料的月份也算） */
export function listMonths(now = clockNow()) {
  const nowKey = monthKey(now), keys = Object.keys(S().months).filter((k) => k <= nowKey && tally(k).jobs).sort();
  const out = [];
  for (let k = keys[0] || nowKey; k <= nowKey; k = shift(k, 1)) out.push(k);
  return out;
}

/**
 * 某個月的完整報告（畫面要的全部在這裡）：
 *   total { jobs, minutes, change, expect 照這個速度到月底大約幾件 }
 *   ais   每個 AI：{ id, name, color, shape, gone, was, jobs, minutes, share, change, look 官方數字, fee, perJob, trend 半年每個月幾件, bots }
 *   bots  全部的 bot，做最久的在前面｜trend 半年每個月 { key, jobs, now, demo, parts: [{ ai, jobs }] }｜legend 趨勢圖裡出現過的 AI
 *   headline 一句結論 { text, parts: [[字, 要不要強調]] }｜sub 補一句｜tips 建議（只有這個月才有）｜demo 裡面有示範數字｜counted 真的數到幾件
 */
export function monthReport(month, { now = clockNow() } = {}) {
  const nowKey = monthKey(now), key = month || nowKey, isNow = key === nowKey, cur = tally(key), prev = tally(shift(key, -1));
  const day = tp(now).getUTCDate(), at = { isNow, day, part: ((now + TP) % DAY) / DAY, demo: cur.demo };
  const ids = listAis().map((a) => a.id), has = new Set(cur.rows.map((r) => r.ai));
  // 名單上的 AI 照名單的順序；已經拿掉、但那個月有做事的排在後面。以前的月份只列有做事的、有付月費的（付了沒用到也是錢）
  const mine = [...ids.filter((id) => isNow || has.has(id) || (cur.jobs && feeOf(id, key)?.fee)), ...[...has].filter((id) => !ids.includes(id)).sort()];
  const sums = mine.map((id) => add(cur.rows.filter((r) => r.ai === id))), parts = shares(sums.map((x) => x.jobs));

  const months = Object.keys(S().months), lastShown = key > shift(nowKey, -SPAN) ? nowKey : shift(key, SPAN - 1);
  const span = Array.from({ length: SPAN }, (_, i) => shift(lastShown, i - SPAN + 1)).map((k) => (months.includes(k) ? tally(k) : { key: k, rows: [], jobs: 0, demo: false, who: { ais: {}, bots: {} } }));
  const jobsIn = (t, id) => add(t.rows.filter((r) => r.ai === id)).jobs;
  const inSpan = new Set(span.flatMap((t) => t.rows.map((r) => r.ai)));
  const shown = [...ids.filter((id) => inSpan.has(id)), ...[...inSpan].filter((id) => !ids.includes(id)).sort()];
  const whoEver = { ais: Object.assign({}, ...span.map((t) => t.who.ais)), bots: {} };

  const ais = mine.map((id, i) => {
    const info = aiInfo(id, cur.who, !isNow), mineRows = cur.rows.filter((r) => r.ai === id), fee = feeOf(id, key);
    const bots = byBot(mineRows, cur.who, !isNow);
    if (isNow) for (const b of listBots(id)) if (!bots.some((x) => x.id === b.id)) bots.push({ ...botInfo(b.id, cur.who, false), jobs: 0, minutes: 0, mods: b.mods.map((m) => getModule(m).name), ais: [id] });
    return {
      ...info, ...sums[i], share: parts[i], bots, team: isNow && !info.gone ? listBots(id).length : bots.length,
      change: compare(sums[i].jobs, prev.days[id], prev, at),
      look: isNow ? (latest(id) && !info.gone ? outlook(latest(id), now) : null) : peakOf(id, key),
      fee: fee?.fee ?? null, feeDemo: !!fee?.demo, perJob: fee && sums[i].jobs ? fee.fee / sums[i].jobs : null,
      trend: span.map((t) => jobsIn(t, id)),
    };
  });

  const from = Math.max(startOf(key), cur.demo ? 0 : S().since || 0), passed = (now - from) / DAY, rest = (startOf(shift(key, 1)) - now) / DAY;
  const allDays = Object.values(prev.days).reduce((a, d) => a.map((n, i) => n + d[i]), Array(31).fill(0));
  const r = {
    key, name: monthName(key), title: `${key.slice(0, 4)} 年 ${monthName(key)}`, isNow, today: mdText(now), prev: shift(key, -1),
    demo: cur.demo, counted: cur.counted, since: S().since, empty: !cur.jobs,
    total: { jobs: cur.jobs, minutes: cur.minutes, change: compare(cur.jobs, allDays, prev, at), expect: isNow && passed >= 5 && cur.jobs ? Math.round(cur.jobs + (cur.jobs / passed) * rest) : 0,
      fee: ais.reduce((a, x) => a + (x.fee || 0), 0) },
    ais, bots: byBot(cur.rows, cur.who, !isNow),
    trend: span.map((t) => ({ key: t.key, name: monthName(t.key), jobs: t.jobs, now: t.key === nowKey, demo: t.demo, parts: shown.map((id) => ({ ai: id, jobs: jobsIn(t, id) })) })),
    legend: shown.map((id) => aiInfo(id, whoEver, false)),
  };
  r.tips = isNow ? advise(now) : [];
  Object.assign(r, conclude(r, now));
  return r;
}
/** 以前的月份：那個月填過的官方數字，看最高的那次 */
function peakOf(aiId, key) {
  const x = (S().looks[aiId] || []).filter((l) => visible(l) && monthKey(l.at) === key).sort((a, b) => b.used - a.used)[0];
  return x ? { ...x, state: x.used >= 100 ? "full" : x.used >= NEAR ? "near" : "ok", past: true, text: `${mdText(x.at)} 看的，那個月最高的一次` } : null;
}

/** 一句話講結論：有 AI 快用完就先講這個，不然講誰做最多 */
function conclude(r, now) {
  const busy = r.ais.filter((a) => a.jobs), top = [...busy].sort((a, b) => b.jobs - a.jobs)[0], when = r.isNow ? "這個月" : r.name;
  const hot = r.ais.filter((a) => r.isNow && a.look?.tight).sort((a, b) => a.look.outAt - b.look.outAt)[0], o = hot?.look;
  const parts = o ? (o.state === "full" ? [[hot.name, 1], ["用完了，", 0], [dayText(o.reset, now), 1], ["重置", 0]]
    : !o.outAt || o.outAt <= now ? [[hot.name, 1], ["快用完了，再看一次官方數字", 0]]
    : [[hot.name, 1], [`${o.state === "near" ? "快用完了" : "用得比較快"}，照這個速度`, 0], [dayText(o.outAt, now), 1], ["就沒了", 0]])
    : !busy.length ? [[`${when}${r.isNow ? "還沒有" : "沒有"}做完的事`, 0]]
    : busy.length === 1 ? [[when, 0], [top.name, 1], ["做了", 0], [`${num(top.jobs)} 件`, 1]]
    : [[when, 0], [top.name, 1], ["做最多，佔全部事情的", 0], [shareText(top.share, top.jobs), 1]];
  const c = r.total.change.text;
  const sub = r.empty ? (r.isNow ? "交代一件事，做完就會記在這裡。" : "那個月沒有數到做完的事。")
    : `${r.isNow ? "到今天" : ""}一共做了 ${num(r.total.jobs)} 件，約 ${hoursText(r.total.minutes)}${c ? `，${c}` : ""}。`;
  // 每一段自己帶好前面的空格，畫面直接一段一段放就好
  const spaced = parts.map(([t, strong], i) => [`${sp((parts[i - 1]?.[0] || "").slice(-1) + t.slice(0, 1)).includes(" ") ? " " : ""}${sp(t)}`, !!strong]);
  return { headline: { text: spaced.map(([t]) => t).join(""), parts: spaced, ai: hot?.id || top?.id || null, alert: !!hot }, sub };
}

/* ------------------------------------------------------------------ 建議：把哪個功能換給誰 */

// 好換手的功能：只是整理資料、寫字。要登入平台、會送東西出去、要做圖的都不列，換 AI 不一定做得來
const EASY = new Set(["recon", "catalog", "copy", "report", "archive", "member", "stock", "gig"]);

/** 每個功能現在一天大約花幾分鐘：看這個月；月初資料太少，連上個月一起看 */
function dailyLoad(now) {
  const load = {}, key = monthKey(now);
  const spanOf = (t, end) => (end - Math.max(startOf(t.key), t.demo ? 0 : S().since || 0)) / DAY;
  const cur = tally(key), used = [cur];
  let days = spanOf(cur, now);
  if (days < 7) { const p = tally(shift(key, -1)); if (p.jobs) { used.push(p); days += spanOf(p, startOf(key)); } }
  for (const t of used) for (const r of t.rows) load[r.mod] = (load[r.mod] || 0) + r.minutes;
  for (const k of Object.keys(load)) load[k] /= Math.max(1, days);
  return load;
}

/** 目的地的哪個 bot 接：做同一類事情的先，再來是手上最不忙的 */
function heirIn(aiId, module, load) {
  const lane = getModule(module).lane, busy = (b) => b.mods.reduce((n, m) => n + (load[m] || 0), 0);
  return listBots(aiId).map((b) => [b.mods.some((m) => getModule(m).lane === lane) ? 0 : 1, busy(b), b]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]?.[2] || null;
}

/**
 * 想幾個建議（沒有值得講的就是空的）：
 *   move    把一個功能換給還有空間的 AI：{ module, name, from, to（AI）, fromBot, toBot, cut 每一輪大約少用幾 %, text, gain, room, apply(), undo() }
 *   ask     少一個官方數字才算得出來｜ease 固定排程可以少跑幾次｜outside 大部分是在這個 app 以外用掉的｜idle 付了錢卻很少用
 * 每一個都帶著 demo（算的時候用到哪一種示範數字，沒有就是空的），畫面要標出來。
 * 前提：做得越久、用得越多（官方沒有公布怎麼算，只能這樣估），畫面上要一起寫出來。
 */
export function advise(now = clockNow()) {
  const load = dailyLoad(now), out = [], m = S().move;
  const team = listAis().map((ai) => {
    const bots = listBots(ai.id), look = latest(ai.id), o = look && outlook(look, now);
    const old = !o || o.state === "stale" || (m?.toAi === ai.id && m.at >= look.at);      // 過期的不能用；剛接手新工作的，之前看的數字也還沒算進去
    return { ai, bots, look, o: old ? null : o, work: bots.reduce((n, b) => n + b.mods.reduce((m, id) => m + (load[id] || 0), 0), 0) };
  });
  const tight = team.filter((x) => x.o?.tight).sort((a, b) => a.o.outAt - b.o.outAt);
  for (const x of tight) {
    if (m && m.fromAi === x.ai.id && m.at >= x.look.at) continue;                    // 剛換過：等他再看一次官方數字，不要一直叫他換
    if (x.work < 5) { out.push({ kind: "outside", id: `outside/${x.ai.id}`, ai: x.ai, title: `${x.ai.name}大多不是在這裡用掉的`, text: `官方寫用掉${x.o.used}%，可是這裡數到它做的事很少：多半是在這個 app 以外用的，從這裡換人幫不上忙。` }); continue; }
    const best = bestMove(x, team, load);
    if (best) out.push(moveTip(x, best, now));
    else {
      // 有得換，只是不知道別人還有沒有空間：請他補一個數字
      const blank = team.filter((y) => y !== x && y.bots.length && !y.o).sort((a, b) => a.work - b.work)[0];
      const easy = x.bots.some((b) => b.mods.some((id) => EASY.has(id) && (load[id] || 0) / x.work >= WORTH));
      if (blank && easy) out.push({ kind: "ask", id: `ask/${blank.ai.id}`, ai: blank.ai, title: `看一下${blank.ai.name}還有沒有空間`, text: `${x.ai.name}${x.o.state === "full" ? "用完了" : "快不夠用了"}。填上${blank.ai.name}的官方數字，就能算要不要換一些事給它。` });
    }
    const slow = slowDown(x);
    if (slow) out.push(slow);
  }
  if (!team.some((x) => x.o)) {
    const x = [...team].sort((a, b) => b.work - a.work)[0];
    if (x?.work) out.push({ kind: "ask", id: `ask/${x.ai.id}`, ai: x.ai, title: `填一下${x.ai.name}的官方數字`, text: `去它的用量頁看一眼，把 % 填進來，就算得出什麼時候會用完。` });
  }
  const t = tally(monthKey(now));
  if (tp(now).getUTCDate() >= 10 && whole(t)) for (const x of team) {
    const jobs = add(t.rows.filter((r) => r.ai === x.ai.id)).jobs, fee = feeOf(x.ai.id, t.key);
    if (fee?.fee && jobs <= 3) out.push({ kind: "idle", id: `idle/${x.ai.id}`, ai: x.ai, demo: fee.demo ? "fee" : "", title: `${x.ai.name}這個月很少用到`, text: `這裡只數到${jobs}件，月費${nt(fee.fee)}。如果你自己平常也沒在用，可以想想要不要先停。` });
  }
  for (const x of out) {
    // 用到任何一個示範數字，算出來的就是示範：look 官方 % 是示範｜fee 月費是示範｜jobs 只剩件數和時間還有示範
    x.demo ||= [x.from, x.to, x.ai].some((a) => a && latest(a.id)?.demo) ? "look" : t.demo ? "jobs" : "";
    x.skip = x.kind === "move" ? `move/${x.from.id}` : x.id;       // 換人的建議：說了先不要，就不要馬上改推另一個功能
    for (const k of ["title", "text", "gain", "effect", "room"]) if (x[k]) x[k] = sp(x[k]);
  }
  return out.filter((x) => !skipped(x, now)).slice(0, 3);
}

/** 一天用掉幾 %；才剛重置看不出速度的，當作今天一天就用了這麼多 */
const pace = (o) => o.perDay || Math.max(1, o.used);

/** 從 x 換出去最划算的一個功能：省最多，而且接手的 AI 換過去之後整輪還在八成以內 */
function bestMove(x, team, load) {
  let best = null;
  for (const b of x.bots) for (const id of b.mods) {
    const cut = (load[id] || 0) / x.work;
    if (!EASY.has(id) || cut < WORTH) continue;
    for (const y of team) {
      if (y === x || !y.bots.length || !y.o || y.o.tight || y.o.used >= NEAR) continue;
      // 接手之後一天多用幾 %：照它自己做事的耗用算；它在這裡還沒做過事就沒得比，改用原本那個 AI 的耗用（寧可多估）
      const mineRate = pace(x.o) / x.work, itsRate = y.work >= 5 ? y.o.perDay / y.work : 0;
      const perDay = y.o.perDay + load[id] * (itsRate || mineRate), left = Math.max(0, y.o.reset - y.o.at) / DAY, len = (y.o.reset - cycleStart(y.o.reset, y.o.cycle)) / DAY;
      const use = Math.round(Math.max(perDay * len, y.o.used + perDay * left));
      if (use > ROOM) continue;
      if (!best || cut > best.cut + 1e-9 || (cut > best.cut - 1e-9 && use < best.use)) best = { module: id, cut, use, from: b, y };
    }
  }
  return best && { ...best, to: heirIn(best.y.ai.id, best.module, load) };
}

function moveTip(x, { module, cut, use, from, to, y }, now) {
  const mod = getModule(module), o = x.o, a = x.ai, b = y.ai, week = o.cycle === "week", len = week ? 7 : 30, pct = Math.round(cut * 100);
  // 一輪的額度撐幾天：換之前、換之後。用原本的速度算，看得到「換這一個」差多少
  const lasts = (perDay) => Math.min(len, 100 / perDay), before = lasts(pace(o)), after = lasts(pace(o) * (1 - cut)), days = (n) => `${n.toFixed(1).replace(".0", "")}天`;
  const effect = after >= len ? `換過去之後，${week ? "一整週" : "一整個月"}都夠用` : `一${week ? "週" : "個月"}的量本來大約撐${days(before)}，換過去撐${days(after)}`;
  return {
    kind: "move", id: `move/${module}/${b.id}`, module, name: mod.name, does: mod.does, from: a, to: b, fromBot: from, toBot: to, cut: pct, use, before, after, len,
    title: `把「${mod.name}」換給${b.name}做`,
    text: `${a.name}${o.state === "full" ? "用完了" : `撐不到${dayText(o.reset, now)}重置`}，${b.name}還有空間。`,
    gain: `${a.name}${week ? "每週" : "每個月"}大約少用${pct}%`,
    effect: o.state === "full" ? `這一輪已經用完了，下一輪開始有差：${effect}` : effect,
    room: `${b.name}接手後，${y.o.cycle === "week" ? "一週" : "一個月"}大約用到${use}%`,
    assume: "這是估的：當作做得越久用得越多，而且用量都花在這裡的事。換過去幾天後再看一次官方數字，就知道實際省多少。",
    apply: () => applyMove({ module, from: from.id, to: to.id, cut: pct }, now), undo: undoMove,
  };
}

/** 每天固定跑、又很花時間的排程：少跑幾次最省（官方也是建議先少跑、再想加錢） */
function slowDown(x) {
  let top = null;
  for (const r of desk.get().recurring) {
    const often = r.rule?.kind === "often";      // 一天好幾次的：你自己指定多久一次的才要提醒，沒指定的會看用量自己慢下來
    if (!r.on || (often ? !r.own : r.rule?.kind !== "daily")) continue;
    const runs = often ? Math.max(1, Math.floor((((r.rule.close ?? DAY_CLOSE) - (r.rule.open ?? DAY_OPEN)) * 60) / r.rule.every)) : 1;
    const cut = runs * (r.modules || []).reduce((n, id) => n + (x.bots.some((b) => b.mods.includes(id)) ? getModule(id)?.minutes || 0 : 0), 0) / x.work;
    if (!top || cut > top.cut) top = { r, cut, often };
  }
  if (!top || top.cut < 0.1) return null;
  const share = Math.min(100, Math.round(top.cut * 100)), name = `${x.ai.name}${/[a-z0-9]$/i.test(x.ai.name) ? " " : ""}`;
  if (top.often) return { kind: "ease", id: `ease/${top.r.id}`, ai: x.ai, title: `「${top.r.title}」可以少跑幾次`, text: `你指定${everyText(top.r.rule.every)}一次，大約佔${name}${share}%的時間。改成「看用量」，快不夠用的時候它會自己慢下來。`, share, save: 0 };
  const save = Math.round(share * (4 / 7));
  return { kind: "ease", id: `ease/${top.r.id}`, ai: x.ai, title: `「${top.r.title}」可以少跑幾次`, text: `它每天跑，大約佔${name}${share}%的時間。改成一週三次，大約省${save}%。`, share, save };
}

/** 照建議換過去：功能交給另一個 bot。中間有人動過名單就不換，請他重看一次建議 */
export function applyMove({ module, from, to, cut = 0 }, now = clockNow()) {
  const dest = getBot(to), home = botOf(module);
  if (!dest || !home || home.id !== from) throw new Error("bot 名單剛剛有變，這個建議不能用了");
  const move = { at: now, module, from, to, fromAi: home.ai, toAi: dest.ai, cut };
  moveModule(module, to);
  usage.set({ move });
  return dest;
}
/** 最近一次換的，還能不能復原：功能還在那個 bot 手上、原本的 bot 也還在，而且是這一週內換的 */
export function lastMove(now = clockNow()) {
  const m = S().move;
  if (!m || m.hide || now - m.at > 7 * DAY || botOf(m.module)?.id !== m.to || !getBot(m.from)) return null;
  return { ...m, name: getModule(m.module).name, fromBot: getBot(m.from), toBot: getBot(m.to), fromName: getAi(getBot(m.from).ai).name, toName: getAi(getBot(m.to).ai).name };
}
/** 復原：交還給原本的 bot。不能復原就回傳 false，什麼都不動 */
export function undoMove(now = clockNow()) {
  const m = lastMove(now);
  if (!m) return false;
  moveModule(m.module, m.from);
  usage.set({ move: null });
  return true;
}
/** 「先不要」：這個建議一個禮拜內不再提；中間填了新的官方數字，情況不一樣了，就可以再提 */
export const skipTip = (tip, now = clockNow()) => usage.set({ skip: { ...each(S().skip, (at) => (now - at < 7 * DAY ? at : undefined)), [tip.skip]: now } });
const skipped = (tip, now) => { const at = S().skip[tip.skip]; return at != null && now - at < 7 * DAY && at >= (latest((tip.from || tip.ai).id)?.at || 0); };
/** 「知道了」：收起那張卡（還是記得換過，看到新的官方數字之前不會再叫他換） */
export const hideMove = () => { if (S().move) usage.set({ move: { ...S().move, hide: true } }); };

/* ------------------------------------------------------------------ 月報：每個月 1 號起，上個月的總結給他看一次 */

export function monthlyDigest(now = clockNow()) {
  const key = shift(monthKey(now), -1);
  if (S().digest >= key) return null;                          // 看過了（年月寫成 2026-12，直接比大小就是比先後）
  const r = monthReport(key, { now });
  if (r.empty) return null;
  const busy = r.bots[0];
  return {
    month: key, name: r.name, title: `${r.name}的 AI 月報`, demo: r.demo, report: r, headline: r.headline,
    lines: [
      `一共做了 ${num(r.total.jobs)} 件，約 ${hoursText(r.total.minutes)}`,
      r.total.change.text,
      busy && `最忙的是「${busy.name}」，做了約 ${hoursText(busy.minutes)}`,
      r.total.fee && `月費一共 ${nt(r.total.fee)}，平均每件約 ${perJobText(r.total.fee / r.total.jobs)}`,
    ].filter(Boolean),
  };
}
/** 看過月報了，這個月不再跳出來 */
export function markDigestSeen(key = shift(monthKey(clockNow()), -1)) {
  if (okMonth(key) && key > S().digest) usage.set({ digest: key });
}

/* ------------------------------------------------------------------ 圖表用的顏色 */

const lab = (hex) => { const { l, c, h } = lchOf(hex), a = (h * Math.PI) / 180; return [l * 100, c * 100 * Math.cos(a), c * 100 * Math.sin(a)]; };
const gapOf = (a, b) => Math.hypot(...lab(a).map((x, i) => x - lab(b)[i]));
/**
 * 每個 AI 在圖表裡的顏色：用它自己的色相，調到深色底上剛好的亮度（臉的漸層太亮，整塊塗滿會刺眼）。
 * 跟前面任何一家太像的就換一階深淺：中間那家這個月沒做事的時候，兩塊會直接靠在一起。圖上另外都有頭形和名字，不靠顏色也認得出來。
 */
export function chartColors(ais) {
  const out = {};
  for (const ai of ais) {
    const { c, h } = lchOf(botColor(ai.color).b), used = Object.values(out);
    const far = (x) => Math.min(99, ...used.map((y) => gapOf(x, y)));
    const tones = [0.69, 0.56, 0.54, 0.62].map((l) => hexFrom({ l, c: c < 0.05 ? c : 0.14, h }));
    out[ai.id] = tones.find((x) => far(x) >= 15) || tones.sort((a, b) => far(b) - far(a))[0];
  }
  return out;
}
