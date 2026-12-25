import AppIntents
import Foundation
import UIKit

// 「嘿 Siri，用 QBI bot 交代事情」：Siri 問一句、你說一句，先收在手機裡。手機鎖著、放在口袋也能講，不用打開 app。
// 這裡只負責收，做事都在 app 裡：沒鎖的時候說的，打開就接著做；鎖著的時候說的不確定是不是你（誰都可以對著手機說），要你按「照這樣做」才開始。

/// 收著的一句話。locked＝說的時候手機是鎖著的
struct Kept: Codable, Equatable { var words: String, locked: Bool }

/// 收著、還沒給你看過的話。寫成一個檔案，app 沒開著也不會弄丟；寫不進去就會出錯，不假裝記好了
@MainActor enum Pocket {
    static let arrived = Notification.Name("QBIKept")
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

struct TellChief: AppIntent {
    static let title: LocalizedStringResource = "交代事情"
    static let description: IntentDescription? = "說一句話，先幫你記下來。打開 QBI bot 就接著做。"
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed          // 鎖著也能講：只記下來，不會動手

    /// iOS 26 以後：先在背景記好，手機沒鎖就順便打開給你看。更早的 iOS 只在背景記
    @available(iOS 26.0, *) static let supportedModes: IntentModes = [.background, .foreground(.dynamic)]

    @Parameter(title: "要交代的事", requestValueDialog: "要交代什麼事？") var words: String

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let said = words.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !said.isEmpty else { throw $words.needsValueError("沒聽到，再說一次好嗎？") }
        do { try Pocket.add(said, locked: !UIApplication.shared.isProtectedDataAvailable) }
        catch is Pocket.Full { return .result(dialog: "已經收了很多句，先打開 QBI bot 看過再說。") }
        catch { return .result(dialog: "這句沒有記到。先把手機解鎖，再說一次。") }
        if #available(iOS 26.0, *), systemContext.currentMode.canContinueInForeground, (try? await continueInForeground(alwaysConfirm: false)) != nil { return .result(dialog: "交給 QBI bot 了。") }
        return .result(dialog: "記下來了：\(said)。打開 QBI bot 就接著做。")
    }
}

/// 裝好就能說的話，不用自己做捷徑。Apple 規定每一句都要有 app 的名字，想交代的事要等 Siri 問了再說
struct SiriWords: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: TellChief(), phrases: ["用\(.applicationName)交代事情", "\(.applicationName)交代事情", "跟\(.applicationName)說一件事", "叫\(.applicationName)幫我做事"], shortTitle: "交代事情", systemImageName: "waveform")
    }
}
