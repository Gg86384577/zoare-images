import SwiftUI

/// 對話裡的一張
struct CardView: View {
    let c: Card
    var nth = 0
    let say: (String, String) -> Void               // 再說一句｜這是要交代的事（第二個是哪一則）
    var body: some View {
        switch c.kind {
        case "me": MyWords(text: c.text ?? "")
        case "plan": if let p = c.plan { PlanCard(c: c, p: p, nth: nth) }
        case "line": if let l = c.line { LineCard(id: c.id, l: l) }
        case "fold": if let f = c.fold { OffCard(id: c.id, f: f) }
        case "skill": if let k = c.skill { RuleCard(id: c.id, k: k) }
        case "unsure": if let u = c.unsure { WhoCard(c: c, u: u) }
        default: if let b = c.box { ReplyCard(id: c.id, b: b, say: say) }
        }
    }
}

/// 你說的那一句：靠右，跟最上面同一個顏色
struct MyWords: View {
    let text: String
    var lines: Int?
    @Environment(Shell.self) private var shell
    var body: some View {
        Text(text).font(.ming(17.5, .headline)).lineSpacing(5).lineLimit(lines).textSelection(.enabled).padding(.horizontal, 17).padding(.vertical, 13)
            .background { UnevenRoundedRectangle(topLeadingRadius: 20, bottomLeadingRadius: 20, bottomTrailingRadius: 6, topTrailingRadius: 20, style: .continuous).fill(shell.theme.cover.soft) }
            .padding(.leading, 44).frame(maxWidth: .infinity, alignment: .trailing).accessibilityLabel("你說：\(text)")
    }
}
/// 灰底上的按鈕：白的
private let onGrey = ZoButton(kind: .soft, wide: true, back: .paper)

/// 一道光掃過去，只掃一次
private struct Glint: ViewModifier {
    @State private var x = -0.6
    @Environment(\.accessibilityReduceMotion) private var still
    func body(content: Content) -> some View {
        content.overlay {
            if !still {
                GeometryReader { g in
                    LinearGradient(colors: [.white.opacity(0), .white.opacity(0.75), .white.opacity(0)], startPoint: .leading, endPoint: .trailing)
                        .frame(width: g.size.width * 0.5).rotationEffect(.degrees(12)).scaleEffect(y: 1.6).offset(x: g.size.width * x)
                }
                .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous)).allowsHitTesting(false).accessibilityHidden(true)
            }
        }
        .onAppear { withAnimation(.easeInOut(duration: 0.95).delay(0.2)) { x = 1.3 } }
    }
}

// MARK: 分配方案

/// 幾點做完 → 派哪幾個 bot、誰跟誰同時做、哪裡要你同意 → 照這樣做
struct PlanCard: View {
    let c: Card, p: Card.Plan
    var nth = 0
    @State private var mins = 0
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 9) {
                    HStack { Text("分配方案").font(.footnote.weight(.medium)).foregroundStyle(Color.ink2); Spacer(minLength: 8); StateTag(mark: p.tag, white: p.tag.k.isEmpty) }
                    if !p.title.isEmpty { Text(p.title).font(.ming(19, .title3)).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
                    eta
                }
                StepTree(b: p.tree, seats: Seats(spots: talk.spots, key: p.task, arrive: talk.fresh.contains(c.id), wait: Double(nth) * 0.135))
                VStack(alignment: .leading, spacing: 5) {
                    if p.mins > 0 { (Text("\(p.pace)，約 ") + Text(verbatim: "\(mins)").font(.fat(22)) + Text(" 分鐘")).font(.ming(17.5, .headline)).contentTransition(.numericText(value: Double(mins))).accessibilityLabel("\(p.pace)，約 \(p.mins) 分鐘") }
                    else { Text(p.pace).font(.ming(17.5, .headline)) }          // 真的 AI 在做的，不猜要多久
                    Text(p.say).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                }
                VStack(spacing: 0) {
                    if !p.skills.isEmpty {
                        Fold(title: "照你存的 \(p.skills.count) 條技能") {
                            VStack(spacing: 0) { ForEach(p.skills) { k in Button { desk.open(.skill(k.id)) } label: { HStack(spacing: 10) { Text(k.name).font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading); Spacer(minLength: 6); Image(systemName: "pencil").font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.ink2) }.frame(minHeight: 46).contentShape(Rectangle()) }.buttonStyle(.card) } }
                        }
                    }
                    Fold(title: "為什麼這樣分配") {
                        VStack(alignment: .leading, spacing: 9) { ForEach(Array(p.why.enumerated()), id: \.offset) { _, w in HStack(alignment: .firstTextBaseline, spacing: 10) { Circle().fill(Color.ink2).frame(width: 5, height: 5).offset(y: -4); Text(w).font(.subheadline).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) } } }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                    Hair()
                }
                if p.alone.isEmpty { acts } else { Freed(text: p.alone) }
            }
        }
        .accessibilityElement(children: .contain).accessibilityLabel("\(p.name)的分配方案")
        .onAppear { withAnimation(.smooth(duration: 0.9).delay(0.2)) { mins = p.mins } }.onChange(of: p.mins) { _, n in withAnimation(.slap) { mins = n } }
    }
    private var eta: some View {
        let e = p.eta
        return VStack(alignment: .leading, spacing: 5) {
            if e.stop.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(e.head + e.day); Text(e.hour).font(.fat(42)).contentTransition(.numericText()); Text(e.tail) }.font(.body.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            } else { Text(e.stop).font(.ming(21, .title2)).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }
            Text(e.sub).font(.footnote.weight(e.tone.isEmpty ? .regular : .semibold)).foregroundStyle(e.tone.isEmpty ? Color.ink2 : .stamp).fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
    private var acts: some View {
        VStack(spacing: 8) {
            Button("照這樣做") { start() }.buttonStyle(.inkTall)
            HStack(spacing: 8) {
                Button("調整") { desk.open(.adjust(c.id)) }.buttonStyle(onGrey)
                Button("不做了") { Task { await shell.act("chatDrop", ["id": .str(c.id)]) } }.buttonStyle(onGrey)
            }
            if p.ask { Button { start(always: true) } label: { Text("以後都直接開始，不用再按").font(.footnote.weight(.semibold)).underline().frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
        .disabled(talk.going.contains(c.id))
    }
    private func start(always: Bool = false) { Task { await talk.go(c, always: always, shell, desk) } }
}
/// 不用你按的：一句話說明為什麼直接開始、順便放行了幾件
private struct Freed: View {
    let text: String
    var icon = "bolt.fill"
    var body: some View { HStack(alignment: .firstTextBaseline, spacing: 8) { Image(systemName: icon).font(.system(size: 13, weight: .bold)); Text(text).font(.subheadline.weight(.semibold)).fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine) }
}

/// 處理完縮成一列：剛交出去的蓋一個章，之後寫現在的狀態；點了去看它做到哪
struct LineCard: View {
    let id: String, l: Card.Line
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { if let g = l.go { shell.go(g.route, g.params) } } label: {
            Box {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(l.head).font(.note).foregroundStyle(Color.ink2)
                        Text(l.title).font(.ming(17, .headline)).lineSpacing(3).lineLimit(2)
                        if !l.line.isEmpty { Text(l.line).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                    if talk.fresh.contains(id) { Stamp(text: l.stamp, size: 15, turn: -5).transition(.opacity) } else { StateTag(mark: l.tag, white: l.tag.k.isEmpty || l.tag.k == "done").transition(.opacity) }
                    Chev()
                }
            }
        }
        .buttonStyle(.card).accessibilityHint(l.go?.label ?? "")
        .modifier(Glint())
    }
}
/// 沒有做的、復原掉的：縮成一列，旁邊可以反悔
private struct OffCard: View {
    let id: String, f: Card.Off
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    var body: some View {
        Box {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 3) { Text(f.why).font(.ming(17, .headline)); Text(f.title).font(.note).strikethrough().foregroundStyle(Color.ink2).lineLimit(1) }
                Spacer(minLength: 4)
                Button(f.label) { if f.keep { Task { await shell.act("chatKeep", ["id": .str(id)]) } } else { shell.toTab("give", ["prefill": .str(f.again)]) } }.buttonStyle(ZoButton(kind: .soft, back: .paper)).fixedSize()
            }
        }
    }
}

// MARK: 記住的做法

/// 一條做法攤開來看：什麼時候、怎麼做、管到誰、會改變什麼
struct FactRows: View {
    let f: Card.Facts
    var body: some View {
        VStack(spacing: 0) {
            SpecRow(k: "什麼時候") { Text(f.when).fontWeight(.semibold) }
            SpecRow(k: "怎麼做") { Text(f.then).fontWeight(.semibold).fixedSize(horizontal: false, vertical: true) }
            SpecRow(k: "管到誰") {
                HStack(spacing: 8) {
                    if !f.faces.isEmpty { HStack(spacing: -7) { ForEach(Array(f.faces.enumerated()), id: \.offset) { _, b in BotFace(b, size: 28) } }.alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 5 } }
                    Text(f.more > 0 ? "\(f.scope)" : f.scope).fontWeight(.semibold).fixedSize(horizontal: false, vertical: true)
                }
            }
            SpecRow(k: "會改變") { VStack(alignment: .leading, spacing: 2) { Text(f.effect).fontWeight(.semibold); Text(f.hint).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }
            Hair()
        }
    }
}
private struct RuleCard: View {
    let id: String, k: Card.Rule
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 14) {
                HStack { StateTag(mark: Mark(k: "done", t: k.word), white: true); Spacer(minLength: 8); Flip(label: "照這條技能做", on: k.on) { v in await shell.act("flipSkill", ["id": .str(k.id), "on": .bool(v)], as: Bool.self) ?? k.on } }
                HStack(alignment: .center, spacing: 12) {
                    Text(k.name).font(.ming(21, .title2)).lineSpacing(4).foregroundStyle(k.on ? Color.ink : .ink2).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 0)
                    if talk.fresh.contains(id) { Stamp(text: "記住了", size: 15, turn: -5).transition(.opacity) }
                }
                FactRows(f: k.facts).foregroundStyle(k.on ? Color.ink : .ink2)
                if !k.freed.isEmpty { Freed(text: k.freed) }
                Spread {
                    Button("編輯") { desk.open(.skill(k.id)) }.buttonStyle(onGrey)
                    if k.can { Button("復原") { Task { await shell.act("chatUndo", ["id": .str(id)]) } }.buttonStyle(onGrey) }
                    Button("全部技能") { shell.go("modules", ["tab": "skills"]) }.buttonStyle(onGrey)
                }
            }
        }
        .modifier(Glint())
    }
}

// MARK: 其他回應

/// 聽得懂字、但聽不出是哪一種事：不硬排，問你要交給誰
private struct WhoCard: View {
    let c: Card, u: Card.Who
    @Environment(Talk.self) private var talk
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 14) {
                FaceNote(face: u.chief, title: u.title, note: u.say)
                VStack(spacing: 8) {
                    Button { desk.open(.pick(c.id)) } label: { HStack { Text("指定 bot"); Spacer(); Image(systemName: "arrow.right").font(.system(size: 13, weight: .bold)) } }.buttonStyle(ZoButton(kind: .ink, wide: true))
                    Button { Task { await talk.go(c, shell, desk) } } label: { HStack { Text("先記下來"); Spacer(); if let f = u.jot { BotFace(f, size: 32).onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { talk.spots.at["\(c.id)/jot"] = $0 } } } }.buttonStyle(onGrey)
                    Button("不用了") { Task { await shell.act("chatDrop", ["id": .str(c.id)]) } }.buttonStyle(.card).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44)
                }
                .disabled(talk.going.contains(c.id))
            }
        }
    }
}
/// 調度員跟你說的一句話：臉在左邊
private struct FaceNote: View {
    var face: Face?
    var icon: String = ""
    let title: String, note: String
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if let face { BotFace(face, size: 44) } else if !icon.isEmpty { Image(systemName: Icon.name(icon)).font(.system(size: 18, weight: .semibold)).frame(width: 44, height: 44).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.paper) } }
            VStack(alignment: .leading, spacing: 4) { Text(title).font(.ming(17.5, .headline)).lineSpacing(4); if !note.isEmpty { Text(note).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(2) } }.fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
}
/// 回答你、沒聽懂、改了哪幾樣、記了什麼、開好的專案
private struct ReplyCard: View {
    let id: String, b: Card.Reply
    let say: (String, String) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 14) {
                if !b.title.isEmpty { FaceNote(face: b.face, icon: b.icon, title: b.title, note: b.note) }
                if !b.gone.isEmpty { Freed(text: b.gone, icon: "arrow.uturn.backward") }
                ForEach(Array(b.rows.enumerated()), id: \.offset) { _, r in row(r) }
                if !b.freed.isEmpty { Freed(text: b.freed) }
                if !b.picks.isEmpty { VStack(spacing: 8) { ForEach(b.picks, id: \.self) { t in Button { say(t, "") } label: { HStack { Text(t); Spacer(minLength: 8); Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .bold)) } }.buttonStyle(onGrey) } } }
                if !b.acts.isEmpty { Spread { ForEach(b.acts, id: \.t) { a in Button(a.t) { run(a) }.buttonStyle(onGrey) } } }
            }
        }
    }
    private func row(_ r: Card.Row) -> some View {
        let off = !b.gone.isEmpty
        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: Icon.name(r.icon)).font(.system(size: 15, weight: .semibold)).frame(width: 36, height: 36).background { Circle().fill(Color.paper) }
            VStack(alignment: .leading, spacing: 3) { Text(r.text).font(.ming(17, .headline)).lineSpacing(4).strikethrough(off); if !off, !r.hint.isEmpty { Text(r.hint).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(2) } }.fixedSize(horizontal: false, vertical: true).foregroundStyle(off ? Color.ink2 : .ink).frame(maxWidth: .infinity, minHeight: 36, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
    private func run(_ a: Card.Act) {
        if let g = a.go { shell.go(g.route, g.params) } else if a.run == "job" { say("", id) } else { Task { await shell.act("chatUndo", ["id": .str(id)]) } }
    }
}
