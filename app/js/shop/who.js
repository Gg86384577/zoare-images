// 客人版 — 登入的三顆按鈕，和跟帳號有關的面板：以前用 LINE 買過嗎、兩個帳號要不要合、登入方式、刪除帳號。
// 要說的話、什麼時候可以按在 data/who.js；跟伺服器講話在 live/shop.js；這裡只管排。
// 示範版（沒連伺服器）每一顆都能按：不會真的去登入，進去的是示範資料。
import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav, restart } from "../core/app.js";
import { place } from "../core/place.js";
import { openSheet, confirmSheet, toast } from "../core/sheet.js";
import { LIVE } from "../config.js";
import { session, isLive, resetSession, logout } from "../data/session.js";
import { favs } from "../data/favs.js";
import { wishes } from "../data/wish.js";
import { seedNotes, clearNotes } from "../data/notes.js";
import { WAYS, ASK_OLD, CANT_MERGE, DEMO, GOING, STAY, waysOf, waysView, dropSay, goneSay, mergeSay, mergedSay, lineFirst, keepWay, clearWay } from "../data/who.js";

/** 現在可以用哪幾種登入：正式版看伺服器開了哪幾種，示範版三種都放 */
export const haveNow = () => (LIVE ? LIVE.ways || ["line"] : WAYS.map((w) => w[0]));
const server = () => import("../live/shop.js");

/** 三家的標誌，都照他們自己的樣子 */
export const WayMark = (way) => ({
  line: () => html`<svg class="wy-mark is-line" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>`,
  apple: () => html`<svg class="wy-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>`,
  google: () => html`<svg class="wy-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V28.9181H37.4434C36.9055 31.8988 35.177 34.5356 32.6461 36.2111V42.2078H40.3801C44.9217 38.0278 47.532 31.8547 47.532 24.5528Z"/><path fill="#34A853" d="M24.48 48.0016C30.9529 48.0016 36.4116 45.8764 40.3888 42.2078L32.6549 36.2111C30.5031 37.675 27.7252 38.5039 24.4888 38.5039C18.2275 38.5039 12.9187 34.2798 11.0139 28.6006H3.03296V34.7825C7.10718 42.8868 15.4056 48.0016 24.48 48.0016Z"/><path fill="#FBBC04" d="M11.0051 28.6006C9.99973 25.6199 9.99973 22.3922 11.0051 19.4115V13.2296H3.03298C-0.371021 20.0112 -0.371021 28.0009 3.03298 34.7825L11.0051 28.6006Z"/><path fill="#EA4335" d="M24.48 9.49932C27.9016 9.44641 31.2086 10.7339 33.6866 13.0973L40.5387 6.24523C36.2 2.17101 30.4414 -0.068932 24.48 0.00161733C15.4055 0.00161733 7.10718 5.11644 3.03296 13.2296L11.005 19.4115C12.901 13.7235 18.2187 9.49932 24.48 9.49932Z"/></svg>`,
}[way]());

/** 登入的按鈕：一樣大、一樣高。ways＝data/who.js 的 loginView 給的；go(哪一種) 丟錯誤就是沒去成，說原因、按鈕恢復 */
export function WayButtons(ways, go) {
  let busy = false;
  const rest = () => { busy = false; for (const b of box.children) { b.classList.remove("is-off"); b.removeAttribute("aria-busy"); b.replaceChildren(...face(ways[b.dataset.i])); } };
  const face = (w) => [WayMark(w.way), html`<span>${w.label}</span>`];
  async function press(b, w) {
    if (busy) return;
    busy = true;
    for (const x of box.children) x.classList.toggle("is-off", x !== b);
    b.setAttribute("aria-busy", "true");
    b.replaceChildren(icon("refresh", "wy-mark is-spinning"), html`<span>${w.busy}</span>`);
    window.addEventListener("pageshow", rest, { once: true });      // 到了登入頁又按上一頁回來的：畫面還是剛剛那樣，要恢復
    try { await go(w.way); setTimeout(rest, 8000); } catch (e) { rest(); toast(e.message, { icon: "alert", ms: 5200 }); }
  }
  const box = html`<div class="wy-btns">${ways.map((w, i) => html`<button class=${`btn btn-lg btn-block wy-${w.way}`} type="button" data-i=${i} @click=${(e) => press(e.currentTarget, w)}>${face(w)}</button>`)}</div>`;
  return box;
}

/* ------------------------------------------------------------------ 剛登入進來，要接著問他的 */

const demoWays = (ways) => session.set((s) => ({ ...s, user: { ...s.user, ways } }));
/** 示範版：按哪一個都是進去看示範資料。用 LINE 的沒有通知（都傳到他的 LINE）。回傳進去之後要接著問的（跟 live/shop.js 的 todo 一樣）；不碰畫面 */
export function demoSign(way) {
  demoWays([way]);
  keepWay(way);
  if (way === "line") clearNotes(); else seedNotes();
  return way === "line" ? null : { ask: "old", way };
}
/** 示範版：加上、拿掉一種登入，說以前用 LINE 買過。都只改這台裝置上的，回傳要說給他聽的那一句；不碰畫面 */
export function demoAdd(way) { const mine = waysOf(session.get().user); demoWays(way === "line" ? ["line", ...mine] : [...mine, way]); if (way === "line") clearNotes(); return DEMO.add(way); }
export function demoDrop(way) { demoWays(waysOf(session.get().user).filter((w) => w !== way)); return DEMO.drop(way); }
export function demoOld() { demoWays(["line", ...waysOf(session.get().user).filter((w) => w !== "line")]); clearNotes(); return DEMO.old; }
/** 示範版：刪除帳號，把這台裝置上 goneSay 寫的那些清掉；不碰畫面 */
export function demoGone() { resetSession(); favs.reset(); wishes.reset(); clearNotes(); clearWay(); }
export function demoIn(way) {
  const next = demoSign(way);
  nav.pop({ door: true });
  if (next) setTimeout(() => follow(next), 1500);
}

/** 打開之後接著問：第一次用 Google、Apple 來的，問以前用 LINE 買過嗎；剛登入另一種的，跟現在這個帳號接在一起（live/shop.js 的 todo） */
export async function follow(x) {
  if (x.join) return joinUp(x.join);
  if (x.ask !== "old" || !(await confirmSheet(ASK_OLD))) return;
  if (isLive()) return (await server()).oldLine().catch((e) => toast(e.message, { icon: "alert", ms: 5200 }));
  toast(demoOld(), { icon: "info", ms: 4600 });
}

/** 沒收到回應、太多人：再按一次就好；其他的是真的不行 */
const retry = (e) => e.net || e.data?.busy;
const sorry = (say, text) => { const s = openSheet({ title: say.title, body: html`<p class="t-body">${text}</p>`, foot: html`<button class="btn btn-primary" type="button" @click=${() => s.close()}>${say.yes}</button>` }); };
/** 連不上的：票還留著，再按一次就接著做 */
const again = (e, run) => toast(e.message, { icon: "alert", action: GOING.again, onAction: run, ms: 9000 });

async function joinUp(back) {
  const live = await server(), stop = (e) => (e.login ? null : retry(e) ? again(e, () => joinUp(back)) : sorry(CANT_MERGE, e.message));
  const slow = setTimeout(() => toast(GOING.join(back.way), { icon: "link" }), 700), done = () => clearTimeout(slow);      // 一下子就好的，不用多說這一句
  let look;
  try { look = await live.peek(back); } catch (e) { done(); return stop(e); }
  if (look.empty) return live.join(back).catch(stop).then(done);      // 剛開的帳號，沒有東西要搬：不用問
  done();
  if (look.same) return toast(mergedSay(look), { icon: "check", ms: 4200 });
  const say = mergeSay(look);
  let yes, err, busy = false;
  const go = async () => {
    if (busy) return;
    busy = true; err.hidden = true;
    yes.replaceChildren(icon("refresh", "is-spinning"), say.busy);
    try { await live.join(back); s.close("joined"); } catch (e) { if (e.login) return s.close("joined"); busy = false; yes.textContent = say.yes; err.hidden = false; err.lastElementChild.textContent = e.message; }
  };
  const Side = (who, name, note) => html`<li>${WayMark(who.way)}<span class="col grow"><b class="t-title">${name}</b><span class="t-caption t-2">${note}</span></span></li>`;
  const s = openSheet({
    title: say.title,
    body: html`<ul class="wy-two">${Side(look.join, say.join, say.from)}${Side(look.keep, say.keep, say.to)}</ul>
      <p class="t-body">${say.text}</p><p class="t-caption t-2">${say.note}</p>
      <p class="notice notice-hot" role="alert" hidden ref=${(n) => { err = n; }}>${icon("alert")}<span></span></p>`,
    foot: html`<button class="btn btn-ghost" type="button" @click=${() => s.close()}>${say.no}</button><button class="btn btn-primary" type="button" ref=${(n) => { yes = n; }} @click=${go}>${say.yes}</button>`,
    onClose: (r) => { if (r !== "joined" && !busy) live.skipJoin(); },
  });
}

/* ------------------------------------------------------------------ 我的 → 登入方式 */

export function openWays() {
  let host, note;
  const mine = () => waysOf(session.get().user), view = () => waysView({ mine: mine(), have: haveNow(), inside: !!LIVE && place().inside });
  async function add(w) {
    if (!isLive()) { const text = demoAdd(w); paint(); return toast(text, { icon: "info", ms: 4600 }); }
    const live = await server(), p = place();
    if (w === "line" && p.home && p.os === "ios") { if (await confirmSheet(lineFirst(mine()[0]))) { s.close(); logout(); } return; }      // LINE 登入完會停在別的瀏覽器，接不回來
    try { await live.addWay(w); } catch (e) { toast(e.message, { icon: "alert", ms: 5200 }); }
  }
  async function drop(w) {
    const say = dropSay(w);
    if (!(await confirmSheet(say))) return;
    if (!isLive()) { const text = demoDrop(w); paint(); return toast(text, { icon: "info", ms: 4600 }); }
    try { await (await server()).dropWay(w); paint(); toast(say.done); } catch (e) { if (e.login) s.close(); else toast(e.message, { icon: "alert", ms: 5200 }); }
  }
  function paint() {
    const v = view();
    mount(host, v.rows.map((r) => html`<li class="list-row">${WayMark(r.way)}<span class="col grow"><b class="t-body t-strong">${r.name}</b>${r.note ? html`<span class="t-caption t-2">${r.note}</span>` : null}</span>
      ${r.act ? html`<button class=${`btn ${r.act === "add" ? "btn-soft" : "btn-plain"}`} type="button" aria-label=${`${r.go} ${r.name}`} @click=${() => (r.act === "add" ? add(r.way) : drop(r.way))}>${r.go}</button>` : null}</li>`));
    note.textContent = v.note;
  }
  const s = openSheet({ title: waysView().title, body: html`<ul class="list is-plain wy-rows" ref=${(n) => { host = n; }}></ul><p class="t-caption t-2" ref=${(n) => { note = n; }}></p>` });
  paint();
}

/* ------------------------------------------------------------------ 我的 → 刪除帳號 */

/** 先看會怎樣（有沒有要等的訂單、會不見什麼），寫清楚；同一顆按鈕要按兩次才真的做。要等訂單寄出的先登記，登記過的可以反悔 */
export async function openDelete() {
  const live = isLive() ? await server() : null;
  let seen, say, btn, err, sure = false, busy = false;
  const s = openSheet({ title: goneSay().title, body: html`<p class="t-body t-2" aria-live="polite">${GOING.look}</p>` }), foot = html`<footer class="sheet-foot"></footer>`;
  s.el.append(foot);
  foot.hidden = true;
  const Close = (text, main) => html`<button class=${`btn ${main ? "btn-primary" : "btn-ghost"}`} type="button" @click=${() => s.close()}>${text}</button>`;
  const told = (t) => { err.hidden = !t; err.lastElementChild.textContent = t; };
  /** 沒做成：剛剛又多了一張單（伺服器附上新的樣子）就再看一次；其他的說原因，按鈕恢復 */
  function oops(e) {
    busy = sure = false;
    if (e.login) return s.close();
    if (e.data?.open) return paint(e.data, e.message);
    if (btn) { btn.textContent = say.yes; btn.classList.remove("wy-danger"); }
    told(e.message);
  }
  async function go() {
    if (busy) return;
    if (!sure) { sure = true; btn.textContent = say.sure; btn.classList.add("wy-danger"); return; }
    busy = true; told("");
    btn.replaceChildren(icon("refresh", "is-spinning"), say.busy);
    try {
      if (!live) { demoGone(); toast(say.done, { icon: "trash" }); restart(); return s.close(); }
      const r = await live.erase(seen);
      busy = false;
      if (r) { paint(r); s.el.focus({ preventScroll: true }); } else s.close();      // 焦點回到面板：旁白會唸新的標題（剛剛那顆按鈕已經不在了）
    } catch (e) { oops(e); }
  }
  async function undo() {
    if (busy) return;
    busy = true;
    try { await live.stay(); s.close(); toast(STAY, { icon: "check" }); } catch (e) { oops(e); }
  }
  function paint(v, why = "") {
    seen = v; say = goneSay(v, !!live); sure = false; btn = null;
    foot.hidden = false;
    s.el.querySelector(".sheet-head h2").textContent = say.title;
    s.el.setAttribute("aria-label", say.title);
    mount(s.body, html`<p class="t-body">${say.text}</p>
      ${say.open?.length ? html`<div class="list is-plain">${say.open.map((id) => html`<button class="list-row" type="button" @click=${() => nav.push("order", { id })}><b class="t-body t-strong grow">訂單 ${id}</b>${icon("chev-r", "chev")}</button>`)}</div>` : null}
      ${say.gone ? html`<ul class="wy-gone">${say.gone.map((t) => html`<li>${icon("x")}<span>${t}</span></li>`)}</ul>` : null}${say.keep ? html`<p class="t-caption t-2">${say.keep}</p>` : null}
      <p class="notice notice-hot" role="alert" hidden ref=${(n) => { err = n; }}>${icon("alert")}<span></span></p>`);
    mount(foot, html`${say.undo ? html`<button class="btn btn-ghost" type="button" @click=${undo}>${say.undo}</button>` : Close(say.no)}${say.yes ? html`<button class="btn btn-soft" type="button" ref=${(n) => { btn = n; }} @click=${go}>${say.yes}</button>` : Close(say.no, true)}`);
    if (why) told(why);
  }
  if (!live) return paint({});
  const look = async () => {
    try { paint(await live.erase()); } catch (e) {
      if (e.login) return s.close();
      foot.hidden = false;
      mount(s.body, html`<p class="t-body">${e.message}</p>`);
      mount(foot, retry(e) ? html`${Close(goneSay().no)}<button class="btn btn-primary" type="button" @click=${look}>${GOING.again}</button>` : Close(CANT_MERGE.yes, true));
    }
  };
  return look();
}
