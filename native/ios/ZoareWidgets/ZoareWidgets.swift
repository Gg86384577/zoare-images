import SwiftUI
import WidgetKit

// 商城的小工具：主畫面、鎖定畫面。這裡只排「哪一種小工具、放在哪裡、多久看一次」，樣子在 ZoareGlance。
//
// 字和照片從哪來：商城每次離開畫面、iPhone 讓它在背後看一下的時候，會存一份最新的，再叫這裡重畫（Shared/Keeper.swift）。
// 這裡不連網路，也拿不到客人的登入。

@main struct Begin: WidgetBundle { var body: some Widget { MineWidget(); SoonWidget() } }

// MARK: 什麼時候畫

/// 我的訂單：現在一張、半夜十二點再一張（右上角的時間隔天要連日期一起寫）。其他時候等商城說有變才重畫
private struct Daily: TimelineProvider {
    func placeholder(in context: Context) -> Moment { Moment(date: .now, g: Slate.read()) }
    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) { completion(Moment(date: .now, g: Slate.read())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        let g: Glance? = Slate.read(), now = Date.now, dawn = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)) ?? now.addingTimeInterval(86_400)
        completion(Timeline(entries: [Moment(date: now, g: g), Moment(date: dawn, g: g)], policy: .after(dawn.addingTimeInterval(1800))))
    }
}
/// 快結單：半小時一張（「1 天 3 小時」要跟著變），再加上每一個結單的那一刻：時間一到就換下一個
private struct Ends: TimelineProvider {
    func placeholder(in context: Context) -> Moment { Moment(date: .now, g: Slate.read()) }
    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) { completion(Moment(date: .now, g: Slate.read())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        let g: Glance? = Slate.read(), now = Date.now, last = now.addingTimeInterval(12 * 3600)
        let ends = (g?.soon ?? []).map(\.until).filter { $0 > now && $0 < last }
        let all = Set((0..<24).map { now.addingTimeInterval(Double($0) * 1800) } + ends).sorted()
        completion(Timeline(entries: all.map { Moment(date: $0, g: g) }, policy: .after(last)))
    }
}

// MARK: 兩種小工具

private struct MineWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "mine", provider: Daily()) { m in Placed(m: m, back: MineView.back(m.g)) { MineView(p: $0) }.widgetURL(m.g?.rows.first.map { Way.order($0.order) } ?? Way.me) }
            .configurationDisplayName("我的訂單").description("湊到幾成、什麼時候寄出、有沒有要你處理的。").supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular])
    }
}
private struct SoonWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "soon", provider: Ends()) { m in Placed(m: m, back: SoonView.back(m.g)) { SoonView(p: $0) }.widgetURL(m.g?.open(m.date).first.map { Way.item($0.id) } ?? Way.closing) }
            .configurationDisplayName("快結單").description("快要結單的商品，倒數給你看。").supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
