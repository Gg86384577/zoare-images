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
                Nameplate(text: "開一家\n自己的商城").headline(past)
                Clean(glue("叫過的貨點一下就上架，售價照你的公式算。")).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true)
            }
        } rest: {
            VStack(alignment: .leading, spacing: 26) {
                if let away {
                    Box { VStack(alignment: .leading, spacing: 12) {
                        HStack(alignment: .top, spacing: 12) { Coin(icon: "storefront", page: "lemon"); VStack(alignment: .leading, spacing: 4) { Text(away.title).leaded(14, 19.6, .bold); Text(away.text).remark() }.fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }
                        BringHere(text: away.go)
                    } }
                }
                Rail(at: step, names: m.steps, size: 12, back: .track, dim: .ink2).id("steps")
                Group {
                    switch step {
                    case 1: naming(m)
                    case 2: LookStep(name: name, preset: $preset, color: $color, colors: m.colors)
                    default: selling(m)
                    }
                }
                .transition(.asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .opacity))
                if let k = m.kept { NoteLine(icon: "bag", page: "lemon", title: k.title, text: k.text) { held = k.held } }
                if m.demo { Button { Task { await shell.act("demoMall") } } label: { IconLink(icon: "eye", text: "先看示範商城（虛構的店）") }.buttonStyle(.card).padding(.top, 26) }
            }
            .padding(.top, -14)
        }
        .dock(float: true) { FloatOne { foot(m) } }
    }
    private func go(_ to: Int) { typing = false; withAnimation(.glide) { step = to }; jump = "steps" }
    private func next() { if name.trimmingCharacters(in: .whitespaces).isEmpty { bad = "先幫你的商城取個名字"; typing = true } else { go(2) } }

    @ViewBuilder private func foot(_ m: MallStart) -> some View {
        HStack(spacing: 8) {
            if step > 1 { Button("上一步") { go(step - 1) }.buttonStyle(ZoButton(kind: .ghost, tall: true, edge: 14)).fixedSize() }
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
        VStack(alignment: .leading, spacing: 20) {
            ask("售價怎麼算？", "先選一個公式。之後每種貨源、每個商品都能再改。")
            VStack(spacing: 8) { ForEach(m.formulas) { f in FormulaRow(op: f.op, name: f.name, text: f.text, on: f.id == m.formula) { formula = f.id } } }.sensoryFeedback(.selection, trigger: m.formula)
            if let x = m.sample {
                Box(pad: 18) { HStack(spacing: 16) {
                    Pic(shot: x.shot, size: 88).frame(width: 88, height: 88)
                    VStack(alignment: .leading, spacing: 8) {
                        Text("試算：\(x.name)").leaded(13, 18.85).lineLimit(2)
                        Yen(x.price, 36 * Yen.k(x.price))
                        HStack(spacing: 8) { GainChip(g: x.gain, back: .paper); Text(x.cost).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }.lineLimit(1).minimumScaleFactor(0.8)
                    }
                    Spacer(minLength: 0)
                } }
            }
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) { Word17(text: "在哪些平台賣？").accessibilityAddTraits(.isHeader); Text(noPlat ? "至少選一個平台" : "可以多選。有手續費的，售價會自動補回去。").leaded(13, 18.85, noPlat ? .bold : .medium).foregroundStyle(noPlat ? Color.stamp : .ink2) }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) { ForEach(m.plats) { p in PlatPick(p: p) { flip(p.id, m.plats) } } }
            }
            .padding(.top, 16)
        }
    }
    private func ask(_ title: String, _ text: String) -> some View { VStack(alignment: .leading, spacing: 4) { Text(title).topic().accessibilityAddTraits(.isHeader); Text(text).remark().fixedSize(horizontal: false, vertical: true) } }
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
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 4) { Text("你的店要長什麼樣子？").topic().accessibilityAddTraits(.isHeader); Text("左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。").remark().fixedSize(horizontal: false, vertical: true) }
            Load("looks", ["from": "new", "name": .str(name), "preset": .str(preset), "color": .str(color)]) { (l: Looks) in
                VStack(alignment: .leading, spacing: 44) {
                    LookRow(looks: l) { preset = $0; color = "" }
                    VStack(alignment: .leading, spacing: 12) { Word17(text: "換成自己的顏色").accessibilityAddTraits(.isHeader); ColorPick(list: colors, at: l.color) { color = $0 } }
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
            HStack(spacing: Room.slim ? 9 : 12) {
                OpBox(op: op)
                VStack(alignment: .leading, spacing: 2) { Text(name).leaded(14, 19.6, .bold); Text(text).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).opacity(on ? 1 : 0).scaleEffect(on ? 1 : 0.4)
            }
            .padding(.horizontal, 14).padding(.vertical, 13).frame(minHeight: 70).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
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
                PlatDot(p: p, side: 24)
                VStack(alignment: .leading, spacing: 0) { Text(p.name).leaded(14, 19.6, .bold).lineLimit(1).minimumScaleFactor(0.8); Text(p.fee).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).lineLimit(1) }
                Spacer(minLength: 0)
                Image(systemName: p.on ? "checkmark.circle.fill" : "circle").font(.system(size: 18, weight: p.on ? .regular : .light)).foregroundStyle(p.on ? Color.ink : .hair2).frame(width: 20, height: 20)
            }
            .padding(.horizontal, 10).padding(.vertical, 8).frame(minHeight: 60).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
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
                Nameplate(text: b.name).headline(past)
                Stamp(text: "開張", size: 20, turn: -5).padding(.top, 8)
            }
        } rest: {
            VStack(alignment: .leading, spacing: 20) {
                Intro(title: b.title, text: b.text)
                if !b.shots.isEmpty {
                    MiniRow(minis: b.shots.prefix(4).map { Mini(shot: $0, word: nil) }, side: 58, most: 4, rest: max(0, b.n - 4))
                    Button { close(); shell.go("library") } label: { HStack(spacing: 8) { Text("我要一款一款挑").leaded(15, 24, .semibold).underline(color: .hair2); Image(systemName: "chevron.right").font(.system(size: 14, weight: .medium)) }.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
                }
            }
            .padding(.top, -14)
        }
        .dock(float: true) { FloatOne { Button(b.go) { if b.n > 0 { all() } else { close() } }.buttonStyle(.inkTall).disabled(busy) } }
        .sensoryFeedback(.success, trigger: b.name)
    }
    private func all() { busy = true; Task { if let r = await shell.act("listAll", as: Said.self) { shell.say(r.text) }; busy = false; close() } }
}

/// 圖示放在字的後面（下一步 →）
struct TailLabel: LabelStyle { func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 8) { c.title; c.icon } } }
extension LabelStyle where Self == TailLabel { static var tail: TailLabel { .init() } }
