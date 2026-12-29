import SwiftUI

/// 許願：哪一區、大概幾個、什麼時候訂、想要什麼 → 送出；另一邊看我許過的願和回覆
struct WishView: View {
    @State var zone: String
    @State var tab: String                       // ask 我要許願｜mine 我的許願
    var body: some View {
        Load("wish", ["zone": .str(zone)]) { (m: Wish) in WishBody(m: m, zone: $zone, tab: $tab) }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
}

private struct WishBody: View {
    let m: Wish
    @Binding var zone: String
    @Binding var tab: String
    @Environment(Shell.self) private var shell
    @State private var from = "jp"
    @State private var qty = ""
    @State private var when = ""
    @State private var text = ""
    @State private var link = ""
    @State private var pic = ""
    @State private var rid = ""                  // 這一次送出的編號：沒收到回應再按一次，不會變成兩個
    @State private var field = ""                // 哪一題沒填好
    @State private var why = ""
    @State private var jump: String?
    @State private var busy = false
    @State private var no = 0
    @State private var line: Ask?
    @State private var drop: Wish.One?
    @FocusState private var typing: Bool
    private struct Out: Decodable { var text: String?, field: String?, why: String? }

    var body: some View {
        Paged(title: "許願", page: m.zone, jump: $jump) {
            Lead("**\(m.lead.first ?? "")**\n\(m.lead.dropFirst().joined(separator: "\n"))")
            Seg(list: [.init(id: "ask", name: "我要許願"), .init(id: "mine", name: m.n > 0 ? "我的許願（\(m.n)）" : "我的許願", dot: m.fresh > 0 && tab != "mine")], at: tab, back: .white.opacity(0.55), dim: .ink3) { tab = $0 }.padding(.top, 14)
        } rest: {
            if tab == "mine" { mine } else { form }
        }
        .dock(float: true) {
            FloatOne {
                if tab == "mine" { Button("再許一個願") { tab = "ask" }.buttonStyle(.inkTall) }
                else { Button { send() } label: { if busy { HStack(spacing: 9) { ProgressView().tint(.white); Text("送出中…") } } else { Text("送出許願") } }.buttonStyle(.inkTall).disabled(busy) }
            }
        }
        .sheet(item: $line) { LineSheet(ask: $0) }
        .confirmationDialog(drop?.drop.title ?? "", isPresented: Binding(get: { drop != nil }, set: { if !$0 { drop = nil } }), titleVisibility: .visible, presenting: drop) { w in
            Button(w.drop.yes, role: .destructive) { Task { if let o = await shell.act("wishDrop", ["id": .str(w.id)], as: Out.self) { shell.say(o.text ?? "拿掉了", icon: "trash") } } }
            Button(w.drop.no, role: .cancel) {}
        } message: { w in Text(w.drop.text) }
        .drafting(![qty, when, text, link, pic].allSatisfy(\.isEmpty))          // 切去看「我的許願」，打的字還在，一樣算
        .onChange(of: tab, initial: true) { _, t in if t == "mine", m.fresh > 0 { Task { try? await Task.sleep(for: .seconds(1.5)); await shell.act("wishRead") } } }
        .onChange(of: tab) { jump = "framed-top" }          // 換一邊就從頭看
        .sensoryFeedback(.error, trigger: no)
    }

    // MARK: 我要許願

    private var here: Wish.Zone? { m.zones.first { $0.id == m.zone } }
    @ViewBuilder private var form: some View {
        VStack(alignment: .leading, spacing: 16) {
            ask(1, m.say.zone, done: true) { Seg(list: m.zones.map { .init(id: $0.id, name: $0.name) }, at: m.zone) { zone = $0; rid = "" } }
            if m.zone == "daigou" { ask(nil, m.say.from) { chips(m.from, at: from) { from = $0; rid = "" } } }
            ask(2, here?.ask ?? "", done: (Int(qty) ?? 0) > 0, id: "qty", hint: m.say.qtyHint) {
                many
                Flow(gap: 6, line: 0) { ForEach(here?.quick ?? [], id: \.self) { n in Chip(text: "\(n) 個", on: qty == "\(n)") { qty = "\(n)"; touched("qty") } } }.padding(.vertical, -5)
            }
            ask(3, m.say.when, done: !when.isEmpty, id: "when", hint: m.say.whenHint) { chips(m.when, at: when, bad: field == "when") { when = $0; touched("when") } }
        }
        VStack(alignment: .leading, spacing: 16) {
            ask(4, m.say.text, done: text.filter { !$0.isWhitespace }.count >= 2, id: "text", says: false) {
                FieldBox(label: m.say.text, place: m.say.textPlace, text: Binding(get: { text }, set: { text = $0; touched("text") }), hint: "\(text.count)／\(m.max.text) 個字", bad: field == "text" ? why : nil, max: m.max.text, lines: 3, quiet: true)
            }
            ask(nil, m.say.link, id: "link", says: false) {
                FieldBox(label: m.say.link, place: m.say.linkPlace, text: Binding(get: { link }, set: { link = $0; touched("link") }), hint: m.say.linkHint, bad: field == "link" ? why : nil, max: 2000, keys: .URL, quiet: true)
            }
            ask(nil, m.say.pic, id: "pic") { PhotoField(pic: Binding(get: { pic }, set: { pic = $0; touched("pic") }), hint: m.say.picHint, most: m.max.pic) }
            if let d = m.demo { Text(d).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }
        }
    }
    /// 一題：題號（一定要答的才有，答好了變黑底）、題目、內容、下面一句話。says＝沒填好的那句話寫在這裡（填寫格自己會寫的就不用）
    private func ask<C: View>(_ n: Int?, _ title: String, done: Bool = false, id: String = "", hint: String? = nil, says: Bool = true, @ViewBuilder content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) { if let n { Num(n: n, size: 20, on: done, word: 12) }; Text(title).leaded(15, 21, .bold) }.accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            content()
            if says, !id.isEmpty, field == id { Wrong(why) } else if let hint { Text(hint).remark() }
        }
        .frame(maxWidth: .infinity, alignment: .leading).id(id.isEmpty ? title : id)
    }
    /// 大概幾個：字大一點
    private var many: some View {
        let bad = field == "qty", shape = RoundedRectangle(cornerRadius: Round.field, style: .continuous)
        return HStack(spacing: 8) {
            TextField(here?.ask ?? "", text: Binding(get: { qty }, set: { qty = String($0.filter(\.isNumber).prefix(4)); touched("qty") }), prompt: Text(m.say.qtyPlace).foregroundStyle(Color.ink2)).plain(20, .bold).keyboardType(.numberPad).focused($typing)
            Text("個").leaded(14, 19.6, .bold).foregroundStyle(Color.ink2).accessibilityHidden(true)
        }
        .padding(.leading, 14).padding(.trailing, 12).frame(minHeight: 50).background { shape.fill(Color.paper) }
        .overlay { shape.strokeBorder(bad ? Color.stamp : typing ? .ink : .hair2, lineWidth: bad || typing ? 2 : 1) }.frame(maxWidth: 220)
    }
    private func chips(_ list: [Named], at: String, bad: Bool = false, pick: @escaping (String) -> Void) -> some View {
        Flow(gap: 6, line: 0) { ForEach(list) { x in Chip(text: x.name, on: x.id == at) { pick(x.id) } } }
            .padding(.horizontal, bad ? 6 : 0).overlay { if bad { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.stamp, lineWidth: 2) } }.padding(.vertical, bad ? 0 : -5)
    }
    private func touched(_ f: String) { rid = ""; if field == f { withAnimation(.slap) { field = "" } } }

    private func send() {
        guard !busy else { return }
        if rid.isEmpty { rid = String(UUID().uuidString.lowercased().filter { $0 != "-" }.prefix(14)) }
        busy = true
        let d: Args = ["zone": .str(m.zone), "from": .str(from), "text": .str(text), "qty": .str(qty), "when": .str(when), "link": .str(link), "pic": .str(pic), "rid": .str(rid)]
        Task {
            let o = await shell.act("wishSend", d, as: Out.self)
            busy = false
            if let f = o?.field { no += 1; withAnimation(.slap) { field = f; why = o?.why ?? "" }; shell.say(o?.why ?? "還有一題沒填好", icon: "alert"); jump = f }
            else if let t = o?.text { shell.say(t, icon: "star"); qty = ""; when = ""; text = ""; link = ""; pic = ""; rid = ""; withAnimation(.glide) { tab = "mine" } }
        }
    }

    // MARK: 我的許願

    @ViewBuilder private var mine: some View {
        if m.list.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: "star").font(.system(size: 29, weight: .light)).foregroundStyle(Color.ink2).frame(width: 36, height: 36, alignment: .leading).accessibilityHidden(true)
                Word17(text: m.none.title, size: 20, tall: 26)
                Clean(m.none.text).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true)
            }
            .padding(.top, 30).padding(.bottom, 24)
        } else {
            VStack(alignment: .leading, spacing: 16) {
                VStack(spacing: 12) { ForEach(m.list) { one($0).transition(.opacity.combined(with: .scale(scale: 0.96))) } }
                Text(m.foot).remark()
            }
        }
    }
    /// 一個願一張白卡。找到了、上架了＝等你：標籤和我們的回覆那一塊是淡黃色
    private func one(_ w: Wish.One) -> some View {
        let shape = RoundedRectangle(cornerRadius: Round.tile, style: .continuous)
        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) { if w.good { Slip(text: w.label) } else { Badge(mark: Mark(k: "now", t: w.label)) }; Spacer(minLength: 0); Text(w.where).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2) }
            HStack(alignment: .top, spacing: 12) {
                if let i = w.img { WishPic(src: i) }
                VStack(alignment: .leading, spacing: 4) {
                    Text(w.text).leaded(14, 21, .bold).fixedSize(horizontal: false, vertical: true)
                    Clean(w.plan).leaded(12, 17.4).foregroundStyle(Color.ink2)
                    if let u = w.link.flatMap(URL.init(string:)) { Link(destination: u) { HStack(spacing: 5) { Image(systemName: "link").font(.system(size: 12, weight: .semibold)); Ruled(text: w.host.isEmpty ? "看連結" : w.host, size: 12) }.frame(minHeight: 44).contentShape(Rectangle()) }.foregroundStyle(Color.ink) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let s = w.said {
                VStack(alignment: .leading, spacing: 4) { Text(s.head).leaded(12, 16.8, .semibold); Text(s.text).leaded(14, 22.4).fixedSize(horizontal: false, vertical: true) }
                    .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
                    .background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(w.good ? shell.theme["lemon"].soft : .shelf) }.accessibilityElement(children: .combine)
            }
            HStack(spacing: 8) {
                if let i = w.item { act("去看商品", "arrow.right") { shell.go(i.route, ["id": .str(i.id)]) } }
                if let a = w.ask { act("用 LINE 說要訂", "message") { line = a } }
                if let t = w.wait { Text(t).leaded(12, 17.4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
                Spacer(minLength: 0)
                UnderLink("拿掉", size: 14) { drop = w }.accessibilityLabel("拿掉許願：\(w.text.prefix(20))")
            }
            .padding(.top, -4)
        }
        .padding(EdgeInsets(top: 16, leading: 16, bottom: 8, trailing: 16)).background { shape.fill(Color.paper) }.overlay { shape.strokeBorder(Color.hair, lineWidth: 1) }
    }
    private func act(_ text: String, _ icon: String, run: @escaping () -> Void) -> some View { Button(action: run) { HStack(spacing: 8) { Image(systemName: icon).imageScale(.medium); Text(text) } }.buttonStyle(ZoButton(kind: .soft, small: true)) }
}
/// 許願單上的小圖：自己傳的照片（data:）、已經上架的商品照片、伺服器上的照片。整張放進格子裡，不裁
private struct WishPic: View {
    let src: String
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Round.box, style: .continuous)
        Group {
            if src.hasPrefix("data:"), let d = src.split(separator: ",", maxSplits: 1).last.flatMap({ Data(base64Encoded: String($0)) }), let im = UIImage(data: d) { Image(uiImage: im).resizable().scaledToFit() }
            else { Pic(shot: Shot(src: src, cut: src.contains("/cut/"), r: 1, pg: "cover"), size: 64, shadow: false, wash: .shelf).padding(src.contains("/cut/") ? 6 : 0) }
        }
        .frame(width: 64, height: 64).background { shape.fill(Color.shelf) }.clipShape(shape).accessibilityHidden(true)
    }
}

/// 許願附的一張照片
struct PhotoField: View {
    @Binding var pic: String                     // data:image/jpeg;base64,…；空的就是沒有
    let hint: String, most: Int
    @State private var seen: UIImage?
    var body: some View {
        HStack(spacing: 16) {
            RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf).frame(width: 96, height: 96)
                .overlay { if let seen { Image(uiImage: seen).resizable().scaledToFit() } else { Image(systemName: "photo").font(.system(size: 21, weight: .light)).foregroundStyle(Color.ink2) } }
                .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous)).accessibilityLabel(seen == nil ? "還沒選照片" : "選好的照片")
            VStack(alignment: .leading, spacing: 6) {
                PhotoButton(kind: .wish, label: seen == nil ? "選照片" : "換一張", most: most) { r in seen = r.seen; pic = r.url }
                if seen != nil { UnderLink("不用照片", size: 15) { seen = nil; pic = "" } } else { Text(hint).remark() }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .onChange(of: pic) { _, p in if p.isEmpty { seen = nil } }
    }
}
