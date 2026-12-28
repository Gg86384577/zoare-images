#if DEBUG && canImport(Darwin)
import UIKit

/// 自動拍照用（正式版沒有這一段）：開好了喊一聲 `tw.zoare.ready`；外面喊 `notifyutil -p tw.zoare.shoot`，現在這一頁就往下捲一個畫面
@MainActor enum Shoot {
    static func listen() {
        feel()
        Watch.mark("可以拍了")
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("tw.zoare.ready" as CFString), nil, nil, true)
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, _, _, _ in
            Task { @MainActor in Shoot.down() }
        }, "tw.zoare.shoot" as CFString, nil, .deliverImmediately)
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, _, _, _ in
            Task { @MainActor in Shoot.look() }
        }, "tw.zoare.look" as CFString, nil, .deliverImmediately)
    }
    private static var hands = 0, last = "還沒有"
    /// app 收到的手指，一下記一筆（按下、放開、被收走）。按了沒反應的時候，才分得出是 app 沒理它，還是手指根本沒有送進來
    private static func feel() {
        let name = #selector(UIApplication.sendEvent(_:))
        guard let m = class_getInstanceMethod(UIApplication.self, name) else { return }
        typealias Send = @convention(c) (UIApplication, Selector, UIEvent) -> Void
        let send = unsafeBitCast(method_getImplementation(m), to: Send.self)
        let mine: @convention(block) (UIApplication, UIEvent) -> Void = { app, e in
            MainActor.assumeIsolated { felt(e) }
            send(app, name, e)
        }
        method_setImplementation(m, imp_implementationWithBlock(mine))
    }
    private static func felt(_ e: UIEvent) {
        for t in e.allTouches ?? [] {
            let what: String
            switch t.phase { case .began: what = "按下"; hands += 1; case .ended: what = "放開"; case .cancelled: what = "被收走"; default: continue }
            let at = t.location(in: nil)
            last = "\(what) (\(Int(at.x)), \(Int(at.y)))"
            Watch.mark("手指：\(last)")
        }
    }
    /// 外面喊 `tw.zoare.look`：畫面按了沒反應的時候，說出卡在哪。哪個視窗在最上面、手指按在中間會按到誰、哪一層還在換頁、哪個手勢還沒放開
    static func look() {
        if let s = Shell.current { note("在「\(s.tab)」，疊著 \(s.path.map(\.name).joined(separator: "、"))，提示字「\(s.toast?.text ?? "")」，收到 \(hands) 次手指，最後一次是\(last)") }
        for w in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap(\.windows) where !w.isHidden {
            note("視窗 \(name(w))，第 \(Int(w.windowLevel.rawValue)) 層，\(w.isUserInteractionEnabled ? "按得到" : "按不到")")
            var v = w.hitTest(CGPoint(x: w.bounds.midX, y: w.bounds.midY), with: nil), way: [String] = []
            while let x = v { way.append(name(x) + (x.isUserInteractionEnabled ? "" : "（關著）")); v = x.superview }
            note("中間按到 " + way.prefix(12).joined(separator: " ← "))
            tree(w.rootViewController, 0)
            held(w)
        }
    }
    private static func note(_ s: String) { Watch.mark("卡在：\(s)") }
    private static func name(_ x: AnyObject) -> String { String(String(describing: type(of: x)).prefix(44)) }
    private static func tree(_ c: UIViewController?, _ deep: Int) {
        guard let c, deep < 9 else { return }
        var s = String(repeating: "・", count: deep) + name(c)
        if c.transitionCoordinator != nil { s += "，還在換頁" }
        if c.viewIfLoaded?.window == nil { s += "，沒有在畫面上" }
        if let t = c as? UITabBarController { s += "，選第 \(t.selectedIndex) 個（有 \(t.viewControllers?.count ?? 0) 個），分頁列\(t.tabBar.isHidden ? "收著" : "在")" }
        if let n = c as? UINavigationController { s += "，疊 \(n.viewControllers.count) 頁" }
        note(s)
        c.children.forEach { tree($0, deep + 1) }
        if let p = c.presentedViewController, p.presentingViewController === c { note("跳出來的："); tree(p, deep + 1) }
    }
    private static func held(_ v: UIView) {
        for g in v.gestureRecognizers ?? [] where g.state == .began || g.state == .changed { note("手勢 \(name(g)) 還沒放開，在 \(name(v))") }
        v.subviews.forEach { held($0) }
    }
    /// `-turns 40`：自己在商品頁和購物車之間來回這麼多次，走的就是按「去看看」那一條路。有一趟按了，提示收了，人還在商品頁（Shell.tabbed）：
    /// 十次才遇到一次，所以讓它自己多走幾次。有幾次故意在換過去的那一下讓畫面卡住，跟很忙的手機一樣。做完喊一聲 `tw.zoare.turned`
    static func turns(_ n: Int) async {
        guard let s = Shell.current else { return }
        func nap(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }
        var ok = 0
        for i in 1...n {
            let women = i % 2 == 0
            s.toTab("browse"); await nap(900)
            s.go(women ? "wproduct" : "product", ["id": .str(women ? "w01" : "p031")]); await nap(1200)
            down(); await nap(500)
            s.say("來回第 \(i) 次", icon: "cart", action: "去看看") { s.toTab("cart", ["line": .str(women ? "women" : "jp")]) }
            await nap(500)
            if let t = s.toast { s.tapToast(t) }
            if i % 4 > 1 { await nap(16 * (i % 3)); usleep(i % 4 == 2 ? 120_000 : 350_000) }
            await nap(1900)
            if s.tab == "cart" { ok += 1 } else { Watch.mark("換頁：來回第 \(i) 次沒有到購物車，在 \(s.tab)") }
        }
        Watch.mark("換頁：自己來回 \(n) 次，到了 \(ok) 次")
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("tw.zoare.turned" as CFString), nil, nil, true)
    }
    static func down() {
        guard let s = page() else { return }
        let inset = s.adjustedContentInset, most = max(0, s.contentSize.height + inset.bottom - s.bounds.height)
        s.setContentOffset(CGPoint(x: 0, y: min(most, s.contentOffset.y + s.bounds.height - inset.top - inset.bottom - 24)), animated: false)
    }
    /// 最上面那一層、可以上下捲的那一塊
    private static func page() -> UIScrollView? {
        var rest: [UIView] = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }
        while let v = rest.popLast() {
            if let s = v as? UIScrollView, !s.isHidden, s.bounds.height > 300, s.contentSize.height > s.bounds.height + 1 { return s }
            rest += v.subviews
        }
        return nil
    }
}
#endif
