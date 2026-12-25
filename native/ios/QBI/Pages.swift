import SwiftUI

/// 每一頁的名字 → 畫面。名字跟網頁版的路由一樣，大腦說「去 task」就是這裡的 task
enum Pages {
    /// 每一頁要先問大腦哪一份內容
    @MainActor static func register() {
        let id: (Args) -> Args = { ["id": $0["id"] ?? .null] }
        Shell.alias = { name, p in name == "schedule" ? ("tree", p.merging(["face": "schedule"]) { _, new in new }) : (name, p) }          // 排程是「進度」的另一面
        Shell.pages = [
            "overview": .init(view: "overview") { _ in [:] },
            "inbox": .init(view: "needs") { ["only": $0["only"] ?? "all"] },
            "task": .init(view: "task", args: id),
            "give": .init(view: "give") { _ in [:] },
            "link": .init(view: "link") { ["ai": $0["ai"] ?? ""] },
            "siri": .init(view: "siri") { ["id": $0["id"] ?? "tell", "what": "patrol"] },
            "widgets": .init(view: "glance") { _ in [:] },
            "cset": .init(view: "cset") { _ in [:] },
            "modules": .init(view: "modules") { ["tab": $0["tab"] ?? "works"] },
            "module": .init(view: "module", args: id),
            "projects": .init(view: "projects") { _ in [:] },
            "project": .init(view: "project", args: id),
            "mind": .init(view: "mind") { ["ai": $0["ai"] ?? ""] },
            "usage": .init(view: "usage") { ["month": $0["month"] ?? ""] },
            // 後台：參數要跟那一頁第一次問的一模一樣
            "office": .init(view: "office") { _ in [:] },
            "orders": .init(view: "orders") { OrdersView.ask($0["plat"]?.string ?? "all", $0["stage"]?.string ?? "all", "", $0["only"]?.string ?? "", 0) },
            "order": .init(view: "order") { ["id": $0["id"] ?? "", "was": ""] },
            "pools": .init(view: "pools") { _ in [:] },
            "pool": .init(view: "pool") { ["m": $0["m"] ?? ""] },
            "ship": .init(view: "ship") { _ in [:] },
            "people": .init(view: "people") { PeopleView.ask($0["tab"]?.string ?? "", "", 0) },
            "wishes": .init(view: "wishes") { WishesView.ask($0["tab"]?.string ?? "", 0) },
            "sales": .init(view: "sales") { ["period": $0["period"] ?? ""] },
            "payset": .init(view: "payset") { _ in [:] },
            // 面板：打開之前先問好（Desk.open）
            "back": .init(view: "back"), "levels": .init(view: "levels"), "moves": .init(view: "moves"), "step": .init(view: "step"), "doneList": .init(view: "doneList"),
            "adjust": .init(view: "adjust"), "picks": .init(view: "picks"), "skill": .init(view: "skill"), "mic": .init(view: "mic"),
            "bot": .init(view: "bot"), "botEdit": .init(view: "botEdit"), "ai": .init(view: "ai"), "aiEdit": .init(view: "aiEdit"), "chief": .init(view: "chief"),
            "again": .init(view: "again"), "job": .init(view: "job"), "quad": .init(view: "quad"), "repeat": .init(view: "repeat"), "every": .init(view: "every"),
            "movers": .init(view: "movers"), "noteEdit": .init(view: "noteEdit"), "projectEdit": .init(view: "projectEdit"), "bring": .init(view: "bring"), "carry": .init(view: "carry"), "useTeam": .init(view: "useTeam"), "useLook": .init(view: "useLook"),
            "officeAsk": .init(view: "officeAsk"), "person": .init(view: "person"),
        ]
    }
    @MainActor @ViewBuilder static func root(_ tab: String) -> some View {
        switch tab {
        case "overview": OverviewView()
        case "office": OfficeView()
        case "tree": TreeView()
        case "give": GiveView()
        case "bots": BotsView()
        default: Soon(name: tab)
        }
    }
    /// 疊上去的頁：下面那排分頁先收起來，最下面留給那一頁自己的按鈕
    @MainActor static func page(_ r: Route) -> some View { body(r).toolbar(.hidden, for: .tabBar) }
    @MainActor @ViewBuilder private static func body(_ r: Route) -> some View {
        switch r.name {
        case "inbox": NeedsView(only: r.params["only"]?.string ?? "all")
        case "task": TaskView(id: r.params["id"]?.string ?? "")
        case "link": LinkView(ai: r.params["ai"]?.string ?? "")
        case "siri": SiriView(at: r.params["id"]?.string ?? "tell")
        case "widgets": WidgetsView(at: r.params["at"]?.string ?? "")
        case "cset": SettingsView()
        case "modules": ModulesView(first: r.params["tab"]?.string ?? "works")
        case "module": ModuleView(id: r.params["id"]?.string ?? "")
        case "projects": ProjectsView()
        case "project": ProjectView(id: r.params["id"]?.string ?? "")
        case "mind": MindView(ai: r.params["ai"]?.string ?? "")
        case "usage": UsageView(month: r.params["month"]?.string ?? "", ai: r.params["ai"]?.string ?? "")
        case "orders": OrdersView(plat: r.params["plat"]?.string ?? "all", stage: r.params["stage"]?.string ?? "all", only: r.params["only"]?.string ?? "")
        case "order": OrderView(id: r.params["id"]?.string ?? "")
        case "pools": PoolsView(at: r.params["at"]?.string ?? "")
        case "pool": PoolView(m: r.params["m"]?.string ?? "")
        case "ship": ShipView(at: r.params["at"]?.string ?? "")
        case "people": PeopleView(tab: r.params["tab"]?.string ?? "")
        case "wishes": WishesView(tab: r.params["tab"]?.string ?? "")
        case "sales": SalesView(period: r.params["period"]?.string ?? "")
        case "payset": PaySetView()
        default: Soon(name: r.name)
        }
    }
}
