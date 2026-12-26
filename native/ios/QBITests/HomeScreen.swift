import XCTest

// 小工具真的放到桌面上，再真的按一下。這件事只有在 iPhone 自己的桌面上看得出來：
// 找得到嗎、畫得出來嗎、內容有沒有傳過去、按了是不是一打開就在聽。
// 最後看「嘿 Siri」的句子有沒有登記到手機裡：搜尋找得到嗎、按了會不會動、真的叫 Siri 會怎樣。
// 雲端 Mac 的 tools/shots.sh 會叫它（提交說明的「拍照：」裡寫了「桌面」才做），照片存到 SHOTS 那個資料夾。

@MainActor final class HomeScreen: XCTestCase {
    private var board: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }
    /// 照片的號碼：兩個 app 接著編
    private static var count = 0
    private var mark = "q-home"

    /// QBI bot：用講的交代、等你處理、做到哪了
    func testA_Bot() {
        continueAfterFailure = true
        let app = XCUIApplication()
        ready(app, ["-fresh"])
        // 第一次：大的那一排（用講的交代・中）。第二次：小的（等你處理）。第三次：做到哪了
        for (page, name) in [(1, "tell"), (2, "wait"), (4, "run")] { if !add("QBI", "QBI bot", page, name) { break } }
        done()
        // 後放的會排在上面：最早放的「用講的交代」是最下面那一塊寬的
        press("QBI bot", { $0.last { $0.frame.width > 250 } }, 0.4, 0.22, "talk") { self.allow(15); self.allow(10); sleep(3) }
        home()
        // 語音頁還開著：按別的小工具，它要自己讓開
        press("QBI bot", { $0.first { $0.frame.width < 250 } }, 0.5, 0.5, "inbox")
        home()
        press("QBI bot", { $0.first { $0.frame.width > 250 } }, 0.5, 0.5, "tree")
        home()
        // 右邊四格：看新品（沒在做的，按了馬上去）、海巡（正在做的，打開來看）
        press("QBI bot", { $0.last { $0.frame.width > 250 } }, 0.85, 0.615, "news")
        home()
        press("QBI bot", { $0.last { $0.frame.width > 250 } }, 0.85, 0.27, "patrol")
    }

    /// 商城：我的訂單、快結單
    func testB_Mall() {
        continueAfterFailure = true
        mark = "home"
        let app = XCUIApplication(bundleIdentifier: "tw.zoare.mall")
        ready(app, ["-fresh", "-signed"])
        for (page, name) in [(1, "mine"), (4, "soon")] { if !add("ZOAR", "ZOAR", page, name) { break } }
        done()
        press("ZOAR", { $0.last { $0.frame.width > 250 } }, 0.25, 0.45, "order")
        home()
        press("ZOAR", { $0.first { $0.frame.width > 250 } }, 0.25, 0.45, "closing")
    }

    /// 嘿 Siri：裝好就能說的那幾句。搜尋和「捷徑」裡看得到，就是登記好了；按下去跟用講的是同一件事
    func testC_Siri() {
        continueAfterFailure = true
        mark = "q-siri"
        let words = ["交代事情", "做到哪了", "有什麼等我", "現在就去做"]
        home()
        // 桌面往下拉就是搜尋
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).press(forDuration: 0.05, thenDragTo: board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.75)))
        let look = XCUIApplication(bundleIdentifier: "com.apple.Spotlight")
        sleep(3)
        if let field = [look.textFields.firstMatch, look.searchFields.firstMatch].first(where: { $0.exists }) {
            field.tap(); sleep(1); field.typeText("QBI"); sleep(5)
            snap("search")
            say("搜尋裡看得到的句子：\(words.filter { seen(look, $0) != nil })")
            if let hit = seen(look, "做到哪了") { hit.tap(); sleep(7); snap("search-now"); say("按了「做到哪了」：\(talk())") }
        } else { say("找不到搜尋的那一格"); snap("lost") }
        home()
        let cuts = XCUIApplication(bundleIdentifier: "com.apple.shortcuts")
        cuts.launch(); sleep(5)
        for n in ["繼續", "Continue"] where cuts.buttons[n].exists { cuts.buttons[n].tap(); sleep(3); break }
        snap("cuts")
        if let ours = seen(cuts, "QBI") { ours.tap(); sleep(4); snap("cuts-ours") } else { for _ in 0..<2 { cuts.swipeUp(); sleep(1) }; snap("cuts-2") }
        say("「捷徑」裡看得到的句子：\(words.filter { seen(cuts, $0) != nil })")
        home()
        // 真的叫 Siri：把字直接給它，當作聽到了。模擬器的 Siri 不一定開得起來、連得上，叫不動只留照片，不算沒過
        let loose = XCTExpectedFailure.Options(); loose.isStrict = false
        for (n, s) in ["QBI bot 做到哪了", "用 QBI bot 交代事情"].enumerated() {
            XCTExpectFailure("模擬器的 Siri 不一定叫得動", options: loose) { XCUIDevice.shared.siriService.activate(voiceRecognitionText: s) }
            sleep(8); allow(); snap("ask-\(n + 1)"); say("跟 Siri 說「\(s)」：\(talk())")
            home()
        }
    }
    /// 畫面上寫著那幾個字、按得到的東西
    private func seen(_ app: XCUIApplication, _ text: String) -> XCUIElement? {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", argumentArray: [text])).allElementsBoundByIndex.last { $0.exists && $0.isHittable && $0.frame.height < 200 }
    }
    /// Siri 和捷徑回的話在桌面那一層：有字的都記下來
    private func talk() -> [String] {
        var out: [String] = []
        for id in ["com.apple.springboard", "com.apple.siri", "com.apple.SiriViewService", "com.apple.shortcuts"] {
            let one = XCUIApplication(bundleIdentifier: id)
            guard one.state == .runningForeground else { continue }
            for t in one.staticTexts.allElementsBoundByIndex.prefix(30) where t.exists && t.label.count > 1 { out.append(String(t.label.prefix(60))) }
        }
        return out
    }

    // MARK: 桌面

    /// 打開 app，等它把小工具要的那一份存好，再回桌面
    private func ready(_ app: XCUIApplication, _ args: [String]) {
        app.launchArguments = args
        app.launch()
        sleep(16)
        home(); home()
        snap("home")
    }
    private func home() { allow(); XCUIDevice.shared.press(.home); sleep(2) }
    private func done() { tap(["完成", "Done"], "完成"); sleep(3); snap("placed") }
    /// 桌面上我們的小工具，從上到下（圖示很小，小工具很高）
    private func widgets(_ name: String) -> [XCUIElement] {
        let all = board.icons.matching(NSPredicate(format: "label BEGINSWITH %@", argumentArray: [name])).allElementsBoundByIndex.filter { $0.frame.height > 120 && $0.frame.minX >= 0 && $0.frame.maxX <= board.frame.maxX + 1 }.sorted { $0.frame.minY < $1.frame.minY }
        say("桌面上看得到 \(all.count) 個：\(all.map { "\($0.label)｜\(Int($0.frame.width))×\(Int($0.frame.height))｜上面 \(Int($0.frame.minY))" })")
        return all
    }
    /// 按其中一塊的某一點（0～1），等它打開、拍下來
    private func press(_ name: String, _ which: ([XCUIElement]) -> XCUIElement?, _ x: CGFloat, _ y: CGFloat, _ as_: String, _ then: () -> Void = {}) {
        guard let w = which(widgets(name)) else { say("桌面上找不到要按的那一塊：\(as_)"); snap("lost"); return }
        w.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap()
        sleep(3); then()
        // 沒有跳出來就還停在桌面上。慢的機器要多等一下才算
        let ids = ["tw.zoare.qbibot", "tw.zoare.mall"]
        let apps = ids.map { XCUIApplication(bundleIdentifier: $0) }
        var front: String?
        for _ in 0..<20 where front == nil {
            front = zip(ids, apps).first { $0.1.state == .runningForeground }?.0
            if front == nil { usleep(500_000) }
        }
        // 「誰在前面」有時候問不出來（照片上明明已經是 app 了）。再看桌面上剛剛按的那一塊：
        // 被 app 蓋住就不在畫面上、按不到了；沒有東西擋著、還按得到，才是真的沒有跳出來
        let covered = front == nil && !board.alerts.firstMatch.exists && !(w.exists && w.isHittable)
        sleep(1); snap(as_)
        if let front { say("按了「\(as_)」，在前面的是：\(front)") }
        else if covered { say("按了「\(as_)」，桌面已經被 app 蓋住了（問不出是哪一個，各自的狀態：\(zip(ids, apps).map { "\($0.0) \($0.1.state.rawValue)" })）") }
        else { say("按了「\(as_)」，沒有跳出來") }
    }
    /// 從小工具的清單裡找到我們的 app，往左滑 page 次，加到桌面
    private func add(_ typed: String, _ label: String, _ page: Int, _ name: String) -> Bool {
        if !find(["編輯", "Edit"]).exists {
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 1.8)
            sleep(2)
            // 桌面放滿了，按到的是一塊小工具：它會跳出選單，從裡面進去編輯
            let menu = find(["編輯主畫面", "Edit Home Screen"])
            if menu.exists { menu.tap(); sleep(2) }
            if Self.count < 3 { snap("\(name)-1-edit") }
        }
        guard tap(["編輯", "Edit"], "編輯") else { return false }
        sleep(1)
        if Self.count < 4 { snap("\(name)-2-menu") }
        guard tap(["加入小工具", "Add Widget"], "加入小工具") else { return false }
        sleep(4)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 8) else { return lost("找不到搜尋的那一格") }
        search.tap()
        sleep(1)
        search.typeText(typed)
        sleep(3)
        if Self.count < 6 || mark == "home" { snap("\(name)-3-search") }
        let ours = board.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT (label CONTAINS '搜尋')", argumentArray: [label]))
        guard let hit = ours.allElementsBoundByIndex.last(where: { $0.exists && $0.isHittable && $0.frame.minY > search.frame.maxY }) else { return lost("清單裡找不到 \(label)") }
        hit.tap()
        sleep(3)
        for _ in 0..<page { board.swipeLeft(); sleep(1) }
        snap("\(name)-4-pick")
        guard tap([" 加入小工具", "加入小工具", " Add Widget", "Add Widget"], "加入") else { return false }
        sleep(3)
        return true
    }
    private func find(_ names: [String]) -> XCUIElement { board.descendants(matching: .button).matching(NSPredicate(format: "label IN %@", argumentArray: [names])).firstMatch }
    @discardableResult private func tap(_ names: [String], _ what: String) -> Bool {
        let b = find(names)
        guard b.waitForExistence(timeout: 6) else { return lost("找不到「\(what)」") }
        if b.isHittable { b.tap() } else { b.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        return true
    }
    /// 「要不要讓 QBI bot 用麥克風」這種系統的詢問：app 打開之後過幾秒才會跳出來，最多等 most 秒。沒有按掉，後面什麼都按不到
    private func allow(_ most: Double = 0) {
        let a = board.alerts.firstMatch
        guard most > 0 ? a.waitForExistence(timeout: most) : a.exists else { return }
        snap("ask")
        for n in ["允許", "好", "Allow", "OK"] where a.buttons[n].exists { a.buttons[n].tap(); sleep(2); return }
        say("沒看過的詢問：\(a.label)｜\(a.buttons.allElementsBoundByIndex.map(\.label))")
    }

    // MARK: 記下來

    private func say(_ s: String) { print("桌面：\(s)") }
    /// 找不到的時候把畫面上有什麼全部寫下來，下次才知道要找什麼
    private func lost(_ why: String) -> Bool {
        say(why)
        snap("lost")
        for l in board.debugDescription.split(separator: "\n").filter({ $0.contains("label:") }).prefix(120) { say(String(l.trimmingCharacters(in: .whitespaces).prefix(200))) }
        return false
    }
    private func snap(_ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["SHOTS"] else { return }
        Self.count += 1
        let url = URL(fileURLWithPath: dir).appendingPathComponent(String(format: "%@-%02d-%@.png", mark, Self.count, name))
        do { try XCUIScreen.main.screenshot().pngRepresentation.write(to: url) } catch { say("照片存不起來：\(error)") }
    }
}
