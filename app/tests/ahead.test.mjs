// 打開得快：一開始要用的程式一次全部先要；同一張圖只有一個網址，不會下載兩次
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ROOT } from "./helpers.mjs";
import { FROM, ahead, filled, filledDesk } from "../tools/ahead.mjs";
import { picsAt } from "../js/core/dom.js";
import { filesOf } from "../tools/pack.mjs";

const page = readFileSync(ROOT + "index.html", "utf8");

test("先拿好的那一排跟程式對得上（沒過的話跑一次 node app/tools/ahead.mjs）", () => {
  assert.equal(filled(page), page);
  const links = (t) => [...t.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]), at = page.indexOf("<!-- 店家頁先拿好"), mine = filesOf("shop");
  const rows = { shop: links(page.slice(0, at)), store: links(page.slice(at)) };
  for (const [who, list] of Object.entries(rows)) {
    assert.equal(new Set(list).size, list.length, "一支只要一次");
    for (const f of FROM[who]) assert.ok(list.includes(f), f);
    for (const f of list) { assert.ok(existsSync(ROOT + f), `${f} 沒有這個檔案`); assert.ok(mine.includes(f), `${f} 不是商城用的`); }
  }
  // 只放打開那一刻就要的：後台、我的商城、結帳這些，走到那一頁才拿；看 VIP 的店的客人不會用到 ZOARÉ 的登入頁、首頁
  for (const f of rows.shop) assert.doesNotMatch(f, /^js\/(console|seller)\/|checkout|order\.js/, f);
  for (const f of rows.store) assert.doesNotMatch(f, /^js\/console\/|shop\/(login|home|checkout)\.js/, f);
  // 註解裡的那一排，瀏覽器不會看：只有伺服器會拿來換
  assert.equal(links(page.replace(/<!--[\s\S]*?-->/g, "")).length, rows.shop.length);
  assert.ok(page.indexOf('rel="modulepreload"') > page.lastIndexOf('rel="stylesheet"'), "樣式檔排前面，畫面先出來");
});

test("QBI bot 也先拿好：跟程式對得上，只有它用的檔案", () => {
  const desk = readFileSync(ROOT + "desk.html", "utf8"), mine = filesOf("desk"), list = [...desk.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.equal(filledDesk(desk), desk);
  assert.equal(new Set(list).size, list.length);
  for (const f of FROM.desk) assert.ok(list.includes(f), f);
  for (const f of list) { assert.ok(existsSync(ROOT + f), f); assert.ok(mine.includes(f), `${f} 不是 QBI bot 用的`); assert.doesNotMatch(f, /^js\/(shop|seller)\//, f); }
});

test("執行到一半才載入的（import(\"…\")）不算，一開始就 import 的一支都沒有漏", () => {
  const only = ahead(["js/main-shop.js"]);
  assert.ok(only.includes("js/core/start.js") && only.includes("js/core/compat.js"));
  for (const f of ["js/shop/home.js", "js/shop/checkout.js", "js/seller/gate.js"]) assert.ok(!only.includes(f), f);
  for (const from of Object.values(FROM)) { const all = new Set(ahead(from)); for (const f of all) for (const m of readFileSync(ROOT + f, "utf8").matchAll(/\bfrom\s*"(\.[^"]+)"/g)) assert.ok(all.has(new URL(m[1], `http://x/${f}`).pathname.slice(1)), `${f} 用到的 ${m[1]} 沒有先拿`); }
});

test("正式上線：自己的圖一律用 /media/…；別的網址、文字、示範版都不動", () => {
  const live = picsAt({ base: "" });
  assert.equal(live("src", "media/logo-cat.png"), "/media/logo-cat.png");
  assert.equal(live("data-up", "media/cats/up-00.webp"), "/media/cats/up-00.webp");
  assert.equal(live("style", "-webkit-mask-image:url(media/paper/ip-in.webp);mask-image:url(media/paper/ip-in.webp)"), "-webkit-mask-image:url(/media/paper/ip-in.webp);mask-image:url(/media/paper/ip-in.webp)");
  for (const [k, v] of [["src", "/media/logo-cat.png"], ["src", "https://x.tw/media/a.jpg"], ["src", "img/a.jpg"], ["alt", "media/ 是什麼"], ["href", "media/a"], ["style", "--w:40%"], ["aria-label", "url(media/a)"]]) assert.equal(live(k, v), v, k);
  for (const none of [picsAt(null), picsAt({ base: "https://x.tw" })]) assert.equal(none("src", "media/logo-cat.png"), "media/logo-cat.png");
});
