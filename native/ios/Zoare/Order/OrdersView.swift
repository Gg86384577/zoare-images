import SwiftUI

/// 訂單查詢：等你處理的排最上面
struct OrdersView: View {
    let notice: String, left: Bool
    @State var status: String
    var body: some View {
        Load("orders", ["status": .str(status)]) { (m: Orders) in OrdersBody(m: m, notice: notice, left: left) { status = $0 } }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
}
private struct OrdersBody: View {
    let m: Orders, notice: String, left: Bool
    let pick: (String) -> Void
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "訂單查詢", page: "alt") {
            Clean(m.title).ming(17, .headline).padding(.top, 12)
            Clean(m.sub).plain(13, .medium).foregroundStyle(Color.ink3).padding(.top, 2)
        } rest: {
            VStack(alignment: .leading, spacing: 14) {
                ScrollView(.horizontal) { HStack(spacing: 8) { ForEach(m.filters) { f in Chip(text: "\(f.name) \(f.n)", on: f.id == m.at) { pick(f.id) } } }.padding(.horizontal, Gap.side) }.scrollIndicators(.hidden).padding(.horizontal, -Gap.side)
                if !notice.isEmpty { note }
                if let e = m.empty { empty(e) }
                ForEach(m.list) { OrderCard(o: $0).id($0.id).transition(.opacity.combined(with: .scale(scale: 0.97))) }
            }
        }
    }
    private var note: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) { Image(systemName: "exclamationmark.triangle.fill").font(.system(size: 15, weight: .semibold)).accessibilityHidden(true); Clean(notice).plain(15, .semibold).lineSpacing(5).fixedSize(horizontal: false, vertical: true) }
            if left { Button("回購物車再送一次") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ghost)) }
        }
        .padding(17).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["lemon"].soft) }
    }
    private func empty(_ e: Words) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Clean(e.title).ming(23)
            Clean(e.text).plain(17).lineSpacing(5).foregroundStyle(Color.ink2)
            if m.at == "all" { Button("去逛逛") { shell.toTab("browse") }.buttonStyle(.ink).padding(.top, 10) } else { Button("看全部訂單") { pick("all") }.buttonStyle(ZoButton(kind: .ghost)).padding(.top, 10) }
        }
        .padding(.vertical, 24)
    }
}
private struct OrderCard: View {
    let o: Orders.One
    @Environment(Shell.self) private var shell
    private func open() { shell.go("order", ["id": .str(o.id)]) }
    private var off: Bool { o.pg == "paper" }          // 取消了的：標籤也是灰的
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 8) {
                        Text(o.label).plain(13, .bold).lineLimit(1).foregroundStyle(off ? Color.ink2 : .ink).padding(.horizontal, 11).padding(.vertical, 5).background { Capsule().fill(off ? Color.shelf : shell.theme[o.pg].soft) }
                        Text(o.say).plain(13, .medium).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .trailing)
                    }
                    HStack(spacing: 10) { MiniRow(minis: o.thumbs, side: 52, most: 3); Spacer(minLength: 0); Price(n: o.total, size: 26).minimumScaleFactor(0.7) }
                    if let s = o.mini { MiniSteps(states: s.states, text: s.text) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("看這張訂單")
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 2) {
                    if let t = o.track { Text("寄件單號").plain(13, .medium).foregroundStyle(Color.ink2); Text(t).font(.slim(17, .headline)).lineLimit(1).minimumScaleFactor(0.7).textSelection(.enabled) }
                    else { if let e = o.eta { Clean(e).ming(15, .subheadline) }; Clean(o.text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let t = o.track { Button("複製單號") { copy(t, shell, say: "已複製寄件單號") }.buttonStyle(ZoButton(kind: .ghost)).fixedSize() }
                else { Button(o.act, action: open).buttonStyle(ZoButton(kind: o.first ? .ink : .ghost)).fixedSize() }
            }
        }
        .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 16)
        .background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.paper) }.overlay { RoundedRectangle(cornerRadius: Round.box, style: .continuous).strokeBorder(Color.hair, lineWidth: 1) }
    }
}
