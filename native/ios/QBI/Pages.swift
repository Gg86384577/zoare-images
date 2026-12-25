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
            // 面板：打開之前先問好（Desk.open）
            "back": .init(view: "back"), "levels": .init(view: "levels"), "moves": .init(view: "moves"), "step": .init(view: "step"), "doneList": .init(view: "doneList"),
            "adjust": .init(view: "adjust"), "picks": .init(view: "picks"), "skill": .init(view: "skill"), "mic": .init(view: "mic"),
            "bot": .init(view: "bot"), "botEdit": .init(view: "botEdit"), "ai": .init(view: "ai"), "aiEdit": .init(view: "aiEdit"), "chief": .init(view: "chief"),
        ]
    }
    @MainActor @ViewBuilder static func root(_ tab: String) -> some View {
        switch tab {
        case "overview": OverviewView()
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
        default: Soon(name: r.name)
        }
    }
}
/// 排程那一面（接著寫）
struct ScheduleFace: View { var body: some View { Soon(name: "schedule") } }
