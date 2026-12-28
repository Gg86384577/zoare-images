import SwiftUI

extension View {
    /// 玻璃：iOS 26 用系統的 Liquid Glass，比較舊的手機用毛玻璃。
    /// tint＝牛奶白，先鋪一層再上玻璃（跟網頁版一樣）：系統的玻璃遇到很深的照片會自己變灰、字變白，鋪了就不會。上面的字要指定顏色
    @ViewBuilder func glass<S: Shape>(_ shape: S, tint: Color? = nil, tap: Bool = false) -> some View {
        if #available(iOS 26, *) { background { if let tint { shape.fill(tint) } }.glassEffect(.regular.tint(tint).interactive(tap), in: shape) }
        else {
            background { ZStack { shape.fill(.ultraThinMaterial); if let tint { shape.fill(tint.opacity(0.7)) } } }
                .overlay { shape.stroke(.white.opacity(0.6), lineWidth: 0.7) }
                .shadow(color: .ink.opacity(0.12), radius: 14, y: 6)
        }
    }
    /// 貼在最下面的購買單：一片白白的玻璃，上面兩個圓角。頁面的字捲到底下不會透上來跟它疊在一起
    /// float＝它自己就是一張浮著的玻璃卡（購物車的合計），底下不再墊一層
    @ViewBuilder func dock<C: View>(float: Bool = false, @ViewBuilder _ bar: () -> C) -> some View {
        if !float { safeAreaInset(edge: .bottom, spacing: 0) { bar().background { Slab() }.modifier(Deck()) } }
        else if #available(iOS 26, *) { safeAreaBar(edge: .bottom, spacing: 0) { bar().modifier(Deck()) } }
        else { safeAreaInset(edge: .bottom, spacing: 0) { bar().modifier(Deck()) } }
    }
    /// 這一塊下面都是要按的：跳出來的那句話停在它上面
    func deck() -> some View { modifier(Deck()) }
    /// 最上面那一條：還沒往下滑的時候什麼都不蓋（色塊一路滿到螢幕頂），滑了才鋪一片白白的玻璃，字從底下過去不會跟 logo、標題疊在一起
    func crispTop() -> some View { modifier(CrispTop()) }
    /// 照片從這張卡片長大成下一頁（iOS 18 以上；舊的就是一般的推進來）
    @ViewBuilder func zoomFrom(_ id: String?) -> some View { modifier(ZoomFrom(id: id)) }
    @ViewBuilder func zoomTo(_ id: String?) -> some View { modifier(ZoomTo(id: id)) }
    /// 往下滑的時候分頁列縮起來（iOS 26）。spot＝人在哪一個分頁、是不是第一頁：換了就先攤開
    func shyTabs(_ spot: String) -> some View { modifier(ShyTabs(spot: spot)) }
}

/// 縮起來的分頁列只有「往回滑」才會自己攤開。下完單退回購物車那種短短一頁沒有東西可以滑，會一直剩一顆小圓圈，看不到別的分頁：
/// 所以換分頁、退回第一頁的時候叫它不要縮一下子，它就攤開了
private struct ShyTabs: ViewModifier {
    let spot: String
    @State private var wide = true
    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.tabBarMinimizeBehavior(wide ? .never : .onScrollDown)
                .task(id: spot) { wide = true; try? await Task.sleep(for: .milliseconds(700)); if !Task.isCancelled { wide = false } }
        } else { content }
    }
}

/// 這一頁下面那條按鈕的上緣在螢幕的哪裡：跳出來的那句話停在它上面，不會蓋住要按的東西（ToastView 看的）
private struct Deck: ViewModifier {
    @Environment(Shell.self) private var shell
    @State private var id = UUID()
    @State private var top: CGFloat = 0
    @State private var seen = false
    func body(content: Content) -> some View {
        content.onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { y in top = y; if seen { shell.decks[id] = y } }
            .onAppear { seen = true; if top > 0 { shell.decks[id] = top } }
            .onDisappear { seen = false; shell.decks[id] = nil }
    }
}
/// 購買單底下那片玻璃
private struct Slab: View {
    private let shape = UnevenRoundedRectangle(topLeadingRadius: 26, topTrailingRadius: 26, style: .continuous)
    var body: some View { shape.fill(Color.back.opacity(0.62)).glass(shape).ignoresSafeArea(edges: .bottom) }
}
/// 黏在最上面那一條的底：一樣是白白的玻璃，往上一路蓋到螢幕頂。up＝它上面還有多高（狀態列、標題列）；line＝底下畫一條細線
struct TopSlab: View {
    var up: CGFloat, line = true
    var body: some View {
        Rectangle().fill(.ultraThinMaterial).overlay { Color.back.opacity(0.7) }
            .overlay(alignment: .bottom) { if line { Rectangle().fill(Color.ink.opacity(0.07)).frame(height: 1) } }
            .padding(.top, -up).accessibilityHidden(true)
    }
}

/// iOS 26 的標題列本身是透明的，要自己鋪；舊的手機系統會鋪
private struct CrispTop: ViewModifier {
    @State private var up: CGFloat = 0
    @State private var on = false
    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.scrollEdgeEffectHidden(true, for: .top)
                .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 6 } action: { _, v in on = v }
                .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { up = $0 }
                .overlay(alignment: .top) { TopSlab(up: up).frame(height: 0).opacity(on ? 1 : 0).animation(.easeOut(duration: 0.18), value: on).allowsHitTesting(false) }
        } else { content }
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
