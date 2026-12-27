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
        Paged(title: "購物車", page: m.pg, big: m.empty?.title) {
            Text(m.empty?.text ?? "").plain(15, .medium).lineSpacing(5).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            if let u = m.unseen { NoteBox(text: u, icon: "wifi.exclamationmark", fill: .paper.opacity(0.7)).padding(.top, 14) }
            HStack(spacing: 20) {
                Button("去逛逛") { shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ink, tall: true))
                UnderLink("看我的訂單") { shell.go("orders") }
            }
            .padding(.top, 18)
        } rest: {
            if let hot = m.hot, !hot.isEmpty { VStack(alignment: .leading, spacing: 16) { Head(title: "大家最近在買", sub: "點進去看一次要買幾個"); WareGrid(cards: hot, spot: "cart") } }
        }
    }
}
/// 圖示＋一句話的一塊底色（有幾樣還沒載入、這一樣要先調整）
struct NoteBox: View {
    let text: String
    var icon: String?, fill = Color.shelf, bold = true
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 9) {
            if let icon { Image(systemName: icon).font(.system(size: 15, weight: .semibold)).accessibilityHidden(true) }
            Clean(text).plain(13, bold ? .semibold : .medium).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(fill) }
    }
}

private struct CartBody: View {
    let c: Cart, unseen: String?
    let zone: (String) -> Void
    @Environment(Shell.self) private var shell
    @State private var jump: String?
    @State private var panel: Panels?
    @State private var no = 0                    // 還不能結帳卻按了幾次
    enum Panels: String, Identifiable { case rules, ship; var id: String { rawValue } }
    private var light: Bool { c.line == "women" }

    var body: some View {
        Paged(title: "購物車", page: c.line, jump: $jump) {
            Clean(c.sub).plain(14, .medium).foregroundStyle(Color.ink3).padding(.top, 2)
            if let unseen { NoteBox(text: unseen, icon: "wifi.exclamationmark", fill: .paper.opacity(0.7)).padding(.top, 14) }
            if c.lines.count > 1 { Seg(list: c.lines.map { .init(id: $0.id, name: $0.name, n: $0.n) }, at: c.line, back: .paper.opacity(0.55), pick: zone).padding(.top, 16) }
            HeroBox(h: c.hero) { panel = .rules }.padding(.top, 10).id("hero")
        } rest: {
            Part(title: "訂購單", side: c.count) {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(c.groups) { GroupBox(g: $0).id($0.id).transition(.asymmetric(insertion: .opacity, removal: .move(edge: .leading).combined(with: .opacity))) }
                    sums
                }
            }
            if let up = c.up { UpTicket(up: up).id("s2") }
        }
        .dock(float: true) { bar.environment(\.light, light) }
        .sheet(item: $panel) { p in Group { switch p { case .rules: RulesSheet(r: c.rules); case .ship: ShipSheet(h: c.help) } }.environment(\.light, light) }
        .sensoryFeedback(.warning, trigger: no)
    }

    private var sums: some View {
        VStack(alignment: .leading, spacing: 0) {
            Hair().padding(.bottom, 8)
            ForEach(Array(c.money.enumerated()), id: \.offset) { _, m in KV(k: m.first ?? "", v: m.last ?? "") }
            Button { panel = .ship } label: {
                HStack(spacing: 5) { Text("運費").foregroundStyle(Color.ink2); Image(systemName: "questionmark.circle").foregroundStyle(Color.ink2); Spacer(); Text("出貨時才算").fontWeight(.bold).underline() }.plain(14).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            Clean(c.ship).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true).padding(.top, 2).padding(.bottom, 14)
            Hair().padding(.bottom, 16)
            TotalRow(note: "不含運費", n: c.total)
            if !c.perks.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(c.perks, id: \.self) { Clean($0).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }.padding(.top, 12) }
        }
        .id("s1")
    }

    private var bar: some View {
        FloatBar {
            if c.ok { Text("合計・不含運費").plain(12, .semibold).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.8) }
            else { HStack(spacing: 5) { Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 11, weight: .bold)); Text(c.why ?? "").plain(12, .bold).lineLimit(1).minimumScaleFactor(0.75) }.foregroundStyle(Color.stamp) }
            Text(nt(c.total)).fat(25).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText(value: Double(c.total)))
        } right: {
            // 還沒到門檻：這一顆就是「再挑幾件」，帶他去挑；到了才是「去結帳」
            BarButton(text: c.hero.more ?? "去結帳", tail: "arrow.right", least: Room.slim ? 140 : 158) {
                if c.ok { shell.go("checkout", ["line": .str(c.line)]) }
                else if let id = c.hero.moreId { shell.go("wproduct", ["id": .str(id)]) }
                else if c.hero.more != nil { shell.toTab("browse", ["line": .str(c.line), "cat": .str(c.hero.moreCat)]) }
                else { no += 1; shell.say(c.why ?? "這張單還不能送出", icon: "alert"); jump = c.spot ?? "hero" }
            }
        }
    }
}

/// 門檻：現在幾件、還差幾件；夠了就在旁邊蓋「可以下單」
private struct HeroBox: View {
    let h: Cart.Hero
    let help: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text(h.tag).plain(12, .semibold).lineLimit(1).foregroundStyle(h.vip ? Color.paper : .ink).padding(.horizontal, 9).padding(.vertical, 4).background { Capsule().fill(h.vip ? Color.ink : .paper.opacity(0.7)) }
                Text(h.early ?? "").plain(12).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                UnderLink("怎麼算", size: 13, weight: .semibold, run: help)
            }
            if h.free { Text(h.head).ming(23).fixedSize(horizontal: false, vertical: true).padding(.top, 2) }
            else {
                HStack(spacing: 12) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(comma(h.have)).fat(h.money ? 46 : 58, .largeTitle).contentTransition(.numericText(value: Double(h.have)))
                        Text(h.of).plain(14, .semibold).foregroundStyle(Color.ink3)
                    }
                    .lineLimit(1).fixedSize().accessibilityElement(children: .combine)
                    if h.stamp { Spacer(minLength: 0); Stamp(text: "可以下單", size: 21, turn: -5).padding(.trailing, 4) }
                    else { Clean(h.head).ming(23).multilineTextAlignment(.trailing).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .trailing) }
                }
                .padding(.top, 4)
                Group { if h.cells { Cells(have: h.have, need: h.need) } else { Bar(pct: Int(h.pct), height: 10, back: .paper.opacity(0.7)) } }.padding(.top, 10)
            }
            Clean(h.sub).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
        }
    }
}
/// 放在顏色上面的白色按鈕
struct WhiteButton: ButtonStyle {
    func makeBody(configuration c: Configuration) -> some View {
        c.label.font(.subheadline.weight(.bold)).padding(.horizontal, 20).frame(minHeight: 46).background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(.white) }.scaleEffect(c.isPressed ? 0.965 : 1).animation(.slap, value: c.isPressed)
    }
}
/// 一件一格：第幾格就是第幾件，新加的一格一格彈出來
private struct Cells: View {
    let have: Int, need: Int
    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<max(1, need), id: \.self) { i in
                RoundedRectangle(cornerRadius: 4, style: .continuous).fill(Color.paper.opacity(0.7)).frame(height: 12)
                    .overlay { RoundedRectangle(cornerRadius: 4, style: .continuous).fill(Color.ink).scaleEffect(i < have ? 1 : 0.2).opacity(i < have ? 1 : 0).animation(.slap.delay(Double(i % 12) * 0.025), value: have) }
            }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("已經 \(have) 件，滿 \(need) 件就能下單")
    }
}

/// 一組：湊單組寫湊到幾 %，其他的寫一句說明；下面是這一組的每一樣，中間一條細線
private struct GroupBox: View {
    let g: Cart.Group
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 12) { Text(g.title).ming(17, .headline).frame(maxWidth: .infinity, alignment: .leading); if let n = g.num { Text(n).fat(22).lineLimit(1).contentTransition(.numericText()) } }
                if let p = g.pct { Bar(pct: p, color: g.full ? shell.theme["alt"].vivid : .ink, back: .shelf2) }
                Clean(g.text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            }
            .padding(15).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine)
            ForEach(g.lines) { l in
                VStack(spacing: 0) {
                    if l.key != g.lines.first?.key { Hair() }
                    Group { if let p = l.plan { PlanRow(p: p) } else if let x = l.good { GoodRow(g: x) } }.padding(.vertical, 16)
                }
                .id(l.key).transition(.asymmetric(insertion: .opacity, removal: .move(edge: .leading).combined(with: .opacity)))
            }
        }
        .padding(.bottom, 12)
    }
}
/// 拿掉的那顆垃圾桶
private struct Drop: View {
    let name: String, args: Args
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { Task { await shell.act("cartDrop", args) } } label: { Image(systemName: "trash").font(.system(size: 16)).foregroundStyle(Color.ink2).frame(width: 44, height: 44, alignment: .trailing).contentShape(Rectangle()) }
            .buttonStyle(.card).accessibilityLabel("拿掉 \(bare(name))")
    }
}

/// 一樣商品：照片、名字、規則、加減數量、小計
private struct GoodRow: View {
    let g: Cart.Good
    @Environment(Shell.self) private var shell
    @State private var want: Int?                // 連按好幾下的時候，先照手指的數字，不等大腦回來
    @State private var turn = 0
    private var n: Int { want ?? g.qty }
    private var one: String { g.route == "wproduct" ? "件" : "個" }
    private var key: Args { ["id": .str(g.id), "small": .bool(g.small), "variant": .str(g.variant), "mode": .str(g.mode)] }
    private var spot: String { "cart/\(g.id)/\(g.variant)" }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 14) {
                Button { shell.go(g.route, ["id": .str(g.id)], zoom: spot) } label: { Tile(shot: g.shot, side: 84, pad: 7).frame(width: 84).zoomFrom(spot) }.buttonStyle(.card).accessibilityLabel("看 \(bare(g.name))")
                VStack(alignment: .leading, spacing: 0) {
                    Clean(g.name).plain(14, .semibold).lineSpacing(3).lineLimit(2).padding(.trailing, 40)
                    Clean(g.meta).plain(13, .medium).foregroundStyle(Color.ink2).lineLimit(2).padding(.top, 3)
                    if let end = g.end { Countdown(end: end, word: "結單倒數 ").plain(13, .semibold) }
                    HStack(spacing: 8) {
                        Counter(n: n, unit: one, minus: n > g.u && (g.minus || want != nil), plus: g.plus, tall: 44, each: g.u > 1 ? "組" : one, of: bare(g.name)) { d in step(d) }
                        Spacer(minLength: 0)
                        Sum(n: g.sub)
                    }
                    .padding(.top, 10)
                }
                .overlay(alignment: .topTrailing) { Drop(name: g.name, args: key.merging(["qty": .int(g.qty)]) { a, _ in a }).offset(y: -12) }
            }
            if let t = g.trouble { NoteBox(text: t, icon: "exclamationmark.triangle.fill", fill: shell.theme["lemon"].soft) }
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
            Text(p.mono).ming(27).lineLimit(1).foregroundStyle(p.vip ? Color.paper : .ink).frame(width: 60, height: 60).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(p.vip ? Color.ink : shell.theme["lemon"].soft) }.accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(p.name).plain(14, .bold)
                Clean(p.text).plain(13, .medium).foregroundStyle(Color.ink2).lineLimit(3)
                HStack(alignment: .firstTextBaseline, spacing: 2) { Text(nt(p.n)).fat(22); Text(p.per).plain(13, .medium) }.padding(.top, 3)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Drop(name: p.name, args: ["plan": .str(p.id)]).offset(y: -12)
        }
    }
}

/// 升級 VIP 這一車可以少付多少
private struct UpTicket: View {
    let up: Cart.Up
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go("member") } label: {
            Ticket(fill: shell.theme["lemon"].soft, stub: 86) {
                VStack(alignment: .leading, spacing: 6) { Text(up.title).ming(17, .headline); Price(n: up.save, size: 36); Clean(up.text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
            } side: { VStack(spacing: 6) { Text(up.go).plain(14, .bold).multilineTextAlignment(.center); Image(systemName: "arrow.right").font(.system(size: 15, weight: .bold)) } }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
}

/// 三種身分各要買多少：一列一種，現在是哪一種寫在右邊
private struct RulesSheet: View {
    let r: Cart.Rules
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Sheet(title: "要買多少才能下單？") {
            VStack(spacing: 0) {
                ForEach(r.tiers) { t in
                    HStack(alignment: .center, spacing: 12) {
                        Group { if t.unit == "NT$" { Price(n: t.n, size: 28) } else { HStack(alignment: .firstTextBaseline, spacing: 3) { Text("\(t.n)").fat(28); Text(t.unit).plain(14, .semibold) }.lineLimit(1) } }.frame(width: 96, alignment: .leading)
                        VStack(alignment: .leading, spacing: 3) { Text(t.name).ming(17, .headline); Clean(t.rule).plain(13, .medium).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .trailing, spacing: 5) {
                            if t.on { Text("你現在").plain(12, .semibold).padding(.horizontal, 7).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].soft) } }
                            if !t.fee.isEmpty { Text(t.fee).plain(13, .semibold) }
                        }
                        .lineLimit(1).fixedSize()
                    }
                    .padding(.vertical, 15).accessibilityElement(children: .combine)
                    Hair()
                }
            }
            VStack(alignment: .leading, spacing: 9) { ForEach(Array(r.notes.enumerated()), id: \.offset) { i, n in HStack(alignment: .top, spacing: 9) { Num(n: i + 1, size: 22); Clean(n).plain(13, .medium).lineSpacing(4).fixedSize(horizontal: false, vertical: true).padding(.top, 2) } } }
            if let go = r.go { Button(go) { dismiss(); shell.go("member") }.buttonStyle(.softWide) }
        }
    }
}
struct ShipSheet: View {
    let h: Cart.ShipHelp
    var body: some View {
        Sheet(title: "運費怎麼算？") {
            rich("運費不在這張單的金額裡，**出貨時才算**，因為要等到貨秤重才知道重量。").plain(15).lineSpacing(5)
            VStack(spacing: 0) {
                row("國內：7-11 賣貨便", h.domText, h.dom)
                row("國際：從國外寄到台灣", h.intlText, nil)
            }
            Text("國際運費舉例").plain(14, .bold)
            HStack(spacing: 0) { ForEach(h.eg, id: \.kg) { x in VStack(alignment: .leading, spacing: 6) { Text("\(x.kg) 公斤").plain(13, .semibold); Price(n: x.n, size: 26) }.accessibilityElement(children: .combine); if x.kg != h.eg.last?.kg { Spacer(minLength: 6) } } }
                .padding(18).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            Clean(h.foot).plain(13).lineSpacing(4).foregroundStyle(Color.ink2)
        }
    }
    private func row(_ title: String, _ text: String, _ n: Int?) -> some View {
        HStack(spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text(title).ming(17, .headline); Clean(text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading); if let n { Price(n: n, size: 28) } }.padding(.vertical, 12).overlay(alignment: .bottom) { Hair() }.accessibilityElement(children: .combine)
    }
}
