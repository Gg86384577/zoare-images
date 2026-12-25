// 每月 AI 用量：哪個 AI 做了多少、比上個月多還是少、誰快用完了、可以把什麼換給誰。
// 數字是 data/usage.js 算的，要寫的字、長條多長是 console/usesay.js 那一份（跟網頁同一份）。
import { num } from "../../../app/js/core/format.js";
import { isLive } from "../../../app/js/console/view.js";
import {
  AGO, BACK, HINTS, LOOK, STATE_ICON, TOP_BOTS, USE, allSay, bigParts, changeSay, demoBtn, expectSay, feeSay, feeTotal, ghostOf, hasTrend, keepLook, lookForm, lookNow, lookSay, lookTitle,
  modsSay, monthHead, monthSay, moveSay, movedSay, noteRows, oldName, resetDays, sparkSay, stateWord, swapped, teamNone, teamSay, teamTitle, ticksOf,
} from "../../../app/js/console/usesay.js";
import { colorsOf } from "../../../app/js/console/usage.js";
import { clockNow } from "../../../app/js/data/console.js";
import { chiefName, listAis } from "../../../app/js/data/crew.js";
import { hideMove, hoursText, lastMove, listMonths, monthReport, showDemo, skipTip, undoMove } from "../../../app/js/data/usage.js";
import { toast } from "../shim/sheet.js";
import { aiMark, botFace } from "./kit.js";

/** 一格數字：98 小時。big＝「多 16%」那一種，數字和字分開 */
const kpi = (n, unit, text) => ({ n, unit, text, big: [] }), change = (big, text) => ({ n: big ? "" : "—", unit: "", text, big: big ? bigParts(big).map(([t, n]) => ({ t, n })) : [] });
const spent = (min, text) => { const [n, unit] = hoursText(min).split(" "); return kpi(n, unit, text); };
const KIND = { full: "stuck", near: "need", fast: "need", ok: "", stale: "wait" };
/** 官方用量的狀態：顏色＋圖示＋字 */
const badge = (o, word = stateWord(o)) => ({ k: KIND[o.state], icon: STATE_ICON[o.state], t: word });
const fillOf = (a, colors) => ({ color: colors[a.id], shape: a.shape });
const pct = (n, all) => Math.round(n / Math.max(1, all) * 1000) / 10;

const tipBox = (t, lead) => (t.kind === "move" ? {
  id: t.id, title: t.title, demo: t.demo ? "示範" : "", hint: null,
  move: { from: { face: botFace(t.fromBot), name: t.fromBot.name, ai: aiMark(t.from) }, to: { face: botFace(t.toBot), name: t.toBot.name, ai: aiMark(t.to) }, ...moveSay(t), gainSay: USE.gain, room: t.room, lead: t === lead, skip: USE.skip, swap: USE.swap },
} : { id: t.id, title: t.title, demo: t.demo && t.kind !== "ask" ? "示範" : "", hint: { icon: HINTS[t.kind][0], text: t.text, act: HINTS[t.kind][1], go: t.kind, ai: t.ai?.id || "" }, move: null });

function aiCard(a, r, colors, now) {
  const o = a.look, x = lookSay(a, r, now), fee = feeSay(a, r), team = teamSay(a), most = Math.max(1, ...a.trend);
  return {
    id: a.id, ai: aiMark(a), state: o ? badge(o) : null, used: o ? o.used : null, usedSay: USE.used, left: x.left === null ? "" : x.left ? `${x.left} 天後` : "今天", mark: x.mark, round: USE.round, say: x.say, src: x.src, demo: o?.demo ? "示範" : "",
    old: oldName(a), edit: x.edit, fill: !o && x.edit ? USE.fill : "", nums: [kpi(num(a.jobs), "件", USE.did), spent(a.minutes, USE.work), change(a.change.big, changeSay(a.change))],
    fee, spark: a.trend.some(Boolean) ? a.trend.map((n, i) => ({ h: pct(n, most), on: r.trend[i].key === r.key })) : [], sparkSay: sparkSay(a), team: { n: team.n, text: team.text.trim(), faces: a.bots.slice(0, 3).map((b) => botFace(b)) },
  };
}
function trendBox(r, colors) {
  const top = ticksOf(Math.max(...r.trend.map((t) => t.jobs), r.total.expect)), high = top.at(-1), names = new Map(r.legend.map((a) => [a.id, a]));
  return {
    title: USE.half, chart: USE.chart, table: USE.table, pick: r.key, ticks: top.map((n) => ({ n: num(n), y: pct(n, high) })),
    cols: r.trend.map((t) => ({
      id: t.key, name: t.name, h: pct(t.jobs, high), ghost: pct(ghostOf(r, t), high), on: !!t.jobs, say: monthSay(r, t), parts: t.parts.filter((p) => p.jobs).map((p) => ({ ...fillOf(names.get(p.ai), colors), n: p.jobs })),
      n: num(t.jobs), go: t.key === r.key ? "" : `看 ${t.name}`, keys: t.parts.length < 2 ? [] : t.parts.map((p) => { const a = names.get(p.ai); return { ...fillOf(a, colors), name: `${a.name}${a.gone ? "（已經拿掉）" : ""}`, n: num(p.jobs) }; }), hope: ghostOf(r, t) ? expectSay(r) : "",
    })),
    heads: r.legend.map(aiMark), sum: USE.sum, rows: r.trend.map((t) => ({ id: t.key, name: t.name, list: t.parts.map((p) => num(p.jobs)), sum: num(t.jobs) })),
  };
}

export function usagePage({ month = "" } = {}) {
  const now = clockNow(), months = listMonths(now), r = monthReport(months.includes(month) ? month : "", { now }), colors = colorsOf(r), c = r.total.change, btn = demoBtn(), moved = r.isNow ? lastMove(now) : null, lead = r.tips.find((t) => t.kind === "move"), most = r.bots[0]?.minutes || 1;
  return {
    title: USE.title, key: r.key, head: { ...monthHead(r, months), prev: USE.before, next: USE.after, how: USE.how }, say: r.headline.parts.map(([t, b]) => ({ t, b })),
    seen: !r.isNow && r.key === months.at(-2) ? r.key : "",                 // 在這裡看過上個月，就不用再跳月報
    empty: r.empty ? { title: r.sub, go: r.isNow ? USE.go : "", ais: listAis().slice(0, 4).map(aiMark) } : null,
    share: r.empty || r.ais.length < 2 ? null : {
      title: USE.share, rows: [...r.ais].sort((a, b) => b.jobs - a.jobs).map((a) => ({ id: a.id, name: a.name, ...fillOf(a, colors), jobs: `${num(a.jobs)} 件`, n: a.jobs, pct: a.share, few: !!a.jobs && !a.share })),
      bar: r.ais.filter((a) => a.jobs).map((a) => ({ name: a.name, ...fillOf(a, colors), n: a.jobs })),
      nums: [kpi(num(r.total.jobs), "件", USE.did), spent(r.total.minutes, USE.span), ...(c.big ? [change(c.big, c.small)] : [])], line: !c.big && c.text ? c.text : "",
    },
    tips: { title: `${chiefName()}的建議`, moved: moved ? { ...movedSay(moved), tag: USE.moved, undo: USE.undo, ok: USE.known } : null, list: r.tips.map((t) => tipBox(t, lead)) },
    ais: { title: USE.each, fee: feeTotal(r), list: r.ais.map((a) => aiCard(a, r, colors, now)) },
    bots: { title: USE.bots, sub: USE.botsSub, few: TOP_BOTS, more: allSay(r), less: USE.less, rows: r.bots.map((b, i) => ({ id: b.id, no: i + 1, face: botFace(b), name: b.name, old: oldName(b), ais: r.ais.length > 1 ? b.ais.map((id) => aiMark(r.ais.find((a) => a.id === id))).filter(Boolean) : [], pct: Math.round(b.minutes / most * 100), time: hoursText(b.minutes), jobs: `${num(b.jobs)} 件`, mods: "" })) },
    trend: hasTrend(r) ? trendBox(r, colors) : null,
    note: { title: USE.how, rows: noteRows(r, isLive).map(([icon, title, text]) => ({ icon, title, text })), btn: btn ? { text: btn.text, on: btn.on } : null },
  };
}

/** 面板：這個 AI 的 bot，照做事的時間排 */
export function useTeam({ ai, month = "" }) {
  const now = clockNow(), r = monthReport(listMonths(now).includes(month) ? month : "", { now }), a = r.ais.find((x) => x.id === ai);
  if (!a) return null;
  const most = Math.max(1, ...a.bots.map((b) => b.minutes));
  return {
    title: teamTitle(a), none: teamNone(a), go: a.gone ? "" : "去 bot 改分工",
    rows: a.bots.map((b, i) => ({ id: b.id, no: i + 1, face: botFace(b), name: b.name, old: oldName(b), ais: [], pct: Math.round(b.minutes / most * 100), time: b.jobs ? hoursText(b.minutes) : "0 件", jobs: b.jobs ? `${num(b.jobs)} 件` : "還沒做事", mods: modsSay(b) })),
  };
}
/** 面板：填官方用量和月費。先幫他填好的在 form，按存好的時候整份送回來 */
export function useLook({ ai }) {
  const now = clockNow(), x = lookForm(ai, now);
  if (!x) return null;
  return {
    id: ai, title: lookTitle(x.a), steps: x.w.steps, look: x.where, fast: x.fast, form: { ...x.form, days: x.form.days ?? -1, day: x.form.day ?? 0 },
    pct: LOOK.pct, sides: LOOK.left, eg: LOOK.eg, reset: LOOK.reset, cycles: LOOK.cycle.map(([id, name]) => ({ id, name })), days: resetDays(now), pickDay: LOOK.pickDay, resetHint: LOOK.resetHint, ago: LOOK.ago, agos: AGO, fee: LOOK.fee, feeEg: LOOK.feeEg, feeHint: LOOK.feeHint, save: LOOK.save,
  };
}
const formOf = (f) => ({ pct: String(f?.pct ?? ""), left: !!f?.left, ago: Number(f?.ago) || 0, cycle: f?.cycle === "month" ? "month" : "week", days: f?.days >= 0 ? Number(f.days) : null, day: f?.day > 0 ? Number(f.day) : null, fee: String(f?.fee ?? "") });
/** 邊填邊算 */
export function useNow({ form }) {
  const { x, look, mark, say } = lookNow(formOf(form), clockNow());
  return { used: look ? look.used : null, state: x ? badge(x) : null, mark, round: USE.round, say, usedSay: USE.used };
}

const tipOf = (id) => monthReport().tips.find((t) => t.id === id);
const back = () => (undoMove() ? toast(BACK.ok, { icon: "undo" }) : toast(BACK.late, { icon: "info" }));
export const usageActs = {
  tipDo({ id }) {
    const t = tipOf(id);
    if (!t) return;
    t.apply();                                                           // 換不過去（那個 bot 剛被拿掉）會丟出一句為什麼
    toast(swapped(t), { icon: "swap", action: USE.undo, onAction: back });
  },
  tipSkip({ id }) { const t = tipOf(id); if (t) skipTip(t); },
  moveBack: back,
  moveOk: () => hideMove(),
  demoShow({ on }) { const b = demoBtn(); if (b && b.on !== on) { showDemo(on); toast(b.done, { icon: "eye" }); } },
  /** 存好了就沒有 why；填錯的：at＝哪一格（pct｜reset｜fee） */
  useSave({ ai, form }) {
    try { toast(keepLook(ai, formOf(form))); return { at: "", why: "" }; } catch (e) { if (!e.at) throw e; return { at: e.at, why: e.message }; }
  },
};
