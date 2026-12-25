import SwiftUI

/// 設定：客服、隱私權、登出、刪除帳號；示範版多「看封面」「重設」
struct SettingsPart: View {
    let live: Bool
    @Environment(Shell.self) private var shell
    @State private var line: Ask?
    @State private var reset = false
    var body: some View {
        Part(title: "設定") {
            VStack(spacing: 0) {
                row("客服 LINE", "有問題直接問我們") { line = MeView.ask }
                if !live { Hair(); row("重設示範資料", "全部回到一開始的樣子") { reset = true } }
            }
        }
        .sheet(item: $line) { LineSheet(ask: $0) }
        .confirmationDialog("重設示範資料？", isPresented: $reset, titleVisibility: .visible) {
            Button("重設", role: .destructive) { Task { await shell.act("demoReset"); shell.paths = [:]; await shell.open() } }
            Button("先不要", role: .cancel) {}
        } message: { Text("購物車、訂單、我的商城都會回到一開始的樣子；你選的顏色會留著。") }
    }
    private func row(_ title: String, _ text: String, run: @escaping () -> Void) -> some View { Button(action: run) { ListRow(title: title, text: text) }.buttonStyle(.card) }
}
