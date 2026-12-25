import Foundation

/// 連結、小工具帶他去某一頁的時候，幾個「要不要」的判斷。不碰畫面：沒有 iPhone 的電腦也測得到（brain/tests/arrive.test.mjs）
enum Arrive {
    /// 還在打開的時候又點了一個連結（大腦開始的時候還不知道有它）：開好了要去的是後面那一個。跟開始時一樣，就不用再去一次
    static func late(asked: String, now: String) -> String { now == asked ? "" : now }
    /// 連結要換過去的那個分頁，上面疊著的頁要不要留著：
    /// 有整頁都在填的（forms：結帳、公式…）、上面真的有他打到一半的字（drafts：許願、後五碼、開著的面板），或那個分頁就是現在這一個、上面正開著一張不能收的面板（held）。
    /// 只是看過的就清掉，回那個分頁的第一頁
    static func keeps(stack: [(name: String, place: String)], forms: Set<String>, drafts: Set<String>, here: Bool, held: Int) -> Bool {
        stack.contains { forms.contains($0.name) || drafts.contains($0.place) || drafts.contains($0.place + sheet) } || (here && held > 0)
    }
    /// 那一頁上面開著的面板裡有字：記在那一頁的名下，後面多這個記號
    static let sheet = "+"
    /// 最上面已經是這一頁了（同一張單的小工具連按兩次、同一個連結點兩次）：不再疊一張。沒填的那一格跟沒有那一格是同一頁；
    /// typing＝連結帶來的，最上面這一頁上有他打到一半的字：要去的也是這一頁（同一張單、同一個商品；許願沒有分哪一張）就不疊一張空的蓋住它
    static func onTop(_ top: (name: String, params: Args)?, _ next: (name: String, params: Args), typing: Bool = false) -> Bool {
        guard let top, top.name == next.name else { return false }
        return filled(top.params) == filled(next.params) || (typing && filled(top.params)["id"] == filled(next.params)["id"])
    }
    private static func filled(_ a: Args) -> Args { a.filter { $0.value != .null && $0.value != .str("") } }
}
