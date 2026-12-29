import Foundation
import os

/// 打開 app 花了多久（從 app 開始跑起算，毫秒），寫在系統紀錄裡。自動拍照的時候會一起印出來，哪一步慢一看就知道。
/// 只有測試用的版本會量：systemUptime 是 Apple 規定要申報用途的功能，上架的版本不用它，就不必申報
enum Watch {
    #if DEBUG
    private static let log = Logger(subsystem: "tw.zoare", category: "start")
    private static let from = ProcessInfo.processInfo.systemUptime
    static var now: Double { ProcessInfo.processInfo.systemUptime }
    static func mark(_ what: String) {
        let ms = Int((now - from) * 1000), mb = heavy()
        log.notice("\(what, privacy: .public) \(mb, privacy: .public)MB \(ms, privacy: .public)")
    }
    /// 一件事從開始排隊（asked）、輪到它（began）到做完。超過 over 秒才記
    static func slow(_ what: @autoclosure () -> String, asked: Double, began: Double, over: Double = 0.3) {
        let end = now
        guard end - asked > over else { return }
        let what = what()
        let wait = Int((began - asked) * 1000), run = Int((end - began) * 1000), at = Int((end - from) * 1000), mb = heavy()
        log.notice("慢：\(what, privacy: .public)，排隊 \(wait, privacy: .public)、做 \(run, privacy: .public) 毫秒，\(mb, privacy: .public)MB，在第 \(at, privacy: .public)")
    }
    /// 問了大腦哪一頁：最後數一數，哪一頁被問太多次
    static func seen(_ name: String) { log.notice("問了：\(name, privacy: .public)") }
    /// 畫面那條線有沒有卡住：另一條線每 0.1 秒敲它一下，0.4 秒還沒回，就記下卡了多久
    static func pulse() { DispatchQueue.global(qos: .userInteractive).asyncAfter(deadline: .now() + 0.1) { beat() } }
    private static func beat() {
        let t = now
        DispatchQueue.main.async { slow("畫面卡住", asked: t, began: now, over: 0.4); pulse() }
    }
    /// 現在用了多少記憶體（MB）。手機就是看這個數字，太多會把 app 收掉
    private static func heavy() -> Int {
        var info = task_vm_info_data_t()
        var size = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let got = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(size)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &size) } }
        return got == KERN_SUCCESS ? Int(info.phys_footprint >> 20) : 0
    }
    #else
    static var now: Double { 0 }
    static func mark(_ what: String) {}
    static func slow(_ what: @autoclosure () -> String, asked: Double, began: Double, over: Double = 0.3) {}
    static func seen(_ name: String) {}
    static func pulse() {}
    #endif
}
