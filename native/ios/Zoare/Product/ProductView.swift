import SwiftUI

/// 批發商品頁：大圖 → 倒數 → 品名 → 價格＋VIP → 規格 → 尺寸 → 一次買幾個 → 湊單進度 → 同款 → 同系列 → 上架到我的商城。最下面貼著購買單
struct ProductView: View {
    let id: String
    @State private var qty = 0
    @State private var small = false
    var body: some View {
        Load("product", ["id": .str(id), "qty": .int(qty), "small": .bool(small)]) { (m: Product) in
            if let gone = m.gone { Gone(text: gone) } else { ProductBody(m: m, qty: $qty, small: $small) }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}

private struct ProductBody: View {
    let m: Product
    @Binding var qty: Int
    @Binding var small: Bool
    @Environment(Shell.self) private var shell
    @State private var ask: Ask?
    @State private var past = false             // 大標滑過去了：品名放到最上面那一條

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Gallery(shots: m.shots ?? [], page: m.pg ?? "cover")
                    head.padding(.horizontal, Gap.side).padding(.top, 24)
                    VStack(alignment: .leading, spacing: 46) {
                        if let s = m.size { VStack(alignment: .leading, spacing: 14) { Head(title: "尺寸規格", sub: "放在方格紙上比給你看"); SizePart(s: s) }.id("s1") }
                        if let u = m.unit { unit(u).id("s2") }
                        if let p = m.pool { pool(p) }
                        if let f = m.family { FamilyShelf(f: f, at: m.id ?? "") }
                        if let xs = m.more, !xs.isEmpty { VStack(alignment: .leading, spacing: 14) { Head(title: "更多\(m.series ?? "")", more: "看全部") { shell.toTab("browse", ["q": .str(m.series ?? ""), "line": "jp"]) }; CardShelf(cards: xs, spot: "more") } }
                        if let s = m.sell { sell(s).id("s3") }
                    }
                    .padding(.horizontal, Gap.side).padding(.top, 46).padding(.bottom, 40)
                }
            }
            .task { if Launch.scroll > 0 { try? await Task.sleep(for: .seconds(1)); reader.scrollTo("s\(Int(Launch.scroll))", anchor: .top) } }
        }
        .dock {
            if let c = m.cta { BuyBar(note: c.note, sum: c.sum, label: c.label, ok: c.ok, add: add) { if c.ok { Counter(n: m.qty ?? 0, unit: "個", minus: c.minus, plus: c.plus) { d in qty = (m.qty ?? 0) + d * (m.unit?.u ?? 1) } } } }
        }
        .toolbar {
            ToolbarItem(placement: .principal) { Text(m.title ?? "").font(.ming(17, .headline)).lineLimit(1).opacity(past ? 1 : 0).animation(.easeOut(duration: 0.18), value: past) }
            ProductTools(id: m.id ?? "", fav: m.fav ?? false, share: m.share, shell: shell)
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }

    private var head: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let end = m.until { FlipClock(end: end, size: 19, word: "結單") }
            TitleBlock(title: m.title ?? "", series: m.series ?? "", by: m.by ?? [], line: "jp", left: m.left)
                .onGeometryChange(for: Bool.self) { $0.frame(in: .global).maxY < 110 } action: { past = $0 }
            HStack(alignment: .center) {
                Price(n: m.price ?? 0, size: 56, tag: m.tag).minimumScaleFactor(0.6)
                Spacer(minLength: 8)
                if let v = m.vip {
                    Button { shell.go("member") } label: {
                        HStack(spacing: 8) { VStack(alignment: .leading, spacing: 2) { Text(v.title).font(.subheadline.weight(.bold)); Text(v.text).font(.caption) }; if v.go { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) } }
                            .lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 13).padding(.vertical, 10).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }
                    }
                    .buttonStyle(.card).disabled(!v.go)
                }
            }
            if m.planned == true { Text("購物車裡有會員方案，這裡先用新等級的價格").font(.note.weight(.semibold)) }
            SpecTable(rows: m.rows ?? []) { ask = m.ask }.padding(.top, 4)
        }
    }

    private func unit(_ u: Product.Unit) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Head(title: u.title, sub: u.text)
            UnitDots(u: u, shot: m.shots?.first)
            if let lots = m.lots {
                HStack(spacing: 10) { ForEach(lots, id: \.small) { l in lot(l) } }
                if let n = m.lotNote { Text(n).font(.note).foregroundStyle(Color.ink2) }
            }
            if let r = m.rule {
                VStack(alignment: .leading, spacing: 9) {
                    Text(r.text).font(.subheadline)
                    if let p = r.pct { Bar(pct: p, height: 10, color: r.ok ? shell.theme["alt"].vivid : .ink) }
                    if let s = r.sum { (Text(s) + Text(r.tail ?? "").bold()).font(.subheadline) }
                    if r.vip { Button { shell.go("member") } label: { Text("VIP 沒有門檻，看會員方案").font(.subheadline.weight(.bold)).underline().frame(minHeight: 44) }.buttonStyle(.card) }
                }
            }
        }
    }
    private func lot(_ l: Product.Lot) -> some View {
        let on = l.small == (m.small ?? false)
        return Button { qty = 0; small = l.small } label: {
            VStack(alignment: .leading, spacing: 4) { Text(l.title).font(.ming(17, .headline)); Price(n: l.n, size: 28); ForEach(l.lines, id: \.self) { Text($0).font(.caption).foregroundStyle(Color.ink2) } }
                .frame(maxWidth: .infinity, alignment: .leading).padding(14).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }
                .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).stroke(Color.ink, lineWidth: on ? 2 : 0) }
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }

    private func pool(_ p: Product.PoolPart) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let one = p.pool { Head(title: p.title, more: "看全部") { shell.go("pools") }; PoolBox(p: one) } else { Head(title: p.title) }
            if let t = p.text { (Text(p.lead ?? "").bold() + Text(t)).font(.subheadline) }
            ForEach(Array(p.notes.enumerated()), id: \.offset) { i, n in HStack(alignment: .firstTextBaseline, spacing: 10) { Num(n: i + 1, size: 24); Text(n).font(.subheadline) } }
        }
    }

    private func sell(_ s: Product.Sell) -> some View {
        Box {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) { Text("上架到我的商城").font(.ming(17, .headline)); Text(s.text).font(.note).foregroundStyle(Color.ink2) }.frame(maxWidth: .infinity, alignment: .leading)
                if let label = s.label {
                    Button(label) {
                        if s.go == "list" { Task { if let r = await shell.act("list", ["id": .str(m.id ?? "")], as: Said.self) { shell.say(r.text, icon: "store", action: "去看看") { shell.toTab("mall") } } } }
                        else if let go = s.go { shell.go(go, s.params) }
                    }
                    .buttonStyle(.ghost)
                }
            }
        }
    }

    private func add() {
        Task {
            guard let r = await shell.act("cartAdd", ["id": .str(m.id ?? ""), "qty": .int(m.qty ?? 1), "small": .bool(m.small ?? false)], as: Added.self) else { return }
            if let s = m.shots?.first { shell.fly(s) }
            shell.say(r.text, icon: "cart", action: "去看看") { shell.toTab("cart") }
        }
    }
}
struct Said: Decodable { var text: String }

/// 一組一組排給你看：選了幾組就排幾組
private struct UnitDots: View {
    let u: Product.Unit, shot: Shot?
    private var shown: Int { min(u.groups, u.u > 6 ? 2 : 3) }
    private var cols: Int { u.u > 6 ? Int((Double(u.u) / 2).rounded(.up)) : u.u }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                ForEach(0..<shown, id: \.self) { _ in group.transition(.scale(scale: 0.5).combined(with: .opacity)) }
                if u.groups > shown { Text("…共 \(u.groups) 組").font(.subheadline.weight(.semibold)) }
            }
            Text(u.next).font(.note).foregroundStyle(Color.ink2)
        }
        .animation(.slap, value: u.groups).accessibilityElement(children: .ignore).accessibilityLabel("現在選了 \(u.groups * u.u) 個，一組 \(u.u) 個")
    }
    @ViewBuilder private var group: some View {
        if u.u <= 12, let shot {
            let side: CGFloat = u.u == 1 ? 58 : min(38, 230 / CGFloat(max(1, cols) * (u.u > 6 ? 1 : 1)))
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(side), spacing: 3), count: max(1, cols)), spacing: 4) { ForEach(0..<u.u, id: \.self) { _ in Pic(shot: shot, size: side, shadow: false).frame(width: side, height: side) } }
                .fixedSize().padding(8).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.shelf) }
        } else {
            HStack(spacing: 8) { Image(systemName: "shippingbox").font(.system(size: 22)); Text("\(u.u)").font(.fat(24)) }.padding(.horizontal, 16).padding(.vertical, 12).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.shelf) }
        }
    }
}

/// 一組湊單進度：代號、大大的百分比、進度條
struct PoolBox: View {
    let p: Pool
    var body: some View {
        Box {
            VStack(spacing: 8) {
                HStack(alignment: .firstTextBaseline) { Text(p.label).font(.ming(18, .headline)); Spacer(); Text("\(p.pct)%").font(.fat(34)).contentTransition(.numericText(value: Double(p.pct))) }
                Bar(pct: p.pct, height: 10, back: .white)
                HStack { Text(p.text); Spacer(minLength: 8); Text("湊滿\(p.target)") }.font(.caption).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.75)
            }
        }
    }
}

/// 同款其他款：這裡放前後幾個，其他的打開面板看
private struct FamilyShelf: View {
    let f: Product.Family, at: String
    @Environment(Shell.self) private var shell
    @State private var all = false
    private var near: [Product.Family.One] { let i = f.items.firstIndex { $0.id == at } ?? 0, from = max(0, min(i - 2, f.items.count - 12)); return Array(f.items[from..<min(from + 12, f.items.count)]) }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if f.items.count > 12 { Head(title: "同款其他款", sub: "\(f.title)，共 \(f.n) 款", more: "看全部") { all = true } } else { Head(title: "同款其他款", sub: "\(f.title)，共 \(f.n) 款") }
            ScrollView(.horizontal) { LazyHStack(alignment: .top, spacing: 10) { ForEach(near) { one($0).frame(width: 104) } } }
                .scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
        }
        .sheet(isPresented: $all) { Sheet(title: "\(f.title)，共 \(f.n) 款") { LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: 3), spacing: 18) { ForEach(f.items) { one($0) } } } }
    }
    private func one(_ x: Product.Family.One) -> some View {
        Button { all = false; if x.id != at { shell.swap(Route("product", ["id": .str(x.id)])) } } label: {
            VStack(alignment: .leading, spacing: 5) {
                Tile(shot: x.shot, side: 104, pad: 9).overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).stroke(Color.ink, lineWidth: x.id == at ? 2 : 0) }
                Text(x.name).font(.caption).lineLimit(2).multilineTextAlignment(.leading)
                Text(nt(x.n)).font(.slim(13))
            }
        }
        .buttonStyle(.card).accessibilityAddTraits(x.id == at ? .isSelected : [])
    }
}
