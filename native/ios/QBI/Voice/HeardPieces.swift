import Foundation

/// 聽到的字一段一段記好。辨識每次給的都是「這一段到目前為止」；說到一半停個一兩秒，iOS 17、18 會把前面的字清掉、從頭開始給，
/// 也不說一聲：前面那幾段要自己留著，不然只剩後半句，還會自己拿去做。
/// 跟 app/js/core/speech.js 的 pieces 是同一套，兩邊用同一張表檢查（brain/tests/voice.test.mjs）。
struct Pieces {
    private var done: [String] = [], live = "", top = "", at = Date.distantPast

    var all: [String] { done + [live] }
    var isEmpty: Bool { done.isEmpty && live.isEmpty }

    /// 又收到了
    mutating func take(_ text: String, at now: Date = .now) {
        let fresh = Self.bare(text), old = Self.bare(live), most = Self.bare(top)
        if fresh != old {
            let kept = Self.bare(done.joined())
            if Self.restarted(most, fresh, gap: now.timeIntervalSince(at)) { done.append(old.count * 2 < most.count ? top : live); top = "" }
            else if !kept.isEmpty, fresh.starts(with: kept) { done = [] }          // 又把全部的字給了一次：自己留的那幾段就不用了
            at = now
        }
        live = text
        if fresh.count >= Self.bare(top).count { top = text }
    }
    /// 這一段辨識停了，下一次給的是新的一段
    mutating func cut() { if !live.isEmpty { done.append(live) }; live = ""; top = "" }

    /// 前面的字被清掉、從頭開始了嗎。邊說邊改字是常有的事，不能算：要隔得夠久、至少一半不一樣了（只有兩三個字的本來就常整個改掉，要隔更久）；沒有隔很久的，要字突然變少、又幾乎都不一樣
    private static func restarted(_ top: [Character], _ now: [Character], gap: Double) -> Bool {
        guard !top.isEmpty, !now.isEmpty else { return false }
        let head = zip(top, now).prefix { $0 == $1 }.count
        if head * 2 > top.count { return false }
        let same = alike(top, now)
        return gap >= (top.count < 4 ? 1.2 : 0.8) ? same * 2 <= top.count : top.count >= 4 && now.count < top.count && same * 4 <= top.count
    }
    /// 兩串照順序對得上的字有幾個
    private static func alike(_ a: [Character], _ b: [Character]) -> Int {
        var row = [Int](repeating: 0, count: b.count + 1)
        for x in a {
            var corner = 0
            for (i, y) in b.enumerated() { let up = row[i + 1]; row[i + 1] = x == y ? corner + 1 : max(up, row[i]); corner = up }
        }
        return row[b.count]
    }
    /// 比字的時候不管標點、空白、大小寫
    private static func bare(_ text: String) -> [Character] { text.lowercased().filter { $0.isLetter || $0.isNumber }.map { $0 } }
    /// 要關麥克風的時候是 shut，後來變成 text：後面又冒出幾個新的字
    static func extra(_ shut: String, _ text: String) -> Int {
        let was = bare(shut), all = bare(text), tail = Array(was.suffix(2)), last = all.count - tail.count, home = was.count - tail.count
        guard last >= 0 else { return 0 }
        // 前面可能改過幾個字，位置會差一點：從原本的位置往兩邊找，最近的那一個才是（後面多說的結尾可能一樣：「發到 FB，先不要發到 FB」）
        let at = (0...last).filter { $0 >= home - 2 && Array(all[$0..<($0 + tail.count)]) == tail }
        guard let near = at.min(by: { abs($0 - home) < abs($1 - home) }) else { return 0 }          // 最後兩個字改掉了：是在改字，不是又多說了
        return last - near
    }
}
