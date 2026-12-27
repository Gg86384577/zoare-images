import SwiftUI

// 滑到哪裡，那一段才輕輕浮上來（每一區只在第一次看的時候演一次）；還有照網頁版行高排的字、貼在數字左上角的 NT$。
// 快慢照 app/js/shop/home-move.js，尺寸照 app/css/home.css，安卓版是 ui/shop/HomeParts.kt 的前半段。
// 做法：一塊滑到了，t 從 0 毫秒直直走到 1500 毫秒；裡面每一樣東西自己知道第幾毫秒開始、走多久、怎麼個快慢（moved）。

/// 快慢
enum Ease {
    private static func curve(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> UnitCurve { .bezier(startControlPoint: UnitPoint(x: a, y: b), endControlPoint: UnitPoint(x: c, y: d)) }
    static let out = curve(0.22, 1, 0.36, 1)          // 浮上來
    static let drop = curve(0.3, 0.7, 0.3, 1)         // 放下來
    static let fill = curve(0.3, 0, 0.15, 1)          // 進度條長出來
    static let roll = curve(0.5, 0, 0.15, 1)          // 紙展開
    static let flee = curve(0.4, 0, 0.9, 0.6)         // 滑走
    /// t 走到這裡：每一樣都放好了
    static let done = 9999.0
}
/// 從第 at 毫秒開始、走 ms 毫秒的一段，現在走到幾成
func moved(_ t: Double, _ at: Double, _ ms: Double, _ how: UnitCurve = Ease.out) -> Double {
    let p = (t - at) / ms
    return p <= 0 ? 0 : p >= 1 ? 1 : how.value(at: p)
}
/// 兩個數字中間的第 p 成
func between(_ a: Double, _ b: Double, _ p: Double) -> Double { a + (b - a) * p }

/// 一張紙上「滑到才出現」的規則。on＝這一區第一次看；still＝手機設了減少動態、或開著旁白（還沒出現的旁白找不到）；line＝一塊的上緣到螢幕的這裡就算滑到了；done＝演過的，滑回來不重演
@MainActor final class Show {
    let on: Bool, still: Bool, line: CGFloat
    var done: Set<String> = []
    init(on: Bool, still: Bool, line: CGFloat) { self.on = on && !still; self.still = still; self.line = line }
}
/// 一塊滑到了才出現。裡面拿到的 t 是從出現開始走了幾毫秒；演過的一開始就是放好的樣子
struct Come<C: View>: View {
    private let key: String, show: Show
    private let content: (Double) -> C
    @State private var t: Double
    init(_ key: String, _ show: Show, again: Bool = false, @ViewBuilder content: @escaping (Double) -> C) {
        self.key = key
        self.show = show
        self.content = content
        let play = (show.on || (again && !show.still)) && !show.done.contains(key)
        _t = State(initialValue: play ? 0 : Ease.done)
    }
    var body: some View {
        let line = show.line
        content(t).onGeometryChange(for: Bool.self) { $0.frame(in: .global).minY < line } action: { here in if here, t == 0 { start() } }
    }
    private func start() { show.done.insert(key); withAnimation(.linear(duration: 1.5)) { t = 1500 } }
}

/// 輕輕浮上來
struct Rising: ViewModifier, Animatable {
    var t: Double
    var at: Double = 0, y: CGFloat = 14, ms: Double = 420
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View { content.offset(y: (1 - moved(t, at, ms)) * y).opacity(moved(t, at, ms)) }
}
/// 從上面放到紙上，壓一下
struct Dropping: ViewModifier, Animatable {
    var t: Double
    var at: Double = 0
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View {
        let p = moved(t, at, 440, Ease.drop), one = p < 0.64, q = one ? p / 0.64 : (p - 0.64) / 0.36
        content.scaleEffect(one ? between(1.06, 0.992, q) : between(0.992, 1, q)).offset(y: one ? between(-16, 1.5, q) : between(1.5, 0, q)).opacity(one ? q : 1)
    }
}
extension View {
    func rising(_ t: Double, at: Double = 0, y: CGFloat = 14, ms: Double = 420) -> some View { modifier(Rising(t: t, at: at, y: y, ms: ms)) }
    func dropping(_ t: Double, at: Double = 0) -> some View { modifier(Dropping(t: t, at: at)) }
}

// MARK: 字

/// 字照網頁版排：幾點、一行多高（多出來的上下各分一半，跟瀏覽器一樣）。跟著手機的「文字大小」一起放大
struct Leaded: ViewModifier {
    enum Kind { case word(Font.Weight), song, thin, heavy, play, fat }   // 手機本來的字、明體、細明體、最粗的明體（封面的品名）、女裝的數字、粗胖的數字
    let kind: Kind
    @ScaledMetric private var size: CGFloat
    @ScaledMetric private var tall: CGFloat
    init(_ kind: Kind, _ size: CGFloat, _ tall: CGFloat) {
        self.kind = kind
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        _tall = ScaledMetric(wrappedValue: tall, relativeTo: .body)
    }
    func body(content: Content) -> some View {
        let extra = tall - size * own
        content.font(font).lineSpacing(max(0, extra)).padding(.vertical, extra / 2)
    }
    private var font: Font {
        switch kind {
        case .word(let w): .system(size: size, weight: w)
        case .song: .custom("ZOSong-Bold", fixedSize: size)
        case .thin: .custom("ZOSong-Medium", fixedSize: size)
        case .heavy: .custom("ZOMing-Black", fixedSize: size)
        case .play: .custom("ZOPlay-Medium", fixedSize: size)
        case .fat: .custom("ZOFat-Regular", fixedSize: size)
        }
    }
    /// 這個字自己的一行有多高（字級的幾倍）
    private var own: CGFloat { switch kind { case .word: 1.193; case .song, .thin, .heavy: 1.437; case .play: 1.333; case .fat: 1.349 } }
}
extension View {
    /// 小字平常是 500 的粗細
    func leaded(_ size: CGFloat, _ tall: CGFloat, _ weight: Font.Weight = .medium) -> some View { modifier(Leaded(.word(weight), size, tall)) }
    func leaded(_ kind: Leaded.Kind, _ size: CGFloat, _ tall: CGFloat) -> some View { modifier(Leaded(kind, size, tall)) }
}

/// 價格：小小的 NT$ 貼在數字的左上角（網頁版的 .pr）。旁邊的字要對齊 NT$ 的底線，所以對外說的底線是 NT$ 那一條
struct Yen: View {
    private let n: Int, own: Bool?
    @Environment(\.light) private var light
    @ScaledMetric private var size: CGFloat
    @ScaledMetric private var sign: CGFloat
    init(_ n: Int, _ size: CGFloat, sign: CGFloat = 12, light: Bool? = nil) {
        self.n = n
        own = light
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        _sign = ScaledMetric(wrappedValue: sign, relativeTo: .body)
    }
    var body: some View {
        let thin = own ?? light, low = sign * 0.834
        YenRow(low: low, base: size * (thin ? 0.7955 : 0.7635), tall: size * 0.76) {
            Text("NT$").font(.custom("ZOSlim-Bold", fixedSize: sign))
            Text(comma(n)).font(.custom(thin ? "ZOPlay-Medium" : "ZOFat-Regular", fixedSize: size)).tracking(thin ? -0.5 : size * -0.012)
        }
        .lineLimit(1)
        .alignmentGuide(.firstTextBaseline) { _ in low }.alignmentGuide(.lastTextBaseline) { _ in low }
        .accessibilityElement(children: .ignore).accessibilityLabel(nt(n))
    }
}
/// low＝NT$ 的底線、base＝數字的底線，都從上緣往下量
private struct YenRow: Layout {
    let low: CGFloat, base: CGFloat, tall: CGFloat
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: subviews.reduce(3) { $0 + $1.sizeThatFits(.unspecified).width }, height: tall)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX
        for (i, v) in subviews.enumerated() {
            let d = v.dimensions(in: .unspecified)
            v.place(at: CGPoint(x: x, y: b.minY + (i == 0 ? low : base) - d[.firstTextBaseline]), anchor: .topLeading, proposal: .unspecified)
            x += d.width + 3
        }
    }
}
/// 花體數字上下有空：高度只算到數字的頭頂（cap）和底線下面 under
struct Sits: Layout {
    var cap: CGFloat, under: CGFloat = 0
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: subviews.first?.sizeThatFits(.unspecified).width ?? 0, height: cap + under)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let v = subviews.first else { return }
        v.place(at: CGPoint(x: b.minX, y: b.minY + cap - v.dimensions(in: .unspecified)[.firstTextBaseline]), anchor: .topLeading, proposal: .unspecified)
    }
}
/// 並排的幾欄，照 parts 的比例分寬度，一樣高
struct Shares: Layout {
    var parts: [CGFloat], gap: CGFloat = 0
    private func wide(_ i: Int, _ w: CGFloat) -> CGFloat { Swift.max(0, w - gap * CGFloat(parts.count - 1)) * parts[Swift.min(i, parts.count - 1)] / parts.reduce(0, +) }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? 320
        return CGSize(width: w, height: subviews.enumerated().map { $1.sizeThatFits(ProposedViewSize(width: wide($0, w), height: nil)).height }.max() ?? 0)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX
        for (i, v) in subviews.enumerated() {
            let w = wide(i, b.width)
            v.place(at: CGPoint(x: x, y: b.minY), anchor: .topLeading, proposal: ProposedViewSize(width: w, height: b.height))
            x += w + gap
        }
    }
}
