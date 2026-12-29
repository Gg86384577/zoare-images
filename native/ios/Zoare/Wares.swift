import SwiftUI

// 商品卡（老闆 12/27 看過的樣子）：女裝是直的照片、細字；批發是方的、代購是寬的。尺寸跟網頁版 app/css/home.css 的 .hm-dr、.hm-it 一樣

/// 小一點的手機（或把畫面放大了）：字、間隔都收一點
@MainActor enum Room {
    static let slim = UIScreen.main.bounds.width < 375
    static let rim: CGFloat = slim ? 16 : 20                // 兩邊留多少
    static let wide = UIScreen.main.bounds.width - 40       // 一頁的內容多寬
    static let stage = min(360, max(272, UIScreen.main.bounds.height * 0.42))          // 商品頁的大圖多高
}

/// 大腦在字裡放的「這裡不要換行」記號拿掉：唸給看不到畫面的人聽的、測試找字用的
func bare(_ s: String) -> String { s.filter { $0 != "\u{2060}" && $0 != "\u{200b}" }.replacingOccurrences(of: "\u{00a0}", with: " ") }
/// 一句話只在標點、空格後面換行。大腦給的字它自己會做（phrase），這是寫在手機裡的固定句子、店家自己寫的介紹和公告用的
func glue(_ s: String) -> String {
    var out = "", open = false
    for c in s { let stop = "，。、；：！？…～ \n".contains(c); if open, !stop { out += "\u{2060}" }; out.append(c); open = !stop }
    return out
}
/// 大腦給的一段字：「3–4 週」中間不斷行，旁白念的是沒有記號的那一份
struct Clean: View {
    let s: String
    init(_ s: String) { self.s = s }
    var body: some View { Text(firm(s)).accessibilityLabel(bare(s)) }
}
private func firm(_ s: String) -> String { twoLast(s.replacingOccurrences(of: "–", with: "\u{2060}–\u{2060}")) }
/// 長句的最後一行不要只剩一個字：最後兩個字黏在一起，要換行就一起換（網頁版的 text-wrap: pretty）
private func twoLast(_ s: String) -> String {
    let han: (Character) -> Bool = { ("\u{3400}"..."\u{9fff}").contains($0) }
    guard s.count >= 14, let b = s.lastIndex(where: han), b > s.startIndex, han(s[s.index(before: b)]) else { return s }
    return s[..<b] + "\u{2060}" + s[b...]
}
/// 同上，裡面的 **…** 是粗的
struct Rich: View {
    let s: String
    init(_ s: String) { self.s = s }
    var body: some View { rich(firm(s)).fixedSize(horizontal: false, vertical: true).accessibilityLabel(bare(s.replacingOccurrences(of: "**", with: ""))) }
}
/// 大標下面那一句：前半句粗的
struct Lead: View {
    let s: String
    init(_ s: String) { self.s = s }
    var body: some View { Rich(s).leaded(14, 22.4).foregroundStyle(Color.ink3).padding(.top, 6) }
}
/// 兩欄的小表，一列一條細線。left＝左邊那一欄多寬；沒寫的話右邊的字是粗的、靠右
struct SpecRows: View {
    let rows: [[String]]
    var left: CGFloat?, size: CGFloat = 14, line = Color.hair
    @Environment(\.faint) private var faint
    var body: some View {
        VStack(spacing: 0) {
            Hair(color: line)
            ForEach(rows, id: \.self) { r in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Clean(r.first ?? "").leaded(size, size * 1.5).foregroundStyle(faint).frame(width: left.map { $0 - 12 }, alignment: .leading)
                    if left == nil { Spacer(minLength: 0) }
                    Clean(r.last ?? "").leaded(size, size * 1.5, left == nil ? .bold : .medium).multilineTextAlignment(left == nil ? .trailing : .leading)
                    if left != nil { Spacer(minLength: 0) }
                }
                .fixedSize(horizontal: false, vertical: true).padding(.vertical, 11).accessibilityElement(children: .combine)
                Hair(color: line)
            }
        }
    }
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
        .lineLimit(1).frame(minHeight: thin ? 27 : 21, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel(said)
    }
    @ViewBuilder private func money(_ n: Int) -> some View {
        let big = Room.slim ? size - 1 : size
        if thin {
            HStack(alignment: .firstTextBaseline, spacing: 2) { Text("NT$").plain(11.5, .medium); Text(comma(n)).font(.play(big)) }.foregroundStyle(color)
        } else if let what {                                                    // 代購：「含代買 NT$ 460」寫成平平的一行
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(what).plain(13, .semibold).padding(.trailing, 2)
                Text("NT$").font(.slim(13)).foregroundStyle(Color.soft)
                Text(comma(n)).font(.fat(big)).tracking(big * -0.012).baselineOffset(-1.5)
            }
            .foregroundStyle(color)
        } else { Yen(n, big, light: false).foregroundStyle(color) }             // 其他的 NT$ 貼在數字左上角
    }
    @ViewBuilder private var vip: some View { if let v = cost.vip { Text("VIP \(nt(v))").plain(Room.slim ? 12 : 12.5, .medium).monospacedDigit().foregroundStyle(Color.bark).minimumScaleFactor(0.85) } }
    private var said: String { guard let n = cost.n else { return cost.words ?? "" }; return (what.map { "\($0) " } ?? "") + nt(n) + (cost.vip.map { "，VIP 價 \(nt($0))" } ?? "") }
}
/// 收藏過的：照片角落一顆小小的心
private struct FavDot: View {
    let on: Bool
    var body: some View { if on { Image(systemName: "heart.fill").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink).padding(10).accessibilityLabel("已收藏") } }
}

/// 女裝的一件：照片整張放（直的）、品名、價格、顏色和尺寸。mini＝橫著滑的小張
struct DressCard: View {
    let card: Card, spot: String
    var mini = false
    var body: some View {
        CardLink(card: card, spot: spot) {
            VStack(alignment: .leading, spacing: 0) {
                Color.cloth.aspectRatio(0.75, contentMode: .fit).fixedSize(horizontal: false, vertical: true)
                    .overlay { Pic(shot: card.shot, size: 236, miss: .card) }
                    .overlay(alignment: .topTrailing) { FavDot(on: card.fav) }
                    .zoomFrom("\(spot)/\(card.id)")
                VStack(alignment: .leading, spacing: 0) {
                    Text(card.nice).font(.song(mini ? 14.5 : 15.5, .subheadline)).tracking(0.3).lineSpacing(mini ? 1.2 : 0.7).foregroundStyle(Color(hex: "#2b231f")).lineLimit(2, reservesSpace: mini).multilineTextAlignment(.leading).accessibilityLabel(card.name).padding(.top, 12)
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
            .overlay { Pic(shot: card.shot, size: 190, fall: Fall(y: 4, r: 3, a: 0.14), wash: .shelf).padding(card.shot.cut ? 15 : 0) }
            .overlay(alignment: .topTrailing) { FavDot(on: card.fav) }
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
            .opacity(card.gone ? 0.55 : 1).zoomFrom("\(spot)/\(card.id)")
    }
}
private struct WareText: View {
    let card: Card
    var lone = false                                                            // 自己佔一整排的
    private var proxy: Bool { card.line == "daigou" }
    private var lean: Bool { card.badge.t.isEmpty }                             // 首頁的：不寫現貨、預購那一行；品名幾行就佔幾行，價格靠底對齊
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let t = card.time { WhenLine(time: t).leaded(13, 19, .semibold).foregroundStyle(card.gone ? Color.soft : .late).padding(.bottom, 2) }
            Text(card.nice).leaded(15, 22, .semibold).foregroundStyle(Color.words).lineLimit(2, reservesSpace: !lean).multilineTextAlignment(.leading).accessibilityLabel(card.name)
            if lean, !lone { Spacer(minLength: 0) }
            if proxy, card.price.n != nil {
                CostLine(cost: card.price, what: card.what, color: card.price.fee != nil ? .fee : Color(hex: "#241e1a")).padding(.top, 7)
                if let s = card.say { Clean(s).leaded(13, 20).foregroundStyle(Color.soft).multilineTextAlignment(.leading).padding(.top, 1) }
            } else {
                CostLine(cost: card.price).padding(.top, 7)
                if !proxy, !lean { meta.padding(.top, 3) }
                if !proxy, let s = card.size { Clean(s).leaded(13, 19).foregroundStyle(Color.soft).lineLimit(1) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    /// 日本現貨・6 個起｜日本預購・剩 2 天 03:12:45
    @ViewBuilder private var meta: some View {
        if let end = card.end {
            HStack(spacing: 0) { Text(card.badge.t + "・").leaded(13, 19).foregroundStyle(Color.soft); Countdown(end: end, word: "剩 ").leaded(13, 19, .semibold).foregroundStyle(Color.late) }.lineLimit(1).minimumScaleFactor(0.85)
        } else {
            Clean(card.badge.t + (card.meta.map { "・\($0)" } ?? "")).leaded(13, 19).foregroundStyle(Color.soft).lineLimit(2).multilineTextAlignment(.leading)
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
    private func said(_ at: Double, _ now: Date) -> String { let s = Countdown.text(at, now, time.lead ?? ""); return s == "已結單" ? time.done ?? s : s + (time.tail ?? "") }
}
private struct GoodCard: View {
    let card: Card, spot: String
    var body: some View { CardLink(card: card, spot: spot) { VStack(alignment: .leading, spacing: 11) { WareTile(card: card, spot: spot); WareText(card: card).frame(maxHeight: .infinity, alignment: .top) } } }
}
/// 單數的最後一個：自己佔一整排，圖在左、字在右，旁邊不要空一塊
private struct LoneCard: View {
    let card: Card, spot: String
    var body: some View { CardLink(card: card, spot: spot) { HStack(alignment: .center, spacing: 16) { WareTile(card: card, spot: spot).frame(maxWidth: .infinity); WareText(card: card, lone: true) } } }
}

/// 兩個一排：同一排的價格對齊
struct WareRow: View {
    struct Two: Identifiable, Equatable { var id: String, cards: [Card] }
    static func pairs(_ all: [Card]) -> [Two] { stride(from: 0, to: all.count, by: 2).map { i in Two(id: all[i].id, cards: Array(all[i..<min(i + 2, all.count)])) } }
    let two: Two, spot: String
    /// 首頁往下滑的時候一件一件浮上來：走了幾毫秒、第一件從哪裡開始、隔多久一件、從多低、多久
    var t = Ease.done, from = 0.0, late = 70.0, y: CGFloat = 18, ms = 420.0
    var body: some View {
        let women = two.cards.first?.line == "women"
        if !women, two.cards.count == 1 { LoneCard(card: two.cards[0], spot: spot).rising(t, at: from, y: y, ms: ms) }
        else {
            HStack(alignment: .top, spacing: (women ? 10 : 12) - (Room.slim ? 2 : 0)) {
                ForEach(Array(two.cards.enumerated()), id: \.element.id) { i, c in
                    Group { if women { DressCard(card: c, spot: spot) } else { GoodCard(card: c, spot: spot) } }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                        .rising(t, at: from + Double(i) * late, y: y, ms: ms)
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

/// 橫著滑的小張：圖、品名、價格、從哪裡出貨。批發 140 寬，代購 172（寬的圖），女裝 148
private struct MiniCard: View {
    let card: Card, spot: String
    private var proxy: Bool { card.line == "daigou" }
    var body: some View {
        if card.line == "women" { DressCard(card: card, spot: spot, mini: true).frame(width: 148).fixedSize(horizontal: false, vertical: true) } else {
            CardLink(card: card, spot: spot) {
                VStack(alignment: .leading, spacing: 0) {
                    WareTile(card: card, spot: spot)
                    Text(card.nice).leaded(13.5, 20, .semibold).foregroundStyle(Color.words).lineLimit(2, reservesSpace: true).multilineTextAlignment(.leading).accessibilityLabel(card.name).padding(.top, 11)
                    if proxy, card.price.n != nil {
                        CostLine(cost: card.price, what: card.what, color: card.price.fee != nil ? .fee : Color(hex: "#241e1a")).padding(.top, 7)
                        if let s = card.say { Clean(s).leaded(13, 20).foregroundStyle(Color.soft).multilineTextAlignment(.leading).padding(.top, 1) }
                    } else {
                        CostLine(cost: Cost(n: card.price.n, words: card.price.words, vip: nil, fee: nil), size: 21).padding(.top, 7)
                        if !proxy { Text(card.badge.t).leaded(13, 19).foregroundStyle(Color.soft).lineLimit(1).padding(.top, 3) }
                    }
                }
                .frame(width: proxy ? 172 : 140, alignment: .leading).fixedSize(horizontal: false, vertical: true)          // 橫著滑的這一排會照最高的那張給高度，差零點幾就把那張的品名擠成一行
            }
        }
    }
}
/// 橫著滑的一排（收藏、同系列的、其他代購）：滑到哪都停在一張的開頭
struct CardShelf: View {
    let cards: [Card], spot: String
    var body: some View {
        ScrollView(.horizontal) {
            Group {
                if cards.count > 12 { LazyHStack(alignment: .top, spacing: 12) { list } } else { HStack(alignment: .top, spacing: 12) { list } }     // 幾張而已：一次排好，高度才不會滑到一半變掉
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
    }
    private var list: some View { ForEach(cards) { MiniCard(card: $0, spot: spot) } }
}
