import SwiftUI

// 首頁（老闆 12/27 看過的樣子，跟網頁版 app/js/shop/home.js 同一頁）：
// 最上面一張這一區顏色的紙（HomeCover.swift）→ 一張安靜的白紙（HomeParts.swift）→ 最後露出底下那張有顏色的紙，小貓坐在上面。
// 換一區：新的那張紙從旁邊推進來，蓋在舊的上面。往下滑，上面那一排收起來，畫面都給商品；往上滑一點點就回來。

/// 加進購物車之後大腦回的：這款共幾個、要說的那句話
struct Added: Decodable { var total: Int, text: String }

struct HomeView: View {
    @State private var beat = 0                             // 到了下一個開放、結單的時間：再問一次
    var body: some View {
        Load("home", beat == 0 ? [:] : ["beat": .int(beat)]) { (m: Home) in HomeBody(m: m) { beat += 1 } }
            .toolbar(.hidden, for: .navigationBar)
    }
}

/// 翻來翻去要記著的：第幾張紙、看過哪幾區、每一區封面看到第幾個、分頁列最高的時候在哪裡
@MainActor private final class Album {
    var line = "", turns = 0, seen: Set<String> = [], spots: [String: Int] = [:], low: CGFloat = 0
    var shy = Shy()
    /// 換了一區就是新的一張，蓋在舊的上面
    func turn(_ to: String) -> Double {
        if line != to { line = to; turns += 1; shy = Shy() }
        return Double(turns)
    }
    /// 分頁列縮起來的時候，下面會多出一截：照它攤開的時候算，封面才不會忽大忽小
    func floor(_ inset: CGFloat) -> CGFloat { low = max(low, inset); return low }
}

private struct HomeBody: View {
    let m: Home
    let again: () -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.accessibilityVoiceOverEnabled) private var spoken
    @State private var album = Album()
    @State private var side: CGFloat = 1                    // 新的一區從哪一邊推進來（1 右邊）
    @State private var zone = ""                            // 手指按到哪一區（大腦還沒回，底線先過去）
    @State private var hid = false                          // 上面那一排收起來了
    @State private var far = false                          // 捲開了
    @State private var past = false                         // 封面已經捲過去了

    private var sheen: Sheen { shell.theme[m.line] }

    var body: some View {
        GeometryReader { g in
            let safe = g.safeAreaInsets, high = g.size.height + safe.top + safe.bottom, bar = high - safe.top - album.floor(safe.bottom)
            let layer = album.turn(m.line)
            ZStack(alignment: .top) {
                page(high, bar, safe.top, first: layer <= 1).zIndex(layer).id(m.line).transition(push(g.size.width))
            }
            .overlay(alignment: .top) { fog(safe.top) }
            .overlay(alignment: .top) { above }
        }
        .background(Color.back)
        .onChange(of: m.line, initial: true) { zone = m.line; hid = false; far = false; past = false }
    }
    private func page(_ high: CGFloat, _ bar: CGFloat, _ safeTop: CGFloat, first: Bool) -> some View {
        let line = m.line
        return HomePage(m: m, high: high, bar: bar, wait: first ? 0.34 : 0.12, start: album.spots[line] ?? 0, still: still, show: Show(on: !album.seen.contains(line), still: still || spoken),
                        keep: { album.spots[line] = $0 }, moved: { moved(line, safeTop - $0, $1) }, back: { show() }, again: { if album.line == line { again() } })
            .onAppear { album.seen.insert(line) }
    }
    private func push(_ w: CGFloat) -> AnyTransition {
        if still { return .identity }
        let how = Animation.timingCurve(0.3, 0.1, 0.16, 1, duration: 0.44)
        return .asymmetric(insertion: .modifier(active: Pushed(x: side * w * 1.04, lift: 1), identity: Pushed(x: 0, lift: 0)).animation(how), removal: .modifier(active: Pushed(x: -side * w * 0.2, lift: 0), identity: Pushed(x: 0, lift: 0)).animation(how))
    }

    // MARK: 滑到哪裡

    /// y＝捲下去多少、lid＝封面那張紙多高
    private func moved(_ line: String, _ y: CGFloat, _ lid: CGFloat) {
        guard line == album.line else { return }            // 正被推走的那一張不算
        if album.shy.flips(y, hid: hid, keep: spoken) { withAnimation(still ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.3)) { hid.toggle() } }
        if far != (y > 30) { withAnimation(.easeOut(duration: 0.2)) { far = y > 30 } }
        if past != (y > lid - 76) { withAnimation(.easeOut(duration: 0.2)) { past = y > lid - 76 } }
    }
    private func show() {
        guard hid else { return }
        album.shy.edge = album.shy.y
        withAnimation(still ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.3)) { hid = false }
    }
    private func turn(_ id: String) {
        guard id != m.line else { return }
        let ids = m.lines.map(\.id)
        side = (ids.firstIndex(of: id) ?? 0) > (ids.firstIndex(of: m.line) ?? 0) ? 1 : -1
        zone = id
        show()
        Task { await shell.act("line", ["line": .str(id)]) }
    }

    // MARK: 浮在上面的

    /// logo 和搜尋（一片玻璃）、三區的字
    private var above: some View {
        let milk = Color(hex: "#fffcf8").opacity(0.8)
        return VStack(spacing: 8) {
            HStack(spacing: 13) {
                Logo(width: 90)
                Rectangle().fill(Color(hex: "#171412").opacity(0.13)).frame(width: 1, height: 44).accessibilityHidden(true)
                Button { shell.toTab("browse", ["focus": .bool(true)]) } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .bold)).foregroundStyle(Color.words)
                        Text(m.find).font(.system(size: 14.5, weight: .medium)).foregroundStyle(Color(hex: "#46403b")).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel(m.find).accessibilityHint("搜尋")
            }
            .padding(.leading, 15).padding(.trailing, 6).frame(height: 46).glass(Capsule(), tint: milk).padding(.horizontal, 12)
            Zones(lines: m.lines, at: zone.isEmpty ? m.line : zone) { turn($0) }
                .foregroundStyle(far ? Color.words : sheen.text)
                .background { if far { Color.clear.frame(maxWidth: 330).frame(height: 42).glass(Capsule(), tint: milk).padding(.horizontal, 12).allowsHitTesting(false).accessibilityHidden(true).transition(.opacity) } }
        }
        .padding(.top, 6).dynamicTypeSize(...DynamicTypeSize.large)
        .offset(y: hid ? -14 : 0).opacity(hid ? 0 : 1).allowsHitTesting(!hid)
    }
    /// 捲開之後，最上面蓋一片這張紙的顏色，慢慢變淡：捲過去的字不會跟時間、訊號疊在一起
    private func fog(_ safeTop: CGFloat) -> some View {
        let tall = safeTop + (hid ? 14 : 40), fade: CGFloat = hid ? 14 : 34, wash = past ? Color.back : sheen.soft
        return LinearGradient(stops: [.init(color: wash, location: 0), .init(color: wash, location: 1 - fade / max(tall, fade)), .init(color: wash.opacity(0), location: 1)], startPoint: .top, endPoint: .bottom)
            .frame(height: tall).offset(y: -safeTop).opacity(far ? 1 : 0).allowsHitTesting(false).accessibilityHidden(true)
    }
}
/// 換一區的時候，一張紙在旁邊多遠；lift＝蓋在上面的那一張邊邊有影子
private struct Pushed: ViewModifier {
    let x: CGFloat, lift: Double
    func body(content: Content) -> some View {
        content.background { Color.back.shadow(color: Color(hex: "#46180e").opacity(0.34 * lift), radius: 17).ignoresSafeArea() }.offset(x: x)
    }
}

/// 一區
private struct HomePage: View {
    let m: Home, high: CGFloat, bar: CGFloat, wait: Double, start: Int, still: Bool
    let keep: (Int) -> Void, moved: (CGFloat, CGFloat) -> Void, back: () -> Void, again: () -> Void
    @Environment(Shell.self) private var shell
    @State private var show: Show
    @State private var tall: CGFloat = 600                  // 封面多高
    @State private var kind = 0                             // 女裝看哪一種款式
    @State private var turns = 0                            // 換過幾次（換了之後那幾件要再浮上來一次）
    @State private var reading = false                      // 開著公告
    @State private var loading = false                      // 往下拉，正在重新整理

    init(m: Home, high: CGFloat, bar: CGFloat, wait: Double, start: Int, still: Bool, show: Show, keep: @escaping (Int) -> Void, moved: @escaping (CGFloat, CGFloat) -> Void, back: @escaping () -> Void, again: @escaping () -> Void) {
        self.m = m
        self.high = high
        self.bar = bar
        self.wait = wait
        self.start = start
        self.still = still
        self.keep = keep
        self.moved = moved
        self.back = back
        self.again = again
        _show = State(initialValue: show)
    }
    private var women: Bool { m.line == "women" }
    private var sheen: Sheen { shell.theme[m.line] }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(spacing: 0) {
                    lid.id("top").zIndex(2)
                    LazyVStack(alignment: .leading, spacing: 0) { sheet(reader) }.padding(.bottom, 56).background(alignment: .top) { paper }
                    Come("fin", show) { t in Kitten(w: m.wish, sheen: sheen, t: t) { shell.go("wish", ["zone": .str(m.line)]) } }.overlay(alignment: .top) { PaperEdge() }
                }
            }
            .refreshable {
                withAnimation(.easeOut(duration: 0.2)) { loading = true }
                await shell.act("reload")
                withAnimation(.easeOut(duration: 0.2)) { loading = false }
            }
            .rises { back(); withAnimation(still ? nil : .glide) { reader.scrollTo("top", anchor: .top) } }
        }
        .background(Color.back).environment(\.light, women).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .sheet(isPresented: $reading) { news }
        .task(id: next) {
            guard let next else { return }
            try? await Task.sleep(for: .seconds(max(0, next / 1000 - Date.now.timeIntervalSince1970) + 0.5))
            if !Task.isCancelled { again() }
        }
    }
    /// 下一個開放、結單的時間（毫秒）
    private var next: Double? {
        let now = Date.now.timeIntervalSince1970 * 1000, cards = (m.jp?.closing ?? []) + (m.daigou?.closing ?? []) + (m.daigou?.soon ?? [])
        return (m.cover.goods.compactMap(\.end) + cards.compactMap { $0.time?.at }).filter { $0 > now }.min()
    }
    private var lid: some View {
        Lid(c: m.cover, line: m.line, sheen: sheen, bar: bar, wait: wait, start: start, still: still, keep: keep)
            .background { sheen.soft.padding(.top, -900) }
            .overlay(alignment: .bottom) { if !women { PaperEdge().offset(y: PaperEdge.deep) } }
            .overlay(alignment: .top) { if loading { ProgressView().tint(sheen.text).padding(.top, 66).transition(.opacity) } }
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { moved($0, tall) }
    }
    /// 封面下面那張白紙；女裝的從封面的顏色慢慢變淡，中間沒有一條線
    @ViewBuilder private var paper: some View {
        if women {
            VStack(spacing: 0) {
                LinearGradient(stops: [.init(color: sheen.soft, location: 0), .init(color: Color(hex: "#f8f5f0"), location: 0.17), .init(color: Color(hex: "#f8f5f0"), location: 0.576), .init(color: Color(hex: "#fcfaf7"), location: 1)], startPoint: .top, endPoint: .bottom).frame(height: 330)
                Color(hex: "#fcfaf7")
            }
        } else { Color.back }
    }
    /// 老闆在後台發的公告，全部
    private var news: some View {
        Sheet(title: "公告") {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(m.news.enumerated()), id: \.offset) { i, x in
                    if i > 0 { Hair() }
                    VStack(alignment: .leading, spacing: 4) {
                        if !x.d.isEmpty { Text(x.d).plain(13, .medium).monospacedDigit().foregroundStyle(Color.ink2) }
                        Text(x.t).plain(15).lineSpacing(6).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.vertical, 14).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    // MARK: 每一區放哪些

    @ViewBuilder private func sheet(_ reader: ScrollViewProxy) -> some View {
        if let x = m.news.first { OneLine(lead: "公告", text: x.t.split(whereSeparator: \.isNewline).first.map(String.init) ?? x.t) { reading = true } }
        if m.missing || !m.ready { Trouble(icon: "tray", text: m.ready ? "這一區現在還沒有商品，先看看別區。" : "商品還沒準備好，等一下再打開看看。") { Task { await shell.act("reload") } } }
        else if let w = m.jp { wholesale(w) }
        else if let w = m.women { gowns(w) }
        else if let d = m.daigou { proxy(d, reader) }
    }
    private func browse(_ want: Args) { shell.toTab("browse", want) }
    private var side: CGFloat { women ? (Room.slim ? 10 : 14) : Room.rim }
    /// 兩個一排的商品
    private func rows(_ key: String, _ cards: [Card]) -> some View {
        ForEach(Array(WareRow.pairs(cards).enumerated()), id: \.element.id) { r, two in
            Come("\(key)/\(r)", show) { t in WareRow(two: two, spot: "home-\(key)", t: t) }.padding(.horizontal, side).padding(.top, r > 0 ? 32 : 0)
        }
    }

    // MARK: IP批發

    @ViewBuilder private func wholesale(_ w: Home.Wholesale) -> some View {
        if w.order != nil || !w.pools.isEmpty { Come("mine", show) { t in MineBlock(w: w, sheen: sheen, t: t) } }
        if !w.faces.isEmpty {
            Headed(title: "找 IP", more: "全部 \(comma(w.total)) 款") { browse(["cat": .str("")]) }
            Come("faces", show) { t in FacesBlock(list: w.faces, t: t) }
        }
        if !w.closing.isEmpty {
            Headed(title: "快結單", sub: "時間到就收單，這一批就買不到了", more: "看全部") { browse(["sort": .str("closing")]) }
            rows("closing", w.closing)
        }
        if let s = w.sale { Come("sale", show) { t in SaleBlock(s: s, t: t) } }
        if !w.hot.isEmpty {
            Headed(title: "熱賣排行", sub: "大家最近買最多", more: "看全部") { browse(["sort": .str("hot")]) }
            ForEach(Array(w.hot.enumerated()), id: \.element.id) { i, h in Come("hot/\(i)", show) { t in RankBlock(h: h, n: i + 1, sheen: sheen, t: t) } }
        }
        if let v = w.vip { Come("vip", show) { t in VipBlock(v: v, t: t) } }
        Headed(title: "第一次來？", more: "看圖解") { shell.go("help") }
        Come("steps", show) { t in StepsBlock(list: w.steps, sheen: sheen, t: t) }
    }

    // MARK: 女裝批發

    @ViewBuilder private func gowns(_ w: Home.Women) -> some View {
        Come("facts", show) { t in FactsBlock(list: w.facts, t: t) }
        if let k = w.tabs.indices.contains(kind) ? w.tabs[kind] : w.tabs.first {
            if w.tabs.count > 1 { KindTabs(list: w.tabs, at: kind, sheen: sheen) { i in if i != kind { kind = i; turns += 1 } } }
            dresses(k.items)
            EveryRow(text: k.all) { browse(["look": .str(k.q)]) }.padding(.horizontal, 20).padding(.top, 6)
        }
        if let q = w.quotes { OneLine(text: q) { browse(["cat": .str("w-more")]) } }
    }
    /// 第一次看：一件一件慢慢浮上來；換一種款式：快一點、少一點，再演一次
    private func dresses(_ cards: [Card]) -> some View {
        let turned = turns > 0, n = turns
        return ForEach(Array(WareRow.pairs(cards).enumerated()), id: \.element.id) { r, two in
            Come("dress\(n)/\(r)", show, again: turned) { t in
                WareRow(two: two, spot: "home-dress", t: t, from: turned ? Double(r) * 70 : 0, late: turned ? 35 : 80, y: turned ? 10 : 22, ms: turned ? 300 : 420)
            }
            .id("dress\(n)/\(two.id)").padding(.horizontal, side).padding(.bottom, 32)
        }
    }

    // MARK: 各國代購

    @ViewBuilder private func proxy(_ d: Home.Proxy, _ reader: ScrollViewProxy) -> some View {
        if d.empty { NoProxy() }
        if d.hint { HintBlock { withAnimation(still ? nil : .glide) { reader.scrollTo("ways", anchor: UnitPoint(x: 0.5, y: 0.06)) } } }
        if !d.closing.isEmpty {
            Headed(title: "快收單", sub: "時間到就收單，收單前都可以改", more: "看全部") { browse(["sort": .str("closing")]) }
            rows("closing", d.closing)
        }
        if !d.soon.isEmpty {
            Headed(title: "即將開放", sub: "時間到才能下單，可以先看")
            rows("soon", d.soon)
        }
        if !d.always.isEmpty {
            Headed(title: "隨時可以買", more: "看全部") { browse(["cat": .str("")]) }
            rows("always", d.always)
        }
        Headed(title: "兩種買法", sub: "每個商品會寫清楚是哪一種").id("ways")
        Come("ways", show) { t in WaysBlock(d: d, sheen: sheen, t: t) }
        if !d.closed.isEmpty {
            Headed(title: "已結束", sub: "這一批收單了")
            ClosedBlock(list: d.closed)
        }
    }
}
