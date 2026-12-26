import PhotosUI
import SwiftUI

/// 從相簿選的照片：在這支手機上縮小、壓到放得下，才拿去用
enum Photo {
    /// 用途不一樣、大小也不一樣：招牌裁成正方形、封面寬一點、商品整張留著；許願的給老闆看清楚就好；bot 的角色小小一張、去背的照樣去背
    enum Kind {
        case logo, cover, item, wish, bot
        var sides: [CGFloat] { switch self { case .logo: [320, 240, 180]; case .cover: [960, 800, 640, 480]; case .item: [720, 600, 480, 360]; case .wish: [1000, 800, 600, 420]; case .bot: [240, 200, 160] } }
        /// 裁成寬 ÷ 高；0＝不裁
        var ratio: CGFloat { switch self { case .logo, .bot: 1; case .cover: 1.5; case .item, .wish: 0 } }
    }
    struct Ready: Sendable { var seen: UIImage, url: String }        // url：data:image/jpeg;base64,…
    /// 整串字最多多長（跟 app/js/data/seller.js 的 picOne 一樣）
    static let most = 160_000

    /// 去了背的（有透明的地方）
    private static func clear(_ im: UIImage) -> Bool { switch im.cgImage?.alphaInfo { case .first?, .last?, .premultipliedFirst?, .premultipliedLast?: true; default: false } }
    /// 從中間裁好，長邊一級一級縮小、一點一點壓，直到放得下。去背的圖先鋪白，不然會變黑底（bot 的角色留著透明）
    static func shrink(_ im: UIImage, _ kind: Kind, most: Int = most) -> Ready? {
        let w = im.size.width, h = im.size.height
        guard w > 0, h > 0 else { return nil }
        let want = kind.ratio > 0 ? kind.ratio : w / h, cw = min(w, h * want), ch = min(h, w / want), keep = kind == .bot && clear(im)
        for side in kind.sides {
            let k = min(1, side / max(cw, ch)), size = CGSize(width: max(1, (cw * k).rounded()), height: max(1, (ch * k).rounded())), f = UIGraphicsImageRendererFormat()
            f.scale = 1
            f.opaque = !keep
            let small = UIGraphicsImageRenderer(size: size, format: f).image { c in
                if !keep { UIColor.white.setFill(); c.fill(CGRect(origin: .zero, size: size)) }
                im.draw(in: CGRect(x: -(w - cw) / 2 * k, y: -(h - ch) / 2 * k, width: w * k, height: h * k))
            }
            if keep { if let d = small.pngData() { let url = "data:image/png;base64," + d.base64EncodedString(); if url.count <= most { return Ready(seen: small, url: url) } }; continue }
            for q in [0.82, 0.72, 0.6, 0.48] { if let d = small.jpegData(compressionQuality: q) { let url = "data:image/jpeg;base64," + d.base64EncodedString(); if url.count <= most { return Ready(seen: small, url: url) } } }
        }
        return nil
    }
}

/// 一顆按鈕：打開相簿、縮小好、交出來。做不到就說為什麼，原本的不動
struct PhotoButton: View {
    let kind: Photo.Kind, label: String
    var most = Photo.most
    var back: Color? = nil
    let done: (Photo.Ready) -> Void
    @Environment(Shell.self) private var shell
    @State private var item: PhotosPickerItem?
    @State private var busy = false
    var body: some View {
        PhotosPicker(selection: $item, matching: .images) { HStack(spacing: 7) { if busy { ProgressView().controlSize(.small) } else { Image(systemName: "camera") }; Text(busy ? "整理照片…" : label) } }
            .buttonStyle(ZoButton(kind: .soft, back: back)).disabled(busy).onChange(of: item) { _, i in if let i { item = nil; load(i) } }
    }
    private func load(_ i: PhotosPickerItem) {
        busy = true
        Task {
            let data = try? await i.loadTransferable(type: Data.self), kind = kind, most = most
            let im = data.flatMap { UIImage(data: $0) }
            if let im {
                if let r = await Task.detached(priority: .userInitiated, operation: { Photo.shrink(im, kind, most: most) }).value { done(r) }
                else { shell.say("這張照片壓不到放得下的大小，換一張試試看", icon: "alert") }
            } else { shell.say("這張照片讀不出來，換一張試試看", icon: "alert") }
            busy = false
        }
    }
}
