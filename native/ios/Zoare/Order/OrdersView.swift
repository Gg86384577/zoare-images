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
        Framed(title: "訂單查詢", page: "alt", under: 0) { past in
            Huge(text: "訂單查詢").headline(past)
            Word17(text: m.title).fixedSize(horizontal: false, vertical: true).padding(.top, 14)
            Clean(m.sub).leaded(13, 18.85).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 2)
        } bar: { sorts } rest: {
            VStack(alignment: .leading, spacing: 14) {
                if !notice.isEmpty { note }
                if let e = m.empty { empty(e) }
                ForEach(m.list) { OrderCard(o: $0).id($0.id).transition(.opacity.combined(with: .scale(scale: 0.97))) }
            }
        }
    }
    /// 全部｜待付款｜處理中｜已完成：剛好排滿一排，往下滑會黏在最上面
    private var sorts: some View {
        Spread(gap: 6) {
            ForEach(m.filters) { f in
                let on = f.id == m.at
                Button { pick(f.id) } label: {
                    HStack(spacing: 5) { Text(f.name).plain(14, on ? .bold : .semibold); Text("\(f.n)").font(.slim(14, .footnote)) }
                        .lineLimit(1).minimumScaleFactor(0.7).padding(.horizontal, 8).frame(maxWidth: .infinity, minHeight: 34)
                        .foregroundStyle(on ? Color.paper : .ink).background { Capsule().fill(on ? Color.ink : .shelf) }
                        .frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.card).accessibilityLabel("\(f.name)，\(f.n) 張").accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .animation(.slap, value: m.at).sensoryFeedback(.selection, trigger: m.at)
    }
    private var note: some View {
        HStack(alignment: .top, spacing: 9) {
            Image(systemName: "exclamationmark.triangle").font(.system(size: 15, weight: .medium)).frame(width: 19, height: 19).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) { Clean(notice).leaded(12, 18.6).fixedSize(horizontal: false, vertical: true); if left { Button("回購物車再送一次") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ghost, wide: true)) } }
        }
        .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["lemon"].soft) }
    }
    private func empty(_ e: Words) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(e.title).topic()
            Clean(e.text).leaded(15, 24).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
            if m.at == "all" { Button("去逛逛") { shell.toTab("browse") }.buttonStyle(ZoButton(kind: .ink, tall: true)) } else { Button("看全部訂單") { pick("all") }.buttonStyle(ZoButton(kind: .ghost)) }
        }
        .padding(.top, 22).padding(.bottom, 24)
    }
}
/// 一排剛好排滿：每一顆照自己的字多寬，剩下的大家平分
private struct Spread: Layout {
    var gap: CGFloat = 6
    private func own(_ v: Subviews) -> [CGSize] { v.map { $0.sizeThatFits(.unspecified) } }
    private func sum(_ s: [CGSize]) -> CGFloat { s.reduce(0) { $0 + $1.width } + gap * CGFloat(max(0, s.count - 1)) }
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let s = own(subviews)
        return CGSize(width: proposal.width ?? sum(s), height: s.map(\.height).max() ?? 0)
    }
    func placeSubviews(in b: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let s = own(subviews), each = (b.width - sum(s)) / CGFloat(max(1, s.count))
        var x = b.minX
        for (i, v) in subviews.enumerated() {
            let w = max(40, s[i].width + each)
            v.place(at: CGPoint(x: x, y: b.minY), anchor: .topLeading, proposal: ProposedViewSize(width: w, height: b.height))
            x += w + gap
        }
    }
}
private struct OrderCard: View {
    let o: Orders.One
    @Environment(Shell.self) private var shell
    private func open() { shell.go("order", ["id": .str(o.id)]) }
    private var off: Bool { o.pg == "paper" }          // 取消了的：標籤也是灰的
    private var paper: RoundedRectangle { RoundedRectangle(cornerRadius: Round.box, style: .continuous) }
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 8) {
                        Text(o.label).leaded(13, 20.15, .bold).lineLimit(1).fixedSize().foregroundStyle(off ? Color.ink2 : .ink).padding(.horizontal, 11).frame(minHeight: 28).background { Capsule().fill(off ? Color.shelf : shell.theme[o.pg].soft) }
                        Text(o.say).remark().lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .trailing)
                    }
                    HStack(spacing: 10) { MiniRow(minis: o.thumbs, side: 56, most: 3, room: Room.wide - 152); Spacer(minLength: 0); Price(n: o.total, size: 28) }
                    if let s = o.mini { MiniSteps(states: s.states, text: s.text) }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("看這張訂單")
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 0) {
                    if let t = o.track { Text("寄件單號").remark(); Text(t).font(.slim(13, .footnote)).foregroundStyle(Color.ink2).lineLimit(1).minimumScaleFactor(0.7).frame(minHeight: 18.85).textSelection(.enabled) }
                    else { if let e = o.eta { Clean(e).leaded(.song, 14, 19.6).fixedSize(horizontal: false, vertical: true).padding(.bottom, 2) }; Clean(o.text).remark().fixedSize(horizontal: false, vertical: true) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let t = o.track { Button("複製寄件單號") { copy(t, shell, say: "已複製寄件單號") }.buttonStyle(ZoButton(kind: .ghost, small: true)).fixedSize() }
                else { Button(o.act, action: open).buttonStyle(ZoButton(kind: o.first ? .ink : .ghost, small: true)).fixedSize() }
            }
        }
        .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 16)
        .background { paper.fill(Color.paper) }.overlay { paper.strokeBorder(Color.hair, lineWidth: 1) }
    }
}
