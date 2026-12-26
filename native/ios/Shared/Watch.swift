import Foundation
import os

/// 打開 app 花了多久（從 app 開始跑起算，毫秒），寫在系統紀錄裡。自動拍照的時候會一起印出來，哪一步慢一看就知道。
/// 只有測試用的版本會量：systemUptime 是 Apple 規定要申報用途的功能，上架的版本不用它，就不必申報
enum Watch {
    #if DEBUG
    private static let log = Logger(subsystem: "tw.zoare", category: "start")
    private static let from = ProcessInfo.processInfo.systemUptime
    static func mark(_ what: String) {
        let ms = Int((ProcessInfo.processInfo.systemUptime - from) * 1000)
        log.notice("\(what, privacy: .public) \(ms, privacy: .public)")
    }
    #else
    static func mark(_ what: String) {}
    #endif
}
