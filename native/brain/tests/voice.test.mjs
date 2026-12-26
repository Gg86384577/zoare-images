// 用講的交代（ios/QBI/Voice/Voice.swift）：把真的那一支跑起來，麥克風、大腦換成假的（voicecheck/fakes.swift），看最後交代出去的是哪一句。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { extra, pieces } from "../../../app/js/core/speech.js";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url));

/** 把真的那一支編好跑一次：每一種狀況最後變成怎樣。分三部分一起開，不用一個等一個 */
let once; const run = () => (once ??= check());
async function check() {
  const box = mkdtempSync(join(tmpdir(), "voicecheck-"));
  try {
    const swift = readFileSync(at("../../ios/QBI/Voice/Voice.swift"), "utf8"), swap = (s, a, b) => { assert.equal(s.split(a).length, 2, `Voice.swift 裡剛好有一個：${a}`); return s.replace(a, b); };
    // 開頭那兩行 import 換掉，才能在沒有 iPhone 的電腦上跑；最久聽 60 秒、8 秒沒聲音就不等，換成測試說的（fakes.swift 的 Limit），不用真的等
    const plain = [["import SwiftUI\nimport UIKit\n", "import Foundation\nimport Observation\n"], ["later(60_000)", "later(Limit.ms)"], ["wait(8000)", "wait(Limit.first)"]].reduce((t, [a, b]) => swap(t, a, b), swift);
    writeFileSync(join(box, "Voice.swift"), plain);
    const app = join(box, "voicecheck");
    execFileSync(SWIFTC, ["-swift-version", "5", join(box, "Voice.swift"), at("../../ios/QBI/Voice/HeardPieces.swift"), at("../../ios/Shared/JSON.swift"), at("./voicecheck/fakes.swift"), at("./voicecheck/main.swift"), "-o", app], { stdio: "pipe" });
    const part = (name, input = "") => new Promise((ok, no) => { const p = execFile(app, [name], { timeout: 120000, maxBuffer: 1 << 24 }, (e, out) => (e ? no(e) : ok(JSON.parse(out)))); p.stdin.end(input); });
    const [table, ...rest] = await Promise.all([part("table", JSON.stringify(TABLE.concat(WILD))), part("base"), part("more"), part("gaps")]);
    return Object.assign({ table }, ...rest);
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
}

// ---- 收到的字怎麼記（iPhone 的 HeardPieces.swift、網頁的 speech.js 各一份）----
const say = (...takes) => ({ takes: takes.map((x) => (x === "|" ? { ms: 0 } : { ms: x[0], text: x[1] })) });
/** [說明, 收到什麼, 應該留下哪幾段]。| ＝辨識停了、換一段新的 */
const KEPT = [
  ["一直變長", say([0, "把"], [200, "把新品"], [500, "把新品寫文案"]), ["把新品寫文案"]],
  ["邊說邊改字", say([0, "差一"], [200, "查一下"], [400, "查一下定單"], [900, "查一下訂單，"], [1200, "查一下訂單，回客人"]), ["查一下訂單，回客人"]],
  ["停了一下，前面的字被清掉", say([0, "把新品寫文案"], [1900, "然"], [2100, "然後發到 IG"]), ["把新品寫文案", "然後發到 IG"]],
  ["停了一下，後面的一次來一長串", say([0, "把新品寫文案"], [1900, "然後發到 IG 和 FB 都要"]), ["把新品寫文案", "然後發到 IG 和 FB 都要"]],
  ["停了一下，系統沒有清掉", say([0, "把新品寫文案"], [1900, "把新品寫文案然後"], [2100, "把新品寫文案，然後發到 IG"]), ["把新品寫文案，然後發到 IG"]],
  ["停的時候補了標點，才清掉", say([0, "不要發文"], [900, "不要發文。"], [1500, "改"], [1700, "改成明天發"]), ["不要發文。", "改成明天發"]],
  ["很短的一句也不能弄丟", say([0, "不要"], [1600, "發文"]), ["不要", "發文"]],
  ["兩段有一樣的字", say([0, "不要發文"], [1600, "發"], [1800, "發文案給我"]), ["不要發文", "發文案給我"]],
  ["兩段開頭一樣", say([0, "不要發文"], [1600, "不要"], [1900, "不要回客人"]), ["不要發文", "不要回客人"]],
  ["停了一下，系統沒有清掉，順便改了幾個字", say([0, "把新聘寫問案"], [1900, "把新品寫文案然後"]), ["把新品寫文案然後"]],
  ["剛開口的那兩個字整個改掉", say([0, "差點"], [700, "查訂單"]), ["查訂單"]],
  ["開頭一樣的下一段", say([0, "查訂單然後回覆客人"], [300, "查"], [500, "查庫存"]), ["查訂單然後回覆客人", "查庫存"]],
  ["只是把最後幾個字收回去", say([0, "查訂單然後"], [200, "查訂單"]), ["查訂單"]],
  ["清掉兩次", say([0, "先查訂單"], [1500, "再回客人"], [3200, "最後給我看報表"]), ["先查訂單", "再回客人", "最後給我看報表"]],
  ["最後又把全部的字給一次", say([0, "把新品寫文案。"], [1900, "然後發到 IG"], [3000, "把新品寫文案，然後發到 IG。"]), ["把新品寫文案，然後發到 IG。"]],
  ["辨識停了，換一段新的", say([0, "查訂單"], "|", [300, "回客人"]), ["查訂單", "回客人"]],
  ["停了，什麼都還沒說", say("|", [300, "查訂單"]), ["查訂單"]],
];
/** [要關的時候聽到哪裡, 後來變成怎樣, 多說了幾個字] */
const MORE = [["", "查", 1], ["查訂單", "查訂單", 0], ["查訂單", "查訂單。", 0], ["查訂單", "查訂單子", 1], ["查訂單", "查訂單，然後回客人", 5], ["叫三十件", "叫30件", 0], ["發到 IG", "發到 IG，先不要", 3], ["客人問的，回客人", "客人問的，回客", 0], ["單", "單子上", 2], ["", "", 0], ["發到 FB", "發到 FB，先不要發到 FB", 7], ["好好好好", "好好好好", 0], ["叫三萬個，回客人", "叫 30,000 個，回客人", 0], ["查定單", "查一下訂單，回客人", 0]];
const TABLE = [...KEPT.map((x) => x[1]), ...MORE.map(([shut, text]) => ({ shut, text }))];
/** 隨便亂給的 400 串：兩邊要一模一樣 */
const WILD = (() => {
  let n = 7; const dice = (k) => { n = (n * 1103515245 + 12345) % 2147483648; return Math.floor(n / 65536) % k; }, word = () => Array.from({ length: 1 + dice(7) }, () => "查訂單回客人，發到 Ig3"[dice(14)]).join("");
  return Array.from({ length: 400 }, () => {
    let ms = 0, last = "";
    return { takes: Array.from({ length: 2 + dice(7) }, () => { ms += [90, 300, 750, 850, 1300, 2000][dice(6)]; if (!dice(12)) { last = ""; return { ms }; } last = [last + word(), word(), last.slice(0, dice(6)), last + "。", last.slice(1) + word()][dice(5)]; return { ms, text: last }; }) };
  });
})();
const web = (row) => { if (row.shut !== undefined) return { extra: extra(row.shut, row.text) }; const p = pieces(); for (const t of row.takes) if (t.text === undefined) p.cut(); else p.take(t.text, 1e9 + t.ms); return { all: p.all() }; };

test("說到一半停一下，iPhone 會把前面的字清掉、從頭給：前面那幾段自己留著，不會只剩後半句；邊說邊改字、補標點不算", () => {
  for (const [name, row, want] of KEPT) assert.deepEqual(web(row).all.filter(Boolean), want, name);
  for (const [shut, text, n] of MORE) assert.equal(extra(shut, text), n, `${shut} → ${text}`);
});
test("收到的字怎麼記：iPhone 那一份跟網頁那一份，照同一張表、再加亂給的 400 串，一模一樣", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  const { table } = await run(), rows = TABLE.concat(WILD);
  assert.equal(table.length, rows.length); assert.ok(WILD.filter((r) => web(r).all.length > 1).length > 100, "亂給的裡面要真的有被清掉的");
  rows.forEach((row, i) => assert.deepEqual(table[i], web(row), JSON.stringify(row)));
});

test("說完了：最後幾個字也算進去（「…，取消」不會變成馬上做）；等不到就照聽到的；關掉面板就是不要了", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  const { table, 讓開, 第一次問, 接著說沒再講, 圓鈕接著說, 又按一次麥克風, 說太長, 說太久, 說到一半斷了, 沒聽完整, 前面的字被清掉, 麥克風好了, 別人的連結, ...got } = await run();
  assert.deepEqual(got, { 一起到: ["幫我發文，取消"], 先後到: ["幫我發文，不要了"], 沒有再來: ["明天發文"], 晚一秒到: ["明天發文，三點"], 最後才有字: ["查庫存"], 斷線: ["回客人，先不要"], 關掉: [] });
});

test("語音頁開著的時候按了別的小工具：沒有話會弄丟才讓開；按了麥克風：手上沒有還沒處理的才重新聽", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).讓開, ["剛打開：讓開，不動", "說到一半：留著，不動", "等他點頭：留著，不動", "還沒打字：讓開，重新聽", "打到一半：留著，不動", "做好了：讓開，重新聽", "回他一句：讓開，重新聽", "看示範：讓開，重新聽"]);
});

test("第一次用、iPhone 正在問能不能聽的時候：還不能寫「我在聽」；開始聽了才寫", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).第一次問, ["true", "false"]);
});

test("按了「接著說」之後沒有再講（安靜、離開、麥克風壞了）：不會拿前半句就去做，再問一次；圓鈕寫「接著說」就真的接著", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).接著說沒再講, ["沒再說話：half，做了[]", "離開：half，做了[]", "麥克風壞了：half，做了[]", "等他點頭的：plan，做了[]"]);
  assert.deepEqual((await run()).圓鈕接著說, ['done，做了["直接把新品發到FB"]']);
});

test("剛開始做的那一件還在唸，又按麥克風說下一件：面板不會自己關掉跑去看第一件，第一件有說一聲", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).又按一次麥克風, ["可以重新聽：true", "面板還開著", "帶他去了[]", "第一件說了一聲", "畫面上：幫我"]);
});

test("說滿 60 秒被切斷的那一句：一定要他看過再按。按了「接著說」沒有再講、停在一半、剛好切到別的 app，都不會變成自己去做；真的接著講完了才算", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).說太久, ["沒再說話：plan，做了[] → plan，做了[]", "離開：plan，做了[] → plan，做了[]", "麥克風壞了：plan，做了[] → plan，做了[]", '接著講完：plan，做了[] → done，做了["直接查訂單和庫存"]',
    "只說了一半：plan，做了[]", "剛好切走：還在等字 → plan，做了[]"]);
});

test("還在說的時候斷掉（網路、來電、聽寫被關掉、拿下耳機）：後面的沒聽到，要他看過再按；停下來才斷的就是說完了；還沒說就接上耳機，換一個麥克風接著聽", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).說到一半斷了, ["網路斷：plan，做了[]，lost", "來電：plan，做了[]，lost", "聽寫關了：plan，做了[]，lost", "拿下耳機：plan，做了[]，lost", "接不回去：plan，做了[]，lost", "收工才斷：plan，做了[]，lost",
    '接著講完：done，做了["直接查訂單和庫存"]，', '停了才斷：done，做了["直接查訂單"]，', '先接上耳機：在聽 → done，做了["直接查訂單"]，']);
});

test("麥克風正要關才開口、收工的時候字還一直進來、按了「說完了」等不到最後幾個字：都沒聽完整，要他看過再按；補標點、改一個字、停下來才收工的照常", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).沒聽完整, ["正要關才開口：plan，做了[]，lost", "後面又來一串：plan，做了[]，lost", '補標點：done，做了["直接查訂單。"]，', '改一個字：done，做了["直接查訂單子"]，',
    "最後幾個字等不到：有說在想 → plan，做了[]，slow", '停下來才收工：done，做了["直接查訂單"]，']);
});

test("說到一半停了一下、前面的字被系統清掉：做的是整句，不是後半句", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).前面的字被清掉, ['done，做了["直接把新品寫文案然後先給我看。"]，']);
});

test("說到滿了不會直接去做；麥克風好了就真的再試；別人的連結叫出來的不會自己開始聽", { skip: has ? false : "這台電腦沒有 Swift" }, async () => {
  assert.deepEqual((await run()).說太長, ["plan，做了 0 件，有寫只聽到這裡：true"]);
  assert.deepEqual((await run()).麥克風好了, ["圓鈕：在聽", "再說一次：在聽"]);
  assert.deepEqual((await run()).別人的連結, ["打開：沒有開麥克風，deaf", "點了圓鈕：在聽，算他自己說的：true"]);
});
