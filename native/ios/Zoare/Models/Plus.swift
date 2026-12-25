import Foundation

// 整理喊單：大腦給的內容（native/brain/shop/plusone.js）

struct Plus: Decodable, Equatable {
    struct Said: Decodable, Equatable, Identifiable { var id: String, state: String, who: String, qty: Int, mark: String, what: String, more: String, fix: Bool, key: String? }   // state：ok 看懂、cancel 他要取消、unknown 看不懂
    struct Draft: Decodable, Equatable { var can: Int, title: String, sub: String, bad: String, rows: [Said] }
    struct Pick: Decodable, Equatable, Identifiable { var id: String, item: String, name: String, shot: Shot, price: String }
    struct LostRow: Decodable, Equatable, Identifiable { var id: String, who: String, title: String, text: String, contact: String }
    struct Lost: Decodable, Equatable { var title: String, rows: [LostRow], cut: String? }
    struct Sum: Decodable, Equatable { var pieces: Int, total: Int, profit: Int, note: String? }
    struct Goods: Decodable, Equatable { var item: String, name: String, shot: Shot, qty: Int, need: String, hot: Bool, picks: String?, pct: Int?, more: String?, have: String?, go: String? }
    struct Mine: Decodable, Equatable, Identifiable { var id: String, name: String, qty: Int }
    struct Buyer: Decodable, Equatable { var who: String, link: Bool, wants: String, sum: Int, fee: String, text: String, ways: [Held.Way], notes: [String], lines: [Mine], how: String, said: String }
    struct Pickup: Decodable, Equatable, Identifiable { var id: String, name: String, fee: String }
    struct Fill: Decodable, Equatable { var text: String, inCart: Bool }
    var steps: [String], step: Int, hint: String, can: Bool, demo: Bool, empty: String, picks: [Pick], short: Bool, items: [Goods], buyers: [Buyer], pickups: [Pickup], none: Bool
    var draft: Draft?
    var lost: Lost?
    var wait: String?
    var state: String?
    var closed: String?
    var sum: Sum?
    var finish: Sure?
    var clear: Sure?
    var fill: Fill?
}
