import SwiftUI

/// 怎麼付款、填後五碼回報；回報過了是「核對中」，對到帳是一句話
struct PayBox: View {
    let id: String, pay: Pay
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    @State private var five = ""
    @State private var why: String?
    @State private var busy = false
    @State private var turn = false
    @State private var line: Ask?
    var body: some View { which.drafting(!five.isEmpty && !["check", "paid"].contains(pay.state)) }
    @ViewBuilder private var which: some View {
        switch pay.state {
        case "check": checking
        case "paid": DoneBox(text: "已確認收款 \(nt(pay.total))\(pay.five.map { "（後五碼 \($0)）" } ?? "")。")
        default: asking
        }
    }

    private var checking: some View {
        VStack(alignment: .leading, spacing: 14) {
            Clean(pay.title ?? "").ming(23).accessibilityAddTraits(.isHeader)
            Capsule().fill(Color.track).frame(height: 9).overlay { GeometryReader { g in Capsule().fill(Color.ink).frame(width: g.size.width * 0.32).offset(x: turn ? g.size.width * 0.68 : 0) } }
                .onAppear { withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { turn = true } }.accessibilityLabel("核對中")
            HStack(spacing: 34) { if let f = pay.five { pair("後五碼", f) }; pair("金額", nt(pay.total)) }
            if let t = pay.text { Clean(t).plain(13).lineSpacing(4).foregroundStyle(Color.ink2) }
            if pay.line { Button("打開 LINE 傳截圖") { line = Ask(title: "用 LINE 傳截圖", lead: "把匯款截圖傳給我們，對帳會快一點。", message: "訂單 \(id)，匯款截圖：", zone: "") }.buttonStyle(ZoButton(kind: .line, wide: true)).sheet(item: $line) { LineSheet(ask: $0) } }
        }
    }
    private func pair(_ k: String, _ v: String) -> some View { VStack(alignment: .leading, spacing: 2) { Text(k).plain(13).foregroundStyle(Color.ink2); Text(v).fat(25) }.accessibilityElement(children: .combine) }

    private var asking: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 8) { Clean(pay.title ?? "").ming(23).accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity, alignment: .leading); if !pay.live { Text("示範資料").plain(12, .bold).lineLimit(1).padding(.horizontal, 9).padding(.vertical, 5).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(shell.theme["lemon"].soft) } } }
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 4) { Text("要付的金額").plain(13, .medium).foregroundStyle(Color.ink2); Price(n: pay.total, size: 30) }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
                CopyButton(name: "金額", text: String(pay.total))
            }
            .padding(18).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            if !pay.rows.isEmpty { VStack(spacing: 0) { ForEach(Array(pay.rows.enumerated()), id: \.offset) { _, r in bank(r) } } }
            if let t = pay.text { NoteBox(text: t, bold: false) }
            Dashes(across: true).stroke(Color.hair2, style: StrokeStyle(lineWidth: 1.5, dash: [5, 5])).frame(height: 2).padding(.vertical, 6)
            VStack(alignment: .leading, spacing: 9) {
                Text(pay.label ?? "").plain(14, .bold).accessibilityHidden(true)
                FiveBox(text: $five, bad: why != nil)
                if let why { Label(why, systemImage: "exclamationmark.circle.fill").font(.note.weight(.semibold)).foregroundStyle(Color.stamp) } else if let h = pay.hint { Clean(h).plain(13).lineSpacing(4).foregroundStyle(Color.ink2) }
            }
            .onChange(of: five) { why = nil }
            Button { report() } label: { if busy { ProgressView().tint(.white) } else { Text(pay.go ?? "回報匯款") } }.buttonStyle(.inkTall).disabled(busy)
        }
    }
    @ViewBuilder private func bank(_ r: Pay.Row) -> some View {
        Group {
            if let h = r.href.flatMap(URL.init(string:)) { VStack(alignment: .leading, spacing: 8) { if !r.k.isEmpty { Text(r.k).plain(13).foregroundStyle(Color.ink2) }; Button("打開付款頁") { openURL(h) }.buttonStyle(ZoButton(kind: .ghost, wide: true)) } }
            else if let c = r.copy { HStack(spacing: 8) { VStack(alignment: .leading, spacing: 3) { Text(r.k).plain(14).foregroundStyle(Color.ink2); Text(r.v).font(.slim(21, .title3)).lineLimit(1).minimumScaleFactor(0.6).textSelection(.enabled) }.frame(maxWidth: .infinity, alignment: .leading); CopyButton(name: r.k, text: c) } }
            else { HStack(alignment: .firstTextBaseline, spacing: 14) { if !r.k.isEmpty { Text(r.k).plain(14).foregroundStyle(Color.ink2).frame(width: 52, alignment: .leading) }; Text(r.v).plain(14, .semibold); Spacer(minLength: 0) } }
        }
        .padding(.vertical, 11).overlay(alignment: .bottom) { Hair() }
    }
    private struct Said: Decodable { var text: String }
    private func report() {
        guard !busy else { return }
        busy = true
        Task {
            let r = await shell.attempt("pay", ["id": .str(id), "five": .str(five)], as: Said.self)
            busy = false
            // 這一塊自己會變成「正在核對你的付款」，不用再跳提示（會蓋住下面的「看訂單」）；看不到畫面的人用唸的
            if let s = r.ok { AccessibilityNotification.Announcement(s.text).post() } else { withAnimation(.slap) { why = r.why } }
        }
    }
}
struct CopyButton: View {
    let name: String, text: String
    var back = Color.paper
    @Environment(Shell.self) private var shell
    @State private var hit = 0
    var body: some View {
        Button { hit += 1; copy(text, shell, say: "已複製\(name)") } label: { Text("複製").plain(13, .bold).lineLimit(1).padding(.horizontal, 18).frame(minHeight: 44).background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(back) }.overlay { RoundedRectangle(cornerRadius: Round.button, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) } }
            .buttonStyle(.card).accessibilityLabel("複製\(name)").sensoryFeedback(.success, trigger: hit)
    }
}
/// 訂單編號：點一下複製
struct OrderNo: View {
    let id: String
    @Environment(Shell.self) private var shell
    var body: some View { Button { copy(id, shell, say: "已複製訂單編號") } label: { HStack(spacing: 7) { Text(id).font(.slim(14, .footnote)).underline().lineLimit(1); Image(systemName: "square.on.square").font(.system(size: 13)) }.frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("複製訂單編號 \(id)") }
}

/// 一張訂單裡的一組走到哪：湊單組看幾 %，其他看什麼時候寄
struct BatchCard: View {
    let g: Batch
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack(spacing: 8) {
                Clean(g.title).ming(17, .headline).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                if g.num { Text(g.tag).fat(22).lineLimit(1).contentTransition(.numericText()) } else { Text(g.tag).plain(12, .semibold).lineLimit(1).padding(.horizontal, 8).padding(.vertical, 4).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.paper) } }
            }
            if g.bar { Bar(pct: max(4, g.pct), back: .shelf2) }
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    if let e = g.eta { Clean(e).ming(15, .subheadline) }
                    Clean(g.text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    if let c = g.count { Text(c).plain(13, .medium).foregroundStyle(Color.ink2) }
                    if let t = g.trk { Button { copy(t, shell, say: "已複製寄件單號") } label: { HStack(spacing: 5) { Text("寄件單號").plain(13); Text(t).font(.slim(14, .footnote)); Image(systemName: "square.on.square").font(.system(size: 12)) }.lineLimit(1).frame(minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card).accessibilityLabel("複製寄件單號 \(t)") }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !g.thumbs.isEmpty { MiniRow(minis: g.thumbs, side: 44, most: 2, fill: .paper) }
            }
        }
        .padding(17).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
    }
}
