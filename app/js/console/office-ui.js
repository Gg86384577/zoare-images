// 調度台 — 後台各頁共用的零件：跟著資料重畫、還沒連上的說明、動手前的確認、訂單的一列、寄出的面板
// 每一個會改到訂單的按鈕都先開一張面板，寫清楚會發生什麼、會不會傳 LINE 給客人；
// 按下去會等到資料換成新的才關，免得手快按兩次、客人收到兩次通知。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav, restart } from "../core/app.js";
import { place } from "../core/place.js";
import { openSheet, toast } from "../core/sheet.js";
import { hm, md, nt, num, rel, sp } from "../core/format.js";
import { Yen } from "../core/print.js";
import { Pic } from "../core/shot.js";
import { shipFee } from "../data/rules.js";
import { StateTag } from "./treeview.js";
import { office, wake, refresh, connect, lineUrl, isDemo, todoOf, STAGES, CMD, act, actDg, ms, platName, isFee, leftOf, refOf, orderOf, lookup, dueOf, feeChoices, cleanCode, half, warnText } from "../data/office.js";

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
    for (const t of el.querySelectorAll("[data-fresh-text]")) t.textContent = freshText(s);
    const now = s.data || `${s.key}|${s.err}`;
    if (now === shown) return;
    if (shown) for (const h of [top, host]) h?.classList.add("no-fx");      // 第一次才播進場動畫，之後換資料直接換
    shown = now;
    const miss = s.data?.warn || [];
    warn.hidden = !miss.length;
    mount(warn, miss.length ? html`<p class="notice notice-need">${icon("alert")}<span>${warnText(miss)}</span></p>` : "");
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
const freshText = (s) => (s.err && s.data ? "沒更新到，點右上角再試" : s.at ? `${hm(s.at)} 更新` : "");

/** 右上角的重新整理 */
export const FreshBtn = () => html`<button class="icon-btn of-fresh" type="button" data-fresh aria-label="重新整理" @click=${async () => {
  await refresh();
  const s = office.get();
  if (s.err) toast(s.err, { icon: "alert", ms: 3200 }); else if (s.data) toast(`更新好了，${hm(s.at)}`);
}}>${icon("refresh")}</button>`;

/** 總覽上那一條要寫的字；沒事＝null（不出現） */
export function stripSay(s) {
  const list = todoOf(s.data), n = list.reduce((a, x) => a + x.n, 0);
  if (s.key && !n) return null;
  return s.key ? { head: `後台有 ${n} 件要處理`, text: `${list.slice(0, 3).map((x) => `${x.n} ${x.unit}${x.word}`).join("、")}${list.length > 3 ? "…" : ""}` } : { head: "後台還沒連上", text: "連上就看得到客人的訂單" };
}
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

function noData(s, at) {
  if (!s.key) { blank(at, { title: "連上你的後台", text: "連上就看得到客人的訂單。", body: NoKey() }); return; }
  if (s.err) { blank(at, { title: "打不開後台", text: s.err, body: html`<button class="btn btn-primary" type="button" @click=${() => refresh()}>再試一次</button>` }); return; }
  at.host.__sig = "wait";
  mount(at.host, html`<div class="of-wait" role="status"><span class="sr-only">正在拿訂單</span>${[0, 1, 2].map(() => html`<i class="skeleton"></i>`)}</div>`);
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
  const bad = (text) => { field.hidden = false; hint.textContent = text.trim() ? "這裡面沒有 QBI bot 的連結，回 LINE 把整則回覆複製過來" : "先把連結貼上來"; field.classList.add("is-error"); };
  const go = () => { if (!connect(input.value)) bad(input.value); };
  if (place().home) {
    const enter = (text) => { if (!connect(text)) return false; restart(); return true; };      // 重新打開一次：原本那邊交代過的事也會搬過來（console/boot.js）
    const paste = async () => {
      let text = "";
      try { text = await navigator.clipboard.readText(); } catch { /* 他按了不要、或這支手機不給：開輸入框自己貼 */ }
      if (text && enter(text)) return;
      if (text) bad(text); else { field.hidden = false; }
      input.focus();
    };
    return html`<ol class="of-steps">
        <li><b class="no">1</b><span>到官方帳號的 LINE 對話，傳「後台」</span></li>
        <li><b class="no">2</b><span>長按回覆的那一則，選「複製」</span></li>
        <li><b class="no">3</b><span>回到這裡，按「貼上」</span></li>
      </ol>
      <a class="btn btn-line btn-lg btn-block" href=${lineUrl()} target="_blank" rel="noopener">${icon("chat")}去 LINE 傳「後台」</a>
      <button class="btn btn-soft btn-lg btn-block" type="button" @click=${paste}>${icon("copy")}貼上</button>
      <div class="field" hidden ref=${(x) => { field = x; }}><label for="of-link">長按輸入框，選「貼上」</label>
        <input class="input" id="of-link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(x) => { input = x; }} @input=${() => { if (input.value.trim()) enter(input.value); }}>
        <p class="field-hint" ref=${(x) => { hint = x; }}>只有老闆的 LINE 拿得到這個連結，不要傳給別人。</p></div>`;
  }
  return html`<ol class="of-steps">
      <li><b class="no">1</b><span>到官方帳號的 LINE 對話，傳「後台」</span></li>
      <li><b class="no">2</b><span>點回覆裡「QBI bot」的連結，就連上了</span></li>
    </ol>
    <a class="btn btn-line btn-lg btn-block" href=${lineUrl()} target="_blank" rel="noopener">${icon("chat")}去 LINE 傳「後台」</a>
    <div class="field" ref=${(x) => { field = x; }}><label for="of-link">點了還是這一頁？把連結貼在這裡</label>
      <input class="input" id="of-link" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" ref=${(x) => { input = x; }}>
      <p class="field-hint" ref=${(x) => { hint = x; }}>只有老闆的 LINE 拿得到這個連結，不要傳給別人。</p></div>
    <button class="btn btn-soft btn-block" type="button" @click=${go}>連上</button>`;
}

/* ------------------------------------------------------------------ 動手前的確認 */

/** 會不會傳 LINE 給客人。true｜false｜自己寫一句（「不會」開頭的當成不會傳） */
export function LineNote(v) {
  const text = typeof v === "string" ? v : v ? "會傳 LINE 通知客人" : "不會傳訊息給客人", sends = !text.startsWith("不會");
  return html`<p class="of-line ${sends ? "" : "is-off"}">${icon(sends ? "chat" : "eye")}<span>${text}${sends && isDemo ? "（示範不會真的傳）" : ""}</span></p>`;
}

let working = false;
/**
 * 動手前的確認：ask({ title, body, line, yes, go, done })
 *   line：會不會傳 LINE（true｜false｜一句話；不寫就不提）
 *   go()：按下去做的事，回傳 act() 那種 Promise；檢查沒過就自己顯示哪裡要改、回傳 null，面板會留著；
 *         其實該開另一張面板的（例如最後一樣改成 0＝取消整張單），回傳一個函式，會先關掉這張再叫它
 *   done：做好之後說的話（字，或 (結果) => 字）；結果很多行就開一張面板給他看
 * 回傳 Promise：做成了＝伺服器的回覆，沒做＝null
 */
export function ask({ title, body = null, line, yes, no = "先不要", go, done }) {
  return new Promise((resolve) => {
    let yesBtn, noBtn, errEl, out = null;
    const s = openSheet({
      title: sp(title),
      className: "of-ask",
      body: html`${typeof body === "string" ? html`<p class="t-body">${sp(body)}</p>` : body}${line === undefined ? null : LineNote(line)}<p class="notice notice-hot of-err" role="alert" hidden ref=${(x) => { errEl = x; }}></p>`,
      foot: html`<button class="btn btn-soft" type="button" ref=${(x) => { noBtn = x; }} @click=${() => s.close()}>${no}</button><button class="btn btn-dark" type="button" ref=${(x) => { yesBtn = x; }} @click=${run}>${yes}</button>`,
      onClose: () => resolve(out),
    });
    async function run() {
      if (working) { toast("上一個動作還在處理，等一下", { icon: "hourglass" }); return; }
      const job = go();
      if (typeof job === "function") { s.close(); job(); return; }
      if (!job) return;
      working = true;
      errEl.hidden = true;
      yesBtn.disabled = true;
      yesBtn.textContent = "處理中…";
      try {
        const r = await job;
        if (!r.ok) throw Object.assign(new Error(r.text || "沒有成功，請再試一次。"), { known: true });
        out = r;
        s.close();
        tell(typeof done === "function" ? done(r) : done || r.text);
      } catch (e) {
        if (!e?.known) console.error(e);
        errEl.textContent = e?.known ? e.message : "沒有成功，請再試一次。";
        errEl.hidden = false;
        if (e?.lost || e?.stale) { yesBtn.hidden = true; noBtn.textContent = "我先看一下"; }      // 不確定做了沒、或這張單剛剛變了：先看過再說，不能照舊的畫面再按一次
        else { yesBtn.disabled = false; yesBtn.textContent = yes; }
        if (!s.el.isConnected) toast(errEl.textContent, { icon: "alert", ms: 4200 });      // 等的時候他把面板關了
      } finally { working = false; }
    }
  });
}
/** 做好了，順便說客人知不知道：LINE 有時候傳不出去（這個月的則數用完、客人封鎖了），要讓老闆知道得自己說 */
export const heard = (r, text) => (r.told ? `${text}，也通知客人了` : `${text}。LINE 沒有傳到客人，要自己跟他說`);
/** 結果：一兩句用提示，很多行就開面板 */
export function tell(text) {
  const t = sp(String(text || "好了"));
  if (t.split("\n").length > 2 || t.length > 46) openSheet({ title: "處理好了", body: html`<p class="t-body of-say">${t}</p>` });
  else toast(t.replace(/\n+/g, "，"), { ms: t.length > 18 ? 3200 : 2200 });
}

/* ------------------------------------------------------------------ 訂單的一列 */

/** 一排小圖，最多幾張；更多的寫 +3 */
export const Thumbs = (lines, max = 4) => {
  const list = lines.filter((l) => l.img || l.id), more = list.length - max;
  return html`<span class="of-pics" aria-hidden="true">${list.slice(0, more > 0 ? max - 1 : max).map((l) => Pic(l, "thumb-sm"))}${more > 0 ? html`<b class="num">+${more + 1}</b>` : null}</span>`;
};

/** 訂單的一句話：批發・24 件・後五碼 58213 */
export function orderLine(o) {
  const what = o.memOnly ? "會員費" : isFee(o) ? "補運費" : `${platName(o.plat)}・${num(o.qty)} 件`;
  return [what, o.paid5 && ["已回報匯款", "待確認"].includes(o.status) ? `後五碼 ${o.paid5}` : o.pay === "LINE Pay" ? "LINE Pay" : "", /VIP/.test(o.tier) ? "VIP" : ""].filter(Boolean).join("・");
}

/** 訂單列表裡的一張：名字、現在輪到誰、多少錢；下面一行小字、買的東西。要對帳的可以直接按「收到了」 */
export function OrderRow({ o, stage }) {
  const st = STAGES[stage], quick = stage === "check", pics = o.lines.some((l) => l.img || l.id);
  return html`<div class="of-o ${quick ? "is-quick" : ""} ${pics ? "" : "is-bare"}" data-id=${o.id}>
    <button class="of-o-main" type="button" @click=${() => nav.push("order", { id: o.id })}>
      <span class="of-o-top"><b class="t-title clamp-1">${o.name || "客人"}</b>${StateTag(st.cls, st.label)}${Yen(o.total, { size: 23, cls: "is-even" })}</span>
      <span class="of-o-sub">${orderLine(o)}・${rel(ms(o.at))}</span>
      ${pics ? Thumbs(o.lines, quick ? 4 : 6) : null}
    </button>
    ${quick ? html`<button class="btn btn-soft of-o-act" type="button" aria-label=${`${o.name}的 ${nt(o.total)} 收到了`} @click=${() => askPaid(orderOf(office.get().data, o.id) || o)}>收到了</button>` : null}
  </div>`;
}

/* ------------------------------------------------------------------ 好幾頁都會用到的動作 */

/** 收到錢了 */
export function askPaid(o) {
  const dg = o.plat === "daigou", self = dg && o.dg?.mode === "self", fee = isFee(o), known = fee && orderOf(office.get().data, refOf(o));
  return ask({
    title: `收到 ${nt(o.total)} 了？`,
    body: html`<dl class="cc-kv">${[["客人", o.name], ["付款方式", o.pay || "轉帳"], ["後五碼", o.paid5], ["補哪一張", known ? known.dg?.pname || known.id : ""]].filter((x) => x[1]).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
      <p class="t-body">${self ? "按了就把代購的資源包傳給客人，他就能自己下單。" : fee ? (known ? "運費收到了，接著把包裹寄出去。" : "客人沒寫是補哪一張的，收到之後再選。") : dg ? "按了就變成「要去買」。" : o.memOnly ? "按了會員就開通。" : "按了就開始湊單，先付款的先寄。"}</p>`,
    line: self ? "會傳 LINE：付款收到了，附上資源包" : "會傳 LINE：付款收到了",
    yes: "收到了",
    go: () => (dg ? actDg(o, { status: "已付款" }) : act(CMD.paid(o.id), { on: o, now: "已付款" })),
    done: (r) => heard(r, `${o.name}的錢收到了`),
  });
}

/** 出貨時會員的運費券會自動用掉（一般會員抵國內、VIP 國內國際都抵），用掉的那一段就不收 */
const couponNote = (tier) => (/VIP/.test(tier || "") ? "VIP 有運費券會自動抵掉" : /一般會員/.test(tier || "") ? "有運費券，國內會自動抵掉" : "");
/** 出貨後伺服器說運費是用券抵的 */
function couponUsed(text) {
  const m = /國內 (\S+?)・國際 (\S+)/.exec(text || "");
  const used = m ? [m[1] === "用券" ? "國內" : "", m[2].startsWith("用券") ? "國際" : ""].filter(Boolean) : [];
  return used.length ? `。${used.join("、")}運費用券抵掉了` : "";
}

/** 國際運費：直接填金額，或秤多重幫他算。tier：客人的會員等級（有運費券的要先講） */
export function FeeField({ dom = shipFee(), optional = true, tier = "" } = {}) {
  let amt, kg, sum;
  const read = () => (amt.value.trim() === "" ? null : Math.max(0, Math.round(Number(amt.value) || 0)));
  const total = () => { const n = read(); sum.textContent = n === null ? (optional ? "先空著也可以，之後再填、再通知客人。" : "填金額，或打幾公斤幫你算。") : `跟客人收：國內 ${dom}＋國際 ${num(n)}＝${nt(dom + n)}`; if (couponNote(tier)) sum.textContent = `${sum.textContent.replace(/。$/, "")}。${couponNote(tier)}`; };
  const node = html`<div class="field of-fee">
    <label for="of-intl">國際運費</label>
    <div class="of-fee-row">
      <span class="input-affix"><input class="input" id="of-intl" type="text" inputmode="numeric" autocomplete="off" placeholder="0" ref=${(x) => { amt = x; }} @input=${() => { amt.value = half(amt.value).replace(/[^\d]/g, "").slice(0, 5); kg.value = ""; total(); }}><span class="affix">元</span></span>
      <span class="input-affix"><input class="input" type="text" inputmode="decimal" autocomplete="off" aria-label="包裹幾公斤，幫你算運費" placeholder="幾公斤" ref=${(x) => { kg = x; }} @input=${() => { kg.value = half(kg.value).replace(/[^\d.]/g, "").slice(0, 5); if (Number(kg.value) > 0) amt.value = String(shipFee({ kind: "intl", kg: Number(kg.value) })); total(); }}><span class="affix">公斤</span></span>
    </div>
    <p class="field-hint" ref=${(x) => { sum = x; }}></p>
  </div>`;
  total();
  return { node, read, kg: () => Number(kg.value) || 0, dom };
}

/** 寄件代碼。hint：下面那句說明 */
export function CodeField({ hint = "還沒拿到可以先空著。" } = {}) {
  let input;
  const node = html`<div class="field"><label for="of-code">賣貨便寄件代碼</label>
    <input class="input num" id="of-code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="E63000000000" ref=${(x) => { input = x; }} @blur=${() => { input.value = cleanCode(input.value); }}>
    <p class="field-hint">${hint}</p></div>`;
  return { node, read: () => cleanCode(input.value) };
}

/** 寄出批發／女裝的貨。who：「全部」「已到貨」或廠商名 */
export function askShip(o, who = "全部") {
  const code = CodeField(), fee = FeeField({ tier: o.tier }), part = who === "全部" ? null : who === "已到貨" ? leftOf(o).filter((g) => g.k === "arr").map((g) => g.m).join("、") : who;
  const rest = part && leftOf(o).filter((g) => (who === "已到貨" ? g.k !== "arr" : g.m !== who)).length;
  return ask({
    title: `寄給${o.name}`,
    body: html`${part ? html`<p class="t-body">這次寄：<b>${part}</b>${rest ? `，還有 ${rest} 家之後再寄。` : "。"}</p>` : null}${code.node}${fee.node}`,
    line: "會傳 LINE：寄出了、寄件代碼、運費多少",
    yes: "寄出",
    go: () => act(CMD.ship(o.id, who, { code: code.read(), intl: fee.read() }), { on: o, now: rest ? null : "已出貨" }),
    done: (r) => heard(r, `${o.name}的貨寄出了`) + couponUsed(r.text),
  });
}

/** 之後才知道的國際運費 */
export function askIntl(o) {
  const fee = FeeField({ optional: false });
  return ask({
    title: "國際運費多少？",
    body: fee.node,
    line: "會傳 LINE：這次的運費合計",
    yes: "填好了",
    go: () => { const n = fee.read(); if (n === null) { fee.node.classList.add("is-error"); return null; } return act(CMD.intl(o.id, n), { on: o }); },
    done: (r) => heard(r, `${o.name}的運費填好了`),
  });
}

/** 代購到貨：跟客人說要付多少運費。寫法要讓客人的 app 看得出總數（＝438） */
export function askArrived(o) {
  const fee = FeeField({ optional: false });
  return ask({
    title: "到貨了，跟客人收運費",
    body: fee.node,
    line: "會傳 LINE：到貨了，請客人付運費",
    yes: "通知客人",
    go: () => {
      const n = fee.read(), kg = fee.kg();
      if (n === null) { fee.node.classList.add("is-error"); return null; }
      return actDg(o, { status: "已到貨-待收運費", fee: `國際運費${kg ? ` ${kg} 公斤` : ""} NT$${num(n)}＋賣貨便 ${fee.dom}＝${num(n + fee.dom)}` });
    },
    done: (r) => heard(r, `${o.name}的運費填好了`),
  });
}

/** 代購寄出。運費還沒在這裡收到的（客人用別的方式付），先提醒要收多少 */
export function askDgShip(o) {
  const code = CodeField(), due = dueOf(o), owed = o.status === "已到貨-待收運費" && !lookup(office.get().data).paid.has(o.id);
  return ask({ title: `寄給${o.name}`, body: html`${owed ? html`<p class="notice notice-need">${icon("alert")}<span>${due ? `運費 ${nt(due)} ` : "運費"}收到了再寄。</span></p>` : null}${code.node}`, line: "會傳 LINE：寄出了、寄件代碼", yes: "寄出", go: () => actDg(o, { status: "已出貨", track: code.read() }), done: (r) => heard(r, `${o.name}的代購寄出了`) });
}

/** 這筆運費是補哪一張的：客人沒寫、寫錯的時候，老闆從他的代購單裡選。金額剛好對得上的先幫他選好，還是要他按 */
export function askMatch(o) {
  const d = office.get().data, { paid } = lookup(d), list = feeChoices(d, o), same = list.filter((g) => g.status === "已到貨-待收運費" && !paid.has(g.id) && dueOf(g) === o.total);
  let pick = same.length === 1 ? same[0].id : "", box;
  const word = (g) => (g.status === "已出貨" ? "寄出了" : paid.has(g.id) ? "運費收過了" : dueOf(g) ? `在等運費 ${nt(dueOf(g))}` : "在等運費");
  const draw = () => mount(box, list.map((g) => html`<button class="choice ${g.id === pick ? "is-on" : ""}" type="button" aria-pressed=${String(g.id === pick)} @click=${() => { pick = g.id; draw(); }}><b class="t-name clamp-2">${g.dg?.pname || g.id}</b><span class="t-caption">${word(g)}・${md(ms(g.at))} 下單</span></button>`));
  return ask({
    title: `${nt(o.total)} 是補哪一張？`,
    body: html`<div class="choices" ref=${(x) => { box = x; draw(); }}></div>`,
    line: false,
    yes: "就是這張",
    go: () => { if (!pick) { toast("先選是哪一張", { icon: "info" }); return null; } return actDg(o, { ref: pick }, false); },
    done: () => (orderOf(office.get().data, pick)?.status === "已到貨-待收運費" ? "對好了，那張可以寄了" : "對好了"),
  });
}
