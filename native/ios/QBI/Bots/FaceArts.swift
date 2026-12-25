import ImageIO
import UIKit

// 一張臉怎麼來：讀造型的形狀（media/bots）→ 上色（Figure.swift）→ 變成圖、順便算影子。同一張只畫一次，在背景畫，畫面不會卡。

/// 要畫成什麼樣子。step 2＝一半大小（小張的臉用）、d＝畫多大（影子照這個算，0 就不畫影子）
struct FaceJob: Hashable, Sendable {
    let look: String, mat: String, fig: [String], step: Int, grey: Bool, d: Int
    fileprivate var key: NSString { "\(look)|\(mat)|\(fig.joined())|\(step)|\(grey)|\(d)" as NSString }
}

/// 畫好的一張：身體、影子（每邊比身體多 pad）、眼睛那一帶有多亮（太暗就用白眼睛）
final class FaceArt: @unchecked Sendable {
    let body: CGImage, shade: CGImage?, pad: CGFloat, tone: Double
    init(body: CGImage, shade: CGImage?, pad: CGFloat, tone: Double) { self.body = body; self.shade = shade; self.pad = pad; self.tone = tone }
}

final class FaceArts: @unchecked Sendable {
    static let shared = FaceArts()
    private let kept = NSCache<NSString, FaceArt>()
    private let painter = Painter()
    init() { kept.countLimit = 260 }

    /// 已經畫好的（第一格畫面就有臉，不會閃）
    func ready(_ j: FaceJob) -> FaceArt? { kept.object(forKey: j.key) }
    func load(_ j: FaceJob, eyes: [Double], ey: Double) async -> FaceArt? {
        if let had = ready(j) { return had }
        let art = await painter.paint(j, eyes, ey)
        if let art { kept.setObject(art, forKey: j.key) }
        return art
    }

    /// 同一張臉、同一個造型同時有好幾個地方要：只做一次，大家等同一份
    private actor Painter {
        private final class Held { let f: Figure; init(_ f: Figure) { self.f = f } }
        private let shapes = NSCache<NSString, Held>()
        private var opening: [String: Task<Figure?, Never>] = [:]
        private var painting: [FaceJob: Task<FaceArt?, Never>] = [:]
        init() { shapes.countLimit = 24 }                       // 一個造型 0.6 MB

        func paint(_ j: FaceJob, _ eyes: [Double], _ ey: Double) async -> FaceArt? {
            if let t = painting[j] { return await t.value }
            let t = Task<FaceArt?, Never> {
                guard let f = await self.shape(j.look) else { return nil }
                return await Task.detached(priority: .userInitiated) { FaceArts.make(j, f, eyes, ey) }.value
            }
            painting[j] = t
            let art = await t.value
            painting[j] = nil
            return art
        }
        private func shape(_ look: String) async -> Figure? {
            if let had = shapes.object(forKey: look as NSString) { return had.f }
            if let t = opening[look] { return await t.value }
            let t = Task.detached(priority: .userInitiated) { FaceArts.open(look) }
            opening[look] = t
            let f = await t.value
            opening[look] = nil
            if let f { shapes.setObject(Held(f), forKey: look as NSString) }
            return f
        }
    }

    // MARK: 做圖

    /// 解開一個造型：數字要原封不動，所以用那張圖自己的色彩空間
    private static func open(_ look: String) -> Figure? {
        guard let data = try? Data(contentsOf: Pack.file("media/bots/\(look).webp")), let s = CGImageSourceCreateWithData(data as CFData, nil), let img = CGImageSourceCreateImageAtIndex(s, 0, nil) else { return nil }
        let w = Figure.side * 4, h = Figure.side * 2
        var px = [UInt8](repeating: 0, count: w * h * 4)
        let done = px.withUnsafeMutableBytes { b in
            for space in [img.colorSpace, CGColorSpaceCreateDeviceRGB()].compactMap({ $0 }) {
                guard let c = CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { continue }
                c.interpolationQuality = .none
                c.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
                return true
            }
            return false
        }
        return done ? Figure(rgba: px) : nil
    }

    private static func make(_ j: FaceJob, _ f: Figure, _ eyes: [Double], _ ey: Double) -> FaceArt? {
        let p = f.paint(j.mat, j.fig, step: j.step)
        guard let body = sheet(p, grey: j.grey) else { return nil }
        let (shade, pad) = j.d > 0 ? shadow(p, d: Double(j.d)) : (nil, 0)
        return FaceArt(body: body, shade: shade, pad: CGFloat(pad), tone: Figure.tone(p, ex: eyes, ey: ey))
    }

    /// 手機畫圖最快的排法：藍綠紅＋透明度，顏色先乘好透明度
    private static func image(_ px: [UInt8], _ side: Int) -> CGImage? {
        let data = Data(px)
        guard let from = CGDataProvider(data: data as CFData), let space = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        let how = CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue).union(.byteOrder32Little)
        return CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4, space: space, bitmapInfo: how, provider: from, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }
    private static func sheet(_ p: Figure.Painted, grey: Bool) -> CGImage? {
        var px = p.data
        px.withUnsafeMutableBufferPointer { b in
            for o in stride(from: 0, to: b.count, by: 4) {
                let a = Int(b[o + 3])
                var r = Int(b[o]), g = Int(b[o + 1]), u = Int(b[o + 2])
                if grey { r = (r * 2126 + g * 7152 + u * 722) * 78 / 1_000_000; g = r; u = r }     // 關著的：沒顏色、暗一點
                b[o] = UInt8((u * a + 127) / 255); b[o + 1] = UInt8((g * a + 127) / 255); b[o + 2] = UInt8((r * a + 127) / 255)
            }
        }
        return image(px, p.side)
    }

    /// 影子：照角色的外形往下移一點、往外一圈一圈淡淡地疊，邊才會軟。縮得很小再放大，等於把外形暈開
    private static func shadow(_ p: Figure.Painted, d: Double) -> (CGImage?, Double) {
        let dy = 1 + d * 0.05, blur = 2 + d * 0.05, pad = (dy + blur * 2.2).rounded(.up), wide = d + pad * 2, q = max(1, blur / 2.4)
        let n = max(2, Int((wide / q).rounded())), cell = wide / Double(n)
        var one = [Double](repeating: 0, count: n * n)
        for j in 0..<n { for i in 0..<n {
            var sum = 0.0
            for b in 0..<3 { for a in 0..<3 {
                let x = ((Double(i) + (Double(a) + 0.5) / 3) * cell - pad) / d, y = ((Double(j) + (Double(b) + 0.5) / 3) * cell - pad - dy) / d
                guard x >= 0, x < 1, y >= 0, y < 1 else { continue }
                sum += Double(p.data[(Int(y * Double(p.side)) * p.side + Int(x * Double(p.side))) * 4 + 3])
            } }
            one[j * n + i] = sum / 9 / 255
        } }
        func at(_ x: Double, _ y: Double) -> Double {
            let i = Int(x.rounded(.down)), j = Int(y.rounded(.down)), u = x - Double(i), v = y - Double(j)
            func g(_ i: Int, _ j: Int) -> Double { i < 0 || j < 0 || i >= n || j >= n ? 0 : one[j * n + i] }
            return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
        }
        let far = blur * 0.9 / q
        let turns = [(0.0, 0.0)] + (0..<12).map { k in let a = Double(k) / 12 * 6.2832; return (cos(a) * far, sin(a) * far) }
        var px = [UInt8](repeating: 0, count: n * n * 4)
        for j in 0..<n { for i in 0..<n {
            var a = 0.0
            for t in turns { a += (1 - a) * at(Double(i) - t.0, Double(j) - t.1) / 13 }
            let k = a * 0.22, o = (j * n + i) * 4
            px[o] = UInt8(15 * k); px[o + 1] = UInt8(17 * k); px[o + 2] = UInt8(20 * k); px[o + 3] = UInt8((k * 255).rounded())
        } }
        return (image(px, n), pad)
    }
}
