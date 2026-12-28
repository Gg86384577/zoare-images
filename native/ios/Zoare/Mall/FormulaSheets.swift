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
            Sheet(title: "售價怎麼算的") { if let it = m.it { inside(it) } } foot: {
                if let change, let s = m.it?.source { Button { change(s) } label: { Label("換公式", systemImage: "arrow.left.arrow.right") }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                Button("知道了") { dismiss() }.buttonStyle(ZoButton(kind: .ink, wide: true))
            }
        }
    }
    @ViewBuilder private func inside(_ it: HowTo.It) -> some View {
        HStack(spacing: 12) {
            Thumb(shot: it.shot, side: 76)
            VStack(alignment: .leading, spacing: 6) { Text(it.name).leaded(14, 19.6, .bold).lineLimit(2); Flow(gap: 6, line: 4, middle: true) { Badge(mark: it.tag); if let f = it.from { Badge(mark: Mark(k: "", t: f)) } } }
            Spacer(minLength: 0)
        }
        if let l = it.lead { rich(l).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }
        MathRows(rows: it.steps.map { .init(text: $0.text, more: $0.more, n: $0.n) })
        VStack(spacing: 0) {
            ForEach(it.rows, id: \.k) { r in HStack(spacing: 12) { Text(r.k).leaded(13, 20.15); Spacer(minLength: 0); Text(r.v).leaded(15, 23.25, .semibold).monospacedDigit() }.padding(.vertical, 6).accessibilityElement(children: .combine) }
            Rectangle().fill(Color.dark).frame(height: 1).padding(.top, 8).padding(.bottom, 16)
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 3) { Word17(text: it.sum, tall: 20.4); Text(it.less).leaded(13, 18.85).foregroundStyle(Color.ink3) }; Spacer(minLength: 0)
                if let p = it.pct { Text(p).leaded(12, 16.2, .bold).padding(.horizontal, 8).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.ink.opacity(0.055)) } }
                if let n = it.profit { Yen(n, 34 * Yen.k(n)) } else { Text("沒填進貨價").remark() }
            }
            .accessibilityElement(children: .combine)
        }
        if let w = it.warn { NoteBox(text: w, icon: "exclamationmark.triangle", fill: shell.theme[it.bad ? "alt" : "lemon"].soft, bold: false) }
        if let r = it.retail { Text(r).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }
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
                Clean(m.note).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 8) { ForEach(m.rows) { r in let on = r.id == m.at; FormulaLine(r: r, on: on) { pick(r, on) } } }
                Button { dismiss(); later { shell.go("formula", ["id": "new"]) } } label: { IconLink(icon: "plus", text: "新增一個公式").frame(maxWidth: .infinity) }.buttonStyle(.card)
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
            HStack(spacing: Room.slim ? 9 : 12) {
                OpBox(op: r.op)
                VStack(alignment: .leading, spacing: 2) { Text(r.name).leaded(14, 19.6, .bold); Text(r.text).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                VStack(alignment: .trailing, spacing: 6) { Yen(r.price, 24 * Yen.k(r.price)); Text(r.gain).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3).monospacedDigit() }.fixedSize()
            }
            .padding(.vertical, 13).padding(.leading, Room.slim ? 11 : 14).padding(.trailing, Room.slim ? 36 : 40).frame(minHeight: 70).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
            .overlay(alignment: .trailing) { if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).padding(.trailing, 12) } }.contentShape(Rectangle())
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
            Sheet(title: "\(m.it?.plat.name ?? "平台")的手續費", stay: pct != nil || fix != nil || on != nil) { if let it = m.it { inside(it) } } foot: {
                Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                Button("存起來") { if let it = m.it { save(it) } }.buttonStyle(ZoButton(kind: .ink, wide: true))
            }
        }
    }
    @ViewBuilder private func inside(_ it: PlatEdit.It) -> some View {
        HStack(spacing: 12) { PlatDot(p: it.plat, side: 44); VStack(alignment: .leading, spacing: 0) { Text(it.plat.name).leaded(14, 19.6, .bold); Text("在這個平台賣的商品，售價會把手續費補回去。").leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) } }
        VStack(spacing: 0) {
            line("成交手續費", "每筆收售價的幾 %") { NumStep(value: it.feePct, step: 0.5, max: 60, text: "\(short(it.feePct))%", label: "成交手續費") { pct = $0 } }
            Hair(color: .ink.opacity(0.12))
            line("固定費用", "每筆固定再收多少") { NumStep(value: it.feeFix, step: 5, max: 500, text: nt(Int(it.feeFix)), label: "固定費用") { fix = $0 } }
            Hair(color: .ink.opacity(0.12))
            line("我有在這個平台賣", "關掉就不會算它的售價和文案") { Toggle("我有在\(it.plat.name)賣", isOn: Binding(get: { on ?? it.plat.on }, set: { on = $0 })).labelsHidden().tint(.ink) }
        }
        Text(it.text).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true).contentTransition(.numericText())
        NoteBox(text: "手續費是你自己的數字。平台調整費率時要回來改，售價才會對。", icon: "info.circle", fill: shell.theme["lemon"].soft, bold: false)
    }
    private func line<V: View>(_ title: String, _ text: String, @ViewBuilder _ v: () -> V) -> some View {
        HStack(spacing: 8) { VStack(alignment: .leading, spacing: 0) { Text(title).leaded(14, 19.6, .bold); Text(text).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) }; Spacer(minLength: 0); v() }.padding(.vertical, 10).frame(minHeight: 67)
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
    var back = Color.shelf, wide: CGFloat = 60          // wide＝中間的數字最少留多寬
    let change: (Double) -> Void
    var body: some View {
        HStack(spacing: 0) {
            side("minus", value > min, "減少") { set(value - step) }
            Text(text).leaded(.fat, 19, 19).contentTransition(.numericText(value: value)).lineLimit(1).minimumScaleFactor(0.7).frame(minWidth: wide)
            side("plus", value < max, "增加") { set(value + step) }
        }
        .background { Capsule().fill(back) }.fixedSize().animation(.slap, value: value).sensoryFeedback(.selection, trigger: value)
        .accessibilityElement(children: .ignore).accessibilityLabel(label).accessibilityValue(text).accessibilityAdjustableAction { d in if d == .increment { set(value + step) } else if d == .decrement { set(value - step) } }
    }
    private func set(_ v: Double) { let n = (Swift.min(max, Swift.max(min, v)) * 100).rounded() / 100; if n != value { change(n) } }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View { Button(action: run) { Image(systemName: icon).font(.system(size: 15, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel("\(label)\(say)") }
}
