import SwiftUI

/// 選顏色：內建的一格一格，最後一格「自己調」（左右滑一條顏色，再選鮮豔、柔和、沉穩）。點了馬上換。
/// 整個 app 的顏色、自己商城的顏色、bot 的顏色都用這一個；不管選哪個，字都會調到看得清楚（大腦的 palette.js 管）
struct ColorPick: View {
    /// 一格：a、b 一樣就是一整塊，不一樣就斜斜地各印一半（bot 身上亮的、深的）
    struct Cell: Equatable, Identifiable { var id: String, name: String, a: String, b: String, ink: String }
    private struct Tint: Decodable, Equatable {
        struct Feel: Decodable, Equatable, Identifiable { var id: String, name: String, track: [String] }
        var name: String, bg: String, ink: String, feels: [Feel]
    }
    let list: [Cell], at: String
    var mode = "light"                          // dark＝bot 的（底色深一點也看得到）
    let pick: (String) -> Void
    @Environment(Shell.self) private var shell
    @State private var tint: Tint?
    @State private var hue = 265.0
    @State private var feel = "vivid"
    @State private var sliding = false
    @State private var pace = Pace()

    /// 「c:210:vivid」＝自己調的（色相、感覺），跟 app/js/data/palette.js 的 customColor 一樣
    private static func own(_ id: String) -> (hue: Double, feel: String)? {
        let p = id.split(separator: ":").map(String.init)
        guard p.count == 3, p[0] == "c", let h = Double(p[1]) else { return nil }
        return (h, p[2])
    }
    private var mine: String { "c:\(Int(hue)):\(feel)" }
    private var custom: Bool { Self.own(at) != nil }
    private var name: String { custom ? tint?.name ?? "自己調的" : list.first { $0.id == at }?.name ?? "" }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            rich("現在是 **\(name)**").remark().contentTransition(.opacity)
            Even(per: 6, gap: 10, line: 14) {
                ForEach(list) { c in
                    PickCell(name: c.name, on: c.id == at, ink: c.ink) { Halves(a: c.a, b: c.b) } run: { pick(c.id) }
                }
                PickCell(name: "自己調", on: custom, ink: custom ? tint?.ink ?? "#14110f" : "#14110f") { if custom, let t = tint { Color(hex: t.bg) } else { Stripes() } } run: { pick(mine) }
            }
            if custom { tune.transition(.opacity.combined(with: .offset(y: -8))) }
        }
        .animation(.glide, value: custom).animation(.slap, value: at).sensoryFeedback(.selection, trigger: at) { _, _ in !sliding }
        .onChange(of: at, initial: true) { _, id in if !sliding, let o = Self.own(id) { hue = o.hue; feel = o.feel } }
        .task(id: at) { if custom || tint == nil, let t = try? await shell.brain.view("tint", ["id": .str(at), "mode": .str(mode)], as: Tint.self) { tint = t } }
    }

    /// 自己調：選了那一格才有這一塊
    private var tune: some View {
        Box {
            VStack(alignment: .leading, spacing: 16) {
                HueBar(hue: $hue, track: tint?.feels.first { $0.id == feel }?.track ?? [], say: name) { on in sliding = on; pace.send(mine, last: !on, pick) }
                HStack(spacing: 8) {
                    ForEach(tint?.feels ?? []) { f in
                        let on = f.id == feel
                        Button { feel = f.id; pick(mine) } label: { Text(f.name).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 44).foregroundStyle(on ? Color.paper : .ink).background { Capsule().fill(on ? Color.ink : .paper) }.contentShape(Capsule()) }
                            .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
                    }
                }
                Text("左右滑選顏色。太亮或太淡的，會自動調到字看得清楚。").remark().fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
extension ColorPick {
    init(list: [Theme.Choice], at: String, pick: @escaping (String) -> Void) { self.init(list: list.map { Cell(id: $0.id, name: $0.name, a: $0.bg, b: $0.bg, ink: $0.ink) }, at: at, pick: pick) }
}
/// 一直滑的時候不要每一格都換：隔一小段才換一次，放手的那一下一定算
@MainActor private final class Pace {
    private var at = Date.distantPast, next: Task<Void, Never>?
    func send(_ id: String, last: Bool, _ pick: @escaping (String) -> Void) {
        next?.cancel()
        if last || Date.now.timeIntervalSince(at) > 0.12 { at = .now; pick(id); return }
        next = Task { try? await Task.sleep(for: .milliseconds(120)); if !Task.isCancelled { at = .now; pick(id) } }
    }
}

/// 一格顏色：選到的有黑框和勾
struct PickCell<Art: View>: View {
    let name: String, on: Bool, ink: String
    var say = ""                                // 沒寫名字的格子：旁白要念的
    @ViewBuilder let art: Art
    let run: () -> Void
    private static var round: CGFloat { Here.mall ? 15 : 14 }
    var body: some View {
        Button(action: run) {
            VStack(spacing: 6) {
                art.frame(maxWidth: .infinity).frame(height: 46).clipShape(RoundedRectangle(cornerRadius: Self.round, style: .continuous))
                    .overlay { RoundedRectangle(cornerRadius: Self.round, style: .continuous).strokeBorder(Color.ink.opacity(0.08), lineWidth: 1) }
                    .overlay { if on { Image(systemName: "checkmark").font(.system(size: 17, weight: .heavy)).foregroundStyle(Color(hex: ink)).transition(.scale) } }
                    .padding(on && !Here.mall ? 3 : 0).overlay { RoundedRectangle(cornerRadius: Self.round + (Here.mall ? 4 : 3), style: .continuous).strokeBorder(Color.ink, lineWidth: on ? 2 : 0).padding(Here.mall ? -4 : 0) }
                if !name.isEmpty {
                    if Here.mall { Text(name).leaded(12, 15.6, on ? .bold : .medium).foregroundStyle(on ? Color.ink : .ink2).lineLimit(1).minimumScaleFactor(0.7) }
                    else { Text(name).font(.caption2.weight(on ? .bold : .medium)).lineLimit(1).minimumScaleFactor(0.7) }
                }
            }
        }
        .buttonStyle(.card).accessibilityLabel(say.isEmpty ? name : say).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 斜斜地一半亮、一半深
struct Halves: View {
    let a: String, b: String
    var body: some View {
        Color(hex: a).overlay { if a != b { GeometryReader { g in Path { p in p.move(to: CGPoint(x: g.size.width, y: 0)); p.addLine(to: CGPoint(x: g.size.width, y: g.size.height)); p.addLine(to: CGPoint(x: 0, y: g.size.height)); p.closeSubpath() }.fill(Color(hex: b)) } } }
    }
}
private struct Stripes: View { var body: some View { HStack(spacing: 0) { ForEach(["#ef3f23", "#ffdc0a", "#27b35c", "#6ec6f1", "#ff94be"], id: \.self) { Color(hex: $0) } } } }

/// 一條色相：一格一格的顏色，上面一個圓圈左右拉
private struct HueBar: View {
    @Binding var hue: Double
    let track: [String], say: String
    let moved: (Bool) -> Void                   // true＝還在滑
    var body: some View {
        GeometryReader { g in
            let room = Swift.max(1, g.size.width - 34), x = 17 + room * CGFloat(hue / 359)
            ZStack(alignment: .leading) {
                HStack(spacing: 0) { ForEach(Array(track.enumerated()), id: \.offset) { _, c in Color(hex: c) } }.frame(height: 26).clipShape(Capsule()).frame(maxHeight: .infinity)
                Circle().strokeBorder(Color.white, lineWidth: 7).overlay { Circle().inset(by: 2).strokeBorder(Color.ink, lineWidth: 3) }.frame(width: 38, height: 38).shadow(color: .ink.opacity(0.18), radius: 4, y: 1).position(x: x, y: g.size.height / 2)
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).onChanged { v in hue = Swift.min(359, Swift.max(0, Double((v.location.x - 17) / room) * 359)).rounded(); moved(true) }.onEnded { _ in moved(false) })
        }
        .frame(height: 48).sensoryFeedback(.selection, trigger: Int(hue / 15))
        .accessibilityElement().accessibilityLabel("顏色").accessibilityValue(say)
        .accessibilityAdjustableAction { d in hue = (hue + (d == .increment ? 15 : -15) + 360).truncatingRemainder(dividingBy: 360); moved(false) }
    }
}
