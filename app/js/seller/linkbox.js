// 我的商城 — 「連結」那一塊：這個商品（或整家店）的網址、複製、看客人點開的樣子。
// 正式版：先把店面發布出去，確定客人真的打得開，才說「可以用了」。
// 網路上放的是他另一支手機（或另一個瀏覽器）上的那一份：說清楚這個連結打開會是什麼，旁邊一顆按鈕換成這一份。
// 預覽版沒有伺服器：網址是示範的（.example 不會連到誰），可以先按「看客人點開的樣子」把流程走一遍。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { confirmSheet, toast } from "../core/sheet.js";
import { isLive } from "../data/session.js";
import { getListing, listingsView } from "../data/seller.js";
import { mallsync } from "../data/mallsync.js";
import { copyText } from "./kit.js";

const DEMO_URL = "https://my-shop.example";       // 示範網址：.example 是保留給範例用的

/** 正式版拿真的連結並發布；預覽版回示範網址。回傳 { url, real, ready（Promise：發布好了沒；失敗會丟出看得懂的錯誤） } */
export function linkFor(listingId = "") {
  if (!isLive()) return { url: `${DEMO_URL}/${listingId ? `?p=${listingId}` : ""}`, real: false, ready: Promise.resolve() };
  const live = import("../live/mall.js");
  const ready = live.then(async (m) => {
    const r = await m.publish();
    if (!r.ok) throw new Error("現在還不能發布，請確認 VIP 還在期限內。");
    if (!r.same) return;
    // 內容沒變所以沒有送：順便看一下網路上放的還是不是這一份（一分鐘內看過就不再問；看不到就算了，上次發布好的還在）
    await m.sync().catch(() => {});
    if (mallsync.get().other) throw Object.assign(new Error("網路上放的是另一份商城"), { data: { other: true } });
  });
  return { url: "", real: true, live, ready };
}
export const TAKE = { title: "換成這支手機上的商城？", text: "客人點連結，看到的會變成這支手機上的商品、售價和裝潢。另一份不會不見，之後在那邊也可以再換回去。", yes: "換成這支的", no: "先不要" };
/** 換成這支手機上的那一份（先問過店家才叫）：{ ok, text } */
export async function takeIt() {
  try { const r = await (await import("../live/mall.js")).takeOver(); if (!r.ok) throw new Error("現在還不能發布，請確認 VIP 還在期限內。"); }
  catch (e) { return { ok: false, text: `還沒換：${e.known || !e.name || e.name === "Error" ? e.message : "發布沒有成功，等一下再試一次。"}` }; }
  return { ok: true, text: "換好了，客人看到的是這支手機上的商城" };
}
/** 網路上放的是別支手機的那一份：問過店家，才換成這一份。換好了回傳 true */
export async function askTakeOver() {
  if (!(await confirmSheet(TAKE))) return false;
  const { ok, text } = await takeIt();
  toast(text, ok ? { icon: "check" } : { icon: "alert", ms: 4200 });
  return ok;
}

/**
 * 這一款，客人點連結看不看得到：ok 看得到｜off 現在沒在賣（開關關著、或暫停）｜cut 連結上的款數滿了，這款排在後面沒放上去。
 * 整家店的連結（沒給代號）一律 ok。max＝連結上最多放幾款（伺服器上次發布時說的；0＝還不知道，當作都放得下）
 */
export function linkState(listingId, max = mallsync.get().pubMax) {
  if (!listingId) return "ok";
  const l = getListing(listingId);
  if (!l || !l.on) return "off";
  const i = listingsView({ onlyOn: true }).findIndex((v) => v.listing.id === listingId);
  return i < 0 ? "off" : max > 0 && i >= max ? "cut" : "ok";
}
const STATE_SAY = {
  off: "這款現在沒在賣，客人點這個連結看不到它。把上面的開關打開，連結就能用。",
  cut: (max) => `連結上最多放 ${max} 款，這款排在後面沒放上去，客人點這個連結看不到它。先把不賣的款下架或關掉，它就會補上去。`,
};

/**
 * 連結下面那句話：{ text, warn }。這款客人看不到（沒在賣、沒放上去）先講；再來才是發布的狀況。
 * real 正式版的真連結｜other 網路上放的是別支手機的那一份｜failed 發布失敗的那句話｜ready 發布好了
 */
export function linkSay({ listingId = "", real, other, failed, ready }) {
  const st = linkState(listingId), one = !!listingId;
  if (other) return { text: `客人現在看到的，是你在另一支手機（或另一個瀏覽器）上的商城${one ? "，那裡沒有這一款，所以這個連結還不能用" : "，這個連結打開就是那一份"}。`, warn: true };
  if (st !== "ok") return { text: st === "cut" ? STATE_SAY.cut(mallsync.get().pubMax) : STATE_SAY.off, warn: true };
  if (failed) return { text: failed, warn: true };
  if (!real) return { text: "這是示範網址，還不能打開。正式版這裡會是真的連結，丟給客人就能下單。", warn: false };
  return { text: !ready ? "正在把你的商城放到網路上…" : `連結可以用了。客人點開就是${one ? "這個商品" : "你的店"}，不用登入就能下單。`, warn: false };
}
/** 發布沒成功：我們自己丟的錯誤照寫，其他的說一句白話 */
export const linkFail = (e) => `連結還不能用：${e.known || !e.name || e.name === "Error" ? e.message : "發布沒有成功"}`;
/**
 * LinkBox({ listingId, onUrl }) → 一塊：網址＋狀態＋「複製連結」「看客人點開的樣子」。回傳的那一塊有 refresh()：這款的開關切了，下面那句話跟著換
 * listingId 不給就是整家店。onUrl(url)：正式版拿到真的網址時通知（分享的文字要跟著換）
 */
export function LinkBox({ listingId = "", onUrl } = {}) {
  const link = linkFor(listingId);
  let urlEl, sayEl, copyBtn, swapBtn, url = link.url;
  let ready = !link.real, failed = "", other = false;            // 發布好了沒（預覽版不用發布）；發布失敗的那句話；網路上放的是別支手機的那一份
  const paint = () => {
    const { text, warn } = linkSay({ listingId, real: link.real, other, failed, ready });
    swapBtn.hidden = !other;
    sayEl.textContent = text; sayEl.className = `t-caption ${warn ? "t-warn" : "t-2"}`;
  };
  const el = html`<div class="soft-box col g3 sl-link">
    <span class="sl-link-url num" ref=${(x) => { urlEl = x; }}>${url || "連結準備中…"}</span>
    <span class="t-caption t-2" aria-live="polite" ref=${(x) => { sayEl = x; }}></span>
    <div class="row g3">
      <button class="btn btn-soft grow" type="button" disabled=${link.real} ref=${(x) => { copyBtn = x; }} @click=${() => copyText(url, { done: link.real ? "連結複製好了，貼給客人就能下單" : "示範網址複製好了（還不能打開）" })}>${icon("copy")}複製連結</button>
      <button class="btn btn-ghost grow" type="button" @click=${() => nav.push("storefront", listingId ? { p: listingId } : {})}>${icon("eye")}看客人點開的樣子</button>
    </div>
    <button class="btn btn-soft btn-block" type="button" hidden ref=${(x) => { swapBtn = x; }} @click=${async () => { if (await askTakeOver()) { ready = true; other = false; failed = ""; paint(); } }}>${icon("refresh")}換成這支手機上的</button>
  </div>`;
  if (link.real) {
    link.live.then((m) => { url = m.linkOf(listingId); urlEl.textContent = url; copyBtn.disabled = false; if (onUrl) onUrl(url); }).catch(() => {});
    link.ready.then(() => { ready = true; failed = ""; paint(); },
      (e) => { other = !!e.data?.other; failed = linkFail(e); paint(); });
  }
  paint();
  el.refresh = paint;
  return el;
}
