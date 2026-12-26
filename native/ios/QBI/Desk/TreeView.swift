import SwiftUI

struct TreePage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int, dots: [String], more: Int, say: String }
    struct Kind: Decodable, Equatable, Identifiable { var id: String, name: String, n: Int }
    struct Item: Decodable, Equatable, Identifiable {
        var id: String, lead: String, eta: String, title: String, sub: String, segs: [String], st: String, kind: String, raw: String, by: String, ask: Bool, go: String
        var tag: Mark?
        var face: Face?
        var tree: Branch?
        var job: Job { Job(id: id, lead: lead, eta: eta, title: title, sub: sub, segs: segs, st: st, tag: tag, face: face) }
    }
    struct Side: Decodable, Equatable, Identifiable { var id: String, label: String, hint: String, tasks: [Item] }
    var name: String, chief: Face, run: Bool, say: String, busy: String, clock: String, playing: Bool, inbox: Int
    var note: Notice?
    var map: [Row], filters: [Kind], first: String, branches: [Side]
}

/// 進度：樹狀圖｜排程，兩面
struct TreeView: View {
    @State private var face = "tree"
    @State private var view = "matrix"                 // 排程看哪一種：輕重緩急｜時間軸｜固定排程
    @Environment(Shell.self) private var shell
    var body: some View {
        Group { if face == "tree" { TreeFace() } else { ScheduleFace(view: $view) } }
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Picker("看哪一面", selection: $face.animation(.glide)) { Text("樹狀圖").tag("tree"); Text("排程").tag("schedule") }.pickerStyle(.segmented).frame(width: 168)
                }
            }
            .onChange(of: shell.parcel["tree"], initial: true) { _, p in if let p { face = p["face"]?.string ?? "tree"; view = p["view"]?.string ?? view; shell.parcel["tree"] = nil } }
    }
}

/// 你 → 調度員 → 交代的事／排程的事 → 每件事走到哪一站
struct TreeFace: View {
    @State private var open: Set<String> = []
    @State private var touched = false                  // 還沒點過：大腦自己攤開最需要看的那一件
    @State private var closed: Set<String> = []
    @State private var kind = "all"
    @State private var jump: String?
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("tree", ["open": .list(touched ? (open.isEmpty ? ["-"] : open.sorted().map { .str($0) }) : [])]) { (p: TreePage) in
            Framed(title: "", page: "cover", jump: $jump, jumpAt: .top) { past in
                HStack { Text("樹狀圖").font(.ming(35, .largeTitle)).headline(past); Spacer(minLength: 8); ClockButton(clock: p.clock, playing: p.playing) }
                TreeMap(p: p) { id in kind = "all"; withAnimation(.glide) { _ = closed.remove(id) }; jump = "side-\(id)" }.padding(.top, 12)
                SimNote(note: p.note).padding(.top, 12)
            } bar: {
                ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(p.filters) { f in Chip(text: "\(f.name) \(f.n)", on: kind == f.id) { withAnimation(.glide) { kind = f.id } } } } }
                    .scrollIndicators(.hidden).scrollClipDisabled().contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
            } rest: {
                ForEach(p.branches) { b in side(b, p).id("side-\(b.id)") }
            }
            .toolbar { ToolbarItem(placement: .topBarTrailing) { InboxButton(n: p.inbox) } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func side(_ b: TreePage.Side, _ p: TreePage) -> some View {
        let list = b.tasks.filter { kind == "all" || $0.kind == kind }, shut = closed.contains(b.id)
        return VStack(alignment: .leading, spacing: 6) {
            Button { withAnimation(.glide) { if shut { closed.remove(b.id) } else { closed.insert(b.id) } } } label: {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(b.label).font(.ming(23)); Text("\(list.count)").font(.slim(18)).foregroundStyle(Color.ink2); Spacer(minLength: 8); Text(b.hint).font(.note).foregroundStyle(Color.ink2); Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2).rotationEffect(.degrees(shut ? -90 : 0)) }.frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityAddTraits(.isHeader).accessibilityValue(shut ? "收起來了" : "打開的")
            if !shut {
                if list.isEmpty { Text(b.tasks.isEmpty ? "現在沒有" : "這一種現在沒有").font(.subheadline).foregroundStyle(Color.ink2).padding(.vertical, 8) }
                else { VStack(spacing: 0) { ForEach(list) { t in item(t, p) }; Hair() } }
            }
        }
        .clipped()
    }
    private func item(_ t: TreePage.Item, _ p: TreePage) -> some View {
        VStack(spacing: 0) {
            Button { flip(t.id, p) } label: { JobLine(j: t.job, open: t.tree != nil) }.buttonStyle(.card).accessibilityValue(t.tree == nil ? "收起來了" : "打開的")
            if let b = t.tree { TreePaper(t: t, b: b, first: p.first == t.id).padding(.bottom, 18).transition(.asymmetric(insertion: .opacity.combined(with: .scale(scale: 0.96, anchor: .top)), removal: .opacity)) }
        }
        .overlay(alignment: .top) { Hair() }
    }
    private func flip(_ id: String, _ p: TreePage) {
        if !touched { touched = true; open = Set(p.branches.flatMap(\.tasks).filter { $0.tree != nil }.map(\.id)) }
        if open.contains(id) { open.remove(id) } else { open.insert(id) }
    }
}
/// 攤開的那一塊：你說的那句話、整棵樹、下面兩顆按鈕
struct TreePaper: View {
    let t: TreePage.Item, b: Branch, first: Bool
    @State private var busy = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 16) {
                SaidBox(by: t.by, raw: t.raw)
                StepTree(b: b, tap: { desk.open(.step(t.id, $0)) })
                HStack(spacing: 8) {
                    if t.ask { Button("以後都同意") { busy = true; Task { await shell.act("always", ["task": .str(t.id)]); busy = false } }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)).disabled(busy) }
                    Button(t.go) { shell.go("task", ["id": .str(t.id)]) }.buttonStyle(ZoButton(kind: t.ask && first ? .ink : .soft, wide: true, back: .paper))
                }
            }
        }
    }
}

/// 地圖：你 → 調度員 → 兩枝，一件事一個圓點
struct TreeMap: View {
    let p: TreePage
    let jump: (String) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Text("你").font(.ming(18, .headline)).foregroundStyle(Color.paper).frame(width: 40, height: 40).background { Circle().fill(Color.ink) }.accessibilityHidden(true)
                Flowing(live: p.run) { $0.move(to: CGPoint(x: 0, y: 1)); $0.addLine(to: CGPoint(x: 14, y: 1)) }.frame(width: 14, height: 2)
                VStack(spacing: 3) { BotFace(p.chief, size: 56); Text(p.name).font(.caption.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7) }.frame(width: 66).padding(.top, 16).accessibilityElement(children: .ignore).accessibilityLabel(p.name)
                Flowing(live: p.run) { d in for y in [22.0, 66.0] { d.move(to: CGPoint(x: 1, y: 44)); d.addCurve(to: CGPoint(x: 26, y: y), control1: CGPoint(x: 16, y: 44), control2: CGPoint(x: 8, y: y)) } }
                .frame(width: 26, height: 88)
                VStack(spacing: 0) {
                    ForEach(p.map) { r in
                        Button { jump(r.id) } label: {
                            HStack(spacing: 9) {
                                HStack(alignment: .firstTextBaseline, spacing: 4) { Text(r.name).font(.subheadline.weight(.bold)); Text("\(r.n)").font(.slim(15)) }.fixedSize()
                                HStack(spacing: 4) { ForEach(Array(r.dots.enumerated()), id: \.offset) { _, k in Dot(k: k) }; if r.more > 0 { Text("+\(r.more)").font(.slim(12)) } }
                                Spacer(minLength: 0)
                            }
                            .padding(.leading, 9).frame(height: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(r.name) \(r.n) \(r.say)").accessibilityAddTraits(.isButton)
                    }
                }
            }
            .padding(EdgeInsets(top: 14, leading: 16, bottom: 6, trailing: 10))
            Button { shell.toTab("bots", ["view": "work"]) } label: { HStack(spacing: 8) { Text(p.say).foregroundStyle(Color.ink3).lineLimit(1); Spacer(minLength: 6); Text(p.busy).fontWeight(.bold).fixedSize(); Chev() }.font(.footnote).frame(minHeight: 46).contentShape(Rectangle()) }
                .buttonStyle(.card).overlay(alignment: .top) { Hair(color: .ink.opacity(0.1)) }.padding(.horizontal, 16)
        }
        .background { RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Color.white.opacity(0.55)) }
    }
    private struct Dot: View {
        let k: String
        @Environment(Shell.self) private var shell
        var body: some View {
            Group { if k == "run" { Blink(size: 11, color: shell.theme.dot(k), low: 0.4, every: 0.9) } else { Circle().fill(k.isEmpty || k == "wait" ? Color.paper : shell.theme.dot(k)).frame(width: 11, height: 11) } }
                .overlay { if k.isEmpty || k == "wait" { Circle().strokeBorder(Color.ink3, lineWidth: 1.5) } else if k == "need" { Circle().strokeBorder(Color.ink.opacity(0.28), lineWidth: 1) } }
                .transition(.scale)
        }
    }
}
