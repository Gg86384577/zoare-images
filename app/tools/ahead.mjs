// 打開的時候一定會用到的程式，一次全部先要：index.html 裡那兩排 modulepreload。
//   node app/tools/ahead.mjs      哪一支 import 了什麼有改，跑一次（app/tests/ahead.test.mjs 會看有沒有對上）
//
// 沒有這一排，瀏覽器要讀完一支才知道下一支是什麼，一支接一支要排十幾趟，手機網路每一趟都要等。
// 只是提早拿，拿到了不會先執行；不認得這個寫法的舊手機會跳過，照原來的方式一支一支拿。
//
// 第二排寫在註解裡，平常沒有作用：客人點的是 VIP 的店的連結（/app/?m=…），伺服器才換成那一排（app-live.js 的 aheadFor）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** 從哪幾支開始（這幾支是執行到一半才載入的，光看入口找不到）。shop＝逛商城：打開的那一步、跟伺服器拿資料、登入頁、首頁；store＝看 VIP 的店 */
export const FROM = {
  shop: ["js/main-shop.js", "js/shop/boot.js", "js/live/shop.js", "js/shop/login.js", "js/shop/home.js"],
  store: ["js/main-shop.js", "js/shop/boot.js", "js/live/mall.js", "js/seller/visit.js"],
  desk: ["js/main-desk.js", "js/console/boot.js", "js/live/office.js", "js/live/bots.js", "js/console/overview.js"],      // QBI bot：打開先看到總覽
};
const HEAD = "<!-- 先拿好（node app/tools/ahead.mjs） -->\n", TAIL = "<!-- /先拿好 -->\n", STORE = "<!-- 店家頁先拿好\n", END = "-->\n";

/** 這一支一開始就要的那幾支（import … from "./x.js"）。執行到一半才載入的 import("./x.js") 不算 */
const needs = (f) => [...fs.readFileSync(path.join(APP, f), "utf8").matchAll(/^\s*(?:(?:import|export)\s[^"'`;]*?\sfrom|import)\s*"(\.[^"]+)"/gm)].map((m) => path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));

/** 全部要先拿的，照用到的先後排 */
export function ahead(from = FROM.shop) {
  const seen = new Set(), next = [...from];
  while (next.length) { const f = next.shift(); if (!seen.has(f)) { seen.add(f); next.push(...needs(f)); } }
  return [...seen];
}
const row = (from) => ahead(from).map((f) => `<link rel="modulepreload" href="${f}">\n`).join("");
/** 兩排都換好的 index.html */
export function filled(html) {
  const a = html.indexOf(HEAD), b = html.indexOf("</head>", a);
  if (a < 0 || b < a) throw new Error("index.html 裡找不到「先拿好」那一段");
  return html.slice(0, a) + HEAD + row(FROM.shop) + TAIL + STORE + row(FROM.store) + END + html.slice(b);
}
/** desk.html 只有一排 */
export function filledDesk(html) {
  const a = html.indexOf(HEAD), b = html.indexOf("</head>", a);
  if (a < 0 || b < a) throw new Error("desk.html 裡找不到「先拿好」那一段");
  return html.slice(0, a) + HEAD + row(FROM.desk) + TAIL + html.slice(b);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const page = path.join(APP, "index.html");
  fs.writeFileSync(page, filled(fs.readFileSync(page, "utf8")));
  const desk = path.join(APP, "desk.html");
  fs.writeFileSync(desk, filledDesk(fs.readFileSync(desk, "utf8")));
  console.log(`先拿好：逛商城 ${ahead(FROM.shop).length} 支、看 VIP 的店 ${ahead(FROM.store).length} 支、QBI bot ${ahead(FROM.desk).length} 支`);
}
