import ObjectiveC
import XCTest

// 真的連上伺服器，走一趟客人會走的路：登入 → 逛 → 三區各買一張 → 取消 → 關掉再開 → 伺服器壞掉 → 刪除帳號。
// 示範資料看不出來的都在這裡：加密連線接得上嗎、兩萬多件商品載得動嗎、關掉再開還是同一個人嗎、壞掉的時候說什麼、單會不會送兩次。
// 伺服器是 tools/live.mjs（跟線上同一份程式、同一份商品檔，資料放記憶體）。tools/shots.sh 的「連線」會開好它、編一個連到它的商城，再叫這一支；照片是 live- 開頭。

@MainActor final class LiveRun: XCTestCase {
    private var app: XCUIApplication { XCUIApplication(bundleIdentifier: "tw.zoare.mall") }
    private var tall: CGFloat { app.frame.height }
    private var count = 0
    private var since = Date()

    func testTrip() async {
        continueAfterFailure = true
        hurry()
        guard login() else { return }
        cover()
        whole()
        zones()
        if await order("jp", "IP批發", find: "雙子星") { cancel() }
        await order("women", "女裝批發", pick: look)
        await order("daigou", "各國代購", name: "毛絨鑰匙圈", broken: true, pick: proxy)
        mine()
        turns()
        guard again() else { return }
        await broken()
        goodbye()
    }

    /// 手機講繁體中文，跟台灣客人的一樣
    private static let taiwan = ["-AppleLanguages", "(zh-Hant-TW)", "-AppleLocale", "zh_TW"]

    // MARK: 一段一段

    /// 登入頁該有的都在；打錯代碼說為什麼；打對了直接進去
    private func login() -> Bool {
        app.launchArguments = Self.taiwan + ["-fresh", "-toast", "60000"]
        app.launch(); since = .now
        guard see("App Review 登入", 40) else { return lost("登入頁沒有開好") }
        lap("第一次打開到看得到登入頁")
        for t in ["使用 LINE 登入", "使用 Apple 登入", "使用 Google 登入", "隱私權政策"] where !see(t, 2) { _ = lost("登入頁少了「\(t)」") }
        snap("login")
        guard tap("App Review 登入") else { return false }
        let f = app.textFields.firstMatch
        guard f.waitForExistence(timeout: 6) else { return lost("打代碼的那一格沒有出來") }
        write("NOPE", f)
        tap("登入")
        if !see("代碼不對", 10) { _ = lost("打錯代碼沒有說") }
        snap("wrong")
        write(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 6) + (ProcessInfo.processInfo.environment["CODE"] ?? ""), f)
        since = .now
        tap("登入")
        guard see("找商品、IP", 60) else { return lost("打對了代碼，沒有進去") }
        lap("按登入到看得到首頁")
        return true
    }
    /// 封面：往左滑換下一個；滑不可以變成點（把商品頁打開）；點主角才打開
    private func cover() {
        let star = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", argumentArray: ["，看商品"])).firstMatch
        guard star.waitForExistence(timeout: 12), rest(star) else { _ = lost("封面沒有商品"); return }
        let was = star.label
        let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.42)), b = app.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.42))
        a.press(forDuration: 0.05, thenDragTo: b, withVelocity: .default, thenHoldForDuration: 0.05); pause(2); snap("home-swiped")
        if root() { _ = lost("滑封面的時候，把商品頁打開了") }
        if star.waitForExistence(timeout: 4) { say("封面：\(was.prefix(40)) → \(star.label.prefix(40))"); if star.label == was { _ = lost("封面往左滑，沒有換商品") } } else { _ = lost("滑了以後，封面的商品不見了") }
        // 字有多高（排版用的數字）：中文、英文各量一次
        let f = UIFont.systemFont(ofSize: 100, weight: .medium)
        say("字高：中文 \(NSString(string: "測試").size(withAttributes: [.font: f]).height)、英文 \(NSString(string: "Test").size(withAttributes: [.font: f]).height)")
    }
    /// 剛打開的那一區一路滑到底：每一塊都要浮上來，不能留一片空白
    private func whole() {
        let wish = button("許願")
        for _ in 0..<26 { if wish.exists, wish.isHittable { break }; slide() }
        pause(1); snap("home-end")
        if !button("許願").exists { _ = lost("首頁滑到底，最下面那一塊是空的") }
        // 往回滑一點，上面那一排會自己出來：在頁面中間也換得了區，換過去要從最上面開始
        slide(up: true); pause(0.6); snap("home-back")
        if tap("女裝批發") { pause(1.5); if !button("女裝批發").isSelected { _ = lost("在首頁中間按「女裝批發」，沒有換過去") }; snap("home-turned") }
        tab("首頁"); pause(1); snap("home-top")
    }
    /// 首頁三區都看得到商品
    private func zones() {
        for (n, name) in [("home-jp", "IP批發"), ("home-women", "女裝批發"), ("home-daigou", "各國代購")] {
            tap(name)
            pause(1.5)
            if card() == nil { _ = lost("首頁的「\(name)」沒有商品") }
            snap(n)
        }
    }
    /// 找一個商品 → 放進購物車 → 結帳 → 送出 → 看訂單。broken＝送出的那一下伺服器剛好壞掉，好了再按一次
    @discardableResult private func order(_ mark: String, _ line: String, find: String = "", name: String = "", broken: Bool = false, pick: @MainActor () -> Bool = { true }) async -> Bool {
        guard tab("逛逛") else { return false }
        if button("清除搜尋").exists { tap("清除搜尋", loud: false) }          // 上一張單搜尋的字還在：帶到別區會找不到（客人看到的是「看IP批發的 55 款」），先清掉
        guard zone(line) else { return false }
        pause(1.5)
        if !find.isEmpty {
            let f = app.textFields.firstMatch
            write(find, f)
            say("搜尋的格子裡：\(f.value ?? "")")
            pause(1.5); snap("search")
            f.typeText("\n"); pause(1)
        } else if mark == "women" { for _ in 0..<3 { slide() }; snap("women-list"); for _ in 0..<3 { slide(up: true) } }
        guard let c = card(name) else { return lost("「\(line)」看不到商品") }
        say("打開：\(c.label.prefix(80))")
        hit(c)
        pause(2); snap("\(mark)-product")
        guard pick(), tap("加入", on: true) else { return lost("「\(line)」放不進購物車") }
        clear(mark)
        if tap("去看看", most: 5, loud: false) { if !see("訂購單") { _ = lost("「\(line)」按了「去看看」，沒有到購物車") } } else { root(); tab("購物車") }
        pause(1.5); snap("\(mark)-cart")
        guard tap("去結帳"), see("付款方式") else { return lost("「\(line)」沒有到結帳頁") }
        pause(1); snap("\(mark)-checkout")          // 換頁的動畫走完才拍：購物車的 logo 換成返回鍵，那一瞬間圓的後面會有一塊方的
        if mark == "daigou" { tap("我看過了", down: 8); if !button("我看過了").isSelected { tap("我看過了", down: 2) }; if !button("我看過了").isSelected { _ = lost("按了「我看過了」，沒有打勾") }; snap("daigou-agree") }
        if broken {
            await down(9)
            tap("送出訂單")
            if see("收到了", 6) { _ = lost("伺服器壞掉，怎麼會說收到了") }
            snap("\(mark)-trouble")
            say("壞掉的時候說：\(words(["忙", "沒有送出", "連不上", "再試", "再按"]))")
            pause(7)
        }
        since = .now
        guard tap("送出訂單") else { return lost("「\(line)」按不到送出") }
        lap("找到「送出訂單」、按下去")
        guard see("收到了", 30) else { return lost("「\(line)」的單沒有送出去") }
        lap("按送出到看得到「收到了」")
        pause(1); snap("\(mark)-paid")
        guard tap("看訂單", down: 8), see("等你付款", 10) else { return lost("「\(line)」的訂單打不開") }
        pause(1); snap("\(mark)-order")
        return true
    }
    /// 三區那一排整個露出來了嗎。只滑下去一點點的時候，它有一半壓在搜尋列下面：系統說按得到，正中間按下去卻是搜尋列
    private func bare(_ b: XCUIElement) -> Bool {
        guard b.isHittable, let f = at(b) else { return false }
        guard button("篩選").exists, let top = at(button("篩選")) else { return true }
        return f.midY > top.maxY
    }
    /// 在逛逛換到哪一區。上次滑到下面的話，三區那一排在畫面外面：跟平常人一樣，再按一次「逛逛」回到最上面
    private func zone(_ name: String) -> Bool {
        let b = button(name)
        if !(b.waitForExistence(timeout: 4) && bare(b)) {
            say("「\(name)」在畫面外面，再按一次「逛逛」"); tab("逛逛"); pause(1.2)
            if !bare(button(name)) { return lost("在逛逛往下滑過，再按一次「逛逛」，沒有回到最上面") }
        }
        return tap(name)
    }
    /// 剛跳出來的那句話（上面有「去看看」）要停在下面那條按鈕上面：蓋到了，客人想再加一次就會按錯
    private func clear(_ mark: String) {
        let word = app.buttons["去看看"]
        // 一看到就先量：拍照要好幾秒，那句話自己會收起來
        guard word.waitForExistence(timeout: 12), let a = try? word.snapshot().frame else { _ = lost("加進購物車以後，沒看到「去看看」"); return }
        let add = button("先選").exists ? button("先選") : button("加入")          // 女裝、好幾款的代購加完，選的件數歸零，那一顆又變回「先選…」
        guard let b = try? add.snapshot().frame else { _ = lost("加進購物車以後，下面那一顆不見了"); return }
        snap("\(mark)-added")
        say("提示字在 \(Int(a.minY))～\(Int(a.maxY))，「\(add.label)」從 \(Int(b.minY)) 開始")
        if a.maxY > b.minY { _ = lost("跳出來的提示字蓋住了「加入」") }
    }
    /// 還沒付款的單自己取消
    private func cancel() {
        guard tap("取消這張訂單", down: 14), tap("取消訂單") else { return }
        if !see("已取消", 12) { _ = lost("按了取消，沒有看到「已取消」") }
        pause(1); snap("jp-cancelled")
    }
    /// 女裝：表裡第一格按兩下（藍・S，加 1 件）；只有一種尺寸、一個顏色的沒有表，按加號。還沒選就按下面那顆，要帶到選的地方
    private func look() -> Bool { look(quiet: false) }
    private func look(quiet: Bool) -> Bool {
        let bar = button("先選")
        if bar.waitForExistence(timeout: 6), hit(bar) { pause(1); if !quiet { snap("women-ask") } } else { _ = lost("女裝商品頁下面沒有「先選…」") }
        for _ in 0..<8 {
            let cell = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", argumentArray: ["，加 1 件"])).allElementsBoundByIndex.first { $0.isHittable && $0.frame.minY > 110 && $0.frame.maxY < tall - 150 }
            if let cell, rest(cell), let f = at(cell) {
                say("按兩下：\(cell.label)"); touch(f.midX, f.midY); pause(0.5); touch(f.midX, f.midY); pause(0.8); if !quiet { snap("women-picked") }
                return see("加入（2 件）", 5) || lost("按了兩下，下面不是「加入（2 件）」")
            }
            if app.descendants(matching: .any).matching(NSPredicate(format: "label ENDSWITH %@", argumentArray: ["，數量"])).firstMatch.exists { return proxy() && proxy() }
            slide()
        }
        return lost("找不到選顏色和尺寸的地方")
    }
    /// 代購：第一個款式加一個（按加號）
    private func proxy() -> Bool {
        // 只有一款叫「數量」；有好幾款的，每一款前面有名字（「奶油，數量」）
        let c = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR label ENDSWITH %@", argumentArray: ["數量", "，數量"])).firstMatch
        for _ in 0..<14 {
            // 停好了才按：頁面還在滑的時候按下去，只會讓它停下來，加號等於沒按到
            if c.exists, c.isHittable, c.frame.maxY < tall - 150, rest(c), let f = at(c) {
                touch(f.minX + f.width * 0.86, f.midY)
                pause(0.8)
                let now = "\(c.value ?? "")"
                say("款式選了：\(now)")
                return now.hasPrefix("0") ? lost("按了加號，數量還是 0") : true
            }
            slide()
        }
        return lost("找不到選幾個的地方")
    }
    private func mine() {
        root(); tab("我的"); pause(2); snap("me")
        slide(); slide(); pause(0.5); snap("me-2")
        tab("我的商城"); pause(1.5); snap("mall")
    }
    /// 從商品頁按「去看看」到購物車、再回來，連著十次，批發、女裝輪流。有兩趟走到這裡，之後按什麼都沒反應：是模擬手機收不到手指（app 重開也一樣）；
    /// 有一趟是手指到了、提示也收了，人還在商品頁（Shell.tabbed）。所以多走幾次，看它們還會不會
    private func turns() {
        var ok = 0
        for i in 1...10 {
            guard tab("逛逛"), zone(i % 2 == 0 ? "女裝批發" : "IP批發"), let c = card() else { _ = lost("來回第 \(i) 次：逛逛沒有商品"); break }
            hit(c); pause(1.5)
            guard i % 2 == 1 || look(quiet: true), tap("加入", on: true), tap("去看看", most: 10) else { break }
            guard see("訂購單", 8) else { _ = lost("來回第 \(i) 次：按了「去看看」，沒有到購物車"); break }
            ok += 1
        }
        say("商品頁和購物車來回：十次裡面到了 \(ok) 次")
    }
    /// 整個關掉再打開：不用再登入，單都還在
    private func again() -> Bool {
        app.terminate()
        app.launchArguments = Self.taiwan
        app.launch(); since = .now
        guard home(40) else { return lost("關掉再開，沒有直接進來") }
        lap("關掉再開到看得到首頁")
        tab("我的"); pause(1.5); snap("again")
        return true
    }
    /// 打開的時候伺服器壞掉：說連不上、可以再試；好了按一下就進來，不用重新登入
    private func broken() async {
        await down(14)
        app.terminate(); app.launch()
        if !see("再試一次", 40) { _ = lost("伺服器壞掉，沒有「再試一次」") }
        snap("down")
        pause(12)
        since = .now
        tap("再試一次", loud: false)
        if home(40) { lap("按再試一次到看得到首頁") } else { _ = lost("伺服器好了，還是進不來") }
    }
    /// 刪除帳號：同一顆按鈕按兩次 → 回到登入頁、說刪掉了；再打開也不會自己登入。最後按隱私權政策
    private func goodbye() {
        tab("我的"); pause(1)
        guard tap("刪除帳號", down: 18) else { return }
        guard see("刪掉就救不回來了", 15) else { _ = lost("刪除帳號那一頁沒有出來"); return }
        pause(0.8); snap("delete")
        let all = app.buttons.matching(NSPredicate(format: "label == %@", argumentArray: ["刪除帳號"])).allElementsBoundByIndex
        guard let yes = all.last(where: { $0.isHittable }) else { _ = lost("面板上沒有「刪除帳號」"); return }
        hit(yes); pause(0.8); snap("delete-sure")
        since = .now
        tap("再按一次")
        guard see("都刪掉了", 25) else { _ = lost("刪完沒有說刪掉了"); return }
        lap("按下去到說刪掉了")
        pause(1); snap("deleted")
        app.terminate(); app.launch()
        if !see("App Review 登入", 40) { _ = lost("刪掉以後再打開，不是登入頁") }
        tap("登入就是同意")
        let web = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        if web.wait(for: .runningForeground, timeout: 12) { pause(5); snap("law") } else { _ = lost("按了隱私權政策，沒有打開") }
    }

    // MARK: 找東西、按東西

    /// 看得到首頁了：再打開的時候停在上次逛的那一區，三區找東西的字不一樣
    private func home(_ most: Double) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@ OR label CONTAINS %@", argumentArray: ["找商品、IP", "找衣服、款式", "找商品、品牌"])).firstMatch.waitForExistence(timeout: most)
    }
    /// 畫面上有寫著這幾個字的東西嗎（最多等 most 秒）
    private func see(_ text: String, _ most: Double = 8) -> Bool {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", argumentArray: [text])).firstMatch.waitForExistence(timeout: most)
    }
    /// 一模一樣的先找，沒有再找開頭一樣的
    private func button(_ text: String, on: Bool = false) -> XCUIElement {
        let more = on ? " AND enabled == true" : "", same = app.buttons.matching(NSPredicate(format: "label == %@" + more, argumentArray: [text])).firstMatch
        return same.exists ? same : app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@" + more, argumentArray: [text])).firstMatch
    }
    /// 按下去。down＝不在畫面上的話最多往下滑幾次；on＝要等到可以按；loud: false＝找不到也不算錯
    @discardableResult private func tap(_ text: String, down: Int = 0, on: Bool = false, most: Double = 8, loud: Bool = true) -> Bool {
        let end = Date(timeIntervalSinceNow: most + Double(down) * 2)
        var left = down, seat = CGRect.null
        while true {
            let b = button(text, on: on)
            if b.exists, b.isHittable, let f = at(b) {
                // 太下面（會被貼在下面的那一條蓋住）：再往上推一點；推不動了，就是在最底下了
                if left > 0, f.maxY > tall - 130, f != seat { seat = f; left -= 1; slide(); continue }
                if still(b) || Date() > end, hit(b) { pause(0.7); return true }
                if Date() > end { break }
            } else if left > 0 { left -= 1; slide() } else if Date() < end, down == 0 { pause(0.4) } else { break }
        }
        if loud { let b = button(text, on: on); say("「\(text)」\(b.exists ? "在 \(b.frame)，\(b.isHittable ? "按得到" : "按不到")\(b.isEnabled ? "" : "，灰的")" : "不在畫面上")") }
        return loud ? lost("按不到「\(text)」") : false
    }
    /// 它現在在哪裡；剛好不見了就是 nil。直接問 frame、直接叫 tap() 的話，它在那一刻收起來（提示字會自己收），之後每一下 Xcode 都不肯再按，後面整趟白走
    private func at(_ e: XCUIElement) -> CGRect? { guard let f = try? e.snapshot().frame, f.width > 0, f.height > 0 else { return nil }; return f }
    private func touch(_ x: CGFloat, _ y: CGFloat) { app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(CGVector(dx: x, dy: y)).tap() }
    /// 按它的正中間。不見了就不按，回答 false
    @discardableResult private func hit(_ e: XCUIElement) -> Bool { guard let f = at(e) else { return false }; touch(f.midX, f.midY); return true }
    /// 停好了嗎。還在滑的時候按下去，只會讓它停下來，不算按到
    private func still(_ b: XCUIElement) -> Bool { guard let f = at(b) else { return false }; pause(0.25); return at(b) == f }
    /// 等它停好（最多三秒）
    private func rest(_ b: XCUIElement) -> Bool { for _ in 0..<12 where still(b) { return true }; return false }
    /// 現在看得到、按得到的第一張商品卡。name＝要這一個（往下找）
    private func card(_ name: String = "") -> XCUIElement? {
        guard app.buttons.matching(NSPredicate(format: "label CONTAINS %@", argumentArray: ["NT$"])).firstMatch.waitForExistence(timeout: 12) else { return nil }
        let all = app.buttons.matching(name.isEmpty ? NSPredicate(format: "label CONTAINS %@", argumentArray: ["NT$"]) : NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", argumentArray: ["NT$", name]))
        for _ in 0..<(name.isEmpty ? 4 : 10) {
            if let c = all.allElementsBoundByIndex.prefix(16).first(where: { $0.isHittable && $0.frame.minY > 110 && $0.frame.midY < tall - 140 }), rest(c) { return c }
            slide()
        }
        return nil
    }
    /// 換分頁。往下滑過的時候分頁列會縮起來，往回滑就出來；在裡面的頁沒有分頁列，要先退出來
    @discardableResult private func tab(_ name: String) -> Bool {
        let came = root(), b = app.tabBars.buttons[name]
        if came {          // 剛從裡面那一頁退回來：分頁列要自己攤開，客人才按得到（付完款退回購物車，只剩一格的那一次）
            let t = Date()
            while !(b.exists && b.isHittable), Date().timeIntervalSince(t) < 10 { pause(0.4) }
            if !(b.exists && b.isHittable) { _ = lost("退回第一頁，分頁列沒有自己攤開，按不到「\(name)」") }
        }
        for _ in 0..<8 where !(b.exists && b.isHittable) {
            // iOS 26 的分頁列往下滑過會縮成只剩目前這一格（寫著「已收合」），按它一下會整個展開。停在最上面時往回滑不會動，所以先按
            let small = app.tabBars.buttons.matching(NSPredicate(format: "value == %@", argumentArray: ["已收合"])).firstMatch
            if small.exists, small.isHittable, hit(small) { pause(0.8) }
            if !(b.exists && b.isHittable) { reveal() }
        }
        guard b.waitForExistence(timeout: 5), b.isHittable else { return lost("找不到分頁「\(name)」") }
        if b.value as? String == "已收合" { hit(b); pause(1); guard b.waitForExistence(timeout: 5), b.isHittable else { return lost("分頁列攤開以後，按不到「\(name)」") } }          // 縮成一顆的時候，第一下只會攤開
        hit(b); pause(1)
        root()          // 那個分頁裡還疊著剛剛看的那一頁：退到第一頁
        return true
    }
    /// 一直按左上角，退到有分頁列的那一頁。真的有退才回答 true
    @discardableResult private func root() -> Bool {
        var came = false
        for _ in 0..<5 {
            // 慢的 Mac 上，頁面還在滑回去的那幾秒，返回鍵沒了、分頁列也還沒出來：等它停好再看。不等的話會把購物車右上角的問號當成返回鍵，按進「怎麼買」
            let end = Date(timeIntervalSinceNow: came ? 10 : 3)
            var back = way()
            while back == nil, !app.tabBars.firstMatch.exists, Date() < end { pause(0.4); back = way() }
            guard let back else { return came }
            if still(back), hit(back) { came = true; pause(0.9) }
        }
        return came
    }
    /// 左上角退回去的那一顆：返回，或「收到了」那一頁的叉叉。右上角的不算
    private func way() -> XCUIElement? {
        let back = app.buttons["BackButton"]
        if back.exists, back.isHittable { return back }
        if app.tabBars.firstMatch.exists { return nil }
        let other = app.navigationBars.buttons.firstMatch
        guard other.exists, other.isHittable, let f = at(other), f.maxX < 130 else { return nil }
        return other
    }
    private func write(_ text: String, _ f: XCUIElement) {
        guard f.waitForExistence(timeout: 6) else { _ = lost("找不到可以打字的格子"); return }
        hit(f); pause(0.8)
        for n in ["繼續", "Continue"] where app.buttons[n].exists { hit(app.buttons[n]); pause(0.5) }          // 鍵盤第一次出來的教學
        f.typeText(text); pause(0.4)
    }
    /// 把縮起來的分頁列叫出來：在畫面中間往下拉。原本在右邊 0.94 的地方滑，那裡是捲軸，拉了頁面不一定會動
    private func reveal() {
        let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)), b = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
        a.press(forDuration: 0.05, thenDragTo: b, withVelocity: .slow, thenHoldForDuration: 0.2); pause(0.6)
    }
    private func slide(up: Bool = false) {
        let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: up ? 0.3 : 0.72)), b = app.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: up ? 0.72 : 0.3))
        a.press(forDuration: 0.02, thenDragTo: b, withVelocity: .fast, thenHoldForDuration: 0.15); pause(0.6)          // 放手前停一下，才不會自己再滑一段
    }
    private func pause(_ s: Double) { Thread.sleep(forTimeInterval: s) }

    // MARK: 伺服器、記下來

    /// 讓伺服器假裝壞掉幾秒
    private func down(_ s: Int) async {
        let site = ProcessInfo.processInfo.environment["SITE"] ?? ""
        guard let u = URL(string: "\(site)/__down?ms=\(s * 1000)") else { return }
        do { _ = try await URLSession.shared.data(from: u) } catch { say("叫不到伺服器：\(error.localizedDescription)") }
    }
    /// XCTest 每按一下都會等畫面完全不動（最多一分鐘），商城有倒數、慢慢飄的商品，會等不完。這裡不等：看得到、按得到就按
    private func hurry() {
        guard let c = NSClassFromString("XCUIApplicationProcess") else { return }
        let idle: @convention(block) (AnyObject) -> Void = { _ in }
        for name in ["waitForQuiescenceIncludingAnimationsIdle:isPreEvent:", "waitForQuiescenceIncludingAnimationsIdle:"] {
            if let m = class_getInstanceMethod(c, NSSelectorFromString(name)) { method_setImplementation(m, imp_implementationWithBlock(idle)); say("不等畫面停：\(name)") }
        }
    }
    private func words(_ some: [String]) -> [String] {
        app.staticTexts.allElementsBoundByIndex.map(\.label).filter { t in some.contains { t.contains($0) } }.map { String($0.prefix(80)) }
    }
    /// 每一句後面都寫幾點幾分幾秒：對得上那台 Mac、模擬手機自己的紀錄
    private func say(_ s: String) { print("連線：\(s)　\(Date.now.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute().second()))") }
    private func lap(_ s: String) { say("\(s)，\(Int(Date().timeIntervalSince(since) * 1000)) 毫秒") }
    /// 沒有照預期：算沒過，把畫面和上面有什麼都留下來，下次才知道要改哪裡
    private func lost(_ why: String) -> Bool {
        XCTFail(why); say("✗ \(why)")
        #if canImport(Darwin)
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName("tw.zoare.look" as CFString), nil, nil, true)          // 叫 app 自己說卡在哪（Shoot.look）
        #endif
        snap("lost")
        let on = app.debugDescription.split(separator: "\n").filter { l in
            guard l.contains("label:"), let from = l.range(of: "{{"), let to = l.range(of: "}}") else { return false }
            let n = l[from.upperBound..<to.lowerBound].split(whereSeparator: { "{}, ".contains($0) }).compactMap { Double($0) }
            return n.count == 4 && n[1] < tall && n[1] + n[3] > 0
        }
        for l in on.prefix(70) { print("連線：畫面上 " + l.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: #", 0x[0-9a-f]+"#, with: "", options: .regularExpression).prefix(150)) }
        return false
    }
    private func snap(_ name: String) {
        guard let dir = ProcessInfo.processInfo.environment["SHOTS"] else { return }
        count += 1
        let url = URL(fileURLWithPath: dir).appendingPathComponent(String(format: "live-%02d-%@.png", count, name))
        do { try XCUIScreen.main.screenshot().pngRepresentation.write(to: url) } catch { say("照片存不起來：\(error)") }
    }
}
