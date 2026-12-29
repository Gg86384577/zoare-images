// 商城 app：連結、小工具帶他去某一頁（ios/Shared/Arrive.swift、Shell.swift）。把真的那一支判斷跑起來，再看 Shell 真的有照它做。
// 沒有 Swift 編譯器的電腦就跳過；GitHub 上有，會真的跑。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SWIFTC = process.env.SWIFTC || "swiftc", has = spawnSync(SWIFTC, ["--version"]).status === 0;
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), swift = (p) => readFileSync(at(`../../ios/${p}`), "utf8");
const FORMS = "checkout,formula,listing,plusone,mallset,decorate,ownitem";

test("連結帶他去某一頁：還在打開時點的不會不見、打到一半的字不會被清掉、同一頁不會疊兩張", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const want = [
    // 還在打開的時候又點了一個連結：開好了去後面那一個
    [["late", "", "?at=order&id=A1"], "[?at=order&id=A1]"], [["late", "?p=p046", "?at=me"], "[?at=me]"],
    [["late", "?at=me", "?at=me"], "[]"], [["late", "", ""], "[]"],
    // 小工具要換到「我的」：上面疊著打到一半的許願 → 留著；只是在看「我的許願」、看過的訂單 → 清掉，回第一頁
    [["keeps", "orders,wish#ask", FORMS, "wish#ask", "far", "0"], "留著"], [["keeps", "orders,wish#mine", FORMS, "wish#ask", "far", "0"], "清掉"], [["keeps", "orders,order#A1", FORMS, "", "far", "0"], "清掉"], [["keeps", "", FORMS, "wish#ask", "here", "0"], "清掉"],
    [["keeps", "checkout", FORMS, "", "here", "0"], "留著"], [["keeps", "library,listing", FORMS, "", "far", "0"], "留著"],
    // 訂單那一頁打了後五碼、還沒回報：去銀行 app 看一眼再從小工具回來，還在。別張訂單上打的不算這一張的
    [["keeps", "orders,order#A1", FORMS, "order#A1", "far", "0"], "留著"], [["keeps", "orders,order#A2", FORMS, "order#A1", "here", "0"], "清掉"],
    // 現在這個分頁上開著一張有打字的面板（付運費、問問題）：下面那一頁不能被清掉；面板在別的分頁上就沒關係
    [["keeps", "orders,order#A1", FORMS, "", "here", "1"], "留著"], [["keeps", "orders,order#A1", FORMS, "", "far", "1"], "清掉"], [["keeps", "product", FORMS, "", "here", "2"], "留著"],
    // 連點兩個連結：第一個先換到別的分頁，第二個又換回來 → 面板下面那一頁還是不能清掉
    [["keeps", "orders,order#A1", FORMS, "order#A1+", "far", "1"], "留著"], [["keeps", "orders,order#A2", FORMS, "order#A1+", "far", "1"], "清掉"],
    // 同一張單的小工具連按兩次：不再疊一張；不同的單、不同的頁照樣疊
    [["top", "order", '{"id":"A1"}', "order", '{"id":"A1"}'], "不再疊"], [["top", "order", '{"id":"A1"}', "order", '{"id":"A2"}'], "疊一張"],
    [["top", "orders", '{"status":"doing"}', "orders", '{"status":"doing"}'], "不再疊"], [["top", "orders", '{"status":"all"}', "orders", '{"status":"doing"}'], "疊一張"],
    [["top", "", "{}", "order", '{"id":"A1"}'], "疊一張"], [["top", "product", '{"id":"A1"}', "order", '{"id":"A1"}'], "疊一張"],
    // 沒填的那一格跟沒有那一格是同一頁；打到一半的許願上面，不會疊一張空的；沒有打字的照樣疊
    [["top", "wish", "{}", "wish", '{"zone":""}'], "不再疊"], [["top", "wish", '{"zone":null}', "wish", "{}"], "不再疊"], [["top", "wish", '{"tab":"mine"}', "wish", '{"zone":""}'], "疊一張"],
    [["top", "wish", '{"tab":"mine"}', "wish", '{"zone":""}', "typing"], "不再疊"], [["top", "product", '{"id":"A1"}', "wish", "{}", "typing"], "疊一張"], [["top", "", "{}", "wish", "{}", "typing"], "疊一張"],
    // 在 A1 那張單打了後五碼，按的是 B2 那張單的小工具 → 要去得了 B2；A1 的還在下面
    [["top", "order", '{"id":"A1"}', "order", '{"id":"B2"}', "typing"], "疊一張"], [["top", "order", '{"id":"A1"}', "order", '{"id":"A1","from":"widget"}', "typing"], "不再疊"],
  ];
  const box = mkdtempSync(join(tmpdir(), "arrivecheck-"));
  try {
    execFileSync(SWIFTC, [at("../../ios/Shared/Arrive.swift"), at("../../ios/Shared/JSON.swift"), at("./arrivecheck/main.swift"), "-o", join(box, "arrivecheck")], { stdio: "pipe" });
    const got = execFileSync(join(box, "arrivecheck"), { input: want.map(([q]) => q.join("\t") + "\n").join("") }).toString().trim().split("\n");
    assert.deepEqual(got, want.map((w) => w[1]));
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
});

test("真的跑一遍 Shell 換頁那一段：打到一半的還在、看過的清掉、連著點去後面那一個", { skip: has ? false : "這台電腦沒有 Swift" }, () => {
  const shell = swift("Shared/Shell.swift"), cut = (from, to) => { const a = shell.indexOf(from), b = shell.indexOf(to, a); assert.ok(a > 0 && b > a, `Shell.swift 裡找得到這一段：${from}`); return shell.slice(a, b); };
  const nav = readFileSync(at("./arrivecheck/nav.swift"), "utf8").replace("//@@ROUTE@@", () => cut("struct Route: Hashable", "\n/// 跳出來的一句話")).replace("    //@@NAV@@", () => cut("    /// 已經在裡面了：問大腦這個連結要去哪", "    /// 先把那一頁的內容問好放著"));
  assert.ok(!nav.includes("@@"), "兩段都換上真的程式了");
  const box = mkdtempSync(join(tmpdir(), "navcheck-"));
  try {
    writeFileSync(join(box, "main.swift"), nav);
    execFileSync(SWIFTC, ["-swift-version", "5", at("../../ios/Shared/Arrive.swift"), at("../../ios/Shared/JSON.swift"), join(box, "main.swift"), "-o", join(box, "navcheck")], { stdio: "pipe" });
    assert.deepEqual(JSON.parse(execFileSync(join(box, "navcheck"), { timeout: 60000 }).toString()), [
      ["後五碼", "me：", "me：orders、order A1", "me："],
      ["別張單", "me：order A1、order B2", "me：order A1、order B2", "me：order A1、order B2"],
      ["許願", "me：", "me：wish", "me：wish、wish", "me：wish、wish"],
      ["開著的面板", "browse：", "me：orders、order A1", "me："],
      ["結帳", "me：", "cart：checkout", "cart："],
      ["連點兩個", "browse：", "browse："],
      ["藏起來的分頁", "home：", "沒留東西", "mall："],
      ["剛長出來的分頁", "mall：", "帶著東西"],
      ["去看看", "cart：", "cart：", "browse：product p1", "browse：", "滑回上面 1 次", "me：", "browse："],
    ]);
  } catch (e) { if (e.stderr?.length) console.error(e.stderr.toString().slice(0, 4000)); throw e; } finally { rmSync(box, { recursive: true, force: true }); }
});

test("Shell 真的照這幾個判斷做：開好之後補去晚到的連結、連結換分頁用 soft、推頁之前先看最上面", () => {
  const shell = swift("Shared/Shell.swift");
  assert.match(shell, /let asked = start\n\s+do \{\n\s+let o = try JSONDecoder\(\)\.decode\(Opening\.self, from: try await brain\.boot\(\["start": \.str\(asked\)\]\)\)/);
  assert.match(shell, /let late = Arrive\.late\(asked: asked, now: start\)[^\n]*\n\s+start = ""/, "比完才清掉");
  assert.match(shell, /if !late\.isEmpty \{ await land\(late\) \}[^\n]*\n\s+if o\.join \{ await join\(\) \}/, "先去晚到的那一頁，再問要不要合帳號：問的時候又點了更新的連結，舊的不會後到");
  assert.match(shell, /landing \+= 1\n\s+let mine = landing\n\s+guard let go = [^\n]*, mine == landing else \{ return \}/, "連著點兩個連結：前面那個還在問大腦，就不去了");
  assert.match(shell, /await folded\(\)\n\s+if mine == landing \{ self\.go\(r, go\.params \?\? \[:\], soft: true\) \}/, "等面板收起來的時候又點了別的：去後面那一個");
  assert.match(shell, /let stack = \(paths\[name\] \?\? \[\]\)\.map \{ \(name: \$0\.name, place: \$0\.place\(in: name\)\) \}\n\s+let keep = soft && Arrive\.keeps\(stack: stack, forms: Self\.forms, drafts: drafts, here: name == tab, held: held\)\n\s+if !keep \{ paths\[name\] = \[\] \}/);
  assert.match(shell, /let typing = soft && drafts\.contains\(top\?\.place\(in: tab\) \?\? ""\)\n\s+if !Arrive\.onTop\(top\.map \{ \(\$0\.name, \$0\.params\) \}, \(r\.name, r\.params\), typing: typing\) \{ path\.append\(r\) \}/);
  assert.match(shell, /else \{ push\(Route\(name, params, zoom: zoom\), soft: soft\) \}/, "連結帶來的那一種，推頁的時候也知道");
  assert.equal((shell.match(/soft: true/g) || []).length, 2, "只有連結進來的兩個地方（剛打開、已經在裡面）是 soft；他自己按的照舊回第一頁");
});

test("有打字的那幾頁都登記了，名字都是真的頁；合帳號那一張不會被連結收掉", () => {
  const pages = swift("Zoare/Pages.swift"), forms = /Shell\.forms = \[([^\]]+)\]/.exec(pages)[1].split(",").map((x) => x.trim().replace(/"/g, ""));
  assert.deepEqual(forms, FORMS.split(","));
  for (const f of forms) assert.match(pages, new RegExp(`case "${f}":`), f);
  // 這幾頁的字是放在那一頁自己身上的（@State）：頁被清掉就沒了
  for (const [f, file] of [["checkout", "Cart/CheckoutView.swift"], ["formula", "Mall/FormulaView.swift"], ["plusone", "Mall/PlusView.swift"], ["mallset", "Mall/MallsetView.swift"], ["decorate", "Mall/DecorateView.swift"], ["ownitem", "Mall/OwnItemView.swift"]]) assert.match(swift(`Zoare/${file}`), /@State private var (text|vals|name|typed|d)\b/, f);
  assert.match(swift("Shared/Door.swift"), /Sheet\(title: m\.title, stay: true\)/);
  const small = swift("Shared/Small.swift"); assert.match(small, /count\(stay\)[^\n]*count\(false\)/, "不能收的面板有算進去，關掉會減回來"); assert.match(small, /shell\.held \+= on \? 1 : -1\n\s+shell\.draft\(place \+ Arrive\.sheet, on\)/, "也記在下面那一頁的名下");
  // 許願、後五碼：真的打了字才算。那一頁是哪一頁，由 Frame 放進去；打字的格子一個都不能漏
  assert.match(swift("Shared/Frame.swift"), /Pages\.page\(r\)[^\n]*\.environment\(\\\.place, r\.place\(in: tab\)\)/); assert.match(small, /onChange\(of: on, initial: true\) \{ _, now in shell\.draft\(place, now\) \}/);
  const wish = swift("Zoare/Me/WishView.swift"), send = /let d: Args = \[([^\]]+)\]/.exec(wish)[1], held = /\.drafting\(!\[([^\]]+)\]\.allSatisfy/.exec(wish)[1].split(", ");
  assert.deepEqual([...send.matchAll(/"(\w+)": \.str\((\w+)\)/g)].map((m) => m[2]).filter((x) => !["from", "rid"].includes(x)).sort(), [...held].sort(), "許願要送出去的每一格（除了一開始就選好的）都算");
  assert.match(swift("Zoare/Order/PayBox.swift"), /which\.drafting\(!five\.isEmpty && !\["check", "paid"\]\.contains\(pay\.state\)\)/, "回報出去了就不用再留");
});
