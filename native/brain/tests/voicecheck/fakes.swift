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

/// 假的麥克風：測試叫它聽到什麼（hear），收工（finish）之後要不要、多久交出最後幾個字也是測試決定
final class Ear: @unchecked Sendable {
    enum Why: String { case denied, network, silent, unavailable }
    enum News { case words(String), level(Double), over(Why?) }
    enum Off: Error { case unavailable }
    nonisolated(unsafe) static var last: Ear?
    nonisolated(unsafe) static var unasked = false
    static func allowed() async -> Bool { if unasked { try? await Task.sleep(for: .milliseconds(40)); unasked = false }; return true }
    var hints: [String] = [], done: (@MainActor () -> Void)?
    private var tell: (@MainActor (News) -> Void)?
    func open(_ t: @escaping @MainActor (News) -> Void) throws { tell = t; Ear.last = self }
    @MainActor func hear(_ news: News...) { for n in news { tell?(n) } }
    func finish() { if let done { Task { @MainActor in done() } } }
    func close() { tell = nil }
}
@MainActor final class Mouth { func say(_ text: String, start: @escaping () -> Void, end: @escaping (Bool) -> Void) { start(); end(true) }; func hush() {} }

/// 假的大腦：接字（ear）照真的那樣接，看懂（hear）只記下它收到哪一句
final class Brain: @unchecked Sendable {
    @MainActor var got: [String] = []
    func view<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async throws -> T {
        try? await Task.sleep(for: .milliseconds(25))
        let parts: [String] = if case .list(let x) = args["parts"] ?? .null { x.compactMap(\.string) } else { [] }, text = ([args["before"]?.string ?? ""] + parts).joined()
        // 查庫存＝直接做了；做到哪＝回他一句；其他的要他點頭
        let kind = ["查庫存": ("done", "see"), "做到哪": ("ask", "again")][args["said"]?.string ?? ""] ?? ("plan", "go")
        let screen = #"{"phase":"\#(kind.0)","now":"","said":true,"redo":true,"kick":"","title":"","note":"","tip":"","lines":[],"hint":"","asides":[],"acts":[{"text":"","kind":"","icon":"","run":"\#(kind.1)","say":""}]}"#
        if name == "hear" { let s = args["said"]?.string ?? ""; await MainActor.run { got.append(s) } }
        let json = name == "ear" ? Args(dictionaryLiteral: ("text", .str(text)), ("more", false), ("cut", false), ("full", false)).text : name == "hear" ? #"{"alone":false,"say":"","warn":[],"screen":\#(screen)}"# : screen
        return try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }
}
@MainActor final class Shell {
    let brain = Brain()
    func say(_ text: String, icon: String) {}
    func go(_ route: String, _ params: Args) {}
    @discardableResult func act(_ name: String, _ args: Args = [:]) async -> Data? { nil }
    func act<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async -> T? { nil }
}
