import SwiftUI

// 兩個 app 一樣的外框：分頁裡面怎麼疊、點分頁會怎樣

/// 一個分頁裡面疊起來的頁。Pages 是每個 app 自己的那一張表：名字 → 畫面
struct Stack: View {
    let tab: String
    @Environment(Shell.self) private var shell
    @Namespace private var zoom
    var body: some View {
        NavigationStack(path: Binding(get: { shell.paths[tab] ?? [] }, set: { shell.paths[tab] = $0; shell.tellPlace() })) {
            Pages.root(tab).hant().navigationDestination(for: Route.self) { r in Pages.page(r).hant().zoomTo(r.zoom).environment(\.zoom, zoom).environment(\.place, r.place(in: tab)) }
        }
        .environment(\.zoom, zoom)
    }
}
extension Shell {
    /// 下面那排分頁選到哪。再點一次同一個：回到那一區的第一頁
    var picked: Binding<String> {
        Binding(get: { self.tab }, set: { next in
            if next == self.tab { self.paths[next] = [] }
            self.tab = next
            self.tellPlace()
        })
    }
    /// 人在哪一個分頁、是不是在那一區的第一頁（分頁列什麼時候要攤開）
    var spot: String { "\(tab) \((paths[tab] ?? []).isEmpty)" }
}

/// 還沒搬過來的頁
struct Soon: View {
    let name: String
    var body: some View { ContentUnavailableView("這一頁還在搬", systemImage: "shippingbox", description: Text("正在改成手機原生的畫面")) }
}
