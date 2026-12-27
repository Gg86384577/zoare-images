import SwiftUI

/// 代購商品頁：大圖 → 品名、價格、規格 → 怎麼買 → 選款式 → 要付多少 → 接下來會怎樣 → 其他代購
struct ProxyView: View {
    let id: String
    @State private var mode = ""
    @State private var picks: [String: Int] = [:]
    @State private var fresh = true
    var body: some View {
        Load("dproduct", args) { (m: Maybe<Proxy>) in
            if let p = m.it { ProxyBody(m: p, mode: $mode, picks: $picks, fresh: $fresh) } else { Gone(text: m.gone ?? "") }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
    private var args: Args { ["id": .str(id), "mode": .str(mode), "picks": .dict(picks.mapValues { .int($0) }), "fresh": .bool(fresh)] }
}
extension Proxy { var counts: [String: Int] { picks.compactMapValues { $0.int } } }

private struct ProxyBody: View {
    let m: Proxy
    @Binding var mode: String
    @Binding var picks: [String: Int]
    @Binding var fresh: Bool
    @Environment(Shell.self) private var shell
    @Environment(\.asked) private var asked
    @State private var ask: Ask?
    @State private var look: Int?
    @State private var busy = false              // 正在放進購物車：很快連按兩下，只放一次
    /// 每一款現在選了幾個。按得比大腦回得快的時候，先照手指按到的，不然先按的那一款會不見
    private var now: [String: Int] { asked["fresh"] == .bool(fresh) && asked["picks"] == .dict(picks.mapValues { .int($0) }) ? m.counts : picks }
    private func pick(_ id: String, _ n: Int) { var next = now; next[id] = max(0, n); picks = next; fresh = false }

    var body: some View {
        ProductPage(id: m.id, title: m.title, series: m.series, by: m.by + [m.stateName], line: "daigou", shots: m.shots, page: m.pg, fav: m.fav, share: m.share, look: $look) {
            if let u = m.until { FlipClock(end: u.at, size: 19, word: u.word, box: .shelf) }
        } rest: {
            VStack(alignment: .leading, spacing: 14) {
                if let n = m.price { HStack(alignment: .center) { Price(n: n, size: 56, tag: "個", fee: m.fee).minimumScaleFactor(0.6); Spacer(minLength: 8); if let s = m.priceSay { SideNote(title: s.b, text: s.t) } } } else { Text("價格還沒公布").font(.ming(27)) }
                SpecTable(rows: m.rows) { ask = m.ask }.padding(.top, 4)
            }
            .padding(.horizontal, Gap.side).padding(.top, 14)
            VStack(alignment: .leading, spacing: 46) {
                if let s = m.size { VStack(alignment: .leading, spacing: 14) { Head(title: "尺寸規格", sub: "放在方格紙上比給你看"); SizePart(s: s) } }
                way.id("s1")
                if let vs = m.variants { kinds(vs).id("s2") }
                if let c = m.cost { fees(c).id("s3") }
                Part(title: "接下來會怎樣") { IconSteps(steps: m.steps) }.id("s4")
                if !m.rules.isEmpty { Part(title: "注意事項") { VStack(alignment: .leading, spacing: 10) { ForEach(m.rules, id: \.self) { t in HStack(alignment: .firstTextBaseline, spacing: 10) { Circle().fill(Color.ink).frame(width: 5, height: 5).offset(y: -3); Text(t).font(.subheadline) } } } } }
                if !m.more.isEmpty { VStack(alignment: .leading, spacing: 14) { Head(title: "其他代購"); CardShelf(cards: m.more, spot: "more") } }
            }
            .padding(.horizontal, Gap.side).padding(.top, 46).padding(.bottom, 40)
        } foot: {
            BuyBar(note: m.cta.note, sum: m.cta.sum, label: m.cta.label, ok: m.cta.ok, lead: m.cta.lead, add: add) { if let o = m.one { let n = now[o.id] ?? o.n; Counter(n: n, unit: "個", minus: n > 1, plus: o.plus) { d in pick(o.id, max(1, n + d)) } } }
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }

    /// 幫我買／我自己買：兩種都可以的才有得選
    private var way: some View {
        Part(title: m.modeTitle) {
            if m.modes.count > 1 { HStack(spacing: 10) { ForEach(m.modes) { x in Choice(title: x.name, text: x.text, on: x.id == m.mode) { mode = x.id } } }.fixedSize(horizontal: false, vertical: true) } else { Text(m.modes.first?.text ?? "").font(.subheadline).lineSpacing(3) }
            if let n = m.note { Text(n).font(.subheadline.weight(.semibold)).lineSpacing(3) }
        }
    }
    private func kinds(_ vs: [Proxy.Variant]) -> some View {
        Part(title: "選款式和數量", sub: m.varSub) {
            VStack(spacing: 0) {
                ForEach(vs) { v in
                    HStack(spacing: 13) {
                        if let i = v.img { Button { look = max(0, v.at) } label: { Tile(shot: Shot(src: i, cut: i.contains("/cut/"), r: 1, pg: "cover"), side: 60, pad: 6, round: 13).frame(width: 60) }.buttonStyle(.card).disabled(v.at < 0).accessibilityLabel("看「\(v.name)」的照片") }
                        else { Text(v.name.prefix(1)).font(.ming(20)).frame(width: 46, height: 46).background { Circle().fill(Color.shelf) }.accessibilityHidden(true) }
                        VStack(alignment: .leading, spacing: 2) { Text(v.name).font(.subheadline.weight(.bold)).lineLimit(2); Text(v.note).font(.caption.weight(v.full ? .bold : .regular)).foregroundStyle(v.full ? Color.ink : .ink2) }
                        Spacer(minLength: 6)
                        if v.step { let n = now[v.id] ?? v.n; Counter(n: n, unit: "個", minus: n > 0, plus: true, tall: 44, of: v.name) { d in if d > 0, !v.plus { shell.say(v.most, icon: "info") } else { pick(v.id, n + d) } } }
                        else { Text(v.tag).font(.caption.weight(.bold)).padding(.horizontal, 9).padding(.vertical, 6).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(v.lit ? shell.theme["lemon"].vivid : .shelf) } }
                    }
                    .padding(.vertical, 13)
                    if v.id != vs.last?.id { Hair() }
                }
            }
        }
    }
    private func fees(_ c: Proxy.Fees) -> some View {
        Part(title: "要付多少", sub: c.sub) {
            VStack(spacing: 8) {
                ForEach(Array(c.parts.enumerated()), id: \.offset) { i, p in
                    HStack(alignment: .top, spacing: 12) {
                        Text("\(i + 1)").font(.slim(12)).frame(width: 25, height: 25).background { Circle().fill(.white) }
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(alignment: .firstTextBaseline) { Text(p.title).font(.ming(17, .headline)); Spacer(minLength: 8); if let n = p.n { HStack(alignment: .firstTextBaseline, spacing: 4) { if p.about { Text("約").font(.subheadline.weight(.bold)) }; Text(nt(n)).font(.fat(22)).contentTransition(.numericText(value: Double(n))) } } else { Text(p.word).font(.subheadline.weight(.bold)) } }
                            Text(p.text).font(.note).foregroundStyle(p.main ? Color.ink : .ink2)
                        }
                    }
                    .padding(16).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(p.main ? shell.theme["lemon"].soft : .shelf) }.accessibilityElement(children: .combine)
                }
            }
            if let n = c.note { Text(n).font(.note).foregroundStyle(Color.ink2) }
        }
    }

    private func add() {
        let list = now.filter { $0.value > 0 }.sorted { $0.key < $1.key }, n = list.reduce(0) { $0 + $1.value }
        guard n > 0, !busy else { return }
        busy = true
        Task {
            for (v, k) in list { guard await shell.act("cartAdd", ["id": .str(m.id), "qty": .int(k), "variant": .str(v), "mode": .str(m.mode)]) != nil else { busy = false; return } }
            if let s = m.shots.first { shell.fly(s) }
            shell.say("已加入代購 \(n) 個", icon: "cart", action: "去看看") { shell.toTab("cart", ["line": "daigou"]) }
            picks = [:]; fresh = true
            try? await Task.sleep(for: .milliseconds(500))
            busy = false
        }
    }
}
/// 橫的四步：圖示、一句話、一句小字
struct IconSteps: View {
    let steps: [Proxy.Step]
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                VStack(spacing: 7) {
                    HStack(spacing: 4) { line(i > 0); Image(systemName: Icon.name(s.icon)).font(.system(size: 15, weight: .medium)).frame(width: 36, height: 36).background { Circle().fill(Color.shelf) }.fixedSize(); line(i < steps.count - 1) }
                    Text(s.label).font(.note.weight(.bold))
                    Text(s.note).font(.caption).foregroundStyle(Color.ink2)
                }
                .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity).accessibilityElement(children: .combine)
            }
        }
    }
    private func line(_ on: Bool) -> some View { Rectangle().fill(on ? Color.hair2 : .clear).frame(height: 1.5) }
}
