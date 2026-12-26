import SwiftUI

/// 我的商城：還不能開 → 說明；還沒開店 → 三步開店；開好了 → 自己的店
struct MallView: View {
    @State private var born: Opened?
    @State private var away: Away?
    @State private var held: Held?
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("mall") { (m: Mall) in
            if let b = born { BornView(b: b, face: m.shop?.face) { withAnimation(.glide) { born = nil } } }
            else if let g = m.gate { GateView(g: g, root: true) }
            else if let s = m.shop { MallHome(s: s) }
            else { StartView(away: away, held: $held) { b in withAnimation(.glide) { born = b } } }
        }
        .toolbar { LogoItem() }
        .task { away = await shell.act("mallAwake", as: Awake.self)?.away }
        .sheet(item: $held) { HeldSheet(h: $0) }
    }
    private struct Awake: Decodable { var away: Away? }
}
extension Held: Identifiable { var id: String { title } }

/// 還不能開的人，打開商城裡的任何一頁都先看到說明
struct MallOnly<C: View>: View {
    @ViewBuilder let content: () -> C
    var body: some View { Load("lock") { (l: Lock) in if let g = l.gate { GateView(g: g) } else { content() } } }
}

// MARK: 還不能開

struct GateView: View {
    let g: Mall.Gate
    var root = false
    @Environment(Shell.self) private var shell
    @State private var held: Held?
    var body: some View {
        Framed(title: "我的商城", page: "pink") { past in
            HeadRow(face: g.face) {
                Text(g.title.joined(separator: "\n")).font(.ming(33, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.8).headline(past)
                Text(g.sub).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).padding(.top, 4)
            }
        } rest: {
            VStack(alignment: .leading, spacing: 0) {
                if !g.part.isEmpty {
                    Text(g.part).font(.ming(27, .title)).accessibilityAddTraits(.isHeader)
                    Text(g.text).font(.body).foregroundStyle(Color.ink2).lineSpacing(4).padding(.top, 8)
                }
                if let h = g.held { Button { held = h } label: { Label(h.go, systemImage: "list.bullet") }.buttonStyle(.soft).padding(.top, 18) }
                VStack(alignment: .leading, spacing: 22) {
                    ForEach(g.what, id: \.title) { x in
                        HStack(spacing: 14) {
                            Image(systemName: Self.icons[x.icon] ?? "checkmark").font(.system(size: 17, weight: .medium)).frame(width: 44, height: 44).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
                            VStack(alignment: .leading, spacing: 2) { Text(x.title).font(.ming(18, .headline)); Text(x.text).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                .padding(.top, 28)
                if g.demo { Button { Task { if let r = await shell.act("demoVip", as: Said.self) { shell.say(r.text, icon: "eye") } } } label: { Label("示範：用 VIP 身分看看", systemImage: "eye").font(.subheadline.weight(.bold)).underline().frame(minHeight: 44) }.buttonStyle(.card).padding(.top, 20) }
            }
        }
        .modifier(GateDock(text: g.go))
        .sheet(item: $held) { HeldSheet(h: $0) }
    }
    static let icons = ["store": "storefront", "link": "link", "list": "list.bullet"]
}

/// 最下面那顆：去看會員方案。不賣方案的 app 沒有這一顆
private struct GateDock: ViewModifier {
    let text: String?
    @Environment(Shell.self) private var shell
    func body(content: Content) -> some View {
        if let text { content.dock { Button { shell.go("member") } label: { Label(text, systemImage: "crown.fill") }.buttonStyle(.inkTall).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) } } else { content }
    }
}

/// 頁首那一塊：左邊大標、右邊縮小的店面
struct HeadRow<C: View>: View {
    let face: Store?
    var open: (() -> Void)?
    @ViewBuilder let words: C
    var body: some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) { words }.frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
            if let face {
                if let open { Button(action: open) { VStack(spacing: 9) { MiniProof(s: face); HStack(spacing: 3) { Text("看客人的畫面"); Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold)) }.font(.caption.weight(.bold)) } }.buttonStyle(.card).accessibilityLabel("看客人的畫面") }
                else { MiniProof(s: face) }
            }
        }
        .padding(.top, 6)
    }
}

// MARK: 自己的店

private struct MallHome: View {
    let s: Mall.Shop
    @Environment(Shell.self) private var shell
    @State private var take: Sure?
    var body: some View {
        Framed(title: "我的商城", page: "pink") { past in
            HeadRow(face: s.face, open: { shell.go("storefront") }) {
                Text(s.name).font(.ming(s.size, .largeTitle)).lineSpacing(2).headline(past)
                Text(s.line).font(.note).foregroundStyle(Color.ink2).lineLimit(1)
                HStack(spacing: 11) {
                    Flip(label: "商城營業中", on: s.open) { on in
                        guard let r = await shell.act("mallOpen", ["open": .bool(on)], as: Said.self) else { return !on }
                        shell.say(r.text, icon: on ? "check" : "pause"); return on
                    }
                    Text(s.word).font(.subheadline.weight(.bold)).contentTransition(.opacity)
                }
                .padding(.top, 12)
            }
            if let n = s.nums { nums(n).padding(.top, 20) }
        } rest: {
            if let o = s.other { OtherShop(o: o, take: $take) }
            if let g = s.guide { SellGuide(steps: g) }
            VStack(alignment: .leading, spacing: 32) {
                if let c = s.cta { Button { shell.go("library") } label: { Label(c, systemImage: "plus") }.buttonStyle(.inkTall) }
                tools
            }
            if s.news != nil || s.cut != nil || s.need != nil || s.wait != nil { todo }
            if let l = s.list { goods(l) }
        }
        .refreshable { await shell.act("mallAwake", ["full": true]) }
        .asks($take) { Task { if let r = await shell.act("takeOver", as: Took.self) { shell.say(r.text, icon: r.ok ? "check" : "alert") } } }
    }
    private struct Took: Decodable { var ok: Bool, text: String }

    private func nums(_ n: Mall.Nums) -> some View {
        HStack(spacing: 0) {
            num("款在賣") { Text(comma(n.on)).font(.fat(27)).contentTransition(.numericText(value: Double(n.on))) }
            line
            num("件喊單") { Text(comma(n.pieces)).font(.fat(27)).contentTransition(.numericText(value: Double(n.pieces))) }
            line
            num("預估利潤") { Price(n: n.profit, size: 27) }
        }
        .padding(.vertical, 13).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.white.opacity(0.55)) }
    }
    private var line: some View { Rectangle().fill(Color.ink.opacity(0.16)).frame(width: 1, height: 40) }
    private func num<V: View>(_ label: String, @ViewBuilder _ v: () -> V) -> some View { VStack(spacing: 2) { v().lineLimit(1).minimumScaleFactor(0.6); Text(label).font(.caption.weight(.medium)) }.frame(maxWidth: .infinity).padding(.horizontal, 4).accessibilityElement(children: .combine) }

    // MARK: 常用的六個入口

    private static let icons = ["chat": "message", "calc": "plus.forwardslash.minus", "box": "shippingbox", "store": "storefront", "sliders": "slider.horizontal.3", "share": "square.and.arrow.up"]
    private var tools: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8, alignment: .top), count: 3), spacing: 22) {
            ForEach(s.tools) { t in
                Button { shell.go(t.route, t.params) } label: {
                    VStack(spacing: 3) {
                        Image(systemName: Self.icons[t.icon] ?? "square").font(.system(size: 22)).frame(width: 56, height: 56).background { RoundedRectangle(cornerRadius: 19, style: .continuous).fill(shell.theme[t.page].soft) }.padding(.bottom, 5)
                        Text(t.title).font(.subheadline.weight(.bold)); Text(t.text).font(.tiny).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.card).accessibilityElement(children: .combine)
            }
        }
    }

    // MARK: 要處理的事

    private var todo: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let n = s.news { NoteLine(icon: "bag", page: "lemon", title: n.title, text: n.text) { shell.go("plusone", ["by": "buyer"]) } }
            if let c = s.cut { NoteLine(icon: "exclamationmark.triangle", page: "pink", title: c.title, text: c.text) }
            if let n = s.need { need(n) }
            if let w = s.wait {
                Button { shell.go("order", ["id": .str(w.order)]) } label: {
                    HStack(spacing: 14) {
                        HStack(spacing: 6) { ForEach(Array(w.shots.enumerated()), id: \.offset) { _, x in Thumb(shot: x, side: 44, fill: .paper) } }
                        VStack(alignment: .leading, spacing: 2) { Text(w.title).font(.subheadline.weight(.bold)); Text(w.text).font(.note).foregroundStyle(Color.ink2) }
                        Spacer(minLength: 4); Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2)
                    }
                    .padding(14).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }
                }
                .buttonStyle(.card)
            }
        }
    }
    private func need(_ n: Mall.Need) -> some View {
        Part(title: n.title, sub: n.text) {
            VStack(spacing: 0) {
                ForEach(Array(n.rows.enumerated()), id: \.element.id) { i, r in
                    if i > 0 { Hair() }
                    HStack(spacing: 14) {
                        Thumb(shot: r.shot, side: 60)
                        VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.subheadline).lineLimit(1); Text(r.text).font(.tiny).foregroundStyle(Color.ink2); if let m = r.more { Text(m).font(.tiny).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }
                        Spacer(minLength: 0)
                        if let k = r.n { Text("+\(k)").font(.fat(27)).accessibilityLabel("還要 \(k) 件") } else if let d = r.go { Button("去選款式") { shell.go(d.name, ["id": .str(d.id)]) }.buttonStyle(.soft).accessibilityLabel("再叫 \(r.name)") }
                    }
                    .padding(.vertical, 13).accessibilityElement(children: .contain)
                }
            }
            if let c = n.cart {
                Button { if c.done { shell.toTab("cart") } else { fill(n.rows.first { $0.n != nil }?.shot) } } label: { Label(c.text, systemImage: c.done ? "checkmark" : "bag") }.buttonStyle(.softWide).contentTransition(.opacity)
            }
        }
    }
    private func fill(_ shot: Shot?) { Task { if let r = await shell.act("mallCart", as: Filled.self) { if let shot { shell.fly(shot) }; shell.say(r.text, icon: r.warn ? "alert" : "bag") } } }

    // MARK: 上架的商品

    @ViewBuilder private func goods(_ l: Mall.List) -> some View {
        Part(title: "我上架的商品", sub: l.sub.isEmpty ? nil : l.sub) {
            if let n = l.none { Box { VStack(alignment: .leading, spacing: 5) { Text(n.title).font(.ming(18, .headline)); Text(n.text).font(.note).foregroundStyle(Color.ink2) } } }
            LazyVStack(spacing: 0) { ForEach(Array(l.rows.enumerated()), id: \.element.id) { i, r in if i > 0 { Hair() }; MallRow(r: r) } }
        }
    }
}
struct Filled: Decodable { var text: String, warn: Bool }

/// 上架的一款：圖、品名、售價、賺多少、在哪裡賣；右邊是開關
struct MallRow: View {
    let r: Mall.Row
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 10) {
            Button { shell.go("listing", ["id": .str(r.id)], zoom: "l-\(r.id)") } label: {
                HStack(spacing: 14) {
                    Thumb(shot: r.shot).opacity(r.off ? 0.6 : 1).grayscale(r.off ? 0.7 : 0).zoomFrom("l-\(r.id)")
                    VStack(alignment: .leading, spacing: 6) {
                        Text(r.name).font(.subheadline.weight(.medium)).lineLimit(1)
                        HStack(spacing: 8) { Price(n: r.price, size: 24).opacity(r.off ? 0.55 : 1); GainChip(g: r.gain) }
                        HStack(spacing: 6) {
                            if let p = r.paused { Badge(mark: Mark(k: "pre", t: "暫停中")); Text(p.why).lineLimit(2) }
                            else { if !r.on { Badge(mark: Mark(k: "", t: "先不賣")) }; PlatDots(plats: r.plats); Text(r.room).fontWeight(r.warn ? .bold : .medium).foregroundStyle(r.warn ? Color.stamp : .ink2).lineLimit(1) }
                        }
                        .font(.tiny).foregroundStyle(Color.ink2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityLabel("\(r.name)，售價 \(nt(r.price))，\(r.paused?.why ?? r.room)")
            if let p = r.paused { if let g = p.go { Button(g.text) { shell.go(g.name, ["id": .str(g.id)]) }.buttonStyle(.soft) } }
            else { ListFlip(id: r.id, name: r.name, on: r.on) }
        }
        .padding(.vertical, 14)
    }
}
/// 這一款賣不賣
struct ListFlip: View {
    let id: String, name: String, on: Bool
    @Environment(Shell.self) private var shell
    private struct Did: Decodable { var on: Bool, why: String? }
    var body: some View {
        Flip(label: "\(name) 在賣", on: on) { v in
            guard let r = await shell.act("listToggle", ["id": .str(id)], as: Did.self) else { return !v }
            if let w = r.why { shell.say(w, icon: "alert") }
            return r.on
        }
    }
}

/// 網路上放的是另一支手機的那一份：換成這一份，或把那一份搬過來
private struct OtherShop: View {
    let o: Mall.Other
    @Binding var take: Sure?
    @Environment(Shell.self) private var shell
    var body: some View {
        Box { VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: "exclamationmark.triangle").font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44).background { Circle().fill(shell.theme["pink"].soft) }
                VStack(alignment: .leading, spacing: 4) { Text(o.title).font(.subheadline.weight(.bold)); Text(o.text).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true)
            }
            Button("換成這支手機上的") { take = o.take }.buttonStyle(ZoButton(kind: .line, wide: true))
            BringHere(text: "把那一份搬過來這裡", soft: false)
        } }
    }
}
/// 「搬過來」：把別支手機打包好的商城拿過來。這裡已經有一家的先問過才換掉
struct BringHere: View {
    let text: String
    var soft = true
    @Environment(Shell.self) private var shell
    @State private var busy = false
    @State private var ask: Sure?
    private struct Got: Decodable { var ok: Bool, text: String, icon: String, ask: Sure? }
    var body: some View {
        Button { run(false) } label: { HStack(spacing: 8) { if busy { ProgressView().tint(.ink) }; Text(busy ? "正在拿…" : text) } }
            .buttonStyle(ZoButton(kind: soft ? .soft : .ghost, wide: true)).disabled(busy).asks($ask, role: .destructive) { run(true) }
    }
    private func run(_ yes: Bool) {
        busy = true
        Task {
            if let r = await shell.act("bringHere", ["yes": .bool(yes)], as: Got.self) { if let a = r.ask { ask = a } else { shell.say(r.text, icon: r.icon) } }
            busy = false
        }
    }
}
