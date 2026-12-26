// 首頁往下滑的動態：滑到哪裡，那一段才放到紙上。進度填滿、數字往上跑、商品一個一個落下、紅紙蓋上來。
// 每一區只在第一次看到的時候演一次；手機設了「減少動態」就全部不動，內容照樣在。
import { reduced, countUp } from "../core/motion.js";

const OUT = "cubic-bezier(.22, 1, .36, 1)", DROP = "cubic-bezier(.3, .7, .3, 1)";
const play = (e, frames, duration, delay, easing) => e?.animate?.(frames, { duration, delay, easing, fill: "backwards" });
/** 放下來：從上面落到紙上，壓一下 */
const drop = (e, d = 0, y = -20) => play(e, [{ transform: `translateY(${y}px) scale(1.13) rotate(-3deg)`, opacity: 0 }, { transform: "translateY(1.5px) scale(.988) rotate(.5deg)", opacity: 1, offset: 0.64 }, { transform: "none", opacity: 1 }], 440, d, DROP);
const rise = (e, d = 0, y = 14) => play(e, [{ transform: `translateY(${y}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], 420, d, OUT);
/** 剪開：從左到右 */
const cut = (e, d = 0) => play(e, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 -10% 0 0)" }], 520, d, "cubic-bezier(.5, 0, .2, 1)");
/** 槽從頭填到現在的位置，數字跟著跑 */
function fill(pool, d = 0) {
  play(pool.querySelector(".hm-slot i"), [{ clipPath: "inset(0 100% 0 0 round 0 7px 7px 0)" }, { clipPath: "inset(0 0 0 0 round 0 7px 7px 0)" }], 760, d, "cubic-bezier(.3, 0, .15, 1)");
  const n = pool.querySelector(".hm-pct > span"), to = Number(n.textContent);
  if (to > 1) countUp(n, to, { ms: 760 + d });
}

const all = (e, q) => [...e.querySelectorAll(q)];
/** [哪一塊, 怎麼出現]；i＝它是同一排的第幾個 */
const HOW = [
  [".hm-pl", (e) => all(e, "[data-pool]").forEach((p, i) => fill(p, i * 90))],
  [".hm-who", (e) => all(e, "button").forEach((b, i) => { drop(b.querySelector(".shot"), i * 45); rise(b.querySelector("b"), 90 + i * 45, 8); })],
  [".hm-it", (e, i) => { const p = e.querySelector(".hm-pim"); if (p.classList.contains("is-cut")) drop(p.firstElementChild, (i % 2) * 70); else rise(p, (i % 2) * 70, 18); rise(e.querySelector(".hm-tx"), 110 + (i % 2) * 70, 10); }],
  [".hm-sale", (e) => {
    play(e, [{ transform: "translateY(54px) rotate(-1.2deg)", opacity: 0 }, { transform: "none", opacity: 1 }], 560, 0, OUT);
    cut(e.querySelector(".hm-sw"), 200);
    all(e, ".hm-clr").forEach((b, i) => { drop(b.querySelector(".hm-pim"), 300 + i * 70, -30); for (const t of [...b.children].slice(1)) rise(t, 420 + i * 70, 8); });
  }],
  [".hm-no1", (e) => { cut(e.querySelector(".hm-cut")); drop(e.querySelector(".hm-pim"), 160); rise(e.querySelector(".hm-rt"), 240); }],
  [".hm-rk", (e) => { cut(e.querySelector(".hm-cut")); drop(e.querySelector(".hm-pim"), 70, -12); }],
  [".hm-vip", (e) => { play(e, [{ transform: "translate(46px, 26px) rotate(4deg)", opacity: 0 }, { transform: "none", opacity: 1 }], 560, 0, OUT); cut(e.querySelector("img"), 220); }],
  [".hm-steps > li", (e, i) => { cut(e.querySelector(".hm-cut"), i * 110); all(e, "h3, p").forEach((t) => rise(t, 120 + i * 110, 8)); }],
  [".hm-twos", (e) => cut(e.querySelector(".hm-cut"), 120)],
  [".hm-looks > button", (e, i) => rise(e, i * 60, 22)],
  [".hm-how", (e) => rise(e, 0, 30)],
  [".hm-fin", (e) => { play(e.querySelector(".hm-kit"), [{ transform: "translateY(120px) scale(.92)", opacity: 0 }, { transform: "translateY(-7px) scale(1.012)", opacity: 1, offset: 0.66 }, { transform: "none", opacity: 1 }], 640, 0, DROP); rise(e.querySelector(".hm-fin-b"), 180); }],
];

/** 這一區第一次看：每一塊等滑到了才出現。回傳的函式用來停掉（換區、離開這一頁） */
export function enliven(book, scroller) {
  if (reduced() || typeof IntersectionObserver !== "function") return () => {};
  const how = new Map();
  for (const [q, fn] of HOW) for (const e of book.querySelectorAll(q)) how.set(e, [fn, [...e.parentElement.children].indexOf(e)]);
  const io = new IntersectionObserver((list) => {
    for (const x of list) {
      if (!x.isIntersecting) continue;
      io.unobserve(x.target);
      x.target.classList.remove("is-yet");
      const [fn, i] = how.get(x.target);
      fn(x.target, i);
    }
  }, { root: scroller, rootMargin: "0px 0px -9% 0px", threshold: 0.01 });
  for (const e of how.keys()) { e.classList.add("is-yet"); io.observe(e); }
  return () => { io.disconnect(); for (const e of how.keys()) e.classList.remove("is-yet"); };
}
