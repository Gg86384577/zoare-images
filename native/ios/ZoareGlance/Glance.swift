import SwiftUI

// 商城小工具上看到的東西：app 存的那一份（大腦 native/brain/shop/glance.js 算好的）。
// 商城和它的小工具都會用到這個資料夾。

struct Glance: Decodable, Equatable {
    /// 一批貨走到哪：need 要他處理的、date 標題是日期、pct 還在湊單的湊到幾成
    struct Row: Decodable, Equatable, Identifiable {
        var key: String, order: String, need: Bool, tag: String, title: String, date: Bool, sub: String, shots: [String]
        var pct: Int?
        var id: String { key }
    }
    /// 一個快結單的商品。n 他的會員等級的價格；沒有標價的寫 words
    struct Soon: Decodable, Equatable, Identifiable {
        var id: String, name: String, series: String, end: Double, shot: String
        var n: Int?
        var words: String?
        var until: Date { Date(timeIntervalSince1970: end / 1000) }
    }
    struct Thing: Decodable, Equatable { var cut: Bool }
    var at: Double, demo: Bool, out: Bool, theme: Theme.Raw, todo: Int, more: Int, any: Bool, rows: [Row], soon: [Soon], shots: [String: Thing]

    static let plain = Theme.tomato
    static func == (a: Glance, b: Glance) -> Bool { a.at == b.at && a.out == b.out && a.rows == b.rows && a.soon == b.soon && a.todo == b.todo && a.theme.id == b.theme.id }
    /// 還沒結單的，最快的排前面
    func open(_ now: Date) -> [Soon] { soon.filter { $0.until > now } }
}

/// 點下去打開商城的哪裡。只會打開頁面（大腦 shop/glance.js 的 glanceTo、index.js 的 land 認得這幾種）
enum Way {
    static func order(_ id: String) -> URL { to("at=order" + (id.isEmpty ? "" : "&id=\(id)")) }
    static func item(_ id: String) -> URL { to("p=\(id)") }
    static let me = to("at=me"), closing = to("at=closing")
    private static func to(_ q: String) -> URL { URL(string: "zoare://open?\(q)") ?? URL(string: "zoare://open")! }
}
