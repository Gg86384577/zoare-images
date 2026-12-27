import SwiftUI

/// 開店三步：取店名 → 選樣子 → 怎麼賣。右上角的小店面跟著變：打字、換樣子，馬上看得到
struct StartView: View {
    let away: Away?
    @Binding var held: Held?
    let done: (Opened) -> Void
    @Environment(Shell.self) private var shell
    @State private var step = Launch.value("-step").flatMap(Int.init) ?? 1
    @State private var name = ""
    @State private var line = ""
    @State private var preset = ""
    @State private var color = ""
    @State private var formula = ""
    @State private var plats: [String]?
    @State private var bad: String?
    @State private var noPlat = false
    @State private var busy = false
    @State private var jump: String?
    @FocusState private var typing: Bool

    private var args: Args {
        var a: Args = ["name": .str(name), "preset": .str(preset), "color": .str(color), "formula": .str(formula)]
        if let plats { a["platforms"] = .list(plats.map { .str($0) }) }
        return a
    }
    var body: some View { Load("mallStart", args) { (m: MallStart) in frame(m) } }

    private func frame(_ m: MallStart) -> some View {
        Framed(title: "我的商城", page: "pink", jump: $jump) { past in
            HeadRow(face: m.face) {
                Text("開一家\n自己的商城").font(.ming(33, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.8).headline(past)
                Text("叫過的貨點一下就上架，售價照你的公式算。").font(.note).foregroundStyle(Color.ink2).lineSpacing(2).padding(.top, 4)
            }
        } rest: {
            VStack(alignment: .leading, spacing: 26) {
                if let away { Box { VStack(alignment: .leading, spacing: 14) { VStack(alignment: .leading, spacing: 4) { Text(away.title).font(.subheadline.weight(.bold)); Text(away.text).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true); BringHere(text: away.go) } } }
                StepBars(at: step, names: m.steps.enumerated().map { "\($0.offset + 1)　\($0.element)" }, back: .track).id("steps")
                Group {
                    switch step {
                    case 1: naming(m)
                    case 2: LookStep(name: name, preset: $preset, color: $color, colors: m.colors)
                    default: selling(m)
                    }
                }
                .transition(.asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .opacity))
                if let k = m.kept { NoteLine(icon: "bag", page: "lemon", title: k.title, text: k.text) { held = k.held } }
                if m.demo, step == 1 { Button { Task { await shell.act("demoMall") } } label: { Label("先看示範商城（虛構的店）", systemImage: "eye").font(.subheadline.weight(.bold)).underline().frame(minHeight: 44) }.buttonStyle(.card) }
            }
        }
        .dock { foot(m).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) }
    }
    private func go(_ to: Int) { typing = false; withAnimation(.glide) { step = to }; jump = "steps" }
    private func next() { if name.trimmingCharacters(in: .whitespaces).isEmpty { bad = "先幫你的商城取個名字"; typing = true } else { go(2) } }

    @ViewBuilder private func foot(_ m: MallStart) -> some View {
        HStack(spacing: 10) {
            if step > 1 { Button("上一步") { go(step - 1) }.buttonStyle(ZoButton(kind: .ghost, tall: true)) }
            Group {
                if step == 1 { Button(action: next) { Label("下一步：選樣子", systemImage: "arrow.right").labelStyle(.tail) } }
                else if step == 2 { Button { go(3) } label: { Label("下一步：怎麼賣", systemImage: "arrow.right").labelStyle(.tail) } }
                else { Button { open(m) } label: { Label("開店", systemImage: "storefront") }.disabled(busy) }
            }
            .buttonStyle(.inkTall)
        }
        .animation(.glide, value: step)
    }

    // MARK: 取店名

    private func naming(_ m: MallStart) -> some View {
        VStack(alignment: .leading, spacing: 20) {
            FieldBox(label: "店名", place: "例：小美選物", text: $name, hint: "最多 \(m.max.name) 個字，之後可以改。", bad: bad, max: m.max.name).focused($typing).submitLabel(.next).onSubmit(next).onChange(of: name) { bad = nil }
            FieldBox(label: "LINE ID（可以先不填）", place: "例：@mei123", text: $line, hint: "客人私訊、喊單用，會自動放進開團文案。", max: m.max.line, keys: .asciiCapable).textInputAutocapitalization(.never)
        }
    }

    // MARK: 怎麼賣

    private func selling(_ m: MallStart) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 4) { Text("售價怎麼算？").font(.ming(25, .title)).accessibilityAddTraits(.isHeader); Text("先選一個公式。之後每種貨源、每個商品都能再改。").font(.note).foregroundStyle(Color.ink2) }
            VStack(spacing: 10) { ForEach(m.formulas) { f in FormulaRow(op: f.op, name: f.name, text: f.text, on: f.id == m.formula) { formula = f.id } } }.sensoryFeedback(.selection, trigger: m.formula)
            if let x = m.sample {
                Box { HStack(spacing: 16) {
                    Pic(shot: x.shot, size: 88).frame(width: 88, height: 88)
                    VStack(alignment: .leading, spacing: 6) { Text("試算：\(x.name)").font(.note).lineLimit(1); Price(n: x.price, size: 36); HStack(spacing: 8) { GainChip(g: x.gain, back: .paper); Text(x.cost).font(.tiny).foregroundStyle(Color.ink2) } }
                    Spacer(minLength: 0)
                } }
            }
            VStack(alignment: .leading, spacing: 4) { Text("在哪些平台賣？").font(.ming(21, .title2)).accessibilityAddTraits(.isHeader); Text(noPlat ? "至少選一個平台" : "可以多選。有手續費的，售價會自動補回去。").font(noPlat ? .note.weight(.bold) : .note).foregroundStyle(noPlat ? Color.stamp : .ink2) }.padding(.top, 10)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) { ForEach(m.plats) { p in PlatPick(p: p) { flip(p.id, m.plats) } } }
        }
    }
    private func flip(_ id: String, _ all: [Plat]) { let on = all.filter(\.on).map(\.id); noPlat = false; plats = on.contains(id) ? on.filter { $0 != id } : on + [id] }
    private func open(_ m: MallStart) {
        guard !busy else { return }
        let on = m.plats.filter(\.on).map(\.id)
        guard !on.isEmpty else { withAnimation(.slap) { noPlat = true }; return }
        busy = true
        Task {
            let r = await shell.attempt("openShop", ["name": .str(name), "lineId": .str(line), "formula": .str(m.formula), "platforms": .list(on.map { .str($0) }), "preset": .str(preset), "color": .str(color)], as: Opened.self)
            busy = false
            if let b = r.ok { done(b) } else { shell.say(r.why ?? "沒有成功，請再試一次。", icon: "alert"); go(1) }
        }
    }
}

/// 選一個樣子，再挑顏色。每一格都是真的店面縮小
private struct LookStep: View {
    let name: String
    @Binding var preset: String
    @Binding var color: String
    let colors: [Theme.Choice]
    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 4) { Text("你的店要長什麼樣子？").font(.ming(25, .title)).accessibilityAddTraits(.isHeader); Text("左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。").font(.note).foregroundStyle(Color.ink2) }
            Load("looks", ["from": "new", "name": .str(name), "preset": .str(preset), "color": .str(color)]) { (l: Looks) in
                VStack(alignment: .leading, spacing: 26) {
                    LookRow(looks: l) { preset = $0; color = "" }
                    VStack(alignment: .leading, spacing: 14) { Text("換成自己的顏色").font(.ming(21, .title2)).accessibilityAddTraits(.isHeader); ColorPick(list: colors, at: l.color) { color = $0 } }
                }
            }
        }
    }
}

/// 公式的一列：左邊「×1.4」、中間名字和說明
struct FormulaRow: View {
    let op: String, name: String, text: String, on: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 14) {
                Text(op).font(.fat(19)).minimumScaleFactor(0.6).lineLimit(1).frame(width: 58, height: 46).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
                VStack(alignment: .leading, spacing: 3) { Text(name).font(.subheadline.weight(.bold)); Text(text).font(.tiny).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(on ? Color.ink : .hair2)
            }
            .padding(13).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 平台的一格：記號、名字、手續費，選了有黑框和勾
struct PlatPick: View {
    let p: Plat
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 9) {
                PlatDot(p: p, side: 28)
                VStack(alignment: .leading, spacing: 1) { Text(p.name).font(.subheadline.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8); Text(p.fee).font(.tiny).foregroundStyle(Color.ink2).lineLimit(1) }
                Spacer(minLength: 0)
                Image(systemName: p.on ? "checkmark.square.fill" : "square").font(.system(size: 19)).foregroundStyle(p.on ? Color.ink : .hair2)
            }
            .padding(.horizontal, 12).frame(minHeight: 60).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(p.on ? Color.ink : .hair2, lineWidth: p.on ? 2 : 1) }
        }
        .buttonStyle(.card).animation(.slap, value: p.on).accessibilityAddTraits(p.on ? .isSelected : [])
    }
}

/// 開張了：叫過的貨可以一次全部放上去
struct BornView: View {
    let b: Opened, face: Store?
    let close: () -> Void
    @Environment(Shell.self) private var shell
    @State private var busy = false
    var body: some View {
        Framed(title: "我的商城", page: "pink") { past in
            HeadRow(face: face) {
                Text(b.name).font(.ming(b.name.count > 6 ? 27 : 33, .largeTitle)).lineSpacing(3).headline(past)
                Stamp(text: "開張", size: 26, color: .stamp, turn: -5).padding(.top, 14)
            }
        } rest: {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) { Text(b.title).font(.ming(27, .title)).accessibilityAddTraits(.isHeader); Text(b.text).font(.body).foregroundStyle(Color.ink2).lineSpacing(4) }
                if !b.shots.isEmpty {
                    HStack(spacing: 8) { ForEach(Array(b.shots.prefix(4).enumerated()), id: \.offset) { _, s in Thumb(shot: s, side: 66) }; if b.n > 4 { Text("+\(b.n - 4)").font(.slim(17)).foregroundStyle(Color.ink2).padding(.leading, 2) } }.accessibilityHidden(true)
                    Button { close(); shell.go("library") } label: { GoText("我要一款一款挑").frame(minHeight: 44) }.buttonStyle(.card)
                }
            }
        }
        .dock { Button(b.go) { if b.n > 0 { all() } else { close() } }.buttonStyle(.inkTall).disabled(busy).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) }
        .sensoryFeedback(.success, trigger: b.name)
    }
    private func all() { busy = true; Task { if let r = await shell.act("listAll", as: Said.self) { shell.say(r.text) }; busy = false; close() } }
}

/// 圖示放在字的後面（下一步 →）
struct TailLabel: LabelStyle { func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 8) { c.title; c.icon } } }
extension LabelStyle where Self == TailLabel { static var tail: TailLabel { .init() } }
