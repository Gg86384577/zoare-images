// 安卓版的畫面（Kotlin）：不用裝安卓的工具也擋得住的錯
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../android/", import.meta.url));
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "made" || e.name === "build" ? [] : files(`${dir}/${e.name}`)) : e.name.endsWith(".kt") ? [`${dir}/${e.name}`] : []));
const code = files(`${ROOT}ui`).map((p) => ({ name: p.slice(ROOT.length).replace(/^\/+/, ""), text: readFileSync(p, "utf8") }));

// 畫面裡面的小函式會記得畫那一次的數字。用 ::add 交給按鈕，Compose 會以為「還是同一個」就不換，
// 按鈕寫「加入 6 件」、按下去卻是舊的 3 件。寫成 { add() } 才會跟著換。
test("安卓：畫面裡的小函式不用 ::名字 交出去（數字會停在舊的）", () => {
  const bad = [];
  for (const { name, text } of code) {
    const inner = new Set([...text.matchAll(/^\s{4,}(?:@\w+(?:\([^)]*\))?\s+)*(?:private |internal |suspend |inline )*fun (\w+)\(/gm)].map((m) => m[1]));
    const own = new Set([...text.matchAll(/^(?:@\w+(?:\([^)]*\))?\s+)*(?:private |internal |suspend |inline )*fun (\w+)\(/gm)].map((m) => m[1]));
    text.split("\n").forEach((line, i) => { for (const m of line.matchAll(/(?<![\w?)])::([a-z]\w*)/g)) if (name.startsWith("ui/shop/") && inner.has(m[1]) && !own.has(m[1])) bad.push(`${name}:${i + 1} ::${m[1]}`); });
  }
  assert.deepEqual(bad, []);
});

// 彈一下的動畫會衝過頭：從 3 收到 0 的時候會先變成 -0.2，留白是負的 Compose 就整個當掉。
test("安卓：會彈的大小拿去當留白，要擋住變成負的", () => {
  const bad = [];
  for (const { name, text } of code) for (const [, v] of text.matchAll(/val (\w+) by animateDpAsState\([^\n]*(?:slap|bounce|glide)\(/g)) if (new RegExp(`padding\\((?:\\w+ = )?${v}[,)]`).test(text)) bad.push(`${name} ${v}`);
  assert.deepEqual(bad, []);
});

// 「確定要拿掉嗎」按了拿掉：先關視窗的話，就不知道剛剛問的是哪一個，什麼都沒拿掉。
test("安卓：再問一次的小視窗，先做完才關", () => {
  const over = code.find((f) => f.name === "ui/base/Over.kt").text; assert.match(over, /yes\(\); close\(\)/); assert.doesNotMatch(over, /close\(\); yes\(\)/);
});

test("安卓：客人看得到的字沒有簡體字", () => {
  const simple = /[们这说时问过还进货单价钱选择订购账户号码谢请给发图们]/, bad = [];
  for (const { name, text } of code) text.split("\n").forEach((line, i) => { for (const m of line.replace(/\/\/.*$/, "").matchAll(/"([^"\\]*)"/g)) if (simple.test(m[1])) bad.push(`${name}:${i + 1} ${m[1].slice(0, 30)}`); });
  assert.deepEqual(bad, []);
});
