import SwiftUI
import UIKit

// 交代：跟調度員說一句話。你說的靠右，它的回應一張一張排在下面。
// 它怎麼回應、每張寫什麼字，都是大腦（app/js/console/chat.js）決定的；這裡管的是先後：想一下 → 給你看方案 → bot 飛去做 → 方案縮成一列。

struct GivePage: Decodable, Equatable {
    struct Say: Decodable, Equatable { var text: String, tag: String, note: String }
    var note: Notice?
    var name: String, chief: Face, disp: String, inbox: Int, title: String, how: String, says: [Say], think: [String], stamp: String, list: [Card], max: Int
}
/// 對話裡的一張卡片。kind：me 你說的｜plan 分配方案｜line 交出去了、排好了｜fold 沒有做、復原了｜skill 記住的做法｜unsure 聽不出要給誰｜box 其他（回答你、改了什麼、專案）
struct Card: Decodable, Equatable, Identifiable {
    struct Go: Decodable, Equatable { var label: String, route: String, params: Args }
    struct Eta: Decodable, Equatable { var tone: String, stop: String, head: String, day: String, hour: String, tail: String, sub: String }
    struct Plan: Decodable, Equatable { var task: String, tag: Mark, title: String, eta: Eta, tree: Branch, pace: String, mins: Int, say: String, skills: [Named], why: [String], alone: String, ask: Bool, name: String }
    struct Line: Decodable, Equatable { var head: String, title: String, line: String, stamp: String, tag: Mark; var go: Go? }
    struct Off: Decodable, Equatable { var why: String, title: String, label: String, keep: Bool, again: String }
    struct Facts: Decodable, Equatable { var when: String, then: String, scope: String, faces: [Face], more: Int, effect: String, hint: String }
    struct Rule: Decodable, Equatable { var id: String, word: String, name: String, on: Bool, facts: Facts, freed: String, can: Bool }
    struct Who: Decodable, Equatable { var title: String, say: String, chief: Face; var jot: Face? }
    struct Row: Decodable, Equatable { var icon: String, text: String, hint: String }
    struct Act: Decodable, Equatable { var t: String, run: String; var go: Go? }
    struct Reply: Decodable, Equatable { var icon: String, title: String, note: String, gone: String, rows: [Row], freed: String, picks: [String], acts: [Act]; var face: Face? }
    var id: String, kind: String
    var text: String?
    var plan: Plan?
    var line: Line?
    var fold: Off?
    var skill: Rule?
    var unsure: Who?
    var box: Reply?
}

/// bot 的臉現在在螢幕的哪裡（要從那裡飛出去、跳過去）。只是記著，不會讓畫面重畫
@MainActor final class Spots {
    var at: [String: CGRect] = [:]
    /// 待命的架子可以左右滑：捲到看不見的，就當作在那一排的邊邊
    func place(_ key: String) -> CGRect? {
        guard var r = at[key] else { return nil }
        if key.hasPrefix("idle/"), let row = at["row"] { r.origin.x = min(max(row.minX, row.maxX - r.width), max(row.minX, r.minX)) }
        return r
    }
}

/// 對話現在演到哪。整個 app 一份：範例句的面板、別的頁、Siri 都可以叫它說一句話
@MainActor @Observable final class Talk {
    /// 打到一半、還沒送出的字（換到別的分頁再回來還在）
    var typed: String = ""
    /// 要捲到哪一張
    var jump: String?
    /// 調度員正在想（這時候不能再送）
    private(set) var busy: Bool = false
    /// 想好之前只放這幾張；空的就是全部都放
    private(set) var seen: Set<String>?
    private(set) var thinking: Bool = false
    /// 先留在畫面上的那一張：事情已經開始了，方案還給你看一眼
    private(set) var held: [String: Card] = [:]
    /// 剛剛出來的（方案的 bot 要走到位子、狀態要蓋章）
    private(set) var fresh: Set<String> = []
    /// 正要出發的，按鈕先不能按
    private(set) var going: Set<String> = []
    @ObservationIgnored var page: GivePage?
    @ObservationIgnored let spots = Spots()
    @ObservationIgnored private var turn = 0

    struct Go: Decodable, Equatable { var id: String, task: String, recurring: Bool, alone: Bool }
    private struct Said: Decodable { var cards: [Card], old: [String], visit: String; var go: Go? }
    private struct Hand: Decodable { var card: Card; var go: Go? }

    /// 畫面上要放的：還沒輪到的先不放，先留著的那一張放回去
    func shown(_ list: [Card]) -> [Card] { list.compactMap { c in seen.map { $0.contains(c.id) } ?? true ? held[c.id] ?? c : nil } }

    private var still: Bool { UIAccessibility.isReduceMotionEnabled }
    private func wait(_ ms: Int) async { try? await Task.sleep(for: .milliseconds(ms)) }

    /// 說一句話。job＝它當成問題回答了，你說「這是要交代的事」的那一則
    func send(_ raw: String, job: String = "", _ shell: Shell, _ desk: Desk) async {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !busy, !text.isEmpty || !job.isEmpty else { return }
        busy = true; turn += 1
        let mine = turn, had = Set((page?.list ?? []).map(\.id)), before = typed
        seen = had; fresh = []
        if job.isEmpty { typed = "" }
        guard let out = await shell.act("say", ["text": .str(text), "job": .str(job)], as: Said.self), let me = out.cards.first else { seen = nil; busy = false; if job.isEmpty { typed = before }; return }
        if let id = out.go?.id, let plan = out.cards.first(where: { $0.id == id }) { held[id] = plan; going.insert(id) }          // 不用你按的已經開始了，方案先給你看一眼
        withAnimation(.glide) { seen = had.subtracting(out.old).union([me.id]); thinking = true }
        await wait(60); jump = me.id
        await wait(still ? 150 : out.visit.isEmpty ? 1200 : 300)
        fresh = Set(out.cards.dropFirst().map(\.id))
        withAnimation(.glide) { seen = nil; thinking = false }
        busy = false
        await wait(60); jump = me.id
        if let go = out.go { await wait(still ? 700 : 1700); await leave(go, mine, shell, desk) }
        if !out.visit.isEmpty { await wait(260); if here(shell) { shell.go("project", ["id": .str(out.visit)]) } }
    }
    /// 照這樣做；always＝以後都直接開始
    func go(_ c: Card, always: Bool = false, _ shell: Shell, _ desk: Desk) async {
        guard !going.contains(c.id) else { return }
        going.insert(c.id); held[c.id] = c; turn += 1
        let mine = turn
        guard let go = await shell.act("chatGo", ["id": .str(c.id), "always": .bool(always)], as: Go.self) else { going.remove(c.id); held[c.id] = nil; return }
        await leave(go, mine, shell, desk)
    }
    /// 聽不出要給誰的那一張：你指定了 bot
    func hand(_ id: String, _ module: String, _ shell: Shell, _ desk: Desk) async {
        guard !going.contains(id) else { return }
        turn += 1
        let mine = turn
        guard let got = await shell.act("chatHand", ["id": .str(id), "module": .str(module)], as: Hand.self) else { return }
        if got.go != nil { going.insert(id) }
        withAnimation(.glide) { held[id] = got.go == nil ? nil : got.card; fresh = [id] }
        if let go = got.go { await wait(still ? 700 : 1700); await leave(go, mine, shell, desk) }
    }

    private func here(_ shell: Shell) -> Bool { shell.tab == "give" && shell.path.isEmpty }
    /// 方案上的 bot 一個一個飛去「bot」（固定排程飛到「進度」），這張縮成一列、蓋章；一次性的事接著帶你過去看它們開工
    private func leave(_ go: Go, _ mine: Int, _ shell: Shell, _ desk: Desk) async {
        let c = held[go.id], who = c?.plan.map { p in p.tree.stages.flatMap(\.nodes).compactMap { n in n.face.map { ("\(p.task)/\(n.id)", $0) } } } ?? c?.unsure?.jot.map { [("\(go.id)/jot", $0)] } ?? []
        let off = here(shell) && !still ? who.prefix(5).compactMap { key, face in spots.at[key].map { (face, $0) } } : []
        desk.fly(off, to: go.recurring ? "tree" : "bots")
        await wait(off.count * 90 + 140)
        fresh = [go.id]
        withAnimation(.glide) { held[go.id] = nil }
        going.remove(go.id)
        Task { await wait(2600); if fresh == [go.id] { withAnimation(.smooth) { fresh = [] } } }
        if !go.recurring {
            await wait(still ? 60 : 500)
            // 這中間你去了別頁、在打下一句、又說了一句，就不拉你走
            if here(shell), mine == turn, typed.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { shell.toTab("bots", ["launch": .str(go.task)]) }
        }
        if go.alone { await shell.act("chatTold", ["id": .str(go.id)]) }          // 沒按就開始的：說一聲，不想做可以馬上收回
    }
}
