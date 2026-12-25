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
    const swift = readFileSync(at("../../ios/QBI/Voice/Voice.swift"), "utf8"), plain = swift.replace("import SwiftUI\nimport UIKit\n", "import Foundation\nimport Observation\n");
    assert.notEqual(plain, swift, "開頭那兩行 import 換掉了，才能在沒有 iPhone 的電腦上跑");
    writeFileSync(join(box, "Voice.swift"), plain);
    execFileSync(SWIFTC, ["-swift-version", "5", join(box, "Voice.swift"), at("../../ios/Shared/JSON.swift"), at("./voicecheck/fakes.swift"), at("./voicecheck/main.swift"), "-o", join(box, "voicecheck")], { stdio: "pipe" });
    return JSON.parse(execFileSync(join(box, "voicecheck"), { timeout: 60000 }).toString());
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
}

test("說完了：最後幾個字也算進去（「…，取消」不會變成馬上做）；等不到就照聽到的；關掉面板就是不要了", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const { 讓開, 第一次問, ...got } = run();
  assert.deepEqual(got, { 一起到: ["幫我發文，取消"], 先後到: ["幫我發文，不要了"], 沒有再來: ["明天發文"], 晚一秒到: ["明天發文，三點"], 最後才有字: ["查庫存"], 斷線: ["回客人，先不要"], 關掉: [] });
});

test("語音頁開著的時候按了別的小工具：沒有話會弄丟才讓開；按了麥克風：手上沒有還沒處理的才重新聽", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().讓開, ["剛打開：讓開，不動", "說到一半：留著，不動", "等他點頭：留著，不動", "還沒打字：讓開，重新聽", "打到一半：留著，不動", "做好了：讓開，重新聽", "回他一句：讓開，重新聽", "看示範：讓開，重新聽"]);
});

test("第一次用、iPhone 正在問能不能聽的時候：還不能寫「我在聽」；開始聽了才寫", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  assert.deepEqual(run().第一次問, ["true", "false"]);
});
