import SwiftUI

// 浮在頁面下面的那一條（商品頁、購物車、結帳）：一顆長長的玻璃，左邊寫現在多少、右邊一顆按鈕。用的時候：.dock(float: true) { FloatBar { … } right: { … } }

struct FloatBar<L: View, R: View>: View {
    @ViewBuilder let left: L
    @ViewBuilder let right: R
    var body: some View {
        HStack(spacing: Room.slim ? 8 : 10) {
            VStack(alignment: .leading, spacing: 0) { left }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            right
        }
        .foregroundStyle(Color.ink).padding(.leading, Room.slim ? 18 : 22).padding(.trailing, 8).padding(.vertical, 8)
        .glass(Capsule(), tint: Color.back.opacity(0.7))
        .padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 6)
        .background { Haze() }
    }
}
/// 只有一顆按鈕的那種：一整條都是它（許願）
struct FloatOne<C: View>: View {
    @ViewBuilder let content: C
    var body: some View { content.padding(8).glass(Capsule(), tint: Color.back.opacity(0.7)).padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 6).background { Haze() } }
}
/// 浮著的東西下面，頁面的顏色慢慢蓋上來：底下捲過去的字不會跟它混在一起
struct Haze: View {
    var body: some View {
        VStack(spacing: 0) {
            LinearGradient(colors: [.back.opacity(0), .back], startPoint: .top, endPoint: .bottom).frame(height: 30)
            Color.back.frame(height: 14)
        }
        .overlay(alignment: .bottom) { Color.back.frame(height: 240).offset(y: 240) }      // 再下面整片都是（手機最底下那一條）
        .frame(maxHeight: .infinity, alignment: .bottom).allowsHitTesting(false).accessibilityHidden(true)
    }
}
/// 那一條右邊的按鈕：永遠按得到，還沒選好就帶他去選
struct BarButton: View {
    let text: String
    var kind = ZoButton.Kind.ink, icon: String? = nil, tail: String? = nil, least: CGFloat? = nil
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack(spacing: 8) { if let icon { Image(systemName: icon).imageScale(.medium) }; Text(text); if let tail { Image(systemName: tail).font(.system(size: 14, weight: .bold)) } }
        }
        .buttonStyle(ZoButton(kind: kind, tall: true, least: least ?? (Room.slim ? 146 : 172)))
    }
}
/// 那一條左邊的錢：NT$ 小小的
struct Sum: View {
    let n: Int
    var size: CGFloat = 23
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 2) { Text("NT$").plain(12, .medium); Text(comma(n)).fat(size).contentTransition(.numericText(value: Double(n))) }
            .lineLimit(1).minimumScaleFactor(0.8).animation(.slap, value: n).accessibilityElement(children: .ignore).accessibilityLabel(nt(n))
    }
}

/// 購物車、結帳那一條左邊的合計：NT$ 跟數字一樣大
struct BarSum: View {
    let n: Int
    @Environment(\.light) private var light
    var body: some View { Text(nt(n)).tracking(-0.3).leaded(light ? .play : .fat, 25, 23.75).lineLimit(1).minimumScaleFactor(0.7).contentTransition(.numericText(value: Double(n))).animation(.snappy, value: n) }
}

/// 「瀏覽全部 19 款 →」：上下各一條細線
struct EveryRow: View {
    let text: String
    let run: () -> Void
    var body: some View {
        Button(action: run) {
            HStack {
                Text(text).font(.song(16, .headline)).tracking(1).lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 12)
                Arrow().stroke(Color.words, lineWidth: 1.1).frame(width: 22, height: 9)
            }
            .foregroundStyle(Color.words).frame(minHeight: 56).contentShape(Rectangle())
            .overlay(alignment: .top) { line }.overlay(alignment: .bottom) { line }
        }
        .buttonStyle(.card)
    }
    private var line: some View { Rectangle().fill(Color(hex: "#8c8074")).frame(height: 1) }
    private struct Arrow: Shape {
        func path(in r: CGRect) -> Path {
            var p = Path()
            p.move(to: CGPoint(x: r.minX, y: r.midY)); p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
            p.move(to: CGPoint(x: r.maxX - r.height / 2, y: r.minY)); p.addLine(to: CGPoint(x: r.maxX, y: r.midY)); p.addLine(to: CGPoint(x: r.maxX - r.height / 2, y: r.maxY))
            return p
        }
    }
}
