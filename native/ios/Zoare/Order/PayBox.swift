import SwiftUI

/// 怎麼付款、填後五碼回報；回報過了是「核對中」，對到帳是一句話
struct PayBox: View {
    let id: String, pay: Pay
    @Environment(Shell.self) private var shell
    @Environment(\.openURL) private var openURL
    @Environment(\.light) private var light
    @State private var five = ""
    @State private var why: String?
    @State private var busy = false
    @State private var turn = false
    @State private var line: Ask?
    var body: some View { which.drafting(!five.isEmpty && !["check", "paid"].contains(pay.state)) }
    @ViewBuilder private var which: some View {
        switch pay.state {
        case "check": checking
        case "paid": NoteBox(text: "已確認收款 \(nt(pay.total))\(pay.five.map { "（後五碼 \($0)）" } ?? "")。", icon: "checkmark", bold: false)
        default: asking
        }
    }

    private var checking: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(pay.title ?? "").topic().accessibilityAddTraits(.isHeader)
            Capsule().fill(Color.track).frame(height: 8).overlay { GeometryReader { g in Capsule().fill(Color.ink).frame(width: g.size.width * 0.4).offset(x: turn ? g.size.width * 0.6 : 0) } }
                .onAppear { withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { turn = true } }.accessibilityLabel("核對中")
            HStack(spacing: 40) { if let f = pay.five { pair("後五碼", f) }; pair("金額", nt(pay.total)) }
            if let t = pay.text { Clean(t).remark().fixedSize(horizontal: false, vertical: true) }
            if pay.line {
                Button { line = Ask(title: "用 LINE 傳截圖", lead: "把付款截圖傳給我們，對帳會快一點。", message: "訂單 \(id)，付款截圖：", zone: "") } label: { HStack(spacing: 8) { Image(systemName: "message.fill").imageScale(.medium); Text("打開 LINE 傳截圖") } }
                    .buttonStyle(ZoButton(kind: .line, wide: true)).sheet(item: $line) { LineSheet(ask: $0) }
            }
        }
    }
    private func pair(_ k: String, _ v: String) -> some View { VStack(alignment: .leading, spacing: 7) { Text(k).remark(); Text(v).leaded(light ? .play : .fat, 26, 20.8) }.accessibilityElement(children: .combine) }

    private var asking: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 8) { Text(pay.title ?? "").topic().accessibilityAddTraits(.isHeader).frame(maxWidth: .infinity, alignment: .leading); if !pay.live { Slip(text: "示範資料") } }
            amount
            if !pay.rows.isEmpty { VStack(spacing: 0) { ForEach(Array(pay.rows.enumerated()), id: \.offset) { _, r in bank(r) } } }
            if let t = pay.text { NoteBox(text: t, bold: false) }
            Dashes(across: true).stroke(Color.hair2, style: StrokeStyle(lineWidth: 1, dash: [4, 3])).frame(height: 1).padding(.vertical, 4)
            VStack(alignment: .leading, spacing: 6) {
                Text(pay.label ?? "").leaded(14, 19.6, .bold).accessibilityHidden(true)
                FiveBox(text: $five, bad: why != nil)
                if let why { Wrong(why) } else if let h = pay.hint { Clean(h).remark().fixedSize(horizontal: false, vertical: true) }
            }
            .onChange(of: five) { why = nil }
            Button { report() } label: { if busy { ProgressView().tint(.white) } else { Text(pay.go ?? "回報付款") } }.buttonStyle(.inkTall).disabled(busy)
        }
    }
    /// 要付多少：數字最大，旁邊可以複製
    private var amount: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("要付的金額").remark()
            HStack(spacing: 8) { Price(n: pay.total, size: 38).padding(.top, 7).frame(maxWidth: .infinity, alignment: .leading); CopyButton(name: "金額", text: String(pay.total)) }
        }
        .padding(18).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
    }
    /// 付款資料的一行：付款連結是一顆按鈕；以前選轉帳的單，帳號最大、可以複製
    private func bank(_ r: Pay.Row) -> some View {
        Group {
            if let h = r.href.flatMap(URL.init(string:)) {
                VStack(alignment: .leading, spacing: 6) { if !r.k.isEmpty { key(r.k) }; Button("打開付款頁") { openURL(h) }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }.padding(.top, 8).padding(.bottom, 15)
            } else if let c = r.copy {
                VStack(alignment: .leading, spacing: 0) {
                    key(r.k)
                    HStack(spacing: 8) { Text(r.v).font(.slim(21, .title3)).tracking(0.2).lineLimit(1).minimumScaleFactor(0.6).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading); CopyButton(name: r.k, text: c) }
                }
                .padding(.top, 4).padding(.bottom, 13)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: 12) { if !r.k.isEmpty { key(r.k).frame(minWidth: 52, alignment: .leading) }; Text(r.v).leaded(14, 21.7, .semibold).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }.padding(.vertical, 4).frame(minHeight: 42)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).overlay(alignment: .bottom) { Hair() }
    }
    private func key(_ k: String) -> some View { Text(k).leaded(14, 21.7).foregroundStyle(Color.ink2) }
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
        Button { hit += 1; copy(text, shell, say: "已複製\(name)") } label: { Text("複製").leaded(13, 15.6, .bold).lineLimit(1).padding(.horizontal, 14).frame(minWidth: 60, minHeight: 44).background { RoundedRectangle(cornerRadius: Round.button, style: .continuous).fill(back) }.overlay { RoundedRectangle(cornerRadius: Round.button, style: .continuous).strokeBorder(Color.hair2, lineWidth: 1) } }
            .buttonStyle(.card).accessibilityLabel("複製\(name)").sensoryFeedback(.success, trigger: hit)
    }
}
/// 訂單編號：點一下複製。line＝字下面那條細線（放在有顏色的紙上要深一點）
struct OrderNo: View {
    let id: String
    var line = Color.dark
    @Environment(Shell.self) private var shell
    var body: some View {
        Button { copy(id, shell, say: "已複製訂單編號") } label: {
            HStack(spacing: 6) {
                Text(id).font(.slim(13, .footnote)).lineLimit(1).padding(.vertical, 3).overlay(alignment: .bottom) { Rectangle().fill(line).frame(height: 1) }
                Image(systemName: "square.on.square").font(.system(size: 14)).frame(width: 19, height: 19)
            }
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(.card).accessibilityLabel("複製訂單編號 \(id)")
    }
}

/// 一張訂單裡的一組走到哪：湊單組看幾 %，其他看什麼時候寄
struct BatchCard: View {
    let g: Batch
    @Environment(Shell.self) private var shell
    @Environment(\.light) private var light
    var body: some View {
        VStack(alignment: .leading, spacing: 11) {
            HStack(spacing: 12) {
                Word17(text: g.title).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                if g.num { Text(g.tag).leaded(light ? .play : .fat, 22, 17.6).lineLimit(1).contentTransition(.numericText()) }
                else { Text(g.tag).leaded(12, 14.3, .semibold).lineLimit(1).fixedSize().padding(.horizontal, 7).frame(minHeight: 22).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(Color.paper) } }
            }
            if g.bar { Bar(pct: g.pct, height: 8, least: 4) }
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    if let e = g.eta { Clean(e).leaded(.song, 14, 19.6).fixedSize(horizontal: false, vertical: true).padding(.bottom, 2) }
                    Group { Clean(g.text); if let c = g.count { Text(c) } }.leaded(13, 20.8).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    if let t = g.trk {
                        Button { copy(t, shell, say: "已複製寄件單號") } label: {
                            HStack(spacing: 6) { Text("寄件單號").leaded(12, 16.8, .semibold); Text(t).font(.slim(12)).padding(.vertical, 1).overlay(alignment: .bottom) { Rectangle().frame(height: 1) }; Image(systemName: "square.on.square").font(.system(size: 11)) }
                                .lineLimit(1).minimumScaleFactor(0.8).frame(minHeight: 44).contentShape(Rectangle())
                        }
                        .buttonStyle(.card).padding(.bottom, -10).accessibilityLabel("複製寄件單號 \(t)")
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !g.thumbs.isEmpty { MiniRow(minis: g.thumbs, side: 44, most: 2, fill: .paper) }
            }
        }
        .padding(16).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
    }
}
