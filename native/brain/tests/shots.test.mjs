// 雲端 Mac 上「真的連線走一趟」：有沒有真的走完，要看得準。
// 有一次模擬 iPhone 走到一半停了，測試程式自己重開，多印了一行「跑了 0 項、0 個失敗」，結果亮了綠燈
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SH = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../tools/shots.sh"), "utf8");
const FN = SH.split("\n").find((l) => l.startsWith("passed() {"));
const LINE = (n, bad) => `\t Executed ${n} test${n === 1 ? "" : "s"}, with ${bad} failure${bad === 1 ? "" : "s"} (0 unexpected) in 490.273 (490.279) seconds`;
const passed = (text, n = 1) => { const f = join(mkdtempSync(join(tmpdir(), "shots-")), "x.txt"); writeFileSync(f, text); return spawnSync("bash", ["-c", `set -u\n${FN}\npassed "$1" "$2"`, "x", f, String(n)]).status === 0; };

test("真的走完、一項都沒錯才算過", () => {
  assert.ok(FN, "tools/shots.sh 裡要有 passed 這一支");
  assert.equal(passed(["連線：第一張單", LINE(1, 0), LINE(1, 0), "** TEST SUCCEEDED **"].join("\n")), true);
  assert.equal(passed([LINE(1, 0), LINE(1, 0)].join("\n")), true, "做完之後 xcodebuild 自己沒收掉、被我們收掉的，沒有最後那一句，一樣算過");
  assert.equal(passed([LINE(3, 0)].join("\n"), 3), true);
});
test("走到一半停了、有一項不對、少跑一項，都不能亮綠燈", () => {
  const cut = ["/x/LiveRun.swift:252: error: -[QBITests.LiveRun testTrip] : Failed to get matching snapshots: Timed out while evaluating UI query.", LINE(0, 0), LINE(0, 0), "** TEST FAILED **"];
  assert.equal(passed(cut.join("\n")), false, "測試程式重開之後的「0 項、0 個失敗」不算");
  assert.equal(passed([LINE(0, 0), LINE(0, 0)].join("\n")), false);
  assert.equal(passed([...cut, LINE(1, 0)].join("\n")), false, "前面出過錯，後面重跑過了也要說出來");
  assert.equal(passed([LINE(1, 2), "** TEST FAILED **"].join("\n")), false);
  assert.equal(passed("花太久，被停掉，什麼都沒印"), false);
  assert.equal(passed([LINE(2, 0)].join("\n"), 3), false);
});
test("連線那一趟是用這一支判斷的，不是自己找字", () => {
  assert.match(SH, /passed ios\/build\/LiveRun\.txt 1 \|\| \{/);
  assert.doesNotMatch(SH, /grep -q "with 0 failures"/);
});
