import SwiftUI

/// ZOARÉ 商城（給客人用的 app）
@main struct ZoareApp: App {
    @State private var shell: Shell
    @Environment(\.scenePhase) private var phase

    init() {
        // 正式伺服器的網址寫在 Info.plist 的 ZOLive；空的就是示範資料
        let live = (Bundle.main.object(forInfoDictionaryKey: "ZOLive") as? String).flatMap { $0.hasPrefix("https://") ? $0 : nil }
        // 賣不賣會員方案、開團素材包：專案的 ZO_PLANS 寫 YES 才賣。App Store 那邊先不賣（原因在 app/js/data/sells.js）
        let plans = Bundle.main.object(forInfoDictionaryKey: "ZOPlans") as? String == "YES"
        Pages.register()
        Keeper.art = Snaps.all
        Keeper.gap = 4 * 3600          // 客人的訂單一天動不到幾次，商品那一包又比較大：四小時看一次就好
        _shell = State(initialValue: Shell(tabs: ["home", "browse", "mall", "cart", "me"], pack: "shop", theme: .tomato, live: live, plans: plans, secrets: ["zo_t"]))
    }

    var body: some Scene {
        WindowGroup {
            Root().environment(shell)
                .tint(.ink)
                .hant()
                .onOpenURL { url in Task { await shell.link(url) } }
        }
        .onChange(of: phase) { _, now in
            shell.brain.awake(now == .active)
            if now == .background { Keeper.leave(shell) }
        }
        // 登出、換人：小工具上那一份馬上換掉，不要留著上一個人的
        .onChange(of: shell.stage) { _, now in if case .login = now { Task { await Keeper.keep(shell) } } }
        .backgroundTask(.appRefresh(Keeper.look)) { await Keeper.wake() }
    }
}

/// 最外面：還在打開 → 還沒登入（只看得到封面）→ 進來了
struct Root: View {
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var fresh = true                      // 剛打開 app（登出回到登入頁的不算）
    var body: some View {
        ZStack {
            Color.back.ignoresSafeArea()
            // 新的那一頁先放好在底下，舊的那一層自己走開：紙套往下抽開，登入頁淡掉
            switch shell.stage {
            case .opening: Splash().zIndex(2).transition(.asymmetric(insertion: .identity, removal: still ? .opacity : .modifier(active: Pulled(p: 1), identity: Pulled(p: 0)).animation(.timingCurve(0.62, 0.02, 0.2, 1, duration: 0.98))))
            case .login(let o): LoginView(why: o, fresh: fresh).zIndex(1).transition(.asymmetric(insertion: .opacity.animation(.easeOut(duration: 0.25)), removal: .opacity.animation(.easeOut(duration: 0.42))))
            case .inside: Tabs().transition(.asymmetric(insertion: .identity, removal: .opacity.animation(.easeOut(duration: 0.3))))
            }
        }
        .task(id: shell.stage == .opening) { if shell.stage != .opening { try? await Task.sleep(for: .seconds(1.5)); fresh = false } }
        .modifier(Doorway())
        .overlay { FlightView() }
        .overlay(alignment: .bottom) { ToastView().animation(.slap, value: shell.toast) }
        .task {
            if let w = Launch.way { await shell.act("demoLogin", ["way": .str(w)]) }
            await shell.open()
            #if DEBUG && canImport(Darwin)
            defer { Shoot.listen() }
            #endif
            guard shell.stage == .inside else { return }
            for (name, args) in Launch.first { await shell.act(name, args) }
            if let s = Launch.screen {
                shell.old = nil
                var params = Launch.params
                if let n = Launch.nth, let all: Orders = try? await shell.brain.view("orders", ["status": "all"]), all.list.indices.contains(n) { params["id"] = .str(all.list[n].id) }
                shell.go(s, params)
            }
            #if DEBUG && canImport(Darwin)
            shell.merge = Launch.value("-merge").flatMap { try? JSONDecoder().decode(JoinStep.Merge.self, from: Data($0.utf8)) }
            if Launch.turns > 0 { Task { await Shoot.turns(Launch.turns) } }
            if let next = Launch.then { Task { try? await Task.sleep(for: .seconds(3)); shell.go(next.name, next.params) } }
            #endif
        }
    }
}

/// 打開的那一下：外面一層紙套，跟開機畫面同一個顏色，接得起來；畫面好了就往下抽開，裡面是那一櫃貓（登入過的是首頁）。
/// 網路慢、開比較久的時候說一聲，不會像當掉
private struct Splash: View {
    @State private var slow = false
    var body: some View {
        Color("Launch").overlay(alignment: .top) { sleeve }.clipped()
            .overlay { Logo(width: 236).blendMode(.multiply).offset(y: -45) }
            .overlay(alignment: .bottom) { if slow { HStack(spacing: 10) { ProgressView().tint(.ink); Text("還在打開，再等一下").font(.subheadline.weight(.bold)) }.padding(.bottom, 64).transition(.opacity) } }
            .compositingGroup().shadow(color: Color(hex: "#462c14").opacity(0.42), radius: 10, y: -4)
            .ignoresSafeArea()
            .task { try? await Task.sleep(for: .seconds(4)); withAnimation { slow = true } }
    }
    @ViewBuilder private var sleeve: some View { if let i = UIImage(contentsOfFile: Pack.file("media/cats/sleeve.webp").path) { Image(uiImage: i).resizable().scaledToFill() } }
}
/// 往下抽開：整張滑出螢幕
private struct Pulled: ViewModifier {
    let p: CGFloat
    func body(content: Content) -> some View { content.visualEffect { [p] c, g in c.offset(y: p * (g.size.height + 160)) } }
}

/// 五個分頁（大腦說先不放的那一個就不放）。iOS 26 的分頁列是系統的玻璃，往下滑會縮小
struct Tabs: View {
    @Environment(Shell.self) private var shell
    private static let all: [(id: String, name: String, icon: String)] = [("home", "首頁", "house"), ("browse", "逛逛", "book"), ("mall", "我的商城", "storefront"), ("cart", "購物車", "cart"), ("me", "我的", "person")]
    @State private var had = true                      // 上一次看得到分頁列的時候，有沒有「我的商城」
    /// 疊著頁的時候不動分頁：多一個、少一個的那一下，系統會把收好的分頁列又放出來。回到第一頁才換
    private var mall: Bool { shell.tab == "mall" || (shell.path.isEmpty ? shell.badges["mall"] != Shell.hidden : had) }
    private var shown: [(id: String, name: String, icon: String)] { Self.all.filter { $0.id != "mall" || mall } }
    var body: some View {
        TabView(selection: shell.picked) {
            ForEach(shown, id: \.id) { t in
                Stack(tab: t.id).tabItem { Label(t.name, systemImage: t.icon) }.tag(t.id).badge(max(0, shell.badges[t.id] ?? 0))
            }
        }
        .shyTabs(shell.spot)
        .onChange(of: mall, initial: true) { _, now in had = now }
        .onChange(of: shell.badges) { if shell.badges[shell.tab] == Shell.hidden { shell.toTab(shell.home) } }          // 人在那個分頁上的時候它不見了（VIP 到期）：回首頁
        .sensoryFeedback(.selection, trigger: shell.tab)
    }
}
