import SwiftUI
import WidgetKit

// 「小工具」那一頁：放在桌面、鎖定畫面、控制中心會長什麼樣子，還有怎麼放。
// 上面那張圖不是照片：就是真的小工具（QBIGlance），用現在的內容畫的。

struct WidgetsView: View {
    /// 放在哪裡
    enum Place: String, CaseIterable {
        case home, lock, control
        var name: String { switch self { case .home: "桌面"; case .lock: "鎖定畫面"; case .control: "控制中心" } }
        var steps: [String] {
            switch self {
            case .home: ["長按桌面空白的地方，等圖示開始抖", "按左上角的「編輯」，再按「加入小工具」", "找到「QBI bot」，左右滑選一種，按「加入小工具」", "按右上角的「完成」"]
            case .lock: ["長按鎖定畫面，按「自訂」，選「鎖定畫面」", "按時間下面那一排", "找到「QBI bot」，點一下就放上去", "按右上角的「完成」"]
            case .control: ["從螢幕右上角往下滑，打開控制中心", "按左上角的「＋」，再按「加入控制項目」", "找到「QBI bot」的「用講的交代」，點一下就加進去"]
            }
        }
        var note: String {
            switch self {
            case .home: "三種都有不同的大小，左右滑就看得到。"
            case .lock: "鎖定畫面只寫幾件、哪個 bot 在做，不寫內容，也不會出現客人的名字。"
            case .control: "側邊有「動作按鈕」的 iPhone 也可以設成它：「設定」→「動作按鈕」→「控制項目」，選「用講的交代」。以後按住就在聽。"
            }
        }
    }
    @State private var at: Place
    @State private var ready = 0               // 臉畫好了幾次：每次都要重畫
    @Environment(Shell.self) private var shell
    @Environment(Desk.self) private var desk
    init(at: String = "") { _at = State(initialValue: Place(rawValue: at) ?? .home) }

    var body: some View {
        Load("glance") { (g: Glance) in
            Framed(title: "小工具", page: "cover") { past in
                Text("小工具").font(.ming(35, .largeTitle)).headline(past)
                Text("不用打開 QBI bot 就看得到。按一下麥克風，打開就在聽。").font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            } rest: {
                VStack(alignment: .leading, spacing: 16) {
                    Seg(list: Place.allCases.map { .init(id: $0.rawValue, name: $0.name) }, at: at.rawValue) { id in if let p = Place(rawValue: id) { withAnimation(.glide) { at = p } } }
                    Group { switch at { case .home: HomeBoard(g: g); case .lock: LockBoard(g: g); case .control: ControlBoard() } }
                        .id("\(at.rawValue) \(ready)").transition(.opacity)
                    Text(at.note).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                }
                Part(title: "怎麼放", sub: "iPhone 版本不同，按鈕的名字可能有一點不一樣") {
                    VStack(spacing: 0) { ForEach(Array(at.steps.enumerated()), id: \.offset) { i, t in Rung(n: i + 1, text: t).overlay(alignment: .top) { Hair() } }; Hair() }
                }
                Part(title: "不想按，就用喊的") { VStack(spacing: 0) { IconRow(icon: "waveform", title: "嘿 Siri", text: "「嘿 Siri，用 QBI bot 交代事情」") { shell.go("siri") }; Hair() } }
                Part(title: "常見問題") {
                    VStack(spacing: 0) {
                        ask("多久更新一次？", "每次離開 QBI bot、用 Siri 做完事的時候都會更新。平常放著，iPhone 會看電量和你多常用，自己決定什麼時候更新，不是每一秒都在跳。上面寫的時間就是最後一次更新的時間。")
                        ask("為什麼按了會打開 QBI bot？", "Apple 規定小工具自己不能錄音。所以做成按一下就打開，一打開就在聽，不用再按第二次。")
                        ask("海巡、回客人那幾格按了會怎樣？", "馬上就去做一次，不等下一次的時間。按錯了，畫面下面有「復原」。")
                        ask("可以直接在小工具上同意嗎？", "不行。要同意的事會先打開 QBI bot，讓你看過內容再按。")
                        Hair()
                    }
                }
            }
            .task(id: g.chief + g.wait.rows.map(\.face).joined() + g.run.rows.flatMap(\.crew).map(\.face).joined()) { await Keeper.keep(shell); ready += 1 }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }
    private func ask(_ q: String, _ a: String) -> some View {
        Fold(title: q) { Text(a).font(.subheadline).foregroundStyle(Color.ink3).lineSpacing(4).frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true) }
    }
}

/// 第幾步
private struct Rung: View {
    let n: Int, text: String
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) { Text("\(n)").font(.fat(22, .title3)).frame(width: 20, alignment: .leading); Text(text).font(.subheadline).lineSpacing(4).fixedSize(horizontal: false, vertical: true); Spacer(minLength: 0) }
            .padding(.vertical, 14).accessibilityElement(children: .combine)
    }
}

// MARK: 三張圖

/// 一格小工具，照真的大小畫，再整個縮放到放得下
private struct Tile<V: View>: View {
    let size: CGSize, back: Color
    @ViewBuilder let draw: V
    var body: some View {
        VStack(spacing: 6) {
            draw.padding(16).frame(width: size.width, height: size.height).background { RoundedRectangle(cornerRadius: 24, style: .continuous).fill(back).shadow(color: .ink.opacity(0.1), radius: 8, y: 4) }.clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            Text(verbatim: "QBI bot").font(.system(size: 12, weight: .medium)).foregroundStyle(Color.ink)
        }
    }
}
private extension CGSize { static let small = CGSize(width: 158, height: 158), medium = CGSize(width: 338, height: 158), large = CGSize(width: 338, height: 354) }

/// 照寬度縮放：小手機也放得下整張圖
private struct Fitted<C: View>: View {
    let width: CGFloat, height: CGFloat
    @ViewBuilder let content: C
    var body: some View {
        Color.clear.aspectRatio(width / height, contentMode: .fit)
            .overlay { GeometryReader { r in content.frame(width: width, height: height).scaleEffect(r.size.width / width, anchor: .topLeading) } }
    }
}

/// 桌面：兩頁，左右滑
private struct HomeBoard: View {
    let g: Glance
    @State private var page: Int? = 0
    @Environment(Shell.self) private var shell
    var body: some View {
        VStack(spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 10) {
                    sheet(0) { HStack(spacing: 22) { tell(.systemSmall, .small); wait(.systemSmall, .small) }; run(.systemMedium, .medium); wait(.systemMedium, .medium) }
                    sheet(1) { tell(.systemMedium, .medium); run(.systemLarge, .large) }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.viewAligned).scrollPosition(id: $page).scrollIndicators(.hidden)
            HStack(spacing: 7) { ForEach(0..<2, id: \.self) { i in Capsule().fill(i == page ? Color.ink : .hair2).frame(width: i == page ? 18 : 7, height: 7) } }.animation(.glide, value: page).accessibilityHidden(true)
        }
    }
    private func sheet<C: View>(_ i: Int, @ViewBuilder _ c: () -> C) -> some View {
        let all = c()
        return Fitted(width: 374, height: 588) { VStack(spacing: 16) { all }.padding(.top, 18).frame(width: 374, height: 588, alignment: .top) }
            .background { RoundedRectangle(cornerRadius: 30, style: .continuous).fill(LinearGradient(colors: [shell.theme["pink"].soft, shell.theme["sky"].soft, shell.theme.cover.soft], startPoint: .topLeading, endPoint: .bottomTrailing)) }
            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous)).containerRelativeFrame(.horizontal).id(i)
    }
    private func peek(_ f: WidgetFamily) -> Peek { Peek(g: g, now: .now, family: f, inside: true) }
    private func tell(_ f: WidgetFamily, _ s: CGSize) -> some View { Tile(size: s, back: TellView.back(g)) { TellView(p: peek(f)) } }
    private func wait(_ f: WidgetFamily, _ s: CGSize) -> some View { Tile(size: s, back: WaitView.back(g)) { WaitView(p: peek(f)) } }
    private func run(_ f: WidgetFamily, _ s: CGSize) -> some View { Tile(size: s, back: RunView.back(g)) { RunView(p: peek(f)) } }
}

/// 鎖定畫面：時間下面那一排
private struct LockBoard: View {
    let g: Glance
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
                HStack(spacing: 14) { TellView(p: peek(.accessoryCircular)).frame(width: 72, height: 72); WaitView(p: peek(.accessoryCircular)).frame(width: 72, height: 72); RunView(p: peek(.accessoryRectangular)).frame(width: 160, height: 72) }.padding(.top, 6)
                Spacer(minLength: 0)
                HStack { knob("flashlight.off.fill", false); Spacer(); knob("mic.fill", true) }.padding(.horizontal, 34).padding(.bottom, 28)
            }
            .foregroundStyle(.white).padding(.top, 34).frame(width: 374, height: 420)
        }
        .background { RoundedRectangle(cornerRadius: 30, style: .continuous).fill(LinearGradient(colors: [Color(hex: "#23303f"), Color(hex: "#3f4d63"), Color(hex: "#7d6a74")], startPoint: .top, endPoint: .bottom)) }
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous)).environment(\.colorScheme, .dark)
        .accessibilityElement(children: .combine)
    }
    private func peek(_ f: WidgetFamily) -> Peek { Peek(g: g, now: .now, family: f, inside: true) }
    /// 最下面左右那兩顆也可以換：右邊這顆就是「用講的交代」
    private func knob(_ icon: String, _ ours: Bool) -> some View { Circle().fill(.white.opacity(ours ? 0.92 : 0.18)).frame(width: 52, height: 52).overlay { Image(systemName: icon).font(.system(size: 21, weight: .semibold)).foregroundStyle(ours ? Color.ink : .white) } }
}

/// 控制中心：我們的那一顆是亮的
private struct ControlBoard: View {
    var body: some View {
        Fitted(width: 374, height: 300) {
            VStack(spacing: 14) {
                HStack(spacing: 14) { knob("airplane"); knob("wifi"); knob("flashlight.off.fill"); knob("camera.fill") }
                HStack(spacing: 14) { ours; knob("timer"); knob("moon.fill") }
                HStack(spacing: 14) { knob("rotate.right"); knob("battery.75percent"); knob("qrcode.viewfinder"); knob("record.circle") }
            }
            .frame(width: 374, height: 300)
        }
        .background { RoundedRectangle(cornerRadius: 30, style: .continuous).fill(LinearGradient(colors: [Color(hex: "#2b3440"), Color(hex: "#4d4a58")], startPoint: .top, endPoint: .bottom)) }
        .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
        .accessibilityElement(children: .ignore).accessibilityLabel("控制中心裡的「用講的交代」按鈕")
    }
    private func knob(_ icon: String) -> some View { Circle().fill(.white.opacity(0.14)).frame(width: 72, height: 72).overlay { Image(systemName: icon).font(.system(size: 26, weight: .medium)).foregroundStyle(.white.opacity(0.62)) } }
    private var ours: some View {
        HStack(spacing: 10) { Image(systemName: "mic.fill").font(.system(size: 25, weight: .semibold)); VStack(alignment: .leading, spacing: 1) { Text("用講的交代").font(.system(size: 15, weight: .bold)); Text(verbatim: "QBI bot").font(.system(size: 12)) }.lineLimit(1).minimumScaleFactor(0.8) }
            .foregroundStyle(Color.ink).frame(width: 158, height: 72).background { Capsule().fill(.white) }
    }
}
