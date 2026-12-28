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
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $panel) { w in switch w { case .source(let s): PickSheet(source: s, cost: cost); case .plat(let p): PlatSheet(id: p) } }
    }
    private func page(_ m: Formulas) -> some View {
        Paged(title: "我的公式", page: "pink") {
            Text("售價＝貨源的公式＋平台手續費").leaded(14, 22.4).foregroundStyle(Color.ink3).padding(.top, 6)
        } rest: {
            Part(title: "試算看看", sub: "換一個進貨價，下面的數字會一起變") {
                Seg(list: m.costs.map { .init(id: String($0), name: nt($0)) }, at: String(m.at)) { cost = Int($0) ?? 300 }
                trial(m)
            }
            .padding(.top, -10)
            Part(title: m.title, sub: m.sub) {
                VStack(spacing: 0) { Hair(); ForEach(m.rows) { r in row(r); Hair() } }
                Button { shell.go("formula", ["id": "new"]) } label: { Label("新增一個公式", systemImage: "plus") }.buttonStyle(.softWide)
            }
            Part(title: "每個平台賣多少", sub: "點左邊的貨源換公式，點上面的平台改手續費") {
                if let t = m.table { FeeTable(t: t, source: { panel = .source($0) }, plat: { panel = .plat($0) }) }
                else { NoteBox(text: "你還沒打開任何平台。點下面的平台把它打開，就會出現對照表。", icon: "exclamationmark.triangle", fill: shell.theme["lemon"].soft, bold: false) }
                Text("手續費是你自己的數字，平台調整費率時記得回來改。").remark().fixedSize(horizontal: false, vertical: true)
                if !m.off.isEmpty { VStack(alignment: .leading, spacing: 1) { Text("還沒打開的平台").leaded(14, 19.6, .bold); Flow(gap: 6, line: 0) { ForEach(m.off) { p in Chip(text: p.name, icon: "plus", on: false) { panel = .plat(p.id) } } } } }
            }
        }
        .animation(.glide, value: m)
    }
    private func trial(_ m: Formulas) -> some View {
        VStack(spacing: 0) {
            ForEach(m.lines, id: \.k) { l in HStack(spacing: 12) { Text(l.k).leaded(14, 19.6).foregroundStyle(Color.ink2); Spacer(minLength: 0); Text(l.v).leaded(14, 19.6, .bold).monospacedDigit().lineLimit(1) }.frame(minHeight: 40).accessibilityElement(children: .combine) }
            Hair(color: .hair2).padding(.top, 6)
            HStack(spacing: 12) { Word17(text: "售價"); Spacer(minLength: 0); Yen(m.price, 40, sign: 14) }.frame(minHeight: 73).accessibilityElement(children: .combine)
            if let p = m.plat {
                Hair(color: .hair2)
                HStack(spacing: 12) { VStack(alignment: .leading, spacing: 4) { Text(p.title).leaded(14, 19.6, .bold); Clean(p.text).remark().fixedSize(horizontal: false, vertical: true) }; Spacer(minLength: 0); Yen(p.price, 24) }.padding(.vertical, 14).accessibilityElement(children: .combine)
            }
        }
        .padding(.horizontal, 18).padding(.vertical, 8).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
    }
    private func row(_ r: Formulas.Row) -> some View {
        Button { shell.go("formula", ["id": .str(r.id)]) } label: {
            HStack(spacing: 14) {
                OpBox(op: r.op)
                VStack(alignment: .leading, spacing: 4) { Word17(text: r.name).lineLimit(1); Text(r.text).remark(); Text(r.used).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 6) { Yen(r.price, 24, sign: 11); GainChip(g: r.gain) }.fixedSize()
            }
            .padding(.vertical, 14).frame(minHeight: 91).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("改這個公式")
    }
}

/// 貨源 × 平台：四個平台以內一個畫面放得下，再多就左右滑（左邊那一欄不動）
private struct FeeTable: View {
    let t: Formulas.Table
    let source: (String) -> Void, plat: (String) -> Void
    private let lead: CGFloat = 76, tall: CGFloat = 63, head: CGFloat = 87
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text("售價 NT$").leaded(12, 16.8).foregroundStyle(Color.ink2).padding(.bottom, 8).frame(width: lead, height: head, alignment: .bottomLeading)
                Hair().frame(width: lead)
                ForEach(t.rows) { r in
                    Button { source(r.id) } label: {
                        VStack(alignment: .leading, spacing: 0) { Text(r.name).leaded(13, 18.2, .bold); Text(r.formula).leaded(12, 16.8).underline(color: .hair2).foregroundStyle(Color.ink2) }.lineLimit(1).minimumScaleFactor(0.8).frame(width: lead, height: tall, alignment: .leading).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityLabel("\(r.name)套「\(r.formula)」，點了換公式")
                    Hair().frame(width: lead)
                }
            }
            if t.plats.count > 4 { ScrollView(.horizontal) { grid(74) }.scrollIndicators(.hidden).padding(.trailing, -Gap.side) } else { grid(nil) }
        }
    }
    private func grid(_ w: CGFloat?) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                ForEach(t.plats) { p in
                    Button { plat(p.id) } label: {
                        VStack(spacing: 2) {
                            PlatDot(p: p.plat, side: 32).padding(.bottom, 4)
                            Text(p.name).leaded(12, 16.8, .bold).lineLimit(1).minimumScaleFactor(0.75)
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
        VStack(spacing: 7) {
            Text(c.price).leaded(.fat, 20, 15.2).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText())
            HStack(spacing: 2) { if c.warn { Image(systemName: "exclamationmark.triangle").font(.system(size: 11, weight: .medium)) }; Text(c.gain).leaded(12, 16.8, c.bad ? .bold : .medium) }.monospacedDigit().foregroundStyle(c.bad ? Color.stamp : .ink2).lineLimit(1).minimumScaleFactor(0.8)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(r.name)在\(t.plats[i].name)賣 NT$\(c.price)，\(c.gain)")
    }
}
private struct FeeWord: View {
    let text: String, paid: Bool
    @Environment(Shell.self) private var shell
    var body: some View { Text(text).leaded(12, 16.8, paid ? .bold : .medium).lineLimit(1).minimumScaleFactor(0.75).foregroundStyle(paid ? Color.ink : .ink2).padding(.horizontal, paid ? 7 : 0).background { if paid { Capsule().fill(shell.theme["lemon"].soft) } } }
}
