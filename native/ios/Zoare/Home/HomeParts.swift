import SwiftUI

// 首頁封面下面那張白紙：安靜一點，字是平的，靠留白分段。滑到哪裡，那一段才輕輕浮上來（Rise.swift 的 Come）。
// 尺寸照 app/css/home.css，動態照 app/js/shop/home-move.js，安卓版是 ui/shop/HomeParts.kt。

// MARK: 小零件

/// 細細的一條線
struct Fineline: View {
    var color = Color.fine
    var body: some View { Rectangle().fill(color).frame(height: 0.7).accessibilityHidden(true) }
}
/// 一列最右邊的箭頭
struct Chevron: View { var body: some View { Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).accessibilityHidden(true) } }
/// 下面有一條線的字：點了會去別的地方
struct Lined: View {
    let text: String
    var size: CGFloat = 14, tall: CGFloat = 21, weight = Font.Weight.semibold, thick: CGFloat = 1
    var body: some View { Text(text).leaded(size, tall, weight).lineLimit(1).padding(.bottom, thick).overlay(alignment: .bottom) { Rectangle().frame(height: thick) } }
}
/// 一段右邊的「看全部」
struct MoreLink: View {
    let text: String
    var say: String? = nil
    let run: () -> Void
    var body: some View {
        Button(action: run) { Lined(text: text).frame(minWidth: 44, minHeight: 44, alignment: .trailing).contentShape(Rectangle()) }
            .buttonStyle(.card).accessibilityLabel(say ?? text)
    }
}
/// 一段的標題：大標、一句說明、右邊「看全部」
struct Headed: View {
    let title: String
    var sub: String? = nil, more: String? = nil
    var go: () -> Void = {}
    var body: some View {
        HStack(alignment: .bottom, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title).tracking(0.5).leaded(.song, 26, 34).foregroundStyle(Color.words).accessibilityAddTraits(.isHeader)
                if let sub { Text(sub).leaded(13.5, 20).foregroundStyle(Color.soft) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let more { MoreLink(text: more, say: "\(title)，\(more)", run: go).foregroundStyle(Color.words).offset(y: 11) }
        }
        .padding(EdgeInsets(top: 56, leading: Room.rim, bottom: 18, trailing: Room.rim))
    }
}
/// 不是主要動作的按鈕：一顆白白的膠囊
struct GhostPill: View {
    let text: String
    var back = Color(hex: "#fffdfa"), lift = true
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            Text(text).leaded(15, 22, .bold).lineLimit(1).foregroundStyle(Color.words).padding(.horizontal, 24).frame(minHeight: 46)
                .background { Capsule().fill(back).shadow(color: Color(hex: "#2d1e14").opacity(lift ? 0.09 : 0), radius: 8, y: 5) }
        }
        .buttonStyle(.card)
    }
}
/// 一行字，點了進去看：公告、還有幾款沒標價
struct OneLine: View {
    var lead: String? = nil
    let text: String
    let run: () -> Void
    var body: some View {
        VStack(spacing: 0) {
            Button(action: run) {
                HStack(spacing: 10) {
                    if let lead { Text(lead).leaded(15, 22, .semibold) }
                    Clean(text).leaded(15, 22).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                    Chevron()
                }
                .frame(minHeight: 56).contentShape(Rectangle())
            }
            .buttonStyle(.card)
            Fineline()
        }
        .foregroundStyle(Color.words).padding(.horizontal, 20)
    }
}
extension Cost {
    /// 唸給人聽：NT$207，VIP 價 NT$190
    var told: String { guard let n else { return words ?? "" }; return nt(n) + (vip.map { "，VIP 價 \(nt($0))" } ?? "") }
}
/// 價格在上、VIP 價在下（排行用）
private struct Stacked: View {
    let cost: Cost, size: CGFloat, gap: CGFloat
    var end = false
    var body: some View {
        VStack(alignment: end ? .trailing : .leading, spacing: gap) {
            if let n = cost.n { Yen(n, size) } else { Text(cost.words ?? "").leaded(.song, 17, 24).lineLimit(1) }
            if let v = cost.vip { Text("VIP \(nt(v))").leaded(12.5, 18).monospacedDigit().foregroundStyle(Color.bark).lineLimit(1) }
        }
        .foregroundStyle(Color.words)
    }
}
/// 大大的一個數字：高度就是數字本身，不留上下的空
private struct Digit: View {
    private let s: String
    @ScaledMetric private var size: CGFloat
    init(_ s: String, _ size: CGFloat) {
        self.s = s
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
    }
    var body: some View { Sits(cap: size * 0.711) { Text(s).font(.custom("ZOFat-Regular", fixedSize: size)).lineLimit(1) }.accessibilityHidden(true) }
}

// MARK: IP批發

/// 你的訂單現在怎樣、有進度的湊單組
struct MineBlock: View {
    let w: Home.Wholesale, sheen: Sheen, t: Double
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let o = w.order {
                VStack(spacing: 0) {
                    Button { shell.go("orders") } label: {
                        HStack(spacing: 14) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(o.title).leaded(.song, 22, 30).foregroundStyle(Color.words)
                                Clean(o.text).leaded(14, 21).foregroundStyle(Color.soft)
                            }
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                            Chevron().foregroundStyle(Color.words)
                        }
                        .padding(.top, 28).padding(.bottom, 26).contentShape(Rectangle())
                    }
                    .buttonStyle(.card)
                    Fineline()
                }
                .rising(t, y: 10)
            }
            if !w.pools.isEmpty {
                Text("湊單進度").leaded(.song, 20, 28).foregroundStyle(Color.words).padding(.top, 26).padding(.bottom, 6).accessibilityAddTraits(.isHeader)
                ForEach(Array(w.pools.enumerated()), id: \.element.id) { i, p in
                    Button { shell.go("pools") } label: { CrowdRow(p: p, ink: sheen.deep, late: Double(i) * 90, t: t).contentShape(Rectangle()) }
                        .buttonStyle(.card).accessibilityLabel("\(p.label) \(p.pct)%，\(p.note)，看湊單進度")
                }
            }
        }
        .padding(.horizontal, Room.rim)
    }
}
/// 一組的進度：滑到了，數字從 0 數上去、條子跟著長
private struct CrowdRow: View, Animatable {
    let p: Home.Crowd, ink: Color, late: Double
    var t: Double
    var animatableData: Double { get { t } set { t = newValue } }
    @ScaledMetric(relativeTo: .body) private var one: CGFloat = 1
    var body: some View {
        let n = Int((Double(p.pct) * moved(t, 0, 760 + late)).rounded())
        VStack(spacing: 8) {
            HStack(alignment: .bottom, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(p.label).leaded(14, 20, .semibold).foregroundStyle(Color.words)
                    Text(p.note).leaded(13, 20).foregroundStyle(Color.soft)
                }
                .lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                Sits(cap: 26 * 0.711 * one, under: 3) {
                    HStack(alignment: .firstTextBaseline, spacing: 1) {
                        Text("\(n)").font(.custom("ZOFat-Regular", fixedSize: 26 * one)).contentTransition(.numericText(value: Double(n)))
                        Text("%").font(.custom("ZOFat-Regular", fixedSize: 14 * one))
                    }
                    .lineLimit(1).foregroundStyle(ink)
                }
            }
            .frame(minHeight: 26)
            GeometryReader { g in
                let k = moved(t, late, 760, Ease.fill)
                Capsule().fill(Color.track)
                if k > 0 { Capsule().fill(ink).frame(width: max(6, g.size.width * CGFloat(max(3, p.pct)) / 100 * k)) }
            }
            .frame(height: 6)
        }
        .padding(.vertical, 10).frame(minHeight: 58)
    }
}
/// 找 IP：商品直接站在紙上，下面寫是誰
struct FacesBlock: View {
    let list: [Home.Face], t: Double
    @Environment(Shell.self) private var shell
    var body: some View {
        let small = Room.slim
        Even(per: 4, gap: small ? 2 : 6, line: small ? 24 : 26) {
            ForEach(Array(list.enumerated()), id: \.element.name) { i, f in
                Button { shell.toTab("browse", ["q": .str(f.name)]) } label: {
                    VStack(spacing: 9) {
                        Pic(shot: f.shot, size: 86, fall: Fall(y: 5, r: 2.5, a: 0.16)).padding(.top, f.shot.cut ? 0 : 8)
                            .frame(width: small ? 72 : 78, height: small ? 80 : 86, alignment: .bottom).dropping(t, at: Double(i) * 45)
                        Text(f.name).leaded(14, 20, .semibold).foregroundStyle(Color.words).lineLimit(1).minimumScaleFactor(0.8).rising(t, at: 90 + Double(i) * 45, y: 8)
                    }
                    .frame(maxWidth: .infinity).contentShape(Rectangle())
                }
                .buttonStyle(.card)
            }
        }
        .padding(.horizontal, small ? 8 : 16).padding(.top, 2)
    }
}
/// 跳樓大拍賣：一張暗紅的紙，由上往下展開。價格都一樣就只寫一次
struct SaleBlock: View {
    let s: Home.Sale, t: Double
    @Environment(Shell.self) private var shell
    private let cream = Color(hex: "#fff8ee")
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("跳樓大拍賣").tracking(1).leaded(.song, 36, 44).lineLimit(1).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader).rising(t, at: 200, y: 16)
            Clean(s.text).leaded(14, 21).foregroundStyle(Color(hex: "#ffe9dc")).padding(.top, 5).rising(t, at: 260, y: 16)
            HStack(alignment: .bottom, spacing: 8) { ForEach(Array(s.goods.enumerated()), id: \.element.id) { i, g in good(g, Double(i) * 65) } }
                .padding(.horizontal, -4).padding(.top, 22)
            HStack(spacing: 12) {
                if let n = s.one { HStack(alignment: .firstTextBaseline, spacing: 8) { Text("每件").leaded(14, 20); Yen(n, 27, sign: 13) }.accessibilityElement(children: .combine) }
                Spacer(minLength: 0)
                GhostPill(text: "進去挑", back: cream, lift: false) { shell.toTab("browse", ["clr": .bool(true)]) }
            }
            .padding(.top, 20).rising(t, at: 560, y: 10)
        }
        .foregroundStyle(cream)
        .padding(EdgeInsets(top: 36, leading: Room.rim, bottom: 30, trailing: Room.rim))
        .background(Color(hex: "#ac382c")).clipShape(Unroll(t: t)).padding(.top, 60)
    }
    private func good(_ g: Home.Sale.One, _ late: Double) -> some View {
        Button { shell.go(g.route, ["id": .str(g.id)], zoom: "sale/\(g.id)") } label: {
            VStack(spacing: 0) {
                picture(g).zoomFrom("sale/\(g.id)").dropping(t, at: 280 + late)
                Text(g.name).leaded(13, 19).lineLimit(1).padding(.top, 11).rising(t, at: 400 + late, y: 8)
                if s.one == nil { Yen(g.price, 19, sign: 11).padding(.top, 4) }
            }
            .frame(maxWidth: .infinity).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityLabel(g.say)
    }
    @ViewBuilder private func picture(_ g: Home.Sale.One) -> some View {
        if g.shot.cut {
            Color.clear.aspectRatio(80 / 112, contentMode: .fit).overlay(alignment: .bottom) { Pic(shot: g.shot, size: 112, fall: Fall(y: 6, r: 3.5, a: 0.32, color: "#3c0802")).padding(.horizontal, 2) }
        } else {
            Color(hex: "#fffdfa").aspectRatio(1, contentMode: .fit).overlay { Pic(shot: g.shot, size: 90) }.clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
        }
    }
}
/// 從上往下展開
private struct Unroll: Shape {
    var t: Double
    var animatableData: Double { get { t } set { t = newValue } }
    func path(in r: CGRect) -> Path { Path(CGRect(x: r.minX, y: r.minY, width: r.width, height: r.height * CGFloat(moved(t, 0, 620, Ease.roll)))) }
}

/// 熱賣排行的一個：第一名放大一點，其他一列一個
struct RankBlock: View {
    let h: Home.Rank, n: Int, sheen: Sheen, t: Double
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { shell.go(h.route, ["id": .str(h.id)], zoom: "hot/\(h.id)") } label: { Group { if n == 1 { first } else { row } }.contentShape(Rectangle()) }
            .buttonStyle(.card).accessibilityLabel("第 \(n) 名，\(h.name)，\(bare(h.from))，\(h.price.told)").padding(.horizontal, Room.rim)
    }
    private var first: some View {
        let small = Room.slim
        return HStack(spacing: 0) {
            Digit("1", small ? 60 : 68).foregroundStyle(sheen.deep).frame(width: small ? 38 : 42, alignment: .leading).frame(maxHeight: .infinity, alignment: .bottom).rising(t, y: 26)
            picture(small ? 122 : 140).rising(t, at: 80, y: 18)
            VStack(alignment: .leading, spacing: 0) {
                Text(h.nice).leaded(15, 22, .semibold).foregroundStyle(Color.words).lineLimit(3)
                Clean(h.from).leaded(13, 19).foregroundStyle(Color.soft).padding(.top, 4).padding(.bottom, 12)
                Stacked(cost: h.price, size: 26, gap: 3)
            }
            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).padding(.leading, small ? 14 : 16).rising(t, at: 160, y: 12)
        }
        .fixedSize(horizontal: false, vertical: true).padding(.bottom, 20)
    }
    private var row: some View {
        let small = Room.slim
        return VStack(spacing: 0) {
            Fineline()
            HStack(spacing: small ? 8 : 10) {
                Digit("\(n)", small ? 27 : 30).foregroundStyle(sheen.deep).frame(width: small ? 28 : 32, alignment: .leading)
                picture(small ? 62 : 72)
                VStack(alignment: .leading, spacing: 1) {
                    Text(h.nice).leaded(14, 20, .semibold).foregroundStyle(Color.words)
                    Clean(h.from).leaded(13, 19).foregroundStyle(Color.soft)
                }
                .lineLimit(2).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                Stacked(cost: h.price, size: 20, gap: 2, end: true)
            }
            .frame(minHeight: 92)
        }
        .rising(t, y: 16)
    }
    private func picture(_ side: CGFloat) -> some View {
        Color.shelf.frame(width: side, height: side)
            .overlay { Pic(shot: h.shot, size: side, fall: Fall(y: 4, r: 3, a: 0.14), wash: .shelf).padding(h.shot.cut ? side * 0.09 : 0) }
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous)).zoomFrom("hot/\(h.id)")
    }
}
/// VIP：一張深色的小卡
struct VipBlock: View {
    let v: Home.Vip, t: Double
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            HStack(spacing: 18) {
                Text("VIP").leaded(.fat, 40, 44).lineLimit(1).fixedSize().accessibilityHidden(true).rising(t, at: 140, y: 10)
                VStack(alignment: .leading, spacing: 3) {
                    Text(v.title).leaded(.song, 18, 26).accessibilityAddTraits(.isHeader)
                    Clean(v.text).leaded(13.5, 20).foregroundStyle(Color(hex: "#d8cabf"))
                }
                .frame(maxWidth: .infinity, alignment: .leading).rising(t, at: 210, y: 10)
            }
            MoreLink(text: v.go) { shell.go("member") }.padding(.top, 2).rising(t, at: 280, y: 10)
        }
        .foregroundStyle(Color(hex: "#fff8ee"))
        .padding(EdgeInsets(top: 20, leading: 20, bottom: 9, trailing: 20))
        .background(Color(hex: "#2b231f"), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .rising(t, y: 26).padding(.horizontal, Room.rim).padding(.top, 36)
    }
}
/// 第一次來：三步
struct StepsBlock: View {
    let list: [Home.Step], sheen: Sheen, t: Double
    var body: some View {
        Shares(parts: list.map { _ in 1 }, gap: Room.slim ? 10 : 16) {
            ForEach(Array(list.enumerated()), id: \.offset) { i, s in
                VStack(alignment: .leading, spacing: 0) {
                    Text("\(i + 1)").leaded(.fat, 30, 34).foregroundStyle(sheen.deep).padding(.bottom, 8)
                    Text(s.title).leaded(15.5, 22, .semibold).foregroundStyle(Color.words).lineLimit(1).minimumScaleFactor(0.8)
                    Clean(s.text).leaded(13, 20).foregroundStyle(Color.soft).padding(.top, 3)
                }
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine).rising(t, at: Double(i) * 90)
            }
        }
        .padding(.horizontal, Room.rim)
    }
}

// MARK: 女裝批發

/// 一次幾件、多久到、有幾款
struct FactsBlock: View {
    let list: [Home.Women.Fact], t: Double
    var body: some View {
        let small = Room.slim, side: CGFloat = small ? 16 : 22
        Shares(parts: Array([1.06, 0.94, 0.9].prefix(max(1, list.count))), gap: small ? 12 : 18) {
            ForEach(Array(list.enumerated()), id: \.offset) { i, f in
                VStack(alignment: .leading, spacing: 5) {
                    HStack(alignment: .firstTextBaseline, spacing: 4) {
                        Text(f.n).tracking(-0.5).leaded(.play, small ? 29 : 32, 36)
                        Text(f.unit).leaded(.thin, 13, 19)
                    }
                    .foregroundStyle(Color(hex: "#1d1512")).lineLimit(1).minimumScaleFactor(0.8)
                    Clean(f.text).leaded(13, 20).foregroundStyle(Color(hex: "#625950"))
                }
                .frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine).rising(t, at: Double(i) * 80, y: 12)
            }
        }
        .padding(EdgeInsets(top: small ? 36 : 40, leading: side, bottom: small ? 22 : 24, trailing: side))
    }
}
/// 看哪一種款式：一排字，選到的下面有一條線
struct KindTabs: View {
    let list: [Home.Women.Kind], at: Int, sheen: Sheen
    let pick: (Int) -> Void
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        let small = Room.slim
        ScrollView(.horizontal) {
            HStack(spacing: small ? 2 : 5) {
                ForEach(Array(list.enumerated()), id: \.offset) { i, k in
                    Button { pick(i) } label: { name(k.name, i == at) }.buttonStyle(.card).accessibilityAddTraits(i == at ? .isSelected : [])
                }
            }
            .padding(.horizontal, small ? 6 : 12)
        }
        .scrollIndicators(.hidden).padding(.bottom, 12).sensoryFeedback(.selection, trigger: at)
    }
    private func name(_ s: String, _ on: Bool) -> some View {
        Text(s).tracking(0.8).leaded(on ? .song : .thin, 16, 24).lineLimit(1).foregroundStyle(Color(hex: on ? "#1d1512" : "#6b5f55"))
            .padding(.horizontal, 10).frame(minWidth: 44, minHeight: 44)
            .overlay(alignment: .bottom) { Rectangle().fill(sheen.deep).frame(height: 1.5).scaleEffect(x: on ? 1 : 0).padding(.horizontal, 10).padding(.bottom, 5).animation(still ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.28), value: on) }
            .contentShape(Rectangle())
    }
}

// MARK: 各國代購

/// 現在一個都沒有
struct NoProxy: View {
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 8) {
            Text("現在沒有開放的代購").leaded(.song, 20, 28).foregroundStyle(Color.words)
            Text("新的代購會先放在這裡，也可以先逛批發。").leaded(13.5, 21).foregroundStyle(Color.soft)
            GhostPill(text: "去逛批發") {
                Task {
                    await shell.act("line", ["line": .str("jp")])
                    shell.toTab("browse", ["cat": .str(""), "line": .str("jp")])
                }
            }
            .padding(.top, 12)
        }
        .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.horizontal, 30).padding(.top, 46)
    }
}
/// 兩種價格各是什麼意思
struct HintBlock: View {
    let go: () -> Void
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 0) { row("代購費", "商品自己在官網買", .fee); row("含代買", "商品我們幫你買好", Color(hex: "#241e1a")) }.frame(maxWidth: .infinity, alignment: .leading)
                MoreLink(text: "費用怎麼算", run: go).foregroundStyle(Color.words)
            }
            .padding(.top, 20).padding(.bottom, 18)
            Fineline()
        }
        .padding(.horizontal, Room.rim)
    }
    private func row(_ name: String, _ text: String, _ color: Color) -> some View {
        HStack(spacing: 10) { Text(name).leaded(13.5, 23, .semibold).foregroundStyle(color); Text(text).leaded(13.5, 23).foregroundStyle(Color.soft).minimumScaleFactor(0.85) }.lineLimit(1).accessibilityElement(children: .combine)
    }
}
/// 兩種買法、費用怎麼算
struct WaysBlock: View {
    let d: Home.Proxy, sheen: Sheen, t: Double
    @State private var way = "buy"
    private let thread = Color(hex: "#141e28").opacity(0.16)
    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(d.ways.enumerated()), id: \.offset) { i, w in
                    if i > 0 { Rectangle().fill(thread).frame(width: 0.7) }
                    VStack(alignment: .leading, spacing: 0) {
                        Text(w.title).leaded(.song, 19, 27).padding(.bottom, 6).accessibilityAddTraits(.isHeader)
                        ForEach(w.lines, id: \.self) { Clean($0).leaded(14, 21).padding(.top, 5) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 14)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 0) {
                Fineline(color: thread)
                Text("費用怎麼算").leaded(.song, 19, 27).padding(.top, 18).padding(.bottom, 6).accessibilityAddTraits(.isHeader)
                Seg(list: [Seg.One(id: "buy", name: "幫我買"), Seg.One(id: "own", name: "我自己買")], at: way) { x in withAnimation(.glide) { way = x } }
                sum(way == "own" ? d.fee.own : d.fee.buy).padding(.vertical, 14)
                Clean(d.fee.note).leaded(13, 20)
            }
            .padding(.horizontal, 14).padding(.top, 20)
        }
        .foregroundStyle(Color.words).padding(EdgeInsets(top: 22, leading: 4, bottom: 20, trailing: 4))
        .background(sheen.tint, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
        .rising(t, y: 24).padding(.horizontal, Room.rim)
    }
    /// 商品＋代購費＋運費
    private func sum(_ parts: [[String]]) -> some View {
        HStack(spacing: 0) {
            ForEach(Array(parts.enumerated()), id: \.offset) { i, x in
                if i > 0 { Text("＋").leaded(15, 20, .bold).padding(.horizontal, 5).accessibilityHidden(true) }
                VStack(spacing: 0) {
                    Text(x.first ?? "").leaded(15.5, 22, .bold).foregroundStyle(Color.words)
                    Text(x.count > 1 ? x[1] : "").leaded(13, 18).foregroundStyle(Color.soft)
                }
                .lineLimit(1).minimumScaleFactor(0.8).padding(.vertical, 9).padding(.horizontal, 2).frame(maxWidth: .infinity)
                .background(Color(hex: "#fffdfa"), in: RoundedRectangle(cornerRadius: 4, style: .continuous)).accessibilityElement(children: .combine)
            }
        }
    }
}
/// 收單了的：淡淡的，還是可以點進去看
struct ClosedBlock: View {
    let list: [Home.Proxy.Gone]
    @Environment(Shell.self) private var shell
    var body: some View {
        Even(per: 3, gap: 12, line: 20) {
            ForEach(list) { g in
                Button { shell.go(g.route, ["id": .str(g.id)], zoom: "gone/\(g.id)") } label: {
                    VStack(alignment: .leading, spacing: 8) {
                        Color.shelf.aspectRatio(1, contentMode: .fit).overlay { Pic(shot: g.shot, size: 108, fall: Fall(y: 4, r: 3, a: 0.14), wash: .shelf).padding(g.shot.cut ? 10 : 0) }
                            .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous)).grayscale(1).opacity(0.6).zoomFrom("gone/\(g.id)")
                        Text(g.nice).leaded(13, 19).foregroundStyle(Color.soft).lineLimit(2).multilineTextAlignment(.leading)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel("\(g.name)，已結束")
            }
        }
        .padding(.horizontal, Room.rim)
    }
}
