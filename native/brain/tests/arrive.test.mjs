// 商城 app：連結、小工具帶他去某一頁（ios/Shared/Arrive.swift、Shell.swift）。把真的那一支判斷跑起來，再看 Shell 真的有照它做。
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
const FORMS = "wish,checkout,formula,listing,plusone,mallset,decorate,ownitem";

test("連結帶他去某一頁：還在打開時點的不會不見、打到一半的字不會被清掉、同一頁不會疊兩張", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const want = [
    // 還在打開的時候又點了一個連結：開好了去後面那一個
    [["late", "", "?at=order&id=A1"], "[?at=order&id=A1]"], [["late", "?p=p046", "?at=me"], "[?at=me]"],
    [["late", "?at=me", "?at=me"], "[]"], [["late", "", ""], "[]"],
    // 小工具要換到「我的」：上面疊著打到一半的許願 → 留著；只是看過的訂單 → 清掉，回第一頁
    [["keeps", "orders,wish", FORMS, "far", "0"], "留著"], [["keeps", "orders,order", FORMS, "far", "0"], "清掉"], [["keeps", "", FORMS, "here", "0"], "清掉"],
    [["keeps", "checkout", FORMS, "here", "0"], "留著"], [["keeps", "library,listing", FORMS, "far", "0"], "留著"],
    // 現在這個分頁上開著一張有打字的面板（付運費、問問題）：下面那一頁不能被清掉；面板在別的分頁上就沒關係
    [["keeps", "orders,order", FORMS, "here", "1"], "留著"], [["keeps", "orders,order", FORMS, "far", "1"], "清掉"], [["keeps", "product", FORMS, "here", "2"], "留著"],
    // 同一張單的小工具連按兩次：不再疊一張；不同的單、不同的頁照樣疊
    [["top", "order", '{"id":"A1"}', "order", '{"id":"A1"}'], "不再疊"], [["top", "order", '{"id":"A1"}', "order", '{"id":"A2"}'], "疊一張"],
    [["top", "orders", '{"status":"doing"}', "orders", '{"status":"doing"}'], "不再疊"], [["top", "orders", '{"status":"all"}', "orders", '{"status":"doing"}'], "疊一張"],
    [["top", "", "{}", "order", '{"id":"A1"}'], "疊一張"], [["top", "product", '{"id":"A1"}', "order", '{"id":"A1"}'], "疊一張"],
  ];
  const box = mkdtempSync(join(tmpdir(), "arrivecheck-"));
  try {
    execFileSync(SWIFTC, [at("../../ios/Shared/Arrive.swift"), at("../../ios/Shared/JSON.swift"), at("./arrivecheck/main.swift"), "-o", join(box, "arrivecheck")], { stdio: "pipe" });
    const got = execFileSync(join(box, "arrivecheck"), { input: want.map(([q]) => q.join("\t") + "\n").join("") }).toString().trim().split("\n");
    assert.deepEqual(got, want.map((w) => w[1]));
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
});

test("Shell 真的照這幾個判斷做：開好之後補去晚到的連結、連結換分頁用 soft、推頁之前先看最上面", () => {
  const shell = swift("Shared/Shell.swift");
  assert.match(shell, /let asked = start\n\s+do \{\n\s+let o = try JSONDecoder\(\)\.decode\(Opening\.self, from: try await brain\.boot\(\["start": \.str\(asked\)\]\)\)/);
  assert.match(shell, /let late = Arrive\.late\(asked: asked, now: start\)[^\n]*\n\s+start = ""/, "比完才清掉");
  assert.match(shell, /if !late\.isEmpty \{ await land\(late\) \}/);
  assert.match(shell, /if let r = go\.route \{ await folded\(\); self\.go\(r, go\.params \?\? \[:\], soft: true\) \}/);
  assert.match(shell, /let keep = soft && Arrive\.keeps\(stack: \(paths\[name\] \?\? \[\]\)\.map\(\\\.name\), forms: Self\.forms, here: name == tab, held: held\)\n\s+if !keep \{ paths\[name\] = \[\] \}/);
  assert.match(shell, /if !Arrive\.onTop\(path\.last\.map \{ \(\$0\.name, \$0\.params\) \}, \(r\.name, r\.params\)\) \{ path\.append\(r\) \}/);
  assert.equal((shell.match(/soft: true/g) || []).length, 2, "只有連結進來的兩個地方（剛打開、已經在裡面）是 soft；他自己按的照舊回第一頁");
});

test("有打字的那幾頁都登記了，名字都是真的頁；合帳號那一張不會被連結收掉", () => {
  const pages = swift("Zoare/Pages.swift"), forms = /Shell\.forms = \[([^\]]+)\]/.exec(pages)[1].split(",").map((x) => x.trim().replace(/"/g, ""));
  assert.deepEqual(forms, FORMS.split(","));
  for (const f of forms) assert.match(pages, new RegExp(`case "${f}":`), f);
  // 這幾頁的字是放在那一頁自己身上的（@State）：頁被清掉就沒了
  for (const [f, file] of [["wish", "Me/WishView.swift"], ["checkout", "Cart/CheckoutView.swift"], ["formula", "Mall/FormulaView.swift"], ["plusone", "Mall/PlusView.swift"], ["mallset", "Mall/MallsetView.swift"], ["decorate", "Mall/DecorateView.swift"], ["ownitem", "Mall/OwnItemView.swift"]]) assert.match(swift(`Zoare/${file}`), /@State private var (text|vals|name|typed|d)\b/, f);
  assert.match(swift("Shared/Door.swift"), /Sheet\(title: m\.title, stay: true\)/);
  assert.match(swift("Shared/Small.swift"), /count\(stay\)[^\n]*count\(false\)/, "不能收的面板有算進去，關掉會減回來");
});
