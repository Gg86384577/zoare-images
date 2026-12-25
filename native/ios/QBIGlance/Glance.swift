import AppIntents
import SwiftUI

// 小工具上看到的東西：app 存的那一份（大腦 native/brain/desk/glance.js 算好的），和點下去要做什麼。
// QBI bot 和它的小工具都會用到這個資料夾；真的在做事的是 QBI bot 自己，小工具只負責叫它。

struct Glance: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var key: String, title: String, sub: String, k: String, face: String; var id: String { key } }
    struct Wait: Decodable, Equatable { var n: Int, rows: [Row] }
    struct Tag: Decodable, Equatable { var k: String, t: String }
    struct Mate: Decodable, Equatable, Identifiable { var id: String, name: String, st: String, face: String }
    struct Work: Decodable, Equatable, Identifiable { var id: String, title: String, sub: String, step: String, tag: Tag, segs: [String], crew: [Mate], more: Int }
    struct Run: Decodable, Equatable { var n: Int, rows: [Work] }
    struct Shop: Decodable, Equatable { var n: Int, text: String }
    struct Daily: Decodable, Equatable, Identifiable { var id: String, name: String, icon: String, on: Bool, busy: Bool, note: String }
    var at: Double, time: String, demo: Bool, name: String, theme: Theme.Raw, say: String, chief: String, smile: String
    var wait: Wait, run: Run, done: Int, office: Shop, chores: [Daily]

    static func == (a: Glance, b: Glance) -> Bool { a.at == b.at && a.say == b.say && a.wait == b.wait && a.run == b.run && a.chores == b.chores && a.theme.id == b.theme.id && a.done == b.done && a.office == b.office }
}
extension Glance {
    /// 什麼時候的樣子。過了一天就連日期一起寫，不會把昨天的當成現在的
    func when(_ now: Date) -> String {
        if demo { return "示範" }
        let d = Date(timeIntervalSince1970: at / 1000), c = Calendar.current, x = c.dateComponents([.month, .day, .hour, .minute], from: d)
        let hm = String(format: "%02d:%02d", x.hour ?? 0, x.minute ?? 0)
        return c.isDate(d, inSameDayAs: now) ? hm : "\(x.month ?? 0)/\(x.day ?? 0) \(hm)"
    }
    /// 是不是今天的（「今天做完 3 件」「15:01 做過」隔天就不能再寫）
    func fresh(_ now: Date) -> Bool { demo || Calendar.current.isDate(Date(timeIntervalSince1970: at / 1000), inSameDayAs: now) }
    /// 現在誰在做：「訂單、對帳、到貨」
    var busy: [String] { var had: Set<String> = []; return run.rows.flatMap(\.crew).filter { $0.st == "run" }.map(\.name).filter { had.insert($0).inserted } }
}

// MARK: 點下去

/// 點小工具會打開哪裡
enum Spot: String, AppEnum {
    case talk, inbox, tree, chores
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "QBI bot 的哪裡"
    static let caseDisplayRepresentations: [Spot: DisplayRepresentation] = [.talk: "用講的交代", .inbox: "等你處理", .tree: "做到哪了", .chores: "每天自動做的"]
    /// 連結只會打開頁面，不會叫 QBI bot 做任何事：別的 app、網頁也叫得出這種連結
    var link: URL { URL(string: "qbibot://\(rawValue)")! }
    static func task(_ id: String) -> URL { URL(string: "qbibot://task?id=\(id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")") ?? Spot.tree.link }
}

/// 控制中心、鎖定畫面下面那兩顆、動作按鈕：按一下打開 QBI bot 的那個地方
struct OpenSpot: OpenIntent {
    static let title: LocalizedStringResource = "打開 QBI bot"
    static let isDiscoverable = false          // 「捷徑」裡已經有 Siri 那四句，不要再多一個
    @Parameter(title: "哪裡") var target: Spot
    init() {}
    init(_ s: Spot) { target = s }
    @MainActor func perform() async throws -> some IntentResult {
        #if !WIDGET
        Pocket.errand = .spot(target)
        #endif
        return .result()
    }
}

/// 每天自動做的那幾件（Siri 也用這一份）
enum Chore: String, AppEnum {
    case cs, patrol, order, news
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "每天做的事"
    static let caseDisplayRepresentations: [Chore: DisplayRepresentation] = [
        .cs: DisplayRepresentation(title: "回客人", subtitle: "看客人有沒有新的訊息，照平常的方式回", image: .init(systemName: "bubble.left.and.bubble.right"), synonyms: ["回客服", "回訊息", "回覆客人"]),
        .patrol: DisplayRepresentation(title: "海巡", subtitle: "到社團和社群找正在問批發、代購的人", image: .init(systemName: "dot.radiowaves.left.and.right"), synonyms: ["海巡找客人", "找客人", "巡一下"]),
        .order: DisplayRepresentation(title: "看訂單", subtitle: "看新的訂單，對一下匯款", image: .init(systemName: "list.clipboard"), synonyms: ["查訂單", "對匯款", "對帳"]),
        .news: DisplayRepresentation(title: "看新品", subtitle: "看廠商有沒有上新品", image: .init(systemName: "sparkles"), synonyms: ["看廠商新品", "找新品", "檢查新品"]),
    ]
    var icon: String { switch self { case .cs: "bubble.left.and.bubble.right.fill"; case .patrol: "dot.radiowaves.left.and.right"; case .order: "list.clipboard.fill"; case .news: "sparkles" } }
}

/// 小工具上「海巡」那一格：打開 QBI bot，馬上就去（可以復原）
struct GoNow: AppIntent {
    static let title: LocalizedStringResource = "打開 QBI bot，現在就去"
    static let isDiscoverable = false
    static let openAppWhenRun = true
    @Parameter(title: "哪一件") var what: Chore
    init() {}
    init(_ c: Chore) { what = c }
    @MainActor func perform() async throws -> some IntentResult {
        #if !WIDGET
        Pocket.errand = .chore(what)
        #endif
        return .result()
    }
}
