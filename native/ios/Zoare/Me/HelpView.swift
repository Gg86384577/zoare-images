import SwiftUI

/// 怎麼買：八章，上面一排點一下就跳過去，往下滑的時候會跟著亮
struct HelpView: View {
    var body: some View { Load("help") { (m: Help) in HelpBody(m: m) }.background(Color.paper).navigationBarTitleDisplayMode(.inline) }
}

private struct HelpBody: View {
    let m: Help
    @Environment(Shell.self) private var shell
    @State private var at = "steps"
    @State private var stuck = false
    @State private var safeTop: CGFloat = 0
    @State private var zone = ""
    @State private var kg = 2
    @State private var line: Ask?

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: .sectionHeaders) {
                    VStack(alignment: .leading, spacing: 4) { Text("怎麼買").font(.ming(35, .largeTitle)).accessibilityAddTraits(.isHeader); ForEach(m.lead, id: \.self) { Text($0).font(.subheadline.weight(.medium)) } }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.top, 8).padding(.bottom, 26).block("cover")
                        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { y in let on = y <= safeTop + 0.5; if on != stuck { withAnimation(.easeOut(duration: 0.2)) { stuck = on } } }
                    Section {
                        VStack(alignment: .leading, spacing: 50) { ForEach(m.chapters) { c in chapter(c).id(c.id).onGeometryChange(for: Bool.self) { let f = $0.frame(in: .global); return f.minY < 260 && f.maxY > 260 } action: { if $0 { at = c.id } } } }
                            .padding(.horizontal, Gap.side).padding(.top, 26).padding(.bottom, 60)
                    } header: { chips(reader) }
                }
            }
            .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { safeTop = $0 }
        }
        .toolbar { ToolbarItem(placement: .principal) { Text("怎麼買").font(.ming(17, .headline)).opacity(stuck ? 1 : 0).accessibilityHidden(true) } }
        .sheet(item: $line) { LineSheet(ask: $0) }
    }
    private func chips(_ reader: ScrollViewProxy) -> some View {
        ScrollViewReader { bar in
            ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(m.chapters) { c in Chip(text: c.name, on: c.id == at) { withAnimation(.glide) { reader.scrollTo(c.id, anchor: UnitPoint(x: 0, y: 0.12)) } }.id(c.id) } }.padding(.horizontal, Gap.side) }
                .scrollIndicators(.hidden).padding(.vertical, 9)
                .onChange(of: at) { _, id in withAnimation(.glide) { bar.scrollTo(id, anchor: .center) } }
        }
        .background { if stuck { Rectangle().fill(.ultraThinMaterial).overlay(alignment: .bottom) { Hair(color: .ink.opacity(0.06)) }.ignoresSafeArea(edges: .top) } }
    }

    private func chapter(_ c: Help.Chapter) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline, spacing: 11) { Num(n: c.no, size: 28, on: true); Text(c.title).font(.ming(23)).fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            switch c.id {
            case "steps": steps
            case "pool": pool
            case "stock": stock
            case "ship": ship
            case "pay": pay
            case "member": member
            case "defect": VStack(alignment: .leading, spacing: 16) { ForEach(m.defect, id: \.title) { point($0.title, $0.text) } }
            default: Button { line = Ask(title: m.contact.go, lead: "想問什麼都可以。", message: "你好，我想問：", zone: "") } label: { Label(m.contact.go, systemImage: "message.fill") }.buttonStyle(ZoButton(kind: .line, tall: true, wide: true))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private func point(_ title: String, _ text: String, n: Int? = nil) -> some View {
        HStack(alignment: .top, spacing: 13) { if let n { Num(n: n, size: 28) }; VStack(alignment: .leading, spacing: 3) { Text(title).font(.ming(17, .headline)); rich(text).font(.subheadline).foregroundStyle(Color.ink2) } }.accessibilityElement(children: .combine)
    }
    @ViewBuilder private var steps: some View {
        let id = zone.isEmpty ? m.line : zone, s = m.steps.first { $0.id == id } ?? m.steps.first
        Seg(list: m.steps.map { .init(id: $0.id, name: $0.name) }, at: s?.id ?? "") { zone = $0 }
        VStack(alignment: .leading, spacing: 18) { ForEach(Array((s?.list ?? []).enumerated()), id: \.offset) { i, w in point(w.title, w.text, n: i + 1) } }.id(s?.id).transition(.opacity)
    }
    @ViewBuilder private var pool: some View {
        PoolDemo(g: m.pool)
        rich(m.pool.text).font(.subheadline).lineSpacing(3)
        VStack(spacing: 0) { ForEach(m.pool.rows, id: \.self) { r in KV(k: r.first ?? "", v: r.last ?? "").padding(.vertical, 5).overlay(alignment: .top) { Hair() } }; Hair() }
        Button(m.pool.go) { shell.go("pools") }.buttonStyle(ZoButton(kind: .ghost))
    }
    @ViewBuilder private var stock: some View {
        VStack(spacing: 0) {
            ForEach(Array(m.stock.rows.enumerated()), id: \.offset) { _, r in
                HStack(alignment: .top, spacing: 14) { VStack(alignment: .leading, spacing: 7) { ForEach(r.marks, id: \.t) { Badge(mark: $0) } }.frame(width: 92, alignment: .leading); rich(r.text).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading) }.padding(.vertical, 15).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine)
            }
            Hair()
        }
        Box { VStack(alignment: .leading, spacing: 5) { Text(m.stock.title).font(.ming(17, .headline)); Text(m.stock.text).font(.subheadline).foregroundStyle(Color.ink2) } }
    }
    private static let four = Array(repeating: GridItem(.flexible(), spacing: 8), count: 4)
    @ViewBuilder private var ship: some View {
        let k = m.ship.kgs.first { $0.kg == kg } ?? m.ship.kgs.first
        rich(m.ship.text).font(.subheadline).lineSpacing(3)
        VStack(alignment: .leading, spacing: 10) {
            Text(m.ship.ask).font(.subheadline.weight(.bold))
            LazyVGrid(columns: Self.four, spacing: 8) {
                ForEach(m.ship.kgs, id: \.kg) { x in
                    let on = x.kg == k?.kg
                    Button { withAnimation(.snappy) { kg = x.kg } } label: { HStack(alignment: .firstTextBaseline, spacing: 3) { Text("\(x.kg)").font(.fat(20)); Text("公斤").font(.caption.weight(.semibold)) }.foregroundStyle(on ? Color.paper : .ink).frame(maxWidth: .infinity, minHeight: 48).background { RoundedRectangle(cornerRadius: 13, style: .continuous).fill(on ? Color.ink : .shelf) } }
                        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .sensoryFeedback(.selection, trigger: kg)
        }
        if let k {
            Box(pad: 18) {
                VStack(spacing: 12) {
                    HStack(alignment: .top) { VStack(alignment: .leading, spacing: 2) { Text(m.ship.rows.first ?? "").font(.subheadline); Text(k.math).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 8); Text(nt(k.fee)).font(.subheadline.weight(.bold)) }
                    Hair(color: .hair2)
                    HStack { Text(m.ship.rows.last ?? "").font(.subheadline); Spacer(minLength: 8); Text(nt(m.ship.dom)).font(.subheadline.weight(.bold)) }
                    Hair(color: .hair2)
                    HStack(alignment: .center) { Text(m.ship.sum).font(.subheadline.weight(.bold)); Spacer(minLength: 8); Price(n: k.sum, size: 38) }
                }
                .accessibilityElement(children: .combine)
            }
        }
        Text(m.ship.note).font(.note).foregroundStyle(Color.ink2)
        rich(m.ship.coupon).font(.note)
    }
    @ViewBuilder private var pay: some View {
        VStack(spacing: 0) { ForEach(m.pay.rows, id: \.self) { r in KV(k: r.first ?? "", v: r.last ?? "").padding(.vertical, 5).overlay(alignment: .top) { Hair() } }; Hair() }
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 10) {
                Text(m.pay.five.first ?? "").font(.note).foregroundStyle(Color.ink2)
                HStack(spacing: 0) { Text("0000-0000-").font(.slim(23)).foregroundStyle(Color.ink2); Text("12345").font(.slim(23)).padding(.horizontal, 7).padding(.vertical, 4).background { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(shell.theme["lemon"].vivid) } }.accessibilityHidden(true)
                Text(m.pay.five.last ?? "").font(.subheadline.weight(.bold))
            }
        }
        rich(m.pay.text).font(.subheadline).lineSpacing(3)
    }
    @ViewBuilder private var member: some View {
        VStack(spacing: 0) {
            ForEach(m.member.rows, id: \.name) { r in
                HStack(alignment: .top, spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) { HStack(spacing: 7) { Text(r.name).font(.ming(17, .headline)); if r.mine { Text("你現在").font(.caption.weight(.bold)).padding(.horizontal, 7).padding(.vertical, 3).background { Capsule().fill(shell.theme["lemon"].vivid) } } }; Text(r.text).font(.subheadline).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading)
                    if let f = r.fee { HStack(alignment: .firstTextBaseline, spacing: 1) { Price(n: f, size: 23); Text("／\(r.per)").font(.caption.weight(.semibold)) } } else { Text("免費").font(.ming(18)) }
                }
                .padding(.vertical, 15).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine)
            }
            Hair()
        }
        Text(m.member.note).font(.note).foregroundStyle(Color.ink2)
        Button(m.member.go) { shell.go("member") }.buttonStyle(ZoButton(kind: .ghost))
    }
}
/// 示範的一組：大家陸續付款，進度自己往上走，走到滿
private struct PoolDemo: View {
    let g: Help.Group
    @State private var i = 0
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let list = g.demo, pct = list.isEmpty ? 0 : list[min(i, list.count - 1)], full = pct >= 100
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .firstTextBaseline) { Text(g.name).font(.ming(18, .headline)); Spacer(); Text(full ? g.full.first ?? "" : "\(pct)%").font(full ? .ming(21) : .fat(25)).contentTransition(.numericText(value: Double(pct))) }
                Bar(pct: pct, height: 9, back: .shelf2)
                Text(full ? g.full.last ?? "" : g.going).font(.note).foregroundStyle(Color.ink2)
            }
        }
        .animation(.spring(response: 0.7, dampingFraction: 0.85), value: i).accessibilityElement(children: .combine)
        .task { if still { i = max(0, list.count - 2); return }; while !Task.isCancelled { try? await Task.sleep(for: .seconds(i == list.count - 1 ? 3 : 1.4)); i = i + 1 < list.count ? i + 1 : 0 } }
    }
}
