// 首頁的封面：像雜誌封面，一個鏤空的大字，這週的商品直接放在紙上、站在字的前面（老闆 12/26：不要櫃子）。
//   下面一排小圖是其他的，點了就換上來；在封面上左右滑也可以換。換的時候什麼都不蓋在商品上，商品整個看得到。
//   封面剛好放滿一個畫面：小圖那一排要在分頁列上面露出來，剩下的高度都給商品（fit）。
import { html } from "../core/dom.js";
import { nt, sp } from "../core/format.js";
import { nav } from "../core/app.js";
import { reduced, bump, flyTo } from "../core/motion.js";
import { toast } from "../core/sheet.js";
import { Shot, hasCut } from "../core/shot.js";
import { Yen } from "../core/print.js";
import { cartAdd, cartQty } from "../data/session.js";
import { priceOf, unitOf } from "../data/rules.js";
import { coverName, coverSpec } from "../data/front.js";
import { openItem } from "./parts.js";
import { Cut, neat } from "./home-parts.js";

const WORD = { jp: ["big-ip", "IP"], women: ["big-women", "女裝"], daigou: ["big-dg", "代購"] };
const EASE = "cubic-bezier(.22, 1, .36, 1)", DROP = "cubic-bezier(.3, .7, .3, 1)";
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** 上次停在哪一個：去看商品再回來，還是那一個 */
const at = { jp: 0, women: 0, daigou: 0 };
/** 上次算好的高度：回到首頁一開始就是這麼高，才會停在剛剛滑到的地方 */
const size = {};

/** 長長的衣服名字：在詞跟詞中間換行，不會把「雪尼爾」拆成兩半（塞看不見的換行點） */
const WORDS = /冬季|夏季|春夏|秋冬|加絨|磨毛|雪尼爾|羽絨|高腰|低腰|毛領|大毛領|立領|翻領|圓領|高領|半高領|V領|綁帶|抽繩|連帽|麵包|鋪棉|雙排扣|西裝|寬鬆|寬版|寬袖|落肩|針織|毛呢|輕量|長版|中長|短版|碎花|灰毛/g;
const soft = (name) => name.replace(WORDS, "$&\u200b").replace(/\u200b+$/, "");

/**
 * Cover({ line, goods, tier, title, news: [新品幾款, 看全部要去哪], onPatch })
 * el.fit(下面分頁列的上緣)｜el.enter(delay) 進場｜el.live() 還在畫面上的時候才需要的（預先載入其他幾張）
 */
export function Cover({ line, goods, tier, title, news, onPatch }) {
  const tall = line === "women", n = goods.length;
  let i = Math.min(at[line], Math.max(0, n - 1)), turning = 0, stage, picks;
  const talks = goods.map(Talk), thumbs = goods.map(Thumb);

  /** 主角旁邊的字：名字、一行規格、價格、按鈕 */
  function Talk(item) {
    const direct = line === "jp", unit = unitOf(item);
    const btn = html`<button class="btn btn-primary hm-add" type="button" @click=${() => (direct ? add(item, unit) : open(item))}></button>`;
    const label = () => { btn.textContent = !direct ? (item.line === "women" || item.dg?.variants?.length > 1 ? "選款式" : "看商品") : cartQty(item.id) ? `再加 ${unit} 個` : `加入 ${unit} 個`; };
    label();
    if (direct) onPatch(label);
    return html`<div class="hm-talk"><h3 class="clamp-3">${tall ? soft(coverName(item)) : neat(coverName(item))}</h3><p>${coverSpec(item)}</p>${Yen(priceOf(item, tier), { size: tall ? 38 : 46 })}${btn}</div>`;
  }
  function Thumb(item, k) {
    return html`<button type="button" class=${hasCut(item) ? "" : "is-photo"} aria-label=${coverName(item)} aria-pressed=${String(k === i)} @click=${() => turn(k, k > i ? 1 : -1)}>${Shot(item, { shadow: false, eager: true })}</button>`;
  }
  /** 主角：整塊都可以點，點了看商品 */
  function Star(item) {
    let img;
    const b = html`<button class=${`hm-star ${hasCut(item) ? "" : "is-photo"}`} type="button" aria-label=${`${item.name}，${nt(priceOf(item, tier))}，看商品`} @click=${() => openItem(item, img)}>${Shot(item, { shadow: false, eager: true, ref: (x) => { img = x; } })}</button>`;
    b.img = img;
    b.spare = () => b.style.setProperty("--spare", `${tall ? 0 : Math.max(0, talks[goods.indexOf(item)].parentElement.offsetHeight - talks[goods.indexOf(item)].offsetHeight)}px`);      // 名字只有一行：空出來的那一行讓給商品，放大一點
    const ratio = () => { if (img.naturalWidth) b.style.setProperty("--r", (img.naturalWidth / img.naturalHeight).toFixed(3)); };      // 照片要知道原本的比例，白邊才會剛好包著
    img.addEventListener("load", ratio);
    /** 圖解開了才放上去，不會先看到一塊空的；網路慢就等到這裡為止 */
    b.ready = Promise.race([(img.decode ? img.decode() : Promise.resolve()).catch(() => {}), wait(900)]).then(ratio);
    return b;
  }
  const open = (item) => openItem(item, stage.lastElementChild?.img);
  const add = (item, unit) => {
    if (item.deadline && item.deadline <= Date.now()) { toast("這一批剛剛結單了", { icon: "alert" }); return; }
    const tab = nav.tabEl("cart");
    flyTo(stage.lastElementChild?.img, tab).then(() => bump(tab?.querySelector(".ic")));
    const total = cartAdd(item.id, unit);
    toast(total > unit ? `購物車裡這款共 ${total} 個` : `已加入 ${unit} 個`, { icon: "cart", kind: "cart", action: "去看看", onAction: () => nav.tab("cart") });
  };
  const mark = () => { talks.forEach((x, k) => x.classList.toggle("is-on", k === i)); thumbs.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i))); };

  /** 換一個上來：舊的往旁邊滑走，新的從上面放下來。from＝手指已經把舊的拖到哪裡了 */
  function turn(k, dir = 1, from = 0) {
    k = (k + n) % n;
    if (k === i) return;
    i = at[line] = k;
    const mine = ++turning, next = Star(goods[k]);
    thumbs.forEach((b, j) => b.setAttribute("aria-pressed", String(j === k)));
    next.ready.then(() => {
      if (mine !== turning || !stage.isConnected) return;
      const old = stage.lastElementChild;
      while (stage.children.length > 1) stage.firstElementChild.remove();
      stage.append(next);
      next.spare();
      mark();
      if (reduced() || !old?.animate) { old?.remove(); return; }
      old.style.pointerEvents = "none";
      const off = () => old.remove();
      old.animate([{ transform: `translateX(${from}px) rotate(${from * 0.02}deg)`, opacity: 1 }, { transform: `translateX(${-dir * 300}px) rotate(${-dir * 9}deg)`, opacity: 0 }], { duration: 300, easing: "cubic-bezier(.4, 0, .9, .6)", fill: "forwards" }).finished.then(off, off);
      next.animate([{ transform: `translate(${dir * 60}px, -26px) scale(1.12) rotate(${dir * 5}deg)`, opacity: 0 }, { transform: "translate(0, 2px) scale(.99) rotate(-.4deg)", opacity: 1, offset: 0.66 }, { transform: "none", opacity: 1 }], { duration: 480, delay: 110, easing: DROP, fill: "backwards" });
      talks[k].animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 320, delay: 160, easing: EASE, fill: "backwards" });
    });
  }

  const [pic, word] = WORD[line];
  const cov = html`<section class=${`hm-cov ${tall ? "is-tall" : ""}`} aria-label=${title}>
    <h2 class="hm-word" aria-label=${title}>${Cut(pic)}</h2>
    ${n ? html`<div class="hm-stage" ref=${(x) => { stage = x; }}>${Star(goods[i])}</div><div class="hm-talks" aria-live="polite">${talks}</div>` : html`<p class="hm-none">${sp(`${word}的新品上架了會放在這裡。`)}</p>`}
  </section>`;
  const el = html`<div class="hm-lid">${cov}
    ${n ? html`<div class="hm-picks" role="group" aria-label="封面上的其他商品" style=${`--n:${n}`} ref=${(x) => { picks = x; }}>${n > 1 ? thumbs : html`<span></span>`}<button class="hm-all" type="button" @click=${news[1]}><span>${news[0]}</span><b>看全部</b></button></div>` : null}
  </div>`;
  mark();
  for (const [k, v] of Object.entries(size[line] || {})) el.style.setProperty(k, v);

  /* 左右滑：手指帶著商品走，放開的時候夠遠就換一個。上下滑還是捲動整頁（css 的 touch-action: pan-y） */
  let d = null, slid = false;
  if (n > 1) {
    cov.addEventListener("pointerdown", (e) => { slid = false; if (!e.button && !e.target.closest(".hm-add")) d = { x: e.clientX, y: e.clientY, dx: 0, on: false, el: stage.lastElementChild, id: e.pointerId }; });
    cov.addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x;
      if (!d.on) {
        if (Math.abs(e.clientY - d.y) > 12 && Math.abs(dx) < 12) { d = null; return; }
        if (Math.abs(dx) <= 8) return;
        d.on = slid = true;
        try { cov.setPointerCapture(d.id); } catch { /* 手指剛好放開了 */ }
      }
      d.dx = dx;
      d.el.style.transform = `translateX(${dx * 0.8}px) rotate(${dx * 0.018}deg)`;
      talks[i].style.opacity = String(Math.max(0, 1 - Math.abs(dx) / 110));
    });
    const up = (e) => {
      if (!d || e.pointerId !== d.id) return;
      const { dx, on, el: star } = d;
      d = null;
      if (!on) return;
      talks[i].style.opacity = "";
      star.style.transform = "";
      if (Math.abs(dx) > 46 && e.type === "pointerup") { turn(i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1, dx * 0.8); return; }
      if (!reduced() && star.animate) star.animate([{ transform: `translateX(${dx * 0.8}px) rotate(${dx * 0.018}deg)` }, { transform: "none" }], { duration: 320, easing: EASE });
    };
    cov.addEventListener("pointerup", up);
    cov.addEventListener("pointercancel", up);
    cov.addEventListener("click", (e) => { if (!slid) return; slid = false; e.stopPropagation(); e.preventDefault(); }, true);      // 滑完放開的那一下不算點商品
  }

  /** 商品放多大：分頁列上緣以上，扣掉大字、名字、小圖那一排，剩下的都給它；不夠大就再往上疊一點。這張紙的下緣藏在分頁列後面一點點 */
  el.fit = (bottom) => {
    if (!n || !cov.clientWidth) return;
    el.style.removeProperty("--up");
    const W = cov.clientWidth, clamp = (a, v, b) => Math.max(a, Math.min(b, v)), left = bottom - (el.offsetHeight - stage.offsetHeight) + 16, more = tall ? 0 : clamp(0, W * 0.73 - left, 18), room = left + more;
    const least = Math.max(150, Math.min(240, W * 0.62, room + picks.offsetHeight - 8));      // 很矮的手機：小圖那一排先不管，價格和按鈕一定要看得到
    size[line] = { "--up": `${Math.round((tall ? 150 : 84) + more)}px`, "--sg": `${Math.round(tall ? clamp(Math.min(400, W * 1.1), room, W * 1.27) : clamp(least, room, W * 0.88))}px` };
    for (const [k, v] of Object.entries(size[line])) el.style.setProperty(k, v);
    stage.lastElementChild.spare();
  };
  /** 進場：字從左邊一刀一刀剪開，商品放下來，名字和小圖跟著出現 */
  el.enter = (delay = 0) => {
    const go = (x, frames, opts) => x?.animate?.(frames, { fill: "backwards", ...opts });
    if (reduced()) return;
    go(cov.querySelector(".hm-word"), [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 -4% 0 0)" }], { duration: 560, delay, easing: "cubic-bezier(.5, 0, .2, 1)" });
    if (!n) return;
    const star = stage.lastElementChild, t0 = performance.now(), mine = turning;
    star.style.opacity = "0";
    star.ready.then(() => {
      star.style.opacity = "";
      if (mine !== turning) return;
      go(star, [{ transform: "translateY(-40px) scale(1.16) rotate(-5deg)", opacity: 0 }, { transform: "translateY(3px) scale(.986) rotate(.6deg)", opacity: 1, offset: 0.62 }, { transform: "none", opacity: 1 }], { duration: 560, delay: Math.max(0, delay + 220 - (performance.now() - t0)), easing: DROP });
    });
    go(talks[i], [{ transform: "translateY(14px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, delay: delay + 420, easing: EASE });
    [...picks.children].forEach((b, k) => go(b, [{ transform: "translateY(-14px) scale(1.1)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 340, delay: delay + 480 + k * 55, easing: EASE }));
  };
  return el;
}
