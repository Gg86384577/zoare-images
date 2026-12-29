import Foundation

// 每一次「重問」要 40 毫秒。照幾種說法說完，印出：總共重問幾次、最後一次重問的時候看到的是不是最新的
@MainActor final class Desk {
    let burst = Burst()
    var newest = 0, shown = 0, times = 0
    func changed() { newest += 1; Task { await burst.run(paint) } }
    func paint() async { let got = newest; try? await Task.sleep(for: .milliseconds(40)); shown = got; times += 1 }
}
@MainActor func scene(_ name: String, _ gaps: [Int]) async {
    let d = Desk()
    for g in gaps { try? await Task.sleep(for: .milliseconds(g)); d.changed() }
    try? await Task.sleep(for: .milliseconds(220))
    print("\(name)\t\(d.times)\t\(d.shown == d.newest ? "最新" : "舊的")")
}
let done = DispatchSemaphore(value: 0)
Task { @MainActor in
    await scene("一口氣說五次", [0, 0, 0, 0, 0])
    await scene("說一次", [0])
    await scene("問到一半又說三次", [0, 10, 5, 5])
    await scene("隔很久才又說", [0, 120, 120])
    exit(0)
}
RunLoop.main.run()
