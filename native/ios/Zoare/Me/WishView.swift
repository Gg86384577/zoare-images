import PhotosUI
import SwiftUI

/// 許願：哪一區、大概幾個、什麼時候訂、想要什麼 → 送出；另一邊看我許過的願和回覆
struct WishView: View {
    @State var zone: String
    @State var tab: String                       // ask 我要許願｜mine 我的許願
    var body: some View {
        Load("wish", ["zone": .str(zone)]) { (m: Wish) in WishBody(m: m, zone: $zone, tab: $tab) }
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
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
    private struct Out: Decodable { var text: String?, field: String?, why: String? }

    var body: some View {
        Paged(title: "許願", page: "cover", jump: $jump) {
            ForEach(m.lead, id: \.self) { Text($0).font(.subheadline.weight(.medium)).padding(.top, 2) }
            Seg(list: [.init(id: "ask", name: "我要許願"), .init(id: "mine", name: m.n > 0 ? "我的許願（\(m.n)）" : "我的許願", dot: m.fresh > 0 && tab != "mine")], at: tab, back: .white.opacity(0.5)) { tab = $0 }.padding(.top, 16)
        } rest: {
            if tab == "mine" { mine } else { form }
        }
        .dock {
            Group { if tab == "mine" { Button("再許一個願") { tab = "ask" }.buttonStyle(.inkTall) } else { Button { send() } label: { if busy { HStack(spacing: 9) { ProgressView().tint(.white); Text("送出中…") } } else { Text("送出許願") } }.buttonStyle(.inkTall).disabled(busy) } }
                .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
        }
        .sheet(item: $line) { LineSheet(ask: $0) }
        .confirmationDialog(drop?.drop.title ?? "", isPresented: Binding(get: { drop != nil }, set: { if !$0 { drop = nil } }), titleVisibility: .visible, presenting: drop) { w in
            Button(w.drop.yes, role: .destructive) { Task { if let o = await shell.act("wishDrop", ["id": .str(w.id)], as: Out.self) { shell.say(o.text ?? "拿掉了", icon: "trash") } } }
            Button(w.drop.no, role: .cancel) {}
        } message: { w in Text(w.drop.text) }
        .onChange(of: tab, initial: true) { _, t in if t == "mine", m.fresh > 0 { Task { try? await Task.sleep(for: .seconds(1.5)); await shell.act("wishRead") } } }
        .sensoryFeedback(.error, trigger: no)
    }

    // MARK: 我要許願

    private var here: Wish.Zone? { m.zones.first { $0.id == m.zone } }
    private var form: some View {
        VStack(alignment: .leading, spacing: 34) {
            ask(1, m.say.zone, done: true) { Seg(list: m.zones.map { .init(id: $0.id, name: $0.name) }, at: m.zone) { zone = $0; rid = "" } }
            if m.zone == "daigou" { ask(nil, m.say.from, done: true) { chips(m.from, at: from) { from = $0 } } }
            ask(2, here?.ask ?? "", done: !qty.isEmpty, id: "qty", hint: m.say.qtyHint) {
                HStack { TextField(m.say.qtyPlace, text: Binding(get: { qty }, set: { qty = String($0.filter(\.isNumber).prefix(4)); touched("qty") })).font(.body).keyboardType(.numberPad).accessibilityLabel(here?.ask ?? ""); Text("個").foregroundStyle(Color.ink2) }.box(bad: field == "qty").frame(maxWidth: 230)
                Flow { ForEach(here?.quick ?? [], id: \.self) { n in Chip(text: "\(n) 個", on: qty == "\(n)") { qty = "\(n)"; touched("qty") } } }
            }
            ask(3, m.say.when, done: !when.isEmpty, id: "when", hint: m.say.whenHint) { chips(m.when, at: when) { when = $0; touched("when") } }
            ask(4, m.say.text, done: !text.isEmpty, id: "text", hint: "\(text.count)／\(m.max.text) 個字") {
                TextField(m.say.textPlace, text: Binding(get: { text }, set: { text = String($0.prefix(m.max.text)); touched("text") }), axis: .vertical).lineLimit(3...8).font(.body).box(bad: field == "text").accessibilityLabel(m.say.text)
            }
            FieldBox(label: m.say.link, place: m.say.linkPlace, text: Binding(get: { link }, set: { link = $0; touched("link") }), hint: m.say.linkHint, bad: field == "link" ? why : nil, max: 2000, keys: .URL).id("link")
            photo.id("pic")
            if let d = m.demo { Text(d).font(.note).foregroundStyle(Color.ink2) }
        }
    }
    private func ask<C: View>(_ n: Int?, _ title: String, done: Bool, id: String = "", hint: String? = nil, @ViewBuilder content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack(spacing: 9) { if let n { Num(n: n, size: 24, on: done) }; Text(title).font(.body.weight(.bold)) }.accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
            content()
            if !id.isEmpty, field == id { Label(why, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) } else if let hint { Text(hint).font(.note).foregroundStyle(Color.ink2) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).id(id.isEmpty ? title : id)
    }
    private func chips(_ list: [Named], at: String, pick: @escaping (String) -> Void) -> some View { Flow { ForEach(list) { x in Chip(text: x.name, on: x.id == at) { pick(x.id) } } } }
    private var photo: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text(m.say.pic).font(.body.weight(.bold))
            PhotoField(pic: Binding(get: { pic }, set: { pic = $0; touched("pic") }), hint: m.say.picHint, most: m.max.pic)
            if field == "pic" { Label(why, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) }
        }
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
        if m.list.isEmpty { VStack(alignment: .leading, spacing: 6) { Text(m.none.title).font(.ming(23)); Text(m.none.text).font(.body).foregroundStyle(Color.ink2) }.padding(.vertical, 20) }
        else { VStack(alignment: .leading, spacing: 14) { ForEach(m.list) { one($0).transition(.opacity.combined(with: .scale(scale: 0.96))) }; Text(m.foot).font(.note).foregroundStyle(Color.ink2).padding(.top, 4) } }
    }
    private func one(_ w: Wish.One) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack { Text(w.label).font(.caption.weight(.bold)).padding(.horizontal, 9).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(w.good ? shell.theme["lemon"].vivid : .shelf) }; Spacer(minLength: 8); Text(w.where).font(.note).foregroundStyle(Color.ink2) }
            HStack(alignment: .top, spacing: 13) {
                if let i = w.img { WishPic(src: i).frame(width: 64, height: 64) }
                VStack(alignment: .leading, spacing: 3) {
                    Text(w.text).font(.subheadline.weight(.bold))
                    Text(w.plan).font(.note).foregroundStyle(Color.ink2)
                    if let u = w.link.flatMap(URL.init(string:)) { Link(destination: u) { Text(w.host.isEmpty ? "看連結" : w.host).font(.note).underline().frame(minHeight: 32) } }
                }
            }
            if let s = w.said { VStack(alignment: .leading, spacing: 4) { Text(s.head).font(.caption.weight(.bold)); Text(s.text).font(.subheadline) }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }.accessibilityElement(children: .combine) }
            HStack(spacing: 10) {
                if let i = w.item { Button { shell.go(i.route, ["id": .str(i.id)]) } label: { Label("去看商品", systemImage: "arrow.right") }.buttonStyle(.soft) }
                else if let a = w.ask { Button { line = a } label: { Label("用 LINE 說要訂", systemImage: "message") }.buttonStyle(.soft) }
                else if let t = w.wait { Text(t).font(.note).foregroundStyle(Color.ink2) }
                Spacer(minLength: 4)
                UnderLink("拿掉") { drop = w }
            }
        }
        .padding(17).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.paper) }.overlay { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }
    }
}
private extension View {
    func box(bad: Bool) -> some View { padding(.horizontal, 15).padding(.vertical, 14).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(bad ? Color.stamp : .hair2, lineWidth: bad ? 2 : 1) } }
}
/// 許願單上的小圖：自己傳的照片（data:）、已經上架的商品照片、伺服器上的照片
private struct WishPic: View {
    let src: String
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        Group {
            if src.hasPrefix("data:"), let d = src.split(separator: ",", maxSplits: 1).last.flatMap({ Data(base64Encoded: String($0)) }), let im = UIImage(data: d) { Image(uiImage: im).resizable().scaledToFill() }
            else { Pic(shot: Shot(src: src, cut: src.contains("/cut/"), r: 1, pg: "cover"), size: 64, shadow: false).padding(src.contains("/cut/") ? 4 : 0) }
        }
        .frame(width: 64, height: 64).background { shape.fill(Color.shelf) }.clipShape(shape).accessibilityHidden(true)
    }
}

/// 選一張照片：縮小、壓到放得進去的大小
struct PhotoField: View {
    @Binding var pic: String                     // data:image/jpeg;base64,…；空的就是沒有
    let hint: String, most: Int
    @Environment(Shell.self) private var shell
    @State private var item: PhotosPickerItem?
    @State private var seen: UIImage?
    @State private var busy = false
    var body: some View {
        HStack(spacing: 16) {
            RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf).frame(width: 96, height: 96)
                .overlay { if let seen { Image(uiImage: seen).resizable().scaledToFill() } else if busy { ProgressView() } else { Image(systemName: "photo").font(.system(size: 23)).foregroundStyle(Color.ink2) } }
                .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous)).accessibilityLabel(seen == nil ? "還沒選照片" : "選好的照片")
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 14) {
                    PhotosPicker(selection: $item, matching: .images) { Label(seen == nil ? "選照片" : "換一張", systemImage: "camera") }.buttonStyle(.soft)
                    if seen != nil { UnderLink("拿掉") { seen = nil; item = nil; pic = "" } }
                }
                Text(hint).font(.note).foregroundStyle(Color.ink2)
            }
        }
        .onChange(of: item) { _, i in if let i { load(i) } }
        .onChange(of: pic) { _, p in if p.isEmpty { seen = nil; item = nil } }
    }
    private func load(_ i: PhotosPickerItem) {
        busy = true
        Task {
            if let d = try? await i.loadTransferable(type: Data.self), let im = UIImage(data: d), let out = Self.pack(im, most) { seen = out.0; pic = out.1 } else { shell.say("這張照片讀不出來，換一張試試", icon: "alert") }
            busy = false
        }
    }
    /// 長邊最多 1000，再一點一點壓，直到整串字放得進去
    static func pack(_ im: UIImage, _ most: Int) -> (UIImage, String)? {
        for side in [1000.0, 800, 600, 420] {
            let k = min(1, side / max(im.size.width, im.size.height, 1)), size = CGSize(width: max(1, (im.size.width * k).rounded()), height: max(1, (im.size.height * k).rounded()))
            let f = UIGraphicsImageRendererFormat()
            f.scale = 1
            f.opaque = true
            let small = UIGraphicsImageRenderer(size: size, format: f).image { c in UIColor.white.setFill(); c.fill(CGRect(origin: .zero, size: size)); im.draw(in: CGRect(origin: .zero, size: size)) }
            for q in [0.82, 0.68, 0.54] { if let d = small.jpegData(compressionQuality: q) { let s = "data:image/jpeg;base64," + d.base64EncodedString(); if s.count <= most { return (small, s) } } }
        }
        return nil
    }
}
