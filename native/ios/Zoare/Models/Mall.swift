import Foundation

// 我的商城：大腦給的內容（native/brain/shop/mall.js、mallkit.js）

/// 在哪個平台賣：一個代表字（tone 是顏色）、手續費一句話
struct Plat: Decodable, Equatable, Identifiable { var id: String, name: String, mark: String, tone: String, fee: String, on: Bool }
/// 賺多少：tone now 正常｜need 賺太少｜hot 賠錢｜none 沒填進貨價
struct Gain: Decodable, Equatable { var tone: String, warn: Bool, word: String, n: String, pct: String }
/// 要去哪一頁
struct Dest: Decodable, Equatable { var name: String, id: String }
/// 客人已經下的單（只能看）：一位一列，聯絡方式可以複製
struct Held: Decodable, Equatable {
    struct Way: Decodable, Equatable { var contact: String, how: String, note: String }
    struct One: Decodable, Equatable { var who: String, what: String, total: Int, ways: [Way] }
    var title: String, go: String, foot: String, list: [One]
}

struct Mall: Decodable, Equatable {
    struct What: Decodable, Equatable { var icon: String, title: String, text: String }
    struct Gate: Decodable, Equatable { var title: [String], sub: String, part: String, text: String, go: String?, what: [What], demo: Bool, face: Store, held: Held? }
    struct Nums: Decodable, Equatable { var on: Int, pieces: Int, profit: Int }
    struct Tool: Decodable, Equatable, Identifiable { var id: String, icon: String, page: String, title: String, text: String, route: String, params: Args }
    struct Other: Decodable, Equatable { var title: String, text: String, take: Sure }
    struct Go: Decodable, Equatable { var text: String, name: String, id: String }
    struct Paused: Decodable, Equatable { var why: String, go: Go? }
    struct Row: Decodable, Equatable, Identifiable { var id: String, item: String, name: String, shot: Shot, price: Int, gain: Gain, on: Bool, off: Bool, plats: [Plat], room: String, warn: Bool, paused: Paused? }
    struct Lack: Decodable, Equatable, Identifiable { var id: String, item: String, name: String, shot: Shot, text: String, more: String?, n: Int?, go: Dest? }
    struct Bag: Decodable, Equatable { var done: Bool, text: String }
    struct Need: Decodable, Equatable { var title: String, text: String, rows: [Lack], cart: Bag? }
    struct Wait: Decodable, Equatable { var title: String, text: String, shots: [Shot], order: String }
    struct List: Decodable, Equatable { var sub: String, rows: [Row], none: Words? }
    struct Shop: Decodable, Equatable {
        var name: String, size: Double, line: String, open: Bool, word: String, face: Store, tools: [Tool]
        var nums: Nums?
        var guide: [Words]?
        var cta: String?
        var other: Other?
        var news: Words?
        var cut: Words?
        var need: Need?
        var wait: Wait?
        var list: List?
    }
    var gate: Gate?
    var shop: Shop?
}
/// 還不能開的人，打開商城裡的任何一頁都先看到說明
struct Lock: Decodable, Equatable { var gate: Mall.Gate? }

/// 開店三步
struct MallStart: Decodable, Equatable {
    struct Max: Decodable, Equatable { var name: Int, line: Int }
    struct Formula: Decodable, Equatable, Identifiable { var id: String, op: String, name: String, text: String }
    struct Sample: Decodable, Equatable { var item: String, name: String, shot: Shot, price: Int, gain: Gain, cost: String }
    struct Kept: Decodable, Equatable { var title: String, text: String, held: Held? }
    var steps: [String], max: Max, colors: [Theme.Choice], formula: String, formulas: [Formula], plats: [Plat], demo: Bool, face: Store
    var sample: Sample?
    var kept: Kept?
}
/// 一鍵換風格那一排
struct Looks: Decodable, Equatable {
    struct One: Decodable, Equatable, Identifiable { var id: String, name: String, note: String, face: Store }
    var at: String, color: String, list: [One]
}
/// 開張了
struct Opened: Decodable, Equatable { var name: String, title: String, text: String, go: String, n: Int, shots: [Shot] }
/// 他的店在另一支手機
struct Away: Decodable, Equatable { var title: String, text: String, go: String }
