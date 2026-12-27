import Foundation

// 大腦（native/brain/shop）給每一頁的內容。欄位名字跟那邊一樣；少一個欄位、型別不一樣，native/brain/tests/shape.test.mjs 會抓到。

struct Cost: Decodable, Equatable { var n: Int?, words: String?, vip: Int?, fee: String? }
struct LineTab: Decodable, Equatable, Identifiable { var id: String, name: String, short: String, pg: String }

/// 商品卡
struct Card: Decodable, Equatable, Identifiable {
    var id: String, route: String, line: String, name: String, series: String, shot: Shot, price: Cost, badge: Mark
    var meta: String?, end: Double?, size: String?, fav: Bool
}
/// 一條湊單進度
struct Pool: Decodable, Equatable, Identifiable { var id: String, label: String, code: String, pct: Int, text: String, target: String }

// MARK: 首頁

struct Home: Decodable, Equatable {
    var line: String, lines: [LineTab], ready: Bool, missing: Bool, news: [News], wish: String
    var jp: Wholesale?, daigou: Proxy?, women: Women?

    struct News: Decodable, Equatable { var d: String, t: String }
    struct Cat: Decodable, Equatable, Identifiable { var id: String, name: String, shot: Shot }
    struct Status: Decodable, Equatable { var text: String, dot: String, orders: Bool }

    struct Wholesale: Decodable, Equatable {
        struct Cover: Decodable, Equatable { var id: String, name: String, shot: Shot, price: Cost, title: String, until: Double?, plain: String, under: String, unit: Int, have: Int }
        struct Belt: Decodable, Equatable { var hint: String, pools: [Pool], status: Status }
        struct Sale: Decodable, Equatable { var shot: Shot, text: String }
        struct Fresh: Decodable, Equatable { var title: String, n: Int, items: [Card] }
        struct Vip: Decodable, Equatable { var `is`: Bool, shot: Shot, n: Int, was: Int, title: String, text: String, go: String }
        var total: Int, cover: Cover?, belt: Belt, cats: [Cat], closing: [Card], clr: Sale?, fresh: Fresh, hot: [Card], vip: Vip?
    }
    struct Proxy: Decodable, Equatable {
        struct Row: Decodable, Equatable, Identifiable { var id: String, route: String, name: String, series: String, shot: Shot, price: Cost, badge: Mark, state: String, how: String, openAt: Double?, closeAt: Double?, tags: [String] }
        struct Fee: Decodable, Equatable { var buy: [[String]], `self`: [[String]], note: String }
        var open: [Row], front: Card?, soon: [Row], closed: [Row], ways: [[String]], fee: Fee
    }
    struct Women: Decodable, Equatable {
        var min: Int, front: Card?, items: [Look]
        struct Look: Decodable, Equatable, Identifiable { var id: String, route: String, line: String, name: String, series: String, shot: Shot, price: Cost, badge: Mark, meta: String?, size: String?, fav: Bool, priced: Bool }
    }
}

// MARK: 逛逛

struct Browse: Decodable, Equatable {
    struct Sort: Decodable, Equatable, Identifiable { var id: String, name: String, note: String }
    struct Pick: Decodable, Equatable, Identifiable { var key: String, id: String, name: String }
    struct Sizes: Decodable, Equatable {
        struct Opt: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, note: String }
        var key: String, title: String, word: String, all: Int, opts: [Opt], note: String
    }
    struct Named: Decodable, Equatable { var id: String, name: String }
    struct Note: Decodable, Equatable { var lead: String, text: String, go: String?, tier: Named? }
    struct Empty: Decodable, Equatable {
        struct Other: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }
        var title: String, text: String, loose: Int, others: [Other], ideas: [String]
    }
    var line: String, lines: [LineTab], ready: Bool, missing: Bool, title: String, within: String?, count: Int, all: Int, filtered: Bool?
    var items: [Card], cats: [Home.Cat], sorts: [Sort], picks: [Pick], sizes: Sizes?, pool: Named?, note: Note?, empty: Empty?
}

// MARK: 商品頁（三種共用的部分）

struct Share: Decodable, Equatable { var name: String, url: String, text: String, line: String, real: Bool }
struct Row: Decodable, Equatable { var k: String, b: String?, v: String?, ask: Bool }
struct Ask: Decodable, Equatable, Hashable { var title: String, lead: String, message: String, zone: String }

struct SizeBlock: Decodable, Equatable {
    struct Ref: Decodable, Equatable, Identifiable { var id: String, name: String, note: String, w: Double, h: Double }
    struct Board: Decodable, Equatable { var shot: Shot, w: Double, h: Double, wText: String?, hText: String?, exact: Bool, boxed: Bool, refs: [Ref], at: String }
    struct KV: Decodable, Equatable { var k: String, v: String }
    var text: String, board: Board?, nums: [KV], rows: [KV], foot: String
}

struct Product: Decodable, Equatable {
    struct Vip: Decodable, Equatable { var title: String, text: String, go: Bool }
    struct Unit: Decodable, Equatable { var title: String, text: String, u: Int, groups: Int, next: String }
    struct Lot: Decodable, Equatable { var small: Bool, title: String, n: Int, lines: [String] }
    struct Rule: Decodable, Equatable { var text: String, ok: Bool, pct: Int?, sum: String?, tail: String?, go: String? }
    struct PoolPart: Decodable, Equatable { var title: String, pool: Pool?, lead: String?, text: String?, notes: [String] }
    struct Family: Decodable, Equatable { struct One: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, shot: Shot }; var title: String, n: Int, items: [One] }
    struct Sell: Decodable, Equatable { var text: String, label: String?, go: String?, params: Args }
    struct Cta: Decodable, Equatable { var ok: Bool, note: String, sum: Int, label: String, minus: Bool, plus: Bool }

    var gone: String?
    var id: String?, name: String?, title: String?, series: String?, by: [String]?, shots: [Shot]?, pg: String?, badge: Mark?, fav: Bool?, share: Share?
    var until: Double?, closed: Bool?, soldOut: Bool?, left: String?, price: Int?, tag: String?, vip: Vip?, planned: String?
    var rows: [Row]?, size: SizeBlock?, unit: Unit?, lots: [Lot]?, lotNote: String?, rule: Rule?, pool: PoolPart?, family: Family?, more: [Card]?
    var sell: Sell?, qty: Int?, small: Bool?, cta: Cta?, ask: Ask?
}
