import SwiftUI

// 商品卡（老闆 12/27 看過的樣子）：女裝是直的照片、細字；批發是方的、代購是寬的。尺寸跟網頁版 app/css/home.css 的 .hm-dr、.hm-it 一樣

/// 小一點的手機（或把畫面放大了）：字、間隔都收一點
enum Room { @MainActor static let slim = UIScreen.main.bounds.width < 375 }

/// 大腦在字裡放的「這裡不要換行」記號拿掉：唸給看不到畫面的人聽的、測試找字用的
func bare(_ s: String) -> String { s.filter { $0 != "\u{2060}" && $0 != "\u{200b}" }.replacingOccurrences(of: "\u{00a0}", with: " ") }
/// 大腦給的一段字：「3–4 週」中間不斷行，旁白念的是沒有記號的那一份
struct Clean: View {
    let s: String
    init(_ s: String) { self.s = s }
    var body: some View { Text(s.replacingOccurrences(of: "–", with: "\u{2060}–\u{2060}")).accessibilityLabel(bare(s)) }
}

/// 顏色的小圓點。c 有兩個色碼的（上半身、袖子不同色）一邊一半
struct ClothDot: View {
    let c: String
    var size: CGFloat = 12
    var body: some View {
        let two = c.split(separator: " ").map { Color(hex: String($0)) }
        Circle().fill(two.first ?? .clear)
            .overlay(alignment: .trailing) { if two.count > 1 { Rectangle().fill(two[1]).frame(width: size / 2) } }
            .clipShape(Circle())
            .overlay { Circle().strokeBorder(Color.black.opacity(0.22), lineWidth: 0.75) }
            .frame(width: size, height: size).accessibilityHidden(true)
    }
}

/// 價格一行：NT$ 小小的、數字、VIP 價。放不下（字放很大、手機很窄）的時候 VIP 價換到下一行
struct CostLine: View {
    let cost: Cost
    var thin = false, size: CGFloat = 22, what: String? = nil, color = Color(hex: "#211a16")
    var body: some View {
        Group {
            if let n = cost.n {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline, spacing: Room.slim ? 6 : 8) { money(n); vip }
                    VStack(alignment: .leading, spacing: 0) { money(n); vip }
                }
            } else {
                Text(cost.words ?? "").font(thin ? .song(16, .headline) : .ming(17, .headline)).tracking(thin ? 0.5 : 0).foregroundStyle(thin ? Color.bark : color)
            }
        }
        .lineLimit(1).frame(minHeight: 27, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel(said)
    }
    private func money(_ n: Int) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 2) {
            if let what { Text(what).plain(13, .semibold).padding(.trailing, 3) }
            Text("NT$").plain(thin ? 11.5 : 12, .medium)
            Text(comma(n)).font(thin ? .play(Room.slim ? size - 1 : size) : .fat(Room.slim ? size - 1 : size))
        }
        .foregroundStyle(color)
    }
    @ViewBuilder private var vip: some View { if let v = cost.vip { Text("VIP \(nt(v))").plain(Room.slim ? 12 : 12.5, .medium).monospacedDigit().foregroundStyle(Color.bark).minimumScaleFactor(0.85) } }
    private var said: String { guard let n = cost.n else { return cost.words ?? "" }; return (what.map { "\($0) " } ?? "") + nt(n) + (cost.vip.map { "，VIP 價 \(nt($0))" } ?? "") }
}
/// 收藏過的：照片角落一顆小小的心
private struct FavDot: View {
    let on: Bool
    var body: some View { if on { Image(systemName: "heart.fill").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink).padding(10).accessibilityLabel("已收藏") } }
}

/// 女裝的一件：照片整張放（直的）、品名、價格、顏色和尺寸
struct DressCard: View {
    let card: Card, spot: String
    var body: some View {
        CardLink(card: card, spot: spot) {
            VStack(alignment: .leading, spacing: 0) {
                Color.cloth.aspectRatio(0.75, contentMode: .fit).fixedSize(horizontal: false, vertical: true)
                    .overlay { Pic(shot: card.shot, size: 236) }
                    .overlay(alignment: .topTrailing) { FavDot(on: card.fav) }
                    .zoomFrom("\(spot)/\(card.id)")
                VStack(alignment: .leading, spacing: 0) {
                    Text(card.nice).font(.song(15.5, .subheadline)).tracking(0.3).lineSpacing(0.7).foregroundStyle(Color(hex: "#2b231f")).lineLimit(2).multilineTextAlignment(.leading).accessibilityLabel(card.name).padding(.top, 12)
                    Spacer(minLength: 5)
                    CostLine(cost: card.price, thin: true, size: 21)
                    HStack(spacing: 9) {
                        if !card.dots.isEmpty { HStack(spacing: 5) { ForEach(Array(card.dots.enumerated()), id: \.offset) { ClothDot(c: $1) } } }
                        if card.more > 0 { Text(card.dots.isEmpty ? "\(card.more) 色" : "＋\(card.more) 色") }
                        if let s = card.size { Clean(s) }
                    }
                    .plain(12.5).foregroundStyle(Color.dusk).lineLimit(1).frame(minHeight: 18).padding(.top, 6)
                }
                .padding(.horizontal, 2).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
    }
}

/// 商品圖的格子：去背的放在淡淡的底上，有背景的照片整張放、不裁。代購是寬的
private struct WareTile: View {
    let card: Card, spot: String
    var body: some View {
        Color.shelf.aspectRatio(card.line == "daigou" ? 4 / 3 : 1, contentMode: .fit).fixedSize(horizontal: false, vertical: true)
            .overlay { Pic(shot: card.shot, size: 190).padding(card.shot.cut ? 15 : 0) }
            .overlay(alignment: .topTrailing) { FavDot(on: card.fav) }
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
            .opacity(card.gone ? 0.55 : 1).zoomFrom("\(spot)/\(card.id)")
    }
}
private struct WareText: View {
    let card: Card
    private var proxy: Bool { card.line == "daigou" }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let t = card.time { WhenLine(time: t).plain(13, .semibold).foregroundStyle(card.gone ? Color.soft : .late).padding(.bottom, 2) }
            Text(card.nice).plain(15, .semibold).lineSpacing(3).foregroundStyle(Color.words).lineLimit(2, reservesSpace: true).multilineTextAlignment(.leading).accessibilityLabel(card.name)
            if proxy, card.price.n != nil {
                CostLine(cost: card.price, what: card.what, color: card.price.fee != nil ? .fee : Color(hex: "#241e1a")).padding(.top, 7)
                if let s = card.say { Clean(s).plain(13).lineSpacing(3).foregroundStyle(Color.soft).multilineTextAlignment(.leading).padding(.top, 1) }
            } else {
                CostLine(cost: card.price).padding(.top, 7)
                if !proxy { meta.padding(.top, 3); if let s = card.size { Clean(s).plain(13, .medium).foregroundStyle(Color.soft).lineLimit(1) } }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    /// 日本現貨・6 個起｜日本預購・剩 2 天 03:12:45
    @ViewBuilder private var meta: some View {
        if let end = card.end {
            HStack(spacing: 0) { Text(card.badge.t + "・").plain(13, .medium).foregroundStyle(Color.soft); Countdown(end: end, word: "剩 ").plain(13, .semibold).foregroundStyle(Color.late) }.lineLimit(1).minimumScaleFactor(0.85)
        } else {
            Clean(card.badge.t + (card.meta.map { "・\($0)" } ?? "")).plain(13, .medium).lineSpacing(3).foregroundStyle(Color.soft).lineLimit(2).multilineTextAlignment(.leading)
        }
    }
}
/// 照字面寫，或是會跳的倒數
struct WhenLine: View {
    let time: Card.Time
    var body: some View {
        if let at = time.at {
            TimelineView(.periodic(from: .now, by: 1)) { t in Text(said(at, t.date)).monospacedDigit() }.lineLimit(1).minimumScaleFactor(0.85).accessibilityLabel(said(at, .now))
        } else { Clean(time.text ?? "").lineLimit(1).minimumScaleFactor(0.85) }
    }
    private func said(_ at: Double, _ now: Date) -> String { let s = Countdown.text(at, now, time.lead ?? ""); return s == "已結單" ? time.done ?? s : s }
}
private struct GoodCard: View {
    let card: Card, spot: String
    var body: some View { CardLink(card: card, spot: spot) { VStack(alignment: .leading, spacing: 11) { WareTile(card: card, spot: spot); WareText(card: card) } } }
}
/// 單數的最後一個：自己佔一整排，圖在左、字在右，旁邊不要空一塊
private struct LoneCard: View {
    let card: Card, spot: String
    var body: some View { CardLink(card: card, spot: spot) { HStack(alignment: .top, spacing: 16) { WareTile(card: card, spot: spot).frame(maxWidth: .infinity); WareText(card: card) } } }
}

/// 兩個一排：同一排的價格對齊
struct WareRow: View {
    struct Two: Identifiable, Equatable { var id: String, cards: [Card] }
    static func pairs(_ all: [Card]) -> [Two] { stride(from: 0, to: all.count, by: 2).map { i in Two(id: all[i].id, cards: Array(all[i..<min(i + 2, all.count)])) } }
    let two: Two, spot: String
    var body: some View {
        let women = two.cards.first?.line == "women"
        if !women, two.cards.count == 1 { LoneCard(card: two.cards[0], spot: spot) }
        else {
            HStack(alignment: .top, spacing: women ? 10 : 12) {
                ForEach(two.cards) { c in
                    Group { if women { DressCard(card: c, spot: spot) } else { GoodCard(card: c, spot: spot) } }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                }
                if two.cards.count == 1 { Color.clear.frame(maxWidth: .infinity).frame(height: 1) }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}
/// 就幾個的一段
struct WareGrid: View {
    let cards: [Card], spot: String
    var body: some View { VStack(spacing: 32) { ForEach(WareRow.pairs(cards)) { WareRow(two: $0, spot: spot) } } }
}
