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
    private var light: Bool { o.pg == "women" }

    var body: some View {
        Framed(title: "訂單進度", page: o.pg) { past in
            HStack(spacing: 10) { Text(o.line).leaded(13, 18.85).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading); OrderNo(id: o.id) }
            Huge(text: bare(o.head.joined()), size: 30).headline(past).padding(.top, 4)
            if let e = o.eta { Word17(text: e, size: 20, tall: 27).fixedSize(horizontal: false, vertical: true).padding(.top, 12) }
            Clean(o.next).leaded(15, 24).foregroundStyle(Color.ink3).fixedSize(horizontal: false, vertical: true).padding(.top, 12)
            if let s = o.seal { HStack(spacing: 12) { MiniRow(minis: o.thumbs, side: 52, most: 3, fill: o.off ? .shelf : .paper.opacity(0.55), room: Room.wide - 150); Spacer(minLength: 0); Stamp(text: s, size: 23, side: 12, low: 6, rim: 3) }.padding(.top, 16) }
            if let s = o.steps { Stations(steps: s).padding(.top, 22) }
            if let t = o.track { track(t).padding(.top, 22) }
        } rest: {
            if let p = o.pay { PayBox(id: o.id, pay: p) }
            if let a = o.ask { ways(a) }
            if let f = o.fee { feeBox(f) }
            if let p = o.parts { Part(title: p.title, sub: p.sub) { VStack(spacing: 12) { ForEach(p.groups) { BatchCard(g: $0) } } } }
            else if let s = o.soon {
                Box(pad: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(s.tag).remark()
                        if s.date { Text(s.when).leaded(light ? .play : .fat, 34, 34) } else { Word17(text: s.when, size: 23, tall: 29.9).fixedSize(horizontal: false, vertical: true) }
                        Clean(s.why).remark().fixedSize(horizontal: false, vertical: true)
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
        .environment(\.light, light)          // 跳出來的那幾張也跟著細
    }

    /// 已寄出：取貨單，右邊那一截是複製
    private func track(_ t: Order.Track) -> some View {
        Button { copy(t.no, shell, say: "已複製寄件單號") } label: {
            Ticket(fill: .paper, stub: 84, pad: 16) {
                VStack(alignment: .leading, spacing: 6) { Word17(text: "到 7-11 取貨"); Text("7-11 賣貨便寄件單號").leaded(13, 18.85); Text(t.no).font(.slim(21, .title3)).tracking(0.2).lineLimit(1).minimumScaleFactor(0.7).frame(minHeight: 27); Clean(t.text).leaded(13, 18.85).fixedSize(horizontal: false, vertical: true) }.multilineTextAlignment(.leading)
            } side: { VStack(spacing: 3) { Image(systemName: "square.on.square").font(.system(size: 18)).frame(width: 24, height: 24); Word17(text: "複製") } }
        }
        .buttonStyle(.card).accessibilityElement(children: .combine).accessibilityHint("複製寄件單號")
    }
    private func ways(_ a: Order.Ship) -> some View {
        Part(title: "先到的要先寄嗎？") {
            Clean(a.text).leaded(15, 24).fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                ForEach(a.ways) { w in
                    let on = a.at == w.id
                    Button { pick(w.id, a.at) } label: {
                        VStack(alignment: .leading, spacing: 9) { Word17(text: w.name, size: 20, tall: 27).padding(.trailing, 24); Price(n: w.n, size: 28); Clean(w.text).remark().fixedSize(horizontal: false, vertical: true) }
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).padding(.horizontal, 14).padding(.vertical, 15)
                            .background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.paper) }
                            .overlay { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).strokeBorder(on ? Color.ink : .hair2, lineWidth: on ? 2 : 1) }
                            .overlay(alignment: .topTrailing) { if busy == w.id { ProgressView().padding(12) } else if on { Image(systemName: "checkmark.circle.fill").font(.system(size: 18)).padding(12).transition(.scale(scale: 0.3).combined(with: .opacity)) } }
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
            VStack(alignment: .leading, spacing: 12) {
                Word17(text: f.title, size: 20, tall: 27).fixedSize(horizontal: false, vertical: true)
                if let n = f.total { Price(n: n, size: 38) }
                if let t = f.text { Clean(t).leaded(15, 24).fixedSize(horizontal: false, vertical: true) }
                if let act = f.act, let go = f.go {
                    Button {
                        switch act {
                        case "pay", "see": shell.go("order", ["id": .str(f.id ?? "")])
                        case "line": line = Ask(title: "問運費", lead: "我們秤好重量會回你金額和怎麼付。", message: f.ask ?? "", zone: o.zone)
                        default: fee = true
                        }
                    } label: { HStack(spacing: 8) { if act == "line" { Image(systemName: "message.fill").imageScale(.medium) }; Text(go) } }
                    .buttonStyle(ZoButton(kind: f.main ? .ink : act == "line" ? .line : .ghost, tall: f.main, wide: f.main || act == "line"))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var bought: some View {
        Part(title: "買了什麼", side: "\(o.lines.count) 樣") {
            VStack(spacing: 0) {
                ForEach(o.lines, id: \.key) { l in
                    let row = HStack(spacing: 14) {
                        MiniTile(mini: l.thumb, side: 64, corner: Round.tile)
                        VStack(alignment: .leading, spacing: 4) { Clean(l.name).leaded(14, 20.3, .semibold).lineLimit(2); ForEach(l.text, id: \.self) { Clean($0).remark() } }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                        Text(nt(l.n)).leaded(light ? .play : .fat, 20, 16).lineLimit(1).fixedSize()
                    }.padding(.top, l.key == o.lines.first?.key ? 0 : 12).padding(.bottom, 12).contentShape(Rectangle())
                    Group { if let id = l.id, let to = l.route { Button { shell.go(to, ["id": .str(id)]) } label: { row }.buttonStyle(.card).accessibilityHint("看這個商品") } else { row } }.accessibilityElement(children: .combine)
                    Hair()
                }
            }
            VStack(spacing: 0) { ForEach(Array(o.money.enumerated()), id: \.offset) { _, m in KV(k: m.first ?? "", v: m.last ?? "") } }
            TotalRow(note: o.noShip, n: o.total).padding(.top, 19).overlay(alignment: .top) { Hair() }
            if let d = o.due { NoteBox(text: d, icon: "truck.box", bold: false) }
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
            .padding(.top, 5)
            if o.cancel != nil {
                Button {
                    struct Why: Decodable { var why: String? }
                    Task { if let w = await shell.act("cancelWhy", ["id": .str(o.id)], as: Why.self) { if let no = w.why { shell.say(no, icon: "alert") } else { sure = true } } }
                } label: { Ruled(text: "取消這張訂單", size: 15).foregroundStyle(Color.stamp).frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle()) }.buttonStyle(.card)
            }
        }
    }
}

/// 付運費：照 LINE 通知的金額填 → 選怎麼付 → 打勾 → 開一張運費單
struct FeeSheet: View {
    let id: String
    var body: some View { Load("fee", ["id": .str(id)]) { (m: Maybe<FeeForm>) in if let f = m.it { FeeBody(id: id, f: f) } else { Sheet(title: "付運費") { Text(m.gone ?? "").leaded(15, 24) } } } }
}
private struct FeeBody: View {
    let id: String, f: FeeForm
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var amount = ""
    @State private var agreed = false
    @State private var missed = false
    @State private var why: String?
    @State private var busy = false
    var body: some View {
        Sheet(title: "付運費", stay: busy || amount != f.amount) {
            if let n = f.note { Clean(n).leaded(15, 24).fixedSize(horizontal: false, vertical: true) }
            FieldBox(label: "運費金額", place: "", text: Binding(get: { amount }, set: { amount = String($0.filter(\.isNumber).prefix(5)); why = nil }), hint: f.hint, bad: why, max: 5, keys: .numberPad, unit: "元")
            PayWay(title: "LINE Pay", text: nil)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(f.rules.enumerated()), id: \.offset) { i, t in
                    if i > 0 { Hair() }
                    Clean(t).leaded(14, 21.7).fixedSize(horizontal: false, vertical: true).padding(.top, i == 0 ? 0 : 9).padding(.bottom, 9)
                }
                Agree(text: f.agree, on: $agreed, miss: missed)
            }
        } foot: {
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
            let r = await shell.attempt("sendFee", ["id": .str(id), "amount": .str(amount)], as: Out.self)
            busy = false
            if let new = r.ok?.id { dismiss(); shell.go("order", ["id": .str(new)]) } else { if r.ok?.reload != nil { agreed = false; missed = true }; withAnimation(.slap) { why = r.ok?.reload ?? r.why } }
        }
    }
}
