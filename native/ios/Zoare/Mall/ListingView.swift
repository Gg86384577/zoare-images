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
        .background(Color.paper).navigationBarTitleDisplayMode(.inline).doneKey($typing)
    }

    private func page(_ it: Listing.It) -> some View {
        Framed(title: "上架的商品", page: it.page, jump: $jump) { past in
            Pic(shot: it.shot, size: 420).frame(maxWidth: .infinity).frame(height: it.tall ? 330 : 250).clipShape(RoundedRectangle(cornerRadius: it.shot.cut ? 0 : 18, style: .continuous)).padding(.horizontal, 20).headline(past).accessibilityHidden(true)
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

    // MARK: 現在賣多少、還有幾件

    private func top(_ it: Listing.It) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(it.title).font(.ming(28, .largeTitle)).lineSpacing(3).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Flow(gap: 10) { Badge(mark: it.tag); ForEach(it.by, id: \.self) { Text($0).font(.note).foregroundStyle(Color.ink2).frame(minHeight: 24) } }
            HStack(alignment: .bottom, spacing: 12) { VStack(alignment: .leading, spacing: 2) { Text("你的售價").font(.note).foregroundStyle(Color.ink2); Price(n: it.price, size: 46) }.accessibilityElement(children: .combine); Spacer(minLength: 0); GainChip(g: it.gain, big: true).padding(.bottom, 8) }.padding(.top, 8)
            Text(it.sub).font(.note).foregroundStyle(Color.ink2)
            if let w = it.warn { Label(w, systemImage: "exclamationmark.triangle").font(.note.weight(.bold)).foregroundStyle(Color.stamp) }
            if let p = it.paused {
                Box(fill: shell.theme["lemon"].soft, pad: 16) { VStack(alignment: .leading, spacing: 12) {
                    Label(p.text, systemImage: "clock").font(.subheadline)
                    if let o = p.order { Button("看訂單") { shell.go("order", ["id": .str(o)]) }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)) }
                    else if let r = it.route { Button("去叫貨") { shell.go(r, ["id": .str(it.item)]) }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)) }
                } }.padding(.top, 8)
            } else {
                Box { HStack(spacing: 14) {
                    VStack(alignment: .leading, spacing: 3) { Text(it.room).font(.ming(18, .headline)).foregroundStyle(it.over ? Color.stamp : .ink); if let s = it.stock { Text(s).font(.note).foregroundStyle(Color.ink2).monospacedDigit() } }
                    Spacer(minLength: 0)
                    Text(it.on ? "在賣" : "先不賣").font(.subheadline.weight(.bold)).contentTransition(.opacity).accessibilityHidden(true)
                    Flip(label: "這款在賣", on: it.on) { v in
                        guard let r = await shell.act("listToggle", ["id": .str(id)], as: Flipped.self) else { return !v }
                        if let w = r.why { shell.say(w, icon: "alert") } else if let s = r.say { shell.say(s, icon: r.on ? "check" : "pause") }
                        return r.on
                    }
                } }
                .padding(.top, 8)
            }
        }
    }

    // MARK: 售價怎麼來

    @ViewBuilder private func price(_ it: Listing.It) -> some View {
        if let t = it.ownText {
            Text(t).font(.subheadline).foregroundStyle(Color.ink2).lineSpacing(4)
            Button { shell.go("ownitem", ["id": .str(it.item)]) } label: { Label("改商品資料", systemImage: "square.and.pencil") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
        } else {
            Seg(list: [.init(id: "formula", name: "照公式算"), .init(id: "own", name: "自己訂價")], at: it.byOwn ? "own" : "formula") { x in if (x == "own") != it.byOwn { Task { await shell.act("listPrice", ["id": .str(id), "own": .bool(x == "own")]) } } }
            if it.byOwn {
                OwnPrice(it: it, typing: $typing) { n in Task { await shell.act("listPrice", ["id": .str(id), "price": .int(n)]) } }
                Button { Task { await shell.act("listPrice", ["id": .str(id)]) } } label: { Label(it.back, systemImage: "arrow.uturn.backward") }.buttonStyle(.softWide)
            } else {
                Button { panel = .pick } label: {
                    HStack(spacing: 13) { OpBox(op: it.formula.op); VStack(alignment: .leading, spacing: 3) { Text(it.formula.name).font(.subheadline.weight(.bold)); Text(it.formula.text).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); GoText("換公式") }.padding(.vertical, 6).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityElement(children: .combine)
                VStack(spacing: 0) {
                    ForEach(Array(it.steps.enumerated()), id: \.offset) { i, s in
                        let last = i == it.steps.count - 1
                        if i > 0 { Hair() }
                        HStack(spacing: 12) { Num(n: i + 1, size: 28, on: last); (Text(s.text) + Text(s.more).foregroundStyle(Color.ink2)).font(.subheadline).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 4); if !s.n.isEmpty { Text(s.n).font(.fat(last ? 28 : 21)).contentTransition(.numericText()) } }.padding(.vertical, 9).accessibilityElement(children: .combine)
                    }
                }
            }
            if let f = it.freight { Box(pad: 14) { Label(f, systemImage: "scalemass").font(.note) } }
        }
    }

    // MARK: 平台

    @ViewBuilder private func plats(_ it: Listing.It) -> some View {
        Flow(gap: 8) { ForEach(it.plats) { p in Chip(text: p.name, icon: p.on ? "checkmark" : "plus", on: p.on) { Task { await shell.act("listPlat", ["id": .str(id), "plat": .str(p.id)]) } } } }
        if it.rows.isEmpty { Box(pad: 14) { Text("上面點一個平台，就會算出那個平台的售價和你實拿多少。").font(.note) } }
        else {
            VStack(spacing: 0) {
                HStack(spacing: 6) { Text("平台").frame(maxWidth: .infinity, alignment: .leading); Text("售價").frame(width: 76, alignment: .trailing); Text("手續費").frame(width: 66, alignment: .trailing); Text(it.last).frame(width: 70, alignment: .trailing) }.font(.tiny).foregroundStyle(Color.ink2).padding(.bottom, 8).accessibilityHidden(true)
                ForEach(it.rows, id: \.plat.id) { r in
                    Hair()
                    HStack(spacing: 6) {
                        HStack(spacing: 9) { PlatDot(p: r.plat); VStack(alignment: .leading, spacing: 1) { Text(r.plat.name).font(.note.weight(.bold)).lineLimit(1).minimumScaleFactor(0.75); Text(r.plat.fee).font(.tiny).foregroundStyle(Color.ink2) } }.frame(maxWidth: .infinity, alignment: .leading)
                        Text(r.price).font(.note.weight(.bold)).frame(width: 76, alignment: .trailing)
                        Text(r.cut).font(.note).foregroundStyle(Color.ink2).frame(width: 66, alignment: .trailing)
                        HStack(spacing: 2) { if r.low { Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 10)) }; Text("\(r.minus ? "−" : "")\(comma(r.keep))").font(.fat(r.keep > 9999 ? 18 : 23)) }.foregroundStyle(r.low ? Color.stamp : .ink).frame(width: 70, alignment: .trailing)
                    }
                    .monospacedDigit().lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText()).frame(minHeight: 60)
                    .accessibilityElement(children: .ignore).accessibilityLabel("\(r.plat.name)，售價 \(r.price)，手續費 \(r.cut)，\(it.last) \(r.minus ? "賠 " : "")\(nt(r.keep))")
                }
            }
        }
    }

    // MARK: 尺寸

    @ViewBuilder private func size(_ it: Listing.It) -> some View {
        if let c = it.chart { SizeGrid(t: c) }
        if let s = it.size { SizePart(s: s) }
        if let n = it.none { Box(pad: 16) { Text(n).font(.subheadline) } }
        Text(it.sizeText).font(.note).foregroundStyle(Color.ink2)
        if !it.edit.isEmpty { Button { if it.own { shell.go("ownitem", ["id": .str(it.item)]) } else { panel = .measure } } label: { Label(it.edit, systemImage: it.own || it.measured ? "square.and.pencil" : "plus") }.buttonStyle(.softWide) }
    }

    // MARK: 文案

    @ViewBuilder private func copies(_ it: Listing.It) -> some View {
        FieldBox(label: "結單日（會寫進文案）", place: "例：週日 23:59", text: Binding(get: { day ?? it.deadline }, set: { day = $0 }), max: it.deadlineMax).focused($typing, equals: "day")
            .task(id: day) { guard let day, day != it.deadline else { return }; try? await Task.sleep(for: .milliseconds(200)); if !Task.isCancelled { await shell.act("deadline", ["text": .str(day)]) } }
        if it.tabs.isEmpty { Box(pad: 14) { Text("先選至少一個平台，才有那個平台的文案。").font(.note) } }
        else {
            ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(it.tabs) { t in Chip(text: t.name, icon: nil, on: t.id == it.at) { at = t.id } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side)
            Box { VStack(alignment: .leading, spacing: 16) {
                Text(it.copy).font(.subheadline).lineSpacing(6).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).contentTransition(.opacity)
                if !it.copyOk { Label("文案裡出現了不該給客人看的字，複製前請先檢查。", systemImage: "exclamationmark.triangle").font(.note.weight(.bold)).foregroundStyle(Color.stamp) }
                Button { copy(it.copy, shell, say: it.copied) } label: { Label("複製文案", systemImage: "doc.on.doc") }.buttonStyle(.inkTall)
            } }
        }
    }

    // MARK: 開團圖

    private func promo(_ p: Listing.Promo, _ it: Listing.It) -> some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(spacing: 0) {
                Pic(shot: it.shot, size: 130, fill: !it.shot.cut).padding(it.shot.cut ? 12 : 0).frame(width: 128, height: 128).background(shell.theme[it.page].soft).clipped()
                Text(p.store).font(.ming(13, .footnote)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.paper).padding(.horizontal, 8).frame(width: 128, height: 32).background(Color.ink)
            }
            .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous)).accessibilityElement(children: .ignore).accessibilityLabel("開團圖示意：商品圖下面印著你的店名")
            VStack(alignment: .leading, spacing: 9) {
                Text(p.can ? "你可以用" : "還沒開通").font(.note.weight(.bold))
                Text(p.text).font(.note).foregroundStyle(Color.ink2).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                if let u = p.url.flatMap(URL.init(string:)) { Link(p.can ? "打開素材包" : "先看免費試用", destination: u).buttonStyle(ZoButton(kind: p.can ? .soft : .ghost)) } else { Text("這是預覽，正式上線後打開素材包就能存圖").font(.note.weight(.bold)) }
                if !p.can { Button { shell.go("member") } label: { GoText("看會員方案").frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card) }
            }
        }
    }

    // MARK: 喊單、下架

    private func ending(_ it: Listing.It) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { shell.go("plusone") } label: {
                Box { HStack(spacing: 14) { VStack(alignment: .leading, spacing: 4) { Text("這款的喊單").font(.ming(18, .headline)); Text(it.said).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); if it.n > 0 { TallyMark(n: it.n, side: 26) }; Image(systemName: "chevron.right").font(.system(size: 13, weight: .bold)) } }
            }
            .buttonStyle(.card).accessibilityElement(children: .combine)
            HStack(spacing: 24) {
                if let r = it.route { Button { shell.go(r, ["id": .str(it.item)]) } label: { Label("再叫一次貨", systemImage: "bag").frame(minHeight: 48).contentShape(Rectangle()) } }
                Button { drop = it.drop } label: { Label("下架這款", systemImage: "trash").foregroundStyle(Color.stamp).frame(minHeight: 48).contentShape(Rectangle()) }
            }
            .buttonStyle(.card).font(.subheadline.weight(.bold))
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
        VStack(alignment: .leading, spacing: 8) {
            Text("你要賣多少（新台幣）").font(.subheadline.weight(.bold)).accessibilityHidden(true)
            HStack(spacing: 10) {
                step("minus", -10, it.price > 10)
                HStack(spacing: 6) { TextField("0", text: typed).digits(typed, max: String(it.most).count).font(.fat(30)).keyboardType(.numberPad).multilineTextAlignment(.center).focused(typing, equals: "price").accessibilityLabel("你要賣多少，新台幣"); Text("元").font(.subheadline).foregroundStyle(Color.ink2) }
                    .padding(.horizontal, 14).frame(height: 60).overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(empty ? Color.stamp : .hair2, lineWidth: empty ? 2 : 1) }
                step("plus", 10, it.price < it.most)
            }
            Text(empty ? "輸入大於 0 的金額" : it.hint).font(.note).foregroundStyle(empty || it.low ? Color.stamp : .ink2)
        }
        .onChange(of: text) { _, t in if let n = t.flatMap({ Int($0) }), n > 0, n != it.price { set(n) } }
        .onChange(of: typing.wrappedValue) { _, k in if k != "price" { text = nil } }.sensoryFeedback(.selection, trigger: it.price)
    }
    private func step(_ icon: String, _ by: Int, _ on: Bool) -> some View {
        Button { text = nil; set(min(it.most, max(10, it.price + by))) } label: { Image(systemName: icon).font(.system(size: 17, weight: .bold)).frame(width: 52, height: 60).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }.contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.35).accessibilityLabel(by < 0 ? "減 10 元" : "加 10 元")
    }
}
