// 資料連著變好幾次，每一頁只重問該問的次數（ios/Shared/Burst.swift、Shell.swift）。把真的那一支跑起來。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), read = (p) => readFileSync(at(p), "utf8");

test("一口氣說好幾次「變了」：不會一次說、一次整個重問；最後看到的一定是最新的", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const box = mkdtempSync(join(tmpdir(), "burstcheck-"));
  try {
    execFileSync(SWIFTC, ["-swift-version", "5", at("../../ios/Shared/Burst.swift"), at("./burstcheck/main.swift"), "-o", join(box, "burstcheck")], { stdio: "pipe" });
    const got = Object.fromEntries(execFileSync(join(box, "burstcheck"), { timeout: 60000 }).toString().trim().split("\n").map((l) => { const [name, times, last] = l.split("\t"); return [name, [Number(times), last]]; }));
    assert.deepEqual(got["說一次"], [1, "最新"]); assert.deepEqual(got["隔很久才又說"], [3, "最新"], "真的又變了，就要再問");
    for (const k of ["一口氣說五次", "問到一半又說三次"]) { assert.equal(got[k][1], "最新", k); assert.ok(got[k][0] <= 2, `${k}：重問了 ${got[k][0]} 次`); }
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
});

test("兩支手機的 Shell 都照這樣做；剛打開那一次直接問，不排隊", () => {
  const ios = read("../../ios/Shared/Shell.swift"), droid = read("../../android/ui/base/Shell.kt");
  assert.match(ios, /case "changed": Task \{ await burst\.run\(paint\) \}/); assert.match(ios, /Watch\.mark\("資料好了"\)\n\s+await paint\(\)/);
  assert.match(droid, /"changed" -> repaint\(\)/); assert.match(droid, /while \(stale\) \{ stale = false; paint\(\) \}/); assert.match(droid, /brain\.boot\(argsOf\("start" to asked\)\)\)\n\s+paint\(\)/);
});
