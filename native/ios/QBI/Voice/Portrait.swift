import SwiftUI
import UIKit

/// 小工具上 bot 的臉：這裡先畫好、存成圖（小工具不會畫臉）。長得一樣的只畫一次
@MainActor enum Portrait {
    /// 那一份裡面有哪些臉
    static func all(_ data: Data) -> [String: () async -> Data?] {
        struct Who: Decodable { var faces: [String: Face] }
        guard let who = try? JSONDecoder().decode(Who.self, from: data) else { return [:] }
        return who.faces.mapValues { f in { await still(f) } }
    }
    /// 一張不會動的臉。圖比臉大一圈（影子在臉的外面），小工具照同樣的比例放
    private static func still(_ f: Face) async -> Data? {
        let d: CGFloat = 56, room = d * 0.25
        let own = f.pic.isEmpty ? nil : await Pics.shared.load(f.pic, 320)
        let art = own != nil ? nil : await FaceArts.shared.load(FaceJob(look: f.look, mat: f.mat, fig: f.fig, step: 2, grey: f.st == "off", d: Int(d)), eyes: [f.ex - f.gap / 2, f.ex + f.gap / 2], ey: f.ey)
        let v = FaceBody(frame: CGRect(x: 0, y: 0, width: d, height: d))
        v.show(.init(face: f, art: art, own: own, d: d, flat: art == nil, still: true))
        let how = UIGraphicsImageRendererFormat()
        how.scale = 3; how.opaque = false
        return UIGraphicsImageRenderer(size: CGSize(width: d + room * 2, height: d + room * 2), format: how).pngData { c in c.cgContext.translateBy(x: room, y: room); v.layer.render(in: c.cgContext) }
    }
}
