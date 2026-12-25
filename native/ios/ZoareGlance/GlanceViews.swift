import SwiftUI
import WidgetKit

// 商城的兩種小工具長什麼樣子。app 裡面「小工具」那一頁的預覽也是用這幾張畫的，看到的就是桌面上的樣子。
//   我的訂單（MineView）  哪一批要你處理、什麼時候寄、湊到幾成
//   快結單（SoonView）    倒數自己會跳，時間到了換下一個
// 放在桌面上旁邊的人也看得到：我的訂單不寫金額；鎖定畫面只寫走到哪，不寫買了什麼。
// 手機鎖著也可能看得到主畫面的這幾種（往右滑的今天、充電待機）：訂單標成 privacySensitive，要不要遮照 iPhone 的設定。

// MARK: 我的訂單

struct MineView: View {
    let p: Peek
    static func back(_ g: Glance?) -> Color {
        guard let r = g?.rows.first else { return g.page("cover") }
        return g.page(r.need ? "lemon" : r.pct != nil ? "cover" : "sky")
    }
    private var rows: [Glance.Row] { p.g?.rows ?? [] }
    @Environment(\.redactionReasons) private var hidden
    var body: some View {
        Dressed(inside: p.inside) { skin in
            if p.family == .accessoryCircular { ring }
            else if p.family == .accessoryRectangular { line }
            else if let g = p.g, !g.out {
                if let r = rows.first {
                    switch p.family {
                    case .systemLarge: large(r, skin)
                    case .systemMedium: medium(r, skin)
                    default: small(r, skin).privacySensitive()
                    }
                } else { none(g, skin) }
            }
            else { Unread(skin: skin, title: "我的訂單", text: p.g == nil ? "打開一次，這裡就會出現" : "登入之後，這裡就會出現") }
        }
    }

    // 主畫面

    private func small(_ r: Glance.Row, _ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Stood(list: r.shots, g: p.g, w: 50, h: r.pct == nil ? 46 : 38, most: 2)
            Spacer(minLength: 4)
            said(r, skin, 1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel(spoken(r))
    }
    /// 小標、最大的那一行、（湊單中的）一條進度、一句話
    private func said(_ r: Glance.Row, _ skin: Coat, _ k: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(r.tag).font(.system(size: 11.5, weight: .bold)).foregroundStyle(skin.soft)
            if let n = r.pct {
                HStack(alignment: .firstTextBaseline, spacing: 1) { Text("\(n)").font(.fat(28 * k, .title)); Text(verbatim: "%").font(.fat(16 * k, .title)) }.foregroundStyle(skin.ink)
                Track(pct: n, skin: skin).padding(.top, 1).padding(.bottom, 3)
            } else { Text(r.title).font(r.date ? .fat(25 * k, .title2) : .ming(20 * k, .title3)).foregroundStyle(skin.ink).minimumScaleFactor(0.72) }
            Text(r.sub).font(.system(size: 11)).foregroundStyle(skin.soft).lineLimit(r.pct == nil ? 2 : 1)          // 11 級字不再縮小：放不下就兩行
        }
        .lineLimit(1)
    }
    /// 左邊最要緊的那一批，右邊接下來三批
    private func medium(_ r: Glance.Row, _ skin: Coat) -> some View {
        HStack(alignment: .top, spacing: 16) {
            if rows.count > 1 {
                hit(r) { small(r, skin) }.frame(width: 122)
                VStack(spacing: 0) { ForEach(rows.dropFirst().prefix(3)) { x in hit(x) { row(x, skin) } } }.frame(maxHeight: .infinity, alignment: .top)
            } else { hit(r) { wide(r, skin) } }
        }
    }
    private func large(_ r: Glance.Row, _ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) { Text("我的訂單").font(.ming(20, .title3)).foregroundStyle(skin.ink); Spacer(minLength: 8); Text(p.g?.when(p.now) ?? "").font(.system(size: 11)).foregroundStyle(skin.soft) }
            hit(r) { wide(r, skin) }.frame(height: 100).padding(.top, 8)
            VStack(spacing: 0) {
                ForEach(rows.dropFirst().prefix(4)) { x in Rectangle().fill(skin.track).frame(height: 1); hit(x) { row(x, skin) } }
            }
            .padding(.top, 10)
            Spacer(minLength: 0)
        }
    }
    /// 商品站左邊，字在右邊
    private func wide(_ r: Glance.Row, _ skin: Coat) -> some View {
        HStack(alignment: .bottom, spacing: 16) {
            Stood(list: r.shots, g: p.g, w: 62, h: 88, most: 2)
            said(r, skin, 1.12).frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).contentShape(Rectangle())
        .accessibilityElement(children: .ignore).accessibilityLabel(spoken(r))
    }
    private func row(_ r: Glance.Row, _ skin: Coat) -> some View {
        HStack(spacing: 10) {
            Stood(list: r.shots, g: p.g, w: 32, h: 34, most: 1).frame(width: 32)
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 5) { if r.need { Circle().fill(skin.ink).frame(width: 6, height: 6) }; Text(r.pct == nil ? r.title : "\(r.tag) \(r.title)").font(.system(size: 13.5, weight: .bold)).foregroundStyle(skin.ink).minimumScaleFactor(0.85) }
                fits(r.pct == nil && !r.need ? "\(r.tag)・\(r.sub)" : r.sub).font(.system(size: 11)).foregroundStyle(skin.soft)
            }
            .lineLimit(1)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, minHeight: 42, alignment: .leading).contentShape(Rectangle())
        .accessibilityElement(children: .ignore).accessibilityLabel(spoken(r))
    }
    /// 「預計寄出・女裝・2 樣 3 件」：放不下就從後面整段拿掉，不會切在字中間
    private func fits(_ s: String) -> some View {
        let parts = s.components(separatedBy: "・")
        return ViewThatFits(in: .horizontal) { ForEach((1...max(1, parts.count)).reversed(), id: \.self) { n in Text(parts.prefix(n).joined(separator: "・")) } }
    }
    /// 點哪一批就打開那張訂單
    @ViewBuilder private func hit<V: View>(_ r: Glance.Row, @ViewBuilder _ v: () -> V) -> some View { if p.inside { v() } else { Link(destination: Way.order(r.order)) { v().privacySensitive() } } }
    private func spoken(_ r: Glance.Row) -> String { hidden.contains(.privacy) ? "我的訂單" : "\(r.tag)，\(r.title)。\(r.sub)" }
    private func none(_ g: Glance, _ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: "shippingbox").font(.system(size: 28, weight: .medium))
            Spacer(minLength: 4)
            Text(g.any ? "沒有在路上的貨" : "還沒有訂單").font(.ming(19, .title3))
            Text("下單以後，走到哪會寫在這裡").font(.system(size: 11)).foregroundStyle(skin.soft).lineLimit(2).fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(skin.ink).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }

    // 鎖定畫面：只寫走到哪，不寫買了什麼

    private var best: Glance.Row? { rows.filter { $0.pct != nil }.max { ($0.pct ?? 0) < ($1.pct ?? 0) } }
    private var ring: some View {
        ZStack {
            if let n = best?.pct {
                Circle().stroke(.white.opacity(0.25), lineWidth: 6)
                Circle().trim(from: 0, to: CGFloat(n) / 100).stroke(.white, style: StrokeStyle(lineWidth: 6, lineCap: .round)).rotationEffect(.degrees(-90))
                VStack(spacing: -1) { Text("\(n)").font(.system(size: 21, weight: .bold)); Text("湊單").font(.system(size: 10.5, weight: .semibold)) }
            } else {
                Disc(inside: p.inside)
                VStack(spacing: 1) { Image(systemName: "shippingbox.fill").font(.system(size: rows.isEmpty ? 25 : 19, weight: .semibold)); if !rows.isEmpty { Text("\(rows.count + (p.g?.more ?? 0)) 批").font(.system(size: 12, weight: .bold)) } }
            }
        }
        .padding(best == nil ? 0 : 4).accessibilityElement(children: .ignore).accessibilityLabel(best.map { "湊單湊到百分之 \($0.pct ?? 0)" } ?? "我的訂單")
    }
    private var line: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let r = rows.first {
                Text(r.tag).font(.system(size: 13, weight: .semibold)).opacity(0.85)
                Text(r.title).font(.system(size: 20, weight: .bold))
                if let n = r.pct { GeometryReader { s in Capsule().fill(.white.opacity(0.28)).overlay(alignment: .leading) { Capsule().fill(.white).frame(width: s.size.width * CGFloat(n) / 100) } }.frame(height: 6).padding(.top, 2) }
                else { Text(todo).font(.system(size: 13)).opacity(0.85) }
            } else {
                Text("我的訂單").font(.system(size: 16, weight: .bold))
                Text(p.g == nil ? "打開一次就會出現" : p.g?.out == true ? "登入之後就會出現" : "現在沒有在路上的貨").font(.system(size: 13)).opacity(0.85)
            }
        }
        .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
    private var todo: String { let n = p.g?.todo ?? 0; return n > 1 ? "一共 \(n) 件等你處理" : rows.count > 1 ? "還有 \(rows.count - 1 + (p.g?.more ?? 0)) 批" : "" }
}

// MARK: 快結單

struct SoonView: View {
    let p: Peek
    static func back(_ g: Glance?) -> Color { g.page("pink") }
    private var list: [Glance.Soon] { p.g?.open(p.now) ?? [] }
    var body: some View {
        Dressed(inside: p.inside) { skin in
            if p.family == .accessoryRectangular { line }
            else if let g = p.g, !g.out {
                if list.isEmpty { none(skin) }
                else if p.family == .systemMedium {
                    HStack(alignment: .top, spacing: 14) {
                        ForEach(list.prefix(3)) { x in if p.inside { one(x, skin, 21, 62) } else { Link(destination: Way.item(x.id)) { one(x, skin, 21, 62) } } }
                        if list.count < 3 { Spacer(minLength: 0) }
                    }
                }
                else { one(list[0], skin, 25, 58) }
            }
            else { Unread(skin: skin, title: "快結單", text: p.g == nil ? "打開一次，這裡就會出現" : "登入之後，這裡就會出現") }
        }
    }
    /// 一個商品：照片、價格（最大）、倒數、是什麼
    private func one(_ x: Glance.Soon, _ skin: Coat, _ size: CGFloat, _ tall: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Stood(list: [x.shot], g: p.g, w: 84, h: tall, most: 1)
            Spacer(minLength: 3)
            if let n = x.n { HStack(alignment: .firstTextBaseline, spacing: 1) { Text(verbatim: "NT$").font(.slim(size * 0.5)); Text(comma(n)).font(.fat(size)) }.foregroundStyle(skin.ink) }
            else { Text(x.words ?? "").font(.system(size: 14, weight: .bold)).foregroundStyle(skin.ink) }
            HStack(spacing: 3) { Image(systemName: "clock").font(.system(size: 10, weight: .bold)); Ticking(until: x.until, now: p.now) }.font(.system(size: 12, weight: .bold)).foregroundStyle(skin.ink).padding(.top, 1)
            Text(x.series.isEmpty ? x.name : x.series).font(.system(size: 11)).foregroundStyle(skin.soft).padding(.top, 2)
        }
        .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).contentShape(Rectangle())
        .accessibilityElement(children: .combine).accessibilityLabel("\(x.name)，\(x.n.map { nt($0) } ?? x.words ?? "")，\(Ticking.day(x.until))結單")
    }
    private func none(_ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Image(systemName: "clock").font(.system(size: 28, weight: .medium))
            Spacer(minLength: 4)
            Text("現在沒有快結單的").font(.ming(18, .title3)); Text("有的話會在這裡倒數").font(.system(size: 11)).foregroundStyle(skin.soft)
        }
        .foregroundStyle(skin.ink).lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
    /// 鎖定畫面：下一個什麼時候結單。不寫價格
    private var line: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let x = list.first {
                HStack(spacing: 4) { Image(systemName: "clock").font(.system(size: 11, weight: .bold)); Text("快結單") }.font(.system(size: 13, weight: .semibold)).opacity(0.85)
                Ticking(until: x.until, now: p.now).font(.system(size: 20, weight: .bold))
                Text(x.series.isEmpty ? x.name : x.series).font(.system(size: 13)).opacity(0.85)
            } else { Text("快結單").font(.system(size: 16, weight: .bold)); Text(p.g == nil ? "打開一次就會出現" : p.g?.out == true ? "登入之後就會出現" : "現在沒有快結單的").font(.system(size: 13)).opacity(0.85) }
        }
        .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

// MARK: 小零件

/// 倒數。一天以內 iPhone 自己一秒一秒跳；一天以上寫「1 天 3 小時」，每過一小時換一次（Turns）
struct Ticking: View {
    let until: Date, now: Date
    var body: some View { if until > now, until.timeIntervalSince(now) < 86_400 { Text(timerInterval: now...until, countsDown: true).monospacedDigit() } else { Text(Self.text(until, now)) } }
    /// 旁白唸的：放多久都對
    static func day(_ until: Date) -> String { until.formatted(.dateTime.month().day().hour().minute().locale(Locale(identifier: "zh_Hant_TW"))) }
    static func text(_ until: Date, _ now: Date) -> String {
        let h = Int(until.timeIntervalSince(now) / 3600)
        return until <= now ? "已經" : h >= 24 ? (h % 24 == 0 ? "\(h / 24) 天" : "\(h / 24) 天 \(h % 24) 小時") : h > 0 ? "\(h) 小時" : "不到 1 小時"
    }
}
/// 湊到幾成的那一條
private struct Track: View {
    let pct: Int, skin: Coat
    var body: some View { Capsule().fill(skin.track).frame(height: 6).overlay(alignment: .leading) { GeometryReader { s in Capsule().fill(skin.ink).frame(width: max(6, s.size.width * CGFloat(min(100, pct)) / 100)) } } }
}
/// 幾樣商品站在一起：去了背的直接站在底色上、有一點影子；沒去背的整張放、圓角，不切掉任何一邊
private struct Stood: View {
    let list: [String], g: Glance?, w: CGFloat, h: CGFloat, most: Int
    var body: some View {
        HStack(alignment: .bottom, spacing: 6) { ForEach(Array(list.prefix(most).enumerated()), id: \.offset) { _, k in one(k) } }.frame(height: h, alignment: .bottomLeading).accessibilityHidden(true)
    }
    @ViewBuilder private func one(_ k: String) -> some View {
        let cut = g?.shots[k]?.cut ?? true
        if let i = Slate.art(k), i.size.width > 0, i.size.height > 0 {
            let k = min(w / i.size.width, h / i.size.height)
            SlatePic.own(Image(uiImage: i).resizable()).frame(width: i.size.width * k, height: i.size.height * k)
                .clipShape(RoundedRectangle(cornerRadius: cut ? 0 : 7, style: .continuous)).shadow(color: .ink.opacity(cut ? 0.18 : 0), radius: 3, x: 1, y: 2)
        } else { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Color.ink.opacity(0.08)).frame(width: min(w, h), height: min(w, h)) }
    }
}
