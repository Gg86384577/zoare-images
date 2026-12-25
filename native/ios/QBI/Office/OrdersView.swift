import SwiftUI

// 後台｜訂單：一張單一列，名字旁邊寫現在輪到誰（有顏色的等你做，灰的在等別人）。要對帳的直接在這裡按「收到了」。

struct OrdersPage: Decodable, Equatable {
    struct Plat: Decodable, Equatable, Identifiable { var id: String, name: String, stage: String }
    struct Tab: Decodable, Equatable { var id: String, name: String, n: Int, on: Bool, dot: String, say: String }
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, tag: Mark, total: Int, sub: String, pics: [Shot], more: Int; var quick: Press? }
    var title: String, find: String, plats: [Plat], chips: [Tab], note: String, rows: [Row], more: String
    var none: Words?
}
struct OrdersBox: OfficePage { var on: OfficeOn; var d: OrdersPage? }

struct OrdersView: View {
    @State private var plat: String
    @State private var stage: String
    @State private var only: String              // 從首頁「運費沒填」「有差額」進來的，只看那一種
    @State private var find = ""
    @State private var shown = 0
    @State private var jump: String?
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    init(plat: String, stage: String, only: String) { _plat = State(initialValue: plat); _stage = State(initialValue: stage); _only = State(initialValue: only) }
    /// 這一頁問大腦哪一份（進來之前先問好的那一份，參數要一模一樣）
    static func ask(_ plat: String, _ stage: String, _ find: String, _ only: String, _ shown: Int) -> Args { ["plat": .str(plat), "stage": .str(stage), "q": .str(find), "only": .str(only), "shown": .int(shown)] }
    var body: some View {
        OfficeLoad("orders", Self.ask(plat, stage, find, only, shown)) { (p: OrdersBox, d: OrdersPage) in
            Framed(title: d.title, page: "cover", jump: $jump, jumpAt: .top) { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                FindBox(place: d.find, text: $find).padding(.top, 14)
                Seg(list: d.plats.map { Seg.One(id: $0.id, name: $0.name) }, at: plat, back: .white.opacity(0.55)) { id in plat = id; stage = d.plats.first { $0.id == id }?.stage ?? "all"; only = ""; shown = 0 }.padding(.top, 10)
            } bar: { chips(d.chips) } rest: {
                VStack(alignment: .leading, spacing: 12) {
                    MissBox(text: p.on.miss)
                    if !d.note.isEmpty { Text(d.note).font(.note).foregroundStyle(Color.ink2).contentTransition(.numericText()) }
                    VStack(spacing: 0) { ForEach(d.rows) { r in OrderRow(r: r).overlay(alignment: .top) { Hair() } }; if !d.rows.isEmpty { Hair() } }
                    if let n = d.none { NoneBox(words: n) }
                    MoreButton(text: d.more) { shown = d.rows.count + 30 }.padding(.top, 8)
                }
                .padding(.top, -8)
            }
        }
        .onChange(of: find) { _, _ in shown = 0 }
    }
    /// 卡在哪一步的各有幾張。黃點＝等你做，紅點＝要退錢
    private func chips(_ list: [OrdersPage.Tab]) -> some View {
        ScrollViewReader { reader in
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(Array(list.enumerated()), id: \.offset) { _, c in
                        Button { stage = c.id; only = ""; shown = 0 } label: {
                            HStack(spacing: 6) {
                                if !c.dot.isEmpty { Circle().fill(shell.theme.dot(c.dot == "warn" ? "stuck" : "need")).frame(width: 8, height: 8).overlay { Circle().stroke(Color.ink.opacity(0.3), lineWidth: 1) } }
                                Text(c.name)
                                if c.say.isEmpty { Text("\(c.n)").font(.slim(14)).opacity(0.72).contentTransition(.numericText(value: Double(c.n))) } else { Image(systemName: "xmark").font(.system(size: 11, weight: .bold)) }
                            }
                            .font(.subheadline.weight(.semibold)).padding(.horizontal, 15).frame(minHeight: 40).foregroundStyle(c.on ? Color.paper : .ink).background { Capsule().fill(c.on ? Color.ink : .shelf) }.frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).accessibilityLabel(c.say.isEmpty ? "\(c.name) \(c.n) 筆" : c.say).accessibilityAddTraits(c.on && c.say.isEmpty ? [.isButton, .isSelected] : .isButton).id("chip-\(c.id)")
                    }
                }
            }
            .scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side).animation(.slap, value: list).sensoryFeedback(.selection, trigger: stage)
            .task { if stage != "all" { try? await Task.sleep(for: .milliseconds(350)); withAnimation(.glide) { reader.scrollTo("chip-\(stage)", anchor: .center) } } }          // 從首頁帶著哪一步進來：那一顆先捲到看得見
        }
    }
}
/// 一張：名字、輪到誰、多少錢；下面一行小字、買的東西
struct OrderRow: View {
    let r: OrdersPage.Row
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Button { open() } label: {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) { Text(r.name).font(.ming(17.5, .headline)).lineLimit(1); StateTag(mark: r.tag); Spacer(minLength: 6); Price(n: r.total, size: 23).fixedSize() }
                    Text(r.sub).font(.note).foregroundStyle(Color.ink2).multilineTextAlignment(.leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            if !r.pics.isEmpty || r.quick != nil {
                HStack(spacing: 10) {
                    ThumbRow(pics: r.pics, more: r.more).contentShape(Rectangle()).onTapGesture { open() }
                    Spacer(minLength: 0)
                    if let q = r.quick { Button("收到了") { desk.press(q, shell) }.buttonStyle(.soft).fixedSize().accessibilityLabel("\(r.name)的 \(nt(r.total)) 收到了") }
                }
            }
        }
        .padding(.vertical, 17)
    }
    private func open() { shell.go("order", ["id": .str(r.id)]) }
}

// MARK: 一張訂單

struct OrderPage: Decodable, Equatable {
    struct Road: Decodable, Equatable { var steps: [String], at: Int }
    struct Btn: Decodable, Equatable { var label: String; var press: Press? }
    struct Diff: Decodable, Equatable { var text: String, btn: String; var press: Press? }
    struct Step: Decodable, Equatable { var name: String, text: String, done: Bool; var pct: Int?; var press: Press? }
    struct Steps: Decodable, Equatable { var title: String, first: String, rows: [Step] }
    struct Fee: Decodable, Equatable { var title: String, text: String }
    struct Ref: Decodable, Equatable { var title: String, id: String, text: String }
    struct Line: Decodable, Equatable { var name: String, size: String, price: String, sub: String; var shot: Shot?; var press: Press? }
    struct Lines: Decodable, Equatable { var title: String, n: String, icon: String, rows: [Line] }
    struct Place: Decodable, Equatable { var title: String, rows: [Pair], copy: String, said: String }
    struct Book: Decodable, Equatable { var title: String, rows: [Pair] }
    struct Memo: Decodable, Equatable { var title: String, text: String, own: Bool; var press: Press? }
    struct Other: Decodable, Equatable { var icon: String, name: String, text: String; var press: Press? }
    struct More: Decodable, Equatable { var title: String, rows: [Other] }
    struct One: Decodable, Equatable {
        var id: String, stage: String, stamp: String, tag: Mark, kind: String, name: String, total: Int, say: String, book: Book, memo: Memo, more: More, to: String
        var road: Road?
        var main: Btn?
        var diff: Diff?
        var steps: Steps?
        var fee: Fee?
        var ref: Ref?
        var lines: Lines?
        var place: Place?
    }
    var gone: Words?
    var one: One?
}
struct OrderBox: OfficePage { var on: OfficeOn; var d: OrderPage? }

/// 一張訂單：最上面是輪到誰、多少錢、走到第幾站；最下面只有一顆黑的，這一步該做的事
struct OrderView: View {
    let id: String
    @State private var was = ""                  // 打開的時候在哪一步：在這一頁按到寄出，才蓋一個章
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        OfficeLoad("order", ["id": .str(id), "was": .str(was)]) { (p: OrderBox, d: OrderPage) in
            if let o = d.one {
                Framed(title: o.name, page: "cover") { past in top(o, past) } rest: {
                    MissBox(text: p.on.miss)
                    if let x = o.diff { diff(x) }
                    if let s = o.steps { steps(s) }
                    if let f = o.fee { Part(title: f.title) { Text(f.text).font(.body).lineSpacing(4) } }
                    if let r = o.ref { ref(r, o.to) }
                    if let l = o.lines { lines(l) }
                    if let w = o.place { VStack(alignment: .leading, spacing: 6) { CopyHead(title: w.title, text: w.copy, said: w.said); table(w.rows) } }
                    Part(title: o.book.title) { table(o.book.rows) }
                    memo(o.memo)
                    if !o.more.rows.isEmpty { more(o.more) }
                }
                .dock { if let m = o.main { Button(m.label) { desk.press(m.press, shell) }.buttonStyle(.inkTall).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) } }
                .onAppear { if was.isEmpty { was = o.stage } }
            } else if let g = d.gone { Gone(words: g, icon: "magnifyingglass") }
        }
    }
    private func top(_ o: OrderPage.One, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 9) { StateTag(mark: o.tag, white: o.tag.k.isEmpty); Text(o.kind).font(.note).foregroundStyle(Color.ink3) }
            Text(o.name).font(.ming(27, .title)).lineLimit(2).headline(past).padding(.top, 12)
            Price(n: o.total, size: fit(o.total, 320, 50)).padding(.top, 8)
            Text(o.say).font(.subheadline.weight(.semibold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity).padding(.top, 12)
            if let r = o.road { RoadBars(r: r).padding(.top, 20) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .trailing) { if !o.stamp.isEmpty { Stamp(text: o.stamp, size: 21, turn: -5).padding(.top, 10) } }
    }
    private func diff(_ x: OrderPage.Diff) -> some View {
        Box(fill: shell.theme["lemon"].soft, pad: 18) { VStack(alignment: .leading, spacing: 14) { Text(x.text).font(.subheadline.weight(.bold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true); Button(x.btn) { desk.press(x.press, shell) }.buttonStyle(ZoButton(kind: .soft, back: .paper)) } }
    }

    /// 一組一列：湊到幾成、叫了沒、到了沒、寄了沒；可以先寄這一組的，點一下就開
    private func steps(_ s: OrderPage.Steps) -> some View {
        Part(title: s.title) { VStack(spacing: 0) { ForEach(Array(s.rows.enumerated()), id: \.offset) { _, g in step(g, s.first).overlay(alignment: .top) { Hair() } }; Hair() } }
    }
    @ViewBuilder private func step(_ g: OrderPage.Step, _ first: String) -> some View {
        let row = HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 3) { Text(g.name).font(.subheadline.weight(.bold)); Text(g.text).font(.note).foregroundStyle(Color.ink2); if let n = g.pct { Bar(pct: n, height: 6).padding(.top, 6) } }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            if g.press != nil { HStack(spacing: 4) { Text(first); Image(systemName: "arrow.right").font(.system(size: 11, weight: .bold)) }.font(.note.weight(.bold)) } else if g.done { Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink2) }
        }
        .padding(.vertical, 14).contentShape(Rectangle())
        if g.press != nil { Button { desk.press(g.press, shell) } label: { row }.buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton) } else { row.accessibilityElement(children: .combine) }
    }
    private func ref(_ r: OrderPage.Ref, _ to: String) -> some View {
        Part(title: r.title) {
            if r.id.isEmpty { Text(r.text).font(.subheadline).foregroundStyle(Color.ink2) }
            else { Button { shell.go("order", ["id": .str(to)]) } label: { HStack { Text(r.id).font(.subheadline.weight(.bold)).monospacedDigit(); Spacer(minLength: 8); Chev() }.frame(minHeight: 56).contentShape(Rectangle()) }.buttonStyle(.card).overlay(alignment: .top) { Hair() }.overlay(alignment: .bottom) { Hair() } }
        }
    }
    /// 買了什麼。還能改的，點一列改數量、拿掉
    private func lines(_ l: OrderPage.Lines) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline, spacing: 8) { Text(l.title).font(.ming(23)).accessibilityAddTraits(.isHeader); if !l.n.isEmpty { Text(l.n).font(.ming(17, .headline)).foregroundStyle(Color.ink2) } }
            VStack(spacing: 0) { ForEach(Array(l.rows.enumerated()), id: \.offset) { _, x in line(x, l.icon).overlay(alignment: .top) { Hair() } }; Hair() }
        }
    }
    @ViewBuilder private func line(_ x: OrderPage.Line, _ icon: String) -> some View {
        let row = HStack(spacing: 14) {
            Thumb(shot: x.shot, side: 56, icon: icon)
            VStack(alignment: .leading, spacing: 3) {
                Text(x.name).font(.subheadline.weight(.bold)).lineLimit(2)
                (Text(x.size.isEmpty ? "" : "尺寸 \(x.size)　").bold().foregroundStyle(Color.ink) + Text(x.price)).font(.note).foregroundStyle(Color.ink2)
            }
            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            Text(x.sub).font(.subheadline.weight(.bold)).fixedSize()
        }
        .padding(.vertical, 13).contentShape(Rectangle())
        if x.press != nil { Button { desk.press(x.press, shell) } label: { row }.buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityHint("改數量") } else { row.accessibilityElement(children: .combine) }
    }
    private func table(_ rows: [Pair]) -> some View { VStack(spacing: 0) { ForEach(rows, id: \.k) { r in SpecRow(k: r.k) { Text(r.v).fontWeight(.semibold).textSelection(.enabled) } }; Hair() } }
    private func memo(_ m: OrderPage.Memo) -> some View {
        TapBox { desk.press(m.press, shell) } content: {
            HStack(alignment: .top, spacing: 14) {
                VStack(alignment: .leading, spacing: 4) { Text(m.title).font(.ming(17.5, .headline)); Text(m.text).font(m.own ? .body : .note).foregroundStyle(m.own ? Color.ink : .ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: "pencil").font(.system(size: 16, weight: .semibold)).foregroundStyle(Color.ink2)
            }
        }
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    /// 不常用、或做了收不回來的
    private func more(_ m: OrderPage.More) -> some View {
        Part(title: m.title) {
            VStack(spacing: 0) {
                ForEach(Array(m.rows.enumerated()), id: \.offset) { _, x in
                    Button { desk.press(x.press, shell) } label: {
                        HStack(spacing: 14) { Image(systemName: Icon.name(x.icon)).font(.system(size: 16, weight: .semibold)).foregroundStyle(Color.ink2).frame(width: 26); VStack(alignment: .leading, spacing: 2) { Text(x.name).font(.subheadline.weight(.bold)); Text(x.text).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading); Spacer(minLength: 0) }
                            .padding(.vertical, 14).frame(minHeight: 66).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
                }
                Hair()
            }
        }
    }
}
/// 這張單的路：付款 → 湊單 → 到貨 → 寄出。現在這一站的那一條在動
struct RoadBars: View {
    let r: OrderPage.Road
    @State private var shown = false
    var body: some View {
        HStack(alignment: .top, spacing: 6) {
            ForEach(Array(r.steps.enumerated()), id: \.offset) { i, s in
                VStack(alignment: .leading, spacing: 8) {
                    Capsule().fill(Color.white.opacity(0.7)).overlay(alignment: .leading) {
                        GeometryReader { g in Capsule().fill(Color.ink).overlay { if i == r.at { Sweep() } }.clipShape(Capsule()).frame(width: shown ? g.size.width * (i < r.at ? 1 : i == r.at ? 0.46 : 0) : 0) }
                    }
                    .frame(height: 6)
                    Text(s).font(.caption.weight(i == r.at ? .bold : .medium)).foregroundStyle(i <= r.at ? Color.ink : .ink3).lineLimit(1).minimumScaleFactor(0.75)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .animation(.spring(response: 0.7, dampingFraction: 0.88), value: r.at).onAppear { withAnimation(.spring(response: 0.7, dampingFraction: 0.88).delay(0.2)) { shown = true } }
        .accessibilityElement(children: .ignore).accessibilityLabel(r.steps.indices.contains(r.at) ? "共 \(r.steps.count) 站，現在在「\(r.steps[r.at])」" : "共 \(r.steps.count) 站，都走完了")
    }
}
