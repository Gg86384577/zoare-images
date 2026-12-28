import SwiftUI

// 女裝商品頁（老闆 12/27「女裝內頁可以」的那個樣子，跟網頁版 app/js/shop/wproduct.js 同一頁）：
// 整張照片 → 品名、價格、VIP 價 → 選顏色和尺寸（一張表，按一下加 1 件）→ 尺寸表 → 規格 → 其他款式。最下面浮著一條：多少錢、加入

/// 選了哪幾種、各幾件都放在手機上：按了馬上看得到，不用等大腦回
struct LookView: View {
    let id: String
    @State private var picks: [String: Int] = Launch.value("-picks").flatMap { try? JSONDecoder().decode([String: Int].self, from: Data($0.utf8)) } ?? [:]          // -picks：拍照的時候先選好幾件
    @State private var room = CGSize(width: 390, height: 734)          // 這一頁看得到的地方（標題列下面到螢幕底）
    private var wide: CGFloat { (room.width - Gap.side * 2).rounded() }
    /// 照片多高：整張 3:4、左右頂到邊；只有矮胖的手機才縮小一點，留位置給品名和價格
    private var photo: CGFloat { let s = UIScreen.main.bounds, full = room.width * 4 / 3; return s.width / s.height > 10 / 21 ? min(full, max(300, room.height - 206)) : full }
    var body: some View {
        Load("wproduct", ["id": .str(id), "picks": .list(picks.sorted { $0.key < $1.key }.map { .dict(["key": .str($0.key), "n": .int($0.value)]) }), "w": .num(Double(wide))]) { (m: Maybe<Look>) in
            if let l = m.it { LookBody(m: l, photo: photo, picks: $picks) } else { Gone(text: m.gone ?? "") }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)          // 還在讀的時候也佔滿：量到的才是真的，照片不會先矮再高
        .onGeometryChange(for: CGSize.self) { $0.size } action: { if $0.width > 240, $0.height > 300 { room = $0 } }
        .background(Color.back).navigationBarTitleDisplayMode(.inline).environment(\.light, true)
    }
}

/// 一段：細細的明體標題，下面一句小字
private struct Sect<C: View>: View {
    let title: String
    var sub: String?, top: CGFloat = 38
    @ViewBuilder let content: C
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title).font(.song(20)).tracking(0.8).foregroundStyle(Color(hex: "#1d1512")).accessibilityAddTraits(.isHeader)
            if let sub { Clean(sub).plain(14).lineSpacing(4).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 2) }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, top)
    }
}

private struct LookBody: View {
    let m: Look, photo: CGFloat
    @Binding var picks: [String: Int]
    @Environment(Shell.self) private var shell
    @State private var ask: Ask?
    @State private var past = false              // 品名滑過去了：放到最上面那一條
    @State private var lit = false               // 還沒選好就按：要選的地方亮一下
    @State private var busy = false              // 正在放進購物車：很快連按兩下，只放一次
    private let dark = Color(hex: "#1d1512")

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    Photos(shots: m.shots, tall: photo).block("women")
                    VStack(alignment: .leading, spacing: 0) { head; choose.id("pick"); rest }.padding(.horizontal, Gap.side).padding(.top, 24).padding(.bottom, 44)
                }
            }
            .crispTop().task { if let to = Launch.value("-jump") { try? await Task.sleep(for: .milliseconds(600)); reader.scrollTo(to, anchor: .top) } }
            .dock(float: true) {
                FloatBar {
                    Text(m.bar.note).plain(12, .medium).foregroundStyle(Color.soft).lineLimit(1).minimumScaleFactor(0.8)
                    if let s = m.bar.sum { Sum(n: s) } else { Text(m.bar.word ?? "").font(.song(17, .headline)).lineLimit(1).minimumScaleFactor(0.8) }
                } right: { BarButton(text: m.bar.label, kind: m.quoteAsk == nil ? .ink : .line, icon: m.quoteAsk == nil ? nil : "message.fill") { press(reader) } }
            }
        }
        .toolbar {
            ToolbarItem(placement: .principal) { Text(m.title).font(.song(17, .headline)).lineLimit(1).opacity(past ? 1 : 0).animation(.easeOut(duration: 0.18), value: past).accessibilityHidden(true) }
            ProductTools(id: m.id, fav: m.fav, share: m.share, shell: shell)
        }
        .sheet(item: $ask) { LineSheet(ask: $0) }
    }

    // MARK: 品名、價格、什麼時候到

    @ViewBuilder private var head: some View {
        Text(m.nice).font(.song(24, .title)).tracking(0.6).foregroundStyle(dark).fixedSize(horizontal: false, vertical: true).headline($past).accessibilityLabel(m.title)
        if !m.by.isEmpty { Clean(m.by.joined(separator: "・")).plain(14).lineSpacing(5).foregroundStyle(Color.soft).padding(.top, 4) }
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .firstTextBaseline, spacing: 14) { money; Spacer(minLength: 0); vip }
            VStack(alignment: .leading, spacing: 0) { money; vip }
        }
        .padding(.top, 9)
        Clean(m.say).plain(14).lineSpacing(5).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 5)
        if let q = m.quote { Clean(q).plain(14).lineSpacing(5).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 4) }
    }
    @ViewBuilder private var money: some View {
        if let n = m.price {
            HStack(alignment: .firstTextBaseline, spacing: 4) { Text("NT$").plain(14, .medium); Text(comma(n)).font(.play(35, .largeTitle)).tracking(-0.3) }
                .lineLimit(1).foregroundStyle(dark).accessibilityElement(children: .ignore).accessibilityLabel(nt(n))
        } else { Text("私訊報價").font(.song(24, .title)).tracking(1).foregroundStyle(Color.bark).frame(minHeight: 42) }
    }
    /// VIP 價：還不是 VIP 的，按了看會員方案
    @ViewBuilder private var vip: some View {
        if let v = m.vip {
            Button { shell.go("member") } label: {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(v.title).plain(15.5, .semibold).monospacedDigit().foregroundStyle(Color.bark)
                    if let t = v.text { Text(t).plain(13, .medium).foregroundStyle(Color.soft).padding(.leading, 5) }
                    if v.go { Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.bark) }
                }
                .lineLimit(1).frame(minHeight: 44).contentShape(Rectangle())
            }
            .buttonStyle(.card).disabled(!v.go).accessibilityElement(children: .combine)
        }
    }

    // MARK: 選顏色和尺寸

    private var choose: some View {
        Sect(title: m.plan.title, sub: m.plan.say) {
            Group { if m.plan.kind == "table" { PickTable(p: m.plan, picks: picks, set: set) } else { PickRows(p: m.plan, picks: picks, set: set) } }
                .background { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(shell.theme["women"].tint).padding(.horizontal, -8).opacity(lit ? 1 : 0) }
                .padding(.top, 14)
        }
    }
    private func set(_ key: String, _ n: Int) { withAnimation(.glide) { picks[key] = n <= 0 ? nil : min(n, 999) } }

    /// 最下面那顆：沒標價的用 LINE 問；還沒選好的帶他去選、亮一下；選好了加入
    private func press(_ reader: ScrollViewProxy) {
        if let q = m.quoteAsk { ask = q; return }
        guard !busy else { return }
        let keys = m.plan.rows.flatMap { r in r.key.map { [$0] } ?? r.cells.map(\.key) }, list = keys.compactMap { k in picks[k].map { (key: k, n: $0) } }, n = list.reduce(0) { $0 + $1.n }
        guard m.bar.ok, n == m.n else {
            withAnimation(.glide) { reader.scrollTo("pick", anchor: .top) }
            withAnimation(.easeOut(duration: 0.3).delay(0.12)) { lit = true }
            Task { try? await Task.sleep(for: .milliseconds(620)); withAnimation(.easeOut(duration: 0.62)) { lit = false } }
            return
        }
        busy = true
        Task {
            for p in list {
                guard await shell.act("cartAdd", ["id": .str(m.id), "qty": .int(p.n), "variant": .str(p.key)]) != nil else { busy = false; return }
                withAnimation(.glide) { picks[p.key] = nil }          // 放進去的就拿掉：中間有一種放不進去，再按也不會重複
            }
            if let s = m.shots.first { shell.fly(s) }
            shell.say("已加入 \(n) 件", icon: "cart", action: "去看看") { shell.toTab("cart", ["line": "women"]) }
            try? await Task.sleep(for: .milliseconds(500))
            busy = false
        }
    }

    // MARK: 尺寸表、規格、其他款式

    @ViewBuilder private var rest: some View {
        if let c = m.chart { Sect(title: "尺寸表", sub: "衣服平放量的，單位公分") { ChartOf(c: c).padding(.top, 16) }.id("size") }
        LightSpec(rows: m.rows) { ask = m.ask }.padding(.top, 34)
        if !m.more.isEmpty {
            Sect(title: "其他款式", top: 44) { WareGrid(cards: m.more, spot: "more").padding(.horizontal, Room.slim ? 0 : -6).padding(.top, 16) }
            EveryRow(text: "瀏覽全部 \(m.all) 款") { shell.toTab("browse", ["line": "women", "cat": ""]) }.padding(.top, 32)
        }
    }
}

/// 整張照片，一點都不裁；好幾張可以左右滑，頁點放在照片外面。點一下放大看
private struct Photos: View {
    let shots: [Shot], tall: CGFloat
    @State private var at: Int? = 0
    @State private var big = false
    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal) {
                LazyHStack(spacing: 0) { ForEach(Array(shots.enumerated()), id: \.offset) { i, s in Pic(shot: s, size: 430, shadow: false, miss: .page).containerRelativeFrame(.horizontal).frame(height: tall).id(i) } }.scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging).scrollIndicators(.hidden).scrollPosition(id: $at).scrollDisabled(shots.count < 2).frame(height: tall)
            if shots.count > 1 {
                HStack(spacing: 6) { ForEach(0..<min(shots.count, 12), id: \.self) { i in Capsule().fill(Color(hex: "#2b1a0e").opacity(i == at ?? 0 ? 0.9 : 0.28)).frame(width: i == at ?? 0 ? 18 : 6, height: 6) } }
                    .animation(.slap, value: at).padding(.vertical, 13)
            }
        }
        .contentShape(Rectangle()).onTapGesture { big = true }.sensoryFeedback(.selection, trigger: at)
        .accessibilityElement(children: .ignore).accessibilityLabel("商品照片，共 \(shots.count) 張").accessibilityAddTraits([.isImage, .isButton])
        .fullScreenCover(isPresented: $big) { Loupe(shots: shots, at: at ?? 0).hant() }
    }
}

// MARK: 一張表

/// 很細的線
struct Thin: View { var body: some View { Rectangle().fill(Color.fine).frame(height: 0.7).accessibilityHidden(true) } }

/// 直的是顏色、橫的是尺寸，按一下加 1 件；選到的是一顆這一區顏色的圓。要減，下面那幾列調
private struct PickTable: View {
    let p: Look.Plan, picks: [String: Int]
    let set: (String, Int) -> Void
    @State private var wide: CGFloat = 350
    private struct Got: Identifiable { var line: Look.Plan.Line, cell: Look.Plan.Cell, n: Int; var id: String { cell.key } }
    private var got: [Got] { p.rows.flatMap { r in r.cells.compactMap { c in picks[c.key].map { Got(line: r, cell: c, n: $0) } } } }
    var body: some View {
        let col = max(44, min(62, (wide - 92) / CGFloat(max(1, p.cols.count))))
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Spacer(minLength: 0)
                ForEach(p.cols, id: \.self) { Text($0).font(.song(15, .subheadline)).tracking(0.5).foregroundStyle(Color.soft).lineLimit(1).minimumScaleFactor(0.7).frame(width: col) }
            }
            .frame(height: 34).accessibilityHidden(true)
            ForEach(p.rows, id: \.name) { r in
                Thin()
                HStack(spacing: 0) {
                    HStack(spacing: 9) { if let d = r.dot { ClothDot(c: d, size: 15) }; Text(r.name).plain(14.5, .medium).lineLimit(3).minimumScaleFactor(0.8) }
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.trailing, 6).accessibilityHidden(true)
                    ForEach(r.cells, id: \.key) { c in ComboCell(n: picks[c.key] ?? 0, say: "\(r.name)・\(c.size)") { set(c.key, (picks[c.key] ?? 0) + 1) }.frame(width: col) }
                }
                .frame(minHeight: 58)
            }
            Thin()
            // 選了哪幾種：多一種就多一列
            VStack(spacing: 0) {
                ForEach(got) { g in
                    PickLine(dot: g.line.dot, name: g.line.name, side: g.cell.size, say: "\(g.line.name)・\(g.cell.size)", n: g.n, tall: 62) { set(g.cell.key, $0) }
                        .transition(.asymmetric(insertion: .move(edge: .top).combined(with: .opacity), removal: .opacity))
                }
            }
            .padding(.top, 6)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { if $0 > 200 { wide = $0 } }
    }
}
/// 表裡的一格
private struct ComboCell: View {
    let n: Int, say: String
    let add: () -> Void
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var pop: CGFloat = 1
    var body: some View {
        Button(action: add) {
            ZStack {
                Circle().fill(shell.theme["women"].deep).opacity(n > 0 ? 1 : 0)
                if n > 0 { Text("\(n)").font(.play(n > 99 ? 15 : 19)).foregroundStyle(.white).contentTransition(.numericText(value: Double(n))) }
                else { PlusMark().stroke(Color.dusk, style: StrokeStyle(lineWidth: 1.15, lineCap: .round)).frame(width: 17, height: 17) }
            }
            .frame(width: 40, height: 40).scaleEffect(pop).frame(maxWidth: .infinity, minHeight: 58).contentShape(Rectangle())
        }
        .buttonStyle(CardPress(deep: 0.88)).buttonRepeatBehavior(.enabled).sensoryFeedback(.selection, trigger: n)
        .onChange(of: n) { was, now in
            guard now > was, !still else { return }
            pop = 1.16
            withAnimation(.slap) { pop = 1 }
        }
        .accessibilityLabel(n > 0 ? "\(say)，已選 \(n) 件，再加 1 件" : "\(say)，加 1 件")
    }
}
/// 細細的加號
private struct PlusMark: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let a = r.width * 0.2
        p.move(to: CGPoint(x: r.minX + a, y: r.midY)); p.addLine(to: CGPoint(x: r.maxX - a, y: r.midY))
        p.move(to: CGPoint(x: r.midX, y: r.minY + a)); p.addLine(to: CGPoint(x: r.midX, y: r.maxY - a))
        return p
    }
}
/// 一種：顏色、尺寸、加減
private struct PickLine: View {
    let dot: String?, name: String, side: String?, say: String, n: Int, tall: CGFloat
    let set: (Int) -> Void
    var body: some View {
        HStack(spacing: 10) {
            if let dot { ClothDot(c: dot, size: 15) }
            HStack(alignment: .firstTextBaseline, spacing: 9) { Text(name).plain(15, .medium).lineLimit(3); if let side, !side.isEmpty { Clean(side).plain(14).foregroundStyle(Color.soft).lineLimit(2) } }.frame(maxWidth: .infinity, alignment: .leading)
            Counter(n: n, unit: "件", minus: n > 0, plus: n < 999, tall: 44, each: "件", of: say, back: .cup) { set(n + $0) }
        }
        .frame(minHeight: tall)
    }
}
/// 只有一種尺寸、一個顏色的：一列一種，直接加減
private struct PickRows: View {
    let p: Look.Plan, picks: [String: Int]
    let set: (String, Int) -> Void
    var body: some View {
        VStack(spacing: 0) {
            ForEach(p.rows.filter { $0.key != nil }, id: \.key) { r in
                let k = r.key ?? ""
                Thin()
                PickLine(dot: r.dot, name: r.name, side: r.note, say: k, n: picks[k] ?? 0, tall: 66) { set(k, $0) }
            }
            Thin()
        }
    }
}

// MARK: 尺寸表、規格

private struct Letter: View {
    let t: String, side: CGFloat
    @Environment(Shell.self) private var shell
    init(_ t: String, _ side: CGFloat) { self.t = t; self.side = side }
    var body: some View { Text(t).font(.slim(side * 0.6)).foregroundStyle(.white).frame(width: side, height: side).background { Circle().fill(shell.theme["women"].deep) } }
}
/// 衣服畫在方格紙上（量哪裡有字母）→ 每個尺寸的數字 → 怎麼量
private struct ChartOf: View {
    let c: Look.Chart
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let d = c.draw { Garment(d: d).padding(.bottom, 12) }
            HStack(spacing: 8) {
                Text("尺寸").plain(13, .medium).foregroundStyle(Color.soft).frame(width: 74, alignment: .leading)
                ForEach(c.cols, id: \.k) { k in HStack(spacing: 5) { if !k.letter.isEmpty { Letter(k.letter, 18) }; Text(k.k).plain(13, .medium) }.lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .trailing) }
            }
            .padding(.vertical, 11).accessibilityHidden(true)
            ForEach(c.rows, id: \.size) { r in
                Thin()
                HStack(spacing: 8) {
                    Text(r.size).plain(15, .medium).lineLimit(1).minimumScaleFactor(0.7).frame(width: 74, alignment: .leading)
                    ForEach(Array(r.v.enumerated()), id: \.offset) { _, v in Text(v).font(.play(18)).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .trailing) }
                }
                .padding(.vertical, 11).accessibilityElement(children: .ignore).accessibilityLabel("\(r.size)：" + zip(c.cols, r.v).map { "\($0.k) \(bare($1))" }.joined(separator: "、"))
            }
            Thin()
            VStack(alignment: .leading, spacing: 9) {
                ForEach(c.how, id: \.k) { h in
                    HStack(spacing: 9) { Letter(h.letter, 20); Text(h.k).plain(13, .semibold).frame(width: 52, alignment: .leading); Clean(h.text).plain(13).foregroundStyle(Color.soft).frame(maxWidth: .infinity, alignment: .leading) }.accessibilityElement(children: .combine)
                }
            }
            .padding(.top, 14)
            c.foot.enumerated().reduce(Text(verbatim: "")) { t, x in t + (x.offset == 1 ? Text(x.element).bold() : Text(x.element)) }
                .plain(13).lineSpacing(4).foregroundStyle(Color.soft).fixedSize(horizontal: false, vertical: true).padding(.top, 14).accessibilityLabel(bare(c.foot.joined()))
        }
    }
}
/// 規格：細線、字小一點；沒有尺寸的可以用 LINE 問
struct LightSpec: View {
    let rows: [Row]
    var ask: (() -> Void)?
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                Thin()
                HStack(alignment: .firstTextBaseline, spacing: 14) {
                    Text(r.k).foregroundStyle(Color.soft).frame(width: 66, alignment: .leading)
                    if r.ask {
                        Text(r.v ?? "")
                        if let ask { Thread1(text: "用 LINE 問", size: 14, tall: 20, run: ask) }
                        Spacer(minLength: 0)
                    } else { (Text(r.b ?? "").fontWeight(.semibold) + Text(r.v ?? "")).lineSpacing(4).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).accessibilityLabel(bare((r.b ?? "") + (r.v ?? ""))) }
                }
                .plain(14).padding(.vertical, 14).accessibilityElement(children: r.ask ? .contain : .combine)
            }
            Thin()
        }
    }
}

/// 衣服照大小畫在方格紙上：一筆一筆畫出來，量的地方有字母
private struct Garment: View {
    let d: Look.Draw
    @State private var drawn = false
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(Shell.self) private var shell
    private let grid = Color(hex: "#c4b09c")
    private var cloth: Path { Path(svg: d.d).applying(CGAffineTransform(translationX: d.x, y: d.y).scaledBy(x: d.s, y: d.s)) }
    var body: some View {
        let on: CGFloat = drawn || still ? 1 : 0
        ZStack(alignment: .topLeading) {
            Squares(step: d.cell, x: d.ox, y: d.y).stroke(grid.opacity(0.2), lineWidth: 1)
            Squares(step: d.cell * 5, x: d.ox, y: d.y).stroke(grid.opacity(0.42), lineWidth: 1)
            cloth.fill(Color.paper).opacity(on)
            cloth.trim(from: 0, to: on).stroke(Color.ink, style: StrokeStyle(lineWidth: 1.4, lineCap: .round, lineJoin: .round))
            ForEach(Array(d.marks.enumerated()), id: \.offset) { _, k in
                Path { p in p.move(to: CGPoint(x: k.x1, y: k.y1)); p.addLine(to: CGPoint(x: k.x2, y: k.y2)) }.trim(from: 0, to: on).stroke(Color.ink, lineWidth: 1.25)
                Text(k.letter).font(.slim(12)).foregroundStyle(.white).frame(width: 19, height: 19).background { Circle().fill(shell.theme["women"].deep) }.position(x: k.cx, y: k.cy).opacity(on)
            }
        }
        .frame(width: d.w, height: d.h).frame(maxWidth: .infinity).background(Color(hex: "#fbf8f3")).clipped()
        .overlay(alignment: .topTrailing) { Text(d.scale).font(.slim(12)).lineLimit(1).padding(.horizontal, 9).padding(.vertical, 3).background { RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color.shelf) }.padding(10) }
        .onAppear { withAnimation(.easeInOut(duration: 1.1).delay(0.25)) { drawn = true } }.dynamicTypeSize(.large).accessibilityHidden(true)
    }
}
private struct Squares: Shape {
    let step: CGFloat, x: CGFloat, y: CGFloat
    func path(in r: CGRect) -> Path {
        var p = Path()
        guard step > 4 else { return p }
        var a = x.truncatingRemainder(dividingBy: step), b = y.truncatingRemainder(dividingBy: step)
        while a < r.maxX { p.move(to: CGPoint(x: a, y: r.minY)); p.addLine(to: CGPoint(x: a, y: r.maxY)); a += step }
        while b < r.maxY { p.move(to: CGPoint(x: r.minX, y: b)); p.addLine(to: CGPoint(x: r.maxX, y: b)); b += step }
        return p
    }
}
