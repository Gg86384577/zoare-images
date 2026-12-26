import BackgroundTasks
import SwiftUI
import UIKit
import WidgetKit

// 小工具看的那一份是在這裡存的：離開 app 的時候、Siri 在背後做完事的時候、iPhone 讓我們在背後看一下的時候。
// 小工具自己不連網路，拿不到登入和鑰匙，也不會畫臉、抓照片：都是這裡先做好給它。

@MainActor enum Keeper {
    /// 背後看一下的代號（也寫在 Info.plist）
    static let look = "\(Bundle.main.bundleIdentifier ?? "app").refresh"
    /// 這一份用得到的圖：代號 → 怎麼做出來。QBI bot 是 bot 的臉，商城是商品照（各自在 app 開始的時候填好）
    static var art: (Data) -> [String: () async -> Data?] = { _ in [:] }
    /// 至少隔多久才在背後看一次（什麼時候真的看由 iPhone 決定：看電量、你平常多常打開）
    static var gap: TimeInterval = 30 * 60
    private static var busy = false, again = false

    /// 現在該存哪一份：進來了就是最新的；登出了就把上一個人的清掉。正在打開、連不上的時候不動它
    private static func scene(_ shell: Shell) -> Args? {
        switch shell.stage {
        case .inside: return [:]
        case .login(let o): return o.offline.isEmpty ? ["out": true] : nil
        case .opening: return nil
        }
    }
    /// 存一份最新的，再叫小工具重畫。正在存的時候又有變：存完再存一次
    static func keep(_ shell: Shell) async {
        guard scene(shell) != nil else { return }
        if busy { again = true; return }
        busy = true
        repeat { again = false; await write(shell) } while again
        busy = false
    }
    private static func write(_ shell: Shell) async {
        guard let how = scene(shell), let data = try? await shell.brain.view("glance", how) else { return }
        let all = art(data)
        for (k, make) in all where !Slate.has(k) { if let one = await make() { Slate.put(k, one) } }
        guard (try? Slate.save(data)) != nil else { return }
        Slate.tidy(Set(all.keys))
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// 離開畫面了：跟 iPhone 要一點時間存完，順便約下一次在背後看
    static func leave(_ shell: Shell) {
        guard scene(shell) != nil else { return }
        let app = UIApplication.shared
        var ticket = UIBackgroundTaskIdentifier.invalid
        let end = { @MainActor in if ticket != .invalid { app.endBackgroundTask(ticket); ticket = .invalid } }
        ticket = app.beginBackgroundTask(withName: "glance") { end() }
        Task { await keep(shell); end() }
        if shell.live { if shell.stage == .inside { plan() } else { rest() } }
    }
    private static func plan() {
        let r = BGAppRefreshTaskRequest(identifier: look)
        r.earliestBeginDate = .now.addingTimeInterval(gap)
        try? BGTaskScheduler.shared.submit(r)
    }
    /// 登出了：沒有東西好看，不用再約。下次登入、離開畫面的時候會重新約
    private static func rest() { BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: look) }
    /// iPhone 讓我們在背後看一下：跟伺服器對一次，存一份新的。先約好下一次再看：這次剛好沒有網路，也不會從此就不看了
    static func wake() async {
        guard let shell = Shell.current, shell.live else { return }
        plan()
        guard await shell.ready() else { if scene(shell) != nil { rest() }; return }
        _ = try? await shell.brain.act("glanceSync")
        await keep(shell)
    }
}
