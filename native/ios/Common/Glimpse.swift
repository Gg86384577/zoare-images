import SwiftUI
import WidgetKit

// 小工具裡兩個 app 都一樣的部分：要畫的那一刻、那一份是什麼時候存的、還沒打開過的樣子。
// 內容（Glance）各自的：QBI bot 在 QBIGlance，商城在 ZoareGlance。

/// 小工具要畫的那一刻
struct Peek {
    var g: Glance?
    var now: Date, family: WidgetFamily, inside = false          // inside＝app 裡面的預覽
}
/// 時間表上的一格
struct Moment: TimelineEntry { let date: Date, g: Glance? }

extension Glance {
    /// 什麼時候的樣子。過了一天就連日期一起寫，不會把昨天的當成現在的
    func when(_ now: Date) -> String {
        if demo { return "示範" }
        let d = Date(timeIntervalSince1970: at / 1000), c = Calendar.current, x = c.dateComponents([.month, .day, .hour, .minute], from: d)
        let hm = String(format: "%02d:%02d", x.hour ?? 0, x.minute ?? 0)
        return c.isDate(d, inSameDayAs: now) ? hm : "\(x.month ?? 0)/\(x.day ?? 0) \(hm)"
    }
    /// 是不是今天的（「今天做完 3 件」「15:01 做過」隔天就不能再寫）
    func fresh(_ now: Date) -> Bool { demo || Calendar.current.isDate(Date(timeIntervalSince1970: at / 1000), inSameDayAs: now) }
}
extension Glance? {
    func page(_ name: String) -> Color { (self.map { Theme($0.theme) } ?? Glance.plain)[name].soft }
}

/// 知道自己是哪一種大小，底色也在這裡
struct Placed<V: View>: View {
    let m: Moment, back: Color
    @ViewBuilder let draw: (Peek) -> V
    @Environment(\.widgetFamily) private var family
    var body: some View {
        draw(Peek(g: m.g, now: m.date, family: family)).dynamicTypeSize(...DynamicTypeSize.xxLarge).hant()
            .containerBackground(for: .widget) { switch family { case .accessoryCircular, .accessoryRectangular, .accessoryInline: Color.clear; default: back } }
    }
}

/// 鎖定畫面上圓的那種的底。app 裡面的預覽沒有系統的底，自己畫一個一樣的
struct Disc: View {
    let inside: Bool
    var body: some View { if inside { Circle().fill(.white.opacity(0.2)) } else { AccessoryWidgetBackground() } }
}

/// 剛裝好、還沒打開過 app（商城：登出了）
struct Unread: View {
    let skin: Coat, title: String
    var text = "打開一次，這裡就會出現"
    var body: some View {
        VStack(alignment: .leading, spacing: 4) { Text(verbatim: title).font(.ming(22, .title2)).foregroundStyle(skin.ink); Text(text).font(.caption.weight(.semibold)).foregroundStyle(skin.soft).fixedSize(horizontal: false, vertical: true) }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).accessibilityElement(children: .combine)
    }
}
