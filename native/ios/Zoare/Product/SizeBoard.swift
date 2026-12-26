import SwiftUI

/// 尺寸規格：方格紙比大小 → 寬深高的大數字 → 規格表
struct SizePart: View {
    let s: SizeBlock
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let b = s.board { SizeBoard(b: b) }
            if !s.nums.isEmpty {
                HStack(alignment: .lastTextBaseline, spacing: 10) {
                    ForEach(Array(s.nums.enumerated()), id: \.offset) { i, n in
                        if i > 0 { Text("×").font(.note).foregroundStyle(Color.ink2) }
                        VStack(alignment: .leading, spacing: 0) { Text(n.k).font(.caption).foregroundStyle(Color.ink2); Text(n.v).font(.fat(32)) }
                    }
                    Text("公分").font(.note).foregroundStyle(Color.ink2)
                }
                .lineLimit(1).minimumScaleFactor(0.6).accessibilityElement(children: .ignore).accessibilityLabel(s.text)
            }
            if !s.rows.isEmpty { VStack(spacing: 0) { ForEach(Array(s.rows.enumerated()), id: \.offset) { _, r in SpecRow(k: r.k) { Text(r.v) } } } }
            Text(s.foot).font(.note).foregroundStyle(Color.ink2)
        }
    }
}

/// 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換
struct SizeBoard: View {
    let b: SizeBlock.Board
    @State private var at = ""
    @State private var width: CGFloat = 350
    @State private var drawn = false
    @Environment(\.accessibilityReduceMotion) private var still

    private var ref: SizeBlock.Ref { b.refs.first { $0.id == (at.isEmpty ? b.at : at) } ?? b.refs[0] }

    /// 算好每一樣東西放哪裡：一格剛好是幾公分、線在哪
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
        let g = Self.plan(b, ref, width)
        VStack(alignment: .leading, spacing: 12) {
            ZStack(alignment: .topLeading) {
                Canvas { ctx, size in Self.paper(ctx, size, g); Self.other(ctx, size, g, ref) }
                Group {
                    if b.boxed { Pic(shot: b.shot, size: 220).overlay { Rectangle().stroke(Color.ink, style: StrokeStyle(lineWidth: 1.2, dash: [4, 4])) } }
                    else { Pic(shot: b.shot, size: 260) }
                }
                .frame(width: g.ow, height: g.oh).scaleEffect(drawn || still ? 1 : 0.6, anchor: .bottom).offset(x: g.x0, y: g.base - g.oh)
                Dims(b: b, g: g).trim(from: 0, to: drawn || still ? 1 : 0).stroke(Color.stamp, style: StrokeStyle(lineWidth: 1.4, lineCap: .round))
                if let t = b.hText { Text(t).font(.slim(12)).foregroundStyle(Color.stamp).padding(.horizontal, 3).background(Color.paper).rotationEffect(.degrees(-90)).fixedSize().position(x: g.x0 - 13, y: g.base - g.oh / 2) }
                if let t = b.wText { Text(t).font(.slim(12)).foregroundStyle(Color.stamp).padding(.horizontal, 3).background(Color.paper).fixedSize().position(x: g.x0 + g.ow / 2, y: g.base + 13) }
                Text("1 格＝\(Int(g.cell)) 公分").font(.slim(12)).padding(.horizontal, 7).padding(.vertical, 4).background { Capsule().fill(Color.paper) }.padding(8)
            }
            .frame(height: g.height).background(Color.paper)
            .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).stroke(Color.hair, lineWidth: 1) }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .accessibilityElement(children: .ignore).accessibilityLabel("比大小：旁邊是\(ref.name)，\(ref.note)。方格 1 格是 \(Int(g.cell)) 公分。")
            HStack(spacing: 8) {
                Text("比大小").font(.caption.weight(.semibold)).accessibilityHidden(true)
                ForEach(b.refs) { r in Chip(text: r.name, icon: nil, on: r.id == ref.id) { withAnimation(.glide) { at = r.id } } }
            }
        }
        .animation(.glide, value: at)
        .onAppear { withAnimation(.spring(response: 0.9, dampingFraction: 0.75).delay(0.25)) { drawn = true } }
    }

    private static func paper(_ ctx: GraphicsContext, _ size: CGSize, _ g: Plan) {
        for (step, color) in [(g.cell * g.scale, Color(hex: "#dfe9ee")), (g.major * g.scale, Color(hex: "#c3d6de"))] where step > 2 {
            var p = Path()
            var x = g.x0.truncatingRemainder(dividingBy: step)
            while x < size.width { p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: size.height)); x += step }
            var y = g.base.truncatingRemainder(dividingBy: step)
            while y < size.height { p.move(to: CGPoint(x: 0, y: y)); p.addLine(to: CGPoint(x: size.width, y: y)); y += step }
            ctx.stroke(p, with: .color(color), lineWidth: 0.7)
        }
        var ground = Path()
        ground.move(to: CGPoint(x: 8, y: g.base)); ground.addLine(to: CGPoint(x: size.width - 8, y: g.base))
        ctx.stroke(ground, with: .color(.ink), lineWidth: 1.4)
    }
    /// 旁邊比大小的東西：只畫線
    private static func other(_ ctx: GraphicsContext, _ size: CGSize, _ g: Plan, _ ref: SizeBlock.Ref) {
        let box = CGRect(x: g.rx, y: g.base - g.rh, width: g.rw, height: g.rh), s = g.scale
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: box.minX + x * s, y: box.minY + y * s) }
        var main = Path(), thin = Path()
        switch ref.id {
        case "coin":
            main.addEllipse(in: box); thin.addEllipse(in: box.insetBy(dx: 0.25 * s, dy: 0.25 * s))
            ctx.draw(Text("10").font(.system(size: max(8, 1.1 * s), weight: .bold)), at: CGPoint(x: box.midX, y: box.midY))
        case "card":
            main.addRoundedRect(in: box, cornerSize: CGSize(width: 0.36 * s, height: 0.36 * s))
            thin.addRoundedRect(in: CGRect(x: box.minX + 0.9 * s, y: box.minY + 1.5 * s, width: 1.25 * s, height: 0.95 * s), cornerSize: CGSize(width: 0.16 * s, height: 0.16 * s))
            for x in [0.9, 2.8, 4.7, 6.6] { thin.move(to: at(x, 3.55)); thin.addLine(to: at(x + 1.3, 3.55)) }
        case "phone":
            main.addRoundedRect(in: box, cornerSize: CGSize(width: 1.05 * s, height: 1.05 * s))
            thin.addRoundedRect(in: box.insetBy(dx: 0.36 * s, dy: 0.36 * s), cornerSize: CGSize(width: 0.75 * s, height: 0.75 * s))
            ctx.fill(Path(roundedRect: CGRect(x: box.minX + 2.7 * s, y: box.minY + 0.8 * s, width: 1.8 * s, height: 0.46 * s), cornerRadius: 0.23 * s), with: .color(.ink))
        case "a4":
            main.addLines([at(0, 0), at(17, 0), at(21, 4), at(21, 29.7), at(0, 29.7)]); main.closeSubpath()
            thin.addLines([at(17, 0), at(17, 4), at(21, 4)])
            for (y, x) in [(8.0, 16.0), (11, 18), (14, 18), (17, 13)] { thin.move(to: at(3, y)); thin.addLine(to: at(x, y)) }
        default:
            main.addEllipse(in: CGRect(x: box.minX + 12 * s, y: box.minY + s, width: 22 * s, height: 22 * s))
            main.addRoundedRect(in: CGRect(x: box.minX + 8 * s, y: box.minY + 28 * s, width: 30 * s, height: 70 * s), cornerSize: CGSize(width: 9 * s, height: 9 * s))
            for x in [11.0, 24.0] { main.addRoundedRect(in: CGRect(x: box.minX + x * s, y: box.minY + 96 * s, width: 11 * s, height: 64 * s), cornerSize: CGSize(width: 5 * s, height: 5 * s)) }
        }
        ctx.fill(main, with: .color(.white.opacity(0.75)))
        ctx.stroke(main, with: .color(.ink), lineWidth: 1.4)
        ctx.stroke(thin, with: .color(.ink.opacity(0.45)), lineWidth: 1)
        let right = min(size.width - 8, max(g.rx + g.rw, 90))
        ctx.draw(Text(ref.name).font(.caption.weight(.semibold)), at: CGPoint(x: right, y: g.base + 14), anchor: .trailing)
        ctx.draw(Text(ref.note).font(.system(size: 11)).foregroundStyle(Color.ink2), at: CGPoint(x: right, y: g.base + 30), anchor: .trailing)
    }
}
/// 尺寸線：兩頭有短槓。量過的那一邊才畫
private struct Dims: Shape {
    let b: SizeBlock.Board, g: SizeBoard.Plan
    func path(in r: CGRect) -> Path {
        var p = Path()
        if b.hText != nil { let x = g.x0 - 13, top = g.base - g.oh; p.move(to: CGPoint(x: x - 4, y: top)); p.addLine(to: CGPoint(x: x + 4, y: top)); p.move(to: CGPoint(x: x, y: top)); p.addLine(to: CGPoint(x: x, y: g.base)) }
        if b.wText != nil { let y = g.base + 13; for x in [g.x0, g.x0 + g.ow] { p.move(to: CGPoint(x: x, y: y - 4)); p.addLine(to: CGPoint(x: x, y: y + 4)) }; p.move(to: CGPoint(x: g.x0, y: y)); p.addLine(to: CGPoint(x: g.x0 + g.ow, y: y)) }
        return p
    }
}
