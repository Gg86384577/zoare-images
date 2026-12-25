import SwiftUI

/// 訂單查詢：等你處理的排最上面
struct OrdersView: View {
    let notice: String, left: Bool
    @State var status: String
    var body: some View {
        Load("orders", ["status": .str(status)]) { (m: Orders) in OrdersBody(m: m, notice: notice, left: left) { status = $0 } }
            .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}
private struct OrdersBody: View {
    let m: Orders, notice: String, left: Bool
    let pick: (String) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "訂單查詢", page: "cover") {
            Text(m.title).font(.ming(18, .headline)).padding(.top, 12)
            Text(m.sub).font(.note).padding(.top, 2)
        } rest: {
            VStack(alignment: .leading, spacing: 16) {
                ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(m.filters) { f in Chip(text: "\(f.name) \(f.n)", on: f.id == m.at) { pick(f.id) } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side)
                if !notice.isEmpty { note }
                if let e = m.empty { empty(e) }
                ForEach(m.list) { OrderCard(o: $0).id($0.id).transition(.opacity.combined(with: .scale(scale: 0.97))) }
            }
        }
    }
    private var note: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(notice, systemImage: "exclamationmark.triangle.fill").font(.subheadline.weight(.semibold))
            if left { Button("回購物車再送一次") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ghost)) }
        }
        .padding(15).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) }
    }
    private func empty(_ e: Words) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(e.title).font(.ming(23))
            Text(e.text).font(.body).foregroundStyle(Color.ink2)
            if m.at == "all" { Button("去逛逛") { shell.toTab("browse") }.buttonStyle(.ink).padding(.top, 10) } else { Button("看全部訂單") { pick("all") }.buttonStyle(ZoButton(kind: .ghost)).padding(.top, 10) }
        }
        .padding(.vertical, 24)
    }
}
private struct OrderCard: View {
    let o: Orders.One
    @Environment(Shell.self) private var shell
    private func open() { shell.go("order", ["id": .str(o.id)]) }
    var body: some View {
        VStack(alignment: .leading, spacing: 15) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 15) {
                    HStack { Text(o.label).font(.subheadline.weight(.bold)).padding(.horizontal, 12).padding(.vertical, 7).background { Capsule().fill(shell.theme[o.pg].soft) }; Spacer(minLength: 8); Text(o.say).font(.note).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.8) }
                    HStack(alignment: .center) { MiniRow(minis: o.thumbs, side: 56, most: 3); Spacer(minLength: 8); Price(n: o.total, size: 28).lineLimit(1).minimumScaleFactor(0.7) }
                    if let s = o.mini { MiniSteps(states: s.states, text: s.text) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("看這張訂單")
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    if let t = o.track { Text("寄件單號").font(.note).foregroundStyle(Color.ink2); Text(t).font(.slim(17)).textSelection(.enabled) }
                    else { if let e = o.eta { Text(e).font(.ming(16, .headline)) }; Text(o.text).font(.note).foregroundStyle(Color.ink2) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let t = o.track { Button("複製單號") { copy(t, shell, say: "已複製寄件單號") }.buttonStyle(ZoButton(kind: .ghost)) }
                else { Button(o.act, action: open).buttonStyle(ZoButton(kind: o.first ? .ink : .ghost)) }
            }
        }
        .padding(17).background { RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Color.paper) }.overlay { RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) }
    }
}
