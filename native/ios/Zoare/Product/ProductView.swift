import SwiftUI

/// 批發商品頁：大圖 → 倒數 → 品名 → 價格＋VIP → 規格 → 尺寸 → 一次買幾個 → 湊單進度 → 同款 → 同系列 → 上架到我的商城。最下面浮著購買單
struct ProductView: View {
    let id: String
    @State private var qty = 0
    @State private var small = false
    var body: some View {
        Load("product", ["id": .str(id), "qty": .int(qty), "small": .bool(small)]) { (m: Product) in
            if let gone = m.gone { Gone(text: gone) } else { ProductBody(m: m, qty: $qty, small: $small) }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
}

private struct ProductBody: View {
    let m: Product
    @Binding var qty: Int
    @Binding var small: Bool
    @Environment(Shell.self) private var shell
    @Environment(\.asked) private var asked
    @State private var ask: Ask?
    @State private var busy = false              // 正在放進購物車：很快連按兩下，只放一次
    /// 現在選了幾個。按得比大腦回得快的時候，先照手指按到的
    private var n: Int { qty == 0 || asked["qty"] == .int(qty) ? m.qty ?? 0 : qty }

    var body: some View {
        ProductPage(id: m.id ?? "", name: m.name ?? "", nice: m.nice ?? m.name ?? "", big: m.big ?? 27, series: m.series ?? "", by: m.by ?? [], line: "jp", shots: m.shots ?? [], fav: m.fav ?? false, share: m.share, left: m.left, until: m.until) {
            EmptyView()
        } first: {
            PriceBox(n: m.price ?? 0, tag: "／\(m.tag ?? "個")", noted: m.vip != nil) {
                if let v = m.vip { SideNote(title: v.title, text: v.text, back: shell.theme["lemon"].soft, go: v.go ? { shell.go("member") } : nil) }
            }
            if let t = m.planned { Text(t).leaded(13, 18.85, .semibold).padding(.top, 12) }
            SpecTable(rows: m.rows ?? []) { ask = m.ask }.padding(.top, 24)
        } rest: {
            if let s = m.size { Passage(title: "尺寸規格", sub: "放在方格紙上比給你看") { SizePart(s: s) }.id("s1") }
            if let u = m.unit { Passage(title: u.title, sub: u.text) { unit(u) }.id("s2") }
            if let p = m.pool { pool(p) }
            if let f = m.family { FamilyShelf(f: f, at: m.id ?? "") }
            if let xs = m.more, !xs.isEmpty { Passage(title: "更多\(m.series ?? "")", more: "看全部", go: { shell.toTab("browse", ["q": .str(m.series ?? ""), "line": "jp"]) }) { CardShelf(cards: xs, spot: "more") } }
            if let s = m.sell { sell(s).id("s3") }
        } foot: {
            if let c = m.cta { BuyBar(note: c.note, sum: c.sum, label: c.label, ok: c.ok, add: add) { if c.ok { count(c.plus) } } }
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }
    private func count(_ plus: Bool) -> some View {
        let u = m.unit?.u ?? 1
        return Counter(n: n, unit: "個", minus: n > u, plus: plus, back: Color.ink.opacity(0.055)) { d in qty = max(u, n + d * u) }
    }

    @ViewBuilder private func unit(_ u: Product.Unit) -> some View {
        UnitDots(u: u, shot: m.shots?.first)
        if let lots = m.lots {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) { ForEach(lots, id: \.small) { l in lot(l) } }.fixedSize(horizontal: false, vertical: true)
                if let n = m.lotNote { Text(n).remark() }
            }
        }
        if let r = m.rule {
            VStack(alignment: .leading, spacing: 10) {
                Text(r.text).leaded(14, 19.6)
                if let p = r.pct { Bar(pct: p, height: 10, least: 4) }
                if let s = r.sum { (Text(s) + Text(r.tail ?? "").fontWeight(.bold)).leaded(14, 21.7) }
                if let go = r.go { Thread1(text: go, size: 15, tall: 21, row: false) { shell.go("member") } }
            }
        }
    }
    /// 整箱／少量：兩張選項卡，直接比「每個多少、一次買幾個、湊單目標」
    private func lot(_ l: Product.Lot) -> some View {
        let on = l.small == (m.small ?? false), shape = RoundedRectangle(cornerRadius: Round.field, style: .continuous)
        return Button { qty = 0; small = l.small } label: {
            VStack(alignment: .leading, spacing: 3) {
                Text(l.title).leaded(.song, 17, 23.8)
                Yen(l.n, 30, light: false)
                VStack(alignment: .leading, spacing: 0) { ForEach(l.lines, id: \.self) { Text($0).leaded(12, 18.6, .semibold).foregroundStyle(Color.ink2) } }
            }
            .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.horizontal, 14).padding(.vertical, 13)
            .background { shape.fill(Color.paper) }.overlay { shape.strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
            .overlay(alignment: .topTrailing) { if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).padding(12).transition(.scale(scale: 0.3).combined(with: .opacity)) } }
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }

    private func pool(_ p: Product.PoolPart) -> some View {
        Passage(title: p.title, more: p.pool == nil ? nil : "看全部", go: { shell.go("pools") }) {
            if let one = p.pool { PoolBox(p: one) }
            if let t = p.text { (Text(p.lead ?? "").fontWeight(.bold) + Text(t)).leaded(15, 24) }
            if !p.notes.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Array(p.notes.enumerated()), id: \.offset) { i, t in HStack(alignment: .top, spacing: 10) { No(n: i + 1).padding(.top, 1); Text(t).leaded(14, 21.7, i == 2 ? .bold : .medium).fixedSize(horizontal: false, vertical: true) } }
                }
            }
        }
    }

    private func sell(_ s: Product.Sell) -> some View {
        Box(pad: 18) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 4) { Text("上架到我的商城").leaded(.song, 17, 23.8); Text(s.text).remark() }.frame(maxWidth: .infinity, alignment: .leading)
                if let label = s.label {
                    Button(label) {
                        if s.go == "list" { Task { if let r = await shell.act("list", ["id": .str(m.id ?? "")], as: Said.self) { shell.say(r.text, icon: "store", action: "去看看") { shell.toTab("mall") } } } }
                        else if let go = s.go { shell.go(go, s.params) }
                    }
                    .buttonStyle(.ghost)
                }
            }
        }
        .padding(.top, 40)
    }

    private func add() {
        guard !busy else { return }
        busy = true
        Task {
            if let r = await shell.act("cartAdd", ["id": .str(m.id ?? ""), "qty": .int(max(1, n)), "small": .bool(m.small ?? false)], as: Added.self) {
                if let s = m.shots?.first { shell.fly(s) }
                shell.say(r.text, icon: "cart", action: "去看看") { shell.toTab("cart") }
                try? await Task.sleep(for: .milliseconds(500))
            }
            busy = false
        }
    }
}
struct Said: Decodable { var text: String }

/// 一組一組排給你看：選了幾組就排幾組（最多畫 3 組），後面寫再加一次會變幾個
private struct UnitDots: View {
    let u: Product.Unit, shot: Shot?
    private var shown: Int { min(u.groups, u.u > 6 ? 2 : 3) }
    private var cols: Int { u.u > 6 ? (u.u + 1) / 2 : max(1, u.u) }
    private let shape = RoundedRectangle(cornerRadius: Round.field, style: .continuous)
    var body: some View {
        Flow(gap: 8, middle: true) {
            ForEach(0..<shown, id: \.self) { _ in group.transition(.scale(scale: 0.5).combined(with: .opacity)) }
            if u.groups > shown { Text("…共 \(u.groups) 組").leaded(14, 19.6, .bold) }
            Text(u.next).remark().padding(.leading, 2)
        }
        .lineLimit(1).animation(.slap, value: u.groups).accessibilityElement(children: .ignore).accessibilityLabel("現在選了 \(u.groups * u.u) 個，一組 \(u.u) 個，\(u.next)")
    }
    /// 一組：12 個以內直接把商品排出來，更多就畫箱子加數字
    @ViewBuilder private var group: some View {
        if u.u <= 12, let shot {
            VStack(alignment: .leading, spacing: 2) {
                ForEach(Array(stride(from: 0, to: u.u, by: cols)), id: \.self) { from in
                    HStack(spacing: 2) { ForEach(from..<min(from + cols, u.u), id: \.self) { _ in Pic(shot: shot, size: 38, shadow: false).frame(width: 34, height: 38) } }
                }
            }
            .padding(.horizontal, 10).padding(.vertical, 8).background { shape.fill(Color.shelf) }
        } else {
            HStack(spacing: 8) { Image(systemName: "shippingbox").font(.system(size: 17)); Text("\(u.u)").font(.cut("fat", 22)) }.padding(.horizontal, 14).padding(.vertical, 10).background { shape.fill(Color.shelf) }
        }
    }
}

/// 同款其他款：這裡放前後幾個，其他的打開面板看
private struct FamilyShelf: View {
    let f: Product.Family, at: String
    @Environment(Shell.self) private var shell
    @State private var all = false
    @State private var spot: String?
    init(f: Product.Family, at: String) {
        self.f = f
        self.at = at
        _spot = State(initialValue: at)          // 一開始就停在現在這一款
    }
    private var near: [Product.Family.One] { let i = f.items.firstIndex { $0.id == at } ?? 0, from = max(0, min(i - 2, f.items.count - 12)); return Array(f.items[from..<min(from + 12, f.items.count)]) }
    private var name: String { "\(f.title)，共 \(f.n) 款" }
    var body: some View {
        Passage(title: "同款其他款", sub: name, more: f.items.count > 12 ? "看全部" : nil, go: { all = true }) {
            ScrollView(.horizontal) { HStack(alignment: .top, spacing: 12) { ForEach(near) { one($0).frame(width: 104).fixedSize(horizontal: false, vertical: true).id($0.id) } }.scrollTargetLayout() }
                .scrollPosition(id: $spot, anchor: .leading).scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
        }
        .sheet(isPresented: $all) { Sheet(title: name) { LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: 3), spacing: 16) { ForEach(f.items) { one($0) } } } }
    }
    private func one(_ x: Product.Family.One) -> some View {
        Button { all = false; if x.id != at { shell.swap(Route("product", ["id": .str(x.id)])) } } label: {
            VStack(alignment: .leading, spacing: 3) {
                Tile(shot: x.shot, side: 104, pad: 9).overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.ink, lineWidth: x.id == at ? 2 : 0) }.padding(.bottom, 5)
                Text(x.name).leaded(12, 16.8, x.id == at ? .bold : .medium).lineLimit(2).multilineTextAlignment(.leading)
                Text(nt(x.n)).font(.slim(14, .body)).lineLimit(1)
            }
        }
        .buttonStyle(.card).accessibilityAddTraits(x.id == at ? .isSelected : [])
    }
}
