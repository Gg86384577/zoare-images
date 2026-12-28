import SwiftUI

// 逛逛（老闆 12/27 看過的樣子，跟網頁版 app/js/shop/browse.js 同一頁）：
// 上面一張這一區顏色的紙：搜尋和篩選（玻璃的，往下滑收起來、往上滑一點就回來）→ 三區的字 → 現在在看什麼、幾款、怎麼排 → 分類（往下滑，名字黏在最上面）
// 下面一張白紙：加了哪些條件 → 這一區的規則一句話 → 兩個一排的商品 → 最後小貓：找不到就許願

/// 逛逛的條件：打的字三區共用，其他的每一區各記各的。切到別的分頁再回來還在
struct Want: Equatable {
    var q = "", by: [String: [String: String]] = [:]
    var args: Args { ["q": .str(q), "by": .dict(by.mapValues { .dict($0.mapValues(JSON.str)) })] }
    func of(_ line: String, _ key: String) -> String { by[line]?[key] ?? "" }
    mutating func put(_ line: String, _ key: String, _ id: String) { by[line, default: [:]][key] = id.isEmpty ? nil : id }
    /// 再按一次就是不要這個條件
    mutating func toggle(_ line: String, _ key: String, _ id: String) { put(line, key, of(line, key) == id ? "" : id) }
    /// 條件全部拿掉，怎麼排留著
    mutating func bare(_ line: String) { by[line] = by[line]?.filter { $0.key == "sort" } }
}

struct BrowseView: View {
    @Environment(Shell.self) private var shell
    @State private var want = Want()
    @State private var typed = ""
    @State private var more = 1              // 往下滑到底就多拿一段
    @FocusState private var typing: Bool

    var body: some View {
        Load("browse", want.args.merging(["n": .int(more * 48)]) { a, _ in a }) { (m: Browse) in
            BrowseBody(m: m, want: $want, typed: $typed, typing: $typing) { if m.count > m.items.count { more = max(more, m.items.count / 48 + 1) } }
        }
        .toolbar(.hidden, for: .navigationBar)
        .task(id: typed) {                   // 打字打到一半不用一直找：停 0.15 秒再找
            let q = String(typed.prefix(60)).trimmingCharacters(in: .whitespaces)
            guard q != want.q else { return }
            try? await Task.sleep(for: .milliseconds(150))
            if !Task.isCancelled { want.q = q }
        }
        .onChange(of: want) { more = 1 }
        .onChange(of: shell.parcel["browse"], initial: true) { _, p in if let p { shell.parcel["browse"] = nil; open(p) } }
    }

    /// 別頁帶條件來：先換到找得到東西的那一區，那一區換成帶來的條件
    private func open(_ p: Args) {
        if p["focus"]?.isTrue == true { Task { try? await Task.sleep(for: .milliseconds(350)); typing = true }; return }
        struct Start: Decodable { var line: String, q: String, want: [String: String] }
        Task {
            guard let s: Start = try? await shell.brain.view("browseStart", p) else { return }
            await shell.act("line", ["line": .str(s.line)])
            var by = want.by
            by[s.line] = s.want.filter { !$0.value.isEmpty }
            want = Want(q: s.q, by: by)
            typed = s.q
        }
    }
}

/// 最上面那一排（逛逛、首頁）：往下滑一點點（24）收起來，畫面都給商品；往上滑一點點（12）就回來
final class Shy {
    var y: CGFloat = 0, edge: CGFloat = 0
    var seat: CGFloat = 10_000               // 分類那一排（沒黏住的話）會在哪裡
    var hold = Date.distantPast              // 自己捲過去的時候不算
    /// 滑到 now 了：要不要收起來、放出來
    func flips(_ now: CGFloat, hid: Bool, keep: Bool) -> Bool {
        y = max(0, now)
        edge = hid ? max(edge, y) : min(edge, y)
        if Date.now < hold { edge = y; return false }
        guard hid ? y < 30 || y < edge - 12 : !keep && y > 54 && y > edge + 24 else { return false }
        edge = y
        return true
    }
}
private let finder: CGFloat = 56             // 搜尋那一條連上下的空白多高
private let names: CGFloat = 46              // 分類的名字那一條多高

private struct BrowseBody: View {
    private enum Up: String, Identifiable { case sort, sift, shelf; var id: String { rawValue } }
    let m: Browse
    @Binding var want: Want
    @Binding var typed: String
    var typing: FocusState<Bool>.Binding
    let reach: () -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.accessibilityVoiceOverEnabled) private var spoken
    @State private var up: Up?                 // 開著哪一張面板
    @State private var zone = ""               // 手指按到哪一區（大腦還沒回，底線先過去）
    @State private var slide: CGFloat = 0      // 換一區：字從旁邊推進來（-1…1）
    @State private var safeTop: CGFloat = 0
    @State private var shy = Shy()
    @State private var hid = false             // 搜尋收起來了
    @State private var stuck = false           // 分類黏在最上面了
    @State private var gone = false            // 滑下去了

    private var sheen: Sheen { shell.theme[m.line] }
    private var women: Bool { m.line == "women" }
    private var pics: CGFloat { m.shelf.pics ? 84 : 0 }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(spacing: 0) {
                    lid(reader).id("top")
                    strip(reader).zIndex(2)
                    LazyVStack(alignment: .leading, spacing: 0) { sheet(reader) }
                }
            }
            .scrollDismissesKeyboard(.immediately)
            .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { safeTop = $0; settle() }
            .overlay(alignment: .top) { fog }
            .overlay(alignment: .top) {
                FindBar(typed: $typed, place: m.find, n: m.chosen.count, typing: typing) { typing.wrappedValue = false; up = .sift }
                    .offset(y: hid ? -14 : 0).opacity(hid ? 0 : 1).allowsHitTesting(!hid)
            }
            .rises { show(); withAnimation(still ? nil : .glide) { reader.scrollTo("top", anchor: .top) } }
            .sheet(item: $up) { panel($0, reader) }
        }
        .background(Color.back).environment(\.light, women)
        .onChange(of: m.line, initial: true) { was, now in
            zone = now
            let ids = m.lines.map(\.id), a = ids.firstIndex(of: was) ?? 0, b = ids.firstIndex(of: now) ?? 0
            guard a != b, !still else { return }
            slide = b > a ? 1 : -1
            withAnimation(.timingCurve(0.22, 1, 0.36, 1, duration: 0.36)) { slide = 0 }
        }
        .onChange(of: typing.wrappedValue) { _, on in if on { show() } }
        .onChange(of: hid) { settle() }
    }

    // MARK: 滑到哪裡

    private func moved(_ minY: CGFloat) {
        let y = safeTop - minY
        if shy.flips(y, hid: hid, keep: typing.wrappedValue || spoken) { withAnimation(still ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.3)) { hid.toggle() } }
        if gone != (y > 30) { withAnimation(.easeOut(duration: 0.2)) { gone = y > 30 } }
    }
    private func show() { guard hid else { return }; shy.edge = shy.y; withAnimation(still ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.3)) { hid = false } }
    /// 分類那一排黏住了沒
    private func settle() { let on = shy.seat <= safeTop + (hid ? 0 : finder) - pics + 0.5; if on != stuck { withAnimation(.easeOut(duration: 0.18)) { stuck = on } } }
    /// 換了條件：已經滑下去的，回到商品的第一排
    private func change(_ reader: ScrollViewProxy, _ edit: (inout Want) -> Void) {
        edit(&want)
        if stuck { shy.hold = .now + 0.4; reader.scrollTo("goods", anchor: .top) }
    }
    /// 換一區。正在打字的話，鍵盤先收起來，才看得到商品
    private func turn(_ id: String, _ reader: ScrollViewProxy) {
        typing.wrappedValue = false
        guard id != m.line else { return }
        zone = id
        show()
        shy.hold = .now + 0.4
        reader.scrollTo("top", anchor: .top)
        Task { await shell.act("line", ["line": .str(id)]) }
    }

    // MARK: 上面那張紙

    private func lid(_ reader: ScrollViewProxy) -> some View {
        VStack(spacing: 0) {
            Zones(lines: m.lines, at: zone.isEmpty ? m.line : zone) { turn($0, reader) }
            headline
        }
        .padding(.top, 60).frame(maxWidth: .infinity).foregroundStyle(sheen.text)
        .background { sheen.soft.padding(.top, -900) }
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { moved($0) }
    }
    /// 現在在看什麼、幾款；右邊怎麼排
    private var headline: some View {
        let sort = want.of(m.line, "sort").isEmpty ? m.sort : want.of(m.line, "sort"), name = m.sorts.first { $0.id == sort }?.name ?? ""
        return HStack(alignment: .bottom, spacing: 14) {
            VStack(alignment: .leading, spacing: 1) {
                Text(m.title).ming(27, .title).lineLimit(2).minimumScaleFactor(0.8).fixedSize(horizontal: false, vertical: true).padding(.vertical, -1).accessibilityLabel(bare(m.title)).accessibilityAddTraits(.isHeader)
                HStack(spacing: 0) {
                    Text(comma(m.count)).plain(14, .semibold).monospacedDigit().contentTransition(.numericText(value: Double(m.count)))
                    Text(" 款" + (m.within.map { "・\($0)" } ?? "")).plain(14, .medium).lineLimit(1)
                }
                .frame(minHeight: 21).accessibilityElement(children: .ignore).accessibilityLabel("找到 \(m.count) 款" + (m.within.map { "，\($0)" } ?? ""))
            }
            .frame(maxWidth: .infinity, alignment: .leading).modifier(Slid(at: slide))
            if !m.sorts.isEmpty {
                Button { up = .sort } label: {
                    HStack(spacing: 3) { Text(name).plain(14.5, .semibold).lineLimit(1); Image(systemName: "chevron.down").font(.system(size: 11, weight: .bold)) }
                        .frame(minWidth: 44, minHeight: 44, alignment: .bottomTrailing).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel("怎麼排：\(name)")
            }
        }
        .frame(minHeight: 58, alignment: .bottom).padding(.top, 12).padding(.horizontal, Room.slim ? 16 : Gap.side)
    }
    /// 分類：紙的最下面一段。滑下去的時候，那一排自己停在搜尋下面
    private func strip(_ reader: ScrollViewProxy) -> some View {
        sheen.soft.frame(height: pics + names)
            .overlay(alignment: .bottom) { PaperEdge().offset(y: PaperEdge.deep) }
            .overlay(alignment: .top) {
                // 捲到這裡的話：分類那一排剛好黏住，下面就是第一排商品
                let low = pics - (hid ? 0 : finder)
                Color.clear.frame(width: 1, height: 1).alignmentGuide(.top) { _ in -low }.id("goods").accessibilityHidden(true)
            }
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { shy.seat = $0; settle() }
            .overlay {
                CatRow(m: m, at: want.of(m.line, m.shelf.key), slide: slide, pick: { id in change(reader) { $0.toggle(m.line, m.shelf.key, id) } }, all: { up = .shelf })
                    .foregroundStyle(stuck ? Color.words : sheen.text)
                    .modifier(Sticky(up: hid ? 0 : 1, safe: safeTop, pics: pics, on: stuck))
            }
    }
    /// 紙往上走、分類還沒黏住的時候：時間、電池那一條後面墊紙的顏色
    private var fog: some View {
        LinearGradient(stops: [.init(color: sheen.soft, location: 0), .init(color: sheen.soft, location: 0.6), .init(color: sheen.soft.opacity(0), location: 1)], startPoint: .top, endPoint: .bottom)
            .frame(height: safeTop + 40).offset(y: -safeTop).opacity(gone && !stuck ? 1 : 0).animation(.easeOut(duration: 0.2), value: gone && !stuck).allowsHitTesting(false).accessibilityHidden(true)
    }

    // MARK: 下面那張紙

    @ViewBuilder private func sheet(_ reader: ScrollViewProxy) -> some View {
        let side: CGFloat = Room.slim ? 16 : Gap.side, rows = WareRow.pairs(m.items)
        if !m.chosen.isEmpty { Chosen(list: m.chosen, drop: { key in change(reader) { $0.put(m.line, key, "") } }, all: { change(reader) { $0.bare(m.line) } }).modifier(Slid(at: slide)) }
        if let n = m.note { RuleLine(n: n).padding(.horizontal, side).modifier(Slid(at: slide)) }
        if let e = m.empty {
            NoGoods(e: e, go: { change(reader) { w in if e.loose == 0 { typed = ""; w.q = "" }; w.bare(m.line) } }, line: { turn($0, reader) }, type: { typed = $0 })
                .padding(.horizontal, side).modifier(Slid(at: slide))
        }
        ForEach(rows) { two in
            WareRow(two: two, spot: "browse").padding(.horizontal, women ? 14 : side).padding(.bottom, women ? 32 : 34).modifier(Slid(at: slide))
                .onAppear { if rows.suffix(6).contains(where: { $0.id == two.id }) { reach() } }
        }
        if m.count > 12, m.items.count >= m.count { Text("到底了，共 \(comma(m.count)) 款").plain(13).foregroundStyle(Color.soft).frame(maxWidth: .infinity).padding(.top, 4).padding(.bottom, 18) }
        Kitten(w: m.wish, sheen: sheen) { shell.go("wish", want.q.isEmpty ? ["zone": .str(m.line)] : ["zone": .str(m.line), "q": .str(want.q)]) }.padding(.top, rows.isEmpty ? 60 : 30)
    }

    @ViewBuilder private func panel(_ p: Up, _ reader: ScrollViewProxy) -> some View {
        switch p {
        case .sort:
            let sort = want.of(m.line, "sort").isEmpty ? m.sort : want.of(m.line, "sort")
            Sheet(title: "要怎麼排") { VStack(spacing: 8) { ForEach(m.sorts) { s in OptionRow(name: s.name, note: s.note, on: s.id == sort) { up = nil; change(reader) { $0.put(m.line, "sort", s.id) } } } } }
        case .sift: SiftSheet(line: m.line, want: want) { edit in change(reader, edit) }
        case .shelf: Sheet(title: "全部分類") { AllCats(list: m.shelf.list, at: want.of(m.line, m.shelf.key)) { id in up = nil; change(reader) { $0.put(m.line, m.shelf.key, id) } } }
        }
    }
}
/// 換一區的時候從旁邊推進來
private struct Slid: ViewModifier {
    let at: CGFloat
    func body(content: Content) -> some View { content.offset(x: at * 44).opacity(1 - Double(abs(at))) }
}
/// 分類那一排：滑到搜尋下面就停住，圖一邊往上走一邊淡掉、只剩名字；搜尋收起來的時候再往上靠。
/// 位置在畫的那一刻才算（visualEffect），滑得再快也不會抖；up 用動畫走，搜尋收、放的時候跟著慢慢移
private struct Sticky: ViewModifier, Animatable {
    var up: CGFloat                      // 搜尋那一條：1 在、0 收起來了
    let safe: CGFloat, pics: CGFloat, on: Bool
    var animatableData: CGFloat { get { up } set { up = newValue } }
    func body(content: Content) -> some View {
        let stop = safe + finder * up - pics
        content
            .mask {
                VStack(spacing: 0) {
                    if pics > 0 { Color.black.frame(height: pics).visualEffect { c, g in c.opacity(Double(min(1, max(0, (g.frame(in: .global).minY - stop) / 60)))) } }
                    Color.black
                }
            }
            .background {
                Rectangle().fill(.ultraThinMaterial).overlay { Color.back.opacity(0.8) }
                    .overlay(alignment: .bottom) { Rectangle().fill(Color.words.opacity(0.16)).frame(height: 0.7) }
                    .padding(.top, -(safe + finder + 8)).opacity(on ? 1 : 0).allowsHitTesting(false).accessibilityHidden(true)
            }
            .visualEffect { c, g in c.offset(y: max(0, stop - g.frame(in: .global).minY)) }
    }
}

/// IP批發｜女裝批發｜各國代購：紙上的三個字，選到的下面有一條線
struct Zones: View {
    let lines: [LineTab], at: String
    let pick: (String) -> Void
    var body: some View {
        HStack(spacing: Room.slim ? 0 : 6) {
            ForEach(lines) { l in
                let on = l.id == at
                Button { pick(l.id) } label: {
                    Text(l.name).plain(15.5, .bold).lineLimit(1).minimumScaleFactor(0.8).opacity(on ? 1 : 0.74).padding(.horizontal, 12).frame(height: 44)
                        .overlay(alignment: .bottom) { Capsule().frame(width: on ? 26 : 0, height: 3).padding(.bottom, 5) }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .frame(maxWidth: .infinity).padding(.horizontal, 8).animation(.glide, value: at).sensoryFeedback(.selection, trigger: at)
    }
}

/// 分類那一排：批發有圖，女裝、代購只有字。太多的放前十三個，其他的從「全部分類」挑；選到的那一個自己捲到中間
private struct CatRow: View {
    let m: Browse, at: String, slide: CGFloat
    let pick: (String) -> Void, all: () -> Void
    private var few: Bool { m.shelf.pics && m.shelf.list.count > 14 }
    private var shown: [Browse.Shelf.One] {
        let list = m.shelf.list, a = few ? Array(list.prefix(13)) : list
        guard !a.contains(where: { $0.id == at }), let x = list.first(where: { $0.id == at }) else { return a }
        return Array(a.prefix(1)) + [x] + Array(a.dropFirst())
    }
    var body: some View {
        ScrollViewReader { r in
            ScrollView(.horizontal) {
                HStack(spacing: 0) {
                    ForEach(shown) { c in
                        CatOne(name: c.name, on: c.id == at, pics: m.shelf.pics, women: m.line == "women") { pick(c.id) } pic: {
                            if let shot = c.shot { Pic(shot: shot, size: 66).frame(width: 66, height: 66, alignment: .bottom) } else { CatDot { Image(systemName: "square.grid.2x2").font(.system(size: 19, weight: .medium)) } }
                        }
                        .id(c.id)
                    }
                    if few { CatOne(name: "全部分類", on: false, pics: true, women: false, run: all) { CatDot { Text("＋\(m.shelf.list.count - 13)").font(.play(19)).lineLimit(1) } } }
                }
                .padding(.horizontal, Room.slim ? 8 : 12)
            }
            .scrollIndicators(.hidden)
            .onChange(of: at, initial: true) { withAnimation(.glide) { r.scrollTo(at, anchor: .center) } }
            .onChange(of: m.line) { r.scrollTo(at, anchor: .center) }
        }
        .modifier(Slid(at: slide)).dynamicTypeSize(...DynamicTypeSize.xxLarge).sensoryFeedback(.selection, trigger: at)
    }
}
private struct CatDot<C: View>: View {
    @ViewBuilder let inside: C
    @Environment(Shell.self) private var shell
    var body: some View { ZStack { Circle().fill(shell.theme["cover"].tint); inside }.frame(width: 54, height: 54).frame(width: 66, height: 66) }
}
private struct CatOne<P: View>: View {
    let name: String, on: Bool, pics: Bool, women: Bool
    let run: () -> Void
    @ViewBuilder let pic: P
    var body: some View {
        Button(action: run) {
            VStack(spacing: 0) {
                if pics { pic.padding(.top, 16).padding(.bottom, 2) }
                word.lineLimit(1).minimumScaleFactor(0.8).frame(height: names)
            }
            .padding(.horizontal, pics ? 3 : 10).frame(width: pics ? (Room.slim ? 74 : 80) : nil).frame(minWidth: 44)
            .overlay(alignment: .bottom) { line }
            .contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityLabel(name).accessibilityAddTraits(on ? .isSelected : []).animation(.timingCurve(0.22, 1, 0.36, 1, duration: 0.28), value: on)
    }
    @ViewBuilder private var word: some View {
        if women { Text(name).font(on ? .ming(16, .headline) : .song(16, .headline)).tracking(0.8) } else { Text(name).plain(14, on ? .bold : .medium) }
    }
    @ViewBuilder private var line: some View {
        if women { Rectangle().frame(height: 1.5).padding(.horizontal, 10).scaleEffect(x: on ? 1 : 0.01).opacity(on ? 1 : 0).padding(.bottom, 7) }
        else { Rectangle().frame(width: on ? 24 : 0, height: 2).padding(.bottom, 7) }
    }
}
/// 全部的分類，一次看完：圖、名字、幾款
private struct AllCats: View {
    let list: [Browse.Shelf.One], at: String
    let pick: (String) -> Void
    var body: some View {
        Even(per: Room.slim ? 3 : 4, gap: 10, line: 20) {
            ForEach(list) { c in
                Button { pick(c.id) } label: {
                    VStack(spacing: 0) {
                        RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf).aspectRatio(1, contentMode: .fit)
                            .overlay { if let shot = c.shot { Pic(shot: shot, size: 84).padding(shot.cut ? 7 : 0) } else { Image(systemName: "square.grid.2x2").font(.system(size: 23, weight: .medium)) } }
                            .clipShape(RoundedRectangle(cornerRadius: Round.tile, style: .continuous))
                            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).stroke(Color.words, lineWidth: c.id == at ? 2 : 0) }
                        Text(c.name).plain(13, .semibold).lineLimit(2).multilineTextAlignment(.center).padding(.top, 7)
                        Text("\(comma(c.n)) 款").plain(12).monospacedDigit().foregroundStyle(Color.ink2).lineLimit(1).padding(.top, 1)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(c.id == at ? .isSelected : [])
            }
        }
    }
}

/// 搜尋：一片玻璃，跟首頁那一條同一個位置；右邊是篩選。打字的時候外框變清楚
private struct FindBar: View {
    @Binding var typed: String
    let place: String, n: Int
    var typing: FocusState<Bool>.Binding
    let sift: () -> Void
    private let grey = Color(hex: "#5d5650")
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .semibold)).accessibilityHidden(true)
            TextField("", text: $typed, prompt: Text(place).foregroundStyle(grey)).plain(16, .medium).focused(typing).submitLabel(.search).autocorrectionDisabled().textInputAutocapitalization(.never).frame(minHeight: 44).accessibilityLabel("搜尋商品")
            if !typed.isEmpty {
                Button { typed = ""; typing.wrappedValue = true } label: { Image(systemName: "xmark").font(.system(size: 14, weight: .bold)).foregroundStyle(grey).frame(width: 38, height: 44).contentShape(Rectangle()) }
                    .buttonStyle(.card).accessibilityLabel("清除搜尋")
            }
            Button(action: sift) {
                HStack(spacing: 5) { Image(systemName: "slider.horizontal.3").font(.system(size: 15, weight: .semibold)); Text(n > 0 ? "篩選 \(n)" : "篩選").plain(14, .semibold).lineLimit(1) }
                    .foregroundStyle(n > 0 ? Color(hex: "#fffaf4") : .words).padding(.leading, 11).padding(.trailing, 13).frame(height: 36)
                    .background { Capsule().fill(n > 0 ? Color.words : .clear) }.frame(height: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityLabel(n > 0 ? "篩選，已經選了 \(n) 個" : "篩選")
        }
        .foregroundStyle(Color.words).padding(.leading, 15).padding(.trailing, 5).frame(height: 46).dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .glass(Capsule(), tint: Color(hex: "#fffcf8").opacity(0.8))
        .overlay { Capsule().stroke(Color.words, lineWidth: 1.5).opacity(typing.wrappedValue ? 1 : 0).animation(.easeOut(duration: 0.16), value: typing.wrappedValue).allowsHitTesting(false) }
        .padding(.horizontal, 12).padding(.top, 6)
    }
}

/// 加了哪些條件：按一下就拿掉
private struct Chosen: View {
    let list: [Browse.Pick]
    let drop: (String) -> Void, all: () -> Void
    var body: some View {
        Flow(gap: 8, line: 0) {
            ForEach(list, id: \.key) { x in
                Button { drop(x.key) } label: {
                    HStack(spacing: 5) { Text(x.name).plain(14, .semibold).lineLimit(1); Image(systemName: "xmark").font(.system(size: 10, weight: .bold)) }
                        .foregroundStyle(Color(hex: "#fffaf4")).padding(.leading, 14).padding(.trailing, 11).frame(minHeight: 36).background { Capsule().fill(Color.words) }
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel("不要只看「\(x.name)」")
            }
            if list.count > 1 { UnderLink("全部拿掉", run: all) }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.top, 14)
    }
}
/// 這一區的規則，一句話
private struct RuleLine: View {
    let n: Browse.Note
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { if let go = n.go { shell.go(go) } } label: {
            HStack(spacing: 9) {
                if let t = n.tier { Badge(mark: Mark(k: t.id == "vip" ? "pre" : "now", t: t.name)) }
                (Text(n.lead).fontWeight(.bold).foregroundStyle(Color.words) + Text(n.text)).plain(13.5, .medium).lineSpacing(4.5).foregroundStyle(Color.soft).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                if n.go != nil { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.soft) }
            }
            .padding(.top, 15).padding(.bottom, 13).frame(minHeight: 56).contentShape(Rectangle())
        }
        .buttonStyle(.card).disabled(n.go == nil).accessibilityLabel(bare(n.lead + n.text))
    }
}
/// 找不到：說為什麼，給出路（拿掉條件、別區有、大家常找的）
private struct NoGoods: View {
    let e: Browse.Empty
    let go: () -> Void, line: (String) -> Void, type: (String) -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(e.title).ming(30, .largeTitle).fixedSize(horizontal: false, vertical: true).accessibilityLabel(bare(e.title)).accessibilityAddTraits(.isHeader)
            Clean(e.text).plain(15).lineSpacing(5).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 8).padding(.bottom, 20)
            Flow(gap: 12) {
                Button(e.go, action: go).buttonStyle(.ink)
                ForEach(e.others) { o in Button(o.text) { line(o.id) }.buttonStyle(.ghost) }
            }
            if !e.ideas.isEmpty {
                Hair(color: .fine).padding(.top, 32).padding(.bottom, 22)
                Text("大家常找").plain(15, .bold).accessibilityAddTraits(.isHeader).padding(.bottom, 8)
                Flow(gap: 8, line: 0) { ForEach(e.ideas, id: \.self) { s in Chip(text: s) { type(s) } } }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 34).padding(.bottom, 26)
    }
}

/// 篩選：全部的條件放在一起，選了馬上算出還有幾款；再按一次就拿掉。後面的商品跟著換，關掉就看得到
private struct SiftSheet: View {
    let line: String, want: Want
    let set: ((inout Want) -> Void) -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var s: Sift?
    var body: some View {
        Sheet(title: "篩選") {
            if let s { VStack(alignment: .leading, spacing: 24) { ForEach(s.groups, id: \.key) { part($0) } }.padding(.bottom, 8) }
            else { ProgressView().tint(.ink2).frame(maxWidth: .infinity, minHeight: 260) }
        } foot: {
            Button("全部拿掉") { set { $0.bare(line) } }.buttonStyle(ZoButton(kind: .ghost, tall: true)).disabled(s?.any != true)
            Button(s.map { $0.count > 0 ? "看 \(comma($0.count)) 款" : "沒有這樣的商品" } ?? "看商品") { dismiss() }.buttonStyle(.inkTall)
        }
        .task(id: want) { if let x: Sift = try? await shell.brain.view("sifting", want.args.merging(["line": .str(line)]) { a, _ in a }) { withAnimation(s == nil ? nil : .glide) { s = x } } }
    }
    private func part(_ g: Sift.Part) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(g.title).plain(15, .bold).accessibilityAddTraits(.isHeader)
            Flow(gap: 8, line: 0) { ForEach(g.opts) { o in SiftChip(o: o, on: want.of(line, g.key) == o.id) { set { $0.toggle(line, g.key, o.id) } } } }
            if let n = g.note { Clean(n).plain(13).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
        }
    }
}
private struct SiftChip: View {
    let o: Sift.Opt, on: Bool
    let run: () -> Void
    var body: some View {
        let can = o.n > 0 || on
        Button(action: run) {
            HStack(spacing: 7) {
                if let d = o.dot { ClothDot(c: d, size: 14).overlay { if on { Circle().strokeBorder(Color.paper.opacity(0.85), lineWidth: 1.5) } } }
                Text(o.name).plain(15, .semibold).lineLimit(1)
                Text(comma(o.n)).plain(12.5, .medium).monospacedDigit().opacity(0.76)
            }
            .foregroundStyle(on ? Color.paper : .ink).padding(.horizontal, 14).frame(minHeight: 38).background { Capsule().fill(on ? Color.ink : .shelf) }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.card).disabled(!can).opacity(can ? 1 : 0.45).accessibilityElement(children: .combine).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
}

/// 最後一塊：這一區的小貓，找不到就許願。小貓會慢慢呼吸
struct Kitten: View {
    let w: Browse.Wish, sheen: Sheen
    var t = Ease.done                                                           // 首頁：滑到了，貓才從下面坐上來
    let go: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var breath = false
    var body: some View {
        let small = Room.slim, side: CGFloat = small ? 258 : 292
        ZStack(alignment: .topLeading) {
            Pic(shot: Shot(src: w.src, cut: false, r: 1, pg: "cover"), size: side, shadow: false).frame(width: side, height: side)
                .scaleEffect(breath ? 1.012 : 1, anchor: UnitPoint(x: 0.56, y: 0.8)).offset(y: breath ? -0.6 : 0)
                .animation(still ? nil : .easeInOut(duration: 2).repeatForever(autoreverses: true), value: breath)
                .modifier(Sitting(t: t)).offset(x: small ? -34 : -36, y: 4)
            VStack(alignment: .leading, spacing: 0) {
                Text(w.title).tracking(0.5).leaded(.song, small ? 24 : 26, small ? 33 : 34).fixedSize(horizontal: false, vertical: true).accessibilityLabel(bare(w.title)).accessibilityAddTraits(.isHeader)
                Clean(w.text).leaded(14, 21).fixedSize(horizontal: false, vertical: true).padding(.top, 9).padding(.bottom, 17)
                Button(action: go) {
                    Text(w.go).plain(15, .bold).foregroundStyle(Color.words).padding(.horizontal, 24).frame(minHeight: 46)
                        .background { Capsule().fill(Color(hex: "#fffdfa")).shadow(color: Color(hex: "#46180e").opacity(0.12), radius: 5, y: 2) }
                }
                .buttonStyle(.card)
            }
            .rising(t, at: 180).padding(.leading, small ? 184 : 206).padding(.trailing, 14).padding(.top, small ? 54 : 62)
        }
        .frame(maxWidth: .infinity, minHeight: small ? 360 : 392, alignment: .topLeading).foregroundStyle(sheen.text)
        .background { sheen.soft.padding(.bottom, -900) }
        .onAppear { breath = !still }
    }
    /// 從下面坐上來，坐好的時候壓一下
    private struct Sitting: ViewModifier, Animatable {
        var t: Double
        var animatableData: Double { get { t } set { t = newValue } }
        func body(content: Content) -> some View {
            let p = moved(t, 0, 640, Ease.drop), one = p < 0.66, q = one ? p / 0.66 : (p - 0.66) / 0.34
            content.scaleEffect(one ? between(0.92, 1.012, q) : between(1.012, 1, q)).offset(y: one ? between(120, -7, q) : between(-7, 0, q)).opacity(one ? q : 1)
        }
    }
}
