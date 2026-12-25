import SwiftUI

extension View {
    /// 玻璃：iOS 26 用系統的 Liquid Glass，比較舊的手機用毛玻璃
    @ViewBuilder func glass<S: Shape>(_ shape: S, tint: Color? = nil, tap: Bool = false) -> some View {
        if #available(iOS 26, *) { glassEffect(.regular.tint(tint).interactive(tap), in: shape) }
        else {
            background { ZStack { shape.fill(.ultraThinMaterial); if let tint { shape.fill(tint.opacity(0.7)) } } }
                .overlay { shape.stroke(.white.opacity(0.6), lineWidth: 0.7) }
                .shadow(color: .ink.opacity(0.12), radius: 14, y: 6)
        }
    }
    /// 貼在最下面的一條（購買單）：iOS 26 讓底下的東西慢慢糊掉，舊的用毛玻璃
    /// float＝它自己就是一張浮著的玻璃卡（購物車的合計），底下不再墊一層
    @ViewBuilder func dock<C: View>(float: Bool = false, @ViewBuilder _ bar: () -> C) -> some View {
        if #available(iOS 26, *) { safeAreaBar(edge: .bottom, spacing: 0, content: bar) }
        else if float { safeAreaInset(edge: .bottom, spacing: 0, content: bar) }
        else { safeAreaInset(edge: .bottom, spacing: 0) { bar().background(.ultraThinMaterial) } }
    }
    /// 照片從這張卡片長大成下一頁（iOS 18 以上；舊的就是一般的推進來）
    @ViewBuilder func zoomFrom(_ id: String?) -> some View { modifier(ZoomFrom(id: id)) }
    @ViewBuilder func zoomTo(_ id: String?) -> some View { modifier(ZoomTo(id: id)) }
    /// 往下滑的時候分頁列縮起來（iOS 26）
    @ViewBuilder func shyTabs() -> some View { if #available(iOS 26, *) { tabBarMinimizeBehavior(.onScrollDown) } else { self } }
}

private struct ZoomKey: EnvironmentKey { static let defaultValue: Namespace.ID? = nil }
extension EnvironmentValues { var zoom: Namespace.ID? { get { self[ZoomKey.self] } set { self[ZoomKey.self] = newValue } } }

private struct ZoomFrom: ViewModifier {
    let id: String?
    @Environment(\.zoom) private var space
    func body(content: Content) -> some View {
        if #available(iOS 18, *), let id, let space { content.matchedTransitionSource(id: id, in: space) } else { content }
    }
}
private struct ZoomTo: ViewModifier {
    let id: String?
    @Environment(\.zoom) private var space
    func body(content: Content) -> some View {
        if #available(iOS 18, *), let id, let space { content.navigationTransition(.zoom(sourceID: id, in: space)) } else { content }
    }
}
