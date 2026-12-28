import Foundation

// 我的、湊單進度、會員、許願、說明：大腦給的內容（native/brain/shop/me.js、pools.js、member.js、wish.js、help.js）

struct Me: Decodable, Equatable {
    struct Group: Decodable, Equatable, Identifiable { var id: String, name: String, pct: Int, n: String, state: String, shots: [Shot], order: String? }
    struct Owe: Decodable, Equatable, Identifiable { var id: String, title: String, text: String }
    struct Ship: Decodable, Equatable, Identifiable { var id: String, need: Bool, tag: String, when: String, date: Bool, why: String, no: String, shots: [Shot], order: String }
    struct Stat: Decodable, Equatable { var label: String, n: Int, status: String, need: Bool }
    struct Row: Decodable, Equatable, Identifiable { var id: String, title: String, text: String, dot: Bool }
    struct Setting: Decodable, Equatable, Identifiable { var id: String, title: String, text: String }
    struct Pass: Decodable, Equatable { var tier: String, who: String, name: String, rule: String, dom: Int, intl: Int, money: Int, until: String?, days: Int?, more: String, none: String?, go: String? }
    struct Demo: Decodable, Equatable {
        struct Reset: Decodable, Equatable { var row: String, title: String, text: String, yes: String, no: String, done: String }
        var at: String, tiers: [Named], text: String, cover: String, reset: Reset
    }

    var notes: NoteBoard?
    var settings: [Setting]
    var all: String, why: String?, any: Bool, note: String?, pools: [Group], unpaid: [Owe], ships: [Ship], stats: [Stat], rows: [Row], pass: Pass?, favs: [Card], user: String, demo: Demo?
}

struct Pools: Decodable, Equatable {
    struct Step: Decodable, Equatable { var label: String, note: String }
    struct Kpi: Decodable, Equatable { var n: Int, label: String, unit: String }
    struct One: Decodable, Equatable, Identifiable { var id: String, name: String, pct: Int, full: Bool, small: Bool, n: String, state: String?, wait: Bool, shots: [Shot] }
    struct Bunch: Decodable, Equatable, Identifiable { var id: String, title: String, sub: String, list: [One] }
    var why: String, steps: [Step], kpis: [Kpi], none: Words?, mineTitle: String, mineSub: String, parts: [Bunch]
}
struct PoolSheet: Decodable, Equatable {
    struct Item: Decodable, Equatable, Identifiable { var id: String, name: String, unit: String, n: Int, shot: Shot }
    var id: String, title: String, pct: Int, state: String, goal: String, say: String, items: [Item], more: String?
}

/// 會員那一頁：賣方案的 app 是比一比、選方案（plans）；不賣的只說他現在的會員怎麼樣（mine）
struct MemberPage: Decodable, Equatable {
    var mine: MyPass?, plans: Member?
    private enum Key: String, CodingKey { case mine }
    init(from d: Decoder) throws {
        mine = try d.container(keyedBy: Key.self).decodeIfPresent(MyPass.self, forKey: .mine)
        plans = mine == nil ? try Member(from: d) : nil
    }
}
struct MyPass: Decodable, Equatable { var title: String, lead: String, pass: Me.Pass?, part: String, rows: [[String]], notes: [String] }
struct Member: Decodable, Equatable {
    struct Col: Decodable, Equatable, Identifiable { var id: String, name: String, sub: String, on: Bool }
    struct Cell: Decodable, Equatable { var no: Bool, strong: Bool, n: Int?, big: String?, unit: String?, text: String?, sub: String? }
    struct Line: Decodable, Equatable { var k: String, cells: [Cell] }
    struct Step: Decodable, Equatable { var n: Int, save: Int, pct: Double, say: String }
    struct Calc: Decodable, Equatable { var avg: String, fee: String, start: Int, steps: [Step], bag: String? }
    struct Plan: Decodable, Equatable, Identifiable { var id: String, title: String, n: Int, per: String, text: String, days: String?, inCart: Bool, on: Bool, off: Bool, why: String?, pg: String }
    struct Cta: Decodable, Equatable { var ok: Bool, sum: Int, note: String, label: String, done: Bool }
    var lead: [String], only: String, honest: String, cols: [Col], rows: [Line], calc: Calc, tiers: [Plan], tierNote: String, packs: [Plan], packNote: String, tier: String, pack: String, cta: Cta, bag: Int
}

struct Wish: Decodable, Equatable {
    struct Zone: Decodable, Equatable, Identifiable { var id: String, name: String, ask: String, quick: [Int] }
    struct Max: Decodable, Equatable { var text: Int, pic: Int }
    struct Say: Decodable, Equatable { var zone: String, from: String, qtyPlace: String, qtyHint: String, when: String, whenHint: String, text: String, textPlace: String, link: String, linkPlace: String, linkHint: String, pic: String, picHint: String }
    struct Reply: Decodable, Equatable { var head: String, text: String }
    struct Item: Decodable, Equatable { var route: String, id: String }
    struct One: Decodable, Equatable, Identifiable { var id: String, label: String, good: Bool, `where`: String, text: String, plan: String, img: String?, link: String?, host: String, said: Reply?, wait: String?, item: Item?, ask: Ask?, drop: Sure }
    var lead: [String], live: Bool, n: Int, fresh: Int, zone: String, demo: String?, foot: String, none: Words, zones: [Zone], from: [Named], when: [Named], max: Max, say: Say, list: [One]
}

struct Help: Decodable, Equatable {
    struct Chapter: Decodable, Equatable, Identifiable { var id: String, name: String, no: Int, title: String }
    struct Steps: Decodable, Equatable, Identifiable { var id: String, name: String, list: [Words] }
    struct Group: Decodable, Equatable { var name: String, demo: [Int], full: [String], going: String, text: String, rows: [[String]], go: String }
    struct Kind: Decodable, Equatable { var marks: [Mark], text: String }
    struct Stock: Decodable, Equatable { var rows: [Kind], title: String, text: String }
    struct Kilo: Decodable, Equatable { var kg: Int, fee: Int, math: String, sum: Int }
    struct Ship: Decodable, Equatable { var text: String, ask: String, dom: Int, rows: [String], sum: String, note: String, coupon: String, kgs: [Kilo] }
    struct Pay: Decodable, Equatable { var rows: [[String]], five: [String], text: String }
    struct Tier: Decodable, Equatable { var name: String, mine: Bool, fee: Int?, per: String, text: String }
    struct Tiers: Decodable, Equatable { var rows: [Tier], note: String, go: String }
    struct Contact: Decodable, Equatable { var label: String, go: String }
    var lead: [String], line: String, lineId: String, chapters: [Chapter], steps: [Steps], pool: Group, stock: Stock, ship: Ship, pay: Pay, member: Tiers?, defect: [Words], contact: Contact
}
