import SwiftUI

/// 還沒登入的封面：不放品名、不放價錢，登入之後才看得到商品。三種登入：LINE、Apple、Google
struct LoginView: View {
    let why: Opening
    @Environment(Shell.self) private var shell
    @State private var busy: String?
    @State private var up = false
    @Environment(\.accessibilityReduceMotion) private var still

    /// 封面上的三樣：中間那個大一點，左右各一個，互不壓到
    private static let stars: [(src: String, r: Double, share: CGFloat, dip: CGFloat, turn: Double)] = [("media/cut/p035.webp", 0.827, 0.26, 26, -5), ("media/cut/p016.webp", 0.93, 0.46, 0, 0), ("media/cut/p082.webp", 0.72, 0.24, 30, 6)]

    var body: some View {
        VStack(spacing: 0) {
            cover
            VStack(alignment: .leading, spacing: 5) {
                Text(why.offline.isEmpty ? (why.why.isEmpty ? (why.say.isEmpty ? "登入後就看得到全部商品和價格" : why.say) : why.why) : "連不上 ZOARÉ").font(.ming(19, .headline))
                Text(why.offline.isEmpty ? "選一個你平常用的帳號就好，不用另外註冊。" : why.offline).font(.note).foregroundStyle(Color.ink2)
                VStack(spacing: 10) {
                    if why.offline.isEmpty { ForEach(Way.allCases) { w in WayButton(way: w, busy: busy == w.rawValue) { enter(w) }.disabled(busy != nil) } }
                    else { Button { Task { await shell.open() } } label: { Label("再試一次", systemImage: "arrow.clockwise") }.buttonStyle(.inkTall) }
                }
                .padding(.top, 14)
                if !shell.live { Text("這是示範版：按哪一個都會進到示範資料。").font(.tiny).foregroundStyle(Color.ink2).frame(maxWidth: .infinity).padding(.top, 8) }
            }
            .padding(.horizontal, Gap.side).padding(.top, 20).padding(.bottom, 10)
        }
        .background(Color.paper)
        .onAppear { withAnimation(still ? nil : .spring(response: 0.75, dampingFraction: 0.66).delay(0.1)) { up = true } }
    }

    private var cover: some View {
        VStack(alignment: .leading, spacing: 22) {
            Logo(width: 118)
            Text("日本角色商品批發").font(.ming(41, .largeTitle)).lineLimit(1).minimumScaleFactor(0.5).accessibilityAddTraits(.isHeader)
            GeometryReader { g in
                HStack(alignment: .bottom, spacing: 0) {
                    ForEach(Array(Self.stars.enumerated()), id: \.offset) { i, s in
                        Star(shot: Shot(src: s.src, cut: true, r: s.r, pg: "cover"), width: g.size.width * s.share, dip: s.dip, turn: s.turn, order: i, up: up)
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

    private func enter(_ w: Way) {
        busy = w.rawValue
        Task {
            defer { busy = nil }
            guard !shell.live else { shell.say("還沒接上正式伺服器", icon: "alert"); return }
            await shell.act("demoLogin", ["way": .str(w.rawValue)])
            await shell.open()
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

enum Way: String, CaseIterable, Identifiable {
    case line, apple, google
    var id: String { rawValue }
    var label: String { switch self { case .line: "使用 LINE 登入"; case .apple: "使用 Apple 登入"; case .google: "使用 Google 登入" } }
}
/// 三顆一樣大，誰都不搶誰
private struct WayButton: View {
    let way: Way, busy: Bool
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 10) {
                Group {
                    if busy { ProgressView().tint(way == .apple ? .white : .ink) }
                    else { switch way { case .line: Image(systemName: "message.fill").font(.system(size: 18)); case .apple: Image(systemName: "apple.logo").font(.system(size: 20)); case .google: GoogleG().frame(width: 19, height: 19) } }
                }
                .frame(width: 24)
                Text(way.label).font(.system(size: 17, weight: .semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 52)
            .foregroundStyle(way == .apple ? Color.white : .ink)
            .background { RoundedRectangle(cornerRadius: 15, style: .continuous).fill(way == .line ? Color.line : way == .apple ? .black : .white) }
            .overlay { if way == .google { RoundedRectangle(cornerRadius: 15, style: .continuous).stroke(Color.hair2, lineWidth: 1) } }
        }
        .buttonStyle(.card).accessibilityLabel(way.label)
    }
}
/// Google 的四色 G（照官方的形狀）
private struct GoogleG: View {
    private static let parts: [(String, String)] = [
        ("#4285F4", "M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V28.9181H37.4434C36.9055 31.8988 35.177 34.5356 32.6461 36.2111V42.2078H40.3801C44.9217 38.0278 47.532 31.8547 47.532 24.5528Z"),
        ("#34A853", "M24.48 48.0016C30.9529 48.0016 36.4116 45.8764 40.3888 42.2078L32.6549 36.2111C30.5031 37.675 27.7252 38.5039 24.4888 38.5039C18.2275 38.5039 12.9187 34.2798 11.0139 28.6006H3.03296V34.7825C7.10718 42.8868 15.4056 48.0016 24.48 48.0016Z"),
        ("#FBBC04", "M11.0051 28.6006C9.99973 25.6199 9.99973 22.3922 11.0051 19.4115V13.2296H3.03298C-0.371021 20.0112 -0.371021 28.0009 3.03298 34.7825L11.0051 28.6006Z"),
        ("#EA4335", "M24.48 9.49932C27.9016 9.44641 31.2086 10.7339 33.6866 13.0973L40.5387 6.24523C36.2 2.17101 30.4414 -0.068932 24.48 0.00161733C15.4055 0.00161733 7.10718 5.11644 3.03296 13.2296L11.005 19.4115C12.901 13.7235 18.2187 9.49932 24.48 9.49932Z"),
    ]
    var body: some View {
        Canvas { ctx, size in
            ctx.scaleBy(x: size.width / 48, y: size.height / 48)
            for (color, d) in Self.parts { ctx.fill(Path(svg: d), with: .color(Color(hex: color))) }
        }
        .accessibilityHidden(true)
    }
}
extension Path {
    /// 只認得 M L H V Q C Z 的絕對座標（夠畫圖示、衣服的外形用）
    init(svg d: String) {
        self.init()
        var nums: [CGFloat] = [], cmd: Character = "M", word = "", at = CGPoint.zero
        func num() { if !word.isEmpty { nums.append(CGFloat(Double(word) ?? 0)); word = "" } }
        func run(_ p: inout Path) {
            num()
            switch cmd {
            case "M": if nums.count >= 2 { at = CGPoint(x: nums[0], y: nums[1]); p.move(to: at) }
            case "L": for i in stride(from: 0, to: nums.count - 1, by: 2) { at = CGPoint(x: nums[i], y: nums[i + 1]); p.addLine(to: at) }
            case "H": for x in nums { at.x = x; p.addLine(to: at) }
            case "V": for y in nums { at.y = y; p.addLine(to: at) }
            case "C": for i in stride(from: 0, to: nums.count - 5, by: 6) { let e = CGPoint(x: nums[i + 4], y: nums[i + 5]); p.addCurve(to: e, control1: CGPoint(x: nums[i], y: nums[i + 1]), control2: CGPoint(x: nums[i + 2], y: nums[i + 3])); at = e }
            case "Q": for i in stride(from: 0, to: nums.count - 3, by: 4) { let e = CGPoint(x: nums[i + 2], y: nums[i + 3]); p.addQuadCurve(to: e, control: CGPoint(x: nums[i], y: nums[i + 1])); at = e }
            case "Z": p.closeSubpath()
            default: break
            }
            nums = []
        }
        for c in d {
            if c.isLetter, c != "e" { run(&self); cmd = c } else if c == " " || c == "," { num() } else if c == "-", !word.isEmpty, word.last != "e" { num(); word = "-" } else { word.append(c) }
        }
        run(&self)
    }
}
