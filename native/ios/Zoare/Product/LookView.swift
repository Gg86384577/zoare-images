import SwiftUI

/// 女裝商品頁：大圖 → 品名、價格、規格 → 尺寸表 → 選顏色和尺寸（可以加好幾種）→ 其他款式
struct LookView: View {
    let id: String
    @State private var color = ""
    @State private var size = ""
    @State private var picks: [Pick] = []
    @State private var wide: CGFloat = 350
    struct Pick: Equatable, Identifiable { var key: String, n: Int; var id: String { key } }
    var body: some View {
        Load("wproduct", ["id": .str(id), "color": .str(color), "size": .str(size), "picks": .list(picks.map { .dict(["key": .str($0.key), "n": .int($0.n)]) }), "w": .num(Double(wide))]) { (m: Maybe<Look>) in
            if let l = m.it { LookBody(m: l, color: $color, size: $size, picks: $picks) } else { Gone(text: m.gone ?? "") }
        }
        .onGeometryChange(for: CGFloat.self) { ($0.size.width - Gap.side * 2).rounded() } action: { if $0 > 200, $0 != wide { wide = $0 } }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}

private struct LookBody: View {
    let m: Look
    @Binding var color: String
    @Binding var size: String
    @Binding var picks: [LookView.Pick]
    @Environment(Shell.self) private var shell
    @State private var ask: Ask?

    var body: some View {
        ProductPage(id: m.id, title: m.title, series: m.series, by: m.by, line: "women", shots: m.shots, page: m.pg, fav: m.fav, share: m.share, height: 455) {} rest: {
            VStack(alignment: .leading, spacing: 14) {
                if let n = m.price { HStack(alignment: .center) { Price(n: n, size: 56, tag: "件").minimumScaleFactor(0.6); Spacer(minLength: 8); if let v = m.vip { SideNote(title: v.title, text: v.text, go: v.go ? { shell.go("member") } : nil) } } }
                else if let q = m.quote { VStack(alignment: .leading, spacing: 6) { Text("私訊報價").font(.ming(27)); Text(q).font(.subheadline).foregroundStyle(Color.ink2) } }
                SpecTable(rows: m.rows) { ask = m.ask }.padding(.top, 4)
            }
            .padding(.horizontal, Gap.side).padding(.top, 14)
            VStack(alignment: .leading, spacing: 46) {
                if let c = m.chart { chart(c).id("s1") }
                choose.id("s2")
                if !m.more.isEmpty { VStack(alignment: .leading, spacing: 14) { Head(title: "其他款式", more: "看全部") { shell.toTab("browse", ["line": "women", "cat": ""]) }; CardShelf(cards: m.more, spot: "more") } }
            }
            .padding(.horizontal, Gap.side).padding(.top, 46).padding(.bottom, 40)
        } foot: {
            if let q = m.quoteAsk {
                VStack(spacing: 9) { Text(m.cta.note).font(.note.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading); Button { ask = q } label: { Label(m.cta.label, systemImage: "message.fill") }.buttonStyle(ZoButton(kind: .line, tall: true, wide: true)) }.padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
            } else { BuyBar(note: m.cta.note, sum: m.n > 0 ? m.cta.sum : nil, label: m.cta.label, ok: m.cta.ok, add: add) {} }
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }

    // MARK: 尺寸表

    private func chart(_ c: Look.Chart) -> some View {
        Part(title: "尺寸表", sub: "衣服平放量的，單位公分") {
            if let d = c.draw { Garment(d: d) }
            VStack(spacing: 0) {
                HStack(spacing: 8) { Text("尺寸").font(.note.weight(.bold)).frame(width: 74, alignment: .leading); ForEach(c.cols, id: \.k) { k in HStack(spacing: 5) { if !k.letter.isEmpty { letter(k.letter, 19) }; Text(k.k).font(.note.weight(.semibold)) }.lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .trailing) } }.padding(.vertical, 11)
                ForEach(c.rows, id: \.size) { r in
                    Hair()
                    HStack(spacing: 8) { Text(r.size).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7).frame(width: 74, alignment: .leading); ForEach(Array(r.v.enumerated()), id: \.offset) { _, v in Text(v).font(.fat(19)).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .trailing) } }.padding(.vertical, 11)
                        .accessibilityElement(children: .ignore).accessibilityLabel("\(r.size)：" + zip(c.cols, r.v).map { "\($0.k) \($1)" }.joined(separator: "、"))
                }
                Hair()
            }
            VStack(alignment: .leading, spacing: 9) { ForEach(c.how, id: \.k) { h in HStack(alignment: .firstTextBaseline, spacing: 9) { letter(h.letter, 21); Text(h.k).font(.note.weight(.bold)).frame(width: 52, alignment: .leading); Text(h.text).font(.note).foregroundStyle(Color.ink2) }.accessibilityElement(children: .combine) } }
            c.foot.enumerated().reduce(Text("")) { t, x in t + (x.offset == 1 ? Text(x.element).bold() : Text(x.element)) }.font(.note).foregroundStyle(Color.ink2)
            if !m.chartRows.isEmpty { SpecTable(rows: m.chartRows) }
        }
    }
    private func letter(_ t: String, _ side: CGFloat) -> some View { Text(t).font(.slim(side * 0.56)).frame(width: side, height: side).background { Circle().fill(Color.shelf) } }

    // MARK: 選顏色和尺寸

    private var choose: some View {
        Part(title: "選顏色和尺寸", sub: "一次加一種，可以加好幾種") {
            group("顏色", m.colors, at: m.color) { color = $0 }
            group("尺寸", m.sizes, at: m.size) { size = $0 }
            Button { addOne() } label: { Label(m.combo, systemImage: "plus") }.buttonStyle(.softWide).disabled(!m.ready)
            if !picks.isEmpty {
                VStack(spacing: 0) {
                    ForEach(picks) { p in
                        HStack(spacing: 10) { Text(p.key).font(.subheadline.weight(.bold)).lineLimit(2); Spacer(minLength: 6); Counter(n: p.n, unit: "件", minus: true, plus: p.n < 999, tall: 44, of: p.key) { d in change(p.key, p.n + d) } }.padding(.vertical, 10).transition(.move(edge: .top).combined(with: .opacity))
                        Hair()
                    }
                }
            }
            VStack(alignment: .leading, spacing: 9) { Text(m.rule.title).font(.subheadline); Bar(pct: m.rule.pct, height: 10, color: m.rule.ok ? shell.theme["alt"].vivid : .ink); Text(m.rule.text).font(.subheadline.weight(m.rule.ok ? .bold : .regular)) }.padding(.top, 4)
        }
    }
    private func group(_ name: String, _ list: [Named], at: String, pick: @escaping (String) -> Void) -> some View {
        VStack(alignment: .leading, spacing: 6) { Text(name).font(.subheadline.weight(.bold)); Flow { ForEach(list) { x in Chip(text: x.name, on: x.id == at) { pick(x.id) } } } }.frame(maxWidth: .infinity, alignment: .leading)
    }
    private func addOne() { guard m.ready, !m.key.isEmpty else { return }; change(m.key, (picks.first { $0.key == m.key }?.n ?? 0) + 1) }
    private func change(_ key: String, _ n: Int) {
        withAnimation(.glide) {
            if n <= 0 { picks.removeAll { $0.key == key } } else if let i = picks.firstIndex(where: { $0.key == key }) { picks[i].n = n } else { picks.append(.init(key: key, n: n)) }
        }
    }
    private func add() {
        let list = picks, n = list.reduce(0) { $0 + $1.n }
        guard n > 0 else { return }
        Task {
            for p in list { guard await shell.act("cartAdd", ["id": .str(m.id), "qty": .int(p.n), "variant": .str(p.key)]) != nil else { return } }
            if let s = m.shots.first { shell.fly(s) }
            shell.say("已加入 \(n) 件", icon: "cart", action: "去看看") { shell.toTab("cart", ["line": "women"]) }
            withAnimation(.glide) { picks = [] }
        }
    }
}

/// 衣服放在方格紙上，一筆一筆畫出來，量的地方有字母
private struct Garment: View {
    let d: Look.Draw
    @State private var drawn = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let on: CGFloat = drawn || still ? 1 : 0
        ZStack(alignment: .topLeading) {
            Squares(cell: d.cell, ox: d.ox).stroke(Color(hex: "#d8e4ea"), lineWidth: 0.7)
            Path(svg: d.d).applying(CGAffineTransform(translationX: d.x, y: d.y).scaledBy(x: d.s, y: d.s)).trim(from: 0, to: on).stroke(Color.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            ForEach(d.marks, id: \.letter) { k in
                Path { p in p.move(to: CGPoint(x: k.x1, y: k.y1)); p.addLine(to: CGPoint(x: k.x2, y: k.y2)) }.stroke(Color.stamp, style: StrokeStyle(lineWidth: 1.4, dash: [4, 3])).opacity(on)
                Text(k.letter).font(.slim(12)).foregroundStyle(.white).frame(width: 21, height: 21).background { Circle().fill(Color.stamp) }.position(x: k.cx, y: k.cy).opacity(on)
            }
        }
        .frame(width: d.w, height: d.h).frame(maxWidth: .infinity)
        .overlay(alignment: .topTrailing) { Text(d.scale).font(.caption2.weight(.semibold)).padding(.horizontal, 8).padding(.vertical, 5).background { Capsule().fill(Color.shelf) }.padding(9) }
        .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous)).overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }
        .onAppear { withAnimation(.easeInOut(duration: 1.1).delay(0.25)) { drawn = true } }.accessibilityHidden(true)
    }
}
private struct Squares: Shape {
    let cell: CGFloat, ox: CGFloat
    func path(in r: CGRect) -> Path {
        var p = Path()
        guard cell > 4 else { return p }
        var x = ox.truncatingRemainder(dividingBy: cell)
        while x < r.maxX { p.move(to: CGPoint(x: x, y: r.minY)); p.addLine(to: CGPoint(x: x, y: r.maxY)); x += cell }
        var y = cell
        while y < r.maxY { p.move(to: CGPoint(x: r.minX, y: y)); p.addLine(to: CGPoint(x: r.maxX, y: y)); y += cell }
        return p
    }
}
