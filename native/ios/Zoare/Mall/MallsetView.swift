import SwiftUI

/// 商城設定：最上面只有一件事——今天開不開店；下面一節一節往下填，改了就存
struct MallsetView: View {
    @Environment(Shell.self) private var shell
    @State private var panel: String? = Launch.value("-open")
    @State private var typed: [String: String] = [:]
    @State private var wrong: String?
    @State private var ask: Sure?
    @State private var busy = ""
    @State private var moved: String?
    @State private var jump = Launch.value("-jump")
    @FocusState private var typing: String?

    var body: some View {
        Load("mallset") { (m: Mallset) in
            if m.has { page(m) } else { Trouble(icon: "storefront", text: "還沒開店\n先幫商城取個名字，才有東西可以設定。", label: "去開店") { shell.toTab("mall") } }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button { shell.go("storefront") } label: { Image(systemName: "eye") }.tint(.ink).accessibilityLabel("預覽我的商城") } }
    }

    private func page(_ m: Mallset) -> some View {
        Framed(title: "商城設定", page: "pink", jump: $jump) { past in
            Huge(text: "商城設定").headline(past)
            Text("改了就存，不用按儲存").leaded(14, 22.4).foregroundStyle(Color.ink3).padding(.top, 6)
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) { Text(m.word).topic().contentTransition(.opacity); Clean(m.text).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                Flip(label: "營業中", on: m.open) { v in
                    struct Did: Decodable { var on: Bool, text: String }
                    guard let r = await shell.act("setOpen", ["on": .bool(v)], as: Did.self) else { return !v }
                    shell.say(r.text, icon: r.on ? "play" : "pause")
                    return r.on
                }
            }
            .padding(.vertical, 14).padding(.leading, 18).padding(.trailing, 16).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.white.opacity(0.55)) }.padding(.top, 14)
        } rest: {
            Part(title: "商城資料", sub: "客人看得到") {
                VStack(alignment: .leading, spacing: 20) {
                    field(m, "name", "店名", "", hint: "最多 \(m.max.name) 個字。", max: m.max.name)
                    field(m, "lineId", "LINE ID", "例：@mei123", hint: "客人私訊、喊單用，會自動放進開團公告。", max: m.max.lineId)
                    VStack(alignment: .leading, spacing: 6) {
                        field(m, "intro", "商城介紹", "例：日本、韓國小物團購，每週開團。", hint: "", max: m.max.intro, lines: 2)
                        HStack(alignment: .top, spacing: 8) { Text("一句話就好，客人進店第一眼看到。").remark().fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0); Text("\(text(m, "intro").wrappedValue.count)／\(m.max.intro)").remark().monospacedDigit().fixedSize() }
                    }
                }
            }
            DecoCard().padding(.top, -4).padding(.bottom, 16)
            Part(title: "這次開團") { field(m, "deadline", "結單時間", "例：週日 23:59", hint: "會寫進開團公告和每一款的文案。結單後整理喊單，手上不夠的再向 ZOARÉ 叫。", max: m.max.deadline) }
            Part(title: "取貨方式", sub: "運費是你跟客人收的") { VStack(spacing: 0) { ForEach(m.pickups) { p in if p.id != m.pickups.first?.id { Hair() }; pickup(p) } } }.id("pickup")
            Part(title: "我在哪裡賣", sub: "點進去可以改手續費") {
                VStack(spacing: 0) { ForEach(m.plats, id: \.plat.id) { p in if p.plat.id != m.plats.first?.plat.id { Hair() }; side(p) } }
                Text("手續費是你自己的數字，照平台實際的費率填；套公式時會自動把它補進售價。").remark().fixedSize(horizontal: false, vertical: true)
            }
            .id("plats")
            Part(title: "商城守則") {
                VStack(spacing: 0) { ForEach(Array(m.rules.enumerated()), id: \.offset) { i, t in
                    if i > 0 { Hair() }
                    HStack(alignment: .top, spacing: 12) { Num(n: i + 1, size: 20, word: 12).padding(.top, 1); Text(t).leaded(14, 22.4).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 13).accessibilityElement(children: .combine)
                } }
                Button { shell.go("storefront") } label: { Label("看客人看到的樣子", systemImage: "eye") }.buttonStyle(.softWide)
            }
            Part(title: "換手機") {
                VStack(alignment: .leading, spacing: 8) {
                    Button { move() } label: { Label(busy == "move" ? "正在打包…" : "搬到別支手機", systemImage: "iphone.gen3") }.buttonStyle(.softWide).disabled(!busy.isEmpty)
                    Text(moved ?? m.move).remark().fixedSize(horizontal: false, vertical: true)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Button { ask = m.ask } label: { IconLink(icon: "arrow.clockwise", text: busy == "reset" ? m.busy : m.reset) }.buttonStyle(.card).disabled(!busy.isEmpty)
                Clean(m.foot).remark().fixedSize(horizontal: false, vertical: true)
            }
            .id("end")
        }
        .doneKey($typing).onChange(of: typing) { was, _ in if let was { save(m, was) } }.onDisappear { for k in typed.keys { save(m, k) } }
        .sheet(item: Binding(get: { panel.map { Named(id: $0, name: "") } }, set: { panel = $0?.id })) { PlatSheet(id: $0.id) }
        .asks($ask, role: .destructive) { reset() }
        .animation(.glide, value: m)
    }

    // MARK: 一格一格

    private func text(_ m: Mallset, _ key: String) -> Binding<String> {
        let now = ["name": m.name, "lineId": m.lineId, "intro": m.intro, "deadline": m.deadline][key] ?? ""
        return Binding(get: { typed[key] ?? now }, set: { typed[key] = $0; if wrong == key { wrong = nil } })
    }
    private func field(_ m: Mallset, _ key: String, _ label: String, _ place: String, hint: String, max: Int, lines: Int = 1) -> some View {
        FieldBox(label: label, place: place, text: text(m, key), hint: hint, bad: wrong == key ? "店名不能空白，已經幫你放回原本的名字。" : nil, max: max, lines: lines, low: 84).focused($typing, equals: key).submitLabel(.done).textInputAutocapitalization(key == "lineId" ? .never : .sentences).onSubmit { typing = nil }
    }
    /// 離開那一格就存起來；店名空的就放回原本的
    private func save(_ m: Mallset, _ key: String) {
        guard let v = typed[key] else { return }
        typed[key] = nil
        Task {
            let r = key == "deadline" ? await shell.act("roundEnd", ["text": .str(v)], as: Done.self) : await shell.act("storeText", ["key": .str(key), "text": .str(v)], as: Done.self)
            if let r { if !r.ok { withAnimation { wrong = key } } else if !r.text.isEmpty { shell.say(r.text, icon: "check") } }
        }
    }

    // MARK: 取貨、平台

    private func pickup(_ p: Mallset.Pickup) -> some View {
        HStack(spacing: Room.slim ? 8 : 10) {
            Flip(label: "提供\(p.name)", on: p.on) { v in await shell.act("pickup", ["id": .str(p.id), "on": .bool(v)]); return v }
            VStack(alignment: .leading, spacing: 0) { Text(p.name).leaded(14, 19.6, p.on ? .bold : .medium).foregroundStyle(p.on ? Color.ink : .ink2); Text(p.note).remark() }.lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            NumStep(value: Double(p.fee), step: 5, max: 300, text: p.say, label: "\(p.name)的運費", wide: Room.slim ? 58 : 66) { v in Task { await shell.act("pickup", ["id": .str(p.id), "fee": .int(Int(v))]) } }.opacity(p.on ? 1 : 0.4).disabled(!p.on)
        }
        .padding(.vertical, 10).frame(minHeight: 71)
    }
    private func side(_ p: Mallset.Side) -> some View {
        let on = p.plat.on, lead = "手續費 ", cut = on && p.say.hasPrefix(lead) && p.say.hasSuffix("%")
        return Button { panel = p.plat.id } label: {
            HStack(spacing: 14) {
                PlatDot(p: p.plat, side: 44, on: on)
                Text(p.plat.name).leaded(14, 19.6, on ? .bold : .medium).foregroundStyle(on ? Color.ink : .ink2)
                Spacer(minLength: 0)
                if cut { Text("手續費").remark(); Text(p.say.dropFirst(lead.count)).leaded(14, 19.6, .bold).monospacedDigit() } else { Text(p.say).remark().monospacedDigit() }
                Onward()
            }
            .padding(.vertical, 10).frame(minHeight: 67).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("點了可以改")
    }

    private func move() {
        busy = "move"
        Task {
            if let r = await shell.act("moveOut", [:], as: Done.self) { if r.ok { moved = r.text; shell.say("打包好了，去新手機打開「我的商城」", icon: "check") } else { shell.say(r.text, icon: "info") } }
            busy = ""
        }
    }
    private func reset() {
        busy = "reset"
        Task {
            if let r = await shell.act("mallReset", [:], as: Done.self) { if r.ok { shell.toTab("mall"); shell.say(r.text, icon: "refresh") } else { shell.say(r.text, icon: "alert") } }
            busy = ""
        }
    }
}

/// 去裝潢：貼著自己店面的縮小照
struct DecoCard: View {
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go("decorate") } label: {
            HStack(spacing: 15) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("裝潢我的商城").topic()
                    Text("風格、顏色、招牌、封面、商品怎麼排").leaded(13, 18.85).fixedSize(horizontal: false, vertical: true).padding(.top, 8)
                    HStack(spacing: 3) { Text("去裝潢").leaded(14, 19.6, .bold); Onward(box: 14) }.padding(.top, 12)
                }
                .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                Load("face", ["peek": true, "samples": true]) { (s: Store) in MiniProof(s: s, k: 0.3, high: 146) }.frame(width: 117, height: 146).allowsHitTesting(false).accessibilityHidden(true)
            }
            .padding(.vertical, 22).padding(.leading, 20).padding(.trailing, 16).background { RoundedRectangle(cornerRadius: Round.sheet, style: .continuous).fill(shell.theme["lemon"].soft) }.contentShape(Rectangle())
        }
        .buttonStyle(.card)
    }
}
