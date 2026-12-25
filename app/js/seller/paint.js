// ZOARÉ app — 我的商城：封面的圖案（用程式畫，不用準備圖）
// 形狀只標「用哪一支筆」：a、b、c、w；實際的顏色在 css/store.css（每種樣子不一樣），
// 所以換顏色、換風格都不用重畫，縮小當成小圖也一樣清楚。這裡面沒有任何使用者打的字。

const W = 400, H = 240;
const range = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const n1 = (x) => Math.round(x * 10) / 10;

/** 一層波浪：從左邊外面畫到右邊外面，下面填滿 */
const wave = (y, amp, len, shift) => `M${-len + shift} ${y}q${len / 4} ${-amp} ${len / 2} 0${range(Math.ceil((W + len * 2) / (len / 2)), () => `t${len / 2} 0`).join("")}V${H + 20}H${-len + shift}z`;

const ART = {
  // 波點：一大一小錯開，像包裝紙
  dots: () => range(9, (r) => range(12, (c) => {
    const big = (r + c) % 2 === 0, x = c * 38 - (r % 2 ? 19 : 0), y = r * 31 - 4;
    return `<circle class="${["a", "w", "b"][(r + c * 2) % 3]}" cx="${x}" cy="${y}" r="${big ? 9.5 : 4.5}"/>`;
  }).join("")).join(""),
  // 波浪：太陽和三層海
  wave: () => `<circle class="w" cx="302" cy="66" r="34"/><path class="b" opacity=".35" d="${wave(118, 24, 200, 0)}"/><path class="a" opacity=".5" d="${wave(156, 22, 160, -30)}"/><path class="a" d="${wave(196, 18, 200, -70)}"/>`,
  // 格紋：野餐布，直的橫的疊起來那格最深
  check: () => `<g class="a" opacity=".42">${range(9, (i) => `<rect x="${i * 48 - 8}" y="-4" width="24" height="${H + 8}"/>`).join("")}</g>`
    + `<g class="a" opacity=".42">${range(6, (i) => `<rect x="-4" y="${i * 48 - 8}" width="${W + 8}" height="24"/>`).join("")}</g>`
    + `<g class="w" opacity=".5">${range(9, (i) => `<rect x="${i * 48 + 27}" y="-4" width="2" height="${H + 8}"/>`).join("")}${range(6, (i) => `<rect x="-4" y="${i * 48 + 27}" width="${W + 8}" height="2"/>`).join("")}</g>`,
  // 斜條：糖果紙，一寬一細
  stripe: () => { let x = -190; const bars = [["a", 30], ["", 16], ["w", 7], ["", 12], ["b", 15], ["", 12], ["w", 7], ["", 16]]; const out = [];
    while (x < W + 20) for (const [pen, w] of bars) { if (pen) out.push(`<path class="${pen}" d="M${x} ${H + 4}l150-${H + 8}h${w}l-150 ${H + 8}z"/>`); x += w; }
    return out.join(""); },
  // 彩紙：固定的亂數，每次畫出來都一樣
  confetti: () => { const r = seeded(2027); return range(66, (i) => {
    const x = n1(((i * 61.8) % W) + r() * 18 - 9), y = n1(r() * (H + 10) - 5), pen = "abcw"[Math.floor(r() * 4)], turn = Math.round(r() * 180), k = i % 5;
    if (k === 0) return `<circle class="${pen}" cx="${x}" cy="${y}" r="${n1(3 + r() * 4)}"/>`;
    if (k === 2) return `<path class="line ${pen}" stroke-width="3.5" d="M0 0q5-9 10 0t10 0" transform="translate(${x} ${y}) rotate(${turn})"/>`;
    if (k === 3) return `<path class="${pen}" d="M0-7l7 12h-14z" transform="translate(${x} ${y}) rotate(${turn})"/>`;
    return `<rect class="${pen}" x="-3" y="-8" width="6" height="16" rx="2" transform="translate(${x} ${y}) rotate(${turn})"/>`;
  }).join(""); },
  // 圓圈：三組水波疊在一起
  ring: () => [[74, 196, 7, "a"], [330, 58, 8, "b"], [214, 150, 5, "w"]].map(([x, y, n, pen]) => range(n, (i) => `<circle class="line ${pen}" cx="${x}" cy="${y}" r="${10 + i * 17}" stroke-width="${pen === "w" ? 3 : 5.5}" opacity="${n1(1 - i * 0.1)}"/>`).join("")).join(""),
  // 色塊：兩大塊平塗，像海報
  block: () => `<path class="a" d="M-4-4h${W * 0.62 + 4}v${H + 8}h-${W * 0.62 + 4}z"/><circle class="b" cx="${W * 0.62}" cy="${H * 0.58}" r="78"/><path class="w" d="M${W * 0.62} ${H * 0.58 - 78}a78 78 0 0 1 0 156z"/>`,
  // 素面：就是一片底色
  plain: () => "",
};

/** 圖案裡面的那幾筆（SVG 的一段字；手機 app 照這個自己畫），畫布是 400 × 240 */
export const artOf = (id) => (ART[id] || ART.plain)();
/** 封面圖案：coverArt("wave") → 一個填滿容器的 SVG */
export function coverArt(id) {
  const t = document.createElement("template");
  t.innerHTML = `<svg class="store-art store-art-${id}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${artOf(id)}</svg>`;
  return t.content.firstChild;
}
