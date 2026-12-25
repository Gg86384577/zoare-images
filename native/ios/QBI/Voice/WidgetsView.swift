import SwiftUI
import WidgetKit

// 「小工具」那一頁：放在桌面、鎖定畫面、控制中心會長什麼樣子，還有怎麼放（圖在 Shared/Wall.swift）。

struct WidgetsView: View {
    @State private var at: Wall
    @State private var ready = 0               // 臉畫好了幾次：每次都要重畫
    @Environment(Shell.self) private var shell
    init(at: String = "") { _at = State(initialValue: Wall(rawValue: at) ?? .home) }
    private var note: String {
        switch at {
        case .home: "三種都有不同的大小，左右滑就看得到。"
        case .lock: "鎖定畫面只寫幾件、哪個 bot 在做，不寫內容，也不會出現客人的名字。"
        case .control: "側邊有「動作按鈕」的 iPhone 也可以設成它：「設定」→「動作按鈕」→「控制項目」，選「用講的交代」。以後按住就在聽。"
        }
    }

    var body: some View {
        Load("glance") { (g: Glance) in
            Framed(title: "小工具", page: "cover") { past in
                Text("小工具").font(.ming(35, .largeTitle)).headline(past)
                Text("不用打開 QBI bot 就看得到。按一下麥克風，打開就在聽。").font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            } rest: {
                VStack(alignment: .leading, spacing: 16) {
                    Seg(list: Wall.allCases.map { .init(id: $0.rawValue, name: $0.name) }, at: at.rawValue) { id in if let p = Wall(rawValue: id) { withAnimation(.glide) { at = p } } }
                    Group { switch at { case .home: HomeWall { sheet($0, g) }; case .lock: lock(g); case .control: ControlBoard() } }
                        .id("\(at.rawValue) \(ready)").transition(.opacity)
                    Text(note).font(.footnote).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                }
                Rungs(list: at.steps("QBI bot"))
                Part(title: "不想按，就用喊的") { VStack(spacing: 0) { IconRow(icon: "waveform", title: "嘿 Siri", text: "「嘿 Siri，用 QBI bot 交代事情」") { shell.go("siri") }; Hair() } }
                Part(title: "常見問題") {
                    VStack(spacing: 0) {
                        Asked("多久更新一次？", "每次離開 QBI bot、用 Siri 做完事的時候都會更新。平常放著，iPhone 會看電量和你多常用，自己決定什麼時候更新，不是每一秒都在跳。上面寫的時間就是最後一次更新的時間。")
                        Asked("為什麼按了會打開 QBI bot？", "Apple 規定小工具自己不能錄音。所以做成按一下就打開，一打開就在聽，不用再按第二次。")
                        Asked("海巡、回客人那幾格按了會怎樣？", "會打開 QBI bot，馬上去做一次，不等下一次的時間。按錯了，畫面下面有「復原」。")
                        Asked("可以直接在小工具上同意嗎？", "不行。要同意的事會先打開 QBI bot，讓你看過內容再按。")
                        Hair()
                    }
                }
            }
            .task(id: g.chief + g.wait.rows.map(\.face).joined() + g.run.rows.flatMap(\.crew).map(\.face).joined()) { await Keeper.keep(shell); ready += 1 }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }

    // MARK: 掛上去的

    @ViewBuilder private func sheet(_ i: Int, _ g: Glance) -> some View {
        if i == 0 { HStack(spacing: 22) { tell(.systemSmall, g); wait(.systemSmall, g) }; run(.systemMedium, g); wait(.systemMedium, g) } else { tell(.systemMedium, g); run(.systemLarge, g) }
    }
    private func peek(_ g: Glance, _ f: WidgetFamily) -> Peek { Peek(g: g, now: .now, family: f, inside: true) }
    private func tell(_ f: WidgetFamily, _ g: Glance) -> some View { Hung(app: "QBI bot", size: f, back: TellView.back(g)) { TellView(p: peek(g, f)) } }
    private func wait(_ f: WidgetFamily, _ g: Glance) -> some View { Hung(app: "QBI bot", size: f, back: WaitView.back(g)) { WaitView(p: peek(g, f)) } }
    private func run(_ f: WidgetFamily, _ g: Glance) -> some View { Hung(app: "QBI bot", size: f, back: RunView.back(g)) { RunView(p: peek(g, f)) } }
    /// 右下角那一顆也換成「用講的交代」
    private func lock(_ g: Glance) -> some View {
        LockWall(knob: "mic.fill", ours: true) {
            TellView(p: peek(g, .accessoryCircular)).frame(width: 72, height: 72)
            WaitView(p: peek(g, .accessoryCircular)).frame(width: 72, height: 72)
            RunView(p: peek(g, .accessoryRectangular)).frame(width: 160, height: 72)
        }
    }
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
