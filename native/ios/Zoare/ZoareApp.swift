import SwiftUI

/// ZOARÉ 商城（給客人用的 app）
@main struct ZoareApp: App {
    @State private var shell: Shell
    @Environment(\.scenePhase) private var phase

    init() {
        // 正式伺服器的網址寫在 Info.plist 的 ZOLive；空的就是示範資料
        let live = (Bundle.main.object(forInfoDictionaryKey: "ZOLive") as? String).flatMap { $0.hasPrefix("https://") ? $0 : nil }
        Pages.register()
        Keeper.art = Snaps.all
        Keeper.gap = 4 * 3600          // 客人的訂單一天動不到幾次，商品那一包又比較大：四小時看一次就好
        _shell = State(initialValue: Shell(tabs: ["home", "browse", "mall", "cart", "me"], pack: "shop", theme: .tomato, live: live, secrets: ["zo_t"]))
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
    var body: some View {
        ZStack {
            Color.paper.ignoresSafeArea()
            switch shell.stage {
            case .opening: Splash()
            case .login(let o): LoginView(why: o).transition(.opacity)
            case .inside: Tabs().transition(.opacity.combined(with: .scale(scale: 1.02)))
            }
        }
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
            #endif
        }
    }
}

/// 打開的那一下：跟登入封面同一個顏色、同一個位置的 logo，接得起來。網路慢、開比較久的時候說一聲，不會像當掉
private struct Splash: View {
    @Environment(Shell.self) private var shell
    @State private var slow = false
    var body: some View {
        shell.theme.cover.soft.ignoresSafeArea().overlay { Logo(width: 150) }
            .overlay(alignment: .bottom) { if slow { HStack(spacing: 10) { ProgressView().tint(.ink); Text("還在打開，再等一下").font(.subheadline.weight(.bold)) }.padding(.bottom, 64).transition(.opacity) } }
            .task { try? await Task.sleep(for: .seconds(4)); withAnimation { slow = true } }
    }
}

/// 五個分頁。iOS 26 的分頁列是系統的玻璃，往下滑會縮小
struct Tabs: View {
    @Environment(Shell.self) private var shell
    private static let all: [(id: String, name: String, icon: String)] = [("home", "首頁", "house"), ("browse", "逛逛", "square.grid.2x2"), ("mall", "我的商城", "storefront"), ("cart", "購物車", "cart"), ("me", "我的", "person")]
    var body: some View {
        TabView(selection: shell.picked) {
            ForEach(Self.all, id: \.id) { t in
                Stack(tab: t.id).tabItem { Label(t.name, systemImage: t.icon) }.tag(t.id).badge(shell.badges[t.id] ?? 0)
            }
        }
        .shyTabs()
        .sensoryFeedback(.selection, trigger: shell.tab)
    }
}
