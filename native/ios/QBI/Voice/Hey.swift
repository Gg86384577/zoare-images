import AppIntents
import SwiftUI
import UIKit

// 「嘿 Siri」：不用打開 app 就能交代事情、問做到哪、同意、叫它現在去做。裝好就能說，不用自己做捷徑。
//
//   用 QBI bot 交代事情      Siri 問一句、你說一句，聽懂就直接去做（TellChief）
//   QBI bot 做到哪了         說給你聽（AskNow）
//   QBI bot 有什麼等我       一件一件說，用講的同意或先放著（AskWaits）
//   叫 QBI bot 去海巡        不等下一次，現在就去（DoChore）
//
// 這裡只管聽和唸；該回哪一句、該不該動手都在大腦（native/brain/desk/siri.js，跟畫面上用的是同一份規則）。
// 手機鎖著的時候：交代的事只先收著（誰都可以對著手機說），打開後看過再開始；其他三句會說到生意上的事，要先解鎖。
// 會花錢的、收不回來的，不能用講的同意。

// MARK: 收著的話

/// 收著的一句話。locked＝說的時候手機是鎖著的
struct Kept: Codable, Equatable { var words: String, locked: Bool }

/// 收著、還沒給你看過的話。寫成一個檔案，app 沒開著也不會弄丟；寫不進去就會出錯，不假裝記好了
@MainActor enum Pocket {
    static let arrived = Notification.Name("QBIKept"), listen = Notification.Name("QBIListen")
    private static let limit = 300, room = 20          // 一句最長幾個字（跟打字的一樣）、最多收幾句
    private static var file: URL { URL.applicationSupportDirectory.appendingPathComponent("kept.json") }
    struct Full: Error {}

    static var waiting: [Kept] { (try? load()) ?? [] }
    static func add(_ words: String, locked: Bool) throws {
        let list = try load()
        guard list.count < room else { throw Full() }
        try save(list + [Kept(words: String(words.prefix(limit)), locked: locked)])
        NotificationCenter.default.post(name: arrived, object: nil)
    }
    /// 打開以後要直接做的那一件：小工具、控制中心按進來的，或 Siri 說「要打開看過才能按」、他說好
    enum Errand: Equatable { case spot(Spot), task(String), page(String), chore(Chore) }
    static var errand: Errand? { didSet { if errand != nil { NotificationCenter.default.post(name: arrived, object: nil) } } }
    /// 小工具上點的連結（qbibot://talk）。別的 app、網頁也叫得出這種連結，所以只會打開頁面；要叫 bot 去做事的（go）一定要帶著我們自己的暗號
    static func link(_ url: URL) {
        guard url.scheme == "qbibot", let host = url.host() else { return }
        let said = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func part(_ k: String) -> String { said.first { $0.name == k }?.value ?? "" }
        switch host {
        case "task": errand = .task(part("id"))
        case "go":
            let ours = !part("k").isEmpty && part("k") == Slate.pass()
            if ours, let c = Chore(rawValue: part("what")) { errand = .chore(c) } else { errand = .spot(.chores) }
        default: if let s = Spot(rawValue: host) { errand = .spot(s) }
        }
    }
    /// 現在開著的「用講的」那一張
    static weak var voice: Voice?
    /// 第一句正攤在面板上
    static var reading = false
    /// 做了，或看過、把面板關掉了：才從裡面拿掉。還沒看過的不會弄丟
    static func seen() {
        guard reading else { return }
        reading = false
        if let list = try? load(), !list.isEmpty { try? save(Array(list.dropFirst())) }
    }

    private static func load() throws -> [Kept] {
        guard FileManager.default.fileExists(atPath: file.path) else { return [] }
        return (try? JSONDecoder().decode([Kept].self, from: Data(contentsOf: file))) ?? []
    }
    private static func save(_ list: [Kept]) throws {
        try FileManager.default.createDirectory(at: URL.applicationSupportDirectory, withIntermediateDirectories: true)
        try JSONEncoder().encode(list).write(to: file, options: .atomic)
    }
}

// MARK: 問大腦

/// 大腦要 Siri 回的話。how：done 說完就好｜sure 要他點頭｜again 沒聽懂，再問一次｜open 要打開 app 才能接著做
struct Answer: Decodable, Equatable {
    struct Card: Decodable, Equatable { struct Row: Decodable, Equatable { var k: String, t: String }; var kick: String, title: String, rows: [Row] }
    var how: String, say: String, yes: String, no: String, key: String, go: String, card: Card
    /// app 自己要說的一句（大腦打不開、他說先不要…）
    init(_ say: String, title: String = "") { how = "done"; self.say = say; yes = ""; no = ""; key = ""; go = ""; card = Card(kick: "QBI bot", title: title.isEmpty ? say : title, rows: []) }
}

@MainActor enum Hey {
    /// 問大腦一件事。app 沒開著就先在背後打開它；真的打不開回 nil
    static func brain(_ name: String, _ args: Args = [:]) async -> Answer? {
        guard let shell = Shell.current, await shell.ready() else { return nil }
        defer { Task { await Keeper.keep(shell) } }          // 用講的也會變：桌面上的小工具跟著換
        return try? await shell.brain.act(name, args, as: Answer.self)
    }
    static let lost = Answer("現在打不開 QBI bot，等一下再試一次。", title: "現在打不開")
    static let later = Answer("好，先放著。")
}

extension AppIntent {
    /// 說給他聽，等他點頭。說「先放著」、按取消、一直沒回答都算沒有
    @MainActor func nods(_ x: Answer) async -> Bool {
        let name = ConfirmationActionName.custom(acceptLabel: "\(x.yes)", acceptAlternatives: ["好", "可以", "對"], denyLabel: "\(x.no)", denyAlternatives: ["不要", "先不要"], destructive: false)
        do {
            if #available(iOS 18.0, *) { try await requestConfirmation(actionName: name, dialog: "\(x.say)") }
            else { try await requestConfirmation(result: .result(dialog: "\(x.say)"), confirmationActionName: name) }
            return true
        } catch { return false }
    }
    /// iOS 26 以後：問他要不要打開，好的話就到那一頁
    @MainActor func opens(_ x: Answer) async -> Bool {
        guard #available(iOS 26.0, *), systemContext.currentMode.canContinueInForeground else { return false }
        do { try await continueInForeground("\(x.say)要現在打開嗎？") } catch { return false }
        Pocket.errand = .page(x.go)
        return true
    }
}

// MARK: 四句話

struct TellChief: AppIntent {
    static let title: LocalizedStringResource = "交代事情"
    static let description: IntentDescription? = "說一句話，QBI bot 聽懂就派 bot 去做。說「以後都…」會直接記住。"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed          // 鎖著也能講：只記下來，不會動手

    /// iOS 26 以後：在背後做，要看畫面才能接著做的才打開。更早的 iOS 只在背後做
    @available(iOS 26.0, *) static let supportedModes: IntentModes = [.background, .foreground(.dynamic)]

    @Parameter(title: "要交代的事", requestValueDialog: "要交代什麼事？") var words: String

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let said = words.trimmingCharacters(in: .whitespacesAndNewlines), locked = !UIApplication.shared.isProtectedDataAvailable
        guard !said.isEmpty else { throw $words.needsValueError("沒聽到，再說一次好嗎？") }
        var end: Answer?
        if !locked, var x = await Hey.brain("siriTell", ["said": .str(said)]) {
            if x.how == "sure" {
                if await nods(x) { x = await Hey.brain("siriTell", ["said": .str(said), "sure": .bool(true)]) ?? Hey.lost } else { x = Answer("好，先不做。") }
            }
            switch x.how {
            case "again": throw $words.needsValueError("\(x.say)")
            case "open": end = await keep(said, locked: false, x)          // 聽不出給誰的、會花錢要看過再按的
            default: end = x
            }
        }
        if end == nil { end = await keep(said, locked: locked) }
        let x = end ?? Hey.lost
        return .result(dialog: "\(x.say)", view: SiriCard(x.card))
    }
    /// 先收在手機裡：鎖著的時候說的、大腦打不開、要看畫面才能接著做的（x＝大腦說為什麼）。打開就接著做
    @MainActor private func keep(_ said: String, locked: Bool, _ x: Answer? = nil) async -> Answer {
        do { try Pocket.add(said, locked: locked) }
        catch is Pocket.Full { return Answer("已經收了很多句，先打開 QBI bot 看過再說。", title: "收了很多句") }
        catch { return Answer("這句沒有記到。先把手機解鎖，再說一次。", title: "沒有記到") }
        if !locked, #available(iOS 26.0, *), systemContext.currentMode.canContinueInForeground, (try? await continueInForeground(alwaysConfirm: false)) != nil { return Answer(x == nil ? "交給 QBI bot 了。" : "打開了。", title: said) }
        return x ?? Answer("記下來了：\(said)。打開 QBI bot 就接著做。", title: said)
    }
}

struct AskNow: AppIntent {
    static let title: LocalizedStringResource = "問做到哪了"
    static let description: IntentDescription? = "幾件在做、幾件在等你、今天做完幾件，說給你聽。"
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let x = await Hey.brain("siriNow") ?? Hey.lost
        return .result(dialog: "\(x.say)", view: SiriCard(x.card))
    }
}

struct AskWaits: AppIntent {
    static let title: LocalizedStringResource = "看什麼在等我"
    static let description: IntentDescription? = "一件一件說給你聽，用講的就能同意，或先放著。會花錢的、收不回來的要打開 QBI bot 看過再按。"
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresLocalDeviceAuthentication
    @available(iOS 26.0, *) static let supportedModes: IntentModes = [.background, .foreground(.dynamic)]
    private static let most = 5          // 一次最多問幾件，再多就打開看比較快

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        var ask: Args = ["first": .bool(true)], skip: [JSON] = [], x = Hey.lost
        for n in 0...Self.most {
            if n == Self.most { ask["stop"] = .bool(true) }
            x = await Hey.brain("siriNext", ask) ?? Hey.lost
            guard x.how == "sure" else { break }
            let yes = await nods(x)
            if !yes { skip.append(.str(x.key)) }
            ask = ["skip": .list(skip), "yes": .str(yes ? x.key : "")]
        }
        if x.how == "open", await opens(x) { x = Answer("打開了。") }
        return .result(dialog: "\(x.say)", view: SiriCard(x.card))
    }
}

struct DoChore: AppIntent {
    static let title: LocalizedStringResource = "現在就去做"
    static let description: IntentDescription? = "海巡、回客人、看訂單、看新品：不等下一次，現在就去。"
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    static var parameterSummary: some ParameterSummary { Summary("現在就去\(\.$what)") }

    @Parameter(title: "哪一件", requestValueDialog: "要去做哪一件？") var what: Chore

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let x = await Hey.brain("siriChore", ["what": .str(what.rawValue)]) ?? Hey.lost
        return .result(dialog: "\(x.say)", view: SiriCard(x.card))
    }
}

/// 裝好就能說的話。Apple 規定每一句都要有 app 的名字（QBI bot、QBI、調度員都可以）；想交代的事要等 Siri 問了再說
struct SiriWords: AppShortcutsProvider {
    static let shortcutTileColor: ShortcutTileColor = .teal
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: TellChief(), phrases: ["用\(.applicationName)交代事情", "\(.applicationName)交代事情", "跟\(.applicationName)說一件事", "叫\(.applicationName)幫我做事", "跟\(.applicationName)交代事情"], shortTitle: "交代事情", systemImageName: "waveform")
        AppShortcut(intent: AskNow(), phrases: ["\(.applicationName)做到哪了", "\(.applicationName)現在做到哪了", "問\(.applicationName)做到哪了", "\(.applicationName)進度怎麼樣"], shortTitle: "做到哪了", systemImageName: "point.3.connected.trianglepath.dotted")
        AppShortcut(intent: AskWaits(), phrases: ["\(.applicationName)有什麼等我", "\(.applicationName)有什麼要我同意", "\(.applicationName)有什麼在等我", "問\(.applicationName)有什麼等我"], shortTitle: "有什麼等我", systemImageName: "checkmark.seal")
        AppShortcut(intent: DoChore(), phrases: ["叫\(.applicationName)去\(\.$what)", "\(.applicationName)去\(\.$what)", "請\(.applicationName)去\(\.$what)", "\(.applicationName)現在去\(\.$what)"], shortTitle: "現在就去做", systemImageName: "bolt")
    }
}

// MARK: 小卡片

/// Siri 回話時旁邊的小卡片；「嘿 Siri」那一頁也用同一張。這張是交給系統去畫的：不會動，也拿不到畫面上的東西，顏色要先拿好
struct SiriCard: View {
    let card: Answer.Card
    private let theme: Theme
    @MainActor init(_ card: Answer.Card) { self.card = card; theme = Shell.current?.theme ?? .jade }
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Circle().fill(theme.cover.soft).frame(width: 44, height: 44)
                .overlay { HStack(spacing: 2.4) { ForEach(0..<5, id: \.self) { i in Capsule().fill(Color.ink).frame(width: 2.6, height: 17 * Orb.rest[i]) } } }
            VStack(alignment: .leading, spacing: 7) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(card.kick).font(.footnote.weight(.semibold)).foregroundStyle(Color.ink2)
                    Text(card.title).font(.ming(19, .title3)).foregroundStyle(Color.ink).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                ForEach(card.rows, id: \.t) { r in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Circle().fill(r.k.isEmpty ? Color.hair2 : theme.dot(r.k)).frame(width: 8, height: 8)
                        Text(r.t).font(.footnote).foregroundStyle(Color.ink3).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .multilineTextAlignment(.leading).padding(16).frame(maxWidth: .infinity, alignment: .leading).background(Color.paper).accessibilityElement(children: .combine)
    }
}
