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
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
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
            Huge(text: it.title).headline(past)
            HStack(spacing: 18) { photo(s); card(s) }.padding(.top, 14)
            HStack(spacing: 8) {
                PhotoButton(kind: .item, label: pic == .none ? "選照片" : "換一張", back: Color.white.opacity(0.55)) { r in withAnimation(.slap) { pic = .new(r.seen, r.url) } }
                if pic != .none { UnderLink("不用照片", size: 15, line: .dark) { let old = pic; withAnimation(.slap) { pic = .none }; shell.say("照片拿掉了", icon: "trash", action: "復原") { withAnimation(.slap) { pic = old } } }.padding(.leading, 4) }
            }
            .padding(.top, 12)
            Clean(it.note).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 12)
        } rest: {
            Part(title: "賣多少") {
                FieldBox(label: "商品名稱", place: "例：手縫毛線小熊", text: text(\.name, "name"), hint: "客人會看到的名字", bad: bad("name"), max: it.max.name).focused($typing, equals: "name").submitLabel(.done).id("name")
                Money(label: "售價", hint: "新台幣", bad: bad("price"), text: text(\.price, "price")).focused($typing, equals: "price").id("price")
            }
            Part(title: "賺多少", sub: "只有你看得到") { VStack(alignment: .leading, spacing: 12) { gain(s) } }.id("gain")
            Part(title: "什麼時候寄") { VStack(alignment: .leading, spacing: 12) { ship(s) } }.id("ship")
            Part(title: "有幾件") { VStack(alignment: .leading, spacing: 8) { stock } }.id("stock")
            Part(title: "分類和介紹") { about(s) }.id("about")
            Part(title: "尺寸規格", sub: "可以不填") {
                size(s)
                if let sure = it.drop {
                    Button { asking = .drop; ask = sure } label: { IconLink(icon: "trash", text: "刪掉這個商品") }.buttonStyle(.card).foregroundStyle(Color.stamp).padding(.top, 4).id("end")
                }
            }
            .id("size")
        }
        .doneKey($typing).onChange(of: typing) { was, _ in if let was, words[was] != nil { add(was) } }
        .dock(float: true) { FloatOne { Button { save() } label: { Text(busy ? "正在存…" : it.save) }.buttonStyle(.inkTall).disabled(busy) } }
    }

    // MARK: 照片和旁邊那張商品卡

    private func photo(_ s: OwnSay) -> some View {
        let round = RoundedRectangle(cornerRadius: Round.box, style: .continuous)
        return Color.paper.overlay {
            switch pic {
            case .none: Pic(shot: s.tile, size: 148, shadow: false)
            case .was(let ref): Pic(shot: Shot(src: ref, cut: false, r: 1, pg: "pink"), size: 148, shadow: false)
            case .new(let im, _): Image(uiImage: im).resizable().scaledToFit()
            }
        }
        .frame(width: 148, height: 148).clipShape(round).accessibilityElement().accessibilityLabel(pic == .none ? "還沒有照片，先用畫的小卡" : "商品照片")
    }
    private func card(_ s: OwnSay) -> some View {
        let price = Int(d.price) ?? 0, name = d.name.trimmingCharacters(in: .whitespacesAndNewlines)
        return VStack(alignment: .leading, spacing: 7) {
            Text(s.tag.t).leaded(12, 16.2, .bold).padding(.horizontal, 8).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.white.opacity(0.55)) }
            Yen(price, 32 * Yen.k(price)).padding(.top, 6).padding(.bottom, 3)
            Text(name.isEmpty ? "商品名稱" : name).leaded(14, 19.6, .bold).lineLimit(2)
            Text(s.when).leaded(12, 16.8, .semibold).lineLimit(2)
            if !s.left.isEmpty { Text(s.left).leaded(12, 16.8, .bold) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).animation(.slap, value: price).accessibilityElement(children: .combine).accessibilityLabel("客人會看到的商品卡")
    }

    // MARK: 賺多少

    @ViewBuilder private func gain(_ s: OwnSay) -> some View {
        Box(pad: 18) {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 0) { Word17(text: s.gain.title); Text(s.gain.sub).leaded(13, 18.85, s.gain.bad ? .bold : .medium).foregroundStyle(s.gain.bad ? Color.stamp : .ink2) }
                Spacer(minLength: 0)
                if let n = s.gain.n { Yen(n, 34 * Yen.k(n)).transition(.scale(scale: 0.8).combined(with: .opacity)) }
            }
            .frame(minHeight: 42.6).accessibilityElement(children: .combine)
        }
        .animation(.slap, value: s.gain)
        Money(label: "進貨價（可以不填）", hint: "材料費、別處進貨的價格都算", bad: bad("cost"), text: text(\.cost, "cost")).focused($typing, equals: "cost").id("cost")
        Button { typing = nil; picks = true } label: { Label("用公式算售價", systemImage: "function") }.buttonStyle(.soft).disabled(!s.canAsk)
    }

    // MARK: 什麼時候寄、有幾件

    @ViewBuilder private func ship(_ s: OwnSay) -> some View {
        Seg(list: [.init(id: "now", name: "現貨"), .init(id: "pre", name: "預購")], at: d.kind) { k in d.kind = k; d.shipText = (k == "pre" ? it.ships.pre : it.ships.now)[1] }
        named("從哪裡寄") { Flow(gap: 6, line: 0) { ForEach(it.wheres) { w in Chip(text: w.name, icon: nil, on: d.from == w.id) { d.from = w.id } } }.padding(.vertical, -5) }
        VStack(alignment: .leading, spacing: 6) {
            FieldBox(label: "多久會寄出", place: "例：3 天內", text: $d.shipText, max: it.max.ship).focused($typing, equals: "shipText").submitLabel(.done)
            Flow(gap: 6, line: 0) { ForEach(d.kind == "pre" ? it.ships.pre : it.ships.now, id: \.self) { t in Chip(text: t, icon: nil, on: d.shipText == t) { d.shipText = t } } }.padding(.vertical, -5)
            Clean(s.ship).remark().fixedSize(horizontal: false, vertical: true)
        }
    }
    @ViewBuilder private var stock: some View {
        Toggle(isOn: Binding(get: { d.stock == nil }, set: { on in withAnimation(.slap) { d.stock = on ? nil : 1 } })) {
            VStack(alignment: .leading, spacing: 0) { Text("不限量").leaded(14, 19.6, .bold); Text("關掉就能填幾件，賣完會自動顯示「已完售」").remark() }.fixedSize(horizontal: false, vertical: true)
        }
        .tint(.ink).sensoryFeedback(.selection, trigger: d.stock == nil)
        if d.stock != nil { CountBox(n: Binding(get: { d.stock ?? 0 }, set: { d.stock = $0 }), most: it.max.qty).focused($typing, equals: "stock").transition(.move(edge: .top).combined(with: .opacity)) }
    }

    // MARK: 分類、介紹、顏色、尺寸

    @ViewBuilder private func about(_ s: OwnSay) -> some View {
        named("分類") { Flow(gap: 6, line: 0) { ForEach(it.cats, id: \.self) { c in Chip(text: c, icon: nil, on: d.cat == c) { d.cat = c } } }.padding(.vertical, -5) }
        VStack(alignment: .leading, spacing: 6) {
            FieldBox(label: "介紹（可以不填）", place: "一行寫一個重點，例：手工縫的，高約 12 公分", text: $d.desc, hint: "", max: it.max.desc, lines: 3).focused($typing, equals: "desc")
            HStack(alignment: .firstTextBaseline, spacing: 8) { Text("前三行會放在商品頁和文案裡").remark(); Spacer(minLength: 0); Text("\(d.desc.count)／\(it.max.desc)").remark().monospacedDigit().fixedSize() }
            if let w = s.warn { NoteBox(text: w, icon: "exclamationmark.triangle", fill: shell.theme["lemon"].soft, bold: false).transition(.opacity) }
        }
        kinds("colors", "顏色", "例：奶茶、雪白", d.colors, s.colors)
        kinds("sizes", "尺寸", "例：S、M、L", d.sizes, s.sizes)
    }
    /// 打一個加一個，用頓號隔開可以一次加好幾個；加上的點一下就拿掉
    private func kinds(_ key: String, _ label: String, _ place: String, _ list: [String], _ hint: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).leaded(14, 19.6, .bold).accessibilityHidden(true)
            if !list.isEmpty {
                Flow(gap: 6, line: 0) {
                    ForEach(list, id: \.self) { w in
                        Button { withAnimation(.slap) { set(key, list.filter { $0 != w }) } } label: {
                            HStack(spacing: 5) { Text(w).plain(14, .semibold).lineLimit(1); Image(systemName: "xmark").font(.system(size: 12, weight: .medium)).frame(width: 16) }.padding(.horizontal, 14).frame(minHeight: 34)
                                .background { Capsule().fill(Color.shelf) }.frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).accessibilityLabel("拿掉\(w)").transition(.scale(scale: 0.6).combined(with: .opacity))
                    }
                }
                .padding(.vertical, -5)
            }
            HStack(spacing: 8) {
                TextField(label, text: Binding(get: { words[key] ?? "" }, set: { words[key] = $0 }), prompt: Text(place).foregroundStyle(Color.ink2)).plain(16, .medium).focused($typing, equals: key).submitLabel(.done).onSubmit { add(key) }.autocorrectionDisabled().accessibilityLabel(label)
                    .padding(.horizontal, 14).frame(minHeight: 48).background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(Color.paper) }
                    .overlay { RoundedRectangle(cornerRadius: Round.field, style: .continuous).strokeBorder(typing == key ? Color.ink : .hair2, lineWidth: typing == key ? 2 : 1) }
                Button("加上") { add(key) }.buttonStyle(ZoButton(kind: .ghost, tall: false)).disabled((words[key] ?? "").isEmpty)
            }
            Text(hint).remark()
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
        VStack(alignment: .leading, spacing: 8) {
            Seg(list: [.init(id: "box", name: "一般商品"), .init(id: "wear", name: "衣服")], at: d.wear ? "wear" : "box") { k in withAnimation(.glide) { d.wear = k == "wear" } }
            if !s.keep.isEmpty { Clean(s.keep).remark().fixedSize(horizontal: false, vertical: true) }
        }
        SizeFields(wear: d.wear, sizes: d.sizes, typed: $spec)
        FieldBox(label: "材質", place: "例：棉、毛線", text: $d.material, hint: "客人會在店面和文案看到", max: it.max.material).focused($typing, equals: "material").submitLabel(.done)
    }

    // MARK: 小工具、存、刪、離開

    private func named<C: View>(_ label: String, @ViewBuilder _ c: () -> C) -> some View { VStack(alignment: .leading, spacing: 6) { Text(label).leaded(14, 19.6, .bold); c() } }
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
    @FocusState private var here: Bool
    var body: some View {
        let edge = RoundedRectangle(cornerRadius: Round.field, style: .continuous)
        VStack(alignment: .leading, spacing: 6) {
            Text(label).leaded(14, 19.6, .bold).accessibilityHidden(true)
            HStack(spacing: 8) { TextField("0", text: $text, prompt: Text("0").foregroundStyle(Color.ink2)).digits($text).font(.fat(28)).keyboardType(.numberPad).focused($here).accessibilityLabel(label).accessibilityHint(bad ?? hint); Text("元").leaded(14, 21.7, .bold).foregroundStyle(Color.ink2).accessibilityHidden(true) }
                .padding(.leading, 14).padding(.trailing, 12).frame(minHeight: 56).background { edge.fill(Color.paper) }.overlay { edge.strokeBorder(bad != nil ? Color.stamp : here ? .ink : .hair2, lineWidth: bad != nil || here ? 2 : 1) }.contentShape(Rectangle()).onTapGesture { here = true }
            if let bad { Wrong(bad).transition(.opacity) } else { Text(hint).remark() }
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
            TextField("0", text: text, prompt: Text("0").foregroundStyle(Color.ink2)).digits(text, max: 4).font(.fat(28)).keyboardType(.numberPad).multilineTextAlignment(.center).focused($on).frame(width: 100).accessibilityLabel("庫存幾件")
            side("plus", n < most, "多一件") { n = min(most, n + 1) }
        }
        .background { Capsule().fill(Color.shelf) }.fixedSize().sensoryFeedback(.selection, trigger: n)
        .onChange(of: typed) { _, t in if let t { n = min(most, Int(t) ?? 0) } }.onChange(of: on) { _, o in if !o { typed = nil } }
    }
    private func side(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View {
        Button { typed = nil; run() } label: { Image(systemName: icon).font(.system(size: 15, weight: .medium)).frame(width: 50, height: 56).contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.3).accessibilityLabel(say)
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
                Clean(m.note).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true)
                VStack(spacing: 8) { ForEach(m.rows) { r in FormulaLine(r: r, on: false) { pick(r) } } }
                Button { dismiss(); later { shell.go("formula", ["id": "new"]) } } label: { IconLink(icon: "plus", text: "新增一個公式").frame(maxWidth: .infinity) }.buttonStyle(.card)
            }
        }
    }
    private func pick(_ r: FormulaPick.Row) {
        struct Got: Decodable { var price: Int, text: String }
        dismiss()
        Task { if let g = await shell.act("ownPrice", ["formula": .str(r.id), "cost": .int(cost)], as: Got.self) { withAnimation(.slap) { put(g.price) }; shell.say(g.text, icon: "calc") } }
    }
}
