import Foundation

/// 連結、小工具帶他去某一頁的時候，幾個「要不要」的判斷。不碰畫面：沒有 iPhone 的電腦也測得到（brain/tests/arrive.test.mjs）
enum Arrive {
    /// 還在打開的時候又點了一個連結（大腦開始的時候還不知道有它）：開好了要去的是後面那一個。跟開始時一樣，就不用再去一次
    static func late(asked: String, now: String) -> String { now == asked ? "" : now }
    /// 連結要換過去的那個分頁，上面疊著的頁要不要留著：
    /// 疊著的頁裡有打到一半的字（forms：許願、結帳、公式…），或那個分頁就是現在這一個、上面正開著一張不能收的面板（held）
    static func keeps(stack: [String], forms: Set<String>, here: Bool, held: Int) -> Bool { stack.contains { forms.contains($0) } || (here && held > 0) }
    /// 最上面已經是這一頁了（同一張單的小工具連按兩次、同一個連結點兩次）：不再疊一張
    static func onTop(_ top: (name: String, params: Args)?, _ next: (name: String, params: Args)) -> Bool { top.map { $0.name == next.name && $0.params == next.params } ?? false }
}
