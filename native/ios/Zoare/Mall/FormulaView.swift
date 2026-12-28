import SwiftUI

/// 編輯公式：取名字 → 選算法 → 調數字 → 尾數怎麼收。結果那一列黏在最上面，每動一下就重算給你看；按「儲存公式」才真的存
struct FormulaView: View {
    let id: String
    @Environment(Shell.self) private var shell
    @State private var name: String?
    @State private var mode = ""
    @State private var value: Double?
    @State private var round = ""
    @State private var least: Double?
    @State private var vals: Args = [:]
    @State private var bad: (field: String, text: String)?
    @State private var jump: String?
    @State private var drop: Sure?
    @FocusState private var typing: Bool

    private var args: Args {
        var a: Args = ["id": .str(id), "mode": .str(mode), "round": .str(round), "vals": .dict(vals)]
        if let name { a["name"] = .str(name) }
        if let value { a["value"] = .num(value) }
        if let least { a["minProfit"] = .num(least) }
        return a
    }
    var body: some View {
        Load("formula", args) { (m: FormulaEdit) in
            if let it = m.it { page(it) }
            else { Trouble(icon: "plus.forwardslash.minus", text: "找不到這個公式\n可能已經刪掉了。回去看看現在有哪些公式。", label: "看我的公式") { shell.back() } }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
        .asks($drop, role: .destructive) { erase() }
    }

    private func page(_ it: FormulaEdit.It) -> some View {
        Framed(title: it.isNew ? "新增公式" : "編輯公式", page: "pink", jump: $jump, under: 18) { past in
            Huge(text: it.isNew ? "新增公式" : "編輯公式").headline(past)
            FieldBox(label: "公式名稱", place: "例：基本款、預購薄利", text: Binding(get: { name ?? it.name }, set: { name = $0; if bad?.field == "name" { bad = nil } }), hint: "最多 12 個字，自己看得懂就好。", bad: bad?.field == "name" ? bad?.text : nil, max: 12, back: .paper).focused($typing).submitLabel(.done).padding(.top, 14).id("name")
        } bar: { live(it) } rest: {
            VStack(alignment: .leading, spacing: 16) {
                Text("怎麼算").topic().accessibilityAddTraits(.isHeader)
                HStack(alignment: .top, spacing: 8) { ForEach(it.modes) { m in ModeCard(m: m, on: m.id == it.mode) { pick(m.id, it) } } }.fixedSize(horizontal: false, vertical: true).sensoryFeedback(.selection, trigger: it.mode)
                Dial(it: it, bad: bad?.field == "value" ? bad?.text : nil) { v in value = v; vals[it.mode] = .num(v); if bad?.field == "value" { bad = nil } }
            }
            .id("value")
            Part(title: "尾數怎麼收") {
                Flow(gap: 6, line: 0) { ForEach(it.rounds) { r in Chip(text: r.name, icon: nil, on: r.id == it.round) { round = r.id } } }.padding(.vertical, -5)
                HStack(spacing: 9) { Text("例").leaded(13, 18.85); Text(it.from).leaded(15, 23.25, .semibold).monospacedDigit(); Image(systemName: "arrow.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.ink2).frame(width: 16, height: 16); Yen(it.to, 24) }.frame(minHeight: 30).accessibilityElement(children: .combine)
                VStack(spacing: 16) {
                    Hair()
                    HStack(spacing: 12) { VStack(alignment: .leading, spacing: 0) { Text("每個至少賺").leaded(14, 19.6, .bold); Text("照算法賺不到這個數就補上，NT$0 是不設定。").remark().fixedSize(horizontal: false, vertical: true) }; Spacer(minLength: 0); NumStep(value: it.minProfit, step: 10, max: 500, text: nt(Int(it.minProfit)), label: "每個至少賺") { least = $0 } }
                }
            }
            Part(title: "算給你看", sub: "拿三個真的商品，照現在的公式算") {
                if it.tries.isEmpty { NoteBox(text: "現在沒有可以試算的商品，公式一樣可以先存。", icon: "info.circle", bold: false) }
                VStack(spacing: 0) { ForEach(it.tries) { t in Hair(); sample(t) } }
                Text("在有手續費的平台賣，會再把手續費補上去，利潤不會被吃掉。").remark().fixedSize(horizontal: false, vertical: true)
                if !it.isNew { ending(it) }
            }
        }
        .dock(float: true) {
            FloatBar {
                Text(it.isNew ? "新的公式" : "改成").leaded(12, 16.8, .semibold).foregroundStyle(Color.ink3)
                Text(it.text).leaded(13, 18.85, .bold).lineLimit(2).minimumScaleFactor(0.85).contentTransition(.numericText())
            } right: { Button("儲存公式") { save(it) }.buttonStyle(ZoButton(kind: .ink, tall: true, least: 158)).fixedSize() }
        }
        .animation(.glide, value: it)
    }

    /// 黏在最上面：公式一句話＋一個真的商品算出來的樣子
    @ViewBuilder private func live(_ it: FormulaEdit.It) -> some View {
        if let l = it.live {
            HStack(spacing: 12) {
                Thumb(shot: l.shot, side: 56).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) { Text(it.text).leaded(13, 18.85, .bold).lineLimit(1).minimumScaleFactor(0.8); Text(l.cost).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2); GainChip(g: l.gain).padding(.top, 3) }
                Spacer(minLength: 0)
                Yen(l.price, 30 * Yen.k(l.price)).fixedSize()
            }
            .frame(minHeight: 60).accessibilityElement(children: .combine)
        } else { Text(it.text).leaded(14, 19.6, .bold).frame(minHeight: 44) }
    }
    private func sample(_ t: FormulaEdit.Try) -> some View {
        let bits = t.text.components(separatedBy: "，")
        return HStack(alignment: .top, spacing: 16) {
            Thumb(shot: t.shot, side: 84).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 6) { Text(t.size).leaded(12, 16.2).padding(.horizontal, 8).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.shelf) }.fixedSize(); Text(t.name).leaded(14, 19.6, .bold).lineLimit(1) }
                HStack(spacing: 8) { Yen(t.price, 28 * Yen.k(t.price)); Spacer(minLength: 0); GainChip(g: t.gain) }
                Flow(gap: 0, line: 0) { ForEach(Array(bits.enumerated()), id: \.offset) { i, s in Text(i < bits.count - 1 ? s + "，" : s).remark().monospacedDigit() } }
                if let w = t.warn { Text(w).leaded(13, 18.85, .bold).foregroundStyle(Color.stamp).fixedSize(horizontal: false, vertical: true) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 18).accessibilityElement(children: .combine)
    }
    private func ending(_ it: FormulaEdit.It) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Hair().padding(.bottom, 8)
            if let u = it.using { Text(u).remark().fixedSize(horizontal: false, vertical: true) }
            if it.only { Text("至少要留一個公式，所以這個不能刪。").remark() }
            if let d = it.drop { Button { drop = d } label: { IconLink(icon: "trash", text: "刪掉這個公式").foregroundStyle(Color.stamp) }.buttonStyle(.card) }
        }
        .padding(.top, 4)
    }

    private func pick(_ m: String, _ it: FormulaEdit.It) {
        guard m != it.mode else { return }
        var v = vals
        v[it.mode] = .num(it.value)
        vals = v; mode = m; value = nil
    }
    private func save(_ it: FormulaEdit.It) {
        typing = false
        Task {
            guard let s = await shell.act("saveFormula", ["id": .str(id), "name": .str(it.name), "mode": .str(it.mode), "value": .num(it.value), "round": .str(it.round), "minProfit": .num(it.minProfit)], as: Saved.self) else { return }
            if s.ok { shell.back(); shell.say(s.text) } else { bad = (s.field, s.text); jump = s.field; if s.field == "name" { try? await Task.sleep(for: .milliseconds(420)); typing = true } }
        }
    }
    private func erase() { Task { if let s = await shell.act("dropFormula", ["id": .str(id)], as: Said.self) { shell.back(); shell.say(s.text, icon: "trash") } } }
}

/// 三種算法：× ＋ %
private struct ModeCard: View {
    let m: FormulaEdit.Mode, on: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            VStack(alignment: .leading, spacing: 3) {
                OpMark(mode: m.id).frame(width: 22, height: 22).padding(.bottom, 9)
                Text(m.name).leaded(14, 19.6, .bold).lineLimit(1).minimumScaleFactor(0.8)
                Text(m.text).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            .padding(EdgeInsets(top: 16, leading: 13, bottom: 12, trailing: 8)).frame(maxWidth: .infinity, minHeight: 116, maxHeight: .infinity, alignment: .topLeading)
            .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
            .overlay(alignment: .topTrailing) { if on { Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)).frame(width: 18, height: 18).padding(12).transition(.scale.combined(with: .opacity)) } }.contentShape(Rectangle())
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 算法的記號：跟價格的數字同一種畫法，一筆粗、一筆細
struct OpMark: View {
    let mode: String
    var body: some View {
        if mode == "margin" { Text("%").leaded(.fat, 28.6, 22.4).fixedSize() }
        else { GeometryReader { g in let s = g.size.width; ZStack { Rectangle().frame(width: s * 0.24, height: s); Rectangle().frame(width: s, height: Swift.max(1.6, s * 0.07)) }.frame(width: s, height: s) }.rotationEffect(.degrees(mode == "times" ? 45 : 0)) }
    }
}

/// 調數字：左減右加，中間大大的數字，下面一條拉桿
private struct Dial: View {
    let it: FormulaEdit.It
    let bad: String?
    let set: (Double) -> Void
    var body: some View {
        let most = Int(((it.max - it.min) / it.step).rounded())
        VStack(alignment: .leading, spacing: 6) {
            Text(it.label).leaded(14, 19.6, .bold).accessibilityHidden(true)
            VStack(spacing: 6) {
                HStack(spacing: 0) {
                    step("minus", it.value > it.min, -it.step, "減少"); big.frame(maxWidth: .infinity); step("plus", it.value < it.max, it.step, "增加")
                }
                .frame(height: 76)
                VStack(spacing: -6) {
                    Slide(at: Int(((it.value - it.min) / it.step).rounded()), most: most, name: it.label, say: words, full: true) { i in to(it.min + Double(i) * it.step) }
                    GeometryReader { g in ForEach(it.marks, id: \.self) { v in Text(it.mode == "margin" ? "\(short(v))%" : it.mode == "plus" ? comma(Int(v)) : short(v)).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).fixedSize().position(x: 13 + (g.size.width - 26) * (v - it.min) / (it.max - it.min), y: 8.4) } }.frame(height: 22).accessibilityHidden(true)
                }
            }
            .padding(.horizontal, 18).padding(.top, 16).padding(.bottom, 14).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            .overlay { RoundedRectangle(cornerRadius: Round.box, style: .continuous).strokeBorder(Color.stamp, lineWidth: bad == nil ? 0 : 2) }
            if let bad { Wrong(bad) } else { Text(it.say).remark().fixedSize(horizontal: false, vertical: true) }
        }
        .sensoryFeedback(.selection, trigger: it.value)
    }
    private var words: String { it.mode == "times" ? "\(short(it.value)) 倍" : it.mode == "plus" ? nt(Int(it.value)) : "\(short(it.value))%" }
    private var big: some View {
        Group {
            if it.mode == "plus" { Yen(Int(it.value), 52, sign: 14, gap: 4) }
            else {
                HStack(alignment: .bottom, spacing: 6) {
                    Text("\(short(it.value))\(it.mode == "margin" ? "%" : "")").leaded(.fat, 52, 41.6).contentTransition(.numericText(value: it.value))
                    if it.mode == "times" { Text("倍").leaded(17, 17, .bold) }
                }
            }
        }
        .lineLimit(1).minimumScaleFactor(0.7).animation(.slap, value: it.value).accessibilityHidden(true)
    }
    private func to(_ v: Double) { let n = (Swift.min(it.max, Swift.max(it.min, v)) * 100).rounded() / 100; if n != it.value { set(n) } }
    private func step(_ icon: String, _ on: Bool, _ by: Double, _ say: String) -> some View {
        Button { to(it.value + by) } label: { Image(systemName: icon).font(.system(size: 18, weight: .semibold)).frame(width: 52, height: 52).background { Circle().fill(Color.paper) }.contentShape(Circle()) }
            .buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.35).accessibilityLabel("\(it.label)\(say)")
    }
}
