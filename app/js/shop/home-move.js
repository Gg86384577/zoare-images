// 首頁往下滑的動態：滑到哪裡，那一段才輕輕浮上來。進度填滿、數字往上跑、商品一個一個放下、紅紙由上往下展開。
// 每一區只在第一次看到的時候演一次；手機設了「減少動態」就全部不動，內容照樣在。
import { reduced, countUp } from "../core/motion.js";

const OUT = "cubic-bezier(.22, 1, .36, 1)", DROP = "cubic-bezier(.3, .7, .3, 1)";
const play = (e, frames, duration, delay, easing) => e?.animate?.(frames, { duration, delay, easing, fill: "backwards" });
/** 放下來：從上面落到紙上，壓一下 */
const drop = (e, d = 0, y = -16) => play(e, [{ transform: `translateY(${y}px) scale(1.06)`, opacity: 0 }, { transform: "translateY(1.5px) scale(.992)", opacity: 1, offset: 0.64 }, { transform: "none", opacity: 1 }], 440, d, DROP);
const rise = (e, d = 0, y = 14) => play(e, [{ transform: `translateY(${y}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], 420, d, OUT);
/** 進度條從頭填到現在的位置，數字跟著跑 */
function fill(pool, d = 0) {
  play(pool.querySelector("u"), [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], 760, d, "cubic-bezier(.3, 0, .15, 1)");
  const n = pool.querySelector("strong > span"), to = Number(n.textContent);
  if (to > 1) countUp(n, to, { ms: 760 + d });
}

const all = (e, q) => [...e.querySelectorAll(q)];
/** [哪一塊, 怎麼出現]；i＝它是同一排的第幾個。封面才有大動作，往下都只是輕輕浮上來 */
const HOW = [
  [".hm-my", (e) => { all(e, "[data-pool]").forEach((p, i) => fill(p, i * 90)); rise(e.querySelector(".hm-od"), 0, 10); }],
  [".hm-who", (e) => all(e, "button").forEach((b, i) => { drop(b.querySelector(".shot"), i * 45); rise(b.querySelector("b"), 90 + i * 45, 8); })],
  [".hm-it", (e, i) => rise(e, (i % 2) * 70, 18)],
  [".hm-sale", (e) => {
    play(e, [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }], 620, 0, "cubic-bezier(.5, 0, .15, 1)");
    [e.querySelector("h2"), e.querySelector("p")].forEach((t, i) => rise(t, 200 + i * 60, 16));
    all(e, ".hm-row > button").forEach((b, i) => { drop(b.querySelector(".hm-tile"), 280 + i * 65); rise(b.querySelector("b"), 400 + i * 65, 8); });
    rise(e.querySelector(".hm-ft"), 560, 10);
  }],
  [".hm-no1", (e) => { rise(e.querySelector(".fat"), 0, 26); rise(e.querySelector(".hm-tile"), 80, 18); rise(e.querySelector(".hm-rt"), 160, 12); }],
  [".hm-rk", (e) => rise(e, 0, 16)],
  [".hm-vip", (e) => { rise(e, 0, 26); [...e.children].forEach((t, i) => rise(t, 140 + i * 70, 10)); }],
  [".hm-steps > li", (e, i) => rise(e, i * 90, 14)],
  [".hm-facts > p", (e, i) => rise(e, i * 80, 12)],
  [".hm-dr", (e, i) => rise(e, (i % 2) * 80, 22)],
  [".hm-how", (e) => rise(e, 0, 24)],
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
