// 用量那一頁要寫的字、長條要多長：網頁（console/usage.js）和 iPhone（native/brain/desk/usage.js）用同一份。
// 數字是 data/usage.js 算的，這裡只決定怎麼講；不碰畫面。

import { nt, num } from "../core/format.js";
import { clockNow } from "../data/console.js";
import { linkedAis } from "../data/work.js";
import { STATE_NAME, dayText, listMonths, monthReport, nextReset, outlook, perJobText, readLook, saveFee, saveLook, sp, usage, whereToLook } from "../data/usage.js";

export const USE = {
  title: "每月 AI 用量", before: "上一個月", after: "下一個月", how: "這些數字怎麼來的", go: "交代一件事",
  share: "誰做了多少", did: "做完的事", span: "bot 做事的時間", work: "做事的時間", used: "用掉", round: "這一輪過到這裡", later: "還不能比",
  gain: ["大約可以多撐", "天"], skip: "先不要", swap: "換過去", moved: "換好了", undo: "復原", known: "知道了",
  each: "每個 AI", fill: "填官方用量", feeGo: "填月費，算一件多少錢",
  bots: "最忙的 bot", botsSub: "照做事的時間排", less: "收起來",
  half: "這半年", chart: "看圖", table: "看數字", sum: "一共",
};
const DAY = 86400e3, dayOf = (ms) => Math.floor((ms + 8 * 3600e3) / DAY);      // 台灣的日子

/** 最上面那一列：幾月、看到哪一天、前後還有沒有 */
export function monthHead(r, months = listMonths()) {
  const i = months.indexOf(r.key), [n, unit] = r.name.split(" ");
  return { n, unit, sub: r.isNow ? `到 ${r.today}` : "整個月", before: months[i - 1] || "", after: months[i + 1] || "", demo: r.demo || r.trend.some((t) => t.demo) };
}
/** 已經拿掉的、那個月叫別的名字的 */
export const oldName = (x) => (x.gone ? "已經拿掉" : x.was ? `那時候叫「${x.was}」` : "");
/** 「多 16%」「1.4 倍」：數字和字分開，數字用雜誌數字、字用明體 */
export const bigParts = (text) => text.split(/([\d.,]+%?)/).filter((x) => x.trim()).map((x) => [/\d/.test(x) ? x : x.trim(), /\d/.test(x)]);

/**
 * 一句話照逗號分段：換行只換在逗號後面，不會把一個詞切成兩半；一段真的太長，才換在強調的字前後。parts＝[[字, 要不要強調]]，整句也可以直接給字
 * → 一段一段，每段是一塊一塊：字、{ b: 強調的字 }、null＝這裡可以換行。
 * 旁邊有空白的地方本來就可以換行，不能再放 null：Chrome 把標題排成「每行差不多長」的時候，碰到「可以換行＋空白＋粗體」整頁會當掉（2026-12 的 159 版）。
 */
export function cutSay(parts) {
  const out = [[]];
  let last = "";
  for (const [text, strong] of typeof parts === "string" ? [[parts]] : parts) for (const t of text.match(/[^，]*，|[^，]+$/g) || []) {
    const line = out[out.length - 1];
    if (line.length && !last.endsWith(" ") && !t.startsWith(" ")) line.push(null);
    line.push(...(strong ? [t.startsWith(" ") ? " " : "", { b: t.trim() }, t.endsWith(" ") ? " " : ""].filter(Boolean) : [t]));
    last = t;
    if (t.endsWith("，")) out.push([]);
  }
  return out.filter((x) => x.length);
}

/* ------------------------------------------------------------------ 官方用量 */

/** 狀態：顏色之外，一定有圖示和字 */
export const STATE_ICON = { full: "alert", near: "alert", fast: "bolt", ok: "check", stale: "clock" };
const PAST_NAME = { full: "用完過", near: "差點用完", ok: "夠用" };
export const stateWord = (o) => (o.past ? PAST_NAME : STATE_NAME)[o.state];
/** 這一輪過了幾成（0～100） */
export function passed(o, now) {
  const end = new Date(o.reset), from = o.cycle === "week" ? o.reset - 7 * DAY : Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, end.getUTCDate(), end.getUTCHours());
  return Math.min(100, Math.max(0, (now - from) / (o.reset - from) * 100));
}
/** 一個 AI 那一張上面要寫的：可不可以填、那句話、數字是哪來的、這一輪過到哪、還有幾天重置 */
export function lookSay(a, r, now) {
  const o = a.look, edit = r.isNow && !a.gone, fresh = o && !o.past && o.state !== "stale";
  return {
    edit, say: o ? o.text : a.gone ? "已經拿掉，這是之前做的" : edit ? "填一下官方用量，就知道什麼時候會用完" : "那個月沒有填官方用量",
    src: !o ? "" : !edit ? "官方用量" : o.demo ? "點一下，換成你看到的數字" : `官方用量・${dayText(o.at)}看的`,
    mark: fresh ? passed(o, now) : null, left: fresh ? Math.max(0, dayOf(o.reset) - dayOf(now)) : null,
  };
}
/** 月費和平均一件多少。ask＝還沒填，可以點去填 */
export function feeSay(a, r) {
  if (a.fee === null) return r.isNow && !a.gone ? { ask: true, text: USE.feeGo, per: "" } : { ask: false, text: "沒有填月費", per: "" };
  return a.fee === 0 ? { ask: false, text: "免費的", per: "" } : { ask: false, text: `${a.feeDemo ? "示範" : ""}月費 ${nt(a.fee)}`, per: a.perJob ? `平均一件約 ${perJobText(a.perJob)}` : "" };
}
/** 「每個 AI」旁邊：月費一共多少；都沒填就沒有 */
export function feeTotal(r) {
  const paid = r.ais.filter((a) => a.fee), demo = paid.filter((a) => a.feeDemo).length, blank = r.ais.filter((a) => a.fee === null).length;
  return paid.length ? { text: `${demo === paid.length ? "示範月費" : "月費"}一共${demo && demo < paid.length ? "（含示範）" : blank ? `（${blank} 個沒填）` : ""}`, fee: r.total.fee } : null;
}
/** 跟上個月比的那一格下面的小字 */
export const changeSay = (c) => c.small || (c.dir === "up" ? c.text : USE.later);
/** 半年的小長條，唸給看不到的人聽 */
export const sparkSay = (a) => `這半年每個月做了 ${a.trend.map(num).join("、")} 件`;
/** 最下面那一列：幾個 bot */
export const teamSay = (a) => (a.bots.length ? { n: a.team, text: ` 個 bot${a.jobs ? "，看誰做最多" : ""}` } : { n: null, text: "還沒有 bot 用它" });

/* ------------------------------------------------------------------ 建議 */

/** 換一個功能過去：大約多撐幾天、換之前和換之後各撐幾天、怎麼算的 */
export function moveSay(t) {
  const days = (d) => (d >= t.len ? "撐得到" : `${d.toFixed(1).replace(".0", "")} 天`), one = (d) => Math.round(d * 10);
  return {
    gain: String((one(t.after) - one(t.before)) / 10), span: `${t.len === 7 ? "一週" : "一個月"}的量大約撐幾天`,
    rows: [["is-now", "現在", t.before], ["is-new", "換過去", t.after]].map(([id, name, d]) => ({ id, name, pct: Math.min(100, d / t.len * 100), text: days(d) })),
    how: `${{ look: "現在是照示範數字算的，填上你自己的官方用量才準。", jobs: "件數和時間有一部分是示範的，先當參考。" }[t.demo] || ""}${t.assume}`,
  };
}
export const swapped = (t) => sp(`「${t.name}」換給${t.to.name}了`);
export const movedSay = (m) => ({ title: sp(`「${m.name}」換給${m.toName}的「${m.toBot.name}」做了`), text: sp(`${m.fromName}大約少用 ${m.cut}%。過幾天再填一次官方數字，就知道實際省多少。`) });
export const BACK = { ok: "換回來了", late: "分工後來又改過，沒辦法直接復原" };
/** 其他的建議：圖示、最多一個動作 */
export const HINTS = { ask: ["edit", "填數字"], ease: ["calendar", "看排程"], outside: ["info", ""], idle: ["coin", ""] };

/* ------------------------------------------------------------------ 最忙的 bot、這半年 */

export const TOP_BOTS = 5;
export const allSay = (r) => `看全部 ${r.bots.length} 個`;
/** 整數的刻度，三、四條就好 */
export function ticksOf(max) {
  const rough = Math.max(max, 3) / 3, p = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= rough && Number.isInteger(x));
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
/** 半年的圖要不要畫：兩個月以上有做事才看得出變化 */
export const hasTrend = (r) => r.trend.filter((t) => t.jobs).length > 1;
/** 現在點著的那個月。沒點、點的那個月沒有資料，就是正在看的這個月 */
export const pickedIn = (r, key) => (r.trend.some((t) => t.key === key && t.jobs) ? key : r.key);
export const monthSay = (r, t) => { const names = new Map(r.legend.map((a) => [a.id, a.name])); return `${t.name} ${num(t.jobs)} 件${t.jobs ? `：${t.parts.filter((p) => p.jobs).map((p) => `${names.get(p.ai)} ${num(p.jobs)}`).join("，")}` : ""}`; };
export const expectSay = (r) => `虛線是照現在的速度，到月底大約 ${num(r.total.expect)} 件。`;
/** 圖裡面還沒做到、照現在的速度會到的那一段 */
export const ghostOf = (r, t) => (t.now && r.total.expect > t.jobs ? r.total.expect - t.jobs : 0);

/* ------------------------------------------------------------------ 這些數字怎麼來的 */

export function noteRows(r, live) {
  return [
    ["check", "這裡數得到的", "這裡每一站做完就記一件，記在那時候負責的 bot 和它的 AI 名下。之後換人做，以前的不會變。退回重做的會再記一次，因為它真的又做了一次。"],
    ["x", "這裡數不到的", "你自己打開 Claude、ChatGPT、Grok 用掉的。所以這裡的件數，不等於官方算的用量。"],
    ["edit", "官方用量要你自己填", "Claude、ChatGPT、Grok Bot 的個人方案，官方說明裡都找不到讓別的 app 讀用量的辦法（2026 年 12 月查的）。去它的用量頁看一眼，填進來就好。"],
    ["clock", "什麼時候會用完是估的", "用你填的數字，照這一輪到現在的速度往後推。"],
    live ? ["info", "為什麼現在是 0", `${linkedAis().length ? "還沒有做完的事" : "還沒有 AI 接上"}。每做完一站就記一件；你填的官方用量和月費會留著。`]
      : ["info", "哪些是示範", `標「示範」的數字是編出來給你看樣子的。調度台現在跑的事情也還是示範，接上你真的 bot 之後，數到的才是真的。${r.counted ? `${r.isNow ? "這個月" : r.name}有 ${num(r.counted)} 件是在這裡一站一站數到的。` : ""}`],
  ];
}
/** 示範數字收起來、放回去的按鈕；沒有示範數字（正式的）就沒有 */
export const demoBtn = () => { const { at, on } = usage.get().demo; return at ? { on, text: on ? "把示範數字收起來" : "放回示範數字", done: on ? "示範數字收起來了，只留數到的和你填的" : "示範數字放回來了" } : null; };

/* ------------------------------------------------------------------ 面板：這個 AI 的 bot、填官方數字 */

export const teamTitle = (a) => `${a.name}：誰做最多`;
export const teamNone = (a) => sp(`還沒有 bot 用${a.name}。到 bot 那一頁，可以把 bot 換到它底下。`);
export const modsSay = (b) => (b.mods.join("、") === b.name ? "" : b.mods.length ? b.mods.join("、") : "還沒分工作");

export const AGO = ["今天", "昨天", "前天"];
export const LOOK = {
  pct: "頁面上寫幾 %", left: ["已經用掉", "還剩下"], eg: "例如 40", reset: "下一次重置", cycle: [["week", "每週一次"], ["month", "每月一次"]], pickDay: "選幾號", ago: "哪一天看的",
  fee: "月費（可以不填）", feeEg: "例如 650", save: "存好",
  resetHint: "用量頁上會寫下一次重置是哪一天。", feeHint: "填了就會算平均每件多少錢。從這個月開始算，不會動到以前的月份。",
};
export const lookTitle = (a) => sp(`${a.name}的官方用量`);
/** 填官方用量的那一張：是誰、去哪裡看、先幫他填好什麼。過期的數字不幫他填好，要重看一次才對。這個 AI 不在了＝null */
export function lookForm(aiId, now = clockNow()) {
  const a = monthReport().ais.find((x) => x.id === aiId);
  if (!a || a.gone) return null;
  const w = whereToLook(a), o = a.look && !a.look.demo ? a.look : null, live = o && o.state !== "stale" ? o : null;
  const form = { pct: live ? String(w.left ? live.left : live.used) : "", left: w.left, ago: 0, cycle: o?.cycle || w.cycle, days: null, day: null, fee: a.feeDemo || a.fee === null ? "" : String(a.fee) };
  if (live) { if (live.cycle === "week") form.days = Math.round((live.reset - now) / DAY); else form.day = new Date(live.reset + 8 * 3600e3).getUTCDate(); }
  return { a, w, form, where: `${w.look}${w.known ? "選單的名字可能會跟著改版換。" : ""}`, fast: Math.abs(now - Date.now()) > 12 * 3600e3 ? `示範時間走得比較快，現在是 ${dayText(now, 0)}。照「還有幾天重置」選就對了。` : "" };
}
const resetOf = (form, now) => (form.cycle === "week" ? (form.days === null ? undefined : nextReset({ in: form.days }, now)) : form.day ? nextReset({ day: form.day }, now) : undefined);
/** 接下來七天，點哪一天重置 */
export const resetDays = (now) => Array.from({ length: 7 }, (_, d) => { const at = nextReset({ in: d }, now), day = new Date(at + 8 * 3600e3); return { d, name: d < 3 ? dayText(at, now) : `週${"日一二三四五六"[day.getUTCDay()]}`, day: day.getUTCDate() }; });
/** 邊填邊算：用掉幾 %、狀態、那句話。x＝填完整了才有 */
export function lookNow(form, now) {
  let x = null;
  try { x = outlook(readLook({ ...form, reset: resetOf(form, now) }, now), now); } catch { /* 還沒填完，先不算 */ }
  const n = x ? x.used : Number(form.pct) >= 0 && Number(form.pct) <= 100 && form.pct !== "" ? Math.round(form.left ? 100 - form.pct : form.pct) : null;
  const look = n === null || Number.isNaN(n) ? null : { used: n, state: x?.state || (n >= 100 ? "full" : n >= 80 ? "near" : "ok") };
  return { x, look, mark: x && x.state !== "stale" ? passed(x, now) : null, say: x ? x.text : look ? "再選哪一天重置，就算得出什麼時候會用完" : "填進來，馬上幫你算什麼時候會用完" };
}
/** 存起來。只想改月費也可以（% 空著、月費有改）。填錯的丟出來，at＝哪一格（pct｜reset｜fee） */
export function keepLook(aiId, form, now = clockNow()) {
  const a = monthReport().ais.find((x) => x.id === aiId), fee = String(form.fee).trim(), at = (name, fn) => { try { return fn(); } catch (e) { e.at = name(e); throw e; } };
  const only = String(form.pct).trim() === "" && fee !== (a.feeDemo || a.fee === null ? "" : String(a.fee)), full = { ...form, reset: resetOf(form, now) };
  if (!only) at((e) => (/重置/.test(e.message) ? "reset" : "pct"), () => readLook(full, now));
  if (!(a.feeDemo && fee === "")) at(() => "fee", () => saveFee(aiId, fee, now));
  if (!only) saveLook(aiId, full, now);
  return sp(`${a.name}的${only ? "月費" : "官方用量"}存好了`);
}
