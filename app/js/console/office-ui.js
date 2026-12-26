// 調度台 — 後台各頁共用的零件：跟著資料重畫、還沒連上的說明、動手前的確認、訂單的一列
// 每一個會改到訂單的按鈕都先開一張面板，寫清楚會發生什麼、會不會傳 LINE 給客人（內容在 officeask.js，iPhone 也用那一份）；
// 按下去會等到資料換成新的才關，免得手快按兩次、客人收到兩次通知。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav, restart } from "../core/app.js";
import { place } from "../core/place.js";
import { openSheet, toast } from "../core/sheet.js";
import { shake } from "../core/motion.js";
import { hm, nt, sp } from "../core/format.js";
import { Yen } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { StateTag } from "./treeview.js";
import { office, wake, refresh, connect, lineUrl, isDemo, orderOf, cleanCode, half, STAGES } from "../data/office.js";
import { ASK, FAIL, failSay, feeOf, isLong, lineSay, liveOf, startOf, tidy } from "./officeask.js";
import { NODATA, freshSay, missSay, orderSub, stripSay, thumbsOf } from "./officesay.js";

/* ------------------------------------------------------------------ 跟著資料變 */

/**
 * live(畫面, 放內容的地方, draw, { top })：資料換新的時候叫 draw(data)；還沒拿到資料的時候放說明（在拿、沒連上、打不開）。
 * top：最上面那塊淡色自己畫的頁（首頁、一張訂單、一組湊單）給放大標的地方，沒有資料的時候大標也一起換。
 * 打開畫面、從別的 app 切回來，資料放超過一分鐘就自己更新；畫面上有 data-fresh 的按鈕會跟著顯示在不在更新。
 * 伺服器說有哪幾項這次沒讀到（data.warn），每一頁大標下面都會寫出來：少了幾張單，不能讓他以為都處理完了。
 */
export function live(el, host, draw, { top } = {}) {
  let shown = null;
  const warn = html`<div class="of-warn" role="status" hidden></div>`;
  host.before(warn);
  const sync = (s) => {
    for (const b of el.querySelectorAll("[data-fresh]")) {
      b.classList.toggle("is-busy", s.busy);
      b.setAttribute("aria-label", s.busy ? "正在更新" : s.at ? `重新整理，上次更新 ${hm(s.at)}` : "重新整理");
    }
    for (const t of el.querySelectorAll("[data-fresh-text]")) t.textContent = freshSay(s);
    const now = s.data || `${s.key}|${s.err}`;
    if (now === shown) return;
    if (shown) for (const h of [top, host]) h?.classList.add("no-fx");      // 第一次才播進場動畫，之後換資料直接換
    shown = now;
    const miss = missSay(s.data);
    warn.hidden = !miss;
    mount(warn, miss ? html`<p class="notice notice-need">${icon("alert")}<span>${miss}</span></p>` : "");
    if (s.data) { draw(s.data); return; }
    const bar = el.querySelector(".cta-bar");      // 還不知道是哪一張單，底下那顆先收起來；資料來了，畫面自己會再打開
    if (bar) { bar.hidden = true; el.classList.remove("has-cta"); }
    noData(s, { top, host });
  };
  const off = office.subscribe(sync), back = () => { if (!document.hidden) wake(); };
  document.addEventListener("visibilitychange", back);
  const show = el.onShow, gone = el.onDestroy;
  el.onShow = () => { wake(); show?.(); };
  el.onDestroy = () => { off(); document.removeEventListener("visibilitychange", back); gone?.(); };
  sync(office.get());
  return el;
}

/** 右上角的重新整理 */
export const FreshBtn = () => html`<button class="icon-btn of-fresh" type="button" data-fresh aria-label="重新整理" @click=${async () => {
  await refresh();
  const s = office.get();
  if (s.err) toast(s.err, { icon: "alert", ms: 3200 }); else if (s.data) toast(`更新好了，${hm(s.at)}`);
}}>${icon("refresh")}</button>`;

/** 總覽上的一條：後台有幾件要處理。沒事就不出現；還沒連上就變成連上的入口 */
export function OfficeStrip() {
  const el = html`<button class="soft-box ov-office" type="button" hidden @click=${() => nav.tab("office")}>${icon("store")}<span class="col grow"><b class="t-title"></b><span class="t-caption t-2"></span></span>${icon("chev-r", "ic-sm")}</button>`;
  const [head, text] = el.querySelectorAll(".t-title, .t-caption");
  const off = office.subscribe(draw);
  function draw(s) {
    if (!el.isConnected && el.__in) { off(); return; }
    el.__in = el.isConnected;
    const say = stripSay(s);
    el.hidden = !say;
    if (say) { head.textContent = say.head; text.textContent = say.text; }
  }
  draw(office.get());
  return el;
}

/** 示範資料的小標 */
export const DemoTag = () => (isDemo ? html`<span class="badge of-demo">示範</span>` : null);

/* ------------------------------------------------------------------ 沒有東西可以放的時候 */

/**
 * 一句大標、一句說明、能做的事。{ top, host } 跟 live 一樣：有 top 的頁大標放在那塊淡色裡，沒有的就放在白底上。
 * sig：記住現在放的是哪一種，資料再來的時候 paint 才知道要重畫。
 */
export function blank({ top, host }, { title, text, body = null, sig = "blank" }) {
  host.__sig = sig;
  mount(host, html`<section class="section part of-blank">${top ? null : html`<div class="col g2"><h2 class="t-h1">${title}</h2>${text ? html`<p class="t-body t-2">${text}</p>` : null}</div>`}${body}</section>`);
  if (!top) return;
  top.__sig = sig;
  mount(top, html`<header class="mast pg-cover grain of-top"><h1 class="mast-t" data-title>${title}</h1>${text ? html`<div class="mast-sub">${text}</div>` : null}</header>`);
}
/** 要找的那張單（那一組）不在了 */
export const goneBlank = (at, [title, text], back) => { if (at.host.__sig !== "gone") blank(at, { sig: "gone", title, text, body: html`<button class="btn btn-soft" type="button" @click=${() => nav.pop()}>${back}</button>` }); };

function noData(s, at) {
  if (!s.key) { blank(at, { ...NODATA.key, body: NoKey() }); return; }
  if (s.err) { blank(at, { title: NODATA.err, text: s.err, body: html`<button class="btn btn-primary" type="button" @click=${() => refresh()}>${NODATA.again}</button>` }); return; }
  at.host.__sig = "wait";
  mount(at.host, html`<div class="of-wait" role="status"><span class="sr-only">${NODATA.wait}</span>${[0, 1, 2].map(() => html`<i class="skeleton"></i>`)}</div>`);
  if (!at.top) return;
  at.top.__sig = "wait";
  mount(at.top, html`<header class="mast pg-cover grain of-top" aria-hidden="true"><div class="of-wait"><i class="skeleton is-t"></i><i class="skeleton is-l"></i></div></header>`);
}

/**
 * 還沒連上：去 LINE 拿連結。在瀏覽器裡，點了連結就連上；
 * 從主畫面打開的（裝到手機的），在 LINE 點連結會開在 LINE 裡面、連不到這裡，所以教他複製那則回覆，回來按一下貼上。
 */
function NoKey() {
  let input, hint, field;
  const bad = (text) => { field.hidden = false; hint.textContent = text.trim() ? NODATA.bad : NODATA.none; field.classList.add("is-error"); };
  const go = () => { if (!connect(input.value)) bad(input.value); };
  const steps = (list) => html`<ol class="of-steps">${list.map((x, i) => html`<li><b class="no">${i + 1}</b><span>${x}</span></li>`)}</ol>`, line = () => html`<a class="btn btn-line btn-lg btn-block" href=${lineUrl()} target="_blank" rel="noopener">${icon("chat")}${NODATA.line}</a>`;
  if (place().home) {
    const enter = (text) => { if (!connect(text)) return false; restart(); return true; };      // 重新打開一次：原本那邊交代過的事也會搬過來（console/boot.js）
    const paste = async () => {
      let text = "";
      try { text = await navigator.clipboard.readText(); } catch { /* 他按了不要、或這支手機不給：開輸入框自己貼 */ }
      if (text && enter(text)) return;
      if (text) bad(text); else { field.hidden = false; }
      input.focus();
    };
    return html`${steps(NODATA.steps)}${line()}
      <button class="btn btn-soft btn-lg btn-block" type="button" @click=${paste}>${icon("copy")}${NODATA.paste}</button>
      <div class="field" hidden ref=${(x) => { field = x; }}><label for="of-link">${NODATA.label}</label>
        <input class="input" id="of-link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(x) => { input = x; }} @input=${() => { if (input.value.trim()) enter(input.value); }}>
        <p class="field-hint" ref=${(x) => { hint = x; }}>${NODATA.only}</p></div>`;
  }
  return html`${steps(NODATA.tap)}${line()}
    <div class="field" ref=${(x) => { field = x; }}><label for="of-link">點了還是這一頁？把連結貼在這裡</label>
      <input class="input" id="of-link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(x) => { input = x; }}>
      <p class="field-hint" ref=${(x) => { hint = x; }}>${NODATA.only}</p></div>
    <button class="btn btn-soft btn-block" type="button" @click=${go}>連上</button>`;
}

/* ------------------------------------------------------------------ 動手前的確認 */

/** 會不會傳 LINE 給客人（v 的寫法看 officeask.js 的 line） */
function LineNote(v) {
  const { sends, text } = lineSay(v, isDemo);
  return html`<p class="of-line ${sends ? "" : "is-off"}">${icon(sends ? "chat" : "eye")}<span>${text}</span></p>`;
}

/** 每一種格子怎麼畫。id＝那個輸入框的代號、at＝一開始的內容、put(x)＝他改了 → { el：放進 .field 的東西, main：有問題的時候游標放哪 } */
const DRAW = {
  code(f, { id, put }) {
    const main = html`<input class="input num" id=${id} type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder=${f.eg} @input=${() => put(main.value)} @blur=${() => { main.value = cleanCode(main.value); }}>`;
    return { el: main, main };
  },
  /** 運費：直接填金額，或打幾公斤幫他算 */
  fee(f, { id, put, v }) {
    const kg = html`<input class="input" type="text" inputmode="decimal" autocomplete="off" aria-label="包裹幾公斤，幫你算運費" placeholder="幾公斤" @input=${() => { v.kg = kg.value = half(kg.value).replace(/[^\d.]/g, "").slice(0, 5); const n = feeOf(v.kg); if (n) main.value = n; put(main.value); }}>`;
    const main = html`<input class="input" id=${id} type="text" inputmode="numeric" autocomplete="off" placeholder="0" @input=${() => { main.value = half(main.value).replace(/[^\d]/g, "").slice(0, 5); v.kg = kg.value = ""; put(main.value); }}>`;
    return { el: html`<div class="of-fee-row"><span class="input-affix">${main}<span class="affix">元</span></span><span class="input-affix">${kg}<span class="affix">公斤</span></span></div>`, main };
  },
  pick(f, { id, put, at }) {
    const el = html`<div class=${`choices ${f.two ? "choices-2" : ""}`} role=${f.label ? "group" : null} aria-labelledby=${f.label ? id : null}></div>`;
    const draw = (on) => mount(el, f.list.map((c) => html`<button class="choice ${c.id === on ? "is-on" : ""}" type="button" aria-pressed=${String(c.id === on)} @click=${() => { draw(c.id); put(c.id); }}><b class="t-name clamp-2">${c.name}</b><span class="t-caption">${c.text}</span></button>`));
    draw(at);
    return { el, get main() { return el.querySelector(".choice"); } };
  },
  text(f, { id, put, at }) {
    const main = html`<input class="input" id=${id} type="text" inputmode=${f.keys || null} autocomplete="off" autocapitalize=${f.caps ? "characters" : f.keys === "url" ? "off" : null} spellcheck=${f.keys === "url" ? "false" : null} placeholder=${f.eg || null} value=${at} @input=${() => put(main.value)}>`;
    return { el: f.unit === undefined ? main : html`<span class="input-affix">${main}<span class="affix">${f.unit}</span></span>`, main };
  },
  area(f, { id, put, at }) {
    const main = html`<textarea class="textarea ${f.code ? "num" : ""}" id=${id} rows=${f.rows} maxlength=${f.max || null} autocomplete=${f.code ? "off" : null} autocapitalize=${f.code ? "characters" : null} spellcheck=${f.code ? "false" : null} placeholder=${f.eg || null} @input=${() => put(main.value)}></textarea>`;
    main.value = at;
    return { el: main, main };
  },
};
/** 要填的一格 → { f, el, main, say(下面那句字, 有沒有問題) }；put(x)：把他填的記下來 */
function Field(f, at, v, put) {
  const id = `of-${f.id}`, hint = html`<p class="field-hint" aria-live=${f.live ? "polite" : null}></p>`, it = DRAW[f.kind](f, { id, put, at, v });
  const el = f.label ? html`<div class="field ${f.kind === "fee" ? "of-fee" : ""}">${f.kind === "pick" ? html`<span class="field-label" id=${id}>${f.label}</span>` : html`<label class=${f.quiet ? "sr-only" : null} for=${id}>${f.label}</label>`}${it.el}</div>` : it.el;
  return { f, el, get main() { return it.main; }, say(text, bad) { hint.textContent = text; if (text) el.append(hint); else hint.remove(); el.classList.toggle("is-error", bad); } };
}
/** 加減幾件：數字和旁邊那句字一起一行 */
function Count(f, at, put) {
  let n = at;
  const out = html`<output aria-live="polite">${n}</output>`, note = html`<span class="t-caption"></span>`, less = html`<button type="button" aria-label="少一件" @click=${() => set(n - 1)}>${icon("minus")}</button>`;
  const set = (x) => { n = Math.max(0, Math.min(f.max, x)); out.textContent = n; less.disabled = n <= 0; put(n); };
  return { f, el: html`<div class="row g4"><span class="stepper">${less}${out}<button type="button" aria-label="多一件" @click=${() => set(n + 1)}>${icon("plus")}</button></span>${note}</div>`, main: null, say(text) { note.textContent = text; } };
}

const rich = (text) => text.split("**").map((x, i) => (i % 2 ? html`<b>${x}</b>` : x));
let working = false;
/** 動手前的確認。kind＝哪一張面板，args＝哪一張單、哪一組…（officeask.js 的 ASK）。做成了就關起來、說一句；沒做成的話面板留著，寫為什麼 */
export function ask(kind, ...args) {
  const p = ASK[kind](...args), v = startOf(p);
  let yesBtn, noBtn, errEl, bad = null, note = document.createTextNode("");
  const boxes = (p.fields || []).map((f) => { const put = (x) => { v[f.id] = x; bad = null; sync(); }; return f.kind === "step" ? Count(f, v[f.id], put) : Field(f, v[f.id], v, put); });
  /** 填的東西變了：每一格下面那句、要不要出現、會不會傳 LINE 都跟著變 */
  function sync() {
    for (const b of boxes) {
      const say = liveOf(b.f, v), no = bad?.at === b.f.id;
      b.say(no && bad.why ? bad.why : say.hint, no || say.bad);
      b.el.hidden = !!b.f.when && !b.f.when(v);
    }
    const line = typeof p.line === "function" ? p.line(v) : p.line, next = line === undefined ? document.createTextNode("") : LineNote(line);
    note.replaceWith(next);
    note = next;
  }
  const s = openSheet({
    title: sp(p.title),
    className: "of-ask",
    body: html`${p.kv ? html`<dl class="cc-kv">${p.kv.filter((x) => x[1]).map(([k, x]) => html`<div><dt>${k}</dt><dd>${x}</dd></div>`)}</dl>` : null}${p.text ? html`<p class="t-body">${rich(p.raw ? p.text : sp(p.text))}</p>` : null}${p.pre ? html`<p class="t-body of-say">${p.pre}</p>` : null}${
      p.note ? html`<p class="notice notice-need">${icon("alert")}<span>${p.note}</span></p>` : null}${p.box ? html`<div class="soft-box of-wish-sum"><p class="of-wish-t clamp-3">${p.box.text}</p><b class="t-name">${p.box.b}</b></div>` : null}${
      boxes.map((b) => b.el)}${p.small ? html`<p class="t-caption">${p.small}</p>` : null}${note}<p class="notice notice-hot of-err" role="alert" hidden ref=${(x) => { errEl = x; }}></p>`,
    foot: html`<button class="btn btn-soft" type="button" ref=${(x) => { noBtn = x; }} @click=${() => s.close()}>${p.no || FAIL.no}</button><button class="btn btn-dark" type="button" ref=${(x) => { yesBtn = x; }} @click=${run}>${p.yes}</button>`,
  });
  sync();

  async function run() {
    if (working) { toast(FAIL.busy, { icon: "hourglass" }); return; }
    const no = p.stop?.(v);
    if (no?.next) { s.close(); ask(...no.next, ...args); return; }
    if (no?.say) { toast(no.say, { icon: "info" }); return; }
    if (no) { bad = no; sync(); const b = boxes.find((x) => x.f.id === no.at); shake(b.el); b.main?.focus(); return; }
    working = true;
    errEl.hidden = true;
    yesBtn.disabled = true;
    yesBtn.textContent = FAIL.doing;
    try {
      const r = await p.go(v);
      if (!r.ok) throw Object.assign(new Error(r.text || FAIL.say), { known: true });
      s.close();
      const left = p.leave?.(r);
      if (left && nav.route === left) nav.pop();
      tell(p.done(r, v));
    } catch (e) {
      if (!e?.known) console.error(e);
      errEl.textContent = failSay(e);
      errEl.hidden = false;
      if (e?.lost || e?.stale) { yesBtn.hidden = true; noBtn.textContent = FAIL.look; }
      else { yesBtn.disabled = false; yesBtn.textContent = p.yes; }
      if (!s.el.isConnected) toast(errEl.textContent, { icon: "alert", ms: 4200 });      // 等的時候他把面板關了
    } finally { working = false; }
  }
}
/** 結果：一兩句用提示，很多行就開面板 */
function tell(text) {
  const t = tidy(text);
  if (isLong(t)) openSheet({ title: FAIL.done, body: html`<p class="t-body of-say">${t}</p>` });
  else toast(t.replace(/\n+/g, "，"), { ms: t.length > 18 ? 3200 : 2200 });
}
/** 按鈕要做的事：{ ask: [哪一張面板, …] } 開面板、{ go: [哪一頁, 參數] } 換頁 */
export const press = (x) => { if (x?.ask) ask(...x.ask); else if (x?.go) nav.push(...x.go); };

/* ------------------------------------------------------------------ 訂單的一列 */

/** 一排小圖，最多幾張；更多的寫 +3 */
export const Thumbs = (lines, max = 4) => {
  const { list, more } = thumbsOf(lines, max);
  return html`<span class="of-pics" aria-hidden="true">${list.map((l) => Pic(l, "thumb-sm"))}${more ? html`<b class="num">+${more}</b>` : null}</span>`;
};

/** 訂單列表裡的一張：名字、現在輪到誰、多少錢；下面一行小字、買的東西。要對帳的可以直接按「收到了」 */
export function OrderRow({ o, stage }) {
  const st = STAGES[stage], quick = stage === "check", pics = o.lines.some((l) => l.img || l.id);
  return html`<div class="of-o ${quick ? "is-quick" : ""} ${pics ? "" : "is-bare"}" data-id=${o.id}>
    <button class="of-o-main" type="button" @click=${() => nav.push("order", { id: o.id })}>
      <span class="of-o-top"><b class="t-title clamp-1">${o.name || "客人"}</b>${StateTag(st.cls, st.label)}${Yen(o.total, { size: 23, cls: "is-even" })}</span>
      <span class="of-o-sub">${orderSub(o)}</span>
      ${pics ? Thumbs(o.lines, quick ? 4 : 6) : null}
    </button>
    ${quick ? html`<button class="btn btn-soft of-o-act" type="button" aria-label=${`${o.name}的 ${nt(o.total)} 收到了`} @click=${() => ask("paid", orderOf(office.get().data, o.id) || o)}>收到了</button>` : null}
  </div>`;
}
