import SwiftUI

/// 會員方案：三種身分比一比 → 拉一拉算划不划算 → 選一個方案、素材包 → 加入購物車。
/// 不賣方案的 app（ZO_PLANS）：這一頁是「我的會員」，只說他現在的會員怎麼樣
struct MemberView: View {
    @State private var tier: String?             // 還沒動過就讓大腦先幫他選
    @State private var pack: String?
    var body: some View {
        Load("member", args) { (page: MemberPage) in
            if let s = page.mine { MyPassBody(s: s) }
            else if let m = page.plans { MemberBody(m: m, tier: { tier = $0 == m.tier ? "" : $0; if pack == nil { pack = m.pack } }, pack: { pack = $0 == m.pack ? "" : $0; if tier == nil { tier = m.tier } }) { tier = nil; pack = nil } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private var args: Args { var a: Args = [:]; if let tier { a["tier"] = .str(tier) }; if let pack { a["pack"] = .str(pack) }; return a }
}

/// 我的會員：會員票 → 下單的時候照什麼算
private struct MyPassBody: View {
    let s: MyPass
    var body: some View {
        Paged(title: s.title, page: "lemon") {
            Text(s.lead).font(.subheadline.weight(.bold)).padding(.top, 8)
        } rest: {
            if let p = s.pass { PassTicket(p: p) }
            Part(title: s.part) {
                VStack(spacing: 0) { ForEach(s.rows, id: \.self) { r in KV(k: r.first ?? "", v: r.last ?? "").padding(.vertical, 5).overlay(alignment: .top) { Hair() } }; Hair() }
                ForEach(s.notes, id: \.self) { Text($0).font(.note).foregroundStyle(Color.ink2) }
            }
        }
    }
}

private struct MemberBody: View {
    let m: Member
    let tier: (String) -> Void, pack: (String) -> Void, done: () -> Void
    @Environment(Shell.self) private var shell
    @State private var at: Double?
    @State private var busy = false
    private var i: Int { min(m.calc.steps.count - 1, max(0, Int((at ?? Double(m.calc.start)).rounded()))) }

    var body: some View {
        Paged(title: "會員方案", page: "lemon") {
            Text(m.lead.first ?? "").font(.subheadline.weight(.bold)).padding(.top, 8)
            ForEach(m.lead.dropFirst(), id: \.self) { Text($0).font(.subheadline).lineSpacing(2).padding(.top, 2) }
        } rest: {
            VStack(alignment: .leading, spacing: 14) { table; Text(m.only).font(.note).foregroundStyle(Color.ink2) }
            if m.calc.steps.indices.contains(i) { calc.id("s1") }
            Part(title: "選一個方案", sub: "一次一個月，不會自動扣款") {
                ForEach(m.tiers) { p in plan(p, on: tier) }
                Text(m.tierNote).font(.note).foregroundStyle(Color.ink2)
            }.id("s2")
            Part(title: "開團素材包", sub: m.packNote) {
                ForEach(m.packs) { p in plan(p, on: pack) }
            }.id("s3")
        }
        .dock {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 1) { Text(m.cta.note).font(.caption.weight(.semibold)).foregroundStyle(Color.ink2).lineLimit(1); Text(nt(m.cta.sum)).font(.fat(25)).contentTransition(.numericText(value: Double(m.cta.sum))).animation(.snappy, value: m.cta.sum) }.fixedSize().accessibilityElement(children: .combine)
                Button { add() } label: { Text(m.cta.label) }.buttonStyle(.inkTall).disabled(!m.cta.ok || busy)
            }
            .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { shell.toTab("cart") } label: { Image(systemName: "cart").overlay(alignment: .topTrailing) { if m.bag > 0 { Text("\(m.bag)").font(.slim(11)).foregroundStyle(.white).padding(.horizontal, 5).padding(.vertical, 1).background { Capsule().fill(Color.stamp) }.offset(x: 9, y: -8) } } }.accessibilityLabel("購物車，\(m.bag) 樣") } }
    }

    // MARK: 比一比

    private var table: some View {
        let lemon = shell.theme["lemon"].soft, last = m.rows.count - 1
        return Grid(horizontalSpacing: 0, verticalSpacing: 0) {
            GridRow {
                Color.clear.frame(width: 50, height: 1)
                ForEach(m.cols) { c in
                    VStack(alignment: .leading, spacing: 2) { Text(c.name).font(.ming(16, .headline)); Text(c.sub).font(.caption).foregroundStyle(Color.ink2) }.cell(c.on ? lemon : .clear, top: true)
                }
            }
            ForEach(Array(m.rows.enumerated()), id: \.offset) { r, row in
                GridRow {
                    Text(row.k).font(.caption).foregroundStyle(Color.ink2).frame(width: 50, alignment: .leading).padding(.top, 16).frame(maxHeight: .infinity, alignment: .top).overlay(alignment: .top) { Hair() }
                    ForEach(Array(row.cells.enumerated()), id: \.offset) { c, x in value(x).cell(m.cols.indices.contains(c) && m.cols[c].on ? lemon : .clear, bottom: r == last, line: true) }
                }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
    private func value(_ x: Member.Cell) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            if let n = x.n { Price(n: n, size: 21).lineLimit(1).minimumScaleFactor(0.6) }
            else if let b = x.big { HStack(alignment: .firstTextBaseline, spacing: 1) { Text(b).font(.fat(24)); Text(x.unit ?? "").font(.caption.weight(.bold)) } }
            else { Text(x.text ?? "").font(x.strong ? .ming(17, .headline) : .note.weight(x.no ? .regular : .bold)).foregroundStyle(x.no ? Color.ink2 : .ink) }
            if let s = x.sub { Text(s).font(.caption).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: 幫你算

    private var calc: some View {
        let s = m.calc.steps[i]
        return Part(title: "幫你算") {
            Box(pad: 18) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .lastTextBaseline) { Text("你每個月大概買幾件？").font(.subheadline.weight(.bold)); Spacer(minLength: 8); HStack(alignment: .firstTextBaseline, spacing: 3) { Text("\(s.n)").font(.fat(33)).contentTransition(.numericText(value: Double(s.n))); Text("件").font(.subheadline.weight(.bold)) } }
                    Slider(value: Binding(get: { Double(i) }, set: { at = $0 }), in: 0...Double(max(1, m.calc.steps.count - 1)), step: 1).tint(.ink).accessibilityLabel("每個月買幾件").accessibilityValue("\(s.n) 件").sensoryFeedback(.selection, trigger: i)
                    Hair(color: .hair2)
                    HStack(alignment: .center) { VStack(alignment: .leading, spacing: 2) { Text("VIP 一個月省下").font(.subheadline.weight(.bold)); Text(m.calc.avg).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 8); Price(n: s.save, size: 38) }
                    VStack(spacing: 6) { Bar(pct: Int(s.pct), height: 9, back: .shelf2); HStack { Text("NT$0"); Spacer(); Text(m.calc.fee) }.font(.caption).foregroundStyle(Color.ink2) }
                    rich(s.say).font(.subheadline)
                }
                .animation(.snappy, value: i)
            }
            if let b = m.calc.bag { rich(b).font(.note) }
            Text(m.honest).font(.note).foregroundStyle(Color.ink2)
        }
    }

    // MARK: 選方案

    private func plan(_ p: Member.Plan, on pick: @escaping (String) -> Void) -> some View {
        Button { if p.off { if let w = p.why { shell.say(w, icon: "info") } } else { pick(p.id) } } label: {
            Ticket(fill: p.pg == "paper" ? .shelf : shell.theme[p.pg].soft, stub: 92) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(p.title).font(.ming(18, .headline))
                    HStack(alignment: .firstTextBaseline, spacing: 3) { Price(n: p.n, size: 34); if !p.per.isEmpty { Text(p.per).font(.subheadline.weight(.bold)) }; if let d = p.days { Text("・\(d)").font(.subheadline.weight(.bold)) } }
                    Text(p.text).font(.note).fixedSize(horizontal: false, vertical: true)
                    if let w = p.why { Text(w).font(.note.weight(.bold)).padding(.top, 3) }
                }
                .multilineTextAlignment(.leading)
            } side: {
                VStack(spacing: 8) {
                    Image(systemName: p.on || p.inCart ? "checkmark.circle.fill" : "circle").font(.system(size: 30, weight: p.on ? .regular : .light)).contentTransition(.symbolEffect(.replace))
                    Text(p.inCart ? "在車裡了" : p.off ? "不能選" : p.on ? "選好了" : "選這個").font(.note.weight(.bold))
                }
            }
            .opacity(p.off && !p.inCart ? 0.55 : 1)
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(p.on ? .isSelected : []).sensoryFeedback(.selection, trigger: p.on)
    }

    private func add() {
        if m.cta.done { shell.toTab("cart"); return }
        struct Out: Decodable { var goCart: Bool?, text: String? }
        busy = true
        Task {
            if let o = await shell.act("takePlans", ["tier": .str(m.tier), "pack": .str(m.pack)], as: Out.self) { done(); if let t = o.text { shell.say(t) }; if o.goCart == true { shell.toTab("cart", ["line": "jp"]) } }
            busy = false
        }
    }
}
private extension View {
    /// 表格的一格：VIP 那一欄整欄是黃的，頭尾圓角
    func cell(_ fill: Color, top: Bool = false, bottom: Bool = false, line: Bool = false) -> some View {
        self.padding(.horizontal, 10).padding(.vertical, 13).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background { UnevenRoundedRectangle(topLeadingRadius: top ? 16 : 0, bottomLeadingRadius: bottom ? 16 : 0, bottomTrailingRadius: bottom ? 16 : 0, topTrailingRadius: top ? 16 : 0, style: .continuous).fill(fill) }
            .overlay(alignment: .top) { if line { Hair(color: .ink.opacity(0.1)) } }
    }
}
