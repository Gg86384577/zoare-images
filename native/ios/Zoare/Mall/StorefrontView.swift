import SwiftUI

/// 客人看到的樣子：照裝潢調好的畫出來，每顆按鈕都能真的按按看。
/// 上面那一條、下面兩顆按鈕是給賣家自己用的，中間才是客人看到的畫面
struct StorefrontView: View {
    var p = "", shares = false
    @Environment(Shell.self) private var shell
    @State private var cat = ""
    @State private var q = ""
    @State private var width: CGFloat = 0
    @State private var panel: Which?
    @State private var shown = false
    private enum Which: Identifiable { case buy(Buying, Skin), report, share; var id: String { switch self { case .buy(let b, _): b.id + (b.ask ? "?" : ""); case .report: "report"; case .share: "share" } } }

    var body: some View {
        Load("storefront", ["w": .num(Double(width == 0 ? 390 : width)), "cat": .str(cat), "q": .str(q)]) { (m: Front) in
            if let s = m.face { shop(m, s) } else {
                Trouble(icon: "storefront", text: "還沒開店\n先幫商城取個名字，這裡才有東西可以看。", label: "去開店") { shell.toTab("mall") }
            }
        }
        .background(Color.back).navigationTitle("預覽：客人看到的樣子").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .principal) { Text("預覽：客人看到的樣子").font(.ming(17, .headline)).lineLimit(1).accessibilityAddTraits(.isHeader) } }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .sheet(item: $panel) { w in
            switch w { case .buy(let b, let sk): BuySheet(buy: b, sk: sk); case .report: ReportSheet(); case .share: ShareSheet() }
        }
    }
    private func shop(_ m: Front, _ s: Store) -> some View {
        let sk = Skin(s)
        let taps = ShopTaps(open: { panel = .buy(Buying(id: $0.id), sk) }, buy: { panel = .buy(Buying(id: $0.id), sk) }, ask: { panel = .buy(Buying(id: $0.id, ask: true), sk) },
                            copyLine: { if let id = s.parts.first(where: { $0.id == "line" })?.text { copy(id, shell, say: "LINE ID 複製好了") } }, report: { panel = .report }, cat: { cat = $0 }, find: $q)
        return ScrollView {
            VStack(spacing: 0) {
                if let t = m.strip { strip(t) }
                StoreFace(s: s, wide: width == 0 ? 390 : width, taps: taps).background(sk.id == "cute" ? .white : sk.bg)
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 26, topTrailingRadius: 26, style: .continuous))
                    .background(alignment: .top) { RoundedRectangle(cornerRadius: 26).fill(Color.ink.opacity(0.45)).frame(height: 60).padding(.horizontal, 24).offset(y: 10).blur(radius: 17) }
            }
            .background(Color.shelf)
        }
        .crispTop().scrollDismissesKeyboard(.immediately).background { VStack(spacing: 0) { Color.shelf; sk.id == "cute" ? Color.white : sk.bg }.ignoresSafeArea() }
        .dock(float: true) {
            FloatOne { HStack(spacing: 10) {
                Button { shell.go("decorate") } label: { Label("改裝潢", systemImage: "pencil") }.buttonStyle(ZoButton(kind: .ghost, tall: true, edge: 18)).fixedSize()
                Button { panel = .share } label: { Label("分享給客人", systemImage: "square.and.arrow.up") }.buttonStyle(.inkTall)
            } }
        }
        .task { await first(s, sk) }
    }
    /// 從某個商品的「看客人點開的樣子」進來：直接打開那個商品；從「分享店面」進來：直接打開分享
    private func first(_ s: Store, _ sk: Skin) async {
        guard !shown else { return }
        shown = true
        try? await Task.sleep(for: .milliseconds(450))
        if shares { panel = .share } else if !p.isEmpty {
            if let m: StoreItem = try? await shell.brain.view("storeItem", ["id": .str(p)]), let gone = m.gone { shell.say(gone, icon: "info") } else { panel = .buy(Buying(id: p), sk) }
        }
    }
    private func strip(_ t: Front.Strip) -> some View {
        HStack(spacing: 12) {
            (Text(t.title).fontWeight(.bold).foregroundStyle(Color.ink) + Text("，\(t.text)")).leaded(13, 19.5).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let w = t.word { Button(w) { run(t.go) }.buttonStyle(ZoButton(kind: .soft, back: .paper)) }
        }
        .frame(minHeight: 36).padding(.leading, Gap.side).padding(.trailing, 16).padding(.bottom, 14)
    }
    private func run(_ go: String) {
        switch go {
        case "open": Task { if let r = await shell.act("openNow", as: Said.self) { shell.say(r.text, icon: "store") } }
        case "library": shell.go("library")
        case "mall": shell.toTab("mall")
        default: shell.go("decorate", ["tab": "text"])
        }
    }
}
