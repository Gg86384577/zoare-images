// 調度台 — 等你處理：要你同意的、卡住的，一件一張報表紙攤在桌上，寫清楚「同意之後到底會發生什麼」。
// 這個檔也放了總覽、任務細節、功能頁會一起用的零件（同意卡、退回面板、不能反悔的再確認、
// 清單同步、跟著時間變的小字），所以那幾個畫面會從這裡 import。

import { html, mount, uid } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, md, hm } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { bump, flip } from "../core/motion.js";
import { Binder, Stamp, Yen } from "../core/print.js";
import { Shot, pageOf } from "../core/shot.js";
import { openSheet, toast } from "../core/sheet.js";
import { loadCatalog, catalogReady, freshItems, listPools } from "../data/catalog.js";
import { badgeOf, leadText } from "../data/rules.js";
import { desk, clockNow, inbox, plan, getSkill, approve, reject, rejectText, retry } from "../data/console.js";
import { getModule, earliestStart } from "../data/dispatch.js";
import { chiefName } from "../data/crew.js";
import { ChiefFace } from "./botface.js";
import { viewOf, LEVEL, clockText, when, follow } from "./view.js";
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

/** 把一張要消失的卡片留在原地淡出（先讓出位置，後面的卡片才能滑過來）；剛蓋了「同意」的，等章蓋好再滑出桌面。r、hr＝它和清單原本的位置 */
export const OFF_MS = 860;      // 蓋章＋滑出去一共多久（和 css 的 ap-off 一樣）
function vanish(box, host, r, hr) {
  box.__gone = true;
  Object.assign(box.style, { position: "absolute", left: `${r.left - hr.left + host.scrollLeft}px`, top: `${r.top - hr.top + host.scrollTop}px`, width: `${r.width}px`, height: `${r.height}px`, margin: "0" });
  box.classList.add("is-leaving");
  const done = () => box.remove();
  box.addEventListener("animationend", (e) => { if (e.target === box) done(); });       // 紙上的印章也有動畫，只認自己的
  setTimeout(done, box.classList.contains("is-agreed") ? OFF_MS + 80 : 600);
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

/** 大標題現在由 Screen() 自己做，這個留給還沒改完的畫面（什麼都不做） */
export const largeTitle = (el) => el;

/* ================================================================== 同意之後會怎樣 */

export const needKey = (it) => `${it.task.id}/${it.step.id}`;
/** 一張卡的「指紋」：這些有變才需要重畫 */
export const needSig = (it, full = false) => JSON.stringify([it.kind, it.step.state, it.step.module, it.step.gate, it.step.why, it.task.title, it.task.priority?.level, shopState, full]);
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
  const slot = p.slots.find((x) => x.taskId === task.id && x.stepId === step.id);
  const start = slot ? slot.start : now;
  const soon = start - now < 2 * MIN;
  let why = "";
  if (!soon) {
    if (step.notBefore && step.notBefore > now) why = "照指定的時間做，時間到才動。";
    else if (step.avoid?.length && earliestStart(step, now) > now) why = "你說這個時段不做，時段過了才動。";
    else if (mod?.out && !inWindow(now)) why = `現在是安靜時段，${hm(start)} 才會對外發送。`;
    else why = `「${whoText(step.module)}」前面還有事在排隊。`;
  }
  return { soon, start, act, why, text: soon ? `同意後，馬上${act}。` : `同意後，${clockAt(start, now)} ${act}。` };
}

/** 不能反悔的事：收不回來的是什麼 */
const NO_UNDO = [
  [/下單|付款|退款|匯/, "錢付出去、單下了就收不回來"],
  [/群發/, "訊息發出去就收不回來"],
  [/刪/, "刪掉就救不回來"],
  [/原檔/, "檔案傳出去就收不回來"],
];
export const noUndoText = (gate) => (NO_UNDO.find(([re]) => re.test(gate?.text || "")) || [null, "做了就收不回來"])[1];

/** 為什麼這一站要先問你 */
function whyAsk(step) {
  if (step.gate?.hard) return "不能反悔的事，不管有什麼技能，都一定先問你。";
  if (step.gate?.skill) {
    const k = getSkill(step.gate.skill);
    return k ? `照你的技能「${k.name}」，做之前先問你。` : "照你的技能，做之前先問你。";
  }
  return `「${getModule(step.module)?.name || "這一站"}」會把東西送到外面，預設先問你；想省掉可以交代「以後都直接做」。`;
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

/**
 * 這一站準備送出去的東西長什麼樣。
 * 示範版：照功能的種類配一份像樣的草稿；接上正式的 bot 後，換成它真正做出來的內容。
 * 回傳 { label, poster?: 商品[], lines: 一行一行的字, facts: [[名稱, 內容]] }
 */
function draftOf(task, step) {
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
  const [a, ...rest] = d.poster, pg = pageOf(a) === "lemon" ? "pink" : pageOf(a);      // 底下那張紙是黃的，圖就不要也是黃的
  return html`<span class="ap-poster pg-${pg} grain ${size}" role="img" aria-label="宣傳圖草稿">
    <b class="ap-poster-t">本週新品</b>
    <span class="ap-poster-a">${Shot(a, { eager: true })}</span>
    ${big ? html`${rest.slice(0, 2).map((x, i) => html`<span class="ap-poster-s is-${i}">${Shot(x, { eager: true })}</span>`)}${Yen(a.g, { size: 62, cls: "ap-poster-p" })}` : null}
  </span>`;
}

/** 名稱＋內容的小表 */
const Facts = (rows) => (rows.length ? html`<table class="spec ap-spec"><tbody>${rows.map(([k, v]) => html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table>` : null);

/** 草稿預覽：貼文排成真的貼文、訂單把金額印得最大（full＝全部列出來） */
export function Preview(item, full = false) {
  const d = draftOf(item.task, item.step);
  const label = html`<b class="t-over">${d.label}</b>`;
  const money = d.facts.find(([, v]) => /NT\$[\d,]+/.test(v));
  if (money) {
    const [, about, n] = money[1].match(/^(.*?)NT\$([\d,]+)/);
    return html`<div class="ap-preview"><p class="ap-money">${label}<b>${money[0]}</b></p>
      <p class="ap-num">${about ? html`<b>${about}</b>` : null}${Yen(Number(n.replace(/,/g, "")))}</p>
      ${Facts(d.facts.filter((x) => x !== money).slice(0, full ? 9 : 1))}
    </div>`;
  }
  const lines = full ? d.lines : d.lines.slice(0, 3);
  const text = lines.map((l, i) => html`<span class="${i ? "" : "ap-line1"} ${full ? "" : i ? "clamp-1" : "clamp-2"}">${l}</span>`);
  if (d.poster) {
    return full
      ? html`<div class="ap-preview">${label}
          <div class="ap-post pg-paper">${Poster(d, true)}<div class="ap-post-t">${text}</div></div>
          ${Facts(d.facts)}
        </div>`
      : html`<div class="ap-preview is-side">${Poster(d, false)}<div class="ap-side-t">${label}${text}</div></div>`;
  }
  return html`<div class="ap-preview">${label}
    ${lines.length ? html`<div class="${full && lines.length > 1 ? "ap-post pg-paper" : ""}"><div class="ap-post-t">${text}</div></div>` : null}
    ${Facts(full || !lines.length ? d.facts : [])}
  </div>`;
}

/* ================================================================== 你的決定：同意、退回、再試一次 */

/** 問一句「確定嗎」。回傳 Promise（true＝確定）。調度台的確認都用這個：確定鍵是深色的，不搶「交代」的主色 */
export function sure({ title, text, yes = "確定", no = "先不要" }) {
  return new Promise((resolve) => {
    let ok = false;
    const s = openSheet({
      title,
      body: html`<p class="t-body">${text}</p>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>${no}</button>
        <button class="btn btn-dark" type="button" @click=${() => { ok = true; s.close(); }}>${yes}</button>`,
      onClose: () => resolve(ok),
    });
  });
}

/** 不能反悔的事：同意前再確認一次，把會發生什麼一件一件列出來。回傳 Promise（true＝確定同意） */
export function confirmNoUndo(items) {
  return new Promise((resolve) => {
    let ok = false;
    const s = openSheet({
      title: items.length > 1 ? `這 ${items.length} 件不能反悔` : "這個不能反悔",
      body: html`<p class="t-body">同意之後就收不回來。看清楚再決定：</p>
        <ul class="ap-sures">${items.map((it) => html`<li class="ap-sure">
          ${FaceOf(it.step.module, { state: "wait", size: "" })}
          <div class="col grow g2">
            <b class="t-title">${it.step.gate?.text || it.step.text}</b>
            <span class="t-name">${it.task.title}</span>
            ${Facts(draftOf(it.task, it.step).facts.slice(0, 2))}
            <span class="ap-sure-note">${icon("lock", "ic-xs")}${noUndoText(it.step.gate)}</span>
          </div>
        </li>`)}</ul>`,
      foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>先不要</button>
        <button class="btn btn-dark" type="button" @click=${() => { ok = true; s.close(); }}>確定同意</button>`,
      onClose: () => resolve(ok),
    });
  });
}

/** 同意這一站。不能反悔的會先再問一次。before() 在真的同意前呼叫（給畫面蓋章用） */
export async function agree(item, { before } = {}) {
  const { task, step } = item;
  if (step.gate?.hard && !(await confirmNoUndo([item]))) return false;
  const a = afterOf(item);
  before?.();
  try {
    approve(task.id, step.id);
  } catch (err) {
    console.error(err);
    toast("沒有成功，請再試一次", { icon: "alert" });
    return false;
  }
  toast(a.soon ? `已同意，馬上${a.act}` : `已同意，${clockAt(a.start)} ${a.act}`);
  return true;
}

/** 退回時常用的原因（照功能的種類給） */
const REASONS = {
  content: ["文案太長", "圖不夠清楚", "價格要再確認", "語氣再親切一點", "換個時間再發"],
  ops: ["數量要再確認", "金額不對", "先等客人付清", "換一家廠商問問"],
  cs: ["金額要再算一次", "語氣再親切一點", "內容不對"],
  data: ["內容不對", "再確認一次", "先不要做"],
};

/** 退回：先說清楚退回之後真的會怎樣（重做、記下意見、或先停著），再問原因（可以點常用的，也可以自己寫） */
export function sendBack(item) {
  const { task, step } = item;
  const said = rejectText(task, step.id);
  const name = said.kind === "redo" ? "退回重做" : "退回";
  const fid = uid("why");
  let input;
  const s = openSheet({
    title: name,
    body: html`<p class="t-body">${said.body}</p>
      <div class="chips" role="group" aria-label="常用的原因">
        ${(REASONS[getModule(step.module)?.lane] || REASONS.data).map((r) => html`<button class="chip" type="button" aria-pressed="false" @click=${(e) => {
          const on = !e.currentTarget.classList.contains("is-on");
          for (const c of e.currentTarget.parentElement.children) { c.classList.toggle("is-on", on && c === e.currentTarget); c.setAttribute("aria-pressed", String(on && c === e.currentTarget)); }
          input.value = on ? r : "";
        }}>${r}</button>`)}
      </div>
      <div class="field">
        <label for=${fid}>想改什麼？（可以不寫）</label>
        <textarea class="textarea" id=${fid} maxlength="60" placeholder="例如：標題要寫結單時間" ref=${(x) => { input = x; }}></textarea>
        <span class="field-hint">最多 60 個字，${chiefName()}會照著交代下去。</span>
      </div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>先不要</button>
      <button class="btn btn-dark" type="button" @click=${() => {
        try {
          reject(task.id, step.id, input.value);
          toast(said.done, { icon: "undo" });
        } catch (err) {
          console.error(err);
          toast("沒有成功，請再試一次", { icon: "alert" });
        }
        s.close();
      }}>${icon("undo")}${name}</button>`,
  });
  return s;
}

/** 卡住的那一站再試一次 */
export function tryAgain({ task, step }) {
  retry(task.id, step.id);
  toast(`再試一次了，「${whoText(step.module)}」重新開始`, { icon: "refresh" });
}

/* ================================================================== 一張等你處理的報表紙 */

/** 要你同意的那一站：草稿預覽＋同意後會怎樣＋不能反悔的提醒（總覽、等你處理、任務頁都用這一塊） */
export function AskBody(item, { full = false } = {}) {
  const id = needKey(item);
  const a = afterOf(item);
  return html`${Preview(item, full)}
    <div class="ap-then">
      <p class="ap-after">${icon("arrow-r", "ic-sm")}<span><b data-after=${id}>${a.text}</b><span class="ap-why" data-afterwhy=${id} hidden=${!a.why}>${a.why}</span></span></p>
      ${item.step.gate?.hard ? html`<p class="ap-lock">${icon("lock", "ic-sm")}<span><b>這個不能反悔</b>：${noUndoText(item.step.gate)}</span></p>` : null}
      ${full ? html`<p class="ap-ask-why">${whyAsk(item.step)}</p>` : null}
    </div>`;
}

/** 在一張紙上蓋「同意」。回傳把章拿掉的函式（沒有同意成功時用） */
export function stampOn(sheet) {
  const mark = Stamp("同意", { size: "lg", slam: true, tilt: -12 });
  mark.classList.add("ap-stamp");
  sheet.append(mark);
  return () => mark.remove();
}

/** 「退回／同意」兩顆按鈕。before() 是同意那一下要放的動畫，可以回傳一個「沒成功就收回來」的函式 */
export function AskActs(item, { before } = {}) {
  let undo;
  return html`<button class="btn btn-ghost" type="button" @click=${() => sendBack(item)}>退回</button>
    <button class="btn btn-dark" type="button" @click=${async () => { if (!(await agree(item, { before: () => { undo = before?.(); } }))) undo?.(); }}>同意</button>`;
}

/**
 * 一張「等你處理」的紙：黃的夾著長尾夾＝等你同意，紅的＝卡住。item＝inbox() 的一筆 { task, step, kind: "approve" | "stuck", module }
 *   full   — 等你處理頁用的完整版（草稿全部列出來、多一句為什麼問你）
 *   before(卡片) — 同意的那一下想多做的事（章一定會蓋）
 */
export function NeedCard(item, { full = false, before } = {}) {
  const { task, step, kind } = item;
  const now = clockNow();
  const stuck = kind === "stuck";
  const since = stuck ? step.start : step.since;
  const card = html`<article class="ap-card form on-desk ${stuck ? "pg-alt is-stuck" : "pg-lemon is-ask"} ${full ? "is-full" : ""}"><span class="form-p"></span>
    ${stuck ? null : Binder("left:24px;top:-22px")}
    <div class="ap-in">
      <button class="ap-title" type="button" aria-label=${`看這件事的細節：${task.title}`} @click=${() => nav.push("task", { id: task.id })}>
        ${FaceOf(step.module, { state: stuck ? "stuck" : "wait", size: "" })}
        <span class="ap-head">
          <span class="ap-meta"><b>${(LEVEL[task.priority?.level] || LEVEL.P4).label}</b>${since ? html`<span>${stuck ? "卡了 " : "等了 "}<span data-ago=${since}>${howLong(now - since)}</span></span>` : null}</span>
          <b class="ap-name clamp-2">${task.title}</b>
          <span class="ap-kind">「${whoText(step.module)}」${stuck ? "卡住了" : "要你同意"}</span>
        </span>
      </button>
      ${stuck
        ? html`<div class="ap-stuck"><b class="t-over">卡在這裡</b><p class="ap-reason">${step.why || "這一站需要你看一下"}</p>
            <p class="ap-stuck-tip">可以再試一次；還是不行，就到細節裡換別的 bot 做。</p></div>`
        : AskBody(item, { full })}
      <footer class="ap-acts">
        ${stuck
          ? html`<button class="btn btn-ghost" type="button" @click=${() => nav.push("task", { id: task.id })}>看細節</button>
              <button class="btn btn-dark" type="button" @click=${() => tryAgain(item)}>再試一次</button>`
          : AskActs(item, { before: () => {
            const lift = stampOn(card), box = card.parentElement;
            box?.classList.add("is-agreed");
            before?.(card);
            return () => { lift(); box?.classList.remove("is-agreed"); };
          } })}
      </footer>
    </div>
  </article>`;
  return card;
}

/* ================================================================== 畫面：等你處理 */

let only = "all";       // 只看哪一種：all 全部｜approve 要你同意｜stuck 卡住了

/** 全部同意：可以直接同意的一起同意；不能反悔的要一件一件打開，而且送出前再確認一次 */
function approveAll() {
  const asks = sortNeeds(inbox()).filter((x) => x.kind === "approve");
  const soft = asks.filter((x) => !x.step.gate?.hard);
  const hard = asks.filter((x) => x.step.gate?.hard);
  const picked = new Set();
  let btn;
  const sync = () => { const n = soft.length + picked.size; btn.textContent = `同意這 ${n} 件`; btn.disabled = !n; };
  const row = (it, tail) => html`<li class="list-row">
    ${FaceOf(it.step.module, { state: "wait" })}
    <span class="col grow">
      <span class="t-name clamp-1">${it.task.title}</span>
      <span class="t-caption">${afterOf(it).text}</span>
      ${it.step.gate?.hard ? html`<span class="ap-sure-note">${icon("lock", "ic-xs")}${noUndoText(it.step.gate)}</span>` : null}
    </span>
    ${tail}
  </li>`;
  const s = openSheet({
    title: "全部同意",
    body: html`
      ${soft.length ? html`<div class="col g3">
        <h3 class="t-title">這 ${soft.length} 件會一起同意</h3>
        <ul class="list">${soft.map((it) => row(it, html`<span class="station is-done">${icon("check", "ic-xs")}</span>`))}</ul>
      </div>` : null}
      ${hard.length ? html`<div class="col g3">
        <h3 class="t-title">不能反悔的 ${hard.length} 件，要自己一件一件打開</h3>
        <ul class="list">${hard.map((it) => row(it, html`<label class="switch"><input type="checkbox" aria-label=${`一起同意：${it.step.gate.text}`} @change=${(e) => { if (e.target.checked) picked.add(it); else picked.delete(it); sync(); }}><i></i></label>`))}</ul>
        <p class="t-caption t-2">沒打開的會留在這裡，等你一件一件看。</p>
      </div>` : null}`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>先不要</button>
      <button class="btn btn-dark" type="button" ref=${(x) => { btn = x; }} @click=${async () => {
        const hards = [...picked];
        s.close();
        if (hards.length && !(await confirmNoUndo(hards))) return;       // 不能反悔的：第二次確認
        const all = [...soft, ...hards];
        for (const it of all) approve(it.task.id, it.step.id);
        toast(`已同意 ${all.length} 件，${chiefName()}接手了`);
      }}></button>`,
  });
  sync();
}

export default function InboxScreen({ params }) {
  if (params.only) { only = params.only; delete params.only; }    // 從總覽點「等你／卡住」進來：先只看那一種
  let subEl, tiles, list, empty, sumEl, allBtn;
  const KINDS = [["approve", "lemon", "要同意"], ["stuck", "alt", "卡住了"]];

  function draw() {
    const all = sortNeeds(inbox());
    const asks = all.filter((x) => x.kind === "approve");
    const stucks = all.filter((x) => x.kind === "stuck");
    if (only === "approve" && !asks.length) only = "all";
    if (only === "stuck" && !stucks.length) only = "all";
    const items = only === "approve" ? asks : only === "stuck" ? stucks : all;
    const hardN = asks.filter((x) => x.step.gate?.hard).length;

    // 大標旁邊兩格：各有幾件，點了只看那一種，再點一次看全部
    if (paint(tiles, JSON.stringify([only, asks.length, stucks.length]), () => KINDS.map(([id, pg, label]) => {
      const n = id === "approve" ? asks.length : stucks.length;
      return html`<button class="tv-count pg-${pg} ${only === id ? "is-on" : ""}" type="button" disabled=${!n} aria-pressed=${String(only === id)} @click=${() => { only = only === id ? "all" : id; draw(); }}><b class="fat">${n}</b><span>${label}</span></button>`;
    })) && list.__synced) for (const b of tiles.querySelectorAll(".is-on .fat")) bump(b);
    tiles.hidden = !all.length;
    setText(subEl, all.length ? "你點頭了才會動。不能反悔的事會特別標出來，同意前再問你一次。" : `有需要你決定的事，${chiefName()}才會來找你。`);
    syncList(list, items, {
      key: needKey,
      sig: (it) => needSig(it, true),
      render: (it) => NeedCard(it, { full: true }),
      wrap: (it) => html`<div class=${`ib-item ${it.kind === "stuck" ? "" : "is-clipped"}`}></div>`,
    });
    empty.hidden = items.length > 0;
    const bar = el.querySelector(".cta-bar");
    bar.hidden = !asks.length;
    el.classList.toggle("has-cta", asks.length > 0);
    setText(sumEl, hardN ? `其中 ${hardN} 件不能反悔，會另外再問你` : `同意後${chiefName()}馬上接手`);
    setText(allBtn.lastChild, `全部同意（${asks.length} 件）`);
    patchLive(el);
  }

  const el = Screen({
    title: "等你處理",
    back: true,
    desk: true,
    className: "ib",
    mast: html`<div class="ib-top"><div class="ib-tiles" role="group" aria-label="只看某一種" ref=${(x) => { tiles = x; }}></div><p ref=${(x) => { subEl = x; }}></p></div>`,
    cta: html`<span class="cta-sum t-caption" ref=${(x) => { sumEl = x; }}></span>
      <button class="btn btn-ghost" type="button" ref=${(x) => { allBtn = x; }} @click=${approveAll}><span></span></button>`,
    body: html`
      <div class="ib-desk">
        <div class="cx-list ib-list fx-stagger" ref=${(x) => { list = x; }}></div>
        <div class="ib-empty" hidden ref=${(x) => { empty = x; }}>
          ${ChiefFace({ state: "idle", size: "xl" })}
          <p class="t-display">都處理<br>完了</p>
          <p class="t-body">同意過的事，可以到樹狀圖看它走到哪一站。</p>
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
