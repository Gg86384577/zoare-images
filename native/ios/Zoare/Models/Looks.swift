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
    /// go＝還沒選，按了帶他去選；bare＝這時候最下面只剩一顆按鈕
    struct Cta: Decodable, Equatable { var ok: Bool, go: Bool, bare: Bool, sum: Int?, lead: String, note: String, label: String }

    var id: String, name: String, title: String, nice: String, big: Int, series: String, by: [String], shots: [Shot], pg: String, badge: Mark, fav: Bool, share: Share, line: String
    var state: String, stateName: String, until: Until?, price: Int?, fee: String?, priceSay: Bold?, rows: [Row], size: SizeBlock?, ask: Ask, mode: String, modes: [Option], modeTitle: String, note: String?
    var variants: [Variant]?, varSub: String?, one: One?, picks: Args, cost: Fees?, steps: [Step], rules: [String], more: [Card], back: String?, cta: Cta
}

struct Look: Decodable, Equatable {
    struct Vip: Decodable, Equatable { var title: String, text: String?, go: Bool }
    /// 怎麼選：好幾色、好幾種尺寸的是一張表（一列一個顏色，cells 是每個尺寸一格）；不然就一列一種（key 那一種的名字，直接調件數）
    struct Plan: Decodable, Equatable {
        struct Cell: Decodable, Equatable { var size: String, key: String }
        struct Line: Decodable, Equatable { var name: String, dot: String?, note: String?, key: String?, cells: [Cell] }
        var kind: String, title: String, say: String, cols: [String], rows: [Line]
    }
    /// 最下面那一條：note 小字、sum 多少錢（沒有就寫 word）、label 按鈕上的字、ok 可以加入了
    struct Bar: Decodable, Equatable { var ok: Bool, note: String, sum: Int?, word: String?, label: String }
    struct Col: Decodable, Equatable { var k: String, letter: String }
    struct Size: Decodable, Equatable { var size: String, v: [String] }
    struct How: Decodable, Equatable { var letter: String, k: String, text: String }
    struct Arrow: Decodable, Equatable { var x1: Double, y1: Double, x2: Double, y2: Double, cx: Double, cy: Double, letter: String }
    struct Draw: Decodable, Equatable { var d: String, w: Double, h: Double, s: Double, x: Double, y: Double, ox: Double, cell: Double, scale: String, marks: [Arrow] }
    struct Chart: Decodable, Equatable { var cols: [Col], rows: [Size], how: [How], foot: [String], draw: Draw? }

    var id: String, name: String, title: String, nice: String, series: String, by: [String], shots: [Shot], pg: String, badge: Mark, fav: Bool, share: Share, line: String
    var price: Int?, say: String, quote: String?, vip: Vip?, plan: Plan, chart: Chart?, n: Int, bar: Bar, quoteAsk: Ask?, rows: [Row], ask: Ask, more: [Card], all: Int
}
