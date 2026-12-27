import SwiftUI

/// 下單完成：收到了 → 怎麼付款 → 回報後五碼。對到帳之後這一頁自己往前走
struct PaidView: View {
    let id: String, notice: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Load("paid", ["id": .str(id)]) { (m: Maybe<Paid>) in
            if let p = m.it { PaidBody(p: p, notice: notice) } else { NoOrder(text: m.gone ?? "") }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline).navigationBarBackButtonHidden()
        .toolbar { ToolbarItem(placement: .topBarLeading) { Button { shell.back() } label: { Image(systemName: "xmark") }.accessibilityLabel("關閉，回購物車") } }
    }
}
private struct PaidBody: View {
    let p: Paid, notice: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "下單完成", page: p.pg, big: p.title) {
            Clean(p.text).plain(15, .medium).lineSpacing(5).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 8).contentTransition(.opacity)
            if !notice.isEmpty { NoteBox(text: notice, icon: "exclamationmark.triangle.fill", fill: shell.theme["lemon"].soft).padding(.top, 12) }
            StepBars(at: p.step).padding(.top, 20).id(p.step)
            Ticket(fill: .paper, stub: 104) {
                VStack(alignment: .leading, spacing: 8) {
                    MiniRow(minis: p.thumbs, side: 46, most: 3)
                    Clean(p.stub).plain(13, .medium).foregroundStyle(Color.ink2)
                    VStack(alignment: .leading, spacing: 1) { Text(p.label).plain(13, .medium); Price(n: p.total, size: 38).minimumScaleFactor(0.7) }.padding(.top, 4).accessibilityElement(children: .combine)
                    OrderNo(id: p.id)
                }
            } side: { Stamp(text: p.seal, size: 19, color: .stamp, turn: -8).id(p.seal) }
            .padding(.top, 18)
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
        if let s = a.say { DoneBox(text: s) }
        else { Part(title: a.title ?? "", sub: a.sub) { ForEach(a.groups) { BatchCard(g: $0) }; if let n = a.note { Clean(n).plain(13).lineSpacing(4).foregroundStyle(Color.ink2) } } }
    }
}
/// 綠色的一句：做好了
struct DoneBox: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 9) { Image(systemName: "checkmark.circle.fill").font(.system(size: 17)).accessibilityHidden(true); Clean(text).plain(15, .semibold).lineSpacing(5).fixedSize(horizontal: false, vertical: true) }
            .padding(15).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["alt"].soft) }
    }
}
/// 找不到這張訂單
struct NoOrder: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "訂單進度", page: "cover", big: "找不到\n這張訂單") {
            Clean(text).plain(15, .medium).lineSpacing(5).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            Button("看全部訂單") { shell.swap(Route("orders")) }.buttonStyle(.ink).padding(.top, 20)
        } rest: { EmptyView() }
    }
}
