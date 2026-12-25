import Foundation
import os

/// 打開 app 花了多久（從 app 開始跑起算，毫秒），寫在系統紀錄裡。自動拍照的時候會一起印出來，哪一步慢一看就知道
enum Watch {
    private static let log = Logger(subsystem: "tw.zoare", category: "start")
    private static let from = ProcessInfo.processInfo.systemUptime
    static func mark(_ what: String) {
        let ms = Int((ProcessInfo.processInfo.systemUptime - from) * 1000)
        log.notice("\(what, privacy: .public) \(ms, privacy: .public)")
    }
}
