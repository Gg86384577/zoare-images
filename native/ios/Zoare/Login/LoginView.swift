import SwiftUI

/// 還沒登入只看得到這一頁：後面是一櫃睡著的貓（CatWall.swift），下面一片玻璃放三種登入。
/// 不放品名、不放價錢，也不放商品照（商品每週都在換），登入之後才看得到商品
struct LoginView: View {
    let why: Opening
    var fresh = false                          // 剛打開 app：外面那層紙套正在抽開，登入那一塊等一下再上來
    @Environment(Shell.self) private var shell
    @State private var up = false              // 登入那一塊上來了
    @State private var wave = false            // 示範版按了登入：整櫃的貓一起抬頭（正式版看 shell.sign）
    @State private var gone = false            // 登入好了：登入那一塊往下退，整頁再淡掉，底下就是首頁
    @State private var edge: CGFloat = .infinity          // 登入那一塊的上緣
    @State private var low: CGFloat = 0                   // 螢幕下面留給那條線的高度
    @State private var code: Cover.Code?
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.openURL) private var openURL
    private static let soft = Color(hex: "#4a4038"), shape = RoundedRectangle(cornerRadius: 34, style: .continuous)

    var body: some View {
        ZStack(alignment: .bottom) {
            GeometryReader { g in
                let k = CatWall.zoom(g.size), at = CatWall.spot(119, 88, in: g.size)
                CatWall(top: edge, wave: wave || shell.sign != nil, fresh: fresh).accessibilityHidden(true)
                Logo(width: 172 * k).blendMode(.multiply).offset(x: at.x, y: at.y).allowsHitTesting(false).accessibilityLabel("ZOARÉ 日本 IP 商品批發").accessibilityAddTraits(.isHeader)
            }
            .ignoresSafeArea()
            Load("cover", why.cover) { (c: Cover) in panel(c) }
                .offset(y: up ? (gone ? 20 : 0) : 520).opacity(gone ? 0 : 1)
        }
        .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { low = $0 }
        .sheet(item: $code) { CodeSheet(k: $0) }
        .onAppear {
            withAnimation(still || !why.why.isEmpty || !why.offline.isEmpty ? nil : .timingCurve(0.22, 1, 0.36, 1, duration: 0.72).delay(fresh ? 0.56 : 0.1)) { up = true }
            shell.leave = {
                withAnimation(still ? nil : .easeOut(duration: 0.3)) { gone = true }
                if !still { try? await Task.sleep(for: .milliseconds(200)) }
            }
        }
        .onDisappear { shell.leave = nil }
    }

    /// 登入那一塊：一片玻璃，三顆一樣大的按鈕。字放得很大、手機又小的時候可以捲
    private func panel(_ c: Cover) -> some View {
        ViewThatFits(in: .vertical) { inside(c); ScrollView { inside(c) }.scrollBounceBehavior(.basedOnSize) }
            .frame(maxWidth: 440)
            .clipShape(Self.shape)
            .glass(Self.shape, tint: Color(hex: "#fffcf8").opacity(0.6))
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).minY } action: { edge = $0 }
            .deck()
            .padding(.horizontal, 12).padding(.top, 12).padding(.bottom, 12 - low * 0.55)          // 有下面那條線的 iPhone：離螢幕底 27，不會浮太高
    }
    private func inside(_ c: Cover) -> some View {
        VStack(spacing: 0) {
            Text(c.title).font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink)
            if !c.note.isEmpty { Text(c.note).font(.note).foregroundStyle(Self.soft).padding(.top, 2) }
            VStack(spacing: 9) {
                if c.retry.isEmpty { ForEach(c.ways) { w in WayButton(w: w, busy: shell.sign?.way == w.way) { enter(w.way) }.disabled(shell.sign != nil || wave) } }
                else { Button { Task { await shell.open() } } label: { Label(c.retry, systemImage: "arrow.clockwise") }.buttonStyle(.inkTall) }
            }
            .padding(.top, 12)
            if !c.demo.isEmpty { Text(c.demo).font(.note).foregroundStyle(Self.soft).padding(.top, 10) }
            if c.law == nil, c.code == nil { Color.clear.frame(height: 11) }
            else { ViewThatFits(in: .horizontal) { HStack(spacing: 22) { small(c) }; VStack(spacing: 0) { small(c) } } }
        }
        .multilineTextAlignment(.center).frame(maxWidth: .infinity)
        .padding(.horizontal, 16).padding(.top, 15).padding(.bottom, 5)
    }
    /// 最下面的小字，整行都按得到：「登入就是同意隱私權政策」｜App Store 審查的人用代碼登入。放不下就分兩行
    @ViewBuilder private func small(_ c: Cover) -> some View {
        if let l = c.law, let u = URL(string: l.url) { Button { openURL(u) } label: { tiny(Text(l.agree) + Text(l.name).underline()) }.buttonStyle(.card).accessibilityAddTraits(.isLink) }
        if let k = c.code { Button { code = k } label: { tiny(Text(k.label).underline()) }.buttonStyle(.card) }
    }
    private func tiny(_ t: Text) -> some View { t.font(.tiny).foregroundStyle(Self.soft).frame(minHeight: 44).contentShape(Rectangle()) }
    /// 正式版去登入（Shared/Door.swift）；示範版按哪一個都直接進去：先看到整櫃貓抬頭
    private func enter(_ way: String) {
        guard !shell.live else { shell.sign = SignIn(way: way); return }
        wave = true
        Task {
            if !still { try? await Task.sleep(for: .milliseconds(420)) }
            await shell.act("demoLogin", ["way": .str(way)])
            await shell.open()
            wave = false
        }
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

/// 三顆一樣大，誰都不搶誰
private struct WayButton: View {
    let w: Cover.Way, busy: Bool
    let run: () -> Void
    private var apple: Bool { w.way == "apple" }
    var body: some View {
        Button(action: run) {
            HStack(spacing: 9) {
                if busy { ProgressView().tint(apple ? .white : .ink).frame(width: 24) } else { WayMark(way: w.way, line: .white).foregroundStyle(apple ? Color.white : .ink) }
                Text(busy ? w.busy : w.label).font(.system(size: 17, weight: .semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 50)
            .foregroundStyle(apple ? Color.white : .ink)
            .background { Capsule().fill(apple ? Color.black : w.way == "line" ? .line : .white.opacity(0.92)) }
        }
        .buttonStyle(.card)
    }
}
