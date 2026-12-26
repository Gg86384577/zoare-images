// 我的商城 — 只有 VIP 可以開（老闆 12/24）。
// 不是 VIP 的人，從哪裡進來（分頁、商品頁的「上架」、任何一個商城的畫面）都先看到這一頁：
// 開商城可以做什麼、現在是什麼身分、一顆按鈕去升級。開過店、VIP 到期的，店先休息，資料都留著，續了就恢復。
// 伺服器那邊也會再檢查一次（app-mall.js）：不是 VIP，商城發不出去，客人點連結看到的是「休息中」。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { nt } from "../core/format.js";
import { Screen } from "../core/app.js";
import { toast, openSheet } from "../core/sheet.js";
import { TIERS } from "../data/rules.js";
import { canMall, isLive, liveTier, setTier } from "../data/session.js";
import { sells } from "../data/sells.js";
import { seller, rollup } from "../data/seller.js";
import { mallview, lostOrders, everOut } from "../data/mallsync.js";
import { ready, Loading, follow, copyText } from "./kit.js";
import { MiniFace, shopNow } from "./face.js";
import { DEFAULT_LOOK } from "./looks.js";

const MINI = 0.31;
export const WHAT = [
  ["store", "叫過的貨，點一下就上架", "售價照你的公式算，不用一個一個打"],
  ["link", "每個商品都有自己的連結", "丟給客人，點開就能直接下單"],
  ["list", "客人下的單自動整理", "誰買了什麼、還要再叫幾件，一次看完"],
];

/** 客人從連結下單時留的聯絡方式（同一個人留一樣的只寫一次） */
export const waysIn = (links = []) => [...new Map(links.filter((l) => l.contact).map((l) => [l.contact, l])).values()];
/** 一條聯絡方式，旁邊一顆複製 */
const contacts = (links) => waysIn(links).map((l) => html`<span class="row g3 sl-lock-contact">
  <span class="col grow g1"><span class="t-micro t-2">他留的聯絡方式${l.how ? `・${l.how}` : ""}</span><b class="t-name sl-po-contact">${l.contact}</b>${l.note ? html`<span class="t-caption t-2">備註：${l.note}</span>` : null}</span>
  <button class="btn btn-ghost shrink0" type="button" aria-label=${`複製聯絡方式 ${l.contact}`} @click=${() => copyText(l.contact, { done: "聯絡方式複製好了" })}>${icon("copy")}複製</button></span>`);

export const piecesOf = (roll, lost) => (roll?.pieces || 0) + lost.reduce((n, o) => n + o.qty, 0);
/** 這一頁寫的字：had＝開過店、VIP 到期（說「先休息」）；tier＝現在的身分。go 空的＝沒有按鈕（不賣方案的 app，data/sells.js：只說現在怎麼樣，不說要去買什麼） */
export const lockSay = (had, tier) => (!sells() ? {
  title: had ? ["VIP 到期了", "商城先休息"] : ["這個帳號", "沒有開商城"],
  sub: had ? "商品、售價、裝潢都還在。" : "有問題用 LINE 問我們。",
  part: had ? "休息的時候" : "",
  text: had ? "客人點你的連結會看到「休息中」，不能下單。已經下的單都還在。" : "",
  foot: "這裡只能看。",
  go: "",
} : {
  title: had ? ["VIP 到期了", "商城先休息"] : ["VIP 才能開", "自己的商城"],
  sub: had ? "續 VIP 就恢復。商品、售價、裝潢都還在。" : "把叫過的貨放上去賣，客人點連結就能下單。",
  part: had ? "休息的時候" : "開了可以做什麼",
  text: had ? "客人點你的連結會看到「休息中」，不能下單。已經下的單都還在。" : `你現在是${tier.name}。升級 VIP 就能開，每月 ${nt(TIERS.vip.fee)}。`,
  foot: had ? "這裡只能看。續 VIP 之後可以繼續整理、算運費。" : "這裡只能看。開好商城之後，「整理喊單」頁也找得到。",
  go: `${had ? "續 VIP" : "升級 VIP"}　${nt(TIERS.vip.fee)}／月`,
});
/** 已經下的單，一位一列：{ who, what, total, links } */
export const heldOrders = (roll, lost) => [
  ...(roll?.byBuyer || []).map((b) => ({ who: b.who, what: b.lines.map((l) => `${l.name}${l.pick ? `（${l.pick}）` : ""} ×${l.qty}`).join("、"), total: b.total, links: b.links || [] })),
  ...lost.map((o) => ({ who: o.who || "（沒寫名字）", what: `${o.name}${o.pick ? `（${o.pick}）` : ""} ×${o.qty}・${o.wait ? "商品資料這次沒有載入" : "這個商品已經下架了"}`, total: o.price * o.qty, links: [o] })),
];
/** 沒開過店的人看的那家樣品店 */
export const SAMPLE_STORE = { name: "你的店名", lineId: "", intro: "", open: true };
/** VIP 到期、或商城清掉重來的時候，客人已經下的單還是要看得到（只能看）：他才知道要出貨給誰、怎麼聯絡。roll＝喊單彙總（沒有店就是 null） */
export function openOrders(roll, lost, foot) {
  openSheet({ title: `客人已經下的單（${piecesOf(roll, lost)} 件）`, body: html`
    <ul class="sl-lock-orders">${heldOrders(roll, lost).map((x) => html`<li class="col g3">
      <span class="row g4 sl-lock-who"><span class="col grow g1"><span class="t-title clamp-1">${x.who}</span><span class="t-caption t-2">${x.what}</span></span>
      <b class="num shrink0">${nt(x.total)}</b></span>${contacts(x.links)}</li>`)}</ul>
    <p class="t-caption t-2">${foot}</p>` });
}

/** 「VIP 才能開」那一頁。開過店的（VIP 到期）說的是「先休息」 */
export function Locked({ nav }) {
  if (!ready()) return Loading("我的商城");
  const had = !!seller.get().store.name, root = nav.depth <= 1, say = lockSay(had, TIERS[liveTier()]), roll = had ? rollup() : null;
  const lost = lostOrders(), pieces = piecesOf(roll, lost);
  const proof = html`<span class="sl-proof" aria-hidden="true"></span>`;
  mount(proof, MiniFace(shopNow(had ? { samples: true } : { look: DEFAULT_LOOK, store: SAMPLE_STORE, samples: true }), MINI));
  const body = html`
    <header class="section sb-top pg-pink sl-head">
      <div class="sl-head-say">
        <h1 class="sl-head-t" data-title>${say.title[0]}<br>${say.title[1]}</h1>
        <div class="t-caption t-2 sl-keep">${say.sub}</div>
      </div>
      ${proof}
    </header>
    <section class="section part sl-guide sl-lock">
      <div class="col g1"><h2 class="t-h1">${say.part}</h2>
        <p class="t-body t-2">${say.text}</p></div>
      ${pieces ? html`<button class="btn btn-soft" type="button" @click=${() => openOrders(roll, lost, say.foot)}>${icon("list")}看客人已經下的單（${pieces} 件）</button>` : null}
      <ol>${WHAT.map(([ic, a, b]) => html`<li><span class="sl-lock-ic" aria-hidden="true">${icon(ic)}</span><span class="col grow"><span class="t-title">${a}</span><span class="t-caption t-2">${b}</span></span></li>`)}</ol>
      ${isLive() ? null : html`<button class="btn btn-plain sl-left" type="button" @click=${() => { setTier("vip"); toast("示範：已經切成 VIP。到「我的」可以切回來", { icon: "eye", ms: 3600 }); nav.refresh(); }}>${icon("eye")}示範：用 VIP 身分看看</button>`}
    </section>`;
  const el = Screen({
    title: "我的商城", mast: "own", pg: "pink", brand: root, root, back: !root, className: "sl sl-locked", body,
    cta: html`<button class="btn btn-primary btn-lg" type="button" @click=${() => nav.push("member")}>${icon("crown")}${say.go}</button>`,
  });
  // 開過店的：到期前客人從連結下的單可能還沒收進來，這裡收一次（收到了畫面跟著更新）
  if ((had || everOut()) && isLive()) { follow(el, [mallview]); import("../live/mall.js").then((m) => m.sync()).catch(() => {}); }
  return el;
}

/** 把一個商城的畫面包起來：是 VIP 才給看，不是就看到上面那一頁（main-shop.js 每一個商城的畫面都包） */
export const vipOnly = (mod) => ({ default: (ctx) => (canMall() ? mod.default(ctx) : Locked(ctx)) });
