import SwiftUI

/// 我的公式：選一個進貨價試算；每個公式一列；最下面是貨源 × 平台對照表（點貨源換公式、點平台改手續費）
struct FormulasView: View {
    @Environment(Shell.self) private var shell
    @State private var cost = 300
    @State private var panel = Which.start
    private enum Which: Identifiable {
        case source(String), plat(String)
        var id: String { switch self { case .source(let x): "s\(x)"; case .plat(let x): "p\(x)" } }
        static var start: Which? { Launch.value("-open").flatMap { $0.hasPrefix("plat:") ? .plat(String($0.dropFirst(5))) : $0.hasPrefix("source:") ? .source(String($0.dropFirst(7))) : nil } }
    }

    var body: some View {
        Load("formulas", ["cost": .int(cost)]) { (m: Formulas) in page(m) }
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $panel) { w in switch w { case .source(let s): PickSheet(source: s, cost: cost); case .plat(let p): PlatSheet(id: p) } }
    }
    private func page(_ m: Formulas) -> some View {
        Paged(title: "我的公式", page: "pink") {
            Text("售價＝貨源的公式＋平台手續費").font(.note).foregroundStyle(Color.ink2).padding(.top, 6)
        } rest: {
            Part(title: "試算看看", sub: "換一個進貨價，下面的數字會一起變") {
                Seg(list: m.costs.map { .init(id: String($0), name: nt($0)) }, at: String(m.at)) { cost = Int($0) ?? 300 }
                trial(m)
            }
            Part(title: m.title, sub: m.sub) {
                VStack(spacing: 0) { ForEach(Array(m.rows.enumerated()), id: \.element.id) { i, r in if i > 0 { Hair() }; row(r) } }
                Button { shell.go("formula", ["id": "new"]) } label: { Label("新增一個公式", systemImage: "plus") }.buttonStyle(.softWide)
            }
            Part(title: "每個平台賣多少", sub: "點左邊的貨源換公式，點上面的平台改手續費") {
                if let t = m.table { FeeTable(t: t, source: { panel = .source($0) }, plat: { panel = .plat($0) }) }
                else { Box(fill: shell.theme["lemon"].soft, pad: 14) { Text("你還沒打開任何平台。點下面的平台把它打開，就會出現對照表。").font(.note) } }
                if !m.off.isEmpty { VStack(alignment: .leading, spacing: 10) { Text("還沒打開的平台").font(.subheadline.weight(.bold)); Flow(gap: 8) { ForEach(m.off) { p in Chip(text: p.name, icon: "plus", on: false) { panel = .plat(p.id) } } } }.padding(.top, 6) }
                Text("手續費是你自己的數字，平台調整費率時記得回來改。").font(.note).foregroundStyle(Color.ink2)
            }
        }
        .animation(.glide, value: m)
    }
    private func trial(_ m: Formulas) -> some View {
        Box { VStack(spacing: 0) {
            ForEach(m.lines, id: \.k) { l in HStack(alignment: .firstTextBaseline, spacing: 12) { Text(l.k).foregroundStyle(Color.ink2); Spacer(minLength: 0); Text(l.v).fontWeight(.bold).monospacedDigit() }.font(.subheadline).frame(minHeight: 38).accessibilityElement(children: .combine) }
            Hair(color: .hair2).padding(.top, 8)
            HStack(alignment: .firstTextBaseline) { Text("售價").font(.ming(18, .headline)); Spacer(); Price(n: m.price, size: 40) }.frame(minHeight: 72).accessibilityElement(children: .combine)
            if let p = m.plat {
                Hair(color: .hair2)
                HStack(alignment: .center, spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text(p.title).font(.subheadline.weight(.bold)); Text(p.text).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); Price(n: p.price, size: 24) }.padding(.top, 14).padding(.bottom, 2).accessibilityElement(children: .combine)
            }
        } }
    }
    private func row(_ r: Formulas.Row) -> some View {
        Button { shell.go("formula", ["id": .str(r.id)]) } label: {
            HStack(spacing: 14) {
                OpBox(op: r.op)
                VStack(alignment: .leading, spacing: 4) { Text(r.name).font(.ming(18, .headline)).lineLimit(1); Text(r.text).font(.note).foregroundStyle(Color.ink2); Text(r.used).font(.tiny).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 6) { Price(n: r.price, size: 24); GainChip(g: r.gain) }.fixedSize()
            }
            .padding(.vertical, 15).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("改這個公式")
    }
}

/// 貨源 × 平台：四個平台以內一個畫面放得下，再多就左右滑（左邊那一欄不動）
private struct FeeTable: View {
    let t: Formulas.Table
    let source: (String) -> Void, plat: (String) -> Void
    private let lead: CGFloat = 78, tall: CGFloat = 70, head: CGFloat = 88
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text("售價 NT$").font(.tiny).foregroundStyle(Color.ink2).padding(.bottom, 8).frame(width: lead, height: head, alignment: .bottomLeading)
                Hair().frame(width: lead)
                ForEach(t.rows) { r in
                    Button { source(r.id) } label: {
                        VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.note.weight(.bold)); Text(r.formula).font(.tiny).underline().foregroundStyle(Color.ink2) }.lineLimit(1).minimumScaleFactor(0.8).frame(width: lead, height: tall, alignment: .leading).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityLabel("\(r.name)套「\(r.formula)」，點了換公式")
                    Hair().frame(width: lead)
                }
            }
            if t.plats.count > 4 { ScrollView(.horizontal) { grid(76) }.scrollIndicators(.hidden).padding(.trailing, -Gap.side) } else { grid(nil) }
        }
    }
    private func grid(_ w: CGFloat?) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(t.plats) { p in
                    Button { plat(p.id) } label: {
                        VStack(spacing: 3) {
                            PlatDot(p: p.plat, side: 32).padding(.bottom, 3)
                            Text(p.name).font(.tiny.weight(.bold)).lineLimit(1).minimumScaleFactor(0.75)
                            FeeWord(text: p.fee, paid: p.paid)
                        }
                        .padding(.bottom, 8).frame(minWidth: w, maxWidth: w ?? .infinity).frame(height: head, alignment: .bottom).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityLabel("\(p.name)，\(p.fee)，點了改手續費")
                }
            }
            Hair()
            ForEach(t.rows) { r in
                HStack(spacing: 0) { ForEach(Array(r.cells.enumerated()), id: \.offset) { i, c in cell(c, r, i).frame(minWidth: w, maxWidth: w ?? .infinity).frame(height: tall) } }
                Hair()
            }
        }
    }
    private func cell(_ c: Formulas.Cell, _ r: Formulas.Line, _ i: Int) -> some View {
        VStack(spacing: 6) {
            Text(c.price).font(.fat(20)).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText())
            HStack(spacing: 2) { if c.warn { Image(systemName: "exclamationmark.circle").font(.system(size: 10, weight: .bold)) }; Text(c.gain) }.font(.tiny).monospacedDigit().foregroundStyle(c.bad ? Color.stamp : .ink2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(r.name)在\(t.plats[i].name)賣 NT$\(c.price)，\(c.gain)")
    }
}
private struct FeeWord: View {
    let text: String, paid: Bool
    @Environment(Shell.self) private var shell
    var body: some View { Text(text).font(paid ? .tiny.weight(.bold) : .tiny).lineLimit(1).minimumScaleFactor(0.75).foregroundStyle(paid ? Color.ink : .ink2).padding(.horizontal, paid ? 7 : 0).padding(.vertical, 1).background { if paid { Capsule().fill(shell.theme["lemon"].vivid) } } }
}
