import Foundation

// 上架的商品、自己量尺寸：大腦給的內容（native/brain/shop/listing.js）

/// 衣服的尺寸表：一個尺寸一列
struct SizeTable: Decodable, Equatable {
    struct Line: Decodable, Equatable { var size: String, v: [String] }
    var cols: [String], rows: [Line]
}
struct Listing: Decodable, Equatable {
    struct Paused: Decodable, Equatable { var text: String, order: String? }
    struct Formula: Decodable, Equatable { var id: String, op: String, name: String, text: String }
    struct Step: Decodable, Equatable { var text: String, n: String, more: String }
    struct Side: Decodable, Equatable, Identifiable { var id: String, name: String, on: Bool }
    struct Line: Decodable, Equatable { var plat: Plat, price: String, cut: String, keep: Int, minus: Bool, low: Bool }
    struct Promo: Decodable, Equatable { var can: Bool, text: String, store: String, head: String, open: String, soon: String, url: String?, more: String? }
    struct It: Decodable, Equatable {
        var item: String, name: String, shot: Shot, title: String, big: Int, by: [String], page: String, tall: Bool, tag: Mark, own: Bool, price: Int, gain: Gain, sub: String, room: String, over: Bool, on: Bool
        var byOwn: Bool, formula: Formula, steps: [Step], hint: String, low: Bool, back: String, most: Int, plats: [Side], platSay: String, last: String, rows: [Line], sizeText: String, edit: String, measured: Bool
        var deadline: String, deadlineMax: Int, tabs: [Named], at: String, copy: String, copyOk: Bool, copied: String, said: String, n: Int, drop: Sure
        var route: String?
        var warn: String?
        var paused: Paused?
        var stock: String?
        var ownText: String?
        var freight: String?
        var chart: SizeTable?
        var size: SizeBlock?
        var none: String?
        var promo: Promo?
    }
    var gone: Bool, it: It?
}
/// 自己量尺寸：寬深高，或一張尺寸表
struct SizeForm: Decodable, Equatable {
    struct Box: Decodable, Equatable { var bad: [String], warn: String, seen: String }
    struct Place: Decodable, Equatable, Identifiable { var id: String, on: Bool, can: Bool }
    struct Table: Decodable, Equatable { var places: [Place], cols: [String], rows: [Named], bad: [String], warn: String, note: String, first: String }
    var box: Box?
    var table: Table?
}
struct Measure: Decodable, Equatable {
    struct It: Decodable, Equatable { var wear: Bool, sizes: [String], had: Bool, dims: [String: String], cols: [String], cells: [String: String] }
    var it: It?
}
struct Done: Decodable, Equatable { var ok: Bool, text: String }
struct Flipped: Decodable, Equatable { var on: Bool, why: String?, say: String? }
