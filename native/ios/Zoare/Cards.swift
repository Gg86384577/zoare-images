import SwiftUI

/// 商品格子：淡灰底、圓角，商品整個放進去
struct Tile: View {
    let shot: Shot
    var side: CGFloat = 170, pad: CGFloat = 14, round = Round.tile, fill = Color.shelf
    var tall = false                  // 女裝：直的格子，照片放滿
    var body: some View {
        RoundedRectangle(cornerRadius: round, style: .continuous).fill(fill).aspectRatio(tall ? 0.74 : 1, contentMode: .fit)
            .overlay { Pic(shot: shot, size: tall ? side * 1.4 : side, fill: tall).padding(shot.cut ? pad : 0) }
            .clipShape(RoundedRectangle(cornerRadius: round, style: .continuous))
    }
}

/// 價格那一塊：有標價的寫數字，沒有的寫字
struct CostView: View {
    let cost: Cost
    var size: CGFloat = 30
    var body: some View {
        if let n = cost.n { Price(n: n, size: size, vip: cost.vip) } else { Text(cost.words ?? "").font(.ming(size * 0.62)).frame(minHeight: size) }
    }
}
/// 第二行：幾個起，或倒數
struct MetaView: View {
    let meta: String?, end: Double?
    var body: some View { Group { if let end { Countdown(end: end) } else if let meta { Text(meta) } }.font(.caption).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.85) }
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
                Button("看這個系列", systemImage: "square.grid.2x2") { shell.toTab("browse", ["q": .str(card.series), "line": .str(card.line)]) }
            }
            .accessibilityElement(children: .combine)
    }
}

/// 兩欄用的商品卡
struct CardView: View {
    let card: Card
    let spot: String
    var body: some View {
        CardLink(card: card, spot: spot) {
            VStack(alignment: .leading, spacing: 0) {
                Tile(shot: card.shot, tall: card.line == "women").zoomFrom("\(spot)/\(card.id)")
                    .overlay(alignment: .topTrailing) { if card.fav { Image(systemName: "heart.fill").font(.system(size: 13, weight: .bold)).padding(10) } }
                    .overlay(alignment: .bottomLeading) { if let size = card.size { SizeMark(text: size).padding(8) } }
                CostView(cost: card.price).padding(.top, 10)
                Text(card.name).font(.subheadline).lineLimit(2).multilineTextAlignment(.leading).padding(.top, 3)
                HStack(spacing: 7) { Badge(mark: card.badge); MetaView(meta: card.meta, end: card.end) }.padding(.top, 7)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

/// 照片角落的小標：高 12 cm、S–XL
struct SizeMark: View {
    let text: String
    var body: some View { Text(text).font(.slim(12)).padding(.horizontal, 8).padding(.vertical, 4).background { Capsule().fill(.white.opacity(0.9)) } }
}

/// 兩欄
struct CardGrid: View {
    let cards: [Card], spot: String
    static let cols = [GridItem(.flexible(), spacing: 14, alignment: .top), GridItem(.flexible(), spacing: 14, alignment: .top)]
    var body: some View { LazyVGrid(columns: Self.cols, alignment: .leading, spacing: 26) { ForEach(cards) { CardView(card: $0, spot: spot) } } }
}

/// 橫著滑的一排小卡
struct CardShelf: View {
    let cards: [Card], spot: String
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(alignment: .top, spacing: 12) {
                ForEach(cards) { c in
                    CardLink(card: c, spot: spot) {
                        VStack(alignment: .leading, spacing: 0) {
                            Tile(shot: c.shot, side: 138, pad: 12).zoomFrom("\(spot)/\(c.id)")
                            CostView(cost: c.price, size: 24).padding(.top, 8)
                            Text(c.name).font(.note).lineLimit(2).multilineTextAlignment(.leading).padding(.top, 2)
                            Badge(mark: c.badge).padding(.top, 7)
                        }
                        .frame(width: 138, alignment: .leading)
                    }
                    .scrollTransition(.interactive, axis: .horizontal) { v, p in v.opacity(p.isIdentity ? 1 : 0.6).scaleEffect(p.isIdentity ? 1 : 0.94) }
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
    }
}

/// 三區：IP批發｜女裝批發｜各國代購。選到的那一個跟下面那塊顏色連在一起，像資料夾的標籤
struct LineTabs: View {
    let lines: [LineTab], at: String
    var joined = true                 // true＝跟下面的色塊連在一起；false＝黏在最上面時，是一顆膠囊
    let pick: (String) -> Void
    @Environment(Shell.self) private var shell
    @Namespace private var space
    var body: some View {
        HStack(spacing: 0) {
            ForEach(lines) { l in
                let on = l.id == at
                Button { pick(l.id) } label: {
                    Text(l.name).font(.ming(18, .headline)).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, minHeight: 48)
                        .foregroundStyle(on ? Color.ink : .ink2)
                        .background {
                            if on {
                                Group { if joined { Folder(foot: 14) } else { RoundedRectangle(cornerRadius: 15, style: .continuous).inset(by: 2) } }
                                    .foregroundStyle(shell.theme[l.pg].soft).matchedGeometryEffect(id: "on", in: space)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .animation(.glide, value: at).sensoryFeedback(.selection, trigger: at)
    }
}
/// 資料夾標籤：上面兩個圓角，下面往外彎出去接色塊
struct Folder: Shape {
    var foot: CGFloat = 14, round: CGFloat = 16
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX - foot, y: r.maxY))
        p.addQuadCurve(to: CGPoint(x: r.minX, y: r.maxY - foot), control: CGPoint(x: r.minX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + round))
        p.addQuadCurve(to: CGPoint(x: r.minX + round, y: r.minY), control: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX - round, y: r.minY))
        p.addQuadCurve(to: CGPoint(x: r.maxX, y: r.minY + round), control: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - foot))
        p.addQuadCurve(to: CGPoint(x: r.maxX + foot, y: r.maxY), control: CGPoint(x: r.maxX, y: r.maxY))
        p.closeSubpath()
        return p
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
/// 「進去挑 >」這種放在橫幅裡的字
struct GoText: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View { HStack(spacing: 4) { Text(text); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.subheadline.weight(.bold)) }
}
/// 有箭頭的一列（狀態、會員、說明）
struct GoRow: View {
    let text: String
    var dot: Color?
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 10) {
                if let dot { Circle().fill(dot).frame(width: 10, height: 10) }
                Text(text).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                Spacer(minLength: 6)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2)
            }
            .padding(.horizontal, 15).padding(.vertical, 14)
            .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }
        }
        .buttonStyle(.card)
    }
}
