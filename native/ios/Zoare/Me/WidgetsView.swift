import SwiftUI
import WidgetKit

// 「小工具」那一頁：放在桌面、鎖定畫面會長什麼樣子，還有怎麼放（圖在 Shared/Wall.swift）。

struct WidgetsView: View {
    @State private var at: Wall
    @State private var ready = 0               // 商品照存好了幾次：每次都要重畫
    @Environment(Shell.self) private var shell
    init(at: String = "") { _at = State(initialValue: at == "lock" ? .lock : .home) }

    var body: some View {
        Load("glance") { (g: Glance) in
            Framed(title: "小工具", page: "alt") { past in
                Text("小工具").font(.ming(35, .largeTitle)).headline(past)
                Text("放在桌面上，不用打開 app 就知道貨走到哪、什麼快結單。").font(.footnote).lineSpacing(3).fixedSize(horizontal: false, vertical: true).padding(.top, 4)
            } rest: {
                VStack(alignment: .leading, spacing: 16) {
                    Seg(list: [Wall.home, .lock].map { .init(id: $0.rawValue, name: $0.name) }, at: at.rawValue) { id in if let p = Wall(rawValue: id) { withAnimation(.glide) { at = p } } }
                    Group { if at == .home { HomeWall { sheet($0, g) } } else { lock(g) } }.id("\(at.rawValue) \(ready)").transition(.opacity)
                    Text(at == .home ? "兩種都有不同的大小，左右滑就看得到。" : "鎖定畫面只寫走到哪、什麼時候結單，不寫買了什麼。還有一個圓的，看湊到幾成。").font(.footnote).foregroundStyle(Color.ink2).lineSpacing(4).fixedSize(horizontal: false, vertical: true)
                }
                Rungs(list: at.steps("ZOARÉ"))
                Part(title: "常見問題") {
                    VStack(spacing: 0) {
                        Asked("多久更新一次？", "每次離開 app 的時候都會更新。平常放著，iPhone 會看電量和你多常用，自己決定什麼時候更新。快結單的倒數不用更新，自己會跳。")
                        Asked("旁邊的人會看到我買多少錢嗎？", "不會。「我的訂單」不寫金額，也不寫訂單編號。")
                        Asked("登出之後呢？", "小工具上的東西會一起清掉，登入之後才會再出現。")
                        Hair()
                    }
                }
            }
            .task(id: g.shots.keys.sorted().joined()) { await Keeper.keep(shell); ready += 1 }
        }
        .background(Color.paper).navigationBarTitleDisplayMode(.inline)
    }

    // MARK: 掛上去的

    @ViewBuilder private func sheet(_ i: Int, _ g: Glance) -> some View {
        if i == 0 { HStack(spacing: 22) { mine(.systemSmall, g); soon(.systemSmall, g) }; mine(.systemMedium, g); soon(.systemMedium, g) } else { mine(.systemLarge, g); Ghosts().padding(.top, 14) }
    }
    private func peek(_ g: Glance, _ f: WidgetFamily) -> Peek { Peek(g: g, now: .now, family: f, inside: true) }
    private func mine(_ f: WidgetFamily, _ g: Glance) -> some View { Hung(app: "ZOARÉ", size: f, back: MineView.back(g)) { MineView(p: peek(g, f)) } }
    private func soon(_ f: WidgetFamily, _ g: Glance) -> some View { Hung(app: "ZOARÉ", size: f, back: SoonView.back(g)) { SoonView(p: peek(g, f)) } }
    private func lock(_ g: Glance) -> some View {
        LockWall {
            MineView(p: peek(g, .accessoryRectangular)).frame(width: 160, height: 72)
            SoonView(p: peek(g, .accessoryRectangular)).frame(width: 160, height: 72)
        }
    }
}
