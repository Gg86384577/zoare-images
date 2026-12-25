import SwiftUI

/// 在空中的 bot：從 from 出發，飛到下面那排的某一格（tab），或跳到畫面上的另一個位子（spot，Desk.spots 記著它在哪）
struct Hop: Identifiable, Equatable {
    enum Goal: Equatable { case tab(String), spot(String) }
    let id = UUID()
    var face: Face, from: CGRect, to: Goal, wait: Double
    var bot = ""                                // 是誰（落地之前，它的新位子先空著）
}

struct BotFlights: View {
    @Environment(Desk.self) private var desk
    var body: some View {
        GeometryReader { g in
            let at = g.frame(in: .global).origin
            ForEach(desk.hops) { h in
                switch h.to {
                case .tab(let t): Flying(h: h, from: CGPoint(x: h.from.midX - at.x, y: h.from.midY - at.y), to: CGPoint(x: g.size.width * Self.seat(t), y: g.size.height - 56)) { desk.landed(h) }
                case .spot(let key): Leaping(h: h, base: at, goal: { desk.spots.place(key) ?? h.from }) { desk.landed(h) }
                }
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

// MARK: 飛進下面那排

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

// MARK: 從架子跳到格子、做完跳回來

/// 先在原地站好，輪到它了：蹲一下、跳起來、落在新的位子。那個位子在動（剛排好、你在捲）也跟得上
private struct Leaping: View {
    let h: Hop, base: CGPoint
    let goal: () -> CGRect
    let done: () -> Void
    @State private var t = 0.0
    @State private var off = false
    var body: some View {
        let big = max(h.from.width, 60)
        BotFace(h.face, size: big).modifier(Leap(t: t, from: h.from, base: base, big: big, goal: goal))
            .task {
                try? await Task.sleep(for: .milliseconds(max(60, h.wait) * Launch.slow))
                let to = goal(), far = hypot(to.midX - h.from.midX, to.midY - h.from.midY), time = min(0.88, 0.54 + Double(far) * 0.00045) * Launch.slow
                off = true
                withAnimation(.timingCurve(0.35, 0.1, 0.3, 1, duration: time)) { t = 1 }
                try? await Task.sleep(for: .seconds(time))
                done()
            }
            .sensoryFeedback(.impact(weight: .light), trigger: off)
    }
}
private struct Leap: ViewModifier, Animatable {
    var t: Double
    let from: CGRect, base: CGPoint, big: CGFloat
    let goal: () -> CGRect
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View {
        let to = goal(), go = CGFloat(max(0, (t - 0.12) / 0.88)), arc = sin(go * .pi)                       // 前面一小段在蹲，後面才跳
        let squat: CGFloat = t < 0.12 ? CGFloat(t / 0.12) : max(0, 1 - go * 5)
        let dx = to.midX - from.midX, dy = to.midY - from.midY, lift = min(84, 36 + abs(dy) * 0.14)
        let size = (from.width + (to.width - from.width) * go) * (1 + 0.1 * arc) / big
        let x = from.midX - base.x + dx * go, y = from.midY - base.y + dy * go - lift * arc
        content.scaleEffect(x: 1 + 0.16 * squat, y: 1 - 0.2 * squat, anchor: .bottom).scaleEffect(size).rotationEffect(.degrees(Double(arc) * (dx > 0 ? 8 : -8))).position(x: x, y: y)
    }
}
