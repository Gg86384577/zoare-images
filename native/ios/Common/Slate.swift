import SwiftUI
import UIKit
import WidgetKit

// app 和小工具兩邊都要用的：一份「現在的樣子」存在哪裡、同一張小工具放在不同地方要用什麼顏色。
// 小工具是另外一個小程式，看不到 app 裡面的東西。所以 app 把要顯示的先存到兩邊共用的資料夾，小工具只負責畫。

enum Slate {
    /// app 的代號（小工具的代號是「app 的代號.widgets」）
    private static let app: String = { let id = Bundle.main.bundleIdentifier ?? "app"; return id.hasSuffix(".widgets") ? String(id.dropLast(8)) : id }()
    /// 兩邊共用的資料夾。沒有簽名的測試版拿不到，就先放在自己這裡：app 裡面的預覽一樣看得到
    private static let folder: URL = (FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.\(app)") ?? URL.cachesDirectory).appendingPathComponent("glance", isDirectory: true)
    private static let file = folder.appendingPathComponent("now.json")
    private static func spot(_ k: String) -> URL { folder.appendingPathComponent("\(k).png") }

    static func read<T: Decodable>(_ type: T.Type = T.self) -> T? { (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    /// 手機鎖著的時候小工具也要畫得出來：第一次解鎖之後就讀得到
    static func save(_ data: Data) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    // 臉、商品照：app 先畫好，存成小小的圖
    static func has(_ k: String) -> Bool { FileManager.default.fileExists(atPath: spot(k).path) }
    static func art(_ k: String) -> UIImage? { k.isEmpty ? nil : UIImage(contentsOfFile: spot(k).path) }
    static func put(_ k: String, _ png: Data) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? png.write(to: spot(k), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    /// 小工具上「現在就去」那幾格的暗號：只有這支手機的 app 和小工具讀得到。別的 app、網頁也叫得出我們的連結，但是不知道它，就叫不動 bot
    static func pass() -> String {
        let at = folder.appendingPathComponent("pass")
        if let old = try? String(contentsOf: at, encoding: .utf8), old.count == 36 { return old }
        let new = UUID().uuidString
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        do { try Data(new.utf8).write(to: at, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]); return new } catch { return "" }
    }
    /// 用不到的圖清掉
    static func tidy(_ keep: Set<String>) {
        for f in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where f.pathExtension == "png" && !keep.contains(f.deletingPathExtension().lastPathComponent) { try? FileManager.default.removeItem(at: f) }
    }
}

/// 同一張小工具會出現在不同的地方：主畫面（有底色）、待機模式（黑的，沒有底色）、染色或透明的主畫面和鎖定畫面（系統全部畫成同一個顏色）
struct Coat {
    var ink: Color, soft: Color          // 字、比較不重要的字
    var under: Color                     // 疊在 ink 上面的東西
    var box: Color, track: Color         // 小格子的底、進度條還沒到的那一段
    var flat = false                     // 系統會把所有顏色蓋成同一個：不能靠顏色分，疊在一起的要有深淺
    static let page = Coat(ink: .ink, soft: .ink2, under: .paper, box: .white.opacity(0.58), track: .ink.opacity(0.13))
    static let night = Coat(ink: .white, soft: .white.opacity(0.74), under: .black, box: .white.opacity(0.16), track: .white.opacity(0.26))
    static let one = Coat(ink: .white, soft: .white.opacity(0.74), under: .white, box: .white.opacity(0.14), track: .white.opacity(0.28), flat: true)
}
/// 先看現在是在哪裡，再決定顏色。inside＝app 裡面的預覽：一律照主畫面的樣子
struct Dressed<C: View>: View {
    var inside = false
    @ViewBuilder let content: (Coat) -> C
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var base
    var body: some View { content(inside ? .page : mode != .fullColor ? .one : base ? .page : .night) }
}

/// app 畫好的一張圖。side＝臉有多大（圖比臉大一圈，影子才不會被切掉）
struct SlatePic: View {
    let k: String, side: CGFloat
    var body: some View {
        Color.clear.frame(width: side, height: side).overlay {
            if let i = Slate.art(k) { Self.own(Image(uiImage: i).resizable()).frame(width: side * 1.5, height: side * 1.5) } else { Circle().fill(Color.ink.opacity(0.1)).padding(side * 0.1) }
        }
        .accessibilityHidden(true)
    }
    /// 染色、透明的主畫面：照片和臉保留原本的顏色
    @ViewBuilder static func own(_ i: Image) -> some View { if #available(iOS 18.0, *) { i.widgetAccentedRenderingMode(.fullColor) } else { i } }
}
