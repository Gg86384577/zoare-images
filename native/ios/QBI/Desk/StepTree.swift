import SwiftUI

// 一件事的樹：調度員在最上面，主線在左邊一路往下，一站長一枝；同時做的並排。走過的線是黑的。

struct Branch: Decodable, Equatable {
    struct Fix: Decodable, Equatable { var text: String; var face: Face? }
    struct Node: Decodable, Equatable, Identifiable {
        var id: String, name: String, st: String, who: String, note: String, at: String, solved: String, pct: Double
        var tag: Mark?
        var fix: Fix?
        var face: Face?
    }
    struct Stage: Decodable, Equatable { var st: String, with: String, nodes: [Node] }
    var chief: Face, name: String, team: String, say: String, stages: [Stage]
}

/// under＝某一站下面要接著放的東西（等你同意的草稿和按鈕）
struct StepTree<Under: View>: View {
    let b: Branch
    var tap: ((String) -> Void)?
    @ViewBuilder var under: (Branch.Node) -> Under
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 9) { BotFace(b.chief, size: 42); Text(b.name).font(.subheadline.weight(.bold)); Text(b.team).font(.note).foregroundStyle(Color.ink2) }
                .frame(minHeight: 42).accessibilityElement(children: .ignore).accessibilityLabel("\(b.name)，\(b.say)")
            ForEach(Array(b.stages.enumerated()), id: \.offset) { i, s in stage(s, i, last: i == b.stages.count - 1) }
        }
        .animation(.glide, value: b)
    }
    private func stage(_ s: Branch.Stage, _ i: Int, last: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !s.with.isEmpty { Text(s.with).font(.caption.weight(.semibold)).foregroundStyle(Color.paper).padding(.horizontal, 10).frame(minHeight: 24).background { Capsule().fill(Color.ink) } }
            if s.nodes.count == 1 { card(s.nodes[0]) }
            else {
                ForEach(Array(stride(from: 0, to: s.nodes.count, by: 2)), id: \.self) { k in
                    if k + 1 < s.nodes.count, !wide(s.nodes[k]), !wide(s.nodes[k + 1]) { HStack(alignment: .top, spacing: 8) { card(s.nodes[k], half: true); card(s.nodes[k + 1], half: true) }.fixedSize(horizontal: false, vertical: true) }
                    else { ForEach(s.nodes[k..<min(k + 2, s.nodes.count)]) { card($0) } }          // 單數的最後一站、要你決定的那一站佔整排
                }
            }
        }
        .padding(.top, 10).padding(.leading, 42).frame(maxWidth: .infinity, alignment: .leading)
        .background { Vine(st: s.st, last: last, bend: s.with.isEmpty ? 40 : 22, n: i) }
    }
    /// 下面要接草稿、按鈕的那一站要整排寬
    private func wide(_ n: Branch.Node) -> Bool { Under.self != EmptyView.self && (n.st == "wait" || n.st == "stuck") }
    private func card(_ n: Branch.Node, half: Bool = false) -> some View {
        VStack(spacing: 0) {
            if let tap { Button { tap(n.id) } label: { NodeFace(n: n, half: half) }.buttonStyle(.card).accessibilityHint("看這一站的細節") } else { NodeFace(n: n, half: half) }
            under(n)
        }
        .frame(maxWidth: .infinity, maxHeight: half ? .infinity : nil, alignment: .top).background { NodeBack(st: n.st) }
    }
}
extension StepTree where Under == EmptyView { init(b: Branch, tap: ((String) -> Void)? = nil) { self.init(b: b, tap: tap) { _ in EmptyView() } } }

private struct NodeBack: View {
    let st: String
    @Environment(Shell.self) private var shell
    var body: some View { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(st == "wait" || st == "stuck" ? shell.theme.soft(st) : .paper.opacity(st == "todo" ? 0.6 : 1)) }
}
/// 一站：哪個 bot、做什麼、做到哪；遇到問題的，下面多一行誰來幫、怎麼解決
private struct NodeFace: View {
    let n: Branch.Node, half: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if half {
                HStack(alignment: .top) { face(38); Spacer(minLength: 4); tag }
                names; notes
            } else {
                HStack(alignment: .top, spacing: 11) {
                    face(42)
                    VStack(alignment: .leading, spacing: 3) { HStack(alignment: .center, spacing: 8) { names; Spacer(minLength: 0); tag }.frame(minHeight: 42); notes }
                }
            }
            if let f = n.fix {
                HStack(spacing: 9) { if let b = f.face { BotFace(b, size: 34) }; Text(f.text).font(.footnote.weight(.semibold)); Spacer(minLength: 0) }
                    .padding(.horizontal, 10).padding(.vertical, 8).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(shell.theme["sky"].soft) }.padding(.top, 4)
                    .transition(.asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .opacity))
            }
            if n.st == "run" { Run(pct: n.pct).padding(.top, 4) }
        }
        .multilineTextAlignment(.leading).padding(.horizontal, 12).padding(.vertical, 11).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
    @ViewBuilder private func face(_ d: CGFloat) -> some View { if let f = n.face { BotFace(f, size: d).opacity(n.st == "todo" ? 0.5 : 1) } }
    @ViewBuilder private var tag: some View { if let t = n.tag { StateTag(mark: t, white: n.st == "wait" || n.st == "stuck") } }
    private var names: some View { VStack(alignment: .leading, spacing: 1) { Text(n.name).font(.subheadline.weight(n.st == "todo" ? .semibold : .bold)); if !n.who.isEmpty { Text(n.who).font(.caption).foregroundStyle(grey) } } }
    @ViewBuilder private var notes: some View {
        if !n.note.isEmpty { Text(n.note).font(.footnote).foregroundStyle(grey).lineLimit(half ? 2 : 3).fixedSize(horizontal: false, vertical: true) }
        if !n.at.isEmpty { line("folder", n.at) }
        if !n.solved.isEmpty { line("checkmark", n.solved) }
    }
    private func line(_ icon: String, _ text: String) -> some View { HStack(alignment: .firstTextBaseline, spacing: 6) { Image(systemName: icon).font(.system(size: 11, weight: .semibold)).frame(width: 14); Text(text).fixedSize(horizontal: false, vertical: true) }.font(.footnote).foregroundStyle(grey) }
    private var grey: Color { n.st == "wait" || n.st == "stuck" ? .ink3 : .ink2 }
}
/// 這一站做到幾成：一秒一秒往前走
private struct Run: View {
    let pct: Double
    @State private var shown = false
    var body: some View {
        GeometryReader { g in Capsule().fill(Color.track).overlay(alignment: .leading) { Capsule().fill(Color.ink).frame(width: Swift.max(4, g.size.width * CGFloat(shown ? Swift.min(1, pct) : 0))) } }
            .frame(height: 4).animation(.linear(duration: 1), value: pct).onAppear { withAnimation(.easeOut(duration: 0.6)) { shown = true } }.accessibilityHidden(true)
    }
}
/// 主線（往下）和小彎（往右長出一枝）。走過的是黑的；第一次出現時從上面一路長下來
private struct Vine: View {
    let st: String, last: Bool, bend: CGFloat, n: Int
    @State private var grown = false
    @Environment(\.accessibilityReduceMotion) private var still
    private let x: CGFloat = 21, round: CGFloat = 14
    var body: some View {
        let on = st != "todo", full: CGFloat = grown || still ? 1 : 0
        GeometryReader { g in
            if !last { trunk(from: on && st != "done" ? bend - round : 0, to: g.size.height).trim(from: 0, to: full).stroke(st == "done" ? Color.ink : .hair2, lineWidth: 2) }
            Path { p in
                p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x, y: bend - round))
                p.addQuadCurve(to: CGPoint(x: x + round, y: bend), control: CGPoint(x: x, y: bend)); p.addLine(to: CGPoint(x: 43, y: bend))
            }
            .trim(from: 0, to: full).stroke(on ? Color.ink : .hair2, lineWidth: 2)
        }
        .animation(.easeInOut(duration: 0.34).delay(Double(Swift.min(n, 6)) * 0.13), value: grown)
        .onAppear { grown = true }.accessibilityHidden(true)
    }
    private func trunk(from: CGFloat, to: CGFloat) -> Path { Path { p in p.move(to: CGPoint(x: x, y: from)); p.addLine(to: CGPoint(x: x, y: to)) } }
}

/// 「你說」什麼
struct SaidBox: View {
    let by: String, raw: String
    var body: some View { VStack(alignment: .leading, spacing: 3) { Text(by).font(.note).foregroundStyle(Color.ink2); Text("「\(raw)」").font(.ming(18, .headline)).lineSpacing(4).fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine) }
}
