import SwiftUI

// 「我的商城」每一頁都用得到的：平台的記號、賺多少、開關、縮小的店面、一整條可以按的提醒

/// 平台：淡淡的圓角色塊、一個字
struct PlatDot: View {
    let p: Plat
    var side: CGFloat = 24, on = true
    @Environment(Shell.self) private var shell
    var body: some View {
        let page = ["line": "alt", "fb": "sky", "ig": "pink", "shopee": "cover", "myship": "lemon"][p.tone]
        Text(p.mark).font(.slim(side >= 40 ? 19 : 12)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.ink).frame(width: side, height: side)
            .background { RoundedRectangle(cornerRadius: side * 0.33, style: .continuous).fill(page.map { shell.theme[$0].soft } ?? .shelf2) }
            .grayscale(on ? 0 : 1).opacity(on ? 1 : 0.7).accessibilityHidden(true)
    }
}
/// 一排平台記號，念的時候說平台的名字
struct PlatDots: View {
    let plats: [Plat]
    var side: CGFloat = 18
    var body: some View {
        if plats.isEmpty { Text("還沒選平台").leaded(12, 16.8).foregroundStyle(Color.ink2) }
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
        if g.n.isEmpty { Text(g.word).leaded(big ? 13 : 12, big ? 18.85 : 16.8, .semibold).foregroundStyle(Color.ink2) }
        else {
            HStack(spacing: 4) {
                if g.warn { Image(systemName: "exclamationmark.triangle").font(.system(size: 11, weight: .semibold)) }
                Text("\(g.word) \(g.n)\(g.pct.isEmpty ? "" : "・\(g.pct)")").contentTransition(.numericText())
            }
            .plain(big ? 13 : 12, .semibold).monospacedDigit().lineLimit(1).foregroundStyle(hot ? Color.paper : .ink)
            .padding(.horizontal, big ? 13 : 9).frame(minHeight: big ? 30 : 24).background { Capsule().fill(hot ? Color.stamp : g.tone == "need" ? shell.theme["lemon"].soft : back) }
            .fixedSize().accessibilityElement(children: .combine)
        }
    }
}

/// 縮小的店面，外面一圈白框。跟客人看到的一模一樣
struct MiniProof: View {
    let s: Store
    var k: CGFloat = 0.31, high: CGFloat = 150, round: CGFloat = Round.tile, at = "top"
    var body: some View {
        MiniStore(s: s, k: k, high: high, at: at).clipShape(RoundedRectangle(cornerRadius: round, style: .continuous))
            .background { RoundedRectangle(cornerRadius: round, style: .continuous).fill(Color.paper).shadow(color: .ink.opacity(0.16), radius: 9, y: 7) }
            .overlay { RoundedRectangle(cornerRadius: round, style: .continuous).strokeBorder(Color.ink.opacity(0.06), lineWidth: 1) }
    }
}

/// 提醒最左邊那一顆圓圓的圖示
struct Coin: View {
    let icon: String, page: String
    @Environment(Shell.self) private var shell
    var body: some View { Image(systemName: icon).font(.system(size: 17, weight: .medium)).frame(width: 44, height: 44).background { Circle().fill(shell.theme[page].soft) }.foregroundStyle(Color.ink).accessibilityHidden(true) }
}
/// 一整條的提醒：左邊圓圓的圖示、兩行字，有得按的右邊一個箭頭
struct NoteLine: View {
    let icon: String, page: String, title: String, text: String
    var run: (() -> Void)?
    var body: some View {
        let row = HStack(spacing: 14) {
            Coin(icon: icon, page: page)
            VStack(alignment: .leading, spacing: 0) { Text(title).leaded(14, 19.6, .bold); Text(text).remark() }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if run != nil { Onward() }
        }
        .padding(.leading, 16).padding([.trailing, .vertical], 14).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
        Group { if let run { Button(action: run) { row }.buttonStyle(.card) } else { row } }.accessibilityElement(children: .combine)
    }
}

/// 一格商品小圖：淡灰格子裡放去背的商品；照片就填滿
struct Thumb: View {
    let shot: Shot
    var side: CGFloat = 72, fill = Color.shelf
    var body: some View { Tile(shot: shot, side: side, pad: 4, round: Round.tile, fill: fill).frame(width: side, height: side).accessibilityHidden(true) }
}

/// 還沒叫過貨：怎麼開始賣
struct SellGuide: View {
    let steps: [Words]
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 22) {
            Intro(title: "怎麼開始賣", text: "向 ZOARÉ 叫過的貨，才能放進你的商城。")
            VStack(alignment: .leading, spacing: 18) {
                ForEach(Array(steps.enumerated()), id: \.offset) { i, s in
                    HStack(alignment: .top, spacing: 14) { Num(n: i + 1, size: 32, word: 15).padding(.top, 2); VStack(alignment: .leading, spacing: 0) { Word17(text: s.title); Clean(s.text).remark() }.fixedSize(horizontal: false, vertical: true) }.accessibilityElement(children: .combine)
                }
            }
            VStack(spacing: 6) {
                Button { shell.toTab("home") } label: { Label("去叫貨", systemImage: "bag") }.buttonStyle(.inkTall)
                Button { shell.go("ownitem") } label: { GoText("先放我自己的商品").frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
            }
        }
    }
}
/// 一段的開頭：大一點的標題，下面一段話（字跟內文一樣大）
struct Intro: View {
    let title: String, text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) { Text(title).topic().accessibilityAddTraits(.isHeader); if !text.isEmpty { Text(text).leaded(15, 24).foregroundStyle(Color.ink2) } }.fixedSize(horizontal: false, vertical: true)
    }
}
/// 這一區最上面的大標：字多大照店名長短，一行是字的 1.3 倍高
struct Nameplate: View {
    let text: String
    var size: CGFloat = 30, line: CGFloat = 1.3
    @Environment(\.light) private var light
    var body: some View { Text(text).leaded(light ? .thin : .song, size, size * line).tracking(size * (light ? 0.035 : 0.01)).fixedSize(horizontal: false, vertical: true) }
}
/// 圖示加一句有底線的字：示範、再叫一次貨、下架這款
struct IconLink: View {
    let icon: String, text: String
    var body: some View { HStack(spacing: 8) { Image(systemName: icon).font(.system(size: 15, weight: .medium)); Text(text).leaded(15, 24, .semibold).underline(color: .hair2) }.frame(minHeight: 44).contentShape(Rectangle()) }
}
/// 走到第幾步：幾小條，做過的塗黑，現在這一步的字是粗的（開商城、整理喊單）
struct Rail: View {
    let at: Int, names: [String]
    var size: CGFloat = 13, back = Color.ink.opacity(0.14), dim = Color.ink3
    var body: some View {
        HStack(alignment: .top, spacing: 6) {
            ForEach(Array(names.enumerated()), id: \.offset) { i, n in
                VStack(alignment: .leading, spacing: 8) {
                    Capsule().fill(i < at ? Color.ink : back).frame(height: 4)
                    Text("\(i + 1)　\(n)").leaded(size, size * 1.4, i == at - 1 ? .bold : .medium).foregroundStyle(i == at - 1 ? Color.ink : dim).lineLimit(1).minimumScaleFactor(0.8)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .animation(.glide, value: at)
        .accessibilityElement(children: .ignore).accessibilityLabel("第 \(at) 步，共 \(names.count) 步：\(names.indices.contains(at - 1) ? names[at - 1] : "")")
    }
}
/// 售價怎麼來：編號、做了什麼、變成多少。最後一行粗一點
struct MathRows: View {
    struct One { let text: String, more: String, n: String }
    let rows: [One]
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { i, s in
                let last = i == rows.count - 1
                if i > 0 { Hair() }
                HStack(spacing: 10) {
                    Num(n: i + 1, size: 20, word: 12)
                    (Text(s.text) + Text(s.more).foregroundStyle(Color.ink2)).leaded(13, 18.85, last ? .bold : .medium).fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    if !s.n.isEmpty { Text(s.n).leaded(.fat, last ? 28 : 18, last ? 28 : 18).contentTransition(.numericText()) }
                }
                .padding(.vertical, 8).frame(minHeight: 44).accessibilityElement(children: .combine)
            }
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
                    if i > 0 { Hair(color: .ink.opacity(0.12)) }
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top, spacing: 12) { VStack(alignment: .leading, spacing: 4) { Word17(text: x.who).lineLimit(1); Text(x.what).remark().fixedSize(horizontal: false, vertical: true) }; Spacer(minLength: 0); Text(nt(x.total)).leaded(15, 24, .bold).monospacedDigit() }.accessibilityElement(children: .combine)
                        ForEach(Array(x.ways.enumerated()), id: \.offset) { _, w in WayRow(w: w, kind: .ghost).padding(12).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.ink.opacity(0.055)) } }
                    }
                    .padding(.vertical, 14)
                }
            }
            .padding(.bottom, 14)
            Text(h.foot).remark()
        }
    }
}
/// 客人留的聯絡方式，旁邊一顆複製
struct WayRow: View {
    let w: Held.Way
    var kind = ZoButton.Kind.soft
    @Environment(Shell.self) private var shell
    @Environment(\.faint) private var faint
    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text("他留的聯絡方式\(w.how.isEmpty ? "" : "・\(w.how)")").leaded(12, 16.8, .semibold).foregroundStyle(faint)
                Text(w.contact).leaded(14, 19.6, .bold).textSelection(.enabled)
                if !w.note.isEmpty { Text("備註：\(w.note)").remark() }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            Button { copy(w.contact, shell, say: "聯絡方式複製好了") } label: { Label("複製", systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: kind, back: .paper)).accessibilityLabel("複製聯絡方式 \(w.contact)")
        }
    }
}

/// 一鍵換風格：每一格都是真的店面縮小，左右滑
struct LookRow: View {
    let looks: Looks
    let pick: (String) -> Void
    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(alignment: .top, spacing: 6) {
                ForEach(looks.list) { x in
                    let on = x.id == looks.at
                    Button { pick(x.id) } label: {
                        VStack(alignment: .leading, spacing: 0) {
                            MiniStore(s: x.face, k: 0.29, high: 184).clipShape(RoundedRectangle(cornerRadius: Round.box, style: .continuous))
                                .background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.paper).shadow(color: .ink.opacity(0.16), radius: 7, y: 6) }
                                .overlay { RoundedRectangle(cornerRadius: Round.box, style: .continuous).strokeBorder(Color.ink.opacity(0.1), lineWidth: on ? 0 : 1) }
                                .padding(4).overlay { RoundedRectangle(cornerRadius: Round.box + 4, style: .continuous).strokeBorder(Color.ink, lineWidth: on ? 2 : 0) }
                            HStack(spacing: 6) { Text(x.name).leaded(14, 20.3, .bold); Spacer(minLength: 0); if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 17)).transition(.scale(scale: 0.3).combined(with: .opacity)) } }.frame(minHeight: 26).padding(.horizontal, 4).padding(.top, 6)
                            Text(x.note).leaded(12, 17.4).foregroundStyle(Color.ink2).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 4)
                        }
                        .frame(width: 121)
                    }
                    .buttonStyle(.card).accessibilityLabel("\(x.name)，\(x.note)").accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, Gap.side - 4)
        }
        .scrollIndicators(.hidden).scrollClipDisabled().padding(.horizontal, -Gap.side).animation(.slap, value: looks.at).sensoryFeedback(.selection, trigger: looks.at)
    }
}
