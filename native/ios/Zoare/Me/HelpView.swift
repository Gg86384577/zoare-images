import SwiftUI

/// 怎麼買：八章，上面一排點一下就跳過去，往下滑的時候會跟著亮
struct HelpView: View {
    var body: some View { Load("help") { (m: Help) in HelpBody(m: m) }.background(Color.back).navigationBarTitleDisplayMode(.inline) }
}

private struct HelpBody: View {
    let m: Help
    @Environment(Shell.self) private var shell
    @State private var at = ""                   // 現在看到哪一章；還在最上面的時候都不亮
    @State private var jump = Launch.value("-jump").map(HelpBody.mark)
    /// 每一章開頭的記號。名字不能跟那一章、上面那顆按鈕一樣：一樣的話系統會對準整章，停得太高
    private static func mark(_ id: String) -> String { "at-\(id)" }
    @State private var zone = ""
    @State private var kg = 2
    @State private var line: Ask?
    private var here: String { zone.isEmpty ? m.line : zone }

    var body: some View {
        let foot = UIScreen.main.bounds.height - 40, last = m.chapters.last?.id
        Framed(title: "怎麼買", page: here, jump: $jump, under: 28, down: 100) { past in
            Huge(text: "怎麼買").headline(past)
            Lead("**\(m.lead.first ?? "")**\n\(m.lead.dropFirst().joined(separator: "\n"))")
        } bar: { chips } rest: {
            ForEach(m.chapters) { c in
                VStack(spacing: 0) {
                    Color.clear.frame(height: 0).id(Self.mark(c.id)).accessibilityHidden(true)          // 跳過來的時候對準這裡
                    chapter(c)
                }
                .onGeometryChange(for: Bool.self) { let f = $0.frame(in: .global); return f.minY < 240 && f.maxY + 36 > 240 } action: { on in if on { at = c.id } else if at == c.id { at = "" } }
                .onGeometryChange(for: Bool.self) { c.id == last && $0.frame(in: .global).maxY < foot } action: { on in if on { at = c.id } }
            }
        }
        .sheet(item: $line) { LineSheet(ask: $0) }
    }
    private var chips: some View {
        ScrollViewReader { bar in
            ScrollView(.horizontal) { HStack(spacing: 6) { ForEach(m.chapters) { c in Chip(text: c.name, on: c.id == at) { jump = Self.mark(c.id) }.id(c.id) } }.padding(.horizontal, Gap.side) }
                .scrollIndicators(.hidden).onChange(of: at) { _, id in if !id.isEmpty { withAnimation(.glide) { bar.scrollTo(id, anchor: .center) } } }
        }
        .padding(.horizontal, -Gap.side)
    }

    private func chapter(_ c: Help.Chapter) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .top, spacing: 10) { Num(n: c.no, size: 28, on: true, word: 14).padding(.top, 1); Text(c.title).topic().fixedSize(horizontal: false, vertical: true).accessibilityLabel(bare(c.title)) }.accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            switch c.id {
            case "steps": steps
            case "pool": pool
            case "stock": stock
            case "ship": ship
            case "pay": pay
            case "member": if let t = m.member { member(t) }
            case "defect": VStack(spacing: 0) { ForEach(Array(m.defect.enumerated()), id: \.offset) { i, w in point(i, m.defect.count) { Word17(text: w.title) } text: { w.text } } }
            default: contact
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private func words(_ s: String) -> some View { Rich(s).leaded(15, 24) }
    /// 一條一條的：上面一行（右邊可以有價錢），下面說明，中間隔一條細線
    private func point<H: View>(_ i: Int, _ n: Int, @ViewBuilder head: () -> H, text: () -> String) -> some View {
        VStack(alignment: .leading, spacing: 4) { head(); words(text()).foregroundStyle(Color.ink2) }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, i == 0 ? 0 : 17).padding(.bottom, i == n - 1 ? 0 : 16)
            .overlay(alignment: .top) { if i > 0 { Hair() } }.accessibilityElement(children: .combine)
    }

    @ViewBuilder private var steps: some View {
        let s = m.steps.first { $0.id == here } ?? m.steps.first
        Seg(list: m.steps.map { .init(id: $0.id, name: $0.name) }, at: s?.id ?? "") { id in withAnimation(.glide) { zone = id } }
        VStack(alignment: .leading, spacing: 18) {
            ForEach(Array((s?.list ?? []).enumerated()), id: \.offset) { i, w in
                HStack(alignment: .top, spacing: 12) { Num(n: i + 1, size: 28, word: 13); VStack(alignment: .leading, spacing: 1) { Word17(text: w.title); words(w.text).foregroundStyle(Color.ink2) } }.accessibilityElement(children: .combine)
            }
        }
        .padding(.top, 2).id(s?.id).transition(.opacity)
    }
    @ViewBuilder private var pool: some View {
        PoolDemo(g: m.pool)
        words(m.pool.text)
        SpecRows(rows: m.pool.rows)
        Button(m.pool.go) { shell.go("pools") }.buttonStyle(ZoButton(kind: .ghost))
    }
    @ViewBuilder private var stock: some View {
        VStack(spacing: 0) {
            Hair()
            ForEach(Array(m.stock.rows.enumerated()), id: \.offset) { _, r in
                HStack(alignment: .top, spacing: 0) { VStack(alignment: .leading, spacing: 5) { ForEach(r.marks, id: \.t) { Badge(mark: $0) } }.padding(.top, 1).frame(width: 98, alignment: .leading); Rich(r.text).leaded(14, 21).frame(maxWidth: .infinity, alignment: .leading) }.padding(.vertical, 13).accessibilityElement(children: .combine)
                Hair()
            }
        }
        Box(pad: 18) { VStack(alignment: .leading, spacing: 1) { Word17(text: m.stock.title); words(m.stock.text).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading) }.accessibilityElement(children: .combine)
    }
    @ViewBuilder private var ship: some View {
        let k = m.ship.kgs.first { $0.kg == kg } ?? m.ship.kgs.first
        words(m.ship.text)
        VStack(alignment: .leading, spacing: 8) {
            Text(m.ship.ask).leaded(14, 19.6, .bold)
            Even(per: 4, gap: 8) { ForEach(m.ship.kgs, id: \.kg) { x in heavy(x.kg, x.kg == k?.kg) } }.sensoryFeedback(.selection, trigger: kg)
        }
        if let k {
            Box(pad: 18) {
                VStack(spacing: 0) {
                    HStack(alignment: .top, spacing: 10) { VStack(alignment: .leading, spacing: 0) { Text(m.ship.rows.first ?? "").leaded(14, 21); Text(k.math).leaded(12, 18).fixedSize(horizontal: false, vertical: true) }.foregroundStyle(Color.ink2); Spacer(minLength: 0); price(k.fee) }.padding(.bottom, 11)
                    Hair()
                    HStack(alignment: .top, spacing: 10) { Text(m.ship.rows.last ?? "").leaded(14, 21).foregroundStyle(Color.ink2); Spacer(minLength: 0); price(m.ship.dom) }.padding(.vertical, 11)
                    Hair()
                    HStack(spacing: 10) { Text(m.ship.sum).leaded(14, 19.6, .bold); Spacer(minLength: 0); Yen(k.sum, 34) }.padding(.top, 16)
                }
                .accessibilityElement(children: .combine)
            }
        }
        Clean(m.ship.note).remark()
        Rich(m.ship.coupon).leaded(13, 18.85).foregroundStyle(Color.ink2)
    }
    private func price(_ n: Int) -> some View { Text(nt(n)).font(.slim(15)).frame(minHeight: 22.5).contentTransition(.numericText(value: Double(n))).lineLimit(1).fixedSize() }
    private func heavy(_ n: Int, _ on: Bool) -> some View {
        Button { withAnimation(.snappy) { kg = n } } label: {
            HStack(alignment: .firstTextBaseline, spacing: 4) { Text("\(n)").tracking(-0.2).leaded(.fat, 20, 16); Text("公斤").leaded(13, 15.6) }
                .foregroundStyle(on ? Color.paper : .ink).frame(maxWidth: .infinity, minHeight: 46).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(on ? Color.ink : .shelf) }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
    }
    @ViewBuilder private var pay: some View {
        SpecRows(rows: m.pay.rows, left: 86)
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 12) {
                Text(m.pay.five.first ?? "").remark()
                HStack(spacing: 9) {
                    ForEach(["•••", "••••", "••"], id: \.self) { Text($0).tracking(1).leaded(17, 26.35).foregroundStyle(Color.ink2) }
                    Text("12345").tracking(1.1).leaded(.fat, 28, 22.4).padding(EdgeInsets(top: 11, leading: 14, bottom: 10, trailing: 13)).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["lemon"].soft) }.padding(.leading, 2)
                }
                .lineLimit(1).accessibilityHidden(true)
                Text(m.pay.five.last ?? "").leaded(14, 19.6, .bold)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
        words(m.pay.text)
    }
    @ViewBuilder private func member(_ t: Help.Tiers) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(t.rows.enumerated()), id: \.offset) { i, r in
                point(i, t.rows.count) {
                    HStack(spacing: 8) {
                        Word17(text: r.name).layoutPriority(1)
                        if r.mine { Badge(mark: Mark(k: "pre", t: "你現在")) }
                        Spacer(minLength: 0)
                        if let f = r.fee { HStack(alignment: .bottom, spacing: 2) { Yen(f, 24 * Yen.k(f)); Text("／\(r.per)").leaded(13, 13).foregroundStyle(Color.ink2) } } else { Word17(text: "免費") }
                    }
                } text: { r.text }
            }
        }
        Clean(t.note).remark()
        Button(t.go) { shell.go("member") }.buttonStyle(ZoButton(kind: .ghost))
    }
    @ViewBuilder private var contact: some View {
        Box(pad: 18) { VStack(alignment: .leading, spacing: 4) { Text(m.contact.label).remark(); Text(m.lineId).font(.slim(26)).frame(minHeight: 34).textSelection(.enabled) }.frame(maxWidth: .infinity, alignment: .leading) }.accessibilityElement(children: .combine)
        Button(m.contact.go) { line = Ask(title: m.contact.go, lead: "想問什麼都可以。", message: "你好，我想問：", zone: "") }.buttonStyle(ZoButton(kind: .line, tall: true, wide: true))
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
                HStack(spacing: 8) { Word17(text: g.name); Spacer(minLength: 0); Group { if full { Word17(text: g.full.first ?? "") } else { Text("\(pct)%").tracking(-0.3).leaded(.fat, 24, 19.2).contentTransition(.numericText(value: Double(pct))) } }.frame(minHeight: 24) }
                Bar(pct: pct, height: 8)
                Text(full ? g.full.last ?? "" : g.going).remark()
            }
        }
        .animation(.spring(response: 0.7, dampingFraction: 0.85), value: i).accessibilityHidden(true)
        .task { if still { i = max(0, min(3, list.count - 1)); return }; while !Task.isCancelled { try? await Task.sleep(for: .seconds(i == list.count - 1 ? 3 : 1.4)); i = i + 1 < list.count ? i + 1 : 0 } }
    }
}
