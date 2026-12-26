// App Store 上的截圖：把模擬器拍的畫面放進手機框、加上一句話，做成 Apple 要的兩種大小。
//   node tools/cards.mjs <照片放哪裡> [輸出到哪裡]     照片叫 as-1.png、as-2.png…（tools/shots.sh 拍的，要拍哪幾頁寫在 tools/shots.txt）
//   → store/zoare/shots/6.9/01.jpg…（1320×2868）、store/zoare/shots/6.3/01.jpg…（1206×2622）
// 要有 Playwright。字和顏色都用 app 自己的。畫面裡不放角色商品，也不用登入頁。
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const [from = "ios/build/shots", to = "store/zoare/shots"] = process.argv.slice(2), APP = fileURLToPath(new URL("../../app/", import.meta.url));
const SIZES = { "6.9": [1320, 2868], "6.3": [1206, 2622] };
/** 每一張：底色、兩行字、小字、放大哪一塊（照片上的位置，都用百分比：左、上、寬、高）、放大的那一塊擺在手機的哪裡（上緣、多寬、往左右凸出多少） */
export const CARDS = [
  { bg: "#ffc9db", say: ["批發、女裝、代購", "一次逛"], sub: "全部用新台幣標價", logo: true, cut: [0, 14.2, 100, 5.6], at: [31, 1160, 0] },
  { bg: "#aee3ff", say: ["差幾件、湊到幾成", "打開就看得到"], sub: "湊滿就向日本叫貨", cut: [0, 27.5, 100, 25], at: [60, 1120, 0] },
  { bg: "#ffec95", say: ["尺寸量給你看", "顏色直接選"], sub: "衣長、胸圍都有，單位公分", cut: [0, 27, 100, 14.5], at: [62, 1120, 0] },
  { bg: "#b3e9be", say: ["貨走到哪一步", "自己看得到"], sub: "寄到 7-11，單號也在這裡", cut: [0, 36, 100, 9.2], at: [70, 1160, 0] },
  { bg: "#ffcabf", say: ["找不到的", "許願給我們"], sub: "找到了就通知你", cut: [0, 51.5, 100, 21.5], at: [69, 1100, 0] },
];

const uri = (path, type) => `data:${type};base64,${readFileSync(path).toString("base64")}`;
const pic = (n) => ["png", "webp"].map((x) => `${from}/as-${n}.${x}`).find(existsSync);
const card = (c, i) => {
  const src = uri(pic(i + 1), pic(i + 1).endsWith("png") ? "image/png" : "image/webp"), [x, y, w, h] = c.cut, [top, wide] = c.at;
  return `<section class="card" style="--bg:${c.bg}">
    <header>${c.logo ? `<img class="logo" src="${uri(APP + "media/logo-cat.png", "image/png")}">` : ""}<h1>${c.say.join("<br>")}</h1><p>${c.sub}</p></header>
    <div class="phone"><img src="${src}"></div>
    <div class="pop" style="--top:${top};--wide:${wide}px;aspect-ratio:${w * 1206} / ${h * 2622};background-image:url(${src});background-size:${10000 / w}% ${10000 / h}%;background-position:${w < 100 ? (x / (100 - w)) * 100 : 0}% ${(y / (100 - h)) * 100}%"></div>
  </section>`;
};
const page = () => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="http://cards.local/fonts/fonts.css"><style>
  * { margin: 0; box-sizing: border-box } body { background: #888; width: ${CARDS.length * 1320}px; display: flex }
  .card { position: relative; width: 1320px; height: 2868px; overflow: hidden; background: var(--bg); color: #14110f }
  header { position: absolute; left: 96px; right: 60px; top: 150px }
  .logo { display: block; width: 330px; margin: -34px 0 26px }
  h1 { font: 900 138px/1.24 "ZO Ming"; letter-spacing: -.01em; white-space: nowrap } p { margin-top: 26px; font: 600 50px/1.4 "ZO Hei"; color: #3a3531 }
  .phone { position: absolute; left: 160px; top: 760px; width: 1000px; border-radius: 156px; box-shadow: 0 0 0 14px #14110f, 0 60px 120px -30px rgba(20, 17, 15, .38); overflow: hidden } .phone img { display: block; width: 100% }
  .pop { position: absolute; left: calc((1320px - var(--wide)) / 2); top: calc(var(--top) * 1%); width: var(--wide); border-radius: 48px; background-repeat: no-repeat; box-shadow: 0 0 0 1px rgba(20, 17, 15, .06), 0 40px 90px -24px rgba(20, 17, 15, .42) }
</style>${CARDS.map(card).join("")}`;

const b = await chromium.launch();
try {
  for (const [name, [W, H]] of Object.entries(SIZES)) {
    // 6.3 吋那一組的比例幾乎一樣（差不到 1%）：照寬度縮，下面多的裁掉
    const p = await b.newPage({ viewport: { width: CARDS.length * 1320, height: 2868 }, deviceScaleFactor: W / 1320 }), dir = resolve(to, name); mkdirSync(dir, { recursive: true });
    await p.route("http://cards.local/**", (r) => r.fulfill({ path: APP + new URL(r.request().url()).pathname.slice(1), headers: { "access-control-allow-origin": "*" } }));
    await p.setContent(page(), { waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready);
    for (let i = 0; i < CARDS.length; i++) await p.screenshot({ path: `${dir}/0${i + 1}.jpg`, type: "jpeg", quality: 92, clip: { x: i * 1320, y: 0, width: 1320, height: (H * 1320) / W } });
    await p.close(); console.log(`${name} 吋：${CARDS.length} 張`);
  }
} finally { await b.close(); }
