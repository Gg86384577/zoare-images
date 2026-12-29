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
    @State private var jump: String?
    @State private var busy = false              // 正在放進購物車：很快連按兩下，只放一次
    /// 每一款現在選了幾個。按得比大腦回得快的時候，先照手指按到的，不然先按的那一款會不見
    private var now: [String: Int] { asked["fresh"] == .bool(fresh) && asked["picks"] == .dict(picks.mapValues { .int($0) }) ? m.counts : picks }
    private func pick(_ id: String, _ n: Int) { var next = now; next[id] = max(0, n); picks = next; fresh = false }

    var body: some View {
        ProductPage(id: m.id, name: m.name, nice: m.nice, big: m.big, series: m.series, by: m.by + [m.stateName], line: "daigou", shots: m.shots, fav: m.fav, share: m.share, until: m.until?.at, word: m.until?.word ?? "結單", look: $look, jump: $jump) {
            if m.back != nil { Stamp(text: "已結單", size: 30, color: .stamp, turn: -9, side: 14, top: 4, low: 7, rim: 3) }
        } first: {
            if let n = m.price {
                PriceBox(n: n, tag: "\(m.fee ?? "")／個", noted: m.priceSay != nil) { if let s = m.priceSay { SideNote(title: s.b, text: s.t, back: shell.theme["daigou"].tint) } }
            } else { Text("價格還沒公布").leaded(.song, 34, 40.8).padding(.top, 20) }
            SpecTable(rows: m.rows) { ask = m.ask }.padding(.top, 24)
            if let t = m.back { Button(t) { shell.toTab("browse", ["line": "daigou", "cat": "", "q": ""]) }.buttonStyle(.ghost).padding(.top, 16) }
        } rest: {
            if let s = m.size { Passage(title: "尺寸規格", sub: "放在方格紙上比給你看") { SizePart(s: s) } }
            way.id("s1")
            if let vs = m.variants { kinds(vs).id("s2") }
            if let c = m.cost { fees(c).id("s3") }
            Passage(title: "接下來會怎樣") { IconSteps(steps: m.steps) }.id("s4")
            if !m.rules.isEmpty { Passage(title: "注意事項") { rules } }
            if !m.more.isEmpty { Passage(title: "其他代購") { CardShelf(cards: m.more, spot: "more") } }
        } foot: {
            BuyBar(note: m.cta.note, sum: m.cta.sum, label: m.cta.label, ok: m.cta.ok || m.cta.go, lead: m.cta.lead, bare: m.cta.bare, add: add) { if let o = m.one { count(o) } }
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }
    private func count(_ o: Proxy.One) -> some View {
        let n = now[o.id] ?? o.n
        return Counter(n: n, unit: "個", minus: n > 1, plus: o.plus, each: "個", back: Color.ink.opacity(0.055)) { d in pick(o.id, max(1, n + d)) }
    }

    /// 幫我買／我自己買：兩種都可以的才有得選
    private var way: some View {
        Passage(title: m.modeTitle) {
            if m.modes.count > 1 { HStack(spacing: 8) { ForEach(m.modes) { x in Choice(title: x.name, text: x.text, on: x.id == m.mode) { mode = x.id } } }.fixedSize(horizontal: false, vertical: true) } else { Text(m.modes.first?.text ?? "").leaded(15, 24) }
            if let n = m.note { Text(n).leaded(14, 19.6, .bold) }
        }
    }
    private func kinds(_ vs: [Proxy.Variant]) -> some View {
        Passage(title: "選款式和數量", sub: m.varSub) {
            VStack(spacing: 0) {
                ForEach(vs) { v in
                    if v.id != vs.first?.id { Hair() }
                    kind(v).padding(.top, v.id == vs.first?.id ? 0 : 12).padding(.bottom, 12)
                }
            }
        }
    }
    private func kind(_ v: Proxy.Variant) -> some View {
        HStack(spacing: 14) {
            if let i = v.img { Button { look = max(0, v.at) } label: { Tile(shot: Shot(src: i, cut: i.contains("/cut/"), r: 1, pg: "cover"), side: 60, pad: 5, round: Round.field).frame(width: 60) }.buttonStyle(.card).disabled(v.at < 0).accessibilityLabel("看「\(v.name)」的照片") }
            else { Text(v.name.prefix(1)).leaded(.song, 24, 34).frame(width: 60, height: 60).background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(Color.shelf) }.accessibilityHidden(true) }
            VStack(alignment: .leading, spacing: 4) { Text(v.name).leaded(14, 19.6, .bold).lineLimit(2); Text(v.note).leaded(12, 16.8, v.full ? .bold : .semibold) }.frame(maxWidth: .infinity, alignment: .leading)
            if v.step { step(v) } else { tag(v) }
        }
    }
    private func step(_ v: Proxy.Variant) -> some View {
        let n = now[v.id] ?? v.n
        return Counter(n: n, unit: "個", minus: n > 0, plus: true, tall: 44, each: "個", of: v.name) { d in if d > 0, !v.plus { shell.say(v.most, icon: "info") } else { pick(v.id, n + d) } }
    }
    private func tag(_ v: Proxy.Variant) -> some View {
        narrow(v.tag, 12).lineLimit(1).fixedSize().padding(.horizontal, 7).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(v.lit ? shell.theme["lemon"].soft : .shelf) }
    }
    private func fees(_ c: Proxy.Fees) -> some View {
        Passage(title: "要付多少", sub: c.sub) {
            VStack(spacing: 8) { ForEach(Array(c.parts.enumerated()), id: \.offset) { i, p in fee(i + 1, p) } }
            if let n = c.note { Text(n).leaded(13, 18.85) }
        }
    }
    /// 要付的一筆：第幾筆、叫什麼、多少錢，下面一句說明
    private func fee(_ i: Int, _ p: Proxy.Fee) -> some View {
        HStack(alignment: .top, spacing: 10) {
            No(n: i, back: .paper).frame(width: 24, alignment: .leading)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(p.title).leaded(.song, 17, 20.4).frame(maxWidth: .infinity, alignment: .leading)
                    if let n = p.n { HStack(alignment: .firstTextBaseline, spacing: 0) { if p.about { Text("約 ").leaded(.heavy, 24, 21.6) }; Text(nt(n)).contentTransition(.numericText(value: Double(n))).leaded(.fat, 24, 21.6) }.fixedSize() } else { Text(p.word).leaded(15, 21.6, .bold) }
                }
                .lineLimit(1)
                Text(p.text).leaded(12, 18).foregroundStyle(Color.ink3)
            }
        }
        .padding(EdgeInsets(top: 15, leading: 16, bottom: 16, trailing: 16)).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(p.main ? shell.theme["daigou"].tint : .shelf) }.accessibilityElement(children: .combine)
    }
    private var rules: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(m.rules.enumerated()), id: \.offset) { i, t in
                if i > 0 { Hair() }
                Text(t).leaded(14, 21.7).fixedSize(horizontal: false, vertical: true).padding(.top, i == 0 ? 0 : 9).padding(.bottom, i == m.rules.count - 1 ? 0 : 9)
            }
        }
    }

    private func add() {
        let list = now.filter { $0.value > 0 }.sorted { $0.key < $1.key }, n = list.reduce(0) { $0 + $1.value }
        guard !busy else { return }
        guard n > 0 else { if m.cta.go { jump = "s2" }; return }          // 還沒選：帶他去選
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
