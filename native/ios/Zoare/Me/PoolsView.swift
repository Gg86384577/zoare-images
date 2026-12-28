import SwiftUI

/// 湊單進度：怎麼湊 → 我的單在哪幾組 → 其他組。點一組看裡面有哪些商品
struct PoolsView: View {
    @State private var open: Named?
    var body: some View {
        Load("pools") { (m: Pools) in PoolsBody(m: m) { open = $0 } }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $open) { p in Load("pool", ["id": .str(p.id)]) { (m: Maybe<PoolSheet>) in PoolPeek(name: p.name, m: m) } }
    }
}
private struct PoolsBody: View {
    let m: Pools
    let open: (Named) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "湊單進度", page: "cover", size: 32) {
            Clean(m.why).leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.top, 16)
            steps.padding(.top, 16)
            now.padding(.top, 16)
        } rest: {
            if let n = m.none { Part(title: m.mineTitle, sub: m.mineSub) { Box(pad: 18) { VStack(alignment: .leading, spacing: 12) { Word17(text: n.title); Clean(n.text).leaded(15, 24).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true); Button("去逛逛") { shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ghost)) } } } }
            ForEach(Array(m.parts.enumerated()), id: \.element.id) { i, p in
                Part(title: p.title, sub: p.sub) { list(p) }.id("s\(i + 1)")
            }
        }
        .refreshable { await shell.act("reload") }
    }
    /// 1 付款 → 2 大家一起湊 → 3 湊滿就叫貨
    private var steps: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(m.steps.enumerated()), id: \.offset) { i, s in
                VStack(spacing: 3) {
                    HStack(spacing: 6) { line(i > 0); Text("\(i + 1)").font(.slim(13)).foregroundStyle(Color.ink3).frame(width: 28, height: 28).background { Circle().fill(.white.opacity(0.55)) }.fixedSize(); line(i < m.steps.count - 1) }.padding(.bottom, 5)
                    Text(s.label).leaded(12, 16.8, .bold)
                    Text(s.note).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3)
                }
                .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity).accessibilityElement(children: .combine)
            }
        }
    }
    private func line(_ on: Bool) -> some View { Rectangle().fill(on ? Color.dark : .clear).frame(height: 1) }
    /// 三個總數：半透明的一條白
    private var now: some View {
        HStack(spacing: 0) {
            ForEach(Array(m.kpis.enumerated()), id: \.offset) { i, k in
                VStack(spacing: 8) { Text("\(k.n)\(k.unit)").tracking(-0.3).leaded(.fat, 25, 20).contentTransition(.numericText(value: Double(k.n))); Text(k.label).leaded(12, 15.6) }
                    .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity).accessibilityElement(children: .combine)
                    .overlay(alignment: .leading) { if i > 0 { Rectangle().fill(Color.ink.opacity(0.14)).frame(width: 1) } }
            }
        }
        .padding(.horizontal, 6).padding(.top, 14).padding(.bottom, 12).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(.white.opacity(0.55)) }
    }
    private static let half = [GridItem(.flexible(), spacing: 18, alignment: .top), GridItem(.flexible(), alignment: .top)]
    /// 還沒有人付款的矮矮一列、少量的兩個一排，其他一組一列
    @ViewBuilder private func list(_ p: Pools.Bunch) -> some View {
        if p.id == "zero" { VStack(spacing: 0) { ForEach(p.list) { g in Button { open(Named(id: g.id, name: g.name)) } label: { zero(g) }.buttonStyle(.card); if g.id != p.list.last?.id { Hair() } } }.padding(.top, -6) }
        else if p.id == "small" { LazyVGrid(columns: Self.half, alignment: .leading, spacing: 28) { ForEach(p.list) { g in Button { open(Named(id: g.id, name: g.name)) } label: { row(g) }.buttonStyle(.card) } } }
        else { VStack(spacing: 26) { ForEach(p.list) { g in Button { open(Named(id: g.id, name: g.name)) } label: { row(g) }.buttonStyle(.card) } } }
    }
    private func row(_ g: Pools.One) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            stand(g)
            if g.small { Clean(g.name).leaded(13, 19.5).multilineTextAlignment(.leading) } else { PoolLine(name: g.name, state: g.state, n: g.n) }
            if g.wait { HStack(spacing: 8) { Slip(text: "還沒付款"); Text("付款後才算進來").leaded(13, 18.85) }.padding(.top, -3) }
        }
        .contentShape(Rectangle()).accessibilityElement(children: .combine).accessibilityHint("看這一組有哪些商品")
    }
    /// 商品站在進度條上；湊滿的不寫 100%，蓋一個章
    @ViewBuilder private func stand(_ g: Pools.One) -> some View {
        let room = g.small ? 74 : min(250, Room.wide - 102)
        Standing(shots: g.shots, pct: g.pct, room: room, tall: g.small ? 64 : 58, size: g.small ? 25 : 30, bar: g.small ? 6 : 8, over: g.small ? 2 : 0, bare: g.full)
            .overlay(alignment: .topTrailing) { if g.full { Stamp(text: "湊滿了", size: g.small ? 16 : 21, color: .stamp, side: g.small ? 6 : 9, top: g.small ? 1 : 2, low: g.small ? 3 : 4).padding(.trailing, 2).frame(height: g.small ? 54 : 46, alignment: .bottom) } }
    }
    private func zero(_ g: Pools.One) -> some View {
        HStack(spacing: 14) {
            MiniRow(minis: g.shots.prefix(3).map { Mini(shot: $0, word: nil) }, side: 38, most: 3)
            Text(g.name).leaded(14, 19.6, .bold).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 3) { Text(g.n).remark(); Onward(box: 14).foregroundStyle(Color.ink2) }.fixedSize()
        }
        .frame(minHeight: 62).contentShape(Rectangle()).accessibilityElement(children: .combine).accessibilityHint("看這一組有哪些商品")
    }
}
/// 點開一組：湊到哪、怎麼湊、有哪些商品
private struct PoolPeek: View {
    let name: String, m: Maybe<PoolSheet>
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Sheet(title: m.it?.title ?? name) {
            if let p = m.it {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(p.pct)%").tracking(-0.4).leaded(.fat, 36, 28.8).contentTransition(.numericText(value: Double(p.pct))).padding(.top, 4).padding(.bottom, 6)
                    Bar(pct: p.pct, height: 10, back: .ink.opacity(0.1), least: 4)
                    HStack(alignment: .firstTextBaseline, spacing: 6) { Clean(p.state).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0); Text(p.goal).lineLimit(1).fixedSize() }.leaded(13, 18.85).foregroundStyle(Color.ink3)
                }
                .accessibilityElement(children: .combine)
                Clean(p.say).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 0) {
                    Hair(color: .ink.opacity(0.12))
                    ForEach(p.items) { x in
                        Button { dismiss(); shell.go("product", ["id": .str(x.id)]) } label: { good(x) }.buttonStyle(.card)
                        Hair(color: .ink.opacity(0.12))
                    }
                }
                if let more = p.more { Button(more) { dismiss(); shell.toTab("browse", ["pool": .str(p.id), "line": "jp"]) }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
            } else { Clean(m.gone ?? "").leaded(15, 24) }
        }
    }
    private func good(_ x: PoolSheet.Item) -> some View {
        HStack(spacing: 12) {
            MiniTile(mini: Mini(shot: x.shot, word: nil), side: 60, fill: .ink.opacity(0.055), corner: Round.tile)
            VStack(alignment: .leading, spacing: 4) { Clean(x.name).leaded(14, 20.3, .semibold).lineLimit(2); Clean(x.unit).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
            Text(nt(x.n)).tracking(-0.25).leaded(.fat, 21, 16.8).lineLimit(1).fixedSize()
        }
        .padding(.vertical, 11).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}
