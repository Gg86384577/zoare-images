import SwiftUI
import UIKit

// 用講的交代：聽你說 → 想一下 → 說回來（聽懂了就直接去做）→ 帶你去看 bot 開工。
// 每張寫什麼字、有哪些按鈕，是大腦給的（app/js/console/heard.js，跟網頁同一份）；這裡管的是先後、等多久、聽和唸。

/// 面板上的一張
struct Heard: Decodable, Equatable {
    struct Way: Decodable, Equatable { var route: String, params: Args }
    struct Act: Decodable, Equatable { var text: String, kind: String, icon: String, run: String, say: String; var go: Way? }
    struct Fact: Decodable, Equatable { var icon: String, tone: String, text: String, hint: String, key: String }
    struct Team: Decodable, Equatable { var ai: AiMark, n: Int }
    struct Paper: Decodable, Equatable { var label: String, team: String, ais: [Team], facts: [Fact]; var tree: Branch?; var skill: Card.Facts? }
    struct Try: Decodable, Equatable { var text: String, note: String }
    struct Tries: Decodable, Equatable { var title: String, list: [Try] }
    struct Also: Decodable, Equatable { var kick: String, title: String, note: String }
    var phase: String, now: String, said: Bool, redo: Bool, kick: String, title: String, note: String, tip: String, lines: [String], hint: String, asides: [Act], acts: [Act]
    var level: Mark?
    var paper: Paper?
    var tries: Tries?
    var also: Also?
}
/// 看懂了，還沒動手
struct Understood: Decodable, Equatable { struct Warn: Decodable, Equatable { var icon: String, text: String }; var alone: Bool, say: String, screen: Heard, warn: [Warn] }
/// 打開面板先要知道的
struct MicPage: Decodable, Equatable {
    struct Words: Decodable, Equatable { var empty: String, ready: String, on: String, ask: String, allow: String, demo: String, think: String, tip: String, more: String }
    /// 沒聽完整的那一句：上面的提醒、唸的時候先說的一聲
    struct Short: Decodable, Equatable { var see: String, say: String }
    var name: String, chief: Face, aloud: Bool, words: Words, short: [String: Short], look: Int, eg: String, max: Int, hints: [String]
}
struct EarText: Decodable, Equatable { var text: String, more: Bool, cut: Bool, full: Bool }

@MainActor @Observable final class Voice {
    enum Phase { case listen, think, type, page }
    private(set) var phase: Phase = .think
    /// 他說的那句話
    private(set) var said: String = ""
    /// 名字下面那行小字
    private(set) var now: String = ""
    private(set) var page: Heard?
    private(set) var warn: [Understood.Warn] = []
    /// demo 示範｜link 別人的連結｜locked 手機鎖著的時候說的｜siri 他自己對 Siri 說的
    private(set) var from: String = ""
    /// 沒聽完整：long 聽太久了，先收到這裡｜lost 說到一半斷了｜slow 最後幾個字等不到
    private(set) var cut: String = ""
    private(set) var paused: Bool = false
    private(set) var talking: Bool = false
    /// 唸不出來：放一顆「唸給我聽」
    private(set) var offer: Bool = false
    private(set) var power: Double = 0
    private(set) var full: Bool = false
    var typed: String = ""
    var pick: Bool = false
    let mic: MicPage
    var aloud: Bool

    @ObservationIgnored private let ear = Ear()
    @ObservationIgnored private let mouth = Mouth()
    @ObservationIgnored private let shell: Shell
    @ObservationIgnored private let desk: Desk
    @ObservationIgnored private let left: Int
    @ObservationIgnored private let my = Memo()

    /// 只是記著、畫面不用看的
    private final class Memo {
        /// 正在等的事（停一下、想一下、唸完）。換一張就全部不等了：turn 不一樣就是舊的
        var waits: [Task<Void, Never>] = [], turn = 0, asked = 0
        /// 他補充的：指定哪個 bot、這是要交代的事｜這裡不能用麥克風的原因｜唸不出來
        var mod = "", job = false, deaf = "", dumb = false
        /// 要唸的那句｜沒按就開始的那一件，還沒帶他去看｜正要去別頁｜面板已經關掉了
        var say = "", went: Heard.Way?, leaving = false, gone = false
        /// 聽：接著哪一句說、那一句為什麼沒聽完整、收到的字、第幾段、為什麼收工、這一次為什麼沒聽完整、要關麥克風的時候聽到哪裡（那時候有沒有字了）
        var before = "", clipped = "", got = Pieces(), heard = false, began = false, closing = "", rounds = 0, miss = "", shut = "", none = false
        /// 「接著說」是從「好像還沒說完」那一張按的：沒有再講就回那一張（是哪一種：away 離開過）｜現在這一張「還沒說完」是哪一種
        var half: String?, halfWhy = ""
        var quiet: Task<Void, Never>?, first: Task<Void, Never>?, skip: (() -> Void)?
    }

    init(mic: MicPage, shell: Shell, desk: Desk, left: Int) { self.mic = mic; aloud = mic.aloud; self.shell = shell; self.desk = desk; self.left = left; ear.hints = mic.hints; now = mic.words.ready }
    private var still: Bool { UIAccessibility.isReduceMotionEnabled }
    var demo: Bool { from == "demo" }
    /// 為什麼沒聽完整（空的＝聽完了）。這種一定要他看過再按，不能自己去做
    var short: String { full ? "full" : cut }
    private var outside: Bool { from == "link" || from == "locked" }
    /// 這一張在等他：要點頭才會做的，或只說了一半的
    private var held: Bool { page?.acts.contains { ["go", "think", "more"].contains($0.run) } ?? false }
    /// 手上沒有還沒處理的話：桌面上的麥克風再按一次就重新開始聽
    var free: Bool { switch phase { case .listen, .think: demo; case .type: typed.isEmpty; case .page: demo || !held } }
    /// 收起來也不會弄丟什麼：按了別的小工具，就讓開給那一頁
    var loose: Bool { free || phase == .listen && said.isEmpty }
    /// 手機正在問能不能聽：還沒開始聽，不能寫「我在聽」
    var permit: Bool { phase == .listen && now == mic.words.ask }

    func begin(_ text: String, _ from: String) {
        self.from = from; said = text
        // 別的 app、網頁叫出來的（link）：不會自己開始聽，要他點了才聽
        if text.isEmpty { if from.isEmpty { hear() } else { fail(from == "link" ? "tap" : "empty") } } else if demo { play(text) } else { think() }
    }

    // MARK: 等一下再做

    private func later(_ ms: Int, _ run: @escaping @MainActor () -> Void) {
        let mine = my.turn
        my.waits.append(Task { try? await Task.sleep(for: .milliseconds(ms)); if !Task.isCancelled, my.turn == mine { run() } })
    }
    /// 換一張：還在等的、還在聽的、還在唸的都停
    private func calm() {
        my.turn += 1
        for w in my.waits { w.cancel() }
        my.waits = []; my.quiet?.cancel(); my.first?.cancel(); my.skip = nil; my.closing = ""
        ear.close(); hush(); paused = false; power = 0
    }
    private func hush() { mouth.hush(); talking = false }
    private func show(_ p: Phase, _ words: String, _ x: Heard? = nil) { withAnimation(.smooth(duration: 0.56)) { phase = p; page = x; now = words; offer = false; if x == nil { warn = [] } } }

    // MARK: 聽

    /// 開始聽。keep＝接著剛剛那句說（不是重說）
    func hear(keep: Bool = false) {
        let half = keep && page?.phase == "half" ? my.halfWhy : nil
        calm()
        owe()
        my.half = half
        my.before = keep ? said : ""; my.clipped = keep ? short : ""
        if !keep { from = ""; my.mod = ""; my.job = false } else if demo { from = "" }
        cut = ""; my.got = Pieces(); my.heard = false; my.began = false; my.rounds = 0; my.miss = ""; full = false
        said = my.before
        show(.listen, Ear.unasked ? mic.words.ask : mic.words.ready)
        let mine = my.turn
        Task {
            guard await Ear.allowed() else { if my.turn == mine { settle("done", .denied) }; return }
            guard my.turn == mine else { return }
            listen()
        }
    }
    private func listen() {
        my.rounds += 1
        do {
            try ear.open { [weak self] in self?.news($0) }
            if !my.began {
                my.began = true; my.deaf = ""; now = mic.words.on                    // 開得起來了：之前「這裡不能用麥克風」就不算了
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                my.first = wait(8000) { $0.close("done") }
                later(60_000) { [weak self] in self?.close("long") }
            }
        } catch { if !paused { my.miss = "lost" }; settle("done", my.began ? .silent : .unavailable) }          // 辨識自己停了、接不回去：他還在說的話，後面的就沒聽到
    }
    private func wait(_ ms: Int, _ run: @escaping @MainActor (Voice) -> Void) -> Task<Void, Never> {
        let mine = my.turn
        return Task { try? await Task.sleep(for: .milliseconds(ms)); if !Task.isCancelled, my.turn == mine { run(self) } }
    }
    private func news(_ n: Ear.News) {
        guard phase == .listen else { return }
        switch n {
        case .level(let x): power = Swift.max(power * 0.7, x)
        case .words(let t): my.got.take(t); join()
        case .over(let why):
            // 還在說的時候斷了（來電、麥克風被別的 app 拿去用）、網路斷了：後面的沒聽到，不能當作說完了。停下來一會兒才斷的，就是說完了
            if let why, why == .network || why != .silent && my.closing.isEmpty && !paused { my.miss = "lost" }
            if !my.closing.isEmpty { wrap(my.closing) }                        // 收工了，最後幾個字也到了
            else if let why { wrap("done", my.rounds > 1 || why == .gone ? .silent : why) }
            else if my.rounds > 12 { if !paused { my.miss = "lost" }; wrap("done") }
            else { my.got.cut(); later(100) { [weak self] in self?.listen() } }          // 辨識自己停了：他可能還要說，接著聽
        case .moved:                                                           // 接上、拿下耳機：麥克風要重開。還沒開始說就換一個接著聽；說到一半的，中間可能漏了幾個字
            if my.got.isEmpty, my.closing.isEmpty, my.rounds < 12 { later(100) { [weak self] in self?.listen() } } else { news(.over(.gone)) }
        }
    }
    private var ears: Args { ["before": .str(my.before), "parts": .strings(my.got.all)] }
    /// 一段一段的字接成一句話（怎麼接、還沒說完要不要多等，大腦決定）
    private func join() {
        my.asked += 1
        let mine = my.turn, n = my.asked
        Task {
            guard let x = try? await shell.brain.view("ear", ears, as: EarText.self), my.turn == mine, n == my.asked, phase == .listen else { return }
            if x.text == said { return }
            my.heard = true; paused = false; full = x.full; my.first?.cancel()
            withAnimation(.linear(duration: 0.18)) { said = x.text }
            if !my.closing.isEmpty { return }
            if x.full { close("long"); return }
            my.quiet?.cancel()
            my.quiet = wait(x.more ? 3000 : 1500) { v in withAnimation { v.paused = true }; v.my.quiet = v.wait(900) { $0.close("done") } }
        }
    }
    /// 說完了：請辨識收工，再等一下最後幾個字
    private func close(_ why: String) {
        guard phase == .listen, my.closing.isEmpty else { return }
        my.closing = why; my.shut = said; my.none = !my.heard; my.quiet?.cancel(); power = 0
        ear.finish()
        // 剛說完就按「說完了」的，最後幾個字還在路上：先讓他看到有按到，多等一下。真的等不到，就是沒聽完整
        let hurry = why == "stopped" && !paused
        if hurry, my.began { now = mic.words.think }
        later(hurry ? 3000 : 1500) { [weak self] in if hurry, let self, self.my.miss.isEmpty { self.my.miss = "slow" }; self?.wrap(why) }
    }
    /// 最後幾個字也接上才算說完：「…，取消」只收到前半句，會變成馬上去做。辨識交完了、等太久都會到這裡，先到的算
    private func wrap(_ why: String, _ kind: Ear.Why = .silent) {
        let mine = my.turn
        Task {
            var asked: [String]
            repeat {
                asked = my.got.all
                if let x = try? await shell.brain.view("ear", ears, as: EarText.self), my.turn == mine, x.text != said { my.heard = true; full = x.full; said = x.text }
            } while my.turn == mine && asked != my.got.all          // 等大腦接字的這一下又來了幾個字：再接一次，不能漏掉
            if my.turn == mine { settle(why, kind) }
        }
    }
    private func settle(_ why: String, _ kind: Ear.Why) {
        guard phase == .listen else { return }
        let long = why == "long" || my.closing == "long"          // 說滿了、還在等最後幾個字的那一下切到別的 app：一樣是只聽到前面
        if my.closing == "done", Pieces.extra(my.shut, said) > (my.none ? 0 : 1) { my.miss = "lost" }          // 以為他停了（或一直沒聲音），正要關麥克風，字才一直進來：其實還在說
        calm()
        if my.heard { cut = long ? "long" : my.miss; Task { await ended(why) } }
        else if !my.before.isEmpty { said = my.before; full = my.clipped == "full"; cut = full ? "" : my.clipped; if kind != .silent { my.deaf = kind.rawValue }; unsaid(why) }          // 沒有再講：那一句本來就沒聽完整，就還是沒聽完整，一樣要他看過再按
        else { fail(kind.rawValue) }
    }
    /// 按了「接著說」之後一個字都沒有再講（安靜、離開、麥克風開不起來）。他說過後面還有：前半句不能就這樣拿去做，回到剛剛那一張再問一次
    private func unsaid(_ why: String) {
        if let h = my.half { Task { await other("half", why == "away" ? "away" : h) } }
        else if why == "away" { Task { await other("half", "away") } }
        else { think() }
    }
    /// 聽完了：聽起來只說一半（或說到一半離開了）就先問一下，不然就去看懂
    private func ended(_ why: String) async {
        let mine = my.turn, x = try? await shell.brain.view("ear", ["before": .str(said), "parts": []], as: EarText.self)
        guard my.turn == mine else { return }                  // 等的時候他把面板關掉了：那就是不要
        if !full, why == "away" || x?.cut == true { await other("half", why) } else { think() }
    }
    /// 切到別的 app：先收著，回來再問
    func away() { if phase == .listen, !demo { settle("away", .silent) } else { hush() } }

    /// 示範：一句話一個字一個字跑出來，後面跟真的一樣，只差停在「照這樣做」
    func play(_ sentence: String) {
        calm()
        from = "demo"; cut = ""; my.mod = ""; my.job = false; said = ""; full = false
        show(.listen, mic.words.demo)
        var bits: [String] = []
        for c in sentence { if "，、。".contains(c) || (bits.last.map { $0.count > 1 || "，、。".contains($0) } ?? true) { bits.append(String(c)) } else { bits[bits.count - 1].append(c) } }
        my.skip = { [weak self] in self?.said = sentence; self?.think() }
        let mine = my.turn
        my.waits.append(Task {
            try? await Task.sleep(for: .milliseconds(700))
            for b in bits {
                guard my.turn == mine, !Task.isCancelled else { return }
                power = 1; withAnimation(.linear(duration: 0.18)) { said += b }
                try? await Task.sleep(for: .milliseconds("，、。".contains(b) ? 300 : 120))
                power *= 0.5
            }
            guard my.turn == mine else { return }
            withAnimation { paused = true }
            try? await Task.sleep(for: .milliseconds(700))
            if my.turn == mine, !Task.isCancelled { my.skip?() }
        })
    }

    // MARK: 想 → 說回來

    /// cut＝沒聽完整（說太久、說到滿了、說到一半斷了）：這一句一定要他看過再按，不能自己去做
    private var asking: Args { ["said": .str(said), "pick": .str(my.mod), "asJob": .bool(my.job), "from": .str(from), "left": .int(left), "cut": .bool(!short.isEmpty)] }

    func think() {
        calm()
        show(.think, mic.words.think)
        later(still && !outside ? 250 : 850) { [weak self] in self?.answer() }
    }
    private func answer() {
        let mine = my.turn
        Task {
            guard let u = try? await shell.brain.view("hear", asking, as: Understood.self) else { shell.say("這句沒有聽懂，再說一次就好", icon: "alert"); return }
            guard my.turn == mine else { return }
            my.say = u.say
            if u.alone { await go(); return }                 // 聽懂了：不用按，直接做
            show(.page, u.screen.now, u.screen); withAnimation { warn = u.warn }
            speak()
        }
    }
    /// 時間一直在走，別的事也會變：還沒按之前，幾點做完、要不要先問都跟著改
    func refresh() {
        guard phase == .page, page?.phase == "plan" else { return }
        let mine = my.turn
        Task { if let u = try? await shell.brain.view("hear", asking, as: Understood.self), my.turn == mine, phase == .page, page?.phase == "plan", u.screen != page { my.say = u.say; withAnimation(.glide) { page = u.screen } } }
    }
    private func other(_ kind: String, _ why: String = "") async {
        let mine = my.turn
        guard let x = try? await shell.brain.view("hearOther", ["kind": .str(kind), "why": .str(why)], as: Heard.self), my.turn == mine else { return }
        if kind == "half" { my.halfWhy = why == "away" ? "away" : "" }
        show(kind == "type" ? .type : .page, x.now, x)
    }
    private func fail(_ kind: String) {
        calm()
        if kind != "silent", kind != "empty", kind != "tap" { my.deaf = kind }
        said = ""; my.say = ""
        Task { await other("fail", kind) }
    }
    /// 改用打字
    func type() { calm(); typed = said; Task { await other("type", my.deaf) } }
    func done() {
        let t = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        if t != said { swap(t) }
        think()
    }
    private func swap(_ text: String) { said = text; my.mod = ""; my.job = false; from = ""; cut = ""; full = false }

    /// 唸出來；唸不出來就放一顆「唸給我聽」。then＝唸完（或不用唸，停一下）之後要做的事
    func speak(again: Bool = false, then: (@MainActor () -> Void)? = nil) {
        guard aloud, !my.say.isEmpty, !my.dumb else { if let then { later(mic.look, then) }; return }
        offer = false
        let mine = my.turn
        mouth.say((mic.short[short]?.say ?? "") + my.say) { [weak self] in self?.talking = true } end: { [weak self] ok in
            guard let self, self.my.turn == mine else { return }
            self.talking = false
            if let then { self.later(ok ? 500 : self.mic.look, then) }
            else if !ok { if again { self.my.dumb = true; self.shell.say("這裡唸不出聲音，看字就好", icon: "info") } else { withAnimation { self.offer = true } } }
        }
    }
    func toggleAloud() {
        aloud.toggle()
        Task { await shell.act("aloud", ["on": .bool(aloud)]) }
        if !aloud { hush(); if my.went != nil { later(900) { [weak self] in self?.see() } } }
        else if page != nil, let p = page?.phase, ["plan", "ask", "huh"].contains(p) { speak() }
    }

    // MARK: 照這樣做

    private struct Went: Decodable { var alone: Bool; var screen: Heard?; var go: Heard.Way? }
    /// 到這裡才真的交代：規矩存起來、專案開好、方案排好、開始做
    private func go() async {
        guard !my.gone else { return }
        calm()
        let mine = my.turn, args = asking
        guard let r = await shell.act("hearGo", args, as: Went.self) else { return }
        Pocket.seen()                                   // 對 Siri 說的那句已經做了
        guard let x = r.screen else { if let w = r.go { close { $0.go(w.route, w.params) } }; return }
        guard my.turn == mine else { return }
        show(.page, x.now, x)
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        guard let w = r.go else {
            if left > 0 { speak { [weak self] in self?.shut() } } else { speak() }                                  // 後面還有幾句在等：唸完就換下一句
            return
        }
        my.went = w
        if r.alone { speak { [weak self] in self?.see() } } else { later(still ? 350 : 1000) { [weak self] in self?.see() } }
    }
    /// 剛開始做的那一件還沒帶他去看，他就又說下一件了：現在就說一聲（可以收回），不然等一下會把他從正在說的這一句帶走
    private func owe() {
        guard my.went != nil else { return }
        my.went = nil
        let s = shell
        Task { await s.act("hearSeen", ["closed": true]) }
    }
    /// 帶他去看 bot 開工（固定排程去看排程）；到了那一頁再說一聲，不想做可以馬上收回
    private func see() {
        guard let w = my.went else { return }
        my.went = nil
        close { s in s.go(w.route, w.params); Task { try? await Task.sleep(for: .milliseconds(500)); await s.act("hearSeen") } }
    }
    private func shut() { desk.panel = nil }
    private func close(_ then: @escaping @MainActor (Shell) -> Void) {
        my.leaving = true
        let s = shell
        shut()
        Task { try? await Task.sleep(for: .milliseconds(420)); then(s) }
    }
    /// 面板關掉了。沒等到帶他去看就關掉的：還是說一聲，讓他可以收回
    func leave() {
        calm(); my.gone = true
        if my.went != nil, !my.leaving { my.went = nil; let s = shell; Task { await s.act("hearSeen", ["closed": true]) } }
    }

    // MARK: 按下去

    /// 點那顆圓：在聽就是說完了，其他時候是再說一次
    func tap() {
        if phase == .listen { if let go = my.skip { go() } else { close("stopped") }; return }
        if phase == .think || page?.phase == "done" { return }
        if page?.phase == "half" { hear(keep: true); return }                // 這一張的圓寫的是「接著說」：前半句留著
        if page?.phase == "deaf" { hear(); return }                          // 「再試一次」就真的再試：聽寫打開了、電話講完了，現在可能可以了
        again()
    }
    func stop() { close("stopped") }
    func jump() { my.skip?() }
    private func again() { if my.deaf == "unavailable" { fail(my.deaf) } else { hear() } }
    func run(_ a: Heard.Act) {
        switch a.run {
        case "again": again()
        case "more": hear(keep: true)
        case "type": type()
        case "think": think()
        case "go": Task { await go() }
        case "tip": calm(); swap(a.say); answer()
        case "say": swap(a.say); think()
        case "job": calm(); my.job = true; my.mod = ""; answer()
        case "pick": hush(); pick = true
        case "way": if let w = a.go { close { $0.go(w.route, w.params) } }
        case "see": hush(); see()
        case "undo": my.went = nil; close { s in Task { await s.act("hearUndo") } }
        case "done": done()
        default: shut()
        }
    }
    /// 他指定了誰來做
    func hand(_ module: String) { my.mod = module; answer() }
}
