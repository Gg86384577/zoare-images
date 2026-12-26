// 用講的交代（ios/QBI/Voice/Voice.swift）：把真的那一支跑起來，麥克風、大腦換成假的（voicecheck/fakes.swift），看最後交代出去的是哪一句。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url));

/** 把真的那一支編好跑一次：每一種狀況最後變成怎樣 */
let once; const run = () => (once ??= check());
function check() {
  const box = mkdtempSync(join(tmpdir(), "voicecheck-"));
  try {
    const swift = readFileSync(at("../../ios/QBI/Voice/Voice.swift"), "utf8"), swap = (s, a, b) => { assert.equal(s.split(a).length, 2, `Voice.swift 裡剛好有一個：${a}`); return s.replace(a, b); };
    // 開頭那兩行 import 換掉，才能在沒有 iPhone 的電腦上跑；最久聽 60 秒換成測試說的（fakes.swift 的 Limit），不用真的等
    const plain = swap(swap(swift, "import SwiftUI\nimport UIKit\n", "import Foundation\nimport Observation\n"), "later(60_000)", "later(Limit.ms)");
    writeFileSync(join(box, "Voice.swift"), plain);
    execFileSync(SWIFTC, ["-swift-version", "5", join(box, "Voice.swift"), at("../../ios/Shared/JSON.swift"), at("./voicecheck/fakes.swift"), at("./voicecheck/main.swift"), "-o", join(box, "voicecheck")], { stdio: "pipe" });
    return JSON.parse(execFileSync(join(box, "voicecheck"), { timeout: 120000 }).toString());
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
}

test("說完了：最後幾個字也算進去（「…，取消」不會變成馬上做）；等不到就照聽到的；關掉面板就是不要了", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const { 讓開, 第一次問, 接著說沒再講, 圓鈕接著說, 又按一次麥克風, 說太長, 說太久, 麥克風好了, 別人的連結, ...got } = run();
  assert.deepEqual(got, { 一起到: ["幫我發文，取消"], 先後到: ["幫我發文，不要了"], 沒有再來: ["明天發文"], 晚一秒到: ["明天發文，三點"], 最後才有字: ["查庫存"], 斷線: ["回客人，先不要"], 關掉: [] });
});

test("語音頁開著的時候按了別的小工具：沒有話會弄丟才讓開；按了麥克風：手上沒有還沒處理的才重新聽", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().讓開, ["剛打開：讓開，不動", "說到一半：留著，不動", "等他點頭：留著，不動", "還沒打字：讓開，重新聽", "打到一半：留著，不動", "做好了：讓開，重新聽", "回他一句：讓開，重新聽", "看示範：讓開，重新聽"]);
});

test("第一次用、iPhone 正在問能不能聽的時候：還不能寫「我在聽」；開始聽了才寫", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().第一次問, ["true", "false"]);
});

test("按了「接著說」之後沒有再講（安靜、離開、麥克風壞了）：不會拿前半句就去做，再問一次；圓鈕寫「接著說」就真的接著", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().接著說沒再講, ["沒再說話：half，做了[]", "離開：half，做了[]", "麥克風壞了：half，做了[]", "等他點頭的：plan，做了[]"]);
  assert.deepEqual(run().圓鈕接著說, ['done，做了["直接把新品發到FB"]']);
});

test("剛開始做的那一件還在唸，又按麥克風說下一件：面板不會自己關掉跑去看第一件，第一件有說一聲", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().又按一次麥克風, ["可以重新聽：true", "面板還開著", "帶他去了[]", "第一件說了一聲", "畫面上：幫我"]);
});

test("說滿 60 秒被切斷的那一句：一定要他看過再按。按了「接著說」沒有再講、停在一半、剛好切到別的 app，都不會變成自己去做；真的接著講完了才算", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().說太久, ["沒再說話：plan，做了[] → plan，做了[]", "離開：plan，做了[] → plan，做了[]", "麥克風壞了：plan，做了[] → plan，做了[]", '接著講完：plan，做了[] → done，做了["直接查訂單和庫存"]',
    "只說了一半：plan，做了[]", "剛好切走：還在等字 → plan，做了[]"]);
});

test("說到滿了不會直接去做；麥克風好了就真的再試；別人的連結叫出來的不會自己開始聽", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().說太長, ["plan，做了 0 件，有寫只聽到這裡：true"]);
  assert.deepEqual(run().麥克風好了, ["圓鈕：在聽", "再說一次：在聽"]);
  assert.deepEqual(run().別人的連結, ["打開：沒有開麥克風，deaf", "點了圓鈕：在聽，算他自己說的：true"]);
});
