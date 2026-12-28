// App Store 上的截圖：把模擬器拍的畫面放進手機框、加上一句話，做成 Apple 要的兩種大小。
//   node tools/cards.mjs <照片放哪裡> [輸出到哪裡]     照片叫 as-1.png、as-2.png…（tools/shots.sh 拍的，要拍哪幾頁寫在 tools/shots.txt）
//   → store/zoare/shots/6.9/01.jpg…（1320×2868）、store/zoare/shots/6.3/01.jpg…（1206×2622）
// 要有 Playwright。字、紙的顏色都用 app 自己的。畫面裡不放角色商品，也不用登入頁。
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const [from = "ios/build/shots", to = "store/zoare/shots"] = process.argv.slice(2), APP = fileURLToPath(new URL("../../app/", import.meta.url));
const SIZES = { "6.9": [1320, 2868], "6.3": [1206, 2622] }, HIGH = 2872;          // 畫布比兩種都高一點點，裁出來才會剛好（少一個像素 Apple 就不收）
/** 每一張：上面那張紙的顏色、兩行字、小字、放大哪一塊（照片的百分之幾開始、多高、往上挪多少；整塊比手機寬一點，就擺在它原本的位置上面。上面那行字剛好被蓋掉一半的，往上挪一點全部蓋住）、貓坐在哪個角落 */
export const CARDS = [
  { bg: "#e5dbd0", say: ["批發、女裝、代購", "一次逛"], sub: "日本、韓國、中國的貨，都用新台幣標價", logo: true },
  { bg: "#e8e0b7", say: ["湊單湊到幾成", "打開就看得到"], sub: "同一組湊滿，就向日本叫貨", cut: [29.2, 14] },
  { bg: "#e8cbc2", say: ["顏色、尺寸", "一張表點完"], sub: "每款 2 件起，混顏色、混尺寸都可以", cut: [25.2, 17.4] },
  { bg: "#c3cfd8", say: ["衣長、胸圍", "量給你看"], sub: "畫在方格紙上，單位公分", cut: [24.4, 26.9, 1.3] },
  { bg: "#c5d7c8", say: ["貨走到哪一步", "自己看得到"], sub: "預計哪幾天寄出，也寫在這裡", cut: [19.3, 23.8] },
  { bg: "#e8cbc2", say: ["找不到想要的", "許願給我們"], sub: "找到了，就通知你", cat: "ip" },
];

const uri = (path, type) => `data:${type};base64,${readFileSync(path).toString("base64")}`;
const pic = (n) => ["png", "webp"].map((x) => `${from}/as-${n}.${x}`).find(existsSync);
const PHONE = { top: 700, wide: 1020 }, POP = 1160, TALL = 2622 / 1206;          // 手機畫面在整張的哪裡、多寬；放大的那一塊多寬；照片的高寬比
const pop = (c, src) => {
  if (!c.cut) return "";
  const [y, h, up = 0] = c.cut, high = (POP * TALL * h) / 100, top = PHONE.top + (PHONE.wide * TALL * (y - up + h / 2)) / 100 - high / 2;
  return `<div class="pop" style="top:${top}px;height:${high}px;background-image:url(${src});background-size:100% auto;background-position:0 ${-(POP * TALL * y) / 100}px"></div>`;
};
const card = (c, i) => {
  const src = uri(pic(i + 1), pic(i + 1).endsWith("png") ? "image/png" : "image/webp");
  return `<section class="card" style="--bg:${c.bg}">
    <header>${c.logo ? `<img class="logo" src="${uri(APP + "media/logo-cat.png", "image/png")}">` : ""}<h1>${c.say.join("<br>")}</h1><p>${c.sub}</p></header>
    ${c.cat ? `<img class="cat" src="${uri(APP + `media/cats/wish-${c.cat}.webp`, "image/webp")}">` : ""}
    <div class="phone"><img src="${src}"><i></i></div>${pop(c, src)}
  </section>`;
};
const page = () => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="http://cards.local/fonts/fonts.css"><style>
  * { margin: 0; box-sizing: border-box } body { background: #888; width: ${CARDS.length * 1320}px; display: flex }
  /* 跟 app 一樣：上面一張有顏色的紙，紙邊是直的，下面是米白 */
  .card { position: relative; width: 1320px; height: ${HIGH}px; overflow: hidden; background: #fdfbf8; color: #14110f }
  .card::before { content: ""; position: absolute; inset: 0 0 auto; height: 1540px; background: var(--bg); box-shadow: 0 3px 4px rgba(70, 24, 14, .14), 0 18px 48px rgba(70, 24, 14, .1) }
  header { position: absolute; left: 104px; right: 104px; top: 168px }
  .logo { position: absolute; right: 0; top: 178px; width: 400px }
  h1 { font: 700 128px/1.3 "ZO Song"; letter-spacing: .01em; white-space: nowrap } p { margin-top: 22px; font: 500 46px/1.5 "ZO Hei"; color: #3a3531 }
  .phone { position: absolute; left: ${(1320 - PHONE.wide) / 2}px; top: ${PHONE.top}px; width: ${PHONE.wide}px; border-radius: 158px; box-shadow: 0 0 0 13px #14110f, 0 0 0 16px #57504a, 0 70px 110px -36px rgba(52, 30, 19, .42); overflow: hidden } .phone img { display: block; width: 100% }
  .phone i { position: absolute; left: 50%; top: 36px; width: 318px; height: 94px; margin-left: -159px; border-radius: 47px; background: #14110f }          /* 網頁拍的照片沒有手機上面那顆黑的；真的模擬器拍的有，位置一樣 */
  .cat { position: absolute; right: 150px; top: 330px; width: 440px }
  .pop { position: absolute; left: ${(1320 - POP) / 2}px; width: ${POP}px; border-radius: 26px; background-color: #fdfbf8; background-repeat: no-repeat; box-shadow: 0 0 0 2px rgba(20, 17, 15, .05), 0 4px 6px rgba(70, 24, 14, .14), 0 44px 84px -20px rgba(52, 30, 19, .4) }
</style>${CARDS.map(card).join("")}`;

const b = await chromium.launch();
try {
  for (const [name, [W, H]] of Object.entries(SIZES)) {
    // 6.3 吋那一組的比例幾乎一樣：照寬度縮，高度各裁各的
    const p = await b.newPage({ viewport: { width: CARDS.length * 1320, height: HIGH }, deviceScaleFactor: W / 1320 }), dir = resolve(to, name); mkdirSync(dir, { recursive: true });
    await p.route("http://cards.local/**", (r) => r.fulfill({ path: APP + new URL(r.request().url()).pathname.slice(1), headers: { "access-control-allow-origin": "*" } }));
    await p.setContent(page(), { waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready);
    for (let i = 0; i < CARDS.length; i++) await p.screenshot({ path: `${dir}/0${i + 1}.jpg`, type: "jpeg", quality: 92, clip: { x: i * 1320, y: 0, width: 1320, height: ((H + 0.4) * 1320) / W } });
    await p.close(); console.log(`${name} 吋：${CARDS.length} 張`);
  }
} finally { await b.close(); }
