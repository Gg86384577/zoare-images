import SwiftUI

// 一張「等你處理」的卡片：黃的＝等你同意、淡紅的＝卡住。寫清楚同意之後到底會發生什麼；按一次就算數，提示上可以復原。

struct Fact: Decodable, Equatable { var k: String, v: String }
struct Draft: Decodable, Equatable {
    struct Money: Decodable, Equatable { var about: String, n: Int }
    struct Poster: Decodable, Equatable { var shot: Shot, n: Int }
    var label: String, lines: [String], post: Bool, poster: [Poster], facts: [Fact]
    var money: Money?
}
struct Ask: Decodable, Equatable { var key: String, yes: String, draft: Draft, after: String, why: String, lock: String, ask: String }
/// help＝要不要放「叫 bot 解決」；more＝按「再試一次」先開面板，可以補一句
struct Stuck: Decodable, Equatable { var key: String, why: String, tip: String, help: Bool, more: Bool, sent: Bool }      // sent＝領走了沒有回報：可能已經送出去了，讓他說送了沒
struct Need: Decodable, Equatable, Identifiable {
    var key: String, task: String, title: String, meta: String, say: String
    var face: Face?
    var ask: Ask?
    var stuck: Stuck?
    var id: String { key }
}

struct NeedCard: View {
    let n: Need
    var full = false                     // 等你處理那一頁：草稿全部列出來、多一句為什麼問你
    @Environment(Shell.self) private var shell
    @State private var stamped = false
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button { shell.go("task", ["id": .str(n.task)]) } label: {
                HStack(spacing: 12) {
                    if let f = n.face { BotFace(f, size: 48) }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(n.title).font(.ming(17.5, .headline)).lineSpacing(3).lineLimit(full ? 4 : 2)
                        Text(n.meta).font(.note).foregroundStyle(Color.ink3).contentTransition(.numericText())
                    }
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(n.title)。\(n.meta)，\(n.say)")
            if let a = n.ask {
                AskBody(a: a, full: full)
                if !full { Spacer(minLength: 0) }
                AskActs(a: a, stamped: $stamped)
            } else if let s = n.stuck {
                StuckBody(s: s)
                if !full { Spacer(minLength: 0) }
                Spread { Button("看細節") { shell.go("task", ["id": .str(n.task)]) }.buttonStyle(Pale(kind: .faint)); StuckActs(s: s) }
            }
        }
        .padding(18).frame(maxWidth: .infinity, maxHeight: full ? nil : .infinity, alignment: .topLeading)
        .background { RoundedRectangle(cornerRadius: 22, style: .continuous).fill(shell.theme.soft(n.stuck == nil ? "need" : "stuck")) }
        .overlay { if stamped { Agreed().transition(.identity) } }
        .allowsHitTesting(!stamped)
    }
}
/// 蓋下去的「同意」
struct Agreed: View { var body: some View { Stamp(text: "同意", size: 46, turn: -12).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.paper).rotationEffect(.degrees(-12)) }.accessibilityHidden(true) } }

/// 放在有顏色的卡片上的按鈕：黑的（主要）、白的、淡淡的
struct Pale: ButtonStyle {
    enum Kind { case ink, white, faint }
    var kind: Kind
    func makeBody(configuration c: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: Round.button, style: .continuous)
        c.label.font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 14).frame(maxWidth: .infinity, minHeight: 46)
            .foregroundStyle(kind == .ink ? Color.paper : .ink)
            .background { shape.fill(kind == .ink ? Color.ink : kind == .white ? .paper : .white.opacity(0.55)) }
            .contentShape(shape).scaleEffect(c.isPressed ? 0.965 : 1).animation(.slap, value: c.isPressed)
            .sensoryFeedback(.impact(weight: .light), trigger: c.isPressed) { _, down in down }
    }
}

/// 要你同意的那一塊：草稿、同意之後會怎樣、收不回來的提醒、為什麼問你
struct AskBody: View {
    let a: Ask
    var full = false
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            DraftBox(d: a.draft, full: full)
            VStack(alignment: .leading, spacing: 7) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Image(systemName: "arrow.right").font(.system(size: 12, weight: .bold)).frame(width: 16)
                    VStack(alignment: .leading, spacing: 2) { Text(a.after).fontWeight(.bold); if !a.why.isEmpty { Text(a.why).foregroundStyle(Color.ink3) } }
                }
                if !a.lock.isEmpty { HStack(alignment: .firstTextBaseline, spacing: 8) { Image(systemName: "exclamationmark.triangle").font(.system(size: 12, weight: .bold)).frame(width: 16); Text(a.lock) } }
                if !a.ask.isEmpty { Text(a.ask).foregroundStyle(Color.ink3).padding(.top, 2) }
            }
            .font(.footnote.weight(.medium)).fixedSize(horizontal: false, vertical: true).accessibilityElement(children: .combine)
        }
        .accessibilityElement(children: .contain)
    }
}
/// 退回／以後都同意／同意。按下去先蓋章，再真的送出；沒成功就把章收回來
struct AskActs: View {
    let a: Ask
    @Binding var stamped: Bool
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Spread {
            Button("退回") { desk.open(.back(a.key)) }.buttonStyle(Pale(kind: .faint))
            Button("以後都同意") { go("always") }.buttonStyle(Pale(kind: .white)).accessibilityHint("這一種事以後直接做，不再問")
            Button(a.yes) { go("agree") }.buttonStyle(Pale(kind: .ink))
        }
    }
    private func go(_ act: String) {
        guard !stamped else { return }
        stamped = true
        Task { try? await Task.sleep(for: .milliseconds(620)); if await shell.act(act, ["key": .str(a.key)]) == nil { stamped = false } else { try? await Task.sleep(for: .milliseconds(900)); stamped = false } }
    }
}
struct StuckBody: View {
    let s: Stuck
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("卡在這裡").font(.note).foregroundStyle(Color.ink2)
            Text(s.why).font(.ming(22)).lineSpacing(3)
            Text(s.tip).font(.note).foregroundStyle(Color.ink2)
        }
        .fixedSize(horizontal: false, vertical: true).padding(14).frame(maxWidth: .infinity, alignment: .leading)
        .background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.paper) }.accessibilityElement(children: .combine)
    }
}
struct StuckActs: View {
    let s: Stuck
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Button("再試一次") { if s.more { desk.open(.again(s.key)) } else { Task { await shell.act("tryAgain", ["key": .str(s.key)]) } } }.buttonStyle(Pale(kind: s.help || s.sent ? .white : .ink))
        if s.sent { Button("已經送了") { Task { await shell.act("wasSent", ["key": .str(s.key)]) } }.buttonStyle(Pale(kind: .ink)) }
        if s.help { Button("叫 bot 解決") { Task { await shell.act("callHelp", ["key": .str(s.key)]) } }.buttonStyle(Pale(kind: .ink)) }
    }
}

// MARK: 草稿

/// 這一站準備送出去的東西：貼文排成真的貼文、訂單把金額印得最大
struct DraftBox: View {
    let d: Draft
    var full = false
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if d.post, !full { HStack(alignment: .top, spacing: 14) { PosterView(list: d.poster); VStack(alignment: .leading, spacing: 5) { label; lines } } }
            else {
                label
                if let m = d.money { HStack(alignment: .firstTextBaseline, spacing: 5) { if !m.about.isEmpty { Text(m.about).font(.footnote.weight(.bold)) }; Price(n: m.n, size: 34) } }
                if d.post { PosterView(list: d.poster, big: true) }
                if !d.lines.isEmpty { VStack(alignment: .leading, spacing: 5) { lines } }
            }
            if !d.facts.isEmpty {
                VStack(spacing: 8) {
                    ForEach(d.facts, id: \.k) { f in HStack(alignment: .firstTextBaseline, spacing: 10) { Text(f.k).foregroundStyle(Color.ink2).frame(minWidth: 72, alignment: .leading); Text(f.v).fontWeight(.semibold).frame(maxWidth: .infinity, alignment: .leading) } }
                }
                .font(.footnote).padding(.top, 2)
            }
        }
        .padding(14).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.paper) }
    }
    private var label: some View { Text(d.label).font(.note).foregroundStyle(Color.ink2) }
    @ViewBuilder private var lines: some View {
        if full { LongText(list: d.lines, lead: true) } else { ForEach(Array(d.lines.enumerated()), id: \.offset) { i, l in Text(l).font(.footnote.weight(i == 0 ? .bold : .regular)).lineLimit(i == 0 ? 2 : 1).fixedSize(horizontal: false, vertical: true) } }
    }
}
/// 一行一行的長文字：太長的先放一半，按了看全部（決定要不要同意之前，要看得到整份）。lead＝第一行是標題，粗一點
struct LongText: View {
    let list: [String]
    var lead = false
    @State private var all = false
    private let keep = 14
    var body: some View {
        let long = list.count > keep + 2 && !all
        VStack(alignment: .leading, spacing: 5) {
            ForEach(Array((long ? Array(list.prefix(keep)) : list).enumerated()), id: \.offset) { i, l in linked(l).font(.footnote.weight(lead && i == 0 ? .bold : .regular)).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
            if long { Button { withAnimation(.glide) { all = true } } label: { HStack(spacing: 5) { Text("看全部，還有 \(list.count - keep) 行"); Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)) }.font(.footnote.weight(.bold)).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
/// 一行字裡的網址點得開（只認 http 開頭的）
func linked(_ s: String) -> Text {
    guard s.contains("http"), let find = try? Regex("https?://[^\\s<>\"'）」』】]+") else { return Text(s) }
    var out = AttributedString(), rest = Substring(s.kept)
    while let hit = rest.firstMatch(of: find) {
        out += AttributedString(rest[..<hit.range.lowerBound])
        var word = AttributedString(rest[hit.range])
        word.link = URL(string: String(rest[hit.range]).replacingOccurrences(of: "\u{2060}", with: "")); word.underlineStyle = .single; word.foregroundColor = .ink
        out += word
        rest = rest[hit.range.upperBound...]
    }
    out += AttributedString(rest); out.languageIdentifier = "zh-Hant-TW"          // 不寫的話，手機設英文、簡體的人看到的標點會跑掉
    return Text(out)
}
/// 宣傳圖草稿：一小頁型錄。big＝整張（大標、價格、另外兩款）
struct PosterView: View {
    let list: [Draft.Poster]
    var big = false
    @Environment(Shell.self) private var shell
    var body: some View {
        let page = list.first?.shot.pg ?? "", shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        shape.fill(list.isEmpty ? Color.shelf : shell.theme[page == "lemon" ? "pink" : page].soft)          // 卡片是黃的，圖就不要也是黃的
            .frame(width: big ? nil : 96, height: big ? 236 : 120)
            .overlay {
                if let a = list.first {
                    if big {
                        HStack(spacing: 10) {
                            Pic(shot: a.shot, size: 180).frame(maxWidth: .infinity, maxHeight: .infinity)
                            VStack(spacing: 14) { ForEach(Array(list.dropFirst().prefix(2).enumerated()), id: \.offset) { _, x in Pic(shot: x.shot, size: 80).frame(width: 74, height: 74) } }.frame(width: 92)
                        }
                        .padding(EdgeInsets(top: 56, leading: 16, bottom: 14, trailing: 12))
                        .overlay(alignment: .topLeading) { Text("本週新品").font(.ming(24)).padding(EdgeInsets(top: 14, leading: 16, bottom: 0, trailing: 0)) }
                        .overlay(alignment: .topTrailing) { Price(n: a.n, size: 25).padding(EdgeInsets(top: 15, leading: 0, bottom: 0, trailing: 16)) }
                    } else {
                        Pic(shot: a.shot, size: 90).padding(EdgeInsets(top: 32, leading: 8, bottom: 8, trailing: 8)).overlay(alignment: .topLeading) { Text("本週新品").font(.ming(15, .subheadline)).padding(EdgeInsets(top: 9, leading: 10, bottom: 0, trailing: 0)) }
                    }
                } else { ProgressView().tint(.ink2) }
            }
            .clipShape(shape).accessibilityElement(children: .ignore).accessibilityLabel("宣傳圖草稿")
    }
}

// MARK: 退回

/// 退回：先說清楚退回之後真的會怎樣，再問原因（可以點常用的，也可以自己寫）
struct BackSheet: View {
    let key: String
    private struct Words: Decodable, Equatable { var name: String, body: String, reasons: [String], hint: String }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var why = ""
    var body: some View {
        Load("back", ["key": .str(key)]) { (w: Words) in
            Sheet(title: w.name) {
                VStack(alignment: .leading, spacing: 18) {
                    Text(w.body).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                    Flow { ForEach(w.reasons, id: \.self) { r in Chip(text: r, on: why == r) { why = why == r ? "" : r } } }
                    FieldBox(label: "想改什麼？（可以不寫）", place: "例如：標題要寫結單時間", text: $why, hint: w.hint, max: 60, lines: 2)
                    HStack(spacing: 10) {
                        Button("先不要") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                        Button { let said = why; dismiss(); later { Task { await shell.act("sendBack", ["key": .str(key), "why": .str(said)]) } } } label: { Label(w.name, systemImage: "arrow.uturn.backward") }.buttonStyle(ZoButton(kind: .ink, wide: true))
                    }
                }
            }
        }
        .presentationBackground(Color.paper)
    }
}
/// 再試一次：有真的 AI 在做的時候，先讓你補一句（價格、日期…），來做的那個看得到
struct AgainSheet: View {
    let key: String
    private struct Words: Decodable, Equatable { var name: String, body: String, label: String, hint: String, eg: String }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var more = ""
    var body: some View {
        Load("again", ["key": .str(key)]) { (got: Words?) in
            Sheet(title: got?.name ?? "再試一次") {
                VStack(alignment: .leading, spacing: 18) {
                    if let w = got { Text(w.body).font(.subheadline).fixedSize(horizontal: false, vertical: true); FieldBox(label: w.label, place: w.eg, text: $more, hint: w.hint, max: 200, lines: 3) }
                    HStack(spacing: 10) {
                        Button("先不要") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                        Button { let said = more; dismiss(); later { Task { await shell.act("tryAgain", ["key": .str(key), "more": .str(said)]) } } } label: { Label(got?.name ?? "再試一次", systemImage: "arrow.clockwise") }.buttonStyle(ZoButton(kind: .ink, wide: true))
                    }
                }
            }
        }
        .presentationBackground(Color.paper)
    }
}
/// 面板收好了再做（畫面才看得到變化、下一個面板才出得來）
@MainActor func later(_ run: @escaping @MainActor () -> Void) { Task { try? await Task.sleep(for: .milliseconds(380)); run() } }
