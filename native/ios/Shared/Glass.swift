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
    /// 貼在最下面的購買單：一片白白的玻璃，上面兩個圓角。頁面的字捲到底下不會透上來跟它疊在一起
    /// float＝它自己就是一張浮著的玻璃卡（購物車的合計），底下不再墊一層
    @ViewBuilder func dock<C: View>(float: Bool = false, @ViewBuilder _ bar: () -> C) -> some View {
        if !float { safeAreaInset(edge: .bottom, spacing: 0) { bar().background { Slab() } } }
        else if #available(iOS 26, *) { safeAreaBar(edge: .bottom, spacing: 0, content: bar) }
        else { safeAreaInset(edge: .bottom, spacing: 0, content: bar) }
    }
    /// 最上面那一條：字從底下捲過去的時候蓋乾淨（iOS 26 本來會透出來，跟 logo、標題疊在一起）
    @ViewBuilder func crispTop() -> some View { if #available(iOS 26, *) { scrollEdgeEffectStyle(.hard, for: .top) } else { self } }
    /// 照片從這張卡片長大成下一頁（iOS 18 以上；舊的就是一般的推進來）
    @ViewBuilder func zoomFrom(_ id: String?) -> some View { modifier(ZoomFrom(id: id)) }
    @ViewBuilder func zoomTo(_ id: String?) -> some View { modifier(ZoomTo(id: id)) }
    /// 往下滑的時候分頁列縮起來（iOS 26）
    @ViewBuilder func shyTabs() -> some View { if #available(iOS 26, *) { tabBarMinimizeBehavior(.onScrollDown) } else { self } }
}

/// 購買單底下那片玻璃
private struct Slab: View {
    private let shape = UnevenRoundedRectangle(topLeadingRadius: 26, topTrailingRadius: 26, style: .continuous)
    var body: some View { shape.fill(Color.paper.opacity(0.62)).glass(shape).ignoresSafeArea(edges: .bottom) }
}
/// 黏在最上面那一條的底：一樣是白白的玻璃，往上一路蓋到螢幕頂。up＝它上面還有多高（狀態列、標題列）；line＝底下畫一條細線
struct TopSlab: View {
    var up: CGFloat, line = true
    var body: some View {
        Rectangle().fill(.ultraThinMaterial).overlay { Color.paper.opacity(0.7) }
            .overlay(alignment: .bottom) { if line { Rectangle().fill(Color.ink.opacity(0.07)).frame(height: 1) } }
            .padding(.top, -up).accessibilityHidden(true)
    }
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
