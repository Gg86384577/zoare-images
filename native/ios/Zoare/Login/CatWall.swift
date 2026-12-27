import SwiftUI
import UIKit

/// 登入頁後面那一櫃貓。每一格睡著一隻，花色都不一樣，呼吸的時候一起一伏；點一隻、手指滑過去：抬頭看你，過一下又睡著。
/// 沒人動的時候，偶爾有一隻自己醒來；按了登入：整櫃一起抬頭。位置、時間跟網頁版一樣（app/js/shop/cats.js）。
/// 登入頁不放商品照片：商品每週都在換，這一頁不用跟著換（老闆 12/26）。「減少動態效果」開著：不會自己動，點了一樣會抬頭
struct CatWall: UIViewRepresentable {
    var top: CGFloat                  // 登入那一塊的上緣：自己醒來的只挑在它上面的
    var wave: Bool                    // 整櫃抬頭
    var fresh: Bool                   // 剛打開 app：紙套抽開之後，中間那隻先醒
    @Environment(\.accessibilityReduceMotion) private var still

    /// 照畫面大小擺：寬的時候照寬、高的時候照高，永遠鋪滿
    static func zoom(_ s: CGSize) -> CGFloat { max(s.width / 390, s.height / 985) }
    /// 櫃子上的一個位置（照圖上的 410×1020 量的）在畫面的哪裡
    static func spot(_ x: CGFloat, _ y: CGFloat, in s: CGSize) -> CGPoint { let k = zoom(s); return CGPoint(x: s.width / 2 + (x - 205) * k, y: (y - 30) * k) }

    func makeUIView(context: Context) -> CatBox { CatBox(fresh: fresh) }
    func updateUIView(_ v: CatBox, context: Context) { v.top = top; v.set(still: still, wave: wave) }
}

/// 櫃子那張圖（410×1020）：第一格在 (16, 186)，一格 126，一排三格、七排。前四排有「抬頭」的圖，再下面被登入那一塊蓋住；最後一排只露一點點，不用動
private enum CatGrid {
    static let size = CGSize(width: 410, height: 1020), cell: CGFloat = 126, cols = 3, rows = 6, up = 4
    static func corner(_ n: Int) -> CGPoint { CGPoint(x: 16 + cell * CGFloat(n % cols), y: 186 + cell * CGFloat(n / cols)) }
}

/// 真的在畫的那一層：呼吸、抬頭都交給系統的動畫，不佔畫面的時間
final class CatBox: UIView {
    /// 一格：睡著的（會呼吸），抬頭的疊在上面
    private final class Cat {
        let nest = CALayer(), nap = CALayer(), look = CALayer()
        var awake = false, later: Task<Void, Never>?
    }
    private let sheet = CALayer()
    private let cats: [Cat] = (0..<(CatGrid.rows * CatGrid.cols)).map { _ in Cat() }
    private let feel = UIImpactFeedbackGenerator(style: .soft)
    private var still = false, wave = false, ready = false
    private var pet: Int?, last: Int?
    private var dream: Task<Void, Never>?
    var top: CGFloat = .infinity

    init(fresh: Bool) {
        super.init(frame: .zero)
        backgroundColor = UIColor(Color(hex: "#e9dcc8"))
        clipsToBounds = true
        isAccessibilityElement = false
        sheet.anchorPoint = .zero
        sheet.bounds = CGRect(origin: .zero, size: CatGrid.size)
        layer.addSublayer(sheet)
        for (n, c) in cats.enumerated() {
            c.nest.frame = CGRect(origin: CatGrid.corner(n), size: CGSize(width: CatGrid.cell, height: CatGrid.cell))
            c.nest.masksToBounds = true
            c.nap.frame = c.nest.bounds
            c.look.frame = CGRect(x: -3, y: -4, width: 134, height: 134)
            c.look.opacity = 0
            c.nest.addSublayer(c.nap); c.nest.addSublayer(c.look)
            sheet.addSublayer(c.nest)
        }
        Task { [weak self] in await self?.fill(fresh) }
    }
    required init?(coder: NSCoder) { nil }

    override func layoutSubviews() {
        super.layoutSubviews()
        let k = CatWall.zoom(bounds.size), at = CatWall.spot(0, 0, in: bounds.size)
        plain { sheet.transform = CATransform3DMakeScale(k, k, 1); sheet.position = at }
    }
    /// 離開畫面再回來（登出、蓋著面板）：系統會把動作收掉，重新開始
    override func didMoveToWindow() { super.didMoveToWindow(); breathe(); doze() }

    func set(still: Bool, wave: Bool) {
        if still != self.still { self.still = still; breathe(); doze() }
        guard wave != self.wave else { return }
        self.wave = wave
        dream?.cancel()
        if !wave { for c in cats { show(c, false) }; doze(); return }
        for (i, c) in cats.reversed().enumerated() {                      // 從按鈕那邊往上傳
            c.later?.cancel()
            c.later = Task { [weak self] in
                if !still { try? await Task.sleep(for: .milliseconds(i * 26)) }
                if let self, self.wave, !Task.isCancelled { self.show(c, true) }
            }
        }
    }

    // MARK: 圖

    /// 櫃子先出來，抬頭的那幾張後面慢慢拿
    private func fill(_ fresh: Bool) async {
        guard let whole = await Pics.shared.load("media/cats/box.webp", 3060)?.cgImage else { return }
        plain { sheet.contents = whole }
        let naps = await Task.detached(priority: .userInitiated) { Self.cut(whole) }.value
        plain { for (c, i) in zip(cats, naps) { c.nap.contents = i } }
        ready = true
        breathe()
        for n in 0..<(CatGrid.up * CatGrid.cols) {
            guard let i = await Pics.shared.load("media/cats/up-\(n / CatGrid.cols)\(n % CatGrid.cols).webp", 402)?.cgImage else { continue }
            let soft = await Task.detached(priority: .utility) { Self.edge(i) }.value
            plain { cats[n].look.contents = soft }
        }
        if fresh, !still { try? await Task.sleep(for: .milliseconds(700)); wake(4, 1.9) }
        doze()
    }
    /// 從整張圖切出每一格，邊邊淡掉：放大一點點的時候看不出接縫
    nonisolated private static func cut(_ whole: CGImage) -> [CGImage?] {
        let s = CGFloat(whole.width) / CatGrid.size.width, side = CatGrid.cell * s
        return (0..<(CatGrid.rows * CatGrid.cols)).map { n -> CGImage? in
            let at = CatGrid.corner(n)
            guard let part = whole.cropping(to: CGRect(x: at.x * s, y: at.y * s, width: side, height: side)) else { return nil }
            return fade(part, side) { g in
                guard let mist = mist([(0, 1), (0.74, 1), (0.97, 0)]) else { return }
                let mid = CGPoint(x: side / 2, y: side / 2)
                g.drawRadialGradient(mist, startCenter: mid, startRadius: 0, endCenter: mid, endRadius: side / 2, options: .drawsAfterEndLocation)
            }
        }
    }
    /// 抬頭的那張：左右兩邊淡掉，跟櫃子接起來
    nonisolated private static func edge(_ i: CGImage) -> CGImage? {
        let side = CGFloat(i.width)
        return fade(i, side) { g in
            guard let mist = mist([(2 / 134, 0), (9 / 134, 1), (125 / 134, 1), (132 / 134, 0)]) else { return }
            g.drawLinearGradient(mist, start: .zero, end: CGPoint(x: side, y: 0), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        }
    }
    nonisolated private static func mist(_ stops: [(CGFloat, CGFloat)]) -> CGGradient? {
        CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: stops.map { UIColor(white: 0, alpha: $0.1).cgColor } as CFArray, locations: stops.map { $0.0 })
    }
    nonisolated private static func fade(_ i: CGImage, _ side: CGFloat, _ mask: (CGContext) -> Void) -> CGImage? {
        let how = UIGraphicsImageRendererFormat()
        how.scale = 1; how.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: how).image { c in
            UIImage(cgImage: i).draw(in: CGRect(x: 0, y: 0, width: side, height: side))
            c.cgContext.setBlendMode(.destinationIn)
            mask(c.cgContext)
        }.cgImage
    }

    // MARK: 動作

    /// 呼吸：輕輕放大一點點。每一隻快慢不一樣、起點也不一樣
    private func breathe() {
        for (n, c) in cats.enumerated() {
            guard ready, !still, window != nil else { c.nap.removeAnimation(forKey: "breath"); continue }
            guard c.nap.animation(forKey: "breath") == nil else { continue }
            let a = CAKeyframeAnimation(keyPath: "transform"), slow = CAMediaTimingFunction(name: .easeInEaseOut)
            let big = CATransform3DTranslate(CATransform3DMakeScale(1.022, 1.022, 1), 0, -0.4, 0)
            a.values = [CATransform3DIdentity, big, big, CATransform3DIdentity].map { NSValue(caTransform3D: $0) }
            a.keyTimes = [0, 0.42, 0.58, 1]
            a.timingFunctions = [slow, slow, slow]
            a.duration = 3.6 + Double((n * 7) % 5) * 0.34
            a.timeOffset = (Double(n) * 1.37).truncatingRemainder(dividingBy: 4)
            a.repeatCount = .infinity
            a.isRemovedOnCompletion = false
            c.nap.add(a, forKey: "breath")
        }
    }
    /// 叫醒一隻：抬頭看你，過一下又睡著
    private func wake(_ n: Int, _ sec: Double) {
        let c = cats[n]
        guard c.look.contents != nil else { return }
        c.later?.cancel()
        show(c, true)
        c.later = Task { [weak self] in
            try? await Task.sleep(for: .seconds(sec))
            if let self, !self.wave, !Task.isCancelled { self.show(c, false) }
        }
    }
    private func show(_ c: Cat, _ up: Bool) {
        guard c.awake != up else { return }
        c.awake = up
        CATransaction.begin()
        CATransaction.setAnimationDuration(up ? 0.16 : 0.42)
        c.look.opacity = up ? 1 : 0
        CATransaction.commit()
    }
    /// 沒人動的時候，偶爾一隻自己醒來（只挑看得到的，不連續同一隻）
    private func doze() {
        dream?.cancel()
        guard ready, !still, !wave, window != nil else { return }
        dream = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(Double.random(in: 2...3.9)))
                guard let self, !Task.isCancelled else { return }
                guard UIApplication.shared.applicationState == .active, let n = self.sleepers.randomElement() else { continue }
                self.last = n
                self.wake(n, Double.random(in: 1.5...2.4))
            }
        }
    }
    private var sleepers: [Int] {
        cats.indices.filter { n in
            let mid = CatGrid.corner(n).y + CatGrid.cell / 2
            return cats[n].look.contents != nil && !cats[n].awake && n != last && CatWall.spot(0, mid, in: bounds.size).y < top
        }
    }
    private func plain(_ run: () -> Void) { CATransaction.begin(); CATransaction.setDisableActions(true); run(); CATransaction.commit() }

    // MARK: 手指

    /// 手指在哪一格
    private func at(_ t: UITouch) -> Int? {
        let k = CatWall.zoom(bounds.size), o = CatWall.spot(16, 186, in: bounds.size), p = t.location(in: self)
        let x = (p.x - o.x) / (CatGrid.cell * k), y = (p.y - o.y) / (CatGrid.cell * k)
        guard x >= 0, y >= 0, x < CGFloat(CatGrid.cols), y < CGFloat(CatGrid.rows) else { return nil }
        return Int(y) * CatGrid.cols + Int(x)
    }
    private func stroke(_ all: Set<UITouch>, _ sec: Double) {
        guard !wave, let t = all.first, let n = at(t), n != pet else { return }
        pet = n
        if cats[n].look.contents != nil { feel.impactOccurred(intensity: 0.5) }
        wake(n, sec)
    }
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) { feel.prepare(); stroke(touches, 2.3) }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) { stroke(touches, 1.9) }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { pet = nil }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { pet = nil }
}
