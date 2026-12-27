import SwiftUI

// 首頁最上面那張紙：鏤空的大字、這週的商品站在字的前面、名字價格按鈕、下面一排小圖是其他的。
// 尺寸照 app/css/home.css 的封面那一段，動態照 app/js/shop/home-cover.js，安卓版是 ui/shop/Home.kt 的 Lid。
// 放哪些商品、寫什麼字由大腦給（brain/shop/home.js）。

/// 封面。bar＝分頁列的上緣在哪裡（從這張紙的上緣量）；wait＝等幾秒才進場（剛打開：等登入頁退下去）；start＝先看第幾個；keep＝換到第幾個要記著
struct Lid: View {
    let c: Home.Cover, line: String, sheen: Sheen, bar: CGFloat, wait: Double
    let keep: (Int) -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.displayScale) private var scale
    @State private var at: Int                              // 現在是第幾個
    @State private var cast: [Actor]                        // 台上的：正在走的、站著的
    @State private var open: Double                         // 進場走到第幾毫秒（大字、名字、小圖）
    @State private var swap = Ease.done                     // 換一個：走到第幾毫秒
    @State private var landed: Bool                         // 主角的圖好了，可以放下來
    @State private var began = false
    @State private var busy = false
    @State private var added = 0
    @State private var hand = Hand()
    @GestureState(resetTransaction: Transaction(animation: .timingCurve(0.22, 1, 0.36, 1, duration: 0.32))) private var pull: CGFloat = 0

    /// 手指：這一下是左右滑還是上下捲（第一下決定）、什麼時候滑的（滑完放手那一下不算點）、第幾次要換
    private final class Hand { var from = CGPoint(x: -1, y: -1), side = false, last = Date.distantPast, asked = 0, serial = 1 }

    init(c: Home.Cover, line: String, sheen: Sheen, bar: CGFloat, wait: Double, start: Int, still: Bool, keep: @escaping (Int) -> Void) {
        self.c = c
        self.line = line
        self.sheen = sheen
        self.bar = bar
        self.wait = wait
        self.keep = keep
        let k = min(max(0, start), max(0, c.goods.count - 1))
        _at = State(initialValue: k)
        _cast = State(initialValue: [Actor(id: 0, k: k, way: still ? .there : .first)])
        _open = State(initialValue: still ? Ease.done : 0)
        _landed = State(initialValue: still)
    }

    private var women: Bool { line == "women" }
    private var n: Int { c.goods.count }
    private var on: Int { min(at, max(0, n - 1)) }
    private var px: Int { Pics.fit(StarPic.size(women), scale) }

    var body: some View {
        LidPlan(women: women, bar: bar, cut: c.goods.map { $0.w != nil }) {
            CoverWord(name: c.word, ink: sheen.deep, say: c.say).clipShape(Slit(t: open)).layoutValue(key: LidPart.self, value: .word)
            if n == 0 { Clean(c.blank).leaded(14.5, 21).padding(.top, 30).padding(.bottom, 20).layoutValue(key: LidPart.self, value: .blank) }
            ForEach(cast) { a in if c.goods.indices.contains(a.k) { star(a) } }
            ForEach(Array(c.goods.enumerated()), id: \.element.id) { k, g in talk(k, g) }
            if n > 0 { picks.layoutValue(key: LidPart.self, value: .picks) }
        }
        .foregroundStyle(sheen.text).dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .simultaneousGesture(swipe, including: n > 1 ? .all : .subviews)
        .sensoryFeedback(.selection, trigger: at).sensoryFeedback(.success, trigger: added)
        .task { await enter() }
    }

    // MARK: 主角

    private func star(_ a: Actor) -> some View {
        let g = c.goods[a.k]
        return Button { if !slid { show(g) } } label: { StarPic(g: g, women: women).contentShape(Rectangle()) }
            .buttonStyle(CardPress(deep: 0.985)).accessibilityLabel("\(g.name)，\(nt(g.price))，看商品")
            .modifier(Onstage(a: a, ready: landed, pull: pull))
            .allowsHitTesting(a.out == nil).accessibilityHidden(a.out != nil)
            .layoutValue(key: LidPart.self, value: .star(a.k))
    }
    private func show(_ g: Home.Star) { shell.go(g.route, ["id": .str(g.id)], zoom: "cover/\(g.id)") }
    /// 剛剛是在左右滑
    private var slid: Bool { Date.now.timeIntervalSince(hand.last) < 0.12 }

    // MARK: 名字、價格、按鈕

    private func talk(_ k: Int, _ g: Home.Star) -> some View {
        Talk(g: g, women: women) { if g.unit > 0 { add(g) } else { show(g) } }
            .modifier(Spoken(open: open, swap: swap)).opacity(k == on ? 1 - min(1, abs(pull) / 110) : 0)
            .allowsHitTesting(k == on).accessibilityHidden(k != on)
            .layoutValue(key: LidPart.self, value: .talk(k))
    }
    private func add(_ g: Home.Star) {
        guard !busy else { return }
        if let end = g.end, end <= Date.now.timeIntervalSince1970 * 1000 { shell.say("這一批剛剛結單了", icon: "alert"); return }
        busy = true
        Task {
            if let r = await shell.act("cartAdd", ["id": .str(g.id), "qty": .int(g.unit)], as: Added.self) {
                added += 1
                shell.fly(g.shot)
                shell.say(r.text, icon: "cart", action: "去看看") { shell.toTab("cart") }
            }
            try? await Task.sleep(for: .milliseconds(300))
            busy = false
        }
    }

    // MARK: 下面那一排

    /// 封面上其他的：點了就換上來；右邊「新品 8 款　看全部」
    private var picks: some View {
        HStack(alignment: .top, spacing: 6) {
            if n > 1 { ForEach(Array(c.goods.enumerated()), id: \.element.id) { k, g in pick(k, g) } } else { Spacer(minLength: 0) }
            Button { shell.toTab("browse", c.go) } label: {
                VStack(alignment: .trailing, spacing: 0) {
                    Text(c.news).leaded(13, 18).lineLimit(1)
                    Lined(text: "看全部", size: 15, tall: 20, weight: .bold, thick: 1.5)
                }
                .fixedSize().frame(height: 60).padding(.leading, 6).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).modifier(Tucked(t: open, at: 480 + Double(n) * 55))
        }
        .padding(EdgeInsets(top: 14, leading: 20, bottom: 12, trailing: 20))
    }
    private func pick(_ k: Int, _ g: Home.Star) -> some View {
        Button { turn(k, k > at ? 1 : -1) } label: {
            Pic(shot: g.shot, size: 60, fall: Fall(y: 3, r: 2, a: 0.18)).padding(EdgeInsets(top: 0, leading: 2, bottom: 11, trailing: 2)).frame(maxWidth: .infinity).frame(height: 69)
                .overlay(alignment: .bottom) { Capsule().frame(width: 22, height: 3).opacity(k == on ? 1 : 0).animation(.easeOut(duration: 0.18), value: on) }
                .contentShape(Rectangle())
        }
        .buttonStyle(CardPress(deep: 0.94)).accessibilityLabel(bare(g.title)).accessibilityAddTraits(k == on ? .isSelected : []).modifier(Tucked(t: open, at: 480 + Double(k) * 55))
    }

    // MARK: 動起來

    /// 進場：字從左邊剪開，商品放下來（要等圖好了），名字和小圖跟著出現。其他幾張先拿好，換的時候不用等
    private func enter() async {
        guard !began else { return }
        began = true
        if !landed {
            withAnimation(.linear(duration: 2).delay(wait)) { open = 2000 }
            let t0 = Date.now
            if c.goods.indices.contains(on) { await soon(c.goods[on].shot.src, 1.5) }
            let rest = wait + 0.22 - Date.now.timeIntervalSince(t0)
            if rest > 0 { try? await Task.sleep(for: .seconds(rest)) }
            landed = true
            try? await Task.sleep(for: .seconds(1))
        }
        for g in c.goods { _ = await Pics.shared.load(g.shot.src, px) }
    }
    /// 等這張圖好，最多等幾秒（晚一點到的也會收著，下次就不用等）
    private func soon(_ src: String, _ most: Double) async {
        let size = px, t0 = Date.now
        Task { _ = await Pics.shared.load(src, size) }
        while Pics.shared.ready(src, size) == nil, Date.now.timeIntervalSince(t0) < most, !Task.isCancelled { try? await Task.sleep(for: .milliseconds(30)) }
    }
    /// 換一個上來。dir＝往哪一邊換（1 下一個）；from＝手指放開的時候舊的已經拖到哪
    private func turn(_ to: Int, _ dir: CGFloat, _ from: CGFloat = 0) {
        guard n > 1 else { return }
        let k = (to + n) % n
        guard k != on else { return }
        hand.asked += 1
        let mine = hand.asked, src = c.goods[k].shot.src
        if still || Pics.shared.ready(src, px) != nil { change(k, dir, from); return }
        Task { await soon(src, 0.9); if mine == hand.asked, c.goods.indices.contains(k) { change(k, dir, 0) } }
    }
    /// 舊的往旁邊滑走，新的從上面放下來
    private func change(_ k: Int, _ dir: CGFloat, _ from: CGFloat) {
        keep(k)
        let id = hand.serial, old = cast.last, gone = old?.id
        hand.serial += 1
        at = k
        open = Ease.done
        landed = true
        guard !still, let old else { cast = [Actor(id: id, k: k, way: .there)]; return }
        cast = [old, Actor(id: id, k: k, way: .next(dir))]
        withAnimation(.timingCurve(0.4, 0, 0.9, 0.6, duration: 0.3)) { cast[0].from = from; cast[0].out = dir }
        swap = 0
        withAnimation(.linear(duration: 0.6)) { swap = 600 }
        Task { try? await Task.sleep(for: .milliseconds(330)); cast.removeAll { $0.id == gone } }
    }
    private var swipe: some Gesture {
        DragGesture(minimumDistance: 15)
            .updating($pull) { v, x, _ in if sideways(v) { x = slack(v.translation.width) } }
            .onChanged { v in if sideways(v) { hand.last = .now } }
            .onEnded { v in
                guard sideways(v) else { return }
                hand.last = .now
                let dx = v.translation.width
                if abs(dx) > 46 { turn(on + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1, slack(dx) * 0.8) }
            }
    }
    /// 前 15 點是在認是不是左右滑，不算進去，才不會一開始就跳一下
    private func slack(_ x: CGFloat) -> CGFloat { x < 0 ? min(0, x + 15) : max(0, x - 15) }
    private func sideways(_ v: DragGesture.Value) -> Bool {
        if hand.from != v.startLocation { hand.from = v.startLocation; hand.side = abs(v.translation.width) > abs(v.translation.height) * 1.2 }
        return hand.side
    }
}

/// 台上的一個：第 k 個商品、怎麼上台（剛打開放下來、從哪一邊換上來、本來就在）、往哪一邊走、從哪裡開始走
private struct Actor: Identifiable, Equatable {
    enum Way: Equatable { case first, next(CGFloat), there }
    var id: Int, k: Int, way: Way
    var out: CGFloat? = nil
    var from: CGFloat = 0
}
/// 讓一個主角上台、下台、跟著手指走
private struct Onstage: ViewModifier {
    let a: Actor, ready: Bool, pull: CGFloat
    @State private var p: Double
    init(a: Actor, ready: Bool, pull: CGFloat) {
        self.a = a
        self.ready = ready
        self.pull = pull
        _p = State(initialValue: a.way == .there ? 1 : 0)
    }
    func body(content: Content) -> some View {
        content.modifier(Pose(p: p, q: a.out == nil ? 0 : 1, pull: pull, way: a.way, out: a.out, from: a.from))
            .onAppear {
                if case .next = a.way { withAnimation(.timingCurve(0.3, 0.7, 0.3, 1, duration: 0.48).delay(0.11)) { p = 1 } }
                if a.way == .first, ready { land() }
            }
            .onChange(of: ready) { if a.way == .first { land() } }
    }
    private func land() { withAnimation(.timingCurve(0.3, 0.7, 0.3, 1, duration: 0.56)) { p = 1 } }
}
/// p＝上台走到幾成、q＝下台走到幾成、pull＝手指拖到哪
private struct Pose: ViewModifier, Animatable {
    var p: Double, q: Double, pull: CGFloat
    let way: Actor.Way, out: CGFloat?, from: CGFloat
    var animatableData: AnimatablePair<Double, AnimatablePair<Double, CGFloat>> {
        get { AnimatablePair(p, AnimatablePair(q, pull)) }
        set { p = newValue.first; q = newValue.second.first; pull = newValue.second.second }
    }
    private struct Spot { var x = 0.0, y = 0.0, big = 1.0, turn = 0.0, a = 1.0 }
    func body(content: Content) -> some View {
        let s = spot
        content.scaleEffect(s.big).rotationEffect(.degrees(s.turn)).offset(x: s.x, y: s.y).opacity(s.a)
    }
    private var spot: Spot {
        if let out { return Spot(x: between(from, -out * 300, q), turn: between(from * 0.02, -out * 9, q), a: 1 - q) }
        if p < 1 {
            if case .next(let dir) = way { return put(dir * 60, -26, 1.12, dir * 5, 0.66, 2, 0.99, -0.4) }
            return put(0, -40, 1.16, -5, 0.62, 3, 0.986, 0.6)
        }
        return Spot(x: pull * 0.8, turn: pull * 0.018)
    }
    /// 放下來的三個姿勢：在哪裡開始 → 壓一下（到 rest 這裡）→ 放好
    private func put(_ x: Double, _ y: Double, _ big: Double, _ turn: Double, _ rest: Double, _ dip: Double, _ flat: Double, _ lean: Double) -> Spot {
        if p < rest { let k = p / rest; return Spot(x: between(x, 0, k), y: between(y, dip, k), big: between(big, flat, k), turn: between(turn, lean, k), a: k) }
        let k = (p - rest) / (1 - rest)
        return Spot(y: between(dip, 0, k), big: between(flat, 1, k), turn: between(lean, 0, k))
    }
}
/// 名字那幾行：剛打開的時候晚一點浮上來；換一個的時候快一點、少一點
private struct Spoken: ViewModifier, Animatable {
    var open: Double, swap: Double
    var animatableData: AnimatablePair<Double, Double> {
        get { AnimatablePair(open, swap) }
        set { open = newValue.first; swap = newValue.second }
    }
    func body(content: Content) -> some View {
        let quick = swap < 600, p = quick ? moved(swap, 160, 320) : moved(open, 420, 380)
        content.offset(y: (1 - p) * (quick ? 8 : 14)).opacity(p)
    }
}
/// 小圖：從上面輕輕放好
private struct Tucked: ViewModifier, Animatable {
    var t: Double, at: Double
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View { let p = moved(t, at, 340); content.scaleEffect(1.1 - 0.1 * p).offset(y: -14 * (1 - p)).opacity(p) }
}
/// 大字從左邊剪開
private struct Slit: Shape {
    var t: Double
    private static let cut = UnitCurve.bezier(startControlPoint: UnitPoint(x: 0.5, y: 0), endControlPoint: UnitPoint(x: 0.2, y: 1))
    var animatableData: Double { get { t } set { t = newValue } }
    func path(in r: CGRect) -> Path { Path(CGRect(x: r.minX, y: r.minY, width: r.width * CGFloat(moved(t, 0, 560, Self.cut)), height: r.height)) }
}

// MARK: 排版

/// 封面裡的每一樣東西是什麼
private struct LidPart: LayoutValueKey {
    enum Kind: Equatable { case word, blank, star(Int), talk(Int), picks }
    static let defaultValue: Kind? = nil
}
/// 封面剛好放滿一個畫面：小圖那一排在分頁列上面露出來，剩下的高度都給商品；不夠大就再往字上疊一點。
/// cut＝第幾個是去背的（女裝去背的站得靠近字一點，沒去背的是一張印好的照片）
private struct LidPlan: Layout {
    let women: Bool, bar: CGFloat, cut: [Bool]
    private struct Plan { var high: CGFloat = 0, word = CGRect.zero, blank = CGRect.zero, stars: [Int: CGRect] = [:], talks: [Int: CGRect] = [:], picks = CGRect.zero }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? 390
        return CGSize(width: w, height: plan(w, subviews).high)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let p = plan(b.width, subviews)
        for v in subviews {
            guard let kind = v[LidPart.self] else { continue }
            let r: CGRect
            switch kind {
            case .word: r = p.word
            case .blank: r = p.blank
            case .star(let k): r = p.stars[k] ?? .zero
            case .talk(let k): r = p.talks[k] ?? .zero
            case .picks: r = p.picks
            }
            v.place(at: CGPoint(x: b.minX + r.minX, y: b.minY + r.minY), anchor: .topLeading, proposal: ProposedViewSize(width: r.width, height: r.height))
        }
    }
    private func plan(_ w: CGFloat, _ all: Subviews) -> Plan {
        let side: CGFloat = 20, end: CGFloat = 14, top: CGFloat = 112, inner = w - side * 2
        var p = Plan()
        p.word = CGRect(x: side - 2.5, y: top, width: inner + 5, height: (inner + 5) * 180 / 355)
        let under = p.word.maxY
        var talks: [Int: CGFloat] = [:], blank: CGFloat = 0, picks: CGFloat = 0
        for v in all {
            guard let kind = v[LidPart.self] else { continue }
            switch kind {
            case .blank: blank = v.sizeThatFits(ProposedViewSize(width: inner, height: nil)).height
            case .talk(let k): talks[k] = v.sizeThatFits(ProposedViewSize(width: women ? 126 : inner, height: nil)).height
            case .picks: picks = v.sizeThatFits(ProposedViewSize(width: w, height: nil)).height
            default: break
            }
        }
        guard let talk = talks.values.max() else {
            p.blank = CGRect(x: side, y: under, width: inner, height: blank)
            p.high = under + blank + end
            return p
        }
        let lap: CGFloat = women ? 150 : 84, said: CGFloat = women ? 0 : 8 + talk
        let left = bar - (under - lap + said + picks + end) + 16
        let more: CGFloat = women ? 0 : min(max(w * 0.73 - left, 0), 18), room = left + more
        let least = max(150, min(240, min(w * 0.62, room + picks - 8)))
        let stage = (women ? max(min(400, w * 1.1), min(w * 1.27, room)) : max(least, min(w * 0.88, room))).rounded()
        let y = under - lap - more, foot = y + stage + said
        for (k, own) in talks {
            let x = side + (women ? (cut.indices.contains(k) && cut[k] ? 92 : 136) : -8)
            p.stars[k] = CGRect(x: x, y: y, width: w - side + 8 - x, height: stage + (women ? 0 : talk - own))
            p.talks[k] = CGRect(x: side, y: (women ? y + stage : foot) - own, width: women ? 126 : inner, height: own)
        }
        p.picks = CGRect(x: 0, y: foot, width: w, height: picks)
        p.high = foot + picks + end
        return p
    }
}

// MARK: 長什麼樣

/// 紙上鏤空的字：洞的形狀塗上這一區的顏色，上面再蓋一層洞口的影子。客人換了顏色，字也跟著換
private struct CoverWord: View {
    let name: String, ink: Color, say: String
    var body: some View {
        ZStack {
            if let hole = Self.image("big-\(name)-in") { Image(uiImage: hole).renderingMode(.template).resizable().interpolation(.high).foregroundStyle(ink) }
            if let rim = Self.image("big-\(name)-up") { Image(uiImage: rim).resizable().interpolation(.high).opacity(0.72) }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(say).accessibilityAddTraits(.isHeader)
    }
    private static var kept: [String: UIImage] = [:]
    private static func image(_ name: String) -> UIImage? {
        if let had = kept[name] { return had }
        let i = UIImage(contentsOfFile: Pack.file("media/paper/\(name).webp").path)
        kept[name] = i
        return i
    }
}
/// 主角：去背的直接站在紙上（最大放到不會糊為止）；沒去背的是一張印好的照片，留一圈白邊
private struct StarPic: View {
    let g: Home.Star, women: Bool
    static func size(_ women: Bool) -> CGFloat { UIScreen.main.bounds.width * (women ? 1.2 : 0.95) }
    private func shade(_ a: Double) -> Color { Color(hex: "#341e13").opacity(a) }
    var body: some View {
        GeometryReader { box in
            Group {
                if let w = g.w, let h = g.h {
                    Pic(shot: g.shot, size: Self.size(women), fall: Fall(y: 1, r: 0.5, a: 0.16)).frame(maxWidth: CGFloat(w), maxHeight: CGFloat(h))
                        .shadow(color: shade(0.2), radius: 7, y: 10).zoomFrom("cover/\(g.id)")
                } else { print(box.size) }
            }
            .frame(width: box.size.width, height: box.size.height)
        }
    }
    private func print(_ s: CGSize) -> some View {
        let r = g.shot.ratio, wide = women ? min(s.width, (s.height - 90) * r) : min(s.width * 0.82, (s.height - 34) * r)
        return Pic(shot: g.shot, size: Self.size(women)).padding(7).frame(width: wide, height: wide / r)
            .background { RoundedRectangle(cornerRadius: 3, style: .continuous).fill(Color.paper).shadow(color: shade(0.16), radius: 0.5, y: 1).shadow(color: shade(0.16), radius: 9, y: 10) }
            .zoomFrom("cover/\(g.id)").offset(y: women ? 35 : 13)
    }
}
/// 主角旁邊的字：名字、一行規格、價格、按鈕。女裝的字站在左下角
private struct Talk: View {
    let g: Home.Star, women: Bool
    let run: () -> Void
    var body: some View {
        if women {
            VStack(alignment: .leading, spacing: 0) {
                Text(g.title).tracking(0.8).leaded(.thin, 22, 31).lineLimit(3)
                Clean(g.spec).leaded(13.5, 19).padding(.top, 2)
                Yen(g.price, 38, sign: 14, light: true).padding(.top, 10).padding(.bottom, 15)
                button
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                Text(g.title).tracking(0.3).leaded(.heavy, 25, 33).lineLimit(2)
                Clean(g.spec).leaded(14.5, 21).padding(.top, 2)
                HStack(alignment: .bottom, spacing: 12) { Yen(g.price, 46, sign: 14, light: false).padding(.top, 18).padding(.bottom, 7); Spacer(minLength: 0); button }
            }
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private var button: some View { Button(action: run) { Text(g.label).padding(.horizontal, women ? 0 : 2) }.buttonStyle(ZoButton(kind: .ink, tall: true)).fixedSize() }
}
