import BackgroundTasks
import SwiftUI
import UIKit
import WidgetKit

// 小工具看的那一份是在這裡存的：離開 QBI bot 的時候、Siri 在背後做完事的時候、iPhone 讓我們在背後看一下的時候。
// 小工具自己不連網路、拿不到後台的鑰匙，也不會畫 bot 的臉：都是這裡先做好給它。

@MainActor enum Keeper {
    /// 背後看一下的代號（也寫在 Info.plist）
    static let look = "tw.zoare.qbibot.refresh"
    private static var busy = false, again = false

    /// 存一份最新的，再叫小工具重畫。正在存的時候又有變：存完再存一次
    static func keep(_ shell: Shell) async {
        guard shell.stage == .inside else { return }
        if busy { again = true; return }
        busy = true
        repeat { again = false; await write(shell) } while again
        busy = false
    }
    private static func write(_ shell: Shell) async {
        struct Who: Decodable { var faces: [String: Face] }
        guard let data = try? await shell.brain.view("glance"), let who = try? JSONDecoder().decode(Who.self, from: data) else { return }
        for (k, face) in who.faces where !Slate.has(k) { if let png = await still(face) { Slate.put(k, png) } }
        guard (try? Slate.save(data)) != nil else { return }
        Slate.tidy(Set(who.faces.keys))
        WidgetCenter.shared.reloadAllTimelines()
    }
    /// 一張不會動的臉。圖比臉大一圈（影子在臉的外面），小工具照同樣的比例放
    private static func still(_ f: Face) async -> Data? {
        let d: CGFloat = 56, room = d * 0.25
        let own = f.pic.isEmpty ? nil : await Pics.shared.load(f.pic, 320)
        let art = own != nil ? nil : await FaceArts.shared.load(FaceJob(look: f.look, mat: f.mat, fig: f.fig, step: 2, grey: f.st == "off", d: Int(d)), eyes: [f.ex - f.gap / 2, f.ex + f.gap / 2], ey: f.ey)
        let v = FaceBody(frame: CGRect(x: 0, y: 0, width: d, height: d))
        v.show(.init(face: f, art: art, own: own, d: d, flat: art == nil, still: true))
        let how = UIGraphicsImageRendererFormat()
        how.scale = 3; how.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: d + room * 2, height: d + room * 2), format: how).pngData { c in c.cgContext.translateBy(x: room, y: room); v.layer.render(in: c.cgContext) }
    }

    /// 離開畫面了：跟 iPhone 要一點時間存完，順便約下一次在背後看
    static func leave(_ shell: Shell) {
        guard shell.stage == .inside else { return }
        let app = UIApplication.shared
        var ticket = UIBackgroundTaskIdentifier.invalid
        let end = { @MainActor in if ticket != .invalid { app.endBackgroundTask(ticket); ticket = .invalid } }
        ticket = app.beginBackgroundTask(withName: "glance") { end() }
        Task { await keep(shell); end() }
        if shell.live { plan() }
    }
    /// 什麼時候看由 iPhone 決定（看電量、你平常多常打開）；這裡只說「半小時內不用」
    private static func plan() {
        let r = BGAppRefreshTaskRequest(identifier: look)
        r.earliestBeginDate = .now.addingTimeInterval(30 * 60)
        try? BGTaskScheduler.shared.submit(r)
    }
    /// iPhone 讓我們在背後看一下：跟伺服器對一次，存一份新的
    static func wake() async {
        guard let shell = Shell.current, await shell.ready(), shell.live else { return }
        plan()
        _ = try? await shell.brain.act("glanceSync")
        await keep(shell)
    }
}
