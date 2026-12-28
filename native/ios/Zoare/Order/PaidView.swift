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
        Paged(title: "下單完成", page: p.pg, big: p.title, size: 38) {
            Clean(p.text).leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.top, 16).contentTransition(.opacity)
            if !notice.isEmpty { NoteBox(text: notice, icon: "exclamationmark.triangle", fill: shell.theme["lemon"].soft, bold: false).padding(.top, 16) }
            StepBars(at: p.step).padding(.top, 16).id(p.step)
            Ticket(fill: .paper, stub: 104, edge: EdgeInsets(top: 18, leading: 18, bottom: 12, trailing: 12)) {
                VStack(alignment: .leading, spacing: 0) {
                    MiniRow(minis: p.thumbs, side: 46, most: 3, room: Room.wide - 150)
                    Clean(p.stub).remark().padding(.top, 6)
                    VStack(alignment: .leading, spacing: 4) { Text(p.label).leaded(13, 18.85); Price(n: p.total, size: 38).frame(height: 29, alignment: .bottomLeading) }.padding(.top, 12).accessibilityElement(children: .combine)
                    OrderNo(id: p.id, line: .hair2).padding(.top, 4)
                }
            } side: { Stamp(text: p.seal, size: 19, color: .stamp, turn: -8, side: 7, top: 2, low: 4).id(p.seal) }
            .padding(.top, 18)
        } rest: {
            if let pay = p.pay { PayBox(id: p.id, pay: pay).id("s1").transition(.move(edge: .bottom).combined(with: .opacity)) }
            if let a = p.after { after(a).transition(.move(edge: .bottom).combined(with: .opacity)) }
            HStack(spacing: 8) {
                Button("看訂單") { shell.swap(Route("order", ["id": .str(p.id)])) }.buttonStyle(ZoButton(kind: .ghost, wide: true))
                Button("繼續逛") { shell.back(); shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ghost, wide: true))
            }
        }
        .sensoryFeedback(.success, trigger: p.at)
    }
    @ViewBuilder private func after(_ a: Paid.After) -> some View {
        if let s = a.say { NoteBox(text: s, bold: false) }
        else { Part(title: a.title ?? "", sub: a.sub, gap: 12) { ForEach(a.groups) { BatchCard(g: $0) }; if let n = a.note { Clean(n).remark().fixedSize(horizontal: false, vertical: true) } } }
    }
}
/// 找不到這張訂單
struct NoOrder: View {
    let text: String
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "訂單進度", page: "cover", big: "找不到\n這張訂單", size: 30) {
            Clean(text).leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.top, 16)
            Button("看全部訂單") { shell.swap(Route("orders")) }.buttonStyle(ZoButton(kind: .ink, tall: true)).padding(.top, 16).padding(.bottom, 6)
        } rest: { EmptyView() }
    }
}
