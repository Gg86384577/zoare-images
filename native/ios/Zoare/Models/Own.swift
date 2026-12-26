import Foundation

// 我自己的商品：一開始的樣子、填到現在客人會看到什麼（大腦 native/brain/shop/ownitem.js 給的）

struct OwnForm: Decodable, Equatable {
    struct Draft: Decodable, Equatable {
        var id: String, name: String, price: String, cost: String, kind: String, from: String, shipText: String, desc: String, cat: String, colors: [String], sizes: [String], material: String, wear: Bool
        var dims: [String: String], cols: [String], cells: [String: String]
        var stock: Int?                                            // 沒有就是不限量
    }
    struct Ships: Decodable, Equatable { var now: [String], pre: [String] }
    struct Most: Decodable, Equatable { var name: Int, desc: Int, ship: Int, material: Int, kinds: Int, qty: Int }
    struct It: Decodable, Equatable {
        var isNew: Bool, title: String, save: String, draft: Draft, cats: [String], wheres: [Named], ships: Ships, max: Most, note: String, say: OwnSay
        var pic: String?
        var drop: Sure?
    }
    var gone: Bool
    var it: It?
}
struct OwnSay: Decodable, Equatable {
    struct Gain: Decodable, Equatable { var title: String, sub: String, bad: Bool, n: Int? }
    var tag: Mark, when: String, left: String, ship: String, gain: Gain, canAsk: Bool, keep: String, colors: String, sizes: String, tile: Shot
    var warn: String?
}
/// 存的結果：沒存成的話，哪一格、為什麼
struct OwnSaved: Decodable, Equatable { var ok: Bool, field: String, text: String }
