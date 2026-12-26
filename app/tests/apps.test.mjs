// 兩個 app 各自獨立：客人的商城、老闆的調度台
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { filesOf, PACKS } from "../tools/pack.mjs";

const APP = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (f) => fs.readFileSync(path.join(APP, f), "utf8");
const under = (dir) => fs.readdirSync(path.join(APP, dir), { recursive: true }).map((f) => `${dir}/${f}`.split(path.sep).join("/")).filter((f) => /\.(js|css)$/.test(f));
const shop = filesOf("shop"), desk = filesOf("desk");

test("每個檔案都找得到，網頁提到的一個都沒少", () => {
  for (const f of [...shop, ...desk]) assert.ok(fs.existsSync(path.join(APP, f)), f);
});

test("檔名是程式算出來的圖（media/資料夾/…），整個資料夾都要一起帶走", () => {
  for (const files of [shop, desk]) {
    const has = new Set(files), want = new Set(files.filter((f) => f.endsWith(".js")).flatMap((f) => [...read(f).matchAll(/["'`]media\/([\w-]+)\/[^"'`]*\$\{/g)].map((m) => m[1])));
    assert.ok(want.size, "一個都沒找到，規則寫錯了");
    for (const dir of want) for (const f of fs.readdirSync(path.join(APP, "media", dir))) assert.ok(has.has(`media/${dir}/${f}`), `media/${dir}/${f} 沒有打包進去`);
  }
});

test("客人拿到的那一包：沒有調度台的程式、沒有 bot 名單和長相", () => {
  const bad = shop.filter((f) => /console|crew|dispatch|main-desk|desk\.|usage|office|media\/bots/.test(f));
  assert.deepEqual(bad, []);
});

test("老闆的那一包：沒有逛街、我的商城的畫面", () => {
  assert.deepEqual(desk.filter((f) => /js\/(shop|seller)\/|main-shop|shop\.webmanifest/.test(f)), []);
});

test("程式和樣式沒有多出來、也沒有人用的檔案", () => {
  const used = new Set([...shop, ...desk]);
  assert.deepEqual([...under("js"), ...under("css")].filter((f) => !used.has(f)), []);
});

test("兩個 app 的名字、圖示、入口分得開", () => {
  const seen = Object.entries({ shop: "shop.webmanifest", desk: "desk.webmanifest" }).map(([name, f]) => {
    const m = JSON.parse(read(f)), html = read(PACKS[name].page);
    assert.match(html, new RegExp(`rel="manifest" href="${f}"`));
    assert.match(html, new RegExp(`rel="apple-touch-icon" href="media/icon-${name}-180.png"`));
    for (const i of m.icons) assert.ok(fs.existsSync(path.join(APP, i.src)), i.src);
    return [m.name, m.short_name, m.start_url, m.icons[0].src];
  });
  for (let i = 0; i < 4; i++) assert.notEqual(seen[0][i], seen[1][i]);
});

test("外框釘住：打字、跳到某一格的時候，瀏覽器推不動整個 app 和面板（推走了，下面會留一塊白）", () => {
  const css = read("css/base.css") + read("css/components.css");
  for (const box of [".device {", ".sheet-host {"]) {
    const rule = css.slice(css.indexOf("\n" + box) + 1), body = rule.slice(0, rule.indexOf("}"));
    assert.match(body, /overflow: hidden;\s*overflow: clip;/, `${box} 要先寫 hidden（舊的 iPhone），再寫 clip`);
  }
});

test("快捲到的圖先載好：進到 700px 以內就開始載，後來才加進來的圖也算", async () => {
  const eyes = [], was = [globalThis.IntersectionObserver, globalThis.MutationObserver];
  let added;
  const img = (name) => ({ name, nodeType: 1, loading: "lazy", matches: () => true, querySelectorAll: () => [] });
  const [a, b, late] = ["a", "b", "late"].map(img), box = { nodeType: 1, matches: () => false, querySelectorAll: () => [a, b] };
  globalThis.IntersectionObserver = class { constructor(fn, opt) { Object.assign(this, { fn, opt, on: new Set() }); eyes.push(this); } observe(x) { this.on.add(x); } unobserve(x) { this.on.delete(x); } };
  globalThis.MutationObserver = class { constructor(fn) { added = fn; } observe() {} };
  try {
    const { near } = await import("../js/core/near.js");
    near(box);
    const [eye] = eyes;
    assert.equal(eye.opt.root, box); assert.match(eye.opt.rootMargin, /^700px/);
    eye.fn([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }]);
    assert.deepEqual([a.loading, b.loading], ["eager", "lazy"]);
    assert.deepEqual([...eye.on].map((x) => x.name), ["b"], "載過的就不用再看");
    added([{ addedNodes: [late, { nodeType: 3 }] }]);
    assert.ok(eye.on.has(late), "後來加進來的也要看著");
  } finally { [globalThis.IntersectionObserver, globalThis.MutationObserver] = was; }
});
