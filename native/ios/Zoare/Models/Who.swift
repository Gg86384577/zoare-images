import Foundation

// 登入和帳號：大腦給的內容（native/brain/shop/who.js）

/// 登入封面
struct Cover: Decodable, Equatable {
    struct Way: Decodable, Equatable, Identifiable { var way: String, label: String, busy: String; var id: String { way } }
    struct Law: Decodable, Equatable { var agree: String, name: String, url: String }
    struct Code: Decodable, Equatable, Identifiable { var label: String, title: String, text: String, field: String, yes: String, busy: String; var id: String { label } }
    var title: String, note: String, ways: [Way], retry: String, demo: String
    var law: Law?                                // 隱私權政策整頁的網址；示範版沒有
    var code: Code?                              // App Store 審查的人用代碼登入；伺服器沒開就沒有
}
/// 一則通知：parts 內容（link 的可以點）；go 按了去哪一頁
struct Note: Decodable, Equatable, Identifiable {
    struct Part: Decodable, Equatable { var text: String, link: Bool }
    struct Go: Decodable, Equatable { var name: String, params: Args, say: String }
    var id: String, title: String, day: String, parts: [Part], go: Go?
}
struct Notes: Decodable, Equatable { var title: String, none: String, list: [Note] }
/// 「我的」最上面：還沒看的通知
struct NoteBoard: Decodable, Equatable { var label: String, list: [Note], more: String? }

struct Ways: Decodable, Equatable {
    struct One: Decodable, Equatable, Identifiable { var way: String, name: String, note: String, act: String, go: String, drop: Sure?; var id: String { way } }
    var title: String, note: String, rows: [One]
}
/// url 是整頁的網址，示範版是空的
struct Privacy: Decodable, Equatable { var title: String, need: String, lead: [String], rows: [[String]], more: String, url: String }
/// 刪除帳號之前要看的。yes 是空的＝沒有東西要按；undo 有字＝登記過了，可以反悔
struct Goodbye: Decodable, Equatable { var title: String, text: String, open: [String], gone: [String], keep: String, yes: String, sure: String, busy: String, undo: String, no: String }
