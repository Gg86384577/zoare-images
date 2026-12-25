import SwiftUI

/// 湊單進度：怎麼湊 → 我的單在哪幾組 → 其他組。點一組看裡面有哪些商品
struct PoolsView: View {
    @State private var open: Named?
    var body: some View {
        Load("pools") { (m: Pools) in PoolsBody(m: m) { open = $0 } }
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $open) { p in Load("pool", ["id": .str(p.id)]) { (m: Maybe<PoolSheet>) in PoolPeek(name: p.name, m: m) } }
    }
}
private struct PoolsBody: View {
    let m: Pools
    let open: (Named) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "湊單進度", page: "cover") {
            Text(m.why).font(.subheadline).lineSpacing(3).padding(.top, 8)
            steps.padding(.top, 18)
            HStack(spacing: 0) {
                ForEach(Array(m.kpis.enumerated()), id: \.offset) { i, k in
                    VStack(spacing: 2) { HStack(alignment: .firstTextBaseline, spacing: 1) { Text("\(k.n)").font(.fat(27)).contentTransition(.numericText()); Text(k.unit).font(.fat(16)) }; Text(k.label).font(.caption.weight(.medium)) }.frame(maxWidth: .infinity).accessibilityElement(children: .combine)
                    if i < m.kpis.count - 1 { Rectangle().fill(Color.ink.opacity(0.16)).frame(width: 1, height: 42) }
                }
            }
            .padding(.vertical, 13).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(.white.opacity(0.55)) }.padding(.top, 18)
        } rest: {
            if let n = m.none { Part(title: m.mineTitle) { Box { VStack(alignment: .leading, spacing: 5) { Text(n.title).font(.ming(18, .headline)); Text(n.text).font(.note).foregroundStyle(Color.ink2); Button("去逛逛") { shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ghost)).padding(.top, 8) } } } }
            ForEach(Array(m.parts.enumerated()), id: \.element.id) { i, p in
                Part(title: p.title, sub: p.sub) { VStack(spacing: 26) { ForEach(p.list) { g in Button { open(Named(id: g.id, name: g.name)) } label: { row(g) }.buttonStyle(.card) } } }.id("s\(i + 1)")
            }
        }
        .refreshable { await shell.act("reload") }
    }
    private var steps: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(m.steps.enumerated()), id: \.offset) { i, s in
                VStack(spacing: 6) {
                    HStack(spacing: 4) { line(i > 0); Text("\(i + 1)").font(.slim(13)).frame(width: 28, height: 28).background { Circle().fill(.white.opacity(0.7)) }.fixedSize(); line(i < m.steps.count - 1) }
                    Text(s.label).font(.caption.weight(.bold))
                    Text(s.note).font(.caption2.weight(.medium))
                }
                .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity).accessibilityElement(children: .combine)
            }
        }
    }
    private func line(_ on: Bool) -> some View { Rectangle().fill(on ? Color.ink.opacity(0.3) : .clear).frame(height: 1.5) }
    private func row(_ g: Pools.One) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Standing(shots: g.shots, pct: g.pct)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 7) { Text(g.name).font(.ming(18, .headline)).lineLimit(1); if g.wait { Text("等你付款").font(.caption.weight(.bold)).padding(.horizontal, 7).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].vivid) } } }
                    if let s = g.state { Text(s).font(.note).foregroundStyle(Color.ink2) }
                }
                Spacer(minLength: 8)
                HStack(spacing: 6) { Text(g.n).font(.note); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.foregroundStyle(Color.ink2)
            }
        }
        .contentShape(Rectangle()).accessibilityElement(children: .combine).accessibilityHint("看這一組有哪些商品")
    }
}
private struct PoolPeek: View {
    let name: String, m: Maybe<PoolSheet>
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    private static let cols = [GridItem(.flexible(), spacing: 14, alignment: .top), GridItem(.flexible(), spacing: 14, alignment: .top)]
    var body: some View {
        Sheet(title: m.it?.title ?? name) {
            if let p = m.it {
                VStack(alignment: .leading, spacing: 8) { HStack(alignment: .firstTextBaseline) { Text(p.state).font(.subheadline.weight(.semibold)); Spacer(); Text("\(p.pct)%").font(.fat(31)) }; Bar(pct: p.pct, height: 9) }.accessibilityElement(children: .combine)
                Text(p.say).font(.note).foregroundStyle(Color.ink2)
                LazyVGrid(columns: Self.cols, alignment: .leading, spacing: 22) {
                    ForEach(p.items) { x in
                        Button { dismiss(); shell.go("product", ["id": .str(x.id)]) } label: {
                            VStack(alignment: .leading, spacing: 4) { Tile(shot: x.shot, side: 160); Price(n: x.n, size: 26).padding(.top, 5); Text(x.unit).font(.caption).foregroundStyle(Color.ink2); Text(x.name).font(.note.weight(.semibold)).lineLimit(2) }.multilineTextAlignment(.leading)
                        }
                        .buttonStyle(.card).accessibilityElement(children: .combine)
                    }
                }
                if let more = p.more { Button(more) { dismiss(); shell.toTab("browse", ["pool": .str(p.id), "line": "jp"]) }.buttonStyle(.softWide) }
            } else { Text(m.gone ?? "").font(.body) }
        }
    }
}
