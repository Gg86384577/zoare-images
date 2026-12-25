import SwiftUI

// bot 頁的零件：正在做的一格、等著的一列、一件事派了誰、型錄上的一格

// MARK: 正在做、等你同意、卡住了、等著上場

struct ZonePart: View {
    let z: BotsPage.Zone
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HeadRow(title: z.label, n: z.list.count, sub: z.hint.isEmpty ? nil : z.hint)
            if z.id == "work" { Even(per: z.list.count > 1 ? 2 : 1, gap: 12) { ForEach(z.list) { b in WorkTile(b: b).transition(.opacity) } } }
            else if z.id == "next" { VStack(spacing: 0) { ForEach(z.list) { b in WaitRow(b: b, zone: z.id, lead: false).overlay(alignment: .top) { Hair() }.transition(.opacity) }; Hair() } }
            else {
                VStack(spacing: 0) { ForEach(Array(z.list.enumerated()), id: \.element.id) { i, b in WaitRow(b: b, zone: z.id, lead: z.lead && i == 0).overlay(alignment: .top) { if i > 0 { Hair(color: Color.ink.opacity(0.12)) } }.transition(.opacity) } }
                    .padding(.horizontal, 18).padding(.vertical, 4).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(shell.theme.soft(z.id)) }
            }
        }
        .accessibilityElement(children: .contain)
    }
}
/// 正在做的 bot：一格一個，做到幾成跟著時間長；真的 AI 在做的寫做了多久
private struct WorkTile: View {
    let b: BotsPage.Out
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Button { shell.go("task", ["id": .str(b.task)]) } label: {
            VStack(alignment: .leading, spacing: 9) {
                HStack(spacing: 8) { Chair(zone: "work", bot: b.id, face: b.face, size: 58).padding(.leading, -3); Spacer(minLength: 0); Text(b.big).font(.fat(b.pct == nil ? 21 : 26)).contentTransition(.numericText()).lineLimit(1).minimumScaleFactor(0.7) }
                VStack(alignment: .leading, spacing: 2) { Text(b.name).font(.ming(18, .headline)).lineLimit(1); AiTag(ai: b.ai) }
                VStack(alignment: .leading, spacing: 2) {
                    Text(b.text).font(.note.weight(.bold)).lineLimit(b.fix ? 2 : 1)
                    Text(b.title).font(.note).foregroundStyle(Color.ink2).lineLimit(2)
                    if !b.also.isEmpty { Text(b.also).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }
                }
                .frame(maxHeight: .infinity, alignment: .topLeading)
                if let p = b.pct { Bar(pct: p, height: 6, back: .paper) } else { Going(height: 6, back: .paper) }
                VStack(alignment: .leading, spacing: 1) { Text(b.note); if !b.more.isEmpty { Text(b.more) } }.font(.note).foregroundStyle(Color.ink2)
            }
            .multilineTextAlignment(.leading).padding(14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }.opacity(desk.air.contains(b.id) ? 0.35 : 1)
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("看這個案子")
    }
}
/// 等你同意、卡住了、等著上場的一列。lead＝整頁最該按的那一個，只有它是黑的按鈕
private struct WaitRow: View {
    let b: BotsPage.Out, zone: String, lead: Bool
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Button { if zone == "next" { shell.go("task", ["id": .str(b.task)]) } else { shell.go("inbox") } } label: {
            HStack(spacing: 12) {
                Chair(zone: zone, bot: b.id, face: b.face, size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 7) { Text(b.name).font(.ming(18, .headline)).lineLimit(1); if b.hard { Text("不能反悔").font(.caption.weight(.semibold)).padding(.horizontal, 8).frame(minHeight: 22).background { Capsule().fill(Color.paper) } } }
                    Text(b.note).font(.note.weight(.medium)).lineLimit(2)
                    Text(b.title).font(.note).foregroundStyle(zone == "next" ? Color.ink2 : .ink3).lineLimit(1)
                }
                .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                if b.go.isEmpty { Chev() } else {
                    Text(b.go).font(.subheadline.weight(.bold)).fixedSize().foregroundStyle(lead ? Color.paper : .ink).padding(.horizontal, 14).frame(minHeight: 44)
                        .background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(lead ? Color.ink : .white.opacity(0.6)) }
                }
            }
            .padding(.vertical, 13).frame(minHeight: 84).contentShape(Rectangle()).opacity(desk.air.contains(b.id) ? 0.35 : 1)
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
}

// MARK: 案子

struct CasesPart: View {
    let c: BotsPage.Cases
    @Environment(Shell.self) private var shell
    var body: some View {
        if let e = c.empty { EmptyBox(words: e, big: true) { shell.toTab("give") } }
        else {
            VStack(alignment: .leading, spacing: 12) {
                Text(c.say).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.bottom, 4)
                ForEach(c.list) { x in CaseBox(c: x).transition(.opacity.combined(with: .scale(scale: 0.97))) }
                Button("看樹狀圖") { shell.toTab("tree") }.buttonStyle(.soft).frame(maxWidth: .infinity).padding(.top, 8)
            }
        }
    }
}
private struct CaseBox: View {
    let c: BotsPage.Case
    @Environment(Shell.self) private var shell
    var body: some View {
        TapBox { shell.go("task", ["id": .str(c.id)]) } content: {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 8) { Text(c.meta).font(.note).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.85); Spacer(minLength: 2); StateTag(mark: c.tag, white: c.tag.k == "wait" || c.tag.k.isEmpty) }
                    Text(c.title).font(.ming(17.5, .headline)).lineSpacing(3).lineLimit(2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                TeamRow(team: c.team, back: .paper)
                Hair()
                VStack(alignment: .leading, spacing: 7) {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        HStack(alignment: .firstTextBaseline, spacing: 4) { Text("\(c.n)").font(.fat(26)); Text("個 bot").font(.note.weight(.medium)) }.fixedSize()
                        Text(c.sum).font(.note).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    }
                    Flow(gap: 14, line: 4) { ForEach(Array(c.ais.enumerated()), id: \.offset) { _, x in HStack(spacing: 5) { AiBadge(shape: x.ai.shape, color: x.ai.color, scale: 0.8); Text(x.n > 0 ? "\(x.ai.name) \(x.n) 個" : x.ai.name).font(.note).foregroundStyle(Color.ink2) } } }
                }
            }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(c.say).accessibilityAddTraits(.isButton)
    }
}

/// 一件事的隊伍：每一站是哪個 bot。放在同一塊底上的可以同時做；中間的線做完了變黑，正要接手的在流動
struct TeamStage: Decodable, Equatable {
    struct One: Decodable, Equatable, Identifiable { var id: String, name: String, fn: String, st: String; var face: Face?; var mate: Face? }          // mate＝卡住的時候來幫忙的那一個
    var done: Bool, list: [One]
}
struct TeamRow: View {
    let team: [TeamStage]
    var size: CGFloat = 40, back = Color.shelf2
    var body: some View {
        Flow(gap: 0, line: 12) {
            ForEach(Array(team.enumerated()), id: \.offset) { i, st in
                HStack(alignment: .top, spacing: 0) {
                    if i > 0 { link(team[i - 1].done, st.list.contains { $0.st == "work" }).frame(width: 18, height: 2).padding(.top, size / 2 - 1) }
                    HStack(alignment: .top, spacing: 2) { ForEach(st.list) { one($0) } }
                        .padding(.horizontal, st.list.count > 1 ? 3 : 0).padding(.vertical, 4).background { if st.list.count > 1 { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(back) } }.padding(.vertical, -4)
                }
            }
        }
    }
    @ViewBuilder private func link(_ done: Bool, _ now: Bool) -> some View {
        if done && now { GeometryReader { g in Flowing(live: true) { p in p.move(to: CGPoint(x: 1, y: 1)); p.addLine(to: CGPoint(x: g.size.width - 1, y: 1)) } } } else { Capsule().fill(done ? Color.ink : .hair2) }
    }
    private func one(_ m: TeamStage.One) -> some View {
        let next = m.st == "next"
        return VStack(spacing: 3) {
            ZStack { if let f = m.face { BotFace(f, size: size).opacity(next ? 0.5 : 1) } }.frame(width: size, height: size)
                .overlay(alignment: .bottomLeading) { if let f = m.mate { BotFace(f, size: 24).offset(x: -8, y: 4) } }.overlay(alignment: .bottomTrailing) { TeamBadge(st: m.st).offset(x: 4, y: 2) }
            Text(m.name).font(.caption2.weight(next ? .medium : .bold)).lineLimit(1)
            if !m.fn.isEmpty { Text(m.fn).font(.caption2).foregroundStyle(Color.ink2).lineLimit(1) }
        }
        .frame(width: size + 16)
    }
}
/// 臉旁邊的小牌子：做完打勾、等你、卡住
struct TeamBadge: View {
    let st: String
    @Environment(Shell.self) private var shell
    var body: some View {
        if st == "done" || st == "wait" || st == "stuck" {
            ZStack {
                Circle().fill(st == "wait" ? shell.theme["lemon"].vivid : st == "stuck" ? .stamp : .ink)
                if st == "done" { Image(systemName: "checkmark").font(.system(size: 8, weight: .heavy)) } else { Text(st == "wait" ? "你" : "!").font(.system(size: 10.5, weight: .bold)) }
            }
            .foregroundStyle(st == "wait" ? Color.ink : .paper).frame(width: 17, height: 17)
        }
    }
}

// MARK: 全部 bot

struct AllPart: View {
    let a: BotsPage.All
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        UsageStrip(u: a.usage)
        ForEach(a.groups) { g in
            VStack(alignment: .leading, spacing: 14) {
                Button { desk.open(.ai(g.id)) } label: {
                    HStack(spacing: 9) { AiBadge(shape: g.ai.shape, color: g.ai.color); Text(g.ai.name).font(.ming(23)).lineLimit(1).accessibilityAddTraits(.isHeader); Spacer(minLength: 8); HStack(spacing: 3) { Text(g.say); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.note.weight(.medium)).foregroundStyle(Color.ink2).fixedSize() }
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.card)
                if !g.note.isEmpty { Text(g.note).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true).padding(.top, -10) }
                SeatGrid(list: g.seats, pick: { desk.open(.bot($0)) }, add: { desk.open(.botEdit("", g.id)) })
            }
        }
        VStack(spacing: 0) {
            ForEach(a.ways, id: \.title) { w in IconRow(icon: Icon.name(w.icon), title: w.title, text: w.text) { if w.to.isEmpty { desk.open(.aiEdit("")) } else { shell.go(w.to) } } }
            Hair()
        }
    }
}
/// 型錄上的一格：臉、名字、會做什麼；出動中的寫現在在幹嘛
struct BotSeat: Decodable, Equatable, Identifiable { var id: String, name: String, face: Face, does: String, say: String; var tag: Mark? }
struct SeatGrid: View {
    let list: [BotSeat]
    let pick: (String) -> Void, add: () -> Void
    var body: some View {
        Even(per: 3, gap: 10, line: 18) {
            ForEach(list) { b in
                Button { pick(b.id) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        VStack(spacing: 5) { BotFace(b.face, size: 62); if let t = b.tag { StateTag(mark: t, white: t.k.isEmpty || t.k == "wait") } }.modifier(SeatBack())
                        Text(b.name).font(.subheadline.weight(.bold)).lineLimit(2); Text(b.does).font(.caption).foregroundStyle(Color.ink2).lineLimit(2)
                    }
                    .multilineTextAlignment(.leading).frame(maxHeight: .infinity, alignment: .top)
                }
                .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel(b.say).accessibilityAddTraits(.isButton)
            }
            Button(action: add) {
                VStack(alignment: .leading, spacing: 2) { Image(systemName: "plus").font(.system(size: 24, weight: .medium)).foregroundStyle(Color.ink2).modifier(SeatBack()); Text("加一個 bot").font(.subheadline.weight(.bold)) }.frame(maxHeight: .infinity, alignment: .top)
            }
            .buttonStyle(.card)
        }
    }
}
private struct SeatBack: ViewModifier { func body(content: Content) -> some View { content.frame(maxWidth: .infinity).frame(height: 108).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }.padding(.bottom, 6) } }
