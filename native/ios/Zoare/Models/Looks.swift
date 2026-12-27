import Foundation

// 代購、女裝的商品頁：大腦給的內容（native/brain/shop/dproduct.js、wproduct.js）

struct Proxy: Decodable, Equatable {
    struct Until: Decodable, Equatable { var at: Double, word: String }
    struct Bold: Decodable, Equatable { var b: String, t: String }
    struct Variant: Decodable, Equatable, Identifiable { var id: String, name: String, img: String?, at: Int, note: String, full: Bool, n: Int, step: Bool, plus: Bool, most: String, tag: String, lit: Bool }
    struct One: Decodable, Equatable { var id: String, n: Int, minus: Bool, plus: Bool }
    struct Fee: Decodable, Equatable { var title: String, n: Int?, about: Bool, word: String, text: String, main: Bool }
    struct Fees: Decodable, Equatable { var sub: String, parts: [Fee], note: String? }
    struct Step: Decodable, Equatable { var icon: String, label: String, note: String }
    struct Cta: Decodable, Equatable { var ok: Bool, sum: Int?, lead: String, note: String, label: String }

    var id: String, name: String, title: String, series: String, by: [String], shots: [Shot], pg: String, badge: Mark, fav: Bool, share: Share, line: String
    var state: String, stateName: String, until: Until?, price: Int?, fee: String?, priceSay: Bold?, rows: [Row], size: SizeBlock?, ask: Ask, mode: String, modes: [Option], modeTitle: String, note: String?
    var variants: [Variant]?, varSub: String?, one: One?, picks: Args, cost: Fees?, steps: [Step], rules: [String], more: [Card], cta: Cta
}

struct Look: Decodable, Equatable {
    struct Vip: Decodable, Equatable { var title: String, text: String, go: Bool }
    struct Col: Decodable, Equatable { var k: String, letter: String }
    struct Size: Decodable, Equatable { var size: String, v: [String] }
    struct How: Decodable, Equatable { var letter: String, k: String, text: String }
    struct Arrow: Decodable, Equatable { var x1: Double, y1: Double, x2: Double, y2: Double, cx: Double, cy: Double, letter: String }
    struct Draw: Decodable, Equatable { var d: String, w: Double, h: Double, s: Double, x: Double, y: Double, ox: Double, cell: Double, scale: String, marks: [Arrow] }
    struct Chart: Decodable, Equatable { var cols: [Col], rows: [Size], how: [How], foot: [String], draw: Draw? }
    struct Rule: Decodable, Equatable { var title: String, pct: Int, text: String, ok: Bool }
    struct Cta: Decodable, Equatable { var ok: Bool, sum: Int?, note: String, label: String }

    var id: String, name: String, title: String, series: String, by: [String], shots: [Shot], pg: String, badge: Mark, fav: Bool, share: Share, line: String
    var price: Int?, quote: String?, vip: Vip?, rows: [Row], ask: Ask, chart: Chart?, chartRows: [Row], colors: [Named], sizes: [Named], color: String, size: String
    var ready: Bool, combo: String, key: String, rule: Rule, n: Int, cta: Cta, quoteAsk: Ask?, more: [Card]
}
