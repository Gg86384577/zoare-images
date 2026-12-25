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
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
        .asks($drop, role: .destructive) { erase() }
    }

    private func page(_ it: FormulaEdit.It) -> some View {
        Framed(title: it.isNew ? "新增公式" : "編輯公式", page: "pink", jump: $jump) { past in
            Text(it.isNew ? "新增公式" : "編輯公式").font(.ming(35, .largeTitle)).headline(past)
            FieldBox(label: "公式名稱", place: "例：基本款、預購薄利", text: Binding(get: { name ?? it.name }, set: { name = $0; if bad?.field == "name" { bad = nil } }), hint: "最多 12 個字，自己看得懂就好。", bad: bad?.field == "name" ? bad?.text : nil, max: 12, back: .paper).focused($typing).submitLabel(.done).padding(.top, 16).id("name")
        } bar: { live(it) } rest: {
            VStack(alignment: .leading, spacing: 16) {
                Text("怎麼算").font(.ming(23)).accessibilityAddTraits(.isHeader)
                HStack(alignment: .top, spacing: 10) { ForEach(it.modes) { m in ModeCard(m: m, on: m.id == it.mode) { pick(m.id, it) } } }.fixedSize(horizontal: false, vertical: true).sensoryFeedback(.selection, trigger: it.mode)
                Dial(it: it, bad: bad?.field == "value" ? bad?.text : nil) { v in value = v; vals[it.mode] = .num(v); if bad?.field == "value" { bad = nil } }.padding(.top, 4)
            }
            .id("value")
            Part(title: "尾數怎麼收") {
                Flow(gap: 8) { ForEach(it.rounds) { r in Chip(text: r.name, icon: nil, on: r.id == it.round) { round = r.id } } }
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text("例").font(.note).foregroundStyle(Color.ink2); Text(it.from).font(.subheadline).monospacedDigit(); Image(systemName: "arrow.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink2); Price(n: it.to, size: 24) }.accessibilityElement(children: .combine)
                Hair()
                HStack(spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text("每個至少賺").font(.subheadline.weight(.bold)); Text("照算法賺不到這個數就補上，NT$0 是不設定。").font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); NumStep(value: it.minProfit, step: 10, max: 500, text: nt(Int(it.minProfit)), label: "每個至少賺") { least = $0 } }
            }
            Part(title: "算給你看", sub: "拿三個真的商品，照現在的公式算") {
                if it.tries.isEmpty { Box(pad: 14) { Text("現在沒有可以試算的商品，公式一樣可以先存。").font(.note) } }
                VStack(spacing: 0) { ForEach(Array(it.tries.enumerated()), id: \.element.id) { i, t in if i > 0 { Hair() }; sample(t) } }
                Text("在有手續費的平台賣，會再把手續費補上去，利潤不會被吃掉。").font(.note).foregroundStyle(Color.ink2)
            }
            if !it.isNew { ending(it) }
        }
        .dock {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 2) { Text(it.isNew ? "新的公式" : "改成").font(.tiny).foregroundStyle(Color.ink2); Text(it.text).font(.note.weight(.bold)).lineLimit(2).contentTransition(.numericText()) }.accessibilityElement(children: .combine)
                Spacer(minLength: 0)
                Button("儲存公式") { save(it) }.buttonStyle(ZoButton(kind: .ink, tall: true)).fixedSize()
            }
            .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
        }
        .animation(.glide, value: it)
    }

    /// 黏在最上面：公式一句話＋一個真的商品算出來的樣子
    @ViewBuilder private func live(_ it: FormulaEdit.It) -> some View {
        if let l = it.live {
            HStack(spacing: 12) {
                Pic(shot: l.shot, size: 56).frame(width: 56, height: 56).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) { Text(it.text).font(.note.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8); Text(l.cost).font(.tiny).foregroundStyle(Color.ink2); GainChip(g: l.gain) }
                Spacer(minLength: 0)
                Price(n: l.price, size: 30).fixedSize()
            }
            .frame(minHeight: 72).accessibilityElement(children: .combine)
        } else { Text(it.text).font(.subheadline.weight(.bold)).frame(minHeight: 44) }
    }
    private func sample(_ t: FormulaEdit.Try) -> some View {
        HStack(alignment: .top, spacing: 14) {
            Pic(shot: t.shot, size: 64).frame(width: 64, height: 64).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(t.size).font(.tiny.weight(.bold)); Text(t.name).font(.note).foregroundStyle(Color.ink2).lineLimit(1) }
                HStack(alignment: .center, spacing: 10) { Price(n: t.price, size: 28); GainChip(g: t.gain) }
                Text(t.text).font(.tiny).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                if let w = t.warn { Text(w).font(.tiny.weight(.bold)).foregroundStyle(Color.stamp) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 15).accessibilityElement(children: .combine)
    }
    private func ending(_ it: FormulaEdit.It) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let u = it.using { Text(u).font(.note).foregroundStyle(Color.ink2) }
            if it.only { Text("至少要留一個公式，所以這個不能刪。").font(.note).foregroundStyle(Color.ink2) }
            if let d = it.drop { Button { drop = d } label: { Label("刪掉這個公式", systemImage: "trash").font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
        }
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
            VStack(alignment: .leading, spacing: 6) {
                HStack { OpMark(mode: m.id).frame(width: 26, height: 26); Spacer(); if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).transition(.scale.combined(with: .opacity)) } }
                Spacer(minLength: 2)
                Text(m.name).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8)
                Text(m.text).font(.tiny).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            }
            .padding(12).frame(maxWidth: .infinity, minHeight: 122, maxHeight: .infinity, alignment: .topLeading)
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }.contentShape(Rectangle())
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 算法的記號：跟價格的數字同一種畫法，一筆粗、一筆細
struct OpMark: View {
    let mode: String
    var body: some View {
        if mode == "margin" { Text("%").font(.fat(28)).fixedSize() }
        else { GeometryReader { g in let s = g.size.width; ZStack { Rectangle().frame(width: s * 0.24, height: s); Rectangle().frame(width: s, height: Swift.max(1.6, s * 0.07)) }.frame(width: s, height: s) }.rotationEffect(.degrees(mode == "times" ? 45 : 0)) }
    }
}

/// 調數字：左減右加，中間大大的數字，下面一條拉桿
private struct Dial: View {
    let it: FormulaEdit.It
    let bad: String?
    let set: (Double) -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(it.label).font(.subheadline.weight(.bold)).accessibilityHidden(true)
            VStack(spacing: 6) {
                HStack(spacing: 0) {
                    step("minus", it.value > it.min, -it.step, "減少"); big.frame(maxWidth: .infinity); step("plus", it.value < it.max, it.step, "增加")
                }
                .frame(height: 76)
                Slider(value: Binding(get: { it.value }, set: { to($0) }), in: it.min...it.max, step: it.step).tint(.ink).accessibilityLabel(it.label).accessibilityValue(words)
                GeometryReader { g in ForEach(it.marks, id: \.self) { v in Text(it.mode == "margin" ? "\(short(v))%" : it.mode == "plus" ? comma(Int(v)) : short(v)).font(.slim(12)).foregroundStyle(Color.ink2).fixedSize().position(x: 14 + (g.size.width - 28) * (v - it.min) / (it.max - it.min), y: 8) } }.frame(height: 18).accessibilityHidden(true)
            }
            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 14).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(Color.stamp, lineWidth: bad == nil ? 0 : 2) }
            if let bad { Label(bad, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) } else { Text(it.say).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
        }
        .sensoryFeedback(.selection, trigger: it.value)
    }
    private var words: String { it.mode == "times" ? "\(short(it.value)) 倍" : it.mode == "plus" ? nt(Int(it.value)) : "\(short(it.value))%" }
    private var big: some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            if it.mode == "plus" { Text("NT$").font(.slim(20)) }
            Text(it.mode == "plus" ? comma(Int(it.value)) : "\(short(it.value))\(it.mode == "margin" ? "%" : "")").font(.fat(52)).contentTransition(.numericText(value: it.value))
            if it.mode == "times" { Text("倍").font(.ming(19)) }
        }
        .lineLimit(1).minimumScaleFactor(0.7).animation(.slap, value: it.value).accessibilityHidden(true)
    }
    private func to(_ v: Double) { let n = (Swift.min(it.max, Swift.max(it.min, v)) * 100).rounded() / 100; if n != it.value { set(n) } }
    private func step(_ icon: String, _ on: Bool, _ by: Double, _ say: String) -> some View {
        Button { to(it.value + by) } label: { Image(systemName: icon).font(.system(size: 19, weight: .bold)).frame(width: 52, height: 52).background { Circle().fill(Color.paper) }.contentShape(Circle()) }
            .buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.35).accessibilityLabel("\(it.label)\(say)")
    }
}
