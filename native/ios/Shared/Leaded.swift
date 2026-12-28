import SwiftUI

// 字照網頁版的行高排。商城的標題、說明小字都從這裡拿；QBI bot 照它原來的樣子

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
/// 一段的標題：商城 23 點、一行 29.9；在女裝那一區細一點
private struct Topic: ViewModifier {
    @Environment(\.light) private var light
    func body(content: Content) -> some View {
        if Here.mall { content.tracking(light ? 0.8 : 0.23).leaded(light ? .thin : .song, 23, 29.9) } else { content.ming(23) }
    }
}
extension View {
    /// 一段的標題
    func topic() -> some View { modifier(Topic()) }
    /// 標題下面那句說明、一塊裡面的小字
    func remark() -> some View { modifier(Remark()) }
}
private struct Remark: ViewModifier {
    @Environment(\.faint) private var faint
    func body(content: Content) -> some View { if Here.mall { content.leaded(13, 18.85).foregroundStyle(faint) } else { content.font(.note).foregroundStyle(Color.ink2) } }
}
/// 說明小字的顏色：跳出來的面板是白白的玻璃，字深一點（跟網頁版一樣）
private struct FaintKey: EnvironmentKey { static let defaultValue = Color.ink2 }
extension EnvironmentValues { var faint: Color { get { self[FaintKey.self] } set { self[FaintKey.self] = newValue } } }
