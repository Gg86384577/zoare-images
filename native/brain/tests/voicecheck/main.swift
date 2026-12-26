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

    got.merge(await more()) { $1 }

    await nap(3600)
    for (k, v, s) in waits { got[k] = s.brain.got + (s.brain.got.isEmpty || v.said == s.brain.got.last ? [] : ["畫面上寫的是：\(v.said)"]) }
    return got
}
/// 麥克風重新開好（接著說、再說一次之後）
@MainActor func ear() async -> Ear { Ear.last = nil; for _ in 0..<300 { if let e = Ear.last { return e }; await nap(5) }; return Ear() }
@MainActor func until(_ v: Voice, _ ok: @MainActor (Voice) -> Bool) async { for _ in 0..<300 { if ok(v) { return }; await nap(10) } }
/// 一張面板，按了「照這樣做」會真的做
@MainActor func desk(aloud: Bool = false, _ text: String = "", _ from: String = "") async -> (Voice, Ear, Shell, Desk) {
    let shell = Shell(), d = Desk(), m = MicPage(name: "", chief: Face(), aloud: aloud, words: mic.words, full: "", cut: "", long: "", look: 1000, eg: "", max: 300, hints: [])
    shell.brain.works = true
    let v = Voice(mic: m, shell: shell, desk: d, left: 0)
    Ear.last = nil; v.begin(text, from)
    if text.isEmpty, from.isEmpty, !Ear.broken { for _ in 0..<600 where Ear.last == nil { await nap(5) } }
    return (v, Ear.last ?? Ear(), shell, d)
}
/// 說到時間到了才停的那一句（slow＝辨識還沒把最後幾個字交出來）
@MainActor func clip(_ words: String, slow: Bool = false) async -> (Voice, Ear, Shell, Desk) {
    Limit.ms = 300
    let x = await desk(), e = x.1
    Limit.ms = 60_000
    if !slow { e.done = { e.hear(.over(nil)) } }
    e.hear(.words(words)); await nap(500)
    return x
}
/// 停在「好像還沒說完」就按「就這些」，看最後變成怎樣
@MainActor func enough(_ v: Voice, _ s: Shell) async -> String {
    await until(v) { $0.phase == .page }
    if v.page?.phase == "half" { press(v, "think"); await until(v) { $0.phase == .page } }
    await nap(150)
    return look(v, s)
}
/// 說一句、按說完了
@MainActor func say(_ v: Voice, _ e: Ear, _ words: String) async { e.done = { e.hear(.over(nil)) }; e.hear(.words(words)); await nap(60); v.stop() }
@MainActor func press(_ v: Voice, _ run: String) { if let a = v.page?.acts.first(where: { $0.run == run }) { v.run(a) } }
@MainActor func look(_ v: Voice, _ s: Shell) -> String { "\(v.phase == .listen ? "在聽" : v.phase == .think ? "在想" : v.page?.phase ?? "打字")，做了\(s.did)" }

/// 複查找到的那幾種：接著說之後沒有再講、圓鈕接著說、又按一次麥克風、說太長、麥克風好了、別人的連結
@MainActor func more() async -> [String: [String]] {
    var got: [String: [String]] = [:]
    // 只說了一半 → 按「接著說」→ 沒有再說話｜切到別的 app｜麥克風開不起來：都不能就這樣去做，要再問一次
    var half: [String] = []
    for how in ["沒再說話", "離開", "麥克風壞了"] {
        let (v, e, s, _) = await desk(); await say(v, e, "直接把新品發到"); await until(v) { $0.page?.phase == "half" }
        if how == "麥克風壞了" { Ear.broken = true; press(v, "more"); await nap(120) }
        else { Ear.last = nil; press(v, "more"); let e2 = await ear(); await nap(30); if how == "離開" { v.away() } else { e2.hear(.over(.silent)) } }
        await nap(1300); Ear.broken = false
        half.append("\(how)：\(look(v, s))"); v.leave()
    }
    // 看得懂、等他點頭的那一句 → 接著說 → 沒有再說話：回到原本那一張，一樣等他點頭
    let (p, pe, ps, _) = await desk(); await say(p, pe, "幫我發文"); await until(p) { $0.page?.phase == "plan" }
    Ear.last = nil; p.hear(keep: true); let pe2 = await ear(); await nap(30); pe2.hear(.over(.silent)); await nap(1300)
    half.append("等他點頭的：\(look(p, ps))"); p.leave()
    got["接著說沒再講"] = half

    // 「好像還沒說完」那一張，按中間那顆圓（寫的是「接著說」）：前半句留著
    let (c, ce, cs, _) = await desk(); await say(c, ce, "直接把新品發到"); await until(c) { $0.page?.phase == "half" }
    Ear.last = nil; c.tap(); let ce2 = await ear(); await nap(30); await say(c, ce2, "FB"); await until(c) { $0.page?.phase == "done" }
    got["圓鈕接著說"] = [look(c, cs)]; c.leave()

    // 沒按就開始做的那一件正在唸：又按一次麥克風說下一件，再把聲音關掉。面板不能自己關掉、跑去看第一件；第一件要說一聲（可以收回）
    let (w, we, ws, wd) = await desk(aloud: true); await say(w, we, "直接查訂單"); await until(w) { $0.page?.phase == "done" }
    let free = w.free
    Ear.last = nil; w.hear(); let we2 = await ear(); await nap(30); we2.hear(.words("幫我")); w.toggleAloud(); await nap(1500)
    got["又按一次麥克風"] = ["可以重新聽：\(free)", wd.panel == nil ? "面板自己關掉了" : "面板還開著", "帶他去了\(ws.went)", ws.acts.contains("hearSeen") ? "第一件說了一聲" : "第一件沒有說", "畫面上：\(w.said)"]; w.leave()

    // 說到滿了（300 個字）：後面的沒聽到，不能直接去做，要給他看過再按
    let (f, fe, fs, _) = await desk(); fe.done = { fe.hear(.over(nil)) }; fe.hear(.words(String(repeating: "直接做", count: 100))); await until(f) { $0.phase == .page }; await nap(200)
    got["說太長"] = ["\(f.page?.phase ?? "")，做了 \(fs.did.count) 件，有寫只聽到這裡：\(f.full || f.cut)"]; f.leave()

    // 說滿 60 秒被切斷的那一句，要他看過再按。按「接著說」卻沒有再講（安靜、離開、麥克風壞了）：還是一樣，不能變成自己去做；真的接著講完了才算說完
    var long: [String] = []
    for how in ["沒再說話", "離開", "麥克風壞了", "接著講完"] {
        let (v, _, s, _) = await clip("直接查訂單"); await until(v) { $0.page?.phase == "plan" }
        let first = look(v, s)
        if how == "麥克風壞了" { Ear.broken = true; v.hear(keep: true); await nap(120); Ear.broken = false }
        else {
            Ear.last = nil; v.hear(keep: true); let e2 = await ear(); await nap(30)
            if how == "離開" { v.away() } else if how == "接著講完" { await say(v, e2, "和庫存") } else { e2.hear(.over(.silent)) }
        }
        long.append("\(how)：\(first) → \(await enough(v, s))"); v.leave()
    }
    // 停在「發到」：先問是不是還沒說完。按圓鈕接著說、沒有再講，再按「就這些」：一樣要他看過再按
    let (t, _, ts, _) = await clip("直接把新品發到"); await until(t) { $0.page?.phase == "half" }
    Ear.last = nil; t.tap(); let te = await ear(); await nap(30); te.hear(.over(.silent)); await nap(200)
    long.append("只說了一半：\(await enough(t, ts))"); t.leave()
    // 時間剛到、還在等最後幾個字的那一下切到別的 app
    let (z, _, zs, _) = await clip("直接查訂單", slow: true); let still = z.phase == .listen; z.away(); await nap(200)
    long.append("剛好切走：\(still ? "還在等字" : "已經停了") → \(await enough(z, zs))"); z.leave()
    got["說太久"] = long

    // 麥克風本來開不起來，後來好了：按圓鈕（再試一次）要真的再試；聽得到之後「再說一次」也不能又說用不了
    Ear.broken = true
    let (u, _, us, _) = await desk(); await until(u) { $0.page?.phase == "deaf" }
    Ear.broken = false; Ear.last = nil; u.tap(); let ue = await ear(); await nap(30)
    var deaf = ["圓鈕：\(u.phase == .listen ? "在聽" : "沒有聽")"]
    await say(u, ue, "做到哪"); await until(u) { $0.page?.phase == "ask" }
    Ear.last = nil; press(u, "again"); _ = await ear(); await nap(30)
    deaf.append("再說一次：\(u.phase == .listen ? "在聽" : "沒有聽")"); got["麥克風好了"] = deaf; u.leave(); _ = us

    // 別的 app、網頁叫出來的「用講的」：不會自己開始聽，要他點了才聽
    let (l, _, ls, _) = await desk("", "link"); await nap(300)
    var link = ["打開：\(Ear.last == nil ? "沒有開麥克風" : "開了麥克風")，\(l.phase == .listen ? "在聽" : l.page?.phase ?? "")"]
    Ear.last = nil; l.tap(); _ = await ear(); await nap(30)
    link.append("點了圓鈕：\(l.phase == .listen ? "在聽" : "沒有聽")，算他自己說的：\(l.from.isEmpty)"); got["別人的連結"] = link; l.leave(); _ = ls
    return got
}
let out = await all()
print(String(data: try JSONEncoder().encode(out), encoding: .utf8)!)
