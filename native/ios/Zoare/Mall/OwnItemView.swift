import SwiftUI

/// 加我自己的商品、改商品。最上面左邊是照片，右邊是客人會看到的商品卡，填什麼就跟著變；往下照「賣多少、賺多少、什麼時候寄、有幾件、分類和介紹、尺寸」一段一段填
struct OwnItemView: View {
    var id = ""
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("ownForm", ["id": .str(id)]) { (m: OwnForm) in
            if let it = m.it { OwnPage(it) }
            else { Trouble(icon: "shippingbox", text: "這個商品已經刪掉了", label: "看我自己的商品") { shell.swap(Route("library", ["zone": "own"])) } }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}

private struct OwnPage: View {
    let it: OwnForm.It
    @Environment(Shell.self) private var shell
    @State private var d: OwnForm.Draft
    @State private var spec: Typed
    @State private var pic: Snap
    @State private var first: Kept
    @State private var words = ["colors": "", "sizes": ""]           // 打了字還沒按「加上」的
    @State private var wrong: OwnSaved?
    @State private var ask: Sure?
    @State private var asking = Asking.leave
    @State private var picks = Launch.value("-open") == "pick"
    @State private var jump = Launch.value("-jump")
    @State private var busy = false
    @FocusState private var typing: String?

    private enum Snap: Equatable { case none, was(String), new(UIImage, String) }
    private enum Asking { case leave, drop }
    private struct Kept: Equatable { var d: OwnForm.Draft, spec: Typed, pic: Snap }

    init(_ it: OwnForm.It) {
        self.it = it
        let s = Typed(dims: it.draft.dims, cols: it.draft.cols, cells: it.draft.cells), p = it.pic.map { Snap.was($0) } ?? .none
        _d = State(initialValue: it.draft)
        _spec = State(initialValue: s)
        _pic = State(initialValue: p)
        _first = State(initialValue: Kept(d: it.draft, spec: s, pic: p))
    }

    private var dirty: Bool { Kept(d: d, spec: spec, pic: pic) != first || words.values.contains { !$0.isEmpty } }
    private var args: Args {
        let mine: Args = ["id": .str(d.id), "name": .str(d.name), "price": .str(d.price), "cost": .str(d.cost), "kind": .str(d.kind), "from": .str(d.from), "shipText": .str(d.shipText), "desc": .str(d.desc)]
        let more: Args = ["cat": .str(d.cat), "colors": .strings(d.colors), "sizes": .strings(d.sizes), "material": .str(d.material), "wear": .bool(d.wear), "stock": d.stock.map { JSON.int($0) } ?? .null]
        return spec.args.merging(mine) { _, b in b }.merging(more) { _, b in b }
    }

    var body: some View {
        Load("ownSay", args, first: it.say) { (s: OwnSay) in page(s) }
            .navigationBarBackButtonHidden(dirty)
            .toolbar { if dirty { ToolbarItem(placement: .topBarLeading) { Button { leave() } label: { Image(systemName: "chevron.left").fontWeight(.semibold) }.tint(.ink).accessibilityLabel("回上一頁") } } }
            .asks($ask, role: .destructive) { if asking == .leave { shell.back() } else { drop() } }
            .sheet(isPresented: $picks) { AskFormula(cost: Int(d.cost) ?? 0) { price in d.price = String(price) } }
    }

    private func page(_ s: OwnSay) -> some View {
        Framed(title: it.title, page: "pink", jump: $jump) { past in
            Text(it.title).font(.ming(34, .largeTitle)).headline(past)
            HStack(spacing: 18) { photo(s); card(s) }.padding(.top, 18)
            HStack(spacing: 14) {
                PhotoButton(kind: .item, label: pic == .none ? "選照片" : "換一張", back: Color.white.opacity(0.72)) { r in withAnimation(.slap) { pic = .new(r.seen, r.url) } }
                if pic != .none { UnderLink("不用照片") { let old = pic; withAnimation(.slap) { pic = .none }; shell.say("照片拿掉了", icon: "trash", action: "復原") { withAnimation(.slap) { pic = old } } } }
            }
            .padding(.top, 16)
            Text(it.note).font(.note).padding(.top, 8)
        } rest: {
            Part(title: "賣多少") {
                FieldBox(label: "商品名稱", place: "例：手縫毛線小熊", text: text(\.name, "name"), hint: "客人會看到的名字", bad: bad("name"), max: it.max.name).focused($typing, equals: "name").submitLabel(.done).id("name")
                Money(label: "售價", hint: "新台幣", bad: bad("price"), text: text(\.price, "price")).focused($typing, equals: "price").id("price")
            }
            Part(title: "賺多少", sub: "只有你看得到") { gain(s) }.id("gain")
            Part(title: "什麼時候寄") { ship(s) }.id("ship")
            Part(title: "有幾件") { stock }.id("stock")
            Part(title: "分類和介紹") { about(s) }.id("about")
            Part(title: "尺寸規格", sub: "可以不填") { size(s) }.id("size")
            if let sure = it.drop {
                Button { asking = .drop; ask = sure } label: { Label("刪掉這個商品", systemImage: "trash").frame(minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card).font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp).id("end")
            }
        }
        .doneKey($typing).onChange(of: typing) { was, _ in if let was, words[was] != nil { add(was) } }
        .dock { Button { save() } label: { Text(busy ? "正在存…" : it.save) }.buttonStyle(.inkTall).disabled(busy).padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8) }
    }

    // MARK: 照片和旁邊那張商品卡

    private func photo(_ s: OwnSay) -> some View {
        let round = RoundedRectangle(cornerRadius: 24, style: .continuous)
        return Color.white.opacity(0.6).overlay {
            switch pic {
            case .none: Pic(shot: s.tile, size: 160, shadow: false, fill: true)
            case .was(let ref): Pic(shot: Shot(src: ref, cut: false, r: 1, pg: "pink"), size: 160, shadow: false, fill: true)
            case .new(let im, _): Image(uiImage: im).resizable().scaledToFill()
            }
        }
        .frame(width: 148, height: 148).clipShape(round).accessibilityElement().accessibilityLabel(pic == .none ? "還沒有照片，先用畫的小卡" : "商品照片")
    }
    private func card(_ s: OwnSay) -> some View {
        let price = Int(d.price) ?? 0, name = d.name.trimmingCharacters(in: .whitespacesAndNewlines)
        return VStack(alignment: .leading, spacing: 5) {
            Badge(mark: s.tag)
            Price(n: price, size: 36).opacity(price > 0 ? 1 : 0.45)
            Text(name.isEmpty ? "商品名稱" : name).font(.subheadline.weight(.bold)).lineLimit(2).opacity(name.isEmpty ? 0.6 : 1)
            Text(s.when).font(.tiny).lineLimit(2)
            if !s.left.isEmpty { Text(s.left).font(.tiny.weight(.bold)) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).animation(.slap, value: price).accessibilityElement(children: .combine).accessibilityLabel("客人會看到的商品卡")
    }

    // MARK: 賺多少

    @ViewBuilder private func gain(_ s: OwnSay) -> some View {
        Box(pad: 18) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 3) { Text(s.gain.title).font(.ming(20, .title3)); Text(s.gain.sub).font(.note.weight(s.gain.bad ? .bold : .regular)).foregroundStyle(s.gain.bad ? Color.stamp : .ink2) }
                Spacer(minLength: 0)
                if let n = s.gain.n { Price(n: n, size: 36).transition(.scale(scale: 0.8).combined(with: .opacity)) }
            }
            .accessibilityElement(children: .combine)
        }
        .animation(.slap, value: s.gain)
        Money(label: "進貨價（可以不填）", hint: "材料費、別處進貨的價格都算", bad: bad("cost"), text: text(\.cost, "cost")).focused($typing, equals: "cost").id("cost")
        Button { typing = nil; picks = true } label: { Label("用公式算售價", systemImage: "function") }.buttonStyle(.soft).disabled(!s.canAsk)
    }

    // MARK: 什麼時候寄、有幾件

    @ViewBuilder private func ship(_ s: OwnSay) -> some View {
        Seg(list: [.init(id: "now", name: "現貨"), .init(id: "pre", name: "預購")], at: d.kind) { k in d.kind = k; d.shipText = (k == "pre" ? it.ships.pre : it.ships.now)[1] }
        named("從哪裡寄") { Flow(gap: 8) { ForEach(it.wheres) { w in Chip(text: w.name, icon: nil, on: d.from == w.id) { d.from = w.id } } } }
        VStack(alignment: .leading, spacing: 10) {
            FieldBox(label: "多久會寄出", place: "例：3 天內", text: $d.shipText, max: it.max.ship).focused($typing, equals: "shipText").submitLabel(.done)
            Flow(gap: 8) { ForEach(d.kind == "pre" ? it.ships.pre : it.ships.now, id: \.self) { t in Chip(text: t, icon: nil, on: d.shipText == t) { d.shipText = t } } }
            Text(s.ship).font(.note).foregroundStyle(Color.ink2)
        }
    }
    @ViewBuilder private var stock: some View {
        Toggle(isOn: Binding(get: { d.stock == nil }, set: { on in withAnimation(.slap) { d.stock = on ? nil : 1 } })) {
            VStack(alignment: .leading, spacing: 3) { Text("不限量").font(.subheadline.weight(.bold)); Text("關掉就能填幾件，賣完會自動顯示「已完售」").font(.note).foregroundStyle(Color.ink2) }
        }
        .tint(.ink).sensoryFeedback(.selection, trigger: d.stock == nil)
        if d.stock != nil { CountBox(n: Binding(get: { d.stock ?? 0 }, set: { d.stock = $0 }), most: it.max.qty).focused($typing, equals: "stock").transition(.move(edge: .top).combined(with: .opacity)) }
    }

    // MARK: 分類、介紹、顏色、尺寸

    @ViewBuilder private func about(_ s: OwnSay) -> some View {
        named("分類") { Flow(gap: 8) { ForEach(it.cats, id: \.self) { c in Chip(text: c, icon: nil, on: d.cat == c) { d.cat = c } } } }
        VStack(alignment: .leading, spacing: 10) {
            FieldBox(label: "介紹（可以不填）", place: "一行寫一個重點，例：手工縫的，高約 12 公分", text: $d.desc, hint: "前三行會放在商品頁和文案裡　\(d.desc.count)／\(it.max.desc)", max: it.max.desc, lines: 3).focused($typing, equals: "desc")
            if let w = s.warn { Label(w, systemImage: "exclamationmark.triangle").font(.note.weight(.bold)).foregroundStyle(Color.stamp).transition(.opacity) }
        }
        kinds("colors", "顏色", "例：奶茶、雪白", d.colors, s.colors)
        kinds("sizes", "尺寸", "例：S、M、L", d.sizes, s.sizes)
    }
    /// 打一個加一個，用頓號隔開可以一次加好幾個；加上的點一下就拿掉
    private func kinds(_ key: String, _ label: String, _ place: String, _ list: [String], _ hint: String) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(label).font(.subheadline.weight(.bold)).accessibilityHidden(true)
            if !list.isEmpty {
                Flow(gap: 8) {
                    ForEach(list, id: \.self) { w in
                        Button { withAnimation(.slap) { set(key, list.filter { $0 != w }) } } label: {
                            HStack(spacing: 7) { Text(w).lineLimit(1); Image(systemName: "xmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink2) }.font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 40)
                                .background { Capsule().fill(shell.theme["pink"].soft) }.frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).accessibilityLabel("拿掉\(w)").transition(.scale(scale: 0.6).combined(with: .opacity))
                    }
                }
            }
            HStack(spacing: 10) {
                TextField(place, text: Binding(get: { words[key] ?? "" }, set: { words[key] = $0 })).font(.body).focused($typing, equals: key).submitLabel(.done).onSubmit { add(key) }.autocorrectionDisabled().accessibilityLabel(label)
                    .padding(.horizontal, 15).padding(.vertical, 14).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }
                Button("加上") { add(key) }.buttonStyle(ZoButton(kind: .ghost, tall: false)).disabled((words[key] ?? "").isEmpty)
            }
            Text(hint).font(.note).foregroundStyle(Color.ink2)
        }
    }
    private func set(_ key: String, _ list: [String]) { if key == "colors" { d.colors = list } else { d.sizes = list } }
    private func add(_ key: String) {
        let typed = words[key] ?? ""
        guard !typed.isEmpty else { return }
        struct Now: Decodable { var list: [String] }
        Task {
            guard let r = await shell.act("ownWords", ["list": .strings(key == "colors" ? d.colors : d.sizes), "typed": .str(typed)], as: Now.self) else { return }
            withAnimation(.slap) { set(key, r.list); if words[key] == typed { words[key] = "" } }
        }
    }

    @ViewBuilder private func size(_ s: OwnSay) -> some View {
        VStack(alignment: .leading, spacing: 9) {
            Seg(list: [.init(id: "box", name: "一般商品"), .init(id: "wear", name: "衣服")], at: d.wear ? "wear" : "box") { k in withAnimation(.glide) { d.wear = k == "wear" } }
            if !s.keep.isEmpty { Text(s.keep).font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
        }
        SizeFields(wear: d.wear, sizes: d.sizes, typed: $spec)
        FieldBox(label: "材質", place: "例：棉、毛線", text: $d.material, hint: "客人會在店面和文案看到", max: it.max.material).focused($typing, equals: "material").submitLabel(.done)
    }

    // MARK: 小工具、存、刪、離開

    private func named<C: View>(_ label: String, @ViewBuilder _ c: () -> C) -> some View { VStack(alignment: .leading, spacing: 9) { Text(label).font(.subheadline.weight(.bold)); c() } }
    private func bad(_ key: String) -> String? { wrong?.field == key ? wrong?.text : nil }
    private func text(_ path: WritableKeyPath<OwnForm.Draft, String>, _ key: String) -> Binding<String> { Binding(get: { d[keyPath: path] }, set: { d[keyPath: path] = $0; if wrong?.field == key { wrong = nil } }) }

    private func save() {
        guard !busy else { return }
        busy = true
        typing = nil
        var a = args
        a["isNew"] = .bool(it.isNew)
        a["colorsTyped"] = .str(words["colors"] ?? "")
        a["sizesTyped"] = .str(words["sizes"] ?? "")
        switch pic { case .none: a["pic"] = ""; case .new(_, let url): a["pic"] = .str(url); case .was: a["pic"] = .null }
        Task {
            if let r = await shell.act("ownSave", a, as: OwnSaved.self) {
                if r.ok { shell.back() }
                else if r.field.isEmpty { shell.say(r.text, icon: "alert") }
                else { withAnimation(.slap) { wrong = r }; jump = r.field; try? await Task.sleep(for: .milliseconds(420)); typing = r.field }
            }
            busy = false
        }
    }
    private func leave() { typing = nil; asking = .leave; ask = Sure(title: "還沒存，要離開嗎？", text: "剛剛填的不會留下來。", yes: "離開", no: "繼續填") }
    private func drop() { shell.back(); later { Task { await shell.act("ownDrop", ["id": .str(d.id)]) } } }
}

/// 填錢的格子：大大的數字，後面一個「元」
struct Money: View {
    let label: String, hint: String
    var bad: String? = nil
    @Binding var text: String
    var body: some View {
        let edge = RoundedRectangle(cornerRadius: 14, style: .continuous)
        VStack(alignment: .leading, spacing: 7) {
            Text(label).font(.subheadline.weight(.bold)).accessibilityHidden(true)
            HStack(alignment: .firstTextBaseline, spacing: 8) { TextField("0", text: $text).digits($text).font(.fat(30)).keyboardType(.numberPad).accessibilityLabel(label).accessibilityHint(bad ?? hint); Text("元").font(.subheadline.weight(.bold)).foregroundStyle(Color.ink2) }
                .padding(.horizontal, 15).padding(.vertical, 9).overlay { edge.strokeBorder(bad == nil ? Color.hair2 : .stamp, lineWidth: bad == nil ? 1 : 2) }
            if let bad { Label(bad, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp).transition(.opacity) } else { Text(hint).font(.note).foregroundStyle(Color.ink2) }
        }
        .animation(.slap, value: bad)
    }
}
/// 有幾件：可以加減，也可以直接打
struct CountBox: View {
    @Binding var n: Int
    let most: Int
    @State private var typed: String?
    @FocusState private var on: Bool
    var body: some View {
        let text = Binding(get: { typed ?? String(n) }, set: { typed = $0 })
        HStack(spacing: 0) {
            side("minus", n > 0, "少一件") { n = max(0, n - 1) }
            TextField("0", text: text).digits(text, max: 4).font(.fat(26)).keyboardType(.numberPad).multilineTextAlignment(.center).focused($on).frame(width: 84).accessibilityLabel("庫存幾件")
            side("plus", n < most, "多一件") { n = min(most, n + 1) }
        }
        .background { RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color.shelf) }.fixedSize().sensoryFeedback(.selection, trigger: n)
        .onChange(of: typed) { _, t in if let t { n = min(most, Int(t) ?? 0) } }.onChange(of: on) { _, o in if !o { typed = nil } }
    }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View {
        Button { typed = nil; run() } label: { Image(systemName: icon).font(.system(size: 16, weight: .bold)).frame(width: 52, height: 54).contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel(say)
    }
}

/// 用公式算售價：選一個，把算好的數字填回去
struct AskFormula: View {
    let cost: Int
    let put: (Int) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("formulaPick", ["source": "", "listing": "", "cost": .int(cost)]) { (m: FormulaPick) in
            Sheet(title: m.title) {
                Text(m.note).font(.note).foregroundStyle(Color.ink2)
                VStack(spacing: 10) { ForEach(m.rows) { r in FormulaLine(r: r, on: false) { pick(r) } } }
            }
        }
    }
    private func pick(_ r: FormulaPick.Row) {
        struct Got: Decodable { var price: Int, text: String }
        dismiss()
        Task { if let g = await shell.act("ownPrice", ["formula": .str(r.id), "cost": .int(cost)], as: Got.self) { withAnimation(.slap) { put(g.price) }; shell.say(g.text, icon: "calc") } }
    }
}
