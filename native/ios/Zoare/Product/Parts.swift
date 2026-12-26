import SwiftUI

// 三種商品頁（批發、代購、女裝）共用的部分

/// 商品大圖：可以左右滑，下面有頁點。點一下放大看
struct Gallery: View {
    let shots: [Shot], page: String
    var height: CGFloat = 350, look: Binding<Int?> = .constant(nil)
    @Environment(Shell.self) private var shell
    @State private var at: Int? = 0
    @State private var big = false
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 0) {
                ForEach(Array(shots.enumerated()), id: \.offset) { i, s in
                    Group { if s.cut { Pic(shot: s, size: 420).padding(.horizontal, 30).padding(.top, 10).padding(.bottom, 30) } else { Pic(shot: s, size: 420).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous)).padding(.horizontal, 24).padding(.bottom, 30) } }
                        .containerRelativeFrame(.horizontal).frame(height: height).id(i)
                        .scrollTransition(.interactive, axis: .horizontal) { v, p in v.scaleEffect(1 - abs(p.value) * 0.18).opacity(1 - abs(p.value) * 0.4) }
                }
            }
            .scrollTargetLayout()
        }
        .scrollTargetBehavior(.paging).scrollIndicators(.hidden).scrollPosition(id: $at).frame(height: height)
        .onTapGesture { big = true }
        .onChange(of: look.wrappedValue) { _, i in if let i { withAnimation(.glide) { at = i }; look.wrappedValue = nil } }
        .overlay(alignment: .bottom) {
            if shots.count > 1 { HStack(spacing: 6) { ForEach(0..<min(shots.count, 12), id: \.self) { i in Capsule().fill(Color.ink.opacity(i == at ?? 0 ? 1 : 0.22)).frame(width: i == at ?? 0 ? 18 : 7, height: 7) } }.animation(.slap, value: at).padding(.bottom, 14).accessibilityHidden(true) }
        }
        .background(alignment: .bottom) { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(shell.theme[page].soft).padding(.top, -900) }
        .accessibilityElement().accessibilityLabel("商品照片，共 \(shots.count) 張").accessibilityAddTraits([.isImage, .isButton])
        .fullScreenCover(isPresented: $big) { Loupe(shots: shots, at: at ?? 0).hant() }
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
            .tabViewStyle(.page(indexDisplayMode: shots.count > 1 ? .always : .never)).background(Color.paper).offset(y: pull)
            .gesture(MagnifyGesture().onChanged { zoom = min(4, max(1, $0.magnification)) }.onEnded { _ in withAnimation(.slap) { zoom = 1 } })
            .simultaneousGesture(DragGesture(minimumDistance: 30).onChanged { if abs($0.translation.height) > abs($0.translation.width) * 1.5 { pull = max(0, $0.translation.height) } }.onEnded { if $0.translation.height > 120 { dismiss() } else { withAnimation(.slap) { pull = 0 } } })
            .overlay(alignment: .topTrailing) { Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).frame(width: 46, height: 46).glass(Circle(), tap: true) }.buttonStyle(.card).padding(18).accessibilityLabel("關閉") }
            .folds()
    }
}

/// 三種商品頁同一個架子：大圖 → 品名、價格、規格 → 一段一段 → 貼在最下面的購買單
struct ProductPage<Top: View, Rest: View, Foot: View>: View {
    let id: String, title: String, series: String, by: [String], line: String, shots: [Shot], page: String, fav: Bool, share: Share?
    var left: String?, height: CGFloat = 350
    /// 要捲到最上面、換到第幾張照片（點款式的小圖）
    var look: Binding<Int?> = .constant(nil)
    @ViewBuilder let top: Top                    // 品名上面的（倒數）
    @ViewBuilder let rest: Rest
    @ViewBuilder let foot: Foot
    @Environment(Shell.self) private var shell
    @State private var past = false              // 大標滑過去了：品名放到最上面那一條
    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Gallery(shots: shots, page: page, height: height, look: look).id("photo")
                    VStack(alignment: .leading, spacing: 14) {
                        top
                        TitleBlock(title: title, series: series, by: by, line: line, left: left)
                            .onGeometryChange(for: Bool.self) { $0.frame(in: .global).maxY < 110 } action: { past = $0 }
                    }
                    .padding(.horizontal, Gap.side).padding(.top, 24)
                    rest
                }
            }
            .crispTop().scrollDismissesKeyboard(.interactively)
            .onChange(of: look.wrappedValue) { _, i in if i != nil { withAnimation(.glide) { reader.scrollTo("photo", anchor: .top) } } }
        }
        .dock { foot }
        .toolbar {
            ToolbarItem(placement: .principal) { Text(title).font(.ming(17, .headline)).lineLimit(1).opacity(past ? 1 : 0).animation(.easeOut(duration: 0.18), value: past).accessibilityHidden(true) }
            ProductTools(id: id, fav: fav, share: share, shell: shell)
        }
    }
}
/// 黃色小框：VIP 價、代購先付什麼
struct SideNote: View {
    let title: String, text: String
    var go: (() -> Void)?
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { go?() } label: {
            HStack(spacing: 8) { VStack(alignment: .leading, spacing: 2) { Text(title).font(.subheadline.weight(.bold)); Text(text).font(.caption) }; if go != nil { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) } }
                .lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 13).padding(.vertical, 10).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }.foregroundStyle(Color.ink)
        }
        .buttonStyle(.card).disabled(go == nil).accessibilityElement(children: .combine)
    }
}

/// 價格下面、上面那幾行：大標、系列、其他
struct TitleBlock: View {
    let title: String, series: String, by: [String], line: String
    var left: String?
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.ming(28, .largeTitle)).lineSpacing(3).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            HStack(spacing: 12) {
                if !series.isEmpty { Button { shell.toTab("browse", ["q": .str(series), "line": .str(line)]) } label: { Text(series).font(.subheadline.weight(.semibold)).underline().frame(minHeight: 32) }.buttonStyle(.card).accessibilityHint("看這個系列的其他商品") }
                ForEach(by, id: \.self) { Text($0).font(.subheadline).foregroundStyle(Color.ink2) }
                if let left { Text(left).font(.subheadline.weight(.bold)).foregroundStyle(Color.stamp) }
            }
            .lineLimit(1)
        }
    }
}

/// 規格表：交期、建議售價、尺寸…；沒有尺寸的可以用 LINE 問
struct SpecTable: View {
    let rows: [Row]
    var ask: (() -> Void)?
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                SpecRow(k: r.k) {
                    if r.ask { HStack { Text(r.v ?? "").foregroundStyle(Color.ink2); Spacer(); if let ask { Button(action: ask) { Text("用 LINE 問").font(.subheadline.weight(.bold)).underline().frame(minHeight: 32) }.buttonStyle(.card) } } }
                    else { VStack(alignment: .leading, spacing: 3) { if let b = r.b { Text(b).fontWeight(.bold) }; if let v = r.v { Text(v).foregroundStyle(r.b == nil ? Color.ink : .ink2) } } }
                }
            }
            Rectangle().fill(Color.hair).frame(height: 1)
        }
    }
}

/// 貼在最下面的購買單：左邊說明、右邊小計；加減數量和唯一的主要按鈕
struct BuyBar<Left: View>: View {
    let note: String, sum: Int?, label: String, ok: Bool
    var lead = "小計"
    let add: () -> Void
    @ViewBuilder let left: Left
    @State private var hit = 0
    var body: some View {
        VStack(spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(note).font(.note.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 12)
                if let sum { Text(lead).font(.note.weight(.semibold)); Text(nt(sum)).font(.fat(24)).contentTransition(.numericText(value: Double(sum))).animation(.snappy, value: sum) }
            }
            HStack(spacing: 10) { left; Button { hit += 1; add() } label: { Text(label) }.buttonStyle(.inkTall).disabled(!ok).sensoryFeedback(.success, trigger: hit) }
        }
        .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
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
                TextField("", text: $text, axis: .vertical).font(.body).lineLimit(3...6).padding(14).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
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
