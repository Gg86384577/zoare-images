import SwiftUI

// 用量的兩張面板：這個 AI 的 bot 誰做最多、填官方用量和月費

struct UseTeamSheet: View {
    struct Page: Decodable, Equatable { var title: String, none: String, go: String, rows: [RankRow] }
    let ai: String, month: String
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Load("useTeam", ["ai": .str(ai), "month": .str(month)]) { (got: Page?) in
            if let p = got {
                Sheet(title: p.title) { if p.rows.isEmpty { Text(p.none).font(.ming(20, .title3)).lineSpacing(3) } else { RankList(rows: p.rows) } } foot: {
                    if !p.go.isEmpty { Button(p.go) { dismiss(); later { shell.toTab("bots") } }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: true)) }
                }
            } else { Sheet(title: "這個 AI 已經不在了") { Text("它可能拿掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}

/// 填 %、哪天重置、月費。邊填邊看得到「照這個速度什麼時候用完」
struct UseLookSheet: View {
    struct Form: Codable, Equatable { var pct: String, left: Bool, ago: Int, cycle: String, days: Int, day: Int, fee: String }
    struct Day: Decodable, Equatable, Identifiable { var d: Int, name: String, day: Int; var id: Int { d } }
    struct Page: Decodable, Equatable {
        var id: String, title: String, steps: [String], look: String, fast: String, form: Form, pct: String, sides: [String], eg: String, reset: String, cycles: [Named], days: [Day], pickDay: String, resetHint: String
        var ago: String, agos: [String], fee: String, feeEg: String, feeHint: String, save: String
    }
    let ai: String, fee: Bool                    // fee＝直接帶到月費那一格
    var body: some View {
        Load("useLook", ["ai": .str(ai)]) { (got: Page?) in
            if let p = got { UseLookForm(p: p, toFee: fee) } else { Sheet(title: "這個 AI 已經不在了") { Text("它可能拿掉了，或是復原過了。").font(.subheadline).foregroundStyle(Color.ink2) } }
        }
        .presentationBackground(Color.paper)
    }
}
private struct UseLookForm: View {
    struct Now: Decodable, Equatable { var say: String, round: String, usedSay: String; var used: Int?; var state: UseState?; var mark: Double? }
    struct Kept: Decodable { var at: String, why: String }
    let p: UseLookSheet.Page, toFee: Bool
    @State private var f: UseLookSheet.Form
    @State private var now: Now?
    @State private var bad: [String: String] = [:]
    @FocusState private var typing: Bool
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    init(p: UseLookSheet.Page, toFee: Bool) { self.p = p; self.toFee = toFee; _f = State(initialValue: p.form) }
    private var args: Args { ["pct": .str(f.pct), "left": .bool(f.left), "ago": .int(f.ago), "cycle": .str(f.cycle), "days": .int(f.days), "day": .int(f.day), "fee": .str(f.fee)] }
    var body: some View {
        ScrollViewReader { reader in
            Sheet(title: p.title) {
                VStack(alignment: .leading, spacing: 26) {
                    if let n = now { head(n) }
                    whereBox
                    percent.id("pct")
                    reset.id("reset")
                    Labeled(title: p.ago) { Seg(list: p.agos.enumerated().map { Seg.One(id: "\($0.offset)", name: $0.element) }, at: "\(f.ago)") { f.ago = Int($0) ?? 0 } }
                    FieldBox(label: p.fee, place: p.feeEg, text: $f.fee, hint: p.feeHint, bad: bad["fee"], max: 7, keys: .numberPad).focused($typing).id("fee").onChange(of: f.fee) { bad["fee"] = nil }
                }
            } foot: { Button(p.save) { save(reader) }.buttonStyle(.inkTall) }
            .task { if toFee { try? await Task.sleep(for: .milliseconds(500)); withAnimation(.glide) { reader.scrollTo("fee", anchor: .center) }; typing = true } }
        }
        .task(id: f) { if let n = try? await shell.brain.view("useNow", ["form": .dict(args)], as: Now.self) { withAnimation(.glide) { now = n } } }
        .sensoryFeedback(.error, trigger: bad.count) { _, n in n > 0 }
    }
    /// 跟著填的變：用掉幾 %、長條、那句話
    private func head(_ n: Now) -> some View {
        Box(pad: 18) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    (Text(n.used.map { "\($0)" } ?? "?").font(.fat(48, .largeTitle)) + Text("%").font(.fat(20))).contentTransition(.numericText()); Text(n.usedSay).font(.footnote.weight(.bold))
                    Spacer(minLength: 6)
                    if let s = n.state { UseBadge(s: s) }
                }
                Gauge(pct: n.used, mark: n.mark, say: n.round)
                Text(n.say).font(.subheadline.weight(.bold)).lineSpacing(3).fixedSize(horizontal: false, vertical: true).contentTransition(.opacity)
            }
        }
        .accessibilityElement(children: .combine)
    }
    /// 去哪裡看：1 → 2 → 3
    private var whereBox: some View {
        VStack(alignment: .leading, spacing: 10) {
            Flow(gap: 14, line: 8) { ForEach(Array(p.steps.enumerated()), id: \.offset) { i, s in HStack(spacing: 7) { Text("\(i + 1)").font(.fat(17)); Text(s).font(.subheadline.weight(.bold)) } } }.accessibilityElement(children: .combine)
            Text(p.look).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
        }
    }
    private var percent: some View {
        VStack(alignment: .leading, spacing: 10) {
            FieldBox(label: p.pct, place: p.eg, text: $f.pct, bad: bad["pct"], max: 5, keys: .decimalPad).onChange(of: f.pct) { bad["pct"] = nil }
            Seg(list: p.sides.enumerated().map { Seg.One(id: "\($0.offset)", name: $0.element) }, at: f.left ? "1" : "0") { f.left = $0 == "1"; bad["pct"] = nil }
        }
    }
    private var reset: some View {
        Labeled(title: p.reset) {
            VStack(alignment: .leading, spacing: 10) {
                Seg(list: p.cycles.map { Seg.One(id: $0.id, name: $0.name) }, at: f.cycle) { f.cycle = $0; bad["reset"] = nil }
                if f.cycle == "week" { HStack(spacing: 6) { ForEach(p.days) { d in day(d) } } }
                else {
                    Menu { Picker(p.pickDay, selection: $f.day) { ForEach(1...31, id: \.self) { Text("每個月 \($0) 號").tag($0) } } } label: {
                        HStack { Text(f.day > 0 ? "每個月 \(f.day) 號" : p.pickDay).font(.body); Spacer(); Image(systemName: "chevron.up.chevron.down").font(.system(size: 13, weight: .semibold)) }
                            .padding(.horizontal, 15).frame(minHeight: 50).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }.contentShape(Rectangle())
                    }
                    .tint(.ink).onChange(of: f.day) { bad["reset"] = nil }
                }
                if let why = bad["reset"] { Label(why, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) } else { Text(p.resetHint).font(.note).foregroundStyle(Color.ink2) }
                if !p.fast.isEmpty { Text(p.fast).font(.note).foregroundStyle(Color.ink2).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }
            }
        }
    }
    private func day(_ d: UseLookSheet.Day) -> some View {
        let on = f.days == d.d, shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        return Button { f.days = d.d; bad["reset"] = nil } label: {
            VStack(spacing: 3) { Text(d.name).font(.caption2.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7); Text("\(d.day)").font(.fat(19)) }.foregroundStyle(on ? Color.paper : .ink).frame(maxWidth: .infinity, minHeight: 58).background { shape.fill(on ? Color.ink : .shelf) }.contentShape(shape)
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
    private func save(_ reader: ScrollViewProxy) {
        Task {
            guard let r = await shell.act("useSave", ["ai": .str(p.id), "form": .dict(args)], as: Kept.self) else { return }
            if r.why.isEmpty { dismiss() } else { withAnimation(.slap) { bad[r.at] = r.why; reader.scrollTo(r.at, anchor: .center) } }
        }
    }
}
