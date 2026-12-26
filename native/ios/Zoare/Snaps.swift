import SwiftUI
import UIKit

/// 小工具上的商品照：這裡先縮小存好（小工具不連網路，不會自己去抓照片）
@MainActor enum Snaps {
    static func all(_ data: Data) -> [String: () async -> Data?] {
        struct What: Decodable { var shots: [String: Shot] }
        guard let what = try? JSONDecoder().decode(What.self, from: data) else { return [:] }
        return what.shots.mapValues { s in { await small(s) } }
    }
    private static func small(_ s: Shot) async -> Data? {
        guard let i = await Pics.shared.load(s.src, 320) else { return nil }
        return s.cut ? i.pngData() : i.jpegData(compressionQuality: 0.86)
    }
}
