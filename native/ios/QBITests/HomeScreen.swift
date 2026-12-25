import XCTest

// 小工具真的放到桌面上，再真的按一下。這件事只有在 iPhone 自己的桌面上看得出來：
// 找得到嗎、畫得出來嗎、內容有沒有傳過去、按了是不是一打開就在聽。
// 雲端 Mac 的 tools/shots.sh 會叫它（提交說明的「拍照：」裡寫了「桌面」才做），照片存到 SHOTS 那個資料夾。

@MainActor final class HomeScreen: XCTestCase {
    private var board: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }
    private var count = 0

    func testPutOnHomeScreenAndTap() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["-fresh"]
        app.launch()
        sleep(16)                                  // 等它開好、把小工具要的那一份存好
        XCUIDevice.shared.press(.home)
        sleep(3)
        XCUIDevice.shared.press(.home)
        sleep(2)
        snap("home")

        // 第一次：大的那一排（用講的交代・中）。第二次：小的（等你處理）。第三次：做到哪了
        for (page, name) in [(1, "tell"), (2, "wait"), (4, "run")] { if !add(page, name) { break } }
        tap(["完成", "Done"], "完成")
        sleep(3)
        snap("placed")

        // 按麥克風那一塊：QBI bot 打開就在聽
        if let w = widgets().first {
            w.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5)).tap()
            sleep(3); allow(); sleep(1); allow(); sleep(3)
            snap("talk")
            say("按麥克風之後 QBI bot 在前面嗎：\(app.state == .runningForeground)")
            XCUIDevice.shared.press(.home); sleep(2)
        } else { say("桌面上找不到我們的小工具") }
        // 按「海巡」那一格：打開，馬上就去
        if let w = widgets().first(where: { $0.frame.width > 250 }) {
            w.coordinate(withNormalizedOffset: CGVector(dx: 0.86, dy: 0.3)).tap()
            sleep(2); snap("patrol"); sleep(2); snap("patrol-2")
            XCUIDevice.shared.press(.home); sleep(2)
        }
        // 按「等你處理」：到那一頁
        if let w = widgets().first(where: { $0.frame.width < 250 }) {
            w.tap()
            sleep(3); snap("inbox")
        }
    }

    // MARK: 桌面

    /// 桌面上我們的小工具（圖示很小，小工具很高）
    private func widgets() -> [XCUIElement] {
        let all = board.icons.matching(NSPredicate(format: "label CONTAINS 'QBI'")).allElementsBoundByIndex.filter { $0.frame.height > 120 }
        say("桌面上看得到 \(all.count) 個：\(all.map { "\($0.label)｜\($0.value ?? "")｜\(Int($0.frame.width))×\(Int($0.frame.height))" })")
        return all
    }
    /// 從小工具的清單裡找到 QBI bot，往左滑 page 次，加到桌面
    private func add(_ page: Int, _ name: String) -> Bool {
        if !find(["編輯", "Edit"]).exists {
            board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 1.8)
            sleep(2)
            snap("\(name)-1-edit")
        }
        guard tap(["編輯", "Edit"], "編輯") else { return false }
        sleep(1)
        snap("\(name)-2-menu")
        guard tap(["加入小工具", "Add Widget"], "加入小工具") else { return false }
        sleep(4)
        let search = board.searchFields.firstMatch
        guard search.waitForExistence(timeout: 8) else { return lost("找不到搜尋的那一格") }
        search.tap()
        sleep(1)
        search.typeText("QBI")
        sleep(3)
        snap("\(name)-3-search")
        let ours = board.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'QBI bot' AND NOT (label CONTAINS '搜尋')"))
        guard let hit = ours.allElementsBoundByIndex.last(where: { $0.exists && $0.isHittable && $0.frame.minY > search.frame.maxY }) else { return lost("清單裡找不到 QBI bot") }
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
    /// 「要不要讓 QBI bot 用麥克風」這種系統的詢問
    private func allow() {
        let a = board.alerts.firstMatch
        guard a.exists else { return }
        snap("ask")
        for n in ["允許", "好", "Allow", "OK"] where a.buttons[n].exists { a.buttons[n].tap(); return }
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
        count += 1
        let url = URL(fileURLWithPath: dir).appendingPathComponent(String(format: "q-home-%02d-%@.png", count, name))
        do { try XCUIScreen.main.screenshot().pngRepresentation.write(to: url) } catch { say("照片存不起來：\(error)") }
    }
}
