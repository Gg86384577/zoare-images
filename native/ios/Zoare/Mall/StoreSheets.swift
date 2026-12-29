import SwiftUI

// 從店裡打開的面板：商品介紹 → 填資料 → 訂單送出了，還有問補貨。穿這家店的衣服：底色、字、框線都一樣

/// 面板的架子。foot 固定在最下面。fit＝整張要多高（標題＋內容＋按鈕）：內容短的那幾步，面板就只升到那麼高
struct StorePanel<C: View, F: View>: View {
    let title: String, sk: Skin
    var back: (() -> Void)?
    var fit: ((CGFloat) -> Void)?
    @ViewBuilder let content: C
    @ViewBuilder let foot: F
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    /// 標題、內容、按鈕各多高
    @State private var parts: [CGFloat] = [0, 0, 0]
    private func note(_ i: Int, _ h: CGFloat) { parts[i] = h; if !parts.contains(0) { fit?(parts.reduce(0, +)) } }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) { content }.padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 18).frame(maxWidth: .infinity, alignment: .leading)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { note(1, $0) }
        }
        .scrollDismissesKeyboard(.interactively).scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .top, spacing: 0) { head.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { note(0, $0) } }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            foot.padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 8).onGeometryChange(for: CGFloat.self) { $0.size.height } action: { note(2, $0) }
                .background { sk.sheet.ignoresSafeArea() }.overlay(alignment: .top) { if sk.id != "mini" { Rectangle().fill(sk.ink).frame(height: 1) } }
        }
        .foregroundStyle(sk.ink).tint(sk.ink).overlay(alignment: .bottom) { ToastView(up: 78).animation(.slap, value: shell.toast) }.hant()
    }
    private var head: some View {
        HStack(spacing: 4) {
            if let back { Button(action: back) { Image(systemName: "chevron.left").font(.system(size: 15, weight: .medium)).frame(width: 44, height: 44, alignment: .leading).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("上一步") }
            Text(title).font(.cut(sk.sign, 20)).lineLimit(1).minimumScaleFactor(0.8).row(28).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .medium)).frame(width: 44, height: 44, alignment: .trailing).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("關閉")
        }
        .padding(.horizontal, 20).padding(.top, 20).padding(.bottom, 4).background { sk.sheet }
    }
}
/// 面板最下面那一顆：一整條實心；還不能按是灰的；問補貨只有框
struct StoreGo: View {
    let text: String, sk: Skin
    var icon: String?, line = false, on = true
    let run: () -> Void
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: sk.id == "mini" ? 16 : 0, style: .continuous)
        Button(action: run) {
            HStack(spacing: 8) { if let icon { Image(systemName: icon).font(.system(size: 16, weight: .medium)) }; Text(text).contentTransition(.numericText()) }.font(.system(size: sk.id == "mini" || line ? 16 : 17, weight: sk.id == "mini" ? .bold : .heavy)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, minHeight: 54).foregroundStyle(!on ? Skin.offInk : line ? sk.ink : sk.sheet)
                .background { shape.fill(!on ? Skin.off : line ? .clear : sk.ink) }.overlay { if line { shape.strokeBorder(sk.ink, lineWidth: 1.5) } }.contentShape(shape)
        }
        .buttonStyle(.card).disabled(!on)
    }
}
/// 一則白底黑框的提醒
struct StoreNote: View {
    let icon: String, text: String, sk: Skin
    var hot = false
    @Environment(Shell.self) private var shell
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
        HStack(alignment: .top, spacing: 9) { Image(systemName: icon).font(.system(size: 15, weight: .medium)).frame(width: 19, height: 19); Text(text).shopText(sk, 12, 18.6).frame(maxWidth: .infinity, alignment: .leading) }.foregroundStyle(Color.ink)
            .padding(.horizontal, 14).padding(.vertical, 12).background { shape.fill(hot ? shell.theme["alt"].soft : .white) }.overlay { shape.strokeBorder(Color.ink, lineWidth: 1.5) }.accessibilityElement(children: .combine)
    }
}
/// 店家的 LINE ID＋複製：選物店是一塊淡灰，其他的框起來
struct StoreLine: View {
    let label: String, id: String, sk: Skin
    @Environment(Shell.self) private var shell
    var body: some View {
        let mini = sk.id == "mini", menu = sk.id == "menu", edge: CGFloat = mini ? 16 : 14
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 0) { Text(label).leaded(12, 16.8, .bold); Text(id).font(.cut("slim", mini ? 21 : 25)).lineLimit(1).minimumScaleFactor(0.6).textSelection(.enabled) }.foregroundStyle(menu ? sk.ink : .ink).frame(maxWidth: .infinity, alignment: .leading)
            Button { copy(id, shell, say: "LINE ID 複製好了") } label: {
                HStack(spacing: 6) { Image(systemName: "doc.on.doc").font(.system(size: 14, weight: .medium)); Text("複製").font(sk.plain(mini ? 14 : 15, mini ? .bold : .heavy)) }.foregroundStyle(menu ? sk.board : .white).padding(.horizontal, 16).frame(minHeight: 44)
                    .background { RoundedRectangle(cornerRadius: mini ? 14 : 0, style: .continuous).fill(menu ? sk.chalk : .ink) }.contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityLabel("複製 LINE ID：\(id)")
        }
        .padding(.leading, mini ? 18 : 16).padding(.trailing, 14).padding(.vertical, edge)
        .background { if mini { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(sk.slip) } else { Rectangle().fill(sk.slip) } }.overlay { if !mini { Rectangle().strokeBorder(sk.ink, lineWidth: 1.5) } }
    }
}

/// 哪一款、從哪一步開始
struct Buying: Identifiable, Equatable { var id: String, ask = false }

/// 一款商品：介紹 → 填資料 → 送出了。同一張面板往下一步走，隨時可以回上一步
struct BuySheet: View {
    let buy: Buying, sk: Skin
    private enum Step: Int { case item, form, done, ask }
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var step: Step?
    @State private var qty = 1
    @State private var picked: [String: String] = [:]
    @State private var miss = ""
    @State private var who = ""
    @State private var contact = ""
    @State private var how = ""
    @State private var note = ""
    @State private var bad: StoreSent?
    @State private var order: StoreSent.One?
    @State private var said = ""
    @State private var busy = false
    /// 送出了、問補貨、找不到這一款：內容不多，面板跟內容一樣高（跟定案的網頁一樣）。0＝拉滿
    @State private var tall: CGFloat = 0
    @FocusState private var typing: String?

    var body: some View {
        Load("storeItem", ["id": .str(buy.id)]) { (m: StoreItem) in
            if let it = m.it { steps(it) } else { StorePanel(title: "商品介紹", sk: sk, fit: grow) { Text(m.gone ?? "").shopText(sk, 16, 25.6) } foot: { StoreGo(text: "好", sk: sk) { dismiss() } } }
        }
        .presentationBackground { sk.sheet }.presentationDetents([tall > 0 ? .height(tall) : buy.ask ? .height(420) : .large]).presentationDragIndicator(.visible).presentationCornerRadius(sk.id == "mini" ? 28 : 20)
        .folds(stay: step == .form)
    }
    private func grow(_ h: CGFloat) { if abs(h - tall) > 0.5 { withAnimation(.glide) { tall = h } } }
    @ViewBuilder private func steps(_ it: StoreItem.It) -> some View {
        let now = step ?? (buy.ask ? .ask : .item)
        ZStack {
            switch now {
            case .item: item(it).transition(.move(edge: .leading).combined(with: .opacity))
            case .form: form(it).transition(.move(edge: .trailing).combined(with: .opacity))
            case .done: done(it).transition(.move(edge: .trailing).combined(with: .opacity))
            case .ask: ask(it).transition(.move(edge: .trailing).combined(with: .opacity))
            }
        }
        .animation(.glide, value: now).sensoryFeedback(.success, trigger: order)
        .task { await show(it) }
    }
    /// 自動拍照用：打開 app 的時候帶 -buy form（填資料）、done（送出了）、ask（問補貨），直接走到那一步
    private func show(_ it: StoreItem.It) async {
        guard let to = Launch.value("-buy"), step == nil else { return }
        for k in it.kinds { picked[k.label] = k.options.first }
        if to == "ask" { step = .ask; return }
        await meet()
        if to == "done" { how = it.ways.first?.id ?? ""; send(it) } else { step = .form }
    }

    // MARK: 商品介紹

    private func item(_ it: StoreItem.It) -> some View {
        StorePanel(title: "商品介紹", sk: sk) {
            VStack(alignment: .leading, spacing: 12) {
                GeometryReader { g in StorePhoto(g: it.goods, sk: sk, w: g.size.width, h: g.size.height, panel: true) }.aspectRatio(1.25, contentMode: .fit)
                Text(it.goods.name).font(.cut(sk.sign, 27)).lineSpacing(2).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                StorePrice(n: it.goods.price, size: sk.id == "mini" ? 36 : 72, fat: sk.id == "mini", ink: sk.id == "market" ? sk.c2W : sk.ink)
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(Array(it.facts.enumerated()), id: \.offset) { _, f in HStack(alignment: .top, spacing: 9) { Image(systemName: Self.icons[f.icon] ?? "checkmark").font(.system(size: 14, weight: .medium)).frame(width: 18, height: 18).padding(.top, 2); Text(f.text).leaded(14, 22.4) }.accessibilityElement(children: .combine) }
                }
                if let b = it.board { SizeBoard(b: b, sk: sk).tint(.ink) }
                if let c = it.chart { chart(c) }
            }
            ForEach(it.kinds, id: \.label) { k in
                VStack(alignment: .leading, spacing: 8) {
                    Text(k.label).underline(miss == k.label).shopText(sk, 15, 23.25, .bold)
                    Flow(gap: 8) { ForEach(Array(k.options.enumerated()), id: \.element) { i, o in StoreCat(text: o, on: pick(k) == o, sk: sk, i: i, panel: true) { picked[k.label] = o; miss = "" } } }
                }
                .modifier(Shake(on: miss == k.label))
            }
            if !it.out, it.open { HStack(spacing: 12) { Text("要幾件").font(sk.word(15, .bold)); Spacer(minLength: 0); many(it) } }
        } foot: {
            if it.out { StoreGo(text: "問什麼時候補貨", sk: sk, icon: "message", line: true) { step = .ask } }
            else if !it.open { StoreGo(text: "休息中，開店再來", sk: sk, on: false) {} }
            else { StoreGo(text: "下單・\(qty) 件 \(nt(it.goods.price * qty))", sk: sk) { next(it) } }
        }
    }
    private static let icons = ["truck": "truck.box", "check": "checkmark", "scale": "scalemass", "box": "shippingbox"]
    /// 只有一種可以選的先幫他選好
    private func pick(_ k: StoreItem.Kind) -> String { picked[k.label] ?? (k.options.count == 1 ? k.options[0] : "") }
    private func many(_ it: StoreItem.It) -> some View {
        HStack(spacing: 0) {
            round("minus", qty > 1, "減少一件") { qty -= 1 }
            Text("\(qty)").font(.fat(21)).contentTransition(.numericText(value: Double(qty))).frame(minWidth: 34)
            round("plus", qty < it.max, "增加一件") { qty += 1 }
        }
        .background { Capsule().fill(sk.ink.opacity(0.055)) }.animation(.slap, value: qty).sensoryFeedback(.selection, trigger: qty)
        .accessibilityElement(children: .ignore).accessibilityLabel("要幾件").accessibilityValue("\(qty) 件").accessibilityAdjustableAction { d in if d == .increment { qty = min(it.max, qty + 1) } else if d == .decrement { qty = max(1, qty - 1) } }
    }
    private func round(_ icon: String, _ on: Bool, _ say: String, _ run: @escaping () -> Void) -> some View { Button(action: run) { Image(systemName: icon).font(.system(size: 15, weight: .medium)).frame(width: 44, height: 44).contentShape(Rectangle()) }.buttonStyle(.card).buttonRepeatBehavior(.enabled).disabled(!on).opacity(on ? 1 : 0.35).accessibilityLabel(say) }
    private func next(_ it: StoreItem.It) {
        if let k = it.kinds.first(where: { pick($0).isEmpty }) { withAnimation { miss = k.label }; shell.say("先選\(k.label)", icon: "tag"); return }
        if how.isEmpty, it.ways.count == 1 { how = it.ways[0].id }
        Task { await meet(); step = .form }
    }
    /// 示範的時候先把名字、聯絡方式填好
    private func meet() async { if who.isEmpty, contact.isEmpty, let g = await shell.act("storeGuest", as: Guest.self) { who = g.name; contact = g.contact } }
    /// 衣服的尺寸：只列買得到的。欄多的時候數字小一點，一整張一樣大
    private func chart(_ c: StoreItem.Chart) -> some View {
        let big: CGFloat = c.cols.count <= 3 ? 19 : c.cols.count == 4 ? 17 : c.cols.count == 5 ? 15 : 13
        return VStack(alignment: .leading, spacing: 10) {
            VStack(spacing: 0) {
                Rectangle().fill(sk.ink).frame(height: 1)
                line(["尺寸"] + c.cols, head: true, big: big)
                ForEach(c.rows, id: \.size) { r in Rectangle().fill(sk.line).frame(height: 1); line([r.size] + r.v, head: false, big: big) }
                Rectangle().fill(sk.line).frame(height: 1)
            }
            Text(c.note).leaded(13, 20.15)
        }
    }
    /// 一列：第一欄（尺寸）寬一點，其他的一樣寬、靠右
    private func line(_ cells: [String], head: Bool, big: CGFloat) -> some View {
        GeometryReader { g in
            let one = max(1, (g.size.width - 6 * CGFloat(cells.count - 1)) / (CGFloat(cells.count) + 0.6))
            HStack(spacing: 6) {
                ForEach(Array(cells.enumerated()), id: \.offset) { i, t in
                    Text(t).font(sk.plain(head ? 13 : i == 0 ? 15 : big)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).frame(width: i == 0 ? one * 1.6 : one, alignment: i == 0 ? .leading : .trailing)
                }
            }
            .frame(height: g.size.height)
        }
        .frame(height: head ? 35.9 : 42.2).accessibilityElement(children: .combine)
    }

    // MARK: 填資料

    private func options(_ it: StoreItem.It) -> String { it.kinds.map(pick).filter { !$0.isEmpty }.joined(separator: "・") }
    private func form(_ it: StoreItem.It) -> some View {
        let way = it.ways.first { $0.id == how }, all = it.goods.price * qty, chosen = options(it)
        return StorePanel(title: "填資料，送出訂單", sk: sk, back: { typing = nil; step = .item }) {
            bill([("\(it.goods.name)\(chosen.isEmpty ? "" : "（\(chosen)）") × \(qty)", nt(all))] + (way.map { [($0.name, $0.fee > 0 ? nt($0.fee) : "免運費")] } ?? []), sum: all + (way?.fee ?? 0))
            field("名字", "店家怎麼稱呼你", $who, id: "name", max: 20, kind: .name)
            field("LINE ID 或電話", "例：@abc123 或 0912-345-678", $contact, id: "contact", hint: "店家會用這個聯絡你，跟你確認付款和取貨。", max: 40, keys: .asciiCapable)
            if !it.ways.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("怎麼取貨").leaded(14, 19.6, .bold)
                    Flow(gap: 8) { ForEach(it.ways) { w in wayButton(w) } }
                    if bad?.field == "how" { wrong(bad?.text ?? "") }
                }
                .modifier(Shake(on: bad?.field == "how"))
            }
            field("備註（可以不填）", "例：要包裝、晚上才方便取貨", $note, id: "note", max: 100)
            Text(it.fine).leaded(13, 20.8)
            StoreNote(icon: "eye", text: it.demo ? "這是示範，名字和聯絡方式先幫你填了假的。送出後會記成一張示範的單。" : "你正在看自己的店，不會真的送出。客人看到的就是這個畫面。", sk: sk)
            if let b = bad, b.field.isEmpty { StoreNote(icon: "exclamationmark.triangle", text: b.text, sk: sk, hot: true) }
        } foot: { StoreGo(text: busy ? "送出中…" : "送出訂單", sk: sk, on: it.demo && !busy) { send(it) } }
    }
    private func wayButton(_ w: StoreItem.Way) -> some View {
        let on = w.id == how, mini = sk.id == "mini", shape = RoundedRectangle(cornerRadius: mini ? 22 : 0, style: .continuous)
        return Button { how = w.id; if bad?.field == "how" { bad = nil } } label: {
            VStack(spacing: 0) { Text(w.name).font(mini ? sk.plain(14, on ? .bold : .medium) : sk.pick); Text(w.fee > 0 ? nt(w.fee) : "免運費").font(sk.word(12)) }
                .padding(.horizontal, 16).padding(.vertical, 6).frame(minHeight: 52).foregroundStyle(on ? (mini ? .white : sk.sheet) : sk.ink)
                .background { shape.fill(on ? sk.ink : mini ? sk.slip : .clear) }.overlay { if !mini { shape.strokeBorder(sk.ink, lineWidth: 1.5) } }.contentShape(shape)
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
    /// 一格要填的：白底細框，什麼裝潢都看得清楚。（可以不填）那種小字淡一點
    private func field(_ label: String, _ place: String, _ text: Binding<String>, id: String, hint: String? = nil, max: Int, keys: UIKeyboardType = .default, kind: UITextContentType? = nil) -> some View {
        let oops = bad?.field == id, shape = RoundedRectangle(cornerRadius: 10, style: .continuous), cut = label.firstIndex(of: "（") ?? label.endIndex
        return VStack(alignment: .leading, spacing: 6) {
            (Text(label[..<cut]) + Text(label[cut...]).font(.system(size: 12, weight: .medium))).leaded(14, 19.6, .bold).accessibilityHidden(true)
            TextField(place, text: text, prompt: Text(place).foregroundStyle(Color.ink2)).font(sk.word(16)).foregroundStyle(Color.ink).tint(.ink).keyboardType(keys).textContentType(kind).textInputAutocapitalization(.never).autocorrectionDisabled().focused($typing, equals: id)
                .padding(.horizontal, 14).frame(minHeight: 48).background { shape.fill(.white) }.overlay { shape.strokeBorder(oops ? Color.stamp : Color.ink.opacity(0.3), lineWidth: oops ? 2 : 1) }
                .onChange(of: text.wrappedValue) { _, t in if t.count > max { text.wrappedValue = String(t.prefix(max)) }; if oops { bad = nil } }.accessibilityLabel(label)
            if oops { wrong(bad?.text ?? "") } else if let hint { Text(hint).shopText(sk, 13, 18.85).foregroundStyle(sk.ink2) }
        }
        .modifier(Shake(on: oops))
    }
    private func wrong(_ t: String) -> some View { Text(t).font(sk.plain(13)).underline() }
    private func bill(_ rows: [(String, String)], sum: Int) -> some View {
        VStack(spacing: 8) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in HStack(alignment: .firstTextBaseline, spacing: 12) { Text(r.0).leaded(14, 21).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0); Text(r.1).leaded(14, 21, .bold).monospacedDigit().fixedSize() } }
            Rectangle().fill(sk.line).frame(height: 1.5)
            HStack(alignment: .firstTextBaseline) { Text("一共").font(.system(size: 16, weight: .heavy)); Spacer(); Text(nt(sum)).font(.system(size: 24, weight: .heavy)).monospacedDigit().contentTransition(.numericText(value: Double(sum))) }
        }
        .padding(.horizontal, 16).padding(.vertical, 14).overlay { Rectangle().strokeBorder(sk.ink, lineWidth: 1.5) }.animation(.slap, value: sum).accessibilityElement(children: .combine)
    }
    private func send(_ it: StoreItem.It) {
        guard !busy else { return }
        busy = true; typing = nil
        Task {
            let r = await shell.act("storeOrder", ["id": .str(buy.id), "qty": .int(qty), "pick": .str(options(it)), "name": .str(who), "contact": .str(contact), "how": .str(how), "note": .str(note)], as: StoreSent.self)
            busy = false
            guard let r else { return }
            if let o = r.order { order = o; said = r.text; step = .done } else { withAnimation { bad = r }; if ["name", "contact"].contains(r.field) { typing = r.field } }
        }
    }

    // MARK: 送出了

    @ViewBuilder private func done(_ it: StoreItem.It) -> some View {
        if let o = order {
            StorePanel(title: "訂單送出了", sk: sk, fit: grow) {
                VStack(alignment: .leading, spacing: 14) {
                    Text(said).leaded(15, 24.75)
                    bill([("訂單編號", o.id), ("\(o.name)\(o.pick.isEmpty ? "" : "（\(o.pick)）") × \(o.qty)", nt(o.total))] + (o.how.isEmpty ? [] : [(o.how, o.fee > 0 ? nt(o.fee) : "免運費")]), sum: o.sum)
                    Text("把這個畫面截圖留著，之後找店家比較方便。").leaded(13, 20.8)
                    if !it.lineId.isEmpty { StoreLine(label: "店家的 LINE ID", id: it.lineId, sk: sk) }
                    StoreNote(icon: "eye", text: "這是示範：這張單已經記進你的「整理喊單」，回去就看得到客人留的聯絡方式。", sk: sk)
                }
            } foot: { StoreGo(text: "好", sk: sk) { dismiss() } }
        }
    }

    // MARK: 問補貨

    private func ask(_ it: StoreItem.It) -> some View {
        StorePanel(title: "問什麼時候補貨", sk: sk, fit: grow) {
            Text("複製下面這段話，到 LINE 貼給店家。").shopText(sk, 15, 24)
            Text(it.ask).leaded(15, 25.5).textSelection(.enabled).padding(16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(sk.ink.opacity(0.055)) }
            if it.lineId.isEmpty { StoreNote(icon: "exclamationmark.triangle", text: "你還沒填 LINE ID，客人不知道要傳去哪裡。到「裝潢」的「內容」填一下。", sk: sk, hot: true) } else { StoreLine(label: "LINE ID", id: it.lineId, sk: sk) }
        } foot: { StoreGo(text: "複製訊息", sk: sk, icon: "doc.on.doc") { copy(it.ask, shell, say: "訊息複製好了") } }
    }
}
/// 哪一格沒填對：左右晃一下
struct Shake: ViewModifier {
    var on = false, times = 0               // on 變成 true，或 times 多了一次，就晃
    @State private var n = 0
    @Environment(\.accessibilityReduceMotion) private var still
    func body(content: Content) -> some View {
        content.modifier(Wobble(n: CGFloat(n))).onChange(of: on) { _, now in if now { go() } }.onChange(of: times) { _, _ in go() }
    }
    private func go() { if !still { withAnimation(.easeOut(duration: 0.42)) { n += 1 } } }
}
private struct Wobble: GeometryEffect {
    var n: CGFloat
    var animatableData: CGFloat { get { n } set { n = newValue } }
    func effectValue(size: CGSize) -> ProjectionTransform { ProjectionTransform(CGAffineTransform(translationX: 8 * sin(n * .pi * 6), y: 0)) }
}

/// 檢舉這家店：預覽按了不會真的送出
struct ReportSheet: View {
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var why = ""
    var body: some View {
        Load("reasons") { (r: Reasons) in
            Sheet(title: "檢舉「\(r.store)」") {
                Text("發生什麼事？選一個原因，我們會看過並處理，不會告訴店家是誰檢舉的。").leaded(15, 24).foregroundStyle(Color.ink3)
                VStack(spacing: 10) { ForEach(r.list, id: \.self) { x in OptionRow(name: x, note: "", on: why == x) { why = x } } }
                HStack(alignment: .firstTextBaseline, spacing: 8) { Image(systemName: "eye"); Text("你正在預覽，按了不會真的送出。客人按的話，會打開 LINE 把檢舉傳給平台。") }.leaded(13, 18.85).foregroundStyle(Color.ink3)
                HStack(spacing: 10) {
                    Button("取消") { dismiss() }.buttonStyle(ZoButton(kind: .ghost, tall: true, wide: true))
                    Button("送出檢舉") { if why.isEmpty { shell.say("先選一個原因", icon: "flag") } else { dismiss(); shell.say("這是預覽，沒有真的送出檢舉", icon: "eye") } }.buttonStyle(.inkTall)
                }
            }
        }
    }
}

// MARK: 連結、分享

/// 連結那一塊：網址、現在能不能用、複製、看客人點開的樣子
struct LinkBox: View {
    var id = "", look = true, dim = Color.ink2          // dim＝說明那句的顏色（面板裡深一點）
    @Environment(Shell.self) private var shell
    @State private var take: Sure?
    private struct Took: Decodable { var ok: Bool, text: String }
    var body: some View {
        Load("link", ["id": .str(id)]) { (l: MallLink) in
            Box(pad: 18) { VStack(alignment: .leading, spacing: 8) {
                Text(l.url.isEmpty ? "連結準備中…" : l.url).leaded(14, 20.3, .bold).textSelection(.enabled)
                Text(l.text).leaded(13, 18.85, l.warn ? .bold : .medium).foregroundStyle(l.warn ? Color.stamp : dim).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    Button { copy(l.url, shell, say: l.copied) } label: { Label("複製連結", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .soft, wide: !look, back: .paper)).disabled(l.url.isEmpty)
                    if look { Button { shell.go("storefront", id.isEmpty ? [:] : ["p": .str(id)]) } label: { Label("看客人點開的樣子", systemImage: "eye") }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
                }
                if let t = l.take { Button { take = t } label: { Label("換成這支手機上的", systemImage: "arrow.clockwise") }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)) }
            } }
        }
        .task { await shell.act("linkUp") }
        .asks($take) { Task { if let r = await shell.act("takeOver", as: Took.self) { shell.say(r.text, icon: r.ok ? "check" : "alert"); await shell.act("linkUp") } } }
    }
}
/// 分享給客人：介紹整家店，或貼一則開團公告。文字都排好了
struct ShareSheet: View {
    @Environment(Shell.self) private var shell
    @State private var which = "shop"
    @State private var url = ""
    var body: some View {
        Load("share", ["which": .str(which), "url": .str(url)]) { (s: ShareSay) in
            Sheet(title: "分享給客人") {
                LinkBox(look: false, dim: .ink3)
                Seg(list: s.kinds.map { .init(id: $0.id, name: $0.name) }, at: s.which) { which = $0 }
                Text(s.text).leaded(15, 25.5).textSelection(.enabled).fixedSize(horizontal: false, vertical: true).padding(16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.ink.opacity(0.055)) }
                NoteBox(text: s.note, icon: "info.circle", fill: Color.ink.opacity(0.055), bold: false)
            } foot: {
                ShareLink(item: s.text) { Label("傳到別的 app", systemImage: "square.and.arrow.up") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                Button { copy(s.text, shell, say: "複製好了，貼上就能傳") } label: { Label("複製文字", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .ink, wide: true))
            }
            .onChange(of: s.link.url, initial: true) { _, u in if s.link.real { url = u } }
        }
    }
}
