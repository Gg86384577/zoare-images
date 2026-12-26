import Foundation

// bot 角色的畫法，跟網頁版 core/figure.js 同一套算式（brain/tests/figure.test.mjs 會一點一點比對）。
// 每個造型存的不是圖片，是它的「形狀」：media/bots/造型.webp 裡有 8 格灰階，記著每一點朝哪個方向、有多亮、是哪個部位。
// 材質和顏色在手機上即時算，所以 50 個造型 × 5 種材質 × 任何顏色都不用另外存圖。眼睛不在圖裡（FaceView 畫，才能眨、能看旁邊）。

typealias RGB = SIMD3<Double>

/// 一個造型的形狀：七格灰階（side × side），和身體的範圍
struct Figure {
    static let side = 288
    private(set) var nx: [UInt8], ny: [UInt8], light: [UInt8], alpha: [UInt8], deep: [UInt8], glass: [UInt8], glow: [UInt8]
    private(set) var box = (x0: 0.0, y0: 0.0, x1: 0.0, y1: 0.0)

    /// px＝整張圖的 RGBA（1152 × 576）。只看紅色那一格，三個顏色本來就一樣
    init?(rgba px: [UInt8], wide: Int = side * 4) {
        let s = Self.side, n = s * s
        guard px.count >= wide * s * 2 * 4 else { return nil }
        func cell(_ k: Int) -> [UInt8] {
            let x0 = (k % 4) * s, y0 = (k / 4) * s
            return [UInt8](unsafeUninitializedCapacity: n) { out, count in
                px.withUnsafeBufferPointer { p in
                    for j in 0..<s { var o = ((y0 + j) * wide + x0) * 4; for i in 0..<s { out[j * s + i] = p[o]; o += 4 } }
                }
                count = n
            }
        }
        /// 朝向抹平一點點：壓縮留下的小格子才不會讓反光的邊變鋸齒
        func soften(_ a: inout [UInt8]) {
            var t = [UInt8](repeating: 0, count: n)
            for i in 1..<(n - 1) { t[i] = UInt8((Int(a[i - 1]) + 2 * Int(a[i]) + Int(a[i + 1]) + 2) >> 2) }
            for i in s..<(n - s) { a[i] = UInt8((Int(t[i - s]) + 2 * Int(t[i]) + Int(t[i + s]) + 2) >> 2) }
        }
        /// 灰階壓縮過不會剛好是 0：把「幾乎是 0」的當 0，邊邊才乾淨
        func clean(_ a: [UInt8]) -> [UInt8] { a.map { $0 < 10 ? 0 : $0 } }
        nx = cell(0); ny = cell(1); light = cell(2); alpha = cell(3); deep = clean(cell(4)); glass = clean(cell(5)); glow = clean(cell(6))
        soften(&nx); soften(&ny)
        var a = s, b = s, c = 0, d = 0
        for j in 0..<s { for i in 0..<s where alpha[j * s + i] > 12 { a = min(a, i); b = min(b, j); c = max(c, i); d = max(d, j) } }
        box = (Double(a), Double(b), Double(c + 1), Double(d + 1))
    }

    // MARK: 上色

    /// 畫好的一張：RGBA，side × side
    struct Painted { var data: [UInt8], side: Int }

    /// colors＝[亮的那頭, 深的那頭, 第三色]。step 2 就是一半大小（小張臉用，快四倍）
    func paint(_ mat: String, _ colors: [String], step: Int = 1) -> Painted {
        let S = Self.side, side = S / step, m = Mat(rawValue: mat) ?? .matte, m2 = m == .aurora ? Mat.matte : m
        let c = colors.map(Self.lin), A = c[0], B = c[1], C = c[2]
        let D1 = mix(A, B, 0.72) * 0.8, D2 = B * mix(RGB(repeating: 0.42), RGB(repeating: 0.62), B)
        let sx = 2 / (box.x1 - box.x0), sy = 2 / (box.y1 - box.y0)
        var out = [UInt8](repeating: 0, count: side * side * 4)
        out.withUnsafeMutableBufferPointer { out in
            nx.withUnsafeBufferPointer { nx in ny.withUnsafeBufferPointer { ny in light.withUnsafeBufferPointer { light in alpha.withUnsafeBufferPointer { alpha in
                deep.withUnsafeBufferPointer { deep in glass.withUnsafeBufferPointer { glass in glow.withUnsafeBufferPointer { glow in
                    for j in 0..<side {
                        for i in 0..<side {
                            let px = i * step, py = j * step, p = py * S + px, o = (j * side + i) * 4
                            let a = step == 1 ? Double(alpha[p]) : Double(Int(alpha[p]) + Int(alpha[p + 1]) + Int(alpha[p + S]) + Int(alpha[p + S + 1])) / 4
                            if a < 2 { continue }
                            var x = Double(nx[p]) / 127.5 - 1, y = Double(ny[p]) / 127.5 - 1
                            let r2 = x * x + y * y, z = r2 < 1 ? (1 - r2).squareRoot() : 0
                            if r2 > 1 { let r = r2.squareRoot(); x /= r; y /= r }
                            let l = min(1.25, (Double(light[p]) / 255) * 1.3 / 0.95), u = (Double(px) + 0.5 - box.x0) * sx - 1, v = (Double(py) + 0.5 - box.y0) * sy - 1
                            let dp = Double(deep[p]) / 255, gs = Double(glass[p]) / 255, gw = Double(glow[p]) / 255, body = max(0, 1 - dp - gs - gw)
                            var sum = RGB()
                            if body > 0.004 { sum += Self.enc(m.at(x, y, z, l, u, v, A, B, C)) * body }
                            if dp > 0.004 { sum += Self.enc(m2.at(x, y, z, l, u, v, D1, D2, C)) * dp }
                            if gs > 0.004 {                                  // 深色玻璃：面罩、螢幕、鼻子
                                let t = ss(-1, 1, v), h = hi(x, y, z), s = ss(0.9, 0.95, h) * 0.2 + power(h, 8) * 0.05, e = ss(0.55, 1, 1 - z) * 0.28
                                sum += Self.enc(mix(RGB(0.03, 0.036, 0.075), RGB(0.004, 0.005, 0.014), t) + s + C * e) * gs
                            }
                            if gw > 0.004 { sum += Self.enc(mix(C, .one, 0.35) * (0.8 + 0.3 * l)) * gw }
                            out[o] = byte(sum.x); out[o + 1] = byte(sum.y); out[o + 2] = byte(sum.z); out[o + 3] = byte(a)
                        }
                    }
                } } }
            } } } }
        }
        return Painted(data: out, side: side)
    }

    /// 眼睛那一帶有多亮（0–1）：太暗就用白眼睛，不然用深色的
    static func tone(_ p: Painted, ex: [Double], ey: Double) -> Double {
        let r = max(2, Int((Double(p.side) * 0.04).rounded())), y = Int((ey * Double(p.side)).rounded())
        var sum = 0.0, n = 0
        for e in ex {
            let x = Int((e * Double(p.side)).rounded())
            for j in -r..<r { for i in -r..<r {
                let o = ((y + j) * p.side + x + i) * 4
                guard o >= 0, o + 3 < p.data.count, p.data[o + 3] > 200 else { continue }
                sum += 0.2126 * dec(Double(p.data[o]) / 255) + 0.7152 * dec(Double(p.data[o + 1]) / 255) + 0.0722 * dec(Double(p.data[o + 2]) / 255)
                n += 1
            } }
        }
        return n > 0 ? sum / Double(n) : 1
    }

    // MARK: 顏色的換算（畫面上的數字 ↔ 真正的亮度）

    static func dec(_ x: Double) -> Double { x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4) }
    private static let table: [Double] = (0...4096).map { i in let x = Double(i) / 4096; return ((x <= 0.0031308 ? x * 12.92 : 1.055 * pow(x, 1 / 2.4) - 0.055) * 255).rounded() }
    private static func enc(_ v: RGB) -> RGB { table.withUnsafeBufferPointer { t in RGB(t[at(v.x)], t[at(v.y)], t[at(v.z)]) } }
    private static func at(_ x: Double) -> Int { Int(min(max(x, 0), 1) * 4096 + 0.5) }
    /// #rrggbb → 真正的亮度
    static func lin(_ hex: String) -> RGB {
        let n = Int(hex.dropFirst(), radix: 16) ?? 0
        return RGB(dec(Double((n >> 16) & 255) / 255), dec(Double((n >> 8) & 255) / 255), dec(Double(n & 255) / 255))
    }
}

// MARK: 五種材質

/// 一點的顏色。x y z 是朝向（z 朝著你）、l 是柔光、u v 是在身體範圍裡的位置（-1…1，左上是 -1,-1）
private enum Mat: String {
    case matte, jelly, holo, metal, aurora

    @inline(__always) func at(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        switch self {
        case .matte: return Self.matte(x, y, z, l, u, v, A, B, C)
        case .jelly: return Self.jelly(x, y, z, l, u, v, A, B, C)
        case .holo: return Self.holo(x, y, z, l, u, v, A, B, C)
        case .metal: return Self.metal(x, y, z, l, u, v, A, B, C)
        case .aurora: return Self.aurora(x, y, z, l, u, v, A, B, C)
        }
    }

    /// 霧面：斜斜的漸層，邊緣一圈反光
    static func matte(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        let fr = 1 - z, g = ss(-0.95, 0.95, v * 0.8 + u * 0.24), sh = ss(0.35, 1, 1 - l) * 0.75, lit = 0.42 + 0.7 * l
        let rim = ss(0.45, 1, fr) * ss(-0.2, 0.9, x * 0.75 + y * 0.2) * 0.62, h = 0.1 * power(hi(x, y, z), 6)
        let base = mix(mix(A, B, g), B * B * 1.1, sh) * lit
        return mix(base, C * 1.05, rim) + h
    }
    /// 果凍：左上角一點亮光，光穿過去在右下角亮起來
    static func jelly(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        let fr = 1 - z, h = hi(x, y, z), du = u - 0.3, dv = v - 0.52
        let core = ss(1.45, 0.05, (du * du + dv * dv).squareRoot()), top = ss(-0.2, -1, v) * 0.4
        let edge = ss(0.28, 0.92, fr) * 0.62, lean = unit(x * 0.45 - y * 0.78), thru = lean * lean * ss(0.98, 0.4, fr) * 0.55, lit = 0.8 + 0.24 * l
        let spot = ss(0.915, 0.972, h) * 0.92, soft = 0.16 * power(h, 9), rim = ss(0.74, 1, fr) * (0.3 + 0.45 * ss(-0.2, 0.8, y))
        let s = RGB(pow(max(B.x, 0.02), 1.18), pow(max(B.y, 0.02), 1.18), pow(max(B.z, 0.02), 1.18))
        var c = mix(mix(s * 0.86, mix(A, .one, 0.1), core * 0.92), mix(A, B, 0.45), top)
        c = (mix(c, s * 0.7, edge) + mix(A, .one, 0.3) * thru) * lit
        return mix(mix(c, .one, spot) + soft, mix(A, .one, 0.6), rim)
    }
    /// 幻彩：顏色跟著角度變，像泡泡
    static func holo(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        let fr = 1 - z, h = hi(x, y, z), g = ss(-0.95, 0.95, v * 0.8 + u * 0.24) * 0.85
        let t = (0.95 * pow(fr, 0.75) + 0.3 * y + 0.24 * x + 0.22 * v + 0.42) * 1.12
        let k = 0.4 + 0.42 * ss(0.03, 0.85, fr), lit = 0.62 + 0.46 * l, spot = ss(0.915, 0.975, h) * 0.8, soft = 0.18 * power(h, 9), rim = ss(0.8, 1, fr) * 0.45
        func film(_ i: Double) -> Double { Figure.dec(0.4 + 0.6 * (0.5 + 0.5 * cos(6.2832 * (t + i * 0.333)))) }
        let c = mix(mix(mix(A, B, g), RGB(film(0), film(1), film(2)), k), .one, 0.08) * lit
        return mix(mix(c, .one, spot) + soft, mix(C, .one, 0.3), rim)
    }
    /// 金屬：上面亮、中間一條暗、下面又亮
    static func metal(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        let fr = 1 - z, h = hi(x, y, z), g = ss(-0.95, 0.95, v * 0.8 + u * 0.24) * 0.8
        let w = 2 * z * y + 0.16 + 0.22 * x * z + 0.05 * sin(u * 3.1 + v * 1.7)
        var env = 0.58 + 0.42 * ss(0.1, 0.62, w) - 0.34 * ss(0.7, 1, w)
        env += -0.5 * ss(0.06, -0.1, w) * ss(-0.42, -0.16, w) + 0.26 * ss(-0.3, -0.62, w) - 0.4 * ss(-0.72, -1, w)
        env = mix(min(1.15, max(0.05, env)), 1.18, ss(0.9, 0.965, h) * 0.9) * (0.62 + 0.42 * l)
        let b = mix(A, B, g), top = max(b.x, b.y, b.z, 0.05), rim = ss(0.72, 1, fr) * 0.5
        return mix(mix(RGB(0.93, 0.965, 1), b / top, 0.62) * env, C * 1.05, rim)
    }
    /// 流光：幾團顏色在裡面流
    static func aurora(_ x: Double, _ y: Double, _ z: Double, _ l: Double, _ u: Double, _ v: Double, _ A: RGB, _ B: RGB, _ C: RGB) -> RGB {
        let wu = u + 0.22 * sin(v * 2.6 + 0.6) + 0.18 * x, wv = v + 0.2 * sin(u * 2.9 + 1.4) - 0.18 * y
        func q(_ bx: Double, _ by: Double, _ r: Double, _ k: Double) -> Double { let a = wu - bx, b = wv - by; return k * exp(-(a * a + b * b) / (r * r * 0.42)) }
        let a = q(-0.55, -0.6, 0.95, 1), c = q(0.62, -0.35, 0.8, 1), d = q(-0.5, 0.55, 0.85, 0.95), b = q(0.45, 0.7, 0.95, 1.15), w = q(0.05, -0.05, 0.42, 0.55)
        let lit = 0.7 + 0.38 * l, rim = ss(0.5, 1, 1 - z) * 0.55, soft = 0.14 * power(hi(x, y, z), 7)
        var sum = A * a
        sum += C * c
        sum += mix(B, C, 0.35) * d
        sum += B * b
        sum += mix(A, .one, 0.65) * w
        return mix(sum / (a + b + c + d + w + 1e-4) * lit, mix(C, .one, 0.45), rim) + soft
    }
}

// MARK: 算式裡的小工具

@inline(__always) private func unit(_ x: Double) -> Double { x < 0 ? 0 : x > 1 ? 1 : x }
@inline(__always) private func ss(_ a: Double, _ b: Double, _ x: Double) -> Double { let t = unit((x - a) / (b - a)); return t * t * (3 - 2 * t) }
@inline(__always) private func mix(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }
@inline(__always) private func mix(_ a: RGB, _ b: RGB, _ t: Double) -> RGB { a + (b - a) * t }
@inline(__always) private func mix(_ a: RGB, _ b: RGB, _ t: RGB) -> RGB { a + (b - a) * t }
@inline(__always) private func hi(_ x: Double, _ y: Double, _ z: Double) -> Double { unit(x * -0.52 + y * 0.62 + z * 0.59) }
@inline(__always) private func power(_ x: Double, _ n: Int) -> Double { var r = 1.0; for _ in 0..<n { r *= x }; return r }
/// 四捨六入五成雙，跟網頁的畫布一樣
@inline(__always) private func byte(_ x: Double) -> UInt8 { UInt8(min(max(x.rounded(.toNearestOrEven), 0), 255)) }
