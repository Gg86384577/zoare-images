// QBI bot — 每天自動做的事，用一句話調
//
//   「海巡多做幾次」「回客人勤一點」「海巡、回客服用更高頻率執行」   這幾件多做一點，還是會看用量（lean）
//   「海巡不用那麼常」                                           少做一點
//   「不要自動海巡了」「自動海巡打開」                            不再自己做、又自己做
//   「回客人做到晚上十二點」「半夜也要回客人」                    幾點到幾點做
//   「每天自動做的先關掉」「沒交代的時候也要自己做」「省著用」    整個關掉、打開、換步調
//
//   takeDaily(text, state)     看得懂的拿出來（turns），其他的照原本的走（rest）。還沒動
//   turnDaily(turns)           真的改。回傳復原用的 back（undoDaily）
//   dailySay(turn, { will })   改了什麼，一句話。will＝還沒改，等他按了才改
//
// 「每 30 分鐘海巡一次」這種有說多久一次的，走固定排程那邊（dispatch.js、console.js 的 begin）。

import { hm } from "../core/format.js";
import { desk, clockNow, setSettings, putBack, toggleRecurring } from "./console.js";
import { parseRecur, everyText, oftenText, doesOne, ROUTINE, DAY_OPEN, DAY_CLOSE } from "./dispatch.js";
import { DAILY, dailyOf, PACES, paceNow, paceOf, leanMore, replan, setPace } from "./daily.js";

/* ------------------------------------------------------------------ 聽懂 */

// 講的是哪一件（dispatch.js 的 ROUTINE）。「客人多一點」「訂單多一點」不是在講這個，所以一定要有「回、看」
const ABOUT = ROUTINE;
const ONE = Object.values(ABOUT).join("|"), SOME = `(?:${ONE})(?:(?:、|和|跟|與|還有|及|，|,)(?:${ONE}))*`;
/** 「每天自動做的」「沒交代的時候自己做的」：全部 */
const ALL = "(?:(?:每天|平常)?(?:都)?(?:自動|自己)(?:會)?(?:在)?做的(?:那些|幾件)?(?:事情?|工作)?|每天(?:固定)?(?:自動|自己)做(?:的)?|每天的(?:事情?|工作))";
const LEAD = "^(?:(?:比如說?|例如|譬如|像是|尤其是?|特別是|以後|之後|往後|從?現在(?:起|開始)?|請|麻煩|幫我|把|讓|那|就|也|先|再|可以|平常|我要|我想|希望)\\s*)*", TAIL = "(?:就好了?|好了|吧|了|喔|哦|啦|唷|一下)*$";
const DOES = "(?:做|跑|巡|回|看|查|執行)?", BIT = "(?:一點點?|一些|點|些|幾次|幾趟|幾輪|幾遍)", CAN = "(?:的|要|都|也|再|可以|能|能不能|請|幫我|應該)*";
const MORE = `(?:${DOES}得?更?多${DOES}${BIT}|多${DOES}|${DOES}得?更?(?:勤勞?|勤快|常|頻繁|密集)${BIT}|更(?:勤勞?|勤快|常|頻繁|密集)${DOES}|(?:頻率|次數)(?:再|要|可以|都|調|拉|改|變|更)*(?:高|多|提高|增加|加高|加多)${BIT}?|(?:用|要|以)*(?:更|比較|再)?高(?:一點)?的?頻率(?:去|來)?${DOES})`;
const LESS = `(?:${DOES}得?更?少${DOES}${BIT}|少${DOES}|${DOES}得?(?:慢|久)${BIT}(?:一次)?|(?:不用|不要|不必|不需要|別)${DOES}得?(?:那麼|這麼|太)(?:常|多次?|頻繁|勤勞?|密集)${DOES}|(?:頻率|次數)(?:再|要|可以|都|調|拉|改|變|更)*(?:低|少|降低|減少)${BIT}?|(?:用|要|以)*(?:更|比較|再)?低(?:一點)?的?頻率(?:去|來)?${DOES})`;
const NOT_DO = "(?:先|都|就|也|全部|暫時|可以|直接)*(?:關掉|關閉|關起來|關了?|停掉|停下來|停了?|暫停|不要(?:再)?(?:自己|自動)?(?:做|跑)?|不用(?:再)?(?:自己|自動)?(?:做|跑)?|取消)(?:掉|了)?";
const DO_IT = "(?:都|再|就|也|全部|重新|可以)*(?:打開|開啟|開起來|開|恢復|繼續(?:做|跑)?|照常(?:做|跑)?)";
const CLOCK = "(?:凌晨|早上|上午|中午|下午|晚上|半夜)?\\s*(?:\\d{1,2}[:：]\\d{2}|(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})\\s*點(?:半|整|鐘)?)", SPAN = `${CLOCK}\\s*(?:到|至|~|～|-)\\s*${CLOCK}`;
const DONT = "(?:不要|不用|別|不必)(?:再)?(?:自動|自己|繼續)?(?:去)?";
const LATE = "晚上|深夜|睡前", NIGHT = "半夜|凌晨|三更半夜|整天|一整天|全天|(?:24|二十四)\\s*小時|睡覺(?:的時候|時間?)";
const re = (body, flags = "") => new RegExp(`${LEAD}${body}${TAIL}`, `i${flags}`);
const SAYS = [
  // 沒交代的時候：自己做、不要自己做
  [new RegExp(`^(?:以後|之後|往後|然後|並且|而且)?(?:在)?我?(?:如果|要是)?沒(?:有)?(?:在)?(?:交代|分配|派|吩咐|安排|指定|說)(?:你們?|事情?|工作|任務|什麼)*(?:的)?(?:時候?|話)?[，,\\s]*[^，,。；;]{0,12}?(不要|不用|別|不准)?(?:自己|自動)[^，,。；;]{0,12}(?:做|執行|跑|動|找事)[^，,。；;]{0,10}$`), (m) => ({ all: true, how: m[1] ? "off" : "on" })],
  [re(`${ALL}${NOT_DO}`), () => ({ all: true, how: "off" })],
  [re(`(?:不要|不用|別)(?:再)?(?:自動|自己)做(?:每天的)?(?:事情?|工作)?`), () => ({ all: true, how: "off" })],
  [re(`(?:${ALL}${DO_IT}|(?:打開|開啟|恢復)${ALL})`), () => ({ all: true, how: "on" })],
  [re(`(?:${ALL}${CAN}${MORE}|(?:用量)?(?:盡量|儘量)(?:用|做)(?:多一點|完)?|用量(?:可以)?用?(?:多一點|用完))`), () => ({ all: true, how: "more" })],
  [re(`(?:${ALL}${CAN}${LESS}|(?:用量)?(?:省著|省一點|節省(?:一點)?|省)(?:用|一點)?(?:用量)?|用量省(?:一點|著用))`), () => ({ all: true, how: "less" })],
  // 哪一件多做、少做
  [re(`(?<who>${SOME})${CAN}${MORE}`), () => ({ how: "more" })],
  [re(`(?<who>${SOME})${CAN}${LESS}`), () => ({ how: "less" })],
  [re(`(?:更?多|更常|更勤勞?|更頻繁)(?:地|的)?(?:做|去)?(?<who>${ONE})${BIT}?`), () => ({ how: "more" })],
  [re(`少(?:做|去)?(?<who>${ONE})${BIT}`), () => ({ how: "less" })],
  // 哪一件不要自己做、又要自己做
  [re(`(?:都)?(?:不要|不用|別|不必)(?:再)?(?:一直)?(?:自動|自己|主動)(?:去|來|幫我)*(?<who>${SOME})`), () => ({ how: "off" })],
  [re(`(?:自動|主動)(?:去)?(?<who>${SOME})${NOT_DO}`), () => ({ how: "off" })],
  [re(`(?:每天|自動|自己|主動)*(?<who>${SOME})(?:的)?${DO_IT}`), () => ({ how: "on" })],
  [re(`(?:打開|開啟|恢復|繼續)+(?:每天|自動|自己|主動)*(?<who>${SOME})`), () => ({ how: "on" })],
  [re(`開始(?:每天|自動|自己|主動)+(?<who>${SOME})`), () => ({ how: "on" })],      // 「現在開始對帳」是叫它馬上做一次，不是在講這個
  // 「每天自動海巡」：本來就有，不用再排一條。「以後自動回客人」說的是回覆不用先問，那是規矩，不在這裡
  [re(`每天(?:都|也|就|要|請|幫我)*(?:自動|自己|主動)(?:去|來|幫我)*(?<who>${SOME})`), () => ({ how: "on" })],
  [re(`(?:自動|主動)(?:去|來|幫我)*(?<who>(?:${ABOUT.patrol}|${ABOUT.order}|${ABOUT.news}))`), () => ({ how: "on" })],
  [re(`(?<who>${ABOUT.cs})${CAN}${DOES}得?更?快${BIT}`), () => ({ how: "more" })],
  // 幾點到幾點、多久一次一起說
  [re(`(?<who>${SOME})(?:的)?(?:時間)?(?:改成|改到|改為|改|換成|都|就)*(?:${SPAN}(?:之間|中間)?(?:，|,)?\\s*每[^，,。；;]{1,8}|每[^，,。；;]{1,8}?(?:，|,)?\\s*${SPAN})${DOES}(?:一次)?`), (m) => { const r = parseRecur(`${m[0]}海巡一次`); return r?.kind === "often" ? { how: "rule", every: r.every, open: r.open, close: r.close } : null; }],
  [re(`(?:每天)?(?<who>${SOME})(?:的)?(?:時間)?(?:改成|改到|改為|改|換成|只要|從|都|就|做|只)*(?<span>${SPAN})(?:之間|中間)?(?:再|才|就|都)?${DOES}`), (m) => ({ how: "hours", ...hoursOf(m.groups.span) })],
  [re(`(?<who>${SOME})(?:可以|要|都|也)*${DOES}到(?<to>${CLOCK})`), (m) => ({ how: "hours", close: hoursOf(`${DAY_OPEN}點到${m.groups.to}`).close })],
  [re(`(?:${NIGHT})(?:也|都|還|就|要|可以|幫我|自己|自動|繼續)*(?<who>${SOME})`), () => ({ how: "hours", open: 0, close: 24 })],
  [re(`(?<who>${SOME})(?:${NIGHT})(?:也|都|還|就|要|可以|幫我|自己|自動|繼續)+${DOES}`), () => ({ how: "hours", open: 0, close: 24 })],
  [re(`(?:${LATE})(?:也|還)(?:都|要|可以|幫我|自己|自動|繼續)*(?<who>${SOME})`), () => ({ how: "hours", close: 24 })],
  [re(`(?<who>${SOME})(?:${LATE})(?:也|還)(?:都|要|可以|幫我|自己|自動|繼續)*${DOES}`), () => ({ how: "hours", close: 24 })],
  // 哪一段時間不要做
  [re(`(?<at>${CLOCK})(?:以後|之後|過後|後)(?:就|都|先)*${DONT}(?<who>${SOME})`), (m) => ({ how: "hours", close: hoursOf(`${DAY_OPEN}點到${m.groups.at}`).close })],
  [re(`(?<who>${SOME})(?<at>${CLOCK})(?:以後|之後|過後|後)(?:就|都|先)*${DONT}${DOES}`), (m) => ({ how: "hours", close: hoursOf(`${DAY_OPEN}點到${m.groups.at}`).close })],
  [re(`(?:${NIGHT})(?:就|都|先|時間)*${DONT}(?<who>${SOME})`), () => ({ how: "hours", open: DAY_OPEN, close: DAY_CLOSE })],
  [re(`(?:${LATE})(?:就|都|先|時間)*${DONT}(?<who>${SOME})`), () => ({ how: "hours", close: 18 })],
  [re(`(?<who>${SOME})(?:${LATE})(?:就|都|先)*${DONT}${DOES}`), () => ({ how: "hours", close: 18 })],
  [re(`(?:早上|上午)(?:就|都|先|時間)*${DONT}(?<who>${SOME})`), () => ({ how: "hours", open: 12 })],
];
/** 「早上九點到晚上六點」→ { open: 9, close: 18 }；跟「每小時…早上九點到晚上六點」用同一套算法 */
function hoursOf(span) {
  const r = parseRecur(`每小時${span}海巡一次`);
  return r?.kind === "often" ? { open: r.open, close: r.close } : null;
}
const keysIn = (who) => { let left = who; return Object.keys(ABOUT).filter((k) => { const cut = left.replace(new RegExp(ABOUT[k]), " "), has = cut !== left; left = cut; return has; }); };

/** 改完之後那一條的樣子（還沒存） */
function turned(r, x) {
  if (x.how === "more" || x.how === "less") return leanMore(r, x.how === "more");
  if (x.how === "rule") { const text = oftenText(x.every, x.open, x.close); return { ...r, on: true, own: true, lean: undefined, halted: undefined, rule: { ...r.rule, every: x.every, open: x.open, close: x.close, text }, cron: text }; }
  if (x.how === "hours") {
    const open = x.open ?? r.rule.open ?? DAY_OPEN, close = x.close ?? r.rule.close ?? DAY_CLOSE, text = oftenText(r.rule.every, open, close);
    return { ...r, rule: { ...r.rule, open, close, text }, cron: text };
  }
  return { ...r, on: x.how === "on", halted: undefined, over: undefined };
}

/**
 * 一句話裡，調「每天自動做」的那幾句拿出來。state＝調度台現在的狀態（desk.get()）。
 * 回傳 { turns: [{ how, all, id, title, was 原本那一條, r 改完那一條, same 本來就是這樣 }], rest: 剩下的話 }
 */
export function takeDaily(text, state = desk.get()) {
  const none = { turns: [], rest: String(text || "") }, rows = (state.recurring || []).filter((r) => r.daily);
  if (!rows.length || /[?？嗎呢]\s*$/.test(none.rest.trim())) return none;      // 「海巡要多做幾次嗎」是在問
  const whole = readOne(none.rest, state, rows);
  if (whole) return { turns: whole, rest: "" };
  const bits = none.rest.split(/([，,。；;！!\n（）()]+)/), turns = [];
  let rest = "";
  for (let i = 0; i < bits.length; i += 2) {
    const got = readOne(bits[i], state, rows);
    if (got) turns.push(...got); else rest += (bits[i] || "") + (bits[i + 1] || "");
  }
  if ((rest.match(/[（(]/g) || []).length !== (rest.match(/[）)]/g) || []).length) rest = rest.replace(/[（(）)]/g, "，");      // 括號裡的那一句拿走了，不要留半個括號
  return turns.length ? { turns, rest: rest.replace(/^[，,。；;！!\s]+|[，,；;\s]+$/g, "").replace(/^(?:然後|接著|再來|還有|另外|順便|並且|而且|同時)+/, "") } : none;
}
function readOne(said, state, rows) {
  const t = String(said || "").trim().replace(/[。.!！～~\s]+$/, "");
  if (t.length < 3 || t.length > 46) return null;
  for (const [is, of] of SAYS) {
    const m = is.exec(t), x = m && of(m);
    if (!x || (x.how === "hours" && x.open == null && x.close == null)) continue;
    if (x.all) return [{ ...x, ...allTurn(x, state) }];
    const keys = keysIn(m.groups.who), mine = rows.filter((r) => keys.includes(r.daily));
    if (!mine.length) return null;
    // 「海巡繼續」：他剛剛叫停的那一件還停著，或那幾天說過不要做，是在講那個，不是這裡的開關
    if (x.how === "on" && mine.some((r) => r.halted || (r.on !== false && state.tasks.some((k) => k.from === r.id && k.state === "paused")))) return null;
    if (x.how === "on" && state.skills.some((k) => k.never && k.on !== false && mine.some((r) => r.modules.some((module) => doesOne({ module, text: r.title }, k.kinds || []))))) return null;
    return mine.map((r) => { const next = turned(r, x); return { ...x, id: r.id, title: r.title, was: r, r: next, same: x.how === "hours" ? next.rule.open === (r.rule.open ?? DAY_OPEN) && next.rule.close === (r.rule.close ?? DAY_CLOSE) : x.how === "rule" ? !!r.own && r.on !== false && next.cron === r.cron : x.how === "on" || x.how === "off" ? (r.on !== false) === (x.how === "on") : paceOf(next).every === paceOf(r).every }; });
  }
  return null;
}
function allTurn(x, state) {
  const on = state.settings?.daily !== false, at = PACES.findIndex((p) => p.id === (state.settings?.pace || "fit"));
  if (x.how === "on" || x.how === "off") return { same: on === (x.how === "on") };
  const to = PACES[Math.min(PACES.length - 1, Math.max(0, at + (x.how === "more" ? 1 : -1)))];
  return { pace: to.id, same: to.id === PACES[at]?.id };
}

/* ------------------------------------------------------------------ 動手 */

/** 照 takeDaily 看懂的改。回傳復原用的（undoDaily） */
export function turnDaily(turns) {
  const s = desk.get(), back = { rows: turns.filter((x) => !x.all && !x.same).map((x) => s.recurring.find((r) => r.id === x.id)).filter(Boolean), settings: { daily: s.settings.daily, pace: s.settings.pace } };
  for (const x of turns) {
    if (x.same) continue;
    if (x.all) { if (x.pace) setPace(x.pace); else setSettings({ daily: x.how === "on" }); continue; }
    if (x.how === "on" || x.how === "off") { toggleRecurring(x.id); continue; }
    putBack(turned(desk.get().recurring.find((r) => r.id === x.id), x));
  }
  replan(clockNow());
  return { turns, back: turns.some((x) => !x.same) ? back : null };
}
export function undoDaily(back) {
  if (!back) return;
  for (const r of back.rows) putBack(r);
  setSettings(back.settings);
  replan(clockNow());
}

/* ------------------------------------------------------------------ 說回來 */

const oclock = (h) => (h >= 24 ? "半夜 12 點" : `${h < 5 ? "凌晨" : h < 12 ? "早上" : h < 13 ? "中午" : h < 18 ? "下午" : "晚上"} ${Math.floor(h) % 12 || 12} 點${h % 1 ? "半" : ""}`);
export const spanOf = ({ open = DAY_OPEN, close = DAY_CLOSE }) => (open === 0 && close === 24 ? "整天都做" : `${oclock(open)}到${oclock(close)}`);
const gapNow = (r) => everyText(paceOf(r).every);
export function dailySay(x, { will = false } = {}) {
  const now = will ? "會" : "";
  if (x.all && x.pace) {
    const p = PACES.find((y) => y.id === x.pace);
    return x.same ? { text: `每天自動做的，已經是「${p.name}」了`, hint: p.text, icon: "check" } : { text: `每天自動做的${will ? "改成" : "改好了："}「${p.name}」`, hint: p.text, icon: "sliders" };
  }
  if (x.all) return x.how === "on" ? { text: x.same ? "沒交代的時候，本來就會自己做" : `沒交代的時候，${now}自己做每天的事`, hint: `${DAILY.map((d) => d.title).join("、")}。你交代的事永遠先做`, icon: x.same ? "check" : "play" }
    : { text: x.same ? "每天自動做，本來就關著" : will ? "關掉每天自動做" : "每天自動做先關掉了", hint: "你交代的、固定排程的照做。說「沒交代的時候也要自己做」就打開", icon: x.same ? "check" : "pause" };
  const name = `「${x.title}」`, d = dailyOf(x.r);
  if (x.how === "off") return { text: x.same ? `${name}本來就沒有自己做` : `${name}${will ? "不要自己做" : "不再自己做了"}`, hint: "你交代的時候還是會做", icon: x.same ? "check" : "pause" };
  if (x.how === "on") return { text: x.same ? `${name}本來就會自己做` : `${name}${now}自己做`, hint: `${gapNow(x.r)}一次${x.same && x.was.next ? `，下一次 ${hm(x.was.next)}` : "，你交代的事先做"}`, icon: x.same ? "check" : "play" };
  if (x.how === "rule") return { text: `${name}${x.same ? "本來就是" : will ? "改成" : "改好了："}${everyText(x.r.rule.every)}一次`, hint: `${spanOf(x.r.rule)}，照你說的`, icon: "clock" };
  if (x.how === "hours") return { text: `${name}${x.same ? "本來就是" : will ? "改成" : "改好了："}${spanOf(x.r.rule)}`, hint: `這段時間${gapNow(x.r)}一次`, icon: "clock" };
  const most = x.how === "more", every = paceOf(x.r).every;
  if (x.same) return { text: `${name}已經是最${most ? "常" : "少"}了，${everyText(every)}一次`, hint: most ? "再快用量撐不住，對方也會覺得煩" : d?.key === "cs" ? "再久客人等不到人" : "再久就看不到新的了", icon: "check" };
  return { text: `${name}${most ? "多做幾次" : "少做幾次"}：${everyText(every)}一次`, hint: `原本${gapNow(x.was)}一次。${most ? "用量快不夠的時候，會自己慢下來" : "用量留給你交代的事"}`, icon: "clock" };
}
/** 用說的步調名字 */
export const paceName = () => paceNow().name;
