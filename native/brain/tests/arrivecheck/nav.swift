// 測試用（不在 app 裡）：把 ios/Shared/Shell.swift 裡「連結帶他去哪、換頁」那一段原封不動放進來跑（arrive.test.mjs 會把下面那一行換成真的程式）。
// 畫面、大腦換成假的：這裡只看最後在哪個分頁、疊了哪幾頁、打到一半的那一頁還在不在。
import Foundation
import Observation

//@@ROUTE@@

struct Opening: Decodable { struct Go: Decodable { var route: String?, params: Args?, say: String? } }
struct Transaction { var disablesAnimations = false }
func withTransaction(_ t: Transaction, _ run: () -> Void) { run() }
func nap(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }
enum Watch { static func mark(_ what: String) {} }

/// 假的大腦：連結寫什麼就去哪。slow＝這一個連結要想比較久
@MainActor final class Brain {
    func act<T: Decodable>(_ name: String, _ args: Args, as type: T.Type) async throws -> T {
        let q = args["query"]?.string ?? ""
        await nap(q.contains("slow") ? 200 : 10)
        let to = ["?at=me": #"{"route":"me","params":{}}"#, "?at=closing": #"{"route":"browse","params":{"sort":"closing"}}"#, "?go=wish": #"{"route":"wish","params":{"zone":""}}"#]
        let id = q.components(separatedBy: "id=").last ?? ""
        return try JSONDecoder().decode(T.self, from: Data((to[q] ?? #"{"route":"order","params":{"id":"\#(id)"}}"#).utf8))
    }
    func stand(_ route: String, _ params: Args, depth: Int) {}
    /// 分頁上的小數字：大腦現在的答案（沒寫＝跟手機上記的一樣）
    var tabs: [String: Int]?
    func view<T: Decodable>(_ name: String, as type: T.Type) async throws -> T { await nap(5); guard name == "tabs", let tabs else { throw CancellationError() }; return try JSONDecoder().decode(T.self, from: JSONEncoder().encode(tabs)) }
}

@MainActor @Observable final class Shell {
    var tab: String
    var paths: [String: [Route]] = [:]
    var parcel: [String: Args] = [:]
    var rise: [String: Int] = [:]
    @ObservationIgnored var moved: Arrive.Move?
    let roots: Set<String>, home: String, brain = Brain()
    var badges: [String: Int] = [:]
    static let hidden = -1
    init(_ tabs: [String]) { tab = tabs[0]; home = tabs[0]; roots = Set(tabs) }
    static var alias: (String, Args) -> (String, Args) = { ($0, $1) }
    func warm(_ r: Route) async { await nap(5) }
    func say(_ text: String, icon: String) {}
    func tap(_ query: String) async { await land(query) }

    //@@NAV@@

    /// 「分頁：第一頁疊上來的每一頁」
    var seen: String { "\(tab)：" + path.map { $0.name + ($0.params["id"]?.string.map { " \($0)" } ?? "") }.joined(separator: "、") }
}

@MainActor func all() async -> [[String]] {
    Shell.forms = ["checkout", "listing"]
    var got: [[String]] = []
    func app(_ at: String = "me") -> Shell { let s = Shell(["home", "browse", "mall", "cart", "me"]); s.tab = at; return s }
    /// 他自己在 app 裡按進去
    func into(_ s: Shell, _ name: String, _ params: Args = [:]) async { s.go(name, params); await nap(25) }
    func link(_ s: Shell, _ q: String) async { await s.tap(q); await nap(25) }
    func here(_ s: Shell) -> String { s.path.last?.place(in: s.tab) ?? "" }

    // 看過的訂單：按小工具回「我的」第一頁。打了後五碼的：留著；回報出去了（不算打到一半了）又清得掉
    do {
        let s = app(); await into(s, "orders"); await into(s, "order", ["id": "A1"]); await link(s, "?at=me"); var out = [s.seen]
        await into(s, "orders"); await into(s, "order", ["id": "A1"]); let p = here(s)
        s.draft(p, true); s.tab = "browse"; await link(s, "?at=me"); out.append(s.seen)
        s.draft(p, false); await link(s, "?at=me"); out.append(s.seen)
        got.append(["後五碼"] + out)
    }
    // 在 A1 打了後五碼，按 B2 那張單的連結：去得了；再按「我的」：A1 打的還在。同一張單的連結不再疊
    do {
        let s = app(); await into(s, "order", ["id": "A1"]); s.draft(here(s), true)
        await link(s, "?at=order&id=B2"); var out = [s.seen]; await link(s, "?at=order&id=B2"); out.append(s.seen); await link(s, "?at=me"); out.append(s.seen)
        got.append(["別張單"] + out)
    }
    // 許願：只是在看「我的許願」→ 清掉；打到一半 → 留著，而且連結不會在上面再疊一張空的
    do {
        let s = app(); await into(s, "wish", ["tab": "mine"]); await link(s, "?at=me"); var out = [s.seen]
        await into(s, "wish"); await link(s, "?go=wish"); out.append(s.seen); await into(s, "wish", ["tab": "mine"]); s.draft(here(s), true); await link(s, "?go=wish"); out.append(s.seen)
        await link(s, "?at=me"); out.append(s.seen)
        got.append(["許願"] + out)
    }
    // 付運費那張面板打了字、還開著：連著點兩個連結（先去別的分頁、再回來），下面那一頁都還在；面板關了就清得掉
    do {
        let s = app(); await into(s, "orders"); await into(s, "order", ["id": "A1"]); let p = here(s) + Arrive.sheet
        s.sheets = 1; s.held = 1; s.draft(p, true)
        await link(s, "?at=closing"); var out = [s.seen]; await link(s, "?at=me"); out.append(s.seen)
        s.sheets = 0; s.held = 0; s.draft(p, false); await link(s, "?at=me"); out.append(s.seen)
        got.append(["開著的面板"] + out)
    }
    // 整頁都在填的（結帳）：不用自己說，一樣留著。他自己按下面的分頁：照舊回第一頁
    do {
        let s = app("cart"); await into(s, "checkout"); s.toTab("home"); await link(s, "?at=me"); var out = [s.seen]
        s.tab = "cart"; out.append(s.seen); s.toTab("cart"); out.append(s.seen)
        got.append(["結帳"] + out)
    }
    // 連著點兩個連結：去後面那一個。前面那個大腦想比較久、或還在等面板收起來，都不能後到
    do {
        let s = app("home"); async let a: Void = s.tap("?at=order&slow&id=A1"); await nap(5); async let b: Void = s.tap("?at=closing"); _ = await (a, b); await nap(60); var out = [s.seen]
        let z = app("home"); z.sheets = 1; async let c: Void = z.tap("?at=order&id=A1"); await nap(100); z.sheets = 0; async let d: Void = z.tap("?at=closing"); _ = await (c, d); await nap(60); out.append(z.seen)
        got.append(["連點兩個"] + out)
    }
    // 「我的商城」那個分頁先不放（大腦說 -1）：叫他去那裡就回首頁，帶的東西不留著；放出來之後照常去得了
    do {
        let s = app(); s.badges = ["mall": Shell.hidden, "cart": 2]; await into(s, "mall", ["tab": "x"]); var out = [s.seen, s.parcel["home"] == nil && s.parcel["mall"] == nil ? "沒留東西" : "留著東西"]
        s.badges = ["mall": 0]; await into(s, "mall"); out.append(s.seen)
        got.append(["藏起來的分頁"] + out)
        let v = app(); v.badges = ["mall": Shell.hidden]; v.brain.tabs = ["mall": 0]; await into(v, "mall", ["tab": "x"])          // 剛剛才能開商城，手機上還不知道
        got.append(["剛長出來的分頁", v.seen, v.parcel["mall"] == nil ? "沒帶東西" : "帶著東西"])
    }
    // 商品頁按「去看看」：分頁列馬上又說人還在逛逛（說兩次也一樣）→ 還是到得了購物車，商品頁留著。
    // 過一會兒他自己按「逛逛」→ 回得去，跟平常一樣；剛換過去就按別的分頁 → 去他按的那一個；再按一次同一個 → 回第一頁、滑回最上面
    do {
        let s = app("browse"); await into(s, "product", ["id": "p1"]); s.toTab("cart"); s.tabbed("browse"); await nap(120); var out = [s.seen]
        s.tab = "browse"; s.toTab("cart"); s.tabbed("browse"); await nap(90); s.tabbed("browse"); await nap(120); out.append(s.seen)
        await nap(900); s.tabbed("browse"); await nap(120); out.append(s.seen); s.tabbed("browse"); out.append(s.seen); s.tabbed("browse"); out.append("滑回上面 \(s.rise["browse"] ?? 0) 次")
        s.toTab("cart"); s.tabbed("me"); await nap(120); out.append(s.seen); s.tabbed("browse"); await nap(120); out.append(s.seen)
        got.append(["去看看"] + out)
    }
    return got
}
let out = await all()
print(String(data: try JSONEncoder().encode(out), encoding: .utf8)!)
