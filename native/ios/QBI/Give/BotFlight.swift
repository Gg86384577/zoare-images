import SwiftUI

/// 正在飛去做事的 bot：從方案上的位子，飛進下面那一格
struct Hop: Identifiable, Equatable { let id = UUID(); var face: Face, from: CGRect, to: String, wait: Double }

struct BotFlights: View {
    @Environment(Desk.self) private var desk
    var body: some View {
        GeometryReader { g in
            let at = g.frame(in: .global).origin
            ForEach(desk.hops) { h in
                Flying(h: h, from: CGPoint(x: h.from.midX - at.x, y: h.from.midY - at.y), to: CGPoint(x: g.size.width * Self.seat(h.to), y: g.size.height - 56)) { desk.hops.removeAll { $0.id == h.id } }
            }
        }
        .ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    }
    /// 那一格在下面那排的哪裡（0 最左、1 最右）。iOS 17 的「交代」排在中間，後面兩格就往右一格
    static func seat(_ tab: String) -> CGFloat {
        if #available(iOS 18, *) { return tab == "tree" ? 0.5 : 0.69 }
        return tab == "tree" ? 0.7 : 0.9
    }
}
private struct Flying: View {
    let h: Hop, from: CGPoint, to: CGPoint
    let done: () -> Void
    @State private var t = 0.0
    @State private var up = false
    var body: some View {
        ZStack {
            if up { BotFace(h.face.with("work"), size: max(34, h.from.width)).modifier(Curve(t: t, from: from, to: to)) }
        }
        .task {
            try? await Task.sleep(for: .milliseconds(h.wait))
            up = true
            withAnimation(.timingCurve(0.45, 0, 0.7, 0.9, duration: 0.56)) { t = 1 }
            try? await Task.sleep(for: .milliseconds(620))
            done()
        }
        .sensoryFeedback(.impact(weight: .light), trigger: up)
    }
}
/// 先往上拋一點再落下去，愈飛愈小
private struct Curve: ViewModifier, Animatable {
    var t: Double
    let from: CGPoint, to: CGPoint
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View {
        let x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t * t - 64 * sin(t * .pi)
        content.scaleEffect(1 - 0.55 * t).opacity(t > 0.94 ? 0 : 1).position(x: x, y: y)
    }
}
