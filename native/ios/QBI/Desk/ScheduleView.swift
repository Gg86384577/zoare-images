import SwiftUI

// 排程（「進度」的另一面）：同一批事情的三種看法。輕重緩急四格｜時間軸｜固定排程。
// 最上面一塊淡色寫現在最要緊的數字，下面全白；狀態的顏色只在小標上，「卡住、來不及」才用淡紅的一塊。

struct SchedulePage: Decodable, Equatable {
    struct Big: Decodable, Equatable { var n: Int, word: String, text: String }
    // 輕重緩急
    struct Chit: Decodable, Equatable, Identifiable { var id: String, title: String; var tag: Mark? }
    struct Quad: Decodable, Equatable, Identifiable { var id: String, hint: String, name: String, none: String, n: Int, more: Int, list: [Chit] }
    struct Matrix: Decodable, Equatable { var jump: String, foot: String, quads: [Quad]; var empty: Words? }
    // 時間軸
    struct Warn: Decodable, Equatable, Identifiable { var id: String, task: String, kind: String, tag: String, title: String, why: String, fix: String, go: Bool; var face: Face? }
    struct Span: Decodable, Equatable { var l: Double, w: Double, k: String }
    struct Key: Decodable, Equatable { var k: String, t: String }
    struct Day: Decodable, Equatable { var title: String, sub: String, say: String, now: Double, quiet: [Span], parts: [Span], keys: [Key] }
    struct Row: Decodable, Equatable, Identifiable {
        var id: String, kind: String, big: String, small: String, text: String, sub: String, why: String, rest: String, left: String, pct: Int, task: String
        var tag: Mark?
        var face: Face?
    }
    struct Line: Decodable, Equatable { var warns: [Warn], ok: String, day: Day, title: String, redo: String, rows: [Row] }
    // 固定排程
    struct Every: Decodable, Equatable {
        struct Why: Decodable, Equatable { var ai: AiMark, text: String }
        struct Row: Decodable, Equatable, Identifiable { var id: String, title: String, face: Face, gap: String, line: String, why: String, on: Bool }
        var title: String, sub: String, label: String, off: String, on: Bool, pace: String, names: [Named], at: String, text: String, why: [Why], need: String, fill: String, rows: [Row]
    }
    struct Next: Decodable, Equatable { var kick: String, day: String, at: String, left: String, title: String, who: String, faces: [Face], more: Int }
    struct Turn: Decodable, Equatable, Identifiable {
        struct Day: Decodable, Equatable { var d: String, on: Bool }
        var id: String, at: String, title: String, next: String, say: String, on: Bool, wide: String, days: [Day], faces: [Face], more: Int
    }
    struct Recur: Decodable, Equatable { var every: Every, none: String, title: String, sub: String, rows: [Turn], more: String, moreSub: String, says: [String], go: String; var next: Next?; var empty: Words? }

    var at: String, segs: [Named], clock: String, playing: Bool, inbox: Int, fact: Big, go: String
    var note: Notice?
    var matrix: Matrix?
    var line: Line?
    var recur: Recur?
}

struct ScheduleFace: View {
    @Binding var view: String                    // matrix｜timeline｜recur
    @State private var older = false             // 時間軸：更早做完的有沒有展開
    @State private var jump: String?
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("schedule", ["view": .str(view), "older": .bool(older)]) { (p: SchedulePage) in
            Framed(title: "", page: "cover", jump: $jump, jumpAt: .top) { past in head(p, past) } bar: {
                Seg(list: p.segs.map { Seg.One(id: $0.id, name: $0.name) }, at: view) { id in view = id }
            } rest: {
                if let m = p.matrix { MatrixPart(m: m, go: p.go) { view = "timeline" }.transition(.opacity) }
                if let l = p.line { LinePart(l: l, go: p.go, older: $older).transition(.opacity) }
                if let r = p.recur { RecurPart(r: r).transition(.opacity) }
            }
            .toolbar { ToolbarItem(placement: .topBarTrailing) { InboxButton(n: p.inbox) } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    @ViewBuilder private func head(_ p: SchedulePage, _ past: Binding<Bool>) -> some View {
        HStack { Text("排程").font(.ming(35, .largeTitle)).headline(past); Spacer(minLength: 8); ClockButton(clock: p.clock, playing: p.playing) }
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text("\(p.fact.n)").font(.fat(44, .largeTitle)).contentTransition(.numericText(value: Double(p.fact.n))).animation(.slap, value: p.fact.n)
            Text(p.fact.word).font(.ming(22, .title2)).contentTransition(.opacity)
        }
        .padding(.top, 6).accessibilityElement(children: .combine)
        Text(p.fact.text).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity).padding(.top, 2)
        if p.note != nil { SimNote(note: p.note).padding(.top, 14) }
    }
}

// MARK: 輕重緩急：四格，右邊比較急、上面比較重要

private struct MatrixPart: View {
    let m: SchedulePage.Matrix, go: String
    let jump: () -> Void
    @Namespace private var space
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if !m.jump.isEmpty {
                Button(action: jump) {
                    HStack(spacing: 12) { Text(m.jump).font(.ming(17.5, .headline)).multilineTextAlignment(.leading); Spacer(minLength: 4); GoText("看怎麼處理").fixedSize() }
                        .padding(.horizontal, 18).padding(.vertical, 10).frame(minHeight: 56).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme.soft("stuck")) }
                }
                .buttonStyle(.card)
            }
            if let e = m.empty { EmptyBox(words: e, go: go, big: true) { shell.toTab("give") } }
            else {
                Even(per: 2, gap: 8) { ForEach(["P2", "P1", "P4", "P3"], id: \.self) { lv in if let q = m.quads.first(where: { $0.id == lv }) { QuadBox(q: q, space: space) } } }.padding(.horizontal, -6)
                Text(m.foot).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
/// 一格：最多先放三件。可以點一件看細節，也可以按住拖到另一格
private struct QuadBox: View {
    let q: SchedulePage.Quad, space: Namespace.ID
    @State private var over = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 4) {
                VStack(alignment: .leading, spacing: 3) { Text(q.hint).font(.ming(18, .headline)); Text(q.name).font(.caption).foregroundStyle(q.id == "P1" ? Color.ink3 : .ink2) }.lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 2)
                Text("\(q.n)").font(.fat(26)).contentTransition(.numericText(value: Double(q.n))).animation(.slap, value: q.n)
            }
            .padding(.horizontal, 4).accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            if q.list.isEmpty { Text(q.none).font(.caption).foregroundStyle(q.id == "P1" ? Color.ink3 : .ink2).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).padding(.horizontal, 4).padding(.bottom, 10) }
            else {
                VStack(spacing: 6) { ForEach(q.list) { chit($0) } }
                if q.more > 0 {
                    Spacer(minLength: 0)
                    Button { desk.open(.quad(q.id)) } label: { Text("+\(q.more) 件").font(.footnote.weight(.semibold)).foregroundStyle(Color.ink3).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).padding(.vertical, -6).accessibilityLabel("「\(q.hint)」還有 \(q.more) 件，看全部")
                }
            }
        }
        .padding(EdgeInsets(top: 14, leading: 10, bottom: 10, trailing: 10)).frame(maxWidth: .infinity, minHeight: 176, maxHeight: .infinity, alignment: .topLeading)
        .background { shape.fill(q.id == "P1" ? shell.theme.cover.soft : .shelf) }.overlay { shape.strokeBorder(Color.ink, lineWidth: over ? 2 : 0) }
        .animation(.slap, value: over)
        .dropDestination(for: String.self) { ids, _ in
            guard let id = ids.first, !q.list.contains(where: { $0.id == id }) else { return false }
            Task { await shell.act("place", ["id": .str(id), "level": .str(q.id)]) }
            return true
        } isTargeted: { over = $0 }
    }
    private func chit(_ t: SchedulePage.Chit) -> some View {
        Button { desk.open(.job(t.id)) } label: {
            VStack(alignment: .leading, spacing: 6) {
                if let k = t.tag { StateTag(mark: k) }
                Text(t.title).font(.footnote.weight(.semibold)).lineSpacing(2).lineLimit(2).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(10).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.paper) }
        }
        .buttonStyle(.card).contentShape(.dragPreview, RoundedRectangle(cornerRadius: 14, style: .continuous)).draggable(t.id)
        .matchedGeometryEffect(id: t.id, in: space).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}

// MARK: 時間軸

private struct LinePart: View {
    let l: SchedulePage.Line, go: String
    @Binding var older: Bool
    @State private var busy = false              // 正在重算：先一列一列收起來，算好再一列一列排回來
    @State private var turns = 0.0
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if l.warns.isEmpty { Box { Label(l.ok, systemImage: "checkmark").font(.subheadline.weight(.semibold)) } }
            ForEach(Array(l.warns.enumerated()), id: \.element.id) { i, w in WarnCard(w: w, first: i == 0).transition(.asymmetric(insertion: .opacity, removal: .scale(scale: 0.94).combined(with: .opacity))) }
        }
        DayBox(d: l.day)
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 10) {
                Text(l.title).font(.ming(23)).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 8)
                Button(action: again) { HStack(spacing: 6) { Image(systemName: "arrow.clockwise").rotationEffect(.degrees(turns)); Text(l.redo) } }.buttonStyle(.soft).fixedSize().disabled(busy)
            }
            VStack(alignment: .leading, spacing: 0) {
                Hair()
                ForEach(Array(l.rows.enumerated()), id: \.element.id) { i, r in
                    VStack(alignment: .leading, spacing: 0) { LineRow(r: r, go: go, older: $older); if r.kind != "none" { Hair() } }
                        .opacity(busy ? 0 : 1).offset(y: busy ? 14 : 0).animation(.glide.delay(Double(min(i, 9)) * 0.035), value: busy)
                        .transition(.asymmetric(insertion: .opacity.combined(with: .offset(y: 10)), removal: .opacity))
                }
            }
        }
    }
    private func again() {
        busy = true
        withAnimation(.easeInOut(duration: 0.8)) { turns += 360 }
        Task { try? await Task.sleep(for: .milliseconds(700)); await shell.act("resched"); busy = false }
    }
}
/// 會來不及、卡住的：一件一塊淡紅，旁邊就放解法
private struct WarnCard: View {
    let w: SchedulePage.Warn, first: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        Box(fill: shell.theme.soft("stuck"), pad: 18) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top, spacing: 14) {
                    if let f = w.face { BotFace(f, size: 48) }
                    VStack(alignment: .leading, spacing: 5) {
                        StateTag(mark: Mark(k: "stuck", t: w.tag), white: true)
                        Text(w.title).font(.ming(17.5, .headline)).lineSpacing(3)
                        Text(w.why).font(.subheadline).lineSpacing(2)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .accessibilityElement(children: .combine)
                Spread {
                    if !w.fix.isEmpty { Button(w.fix) { if w.go { look() } else { Task { await shell.act("fixWarn", ["task": .str(w.task), "kind": .str(w.kind)]) } } }.buttonStyle(Pale(kind: first ? .ink : .white)) }
                    Button("看細節") { look() }.buttonStyle(Pale(kind: .white))
                }
            }
        }
    }
    private func look() { shell.go("task", ["id": .str(w.task)]) }
}
/// 今天的時間條：黑的做完了、藍的正在做、白的排好了、深一點的灰不對外發送
private struct DayBox: View {
    let d: SchedulePage.Day
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HeadRow(title: d.title, sub: d.sub)
            GeometryReader { g in bar(g.size.width) }.frame(height: 62).padding(.top, 24)
                .accessibilityElement(children: .ignore).accessibilityLabel(d.say)
            Flow(gap: 14, line: 4) { ForEach(d.keys, id: \.k) { x in HStack(spacing: 6) { piece(x.k).frame(width: 14, height: 10); Text(x.t).font(.caption).foregroundStyle(Color.ink2) } } }.accessibilityHidden(true)
        }
    }
    private func bar(_ w: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            ZStack(alignment: .topLeading) {
                Color.shelf
                ForEach(Array(d.quiet.enumerated()), id: \.offset) { _, x in Color.hair2.frame(width: w * x.w / 100).offset(x: w * x.l / 100) }
            }
            .frame(height: 40).clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            ForEach(Array(d.parts.enumerated()), id: \.offset) { _, x in piece(x.k).frame(width: w * x.w / 100, height: 18).offset(x: w * x.l / 100, y: 11) }
            let x = w * d.now / 100
            RoundedRectangle(cornerRadius: 1).fill(Color.ink).frame(width: 2, height: 48).background { Color.paper.padding(.horizontal, -1.5) }.offset(x: x - 1, y: -4)
            Text("現在").font(.caption2.weight(.semibold)).foregroundStyle(Color.paper).fixedSize().padding(.horizontal, 8).frame(height: 19).background { Capsule().fill(Color.ink) }.position(x: Swift.min(Swift.max(21, x), w - 21), y: -14)
            ForEach([0, 6, 12, 18, 24], id: \.self) { h in
                Text("\(h)").font(.caption2.weight(.medium)).foregroundStyle(Color.ink2).fixedSize().frame(width: 30, alignment: h == 0 ? .leading : h == 24 ? .trailing : .center).offset(x: w * CGFloat(h) / 24 - (h == 0 ? 0 : h == 24 ? 30 : 15), y: 47)
            }
        }
        .frame(width: w, alignment: .topLeading).animation(.smooth, value: d)
    }
    @ViewBuilder private func piece(_ k: String) -> some View {
        let shape = RoundedRectangle(cornerRadius: 3.5, style: .continuous)
        if k == "done" { shape.fill(Color.ink) } else if k == "quiet" { shape.fill(Color.hair2) } else { shape.fill(k == "run" ? shell.theme.dot("run") : .paper).overlay { shape.strokeBorder(Color.ink3, lineWidth: 1) } }
    }
}
/// 時間軸的一列：左邊幾點、中間誰、右邊做什麼＋是哪一件事
private struct LineRow: View {
    let r: SchedulePage.Row, go: String
    @Binding var older: Bool
    @ScaledMetric(relativeTo: .headline) private var wide = 56.0
    @Environment(Shell.self) private var shell
    var body: some View {
        switch r.kind {
        case "older":
            Button { withAnimation(.glide) { older.toggle() } } label: { HStack(spacing: 6) { Text(r.text); Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)).rotationEffect(.degrees(older ? 180 : 0)) }.font(.subheadline.weight(.bold)).frame(maxWidth: .infinity, minHeight: 50, alignment: .leading).contentShape(Rectangle()) }
                .buttonStyle(.card).accessibilityValue(older ? "打開的" : "收起來了")
        case "now":
            HStack(spacing: 10) { Text(r.text).font(.ming(18, .headline)).fixedSize(); NowClock(at: r.big); Capsule().fill(Color.ink).frame(height: 2) }.padding(.vertical, 14).accessibilityElement(children: .ignore).accessibilityLabel("\(r.text) \(r.big)")
        case "mark": Text(r.text).font(.ming(18, .headline)).padding(.top, 22).padding(.bottom, 10).accessibilityAddTraits(.isHeader)
        case "none": EmptyBox(words: Words(title: r.text, text: r.sub), go: go) { shell.toTab("give") }.padding(.top, 14)
        case "quiet":
            HStack(alignment: .top, spacing: 12) { time; VStack(alignment: .leading, spacing: 4) { Text(r.text).font(.subheadline.weight(.bold)); Text(r.sub).font(.note).foregroundStyle(Color.ink2).lineSpacing(3) }.fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }
                .padding(.horizontal, 16).padding(.vertical, 14).background { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.shelf) }.padding(.vertical, 12).accessibilityElement(children: .combine)
        default:
            Button { shell.go("task", ["id": .str(r.task)]) } label: { if r.kind == "done" { done } else { line } }.buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
        }
    }
    /// 幾點：大字＋小字；停住的那幾站寫為什麼停
    private var time: some View {
        VStack(alignment: .leading, spacing: 2) {
            if r.kind == "hold", let t = r.tag { StateTag(mark: t) }
            if !r.big.isEmpty { Text(r.big).font(.slim(18)) }
            if !r.small.isEmpty { Text(r.small).font(.caption.weight(r.big.isEmpty ? .bold : .medium)).foregroundStyle(r.big.isEmpty ? Color.ink : .ink2) }
        }
        .lineLimit(1).minimumScaleFactor(0.8).frame(width: wide, alignment: .leading)
    }
    private var done: some View {
        HStack(spacing: 12) {
            time
            VStack(alignment: .leading, spacing: 2) { Text(r.text).font(.subheadline.weight(.bold)); Text(r.sub).font(.note).foregroundStyle(Color.ink2) }.lineLimit(1)
            Spacer(minLength: 4)
            if let t = r.tag { StateTag(mark: t) }
        }
        .padding(.vertical, 9).frame(minHeight: 60).contentShape(Rectangle())
    }
    private var line: some View {
        HStack(spacing: 12) {
            time
            if let f = r.face { BotFace(f, size: 40) }
            VStack(alignment: .leading, spacing: 3) {
                Text(r.text).font(.subheadline.weight(.bold)).fixedSize(horizontal: false, vertical: true)
                Text(r.sub).font(.note).foregroundStyle(Color.ink2).lineLimit(1)
                if !r.why.isEmpty { Text(r.why).font(.note.weight(.semibold)).fixedSize(horizontal: false, vertical: true) }
                if !r.rest.isEmpty { Text(r.rest).font(.note).foregroundStyle(Color.ink2) }
                if r.kind == "run" { HStack(spacing: 10) { if !shell.live { Bar(pct: r.pct, height: 6, color: shell.theme.dot("run")) }; Text(r.left).font(.note.weight(.semibold)).fixedSize().contentTransition(.numericText()) }.padding(.top, 3) }
                else if r.kind == "todo", let t = r.tag { StateTag(mark: t).padding(.top, 3) }
            }
            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 12).frame(minHeight: 76).contentShape(Rectangle())
    }
}
/// 現在幾點：一格一個數字，換了分鐘就翻過去。size＝數字多大、back＝一格的底色（放在灰底上是白的）
struct NowClock: View {
    let at: String
    var size: CGFloat = 21, back = Color.shelf
    var body: some View {
        let two = at.split(separator: ":").map(String.init)
        HStack(alignment: .lastTextBaseline, spacing: 4) {
            ForEach(Array(two.enumerated()), id: \.offset) { i, n in
                HStack(spacing: 2) { ForEach(Array(n.enumerated()), id: \.offset) { _, c in Text(String(c)).font(.fat(size)).contentTransition(.numericText()).frame(width: size * 0.9, height: size * 1.42).background { RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).fill(back) } } }
                Text(i == 0 ? "時" : "分").font(.caption.weight(.semibold))
            }
        }
        .fixedSize().animation(.snappy(duration: 0.3), value: at)
    }
}

// MARK: 固定排程

private struct RecurPart: View {
    let r: SchedulePage.Recur
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        EveryPart(e: r.every)
        if let e = r.empty { EmptyBox(words: e, go: r.go, big: true) { say(r.says.first ?? "") } }
        else {
            if let n = r.next { next(n) } else { Text(r.none).font(.subheadline).fixedSize(horizontal: false, vertical: true) }
            Part(title: r.title, sub: r.sub) { VStack(spacing: 0) { ForEach(r.rows) { t in turn(t).overlay(alignment: .top) { Hair() } }; Hair() } }
            Part(title: r.more, sub: r.moreSub) {
                VStack(spacing: 0) {
                    ForEach(r.says, id: \.self) { s in
                        Button { say(s) } label: { HStack(spacing: 14) { Text(s).font(.ming(17.5, .headline)).lineSpacing(4).multilineTextAlignment(.leading); Spacer(minLength: 4); Image(systemName: "arrow.up.right").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink2) }.padding(.vertical, 15).frame(minHeight: 56).contentShape(Rectangle()) }
                            .buttonStyle(.card).overlay(alignment: .top) { Hair() }
                    }
                    Hair()
                }
            }
        }
    }
    private func say(_ s: String) { shell.toTab("give", ["prefill": .str(s)]) }
    /// 下一個自動開工的是誰、哪一天幾點、還有多久
    private func next(_ n: SchedulePage.Next) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 4) {
                Text(n.kick).font(.note).foregroundStyle(Color.ink2)
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(n.day); Text(n.at).font(.fat(42)).contentTransition(.numericText()); Text(n.left).contentTransition(.numericText()) }.font(.body.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
                Text(n.title).font(.ming(18, .headline)).lineSpacing(3).lineLimit(2)
                Hair().padding(.vertical, 10)
                HStack(spacing: 12) { Faces(list: n.faces, more: n.more, size: 40); Text(n.who).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
            }
        }
        .accessibilityElement(children: .combine)
    }
    /// 一條班表：時間在左、開關在右，下面一排星期
    private func turn(_ t: SchedulePage.Turn) -> some View {
        Button { desk.open(.turn(t.id)) } label: {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 12) {
                    Text(t.at).font(.slim(20)).frame(width: 58, alignment: .leading)
                    VStack(alignment: .leading, spacing: 3) { Text(t.title).font(.ming(17.5, .headline)).lineSpacing(3).lineLimit(2); Text(t.next).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                .frame(minHeight: 44).padding(.trailing, 66)
                HStack(spacing: 10) { week(t); Spacer(minLength: 6); Faces(list: t.faces, more: t.more, size: 32).opacity(t.on ? 1 : 0.45) }.frame(minHeight: 36)
            }
            .padding(.vertical, 14).foregroundStyle(t.on ? Color.ink : .ink2).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .ignore).accessibilityLabel("\(t.title)，\(t.say)，\(t.next)").accessibilityAddTraits(.isButton)
        .overlay(alignment: .topTrailing) { Flip(label: "「\(t.title)」要自動做", on: t.on) { v in await shell.act("repeatOn", ["id": .str(t.id)], as: Bool.self) ?? !v }.frame(minHeight: 44).padding(.top, 14) }
    }
    /// 會做的那幾天是黑的；每個月一次的直接寫哪一天
    @ViewBuilder private func week(_ t: SchedulePage.Turn) -> some View {
        if !t.wide.isEmpty { Text(t.wide).font(.caption.weight(.semibold)).padding(.horizontal, 12).frame(minHeight: 26).foregroundStyle(t.on ? Color.paper : .ink2).background { Capsule().fill(t.on ? Color.ink : .shelf2) } }
        else {
            HStack(spacing: 4) {
                ForEach(t.days, id: \.d) { d in
                    Text(d.d).font(.caption.weight(d.on ? .semibold : .medium)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: 26, minHeight: 26, maxHeight: 26).foregroundStyle(d.on && t.on ? Color.paper : .ink2).background { if d.on { Circle().fill(t.on ? Color.ink : .shelf2) } }
                }
            }
        }
    }
}
/// 時間到會出動的 bot：最多三張臉
struct Faces: View {
    let list: [Face], more: Int, size: CGFloat
    var body: some View { HStack(spacing: 4) { ForEach(Array(list.enumerated()), id: \.offset) { _, f in BotFace(f, size: size, calm: size < 40) }; if more > 0 { Text("+\(more)").font(.slim(13)) } }.fixedSize().accessibilityHidden(true) }
}
/// 每天自動做：沒交代的時候自己做的那幾件。要做多勤、為什麼多做少做、一件一列
private struct EveryPart: View {
    let e: SchedulePage.Every
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) { Text(e.title).font(.ming(23)).accessibilityAddTraits(.isHeader); Text(e.sub).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                Flip(label: e.label, on: e.on) { v in await shell.act("daily", ["on": .bool(v)]) != nil ? v : !v }
            }
            if e.on { pace.transition(.opacity) } else { Text(e.off).font(.subheadline).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true).transition(.opacity) }
            if !e.rows.isEmpty { VStack(spacing: 0) { ForEach(e.rows) { x in row(x).overlay(alignment: .top) { Hair() } }; Hair() } }
        }
    }
    private var pace: some View {
        VStack(alignment: .leading, spacing: 10) {
            Seg(list: e.names.map { Seg.One(id: $0.id, name: $0.name) }, at: e.at) { id in Task { await shell.act("pace", ["id": .str(id)]) } }.accessibilityElement(children: .contain).accessibilityLabel(e.pace)
            Text(e.text).font(.note).foregroundStyle(Color.ink2).contentTransition(.opacity)
            ForEach(Array(e.why.enumerated()), id: \.offset) { _, w in HStack(alignment: .top, spacing: 8) { AiBadge(shape: w.ai.shape, color: w.ai.color, scale: 0.9).padding(.top, 2); Text(w.text).font(.note).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine) }
            if !e.need.isEmpty { Button { shell.go("usage") } label: { HStack(spacing: 10) { Text(e.need).foregroundStyle(Color.ink2).multilineTextAlignment(.leading); Spacer(minLength: 4); GoText(e.fill).fixedSize() }.font(.note).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
    }
    private func row(_ x: SchedulePage.Every.Row) -> some View {
        HStack(spacing: 12) {
            Button { desk.open(.every(x.id)) } label: {
                HStack(spacing: 14) {
                    BotFace(x.face, size: 44).opacity(x.on ? 1 : 0.45)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(x.title).font(.ming(17.5, .headline))
                        (Text(x.gap).bold() + Text("・\(x.line)")).font(.note).contentTransition(.numericText())
                        if !x.why.isEmpty { Text(x.why).font(.note).foregroundStyle(Color.ink2) }
                    }
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).foregroundStyle(x.on ? Color.ink : .ink2)
                    Spacer(minLength: 0)
                }
                .padding(.vertical, 14).frame(minHeight: 76).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            Flip(label: "「\(x.title)」自己做", on: x.on) { v in await shell.act("everyOn", ["id": .str(x.id)], as: Bool.self) ?? !v }
        }
    }
}

// MARK: 面板

/// 點一件事：看細節，或移到另一格
struct JobSheet: View {
    let id: String
    private struct Share: Decodable, Equatable { var ai: AiMark, n: Int }
    private struct Cell: Decodable, Equatable, Identifiable { var id: String, hint: String, name: String, on: Bool }
    private struct Page: Decodable, Equatable { var id: String, title: String, level: String, eta: String, now: String, team: [TeamStage], who: String, ais: [Share], cells: [Cell], hint: String; var tag: Mark? }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("job", ["id": .str(id)]) { (got: Page?) in
            if let p = got {
                Sheet(title: "這件事") {
                    VStack(alignment: .leading, spacing: 14) {
                        Flow(gap: 8, line: 6) { if let t = p.tag { StateTag(mark: t) }; StateTag(mark: Mark(k: "", t: p.level)); if !p.eta.isEmpty { Text(p.eta).font(.note).foregroundStyle(Color.ink2).frame(minHeight: 23) } }
                        Text(p.title).font(.ming(20, .title3)).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                        TeamRow(team: p.team, size: p.team.reduce(0) { $0 + $1.list.count } > 5 ? 34 : 40)
                        VStack(alignment: .leading, spacing: 6) {
                            Flow(gap: 10, line: 6) { Text(p.who).font(.footnote.weight(.semibold)); ForEach(Array(p.ais.enumerated()), id: \.offset) { _, a in HStack(spacing: 4) { AiTag(ai: a.ai); if a.n > 0 { Text("\(a.n)").font(.slim(13)).foregroundStyle(Color.ink2) } } } }
                            Text(p.now).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    Labeled(title: "移到另一格") {
                        Even(per: 2, gap: 8) { ForEach(["P2", "P1", "P4", "P3"], id: \.self) { lv in if let c = p.cells.first(where: { $0.id == lv }) { cell(c) } } }
                        Text(p.hint).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.top, 6)
                } foot: { Button("看細節") { dismiss(); later { shell.go("task", ["id": .str(id)]) } }.buttonStyle(.inkTall) }
            } else { Lost() }
        }
        .presentationBackground(Color.paper)
    }
    private func cell(_ c: Cell) -> some View {
        Button { dismiss(); if !c.on { later { Task { await shell.act("place", ["id": .str(id), "level": .str(c.id)]) } } } } label: {
            VStack(alignment: .leading, spacing: 3) { Text(c.hint).font(.ming(17, .headline)); Text(c.name).font(.caption).foregroundStyle(c.on ? Color.ink3 : .ink2) }
                .padding(.horizontal, 15).padding(.vertical, 12).frame(maxWidth: .infinity, minHeight: 68, maxHeight: .infinity, alignment: .leading)
                .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(c.on ? shell.theme.cover.soft : .shelf) }
                .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.ink, lineWidth: c.on ? 2 : 0) }
        }
        .buttonStyle(.card).accessibilityAddTraits(c.on ? .isSelected : [])
    }
}
/// 一格裡全部的事（「+N 件」點開）
struct QuadSheet: View {
    let id: String
    private struct Row: Decodable, Equatable, Identifiable { var id: String, title: String, eta: String; var tag: Mark? }
    private struct Page: Decodable, Equatable { var title: String, list: [Row] }
    @Environment(Desk.self) private var desk
    var body: some View {
        Load("quad", ["id": .str(id)]) { (p: Page) in
            Sheet(title: p.title) {
                VStack(spacing: 0) {
                    ForEach(p.list) { r in
                        Button { desk.open(.job(r.id)) } label: {
                            HStack(spacing: 10) { VStack(alignment: .leading, spacing: 3) { Text(r.title).font(.subheadline.weight(.bold)).lineLimit(2); if !r.eta.isEmpty { Text(r.eta).font(.note).foregroundStyle(Color.ink2) } }.multilineTextAlignment(.leading); Spacer(minLength: 6); if let t = r.tag { StateTag(mark: t) }; Chev() }
                                .padding(.vertical, 13).frame(minHeight: 60).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).overlay(alignment: .top) { Hair() }
                    }
                    Hair()
                }
            }
        }
        .presentationBackground(Color.paper)
    }
}
/// 點一條班表：當時怎麼說的、上一次／下一次、誰來做、刪除
struct TurnSheet: View {
    let id: String
    private struct Page: Decodable, Equatable { var id: String, title: String, facts: [Fact], team: [TeamStage], edit: String, again: String, drop: String, raw: String }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("repeat", ["id": .str(id)]) { (got: Page?) in
            if let p = got {
                Sheet(title: p.title) {
                    VStack(spacing: 0) { ForEach(p.facts, id: \.k) { f in SpecRow(k: f.k) { if f.v.isEmpty { TeamRow(team: p.team, size: 38).padding(.vertical, 4) } else { Text(f.v).lineSpacing(2).fixedSize(horizontal: false, vertical: true) } } }; Hair() }
                    Text(p.edit).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    Button(p.again) { dismiss(); later { shell.toTab("give", ["prefill": .str(p.raw)]) } }.buttonStyle(.inkTall)
                    Drop(text: p.drop) { dismiss(); later { Task { await shell.act("repeatDrop", ["id": .str(id)]) } } }
                }
            } else { Sheet(title: "這一條已經不在了") { Text("它可能刪掉了，或是清空過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
/// 點一件每天自動做的：誰在做、多久一次、幾點到幾點、今天做了幾次
struct EverySheet: View {
    let id: String
    private struct Gap: Decodable, Equatable { var min: Int, t: String, on: Bool }
    private struct Hours: Decodable, Equatable { var open: Int, close: Int, t: String, on: Bool }
    private struct Page: Decodable, Equatable { var id: String, title: String, face: Face, who: String, does: String, why: String, facts: [Fact], task: String, see: String, now: String, say: String, often: String, gaps: [Gap], when: String, hours: [Hours] }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("every", ["id": .str(id)]) { (got: Page?) in
            if let p = got {
                Sheet(title: p.title) {
                    VStack(alignment: .leading, spacing: 20) {
                        HStack(spacing: 14) { BotFace(p.face, size: 64); VStack(alignment: .leading, spacing: 4) { Text(p.who).font(.ming(18, .headline)); Text(p.does).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }.accessibilityElement(children: .combine)
                        Labeled(title: p.often) {
                            Flow { ForEach(p.gaps, id: \.min) { g in Chip(text: g.t, on: g.on) { if !g.on { Task { await shell.act("everyMin", ["id": .str(id), "min": .int(g.min)]) } } } } }
                            Text(p.why).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                        }
                        Labeled(title: p.when) { Flow { ForEach(p.hours, id: \.t) { h in Chip(text: h.t, on: h.on) { if !h.on { Task { await shell.act("everyHours", ["id": .str(id), "open": .int(h.open), "close": .int(h.close)]) } } } } } }
                        VStack(spacing: 0) { ForEach(p.facts, id: \.k) { f in SpecRow(k: f.k) { Text(f.v).fixedSize(horizontal: false, vertical: true) } }; Hair() }
                        if !p.task.isEmpty { Button(p.see) { dismiss(); later { shell.go("task", ["id": .str(p.task)]) } }.buttonStyle(.softWide) }
                        if !p.now.isEmpty { Button { Task { await shell.act("everyNow", ["id": .str(id)]) } } label: { Label(p.now, systemImage: "play.fill") }.buttonStyle(.softWide) }
                        Text(p.say).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                    }
                }
            } else { Sheet(title: "這一件已經不在了") { Text("它可能刪掉了，或是清空過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
