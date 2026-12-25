import SwiftUI

// bot 區。最上面說現在幾個在做（調度員站在旁邊），下面三種看法：
//   正在做   正在做事的 bot 一格一個；等你同意的一塊淡黃、卡住的一塊淡紅、等著上場的排在最後。
//            最下面是待命的架子：交代一件事之後，被點名的 bot 從架子上跳到自己那一格開始做；做完再跳回來。
//   案子     一件事一塊：派了幾個 bot、各做到哪，哪幾個可以同時做
//   全部 bot 一家 AI 一段，底下的 bot 排成型錄，可以改名、換角色、加新的
// 寫什麼字、誰在哪一區，都是大腦（native/brain/desk/bots.js）說的。

struct BotsPage: Decodable, Equatable {
    struct Maker: Decodable, Equatable, Identifiable { var id: String, ai: AiMark, work: Int, total: Int }
    struct Side: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }
    struct Call: Decodable, Equatable { var kick: String, title: String, text: String, who: [String] }
    struct Out: Decodable, Equatable, Identifiable {
        var id: String, name: String, face: Face, ai: AiMark, task: String, big: String, text: String, title: String, also: String, note: String, more: String, hard: Bool, fix: Bool, go: String
        var pct: Int?                     // 空的＝真的 AI 在做，不知道做到幾成
    }
    struct Zone: Decodable, Equatable, Identifiable { var id: String, label: String, hint: String, lead: Bool, list: [Out] }
    struct Idle: Decodable, Equatable, Identifiable { var id: String, name: String, face: Face }
    struct Case: Decodable, Equatable, Identifiable {
        struct Share: Decodable, Equatable { var ai: AiMark, n: Int }
        var id: String, title: String, meta: String, tag: Mark, team: [TeamStage], n: Int, sum: String, ais: [Share], say: String
    }
    struct Cases: Decodable, Equatable { var say: String, list: [Case]; var empty: Words? }
    struct Group: Decodable, Equatable, Identifiable { var id: String, ai: AiMark, say: String, note: String, seats: [BotSeat] }
    struct Way: Decodable, Equatable { var to: String, icon: String, title: String, text: String }
    struct All: Decodable, Equatable { var usage: Overview.Usage, groups: [Group], ways: [Way] }

    var name: String, named: Bool, chief: Face, n: Int, tail: String, line: String, clock: String, playing: Bool
    var note: Notice?
    var ais: [Maker], segs: [Side], zones: [Zone], rest: Words, idle: [Idle]
    var call: Call?
    var cases: Cases?
    var all: All?

    /// 每個 bot 現在在哪一區（跳來跳去的時候比對用）
    struct At { var id: String, zone: String, face: Face }
    var places: [At] { zones.flatMap { z in z.list.map { At(id: $0.id, zone: z.id, face: $0.face) } } + idle.map { At(id: $0.id, zone: "idle", face: $0.face) } }
}

struct BotsView: View {
    @State private var at = "work"
    @State private var launch = ""              // 剛交代的那件事：它的 bot 排最前面
    @State private var hold = false             // 先讓它們站在架子上，等一下再跳出去
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        Load("bots", ["view": .str(at), "launch": .str(launch), "hold": .bool(hold)]) { (p: BotsPage) in BotsBody(p: p, at: at) { at = $0 } }
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { shell.go("usage") } label: { Image(systemName: "chart.bar.xaxis") }.tint(.ink).accessibilityLabel("每個月用量") } }
            .onChange(of: shell.parcel["bots"], initial: true) { _, p in if let p { shell.parcel["bots"] = nil; take(p) } }
    }
    /// 別的頁帶過來的：看哪一種、打開哪一個 bot、剛交代的那件事
    private func take(_ p: Args) {
        if let v = p["view"]?.string { at = v }
        if let id = p["id"]?.string { desk.open(.bot(id)) }
        guard let id = p["launch"]?.string else { return }
        at = "work"; launch = id; hold = !still
        if hold { Task { try? await Task.sleep(for: .milliseconds(900)); hold = false } }
    }
}

private struct BotsBody: View {
    let p: BotsPage, at: String
    let pick: (String) -> Void
    @State private var calling = false
    @State private var my = Memo()
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    @Environment(\.accessibilityReduceMotion) private var still
    @MainActor private final class Memo { var since = Date.distantFuture }

    var body: some View {
        Framed(title: "bot", page: "cover") { past in hero(past) } bar: {
            Seg(list: p.segs.map { Seg.One(id: $0.id, name: $0.name, n: $0.n) }, at: at, pick: pick)
        } rest: {
            if p.note != nil { SimNote(note: p.note) }
            if let c = p.cases { CasesPart(c: c) } else if let a = p.all { AllPart(a: a) } else { work }
        }
        .dock(float: true) { if at == "work", p.cases == nil, p.all == nil, !p.idle.isEmpty { IdleDock(list: p.idle) { pick("all") }.transition(.move(edge: .bottom).combined(with: .opacity)) } }
        .toolbar {
            if !p.clock.isEmpty {
                if #available(iOS 26, *) { ToolbarItem(placement: .topBarLeading) { ClockButton(clock: p.clock, playing: p.playing) }.sharedBackgroundVisibility(.hidden) } else { ToolbarItem(placement: .topBarLeading) { ClockButton(clock: p.clock, playing: p.playing) } }
            }
        }
        .onChange(of: p) { was, now in hop(was, now) }
        .onAppear { my.since = .now }.onDisappear { my.since = .distantFuture; desk.settle() }
    }

    // MARK: 最上面

    private func hero(_ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { desk.open(.chief) } label: {
                HStack(spacing: 6) {
                    Text(p.name).font(.subheadline.weight(.bold)); Image(systemName: "pencil").font(.system(size: 13, weight: .bold))
                    if !p.named { Text("幫它取名字").font(.subheadline.weight(.medium)).foregroundStyle(Color.ink3).underline() }
                }
                .frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("\(p.n)").font(.fat(62, .largeTitle)).contentTransition(.numericText(value: Double(p.n))).animation(.slap, value: p.n)
                ViewThatFits(in: .horizontal) {          // 差一個字就換行很難看：先縮一點點，真的放不下才兩行
                    Text(p.tail).font(.ming(27, .title)).lineLimit(1)
                    Text(p.tail).font(.ming(24, .title)).lineLimit(1)
                    Text(p.tail).font(.ming(27, .title)).lineLimit(2).minimumScaleFactor(0.7)
                }
                .contentTransition(.opacity)
            }
            .frame(minHeight: 60, alignment: .leading).padding(.trailing, 92).accessibilityElement(children: .combine).headline(past)
            Text(p.line).font(.note).foregroundStyle(Color.ink3).padding(.top, 4).padding(.trailing, 92).contentTransition(.opacity)
            Makers(list: p.ais).padding(.top, 18)
            if let c = p.call { CallBox(c: c).padding(.top, 10).transition(.opacity.combined(with: .offset(y: 14))) }
        }
        .overlay(alignment: .topTrailing) {
            Button { desk.open(.chief) } label: { BotFace(p.chief.with(calling ? "calling" : p.chief.st), size: 92).contentShape(Rectangle()) }
                .buttonStyle(.card).padding(.top, 24).offset(x: 4).accessibilityLabel("幫\(p.name)取名字、換角色")
        }
    }

    // MARK: 正在做

    @ViewBuilder private var work: some View {
        if p.zones.isEmpty {
            Box(pad: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 8) { ForEach(p.idle.prefix(4)) { b in BotFace(b.face, size: 58) } }.padding(.leading, -4).padding(.bottom, 4)
                    Text(p.rest.title).font(.ming(23)); Text(p.rest.text).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    Button("交代一件事") { shell.toTab("give") }.buttonStyle(.ink).padding(.top, 6)
                }
            }
        } else { ForEach(p.zones) { ZonePart(z: $0) } }
    }

    // MARK: 跳來跳去

    /// 誰換了區：從架子上跳到自己那一格、做完跳回架子、輪到它了從等著的那一列跳上去。剛打開這一頁的時候不跳（那是你不在的時候變的）
    private func hop(_ was: BotsPage, _ now: BotsPage) {
        guard !still, was.cases == nil, was.all == nil, now.cases == nil, now.all == nil, Date.now.timeIntervalSince(my.since) > 0.4 else { return }
        let old = Dictionary(was.places.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), gap = now.call == nil ? 150.0 : 190.0
        var list: [Hop] = [], called = false, wait = 0.0
        for x in now.places {
            guard let o = old[x.id], o.zone != x.zone, let from = desk.spots.place("\(o.zone)/\(x.id)"), from.width > 0 else { continue }
            list.append(Hop(face: x.face.with("idle"), from: from, to: .spot("\(x.zone)/\(x.id)"), wait: wait, bot: x.id))
            wait += x.zone == "idle" ? 110 : gap
            if o.zone == "idle" { called = true }
        }
        guard !list.isEmpty else { return }
        desk.leap(list)
        if called { calling = true; Task { try? await Task.sleep(for: .milliseconds(1500)); calling = false } }
    }
}

/// 一個 bot 的位子：它還在空中的時候先空著，落地才出現（表情一換，自己會壓扁一下再彈起來）
struct Chair: View {
    let zone: String, bot: String, face: Face, size: CGFloat
    @Environment(Desk.self) private var desk
    var body: some View {
        let off = desk.air.contains(bot)
        BotFace(off ? face.with("idle") : face, size: size).opacity(off ? 0 : 1)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { desk.spots.at["\(zone)/\(bot)"] = $0 }
    }
}

/// 每家 AI 幾個在做、總共幾個。四家排兩排，其他一排三個
private struct Makers: View {
    let list: [BotsPage.Maker]
    @Environment(Desk.self) private var desk
    var body: some View {
        let per = list.count == 4 ? 2 : Swift.max(1, Swift.min(3, list.count))
        Even(per: per, middle: true) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, m in
                Button { desk.open(.ai(m.id)) } label: {
                    VStack(spacing: 5) {
                        HStack(alignment: .firstTextBaseline, spacing: 2) { Text("\(m.work)").font(.fat(24)).contentTransition(.numericText(value: Double(m.work))).animation(.slap, value: m.work); Text("／\(m.total) 在做").font(.footnote.weight(.medium)) }
                        HStack(spacing: 5) { AiBadge(shape: m.ai.shape, color: m.ai.color, scale: 0.72); Text(m.ai.name).font(.caption.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8) }
                    }
                    .frame(maxWidth: .infinity, minHeight: 66).padding(.horizontal, 4).contentShape(Rectangle())
                    .overlay(alignment: .leading) { if i % per > 0 { Rectangle().fill(Color.ink.opacity(0.1)).frame(width: 1, height: 38) } }
                }
                .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(m.ai.name)，\(m.total) 個 bot，\(m.work) 個正在做").accessibilityAddTraits(.isButton)
            }
        }
        .padding(5).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.55)) }
    }
}
/// 剛交代的那件事：調度員點了誰的名
private struct CallBox: View {
    let c: BotsPage.Call
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(c.kick).font(.note).foregroundStyle(Color.ink3)
            Text(c.title).font(.ming(17.5, .headline)).lineSpacing(3).lineLimit(2)
            Text(c.text).font(.note.weight(.medium)).lineSpacing(3)
        }
        .fixedSize(horizontal: false, vertical: true).padding(.horizontal, 16).padding(.vertical, 14).frame(maxWidth: .infinity, alignment: .leading)
        .background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.white.opacity(0.55)) }.accessibilityElement(children: .combine)
    }
}
/// 待命的架子：貼在分頁列上面的一片玻璃，左右滑。左邊的數字點了看全部
private struct IdleDock: View {
    let list: [BotsPage.Idle]
    let all: () -> Void
    @Environment(Desk.self) private var desk
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        HStack(spacing: 0) {
            Button(action: all) {
                VStack(spacing: 3) { Text("\(list.count)").font(.fat(24)).contentTransition(.numericText(value: Double(list.count))).animation(.slap, value: list.count); Text("待命").font(.caption2.weight(.semibold)) }
                    .frame(width: 60).frame(maxHeight: .infinity).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(list.count) 個 bot 待命，看全部的 bot").accessibilityAddTraits(.isButton)
            Rectangle().fill(Color.hair2).frame(width: 1).padding(.vertical, 15)
            ScrollView(.horizontal) {
                HStack(spacing: 0) {
                    ForEach(list) { b in
                        Button { desk.open(.bot(b.id)) } label: { VStack(spacing: 1) { Chair(zone: "idle", bot: b.id, face: b.face, size: 42); Text(b.name).font(.caption2.weight(.medium)).lineLimit(1).frame(maxWidth: 56) }.frame(width: 60).frame(maxHeight: .infinity).contentShape(Rectangle()) }
                            .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(b.name)，待命中").accessibilityAddTraits(.isButton)
                            .transition(.opacity)
                    }
                }
                .padding(.leading, 4).padding(.trailing, 10)
            }
            .scrollIndicators(.hidden).onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { desk.spots.at["row"] = $0 }
        }
        .frame(height: 74).clipShape(shape).glass(shape).padding(.horizontal, 14).padding(.top, 6).padding(.bottom, 8)
        .accessibilityElement(children: .contain).accessibilityLabel("待命的 bot")
    }
}
