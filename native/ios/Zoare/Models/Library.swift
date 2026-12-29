import Foundation

// 商品庫、公式：大腦給的內容（native/brain/shop/library.js、formulas.js）

/// 點了可以篩的一顆：名字、有幾款
struct Pick: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }

struct Library: Decodable, Equatable {
    struct Goods: Decodable, Equatable { var title: String, text: String, todo: Int }
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, shot: Shot, tag: Mark, had: String?, left: String, warn: Bool, cost: String, price: Int, gain: Gain, on: Bool, own: Bool }
    struct WaitRow: Decodable, Equatable { var item: String, name: String, shot: Shot, text: String, order: String }
    struct Wait: Decodable, Equatable { var text: String, rows: [WaitRow] }
    var zone: String, zones: [Named], rule: String, count: Int, platform: String, plats: [Plat], rows: [Row]
    var goods: Goods?
    var own: Words?
    var guide: [Words]?
    var wait: Wait?
}
/// 還沒叫貨的那一塊
struct Locked: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var item: String, name: String, shot: Shot, route: String, cost: String?, price: String?, note: String?, go: String; var id: String { item } }
    var n: Int, total: Int, source: String, cat: String, sources: [Pick], cats: [Pick], more: Int, rows: [Row]
}
struct Sources: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
    var rows: [Row]
}

/// 我的公式
struct Formulas: Decodable, Equatable {
    struct Sold: Decodable, Equatable { var title: String, text: String, price: Int }
    struct Pair: Decodable, Equatable { var k: String, v: String }
    struct Row: Decodable, Equatable, Identifiable { var id: String, op: String, name: String, text: String, used: String, price: Int, gain: Gain }
    struct Head: Decodable, Equatable, Identifiable { var id: String, name: String, mark: String, tone: String, fee: String, on: Bool, paid: Bool; var plat: Plat { Plat(id: id, name: name, mark: mark, tone: tone, fee: fee, on: on) } }
    struct Cell: Decodable, Equatable { var price: String, gain: String, warn: Bool, bad: Bool }
    struct Line: Decodable, Equatable, Identifiable { var id: String, name: String, formula: String, cells: [Cell] }
    struct Table: Decodable, Equatable { var plats: [Head], rows: [Line] }
    var costs: [Int], at: Int, price: Int, lines: [Pair], title: String, sub: String, rows: [Row], off: [Plat]
    var plat: Sold?
    var table: Table?
}
/// 編輯公式。gone＝已經刪掉了
struct FormulaEdit: Decodable, Equatable {
    struct Live: Decodable, Equatable { var item: String, name: String, shot: Shot, cost: String, price: Int, gain: Gain }
    struct Try: Decodable, Equatable, Identifiable { var item: String, name: String, shot: Shot, size: String, price: Int, gain: Gain, text: String, warn: String?; var id: String { item } }
    struct Mode: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
    struct It: Decodable, Equatable {
        var isNew: Bool, name: String, mode: String, value: Double, round: String, minProfit: Double, vals: [String: Double], text: String, modes: [Mode], min: Double, max: Double, step: Double, label: String, marks: [Double], say: String, rounds: [Named], from: String, to: Int, tries: [Try], only: Bool
        var live: Live?
        var using: String?
        var drop: Sure?
    }
    var gone: Bool, it: It?
}
/// 選一個公式：每一列附一個算好的例子
struct FormulaPick: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, op: String, name: String, text: String, price: Int, gain: String }
    var title: String, at: String, note: String, rows: [Row]
}
struct PlatEdit: Decodable, Equatable {
    struct It: Decodable, Equatable { var plat: Plat, feePct: Double, feeFix: Double, text: String }
    var it: It?
}
/// 售價怎麼算的
struct HowTo: Decodable, Equatable {
    struct Step: Decodable, Equatable { var text: String, n: String, more: String }
    struct Pair: Decodable, Equatable { var k: String, v: String }
    struct It: Decodable, Equatable { var item: String, name: String, shot: Shot, tag: Mark, steps: [Step], rows: [Pair], sum: String, less: String, bad: Bool, from: String?, lead: String?, profit: Int?, pct: String?, warn: String?, retail: String?, source: String? }
    var it: It?
}
struct Saved: Decodable, Equatable { var ok: Bool, field: String, text: String }
