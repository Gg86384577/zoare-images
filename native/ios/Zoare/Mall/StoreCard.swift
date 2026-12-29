import SwiftUI

/// 客人在店裡能按的。沒給就是一張縮圖，不能按
struct ShopTaps {
    var open: (Goods) -> Void, buy: (Goods) -> Void, ask: (Goods) -> Void, copyLine: () -> Void, report: () -> Void, cat: (String) -> Void
    var find: Binding<String>
}

/// 店裡的一款商品，排法五種：big 主打｜side 封面旁邊的小款｜two 兩欄｜one 大圖｜list 清單。封面那一款在 StoreFace.swift 裡自己排
struct StoreCard: View {
    enum Kind { case big, side, two, one, list }
    let g: Goods, kind: Kind, word: Store.Word, sk: Skin, w: CGFloat
    var i = 0                                   // 第幾款（雜誌的底色輪流、小誌的相片歪的方向）
    var wide = false                            // 選物店主打：單數的第一款放一整排
    var zoom: CGFloat = 1, taps: ShopTaps?

    var body: some View {
        if kind == .list { list } else if kind == .big, sk.id == "market" { flyer } else { upright }
    }

    // MARK: 三種排法

    private var round: Bool { sk.is("cute", "menu") }
    private var framed: Bool { sk.id == "market" }
    /// 上面照片、下面字
    private var upright: some View {
        let inner = framed ? w - 20 : w, tall = inner / ratio
        return VStack(alignment: .leading, spacing: 0) {
            Button { taps?.open(g) } label: {
                VStack(alignment: .leading, spacing: 0) {
                    StorePhoto(g: g, sk: sk, w: inner, h: tall, i: i, zoom: zoom)
                    words.padding(.top, sk.id == "mini" ? 12 : 8)
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            if !round { StoreBuy(g: g, word: word, sk: sk, kind: kind, taps: taps).padding(.top, sk.id == "mini" ? 12 : 10) }
        }
        .overlay(alignment: .topTrailing) {
            if round { let d = StoreBuy.size(g, sk, kind); StoreBuy(g: g, word: word, sk: sk, kind: kind, taps: taps).padding(.top, tall - d + (sk.id == "cute" ? 7 : 0)).padding(.trailing, sk.id == "cute" ? -3 : 0) }
        }
        .padding(framed ? 10 : 0).frame(width: w).frame(maxHeight: .infinity, alignment: .top)
    }
    private var ratio: CGFloat { sk.id == "mag" ? 0.8 : wide ? 1.4 : kind == .one ? 1.25 : 1 }

    /// 左邊照片、右邊字，按鈕在最右邊
    private var list: some View {
        let side: CGFloat = sk.id == "menu" ? 66 : 96
        return HStack(spacing: 12) {
            Button { taps?.open(g) } label: {
                HStack(spacing: 14) {
                    StorePhoto(g: g, sk: sk, w: side, h: sk.id == "mag" ? side * 1.25 : side, i: i, small: true, zoom: zoom)
                    words.frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card)
            StoreBuy(g: g, word: word, sk: sk, kind: kind, taps: taps).frame(width: round ? nil : 74)
        }
        .padding(.vertical, sk.id == "menu" ? 12 : 14).frame(width: w)
        .overlay(alignment: .top) { if sk.id != "menu" { Rule(sk: sk, thick: framed ? 2 : 1.5) } }
    }
    /// 特賣傳單的主打：一款一格，左照片右大字，下面一整條按鈕
    private var flyer: some View {
        let inner = w - 20, left = inner * 0.46
        return VStack(spacing: 10) {
            Button { taps?.open(g) } label: {
                HStack(alignment: .top, spacing: 12) {
                    StorePhoto(g: g, sk: sk, w: left, h: left, i: i, out: 4, zoom: zoom)
                    words.padding(.top, 8).frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card)
            StoreBuy(g: g, word: word, sk: sk, kind: kind, taps: taps)
        }
        .padding(10).frame(width: w)
    }

    // MARK: 字

    /// 品名、價格、什麼時候到、喊了幾件。小誌和雜誌把價格放最前面
    @ViewBuilder private var words: some View {
        let first = sk.id == "mag" || (sk.id == "cute" && kind != .list)
        if sk.id == "menu", kind == .list {
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { name.layoutPriority(1); DotLine(color: sk.line).frame(minWidth: 16); price }
                when; said
            }
        } else {
            VStack(alignment: .leading, spacing: sk.id == "mini" ? 6 : 4) {
                if first { price; name } else { name; price.padding(.vertical, framed && kind == .big ? 6 : 0) }
                if !(sk.id == "cute" && kind == .side) { when; said }
            }
        }
    }
    private var name: some View {
        let size: CGFloat = kind == .one ? 18 : sk.id == "mag" ? 17 : sk.id == "menu" ? 18 : framed ? (kind == .big ? 17 : 14) : sk.id == "cute" ? (kind == .side ? 13 : 15) : wide ? 16 : 14
        let font: Font = sk.id == "mag" ? .cut("ming", size) : sk.word(size, framed ? .black : .medium)
        return Text(g.name).font(font).lineSpacing(sk.is("mag", "menu") ? 0 : 2).multilineTextAlignment(.leading).foregroundStyle(sk.ink).fixedSize(horizontal: false, vertical: true)
    }
    private var price: some View {
        let mini = sk.id == "mini"
        let size: CGFloat = framed ? (kind == .big ? (g.long ? 60 : 82) : kind == .one ? 86 : kind == .list ? 40 : g.long ? 42 : 52) : mini ? (kind == .one || kind == .list ? 32 : 26) : kind == .one ? 64 : kind == .list || (kind == .side && sk.id == "cute") ? 32 : 38
        return StorePrice(n: g.price, size: size, fat: mini, ink: framed ? sk.c2W : sk.ink)
    }
    private var when: some View {
        // 清單、選物店的照片上不放來源，改寫在字裡
        let from = kind == .list || sk.id == "mini" ? Text(g.from + "・").fontWeight(.bold).foregroundStyle(sk.ink) : Text(verbatim: "")
        return (from + Text(g.when)).font(sk.id == "cute" ? .cut("round", 12) : sk.plain(12, .medium)).lineSpacing(1.5).foregroundStyle(sk.id == "mini" ? sk.ink2 : sk.ink).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }
    @ViewBuilder private var said: some View { if !g.said.isEmpty { SaidLine(g: g, sk: sk) } }
}
/// 已喊 2 件（小誌、黑板前面畫正字）
struct SaidLine: View {
    let g: Goods, sk: Skin
    var size: CGFloat = 12, side: CGFloat = 20
    var body: some View {
        HStack(spacing: 6) {
            if sk.is("cute", "menu") { TallyMark(n: g.marks, side: side, color: sk.ink) }
            Text(g.said).font(sk.id == "cute" ? .cut("round", size) : sk.plain(size)).foregroundStyle(sk.ink)
        }
    }
}
/// 一條線：小誌是虛線，其他是實線
struct Rule: View {
    let sk: Skin
    var thick: CGFloat = 1.5, color: Color?
    var body: some View {
        if sk.id == "cute" { Dashes(across: true).stroke(color ?? sk.line, style: StrokeStyle(lineWidth: thick, dash: [5, 4])).frame(height: thick) } else { Rectangle().fill(color ?? sk.line).frame(height: thick) }
    }
}

/// 商品照：去了背的沿著邊剪下來貼上去（小誌、黑板）或放在色塊裡；沒去背的像一張相片。上面寫從哪裡來、剩幾件
struct StorePhoto: View {
    let g: Goods, sk: Skin, w: CGFloat, h: CGFloat
    var i = 0, small = false, out: CGFloat = 0      // small＝清單裡的小圖：不放來源；out＝來源那一條往外凸多少
    var zoom: CGFloat = 1, panel = false            // panel＝商品介紹那張大的
    var body: some View {
        ZStack { back; art.grayscale(g.out ? 1 : 0).opacity(g.out ? 0.55 : 1) }
            .frame(width: w, height: h)
            .clipShape(RoundedRectangle(cornerRadius: sk.id == "mini" ? (small ? 16 : 20) : 0, style: .continuous).inset(by: sk.id == "mini" ? 0 : -400))
            .overlay(alignment: .topLeading) { if !small, sk.id != "mini" { StoreTag(text: g.from, fill: sk.id == "menu" ? Skin.cream : .ink, ink: sk.id == "menu" ? .ink : .white).offset(x: -out, y: -out) } }
            .overlay(alignment: .bottomLeading) { few }
            .accessibilityHidden(true)
    }
    @ViewBuilder private var few: some View {
        if !g.few.isEmpty, !panel {          // 商品介紹裡，剩幾件寫在下面的字裡
            if sk.id == "mini" { Text(g.few).font(sk.plain(12, .semibold)).foregroundStyle(Color.ink).padding(.horizontal, 8).frame(height: 20).background { RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.92)) }.padding(small ? 5 : 10) }
            else { StoreTag(text: g.few, fill: g.out ? .white : sk.pop, ink: .ink).offset(x: small && sk.id == "menu" ? -4 : 0, y: small && sk.id == "menu" ? 4 : 0) }
        }
    }
    @ViewBuilder private var back: some View {
        switch sk.id {
        case "mag": if !panel { small || !(i % 4 == 1 || i % 4 == 2) ? sk.c : sk.pale }
        case "market": sk.pale
        case "mini": Color(hex: "#f4f4f3")
        default: Color.clear
        }
    }
    @ViewBuilder private var art: some View {
        let big = max(w, h) * zoom
        if g.shot.cut {
            let inset: CGFloat = panel ? 0.04 : sk.id == "mag" ? 0.09 : sk.id == "market" ? 0.05 : sk.id == "mini" ? 0.12 : 0
            ZStack {
                if let e = g.edge { EdgeShape(edge: e).fill(.white).shadow(color: .ink.opacity(0.4), radius: 1.2, y: 1) }
                Pic(shot: g.shot, size: big, shadow: sk.id == "mag" && zoom > 0.5)
            }
            .padding(.horizontal, w * inset).padding(.vertical, h * inset)
        } else if sk.id == "cute" {
            // 一張洗出來的相片，貼得有一點歪
            let pw = w * (g.wear ? 0.74 : 0.9), ph = h * (g.wear ? 0.96 : 0.9)
            Pic(shot: g.shot, size: big, shadow: false).frame(width: pw - 12, height: ph - 12).padding(6).background { Color.white.shadow(color: .ink.opacity(0.4), radius: 1.5, y: 1) }.rotationEffect(.degrees(i % 2 == 0 ? -2 : 1.6))
        } else if sk.id == "menu" {
            Pic(shot: g.shot, size: big, shadow: false).frame(width: w - 8, height: h - 8).padding(4).background(Skin.cream)
        } else if sk.id == "mini" {
            ZStack { panel ? Color.ink.opacity(0.055) : Color.shelf; Pic(shot: g.shot, size: big, shadow: false, wash: .shelf, curve: small ? 16 : 20) }
        } else { Pic(shot: g.shot, size: big, shadow: false) }
    }
}
/// 照片上的一小條字
struct StoreTag: View {
    let text: String, fill: Color, ink: Color
    var body: some View { Text(text).font(.system(size: 12, weight: .bold)).foregroundStyle(ink).padding(.horizontal, 6).row(20).background(fill) }
}

/// 喊 +1、問補貨、休息中。小誌和黑板是貼在照片上的圓貼紙
struct StoreBuy: View {
    let g: Goods, word: Store.Word, sk: Skin, kind: StoreCard.Kind
    var star = false, taps: ShopTaps?
    static func size(_ g: Goods, _ sk: Skin, _ kind: StoreCard.Kind, star: Bool = false) -> CGFloat { star ? 92 : sk.id == "menu" ? (g.act == "ask" ? 50 : 48) : kind == .side ? 46 : 54 }
    var body: some View {
        Button { g.act == "ask" ? taps?.ask(g) : taps?.buy(g) } label: { if sk.is("cute", "menu") { sticker } else { bar } }
            .buttonStyle(.card).disabled(g.act == "shut").accessibilityLabel(g.act == "shut" ? "休息中" : "\(label)：\(g.name)")
    }
    private var label: String { g.act == "ask" ? "問補貨" : g.act == "shut" ? "休息中" : word.name }

    private var sticker: some View {
        let d = Self.size(g, sk, kind, star: star), menu = sk.id == "menu", shut = g.act == "shut"
        return ZStack {
            Circle().fill(shut ? Skin.off : menu ? (kind == .list ? .clear : sk.board) : star ? sk.pop : .white).shadow(color: .ink.opacity(menu ? 0 : 0.32), radius: 1.5, y: 2)
            if menu, !shut { Circle().strokeBorder(g.act == "ask" ? sk.line : sk.chalk, lineWidth: g.act == "ask" ? 1.5 : 2) }
            Group {
                if g.act == "buy", word.id == "plus" { PlusOne(wide: d * 0.62) }
                else { Text(g.act == "ask" ? "補貨？" : shut ? "休息\n中" : word.short).font(.cut("round", g.act == "ask" ? (star ? 20 : menu ? 13 : 14) : shut ? 13 : star ? 27 : 17)).multilineTextAlignment(.center) }
            }
            .foregroundStyle(shut ? Skin.offInk : menu ? (g.act == "ask" ? sk.ink : sk.chalk) : .ink)
        }
        .frame(width: d, height: d).contentShape(Circle())
    }

    @ViewBuilder private var bar: some View {
        let list = kind == .list, big = kind == .big && sk.id == "market", shut = g.act == "shut"
        if sk.id == "mag", !star, !shut {
            HStack(spacing: 8) { Text(label); if !list { Spacer(minLength: 0); Image(systemName: "arrow.right").font(.system(size: 13, weight: .semibold)) } }
                .font(sk.plain(list ? 14 : 15)).foregroundStyle(Color.ink).frame(maxWidth: .infinity, minHeight: 44).overlay(alignment: .top) { Rectangle().fill(Color.ink).frame(height: 1.5) }.contentShape(Rectangle())
        } else {
            let mini = sk.id == "mini", ask = g.act == "ask", shape = RoundedRectangle(cornerRadius: mini ? 14 : 0, style: .continuous)
            Text(label).font(sk.plain(list || mini ? 14 : big ? 17 : 15, mini ? (ask ? .medium : .bold) : .heavy)).lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, list ? 4 : 12)
                .frame(maxWidth: star ? nil : .infinity, minHeight: star || big ? 50 : 44).frame(minWidth: star ? 104 : 0)
                .foregroundStyle(shut ? Skin.offInk : ask ? (star ? sk.cInk : sk.ink) : mini ? .ink : star ? sk.c : sk.fillInk)
                .background { shape.fill(shut ? (mini ? Color(hex: "#f4f4f3") : Skin.off) : ask ? .clear : mini ? sk.pale : star ? sk.cInk : sk.fill) }
                .overlay { if ask { shape.strokeBorder(mini ? Color.hair2 : star ? sk.cInk : sk.ink, lineWidth: mini ? 1 : 1.5) } }
                .contentShape(Rectangle())
        }
    }
}
