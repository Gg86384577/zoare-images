import XCTest

// 桌面上的網頁圖示一個一個打開：拍剛打開的、往下滑一點的。照片存到 SHOTS 那個資料夾
@MainActor final class Top: XCTestCase {
    func testTop() {
        continueAfterFailure = true
        let env = ProcessInfo.processInfo.environment, board = XCUIApplication(bundleIdentifier: "com.apple.springboard"), out = env["SHOTS"] ?? "/tmp"
        func shot(_ n: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)/\(n).png")); print("拍好 \(n)") }
        XCUIDevice.shared.press(.home); sleep(2)
        let first = (env["WAYS"] ?? "").split(separator: " ").first.map(String.init) ?? ""
        for n in (env["WAYS"] ?? "").split(separator: " ").map(String.init) {
            let icon = board.icons["T-\(n)"].firstMatch
            for _ in 0..<4 where !(icon.exists && icon.isHittable) { board.swipeLeft(); sleep(1) }
            guard icon.exists, icon.isHittable else { shot("no-\(n)"); print("桌面上沒有 \(n)：\(board.icons.allElementsBoundByIndex.map(\.label))"); XCUIDevice.shared.press(.home); sleep(1); continue }
            icon.tap(); sleep(n == first ? 60 : 25); shot("\(n)-1")
            let from = board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)), to = board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45))
            from.press(forDuration: 0.05, thenDragTo: to); sleep(2); shot("\(n)-2")
            XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(1)
        }
    }
}
