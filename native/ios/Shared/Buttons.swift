import SwiftUI

/// 按鈕只有這幾種。一個畫面只有一顆 .ink（黑底白字）
struct ZoButton: ButtonStyle {
    enum Kind { case ink, soft, ghost, line, stamp }          // stamp：紅的，真的要刪掉才用
    var kind: Kind, tall = false, wide = false
    var back: Color? = nil                                    // 放在灰色格子裡的時候，淡灰那顆改成白底
    var least: CGFloat? = nil                                 // 最少多寬（浮在下面那一條裡的）
    var small = false                                         // 字小一點、窄一點（訂單卡片上那一顆）
    var edge: CGFloat? = nil                                  // 左右自己留多少（浮在下面那一條裡、旁邊還有一顆大的）
    @Environment(\.isEnabled) private var on
    @ScaledMetric(relativeTo: .subheadline) private var word: CGFloat = 14

    func makeBody(configuration c: Configuration) -> some View {
        c.label
            .font(small ? Font.system(size: word, weight: .bold) : (!tall ? Font.subheadline : Here.mall ? Font.callout : Font.body).weight(.bold))
            .lineLimit(1).minimumScaleFactor(0.8)
            .padding(.horizontal, edge ?? (small ? 16 : tall ? (Here.mall ? 24 : 22) : 18))
            .frame(minWidth: least, maxWidth: wide ? .infinity : nil, minHeight: tall ? (Here.mall ? 52 : 54) : 44)
            .foregroundStyle(!on ? (Here.mall ? Color.ink3 : .ink2) : kind == .ink || kind == .stamp ? .paper : .ink)
            .background { shape.fill(on || kind == .ghost ? fill : Here.mall ? Color.ink.opacity(0.055) : .shelf2) }          // 還不能按：淡淡的灰，字照樣看得清楚（寫的是還差什麼）
            .overlay { if kind == .ghost { shape.stroke(Color.hair2, lineWidth: 1) } }
            .contentShape(shape)
            .scaleEffect(c.isPressed ? 0.965 : 1)
            .animation(.slap, value: c.isPressed)
            .sensoryFeedback(.impact(weight: .light), trigger: c.isPressed) { _, down in down }
    }
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: tall ? Round.tall : Round.button, style: .continuous) }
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
    var deep: CGFloat = 0.97
    func makeBody(configuration c: Configuration) -> some View {
        c.label.contentShape(Rectangle()).scaleEffect(c.isPressed ? deep : 1).animation(.slap, value: c.isPressed)
    }
}
extension ButtonStyle where Self == CardPress { static var card: CardPress { .init() } }

/// 選項：一顆一顆的膠囊，選到的是黑的
struct Chip: View {
    var text: String, icon: String? = nil, on = false, more = false
    var tiny = ""          // 名字後面小一點的字（運費、手續費）
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 5) {
                if let icon { Image(systemName: icon).imageScale(.small) }
                Text(text).lineLimit(1)
                if !tiny.isEmpty { Text(tiny).plain(12, .semibold).monospacedDigit().lineLimit(1) }
                if more { Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold)) }
            }
            .modifier(ChipWord(on: on)).padding(.horizontal, Here.mall ? 14 : 15).frame(minHeight: Here.mall ? 34 : 40)
            .foregroundStyle(on ? Color.paper : .ink)
            .background { Capsule().fill(on ? Color.ink : .shelf) }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.card)
        .accessibilityAddTraits(on ? .isSelected : [])
        .sensoryFeedback(.selection, trigger: on)
    }
}

/// 選項上的字：商城小一點（14），選到的粗一點
private struct ChipWord: ViewModifier {
    let on: Bool
    func body(content: Content) -> some View { if Here.mall { content.plain(14, on ? .bold : .semibold) } else { content.font(.subheadline.weight(.semibold)) } }
}

/// 加減數量：照訂購單位跳。長按會一直加
struct Counter: View {
    let n: Int, unit: String, minus: Bool, plus: Bool
    var tall: CGFloat = Here.mall ? 52 : 54, each = "組", of = "", back = Color.shelf          // each＝一次加減的是什麼、of＝哪一樣（一頁有好幾個的時候，旁白才知道在講誰）
    let change: (Int) -> Void        // -1｜+1
    var body: some View {
        HStack(spacing: 0) {
            side("minus", minus, "少一\(each)") { change(-1) }
            Text("\(n)").fat(!Here.mall ? 22 : tall > 48 ? 24 : 21).contentTransition(.numericText(value: Double(n))).frame(minWidth: Here.mall && tall < 48 ? 34 : 40).animation(.slap, value: n)
            side("plus", plus, "多一\(each)") { change(1) }
        }
        .frame(height: tall)
        .background { RoundedRectangle(cornerRadius: Round.tall, style: .continuous).fill(back) }
        .sensoryFeedback(.selection, trigger: n)
        .accessibilityElement(children: .ignore).accessibilityLabel(of.isEmpty ? "數量" : "\(of)，數量").accessibilityValue("\(n) \(unit)")
        .accessibilityAdjustableAction { d in if d == .increment, plus { change(1) } else if d == .decrement, minus { change(-1) } }
    }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) { Image(systemName: icon).font(.system(size: Here.mall ? 15 : 16, weight: Here.mall ? .medium : .bold)).frame(width: Here.mall ? 44 : 46, height: tall).contentShape(Rectangle()) }
            .buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel(say)
    }
}

/// 「進去挑 >」這種放在橫幅裡的字
struct GoText: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View { HStack(spacing: 4) { Text(text); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.subheadline.weight(.bold)) }
}
/// 有箭頭的一列（狀態、會員、說明）
struct GoRow: View {
    let text: String
    var dot: Color?
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 10) {
                if let dot { Circle().fill(dot).frame(width: 10, height: 10) }
                Text(text).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                Spacer(minLength: 6)
                Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2)
            }
            .padding(.horizontal, 15).padding(.vertical, 14)
            .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }
        }
        .buttonStyle(.card)
    }
}

/// 開關：按下去先動；做不到的會自己彈回去。change 回傳最後是開還是關
struct Flip: View {
    let label: String, on: Bool
    let change: (Bool) async -> Bool
    @State private var now: Bool?
    var body: some View {
        Toggle(label, isOn: Binding(get: { now ?? on }, set: { v in now = v; Task { if await change(v) != v { withAnimation { now = nil } } } }))
            .labelsHidden().tint(.ink).onChange(of: on) { now = nil }.sensoryFeedback(.selection, trigger: now)
    }
}
