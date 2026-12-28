import SwiftUI

/// 商品格子：淡灰底、圓角，商品整個放進去
struct Tile: View {
    let shot: Shot
    var side: CGFloat = 170, pad: CGFloat = 14, round = Round.tile, fill = Color.shelf
    var tall = false                  // 女裝：直的格子，照片放滿
    var body: some View {
        RoundedRectangle(cornerRadius: round, style: .continuous).fill(fill).aspectRatio(tall ? 0.74 : 1, contentMode: .fit)
            .overlay { Pic(shot: shot, size: tall ? side * 1.4 : side, fill: tall, wash: fill, miss: .sheet).padding(shot.cut ? pad : 0) }
            .clipShape(RoundedRectangle(cornerRadius: round, style: .continuous))
    }
}

/// 開商品頁。長按有選單：收藏、分享
struct CardLink<C: View>: View {
    let card: Card
    let spot: String                  // 在畫面上的哪一段（同一個商品可能出現在好幾段，動態才不會認錯）
    @ViewBuilder let content: C
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go(card.route, ["id": .str(card.id)], zoom: "\(spot)/\(card.id)") } label: { content }
            .buttonStyle(.card)
            .contextMenu {
                Button(card.fav ? "取消收藏" : "收藏", systemImage: card.fav ? "heart.slash" : "heart") { Task { await shell.act("fav", ["id": .str(card.id)]) } }
                if !card.series.isEmpty { Button("看這個系列", systemImage: "square.grid.2x2") { shell.toTab("browse", ["q": .str(card.series), "line": .str(card.line)]) } }
            }
            .accessibilityElement(children: .combine)
    }
}

/// 一塊顏色的橫幅：左邊字、右邊商品
struct Panel<C: View>: View {
    let page: String, shot: Shot
    let run: () -> Void
    @ViewBuilder let content: C
    @Environment(Shell.self) private var shell
    var body: some View {
        Button(action: run) {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 6) { content }.frame(maxWidth: .infinity, alignment: .leading)
                Pic(shot: shot, size: 170).frame(width: 128, height: 150)
            }
            .padding(20)
            .background { RoundedRectangle(cornerRadius: Round.sheet, style: .continuous).fill(shell.theme[page].soft) }
        }
        .buttonStyle(.card)
    }
}
