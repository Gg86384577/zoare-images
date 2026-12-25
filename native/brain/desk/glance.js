// 小工具看的那一份：放在主畫面、鎖定畫面，不用打開 app 就知道幾件等你、做到哪、每天的事做了沒。
// app 離開畫面、Siri 或小工具在背後做完事的時候存一份（QBI/Voice/Keeper.swift），小工具只負責畫。
// 存好以後會放一陣子才更新，所以不寫「幾分鐘前」「還要多久」：寫了等一下就是錯的。要寫就寫幾點。
import { clockNow, inbox, tree } from "../../../app/js/data/console.js";
import { chiefName } from "../../../app/js/data/crew.js";
import { dailyOf, listDaily } from "../../../app/js/data/daily.js";
import { getModule } from "../../../app/js/data/dispatch.js";
import { office, refresh, todoCount } from "../../../app/js/data/office.js";
import { bookOf } from "../../../app/js/data/palette.js";
import { colorOf } from "../../../app/js/data/prefs.js";
import { hm, sp } from "../../../app/js/core/format.js";
import { sync } from "../../../app/js/live/bots.js";
import { isLive } from "../../../app/js/console/view.js";
import { needKey, sortNeeds } from "../../../app/js/console/inbox.js";
import { movingViews, sayOf } from "../../../app/js/console/overview.js";
import { stripSay } from "../../../app/js/console/officesay.js";
import { stagesIn } from "../../../app/js/console/team.js";
import { chiefFace, faceOf, job } from "./kit.js";

const PAGES = ["cover", "lemon", "sky", "pink", "alt"];
/** 五頁的顏色，小工具只要這幾個 */
function colors() {
  const id = colorOf("console"), v = bookOf(id, "console");
  return { id, choices: [], v: Object.fromEntries(PAGES.flatMap((p) => ["-pg", "", "-ink"].map((x) => [`--${p}${x}`, v[`--${p}${x}`]]))) };
}
/** 一張臉的代號：長得一樣就是同一張，app 只要畫一次、存成一個檔 */
function mark(f) {
  let n = 2166136261;
  for (const c of JSON.stringify([f.look, f.mat, f.fig, f.pic, f.st])) n = Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0;
  return `f${n.toString(36)}`;
}
const today = (t, now) => new Date(t).toDateString() === new Date(now).toDateString();
/** 每天自動做的那四件：現在怎麼樣 */
function chore(x, now) {
  const d = dailyOf(x.r), busy = x.task?.steps.some((s) => s.state === "run");
  return { id: d.key, name: d.short, icon: d.icon, on: x.on, busy: !!x.task, note: !x.on ? "關著" : busy ? "正在做" : x.task ? "排好了" : x.last && today(x.last, now) ? `${hm(x.last)} 做過` : "今天還沒" };
}
/** 走到第幾步（同時做的算同一步） */
function stepOf(v) {
  const all = stagesIn(v.steps), done = (s) => ["done", "skip"].includes(s.state), at = all.findIndex((st) => !st.every(done));
  return all.length < 2 ? "" : at < 0 ? `${all.length} 步都做完了` : `第 ${at + 1} 步，共 ${all.length} 步`;
}

export function glance() {
  const now = clockNow(), faces = {}, face = (f) => { if (!f) return ""; const k = mark(f); faces[k] = f; return k; };
  const needs = sortNeeds(inbox()), moving = movingViews(), sum = tree().summary, say = sayOf(needs.length, sum.running), shop = stripSay(office.get());
  return {
    at: Math.floor(Date.now() / 60e3) * 60e3, time: hm(now), demo: !isLive, name: chiefName(), theme: colors(), say: sp(`${say.n || ""}${say.text}`),
    chief: face(chiefFace("idle")), smile: face(chiefFace("done")),
    wait: { n: needs.length, rows: needs.slice(0, 5).map((it) => { const stuck = it.kind === "stuck"; return { key: needKey(it), title: it.task.title, sub: `「${getModule(it.step.module).name}」${stuck ? "卡住了" : "等你同意"}`, k: stuck ? "stuck" : "need", face: face(faceOf(it.step, stuck ? "stuck" : "wait")) }; }) },
    run: {
      n: sum.running, rows: moving.slice(0, 3).map((v) => {
        const j = job(v);
        return { id: v.id, title: v.title, sub: j.sub, step: stepOf(v), tag: j.tag, segs: j.segs, crew: v.steps.slice(0, 5).map((s) => ({ id: s.id, name: s.name, st: s.state, face: face(faceOf(s, s.state)) })), more: Math.max(0, v.steps.length - 5) };
      }),
    },
    done: sum.doneToday, office: { n: todoCount(office.get().data), text: shop ? shop.head : "" },
    chores: listDaily(now).filter((x) => x.r.daily).map((x) => chore(x, now)), faces,
  };
}

/** iPhone 讓 app 在背後看一下（app 沒開著的時候）：bot 做到哪每次都對；後台的單比較重，兩小時看一次就好。最多等 18 秒，iPhone 給的時間不長 */
const HEAVY = 2 * 3600e3, WAIT = 18e3;
export async function glanceSync() {
  if (!isLive) return true;
  const o = office.get(), jobs = [sync({}), ...(o.key && !o.busy && Date.now() - (o.at || 0) > HEAVY ? [refresh()] : [])];
  return Promise.race([Promise.allSettled(jobs).then(() => true), new Promise((ok) => setTimeout(() => ok(false), WAIT))]);
}
