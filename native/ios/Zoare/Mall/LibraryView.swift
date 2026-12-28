import SwiftUI

/// 商品庫：叫過的貨點一下上架；等付款確認的；還沒叫貨的先看賣了能賺多少。另一區放自己的商品
struct LibraryView: View {
    @State var zone: String
    @Environment(Shell.self) private var shell
    @State private var plat = ""
    @State private var jump: String?
    @State private var panel = Which.start
    private enum Which: Identifiable {
        case how(String), pick(String), sources
        var id: String { switch self { case .how(let x): "how\(x)"; case .pick(let x): "pick\(x)"; case .sources: "sources" } }
        static var start: Which? { Launch.value("-open") == "sources" ? .sources : Launch.value("-open").flatMap { $0.hasPrefix("how:") ? .how(String($0.dropFirst(4))) : nil } }
    }

    var body: some View {
        Load("library", ["zone": .str(zone), "platform": .str(plat)]) { (m: Library) in page(m) }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $panel) { w in
                switch w {
                case .how(let id): HowSheet(id: id, platform: plat) { s in panel = .pick(s) }
                case .pick(let s): PickSheet(source: s)
                case .sources: SourcesSheet { s in panel = .pick(s) }
                }
            }
    }
    private func page(_ m: Library) -> some View {
        Framed(title: "商品庫", page: "pink", jump: $jump, under: 8) { past in
            Huge(text: "商品庫").headline(past)
            Text(m.rule).leaded(13, 18.85).foregroundStyle(Color.ink3).padding(.top, 6).contentTransition(.opacity)
        } bar: {
            Seg(list: m.zones.map { .init(id: $0.id, name: $0.name) }, at: m.zone) { z in withAnimation(.glide) { zone = z } }
        } rest: {
            VStack(alignment: .leading, spacing: 26) {
                if let o = m.own { own(o, m) }
                if let g = m.goods { bulk(g) }
                if !m.rows.isEmpty {
                    if m.zone != "own" { prices(m) }
                    LazyVStack(spacing: 0) { ForEach(Array(m.rows.enumerated()), id: \.element.id) { i, r in if i > 0 { Hair() }; row(r, m.platform) } }.padding(.top, -14)
                }
            }
            if let g = m.guide { SellGuide(steps: g) }
            if let w = m.wait { waiting(w) }
            if m.zone != "own" { LockedPart(plat: m.platform) }
        }
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { shell.toTab("mall") } label: { Text("在賣 \(Text("\(m.count)").font(.system(size: 16, weight: .bold))) 款").font(.system(size: 13, weight: .semibold)).monospacedDigit().contentTransition(.numericText(value: Double(m.count))) }.tint(.ink).accessibilityLabel("在賣 \(m.count) 款，回我的商城") } }
        .animation(.glide, value: m.rows.map(\.on)).sensoryFeedback(.success, trigger: m.count) { a, b in b > a }
    }

    // MARK: 能上架的

    private func bulk(_ g: Library.Goods) -> some View {
        Box(fill: shell.theme["lemon"].soft, pad: 18) { VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) { Word17(text: g.title, size: 20, tall: 27).contentTransition(.numericText()); Text(g.text).leaded(13, 18.85).foregroundStyle(Color.ink3) }
            if g.todo > 1 { Button("全部上架（\(g.todo) 款）") { Task { await shell.act("libAll") } }.buttonStyle(.inkTall) }
        } }
    }
    private func own(_ w: Words, _ m: Library) -> some View {
        let none = m.rows.isEmpty
        return Box(pad: 18) { VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: none ? 6 : 4) { Word17(text: w.title, size: 20, tall: 27); Text(w.text).leaded(none ? 15 : 13, none ? 24 : 18.85).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true)
            Button { shell.go("ownitem") } label: { Label("加一個商品", systemImage: "plus") }.buttonStyle(.inkTall)
        } }
    }
    private func prices(_ m: Library) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack { Text(m.plats.isEmpty ? "售價照公式算" : "看哪裡的售價").leaded(14, 19.6, .bold); Spacer(); Button { panel = .sources } label: { More(text: "換公式").frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }.padding(.vertical, -12)
            if !m.plats.isEmpty { ScrollView(.horizontal) { HStack(spacing: 6) { ForEach(m.plats) { p in Chip(text: p.fee.isEmpty ? p.name : "\(p.name) \(p.fee)", icon: nil, on: p.id == m.platform) { plat = p.id } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side).padding(.top, 5).padding(.bottom, -5) }
        }
    }
    private func row(_ r: Library.Row, _ platform: String) -> some View {
        let side: CGFloat = Room.slim ? 84 : 96
        return HStack(alignment: .top, spacing: Room.slim ? 12 : 16) {
            Tile(shot: r.shot, side: side, pad: side * 0.11).frame(width: side, height: side).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    Badge(mark: r.tag)
                    Text("\(r.had.map { "\($0)・" } ?? "")\(Text(r.left).fontWeight(.bold).foregroundStyle(r.warn ? Color.stamp : .ink2))").leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.85)
                    if r.own { Spacer(minLength: 0); Button { shell.go("ownitem", ["id": .str(r.id)]) } label: { Text("改").leaded(14, 22.4, .semibold).underline(color: .hair2).frame(minWidth: 44, minHeight: 44, alignment: .trailing).contentShape(Rectangle()) }.buttonStyle(.card).padding(.vertical, -11).accessibilityLabel("改「\(r.name)」") }
                }
                Text(r.name).leaded(14, 19.6).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                Button { panel = .how(r.id) } label: {
                    HStack(spacing: Room.slim ? 5 : 8) { Text("進貨價 \(Text(r.cost).fontWeight(.bold))").remark(); Image(systemName: "arrow.right").font(.system(size: 10, weight: .semibold)).foregroundStyle(Color.ink2); Yen(r.price, 28 * Yen.k(r.price), sign: 11) }.lineLimit(1).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel("進貨價 \(r.cost)，售價 \(nt(r.price))，看售價怎麼算的")
                HStack(spacing: 8) { GainChip(g: r.gain); Spacer(minLength: 0); ListButton(r: r, platform: platform) }
            }
        }
        .padding(.top, 20).padding(.bottom, 16)
    }

    // MARK: 等付款確認的

    private func waiting(_ w: Library.Wait) -> some View {
        Part(title: "等付款確認", sub: w.text) {
            VStack(spacing: 0) {
                ForEach(Array(w.rows.enumerated()), id: \.element.item) { i, r in
                    if i > 0 { Hair() }
                    Button { shell.go("order", ["id": .str(r.order)]) } label: {
                        HStack(spacing: 14) { Thumb(shot: r.shot, side: 60); VStack(alignment: .leading, spacing: 4) { Text(r.name).leaded(14, 19.6, .bold).lineLimit(1); Text(r.text).remark() }; Spacer(minLength: 0); HStack(spacing: 0) { Text("看訂單").leaded(13, 18.85, .bold); Onward(box: 14) }.fixedSize() }.padding(.vertical, 11).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).accessibilityElement(children: .combine)
                }
            }
        }
    }
}
/// 上架｜已上架：點一下上架，再點一次先不賣
private struct ListButton: View {
    let r: Library.Row, platform: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { Task { await shell.act("libToggle", ["id": .str(r.id), "platform": .str(platform)]) } } label: { Label(r.on ? "已上架" : "上架", systemImage: r.on ? "checkmark" : "plus").contentTransition(.symbolEffect(.replace)) }
            .buttonStyle(ZoButton(kind: r.on ? .ghost : .soft, least: 92, small: true)).foregroundStyle(r.on ? Color.ink2 : .ink).accessibilityLabel("\(r.on ? "已上架" : "上架")：\(r.name)").accessibilityAddTraits(r.on ? .isSelected : [])
    }
}

/// 還沒叫貨的：可以找、照貨源和分類看，點了去叫貨
private struct LockedPart: View {
    let plat: String
    @Environment(Shell.self) private var shell
    @State private var source = "all"
    @State private var cat = ""
    @State private var typed = ""
    @State private var q = ""
    @State private var more = 8
    var body: some View {
        Load("locked", ["platform": .str(plat), "source": .str(source), "cat": .str(cat), "q": .str(q), "more": .int(more)]) { (m: Locked) in
            Part(title: "還沒叫貨", side: "\(m.n) 款", sub: "先叫貨才能上架。下面照你的公式，算好可以賣多少。", gap: 14) {
                HStack(spacing: 9) {
                    Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .medium))
                    TextField("", text: $typed, prompt: Text("找商品、IP").foregroundStyle(Color.ink2)).plain(16, .medium).submitLabel(.search).autocorrectionDisabled().accessibilityLabel("找還沒叫貨的商品")
                    if !typed.isEmpty { Button { typed = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.ink2).frame(width: 36, height: 44) }.buttonStyle(.card).accessibilityLabel("清掉") }
                }
                .padding(.leading, 15).padding(.trailing, 6).frame(minHeight: 46).background { Capsule().fill(Color.shelf) }
                chips(m.sources, at: m.source) { source = $0; cat = ""; more = 8 }
                if !m.cats.isEmpty { chips([Pick(id: "", name: "全部分類", n: m.total)] + m.cats, at: m.cat) { cat = $0; more = 8 } }
                if m.rows.isEmpty {
                    VStack(alignment: .leading, spacing: 8) { Word17(text: "找不到商品", size: 20, tall: 26); Text("換個字，或換一個貨源、分類看看。").remark(); Button("看全部") { source = "all"; cat = ""; typed = ""; more = 8 }.buttonStyle(.ghost).padding(.top, 4) }.padding(.top, 30).padding(.bottom, 24)
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 14, alignment: .top), GridItem(.flexible(), alignment: .top)], spacing: 28) { ForEach(m.rows) { card($0) } }.padding(.top, 6)
                if m.more > 0 { Button("再看 \(m.more) 款") { more += 16 }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
            }
        }
        .task(id: typed) {
            let now = typed.trimmingCharacters(in: .whitespaces)
            guard now != q else { return }
            try? await Task.sleep(for: .milliseconds(180))
            if !Task.isCancelled { q = now; more = 8 }
        }
    }
    private func chips(_ list: [Pick], at: String, pick: @escaping (String) -> Void) -> some View {
        ScrollView(.horizontal) { HStack(spacing: 6) { ForEach(list) { x in Chip(text: "\(x.name) \(x.n)", icon: nil, on: x.id == at) { pick(x.id) } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side).padding(.vertical, -5)
    }
    private func card(_ r: Locked.Row) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Button { shell.go(r.route, ["id": .str(r.item)], zoom: "k-\(r.item)") } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Tile(shot: r.shot, side: 170, pad: 18).aspectRatio(1, contentMode: .fit).zoomFrom("k-\(r.item)").padding(.bottom, 8)
                    Text(r.name).leaded(14, 19.6).lineLimit(2, reservesSpace: true).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    if r.cost != nil || r.price != nil {
                        VStack(alignment: .leading, spacing: 0) {
                            if let c = r.cost { Text(c).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }
                            if let p = r.price { Text(p).leaded(15, 22.5, .bold) }
                        }
                        .monospacedDigit()
                    }
                    if let n = r.note { Text(n).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                }
                .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            Button(r.go) { shell.go(r.route, ["id": .str(r.item)]) }.buttonStyle(.softWide).accessibilityLabel("\(r.go)：\(r.name)")
        }
    }
}
/// 標題右邊的小字入口：換公式 ›
struct More: View {
    let text: String
    var body: some View { HStack(spacing: 2) { Text(text).leaded(13, 18.2, .semibold); Onward(box: 14) }.foregroundStyle(Color.ink2).fixedSize() }
}

/// 售價照哪個公式算：每種貨源套哪一個
private struct SourcesSheet: View {
    let pick: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("sources") { (m: Sources) in
            Sheet(title: "售價照哪個公式算") {
                Text("每種貨源可以套不同的公式。平台的手續費會另外補上。點一種就能換。").leaded(13, 18.85).fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 0) { Hair(); ForEach(m.rows) { r in Button { pick(r.id) } label: {
                    HStack(spacing: 12) { VStack(alignment: .leading, spacing: 0) { Word17(text: r.name); Text(r.text).leaded(13, 18.85) }.multilineTextAlignment(.leading); Spacer(minLength: 0); Onward().foregroundStyle(Color.ink2) }.padding(.vertical, 11).frame(minHeight: 57).contentShape(Rectangle())
                }.buttonStyle(.card).accessibilityElement(children: .combine); Hair() } }
                Button { dismiss(); later { shell.go("formulas") } } label: { HStack(spacing: 8) { Image(systemName: "plus.forwardslash.minus").font(.system(size: 15, weight: .medium)); Text("管理我的公式").leaded(15, 24, .semibold).underline(color: .hair2) }.frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
            }
        }
    }
}
