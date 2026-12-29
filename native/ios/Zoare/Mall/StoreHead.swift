import SwiftUI

/// 店面最上面那一塊：五種樣子各自排
struct StoreHead: View {
    let s: Store, sk: Skin, W: CGFloat
    var taps: ShopTaps?, zoom: CGFloat = 1
    private var live: Bool { taps != nil }
    private var fs: CGFloat { CGFloat(s.fs) }
    private var photo: Bool { s.cover.photo != nil }

    var body: some View {
        switch s.id {
        case "cute": zine
        case "mag": magazine
        case "market": flyer
        case "menu": board
        default: plain
        }
    }
    private var solo: some View { StoreLogo(mark: s.mark, side: 220).frame(maxWidth: .infinity).padding(.top, 26).padding(.bottom, 30) }

    // MARK: 小誌：滿版的字、剪下來的商品壓在字上面、直排的品名、大大的價格、+1 貼紙

    private var zine: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let t = s.intro.map(glue) { Edged(text: Text(t).font(.cut("round", 15)), ink: sk.ink, edge: photo ? sk.c : nil).frame(minHeight: 22, alignment: .leading).padding(.horizontal, 13) }
            SignName(s: s, sk: sk, color: sk.c2, edge: photo ? sk.c : nil, live: live).scaleEffect(x: 1, y: 1.14, anchor: .topLeading).padding(.top, 3).padding(.leading, 4).padding(.bottom, fs * 0.14)
            if let star = s.star { ZineStar(star: star, word: s.word, sk: sk, sign: s.sign, W: W, taps: taps, zoom: zoom).padding(.top, -CGFloat(star.lap)) } else { solo }
            HStack(spacing: 10) {
                if !s.info.isEmpty {
                    VStack(alignment: .leading, spacing: 2) { ForEach(s.info, id: \.k) { x in HStack(alignment: .firstTextBaseline, spacing: 6) { Text(x.k).foregroundStyle(sk.c2W).frame(width: 46, alignment: .leading); Text(x.v).frame(maxWidth: .infinity, alignment: .leading) } } }
                        .font(.cut("round", 14)).foregroundStyle(Color.ink).padding(EdgeInsets(top: 9, leading: 23, bottom: 9, trailing: 14)).frame(maxWidth: 272).background(.white).rotationEffect(.degrees(-1.4)).padding(.leading, -10)
                }
                Spacer(minLength: 0)
                if s.star != nil { StoreLogo(mark: s.mark, side: 80).rotationEffect(.degrees(9)).padding(.trailing, 8) }
            }
            .padding(.top, 10)
        }
        .padding(.top, 9).frame(width: W, alignment: .leading)
        .background(alignment: .top) { StoreCover(s: s, sk: sk).frame(height: photo ? 260 : 330) }
        .overlay { hungSign }
    }
    /// 休息中：掛在封面商品上的牌子
    @ViewBuilder private var hungSign: some View { if s.shut { GeometryReader { g in ShutSign(size: 30).background { Color.white.shadow(color: .ink.opacity(0.4), radius: 2, y: 2).rotationEffect(.degrees(-12)) }.position(x: g.size.width / 2, y: g.size.height * 0.52) } } }

    // MARK: 雜誌：店名當刊頭，商品是封面人物（頭蓋住刊頭一點點），右下角一塊條碼

    private var magazine: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack { Text(s.month); Spacer(); if s.count > 0 { Text("本期 \(s.count) 款") } }.font(sk.plain(13)).foregroundStyle(sk.cInk).padding(.bottom, 6).overlay(alignment: .bottom) { Rectangle().fill(sk.cInk).frame(height: 1.5) }.padding(.bottom, 7)
            SignName(s: s, sk: sk, track: -0.035, color: sk.c2, live: live).padding(.leading, -fs * 0.03)
            if let star = s.star { MagStar(star: star, word: s.word, sk: sk, W: W - 24, taps: taps, zoom: zoom).padding(.top, -CGFloat(star.lap)) } else { solo }
            HStack(alignment: .bottom, spacing: 16) {
                if let t = s.intro.map(glue) { Text(t).font(sk.plain(15)).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                if let c = s.code { BarCode(code: c) }
            }
            .foregroundStyle(sk.cInk).padding(.top, 12).overlay(alignment: .top) { Rectangle().fill(sk.cInk).frame(height: 1.5) }.padding(.top, 20)
        }
        .padding(EdgeInsets(top: 12, leading: 12, bottom: 18, trailing: 12)).frame(width: W, alignment: .leading).background { ZStack { sk.c; StoreCover(s: s, sk: sk) } }.overlay { hungSign }
    }

    // MARK: 特賣傳單：放射線的底、粗黑的大字、一張框起來的資訊表

    private var flyer: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let t = s.intro.map(glue) { Text(t).font(sk.plain(14, .heavy)).lineSpacing(3).foregroundStyle(.white).padding(.vertical, 5).padding(.horizontal, 14).background(Color.ink).rotationEffect(.degrees(-1.2)) }
            HStack(spacing: 12) {
                StoreLogo(mark: s.mark, side: 80)
                SignName(s: s, sk: sk, tall: 1.06, color: .white, edge: .ink, wide: 4.5, live: live).transformEffect(CGAffineTransform(a: 1, b: 0, c: -0.0875, d: 1, tx: fs * 0.045, ty: 0))
                Spacer(minLength: 0)
            }
            .padding(.top, 14).padding(.bottom, 16)
            if s.shut { ShutSign(size: 25, bare: true).frame(maxWidth: .infinity).frame(height: 46).background(.white).overlay(alignment: .top) { Rectangle().fill(Color.ink).frame(height: 3) }.padding(.horizontal, -12) }
            if !s.info.isEmpty { table.padding(.horizontal, -12) }
        }
        .padding(.top, 14).padding(.horizontal, 12).frame(width: W, alignment: .leading).background { ZStack { sk.c; StoreCover(s: s, sk: sk) } }
    }
    private var table: some View {
        VStack(spacing: 0) {
            ForEach(Array(s.info.enumerated()), id: \.offset) { i, x in
                HStack(alignment: .top, spacing: 0) {
                    Text(x.k).fontWeight(.heavy).foregroundStyle(.white).padding(.leading, 12).padding(.vertical, 8).frame(width: 66, alignment: .leading)
                    Text(x.v).foregroundStyle(Color.ink).padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
                }
                .font(sk.plain(15)).background { HStack(spacing: 0) { Color.ink.frame(width: 66); Color.white } }.overlay(alignment: .top) { if i > 0 { Rectangle().fill(Color.ink).frame(height: 1.5) } }
            }
        }
        .padding(.vertical, 3).background(Color.ink)
    }

    // MARK: 選物店：一塊淡淡的顏色，小小的招牌和店名，下面全部留白

    private var plain: some View {
        VStack(spacing: 0) {
            StoreLogo(mark: s.mark, side: 64)
            SignName(s: s, sk: sk, tall: 1.3, track: 0.01, color: .ink, align: .center, live: live).padding(.top, 14)
            if s.shut { ShutSign(size: 25).padding(.top, 16) }
            if let t = s.intro.map(glue) { Text(t).font(.system(size: 14, weight: .medium)).lineSpacing(3).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.top, 6) }
            if photo || s.cover.id != "plain" { ZStack { sk.c; StoreCover(s: s, sk: sk) }.frame(height: 150).clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous)).padding(.top, 20) }
            if !s.info.isEmpty {
                VStack(spacing: 0) {
                    ForEach(Array(s.info.enumerated()), id: \.offset) { i, x in
                        HStack(alignment: .firstTextBaseline, spacing: 16) { Text(x.k).foregroundStyle(sk.ink2); Spacer(minLength: 0); Text(x.v).fontWeight(.bold).multilineTextAlignment(.trailing).fixedSize(horizontal: false, vertical: true) }
                            .font(.system(size: 13, weight: .medium)).padding(.vertical, 11).overlay(alignment: .top) { if i > 0 { Rectangle().fill(sk.line).frame(height: 1) } }
                    }
                }
                .padding(.vertical, 4).padding(.horizontal, 16).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.white) }.padding(.top, 20)
            }
        }
        .foregroundStyle(Color.ink).padding(EdgeInsets(top: 30, leading: 20, bottom: 20, trailing: 20)).frame(width: W)
        .background { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(sk.pale) }
    }

    // MARK: 黑板：粉筆畫的框

    private var board: some View {
        VStack(spacing: 0) {
            if photo || s.cover.id != "plain" { StoreCover(s: s, sk: sk).frame(height: 110).opacity(0.9) }
            VStack(spacing: 0) {
                StoreLogo(mark: s.mark, side: 56)
                SignName(s: s, sk: sk, tall: 1.12, color: sk.ink, align: .center, live: live).padding(.top, 12).padding(.bottom, 6)
                if s.shut { ShutSign(size: 25).background(Skin.cream).rotationEffect(.degrees(0)).padding(.vertical, 16) }
                if let t = s.intro.map(glue) { Text(t).font(.cut("kai", 17)).lineSpacing(3).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true) }
                if !s.info.isEmpty { VStack(spacing: 3) { ForEach(s.info, id: \.k) { x in (Text(x.k + " ").foregroundStyle(sk.chalk) + Text(x.v)).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true) } }.font(.cut("kai", 16)).padding(.top, 14) }
            }
            .foregroundStyle(sk.ink).padding(EdgeInsets(top: 26, leading: 22, bottom: 24, trailing: 22)).frame(maxWidth: .infinity)
            .overlay { ZStack { Rectangle().strokeBorder(sk.ink, lineWidth: 2.5); Rectangle().inset(by: 7.5).strokeBorder(sk.ink, lineWidth: 1) } }
        }
        .padding(.top, 14).padding(.horizontal, 12).frame(width: W)
    }
}

/// 休息中的印章。bare＝只有字（特賣傳單那一條）
struct ShutSign: View {
    let size: CGFloat
    var bare = false
    var body: some View {
        let t = Text("休息中").font(.cut(bare ? "hei" : "ming", size)).tracking(size * (bare ? 0.3 : 0.06)).foregroundStyle(Color.stamp).row(size * 1.2)
        if bare { t } else { t.padding(EdgeInsets(top: size * 0.2, leading: size * 0.55, bottom: size * 0.26, trailing: size * 0.5)).overlay { Rectangle().strokeBorder(Color.stamp, lineWidth: size * 0.12) }.rotationEffect(.degrees(-12)) }
    }
}

/// 封面的商品一進來像剪下來貼上去
private struct Pasted: ViewModifier {
    let live: Bool
    @State private var on = false
    @Environment(\.accessibilityReduceMotion) private var still
    func body(content: Content) -> some View {
        let here = on || !live || still
        content.opacity(here ? 1 : 0).offset(y: here ? 0 : -26).rotationEffect(.degrees(here ? 0 : -5)).scaleEffect(here ? 1 : 1.08)
            .onAppear { withAnimation(.spring(response: 0.5, dampingFraction: 0.62).delay(0.28)) { on = true } }
    }
}

/// 小誌的封面人物
private struct ZineStar: View {
    let star: Store.Star, word: Store.Word, sk: Skin, sign: String, W: CGFloat
    var taps: ShopTaps?, zoom: CGFloat
    private var g: Goods { star.goods }
    private var lap: CGFloat { CGFloat(star.lap) }
    var body: some View {
        Button { taps?.open(g) } label: {
            ZStack(alignment: .topLeading) {
                Color.clear
                StarPhoto(star: star, sk: sk, zoom: zoom).modifier(Pasted(live: taps != nil)).offset(x: W - CGFloat(star.w) + 1, y: CGFloat(star.top))
                if !g.few.isEmpty { StoreTag(text: g.few, fill: g.out ? .white : sk.pop, ink: .ink).frame(maxWidth: .infinity, alignment: .trailing).padding(.trailing, 13).offset(y: CGFloat(star.top) + lap + 6) }
                upright.offset(x: 13, y: lap + 14)
                VStack(alignment: .leading, spacing: 8) {
                    StorePrice(n: g.price, size: g.long ? 92 : 118, ink: sk.ink, edge: sk.c, wide: 4)
                    (Text(g.from + "・") + Text(g.when)).font(.cut("round", 13)).lineSpacing(2).multilineTextAlignment(.leading).frame(width: 224, height: 38, alignment: .topLeading).padding(.leading, 2)
                }
                .foregroundStyle(sk.ink).padding(.leading, 11).frame(maxHeight: .infinity, alignment: .bottomLeading)
            }
            .frame(width: W, height: CGFloat(star.tall)).contentShape(Rectangle())
        }
        .buttonStyle(.card)
        .overlay(alignment: .bottomTrailing) { StoreBuy(g: g, word: word, sk: sk, kind: .big, star: true, taps: taps).padding(.trailing, 9).padding(.bottom, 46) }
        .overlay(alignment: .bottomTrailing) { if !g.said.isEmpty { SaidLine(g: g, sk: sk, size: 14, side: 26).padding(10) } }
    }
    /// 直排的品名：一欄一欄從右排到左，英文數字連在一起放一格
    private var upright: some View {
        let fs = CGFloat(star.fs), cols = stride(from: 0, to: star.cells.count, by: max(1, star.rows)).map { Array(star.cells[$0..<min($0 + max(1, star.rows), star.cells.count)]) }
        return HStack(alignment: .top, spacing: 2) {
            ForEach(Array(cols.enumerated().reversed()), id: \.offset) { _, col in
                VStack(spacing: 0) {
                    ForEach(Array(col.enumerated()), id: \.offset) { _, c in
                        let run = c.count > 1
                        Edged(text: Text(c).font(run ? .cut("slim", fs * 0.6) : .cut(sign, fs)), ink: sk.ink, edge: sk.c, wide: 3).row(run ? fs * 0.84 : fs * 1.02)
                    }
                }
            }
        }
    }
}
/// 雜誌的封面人物
private struct MagStar: View {
    let star: Store.Star, word: Store.Word, sk: Skin, W: CGFloat
    var taps: ShopTaps?, zoom: CGFloat
    private var g: Goods { star.goods }
    var body: some View {
        Button { taps?.open(g) } label: {
            VStack(alignment: .leading, spacing: 0) {
                StarPhoto(star: star, sk: sk, zoom: zoom).modifier(Pasted(live: taps != nil))
                    .overlay(alignment: .bottomTrailing) { VStack(alignment: .trailing, spacing: 0) { if !g.few.isEmpty { StoreTag(text: g.few, fill: g.out ? .white : sk.pop, ink: .ink) }; StoreTag(text: g.from, fill: .ink, ink: .white) } }
                    .frame(maxWidth: .infinity)
                VStack(alignment: .leading, spacing: 9) {
                    Edged(text: Text(g.name).font(.cut("ming", 31)).tracking(-0.6), ink: sk.cInk, edge: sk.c).lineSpacing(-4).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    StorePrice(n: g.price, size: 66, ink: sk.cInk, edge: sk.c)
                    Text(g.when).font(sk.plain(13, .medium)).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    if !g.said.isEmpty { Text(g.said).font(sk.plain(12)) }
                }
                .foregroundStyle(sk.cInk).frame(width: W * 0.72, alignment: .leading).padding(.top, -52)
            }
            .frame(width: W, alignment: .topLeading).contentShape(Rectangle())
        }
        .buttonStyle(.card)
        .overlay(alignment: .bottomTrailing) { StoreBuy(g: g, word: word, sk: sk, kind: .big, star: true, taps: taps) }
    }
}
/// 封面那一款的照片：去了背的整個放（小誌有手剪的白邊），沒去背的像一張相片
private struct StarPhoto: View {
    let star: Store.Star, sk: Skin
    var zoom: CGFloat
    var body: some View {
        let g = star.goods, w = CGFloat(star.w), h = CGFloat(star.h)
        ZStack {
            if let e = g.edge { EdgeShape(edge: e).fill(.white).shadow(color: .ink.opacity(0.4), radius: 1.2, y: 1) }
            if g.shot.cut { Pic(shot: g.shot, size: max(w, h) * zoom, shadow: sk.id == "mag" && zoom > 0.5) }
            else { Pic(shot: g.shot, size: max(w, h) * zoom, shadow: false).padding(7).background { Color.white.shadow(color: .ink.opacity(sk.id == "cute" ? 0.4 : 0), radius: 1.5, y: 1) }.rotationEffect(.degrees(sk.id == "cute" ? -2 : 0)) }
        }
        .frame(width: w, height: h).grayscale(g.out ? 1 : 0).opacity(g.out ? 0.55 : 1).accessibilityHidden(true)
    }
}
