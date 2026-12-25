// 總覽：一打開就知道哪些事等你、哪些在跑、哪裡卡住。
import { clockNow, desk, inbox, isAuto, setPlaying, tree } from "../../../app/js/data/console.js";
import { isOn } from "../../../app/js/data/dispatch.js";
import { listProjects, usersOf } from "../../../app/js/data/memory.js";
import { office } from "../../../app/js/data/office.js";
import { markDigestSeen, monthlyDigest } from "../../../app/js/data/usage.js";
import { hm } from "../../../app/js/core/format.js";
import { clockText, flipSkill, isLive } from "../../../app/js/console/view.js";
import { dayWord, feedOf, inboxOf, needShop } from "../../../app/js/console/inbox.js";
import { linkNote } from "../../../app/js/data/work.js";
import { EVERY, everyLine } from "../../../app/js/console/everyday.js";
import { stripSay } from "../../../app/js/console/office-ui.js";
import { holdText, lastText } from "../../../app/js/console/memo.js";
import { colorsOf, digestName, stripOf } from "../../../app/js/console/usage.js";
import { EMPTY, TILES, crewOf, doneToday, freshSkills, greet, isBare, liveLine, memorySay, movingViews, nextSub, nextTitleOf, sayOf, skillSay, upcoming } from "../../../app/js/console/overview.js";
import { botFace, chiefFace, faceOf, job, need } from "./kit.js";

const words = ([title, text]) => ({ title, text });
/** 一格一個專案，像資料夾 */
export const folder = (p, now = clockNow()) => ({ id: p.id, icon: p.icon, name: p.name, hold: holdText(p), last: lastText(p, now), faces: usersOf(p.id).slice(0, 3).map((b) => botFace(b)) });
/** 用量的那條彩色線：每個 AI 佔多少（花紋跟著那一家的形狀，不只靠顏色分） */
export function miniBar(r) {
  const c = colorsOf(r);
  return r.ais.filter((a) => a.jobs).map((a) => ({ name: a.name, color: c[a.id], shape: a.shape, n: a.jobs }));
}
export function usageBox() {
  const { r, sub, alert, n, unit } = stripOf();
  return { sub, alert, text: r.headline.text, n, unit, bar: miniBar(r) };
}
function digestBox() {
  const d = monthlyDigest();
  return d ? { month: d.month, name: digestName(d), title: d.headline.text, lines: d.lines, bar: miniBar(d.report) } : null;
}

export function overview() {
  needShop(globalThis.ZO_CHANGED);
  const now = clockNow(), s = desk.get(), sum = tree().summary, needs = inboxOf().all, say = sayOf(needs.length, sum.running), crew = crewOf(), next = upcoming(now), moving = movingViews();
  return {
    greet: `${greet(now)}，老闆`, clock: isLive ? "" : clockText(now), playing: !!s.playing, live: liveLine(sum, s.playing), n: say.n, say: say.text, chief: chiefFace(sum.running > 0 ? "work" : "idle"),
    tiles: TILES.map((t) => ({ id: t.key, k: t.cls.replace("is-", ""), label: `件${t.label}`, n: sum[t.key] })), inbox: needs.length, note: linkNote(), auto: isAuto(),
    needs: needs.map((x) => need(x)), office: stripSay(office.get()), bare: isBare() ? words(EMPTY.first()) : null,
    crew: { title: crew.title, rest: crew.rest, more: crew.more, faces: crew.bots.map((b) => ({ face: botFace(b, b.zone), name: b.name })) },
    moving: { n: sum.running, rows: moving.map(job), empty: words(EMPTY.running()) },
    next: { title: nextTitleOf(next, now), empty: words(EMPTY.next()), rows: next.map((r) => ({ id: r.id, at: hm(r.at), day: dayWord(r.at, now), title: r.title, sub: nextSub(r), face: r.mods[0] ? faceOf(r.mods[0], "idle") : null, task: r.taskId || "" })) },
    every: { title: EVERY.title, ...everyLine(now) }, digest: digestBox(), usage: usageBox(), memory: memorySay(), folders: listProjects().slice(0, 2).map((p) => folder(p, now)),
    skills: { rows: freshSkills().map((k) => ({ id: k.id, name: k.name, sub: skillSay(k, now), on: isOn(k) })), empty: words(EMPTY.skills()) },
    feed: { n: s.feed.length, rows: s.feed.slice(0, 20).map((f) => ({ id: f.id, ...feedOf(f) })), empty: EMPTY.feed() }, done: sum.doneToday,
  };
}
/** 今天做完的 */
export const doneList = () => { const rows = doneToday(); return { title: `今天完成 ${rows.length} 件`, rows, empty: words(EMPTY.done()) }; };

export const overviewActs = {
  play: ({ on }) => setPlaying(on),
  flipSkill: ({ id, on }) => { const k = desk.get().skills.find((x) => x.id === id); if (k) flipSkill(k, on); return !!k && isOn(desk.get().skills.find((x) => x.id === id)); },
  digestSeen: ({ month }) => markDigestSeen(month),
};
