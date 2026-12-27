import SwiftUI

/// 一張訂單：現在走到哪 → 要付款／要選寄法／要補運費 → 每一組的進度 → 買了什麼 → 進度紀錄 → 取貨、問我們、取消
struct OrderView: View {
    let id: String
    var body: some View {
        Load("order", ["id": .str(id)]) { (m: Maybe<Order>) in if let o = m.it { OrderBody(o: o) } else { NoOrder(text: m.gone ?? "") } }
            .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
}
private struct OrderBody: View {
    let o: Order
    @Environment(Shell.self) private var shell
    @State private var line: Ask?
    @State private var fee = false
    @State private var sure = false
    @State private var busy = ""
    private struct Said: Decodable { var text: String }

    var body: some View {
        Framed(title: "訂單進度", page: o.pg) { past in
            HStack(spacing: 10) { Text(o.line).plain(13, .medium).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading); OrderNo(id: o.id) }
            Clean(o.head.joined()).ming(30, .largeTitle).lineSpacing(3).minimumScaleFactor(0.7).fixedSize(horizontal: false, vertical: true).headline(past)
            if let e = o.eta { Clean(e).ming(20).fixedSize(horizontal: false, vertical: true).padding(.top, 10) }
            Clean(o.next).plain(15, .medium).lineSpacing(5).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 10)
            if let s = o.seal { HStack(spacing: 12) { MiniRow(minis: o.thumbs, side: 52, most: 3, fill: o.off ? .shelf : .paper.opacity(0.55)); Spacer(minLength: 0); Stamp(text: s, size: 23) }.padding(.top, 14).padding(.trailing, 6) }
            if let s = o.steps { Stations(steps: s).padding(.top, 20) }
            if let t = o.track { track(t).padding(.top, 20) }
        } rest: {
            if let p = o.pay { PayBox(id: o.id, pay: p) }
            if let a = o.ask { ways(a) }
            if let f = o.fee { feeBox(f) }
            if let p = o.parts { Part(title: p.title, sub: p.sub) { VStack(spacing: 12) { ForEach(p.groups) { BatchCard(g: $0) } } } }
            else if let s = o.soon {
                Box(pad: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(s.tag).plain(13, .medium).foregroundStyle(Color.ink2)
                        if s.date { Text(s.when).fat(34) } else { Clean(s.when).ming(23).fixedSize(horizontal: false, vertical: true) }
                        Clean(s.why).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .accessibilityElement(children: .combine)
            }
            bought.id("s1")
            log.id("s2")
        }
        .sheet(item: $line) { LineSheet(ask: $0) }
        .sheet(isPresented: $fee) { FeeSheet(id: o.id) }
        .confirmationDialog(o.cancel?.title ?? "", isPresented: $sure, titleVisibility: .visible) {
            Button(o.cancel?.yes ?? "取消訂單", role: .destructive) { Task { if let s = await shell.act("cancel", ["id": .str(o.id)], as: Said.self) { shell.say(s.text, icon: "x") } } }
            Button(o.cancel?.no ?? "先不要", role: .cancel) {}
        } message: { Text(o.cancel?.text ?? "") }
        .environment(\.light, o.pg == "women")          // 跳出來的那幾張也跟著細
    }

    /// 已寄出：取貨單，右邊那一截是複製
    private func track(_ t: Order.Track) -> some View {
        Button { copy(t.no, shell, say: "已複製寄件單號") } label: {
            Ticket(fill: .paper, stub: 84, pad: 16) {
                VStack(alignment: .leading, spacing: 4) { Text("到 7-11 取貨").ming(17, .headline); Text("7-11 賣貨便寄件單號").plain(13, .medium).foregroundStyle(Color.ink2); Text(t.no).font(.slim(21, .title3)).lineLimit(1).minimumScaleFactor(0.7); Clean(t.text).plain(13, .medium).lineSpacing(4).foregroundStyle(Color.ink2) }.multilineTextAlignment(.leading)
            } side: { VStack(spacing: 7) { Image(systemName: "square.on.square").font(.system(size: 19)); Text("複製").plain(14, .bold) } }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("複製寄件單號")
    }
    private func ways(_ a: Order.Ship) -> some View {
        Part(title: "先到的要先寄嗎？", sub: a.text) {
            HStack(spacing: 10) {
                ForEach(a.ways) { w in
                    let on = a.at == w.id
                    Button { pick(w.id, a.at) } label: {
                        VStack(alignment: .leading, spacing: 5) { Text(w.name).ming(18, .headline).padding(.trailing, 24); Price(n: w.n, size: 28); Clean(w.text).plain(13).lineSpacing(4).foregroundStyle(Color.ink2) }
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(15)
                            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
                            .overlay(alignment: .topTrailing) { if busy == w.id { ProgressView().padding(12) } else if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 21)).padding(11).transition(.scale(scale: 0.3).combined(with: .opacity)) } }
                    }
                    .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .fixedSize(horizontal: false, vertical: true).sensoryFeedback(.selection, trigger: a.at)
        }
    }
    private func pick(_ how: String, _ now: String?) {
        guard busy.isEmpty, how != now else { return }
        busy = how
        Task { if let s = await shell.act("ship", ["id": .str(o.id), "how": .str(how)], as: Said.self) { shell.say(s.text) }; busy = "" }
    }
    private func feeBox(_ f: Order.Fee) -> some View {
        Box(fill: shell.theme["lemon"].soft, pad: 18) {
            VStack(alignment: .leading, spacing: 8) {
                Clean(f.title).ming(20).fixedSize(horizontal: false, vertical: true)
                if let n = f.total { Price(n: n, size: 38) }
                if let t = f.text { Clean(t).plain(15).lineSpacing(5).fixedSize(horizontal: false, vertical: true) }
                if let act = f.act, let go = f.go {
                    Button(go) {
                        switch act {
                        case "pay", "see": shell.go("order", ["id": .str(f.id ?? "")])
                        case "line": line = Ask(title: "問運費", lead: "我們秤好重量會回你金額和怎麼付。", message: f.ask ?? "", zone: o.zone)
                        default: fee = true
                        }
                    }
                    .buttonStyle(ZoButton(kind: f.main ? .ink : act == "line" ? .line : .ghost, tall: f.main, wide: f.main || act == "line")).padding(.top, 6)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var bought: some View {
        Part(title: "買了什麼", side: "\(o.lines.count) 樣") {
            VStack(spacing: 0) {
                ForEach(o.lines) { l in
                    let row = HStack(spacing: 14) {
                        MiniTile(mini: l.thumb, side: 64)
                        VStack(alignment: .leading, spacing: 1) { Clean(l.name).plain(14, .semibold).lineLimit(2); ForEach(l.text, id: \.self) { Clean($0).plain(13, .medium).foregroundStyle(Color.ink2) } }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        Text(nt(l.n)).fat(20).lineLimit(1)
                    }.padding(.vertical, 12).contentShape(Rectangle())
                    Group { if let id = l.id, let to = l.route { Button { shell.go(to, ["id": .str(id)]) } label: { row }.buttonStyle(.card).accessibilityHint("看這個商品") } else { row } }.accessibilityElement(children: .combine)
                    Hair()
                }
                VStack(spacing: 0) { ForEach(Array(o.money.enumerated()), id: \.offset) { _, m in KV(k: m.first ?? "", v: m.last ?? "") } }.padding(.vertical, 10)
                Hair()
                TotalRow(note: o.noShip, n: o.total).padding(.top, 16)
                if let d = o.due { NoteBox(text: d, icon: "truck.box", bold: false).padding(.top, 14) }
            }
        }
    }

    private var log: some View {
        Part(title: "進度紀錄") {
            VStack(spacing: 0) { ForEach(Array(o.log.enumerated()), id: \.offset) { i, s in TrailRow(label: s.label, note: s.note, at: s.at, state: s.state, last: i == o.log.count - 1, page: "sky") } }
            VStack(spacing: 0) {
                if let p = o.pickup { IconRow(icon: "storefront", title: p.title, text: p.text) }
                IconRow(icon: "message.fill", title: "有問題？用 LINE 問我們", text: o.help, fill: .line) { line = Ask(title: "問這張訂單", lead: "訂單編號已經幫你寫好，想問什麼接著打就好。", message: "訂單 \(o.id)，", zone: o.zone) }
                Hair()
            }
            .padding(.top, 14)
            if o.cancel != nil {
                Button {
                    struct Why: Decodable { var why: String? }
                    Task { if let w = await shell.act("cancelWhy", ["id": .str(o.id)], as: Why.self) { if let no = w.why { shell.say(no, icon: "alert") } else { sure = true } } }
                } label: { Text("取消這張訂單").plain(15, .bold).underline().foregroundStyle(Color.stamp).frame(maxWidth: .infinity, minHeight: 48).contentShape(Rectangle()) }.buttonStyle(.card)
            }
        }
    }
}

/// 付運費：照 LINE 通知的金額填 → 選怎麼付 → 打勾 → 開一張運費單
struct FeeSheet: View {
    let id: String
    var body: some View { Load("fee", ["id": .str(id)]) { (m: Maybe<FeeForm>) in if let f = m.it { FeeBody(id: id, f: f) } else { Sheet(title: "付運費") { Text(m.gone ?? "").plain(17).lineSpacing(5) } } } }
}
private struct FeeBody: View {
    let id: String, f: FeeForm
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var amount = ""
    @State private var way = "bank"
    @State private var agreed = false
    @State private var missed = false
    @State private var why: String?
    @State private var busy = false
    var body: some View {
        Sheet(title: "付運費", stay: busy || amount != f.amount) {
            if let n = f.note { NoteBox(text: n, bold: false) }
            FieldBox(label: "運費金額（元）", place: "例如 460", text: Binding(get: { amount }, set: { amount = String($0.filter(\.isNumber).prefix(5)); why = nil }), hint: f.hint, bad: why, max: 5, keys: .numberPad)
            HStack(spacing: 10) { Choice(title: "銀行轉帳", text: nil, on: way == "bank") { way = "bank" }; Choice(title: "LINE Pay", text: nil, on: way == "linepay") { way = "linepay" } }.fixedSize(horizontal: false, vertical: true)
            VStack(alignment: .leading, spacing: 8) { ForEach(f.rules, id: \.self) { t in HStack(alignment: .firstTextBaseline, spacing: 9) { Circle().fill(Color.ink).frame(width: 4, height: 4).offset(y: -3); Clean(t).plain(13).lineSpacing(4).fixedSize(horizontal: false, vertical: true) } } }
            Agree(text: f.agree, on: $agreed, miss: missed)
            Button { send() } label: { if busy { ProgressView().tint(.white) } else { Text(f.go) } }.buttonStyle(.inkTall).disabled(busy)
        }
        .onAppear { if amount.isEmpty { amount = f.amount } }
    }
    private struct Out: Decodable { var id: String?, reload: String? }
    private func send() {
        guard !busy else { return }
        if !agreed { missed = true; return }
        busy = true
        Task {
            let r = await shell.attempt("sendFee", ["id": .str(id), "amount": .str(amount), "pay": .str(way)], as: Out.self)
            busy = false
            if let new = r.ok?.id { dismiss(); shell.go("order", ["id": .str(new)]) } else { if r.ok?.reload != nil { agreed = false; missed = true }; withAnimation(.slap) { why = r.ok?.reload ?? r.why } }
        }
    }
}
