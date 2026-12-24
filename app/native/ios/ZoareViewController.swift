// 打開 app 的時候，把 Siri 收著的話一句一句交給網頁裡的調度台（網頁那邊是 js/main-desk.js 的 window.__zoare.say）

import Capacitor
import UIKit
import WebKit

final class ZoareViewController: CAPBridgeViewController {
    private var busy = false

    override func capacitorDidLoad() {
        for name in [SayInbox.arrived, UIApplication.didBecomeActiveNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(handOver), name: name, object: nil)
        }
    }

    /// 他看過這一句，才拿掉、換下一句。沒看過的留著，下次打開再給他看
    @objc private func handOver() {
        guard !busy, UIApplication.shared.applicationState == .active, let webView else { return }
        busy = true
        Task { @MainActor in
            defer { busy = false }
            while let said = SayInbox.waiting.first {
                guard await show(said, left: SayInbox.waiting.count - 1, in: webView), (try? SayInbox.removeFirst()) != nil else { return }
                try? await Task.sleep(for: .seconds(2))         // 先讓他看一眼 bot 出門，再拿下一句
            }
        }
    }

    /// 話用「參數」帶進去，不拼進程式碼裡：裡面有引號、有符號都只是字。
    /// 剛打開的時候網頁還在載入，會等它好；中途網頁重新載入，也會再給他看一次。
    /// 鎖著的時候說的（mine 是 false），網頁會先給他看，等他按了才開始。
    private func show(_ said: Said, left: Int, in webView: WKWebView) async -> Bool {
        let script = "return window.__zoare?.say ? await window.__zoare.say(words, left, mine) : null;"
        for _ in 0..<60 {
            if !webView.isLoading {
                let answer = try? await webView.callAsyncJavaScript(script, arguments: ["words": said.words, "left": left, "mine": !said.locked], contentWorld: .page)
                if let seen = answer as? Bool { return seen }
            }
            try? await Task.sleep(for: .milliseconds(250))
        }
        return false
    }
}
