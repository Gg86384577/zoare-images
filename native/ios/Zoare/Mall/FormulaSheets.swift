import SwiftUI

// 公式的三張面板：售價怎麼算的、選一個公式、改平台手續費

/// 售價怎麼算的：一步一步，最後賺多少。change＝可以換這種貨源的公式（已經上架的到那個商品裡換）
struct HowSheet: View {
    let id: String, platform: String
    var change: ((String) -> Void)?
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("how", ["id": .str(id), "platform": .str(platform)]) { (m: HowTo) in
            Sheet(title: "售價怎麼算的") { if let it = m.it { inside(it) } }
        }
    }
    @ViewBuilder private func inside(_ it: HowTo.It) -> some View {
        HStack(spacing: 14) {
            Thumb(shot: it.shot)
            VStack(alignment: .leading, spacing: 7) { Text(it.name).font(.subheadline.weight(.bold)).lineLimit(2); HStack(spacing: 6) { Badge(mark: it.tag); if let f = it.from { Badge(mark: Mark(k: "", t: f)) } } }
        }
        if let l = it.lead { rich(l).font(.note).foregroundStyle(Color.ink2) }
        VStack(spacing: 0) {
            ForEach(Array(it.steps.enumerated()), id: \.offset) { i, s in
                let last = i == it.steps.count - 1
                HStack(alignment: .center, spacing: 12) {
                    Num(n: i + 1, size: 28, on: last)
                    (Text(s.text) + Text(s.more).foregroundStyle(Color.ink2)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 4)
                    if !s.n.isEmpty { Text(s.n).font(.fat(last ? 28 : 21)) }
                }
                .padding(.vertical, 9).accessibilityElement(children: .combine)
                if !last { Hair() }
            }
        }
        Box {
            VStack(spacing: 0) {
                ForEach(it.rows, id: \.k) { KV(k: $0.k, v: $0.v) }
                Hair(color: .hair2).padding(.vertical, 8)
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) { Text(it.sum).font(.ming(18, .headline)); Text(it.less).font(.caption).foregroundStyle(Color.ink2) }; Spacer(minLength: 0)
                    if let p = it.pct { Text(p).font(.note.weight(.bold)) }
                    if let n = it.profit { Price(n: n, size: 34) } else { Text("沒填進貨價").font(.note).foregroundStyle(Color.ink2) }
                }
                .accessibilityElement(children: .combine)
            }
        }
        if let w = it.warn { Box(fill: shell.theme[it.bad ? "pink" : "lemon"].soft, pad: 14) { Label(w, systemImage: "exclamationmark.triangle").font(.note.weight(.semibold)) } }
        if let r = it.retail { Text(r).font(.note).foregroundStyle(Color.ink2) }
        HStack(spacing: 10) {
            if let change, let s = it.source { Button { change(s) } label: { Label("換公式", systemImage: "arrow.left.arrow.right") }.buttonStyle(ZoButton(kind: .ghost, tall: true, wide: true)) }
            Button("知道了") { dismiss() }.buttonStyle(.inkTall)
        }
    }
}

/// 選一個公式。source＝這種貨源以後都用它；listing＝只改這一款
struct PickSheet: View {
    var source = "", listing = "", cost = 0
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("formulaPick", ["source": .str(source), "listing": .str(listing), "cost": .int(cost)]) { (m: FormulaPick) in
            Sheet(title: m.title) {
                Text(m.note).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 10) { ForEach(m.rows) { r in let on = r.id == m.at; FormulaLine(r: r, on: on) { pick(r, on) } } }
                Button { dismiss(); later { shell.go("formula", ["id": "new"]) } } label: { Label("新增一個公式", systemImage: "plus") }.buttonStyle(.softWide)
            }
        }
    }
    private func pick(_ r: FormulaPick.Row, _ on: Bool) {
        dismiss()
        guard !on else { return }
        Task { if let s = await shell.act(listing.isEmpty ? "sourceFormula" : "listingFormula", listing.isEmpty ? ["source": .str(source), "formula": .str(r.id)] : ["listing": .str(listing), "formula": .str(r.id)], as: Said.self) { shell.say(s.text, icon: "calc") } }
    }
}
/// 選公式的一列：套上去會賣多少、賺多少
struct FormulaLine: View {
    let r: FormulaPick.Row, on: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 13) {
                OpBox(op: r.op)
                VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.subheadline.weight(.bold)); Text(r.text).font(.tiny).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 2) { Price(n: r.price, size: 24); Text(r.gain).font(.tiny).foregroundStyle(Color.ink2) }
            }
            .padding(13).overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }.contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 先把面板收起來，再去別頁（一起動的話，面板會卡在半路）
@MainActor func later(_ run: @escaping @MainActor () -> Void) { Task { try? await Task.sleep(for: .milliseconds(380)); run() } }

/// 公式的記號：「×1.4」「+60」「30%」
struct OpBox: View {
    let op: String
    var fill = Color.shelf
    var body: some View { Text(op).leaded(.fat, Room.slim ? 17 : 19, 19).lineLimit(1).padding(.horizontal, 9).frame(minWidth: Room.slim ? 48 : 54, minHeight: 44).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(fill) }.fixedSize().accessibilityHidden(true) }
}

/// 改一個平台的手續費
struct PlatSheet: View {
    let id: String
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    @State private var pct: Double?
    @State private var fix: Double?
    @State private var on: Bool?
    var body: some View {
        var args: Args = ["id": .str(id)]
        if let pct { args["feePct"] = .num(pct) }
        if let fix { args["feeFix"] = .num(fix) }
        return Load("platform", args) { (m: PlatEdit) in
            Sheet(title: "\(m.it?.plat.name ?? "平台")的手續費", stay: pct != nil || fix != nil || on != nil) { if let it = m.it { inside(it) } }
        }
    }
    @ViewBuilder private func inside(_ it: PlatEdit.It) -> some View {
        HStack(spacing: 14) { PlatDot(p: it.plat, side: 44); VStack(alignment: .leading, spacing: 2) { Text(it.plat.name).font(.subheadline.weight(.bold)); Text("在這個平台賣的商品，售價會把手續費補回去。").font(.note).foregroundStyle(Color.ink2) } }
        VStack(spacing: 0) {
            line("成交手續費", "每筆收售價的幾 %") { NumStep(value: it.feePct, step: 0.5, max: 60, text: "\(short(it.feePct))%", label: "成交手續費") { pct = $0 } }
            Hair()
            line("固定費用", "每筆固定再收多少") { NumStep(value: it.feeFix, step: 5, max: 500, text: nt(Int(it.feeFix)), label: "固定費用") { fix = $0 } }
            Hair()
            line("我有在這個平台賣", "關掉就不會算它的售價和文案") { Toggle("我有在\(it.plat.name)賣", isOn: Binding(get: { on ?? it.plat.on }, set: { on = $0 })).labelsHidden().tint(.ink) }
        }
        Text(it.text).font(.note).fixedSize(horizontal: false, vertical: true).contentTransition(.numericText())
        Box(fill: shell.theme["lemon"].soft, pad: 14) { Text("手續費是你自己的數字。平台調整費率時要回來改，售價才會對。").font(.note) }
        HStack(spacing: 10) {
            Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, tall: true, wide: true))
            Button("存起來") { save(it) }.buttonStyle(.inkTall)
        }
    }
    private func line<V: View>(_ title: String, _ text: String, @ViewBuilder _ v: () -> V) -> some View {
        HStack(spacing: 12) { VStack(alignment: .leading, spacing: 2) { Text(title).font(.subheadline.weight(.semibold)); Text(text).font(.tiny).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); v() }.padding(.vertical, 12)
    }
    private func save(_ it: PlatEdit.It) {
        dismiss()
        Task { if let s = await shell.act("setPlat", ["id": .str(id), "feePct": .num(it.feePct), "feeFix": .num(it.feeFix), "on": .bool(on ?? it.plat.on)], as: Said.self) { shell.say(s.text) } }
    }
}
/// 12、12.5：沒有小數的就不寫 .0
func short(_ v: Double) -> String { v == v.rounded() ? String(Int(v)) : String(format: "%g", (v * 100).rounded() / 100) }

/// 一個數字的加減：手續費、運費、每個至少賺
struct NumStep: View {
    let value: Double, step: Double
    var min: Double = 0
    let max: Double, text: String, label: String
    var back = Color.shelf
    let change: (Double) -> Void
    var body: some View {
        HStack(spacing: 0) {
            side("minus", value > min, "減少") { set(value - step) }
            Text(text).font(.subheadline.weight(.bold)).monospacedDigit().contentTransition(.numericText(value: value)).lineLimit(1).minimumScaleFactor(0.7).frame(minWidth: 58)
            side("plus", value < max, "增加") { set(value + step) }
        }
        .background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(back) }.fixedSize().animation(.slap, value: value).sensoryFeedback(.selection, trigger: value)
        .accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityValue(text).accessibilityAdjustableAction { d in if d == .increment { set(value + step) } else if d == .decrement { set(value - step) } }
    }
    private func set(_ v: Double) { let n = (Swift.min(max, Swift.max(min, v)) * 100).rounded() / 100; if n != value { change(n) } }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View { Button(action: run) { Image(systemName: icon).font(.system(size: 14, weight: .bold)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel("\(label)\(say)") }
}
