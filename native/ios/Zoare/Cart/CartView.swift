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
        Paged(title: "購物車", page: m.pg, big: m.empty?.title, size: 30) {
            Text(m.empty?.text ?? "").leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.top, 16)
            if let u = m.unseen { NoteBox(text: u, icon: "wifi.exclamationmark", fill: .paper.opacity(0.7)).padding(.top, 16) }
            HStack(spacing: 18) {
                Button("去逛逛") { shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ink, tall: true))
                UnderLink("看我的訂單", size: 15, line: .dark) { shell.go("orders") }
            }
            .padding(.top, 16).padding(.bottom, 6)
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
        HStack(alignment: .top, spacing: 9) {
            if let icon { Image(systemName: icon).font(.system(size: 15, weight: .medium)).frame(width: 19, height: 19).accessibilityHidden(true) }
            Clean(text).leaded(12, 18.6, bold ? .semibold : .medium).fixedSize(horizontal: false, vertical: true)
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
        Paged(title: "購物車", page: c.line, size: 32, jump: $jump) {
            Clean(c.sub).leaded(14, 19.6).foregroundStyle(Color.ink3).padding(.top, 4)
            if let unseen { NoteBox(text: unseen, icon: "wifi.exclamationmark", fill: .paper.opacity(0.7)).padding(.top, 16) }
            if c.lines.count > 1 { Seg(list: c.lines.map { .init(id: $0.id, name: $0.name, n: $0.n) }, at: c.line, back: .paper.opacity(0.55), pick: zone).padding(.top, 16) }
            HeroBox(h: c.hero) { panel = .rules }.padding(.top, 16).id("hero")
        } rest: {
            Part(title: "訂購單", side: c.count) {
                VStack(alignment: .leading, spacing: 22) {
                    ForEach(c.groups) { g in GroupBox(g: g, last: g.id == c.groups.last?.id).id(g.id).transition(.asymmetric(insertion: .opacity, removal: .move(edge: .leading).combined(with: .opacity))) }
                }
                sums.padding(.top, 8)
            }
            if let up = c.up { UpTicket(up: up).padding(.top, -8).id("s2") }
        }
        .dock(float: true) { bar.environment(\.light, light) }
        .sheet(item: $panel) { p in Group { switch p { case .rules: RulesSheet(r: c.rules); case .ship: ShipSheet(h: c.help) } }.environment(\.light, light) }
        .sensoryFeedback(.warning, trigger: no)
    }

    private var sums: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(spacing: 0) {
                ForEach(Array(c.money.enumerated()), id: \.offset) { _, m in KV(k: m.first ?? "", v: m.last ?? "") }
                Button { panel = .ship } label: {
                    HStack(spacing: 4) { Text("運費").leaded(14, 21.7).foregroundStyle(Color.ink2); Image(systemName: "questionmark.circle").font(.system(size: 13, weight: .medium)).foregroundStyle(Color.ink2); Spacer(minLength: 0); Ruled(text: "出貨時才算", size: 14, weight: .bold) }.frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.card)
            }
            .padding(.top, 14).overlay(alignment: .top) { Hair() }
            Clean(c.ship).remark().fixedSize(horizontal: false, vertical: true)
            TotalRow(note: "不含運費", n: c.total).padding(.top, 19).overlay(alignment: .top) { Hair() }
            if !c.perks.isEmpty { VStack(alignment: .leading, spacing: 4) { ForEach(c.perks, id: \.self) { Clean($0).remark().fixedSize(horizontal: false, vertical: true) } } }
        }
        .id("s1")
    }

    private var bar: some View {
        FloatBar {
            if c.ok { Text("合計・不含運費").leaded(12, 16.8, .semibold).lineLimit(1).minimumScaleFactor(0.8) }
            else { HStack(spacing: 4) { Image(systemName: "exclamationmark.triangle").font(.system(size: 11, weight: .semibold)); Text(c.why ?? "").leaded(12, 16.8, .bold).lineLimit(1).minimumScaleFactor(0.75) } }
            BarSum(n: c.total)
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
    @Environment(\.light) private var light
    private var size: CGFloat { h.money ? 46 : 58 }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                Text(h.tag).leaded(12, 12, .semibold).lineLimit(1).foregroundStyle(h.vip ? Color.paper : .ink).padding(.horizontal, 8).frame(minHeight: 22).background { Capsule().fill(h.vip ? Color.ink : .paper.opacity(0.55)) }.fixedSize()
                Text(h.early ?? "").leaded(12, 15.6).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                UnderLink("怎麼算", line: .dark, run: help)
            }
            .frame(height: 26)
            if h.free { Text(h.head).topic().fixedSize(horizontal: false, vertical: true) }
            else {
                HStack(spacing: 12) {
                    HStack(alignment: .bottom, spacing: 7) {
                        Text(comma(h.have)).tracking(size * -0.02).leaded(light ? .play : .fat, size, size * 0.78).contentTransition(.numericText(value: Double(h.have)))
                        Text(h.of).leaded(14, 14, .semibold).foregroundStyle(Color.ink3)
                    }
                    .lineLimit(1).fixedSize().accessibilityElement(children: .combine)
                    if h.stamp { Spacer(minLength: 0); Stamp(text: "可以下單", size: 21, turn: -5).padding(.trailing, 4) }
                    else { Clean(h.head).topic().multilineTextAlignment(.trailing).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .trailing) }
                }
                if h.cells { Cells(have: h.have, need: h.need) } else { Bar(pct: Int(h.pct), height: 10, back: .paper.opacity(0.7)) }
            }
            Clean(h.sub).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true)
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

/// 一組：湊單組寫湊到幾 %，其他的寫一句說明；下面是這一組的每一樣，中間一條細線。last＝最後一組：最後一樣下面不用再留空
private struct GroupBox: View {
    let g: Cart.Group, last: Bool
    @Environment(Shell.self) private var shell
    @Environment(\.light) private var light
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) { Word17(text: g.title).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading); if let n = g.num { Text(n).leaded(light ? .play : .fat, 22, 17.6).lineLimit(1).contentTransition(.numericText()) } }
                if let p = g.pct { Bar(pct: p, color: g.full ? shell.theme["alt"].vivid : .ink) }
                Clean(g.text).remark().fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 16).padding(.vertical, 14).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine)
            ForEach(g.lines) { l in
                VStack(spacing: 0) {
                    if l.key != g.lines.first?.key { Hair() }
                    Group { if let p = l.plan { PlanRow(p: p) } else if let x = l.good { GoodRow(g: x) } }.padding(.top, 16).padding(.bottom, last && l.key == g.lines.last?.key ? 0 : 16)
                }
                .id(l.key).transition(.asymmetric(insertion: .opacity, removal: .move(edge: .leading).combined(with: .opacity)))
            }
        }
    }
}
/// 拿掉的那顆垃圾桶
private struct Drop: View {
    let name: String, args: Args
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { Task { await shell.act("cartDrop", args) } } label: { Image(systemName: "trash").font(.system(size: 17)).foregroundStyle(Color.ink2).frame(width: 44, height: 44, alignment: .trailing).contentShape(Rectangle()) }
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
                Button { shell.go(g.route, ["id": .str(g.id)], zoom: spot) } label: { Tile(shot: g.shot, side: 84, pad: 9.2).frame(width: 84).zoomFrom(spot) }.buttonStyle(.card).accessibilityLabel("看 \(bare(g.name))")
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 3) {
                        Clean(g.name).leaded(14, 20.3, .semibold).lineLimit(2)
                        Clean(g.meta).remark().lineLimit(2)
                        if let end = g.end { Countdown(end: end, word: "結單倒數 ").leaded(13, 18.85, .bold) }
                    }
                    .padding(.trailing, Room.slim ? 44 : 58)
                    HStack(spacing: 10) {
                        Counter(n: n, unit: one, minus: n > g.u && (g.minus || want != nil), plus: g.plus, tall: 44, each: g.u > 1 ? "組" : one, of: bare(g.name)) { d in step(d) }
                        Spacer(minLength: 0)
                        Price(n: g.sub, size: 23).animation(.slap, value: g.sub)
                    }
                    .padding(.top, 10)
                }
                .overlay(alignment: .topTrailing) { Drop(name: g.name, args: key.merging(["qty": .int(g.qty)]) { a, _ in a }).offset(y: -10) }
            }
            if let t = g.trouble { NoteBox(text: t, icon: "exclamationmark.triangle", fill: shell.theme["lemon"].soft) }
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
                Text(p.name).leaded(14, 20.3, .bold)
                Clean(p.text).remark().lineLimit(3)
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
            Ticket(fill: shell.theme["lemon"].soft, stub: 86, line: .dark) {
                VStack(alignment: .leading, spacing: 8) { Word17(text: up.title); Price(n: up.save, size: 36); Clean(up.text).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
            } side: { VStack(spacing: 3) { Text(up.go).leaded(14, 19.6, .bold).multilineTextAlignment(.center); Image(systemName: "arrow.right").font(.system(size: 13, weight: .semibold)).frame(height: 18) } }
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
                        Group { if t.unit == "NT$" { Price(n: t.n, size: 28) } else { HStack(alignment: .firstTextBaseline, spacing: 3) { Text("\(t.n)").fat(28); Text(t.unit).plain(14, .semibold) }.lineLimit(1) } }.frame(width: 92, alignment: .leading)
                        VStack(alignment: .leading, spacing: 0) { Word17(text: t.name); Clean(t.rule).remark().fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .trailing, spacing: 5) {
                            if t.on { Slip(text: "你現在") }
                            if !t.fee.isEmpty { Text(t.fee).plain(13, .semibold) }
                        }
                        .lineLimit(1).fixedSize()
                    }
                    .padding(.vertical, 16).accessibilityElement(children: .combine)
                    Hair()
                }
            }
            VStack(alignment: .leading, spacing: 9) { ForEach(Array(r.notes.enumerated()), id: \.offset) { i, n in HStack(alignment: .top, spacing: 9) { Num(n: i + 1, size: 22); Clean(n).leaded(13, 19.5).fixedSize(horizontal: false, vertical: true).padding(.top, 1) } } }
            if let go = r.go { Button(go) { dismiss(); shell.go("member") }.buttonStyle(.softWide) }
        }
    }
}
struct ShipSheet: View {
    let h: Cart.ShipHelp
    var body: some View {
        Sheet(title: "運費怎麼算？") {
            rich("運費不在這張單的金額裡，**出貨時才算**，因為要等到貨秤重才知道重量。").leaded(15, 24).fixedSize(horizontal: false, vertical: true)
            VStack(spacing: 0) {
                row("國內：7-11 賣貨便", h.domText, h.dom)
                row("國際：從國外寄到台灣", h.intlText, nil)
            }
            Text("國際運費舉例").plain(14, .bold)
            HStack(spacing: 0) { ForEach(h.eg, id: \.kg) { x in VStack(alignment: .leading, spacing: 8) { Text("\(x.kg) 公斤").plain(13, .semibold); Price(n: x.n, size: 26) }.accessibilityElement(children: .combine); if x.kg != h.eg.last?.kg { Spacer(minLength: 6) } } }
                .padding(18).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            Clean(h.foot).remark().fixedSize(horizontal: false, vertical: true)
        }
    }
    private func row(_ title: String, _ text: String, _ n: Int?) -> some View {
        HStack(spacing: 12) { VStack(alignment: .leading, spacing: 0) { Word17(text: title); Clean(text).remark() }.frame(maxWidth: .infinity, alignment: .leading); if let n { Price(n: n, size: 28) } }.padding(.vertical, 12).overlay(alignment: .bottom) { Hair() }.accessibilityElement(children: .combine)
    }
}
