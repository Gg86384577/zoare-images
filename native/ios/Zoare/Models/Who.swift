import Foundation

// 登入和帳號：大腦給的內容（native/brain/shop/who.js）

/// 登入封面
struct Cover: Decodable, Equatable {
    struct Way: Decodable, Equatable, Identifiable { var way: String, label: String, busy: String; var id: String { way } }
    var title: String, note: String, ways: [Way], retry: String, demo: String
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
struct Privacy: Decodable, Equatable { var title: String, need: String, lead: [String], rows: [[String]] }
/// 刪除帳號之前要看的
struct Goodbye: Decodable, Equatable { var ok: Bool, title: String, text: String, open: [String], gone: [String], keep: String, yes: String, sure: String, busy: String, no: String }
