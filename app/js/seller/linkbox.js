// 我的商城 — 「連結」那一塊：這個商品（或整家店）的網址、複製、看客人點開的樣子。
// 正式版：先把店面發布出去，確定客人真的打得開，才說「可以用了」。
// 預覽版沒有伺服器：網址是示範的（.example 不會連到誰），可以先按「看客人點開的樣子」把流程走一遍。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nav } from "../core/app.js";
import { isLive } from "../data/session.js";
import { copyText } from "./kit.js";

const DEMO_URL = "https://my-shop.example";       // 示範網址：.example 是保留給範例用的

/** 正式版拿真的連結並發布；預覽版回示範網址。回傳 { url, real, ready（Promise：發布好了沒；失敗會丟出看得懂的錯誤） } */
export function linkFor(listingId = "") {
  if (!isLive()) return { url: `${DEMO_URL}/${listingId ? `?p=${listingId}` : ""}`, real: false, ready: Promise.resolve() };
  const live = import("../live/mall.js");
  return { url: "", real: true, live, ready: live.then((m) => m.publish()).then((r) => { if (!r.ok) throw new Error("現在還不能發布，請確認 VIP 還在期限內。"); }) };
}

/**
 * LinkBox({ listingId, onUrl }) → 一塊：網址＋狀態＋「複製連結」「看客人點開的樣子」
 * listingId 不給就是整家店。onUrl(url)：正式版拿到真的網址時通知（分享的文字要跟著換）
 */
export function LinkBox({ listingId = "", onUrl } = {}) {
  const link = linkFor(listingId);
  let urlEl, sayEl, copyBtn, url = link.url;
  const say = (text, tone = "") => { sayEl.textContent = text; sayEl.className = `t-caption ${tone || "t-2"}`; };
  const el = html`<div class="soft-box col g3 sl-link">
    <span class="sl-link-url num" ref=${(x) => { urlEl = x; }}>${url || "連結準備中…"}</span>
    <span class="t-caption t-2" aria-live="polite" ref=${(x) => { sayEl = x; }}>${link.real ? "正在把你的商城放到網路上…" : "這是示範網址，還不能打開。正式版這裡會是真的連結，丟給客人就能下單。"}</span>
    <div class="row g3">
      <button class="btn btn-soft grow" type="button" disabled=${link.real} ref=${(x) => { copyBtn = x; }} @click=${() => copyText(url, { done: link.real ? "連結複製好了，貼給客人就能下單" : "示範網址複製好了（還不能打開）" })}>${icon("copy")}複製連結</button>
      <button class="btn btn-ghost grow" type="button" @click=${() => nav.push("storefront", listingId ? { p: listingId } : {})}>${icon("eye")}看客人點開的樣子</button>
    </div>
  </div>`;
  if (link.real) {
    link.live.then((m) => { url = m.linkOf(listingId); urlEl.textContent = url; copyBtn.disabled = false; if (onUrl) onUrl(url); }).catch(() => {});
    link.ready.then(() => say(listingId ? "連結可以用了。客人點開就是這個商品，不用登入就能下單。" : "連結可以用了。客人點開就是你的店，不用登入就能下單。"),
      (e) => say(`連結還不能用：${e.known || !e.name || e.name === "Error" ? e.message : "發布沒有成功"}`, "t-warn"));
  }
  return el;
}
