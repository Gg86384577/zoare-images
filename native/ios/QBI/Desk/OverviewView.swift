import SwiftUI

struct Overview: Decodable, Equatable {
    struct Crew: Decodable, Equatable { struct One: Decodable, Equatable { var name: String; var face: Face? }; var title: String, rest: String, more: Int, faces: [One] }
    struct Moving: Decodable, Equatable { var n: Int, rows: [Job], empty: Words }
    struct Next: Decodable, Equatable {
        struct Row: Decodable, Equatable, Identifiable { var id: String, at: String, day: String, title: String, sub: String, task: String; var face: Face? }
        var title: String, empty: Words, rows: [Row]
    }
    struct Digest: Decodable, Equatable { var month: String, name: String, title: String, lines: [String], bar: [Slice] }
    struct Usage: Decodable, Equatable { var sub: String, alert: Bool, text: String, n: String, unit: String, bar: [Slice] }
    struct Skills: Decodable, Equatable { struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, sub: String, on: Bool }; var rows: [Row], empty: Words }
    struct Feed: Decodable, Equatable { struct Row: Decodable, Equatable, Identifiable { var id: String, day: String, at: String, head: String, rest: String, task: String }; var n: Int, rows: [Row], empty: String }
    struct Office: Decodable, Equatable { var head: String, text: String }
    struct Every: Decodable, Equatable { var title: String, text: String, on: Bool, n: Int }

    var greet: String, clock: String, playing: Bool, live: String, n: Int, say: String, chief: Face
    var tiles: [Three], inbox: Int, auto: Bool, needs: [Need]
    var note: Notice?
    var office: Office?
    var bare: Words?
    var crew: Crew, moving: Moving, next: Next, every: Every
    var digest: Digest?
    var usage: Usage, memory: String, folders: [Folder], skills: Skills, feed: Feed, done: Int
}

/// 總覽：一打開就知道哪些事等你、哪些在跑、哪裡卡住
struct OverviewView: View {
    @Environment(Shell.self) private var shell
    @State private var jump: String?
    var body: some View {
        Load("overview") { (o: Overview) in
            Framed(title: "總覽", page: "cover", jump: $jump, jumpAt: .top) { past in hero(o, past) } rest: {
                if o.note != nil { SimNote(note: o.note) }
                if !o.needs.isEmpty { NeedDeck(list: o.needs) }
                if let f = o.office { office(f) }
                if let b = o.bare { EmptyBox(words: b, go: "交代第一件事", big: true) { shell.toTab("give") } } else { more(o) }
            }
            .toolbar {
                if #available(iOS 26, *) { ToolbarItem(placement: .topBarLeading) { Wordmark() }.sharedBackgroundVisibility(.hidden) } else { ToolbarItem(placement: .topBarLeading) { Wordmark() } }
                ToolbarItemGroup(placement: .topBarTrailing) { InboxButton(n: o.inbox); Button { shell.go("cset") } label: { Image(systemName: "slider.horizontal.3") }.tint(.ink).accessibilityLabel("設定") }
            }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }

    /// 最上面：幾件事等你、調度員在忙什麼、三格數字
    private func hero(_ o: Overview, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) { Text(o.greet).font(.subheadline.weight(.medium)); ClockButton(clock: o.clock, playing: o.playing) }.frame(minHeight: 44)
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                if o.n > 0 { Text("\(o.n)").font(.fat(62, .largeTitle)).contentTransition(.numericText(value: Double(o.n))).animation(.slap, value: o.n) }
                Text(o.say).font(.ming(27, .title)).lineLimit(2).minimumScaleFactor(0.7)
            }
            .frame(minHeight: 60, alignment: .leading).padding(.trailing, 92).accessibilityElement(children: .combine).headline(past)
            Text(o.live).font(.note).foregroundStyle(Color.ink3).padding(.top, 4).padding(.trailing, 92).contentTransition(.opacity)
            ThreeBox(list: o.tiles) { id in if id == "running" { jump = "moving" } else { shell.go("inbox", ["only": .str(id == "waiting" ? "approve" : "stuck")]) } }.padding(.top, 18)
        }
        .overlay(alignment: .topTrailing) { BotFace(o.chief, size: 92).padding(.top, 24).offset(x: 4) }
    }
    private func office(_ f: Overview.Office) -> some View {
        TapBox { shell.toTab("office") } content: {
            HStack(spacing: 14) { Image(systemName: "storefront").font(.system(size: 20, weight: .semibold)); VStack(alignment: .leading, spacing: 3) { Text(f.head).font(.ming(17.5, .headline)); Text(f.text).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }; Spacer(minLength: 0); Chev() }
        }
    }

    /// 沒交代的事，今天自己做了幾次
    private func every(_ e: Overview.Every) -> some View {
        Button { shell.toTab("tree", ["face": "schedule", "view": "recur"]) } label: {
            HStack(spacing: 14) {
                Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 19, weight: .semibold)).frame(width: 60, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) { Text(e.title).font(.subheadline.weight(.bold)); Text(e.text).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if e.on { HStack(alignment: .firstTextBaseline, spacing: 2) { Text("\(e.n)").font(.slim(20)).contentTransition(.numericText(value: Double(e.n))); Text("次").font(.caption.weight(.semibold)) }.fixedSize() }
                Chev()
            }
            .padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.card).overlay(alignment: .top) { Hair() }.accessibilityElement(children: .combine)
    }

    @ViewBuilder private func more(_ o: Overview) -> some View {
        CrewBox(c: o.crew)
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: "進行中", n: o.moving.n, more: "看樹狀圖") { shell.toTab("tree") }
            if o.moving.rows.isEmpty { EmptyBox(words: o.moving.empty) { shell.toTab("give") } }
            else { VStack(spacing: 0) { ForEach(o.moving.rows) { j in Button { shell.go("task", ["id": .str(j.id)]) } label: { JobLine(j: j) }.buttonStyle(.card).overlay(alignment: .top) { Hair() } }; Hair() } }
        }
        .id("moving")
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: o.next.title, more: "全部排程") { shell.toTab("tree", ["face": "schedule"]) }
            if o.next.rows.isEmpty, !o.every.on { EmptyBox(words: o.next.empty) { shell.toTab("give") } } else { VStack(spacing: 0) { every(o.every); ForEach(o.next.rows) { r in NextRow(r: r).overlay(alignment: .top) { Hair() } }; Hair() } }
        }
        VStack(alignment: .leading, spacing: 14) {
            Text("AI 用量").font(.ming(23)).accessibilityAddTraits(.isHeader)
            if let d = o.digest { DigestCard(d: d).transition(.opacity.combined(with: .scale(scale: 0.96))) }
            UsageStrip(u: o.usage)
        }
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: "專案與記憶", sub: o.memory, more: "全部") { shell.go("projects") }
            HStack(alignment: .top, spacing: 10) { ForEach(o.folders) { FolderCard(f: $0) } }.fixedSize(horizontal: false, vertical: true)
        }
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: "最近學會的技能", more: "全部技能") { shell.go("modules", ["tab": "skills"]) }
            if o.skills.rows.isEmpty { EmptyBox(words: o.skills.empty, go: "去交代") { shell.toTab("give") } } else { VStack(spacing: 0) { ForEach(o.skills.rows) { k in SkillRow(k: k).overlay(alignment: .top) { Hair() } }; Hair() } }
        }
        FeedPart(f: o.feed, done: o.done)
    }
}

/// 一段的標題：大字＋小小的件數，右邊「看全部」
struct HeadRow: View {
    let title: String
    var n = 0, sub: String?
    var more = ""
    var go: () -> Void = {}
    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(title).font(.ming(23)).accessibilityAddTraits(.isHeader); if n > 0 { Text("\(n)").font(.slim(18)).foregroundStyle(Color.ink2).contentTransition(.numericText(value: Double(n))).animation(.slap, value: n) } }
                if let sub { Text(sub).font(.note).foregroundStyle(Color.ink2) }
            }
            Spacer(minLength: 8)
            if !more.isEmpty { Button(action: go) { HStack(spacing: 3) { Text(more); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.note.weight(.medium)).foregroundStyle(Color.ink2).fixedSize().frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
    }
}

/// 等你處理：左右滑的卡片，下面一排點（點了看下一張）
struct NeedDeck: View {
    let list: [Need]
    @State private var at: String?
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: "等你處理", more: "看全部") { shell.go("inbox") }
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 10) {
                    ForEach(list) { n in
                        NeedCard(n: n).containerRelativeFrame(.horizontal) { w, _ in list.count > 1 ? w - 34 : w }.id(n.key)
                            .transition(.asymmetric(insertion: .opacity.combined(with: .scale(scale: 0.96)), removal: .move(edge: .top).combined(with: .opacity)))
                    }
                }
                .scrollTargetLayout().fixedSize(horizontal: false, vertical: true)
            }
            .scrollTargetBehavior(.viewAligned).scrollIndicators(.hidden).scrollClipDisabled().contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side).scrollPosition(id: $at)
            if list.count > 1 { dots }
        }
    }
    private var here: Int { list.firstIndex { $0.key == at } ?? 0 }
    private var dots: some View {
        Button { withAnimation(.glide) { at = list[(here + 1) % list.count].key } } label: {
            HStack(spacing: 5) { ForEach(0..<list.count, id: \.self) { i in Capsule().fill(i == here ? Color.ink : .hair2).frame(width: i == here ? 20 : 7, height: 7) } }
                .animation(.glide, value: here).frame(minWidth: 96, minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).frame(maxWidth: .infinity).padding(.bottom, -18).accessibilityLabel("第 \(here + 1) 張，共 \(list.count) 張，看下一張")
    }
}

/// 現在誰在做事：一排臉
struct CrewBox: View {
    let c: Overview.Crew
    @Environment(Shell.self) private var shell
    var body: some View {
        TapBox { shell.toTab("bots", ["view": "work"]) } content: {
            VStack(alignment: .leading, spacing: 14) {
                HStack { VStack(alignment: .leading, spacing: 3) { Text(c.title).font(.ming(17.5, .headline)).contentTransition(.numericText()); Text(c.rest).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); Chev() }
                if !c.faces.isEmpty {
                    HStack(spacing: 0) {
                        ForEach(Array(c.faces.enumerated()), id: \.element.name) { _, f in
                            VStack(spacing: 5) { if let b = f.face { BotFace(b, size: 46) }; Text(f.name).font(.caption.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8) }.frame(maxWidth: .infinity)
                                .transition(.asymmetric(insertion: .offset(y: -26).combined(with: .opacity), removal: .opacity))
                        }
                        if c.more > 0 { VStack(spacing: 5) { Text("+\(c.more)").font(.slim(18)).frame(height: 46); Text("還有").font(.caption.weight(.medium)) }.frame(maxWidth: .infinity) }
                    }
                }
            }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(c.title)，\(c.rest)").accessibilityHint("看每個 bot 在做什麼").accessibilityAddTraits(.isButton)
    }
}

/// 接下來的一筆：幾點、做什麼、哪個 bot
struct NextRow: View {
    let r: Overview.Next.Row
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { if r.task.isEmpty { shell.toTab("tree", ["face": "schedule"]) } else { shell.go("task", ["id": .str(r.task)]) } } label: {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 1) { Text(r.at).font(.slim(20)); Text(r.day).font(.caption).foregroundStyle(Color.ink2) }.frame(width: 60, alignment: .leading)
                VStack(alignment: .leading, spacing: 2) { Text(r.title).font(.subheadline.weight(.bold)); Text(r.sub).font(.note).foregroundStyle(Color.ink2) }.lineLimit(1)
                Spacer(minLength: 0)
                if let f = r.face { BotFace(f, size: 38) }
            }
            .padding(.vertical, 12).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine)
    }
}

/// 上個月的月報：看過就收起來
struct DigestCard: View {
    let d: Overview.Digest
    @Environment(Shell.self) private var shell
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 13) {
                HStack { Text(d.name).font(.note).foregroundStyle(Color.ink2); Spacer(minLength: 8); Button { Task { await shell.act("digestSeen", ["month": .str(d.month)]) } } label: { Image(systemName: "xmark").font(.system(size: 13, weight: .bold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).padding(.trailing, -13).accessibilityLabel("看過了，收起來") }.frame(height: 26)
                Text(d.title).font(.ming(17.5, .headline))
                AiBar(bar: d.bar)
                VStack(alignment: .leading, spacing: 8) { ForEach(d.lines, id: \.self) { Text($0).font(.footnote) } }
                Button("看完整月報") { shell.go("usage", ["month": .str(d.month)]) }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)).padding(.top, 2)
            }
        }
    }
}
/// 這個月用了多少
struct UsageStrip: View {
    let u: Overview.Usage
    @Environment(Shell.self) private var shell
    var body: some View {
        TapBox { shell.go("usage") } content: {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 8) { Text(u.sub).font(.note).foregroundStyle(Color.ink2); if u.alert { Text("注意").font(.caption.weight(.bold)).padding(.horizontal, 9).frame(minHeight: 23).background { Capsule().fill(shell.theme["lemon"].soft) } } }
                HStack(alignment: .bottom, spacing: 12) {
                    Text(u.text).font(.ming(17.5, .headline)).lineSpacing(3).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    HStack(alignment: .firstTextBaseline, spacing: 2) { Text(u.n).font(.fat(33)).contentTransition(.numericText()); if !u.unit.isEmpty { Text(u.unit).font(.footnote.weight(.bold)) } }.fixedSize()
                }
                HStack(spacing: 12) { AiBar(bar: u.bar); Chev() }
            }
        }
    }
}

/// 一個專案：長得像資料夾
struct Folder: Decodable, Equatable, Identifiable { var id: String, icon: String, name: String, hold: String, last: String, faces: [Face?] }
struct FolderCard: View {
    let f: Folder
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go("project", ["id": .str(f.id)], zoom: "pj-\(f.id)") } label: {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) { Image(systemName: Icon.name(f.icon)).font(.system(size: 18, weight: .semibold)); Spacer(minLength: 0); ForEach(Array(f.faces.prefix(3).enumerated()), id: \.offset) { _, b in if let b { BotFace(b, size: 28, calm: true) } } }.frame(minHeight: 34).padding(.bottom, 4)
                Text(f.name).font(.ming(20, .title3)).lineLimit(1)
                Text(f.hold).font(.note).foregroundStyle(Color.ink2).lineLimit(1)
                Spacer(minLength: 6)
                Text(f.last).font(.footnote).lineLimit(2)
            }
            .multilineTextAlignment(.leading).padding(EdgeInsets(top: 24, leading: 16, bottom: 15, trailing: 14)).frame(maxWidth: .infinity, minHeight: 170, maxHeight: .infinity, alignment: .topLeading)
            .background { FolderShape().fill(Color.shelf) }.contentShape(FolderShape())
        }
        .buttonStyle(.card).zoomFrom("pj-\(f.id)").accessibilityElement(children: .combine)
    }
}
/// 資料夾的外形：左上角凸出來一塊標籤
struct FolderShape: Shape {
    var ear: CGFloat = 12, wide: CGFloat = 0.47, round: CGFloat = 20
    func path(in r: CGRect) -> Path {
        let x = r.minX + r.width * wide, top = r.minY + ear, small: CGFloat = 12
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.maxY - round))
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + small))
        p.addQuadCurve(to: CGPoint(x: r.minX + small, y: r.minY), control: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: x - small * 1.4, y: r.minY))
        p.addCurve(to: CGPoint(x: x + small * 0.6, y: top), control1: CGPoint(x: x - small * 0.4, y: r.minY), control2: CGPoint(x: x - small * 0.5, y: top))
        p.addLine(to: CGPoint(x: r.maxX - round, y: top))
        p.addQuadCurve(to: CGPoint(x: r.maxX, y: top + round), control: CGPoint(x: r.maxX, y: top))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - round))
        p.addQuadCurve(to: CGPoint(x: r.maxX - round, y: r.maxY), control: CGPoint(x: r.maxX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.minX + round, y: r.maxY))
        p.addQuadCurve(to: CGPoint(x: r.minX, y: r.maxY - round), control: CGPoint(x: r.minX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

/// 一個技能：名字、怎麼用、開關
struct SkillRow: View {
    let k: Overview.Skills.Row
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(spacing: 14) {
            Button { shell.go("modules", ["tab": "skills"]) } label: { VStack(alignment: .leading, spacing: 3) { Text(k.name).font(.subheadline.weight(.bold)); Text(k.sub).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(.card).opacity(k.on ? 1 : 0.55)
            Flip(label: "技能「\(k.name)」", on: k.on) { v in await shell.act("flipSkill", ["id": .str(k.id), "on": .bool(v)], as: Bool.self) ?? !v }
        }
        .padding(.vertical, 12)
    }
}

/// 動態：幾點發生什麼事
struct FeedPart: View {
    let f: Overview.Feed, done: Int
    @State private var all = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: "動態", more: "今天完成 \(done) 件") { desk.open(.done) }
            if f.rows.isEmpty { Text(f.empty).font(.subheadline).foregroundStyle(Color.ink2) }
            else {
                VStack(spacing: 0) { ForEach(f.rows.prefix(all ? 20 : 5)) { r in FeedLine(r: r).overlay(alignment: .top) { Hair() }.transition(.move(edge: .top).combined(with: .opacity)) }; Hair() }
                if f.n > 5 { Button { withAnimation(.glide) { all.toggle() } } label: { HStack(spacing: 6) { Text(all ? "收起來" : "看更多動態"); Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)).rotationEffect(.degrees(all ? 180 : 0)) } }.buttonStyle(.softWide).padding(.top, 6) }
            }
        }
    }
}
/// 動態的一列：幾點、什麼事；那件事還在的話點了去看（設定那一頁也用）
struct FeedLine: View {
    let r: Overview.Feed.Row
    @Environment(Shell.self) private var shell
    var body: some View {
        let inner = HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 0) { if !r.day.isEmpty { Text(r.day) }; Text(r.at).monospacedDigit() }.font(.note).foregroundStyle(Color.ink2).frame(width: 46, alignment: .leading)
            (r.rest.isEmpty ? Text(r.head) : Text(r.head).bold() + Text("，\(r.rest)")).font(.subheadline).lineSpacing(3).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            if !r.task.isEmpty { Chev() }
        }
        .padding(.vertical, 13).contentShape(Rectangle())
        if r.task.isEmpty { inner.accessibilityElement(children: .combine) } else { Button { shell.go("task", ["id": .str(r.task)]) } label: { inner }.buttonStyle(.card) }
    }
}

/// 今天做完的
struct DoneSheet: View {
    private struct Page: Decodable, Equatable { struct Row: Decodable, Equatable, Identifiable { var id: String, title: String, at: String }; var title: String, rows: [Row], empty: Words }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("doneList") { (p: Page) in
            Sheet(title: p.title) {
                if p.rows.isEmpty { EmptyBox(words: p.empty) }
                else {
                    VStack(spacing: 0) {
                        ForEach(p.rows) { r in
                            Button { dismiss(); later { shell.go("task", ["id": .str(r.id)]) } } label: { HStack(spacing: 14) { Text(r.at).font(.slim(18)).frame(width: 56, alignment: .leading); Text(r.title).font(.ming(17, .headline)).lineLimit(2).multilineTextAlignment(.leading); Spacer(minLength: 0); Stamp(text: "完成", size: 14) }.padding(.vertical, 13).contentShape(Rectangle()) }
                                .buttonStyle(.card).overlay(alignment: .top) { Hair() }
                        }
                    }
                }
            }
        }
        .presentationBackground(Color.paper)
    }
}
