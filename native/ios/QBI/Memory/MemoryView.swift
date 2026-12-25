import SwiftUI

// 專案與記憶：所有 AI 共用的那一份。
//   projects       每個專案像一個資料夾；每個 AI 記得什麼；跟別的 AI 來回搬
//   project {id}   一個專案：規矩、記住的事、做好的東西（id＝all 是「大家都要知道」）
//   mind {ai}      一個 AI 記得的
// 寫什麼字、放在哪裡，都是大腦（native/brain/desk/memory.js）說的，跟網頁同一份。

/// 記住的一件事：右邊的開關關掉就不拿給 AI 看
struct NoteLine: Decodable, Equatable, Identifiable { var id: String, text: String, line: String, on: Bool }
/// 做好的一份東西：那件事還在的話，點了去看
struct MadeLine: Decodable, Equatable, Identifiable { var id: String, text: String, line: String, task: String }
/// 一個專案一列
struct PlaceLine: Decodable, Equatable, Identifiable { var id: String, icon: String, name: String, text: String }
struct NotesPart: Decodable, Equatable { var title: String, sub: String, none: String, rows: [NoteLine] }

struct NoteRows: View {
    let list: [NoteLine]
    @State private var all = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    private let few = 6
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(spacing: 0) {
                ForEach(all ? list : Array(list.prefix(few))) { n in row(n).overlay(alignment: .top) { Hair() }.transition(.asymmetric(insertion: .opacity.combined(with: .offset(y: -10)), removal: .opacity)) }
                Hair()
            }
            if !all, list.count > few { Button("看全部 \(list.count) 件") { withAnimation(.glide) { all = true } }.buttonStyle(.softWide) }
        }
    }
    private func row(_ n: NoteLine) -> some View {
        HStack(spacing: 14) {
            Button { desk.open(.note(n.id)) } label: {
                VStack(alignment: .leading, spacing: 3) { Text(n.text).font(.subheadline.weight(.semibold)).lineSpacing(3); Text(n.line).font(.note).foregroundStyle(Color.ink2).lineSpacing(2) }
                    .fixedSize(horizontal: false, vertical: true).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).opacity(n.on ? 1 : 0.5).padding(.vertical, 13).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityHint("改這一條")
            Flip(label: "拿給 AI 看：\(n.text)", on: n.on) { v in await shell.act("noteOn", ["id": .str(n.id), "on": .bool(v)], as: Bool.self) ?? !v }
        }
        .animation(.glide, value: n.on)
    }
}
struct MadeRows: View {
    let list: [MadeLine]
    @State private var all = false
    @Environment(Shell.self) private var shell
    private let few = 6
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(spacing: 0) { ForEach(all ? list : Array(list.prefix(few))) { n in row(n).overlay(alignment: .top) { Hair() } }; Hair() }
            if !all, list.count > few { Button("看全部 \(list.count) 份") { withAnimation(.glide) { all = true } }.buttonStyle(.softWide) }
        }
    }
    @ViewBuilder private func row(_ n: MadeLine) -> some View {
        let inner = HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) { Text(n.text).font(.subheadline.weight(.semibold)).lineLimit(2); Text(n.line).font(.note).foregroundStyle(Color.ink2).lineLimit(2) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            if !n.task.isEmpty { Chev() }
        }
        .padding(.vertical, 12).frame(minHeight: 60).contentShape(Rectangle())
        if n.task.isEmpty { inner.accessibilityElement(children: .combine) }
        else { Button { shell.go("task", ["id": .str(n.task)]) } label: { inner }.buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton) }
    }
}

// MARK: 每個專案

struct ProjectsPage: Decodable, Equatable {
    struct List: Decodable, Equatable { var title: String, sub: String }
    struct Mind: Decodable, Equatable, Identifiable { var id: String, ai: AiMark, text: String }
    struct Minds: Decodable, Equatable { var title: String, rows: [Mind] }
    struct Made: Decodable, Equatable { var title: String, rows: [MadeLine] }
    var title: String, sub: String, nums: [Tally], list: List, all: PlaceLine, folders: [Folder], add: Words, ais: Minds, move: Words, bring: String, carry: String, made: Made, safe: String
    var note: Notice?
}
struct ProjectsView: View {
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("projects") { (p: ProjectsPage) in
            Framed(title: p.title, page: "cover") { past in
                Text(p.title).font(.ming(35, .largeTitle)).headline(past)
                Text(p.sub).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
                TallyBox(list: p.nums).padding(.top, 18)
            } rest: {
                if p.note != nil { SimNote(note: p.note) }
                Part(title: p.list.title, sub: p.list.sub) {
                    PlaceRow(p: p.all, fill: shell.theme.cover.soft, line: false)
                    Even(per: 2, gap: 10, line: 10) { ForEach(p.folders) { f in FolderCard(f: f) }; add(p.add) }
                }
                Part(title: p.ais.title) {
                    VStack(spacing: 0) {
                        ForEach(p.ais.rows) { a in
                            Button { shell.go("mind", ["ai": .str(a.id)]) } label: {
                                HStack(spacing: 14) {
                                    MarkTile(ai: a.ai, back: .shelf)
                                    VStack(alignment: .leading, spacing: 3) { Text(a.ai.name).font(.ming(17.5, .headline)); Text(a.text).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                                    Chev()
                                }
                                .padding(.vertical, 12).contentShape(Rectangle())
                            }
                            .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
                        }
                        Hair()
                    }
                }
                Box(pad: 18) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(p.move.title).font(.ming(20, .title3)).accessibilityAddTraits(.isHeader)
                        Text(p.move.text).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                        Spread { Button(p.bring) { desk.open(.bring("")) }.buttonStyle(Pale(kind: .ink)); Button(p.carry) { desk.open(.carry("")) }.buttonStyle(Pale(kind: .white)) }.padding(.top, 8)
                    }
                }
                if !p.made.rows.isEmpty { Part(title: p.made.title) { MadeRows(list: p.made.rows) } }
                Text(p.safe).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func add(_ w: Words) -> some View {
        Button { desk.open(.folder("")) } label: {
            VStack(alignment: .leading, spacing: 5) { Image(systemName: "plus").font(.system(size: 18, weight: .semibold)); Text(w.title).font(.ming(20, .title3)); Text(w.text).font(.note).foregroundStyle(Color.ink2) }
                .multilineTextAlignment(.leading).padding(16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .overlay { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }.contentShape(Rectangle())
        }
        .buttonStyle(.card).padding(.top, 12).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}
/// 一個專案一列：圖示、名字、裡面有多少
struct PlaceRow: View {
    let p: PlaceLine
    var fill = Color.shelf, line = true
    var run: (() -> Void)?
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { if let run { run() } else { shell.go("project", ["id": .str(p.id)]) } } label: {
            HStack(spacing: 14) {
                Image(systemName: Icon.name(p.icon)).font(.system(size: 18, weight: .semibold)).frame(width: 46, height: 46).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(fill) }
                VStack(alignment: .leading, spacing: 3) { Text(p.name).font(.ming(17.5, .headline)).lineLimit(1); Text(p.text).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                Chev()
            }
            .padding(.vertical, line ? 12 : 4).contentShape(Rectangle())
        }
        .buttonStyle(.card).overlay(alignment: .top) { if line { Hair() } }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}

// MARK: 一個專案

struct ProjectPage: Decodable, Equatable {
    struct Bot: Decodable, Equatable, Identifiable { var id: String, name: String, face: Face }
    struct Rules: Decodable, Equatable { var title: String, sub: String, none: String, rows: [RuleLine] }
    struct Made: Decodable, Equatable { var title: String, sub: String, rows: [MadeLine] }
    struct One: Decodable, Equatable {
        var id: String, name: String, holds: String, who: String, bots: [Bot], carry: String, edit: String, rules: Rules, notes: NotesPart, hint: String, add: String, made: Made
        var note: Notice?
        var also: PlaceLine?                     // 「大家都要知道」：每個專案都照做的那幾條
    }
    var gone: Words?
    var one: One?
}
struct ProjectView: View {
    let id: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("project", ["id": .str(id)]) { (p: ProjectPage) in
            if let one = p.one { page(one) } else if let g = p.gone { Gone(words: g, icon: "folder") }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func page(_ p: ProjectPage.One) -> some View {
        Framed(title: p.name, page: "cover") { past in
            Text(p.name).font(.ming(35, .largeTitle)).headline(past)
            Text(p.holds).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            if !p.bots.isEmpty { crew(p).padding(.top, 16) }
        } rest: {
            if p.note != nil { SimNote(note: p.note) }
            Part(title: p.rules.title, sub: p.rules.sub) {
                if p.rules.rows.isEmpty { Text(p.rules.none).font(.subheadline).foregroundStyle(Color.ink2) }
                else { VStack(spacing: 0) { ForEach(p.rules.rows) { k in RuleRow(k: k).overlay(alignment: .top) { Hair() } }; Hair() } }
                if let a = p.also { PlaceRow(p: a, line: false) }
            }
            Part(title: p.notes.title, sub: p.notes.sub) {
                if p.notes.rows.isEmpty { Text(p.notes.none).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } else { NoteRows(list: p.notes.rows) }
                JotBox(id: id, hint: p.hint, go: p.add)
            }
            if !p.made.rows.isEmpty { Part(title: p.made.title, sub: p.made.sub) { MadeRows(list: p.made.rows) } }
        }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { desk.open(.carry(id)) } label: { Image(systemName: "doc.on.doc") }.tint(.ink).accessibilityLabel(p.carry)
                if !p.edit.isEmpty { Button { desk.open(.folder(id)) } label: { Image(systemName: "pencil") }.tint(.ink).accessibilityLabel(p.edit) }
            }
        }
    }
    /// 會來看的 bot。「大家都要知道」是每一個都會看，只排臉
    private func crew(_ p: ProjectPage.One) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(p.who).font(.note)
            HStack(alignment: .top, spacing: 6) {
                ForEach(p.bots) { b in
                    if p.edit.isEmpty { BotFace(b.face, size: 38, calm: true).accessibilityHidden(true) }
                    else { Button { desk.open(.bot(b.id)) } label: { VStack(spacing: 4) { BotFace(b.face, size: 42, calm: true); Text(b.name).font(.caption.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8) }.frame(minWidth: 58, minHeight: 64).contentShape(Rectangle()) }.buttonStyle(.card) }
                }
            }
        }
    }
}
/// 最下面那一格：寫一句，按「記下來」。沒記進去的話字留著，提示上會說為什麼
private struct JotBox: View {
    let id: String, hint: String, go: String
    @State private var text = ""
    @State private var no = 0
    @FocusState private var typing: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 8) {
            TextField(hint, text: $text).font(.body).submitLabel(.done).focused($typing).onSubmit(save).accessibilityLabel("要記住的事")
                .padding(.horizontal, 15).frame(minHeight: 50).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }
                .modifier(Shake(times: no)).onChange(of: text) { _, t in if t.count > 120 { text = String(t.prefix(120)) } }
            Button(go, action: save).buttonStyle(ZoButton(kind: .soft)).fixedSize()
        }
        .sensoryFeedback(.error, trigger: no)
    }
    private func save() { Task { if await shell.act("noteAdd", ["project": .str(id), "text": .str(text)], as: Bool.self) == true { text = "" } else { withAnimation(.linear(duration: 0.4)) { no += 1 }; typing = true } } }
}
/// 左右搖一搖：這樣不行
struct Shake: ViewModifier, Animatable {
    private var t: CGFloat
    init(times: Int) { t = CGFloat(times) }
    var animatableData: CGFloat { get { t } set { t = newValue } }
    func body(content: Content) -> some View { content.offset(x: sin(t * .pi * 6) * 6) }
}

// MARK: 一個 AI 記得的

struct MindPage: Decodable, Equatable {
    struct Places: Decodable, Equatable { var title: String, sub: String, rows: [PlaceLine] }
    struct Made: Decodable, Equatable { var title: String, rows: [MadeLine] }
    struct One: Decodable, Equatable {
        var id: String, ai: AiMark, sub: String, bring: String, carry: String, notes: NotesPart, places: Places, made: Made
        var note: Notice?
    }
    var gone: Words?
    var one: One?
}
struct MindView: View {
    let ai: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("mind", ["ai": .str(ai)]) { (p: MindPage) in
            if let one = p.one { page(one) } else if let g = p.gone { Gone(words: g, icon: "magnifyingglass") }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func page(_ p: MindPage.One) -> some View {
        Framed(title: p.ai.name, page: "cover") { past in
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 4) { Text(p.ai.name).font(.ming(35, .largeTitle)).lineLimit(1).minimumScaleFactor(0.6).headline(past); Text(p.sub).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading)
                AiBadge(shape: p.ai.shape, color: p.ai.color, scale: 3)
            }
            Spread { Button(p.bring) { desk.open(.bring(ai)) }.buttonStyle(Pale(kind: .ink)); Button(p.carry) { desk.open(.carry("")) }.buttonStyle(Pale(kind: .faint)) }.padding(.top, 18)
        } rest: {
            if p.note != nil { SimNote(note: p.note) }
            Part(title: p.notes.title, sub: p.notes.sub) { if p.notes.rows.isEmpty { Text(p.notes.none).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) } else { NoteRows(list: p.notes.rows) } }
            if !p.places.rows.isEmpty { Part(title: p.places.title, sub: p.places.sub) { VStack(spacing: 0) { ForEach(p.places.rows) { x in PlaceRow(p: x) }; Hair() } } }
            if !p.made.rows.isEmpty { Part(title: p.made.title) { MadeRows(list: p.made.rows) } }
        }
    }
}
