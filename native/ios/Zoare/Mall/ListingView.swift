import SwiftUI

/// 上架的商品：照片 → 售價、賺多少、還能賣幾件和開關 → 連結 → 售價怎麼來 → 各平台賣多少、拿多少 → 尺寸 → 開團文案 → 開團圖 → 喊單、下架
struct ListingView: View {
    let id: String
    @Environment(Shell.self) private var shell
    @State private var at = Launch.value("-plat") ?? ""
    @State private var panel = Which.start
    @State private var drop: Sure?
    @State private var day: String?
    @State private var jump = Launch.value("-jump")
    @FocusState private var typing: String?
    private enum Which: String, Identifiable { case pick, measure; var id: String { rawValue }; static var start: Which? { Launch.value("-open").flatMap(Which.init) } }

    var body: some View {
        Load("listing", ["id": .str(id), "at": .str(at)]) { (m: Listing) in
            if let it = m.it { page(it) }
            else { Trouble(icon: "shippingbox", text: "這款已經不在你的商城了\n可能剛剛下架或刪掉了。想再賣，到商品庫上架就好。", label: "去商品庫") { shell.swap(Route("library")) } }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline).doneKey($typing)
    }

    private func page(_ it: Listing.It) -> some View {
        Framed(title: "上架的商品", page: it.page, jump: $jump) { past in
            stage(it).headline(past).accessibilityHidden(true)
        } rest: {
            top(it)
            if it.paused == nil { Part(title: "這個商品的連結", sub: "丟給客人，點開就能直接下單") { LinkBox(id: id) } }
            Part(title: "售價怎麼來") { price(it) }.id("price")
            Part(title: "在哪些平台賣", sub: it.platSay) { plats(it) }.id("plats")
            Part(title: "尺寸規格", sub: "客人在店面和文案都看得到") { size(it) }.id("size")
            Part(title: "開團文案", sub: "每個平台排版不一樣") { copies(it) }.id("copy")
            if let p = it.promo { Part(title: "開團圖", sub: "印上店名的宣傳圖") { promo(p, it) }.id("promo") }
            ending(it).id("end")
        }
        .sheet(item: $panel) { w in switch w { case .pick: PickSheet(listing: id); case .measure: MeasureSheet(id: it.item) } }
        .asks($drop, role: .destructive) { shell.back(); later { Task { await shell.act("listDrop", ["id": .str(id)]) } } }
        .animation(.glide, value: it)
    }

    /// 商品站在那一塊顏色上；照片放在白框裡，女裝直的照片大一點
    private func stage(_ it: Listing.It) -> some View {
        let h = UIScreen.main.bounds.height, high = it.tall ? min(480, max(380, h * 0.54)) : min(330, max(250, h * 0.38)), card = !it.tall && !it.shot.cut
        return Pic(shot: it.shot, size: it.tall ? 480 : 420).padding(card ? 8 : 0).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background { if card { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) } }
            .padding(.horizontal, it.tall ? 8 : 24).frame(height: high - (it.tall ? 28 : 44)).padding(.bottom, it.tall ? 0 : 10)
    }

    // MARK: 現在賣多少、還有幾件

    private func top(_ it: Listing.It) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Nameplate(text: it.title, size: CGFloat(it.big), line: 1.32).accessibilityAddTraits(.isHeader)
            Flow(gap: 10, line: 4, middle: true) { Badge(mark: it.tag); ForEach(it.by, id: \.self) { Text($0).leaded(13, 19.5).foregroundStyle(Color.ink2) } }.padding(.top, 8)
            HStack(alignment: .bottom, spacing: 12) { VStack(alignment: .leading, spacing: 6) { Text("你的售價").remark(); Yen(it.price, 46 * Yen.k(it.price), sign: 15) }.accessibilityElement(children: .combine); Spacer(minLength: 0); GainChip(g: it.gain, big: true) }.padding(.top, 22).padding(.bottom, 10)
            Clean(it.sub).remark().fixedSize(horizontal: false, vertical: true)
            if let w = it.warn { Text(w).leaded(13, 18.85, .bold).foregroundStyle(Color.stamp).fixedSize(horizontal: false, vertical: true).padding(.top, 4) }
            if let p = it.paused {
                VStack(spacing: 8) {
                    NoteBox(text: p.text, icon: "clock", fill: shell.theme["lemon"].soft, bold: false)
                    if let o = p.order { Button("看訂單") { shell.go("order", ["id": .str(o)]) }.buttonStyle(.softWide) }
                    else if let r = it.route { Button("去叫貨") { shell.go(r, ["id": .str(it.item)]) }.buttonStyle(.softWide) }
                }
                .padding(.top, 20)
            } else {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) { Word17(text: it.room).foregroundStyle(it.over ? Color.stamp : .ink); if let s = it.stock { Text(s).remark().monospacedDigit() } }
                    Spacer(minLength: 0)
                    HStack(spacing: 8) {
                        Text(it.on ? "在賣" : "先不賣").leaded(14, 19.6, .bold).contentTransition(.opacity).accessibilityHidden(true)
                        Flip(label: "這款在賣", on: it.on) { v in
                            guard let r = await shell.act("listToggle", ["id": .str(id)], as: Flipped.self) else { return !v }
                            if let w = r.why { shell.say(w, icon: "alert") } else if let s = r.say { shell.say(s, icon: r.on ? "check" : "pause") }
                            return r.on
                        }
                    }
                }
                .padding(.leading, 18).padding(.trailing, 14).padding(.vertical, 10).frame(minHeight: 64).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
                .padding(.top, 20)
            }
        }
        .padding(.top, -12)
    }

    // MARK: 售價怎麼來

    @ViewBuilder private func price(_ it: Listing.It) -> some View {
        if let t = it.ownText {
            Text(t).leaded(15, 24).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            Button { shell.go("ownitem", ["id": .str(it.item)]) } label: { Label("改商品資料", systemImage: "square.and.pencil") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
        } else {
            Seg(list: [.init(id: "formula", name: "照公式算"), .init(id: "own", name: "自己訂價")], at: it.byOwn ? "own" : "formula") { x in if (x == "own") != it.byOwn { Task { await shell.act("listPrice", ["id": .str(id), "own": .bool(x == "own")]) } } }
            if it.byOwn {
                OwnPrice(it: it, typing: $typing) { n in Task { await shell.act("listPrice", ["id": .str(id), "price": .int(n)]) } }
                Button { Task { await shell.act("listPrice", ["id": .str(id)]) } } label: { Label(it.back, systemImage: "arrow.uturn.backward") }.buttonStyle(.softWide)
            } else {
                Button { panel = .pick } label: {
                    HStack(spacing: 12) {
                        OpBox(op: it.formula.op, fill: .paper)
                        VStack(alignment: .leading, spacing: 0) { Text(it.formula.name).leaded(14, 19.6, .bold); Text(it.formula.text).remark() }.multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        HStack(spacing: 0) { Text("換公式").leaded(13, 18.85, .bold); Onward(box: 14) }.fixedSize()
                    }
                    .padding(.leading, 10).padding(.trailing, 14).padding(.vertical, 10).frame(minHeight: 64)
                    .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }.contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityElement(children: .combine)
                MathRows(rows: it.steps.map { .init(text: $0.text, more: $0.more, n: $0.n) }).padding(.top, -4)
            }
            if let f = it.freight { NoteBox(text: f, icon: "scalemass", bold: false) }
        }
    }

    // MARK: 平台

    @ViewBuilder private func plats(_ it: Listing.It) -> some View {
        Flow(gap: 6, line: 0) { ForEach(it.plats) { p in Chip(text: p.name, icon: p.on ? "checkmark" : "plus", on: p.on) { Task { await shell.act("listPlat", ["id": .str(id), "plat": .str(p.id)]) } } } }.padding(.vertical, -5)
        if it.rows.isEmpty { NoteBox(text: "上面點一個平台，就會算出那個平台的售價和你實拿多少。", icon: "info.circle", bold: false) }
        else {
            let u = (Room.wide - 18) / 4.6
            VStack(spacing: 0) {
                HStack(spacing: 6) { Text("平台").frame(width: u * 1.6, alignment: .leading); Text("售價").frame(width: u, alignment: .trailing); Text("手續費").frame(width: u * 0.9, alignment: .trailing); Text(it.last).frame(width: u * 1.1, alignment: .trailing) }.leaded(12, 16.8).foregroundStyle(Color.ink2).frame(minHeight: 30).accessibilityHidden(true)
                ForEach(it.rows, id: \.plat.id) { r in
                    Hair()
                    HStack(spacing: 6) {
                        HStack(spacing: 8) { PlatDot(p: r.plat); VStack(alignment: .leading, spacing: 0) { Text(r.plat.name).leaded(13, 18.2, .bold).minimumScaleFactor(0.75); Text(r.plat.fee).leaded(12, 16.8).foregroundStyle(Color.ink2) } }.frame(width: u * 1.6, alignment: .leading)
                        Text(r.price).leaded(13, 18.2, .bold).frame(width: u, alignment: .trailing)
                        Text(r.cut).leaded(13, 18.2).frame(width: u * 0.9, alignment: .trailing)
                        HStack(spacing: 3) { if r.low { Image(systemName: "exclamationmark.triangle").font(.system(size: 11, weight: .semibold)) }; Text("\(r.minus ? "−" : "")\(comma(r.keep))").leaded(.fat, r.keep > 9999 ? 18 : 21, 21) }.foregroundStyle(r.low ? Color.stamp : .ink).frame(width: u * 1.1, alignment: .trailing)
                    }
                    .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText()).padding(.vertical, 9).frame(minHeight: 62)
                    .accessibilityElement(children: .ignore).accessibilityLabel("\(r.plat.name)，售價 \(r.price)，手續費 \(r.cut)，\(it.last) \(r.minus ? "賠 " : "")\(nt(r.keep))")
                }
            }
        }
    }

    // MARK: 尺寸

    @ViewBuilder private func size(_ it: Listing.It) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if let c = it.chart { SizeGrid(t: c) }
            if let s = it.size { SizePart(s: s) }
            if let n = it.none { NoteBox(text: n, icon: "info.circle", bold: false) }
            Clean(it.sizeText).remark().fixedSize(horizontal: false, vertical: true)
            if !it.edit.isEmpty { Button { if it.own { shell.go("ownitem", ["id": .str(it.item)]) } else { panel = .measure } } label: { Label(it.edit, systemImage: it.own || it.measured ? "square.and.pencil" : "plus") }.buttonStyle(.softWide) }
        }
    }

    // MARK: 文案

    @ViewBuilder private func copies(_ it: Listing.It) -> some View {
        FieldBox(label: "結單日（會寫進文案）", place: "例：週日 23:59", text: Binding(get: { day ?? it.deadline }, set: { day = $0 }), max: it.deadlineMax).focused($typing, equals: "day")
            .task(id: day) { guard let day, day != it.deadline else { return }; try? await Task.sleep(for: .milliseconds(200)); if !Task.isCancelled { await shell.act("deadline", ["text": .str(day)]) } }
        if it.tabs.isEmpty { NoteBox(text: "先選至少一個平台，才有那個平台的文案。", icon: "info.circle", bold: false) }
        else {
            VStack(alignment: .leading, spacing: 7) {
                ScrollView(.horizontal) { HStack(spacing: 6) { ForEach(it.tabs) { t in Chip(text: t.name, icon: nil, on: t.id == it.at) { at = t.id } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side).padding(.top, -5)
                Box(pad: 18) { VStack(alignment: .leading, spacing: 12) {
                    Text(it.copy).leaded(15, 25.5).textSelection(.enabled).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).contentTransition(.opacity)
                    if !it.copyOk { NoteBox(text: "文案裡出現了不該給客人看的字，複製前請先檢查。", icon: "exclamationmark.triangle", fill: shell.theme["lemon"].soft, bold: false) }
                    Button { copy(it.copy, shell, say: it.copied) } label: { Label("複製文案", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .ink, wide: true))
                } }
            }
        }
    }

    // MARK: 開團圖

    private func promo(_ p: Listing.Promo, _ it: Listing.It) -> some View {
        HStack(alignment: .center, spacing: 18) {
            VStack(spacing: 0) {
                Pic(shot: it.shot, size: 130, fill: !it.shot.cut).padding(it.shot.cut ? 13 : 0).frame(width: 132, height: 128).background(Color.shelf).clipped()
                Text(p.store).leaded(.song, 14, 20).lineLimit(1).truncationMode(.tail).foregroundStyle(Color.paper).padding(.horizontal, 8).frame(width: 132, height: 30).background(Color.ink)
            }
            .clipShape(RoundedRectangle(cornerRadius: Round.box, style: .continuous)).accessibilityElement(children: .ignore).accessibilityLabel("開團圖示意：商品圖下面印著你的店名")
            VStack(alignment: .leading, spacing: 8) {
                Text(p.head).leaded(12, 16.2, .bold).padding(.horizontal, 8).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.shelf) }
                Clean(p.text).remark().fixedSize(horizontal: false, vertical: true)
                if let u = p.url.flatMap(URL.init(string:)) { Link(p.open, destination: u).buttonStyle(ZoButton(kind: p.can ? .ink : .ghost)) } else { Text(p.soon).leaded(13, 18.85, .bold).fixedSize(horizontal: false, vertical: true) }
                if let t = p.more { Button { shell.go("member") } label: { GoText(t).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
            }
        }
    }

    // MARK: 喊單、下架

    private func ending(_ it: Listing.It) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Button { shell.go("plusone") } label: {
                HStack(spacing: 12) { VStack(alignment: .leading, spacing: 4) { Word17(text: "這款的喊單"); Text(it.said).remark() }; Spacer(minLength: 0); if it.n > 0 { TallyMark(n: it.n, side: 22) }; Onward() }
                    .padding(.leading, 18).padding(.trailing, 14).padding(.vertical, 16).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            }
            .buttonStyle(.card).accessibilityElement(children: .combine)
            HStack(spacing: 14) {
                if let r = it.route { Button { shell.go(r, ["id": .str(it.item)]) } label: { IconLink(icon: "bag", text: "再叫一次貨") }; Spacer(minLength: 0) }
                Button { drop = it.drop } label: { IconLink(icon: "trash", text: "下架這款").foregroundStyle(Color.stamp) }
            }
            .buttonStyle(.card)
        }
    }
}

/// 自己訂價：左右加減 10 元，中間直接打
private struct OwnPrice: View {
    let it: Listing.It
    var typing: FocusState<String?>.Binding
    let set: (Int) -> Void
    @State private var text: String?
    var body: some View {
        let empty = text == "" || text == "0", typed = Binding(get: { text ?? String(it.price) }, set: { text = $0 })
        VStack(alignment: .leading, spacing: 6) {
            Text("你要賣多少（新台幣）").leaded(14, 19.6, .bold).accessibilityHidden(true)
            HStack(spacing: 6) {
                step("minus", -10, it.price > 10)
                HStack(spacing: 6) { TextField("0", text: typed, prompt: Text("0").foregroundStyle(Color.ink2)).digits(typed, max: String(it.most).count).font(.fat(28)).keyboardType(.numberPad).multilineTextAlignment(.center).focused(typing, equals: "price").accessibilityLabel("你要賣多少，新台幣"); Text("元").leaded(14, 19.6, .bold).foregroundStyle(Color.ink2) }
                    .padding(.horizontal, 12).frame(minHeight: 56).background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(Color.paper) }.overlay { RoundedRectangle(cornerRadius: Round.field, style: .continuous).strokeBorder(empty ? Color.stamp : .hair2, lineWidth: empty ? 2 : 1) }
                step("plus", 10, it.price < it.most)
            }
            Text(empty ? "輸入大於 0 的金額" : it.hint).leaded(13, 18.85, empty || it.low ? .bold : .medium).foregroundStyle(empty || it.low ? Color.stamp : .ink2).fixedSize(horizontal: false, vertical: true)
        }
        .onChange(of: text) { _, t in if let n = t.flatMap({ Int($0) }), n > 0, n != it.price { set(n) } }
        .onChange(of: typing.wrappedValue) { _, k in if k != "price" { text = nil } }.sensoryFeedback(.selection, trigger: it.price)
    }
    private func step(_ icon: String, _ by: Int, _ on: Bool) -> some View {
        Button { text = nil; set(min(it.most, max(10, it.price + by))) } label: { Image(systemName: icon).font(.system(size: 16, weight: .semibold)).frame(width: 50, height: 56).background { Capsule().fill(Color.shelf) }.contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.35).accessibilityLabel(by < 0 ? "減 10 元" : "加 10 元")
    }
}
