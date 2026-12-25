import SwiftUI

/// 逛逛的條件。切到別的分頁再回來還在；從首頁、商品頁帶條件來的時候整組換掉
struct Want: Equatable {
    var cat = "", q = "", sort = "hot", stock = "", origin = "", band = "", size = "", pool = ""
    var args: Args { ["cat": .str(cat), "q": .str(q), "sort": .str(sort), "stock": .str(stock), "origin": .str(origin), "band": .str(band), "size": .str(size), "pool": .str(pool)] }
    var filtered: Bool { !(cat + stock + origin + band + size + pool).isEmpty }
    func value(_ key: String) -> String { switch key { case "stock": stock; case "origin": origin; case "band": band; case "size": size; default: "" } }
    mutating func toggle(_ key: String, _ id: String) {
        let next = value(key) == id ? "" : id
        switch key { case "stock": stock = next; case "origin": origin = next; case "band": band = next; case "size": size = next; default: break }
    }
}

struct BrowseView: View {
    @Environment(Shell.self) private var shell
    @State private var want = Want()
    @State private var typed = ""
    @State private var more = 1              // 往下滑到底就多拿一段
    @FocusState private var typing: Bool

    var body: some View {
        Load("browse", want.args.merging(["n": .int(more * 45)]) { a, _ in a }) { (m: Browse) in
            BrowseBody(m: m, want: $want, typed: $typed, typing: $typing, clear: { clear() }) { if m.count > m.items.count { more += 1 } }
        }
        .toolbar(.hidden, for: .navigationBar)
        .task(id: typed) {                   // 打字打到一半不用一直找：停 0.16 秒再找
            let q = typed.trimmingCharacters(in: .whitespaces)
            guard q != want.q else { return }
            try? await Task.sleep(for: .milliseconds(160))
            if !Task.isCancelled { want.q = q }
        }
        .onChange(of: want) { more = 1 }
        .onChange(of: shell.parcel["browse"], initial: true) { _, p in if let p { shell.parcel["browse"] = nil; open(p) } }
    }

    private func clear() { want = Want(sort: want.sort); typed = "" }

    /// 別頁帶條件來：先換到找得到東西的那一區，再套上條件
    private func open(_ p: Args) {
        if p["focus"]?.isTrue == true { Task { try? await Task.sleep(for: .milliseconds(350)); typing = true }; return }
        struct Start: Decodable { var line: String }
        Task {
            if let s: Start = try? await shell.brain.view("browseStart", p) { await shell.act("line", ["line": .str(s.line)]) }
            want = Want(cat: p["cat"]?.string ?? "", q: p["q"]?.string ?? "", sort: p["sort"]?.string ?? "hot", pool: p["pool"]?.string ?? "")
            typed = want.q
        }
    }
}

private struct BrowseBody: View {
    let m: Browse
    @Binding var want: Want
    @Binding var typed: String
    var typing: FocusState<Bool>.Binding
    let clear: () -> Void, reach: () -> Void
    @Environment(Shell.self) private var shell
    @State private var sorting = false
    @State private var sizing = false
    @State private var safeTop: CGFloat = 0
    @State private var stuck = false            // 往下滑了：搜尋那一條底下畫一條線

    private var page: String { m.lines.first { $0.id == m.line }?.pg ?? "cover" }
    /// 九個一組：第一個寬寬的一塊，其他兩個一排
    private var leaves: [[Card]] { stride(from: 0, to: m.items.count, by: 9).map { Array(m.items[$0..<min($0 + 9, m.items.count)]) } }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: .sectionHeaders) {
                    Section {
                        LineTabs(lines: m.lines, at: m.line) { id in clear(); Task { await shell.act("line", ["line": .str(id)]) } }.padding(.horizontal, Gap.side).id("top")
                            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { stuck = $0 < safeTop + 60 }
                        head
                        tools
                        if let e = m.empty { EmptyBox(m: m, e: e, want: $want, typed: $typed, clear: clear) }
                        ForEach(Array(leaves.enumerated()), id: \.element.first?.id) { i, xs in
                            VStack(spacing: 26) {
                                WideCard(card: xs[0], page: color(i))
                                if xs.count > 1 { CardGrid(cards: Array(xs.dropFirst()), spot: "browse") }
                            }
                            .padding(.horizontal, Gap.side).padding(.bottom, 34)
                            .onAppear { if i >= leaves.count - 2 { reach() } }
                        }
                        if !m.items.isEmpty, m.items.count >= m.count { Text("到底了，共 \(m.count) 款").font(.note).foregroundStyle(Color.ink2).frame(maxWidth: .infinity).padding(.bottom, 40) }
                    } header: { search }
                }
            }
            .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { safeTop = $0 }
            .scrollDismissesKeyboard(.immediately)
            .onChange(of: want) { withAnimation(.glide) { reader.scrollTo("top", anchor: .bottom) } }
        }
        .background(Color.paper)
        .sheet(isPresented: $sorting) { SortSheet(sorts: m.sorts, at: want.sort) { want.sort = $0; sorting = false } }
        .sheet(isPresented: $sizing) { if let s = m.sizes { SizeSheet(s: s, at: want.value(s.key)) { id in if want.value(s.key) != id { want.toggle(s.key, id.isEmpty ? want.value(s.key) : id) }; sizing = false } } }
    }

    /// 搜尋：黏在最上面，商品從底下捲過去
    private var search: some View {
        HStack(spacing: 9) {
            Image(systemName: "magnifyingglass").font(.system(size: 16, weight: .semibold))
            TextField("搜尋商品、角色，例如 吉伊卡哇", text: $typed).font(.body).focused(typing).submitLabel(.search).autocorrectionDisabled().textInputAutocapitalization(.never)
            if !typed.isEmpty { Button { typed = ""; typing.wrappedValue = true } label: { Image(systemName: "xmark.circle.fill").font(.system(size: 17)).foregroundStyle(Color.waiting).frame(width: 40, height: 44) }.buttonStyle(.card).accessibilityLabel("清除搜尋") }
        }
        .padding(.leading, 16).padding(.trailing, typed.isEmpty ? 16 : 4).frame(height: 48)
        .background { Capsule().fill(Color.shelf) }
        .padding(.horizontal, Gap.side).padding(.top, 6).padding(.bottom, 12)
        .background { TopSlab(up: safeTop, line: stuck) }
    }

    private var head: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) { Text(m.title).font(.ming(31, .largeTitle)).lineLimit(2).minimumScaleFactor(0.7); if let w = m.within { Text(w).font(.note) } }
                Spacer(minLength: 10)
                HStack(alignment: .firstTextBaseline, spacing: 4) { Text(comma(m.count)).font(.fat(27)).contentTransition(.numericText(value: Double(m.count))); Text("款").font(.note.weight(.semibold)) }.accessibilityElement(children: .combine).accessibilityLabel("找到 \(m.count) 款")
            }
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 12) {
                    cat("", "全部", nil)
                    ForEach(m.cats) { c in cat(c.id, c.name, c.shot) }
                }
            }
            .scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent).padding(.horizontal, -Gap.side)
        }
        .padding(.horizontal, Gap.side).padding(.top, 24).padding(.bottom, 18)
        .background { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(shell.theme[page].soft) }
    }
    private func cat(_ id: String, _ name: String, _ shot: Shot?) -> some View {
        let on = want.cat == id
        return Button { want.cat = on ? "" : id } label: {
            VStack(spacing: 6) {
                Group {
                    if let shot { Tile(shot: shot, side: 66, pad: 6, round: 18, fill: .white.opacity(0.66)) }
                    else { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.white).aspectRatio(1, contentMode: .fit).overlay { Text(comma(m.all)).font(.fat(m.all > 9999 ? 16 : m.all > 999 ? 19 : 23)).lineLimit(1) } }
                }
                .overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Color.ink, lineWidth: on ? 2 : 0) }
                Text(name).font(.caption.weight(on ? .bold : .medium)).lineLimit(1)
            }
            .frame(width: 68).padding(.vertical, 2)
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }

    private var tools: some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    if let p = m.pool { Chip(text: p.name, icon: "xmark", on: true) { want.pool = "" } }
                    Chip(text: m.sorts.first { $0.id == want.sort }?.name ?? "熱賣", icon: "arrow.up.arrow.down", more: true) { sorting = true }
                    if let s = m.sizes { let at = want.value(s.key); Chip(text: s.opts.first { $0.id == at }?.name ?? s.word, icon: nil, on: !at.isEmpty, more: true) { sizing = true } }
                    ForEach(m.picks) { p in Chip(text: p.name, icon: nil, on: want.value(p.key) == p.id) { want.toggle(p.key, p.id) } }
                    if m.filtered == true { Chip(text: "清除條件", icon: "xmark", run: clear) }
                }
            }
            .scrollIndicators(.hidden).contentMargins(.horizontal, Gap.side, for: .scrollContent)
            if let n = m.note {
                Button { if let go = n.go { shell.go(go) } } label: {
                    HStack(spacing: 8) {
                        if let t = n.tier { Badge(mark: Mark(k: t.id == "vip" ? "pre" : "now", t: t.name)) }
                        (Text(n.lead).bold() + Text(n.text)).font(.note).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        if n.go != nil { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink2) }
                    }
                    .frame(minHeight: 44)
                }
                .buttonStyle(.card).disabled(n.go == nil).padding(.horizontal, Gap.side)
            }
        }
        .padding(.top, 12).padding(.bottom, 18)
    }

    /// 寬寬的那一塊用商品適合的那一色；跟上一塊一樣就換下一個
    private func color(_ i: Int) -> String {
        let turn = ["lemon", "sky", "pink", "alt"]
        var prev = page, now = page
        for k in 0...max(0, i) where k < leaves.count {
            let s = leaves[k][0].shot, own = s.cut ? s.pg : turn[k % 4]
            now = own != prev ? own : turn[((turn.firstIndex(of: own) ?? -1) + 1) % 4]
            prev = now
        }
        return now
    }
}

/// 一組的第一個：左邊系列、品名、價格，右邊商品
private struct WideCard: View {
    let card: Card, page: String
    @Environment(Shell.self) private var shell
    var body: some View {
        CardLink(card: card, spot: "wide") {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 5) {
                    if !card.series.isEmpty { Text(card.series).font(.note) }
                    Text(card.name).font(.ming(20, .title3)).lineLimit(3).multilineTextAlignment(.leading)
                    CostView(cost: card.price, size: 38)
                    HStack(spacing: 7) { Badge(mark: card.badge); MetaView(meta: card.meta, end: card.end) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Group { if card.shot.cut { Pic(shot: card.shot, size: 190) } else { Pic(shot: card.shot, size: 190).clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous)) } }
                    .frame(width: 146, height: 172).zoomFrom("wide/\(card.id)")
            }
            .padding(18).background { RoundedRectangle(cornerRadius: Round.sheet, style: .continuous).fill(shell.theme[page].soft) }
        }
    }
}

/// 找不到：說為什麼，給出路（清條件、別區有、常找的角色、許願）
private struct EmptyBox: View {
    let m: Browse, e: Browse.Empty
    @Binding var want: Want
    @Binding var typed: String
    let clear: () -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(e.title).font(.ming(29, .largeTitle))
            Text(e.text).font(.body)
            Button("看全部商品", action: clear).buttonStyle(.ink)
            if e.loose > 0 { Button("拿掉篩選（\(e.loose) 款）") { want = Want(q: want.q, sort: want.sort) }.buttonStyle(.soft) }
            ForEach(e.others) { o in Button("看\(o.name)的 \(o.n) 款") { Task { await shell.act("line", ["line": .str(o.id)]) } }.buttonStyle(.soft) }
            if !want.q.isEmpty { Button { shell.go("wish", ["zone": .str(m.line), "q": .str(want.q)]) } label: { Label("許願這個商品", systemImage: "star") }.buttonStyle(.soft) }
            if !e.ideas.isEmpty {
                Text("大家常找").font(.ming(18, .headline)).padding(.top, 10)
                HStack(spacing: 8) { ForEach(e.ideas, id: \.self) { s in Chip(text: s, icon: nil) { typed = s } } }
            }
        }
        .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 60)
    }
}

/// 面板裡的一個選項
struct OptionRow: View {
    let name: String, note: String, on: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack { VStack(alignment: .leading, spacing: 2) { Text(name).font(.ming(17, .headline)); Text(note).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 8); Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.title3).foregroundStyle(on ? Color.ink : .hair2) }
                .padding(.horizontal, 16).padding(.vertical, 12).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.shelf) }
                .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.ink, lineWidth: on ? 2 : 0) }
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
    }
}
/// 從下面升上來的面板：標題＋內容，高度剛好
struct Sheet<C: View>: View {
    let title: String
    @ViewBuilder let content: C
    @Environment(\.dismiss) private var dismiss
    @State private var tall: CGFloat = 320
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack { Text(title).font(.ming(22)).accessibilityAddTraits(.isHeader); Spacer(); Button { dismiss() } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).frame(width: 44, height: 44).glass(Circle(), tap: true) }.buttonStyle(.card).accessibilityLabel("關閉") }
                content
            }
            .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 24)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { tall = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(min(tall, 640)), .large]).presentationDragIndicator(.visible)
    }
}
private struct SortSheet: View {
    let sorts: [Browse.Sort], at: String
    let pick: (String) -> Void
    var body: some View { Sheet(title: "要怎麼排") { ForEach(sorts) { s in OptionRow(name: s.name, note: s.note, on: s.id == at) { pick(s.id) } } } }
}
private struct SizeSheet: View {
    let s: Browse.Sizes, at: String
    let pick: (String) -> Void
    var body: some View {
        Sheet(title: s.title) {
            OptionRow(name: "全部\(s.word)", note: "\(s.all) 款", on: at.isEmpty) { pick("") }
            ForEach(s.opts) { o in OptionRow(name: o.name, note: o.note, on: o.id == at) { pick(o.id) }.disabled(o.n == 0 && o.id != at).opacity(o.n == 0 && o.id != at ? 0.45 : 1) }
            Text(s.note).font(.note).foregroundStyle(Color.ink2)
        }
    }
}
