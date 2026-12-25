// 調度台 — 每月 AI 用量：哪個 AI 做了多少、比上個月多還是少、誰快用完了、可以把什麼換給誰
// 由上到下：幾月＋一句結論 → 每個 AI 做了多少（一條長條、一個一行）→ 調度員的建議
// → 一個 AI 一張（用掉幾 % 是最大的字）→ 最忙的 bot → 這半年 → 這些數字怎麼來的。
// 數字都在 data/usage.js 算好，要寫的字在 usesay.js（iPhone 版也用那一份），這裡只管畫。UsageStrip()（一條）和 DigestCard()（上個月的月報）給別的畫面放，放進去會自己跟著變。

import { html, nextFrame } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { countUp, glint, shake, reduced } from "../core/motion.js";
import { num } from "../core/format.js";
import { tidy } from "../core/number.js";
import { Yen, No } from "../core/print.js";
import { SectionHead } from "../core/section.js";
import { desk, clockNow } from "../data/console.js";
import { crew, listAis, chiefName } from "../data/crew.js";
import {
  usage, monthReport, monthlyDigest, markDigestSeen, listMonths, chartColors, hoursText,
  lastMove, hideMove, undoMove, skipTip, showDemo,
} from "../data/usage.js";
import { BotFace, AiMark } from "./botface.js";
import { paint } from "./inbox.js";
import { isLive, StateTag } from "./view.js";
import {
  AGO, BACK, HINTS, LOOK, STATE_ICON, TOP_BOTS, USE, allSay, bigParts, changeSay, demoBtn, expectSay, feeSay, feeTotal, ghostOf, hasTrend, keepLook, lookForm, lookNow, lookSay, lookTitle,
  modsSay, monthHead, monthSay, moveSay, movedSay, noteRows, oldName, pickedIn, resetDays, sparkSay, stateWord, swapped, teamNone, teamSay, teamTitle, ticksOf,
} from "./usesay.js";

/* ------------------------------------------------------------------ 小零件 */

/** 數字和長條從「上次畫的樣子」長到新的：換月份看得出變多變少，不會每次都從 0 重來 */
function memory() {
  const was = new Map();
  const from = (key, to) => { const x = reduced() ? to : was.get(key) ?? 0; was.set(key, to); return x; };      // 手機設了「減少動態效果」就直接到位
  return {
    Num: (key, to, fmt = num) => html`<b class="fat" ref=${(el) => { const a = from(key, to); el.textContent = fmt(a); countUp(el, to, { from: a, fmt }); }}></b>`,
    /** 設定 --v（長條的比例） */
    slide: (key, to) => (el) => { const a = from(key, to); el.style.setProperty("--v", a); if (a !== to) nextFrame().then(() => el.style.setProperty("--v", to)); },
  };
}

/** 98 小時 → 數字和單位分開寫，數字才能放大、跳動 */
function timeOf(min) {
  const [, unit] = hoursText(min).split(" ");
  return { unit, fmt: unit === "分鐘" ? num : (m) => (min < 600 ? (m / 60).toFixed(1).replace(".0", "") : num(m / 60)) };
}

/** 圖上每個 AI 的顏色：名單上的先排，拿掉的排後面；換月份、少一家，顏色都不會跟著換人 */
export function colorsOf(r) {
  const live = listAis(), ids = new Set(live.map((a) => a.id)), gone = [...r.ais, ...r.legend].filter((a) => !ids.has(a.id));
  return chartColors([...live, ...new Map(gone.map((a) => [a.id, a])).values()]);
}
/** 一塊顏色：顏色＋花紋（一家一種，跟頭形一起認，不只靠顏色） */
const Fill = (a, colors, ref) => html`<i class="us-fill is-${a.shape}" style=${`--c:${colors[a.id]}`} ref=${ref || (() => {})}></i>`;
const Gone = (x) => (oldName(x) ? html`<span class="us-gone">${oldName(x)}</span>` : null);
const Demo = (text = "示範") => html`<span class="badge us-demo">${text}</span>`;

/** 一句話照逗號分段：換行只換在逗號後面，不會把一個詞切成兩半；一段真的太長，才換在強調的字前後。parts＝[[字, 要不要強調]]，整句也可以直接給字 */
function Say(parts) {
  if (typeof parts === "string") return Say([[parts]]);
  const out = [[]];
  for (const [text, strong] of parts) for (const t of text.match(/[^，]*，|[^，]+$/g) || []) {
    if (out.at(-1).length) out.at(-1).push(html`<wbr>`);
    out.at(-1).push(...(strong ? [t.startsWith(" ") ? " " : null, html`<b>${t.trim()}</b>`, t.endsWith(" ") ? " " : null] : [t]));
    if (t.endsWith("，")) out.push([]);
  }
  return out.filter((x) => x.length).map((x) => html`<span>${x}</span>`);
}

/** 官方用量的狀態：顏色之外，一定有圖示和字 */
const STATE = { full: "badge-hot", near: "badge-need", fast: "badge-need", ok: "badge-now", stale: "badge-mute" };
const StateBadge = (o) => html`<span class="badge ${STATE[o.state]}">${icon(STATE_ICON[o.state])}${stateWord(o)}</span>`;

/** 用量的長條：黑的＝用掉。mark＝這一輪過到哪了，黑的超過它就是用太快 */
const Gauge = (look, slide, mark = null) => html`<span class="us-gauge ${look ? "" : "is-none"} ${mark === null ? "" : "has-mark"}" aria-hidden="true"><i class="us-gauge-bar">${look ? html`<i ref=${slide}></i>` : null}</i>${mark === null ? null : html`<b class="us-gauge-now ${mark > 66 ? "is-right" : ""}" style=${`left:${mark.toFixed(1)}%`}>這一輪過到這裡</b>`}</span>`;
/** 用掉幾 % 的大數字 */
const Used = (text) => html`<span class="us-used"><span class="sr-only">官方用量用掉 </span>${text}<small class="fat">%</small><b aria-hidden="true">用掉</b></span>`;

/** 捲到看得見：只捲指定的那一層（scrollIntoView 會連外面藏起來的部分一起捲，整個面板會跑掉） */
function reveal(box, target, gap = 60, always = true) {
  const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (always || r.top < b.top || r.bottom > b.bottom) box.scrollTo({ top: box.scrollTop + r.top - b.top - gap, behavior: reduced() ? "auto" : "smooth" });
}

/** 「多 16%」「1.4 倍」「差不多」：數字用雜誌數字，字用明體（多不一定不好，所以不上紅綠色） */
const Big = (text) => html`<span class="us-big">${bigParts(text).map(([x, n]) => (n ? html`<b class="fat">${x}</b>` : html`<b class="ming">${x}</b>`))}</span>`;

/* ------------------------------------------------------------------ 這一頁 */

export default function UsageScreen({ params = {} }) {
  const { Num, slide } = memory();
  const hosts = {}, cards = new Map();
  let month = params.month || "", picked = "", all = false, table = false, hour = -1, due = false;
  const host = (name) => (el) => { hosts[name] = el; };
  /** 一段一段各自重畫：內容沒變就不動，沒有東西就整段收起來 */
  const draw = (name, sig, render) => { hosts[name].hidden = !render; if (render) paint(hosts[name], JSON.stringify(sig), render); };

  function go(key, { top = false } = {}) {
    month = key === listMonths().at(-1) ? "" : key;
    params.month = month;                                   // 去別頁再回來，還是看同一個月
    picked = "";
    refresh();
    if (top) el.scrollEl.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" });
  }

  function refresh() {
    const now = clockNow(), months = listMonths(now);
    if (month && !months.includes(month)) month = "";        // 示範收起來、或重設之後，那個月不在了
    const r = monthReport(month, { now }), colors = colorsOf(r), solo = r.ais.length < 2;
    hour = Math.floor(now / 3600e3);
    if (!r.isNow && r.key === months.at(-2)) markDigestSeen(r.key);      // 在這裡看過上個月，就不用再跳月報

    draw("top", [r.key, r.headline, r.trend.map((t) => t.demo), months.length, r.today], () => Top(r, monthHead(r, months)));
    draw("share", [r.key, r.total, r.ais.map((a) => [a.id, a.name, a.color, a.shape, a.jobs]), r.empty], r.empty ? () => Empty(r) : solo ? null : () => Share(r, colors));
    const moved = r.isNow ? lastMove(now) : null;
    draw("tips", [moved && [moved.at, moved.toBot.name], r.tips.map((t) => [t.id, t.title, t.text, t.effect, t.room, t.demo])], moved || r.tips.length ? () => Tips(r.tips, moved) : null);
    Ais(r, colors);
    draw("bots", [r.key, all, r.bots.map((b) => [b.id, b.name, b.color, b.jobs, b.minutes, b.gone, b.was])], r.bots.length ? () => Bots(r) : null);
    picked = pickedIn(r, picked);
    draw("trend", [r.key, picked, table, r.trend, r.legend, r.total.expect], hasTrend(r) ? () => TrendCard(r, colors) : null);
    draw("note", [r.demo, usage.get().demo, r.counted, r.key], () => Note(r));
  }

  /* ---------- 月份和結論 ---------- */

  const Top = (r, h) => html`
    <div class="us-month">
      <button class="icon-btn" type="button" aria-label=${USE.before} disabled=${!h.before} @click=${() => go(h.before)}>${icon("chev-l")}</button>
      <span class="us-month-t" aria-live="polite"><b class="fat">${h.n}</b><b>${h.unit}</b><span>${h.sub}</span></span>
      <button class="icon-btn" type="button" aria-label=${USE.after} disabled=${!h.after} @click=${() => go(h.after)}>${icon("chev-r")}</button>
      ${h.demo ? html`<button type="button" aria-label="示範數字，看說明" @click=${toNote}>${Demo("示範數字")}</button>` : null}
    </div>
    <h1 class="mast-t us-say">${Say(r.headline.parts)}</h1>`;

  const Empty = (r) => html`<div class="empty">
    <span class="us-empty-ai" aria-hidden="true">${listAis().slice(0, 4).map((a) => AiMark(a))}</span>
    <p class="t-title">${r.sub}</p>
    ${r.isNow ? html`<button class="btn btn-soft" type="button" @click=${() => nav.tab("give")}>${icon("plus")}${USE.go}</button>` : null}
  </div>`;

  /* ---------- 每個 AI 佔多少 ---------- */

  function Share(r, colors) {
    const t = timeOf(r.total.minutes), c = r.total.change, on = r.ais.filter((a) => a.jobs), list = [...r.ais].sort((a, b) => b.jobs - a.jobs);
    return [SectionHead(USE.share),
      html`<div class="us-stack" aria-hidden="true">${on.map((a) => Fill(a, colors, slide(`share/${a.id}`, a.jobs / r.total.jobs * 100)))}</div>`,
      html`<ul class="us-legend">${list.map((a) => html`<li>
        <span class="us-key">${Fill(a, colors)}<b class="clamp-1">${a.name}</b></span>
        <span class="us-key-n">${num(a.jobs)} 件</span>
        <span class="us-pct">${a.jobs && !a.share ? html`<b class="fat">&lt;1</b>` : Num(`pct/${a.id}`, a.share)}<small class="fat">%</small></span></li>`)}</ul>`,
      html`<div class="us-kpis">
        <div><span>${Num("jobs", r.total.jobs)}件</span><span>${USE.did}</span></div>
        <div><span>${Num("min", r.total.minutes, t.fmt)}${t.unit}</span><span>${USE.span}</span></div>
        ${c.big ? html`<div>${Big(c.big)}<span>${c.small}</span></div>` : null}
      </div>`,
      !c.big && c.text ? html`<p class="t-caption t-2">${c.text}</p>` : null];
  }

  /* ---------- 建議 ---------- */

  const Tips = (tips, moved) => { const lead = tips.find((t) => t.kind === "move"); return [SectionHead(`${chiefName()}的建議`), moved ? Moved(moved) : null, tips.map((t) => (t.kind === "move" ? Move(t, t === lead) : Hint(t)))]; };

  /** 主要的建議：誰換給誰、多撐幾天、怎麼算的。lead＝最重要的那一個，只有它用主要按鈕 */
  function Move(t, lead) {
    let card;
    const x = moveSay(t);
    const who = (bot, ai, note) => html`<span class="us-who">${BotFace(bot, { size: "" })}<b class="clamp-1">${bot.name}</b><span class="us-who-ai">${AiMark(ai)}<span class="clamp-1">${ai.name}</span></span><span class="sr-only">${note}</span></span>`;
    const apply = (e) => {
      try { t.apply(); } catch (err) { shake(e.currentTarget); toast(err.message, { icon: "alert" }); refresh(); return; }
      toast(swapped(t), { icon: "swap", action: USE.undo, onAction: back });
      requestAnimationFrame(() => glint(hosts.tips.querySelector(".us-moved")));
    };
    return html`<article class="us-tip soft-box pg-lemon" aria-label="建議" ref=${(el) => { card = el; }}>
      <h3 class="t-heading">${t.title}</h3>
      <div class="us-swap">${who(t.fromBot, t.from, "現在做的")}<span class="us-swap-go" aria-hidden="true">${icon("arrow-r")}</span>${who(t.toBot, t.to, "換給它做")}</div>
      <p class="us-gain">${USE.gain[0]}<b class="fat">${x.gain}</b>${USE.gain[1]}</p>
      <div class="us-last">
        <span class="t-2">${x.span}</span>
        ${x.rows.map((d) => html`<div class=${d.id}><span>${d.name}</span><i><i ref=${slide(`last/${t.id}/${d.id}`, d.pct)}></i></i><b>${d.text}</b></div>`)}
      </div>
      <p class="us-room">${icon("check")}<b>${t.room}</b></p>
      <p class="t-2">${t.demo ? Demo() : null}${x.how}</p>
      <div class="us-acts"><button class="btn btn-soft" type="button" @click=${() => skip(t, card)}>${USE.skip}</button><button class="btn ${lead ? "btn-primary" : "btn-soft"}" type="button" data-swap @click=${apply}>${USE.swap}</button></div>
    </article>`;
  }
  const back = () => { if (undoMove()) toast(BACK.ok, { icon: "undo" }); else toast(BACK.late, { icon: "info" }); };
  const skip = (t, card) => {
    const done = () => skipTip(t);
    if (reduced() || !card?.animate) return done();
    card.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(24px) scale(.98)" }], { duration: 220, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" }).finished.then(done, done);
  };

  /** 剛剛換過去的：看得到換了什麼、可以復原 */
  const Moved = (m) => html`<article class="soft-box us-moved" aria-label="已經換過去">
    ${StateTag("is-done", USE.moved)}
    <h3 class="t-title">${movedSay(m).title}</h3>
    <p class="t-2">${movedSay(m).text}</p>
    <div class="us-acts"><button class="btn btn-soft" type="button" @click=${back}>${icon("undo")}${USE.undo}</button><button class="btn btn-soft" type="button" @click=${hideMove}>${USE.known}</button></div>
  </article>`;

  /** 其他的建議：一行講完，最多一個動作 */
  const DO = { ask: (t) => openLook(t.ai.id), ease: () => nav.tab("schedule", { view: "recur" }) };
  function Hint(t) {
    const [ic, act] = HINTS[t.kind];
    let card;
    return html`<article class="soft-box us-hint" aria-label="建議" ref=${(x) => { card = x; }}>
      ${icon(ic)}<h3 class="t-name">${t.title}</h3><button class="icon-btn is-plain" type="button" aria-label=${`先不要：${t.title}`} @click=${() => skip(t, card)}>${icon("x", "ic-sm")}</button>
      <p>${t.demo && t.kind !== "ask" ? Demo() : null}${t.text}</p>
      ${act ? html`<button class="btn btn-plain" type="button" @click=${() => DO[t.kind](t)}>${act}${icon("chev-r", "ic-xs")}</button>` : null}
    </article>`;
  }

  /* ---------- 一個 AI 一張（各自重畫，按到一半不會被換掉） ---------- */

  function Ais(r, colors) {
    const sum = feeTotal(r);
    hosts.aiHead.replaceChildren(html`<h2 class="t-h1 grow">${USE.each}</h2>`, sum ? html`<span class="us-fee">${sum.text} ${Yen(sum.fee, { size: 20 })}</span>` : "");
    const list = r.ais.map((a) => {
      if (!cards.has(a.id)) cards.set(a.id, html`<article class="soft-box us-ai" data-ai=${a.id}></article>`);
      const c = cards.get(a.id);
      c.setAttribute("aria-label", a.name);
      paint(c, JSON.stringify([r.key, a, r.trend.map((t) => t.jobs)]), () => AiCard(a, r, colors));
      return c;
    });
    if (list.some((c, i) => hosts.ais.children[i] !== c) || hosts.ais.children.length !== list.length) hosts.ais.replaceChildren(...list);
  }

  function AiCard(a, r, colors) {
    const o = a.look, c = a.change, t = timeOf(a.minutes), most = Math.max(1, ...a.trend), { edit, say, src: from, mark, left } = lookSay(a, r, clockNow()), fee = feeSay(a, r), team = teamSay(a);
    const src = !o ? (a.was ? Gone(a) : null) : html`<span class="us-src">${o.demo ? Demo() : null}<span class=${edit ? "is-link" : ""}>${from}</span>${Gone(a)}</span>`;
    const top = [html`<span class="us-ai-h">${AiMark(a)}<b class="t-heading clamp-1">${a.name}</b>${o ? StateBadge(o) : null}</span>`,
      o ? html`<span class="us-ai-use">${Used(Num(`ring/${a.id}`, o.used))}${left === null ? null : html`<span class="us-left">${left ? html`<b>${left} 天後</b>重置` : html`<b>今天</b>重置`}</span>`}</span>` : null,
      o || edit ? Gauge(o, slide(`bar/${a.id}`, o?.used || 0), mark) : null,
      html`<span class="us-say">${Say(say)}</span>`, src, !o && edit ? html`<span class="btn btn-soft">${icon("plus")}${USE.fill}</span>` : null];
    const money = fee.ask ? html`<button class="btn btn-plain" type="button" @click=${() => openLook(a.id, "fee")}>${fee.text}${icon("chev-r", "ic-xs")}</button>`
      : html`<span>${a.fee ? [html`<span>${fee.text}</span>`, fee.per ? html`<b>${fee.per}</b>` : null] : fee.text}</span>`;
    return html`
      ${edit ? html`<button class="us-ai-top" type="button" @click=${() => openLook(a.id)}>${top}</button>` : html`<div class="us-ai-top">${top}</div>`}
      <div class="us-kpis">
        <div><span>${Num(`ai/${a.id}`, a.jobs)}件</span><span>${USE.did}</span></div>
        <div><span>${Num(`aim/${a.id}`, a.minutes, t.fmt)}${t.unit}</span><span>${USE.work}</span></div>
        <div>${c.big ? Big(c.big) : html`<span><b class="fat">—</b></span>`}<span>${changeSay(c)}</span></div>
      </div>
      <div class="us-money">${money}
        ${a.trend.some(Boolean) ? html`<span class="us-spark" role="img" aria-label=${sparkSay(a)}>${a.trend.map((n, i) => html`<i class=${r.trend[i].key === r.key ? "is-on" : ""} ref=${slide(`sp/${a.id}/${r.trend[i].key}`, n / most * 100)}></i>`)}</span>` : null}
      </div>
      <button class="us-more" type="button" @click=${() => openTeam(a, r)}>${a.bots.length ? html`<span class="us-more-faces" aria-hidden="true">${a.bots.slice(0, 3).map((b) => BotFace(b, { size: "sm" }))}</span>` : null}<span class="grow">${team.n === null ? null : html`<b>${team.n}</b>`}${team.text}</span>${icon("chev-r", "ic-sm")}</button>`;
  }

  /* ---------- 最忙的 bot（只有一個 AI 的時候，不用每一列都寫是誰家的） ---------- */

  function Bots(r) {
    const list = all ? r.bots : r.bots.slice(0, TOP_BOTS), most = r.bots[0].minutes || 1;
    return [SectionHead(USE.bots, { sub: USE.botsSub }),
      html`<ol class="us-rank">${list.map((b, i) => BotRow(b, most, r, i))}</ol>`,
      r.bots.length > TOP_BOTS ? html`<button class="btn btn-soft us-all" type="button" aria-expanded=${String(all)} @click=${() => { all = !all; refresh(); }}>${all ? USE.less : allSay(r)}${icon(all ? "chev-u" : "chev-d", "ic-xs")}</button>` : null];
  }
  const BotRow = (b, most, r, i) => html`<li class="us-bot">
    <b class="fat us-rank-n">${i + 1}</b>${BotFace(b, { size: "" })}
    <span class="us-bot-main"><span class="us-bot-name"><b class="clamp-1">${b.name}</b>${r.ais.length > 1 ? b.ais.map((id) => AiMark(r.ais.find((a) => a.id === id))) : null}${Gone(b)}</span>
      <i class="us-len"><i ref=${slide(`bot/${b.id}`, b.minutes / most * 100)}></i></i></span>
    <span class="us-bot-num"><b>${hoursText(b.minutes)}</b><span>${num(b.jobs)} 件</span></span>
  </li>`;

  /* ---------- 這半年 ---------- */

  function TrendCard(r, colors) {
    const most = Math.max(...r.trend.map((t) => t.jobs), r.total.expect), ticks = ticksOf(most), top = ticks.at(-1), sel = r.trend.find((t) => t.key === picked);
    const names = new Map(r.legend.map((a) => [a.id, a]));
    return [html`<div class="section-head"><h2 class="t-h1">${USE.half}</h2><button class="sec-more" type="button" aria-expanded=${String(table)} @click=${() => { table = !table; refresh(); }}>${table ? USE.chart : USE.table}</button></div>`,
      html`<div class="us-trend">
        ${table ? Table(r) : html`<div class="us-plot">
            <div class="us-grid" aria-hidden="true">${ticks.map((n) => html`<span style=${`--y:${n / top * 100}`}><b class="num">${num(n)}</b></span>`)}</div>
            <div class="us-cols" role="group" aria-label="每個月做了幾件">${r.trend.map((t) => html`<button type="button" class=${t.key === picked ? "is-on" : ""} aria-pressed=${String(t.key === picked)} disabled=${!t.jobs}
              aria-label=${monthSay(r, t)} @click=${() => { picked = t.key; refresh(); }}>
              <span class="us-colbox">
                ${ghostOf(r, t) ? html`<i class="us-ghost" style=${`bottom:${t.jobs / top * 100}%;height:${ghostOf(r, t) / top * 100}%`}></i>` : null}
                <span class="us-col" ref=${slide(`col/${t.key}`, t.jobs / top * 100)}>${t.parts.filter((p) => p.jobs).map((p) => html`<i class="us-fill is-${names.get(p.ai).shape}" style=${`--c:${colors[p.ai]};flex-grow:${p.jobs}`}></i>`)}</span>
              </span><span class="us-col-n">${t.name}</span></button>`)}</div>
          </div>
          <div class="us-read" aria-live="polite">
            <div class="row between g3"><span class="us-read-n"><b>${sel.name}</b>一共<b class="fat">${num(sel.jobs)}</b>件</span>
              ${sel.key === r.key ? null : html`<button class="btn btn-plain" type="button" @click=${() => go(sel.key, { top: true })}>看 ${sel.name}${icon("chev-r", "ic-xs")}</button>`}</div>
            ${sel.parts.length < 2 ? null : html`<ul class="us-keys">${sel.parts.map((p) => { const a = names.get(p.ai); return html`<li class="us-key">${Fill(a, colors)}${a.name}${a.gone ? "（已經拿掉）" : ""} <b>${num(p.jobs)}</b></li>`; })}</ul>`}
            ${ghostOf(r, sel) ? html`<span>${expectSay(r)}</span>` : null}
          </div>`}
      </div>`];
  }
  /** 同一張圖的數字版 */
  const Table = (r) => html`<table class="us-table num"><thead><tr><th scope="col"><span class="sr-only">月份</span></th>${r.legend.map((a) => html`<th scope="col">${AiMark(a)}<span>${a.name}</span></th>`)}<th scope="col">${USE.sum}</th></tr></thead>
    <tbody>${r.trend.map((t) => html`<tr><th scope="row">${t.name}</th>${t.parts.map((p) => html`<td>${num(p.jobs)}</td>`)}<td><b>${num(t.jobs)}</b></td></tr>`)}</tbody></table>`;

  /* ---------- 這些數字怎麼來的 ---------- */

  function Note(r) {
    const btn = demoBtn();
    return html`<details class="acc us-note"><summary>${USE.how}</summary><div>
      <ul>
        ${noteRows(r, isLive).map(([ic, title, text]) => html`<li>${icon(ic)}<span><b>${title}</b>${text}</span></li>`)}
      </ul>
      ${btn ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { showDemo(!btn.on); toast(btn.done, { icon: "eye" }); }}>${icon("eye")}${btn.text}</button>` : null}
    </div></details>`;
  }
  function toNote() {
    const d = hosts.note.querySelector("details");
    d.open = true;
    reveal(el.scrollEl, d);
  }

  /* ---------- 組起來 ---------- */

  const el = Screen({
    title: USE.title,
    pg: "cover",
    back: true,
    mast: "own",
    className: "us",
    right: html`<button class="icon-btn" type="button" aria-label=${USE.how} @click=${() => toNote()}>${icon("info")}</button>`,
    body: html`
      <header class="mast pg-cover grain us-top" data-title ref=${host("top")}></header>
      <section class="section part" aria-label="每個 AI 佔多少" ref=${host("share")}></section>
      <section class="section part us-tips" aria-label="建議" ref=${host("tips")}></section>
      <section class="section part" aria-label="每個 AI"><div class="section-head" ref=${host("aiHead")}></div><div class="us-ais" ref=${host("ais")}></div></section>
      <section class="section part" aria-label="最忙的 bot" ref=${host("bots")}></section>
      <section class="section part" aria-label="這半年" ref=${host("trend")}></section>
      <section class="section part" aria-label=${USE.how} ref=${host("note")}></section>`,
  });
  refresh();
  // 一次操作可能連續改好幾個地方，合成一次畫；時鐘每秒都在走，隔一小時才需要重算「什麼時候會用完」
  const soon = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; if (el.isConnected) refresh(); }); } };
  const offs = [usage.subscribe(soon), crew.subscribe(soon), desk.subscribe((s) => { if (Math.floor((s.clock || 0) / 3600e3) !== hour) soon(); })];
  el.onDestroy = () => offs.forEach((f) => f());
  // 從 AI 的面板按「看用量」進來：直接帶到那一張卡
  if (params.ai && cards.has(params.ai)) el.onShow = () => { const c = cards.get(params.ai); params.ai = ""; reveal(el.scrollEl, c, 120); glint(c); };
  return el;
}

/* ------------------------------------------------------------------ 面板：這個 AI 的 bot */

function openTeam(a, r) {
  const most = Math.max(1, ...a.bots.map((b) => b.minutes));
  const s = openSheet({
    title: teamTitle(a),
    className: "us-sheet",
    body: a.bots.length ? html`<ol class="us-rank" tabindex="0" aria-label="照做事的時間排">${a.bots.map((b, i) => html`<li class="us-bot">
        <b class="fat us-rank-n">${i + 1}</b>${BotFace(b, { size: "" })}
        <span class="us-bot-main"><span class="us-bot-name"><b class="clamp-1">${b.name}</b>${Gone(b)}</span><i class="us-len"><i style=${`--v:${b.minutes / most * 100}`}></i></i>${modsSay(b) ? html`<span>${modsSay(b)}</span>` : null}</span>
        <span class="us-bot-num"><b>${b.jobs ? hoursText(b.minutes) : "0 件"}</b><span>${b.jobs ? `${num(b.jobs)} 件` : "還沒做事"}</span></span></li>`)}</ol>`
      : html`<p class="t-title">${teamNone(a)}</p>`,
    foot: a.gone ? null : html`<button class="btn btn-soft" type="button" @click=${() => { s.close(); nav.tab("bots"); }}>去 bot 改分工</button>`,
  });
}

/* ------------------------------------------------------------------ 面板：填官方數字和月費 */

/** 填 %、哪天重置、月費。邊填邊看得到「照這個速度什麼時候用完」。at＝"fee" 直接帶到月費那一格 */
export function openLook(aiId, at = "") {
  const now = clockNow(), got = lookForm(aiId, now);
  if (!got) return;
  const { a, w, form } = got, f = {};
  const el = (k) => (x) => { f[k] = x; };

  /** 最上面的大數字、長條和那句話跟著填的變 */
  function preview() {
    const { x, look, mark, say } = lookNow(form, now), from = f.ring.__used || 0;
    f.ring.replaceChildren(Used(html`<b class="fat">${look ? look.used : "?"}</b>`), x ? StateBadge(x) : "",
      Gauge(look, (c) => { c.style.setProperty("--v", from); nextFrame().then(() => c.style.setProperty("--v", look.used)); }, mark));
    f.ring.__used = look?.used || 0;
    f.say.replaceChildren(...Say(say));
  }
  const seg = (key, items, label) => html`<div class="seg us-seg" role="group" aria-label=${label} style=${`--n:${items.length};--i:${items.findIndex(([v]) => v === form[key])}`} ref=${el(key)}><span class="seg-thumb"></span>${items.map(([v, text], i) => html`<button type="button" class=${v === form[key] ? "is-on" : ""} aria-pressed=${String(v === form[key])} @click=${() => {
    form[key] = v;
    f[key].style.setProperty("--i", i);
    f[key].querySelectorAll("button").forEach((b, k) => { b.classList.toggle("is-on", k === i); b.setAttribute("aria-pressed", String(k === i)); });
    if (key === "cycle") Days();
    ok("pct"); preview();
  }}>${text}</button>`)}</div>`;

  /** 每週重置：點接下來七天的哪一天；每個月重置：選幾號 */
  function Days() {
    const pick = (key, v) => { form[key] = v; ok("reset"); preview(); };
    const Day = ({ d, name, day }) => {
      const on = form.days === d;
      return html`<button type="button" class=${on ? "is-on" : ""} aria-pressed=${String(on)} @click=${() => { pick("days", d); Days(); }}>
        <span>${name}</span><b class="fat">${day}</b></button>`;
    };
    f.days.replaceChildren(form.cycle === "week"
      ? html`<div class="us-days" role="group" aria-label="哪一天重置">${resetDays(now).map(Day)}</div>`
      : html`<div class="input-affix"><select class="input select" aria-label="每個月幾號重置" @change=${(e) => pick("day", Number(e.target.value) || null)}><option value="">${LOOK.pickDay}</option>
        ${Array.from({ length: 31 }, (_, i) => html`<option value=${i + 1} selected=${form.day === i + 1}>每個月 ${i + 1} 號</option>`)}</select><span class="affix">${icon("chev-d")}</span></div>`);
  }
  const bad = (k, text) => { f[`${k}Field`].classList.add("is-error"); f[`${k}Hint`].textContent = text; shake(f[`${k}Field`]); reveal(f.ring.closest(".sheet-body"), f[`${k}Field`], 12, false); };
  const TIP = { pct: "", reset: LOOK.resetHint, fee: LOOK.feeHint };
  const ok = (k) => { f[`${k}Field`].classList.remove("is-error"); f[`${k}Hint`].textContent = TIP[k]; };

  function save() {
    let done = "";
    try { done = keepLook(aiId, { ...form, fee: f.fee.value }, now); } catch (e) { bad(e.at, e.message); return; }
    s.close();
    toast(done);
  }

  const s = openSheet({
    title: lookTitle(a),
    className: "us-sheet us-look",
    body: html`
      <div class="soft-box us-now"><div class="us-now-n" ref=${el("ring")}></div><p class="us-say t-body" aria-live="polite" ref=${el("say")}></p></div>
      <div class="us-where"><ol>${w.steps.map((x, i) => html`<li>${No(i + 1)}<b>${x}</b></li>`)}</ol>
        <p class="t-2">${got.where}</p></div>
      <div class="field" ref=${el("pctField")}>
        <div class="us-fhead"><span class="field-label">${LOOK.pct}</span>${seg("left", LOOK.left.map((t, i) => [!!i, t]), "那個數字是什麼")}</div>
        <div class="input-affix"><input class="input num" type="text" inputmode="decimal" placeholder=${LOOK.eg} aria-label="頁面上寫的百分比" value=${form.pct} @input=${(e) => { form.pct = tidy(e.target, { places: 1, max: 5, last: form.pct }); ok("pct"); preview(); }} ref=${el("pct")}><span class="affix">%</span></div>
        <p class="field-hint" ref=${el("pctHint")}></p></div>
      <div class="field" ref=${el("resetField")}>
        <div class="us-fhead"><span class="field-label">${LOOK.reset}</span>${seg("cycle", LOOK.cycle, "多久重置一次")}</div>
        <div ref=${el("days")}></div><p class="field-hint" ref=${el("resetHint")}>${TIP.reset}</p>
        ${got.fast ? html`<p class="field-hint">${got.fast}</p>` : null}</div>
      <div class="us-fhead"><span class="field-label">${LOOK.ago}</span>${seg("ago", AGO.map((t, i) => [i, t]), LOOK.ago)}</div>
      <div class="field" ref=${el("feeField")}><label for="us-fee">${LOOK.fee}</label>
        <div class="input-affix"><input class="input num" id="us-fee" type="text" inputmode="numeric" placeholder=${LOOK.feeEg} value=${form.fee} @input=${(e) => { form.fee = tidy(e.target, { max: 7, last: form.fee }); ok("fee"); }} ref=${el("fee")}><span class="affix">元</span></div>
        <p class="field-hint" ref=${el("feeHint")}>${TIP.fee}</p></div>`,
    foot: html`<button class="btn btn-primary btn-lg" type="button" @click=${save}>${LOOK.save}</button>`,
  });
  Days();
  preview();
  if (at === "fee") { reveal(f.ring.closest(".sheet-body"), f.feeField, 12); f.fee.focus({ preventScroll: true }); }
}

/* ------------------------------------------------------------------ 給別的畫面放的兩個小零件 */

/** 自己跟著資料變；放進過畫面、後來被拿掉的，下一次有變動時就自己停 */
function live(el, refresh) {
  let on = false, due = false, hour = -1;
  const run = () => { due = false; if (el.isConnected) { on = true; refresh(); } else if (on) offs.forEach((f) => f()); };
  requestAnimationFrame(() => { on ||= el.isConnected; });
  const soon = () => { if (!due) { due = true; requestAnimationFrame(run); } };
  const offs = [usage.subscribe(soon), crew.subscribe(soon), desk.subscribe((s) => { const h = Math.floor((s.clock || 0) / 3600e3); if (h !== hour) { hour = h; soon(); } })];
  refresh();
  return el;
}
const MiniBar = (r, colors) => html`<span class="us-mini" aria-hidden="true">${r.ais.filter((a) => a.jobs).map((a) => html`<i class="us-fill is-${a.shape}" style=${`--c:${colors[a.id]};flex-grow:${a.jobs}`}></i>`)}</span>`;

/** 一塊「這個月的 AI 用量」：一句結論，旁邊是那個 AI 用掉幾 %（沒填就寫做了幾件），下面一條佔比。放總覽、bot 頁 */
/** 總覽那一條要寫的字：上面小字、要不要注意、最大的那個數字（沒有用量＝空的） */
export function stripOf(r = monthReport()) {
  const demo = r.demo || r.ais.some((a) => a.look?.demo);      // 那句「快用完了」也可能是示範算出來的，要標在看得到的地方
  const hot = r.headline.alert ? r.ais.find((a) => a.id === r.headline.ai)?.look : null;
  return { r, demo, hot, sub: `${r.empty || hot ? "這個月 AI 用量" : "這個月做了"}${demo ? "（示範數字）" : ""}`, alert: !!r.headline.alert, n: r.empty ? "" : hot ? `${hot.used}%` : num(r.total.jobs), unit: r.empty || hot ? "" : "件" };
}
export const digestName = (d) => `${d.name}的 AI 月報${d.demo ? "（示範數字）" : ""}`;

export function UsageStrip() {
  const el = html`<button class="soft-box us-strip" type="button" @click=${() => nav.push("usage")}></button>`;
  return live(el, () => {
    const { r, demo, hot, sub, alert, n, unit } = stripOf(), colors = colorsOf(r);
    paint(el, JSON.stringify([r.headline.text, r.headline.alert, r.total.jobs, hot?.used, demo, r.ais.map((a) => [a.name, a.color, a.shape, a.jobs])]), () => [
      html`<span class="us-strip-main"><span class="us-strip-sub">${sub}${alert ? StateTag("is-need", "注意") : null}</span><b class="us-say">${Say(r.headline.parts)}</b></span>`,
      r.empty ? null : html`<span class="us-strip-n"><b class="fat">${n}</b>${hot ? html`<span class="sr-only">用掉</span>` : html`<span>${unit}</span>`}</span>`,
      r.empty ? icon("chev-r", "ic-sm") : html`<span class="us-strip-foot">${MiniBar(r, colors)}${icon("chev-r", "ic-sm")}</span>`]);
  });
}

/** 上個月的 AI 月報：每個月 1 號起出現一次，看過或按 ✕ 就收掉。沒有東西要說的時候是空的，不佔位置 */
export function DigestCard() {
  const el = html`<div class="us-digest-slot" hidden></div>`;
  return live(el, () => {
    const d = monthlyDigest();
    el.hidden = !d;
    if (!d) return;
    const close = () => {
      const done = () => markDigestSeen(d.month);
      if (reduced()) return done();
      el.firstElementChild.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }], { duration: 200, easing: "ease-out", fill: "forwards" }).finished.then(done, done);
    };
    paint(el, JSON.stringify([d.month, d.headline.text, d.lines, d.demo]), () => html`<article class="us-digest soft-box" aria-label=${d.title}>
      <div class="us-digest-top"><span>${digestName(d)}</span><button class="icon-btn is-plain" type="button" aria-label="看過了，收起來" @click=${close}>${icon("x", "ic-sm")}</button></div>
      <h3 class="t-title">${d.headline.text}</h3>
      ${MiniBar(d.report, colorsOf(d.report))}
      <ul>${d.lines.map((x) => html`<li>${x}</li>`)}</ul>
      <button class="btn btn-soft" type="button" @click=${() => nav.push("usage", { month: d.month })}>看完整月報</button>
    </article>`);
  });
}
