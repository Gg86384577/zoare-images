// 調度台 — 後台｜客人的許願：客人想要、商城還沒有的商品（客人在商城 app 的「許願」填的，js/shop/wish.js）
// 每一筆最重要的是「大概幾個、什麼時候訂」：跟廠商談的時候用得到，所以放在商品名稱下面、粗體。
// 回覆有四種：在找了（不傳 LINE）｜找到了｜上架了（要貼是哪一個商品，客人點了直接下單）｜找不到。後三種會用 LINE 告訴客人。

import { html, mount } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { Screen } from "../core/app.js";
import { openSheet } from "../core/sheet.js";
import { rel } from "../core/format.js";
import { office, replyWish, wishPic, wishesOf } from "../data/office.js";
import { WISH_LIMIT, checkReply, fixLink, hostOf, planText, whereText } from "../data/wishrules.js";
import { live, FreshBtn, DemoTag, ask, LineNote } from "./office-ui.js";
import { Seg } from "./modules.js";
import { paint } from "./inbox.js";

const PAGE = 30;
/** 老闆這邊看到的狀態（客人那邊「新的」寫的是「已送出」） */
const LABEL = { new: "新的", look: "在找了", found: "找到了", listed: "上架了", none: "找不到" };
const CHOICES = [["look", "在找了", "先跟他說一聲"], ["found", "找到了", "可以訂了"], ["listed", "上架了", "貼上商品"], ["none", "找不到", "這次沒有"]];
/** 每一種結果會不會傳 LINE（「不會」開頭的＝不傳） */
const LINE = { look: "不會傳 LINE，他打開 app 看得到「在找了」", found: "會傳 LINE：你許願的商品找到了", listed: "會傳 LINE：上架了，附上商品連結", none: "會傳 LINE：這次找不到" };

/** 客人附的照片：放大看（不另外開網頁） */
const GONE = "這張照片讀不到了（放超過半年會自己消失，或客人把許願拿掉了）";
const openPic = (w, src) => openSheet({ title: `${w.name}附的照片`, body: html`<div class="col g2"><img class="of-wish-big" src=${src} alt=${`${w.name}許願附的照片`}
  @error=${(e) => { const img = e.currentTarget; img.hidden = true; img.nextElementSibling.hidden = false; }}><p class="t-body t-2" hidden>${GONE}</p></div>` });

/** 回覆一筆許願 */
function askReply(w) {
  let pick = w.st === "new" ? "" : w.st, picks, note, say, pid, body;
  const field = (k) => body.querySelector(`[data-f="${k}"]`);
  const clear = (k) => { const f = field(k), h = f.querySelector(".field-hint"); f.classList.remove("is-error"); if (h.dataset.hint !== undefined) { h.textContent = h.dataset.hint; h.hidden = !h.dataset.hint; } };
  const fail = (k, msg) => {
    const f = field(k), h = f.querySelector(".field-hint");
    f.classList.add("is-error"); h.textContent = msg; h.hidden = false;
    (f.querySelector(".input") || f.querySelector(".choice"))?.focus();
    f.scrollIntoView({ block: "center" });
  };
  const draw = () => {
    mount(picks, CHOICES.map(([id, name, tip]) => html`<button class="choice ${id === pick ? "is-on" : ""}" type="button" aria-pressed=${String(id === pick)} @click=${() => { pick = id; clear("st"); clear("pid"); draw(); }}><b class="t-name">${name}</b><span class="t-caption">${tip}</span></button>`));
    mount(note, pick ? LineNote(LINE[pick]) : "");
    field("pid").hidden = pick !== "listed";
  };
  body = html`<div class="of-wish-ask">
    <div class="soft-box of-wish-sum"><p class="of-wish-t clamp-3">${w.text}</p><b class="t-name">${planText(w)}</b></div>
    <div class="field" data-f="st"><span class="field-label" id="of-wish-st">結果</span>
      <div class="choices choices-2" role="group" aria-labelledby="of-wish-st" ref=${(x) => { picks = x; }}></div>
      <p class="field-hint" data-hint="" hidden></p></div>
    <div class="field" data-f="pid" hidden><label for="of-wish-pid">是哪一個商品</label>
      <input class="input" id="of-wish-pid" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="貼商品連結" value=${w.pid || ""} ref=${(x) => { pid = x; }} @input=${() => clear("pid")}>
      <p class="field-hint" data-hint="在商城打開那個商品，按右上角的分享、複製連結，貼在這裡。">在商城打開那個商品，按右上角的分享、複製連結，貼在這裡。</p></div>
    <div class="field" data-f="reply"><label for="of-wish-say">跟他說什麼（可以不寫）</label>
      <textarea class="input textarea" id="of-wish-say" rows="3" maxlength=${WISH_LIMIT.reply} placeholder="例如：下週開放下單" ref=${(x) => { say = x; x.value = w.reply || ""; }} @input=${() => clear("reply")}></textarea>
      <p class="field-hint" data-hint="" hidden></p></div>
    <div ref=${(x) => { note = x; }}></div></div>`;
  draw();
  return ask({
    title: `回${w.name}的許願`,
    body,
    yes: "送出回覆",
    go: () => {
      const c = checkReply({ st: pick, reply: say.value, pid: pick === "listed" ? pid.value : "" });
      if (!c.ok) { fail(c.field, c.error); return null; }
      return replyWish(w, c.reply);
    },
    done: (r) => (r.wish?.st === "look" ? `記下來了，${w.name}打開 app 會看到「在找了」` : r.told ? `回覆了，也用 LINE 告訴${w.name}了` : `回覆了。LINE 沒有傳到${w.name}，他打開 app 才看得到`),
  });
}

/** 一筆許願：誰、哪一區、想要什麼、大概幾個什麼時候訂、連結、照片、回過什麼 */
function Wish(w) {
  const pic = wishPic(w), link = fixLink(w.link) || "", open = w.st === "new" || w.st === "look";
  return html`<li class="of-wish" data-wish=${w.id}>
    <div class="of-o-top"><b class="t-title clamp-1">${w.name}</b><span class=${`badge of-sum ${w.st === "new" ? "badge-need" : ""}`}>${LABEL[w.st] || LABEL.new}</span></div>
    <span class="of-o-sub">${whereText(w)}・${rel(w.at)}</span>
    <div class="of-wish-b"><div class="col grow"><p class="of-wish-t">${w.text}</p><b class="t-name">${planText(w)}</b></div>
      ${pic ? html`<button class="of-wish-pic" type="button" aria-label=${`看${w.name}附的照片`} @click=${() => openPic(w, pic)}><img src=${pic} alt="" loading="lazy"
        @error=${(e) => { const btn = e.currentTarget.parentElement; btn.hidden = true; btn.nextElementSibling.hidden = false; }}></button><span class="of-wish-nopic t-caption t-2" hidden>照片讀不到了</span>` : null}</div>
    ${link ? html`<a class="of-wish-link" href=${link} target="_blank" rel="noopener noreferrer">${icon("link")}<span class="clamp-1">${hostOf(link)}</span><span class="sr-only">（客人給的參考連結，會另外開網頁）</span>${icon("arrow-ur")}</a>` : null}
    <div class="of-cart-f"><p class="clamp-2">${w.reply ? `你回的：${w.reply}` : w.st === "new" ? "還沒回" : open ? "跟他說在找了" : "沒有另外留話"}</p>
      <button class="btn btn-soft" type="button" aria-label=${`${w.st === "new" ? "回覆" : "改回覆"}${w.name}的許願`} @click=${() => askReply(w)}>${w.st === "new" ? "回覆" : "改回覆"}</button></div></li>`;
}

export default function WishesScreen({ params: p }) {
  let host, shown = PAGE;
  const seg = Seg(["還沒有結果", "回過的"], p.tab === "done" ? 1 : 0, (i) => { p.tab = i ? "done" : ""; shown = PAGE; draw(office.get().data); el.scrollEl.scrollTop = 0; }, "看還沒有結果的，還是回過的");
  const el = Screen({
    title: "客人的許願", back: true, right: html`${DemoTag()}${FreshBtn()}`,
    sub: "客人想要、商城還沒有的商品。",
    mast: seg,
    body: html`<div ref=${(x) => { host = x; }}></div>`,
  });

  function draw(d) {
    if (!d) return;
    const all = wishesOf(d), done = p.tab === "done", list = done ? all.done : all.open;
    paint(host, JSON.stringify([done, shown, list]), () => (list.length
      ? html`<section class="section part"><ul class="of-carts of-wishes">${list.slice(0, shown).map(Wish)}</ul>
          ${list.length > shown ? html`<button class="btn btn-soft btn-block" type="button" @click=${() => { shown += PAGE; draw(office.get().data); }}>再看 ${Math.min(PAGE, list.length - shown)} 個</button>` : null}
          <p class="t-caption t-2">${done ? "回過的會留著，客人自己拿掉的就不見了。" : "客人在商城 app 的「許願」填的。數量和時間是他先抓的大概，不是訂單。"}</p></section>`
      : html`<div class="empty"><p class="t-title">${done ? "還沒有回過的許願" : "沒有等你回的許願"}</p><p class="t-caption t-2">${done ? "回過結果的會放在這裡。" : "客人許願了，首頁會告訴你。"}</p></div>`));
  }
  return live(el, host, draw);
}
