// 兩種手機的畫面（Swift、Kotlin）跟大腦要東西，都是用名字叫的；名字打錯，那一頁就是空的、那顆按鈕就沒反應。
// 這裡把畫面裡寫到的名字全部收起來，一個一個問大腦有沒有。參數故意給壞的：認得名字的會在讀參數那一步停住，不會真的做下去。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { phone, PACK, DESK } from "./phone.mjs";
import { icons, models } from "../../tools/kotlin.mjs";

const NATIVE = fileURLToPath(new URL("../../", import.meta.url));
const files = (dir, end) => readdirSync(`${NATIVE}${dir}`, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "build" ? [] : files(`${dir}/${e.name}`, end)) : e.name.endsWith(end) ? [`${dir}/${e.name}`] : []));
const textOf = (dirs, end) => dirs.flatMap((d) => files(d, end)).map((f) => readFileSync(`${NATIVE}${f}`, "utf8").replace(/^\s*\/\/.*$/gm, "")).join("\n");
/** 一段程式裡，每一次叫 word( 的括號裡面寫了什麼 */
const inside = (s, word) => [...s.matchAll(new RegExp(`\\b${word}(?:<[\\w.<>?]+>)?\\(`, "g"))].map((m) => { let deep = 0, i = m.index + m[0].length - 1; const from = i + 1; for (; i < s.length; i++) { if (s[i] === "(") deep++; else if (s[i] === ")" && --deep === 0) break; } return s.slice(from, i); });
/** 第一個參數裡寫到的名字：act(on ? "a" : "b", …) 兩個都算；包在更裡面的括號裡的不算 */
const first = (s) => {
  let deep = 0, out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]; if (c === '"') { const end = s.indexOf('"', i + 1); if (end < 0) break; if (!deep) out += s.slice(i, end + 1); i = end; continue; }
    if ("([{".includes(c)) deep++; else if (")]}".includes(c)) deep--; else if (c === "," && !deep) break;
  }
  return [...out.matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1]);
};
const named = (s, words) => [...new Set(words.flatMap((w) => inside(s, w)).flatMap(first))];

const ACTS = { ".kt": ["act", "ask", "run", "attempt"], ".swift": ["act", "run", "attempt"] }, VIEWS = ["Load", "view", "ready"];
const APPS = [["安卓商城", PACK, ["android/ui"], ".kt"], ["iPhone 商城", PACK, ["ios/Zoare", "ios/Shared"], ".swift"], ["iPhone 的 QBI bot", DESK, ["ios/QBI"], ".swift"]];          // Shared 裡有登入那幾個，只有商城用
for (const [who, pack, dirs, end] of APPS) test(`${who}：畫面叫到的頁和動作，大腦每一個都有`, async () => {
  const s = textOf(dirs, end), acts = named(s, ACTS[end]), views = named(s, VIEWS), p = phone({ pack }), none = [];
  assert.ok(acts.length > 40 && views.length > 20, `只收到 ${acts.length} 個動作、${views.length} 頁，收名字的方法不對了`);
  for (const v of views) if (p.ctx.ZO_VIEW(v, "{").includes("沒有這一頁")) none.push(`頁 ${v}`);
  for (const a of acts) await new Promise((done) => { const old = p.ctx.NATIVE.done; p.ctx.NATIVE.done = (id, json, error) => { p.ctx.NATIVE.done = old; if (/沒有這個動作/.test(error || "")) none.push(`動作 ${a}`); done(); }; p.ctx.ZO_ACT("x", a, "{"); });
  assert.deepEqual(none, []); p.off();
});

test("安卓：用到的圖示都畫得出來", () => {
  const s = textOf(["android/ui"], ".kt"), have = new Set([...icons().matchAll(/^ {4}"([\w-]+)" to Line/gm)].map((m) => m[1]));
  assert.ok(have.size > 60);
  const used = [...new Set([...["Ico", "Dot", "RoundIcon"].flatMap((w) => inside(s, w)).flatMap((x) => [...x.split(",")[0].matchAll(/"([a-z][a-z-]*)"/g)].map((m) => m[1])), ...[...s.matchAll(/\bicon = "([a-z-]+)"/g)].map((m) => m[1])])];
  assert.ok(used.length > 25); assert.deepEqual(used.filter((n) => !have.has(n)), []);
});

// 安卓的資料格式是從 iPhone 的轉過來的。iPhone 每多一個欄位，安卓要跟著有，不然那一塊在安卓就是空的
test("安卓：資料格式跟 iPhone 的一個不少，看不懂的寫法會直接說出來", () => {
  const kt = models(), swift = textOf(["ios/Zoare/Models"], ".swift");
  const want = [...swift.matchAll(/struct (\w+): Decodable/g)].map((m) => m[1]); assert.ok(want.length > 60);
  const hand = new Set(["Maybe", "CartPage"]), missing = want.filter((n) => !new RegExp(`data class ${n === "List" ? "Listed" : n}\\(`).test(kt) && !hand.has(n) && !new RegExp(`class ${n}\\b`).test(textOf(["android/ui/base"], ".kt")));
  assert.deepEqual(missing, []);
  // 商品卡最常加欄位：一個一個對。卡裡面自己的小格式（倒數那一行）也對
  const body = /struct Card: Decodable[^{]*\{([\s\S]*?)\n\}/.exec(swift)[1], nest = /struct (\w+)[^{]*\{([^}]*)\}/g;
  for (const [name, fields] of [["Card", body.replace(nest, "")], ...[...body.matchAll(nest)].map((m) => [m[1], m[2]])]) {
    const has = new RegExp(`data class ${name}\\(([^)]*)\\)`).exec(kt)[1], list = [...fields.matchAll(/(?:\b(?:let|var) |, )(\w+): [\w.?[\]]+/g)].map((m) => m[1]);
    assert.ok(list.length > 2, `${name} 讀不到欄位`); for (const f of list) assert.match(has, new RegExp(`val \`?${f}\`?:`), `${name} 少了 ${f}`);
  }
  assert.doesNotMatch(kt, /undefined|\[object/); assert.equal((kt.match(/\(/g) || []).length, (kt.match(/\)/g) || []).length);
});

test("商城的時間照台灣的寫：手機在別的國家，結單、下單、付款的時間也不會跑掉", () => {
  const bad = files("brain/shop", ".js").filter((f) => /import \{[^}]*\b(md|mdw|hm|mdhm)\b[^}]*\} from "[^"]*format\.js"/.test(readFileSync(`${NATIVE}${f}`, "utf8")));
  assert.deepEqual(bad, []);
});
