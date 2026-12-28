import SwiftUI

/// 每一頁的名字 → 畫面。名字跟網頁版的路由一樣，大腦說「去 order」就是這裡的 order
enum Pages {
    /// 每一頁要先問大腦哪一份內容
    @MainActor static func register() {
        let id: (Args) -> Args = { ["id": $0["id"] ?? .null] }
        Shell.forms = ["checkout", "formula", "listing", "plusone", "mallset", "decorate", "ownitem"]          // 整頁都在填的。許願、訂單的後五碼，真的打了字才算（那兩頁自己用 drafting 說）
        Shell.pages = [
            "cover": .init(view: "cover"),
            "home": .init(view: "home"),
            "product": .init(view: "product") { ["id": $0["id"] ?? .null, "qty": 0, "small": false] },
            "dproduct": .init(view: "dproduct") { ["id": $0["id"] ?? .null, "mode": "", "picks": [:], "fresh": true] },
            "wproduct": .init(view: "wproduct") { ["id": $0["id"] ?? .null, "picks": [], "w": 350] },
            "checkout": .init(view: "checkout") { ["line": $0["line"] ?? ""] },
            "paid": .init(view: "paid", args: id),
            "orders": .init(view: "orders") { ["status": $0["status"] ?? "all"] },
            "order": .init(view: "order", args: id),
            "pools": .init(view: "pools") { _ in [:] },
            "member": .init(view: "member") { _ in [:] },
            "wish": .init(view: "wish") { ["zone": $0["zone"] ?? ""] },
            "help": .init(view: "help") { _ in [:] },
            "widgets": .init(view: "glance") { _ in [:] },
            "storefront": .init(view: "storefront", also: ["lock"]) { _ in ["w": 390, "cat": "", "q": ""] },
            "library": .init(view: "library", also: ["lock"]) { ["zone": $0["zone"] ?? "zoare", "platform": ""] },
            "formulas": .init(view: "formulas", also: ["lock"]) { _ in ["cost": 300] },
            "formula": .init(view: "formula", also: ["lock"]) { ["id": $0["id"] ?? "new", "mode": "", "round": "", "vals": [:]] },
            "listing": .init(view: "listing", also: ["lock"]) { ["id": $0["id"] ?? .null, "at": ""] },
            "plusone": .init(view: "plusone", also: ["lock"]) { _ in ["ways": [:]] },
            "mallset": .init(view: "mallset", also: ["lock"]) { _ in [:] },
            "decorate": .init(view: "decorate", also: ["lock", "decoFace"]) { ["tab": $0["tab"] ?? "style"] },
            "ownitem": .init(view: "ownForm", also: ["lock"]) { ["id": $0["id"] ?? ""] },
        ]
    }
    @MainActor @ViewBuilder static func root(_ tab: String) -> some View {
        switch tab {
        case "home": HomeView()
        case "browse": BrowseView()
        case "mall": MallView()
        case "cart": CartView()
        case "me": MeView()
        default: Soon(name: tab)
        }
    }
    /// 疊上去的頁：下面那排分頁先收起來（跟網頁版一樣），最下面留給那一頁自己的按鈕
    @MainActor @ViewBuilder static func page(_ r: Route) -> some View {
        #if DEBUG
        if Launch.value("-turns") == "old" { body(r).modifier(OldTabs()) } else { body(r).toolbar(.hidden, for: .tabBar) }
        #else
        body(r).toolbar(.hidden, for: .tabBar)
        #endif
    }
    @MainActor @ViewBuilder private static func body(_ r: Route) -> some View {
        let id = r.params["id"]?.string ?? ""
        switch r.name {
        case "product": ProductView(id: id)
        case "dproduct": ProxyView(id: id)
        case "wproduct": LookView(id: id)
        case "checkout": CheckoutView(line: r.params["line"]?.string ?? "", why: r.params["why"]?.string)
        case "paid": PaidView(id: id, notice: r.params["notice"]?.string ?? "")
        case "orders": OrdersView(notice: r.params["notice"]?.string ?? "", left: r.params["left"]?.isTrue ?? false, status: r.params["status"]?.string ?? "all")
        case "order": OrderView(id: id)
        case "pools": PoolsView()
        case "member": MemberView()
        case "wish": WishView(zone: r.params["zone"]?.string ?? "", tab: r.params["tab"]?.string ?? "ask")
        case "help": HelpView()
        case "widgets": WidgetsView(at: r.params["at"]?.string ?? "")
        case "storefront": MallOnly { StorefrontView(p: r.params["p"]?.string ?? "", shares: r.params["share"]?.isTrue ?? false) }
        case "library": MallOnly { LibraryView(zone: r.params["zone"]?.string ?? "zoare") }
        case "formulas": MallOnly { FormulasView() }
        case "formula": MallOnly { FormulaView(id: id.isEmpty ? "new" : id) }
        case "listing": MallOnly { ListingView(id: id) }
        case "plusone": MallOnly { PlusView(by: r.params["by"]?.string ?? "") }
        case "mallset": MallOnly { MallsetView() }
        case "decorate": MallOnly { DecorateView(tab: r.params["tab"]?.string ?? "") }
        case "ownitem": MallOnly { OwnItemView(id: id) }
        default: Soon(name: r.name)
        }
    }
}

#if DEBUG
/// 上一版收分頁列的寫法，只給「換分頁」的檢查用（LiveRun 的 turns）：看畫面停住是不是它造成的
private struct OldTabs: ViewModifier {
    @Environment(Shell.self) private var shell
    @State private var again = false
    func body(content: Content) -> some View {
        content.toolbar(again ? .visible : .hidden, for: .tabBar)
            .onChange(of: shell.badges["mall"] == Shell.hidden) { again = true; Task { try? await Task.sleep(for: .milliseconds(80)); again = false } }
    }
}
#endif
