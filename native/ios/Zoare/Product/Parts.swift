import SwiftUI

// 三種商品頁（批發、代購、女裝）共用的部分。批發、代購的尺寸照 app/css/shop.css 的 pd-（老闆 12/27 點頭的樣子）

/// 商品大圖：去背的商品直接放在這一區的紙上，一點都不裁；原本的照片是一張有白邊的印刷品。可以左右滑，下面有頁點，點一下放大看
struct Gallery: View {
    let shots: [Shot], tall: CGFloat
    var look: Binding<Int?> = .constant(nil)          // 換到第幾張（點款式的小圖）
    @State private var at: Int? = 0
    @State private var big = false
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(Array(shots.enumerated()), id: \.offset) { i, s in
                    one(s).containerRelativeFrame(.horizontal).frame(height: tall).id(i)
                        .scrollTransition(.interactive, axis: .horizontal) { v, p in v.scaleEffect(1 - abs(p.value) * 0.1).opacity(1 - abs(p.value) * 0.4) }
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging).scrollIndicators(.hidden).scrollPosition(id: $at).scrollDisabled(shots.count < 2).frame(height: tall)
        .onTapGesture { big = true }.sensoryFeedback(.selection, trigger: at)
        .onChange(of: look.wrappedValue) { _, i in if let i { withAnimation(.glide) { at = i }; look.wrappedValue = nil } }
        .overlay(alignment: .bottom) { if shots.count > 1 { dots } }
        .accessibilityElement().accessibilityLabel("商品照片，共 \(shots.count) 張").accessibilityAddTraits([.isImage, .isButton])
        .fullScreenCover(isPresented: $big) { Loupe(shots: shots, at: at ?? 0).hant() }
    }
    @ViewBuilder private func one(_ s: Shot) -> some View {
        let low: CGFloat = shots.count > 1 || s.cut ? 36 : 24
        if s.cut { Pic(shot: s, size: 420).frame(maxWidth: .infinity, maxHeight: .infinity).padding(EdgeInsets(top: 4, leading: 32, bottom: low, trailing: 32)) }
        else {
            Pic(shot: s, size: 420).padding(8).frame(maxWidth: .infinity, maxHeight: .infinity)
                .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
                .padding(EdgeInsets(top: 4, leading: 28, bottom: low, trailing: 28))
        }
    }
    private var dots: some View {
        HStack(spacing: 6) { ForEach(0..<min(shots.count, 12), id: \.self) { i in Capsule().fill(Color.ink.opacity(i == at ?? 0 ? 1 : 0.32)).frame(width: i == at ?? 0 ? 18 : 6, height: 6) } }
            .animation(.slap, value: at).padding(.bottom, 15).accessibilityHidden(true)
    }
}
/// 放大看：兩指放大、往下滑關掉
struct Loupe: View {
    let shots: [Shot]
    @State var at: Int
    @Environment(\.dismiss) private var dismiss
    @State private var zoom: CGFloat = 1
    @State private var pull: CGFloat = 0
    var body: some View {
        TabView(selection: $at) { ForEach(Array(shots.enumerated()), id: \.offset) { i, s in Pic(shot: s, size: 900, shadow: false).padding(12).scaleEffect(i == at ? zoom : 1).tag(i) } }
            .tabViewStyle(.page(indexDisplayMode: shots.count > 1 ? .always : .never)).background(Color.back).offset(y: pull)
            .gesture(MagnifyGesture().onChanged { zoom = min(4, max(1, $0.magnification)) }.onEnded { _ in withAnimation(.slap) { zoom = 1 } })
            .simultaneousGesture(DragGesture(minimumDistance: 30).onChanged { if abs($0.translation.height) > abs($0.translation.width) * 1.5 { pull = max(0, $0.translation.height) } }.onEnded { if $0.translation.height > 120 { dismiss() } else { withAnimation(.slap) { pull = 0 } } })
            .overlay(alignment: .topTrailing) { Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).frame(width: 46, height: 46).glass(Circle(), tap: true) }.buttonStyle(.card).padding(18).accessibilityLabel("關閉") }
            .folds()
    }
}

/// 批發、代購的商品頁同一個架子：這一區的紙上放大圖 → 倒數、品名、價格、規格 → 一段一段 → 浮在最下面的購買單
struct ProductPage<Over: View, First: View, Rest: View, Foot: View>: View {
    let id: String, name: String, nice: String, big: Int, series: String, by: [String], line: String, shots: [Shot], fav: Bool, share: Share?
    var left: String?, until: Double?, word = "結單"
    var look: Binding<Int?> = .constant(nil)          // 換到第幾張照片，順便捲到最上面
    var jump: Binding<String?> = .constant(nil)       // 捲到哪一段
    @ViewBuilder let over: Over                       // 蓋在大圖上面的（已結單的章）
    @ViewBuilder let first: First                     // 價格、規格
    @ViewBuilder let rest: Rest
    @ViewBuilder let foot: Foot
    @Environment(Shell.self) private var shell
    @State private var past = false                   // 大標滑過去了：品名放到最上面那一條
    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ZStack { Gallery(shots: shots, tall: Room.stage, look: look); over }.block(line).id("photo")
                    VStack(alignment: .leading, spacing: 0) {
                        if let until { FlipClock(end: until, size: 19, word: word, box: .shelf).padding(.bottom, 14) }
                        TitleBlock(name: name, nice: nice, big: big, series: series, by: by, line: line, left: left, past: $past)
                        first
                        rest
                    }
                    .padding(.horizontal, Gap.side).padding(.top, 24).padding(.bottom, 44)
                }
            }
            .crispTop().scrollDismissesKeyboard(.interactively)
            .onChange(of: look.wrappedValue) { _, i in if i != nil { withAnimation(.glide) { reader.scrollTo("photo", anchor: .top) } } }
            .onChange(of: jump.wrappedValue) { _, to in if let to { withAnimation(.glide) { reader.scrollTo(to, anchor: .top) }; jump.wrappedValue = nil } }
        }
        .dock(float: true) { foot }
        .toolbar {
            ToolbarItem(placement: .principal) { Text(name).font(.ming(17, .headline)).lineLimit(1).opacity(past ? 1 : 0).animation(.easeOut(duration: 0.18), value: past).accessibilityHidden(true) }
            ProductTools(id: id, fav: fav, share: share, shell: shell)
        }
    }
}
/// 一段：標題（一句小字、右邊「看全部」）下面隔 16 是內容，每一段中間隔 40
struct Passage<C: View>: View {
    let title: String
    var sub: String?, more: String?, go: () -> Void = {}
    @ViewBuilder let content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let more { Head(title: title, sub: sub, more: more, go: go) } else { Head(title: title, sub: sub) }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 40)
    }
}

/// 價格最大可以放多大（字高）：跟網頁版 core/print.js 的 fitYen 同一個算法。room＝有多寬可以放
func fitYen(_ n: Int, _ room: CGFloat, _ most: CGFloat = 60) -> CGFloat {
    let wide: [Character: CGFloat] = ["0": 0.664, "1": 0.425, "2": 0.552, "3": 0.573, "4": 0.603, "5": 0.54, "6": 0.616, "7": 0.51, "8": 0.611, "9": 0.616, ",": 0.262]
    var em: CGFloat = 0, long: CGFloat = 0
    for c in comma(n) { em += (wide[c] ?? 0.62) - 0.012; long += c == "," ? 0.45 : 1 }
    let k: CGFloat = long > 3.6 ? max(0.56, 3.9 / long) : 1
    return max(28, min(most, room / (em * k))) * k
}
/// 商品頁的價格：左邊大大的數字（NT$ 貼在左上角），右邊一小塊講 VIP 或這是什麼錢；放不下就換到下一行
struct PriceBox<Note: View>: View {
    let n: Int, tag: String                           // tag＝「／個」「代購費／個」
    var noted = false                                 // 右邊有一小塊
    @ViewBuilder let note: Note
    @State private var wide: CGFloat = UIScreen.main.bounds.width - Gap.side * 2
    @ScaledMetric private var one: CGFloat = 1
    var body: some View {
        Group {
            if noted {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 0) { money; Spacer(minLength: 12); note.fixedSize() }
                    VStack(alignment: .leading, spacing: 12) { money; note }
                }
            } else { money }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 20)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { if $0 > 200 { wide = $0 } }
    }
    private var money: some View {
        HStack(alignment: .bottom, spacing: 5) {
            Yen(n, fitYen(n, (min(wide, 440) - (noted ? 200 : 60)) / one), sign: 15, light: false)
            Text(tag).leaded(14, 14).foregroundStyle(Color.ink2).lineLimit(1)
        }
        .fixedSize().accessibilityElement(children: .combine)
    }
}
/// 價格右邊的小框：VIP 價、代購先付什麼。裡面的 NT$ 數字用窄的那一種
struct SideNote: View {
    let title: String, text: String, back: Color
    var go: (() -> Void)?
    var body: some View { if let go { Button(action: go) { box(true) }.buttonStyle(.card) } else { box(false) } }
    private func box(_ arrow: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) { words.leaded(14, 20.3, .bold); Text(text).leaded(12, 17.4) }
            .lineLimit(1).foregroundStyle(Color.ink).padding(EdgeInsets(top: 9, leading: 14, bottom: 9, trailing: arrow ? 30 : 14))
            .overlay(alignment: .trailing) { if arrow { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink).padding(.trailing, 10) } }
            .background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(back) }.accessibilityElement(children: .combine)
    }
    private var words: Text {
        guard let i = title.range(of: "NT$")?.lowerBound else { return Text(title) }
        return Text(String(title[..<i])) + Text(String(title[i...])).font(.slim(14, .body))
    }
}
/// 下面有一條細線的字（系列、看會員方案）：點了會去別的地方。row＝夾在一行字裡：按得到的範圍高 44，位子只佔一行字
struct Thread1: View {
    let text: String
    var size: CGFloat = 14, tall: CGFloat = 22.4, say = "", row = true
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            Text(text).leaded(size, tall, .semibold).lineLimit(1).foregroundStyle(Color.ink).overlay(alignment: .bottom) { Rectangle().fill(Color.hair2).frame(height: 1) }
                .frame(minWidth: 44, minHeight: 44, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.card).padding(.vertical, row ? -(44 - tall) / 2 : 0).accessibilityHint(say)
    }
}

/// 大標、系列、其他幾個字
struct TitleBlock: View {
    let name: String, nice: String, big: Int, series: String, by: [String], line: String
    var left: String?
    @Binding var past: Bool
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(nice).tracking(CGFloat(big) * 0.01).leaded(.song, CGFloat(big), CGFloat(big) * 1.32).fixedSize(horizontal: false, vertical: true).headline($past).accessibilityLabel(name)
            if !series.isEmpty || !by.isEmpty || left != nil {
                Flow(gap: 12, line: 0) {
                    if !series.isEmpty { Thread1(text: series, say: "看這個系列的其他商品") { shell.toTab("browse", ["q": .str(series), "line": .str(line)]) } }
                    ForEach(by, id: \.self) { small($0) }
                    if let left { small(left) }
                }
            }
        }
    }
    private func small(_ s: String) -> some View { Text(s).leaded(14, 22.4).foregroundStyle(Color.ink2).lineLimit(1) }
}

/// 規格表：左邊這一列叫什麼，右邊粗的開頭接著寫；沒有尺寸的可以用 LINE 問
struct SpecTable: View {
    let rows: [Row]
    var ask: (() -> Void)?
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                SpecRow(k: r.k) {
                    if r.ask { HStack(alignment: .firstTextBaseline, spacing: 10) { Text(r.v ?? "").leaded(13, 19.5); if let ask { Thread1(text: "用 LINE 問", size: 13, tall: 19.5, run: ask) } } }
                    else { (Text(r.b ?? "").bold() + Text(r.v ?? "")).leaded(13, 19.5).multilineTextAlignment(.leading).accessibilityLabel(bare((r.b ?? "") + (r.v ?? ""))) }
                }
            }
            Hair()
        }
    }
}

/// 浮在最下面的購買單，一片圓圓的玻璃：上面一行說明和小計，下面加減數量和唯一的主要按鈕。bare＝還沒選，只剩一顆寫著「先選…」的按鈕，上面的內容才不會被擋到
struct BuyBar<Left: View>: View {
    let note: String, sum: Int?, label: String, ok: Bool
    var lead = "小計", bare = false
    let add: () -> Void
    @ViewBuilder let left: Left
    @State private var hit = 0
    var body: some View {
        VStack(spacing: 0) {
            if !bare {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    Text(note).leaded(13, 15.6, .bold).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading)
                    HStack(alignment: .firstTextBaseline, spacing: 7) {
                        Text(lead).leaded(13, 15.6, .bold)
                        if let sum { Text(nt(sum)).contentTransition(.numericText(value: Double(sum))).leaded(.fat, 24, 21.6).animation(.snappy, value: sum) } else { Text("還沒公布").leaded(13, 15.6, .bold) }
                    }
                    .fixedSize().accessibilityElement(children: .combine)
                }
                .lineLimit(1).padding(EdgeInsets(top: 7, leading: 14, bottom: 9, trailing: 14)).transition(.opacity)
            }
            HStack(spacing: 10) { left; Button { hit += 1; add() } label: { Text(label) }.buttonStyle(.inkTall).disabled(!ok).sensoryFeedback(.success, trigger: hit) }
        }
        .padding(8).glass(RoundedRectangle(cornerRadius: 33, style: .continuous), tint: Color.back.opacity(0.7)).animation(.glide, value: bare)
        .padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 6).background { Haze() }
    }
}

/// 右上角：購物車、分享、收藏
struct ProductTools: ToolbarContent {
    let id: String, fav: Bool, share: Share?
    let shell: Shell
    var body: some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            Button { shell.toTab("cart") } label: { Image(systemName: "cart").overlay(alignment: .topTrailing) { if let n = shell.badges["cart"], n > 0 { Text("\(n)").font(.slim(11)).foregroundStyle(.white).padding(.horizontal, 5).padding(.vertical, 1).background { Capsule().fill(Color.stamp) }.offset(x: 9, y: -8) } } }.accessibilityLabel("購物車，\(shell.badges["cart"] ?? 0) 樣")
            if let s = share, let u = URL(string: s.url) {
                if s.real { ShareLink(item: u, message: Text(s.name)) { Image(systemName: "square.and.arrow.up") }.accessibilityLabel("分享") }
                else { Button { shell.say("示範版的連結還不能打開。正式版會直接分享這個商品", icon: "eye") } label: { Image(systemName: "square.and.arrow.up") }.accessibilityLabel("分享") }
            }
            Button { Task { await shell.act("fav", ["id": .str(id)]) } } label: { Image(systemName: fav ? "heart.fill" : "heart").contentTransition(.symbolEffect(.replace)) }.accessibilityLabel(fav ? "取消收藏" : "收藏").sensoryFeedback(.impact, trigger: fav)
        }
    }
}

/// 用 LINE 問：話先幫他寫好（可以改），按一下就打開 LINE
struct LineSheet: View {
    let ask: Ask
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var open
    @State private var text = ""
    private struct Out: Decodable { var url: String?, id: String }
    var body: some View {
        Sheet(title: ask.title, stay: !text.isEmpty && text != ask.message) {
            Text(ask.lead).font(.body)
            VStack(alignment: .leading, spacing: 6) {
                Text("幫你寫好的話（可以改）").font(.note.weight(.semibold))
                TextField("", text: $text, axis: .vertical).font(.body).lineLimit(3...6).padding(14).background { RoundedRectangle(cornerRadius: Round.field, style: .continuous).fill(Color.shelf) }
            }
            Button {
                Task {
                    guard let o: Out = try? await shell.brain.view("line", ["zone": .str(ask.zone), "text": .str(text)]) else { return }
                    if let u = o.url.flatMap(URL.init(string:)) { open(u) } else { UIPasteboard.general.string = text; shell.say("已複製。示範版不會打開 LINE", icon: "copy") }
                }
            } label: { Label("打開 LINE", systemImage: "message.fill") }.buttonStyle(ZoButton(kind: .line, tall: true, wide: true))
        }
        .onAppear { if text.isEmpty { text = ask.message } }
    }
}
extension Ask: Identifiable { var id: String { message + zone } }

/// 找不到商品（下架了、連結錯了）
struct Gone: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View { Trouble(icon: "magnifyingglass", text: "找不到這個商品。\(text)", label: "去逛逛其他商品") { shell.toTab("browse", ["cat": ""]) } }
}

/// 一組湊單進度：代號、大大的百分比、進度條
struct PoolBox: View {
    let p: Pool
    var body: some View {
        VStack(spacing: 6) {
            HStack(alignment: .bottom) { Text(p.label).leaded(.song, 17, 23.8).frame(maxWidth: .infinity, alignment: .leading); Text("\(p.pct)%").contentTransition(.numericText(value: Double(p.pct))).leaded(.fat, 34, 27.2) }
            Bar(pct: p.pct, height: 10)
            HStack(spacing: 8) { Text(p.text).leaded(13, 18.85).frame(maxWidth: .infinity, alignment: .leading); Text("湊滿\(p.target)").leaded(13, 18.85) }.foregroundStyle(Color.ink2).minimumScaleFactor(0.75)
        }
        .lineLimit(1).padding(18).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }.accessibilityElement(children: .combine)
    }
}
/// 橫的四步：圖示、一句話、一句小字，中間一條淡淡的線
struct IconSteps: View {
    let steps: [Proxy.Step]
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                VStack(spacing: 3) {
                    Image(systemName: Icon.name(s.icon)).font(.system(size: 13, weight: .medium)).frame(width: 28, height: 28).background { Circle().fill(Color.shelf) }.padding(.bottom, 5)
                    Text(s.label).leaded(12, 16.8, .bold)
                    Text(s.note).leaded(12, 16.8, .semibold).foregroundStyle(Color.ink2)
                }
                .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity).background(alignment: .top) { if i > 0 { line } }.accessibilityElement(children: .combine)
            }
        }
    }
    /// 從上一顆圓到這一顆圓，兩頭各離圓心 18
    private var line: some View { GeometryReader { g in Capsule().fill(Color.ink.opacity(0.25)).frame(width: max(0, g.size.width - 36), height: 2).position(x: 0, y: 14) } }
}
/// 1、2、3：一顆小小的圓
struct No: View {
    let n: Int
    var back = Color.shelf
    var body: some View { Text("\(n)").font(.cut("slim", 12)).foregroundStyle(Color.ink).frame(width: 20, height: 20).background { Circle().fill(back) }.accessibilityHidden(true) }
}
/// 窄窄的數字和英文、粗的中文（窄的那一套字裡沒有中文）
func narrow(_ s: String, _ size: CGFloat) -> Text {
    var out = Text(verbatim: ""), run = "", thin = true
    func flush() {
        if !run.isEmpty { out = out + Text(verbatim: run).font(thin ? .cut("slim", size) : .system(size: size, weight: .bold)) }
        run = ""
    }
    for c in s {
        let latin = c.isASCII || c == "×"
        if latin != thin { flush(); thin = latin }
        run.append(c)
    }
    flush()
    return out
}
