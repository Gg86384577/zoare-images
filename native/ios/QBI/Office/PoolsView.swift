import SwiftUI

// 後台｜叫貨：湊滿的排最上面、淡黃的一塊；其他一組一列。點了看要叫哪些貨。金額是進價，只有老闆看得到。

struct PoolsPage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var m: String, name: String, full: Bool, direct: Bool, pct: Int, n: String, unit: String, text: String, code: String, tip: String; var shot: Shot?; var id: String { m } }
    struct Group: Decodable, Equatable, Identifiable { var id: String, title: String, n: Int, rows: [Row] }
    struct Batch: Decodable, Equatable, Identifiable { var id: String, name: String, text: String, cost: String, btn: String, say: String; var press: Press? }
    struct Batches: Decodable, Equatable { var title: String, sub: String, never: String, rows: [Batch] }
    var title: String, say: String, parts: [Group], batches: Batches
    var none: Words?
}
struct PoolsBox: OfficePage { var on: OfficeOn; var d: PoolsPage? }

struct PoolsView: View {
    let at: String                               // batches＝直接帶到「叫了的貨」
    @State private var jump: String?
    @State private var landed = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        OfficeLoad("pools") { (p: PoolsBox, d: PoolsPage) in
            Framed(title: d.title, page: "cover", jump: $jump, jumpAt: .top) { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                Text(d.say).font(.subheadline).lineSpacing(3).contentTransition(.opacity).padding(.top, 4)
            } rest: {
                MissBox(text: p.on.miss)
                ForEach(d.parts) { g in
                    VStack(alignment: .leading, spacing: 14) {
                        HeadRow(title: g.title, n: g.n)
                        if g.id == "full" { VStack(spacing: 10) { ForEach(g.rows) { r in pool(r) } } } else { VStack(spacing: 0) { ForEach(g.rows) { r in pool(r).overlay(alignment: .top) { Hair() } }; Hair() } }
                    }
                }
                if let n = d.none { NoneBox(words: n) }
                Part(title: d.batches.title, sub: d.batches.sub) {
                    if d.batches.rows.isEmpty { NoneBox(words: Words(title: d.batches.never, text: "")) } else { VStack(spacing: 0) { ForEach(d.batches.rows) { b in batch(b).overlay(alignment: .top) { Hair() } }; Hair() } }
                }
                .id("batches")
            }
            .task { if at == "batches", !landed { landed = true; try? await Task.sleep(for: .milliseconds(420)); jump = "batches" } }
        }
    }
    /// 一組：商品、名字、還差多少、湊到幾成
    private func pool(_ r: PoolsPage.Row) -> some View {
        Button { shell.go("pool", ["m": .str(r.m)]) } label: {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 14) {
                    Thumb(shot: r.shot, side: 56, fill: r.full ? .paper : .shelf)
                    VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.ming(17.5, .headline)).lineLimit(2); Text(r.text).font(.note).foregroundStyle(Color.ink2); if !r.code.isEmpty { Text(r.code).font(.note).foregroundStyle(Color.ink2) } }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                    (Text(r.n).font(.fat(29)) + Text(r.unit).font(.fat(15))).fixedSize().contentTransition(.numericText())
                }
                if !r.direct { Bar(pct: r.pct, height: 6, back: r.full ? .white.opacity(0.7) : .track).padding(.top, r.full ? 14 : 10).padding(.leading, r.full ? 0 : 70) }
                if !r.tip.isEmpty { Text(r.tip).font(.note).lineSpacing(3).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).padding(.top, 12) }
            }
            .padding(r.full ? 18 : 0).padding(.vertical, r.full ? 0 : 16).contentShape(Rectangle())
            .background { if r.full { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(shell.theme["lemon"].soft) } }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    /// 叫了的一批：還沒到的可以按「到貨了」，到了的填實際花多少
    private func batch(_ b: PoolsPage.Batch) -> some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 3) { Text(b.name).font(.ming(17.5, .headline)).lineLimit(2); Text(b.text); Text(b.cost) }.font(.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            Button(b.btn) { desk.press(b.press, shell) }.buttonStyle(.soft).fixedSize().accessibilityLabel(b.say)
        }
        .padding(.vertical, 15)
    }
}

// MARK: 一組湊單

struct PoolPage: Decodable, Equatable {
    struct Item: Decodable, Equatable { var name: String, jan: String, n: String; var shot: Shot? }
    struct Items: Decodable, Equatable { var title: String, copy: String, said: String, all: String, rows: [Item] }
    struct Who: Decodable, Equatable, Identifiable { var id: String, name: String, text: String }
    struct Orders: Decodable, Equatable { var title: String, sub: String, rows: [Who] }
    struct Btn: Decodable, Equatable { var label: String, main: Bool; var press: Press? }
    struct One: Decodable, Equatable { var m: String, name: String, tag: Mark, wait: String, direct: Bool, ready: Bool, pct: Int, n: String, unit: String, facts: [Pair], from: String, code: String, items: Items, orders: Orders, btns: [Btn] }
    var gone: Words?
    var one: One?
}
struct PoolBox: OfficePage { var on: OfficeOn; var d: PoolPage? }

/// 湊到多少、要叫哪些貨（可以整份複製給廠商）、誰在等
struct PoolView: View {
    let m: String
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        OfficeLoad("pool", ["m": .str(m)]) { (p: PoolBox, d: PoolPage) in
            if let x = d.one {
                Framed(title: x.name, page: "cover") { past in top(x, past) } rest: {
                    MissBox(text: p.on.miss)
                    VStack(alignment: .leading, spacing: 8) {
                        CopyHead(title: x.items.title, text: x.items.copy, said: x.items.said)
                        VStack(spacing: 0) { ForEach(Array(x.items.rows.enumerated()), id: \.offset) { _, i in item(i).overlay(alignment: .top) { Hair() } }; Hair() }
                        Text(x.items.all).font(.note).foregroundStyle(Color.ink2).padding(.top, 6)
                    }
                    Part(title: x.orders.title, sub: x.orders.sub) { VStack(spacing: 0) { ForEach(Array(x.orders.rows.enumerated()), id: \.element.id) { i, o in who(o, i + 1).overlay(alignment: .top) { Hair() } }; Hair() } }
                }
                .dock {
                    HStack(spacing: 10) {
                        ForEach(Array(x.btns.enumerated()), id: \.offset) { _, b in
                            if b.main { Button(b.label) { desk.press(b.press, shell) }.buttonStyle(.inkTall) } else { Button(b.label) { desk.press(b.press, shell) }.buttonStyle(ZoButton(kind: .soft, tall: true, wide: x.btns.count == 1, back: .shelf2)).fixedSize(horizontal: x.btns.count > 1, vertical: false) }
                        }
                    }
                    .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
                }
            } else if let g = d.gone { Gone(words: g, icon: "shippingbox") }
        }
    }
    private func top(_ x: PoolPage.One, _ past: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 9) { StateTag(mark: x.tag, white: x.tag.k.isEmpty); Text(x.wait).font(.note).foregroundStyle(Color.ink3) }
            Text(x.name).font(.ming(27, .title)).lineLimit(3).fixedSize(horizontal: false, vertical: true).headline(past).padding(.top, 12)
            HStack(alignment: .lastTextBaseline, spacing: 18) {
                (Text(x.n).font(.fat(50, .largeTitle)) + Text(x.unit).font(.fat(25))).contentTransition(.numericText(value: Double(x.pct))).fixedSize()
                Spacer(minLength: 0)
                ForEach(x.facts, id: \.k) { f in VStack(alignment: .leading, spacing: 2) { Text(f.k).foregroundStyle(Color.ink3); Text(f.v).fontWeight(.bold) }.font(.note).fixedSize().accessibilityElement(children: .combine) }
            }
            .padding(.top, 10)
            if !x.direct { Bar(pct: x.pct, height: 10, back: .white.opacity(0.7)).padding(.top, 14) }
            if !x.from.isEmpty || !x.code.isEmpty { VStack(alignment: .leading, spacing: 6) { note("truck.box", x.from); note("eye", x.code) }.padding(.top, 16) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    @ViewBuilder private func note(_ icon: String, _ text: String) -> some View {
        if !text.isEmpty { HStack(alignment: .firstTextBaseline, spacing: 8) { Image(systemName: icon).font(.system(size: 13, weight: .semibold)).frame(width: 18); Text(text).lineSpacing(3).fixedSize(horizontal: false, vertical: true) }.font(.note).accessibilityElement(children: .combine) }
    }
    private func item(_ i: PoolPage.Item) -> some View {
        HStack(spacing: 14) {
            Thumb(shot: i.shot, side: 56)
            VStack(alignment: .leading, spacing: 3) { Text(i.name).font(.subheadline.weight(.bold)).lineLimit(2); if !i.jan.isEmpty { Text(i.jan).font(.note).monospacedDigit().foregroundStyle(Color.ink2).textSelection(.enabled) } }.frame(maxWidth: .infinity, alignment: .leading)
            (Text(i.n).font(.fat(23)) + Text(" 件").font(.note.weight(.semibold))).fixedSize()
        }
        .padding(.vertical, 13).accessibilityElement(children: .combine)
    }
    private func who(_ o: PoolPage.Who, _ no: Int) -> some View {
        Button { shell.go("order", ["id": .str(o.id)]) } label: {
            HStack(spacing: 14) { Num(n: no, size: 30); VStack(alignment: .leading, spacing: 2) { Text(o.name).font(.subheadline.weight(.bold)); Text(o.text).font(.note).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading); Spacer(minLength: 0); Chev() }.padding(.vertical, 13).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
}

// MARK: 寄貨

struct ShipPage: Decodable, Equatable {
    struct Row: Decodable, Equatable, Identifiable { var id: String, name: String, text: String, pics: [Shot], more: Int, word: String; var press: Press? }
    struct Group: Decodable, Equatable, Identifiable { var id: String, title: String, n: Int, rows: [Row] }
    struct Bulk: Decodable, Equatable { var head: String, text: String, copy: String, paste: String, sheet: String, said: String; var press: Press? }
    var title: String, say: String, parts: [Group]
    var none: Words?
    var bulk: Bulk?
}
struct ShipBox: OfficePage { var on: OfficeOn; var d: ShipPage? }

/// 東西到齊的一張一列，按「寄出」；也可以整批複製去賣貨便建單，拿到代碼再整批貼回來
struct ShipView: View {
    let at: String                               // hold＝直接帶到「先等等」
    @State private var jump: String?
    @State private var landed = false
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    var body: some View {
        OfficeLoad("ship") { (p: ShipBox, d: ShipPage) in
            Framed(title: d.title, page: "cover", jump: $jump, jumpAt: .top) { past in
                Text(d.title).font(.ming(35, .largeTitle)).headline(past)
                Text(d.say).font(.subheadline).lineSpacing(3).contentTransition(.opacity).padding(.top, 4)
            } rest: {
                MissBox(text: p.on.miss)
                if let n = d.none { NoneBox(words: n) }
                ForEach(d.parts) { g in
                    VStack(alignment: .leading, spacing: 14) {
                        HeadRow(title: g.title, n: g.n)
                        if g.id == "ready", let b = d.bulk { bulk(b) }
                        VStack(spacing: 0) { ForEach(g.rows) { r in row(r).overlay(alignment: .top) { Hair() }.transition(.asymmetric(insertion: .opacity, removal: .offset(x: 24).combined(with: .opacity))) }; Hair() }
                    }
                    .id(g.id)
                }
            }
            .task { if !at.isEmpty, !landed { landed = true; try? await Task.sleep(for: .milliseconds(420)); jump = at } }
        }
    }
    private func bulk(_ b: ShipPage.Bulk) -> some View {
        Box {
            VStack(alignment: .leading, spacing: 14) {
                (Text(b.head).bold() + Text(b.text)).font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) { Button { copy(b.sheet, shell, say: b.said) } label: { Label(b.copy, systemImage: "doc.on.doc") }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)); Button(b.paste) { desk.press(b.press, shell) }.buttonStyle(ZoButton(kind: .soft, wide: true, back: .paper)) }
            }
        }
    }
    private func row(_ r: ShipPage.Row) -> some View {
        HStack(spacing: 14) {
            Button { shell.go("order", ["id": .str(r.id)]) } label: {
                VStack(alignment: .leading, spacing: 3) { Text(r.name).font(.ming(17.5, .headline)).lineLimit(1); Text(r.text).font(.note).foregroundStyle(Color.ink2); ThumbRow(pics: r.pics, more: r.more).padding(.top, 6) }
                    .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
            if r.word.isEmpty { Chev() } else { Button(r.word) { desk.press(r.press, shell) }.buttonStyle(.soft).fixedSize().accessibilityLabel("\(r.name)的，\(r.word)") }
        }
        .padding(.vertical, 16)
    }
}
