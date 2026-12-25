import SwiftUI

/// 聲音記號：一顆封面色的圓，中間五條聲音，外面兩圈淡淡的暈跟著聲音放大縮小。
/// 記號就是現在的狀態：在聽＝五條聲音在跳｜在想＝五個點輪流亮，一段線繞著轉｜做好了＝打勾｜聽不到＝淡灰，一排點
struct Orb: View {
    enum Look { case idle, listen, pause, think, done, half, deaf }
    let look: Look
    var size: CGFloat = 156, talking = false, power = 0.0
    var fill: Color?                 // 放在封面色上面的時候用白的
    @State private var bars: [Double] = Orb.rest
    @State private var glow = 0.0
    @State private var dot = 0
    @State private var spin = false
    @State private var pop = false
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    static let rest = [0.3, 0.62, 1, 0.62, 0.3]
    private var tone: Color { fill ?? shell.theme.cover.soft }
    private var lively: Bool { !still && (talking || look == .listen) }
    private var dots: Bool { [.think, .pause, .half, .deaf].contains(look) }
    private var busy: Bool { look == .think || look == .pause }
    private var black: Bool { look == .done }

    var body: some View {
        ZStack {
            Circle().fill(tone).opacity(near ? 0.26 : 0).scaleEffect(near ? 1.34 + glow * 0.4 : 1)
            Circle().fill(tone).opacity(near ? 0.5 : look == .pause ? 0.4 : 0).scaleEffect(near ? 1.16 + glow * 0.2 : look == .pause ? 1.1 : 1)
            if busy {
                Circle().trim(from: 0, to: 0.22).stroke(Color.ink, style: StrokeStyle(lineWidth: max(2, size * 0.02), lineCap: .round))
                    .rotationEffect(.degrees(spin ? 360 : 0)).padding(-size * 0.09)
                    .onAppear { if !still { withAnimation(.linear(duration: 1.4).repeatForever(autoreverses: false)) { spin = true } } }.onDisappear { spin = false }
                    .transition(.opacity)
            }
            Circle().fill(black ? Color.ink : look == .deaf ? .shelf2 : tone)
                .overlay { if !black, look != .deaf { Circle().fill(LinearGradient(colors: [.white.opacity(0.42), .white.opacity(0)], startPoint: .top, endPoint: .center)).blendMode(.softLight) } }
                .overlay { Circle().strokeBorder(Color.ink.opacity(black || look == .deaf ? 0 : 0.07), lineWidth: 1) }
                .shadow(color: .ink.opacity(0.1), radius: size * 0.09, y: size * 0.05)
                .scaleEffect(pop ? 1.08 : 1)
            if black { Image(systemName: "checkmark").font(.system(size: size * 0.32, weight: .bold)).foregroundStyle(Color.paper).transition(.scale(scale: 0.4).combined(with: .opacity)) } else { mark.transition(.opacity) }
        }
        .frame(width: size, height: size)
        .task(id: lively) { await dance() }
        .task(id: busy) { await blink() }
        .onChange(of: black) { _, on in if on, !still { withAnimation(.slap) { pop = true } completion: { withAnimation(.smooth(duration: 0.3)) { pop = false } } } }
        .animation(.smooth(duration: 0.24), value: look).accessibilityHidden(true)
    }
    private var near: Bool { look == .listen || talking }
    private var mark: some View {
        HStack(spacing: size * 0.045) {
            ForEach(0..<5, id: \.self) { i in
                if !(look == .half && (i == 0 || i == 4)) {
                    Capsule().fill(look == .deaf ? Color.ink2 : .ink)
                        .frame(width: size * (dots ? 0.06 : 0.05), height: size * (dots ? 0.06 : 0.36 * bars[i]))
                        .opacity(busy && dot != i ? 0.3 : 1)
                }
            }
        }
    }
    /// 有聲音就跳高、外面的暈變大；沒聲音就輕輕起伏
    private func dance() async {
        guard lively else { withAnimation(.smooth(duration: 0.24)) { bars = Self.rest; glow = 0 }; return }
        var t = 0.0, own = 0.0
        while !Task.isCancelled {
            if talking { own = max(own * 0.7, 0.25 + .random(in: 0...0.5)) }
            let p = talking ? own : power
            withAnimation(.linear(duration: 0.13)) {
                bars = (0..<5).map { i in min(1, 0.26 + 0.1 * sin(t + Double(i) * 0.9) + p * (0.25 + .random(in: 0...0.5))) }
                glow = p
            }
            t += 0.26
            try? await Task.sleep(for: .milliseconds(110))
        }
    }
    private func blink() async {
        guard busy, !still else { return }
        while !Task.isCancelled { try? await Task.sleep(for: .milliseconds(140)); dot = (dot + 1) % 7 }
    }
}
