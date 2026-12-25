// 「快結單」小工具什麼時候要換一張（ios/ZoareGlance/Turns.swift）：把真的那一支跑起來，一秒一秒看小工具上寫的字對不對。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const HOUR = 3600, DAY = 24 * HOUR;
function turns(asks) {
  const box = mkdtempSync(join(tmpdir(), "turnscheck-"));
  try {
    execFileSync(SWIFTC, ["-O", at("../../ios/ZoareGlance/Turns.swift"), at("./turnscheck/main.swift"), "-o", join(box, "turnscheck")], { stdio: "pipe" });
    return JSON.parse(execFileSync(join(box, "turnscheck"), { input: JSON.stringify(asks), maxBuffer: 64e6 }).toString());
  } finally { rmSync(box, { recursive: true, force: true }); }
}

test("快結單：一次最多八張；寫出來的時間從來不會比真的多；結單了就換下一個；排完會再排下一輪", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const now = 1798230000.37, asks = [{ now, ends: [] }, { now, ends: [now - 5, now + 3 * DAY] }, { now: 1798230000, ends: [1798230000 + 2 * DAY, 1798230000 + DAY, 1798230000 + 5 * HOUR] }];
  for (let i = 0; i < 400; i++) { const t = now + rnd() * DAY; asks.push({ now: t, ends: Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => { const e = t + rnd() * (rnd() < 0.5 ? 4 * DAY : 14 * HOUR); return rnd() < 0.7 ? Math.ceil(e / 60) * 60 : e; }) }); }
  const told = turns(asks);
  assert.deepEqual([told[0].at, told[0].next], [[now], now + 12 * HOUR], "沒有快結單的：十二小時後再看就好");
  asks.forEach((a, i) => {
    const x = told[i], ends = a.ends.filter((e) => e > a.now).sort((p, q) => p - q), say = JSON.stringify(a);
    assert.equal(x.at[0], a.now, "第一張就是現在");
    assert.ok(x.at.length <= 8, `${say} 排了 ${x.at.length} 張`);
    assert.ok(x.at.every((t, k) => !k || t > x.at[k - 1]) && x.next > x.at.at(-1), `${say} 一張比一張晚`);
    assert.ok(x.next - a.now >= 40 * 60 || x.at.length === 8, `${say} 下一輪不能太快`);
    // 每一張放著的那一段時間裡：看得到的那三個（最快結單的）寫的字都要對
    for (let k = 0; k < x.at.length; k++) {
      const from = x.at[k], to = Math.min(x.at[k + 1] ?? x.next, x.next), seen = ends.filter((e) => e > from).slice(0, 3);
      for (const e of seen) {
        assert.ok(e >= to - 1e-3, `${say}：已經結單的還掛在上面 ${Math.round(to - e)} 秒`);
        if (e - from >= DAY) { const says = Math.floor((e - from) / HOUR) * HOUR; assert.ok(says - (e - to) <= 1.001, `${say}：寫還有 ${says / HOUR} 小時，其實少了 ${Math.round(says - (e - to))} 秒`); }
      }
    }
  });
});
