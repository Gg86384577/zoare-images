// 調度台 — 等你處理：要你同意的、卡住的，一件一張卡片，寫清楚「同意之後到底會發生什麼」。
// 按一次就算數，不再問「確定嗎」；提示上可以復原。「以後都同意」＝這一種事以後直接做，不再來問。
// 這個檔也放了總覽、任務細節、功能頁會一起用的零件（同意卡、退回面板、清單同步、跟著時間變的小字），所以那幾個畫面會從這裡 import。

import { html, mount, uid } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, md, hm, sp } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, flip } from "../core/motion.js";
import { Stamp, Yen } from "../core/print.js";
import { Shot, pageOf } from "../core/shot.js";
import { openSheet, toast } from "../core/sheet.js";
import { loadCatalog, catalogReady, freshItems, listPools } from "../data/catalog.js";
import { badgeOf, leadText } from "../data/rules.js";
import { desk, clockNow, inbox, plan, getTask, getSkill, approveAll, agreeAlways, reject, rejectText, retry, helpNow, alreadySent, fixesItself, isAuto, isReal } from "../data/console.js";
import { getModule, earliestStart, opensAt, kindsOf, askName } from "../data/dispatch.js";
import { onceHere, spareAis, staysWith } from "../data/work.js";
import { chiefName, getAi } from "../data/crew.js";
import { ChiefFace } from "./botface.js";
import { viewOf, LEVEL, clockText, when, follow, undoable } from "./view.js";
import { FaceOf, whoText } from "./team.js";

const MIN = 60000;
const DAY = 86400000;
const LV = { P1: 1, P2: 2, P3: 3, P4: 4 };

/* ================================================================== 共用小工具 */

/** 字有變才改（沒變就不碰，畫面才不會閃） */
export const setText = (node, text) => { if (node && node.textContent !== text) node.textContent = text; };

/** 那是哪一天：今天／明天／後天／12/25 */
export function dayWord(t, now = clockNow()) {
  const day0 = (x) => new Date(x).setHours(0, 0, 0, 0);
  const n = Math.round((day0(t) - day0(now)) / DAY);
  return n === 0 ? "今天" : n === 1 ? "明天" : n === 2 ? "後天" : n === -1 ? "昨天" : md(t);
}
/** 幾點（不是今天就帶上哪一天）：「23:09」「明天 09:00」 */
export const clockAt = (t, now = clockNow()) => (dayWord(t, now) === "今天" ? hm(t) : `${dayWord(t, now)} ${hm(t)}`);
/** 過了多久：「18 分鐘」「1.5 小時」「3 天」 */
export function howLong(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  if (m < 60) return `${m} 分鐘`;
  if (m < 1440) return `${Math.round(m / 30) / 2} 小時`;
  return `${Math.round(m / 1440)} 天`;
}
/** 現在是不是可以對外發送的時段 */
function inWindow(now) {
  const [from, to] = desk.get().settings.window;
  const h = new Date(now).getHours();
  return h >= from && h < to;
}

/**
 * 一塊內容：資料的「指紋」沒變就不動它，變了才整塊換掉（換的時候不重播進場動畫）。
 * 回傳有沒有換。
 */
export function paint(host, sig, render) {
  if (host.__sig === sig) return false;
  if (host.__sig !== undefined) host.classList.add("no-fx");
  host.__sig = sig;
  mount(host, render());
  return true;
}

/** 把一張要消失的卡片留在原地淡出（先讓出位置，後面的卡片才能滑過來）；剛蓋了「同意」的，等章蓋好再滑走。r、hr＝它和清單原本的位置 */
export const OFF_MS = 860;      // 蓋章＋滑出去一共多久（和 css 的 ap-off 一樣）
function vanish(box, host, r, hr) {
  box.__gone = true;
  steady(host, box.classList.contains("is-agreed") ? OFF_MS : 420);
  Object.assign(box.style, { position: "absolute", left: `${r.left - hr.left + host.scrollLeft}px`, top: `${r.top - hr.top + host.scrollTop}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0" });
  box.classList.add("is-leaving");
  const done = () => box.remove();
  box.addEventListener("animationend", (e) => { if (e.target === box) done(); });       // 紙上的印章也有動畫，只認自己的
  setTimeout(done, box.classList.contains("is-agreed") ? OFF_MS + 80 : 600);
}

/** 剛按掉一張，後面那張會滑到手指底下：等它滑好再收下一下，連點兩下才不會連下一件也一起同意 */
function steady(host, ms) {
  host.__until = Math.max(host.__until || 0, performance.now() + ms);
  if (host.__steady) return;
  host.__steady = true;
  host.addEventListener("click", (e) => { if (performance.now() < host.__until) { e.preventDefault(); e.stopPropagation(); } }, true);
}
/**
 * 把一排卡片同步成最新的資料：還在的留著（內容有變才換）、新來的浮出來、不見的淡出、順序變了就滑過去。
 * host 要有 .cx-list；o＝{ key, sig, render, wrap?, onChange? }
 *   wrap(item) → 包住每張卡的外框；onChange(外框, 新資料, 舊資料) → 內容換掉之後想多做的事（例如讓剛走到的那一站彈一下）
 */
export function syncList(host, items, { key, sig, render, wrap = () => html`<div></div>`, onChange }) {
  const old = new Map([...host.children].filter((c) => !c.__gone).map((c) => [c.dataset.key, c]));
  const keys = new Set(items.map((it) => String(key(it))));
  const born = [];
  const hr = host.getBoundingClientRect();
  const leaving = [...old].filter(([k]) => !keys.has(k)).map(([, box]) => [box, box.getBoundingClientRect()]);     // 先量好位置再動手
  flip([...old.values()], () => {
    for (const [box, r] of leaving) vanish(box, host, r, hr);
    const next = items.map((it) => {
      const k = String(key(it));
      const s = sig(it);
      let box = old.get(k);
      if (!box) {
        box = wrap(it);
        box.dataset.key = k;
        born.push(box);
      }
      if (box.__sig !== s) {
        const before = box.__item;
        mount(box, render(it));
        box.__sig = s;
        if (before) onChange?.(box, it, before);
      }
      box.__item = it;
      return box;
    });
    const alive = (n) => { while (n && n.__gone) n = n.nextElementSibling; return n; };
    let ref = alive(host.firstElementChild);
    for (const box of next) {
      if (box === ref) ref = alive(ref.nextElementSibling);
      else host.insertBefore(box, ref);
    }
  });
  if (host.__synced) {
    for (const box of born) {
      box.classList.add("is-born");
      box.addEventListener("animationend", () => box.classList.remove("is-born"), { once: true });
    }
  }
  host.__synced = true;
}

/**
 * 會跟著時間變的小字，每秒補一下就好，不用重畫整張卡：
 * data-clock 現在幾點｜data-rel 幾分鐘前後｜data-ago 過了多久｜data-eta 預計何時好｜data-now 現在在做什麼
 * data-run 這一站跑到幾成（進度條）｜data-after、data-afterwhy 同意之後會怎樣
 */
export function patchLive(root, now = clockNow()) {
  const each = (name, fn) => { for (const n of root.querySelectorAll(`[data-${name}]`)) fn(n, n.dataset[name]); };
  each("clock", (n) => setText(n, clockText(now)));
  each("rel", (n, v) => setText(n, when(+v, now)));
  each("ago", (n, v) => setText(n, howLong(now - +v)));
  each("eta", (n, v) => setText(n, viewOf(v, now)?.etaText || ""));
  each("now", (n, v) => setText(n, viewOf(v, now)?.nowText || ""));
  if (root.isConnected) each("run", (n, v) => {      // 還沒放上畫面就先不動：等放上去再從 0 長出來
    const [a, b] = v.split(",").map(Number);
    n.style.setProperty("--v", String(Math.round(Math.min(1, Math.max(0, (now - a) / Math.max(1, b - a))) * 100)));
  });
  let asks = null, p = null;
  const after = (v) => {
    asks = asks || inbox();
    p = p || plan();
    const it = asks.find((x) => needKey(x) === v);
    return it ? afterOf(it, now, p) : null;
  };
  each("after", (n, v) => { const a = after(v); if (a) setText(n, a.text); });
  each("afterwhy", (n, v) => { const a = after(v); if (a) { setText(n, a.why); n.hidden = !a.why; } });
}


/** 動態的一列要寫的字：哪一天（今天不寫）、幾點、粗體的開頭、後面那句；task＝點了去看哪件事 */
export function feedOf(f) {
  const [head, ...rest] = String(f.text).split("："), day = dayWord(f.at);
  return { day: day === "今天" ? "" : day, at: hm(f.at), head, rest: rest.join("："), task: f.taskId && getTask(f.taskId) ? f.taskId : "" };
}
/** 動態的一列：幾點、發生什麼事；那件事還在的話點了去看 */
export function FeedRow(f) {
  const x = feedOf(f), open = !!x.task;
  const inner = html`<span class="ov-feed-at num">${x.day ? html`<span>${x.day}</span>` : null}${x.at}</span>
    <span class="grow">${x.rest ? html`<b>${x.head}</b>，${x.rest}` : x.head}</span>${open ? icon("chev-r", "ic-xs") : null}`;
  return open ? html`<button class="ov-feed-row" type="button" @click=${() => nav.push("task", { id: f.taskId })}>${inner}</button>` : html`<div class="ov-feed-row">${inner}</div>`;
}
/** 動態那一列的「指紋」 */
export const feedSig = (f) => `${f.text}|${dayWord(f.at)}|${f.taskId && getTask(f.taskId) ? 1 : 0}`;

/* ================================================================== 同意之後會怎樣 */

export const needKey = (it) => `${it.task.id}/${it.step.id}`;
/** 一張卡的「指紋」：這些有變才需要重畫 */
export const needSig = (it, full = false) => JSON.stringify([it.kind, it.step.state, it.step.module, it.step.gate, it.step.why, it.step.tries, it.step.tried, it.step.draft, it.kind === "stuck" && [fixesItself(), isReal() && spareAis(it.step).length], it.task.title, it.task.priority?.level, shopState, full]);
/** 排順序：要你同意的在前、卡住的在後；同一種裡面越急越前面、等越久越前面 */
export const sortNeeds = (items) => [...items].sort((a, b) =>
  (a.kind === "approve" ? 0 : 1) - (b.kind === "approve" ? 0 : 1)
  || (LV[a.task.priority?.level] || 4) - (LV[b.task.priority?.level] || 4)
  || (a.step.since || a.step.start || 0) - (b.step.since || b.step.start || 0));

/**
 * 同意之後會發生什麼、什麼時候發生。
 * 回傳 { soon: 是不是馬上, start, act: 要做的動作, text: 一句話, why: 為什麼不是馬上 }
 */
export function afterOf({ task, step }, now = clockNow(), p = plan()) {
  const mod = getModule(step.module);
  const act = step.module === "post" ? step.text : step.gate?.text || step.text;
  if (isReal()) {      // 真的有 AI 在做：它來領了才會動。晚上不對外發送、你指定的時間，還是要等
    const ok = { ...step, approved: true }, at = opensAt(ok, now, desk.get().settings.window), wait = at > now;
    const why = !wait ? "" : step.notBefore > now ? "照指定的時間做，時間到才動。" : step.avoid?.length && earliestStart(ok, now) > now ? "你說這個時段不做，時段過了才動。" : `現在是安靜時段，${hm(at)} 才會對外發送。`;
    const once = onceHere(ok, act);
    return { soon: !wait, start: at, act: once, why, text: wait ? `同意後，${clockAt(at, now)} 以後 ${once}。` : `同意後，${once}。` };
  }
  const slot = p.slots.find((x) => x.taskId === task.id && x.stepId === step.id);
  const start = slot ? slot.start : now;
  const soon = start - now < 2 * MIN;
  let why = "";
  if (!soon) {
    if (step.notBefore && step.notBefore > now) why = "照指定的時間做，時間到才動。";
    else if (step.avoid?.length && earliestStart(step, now) > now) why = "你說這個時段不做，時段過了才動。";
    else if (mod?.out && !step.back && !inWindow(now)) why = `現在是安靜時段，${hm(start)} 才會對外發送。`;
    else why = `「${whoText(step)}」前面還有事在排隊。`;
  }
  return { soon, start, act, why, text: soon ? `同意後，馬上${act}。` : `同意後，${clockAt(start, now)} ${act}。` };
}

/** 收不回來的事：收不回來的是什麼 */
const NO_UNDO = [
  [/下單|付款|退款|匯/, "錢付出去、單下了就收不回來"],
  [/群發/, "訊息發出去就收不回來"],
  [/刪/, "刪掉就救不回來"],
  [/原檔/, "檔案傳出去就收不回來"],
];
export const noUndoText = (gate) => (NO_UNDO.find(([re]) => re.test(gate?.text || "")) || [null, "做了就收不回來"])[1];

/** 同意那顆按鈕寫什麼：按下去會發生什麼事，直接寫在上面。一站有好幾種事、或表上沒有的，只寫「同意」 */
const AGREE = { post: "同意發文", quote: "同意傳報價", every: "同意群發", buy: "同意下單", cost: "同意付款", back: "同意退款", raw: "同意傳原檔", erase: "同意刪除" };
export function agreeWord(step) { const ks = kindsOf(step); return (ks.length === 1 && AGREE[ks[0]]) || "同意"; }

/** 為什麼這一站要先問你，怎麼樣就不會再問 */
export function whyAsk(step) {
  const k = step.gate?.skill ? getSkill(step.gate.skill) : null, kinds = `「${kindsOf(step).map(askName).join("、")}」`;
  return `${k ? `照你的技能「${k.name}」，做之前先問你。` : `${kinds}預設先問你。`}按「以後都同意」，${k ? kinds : ""}就不會再來問。`;
}

/* ================================================================== 草稿預覽（示範內容） */

let shopState = catalogReady() ? "ready" : "idle";     // 商品資料：idle 還沒載｜loading｜ready｜failed 載不到（就不配圖）
const waiting = new Set();

/** 草稿預覽要配商品圖：商品資料還沒載就去載，載好（或載不到）再請畫面補畫一次 */
export function needShop(redraw) {
  if (catalogReady()) { shopState = "ready"; return; }
  if (shopState === "failed") return;
  if (redraw) waiting.add(redraw);
  if (shopState === "loading") return;
  shopState = "loading";
  loadCatalog()
    .then(() => { shopState = "ready"; }, () => { shopState = "failed"; })
    .then(() => { for (const fn of [...waiting]) { try { fn(); } catch (err) { console.error(err); } } waiting.clear(); });
}

/** 真的做好的那一份是什麼（正式版） */
const DRAFT = { post: "要發的貼文", copy: "寫好的文案", poster: "做好的圖", blast: "要群發的訊息", quote: "要傳的報價", cs: "要回給客人的", patrol: "要傳給客人的", member: "要傳給會員的", pool: "要下的單", ship: "要寄出的", catalog: "要上架的", vendor: "問到的", code: "要改的地方" };
/**
 * 這一站準備送出去的東西長什麼樣。
 * 示範版：照功能的種類配一份像樣的草稿。正式版：AI 真的做出來的那一份，一個字都不加（沒有就只寫要做什麼）。
 * 回傳 { label, poster?: 商品[], lines: 一行一行的字, facts: [[名稱, 內容]] }
 */
export function draftOf(task, step) {
  if (isReal() && step.draft) {
    const money = /退款/.test(step.gate?.text || "") ? "要退的錢" : /付款|匯/.test(step.gate?.text || "") ? "要付的錢" : "";
    return { label: money || DRAFT[step.module] || "準備好的內容", lines: String(step.draft).trim().split("\n"), facts: step.module === "post" && /^發到/.test(step.text) ? [["發到哪裡", step.text.replace(/^發到\s*/, "")]] : [] };
  }
  if (isReal()) return planned(task, step);
  const fresh = catalogReady() ? freshItems("jp", 3) : [];
  const series = [...new Set(fresh.map((x) => x.series).filter(Boolean))].slice(0, 2).join("、");
  // 現貨標示與交期照商城的規則寫（跟商品頁同一套）
  const stock = fresh[0] ? `・${badgeOf(fresh[0]).text}｜${leadText(fresh[0])}` : "・日本現貨｜廠商湊滿後約 2–3 週";
  const text = `${task.raw || ""}${step.gate?.text || ""}`;
  if (["post", "poster", "copy"].includes(step.module)) {
    return {
      label: step.module === "copy" ? "寫好的文案（草稿）" : "要發的貼文（草稿）", poster: fresh,
      lines: [`本週新品到貨${series ? `｜${series}` : ""}`, ...fresh.slice(0, 2).map((x) => `・${x.name}｜${nt(x.g)}`), stock, "・想要的直接私訊，或到商城下單"],
      facts: step.module === "post" ? [["發到哪裡", step.text.replace(/^發到\s*/, "")]] : [],
    };
  }
  if (step.module === "blast") {
    return {
      label: "要群發的訊息（草稿）",
      lines: ["今天的新品上架囉", `・${series || "三麗鷗、吉伊卡哇"}等 ${Math.max(3, fresh.length)} 款`, stock, "・點連結逛商城，想要的直接下單"],
      facts: [["會收到的人", "問過或買過這些系列的客人"], ["從哪裡發", "LINE 官方帳號"]],
    };
  }
  if (/原檔/.test(text)) return { label: "要傳出去的檔案", lines: [], facts: [["內容", "廠商給的原始檔"], ["傳給誰", "照你交代的對象"]] };
  if (/刪/.test(text)) return { label: "要刪的檔案", lines: [], facts: [["內容", "重複或過期的舊檔"], ["刪之前", "清單會先存一份給你"]] };
  if (/準備(?:付款|退款)$/.test(step.text)) {
    const back = step.text.endsWith("退款");
    return { label: back ? "要退的錢" : "要付的錢", lines: [], facts: [["你交代的", task.title], [back ? "退給誰、退多少" : "付給誰、付多少", "列在這件事的細節裡，看清楚再同意"]] };
  }
  if (step.module === "pool" || /下單|叫貨/.test(text)) {
    const pool = [...listPools()].sort((a, b) => (b.pct || 0) - (a.pct || 0))[0];
    return { label: "要下的單", lines: [], facts: [["哪一組", `${pool?.label || "湊單組 A7"}・已湊滿`], ["訂單金額", pool?.target || "約 NT$30,000"], ["到貨", "廠商出貨後約 2–3 週"]] };
  }
  if (/退款|付款|匯/.test(text)) return { label: "要付的錢", lines: [], facts: [["內容", "對帳後要退或要付的款項"], ["明細", "每一筆都列在這件事的細節裡"]] };
  if (step.module === "quote") {
    return { label: "要傳的報價（草稿）", lines: ["您好，這次詢問的報價整理好了", "・品項與數量照您給的清單", "・金額一律新台幣", "・報價 3 天內有效"], facts: [] };
  }
  return planned(task, step);
}
/** 沒有草稿可以看的：寫要做什麼、上一站做出了什麼 */
function planned(task, step) {
  const i = task.steps.findIndex((x) => x.id === step.id);
  const prev = i > 0 ? task.steps[i - 1] : null;
  return {
    label: "準備做的事", lines: [step.text + (step.note ? `（${step.note}）` : "")],
    facts: prev?.out ? [["上一站", `「${getModule(prev.module)?.name || ""}」${prev.out}`]] : [],
  };
}

/** 宣傳圖草稿：一小頁型錄。big＝整張（直排大標、價格、另外兩款），不然就是一張小的 */
function Poster(d, big) {
  const size = big ? "is-big" : "";
  if (shopState === "idle" || shopState === "loading") return html`<span class="ap-poster skeleton ${size}" role="img" aria-label="宣傳圖載入中"></span>`;
  if (!d.poster.length) return null;
  const [a, ...rest] = d.poster, pg = pageOf(a) === "lemon" ? "pink" : pageOf(a);      // 卡片是黃的，圖就不要也是黃的
  return html`<span class="ap-poster pg-${pg} grain ${size}" role="img" aria-label="宣傳圖草稿">
    <b class="ap-poster-t">本週新品</b>
    <span class="ap-poster-a">${Shot(a, { eager: true })}</span>
    ${big ? html`${rest.slice(0, 2).map((x, i) => html`<span class="ap-poster-s is-${i}">${Shot(x, { eager: true })}</span>`)}${Yen(a.g, { size: 24, cls: "ap-poster-p" })}` : null}
  </span>`;
}

/** 名稱＋內容的小表 */
const Facts = (rows) => (rows.length ? html`<table class="spec ap-spec"><tbody>${rows.map(([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table>` : null);

/** 草稿裡的金額（印得最大的那個）：{ about: 「約 」, n: 30000, rest: 其他那幾行 }；沒有金額＝null */
export function moneyIn(d) {
  const money = d.facts.find(([, v]) => /NT\$[\d,]+/.test(v));
  if (!money) return null;
  const [, about, n] = money[1].match(/^(.*?)NT\$([\d,]+)/);
  return { about, n: Number(n.replace(/,/g, "")), rest: d.facts.filter((x) => x !== money) };
}
/** 大字的一句話：在標點後面、括號前面換行，不要把一個詞切成兩半（一小句比一行還長的，還是會自己斷） */
export const phrases = (text) => (String(text).match(/（[^（）]*）[，。；！？」]*|[^，。；！？（]+[，。；！？」）]*|（/g) || [String(text)]).map((x) => html`<span class="ph">${x}</span>`);
/** 字裡面的網址可以點（圖、檔案、貼文的連結）：開新的分頁 */
export const linked = (text) => String(text).split(/(https?:\/\/[^\s<>"'）」』】]+)/).map((x, i) => (i % 2 ? html`<a class="ap-link" href=${x} target="_blank" rel="noopener noreferrer">${x}</a>` : x));
/** 很長的先收起來一半：按了看全部（決定要不要同意之前，要看得到整份） */
const LONG = 14;
export function Long(rows) {
  if (rows.length <= LONG + 2) return html`<div class="ap-post-t">${rows}</div>`;
  const rest = html`<div class="ap-post-t" hidden>${rows.slice(LONG)}</div>`;
  const btn = html`<button class="btn btn-plain ap-more" type="button" @click=${() => { rest.hidden = false; btn.remove(); }}>看全部，還有 ${rows.length - LONG} 行${icon("chev-d", "ic-xs")}</button>`;
  return html`<div class="ap-long"><div class="ap-post-t">${rows.slice(0, LONG)}</div>${rest}${btn}</div>`;
}

/** 草稿預覽：貼文排成真的貼文、訂單把金額印得最大（full＝全部列出來） */
export function Preview(item, full = false) {
  const d = draftOf(item.task, item.step);
  const label = html`<span class="ap-label">${d.label}</span>`;
  const money = moneyIn(d);
  if (money) {
    return html`<div class="ap-preview">${label}
      <p class="ap-num">${money.about ? html`<b>${money.about}</b>` : null}${Yen(money.n)}</p>
      ${Facts(money.rest.slice(0, full ? 9 : 1))}
    </div>`;
  }
  const lines = full ? d.lines : d.lines.filter((l) => l.trim()).slice(0, 3);
  const text = lines.map((l, i) => html`<span class="${i ? "" : "ap-line1"} ${full ? "" : i ? "clamp-1" : "clamp-2"}">${full ? linked(l) : l}</span>`);
  if (d.poster) {
    return full
      ? html`<div class="ap-preview">${label}
          ${Poster(d, true)}<div class="ap-post-t">${text}</div>
          ${Facts(d.facts)}
        </div>`
      : html`<div class="ap-preview is-side">${Poster(d, false)}<div class="ap-side-t">${label}${text}</div></div>`;
  }
  return html`<div class="ap-preview">${label}
    ${lines.length ? (full ? Long(text) : html`<div class="ap-post-t">${text}</div>`) : null}
    ${Facts(full || !lines.length ? d.facts : [])}
  </div>`;
}

/* ================================================================== 你的決定：同意、退回、再試一次 */

/** 按下去：成功就跳可以復原的提示。回傳有沒有成功（沒成功，畫面把剛蓋的章收回來） */
function press(go) {
  try { go(); return true; } catch (err) { console.error(err); toast("沒有成功，請再試一次", { icon: "alert" }); return false; }
}
/** 同意這一站，馬上開始做 */
export const agree = (item) => press(() => {
  const a = afterOf(item);
  undoable(isReal() ? `已同意，${a.soon ? "" : `${clockAt(a.start)} 以後 `}${a.act}` : a.soon ? `已同意，馬上${a.act}` : `已同意，${clockAt(a.start)} ${a.act}`, approveAll([{ taskId: item.task.id, stepId: item.step.id }]));
});
/** 「以後都同意」：這一件馬上做，以後同一種事直接做、不再問。沒給是哪一站：這件事裡等你的全部 */
export const agreeFromNow = ({ task, step }) => press(() => {
  const got = agreeAlways(task.id, step?.id);
  if (!got) throw new Error("沒有在等你同意的站");
  undoable(`以後「${got.names.join("、")}」都直接做，不再問你${got.more ? `。另外 ${got.more} 件也開始了` : ""}`, got.back);
});

/** 退回時常用的原因（照功能的種類給） */
const REASONS = {
  content: ["文案太長", "圖不夠清楚", "價格要再確認", "語氣再親切一點", "換個時間再發"],
  ops: ["數量要再確認", "金額不對", "先等客人付清", "換一家廠商問問"],
  cs: ["金額要再算一次", "語氣再親切一點", "內容不對"],
  data: ["內容不對", "再確認一次", "先不要做"],
};

/** 退回那個面板要寫的字：退回之後真的會怎樣（重做、記下意見、或先停著）、常用的原因 */
export function backWords({ task, step }) {
  const said = rejectText(task, step.id);
  return { name: { redo: "退回重做", again: "退回重做", drop: "這次不送" }[said.kind] || "退回", body: said.body, reasons: REASONS[getModule(step.module)?.lane] || REASONS.data, hint: `最多 60 個字，${chiefName()}會照著交代下去。` };
}
/** 真的退回，跳一句「退回了，會怎樣」。why＝想改什麼（可以空白） */
export function sendItBack({ task, step }, why = "") {
  const said = rejectText(task, step.id);
  return press(() => { reject(task.id, step.id, why); toast(said.done, { icon: "undo" }); });
}
/** 退回：先說清楚退回之後真的會怎樣，再問原因（可以點常用的，也可以自己寫） */
export function sendBack(item) {
  const { name, body, reasons, hint } = backWords(item);
  const fid = uid("why");
  let input;
  const s = openSheet({
    title: name,
    body: html`<p class="t-body">${body}</p>
      <div class="chips" role="group" aria-label="常用的原因">
        ${reasons.map((r) => html`<button class="chip" type="button" aria-pressed="false" @click=${(e) => {
          const on = !e.currentTarget.classList.contains("is-on");
          for (const c of e.currentTarget.parentElement.children) { c.classList.toggle("is-on", on && c === e.currentTarget); c.setAttribute("aria-pressed", String(on && c === e.currentTarget)); }
          input.value = on ? r : "";
        }}>${r}</button>`)}
      </div>
      <div class="field">
        <label for=${fid}>想改什麼？（可以不寫）</label>
        <textarea class="textarea" id=${fid} maxlength="60" placeholder="例如：標題要寫結單時間" ref=${(x) => { input = x; }}></textarea>
        <span class="field-hint">${hint}</span>
      </div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>先不要</button>
      <button class="btn btn-dark" type="button" @click=${() => { sendItBack(item, input.value); s.close(); }}>${icon("undo")}${name}</button>`,
  });
  return s;
}

/** 卡住的那一站再試一次。more＝你補充的一句話 */
export function tryAgain({ task, step }, more = "") {
  retry(task.id, step.id, more);
  const s = getTask(task.id)?.steps.find((x) => x.id === step.id);
  toast(isReal() ? (more.trim() ? `記下來了，${onceHere(s || step, "接著做")}` : `好，${onceHere(s || step, "再試一次")}`) : `再試一次了，「${whoText(step)}」重新開始`, { icon: "refresh" });
}
/** 領走了沒有回報的：你去看過，其實已經送出去了 */
export function wasSent({ task, step }) { alreadySent(task.id, step.id); toast("好，記成做完了", { icon: "check" }); }
/** 再試之前可以補一句（真的有 AI 在做、不是每天自動做的那種）：面板要寫的字。它缺什麼，補了再試才有用 */
export const againWords = ({ task, step }) => (isReal() && !task.round && !step.lost ? { name: "再試一次", body: `它說：${stuckWhy(step)}`, label: "要補充什麼？（可以不寫）", hint: "最多 200 個字，來做的那個 AI 會看到。密碼不要寫在這裡。", eg: "例如：價格是 NT$320" } : null);
export function askAgain(item) {
  const w = againWords(item);
  if (!w) { tryAgain(item); return null; }
  const fid = uid("more");
  let input;
  const s = openSheet({
    title: w.name,
    body: html`<p class="t-body">${w.body}</p>
      <div class="field"><label for=${fid}>${w.label}</label><textarea class="textarea" id=${fid} maxlength="200" placeholder=${w.eg} ref=${(x) => { input = x; }}></textarea><span class="field-hint">${w.hint}</span></div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>先不要</button>
      <button class="btn btn-dark" type="button" @click=${() => { tryAgain(item, input.value); s.close(); }}>${icon("refresh")}${w.name}</button>`,
  });
  return s;
}
/** 叫別的 bot 來一起解決（平常它們會自己來；在設定關掉的時候，這裡可以單獨叫一次） */
export function callHelp({ task, step }) {
  if (isReal()) {
    const other = spareAis(step);
    if (other.length) helpNow(task.id, step.id);
    toast(other.length ? `請別的 AI 接手了，${other.length > 1 ? "誰先來誰做" : `等 ${other[0].name} 來領`}` : "現在沒有別的 AI 可以接手", { icon: other.length ? "users" : "alert" });
    return;
  }
  const fix = helpNow(task.id, step.id), soon = getTask(task.id)?.steps.find((x) => x.id === step.id)?.soon;
  toast(fix ? (fix.who === step.module ? `「${whoText(step)}」去改了` : `「${whoText(fix.who)}」去幫「${whoText(step)}」了`) : soon ? "大家手上都有事，一有空就去幫" : "現在沒有別的 bot 幫得上忙", { icon: fix || soon ? "users" : "alert" });
}
/** 卡住的下面那行小字：誰來幫過了、接下來可以怎麼做 */
export function stuckTip(step, round = 0) {
  if (isReal()) return realTip(step, round);
  const who = [...new Set((step.tries || []).filter((id) => id !== step.module))].map((id) => `「${whoText(id)}」`).join("");
  if (desk.get().modulesOn[step.module] === false) return `「${getModule(step.module)?.name}」關著。打開它，或換別的 bot 做。`;
  if (who) return `${who}來幫過了，還是不行，要你看一下。`;
  return fixesItself() ? "沒有別的 bot 幫得上忙，要你看一下。" : "叫別的 AI 來一起看，或換別的 bot 做。";
}
/** 真的有 AI 在做的：哪幾家試過了、還有沒有人可以接手、現在你可以做什麼 */
function realTip(step, round) {
  const names = (step.tried || []).map((id) => getAi(id)?.name).filter(Boolean), other = spareAis(step);
  if (desk.get().modulesOn[step.module] === false) return `「${getModule(step.module)?.name}」關著。打開它，或換別的 bot 做。`;
  if (step.lost) return "先去看一下送出去了沒：送了按「已經送了」，沒有送再按「再試一次」。";
  if (round) return "今天先不做這一件了。處理好按「再試一次」，它就會再來。";
  if (!other.length) return sp(`${staysWith(step) || (names.length > 1 ? `${names.join("、")} 都試過了` : `${names[0] || "它"} 試過了，沒有別的 AI 可以接手`)}。補上它缺的，再試一次。`);
  return sp(`${names.length ? `${names.join("、")} 試過了。` : ""}補上它缺的再試一次，或叫別的 AI 接手。`);
}
/** 要不要放「叫 bot 解決」：平常它們自己會來，關掉的時候才要按；真的有 AI 在做的，還要有別家可以接手 */
export const canCall = (item) => (isReal() ? !item.task.round && spareAis(item.step).length > 0 : !fixesItself());
/** 卡住的那幾顆按鈕。first＝最左邊那一顆（看細節、改派） */
export const StuckActs = (item, first) => (item.step.lost
  ? html`${first}<button class="btn btn-soft" type="button" @click=${() => askAgain(item)}>再試一次</button><button class="btn btn-dark" type="button" @click=${() => wasSent(item)}>已經送了</button>`
  : !canCall(item)
  ? html`${first}<button class="btn btn-dark" type="button" @click=${() => askAgain(item)}>再試一次</button>`
  : html`${first}<button class="btn btn-soft" type="button" @click=${() => askAgain(item)}>再試一次</button><button class="btn btn-dark" type="button" @click=${() => callHelp(item)}>叫 bot 解決</button>`);

/* ================================================================== 一張等你處理的卡片 */

/** 要你同意的那一站：草稿預覽＋同意後會怎樣＋收不回來的提醒（總覽、等你處理、任務頁都用這一塊） */
export function AskBody(item, { full = false } = {}) {
  const id = needKey(item);
  const a = afterOf(item);
  return html`${Preview(item, full)}
    <div class="ap-then">
      <p class="ap-after">${icon("arrow-r", "ic-sm")}<span><b data-after=${id}>${a.text}</b><span class="ap-why" data-afterwhy=${id} hidden=${!a.why}>${a.why}</span></span></p>
      ${item.step.gate?.hard ? html`<p class="ap-lock">${icon("alert", "ic-sm")}<span>${noUndoText(item.step.gate)}</span></p>` : null}
      ${full ? html`<p class="ap-ask-why">${whyAsk(item.step)}</p>` : null}
    </div>`;
}

/** 在一張卡片上蓋「同意」。回傳把章拿掉的函式（沒有同意成功時用） */
export function stampOn(sheet) {
  const mark = Stamp("同意", { size: "lg", slam: true, tilt: -12 });
  mark.classList.add("ap-stamp");
  sheet.append(mark);
  return () => mark.remove();
}

/** 「退回／以後都同意／同意」三顆按鈕。before() 是同意那一下要放的動畫，可以回傳一個「沒成功就收回來」的函式 */
export function AskActs(item, { before } = {}) {
  const tap = (go) => () => { const lift = before?.(); if (!go(item)) lift?.(); };
  return html`<button class="btn btn-ghost" type="button" @click=${() => sendBack(item)}>退回</button>
    <button class="btn btn-soft" type="button" @click=${tap(agreeFromNow)}>以後都同意</button>
    <button class="btn btn-dark" type="button" @click=${tap(agree)}>${agreeWord(item.step)}</button>`;
}

/** 從什麼時候開始等（卡住）的 */
const sinceOf = ({ step, kind }) => (kind === "stuck" ? step.start : step.since);
/** 卡片最上面那行小字：多急、等了多久；say＝旁白多唸的 */
export function needHead(item, now = clockNow()) {
  const stuck = item.kind === "stuck", since = sinceOf(item);
  return { level: (LEVEL[item.task.priority?.level] || LEVEL.P4).label, word: stuck ? "卡住" : "等你", ago: since ? howLong(now - since) : "", say: `「${whoText(item.step)}」${stuck ? "卡住了" : "要你同意"}，看細節` };
}
/** 卡在哪裡 */
export const stuckWhy = (step) => step.why || "這一站需要你看一下";

/**
 * 一張「等你處理」的卡片：淡黃＝等你同意，淡紅＝卡住。item＝inbox() 的一筆 { task, step, kind: "approve" | "stuck", module }
 *   full   — 等你處理頁用的完整版（草稿全部列出來、多一句為什麼問你）
 *   before(卡片) — 同意的那一下想多做的事（章一定會蓋）
 */
export function NeedCard(item, { full = false, before } = {}) {
  const { task, step, kind } = item;
  const now = clockNow();
  const stuck = kind === "stuck";
  const since = sinceOf(item);
  const head = needHead(item, now);
  const card = html`<article class="ap-card ${stuck ? "pg-alt" : "pg-lemon"} ${full ? "is-full" : ""}">
      <button class="ap-title" type="button" @click=${() => nav.push("task", { id: task.id })}>
        ${FaceOf(step, { state: stuck ? "stuck" : "wait", size: "" })}
        <span class="ap-head">
          <b class="ap-name clamp-2">${task.title}</b>
          <span class="ap-meta">${head.level}・${head.word} ${since ? html`<span data-ago=${since}>${head.ago}</span>` : null}了<span class="sr-only">，${head.say}</span></span>
        </span>
      </button>
      ${stuck
        ? html`<div class="ap-stuck"><span class="ap-label">卡在這裡</span><p class="ap-reason">${phrases(stuckWhy(step))}</p>
            <p class="ap-stuck-tip">${stuckTip(step, task.round)}</p></div>`
        : AskBody(item, { full })}
      <footer class="ap-acts">
        ${stuck
          ? StuckActs(item, html`<button class="btn btn-ghost" type="button" @click=${() => nav.push("task", { id: task.id })}>看細節</button>`)
          : AskActs(item, { before: () => {
            const lift = stampOn(card), box = card.parentElement;
            box?.classList.add("is-agreed");
            before?.(card);
            return () => { lift(); box?.classList.remove("is-agreed"); };
          } })}
      </footer>
  </article>`;
  return card;
}

/* ================================================================== 畫面：等你處理 */

let only = "all";       // 只看哪一種：all 全部｜approve 要你同意｜stuck 卡住了

/** 全部同意：畫面上等你的每一件一次同意，提示上可以復原 */
export const agreeAll = () => press(() => {
  const asks = sortNeeds(inbox()).filter((x) => x.kind === "approve");
  undoable(`已同意 ${asks.length} 件，${isReal() ? "AI 來領就做" : `${chiefName()}接手了`}`, approveAll(asks.map((x) => ({ taskId: x.task.id, stepId: x.step.id }))));
});

/** 三格：[代號, 樣式, 名字] */
export const KINDS = [["all", "", "全部"], ["approve", "is-need", "要同意"], ["stuck", "is-stuck", "卡住了"]];
/** 這一頁現在要寫什麼：只看哪一種（那一種沒有了就看全部）、三格各幾件、哪幾件、每一句話 */
export function inboxOf(want = "all") {
  const all = sortNeeds(inbox()), asks = all.filter((x) => x.kind === "approve"), stucks = all.filter((x) => x.kind === "stuck");
  const only = (want === "approve" && !asks.length) || (want === "stuck" && !stucks.length) ? "all" : want;
  const hardN = asks.filter((x) => x.step.gate?.hard).length;
  return {
    only, all, asks, stucks, items: only === "approve" ? asks : only === "stuck" ? stucks : all,
    sub: asks.length ? (isAuto() ? "這幾件，是你說過要先問的。" : "按「以後都同意」，同一種事就不會再來問你。") : isAuto() ? "「自動執行」開著，事情都直接做，不會來問你。" : `有需要你決定的事，${chiefName()}才會來找你。`,
    empty: isAuto() ? "做了什麼、怎麼解決的，樹狀圖和設定裡都看得到。" : "同意過的事，可以到樹狀圖看它走到哪一站。",
    tip: !!asks.length && !isAuto(),
    sum: hardN ? `其中 ${hardN} 件做了收不回來` : isReal() ? "同意後，AI 來領就做" : `同意後${chiefName()}馬上接手`, go: `全部同意（${asks.length} 件）`,
  };
}

export default function InboxScreen({ params }) {
  if (params.only) { only = params.only; delete params.only; }    // 從總覽點「等你／卡住」進來：先只看那一種
  let subEl, tiles, list, empty, emptySay, tip, sumEl, allBtn;

  function draw() {
    const now = inboxOf(only), { all, asks, stucks, items } = now;
    only = now.only;

    // 大標下面三格：各有幾件，點了只看那一種
    if (paint(tiles, JSON.stringify([only, asks.length, stucks.length]), () => KINDS.map(([id, cls, label]) => {
      const n = id === "approve" ? asks.length : id === "stuck" ? stucks.length : all.length;
      return html`<button class="${cls} ${only === id ? "is-on" : ""}" type="button" disabled=${!n} aria-pressed=${String(only === id)} @click=${() => { only = id; draw(); }}><b class="fat">${n}</b><span>${label}</span></button>`;
    })) && list.__synced) for (const b of tiles.querySelectorAll(".is-on .fat")) bump(b);
    tiles.hidden = !all.length;
    setText(subEl, now.sub);
    syncList(list, items, {
      key: needKey,
      sig: (it) => needSig(it, true),
      render: (it) => NeedCard(it, { full: true }),
    });
    empty.hidden = items.length > 0;
    setText(emptySay, now.empty);
    tip.hidden = !now.tip;
    const bar = el.querySelector(".cta-bar");
    bar.hidden = !asks.length;
    el.classList.toggle("has-cta", asks.length > 0);
    setText(sumEl, now.sum);
    setText(allBtn.lastChild, now.go);
    patchLive(el);
  }

  const el = Screen({
    title: "等你處理",
    back: true,
    className: "ib",
    sub: html`<span ref=${(x) => { subEl = x; }}></span>`,
    mast: html`<div class="cx-nums" role="group" aria-label="只看某一種" ref=${(x) => { tiles = x; }}></div>`,
    cta: html`<span class="cta-sum t-caption" ref=${(x) => { sumEl = x; }}></span>
      <button class="btn btn-ghost" type="button" ref=${(x) => { allBtn = x; }} @click=${agreeAll}><span></span></button>`,
    body: html`
      <div class="ib-desk">
        <div class="cx-list ib-list fx-stagger" ref=${(x) => { list = x; }}></div>
        <div class="list ib-tip" hidden ref=${(x) => { tip = x; }}><button class="list-row" type="button" @click=${() => nav.push("cset")}>${icon("bolt")}<span class="col grow"><b class="t-title">不想一件一件按？</b><span class="t-caption t-2">到設定打開「自動執行」，全部直接做</span></span>${icon("chev-r", "ic-sm chev")}</button></div>
        <div class="ib-empty" hidden ref=${(x) => { empty = x; }}>
          ${ChiefFace({ state: "idle", size: "xl" })}
          <p class="t-h1">都處理完了</p>
          <p class="t-body t-2" ref=${(x) => { emptySay = x; }}></p>
          <button class="btn btn-primary" type="button" @click=${() => nav.tab("tree")}>看樹狀圖</button>
        </div>
      </div>`,
  });

  needShop(() => { if (el.isConnected) draw(); });
  draw();
  let settle = 0;
  el.onShow = () => {
    settle = setTimeout(() => { for (const h of el.querySelectorAll(".fx-stagger")) h.classList.remove("fx-stagger"); }, 900);
  };
  el.onDestroy = () => clearTimeout(settle);
  return follow(el, { onClock: () => patchLive(el) }, draw);
}
