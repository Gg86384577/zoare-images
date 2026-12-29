// 我的商城 — 共用的小零件：平台方塊、商品徽章、分段切換、會跳的價格、利潤標、白話算式、選公式面板、平台手續費面板、複製文字、可以復原的提示
// 這一區的「進貨價／售價／賺」都是小賣家自己的數字（進貨價＝他向 ZOARÉ 買的價格，自己的商品就是他自己填的）。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt, pct } from "../core/format.js";
import { Screen, nav } from "../core/app.js";
import { openSheet, toast } from "../core/sheet.js";
import { copyText as copy } from "../core/copy.js";
import { bump, countUp, reduced } from "../core/motion.js";
import { No, Yen } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { catalogReady, loadCatalog, listItems } from "../data/catalog.js";
import { isLive } from "../data/session.js";
import { badgeFor } from "../data/copy.js";
import { applyFormula, formulaText, sourceOf } from "../data/formula.js";
import { seller, costOf, readyItems, preview, getPlatform, setPlatform } from "../data/seller.js";

/* ---------- 開店、休息 ---------- */

/**
 * 營業中／休息中切換了：網路上那一份幾秒內就換，不用等平常的一分半（連續切換只送最後一次）。
 * 沒送成要老實說——畫面上寫著休息中，客人其實還下得了單。
 */
export function tellNow(open) {
  if (!isLive()) return;
  const say = (e) => toast(e?.data?.other ? "客人看到的是你另一支手機上的商城，這裡的開關管不到那一份"
    : open ? "還沒連上，客人看到的還是「休息中」。連上網路會自己再試" : "還沒連上，客人現在還是可以下單。連上網路會自己再試", { icon: "alert", ms: 5200 });
  import("../live/mall.js").then((m) => m.publishSoon(3000, { onFail: say })).catch(() => {});
}

/* ---------- 跟著資料重畫 ---------- */

/**
 * 畫面跟著「我的商城」的資料重畫（more：還要跟著哪幾份資料，例如客人從連結下的單）。回傳 { quiet(fn), stop() }：
 * 自己已經把畫面改好的動作，用 quiet(() => …) 包起來，就不會再整頁重畫一次（開關的動畫才不會被打斷）。
 */
export function follow(el, more = []) {
  let muted = 0, queued = false, alive = true;
  const again = () => {
    if (muted || queued || !alive) return;
    queued = true;
    // 翻頁的那半秒，正在離開的這一頁還活著：資料變了也不能叫重畫，重畫的會是剛翻過去的那一頁
    requestAnimationFrame(() => { queued = false; if (alive && nav.shown === el) nav.refresh(); });
  };
  const offs = [seller, ...more].map((s) => s.subscribe(again));
  const stop = () => { alive = false; offs.forEach((off) => off()); };
  el.onDestroy = stop;
  return { stop, quiet(fn) { muted += 1; try { return fn(); } finally { muted -= 1; } } };
}

/**
 * 商品還沒載入時先顯示的畫面：先放骨架，載入好就重畫；載入失敗就請使用者再試一次。
 * （平常進客人版時就載入好了，這是網路不穩時的保險。）
 */
export function Loading(title) {
  let host;
  const el = Screen({ title, back: nav.depth > 1, root: nav.depth <= 1, className: "sl", body: html`<div class="section" ref=${(x) => { host = x; }}></div>` });
  const load = () => {
    mount(host, html`<div class="col g4" aria-busy="true" aria-label="載入中"><div class="skeleton sl-skel-hero"></div><div class="grid-2"><div class="skeleton sl-skel-card"></div><div class="skeleton sl-skel-card"></div></div></div>`);
    loadCatalog().then(() => { if (el.isConnected) nav.refresh(); }, () => mount(host, html`<div class="empty">${icon("alert")}<p class="t-title">商品資料載入失敗</p><p class="t-caption">可能是網路不穩，再試一次看看。</p>
      <button class="btn btn-soft" type="button" @click=${load}>${icon("refresh")}再試一次</button></div>`));
  };
  load();
  return el;
}
export const ready = () => catalogReady();

/**
 * 把畫面捲到某一段，停在導覽列下面（center: true＝捲到畫面中間）。
 * 不用瀏覽器內建的 scrollIntoView：它會連外層一起捲，導覽列會被推出畫面。
 */
export function reveal(target, { center = false } = {}) {
  const sc = target?.closest(".screen-scroll");
  if (!sc) return;
  const box = sc.getBoundingClientRect(), r = target.getBoundingClientRect();
  const bar = sc.parentElement.querySelector(".navbar")?.offsetHeight || 0;
  const move = center ? r.top - box.top - (box.height - r.height) / 2 : r.top - box.top - bar;
  sc.scrollTo({ top: Math.max(0, sc.scrollTop + move), behavior: reduced() ? "auto" : "smooth" });
}

/* ---------- 選一個 ---------- */

/** 一排按鈕只亮被點的那一顆 */
export function lightOnly(btn, attr = "aria-pressed") {
  for (const b of btn.parentElement.querySelectorAll("button")) { const on = b === btn; b.classList.toggle("is-on", on); b.setAttribute(attr, String(on)); }
}
/** 分段切換：Seg([{ id, name, icon?, note? }], 現在的, onPick(id), 給旁白的名字)；回傳的元素上有 .setValue(id) */
export function Seg(items, value, onPick, label, cls = "") {
  const el = html`<div class="seg ${cls}" role="group" aria-label=${label} style=${`--n:${items.length}`}><span class="seg-thumb"></span>${items.map((x) => html`<button type="button" data-id=${x.id} @click=${() => { if (el.value !== x.id) { el.setValue(x.id); onPick(x.id); } }}>${x.icon ? icon(x.icon, "ic-sm") : null}<span>${x.name}</span>${x.note != null ? html`<small class="num">${x.note}</small>` : null}</button>`)}</div>`;
  el.setValue = (id) => { el.value = id; const i = items.findIndex((x) => x.id === id); el.style.setProperty("--i", String(Math.max(0, i))); if (i >= 0) lightOnly(el.querySelectorAll("button")[i]); };
  el.setValue(value);
  return el;
}

/* ---------- 商品 ---------- */

/** 賣家自己看的商品徽章：日本現貨、台灣現貨（只有自己的商品才會有）、日本預購… */
export function ItemBadge(item) {
  const b = badgeFor(item);
  return html`<span class="badge badge-${b.kind}">${b.text}</span>`;
}
/** 清單裡的一小格圖：淡灰圓角格子裡放去背的商品；照片就填滿 */
export const Thumb = (item, cls = "") => Pic(item, cls);

/* ---------- 平台、貨源 ---------- */

// 平台的代表字
const PLAT = { line: "L", fb: "f", ig: "IG", threads: "@", shopee: "蝦", myship: "7" };

/** 這個平台的代表字和顏色：[id（不認得的是 other）, 一個字] */
export const platMark = (p) => { const id = p?.style || p?.id; return [PLAT[id] ? id : "other", PLAT[id] || String(p?.name || "?")[0]]; };
/** 平台的小方塊：淡淡的圓角色塊、一個字 */
export function PlatDot(p, extra = "") {
  const [id, mark] = platMark(p);
  return html`<span class="sl-plat is-${id} ${extra}" aria-hidden="true">${mark}</span>`;
}
/** 一排平台小方塊（給上架清單用），會念出平台名字 */
export function PlatDots(ids = []) {
  const ps = ids.map(getPlatform).filter((p) => p && p.on);    // 整個關掉的平台不算（再打開就回來）
  if (!ps.length) return html`<span class="t-micro t-2">還沒選平台</span>`;
  return html`<span class="sl-plats" role="img" aria-label=${`在 ${ps.map((p) => p.name).join("、")} 賣`}>${ps.map((p) => PlatDot(p))}</span>`;
}
/** 手續費一句話 */
export const feeText = (p) => (!p || (!p.feePct && !p.feeFix) ? "免手續費" : [p.feePct ? `${p.feePct}%` : "", p.feeFix ? nt(p.feeFix) : ""].filter(Boolean).join(" ＋ "));

export const sourceName = (id) => seller.get().sources.find((s) => s.id === id)?.name || "";
export const sourceNameOf = (item) => sourceName(sourceOf(item));

export const boxWord = (item) => (item.boxed ? "盒" : "組");

/** 還能賣幾件的白話：「還能賣 4 件」「賣完了」「不限量」「多喊了 2 件」 */
export function roomText(room) {
  if (room.left === null) return "不限量";
  return room.over ? `多喊了 ${room.over} 件` : room.left ? `還能賣 ${room.left} 件` : "賣完了";
}
/**
 * 喊單和手上的貨比一比（rollup 的一列）。回傳 { tone, text, more }：
 * 夠就說夠；不夠就說還要再叫幾件，ZOARÉ 有訂購單位的會說實際要訂幾件；自己的商品只說庫存差多少，不會要他向 ZOARÉ 叫
 */
export function needText(r) {
  const { item, room } = r;
  if (item.own) return room.over ? { tone: "need", text: `比庫存多 ${room.over} 件`, more: "補貨後到「我自己的商品」改庫存，或跟客人說一聲" } : { tone: "now", text: room.left === null ? "不限量" : `貨夠，還剩 ${room.left} 件` };
  if (!r.more) return r.wait ? { tone: "pre", text: `${r.wait} 件等付款確認`, more: "已經下單了，付款確認後就夠，不用再叫" } : { tone: "now", text: "貨夠，不用再叫" };
  const why = [];
  if (r.wait) why.push(`另外 ${r.wait} 件已經下單，等付款確認`);
  if (r.lack) why.push(r.box ? `ZOARÉ 只剩 ${r.left} 件，有 ${r.lack} 件叫不到` : "ZOARÉ 現在叫不到，跟客人說一聲");
  if (r.short) why.push(r.min > 1 ? `一款 ${r.min} 件起，要訂 ${r.box} 件` : `一${boxWord(item)} ${r.unit} 個，要訂 ${r.box} 個（多的可以繼續賣）`);
  return { tone: "hot", text: `還要再叫 ${r.more} 件`, more: why.join("；") };
}

/* ---------- 金額 ---------- */

// 金額：前面的幣別小小的、數字大大的。字一樣是 nt() 出來的，只是拆成兩段來排
export const ntHead = nt(0).slice(0, -1);
export const ntNum = (n) => nt(n).slice(ntHead.length);

/**
 * 會跳的雜誌價格：YenNum(489, { size: 60 })，樣子跟 Yen 一樣。
 * 元素上有 .set(新的數字, { jump, size })：jump＝從舊的數字跳到新的；數字變長會自己縮
 */
export function YenNum(n = 0, { size, cls = "", tag } = {}) {
  const el = Yen(n, { size, cls, tag }), num = el.querySelector("b"), said = el.querySelector(".sr-only");
  let last = n;
  el.set = (to, { jump = false, size: s = size } = {}) => {
    el.setAttribute("style", Yen(to, { size: s }).getAttribute("style"));
    said.textContent = nt(to);
    if (jump && to !== last) countUp(num, to, { from: last, ms: 420, fmt: ntNum }); else num.textContent = ntNum(to);
    last = to;
  };
  return el;
}

/* ---------- 利潤 ---------- */

/** 提醒的短版（放在小標籤裡）：「利潤只有 13%」「這樣賣會賠錢」 */
export const shortWarn = (warn) => String(warn || "").split("，")[0];

/** 賺多少那一條寫什麼：tone 顏色｜warn 要不要驚嘆號｜word 賺或賠｜n 多少｜pct 幾成。沒填進貨價就說沒填，不能寫成全賺 */
export function chipOf(r, { withPct = true } = {}) {
  if (r.noCost) return { tone: "none", warn: false, word: "沒填進貨價", n: "", pct: "" };
  return { tone: r.profit <= 0 ? "hot" : r.warn ? "need" : "now", warn: !!r.warn, word: r.profit < 0 ? "賠" : "賺", n: nt(Math.abs(r.profit)), pct: withPct && r.profit > 0 ? pct(r.margin) : "" };
}
/** 賺多少：淡灰的一小條；利潤太低會換成黃的、賠錢換成紅的，並加上驚嘆號（不只靠顏色） */
export function ProfitChip(r, opt) {
  const c = chipOf(r, opt);
  if (!c.n) return html`<span class="sl-profit is-none">${c.word}</span>`;
  return html`<span class="sl-profit is-${c.tone}">${c.warn ? icon("alert") : null}<span>${c.word} <span class="num">${c.n}</span>${c.pct ? html`<span class="num">・${c.pct}</span>` : null}</span></span>`;
}

/* ---------- 怎麼算的 ---------- */

// 把「進貨價 NT$440 × 1.4 = NT$616」拆成：左邊的話、結果、後面的補充
const STEP = /^(.*?)\s*(?:=|→)\s*(NT\$[\d,]+)(.*)$/;
export const stepsOf = (steps = []) => steps.map((s) => { const m = STEP.exec(s); return m ? { text: m[1], n: m[2].slice(3), more: m[3] } : { text: s, n: "", more: "" }; });

/** 一步一步的白話算式：編號、做了什麼、變成多少；最後一步的數字大一點 */
export function StepsList(steps = []) {
  return html`<ol class="sl-steps">${stepsOf(steps).map((s, i) => html`<li class=${i === steps.length - 1 ? "is-last" : ""}>
      ${No(i + 1)}
      <span class="grow">${s.text}${s.more ? html`<span class="t-2">${s.more}</span>` : null}</span>
      ${s.n ? html`<b class="fat"><span class="sr-only">NT$</span>${s.n}</b>` : null}
    </li>`)}</ol>`;
}

/** 售價 − 平台收走 − 進貨價，一行一行：[[是什麼, 多少]] */
export const resultRows = (r, { platform, own = false } = {}) => [
  [`售價${platform ? `（${platform.name}）` : ""}`, nt(r.price)],
  ...(r.fee ? [[`${platform?.name || "平台"}收走的手續費`, `− ${nt(r.fee)}`]] : []),
  ...(r.noCost ? [] : [[`進貨價${own ? "（你自己填的）" : "（你向 ZOARÉ 買的價格）"}`, `− ${nt(r.cost)}`]]),
];
/** 線下面那一句：賺還是賠；寄給客人的運費看賣家怎麼收，這裡沒有扣，直接講 */
export const sumSay = (r) => [`約${r.profit < 0 ? "賠" : "賺"}`, "還沒扣運費"];
/** 算完之後的總結：售價 − 平台收走 − 進貨價，線下面是你賺多少 */
export function ResultBox(r, { platform, own = false } = {}) {
  return html`<div class="sl-result">
    ${resultRows(r, { platform, own }).map(([k, v]) => html`<div class="kv"><span>${k}</span><b class="num">${v}</b></div>`)}
    <div class="sl-result-sum"><span class="t-title">${sumSay(r)[0]}<small class="t-caption t-2">${sumSay(r)[1]}</small></span>${r.noCost ? ProfitChip(r) : html`${r.profit > 0 ? html`<span class="t-over num">${pct(r.margin)}</span>` : null}${Yen(Math.abs(r.profit), { size: 34 })}`}</div>
  </div>`;
}

/**
 * 「怎麼算的」面板：這個商品的售價是怎麼來的。
 * openHow(item, { result, formula, platform, onChange })；onChange 有給就多一顆「換公式」
 */
export function openHow(item, { result, formula, platform, onChange } = {}) {
  const r = result || preview(item, { platformId: platform?.id });
  const f = formula || r.formula;
  const s = openSheet({
    title: "售價怎麼算的",
    body: html`
      <div class="row g4">
        ${Thumb(item, "thumb-lg")}
        <div class="col g2 grow"><span class="t-name clamp-2">${item.name}</span><span class="row g2 wrap">${ItemBadge(item)}${[badgeFor(item).text, ""].includes(sourceNameOf(item)) ? null : html`<span class="tag">${sourceNameOf(item)}</span>`}</span></div>
      </div>
      ${item.own ? html`<p class="t-caption">自己的商品，售價就是你填的數字。</p>` : f ? html`<p class="t-caption">${sourceNameOf(item)}用的公式：<b>${f.name}</b>・${formulaText(f)}</p>` : null}
      ${StepsList(r.steps)}
      ${ResultBox(r, { platform, own: item.own })}
      ${r.warn ? html`<div class="notice ${r.profit <= 0 ? "notice-hot" : "notice-need"}">${icon("alert")}<span>${r.warn}</span></div>` : null}
      ${item.retail && !item.own ? html`<p class="t-caption">ZOARÉ 建議售價 <b class="num">${nt(item.retail)}</b>，只是參考，價格由你決定。</p>` : null}`,
    foot: onChange ? html`<button class="btn btn-ghost" type="button" @click=${() => { s.close(); onChange(); }}>${icon("swap")}換公式</button>
      <button class="btn btn-dark" type="button" @click=${() => s.close()}>知道了</button>` : null,
  });
  return s;
}

/** 公式的記號：「×1.4」「+60」「30%」（公式名字前面的小方塊） */
export const opOf = (f) => (f.mode === "times" ? `×${f.value}` : f.mode === "plus" ? `+${f.value}` : `${f.value}%`);

/**
 * 選公式的面板。pickFormula({ title, note, currentId, cost, onPick(id) })
 * 每個公式附一個用 cost 算的例子，選了就關掉。
 */
export function pickFormula({ title = "選一個公式", note, currentId, cost = 300, onPick } = {}) {
  const s = openSheet({
    title,
    body: html`
      <p class="t-caption t-2">${note || ""}右邊是進貨價 ${nt(cost)} 的商品，套上去會賣多少。</p>
      <div class="choices" role="radiogroup" aria-label=${title}>
        ${seller.get().formulas.map((f) => {
          const r = applyFormula(f, { cost });
          return html`<button class="choice sl-fchoice ${f.id === currentId ? "is-on" : ""}" type="button" role="radio" aria-checked=${String(f.id === currentId)} @click=${() => { s.close(); onPick?.(f.id); }}>
            <span class="sl-fop fat" aria-hidden="true">${opOf(f)}</span>
            <span class="col grow"><span class="t-name t-strong">${f.name}</span><span class="t-micro t-2">${formulaText(f)}</span></span>
            <span class="sl-fex">${Yen(r.price, { size: 24 })}<span class="t-micro t-2 num">賺 ${nt(r.profit)}</span></span>
          </button>`;
        })}
      </div>
      <button class="btn btn-plain" type="button" @click=${() => { s.close(); nav.push("formula", { id: "new" }); }}>${icon("plus")}新增一個公式</button>`,
  });
  return s;
}

/** 一個數字的加減（面板裡調手續費、運費用）：NumStep({ value, step, min, max, unit, money, label, onChange })；money＝這是金額 */
export function NumStep({ value = 0, step = 1, min = 0, max = 999, unit = "", money = false, label = "數值", onChange } = {}) {
  let n = value, out, minus, plus;
  const fix = (x) => Math.round(x * 100) / 100;
  const paint = () => { out.textContent = money ? nt(n) : `${n}${unit}`; minus.disabled = n <= min; plus.disabled = n >= max; };
  const set = (x) => { const v = fix(Math.min(max, Math.max(min, x))); if (v === n) return; n = v; paint(); bump(out); onChange?.(n); };
  const el = html`<span class="stepper sl-numstep" role="group" aria-label=${label}>
    <button type="button" aria-label=${`${label}減少`} ref=${(b) => { minus = b; }} @click=${() => set(n - step)}>${icon("minus")}</button>
    <output aria-live="polite" ref=${(o) => { out = o; }}></output>
    <button type="button" class="is-plus" aria-label=${`${label}增加`} ref=${(b) => { plus = b; }} @click=${() => set(n + step)}>${icon("plus")}</button>
  </span>`;
  paint();
  return el;
}

/** 手續費改成這樣，實際會差多少（用想實拿 500 元舉例） */
export function feeExample(p, d) {
  const r = applyFormula({ mode: "plus", value: 0, round: "none" }, { cost: 500, platform: { ...p, ...d } });
  return d.feePct || d.feeFix ? `想實拿 ${nt(500)} 的話，在「${p.name}」要賣 ${nt(r.price)}（平台收走 ${nt(r.fee)}）。套公式時會自動幫你補上。` : `「${p.name}」不收手續費，售價就是公式算出來的價格。`;
}
/** 平台手續費面板：這是小賣家自己的數字，要自己照平台的實際費率填 */
export function editPlatform(id, onDone) {
  const p = getPlatform(id);
  if (!p) return null;
  const d = { feePct: p.feePct, feeFix: p.feeFix, on: p.on };
  let ex;
  const example = () => { ex.textContent = feeExample(p, d); };
  const s = openSheet({
    title: `${p.name}的手續費`,
    body: html`
      <div class="row g4">${PlatDot(p, "is-lg")}<div class="col grow"><span class="t-name t-strong">${p.name}</span><span class="t-caption t-2">在這個平台賣的商品，售價會把手續費補回去。</span></div></div>
      <div class="sl-setrows">
        <div class="row between g3"><span class="col"><span class="t-name">成交手續費</span><span class="t-caption t-2">每筆收售價的幾 %</span></span>
          ${NumStep({ value: d.feePct, step: 0.5, max: 60, unit: "%", label: "成交手續費", onChange: (v) => { d.feePct = v; example(); } })}</div>
        <div class="row between g3"><span class="col"><span class="t-name">固定費用</span><span class="t-caption t-2">每筆固定再收多少</span></span>
          ${NumStep({ value: d.feeFix, step: 5, max: 500, money: true, label: "固定費用", onChange: (v) => { d.feeFix = v; example(); } })}</div>
        <div class="row between g3"><span class="col"><span class="t-name">我有在這個平台賣</span><span class="t-caption t-2">關掉就不會算它的售價和文案</span></span>
          <label class="switch"><input type="checkbox" checked=${d.on} aria-label=${`我有在${p.name}賣`} @change=${(e) => { d.on = e.currentTarget.checked; }}><i></i></label></div>
      </div>
      <p class="t-caption" ref=${(x) => { ex = x; }}></p>
      <div class="notice notice-need">${icon("info")}<span>手續費是你自己的數字。平台調整費率時要回來改，售價才會對。</span></div>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>取消</button>
      <button class="btn btn-dark" type="button" @click=${() => { setPlatform(id, d); s.close(); toast(`${p.name}的手續費改好了`); onDone?.(); }}>存起來</button>`,
  });
  example();
  return s;
}

/* ---------- 複製、復原 ---------- */

/** 複製文字。一定要直接在按鈕的點擊事件裡呼叫；這台裝置不給複製時，把 box 裡的字選起來讓他長按 */
export const copyText = (text, { box, done = "已複製" } = {}) => copy(text, done, box);

/** 可以復原的提示：undoToast("已上架", () => 復原) */
export function undoToast(text, onUndo, { icon: ic = "check", label = "復原" } = {}) {
  const el = toast(text, { icon: ic, ms: 4200 });
  el.classList.add("sl-toast-act");
  el.append(html`<button class="btn btn-plain" type="button" @click=${() => { el.remove(); onUndo(); }}>${icon("undo")}${label}</button>`);
  return el;
}

/* ---------- 還沒有貨可以上架的時候 ---------- */

/** 怎麼開始賣：三步 */
export const START_STEPS = [["叫貨", "到「首頁」挑想賣的商品，照平常下單"], ["等付款確認", "付款後回報，對到帳訂單就會變成「已付款」"], ["點一下上架", "叫過的貨會出現在商品庫，售價照你的公式算"]];
/** 怎麼開始：還沒叫過貨的人，商城首頁和商品庫都放這一頁；按鈕直接帶他去做 */
export function StartGuide() {
  const steps = START_STEPS;
  return html`<section class="section part sl-guide">
    <div class="col g1"><h2 class="t-h1">怎麼開始賣</h2><p class="t-body t-2">向 ZOARÉ 叫過的貨，才能放進你的商城。</p></div>
    <ol>${steps.map(([a, b], i) => html`<li>${No(i + 1, "no-lg")}<span class="col grow"><span class="t-title">${a}</span><span class="t-caption t-2">${b}</span></span></li>`)}</ol>
    <div class="col g2"><button class="btn btn-primary btn-lg btn-block" type="button" @click=${() => nav.tab("home")}>${icon("bag")}去叫貨</button>
      <button class="btn btn-plain" type="button" @click=${() => nav.push("ownitem")}>先放我自己的商品${icon("chev-r")}</button></div>
  </section>`;
}

/* ---------- 試算用的商品 ---------- */

/** 挑三個真的商品來試算：便宜的、中間的、貴的。叫過貨的先用自己的，還沒叫過就拿商品庫的來試 */
export function sampleItems() {
  const mine = readyItems().filter((it) => costOf(it) > 0);
  const xs = (mine.length >= 3 ? mine : listItems({ line: "jp" }).filter((it) => !it.clr && costOf(it) > 0)).sort((a, b) => costOf(a) - costOf(b));
  if (!xs.length) return [];
  const at = (k) => xs[Math.min(xs.length - 1, Math.floor(xs.length * k))];
  return [...new Set([at(0.12), at(0.5), at(0.92)])];
}
