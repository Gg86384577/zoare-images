import SwiftUI

/// 結帳：這張單的合計 → 取貨門市 → 付款方式 → 注意事項（代購）→ 折抵 → 到貨時間 → 送出
struct CheckoutView: View {
    let line: String, why: String?
    var body: some View {
        Load("checkout", ["line": .str(line)]) { (m: CheckoutPage) in
            if let f = m.form { CheckoutBody(f: f, why: why) } else { Blocked(list: m.blocked ?? []) }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
}
/// 還不能結帳：說清楚差什麼
private struct Blocked: View {
    let list: [String]
    @Environment(Shell.self) private var shell
    var body: some View {
        Paged(title: "結帳", page: "lemon", big: "這張單還不能送出") {
            VStack(alignment: .leading, spacing: 8) { ForEach(list, id: \.self) { Text($0).font(.body) } }.padding(.top, 12)
            Button("回購物車調整") { shell.toTab("cart") }.buttonStyle(.ink).padding(.top, 20)
        } rest: { EmptyView() }
    }
}

private struct CheckoutBody: View {
    let f: Checkout, why: String?
    @Environment(Shell.self) private var shell
    @State private var vals: [String: String] = [:]
    @State private var bad: [String: String] = [:]
    @State private var good: Set<String> = []
    @State private var way = "bank"
    @State private var useCredit = true
    @State private var note = ""
    @State private var agreed = false
    @State private var missed = false              // 沒打勾就按送出：把那一塊框起來
    @State private var open = false
    @State private var busy = false
    @State private var trouble: String?
    @State private var jump: String?
    @State private var no = 0
    @FocusState private var at: String?

    private var cut: Int { useCredit && f.credit?.id != nil ? f.credit?.amt ?? 0 : 0 }
    private var total: Int { f.total - cut }

    var body: some View {
        Paged(title: "結帳", page: "sky", jump: $jump) {
            StepBars(at: 2).padding(.top, 16)
            if let t = trouble { troubleBox(t).id("trouble") }
            detail.padding(.top, 18)
        } rest: {
            Part(title: f.ships ? "取貨門市" : "聯絡資料", side: f.ships ? "7-11 賣貨便" : "不用寄送") { VStack(spacing: 18) { ForEach(f.fields) { x in field(x).id(x.id) } } }.id("s1")
            Part(title: "付款方式") { HStack(spacing: 10) { ForEach(f.ways) { w in Choice(title: w.name, text: w.text, on: way == w.id) { way = w.id } } }.fixedSize(horizontal: false, vertical: true) }
            if let n = f.notes { notes(n).id("notes") }
            if let c = f.credit { credit(c).id("s2") }
            when.id("s3")
        }
        .dock { bar }
        .sensoryFeedback(.error, trigger: no)
        .onAppear { if vals.isEmpty { for x in f.fields { vals[x.id] = x.value; if x.bad == nil { good.insert(x.id) } }; trouble = why } }
        .onChange(of: at) { was, _ in if let was { Task { await tidy(was) } } }
    }

    // MARK: 上面那張單

    private func troubleBox(_ t: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(t, systemImage: "exclamationmark.triangle.fill").font(.subheadline.weight(.semibold))
            Button("回購物車調整") { shell.toTab("cart") }.buttonStyle(ZoButton(kind: .ghost))
        }
        .padding(15).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(shell.theme["lemon"].soft) }.padding(.top, 16)
    }
    private var detail: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                MiniRow(minis: f.thumbs, side: 52, most: 3, fill: .white)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) { Text("合計・不含運費").font(.note); Price(n: total, size: 38).minimumScaleFactor(0.7).lineLimit(1) }.accessibilityElement(children: .combine)
            }
            Button { withAnimation(.glide) { open.toggle() } } label: {
                HStack { Text(f.head).font(.subheadline.weight(.bold)); Spacer(minLength: 8); Text(open ? "收起來" : "看每一樣").font(.note); Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold)).rotationEffect(.degrees(open ? 180 : 0)) }.frame(minHeight: 48).contentShape(Rectangle())
            }
            .buttonStyle(.card).accessibilityValue(open ? "已展開" : "已收合")
            if open {
                VStack(spacing: 10) {
                    ForEach(f.lines) { l in
                        HStack(spacing: 11) { MiniTile(mini: l.thumb, side: 44, fill: .white); VStack(alignment: .leading, spacing: 1) { Text(l.name).font(.subheadline.weight(.semibold)).lineLimit(1); Text(l.text).font(.caption).lineLimit(2) }; Spacer(minLength: 6); Text(nt(l.n)).font(.fat(17)) }.accessibilityElement(children: .combine)
                    }
                }
                .padding(.bottom, 12).transition(.opacity.combined(with: .move(edge: .top)))
            }
            Hair(color: .ink.opacity(0.14)).padding(.bottom, 4)
            ForEach(Array(f.money.enumerated()), id: \.offset) { _, m in row(m.first ?? "", m.last ?? "") }
            if cut > 0 { row("購物金折抵", "−\(nt(cut))").transition(.opacity) }
            if f.ships { row("運費", "出貨時才算") }
        }
        .animation(.glide, value: cut)
    }
    private func row(_ k: String, _ v: String) -> some View { HStack { Text(k); Spacer(); Text(v).fontWeight(.bold) }.font(.subheadline).padding(.vertical, 5).accessibilityElement(children: .combine) }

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
        Part(title: "下單前先看", sub: n.many) {
            ForEach(Array(n.list.enumerated()), id: \.offset) { _, r in
                VStack(alignment: .leading, spacing: 8) {
                    Text(r.name).font(.ming(17, .headline))
                    ForEach(r.rules, id: \.self) { t in HStack(alignment: .firstTextBaseline, spacing: 9) { Circle().fill(Color.ink).frame(width: 4, height: 4).offset(y: -3); Text(t).font(.subheadline) } }
                }
                .padding(16).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.tile, style: .continuous).fill(Color.shelf) }
            }
            Agree(text: "我看過了，同意以上注意事項", on: $agreed, miss: missed)
        }
    }
    private func credit(_ c: Checkout.Credit) -> some View {
        Part(title: "折抵") {
            if c.id != nil {
                VStack(spacing: 10) { Choice(title: c.title ?? "", text: c.text, on: useCredit) { useCredit = true }; Choice(title: "這次先不用", text: nil, on: !useCredit) { useCredit = false } }
            } else { Text(c.text).font(.subheadline) }
            if let k = f.coupon {
                HStack(spacing: 12) { coupon(k.dom, "國內"); coupon(k.intl, "國際") }
                Text(k.text).font(.note).foregroundStyle(Color.ink2)
            }
        }
    }
    private func coupon(_ n: Int, _ name: String) -> some View {
        Ticket(fill: .shelf, stub: 74, pad: 14) { Text("\(n)").font(.fat(29)).foregroundStyle(n == 0 ? Color.ink2 : .ink) } side: { Text("\(name)\n運費券").font(.caption.weight(.semibold)).multilineTextAlignment(.center) }
            .accessibilityElement(children: .ignore).accessibilityLabel("\(name)運費券 \(n) 張")
    }
    private var when: some View {
        Part(title: "到貨時間") {
            ForEach(Array(f.when.enumerated()), id: \.offset) { _, w in
                HStack(alignment: .top, spacing: 14) {
                    Group { if let n = w.n { HStack(alignment: .firstTextBaseline, spacing: 3) { Text(n).font(.fat(28)); Text("週").font(.ming(14)) } } else { Text(w.word ?? "").font(.ming(19)) } }.lineLimit(2).frame(width: 82, alignment: .leading)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(w.title).font(.subheadline.weight(.bold))
                        Text(w.text).font(.note).foregroundStyle(Color.ink2)
                        if let ps = w.pools { Flow(gap: 14) { ForEach(ps, id: \.name) { Text("\($0.name)　\($0.pct)%").font(.note.weight(.bold)) } }.padding(.top, 3) }
                    }
                }
                .accessibilityElement(children: .combine)
            }
            Text(f.whenNote).font(.note).foregroundStyle(Color.ink2)
            FieldBox(label: "備註（選填）", place: "有想先說的事可以寫在這裡", text: $note, max: 80, lines: 2).padding(.top, 10)
            Text(f.last).font(.note).foregroundStyle(Color.ink2)
        }
    }

    // MARK: 送出

    private var bar: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 1) { Text("合計・不含運費").font(.caption.weight(.semibold)).foregroundStyle(Color.ink2); Text(nt(total)).font(.fat(25)).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText(value: Double(total))).animation(.snappy, value: total) }.accessibilityElement(children: .combine)
            Button { send() } label: { if busy { HStack(spacing: 9) { ProgressView().tint(.white); Text("送出中…") } } else { Text("送出訂單") } }.buttonStyle(.inkTall).disabled(busy)
        }
        .padding(.horizontal, Gap.side).padding(.top, 12).padding(.bottom, 8)
    }
    private struct Sent: Decodable { var route: String?, params: Args?, say: String?, icon: String?, reload: String? }
    private func send() {
        guard !busy else { return }
        at = nil
        Task {
            var wrong: [String] = []
            for x in f.fields { if await !tidy(x.id, loud: true) { wrong.append(x.id) } }
            if let one = wrong.first { no += 1; shell.say("還有 \(wrong.count) 個欄位要補", icon: "alert"); jump = one; return }
            if f.notes != nil, !agreed { no += 1; missed = true; shell.say("看過注意事項之後打個勾", icon: "alert"); jump = "notes"; return }
            busy = true
            trouble = nil
            let r = await shell.attempt("sendOrder", ["line": .str(f.line), "pay": .str(way), "credit": cut > 0 ? .str(f.credit?.id ?? "") : .null, "note": .str(note), "name": .str(vals["name"] ?? ""), "phone": .str(vals["phone"] ?? ""), "store": .str(vals["store"] ?? "")], as: Sent.self)
            busy = false
            if let go = r.ok?.route { if let s = r.ok?.say { shell.say(s, icon: r.ok?.icon ?? "check") }; shell.swap(Route(go, r.ok?.params ?? [:])); return }
            no += 1
            if let again = r.ok?.reload { shell.swap(Route("checkout", ["line": .str(f.line), "why": .str(again)])); return }
            withAnimation(.glide) { trouble = r.why ?? "訂單沒有送出去，請再按一次。" }
            jump = "trouble"
        }
    }
}

/// 打勾同意。沒打勾就按下一步：外面多一圈紅色
struct Agree: View {
    let text: String
    @Binding var on: Bool
    var miss = false
    var body: some View {
        Button { on.toggle() } label: {
            HStack(spacing: 12) { Image(systemName: on ? "checkmark.square.fill" : "square").font(.system(size: 25)).contentTransition(.symbolEffect(.replace)); Text(text).font(.subheadline.weight(.bold)); Spacer(minLength: 0) }
                .padding(14).frame(minHeight: 54).contentShape(Rectangle())
                .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(miss && !on ? Color.stamp : on ? .ink : .hair2, lineWidth: (miss && !on) || on ? 2 : 1) }
        }
        .buttonStyle(.card).accessibilityAddTraits(on ? .isSelected : []).sensoryFeedback(.selection, trigger: on)
    }
}
