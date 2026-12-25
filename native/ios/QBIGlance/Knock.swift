import Foundation

/// 小工具點下去的連結（qbibot://…）。寫的、讀的放在一起，不會一邊改了另一邊看不懂。
///
/// 別的 app、網頁也叫得出這種連結，所以只會打開頁面，不會叫 bot 做事，也不會自己打開麥克風。
/// 會真的動手的只有兩種，都要帶著這支手機自己的暗號（Slate.pass）：
///   go（小工具上「現在就去海巡」那幾格）：暗號不對就只打開「每天自動做的」那一頁
///   hear（桌面上的麥克風）：一打開就開始聽；暗號不對就只打開「用講的」那一張，要他自己點了才聽
enum Knock: Equatable {
    case open(String), task(String), go(String), hear

    init?(_ url: URL, pass: String) {
        guard url.scheme == "qbibot", let host = url.host() else { return nil }
        let said = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func part(_ k: String) -> String { said.first { $0.name == k }?.value ?? "" }
        switch host {
        case "task": self = .task(part("id"))
        case "go": self = !pass.isEmpty && part("k") == pass ? .go(part("what")) : .open("chores")
        case "talk": self = !pass.isEmpty && part("k") == pass ? .hear : .open("talk")
        default: self = .open(host)
        }
    }

    static func open(at spot: String) -> URL { URL(string: "qbibot://\(spot)")! }
    static func see(task id: String) -> URL { URL(string: "qbibot://task?id=\(id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "")") ?? open(at: "tree") }
    static func send(_ chore: String, pass: String) -> URL { URL(string: "qbibot://go?what=\(chore)&k=\(pass)") ?? open(at: "chores") }
    static func hear(pass: String) -> URL { URL(string: "qbibot://talk?k=\(pass)") ?? open(at: "talk") }
}
