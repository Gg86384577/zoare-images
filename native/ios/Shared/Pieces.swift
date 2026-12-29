import SwiftUI

// 每一頁都會用到的零件：最上面那塊顏色、蓋章、票券、走到第幾步、小圖、填寫的格子。長相跟網頁版同一套。

// MARK: 一頁的架子

/// 最上面一塊顏色，大標在裡面；往下滑、大標離開之後，小標出現在最上面那一條
struct Paged<Top: View, Rest: View>: View {
    let title: String, page: String
    var big: String?                         // 大標要寫別的才填（訂單那一頁寫的是現在走到哪）
    var size: CGFloat = 34                   // 大標幾點（商城：購物車、結帳、湊單 32，購物車空的 30，「收到了」38）
    var jump: Binding<String?> = .constant(nil)   // 要捲到哪一塊
    @ViewBuilder let top: Top
    @ViewBuilder let rest: Rest
    var body: some View {
        Framed(title: title, page: page, jump: jump) { past in
            Huge(text: big ?? title, size: size).headline(past)
            top
        } rest: { rest }
    }
}
/// 一頁的大標
struct Huge: View {
    let text: String
    var size: CGFloat = 34
    @Environment(\.light) private var light
    var body: some View {
        if Here.mall { Text(text).leaded(light ? .thin : .song, size, size * (size > 36 ? 1.15 : size > 31 ? 1.25 : 1.3)).tracking(size * (light ? 0.035 : 0.01)).fixedSize(horizontal: false, vertical: true) }
        else { Text(text).ming(35, .largeTitle).lineSpacing(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true) }
    }
}
/// 同一個架子，最上面那一塊自己排（大標要加 .headline(past)，捲過去之後導覽列中間才會出現小標題）。
/// bar＝往下滑會黏在最上面的那一條（切換區、即時試算的結果）
struct Framed<Top: View, Bar: View, Rest: View>: View {
    let title: String, page: String
    var jump: Binding<String?> = .constant(nil)
    var jumpAt = UnitPoint.center            // 捲到那一塊的時候，它要在螢幕的哪裡
    var under: CGFloat = 20                  // 黏在上面的那一條，跟下面的內容隔多開
    var down: CGFloat = 0                    // 跳過去的那一塊，停在標題列下面多遠（上面黏著一條的頁才不會被它蓋到）
    @ViewBuilder let top: (Binding<Bool>) -> Top
    @ViewBuilder let bar: Bar
    @ViewBuilder let rest: Rest
    @Environment(Shell.self) private var shell
    @State private var past = false
    @State private var stuck = false
    @State private var safeTop: CGFloat = 0
    @State private var high: CGFloat = 0
    private var stop: UnitPoint { down > 0 && high > down ? UnitPoint(x: 0.5, y: down / high) : jumpAt }
    /// 女裝那一頁：標題、數字都細一點
    private var light: Bool { Here.mall && page == "women" }
    private var plain: Bool { Bar.self == EmptyView.self }
    /// 小標題什麼時候出來：大標捲過去了，或中間那一排已經貼在最上面（捲得快的話，大標那一塊會先被收走，問不到它在哪）
    private var gone: Bool { past || stuck }

    var body: some View {
        ScrollViewReader { reader in
            ScrollView {
                if plain { VStack(alignment: .leading, spacing: 0) { head; main.padding(.top, Here.mall ? 36 : 34) } }
                else {
                    LazyVStack(alignment: .leading, spacing: 0, pinnedViews: .sectionHeaders) {
                        head
                        Section { main.padding(.top, under) } header: { sticky }
                    }
                }
            }
            .crispTop().scrollDismissesKeyboard(.interactively).onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.top } action: { safeTop = $0 }
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { high = $0 }
            .onChange(of: jump.wrappedValue) { _, to in if let to { withAnimation(.glide) { reader.scrollTo(to, anchor: stop) }; jump.wrappedValue = nil } }
            .task { if let to = jump.wrappedValue { try? await Task.sleep(for: .milliseconds(600)); reader.scrollTo(to, anchor: stop); jump.wrappedValue = nil } }          // 一打開就指定要看哪一塊
            .rises { withAnimation(.glide) { reader.scrollTo("framed-top", anchor: .top) } }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline).environment(\.light, light)
        .toolbar { if !title.isEmpty { ToolbarItem(placement: .principal) { Text(title).font(light ? .song(17, .headline) : .ming(17, .headline)).lineLimit(1).opacity(gone ? 1 : 0).animation(.easeOut(duration: 0.18), value: gone).accessibilityHidden(true) } } }
    }
    private var head: some View { VStack(alignment: .leading, spacing: 0) { top($past) }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.top, 8).padding(.bottom, Here.mall ? 26 : 28).foregroundStyle(Here.mall ? Color.ink : shell.theme[page].text).block(page).id("framed-top") }
    private var main: some View { VStack(alignment: .leading, spacing: Here.mall ? 36 : 44) { rest }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.bottom, 44) }
    private var sticky: some View {
        bar.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, Gap.side).padding(.vertical, 10)
            .background { if stuck { TopSlab(up: safeTop) } }
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { y in let on = y <= safeTop + 1; if on != stuck { withAnimation(.easeOut(duration: 0.2)) { stuck = on } } }
    }
}
extension Framed where Bar == EmptyView {
    init(title: String, page: String, jump: Binding<String?> = .constant(nil), jumpAt: UnitPoint = .center, @ViewBuilder top: @escaping (Binding<Bool>) -> Top, @ViewBuilder rest: () -> Rest) {
        self.init(title: title, page: page, jump: jump, jumpAt: jumpAt, top: top, bar: { EmptyView() }, rest: rest)
    }
}
private struct Block: ViewModifier {
    let page: String
    @Environment(Shell.self) private var shell
    func body(content: Content) -> some View {
        content.background(alignment: .bottom) { Sheet0(fill: shell.theme[page].soft).padding(.top, -900) }
    }
}
/// 最上面那一塊的形狀。商城是一張紙：邊是直的，下面落一點影子；QBI bot 是圓角的色塊
struct Sheet0: View {
    var fill: Color
    var body: some View {
        if Here.mall { Rectangle().fill(fill).overlay(alignment: .bottom) { PaperEdge().offset(y: PaperEdge.deep) } }
        else { UnevenRoundedRectangle(bottomLeadingRadius: 28, bottomTrailingRadius: 28, style: .continuous).fill(fill) }
    }
}
/// 紙的下緣落在下面那張紙上的影子
struct PaperEdge: View {
    static let deep: CGFloat = 16
    private func tone(_ a: Double) -> Color { Color(hex: "#46180e").opacity(a) }
    var body: some View {
        LinearGradient(colors: [tone(0.16), tone(0.07), tone(0.025), tone(0)], startPoint: .top, endPoint: .bottom)
            .frame(height: Self.deep).allowsHitTesting(false).accessibilityHidden(true)
    }
}
extension View {
    /// 步驟、分站裡「不是現在這一個」的名字：商城的淡一點
    @ViewBuilder func calm(_ on: Bool) -> some View { if Here.mall, on { foregroundStyle(Color.ink3) } else { self } }
    /// 這是這一頁的大標
    func headline(_ past: Binding<Bool>) -> some View { accessibilityAddTraits(.isHeader).onGeometryChange(for: Bool.self) { $0.frame(in: .global).maxY < 104 } action: { past.wrappedValue = $0 } }
    /// 最上面那一塊顏色：往上長到螢幕外面，往下拉也不會露出白邊
    func block(_ page: String) -> some View { modifier(Block(page: page)) }
}
/// 一段：標題（右邊可以有一句小字）＋內容
struct Part<C: View>: View {
    let title: String
    var side: String?, sub: String?
    var gap: CGFloat = Here.mall ? 16 : 14
    @ViewBuilder let content: C
    var body: some View {
        VStack(alignment: .leading, spacing: gap) {
            VStack(alignment: .leading, spacing: Here.mall ? 0 : 3) {
                HStack(alignment: .firstTextBaseline) { Text(title).topic().accessibilityAddTraits(.isHeader); Spacer(minLength: 10); if let side { Text(side).remark() } }
                if let sub { Text(sub).remark() }
            }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
struct Hair: View { var color = Color.hair; var body: some View { Rectangle().fill(color).frame(height: 1).accessibilityHidden(true) } }

/// 左邊名稱、右邊金額
struct KV: View {
    let k: String, v: String
    var body: some View {
        Group {
            if Here.mall { HStack(alignment: .firstTextBaseline, spacing: 12) { Text(k).leaded(14, 21.7).foregroundStyle(Color.ink2); Spacer(minLength: 0); Text(v).leaded(14, 21.7, .bold).multilineTextAlignment(.trailing) }.frame(minHeight: 34) }
            else { HStack(alignment: .firstTextBaseline, spacing: 12) { Text(k).foregroundStyle(Color.ink2); Spacer(minLength: 0); Text(v).fontWeight(.bold).multilineTextAlignment(.trailing) }.font(.subheadline).padding(.vertical, 8) }
        }
        .accessibilityElement(children: .combine)
    }
}
/// 最後的合計
struct TotalRow: View {
    var label = "合計", note: String?
    let n: Int
    var body: some View {
        Group {
            if Here.mall {
                HStack(alignment: .bottom, spacing: 10) {
                    VStack(alignment: .leading, spacing: 0) { Word17(text: label, tall: 22.1); if let note { Text(note).leaded(12, 15.6).foregroundStyle(Color.ink2) } }
                    Spacer(minLength: 0)
                    Price(n: n, size: 38)
                }
            } else {
                HStack(alignment: .lastTextBaseline) {
                    VStack(alignment: .leading, spacing: 1) { Text(label).ming(20); if let note { Text(note).font(.note).foregroundStyle(Color.ink2) } }
                    Spacer(minLength: 12)
                    Price(n: n, size: 41)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
/// 一塊裡面的小標（17 點的明體，女裝那一區細一點）；size 也用在大一點的（20、25）
struct Word17: View {
    let text: String
    var size: CGFloat = 17, tall: CGFloat = 23.8
    @Environment(\.light) private var light
    var body: some View { Text(text).leaded(light ? .thin : .song, size, tall).tracking(size * (light ? 0.035 : 0.01)) }
}
/// 有底線的小按鈕（怎麼算、看每一組）。商城的底線細細的、離字遠一點；放在有顏色的紙上，line 要深一點（.dark）
struct UnderLink: View {
    let text: String, size: CGFloat, weight: Font.Weight, line: Color
    let run: () -> Void
    init(_ text: String, size: CGFloat = Here.mall ? 13 : 15, weight: Font.Weight = Here.mall ? .semibold : .bold, line: Color = .hair2, run: @escaping () -> Void) { self.text = text; self.size = size; self.weight = weight; self.line = line; self.run = run }
    var body: some View { Button(action: run) { word.frame(minHeight: 44).padding(.horizontal, 9).contentShape(Rectangle()) }.buttonStyle(.card).padding(.horizontal, -9) }
    @ViewBuilder private var word: some View { if Here.mall { Ruled(text: text, size: size, weight: weight, line: line) } else { Text(text).plain(size, weight).underline().lineLimit(1) } }
}
/// 字下面一條細線（網頁版的 text-underline-offset: 5px）
struct Ruled: View {
    let text: String
    var size: CGFloat = 13, weight = Font.Weight.semibold, line = Color.hair2
    var body: some View { Text(text).leaded(size, size * 1.55, weight).lineLimit(1).overlay(alignment: .bottom) { Rectangle().fill(line).frame(height: 1) } }
}
extension Color {
    /// 有顏色的紙上面的細線
    static let dark = Color.ink.opacity(0.32)
}
/// 圖示＋兩行字＋箭頭的一列
struct IconRow: View {
    let icon: String, title: String, text: String
    var fill = Color.shelf, dot = false, arrow = true
    var run: (() -> Void)?
    var body: some View {
        let wide: CGFloat = Here.mall ? 40 : 42
        let row = HStack(spacing: Here.mall ? 12 : 13) {
            Image(systemName: icon).font(.system(size: 17, weight: .semibold)).frame(width: wide, height: wide).background { RoundedRectangle(cornerRadius: Here.mall ? 10 : 12, style: .continuous).fill(fill) }
            words.multilineTextAlignment(.leading)
            Spacer(minLength: Here.mall ? 0 : 6)
            if arrow, run != nil { if Here.mall { Onward().foregroundStyle(Color.ink2) } else { Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) } }
        }
        .padding(.vertical, Here.mall ? 11 : 13).contentShape(Rectangle()).overlay(alignment: .top) { Hair() }
        Group { if let run { Button(action: run) { row }.buttonStyle(.card) } else { row } }.accessibilityElement(children: .combine)
    }
    @ViewBuilder private var words: some View {
        if Here.mall { VStack(alignment: .leading, spacing: 0) { Word17(text: title); Text(text).remark() } }
        else { VStack(alignment: .leading, spacing: 2) { HStack(spacing: 6) { Text(title).ming(17, .headline); if dot { Circle().fill(Color.stamp).frame(width: 8, height: 8) } }; Text(text).font(.note).foregroundStyle(Color.ink2) } }
    }
}

// MARK: 蓋章、票券

/// 印章：蓋下來的時候從大縮到剛好。商城的是一圈實線，印泥不會沾得很滿，有一點一點沒印到的地方（那張圖跟網頁同一張）。side、top、low＝字離框多遠，rim＝框多粗，每一處照網頁
struct Stamp: View {
    let text: String
    var size: CGFloat = 22, color = Color.ink, turn = -6.0
    var side: CGFloat = 9, top: CGFloat = 3, low: CGFloat = 5, rim: CGFloat = 2
    @State private var down = false
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.light) private var light
    var body: some View {
        seal.lineLimit(1).fixedSize().foregroundStyle(color)
            .rotationEffect(.degrees(turn))
            .scaleEffect(down || still ? 1 : 2.2).opacity(down || still ? 1 : 0)
            .onAppear { withAnimation(.spring(response: 0.3, dampingFraction: 0.56).delay(0.2)) { down = true } }
            .sensoryFeedback(.impact(weight: .heavy), trigger: down)
    }
    @ViewBuilder private var seal: some View {
        if Here.mall {
            Text(text).leaded(light ? .thin : .song, size, size * 1.2).tracking(size * 0.06)
                .padding(.leading, rim + side + size * 0.06).padding(.trailing, rim + side).padding(.top, rim + top).padding(.bottom, rim + low)
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(color, lineWidth: rim) }
                .mask { Worn() }
        } else {
            Text(text).ming(size).padding(.horizontal, size * 0.56).padding(.vertical, size * 0.4)
                .overlay { RoundedRectangle(cornerRadius: size * 0.34, style: .continuous).stroke(color, style: StrokeStyle(lineWidth: size * 0.09, dash: [size * 0.5, size * 0.09, size * 0.24, size * 0.09])) }
        }
    }
}
/// 印泥沾到的地方：從左上角開始鋪，跟網頁一樣 160 點一格
private struct Worn: View {
    private static let ink: UIImage? = (try? Data(contentsOf: Pack.file("media/paper/worn.webp"))).flatMap { UIImage(data: $0, scale: 3) }
    var body: some View { if let i = Self.ink { Image(uiImage: i).resizable(resizingMode: .tile) } else { Rectangle() } }
}

/// 票券的外框：右邊有一截可以撕下來，上下各咬一個小圓
struct TicketShape: Shape {
    var stub: CGFloat, round: CGFloat = Here.mall ? Round.tile : 18, bite: CGFloat = 7
    func path(in r: CGRect) -> Path {
        let x = r.maxX - stub
        var p = Path()
        p.move(to: CGPoint(x: r.minX + round, y: r.minY))
        p.addLine(to: CGPoint(x: x - bite, y: r.minY))
        p.addArc(center: CGPoint(x: x, y: r.minY), radius: bite, startAngle: .degrees(180), endAngle: .degrees(0), clockwise: true)
        p.addLine(to: CGPoint(x: r.maxX - round, y: r.minY))
        p.addArc(center: CGPoint(x: r.maxX - round, y: r.minY + round), radius: round, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY - round))
        p.addArc(center: CGPoint(x: r.maxX - round, y: r.maxY - round), radius: round, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: x + bite, y: r.maxY))
        p.addArc(center: CGPoint(x: x, y: r.maxY), radius: bite, startAngle: .degrees(0), endAngle: .degrees(180), clockwise: true)
        p.addLine(to: CGPoint(x: r.minX + round, y: r.maxY))
        p.addArc(center: CGPoint(x: r.minX + round, y: r.maxY - round), radius: round, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false)
        p.addLine(to: CGPoint(x: r.minX, y: r.minY + round))
        p.addArc(center: CGPoint(x: r.minX + round, y: r.minY + round), radius: round, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        return p
    }
}
struct Dashes: Shape {
    var across = false                      // true＝橫的
    func path(in r: CGRect) -> Path { var p = Path(); p.move(to: across ? CGPoint(x: r.minX, y: r.midY) : CGPoint(x: r.midX, y: r.minY)); p.addLine(to: across ? CGPoint(x: r.maxX, y: r.midY) : CGPoint(x: r.midX, y: r.maxY)); return p }
}
/// 一張票：左邊內容，右邊那一截。edge＝左邊那塊四周各留多少（沒寫就四邊都是 pad）；line＝虛線的顏色，票在有顏色的紙上要深一點（.dark）
struct Ticket<Main: View, Side: View>: View {
    var fill = Color.shelf, stub: CGFloat = 88, pad: CGFloat = 18
    var edge: EdgeInsets?
    var line = Color.hair2
    @ViewBuilder let main: Main
    @ViewBuilder let side: Side
    var body: some View {
        HStack(spacing: 0) { main.padding(edge ?? EdgeInsets(top: pad, leading: pad, bottom: pad, trailing: pad)).frame(maxWidth: .infinity, alignment: .leading); side.frame(width: stub) }
            .background { TicketShape(stub: stub).fill(fill) }
            .overlay(alignment: .trailing) { Dashes().stroke(line, style: StrokeStyle(lineWidth: 1, dash: [4, 4])).frame(width: 1).padding(.vertical, 12).padding(.trailing, stub - 0.5) }
            .contentShape(TicketShape(stub: stub))
    }
}

// MARK: 走到哪一步

/// 購物車 → 結帳 → 付款
struct StepBars: View {
    let at: Int
    var names = ["購物車", "結帳", "付款"], back = Color.white.opacity(0.7)
    @State private var shown = false
    private var bar: RoundedRectangle { RoundedRectangle(cornerRadius: Here.mall ? 0 : 2) }
    var body: some View {
        HStack(alignment: .top, spacing: 6) {
            ForEach(0..<names.count, id: \.self) { i in
                VStack(alignment: .leading, spacing: Here.mall ? 5 : 6) {
                    bar.fill(back).overlay(alignment: .leading) { if i < at, shown || i < at - 1 { bar.fill(Color.ink).transition(.scale(scale: 0, anchor: .leading)) } }.frame(height: Here.mall ? 3 : 4)
                    Named12(text: names[i], on: i == at - 1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .onAppear { withAnimation(.spring(response: 0.6, dampingFraction: 0.9).delay(0.25)) { shown = true } }
        .accessibilityElement(children: .ignore).accessibilityLabel("第 \(at) 步，共 \(names.count) 步：\(names[max(0, min(names.count - 1, at - 1))])")
    }
}
/// 步驟、站名底下的 12 點小字：現在這一個是粗的
private struct Named12: View {
    let text: String, on: Bool
    var body: some View {
        if Here.mall { Text(text).leaded(12, 15.6, on ? .bold : .medium).calm(!on) } else { Text(text).font(.caption.weight(on ? .bold : .medium)) }
    }
}
struct Station: Decodable, Equatable { var name: String, state: String }      // done 走過了、now 現在、todo 還沒
/// 訂單的六站：走過的打勾，現在這一站是白的
struct Stations: View {
    let steps: [Station]
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                VStack(spacing: Here.mall ? 7 : 8) {
                    HStack(spacing: 3) {
                        line(i > 0, s.state != "todo")
                        dot(i, s.state)
                        line(i < steps.count - 1, i + 1 < steps.count && steps[i + 1].state != "todo")
                    }
                    Named12(text: s.name, on: s.state == "now").lineLimit(1).minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .padding(.horizontal, Here.mall ? -4 : 0).accessibilityElement(children: .ignore).accessibilityLabel(said)
    }
    private var said: String { let i = steps.lastIndex { $0.state != "todo" } ?? 0; return "共 \(steps.count) 站，現在第 \(i + 1) 站：\(steps.indices.contains(i) ? steps[i].name : "")" }
    private func line(_ has: Bool, _ on: Bool) -> some View { Rectangle().fill(has ? (on ? Color.ink : .white.opacity(Here.mall ? 0.7 : 0.8)) : .clear).frame(height: 2) }
    private func dot(_ i: Int, _ state: String) -> some View {
        ZStack {
            Circle().fill(state == "done" ? Color.ink : state == "now" ? .white : .white.opacity(Here.mall ? 0.55 : 0.62))
            if state == "now" { Circle().strokeBorder(Color.ink, lineWidth: 2) }
            if state == "done" { Image(systemName: "checkmark").font(.system(size: 11, weight: .heavy)).foregroundStyle(.white) } else { Text("\(i + 1)").font(.slim(12)).calm(state != "now") }
        }
        .frame(width: Here.mall ? 26 : 27, height: Here.mall ? 26 : 27).fixedSize()
    }
}
/// 訂單卡上的小步驟條：現在那一格畫一半
struct MiniSteps: View {
    let states: [String], text: String
    var body: some View {
        HStack(spacing: 12) {
            HStack(spacing: 4) {
                ForEach(Array(states.enumerated()), id: \.offset) { _, s in
                    Capsule().fill(Color.track).overlay { if s != "todo" { GeometryReader { g in Capsule().fill(Color.ink).frame(width: g.size.width * (s == "now" ? 0.5 : 1)) } } }.frame(height: 5)
                }
            }
            if Here.mall { Text(text).remark().fixedSize() } else { Text(text).font(.caption.weight(.medium)).fixedSize() }
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(text)
    }
}
/// 進度紀錄：一條線串下來，現在這一站有一圈光
struct TrailRow: View {
    let label: String, note: String, at: String?, state: String, last: Bool, page: String
    @Environment(Shell.self) private var shell
    var body: some View { Group { if Here.mall { paper } else { desk } }.fixedSize(horizontal: false, vertical: true).accessibilityElement(children: .combine) }
    /// 商城：圓點 14、線接到下一個圓點前面，字從 32 開始
    private var paper: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(spacing: 2) {
                ZStack {
                    if state == "now" { Circle().fill(shell.theme[page].vivid).background { Circle().fill(shell.theme[page].soft).padding(-4) } }
                    else if state == "done" { Circle().fill(Color.ink) }
                    else { Circle().strokeBorder(Color.hair2, lineWidth: 2) }
                }
                .frame(width: 14, height: 14)
                if !last { Rectangle().fill(state == "done" ? Color.ink : .hair).frame(width: 2).frame(maxHeight: .infinity).padding(.bottom, -2) }
            }
            .padding(.top, 4).frame(width: 18)
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(label).leaded(14, 19.6, .bold); Spacer(minLength: 0); if let at { Text(at).font(.slim(13)).foregroundStyle(Color.ink2) } }
                Text(note).remark()
            }
            .padding(.bottom, last ? 0 : 16).foregroundStyle(state == "todo" ? Color.ink2 : .ink)
        }
    }
    private var desk: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(spacing: 0) {
                ZStack {
                    if state == "now" { Circle().fill(shell.theme[page].soft).frame(width: 24, height: 24); Circle().fill(shell.theme[page].vivid).frame(width: 14, height: 14) }
                    else if state == "done" { Circle().fill(Color.ink).frame(width: 13, height: 13) }
                    else { Circle().strokeBorder(Color.hair2, lineWidth: 2).frame(width: 13, height: 13) }
                }
                .frame(width: 24, height: 24)
                if !last { Rectangle().fill(state == "done" ? Color.ink : .hair2).frame(width: 2).frame(maxHeight: .infinity) }
            }
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline) { Text(label).font(.subheadline.weight(.bold)); Spacer(minLength: 8); if let at { Text(at).font(.slim(12)).foregroundStyle(Color.ink2) } }
                Text(note).font(.note).foregroundStyle(Color.ink2)
            }
            .padding(.top, 2).padding(.bottom, last ? 0 : 20).foregroundStyle(state == "todo" ? Color.ink2 : .ink)
        }
    }
}

// MARK: 小圖

/// 訂單、購物車裡的一樣：有照片放照片；會員方案、運費沒有照片，用一個字
struct Mini: Decodable, Hashable { var shot: Shot?, word: String? }
struct MiniTile: View {
    let mini: Mini
    var side: CGFloat = 56, fill = Color.shelf, corner: CGFloat?
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: corner ?? Self.round(side), style: .continuous)
        shape.fill(fill).frame(width: side, height: side)
            .overlay { if let s = mini.shot { Pic(shot: s, size: side, shadow: false, wash: fill, miss: .sheet).padding(s.cut ? side * (Here.mall ? 0.09 : 0.1) : 0) } else { Text(mini.word ?? "").ming(side * 0.42) } }
            .clipShape(shape).accessibilityHidden(true)
    }
    static func round(_ side: CGFloat) -> CGFloat { Here.mall ? 5 : side * 0.24 }
}
/// 一排小圖：最多 most 張，再多的寫 +3。room＝這一排最多多寬，放不下就每一張都小一點
struct MiniRow: View {
    let minis: [Mini]
    var side: CGFloat = 56, most = 4, fill = Color.shelf, room = CGFloat.infinity, rest: Int? = nil          // rest＝後面還有幾張（沒寫＝照給的張數算）
    private var more: Int { rest ?? max(0, minis.count - most) }
    private var tall: CGFloat { let n = CGFloat(min(minis.count, most) + (more > 0 ? 1 : 0)); return n > 1 ? min(side, ((room - 6 * (n - 1)) / n).rounded(.down)) : side }
    var body: some View {
        HStack(spacing: 6) {
            ForEach(Array(minis.prefix(most).enumerated()), id: \.offset) { _, m in MiniTile(mini: m, side: tall, fill: fill) }
            if more > 0 { Text("+\(more)").font(.slim(tall * 0.3)).frame(width: tall, height: tall).background { RoundedRectangle(cornerRadius: MiniTile.round(tall), style: .continuous).fill(fill) }.accessibilityHidden(true) }
        }
    }
}
/// 商品站在進度條上，右邊是湊到幾 %。商城的照每一件自己的寬窄站，站不下的就不站：room 總共多寬、tall 最高多高、size 數字幾點、bar 條幾高、over 頭上多留多少、bare 不寫幾 %
struct Standing: View {
    let shots: [Shot], pct: Int
    var most = 5, back = Color.track
    var room: CGFloat = 210, tall: CGFloat = 54, size: CGFloat = 30, bar: CGFloat = 8, over: CGFloat = 0, bare = false
    var body: some View {
        VStack(spacing: 0) {
            if Here.mall { shelf } else { desk }
            Bar(pct: pct, height: Here.mall ? bar : 9, back: back, least: 2)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel("湊到百分之 \(pct)")
    }
    private struct One: Identifiable { let id: Int, shot: Shot, w: CGFloat, h: CGFloat }
    private var stood: [One] {
        var used: CGFloat = 0, out: [One] = []
        for (i, s) in shots.enumerated() {
            let k = s.cut ? s.ratio : 0.8, h = min(tall, tall * 0.84 / k).rounded(), w = (h * k).rounded()
            if used + w > room, used > 0 { continue }
            used += w + 8
            out.append(One(id: i, shot: s, w: w, h: h))
        }
        return out
    }
    private var shelf: some View {
        HStack(alignment: .bottom, spacing: 0) {
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(stood) { o in Pic(shot: o.shot, size: tall, fall: Fall(y: 2, r: 2, a: 0.18)).frame(width: o.w, height: o.h).clipShape(RoundedRectangle(cornerRadius: o.shot.cut ? 0 : 8, style: .continuous)) }
            }
            Spacer(minLength: 0)
            if !bare { HStack(alignment: .firstTextBaseline, spacing: 1) { Text("\(pct)").leaded(.fat, size, size * 0.8).contentTransition(.numericText(value: Double(pct))); Text("%").leaded(.fat, size * 0.62, size * 0.5) }.fixedSize().padding(.bottom, 9) }
        }
        .frame(height: tall + over, alignment: .bottom)
    }
    private var desk: some View {
            HStack(alignment: .bottom, spacing: 5) {
                ForEach(Array(shots.prefix(most).enumerated()), id: \.offset) { _, s in
                    Group { if s.cut { Pic(shot: s, size: 74) } else { Pic(shot: s, size: 74, shadow: false).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous)) } }.frame(width: 50, height: 60, alignment: .bottom)
                }
                Spacer(minLength: 8)
                HStack(alignment: .firstTextBaseline, spacing: 1) { Text("\(pct)").fat(31).contentTransition(.numericText(value: Double(pct))); Text("%").fat(17) }.padding(.bottom, 4)
            }
    }
}

/// 可以收起來的一段
struct Fold<C: View>: View {
    let title: String
    @State var open = false
    @ViewBuilder let content: C
    init(title: String, open: Bool = false, @ViewBuilder content: () -> C) { self.title = title; _open = State(initialValue: open); self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation(.glide) { open.toggle() } } label: { HStack { Text(title).font(.subheadline.weight(.bold)).multilineTextAlignment(.leading); Spacer(minLength: 8); Image(systemName: open ? "minus" : "plus").font(.system(size: 14, weight: .bold)).contentTransition(.symbolEffect(.replace)) }.frame(minHeight: 56).contentShape(Rectangle()) }
                .buttonStyle(.card).accessibilityValue(open ? "打開的" : "收起來了")
            if open { content.padding(.bottom, 20).transition(.opacity) }
        }
        .clipped().overlay(alignment: .top) { Hair() }
    }
}

// MARK: 選、填

/// 兩三個裡面選一個：白色那塊會滑過去
struct Seg: View {
    struct One: Identifiable, Equatable { var id: String, name: String; var dot = false; var n = 0 }          // n＝名字旁邊的小數字
    let list: [One], at: String
    var back = Color.shelf, dim = Color.ink2          // dim＝沒選到的字；放在有顏色的紙上要深一點
    let pick: (String) -> Void
    @Namespace private var space
    var body: some View {
        HStack(spacing: 0) {
            ForEach(list) { x in
                Button { pick(x.id) } label: {
                    HStack(spacing: 6) { word(x); if x.dot { Circle().fill(Color.stamp).frame(width: 8, height: 8) } }
                        .frame(maxWidth: .infinity, minHeight: Here.mall ? 46 : 44).foregroundStyle(x.id == at ? Color.ink : dim)
                        .background { if x.id == at { RoundedRectangle(cornerRadius: Here.mall ? 10 : 11, style: .continuous).fill(Color.paper).shadow(color: .ink.opacity(0.12), radius: 5, y: 2).matchedGeometryEffect(id: "on", in: space).padding(.vertical, Here.mall ? 4 : 0) } }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain).accessibilityAddTraits(x.id == at ? .isSelected : [])
            }
        }
        .padding(.horizontal, 4).padding(.vertical, Here.mall ? 0 : 4).background { RoundedRectangle(cornerRadius: Here.mall ? 14 : 15, style: .continuous).fill(back) }
        .animation(.glide, value: at).sensoryFeedback(.selection, trigger: at)
    }
    @ViewBuilder private func word(_ x: One) -> some View {
        if Here.mall {
            Text(x.name).plain(14, x.id == at ? .bold : .semibold).lineLimit(1).minimumScaleFactor(0.8)
            if x.n > 0 { Text("\(x.n)").plain(14, .semibold).contentTransition(.numericText(value: Double(x.n))) }
        } else {
            Text(x.name).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
            if x.n > 0 { Text("\(x.n)").font(.slim(15)).foregroundStyle(Color.ink2).contentTransition(.numericText(value: Double(x.n))) }
        }
    }
}
/// 可以選的一張卡：選到的有黑框和勾。big＝兩張並排、高一點的那種（付款方式、寄送方式）
struct Choice: View {
    let title: String, text: String?, on: Bool
    var big = false, soft = false, plain = false            // soft＝說明那一行淡一點；plain＝標題用小一點的黑體（一排好幾張的設定）
    let run: () -> Void
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: Here.mall && !big ? Round.field : Round.tile, style: .continuous) }
    var body: some View {
        Button(action: run) {
            words.multilineTextAlignment(.leading).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .padding(.horizontal, Here.mall ? 14 : 15).padding(.vertical, Here.mall && !big ? 13 : 15).frame(minHeight: Here.mall && big ? 96 : 0)
                .background { shape.fill(Color.paper) }
                .overlay { shape.strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
                .overlay(alignment: .topTrailing) { if on { Image(systemName: "checkmark.circle.fill").font(.system(size: Here.mall ? 18 : 21)).padding(Here.mall ? 12 : 11).transition(.scale(scale: 0.3).combined(with: .opacity)) } }
        }
        .buttonStyle(.card).animation(.slap, value: on).accessibilityAddTraits(on ? .isSelected : [])
    }
    @ViewBuilder private var words: some View {
        if Here.mall { VStack(alignment: .leading, spacing: big ? 7 : 3) { Group { if plain { Text(title).leaded(14, 19.6, .bold) } else { Word17(text: title) } }.padding(.trailing, 24); if let text { Text(text).leaded(13, 18.85).foregroundStyle(big || soft ? Color.ink2 : .ink).padding(.trailing, on && !big ? 24 : 0) } } }
        else { VStack(alignment: .leading, spacing: 5) { Text(title).ming(18, .headline).padding(.trailing, 24); if let text { Text(text).font(.note).foregroundStyle(Color.ink2) } } }
    }
}
/// 付款方式只有一種：勾好的一張，不用按
struct PayWay: View {
    let title: String, text: String?
    private var shape: RoundedRectangle { RoundedRectangle(cornerRadius: text == nil ? Round.field : Round.tile, style: .continuous) }          // 沒有說明的（付運費）矮一點
    var body: some View {
        VStack(alignment: .leading, spacing: 7) { Word17(text: title).padding(.trailing, 24); if let text { Text(text).leaded(13, 18.85).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) } }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14).padding(.vertical, text == nil ? 13 : 15)
            .background { shape.fill(Color.paper) }.overlay { shape.strokeBorder(Color.ink, lineWidth: 2) }
            .overlay(alignment: .topTrailing) { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).padding(12).accessibilityHidden(true) }
            .accessibilityElement(children: .combine)
    }
}
/// 填錯的那一句：紅的，前面一個驚嘆號
struct Wrong: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        if Here.mall { HStack(alignment: .top, spacing: 4) { Image(systemName: "exclamationmark.triangle").font(.system(size: 11, weight: .bold)).frame(width: 14, height: 18).accessibilityHidden(true); Text(text).leaded(13, 18.85, .bold).fixedSize(horizontal: false, vertical: true) }.foregroundStyle(Color.stamp) }
        else { Label(text, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) }
    }
}
/// 一格要填的：上面名稱、下面說明；填對了右邊打勾，沒填對說哪裡不對
struct FieldBox: View {
    let label: String, place: String
    @Binding var text: String
    var hint: String?, bad: String?, ok = false, max = 60, lines = 1
    var keys: UIKeyboardType = .default, kind: UITextContentType?
    var back = Here.mall ? Color.paper : .clear          // 放在有顏色的底上時，格子裡面要白的
    var low: CGFloat = 96          // 可以寫好幾行的，格子至少多高（商城）
    var unit = "", caps = false, mono = false, quiet = false          // 後面的單位｜自動大寫｜等寬字（編號、代碼）｜上面不寫名字（旁白還是會念）
    var roomy = false          // 整頁就是要他貼字的那一格：寬鬆一點，四角跟卡片一樣
    @FocusState private var here: Bool
    private var edge: (Color, CGFloat) { bad != nil ? (.stamp, 2) : Here.mall && here ? (.ink, 2) : (.hair2, 1) }
    var body: some View {
        VStack(alignment: .leading, spacing: roomy ? 10 : Here.mall ? 6 : 7) {
            if !quiet { name.accessibilityHidden(true) }
            HStack(alignment: .top, spacing: 8) {
                typing.lineLimit(lines > 1 ? lines...(lines + 4) : 1...1).keyboardType(keys).textContentType(kind).autocorrectionDisabled(kind != nil || keys != .default).textInputAutocapitalization(caps || mono ? .characters : keys == .URL ? .never : .sentences).accessibilityLabel(label).accessibilityHint(bad ?? hint ?? "").focused($here)
                if !unit.isEmpty { Text(unit).font(.subheadline).foregroundStyle(Color.ink2).padding(.top, 1).accessibilityHidden(true) }
                if ok, bad == nil { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(Color.ink2).padding(.top, 3).transition(.scale.combined(with: .opacity)) }
            }
            .padding(.horizontal, roomy ? 16 : Here.mall ? 14 : 15).padding(.vertical, roomy || !Here.mall ? 14 : 12).frame(minHeight: Here.mall ? (lines > 1 ? low : 48) : 0, alignment: lines > 1 ? .top : .center).background { RoundedRectangle(cornerRadius: roomy ? Round.tile : Round.field, style: .continuous).fill(back) }
            .contentShape(Rectangle()).onTapGesture { here = true }          // 按到格子裡空白的地方也開始打字
            .overlay { RoundedRectangle(cornerRadius: roomy ? Round.tile : Round.field, style: .continuous).strokeBorder(edge.0, lineWidth: edge.1) }
            if let bad { if !bad.isEmpty { Wrong(bad).transition(.opacity) } }          // 空的＝只框紅，字寫在別的地方
            else if let hint, !hint.isEmpty { Text(hint).remark() }
        }
        .animation(.slap, value: bad).animation(.slap, value: ok)
        .onChange(of: text) { _, t in if t.count > max { text = String(t.prefix(max)) } }
    }
    @ViewBuilder private var name: some View { if Here.mall { Text(label).leaded(14, 19.6, .bold) } else { Text(label).font(.subheadline.weight(.bold)) } }
    private var axis: Axis { lines > 1 ? .vertical : .horizontal }
    @ViewBuilder private var typing: some View {
        if mono { TextField(place, text: $text, axis: axis).font(.body.monospaced()) }
        else if Here.mall { TextField(label, text: $text, prompt: Text(place).foregroundStyle(Color.ink2), axis: axis).plain(16, .medium) }
        else { TextField(place, text: $text, axis: axis).font(.body) }
    }
}
/// 付款的後五碼：五個格子，點哪裡都是在打同一串
struct FiveBox: View {
    @Binding var text: String
    var bad = false
    @FocusState private var typing: Bool
    private static let tall: CGFloat = Here.mall ? 58 : 60
    var body: some View {
        ZStack {
            TextField("", text: $text).keyboardType(.numberPad).focused($typing).foregroundStyle(.clear).tint(.clear).frame(height: Self.tall).accessibilityLabel("後五碼").accessibilityHint("五個數字")
            HStack(spacing: 8) {
                ForEach(0..<5, id: \.self) { i in
                    let c = Array(text), here = typing && i == min(4, c.count)
                    Text(i < c.count ? String(c[i]) : " ").fat(Here.mall ? 27 : 28).contentTransition(.numericText()).frame(maxWidth: .infinity, minHeight: Self.tall)
                        .background { RoundedRectangle(cornerRadius: Round.five, style: .continuous).fill(Here.mall && here ? Color.paper : .shelf) }
                        .overlay { RoundedRectangle(cornerRadius: Round.five, style: .continuous).strokeBorder(bad ? Color.stamp : .ink, lineWidth: bad || here ? 2 : 0) }
                }
            }
            .allowsHitTesting(false).accessibilityHidden(true)
        }
        .contentShape(Rectangle()).onTapGesture { typing = true }.animation(.snappy(duration: 0.16), value: text).sensoryFeedback(.selection, trigger: text)
        .onChange(of: text) { _, t in let d = String(t.unicodeScalars.filter { ("0"..."9").contains($0) }.map(Character.init).prefix(5)); if d != t { text = d }; if d.count == 5 { typing = false } }
    }
}
/// 排不下就換行（一顆一顆的選項）
struct Flow: Layout {
    var gap: CGFloat = 8, line: CGFloat? = nil, middle = false          // line＝上下兩排隔多開（沒寫就跟左右一樣）、middle＝同一排高高低低的對齊中間
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { spots(subviews, proposal.width ?? 320).size }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (v, p) in zip(subviews, spots(subviews, b.width).at) { v.place(at: CGPoint(x: b.minX + p.minX, y: b.minY + p.minY), anchor: .topLeading, proposal: ask(v, b.width)) }
    }
    /// 一個就比一整排還寬的：給它一整排，讓它自己換行、縮短。（寬度都放寬半點：系統會把這一塊的寬度對齊到像素，差一點點就會把最後一個擠到下一行）
    private func ask(_ v: LayoutSubview, _ width: CGFloat) -> ProposedViewSize { v.sizeThatFits(.unspecified).width > width + 0.5 ? ProposedViewSize(width: width, height: nil) : .unspecified }
    private func spots(_ views: Subviews, _ width: CGFloat) -> (size: CGSize, at: [CGRect]) {
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, wide: CGFloat = 0, at: [CGRect] = [], first = 0
        func settle() { if middle { for i in first..<at.count { at[i].origin.y += (row - at[i].height) / 2 } }; first = at.count }
        for v in views {
            let s = v.sizeThatFits(ask(v, width))
            if x > 0, x + s.width > width + 0.5 { settle(); x = 0; y += row + (line ?? gap); row = 0 }
            at.append(CGRect(origin: CGPoint(x: x, y: y), size: s))
            x += s.width + gap; row = Swift.max(row, s.height); wide = Swift.max(wide, x - gap)
        }
        settle()
        return (CGSize(width: Swift.min(wide, width), height: y + row), at)
    }
}

/// 一排幾個、每個一樣寬、同一排一樣高。line＝上下隔多開；middle＝最後一排不滿的放中間
struct Even: Layout {
    var per: Int, gap: CGFloat = 0, line: CGFloat? = nil, middle = false
    private func wide(_ w: CGFloat) -> CGFloat { Swift.max(0, (w - gap * CGFloat(per - 1)) / CGFloat(per)) }
    private func rows(_ v: Subviews, _ w: CGFloat) -> [CGFloat] {
        stride(from: 0, to: v.count, by: per).map { i in v[i..<Swift.min(i + per, v.count)].map { $0.sizeThatFits(ProposedViewSize(width: w, height: nil)).height }.max() ?? 0 }
    }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let w = proposal.width ?? 320, h = rows(subviews, wide(w))
        return CGSize(width: w, height: h.reduce(0, +) + (line ?? gap) * CGFloat(Swift.max(0, h.count - 1)))
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let w = wide(b.width)
        var y = b.minY
        for (r, tall) in rows(subviews, w).enumerated() {
            let from = r * per, n = Swift.min(per, subviews.count - from), used = CGFloat(n) * w + gap * CGFloat(n - 1), x = b.minX + (middle ? (b.width - used) / 2 : 0)
            for k in 0..<n { subviews[from + k].place(at: CGPoint(x: x + CGFloat(k) * (w + gap), y: y), anchor: .topLeading, proposal: ProposedViewSize(width: w, height: tall)) }
            y += tall + (line ?? gap)
        }
    }
}

/// 字串裡的 **粗體**（大腦給的說明用這個標重點）。不用 .bold()：外面的字指定了「中等」粗細的時候它沒有作用
func rich(_ s: String) -> Text { s.components(separatedBy: "**").enumerated().reduce(Text(verbatim: "")) { all, x in all + (x.offset % 2 == 1 ? Text(x.element).fontWeight(.bold) : Text(x.element)) } }

/// 複製，跳一句話
@MainActor func copy(_ text: String, _ shell: Shell, say: String = "已複製") { UIPasteboard.general.string = text; shell.say(say, icon: "copy") }
