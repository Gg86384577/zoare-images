import AppIntents
import SwiftUI
import WidgetKit

// QBI bot 的小工具：主畫面、鎖定畫面、控制中心。這裡只排「哪一種小工具、放在哪裡、多久看一次」，樣子在 QBIGlance。
//
// 字從哪來：QBI bot 每次離開畫面、用 Siri 做完事、iPhone 讓它在背後看一下的時候，會存一份最新的，再叫這裡重畫（QBI/Voice/Keeper.swift）。
// 這裡不連網路，也拿不到後台的鑰匙。

@main struct QBIWidgets {
    /// 控制中心的按鈕 iOS 18 才有
    @MainActor static func main() { if #available(iOS 18.0, *) { Whole.main() } else { Early.main() } }
}
private struct Early: WidgetBundle { var body: some Widget { TellWidget(); WaitWidget(); RunWidget() } }
@available(iOS 18.0, *) private struct Whole: WidgetBundle { var body: some Widget { TellWidget(); WaitWidget(); RunWidget(); TellControl() } }

// MARK: 什麼時候畫

private struct Moment: TimelineEntry { let date: Date, g: Glance? }
private struct Reader: TimelineProvider {
    func placeholder(in context: Context) -> Moment { Moment(date: .now, g: Slate.read()) }
    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) { completion(Moment(date: .now, g: Slate.read())) }
    /// 現在一張、半夜十二點再一張：「今天做完 3 件」「15:01 做過」不能留到明天。其他時候等 QBI bot 說有變才重畫
    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        let g: Glance? = Slate.read(), now = Date.now, dawn = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)) ?? now.addingTimeInterval(86_400)
        completion(Timeline(entries: [Moment(date: now, g: g), Moment(date: dawn, g: g)], policy: .after(dawn.addingTimeInterval(1800))))
    }
}
/// 知道自己是哪一種大小，底色也在這裡
private struct Placed<V: View>: View {
    let m: Moment, back: Color
    @ViewBuilder let draw: (Peek) -> V
    @Environment(\.widgetFamily) private var family
    var body: some View {
        draw(Peek(g: m.g, now: m.date, family: family)).dynamicTypeSize(...DynamicTypeSize.xxLarge).hant()
            .containerBackground(for: .widget) { switch family { case .accessoryCircular, .accessoryRectangular, .accessoryInline: Color.clear; default: back } }
    }
}

// MARK: 三種小工具

private struct TellWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "tell", provider: Reader()) { m in Placed(m: m, back: TellView.back(m.g)) { TellView(p: $0) }.widgetURL(Spot.talk.link) }
            .configurationDisplayName("用講的交代").description("按一下，QBI bot 就在聽，直接說要做什麼。").supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
private struct WaitWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "wait", provider: Reader()) { m in Placed(m: m, back: WaitView.back(m.g)) { WaitView(p: $0) }.widgetURL(Spot.inbox.link) }
            .configurationDisplayName("等你處理").description("幾件在等你、最急的是哪一件。").supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular])
    }
}
private struct RunWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "run", provider: Reader()) { m in Placed(m: m, back: RunView.back(m.g)) { RunView(p: $0) }.widgetURL(Spot.tree.link) }
            .configurationDisplayName("做到哪了").description("誰在做、走到第幾步。").supportedFamilies([.systemMedium, .systemLarge, .accessoryRectangular])
    }
}

// MARK: 控制中心

/// 控制中心、鎖定畫面下面那兩顆、動作按鈕都能放
@available(iOS 18.0, *) private struct TellControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "tell.control") { ControlWidgetButton(action: OpenSpot(.talk)) { Label("用講的交代", systemImage: "mic.fill") } }
            .displayName("用講的交代").description("按一下，QBI bot 就在聽。")
    }
}
