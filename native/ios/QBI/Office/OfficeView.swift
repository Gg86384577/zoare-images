import SwiftUI

// 後台首頁：最急的那一件（一個大數字、一顆黑按鈕）→ 四個入口 → 其他等你做的 → 在等別人 → 這個月賣了 → 其他

struct OfficeHome: Decodable, Equatable {
    struct Hero: Decodable, Equatable { var n: Int, word: String, text: String, sum: String, btn: String, stamp: String, miss: Bool; var press: Press? }
    struct Tile: Decodable, Equatable, Identifiable { var route: String, name: String, icon: String, n: String, say: String; var id: String { route } }
    struct Todo: Decodable, Equatable, Identifiable { var id: String, n: Int, k: String, say: String, word: String, text: String; var press: Press? }
    struct Todos: Decodable, Equatable { var title: String, rows: [Todo] }
    struct Sold: Decodable, Equatable { var title: String, rev: Int, facts: [Pair], chart: DayBars }
    struct Way: Decodable, Equatable, Identifiable { var route: String, icon: String, title: String, text: String; var id: String { route } }
    struct Rest: Decodable, Equatable { var title: String, rows: [Way], old: [Way], note: String; var demo: Words? }
    var title: String, hero: Hero, tiles: [Tile], todo: Todos, wait: Todos, sold: Sold, rest: Rest
}
struct OfficeBox: OfficePage { var on: OfficeOn; var d: OfficeHome? }

struct OfficeView: View {
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.openURL) private var openURL
    var body: some View {
        OfficeLoad("office") { (p: OfficeBox, d: OfficeHome) in
            Framed(title: d.title, page: "cover") { past in hero(d.hero, past) } rest: {
                MissBox(text: p.on.miss)
                HStack(spacing: 8) { ForEach(d.tiles) { t in tile(t) } }
                if !d.todo.rows.isEmpty { todos(d.todo) }
                if !d.wait.rows.isEmpty { todos(d.wait) }
                sold(d.sold)
                rest(d.rest)
            }
        }
    }

    /// 最急的那一件。做完了蓋一個「收工」
    private func hero(_ h: OfficeHome.Hero, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if h.n > 0 {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text("\(h.n)").font(.fat(62, .largeTitle)).contentTransition(.numericText(value: Double(h.n))).animation(.slap, value: h.n)
                    Text(h.word).font(.ming(27, .title)).lineLimit(2).minimumScaleFactor(0.7)
                }
                .frame(minHeight: 60, alignment: .leading).accessibilityElement(children: .combine).headline(past)
            } else { Text(h.word).font(.ming(35, .largeTitle)).headline(past) }
            (Text(h.text) + Text(h.sum.isEmpty ? "" : "。") + Text(h.sum.isEmpty ? "" : "共 \(h.sum)").bold()).font(.subheadline).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            if h.miss { Button(h.btn) { Task { await shell.act("officeFresh") } }.buttonStyle(.inkTall).padding(.top, 18) }
            else if !h.btn.isEmpty { Button { desk.press(h.press, shell) } label: { HStack(spacing: 7) { Text(h.btn); Image(systemName: "arrow.right").font(.system(size: 14, weight: .bold)) } }.buttonStyle(.inkTall).padding(.top, 18) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .topTrailing) { if !h.stamp.isEmpty { Stamp(text: h.stamp, size: 19).offset(y: -4) } }
    }
    private func tile(_ t: OfficeHome.Tile) -> some View {
        Button { shell.go(t.route) } label: {
            VStack(spacing: 4) {
                Image(systemName: Icon.name(t.icon)).font(.system(size: 20, weight: .semibold)).frame(height: 26)
                Text(t.name).font(.subheadline.weight(.bold)); Text(t.n).font(.caption).foregroundStyle(Color.ink2).contentTransition(.numericText())
            }
            .lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, minHeight: 98).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.shelf) }
        }
        .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(t.name)，\(t.say)\(t.n)").accessibilityAddTraits(.isButton)
    }

    /// 一種事一列：左邊一格寫幾件（黃的＝等你、紅的＝要退錢、灰的＝在等別人）
    private func todos(_ t: OfficeHome.Todos) -> some View {
        Part(title: t.title) { VStack(spacing: 0) { ForEach(t.rows) { x in todo(x).overlay(alignment: .top) { Hair() }.transition(.asymmetric(insertion: .opacity, removal: .offset(x: 24).combined(with: .opacity))) }; Hair() } }
    }
    private func todo(_ x: OfficeHome.Todo) -> some View {
        Button { desk.press(x.press, shell) } label: {
            HStack(spacing: 14) {
                Text("\(x.n)").font(.fat(21)).contentTransition(.numericText(value: Double(x.n))).padding(.horizontal, 8).frame(minWidth: 44, minHeight: 44).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme.soft(x.k)) }
                VStack(alignment: .leading, spacing: 2) { Text(x.word).font(.ming(17.5, .headline)); Text(x.text).font(.note).foregroundStyle(Color.ink2).lineLimit(2) }.multilineTextAlignment(.leading)
                Spacer(minLength: 0); Chev()
            }
            .padding(.vertical, 14).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(x.say)\(x.word)，\(x.text)").accessibilityAddTraits(.isButton)
    }

    /// 這個月賣了多少：整塊點進去看每一天
    private func sold(_ s: OfficeHome.Sold) -> some View {
        Part(title: s.title) {
            TapBox { shell.go("sales") } content: {
                VStack(alignment: .leading, spacing: 16) {
                    HStack { Price(n: s.rev, size: fit(s.rev, 262, 46)); Spacer(minLength: 0); Chev() }
                    HStack(alignment: .top, spacing: 22) { ForEach(s.facts, id: \.k) { f in VStack(alignment: .leading, spacing: 2) { Text(f.k).foregroundStyle(Color.ink2); Text(f.v).fontWeight(.bold).lineLimit(1).minimumScaleFactor(0.7) }.font(.note) } }
                    DayChart(c: s.chart, still: true)
                }
            }
            .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
        }
    }
    /// 不用每天看的
    private func rest(_ r: OfficeHome.Rest) -> some View {
        Part(title: r.title) {
            VStack(spacing: 0) {
                ForEach(r.rows) { w in row(w) { shell.go(w.route) } }
                ForEach(r.old) { w in row(w, out: true) { Task { if let s = await shell.act("officeOld", ["id": .str(w.route)], as: String.self), let u = URL(string: s) { openURL(u) } } } }          // 網址裡有鑰匙：按了才拿
                if let t = r.demo { row(OfficeHome.Way(route: "", icon: "cart", title: t.title, text: t.text)) { Task { await shell.act("officeTry") } } }
                Hair()
            }
            if !r.note.isEmpty { Text(r.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
        }
    }
    private func row(_ w: OfficeHome.Way, out: Bool = false, _ run: @escaping () -> Void) -> some View {
        Button(action: run) {
            HStack(spacing: 14) {
                Image(systemName: Icon.name(w.icon)).font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.ink2).frame(width: 26)
                VStack(alignment: .leading, spacing: 2) { Text(w.title).font(.subheadline.weight(.bold)); Text(w.text).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if out { Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) } else if !w.route.isEmpty { Chev() }
            }
            .padding(.vertical, 14).frame(minHeight: 68).contentShape(Rectangle())
        }
        .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}
/// 金額多大才放得下：一個數字大概半個字寬
func fit(_ n: Int, _ room: CGFloat, _ most: CGFloat) -> CGFloat { min(most, room / (CGFloat(comma(n).count) * 0.56 + 0.8)) }

// MARK: 最近 14 天

struct DayBars: Decodable, Equatable {
    struct Tick: Decodable, Equatable { var y: Double, t: String }
    struct One: Decodable, Equatable { var h: Double, x: String, say: String }
    var ticks: [Tick], at: Int, bars: [One]
}
/// 一天一條，選到的那天是黑的。still＝只是看的（首頁那一塊本身就是按鈕），標今天；不然點一天、左右滑，上面的字就換成那天
struct DayChart: View {
    let c: DayBars
    var still = false
    @State private var at: Int?
    @State private var grown = false
    @Environment(\.accessibilityReduceMotion) private var calm
    private var here: Int { still ? c.bars.count - 1 : min(at ?? c.at, c.bars.count - 1) }
    var body: some View {
        if c.bars.isEmpty { EmptyView() } else if still { plot(128).accessibilityHidden(true) } else {
            VStack(alignment: .leading, spacing: 12) {
                Text(c.bars[here].say).font(.ming(18, .headline)).contentTransition(.numericText()).animation(.snappy(duration: 0.2), value: here)
                GeometryReader { g in
                    plot(178).contentShape(Rectangle())
                        .gesture(SpatialTapGesture().onEnded { pick($0.location.x, g.size.width) })
                        .simultaneousGesture(DragGesture(minimumDistance: 12).onChanged { v in if abs(v.translation.width) > abs(v.translation.height) { pick(v.location.x, g.size.width) } })          // 上下滑還是捲頁面
                }
                .frame(height: 178)
            }
            .sensoryFeedback(.selection, trigger: here)
            .accessibilityElement(children: .ignore).accessibilityLabel("看哪一天").accessibilityValue(c.bars[here].say)
            .accessibilityAdjustableAction { d in at = max(0, min(c.bars.count - 1, here + (d == .increment ? 1 : -1))) }
        }
    }
    private let left: CGFloat = 36, top: CGFloat = 20, foot: CGFloat = 24
    private func pick(_ x: CGFloat, _ wide: CGFloat) { at = max(0, min(c.bars.count - 1, Int((x - left) / max(1, wide - left) * CGFloat(c.bars.count)))) }
    private func plot(_ tall: CGFloat) -> some View {
        GeometryReader { g in
            let room = tall - top - foot, cell = (g.size.width - left) / CGFloat(c.bars.count)
            ZStack(alignment: .topLeading) {
                ForEach(c.ticks, id: \.y) { t in
                    Hair().offset(y: top + room * (1 - t.y))
                    Text(t.t).font(.tiny).foregroundStyle(Color.ink2).offset(y: top + room * (1 - t.y) - 16)
                }
                Hair(color: .hair2).offset(y: top + room)
                ForEach(Array(c.bars.enumerated()), id: \.offset) { i, b in
                    let h = max(b.h > 0 ? 2 : 0, room * b.h / 100), x = left + cell * CGFloat(i)
                    UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4, style: .continuous).fill(i == here ? Color.ink : Color(hex: "#8b8782"))
                        .frame(width: min(14, cell * 0.7), height: grown || calm ? h : 0).frame(width: cell, height: room, alignment: .bottom).offset(x: x, y: top)
                        .animation(.spring(response: 0.6, dampingFraction: 0.86).delay(Double(i) * 0.025), value: grown)
                    if !b.x.isEmpty { Text(b.x).font(.tiny.weight(.semibold)).fixedSize().frame(width: cell).offset(x: x, y: tall - 16) }
                }
            }
        }
        .frame(height: tall).onAppear { grown = true }
    }
}
