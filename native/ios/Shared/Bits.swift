import SwiftUI

/// 價格：NT$ 小小的貼在左上角，數字很大。商城的照網頁版畫（Yen）：長的數字自己縮小一點，small＝NT$ 幾點；VIP 價、原價這些只有 QBI bot 用
struct Price: View {
    let n: Int
    var size: CGFloat = 30, vip: Int?, was: Int?, tag: String?, fee: String?
    var small: CGFloat = 12
    var body: some View { if Here.mall { Yen(n, size * Yen.k(n), sign: small, foot: true) } else { desk } }
    private var desk: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            Text("NT$").font(.slim(sign)).baselineOffset(lift).padding(.trailing, 1 + size * 0.05)
            Text(comma(n)).fat(size).contentTransition(.numericText(value: Double(n)))
            if let fee { Text(fee).font(.subheadline.weight(.bold)).padding(.leading, 6) }
            if let tag { Text("／\(tag)").font(.subheadline).foregroundStyle(Color.ink2).padding(.leading, 4) }
            if let was { Text(nt(was)).font(.slim(13)).strikethrough().foregroundStyle(Color.ink2).padding(.leading, 8) }
            if let vip { VStack(alignment: .leading, spacing: 0) { Text("VIP"); Text(nt(vip)) }.font(.slim(12)).foregroundStyle(Color.ink2).padding(.leading, 9) }
        }
        .lineLimit(1).fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(said)
    }
    private var sign: CGFloat { max(12, size * 0.36) }
    private var lift: CGFloat { size * 0.34 }
    private var said: String {
        var s = "\(fee ?? "")\(fee == nil ? "" : " ")\(nt(n))"
        if let tag { s += "，一\(tag)" }
        if let was { s += "，原價 \(nt(was))" }
        if let vip { s += "，VIP 價 \(nt(vip))" }
        return s
    }
}

/// 徽章：現貨是灰的、預購是黃的、跳樓大拍賣用最顯眼的
struct Mark: Decodable, Equatable, Hashable { var k: String, t: String }
struct Badge: View {
    let mark: Mark
    @Environment(Shell.self) private var shell
    var body: some View {
        let hot = mark.k == "hot"
        Text(mark.t).font(.caption.weight(hot && Here.mall ? .bold : .semibold)).lineLimit(1).padding(.horizontal, 7).padding(.vertical, Here.mall ? 3 : 4).frame(minHeight: Here.mall ? 22 : 0)
            .foregroundStyle(!hot ? .ink : Here.mall ? .white : shell.theme.cover.ink)
            .background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(hot ? (Here.mall ? .stamp : shell.theme.cover.vivid) : mark.k == "pre" ? shell.theme["lemon"].soft : .shelf) }
    }
}

/// 小標籤：有新消息、要你處理的（商城）。本來就放在檸檬色紙上的，換一個底（fill）
struct Slip: View {
    let text: String
    var fill: Color?, tall: CGFloat = 22
    @Environment(Shell.self) private var shell
    var body: some View { Text(text).leaded(12, 14.3, .bold).lineLimit(1).fixedSize().padding(.horizontal, 7).frame(minHeight: tall).foregroundStyle(Color.ink).background { RoundedRectangle(cornerRadius: Round.badge, style: .continuous).fill(fill ?? shell.theme["lemon"].soft) } }
}
/// 往右的箭頭。box＝佔多大一格（網頁版那個圖示的大小）
struct Onward: View {
    var box: CGFloat = 18
    var body: some View { Image(systemName: "chevron.right").font(.system(size: box * 0.72, weight: .semibold)).frame(width: box, height: box).accessibilityHidden(true) }
}

/// 倒數：每一秒自己跳
struct Countdown: View {
    let end: Double                    // 1970 年起算的毫秒（大腦給的）
    var word = "結單 "
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { t in Text(Self.text(end, t.date, word)).monospacedDigit() }
            .accessibilityLabel(Self.text(end, .now, word))
    }
    static func text(_ end: Double, _ now: Date, _ word: String) -> String {
        let s = Int(max(0, end / 1000 - now.timeIntervalSince1970))
        guard s > 0 else { return "已結單" }
        let hms = String(format: "%02d:%02d:%02d", s / 3600 % 24, s / 60 % 60, s % 60)
        return word + (s >= 86400 ? "\(s / 86400) 天 \(hms)" : hms)
    }
}

/// 翻頁鐘：04 時 59 分 57 秒，一個數字一格、中間一條摺線，跳的時候往下翻
struct FlipClock: View {
    let end: Double
    var size: CGFloat = 20, word: String?, box = Color.paper      // box＝一格的底色：放在色塊上是白的，放在白底上是淡灰的
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { t in
            HStack(spacing: 11) {
                HStack(spacing: 7) {
                    ForEach(Self.parts(end, t.date), id: \.u) { p in
                        HStack(alignment: .bottom, spacing: 2) {
                            ForEach(Array(p.n.enumerated()), id: \.offset) { _, c in digit(String(c)) }
                            Text(p.u).leaded(12, 14.4, .semibold).padding(.leading, 1).padding(.bottom, 1)
                        }
                    }
                }
                if let word { Text(word).leaded(13, 20.15, .bold) }
            }
            .lineLimit(1).fixedSize()
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(Countdown.text(end, .now, "結單倒數 "))
    }
    private func digit(_ d: String) -> some View {
        Text(d).font(.cut("fat", size)).contentTransition(.numericText(countsDown: true)).animation(.snappy(duration: 0.3), value: d)
            .frame(width: size, height: size * 1.42)
            .overlay { Rectangle().fill(Color.ink.opacity(0.08)).frame(height: 1) }
            .background { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(box).shadow(color: .ink.opacity(box == .paper ? 0.08 : 0), radius: 2, y: 1) }
    }
    struct Part { var n: String, u: String }
    static func parts(_ end: Double, _ now: Date) -> [Part] {
        let s = Int(max(0, end / 1000 - now.timeIntervalSince1970)), p = { (n: Int) in String(format: "%02d", n) }
        return s >= 86400 ? [Part(n: p(s / 86400), u: "天"), Part(n: p(s / 3600 % 24), u: "時"), Part(n: p(s / 60 % 60), u: "分")] : [Part(n: p(s / 3600), u: "時"), Part(n: p(s / 60 % 60), u: "分"), Part(n: p(s % 60), u: "秒")]
    }
}

/// 一段的標題：大字、下面一句小字、右邊「看全部」
struct Head: View {
    let title: String
    var sub: String?, more: String?, go: (() -> Void)?
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            VStack(alignment: .leading, spacing: Here.mall ? 0 : 3) {
                Text(title).topic().accessibilityAddTraits(.isHeader)
                if let sub { Text(sub).remark() }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let more, let go { Button(action: go) { link(more) }.buttonStyle(.card).padding(.vertical, Here.mall ? -12.6 : 0) }          // 商城：按得到的範圍高 44，位子只佔一行字
        }
    }
    @ViewBuilder private func link(_ t: String) -> some View {
        if Here.mall { HStack(spacing: 2) { Text(t).leaded(13, 18.85, .semibold); Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold)) }.foregroundStyle(Color.ink2).lineLimit(1).fixedSize().frame(minWidth: 44, minHeight: 44, alignment: .trailing).contentShape(Rectangle()) }
        else { HStack(spacing: 3) { Text(t); Image(systemName: "chevron.right").font(.system(size: 11, weight: .bold)) }.font(.note.weight(.medium)).foregroundStyle(Color.ink2).frame(minHeight: 44).contentShape(Rectangle()) }
    }
}

/// 進度條：第一次出現的時候從頭長出來。least＝最少畫幾趴（剛開始湊的組也看得到一點點）
struct Bar: View {
    let pct: Int
    var height: CGFloat = 8, color = Color.ink, back = Color.track
    var least = 0
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        GeometryReader { g in
            Capsule().fill(back).overlay(alignment: .leading) { Capsule().fill(color).frame(width: long(g.size.width)) }.clipShape(Capsule())
        }
        .frame(height: height)
        .animation(.spring(response: 0.9, dampingFraction: 0.86), value: pct)
        .onAppear { withAnimation(.spring(response: 1, dampingFraction: 0.86).delay(0.12)) { shown = true } }
        .accessibilityElement().accessibilityLabel("進度").accessibilityValue("百分之 \(pct)")
    }
    /// 商城跟網頁一樣：最少畫 least 趴，零就不畫；QBI bot 最少一個圓點
    private func long(_ all: CGFloat) -> CGFloat {
        let at = shown || still ? max(least, min(100, max(0, pct))) : 0, w = all * CGFloat(at) / 100
        return Here.mall ? w : max(height, w)
    }
}

/// 1、2、3 的圓圈
struct Num: View {
    let n: Int
    var size: CGFloat = 30, on = false        // on＝黑底白字
    var word: CGFloat? = nil                  // 裡面的數字幾點
    var body: some View { Text("\(n)").font(.slim(word ?? size * 0.46)).foregroundStyle(on ? Color.paper : .ink).frame(width: size, height: size).background { Circle().fill(on ? Color.ink : .shelf) }.accessibilityHidden(true) }
}

/// 灰底、圓角的一塊
struct Box<C: View>: View {
    var fill = Color.shelf, pad: CGFloat = 16
    @ViewBuilder let content: C
    var body: some View { content.padding(pad).frame(maxWidth: .infinity, alignment: .leading).background { RoundedRectangle(cornerRadius: Round.box, style: .continuous).fill(fill) } }
}

/// 規格表的一列
struct SpecRow<V: View>: View {
    let k: String
    @ViewBuilder let v: V
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: Here.mall ? 10 : 14) {
            key.foregroundStyle(Color.ink2).frame(width: Here.mall ? 76 : 66, alignment: .leading)
            v.font(.subheadline).frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, Here.mall ? 11 : 12).overlay(alignment: .top) { Rectangle().fill(Color.hair).frame(height: 1) }
        .accessibilityElement(children: .combine)
    }
    @ViewBuilder private var key: some View { if Here.mall { Text(k).leaded(13, 19.5) } else { Text(k).font(.note) } }
}

/// 跳出來的一句話。只有一句話的那種不擋手指，按得到底下的東西（跟網頁一樣），等一下自己會走；帶一顆按鈕的可以往下滑收掉
struct ToastView: View {
    var up: CGFloat?                   // 離下面多高。沒寫＝在分頁列上面；那一頁下面有一條按鈕，就停在那條上面
    @Environment(Shell.self) private var shell
    @State private var pull: CGFloat = 0
    @State private var floor: CGFloat = 0
    private var low: CGFloat { if let up { return up }; guard floor > 0, let deck = shell.decks.values.min() else { return 66 }; return max(66, min(floor - deck + 10, floor - 130)) }
    var body: some View {
        ZStack(alignment: .bottom) {
            Color.clear.frame(height: 0).onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxY } action: { floor = $0 }
            said
        }
        .animation(.slap, value: low)
    }
    @ViewBuilder private var said: some View {
        if let t = shell.toast {
            look(t)
            .offset(y: pull).padding(.horizontal, Here.mall ? 14 : 24).padding(.bottom, low)
            .gesture(DragGesture().onChanged { pull = max(0, $0.translation.height) }.onEnded { if $0.translation.height > 24 { shell.toast = nil }; withAnimation(.slap) { pull = 0 } })
            .allowsHitTesting(t.action != nil)
            .transition(.move(edge: .bottom).combined(with: .opacity).combined(with: .scale(scale: 0.92)))
            .id(t.id)
            .task(id: t.id) { try? await Task.sleep(for: .milliseconds(t.ms)); if !Task.isCancelled, shell.toast?.id == t.id { shell.toast = nil } }
        }
    }
    /// 商城照定案的網頁：一張玻璃卡，左邊一塊黑底的圖示；調度台是一顆玻璃膠囊
    @ViewBuilder private func look(_ t: Toast) -> some View {
        if Here.mall {
            HStack(spacing: 11) {
                Image(systemName: Icon.line(t.icon)).font(.system(size: 16, weight: .medium)).foregroundStyle(Color.paper).frame(width: 36, height: 36).background { RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.ink) }
                Text(t.text).leaded(14, 19.6, .semibold).lineLimit(3).frame(maxWidth: .infinity, alignment: .leading)
                if let a = t.action { UnderLink(a, size: 14, weight: .bold, line: .ink) { shell.tapToast(t) }.padding(.horizontal, 12) }
            }
            .foregroundStyle(Color.ink).padding(.leading, 7).padding(.trailing, t.action == nil ? 16 : 6).padding(.vertical, t.action == nil ? 7 : 3)
            .glass(RoundedRectangle(cornerRadius: 18, style: .continuous), tint: .white.opacity(0.9))
        } else {
            HStack(spacing: 10) {
                Image(systemName: Icon.name(t.icon)).font(.system(size: 15, weight: .bold))
                Text(t.text).font(.subheadline.weight(.semibold)).lineLimit(3)
                if let a = t.action { Button(a) { shell.tapToast(t) }.font(.subheadline.weight(.bold)).buttonStyle(.card).padding(.leading, 6).frame(minHeight: 44).underline() }
            }
            .padding(.horizontal, 18).padding(.vertical, t.action == nil ? 13 : 3)
            .glass(Capsule())
        }
    }
}

/// 大腦用的圖示名字 → iPhone 內建的圖示
enum Icon {
    private static let map = ["check": "checkmark.circle.fill", "alert": "exclamationmark.triangle.fill", "cart": "cart.fill", "store": "storefront.fill", "eye": "eye.fill", "heart": "heart.fill", "chat": "message.fill", "star": "star.fill", "x": "xmark", "refresh": "arrow.clockwise", "trash": "trash.fill", "copy": "doc.on.doc.fill", "box": "shippingbox.fill", "clock": "clock.fill", "user": "person.fill", "undo": "arrow.uturn.backward",
                              "send": "paperplane.fill", "swap": "arrow.left.arrow.right", "truck": "truck.box.fill", "coin": "dollarsign.circle.fill", "info": "info.circle.fill", "globe": "globe.asia.australia.fill", "scale": "scalemass.fill", "bag": "bag.fill", "plus": "plus", "image": "photo", "link": "link", "plane": "airplane", "hourglass": "hourglass", "crown": "crown.fill",
                              "calc": "plus.forwardslash.minus", "sliders": "slider.horizontal.3", "share": "square.and.arrow.up", "pause": "pause.circle.fill", "list": "list.bullet", "edit": "pencil", "megaphone": "megaphone.fill", "search": "magnifyingglass", "flag": "flag.fill", "phone": "iphone", "camera": "camera.fill", "tag": "tag.fill", "receipt": "doc.text.fill", "users": "person.2.fill",
                              // QBI bot 的
                              "bolt": "bolt.fill", "layers": "square.stack.3d.up.fill", "folder": "folder.fill", "play": "play.fill", "calendar": "calendar", "shield": "checkmark.shield.fill", "lock": "lock.fill", "book": "book.fill", "chart": "chart.bar.fill", "target": "target", "grid": "square.grid.2x2.fill", "bell": "bell.fill", "mic": "mic.fill", "minus": "minus", "inbox": "tray.fill", "card": "creditcard.fill", "dice": "dice.fill", "arrow-r": "arrow.right", "arrow-ur": "arrow.up.right",
                              "branch": "arrow.triangle.branch", "tree": "point.3.connected.trianglepath.dotted", "bot": "face.smiling.inverse", "radar": "gauge.with.dots.needle.50percent"]
    static func name(_ n: String) -> String { map[n] ?? "info.circle.fill" }
    /// 線條的那一種：商城跟定案的網頁一樣用線條圖（打勾就是一個勾，外面沒有圈）
    static func line(_ n: String) -> String { n == "check" ? "checkmark" : name(n).replacingOccurrences(of: ".fill", with: "") }
}

/// 加入購物車：商品從畫面中間飛進下面的購物車，愈飛愈小
struct FlightView: View {
    var seat: CGFloat = 0.7            // 購物車在分頁列的哪個位置（0 最左、1 最右）
    @Environment(Shell.self) private var shell
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var t = 0.0
    var body: some View {
        GeometryReader { g in
            if let f = shell.flight, !still {
                Pic(shot: f.shot, size: 150).frame(width: 150, height: 150)
                    .modifier(Arc(t: t, room: g.size, seat: seat))
                    .task(id: f.id) { t = 0; withAnimation(.easeIn(duration: 0.55)) { t = 1 }; try? await Task.sleep(for: .milliseconds(600)); shell.landed(f) }
            }
        }
        .allowsHitTesting(false).accessibilityHidden(true)
    }
}
/// 拋物線：每一格畫面都重新算位置，才會走弧線，不是直直地滑過去
private struct Arc: ViewModifier, Animatable {
    var t: Double
    let room: CGSize, seat: CGFloat
    var animatableData: Double { get { t } set { t = newValue } }
    func body(content: Content) -> some View {
        let x = room.width * (0.5 + (seat - 0.5) * t)
        let y = room.height * 0.55 + (room.height * 0.45 - 34) * t * t - 70 * sin(t * .pi)
        content.scaleEffect(1 - 0.84 * t).rotationEffect(.degrees(t * 24)).opacity(t > 0.96 ? 0 : 1).position(x: x, y: y)
    }
}
