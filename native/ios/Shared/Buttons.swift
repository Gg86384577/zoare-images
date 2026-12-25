import SwiftUI

/// 按鈕只有這幾種。一個畫面只有一顆 .ink（黑底白字）
struct ZoButton: ButtonStyle {
    enum Kind { case ink, soft, ghost, line, stamp }          // stamp：紅的，真的要刪掉才用
    var kind: Kind, tall = false, wide = false
    var back: Color? = nil                                    // 放在灰色格子裡的時候，淡灰那顆改成白底
    @Environment(\.isEnabled) private var on

    func makeBody(configuration c: Configuration) -> some View {
        c.label
            .font(tall ? .body.weight(.bold) : .subheadline.weight(.bold))
            .lineLimit(1).minimumScaleFactor(0.8)
            .padding(.horizontal, tall ? 22 : 18)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: tall ? 54 : 44)
            .foregroundStyle(!on ? Color.ink2 : kind == .ink || kind == .stamp ? .paper : .ink)
            .background { shape.fill(on || kind == .ghost ? fill : .shelf2) }          // 還不能按：實心的灰，字照樣看得清楚（寫的是還差什麼）
            .overlay { if kind == .ghost { shape.stroke(Color.hair2, lineWidth: 1) } }
            .contentShape(shape)
            .scaleEffect(c.isPressed ? 0.965 : 1)
            .animation(.slap, value: c.isPressed)
            .sensoryFeedback(.impact(weight: .light), trigger: c.isPressed) { _, down in down }
    }
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: tall ? 16 : Round.button, style: .continuous) }
    private var fill: Color { switch kind { case .ink: .ink; case .soft: back ?? .shelf; case .ghost: .clear; case .line: .line; case .stamp: .stamp } }
}
extension ButtonStyle where Self == ZoButton {
    static var ink: ZoButton { .init(kind: .ink) }
    static var inkTall: ZoButton { .init(kind: .ink, tall: true, wide: true) }
    static var soft: ZoButton { .init(kind: .soft) }
    static var ghost: ZoButton { .init(kind: .ghost) }
    static var softWide: ZoButton { .init(kind: .soft, wide: true) }
}

/// 整張卡片都能按：按下去縮一點點
struct CardPress: ButtonStyle {
    func makeBody(configuration c: Configuration) -> some View {
        c.label.contentShape(Rectangle()).scaleEffect(c.isPressed ? 0.97 : 1).animation(.slap, value: c.isPressed)
    }
}
extension ButtonStyle where Self == CardPress { static var card: CardPress { .init() } }

/// 選項：一顆一顆的膠囊，選到的是黑的
struct Chip: View {
    var text: String, icon: String? = nil, on = false, more = false
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 5) {
                if let icon { Image(systemName: icon).imageScale(.small) }
                Text(text).lineLimit(1)
                if more { Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold)) }
            }
            .font(.subheadline.weight(.semibold)).padding(.horizontal, 15).frame(minHeight: 40)
            .foregroundStyle(on ? Color.paper : .ink)
            .background { Capsule().fill(on ? Color.ink : .shelf) }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.card)
        .accessibilityAddTraits(on ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: on)
    }
}

/// 加減數量：照訂購單位跳。長按會一直加
struct Counter: View {
    let n: Int, unit: String, minus: Bool, plus: Bool
    var tall: CGFloat = 54
    let change: (Int) -> Void        // -1｜+1
    var body: some View {
        HStack(spacing: 0) {
            side("minus", minus, "少一組") { change(-1) }
            Text("\(n)").font(.fat(22)).contentTransition(.numericText(value: Double(n))).frame(minWidth: 40).animation(.slap, value: n)
            side("plus", plus, "多一組") { change(1) }
        }
        .frame(height: tall)
        .background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.shelf) }
        .sensoryFeedback(.selection, trigger: n)
        .accessibilityElement(children: .ignore).accessibilityLabel("數量").accessibilityValue("\(n) \(unit)")
        .accessibilityAdjustableAction { d in if d == .increment, plus { change(1) } else if d == .decrement, minus { change(-1) } }
    }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) { Image(systemName: icon).font(.system(size: 16, weight: .bold)).frame(width: 46, height: tall).contentShape(Rectangle()) }
            .buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel(say)
    }
}
