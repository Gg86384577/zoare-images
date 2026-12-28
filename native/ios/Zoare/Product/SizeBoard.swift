import SwiftUI

/// 尺寸規格：方格紙比大小 → 寬深高的大數字 → 規格表。尺寸照 app/css/sizes.css
struct SizePart: View {
    let s: SizeBlock
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if let b = s.board { SizeBoard(b: b) }
            if !s.nums.isEmpty { nums }
            if !s.rows.isEmpty {
                VStack(spacing: 0) { ForEach(Array(s.rows.enumerated()), id: \.offset) { _, r in SpecRow(k: r.k) { Text(r.v).leaded(13, 19.5) } }; Hair() }.padding(.top, 2)
            }
            Text(s.foot).remark()
        }
    }
    /// 「寬 8 × 深 5 × 高 12 公分」排成一排大數字；字多就小一點
    private var nums: some View {
        let long = s.nums.reduce(Double(s.nums.count - 1) * 1.4) { $0 + Double($1.v.count) }, big: CGFloat = long <= 10 ? 32 : long <= 13 ? 29 : 25
        return HStack(alignment: .bottom, spacing: 10) {
            ForEach(Array(s.nums.enumerated()), id: \.offset) { i, n in
                if i > 0 { Text("×").font(.slim(13, .body)).foregroundStyle(Color.ink2).padding(.bottom, big * 0.2) }
                VStack(alignment: .leading, spacing: 8) { Text(n.k).leaded(13, 13).foregroundStyle(Color.ink2); Text(n.v).leaded(.fat, big, big * 0.8) }
            }
            Text("公分").leaded(13, 13).foregroundStyle(Color.ink2).padding(.bottom, 2)
        }
        .lineLimit(1).minimumScaleFactor(0.6).accessibilityElement(children: .ignore).accessibilityLabel(s.text)
    }
}

/// 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換。滑到的時候商品放下來、尺寸線一筆畫過去
struct SizeBoard: View {
    let b: SizeBlock.Board
    var sk: Skin? = nil                          // 在店裡打開的面板裡：下面「比大小」那排穿這家店的樣子
    @State private var at = ""
    @State private var width: CGFloat = 350
    @State private var t = 0.0                   // 從滑到（露出三成）開始走了幾毫秒
    @State private var fresh = 1.0               // 剛換上來的那一樣，出來幾成
    @Environment(\.accessibilityReduceMotion) private var still

    private var ref: SizeBlock.Ref { b.refs.first { $0.id == (at.isEmpty ? b.at : at) } ?? b.refs[0] }

    /// 算好每一樣東西放哪裡：一格剛好是幾公分、線在哪。跟安卓版、網頁版同一個算法
    struct Plan: Equatable { var scale, cell, major, ow, oh, rw, rh, height, base, x0, rx: CGFloat }
    static func plan(_ b: SizeBlock.Board, _ ref: SizeBlock.Ref, _ width: CGFloat) -> Plan {
        let w = CGFloat(b.w), h = CGFloat(b.h), rw = CGFloat(ref.w), rh = CGFloat(ref.h)
        var scale: CGFloat = min((width - 32 - 14 - 26) / (w + rw), 232 / max(h, rh), 38)
        let cell: CGFloat = scale >= 7 ? 1 : scale >= 1.6 ? 5 : 10
        scale = max(1, (scale * cell).rounded(.down)) / cell
        let height: CGFloat = (max(h * scale, rh * scale, 96) + 28 + 46).rounded(), base = height - 46
        let slack: CGFloat = width - 32 - 14 - w * scale - 26 - rw * scale
        let x0: CGFloat = (32 + max(0, slack / 2)).rounded()
        return Plan(scale: scale, cell: cell, major: cell == 1 ? 5 : cell == 5 ? 10 : 50, ow: w * scale, oh: h * scale, rw: rw * scale, rh: rh * scale, height: height, base: base, x0: x0, rx: x0 + w * scale + 26)
    }

    var body: some View {
        let g = Self.plan(b, ref, width + (sk == nil ? 0 : 4)), now = still ? 1400 : t, floor = UIScreen.main.bounds.height
        VStack(alignment: .leading, spacing: sk == nil ? 12 : 7) {
            ZStack(alignment: .topLeading) {
                BoardInk(b: b, small: g.cell * g.scale, big: g.major * g.scale, say: "1 格＝\(Int(g.cell)) 公分", tag: sk == nil ? Color.shelf : Color.ink.opacity(0.055), t: now, x0: g.x0, ow: g.ow, oh: g.oh, base: g.base)
                ThingInk(ref: ref, g: g, t: now, base: g.base).opacity(fresh)
            }
            .frame(height: g.height).background(Color.paper)
            .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.hair, lineWidth: 1) }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .onGeometryChange(for: Bool.self) { $0.frame(in: .global).minY + $0.size.height * 0.3 < floor } action: { if $0 { start() } }
            .accessibilityElement(children: .ignore).accessibilityLabel("比大小：旁邊是\(ref.name)，\(ref.note)。方格 1 格是 \(Int(g.cell)) 公分。")
            ScrollView(.horizontal) {
                if let sk {
                    HStack(spacing: 8) {
                        Text("比大小").font(sk.plain(14)).foregroundStyle(sk.ink).padding(.trailing, 4).accessibilityHidden(true)
                        ForEach(Array(b.refs.enumerated()), id: \.element.id) { i, r in StoreCat(text: r.name, on: r.id == ref.id, sk: sk, i: i + 1, panel: true) { pick(r.id) } }
                    }
                } else {
                    HStack(spacing: 6) {
                        Text("比大小").leaded(12, 14.4, .bold).padding(.trailing, 4).accessibilityHidden(true)
                        ForEach(b.refs) { r in Chip(text: r.name, on: r.id == ref.id) { pick(r.id) } }
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
    }
    private func start() { if t == 0, !still { withAnimation(.linear(duration: 1.4)) { t = 1400 } } }
    /// 換一樣來比：大小、位置慢慢變過去，新的那一樣慢慢出來
    private func pick(_ id: String) {
        guard id != ref.id else { return }
        if still { at = id; return }
        fresh = 0
        withAnimation(.linear(duration: 0.3)) { fresh = 1 }
        withAnimation(.timingCurve(0.22, 1, 0.36, 1, duration: 0.42)) { at = id }
    }
}

/// 黑字外面一圈白的，壓在線上也看得清楚
private func edged(_ c: GraphicsContext, _ s: Text, at p: CGPoint, _ anchor: UnitPoint) {
    let white = c.resolve(s.foregroundStyle(Color.paper))
    for i in 0..<12 { let a = CGFloat(i) * .pi / 6; c.draw(white, at: CGPoint(x: p.x + cos(a) * 2.4, y: p.y + sin(a) * 2.4), anchor: anchor) }
    c.draw(s.foregroundStyle(Color.ink), at: p, anchor: anchor)
}

/// 方格紙上的格線、地面、尺寸線、商品
private struct BoardInk: View, Animatable {
    let b: SizeBlock.Board, small: CGFloat, big: CGFloat, say: String, tag: Color
    var t: Double, x0: CGFloat, ow: CGFloat, oh: CGFloat, base: CGFloat
    private static let slap = UnitCurve.bezier(startControlPoint: UnitPoint(x: 0.2, y: 1.5), endControlPoint: UnitPoint(x: 0.35, y: 1))
    typealias Two = AnimatablePair<CGFloat, CGFloat>
    var animatableData: AnimatablePair<Double, AnimatablePair<Two, Two>> {
        get { AnimatablePair(t, AnimatablePair(Two(x0, ow), Two(oh, base))) }
        set { t = newValue.first; x0 = newValue.second.first.first; ow = newValue.second.first.second; oh = newValue.second.second.first; base = newValue.second.second.second }
    }
    var body: some View {
        ZStack(alignment: .topLeading) {
            Canvas { c, s in squares(c, s) }
            narrow(say, 12).tracking(0.24).lineLimit(1).fixedSize().frame(height: 15.6).padding(.horizontal, 9).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: 10, style: .continuous).fill(tag) }.foregroundStyle(Color.ink).padding(10)
            Canvas { c, s in lines(c, s) }
            goods
        }
    }
    private func squares(_ c: GraphicsContext, _ size: CGSize) {
        for (step, k) in [(small, 0.2), (big, 0.42)] where step > 2 {
            var p = Path()
            var x = x0.truncatingRemainder(dividingBy: step)
            while x < size.width { p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: size.height)); x += step }
            var y = base.truncatingRemainder(dividingBy: step)
            while y < size.height { p.move(to: CGPoint(x: 0, y: y)); p.addLine(to: CGPoint(x: size.width, y: y)); y += step }
            c.stroke(p, with: .color(Color(hex: "#96b2c4").opacity(k)), lineWidth: 1)
        }
    }
    private func lines(_ c: GraphicsContext, _ size: CGSize) {
        var ground = Path()
        ground.move(to: CGPoint(x: 8, y: base)); ground.addLine(to: CGPoint(x: size.width - 8, y: base))
        c.stroke(ground, with: .color(.ink), lineWidth: 1.5)
        // 尺寸線：量過的那一邊才畫。短槓、長線、短槓，一筆畫過去，數字最後才出來
        if let s = b.hText {
            let x = x0 - 13, top = base - oh
            ruler(c, [CGPoint(x: x - 4.5, y: top), CGPoint(x: x + 4.5, y: top), CGPoint(x: x, y: top), CGPoint(x: x, y: base), CGPoint(x: x - 4.5, y: base), CGPoint(x: x + 4.5, y: base)], 300)
            var up = c
            up.opacity = moved(t, 700, 220, .linear)
            up.translateBy(x: x, y: base - oh / 2)
            up.rotate(by: .degrees(-90))
            edged(up, Text(s).font(.cut("slim", 13)), at: CGPoint(x: 0, y: -0.35), .center)
        }
        if let s = b.wText {
            let y = base + 13, end = x0 + ow
            ruler(c, [CGPoint(x: x0, y: y - 4.5), CGPoint(x: x0, y: y + 4.5), CGPoint(x: x0, y: y), CGPoint(x: end, y: y), CGPoint(x: end, y: y - 4.5), CGPoint(x: end, y: y + 4.5)], 440)
            var flat = c
            flat.opacity = moved(t, 840, 220, .linear)
            edged(flat, Text(s).font(.cut("slim", 13)), at: CGPoint(x: x0 + ow / 2, y: y - 0.35), .center)
        }
    }
    private func ruler(_ c: GraphicsContext, _ dots: [CGPoint], _ at: Double) {
        let p = moved(t, at, 640)
        guard p > 0 else { return }
        var line = Path()
        for i in stride(from: 0, to: dots.count - 1, by: 2) { line.move(to: dots[i]); line.addLine(to: dots[i + 1]) }
        c.stroke(p < 1 ? line.trimmedPath(from: 0, to: p) : line, with: .color(.ink), lineWidth: 1.25)
    }
    @ViewBuilder private var inside: some View {
        if b.bare { Slants() } else { Pic(shot: b.shot, size: 220, shadow: false).padding(.horizontal, max(0, ow * 0.08)).padding(.vertical, max(0, oh * 0.08)) }
    }
    /// 商品從上面放下來，壓一下
    private var goods: some View {
        let p = moved(t, 0, 480, Self.slap)
        return Group {
            if b.boxed {
                inside
                    .background { Rectangle().fill(Color.paper) }.overlay { Rectangle().strokeBorder(Color.ink, style: StrokeStyle(lineWidth: 1.5, dash: [4.5, 3])) }
            } else { Pic(shot: b.shot, size: 260) }
        }
        .frame(width: max(0, ow), height: max(0, oh)).rotationEffect(.degrees((p - 1) * 5)).offset(x: x0, y: base - oh + (p - 1) * 20).opacity(moved(t, 0, 180, .linear))
    }
}

/// 還沒放照片的：框裡面畫淡淡的斜線
private struct Slants: View {
    var body: some View {
        Canvas { c, s in
            var p = Path(), x: CGFloat = 0
            while x < s.width + s.height { p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x - s.height, y: s.height)); x += 8.5 * 1.4142 }
            c.stroke(p, with: .color(.ink.opacity(0.1)), lineWidth: 1.5)
        }
        .padding(1)
    }
}

/// 旁邊比大小的東西：黑線白底，像說明書上的線條圖；下面寫它叫什麼、多大
private struct ThingInk: View, Animatable {
    let ref: SizeBlock.Ref, g: SizeBoard.Plan
    var t: Double, base: CGFloat
    var animatableData: AnimatablePair<Double, CGFloat> {
        get { AnimatablePair(t, base) }
        set { t = newValue.first; base = newValue.second }
    }
    var body: some View { Canvas { c, s in draw(c, s) }.opacity(moved(t, 220, 300, .linear)) }

    private func draw(_ c: GraphicsContext, _ size: CGSize) {
        let one = Self.thing(ref.id), k = g.scale, y = base - g.rh, spot = CGAffineTransform(translationX: g.rx, y: y).scaledBy(x: k, y: k)
        let body = one.main.applying(spot)
        c.fill(body, with: .color(.paper))
        c.stroke(body, with: .color(.ink), style: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
        c.stroke(one.thin.applying(spot), with: .color(.ink), style: StrokeStyle(lineWidth: 1, lineCap: .round, lineJoin: .round))
        c.fill(one.dark.applying(spot), with: .color(.ink))
        if ref.id == "coin" { word(c, Text("10").font(.cut("fat", (1.15 * k).rounded())), x: g.rx + 1.3 * k, base: y + 1.72 * k, .top) }
        let right = min(size.width - 6, g.rx + g.rw)
        word(c, narrow(ref.name, 13), x: right, base: base + 18, .topTrailing, edge: true)
        word(c, narrow(ref.note, 13), x: right, base: base + 34, .topTrailing, edge: true)
    }
    /// 一行字，底線放在 base
    private func word(_ c: GraphicsContext, _ s: Text, x: CGFloat, base: CGFloat, _ anchor: UnitPoint, edge: Bool = false) {
        let box = CGSize(width: 400, height: 80), p = CGPoint(x: x, y: base - c.resolve(s).firstBaseline(in: box))
        if edge { edged(c, s, at: p, anchor) } else { c.draw(s.foregroundStyle(Color.ink), at: p, anchor: anchor) }
    }
    /// 外框、細線、塗黑的（單位：公分），跟 app/js/core/sizes.js 的 REFS 同一組
    private static func thing(_ id: String) -> (main: Path, thin: Path, dark: Path) {
        func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> Path { Path(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerRadius: r) }
        func ring(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat) -> Path { Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)) }
        func both(_ a: Path, _ d: String) -> Path { var p = a; p.addPath(Path(svg: d)); return p }
        switch id {
        case "coin": return (ring(1.3, 1.3, 1.3), ring(1.3, 1.3, 1.05), Path())
        case "card": return (box(0, 0, 8.56, 5.4, 0.36), both(box(0.9, 1.5, 1.25, 0.95, 0.16), "M0.9 3.55H2.4M2.8 3.55H4.3M4.7 3.55H6.2M6.6 3.55H7.7M0.9 4.4H3.5"), Path())
        case "a4": return (Path(svg: "M0 0H17L21 4V29.7H0Z"), Path(svg: "M17 0V4H21M3 8H16M3 11H18M3 14H18M3 17H13"), Path())
        case "body": return (both(ring(23, 12, 11), "M10 28H36Q44 28 44 37V81Q44 85 40 85Q36 85 36 81V46H34V154Q34 160 28.5 160Q23 160 23 154V96H21V154Q21 160 15.5 160Q10 160 10 154V46H8V81Q8 85 4 85Q0 85 0 81V37Q0 28 10 28Z"), Path(), Path())
        default: return (box(0, 0, 7.2, 14.8, 1.05), both(box(0.36, 0.36, 6.48, 14.08, 0.75), "M2.5 13.75H4.7"), box(2.7, 0.8, 1.8, 0.46, 0.23))
        }
    }
}
