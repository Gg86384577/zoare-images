import SwiftUI

/// 價格：小小的 NT$ 貼在數字的左上角（網頁版的 .pr）。
/// 旁邊的字通常要對齊 NT$ 的底線，所以對外說的底線是 NT$ 那一條；foot＝要對齊數字的底線
struct Yen: View {
    private let n: Int, own: Bool?, foot: Bool, gap: CGFloat
    @Environment(\.light) private var light
    @ScaledMetric private var size: CGFloat
    @ScaledMetric private var sign: CGFloat
    init(_ n: Int, _ size: CGFloat, sign: CGFloat = 12, light: Bool? = nil, foot: Bool = false, gap: CGFloat = 3) {
        self.n = n
        self.foot = foot
        self.gap = gap
        own = light
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        _sign = ScaledMetric(wrappedValue: sign, relativeTo: .body)
    }
    var body: some View {
        let thin = own ?? light, low = sign * 0.834, base = size * (thin ? 0.7955 : 0.7635), line = foot ? base : low
        YenRow(low: low, base: base, tall: size * 0.76, gap: gap) {
            Text("NT$").font(.custom("ZOSlim-Bold", fixedSize: sign))
            Text(comma(n)).font(.custom(thin ? "ZOPlay-Medium" : "ZOFat-Regular", fixedSize: size)).tracking(thin ? -0.5 : size * -0.012).contentTransition(.numericText(value: Double(n)))
        }
        .lineLimit(1)
        .alignmentGuide(.firstTextBaseline) { _ in line }.alignmentGuide(.lastTextBaseline) { _ in line }
        .accessibilityElement(children: .ignore).accessibilityLabel(nt(n))
    }
    /// 長的數字縮小一點，才不會把旁邊擠掉（跟網頁版 core/print.js 同一個算法）：1,164 是 0.87 倍、14,976 是 0.72 倍
    static func k(_ n: Int) -> CGFloat {
        let long = comma(n).reduce(CGFloat(0)) { $0 + ($1 == "," ? 0.45 : 1) }
        return long > 3.6 ? max(0.56, 3.9 / long) : 1
    }
}
/// low＝NT$ 的底線、base＝數字的底線，都從上緣往下量
private struct YenRow: Layout {
    let low: CGFloat, base: CGFloat, tall: CGFloat, gap: CGFloat
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: subviews.reduce(gap) { $0 + $1.sizeThatFits(.unspecified).width }, height: tall)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = b.minX
        for (i, v) in subviews.enumerated() {
            let d = v.dimensions(in: .unspecified)
            v.place(at: CGPoint(x: x, y: b.minY + (i == 0 ? low : base) - d[.firstTextBaseline]), anchor: .topLeading, proposal: .unspecified)
            x += d.width + gap
        }
    }
}
