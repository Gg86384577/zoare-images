import Foundation

// 購物車、結帳、訂單：大腦給的內容（native/brain/shop/cart.js、checkout.js、order.js）
// 一行 var 寫好幾個的時候，第一個不要放「可以沒有」的（String?）：Swift 6.3 會編不過

/// 有的頁可能找不到（訂單不見了、商品下架了）：找不到只有 gone 一句話，找得到就整份都有
struct Maybe<T: Decodable & Equatable>: Decodable, Equatable {
    var gone: String?, it: T?
    private enum Key: String, CodingKey { case gone }
    init(from d: Decoder) throws {
        gone = try d.container(keyedBy: Key.self).decodeIfPresent(String.self, forKey: .gone)
        it = gone == nil ? try T(from: d) : nil
    }
}
struct Words: Decodable, Equatable { var title: String, text: String }
struct Named: Decodable, Equatable, Identifiable { var id: String, name: String }
struct Option: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
/// 再問一次「真的要嗎」的面板
struct Sure: Decodable, Equatable { var title: String, text: String, yes: String, no: String }

// MARK: 購物車

/// 空的只有 empty 和 hot；有東西就是一整張 Cart
struct CartPage: Decodable, Equatable {
    var unseen: String?, empty: Words?, hot: [Card]?, full: Cart?
    private enum Key: String, CodingKey { case line, unseen, empty, hot }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: Key.self)
        unseen = try c.decodeIfPresent(String.self, forKey: .unseen)
        empty = try c.decodeIfPresent(Words.self, forKey: .empty)
        hot = try c.decodeIfPresent([Card].self, forKey: .hot)
        full = empty == nil ? try Cart(from: d) : nil
    }
}
struct Cart: Decodable, Equatable {
    struct Zone: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }
    struct Hero: Decodable, Equatable { var free: Bool, have: Int, need: Int, money: Bool, of: String, cells: Bool, pct: Double, ok: Bool, stamp: Bool, tag: String, vip: Bool, early: String?, head: String, sub: String, more: String? }
    struct Plan: Decodable, Equatable { var id: String, name: String, text: String, n: Int, per: String, vip: Bool, mono: String }
    struct Good: Decodable, Equatable { var id: String, route: String, name: String, meta: String, shot: Shot, end: Double?, qty: Int, u: Int, minus: Bool, plus: Bool, sub: Int, small: Bool, variant: String, mode: String, trouble: String? }
    struct Line: Decodable, Equatable, Identifiable { var key: String, plan: Plan?, good: Good?; var id: String { key } }
    struct Group: Decodable, Equatable, Identifiable { var id: String, title: String, num: String?, pct: Int?, full: Bool, text: String, lines: [Line] }
    struct Up: Decodable, Equatable { var save: Int, text: String }
    struct Tier: Decodable, Equatable, Identifiable { var id: String, name: String, rule: String, n: Int, unit: String, fee: String, on: Bool }
    struct Rules: Decodable, Equatable { var tiers: [Tier], notes: [String] }
    struct Kilo: Decodable, Equatable { var kg: Int, n: Int }
    struct ShipHelp: Decodable, Equatable { var dom: Int, domText: String, intlText: String, eg: [Kilo], foot: String }

    var line: String, lines: [Zone], sub: String, hero: Hero, count: String, groups: [Group]
    var money: [[String]], ship: String, perks: [String], total: Int, up: Up?, ok: Bool, why: String?, spot: String?, rules: Rules, help: ShipHelp
}

// MARK: 結帳

/// 還不能結帳只有 blocked；可以就是一整份 Checkout
struct CheckoutPage: Decodable, Equatable {
    var line: String, blocked: [String]?, form: Checkout?
    private enum Key: String, CodingKey { case line, blocked }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: Key.self)
        line = try c.decode(String.self, forKey: .line)
        blocked = try c.decodeIfPresent([String].self, forKey: .blocked)
        form = blocked == nil ? try Checkout(from: d) : nil
    }
}
struct Checkout: Decodable, Equatable {
    struct Line: Decodable, Equatable, Identifiable { var key: String, thumb: Mini, name: String, text: String, n: Int; var id: String { key } }
    struct Field: Decodable, Equatable, Identifiable { var id: String, label: String, place: String, max: Int, value: String, hint: String, bad: String? }
    struct Credit: Decodable, Equatable { var amt: Int, id: String?, title: String?, text: String }
    struct Coupon: Decodable, Equatable { var dom: Int, intl: Int, text: String }
    struct Rule: Decodable, Equatable { var name: String, rules: [String] }
    struct Notes: Decodable, Equatable { var list: [Rule], many: String? }
    struct Group: Decodable, Equatable { var name: String, pct: Int }
    struct When: Decodable, Equatable { var title: String, text: String, n: String?, word: String?, pools: [Group]? }

    var line: String, ships: Bool, head: String, thumbs: [Mini], lines: [Line], money: [[String]], total: Int
    var fields: [Field], ways: [Option], credit: Credit?, coupon: Coupon?, notes: Notes?, when: [When], whenNote: String, last: String
}

// MARK: 付款、訂單

struct Pay: Decodable, Equatable {
    struct Row: Decodable, Equatable { var k: String, v: String, copy: String?, href: String? }
    var state: String, title: String?, total: Int, five: String?, text: String?, line: Bool, live: Bool, label: String?, hint: String?, go: String?, rows: [Row]
}
/// 一張訂單裡的一組（湊單組、女裝、跳樓大拍賣…）走到哪
struct Batch: Decodable, Equatable, Identifiable {
    var id: String, title: String, num: Bool, pct: Int, bar: Bool, live: Bool, tag: String, eta: String?, text: String, trk: String?, count: String?, thumbs: [Mini]
}
struct Paid: Decodable, Equatable {
    struct After: Decodable, Equatable { var groups: [Batch], say: String?, title: String?, sub: String?, note: String? }
    var id: String, at: String, title: String, text: String, step: Int, seal: String, label: String, total: Int, stub: String, thumbs: [Mini], pay: Pay?, after: After?
}
struct Orders: Decodable, Equatable {
    struct Filter: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }
    struct Steps: Decodable, Equatable { var text: String, states: [String] }
    struct One: Decodable, Equatable, Identifiable { var id: String, label: String, pg: String, say: String, thumbs: [Mini], total: Int, mini: Steps?, track: String?, eta: String?, text: String, act: String, first: Bool }
    var at: String, title: String, sub: String, filters: [Filter], empty: Words?, list: [One]
}
struct Order: Decodable, Equatable {
    struct Track: Decodable, Equatable { var no: String, text: String }
    struct Way: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, text: String }
    struct Ship: Decodable, Equatable { var text: String, at: String?, ways: [Way] }
    struct Fee: Decodable, Equatable { var title: String, total: Int?, text: String?, act: String?, go: String?, main: Bool, id: String?, ask: String? }
    struct Parts: Decodable, Equatable { var title: String, sub: String?, groups: [Batch] }
    struct Soon: Decodable, Equatable { var tag: String, when: String, date: Bool, why: String }
    struct Line: Decodable, Equatable, Identifiable { var key: String, thumb: Mini, name: String, text: [String], n: Int, id: String?, route: String? }
    struct Log: Decodable, Equatable { var label: String, note: String, state: String, at: String? }

    var id: String, line: String, zone: String, pg: String, head: [String], eta: String?, next: String, seal: String?, off: Bool, thumbs: [Mini], steps: [Station]?
    var track: Track?, pay: Pay?, ask: Ship?, fee: Fee?, parts: Parts?, soon: Soon?, lines: [Line], money: [[String]], total: Int, noShip: String?, due: String?
    var log: [Log], pickup: Words?, help: String, cancel: Sure?
}
struct FeeForm: Decodable, Equatable { var amount: String, note: String?, rules: [String], hint: String, agree: String, go: String }
