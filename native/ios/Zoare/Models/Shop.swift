import Foundation

// 大腦（native/brain/shop）給每一頁的內容。欄位名字跟那邊一樣；少一個欄位、型別不一樣，native/brain/tests/shape.test.mjs 會抓到。

struct Cost: Decodable, Equatable { var n: Int?, words: String?, vip: Int?, fee: String? }
struct LineTab: Decodable, Equatable, Identifiable { var id: String, name: String, short: String, pg: String }

/// 商品卡。nice 卡片上寫的品名（短一點、換行換在詞中間），唸給人聽的用 name。
/// 女裝：dots 色點（兩個色碼＝上半身和袖子不同色）、more 還有幾色｜代購：time 現在能不能買、what 這是什麼錢、say 還有什麼錢要付、gone 已經結單
struct Card: Decodable, Equatable, Identifiable {
    /// 照字面放 text；或倒數到 at（lead 前面的字，done 到了之後寫什麼）
    struct Time: Decodable, Equatable { var text: String?, at: Double?, lead: String?, done: String?, tail: String? }
    var id: String, route: String, line: String, name: String, nice: String, series: String, shot: Shot, price: Cost, badge: Mark
    var meta: String?, end: Double?, size: String?, fav: Bool, dots: [String], more: Int, time: Time?, what: String?, say: String?, gone: Bool
}
/// 一條湊單進度
struct Pool: Decodable, Equatable, Identifiable { var id: String, label: String, code: String, pct: Int, text: String, target: String }

// MARK: 首頁

struct Home: Decodable, Equatable {
    struct News: Decodable, Equatable { var d: String, t: String }
    /// 封面上的一個：title 大標、spec 下面那一行；w、h 去背照最大畫多大（再大會糊）；unit 按鈕直接加入幾個，0 是去商品頁選；end 什麼時候結單
    struct Star: Decodable, Equatable, Identifiable { var id: String, route: String, name: String, shot: Shot, w: Int?, h: Int?, title: String, spec: String, price: Int, label: String, unit: Int, end: Double? }
    /// 封面：word 哪一個挖空的大字、say 旁白怎麼唸、news 右下角「新品 8 款」、go 按「看全部」帶去逛逛的條件、blank 還沒有商品的時候寫什麼
    struct Cover: Decodable, Equatable { var word: String, say: String, goods: [Star], news: String, go: Args, blank: String }
    /// 你的訂單現在怎樣；need 要不要你動手
    struct Say: Decodable, Equatable { var title: String, text: String, need: Bool }
    /// 一組的湊單進度；mine 有你付款的單
    struct Crowd: Decodable, Equatable, Identifiable { var id: String, label: String, pct: Int, note: String, mine: Bool }
    struct Face: Decodable, Equatable { var name: String, shot: Shot }
    /// 跳樓大拍賣：價格都一樣就只寫一次（one）
    struct Sale: Decodable, Equatable {
        struct One: Decodable, Equatable, Identifiable { var id: String, route: String, name: String, say: String, shot: Shot, price: Int }
        var text: String, one: Int?, goods: [One]
    }
    struct Rank: Decodable, Equatable, Identifiable { var id: String, route: String, name: String, nice: String, from: String, shot: Shot, price: Cost }
    struct Vip: Decodable, Equatable { var title: String, text: String, go: String }
    struct Step: Decodable, Equatable { var title: String, text: String }

    struct Wholesale: Decodable, Equatable { var total: Int, order: Say?, pools: [Crowd], faces: [Face], closing: [Card], sale: Sale?, hot: [Rank], vip: Vip?, steps: [Step] }
    /// tabs 照款式分，all 是最下面那一列「瀏覽全部 19 款」；quotes「還有 3 款沒標價，私訊報價」
    struct Women: Decodable, Equatable {
        struct Fact: Decodable, Equatable { var n: String, unit: String, text: String }
        struct Kind: Decodable, Equatable { var name: String, q: String, all: String, items: [Card] }
        var facts: [Fact], tabs: [Kind], quotes: String?
    }
    /// empty 現在一個都沒有；hint 要不要寫「代購費｜含代買」那兩行
    struct Proxy: Decodable, Equatable {
        struct Way: Decodable, Equatable { var title: String, lines: [String] }
        struct Fee: Decodable, Equatable { var buy: [[String]], own: [[String]], note: String }
        struct Gone: Decodable, Equatable, Identifiable { var id: String, route: String, name: String, nice: String, shot: Shot }
        var empty: Bool, hint: Bool, closing: [Card], soon: [Card], always: [Card], ways: [Way], fee: Fee, closed: [Gone]
    }
    var line: String, lines: [LineTab], find: String, wish: Browse.Wish, ready: Bool, missing: Bool, news: [News], cover: Cover
    var jp: Wholesale?, women: Women?, daigou: Proxy?
}

// MARK: 逛逛

struct Browse: Decodable, Equatable {
    struct Sort: Decodable, Equatable, Identifiable { var id: String, name: String, note: String }
    /// 上面那一排分類。key＝選了會換哪一個條件（女裝照款式 look，其他照分類 cat）、on 現在是哪一個、pics 要不要放圖
    struct Shelf: Decodable, Equatable {
        struct One: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, shot: Shot? }
        var key: String, on: String, pics: Bool, list: [One]
    }
    /// 現在加了哪些條件
    struct Pick: Decodable, Equatable { var key: String, name: String }
    struct Named: Decodable, Equatable { var id: String, name: String }
    struct Note: Decodable, Equatable { var lead: String, text: String, go: String?, tier: Named? }
    struct Empty: Decodable, Equatable {
        struct Other: Decodable, Equatable, Identifiable { var id: String, text: String }
        var title: String, text: String, loose: Int, go: String, others: [Other], ideas: [String]
    }
    /// 最後那隻小貓：找不到就許願
    struct Wish: Decodable, Equatable { var title: String, text: String, go: String, src: String }
    var line: String, lines: [LineTab], find: String, wish: Wish, ready: Bool, missing: Bool, title: String, within: String?, count: Int
    var items: [Card], shelf: Shelf, sorts: [Sort], sort: String, chosen: [Pick], note: Note?, empty: Empty?
}
/// 篩選面板：每一組條件、選了會剩幾款。on 這一組現在選了哪一個
struct Sift: Decodable, Equatable {
    struct Opt: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, dot: String? }
    struct Part: Decodable, Equatable { var key: String, title: String, note: String?, on: String, opts: [Opt] }
    var groups: [Part], count: Int, any: Bool
}

// MARK: 商品頁（三種共用的部分）

struct Share: Decodable, Equatable { var name: String, url: String, text: String, line: String, real: Bool }
struct Row: Decodable, Equatable { var k: String, b: String?, v: String?, ask: Bool }
struct Ask: Decodable, Equatable, Hashable { var title: String, lead: String, message: String, zone: String }

struct SizeBlock: Decodable, Equatable {
    struct Ref: Decodable, Equatable, Identifiable { var id: String, name: String, note: String, w: Double, h: Double }
    struct Board: Decodable, Equatable { var shot: Shot, w: Double, h: Double, wText: String?, hText: String?, exact: Bool, boxed: Bool, bare: Bool, refs: [Ref], at: String }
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
    var id: String?, name: String?, title: String?, nice: String?, big: Int?, series: String?, by: [String]?, shots: [Shot]?, pg: String?, badge: Mark?, fav: Bool?, share: Share?
    var until: Double?, closed: Bool?, soldOut: Bool?, left: String?, price: Int?, tag: String?, vip: Vip?, planned: String?
    var rows: [Row]?, size: SizeBlock?, unit: Unit?, lots: [Lot]?, lotNote: String?, rule: Rule?, pool: PoolPart?, family: Family?, more: [Card]?
    var sell: Sell?, qty: Int?, small: Bool?, cta: Cta?, ask: Ask?
}
