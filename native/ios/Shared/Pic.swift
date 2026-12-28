import ImageIO
import SwiftUI
import UIKit

/// 大腦給的照片：src 圖檔、cut 去了背、r 寬高比、pg 放在哪一頁的顏色最清楚
struct Shot: Decodable, Hashable {
    var src: String, cut: Bool, r: Double, pg: String
    var spare: String?          // 沒有照片、讀不到的時候改放這一張（VIP 自己的店）；沒給＝店裡的標誌
    var ratio: CGFloat { r > 0.05 && r < 20 ? r : 1 }
}

/// 大腦畫的圖案，一筆：d 路徑、f 填色、s 線的顏色、w 線多粗、r 線頭是圓的、o 濃淡
struct ArtPen: Decodable, Equatable { var d: String, f: String?, s: String?, w: Double?, r: Bool?, o: Double? }
struct ArtSheet: Decodable { var w: Double, h: Double, list: [ArtPen] }

/// 圖片：app 裡帶的、網路上的、客人自己拍的（data:，太大的只給代號 pic:）、大腦畫的（art:）都從這裡拿。縮到剛好要用的大小才放進記憶體，用過的留著
final class Pics: @unchecked Sendable {
    static let shared = Pics()
    static let logo = "media/logo-cat.png"
    private let kept = NSCache<NSString, UIImage>()
    private let net: URLSession
    /// 客人附給老闆看的照片：網址裡有後台的鑰匙，拿過就算了，不留在手機的硬碟裡
    private let quiet: URLSession

    init() {
        kept.totalCostLimit = 120 << 20
        let c = URLSessionConfiguration.default
        c.urlCache = URLCache(memoryCapacity: 8 << 20, diskCapacity: 300 << 20)
        c.requestCachePolicy = .returnCacheDataElseLoad
        c.timeoutIntervalForRequest = 20
        net = URLSession(configuration: c)
        let q = URLSessionConfiguration.ephemeral
        q.urlCache = nil; q.requestCachePolicy = .reloadIgnoringLocalCacheData; q.timeoutIntervalForRequest = 20
        quiet = URLSession(configuration: q)
    }
    private func key(_ src: String, _ px: Int) -> NSString { "\(px)|\(src)" as NSString }
    /// 要畫 size 這麼大、螢幕是 scale 倍的：縮到哪一種大小
    static func fit(_ size: CGFloat, _ scale: CGFloat) -> Int { let want = Int(size * max(1, scale)); return [160, 320, 480, 720, 1080, 1600].first { $0 >= want } ?? 1600 }
    /// 已經準備好的（第一格畫面就放得出來，不會閃）
    func ready(_ src: String, _ px: Int) -> UIImage? { kept.object(forKey: key(src, px)) }

    func load(_ src: String, _ px: Int) async -> UIImage? {
        if let had = ready(src, px) { return had }
        let from: String
        if src.hasPrefix("pic:") { from = await Shell.current?.picture(src) ?? "" } else { from = src }          // 代號：跟大腦拿真的那一張
        guard !from.isEmpty, !from.hasPrefix("pic:") else { return nil }
        let image: UIImage?
        if from.hasPrefix("art:") { image = await Task.detached(priority: .userInitiated) { Self.draw(from, px) }.value }
        else {
            guard let data = await bytes(from, own: from != src), !Task.isCancelled else { return nil }
            image = await Task.detached(priority: .userInitiated) { Self.shrink(data, px) }.value
        }
        if let image { kept.setObject(image, forKey: key(src, px), cost: Int(image.size.width * image.size.height * image.scale * image.scale * 4)) }
        return image
    }
    private func bytes(_ src: String, own hidden: Bool) async -> Data? {
        if Launch.blind, ["media/cut/", "media/p/", "media/week/"].contains(where: { src.contains($0) }) { return nil }
        if src.hasPrefix("data:") { return src.firstIndex(of: ",").flatMap { Data(base64Encoded: String(src[src.index(after: $0)...])) } }
        if src.hasPrefix("https://") {
            guard let u = URL(string: src), let (d, r) = try? await (hidden ? quiet : net).data(from: u), (r as? HTTPURLResponse)?.statusCode == 200 else { return nil }
            return d
        }
        return src.hasPrefix("http") ? nil : try? Data(contentsOf: Pack.file(src))
    }
    /// 大腦畫的小圖（沒有照片的商品）：一筆一筆照著畫
    private static func draw(_ src: String, _ px: Int) -> UIImage? {
        guard let a = try? JSONDecoder().decode(ArtSheet.self, from: Data(src.dropFirst(4).utf8)), a.w > 0, a.h > 0 else { return nil }
        let k = CGFloat(px) / CGFloat(max(a.w, a.h)), how = UIGraphicsImageRendererFormat()
        how.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: CGFloat(a.w) * k, height: CGFloat(a.h) * k), format: how).image { c in
            let g = c.cgContext
            g.scaleBy(x: k, y: k)
            for p in a.list {
                let line = Path(svg: p.d).cgPath
                g.setAlpha(CGFloat(p.o ?? 1))
                if let f = p.f { g.addPath(line); g.setFillColor(UIColor(Color(hex: f)).cgColor); g.fillPath() }
                if let s = p.s {
                    g.addPath(line); g.setStrokeColor(UIColor(Color(hex: s)).cgColor); g.setLineWidth(CGFloat(p.w ?? 1))
                    if p.r == true { g.setLineCap(.round); g.setLineJoin(.round) }
                    g.strokePath()
                }
            }
        }
    }
    /// 解開的時候就縮好，不會先把一張大圖整個放進記憶體
    private static func shrink(_ data: Data, _ px: Int) -> UIImage? {
        guard let s = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        let o: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: px]
        return CGImageSourceCreateThumbnailAtIndex(s, 0, o as CFDictionary).map { UIImage(cgImage: $0) }
    }
}

/// 影子：往下 y、糊 r、多濃 a（跟網頁版 drop-shadow 的數字一樣，糊的要寫一半）
struct Fall: Equatable { var y: CGFloat, r: CGFloat, a: Double, color = "#341e13" }

/// 沒有照片、讀不到照片的時候放什麼。card：店裡的標誌，直接放在格子的底色上｜sheet：標誌放在一張白紙上｜page：寫「圖片準備中」（商品頁的大圖）
enum Miss { case card, sheet, page }

/// 一張商品照。去了背的直接壓在底色上、有一點影子；沒去背的整張放，不切掉任何一邊
struct Pic: View {
    let shot: Shot
    var size: CGFloat = 200          // 大概會畫多大（只決定要縮到多少，不決定排版）
    var shadow = true
    var fill = false                 // 沒去背的照片：true＝填滿格子（會切到邊）
    var fall: Fall? = nil            // 影子要照哪一種（沒寫＝照大小算）
    var wash: Color? = nil           // 沒去背的照片：白底染成格子的底色，看起來就像放在格子上（網頁版的 multiply）
    var curve: CGFloat = 0           // 照片自己的圓角（格子的圓角另外算）
    var miss: Miss? = nil            // 沒有照片的時候放什麼（沒寫＝有 wash 的是 card，其他的是 sheet）

    @Environment(\.displayScale) private var scale
    @State private var image: UIImage?
    @State private var gone = false                          // 讀不到，已經換成備用的
    @State private var failed = false                        // 備用的也沒有
    private var none: Bool { shot.src == Pics.logo || (gone && shot.spare == nil) }

    private var px: Int { Pics.fit(size, scale) }
    private var drop: Fall { fall ?? Fall(y: size * 0.035, r: max(3, size * 0.035), a: 0.16, color: "#14110f") }

    var body: some View {
        ZStack {
            if let image = image ?? Pics.shared.ready(shot.src, px) {
                if none { LogoSheet(image: image, miss: miss ?? (wash == nil ? .sheet : .card)).transition(.opacity) }
                else { Image(uiImage: image).resizable().interpolation(.high)
                    .aspectRatio(contentMode: fill && !shot.cut ? .fill : .fit).colorMultiply(shot.cut ? .white : wash ?? .white).clipShape(RoundedRectangle(cornerRadius: curve, style: .continuous).inset(by: curve > 0 ? 0 : -400))
                    .shadow(color: Color(hex: drop.color).opacity(shadow && shot.cut ? drop.a : 0), radius: drop.r, x: fall == nil ? size * 0.012 : 0, y: drop.y)
                    .transition(.opacity) }
            } else if failed {
                VStack(spacing: 6) { Image(systemName: "photo").font(.title3); Text("圖片準備中").font(.tiny) }.foregroundStyle(Color.ink2)
            } else { Color.clear }
        }
        .task(id: "\(px)\(shot.src)") {
            if let had = Pics.shared.ready(shot.src, px) { image = had; gone = false; return }
            var got = await Pics.shared.load(shot.src, px)
            let lost = got == nil
            if lost, miss != .page { got = await Pics.shared.load(shot.spare ?? Pics.logo, px) }
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.18)) { image = got; gone = lost; failed = got == nil }
        }
        .accessibilityHidden(true)
    }
}
/// 店裡的標誌，整個放進來、四邊留一點（網頁版的 .is-miss）
private struct LogoSheet: View {
    let image: UIImage, miss: Miss
    var body: some View {
        GeometryReader { g in
            Image(uiImage: image).resizable().interpolation(.high).aspectRatio(contentMode: .fit)
                .padding(g.size.width * 0.14).frame(width: g.size.width, height: g.size.height)
                .background(miss == .card ? Color.clear : Color.paper)
        }
    }
}
