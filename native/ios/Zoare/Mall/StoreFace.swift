import SwiftUI

// 客人看到的店面。五種樣子（小誌、雜誌封面、特賣傳單、選物店、黑板菜單）共用同一份資料、同一組段落，
// 門面各自排（StoreHead），顏色和字從 Skin 查，商品卡在 StoreCard.swift。全部平塗：不用漸層、光暈。
//   StoreFace(s:wide:taps:)  真的店面，照手機的寬度排，能按
//   MiniStore(s:k:high:at:)  縮小的店面：照 390 寬排好再整個縮小，看到的比例跟客人一模一樣；at＝捲到哪一段

struct StoreFace: View {
    let s: Store
    var wide: CGFloat = 390, taps: ShopTaps?, zoom: CGFloat = 1
    var spots: Binding<[String: CGFloat]>?         // 每一段從哪裡開始（縮圖要捲過去用）
    private var sk: Skin { Skin(s) }
    private var W: CGFloat { s.id == "cute" ? wide - 20 : wide }
    private var inner: CGFloat { W - sk.pad * 2 }

    var body: some View {
        Group { if taps == nil { VStack(alignment: .leading, spacing: 0) { content } } else { LazyVStack(alignment: .leading, spacing: 0) { content } } }
            .padding(.horizontal, s.id == "cute" ? 10 : 0).padding(.top, s.id == "cute" ? 10 : 0)
            .frame(width: wide, alignment: .topLeading).background(alignment: .top) { paper }.foregroundStyle(sk.ink)
            .coordinateSpace(.named("store")).environment(\.dynamicTypeSize, .large)
    }
    /// 底色。小誌是一張貼在白紙上的色紙，左邊兩根釘書針
    @ViewBuilder private var paper: some View {
        if s.id == "cute" {
            ZStack(alignment: .topLeading) { Color.white; sk.c.padding(.horizontal, 10).padding(.top, 10); Staple().offset(x: 3, y: 236); Staple().offset(x: 3, y: 590) }
        } else { sk.bg }
    }
    @ViewBuilder private var content: some View {
        StoreHead(s: s, sk: sk, W: W, taps: taps, zoom: zoom)
        ForEach(spots("part", s.parts) { $0.id }) { part($0.v, $0.n) }
        if !s.foot.isEmpty { foot }
    }

    // MARK: 一段一段

    @ViewBuilder private func part(_ p: Store.Part, _ i: Int) -> some View {
        Color.clear.frame(height: gap(p.id)).onGeometryChange(for: CGFloat.self) { $0.frame(in: .named("store")).maxY } action: { y in spots?.wrappedValue[p.id] = y }
        switch p.id {
        case "notice": notice(glue(p.text ?? ""))
        case "pick": if s.id != "cute" { title(p) }; rail(p.groups?.first?.cards ?? [])
        case "cats": cats(p)
        case "all":
            if !s.peek { title(p) }
            if p.search { search }
            if let none = p.none { Text(none).font(sk.word(15)).padding(.vertical, 24).padding(.horizontal, sk.pad) }
            ForEach(spots("group", p.groups ?? [])) { g in if let name = g.v.name { group(name, first: g.n == 0) }; grid(g.v.cards) }
        case "how": title(p); ForEach(spots("step", p.steps ?? [])) { step($0.n + 1, $0.v) }
        case "about": title(p); about(p.text ?? "")
        case "line": title(p); line(p.text ?? "")
        default: EmptyView()
        }
    }
    private func gap(_ id: String) -> CGFloat {
        switch s.id { case "market": 14; case "mag": s.peek ? 26 : 52; case "cute": id == "pick" ? 26 : 40; case "mini": id == "notice" ? 20 : 40; default: 40 }
    }

    @ViewBuilder private func title(_ p: Store.Part) -> some View {
        let note = p.note ?? "", font = Font.cut(s.sign, sk.title)
        switch s.id {
        case "market":
            HStack(alignment: .firstTextBaseline) { Text(p.title).font(font).tracking(0.4); Spacer(minLength: 12); Text(note).font(sk.plain(14)).foregroundStyle(sk.pop) }
                .foregroundStyle(.white).padding(.horizontal, 12).frame(height: 44).background(Color.ink).padding(.bottom, 12).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
        case "menu":
            HStack(spacing: 14) { Rectangle().fill(sk.chalk).frame(height: 1.5); Text(p.title).font(font).foregroundStyle(sk.chalk).row(39); if !note.isEmpty { Text(note).font(sk.plain(14)) }; Rectangle().fill(sk.chalk).frame(height: 1.5) }
                .padding(.horizontal, sk.pad).padding(.bottom, 16).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
        default:
            VStack(spacing: 10) {
                if s.id == "mag" { Rectangle().fill(Color.ink).frame(height: 4) }
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(p.title).font(font).tracking(["ming", "hei", "retro"].contains(s.sign) && s.id != "mini" ? sk.title * -0.02 : 0).foregroundStyle(s.id == "mag" ? .ink : sk.big).row(sk.title * 1.15)
                    Spacer(minLength: 0)
                    Text(note).font(sk.plain(13, s.id == "mini" ? .medium : .bold))
                }
            }
            .padding(.horizontal, sk.pad).padding(.bottom, 16).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
        }
    }
    private func group(_ name: String, first: Bool) -> some View { Text(name).font(.cut("kai", 25)).foregroundStyle(sk.chalk).padding(.top, first ? 0 : 48).padding(.bottom, 20).padding(.horizontal, sk.pad).accessibilityAddTraits(.isHeader) }

    // MARK: 商品

    /// 整家店是一長串：同一個商品會出現兩次（主打、全部商品），代號前面加上在哪一段，手機才不會認成同一個、漏畫後面那個
    private struct Spot<T>: Identifiable { var id: String, n: Int, v: T }
    private func spots<T>(_ at: String, _ list: [T], id: ((T) -> String)? = nil) -> [Spot<T>] { list.enumerated().map { n, v in Spot(id: "\(at)/\(id?(v) ?? "\(n)")", n: n, v: v) } }
    private func pairs(_ at: String, _ cards: [Goods], from: Int = 0) -> [Spot<[Goods]>] { stride(from: from, to: cards.count, by: 2).map { i in Spot(id: "\(at)/\(cards[i].id)", n: i, v: Array(cards[i..<min(i + 2, cards.count)])) } }
    private func card(_ g: Goods, _ kind: StoreCard.Kind, _ w: CGFloat, _ i: Int, wide: Bool = false) -> StoreCard { StoreCard(g: g, kind: kind, word: s.word, sk: sk, w: w, i: i, wide: wide, zoom: zoom, taps: taps) }

    @ViewBuilder private func grid(_ cards: [Goods]) -> some View {
        switch s.layout {
        case "list": ForEach(spots("all", cards) { $0.id }) { card($0.v, .list, inner, $0.n).padding(.horizontal, sk.pad) }
        case "one":
            ForEach(spots("all", cards) { $0.id }) { x in
                let i = x.n, g = x.v
                if s.id == "market" { card(g, .one, inner - 2.5, i).cell(sk, first: i == 0, edge: true).padding(.horizontal, sk.pad) } else { card(g, .one, inner, i).fixedSize(horizontal: false, vertical: true).padding(.horizontal, sk.pad).padding(.bottom, i < cards.count - 1 ? rowGap : 0) }
            }
        default: two(cards, .two)
        }
    }
    private var rowGap: CGFloat { s.id == "mag" ? 34 : s.id == "mini" ? 32 : 26 }
    @ViewBuilder private func two(_ cards: [Goods], _ kind: StoreCard.Kind, from: Int = 0) -> some View {
        let across: CGFloat = s.id == "market" ? 0 : s.is("mag", "mini") || kind == .big ? 14 : 12, w = (inner - across - (s.id == "market" ? 2.5 : 0)) / 2, drop: CGFloat = s.id == "mag" && kind == .two ? 44 : 0
        let rows = pairs(kind == .big ? "pick" : "all", cards, from: from)
        ForEach(rows) { r in
            HStack(alignment: .top, spacing: across) {
                ForEach(Array(r.v.enumerated()), id: \.element.id) { j, g in
                    if s.id == "market" { card(g, kind, w, r.n + j).cell(sk, first: r.n == 0, edge: j == 0) } else { card(g, kind, w, r.n + j).offset(y: j == 1 ? drop : 0) }
                }
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, sk.pad).padding(.bottom, r.id == rows.last?.id ? drop : s.id == "market" ? 0 : rowGap)
        }
    }
    /// 主打：小誌、雜誌排在封面底下一排；特賣傳單一款一格；選物店單數的第一款放一整排；黑板兩欄
    @ViewBuilder private func rail(_ cards: [Goods]) -> some View {
        switch s.id {
        case "market": ForEach(spots("pick", cards) { $0.id }) { card($0.v, .big, inner - 2.5, $0.n).cell(sk, first: $0.n == 0, edge: true).padding(.horizontal, sk.pad) }
        case "mini", "menu":
            let alone = s.id == "mini" ? cards.count % 2 == 1 : cards.count == 1
            if alone, let g = cards.first { card(g, .big, inner, 0, wide: true).fixedSize(horizontal: false, vertical: true).padding(.horizontal, sk.pad).padding(.bottom, cards.count > 1 ? rowGap : 0) }
            two(cards, .big, from: alone ? 1 : 0)
        default:
            let n = CGFloat(max(1, cards.count)), w = (inner - 12 * (n - 1)) / n
            HStack(alignment: .top, spacing: 12) { ForEach(Array(cards.enumerated()), id: \.element.id) { i, g in card(g, .side, w, i) } }.fixedSize(horizontal: false, vertical: true).padding(.horizontal, sk.pad)
        }
    }

    // MARK: 公告、分類、搜尋、怎麼買、關於我們、聯絡、頁尾

    @ViewBuilder private func notice(_ t: String) -> some View {
        switch s.id {
        case "mag": Text("「\(t)」").font(.cut("ming", 25)).lineSpacing(2).padding(.leading, -8).padding(.horizontal, sk.pad)
        case "menu": Text(t).font(.cut("kai", 19)).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.horizontal, sk.pad)
        case "mini": Text(t).font(sk.plain(14, .medium)).lineSpacing(4).multilineTextAlignment(.center).padding(.vertical, 12).padding(.horizontal, 14).frame(maxWidth: .infinity).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(sk.slip) }.padding(.horizontal, sk.pad)
        case "market": Text(t).font(sk.plain(16, .heavy)).lineSpacing(5).foregroundStyle(Color.ink).padding(.vertical, 12).padding(.horizontal, 14).frame(maxWidth: .infinity, alignment: .leading).background(sk.pop).border(Color.ink, width: 3).padding(.horizontal, sk.pad)
        default: Text(t).font(sk.word(16)).lineSpacing(6).foregroundStyle(Color.ink).padding(.vertical, 12).padding(.horizontal, 14).frame(maxWidth: .infinity, alignment: .leading).background(.white).padding(.horizontal, sk.pad - 4).rotationEffect(.degrees(0.7))
        }
    }

    private func cats(_ p: Store.Part) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: s.id == "mag" ? 20 : 8) { ForEach(Array(([""] + (p.cats ?? [])).enumerated()), id: \.element) { i, c in StoreCat(text: c.isEmpty ? "全部" : c, on: c == (p.cat ?? ""), sk: sk, i: i) { taps?.cat(c) } } }.padding(.vertical, 4)
        }
        .scrollIndicators(.hidden).contentMargins(.horizontal, sk.pad, for: .scrollContent)
    }

    @ViewBuilder private var search: some View {
        let bar = HStack(spacing: 10) {
            Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .medium)).frame(width: 20)
            if let taps { TextField("找商品", text: taps.find, prompt: Text("找商品").foregroundStyle(sk.slipInk.opacity(0.75))).font(.system(size: 16, weight: .medium)).submitLabel(.search).autocorrectionDisabled() } else { Text("找商品").font(.system(size: 16, weight: .medium)).opacity(0.75); Spacer() }
        }
        .foregroundStyle(sk.slipInk).padding(.horizontal, s.id == "mag" ? 0 : s.id == "mini" ? 18 : 14).frame(height: 48)
        Group {
            switch s.id {
            case "mag": bar.overlay(alignment: .bottom) { Rectangle().fill(Color.ink).frame(height: 1.5) }
            case "mini": bar.background { Capsule().fill(sk.slip) }
            case "market": bar.background(.white).border(Color.ink, width: 2)
            case "menu": bar.border(sk.line, width: 1.5)
            default: bar.background(.white)
            }
        }
        .padding(.horizontal, sk.pad).padding(.bottom, 22)
    }

    private func step(_ n: Int, _ t: String) -> some View {
        let mini = s.id == "mini", market = s.id == "market"
        return HStack(spacing: mini ? 14 : 10) {
            if mini { Text("\(n)").font(.cut("slim", 15)).frame(width: 32, height: 32).background { Circle().fill(sk.pale) } }
            else if market { Text("\(n)").font(.cut("tall", 25)).foregroundStyle(.white).frame(width: 36, height: 36).background(Color.ink) }
            else { Text("\(n)").font(.cut(s.id == "mag" ? "fat" : s.sign, 46)).foregroundStyle(s.id == "mag" ? .ink : sk.big).row(46).frame(width: 46, alignment: .leading) }
            Text(t).font(sk.word(s.id == "menu" ? 17 : mini ? 14 : 15, market ? .bold : .medium)).lineSpacing(s.is("cute", "menu") ? 3 : mini ? 3 : 5).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 12).overlay(alignment: .top) { if !(mini && n == 1) { Rule(sk: sk, thick: mini ? 1 : market ? 2 : 1.5, color: s.id == "mag" ? .ink : nil) } }.padding(.horizontal, sk.pad).accessibilityElement(children: .combine)
    }

    @ViewBuilder private func about(_ t: String) -> some View {
        if s.id == "mag" {
            // 第一個字放大，像雜誌內文的開頭
            HStack(alignment: .top, spacing: 14) {
                HStack(alignment: .top, spacing: 8) { Text(String(t.prefix(1))).font(.cut("ming", 62)).foregroundStyle(sk.c2W).row(57); Text(String(t.dropFirst())).font(.system(size: 16, weight: .medium)).lineSpacing(10).frame(maxWidth: .infinity, alignment: .leading) }.accessibilityElement(children: .ignore).accessibilityLabel(t)
                StoreLogo(mark: s.mark, side: 76)
            }
            .padding(.horizontal, sk.pad)
        } else {
            let row = HStack(alignment: .top, spacing: 14) { StoreLogo(mark: s.mark, side: s.id == "mini" ? 64 : 56); Text(t).font(sk.word(s.id == "menu" ? 17 : s.id == "mini" ? 14 : 15)).lineSpacing(s.is("cute", "menu") ? 4 : s.id == "mini" ? 5.5 : 8).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) }
            if s.id == "cute" { row.foregroundStyle(Color.ink).padding(.vertical, 16).padding(.horizontal, 14).background(.white).rotationEffect(.degrees(-0.6)).padding(.horizontal, sk.pad) } else { row.padding(.horizontal, sk.pad) }
        }
    }

    private func line(_ id: String) -> some View {
        let mini = s.id == "mini", menu = s.id == "menu", mag = s.id == "mag"
        return HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) { Text("LINE ID").font(sk.plain(12)); Text(id).font(.cut("slim", mini ? 21 : 25)).minimumScaleFactor(0.6).lineLimit(2).textSelection(.enabled) }.frame(maxWidth: .infinity, alignment: .leading)
            Button { taps?.copyLine() } label: { Label("複製", systemImage: "doc.on.doc").font(sk.plain(mini ? 14 : 15, mini ? .bold : .heavy)).padding(.horizontal, 16).frame(minHeight: 44).foregroundStyle(menu ? sk.board : .white).background { RoundedRectangle(cornerRadius: mini ? 14 : 0, style: .continuous).fill(menu ? sk.chalk : .ink) } }.buttonStyle(.card).accessibilityLabel("複製 LINE ID：\(id)")
        }
        .foregroundStyle(s.id == "market" ? sk.cInk : sk.slipInk).padding(.vertical, mini ? 16 : 14).padding(.leading, mag ? 0 : mini ? 18 : 16).padding(.trailing, mag ? 0 : 14)
        .background { if mini { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(sk.slip) } else if s.id == "market" { sk.c.border(Color.ink, width: 3) } else if menu { Color.clear.border(sk.line, width: 1.5) } else if !mag { Color.white } }
        .overlay(alignment: .top) { if mag { Rectangle().fill(Color.ink).frame(height: 1.5) } }.overlay(alignment: .bottom) { if mag { Rectangle().fill(Color.ink).frame(height: 1.5) } }
        .rotationEffect(.degrees(s.id == "cute" ? 0.5 : 0)).padding(.horizontal, sk.pad)
    }

    private var foot: some View {
        let mini = s.id == "mini"
        return VStack(alignment: mini ? .center : .leading, spacing: 4) {
            ForEach(s.foot, id: \.self) { Text($0).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
            Button { taps?.report() } label: { HStack(spacing: 6) { Image(systemName: "flag").font(.system(size: 12, weight: .semibold)); Text("檢舉這家店").fontWeight(mini ? .medium : .bold).underline() }.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("檢舉這家店：\(s.name)")
        }
        .font(.system(size: 12, weight: .medium)).multilineTextAlignment(mini ? .center : .leading).foregroundStyle(mini ? sk.ink2 : sk.ink).frame(maxWidth: .infinity, alignment: mini ? .center : .leading).padding(.top, 48).padding(.bottom, 30).padding(.horizontal, sk.pad)
    }
}
private extension Store { func `is`(_ ids: String...) -> Bool { ids.contains(id) } }

/// 特賣傳單的格子：右邊和下面各一條粗線；最上面一排多一條上線、最左邊一格多一條左線
private extension View {
    func cell(_ sk: Skin, first: Bool, edge: Bool) -> some View {
        let t: CGFloat = 2.5
        return frame(maxHeight: .infinity, alignment: .top).padding(.trailing, 0)
            .overlay(alignment: .trailing) { Rectangle().fill(sk.line).frame(width: t) }.overlay(alignment: .bottom) { Rectangle().fill(sk.line).frame(height: t) }
            .overlay(alignment: .leading) { if edge { Rectangle().fill(sk.line).frame(width: t).offset(x: -t) } }.overlay(alignment: .top) { if first { Rectangle().fill(sk.line).frame(height: t).padding(.leading, edge ? -t : 0) } }
            .padding(.leading, edge ? t : 0)
    }
}
private struct Staple: View { var body: some View { HStack(spacing: 0) { Color(hex: "#74777a"); Color(hex: "#eceeef"); Color(hex: "#85888b") }.frame(width: 3, height: 26) } }

/// 分類的一顆
struct StoreCat: View {
    let text: String, on: Bool, sk: Skin
    var i = 0, panel = false                       // panel＝在店裡打開的面板裡（款式、取貨方式）
    let run: () -> Void
    var body: some View {
        Button(action: run) { face.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
    @ViewBuilder private var face: some View {
        let label = Text(text).lineLimit(1)
        if panel, sk.id != "mini" {
            label.font(sk.pick).padding(.horizontal, sk.id == "mag" ? 8 : 15).frame(minWidth: 52, minHeight: 44).foregroundStyle(on ? sk.sheet : sk.ink).background(on ? sk.ink : .clear).border(sk.ink, width: 1.5)
                .overlay(alignment: .bottom) { if on, sk.id == "mag" { Rectangle().fill(sk.c2W).frame(height: 4) } }.rotationEffect(.degrees(sk.id == "cute" && i % 2 == 1 ? 1 : 0))
        } else {
            switch sk.id {
            case "mag": label.font(.cut("ming", 19)).padding(.horizontal, 2).frame(minWidth: 44, minHeight: 44).foregroundStyle(Color.ink).overlay(alignment: .bottom) { if on { Rectangle().fill(sk.c2W).frame(height: 4) } }
            case "mini": label.font(sk.plain(14, on ? .bold : .medium)).padding(.horizontal, 17).frame(minWidth: 52, minHeight: 44).foregroundStyle(on ? .white : .ink).background { Capsule().fill(on ? Color.ink : sk.slip) }
            case "menu": label.font(.cut("kai", 17)).padding(.horizontal, 15).frame(minWidth: 52, minHeight: 44).foregroundStyle(on ? sk.board : sk.ink).background(on ? sk.chalk : .clear).border(on ? .clear : sk.line, width: 1.5)
            case "market": label.font(sk.plain(15, .heavy)).padding(.horizontal, 15).frame(minWidth: 52, minHeight: 44).foregroundStyle(on ? .white : .ink).background(on ? Color.ink : .white).border(Color.ink, width: 2)
            default: label.font(sk.word(15)).padding(.horizontal, 15).frame(minWidth: 52, minHeight: 44).foregroundStyle(on ? .white : .ink).background(on ? Color.ink : .white).rotationEffect(.degrees(i % 2 == 0 ? -1.2 : 1))
            }
        }
    }
}

/// 縮小的店面。high＝看得到多高；at＝捲到哪一段（top 是最上面）
struct MiniStore: View {
    let s: Store, k: CGFloat, high: CGFloat
    var at = "top"
    @State private var spots: [String: CGFloat] = [:]
    @State private var tall: CGFloat = 0
    private var up: CGFloat { at == "top" ? 0 : min(max(0, tall - high / k), max(0, (spots[at] ?? 0) - 16)) }
    var body: some View {
        StoreFace(s: s, zoom: k, spots: $spots).fixedSize(horizontal: false, vertical: true)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
            .frame(minHeight: high / k, alignment: .top).background { Skin(s).bg }
            .scaleEffect(k, anchor: .topLeading).offset(y: -up * k).animation(.smooth(duration: 0.55), value: up)
            .frame(width: 390 * k, height: high, alignment: .topLeading).clipped()
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}
