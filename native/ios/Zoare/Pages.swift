import SwiftUI

/// 每一頁的名字 → 畫面。名字跟網頁版的路由一樣，大腦說「去 order」就是這裡的 order
enum Pages {
    /// 每一頁要先問大腦哪一份內容
    @MainActor static func register() {
        Shell.pages = [
            "home": .init(view: "home"),
            "product": .init(view: "product") { ["id": $0["id"] ?? .null, "qty": 0, "small": false] },
        ]
    }
    @MainActor @ViewBuilder static func root(_ tab: String) -> some View {
        switch tab {
        case "home": HomeView()
        case "browse": BrowseView()
        default: Soon(name: tab)
        }
    }
    @MainActor @ViewBuilder static func page(_ r: Route) -> some View {
        switch r.name {
        case "product": ProductView(id: r.params["id"]?.string ?? "")
        default: Soon(name: r.name)
        }
    }
}

/// 還沒搬過來的頁
struct Soon: View {
    let name: String
    var body: some View { ContentUnavailableView("這一頁還在搬", systemImage: "shippingbox", description: Text("正在改成手機原生的畫面")) }
}
