#if DEBUG && canImport(Darwin)
import UIKit

/// 自動拍照用（正式版沒有這一段）：開好了喊一聲 `tw.zoare.ready`；外面喊 `notifyutil -p tw.zoare.shoot`，現在這一頁就往下捲一個畫面
@MainActor enum Shoot {
    static func listen() {
        Watch.mark("可以拍了")
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("tw.zoare.ready" as CFString), nil, nil, true)
        CFNotificationCenterAddObserver(CFNotificationCenterGetDarwinNotifyCenter(), nil, { _, _, _, _, _ in
            Task { @MainActor in Shoot.down() }
        }, "tw.zoare.shoot" as CFString, nil, .deliverImmediately)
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
