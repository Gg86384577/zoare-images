import SwiftUI
import UIKit

/// 一個角色（大腦算好的）：look 造型、mat 材質、fig 身上三個顏色、pic 自己放的圖（有就不畫眼睛）、眼睛在哪多大、k 動作錯開多少、st 現在在幹嘛
struct Face: Decodable, Hashable {
    var look: String, mat: String, fig: [String], pic: String, k: Double
    var ex: Double, gap: Double, ey: Double, es: Double, eye: String, st: String
    func with(_ s: String) -> Face { var f = self; f.st = s; return f }
}

/// bot 的臉。眼睛說它現在在幹嘛：
///   idle 待命（慢慢眨眼、偶爾看旁邊）｜work 在做事（眼睛來回看、身體一上一下）｜wait 等你同意（睜大眼看你、跳一下）
///   stuck 卡住（眼睛打叉、抖一下）｜next 等著上場（往旁邊看）｜off 關著（閉眼、沒顏色）｜spare 還沒分工作｜done 做完（笑）｜calling 調度員正在派工
/// 只是裝飾，旁邊一定有名字，所以旁白不唸。calm＝先不動（挑角色那一整排）
struct BotFace: View {
    let face: Face
    var size: CGFloat = 52, calm = false
    @State private var art: FaceArt?
    @State private var own: UIImage?
    @State private var failed = false
    @Environment(\.accessibilityReduceMotion) private var still

    init(_ face: Face, size: CGFloat = 52, calm: Bool = false) { self.face = face; self.size = size; self.calm = calm }

    private var job: FaceJob { FaceJob(look: face.look, mat: face.mat, fig: face.fig, step: size >= 80 ? 1 : 2, grey: face.st == "off", d: size >= 40 ? Int(size) : 0) }
    var body: some View {
        FaceHost(face: face, art: FaceArts.shared.ready(job) ?? art, own: own ?? (face.pic.isEmpty ? nil : Pics.shared.ready(face.pic, 320)), size: size, flat: failed, still: still || calm)
            .frame(width: size, height: size)
            .task(id: face.pic.isEmpty ? AnyHashable(job) : AnyHashable(face.pic)) {
                if !face.pic.isEmpty { own = await Pics.shared.load(face.pic, 320); return }
                own = nil
                let got = await FaceArts.shared.load(job, eyes: [face.ex - face.gap / 2, face.ex + face.gap / 2], ey: face.ey)
                guard !Task.isCancelled else { return }
                art = got; failed = got == nil
            }
            .allowsHitTesting(false).accessibilityHidden(true)
    }
}

private struct FaceHost: UIViewRepresentable {
    let face: Face, art: FaceArt?, own: UIImage?, size: CGFloat, flat: Bool, still: Bool
    func makeUIView(context: Context) -> FaceBody { FaceBody(frame: CGRect(x: 0, y: 0, width: size, height: size)) }
    func updateUIView(_ v: FaceBody, context: Context) { v.show(.init(face: face, art: art, own: own, d: size, flat: flat, still: still)) }
}

/// 真的在畫的那一層：影子不動，身體會跳會浮，眼睛疊在身體上。動作都交給系統的動畫，不佔畫面的時間
final class FaceBody: UIView {
    struct Now {
        let face: Face, art: FaceArt?, own: UIImage?, d: CGFloat, flat: Bool, still: Bool
        func same(_ o: Now) -> Bool { face == o.face && art === o.art && own === o.own && d == o.d && flat == o.flat && still == o.still }
    }
    private let shade = CALayer(), whole = CALayer(), pic = CALayer(), eyes = CALayer()
    private var rings: [CALayer] = []
    private var now: Now?

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        layer.addSublayer(shade); layer.addSublayer(whole)
        whole.addSublayer(pic); whole.addSublayer(eyes)
    }
    required init?(coder: NSCoder) { nil }

    /// 離開畫面再回來（換頁、捲出去）：系統會把動作收掉，重新開始動
    override func didMoveToWindow() { super.didMoveToWindow(); if window != nil, let now { move(now, from: now) } }

    func show(_ n: Now) {
        if let now, now.same(n) { return }
        let was = now
        now = n
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        dress(n)
        if was == nil || was!.face.st != n.face.st || was!.d != n.d || was!.still != n.still || was!.face.k != n.face.k { move(n, from: was) }
        CATransaction.commit()
        // 第一次畫好、換了樣子：淡進來，不要突然冒出來
        if !n.still, window != nil, was != nil, (was!.art == nil && was!.own == nil) != (n.art == nil && n.own == nil) { fade(whole); fade(shade) }
    }
    private func fade(_ l: CALayer) { let a = CABasicAnimation(keyPath: "opacity"); a.fromValue = 0; a.toValue = 1; a.duration = 0.24; l.add(a, forKey: "fade") }

    // MARK: 樣子

    private func dress(_ n: Now) {
        let d = n.d, scale = max(2, traitCollection.displayScale)
        shade.contents = n.own == nil ? n.art?.shade : nil
        let pad = n.art?.pad ?? 0
        shade.frame = CGRect(x: -pad, y: -pad, width: d + pad * 2, height: d + pad * 2)
        whole.anchorPoint = CGPoint(x: 0.5, y: 0.92)                    // 從腳底壓扁、彈起來
        whole.bounds = CGRect(x: 0, y: 0, width: d, height: d)
        whole.position = CGPoint(x: d * 0.5, y: d * 0.92)
        pic.contentsScale = scale
        if let own = n.own {
            pic.frame = CGRect(x: d * 0.07, y: d * 0.07, width: d * 0.86, height: d * 0.86)
            pic.contents = own.cgImage; pic.contentsGravity = .resizeAspectFill; pic.masksToBounds = true
            pic.cornerRadius = d * 0.86 * 0.3; pic.cornerCurve = .continuous; pic.backgroundColor = nil
        } else if n.flat {                                               // 這台手機畫不出來：一顆同色的球
            pic.frame = CGRect(x: d * 0.12, y: d * 0.12, width: d * 0.76, height: d * 0.76)
            pic.contents = nil; pic.cornerRadius = d * 0.32; pic.backgroundColor = UIColor(Color(hex: n.face.fig.first ?? "")).cgColor
        } else {
            pic.frame = CGRect(x: 0, y: 0, width: d, height: d)
            pic.contents = n.art?.body; pic.contentsGravity = .resize; pic.masksToBounds = false; pic.cornerRadius = 0; pic.backgroundColor = nil
        }
        eyes.isHidden = n.own != nil || (n.art == nil && !n.flat)
        if !eyes.isHidden { look(n) }
    }

    /// 眼睛：每一種狀態的形狀
    private func look(_ n: Now) {
        let u = n.d / 100, z = Self.zoom(n.d) * CGFloat(n.face.es), st = n.face.st
        let kind = n.face.eye == "dark" ? ((n.art?.tone ?? 1) < 0.16 ? "white" : "ink") : n.face.eye
        let color = UIColor(Color(hex: kind == "white" ? "#ffffff" : kind == "glow" ? "#9df1ff" : "#14142a")).cgColor
        eyes.position = CGPoint(x: n.d * CGFloat(n.face.ex), y: n.d * CGFloat(n.face.ey))
        eyes.sublayers?.forEach { $0.removeFromSuperlayer() }
        for side in [-0.5, 0.5] {
            let e = CALayer()
            e.position = CGPoint(x: n.d * CGFloat(n.face.gap * side), y: 0)
            switch st {
            case "stuck":                                                // 打叉
                for turn in [45.0, 135.0] { let b = pill(12.5 * u * z, 4.4 * u * z, color); b.transform = CATransform3DMakeRotation(CGFloat(turn * .pi / 180), 0, 0, 1); e.addSublayer(b) }
            case "done": e.addSublayer(smile(u, z, n.d, color))
            default:
                let (w, h): (CGFloat, CGFloat) = st == "wait" ? (9, 13) : st == "off" ? (10, 3.6) : st == "spare" ? (6, 7) : st == "work" || st == "calling" ? (6, 9.5) : (6, 12)
                let b = pill(w * u * z, h * u * z, color)
                if kind != "ink", st != "off" {                           // 發光的眼睛
                    b.shadowColor = UIColor(Color(hex: kind == "glow" ? "#4fd8ff" : "#ffffff")).cgColor
                    b.shadowOpacity = kind == "glow" ? 1 : 0.45; b.shadowRadius = (kind == "glow" ? 4 : 2.5) * u; b.shadowOffset = .zero
                }
                e.addSublayer(b)
            }
            eyes.addSublayer(e)
        }
    }
    private func pill(_ w: CGFloat, _ h: CGFloat, _ color: CGColor) -> CALayer {
        let l = CALayer()
        l.bounds = CGRect(x: 0, y: 0, width: w, height: h); l.position = .zero; l.cornerRadius = Swift.min(w, h) / 2; l.backgroundColor = color
        return l
    }
    /// 笑：一個小拱門
    private func smile(_ u: CGFloat, _ z: CGFloat, _ d: CGFloat, _ color: CGColor) -> CALayer {
        let w = 11.5 * u * z, h = 7.5 * u * z, line = 3.8 * u * Self.zoom(d), r = Swift.max(0.5, (w - line) / 2), p = UIBezierPath(), l = CAShapeLayer()
        p.move(to: CGPoint(x: -r, y: h / 2))
        p.addLine(to: CGPoint(x: -r, y: w / 2 - h / 2))
        p.addArc(withCenter: CGPoint(x: 0, y: w / 2 - h / 2), radius: r, startAngle: .pi, endAngle: 0, clockwise: true)
        p.addLine(to: CGPoint(x: r, y: h / 2))
        l.path = p.cgPath; l.fillColor = nil; l.strokeColor = color; l.lineWidth = line
        return l
    }
    /// 臉愈小，眼睛要畫得比例上大一點才看得到
    private static func zoom(_ d: CGFloat) -> CGFloat {
        let at: [(CGFloat, CGFloat)] = [(28, 1.42), (40, 1.24), (52, 1.12), (92, 1.04), (148, 1)]
        guard d > at[0].0 else { return at[0].1 }
        for (a, b) in zip(at, at.dropFirst()) where d <= b.0 { return a.1 + (b.1 - a.1) * (d - a.0) / (b.0 - a.0) }
        return 1
    }

    // MARK: 動作

    private static let inOut = CAMediaTimingFunction(controlPoints: 0.65, 0, 0.35, 1), out = CAMediaTimingFunction(controlPoints: 0.22, 1, 0.36, 1), even = CAMediaTimingFunction(name: .linear)
    /// 一直重複的動作。skip＝從中間哪裡開始（每個 bot 錯開，才不會一起眨眼）
    private func loop(_ path: String, _ values: [Any], _ times: [Double], _ seconds: Double, _ ease: CAMediaTimingFunction, skip: Double = 0, count: Float = .infinity) -> CAKeyframeAnimation {
        let a = CAKeyframeAnimation(keyPath: path)
        a.values = values; a.keyTimes = times.map { NSNumber(value: $0) }; a.duration = seconds
        a.timingFunctions = Array(repeating: ease, count: times.count - 1)
        a.repeatCount = count; a.timeOffset = skip; a.isRemovedOnCompletion = count != .infinity
        return a
    }
    private func at(_ x: CGFloat = 0, _ y: CGFloat = 0, _ sx: CGFloat = 1, _ sy: CGFloat = 1) -> Any { NSValue(caTransform3D: CATransform3DScale(CATransform3DMakeTranslation(x, y, 0), sx, sy, 1)) }
    private func lean(_ deg: Double) -> CATransform3D { CATransform3DMakeRotation(CGFloat(deg * .pi / 180), 0, 0, 1) }

    private func move(_ n: Now, from was: Now?) {
        let u = n.d / 100, k = n.face.k, st = n.face.st
        whole.removeAnimation(forKey: "move"); eyes.removeAnimation(forKey: "move")
        rings.forEach { $0.removeFromSuperlayer() }; rings = []
        // 沒有動畫的時候停在哪個樣子
        whole.transform = st == "stuck" ? lean(-7) : CATransform3DIdentity
        eyes.transform = st == "next" ? CATransform3DMakeTranslation(6 * u, 0, 0) : st == "spare" ? CATransform3DMakeTranslation(0, -4 * u, 0) : CATransform3DIdentity
        guard !n.still else { return }
        switch st {
        case "idle":
            whole.add(loop("transform", [at(), at(0, -3.5 * u), at()], [0, 0.5, 1], 4.2, Self.inOut, skip: k * 0.47), forKey: "move")
            eyes.add(loop("transform", [at(), at(), at(5 * u, -1.5 * u), at(5 * u, -1.5 * u), at(-5 * u), at(-5 * u), at(), at()], [0, 0.52, 0.57, 0.70, 0.75, 0.88, 0.93, 1], 9, Self.inOut, skip: k * 1.01), forKey: "move")
        case "work", "calling":
            whole.add(loop("transform", [at(0, 0, 1.045, 0.95), at(0, -5 * u, 0.975, 1.03), at(0, 0, 1.045, 0.95)], [0, 0.5, 1], 0.92, Self.inOut, skip: k * 0.09), forKey: "move")
            eyes.add(loop("transform", [at(-6 * u, 2 * u), at(6 * u, 2 * u), at(6 * u, 4 * u), at(-6 * u, 2 * u)], [0, 0.44, 0.56, 1], 1.9, Self.inOut, skip: k * 0.21), forKey: "move")
        case "wait":
            whole.add(loop("transform", [at(), at(0, 0, 1.06, 0.92), at(0, -11 * u, 0.97, 1.04), at(0, 0, 1.05, 0.94), at(0, -6 * u), at(0, 0, 1.02, 0.98), at(), at()], [0, 0.05, 0.12, 0.18, 0.24, 0.30, 0.34, 1], 2.6, Self.out), forKey: "move")
        case "stuck":
            whole.add(loop("transform", [-7, -7, -10, -3, -10, -3, -10, -7].map { NSValue(caTransform3D: lean($0)) }, [0, 0.82, 0.85, 0.88, 0.91, 0.94, 0.97, 1], 3.4, Self.even), forKey: "move")
        default: break
        }
        if ["idle", "next", "wait"].contains(st) { eyes.sublayers?.forEach { $0.add(loop("transform.scale.y", [1, 1, 0.08, 1], [0, 0.93, 0.965, 1], 4.8, Self.even, skip: k * 0.53), forKey: "blink") } }
        // 剛開始做事：從上面跳下來，壓扁一下再彈回來
        if st == "work", let was, was.face.st != "work", window != nil {
            whole.add(loop("transform", [at(0, -10 * u, 0.92, 1.1), at(0, 0, 1.2, 0.76), at(0, -4 * u, 0.94, 1.08), at(0, 0, 1.04, 0.97), at()], [0, 0.30, 0.56, 0.78, 1], 0.76, Self.out, count: 1), forKey: "land")
        }
        if st == "calling" { ring(n.d, wait: 0); ring(n.d, wait: 0.53) }
    }
    /// 派工的時候一圈一圈往外送
    private func ring(_ d: CGFloat, wait: Double) {
        let l = CALayer(), grow = CABasicAnimation(keyPath: "transform.scale"), gone = CABasicAnimation(keyPath: "opacity"), both = CAAnimationGroup()
        l.frame = CGRect(x: d * 0.04, y: d * 0.04, width: d * 0.92, height: d * 0.92)
        l.cornerRadius = d * 0.46; l.borderWidth = 2.5; l.borderColor = UIColor(Color.ink).cgColor; l.opacity = 0
        grow.fromValue = 1; grow.toValue = 1.9; gone.fromValue = 0.9; gone.toValue = 0
        both.animations = [grow, gone]; both.duration = 1.216; both.repeatCount = 3; both.timingFunction = Self.out; both.beginTime = CACurrentMediaTime() + wait
        l.add(both, forKey: "ring")
        layer.insertSublayer(l, at: 0)
        rings.append(l)
    }
}
