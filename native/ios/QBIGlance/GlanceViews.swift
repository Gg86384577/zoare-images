import AppIntents
import SwiftUI
import WidgetKit

// 三種小工具長什麼樣子。app 裡面「小工具」那一頁的預覽也是用這幾張畫的，看到的就是桌面上的樣子。
//   用講的交代（TellView）  按一下 QBI bot 就在聽；中的多四格，按了馬上去
//   等你處理（WaitView）    幾件等你、最急的是哪幾件
//   做到哪了（RunView）     誰在做、走到第幾步
// 鎖定畫面上的只寫幾件、哪個 bot 在做，不寫內容：那裡誰都看得到。

/// 小工具要畫的那一刻
struct Peek {
    var g: Glance?
    var now: Date, family: WidgetFamily, inside = false
}

extension Glance? {
    func page(_ name: String) -> Color { (self.map { Theme($0.theme) } ?? .jade)[name].soft }
}

// MARK: 用講的交代

struct TellView: View {
    let p: Peek
    static func back(_ g: Glance?) -> Color { g.page("cover") }
    private var n: Int { p.g?.wait.n ?? 0 }
    private var counts: String { p.g.map { g in [n > 0 ? "\(n) 件等你" : "", g.run.n > 0 ? "\(g.run.n) 件在做" : ""].filter { !$0.isEmpty }.joined(separator: "・") } ?? "" }
    var body: some View {
        Dressed(inside: p.inside) { skin in
            switch p.family {
            case .accessoryCircular:
                ZStack {
                    Disc(inside: p.inside)
                    VStack(spacing: 1) { Image(systemName: "mic.fill").font(.system(size: n > 0 ? 20 : 26, weight: .semibold)); if n > 0 { Text("\(n) 件").font(.system(size: 12, weight: .bold)) } }
                }
                .accessibilityElement(children: .ignore).accessibilityLabel(n > 0 ? "用講的交代，\(n) 件等你" : "用講的交代")
            case .accessoryInline: Label(n > 0 ? "用講的交代・\(n) 件等你" : "用講的交代", systemImage: "mic.fill")
            case .accessoryRectangular:
                HStack(spacing: 10) {
                    Image(systemName: "mic.fill").font(.system(size: 22, weight: .semibold)).frame(width: 40, height: 40).background { Circle().fill(.white.opacity(0.2)) }
                    VStack(alignment: .leading, spacing: 2) { Text("用講的交代").font(.system(size: 16, weight: .bold)); Text(counts.isEmpty ? "按一下就在聽" : counts).font(.system(size: 13)).opacity(0.8) }.lineLimit(1).minimumScaleFactor(0.8)
                    Spacer(minLength: 0)
                }
                .accessibilityElement(children: .combine)
            case .systemMedium: HStack(spacing: 16) { call(skin); Chores(p: p, skin: skin).frame(maxWidth: .infinity) }
            default: call(skin)
            }
        }
    }
    /// 調度員和一顆大麥克風：整塊按下去就是打開來聽
    private func call(_ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 0) {
                SlatePic(k: p.g?.chief ?? "", side: 50)
                Spacer(minLength: 8)
                Circle().fill(skin.flat ? skin.ink.opacity(0.22) : skin.ink).frame(width: 50, height: 50).overlay { Image(systemName: "mic.fill").font(.system(size: 21, weight: .semibold)).foregroundStyle(skin.flat ? skin.ink : skin.under) }
            }
            Spacer(minLength: 6)
            Text("按一下，直接說").font(.ming(19, .title3)).foregroundStyle(skin.ink)
            Text(p.g?.say ?? "一打開就在聽").font(.caption.weight(.semibold)).foregroundStyle(skin.soft).padding(.top, 3)
        }
        .lineLimit(1).minimumScaleFactor(0.75).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel("按一下，直接說。\(p.g?.say ?? "")")
    }
}
/// 每天做的四件：沒在做的，按了馬上去；正在做、關著的，按了打開來看
private struct Chores: View {
    let p: Peek, skin: Coat
    private let two = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]
    var body: some View {
        LazyVGrid(columns: two, spacing: 8) {
            ForEach(Chore.allCases, id: \.self) { c in
                let d = p.g?.chores.first { $0.id == c.rawValue }
                if p.inside { cell(c, d) }
                else if d?.busy == true || d?.on == false { Link(destination: Spot.chores.link) { cell(c, d) } }
                else { Button(intent: GoNow(c)) { cell(c, d) }.buttonStyle(.plain) }
            }
        }
    }
    private func cell(_ c: Chore, _ d: Glance.Daily?) -> some View {
        let name = d?.name ?? "", busy = d?.busy == true, off = d?.on == false, late = !(p.g?.fresh(p.now) ?? false)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 0) {
                Text(name.isEmpty ? Self.plain[c] ?? "" : name).font(.system(size: 14, weight: .bold))
                Spacer(minLength: 2)
                Image(systemName: c.icon).font(.system(size: 11, weight: .semibold)).opacity(0.8)
            }
            Text(d == nil || late && !off ? "現在就去" : d!.note).font(.system(size: 11)).foregroundStyle(skin.soft).invalidatableContent()
        }
        .lineLimit(1).minimumScaleFactor(0.8).foregroundStyle(skin.ink).opacity(off ? 0.55 : 1)
        .padding(.horizontal, 9).frame(maxWidth: .infinity, minHeight: 59, alignment: .leading)
        .background { RoundedRectangle(cornerRadius: 14, style: .continuous).fill(busy && !skin.flat ? (p.g.map { Theme($0.theme) } ?? .jade)["sky"].soft : skin.box) }
        .contentShape(Rectangle()).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
    }
    private static let plain: [Chore: String] = [.cs: "回客人", .patrol: "海巡", .order: "看訂單", .news: "看新品"]
}

// MARK: 等你處理

struct WaitView: View {
    let p: Peek
    static func back(_ g: Glance?) -> Color { g.page((g?.wait.n ?? 0) > 0 ? "lemon" : "cover") }
    private var n: Int { p.g?.wait.n ?? 0 }
    private var rows: [Glance.Row] { p.g?.wait.rows ?? [] }
    var body: some View {
        Dressed(inside: p.inside) { skin in
            if p.family == .accessoryCircular {
                ZStack { Disc(inside: p.inside); VStack(spacing: -1) { Text(p.g == nil ? "–" : "\(n)").font(.system(size: 25, weight: .bold)); Text("等你").font(.system(size: 11, weight: .semibold)) } }.accessibilityElement(children: .ignore).accessibilityLabel(p.g == nil ? "等你處理" : "\(n) 件等你")
            }
            else if p.g == nil { Unread(skin: skin) }
            else if n == 0 { none(skin) }
            else if p.family == .systemMedium {
                HStack(alignment: .top, spacing: 14) {
                    VStack(alignment: .leading, spacing: 0) { count(skin); Spacer(minLength: 0); Text(p.g?.when(p.now) ?? "").font(.system(size: 11)).foregroundStyle(skin.soft) }.frame(width: 88, alignment: .leading)
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(rows.prefix(3)) { r in
                            if p.inside { row(r, skin) } else { Link(destination: Spot.inbox.link) { row(r, skin) } }
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top, spacing: 0) { count(skin); Spacer(minLength: 4); if let r = rows.first { SlatePic(k: r.face, side: 42) } }
                    Spacer(minLength: 4)
                    Text(rows.first?.title ?? "").font(.caption.weight(.semibold)).foregroundStyle(skin.ink).lineSpacing(2).lineLimit(2)
                }
                .accessibilityElement(children: .ignore).accessibilityLabel("\(n) 件等你處理。最急的是：\(rows.first?.title ?? "")")
            }
        }
    }
    private func count(_ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 1) { Text("\(n)").font(.fat(46, .largeTitle)).lineLimit(1).minimumScaleFactor(0.6); Text("件等你處理").font(.caption.weight(.bold)).lineLimit(1).minimumScaleFactor(0.8) }.foregroundStyle(skin.ink)
    }
    private func row(_ r: Glance.Row, _ skin: Coat) -> some View {
        HStack(spacing: 9) {
            SlatePic(k: r.face, side: 30)
            VStack(alignment: .leading, spacing: 1) { Text(r.title).font(.system(size: 13.5, weight: .semibold)).foregroundStyle(skin.ink); Text(r.sub).font(.system(size: 11)).foregroundStyle(skin.soft) }.lineLimit(1)
        }
        .frame(maxWidth: .infinity, minHeight: 42, alignment: .leading).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
    /// 沒有事等你：調度員笑著，寫今天做完幾件
    private func none(_ skin: Coat) -> some View {
        let did = p.g?.done ?? 0, fresh = p.g?.fresh(p.now) ?? false
        return VStack(alignment: .leading, spacing: 0) {
            SlatePic(k: p.g?.smile ?? "", side: 54)
            Spacer(minLength: 4)
            Text("沒有事等你").font(.ming(20, .title3)).foregroundStyle(skin.ink)
            Text(did > 0 && fresh ? "今天做完 \(did) 件" : (p.g?.run.n ?? 0) > 0 ? "\(p.g?.run.n ?? 0) 件在做，不用管" : "有事會寫在這裡").font(.caption.weight(.semibold)).foregroundStyle(skin.soft).padding(.top, 3)
        }
        .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}

// MARK: 做到哪了

struct RunView: View {
    let p: Peek
    static func back(_ g: Glance?) -> Color { g.page((g?.run.rows.isEmpty ?? true) ? "cover" : "sky") }
    private var rows: [Glance.Work] { p.g?.run.rows ?? [] }
    private var n: Int { p.g?.run.n ?? 0 }
    private var title: String { n > 0 ? "\(n) 件在做" : rows.isEmpty ? "現在沒有事在跑" : "\(rows.count) 件排著" }
    var body: some View {
        Dressed(inside: p.inside) { skin in
            if p.family == .accessoryRectangular {
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.g == nil ? "QBI bot" : title).font(.system(size: 16, weight: .bold))
                    Text(p.g == nil ? "打開一次就會出現" : who).font(.system(size: 13)).opacity(0.85)
                    if let g = p.g { Text(g.wait.n > 0 ? "\(g.wait.n) 件等你" : g.done > 0 && g.fresh(p.now) ? "今天做完 \(g.done) 件" : "").font(.system(size: 13)).opacity(0.85) }
                }
                .lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
            }
            else if p.g == nil { Unread(skin: skin) }
            else if rows.isEmpty { idle(skin) }
            else if p.family == .systemLarge { tree(skin) }
            else { one(rows[0], skin) }
        }
    }
    /// 鎖定畫面用：只寫哪幾個 bot 在做
    private var who: String { let b = p.g?.busy ?? []; return b.isEmpty ? (rows.isEmpty ? "說一句話就派 bot 去做" : "等一下就開始") : b.prefix(3).joined(separator: "、") + (b.count > 3 ? "…" : "") }

    /// 中的：最前面那一件，從頭到尾每一站是誰
    private func one(_ w: Glance.Work, _ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) { Text(title).font(.caption.weight(.bold)); Spacer(minLength: 6); Text(p.g?.when(p.now) ?? "").font(.system(size: 11)).foregroundStyle(skin.soft) }.foregroundStyle(skin.ink)
            Text(w.title).font(.ming(17, .headline)).foregroundStyle(skin.ink).lineSpacing(1).lineLimit(2).minimumScaleFactor(0.85).padding(.top, 5)
            Spacer(minLength: 4)
            HStack(alignment: .top, spacing: 0) {
                ForEach(Array(w.crew.enumerated()), id: \.element.id) { i, m in
                    if i > 0 { Capsule().fill(m.st == "todo" ? skin.track : skin.ink).frame(width: 20, height: 2.5).padding(.top, 15) }
                    VStack(spacing: 2) { SlatePic(k: m.face, side: 32); Text(m.name).font(.system(size: 11, weight: m.st == "run" ? .bold : .regular)).foregroundStyle(m.st == "run" ? skin.ink : skin.soft).lineLimit(1).fixedSize() }.frame(minWidth: 36)
                }
                if w.more > 0 { Text("+\(w.more)").font(.caption.weight(.bold)).foregroundStyle(skin.soft).padding(.leading, 8).padding(.top, 9) }
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore).accessibilityLabel("\(title)。\(w.title)。\(now(w))")
    }
    /// 正在做的是誰、走到第幾步
    private func now(_ w: Glance.Work) -> String {
        let on = w.crew.filter { $0.st == "run" }.map(\.name)
        return [on.isEmpty ? w.tag.t : "\(on.prefix(2).joined(separator: "、"))在做", w.step].filter { !$0.isEmpty }.joined(separator: "・")
    }

    /// 大的：調度員在上面，一條線往下，一件事一個分支
    private func tree(_ skin: Coat) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 12) {
                SlatePic(k: p.g?.chief ?? "", side: 44)
                VStack(alignment: .leading, spacing: 2) { Text(title).font(.ming(22, .title2)).foregroundStyle(skin.ink); Text(p.g?.when(p.now) ?? "").font(.system(size: 11)).foregroundStyle(skin.soft) }.lineLimit(1).minimumScaleFactor(0.8)
                Spacer(minLength: 6)
                if let w = p.g?.wait.n, w > 0 { Text("\(w) 件等你").font(.caption.weight(.bold)).foregroundStyle(skin.ink).padding(.horizontal, 10).frame(minHeight: 26).background { Capsule().fill(skin.flat ? skin.box : p.g.page("lemon")) }.fixedSize() }
            }
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, w in
                let last = i == rows.count - 1
                Group { if p.inside { twig(w, last, skin) } else { Link(destination: Spot.task(w.id)) { twig(w, last, skin) } } }
            }
            if rows.count < 3 { Spacer(minLength: 0) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    private func twig(_ w: Glance.Work, _ last: Bool, _ skin: Coat) -> some View {
        let m = w.crew.first { $0.st == "run" } ?? w.crew.first { $0.st != "done" } ?? w.crew.first
        return HStack(spacing: 12) {
            Bough(last: last).stroke(skin.ink, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round)).frame(width: 30).padding(.leading, 21)
            SlatePic(k: m?.face ?? "", side: 38).padding(.leading, -8)
            VStack(alignment: .leading, spacing: 4) {
                Text(w.title).font(.system(size: 14, weight: .semibold)).foregroundStyle(skin.ink).lineLimit(2).lineSpacing(1).minimumScaleFactor(0.9)
                Text(now(w)).font(.system(size: 11)).foregroundStyle(skin.soft).lineLimit(1)
                if w.segs.count > 1 { HStack(spacing: 3) { ForEach(Array(w.segs.enumerated()), id: \.offset) { _, s in Capsule().fill(s == "todo" ? skin.track : s == "run" ? skin.ink.opacity(0.55) : skin.ink).frame(height: 4) } }.frame(maxWidth: 150) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, minHeight: 76, maxHeight: 92).contentShape(Rectangle())
        .accessibilityElement(children: .ignore).accessibilityLabel("\(w.title)。\(now(w))")
    }
    private func idle(_ skin: Coat) -> some View {
        HStack(spacing: 16) {
            SlatePic(k: p.g?.chief ?? "", side: 64)
            VStack(alignment: .leading, spacing: 4) { Text(title).font(.ming(20, .title3)).foregroundStyle(skin.ink); Text((p.g?.done ?? 0) > 0 && (p.g?.fresh(p.now) ?? false) ? "今天做完 \(p.g?.done ?? 0) 件" : "說一句話，就派 bot 去做").font(.caption.weight(.semibold)).foregroundStyle(skin.soft) }
            Spacer(minLength: 0)
        }
        .lineLimit(1).minimumScaleFactor(0.8).frame(maxHeight: .infinity).accessibilityElement(children: .combine)
    }
}
/// 樹枝：從上面下來，轉個彎接到那一件
private struct Bough: Shape {
    let last: Bool
    func path(in r: CGRect) -> Path {
        var p = Path()
        let c: CGFloat = 12
        p.move(to: CGPoint(x: r.minX + 1, y: r.minY)); p.addLine(to: CGPoint(x: r.minX + 1, y: r.midY - c))
        p.addQuadCurve(to: CGPoint(x: r.minX + 1 + c, y: r.midY), control: CGPoint(x: r.minX + 1, y: r.midY)); p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
        if !last { p.move(to: CGPoint(x: r.minX + 1, y: r.midY - c)); p.addLine(to: CGPoint(x: r.minX + 1, y: r.maxY)) }
        return p
    }
}

/// 鎖定畫面上圓的那種的底。app 裡面的預覽沒有系統的底，自己畫一個一樣的
private struct Disc: View {
    let inside: Bool
    var body: some View { if inside { Circle().fill(.white.opacity(0.2)) } else { AccessoryWidgetBackground() } }
}

/// 剛裝好、還沒打開過 QBI bot
private struct Unread: View {
    let skin: Coat
    var body: some View {
        VStack(alignment: .leading, spacing: 4) { Text(verbatim: "QBI bot").font(.ming(22, .title2)).foregroundStyle(skin.ink); Text("打開一次，這裡就會出現").font(.caption.weight(.semibold)).foregroundStyle(skin.soft).fixedSize(horizontal: false, vertical: true) }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).accessibilityElement(children: .combine)
    }
}
