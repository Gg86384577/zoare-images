import SwiftUI

/// ZOARÉ 商城（給客人用的 app）
@main struct ZoareApp: App {
    @State private var shell: Shell
    @Environment(\.scenePhase) private var phase

    init() {
        // 正式伺服器的網址寫在 Info.plist 的 ZOLive；空的就是示範資料
        let live = (Bundle.main.object(forInfoDictionaryKey: "ZOLive") as? String).flatMap { $0.hasPrefix("https://") ? $0 : nil }
        Pages.register()
        _shell = State(initialValue: Shell(home: "home", pack: "shop", live: live, secrets: ["zo_t"]))
    }

    var body: some Scene {
        WindowGroup {
            Root().environment(shell)
                .tint(.ink)
                .hant()
                .onOpenURL { url in Task { await shell.link(url) } }
        }
        .onChange(of: phase) { _, now in shell.brain.awake(now == .active) }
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

/// logo 一定用圖檔，不重打
struct Logo: View {
    var width: CGFloat = 104
    var body: some View {
        Group { if let i = UIImage(contentsOfFile: Pack.file("media/logo-cat.png").path) { Image(uiImage: i).resizable().scaledToFit() } }
            .frame(width: width).accessibilityElement().accessibilityLabel("ZOARÉ").accessibilityAddTraits(.isImage)
    }
}

/// 五個分頁。iOS 26 的分頁列是系統的玻璃，往下滑會縮小
struct Tabs: View {
    @Environment(Shell.self) private var shell
    private static let all: [(id: String, name: String, icon: String)] = [("home", "首頁", "house"), ("browse", "逛逛", "square.grid.2x2"), ("mall", "我的商城", "storefront"), ("cart", "購物車", "cart"), ("me", "我的", "person")]
    var body: some View {
        @Bindable var shell = shell
        TabView(selection: Binding(get: { shell.tab }, set: { next in
            if next == shell.tab { shell.paths[next] = [] }          // 再點一次同一個分頁：回到第一頁
            shell.tab = next
            shell.tellPlace()
        })) {
            ForEach(Self.all, id: \.id) { t in
                Stack(tab: t.id).tabItem { Label(t.name, systemImage: t.icon) }.tag(t.id).badge(shell.badges[t.id] ?? 0)
            }
        }
        .shyTabs()
        .sensoryFeedback(.selection, trigger: shell.tab)
    }
}

/// 一個分頁裡面疊起來的頁
private struct Stack: View {
    let tab: String
    @Environment(Shell.self) private var shell
    @Namespace private var zoom
    var body: some View {
        NavigationStack(path: Binding(get: { shell.paths[tab] ?? [] }, set: { shell.paths[tab] = $0; shell.tellPlace() })) {
            Pages.root(tab).hant().navigationDestination(for: Route.self) { r in Pages.page(r).hant().zoomTo(r.zoom).environment(\.zoom, zoom) }
        }
        .environment(\.zoom, zoom)
    }
}
