// 調度台 — 每月 AI 用量：哪個 AI 做了多少、比上個月多還是少、誰快用完了、可以把什麼換給誰
// 像雜誌的圖表頁，一頁一個顏色，由上到下：幾月＋一句結論 → 每個 AI 佔多少（一條印花紋的長條）→ 調度員的建議（票券）
// → 一個 AI 一頁（用掉幾 % 是最大的字）→ 最忙的 bot → 這半年 → 這些數字怎麼來的。
// 數字都在 data/usage.js 算好，這裡只管畫。UsageStrip()（一條）和 DigestCard()（上個月的月報）給別的畫面放，放進去會自己跟著變。

import { html, nextFrame } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { countUp, glint, shake, reduced } from "../core/motion.js";
import { nt, num } from "../core/format.js";
import { tidy } from "../core/number.js";
import { Yen, No, Stamp } from "../core/print.js";
import { desk, clockNow } from "../data/console.js";
import { crew, listAis, chiefName } from "../data/crew.js";
import {
  usage, monthReport, monthlyDigest, markDigestSeen, listMonths, chartColors, hoursText, perJobText, dayText, sp, STATE_NAME,
  readLook, saveLook, saveFee, outlook, nextReset, whereToLook, lastMove, hideMove, undoMove, skipTip, showDemo,
} from "../data/usage.js";
import { BotFace, ChiefFace, AiMark } from "./botface.js";
import { aiPage, bigName } from "./botsheets.js";
import { paint } from "./inbox.js";
import { isLive } from "./view.js";

const TOP_BOTS = 5;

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
function colorsOf(r) {
  const live = listAis(), ids = new Set(live.map((a) => a.id)), gone = [...r.ais, ...r.legend].filter((a) => !ids.has(a.id));
  return chartColors([...live, ...new Map(gone.map((a) => [a.id, a])).values()]);
}
/** 一塊顏色：顏色＋花紋（一家一種，跟頭形一起認，不只靠顏色） */
const Fill = (a, colors, ref) => html`<i class="us-fill is-${a.shape}" style=${`--c:${colors[a.id]}`} ref=${ref || (() => {})}></i>`;
const Gone = (x) => (x.gone ? html`<span class="us-gone">已經拿掉</span>` : x.was ? html`<span class="us-gone">那時候叫「${x.was}」</span>` : null);
const Demo = (text = "示範") => html`<span class="badge badge-pre">${text}</span>`;

/** 一句話照逗號分段：換行只換在逗號後面，不會把一個詞切成兩半；一段真的太長，才換在強調的字前後。parts＝[[字, 要不要強調]]，整句也可以直接給字 */
function Say(parts) {
  if (typeof parts === "string") return Say([[parts]]);
  const out = [[]];
  for (const [text, strong] of parts) for (const t of text.match(/[^，]*，|[^，]+$/g) || []) {
    if (out.at(-1).length) out.at(-1).push(html`<wbr>`);
    out.at(-1).push(...(strong ? [t.startsWith(" ") ? " " : null, html`<b>${t.trim()}</b>`, t.endsWith(" ") ? " " : null] : [t]));      // 空白放在 <b> 外面，螢光筆才不會畫到空白
    if (t.endsWith("，")) out.push([]);
  }
  return out.filter((x) => x.length).map((x) => html`<span>${x}</span>`);
}

/** 官方用量的狀態：顏色之外，一定有圖示和字 */
const STATE = { full: ["badge-hot", "alert"], near: ["badge-need", "alert"], fast: ["badge-need", "bolt"], ok: ["badge-now", "check"], stale: ["badge-mute", "clock"] };
const PAST_NAME = { full: "用完過", near: "差點用完", ok: "夠用" };
const StateBadge = (o) => html`<span class="badge ${STATE[o.state][0]}">${icon(STATE[o.state][1])}${(o.past ? PAST_NAME : STATE_NAME)[o.state]}</span>`;

const dayOf = (ms) => Math.floor((ms + 8 * 3600e3) / 86400e3);      // 台灣的日子
/** 這一輪過了幾成（0～100）：長條上插一個記號，黑的超過它就是用太快 */
function gone(o, now) {
  const end = new Date(o.reset), from = o.cycle === "week" ? o.reset - 7 * 86400e3 : Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 1, end.getUTCDate(), end.getUTCHours());
  return Math.min(100, Math.max(0, (now - from) / (o.reset - from) * 100));
}
/** 用量的粗長條：黑的＝用掉，網點＝還剩。mark＝這一輪過到哪了 */
const Gauge = (look, slide, mark = null) => html`<span class="us-gauge ${look ? "" : "is-none"} ${mark === null ? "" : "has-mark"}" aria-hidden="true"><i class="us-gauge-bar">${look ? html`<i ref=${slide}></i>` : null}</i>${mark === null ? null : html`<b class="us-gauge-now ${mark > 66 ? "is-right" : ""}" style=${`left:${mark.toFixed(1)}%`}>這一輪過到這裡</b>`}</span>`;
/** 用掉幾 % 的大數字 */
const Used = (text, wide) => html`<span class="us-used ${wide ? "is-3" : ""}"><span class="sr-only">官方用量用掉 </span>${text}<span><b>用掉</b><small class="fat">%</small></span></span>`;

/** 捲到看得見：只捲指定的那一層（scrollIntoView 會連外面藏起來的部分一起捲，整個面板會跑掉） */
function reveal(box, target, gap = 60, always = true) {
  const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (always || r.top < b.top || r.bottom > b.bottom) box.scrollTo({ top: box.scrollTop + r.top - b.top - gap, behavior: reduced() ? "auto" : "smooth" });
}

/** 「多 16%」「1.4 倍」「差不多」：數字用雜誌數字，字用明體（多不一定不好，所以不上紅綠色） */
const Big = (text) => html`<span class="us-big">${text.split(/([\d.,]+%?)/).filter((x) => x.trim()).map((x) => (/\d/.test(x) ? html`<b class="fat">${x}</b>` : html`<b class="ming">${x.trim()}</b>`))}</span>`;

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
    const i = months.indexOf(r.key);

    draw("top", [r.key, r.headline, r.trend.map((t) => t.demo), months.length, r.today], () => Top(r, months[i - 1], months[i + 1]));
    draw("share", [r.key, r.total, r.ais.map((a) => [a.id, a.name, a.color, a.shape, a.jobs]), r.empty], r.empty ? () => Empty(r) : solo ? null : () => Share(r, colors));
    const moved = r.isNow ? lastMove(now) : null;
    draw("tips", [moved && [moved.at, moved.toBot.name], r.tips.map((t) => [t.id, t.title, t.text, t.effect, t.room, t.demo])], moved || r.tips.length ? () => Tips(r.tips, moved) : null);
    Ais(r, colors);
    draw("bots", [r.key, all, r.bots.map((b) => [b.id, b.name, b.color, b.jobs, b.minutes, b.gone, b.was])], r.bots.length ? () => Bots(r) : null);
    if (!r.trend.some((t) => t.key === picked && t.jobs)) picked = r.key;
    draw("trend", [r.key, picked, table, r.trend, r.legend, r.total.expect], r.trend.filter((t) => t.jobs).length > 1 ? () => TrendCard(r, colors) : null);
    draw("note", [r.demo, usage.get().demo, r.counted, r.key], () => Note(r));
  }

  /* ---------- 月份和結論 ---------- */

  const Top = (r, before, after) => { const [n, unit] = r.name.split(" "); return html`
    <div class="us-issue">
      <button class="icon-btn" type="button" aria-label="上一個月" disabled=${!before} @click=${() => go(before)}>${icon("chev-l")}</button>
      <span class="us-month" aria-live="polite"><b class="fat">${n}</b><span><b>${unit}</b><br>${r.isNow ? `到 ${r.today}` : "整個月"}</span></span>
      <button class="icon-btn" type="button" aria-label="下一個月" disabled=${!after} @click=${() => go(after)}>${icon("chev-r")}</button>
      <span class="us-kick"><b>每月 AI 用量</b>${r.demo || r.trend.some((t) => t.demo) ? html`<button type="button" aria-label="示範數字，看說明" @click=${toNote}>${Demo("示範數字")}</button>` : null}</span>
    </div>
    <h1 class="us-say">${Say(r.headline.parts)}</h1>`; };

  const Empty = (r) => html`<div class="empty">
    <span class="us-empty-ai" aria-hidden="true">${listAis().slice(0, 4).map((a) => AiMark(a))}</span>
    <p class="t-title">${r.sub}</p>
    ${r.isNow ? html`<button class="btn btn-ghost" type="button" @click=${() => nav.tab("give")}>${icon("plus")}交代一件事</button>` : null}
  </div>`;

  /* ---------- 每個 AI 佔多少 ---------- */

  function Share(r, colors) {
    const t = timeOf(r.total.minutes), c = r.total.change, on = r.ais.filter((a) => a.jobs), list = [...r.ais].sort((a, b) => b.jobs - a.jobs);
    return html`<div class="us-share">
      <div class="us-stack" aria-hidden="true">${on.map((a) => Fill(a, colors, slide(`share/${a.id}`, a.jobs / r.total.jobs * 100)))}</div>
      <ul class="us-legend" style=${`--rows:${Math.max(1, list.length - 1)}`}>${list.map((a, i) => html`<li class=${i ? "" : `is-top ${a.share > 99 ? "is-3" : ""}`}>
        <span class="us-pct">${a.jobs && !a.share ? html`<b class="fat">&lt;1</b>` : Num(`pct/${a.id}`, a.share)}<small class="fat">%</small></span>
        <span class="us-key">${Fill(a, colors)}<b class="clamp-1">${a.name}</b></span>
        <span class="us-key-n">${num(a.jobs)} 件</span></li>`)}</ul>
      <div class="us-kpis">
        <div><span>${Num("jobs", r.total.jobs)}件</span><span>做完的事</span></div>
        <div><span>${Num("min", r.total.minutes, t.fmt)}${t.unit}</span><span>bot 做事的時間</span></div>
        ${c.big ? html`<div>${Big(c.big)}<span>${c.small}</span></div>` : null}
      </div>
      ${!c.big && c.text ? html`<p class="t-caption">${c.text}</p>` : null}
    </div>`;
  }

  /* ---------- 建議 ---------- */

  const Tips = (tips, moved) => { const lead = tips.find((t) => t.kind === "move"); return [html`<div class="us-chief"><h2 class="t-h1">${chiefName()}的建議</h2>${ChiefFace({ size: "lg" })}</div>`, moved ? Moved(moved) : null, tips.map((t, i) => (t.kind === "move" ? Move(t, t === lead) : Hint(t, i)))]; };

  /** 主要的建議：一張票券，左邊是誰換給誰，撕下來那截是多撐幾天；下面的存根寫怎麼算的。lead＝最重要的那一個，只有它用主要按鈕 */
  function Move(t, lead) {
    let card;
    const who = (bot, ai, note) => html`<span class="us-who">${BotFace(bot, { size: "lg" })}<b class="clamp-1">${bot.name}</b><span class="us-who-ai">${AiMark(ai)}<span class="clamp-1">${ai.name}</span></span><span class="sr-only">${note}</span></span>`;
    const apply = (e) => {
      try { t.apply(); } catch (err) { shake(e.currentTarget); toast(err.message, { icon: "alert" }); refresh(); return; }
      toast(sp(`「${t.name}」換給${t.to.name}了`), { icon: "swap", action: "復原", onAction: back });
      requestAnimationFrame(() => glint(hosts.tips.querySelector(".us-moved")));
    };
    const days = (d) => (d >= t.len ? "撐得到" : `${d.toFixed(1).replace(".0", "")} 天`), one = (d) => Math.round(d * 10), gain = String((one(t.after) - one(t.before)) / 10);
    return html`<article class="us-tip" aria-label="建議" ref=${(x) => { card = x; }}>
      <div class="ticket pg-lemon"><div>
          <h3 class="t-heading">${t.title}</h3>
          <div class="us-swap">${who(t.fromBot, t.from, "現在做的")}<span class="us-swap-go" aria-hidden="true">${icon("arrow-r")}</span>${who(t.toBot, t.to, "換給它做")}</div>
        </div>
        <div class="stub"><b>多撐</b><span class="fat">${gain}</span><b>天</b></div></div>
      <div class="slip pg-paper">
        <p class="t-title">${t.gain}</p>
        <div class="us-last" style=${`--n:${t.len}`}>
          <span>${t.len === 7 ? "一週" : "一個月"}的量大約撐幾天</span>
          ${[["現在", t.before, "is-now"], ["換過去", t.after, "is-new"]].map(([label, d, c]) => html`<div class="${c} ${t.len === 7 ? "is-week" : ""}"><span>${label}</span><i><i ref=${slide(`last/${t.id}/${c}`, Math.min(100, d / t.len * 100))}></i></i><b>${days(d)}</b></div>`)}
        </div>
        <p class="us-room">${icon("check")}<b>${t.room}</b></p>
        <p>${t.demo ? Demo() : null}${{ look: "現在是照示範數字算的，填上你自己的官方用量才準。", jobs: "件數和時間有一部分是示範的，先當參考。" }[t.demo] || ""}${t.assume}</p>
        <div class="us-acts"><button class="btn btn-ghost" type="button" @click=${() => skip(t, card)}>先不要</button><button class="btn ${lead ? "btn-primary" : "btn-ghost"}" type="button" data-swap @click=${apply}>${icon("swap")}換過去</button></div>
      </div>
    </article>`;
  }
  const back = () => { if (undoMove()) toast("換回來了", { icon: "undo" }); else toast("分工後來又改過，沒辦法直接復原", { icon: "info" }); };
  const skip = (t, card) => {
    const done = () => skipTip(t);
    if (reduced() || !card?.animate) return done();
    card.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(24px) scale(.98)" }], { duration: 220, easing: "cubic-bezier(.22, 1, .36, 1)", fill: "forwards" }).finished.then(done, done);
  };

  /** 剛剛換過去的：看得到換了什麼、可以復原 */
  const Moved = (m) => html`<article class="slip pg-paper us-moved" aria-label="已經換過去">
    <div class="us-moved-t"><h3 class="t-heading">${sp(`「${m.name}」換給${m.toName}的「${m.toBot.name}」做了`)}</h3>${Stamp("換好", { slam: true })}</div>
    <p>${sp(`${m.fromName}大約少用 ${m.cut}%。過幾天再填一次官方數字，就知道實際省多少。`)}</p>
    <div class="us-acts"><button class="btn btn-ghost" type="button" @click=${back}>${icon("undo")}復原</button><button class="btn btn-ghost" type="button" @click=${hideMove}>知道了</button></div>
  </article>`;

  /** 其他的建議：一行講完，最多一個動作 */
  const HINT = {
    ask: ["edit", "填數字", (t) => openLook(t.ai.id)],
    ease: ["calendar", "看排程", () => nav.tab("schedule", { view: "recur" })],
    outside: ["info"], idle: ["coin"],
  };
  function Hint(t, i) {
    const [ic, act, fn] = HINT[t.kind];
    let card;
    return html`<article class="us-hint pg-paper on-desk" aria-label="建議" ref=${(x) => { card = x; }}>
      <div class="us-hint-t">${icon(ic)}<h3 class="t-title">${t.title}</h3><button class="icon-btn is-plain" type="button" aria-label=${`先不要：${t.title}`} @click=${() => skip(t, card)}>${icon("x")}</button></div>
      <p>${t.demo && t.kind !== "ask" ? Demo() : null}${t.text}</p>
      ${act ? html`<button class="btn btn-plain" type="button" @click=${() => fn(t)}>${act}${icon("chev-r")}</button>` : null}
    </article>`;
  }

  /* ---------- 一個 AI 一頁（各自重畫，按到一半不會被換掉） ---------- */

  function Ais(r, colors) {
    const paid = r.ais.filter((a) => a.fee), demo = paid.filter((a) => a.feeDemo).length, blank = r.ais.filter((a) => a.fee === null).length;
    const note = demo && demo < paid.length ? "（含示範）" : blank ? `（${blank} 個沒填）` : "";
    hosts.aiHead.replaceChildren(html`<h2 class="t-h1">每個 AI</h2>`, paid.length ? html`<span class="us-fee"><span>${demo === paid.length ? "示範月費" : "月費"}一共${note}</span>${Yen(r.total.fee, { size: 40 })}</span>` : "");
    const list = r.ais.map((a) => {
      if (!cards.has(a.id)) cards.set(a.id, html`<article class="section us-ai grain" data-ai=${a.id}></article>`);
      const c = cards.get(a.id);
      c.className = `section us-ai grain pg-${aiPage(a.id)}`;
      c.setAttribute("aria-label", a.name);
      paint(c, JSON.stringify([r.key, a, r.trend.map((t) => t.jobs)]), () => AiCard(a, r, colors));
      return c;
    });
    if (list.some((c, i) => hosts.ais.children[i] !== c) || hosts.ais.children.length !== list.length) hosts.ais.replaceChildren(...list);
  }

  function AiCard(a, r, colors) {
    const o = a.look, c = a.change, t = timeOf(a.minutes), edit = r.isNow && !a.gone, most = Math.max(1, ...a.trend);
    const none = a.gone ? "已經拿掉，這是之前做的" : edit ? "填一下官方用量，就知道什麼時候會用完" : "那個月沒有填官方用量";
    const src = !o ? (a.was ? Gone(a) : null) : html`<span class="us-src">${o.demo ? Demo() : null}<span class=${edit ? "is-link" : ""}>${!edit ? "官方用量" : o.demo ? "點一下，換成你看到的數字" : `官方用量・${dayText(o.at)}看的`}</span>${Gone(a)}</span>`;
    const mark = o && !o.past && o.state !== "stale" ? gone(o, clockNow()) : null, left = o && !o.past && o.state !== "stale" ? Math.max(0, dayOf(o.reset) - dayOf(clockNow())) : null;
    const top = [bigName(a.name, { max: 72 }),
      o ? html`<span class="us-ai-use">${Used(Num(`ring/${a.id}`, o.used), o.used > 99)}<span class="us-ai-side">${StateBadge(o)}${left === null ? null : html`<span class="us-left">${left ? html`<b class="fat">${left}</b><span>天後<br>重置</span>` : html`<b class="t-title">今天重置</b>`}</span>`}</span></span>` : null,
      o || edit ? Gauge(o, slide(`bar/${a.id}`, o?.used || 0), mark) : null,
      html`<span class="us-say t-title">${Say(o ? o.text : none)}</span>`, src, !o && edit ? html`<span class="btn btn-ghost">${icon("plus")}填官方用量</span>` : null];
    const money = a.fee === null ? (edit ? html`<button class="btn btn-plain" type="button" @click=${() => openLook(a.id, "fee")}>填月費，算一件多少錢${icon("chev-r")}</button>` : html`<span>沒有填月費</span>`)
      : html`<span>${a.fee === 0 ? "免費的" : [html`<span>${a.feeDemo ? "示範" : ""}月費 ${nt(a.fee)}</span>`, a.perJob ? html`<b>平均一件約 ${perJobText(a.perJob)}</b>` : null]}</span>`;
    return html`
      ${edit ? html`<button class="us-ai-top" type="button" @click=${() => openLook(a.id)}>${top}</button>` : html`<div class="us-ai-top">${top}</div>`}
      <div class="us-kpis">
        <div><span>${Num(`ai/${a.id}`, a.jobs)}件</span><span>做完的事</span></div>
        <div><span>${Num(`aim/${a.id}`, a.minutes, t.fmt)}${t.unit}</span><span>做事的時間</span></div>
        <div>${c.big ? Big(c.big) : html`<span><b class="fat">—</b></span>`}<span>${c.small || (c.dir === "up" ? c.text : "還不能比")}</span></div>
      </div>
      <div class="us-money">${money}
        ${a.trend.some(Boolean) ? html`<span class="us-spark" role="img" aria-label=${`這半年每個月做了 ${a.trend.map(num).join("、")} 件`}>${a.trend.map((n, i) => html`<i class=${r.trend[i].key === r.key ? "is-on" : ""} ref=${slide(`sp/${a.id}/${r.trend[i].key}`, n / most * 100)}></i>`)}</span>` : null}
      </div>
      <button class="us-more" type="button" @click=${() => openTeam(a, r)}>${a.bots.length ? html`<span class="us-more-faces" aria-hidden="true">${a.bots.slice(0, 4).map((b) => BotFace(b, { size: "sm" }))}</span>` : null}<span class="grow">${a.bots.length ? html`<b>${a.team}</b> 個 bot${a.jobs ? "，看誰做最多" : ""}` : "還沒有 bot 用它"}</span>${icon("chev-r", "ic-sm")}</button>`;
  }

  /* ---------- 最忙的 bot（只有一個 AI 的時候，不用每一列都寫是誰家的） ---------- */

  function Bots(r) {
    const list = all ? r.bots : r.bots.slice(0, TOP_BOTS), most = r.bots[0].minutes || 1, a = r.bots[0], t = timeOf(a.minutes);
    return [html`<div class="us-first">
        <h2 class="t-name">最忙的 bot<span>照做事的時間排</span></h2>
        <b class="us-first-name">${a.name}</b>
        <span class="us-first-n">${Num(`top/${a.id}`, a.minutes, t.fmt)}<span><b>${t.unit}</b><br>${num(a.jobs)} 件</span></span>
        ${BotFace(a, { size: "xl", state: "work" })}
      </div>`,
      html`<div class="us-rank pg-paper on-desk">
        <ol>${list.map((b, i) => BotRow(b, most, r, i))}</ol>
        ${r.bots.length > TOP_BOTS ? html`<button class="us-more" type="button" aria-expanded=${String(all)} @click=${() => { all = !all; refresh(); }}><span class="grow">${all ? "收起來" : `看全部 ${r.bots.length} 個`}</span>${icon(all ? "chev-u" : "chev-d", "ic-sm")}</button>` : null}
      </div>`];
  }
  const BotRow = (b, most, r, i) => html`<li class="us-bot">
    <b class="fat us-rank-n">${i + 1}</b>${BotFace(b, { size: "sm" })}
    <span class="us-bot-main"><span class="us-bot-name"><b class="clamp-1">${b.name}</b>${r.ais.length > 1 ? b.ais.map((id) => AiMark(r.ais.find((a) => a.id === id))) : null}${Gone(b)}</span>
      <i class="us-len"><i ref=${slide(`bot/${b.id}`, b.minutes / most * 100)}></i></i></span>
    <span class="us-bot-num"><b>${hoursText(b.minutes)}</b><span>${num(b.jobs)} 件</span></span>
  </li>`;

  /* ---------- 這半年 ---------- */

  function TrendCard(r, colors) {
    const most = Math.max(...r.trend.map((t) => t.jobs), r.total.expect), ticks = ticksOf(most), top = ticks.at(-1), sel = r.trend.find((t) => t.key === picked);
    const names = new Map(r.legend.map((a) => [a.id, a])), say = (t) => t.parts.filter((p) => p.jobs).map((p) => `${names.get(p.ai).name} ${num(p.jobs)}`).join("，");
    return [html`<div class="cx-head"><h2 class="t-h1">這半年</h2><button class="btn btn-plain" type="button" aria-expanded=${String(table)} @click=${() => { table = !table; refresh(); }}>${table ? "看圖" : "看數字"}</button></div>`,
      html`<div class="us-trend">
        ${table ? Table(r) : html`<div class="us-plot">
            <div class="us-grid" aria-hidden="true">${ticks.map((n) => html`<span style=${`--y:${n / top * 100}`}><b class="num">${num(n)}</b></span>`)}</div>
            <div class="us-cols" role="group" aria-label="每個月做了幾件">${r.trend.map((t) => html`<button type="button" class=${t.key === picked ? "is-on" : ""} aria-pressed=${String(t.key === picked)} disabled=${!t.jobs}
              aria-label=${`${t.name} ${num(t.jobs)} 件${t.jobs ? `：${say(t)}` : ""}`} @click=${() => { picked = t.key; refresh(); }}>
              <span class="us-colbox">
                ${t.now && r.total.expect > t.jobs ? html`<i class="us-ghost" style=${`bottom:${t.jobs / top * 100}%;height:${(r.total.expect - t.jobs) / top * 100}%`}></i>` : null}
                <span class="us-col" ref=${slide(`col/${t.key}`, t.jobs / top * 100)}>${t.parts.filter((p) => p.jobs).map((p) => html`<i class="us-fill is-${names.get(p.ai).shape}" style=${`--c:${colors[p.ai]};flex-grow:${p.jobs}`}></i>`)}</span>
              </span><span class="us-col-n">${t.name}</span></button>`)}</div>
          </div>
          <div class="us-read" aria-live="polite">
            <div class="row between g3"><span class="us-read-n"><b>${sel.name}</b>一共<b class="fat">${num(sel.jobs)}</b>件</span>
              ${sel.key === r.key ? null : html`<button class="btn btn-plain" type="button" @click=${() => go(sel.key, { top: true })}>看 ${sel.name}${icon("chev-r")}</button>`}</div>
            ${sel.parts.length < 2 ? null : html`<ul class="us-keys">${sel.parts.map((p) => { const a = names.get(p.ai); return html`<li class="us-key">${Fill(a, colors)}${a.name}${a.gone ? "（已經拿掉）" : ""} <b>${num(p.jobs)}</b></li>`; })}</ul>`}
            ${sel.now && r.total.expect > sel.jobs ? html`<span>虛線是照現在的速度，到月底大約 ${num(r.total.expect)} 件。</span>` : null}
          </div>`}
      </div>`];
  }
  /** 同一張圖的數字版 */
  const Table = (r) => html`<table class="us-table num"><thead><tr><th scope="col"><span class="sr-only">月份</span></th>${r.legend.map((a) => html`<th scope="col">${AiMark(a)}<span>${a.name}</span></th>`)}<th scope="col">一共</th></tr></thead>
    <tbody>${r.trend.map((t) => html`<tr><th scope="row">${t.name}</th>${t.parts.map((p) => html`<td>${num(p.jobs)}</td>`)}<td><b>${num(t.jobs)}</b></td></tr>`)}</tbody></table>`;

  /* ---------- 這些數字怎麼來的 ---------- */

  function Note(r) {
    const { at, on } = usage.get().demo;
    const li = (ic, title, text) => html`<li>${icon(ic)}<span><b>${title}</b>${text}</span></li>`;
    return html`<details class="acc us-note"><summary>這些數字怎麼來的</summary><div>
      <ul>
        ${li("check", "這裡數得到的", "調度台上每一站做完就記一件，記在那時候負責的 bot 和它的 AI 名下。之後換人做，以前的不會變。退回重做的會再記一次，因為它真的又做了一次。")}
        ${li("x", "這裡數不到的", "你自己打開 Claude、ChatGPT、Grok 用掉的。所以這裡的件數，不等於官方算的用量。")}
        ${li("edit", "官方用量要你自己填", "Claude、ChatGPT、Grok Bot 的個人方案，官方說明裡都找不到讓別的 app 讀用量的辦法（2026 年 12 月查的）。去它的用量頁看一眼，填進來就好。")}
        ${li("clock", "什麼時候會用完是估的", "用你填的數字，照這一輪到現在的速度往後推。")}
        ${isLive ? li("info", "為什麼現在是 0", "bot 還沒接上。接上之後，每做完一站就記一件；你填的官方用量和月費會留著。") : li("info", "哪些是示範", `標「示範」的數字是編出來給你看樣子的。調度台現在跑的事情也還是示範，接上你真的 bot 之後，數到的才是真的。${r.counted ? `${r.isNow ? "這個月" : r.name}有 ${num(r.counted)} 件是在這裡一站一站數到的。` : ""}`)}
      </ul>
      ${at ? html`<button class="btn btn-ghost btn-block" type="button" @click=${() => { showDemo(!on); toast(on ? "示範數字收起來了，只留數到的和你填的" : "示範數字放回來了", { icon: "eye" }); }}>${icon("eye")}${on ? "把示範數字收起來" : "放回示範數字"}</button>` : null}
    </div></details>`;
  }
  function toNote() {
    const d = hosts.note.querySelector("details");
    d.open = true;
    reveal(el.scrollEl, d);
  }

  /* ---------- 組起來 ---------- */

  const el = Screen({
    title: "每月 AI 用量",
    pg: "lemon",
    back: true,
    mast: "own",
    className: "us",
    right: html`<button class="icon-btn" type="button" aria-label="這些數字怎麼來的" @click=${() => toNote()}>${icon("info")}</button>`,
    body: html`
      <header class="section us-top pg-lemon grain" data-title ref=${host("top")}></header>
      <div class="section us-page pg-paper" ref=${host("share")}></div>
      <div class="section us-tips pg-cover mat" ref=${host("tips")}></div>
      <section aria-label="每個 AI"><div class="us-band pg-ink" ref=${host("aiHead")}></div><div ref=${host("ais")}></div></section>
      <section class="section us-busy pg-cover mat" aria-label="最忙的 bot" ref=${host("bots")}></section>
      <section class="section us-page pg-paper" aria-label="這半年" ref=${host("trend")}></section>
      <section class="section us-page pg-paper" aria-label="這些數字怎麼來的" ref=${host("note")}></section>`,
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

/** 整數的刻度，三、四條就好 */
function ticksOf(max) {
  const rough = Math.max(max, 3) / 3, p = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= rough && Number.isInteger(x));
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

/* ------------------------------------------------------------------ 面板：這個 AI 的 bot */

function openTeam(a, r) {
  const most = Math.max(1, ...a.bots.map((b) => b.minutes));
  const s = openSheet({
    title: `${a.name}：誰做最多`,
    className: "us-sheet",
    body: a.bots.length ? html`<ol class="us-rank" tabindex="0" aria-label="照做事的時間排">${a.bots.map((b, i) => html`<li class="us-bot">
        <b class="fat us-rank-n">${i + 1}</b>${BotFace(b, { size: "sm" })}
        <span class="us-bot-main"><span class="us-bot-name"><b class="clamp-1">${b.name}</b>${Gone(b)}</span><i class="us-len"><i style=${`--v:${b.minutes / most * 100}`}></i></i>${b.mods.join("、") === b.name ? null : html`<span>${b.mods.length ? b.mods.join("、") : "還沒分工作"}</span>`}</span>
        <span class="us-bot-num"><b>${b.jobs ? hoursText(b.minutes) : "0 件"}</b><span>${b.jobs ? `${num(b.jobs)} 件` : "還沒做事"}</span></span></li>`)}</ol>`
      : html`<p class="t-title">${sp(`還沒有 bot 用${a.name}。到 bot 那一頁，可以把 bot 換到它底下。`)}</p>`,
    foot: a.gone ? null : html`<button class="btn btn-ghost" type="button" @click=${() => { s.close(); nav.tab("bots"); }}>${icon("bot")}去 bot 改分工</button>`,
  });
}

/* ------------------------------------------------------------------ 面板：填官方數字和月費 */

const AGO = ["今天", "昨天", "前天"];

/** 填 %、哪天重置、月費。邊填邊看得到「照這個速度什麼時候用完」。at＝"fee" 直接帶到月費那一格 */
export function openLook(aiId, at = "") {
  const a = monthReport().ais.find((x) => x.id === aiId);
  if (!a || a.gone) return;
  const now = clockNow(), w = whereToLook(a), o = a.look && !a.look.demo ? a.look : null, live = o && o.state !== "stale" ? o : null;      // 過期的數字不幫他填好：要重看一次才對
  const form = { pct: live ? String(w.left ? live.left : live.used) : "", left: w.left, ago: 0, cycle: o?.cycle || w.cycle, days: null, day: null, fee: a.feeDemo || a.fee === null ? "" : String(a.fee) };
  if (live) { if (live.cycle === "week") form.days = Math.round((live.reset - now) / 86400e3); else form.day = new Date(live.reset + 8 * 3600e3).getUTCDate(); }
  const f = {};
  const el = (k) => (x) => { f[k] = x; };
  const read = () => readLook({ ...form, reset: form.cycle === "week" ? (form.days === null ? undefined : nextReset({ in: form.days }, now)) : form.day ? nextReset({ day: form.day }, now) : undefined }, now);

  /** 最上面的大數字、長條和那句話跟著填的變 */
  function preview() {
    let x = null;
    try { x = outlook(read(), now); } catch { /* 還沒填完，先不算 */ }
    const n = x ? x.used : Number(form.pct) >= 0 && Number(form.pct) <= 100 && form.pct !== "" ? Math.round(form.left ? 100 - form.pct : form.pct) : null;
    const look = n === null || Number.isNaN(n) ? null : { used: n, state: x?.state || (n >= 100 ? "full" : n >= 80 ? "near" : "ok") };
    const from = f.ring.__used || 0;
    f.ring.replaceChildren(look ? Used(html`<b class="fat">${look.used}</b>`, look.used > 99) : Used(html`<b class="fat">?</b>`), x ? StateBadge(x) : "",
      Gauge(look, (c) => { c.style.setProperty("--v", from); nextFrame().then(() => c.style.setProperty("--v", look.used)); }, x && x.state !== "stale" ? gone(x, now) : null));
    f.ring.__used = look?.used || 0;
    f.say.replaceChildren(...Say(x ? x.text : look ? "再選哪一天重置，就算得出什麼時候會用完" : "填進來，馬上幫你算什麼時候會用完"));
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
    const Day = (d) => {
      const at = nextReset({ in: d }, now), day = new Date(at + 8 * 3600e3), on = form.days === d;
      return html`<button type="button" class=${on ? "is-on" : ""} aria-pressed=${String(on)} @click=${() => { pick("days", d); Days(); }}>
        <span>${d < 3 ? dayText(at, now) : `週${"日一二三四五六"[day.getUTCDay()]}`}</span><b class="fat">${day.getUTCDate()}</b></button>`;
    };
    f.days.replaceChildren(form.cycle === "week"
      ? html`<div class="us-days" role="group" aria-label="哪一天重置">${Array.from({ length: 7 }, (_, d) => Day(d))}</div>`
      : html`<div class="input-affix"><select class="input select" aria-label="每個月幾號重置" @change=${(e) => pick("day", Number(e.target.value) || null)}><option value="">選幾號</option>
        ${Array.from({ length: 31 }, (_, i) => html`<option value=${i + 1} selected=${form.day === i + 1}>每個月 ${i + 1} 號</option>`)}</select><span class="affix">${icon("chev-d")}</span></div>`);
  }
  const bad = (k, text) => { f[`${k}Field`].classList.add("is-error"); f[`${k}Hint`].textContent = text; shake(f[`${k}Field`]); reveal(f.ring.closest(".sheet-body"), f[`${k}Field`], 12, false); };
  const HINTS = { pct: "", reset: "用量頁上會寫下一次重置是哪一天。", fee: "填了就會算平均每件多少錢。從這個月開始算，不會動到以前的月份。" };
  const ok = (k) => { f[`${k}Field`].classList.remove("is-error"); f[`${k}Hint`].textContent = HINTS[k]; };

  function save() {
    const only = form.pct.trim() === "" && f.fee.value.trim() !== (a.feeDemo || a.fee === null ? "" : String(a.fee));      // 只想改月費也可以
    try { if (!only) read(); } catch (e) { bad(/重置/.test(e.message) ? "reset" : "pct", e.message); return; }
    try { if (!(a.feeDemo && f.fee.value.trim() === "")) saveFee(aiId, f.fee.value, now); } catch (e) { bad("fee", e.message); return; }
    if (!only) saveLook(aiId, { ...form, reset: form.cycle === "week" ? nextReset({ in: form.days }, now) : nextReset({ day: form.day }, now) }, now);
    s.close();
    toast(sp(`${a.name}的${only ? "月費" : "官方用量"}存好了`));
  }

  const s = openSheet({
    title: sp(`${a.name}的官方用量`),
    className: "us-sheet us-look",
    body: html`
      <div class="us-now pg-${aiPage(aiId)} grain"><div class="us-now-n" ref=${el("ring")}></div><p class="us-say t-title" aria-live="polite" ref=${el("say")}></p></div>
      <div class="us-where"><ol>${w.steps.map((x, i) => html`<li>${No(i + 1)}<b>${x}</b></li>`)}</ol>
        <p>${w.look}${w.known ? "選單的名字可能會跟著改版換。" : ""}</p></div>
      <div class="field" ref=${el("pctField")}>
        <div class="us-fhead"><span class="field-label">頁面上寫幾 %</span>${seg("left", [[false, "已經用掉"], [true, "還剩下"]], "那個數字是什麼")}</div>
        <div class="input-affix"><input class="input num" type="text" inputmode="decimal" placeholder="例如 40" aria-label="頁面上寫的百分比" value=${form.pct} @input=${(e) => { form.pct = tidy(e.target, { places: 1, max: 5, last: form.pct }); ok("pct"); preview(); }} ref=${el("pct")}><span class="affix">%</span></div>
        <p class="field-hint" ref=${el("pctHint")}></p></div>
      <div class="field" ref=${el("resetField")}>
        <div class="us-fhead"><span class="field-label">下一次重置</span>${seg("cycle", [["week", "每週一次"], ["month", "每月一次"]], "多久重置一次")}</div>
        <div ref=${el("days")}></div><p class="field-hint" ref=${el("resetHint")}>${HINTS.reset}</p>
        ${Math.abs(now - Date.now()) > 12 * 3600e3 ? html`<p class="field-hint">調度台的示範時間走得比較快，現在是 ${dayText(now, 0)}。照「還有幾天重置」選就對了。</p>` : null}</div>
      <div class="us-fhead"><span class="field-label">哪一天看的</span>${seg("ago", AGO.map((t, i) => [i, t]), "哪一天看的")}</div>
      <div class="field" ref=${el("feeField")}><label for="us-fee">月費（可以不填）</label>
        <div class="input-affix"><input class="input num" id="us-fee" type="text" inputmode="numeric" placeholder="例如 650" value=${form.fee} @input=${(e) => { form.fee = tidy(e.target, { max: 7, last: form.fee }); ok("fee"); }} ref=${el("fee")}><span class="affix">元</span></div>
        <p class="field-hint" ref=${el("feeHint")}>${HINTS.fee}</p></div>`,
    foot: html`<button class="btn btn-primary btn-lg" type="button" @click=${save}>存好</button>`,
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

/** 一張「這個月的 AI 用量」：一句結論，旁邊是那個 AI 用掉幾 %（沒填就寫做了幾件），下面一條佔比。放總覽、bot 頁 */
export function UsageStrip() {
  const el = html`<button class="us-strip" type="button" @click=${() => nav.push("usage")}></button>`;
  return live(el, () => {
    const r = monthReport(), colors = colorsOf(r), demo = r.demo || r.ais.some((a) => a.look?.demo);      // 那句「快用完了」也可能是示範算出來的，要標在看得到的地方
    const hot = r.headline.alert ? r.ais.find((a) => a.id === r.headline.ai)?.look : null;
    el.className = `us-strip on-desk pg-${r.headline.alert ? "lemon" : "paper"}`;
    paint(el, JSON.stringify([r.headline.text, r.total.jobs, hot?.used, demo, r.ais.map((a) => [a.name, a.color, a.shape, a.jobs])]), () => [
      html`<span class="us-strip-main"><span class="us-strip-sub">${r.empty || hot ? "每月 AI 用量" : "這個月做了"}${demo ? Demo("示範數字") : null}</span><b class="us-say">${Say(r.headline.parts)}</b></span>`,
      r.empty ? null : html`<span class="us-strip-n"><b class="fat">${hot ? `${hot.used}%` : num(r.total.jobs)}</b><span>${hot ? "用掉" : "件"}</span></span>`,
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
    const [n, unit] = d.name.split(" ");
    paint(el, JSON.stringify([d.month, d.headline.text, d.lines, d.demo]), () => html`<article class="us-digest slip pg-pink" aria-label=${d.title}>
      <div class="us-digest-top"><b class="fat">${n}</b><span><b>${unit}的</b><b>AI 月報</b></span>${d.demo ? Demo("示範數字") : null}<button class="icon-btn is-plain" type="button" aria-label="看過了，收起來" @click=${close}>${icon("x")}</button></div>
      <h2 class="t-heading">${d.headline.text}</h2>
      ${MiniBar(d.report, colorsOf(d.report))}
      <ul>${d.lines.map((x) => html`<li>${x}</li>`)}</ul>
      <button class="btn btn-ghost" type="button" @click=${() => nav.push("usage", { month: d.month })}>看完整月報${icon("chev-r")}</button>
    </article>`);
  });
}
