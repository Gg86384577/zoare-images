// 測試用（不在 app 裡）：ios/QBI/Voice/Voice.swift 用到、但是只有 iPhone 才有的東西，換成假的。
// 麥克風由測試決定聽到什麼；大腦等一下才回答，跟真的一樣。
import Foundation
import Observation

struct Face: Decodable, Equatable {}
struct AiMark: Decodable, Equatable {}
struct Branch: Decodable, Equatable {}
struct Mark: Decodable, Equatable {}
enum Card { struct Facts: Decodable, Equatable {} }

struct Animation { static func linear(duration: Double) -> Animation { Animation() }; static func smooth(duration: Double) -> Animation { Animation() }; static let glide = Animation() }
@discardableResult func withAnimation<T>(_ a: Animation = .glide, _ run: () throws -> T) rethrows -> T { try run() }
@MainActor enum UIAccessibility { static var isReduceMotionEnabled = false }
@MainActor final class UIImpactFeedbackGenerator { enum Style { case soft }; init(style: Style) {}; func impactOccurred() {} }
@MainActor final class UINotificationFeedbackGenerator { enum Kind { case success }; func notificationOccurred(_ k: Kind) {} }
@MainActor enum Pocket { static func seen() {} }
@MainActor final class Desk { var panel: Int? = 1 }
/// 假的大腦回的一張畫面。runs＝下面有哪幾顆按鈕
func sheet(_ phase: String, _ runs: [String], hint: String = "") -> String {
    let acts = runs.map { #"{"text":"","kind":"","icon":"","run":"\#($0)","say":""}"# }.joined(separator: ",")
    return #"{"phase":"\#(phase)","now":"","said":true,"redo":true,"kick":"","title":"","note":"","tip":"","lines":[],"hint":"\#(hint)","asides":[],"acts":[\#(acts)]}"#
}
/// 「直接…」開頭的：聽懂了不用按就去做。被切掉的（cut）、不是他自己在這裡說的（from）一定要他按
func alone(_ args: Args) -> Bool {
    var clipped = false
    if case .bool(true)? = args["cut"] { clipped = true }
    return (args["said"]?.string ?? "").hasPrefix("直接") && !clipped && !["demo", "link", "locked"].contains(args["from"]?.string ?? "")
}

/// 一次最久聽多久、多久沒聲音就不等了。測試不用真的講滿 60 秒、等滿 8 秒（voice.test.mjs 把 Voice.swift 裡那兩個數字換成這裡的）
@MainActor enum Limit { static var ms = 60_000, first = 8000 }

/// 假的麥克風：測試叫它聽到什麼（hear），收工（finish）之後要不要、多久交出最後幾個字也是測試決定
final class Ear: @unchecked Sendable {
    enum Why: String { case denied, network, silent, gone, unavailable }
    enum News { case words(String), level(Double), over(Why?), moved }
    enum Off: Error { case unavailable }
    nonisolated(unsafe) static var last: Ear?
    nonisolated(unsafe) static var unasked = false
    /// 麥克風現在開不起來（聽寫關著、正在講電話）
    nonisolated(unsafe) static var broken = false
    static func allowed() async -> Bool { if unasked { try? await Task.sleep(for: .milliseconds(40)); unasked = false }; return true }
    var hints: [String] = [], done: (@MainActor () -> Void)?
    private var tell: (@MainActor (News) -> Void)?
    func open(_ t: @escaping @MainActor (News) -> Void) throws { if Ear.broken { throw Off.unavailable }; tell = t; Ear.last = self }
    @MainActor func hear(_ news: News...) { for n in news { tell?(n) } }
    func finish() { if let done { Task { @MainActor in done() } } }
    func close() { tell = nil }
}
@MainActor final class Mouth { func say(_ text: String, start: @escaping () -> Void, end: @escaping (Bool) -> Void) { start(); Task { try? await Task.sleep(for: .milliseconds(300)); end(true) } }; func hush() {} }

/// 假的大腦：接字（ear）照真的那樣接，看懂（hear）只記下它收到哪一句
final class Brain: @unchecked Sendable {
    @MainActor var got: [String] = []
    /// 按了「照這樣做」會不會真的做（前面那幾種狀況只看聽到哪一句，不做）
    @MainActor var works = false
    func view<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async throws -> T {
        try? await Task.sleep(for: .milliseconds(25))
        let parts: [String] = if case .list(let x) = args["parts"] ?? .null { x.compactMap(\.string) } else { [] }, text = ([args["before"]?.string ?? ""] + parts).joined()
        // 查庫存＝直接做了；做到哪＝回他一句；其他的要他點頭
        let kind = ["查庫存": ("done", "see"), "做到哪": ("ask", "again")][args["said"]?.string ?? ""] ?? ("plan", "go")
        let screen = sheet(kind.0, [kind.1])
        if name == "hear" { let s = args["said"]?.string ?? ""; await MainActor.run { got.append(s) } }
        // 接字：最後一個字是「到」的＝聽起來只說一半；300 個字＝滿了
        let heard = Args(dictionaryLiteral: ("text", .str(text)), ("more", false), ("cut", .bool(text.hasSuffix("到"))), ("full", .bool(text.count >= 300))).text
        let other = args["kind"]?.string == "half" ? sheet("half", ["think", "more"], hint: "接著說") : args["kind"]?.string == "type" ? sheet("type", ["again", "done"]) : sheet("deaf", ["type", "again"], hint: "再試一次")
        let json = name == "ear" ? heard : name == "hear" ? #"{"alone":\#(alone(args)),"say":"好","warn":[],"screen":\#(screen)}"# : name == "hearOther" ? other : screen
        return try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }
}
@MainActor final class Shell {
    let brain = Brain()
    /// 真的交代出去的每一句｜叫大腦做的每一件｜帶他去了哪幾頁
    var did: [String] = [], acts: [String] = [], went: [String] = []
    func say(_ text: String, icon: String) {}
    func go(_ route: String, _ params: Args) { went.append(route) }
    @discardableResult func act(_ name: String, _ args: Args = [:]) async -> Data? { acts.append(name); return nil }
    /// 真的去做（hearGo）：記下是哪一句，回「開始做了」那一張
    func act<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async -> T? {
        guard name == "hearGo", brain.works else { return nil }
        did.append(args["said"]?.string ?? "")
        return try? JSONDecoder().decode(T.self, from: Data(#"{"alone":\#(alone(args)),"screen":\#(sheet("done", ["undo", "see"])),"go":{"route":"bots","params":{}}}"#.utf8))
    }
}
