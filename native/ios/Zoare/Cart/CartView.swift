import SwiftUI

/// 購物車：離下單還差多少 → 訂購單（照湊單組分）→ 合計。批發、代購、女裝各是一張單，一次看一張
struct CartView: View {
    @Environment(Shell.self) private var shell
    @State private var line = ""                 // 要看哪一張單；空的就讓大腦決定
    var body: some View {
        Load("cart", ["line": .str(line)]) { (m: CartPage) in
            if let c = m.full { CartBody(c: c, unseen: m.unseen) { line = $0 } } else { EmptyCart(m: m) }
        }
        .toolbar {
            LogoItem()
            ToolbarItem(placement: .topBarTrailing) { Button { shell.go("help") } label: { Image(systemName: "questionmark") }.accessibilityLabel("怎麼買") }
        }
        .onChange(of: shell.parcel["cart"], initial: true) { _, p in if let p { shell.parcel["cart"] = nil; line = p["line"]?.string ?? "" } }
    }
}

/// 空的：兩條出路，下面放大家最近在買的
private struct EmptyCart: View {
    let m: CartPage
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "購物車", page: "sky", big: m.empty?.title) {
            Text(m.empty?.text ?? "").font(.subheadline).padding(.top, 10)
            if let u = m.unseen { Unseen(text: u) }
            HStack(spacing: 10) {
                Button("去逛逛") { shell.toTab("browse") }.buttonStyle(.ink)
                Button("看我的訂單") { shell.go("orders") }.buttonStyle(ZoButton(kind: .ghost))
            }
            .padding(.top, 20)
        } rest: {
            if let hot = m.hot, !hot.isEmpty { VStack(alignment: .leading, spacing: 16) { Head(title: "大家最近在買", sub: "點進去看一次要買幾個"); CardGrid(cards: hot, spot: "cart") } }
        }
    }
}
/// 有幾樣商品還沒載入：說清楚東西還在
private struct Unseen: View {
    let text: String
    var body: some View { Label(text, systemImage: "wifi.exclamationmark").font(.note.weight(.semibold)).padding(13).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(.white.opacity(0.7)) }.padding(.top, 14) }
}

private struct CartBody: View {
    let c: Cart, unseen: String?
    let zone: (String) -> Void
    @Environment(Shell.self) private var shell
    @State private var jump: String?
    @State private var panel: Panels?
    @State private var no = 0                    // 還不能結帳卻按了幾次
    enum Panels: String, Identifiable { case rules, ship; var id: String { rawValue } }

    var body: some View {
        Paged(title: "購物車", page: "sky", jump: $jump) {
            Text(c.sub).font(.subheadline.weight(.medium)).padding(.top, 4)
            if let unseen { Unseen(text: unseen) }
            if c.lines.count > 1 { Seg(list: c.lines.map { .init(id: $0.id, name: "\($0.name) \($0.n)") }, at: c.line, back: .white.opacity(0.5), pick: zone).padding(.top, 16) }
            HeroBox(h: c.hero) { panel = .rules }.padding(.top, 14).id("hero")
        } rest: {
            Part(title: "訂購單", side: c.count) { VStack(alignment: .leading, spacing: 34) { ForEach(c.groups) { GroupBox(g: $0).id($0.id).transition(.move(edge: .leading).combined(with: .opacity)) }; sums } }
            if let up = c.up { UpTicket(up: up).id("s2") }
        }
        .dock(float: true) { bar }
        .sheet(item: $panel) { p in switch p { case .rules: RulesSheet(r: c.rules); case .ship: ShipSheet(h: c.help) } }
        .sensoryFeedback(.warning, trigger: no)
    }

    private var sums: some View {
        VStack(alignment: .leading, spacing: 0) {
            Hair().padding(.bottom, 8)
            ForEach(Array(c.money.enumerated()), id: \.offset) { _, m in KV(k: m.first ?? "", v: m.last ?? "") }
            Button { panel = .ship } label: {
                HStack(spacing: 5) { Text("運費").foregroundStyle(Color.ink2); Image(systemName: "questionmark.circle").foregroundStyle(Color.ink2); Spacer(); Text("出貨時才算").fontWeight(.bold).underline() }.font(.subheadline).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            Text(c.ship).font(.note).foregroundStyle(Color.ink2).padding(.bottom, 14)
            Hair()
            TotalRow(note: "不含運費", n: c.total).padding(.top, 16)
            ForEach(c.perks, id: \.self) { Text($0).font(.note).foregroundStyle(Color.ink2).padding(.top, 6) }
        }
        .id("s1")
    }

    private var bar: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 1) {
                if c.ok { Text("合計・不含運費").font(.caption.weight(.semibold)).foregroundStyle(Color.ink2) }
                else { Label(c.why ?? "", systemImage: "exclamationmark.triangle.fill").font(.caption.weight(.bold)).foregroundStyle(Color.stamp).lineLimit(1).minimumScaleFactor(0.75) }
                Text(nt(c.total)).font(.fat(25)).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText(value: Double(c.total)))
            }
            .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            // 還沒到門檻：這一顆就是「再挑幾件」，帶他去挑；到了才是「去結帳」
            Button {
                if c.ok { shell.go("checkout", ["line": .str(c.line)]) }
                else if let id = c.hero.moreId { shell.go("wproduct", ["id": .str(id)]) }
                else if c.hero.more != nil { shell.toTab("browse", ["line": .str(c.line), "cat": .str(c.hero.moreCat)]) }
                else { no += 1; shell.say(c.why ?? "這張單還不能送出", icon: "alert"); jump = c.spot ?? "hero" }
            } label: { HStack(spacing: 7) { Text(c.hero.more ?? "去結帳"); Image(systemName: "arrow.right").font(.system(size: 14, weight: .bold)) } }.buttonStyle(ZoButton(kind: .ink, tall: true))
        }
        .padding(.leading, 18).padding(.trailing, 7).padding(.vertical, 7)
        .glass(RoundedRectangle(cornerRadius: 23, style: .continuous)).padding(.horizontal, 14).padding(.bottom, 8)
    }
}

/// 門檻：現在幾件、還差幾件；夠了就蓋「可以下單」
private struct HeroBox: View {
    let h: Cart.Hero
    let help: () -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text(h.tag).font(.caption.weight(.bold)).padding(.horizontal, 10).padding(.vertical, 6).background { Capsule().fill(h.vip ? shell.theme["lemon"].vivid : .white.opacity(0.72)) }
                if let e = h.early { Text(e).font(.caption).lineLimit(2) }
                Spacer(minLength: 4)
                UnderLink("怎麼算", run: help)
            }
            if h.free { Text(h.head).font(.ming(27)).padding(.top, 6) }
            else {
                HStack(alignment: .lastTextBaseline, spacing: 5) {
                    if h.money { Price(n: h.have, size: 54) } else { Text("\(h.have)").font(.fat(70)).contentTransition(.numericText(value: Double(h.have))) }
                    Text(h.of).font(.headline)
                    Spacer(minLength: 8)
                    if h.stamp { Stamp(text: "可以下單", size: 22, turn: -5) }
                }
                .lineLimit(1).minimumScaleFactor(0.7).accessibilityElement(children: .combine)
                if h.cells { Cells(have: h.have, need: h.need).padding(.top, 2) } else { Bar(pct: Int(h.pct), height: 11, back: .white.opacity(0.7)).padding(.top, 8) }
                if !h.stamp { Text(h.head).font(.ming(22)).padding(.top, 14) }
            }
            Text(h.sub).font(.subheadline).padding(.top, h.stamp ? 12 : 5)
        }
    }
}
/// 放在顏色上面的白色按鈕
struct WhiteButton: ButtonStyle {
    func makeBody(configuration c: Configuration) -> some View {
        c.label.font(.subheadline.weight(.bold)).padding(.horizontal, 18).frame(minHeight: 46).background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(.white) }.scaleEffect(c.isPressed ? 0.965 : 1).animation(.slap, value: c.isPressed)
    }
}
/// 一件一格：第幾格就是第幾件，新加的一格一格彈出來
private struct Cells: View {
    let have: Int, need: Int
    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<max(1, need), id: \.self) { i in
                RoundedRectangle(cornerRadius: 3.5, style: .continuous).fill(.white.opacity(0.7)).frame(height: 13)
                    .overlay { RoundedRectangle(cornerRadius: 3.5, style: .continuous).fill(Color.ink).scaleEffect(i < have ? 1 : 0.2).opacity(i < have ? 1 : 0).animation(.slap.delay(Double(i % 12) * 0.025), value: have) }
            }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("已經 \(have) 件，滿 \(need) 件就能下單")
    }
}

/// 一組：湊單組寫湊到幾 %，其他的寫一句說明；下面是這一組的每一樣
private struct GroupBox: View {
    let g: Cart.Group
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 9) {
                HStack(alignment: .firstTextBaseline) { Text(g.title).font(.ming(18, .headline)); Spacer(minLength: 8); if let n = g.num { Text(n).font(.fat(23)).contentTransition(.numericText()) } }
                if let p = g.pct { Bar(pct: p, color: g.full ? shell.theme["alt"].vivid : .ink, back: .shelf2) }
                Text(g.text).font(.note).foregroundStyle(Color.ink2)
            }
            .padding(16).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine)
            ForEach(g.lines) { l in
                Group { if let p = l.plan { PlanRow(p: p) } else if let x = l.good { GoodRow(g: x) } }.id(l.key).transition(.move(edge: .leading).combined(with: .opacity))
            }
        }
    }
}

/// 一樣商品：照片、名字、規則、加減數量、小計
private struct GoodRow: View {
    let g: Cart.Good
    @Environment(Shell.self) private var shell
    @State private var want: Int?                // 連按好幾下的時候，先照手指的數字，不等大腦回來
    @State private var turn = 0
    private var n: Int { want ?? g.qty }
    private var key: Args { ["id": .str(g.id), "small": .bool(g.small), "variant": .str(g.variant), "mode": .str(g.mode)] }
    private var spot: String { "cart/\(g.id)/\(g.variant)" }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 14) {
                Button { shell.go(g.route, ["id": .str(g.id)], zoom: spot) } label: { Tile(shot: g.shot, side: 84, pad: 7).frame(width: 84).zoomFrom(spot) }.buttonStyle(.card).accessibilityLabel("看 \(g.name)")
                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .top, spacing: 4) {
                        Text(g.name).font(.subheadline.weight(.bold)).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                        Button { Task { await shell.act("cartDrop", key.merging(["qty": .int(g.qty)]) { a, _ in a }) } } label: { Image(systemName: "trash").font(.system(size: 16)).frame(width: 44, height: 36, alignment: .topTrailing).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("拿掉 \(g.name)")
                    }
                    Text(g.meta).font(.note).foregroundStyle(Color.ink2).lineLimit(2)
                    if let end = g.end { Countdown(end: end, word: "結單倒數 ").font(.note.weight(.semibold)) }
                    HStack(alignment: .center, spacing: 8) {
                        Counter(n: n, unit: "個", minus: n > g.u && (g.minus || want != nil), plus: g.plus, tall: 44, of: g.name) { d in step(d) }
                        Spacer(minLength: 4)
                        Price(n: g.sub, size: 25).minimumScaleFactor(0.7)
                    }
                    .padding(.top, 7)
                }
            }
            if let t = g.trouble { Label(t, systemImage: "exclamationmark.triangle.fill").font(.note.weight(.semibold)).padding(12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(shell.theme["lemon"].soft) } }
        }
    }
    private func step(_ d: Int) {
        let next = n + d * g.u
        want = next; turn += 1
        let mine = turn
        Task {
            struct Out: Decodable { var n: Int }
            let out = await shell.act("cartSet", key.merging(["n": .int(next)]) { a, _ in a }, as: Out.self)
            guard mine == turn else { return }
            want = out?.n
            try? await Task.sleep(for: .milliseconds(450))
            if mine == turn { want = nil }
        }
    }
}
/// 會員方案、素材包：沒有數量
private struct PlanRow: View {
    let p: Cart.Plan
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Text(p.mono).font(.ming(28)).frame(width: 84, height: 84).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(p.vip ? shell.theme["lemon"].soft : .shelf) }
            VStack(alignment: .leading, spacing: 4) {
                Text(p.name).font(.subheadline.weight(.bold))
                Text(p.text).font(.note).foregroundStyle(Color.ink2).lineLimit(3)
                HStack(alignment: .firstTextBaseline, spacing: 2) { Text(nt(p.n)).font(.fat(23)); Text(p.per).font(.note) }.padding(.top, 3)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { Task { await shell.act("cartDrop", ["plan": .str(p.id)]) } } label: { Image(systemName: "trash").font(.system(size: 16)).frame(width: 44, height: 44, alignment: .topTrailing).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("拿掉 \(p.name)")
        }
    }
}

/// 升級 VIP 這一車可以少付多少
private struct UpTicket: View {
    let up: Cart.Up
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go("member") } label: {
            Ticket(fill: shell.theme["lemon"].soft) {
                VStack(alignment: .leading, spacing: 4) { Text(up.title).font(.ming(18, .headline)); Price(n: up.save, size: 40); Text(up.text).font(.note).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
            } side: { VStack(spacing: 6) { Text(up.go).font(.subheadline.weight(.bold)); Image(systemName: "arrow.right").font(.system(size: 15, weight: .bold)) } }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
}

private struct RulesSheet: View {
    let r: Cart.Rules
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Sheet(title: "要買多少才能下單？") {
            VStack(spacing: 10) {
                ForEach(r.tiers) { t in
                    HStack(alignment: .center, spacing: 12) {
                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 7) { Text(t.name).font(.ming(18, .headline)); if t.on { Text("你現在").font(.caption.weight(.bold)).padding(.horizontal, 7).padding(.vertical, 3).background { Capsule().fill(.white) } } }
                            Text(t.rule).font(.note).foregroundStyle(Color.ink2)
                            if !t.fee.isEmpty { Text(t.fee).font(.note.weight(.semibold)) }
                        }
                        Spacer(minLength: 4)
                        if t.unit == "NT$" { Price(n: t.n, size: 28) } else { HStack(alignment: .firstTextBaseline, spacing: 2) { Text("\(t.n)").font(.fat(32)); Text(t.unit).font(.note.weight(.semibold)) } }
                    }
                    .padding(15).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(t.on ? shell.theme["lemon"].soft : .shelf) }.accessibilityElement(children: .combine)
                }
            }
            VStack(alignment: .leading, spacing: 9) { ForEach(r.notes, id: \.self) { n in HStack(alignment: .firstTextBaseline, spacing: 9) { Circle().fill(Color.ink).frame(width: 5, height: 5).offset(y: -3); Text(n).font(.subheadline) } } }
            if let go = r.go { Button(go) { dismiss(); shell.go("member") }.buttonStyle(.softWide) }
        }
    }
}
struct ShipSheet: View {
    let h: Cart.ShipHelp
    var body: some View {
        Sheet(title: "運費怎麼算？") {
            rich("運費不在這張單的金額裡，**出貨時才算**，因為要等到貨秤重才知道重量。").font(.subheadline)
            VStack(spacing: 0) {
                row("國內：7-11 賣貨便", h.domText, h.dom)
                row("國際：從國外寄到台灣", h.intlText, nil)
            }
            Text("國際運費舉例").font(.subheadline.weight(.bold))
            HStack(spacing: 8) { ForEach(h.eg, id: \.kg) { x in VStack(spacing: 3) { Text("\(x.kg) 公斤").font(.caption.weight(.semibold)); Price(n: x.n, size: 23) }.frame(maxWidth: .infinity).padding(.vertical, 13).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine) } }
            Text(h.foot).font(.note).foregroundStyle(Color.ink2)
        }
    }
    private func row(_ title: String, _ text: String, _ n: Int?) -> some View {
        HStack(spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text(title).font(.ming(17, .headline)); Text(text).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 6); if let n { Price(n: n, size: 28) } }.padding(.vertical, 12).overlay(alignment: .bottom) { Hair() }.accessibilityElement(children: .combine)
    }
}
