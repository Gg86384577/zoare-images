import SwiftUI

// 一個功能：誰負責、開著沒、現在在做什麼、排了幾站、今天做完的、要不要先問你、哪些技能會影響它。

struct ModulePage: Decodable, Equatable {
    struct Who: Decodable, Equatable { var title: String, name: String, swap: String; var ai: AiMark? }
    struct Now: Decodable, Equatable { var head: String, task: String, title: String, text: String, sub: String, live: Bool; var pct: Int? }
    struct Wait: Decodable, Equatable, Identifiable { var id: String, task: String, title: String, text: String, side: String; var tag: Mark? }
    struct Queue: Decodable, Equatable { var title: String, none: String, go: String, rows: [Wait] }
    struct Made: Decodable, Equatable, Identifiable { var id: String, task: String, title: String, text: String, at: String }
    struct Done: Decodable, Equatable { var title: String, none: String, rows: [Made] }
    struct Asks: Decodable, Equatable { var title: String, sub: String, none: String, rows: [AskLine] }
    struct Out: Decodable, Equatable { var span: String, text: String }
    struct Rule: Decodable, Equatable, Identifiable { var id: String, name: String, kick: String, on: Bool }
    struct Rules: Decodable, Equatable { var title: String, none: String, go: String, say: String, rows: [Rule] }
    struct One: Decodable, Equatable {
        var id: String, name: String, lane: String, desc: String, face: Face, tag: Mark, nums: [Tally], who: Who, on: Bool, word: String, note: String
        var now: Now, queue: Queue, done: Done, asks: Asks, skills: Rules
        var out: Out?
    }
    var gone: Words?
    var one: One?
}

struct ModuleView: View {
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("module", ["id": .str(id)]) { (p: ModulePage) in
            if let m = p.one { page(m) } else if let g = p.gone { Gone(words: g, icon: "magnifyingglass") }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func page(_ m: ModulePage.One) -> some View {
        Framed(title: m.name, page: "cover") { past in
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 8) { StateTag(mark: m.tag, white: m.tag.k.isEmpty); Text(m.lane).font(.note) }
                    Text(m.name).font(.ming(35, .largeTitle)).headline(past)
                    Text(m.desc).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                BotFace(m.face, size: 96)
            }
            TallyBox(list: m.nums).padding(.top, 18)
        } rest: {
            VStack(spacing: 0) { who(m).overlay(alignment: .top) { Hair() }; flip(m).overlay(alignment: .top) { Hair() }; Hair() }
            Part(title: m.now.head) { now(m.now) }
            queue(m.queue)
            done(m.done)
            Part(title: m.asks.title, sub: m.asks.sub.isEmpty ? nil : m.asks.sub) {
                if m.asks.rows.isEmpty { plain(m.asks.none) } else { AskList(list: m.asks.rows) }
                if let o = m.out { out(o) }
            }
            Part(title: m.skills.title) { skills(m.skills) }
        }
    }
    private func plain(_ s: String) -> some View { Text(s).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }

    private func who(_ m: ModulePage.One) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) { Text(m.who.title).font(.note).foregroundStyle(Color.ink2); HStack(spacing: 8) { Text(m.who.name).font(.ming(18, .headline)).lineLimit(1); if let a = m.who.ai { AiTag(ai: a) } } }
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            Button { desk.open(.mover(id)) } label: { Label(m.who.swap, systemImage: "arrow.left.arrow.right") }.buttonStyle(.soft).fixedSize()
        }
        .padding(.vertical, 13)
    }
    private func flip(_ m: ModulePage.One) -> some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 3) { Text(m.word).font(.ming(18, .headline)); Text(m.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).contentTransition(.opacity) }
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityHidden(true)
            Flip(label: "\(m.name)開著", on: m.on) { v in await shell.act("moduleOn", ["id": .str(id), "on": .bool(v)], as: Bool.self) ?? !v }.accessibilityHint(m.note)
        }
        .padding(.vertical, 13)
    }
    /// 正在做的那一站；沒在做事就說為什麼
    @ViewBuilder private func now(_ n: ModulePage.Now) -> some View {
        let inner = VStack(alignment: .leading, spacing: 4) {
            Text(n.title).font(.subheadline.weight(.bold)).lineLimit(2)
            Text(n.text).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
            if n.live { Group { if let p = n.pct { Bar(pct: p, height: 7) } else { Going(height: 6) } }.padding(.top, 8); Text(n.sub).font(.note).foregroundStyle(Color.ink2) }
        }
        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
        if n.task.isEmpty { Box(pad: 18) { inner } } else { TapBox { look(n.task) } content: { HStack(spacing: 10) { inner; Chev() } } }
    }
    private func look(_ task: String) { shell.go("task", ["id": .str(task)]) }
    private func queue(_ q: ModulePage.Queue) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HeadRow(title: q.title, n: q.rows.count)
            if q.rows.isEmpty { plain(q.none); Button(q.go) { shell.toTab("give") }.buttonStyle(.soft) }
            else {
                VStack(spacing: 0) {
                    ForEach(q.rows) { r in
                        line(r.title, r.text) { look(r.task) } side: { if let t = r.tag { StateTag(mark: t) } else { Text(r.side).font(.note).foregroundStyle(Color.ink2) } }
                    }
                    Hair()
                }
            }
        }
    }
    private func done(_ d: ModulePage.Done) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HeadRow(title: d.title, n: d.rows.count)
            if d.rows.isEmpty { plain(d.none) }
            else { VStack(spacing: 0) { ForEach(d.rows) { r in line(r.title, r.text) { look(r.task) } side: { Text(r.at).font(.note).monospacedDigit().foregroundStyle(Color.ink2) } }; Hair() } }
        }
    }
    private func line<S: View>(_ title: String, _ text: String, _ run: @escaping () -> Void, @ViewBuilder side: () -> S) -> some View {
        Button(action: run) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) { Text(title).font(.subheadline.weight(.bold)).lineLimit(1); Text(text).font(.note).foregroundStyle(Color.ink2).lineLimit(2) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                side().fixedSize()
            }
            .padding(.vertical, 12).frame(minHeight: 60).contentShape(Rectangle())
        }
        .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    /// 會把東西送到外面的功能：只在這段時間做，點了去改時段
    private func out(_ o: ModulePage.Out) -> some View {
        TapBox { shell.go("cset") } content: {
            HStack(spacing: 10) { VStack(alignment: .leading, spacing: 4) { Text(o.span).font(.fat(24)); Text(o.text).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading); Chev() }
        }
    }
    @ViewBuilder private func skills(_ s: ModulePage.Rules) -> some View {
        if s.rows.isEmpty { plain(s.none); Button(s.go) { shell.toTab("give", ["prefill": .str(s.say)]) }.buttonStyle(.soft) }
        else {
            VStack(spacing: 0) {
                ForEach(s.rows) { k in
                    Button { desk.open(.skill(k.id)) } label: {
                        HStack(spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text(k.kick).font(.note).foregroundStyle(Color.ink2); Text(k.name).font(.ming(17.5, .headline)).lineSpacing(3) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading); Chev() }
                            .opacity(k.on ? 1 : 0.5).padding(.vertical, 12).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
                }
                Hair()
            }
        }
    }
}

/// 大標下面那三格數字（只看，不能按）。功能、專案與記憶都用
struct Tally: Decodable, Equatable { var n: Int, text: String }
struct TallyBox: View {
    let list: [Tally]
    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.offset) { i, t in
                VStack(spacing: 5) { Text("\(t.n)").font(.fat(27)).contentTransition(.numericText(value: Double(t.n))).animation(.slap, value: t.n); Text(t.text).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75) }
                    .frame(maxWidth: .infinity, minHeight: 76).overlay(alignment: .leading) { if i > 0 { Rectangle().fill(Color.ink.opacity(0.1)).frame(width: 1, height: 34) } }
                    .accessibilityElement(children: .combine)
            }
        }
        .padding(.horizontal, 4).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.55)) }
    }
}
/// 找不到了（改名、收掉、復原過）
struct Gone: View {
    let words: Words, icon: String
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: icon).font(.system(size: 34, weight: .semibold)).padding(.bottom, 4)
            Text(words.title).font(.ming(23, .title2)); Text(words.text).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3)
            Button("回上一頁") { shell.back() }.buttonStyle(.soft).padding(.top, 8)
        }
        .multilineTextAlignment(.center).padding(.horizontal, 36).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// 換人：這個功能交給哪一個 bot
struct MoverSheet: View {
    struct Bot: Decodable, Equatable, Identifiable { var id: String, name: String, does: String, mine: Bool, face: Face }
    struct Side: Decodable, Equatable, Identifiable { var id: String, ai: AiMark, bots: [Bot] }
    struct Page: Decodable, Equatable { var title: String, sub: String, mine: String, groups: [Side] }
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("movers", ["id": .str(id)]) { (got: Page?) in
            if let p = got {
                Sheet(title: p.title) {
                    Text(p.sub).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    ForEach(p.groups) { g in VStack(alignment: .leading, spacing: 8) { AiTag(ai: g.ai).padding(.top, 6); VStack(spacing: 0) { ForEach(g.bots) { b in row(b, p.mine).overlay(alignment: .top) { Hair() } }; Hair() } } }
                }
            } else { Sheet(title: "找不到這個功能") { Text("它可能改名或拿掉了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
    private func row(_ b: Bot, _ mine: String) -> some View {
        Button { if !b.mine { dismiss(); later { Task { await shell.act("moduleTo", ["id": .str(id), "bot": .str(b.id)]) } } } } label: {
            HStack(spacing: 14) {
                BotFace(b.face, size: 42, calm: true)
                VStack(alignment: .leading, spacing: 2) { Text(b.name).font(.ming(17.5, .headline)); Text(b.does).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                if b.mine { StateTag(mark: Mark(k: "done", t: mine)) } else { Chev() }
            }
            .padding(.vertical, 10).frame(minHeight: 64).contentShape(Rectangle())
        }
        .buttonStyle(.card).disabled(b.mine).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}
