import SwiftUI

// 記憶的面板：改一件、開專案、改專案、從別的 AI 搬進來、整份帶過去

private struct None: Decodable {}

/// 改一件記住的事：內容、放在哪個專案；也可以刪掉
struct NoteSheet: View {
    struct Page: Decodable, Equatable { var id: String, text: String, from: String, at: String, places: [Named] }
    let id: String
    var body: some View {
        Load("noteEdit", ["id": .str(id)]) { (got: Page?) in
            if let p = got { NoteForm(p: p) } else { Sheet(title: "這一件已經不在了") { Text("它可能刪掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct NoteForm: View {
    let p: NoteSheet.Page
    @State private var text: String
    @State private var at: String
    @State private var bad: String?
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: NoteSheet.Page) { self.p = p; _text = State(initialValue: p.text); _at = State(initialValue: p.at) }
    var body: some View {
        Sheet(title: "記住的事") {
            VStack(alignment: .leading, spacing: 22) {
                FieldBox(label: "內容", place: "", text: $text, hint: p.from, bad: bad, max: 120, lines: 3).onChange(of: text) { bad = nil }
                Labeled(title: "放在哪個專案") { Flow { ForEach(p.places) { x in Chip(text: x.name, on: x.id == at) { at = x.id } } } }
                Drop(text: "刪掉這一條") { dismiss(); later { Task { await shell.act("noteDrop", ["id": .str(p.id)]) } } }
            }
        } foot: {
            Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
            Button("存好") { save() }.buttonStyle(.inkTall)
        }
    }
    private func save() {
        Task {
            let got = await shell.attempt("noteSave", ["id": .str(p.id), "text": .str(text), "project": .str(at)], as: None?.self)
            if let why = got.why { withAnimation { bad = why } } else { dismiss() }
        }
    }
}

/// 開一個專案、改一個專案（名字；自己開的還可以改「提到哪些字就算」；也可以收掉）
struct FolderSheet: View {
    struct Page: Decodable, Equatable { var id: String, title: String, name: String, eg: String, hint: String, own: Bool, words: String, wordsName: String, wordsHint: String, note: String, close: String, back: String, save: String }
    let id: String                               // 空的＝開一個新的
    var body: some View {
        Load("projectEdit", ["id": .str(id)]) { (got: Page?) in
            if let p = got { FolderForm(p: p) } else { Sheet(title: "這個專案收掉了") { Text("剛剛收掉的話，可以按提示上的「復原」。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct FolderForm: View {
    let p: FolderSheet.Page
    @State private var name: String
    @State private var words: String
    @State private var bad: String?
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: FolderSheet.Page) { self.p = p; _name = State(initialValue: p.name); _words = State(initialValue: p.words) }
    var body: some View {
        Sheet(title: p.title) {
            VStack(alignment: .leading, spacing: 20) {
                FieldBox(label: "名字", place: p.eg, text: $name, hint: p.hint.isEmpty ? nil : p.hint, bad: bad, max: 20).onChange(of: name) { bad = nil }
                if p.own { FieldBox(label: p.wordsName, place: "", text: $words, hint: p.wordsHint, max: 80) }
                if !p.note.isEmpty { Text(p.note).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
                if !p.close.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Drop(text: p.close) { dismiss(); later { shell.back(); Task { await shell.act("projectDrop", ["id": .str(p.id)]) } } }
                        if !p.back.isEmpty { Text(p.back).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
                    }
                }
            }
        } foot: {
            Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
            Button(p.save) { save() }.buttonStyle(.inkTall)
        }
    }
    private func save() {
        Task {
            if p.id.isEmpty {
                let got = await shell.attempt("projectNew", ["name": .str(name)], as: String.self)
                if let why = got.why { withAnimation { bad = why } } else if let id = got.ok { dismiss(); later { shell.go("project", ["id": .str(id)]) } }
            } else {
                let got = await shell.attempt("projectSave", ["id": .str(p.id), "name": .str(name), "words": .str(words)], as: None?.self)
                if let why = got.why { withAnimation { bad = why } } else { dismiss() }
            }
        }
    }
}

/// 從別的 AI 搬進來：選哪一個 → 把一句話貼去問它 → 把它的回答貼回來 → 自動分到各個專案
struct BringSheet: View {
    struct Maker: Decodable, Equatable, Identifiable { var id: String, ai: AiMark }
    struct Page: Decodable, Equatable { var title: String, which: String, ais: [Maker], at: String, ask: String, line: String, copy: String, copied: String, paste: String, eg: String, safe: String, go: String }
    let ai: String
    var body: some View { Load("bring", ["ai": .str(ai)]) { (p: Page) in BringForm(p: p) }.presentationBackground(Color.paper) }
}
private struct BringForm: View {
    struct See: Decodable, Equatable { var n: Int, say: String, skip: [String], skipSay: String }
    struct Got: Decodable, Equatable { var n: Int, word: String, notes: [String], places: [PlaceLine], wrong: String, ok: String, skip: [String], skipSay: String }
    let p: BringSheet.Page
    @State private var who: String
    @State private var text = ""
    @State private var see: See?
    @State private var got: Got?
    @State private var busy = false
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: BringSheet.Page) { self.p = p; _who = State(initialValue: p.at) }
    var body: some View {
        Sheet(title: p.title) {
            if let g = got { done(g).transition(.opacity) } else { form.transition(.opacity) }
        } foot: {
            if let g = got {
                Button { dismiss(); later { Task { await shell.act("bringUndo") } } } label: { Label("復原", systemImage: "arrow.uturn.backward") }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                Button(g.ok) { dismiss() }.buttonStyle(.inkTall)
            } else {
                Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                Button(p.go) { move() }.buttonStyle(.inkTall).disabled(busy || (see?.n ?? 0) == 0)
            }
        }
        // 貼上來的那一段先看有幾件、略過哪幾行：停一下再問，邊打字邊算才不會卡
        .task(id: text) {
            if !text.isEmpty { try? await Task.sleep(for: .milliseconds(180)) }
            guard !Task.isCancelled else { return }
            if let s = try? await shell.brain.view("bringSee", ["text": .str(text)], as: See.self) { withAnimation(.glide) { see = s } }
        }
    }
    private var form: some View {
        VStack(alignment: .leading, spacing: 24) {
            Labeled(title: p.which) { Flow { ForEach(p.ais) { a in maker(a) } } }
            Labeled(title: p.ask) {
                Box(pad: 16) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(p.line).font(.subheadline).lineSpacing(4).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                        Button { copy(p.line, shell, say: p.copied) } label: { Label(p.copy, systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .soft, back: .paper))
                    }
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                FieldBox(label: p.paste, place: p.eg, text: $text, hint: see?.say ?? "", max: 20000, lines: 5)
                if let s = see { Skipped(list: s.skip, say: s.skipSay) }
            }
            Text(p.safe).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
        }
    }
    private func maker(_ a: BringSheet.Maker) -> some View {
        let on = a.id == who, shape = Capsule()
        return Button { who = a.id } label: {
            HStack(spacing: 7) { AiBadge(shape: a.ai.shape, color: a.ai.color); Text(a.ai.name).font(.subheadline.weight(.semibold)) }.foregroundStyle(on ? Color.paper : .ink).padding(.horizontal, 14).frame(minHeight: 44).background { shape.fill(on ? Color.ink : .shelf) }.contentShape(shape)
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
    private func done(_ g: Got) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline, spacing: 8) { Text("\(g.n)").font(.fat(54, .largeTitle)); Text(g.word).font(.ming(20, .title3)) }.accessibilityElement(children: .combine)
            ForEach(g.notes, id: \.self) { Text($0).font(.note).foregroundStyle(Color.ink2) }
            VStack(spacing: 0) { ForEach(g.places) { x in PlaceRow(p: x, run: { dismiss(); later { shell.go("project", ["id": .str(x.id)]) } }) }; Hair() }
            Text(g.wrong).font(.note).foregroundStyle(Color.ink2)
            Skipped(list: g.skip, say: g.skipSay)
        }
    }
    private func move() {
        busy = true
        Task {
            let r = await shell.act("bringIn", ["ai": .str(who), "text": .str(text)], as: Got?.self)
            busy = false
            if let g = r ?? nil { withAnimation(.glide) { got = g } }          // 什麼都沒搬到：提示上會說為什麼，貼的那一段留著
        }
    }
}
/// 略過了哪幾行：平常收著。少搬了一條的話，要看得出來是哪一條
private struct Skipped: View {
    let list: [String], say: String
    var body: some View {
        if !list.isEmpty { Fold(title: say) { VStack(alignment: .leading, spacing: 6) { ForEach(Array(list.enumerated()), id: \.offset) { _, l in Text(l).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }.frame(maxWidth: .infinity, alignment: .leading) } }
    }
}

/// 整份帶去給別的 AI：先看會帶什麼，再複製
struct CarrySheet: View {
    private struct Page: Decodable, Equatable { var title: String, say: String, text: String, copied: String }
    let id: String                               // 空的＝整份
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("carry", ["id": .str(id)]) { (p: Page) in
            Sheet(title: p.title) {
                Text(p.say).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                Box(pad: 16) { Text(p.text).font(.footnote).lineSpacing(4).textSelection(.enabled).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading) }
            } foot: {
                Button("關閉") { dismiss() }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true))
                Button { copy(p.text, shell, say: p.copied) } label: { Label("複製", systemImage: "doc.on.doc") }.buttonStyle(.inkTall)
            }
        }
        .presentationBackground(Color.paper)
    }
}
