// QBI bot — 每天自動做：排程頁最上面那一區、點一件打開的面板、總覽和設定的那一行
// 沒交代的時候，回客人、海巡、看訂單、看新品自己做；多久一次看用量，也可以自己選。規則在 data/daily.js。
// 畫面上的字和算出來的東西，網頁和手機 app（native/brain/desk/schedule.js）用同一份：下面 export 的都是。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { sp } from "../core/format.js";
import { nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { desk, clockNow, getTask, cancel, toggleRecurring, putBack, isReal } from "../data/console.js";
import { onceHere, rowWaits } from "../data/work.js";
import { DAY_OPEN, DAY_CLOSE, everyText, getModule } from "../data/dispatch.js";
import { PACES, dailyNow, dailyOf, dailyOn, gapText, listDaily, paceNow, ranAll, setDaily, setEvery, setHours, setPace, usageWhy } from "../data/daily.js";
import { spanOf } from "../data/dailysay.js";
import { AiMark, BotFace } from "./botface.js";
import { Seg, keyed, dayTime } from "./modules.js";

export const EVERY = {
  title: "每天自動做", sub: "沒交代的時候自己做，你交代的事永遠先做", label: "沒交代的時候，自己做每天的事",
  off: "先關著。只做你交代的和下面的固定排程，沒交代就不動。",
  pace: "要做多勤", often: "多久做一次", hours: "幾點到幾點做", auto: "看用量", now: "現在做一次", see: "看這一輪做到哪",
  fill: "去填", say: "也可以用說的：「海巡多做幾次」「回客人做到晚上十二點」。",
};

/* ------------------------------------------------------------------ 算出來的（純資料） */

const dayAt = (t, now) => dayTime(t, now).replace(/^今天 /, "");
const nameOf = (x) => dailyOf(x.r)?.short || x.title;
/** 真的有 AI 在做：時間到了還要等它來領，所以寫「幾點以後」 */
const nextAt = (t, now, at = dayAt) => `${at(t, now)}${isReal() ? " 以後" : ""}`;
/** 你叫它現在做的，還沒有 AI 來領：「Muse 一來領就做」 */
const onceSoon = (t) => { const s = t.steps.find((y) => y.state !== "done"); return s ? onceHere(s, "做") : ""; };
/** 一件一列：gap 多久一次、line 今天做了幾次（正在做的那一次還沒算進去，所以是第 n＋1 次）、why 只有這一件才有的原因（看用量的寫在上面，寫一次就好）、st 那個 bot 現在的樣子 */
export function everyRows(now = clockNow()) {
  return listDaily(now).filter((x) => dailyOn() || !x.r.daily).map((x) => {
    const run = x.state === "run", need = x.state === "need", stop = x.state === "stop", first = isReal() && x.on && !x.task ? rowWaits(x.r, x.ai) : "";
    return {
      id: x.id, title: x.title, bot: x.bot, on: x.on, taskId: x.task?.id || "", n: x.n, st: !x.on ? "idle" : run ? "work" : need ? "wait" : "idle",
      gap: !x.on ? "關著" : stop ? "先停一下" : gapText(x.pace),
      line: sp(!x.on ? "你交代的時候才做" : x.task?.now && !need ? (run ? "正在做，你剛剛叫的" : isReal() && onceSoon(x.task) || "排好了，等一下就做") : run ? `正在做第 ${x.n + 1} 次` : need ? "等你看一下" : first ? `等 ${first} 接上` : x.n ? `今天 ${x.n} 次` : `下一次 ${nextAt(x.next, now)}`),
      why: x.on && ["own", "lean", "swap", "stop"].includes(x.pace.by) ? x.pace.why : "",
    };
  });
}
/** 步調下面那幾行：現在這個步調是什麼意思、用量讓哪幾件多做少做。need＝有 AI 還沒填用量，請他去填 */
export function everyPace(now = clockNow()) {
  const p = paceNow(), why = usageWhy(now);
  return { at: PACES.indexOf(p), names: PACES.map((x) => x.name), text: p.text, why: why.rows, need: why.need.length ? sp(`${why.need.map((a) => a.name).join("、")} 還沒填用量，先照平常的次數`) : "" };
}
/** 總覽、設定的那一行：{ on, n 今天自己做了幾次, text 哪幾件各幾次 } */
export function everyLine(now = clockNow()) {
  const rows = listDaily(now).filter((x) => x.on), did = rows.filter((x) => x.n);
  return { on: rows.length > 0, n: ranAll(now), text: rows.length ? sp(did.length ? did.map((x) => `${nameOf(x)} ${x.n}`).join("、") : `${rows.map(nameOf).join("、")}，${isReal() && rows.every((x) => rowWaits(x.r, x.ai)) ? "接上 AI 就開始" : "等一下就開始"}`) : "關著，沒交代就不動" };
}
export const everyNote = () => (dailyOn() ? sp(`${paceNow().name}：${listDaily().filter((x) => x.on && x.r.daily).slice(0, 2).map((x) => `${nameOf(x)}${x.pace.stop ? "先停" : gapText(x.pace)}`).join("、")}。你交代的事先做。`) : "關著。沒交代就不動，只做你交代的和固定排程。");
/** 面板上的細節：[是什麼, 內容] */
export function everyFacts(id, now = clockNow()) {
  const x = listDaily(now).find((y) => y.id === id);
  if (!x) return null;
  const { r } = x;
  return {
    id, title: x.title, bot: x.bot, st: x.state === "run" ? "work" : x.state === "need" ? "wait" : "idle", who: `${x.bot.name}${x.ai && x.ai.name !== x.bot.name ? `・${x.ai.name}` : ""}`, does: x.does || `你說的「${r.text}」`,
    why: !x.on ? "關著，你交代的時候才做。" : x.pace.stop ? `${x.pace.why}。` : sp(`現在${gapText(x.pace)}一次。${x.pace.why}。`),
    facts: [["今天", x.n ? sp(`做了 ${x.n} 次`) : "還沒做"], ["上一次", x.last ? dayTime(x.last, now) : "還沒做過"], ["下一次", !x.on ? "關掉了" : x.pace.stop ? "等用量重置" : x.task ? "這一輪做完再排" : isReal() && rowWaits(r, x.ai) ? sp(`${rowWaits(r, x.ai)} 接上就開始`) : nextAt(x.next, now, dayTime)]],
    taskId: x.task?.id || "", daily: !!r.daily, on: x.on,
  };
}
/** 多久做一次：可以選的那幾顆。min＝0 是「看用量」（每天自動做的才有） */
export function everyPicks(id) {
  const r = rowOf(id), d = dailyOf(r);
  if (!r) return [];
  const mine = r.own || !d ? r.rule.every : 0, mins = [...new Set([...(d?.picks || [15, 30, 60, 120, 240]), ...(mine ? [mine] : [])])].sort((a, b) => a - b);
  return [...(d ? [{ min: 0, t: EVERY.auto, on: !mine }] : []), ...mins.map((min) => ({ min, t: everyText(min), on: min === mine }))];
}
const HOURS = [[DAY_OPEN, DAY_CLOSE], [9, 18], [0, 24]];
export function hourPicks(id) {
  const r = rowOf(id);
  if (!r) return [];
  const now = [r.rule.open ?? DAY_OPEN, r.rule.close ?? DAY_CLOSE], all = HOURS.some((h) => h.join() === now.join()) ? HOURS : [now, ...HOURS];
  return all.map(([open, close]) => ({ open, close, t: spanOf({ open, close }), on: open === now[0] && close === now[1] }));
}
const rowOf = (id) => desk.get().recurring.find((r) => r.id === id);

/* ------------------------------------------------------------------ 動手（按了馬上算數，提示上可以復原） */

/** 「現在做一次」按了（或對 Siri 說了）要回的那一句 */
export function nowSay({ x, made, busy, shut }) {
  const name = dailyOf(x.r)?.short || x.title, step = (made || busy)?.steps.find((s) => s.state !== "done");
  if (shut) return `「${getModule(shut).name}」現在關著，先到設定打開`;
  if (busy) return busy.steps.some((s) => s.state === "run") ? sp(`${name}正在做，做完就看得到`) : sp(isReal() && step ? `已經排好了，${onceHere(step, `去${name}`)}` : `已經排好了，等一下就去${name}`);
  return isReal() && step ? `好，${onceHere(step, `去${name}`)}` : sp(`好，這就去${name}`);
}
/** 不等下一次，現在就去做一次 */
export function pickNow(id) {
  const was = rowOf(id), got = dailyNow(id);
  if (!got) return null;
  toast(nowSay(got), got.made ? { icon: "play", action: "復原", onAction: () => { const t = getTask(got.made.id); if (t && t.state !== "done") cancel(t.id); putBack(was); toast("收回了", { icon: "undo" }); } } : { icon: got.shut ? "pause" : "clock" });
  return got;
}
const back = (was) => ({ action: "復原", onAction: () => { putBack(was); toast("改回來了", { icon: "undo" }); } });
export function flipEvery(id) {
  const was = rowOf(id);
  if (!was) return;
  toggleRecurring(id);
  const x = everyFacts(id);
  toast(x.on ? `「${was.title}」會自己做了` : `「${was.title}」先不自己做，你交代的時候才做`, { icon: x.on ? "play" : "pause", ...back(was) });
}
export function flipDaily(on) {
  setDaily(on);
  toast(on ? "打開了，沒交代的時候也會自己做" : "關掉了，沒交代就不動", { icon: on ? "play" : "pause", action: "復原", onAction: () => setDaily(!on) });
}
export function pickPace(id) {
  const was = paceNow().id;
  if (id === was) return;
  setPace(id);
  toast(`改成「${paceNow().name}」：${paceNow().text}`, { icon: "sliders", action: "復原", onAction: () => setPace(was) });
}
export function pickEvery(id, min) {
  const was = rowOf(id);
  setEvery(id, min);
  toast(min ? `改好了，${everyText(min)}一次` : "改好了，多久一次看用量決定", { icon: "clock", ...back(was) });
}
export function pickHours(id, open, close) {
  const was = rowOf(id);
  setHours(id, open, close);
  toast(`改好了，${spanOf({ open, close })}`, { icon: "clock", ...back(was) });
}

/* ------------------------------------------------------------------ 畫面 */

function Row(x) {
  return html`<article class=${`sc-rc ev-rc${x.on ? "" : " is-off"}`}>
    <button class="ev-main" type="button" @click=${() => EverySheet(x.id)}>
      ${BotFace(x.bot, { state: x.st, size: "" })}
      <span class="col grow"><b class="t-title">${x.title}</b><span class="t-caption"><b>${x.gap}</b>・${x.line}</span>${x.why ? html`<span class="t-caption t-2">${x.why}</span>` : null}</span>
    </button>
    <label class="switch"><input type="checkbox" checked=${x.on} aria-label=${`「${x.title}」自己做`} @change=${() => flipEvery(x.id)}><i></i></label>
  </article>`;
}

/** 排程 → 固定排程最上面那一區。回傳 { node, sync } */
export function EverySection() {
  let listEl, boxEl, whyEl, offEl, sw;
  const node = html`<section class="section part ev">
    <div class="section-head"><div class="col grow"><h2 class="t-h1">${EVERY.title}</h2><span class="t-caption t-2">${EVERY.sub}</span></div>
      <label class="switch"><input type="checkbox" aria-label=${EVERY.label} ref=${(x) => { sw = x; }} @change=${() => flipDaily(sw.checked)}><i></i></label></div>
    <div class="ev-pace" ref=${(x) => { boxEl = x; }}></div>
    <p class="t-body t-2" hidden ref=${(x) => { offEl = x; }}>${EVERY.off}</p>
    <div class="sc-rcs" ref=${(x) => { listEl = x; }}></div>
  </section>`;
  let shown = -1, said = "";
  function sync(animate = true) {
    const on = dailyOn(), p = everyPace(), rows = everyRows(), now = JSON.stringify([p.text, p.why, p.need]);
    if (sw.checked !== on) sw.checked = on;
    boxEl.hidden = !on; offEl.hidden = on; listEl.hidden = !rows.length;
    if (on && shown !== p.at) { shown = p.at; said = ""; mount(boxEl, [Seg(p.names, p.at, (i) => { shown = i; pickPace(PACES[i].id); }, EVERY.pace), html`<div class="ev-whys" ref=${(x) => { whyEl = x; }}></div>`]); }
    if (on && said !== now) {
      said = now;
      mount(whyEl, [html`<p class="t-caption t-2">${p.text}</p>`, ...p.why.map((x) => html`<p class="t-caption">${AiMark(x.ai)}<span>${x.text}</span></p>`),
        p.need ? html`<button class="ev-need t-caption" type="button" @click=${() => nav.push("usage")}><span>${p.need}</span><b>${EVERY.fill}${icon("chev-r", "ic-xs")}</b></button>` : null]);
    }
    keyed(listEl, rows, { key: (x) => x.id, sig: (x) => JSON.stringify([x.title, x.bot.id, x.st, x.gap, x.line, x.why, x.on]), render: Row, animate });
  }
  sync(false);
  return { node, sync };
}

/** 點一件：誰在做、多久一次、幾點到幾點、今天做了幾次 */
export function EverySheet(id) {
  let host, s;
  const Chips = (label, picks, go) => html`<div class="field"><p class="field-label">${label}</p><div class="chips" role="group" aria-label=${label}>
    ${picks.map((p) => html`<button class=${`chip ${p.on ? "is-on" : ""}`} type="button" aria-pressed=${String(p.on)} @click=${() => { if (!p.on) { go(p); draw(); } }}>${p.t}</button>`)}</div></div>`;
  function draw() {
    const x = everyFacts(id);
    if (!x) { s?.close(); return; }
    mount(host, html`<div class="col ev-sheet">
      <div class="ev-who">${BotFace(x.bot, { state: x.st, size: "lg" })}<span class="col grow"><b class="t-title">${x.who}</b><span class="t-caption t-2">${x.does}</span></span></div>
      ${Chips(EVERY.often, everyPicks(id), (p) => pickEvery(id, p.min))}
      <p class="t-caption t-2 ev-why">${x.why}</p>
      ${Chips(EVERY.hours, hourPicks(id), (p) => pickHours(id, p.open, p.close))}
      <dl class="cc-kv">${x.facts.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      ${x.taskId ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { s.close(); nav.push("task", { id: x.taskId }); }}>${EVERY.see}</button>`
        : html`<button class="btn btn-soft btn-block" type="button" @click=${() => { pickNow(id); draw(); }}>${icon("play", "ic-sm")}${EVERY.now}</button>`}
      <p class="t-caption t-2">${EVERY.say}</p>
    </div>`);
  }
  const f = everyFacts(id);
  if (!f) return;
  s = openSheet({ title: f.title, body: html`<div ref=${(x) => { host = x; }}></div>`, onClose: () => off() });
  let seen = "";
  const off = desk.subscribe(() => { const now = JSON.stringify([everyFacts(id), everyPicks(id).map((p) => p.on)]); if (now !== seen) { seen = now; draw(); } });
  draw();
}

/** 總覽的那一列：沒交代的事，今天自己做了幾次 */
export function EveryLine(x = everyLine()) {
  return html`<button class="list-row ev-line" type="button" @click=${() => nav.tab("schedule", { view: "recur" })}>
    ${icon("refresh")}<span class="col grow"><b class="t-title">${EVERY.title}</b><span class="t-caption t-2">${x.text}</span></span>${x.on ? html`<b class="num">${x.n}<small>次</small></b>` : null}${icon("chev-r", "ic-sm chev")}</button>`;
}
