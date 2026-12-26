import SwiftUI
import WidgetKit

// 「小工具」那一頁用的：桌面、鎖定畫面的樣子、怎麼放。兩個 app 共用。
// 掛在上面的不是照片，是真的小工具（ZoareGlance、QBIGlance），用現在的內容畫的。

/// 放在哪裡
enum Wall: String, CaseIterable {
    case home, lock, control
    var name: String { switch self { case .home: "桌面"; case .lock: "鎖定畫面"; case .control: "控制中心" } }
    /// 怎麼放。app 是小工具清單裡看到的名字
    func steps(_ app: String) -> [String] {
        switch self {
        case .home: ["長按桌面空白的地方，等圖示開始抖", "按左上角的「編輯」，再按「加入小工具」", "找到「\(app)」，左右滑選一種，按「加入小工具」", "按右上角的「完成」"]
        case .lock: ["長按鎖定畫面，按「自訂」，選「鎖定畫面」", "按時間下面那一排", "找到「\(app)」，點一下就放上去", "按右上角的「完成」"]
        case .control: ["從螢幕右上角往下滑，打開控制中心", "按左上角的「＋」，再按「加入控制項目」", "找到「\(app)」的「用講的交代」，點一下就加進去"]
        }
    }
}

/// 怎麼放：一步一行
struct Rungs: View {
    let list: [String]
    var body: some View {
        Part(title: "怎麼放", sub: "iPhone 版本不同，按鈕的名字可能有一點不一樣") {
            VStack(spacing: 0) {
                ForEach(Array(list.enumerated()), id: \.offset) { i, t in
                    HStack(alignment: .firstTextBaseline, spacing: 14) { Text("\(i + 1)").font(.fat(22, .title3)).frame(width: 20, alignment: .leading); Text(t).font(.subheadline).lineSpacing(4).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }
                        .padding(.vertical, 14).accessibilityElement(children: .combine).overlay(alignment: .top) { Hair() }
                }
                Hair()
            }
        }
    }
}
/// 一題一答，按了打開
struct Asked: View {
    let q: String, a: String
    init(_ q: String, _ a: String) { self.q = q; self.a = a }
    var body: some View { Fold(title: q) { Text(a).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) } }
}

/// 照寬度縮放：小手機也放得下整張圖
struct Fitted<C: View>: View {
    let width: CGFloat, height: CGFloat
    @ViewBuilder let content: C
    var body: some View {
        Color.clear.aspectRatio(width / height, contentMode: .fit)
            .overlay { GeometryReader { r in content.frame(width: width, height: height).scaleEffect(r.size.width / width, anchor: .topLeading) } }
    }
}

/// 掛在桌面上的一格，照真的大小畫。app 是底下那一行名字
struct Hung<V: View>: View {
    let app: String, size: WidgetFamily, back: Color
    @ViewBuilder let draw: V
    private var box: CGSize { switch size { case .systemLarge: CGSize(width: 338, height: 354); case .systemMedium: CGSize(width: 338, height: 158); default: CGSize(width: 158, height: 158) } }
    var body: some View {
        VStack(spacing: 6) {
            draw.padding(16).frame(width: box.width, height: box.height).background { RoundedRectangle(cornerRadius: 24, style: .continuous).fill(back).shadow(color: .ink.opacity(0.1), radius: 8, y: 4) }.clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            Text(verbatim: app).font(.system(size: 12, weight: .medium)).foregroundStyle(Color.ink)
        }
    }
}

/// 桌面：兩頁，左右滑
struct HomeWall<C: View>: View {
    @ViewBuilder let sheet: (Int) -> C
    @State private var page: Int? = 0
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    ForEach(0..<2, id: \.self) { i in
                        Fitted(width: 374, height: 588) { VStack(spacing: 16) { sheet(i) }.padding(.top, 18).frame(width: 374, height: 588, alignment: .top) }
                            .background { RoundedRectangle(cornerRadius: 30, style: .continuous).fill(LinearGradient(colors: [shell.theme["pink"].soft, shell.theme["sky"].soft, shell.theme.cover.soft], startPoint: .topLeading, endPoint: .bottomTrailing)) }
                            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous)).containerRelativeFrame(.horizontal).id(i)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned).scrollPosition(id: $page).scrollIndicators(.hidden)
            HStack(spacing: 7) { ForEach(0..<2, id: \.self) { i in Capsule().fill(i == page ? Color.ink : .hair2).frame(width: i == page ? 18 : 7, height: 7) } }.animation(.glide, value: page).accessibilityHidden(true)
        }
    }
}
/// 桌面上別的 app 的圖示：只是陪襯
struct Ghosts: View { var body: some View { HStack(spacing: 32) { ForEach(0..<4, id: \.self) { _ in RoundedRectangle(cornerRadius: 15, style: .continuous).fill(.white.opacity(0.5)).frame(width: 60, height: 60) } }.accessibilityHidden(true) } }

/// 鎖定畫面：時間下面那一排
struct LockWall<C: View>: View {
    var knob = "camera.fill", ours = false          // 右下角那一顆；ours＝換成我們的
    @ViewBuilder let row: C
    var body: some View {
        Fitted(width: 374, height: 420) {
            VStack(spacing: 0) {
                TimelineView(.periodic(from: .now, by: 20)) { t in
                    let c = Calendar.current.dateComponents([.month, .day, .weekday, .hour, .minute], from: t.date), week = ["日", "一", "二", "三", "四", "五", "六"]
                    VStack(spacing: 0) {
                        Text("\(c.month ?? 1)月\(c.day ?? 1)日 星期\(week[((c.weekday ?? 1) - 1) % 7])").font(.system(size: 19, weight: .semibold))
                        Text(verbatim: String(format: "%d:%02d", c.hour ?? 9, c.minute ?? 41)).font(.system(size: 92, weight: .semibold)).monospacedDigit()
                    }
                }
                HStack(spacing: 14) { row }.padding(.top, 6)
                Spacer(minLength: 0)
                HStack { button("flashlight.off.fill", false); Spacer(); button(knob, ours) }.padding(.horizontal, 34).padding(.bottom, 28)
            }
            .foregroundStyle(.white).padding(.top, 34).frame(width: 374, height: 420)
        }
        .background { RoundedRectangle(cornerRadius: 30, style: .continuous).fill(LinearGradient(colors: [Color(hex: "#23303f"), Color(hex: "#3f4d63"), Color(hex: "#7d6a74")], startPoint: .top, endPoint: .bottom)) }
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous)).environment(\.colorScheme, .dark)
        .accessibilityElement(children: .combine)
    }
    private func button(_ icon: String, _ lit: Bool) -> some View { Circle().fill(.white.opacity(lit ? 0.92 : 0.18)).frame(width: 52, height: 52).overlay { Image(systemName: icon).font(.system(size: 21, weight: .semibold)).foregroundStyle(lit ? Color.ink : .white) } }
}
