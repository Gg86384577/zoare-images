import SwiftUI
import UIKit

/// 一直在動的小東西：一閃一閃的點、慢慢掃過去的光、往前流的虛線。
/// 交給系統的動畫層，不佔畫面的時間，也不會被別的動畫帶著跑；手機開了「減少動態效果」就停著。
struct Alive: UIViewRepresentable {
    enum Kind: Equatable { case dot(Color, low: Float, every: Double), sweep, going(Color), flow(Path) }
    let kind: Kind
    @Environment(\.accessibilityReduceMotion) private var still
    init(_ kind: Kind) { self.kind = kind }
    func makeUIView(context: Context) -> AliveBody { AliveBody(frame: .zero) }
    func updateUIView(_ v: AliveBody, context: Context) { v.show(kind, still: still) }
}

final class AliveBody: UIView {
    private var kind: Alive.Kind?, still = false
    private let dot = CALayer(), light = CAGradientLayer(), line = CAShapeLayer()
    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false; clipsToBounds = false
        light.colors = [UIColor(Color.white.opacity(0)).cgColor, UIColor(Color.white.opacity(0.8)).cgColor, UIColor(Color.white.opacity(0)).cgColor]
        light.startPoint = CGPoint(x: 0, y: 0.5); light.endPoint = CGPoint(x: 1, y: 0.5)
        line.fillColor = nil; line.strokeColor = UIColor(Color.ink).cgColor; line.lineWidth = 2; line.lineCap = .round; line.lineDashPattern = [5, 4]
        for l in [dot, light, line] { layer.addSublayer(l) }
    }
    required init?(coder: NSCoder) { nil }
    func show(_ k: Alive.Kind, still s: Bool) { if k == kind, s == still { return }; kind = k; still = s; setNeedsLayout() }
    override func layoutSubviews() { super.layoutSubviews(); run() }
    override func didMoveToWindow() { super.didMoveToWindow(); if window != nil { setNeedsLayout() } }

    private func run() {
        guard let kind, bounds.width > 0 else { return }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        for l in [dot, light, line] { l.removeAllAnimations(); l.isHidden = true; l.opacity = 1 }
        switch kind {
        case .dot(let c, let low, let every):
            dot.isHidden = false; dot.frame = bounds; dot.cornerRadius = bounds.height / 2; dot.backgroundColor = UIColor(c).cgColor
            if !still { let a = CABasicAnimation(keyPath: "opacity"); a.fromValue = 1; a.toValue = low; a.autoreverses = true; go(dot, a, every, CAMediaTimingFunction(name: .easeInEaseOut)) }
        case .sweep:
            guard !still else { break }
            let w = max(30, bounds.width * 0.5)
            light.isHidden = false; light.frame = CGRect(x: -w, y: 0, width: w, height: bounds.height)
            let a = CABasicAnimation(keyPath: "transform.translation.x"); a.fromValue = 0; a.toValue = bounds.width + w
            go(light, a, 2.1, CAMediaTimingFunction(name: .easeInEaseOut))
        case .going(let c):
            let w = max(24, bounds.width * 0.38)
            dot.isHidden = false; dot.cornerRadius = bounds.height / 2; dot.backgroundColor = UIColor(c).cgColor
            if still { dot.frame = bounds; dot.opacity = 0.3 } else {
                dot.frame = CGRect(x: -w, y: 0, width: w, height: bounds.height)
                let a = CABasicAnimation(keyPath: "transform.translation.x"); a.fromValue = 0; a.toValue = bounds.width + w
                go(dot, a, 1.9, CAMediaTimingFunction(name: .easeInEaseOut))
            }
        case .flow(let p):
            line.isHidden = false; line.frame = bounds; line.path = p.cgPath
            if !still { let a = CABasicAnimation(keyPath: "lineDashPhase"); a.fromValue = 0; a.toValue = -9; go(line, a, 0.7, CAMediaTimingFunction(name: .linear)) }
        }
        CATransaction.commit()
    }
    private func go(_ l: CALayer, _ a: CABasicAnimation, _ seconds: Double, _ ease: CAMediaTimingFunction) { a.duration = seconds; a.repeatCount = .infinity; a.isRemovedOnCompletion = false; a.timingFunction = ease; l.add(a, forKey: "alive") }
}

/// 一閃一閃的點：正在做
struct Blink: View {
    var size: CGFloat = 6, color = Color.ink, low: Float = 0.25, every = 0.8
    var body: some View { Alive(.dot(color, low: low, every: every)).frame(width: size, height: size).accessibilityHidden(true) }
}
/// 正在做的那一格：一道光慢慢掃過去
struct Sweep: View { var body: some View { Alive(.sweep).clipShape(Capsule()).accessibilityHidden(true) } }
/// 不知道還要多久的進度條：一小段一直走過去（真的 AI 在做的，不猜做到幾成）
struct Going: View {
    var height: CGFloat = 4, color = Color.ink, back = Color.track
    var body: some View { Capsule().fill(back).overlay { Alive(.going(color)) }.clipShape(Capsule()).frame(height: height).accessibilityHidden(true) }
}
/// 線：有事在跑就變成一段一段的，往前流
struct Flowing: View {
    let live: Bool, line: Path
    init(live: Bool, _ draw: (inout Path) -> Void) { self.live = live; line = Path(draw) }
    var body: some View { Group { if live { Alive(.flow(line)) } else { line.stroke(Color.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round)) } }.accessibilityHidden(true) }
}
