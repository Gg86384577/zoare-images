// 小工具點下去的連結（ios/QBIGlance/Knock.swift）：把真的那一支跑起來。別的 app、網頁也叫得出 qbibot://，只能打開頁面，不能讓它們叫 bot 做事。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), swift = (p) => readFileSync(at(`../../ios/${p}`), "utf8");

test("連結：暗號對才會叫 bot 去做、才會一打開就聽；沒有暗號、暗號不對、這支手機還沒有暗號，都只打開那一頁", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const mine = "0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0", go = "qbibot://go?what=patrol", want = [
    [mine, `${go}&k=${mine}`, "去做 patrol"], [mine, `qbibot://go?k=${mine}&what=cs`, "去做 cs"],
    [mine, go, "打開 chores"], [mine, `${go}&k=`, "打開 chores"], [mine, `${go}&k=${mine.toLowerCase()}`, "打開 chores"], [mine, `${go}&k=${mine.slice(1)}`, "打開 chores"],
    [mine, `${go}&k=1&k=${mine}`, "打開 chores"], ["", `${go}&k=`, "打開 chores"], ["", go, "打開 chores"], [mine, `${go}#k=${mine}`, "打開 chores"],
    [mine, "qbibot://talk", "打開 talk"], [mine, `qbibot://talk?k=${mine}`, "開始聽"], [mine, `qbibot://talk?k=${mine.slice(1)}`, "打開 talk"], [mine, "qbibot://talk?k=", "打開 talk"], ["", "qbibot://talk?k=", "打開 talk"], [mine, `qbibot://talk?say=x#k=${mine}`, "打開 talk"],
    [mine, "qbibot://task?id=a%20b", "看 a b"], [mine, "qbibot://task", "看 "],
    [mine, `https://example.com/go?what=patrol&k=${mine}`, "不理它"], [mine, "qbibot:go", "不理它"],
  ];
  const box = mkdtempSync(join(tmpdir(), "knockcheck-"));
  try {
    execFileSync(SWIFTC, [at("../../ios/QBIGlance/Knock.swift"), at("./knockcheck/main.swift"), "-o", join(box, "knockcheck")], { stdio: "pipe" });
    const got = execFileSync(join(box, "knockcheck"), { input: want.map(([p, u]) => `${p} ${u}\n`).join("") }).toString().trim().split("\n");
    assert.deepEqual(got.slice(0, want.length), want.map((w) => w[2]));
    assert.deepEqual(got.slice(want.length), ["打開 inbox", "看 t-1&k=x 好", "去做 patrol", "開始聽"], "小工具自己寫的，自己看得懂");
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
});

test("小工具上會打開 app 的一律用連結：按鈕（intent）只會在背後叫醒 app，畫面不會出來", () => {
  for (const f of ["QBIGlance/GlanceViews.swift", "QBIWidgets/QBIWidgets.swift", "ZoareGlance/GlanceViews.swift", "ZoareWidgets/ZoareWidgets.swift"]) assert.ok(!swift(f).includes("Button(intent:"), f);
  assert.match(swift("QBIGlance/GlanceViews.swift"), /Link\(destination: [^{]*c\.link\)/);
});

test("按了小工具要去的地方，先等一下的都有人接著叫：面板關掉、「換角色」關掉、回到前面、打開好了", () => {
  const app = swift("QBI/QBIApp.swift"), desk = swift("QBI/Desk/DeskBits.swift"), look = swift("QBI/Crew/LookSheet.swift");
  // next() 停下來等的每一種，結束的時候都要再叫一次；少一個，那一件就會卡到不知道什麼時候才突然跳出來
  assert.match(app, /if Pocket\.reading \|\| desk\.picking > 0 \{ return false \}/); assert.match(look, /\.onAppear \{ desk\.picking \+= 1 \}\.onDisappear \{ desk\.picking -= 1 \}/);
  assert.match(app, /\.onChange\(of: desk\.picking\) \{ _, now in if now == 0 \{ next\(\) \} \}/);
  assert.match(desk, /\n {4}var picking = 0\n/, "不能加 @ObservationIgnored：加了，上面那一行就不會動");
  assert.match(app, /onDismiss: \{ Pocket\.seen\(\); next\(\) \}/); assert.match(app, /onChange\(of: phase\) \{ _, now in if now == \.active \{ next\(\) \} \}/); assert.match(app, /onChange\(of: shell\.stage\) \{ _, now in if now == \.inside \{ next\(\) \} \}/);
});

test("別的 app、網頁叫出「用講的」：只打開那一張，不聽；自己的麥克風小工具帶著暗號，才會一打開就聽", () => {
  const hey = swift("QBI/Voice/Hey.swift"), app = swift("QBI/QBIApp.swift"), glance = swift("QBIGlance/Glance.swift");
  assert.match(hey, /case \.hear: errand = \.spot\(\.talk\)/); assert.match(hey, /case \.open\(let at\): if at == Spot\.talk\.rawValue \{ errand = \.quiet \}/);
  assert.match(app, /case \.quiet: desk\.open\(\.voice\("", "link", 0\)\)/, "不聽：Voice.begin 收到 link 就只打開（voice.test.mjs 有跑）");
  assert.match(glance, /self == \.talk \? Knock\.hear\(pass: Slate\.pass\(\)\)/);
  assert.equal((app.match(/desk\.open\(\.voice\("", "", 0\)\)/g) || []).length, 1, "會一打開就聽的只有一個地方：暗號對的那一顆");
});
