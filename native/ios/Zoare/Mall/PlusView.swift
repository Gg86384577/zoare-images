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
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
            .task { await shell.act("plusOpen", [:]) }
    }

    private func page(_ m: Plus) -> some View {
        Framed(title: "整理喊單", page: "pink", jump: $jump) { past in
            Text("整理喊單").font(.ming(34, .largeTitle)).headline(past)
            Text("留言貼上來，自動整理好").font(.subheadline).foregroundStyle(Color.ink2).padding(.top, 4)
            StepBars(at: min(m.steps.count, m.step + 1), names: m.steps).padding(.top, 22)
        } rest: {
            if m.can { paste(m) } else { nothing }
            if let l = m.lost { lost(l) }
            if let w = m.wait { Label(w, systemImage: "arrow.clockwise").font(.note).foregroundStyle(Color.ink2) }
            if let d = m.draft { draft(d).id("draft").transition(.opacity.combined(with: .offset(y: 18))) }
            roll(m).id("roll")
        }
        .dock { if let f = m.fill { dock(f) } }
        .sheet(item: $fix) { r in FixSheet(r: r, picks: m.picks) }
        .asks($ask, role: .destructive) { let act = step; Task { await shell.act(act, [:]) } }
        .animation(.glide, value: m)
        .sensoryFeedback(.warning, trigger: shook)
    }

    // MARK: 貼留言

    private func paste(_ m: Plus) -> some View {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines), strong = clean.isEmpty ? m.draft == nil && m.fill == nil : m.draft == nil || text != read
        return VStack(alignment: .leading, spacing: 14) {
            FieldBox(label: "客人的留言", place: "例：小安 +2 美樂蒂吊飾", text: $text, hint: m.hint, bad: bad, max: 6000, lines: 4).focused($typing, equals: "text").modifier(Shake(times: shook))
            HStack(spacing: 10) {
                if m.demo { Button("貼上示範留言") { sample() }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                Button { run(m) } label: { Label("自動整單", systemImage: "wand.and.stars") }.buttonStyle(ZoButton(kind: strong ? .ink : .soft, wide: true))
            }
        }
        .doneKey($typing).onChange(of: text) { _, _ in bad = nil }
    }
    private var nothing: some View {
        Part(title: "先上架商品，才能整單") {
            Text("整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。").font(.subheadline).foregroundStyle(Color.ink2)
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
            VStack(spacing: 8) { ForEach(d.rows) { r in row(r) } }
            if !d.bad.isEmpty { Text(d.bad).font(.note).foregroundStyle(Color.ink2) }
            if d.can > 0 {
                Button("記下這 \(d.can) 筆") { keep() }.buttonStyle(.inkTall)
                Text("同一批留言記一次就好，重複貼會重複算。").font(.note).foregroundStyle(Color.ink2)
            }
        }
    }
    private func row(_ r: Plus.Said) -> some View {
        let odd = r.state == "unknown", off = r.state == "cancel"
        return HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) { Text(r.who).font(.subheadline.weight(.bold)); if off { Badge(mark: Mark(k: "end", t: r.mark)) } else if odd { Text(r.mark).font(.note.weight(.bold)) } }
                Text(r.what).font(.note).foregroundStyle(odd ? Color.ink : .ink2).strikethrough(off).lineLimit(2)
                if !r.more.isEmpty { Text(r.more).font(.note) }
                if r.fix { Button { fix = r } label: { Label("選商品", systemImage: "magnifyingglass") }.buttonStyle(ZoButton(kind: .soft, back: .paper)).padding(.top, 6) }
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 13)
            if r.state == "ok" { Text("+\(r.qty)").font(.fat(24)).padding(.top, 11) }
            Button { Task { await shell.act("plusSkip", ["row": .str(r.id)]) } } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).foregroundStyle(odd ? Color.ink : .ink2).frame(width: 44, height: 46).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("不算 \(r.who) 這一筆")
        }
        .padding(.leading, 16).padding(.trailing, 4).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(odd ? shell.theme["lemon"].soft : Color.shelf) }
        .accessibilityElement(children: .contain)
    }
    private func keep() {
        struct Kept: Decodable { var text: String }
        Task { if let k = await shell.act("plusKeep", [:], as: Kept.self) { text = ""; read = ""; shell.say(k.text, icon: "check"); try? await Task.sleep(for: .milliseconds(300)); jump = "roll" } }
    }

    // MARK: 這團的喊單

    private func roll(_ m: Plus) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack(alignment: .firstTextBaseline) {
                Text("這團的喊單").font(.ming(23)).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 10)
                if let s = m.state { HStack(spacing: 5) { if !m.short { Image(systemName: "checkmark").font(.system(size: 11, weight: .black)) }; Text(s) }.font(.note.weight(.bold)).foregroundStyle(m.short ? Color.stamp : .ink) }
            }
            if let c = m.closed {
                Box { HStack(spacing: 14) { VStack(alignment: .leading, spacing: 4) { Text("上一團結束了").font(.ming(18, .headline)); Text(c).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); Stamp(text: "完成", size: 20) } }.accessibilityElement(children: .combine)
            }
            if m.none {
                Box { VStack(alignment: .leading, spacing: 8) {
                    Text("還沒有記下的喊單").font(.ming(18, .headline))
                    Text("貼上留言、按「自動整單」，這裡就會算好每款喊了幾件、貨夠不夠、每個客人要收多少。").font(.note).foregroundStyle(Color.ink2)
                    if m.can { Button("去貼留言") { typing = "text" }.buttonStyle(ZoButton(kind: .soft, back: .paper)).padding(.top, 6) }
                } }
            }
            if let s = m.sum { Facts(s: s); if let n = s.note { Text(n).font(.note).foregroundStyle(Color.ink2) } }
            if !m.items.isEmpty {
                if !m.buyers.isEmpty { Seg(list: [.init(id: "item", name: "照商品（\(m.items.count) 款）"), .init(id: "buyer", name: "照客人（\(m.buyers.count) 位）")], at: by) { by = $0 } }
                if by == "item" || m.buyers.isEmpty { goods(m) } else { buyers(m) }
            }
            if m.finish != nil || m.clear != nil {
                HStack(spacing: 10) {
                    if let f = m.finish { Button("這團結束") { step = "plusFinish"; ask = f }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                    if let c = m.clear { Button("清掉重來") { step = "plusClear"; ask = c }.buttonStyle(.plain).font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).frame(minWidth: 110, minHeight: 48) }
                }
                .padding(.top, 8)
            }
        }
    }
    private func goods(_ m: Plus) -> some View {
        VStack(spacing: 0) {
            ForEach(m.items, id: \.item) { r in
                if r != m.items.first { Hair() }
                HStack(alignment: .top, spacing: 14) {
                    Thumb(shot: r.shot, side: 76)
                    VStack(alignment: .leading, spacing: 6) {
                        Text(r.name).font(.subheadline.weight(.bold)).lineLimit(2)
                        if let p = r.picks { Text(p).font(.note).foregroundStyle(Color.ink2) }
                        if r.qty > 0 { HStack(alignment: .firstTextBaseline, spacing: 8) { TallyMark(n: r.qty, most: 5, side: 24).alignmentGuide(.firstTextBaseline) { $0[.bottom] - 3 }; Text("\(r.qty)").font(.fat(26)).contentTransition(.numericText()); Text("件").font(.note) } } else { Text("上一團欠的").font(.subheadline.weight(.bold)) }
                        if let p = r.pct { Bar(pct: p, height: 6) }
                        HStack(alignment: .firstTextBaseline, spacing: 10) { Text(r.need).fontWeight(.bold).foregroundStyle(r.hot ? Color.stamp : .ink); Spacer(minLength: 0); if let h = r.have { Text(h).foregroundStyle(Color.ink2) } }.font(.note).monospacedDigit()
                        if let t = r.more { Text(t).font(.note).foregroundStyle(Color.ink2) }
                        if let g = r.go { Button { shell.go(g, ["id": .str(r.item)]) } label: { GoText("顏色款式要自己選，去商品頁叫貨").frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
                    }
                }
                .padding(.vertical, 16)
            }
        }
    }
    private func buyers(_ m: Plus) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(m.buyers, id: \.who) { b in
                let on = (open ?? Set(m.buyers.prefix(1).map(\.who))).contains(b.who)
                BuyerCard(b: b, pickups: m.pickups, on: on) { var now = open ?? Set(m.buyers.prefix(1).map(\.who)); if on { now.remove(b.who) } else { now.insert(b.who) }; withAnimation(.glide) { open = now } } way: { ways[b.who] = $0 }
            }
            if m.pickups.isEmpty { Text("還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。").font(.note).foregroundStyle(Color.ink2) }
        }
    }

    // MARK: 商品已經下架的單

    private func lost(_ l: Plus.Lost) -> some View {
        Part(title: l.title, sub: "客人從連結下的單，請直接聯絡他") {
            if let c = l.cut { Label(c, systemImage: "exclamationmark.triangle").font(.note) }
            VStack(spacing: 0) {
                ForEach(l.rows) { o in
                    Hair()
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) { Text(o.title).font(.subheadline.weight(.bold)); Text(o.text).font(.note).foregroundStyle(Color.ink2).textSelection(.enabled) }
                        Spacer(minLength: 0)
                        Button("複製") { copy(o.contact, shell, say: "聯絡方式複製好了") }.buttonStyle(.soft).accessibilityLabel("複製 \(o.who) 的聯絡方式")
                        Button { Task { await shell.act("plusDone", ["id": .str(o.id)]) } } label: { Image(systemName: "checkmark").font(.system(size: 15, weight: .bold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("\(o.who) 這張處理好了，收起來")
                    }
                    .padding(.vertical, 12)
                }
            }
        }
    }

    private func dock(_ f: Plus.Fill) -> some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 2) { Text("只補不夠的").font(.tiny).foregroundStyle(Color.ink2); Text(f.text).font(.note.weight(.bold)) }.fixedSize().accessibilityElement(children: .combine)
            Button {
                if f.inCart { shell.toTab("cart") }
                else { struct Filled: Decodable { var text: String, warn: Bool }; Task { if let r = await shell.act("plusFill", [:], as: Filled.self) { shell.toTab("cart"); shell.say(r.text, icon: r.warn ? "alert" : "bag") } } }
            } label: { Label(f.inCart ? "去購物車結帳" : "加進購物車", systemImage: f.inCart ? "arrow.right" : "bag") }.buttonStyle(.inkTall)
        }
        .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
    }
}

/// 三個數字：件喊單、營業額、預估利潤
private struct Facts: View {
    let s: Plus.Sum
    var body: some View {
        HStack(spacing: 0) {
            one("\(s.pieces)", "件喊單", nil)
            Rectangle().fill(Color.hair2).frame(width: 1, height: 38)
            one(comma(s.total), "營業額", "NT$")
            Rectangle().fill(Color.hair2).frame(width: 1, height: 38)
            one((s.profit < 0 ? "−" : "") + comma(abs(s.profit)), "預估利潤", "NT$")
        }
        .padding(.vertical, 16).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }
    }
    private func one(_ n: String, _ k: String, _ unit: String?) -> some View {
        VStack(spacing: 3) {
            HStack(alignment: .firstTextBaseline, spacing: 2) { if let unit { Text(unit).font(.system(size: 10, weight: .bold)) }; Text(n).font(.fat(27)).contentTransition(.numericText()) }.lineLimit(1).minimumScaleFactor(0.6)
            Text(k).font(.tiny).foregroundStyle(Color.ink2)
        }
        .frame(maxWidth: .infinity).padding(.horizontal, 6).accessibilityElement(children: .combine)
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
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 8) { Text(b.who).font(.ming(18, .headline)).lineLimit(1); if b.link { Badge(mark: Mark(k: "end", t: "連結下單")) } }
                        Text(b.wants).font(.note).foregroundStyle(Color.ink2).lineLimit(on ? 1 : 2).multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    VStack(alignment: .trailing, spacing: 3) { Price(n: b.sum, size: 24); Text(b.fee).font(.tiny).foregroundStyle(Color.ink2) }
                    Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2).rotationEffect(.degrees(on ? 180 : 0)).padding(.top, 8)
                }
                .padding(16).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityValue(on ? "打開了" : "收起來")
            if on { more.padding(.horizontal, 16).padding(.bottom, 16).transition(.opacity) }
        }
        .background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }.clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
    private var more: some View {
        VStack(alignment: .leading, spacing: 14) {
            Hair(color: .hair2)
            Text(b.text).font(.note.weight(.bold)).monospacedDigit()
            ForEach(b.ways, id: \.contact) { WayRow(w: $0) }
            ForEach(b.notes, id: \.self) { Text("備註：\($0)").font(.note).foregroundStyle(Color.ink2) }
            VStack(spacing: 0) {
                ForEach(b.lines) { l in
                    HStack(spacing: 8) {
                        Text(l.name).font(.subheadline).lineLimit(1)
                        Spacer(minLength: 0)
                        Text("× \(l.qty)").font(.subheadline.weight(.bold)).monospacedDigit()
                        Button { Task { await shell.act("plusDrop", ["id": .str(l.id)]) } } label: { Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.plain).accessibilityLabel("拿掉 \(b.who) 的 \(l.name)")
                    }
                }
            }
            if pickups.count > 1 { Flow(gap: 8) { ForEach(pickups) { p in Chip(text: p.fee.isEmpty ? p.name : "\(p.name) \(p.fee)", icon: nil, on: p.id == b.how) { way(p.id) } } } }
            Button { copy(b.said, shell, say: "給 \(b.who) 的訊息複製好了") } label: { Label("複製給他的訊息", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper))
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
            if let k = r.key { Text("他寫的是「\(k)」。").font(.note).foregroundStyle(Color.ink2) }
            VStack(spacing: 0) {
                ForEach(picks) { p in
                    Button { Task { await shell.act("plusFix", ["row": .str(r.id), "listing": .str(p.id)]) }; dismiss() } label: {
                        HStack(spacing: 14) { Thumb(shot: p.shot, side: 56); VStack(alignment: .leading, spacing: 2) { Text(p.name).font(.subheadline.weight(.bold)).lineLimit(1); Text(p.price).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) }.padding(.vertical, 9).contentShape(Rectangle())
                    }
                    .buttonStyle(.card)
                    if p.id != picks.last?.id { Hair() }
                }
            }
        }
    }
}
