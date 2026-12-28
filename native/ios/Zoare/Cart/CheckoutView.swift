import SwiftUI

/// 結帳：這張單的合計 → 取貨門市 → 付款方式 → 注意事項（代購）→ 折抵 → 到貨時間 → 送出
struct CheckoutView: View {
    let line: String, why: String?
    var body: some View {
        Load("checkout", ["line": .str(line)]) { (m: CheckoutPage) in
            if let f = m.form { CheckoutBody(f: f, why: why) } else { Blocked(list: m.blocked ?? []) }
        }
        .background(Color.back).navigationBarTitleDisplayMode(.inline)
    }
}
/// 還不能結帳：說清楚差什麼
private struct Blocked: View {
    let list: [String]
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "結帳", page: "lemon", big: "這張單還不能送出", size: 30) {
            VStack(spacing: 0) { ForEach(list, id: \.self) { t in Clean(t).leaded(15, 24).fixedSize(horizontal: false, vertical: true).padding(.vertical, 11).frame(maxWidth: .infinity, minHeight: 58, alignment: .leading).overlay(alignment: .bottom) { Hair(color: .ink.opacity(0.14)) } } }
                .padding(.top, 1).overlay(alignment: .top) { Hair(color: .ink.opacity(0.14)) }.padding(.top, 16)
            Button("回購物車調整") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ink, tall: true)).padding(.top, 20).padding(.bottom, 6)
        } rest: { EmptyView() }
    }
}

private struct CheckoutBody: View {
    let f: Checkout, why: String?
    @Environment(Shell.self) private var shell
    @State private var vals: [String: String] = [:]
    @State private var bad: [String: String] = [:]
    @State private var good: Set<String> = []
    @State private var useCredit = true
    @State private var note = ""
    @State private var agreed = false
    @State private var missed = false              // 沒打勾就按送出：把那一塊框起來
    @State private var open = false
    @State private var busy = false
    @State private var held = false              // 按下去了，還在檢查欄位：很快連按兩下，只算一下
    @State private var trouble: String?
    @State private var jump: String?
    @State private var no = 0
    @FocusState private var at: String?

    private var cut: Int { useCredit && f.credit?.id != nil ? f.credit?.amt ?? 0 : 0 }
    private var total: Int { f.total - cut }
    private var light: Bool { f.line == "women" }

    var body: some View {
        Paged(title: "結帳", page: f.line, size: 32, jump: $jump) {
            StepBars(at: 2).padding(.top, 16)
            if let t = trouble { troubleBox(t).id("trouble") }
            detail.padding(.top, 16)
        } rest: {
            Part(title: f.ships ? "取貨門市" : "聯絡資料", side: f.ships ? "7-11 賣貨便" : "不用寄送") { VStack(spacing: 16) { ForEach(f.fields) { x in field(x).id(x.id) } } }.id("s1")
            Part(title: "付款方式") { ForEach(f.ways) { w in PayWay(title: w.name, text: w.text) } }
            if let n = f.notes { notes(n).id("notes") }
            if let c = f.credit { credit(c).id("s2") }
            when.id("s3")
        }
        .dock(float: true) { bar.environment(\.light, light) }
        .sensoryFeedback(.error, trigger: no)
        .onAppear { if vals.isEmpty { for x in f.fields { vals[x.id] = x.value; if x.bad == nil { good.insert(x.id) } }; trouble = why } }
        .onChange(of: at) { was, _ in if let was { Task { await tidy(was) } } }
    }

    // MARK: 上面那張單

    private func troubleBox(_ t: String) -> some View {
        HStack(alignment: .top, spacing: 9) {
            Image(systemName: "exclamationmark.triangle").font(.system(size: 15, weight: .medium)).frame(width: 19, height: 19).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) { Clean(t).leaded(12, 18.6).fixedSize(horizontal: false, vertical: true); Button("回購物車調整") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ghost, wide: true)) }
        }
        .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(shell.theme["alt"].soft) }.padding(.top, 16)
    }
    /// 小圖、合計；下面一條可以打開看每一樣
    private var detail: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom, spacing: 10) {
                MiniRow(minis: f.thumbs, side: 52, most: 3, fill: .paper.opacity(0.55), room: Room.wide - 150)
                VStack(alignment: .trailing, spacing: 12) { Text("合計・不含運費").leaded(13, 18.85).foregroundStyle(Color.ink3).lineLimit(1); Price(n: total, size: 38) }.frame(maxWidth: .infinity, alignment: .trailing).accessibilityElement(children: .combine)
            }
            .padding(.bottom, 14)
            Hair(color: .ink.opacity(0.14))
            Button { withAnimation(.glide) { open.toggle() } } label: {
                HStack(spacing: 8) { Text(f.head).leaded(14, 19.6, .semibold).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading); Text("看每一樣").leaded(13, 18.85).foregroundStyle(Color.ink3); Onward().rotationEffect(.degrees(open ? 270 : 90)) }.frame(minHeight: 50).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityValue(open ? "已展開" : "已收合")
            if open {
                VStack(spacing: 0) {
                    ForEach(f.lines) { l in
                        HStack(spacing: 12) {
                            MiniTile(mini: l.thumb, side: 44, fill: .paper.opacity(0.55))
                            VStack(alignment: .leading, spacing: 0) { Clean(l.name).leaded(14, 19.6).lineLimit(1); Clean(l.text).leaded(13, 18.85).foregroundStyle(Color.ink3).lineLimit(2) }.frame(maxWidth: .infinity, alignment: .leading)
                            Text(nt(l.n)).fat(20).lineLimit(1)
                        }
                        .padding(.top, 8).padding(.bottom, l.id == f.lines.last?.id ? 14 : 8).accessibilityElement(children: .combine)
                    }
                }
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
            ForEach(Array(f.money.enumerated()), id: \.offset) { _, m in row(m.first ?? "", m.last ?? "") }
            if cut > 0 { row("購物金折抵", "−\(nt(cut))").transition(.opacity) }
            if f.ships { row("運費", "出貨時才算") }
        }
        .animation(.glide, value: cut)
    }
    private func row(_ k: String, _ v: String) -> some View { HStack(alignment: .firstTextBaseline, spacing: 12) { Text(k).leaded(14, 21.7).foregroundStyle(Color.ink3); Spacer(minLength: 0); Text(v).leaded(14, 21.7, .bold) }.frame(minHeight: 34).accessibilityElement(children: .combine) }

    // MARK: 要填的

    private func field(_ x: Checkout.Field) -> some View {
        FieldBox(label: x.label, place: x.place, text: Binding(get: { vals[x.id] ?? "" }, set: { vals[x.id] = $0; bad[x.id] = nil }), hint: x.hint, bad: bad[x.id], ok: good.contains(x.id), max: x.max,
                 keys: x.id == "phone" ? .phonePad : .default, kind: x.id == "phone" ? .telephoneNumber : x.id == "name" ? .name : nil)
            .focused($at, equals: x.id).submitLabel(.next)
    }
    private struct Tidy: Decodable { var value: String, why: String? }
    /// 離開那一格：排整齊，對不對說一聲。回傳對不對
    @discardableResult private func tidy(_ id: String, loud: Bool = false) async -> Bool {
        guard let t = await shell.act("tidyField", ["id": .str(id), "value": .str(vals[id] ?? "")], as: Tidy.self) else { return false }
        if t.why == nil { vals[id] = t.value; bad[id] = nil; good.insert(id) } else { good.remove(id); if loud || !(vals[id] ?? "").isEmpty { bad[id] = t.why } }
        return t.why == nil
    }

    // MARK: 注意事項、折抵、到貨

    private func notes(_ n: Checkout.Notes) -> some View {
        Part(title: "下單前先看") {
            if let many = n.many { Clean(many).leaded(15, 24).fixedSize(horizontal: false, vertical: true) }
            ForEach(Array(n.list.enumerated()), id: \.offset) { _, r in
                VStack(alignment: .leading, spacing: 0) {
                    Word17(text: r.name).fixedSize(horizontal: false, vertical: true).padding(.bottom, 8)
                    ForEach(Array(r.rules.enumerated()), id: \.offset) { i, t in
                        Hair()
                        Clean(t).leaded(14, 21.7).fixedSize(horizontal: false, vertical: true).padding(.top, 9).padding(.bottom, i == r.rules.count - 1 ? 0 : 9)
                    }
                }
                .padding(18).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(Color.shelf) }
            }
            Agree(text: "我看過了，同意以上注意事項", on: $agreed, miss: missed)
        }
    }
    private func credit(_ c: Checkout.Credit) -> some View {
        Part(title: "折抵") {
            if c.id != nil {
                VStack(spacing: 8) { Choice(title: c.title ?? "", text: c.text, on: useCredit, soft: true) { useCredit = true }; Choice(title: "這次先不用", text: nil, on: !useCredit) { useCredit = false } }
            } else { Clean(c.text).leaded(15, 24).fixedSize(horizontal: false, vertical: true) }
            if let k = f.coupon {
                HStack(spacing: 12) { coupon(k.dom, "國內"); coupon(k.intl, "國際") }
                Clean(k.text).remark().fixedSize(horizontal: false, vertical: true)
            }
        }
    }
    private func coupon(_ n: Int, _ name: String) -> some View {
        Ticket(fill: .shelf, stub: 74, pad: 16) { Text("\(n)").leaded(.fat, 27, 21.6).foregroundStyle(n == 0 ? Color.ink2 : .ink) } side: { Text("\(name)\n運費券").leaded(12, 16.8, .semibold).multilineTextAlignment(.center) }
            .accessibilityElement(children: .ignore).accessibilityLabel("\(name)運費券 \(n) 張")
    }
    private var when: some View {
        Part(title: "到貨時間") {
            VStack(spacing: 0) {
                ForEach(Array(f.when.enumerated()), id: \.offset) { i, w in
                    if i > 0 { Hair() }
                    HStack(alignment: .top, spacing: 14) {
                        Group {
                            if let n = w.n { HStack(alignment: .bottom, spacing: 4) { Text(n).leaded(light ? .play : .fat, 28, 25.2).lineLimit(1); Word17(text: "週", size: 14, tall: 14) } }
                            else { Word17(text: w.word ?? "", tall: 23).fixedSize(horizontal: false, vertical: true) }
                        }
                        .frame(width: 78, alignment: .leading)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(w.title).leaded(14, 19.6, .bold).fixedSize(horizontal: false, vertical: true)
                            Clean(w.text).remark().fixedSize(horizontal: false, vertical: true)
                            if let ps = w.pools { Flow(gap: 16, line: 4) { ForEach(ps, id: \.name) { Text("\($0.name)　\($0.pct)%").leaded(13, 18.85, .bold) } }.padding(.top, 4) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .padding(.top, i == 0 ? 0 : 14).padding(.bottom, 14).accessibilityElement(children: .combine)
                }
            }
            Clean(f.whenNote).remark().fixedSize(horizontal: false, vertical: true)
            FieldBox(label: "備註（選填）", place: "有想先說的事可以寫在這裡", text: $note, max: 80).padding(.top, 8)
            Clean(f.last).remark().fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: 送出

    private var bar: some View {
        FloatBar {
            Text("合計・不含運費").leaded(12, 16.8, .semibold).lineLimit(1).minimumScaleFactor(0.8)
            BarSum(n: total)
        } right: {
            Button { send() } label: { if busy { HStack(spacing: 9) { ProgressView().tint(.white); Text("送出中…") } } else { Text("送出訂單") } }.buttonStyle(ZoButton(kind: .ink, tall: true, least: Room.slim ? 140 : 158)).disabled(busy)
        }
    }
    private struct Sent: Decodable { var route: String?, params: Args?, say: String?, icon: String?, reload: String? }
    private func send() {
        guard !busy, !held else { return }
        held = true
        at = nil
        Task {
            defer { held = false }
            var wrong: [String] = []
            for x in f.fields { if await !tidy(x.id, loud: true) { wrong.append(x.id) } }
            if let one = wrong.first { no += 1; shell.say("還有 \(wrong.count) 個欄位要補", icon: "alert"); jump = one; return }
            if f.notes != nil, !agreed { no += 1; missed = true; shell.say("看過注意事項之後打個勾", icon: "alert"); jump = "notes"; return }
            busy = true
            trouble = nil
            let r = await shell.attempt("sendOrder", ["line": .str(f.line), "credit": cut > 0 ? .str(f.credit?.id ?? "") : .null, "note": .str(note), "name": .str(vals["name"] ?? ""), "phone": .str(vals["phone"] ?? ""), "store": .str(vals["store"] ?? "")], as: Sent.self)
            busy = false
            if let go = r.ok?.route { if let s = r.ok?.say { shell.say(s, icon: r.ok?.icon ?? "check") }; shell.swap(Route(go, r.ok?.params ?? [:])); return }
            no += 1
            if let again = r.ok?.reload { shell.swap(Route("checkout", ["line": .str(f.line), "why": .str(again)])); return }
            withAnimation(.glide) { trouble = r.why ?? "訂單沒有送出去，請再按一次。" }
            jump = "trouble"
        }
    }
}

/// 打勾同意。沒打勾就按下一步：那一格變成黃的、框紅
struct Agree: View {
    let text: String
    @Binding var on: Bool
    var miss = false
    @Environment(Shell.self) private var shell
    private var tick: RoundedRectangle { RoundedRectangle(cornerRadius: 9, style: .continuous) }
    var body: some View {
        let lost = miss && !on
        Button { on.toggle() } label: {
            HStack(spacing: 12) {
                tick.fill(on ? Color.ink : lost ? shell.theme["lemon"].vivid : .paper).overlay { tick.strokeBorder(lost ? Color.stamp : .ink, lineWidth: lost ? 2 : 1.5) }
                    .overlay { if on { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(Color.paper).transition(.scale(scale: 0.3).combined(with: .opacity)) } }.frame(width: 28, height: 28)
                Text(text).leaded(14, 19.6, .semibold).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(minHeight: 52).contentShape(Rectangle())
        }
        .buttonStyle(.card).animation(.slap, value: on).animation(.slap, value: miss).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
}
