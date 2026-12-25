// 測試用（不在 app 裡）：一種狀況開一張面板，一起跑，最後印出每一種狀況大腦收到哪一句。
import Foundation

let mic = MicPage(name: "", chief: Face(), aloud: false, words: .init(empty: "", ready: "", on: "on", ask: "ask", allow: "", demo: "", think: "", tip: "", more: ""), full: "", cut: "", long: "", look: 1000, eg: "", max: 300, hints: [])
func nap(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }
/// 打開面板開始聽，等麥克風開好
@MainActor func open(_ from: String = "") async -> (Voice, Ear, Shell) {
    let shell = Shell(), v = Voice(mic: mic, shell: shell, desk: Desk(), left: 0)
    Ear.last = nil; v.begin("", from)
    while Ear.last == nil { await nap(1) }
    return (v, Ear.last!, shell)
}
@MainActor func all() async -> [String: [String]] {
    var got: [String: [String]] = [:], waits: [(String, Voice, Shell)] = []

    // 按「說完了」，辨識把最後幾個字和「結束了」一起交出來
    let (a, ae, ash) = await open(); ae.done = { ae.hear(.words("幫我發文，取消"), .over(nil)) }; ae.hear(.words("幫我發文")); await nap(60); a.stop(); waits.append(("一起到", a, ash))
    // 最後幾個字先到，過一下才說結束
    let (b, be, bsh) = await open(); be.done = { be.hear(.words("幫我發文，不要了")); Task { await nap(5); be.hear(.over(nil)) } }; be.hear(.words("幫我發文")); await nap(60); b.stop(); waits.append(("先後到", b, bsh))
    // 辨識收工了沒有再說話（網路慢）：等一下就照聽到的做，不會卡住
    let (c, ce, csh) = await open(); ce.hear(.words("明天發文")); await nap(60); c.stop(); waits.append(("沒有再來", c, csh))
    // 收工之後一秒才到
    let (d, de, dsh) = await open(); de.done = { Task { await nap(1000); de.hear(.words("明天發文，三點"), .over(nil)) } }; de.hear(.words("明天發文")); await nap(60); d.stop(); waits.append(("晚一秒到", d, dsh))
    // 一個字都還沒聽到就按說完了，字是最後才來的
    let (e, ee, esh) = await open(); ee.done = { ee.hear(.words("查庫存"), .over(nil)) }; e.stop(); waits.append(("最後才有字", e, esh))
    // 辨識自己出錯停了：最後一段的字不能丟
    let (f, fe, fsh) = await open(); fe.hear(.words("回客人")); await nap(60); fe.hear(.words("回客人，先不要"), .over(.network)); waits.append(("斷線", f, fsh))
    // 說完了、還在接字的時候把面板關掉：就是不要了
    let (g, ge, gsh) = await open(); ge.done = { ge.hear(.words("幫我付款吧"), .over(nil)) }; ge.hear(.words("幫我付款")); await nap(60); g.stop(); await nap(1); g.leave(); waits.append(("關掉", g, gsh))

    // 桌面上按了別的小工具：用講的那一張要不要讓開（loose）；按了麥克風：要不要重新開始聽（free）
    var says: [String] = []
    func note(_ when: String, _ v: Voice) { says.append("\(when)：\(v.loose ? "讓開" : "留著")，\(v.free ? "重新聽" : "不動")") }
    /// 等到畫面換成那一張
    func reach(_ v: Voice, _ ok: @MainActor (Voice) -> Bool) async { for _ in 0..<400 { if ok(v) { return }; await nap(10) }; says.append("一直沒有換過去") }
    let (h, he, _) = await open(); he.done = { he.hear(.over(nil)) }; note("剛打開", h); he.hear(.words("幫我發文")); await nap(60); note("說到一半", h); h.stop()
    await reach(h) { $0.page?.phase == "plan" }; note("等他點頭", h)
    h.type(); await reach(h) { $0.phase == .type }; h.typed = ""; note("還沒打字", h); h.typed = "發文"; note("打到一半", h); h.leave()
    let (i, ie, _) = await open(); ie.done = { ie.hear(.over(nil)) }; ie.hear(.words("查庫存")); await nap(60); i.stop(); await reach(i) { $0.page?.phase == "done" }; note("做好了", i); i.leave()
    let (l, le, _) = await open(); le.done = { le.hear(.over(nil)) }; le.hear(.words("做到哪")); await nap(60); l.stop(); await reach(l) { $0.page?.phase == "ask" }; note("回他一句", l); l.leave()
    let j = Voice(mic: mic, shell: Shell(), desk: Desk(), left: 0); j.begin("幫我發文", "demo"); await nap(5); note("看示範", j); j.leave()
    got["讓開"] = says
    // 第一次用，iPhone 正在問能不能聽：還沒開始聽，不能寫「我在聽」
    Ear.unasked = true; Ear.last = nil
    let k = Voice(mic: mic, shell: Shell(), desk: Desk(), left: 0); k.begin("", ""); let first = k.permit
    while Ear.last == nil { await nap(1) }
    await nap(5); got["第一次問"] = ["\(first)", "\(k.permit)"]; k.leave()

    await nap(3600)
    for (k, v, s) in waits { got[k] = s.brain.got + (s.brain.got.isEmpty || v.said == s.brain.got.last ? [] : ["畫面上寫的是：\(v.said)"]) }
    return got
}
let out = await all()
print(String(data: try JSONEncoder().encode(out), encoding: .utf8)!)
