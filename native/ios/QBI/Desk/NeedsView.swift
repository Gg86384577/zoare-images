import SwiftUI

/// 等你處理：要你同意的、卡住的，一件一張卡片
struct NeedsView: View {
    @State var only: String
    private struct Page: Decodable, Equatable { var only: String, tiles: [Three], sub: String, list: [Need], tip: Bool, empty: String, chief: Face, sum: String, go: String, name: String }
    @Environment(Shell.self) private var shell
    init(only: String) { _only = State(initialValue: only) }

    var body: some View {
        Load("needs", ["only": .str(only)]) { (p: Page) in
            Framed(title: "等你處理", page: "cover") { past in
                Text("等你處理").font(.ming(35, .largeTitle)).headline(past)
                Text(p.sub).font(.subheadline).foregroundStyle(Color.ink3).padding(.top, 6).fixedSize(horizontal: false, vertical: true)
                if (p.tiles.first?.n ?? 0) > 0 { ThreeBox(list: p.tiles, at: p.only, off: true) { only = $0 }.padding(.top, 18) }
            } rest: {
                if p.list.isEmpty { quiet(p) }
                else {
                    VStack(spacing: 12) {
                        ForEach(p.list) { n in NeedCard(n: n, full: true).transition(.asymmetric(insertion: .opacity.combined(with: .scale(scale: 0.96)), removal: .move(edge: .trailing).combined(with: .opacity))) }
                    }
                    if p.tip { tip }
                }
            }
            .dock { if !p.go.isEmpty { bar(p) } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func quiet(_ p: Page) -> some View {
        VStack(spacing: 14) {
            BotFace(p.chief, size: 112)
            Text("都處理完了").font(.ming(26))
            Text(p.empty).font(.subheadline).foregroundStyle(Color.ink2).multilineTextAlignment(.center)
            Button("看樹狀圖") { shell.toTab("tree") }.buttonStyle(.ink).padding(.top, 6)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 40)
    }
    private var tip: some View {
        TapBox { shell.go("cset") } content: {
            HStack(spacing: 13) { Image(systemName: "bolt.fill").font(.system(size: 17, weight: .semibold)); VStack(alignment: .leading, spacing: 3) { Text("不想一件一件按？").font(.ming(17, .headline)); Text("到設定打開「自動執行」，全部直接做").font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading); Spacer(minLength: 0); Chev() }
        }
    }
    private func bar(_ p: Page) -> some View {
        HStack(spacing: 14) {
            Text(p.sum).font(.note).foregroundStyle(Color.ink3).frame(maxWidth: .infinity, alignment: .leading)
            Button(p.go) { Task { await shell.act("agreeAll") } }.buttonStyle(.ink)
        }
        .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
    }
}
