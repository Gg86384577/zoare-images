import SwiftUI

// 後台動手前的確認：每一個會改到訂單的按鈕都先開這一張，寫清楚會發生什麼、會不會傳 LINE 給客人。
// 內容、檢查、做好了說什麼都是大腦的（app/js/console/officeask.js），跟網頁同一份；這裡只管畫、管他填的字。
// 做成了關起來、說一句；沒做成面板留著，寫為什麼。不確定做了沒的，「確定」那顆會收掉：先看過訂單，不能照舊再按一次。

struct AskPage: Decodable, Equatable {
    struct Pick: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
    /// kind：code 寄件代碼｜fee 國際運費｜pick 選一個｜step 加減幾件｜text 一行字｜area 好幾行
    struct Field: Decodable, Equatable, Identifiable { var id: String, kind: String, label: String, eg: String, unit: String, keys: String, caps: Bool, quiet: Bool, code: Bool, two: Bool, rows: Int, max: Int, list: [Pick] }
    struct Quote: Decodable, Equatable { var text: String, b: String }
    var title: String, kv: [Pair], text: String, pre: String, note: String, fields: [Field], small: String, yes: String, no: String, doing: String, look: String, start: [String: String], now: AskState
    var box: Quote?
}
/// 照現在填的：每一格下面那句、有沒有問題、要不要出現；會不會傳 LINE
struct AskState: Decodable, Equatable {
    struct Row: Decodable, Equatable { var hint: String, bad: Bool, show: Bool, clean: String }
    struct Line: Decodable, Equatable { var sends: Bool, text: String }
    var rows: [String: Row]
    var line: Line?
}
/// 按下去之後：done 做好了｜fail 沒成功｜bad 有一格要改｜say 提醒一句｜next 改開另一張｜gone 放太久了
struct AskDone: Decodable, Equatable { var how: String, say: String, icon: String, at: String, leave: String, long: Bool, look: Bool; var next: Press? }

struct AskSheet: View {
    let x: Press, no: Int
    @State private var p: AskPage?
    @State private var lost = false
    @Environment(Shell.self) private var shell
    static func args(_ x: Press, _ no: Int) -> Args { ["no": .int(no), "kind": .str(x.ask), "at": .str(x.at), "more": .str(x.more)] }
    init(x: Press, no: Int) { self.x = x; self.no = no; _p = State(initialValue: Shell.current?.peek("officeAsk", Self.args(x, no))) }
    var body: some View {
        Group {
            if let p { AskForm(p: p, no: no) }
            else if lost { Sheet(title: "這一筆剛剛變了") { Text("資料更新過，回去看一下現在的樣子。").font(.subheadline).foregroundStyle(Color.ink2) } }
            else { ProgressView().controlSize(.large).tint(.ink2).frame(maxWidth: .infinity, minHeight: 280).presentationDetents([.height(320)]) }
        }
        .presentationBackground(Color.paper)
        // 只問一次：開著的時候資料換新了，他看到的這一張也不會自己變
        .task {
            shell.forget("officeAsk", Self.args(x, no))
            guard p == nil else { return }
            if let got = try? await shell.brain.view("officeAsk", Self.args(x, no), as: AskPage?.self) { p = got } else { lost = true }
        }
    }
}

private struct AskForm: View {
    /// 不用重畫的：面板是不是已經關了（等結果的時候他把它收起來）
    private final class Memo { var gone = false }
    let p: AskPage, no: Int
    @State private var form: [String: String]
    @State private var now: AskState
    @State private var bad: [String: String] = [:]
    @State private var oops = ""
    @State private var stop = false              // 不能照舊再按：只剩「我先看一下」
    @State private var busy = false
    @State private var wobble = 0
    @State private var my = Memo()
    #if DEBUG
    @State private var tried = 0
    #endif
    @FocusState private var at: String?
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.dismiss) private var dismiss
    init(p: AskPage, no: Int) { self.p = p; self.no = no; _form = State(initialValue: p.start); _now = State(initialValue: p.now) }
    private var args: Args { ["no": .int(no), "form": .dict(form.mapValues { JSON.str($0) })] }

    var body: some View {
        ScrollViewReader { reader in
            Sheet(title: p.title) {
                PairList(rows: p.kv)
                if !p.text.isEmpty { rich(p.text).font(.body).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
                if !p.pre.isEmpty { Box { Text(p.pre).font(.body).lineSpacing(4).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) } }
                MissBox(text: p.note)
                if let q = p.box { Box { VStack(alignment: .leading, spacing: 6) { Text(q.text).font(.subheadline).lineSpacing(3).lineLimit(4); Text(q.b).font(.subheadline.weight(.bold)) } } }
                ForEach(p.fields) { f in if now.rows[f.id]?.show != false { field(f).id(f.id).transition(.opacity) } }
                if !p.small.isEmpty { Text(p.small).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
                if let l = now.line { line(l) }
                if !oops.isEmpty { Label(oops, systemImage: "exclamationmark.circle.fill").font(.subheadline.weight(.bold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true).foregroundStyle(Color.stamp).id("oops").transition(.opacity) }
            } foot: {
                Button(stop ? p.look : p.no) { dismiss() }.buttonStyle(ZoButton(kind: stop ? .ink : .soft, tall: true, wide: true))
                if !stop {
                    Button { go(reader) } label: { HStack(spacing: 8) { if busy { ProgressView().tint(.paper) }; Text(busy ? p.doing : p.yes) } }.buttonStyle(.inkTall).disabled(busy)
                }
            }
            #if DEBUG
            .onChange(of: tried) { go(reader) }
            #endif
        }
        #if DEBUG
        // 拍照用：-form '{"st":"listed"}' 先填好幾格、-go 直接按下去（看擋下來的樣子）
        .task {
            if let more = Launch.value("-form").flatMap({ try? JSONDecoder().decode([String: String].self, from: Data($0.utf8)) }) { form.merge(more) { $1 } }
            if Launch.args.contains("-go") { try? await Task.sleep(for: .milliseconds(600)); tried += 1 }
        }
        #endif
        .task(id: form) { if form != p.start || now != p.now, let n = try? await shell.brain.view("officeNow", args, as: AskState?.self) { withAnimation(.slap) { now = n } } }
        // 寄件代碼：離開那一格才整理（空白拿掉、變大寫），打到一半不會被改
        .onChange(of: at) { was, _ in if let was, p.fields.contains(where: { $0.id == was && $0.kind == "code" }), let c = now.rows[was]?.clean, !c.isEmpty, c != form[was] { form[was] = c } }
        .sensoryFeedback(.error, trigger: wobble)
        .onDisappear { my.gone = true }
    }

    // MARK: 要填的

    private func text(_ id: String) -> Binding<String> { Binding { form[id] ?? "" } set: { form[id] = $0; clear(id) } }
    private func clear(_ id: String) { if bad[id] != nil { withAnimation(.slap) { bad[id] = nil } } }
    /// 那一格下面的紅字：按了之後說的，或邊打就看得出來不對的
    private func wrong(_ f: AskPage.Field) -> String? { let hint = now.rows[f.id]?.hint ?? ""; if let b = bad[f.id] { return b.isEmpty ? hint : b }; return now.rows[f.id]?.bad == true ? hint : nil }
    @ViewBuilder private func field(_ f: AskPage.Field) -> some View {
        let hint = now.rows[f.id]?.hint ?? ""
        switch f.kind {
        case "fee": fee(f, hint)
        case "pick": pick(f)
        case "step": step(f, hint)
        case "area": FieldBox(label: f.label, place: f.eg, text: text(f.id), hint: hint, bad: wrong(f), max: f.max > 0 ? f.max : 4000, lines: f.rows, keys: f.code ? .asciiCapable : .default, mono: f.code, quiet: f.quiet).focused($at, equals: f.id)
        case "code": FieldBox(label: f.label, place: f.eg, text: text(f.id), hint: hint, bad: wrong(f), max: 40, keys: .asciiCapable, caps: true).focused($at, equals: f.id)
        default: FieldBox(label: f.label, place: f.eg, text: text(f.id), hint: hint, bad: wrong(f), max: f.max > 0 ? f.max : 200, keys: Self.keys[f.keys] ?? .default, unit: f.unit, caps: f.caps, quiet: f.quiet).focused($at, equals: f.id)
        }
    }
    private static let keys: [String: UIKeyboardType] = ["numeric": .numberPad, "decimal": .decimalPad, "url": .URL]
    /// 國際運費：直接填金額，或打幾公斤幫他算
    private func fee(_ f: AskPage.Field, _ hint: String) -> some View {
        struct Got: Decodable { var n: String }
        let yen = Binding { form[f.id] ?? "" } set: { form[f.id] = $0; if form["kg"]?.isEmpty == false { form["kg"] = "" }; clear(f.id) }
        let kg = Binding { form["kg"] ?? "" } set: { v in form["kg"] = v; clear(f.id); Task { if let g = try? await shell.brain.view("officeFee", ["kg": .str(v)], as: Got.self), !g.n.isEmpty, form["kg"] == v { form[f.id] = g.n } } }
        return VStack(alignment: .leading, spacing: 7) {
            Text(f.label).font(.subheadline.weight(.bold)).accessibilityHidden(true)
            HStack(spacing: 8) {
                FieldBox(label: f.label, place: "0", text: yen, bad: wrong(f).map { _ in "" }, max: 5, keys: .numberPad, unit: "元", quiet: true).focused($at, equals: f.id)
                FieldBox(label: "包裹幾公斤，幫你算運費", place: "幾公斤", text: kg, max: 5, keys: .decimalPad, unit: "公斤", quiet: true)
            }
            if let w = wrong(f) { Label(w, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) } else if !hint.isEmpty { Text(hint).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).contentTransition(.numericText()) }
        }
    }
    private func pick(_ f: AskPage.Field) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            if !f.label.isEmpty { Text(f.label).font(.subheadline.weight(.bold)) }
            if f.two { Even(per: 2, gap: 8) { ForEach(f.list) { c in choice(c, f) } } } else { VStack(spacing: 8) { ForEach(f.list) { c in choice(c, f) } } }
            if let w = wrong(f), !w.isEmpty { Label(w, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) }
        }
        .sensoryFeedback(.selection, trigger: form[f.id])
    }
    private func choice(_ c: AskPage.Pick, _ f: AskPage.Field) -> some View {
        OptionRow(name: c.name, note: c.text, on: form[f.id] == c.id) { withAnimation(.slap) { form[f.id] = c.id }; clear(f.id) }.frame(maxWidth: .infinity)
    }
    /// 加減幾件：旁邊那句跟著變
    private func step(_ f: AskPage.Field, _ hint: String) -> some View {
        let n = Int(form[f.id] ?? "") ?? 0, most = f.max > 0 ? f.max : 9999
        return HStack(spacing: 14) {
            Counter(n: n, unit: "件", minus: n > 0, plus: n < most, each: "件") { d in form[f.id] = "\(Swift.max(0, Swift.min(most, n + d)))" }
            Text(hint).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity)
            Spacer(minLength: 0)
        }
    }
    /// 會不會傳 LINE 給客人
    private func line(_ l: AskState.Line) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) { Image(systemName: l.sends ? "message.fill" : "eye.fill").font(.system(size: 14, weight: .semibold)); Text(l.text).font(.subheadline.weight(l.sends ? .bold : .medium)).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }
            .foregroundStyle(l.sends ? Color.ink : .ink2).padding(.horizontal, 14).padding(.vertical, 13).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine)
    }

    // MARK: 按下去

    private func go(_ reader: ScrollViewProxy) {
        guard !busy else { return }
        at = nil
        withAnimation(.slap) { oops = ""; busy = true }
        Task {
            let r = await shell.act("officeGo", args, as: AskDone.self)
            withAnimation(.slap) { busy = false }
            guard let r else { return }          // 大腦出錯：原因已經跳出來了
            switch r.how {
            case "done": if my.gone { tell(r) } else { dismiss(); later { tell(r) } }
            case "next": dismiss(); later { desk.press(r.next, shell) }
            case "say": shell.say(r.say, icon: r.icon.isEmpty ? "info" : r.icon)
            case "bad": withAnimation(.slap) { bad[r.at] = r.say; reader.scrollTo(r.at, anchor: .center) }; wobble += 1; at = r.at
            default:
                if my.gone { shell.toast = Toast(text: r.say, icon: "alert", ms: 4200); return }
                withAnimation(.slap) { oops = r.say; stop = r.look || r.how == "gone"; reader.scrollTo("oops", anchor: .bottom) }
                wobble += 1
            }
        }
    }
    /// 做好了：這張單（這組）不在了就先離開那一頁；一兩句跳一下就好，很多行的開一張給他看
    private func tell(_ r: AskDone) {
        if !r.leave.isEmpty, shell.path.last?.name == r.leave { shell.back() }
        if r.long, desk.panel == nil { desk.open(.said(r.say)) } else { shell.toast = Toast(text: r.say, ms: r.say.count > 18 ? 3200 : 2200) }
    }
}

/// 很長的結果（哪幾位沒傳到 LINE…）：留著讓他慢慢看、可以複製
struct SaidSheet: View {
    let text: String
    var body: some View { Sheet(title: "處理好了") { Text(text).font(.body).lineSpacing(5).textSelection(.enabled).fixedSize(horizontal: false, vertical: true) }.presentationBackground(Color.paper) }
}
