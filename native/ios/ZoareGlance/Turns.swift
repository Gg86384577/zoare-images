import Foundation

/// 「快結單」什麼時候要換一張。一天以內的倒數自己會跳；一天以上的寫「1 天 3 小時」，每過一小時換一次；結單的那一刻換下一個。
/// 每一張都帶著照片，小工具能用的記憶體又很少：只排字真的會變的那幾刻，最多 most 張，排完再跟手機要下一輪。
enum Turns {
    /// seen＝小工具上一次看得到幾個
    static func soon(_ ends: [Date], now: Date, seen: Int = 3, hours: Double = 12, most: Int = 8) -> (at: [Date], next: Date) {
        let far = hours * 3600, open = ends.filter { $0 > now }.sorted()
        var all: Set<Date> = []
        for (k, end) in open.enumerated() {
            let left = end.timeIntervalSince(now), from = k < seen ? 0 : open[k - seen].timeIntervalSince(now)          // 前面的結單了才輪到它
            guard from <= far else { break }
            if left <= far { all.insert(end) }
            var t = left.truncatingRemainder(dividingBy: 3600).rounded(.down) + 1          // 剛過整點的那一秒。同一分鐘結單的，換的時候也是同一刻：排一張就好
            while t <= far, left - t > 86_398 { if t > from { all.insert(now.addingTimeInterval(t)) }; t += 3600 }          // 最後一次是剛進到一天以內：換成會跳的倒數
        }
        let list = all.sorted()
        return ([now] + list.prefix(most - 1), list.count >= most ? list[most - 1] : now.addingTimeInterval(far))
    }
}
