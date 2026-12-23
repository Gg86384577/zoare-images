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
