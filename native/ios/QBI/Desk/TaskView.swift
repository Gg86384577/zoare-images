import SwiftUI

struct TaskPage: Decodable, Equatable {
    struct Time: Decodable, Equatable { var label: String, day: String, at: String, words: String, late: Bool }
    struct Judge: Decodable, Equatable { var level: String, said: String, due: Time, end: Time, guess: String, late: String }
    struct Under: Decodable, Equatable { var how: String, text: String, hot: Bool; var ask: Ask?; var stuck: Stuck? }
    var gone: Bool, id: String
    var title: String = "", lead: String = "", now: String = "", segs: [String] = [], prog: String = "", by: String = "", raw: String = ""
    var tag: Mark?
    var face: Face?
    var judge: Judge?
    var tree: Branch?
    var asks: [String: Under] = [:], whyTitle: String = "", why: [String] = [], skillTitle: String = "", skills: [String] = [], noSkill: String = "", over: Bool = true, paused: Bool = false, ends: Bool = false

    private enum K: String, CodingKey { case gone, id, title, lead, now, segs, prog, by, raw, tag, face, judge, tree, asks, whyTitle, why, skillTitle, skills, noSkill, over, paused, ends }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        gone = try c.decode(Bool.self, forKey: .gone); id = try c.decode(String.self, forKey: .id)
        if gone { return }
        title = try c.decode(String.self, forKey: .title); lead = try c.decode(String.self, forKey: .lead); now = try c.decode(String.self, forKey: .now); segs = try c.decode([String].self, forKey: .segs)
        prog = try c.decode(String.self, forKey: .prog); by = try c.decode(String.self, forKey: .by); raw = try c.decode(String.self, forKey: .raw)
        tag = try c.decodeIfPresent(Mark.self, forKey: .tag); face = try c.decodeIfPresent(Face.self, forKey: .face); judge = try c.decode(Judge.self, forKey: .judge); tree = try c.decode(Branch.self, forKey: .tree)
        asks = try c.decode([String: Under].self, forKey: .asks); whyTitle = try c.decode(String.self, forKey: .whyTitle); why = try c.decode([String].self, forKey: .why); skillTitle = try c.decode(String.self, forKey: .skillTitle)
        skills = try c.decode([String].self, forKey: .skills); noSkill = try c.decode(String.self, forKey: .noSkill); over = try c.decode(Bool.self, forKey: .over); paused = try c.decode(Bool.self, forKey: .paused); ends = try c.decode(Bool.self, forKey: .ends)
    }
}

/// 一件事的細節：你說了什麼 → 調度員怎麼判斷 → 走到哪一站（等你的那一站直接在上面決定）→ 為什麼這樣排
struct TaskView: View {
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("task", ["id": .str(id)]) { (t: TaskPage) in
            if t.gone { lost } else {
                Framed(title: t.title, page: "cover") { past in head(t, past) } rest: {
                    VStack(alignment: .leading, spacing: 20) { SaidBox(by: t.by, raw: t.raw); if let j = t.judge { JudgeBox(j: j) } }
                    if let b = t.tree { VStack(alignment: .leading, spacing: 14) { Text("走到哪了").font(.ming(23)).accessibilityAddTraits(.isHeader); Box(pad: 16) { StepTree(b: b, tap: { desk.open(.step(id, $0)) }) { n in if let u = t.asks[n.id] { UnderNode(u: u, task: id, step: n.id) } } } } }
                    VStack(spacing: 0) {
                        Fold(title: t.whyTitle, open: true) { VStack(alignment: .leading, spacing: 11) { ForEach(Array(t.why.enumerated()), id: \.offset) { i, w in HStack(alignment: .top, spacing: 10) { Num(n: i + 1, size: 23); Text(w).font(.subheadline).foregroundStyle(Color.ink3).padding(.top, 1).fixedSize(horizontal: false, vertical: true) } } } }
                        Fold(title: t.skillTitle) {
                            if t.skills.isEmpty { Text(t.noSkill).font(.subheadline).foregroundStyle(Color.ink2) } else { Flow { ForEach(t.skills, id: \.self) { k in Chip(text: k) { shell.go("modules", ["tab": "skills"]) } } } }
                        }
                        Hair()
                    }
                }
                .dock { if !t.over { tools(t) } }
                .onChange(of: t.ends) { _, done in if done { shell.say("這件事做完了") } }
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func head(_ t: TaskPage, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 9) { if let k = t.tag { StateTag(mark: k, white: true) }; Text(t.lead).font(.note).foregroundStyle(Color.ink3) }
            Text(t.title).font(.ming(27, .title)).lineSpacing(5).fixedSize(horizontal: false, vertical: true).headline(past).padding(.top, 12)
            HStack(spacing: 12) { if let f = t.face { BotFace(f, size: 48) }; Text(t.now).font(.subheadline.weight(.semibold)).contentTransition(.opacity) }.frame(minHeight: 52).padding(.top, 12)
            Segs(list: t.segs, height: 6, back: .white.opacity(0.7)).padding(.top, 12)
            Text(t.prog).font(.note).foregroundStyle(Color.ink3).padding(.top, 8)
        }
    }
    private var lost: some View {
        VStack(alignment: .leading, spacing: 12) { Text("找不到這件事").font(.ming(26)); Text("它可能已經取消，或是清空過了。").font(.subheadline).foregroundStyle(Color.ink2); Button("回上一頁") { shell.back() }.buttonStyle(.ink).padding(.top, 8) }
            .padding(Gap.side).padding(.top, 40).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    /// 最下面四個動作：圖示在上、字在下
    private func tools(_ t: TaskPage) -> some View {
        HStack(spacing: 0) {
            tool(t.paused ? "play" : "pause", t.paused ? "繼續" : "暫停") { Task { await shell.act("pause", ["id": .str(id)]) } }
            tool("flag", "輕重緩急") { desk.open(.levels(id)) }
            tool("arrow.left.arrow.right", "改派") { desk.open(.moves(id, "")) }
            tool("xmark", "取消") { Task { await shell.act("callOff", ["id": .str(id)]); shell.back() } }
        }
        .padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 4)
    }
    private func tool(_ icon: String, _ name: String, _ run: @escaping () -> Void) -> some View {
        Button(action: run) { VStack(spacing: 5) { Image(systemName: icon).font(.system(size: 19, weight: .medium)).frame(height: 22).contentTransition(.symbolEffect(.replace)); Text(name).font(.caption.weight(.semibold)) }.frame(maxWidth: .infinity, minHeight: 54).contentShape(Rectangle()) }.buttonStyle(.card)
    }
}

/// 調度員的判斷：多急、為什麼；期限和預計幾點做完印得最大
struct JudgeBox: View {
    let j: TaskPage.Judge
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            (Text(j.level).bold() + Text(j.said.isEmpty ? "" : "　\(j.said)")).font(.subheadline)
            Box(pad: 0) { HStack(alignment: .top, spacing: 0) { at(j.due); Rectangle().fill(Color.hair2).frame(width: 1).padding(.vertical, 18); at(j.end) } }.fixedSize(horizontal: false, vertical: true)
            if !j.guess.isEmpty { Text(j.guess).font(.note).foregroundStyle(Color.ink2) }
            if !j.late.isEmpty { Label(j.late, systemImage: "exclamationmark.triangle.fill").font(.footnote.weight(.medium)).foregroundStyle(Color.stamp).fixedSize(horizontal: false, vertical: true) }
        }
    }
    private func at(_ t: TaskPage.Time) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(t.day.isEmpty ? t.label : "\(t.label)（\(t.day)）").font(.note).foregroundStyle(Color.ink2)
            if t.at.isEmpty { Text(t.words).font(.ming(18, .headline)).frame(minHeight: 32, alignment: .bottomLeading) } else { Text(t.at).font(.fat(32)).foregroundStyle(t.late ? Color.stamp : .ink).contentTransition(.numericText()).frame(minHeight: 32, alignment: .bottomLeading) }
        }
        .padding(.horizontal, 18).padding(.vertical, 16).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}
/// 等你的那一站下面接著：草稿和按鈕｜卡住了怎麼辦｜暫停中
struct UnderNode: View {
    let u: TaskPage.Under, task: String, step: String
    @State private var stamped = false
    @Environment(Desk.self) private var desk
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if let a = u.ask { AskBody(a: a, full: true); AskActs(a: a, stamped: $stamped) }
            else if let s = u.stuck {
                VStack(alignment: .leading, spacing: 6) { Text(s.why).font(.ming(19, .title3)).lineSpacing(3); Text(s.tip).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true).padding(14).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.paper) }
                Spread { Button("改派") { desk.open(.moves(task, step)) }.buttonStyle(Pale(kind: .faint)); StuckActs(s: s) }
            } else { Text(u.text).font(.footnote).fixedSize(horizontal: false, vertical: true) }
        }
        .padding(EdgeInsets(top: 2, leading: 12, bottom: 14, trailing: 12)).overlay { if stamped { Agreed() } }.allowsHitTesting(!stamped)
    }
}
/// 可以收起來的一段
struct Fold<C: View>: View {
    let title: String
    @State var open = false
    @ViewBuilder let content: C
    init(title: String, open: Bool = false, @ViewBuilder content: () -> C) { self.title = title; _open = State(initialValue: open); self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.glide) { open.toggle() } } label: { HStack { Text(title).font(.subheadline.weight(.bold)).multilineTextAlignment(.leading); Spacer(minLength: 8); Image(systemName: open ? "minus" : "plus").font(.system(size: 14, weight: .bold)).contentTransition(.symbolEffect(.replace)) }.frame(minHeight: 56).contentShape(Rectangle()) }
                .buttonStyle(.card).accessibilityValue(open ? "打開的" : "收起來了")
            if open { content.padding(.bottom, 20).transition(.opacity) }
        }
        .clipped().overlay(alignment: .top) { Hair() }
    }
}

// MARK: 面板

/// 點一站：誰做的、什麼時候、做了什麼、做出什麼、去哪個專案找東西
struct StepSheet: View {
    let id: String, step: String
    private struct Row: Decodable, Equatable { var k: String, v: String }
    private struct Place: Decodable, Equatable { var id: String, icon: String, name: String, text: String }
    private struct Page: Decodable, Equatable { var title: String, who: String, st: String, rows: [Row], full: String, move: Bool, bot: String, module: String; var face: Face?; var ai: AiMark?; var tag: Mark?; var place: Place? }
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("step", ["id": .str(id), "step": .str(step)]) { (got: Page?) in
            if let p = got {
                Sheet(title: p.title) {
                    let hot = p.st == "wait" || p.st == "stuck"
                    HStack(alignment: .top, spacing: 14) {
                        if let f = p.face { BotFace(f, size: 64) }
                        VStack(alignment: .leading, spacing: 5) { Text(p.who).font(.ming(20, .title3)); if let a = p.ai { AiTag(ai: a) } }.frame(minHeight: 64)
                        Spacer(minLength: 0)
                        if let t = p.tag { StateTag(mark: t, white: true) }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 14).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(hot ? shell.theme.soft(p.st) : .shelf) }
                    VStack(spacing: 0) { ForEach(Array(p.rows.enumerated()), id: \.offset) { _, r in SpecRow(k: r.k) { Text(r.v).fixedSize(horizontal: false, vertical: true) } }; Hair() }
                    if !p.full.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack { Text("整份內容").font(.ming(19, .title3)).accessibilityAddTraits(.isHeader); Spacer(minLength: 8); Button { copy(p.full, shell, say: "整份複製好了") } label: { Label("複製", systemImage: "doc.on.doc") }.buttonStyle(.soft) }
                            LongText(list: p.full.components(separatedBy: "\n")).textSelection(.enabled)
                        }
                    }
                    if let at = p.place { IconRow(icon: Icon.name(at.icon), title: at.name, text: at.text) { dismiss(); later { shell.go("project", ["id": .str(at.id)]) } } }
                    HStack(spacing: 10) {
                        Button("看這個 bot") { dismiss(); later { if p.bot.isEmpty { shell.go("module", ["id": .str(p.module)]) } else { shell.toTab("bots", ["id": .str(p.bot)]) } } }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                        if p.move { Button("改派") { desk.open(.moves(id, step)) }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                    }
                }
            } else { Lost() }
        }
        .presentationBackground(Color.paper)
    }
}
struct Lost: View { var body: some View { Sheet(title: "這一站已經不在了") { Text("它可能已經做完、取消，或是清空過了。").font(.subheadline).foregroundStyle(Color.ink2) } } }

/// 輕重緩急：四個象限，用白話寫
struct LevelSheet: View {
    let id: String
    private struct One: Decodable, Equatable, Identifiable { var id: String, icon: String, name: String, hint: String, on: Bool }
    private struct Page: Decodable, Equatable { var say: String, hint: String, list: [One] }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("levels", ["id": .str(id)]) { (got: Page?) in
            if let p = got {
                Sheet(title: "調整輕重緩急") {
                    Text(p.say).font(.subheadline)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) { ForEach(p.list) { q in card(q) } }
                    Text(p.hint).font(.note).foregroundStyle(Color.ink2)
                }
            } else { Lost() }
        }
        .presentationBackground(Color.paper)
    }
    private func card(_ q: One) -> some View {
        Button { Task { await shell.act("level", ["id": .str(id), "level": .str(q.id)]) }; dismiss() } label: {
            VStack(alignment: .leading, spacing: 5) { Image(systemName: Icon.name(q.icon)).font(.system(size: 19, weight: .semibold)).frame(height: 26); Text(q.name).font(.ming(17.5, .headline)); Text(q.hint).font(.note).foregroundStyle(Color.ink2) }
                .multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 112, alignment: .topLeading).padding(15)
                .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(q.on ? shell.theme.cover.soft : .shelf) }
                .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.ink, lineWidth: q.on ? 2 : 0) }
                .overlay(alignment: .topTrailing) { if q.on { Image(systemName: "checkmark.circle.fill").font(.system(size: 20)).padding(12) } }
        }
        .buttonStyle(.card).accessibilityAddTraits(q.on ? .isSelected : [])
    }
}

/// 改派：選一站，換別的 bot 來做
struct MoveSheet: View {
    let id: String
    @State var step: String
    private struct Mod: Decodable, Equatable, Identifiable { var id: String, name: String, desc: String, here: Bool, off: Bool, say: String; var face: Face? }
    private struct Lane: Decodable, Equatable { var name: String, mods: [Mod] }
    private struct Page: Decodable, Equatable { var cur: String, say: String, steps: [Named], lanes: [Lane] }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(id: String, step: String) { self.id = id; _step = State(initialValue: step) }
    var body: some View {
        Load("moves", ["id": .str(id), "step": .str(step)]) { (got: Page?) in
            if let p = got {
                Sheet(title: "換誰來做") {
                    Text(p.say).font(.subheadline)
                    if !p.steps.isEmpty { Flow { ForEach(p.steps) { s in Chip(text: s.name, on: s.id == p.cur) { step = s.id } } } }
                    ForEach(p.lanes, id: \.name) { l in
                        VStack(alignment: .leading, spacing: 4) { Text(l.name).font(.ming(19, .title3)).padding(.top, 8).padding(.bottom, 4); ForEach(l.mods) { m in row(m, p.cur) }; Hair() }
                    }
                }
            } else { Lost() }
        }
        .presentationBackground(Color.paper)
    }
    private func row(_ m: Mod, _ cur: String) -> some View {
        Button { Task { await shell.act("move", ["id": .str(id), "step": .str(cur), "to": .str(m.id)]) }; dismiss() } label: {
            HStack(spacing: 12) {
                if let f = m.face { BotFace(f, size: 42) }
                VStack(alignment: .leading, spacing: 2) { Text(m.name).font(.subheadline.weight(.bold)); Text(m.desc).font(.caption).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading)
                Spacer(minLength: 6)
                Text(m.say).font(.caption.weight(m.here ? .bold : .regular)).foregroundStyle(m.here ? Color.ink : .ink2).multilineTextAlignment(.trailing)
            }
            .padding(.vertical, 10).contentShape(Rectangle()).opacity(m.off ? 0.5 : 1)
        }
        .buttonStyle(.card).disabled(m.here || m.off).overlay(alignment: .top) { Hair() }
    }
}
