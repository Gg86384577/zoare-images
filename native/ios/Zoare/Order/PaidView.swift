import SwiftUI

/// 下單完成：收到了 → 怎麼付款 → 回報後五碼。對到帳之後這一頁自己往前走
struct PaidView: View {
    let id: String, notice: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("paid", ["id": .str(id)]) { (m: Maybe<Paid>) in
            if let p = m.it { PaidBody(p: p, notice: notice) } else { NoOrder(text: m.gone ?? "") }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline).navigationBarBackButtonHidden()
        .toolbar { ToolbarItem(placement: .topBarLeading) { Button { shell.back() } label: { Image(systemName: "xmark") }.accessibilityLabel("關閉，回購物車") } }
    }
}
private struct PaidBody: View {
    let p: Paid, notice: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "下單完成", page: "cover", big: p.title) {
            Text(p.text).font(.subheadline).padding(.top, 8).contentTransition(.opacity)
            if !notice.isEmpty { Label(notice, systemImage: "exclamationmark.triangle.fill").font(.note.weight(.semibold)).padding(13).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(shell.theme["lemon"].soft) }.padding(.top, 12) }
            StepBars(at: p.step).padding(.top, 20).id(p.step)
            Ticket(fill: .paper, stub: 108) {
                VStack(alignment: .leading, spacing: 9) {
                    MiniRow(minis: p.thumbs, side: 46, most: 3)
                    Text(p.stub).font(.note).foregroundStyle(Color.ink2)
                    VStack(alignment: .leading, spacing: 1) { Text(p.label).font(.note.weight(.semibold)); Price(n: p.total, size: 37).minimumScaleFactor(0.7).lineLimit(1) }.accessibilityElement(children: .combine)
                    OrderNo(id: p.id)
                }
            } side: { Stamp(text: p.seal, size: 19, color: .stamp, turn: -8).id(p.seal) }
            .padding(.top, 20)
        } rest: {
            if let pay = p.pay { PayBox(id: p.id, pay: pay).id("s1").transition(.move(edge: .bottom).combined(with: .opacity)) }
            if let a = p.after { after(a).transition(.move(edge: .bottom).combined(with: .opacity)) }
            HStack(spacing: 10) {
                Button("看訂單") { shell.swap(Route("order", ["id": .str(p.id)])) }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                Button("繼續逛") { shell.back(); shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
            }
        }
        .sensoryFeedback(.success, trigger: p.at)
    }
    @ViewBuilder private func after(_ a: Paid.After) -> some View {
        if let s = a.say { Label(s, systemImage: "checkmark.circle.fill").font(.subheadline.weight(.semibold)).padding(16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["alt"].soft) } }
        else { Part(title: a.title ?? "", sub: a.sub) { ForEach(a.groups) { BatchCard(g: $0) }; if let n = a.note { Text(n).font(.note).foregroundStyle(Color.ink2) } } }
    }
}
/// 找不到這張訂單
struct NoOrder: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "訂單進度", page: "sky", big: "找不到\n這張訂單") {
            Text(text).font(.body).padding(.top, 10)
            Button("看全部訂單") { shell.swap(Route("orders")) }.buttonStyle(.ink).padding(.top, 20)
        } rest: { EmptyView() }
    }
}
