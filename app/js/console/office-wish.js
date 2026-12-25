// 調度台 — 後台｜客人的許願：客人想要、商城還沒有的商品（客人在商城 app 的「許願」填的，js/shop/wish.js）
// 每一筆最重要的是「大概幾個、什麼時候訂」：跟廠商談的時候用得到，所以放在商品名稱下面、粗體。
// 回覆有四種：在找了（不傳 LINE）｜找到了｜上架了（要貼是哪一個商品，客人點了直接下單）｜找不到。後三種會用 LINE 告訴客人（officeask.js 的 wish）。

import { html } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { office, wishPic, wishesOf } from "../data/office.js";
import { fixLink, hostOf } from "../data/wishrules.js";
import { live, FreshBtn, DemoTag, ask } from "./office-ui.js";
import { WISHES, moreSay, wishRow } from "./officesay.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

const { page: PAGE } = WISHES;

/** 客人附的照片：放大看（不另外開網頁） */
const openPic = (w, src) => openSheet({ title: `${w.name}附的照片`, body: html`<div class="col g2"><img class="of-wish-big" src=${src} alt=${`${w.name}許願附的照片`}
  @error=${(e) => { const img = e.currentTarget; img.hidden = true; img.nextElementSibling.hidden = false; }}><p class="t-body t-2" hidden>${WISHES.gone}</p></div>` });

/** 一筆許願：誰、哪一區、想要什麼、大概幾個什麼時候訂、連結、照片、回過什麼 */
function Wish(w) {
  const pic = wishPic(w), link = fixLink(w.link) || "", x = wishRow(w);
  return html`<li class="of-wish" data-wish=${w.id}>
    <div class="of-o-top"><b class="t-title clamp-1">${x.name}</b><span class=${`badge of-sum ${x.fresh ? "badge-need" : ""}`}>${x.tag}</span></div>
    <span class="of-o-sub">${x.sub}</span>
    <div class="of-wish-b"><div class="col grow"><p class="of-wish-t">${x.text}</p><b class="t-name">${x.plan}</b></div>
      ${pic ? html`<button class="of-wish-pic" type="button" aria-label=${`看${w.name}附的照片`} @click=${() => openPic(w, pic)}><img src=${pic} alt="" loading="lazy"
        @error=${(e) => { const btn = e.currentTarget.parentElement; btn.hidden = true; btn.nextElementSibling.hidden = false; }}></button><span class="of-wish-nopic t-caption t-2" hidden>${WISHES.lost}</span>` : null}</div>
    ${link ? html`<a class="of-wish-link" href=${link} target="_blank" rel="noopener noreferrer">${icon("link")}<span class="clamp-1">${hostOf(link)}</span><span class="sr-only">（${WISHES.link}）</span>${icon("arrow-ur")}</a>` : null}
    <div class="of-cart-f"><p class="clamp-2">${x.said}</p>
      <button class="btn btn-soft" type="button" aria-label=${`${x.btn}${w.name}的許願`} @click=${() => ask("wish", w)}>${x.btn}</button></div></li>`;
}

export default function WishesScreen({ params: p }) {
  let host, shown = PAGE;
  const seg = Seg(WISHES.tabs, p.tab === "done" ? 1 : 0, (i) => { p.tab = i ? "done" : ""; shown = PAGE; draw(office.get().data); el.scrollEl.scrollTop = 0; }, "看還沒有結果的，還是回過的");
  const el = Screen({
    title: WISHES.title, back: true, right: html`${DemoTag()}${FreshBtn()}`,
    sub: WISHES.sub,
    mast: seg,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  function draw(d) {
    if (!d) return;
    const all = wishesOf(d), done = p.tab === "done", list = done ? all.done : all.open, more = moreSay(list.length, shown, PAGE, "個"), none = WISHES.none(done);
    paint(host, JSON.stringify([done, shown, list]), () => (list.length
      ? html`<section class="section part"><ul class="of-carts of-wishes">${list.slice(0, shown).map(Wish)}</ul>
          ${more ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>${more}</button>` : null}
          <p class="t-caption t-2">${WISHES.note(done)}</p></section>`
      : html`<div class="empty"><p class="t-title">${none[0]}</p><p class="t-caption t-2">${none[1]}</p></div>`));
  }
  return live(el, host, draw);
}
