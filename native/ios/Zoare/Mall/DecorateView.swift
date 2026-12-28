import SwiftUI

/// 裝潢我的商城：上面兩個小店面是真的店，一直看得到（左邊看門面、右邊看正在改的那一段），點什麼、打什麼，馬上跟著變。
/// 五頁：風格｜顏色｜門面｜商品｜內容。改了就存，整套換掉的可以復原
struct DecorateView: View {
    var tab = ""
    @Environment(Shell.self) private var shell
    @State private var at: String
    @State private var see: String?                                 // 右邊的小店面捲到哪一段；沒特別指定就照這一頁的
    @State private var typed: [String: String] = [:]
    @State private var soon: [String: Task<Void, Never>] = [:]
    @State private var blank = 0                                    // 店名打成空的：晃一下、放回去
    @State private var picks = Launch.value("-open") == "picks"
    @State private var jump = Launch.value("-jump")
    @FocusState private var typing: String?

    init(tab: String = "") { self.tab = tab; _at = State(initialValue: tab.isEmpty ? "style" : tab) }

    private var short: Bool { typing != nil }                       // 打字的時候鍵盤佔掉半個螢幕：小店面縮矮、其他的先收起來

    var body: some View {
        Load("decorate", ["tab": .str(at)]) { (m: Deco) in
            if m.has { page(m) } else { Trouble(icon: "storefront", text: "還沒開店\n先幫商城取個名字，再來裝潢。", label: "去開店") { shell.toTab("mall") } }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .principal) { Word17(text: "裝潢我的商城").accessibilityAddTraits(.isHeader) } }
        .onDisappear { flush() }
    }

    private func page(_ m: Deco) -> some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 36) { panel(m) }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.top, 26).padding(.bottom, 40)
            }
            .id(m.at).transition(.opacity).scrollDismissesKeyboard(.interactively)
            .onChange(of: jump, initial: true) { _, to in if let to { later { withAnimation(.glide) { reader.scrollTo(to, anchor: .top) }; jump = nil } } }
        }
        .safeAreaInset(edge: .top, spacing: 0) { stage(m) }
        .dock(float: true) { if !short { FloatOne { Button { shell.go("storefront") } label: { Label("看客人的畫面", systemImage: "eye") }.buttonStyle(.inkTall) } } }
        .doneKey($typing).onChange(of: typing) { was, now in if let was { settle(was, m) }; if let now, let part = Self.spot[now] { see = part } }
        .sheet(isPresented: $picks) { if let g = m.goods { PicksSheet(can: g.can, now: g.picks.map(\.item), most: g.most) { ids in see = "pick"; run("lookPicks", ["ids": .strings(ids)]) } } }
        .animation(.glide, value: m.at)
    }
    /// 在寫哪一格，右邊就看哪一段
    private static let spot = ["notice": "notice", "about": "about", "lineId": "line"]

    // MARK: 上面那兩個小店面

    private func stage(_ m: Deco) -> some View {
        let whole = UIScreen.main.bounds, high = short ? 122 : min(296, max(180, whole.height * 0.32)), k = min(0.5, (whole.width - 52) / 2 / 390)
        return VStack(spacing: 0) {
            Load("decoFace") { (f: DecoFace) in
                if let s = f.face { HStack(alignment: .top, spacing: 14) { MiniProof(s: s, k: k, high: high + 6, round: Round.box); MiniProof(s: s, k: k, high: high + 6, round: Round.box, at: see ?? m.see) } }
            }
            .padding(.top, 14).frame(maxWidth: .infinity).frame(height: high, alignment: .top).background(Color.shelf).clipped()
            if !short { Seg(list: m.tabs.map { Seg.One(id: $0.id, name: $0.name) }, at: at) { id in turn(id) }.padding(.horizontal, Gap.side).padding(.vertical, 10).transition(.opacity) }
        }
        .background { TopSlab(up: 200) }.animation(.glide, value: short)
        .accessibilityElement(children: .contain).accessibilityLabel("小店面預覽")
    }
    private func turn(_ id: String) { guard id != at else { return }; flush(); typed = [:]; typing = nil; see = nil; withAnimation(.glide) { at = id } }

    // MARK: 五頁

    @ViewBuilder private func panel(_ m: Deco) -> some View {
        if let x = m.style { style(x) }
        if let x = m.color { bit("商城的顏色", "只換你的商城，不會動到這個 app。字的顏色會自動調到看得清楚。") { ColorPick(list: x.list, at: x.at) { pick("color", $0) } } }
        if let x = m.front { front(x) }
        if let x = m.goods { goods(x) }
        if let x = m.text { says(x) }
    }

    /// 一段：小標、一句說明、要選的東西
    private func bit<C: View>(_ title: String, _ sub: String? = nil, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) { Word17(text: title).accessibilityAddTraits(.isHeader); if let sub { Text(sub).remark().fixedSize(horizontal: false, vertical: true) } }
            c()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func style(_ x: Deco.Style) -> some View {
        bit("一鍵換風格", "整套換掉：樣子、顏色、封面、排法。你寫的字和主打商品都會留著。") { Load("looks") { (l: Looks) in LookRow(looks: l) { id in see = "all"; run("lookPreset", ["id": .str(id)]) } }.frame(minHeight: 236) }
        bit("只換整體的樣子", "顏色和其他設定不動。") { VStack(spacing: 8) { ForEach(x.list) { s in Choice(title: s.name, text: s.text, on: s.id == x.at, soft: true, plain: true) { pick("style", s.id) } } } }.id("styles")
        Button { see = "all"; run("lookReset") } label: { IconLink(icon: "arrow.uturn.backward", text: "回到一開始的樣子") }.buttonStyle(.card)
    }

    @ViewBuilder private func front(_ x: Deco.Front) -> some View {
        bit("店名", "選一種字，像換一塊招牌。") {
            FieldBox(label: "店名", place: "幫商城取個名字", text: text("name", x.name), hint: "最多 \(x.max) 個字", bad: typed["name"] == "" ? "店名不能空白" : nil, max: x.max, quiet: true).focused($typing, equals: "name").submitLabel(.done).onSubmit { typing = nil }.modifier(Shake(on: false, times: blank))
            tiles(3) { ForEach(x.signs) { s in tile(s.name, on: s.id == x.sign, run: { pick("sign", s.id) }) { Text(x.letters).font(.cut(s.cut, 24)).lineLimit(1).fixedSize().frame(maxWidth: .infinity).frame(height: 44).clipped() } } }
        }
        bit("招牌") {
            Seg(list: [.init(id: "mono", name: "用字做一個"), .init(id: "photo", name: "用自己的圖")], at: x.logo.mode) { pick("logoMode", $0) }
            if x.logo.mode == "photo" { mine("logo", "招牌", x.logo, .logo, ratio: 1) }
            else { FieldBox(label: "招牌上的字", place: x.monoPlace, text: text("mono", x.mono), hint: "一到兩個字；不填就用店名第一個字。", max: x.monoMax).focused($typing, equals: "mono").submitLabel(.done).onSubmit { typing = nil } }
            tiles(3) { ForEach(x.shapes) { s in tile(s.name, on: s.id == x.shape, run: { pick("shape", s.id) }) { StoreLogo(mark: s.mark, side: 64) } } }
        }
        .id("logo")
        bit("封面") {
            Seg(list: [.init(id: "pattern", name: "用圖案"), .init(id: "photo", name: "用自己的照片")], at: x.cover.mode) { pick("coverMode", $0) }
            if x.cover.mode == "photo" { mine("cover", "封面", x.cover, .cover, ratio: 1.5) }
            else {
                tiles(4) { ForEach(x.patterns) { p in tile(p.name, on: p.id == x.pattern, run: { pick("pattern", p.id) }) {
                    Color(hex: x.paper).overlay { if p.id == "block", let c = x.rays { Rays().fill(Color(hex: c)) } else { ArtView(art: p.art, w: 400, h: 240) } }.frame(height: 50).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                } } }
            }
        }
        .id("cover")
    }
    /// 自己的照片：選好馬上存；存不進去就說原因，原本的不動
    private func mine(_ key: String, _ what: String, _ o: Deco.Own, _ kind: Photo.Kind, ratio: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                if let p = o.pic { Pic(shot: Shot(src: p, cut: false, r: Double(ratio), pg: "pink"), size: 96, shadow: false, fill: true).frame(width: 64 * ratio, height: 64).clipShape(RoundedRectangle(cornerRadius: Round.box, style: .continuous)).accessibilityLabel("現在的\(what)") }
                PhotoButton(kind: kind, label: o.pic == nil ? "選\(what)的照片" : "換一張") { r in
                    Task { if let d = await shell.act("lookPic", ["key": .str(key), "url": .str(r.url)], as: Done.self), !d.ok { shell.say(d.text, icon: "alert") } }
                }
                if o.pic != nil { UnderLink("拿掉", size: 15) { run("lookPicOff", ["key": .str(key)]) }.padding(.leading, 6) }
            }
            Text(o.note).remark().fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder private func goods(_ x: Deco.Sale) -> some View {
        bit("商品怎麼排") { tiles(3) { ForEach(x.layouts) { l in tile(l.name, note: l.text, on: l.id == x.layout, run: { pick("layout", l.id) }) { Plan(id: l.id, on: l.id == x.layout) } } } }
        bit("按鈕上的字", "客人按了會做的事也跟著變。") { VStack(spacing: 8) { ForEach(x.words) { w in Choice(title: w.name, text: w.text, on: w.id == x.word, soft: true, plain: true) { pick("word", w.id) } } } }.id("words")
        bit("主打商品", "最想賣的放大給人看，最多 \(x.most) 款。沒挑就自動放最新的三款。") {
            VStack(spacing: 8) {
                if !x.picks.isEmpty {
                    VStack(spacing: 0) {
                        Hair()
                        ForEach(x.picks) { p in
                            HStack(spacing: 12) {
                                Thumb(shot: p.shot, side: 44)
                                VStack(alignment: .leading, spacing: 0) { Text(p.name).leaded(14, 19.6, .bold).lineLimit(1); Text(p.say).remark().monospacedDigit() }.frame(maxWidth: .infinity, alignment: .leading)
                                Button { see = "pick"; run("lookPicks", ["ids": .strings(x.picks.map(\.item).filter { $0 != p.item })]) } label: { Image(systemName: "xmark").font(.system(size: 16, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("不放「\(p.name)」")
                            }
                            .padding(.vertical, 11)
                            Hair()
                        }
                    }
                }
                Button { if x.can.isEmpty { shell.say("先上架商品，才能挑主打", icon: "alert") } else { picks = true } } label: { Label(x.picks.isEmpty ? "自己挑主打商品" : "換主打商品", systemImage: "plus") }.buttonStyle(.softWide)
            }
        }
        .id("picks")
    }

    @ViewBuilder private func says(_ x: Deco.Says) -> some View {
        bit("寫給客人看的") {
            write("intro", "一句話介紹", x.intro, x.max.intro, 2, "例：日本正版小物，每週開團。")
            write("notice", "公告", x.notice, x.max.notice, 2, "例：週日晚上結單。")
            write("about", "關於我們", x.about, x.max.about, 4, "例：我是小美，專門挑自己也想帶回家的。")
            write("lineId", "LINE ID", x.lineId, x.max.lineId, 1, "例：@mei123")
        }
        bit("哪幾段要出現、照什麼順序", "關掉的客人看不到。按箭頭換順序。") {
            VStack(spacing: 0) { ForEach(x.parts) { p in if p.id != x.parts.first?.id { Hair() }; piece(p) } }.animation(.glide, value: x.parts)
        }
        .id("parts")
    }
    private func write(_ key: String, _ label: String, _ now: String, _ most: Int, _ lines: Int, _ place: String) -> some View {
        let t = text(key, now)
        return FieldBox(label: label, place: place, text: t, hint: "\(t.wrappedValue.count)／\(most)", max: most, lines: lines).focused($typing, equals: key).textInputAutocapitalization(key == "lineId" ? .never : .sentences)
    }
    private func piece(_ p: Deco.Piece) -> some View {
        HStack(spacing: 4) {
            VStack(alignment: .leading, spacing: 0) {
                Text(p.name).leaded(14, 19.6, p.on ? .bold : .medium).foregroundStyle(p.on ? Color.ink : .ink2)
                Text(p.note).leaded(12, 16.8, p.warn ? .bold : .semibold).foregroundStyle(p.warn ? Color.ink : .ink2).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            move(p, -1, "chevron.up", "\(p.name)往上移", !p.first)
            move(p, 1, "chevron.down", "\(p.name)往下移", !p.last)
            if p.must { Text("一定有").leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).frame(width: 54) }
            else { Flip(label: "放「\(p.name)」這一段", on: p.on) { v in see = v ? p.id : "all"; await shell.act("lookPart", ["id": .str(p.id), "on": .bool(v)]); return v }.frame(width: 54) }
        }
        .padding(.vertical, 6).frame(minHeight: 63)
    }
    private func move(_ p: Deco.Piece, _ dir: Int, _ icon: String, _ say: String, _ can: Bool) -> some View {
        Button { see = p.id; run("lookMove", ["id": .str(p.id), "dir": .int(dir)]) } label: { Image(systemName: icon).font(.system(size: 16, weight: .medium)).foregroundStyle(can ? Color.ink : .hair2).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).disabled(!can).accessibilityLabel(say)
    }

    // MARK: 有小圖的格子

    private func tiles<C: View>(_ n: Int, @ViewBuilder _ c: () -> C) -> some View { LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: n > 3 ? 8 : 10, alignment: .top), count: n), spacing: n > 3 ? 8 : 10) { c() } }
    private func tile<C: View>(_ name: String, note: String? = nil, on: Bool, run: @escaping () -> Void, @ViewBuilder pic: () -> C) -> some View {
        let edge = RoundedRectangle(cornerRadius: Round.tile, style: .continuous)
        return Button(action: run) {
            VStack(spacing: 0) {
                pic()
                Text(name).leaded(14, 19.6, .bold).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 8)
                if let note { Text(note).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).padding(.top, 2) }
            }
                .padding(.horizontal, 7).padding(.vertical, 10).frame(maxWidth: .infinity).overlay { edge.strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }.contentShape(edge)
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityElement(children: .ignore).accessibilityLabel(note.map { "\(name)，\($0)" } ?? name).accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    }

    // MARK: 存

    private func run(_ act: String, _ args: Args = [:]) { Task { await shell.act(act, args) } }
    private func pick(_ key: String, _ value: String) { see = "all"; run("lookSet", ["key": .str(key), "value": .str(value)]) }
    /// 邊打邊存。停一下下才送：不會每打一個字就把整家店重畫一次
    private func text(_ key: String, _ now: String) -> Binding<String> {
        Binding(get: { typed[key] ?? now }, set: { v in
            guard v != typed[key] ?? now else { return }
            typed[key] = v
            soon[key]?.cancel()
            soon[key] = Task { try? await Task.sleep(for: .milliseconds(170)); if !Task.isCancelled { await send(key, v) } }
        })
    }
    private func send(_ key: String, _ v: String) async {
        soon[key] = nil
        if ["name", "intro", "lineId"].contains(key) { await shell.act("lookStore", ["key": .str(key), "text": .str(v)]) } else { await shell.act("lookSet", ["key": .str(key), "value": .str(v)]) }
    }
    private func flush() { for k in soon.keys { soon[k]?.cancel(); if let v = typed[k] { Task { await send(k, v) } } } }
    /// 離開那一格：店名空的就放回原本的
    private func settle(_ key: String, _ m: Deco) {
        if key == "name", let v = typed["name"], v.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { soon["name"]?.cancel(); soon["name"] = nil; typed["name"] = nil; blank += 1; shell.say("店名不能空白，已經放回原本的名字", icon: "alert") }
    }
}

/// 商品怎麼排：畫成幾塊方格
private struct Plan: View {
    let id: String, on: Bool
    var body: some View {
        let c = on ? Color.ink : .hair2, box = RoundedRectangle(cornerRadius: 5, style: .continuous)
        Group {
            switch id {
            case "one": box.fill(c)
            case "list": VStack(spacing: 4) { ForEach(0..<3, id: \.self) { _ in box.fill(c) } }
            default: VStack(spacing: 4) { ForEach(0..<2, id: \.self) { _ in HStack(spacing: 4) { box.fill(c); box.fill(c) } } }
            }
        }
        .frame(width: 52, height: 56).accessibilityHidden(true)
    }
}

/// 挑主打：點一下選、再點一下拿掉，最多四款
private struct PicksSheet: View {
    let can: [Deco.Pick], most: Int
    let done: ([String]) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(Shell.self) private var shell
    @State private var on: [String]
    @State private var full = 0
    private let was: [String]
    init(can: [Deco.Pick], now: [String], most: Int, done: @escaping ([String]) -> Void) {
        self.can = can
        self.most = most
        self.done = done
        was = now.filter { id in can.contains { $0.item == id } }
        _on = State(initialValue: was)
    }
    var body: some View {
        Sheet(title: "挑主打商品", stay: on != was) {
            Text("已經挑 \(on.count) 款，最多 \(most) 款").leaded(13, 18.85).foregroundStyle(Color.ink3).contentTransition(.numericText(value: Double(on.count))).modifier(Shake(on: false, times: full))
            VStack(spacing: 0) { Hair(color: .ink.opacity(0.12)); ForEach(can) { p in row(p); Hair(color: .ink.opacity(0.12)) } }
        } foot: {
            Button("選好了") { dismiss(); done(on) }.buttonStyle(ZoButton(kind: .ink, wide: true))
        }
    }
    private func row(_ p: Deco.Pick) -> some View {
        let at = on.contains(p.item)
        return Button {
            if at { on.removeAll { $0 == p.item } } else if on.count >= most { full += 1; shell.say("最多 \(most) 款，先拿掉一款", icon: "alert") } else { on.append(p.item) }
        } label: {
            HStack(spacing: 12) {
                Thumb(shot: p.shot, side: 44)
                VStack(alignment: .leading, spacing: 0) { Text(p.name).leaded(14, 19.6, .bold).lineLimit(1); Text(p.say).leaded(13, 18.85).foregroundStyle(Color.ink3).monospacedDigit() }.frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: at ? "checkmark.circle.fill" : "circle").font(.system(size: 23, weight: .light)).foregroundStyle(at ? Color.ink : .ink.opacity(0.3)).frame(width: 26, height: 26).contentTransition(.symbolEffect(.replace))
            }
            .padding(.vertical, 11).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(at ? .isSelected : []).sensoryFeedback(.selection, trigger: at)
    }
}
