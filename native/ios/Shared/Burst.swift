import Foundation

/// 連著說好幾次的同一件事：正在做的時候又說，記著，做完再做一次就好。
/// 送出一張訂單，大腦會連說五次「變了」；每說一次就把每一頁整個重問一遍的話，要緊的事會排在一長串重問的後面。
/// 不碰畫面：沒有 iPhone 的電腦也測得到（brain/tests/burst.test.mjs）
@MainActor final class Burst {
    private var busy = false, again = false
    func run(_ job: @MainActor () async -> Void) async {
        again = true
        guard !busy else { return }
        busy = true
        while again { again = false; await job() }
        busy = false
    }
}
