import SwiftUI

// 「我的商城」每一頁都用得到的：平台的記號、賺多少、開關、縮小的店面、一整條可以按的提醒

/// 平台：淡淡的圓角色塊、一個字
struct PlatDot: View {
    let p: Plat
    var side: CGFloat = 24, on = true
    @Environment(Shell.self) private var shell
    var body: some View {
        let page = ["line": "alt", "fb": "sky", "ig": "pink", "shopee": "cover", "myship": "lemon"][p.tone]
        Text(p.mark).font(.slim(side * 0.5)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.ink).frame(width: side, height: side)
            .background { RoundedRectangle(cornerRadius: side * 0.33, style: .continuous).fill(page.map { shell.theme[$0].soft } ?? .shelf2) }
            .grayscale(on ? 0 : 1).opacity(on ? 1 : 0.7).accessibilityHidden(true)
    }
}
/// 一排平台記號，念的時候說平台的名字
struct PlatDots: View {
    let plats: [Plat]
    var side: CGFloat = 18
    var body: some View {
        if plats.isEmpty { Text("還沒選平台").font(.tiny).foregroundStyle(Color.ink2) }
        else { HStack(spacing: 3) { ForEach(plats) { PlatDot(p: $0, side: side) } }.accessibilityElement(children: .ignore).accessibilityLabel("在 \(plats.map(\.name).joined(separator: "、")) 賣") }
    }
}

/// 賺多少：淡灰的一小條；賺太少是黃的、賠錢是紅的，旁邊多一個驚嘆號
struct GainChip: View {
    let g: Gain
    var big = false, back = Color.shelf
    @Environment(Shell.self) private var shell
    var body: some View {
        let hot = g.tone == "hot"
        if g.n.isEmpty { Text(g.word).font(big ? .note.weight(.semibold) : .tiny.weight(.semibold)).foregroundStyle(Color.ink2) }
        else {
            HStack(spacing: 4) {
                if g.warn { Image(systemName: "exclamationmark.triangle.fill").imageScale(.small) }
                Text("\(g.word) \(g.n)\(g.pct.isEmpty ? "" : "・\(g.pct)")").contentTransition(.numericText())
            }
            .font((big ? Font.subheadline : .caption).weight(.semibold)).monospacedDigit().lineLimit(1).foregroundStyle(hot ? Color.paper : .ink)
            .padding(.horizontal, big ? 13 : 9).frame(minHeight: big ? 30 : 24).background { Capsule().fill(hot ? Color.stamp : g.tone == "need" ? shell.theme["lemon"].soft : back) }
            .fixedSize().accessibilityElement(children: .combine)
        }
    }
}

/// 開關：按下去先動；做不到的會自己彈回去。change 回傳最後是開還是關
struct Flip: View {
    let label: String, on: Bool
    let change: (Bool) async -> Bool
    @State private var now: Bool?
    var body: some View {
        Toggle(label, isOn: Binding(get: { now ?? on }, set: { v in now = v; Task { if await change(v) != v { withAnimation { now = nil } } } }))
            .labelsHidden().tint(.ink).onChange(of: on) { now = nil }.sensoryFeedback(.selection, trigger: now)
    }
}

/// 縮小的店面，外面一圈白框。跟客人看到的一模一樣
struct MiniProof: View {
    let s: Store
    var k: CGFloat = 0.31, high: CGFloat = 150, round: CGFloat = 16, at = "top"
    var body: some View {
        MiniStore(s: s, k: k, high: high, at: at).clipShape(RoundedRectangle(cornerRadius: round, style: .continuous))
            .background { RoundedRectangle(cornerRadius: round, style: .continuous).fill(Color.paper).shadow(color: .ink.opacity(0.16), radius: 12, y: 6) }
            .overlay { RoundedRectangle(cornerRadius: round, style: .continuous).strokeBorder(Color.ink.opacity(0.08), lineWidth: 1) }
    }
}

/// 一整條的提醒：左邊圓圓的圖示、兩行字，有得按的右邊一個箭頭
struct NoteLine: View {
    let icon: String, page: String, title: String, text: String
    var run: (() -> Void)?
    @Environment(Shell.self) private var shell
    var body: some View {
        let row = HStack(spacing: 14) {
            Image(systemName: icon).font(.system(size: 17, weight: .semibold)).frame(width: 44, height: 44).background { Circle().fill(shell.theme[page].soft) }
            VStack(alignment: .leading, spacing: 2) { Text(title).font(.subheadline.weight(.bold)); Text(text).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            if run != nil { Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink2) }
        }
        .padding(14).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.shelf) }
        Group { if let run { Button(action: run) { row }.buttonStyle(.card) } else { row } }.accessibilityElement(children: .combine)
    }
}

/// 一格商品小圖：淡灰圓角格子裡放去背的商品；照片就填滿
struct Thumb: View {
    let shot: Shot
    var side: CGFloat = 72, fill = Color.shelf
    var body: some View { Tile(shot: shot, side: side, pad: side * 0.1, round: side * 0.22, fill: fill).frame(width: side, height: side).accessibilityHidden(true) }
}

/// 還沒叫過貨：怎麼開始賣
struct SellGuide: View {
    let steps: [Words]
    @Environment(Shell.self) private var shell
    var body: some View {
        Part(title: "怎麼開始賣", sub: "向 ZOARÉ 叫過的貨，才能放進你的商城。") {
            VStack(alignment: .leading, spacing: 18) {
                ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                    HStack(alignment: .top, spacing: 14) { Num(n: i + 1, size: 36); VStack(alignment: .leading, spacing: 3) { Text(s.title).font(.ming(18, .headline)); Text(s.text).font(.note).foregroundStyle(Color.ink2) }.fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine)
                }
            }
            .padding(.vertical, 6)
            Button { shell.toTab("home") } label: { Label("去叫貨", systemImage: "bag") }.buttonStyle(.inkTall)
            Button { shell.go("ownitem") } label: { GoText("先放我自己的商品").frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
        }
    }
}

/// 客人已經下的單（只能看）：他才知道要出貨給誰、怎麼聯絡
struct HeldSheet: View {
    let h: Held
    @Environment(Shell.self) private var shell
    var body: some View {
        Sheet(title: h.title) {
            VStack(spacing: 0) {
                ForEach(Array(h.list.enumerated()), id: \.offset) { i, x in
                    if i > 0 { Hair() }
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(alignment: .top, spacing: 12) { VStack(alignment: .leading, spacing: 3) { Text(x.who).font(.ming(18, .headline)).lineLimit(1); Text(x.what).font(.note).foregroundStyle(Color.ink2) }; Spacer(minLength: 0); Text(nt(x.total)).font(.subheadline.weight(.bold)).monospacedDigit() }.accessibilityElement(children: .combine)
                        ForEach(Array(x.ways.enumerated()), id: \.offset) { _, w in WayRow(w: w) }
                    }
                    .padding(.vertical, 14)
                }
            }
            Text(h.foot).font(.note).foregroundStyle(Color.ink2)
        }
    }
}
/// 客人留的聯絡方式，旁邊一顆複製
struct WayRow: View {
    let w: Held.Way
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("他留的聯絡方式\(w.how.isEmpty ? "" : "・\(w.how)")").font(.tiny).foregroundStyle(Color.ink2)
                Text(w.contact).font(.subheadline.weight(.bold)).textSelection(.enabled)
                if !w.note.isEmpty { Text("備註：\(w.note)").font(.note).foregroundStyle(Color.ink2) }
            }
            Spacer(minLength: 0)
            Button { copy(w.contact, shell, say: "聯絡方式複製好了") } label: { Label("複製", systemImage: "doc.on.doc") }.buttonStyle(.ghost).accessibilityLabel("複製聯絡方式 \(w.contact)")
        }
    }
}

/// 選一個顏色（商城自己的顏色，不會動到整個 app）
struct InkPicker: View {
    let list: [Theme.Choice], at: String
    let pick: (String) -> Void
    private static let cols = Array(repeating: GridItem(.flexible(), spacing: 10, alignment: .top), count: 6)
    var body: some View {
        LazyVGrid(columns: Self.cols, spacing: 14) {
            ForEach(list) { c in
                let on = c.id == at
                Button { pick(c.id) } label: {
                    VStack(spacing: 6) {
                        RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color(hex: c.bg)).aspectRatio(1, contentMode: .fit)
                            .overlay { if on { Image(systemName: "checkmark").font(.system(size: 17, weight: .heavy)).foregroundStyle(Color(hex: c.ink)).transition(.scale) } }
                            .padding(on ? 3 : 0).overlay { RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(Color.ink, lineWidth: on ? 2 : 0) }
                        Text(c.name).font(.caption2.weight(on ? .bold : .medium)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
                .buttonStyle(.card).accessibilityLabel(c.name).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .animation(.slap, value: at).sensoryFeedback(.selection, trigger: at)
    }
}

/// 一鍵換風格：每一格都是真的店面縮小，左右滑
struct LookRow: View {
    let looks: Looks
    let pick: (String) -> Void
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(alignment: .top, spacing: 14) {
                ForEach(looks.list) { x in
                    let on = x.id == looks.at
                    Button { pick(x.id) } label: {
                        VStack(alignment: .leading, spacing: 0) {
                            MiniStore(s: x.face, k: 0.29, high: 184).clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                                .overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.hair2, lineWidth: on ? 0 : 1) }
                                .padding(4).overlay { RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Color.ink, lineWidth: on ? 2 : 0) }
                            HStack(spacing: 6) { Text(x.name).font(.subheadline.weight(.bold)); if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 16)).transition(.scale(scale: 0.3).combined(with: .opacity)) } }.frame(minHeight: 26).padding(.top, 8)
                            Text(x.note).font(.tiny).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(width: 122)
                    }
                    .buttonStyle(.card).accessibilityLabel("\(x.name)，\(x.note)").accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, Gap.side)
        }
        .scrollIndicators(.hidden).scrollClipDisabled().padding(.horizontal, -Gap.side).animation(.slap, value: looks.at).sensoryFeedback(.selection, trigger: looks.at)
    }
}
