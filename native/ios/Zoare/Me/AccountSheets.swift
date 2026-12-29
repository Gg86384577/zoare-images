import SwiftUI

// 我的 → 設定裡的面板：通知、登入方式、隱私權、刪除帳號

/// 一則通知：有內容的按了展開來看，只有一句的直接去那張訂單、那個商品
struct NoteRow: View {
    let n: Note
    /// 要去別頁之前（在面板裡的先把面板關掉）
    var leave: (() -> Void)?
    @Environment(Shell.self) private var shell
    @State private var wide = false
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { if n.parts.isEmpty { go() } else { withAnimation(.glide) { wide.toggle() } } } label: {
                HStack(spacing: 10) {
                    Text(n.title).leaded(15, 24, .bold).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Text(n.day).remark().fixedSize()
                    if can { Onward().foregroundStyle(Color.ink2).rotationEffect(.degrees(n.parts.isEmpty ? 0 : wide ? -90 : 90)) }
                }
                .padding(.vertical, 10).frame(minHeight: 52).contentShape(Rectangle())
            }
            .buttonStyle(.card).disabled(!can)
            if wide {
                VStack(alignment: .leading, spacing: 12) {
                    words.leaded(15, 24).tint(.ink).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                    if let g = n.go { Button(g.say) { go() }.buttonStyle(.soft) }
                }
                .padding(.bottom, 14).transition(.opacity)
            }
        }
    }
    private var can: Bool { !n.parts.isEmpty || n.go != nil }
    /// 內容裡的網址可以點
    private var words: Text { n.parts.reduce(Text(verbatim: "")) { all, p in all + (p.link ? web(p.text) : Text(p.text)) } }
    private func web(_ s: String) -> Text {
        var one = AttributedString(s)
        one.link = URL(string: s); one.underlineStyle = Text.LineStyle(pattern: .solid)
        return Text(one)
    }
    private func go() {
        guard let g = n.go else { return }
        leave?()
        Task {
            if leave != nil { try? await Task.sleep(for: .milliseconds(350)) }          // 面板收好再換頁
            shell.go(g.name, g.params)
            await shell.act("noteOpen", ["id": .str(n.id)])
        }
    }
}
struct NotesSheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("notes") { (m: Notes) in
            Sheet(title: m.title) {
                if m.list.isEmpty { Text(m.none).leaded(15, 24).foregroundStyle(Color.ink3) }
                VStack(spacing: 0) { ForEach(m.list) { n in NoteRow(n: n) { dismiss() }; if n.id != m.list.last?.id { Hair() } } }
            }
        }
        .task { await shell.act("noteSeen") }
    }
}

/// 登入方式：加上另一種、拿掉一種
struct WaysSheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var drop: Sure?
    @State private var way = ""
    private struct Out: Decodable { var say: String }
    var body: some View {
        Load("ways") { (m: Ways) in
            Sheet(title: m.title) {
                VStack(spacing: 0) { ForEach(m.rows) { r in row(r); Hair(color: .ink.opacity(0.12)) } }
                Text(m.note).remark()
            }
        }
        .asks($drop, role: .destructive) { Task { let o = await shell.act("dropWay", ["way": .str(way)], as: Out.self); dismiss(); if let o { shell.say(o.say) } } }
    }
    private func row(_ r: Ways.One) -> some View {
        HStack(spacing: 12) {
            WayMark(way: r.way, size: 23)
            VStack(alignment: .leading, spacing: 0) { Text(r.name).leaded(15, 24, .bold); if !r.note.isEmpty { Text(r.note).remark() } }.accessibilityElement(children: .combine)
            Spacer(minLength: 8)
            if r.act == "add" { Button(r.go) { add(r.way) }.buttonStyle(.soft).accessibilityLabel("\(r.go) \(r.name)") }
            if r.act == "drop" { UnderLink(r.go, size: 15) { way = r.way; drop = r.drop }.accessibilityLabel("\(r.go) \(r.name)") }
        }
        .padding(.vertical, 11).frame(minHeight: 58)
    }
    /// 登入視窗要從最外面打開，所以這一張先收起來
    private func add(_ way: String) { dismiss(); Task { try? await Task.sleep(for: .milliseconds(450)); shell.sign = SignIn(way: way, want: "join") } }
}

struct PrivacySheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    var body: some View {
        Load("privacy") { (m: Privacy) in
            Sheet(title: m.title) {
                if !m.need.isEmpty { Text(m.need).leaded(12, 18.6).padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["lemon"].soft) } }
                ForEach(m.lead, id: \.self) { Text($0).leaded(15, 24).fixedSize(horizontal: false, vertical: true) }
                SpecRows(rows: m.rows, left: 86, size: 13, line: .ink.opacity(0.12))
                if let u = URL(string: m.url) { Button(m.more) { openURL(u) }.buttonStyle(.softWide) }
            }
        }
    }
}

/// 刪除帳號：先看會怎樣、會不見什麼；同一顆按鈕要按兩次才真的做。要等訂單寄出的先登記，登記過的可以反悔
struct GoodbyeSheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var m: Goodbye?
    @State private var why: String?
    @State private var sure = false
    @State private var busy = false
    @State private var staying = false
    private struct Out: Decodable { var say: String }
    private var still: Bool { busy || staying }
    var body: some View {
        Sheet(title: m?.title ?? "刪除帳號", stay: still) {
            if let m { page(m) }
            else if let why { Text(why).leaded(15, 24); Button("再試一次") { self.why = nil; Task { await look() } }.buttonStyle(.softWide) }
            else { HStack(spacing: 10) { ProgressView(); Text("正在看有沒有還沒完成的訂單…").leaded(15, 24).foregroundStyle(Color.ink3) }.frame(minHeight: 90) }
        } foot: {
            if let m { ask(m).disabled(still) }
        }
        .interactiveDismissDisabled(still)
        .task { await look() }
        .sensoryFeedback(.warning, trigger: sure) { _, on in on }
    }
    @ViewBuilder private func page(_ m: Goodbye) -> some View {
        Clean(m.text).leaded(15, 24).fixedSize(horizontal: false, vertical: true)
        if !m.open.isEmpty { VStack(spacing: 0) { ForEach(m.open, id: \.self) { order($0); Hair() } } }
        if !m.gone.isEmpty { VStack(alignment: .leading, spacing: 10) { ForEach(m.gone, id: \.self) { lost($0) } } }
        if !m.keep.isEmpty { Text(m.keep).remark() }
        if let why { NoteBox(text: why, icon: "exclamationmark.triangle", fill: shell.theme["alt"].soft) }
    }
    @ViewBuilder private func ask(_ m: Goodbye) -> some View {
        if m.undo.isEmpty { Button(m.no) { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true)) } else { Button(m.undo) { stay() }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
        if m.yes.isEmpty { Button(m.no) { dismiss() }.buttonStyle(ZoButton(kind: .ink, wide: true)) } else { yes(m) }
    }
    private func order(_ id: String) -> some View {
        Button { dismiss(); Task { try? await Task.sleep(for: .milliseconds(350)); shell.go("order", ["id": .str(id)]) } } label: { ListRow(title: "訂單 \(id)", text: "") }.buttonStyle(.card)
    }
    private func lost(_ t: String) -> some View {
        HStack(alignment: .top, spacing: 8) { Image(systemName: "xmark").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.ink3).frame(width: 18, height: 23); Text(t).leaded(15, 22.5).fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine)
    }
    private func yes(_ m: Goodbye) -> some View {
        Button { press() } label: { if busy { HStack(spacing: 8) { ProgressView().tint(.ink2); Text(m.busy) } } else { Text(sure ? m.sure : m.yes) } }.buttonStyle(ZoButton(kind: sure ? .stamp : .soft, wide: true))
    }
    private func look() async {
        let r = await shell.attempt("gone", as: Goodbye.self)
        withAnimation(.glide) { m = r.ok; why = r.why }
    }
    private func press() {
        guard sure else { withAnimation(.slap) { sure = true }; return }
        busy = true; why = nil
        Task {
            let r = await shell.attempt("gone", ["sure": true], as: Goodbye?.self)
            busy = false; sure = false
            if let w = r.why { withAnimation(.slap) { why = w } } else if let next = r.ok ?? nil { withAnimation(.glide) { m = next } } else { dismiss() }          // 刪好了：大腦會重新打開，回到封面。next＝登記好了，或剛剛又多了一張單
        }
    }
    private func stay() {
        staying = true; why = nil
        Task {
            let r = await shell.attempt("stay", as: Out.self)
            staying = false
            if let w = r.why { withAnimation(.slap) { why = w } } else { dismiss(); if let o = r.ok { shell.say(o.say) } }
        }
    }
}
