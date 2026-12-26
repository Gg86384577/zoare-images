import SwiftUI

/// QBI bot｜自動化平台（老闆自己用的 app）：交代事情、看 bot 做到哪、處理後台的訂單
@main struct QBIApp: App {
    @State private var shell: Shell
    @State private var desk = Desk()
    @State private var talk = Talk()
    @Environment(\.scenePhase) private var phase

    init() {
        // 正式伺服器的網址寫在 Info.plist 的 ZOLive；空的就是示範資料
        let live = (Bundle.main.object(forInfoDictionaryKey: "ZOLive") as? String).flatMap { $0.hasPrefix("https://") ? $0 : nil }
        Pages.register()
        Keeper.art = Portrait.all
        _shell = State(initialValue: Shell(tabs: ["overview", "office", "tree", "bots", "give"], pack: "desk", theme: .jade, live: live, secrets: ["zo_admin"]))
    }

    var body: some Scene {
        WindowGroup { Root().environment(shell).environment(desk).environment(talk).tint(.ink).hant().onOpenURL { Pocket.link($0) } }
            .onChange(of: phase) { _, now in
                shell.brain.awake(now == .active)
                if now == .background { Keeper.leave(shell) }
            }
            .backgroundTask(.appRefresh(Keeper.look)) { await Keeper.wake() }
    }
}

/// 最外面：還在打開 → 進來了。打不開（檔案壞了、沒網路）就說一聲，給一顆「再試一次」
struct Root: View {
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.scenePhase) private var phase
    @State private var soon = false
    /// 對 Siri 說的話先收在口袋裡，打開之後一句一句給他看。別的面板開著就先等，關掉了再說
    private func next() {
        guard shell.stage == .inside, phase == .active, !soon else { return }
        if let p = desk.panel {
            if case .voice = p, Pocket.errand == .spot(.talk) { Pocket.errand = nil; NotificationCenter.default.post(name: Pocket.listen, object: nil) }          // 用講的那一張本來就開著：接著聽
            else if case .voice = p, Pocket.errand == .quiet { Pocket.errand = nil }          // 別人的連結要打開的就是這一張：已經開著，不動它
            else if Pocket.errand != nil, loose(p) { desk.panel = nil }          // 收起來也不會弄丟什麼的面板：先收，再去小工具按的那裡
            return
        }
        if let x = Pocket.errand { Pocket.errand = nil; if run(x) { return } }
        guard !Pocket.waiting.isEmpty else { return }
        soon = true
        Task {
            try? await Task.sleep(for: .milliseconds(450))
            soon = false
            let all = Pocket.waiting
            guard phase == .active, desk.panel == nil, let one = all.first else { return }
            Pocket.reading = true
            desk.open(.voice(one.words, one.locked ? "locked" : "siri", all.count - 1))
        }
    }
    /// 收起來也不會弄丟東西嗎：只是在看的可以；用講的那一張，沒有說到一半、等你點頭的話才可以
    private func loose(_ p: Panel) -> Bool {
        if Pocket.reading || desk.picking > 0 { return false }
        if case .voice = p { return Pocket.voice?.loose ?? true }
        return !p.holds
    }
    /// 小工具、控制中心、Siri 要打開的那個地方。回 true＝已經開了一張面板，收著的話等一下再說
    private func run(_ x: Pocket.Errand) -> Bool {
        switch x {
        case .spot(.talk): desk.open(.voice("", "", 0)); return true
        case .quiet: desk.open(.voice("", "link", 0)); return true
        case .spot(.inbox): show("inbox")
        case .spot(.tree): shell.toTab("tree")
        case .spot(.chores): shell.toTab("tree", ["face": "schedule", "view": "recur"])
        case .task(let id): if shell.path.last?.name != "task" || shell.path.last?.params["id"]?.string != id { shell.go("task", ["id": .str(id)]) }
        case .page(let name): show(name)
        case .chore(let c): Task { if await shell.act("everyNow", ["id": .str(c.rawValue)], as: Bool.self) == false { shell.say("這件不在「每天做的事」裡", icon: "alert") } }
        }
        return false
    }
    private func show(_ name: String) { if shell.path.last?.name != name { shell.go(name) } }

    var body: some View {
        @Bindable var desk = desk
        ZStack {
            Color.paper.ignoresSafeArea()
            switch shell.stage {
            case .opening: Splash()
            case .login(let o): Trouble(text: o.offline.isEmpty ? "現在打不開，請再試一次。" : o.offline) { Task { await shell.open() } }.transition(.opacity)
            case .inside: Tabs().transition(.opacity.combined(with: .scale(scale: 1.02)))
            }
        }
        .overlay { BotFlights() }
        .sheet(item: $desk.panel, onDismiss: { Pocket.seen(); next() }) { PanelView(panel: $0) }
        .onReceive(NotificationCenter.default.publisher(for: Pocket.arrived)) { _ in next() }
        .onChange(of: phase) { _, now in if now == .active { next() } }
        .onChange(of: shell.stage) { _, now in if now == .inside { next() } }
        .onChange(of: desk.picking) { _, now in if now == 0 { next() } }          // 「換角色」關掉了：剛剛按的小工具在等它
        .overlay(alignment: .bottom) { ToastView().animation(.slap, value: shell.toast) }
        .task {
            await shell.ready()          // Siri 剛剛已經在背後打開過的，不會再開一次
            #if DEBUG && canImport(Darwin)
            defer { Shoot.listen() }
            #endif
            guard shell.stage == .inside else { return }
            /// 剛交代的那件事是哪一件（拍 bot 跳出去的畫面用）
            struct Did: Decodable { struct Go: Decodable { var task: String? }; var go: Go? }
            var born: String?
            for (name, args) in Launch.first { if let d = await shell.act(name, args), let did = try? JSONDecoder().decode(Did.self, from: d) { born = did.go?.task ?? born } }
            #if DEBUG && canImport(Darwin)
            // 示範資料每次的代號都不一樣，拍照時用「第幾件」找：-need 0（等你處理的第幾件）、-job 0（在做的第幾件）
            struct Asks: Decodable { struct One: Decodable { var key: String, task: String }; var list: [One] }
            struct Over: Decodable { struct Moving: Decodable { struct Row: Decodable { var id: String }; var rows: [Row] }; var moving: Moving }
            var params = Launch.params
            if let n = Launch.value("-need").flatMap(Int.init), let got = try? await shell.brain.view("needs", as: Asks.self), got.list.indices.contains(n) { params["id"] = .str(got.list[n].task); params["key"] = .str(got.list[n].key) }
            if let n = Launch.value("-job").flatMap(Int.init), let got = try? await shell.brain.view("overview", as: Over.self), got.moving.rows.indices.contains(n) { params["id"] = .str(got.moving.rows[n].id) }
            if let born, Launch.value("-launch") != nil { params["launch"] = .str(born) }
            // 後台：-order ship（那一步的第一張單；daigou/coming＝只看代購的）、-pool 0（第幾組湊單）
            if Launch.args.contains(where: { ["-order", "-pool", "-press"].contains($0) }) || Launch.value("-panel") == "office" { for _ in 0..<30 { if let got = try? await shell.brain.view("office", as: OfficeBox.self), got.d != nil { break }; try? await Task.sleep(for: .milliseconds(120)) } }
            if let s = Launch.value("-order") { let x = s.split(separator: "/").map(String.init); if let got = try? await shell.brain.view("orders", OrdersView.ask(x.count > 1 ? x[0] : "all", x.last ?? "all", "", "", 0), as: OrdersBox.self), let one = got.d?.rows.first { params["id"] = .str(one.id) } }
            if let n = Launch.value("-pool").flatMap(Int.init), let got = try? await shell.brain.view("pools", as: PoolsBox.self), let all = got.d?.parts.flatMap(\.rows), all.indices.contains(n) { params["m"] = .str(all[n].m) }
            if let s = Launch.screen { shell.go(s, params) }
            // -press paid：這一頁第一顆會打開那張面板的按鈕
            if let k = Launch.value("-press"), let s = Launch.screen, let page = Shell.pages[s], let d = try? await shell.brain.view(page.view, page.args(params)), let x = (try? JSONDecoder().decode(JSON.self, from: d))?.press(k) { try? await Task.sleep(for: .milliseconds(500)); desk.press(x, shell) }
            if let p = Launch.value("-panel") { try? await Task.sleep(for: .milliseconds(500)); if let go = Panel(p, params) { desk.open(go) } }
            if let ms = Launch.value("-hold").flatMap(Int.init) { try? await Task.sleep(for: .milliseconds(ms)) }          // 會動的畫面：等它演完再拍
            #endif
        }
    }
}

#if DEBUG
private extension JSON {
    /// 這一份裡第一顆會打開 kind 那張面板的按鈕（拍照用）
    func press(_ kind: String) -> Press? {
        switch self {
        case .dict(let d):
            if d["ask"]?.string == kind, let data = try? JSONEncoder().encode(self) { return try? JSONDecoder().decode(Press.self, from: data) }
            for k in d.keys.sorted() { if let x = d[k]?.press(kind) { return x } }
            return nil
        case .list(let all): for v in all { if let x = v.press(kind) { return x } }; return nil
        default: return nil
        }
    }
}
#endif

/// 打開的那一下：跟主畫面圖示同一個綠色。開比較久的時候說一聲，不會像當掉
private struct Splash: View {
    @Environment(Shell.self) private var shell
    @State private var slow = false
    var body: some View {
        shell.theme.cover.soft.ignoresSafeArea().overlay { Wordmark(size: 40) }
            .overlay(alignment: .bottom) { if slow { HStack(spacing: 10) { ProgressView().tint(.ink); Text("還在打開，再等一下").font(.subheadline.weight(.bold)) }.padding(.bottom, 64).transition(.opacity) } }
            .task { try? await Task.sleep(for: .seconds(4)); withAnimation { slow = true } }
    }
}
struct Wordmark: View { var size: CGFloat = 23; var body: some View { Text(verbatim: "QBI bot").font(.ming(size)).fixedSize().accessibilityAddTraits(.isHeader) } }

/// 下面那一排。「交代」是最常按的：iOS 26 會變成右邊單獨一顆圓的
struct Tabs: View {
    @Environment(Shell.self) private var shell
    private struct One { let id: String, name: String, icon: String }
    private static let four = [One(id: "overview", name: "總覽", icon: "gauge.with.dots.needle.50percent"), One(id: "office", name: "後台", icon: "storefront"), One(id: "tree", name: "進度", icon: "point.3.connected.trianglepath.dotted"), One(id: "bots", name: "bot", icon: "face.smiling")]
    var body: some View {
        Group { if #available(iOS 18, *) { new } else { old } }.shyTabs(shell.spot).sensoryFeedback(.selection, trigger: shell.tab)
    }
    private func count(_ id: String) -> Int { shell.badges[id] ?? 0 }

    @available(iOS 18, *) private var new: some View {
        TabView(selection: shell.picked) {
            Tab(Self.four[0].name, systemImage: Self.four[0].icon, value: Self.four[0].id) { Stack(tab: Self.four[0].id) }.badge(count("overview"))
            Tab(Self.four[1].name, systemImage: Self.four[1].icon, value: Self.four[1].id) { Stack(tab: Self.four[1].id) }.badge(count("office"))
            Tab(Self.four[2].name, systemImage: Self.four[2].icon, value: Self.four[2].id) { Stack(tab: Self.four[2].id) }
            Tab(Self.four[3].name, systemImage: Self.four[3].icon, value: Self.four[3].id) { Stack(tab: Self.four[3].id) }
            Tab("交代", systemImage: "plus", value: "give", role: .search) { Stack(tab: "give") }
        }
    }
    private var old: some View {
        TabView(selection: shell.picked) {
            ForEach(Self.four.prefix(2), id: \.id) { t in Stack(tab: t.id).tabItem { Label(t.name, systemImage: t.icon) }.tag(t.id).badge(count(t.id)) }
            Stack(tab: "give").tabItem { Label("交代", systemImage: "plus.circle.fill") }.tag("give")
            ForEach(Self.four.suffix(2), id: \.id) { t in Stack(tab: t.id).tabItem { Label(t.name, systemImage: t.icon) }.tag(t.id) }
        }
    }
}
