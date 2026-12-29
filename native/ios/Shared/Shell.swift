import Observation
import SwiftUI
import UIKit

/// 一頁：叫什麼、帶什麼。zoom＝從哪張卡片點進來的（照片會從那張卡片長大成這一頁）
struct Route: Hashable, Identifiable {
    var name: String
    var params: Args = [:]
    var zoom: String?
    var id: Self { self }
    init(_ name: String, _ params: Args = [:], zoom: String? = nil) { self.name = name; self.params = params; self.zoom = zoom }
    /// 哪個分頁上的哪一頁。那一頁上有打到一半的字，就用這個名字記著（Shell.drafts）
    func place(in tab: String) -> String { "\(tab)/\(name)\(params.text)" }
}

/// 跳出來的一句話
struct Toast: Equatable, Identifiable {
    let id = UUID()
    var text: String, icon = "check", action: String? = nil, tap: Int? = nil, ms = 2200.0
    /// 這一頁自己放的按鈕（去看看、復原…）
    var run: (@MainActor () -> Void)?
    static func == (a: Toast, b: Toast) -> Bool { a.id == b.id }
}

/// 打開 app 之後大腦說的：要不要先登入、要直接去哪
struct Opening: Decodable, Equatable {
    struct Go: Decodable, Equatable { var route: String?, params: Args?, say: String? }
    var login: Bool, why: String, offline: String, say: String, go: Go?
    /// 進來之後接著問：以前用 LINE 買過嗎｜剛登入的那一個還沒跟這個帳號合起來
    var old: Sure?, join = false
    /// 封面要寫什麼，大腦看這三個決定
    var cover: Args { ["why": .str(why), "say": .str(say), "offline": .str(offline)] }
}

/// 整個 app 現在的樣子：在哪個分頁、每個分頁疊了幾頁、顏色、跳出來的話。畫面都看這一個。
@MainActor @Observable final class Shell {
    enum Stage: Equatable { case opening, login(Opening), inside }

    private(set) var stage: Stage = .opening
    /// 要離開登入頁了：先讓它收一下再換過去（商城：登入那一塊往下退）
    @ObservationIgnored var leave: (@MainActor () async -> Void)?
    private(set) var theme: Theme
    /// 資料變了幾次：每一頁看著它，變了就重新問大腦
    private(set) var tick = 0
    /// 下面那排每個分頁的小數字。hidden＝大腦說那一個先不放（不能開商城的人沒有「我的商城」）
    private(set) var badges: [String: Int] = [:]
    static let hidden = -1
    var tab: String
    var paths: [String: [Route]] = [:]
    /// 上一次程式自己叫分頁換過去（去看看、看訂單…）
    @ObservationIgnored var moved: Arrive.Move?
    /// 已經在第一頁又按了一次那個分頁：各按了幾次（Shared/Frame.swift）
    var rise: [String: Int] = [:]
    var toast: Toast? { didSet { if toast != oldValue { Watch.mark("換頁：提示字「\(oldValue?.text ?? "")」→「\(toast?.text ?? "")」") }; if let t = toast, t != oldValue { AccessibilityNotification.Announcement(t.text).post() } } }
    /// 現在看得到的那些「下面那條按鈕」的上緣在哪裡（Shared/Glass.swift 的 dock 記的）
    var decks: [UUID: CGFloat] = [:]
    /// 正在去登入的那一種（Shared/Door.swift）；登入完要問的、兩個帳號合在一起的那一張
    var sign: SignIn?
    var old: Sure?
    var stop: Sure?
    var merge: JoinStep.Merge?
    /// 正在飛進購物車的那一樣
    private(set) var flight: Flight?
    struct Flight: Equatable, Identifiable { let id = UUID(); var shot: Shot }
    func fly(_ shot: Shot) { flight = Flight(shot: shot) }
    func landed(_ f: Flight) { if flight == f { flight = nil } }
    /// 帶去別的分頁的東西（例如從首頁帶著分類去逛逛）
    var parcel: [String: Args] = [:]
    /// 從連結打開的：登入完直接去那裡
    private var start = ""

    /// 不在畫面上（Siri 在背後做的）：提示沒有人看得到，不要留到下次打開才跳出來
    private static var away: Bool { UIApplication.shared.applicationState == .background }
    /// 整個 app 只有一個。Siri 在背後叫醒 app 的時候還沒有畫面，也從這裡拿
    static private(set) var current: Shell?
    @ObservationIgnored private(set) var brain: Brain!
    @ObservationIgnored private var warmed: [String: Data] = [:]
    let live: Bool, home: String, roots: Set<String>

    /// tabs＝下面那排有哪幾個，第一個是打開就看到的
    init(tabs: [String], pack: String, theme: Theme, live: String?, plans: Bool = true, secrets: Set<String>) {
        Watch.mark("開始")
        if live != nil { Watch.pulse() }
        self.theme = theme
        home = tabs[0]
        roots = Set(tabs)
        tab = home
        self.live = live != nil
        let shelf = Shelf(name: live == nil ? "demo" : "live", secrets: secrets)
        if Launch.fresh { shelf.wipe() }
        Self.current = self
        brain = Brain(pack: Pack.url(pack), live: live, plans: plans, shelf: shelf) { [weak self] name, data in Task { @MainActor in self?.heard(name, data) } }
    }

    // MARK: 打開、登入

    @ObservationIgnored private var opening: Task<Void, Never>?
    /// 打開。正在開的時候又叫一次（Siri 剛叫醒、他也剛好點開），就等同一次
    func open() async {
        if let opening { return await opening.value }
        let go = Task { await begin() }
        opening = go
        await go.value
        opening = nil
    }
    /// 正在開的話等它開完
    func opened() async { await opening?.value }
    /// 還沒打開就先打開，開好了嗎
    @discardableResult func ready() async -> Bool {
        if stage != .inside { await open() }
        return stage == .inside
    }
    private func begin() async {
        let asked = start
        do {
            let o = try JSONDecoder().decode(Opening.self, from: try await brain.boot(["start": .str(asked)]))
            Watch.mark("資料好了")
            await paint()
            if o.login { await warm(Route("cover", o.cover)); withAnimation(.smooth(duration: 0.4)) { stage = .login(o) }; return }
            await warm(Route(home))
            await leave?()
            withAnimation(.smooth(duration: 0.5)) { stage = .inside }
            Watch.mark("進來了")
            let late = Arrive.late(asked: asked, now: start)          // 還在開的時候又點了一個連結：去後面那一個，前面那個不去了
            start = ""
            if late.isEmpty, let say = o.go?.say { self.say(say, icon: "alert") }
            if late.isEmpty, let r = o.go?.route { go(r, o.go?.params ?? [:], soft: true) }
            if !late.isEmpty { await land(late) }          // 先去，再問要不要合帳號：問的時候他可能又點了一個更新的，舊的不能後到
            if o.join { await join() } else if let ask = o.old { try? await Task.sleep(for: .milliseconds(900)); old = ask }
        } catch {
            withAnimation { stage = .login(Opening(login: true, why: "", offline: error.localizedDescription, say: "", go: nil)) }
        }
    }
    /// 有人點了連結（https://…/app/?p=商品，或 zoare://…）。登入視窗跳到別的 app 去做的，會從 zoare://login 回來
    func link(_ url: URL) async {
        if url.scheme == "zoare", url.host() == "login" { await signedIn(["url": .str(url.absoluteString)]); return }
        guard let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.percentEncodedQuery, !q.isEmpty else { return }
        guard stage == .inside else { start = "?\(q)"; if case .login = stage { await open() }; return }
        await land("?\(q)")
    }
    /// 已經在裡面了：問大腦這個連結要去哪，然後過去。連著點兩個：去後面那一個，前面那個還在等的就不去了
    private func land(_ query: String) async {
        landing += 1
        let mine = landing
        guard let go = try? await brain.act("land", ["query": .str(query)], as: Opening.Go?.self), mine == landing else { return }
        if let say = go.say { self.say(say, icon: "alert") }
        guard let r = go.route else { return }
        await folded()
        if mine == landing { self.go(r, go.params ?? [:], soft: true) }
    }
    @ObservationIgnored private var landing = 0
    /// 變了就是「開著的面板先收起來」（Small.swift 的 folds）
    private(set) var fold = 0
    /// 現在開著幾張面板
    @ObservationIgnored var sheets = 0
    /// 其中幾張不能自己收（裡面有打到一半的字，Small.swift 的 folds(stay:)）
    @ObservationIgnored var held = 0
    /// 這幾頁整頁都在填（結帳、公式…）：連結、小工具要換到那個分頁的時候，疊著的頁留著不清掉。app 開始時填好
    static var forms: Set<String> = []
    /// 其他的頁，現在哪幾頁上面真的有他打到一半的字（Route.place）：那一頁自己說的（Small.swift 的 drafting）
    @ObservationIgnored private var drafts: Set<String> = []
    func draft(_ place: String, _ on: Bool) { if on { drafts.insert(place) } else { drafts.remove(place) } }
    /// 從小工具、連結進來：面板不收起來，會擋住要去的那一頁
    private func folded() async { guard sheets > 0 else { return }; fold += 1; try? await Task.sleep(for: .milliseconds(420)) }

    // MARK: 換頁

    var path: [Route] { get { paths[tab] ?? [] } set { paths[tab] = newValue } }

    /// 打開一頁：先問好這一頁要寫什麼再推進去，一進去就是滿的，不會先閃一下空白。最上面已經是同一頁就不再疊一張
    func push(_ r: Route, soft: Bool = false) {
        Task {
            await warm(r)
            let top = path.last
            let typing = soft && drafts.contains(top?.place(in: tab) ?? "")
            if !Arrive.onTop(top.map { ($0.name, $0.params) }, (r.name, r.params), typing: typing) { path.append(r) }
            tellPlace()
        }
    }
    /// soft＝連結、小工具帶他來的（不是他自己在 app 裡按的）
    func go(_ name: String, _ params: Args = [:], zoom: String? = nil, soft: Bool = false) {
        let (name, params) = Self.alias(name, params)
        if roots.contains(name) { toTab(name, params, soft: soft) } else { push(Route(name, params, zoom: zoom), soft: soft) }
    }
    /// 換到那個分頁的第一頁。soft：那個分頁上有他打到一半的字就留著，回來還在
    func toTab(_ name: String, _ params: Args = [:], soft: Bool = false) {
        let (name, params) = Self.alias(name, params)
        guard badges[name] == Self.hidden else { return turn(name, params, soft: soft) }
        // 那個分頁現在沒有：說不定是剛剛才有的（變成 VIP 的那一下，分頁還沒長出來），再問大腦一次，真的沒有才回首頁
        Task { await count(); if badges[name] == Self.hidden { turn(home, [:], soft: soft) } else { turn(name, params, soft: soft) } }
    }
    /// 每個分頁上的小數字重拿一次
    private func count() async { if let b = try? await brain.view("tabs", as: [String: Int].self), b != badges { badges = b } }
    private func turn(_ name: String, _ params: Args, soft: Bool) {
        if !params.isEmpty { parcel[name] = params }
        let stack = (paths[name] ?? []).map { (name: $0.name, place: $0.place(in: name)) }
        let keep = soft && Arrive.keeps(stack: stack, forms: Self.forms, drafts: drafts, here: name == tab, held: held)
        if !keep { paths[name] = [] }
        Watch.mark("換頁：要去 \(name)，本來在 \(tab)")
        moved = Arrive.Move(from: tab, to: name, at: .now)
        tab = name
        tellPlace()
    }
    /// 分頁列說人到了 next。再點一次同一個：回到那一區的第一頁；已經在第一頁了，就滑回最上面（.rises 看著它）
    func tabbed(_ next: String) {
        Watch.mark("換頁：分頁列說 \(next)，現在在 \(tab)")
        if let m = moved, Arrive.bounced(m, said: next, now: .now) {
            tab = next          // 先照它說的，隔幾格畫面再換一次：同一格裡改過去又改回來，畫面會當作沒變
            Task { try? await Task.sleep(for: .milliseconds(60)); if tab == next { Watch.mark("換頁：再叫它去一次 \(m.to)"); tab = m.to; tellPlace() } }
            return
        }
        if next != moved?.to { moved = nil }          // 客人自己按去別的分頁了：之後再按原本那一個，就是真的要回去
        if next == tab { if (paths[next] ?? []).isEmpty { rise[next, default: 0] += 1 } else { paths[next] = [] } }
        tab = next
        tellPlace()
    }
    /// 換成另一頁（同款的另一款），上一頁還是原本的上一頁
    func swap(_ r: Route) { Task { await warm(r); var t = Transaction(); t.disablesAnimations = true; withTransaction(t) { if !path.isEmpty { path.removeLast() }; path.append(r) }; tellPlace() } }
    func back() { if !path.isEmpty { path.removeLast(); tellPlace() } }
    func tellPlace() { let r = path.last ?? Route(tab); brain.stand(r.name, r.params, depth: path.count + 1) }

    /// 先把那一頁的內容問好放著
    func warm(_ r: Route) async {
        guard let page = Self.pages[r.name] else { return }
        let args = page.args(r.params), none: Args = [:]
        for v in page.also { if let d = try? await brain.view(v, none) { warmed[v + none.text] = d } }
        if let d = try? await brain.view(page.view, args) { warmed[page.view + args.text] = d }
    }
    func peek<T: Decodable>(_ view: String, _ args: Args) -> T? { warmed.isEmpty ? nil : warmed[view + args.text].flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    func forget(_ view: String, _ args: Args) { if !warmed.isEmpty { warmed[view + args.text] = nil } }
    /// 每一頁問大腦哪一個 view（名字不一樣、參數要改的才寫）；app 開始時各自填好
    struct Page {
        var view: String
        var also: [String] = []                     // 這一頁外面還包著的那一層（我的商城：能不能開）
        var args: (Args) -> Args = { $0 }
    }
    static var pages: [String: Page] = [:]
    /// 大腦叫它這個名字、在手機上是另一頁的某一面（排程＝進度的第二面）
    static var alias: (String, Args) -> (String, Args) = { ($0, $1) }

    /// 大腦手上的照片（自己拍的商品、店的招牌）：平常只給代號，真的要畫了才來拿整張
    func picture(_ ref: String) async -> String? {
        struct Got: Decodable { var src: String }
        return (try? await brain.view("picture", ["ref": .str(ref)], as: Got.self))?.src
    }

    // MARK: 說話、做事

    func say(_ text: String, icon: String = "check", action: String? = nil, run: (@MainActor () -> Void)? = nil) {
        toast = Toast(text: text, icon: icon, action: action, ms: action == nil ? 2400 : Launch.toast ?? 5000, run: run)
    }
    /// 做一件事，不行的話把大腦說的原因跳出來。回傳有沒有做成
    @discardableResult func act(_ name: String, _ args: Args = [:]) async -> Data? {
        do { return try await brain.act(name, args) } catch { say(error.localizedDescription, icon: "alert"); return nil }
    }
    /// 做一件事；不行的話原因交給那一頁自己寫在旁邊（例如後五碼那一格下面）
    func attempt<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async -> (ok: T?, why: String?) {
        do { return (try await brain.act(name, args, as: type), nil) } catch { return (nil, error.localizedDescription) }
    }
    func act<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async -> T? { await act(name, args).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    func tapToast(_ t: Toast) {
        Watch.mark("換頁：按了提示字的「\(t.action ?? "")」")
        toast = nil
        if let run = t.run { run() } else if let id = t.tap { Task { await act("toastTap", ["id": .int(id)]) } }
    }

    // MARK: 大腦說的話

    @ObservationIgnored private let burst = Burst()
    private struct Nav: Decodable { var how: String, route: String?, tab: String?, params: Args? }
    private struct Said: Decodable { var id: Int, text: String, icon: String?, action: String?, ms: Double? }

    private func heard(_ name: String, _ data: Data) {
        switch name {
        case "changed": Task { await burst.run(paint) }
        case "restart": paths = [:]; parcel = [:]; warmed = [:]; Task { await opened(); await open() }          // 正在開的那一次用的是換之前的資料，等它開完再開一次。先問好放著的也不要了：可能是上一個人的
        case "toast":
            guard !Self.away, let t = try? JSONDecoder().decode(Said.self, from: data) else { return }
            toast = Toast(text: t.text, icon: t.icon ?? "check", action: t.action, tap: t.id, ms: t.ms ?? 2400)
        case "nav":
            guard let n = try? JSONDecoder().decode(Nav.self, from: data) else { return }
            switch n.how {
            case "push": if let r = n.route { go(r, n.params ?? [:]) }
            case "replace": if let r = n.route { swap(Route(r, n.params ?? [:])) }
            case "tab": if let t = n.tab { toTab(t, n.params ?? [:]) }
            case "back": back()
            default: tick += 1
            }
        default: break
        }
    }
    /// 資料變了：顏色、分頁上的數字重拿一次，然後叫每一頁重新問
    private func paint() async {
        if let t = try? await brain.view("theme", as: Theme.Raw.self) { let next = Theme(t); if next != theme { withAnimation(.smooth) { theme = next } } }
        await count()
        tick += 1
    }
}

/// 用電腦打開時帶的參數（自動截圖用）：-screen product -params '{"id":"p046"}' -signed -fresh -open ways
enum Launch {
    static let args = ProcessInfo.processInfo.arguments
    static func value(_ k: String) -> String? { args.firstIndex(of: k).flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } }
    static let screen = value("-screen"), params = value("-params").flatMap { try? JSONDecoder().decode(Args.self, from: Data($0.utf8)) } ?? [:]
    static let fresh = args.contains("-fresh")
    /// 示範版先登入好：-signed 用 LINE，-way google 用 Google
    static let way = value("-way") ?? (args.contains("-signed") ? "line" : nil)
    /// 進來之後先做幾件事（放東西進購物車、換一區…）：-do '[["line",{"line":"women"}]]'
    static let first: [(String, Args)] = (value("-do").flatMap { try? JSONDecoder().decode([[JSON]].self, from: Data($0.utf8)) } ?? []).compactMap { a in a.first?.string.map { ($0, a.count > 1 ? a[1].object ?? [:] : [:]) } }
    /// 看示範資料裡的第幾張單（單號每次都不一樣）
    static let nth = value("-nth").flatMap(Int.init)
    /// 拍會動的畫面：-slow 6＝慢六倍，中途才拍得到
    static let slow = value("-slow").flatMap(Double.init) ?? 1
    /// 測試用：跳出來的那句話（有按鈕的）停幾毫秒。雲端的 Mac 忙起來，五秒鐘什麼都還沒看完
    static let toast = value("-toast").flatMap(Double.init)
    /// 測試用：開好、過幾秒再去這一頁（看換頁那一下）：-then '["checkout",{"line":"jp"}]'
    static let then: (name: String, params: Args)? = value("-then").flatMap { try? JSONDecoder().decode([JSON].self, from: Data($0.utf8)) }.flatMap { a in a.first?.string.map { ($0, a.count > 1 ? a[1].object ?? [:] : [:]) } }
    /// 測試用：自己在商品頁和購物車之間來回這麼多次（Shoot.turns）
    static let turns = value("-turns").flatMap(Int.init) ?? 0
    /// 測試用：商品的照片全部當作讀不到
    static let blind = args.contains("-blind")
}

/// app 裡帶著的資料夾：商品資料、照片、規則
enum Pack {
    nonisolated(unsafe) private static var root = Bundle.main.bundleURL
    static func url(_ name: String) -> URL { root = Bundle.main.bundleURL.appending(path: name, directoryHint: .isDirectory); return root }
    static func file(_ path: String) -> URL { root.appending(path: path) }
}
