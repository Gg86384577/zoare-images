import SwiftUI

/// 還沒登入的封面：不放品名、不放價錢，登入之後才看得到商品。三種登入：LINE、Apple、Google
struct LoginView: View {
    let why: Opening
    @Environment(Shell.self) private var shell
    @State private var up = false
    @State private var code: Cover.Code?
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.openURL) private var openURL

    /// 封面上的三樣：中間那個大一點，左右各一個，互不壓到
    private static let stars: [(src: String, r: Double, share: CGFloat, dip: CGFloat, turn: Double)] = [("media/cut/p035.webp", 0.827, 0.26, 26, -5), ("media/cut/p016.webp", 0.93, 0.46, 0, 0), ("media/cut/p082.webp", 0.72, 0.24, 30, 6)]

    var body: some View {
        VStack(spacing: 0) {
            cover
            Load("cover", why.cover) { (c: Cover) in foot(c) }.padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 10)
        }
        .background(Color.paper)
        .sheet(item: $code) { CodeSheet(k: $0) }
        .onAppear { withAnimation(still ? nil : .spring(response: 0.75, dampingFraction: 0.66).delay(0.1)) { up = true } }
    }

    private var cover: some View {
        VStack(alignment: .leading, spacing: 22) {
            Logo(width: 118)
            Text("日本 IP 商品批發").font(.ming(41, .largeTitle)).lineLimit(1).minimumScaleFactor(0.5).accessibilityAddTraits(.isHeader)
            GeometryReader { g in
                let room = max(0, (g.size.height - g.size.width * 0.46 / 0.93) / 2) + 8          // 小支的 iPhone 色塊比較矮：兩邊的不要垂到下面的字上
                HStack(alignment: .bottom, spacing: 0) {
                    ForEach(Array(Self.stars.enumerated()), id: \.offset) { i, s in
                        Star(shot: Shot(src: s.src, cut: true, r: s.r, pg: "cover"), width: g.size.width * s.share, dip: min(s.dip, room), turn: s.turn, order: i, up: up)
                        if i < 2 { Spacer(minLength: 0) }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(.horizontal, 22).padding(.top, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background { UnevenRoundedRectangle(bottomLeadingRadius: 34, bottomTrailingRadius: 34, style: .continuous).fill(shell.theme.cover.soft).ignoresSafeArea(edges: .top) }
    }

    private func foot(_ c: Cover) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(c.title).font(.ming(19, .headline))
            Text(c.note).font(.note).foregroundStyle(Color.ink2)
            VStack(spacing: 10) {
                if c.retry.isEmpty { ForEach(c.ways) { w in WayButton(w: w, busy: shell.sign?.way == w.way) { enter(w.way) }.disabled(shell.sign != nil) } }
                else { Button { Task { await shell.open() } } label: { Label(c.retry, systemImage: "arrow.clockwise") }.buttonStyle(.inkTall) }
            }
            .padding(.top, 14)
            if !c.demo.isEmpty { Text(c.demo).font(.tiny).foregroundStyle(Color.ink2).frame(maxWidth: .infinity).padding(.top, 8) }
            ViewThatFits(in: .horizontal) { HStack(spacing: 22) { small(c) }; VStack(spacing: 0) { small(c) } }.frame(maxWidth: .infinity)
        }
    }
    /// 最下面的小字，整行都按得到：「登入就是同意隱私權政策」｜App Store 審查的人用代碼登入。放不下就分兩行
    @ViewBuilder private func small(_ c: Cover) -> some View {
        if let l = c.law, let u = URL(string: l.url) { Button { openURL(u) } label: { tiny(Text(l.agree) + Text(l.name).underline()) }.buttonStyle(.card).accessibilityAddTraits(.isLink) }
        if let k = c.code { Button { code = k } label: { tiny(Text(k.label).underline()) }.buttonStyle(.card) }
    }
    private func tiny(_ t: Text) -> some View { t.font(.tiny).foregroundStyle(Color.ink2).frame(minHeight: 44).contentShape(Rectangle()) }
    /// 正式版去登入（Shared/Door.swift）；示範版按哪一個都直接進去
    private func enter(_ way: String) {
        guard !shell.live else { shell.sign = SignIn(way: way); return }
        Task { await shell.act("demoLogin", ["way": .str(way)]); await shell.open() }
    }
}

/// App Store 審查的人打代碼登入（大腦的 codeIn）。代碼對的話，大腦自己會重新打開、進到裡面
private struct CodeSheet: View {
    let k: Cover.Code
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var why: String?
    @State private var busy = false
    private struct Said: Decodable { var say: String }
    var body: some View {
        Sheet(title: k.title, stay: busy) {
            Text(k.text).font(.note).foregroundStyle(Color.ink2)
            FieldBox(label: k.field, place: "", text: $text, bad: why, max: 60, keys: .asciiCapable, mono: true).submitLabel(.go).onSubmit(enter).disabled(busy)
            Button(action: enter) { if busy { HStack(spacing: 8) { ProgressView().tint(.white); Text(k.busy) } } else { Text(k.yes) } }.buttonStyle(ZoButton(kind: .ink, wide: true)).disabled(busy || text.isEmpty)
        }
        .interactiveDismissDisabled(busy)
        .onChange(of: text) { why = nil }
    }
    private func enter() {
        guard !busy, !text.isEmpty else { return }
        busy = true
        Task {
            let r = await shell.attempt("codeIn", ["code": .str(text)], as: Said?.self)
            let said = r.ok ?? nil
            busy = false
            if let w = r.why ?? said?.say { why = w } else { dismiss() }
        }
    }
}

/// 封面上的一樣商品：跳出來，然後慢慢上下飄
private struct Star: View {
    let shot: Shot, width: CGFloat, dip: CGFloat, turn: Double, order: Int, up: Bool
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        Pic(shot: shot, size: width * 1.2).frame(width: width, height: width / shot.ratio)
            .phaseAnimator(still ? [0.0] : [0.0, 1.0]) { v, p in v.offset(y: p * -9).rotationEffect(.degrees(turn * (0.5 + p * 0.5))) } animation: { _ in .easeInOut(duration: 2.4 + Double(order) * 0.35) }
            .scaleEffect(up ? 1 : 0.4, anchor: .bottom).opacity(up ? 1 : 0).offset(y: up ? dip : 120)
            .animation(still ? nil : .spring(response: 0.8, dampingFraction: 0.62).delay(0.12 + Double(order) * 0.1), value: up)
    }
}

/// 三顆一樣大，誰都不搶誰
private struct WayButton: View {
    let w: Cover.Way, busy: Bool
    let run: () -> Void
    private var apple: Bool { w.way == "apple" }
    var body: some View {
        Button(action: run) {
            HStack(spacing: 9) {
                if busy { ProgressView().tint(apple ? .white : .ink).frame(width: 24) } else { WayMark(way: w.way) }
                Text(busy ? w.busy : w.label).font(.system(size: 17, weight: .semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 52)
            .foregroundStyle(apple ? Color.white : .ink)
            .background { RoundedRectangle(cornerRadius: 15, style: .continuous).fill(apple ? Color.black : w.way == "line" ? .line : .white) }
            .overlay { if w.way == "google" { RoundedRectangle(cornerRadius: 15, style: .continuous).stroke(Color.hair2, lineWidth: 1) } }
        }
        .buttonStyle(.card)
    }
}
