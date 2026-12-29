import SwiftUI

// 店面的零件：招牌、封面圖案、剪下來貼上去的商品照、描邊的字、正字記號、手寫的 +1。
// 尺寸都是 390 寬的店面上的大小；縮圖是整家店畫好再縮小，不另外排

/// 這家店穿的那一套：顏色和字。五種樣子哪裡不一樣，大部分從這裡查
struct Skin {
    let id: String, sign: String
    let c: Color, cInk: Color, c2: Color, c2Ink: Color, c2W: Color, cT: Color, pale: Color, board: Color, pop: Color, chalk: Color
    let bg: Color, ink: Color, ink2: Color, big: Color, line: Color, slip: Color, slipInk: Color, fill: Color, fillInk: Color
    let pad: CGFloat, title: CGFloat
    static let cream = Color(hex: "#f7f3e9"), soft = Color(hex: "#3a3531"), off = Color(hex: "#dcd8cf"), offInk = Color(hex: "#4a4540")

    /// 從店裡打開的面板的底色
    var sheet: Color { id == "cute" ? c : bg }
    init(_ s: Store) {
        id = s.id; sign = s.sign
        c = Color(hex: s.ink.c); cInk = Color(hex: s.ink.cInk); c2 = Color(hex: s.ink.c2); c2Ink = Color(hex: s.ink.c2Ink); c2W = Color(hex: s.ink.c2W); cT = Color(hex: s.ink.cT)
        pale = Color(hex: s.ink.pale); board = Color(hex: s.ink.board); pop = Color(hex: s.ink.pop); chalk = Color(hex: s.ink.chalk)
        let cute = s.id == "cute", menu = s.id == "menu", mini = s.id == "mini", market = s.id == "market"
        bg = menu ? board : .white
        ink = cute ? cInk : menu ? Self.cream : .ink
        ink2 = cute ? cInk : menu ? Color(hex: "#e2ded3") : Self.soft
        big = cute ? c2 : menu ? chalk : mini ? .ink : c2W
        line = cute ? cInk : menu ? Self.cream.opacity(0.55) : market ? .ink : .ink.opacity(mini ? 0.14 : 0.5)
        slip = mini ? Color(hex: "#f4f4f3") : menu ? .clear : .white
        slipInk = menu ? Self.cream : .ink
        fill = menu ? chalk : .ink
        fillInk = menu ? board : .white
        pad = cute ? 13 : mini ? 20 : market ? 12 : 16
        title = cute ? 40 : s.id == "mag" ? 42 : market ? 23 : mini ? 22 : 34
    }
    func `is`(_ ids: String...) -> Bool { ids.contains(id) }
    /// 內文：小誌是圓手寫，黑板是楷書，其他用手機本來的字
    func word(_ size: CGFloat, _ weight: Font.Weight = .medium) -> Font { id == "cute" ? .cut("round", size) : id == "menu" ? .cut("kai", size) : .system(size: size, weight: weight) }
    /// 小標、交期、頁尾：一律清楚的黑體
    func plain(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font { .system(size: size, weight: weight) }
    /// 面板裡的選項：款式、取貨方式
    var pick: Font { switch id { case "mag": .cut("ming", 19); case "menu": .cut("kai", 17); case "market": plain(15, .heavy); default: word(15, .bold) } }
    /// 內文那種字，自己的一行有多高（字級的幾倍）
    var own: CGFloat { id == "cute" ? 1.12 : id == "menu" ? 1.317 : 1.193 }
}

extension View {
    /// 一行字排成固定的高度（這些字型本來的行高比設計的大很多，照原本的排會散開）
    func row(_ height: CGFloat) -> some View { fixedSize().frame(height: height) }
    /// 這家店的內文，一行 tall 高（多出來的上下各分一半，跟瀏覽器一樣）
    func shopText(_ sk: Skin, _ size: CGFloat, _ tall: CGFloat, _ weight: Font.Weight = .medium) -> some View {
        let more = tall - size * sk.own
        return font(sk.word(size, weight)).lineSpacing(max(0, more)).padding(.vertical, more / 2)
    }
}

/// 描邊的字：底下墊一圈同樣的字。wide＝往外描多寬
struct Edged: View {
    let text: Text, ink: Color, edge: Color?
    var wide: CGFloat = 3.5
    var body: some View {
        text.foregroundStyle(ink).background {
            if let edge { ZStack { ForEach(0..<18, id: \.self) { i in text.foregroundStyle(edge).offset(x: cos(CGFloat(i) * .pi / 9) * wide, y: sin(CGFloat(i) * .pi / 9) * wide) } }.accessibilityHidden(true) }
        }
    }
}

/// 店名：一行一行，字大到剛好貼滿。一進店由左到右印上去
struct SignName: View {
    let s: Store, sk: Skin
    var tall: CGFloat = 1, track: CGFloat?, color: Color?, edge: Color?, wide: CGFloat = 3.5, align: HorizontalAlignment = .leading, live = false
    @State private var printed = false
    @Environment(\.accessibilityReduceMotion) private var still
    private var gap: CGFloat { track ?? (["ming": -0.02, "hei": -0.02, "retro": -0.035][s.sign] ?? 0) }
    var body: some View {
        let fs = CGFloat(s.fs)
        VStack(alignment: align, spacing: 0) {
            ForEach(Array(s.rows.enumerated()), id: \.offset) { i, r in
                Edged(text: Text(r).font(.cut(s.sign, fs)).tracking(fs * gap), ink: color ?? sk.big, edge: edge, wide: wide).row(fs * tall)
                    .mask { Rectangle().padding(-fs * 0.4).scaleEffect(x: printed || !live || still ? 1 : 0.001, anchor: .leading).animation(.timingCurve(0.62, 0.02, 0.2, 1, duration: 0.55).delay(Double(i) * 0.11 + 0.09), value: printed) }
            }
        }
        .onAppear { printed = true }
        .accessibilityElement(children: .ignore).accessibilityLabel(s.name).accessibilityAddTraits(.isHeader)
    }
}

/// 招牌的外框：圓形、圓角、拱門自己畫，花朵、星芒、票券用大腦給的路徑
struct RimShape: Shape {
    let shape: String, rim: Mono.Rim?
    func path(in r: CGRect) -> Path {
        if let rim, rim.box.count == 4, rim.box[2] > 0, rim.box[3] > 0 {
            var p = Path(svg: rim.d)
            if rim.round > 0 { p = p.union(p.strokedPath(StrokeStyle(lineWidth: CGFloat(rim.round), lineJoin: .round))) }
            let kx = r.width / CGFloat(rim.box[2]), ky = r.height / CGFloat(rim.box[3])
            return p.applying(CGAffineTransform(translationX: r.minX - CGFloat(rim.box[0]) * kx, y: r.minY - CGFloat(rim.box[1]) * ky).scaledBy(x: kx, y: ky))
        }
        switch shape {
        case "soft": return Path(roundedRect: r, cornerRadius: r.width * 0.24)
        case "arch": return UnevenRoundedRectangle(topLeadingRadius: r.width / 2, topTrailingRadius: r.width / 2, style: .circular).path(in: r)
        default: return Path(ellipseIn: r)
        }
    }
}
struct StoreLogo: View {
    let mark: Mono
    var side: CGFloat = 72
    var body: some View {
        ZStack {
            if let p = mark.photo { Pic(shot: Shot(src: p, cut: false, r: 1, pg: "pink"), size: side, shadow: false, fill: true) }
            else { Color(hex: mark.fill); Text(mark.text).font(.cut(mark.sign, side * (mark.text.count > 1 ? 0.36 : 0.58))).foregroundStyle(Color(hex: mark.ink)).fixedSize() }
        }
        .frame(width: side, height: side).clipShape(RimShape(shape: mark.shape, rim: mark.rim)).accessibilityHidden(true)
    }
}

/// 大腦畫的圖案照著描：畫布 w×h，放大到填滿、置中
struct ArtView: View {
    let art: [ArtPen], w: CGFloat, h: CGFloat
    var body: some View {
        let lines = art.map { ($0, Path(svg: $0.d)) }
        Canvas { g, size in
            let k = max(size.width / w, size.height / h)
            g.translateBy(x: (size.width - w * k) / 2, y: (size.height - h * k) / 2)
            g.scaleBy(x: k, y: k)
            for (p, line) in lines {
                var one = g
                one.opacity = p.o ?? 1
                if let f = p.f { one.fill(line, with: .color(Color(hex: f))) }
                if let s = p.s { one.stroke(line, with: .color(Color(hex: s)), style: StrokeStyle(lineWidth: CGFloat(p.w ?? 1), lineCap: p.r == true ? .round : .butt, lineJoin: p.r == true ? .round : .miter)) }
            }
        }
        .accessibilityHidden(true)
    }
}
/// 特賣傳單的放射線：從底下中間往上散開，6 度一條
struct Rays: Shape {
    func path(in r: CGRect) -> Path {
        let c = CGPoint(x: r.midX, y: r.minY + r.height * 1.18), far = r.width + r.height * 2
        var p = Path()
        for i in 0..<30 {
            let a = CGFloat(i) * .pi / 15 - .pi / 2, b = a + .pi / 30
            p.move(to: c)
            p.addLine(to: CGPoint(x: c.x + cos(a) * far, y: c.y + sin(a) * far))
            p.addLine(to: CGPoint(x: c.x + cos(b) * far, y: c.y + sin(b) * far))
            p.closeSubpath()
        }
        return p
    }
}
/// 封面：自己的照片，或用他選的顏色印的圖案
struct StoreCover: View {
    let s: Store, sk: Skin
    var body: some View {
        Color.clear.overlay {
            if let p = s.cover.photo { Pic(shot: Shot(src: p, cut: false, r: 1.5, pg: "pink"), size: 390, shadow: false, fill: true) }
            else if s.id == "market", s.cover.id == "block" { Rays().fill(sk.cT) }
            else { ArtView(art: s.cover.art, w: 400, h: 240) }
        }
        .clipped().accessibilityHidden(true)
    }
}

/// 手剪的白邊：路徑的畫布跟照片同一個比例，放在同一個位置
struct EdgeShape: Shape {
    let edge: Goods.Edge
    func path(in r: CGRect) -> Path {
        let w = CGFloat(edge.w), h = CGFloat(edge.h), k = min(r.width / max(w, 1), r.height / max(h, 1))
        return Path(svg: edge.d).applying(CGAffineTransform(translationX: r.minX + (r.width - w * k) / 2, y: r.minY + (r.height - h * k) / 2).scaledBy(x: k, y: k))
    }
}

/// 「正」字記數：喊一個畫一筆，五筆一個字
struct TallyMark: View {
    let n: Int
    var most = 3, side: CGFloat = 20, color = Color.ink
    private static let lines = ["M6 8C15 7 26 7 35 6", "M21 7C20.5 16 21 25 20.5 34", "M21 20C25 20 29 19.5 33 19", "M10 18C10.5 24 10 29 10 34", "M3 35C14 34 28 34.5 38 33"].map { Path(svg: $0) }
    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<min(most, (n + 4) / 5), id: \.self) { i in
                Canvas { g, size in
                    g.scaleBy(x: size.width / 41, y: size.height / 41)
                    for (j, line) in Self.lines.enumerated() { g.stroke(line, with: .color(color.opacity(i * 5 + j < n ? 1 : 0.18)), style: StrokeStyle(lineWidth: 4, lineCap: .round)) }
                }
                .frame(width: side, height: side)
            }
        }
        .accessibilityHidden(true)
    }
}
/// 手寫的 +1
struct PlusOne: View {
    var wide: CGFloat = 34
    private static let line = Path { p in
        p.addPath(Path(svg: "M4 24.5C10 24 17 23.4 23 23")); p.addPath(Path(svg: "M13.5 13.5L14 34")); p.addPath(Path(svg: "M35 14.5C39 13 42 9.5 43.5 6L43 40"))
    }
    var body: some View {
        GeometryReader { r in Self.line.applying(CGAffineTransform(scaleX: r.size.width / 56, y: r.size.width / 56)).stroke(style: StrokeStyle(lineWidth: r.size.width * 5 / 56, lineCap: .round, lineJoin: .round)) }
            .frame(width: wide, height: wide * 46 / 56).accessibilityHidden(true)
    }
}
/// 雜誌封面右下角的條碼
struct BarCode: View {
    let code: Store.Code
    var body: some View {
        VStack(spacing: 0) {
            Canvas { g, _ in for b in code.bars where b.count == 2 { g.fill(Path(CGRect(x: b[0], y: 0, width: b[1], height: 30)), with: .color(.ink)) } }.frame(width: 94, height: 30)
            Text(code.text).font(.cut("slim", 12)).lineLimit(1).frame(maxWidth: 94).frame(height: 16)
        }
        .padding(EdgeInsets(top: 6, leading: 7, bottom: 3, trailing: 7)).background(.white).foregroundStyle(Color.ink).accessibilityHidden(true)
    }
}
/// 店面的價格：NT$ 小小的在左上角，數字又高又瘦（選物店用雜誌數字）
struct StorePrice: View {
    let n: Int, size: CGFloat
    var fat = false, ink = Color.ink, edge: Color?, wide: CGFloat = 3.5
    var body: some View {
        let sign = max(12, size * 0.19)
        HStack(alignment: .top, spacing: sign * 0.16) {
            Edged(text: Text("NT$").font(.cut(fat ? "slim" : "tall", sign)), ink: ink, edge: edge, wide: wide * 0.7).row(sign)
            Edged(text: Text(comma(n)).font(.cut(fat ? "fat" : "tall", size)).tracking(fat ? 0 : size * -0.01), ink: ink, edge: edge, wide: wide).row(size * (fat ? 1 : 0.84))
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(nt(n))
    }
}
/// 圓點排成的一條線（黑板菜單：品名 …… 價錢）
struct DotLine: View {
    let color: Color
    var body: some View { Dashes(across: true).stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [0.1, 5])).frame(height: 2).accessibilityHidden(true) }
}
