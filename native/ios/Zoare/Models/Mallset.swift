import Foundation

// 商城設定：大腦給的內容（native/brain/shop/mallset.js）

struct Mallset: Decodable, Equatable {
    struct Most: Decodable, Equatable { var name: Int, lineId: Int, intro: Int, deadline: Int }
    struct Pickup: Decodable, Equatable, Identifiable { var id: String, name: String, note: String, on: Bool, fee: Int, say: String }
    struct Side: Decodable, Equatable { var plat: Plat, say: String }
    var has: Bool, open: Bool, word: String, text: String, name: String, lineId: String, intro: String, deadline: String, max: Most, pickups: [Pickup], plats: [Side], rules: [String], move: String, reset: String, ask: Sure, busy: String, foot: String
}
