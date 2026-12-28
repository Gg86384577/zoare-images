import SwiftUI

/// 整理喊單：留言貼上來 → 自動整理成一筆一筆 → 記下來 → 每款喊幾件、每位客人收多少 → 不夠的加進購物車
struct PlusView: View {
    @Environment(Shell.self) private var shell
    @State private var by: String
    @State private var text = ""
    @State private var read = ""                       // 上一次整理的是哪一段留言
    @State private var bad: String?
    @State private var shook = 0
    @State private var ways: [String: String] = [:]    // 每位客人選了哪種取貨方式
    @State private var open: Set<String>?
    @State private var fix: Plus.Said?
    @State private var ask: Sure?
    @State private var step = ""                       // 正在問的是哪一件事
    @State private var jump = Launch.value("-jump")
    @FocusState private var typing: String?
    init(by: String = "") { _by = State(initialValue: by == "buyer" ? "buyer" : "item") }

    var body: some View {
        Load("plusone", ["ways": .dict(ways.mapValues { .str($0) })]) { (m: Plus) in page(m) }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
            .task { await shell.act("plusOpen", [:]) }
    }

    private func page(_ m: Plus) -> some View {
        Framed(title: "整理喊單", page: "pink", jump: $jump) { past in
            Huge(text: "整理喊單").headline(past)
            Text("留言貼上來，自動整理好").leaded(14, 22.4).foregroundStyle(Color.ink3).padding(.top, 6)
            Rail(at: min(m.steps.count, m.step + 1), names: m.steps).padding(.top, 14)
        } rest: {
            Group { if m.can { paste(m) } else { nothing } }.padding(.top, -10).padding(.bottom, 16)
            if let l = m.lost { lost(l) }
            if let w = m.wait { NoteBox(text: w, icon: "arrow.clockwise", bold: false) }
            if let d = m.draft { draft(d).id("draft").transition(.opacity.combined(with: .offset(y: 18))) }
            roll(m).id("roll")
        }
        .dock(float: true) { if let f = m.fill { dock(f) } }
        .sheet(item: $fix) { r in FixSheet(r: r, picks: m.picks) }
        .asks($ask, role: .destructive) { let act = step; Task { await shell.act(act, [:]) } }
        .animation(.glide, value: m)
        .sensoryFeedback(.warning, trigger: shook)
    }

    // MARK: 貼留言

    private func paste(_ m: Plus) -> some View {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines), strong = clean.isEmpty ? m.draft == nil && m.fill == nil : m.draft == nil || text != read
        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 10) {
                Text("客人的留言").topic().accessibilityAddTraits(.isHeader)
                FieldBox(label: "客人的留言", place: "例：小安 +2 美樂蒂吊飾", text: $text, hint: m.hint, bad: bad, max: 6000, lines: 4, low: 137, quiet: true, roomy: true).lineSpacing(8).focused($typing, equals: "text").modifier(Shake(times: shook))
            }
            HStack(spacing: 8) {
                if m.demo { Button("貼上示範留言") { sample() }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                Button { run(m) } label: { HStack(spacing: 8) { Text("自動整單"); Image(systemName: "arrow.right").font(.system(size: 14, weight: .semibold)) } }.buttonStyle(ZoButton(kind: strong ? .ink : .ghost, wide: true))
            }
        }
        .doneKey($typing).onChange(of: text) { _, _ in bad = nil }
    }
    private var nothing: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("先上架商品，才能整單").topic().accessibilityAddTraits(.isHeader)
            Text("整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。").leaded(14, 19.6).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            Button { shell.go("library") } label: { Label("去上架商品", systemImage: "arrow.right").labelStyle(.tail) }.buttonStyle(.ink)
        }
    }
    private func sample() {
        struct Sample: Decodable { var text: String }
        Task { if let s = await shell.act("plusSample", [:], as: Sample.self) { text = s.text; shell.say("示範留言貼好了，按「自動整單」", icon: "check") } }
    }
    private func run(_ m: Plus) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { bad = m.empty; shook += 1; return }
        typing = nil
        read = text
        Task { await shell.act("plusRead", ["text": .str(text)]); try? await Task.sleep(for: .milliseconds(250)); jump = "draft" }
    }

    // MARK: 整理好的一筆一筆

    private func draft(_ d: Plus.Draft) -> some View {
        Part(title: d.title, sub: d.sub) {
            VStack(spacing: 0) { ForEach(Array(d.rows.enumerated()), id: \.element.id) { i, r in if i > 0, r.state != "unknown", d.rows[i - 1].state != "unknown" { Hair() }; row(r) } }
            if !d.bad.isEmpty { Text(d.bad).remark().fixedSize(horizontal: false, vertical: true) }
            if d.can > 0 {
                Button("記下這 \(d.can) 筆") { keep() }.buttonStyle(.inkTall)
                Text("同一批留言記一次就好，重複貼會重複算。").remark()
            }
        }
    }
    /// 一筆一列。看不懂的放在淡黃一格裡，他要取消的劃掉
    private func row(_ r: Plus.Said) -> some View {
        let odd = r.state == "unknown", off = r.state == "cancel"
        return HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) { Text(r.who).leaded(14, 19.6, .bold).strikethrough(off); if off { Badge(mark: Mark(k: "end", t: r.mark)) } else if odd { Text(r.mark).leaded(13, 18.85, .bold) } }
                Text(r.what).leaded(13, 18.85).strikethrough(off).lineLimit(2)
                if !r.more.isEmpty { Text(r.more).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }
                if r.fix { Button { fix = r } label: { Label("選商品", systemImage: "magnifyingglass") }.buttonStyle(.ghost).padding(.top, 3) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if r.state == "ok" { Text("+\(r.qty)").leaded(.fat, 24, 19.2) }
            Button { Task { await shell.act("plusSkip", ["row": .str(r.id)]) } } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).padding(.trailing, odd ? 0 : -11).accessibilityLabel("不算 \(r.who) 這一筆")
        }
        .padding(EdgeInsets(top: odd ? 14 : 9, leading: odd ? 16 : 0, bottom: odd ? 14 : 9, trailing: odd ? 12 : 0)).frame(minHeight: 62)
        .background { if odd { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) } }.padding(.vertical, odd ? 4 : 0)
        .accessibilityElement(children: .contain)
    }
    private func keep() {
        struct Kept: Decodable { var text: String }
        Task { if let k = await shell.act("plusKeep", [:], as: Kept.self) { text = ""; read = ""; shell.say(k.text, icon: "check"); try? await Task.sleep(for: .milliseconds(300)); jump = "roll" } }
    }

    // MARK: 這團的喊單

    private func roll(_ m: Plus) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Text("這團的喊單").topic().accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if let s = m.state {
                    HStack(spacing: 5) { if !m.short { Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)) }; Text(s).leaded(13, 20.15, .bold).monospacedDigit() }
                        .padding(.horizontal, 13).frame(minHeight: 32).background { Capsule().fill(m.short ? shell.theme["lemon"].soft : Color.shelf) }.fixedSize()
                }
            }
            if let c = m.closed {
                Box(pad: 18) { HStack(spacing: 12) { VStack(alignment: .leading, spacing: 4) { Word17(text: "上一團結束了"); Text(c).remark() }; Spacer(minLength: 0); Stamp(text: "完成", size: 15, turn: -5, side: 7, top: 1, low: 3, rim: 1.5) } }.accessibilityElement(children: .combine)
            }
            if m.none {
                Box(pad: 18) { VStack(alignment: .leading, spacing: 8) {
                    Word17(text: "還沒有記下的喊單")
                    Text("貼上留言、按「自動整單」，這裡就會算好每款喊了幾件、貨夠不夠、每個客人要收多少。").remark().fixedSize(horizontal: false, vertical: true)
                    if m.can { Button("去貼留言") { typing = "text" }.buttonStyle(ZoButton(kind: .soft, back: .paper)).padding(.top, 8) }
                } }
            }
            if let s = m.sum { Facts(s: s); if let n = s.note { Text(n).remark() } }
            if !m.items.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    if !m.buyers.isEmpty { Seg(list: [.init(id: "item", name: "照商品（\(m.items.count) 款）"), .init(id: "buyer", name: "照客人（\(m.buyers.count) 位）")], at: by) { by = $0 }.padding(.bottom, 12) }
                    if by == "item" || m.buyers.isEmpty { goods(m) } else { buyers(m) }
                }
            }
            if m.finish != nil || m.clear != nil {
                HStack(spacing: 8) {
                    if let f = m.finish { Button("這團結束") { step = "plusFinish"; ask = f }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                    if let c = m.clear { Button { step = "plusClear"; ask = c } label: { Text("清掉重來").leaded(15, 24, .semibold).underline(color: .hair2).foregroundStyle(Color.stamp).padding(.horizontal, 6).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
                }
                .padding(.top, -4)
            }
        }
    }
    private func goods(_ m: Plus) -> some View {
        VStack(spacing: 0) {
            ForEach(m.items, id: \.item) { r in
                if r != m.items.first { Hair() }
                HStack(alignment: .top, spacing: 16) {
                    Thumb(shot: r.shot)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(r.name).leaded(14, 19.6).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                        if let p = r.picks { Text(p).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }
                        HStack(spacing: 10) {
                            if r.qty > 0 { TallyMark(n: r.qty, most: 5, side: 20); Spacer(minLength: 0); HStack(alignment: .bottom, spacing: 4) { Text("\(r.qty)").leaded(.fat, 26, 20.3).contentTransition(.numericText()); Text("件").leaded(13, 14.3) } }
                            else { Text("上一團欠的").leaded(14, 19.6, .bold) }
                        }
                        .frame(minHeight: 30)
                        if let p = r.pct { Bar(pct: p, height: 6) }
                        HStack(spacing: 8) { Text(r.need).leaded(13, 18.85, .bold).foregroundStyle(r.hot ? Color.stamp : .ink); Spacer(minLength: 0); if let h = r.have { Text(h).remark().fixedSize() } }.monospacedDigit()
                        if let t = r.more { Text(t).remark().fixedSize(horizontal: false, vertical: true) }
                        if let g = r.go { Button { shell.go(g, ["id": .str(r.item)]) } label: { HStack(spacing: 6) { Text("顏色款式要自己選，去商品頁叫貨").multilineTextAlignment(.leading); Image(systemName: "chevron.right").font(.system(size: 12, weight: .semibold)) } }.buttonStyle(ZoButton(kind: .ghost, small: true)).padding(.top, 7) }
                    }
                }
                .padding(.vertical, 18)
            }
        }
    }
    private func buyers(_ m: Plus) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(m.buyers, id: \.who) { b in
                let on = (open ?? Set(m.buyers.prefix(1).map(\.who))).contains(b.who)
                BuyerCard(b: b, pickups: m.pickups, on: on) { var now = open ?? Set(m.buyers.prefix(1).map(\.who)); if on { now.remove(b.who) } else { now.insert(b.who) }; withAnimation(.glide) { open = now } } way: { ways[b.who] = $0 }
                Hair()
            }
            if m.pickups.isEmpty { Text("還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。").remark().fixedSize(horizontal: false, vertical: true).padding(.top, 12) }
        }
    }

    // MARK: 商品已經下架的單

    private func lost(_ l: Plus.Lost) -> some View {
        Part(title: l.title, sub: "客人從連結下的單，請直接聯絡他") {
            if let c = l.cut { NoteBox(text: c, icon: "exclamationmark.triangle", bold: false) }
            VStack(spacing: 0) {
                ForEach(l.rows) { o in
                    if o != l.rows.first { Hair() }
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 4) { Text(o.title).leaded(14, 19.6, .bold); Text(o.text).remark().textSelection(.enabled) }.fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 0)
                        Button { copy(o.contact, shell, say: "聯絡方式複製好了") } label: { Label("複製", systemImage: "doc.on.doc") }.buttonStyle(.soft).accessibilityLabel("複製 \(o.who) 的聯絡方式")
                        Button { Task { await shell.act("plusDone", ["id": .str(o.id)]) } } label: { Image(systemName: "checkmark").font(.system(size: 16, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("\(o.who) 這張處理好了，收起來")
                    }
                    .padding(.vertical, 11).frame(minHeight: 57)
                }
            }
        }
    }

    private func dock(_ f: Plus.Fill) -> some View {
        FloatBar {
            Text("只補不夠的").leaded(13, 18.85)
            Text(f.text).leaded(13, 18.85, .bold).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
        } right: {
            BarButton(text: f.inCart ? "去購物車結帳" : "加進購物車", icon: f.inCart ? nil : "bag", tail: f.inCart ? "chevron.right" : nil, least: 158) {
                if f.inCart { shell.toTab("cart") }
                else { struct Filled: Decodable { var text: String, warn: Bool }; Task { if let r = await shell.act("plusFill", [:], as: Filled.self) { shell.toTab("cart"); shell.say(r.text, icon: r.warn ? "alert" : "bag") } } }
            }
            .fixedSize()
        }
    }
}

/// 三個數字：件喊單、營業額、預估利潤
private struct Facts: View {
    let s: Plus.Sum
    var body: some View {
        HStack(spacing: 0) {
            one(s.pieces, "件喊單", nil)
            line
            one(s.total, "營業額", 11)
            line
            one(s.profit, "預估利潤", 11)
        }
        .padding(.horizontal, 4).padding(.top, 18).padding(.bottom, 15).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
    }
    private var line: some View { Rectangle().fill(Color.hair2).frame(width: 1, height: 45) }
    private func one(_ n: Int, _ k: String, _ sign: CGFloat?) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 2) { if n < 0 { Text("−").leaded(15, 19.8, .bold) }; if let sign { Yen(abs(n), 26, sign: sign) } else { Text("\(n)").leaded(.fat, 26, 19.8).contentTransition(.numericText()) } }.lineLimit(1).minimumScaleFactor(0.6)
            Text(k).leaded(12, 15.6).foregroundStyle(Color.ink2)
        }
        .frame(maxWidth: .infinity).padding(.horizontal, 3).accessibilityElement(children: .combine)
    }
}

/// 一位客人：點開看他要什麼、怎麼聯絡、取貨方式，複製給他的訊息
private struct BuyerCard: View {
    let b: Plus.Buyer, pickups: [Plus.Pickup], on: Bool
    let flip: () -> Void
    let way: (String) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: flip) {
                HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) { Word17(text: b.who).lineLimit(1); if b.link { Badge(mark: Mark(k: "end", t: "連結下單")) } }
                        Text(b.wants).remark().lineLimit(2).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 8) { Yen(b.sum, 24 * Yen.k(b.sum)); Text(b.fee).remark().monospacedDigit() }.fixedSize()
                    Image(systemName: on ? "minus" : "plus").font(.system(size: 15, weight: .light)).frame(width: 14).contentTransition(.symbolEffect(.replace)).padding(.trailing, 3)
                }
                .padding(.vertical, 16).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityValue(on ? "打開了" : "收起來")
            if on { more.padding(.bottom, 16).transition(.opacity) }
        }
        .clipped()
    }
    private var more: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(b.text).leaded(13, 18.85).monospacedDigit()
            if !b.ways.isEmpty || !b.notes.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(b.ways, id: \.contact) { WayRow(w: $0) }
                    ForEach(b.notes, id: \.self) { n in Text("\(Text("備註：").foregroundStyle(Color.ink2))\(n)").leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }
                }
                .padding(12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            }
            VStack(spacing: 0) {
                Hair()
                ForEach(b.lines) { l in
                    HStack(spacing: 6) {
                        Text(l.name).leaded(14, 19.6, .bold).lineLimit(1)
                        Spacer(minLength: 0)
                        Text("× \(l.qty)").leaded(14, 19.6, .bold).monospacedDigit()
                        Button { Task { await shell.act("plusDrop", ["id": .str(l.id)]) } } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).padding(.trailing, -11).accessibilityLabel("拿掉 \(b.who) 的 \(l.name)")
                    }
                    Hair()
                }
            }
            if pickups.count > 1 { Flow(gap: 6, line: 0) { ForEach(pickups) { p in Chip(text: p.name, on: p.id == b.how, tiny: p.fee) { way(p.id) } } }.padding(.vertical, -5) }
            Button { copy(b.said, shell, say: "給 \(b.who) 的訊息複製好了") } label: { Label("複製給他的訊息", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
        }
    }
}

/// 看不懂的那一筆：他要的是哪一款
private struct FixSheet: View {
    let r: Plus.Said, picks: [Plus.Pick]
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Sheet(title: "\(r.who)要的是哪一款") {
            if let k = r.key { Text("他寫的是「\(k)」。").leaded(13, 18.85).foregroundStyle(Color.ink3) }
            VStack(spacing: 0) {
                ForEach(picks) { p in
                    Button { Task { await shell.act("plusFix", ["row": .str(r.id), "listing": .str(p.id)]) }; dismiss() } label: {
                        HStack(spacing: 12) { Thumb(shot: p.shot, side: 44); VStack(alignment: .leading, spacing: 0) { Text(p.name).leaded(14, 19.6, .bold).lineLimit(1); Text(p.price).leaded(13, 18.85).foregroundStyle(Color.ink3).monospacedDigit() }; Spacer(minLength: 0); Onward() }.padding(.vertical, 11).contentShape(Rectangle())
                    }
                    .buttonStyle(.card)
                    if p.id != picks.last?.id { Hair() }
                }
            }
        }
    }
}
