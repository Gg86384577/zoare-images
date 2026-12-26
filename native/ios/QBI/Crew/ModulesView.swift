import SwiftUI

// 功能與技能：每個功能開著沒、忙不忙；你說過的「以後都…」一條一列，隨時可以關、可以改。
// 寫什麼字、怎麼算，都是大腦（native/brain/desk/modules.js）說的，跟網頁同一份。

struct ModulesPage: Decodable, Equatable {
    struct Fact: Decodable, Equatable { var n: Int, word: String, text: String }
    struct Mod: Decodable, Equatable, Identifiable {
        var id: String, name: String, sub: String, on: Bool, live: Bool, face: Face
        var tag: Mark?
        var pct: Int?                            // 空的＝沒在做，或真的 AI 在做（不知道做到幾成）
    }
    struct Lane: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, pct: Int, top: Bool, live: Bool, note: String, mods: [Mod] }
    struct Works: Decodable, Equatable { var off: String, lanes: [Lane] }
    struct Group: Decodable, Equatable, Identifiable { var id: String, name: String, hint: String, list: [RuleLine] }
    struct Empty: Decodable, Equatable { var title: String, text: String, go: String }
    struct Rules: Decodable, Equatable {
        var title: String, sub: String, says: [String], groups: [Group]
        var none: Empty?
    }
    var title: String, at: String, segs: [Named], fact: Fact
    var works: Works?
    var skills: Rules?
}

struct ModulesView: View {
    let first: String                            // 一進來看哪一面：works 功能｜skills 技能
    @State private var picked: String?
    @State private var jump: String?
    @Environment(Shell.self) private var shell
    private var at: String { picked ?? first }
    var body: some View {
        Load("modules", ["tab": .str(at)]) { (p: ModulesPage) in
            Framed(title: p.title, page: "cover", jump: $jump, jumpAt: .top) { past in
                Text(p.title).font(.ming(35, .largeTitle)).headline(past)
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text("\(p.fact.n)").font(.fat(42, .largeTitle)).contentTransition(.numericText(value: Double(p.fact.n))).animation(.slap, value: p.fact.n); Text(p.fact.word).font(.ming(20, .title3)) }.padding(.top, 14).accessibilityElement(children: .combine)
                Text(p.fact.text).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            } bar: {
                Seg(list: p.segs.map { Seg.One(id: $0.id, name: $0.name) }, at: at) { picked = $0 }
            } rest: {
                if let w = p.works { WorksPart(w: w) { jump = $0 } }
                if let s = p.skills { RulesPart(s: s) }
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: 功能

private struct WorksPart: View {
    let w: ModulesPage.Works
    let jump: (String) -> Void
    var body: some View {
        Box(pad: 18) { VStack(spacing: 4) { ForEach(w.lanes) { l in busy(l) } } }
        ForEach(w.lanes) { l in Part(title: l.name, sub: l.note) { VStack(spacing: 0) { ForEach(l.mods) { m in ModRow(m: m).overlay(alignment: .top) { Hair() } }; Hair() } }.id("lane-\(l.id)") }
        Text(w.off).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
    }
    /// 哪一類最忙：一類一條長條，點了跳到那一段
    private func busy(_ l: ModulesPage.Lane) -> some View {
        Button { jump("lane-\(l.id)") } label: {
            HStack(spacing: 12) {
                Text(l.name).font(.footnote.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7).frame(width: 78, alignment: .leading)
                Bar(pct: l.pct, height: 7)
                HStack(spacing: 6) {
                    (Text("\(l.n)").bold() + Text(" 站")).font(.footnote).contentTransition(.numericText())
                    if l.top { Text("最忙").font(.caption2.weight(.bold)).padding(.horizontal, 7).frame(minHeight: 20).background { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(Color.paper) } }
                }
                .fixedSize().frame(minWidth: 74, alignment: .leading)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(l.name)，手上 \(l.n) 站\(l.top ? "，最忙" : "")").accessibilityHint("跳到這一類").accessibilityAddTraits(.isButton)
    }
}
/// 一個功能：誰、現在怎樣、開著沒。點字的地方看細節
private struct ModRow: View {
    let m: ModulesPage.Mod
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 14) {
            Button { shell.go("module", ["id": .str(m.id)]) } label: {
                HStack(spacing: 14) {
                    BotFace(m.face, size: 46, calm: !m.live)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 8) { Text(m.name).font(.ming(18, .headline)); if let t = m.tag { StateTag(mark: t) } }
                        Text(m.sub).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                        if m.live { Group { if let p = m.pct { Bar(pct: p, height: 4) } else { Going() } }.padding(.top, 5) }
                    }
                    .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                }
                .opacity(m.on ? 1 : 0.5).padding(.vertical, 12).frame(minHeight: 70).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            Flip(label: "\(m.name)開著", on: m.on) { v in await shell.act("moduleOn", ["id": .str(m.id), "on": .bool(v)], as: Bool.self) ?? !v }
        }
        .animation(.glide, value: m)
    }
}

// MARK: 技能

/// 你說過的一條規矩：什麼時候、怎麼做、管到哪裡、用過幾次。專案那一頁也用
struct RuleLine: Decodable, Equatable, Identifiable { var id: String, name: String, on: Bool, when: String, big: String, small: String, foot: String }
struct RuleRow: View {
    let k: RuleLine
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        HStack(spacing: 14) {
            Button { desk.open(.skill(k.id)) } label: {
                VStack(alignment: .leading, spacing: 3) {
                    if !k.when.isEmpty { Text(k.when).font(.note).foregroundStyle(Color.ink2) }
                    Text(k.big).font(.ming(18, .headline)).lineSpacing(3)
                    if !k.small.isEmpty { Text(k.small).font(.note).foregroundStyle(Color.ink2).lineSpacing(2) }
                    Text(k.foot).font(.note).foregroundStyle(Color.ink2).contentTransition(.numericText())
                }
                .fixedSize(horizontal: false, vertical: true).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).opacity(k.on ? 1 : 0.5).padding(.vertical, 13).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityHint("改這一條")
            Flip(label: "\(k.name)，開著", on: k.on) { v in await shell.act("flipSkill", ["id": .str(k.id), "on": .bool(v)], as: Bool.self) ?? !v }
        }
        .animation(.glide, value: k.on)
    }
}
private struct RulesPart: View {
    let s: ModulesPage.Rules
    @Environment(Shell.self) private var shell
    var body: some View {
        if let e = s.none { EmptyBox(words: Words(title: e.title, text: e.text), go: e.go, big: true) { shell.toTab("give", ["prefill": .str("以後")]) } }
        ForEach(s.groups) { g in
            VStack(alignment: .leading, spacing: 14) { HeadRow(title: g.name, n: g.list.count, sub: g.hint); VStack(spacing: 0) { ForEach(g.list) { k in RuleRow(k: k).overlay(alignment: .top) { Hair() } }; Hair() } }
        }
        Part(title: s.title, sub: s.sub) {
            VStack(spacing: 0) {
                ForEach(s.says, id: \.self) { t in
                    Button { shell.toTab("give", ["prefill": .str(t)]) } label: {
                        HStack(spacing: 12) { Text(t).font(.ming(17, .headline)).lineSpacing(3).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading); HStack(spacing: 4) { Text("去說"); Image(systemName: "arrow.right").font(.system(size: 11, weight: .bold)) }.font(.note).foregroundStyle(Color.ink2).fixedSize() }
                            .padding(.vertical, 14).frame(minHeight: 56).contentShape(Rectangle())
                    }
                    .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
                }
                Hair()
            }
        }
    }
}
