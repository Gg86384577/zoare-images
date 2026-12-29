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
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
    private var args: Args { var a: Args = [:]; if let tier { a["tier"] = .str(tier) }; if let pack { a["pack"] = .str(pack) }; return a }
}

/// 我的會員：會員票 → 下單的時候照什麼算
private struct MyPassBody: View {
    let s: MyPass
    var body: some View {
        Paged(title: s.title, page: "lemon") { Lead("**\(s.lead)**") } rest: {
            if let p = s.pass { PassTicket(p: p) }
            Part(title: s.part) {
                SpecRows(rows: s.rows)
                if !s.notes.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(s.notes, id: \.self) { Text($0).remark() } } }
            }
        }
    }
}

private struct MemberBody: View {
    let m: Member
    let tier: (String) -> Void, pack: (String) -> Void, done: () -> Void
    @Environment(Shell.self) private var shell
    @State private var at: Int?
    @State private var busy = false
    private var i: Int { min(m.calc.steps.count - 1, max(0, at ?? m.calc.start)) }

    var body: some View {
        Paged(title: "會員方案", page: "lemon") {
            Lead("**\(m.lead.first ?? "")**\(m.lead.dropFirst().joined())")
        } rest: {
            VStack(alignment: .leading, spacing: 16) { table; Text(m.only).remark() }
            if m.calc.steps.indices.contains(i) { calc.id("s1") }
            Part(title: "選一個方案", sub: "一次一個月，不會自動扣款") {
                VStack(spacing: 12) { ForEach(m.tiers) { pass($0) } }
                Text(m.tierNote).remark()
            }.id("s2")
            Part(title: "開團素材包", sub: m.packNote) { Even(per: 2, gap: 8) { ForEach(m.packs) { kit($0) } } }.id("s3")
        }
        .dock(float: true) {
            FloatBar {
                Text(m.cta.note).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3).lineLimit(1).minimumScaleFactor(0.8)
                BarSum(n: m.cta.sum)
            } right: {
                Button { add() } label: { Text(m.cta.label) }.buttonStyle(ZoButton(kind: .ink, tall: true, least: Room.slim ? 140 : 158)).disabled(!m.cta.ok || busy)
            }
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { shell.toTab("cart") } label: { Image(systemName: "cart").overlay(alignment: .topTrailing) { if m.bag > 0 { Text("\(m.bag)").font(.slim(11)).foregroundStyle(.white).padding(.horizontal, 5).padding(.vertical, 1).background { Capsule().fill(Color.stamp) }.offset(x: 9, y: -8) } } }.accessibilityLabel("購物車，\(m.bag) 樣") } }
    }

    // MARK: 比一比

    private var table: some View {
        let lemon = shell.theme["lemon"].soft, last = m.rows.count - 1, first: CGFloat = Room.slim ? 42 : 50
        return VStack(spacing: 0) {
            HStack(spacing: 0) {
                Color.clear.frame(width: first, height: 1)
                Even(per: 3) {
                    ForEach(m.cols) { c in
                        VStack(alignment: .leading, spacing: 2) { Text(c.name).leaded(.song, 16, 22.4); Text(c.sub).leaded(12, 16.8).foregroundStyle(c.on ? Color.ink3 : .ink2) }
                            .cell(c.on ? lemon : nil, top: true).accessibilityElement(children: .combine)
                    }
                }
            }
            .overlay(alignment: .bottom) { Hair() }
            ForEach(Array(m.rows.enumerated()), id: \.offset) { r, row in
                let big = row.cells.contains { $0.n != nil || $0.big != nil }          // 有大數字的那兩列（每月、最少買）高一點
                HStack(alignment: .top, spacing: 0) {
                    Text(row.k).leaded(12, 19.8).foregroundStyle(Color.ink2).frame(width: first, alignment: .leading).padding(.top, 12)
                    Even(per: 3) { ForEach(Array(row.cells.enumerated()), id: \.offset) { c, x in value(x, on(c), big).cell(on(c) ? lemon : nil, bottom: r == last, more: big ? 4 : 0) } }
                }
                .overlay(alignment: .bottom) { if r < last { Hair() } }
                .accessibilityElement(children: .ignore).accessibilityLabel(read(row))
            }
        }
    }
    private func on(_ c: Int) -> Bool { m.cols.indices.contains(c) && m.cols[c].on }
    private func value(_ x: Member.Cell, _ on: Bool, _ big: Bool) -> some View {
        VStack(alignment: .leading, spacing: big ? 7 : 2) {
            Group {
                if let n = x.n { Yen(n, Room.slim ? 19 : 22 * Yen.k(n), sign: 10, foot: true, gap: 1).padding(.top, 7) }
                else if let b = x.big { HStack(alignment: .firstTextBaseline, spacing: 2) { Text(b).leaded(.fat, 22, 17.6); Text(x.unit ?? "").leaded(14, 19.6, .semibold) } }
                else if x.strong { Text(x.text ?? "").leaded(.song, 17, 20.4) }
                else { Text(x.text ?? "").leaded(14, 19.6, .semibold).foregroundStyle(x.no ? Color.ink2 : .ink) }
            }
            .lineLimit(1).minimumScaleFactor(0.7).frame(minHeight: big ? 21.6 : 0, alignment: .topLeading)
            if let s = x.sub { Text(s).leaded(12, 16.8).foregroundStyle(on ? Color.ink3 : .ink2).fixedSize(horizontal: false, vertical: true) }
        }
    }
    /// 旁白一列一列念：每月，非會員 免費，一般會員 NT$100……
    private func read(_ row: Member.Line) -> String {
        let cells = zip(m.cols, row.cells).map { c, x in "\(c.name) \(x.n.map(nt) ?? x.big.map { $0 + (x.unit ?? "") } ?? x.text ?? "")\(x.sub.map { " " + bare($0) } ?? "")" }
        return ([row.k] + cells).joined(separator: "，")
    }

    // MARK: 幫你算

    private var calc: some View {
        let s = m.calc.steps[i]
        return Part(title: "幫你算") {
            Box(pad: 18) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 12) {
                        Text("你每個月大概買幾件？").leaded(14, 19.6, .bold)
                        Spacer(minLength: 0)
                        HStack(alignment: .bottom, spacing: 5) { Text("\(s.n)").tracking(-0.4).leaded(.fat, 32, 25.6).contentTransition(.numericText(value: Double(s.n))); Text("件").leaded(14, 14, .bold) }
                    }
                    Slide(at: i, most: m.calc.steps.count - 1, name: "每個月買幾件", say: "\(s.n) 件") { at = $0 }.padding(.top, 6).padding(.bottom, 10)
                    Hair()
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 1) { Text("VIP 一個月省下").leaded(14, 19.6, .bold); Text(m.calc.avg).remark() }
                        Spacer(minLength: 0)
                        Yen(s.save, 32)
                    }
                    .padding(.top, 16).accessibilityElement(children: .combine)
                    Bar(pct: Int(s.pct), height: 8).padding(.top, 18)
                    HStack { Text("NT$0"); Spacer(); Text(m.calc.fee) }.leaded(13, 18.85).foregroundStyle(Color.ink2).padding(.top, 6).accessibilityHidden(true)
                    Rich(s.say).leaded(15, 24).padding(.top, 12)
                }
                .animation(.snappy, value: i)
            }
            if let b = m.calc.bag { Rich(b).leaded(15, 24) }
            Text(m.honest).remark()
        }
    }

    // MARK: 選方案

    /// 會員等級＝一張票券；撕下來那截打勾
    private func pass(_ p: Member.Plan) -> some View {
        let paper = p.off || p.pg == "paper"
        return Button { if p.off { if let w = p.why { shell.say(w, icon: "info") } } else { tier(p.id) } } label: {
            Ticket(fill: paper ? .shelf : shell.theme[p.pg].soft, edge: EdgeInsets(top: 18, leading: 18, bottom: 18, trailing: 12), line: paper ? .hair2 : .dark) {
                VStack(alignment: .leading, spacing: 13) {
                    name(p)
                    HStack(alignment: .bottom, spacing: 3) { Yen(p.n, 36 * Yen.k(p.n)); if !p.per.isEmpty { Text(p.per).leaded(14, 14, .bold) } }
                    Clean(p.text).leaded(13, 18.85).foregroundStyle(paper ? Color.ink2 : .ink3).fixedSize(horizontal: false, vertical: true)
                }
                .multilineTextAlignment(.leading)
            } side: {
                VStack(spacing: 9) {
                    Circle().fill(p.on ? Color.ink : .clear).frame(width: 30, height: 30)
                        .overlay { if p.on { Image(systemName: "checkmark").font(.system(size: 14, weight: .heavy)).foregroundStyle(.white).transition(.scale(scale: 0.3).combined(with: .opacity)) } else { Circle().strokeBorder(p.off ? Color.ink2 : .ink, lineWidth: 1.5) } }
                    Text(p.off ? "不能選" : p.on ? "選好了" : "選這個").leaded(13, 18.2, .bold)
                }
            }
            .foregroundStyle(p.off ? Color.ink2 : .ink)
        }
        .buttonStyle(.card).animation(.slap, value: p.on).accessibilityElement(children: .combine).accessibilityAddTraits(p.on ? .isSelected : []).sensoryFeedback(.selection, trigger: p.on)
    }
    /// 素材包：兩張並排的小卡
    private func kit(_ p: Member.Plan) -> some View {
        let shape = RoundedRectangle(cornerRadius: Round.tile, style: .continuous)
        return Button { if !p.off { pack(p.id) } } label: {
            VStack(alignment: .leading, spacing: 12) {
                name(p)
                Yen(p.n, 28 * Yen.k(p.n))
                Rich("**\(p.days ?? "")**，\(p.text)").leaded(13, 18.85).foregroundStyle(p.off ? Color.ink2 : .ink3)
            }
            .multilineTextAlignment(.leading).foregroundStyle(p.off ? Color.ink2 : .ink)
            .padding(.horizontal, 14).padding(.vertical, 16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background { shape.fill(p.off ? Color.shelf : .paper) }
            .overlay { if !p.off { shape.strokeBorder(p.on ? Color.ink : .hair2, lineWidth: p.on ? 2 : 1) } }
            .overlay(alignment: .topTrailing) { if p.on { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).padding(12).transition(.scale(scale: 0.3).combined(with: .opacity)) } }
        }
        .buttonStyle(.card).disabled(p.off).animation(.slap, value: p.on).accessibilityElement(children: .combine).accessibilityAddTraits(p.on ? .isSelected : []).sensoryFeedback(.selection, trigger: p.on)
    }
    private func name(_ p: Member.Plan) -> some View { Flow(gap: 10, line: 4, middle: true) { Text(p.title).leaded(.song, 17, 23.8); if p.inCart { Badge(mark: Mark(k: "now", t: "已在購物車")) } } }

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
/// 拉那個圓點：每個月大概買幾件
struct Slide: View {
    let at: Int, most: Int, name: String, say: String
    var full = false                              // 左邊那一段塗黑、圓點白的（編輯公式）
    let pick: (Int) -> Void
    @GestureState private var way: Bool?          // 這一下是橫的（拉圓點）還是直的（捲頁面）
    private var dot: CGFloat { full ? 26 : 28 }
    var body: some View {
        GeometryReader { g in
            let room = Swift.max(1, g.size.width - dot), one = room / CGFloat(Swift.max(1, most)), x = dot / 2 + one * CGFloat(at)
            ZStack(alignment: .leading) {
                Capsule().fill(Color.hair2).frame(height: full ? 6 : 4).frame(maxHeight: .infinity)
                if full { Capsule().fill(Color.ink).frame(width: x, height: 6).frame(maxHeight: .infinity) }
                Circle().fill(full ? Color.paper : .ink).padding(full ? 0 : 7).background { Circle().fill(Color.paper) }.overlay { Circle().stroke(full ? Color.ink.opacity(0.1) : .hair2, lineWidth: 1) }
                    .frame(width: dot, height: dot).shadow(color: .ink.opacity(0.22), radius: full ? 4 : 3, y: full ? 2 : 3).position(x: x, y: g.size.height / 2)
            }
            .contentShape(Rectangle())
            .gesture(SpatialTapGesture().onEnded { v in go(v.location.x, one) })
            .simultaneousGesture(DragGesture(minimumDistance: 4).updating($way) { v, s, _ in if s == nil { s = side(v) } }.onChanged { v in if way ?? side(v) { go(v.location.x, one) } })
        }
        .frame(height: full ? 44 : 48).sensoryFeedback(.selection, trigger: at)
        .accessibilityElement().accessibilityLabel(name).accessibilityValue(say)
        .accessibilityAdjustableAction { d in pick(Swift.min(most, Swift.max(0, at + (d == .increment ? 1 : -1)))) }
    }
    private func side(_ v: DragGesture.Value) -> Bool { abs(v.translation.width) >= abs(v.translation.height) }
    private func go(_ x: CGFloat, _ one: CGFloat) { let to = Swift.min(most, Swift.max(0, Int(((x - dot / 2) / one).rounded()))); if to != at { pick(to) } }
}
private extension View {
    /// 表格的一格：選到的那一欄整欄是黃的，頭尾圓角
    func cell(_ fill: Color?, top: Bool = false, bottom: Bool = false, more: CGFloat = 0) -> some View {
        self.padding(.leading, Room.slim ? 8 : 12).padding(.top, 12 + more).padding(.bottom, 13).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background { if let fill { UnevenRoundedRectangle(topLeadingRadius: top ? Round.box : 0, bottomLeadingRadius: bottom ? Round.box : 0, bottomTrailingRadius: bottom ? Round.box : 0, topTrailingRadius: top ? Round.box : 0, style: .continuous).fill(fill) } }
    }
}
